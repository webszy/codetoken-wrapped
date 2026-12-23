# Stage 06 — Backend Review Report

CodeToken Wrapped · 2026-12-23 UTC · [正式站](https://wrapped.codetoken.cloud/) · 只读审查

## 1. 总体结论

**建议暂停进入 Stage 07，先处理 4 个 P1，并补齐 Clerk 真实会话验收。** 未发现已证实的 P0。现有 290 项单元测试全部通过。新增的内存故障测试复现了自动化套件尚未覆盖的恢复和版本问题。以下现象没有在生产环境制造。

| 编号 | 已复现的阻断问题 | 用户影响 |
| --- | --- | --- |
| R1 | 最后一次投递时 D1 仍不可用，终态也写不进去 | 报告或寄语可长期停在 queued / processing，重新创建、重签或原文重放都无法恢复 |
| R2 | 发送失败后预留摘要跨过期、跨重签保留 | 原文件丢失时，即使重新采集仅改变生成时间也无法继续 |
| R3 | 统计消息在重签后才完成，旧回执再次生效 | 已撤销的旧凭证可再次取得同一内容的回执，新凭证被拒。未观察到改写或跨用户读取 |
| R4 | 合法的零来源报告可以成为当前 ready 版本 | 已有可用报告及寄语退出当前视图，历史正文仍在 |

审查对象为当前工作区，Git HEAD 为 `13d4d18`，含尚未提交的 Stage 06 文件。线上 Worker `codetoken-wrapped` 100% 指向 `915b306a-3666-46d7-bf0c-2f7fc3e027f6`。已分别检查工作区、构建包、生产控制面和公开资源，未取得线上 Worker 源码逐字节等价证明。以下文件位置均使用本次工作区行号。第 12 节的相对路径默认从 `scripts/home/` 起算。

**证据口径**　“已复现”表示在本地内存 SQLite、项目真实服务函数和模拟 Queue 上观察到。“线上只读”表示本次从生产 GET、Cloudflare 控制面或 D1 结构和聚合查询得到。“历史”只引用此前阶段验收。“未验证”不计为通过。未改业务代码、部署配置、依赖、密钥、数据库或前端，未部署，未创建生产测试数据，未查看用户正文、令牌或死信载荷。

## 2. 四个阶段实际完成情况

| 阶段 | 可确认的实现 | 仍欠缺的证据或能力 |
| --- | --- | --- |
| 06.1 | 生产 Clerk、GitHub 和 Google 弹窗入口、账户菜单、退出和服务端身份检查 | [历史记录](stage-06-1-clerk-production.md)只到授权页面。登录成功、刷新、撤销、过期、退出与取消回调仍需实测 |
| 06.2 | 单用户单年度报告、分来源任务、短期凭证、拥有者查询和重签 | [任务验收](stage-06-2-report-tasks.md)与当前测试不能证明两名真实用户经 HTTP 完整隔离。存在 R2、R3 |
| 06.3 | 紧凑输出与体积限制、统计上传、Queue、D1 版本存储、DLQ | [历史公网测试](stage-06-3-report-upload.md)记录一次成功落库及一次死信。缺少末次故障和失联预留的闭环 |
| 06.4 | 独立寄语凭证、两个文本字段、四槽位查询、分类型消费 | [历史公网测试](stage-06-4-multi-agent-letters.md)验证 0/4 → 1/4 → 4/4。签发、重签、查询由脚本直调服务，尚未验证登录后的 HTTP 正向流程 |

## 3. 架构、数据流与职责

| 模块 | 当前路径和边界 |
| --- | --- |
| 本地 Skill / Collector | `scripts/collector/report.ts:10–22` 经 dispatch、clean、aggregate、validateReport，`output.ts:4–10` 输出完整文件并报告超限。没有业务上传 |
| 首页 Prompt | `app/constants/prompt.ts:25–35` 下载并验证 Skill，保留本地文件，明确禁止上传。授权、统计提交及寄语生成仍属后续流程 |
| Clerk / Nitro | `scripts/home/nuxt.config.ts:14–52` 注册生产认证。本人发起创建、查询和重签，服务端按会话身份查 D1 |
| Worker Producer | `scripts/home/worker.ts:7–17` 仅截取两条 Agent 提交路径，直接验证对应提交凭证。其余请求进入 Nitro。生产者只预留元数据、发送消息并确认状态 |
| Queue Consumer | `scripts/home/consumer.ts:11–104` 顺序分发统计和寄语，后者只更新寄语相关表。统计正文在消费阶段写入，寄语不参与报告 ready 判定 |

私有接口为 `POST /api/report-tasks`、`GET /api/report-tasks/{id}`、`POST /api/report-tasks/{id}/reissue`、`GET /api/reports/{id}/letters`、`POST /api/reports/{id}/letter-tasks`、`POST /api/letter-tasks/{id}/reissue`。独立提交路径为统计和寄语任务下的 `POST /submit`。当前年度页面使用内置 Demo，没有从 D1 读取真实公开报告的接口。

## 4. 数据库、归属与迁移

本地从空内存库按顺序重建 `0000_report_tasks.sql`、`0001_report_upload.sql`、`0002_report_letters.sql`。线上 Wrangler 显示无待执行迁移。对五个业务表及显式索引的 sqlite_schema 定义归一化空白后比较，**17/17 一致**。迁移依赖顺序和迁移记录，原始 CREATE / ALTER 语句不保证直接重复执行。未在生产重跑。

| 表 | 关系和检查 |
| --- | --- |
| reports | `server/database/schema.ts:15–31` 对用户和年度唯一，独立随机 share_id 唯一并默认私有。已有报告更新保留分享标识。current_version 为可空整数 |
| report_tasks | 同文件 33–59 行。复合外键绑定报告、用户和年度。活动任务按用户、年、Agent 部分唯一，有报告时间和过期索引。不同来源可同时存在 |
| report_submissions | 62–74 行。task_id 和 message_id 分别唯一，自增版本取决于首次预留顺序。完整 JSON 只写一次，数据库再次检查字节 |
| letter_tasks / report_letters | 76–129 行。报告拥有者、年度、统计版本、产品和任务由外键及服务查询共同约束。两个表各自按报告、版本、产品唯一。任务有状态，正文仅在收到后存在 |

线上只读聚合的外键异常、ready 报告无匹配当前结果、ready 任务缺正文、received 任务缺寄语、寄语任务版本与报告归属不符均为 **0**。检查没有输出标识或正文。现有唯一索引能防止同任务重复持久化，不能保证不同任务的业务内容互异。

本地 EXPLAIN 显示来信查询使用 reports_task_parent、版本主键、任务主键、letter_task_slot 和 letter_slot。扫描主要发生在 JSON 来源数组和去重集合，未发现该查询全表扫描业务数据。归属不是全由数据库强制，见 R9。代码和合成隔离测试未发现跨用户读写路径，不能据此代替生产双账号验收。

## 5. Clerk 登录与认证

- [生产中间件](../scripts/home/server/auth.ts#L3)限定正式来源，优先使用 Nuxt 命名并兼容旧名。线上回读到 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 为公开变量，`CLERK_SECRET_KEY` 为 secret_text。仅公钥进入 public 配置。缺键或格式不符直接 503，中间件异常也返回 503。没有关闭认证后放行私有接口的分支。格式检查本身不能证明密钥属于正确实例。
- 已检查安装版本 `@clerk/nuxt 2.6.21` 的 clerkMiddleware.js 和 clerkClient.js。SDK 在服务端调用 authenticateRequest，路由通过 [endpoint.ts:24–29](../scripts/home/server/services/endpoint.ts#L24) 再指定 session_token，要求 isAuthenticated 和 userId。客户端没有提供归属 ID 的字段。与 [Clerk 路由级授权建议](https://clerk.com/docs/reference/nuxt/clerk-middleware)一致。
- [账户组件](../app/components/auth/WrappedAccount.client.vue#L4)依赖 SDK 状态，使用 popup、15 秒加载提示及 signOut。仅生产首页挂载，见 `app/layouts/wrapped.vue:6,28–30`。未在此次审查中登录、授权、退出或撤销任何真实账号。
- 两套 Nuxt 入口用 dev=true、dotenv=false、清除进程内 Clerk 变量加载。均为 0 个相关模块、插件、服务处理器，运行时无键。首次默认监听遇到 EMFILE，改用轮询并关闭 DevTools 后完成检查，未启动本地服务器。开发开关由构建配置决定。无 auth 上下文时私有接口拒绝请求。
- 缺绑定分支的隔离测试得到 503，尚未进入 SDK。六个私有 handler 分别以缺少 auth、未认证两种上下文调用，共 12 次均 401。没有用假密钥或伪造已登录身份。没有独立 Clerk OAuth 自动化套件。
- 公开目录 27 个 JS、CSS、JSON 和 Markdown 文件、首页及 Demo HTML 未匹配私钥或明文提交令牌标记。Worker 包未发现私钥值或提交令牌字面量。应用未记录请求体或 Authorization，统计脚本 `app/plugins/analytics.client.ts:21–53` 去除查询串和片段。未审计平台日志留存、第三方采样或未来调用方的终端历史，不能承诺所有日志绝无泄漏。

## 6. 凭证与统计上传

| 属性 | 年度统计 | 寄语 |
| --- | --- | --- |
| 生成与时效 | `credential.ts:4–28`，Web Crypto 32 字节安全随机数，30 分钟 | `letters/scope.ts:18–27` 复用相同生成器和有效期，独立类型前缀 |
| 哈希与范围 | SHA-256 绑定任务、用户、年度、来源和随机令牌。报告经任务外键关联，版本在首次预留时形成，未把版本、过期时间或轮换序号直接纳入摘要 | SHA-256 另绑定用途、报告、统计版本、产品、轮换序号与到期时间 |
| 消费和回执 | 预留时锁定摘要，queued 后清任务哈希，回执哈希用于同内容重放。重签竞态见 R3 | 任务保留哈希，状态、消息 ID 与内容摘要共同限制。收到后不能重签覆盖 |
| 权限 | 只可提交对应任务、重放相同内容获取回执 | 只可提交对应产品、对应当前版本的最终文字 |

凭证经 Authorization 传递，不进入分享链接、队列或状态查询。两类入口有不同格式及库内作用域，交叉使用测试均拒绝。一次性约束指一次有效内容，重复请求可读同一内容的处理回执，不返回报告或寄语正文。凭证无法替代 Clerk 会话。过期以服务端时间判断，尚未清理的过期行可能仍存 awaiting 状态。

统计入口 `upload.ts:17–64` 只接受无查询参数的 JSON POST，拒绝编码体。先核对声明长度，再由 `request.ts:10–31` 对读流逐块计数、严格 UTF-8 解码。原始体、规范化正文各限 110000 字节，最终消息限 120000 字节。V1 结构白名单、深度和数组限制见 `shared/wrapped/schema.ts:129–179,193–226`。一致性校验检查统计分区、时间边界、覆盖情况、警告和汇总。服务端固定 2026，核对 auto 或所选来源集合，消费端重复验证。没有为原始对话、日志、路径、任意模型名、代码、记忆或寄语开放自由字段。结构合法不能证明来源真实或统计完整，见 R4。

成功入队后返回 202，状态可能为 queued、processing 或已完成。格式、身份、产品、方法、冲突、体积、媒体类型、语义、限流、暂时不可用分别使用 400、401、403、405、409、413、415、422、429、503。暂时性错误可带 Retry-After。202 不保证消息此刻仍可消费，见 R1。

## 7. Skill 体积和 V1 兼容性

[Stage 04.2 基线](collector-reliability-fixes.md#L53)与当前 `shared/wrapped/report-v1.schema.json` 的 SHA-256 均为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030`。另取 Git 初始提交 `87ec613` 中相同摘要的文件执行 cmp，逐字节相等。

本次用 `scripts/home/synthetic.ts`、真实 emitReport 和 normalize 重测。全部覆盖 365 天及 24 小时，输出可重新通过 V1 校验，与完整 JSON.stringify 逐字节相等。消息列按当前带 type 的信封、两个 UUID、十位秒时间和摘要本地序列化。

| 来源数 | 模型行 | 警告数 | 报告字节 | 消息字节 | 本地退出码 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 5 | 0 | 78,112 | 78,350 | 0 |
| 1 | 37 | 0 | 85,209 | 85,447 | 0 |
| 5 | 25 | 0 | 87,425 | 87,663 | 0 |
| 5 | 60 | 3 | 96,921 | 97,159 | 0 |
| 5 | 90 | 0 | 102,138 | 102,376 | 0 |
| 5 | 185 | 0 | 123,834 | 禁止入队 | 2 |
| 8 | 296 | 3 | 153,322 | 禁止入队 | 2 |

`scripts/collector/cli.ts:29–30` 和 `output.ts:4–10` 在校验后整份写 stdout，错误只到 stderr。超限时保留完整重定向文件、报告 REPORT_TOO_LARGE 并停止。体积检查不修改读取范围、字段、数值精度或 null。恰好 110000 的流通过，超过 1 字节拒绝。检查 Collector 源码、构建依赖限制、公开脚本和 Skill 模板，未发现业务上传代码。当前 Prompt 只下载 Skill。

| 产物 | 本地和线上核验一致的 SHA-256 |
| --- | --- |
| Collector 1.1.0，线上通过 Skill 内嵌 | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| Skill 1.2.0 | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` |

公网 Skill 129,650 字节，与报告限额分属不同对象。首页引用的 Prompt 分块、公钥边界及两份完整性常量已核对。

## 8. Queue 配置与可靠性

**三层证据**

1. 源配置 [wrangler.home.jsonc:4–40](../wrangler.home.jsonc#L4) 指向 worker.ts，声明单主队列、单 Consumer、DLQ、WRAPPED_DB 和五个限流绑定。未引入 R2 或额外后端 Worker。
2. `scripts/home/nuxt.config.ts:84–88` 设置 cloudflare-module、deployConfig=false。生成的 `scripts/home/.output/nitro.json` 确认 Nitro 不另生成部署配置。[prepare.mjs:14–20](../scripts/home/prepare.mjs#L14) 强制检查入口和五项参数。Wrangler dry-run 实际打包包含两类消息分支、会话校验、REPORT_QUEUE 和 D1，gzip 约 519 KiB。预演不证明云端并发设置。
3. Wrangler 版本和队列信息、Cloudflare 队列 API 在本次审查中独立回读。主队列 `codetoken-wrapped-submissions` 唯一生产者和消费者均为现有 Worker。死信队列 `codetoken-wrapped-dead` 无消费者。两队列保留期均为 345600 秒。主队列积压 0，DLQ 1 条、87,636 字节，与历史验收记录一致，未检查消息身份。

| 参数 | 源配置及构建断言 | 线上有效配置 |
| --- | ---: | ---: |
| max_batch_size | 10 | batch_size 10 |
| max_concurrency | 2 | max_concurrency 2 |
| max_batch_timeout | 5 秒 | max_wait_time_ms 5000 |
| max_retries | 3 | max_retries 3 |
| retry_delay | 30 秒 | retry_delay 30 |
| dead_letter_queue | codetoken-wrapped-dead | 同名 |

[并发上限](https://developers.cloudflare.com/queues/configuration/consumer-concurrency/)由平台按队列实施。代码还检查批索引，循环内逐条 await，每条消息独立 [ack 或 retry](https://developers.cloudflare.com/queues/configuration/batching-retries/)。无整批并行 D1 写入。未用公网压测观测满批和两个并发实例。统计发送端实测字节，寄语发送端依靠 4096 字节请求上限、封闭字段和固定小型信封限制，未单独测量序列化后大小。统一消费端检查 120000 字节。旧版不带 type 的统计信封保留兼容。

| 故障场景 | 本次验证结果 |
| --- | --- |
| 1. 预留成功，发送失败 | 503，未假报 queued。窗口结束后原文可重投，变更内容见 R2 |
| 2. 发送成功，确认丢失 | 人为让模拟发送先收下消息再抛错。Consumer 可从 awaiting 推进；同内容、相同消息 ID 可恢复。并发重签见 R3 |
| 3. 提交事务后 ack 抛错 | 内存测试中首次已经 ready，再投得到 ack，只有一份正文 |
| 4–5. 重复消息及两个 Consumer 并发 | 同一消息两次并发调用均 ack，count(report_json) 为 1。真实平台调度未测试 |
| 6. D1 临时失败 | 本地事务写入中断会回滚，processing 可在重投时继续。最后一次仍失败见 R1 |
| 7. 批内部分失败 | 既有测试中失败项 retry30，其他项仍可 ack；混合成功和失败的寄语不会整体回滚 |
| 8. 重试耗尽 | 能写终态时只更新匹配任务并请求重试，交平台转 DLQ。历史测试约 103 秒后 failed。此次没有新增死信 |
| 9. 旧版本迟到 | 已预留旧版不会回退较高 current_version。首次较晚提交的旧快照是另一种顺序，见 R5 |
| 10. 寄语失败 | 局部回滚和终态处理仅更新寄语表，年度报告内容、状态和公开标记未变 |

统计消费先验证回执关联、报告内容和摘要，然后以 [D1 batch 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/) 依序写完整 JSON、更新报告指针、检查正文存在并写任务 ready、读取终态。只有终态成功才 ack。未发现正常路径先 ready 后写入。单一版本行和条件更新阻止重复写入。若运维直接改写库，约束自身不能保证所有不变量，见 R9。

## 9. 多 Agent 寄语

- `letters/scope.ts:29–45` 取当前 ready 版本 V1 的 includedAgentIds。Codex、Claude、Grok 独立，Antigravity CLI 与 IDE 合并。All 和未纳入来源不产生作者槽位。没有寄语也能读报告。
- `letters/content.ts:4–34` 只接受 agent、language、retrospective、outlook。回顾 2026 和展望 2027 是两个独立文本，各最多 200 个 Unicode 码点。拒绝额外字段、明显多句、控制字符、常见代码、路径、凭证和对话标记。语义与隐私限制见 R6。
- `letters/owner.ts:27–103` 只允许报告拥有者为已纳入产品创建任务。重签需匹配 tokenVersion，只有待提交且不在投递窗口内或已失败的任务可签。旧版本不能继续提交。重复创建不返回原明文。已收到后无普通覆盖入口。
- `letters/upload.ts:18–61` 和 `letters/consumer.ts:10–43` 重核 Agent、所属报告、当前版本、消息及摘要。事务写正文和 received。回执不含原文。状态查询仅向拥有者返回 expected、received、slots 和已收到的两个字段及语言，缺席项为 awaiting_letter。过期由 expiresAt 表示。
- `X-Letter-Confirmed` 为调用方声明，产品凭证证明持有该槽位的权限。两者无法独立认证实际写信者、经历真实性或用户已同意公开。没有公开寄语接口，未来不得仅凭报告 is_public 推定用户授权寄语展示。

## 10. 五分钟 50,000 PV 的容量评估

以下是**场景估算，不是线上压测**。假设 45,000 次首页、5,000 次内置 Demo，合计约 166.7 个页面请求/秒，不计静态子资源。两者 SSR 均运行 Worker 和 Clerk，普通 PV 不写业务 D1。真实公开报告读取目前为 0。若未来把 5,000 次 Demo 换成真实分享读取，缓存未命中且每页读取一次时另有约 16.7 次业务读/秒。

| 五分钟内的独立动作 | 假设 A | 假设 B |
| --- | ---: | ---: |
| 统计任务创建 | 500 | 2,500 |
| 年度 JSON 成功提交 | 400 | 2,000 |
| 寄语任务创建及独立提交 | 各 800 | 各 8,000 |
| 报告状态查询，每份 10 次 | 4,000 | 20,000 |
| 来信状态查询，每份 5 次 | 2,000 | 10,000 |
| 新增消息平均速率 | 4 条/秒 | 33.3 条/秒 |
| D1 SQL 语句量级 | 约 20,000，66.7 条/秒 | 约 140,000，466.7 条/秒 |

计算依据为每次报告创建 4 条 SQL，统计上传和消费正常路径合计 4+6，寄语创建、提交及消费合计 2+4+4，每次查询 1 条。使用测试适配器计数并复核源码。SQL 条数、D1 往返、计费行数和实际吞吐量各不相同。未计重试、重复创建、故障和跨区延迟。报告与寄语查询共享每用户 60 次/分钟，两个接口若各每秒轮询一次会超过预算。

两个消费者都工作时，假设单条平均占用 T 秒，顺序模型的理想上限约为 2/T 条每秒。维持 A 需每条平均低于约 500 ms，维持 B 需低于约 60 ms，均未留故障裕量。假设平均 100 ms，B 在全部获准时五分钟约积压 4,000 条。入口在积压达到 5,000 时暂拒新增投递，不会主动清除已接受消息。若长时间停摆，仍有 4 天保留期风险。

实际入口还有先行限流。按配置，统计和寄语各有每位置约 60 次/10 秒的准入键，上传每 IP 每类 30 次/分钟，每任务 12 次/分钟，拥有者写共用 10 次/分钟。[Cloudflare 限流按位置近似计数](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)，单位置集中时 B 可能先遇到 429，多位置时总量又可能高于单位置预算。回读确认了绑定，未通过压测测量触发阈值。

本机 Node 24.19，102,138 字节样本预热 5 次后串行执行 JSON.parse 和 normalize 共 60 次，P50 约 1.04 ms，P95 约 1.12 ms。不含网络、Clerk、D1、Queue 或 SSR，不代表 Worker CPU。生产者和消费者都校验，寄语路径重复解析完整报告内的来源数组。建议先观测分路由 CPU、D1 P95、每条消费时间、最老消息年龄、retry、exhausted、unreconciled 和 DLQ 增量。状态查询宜退避、加抖动并在终态停止。没有充分证据认定可稳定承受 B。

## 11. 测试与线上核验

| 执行项 | 本次结果 |
| --- | --- |
| pnpm test:collector | 60/60 |
| pnpm test:wrapped | 70/70，覆盖 V1、会计一致性、任务、凭证、上传、Queue、寄语及页面工具 |
| pnpm test:unit | 290/290，包含上述套件，数字不可相加 |
| 类型和静态检查 | pnpm typecheck、typecheck:collector、独立 Worker、Nuxt server/node TypeScript、registry:check、Lint、git diff --check 全部通过。Lint 使用项目已安装的 Nuxt ESLint 可执行目录 |
| 生产构建 | pnpm build:home 通过，生成 41 个选定公开文件。Wrangler 仅做 dry-run 并检查临时包，未执行发布 |
| 本地补充 | 两个入口的无键配置、缺绑定拒绝、12 个私有 handler 拒绝用例、体积与摘要、内存事务、时序和重放、查询计划检查。未新增常驻测试文件 |
| 生产 GET | 首页与年度 Demo 均 200 和 private, no-store。两个私有 GET 无 Cookie 均 401 UNAUTHORIZED。Skill 和 Prompt 分块比对通过，未发布年份和排除路径保持 404 |
| 生产控制面 | 当前版本、绑定、队列、DLQ、迁移、SQL 定义和关联异常计数已只读核验。不执行含 POST 的 check-tasks、check-upload 或 check-letters 生产脚本 |

**未验证项**　正式账号 GitHub / Google 成功回调、刷新、退出和会话撤销，两个真实身份的所有者写入与越权拒绝，生产端故障注入、实际并发峰值及满批速度。未打开登录窗口或读取用户会话。旧测试中的直调 D1 和服务函数不能当作本次已登录 HTTP 验收。对线上状态只有审查时点的证据。

## 12. 问题清单与风险分级

**P0 0 项，P1 4 项，P2 6 项，P3 2 项。** 真实登录闭环单列为验收缺口，不按已发生故障计级。下列“本地”均使用隔离合成数据，SQL 在内存库运行。没有对公网注入异常。

### R1 · P1 · 最终失败无法落库后，任务失去恢复入口　已复现

**位置**　[consumer.ts:58–103](../scripts/home/consumer.ts#L58)、`letters/consumer.ts:41–44`、`server/services/report-tasks.ts:39–64,82–90`、`letters/owner.ts:89–100`、`upload.ts:39–40`。

**触发和影响**　D1 在最后一次消费时仍不可用，连 failed 更新也失败。代码只增加 unreconciled 计数并交还平台重试。主队列结束重试后，无定时对账或 DLQ 消费者改变任务状态。未完结任务继续占用唯一槽位。用户可能反复得到 202，却没有新投递。

**证据**　先使统计持久化批次失败，再在第 4 次投递模拟 D1 完全不可用。恢复服务后，任务仍 processing。将业务时间推进 1 小时，创建返回同一 processing 任务，重签 TASK_CONFLICT，同内容重放 202，发送计数仍为 1。寄语也可停在 queued 并拒绝重签。人工再次递交原消息可以完成该寄语。另一个分支中 failed 已成功写入时，直接重放原统计消息仍会 retry，不能把死信无条件重投当作恢复操作。

**建议与验收**　增加按任务和消息身份核对的超时恢复路径，区分在途、已持久化、可恢复与明确失败。对未对账和死信及时报警，建立受控重放或重新授权流程。验证持续故障覆盖全部重试后两类任务均能收敛，已完成版本绝不回退。恢复时限须短于队列保留期。

### R2 · P1 · 未送达的预留长期锁住相同来源或槽位　已复现

**位置**　[upload.ts:39–59](../scripts/home/upload.ts#L39)、`server/services/report-tasks.ts:50–64,80–89`、`letters/upload.ts:42–56`、`letters/owner.ts:89–100`。

**触发和影响**　预留成功，发送明确失败或确认丢失。30 秒后允许再次发送相同摘要，但没有释放旧预留。原文件不存在，或重新采集使时间变化，用户不能用新文件恢复。重签只更换凭证，不能取消预留。寄语待投递期间也不能安全改稿。

**证据**　模拟发送前失败得到 503。令投递窗口结束并把任务判断时间推进 1 小时，重新创建得到 reused=true、expired 和原任务 ID。重签到第 2 版后仅改变 generatedAt 1 秒就返回 409 CONTENT_CONFLICT，提交原文则为 202。寄语发送失败、重签后改第二句同样 409，原文 202。已有[阶段说明](stage-06-3-report-upload.md#L67)记录了需人工处理，当前没有用户可用的撤销流程。

**建议与验收**　保留原文安全重试。增加拥有者明确发起的放弃或替换流程，以新投递代次隔离旧在途消息，不能只按 30 秒超时直接清摘要。验证原文件丢失后能重新生成，迟到的旧消息无法覆盖新任务。

### R3 · P1 · 统计凭证重签后旧回执再次生效　已复现

**位置**　[upload.ts:29–40](../scripts/home/upload.ts#L29)、`upload.ts:48–55`、`submission.ts:37–44`、`server/services/report-tasks.ts:74–91`、`consumer.ts:31–35`。

**触发和影响**　发送成功但响应丢失，窗口结束后重签，原消息在新凭证首次提交前才被消费。重签只更新任务哈希和到期时间，未同步回执。转为 queued 清空任务哈希后，校验又采用旧回执哈希，并使用更新后的到期时间。

**证据**　模拟发送端已收消息后抛错。重签完成时旧凭证请求为 401。原消息消费至 ready 后，旧凭证对完全相同内容返回 202，新凭证返回 401。总投递数仍为 1。影响是撤销语义、内容一致性反馈和状态可见性，未观察到重复写入、获取报告正文或替代 Clerk。

**建议与验收**　令回执和可用凭证共用可比较代次。重签原子更新或废止旧回执的认证能力，将内部在途消息的完成权限与旧凭证查询权限分开。覆盖重签前后各种发送、确认、消费顺序，要求旧凭证始终失效。

### R4 · P1 · 没有任何有效来源的报告可取代已有结果　已复现

**位置**　[submission.ts:21–34](../scripts/home/submission.ts#L21)、`consumer.ts:40–54`、`letters/owner.ts:26–52`、仓库根 `shared/wrapped/coverage.ts:47–61`。

**触发和影响**　V1 允许如实描述未发现历史。业务提交只校验 V1、选择、年份和体积，没有区分采集诊断结果和可用年度报告。新版本落库后当前报告变空，旧寄语不再出现在当前收集结果中。没有物理删除旧数据。

**证据**　在已有一份 ready 报告和一封寄语的内存库中，用真实 collectReport 对隔离空目录采集。结果为 not_detected、0 个来源、总量 null。上传得到 202，Consumer ack，新任务 ready，current_version 从 1 变为 2，来信查询变成 0/0。数据库仍有原寄语 1 行。

**建议与验收**　在业务层单独定义可发布条件。无纳入来源时返回清晰的无数据状态并保留原版本和来信。区分确有观测的零值、可信部分覆盖与完全无数据。无需改变 V1，验证空设备、未安装、读取失败和部分覆盖。

### R5 · P2 · 多来源并行时，当前版本由首次预留顺序决定　行为已复现，产品规则待定

**位置**　`server/database/schema.ts:25,49–50,62–66`、`server/services/report-tasks.ts:10–14`、`consumer.ts:44–52`、`letters/scope.ts:35–45`。

先创建的 Codex 任务延迟上传，后创建的 All 先完成，旧 Codex 快照仍可拿到更高版本。本地合成样本显示采集日期从 1 月 3 日回到 1 月 1 日，当前来源从 All 变为 Codex。两个任务均可 ready，任务查询不返回自己的版本号或是否当前。这不同于旧版本队列重投，后者已有保护。若用户有意切换来源，该次替换可能合理。建议明确以用户生成意图或显式确认决定当前版本，状态返回 version 和是否当前，避免单纯信任设备时间。

### R6 · P2 · 两句寄语的语义与隐私只能部分由服务端判定　已复现

**位置**　`letters/content.ts:6–34`、`letters/upload.ts:35–43`、`letters/consumer.ts:10–13`。

自然语言中的项目细节及无关句子可以满足格式，正常包含英文缩写的句子也可能误拒。本地用虚构项目描述及无关天气句均通过 parseLetter，含英文 e.g. 的单句被拒。没有上传这些样本。影响是私有寄语质量与后续公开授权风险。建议本地逐句预览、用户明确确认、独立公开授权，增加多语言误判测试。避免将声明头、两个字段或槽位权限描述为独立身份、隐私或语义证明。

### R7 · P2 · 拥有者写接口的体积和频率限制执行偏晚　潜在风险

**位置**　`server/services/endpoint.ts:31–53`，对照 `request.ts:10–31`。

有效登录用户的请求没有长度声明时，处理器先完整 readRawBody，再判断 1024 字节、解析并限流。仅在请求头可用时早退，超限与解析失败路径不经过该用户的写入限流。实际业务字段能被拒绝，但已产生的读取成本无法收回。证据为调用顺序，未做生产大请求测试。建议身份和来源检查后尽早限流，流式读到上限即停，同时保留真实字节验证。

### R8 · P2 · 来信轮询与提交重复解析报告 JSON　查询计划已验证，规模影响未实测

**位置**　`letters/owner.ts:26–38,55–72`、`letters/scope.ts:35–45`、`letters/upload.ts:29–34,49–54`、`letters/consumer.ts:16–30`。

每次收集查询从正文提取纳入来源。签发会先读取整组槽位，上传和消费的多次检查还会重复访问正文。大报告叠加轮询时增加 D1 CPU 和读延时。本地计划出现 json_each 虚表、DISTINCT 临时集合，业务表索引正常。建议随报告版本事务保存已验证的产品集合，签发只读取目标状态，客户端退避并合并轮询。先量测 D1 延时再决定是否增加冗余数据。

### R9 · P2 · 部分跨表归属仅由服务层保证　潜在风险

**位置**　`server/database/schema.ts:15–30,62–73,76–104,111–127`、`letters/scope.ts:35–45`。

current_version 没有指向同报告版本的复合约束。寄语任务分别关联拥有者报告与统计版本，单独外键无法证明二者来自同一报告。当前 SQL 通过 report_tasks 与当前版本联查补足，线上检查异常 0。未来新增写入或人工对账若跳过联查，可能产生无法读取或归属不符的记录。建议评估复合约束或事务守卫，保留本次关联检查作为迁移门禁。没有证据说明现有接口能跨用户写入。

### R10 · P2 · 生产认证正向回归缺少自动化证据　未验证

**位置**　`server/auth.ts:3–29`、`server/services/endpoint.ts:24–29`、`check-tasks.mjs:7–25`、`check-letters.mjs:66,77–94,120`、仓库根 `app/components/auth/WrappedAccount.client.vue:26–56`。

现有脚本的 HTTP 认证检查集中在访客拒绝，寄语脚本的正向创建和重签直接调用服务。即使身份映射或 Cookie 生命周期出错，服务单测仍可通过。建议由负责人授权两名隔离测试账号，验证授权、刷新、退出、撤销和两个身份的读取、重签矩阵。该证据缺口独立影响是否放行，不表示已发现登录故障。

### R11 · P3 · 文档与交付入口不一致　已核实

**位置**　仓库根 `README.md:20–26`、`package.json:7–8`、`wrangler.home.jsonc:4,18–33`、`scripts/home/worker.ts:7–17`。

README 仍称未发布上传或 Queue。Nitro 的通用生成提示也只指向内部入口。运维若照内部入口发布，会遗漏提交和消费包装层。建议同步现有阶段文档，标明正式构建和入口，增加交付包入口检查。此次没有修改 README 或部署流程。

### R12 · P3 · 两套生产者及重试常量容易分化　已核实

**位置**　`upload.ts:17–64`、`letters/upload.ts:18–61`、`consumer.ts:71–97`、`prepare.mjs:17–20`、仓库根 `wrangler.home.jsonc:25–30`。

两类提交重复处理请求、预留、限流和回执。仅统计显式测量最终消息，寄语依靠较小输入上限。消费者硬编码 10 条、第四次终止、30 秒重试。当前数值与线上一致，未来只调整配置可能导致提前失败或终态缺写。建议提取公共传输检查、保留不同授权规则，并为可调参数及两种完整信封增加一致性测试。

## 13. 是否进入 Stage 07

**暂不建议。** 在现有 4 个 P1 关闭前接入外层 Prompt，可能把用户带入无法自行恢复的流程。建议 Stage 06 Fix 按以下结果验收。

1. 有限重试耗尽后，统计和寄语均可查到真实终态或安全恢复，不把已持久化结果改为失败。
2. 发送结果不明时既能原文重试，也能由本人明确替换丢失文件，旧消息不得回写。
3. 已重签的旧凭证在迟到投递前后持续失效。新凭证的回执行为有明确定义和并发回归测试。
4. 空采集不替换可用报告，不隐藏现有寄语。明确不同来源并行生成的当前版本规则。
5. 在另行确认的账号与生产写入范围内补齐 Clerk 正向登录及双账号隔离证据，再复核公开资源、版本和 Queue 生效设置。

本轮止于审查与报告。未执行修复，也未进行新的生产部署。
