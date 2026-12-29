//go:build integration

package main

import (
	"backend/api/handlers"
	"backend/api/server"
	"backend/libs/authsession"
	"backend/libs/feishu"
	"backend/libs/measure"
	"backend/testinfra"
	"bytes"
	"crypto/rand"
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
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/stretchr/testify/require"
)

// Stub only Feishu's two remote calls. All API handlers, state consumption,
// migrations, authorization checks and session rotations use real Postgres.
type feishuTransport struct{ t *testing.T }

func (f feishuTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	var body string
	status := http.StatusOK
	switch req.URL.String() {
	case "https://open.feishu.cn/open-apis/authen/v2/oauth/token":
		var data map[string]string
		if err := json.NewDecoder(req.Body).Decode(&data); err != nil {
			return nil, err
		}
		if len(data["code_verifier"]) != 43 || data["client_secret"] != "fixture" || data["redirect_uri"] != "http://localhost:3100/auth/callback/feishu" || data["grant_type"] != "authorization_code" {
			f.t.Error("invalid token request")
		}
		body = fmt.Sprintf(`{"code":0,"access_token":%q}`, data["code"])
		switch data["code"] {
		case "removed":
			body = `{"code":20010,"access_token":"ignored"}`
		case "unavailable":
			status, body = http.StatusBadRequest, `{"code":20010}`
		case "no-token":
			body = `{"code":0}`
		case "pkce":
			status, body = http.StatusBadRequest, `{"code":20049}`
		}
	case "https://open.feishu.cn/open-apis/authen/v1/user_info":
		code := strings.TrimPrefix(req.Header.Get("Authorization"), "Bearer ")
		switch code {
		case "missing":
			body = `{"code":0,"data":{"enterprise_email":"unused@example.test"}}`
		case "empty":
			body = `{"code":0,"data":{"email":"","enterprise_email":"unused@example.test"}}`
		case "invalid":
			body = `{"code":0,"data":{"name":"刘龙","email":"not-an-email","enterprise_email":"unused@example.test"}}`
		case "name-only":
			body = `{"code":0,"data":{"name":"刘龙","enterprise_email":"unused@example.test"}}`
		case "blank-email":
			body = `{"code":0,"data":{"name":"刘龙","email":"  "}}`
		case "real-email":
			body = `{"code":0,"data":{"name":"刘龙","email":"real@example.test"}}`
		case "one", "renamed":
			body = fmt.Sprintf(`{"code":0,"data":{"tenant_key":"tenant","open_id":"one","email":"%s@example.test","enterprise_email":"unused@example.test"}}`, code)
		case "same-address":
			body = `{"code":0,"data":{"tenant_key":"other","open_id":"different","email":" one@example.test "}}`
		case "three-other-tab":
			body = `{"code":0,"data":{"email":" Three@example.test "}}`
		case "info-error":
			body = `{"code":1,"data":{"email":"ordinary@example.test"}}`
		default:
			body = fmt.Sprintf(`{"code":0,"data":{"email":%q}}`, code+"@example.test")
		}
	default:
		return nil, fmt.Errorf("unexpected provider URL")
	}
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
}

func TestFeishu(t *testing.T) {
	ctx := t.Context()
	pg, cleanup := testinfra.SetupPostgres(ctx)
	defer cleanup()
	orig := http.DefaultTransport
	http.DefaultTransport = feishuTransport{t}
	defer func() { http.DefaultTransport = orig }()
	cfg := &server.Config{
		Feishu:            &feishu.Config{AppID: "cli_test", Secret: "fixture"},
		SiteOrigin:        "http://localhost:3100",
		AccessTokenSecret: []byte("access"), RefreshTokenSecret: []byte("refresh"),
	}
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name          string
		config        server.Config
		feishuEnabled bool
	}{
		{"none", server.Config{}, false},
		{"incomplete", server.Config{
			OAuthGitHubKey: "gh", OAuthGoogleSecret: "google-secret",
			Feishu: &feishu.Config{AppID: "cli_test"},
		}, false},
		{"github only", server.Config{
			OAuthGitHubKey: "gh", OAuthGitHubSecret: "gh-secret",
			Feishu: &feishu.Config{Secret: "fixture"},
		}, false},
		{"feishu only", *cfg, true},
		{"all", server.Config{
			OAuthGitHubKey: "gh", OAuthGitHubSecret: "gh-secret",
			OAuthGoogleKey: "google-id", OAuthGoogleSecret: "google-secret", Feishu: cfg.Feishu,
		}, true},
	} {
		t.Run("login routes/"+tc.name, func(t *testing.T) {
			r := gin.New()
			registerRoutes(r, handlers.New(&server.Deps{Config: &tc.config, PgPool: pg}), nil)
			for _, path := range []string{"github", "google", "feishu/start", "feishu"} {
				state := base64.RawURLEncoding.EncodeToString([]byte("login-route-test-123456789-" + tc.name))
				body := fmt.Sprintf(`{"type":"init","state":%q}`, state)
				want := http.StatusOK
				if path == "feishu" {
					body = fmt.Sprintf(`{"state":%q,"code":"test","verifier":%q}`, state, strings.Repeat("v", 43))
					want = http.StatusUnauthorized
				}
				w := httptest.NewRecorder()
				r.ServeHTTP(w, httptest.NewRequest("POST", "/auth/"+path, strings.NewReader(body)))
				// Google and GitHub always accept init, even without local credentials.
				if strings.HasPrefix(path, "feishu") && !tc.feishuEnabled {
					require.Equal(t, http.StatusBadRequest, w.Code, path)
					require.JSONEq(t, `{"error":"Sign-in method is not configured"}`, w.Body.String(), path)
					continue
				}
				require.Equal(t, want, w.Code, path)
			}
		})
	}
	r := gin.New()
	registerRoutes(r, handlers.New(&server.Deps{Config: cfg, PgPool: pg}), nil)
	call := func(method, path, token string, body any) *httptest.ResponseRecorder {
		payload, _ := json.Marshal(body)
		req := httptest.NewRequest(method, path, bytes.NewReader(payload))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}
	check := func(w *httptest.ResponseRecorder, status int) map[string]any {
		t.Helper()
		require.Equal(t, status, w.Code)
		var data map[string]any
		if w.Body.Len() > 0 && w.Body.Bytes()[0] == '{' {
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &data))
		}
		return data
	}
	check(call("GET", "/auth/providers", "", nil), http.StatusNotFound)
	check(call("POST", "/auth/firebase", "", nil), http.StatusNotFound)
	check(call("POST", "/mcp", "", nil), http.StatusGone)
	check(call("POST", "/auth/feishu/start", "", map[string]string{"state": "malformed"}), 400)
	start := func(code string) map[string]any {
		t.Helper()
		var nonce [32]byte
		rand.Read(nonce[:])
		state := base64.RawURLEncoding.EncodeToString(fmt.Appendf(nil, `{"random":"%x","path":""}`, nonce))
		payload := check(call("POST", "/auth/feishu/start", "", map[string]string{"state": state}), 200)
		u, err := url.Parse(payload["url"].(string))
		require.NoError(t, err)
		require.Equal(t, "https://accounts.feishu.cn/open-apis/authen/v1/authorize", u.Scheme+"://"+u.Host+u.Path)
		hash := sha256.Sum256([]byte(payload["verifier"].(string)))
		require.Equal(t, base64.RawURLEncoding.EncodeToString(hash[:]), u.Query().Get("code_challenge"))
		require.Equal(t, "S256", u.Query().Get("code_challenge_method"))
		require.Equal(t, "contact:user.email:readonly contact:user.base:readonly", u.Query().Get("scope"))
		require.Equal(t, state, u.Query().Get("state"))
		stored, err := authsession.GetOAuthState(ctx, pg, state+"."+u.Query().Get("code_challenge"), "feishu")
		require.NoError(t, err)
		require.NotContains(t, stored.State, payload["verifier"].(string))
		payload["state"], payload["code"] = state, code
		return payload
	}
	login := func(body any) *httptest.ResponseRecorder { return call("POST", "/auth/feishu", "", body) }
	for _, id := range []string{"missing", "empty", "name-only", "blank-email", "invalid", "removed", "unavailable"} {
		check(login(start(id)), 403)
	}
	for _, id := range []string{"pkce", "no-token", "info-error"} {
		check(login(start(id)), http.StatusBadGateway)
	}
	invalid := start("wrong")
	verifier := invalid["verifier"]
	invalid["verifier"] = strings.Repeat("x", 43)
	check(login(invalid), 401)
	invalid["verifier"] = verifier
	check(login(invalid), 200)

	// Both callbacks have the correct proof, but only one can consume it.
	duplicate := start("duplicate")
	results := make(chan int, 2)
	for range 2 {
		go func() { results <- login(duplicate).Code }()
	}
	require.ElementsMatch(t, []int{200, 401}, []int{<-results, <-results})

	// Starting a second login must not discard the first pending state after five minutes.
	a := start("one")
	key := a["state"].(string) + "." + feishu.Challenge(a["verifier"].(string))
	updated, err := pg.Exec(ctx, "update auth_states set created_at=now()-interval '6 minutes' where state=$1", key)
	require.NoError(t, err)
	require.EqualValues(t, 1, updated.RowsAffected())
	b := start("two")
	ch := make(chan *httptest.ResponseRecorder, 1)
	go func() { ch <- login(a) }()
	two := check(login(b), 200)
	one := check(<-ch, 200)
	require.NotEqual(t, one["own_team_id"], two["own_team_id"])
	check(login(a), 401)
	first, second := one["access_token"].(string), two["access_token"].(string)
	user := func(at string) map[string]any {
		return check(call("GET", "/auth/session", at, nil), 200)["user"].(map[string]any)
	}
	byEmail := check(login(start("real-email")), 200)
	require.Equal(t, "real@example.test", user(byEmail["access_token"].(string))["email"])
	assertTeams := func(at string, want map[string]string) {
		t.Helper()
		w := call("GET", "/teams", at, nil)
		check(w, 200)
		var teams []struct{ ID, Role string }
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &teams))
		require.Len(t, teams, len(want))
		got := make(map[string]string)
		for _, team := range teams {
			got[team.ID] = team.Role
		}
		require.Equal(t, want, got)
	}
	id := user(first)["id"]
	require.NotEqual(t, id, user(second)["id"])
	for _, session := range []map[string]any{one, two} {
		at, personal := session["access_token"].(string), session["own_team_id"].(string)
		current := user(at)
		require.Equal(t, current["id"], session["user_id"])
		require.Equal(t, personal, current["own_team_id"])
		assertTeams(at, map[string]string{personal: "owner"})
		roles := check(call("GET", "/teams/"+personal+"/authz", at, nil), 200)
		require.Len(t, roles["members"], 1)
		require.Contains(t, roles["can_invite_roles"], "owner")
		require.Equal(t, true, roles["can_rename_team"])
		check(call("GET", "/prefs/notifPrefs", at, nil), 200)
	}

	// Native account lookup distinguishes this address from two@example.test.
	existing := measure.NewUser("Existing", "Two@example.test")
	require.NoError(t, existing.Save(ctx, pg, nil))
	matched := check(login(start("Two")), 200)
	require.Equal(t, *existing.ID, matched["user_id"])
	require.Equal(t, *existing.ID, user(matched["access_token"].(string))["id"])

	// App access follows team membership and the current role, even within
	// the same Feishu session.
	team := check(call("POST", "/teams", first, map[string]string{"name": "Company"}), 201)["id"].(string)
	path := "/teams/" + team
	app := check(call("POST", path+"/apps", first, map[string]string{"name": "Shared"}), 201)
	keyPath := "/apps/" + app["id"].(string) + "/apiKey"
	check(call("GET", path+"/apps", second, nil), 403)
	check(call("PATCH", keyPath, second, nil), 403)
	check(call("POST", path+"/invite", first, []map[string]string{
		{"email": "two@example.test", "role": "viewer"},
		{"email": "Three@example.test", "role": "developer"},
	}), 200)
	check(call("GET", path+"/apps", second, nil), 200)
	check(call("PATCH", keyPath, second, nil), 403)
	memberPath := path + "/members/" + user(second)["id"].(string)
	check(call("PATCH", memberPath+"/role", first, map[string]string{"role": "admin"}), 200)
	check(call("PATCH", keyPath, second, nil), 200)

	// An invitation sent before signup is consumed once using the contact email.
	var inviteID string
	require.NoError(t, pg.QueryRow(ctx, "select id from invites where email='Three@example.test'").Scan(&inviteID))
	invite := map[string]string{"invite_id": inviteID}
	check(call("POST", "/auth/validateInvite", "", invite), 200)
	tabA, tabB := start("Three"), start("three-other-tab")
	three := check(login(tabA), 200)
	third, personal := three["access_token"].(string), three["own_team_id"].(string)
	require.Equal(t, "Three@example.test", user(third)["email"])
	memberships := map[string]string{personal: "owner", team: "developer"}
	assertTeams(third, memberships)
	check(call("POST", "/auth/validateInvite", "", invite), 404)

	// The other tab finishes after signup with whitespace around the same address.
	otherTab := check(login(tabB), 200)
	tabToken := otherTab["access_token"].(string)
	require.Equal(t, personal, otherTab["own_team_id"])
	require.Equal(t, user(third)["id"], user(tabToken)["id"])
	assertTeams(tabToken, memberships)
	check(call("DELETE", path+"/members/"+user(third)["id"].(string), first, nil), 200)
	check(call("GET", path+"/apps", third, nil), 403)
	again := check(login(start("Three")), 200)
	require.Equal(t, personal, again["own_team_id"])
	assertTeams(again["access_token"].(string), map[string]string{personal: "owner"})

	// A new contact email is a different account even with unchanged provider IDs and enterprise_email.
	renamed := check(login(start("renamed")), 200)
	renamedToken := renamed["access_token"].(string)
	require.NotEqual(t, id, user(renamedToken)["id"])
	require.Equal(t, "renamed@example.test", user(renamedToken)["email"])
	require.NotEqual(t, one["own_team_id"], renamed["own_team_id"])
	check(call("GET", path+"/apps", renamedToken, nil), 403)

	// A matching contact email retains the original roles
	// regardless of which provider identifiers accompany it.
	otherDevice := check(login(start("same-address")), 200)
	deviceToken := otherDevice["access_token"].(string)
	require.Equal(t, id, user(deviceToken)["id"])
	require.Equal(t, "one@example.test", user(deviceToken)["email"])
	require.Equal(t, one["own_team_id"], otherDevice["own_team_id"])
	assertTeams(deviceToken, map[string]string{one["own_team_id"].(string): "owner", team: "owner"})

	refresh := one["refresh_token"].(string)
	token, err := jwt.Parse(refresh, func(*jwt.Token) (any, error) { return cfg.RefreshTokenSecret, nil })
	require.NoError(t, err)
	claims := token.Claims.(jwt.MapClaims)
	require.InDelta(t, time.Now().Add(168*time.Hour).Unix(), claims["exp"], 10)
	sid := claims["sid"]
	require.Equal(t, sid, one["session_id"])
	// Simulate a refresh with only a minute left on the original session.
	nearExpiry := time.Now().Add(time.Minute)
	claims["exp"] = nearExpiry.Unix()
	refresh, err = token.SignedString(cfg.RefreshTokenSecret)
	require.NoError(t, err)
	_, err = pg.Exec(ctx, "update auth_sessions set rt_expiry_at=$2 where id=$1", sid, nearExpiry)
	require.NoError(t, err)
	rotate := func() *httptest.ResponseRecorder { return call("POST", "/auth/refresh", refresh, nil) }
	go func() { ch <- rotate() }()
	pair := check(rotate(), 200)
	concurrent := check(<-ch, 200)
	require.Equal(t, pair["refresh_token"], concurrent["refresh_token"])
	var rotated, accessExpiry, refreshExpiry time.Time
	require.NoError(t, pg.QueryRow(ctx, "select rt_rotated_at,at_expiry_at,rt_expiry_at from auth_sessions where id=$1", sid).
		Scan(&rotated, &accessExpiry, &refreshExpiry))
	require.WithinDuration(t, rotated.Add(30*time.Minute), accessExpiry, time.Second)
	require.WithinDuration(t, rotated.Add(7*24*time.Hour), refreshExpiry, time.Second)
	checkExpiry := func(name string, key []byte, expiry time.Time) {
		t.Helper()
		token, err := jwt.Parse(pair[name].(string), func(*jwt.Token) (any, error) { return key, nil })
		require.NoError(t, err)
		require.Equal(t, float64(expiry.Unix()), token.Claims.(jwt.MapClaims)["exp"])
	}
	checkExpiry("access_token", cfg.AccessTokenSecret, accessExpiry)
	checkExpiry("refresh_token", cfg.RefreshTokenSecret, refreshExpiry)
	require.Equal(t, id, user(pair["access_token"].(string))["id"])

	// Native logout removes this session and its refresh grant. Ordinary API
	// calls still accept the signed access token until its own expiry.
	check(call("DELETE", "/auth/signout", otherDevice["refresh_token"].(string), nil), 200)
	check(call("GET", "/auth/session", deviceToken, nil), 401)
	check(call("POST", "/auth/refresh", otherDevice["refresh_token"].(string), nil), 401)
	check(call("GET", "/teams", deviceToken, nil), 200)
	access, err := jwt.Parse(deviceToken, func(*jwt.Token) (any, error) { return cfg.AccessTokenSecret, nil })
	require.NoError(t, err)
	access.Claims.(jwt.MapClaims)["exp"] = time.Now().Add(-time.Minute).Unix()
	expiredToken, err := access.SignedString(cfg.AccessTokenSecret)
	require.NoError(t, err)
	check(call("GET", "/teams", expiredToken, nil), 401)
	require.Equal(t, id, user(pair["access_token"].(string))["id"])
}
