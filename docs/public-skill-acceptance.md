# CodeToken Wrapped · Stage 03.6 公开 Skill 与 Agent 验收

2026-12-22（UTC），macOS，Node 24.19.0，设备时区 `Asia/Shanghai`。已发布[正式首页](https://wrapped.codetoken.cloud/)和 [Skill](https://wrapped.codetoken.cloud/skill.md)。生产范围仅限静态首页、Skill 与首页依赖。完整应用仍保留独立的发布预检。

## 静态版公网验收

Cloudflare Worker 为 `codetoken-wrapped`，版本为 `be2298d5-92fd-4cae-b0e2-b2b39655f09f`。使用[独立发布配置](../wrangler.home.jsonc)及[自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。未启用 workers.dev 或版本预览地址。发布前确认目标域没有已有 Worker 绑定，公共 DNS 查询为 NXDOMAIN。当前账户无权直接列出 DNS 记录。

本次从现有首页、wrapped 布局、组件、样式、字体、图标和站点分析插件制作隔离的 [Nuxt 静态构建](https://nuxt.com/docs/4.x/getting-started/prerendering)。只在发布副本中移除了登录弹窗和指向未发布报告的入口。未复制项目环境文件、服务端代码、报告数据或其他页面。使用 [Workers 静态资源](https://developers.cloudflare.com/workers/static-assets/get-started/) 部署，不绑定 D1、Clerk、支付或其他业务服务。

| 公网检查 | 结果 |
| --- | --- |
| 首页和资源 | 首页 HTTP 200。全部 28 个文件与 `dist/home` 逐字节一致 |
| Skill | 刚绑定域名后首次请求 HTTP 500，随后多次 HTTP 200，`text/markdown`，127930 字节。两份 SHA-256 均通过 |
| 实际 Copy | 隔离 Chromium 在 1360 和 375 像素宽度下分别选择五个选项，10 次均与正式域名完整 Prompt 一致。测试浏览器屏蔽第三方请求 |
| Codex 公网运行 | 使用正式首页复制的 Prompt，在项目外下载 Skill。比对完整文件后禁网提取和执行，读取本机历史，生成 2026 年 `codex` 报告，覆盖为 `partial`，Ajv 和 V1 一致性校验均通过 |
| 未开放的路径 | `/login`、`/pricing`、`/report/2026`、`/api/me`、`/api/billing/history`、`/api/webhooks/creem` 和 `/collector/wrapped.mjs` 均返回 404 |

Claude Code、Grok 和 Antigravity 的客户端执行记录来自下方本机预览，未在正式域名下重跑这些客户端。静态版保留原首页的 GA4 页面浏览统计。Skill 和 Collector 无需站点分析或业务接口。

核对本次静态快照可运行 `pnpm check:skill:http --production --home`。该命令使用当前工作区的 `dist/home`。此目录为一次性发布产物，常规 `pnpm build` 不会更新它。后续版本需要重新生成首页静态资源并校验，避免直接上传历史快照。

## 交付版本

| 文件 | 版本 | SHA-256 |
| --- | --- | --- |
| [公开 Skill](../public/skill.md) | 1.1.0 | `d5e676133db326958bab21d400d7bca11877095a701321da51b26bcd88779ba2` |
| [内嵌 Collector](../public/collector/wrapped.mjs) | 1.0.0 | `03a0cbefabb18ab5fa097155ab3863092786416d4f7cd48dd6177e0927ca5c8c` |

[生成脚本](../scripts/build-collector.mjs) 使用现有 Collector 入口和 [Skill 模板](../scripts/collector/skill-template.md) 同时生成两个文件与[首页校验常量](../app/constants/collector-integrity.ts)。[Prompt](../app/constants/prompt.ts) 取当前站点的 `/skill.md`，正式域名下对应 `https://wrapped.codetoken.cloud/skill.md`。与本阶段开始时的文件逐项比对，Collector 字节、各 Adapter、V1 协议、Prompt Bar 组件和 Wrangler 配置均未改变。

Agent 在项目之外新建私有临时目录，用 Prompt 中的 Node 命令下载一次 Skill。下载禁止重定向和携带凭据，整份 Markdown 的 SHA-256 匹配后才写入文件、显示说明。按说明检查环境，用原命令提取唯一的 JavaScript 代码块，验证其摘要，保留结尾换行。任何一步失败都要停止。仅在成功后执行指定的 `--agent` 和 `--year 2026`，输出本地 `report.json`。保持用户选择，禁止自行编写或补全脚本。

使用者需要支持内置 SQLite、Zstandard 和 IANA 时区的 Node 22.19+（22.x）或 24.11+。无需安装 npm 包、登录产品或使用管理员权限。仅在本机显示摘要和覆盖缺口。无法保证模型上下文本地化时，结果只保留在本机终端或私有文件中。

## 从本机预览首页复制并执行

在隔离 Chromium 中实际点击五个选项和 Copy，在 1360 和 375 像素宽度下各读回一次剪贴板。10 次内容都与完整 Prompt 一致，包含选项、年度、下载地址、两个摘要和执行命令。模拟剪贴板拒绝写入时，页面显示相同的完整 Prompt 供手动复制。

以下结果来自真实设备历史。独立运行采用浏览器复制出的命令和已校验 Skill 中的提取命令，在项目外执行，未使用合成目录或 `--home`。客户端实测与命令执行分列，避免把来源可读误认为对应客户端已完成验收。

| 首页选项 | 参数 | 本机历史与 V1 JSON | 客户端执行范围 |
| --- | --- | --- | --- |
| Codex | `codex` | `partial`，有可核实用量，存在无法确认的重复记录和用量缺口 | 当前 Codex 会话按复制的 Prompt 从本地预览下载、提取和执行，直接验收通过 |
| Claude | `claude-code` | `no_data`，未发现可用统计，Token 总量为 `null` | Claude Code 2.1.347 在受限本机模型下完成下载、提取、执行与无数据摘要 |
| Grok | `grok-cli` | `partial`，有可核实用量，部分会话和模型信息不完整 | Grok CLI 1.0.46 在受限本机模型下完成下载、提取、执行与摘要，状态和已核实总量与独立运行一致 |
| Antigravity | `antigravity` | CLI 为 `not_detected`，IDE 为 `no_data`，整体 `no_data`，总量为 `null` | 官方 SDK 0.1.24 在受限本机模型下完成下载、提取、执行与无数据摘要。桌面版和原生 CLI 未验收 |
| All | `all` | `partial`，自动发现五个来源 ID，仅 Codex 和 Grok 有可核实用量 | 复制命令独立执行，未作为第五个客户端计数 |

Claude Code 和 Grok 使用实际终端客户端。Antigravity 使用 [Google 官方 SDK 的本地模型配置](https://antigravity.google/docs/sdk/local-models/)。为避免把设备结果交给外部模型，测试使用 [LM Studio 本机推理](https://lmstudio.ai/docs/cli/local-models/chat) 和临时协议适配程序。模型只能在查看 Node 版本、下载、从已验证说明中提取、按原参数运行、读取结果及结束之间选择。适配程序将选择还原为原命令，客户端调用自己的终端工具。工具结果来自真实文件。此方法验证了受限客户端的工具调用，厂商默认模型自由规划和公网端到端流程均未验证。

Claude Code 调试期间出现本地推理超时，以及完成提取后未写出结果文件的情况。这两次均记为执行失败。接通终端命令的授权通道后重试，四个工具调用成功，客户端正常退出。表中的 `no_data` 只根据最后一次通过校验的 JSON 判定。

共核对 8 份本地报告，包含 Codex 直接执行、其余四个选项的独立命令运行和三次受限客户端或 SDK 运行。每次下载的 Skill 和提取的脚本都与原件逐字节一致。三次受限运行的选择、覆盖、统计、活动和警告均与独立运行相同。用 Ajv 校验导出的 [V1 Schema](../shared/wrapped/report-v1.schema.json)，再用 [validateReport](../shared/wrapped/consistency.ts) 复核一致性，另查来源、年度及路径、凭据、提示词、原始标识等敏感字段。各次采集截止时间不同，不相加比较独立报告。

真实结果只在临时目录校验，未把个人 JSON 或用量数值写入项目。独立命令复核和本地模型测试对 Collector 进程禁网，限制写入用户主目录。下载之后采集无需网络，未发现上传行为。此范围不涵盖其他客户端自身的网络策略。Windows 和 Linux 尚未实机验收。

## 构建和失败路径

- `pnpm test:unit` 通过 227 项，包含 `pnpm test:collector` 的 37 项。`pnpm typecheck:collector`、`pnpm typecheck`、`pnpm lint`、`pnpm registry:check` 及 Skill 格式检查通过。
- [合成测试](../scripts/collector/end-to-end.test.ts) 覆盖五种选择、无可用数据和历史文件不变。[完整性测试](../scripts/collector/skill.test.ts) 模拟传输，执行原下载与提取指令，检查截断、说明或脚本篡改、HTML、重定向、旧版 Node、重复代码块和文件已存在。失败时不得继续统计。
- `pnpm deploy:check` 完成 Nuxt 构建和 [Wrangler 发布演练](https://developers.cloudflare.com/workers/wrangler/commands/workers/)。`.output/public/skill.md` 与原文件字节一致，提取的脚本与独立文件字节一致。首页实际引用的 JavaScript 包含路径、版本和两个摘要。
- 构建时 esbuild 提示 [已有账单接口](../server/api/billing/history.get.ts#L48) 中的 BigInt 字面量可能不兼容目标 `es2019`。该警告未阻断构建，本阶段未更改账单接口。
- [Wrangler 本地预览](https://developers.cloudflare.com/workers/local-development/) 返回 HTTP 200、`text/markdown; charset=utf-8`、127930 字节。HTTP 检查通过。另用模拟响应确认旧首页、篡改后的客户端脚本、302 和渲染成 HTML 的 Skill 均被拒绝。

## 完整应用的复核与发布

更改模板或 Collector 后运行 `pnpm bundle:collector`。构建前后检查均只读，发现文件过期或构建改变内容时会中止。以下命令使用原部署流程做本地检查。

```sh
pnpm deploy:check
pnpm exec wrangler dev --local --ip 127.0.0.1 --port 18736
```

另开终端运行 `pnpm check:skill:http http://127.0.0.1:18736`。脚本只发出 GET 请求，逐字节核对 Skill、内嵌脚本和首页引用的静态包，不执行下载内容。

本轮单独运行 `node --env-file-if-exists=.env scripts/check-deployment.mjs` 时，[生产预检](../scripts/check-deployment.mjs) 报告三项缺口。D1 的 `database_id` 仍为占位值，`APP_ENVIRONMENT` 为 `development`，构建环境缺少完整的 Clerk 密钥对。未改动这些配置，也未跳过预检。

完整应用配置中的 Worker 名称与本次静态版不同。后续切换到完整应用前，需要确认目标 Worker 和域名归属，避免覆盖当前版本。完整应用正式部署后保留该次发布的 `.output`，运行 `pnpm check:skill:http --production`，再复核正式首页的 Prompt 和客户端运行结果。
