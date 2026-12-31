package server

import (
	"testing"

	"backend/libs/telemetry"

	"go.opentelemetry.io/otel"
)

func TestInitTracingWithoutCollector(t *testing.T) {
	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "")
	t.Setenv("OTEL_SERVICE_NAME", "ingest-worker")
	cfg := ServerConfig{OTel: telemetry.FromEnv()}
	traces, metrics := otel.GetTracerProvider(), otel.GetMeterProvider()

	shutdown := cfg.InitTracing()
	if err := shutdown(t.Context()); err != nil {
		t.Fatal(err)
	}
	if otel.GetTracerProvider() != traces || otel.GetMeterProvider() != metrics {
		t.Fatal("unconfigured telemetry must leave the global providers untouched")
	}
}
