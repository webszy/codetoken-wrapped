# Stage 06.F — Backend Reliability Fixes Report

2026-12-23 · CodeToken Wrapped · [审查基线](stage-06-backend-review.md)

## 结论与证据

| 问题 | 判定 | 处理结果 | 隔离故障回归 |
| --- | --- | --- | --- |
| R1 重试耗尽后卡死 | RESOLVED | 主消费、死信、定时对账和拥有者恢复各自检查任务状态与持久化结果。超时仅开放恢复 | [两条恢复路径与迟到成功](../scripts/wrapped-reliability.test.ts#L78) |
| R2 旧摘要锁定 | RESOLVED | 同内容可重试。统计允许主动取消后新建，寄语允许明确换代。旧消息无法写入新提交 | [重新采集与改写](../scripts/wrapped-reliability.test.ts#L146) |
| R3 旧回执复活 | RESOLVED | 同一事务轮换凭证和回执权限，内部消息身份独立。旧消息完成后旧凭证仍返回 401 | [确认丢失、并发重签与消费](../scripts/wrapped-reliability.test.ts#L185) |
| R4 空采集覆盖 | RESOLVED | 生产者在预留前返回 422，消费者拦截历史空消息。真实零值、仅有会话证据、可信部分覆盖仍通过 | [空历史与有效观测](../scripts/wrapped-reliability.test.ts#L226) |
| R5 当前版本规则 | RESOLVED | 按服务端成功创建任务的顺序比较已持久化版本。旧任务最后提交且最后完成也不能覆盖新成果 | [跨来源乱序及历史迁移](../scripts/wrapped-reliability.test.ts#L274) |

以上判定针对后端修复及可重复的隔离回归。线上只检查发布、配置、数据关系及只读访问，未在生产制造故障。真实会话和双账号验收另列在 06.V。

## R1 · 死信与恢复路径

- [Worker 入口](../scripts/home/worker.ts#L17) 将两条队列交给同一 [Consumer](../scripts/home/consumer.ts#L73)。批内逐条处理。主队列第 4 次失败时尝试写终态，仍请求重试，让平台按[死信规则](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/)转送。死信消费者只核对回执，不把正文重新送入主队列。
- 核对任务 ID、消息 UUID、摘要、提交时间和可转换状态。统计必须尚未保存正文，寄语必须尚未保存该版本和产品的来信。重复死信、已完成任务和被替换的消息不改结果。[寄语的条件写入和终态保护](../scripts/home/letters/consumer.ts#L10)与统计相互隔离。死信处理出错延迟 1,800 秒再试，记录聚合计数。
- [定时对账](../scripts/home/reconcile.ts#L6) 每 10 分钟按两张部分索引各取最多 20 条。仅对停留在 queued 或 processing 满 [900 秒](../scripts/home/recovery.ts#L3) 且无持久化结果的任务记录当前消息 UUID。标记后移出待核对索引，不改业务状态和更新时间。重复轮询不写库。没有积压时通常在 15–25 分钟标记，积压会延迟后台扫描。
- 拥有者查询和变更也直接判断时间与当前消息。即使定时扫描滞后、死信重试耗尽或 D1 故障覆盖全部重试，D1 恢复后满 15 分钟即可主动恢复，短于 4 天消息保留期。时限从最近一次进入队列或处理状态算起。数据库不可用期间不能承诺成功写入。
- 等待期间原消息仍可成功。用户主动放弃与消费者持久化竞争时，以先提交的条件更新为准。成功落库后不允许取消，先取消则原消息失去写权限。收到明确失败的统计可直接新建，失败寄语可重新签发。没有原始正文时需要重新采集或重新撰写。

## R2、R3 · 拥有者操作和凭证代次

[统一鉴权入口](../scripts/home/server/services/endpoint.ts#L24) 要求 Clerk session、本人归属、生产同源写请求、JSON 白名单以及现有读写限流。新增 POST 只接受 `{"tokenVersion":1}` 形式的当前正整数代次。未认证返回 401，其他用户的任务返回 404，状态或代次冲突返回 409。响应为私有且禁止缓存。

| 接口 | 行为 |
| --- | --- |
| GET /api/report-tasks/:id | [任务状态](../scripts/home/server/services/report-tasks.ts#L68) 返回 version、intentOrder、isCurrent、canCancel、recoverable 及 tokenVersion。未预留时 version 为 null |
| POST /api/report-tasks/:id/cancel | [新路由](../scripts/home/server/api/report-tasks/%5Bid%5D/cancel.post.ts#L1) 调用[取消服务](../scripts/home/server/services/report-tasks.ts#L109)。等待上传或满足恢复条件且无正文才允许。旧任务以 expired 终止并提升代次，保留原摘要。随后 POST /api/report-tasks 创建独立任务 |
| GET /api/reports/:id/letters | [当前版本收集状态](../scripts/home/letters/owner.ts#L29) 增加 canReplace、recoverable。已收到的槽位不能替换 |
| POST /api/letter-tasks/:id/replace | [新路由](../scripts/home/server/api/letter-tasks/%5Bid%5D/replace.post.ts#L1) 调用[寄语换代服务](../scripts/home/letters/owner.ts#L90)。只在本人当前有效槽位，核对旧消息和状态后轮换凭证并撤销旧投递。保留槽位任务 ID，下一次预留生成新消息 UUID |
| 两类任务的 POST /reissue 子路径 | 普通重签不放弃仍在途的提交。等待态需先结束 30 秒发送租约，旧摘要继续约束原文重试。明确失败的寄语可开启新投递，已完成任务不能重签 |

- [统计预留与回执](../scripts/home/upload.ts#L29) 使用 token_version 和 receipt_version。只保存哈希，30 分钟有效。重签用期望代次作条件更新，[数据库触发器](../scripts/home/drizzle/0003_reliability.sql#L30) 同步替换回执哈希和代次。并发重签只有一方成功。投递确认后重新核对当前凭证与有效期，[寄语确认](../scripts/home/letters/upload.ts#L56) 同样校验。
- 消息 UUID 代表一次逻辑提交，不是登录凭据。同内容重试复用原 UUID，普通重签不变更 UUID。旧消息仍能完成尚有效的提交，消费者无权重写回执哈希。当前凭证只能对同一份内容取得任务标识与处理状态，不能读取报告正文。不同内容返回 CONTENT_CONFLICT，取消或显式替换后可提交新内容。

## R4、R5 · 有效观测与年度版本

[业务校验](../scripts/home/submission.ts#L22) 保留严格 V1、一致性、年份、来源及体积检查。依据[既有纳入规则](../shared/wrapped/coverage.ts#L59)，有观测的零 Token、可信部分覆盖或指标未知但有实际会话证据的报告可以提交。未检测到来源、全部读取失败或无可用历史且无纳入行时返回 HTTP 422 NO_USABLE_DATA，不预留版本、不消耗凭证、不发消息。可在有效期内直接重采。旧生产者已发出的空报告经[消费端复核](../scripts/home/consumer.ts#L20)匹配摘要后关闭未完成任务，不改当前版本和来信。

[任务创建](../scripts/home/server/services/report-tasks.ts#L33) 成功插入后，由 D1 分配唯一递增意图序号。重复创建复用同源在途任务，重试与重签沿用原序号。version 仍是提交预留编号，可以有空洞，不代表优先级。当前版本取同一年度报告已成功持久化的最高意图序号。新任务失败或尚未完成时保留有效成果，旧任务可完成为历史版本。公开 share_id 始终留在年度报告上，来信不跨版本迁移。

[统计持久化](../scripts/home/consumer.ts#L44) 使用 [D1 事务批处理](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) 完成正文写入、当前指针比较、ready 更新与结果核对。比较不使用客户端时间、generatedAt、投递顺序、完成顺序或版本号大小。回归中先创建的 Codex 后提交得到版本 2，后创建的 All 得到版本 1。最终两个任务均 ready，当前仍为 All 的版本 1，对应来信和分享标识保持有效。

## Migration 与数据安全

仅向 Wrapped 专属 D1 的 WRAPPED_DB 应用 [0003_reliability.sql](../scripts/home/drizzle/0003_reliability.sql#L1)。[Drizzle 定义](../scripts/home/server/database/schema.ts#L41)、[快照](../scripts/home/drizzle/meta/0003_snapshot.json)与[迁移记录](../scripts/home/drizzle/meta/_journal.json)一同更新。先在隔离的本地 Wrangler D1 重放 0000–0003，再用内存库测试带历史数据的升级。生产迁移列表只有 0003 待执行，未修改旧迁移。

- 新增 report_intents，主键 sequence 自增，task_id 唯一且外键指向统计任务。存量按服务端 created_at 排序，同秒以 rowid 打破平局。历史任务缺少单独的意图时间，这一回填规则只近似还原旧顺序。未重算原当前指针，未修改历史版本号、分享标识、正文或寄语。
- 两类任务增加可空 recovery_message_id 和按 updated_at 排序的在途部分索引。report_submissions 增加 receipt_version，默认 1。三个触发器负责插入时分配意图、重签时同步回执以及兼容滚动部署期间旧生产者的写入。待上传且可验证的历史重签预留按当前哈希对齐。已经消费且无法验证代次的旧回执不提升权限。线上迁移前有预留且代次大于 1 的任务为 0。
- [消息解析](../scripts/home/consumer.ts#L8) 保留 06.3 无 type 的统计和 06.4 两种带 type 的信封。无需批量重发。既有失效消息只能命中其原始回执。回退到旧 Worker 会失去新的状态保护，故不能用旧代码回退来替代数据恢复。

| 生产只读检查 | 迁移前 | 迁移后 |
| --- | ---: | ---: |
| D1 与本地一致的表、索引、触发器 | 17 / 17 | 24 / 24 |
| 年度报告 / 统计任务 | 3 / 4 | 3 / 4 |
| 统计预留 / 有正文记录 | 3 / 2 | 3 / 2 |
| 已保存来信 | 4 | 4 |
| 在途统计 / 在途寄语 | 0 / 0 | 0 / 0 |
| 意图条数 / 缺失意图 / 有效回执代次不符 | 不适用 | 4 / 0 / 0 |
| 外键、当前报告关联、已收寄语关联、ready 缺正文、寄语版本归属异常 | 均为 0 | 均为 0 |

以上为结构与聚合校验。没有读取或导出生产业务正文，未创建生产测试数据。

## 自动化与构建

| 检查 | 结果 |
| --- | --- |
| pnpm test:unit | 301 / 301，36 个测试套件，无跳过 |
| pnpm test:collector | 60 / 60 |
| pnpm test:wrapped | 81 / 81 |
| V1 专项，wrapped-accounting 与 wrapped-report | 30 / 30 |
| 新增 wrapped-reliability | 11 / 11，计入全量与 Wrapped，以上数字不累加 |
| pnpm typecheck、typecheck:collector、Worker 及 Wrapped Nuxt server / node 的 tsc --noEmit | 通过 |
| pnpm lint、pnpm registry:check | 通过，使用仓库已有的 ESLint 可执行文件 |
| pnpm build:home、Wrangler deploy --dry-run | 通过，构建预检包括 Collector 同步、[队列与 Cron 断言](../scripts/home/prepare.mjs#L17)及前端产物过滤。客户端目录未检出 Clerk 私钥模式 |

[内存夹具](../scripts/home/test-fixture.ts#L8) 支持旧库和模拟死信批次。[任务套件](../scripts/wrapped-report-tasks.test.ts#L17) 加载完整迁移，[寄语重试断言](../scripts/wrapped-letters.test.ts#L131) 检查已撤销的消息 UUID 被安全确认。故障测试用事务中止触发器模拟写入失败，再禁用数据库直到主队列最终重试和首次死信处理均失败。分别验证 D1 恢复后的死信收敛、独立对账、拥有者取消及替换、越权拒绝、旧消息重投、并发消费和已完成状态保护。[迁移用例](../scripts/wrapped-reliability.test.ts#L293) 同时覆盖历史版本、原来信、同秒任务、已重签预留及旧版消息。

| 不变项 | 开始和完成时的 SHA-256 |
| --- | --- |
| V1 Schema | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| public/skill.md | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` |
| public/collector/wrapped.mjs | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| app/constants/prompt.ts | `0370e27aea5d17febde21f076fe0941f105e5579cfe6e3651b502d20b6b64deb` |

V1 摘要与 [04.2 基线](collector-reliability-fixes.md#L53) 一致。另取初始提交 `87ec613` 中相同摘要的 [Schema](../shared/wrapped/report-v1.schema.json) 通过 cmp 逐字节比较。继续使用 [110000 字节统计限制](../shared/wrapped/size.ts#L1)及 [120000 字节完整消息限制](../scripts/home/submission.ts#L6)。

## 生产发布与实际回读

按现有 Wrapped 流程构建后使用 wrangler.home.jsonc 和 --keep-vars 部署 [wrapped.codetoken.cloud](https://wrapped.codetoken.cloud/)。Worker 仍为 codetoken-wrapped，部署状态从 `915b306a-3666-46d7-bf0c-2f7fc3e027f6` 切换到 `cfe0f31f-bd62-403e-847b-ce381ca66d31`，新版本流量 100%。版本绑定回读确认原 D1、Queue、五项限流、静态资产与 Clerk 配置仍在，私钥为 secret_text。没有新建 Worker、Queue、存储或 Clerk 实例。

[Wrangler 源配置](../wrangler.home.jsonc#L18) 与构建预检一致。下表是部署后 Cloudflare Queues API 的实际回读值，等待时间由毫秒换算。

| 队列 | 批量 | 并发上限 | 等待秒 | 重试次数 | 重试延迟秒 | 保留秒 | 发布前后积压 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| codetoken-wrapped-submissions | 10 | 2 | 5 | 3 | 30 | 345600 | 0 → 0 |
| codetoken-wrapped-dead | 5 | 1 | 5 | 100 | 1800 | 345600 | 1 → 0 |

主队列继续指定 codetoken-wrapped-dead。死信重试数取 [Cloudflare 支持的上限](https://developers.cloudflare.com/queues/platform/limits/)，不嵌套另一条死信队列。发布前有 1 条历史死信，发布后积压为 0，再次回读 D1 数量及关系与迁移后相同。未手工拉取、清空或重放消息。积压变化只能证明读数变化，无法证明单条消息经历了哪个分支。

Schedules API 发布前为空，发布后返回 `*/10 * * * *`。这是触发器配置的证据，未观察完整的生产故障恢复周期。[Cron 配置传播](https://developers.cloudflare.com/workers/configuration/cron-triggers/)可能需要最多 15 分钟。

- pnpm check:skill:http --production --home 通过。首页、[公开 Demo](https://wrapped.codetoken.cloud/report/2026)、信封资源、[Skill](https://wrapped.codetoken.cloud/skill.md)、内嵌 Collector 和 Prompt 包匹配。公开 HTML 的 Clerk 配置检查、Nitro 回退与排除路由检查通过。
- 对任务状态与来信收集状态使用合成标识进行匿名 GET。两者均返回 401 UNAUTHORIZED 和 private, no-store。未进行带身份的生产写入、真实报告上传、压测或故障注入。

## 仍未验证与后续边界

1. R10 留给 Stage 06.V。需使用真实 Clerk 登录和两个独立账号验证任务查询、取消、重签、替换、回执及归属隔离。内存服务层越权回归和公网匿名拒绝不能替代该验收。
2. 生产 Cron 定时执行效果、长时间 D1 故障、死信重试耗尽及高并发行为没有通过线上故障实验验证。自动回归覆盖合成场景，配置上限不等于实测吞吐。恢复通过拥有者 API 提供，未增加前端操作入口。
3. 除 R5 外的其他 P2、P3 保留审查原结论。未修改首页、Prompt、Skill、Collector、V1、动画、展示、分享或长图导出。未启动 Stage 07。
