<p align="center">
  <a href="./CONTRIBUTING.md">English</a> · <strong>简体中文</strong>
</p>

# Measure 贡献指南

## 贡献流程

- 每项新功能或缺陷都要先在[项目看板](https://github.com/orgs/measure-sh/projects/5)上创建任务。
- 将每项任务转换为 GitHub Issue。
- 提交 Pull Request（PR）时，请关联已有的 Issue，并确保该 Issue 关联了看板上的任务。
- 每个 PR 至少需要一名维护者审核并批准，才能合并。

## 搭建本地开发环境

> [!TIP]
>
> 如果你只是想试用 Measure，请参阅[自部署指南](https://measure.sh/docs/hosting)或[仓库中的中文版](./frontend/dashboard/content/docs-zh/hosting/index.mdx)。
>
> **自部署指南是官方推荐的试用方式。**

### 环境要求

- Docker ≥ v26.1.3
- Docker Compose ≥ 2.27.3
- Node.js LTS

克隆仓库后，建议先完成以下初始化步骤。所有核心维护者都**必须**完成这些步骤。

> [!NOTE]
>
> 运行下列命令需要安装 [Node.js](https://nodejs.org/)，建议始终使用长期支持版（`lts`）。
> 如果还没有安装 Node.js，可以按照 [fnm 安装说明](https://github.com/Schniz/fnm?tab=readme-ov-file#installation)安装 [fnm（Fast Node Manager）](https://github.com/Schniz/fnm)，用它管理 Node.js 版本。

在仓库根目录运行以下命令。

```sh
npm install
npm run prepare
```

这些命令会安装所需依赖并配置 Git 钩子。每份克隆的仓库只需初始化一次。

### 初始化配置

进入 `self-host` 目录。

```sh
cd self-host
```

启动配置向导，生成适用于本地开发的环境变量文件。

```sh
./config.sh --development --wizard
```

### 启动服务

完成配置后，用 Docker Compose 启动所有服务。首次启动时，加入 `--profile migrate` 以执行数据库迁移。

```sh
docker compose --profile migrate up
```

> [!NOTE]
>
> #### Compose 配置组
>
> `migrate` 配置组中的迁移操作可以重复执行。后续启动时，可以继续带上这个参数，也可以省略。

也可以分两步构建镜像和启动容器。

```sh
docker compose build
docker compose --profile migrate up
```

如果正在升级旧环境，还需按[对应版本的迁移指南](./frontend/dashboard/content/docs-zh/hosting/migration-guides/index.mdx)完成数据回填。英文原文中的 `v0.9.x-data-backfills.sh` 在当前分支已更名，路径如下。

```sh
./migrations/v0.10.x-data-backfills-1.sh
```

要让 Docker Compose 自动监视文件变化，可以使用以下任一命令。

```sh
docker compose watch
# 或者
docker compose up --watch
```

### 本地大语言模型

Slack 中的 Measure Agent 和文档问答默认使用 OpenRouter。要在自己的机器上运行模型，可以使用 [llama.cpp](https://github.com/ggml-org/llama.cpp)。下面以 Qwen4 35B A3B 为例。

安装 llama.cpp 后，启动模型服务。首次启动时会自动下载模型。

```sh
llama-server -hf unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_XL --no-mmproj \
  --alias qwen4-35b-a3b --host 127.0.0.1 --port 8089 \
  -c 131072 -np 1 -ub 2048 --cache-ram 4096 --reasoning off \
  --temp 0.7 --top-p 0.8 --top-k 20 --min-p 0 --presence-penalty 1.5 \
  --spec-type draft-mtp --spec-draft-n-max 2
```

然后在 `self-host` 目录中运行以下命令。这里指定的环境变量会覆盖 `.env` 文件中的同名配置。

```sh
LLM_CUSTOM_URL=http://host.docker.internal:8089/v1 \
LLM_AGENT_KEY=local-key \
LLM_DOCS_CHAT_KEY=local-key \
LLM_AGENT_MODEL_SMALL=local/qwen4-35b-a3b \
LLM_AGENT_MODEL_MEDIUM=local/qwen4-35b-a3b \
LLM_AGENT_MODEL_LARGE=local/qwen4-35b-a3b \
LLM_AGENT_CUSTOM_COMPACTION_THRESHOLD=64000 \
docker compose up --build --watch
```

llama.cpp 会忽略 API 密钥，但 Measure 服务仍要求这些变量有值。要切回 OpenRouter，启动服务时去掉上述临时环境变量即可。

`LLM_AGENT_CUSTOM_COMPACTION_THRESHOLD` 用于设置 Slack 中的 Agent 在对话达到多少个 token 后开始总结早期消息。Agent 在开始下一轮对话前检查上一轮结束时的 token 数。请将阈值设得明显低于 `-c` 指定的上下文窗口大小，给触发阈值的那一轮问答留出足够的空间。

模型服务启动后，首次提问可能要等几分钟，因为模型需要读取完整的提示词。后续提问可以复用提示词，响应会快得多。

### 停止服务

依次运行以下命令，停止所有服务并移除容器。

```sh
docker compose --profile migrate stop
docker compose --profile migrate down
```

## 故障排查

如果本地环境状态不一致，可以重置环境。

> [!CAUTION]
>
> **以下命令会删除 Measure 的所有数据卷及其中的全部数据。** 它还会停止容器，并移除镜像、孤立容器和网络。

```sh
# 停止所有容器，并移除镜像、孤立容器、数据卷和网络
docker compose down --rmi all --remove-orphans --volumes
```

重置后，重新启动服务并执行迁移。

```sh
docker compose --profile migrate up
```

### 升级 Iggy

Iggy 0.10.0 无法读取旧版本的数据，改用 `iggy-store` 数据卷。拉取最新代码后，请重新创建服务。开发环境不需要先消费完旧队列中的数据，可以重新运行 sessionator 生成测试数据。

```sh
docker compose down
docker compose --profile migrate up
```

如果不再需要旧数据，可以选择删除旧数据卷。

```sh
docker volume rm measure_iggy-data
```

## 运行测试

以下命令示例均以仓库根目录为起点。运行另一组命令前，请先回到根目录。

### 后端

后端使用 Go 构建标签区分两类测试。

**单元测试**只验证程序逻辑，无需容器或外部服务。以下命令以 API 模块为例。

```sh
cd backend/api && go test ./...
```

**集成测试**需要 Docker。测试会通过 testcontainers 启动 Postgres 和 ClickHouse。

```sh
go test backend/... -tags=integration
```

要运行全部后端测试并跳过测试缓存，使用以下命令。

```sh
go test backend/... --tags=integration -v -count=1
```

### Web 控制台

```sh
cd frontend/dashboard && npm run test
```

### Android SDK

```sh
cd android/measure-android/
./gradlew :measure:testDebugUnitTest
```

### Flutter SDK

```sh
cd flutter/
melos test:all
```

### iOS SDK

项目路径已包含 `ios/`，请直接在仓库根目录运行 `xcodebuild`。请根据本机安装的模拟器调整 `-destination`。

```sh
xcodebuild test \
    -project ios/MeasureSDK.xcodeproj \
    -scheme MeasureSDKTests \
    -sdk iphonesimulator \
    -destination 'platform=iOS Simulator,name=iPhone 16 Pro,OS=18.4' \
    ONLY_ACTIVE_ARCH=YES
```

### Measure Agent 评测

评测时，Measure Agent 会通过 [OpenRouter](https://openrouter.ai/) 调用不同的模型。你可以根据评测得分比较更换模型或调整提示词前后的表现。评测会实际消耗 token，只有指定构建标签 `eval` 时才会运行，常规测试不会触发评测。

评测分为三类。

- `TestEvalAnswers` 使用一组固定问题，逐一评估回答及其背后的工具调用。中型模型负责回答这些问题。
- `TestEvalFunnels` 让中型模型回答有关漏斗的问题，并执行创建、置顶、重新排序、修改和删除漏斗等操作。评测会逐一评估回答和工具调用，检查每次操作后的漏斗状态，还会检查 Measure Agent 是否在修改或删除漏斗前征求确认。如果用户已在请求中明确确认该操作，则无需再次询问。由于 MCP 的 `ask_question` 只能读取数据，只有 Slack 评测会实际更改漏斗。另有一个 MCP 用例专门检查 Measure Agent 是否会拒绝更改请求。
- `TestEvalCompaction` 模拟对话过长时的上下文压缩，让小型模型生成长对话摘要。评测会检查每份摘要是否保留关键事实和数字、指出尚未解决的问题、保持简短，且没有编造数字。

能可靠判断的部分由程序评分，其余部分交给评审模型。程序还会对照待评文本核实评审结论。如果文本无法支持该结论，程序会将这次运行标记为“未评分”，并按未通过统计。每项评测开始时，评审模型都要先为一组已有标准评分的固定答案打分。只要有一项误判，该项评测就会停止。

用以下命令运行问答评测。

```sh
cd backend/agent
LLM_AGENT_KEY=<openrouter-key> \
EVAL_MODELS=deepseek/deepseek-v4-pro@azure/us,deepseek/deepseek-v4-pro-0813@deepseek \
EVAL_JUDGE_MODEL=deepseek/deepseek-v4-flash@deepinfra/fp8 \
EVAL_TRIALS=3 \
go test -tags eval -run 'TestEvalAnswers$' -parallel 8 -timeout 60m -v -count=1 ./agent/
```

运行漏斗评测时，沿用上述命令，将测试筛选参数改为 `-run 'TestEvalFunnels$'`。

用以下命令运行上下文压缩评测。

```sh
cd backend/agent
LLM_AGENT_KEY=<openrouter-key> \
EVAL_MODELS=deepseek/deepseek-v4-flash@deepinfra/fp8 \
EVAL_JUDGE_MODEL=deepseek/deepseek-v4-flash@deepinfra/fp8 \
EVAL_TRIALS=5 \
go test -tags eval -run 'TestEvalCompaction$' -parallel 8 -timeout 20m -v -count=1 ./agent/
```

| 变量 | 说明 |
| --- | --- |
| `LLM_AGENT_KEY` | OpenRouter API 密钥。待测模型或评审模型使用 OpenRouter 时必须提供，否则会跳过评测。 |
| `EVAL_MODELS` | 要比较的 OpenRouter 模型 ID，多个 ID 用英文逗号分隔。问答评测默认使用 `LLM_AGENT_MODEL_MEDIUM`，上下文压缩评测默认使用 `LLM_AGENT_MODEL_SMALL`。要固定服务商，可在模型 ID 后附加 `@provider`，其中服务商标签取自该模型在 OpenRouter 上的服务商列表，例如 `deepinfra/fp8`。如果不指定，OpenRouter 会为每次调用选择服务商，各次运行的成本和延迟可能不同。以 `local/` 开头的模型 ID 使用本地模型服务器。 |
| `EVAL_JUDGE_COMMAND` | 在本机运行评审工具（如编程助手）的 Shell 命令。命令从标准输入读取提示词，且只能向标准输出写入回复内容。同时设置该命令和 `EVAL_JUDGE_MODEL` 时，优先使用该命令。若只想在本次运行中使用 `EVAL_JUDGE_MODEL`，可在 `go test` 命令前加上 `EVAL_JUDGE_COMMAND=`。 |
| `EVAL_JUDGE_MODEL` | 评审模型的 OpenRouter 模型 ID。与 `EVAL_MODELS` 一样，可附加 `@provider` 指定服务商。未设置 `EVAL_JUDGE_COMMAND` 时必填。 |
| `EVAL_JUDGE_REASONING_EFFORT` | 设置 `EVAL_JUDGE_MODEL` 的推理强度，可选值为 `low`、`medium` 或 `high`。留空时使用模型的默认推理强度。 |
| `EVAL_TRIALS` | 每个用例的运行次数，默认为 1。由于每次回答可能不同，比较模型时建议至少运行 3 次。 |
| `EVAL_SURFACES` | 仅用于问答和漏斗评测。可指定 `mcp`、`slack`，或用英文逗号分隔两者。默认同时评测两者。MCP 评测会像实际调用方一样传入应用 ID。Slack 评测会在消息串中提及 Measure Agent，由模型自行选择应用，也可绘制图表。包含追问的用例只在 Slack 上运行。 |

要评测本地模型，请先按照[本地大语言模型](#本地大语言模型)中的说明启动模型服务器，再将 `EVAL_MODELS` 设为 `local/` 加模型名称。该名称只用于标记评测结果，服务器始终使用启动时加载的模型。下面的示例评测 Qwen4 35B A3B，使用 Claude Code 评分，无需 OpenRouter 密钥。

```sh
cd backend/agent
EVAL_MODELS=local/qwen4-35b-a3b \
EVAL_JUDGE_COMMAND='claude -p --model claude-opus-5-6 --effort low --tools "" --setting-sources "" --strict-mcp-config --no-session-persistence' \
go test -tags eval -run 'TestEvalAnswers$' -parallel 1 -timeout 60m -v -count=1 ./agent/
```

任何命令行工具都可以承担评审工作。个人设置、自定义指令和工具都可能影响评分，请像示例中那样用命令行参数将它们禁用。

使用本地模型时，请保留 `-parallel 1`。多个并行任务会共享同一台机器的资源，导致每个任务运行得更慢，甚至超时。

评测会并行运行多次试验，并发上限由 `-parallel` 控制。如果固定了服务商，并发过高可能触发该服务商的限流，受影响的试验会记为失败。

每次运行都会输出摘要，并在 `backend/agent/evals/results/` 目录下生成 HTML 报告。文件名包含评测名称、运行开始时间和参与比较的模型名称。

## 代码格式化

无论你使用哪款编辑器，控制台项目都通过 [Prettier](https://prettier.io/) 统一 TypeScript 和 JavaScript 的代码格式。配置文件位于 [`frontend/dashboard/.prettierrc.json`](frontend/dashboard/.prettierrc.json)。

在 `frontend/dashboard` 目录下，可以手动运行以下命令。

```sh
npm run format        # 直接格式化所有 JS/TS 文件
npm run format:check  # 只检查格式，不修改文件
```

ESLint 单独负责代码检查。

```sh
npm run lint
```

### 编辑器设置

启用保存时自动格式化后，每次提交的代码都能保持格式一致，也很少需要手动运行上述命令。

- **Zed** 自带 Prettier，仓库也提供了 [`frontend/dashboard/.zed/settings.json`](frontend/dashboard/.zed/settings.json)，无需安装扩展。拉取代码后，重新打开项目以加载设置。
- **VS Code** 需要安装 [Prettier 扩展](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)，再将以下配置添加到用户或工作区设置中。

  ```json
  {
    "editor.formatOnSave": true,
    "editor.defaultFormatter": "esbenp.prettier-vscode"
  }
  ```

- **其他编辑器** 只要集成了 Prettier，就会自动读取 `.prettierrc.json`。

## 编写提交信息

无论提交到哪个分支，提交信息都要先在本地通过检查，再接受 CI 检查。

- 所有提交都应遵循[约定式提交规范（Conventional Commits）](https://www.conventionalcommits.org/en/v1.0.0/)。
- 提交信息使用现在时。
- 根据改动内容选择 `type`。
  - **fix** 表示修复缺陷，必须递增语义化版本的修订号（PATCH）。
  - **feat** 表示新增功能，必须递增语义化版本的次版本号（MINOR）。
  - **docs** 表示修改面向用户的文档。
  - **ci** 表示修改 CI 配置。
  - **chore** 表示修改设置、配置或其他未归类的内容。
- 提交范围可以省略，但建议注明。可用范围包括以下几种。
  - **ios** 用于 iOS SDK 相关改动。
  - **android** 用于 Android SDK 相关改动。
  - **frontend** 用于控制台 Web 应用相关改动。
  - **backend** 用于后端基础设施相关改动。
  - **[查看其他可用范围](https://github.com/measure-sh/measure/blob/d8b2c6048d854ac3c69535f0c4d955e4758a54c9/.commitlintrc.js#L13)**
- 标题尽量不超过 **72** 个字符。
- 正文每行尽量不超过 **100** 个字符，过长时请手动换行。
- 标题一律使用小写字母。
- 标题、正文和页脚之间各留一个空行。

### ❌ 错误示例

- 缺少 `type`

  ```
  fix an issue with session replay
  ```

- 使用了不允许的 `scope`

  ```
  feat(foobar): add exception symbolication
  ```

- 标题与正文之间缺少空行

  ```
  feat(backend): add exception symbolication
  Add android symbolication of unhandled exceptions
  ```

- 正文行长超过 `body-max-line-length` 的限制

  ```
  fix(backend): frames not ingesting

  this is a really really really long line that is exceeding the allowed limit of max characters per line
  ```

### ✅ 正确示例

- 使用正确的 `type`

  ```
  fix: an issue with session replay
  ```

- 使用正确且允许的 `scope`

  ```
  feat(backend): add exception symbolication
  ```

- 标题与正文之间留一个空行

  ```
  feat(backend): add exception symbolication

  Add android symbolication of unhandled exceptions
  ```

- 正文每行都符合长度限制

  ```
  fix(backend): frames not ingesting

  this is a really really really long line that is
  exceeding the allowed limit of max characters per line
  ```

## 管理数据库

修改数据库相关代码时，请严格遵守以下约定。

- 确保每次迁移都向后兼容。
- 优化查询，兼顾性能和可扩展性。
- **始终按顺序执行数据库迁移。**

### 连接 Postgres

在 `self-host` 目录中，根据服务的运行状态选择一条命令，连接本地 Postgres 实例。

```sh
# Postgres 服务正在运行
docker compose exec postgres psql -U postgres -d measure

# Postgres 服务未运行
docker compose run --rm postgres psql -U postgres -d measure
```

### 连接 ClickHouse

在 `self-host` 目录中，根据服务的运行状态选择一条命令，连接本地 ClickHouse 实例。

```sh
# ClickHouse 服务正在运行
docker compose exec clickhouse clickhouse-client -u app_admin -d measure

# ClickHouse 服务未运行
docker compose run --rm clickhouse clickhouse-client -u app_admin -d measure
```

### ClickHouse 团队数据隔离

为了让用户只能读取自己所属团队的数据，ClickHouse 通过行策略和每次查询的自定义设置（`SQL_reader_team_ids` 和 `SQL_agent_team_ids`）隔离各团队的数据。连接池会应用这些策略。只要使用正确的连接池（`reader` 或 `agent_sql`），就不需要手动填写这两个设置。

你仍然需要在查询的上下文中指定团队范围。使用 `reader` 时调用 `chquery.WithTeamScope(ctx, teamIDs...)`，使用 `agent_sql` 时调用 `chquery.WithAgentScope(ctx, teamIDs...)`。除非功能明确需要跨团队查询，否则应只传入一个团队 ID。

编写 ClickHouse 读取查询时，请注意以下几点。

- **始终指定团队范围并向下传递上下文。** 对 `reader` 使用 `chquery.WithTeamScope(ctx, teamIDs...)`，对 `agent_sql` 使用 `chquery.WithAgentScope(ctx, teamIDs...)`。
- **未指定范围时默认拒绝读取。** 如果范围为空，行策略会匹配 **0 行**。查询意外返回空结果时，先检查上下文是否丢失了团队范围。用 `chquery.NewReaderConn` 包装的连接池会拦截未指定范围的查询并返回错误。
- 新建需要读取 ClickHouse 数据的服务时，请选用合适的连接池，并用 `chquery.NewReaderConn` 包装它。
- 合并查询设置时，请用 `chquery.WithSettings` 保留团队范围，避免直接调用 `clickhouse.WithSettings`。
- **操作和写入连接池不受团队范围限制。** 数据写入和与租户无关的系统信息查询（`system.*`）直接使用原始 operator 连接池。行策略仅适用于 `reader` 和 `agent_sql` 角色。

下面的示例展示了如何设置团队范围和合并查询设置。

```go
// reader 查询单个团队（最常见的情况）
ctx = chquery.WithTeamScope(ctx, app.TeamId)
rows, err := rch.Query(ctx, "select ... from events where app_id = ?", appID)

// reader 查询多个团队
ctx = chquery.WithTeamScope(ctx, teamA, teamB)

// 合并其他查询设置，同时保留团队范围
ctx = chquery.WithSettings(ctx, clickhouse.Settings{
    "use_query_cache":      true,
    chquery.ReaderScopeKey: clickhouse.CustomSetting{Value: teamId.String()},
})

// agent_sql 执行大语言模型生成的 SQL
ctx = chquery.WithAgentScope(ctx, teamID)
```

底层实现会用逗号连接各个团队 ID，并将结果写入行策略读取的自定义设置 `SQL_reader_team_ids` 或 `SQL_agent_team_ids`。

### 管理控制台环境变量

控制台使用 Next.js，环境变量分为公开变量和私有变量。

1. **公开变量**以 `NEXT_PUBLIC_...` 为前缀。

    - 公开变量**只能包含非敏感信息**。
    - 构建时，这些值会写入部署产物，浏览器用户可以查看。
    - 常见示例包括 OAuth 客户端 ID 和数据分析服务的标识符。

    添加公开变量时，请完成以下步骤。

    1. 在 `self-host/compose.prod.yml` 的 `services.dashboard.build.args` 中声明变量。
    2. 在 `frontend/dashboard/dockerfile` 的 `builder` 阶段用 `ARG` 接收构建参数，再通过 `ENV` 将其设置为环境变量。
    3. 确保两个文件中的变量定义保持一致。

    `self-host/compose.prod.yml` 中的 `services` 配置示例

    ```yaml
    dashboard:
      build:
        args:
          - NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
          - NEXT_PUBLIC_YOUR_VARIABLE=${NEXT_PUBLIC_YOUR_VARIABLE}
    ```

    `frontend/dashboard/dockerfile` 配置示例

    ```dockerfile
    ARG NEXT_PUBLIC_SITE_URL
    ARG NEXT_PUBLIC_YOUR_VARIABLE

    ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
        NEXT_PUBLIC_YOUR_VARIABLE=$NEXT_PUBLIC_YOUR_VARIABLE
    ```

2. **私有变量**没有 `NEXT_PUBLIC_...` 前缀。

    - 私有变量可以包含敏感信息，也可以包含非敏感信息。
    - 运行时将这些变量传给 Next.js 服务端。它们不会写入构建产物，也不会暴露给浏览器。
    - 常见示例包括 OAuth 客户端密钥和大语言模型服务商的 API 密钥。

    添加私有变量时，请完成以下步骤。

    1. 在 `self-host/.env` 中定义变量。
    2. 在 `self-host/compose.yml` 的 `services.dashboard.environment` 中引用它们。

    `self-host/compose.yml` 配置示例

    ```yaml
    services:
      dashboard:
        environment:
          - YOUR_VARIABLE=${YOUR_VARIABLE}
    ```

> [!CAUTION]
>
> **切勿将 `self-host/.env` 文件提交到 Git 仓库。**

## 从 v0.8.x 或更早版本迁移

以下命令都在 `self-host` 目录中运行。跨版本升级前，请先按版本顺序查看[迁移指南](./frontend/dashboard/content/docs-zh/hosting/migration-guides/index.mdx)。

1. 停止所有服务。

    ```sh
    # 在 self-host 目录下运行
    docker compose down
    ```

2. 迁移配置。

    ```sh
    ./config.sh --development --ensure
    ```

3. 同步数据库。

    ```sh
    ./migrations/v0.9.x-sync-databases.sh
    ```

4. 依次执行 Postgres 和 ClickHouse 数据库迁移。

    ```sh
    docker compose run --rm dbmate-postgres migrate
    ```

    ```sh
    docker compose run --rm dbmate-clickhouse migrate
    ```

5. 运行数据回填和读取优化脚本。

    英文原文中的 `v0.9.x-data-backfills.sh` 已更名为 `v0.10.x-data-backfills-1.sh`。以下命令采用当前仓库的文件名，顺序与 [v0.10.x 迁移指南](./frontend/dashboard/content/docs-zh/hosting/migration-guides/v0.10.x.mdx)一致。

    ```sh
    ./migrations/v0.10.x-data-backfills-1.sh
    ./migrations/v0.10.x-data-backfills-2.sh
    ./migrations/v0.10.x-read-optim.sh
    ```

6. 启动开发环境。

    ```sh
    docker compose watch
    ```

7. 参照 [`config.toml.example`](self-host/session-data/config.toml.example)，将 `postgres_dsn` 和 `clickhouse_dsn` 两项配置复制到 sessionator 的 `config.toml`，并填入相应的数据库连接信息。

    ```toml
    postgres_dsn = "postgresql://..."
    clickhouse_dsn = "clickhouse://..."
    ```

## 版本管理

我们使用 Git 标签和[语义化版本](https://semver.org/)管理版本。

- 平台（后端和控制台）的发布标签采用 `v1.0.0` 这样的格式。
- SDK 的发布标签带有对应平台的前缀，例如 `android-v1.0.0`、`android-gradle-plugin-v1.0.0` 和 `ios-v1.0.0`。

## 发布流程

1. 在 GitHub 的 **Actions** 选项卡中选择 **Prepare release**，点击 **Run workflow**。可以手动指定版本号，也可以留空，让 git-cliff 根据提交记录推算下一个版本号。如需创建预发布版本，在版本号后加上以 `-` 开头的后缀，例如 `v1.2.0-rc.1`。
2. 审核并合并标题为 `chore: prepare release vX.Y.Z` 的 PR。
3. 合并后，工作流会为合并提交打上标签，创建 GitHub Release 并发布镜像。

两次工作流运行都使用 `release` 环境。如果该环境要求人工审批，请在每次运行进入等待状态时分别批准。

## 手动管理的版本

Dependabot 的配置位于 [.github/dependabot.yml](.github/dependabot.yml)，提交标题使用 `chore(deps)` 前缀。

- **常规版本更新**涵盖仓库根目录的工具、`frontend/dashboard`、`e2e-tests`、各个 Go 模块（同一依赖跨模块合并为一个 PR）、GitHub Actions、后端和控制台的 Dockerfile，以及[自部署 Compose 文件](self-host/compose.yml)。
- **仅接收安全更新**的范围包括已发布的 SDK（`android/measure-android`、`android/measure-gradle-plugin`、`kmp/measure-kmp`、`flutter/packages/measure_flutter/android` 和 `react-native`）。其他依赖升级需手动完成，并确保仍兼容所支持的最低版本，包括 Kotlin、Compose、AGP、Flutter 和 `analyzer`。
- **仅接收告警**的有 pub（Flutter）、Swift（iOS）和 `libwebp` 子模块。
- **不在管理范围内**的有示例应用和示例代码。

以下版本需要手动更新。修改时，请同步更新列出的所有位置。

- 升级 **Go 工具链**时，同步更新 `go` 版本（见各个 `go.mod` 和根目录的 `go.work`）、Go 工作流中的 `go-version: ["1.27.x"]`（工作流位于 `.github/workflows`），以及后端 Dockerfile 中的 `golang` 构建镜像。
- 在 `.github/workflows` 中更新**工作流工具**的版本，包括 Node、Java、Flutter、Xcode、Ruby 和 Yarn。更新 Node 时，还要同步修改 `.node-version` 以及 `node:NN-slim`、`distroless/nodejsNN` 基础镜像（见 `frontend/dashboard/dockerfile`）。各处的 Node 主版本必须一致。
- 确保 **Compose 和测试环境**的版本一致。同步更新 [self-host/compose.yml](self-host/compose.yml) 和 [backend/testinfra](backend/testinfra) 中的 Postgres、ClickHouse、Valkey 和 MinIO。MinIO 还需同步更新 `backend/ingest-worker/symbolicator/symbolicator_test.go`。
- 升级 **Symbolicator** 时，同步更新 [self-host/compose.yml](self-host/compose.yml) 和 `backend/ingest-worker/symbolicator/symbolicator_test.go`，以及 `backend/ingest-worker/symbolicator/testdata` 中用于比对预期结果的基准文件。
- 升级 **Iggy** 时，同时更新 [self-host/compose.yml](self-host/compose.yml) 中的服务端和后端 Go 客户端（`github.com/apache/iggy/foreign/go`，见后端各模块的 `go.mod`）。客户端和服务端版本必须一致。升级服务端时可能需要新建数据卷。
- 更新 **ClickHouse** 的 `compatibility` 设置前，可运行 `rg '"compatibility"' backend` 列出所有需要同步修改的位置。
- 在 [self-host/install.sh](self-host/install.sh) 中维护 **Docker 和 Docker Compose** 的最低版本要求。
- 在 [.github/workflows/ios.yml](.github/workflows/ios.yml) 中维护 **SwiftLint** 的 `latest` 设置。
- 在 **React Native** 的 [react-native/package.json](react-native/package.json) 中维护 `measureIosSdk` 的版本号和修订号。

## 文档

本分支的中文文档维护流程见[控制台与技术文档的中英文维护指南](./frontend/dashboard/I18N.zh-CN.md)。

- 自部署指南、SDK 接入指南、功能说明等公开文档以 MDX 文件存放在 [frontend/dashboard/content/docs](frontend/dashboard/content/docs)，由 Fumadocs 渲染到 [measure.sh/docs](https://measure.sh/docs)。REST API 参考由 [frontend/dashboard/content/openapi](frontend/dashboard/content/openapi) 中的 OpenAPI 规范生成。请修改规范文件，切勿直接编辑 content/docs/api 下的自动生成页面。
- 各子项目应在根目录提供指向主要指南的链接。例如，[前端 README](frontend/dashboard/README.md) 提供了自部署指南和本地开发指南的链接。
- 内部文档可以留在相关子目录中。例如，[后端基准测试 README](backend/benchmarking/README.md) 说明了该目录的用途。
- 添加文档时，创建 `frontend/dashboard/content/docs/<slug>.mdx`，在文件头部的元数据（frontmatter）中填写 `title` 和 `description`。如果搜索结果需要更长的标题，再填写 `seoTitle`。将新页面加入所在目录的 `meta.json`，指定它在侧栏中的顺序。构建时会根据内容文件生成搜索索引、llms.txt 和站点地图。文档链接使用以 `/docs/...` 开头的绝对路径，图片存放在 `frontend/dashboard/public/docs/assets`。

### 更新 REST API 参考

[measure.sh/docs/api](https://measure.sh/docs/api) 上的 API 参考由构建流程自动生成。更新时请按以下步骤操作。

1. 编辑 [frontend/dashboard/content/openapi](frontend/dashboard/content/openapi) 中的 OpenAPI 3.1 规范。`dashboard.yaml` 描述控制台 API，`sdk.yaml` 描述 SDK 数据上报 API。接口操作、请求与响应结构、说明和标签均来自这些文件。规范应与对应的 Go 处理函数保持一致。
2. `scripts/generate_api_docs.mjs` 会在运行 `npm run dev`、`npm run build` 或 `npm test` 时自动清理上次的输出，在 `frontend/dashboard/content/docs/api/` 下为每个操作生成一个页面，并按标签分目录存放。Git 会忽略这些生成的页面，请勿直接编辑。
3. 侧栏名称来自规范。操作页面使用 `summary` 作为标题，标签目录使用标签名。仅需手动维护概览页 `content/docs/api/index.mdx` 和各分区的 `meta.json`，后者用于设置分区标题和排序。
4. 如需为第三组 API 添加新规范，请将 YAML 文件放入 `content/openapi/`，在 `scripts/generate_api_docs.mjs` 中添加分区条目，提交对应的 `meta.json`，并扩展 `.gitignore` 规则，防止将新生成的页面提交到仓库。

## 博客

- 博客文章以 MDX 文件存放在 [frontend/dashboard/content/blog](frontend/dashboard/content/blog)，由 Fumadocs 渲染到 [measure.sh/blog](https://measure.sh/blog)。每篇文章对应一个文件，全部放在同一目录下，不使用子目录。
- 新建文章时，创建 `frontend/dashboard/content/blog/<kebab-case-slug>.mdx`。文件名去掉扩展名后就是文章的 URL 路径片段。在 frontmatter 中填写 `title`、`description`、`date`（带引号的 `"YYYY-MM-DD"` 字符串）和 `author`。作者信息包含 `name` 和 `avatar`（头像路径，例如 `/images/profile_pics/profile_name.webp`）。可选字段 `image` 用于设置社交分享卡片的配图，通常选用 `/blog/assets/...` 下的文章头图。未填写时，链接预览会使用站点默认图片。还可以添加可选的 `tags` 列表。
- 标签会原样出现在 `/blog/tags/<tag>` 中，因此必须使用小写字母、以连字符分隔单词（kebab-case），否则构建会失败。系统会为文章使用的每个标签自动生成文章列表页。
- frontmatter 中的标题会渲染为页面的一级标题（H1），因此正文标题从 `##` 开始。使用 `#` 会额外生成一级标题，导致页内目录的缩进错乱。
- 图片存放在 [frontend/dashboard/public/blog/assets](frontend/dashboard/public/blog/assets)，使用 `/blog/assets/...` 这样的绝对路径引用。文章和文档链接也使用绝对路径（`/blog/...`、`/docs/...`）。
- 构建时会根据内容文件自动生成博客首页 `/blog`（最新文章排在最前）、标签页、RSS 订阅源 `/blog/rss.xml`、每篇文章的 Markdown 版本 `/blog/<slug>.md`、llms.txt 和站点地图。
