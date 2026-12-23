# Stage 07.1 Development & Verification Report

2026-12-23 UTC · [正式首页](https://wrapped.codetoken.cloud/) · [任务接口](stage-06-2-report-tasks.md) · [后端审查](stage-06-backend-review.md) · [恢复与版本规则](stage-06-f-backend-reliability-fixes.md) · [06.V 验收范围](stage-06-v-production-verification.md)

## 范围

负责人已自行完成 Clerk 账号登录验收，并明确本轮生产测试只读，登录态复制由负责人自行验收。06.V 里尚未单独确认的双账号隔离、会话失效和真实提交链路维持原状态。07.1 只把任务凭证接入 Prompt，保留本地采集，不执行统计上传、寄语提交或报告展示联动。

## 修改文件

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

| 服务端接口 | 请求与前端处理 |
| --- | --- |
| POST /api/report-tasks | 仅发送 `{"agent":"all"}` 或其他受支持选项。201 新建响应含 submissionToken，200 复用只含元数据。读取 taskId、agent、year、status、expiresAt、tokenVersion、reused |
| GET /api/report-tasks/:id | 已知任务再次复制或发现复用任务时查询。依据状态、代次、isCurrent、canCancel、recoverable 决定可用操作，无后台轮询 |
| POST /api/report-tasks/:id/reissue | 仅在用户选择 Reissue & Copy Prompt 后提交当前 tokenVersion。成功须为同一任务且代次恰好增加 1。旧凭证失效，原预留摘要与任务意图不变 |
| POST /api/report-tasks/:id/cancel | 仅在可恢复、可取消且用户再次明确确认后提交当前 tokenVersion。旧任务进入 expired。创建下一任务仍需另行确认 |

同一页面重复点击只允许一个请求流程。仍在等待上传、代次和截止时间吻合时复用内存凭证。刷新或切换 Agent 后如服务端复用未完成任务，原明文不可取回，提示用户明确重签。queued、processing 不发放新凭证。已知任务 ready、failed 或已关闭时提示当前结果，必须明确选择新建。没有全量历史查询接口，刷新后仅能由创建接口发现活动任务。若上一任务已完成，用户再次同意创建时可能签发新任务，旧成果继续保留。

401 提示刷新并重新登录，409 提示任务已变化或忙碌，429 提示等待。网络、超时、格式或归属范围异常均不复制公开预览作为替代。切换 Agent、账户、离开或卸载页面时清理专属文本并忽略迟到响应。截止时间按服务端返回值展示为 UTC，页面在计时到期和重新获焦时检查。系统剪贴板及已粘贴到 Agent 的文本不会被网站远程清除。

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
| pnpm test:unit | PASS · 314/314，无跳过 |
| pnpm test:wrapped、pnpm test:collector | PASS · 94/94、60/60，计入全量 |
| 新增 07.1 专项 | PASS · 8/8，计入 Wrapped |
| 项目、Worker、Wrapped server / node 和 Collector 类型检查 | PASS |
| Lint、registry:check | PASS |
| pnpm build:home、Wrangler dry-run | PASS · 54 个发布资源。扫描 34 个文本类文件，未检出明文提交凭证或 Clerk 私钥模式 |
| V1、Skill、Collector | PASS · 与 06.F 摘要一致，V1 与初始同摘要文件 cmp 一致 |

新增用例在隔离内存库调用现有 Drizzle 任务服务，通过模拟 HTTP 和剪贴板验证登录取消、登录后只到确认、五种 Agent 的凭证绑定与文本一致性、双击与重签、过期、在途与完成状态、主动取消、账号或来源变化、网络异常、剪贴板拒绝与非法响应。没有模拟生产账号登录，也没有将服务层测试计作真实浏览器写入验收。

## 生产发布和验收

**已发布，登录态复制待负责人验收。** 现有 Worker `codetoken-wrapped` 版本 `7b03e9b2-5865-4c6a-bd60-b70d3d736804` 承接 100% 流量。沿用 wrangler.home.jsonc 和 --keep-vars。未创建新基础设施或执行迁移。

| 验收项 | 结果 |
| --- | --- |
| 生产资源一致性 | PASS · 切换初期一次验收失败，首页短暂引用旧脚本，两个新脚本曾返回 404。未改校验规则或再次部署。随后四个关键 JS 均返回 200 且逐字节匹配，正式根路径的 pnpm check:skill:http --production --home 复查通过 |
| 访客 Agent 与预览 | PASS · 正式浏览器实测五项采集参数及 2026 年，均无专属凭证。Claude 预览明确禁止上传 |
| 访客复制和取消 | PASS · 选择 Claude，展开并点 Copy Prompt，出现 GitHub、Google 登录入口。关闭后 Claude 仍选中，完整预览逐字相同，未显示 Copied |
| 公开资源及私有状态 | PASS · 首页、Skill、Demo、信封资源、Prompt 包通过。匿名读取任务与来信状态均为 401，带 private, no-store |
| D1、Queue 及 Cron | PASS · 发布前及访客检查后均有 3 份报告、4 个任务、3 条提交预留、2 份正文和 4 封来信。结构 24/24，关系异常为 0。主队列批量 10、并发 2、等待 5 秒、重试 3 次、延迟 30 秒。死信消费者和每 10 分钟 Cron 保持原配置 |
| 登录后创建、重复复制、真实重签、取消及系统剪贴板 | NOT VERIFIED · 负责人要求本轮生产测试只读。本次未使用已登录账号，也未对生产任务发起写请求 |

## 负责人验收路径

1. 在正式首页用专用测试账号选择 Agent，点击 Copy Prompt 并完成登录。确认仍是原选择，取消隐私说明时不创建任务。
2. 再次点击并同意，确认写入成功才出现 Copied。展开完整 Prompt，在可信的本地文本环境核对内容一致、任务 ID 与提交地址相符、截止时间有效。不要把含凭证的文本、截图或网络响应发到聊天中。
3. 同页重复复制，确认任务未重复创建。刷新页面本身不建任务。若要验证重签，请仅在可撤销旧凭证的专用测试任务上明确确认。验证后清理个人剪贴板。
4. 本阶段无需也不应提交 JSON。未进入 07.2。
