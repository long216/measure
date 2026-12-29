//go:build integration

package mcp

import (
	"backend/agent/server"
	"backend/libs/authsession"
	"backend/libs/feishu"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
)

const feishuCallback = "http://localhost:3100/auth/callback/feishu"

type feishuTransport struct {
	binding string
	calls   int
}

func (f *feishuTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	f.calls++
	var body string
	switch req.URL.String() {
	case "https://open.feishu.cn/open-apis/authen/v2/oauth/token":
		var data map[string]string
		if req.Method != http.MethodPost || !strings.HasPrefix(req.Header.Get("Content-Type"), "application/json") {
			return nil, fmt.Errorf("expected a JSON POST to Feishu")
		}
		if err := json.NewDecoder(req.Body).Decode(&data); err != nil {
			return nil, err
		}
		if data["client_id"] != "cli_test" || data["client_secret"] != "fixture" {
			return nil, fmt.Errorf("incorrect Feishu credentials")
		}
		if data["grant_type"] != "authorization_code" || data["code_verifier"] != f.binding || data["redirect_uri"] != feishuCallback {
			return nil, fmt.Errorf("incorrect Feishu token exchange")
		}
		body = fmt.Sprintf(`{"code":0,"access_token":%q}`, data["code"])
	case "https://open.feishu.cn/open-apis/authen/v1/user_info":
		switch req.Header.Get("Authorization") {
		case "Bearer missing":
			body = `{"code":0,"data":{"enterprise_email":"unused@example.test"}}`
		case "Bearer name-only":
			body = `{"code":0,"data":{"name":"刘龙","email":""}}`
		case "Bearer existing":
			body = `{"code":0,"data":{"name":"刘龙","email":"employee@Example.TEST","enterprise_email":"unused@example.test"}}`
		default:
			body = `{"code":0,"data":{"email":" Employee@Example.TEST "}}`
		}
	default:
		return nil, fmt.Errorf("unexpected provider endpoint")
	}
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
}

func TestMCPFeishuAuthorization(t *testing.T) {
	ctx := t.Context()
	cleanupAll(ctx, t)
	setConfig(t, func(c *server.Config) {
		c.Feishu = &feishu.Config{AppID: "cli_test", Secret: "fixture"}
		c.SiteOrigin = "http://localhost:3100"
		c.AgentOrigin = "https://agent.example.test"
	})
	transport := &feishuTransport{}
	orig := http.DefaultTransport
	http.DefaultTransport = transport
	t.Cleanup(func() { http.DefaultTransport = orig })

	const client, redirect = "msr_feishu", "http://localhost:8765/cb"
	const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	seedMCPClient(ctx, t, client, "Test MCP client", []string{redirect})
	challenge := func(proof string) string {
		hash := sha256.Sum256([]byte(proof))
		return base64.RawURLEncoding.EncodeToString(hash[:])
	}
	approve := func(provider string, want int) mcpApproval {
		t.Helper()
		c, w := newTestGinContextJSON("POST", "/oauth/authorize/approve", testAuthorizeBody(client, redirect, map[string]any{
			"provider": provider, "code_challenge": challenge(verifier),
		}))
		h.MCPAuthorizeApprove(c)
		var a mcpApproval
		if w.Code != want {
			t.Fatalf("approve %s: got %d, want %d", provider, w.Code, want)
		}
		if want != 200 {
			return a
		}
		if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil {
			t.Fatal(err)
		}
		if provider != "feishu" {
			return a
		}
		u, err := url.Parse(a.ProviderURL)
		if err != nil || u.Scheme+"://"+u.Host+u.Path != "https://accounts.feishu.cn/open-apis/authen/v1/authorize" {
			t.Fatal("incorrect Feishu authorization URL")
		}
		q := u.Query()
		if a.OAuthState == "" || a.Binding == "" || q.Get("state") != "mcp_"+a.OAuthState || q.Get("scope") != "contact:user.email:readonly contact:user.base:readonly" ||
			q.Get("client_id") != "cli_test" || q.Get("redirect_uri") != feishuCallback || q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") != challenge(a.Binding) {
			t.Fatal("incorrect Feishu state, scope, redirect or PKCE challenge")
		}
		transport.binding = a.Binding
		return a
	}
	callback := func(a mcpApproval, code string, want int) *mcpAuthCodeRow {
		t.Helper()
		c, w := newTestGinContextJSON("POST", "/mcp/auth/callback", map[string]string{
			"state": a.OAuthState, "code": code, "binding": a.Binding,
		})
		h.MCPCallbackExchange(c)
		if w.Code != want {
			t.Fatalf("callback: got %d, want %d", w.Code, want)
		}
		if want != 200 {
			return nil
		}
		var response map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		u, err := url.Parse(response["redirect_url"])
		if err != nil || u.Scheme+"://"+u.Host+u.Path != redirect || u.Query().Get("state") != "mystate" || u.Query().Get("iss") != deps.Config.AgentOrigin {
			t.Fatal("incorrect MCP client redirect")
		}
		row := getMCPAuthCode(ctx, t, u.Query().Get("code"))
		if row == nil || row.Provider == nil || *row.Provider != "feishu" || (row.ProviderToken != nil && *row.ProviderToken != "") || row.CodeChallenge != challenge(verifier) {
			t.Fatal("expected MCP code with client PKCE and no Feishu token")
		}
		return row
	}
	// Native approvals still build the provider URL before credentials are configured.
	for _, provider := range []string{"github", "google"} {
		a := approve(provider, http.StatusOK)
		u, err := url.Parse(a.ProviderURL)
		if err != nil || u.Host == "" || u.Query().Get("redirect_uri") != deps.Config.SiteOrigin+"/auth/callback/"+provider {
			t.Fatalf("incorrect %s authorization URL", provider)
		}
	}
	bad := approve("feishu", 200)
	bad.Binding = "invalid"
	callback(bad, "bad-binding", 400)
	if transport.calls != 0 {
		t.Fatal("invalid binding reached Feishu")
	}
	callback(approve("feishu", 200), "missing", 403)
	callback(approve("feishu", 200), "name-only", 403)
	if countMCPAuthCodes(ctx, t, client) != 0 {
		t.Fatal("rejected callback issued an authorization code")
	}

	// The native owner and the invited viewer differ only in email casing.
	team, owner := uuid.New(), uuid.New()
	seedTeam(ctx, t, team, "Feishu team")
	seedUser(ctx, t, owner.String(), "employee@Example.TEST")
	seedTeamMembership(ctx, t, team, owner.String(), "owner")
	if _, err := deps.PgPool.Exec(ctx, `insert into invites (id, invited_by_user_id, invited_to_team_id, invited_as_role, email)
		values ($1, $2, $3, 'viewer', 'Employee@Example.TEST')`, uuid.New(), owner, team); err != nil {
		t.Fatal(err)
	}
	if existing := callback(approve("feishu", 200), "existing", 200); existing.UserID != owner {
		t.Fatal("did not match the existing account by exact email")
	}
	a := approve("feishu", 200)
	row := callback(a, "first", 200)
	callback(a, "first", 400)
	var email, role string
	var sessions int
	err := deps.PgPool.QueryRow(ctx, `select u.email, m.role, (select count(*) from auth_sessions where user_id=$1)
		from users u join team_membership m on m.user_id=u.id where u.id=$1 and m.team_id=$2`, row.UserID, team).Scan(&email, &role, &sessions)
	if err != nil || email != "Employee@Example.TEST" || role != "viewer" || sessions != 0 {
		t.Fatalf("unexpected account, invitation role or web session: %v", err)
	}

	exchange := func(proof string) *httptest.ResponseRecorder {
		c, w := newTestGinContextForm("POST", "/oauth/token", url.Values{
			"grant_type": {"authorization_code"}, "code": {row.Code}, "client_id": {client}, "redirect_uri": {redirect}, "code_verifier": {proof},
		})
		h.MCPToken(c)
		return w
	}
	tokens := func(w *httptest.ResponseRecorder) mcpTokenPair {
		t.Helper()
		var data struct {
			AccessToken  string `json:"access_token"`
			RefreshToken string `json:"refresh_token"`
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &data) != nil || data.AccessToken == "" || data.RefreshToken == "" {
			t.Fatalf("expected MCP tokens, status %d", w.Code)
		}
		return mcpTokenPair{AccessToken: data.AccessToken, RefreshToken: data.RefreshToken}
	}
	if exchange(a.Binding).Code != 400 {
		t.Fatal("Feishu binding substituted for the client's PKCE verifier")
	}
	pair := tokens(exchange(verifier))
	if exchange(verifier).Code != 400 {
		t.Fatal("reused MCP code")
	}
	sessionID := sessionIDOf(t, pair.AccessToken)
	s := getMCPSession(ctx, t, sessionID)
	if s == nil || s.Provider == nil || *s.Provider != "feishu" || (s.ProviderToken != nil && *s.ProviderToken != "") {
		t.Fatal("expected a Feishu MCP session without a provider token")
	}

	web, err := authsession.NewAuthSession(deps.Config.AccessTokenSecret, deps.Config.RefreshTokenSecret, row.UserID, "feishu", json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	if err := web.Save(ctx, deps.PgPool, nil); err != nil {
		t.Fatal(err)
	}
	if other := callback(approve("feishu", 200), "again", 200); other.UserID != row.UserID {
		t.Fatal("same contact email did not reuse the account")
	}
	if err := authsession.RemoveSession(ctx, deps.PgPool, web.ID, nil); err != nil {
		t.Fatal(err)
	}

	app := uuid.New()
	seedApp(ctx, t, app, team, 30)
	router := buildMCPTestRouter()
	checkApps := func(token string) {
		t.Helper()
		content := extractTextContent(t, callMCPToolOn(t, router, token, "list_apps", nil))
		if !strings.Contains(content, app.String()) {
			t.Fatal("missing app from user's team after dashboard logout")
		}
	}
	checkApps(pair.AccessToken)

	// Refresh after the provider check interval without contacting Feishu.
	origValidate := mcpValidateProviderTokenFn
	mcpValidateProviderTokenFn = func(provider, _, _, _ string) error {
		t.Errorf("unexpected provider check for %s", provider)
		return authsession.ErrProviderAccessRevoked
	}
	t.Cleanup(func() { mcpValidateProviderTokenFn = origValidate })
	ageProviderCheck(ctx, t, sessionID)
	calls := transport.calls
	rotated := tokens(refreshTestToken(pair.RefreshToken, client))
	if rotated.RefreshToken == pair.RefreshToken || sessionIDOf(t, rotated.AccessToken) != sessionID {
		t.Fatal("expected native MCP token rotation within the same session")
	}
	if transport.calls != calls {
		t.Fatal("MCP refresh contacted Feishu")
	}
	checkApps(rotated.AccessToken)

	// Removing a credential must also stop an already-approved authorization.
	pending := approve("feishu", 200)
	calls = transport.calls
	setConfig(t, func(c *server.Config) { c.Feishu = nil })
	approve("feishu", 400)
	setConfig(t, func(c *server.Config) { c.Feishu = &feishu.Config{AppID: "cli_test"} })
	approve("feishu", 400)
	callback(pending, "disabled", 400)
	if transport.calls != calls {
		t.Fatal("disabled provider received an exchange request")
	}
}
