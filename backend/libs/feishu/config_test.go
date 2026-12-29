package feishu

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadConfig(t *testing.T) {
	path := filepath.Join(t.TempDir(), "secret")
	if err := os.WriteFile(path, []byte("file-secret\n"), 0600); err != nil {
		t.Fatal(err)
	}

	for _, tc := range []struct {
		name, id, secret, file, wantID, wantSecret string
	}{
		{"disabled", "", "", "", "", ""},
		{"missing id", " ", "secret", "", "", ""},
		{"missing secret", "id", "\t", "", "", ""},
		{"missing file", "id", "", path + ".missing", "", ""},
		{"environment first", " id ", " secret ", path, "id", "secret"},
		{"mounted file", "id", "", path, "id", "file-secret"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("OAUTH_FEISHU_APP_ID", tc.id)
			t.Setenv("OAUTH_FEISHU_SECRET", tc.secret)
			t.Setenv("OAUTH_FEISHU_SECRET_FILE", tc.file)
			cfg := LoadConfig()
			if cfg.Configured() != (tc.wantID != "") {
				t.Fatal("unexpected Feishu configuration status")
			}
			if cfg != nil && (cfg.AppID != tc.wantID || cfg.Secret != tc.wantSecret) {
				t.Fatal("unexpected Feishu credentials")
			}
		})
	}
}
