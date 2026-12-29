package feishu

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/mail"
	"net/url"
	"strings"
	"time"
)

const callbackPath = "/auth/callback/feishu"

func Challenge(verifier string) string {
	digest := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func (cfg *Config) AuthorizeURL(siteOrigin, state, challenge string) string {
	params := url.Values{
		"client_id": {cfg.AppID}, "redirect_uri": {siteOrigin + callbackPath},
		"state": {state}, "response_type": {"code"},
		"scope":          {"contact:user.email:readonly contact:user.base:readonly"},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"},
	}
	return "https://accounts.feishu.cn/open-apis/authen/v1/authorize?" + params.Encode()
}

type User struct {
	Name   string `json:"name"`
	Email  string `json:"email"`
	Avatar string `json:"avatar_url"`
}

var ErrDenied = errors.New("Feishu access denied")

// Keep provider errors distinct from a denied identity. Never log the provider
// response body, which can contain credentials or employee information.
func providerError(stage string, status int, code *int) error {
	value := -1
	if code != nil {
		value = *code
	}
	log.Printf("feishu login: stage=%s http_status=%d provider_code=%d", stage, status, value)
	if stage == "token" && value == 20010 {
		return ErrDenied
	}
	return errors.New("Feishu authentication request failed")
}

// Feishu endpoints report errors in code, including on HTTP 200.
type response struct {
	Code        *int   `json:"code"`
	AccessToken string `json:"access_token"`
	Data        User   `json:"data"`
}

var client = &http.Client{
	Timeout:       15 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func request(req *http.Request, stage string) (response, error) {
	var result response
	resp, err := client.Do(req)
	if err != nil {
		return result, err
	}
	defer resp.Body.Close()
	err = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&result)
	if resp.StatusCode != http.StatusOK || result.Code == nil || *result.Code != 0 {
		return response{}, providerError(stage, resp.StatusCode, result.Code)
	}
	return result, err
}

func (cfg *Config) Exchange(ctx context.Context, siteOrigin, code, verifier string) (User, error) {
	body, err := json.Marshal(map[string]string{
		"client_id": cfg.AppID, "client_secret": cfg.Secret,
		"grant_type": "authorization_code", "code": code,
		"code_verifier": verifier, "redirect_uri": siteOrigin + callbackPath,
	})
	if err != nil {
		return User{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://open.feishu.cn/open-apis/authen/v2/oauth/token", bytes.NewReader(body))
	if err != nil {
		return User{}, err
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	token, err := request(req, "token")
	if err != nil {
		return User{}, err
	}
	if token.AccessToken == "" {
		return User{}, providerError("token", http.StatusOK, token.Code)
	}
	req, err = http.NewRequestWithContext(ctx, http.MethodGet, "https://open.feishu.cn/open-apis/authen/v1/user_info", nil)
	if err != nil {
		return User{}, err
	}
	req.Header.Set("Authorization", "Bearer "+token.AccessToken)
	info, err := request(req, "user_info")
	if err != nil {
		return User{}, err
	}
	user := info.Data
	user.Email = strings.TrimSpace(user.Email)
	addr, parseErr := mail.ParseAddress(user.Email)
	if parseErr != nil || addr.Address != user.Email {
		log.Print("feishu login: missing or invalid email")
		return User{}, ErrDenied
	}
	if avatar, err := url.Parse(user.Avatar); err != nil || avatar.Scheme != "https" || avatar.Hostname() == "" || avatar.User != nil {
		user.Avatar = ""
	}
	if strings.TrimSpace(user.Name) == "" {
		user.Name = user.Email
	}
	return user, nil
}
