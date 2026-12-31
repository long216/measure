package telemetry

import (
	"os"
	"testing"
)

func TestFromEnv(t *testing.T) {
	const key = "OTEL_EXPORTER_OTLP_ENDPOINT"
	t.Setenv("OTEL_SERVICE_NAME", "measure")
	t.Setenv("OTEL_INSECURE_MODE", "true")
	t.Setenv(key, "")
	if err := os.Unsetenv(key); err != nil {
		t.Fatal(err)
	}
	if FromEnv().Enabled() {
		t.Fatal("a service name alone must not enable telemetry")
	}

	for _, tc := range []struct {
		name, input, want string
	}{
		{"empty", "", ""},
		{"whitespace", " \t\n ", ""},
		{"configured", "collector:4317", "collector:4317"},
		{"padded", "  collector:4317 ", "collector:4317"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv(key, tc.input)
			got := FromEnv()
			if got.Enabled() != (tc.want != "") || got.Endpoint != tc.want || got.ServiceName != "measure" {
				t.Fatalf("unexpected telemetry config %+v", got)
			}
		})
	}
}
