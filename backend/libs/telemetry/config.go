// Package telemetry holds the opt-in OpenTelemetry settings shared by backend services.
package telemetry

import (
	"log"
	"os"
	"strings"
)

// Config's zero value disables server telemetry.
type Config struct {
	Endpoint    string
	ServiceName string
}

// FromEnv reads the same settings for exporter and HTTP middleware setup.
func FromEnv() Config {
	cfg := Config{
		Endpoint:    strings.TrimSpace(os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT")),
		ServiceName: os.Getenv("OTEL_SERVICE_NAME"),
	}
	if cfg.Enabled() && cfg.ServiceName == "" {
		log.Println("OTEL_SERVICE_NAME is not set for the configured OTLP collector")
	}
	return cfg
}

func (c Config) Enabled() bool {
	return c.Endpoint != ""
}
