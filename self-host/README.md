# Self Host

The `self-host` directory contains all resources required for local development and self hosting. [Read the official self hosting guide](https://measure.sh/docs/hosting)

The dashboard and MCP always show Feishu, Google and GitHub. Only providers with both an ID and a secret can authenticate users. To restrict new sign-ins to users in the Feishu app's availability scope, configure only Feishu. Measure can renew existing sessions even after users revoke Feishu access. See [飞书登录与 MCP 授权配置](FEISHU.md).

## Server telemetry

New installations leave OpenTelemetry off. To enable it, set `OTEL_EXPORTER_OTLP_ENDPOINT` in `.env` to your OTLP collector's `host:port`. Set `OTEL_INSECURE_MODE=false` for TLS.

Upgrades preserve existing settings. Older installers supplied a collector address automatically. To disable export, clear `OTEL_EXPORTER_OTLP_ENDPOINT` in `.env`, unset any shell override, and recreate the backend containers. This setting does not affect app data ingestion.
