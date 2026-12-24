# Stage 07.7 — Personal Report Access & Version Management

**本地开发与回归通过，未部署，授权生产验收待完成。** 本轮在 [Stage 07.6](stage-07.6-multi-agent-letter-integration-report.md) 上增加账户入口、任务恢复与只读历史。沿用 Stage 06.F 的写入、凭证、队列和版本裁决逻辑。没有变更数据库结构、Worker 绑定、Queue 配置、V1、Skill、Collector、信封或书写动画。

## 个人报告访问

登录后，从首页头像旁的 **My 2026** 打开 **My 2026 Wrapped**。只有打开弹窗、主动刷新或从历史返回时才读取概览。登录、刷新页面和退出都不会自动创建、取消任务或轮换凭证。

| 服务端状态 | 首页行为 |
| --- | --- |
| 无报告或尚无可恢复任务和已保存版本 | 提供来源选择和 Create report，确认隐私说明后才能创建 |
| 首次生成中 | Envelope 回到原等待信封，Manage task 复核任务；过期任务直接提供管理入口 |
| 已有有效版本 | Open version 打开当前版本，Version history 按需查历史 |
| 重新生成中 | 当前版本继续可读，同时列出不同来源的在途任务 |
| 失败 | 保留原报告，Retry 读取最新任务状态，允许显式重建 |

[账户组件](../app/components/auth/WrappedAccount.client.vue) 与 [PromptBar](../app/components/PromptBar.vue) 共享登录身份和弹窗开关。[查询控制器](../app/composables/useReportAccess.ts) 在关闭、换账号或卸载时中止请求、丢弃概览和历史。退出会清理已有 Prompt、报告正文与阅读状态。重新登录后再次打开入口，从服务端读取。正文和凭证不放入本地存储或 SSR 数据。

## 接口与权限

[统一处理器](../scripts/home/server/services/endpoint.ts) 从 Clerk 的 `session_token` 取得用户，服务端限定 2026 年。读取复用 `TASK_READ`，变更复用 `TASK_MUTATE` 和既有同源 JSON 校验。私有接口设置 `Cache-Control: private, no-store` 和 `Referrer-Policy: no-referrer`。缺少会话返回 401，指定他人的报告、任务或错误的版本组合返回 404。无本人报告时概览返回成功和 `null`。

| 请求 | 用途和约束 |
| --- | --- |
| `GET /api/reports/overview` | 新增。一次查询本人报告 ID、Share ID、预留路径、当前版本与任务，以及各来源最近一次仍需处理的任务。每个来源最多一条 |
| `GET /api/reports/:id/versions` | 新增。每页最多 10 条。用第 11 条判断是否还有下一页，`X-Before-Version` 传上页末项编号，严格小于该编号。非法游标返回 400 |
| `GET /api/report-tasks/:id` | 恢复任务、等待与拆信前复核。使用服务端的 `version`、`isCurrent`、`canCancel`、`recoverable` 和凭证代次 |
| `GET /api/reports/:id/versions/:version` | `X-Report-Task` 绑定任务，`X-Report-View: saved` 读取指定已保存版本。默认仍限当前。核对存储摘要和 V1 后返回原统计 |
| `GET /api/reports/:id/letters` | 同时提供 `X-Report-Task`、`X-Report-Version` 时只读指定版本并返回 `isCurrent`。仅传其一会拒绝。省略两者沿用原当前版本查询 |
| `POST /api/report-tasks`、`POST /api/report-tasks/:id/reissue`、`POST /api/report-tasks/:id/cancel` | 由用户确认创建、重签或取消。后两项绑定刚查询到的 `tokenVersion` |
| `POST /api/reports/:id/letter-tasks`、`POST /api/letter-tasks/:id/reissue`、`POST /api/letter-tasks/:id/replace` | 原有当前版本的寄语创建、重签和显式换代，历史阅读不开放这些操作 |

[概览与历史](../scripts/home/server/services/report-access.ts) 通过既有的用户年度唯一键、任务报告索引、意图及提交任务唯一键关联。历史只收录 `ready` 且已保存 `report_json` 的版本。列表提取 V1 生成时间、任务来源、Token 总量、覆盖信息、当前标志和已收到寄语数，省略正文、凭证和摘要。覆盖判定沿用第二页语义，按报告时区检查排他结束时间，结合采集状态、总量完整性及遗漏记录。缺失总量显示为破折号。翻页和书写不触发服务端查询。

## 重新生成、恢复与稳定身份

1. 选择 All 或单一来源，Regenerate report 进入原 Report Prompt 确认流程。每个新版本使用完整独立的 V1 数据。前端忙碌时拦截重复操作，后端同来源在途任务复用，不影响其他来源。
2. Manage task 先通过 [任务控制器](../app/composables/usePromptTask.ts) 读取原任务。过期可重签，已保留提交的任务只能安全重试原内容。用户显式取消后才能换内容重新开始。排队、处理中任务是否允许恢复取决于后端标记与阈值。超时本身不会导致客户端判定失败。
3. 服务端仍按创建任务的 `report_intents.sequence` 决定成功持久化的版本能否更新 `reports.current_version`。概览直接读取该指针，历史的当前标志也来自该指针。历史列表按版本号降序分页，排序与当前资格相互独立。生成中或失败不会清空旧指针。
4. 同一用户同一年度始终复用 `reports.id` 与 `share_id`。分享预留路径为 `/r/{shareId}`，不含任务、版本或凭证。重新生成、补充寄语和查看历史均不修改原路径或开启公开访问。公开路由及授权留给 Stage 08。

## 版本切换与寄语隔离

- 等待链接 `/report/2026?task=<taskId>` 首次解锁仍需当前版本。账户中的本人阅读链接 `/report/2026?task=<taskId>&version=<version>` 可指定已保存版本。无参数保留 Demo。参数缺失、格式异常或任务与版本不符均无法读取私有正文。
- 每次从账户选择版本在新标签独立打开。同标签路由以任务和版本区分实例，切换时释放旧实例的请求、画布、监听及动画状态。[信封控制器](../app/composables/useEnvelopeTask.ts) 在拆信后固定本次观看的报告、任务和版本。其他设备完成新版本后，下次复核仅切为只读，原正文、页码和动画保持。Replay 仍绑定原版本，打开最新报告需重新从账户选择。
- [正文](../scripts/home/server/services/report-body.ts) 和 [寄语](../scripts/home/letters/owner.ts) 都以相同拥有者、报告、任务和版本查询。寄语来源取该版本实际纳入的产品。新版本零封时可直接阅读前两页。历史保留原寄语、Replay 与 PNG，关闭收集和轮询，清除暂存凭证。
- 服务端寄语写入仍在条件更新中检查当前版本、任务代次、消息和摘要。旧凭证及迟到消息不能给新版本添加寄语。没有新增提交端点、回滚、删除或版本比较。

## 本地验收结果

[新增专项测试](../scripts/wrapped-report-access.test.ts) 8/8 通过。使用临时 SQLite 与 D1 测试适配器、真实提交及消费代码、合成 V1 和寄语。鉴权测试注入隔离的会话及限流结果。浏览器使用本地 Nuxt、模拟登录状态与同源接口响应，拦截外部请求。

| 场景 | 结果 |
| --- | --- |
| 乱序、失败、再生成 | 先创建 Codex 后创建 All，All 先提交成为 v1，较早意图的 Codex 迟到成为 v2，当前仍为 v1。模拟 v3 失败后 v1 可用，v4 成功后当前为 v4，旧消息未改变结果 |
| 身份和权限 | 首次建任务、成功、失败、再次成功的 Report ID、Share ID、路径一致，`is_public=0`。补寄语和读取历史后路径不变。其他用户、错配任务、缺失版本请求头、非法游标、限流均按预期处理。读操作前后 SQLite `total_changes()` 一致 |
| 历史统计与寄语 | 两版原始 V1 逐一比对相等。新版本初始零封，分别补充 Codex 后两版各一封，展望内容独立。旧版本创建寄语被拒绝 |
| 分页与会话 | 已存 12 版，读取前 10 条后新增一版，下一页仍为 v2、v1。关闭、退出或切换用户后迟到响应不会覆盖新会话 |
| 任务恢复与并发 | 过期任务复核仅 GET，双击重签仅发一次 POST，旧代次取消冲突，正确代次仅取消目标任务。已有回归覆盖派发确认丢失、同内容重试、超时、死信、晚到成功、寄语换代和旧队列消息 |
| 桌面 Chromium 1280 × 800 | 无报告引导、刷新、历史入口、恢复弹窗通过。v2 第三页显示 Claude，模拟跨设备更新后仍停在 Claude，收件入口隐藏。打开 v1 显示 Codex，错配版本未取正文。两次有效阅读共取正文 2 次、寄语 2 次，浏览器未发业务写请求 |
| 手机视口 390 × 844 | 概览弹窗无横向溢出，Regenerate report 进入隐私确认，未自动提交。真实账号与系统剪贴板不在该模拟范围内 |
| 自动化 | `pnpm test:unit` 364/364，`pnpm test:wrapped` 144/144，两集合有重叠。Lint、`pnpm registry:check`、Collector、Nuxt、Home Node、Home Server、Worker 类型检查和 `pnpm build:home` 通过 |
| 范围核对 | 信封、统计页、信头、结束页、钢笔、字体、签名、Prompt、Skill、Collector、两份 V1 Schema 和 Worker 配置共 17 项原有文件哈希匹配，`git diff --check` 通过 |

## 生产验收与遗留问题

沿用此前仅本地开发验收、先不发布的范围。没有使用生产测试账号、读取生产私有报告或写入生产数据。真实 Clerk 登录和跨端退出、线上 D1 / Queue 投递、生产恢复与重签、重新生成前后 ID 比对仍待授权环境验收。本地浏览器模拟覆盖界面与请求边界，不能证明线上会话与队列已通过。

发布后需使用授权测试账号记录原版本与稳定路径，核对退出重登、等待任务恢复、失败保留原报告、成功后历史统计与寄语独立、另一设备阅读不中断和第二账号拒绝访问。涉及生产创建、提交、重签、取消及寄语换代的场景需明确写入授权。Stage 07.8 继续全链路复核，Stage 08 再处理公开分享及寄语授权。
