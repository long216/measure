package handlers

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"backend/libs/authsession"
	"backend/libs/feishu"
	"backend/libs/measure"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const feishuProvider = "feishu"

func (h Handlers) RequireFeishu(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
	if !h.Deps.Config.Feishu.Configured() {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Sign-in method is not configured"})
	}
}

// Bind the dashboard's OAuth state to the PKCE challenge. Only the browser's
// HttpOnly cookie retains the verifier between requests.
func feishuState(state, challenge string) string {
	return state + "." + challenge
}

func (h Handlers) StartFeishu(c *gin.Context) {
	var input struct {
		State string `json:"state" binding:"required,min=32,max=256,base64rawurl"`
	}
	if c.ShouldBindJSON(&input) != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	var buf [32]byte
	rand.Read(buf[:])
	verifier := base64.RawURLEncoding.EncodeToString(buf[:])
	challenge := feishu.Challenge(verifier)
	state := authsession.AuthState{State: feishuState(input.State, challenge), OAuthProvider: feishuProvider}
	if err := state.Save(c.Request.Context(), h.Deps.PgPool); err != nil {
		c.AbortWithStatus(http.StatusServiceUnavailable)
		return
	}
	cfg := h.Deps.Config
	authURL := cfg.Feishu.AuthorizeURL(cfg.SiteOrigin, input.State, challenge)
	c.JSON(http.StatusOK, gin.H{"url": authURL, "verifier": verifier})
}

func (h Handlers) SigninFeishu(c *gin.Context) {
	var input struct {
		State    string `json:"state" binding:"required,min=32,max=256,base64rawurl"`
		Verifier string `json:"verifier" binding:"required,len=43,base64rawurl"`
		Code     string `json:"code" binding:"required,max=4096"`
	}
	if c.ShouldBindJSON(&input) != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	ctx := c.Request.Context()
	state := feishuState(input.State, feishu.Challenge(input.Verifier))
	consumed, err := authsession.ConsumeOAuthState(ctx, h.Deps.PgPool, state, feishuProvider)
	if err != nil {
		c.AbortWithStatus(http.StatusServiceUnavailable)
		return
	}
	if !consumed {
		c.AbortWithStatus(http.StatusUnauthorized)
		return
	}
	user, err := h.Deps.Config.Feishu.Exchange(ctx, h.Deps.Config.SiteOrigin, input.Code, input.Verifier)
	if errors.Is(err, feishu.ErrDenied) {
		c.AbortWithStatus(http.StatusForbidden)
		return
	}
	if err != nil {
		c.AbortWithStatus(http.StatusBadGateway)
		return
	}
	deps := h.Deps
	account, team, err := h.feishuAccount(ctx, user)
	if err != nil {
		c.AbortWithStatus(http.StatusInternalServerError)
		return
	}
	meta, err := json.Marshal(map[string]string{"avatar_url": user.Avatar})
	if err != nil {
		c.AbortWithStatus(http.StatusInternalServerError)
		return
	}
	session, err := authsession.NewAuthSession(deps.Config.AccessTokenSecret, deps.Config.RefreshTokenSecret, uuid.MustParse(*account.ID), feishuProvider, meta)
	if err != nil || session.Save(ctx, deps.PgPool, nil) != nil {
		c.AbortWithStatus(http.StatusInternalServerError)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"access_token":  session.AccessToken,
		"refresh_token": session.RefreshToken,
		"session_id":    session.ID,
		"user_id":       session.UserID,
		"own_team_id":   team.ID,
	})
}

// Follow the same account and invitation flow as SigninGitHub and SigninGoogle.
func (h Handlers) feishuAccount(ctx context.Context, user feishu.User) (*measure.User, *measure.Team, error) {
	pg := h.Deps.PgPool
	billing := h.Deps.Config.IsBillingEnabled()
	account, err := measure.FindUserByEmail(ctx, pg, user.Email)
	if err != nil {
		return nil, nil, err
	}
	if account != nil {
		if err := account.TouchLastSignInAt(ctx, pg); err != nil {
			return nil, nil, err
		}
		team, err := measure.EnsureDefaultTeam(ctx, pg, billing, account)
		return account, team, err
	}

	account = measure.NewUser(user.Name, user.Email)
	if err := account.Save(ctx, pg, nil); err != nil {
		return nil, nil, err
	}
	if err := measure.CreateNotifPref(pg, uuid.MustParse(*account.ID)); err != nil {
		log.Print("feishu login: unable to create notification preferences")
	}
	team, err := measure.CreatePersonalTeam(ctx, pg, billing, account)
	if err != nil {
		return nil, nil, err
	}
	if err := measure.AddNewUserToInvitedTeams(ctx, pg, *account.ID, user.Email); err != nil {
		log.Print("feishu login: unable to apply team invitations")
	}
	return account, team, nil
}
