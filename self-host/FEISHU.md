# Measure 内网版飞书登录与 MCP 授权

网页登录页和 MCP 授权页（点击「允许」后）都显示飞书、Google 和 GitHub 三个登录按钮。可任选一种或多种方式，分别配置 ID 和 Secret。凭据不完整时，Google 或 GitHub 仍可能跳转到第三方授权页，但无法完成登录或授权。

**公司内网如需由飞书统一控制准入，请只配置飞书。** 同时启用 Google 或 GitHub 后，非飞书用户也能通过对应方式登录和授权 MCP，不受飞书应用可用范围限制。

Measure 按邮箱精确匹配账号和团队邀请。不同登录方式返回的地址完全一致（包括大小写）时，用户会进入同一个账号。

## 配置飞书自建应用

1. 在飞书开放平台创建企业自建应用。在[应用可用范围](https://open.feishu.cn/document/home/introduction-to-scope-and-authorization/availability)中直接选择员工，无需调整组织架构。移除应用所有者前应先交接所有权。
2. 将 OAuth 重定向 URL 设置为 `https://measure.example.com/auth/callback/feishu`。替换为实际内网域名，协议、域名和端口应与 Dashboard 地址一致。浏览器登录入口为 `/auth/login`。
3. 在权限管理中导入[登录权限 JSON](feishu-login-scopes.json)，或粘贴下方内容。网页和 MCP 都请求用户邮箱信息和用户基本信息。若飞书通讯录中的联系邮箱 `email` 为空或格式无效，网页登录和 MCP 授权都会失败。

```json
{
  "scopes": {
    "tenant": [],
    "user": ["contact:user.email:readonly", "contact:user.base:readonly"]
  }
}
```

4. 创建版本并完成发布审批。从「凭证与基础信息」获取 App ID 和 App Secret。切勿把密钥或调试令牌贴到工单或代码中。

## 部署和网络

在 `self-host` 目录运行安装向导。将不需要的登录方式的 ID 留空即可跳过。已有部署直接编辑 `.env`，无需重新运行向导。只使用 Google 或 GitHub 的旧部署可以省略所有飞书变量。升级前请检查 `.env` 和部署环境，清除未使用的凭据和示例占位值。非空占位值也会被视为已配置。

| 登录方式 | ID | 密钥 | Dashboard 回调路径 |
| --- | --- | --- | --- |
| 飞书 | `OAUTH_FEISHU_APP_ID` | `OAUTH_FEISHU_SECRET` | `/auth/callback/feishu` |
| Google | `OAUTH_GOOGLE_KEY` | `OAUTH_GOOGLE_SECRET` | `/auth/callback/google` |
| GitHub | `OAUTH_GITHUB_KEY` | `OAUTH_GITHUB_SECRET` | `/auth/callback/github` |

API 和 Agent 使用相同的凭据。Compose 只向这两个后端服务挂载密钥。独立运行服务时也可通过对应的 `_SECRET_FILE` 变量指定密钥文件，例如 `OAUTH_FEISHU_SECRET_FILE`。Compose 将 Google 和 GitHub 的公开 ID 分别传给 Dashboard 的 `NEXT_PUBLIC_OAUTH_GOOGLE_KEY` 和 `NEXT_PUBLIC_OAUTH_GITHUB_KEY`。

| 配置项 | 设置 |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Dashboard 根地址，例如 `https://measure.example.com`，末尾不要加 `/`。Compose 将此值传给 API 和 Agent 的 `SITE_ORIGIN`。生产环境请使用 HTTPS，确保浏览器能在回调时发送 Secure Cookie |
| `NEXT_PUBLIC_AGENT_BASE_URL` | 客户端可访问的 Agent 根地址，例如 `https://measure-agent.example.com`，不含 `/mcp` 或尾斜杠 |
| `AGENT_BASE_URL` | Dashboard 在服务端调用 Agent 的地址。Compose 默认使用 `http://agent:8084` |
| `SESSION_ACCESS_SECRET`、`SESSION_REFRESH_SECRET` | API 和 Agent 共用这组密钥。开发向导使用固定默认值，仅供本地开发。生产向导分别随机生成两项密钥 |

- 修改登录凭据后请重新创建 API 和 Agent 容器。生产环境可执行 `docker compose -f compose.yml -f compose.prod.yml up -d --no-deps --force-recreate api agent`。若新增、修改或清空 Google 或 GitHub 的公开 ID，还需重新构建 Dashboard，执行 `docker compose -f compose.yml -f compose.prod.yml up -d --build --no-deps dashboard`。
- 配置 SMTP 以发送团队邀请和告警邮件。Slack 集成可按需配置。
- 允许 API 和 Agent 通过 HTTPS 访问 `open.feishu.cn`。员工的浏览器需能访问 `accounts.feishu.cn` 及内网回调地址。反向代理应保留 Cookie，避免记录回调查询参数、令牌及带签名的附件地址。
- 限制 Dashboard、管理 API、Agent、附件代理和对象存储只能从内网或 VPN 访问。若 SDK 需公网接入，请单独配置上报入口。Compose 的端口映射不会自动实现内网隔离。

## 身份与会话

[授权码](https://open.feishu.cn/document/common-capabilities/sso/api/obtain-oauth-code)使用一次性 state 和 PKCE S256。[换取用户令牌](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/authentication-management/access-token/get-user-access-token)时飞书检查应用可用范围。Measure 从[登录用户信息](https://open.feishu.cn/document/server-docs/authentication-management/login-state-management/get)读取以下字段。

| 飞书字段 | Measure 字段 |
| --- | --- |
| `email` | `email` |
| `name` | `name` |
| `avatar_url` | `avatar_url` |

**请核实联系邮箱的归属，避免将仍关联 Measure 账号的邮箱分配给其他员工。** 飞书不会实时验证用户是否拥有该邮箱。使用同一邮箱的新持有人登录后会进入原账号，继承其团队权限。员工更换邮箱后，旧账号和权限不会自动迁移，新地址没有对应账号时会创建新账号。改名或回收邮箱前，请交接团队所有权、撤销原账号的会话和旧地址的邀请，并核对新地址的团队权限。

网页和 MCP 各自使用 Measure 原生 JWT 和刷新机制。

| 会话 | 访问令牌有效期 | 刷新令牌有效期 |
| --- | --- | --- |
| 网页 | 30 分钟 | 7 天 |
| MCP | 30 分钟 | 90 天 |

每次成功刷新后，Measure 重新计算刷新令牌的有效期。网页和 MCP 会话都由 Measure 自行续期，续期时不复查飞书授权。**在飞书撤销授权后，已有的网页和 MCP 会话仍可续期。** 退出网页只撤销当前设备的网页会话，其他设备和 MCP 连接仍可继续使用。

附件签名链接自签发起有效 48 小时，独立于登录会话。即使用户已退出，链接在签名过期前仍可能可用。

## 连接 MCP 客户端

MCP 独立发起飞书 OAuth 授权，与网页共用同一个飞书应用和 `/auth/callback/feishu` 回调。客户端沿用本次飞书授权所对应账号的团队和角色权限。拥有写入权限的账号还可以通过 MCP 修改看板或漏斗，请只授权可信客户端。

1. 将 Agent 内网域名反向代理到服务的 `8084` 端口，保留 `/mcp`、`/.well-known/` 和 `/oauth/` 路径及 `Authorization` 请求头。确保浏览器和 MCP 客户端能通过内网或 VPN 访问相应域名。
2. 在客户端填写 `https://measure-agent.example.com/mcp`，替换为实际 Agent 域名。内置的 `list_apps` 等数据工具在 `AGENT_ENABLED=false` 时即可使用。使用 `ask_question` 才需要启用 Agent 的模型功能并配置模型凭据。
3. 浏览器会打开 Measure 授权页。核对客户端和返回地址后选择允许或拒绝。选择允许后，使用飞书完成授权。此流程无需预先登录 Dashboard，也不会切换已有的网页账号。

## 管理团队与成员

1. 新员工首次登录时，Measure 为其创建个人团队，员工是该团队的 Owner。需要协作时，由负责人在 Measure 中创建公司团队，并在该团队内创建应用。
2. 在团队页面填写员工的邮箱并选择 Owner、Admin、Developer 或 Viewer。已有 Measure 账号的员工会直接加入团队。尚未注册的员工首次登录时会加入所有与邮箱匹配且邀请仍有效的团队。团队邀请无法授予飞书登录资格。
3. 员工通过侧栏切换到公司团队。权限按当前团队中的角色生效，个人团队的 Owner 身份不会带来其他团队的管理权限。

**移出飞书应用可用范围后，已有会话没有固定的失效时限。** 员工离职时，请移除应用可用资格和内网及 VPN 访问权限，交接团队所有权，移除团队成员并撤销待处理邀请。运维人员还需在 Measure 服务端分别撤销该员工的全部网页会话（`auth_sessions`）、MCP 会话（`mcp_auth_sessions`）和待兑换的 MCP 授权码（`mcp_auth_codes`）。撤销会阻止续期，已签发的访问令牌仍可能有效至到期。

## 上线验收

- 两位未获团队邀请的员工分别从浏览器登录。确认各自拥有个人团队，无法查看对方的应用。
- 一人在公司团队创建测试应用，邀请另一人为 Viewer。确认对方可以切换团队、查看应用，但无法轮换 API Key。改为 Admin 后确认可管理应用。移出团队并重新登录，确认对方不会自动重新加入。
- 提前邀请一位尚未注册的员工，确认该员工首次用对应联系邮箱登录后可以切换到受邀团队。
- 确认应用范围外的员工不能用飞书登录。移出一位普通员工，确认飞书配置生效后其新飞书登录被拒绝。
- 同一账号在两台设备登录，退出其中一台后确认另一台可用。确认成功刷新后有效期延长至刷新后的第 7 天，刷新令牌过期后需重新登录。
- 在网页已登录和未登录时分别从 MCP 客户端发起授权。测试拒绝授权和通过飞书授权。用 `list_apps` 核对可见应用，确认退出网页后 MCP 仍能访问和刷新。单独撤销 MCP 会话后，确认该客户端无法续期。
- 在飞书侧撤销授权，确认已有的网页和 MCP 会话仍可续期。
- 确认登录页和 MCP 授权页（点击「允许」后）都显示三个登录按钮，缺少凭据的方式无法完成登录或授权。检查外网无法请求管理 API、MCP 或读取附件。
