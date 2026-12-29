# Self Host

The `self-host` directory contains all resources required for local development and self hosting. [Read the official self hosting guide](https://measure.sh/docs/hosting)

The dashboard and MCP always show Feishu, Google and GitHub. Only providers with both an ID and a secret can authenticate users. To restrict new sign-ins to users in the Feishu app's availability scope, configure only Feishu. Measure can renew existing sessions even after users revoke Feishu access. See [飞书登录与 MCP 授权配置](FEISHU.md).
