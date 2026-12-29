// Package feishu shares OAuth between the dashboard and MCP.
package feishu

import (
	"backend/libs/secret"
	"log"
	"os"
	"strings"
)

type Config struct {
	AppID  string
	Secret string
}

func (cfg *Config) Configured() bool {
	return cfg != nil && cfg.AppID != "" && cfg.Secret != ""
}

func LoadConfig() *Config {
	appID := strings.TrimSpace(os.Getenv("OAUTH_FEISHU_APP_ID"))
	if appID == "" {
		return nil
	}
	appSecret, err := secret.FromEnvOrFile("OAUTH_FEISHU_SECRET")
	if err != nil || appSecret == "" {
		log.Print("ignoring OAUTH_FEISHU_APP_ID because OAUTH_FEISHU_SECRET is missing or unreadable")
		return nil
	}
	return &Config{AppID: appID, Secret: appSecret}
}
