# Stage 09.2 业务统计、报告传播与运营后台

**结论为 PASS（本地专项验收）**。仅使用合成业务数据，未执行生产迁移、部署或线上数据查询。截图中的数字均为测试样本。

## 交付范围

Wrapped 独立构建新增只读页面 `/admin/stats` 和单一接口 `GET /api/admin/stats`。普通站点导航、My Wrapped、报告内容、公开链接、SEO 与 OG 保持不变。沿用现有 Nuxt UI、UiMetric 和 UiAsyncState。运营页不加载 GA4。

- [运营页面](../app/operator/OperatorStatsPage.vue)支持 Today、Last 7 days、Last 30 days、All time，默认最近 7 天。UTC 自然日包含今天，今天尚未结束。存量始终取查询时刻，切换日期只影响期间数据。
- [统计服务](../scripts/home/server/services/stats.ts)返回 `timezone`、`range`、`dataUpdatedAt`、`coverageStart`、`coverageAt`、`businessStart`，以及当前、期间、每日、Agent、普通传播、Demo 与单份公开报告数据。更新时间为服务端取数时间，页面支持手动刷新。
- 只接受 `range=today|7d|30d|all` 和可选的数字游标 `after`。公开报告每页 10 份，按服务端返回的 `next` 继续读取。All time 汇总全部保留记录，每日明细最多最近 366 天。日期外的历史不会被合并进图表第一天。
- [桌面截图](previews/stage-09.2/desktop.png)和[手机截图](previews/stage-09.2/mobile.png)使用同一份本地 D1 快照。点击公开来源可查看该报告逐日访问量。宽表支持水平滚动。

![桌面端运营统计，合成数据](previews/stage-09.2/desktop.png)

## 指标与事实来源

Wrapped D1 没有完整的 Clerk 注册同步表。一个账号按 Clerk 用户 ID 去重。匿名 Collect Only、本地生成和仅浏览的用户都不会进入已知报告用户数。没有跨产品合并，也没有把 GA4 事件当作业务结果。

| 指标 | 计算口径 |
| --- | --- |
| Known users / New known users | 保留的 reports 所有者去重，包含草稿。新增按该账号现存最早报告行的创建日归入，不能推断注册日期。 |
| Report users / Reports per user | 至少一份当前有效成功报告的所有者去重。有效报告数除以这批用户数。 |
| Active report users | 区间内有创建任务、可证实上传、成功、最终失败或最近一次切换分享的所有者去重。不把读页和轮询算作活跃，不追踪访客身份。 |
| Total / Public / Private reports | 复用当前版本指针，报告及对应任务均 ready、版本已保存、归属与年份匹配、未开始删除。公开还需分享已开启且可公开的 Agent 范围匹配。私有为总量减公开。 |
| Share rate | 当前公开份数 / 有效份数。所有零分母均返回 null，界面显示 —。 |
| New reports / Regenerated | 每个报告最早一次成功完成落在期间内计一次新增。期间保存次数减首次成功份数为重新生成次数。 |
| Versions / Generated | 现存有效报告下的 ready 任务数 / 期间转为 ready 的任务数。依赖 Consumer 将保存版本与终态一起提交的既有约束，一个任务最多有一条回执。 |
| Tasks created / Uploads accepted | 按 task.created_at 计实际新增。上传按唯一回执的 submitted_at 归日，要求任务已排队、处理中、成功或最终失败。只有预约或已过期且无法确认入队的回执不算。 |
| Failed / Success rate | 按终态 updated_at 归日。成功率为 ready / (ready + failed)。重试、轮询和重放不产生额外结果。 |
| Pending / Closed | 当前未过期的待上传、queued、processing 分列并求和。已取消或过期单列，两者共用 expired 状态，不进入成功率。 |
| Deleted | 从未删除转为逻辑删除时，按 UTC 日匿名加一。后续分段清理或重试不会再计数。 |
| Agent | Codex、Claude Code、Grok Build、Antigravity 各自统计用户、份数、占比、公开份数、版本和期间生成次数。日表列出逐日成功数。Legacy All 独立一行，分母含 Legacy，同一人可出现在多行。官方 Demo 不进入报告及 Agent 总数。 |

**留存边界**。业务趋势由当前仍保留的记录推导。删除会移除该报告及相关任务的历史贡献，最早已知日期也可能改变。已取消的旧任务若无法区分预约与已接受上传，选择保守排除。活跃口径保留最近一次分享切换，不重建更早的切换日志。期间的任务创建、回执与完成分别按各自时间归日，不能直接相除当作成功率。

## 传播与引流

普通报告和 WalterAIBuilder 使用相同的 [Stage 08.2 访问及点赞服务](../scripts/home/server/services/engagement.ts)，分别汇总。累计 Views 和当前 Likes 读取 report_engagement，普通累计包含已暂停分享的保留报告。平均访问量与有访客比例只使用当前公开报告。每日点赞、取消点赞按真实成员关系变化分别计数，重复设置无增量。

- 保持原有可见性、本人访问排除、机器人与预取过滤、UTC 日去重和匿名 Cookie 规则。页面读取、OG 和链接预览不会新增传播写入。重生成不换来源。暂停分享保留历史并拒绝新访客，重开恢复，分享时间取最近一次开启。旧报告若没有可靠时间显示 —。
- [浏览器分类](../app/utils/report/distribution.ts)优先采用 Stage 09.1 单值 UTM 白名单，再按外部来源主机边界归类。渠道仅有 x、youtube、github、reddit、discord、linkedin、producthunt、search、direct_or_unknown、other。服务端再次限定枚举。无来源、同站或无法确认归为 direct_or_unknown，其他可识别外站归 other。渠道是浏览器提供的提示，不作为授权依据，不在 D1 保存完整 Referrer、查询字符串或 UTM 原文。
- 只有实际插入有效访问键后才确认首次访问。同标签页 sessionStorage 临时保存公开来源和时间，30 分钟内不覆盖、不因刷新延长。进入首页创建或重新生成时，同源请求可带可选来源头，正式 URL 无变化。阻止存储、复制标签页、清除 Cookie、同日重复访问、换设备或超时均会影响覆盖率。
- [服务端归因](../scripts/home/server/services/referral.ts)只对真正新增的任务通过 waitUntil 异步尝试，核对任务所有者、目标报告未删除、访客的报告范围摘要、服务端访问时间和当前公开权限。可匹配登录前匿名 Cookie 或同账号访问，排除自引流及重新开放前的旧访问。支持跨 UTC 午夜，严格小于 1800 秒。官方 Demo 仅接受固定路径标识。来源损坏、权限不足、超时或写入失败不阻断任务。异步关联失败可能漏计，不从 GA4 猜测补齐。
- 每个任务只绑定一个来源。引流按任务创建日分组，统计关联任务和其中已 ready 的不同目标报告。浏览器关闭后仍可随终态更新。相同报告多次再生成只在同一组内算一份，按来源的去重数不可直接相加。传播指标不能解释为新增注册用户。
- Demo → 首页沿用 [Stage 09.1 的 GA4 漏斗](stage-09.1-ga4-analytics-integration-report.md)。在 GA4 探索中使用同会话的 page_view（page_type 为 official_demo）→ page_view（home）→ copy_prompt，可按 campaign_source 拆分。前两步也可用标准页面路径 /report/WalterAIBuilder 和 /。浏览器行为须满足既有同意条件。后台独立显示 D1 的 Demo 访问、点赞、渠道和任务结果，没有接入 GA4 管理凭证，未取得线上漏斗数值。

## D1 增量、历史与成本

[0010_business_analytics.sql](../scripts/home/drizzle/0010_business_analytics.sql)接在 0009 之后。Drizzle schema、快照、登记和迁移门禁测试同步更新。未改 Collector、Skill、V1、报告上传、版本保存或生成 Consumer。

| 变更 | 写入和清理 |
| --- | --- |
| report_views.channel / recorded_at | 随原去重行保存规范渠道和服务端秒时间，主键不变。无额外逐次浏览写入。旧行保留 NULL，避免把来源缺失的旧流量当成直达。 |
| report_engagement.share_changed_at | 仅真实切换时更新一次，复用稳定公开标识。未给任务创建依赖的 reports 增加必填字段。 |
| distribution_daily | 按目标、UTC 日、渠道存访问增量。点赞、取消按目标和日使用空渠道行，每次状态改变一次 upsert。 |
| report_referrals | task_id 唯一，记录公开来源。每个符合条件的新任务最多一行，外键随任务或来源删除。 |
| deleted_daily / analytics_coverage | 前者仅保存日期和计数，后者在迁移时记录真实覆盖起点。逻辑删除还清除来源和目标关联及按报告的日汇总，原始访问、点赞和总数随既有删除流程清理。 |

[原有 Cron](../scripts/home/background.ts)每次处理最多 500 个早于昨天的键，按 day、rowid 固定顺序先聚合再移除同一批键。两条语句放入一个 [D1 batch 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)，出错保留键，下次继续，成功后重跑不会再累加。排除删除中的报告及没有渠道的历史键。计数查询把已归档分桶与未清理键合并，清理延迟不产生双计。清理失败单独捕获，不阻断任务恢复和报告清理。现有每十分钟计划若持续满批，理论每天最多清理 72,000 行，生产需观察积压。

历史业务指标只读可核实的报告、终态、回执及现有累计总数。按日传播、来源、点赞变动、删除和引流从 0010 开始，首日可能不完整。接口返回覆盖日期与精确时间，范围跨越起点时期间汇总只含已覆盖部分。无历史的日明细返回 null，界面显示 —。未反推已清理的访客或旧点赞时间。

管理端每次刷新或翻页为一个 HTTP 请求、一个包含 9 条 SELECT 的 D1 batch。快照和首次成功去重需要读取保留的报告及成功任务，成本随存量增长。增量查询按日期和状态走索引。报告阅读和用户列表不执行后台汇总。没有新 Worker、Redis、跨产品共享或全站 Token 汇总。

本地使用 Wrangler 迁移 0000–0010、Miniflare D1 绑定、合成 V1 数据和本地队列投递。7 天样本含 73 份报告、88 个版本、93 个任务。D1 返回的九条查询 rows_read 依次为 438、502、13、1595、475、2、1039、162、547，共 4773 行。此数只描述该样本，包含索引和中间结果，不能推算生产延迟。EXPLAIN QUERY PLAN 确认按任务日期、回执日期、终态、分享时间、分桶日期、去重日期、公开页游标及来源分别使用 tasks_created、submissions_received、tasks_outcome、sharing_changes、distribution_days、view_expiry、reports_public 和 referrals_target。版本计数按 tasks_report_created 定位，避免每份报告重复扫描所有成功任务。

## 权限与上线边界

[服务端中间件](../scripts/home/server/operator.ts)在 Clerk 验证后只接受 session_token。Wrapped Worker 服务端绑定 `ADMIN_USER_IDS` 为逗号分隔的 Clerk 用户 ID，按完整字符串匹配。缺失或空名单默认拒绝。匿名 401，非管理员 403。页面与 [API](../scripts/home/server/api/admin/stats.get.ts)二次检查请求上下文，响应使用 private, no-store、noindex 和 no-referrer。接口复用 TASK_READ 限流，非法入参 400、超额 429、服务不可用 503。只读结果不包含管理员名单、用户列表、私有报告 ID、任务凭证、报告 JSON 或寄语。单份公开来源仅显示公开标识前八位。

发布仍需走项目已有的停写、预检、受保护增量迁移与就绪核验，再发布兼容版本并配置管理员。新访问写入与汇总依赖 0010，不能先发布新版到旧库。统计读取和引流异常隔离于任务主链路，数据库本身及同事务触发器仍依赖完整可用的 schema。未执行任何远端操作。

## 专项验收

使用[专项测试](../scripts/wrapped-business-analytics.test.ts)、既有上传与迁移测试、独立的 Wrangler 本地 D1 以及 Chromium 验证。真实本地 D1 跑过创建任务、上传、重复回执、Consumer 重投、死信终态、归因、点赞、分享、删除和 Cron 故障恢复。队列由测试驱动投递，不接入远端队列。浏览器使用编译产物的临时副本，仅向 Clerk 中间件提供本地临时公钥，配合本地签名的合成会话。项目代码中没有测试登录入口。截图时浏览器只允许访问本机回环地址。

| 编号 | 结果 | 观察 |
| --- | --- | --- |
| T01 | PASS | 同一用户的 Codex 与 Claude Code 在总用户中只计一次，分别计入 Agent。 |
| T02 | PASS | 第一个已提交版本使独立报告增加一份。 |
| T03 | PASS | 再生成增加版本和再生成次数，份数不变。 |
| T04 | PASS | 同一上传两次返回已接受，只产生一条回执。 |
| T05 | PASS | 消费成功后重放仍只保存一次。 |
| T06 | PASS | 最终失败及重复死信只计一个 failed。 |
| T07 | PASS | 等待、排队、处理分别显示，不稀释成功率。无终态时成功率为空。 |
| T08 | PASS | 开启后公开数增加，记录开启时刻。 |
| T09 | PASS | 暂停后从公开范围移除，历史保留，访问被拒。 |
| T10 | PASS | 多次切换、重复请求、重新生成均保持正确总数。 |
| T11 | PASS | 删除后报告、汇总、来源和目标关联移除，匿名删除数只加一次。 |
| T12 | PASS | 访问去重和当前点赞与原服务相符，重复点赞没有额外增量。 |
| T13 | PASS | Demo 独立汇总，访客不进入普通平均值，未创建 Demo 用户报告。 |
| T14 | PASS | UTM 优先，拒绝重复值、伪装主机与任意字符串。 |
| T15 | PASS | 同标签页首次有效访问、匿名转登录、跨午夜、超时、自引流、暂停分享、任务复用及后续成功均符合规则。 |
| T16 | PASS | 连续清理两次，归档前后每日和期间总数一致。 |
| T17 | PASS | 在移除键时注入失败，整批回滚，解除故障后重跑一致。 |
| T18 | PASS | 覆盖前显示缺失，旧键不冒充新增，零分母为空。 |
| T19 | PASS | 页面与接口匿名 401、普通账号 403。名单缺失、部分匹配均拒绝。 |
| T20 | PASS | 本地管理员页面和 API 均 200。三种身份均 private, no-store。1366 和 390 像素宽度均无整页溢出，四档日期、前后翻页、展开、刷新和错误重试通过。 |
| T21 | PASS | 缺少统计元数据时 API 返回 503，保存正常。归因插入故障和非法来源不影响任务创建。 |
| T22 | PASS | 检查九条查询计划和本地 D1 读行数，消除逐报告扫描全部成功任务的问题。 |
| T23 | PASS | 466/466 单元测试通过。registry:check、Drizzle check、Nuxt typecheck、Wrapped server/worker tsc、lint、build、build:home、git diff --check 均通过。 |

## 尚未验证

- 未连接生产 D1、真实 Clerk 租户、GA4 属性及真实用户流量。未验证线上 Demo 到首页的漏斗数、跨浏览器阻止存储的影响、真实设备表现及生产峰值延迟。
- 未做生产队列、长时间清理积压或真实多区域并发压测。当前为只读运营查询，全周期和大规模留存数据的成本需根据实际 D1 指标复核。
- 根项目构建仍有原有 billing/history 的 ES2019 BigInt 警告。此次未修改计费逻辑，Wrapped 独立构建通过。

**最终标记 PASS（本地）**。Stage 09.2 到此结束。
