# Stage 07.1 Development & Verification Report

2026-12-23 UTC · [正式首页](https://wrapped.codetoken.cloud/) · [任务接口](stage-06-2-report-tasks.md) · [后端审查](stage-06-backend-review.md) · [恢复与版本规则](stage-06-f-backend-reliability-fixes.md) · [06.V 验收范围](stage-06-v-production-verification.md)

## 范围

**开发和生产发布已完成，登录后建任务与复制专属 Prompt 待负责人验收。** 负责人已自行确认 Clerk 账号登录，并于 2026-12-24 UTC 确认本轮生产验收只读。06.V 中双账号隔离、会话失效和真实提交链路维持原验收状态。07.1 保留本地采集，没有上传报告 JSON、提交寄语或接入报告展示。

## 修改文件

仓库基线 `a65e0e4` 已有 07.1 主流程。本轮在以下六个文件中补充异常处理、复用逻辑、验收和说明。

| 本轮文件 | 改动 |
| --- | --- |
| [usePromptLogin.ts](../app/composables/usePromptLogin.ts) | Clerk 加载期间关闭弹窗也清理待恢复操作。弹窗与重定向共用十分钟期限 |
| [usePromptTask.ts](../app/composables/usePromptTask.ts) | 区分首次签发、复用、查询和重签响应。短暂查询失败后允许重新核验，按服务端许可提供取消入口 |
| [wrapped-prompt.test.ts](../scripts/wrapped-prompt.test.ts) | 模拟真实 201 和 200 的区别，增加登录取消、响应丢失、短暂故障与非法凭证来源四项回归 |
| [check-skill-http.mjs](../scripts/check-skill-http.mjs) | 检查首页私有缓存策略、匿名任务访问、任务交互脚本与公开 HTML |
| [README.md](../README.md) | 订正访客复制权限、生产入口和采集边界 |
| [本报告](stage-07-1-dynamic-prompt.md) | 更新发布版本与各项验收证据 |

### 基线已有的 07.1 实现

| 文件 | 本阶段改动 |
| --- | --- |
| [app/pages/index.vue](../app/pages/index.vue#L149) | 选择器、代码雨和 Prompt 共用同一个 Agent |
| [app/components/auth/WrappedAccount.client.vue](../app/components/auth/WrappedAccount.client.vue#L9) | 从已有 Clerk 用户状态同步登录身份，切换或卸载时清理。与报告分享开关无关 |
| [app/composables/usePromptLogin.ts](../app/composables/usePromptLogin.ts#L8) | 复用登录弹框，处理取消、弹窗成功及重定向后的选择恢复 |
| [app/composables/usePromptTask.ts](../app/composables/usePromptTask.ts#L20) | 同源任务请求、响应校验、内存复用、过期、重签、取消及竞态保护 |
| [app/components/PromptBar.vue](../app/components/PromptBar.vue#L78) | 在原隐私弹框中确认、反馈任务状态，展开与复制共用同一份文本 |
| [app/constants/prompt-privacy.ts](../app/constants/prompt-privacy.ts) | 区分留在设备上的登录凭据与会复制给 Agent 的短期提交凭证 |
| [app/constants/prompt.ts](../app/constants/prompt.ts#L38) | 在本地采集指令后附上经过校验的任务信息 |
| [app/utils/prompt-clipboard.ts](../app/utils/prompt-clipboard.ts) | 支持延迟 ClipboardItem 和 writeText，写入完成后才确认成功 |
| [scripts/home/test-fixture.ts](../scripts/home/test-fixture.ts#L19) | 为隔离 SQLite 夹具补充 Drizzle D1 使用的 raw 查询方法 |
| [scripts/wrapped-prompt.test.ts](../scripts/wrapped-prompt.test.ts#L57) | 新增 8 项前端与任务服务联调回归 |

沿用了当前工作区已存在的登录弹框、账号控件和发布资源。未新增服务端路由、数据库迁移、鉴权例外或 Queue 参数，未开启分享功能。未修改 Skill、Collector、V1、信封、信纸或书写动画。

## 操作与实际接口

1. 访客可选择 Agent、展开本地采集预览、访问 Skill 和 Demo。点击 Copy Prompt 时检查登录状态。登录期间，当前标签页的 sessionStorage 仅记录 Agent 和十分钟截止时间。登录取消清除待恢复动作，成功只继续到隐私确认。刷新、拒绝说明和登录本身均不会创建任务。
2. 同意后，生产前端按下表调用原有接口。客户端不传 userId 或年份。统一使用同源会话、no-store、禁止重定向和 15 秒单次请求超时。服务端仍按 Clerk 验证的身份授权，年份固定 2026。
3. 新任务或明确重签得到有效凭证后，前端校验任务 ID、Agent、年份、代次、凭证格式和有效期，并在浏览器内存中生成专属文本。展开的 Full prompt 与剪贴板使用同一字符串。剪贴板拒绝时不显示 Copied，保留有效文本供手动复制。
4. 本地 Dev 不安装 Clerk，不调用任务接口。沿用原有本地采集预览与隐私确认复制，不生成测试身份或提交凭证。

成功响应为 `{ success: true, data }`，错误响应为 `{ success: false, data: null, code }`。下表为前端使用的接口，写操作在内存库与模拟 HTTP 中验证。生产仅匿名 GET 随机任务 ID，未对生产发起业务 POST。

| 服务端接口 | 请求与前端处理 |
| --- | --- |
| POST /api/report-tasks | 仅发送 `{"agent":"all"}` 或其他受支持选项。201 新建响应含 submissionToken，200 复用只含元数据。读取 taskId、agent、year、status、expiresAt、tokenVersion、reused |
| GET /api/report-tasks/:id | 已知任务再次复制或发现复用任务时查询。依据状态、代次、isCurrent、canCancel、recoverable 决定可用操作，无后台轮询 |
| POST /api/report-tasks/:id/reissue | 仅在用户选择 Reissue & Copy Prompt 后提交当前 tokenVersion。成功须为同一任务且代次恰好增加 1。旧凭证失效，原预留摘要与任务意图不变 |
| POST /api/report-tasks/:id/cancel | 待上传任务须有 canCancel。在途任务还须有 recoverable。用户再次确认才发送 `{"tokenVersion":1}` 等当前代次。响应须为 cancelled=true、expired 且代次加一。新建仍需另行确认 |

同一页面重复点击只允许一个请求流程。仍在等待上传、代次和截止时间吻合时复用内存凭证。刷新或切换 Agent 后如服务端复用未完成任务，原明文不可取回，提示用户明确重签。queued、processing 不发放新凭证。已知任务 ready、failed 或已关闭时提示当前结果，必须明确选择新建。没有全量历史查询接口，刷新后仅能由创建接口发现活动任务。若上一任务已完成，用户再次同意创建时可能签发新任务，旧成果继续保留。

401 提示刷新并重新登录，409 提示任务已变化或忙碌，429 提示等待。网络、超时、格式或归属范围异常均不会触发复制。已知任务查询遇到网络异常、429 或 5xx 时隐藏专属文本，下次查询确认同一任务、同一代次、同一未过期截止时间和等待上传状态后方可复用。401、格式错误、切换 Agent 或账号、离开或卸载页面时清除内存中的专属文本。已取消操作的迟到响应会被忽略。截止时间以 UTC 展示，到期和重新获焦时检查。系统剪贴板及已粘贴到 Agent 的文本不会被网站远程清除。

## 专属 Prompt

| 首页选项 | Collector 参数 |
| --- | --- |
| All | all |
| Codex | codex |
| Claude | claude-code |
| Antigravity | antigravity，涵盖 CLI 和 IDE |
| Grok | grok-cli |

保留 2026 年、本地临时目录、[Skill 公网地址](https://wrapped.codetoken.cloud/skill.md)、Skill 与 Collector 版本及 SHA-256 验证、110000 字节限制和本地汇总说明。新增任务 ID、专属凭证、UTC 截止时间及 `https://wrapped.codetoken.cloud/api/report-tasks/{taskId}/submit`。该地址只作为任务信息，指令明确禁止调用、上传或回显凭证。未向 Agent 传递 Clerk 会话、用户 ID 或私钥。

专属文本只在页面内存、用户展开的文本区域和用户请求的剪贴板中使用。没有将提交凭证写入 URL、浏览器持久化存储、Nuxt 共享状态、分析事件或应用日志。只应粘贴到受信任的本地 Agent，聊天历史和系统剪贴板可能保留副本。

## 自动化验收

| 检查 | 结果 |
| --- | --- |
| pnpm test:unit | PASS · 318/318，无跳过 |
| pnpm test:wrapped、pnpm test:collector | PASS · 98/98、60/60，计入全量 |
| 07.1 专项 | PASS · 12/12，计入 Wrapped |
| 项目、Worker、Wrapped server / node 和 Collector 类型检查 | PASS |
| Lint、registry:check | PASS · 使用仓库已安装的 Nuxt ESLint 可执行目录的真实路径。注册表共 7 个组件 |
| pnpm build:home、Wrangler dry-run | PASS · 54 个发布资源。未检出明文提交凭证或 Clerk 私钥模式 |
| V1、Skill、Collector | PASS · 三者 SHA-256 与 06.F 记录一致 |

新增用例在隔离内存库调用现有 Drizzle 任务服务，通过模拟 HTTP 和剪贴板验证登录取消、登录后只到确认、五种 Agent 的凭证绑定与文本一致性、双击与重签、过期、在途与完成状态、主动取消、账号或来源变化、网络异常、剪贴板拒绝与非法响应。没有模拟生产账号登录，也没有将服务层测试计作真实浏览器写入验收。

本地复用已运行的 Nuxt Dev 服务。组件页显示 Ready、Loading、Empty 和 Error。选择 Codex 后取消隐私确认仍保留选择，未显示 Copied。再次确认后 Chrome 和内置浏览器均显示 Copied。两者的自动化虚拟剪贴板均为空，粘贴工具也报告无可粘贴数据。Safari 补测前浏览器工具会话失效，系统剪贴板逐字读回未验证。模拟剪贴板的两种写入路径均已核对文本一致性。

## 生产发布和验收

现有 Worker `codetoken-wrapped` 从 `9037ea36-2e40-4c9e-a5d0-f34ea03d147f` 更新到 `5d98da4f-d507-48f3-98e4-48cb5795d33d`。Wrangler 回读新版本承接 100% 流量。沿用 `wrangler.home.jsonc` 和 `--keep-vars`。未创建新基础设施或执行迁移。

| 验收项 | 结果 |
| --- | --- |
| 生产资源一致性 | PASS · `pnpm check:skill:http --production --home` 通过。任务交互脚本 BIsrTLWb.js 与 Prompt 常量脚本 75dZbzNr.js 均为 200 且逐字节匹配。Skill v1.2.0 与内嵌 Collector v1.1.0 的摘要匹配 |
| 访客 Agent 与预览 | PASS · 正式浏览器实测五项采集参数及 2026 年，均无专属凭证。Claude 预览明确禁止上传 |
| 访客复制和取消 | PASS · 选择 Claude，展开并点 Copy Prompt，出现 GitHub、Google 登录入口。关闭后 Claude 仍选中，完整预览逐字相同，未显示 Copied |
| 公开资源及私有状态 | PASS · 首页、Skill、Demo 和信封资源可用。匿名读取任务返回 401 UNAUTHORIZED，data 为 null。首页和任务响应均带 private, no-store |
| 绑定与触发器 | PASS · 发布前后版本的 Clerk 绑定名、D1 标识、Queue 生产者、ASSETS 与五项限流绑定一致。发布输出确认主队列和死信队列消费者及每十分钟 Cron。未查生产业务正文或更改消费参数 |
| 登录后创建、重复复制、真实重签、取消及系统剪贴板 | NOT VERIFIED · 按负责人确认的只读范围，未使用生产账号发起业务写请求或直接写入 D1。登录后建任务与复制由负责人验收 |

## 负责人验收路径

1. 在正式首页用专用测试账号选择 Agent，点击 Copy Prompt 并完成登录。确认仍是原选择，取消隐私说明时不创建任务。
2. 再次点击并同意，确认写入成功才出现 Copied。展开完整 Prompt，在可信的本地文本环境核对内容一致、任务 ID 与提交地址相符、截止时间有效。不要把含凭证的文本、截图或网络响应发到聊天中。
3. 同页重复复制，确认任务未重复创建。刷新页面本身不建任务。若要验证重签，请仅在可撤销旧凭证的专用测试任务上明确确认。验证后清理个人剪贴板。
4. 本阶段无需也不应提交 JSON。未进入 07.2。
