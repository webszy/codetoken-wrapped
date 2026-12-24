# Stage 07 End-to-End Review

## 1. Executive Summary

**FAIL · Stage 07.8 暂不签收。** 官方采集器走通了合成历史、统计上传处理器、队列消费、数据库回读和个人信纸映射。发现 **1 项 P1 数据问题**。All 模式要求检查五个已实现来源，服务端却接受只检查两个来源的报告，也接受包含三个预留来源的报告。两类输入都能通过数值对账。第一类可能漏算，第二类可能把本次范围之外的使用量计入年度总数。

| 验收维度 | 判定 | 证据边界 |
|---|---|---|
| 业务闭环 | PASS 隔离 / BLOCKED 生产写入 | 已登录账号的本人入口可读，显示首次创建。该账号没有可供阅读的已保存报告，本次没有生产写入授权 |
| 数据准确性 | FAIL | 官方路径的 215-token 样本逐层一致，All 的来源约束存在反例 F01 |
| 隐私与权限 | PASS 已测边界 / BLOCKED 双账号 | 合成敏感标记、拒绝上传、凭证隔离和私有响应通过。缺少第二个授权会话，第三方 Agent 处理行为也无法据此认证 |
| 可靠性 | PASS 隔离 | 06.F R1–R5 通过，生产配置八项回读一致。阅读中短暂离线会丢失页位 F03 |
| 容量 | NOT VERIFIED | 已获得真实资源数、读写路径、生产 SQL 查询计划及 Queue 配置。没有生产吞吐量或高峰延迟实测 |

2026-12-24 UTC 审查 `main` 的 `5eada8678d2e0a26cc9b3c6cd36c5f7b6cfe2671`，纳入审查前已有的 `app/components/PromptBar.vue` 未提交改动。CodeGraph CLI 定位调用链后核对实际文件。参考 07.1–07.7、06.2–06.4、06.F、06.V、统计契约及 04.2 基线。本报告中 PASS 只适用于同一行注明的环境。登录流程按要求跳过。

## 2. Business Flow Verification

| 阶段与入口 | 状态 | 本轮观察 |
|---|---|---|
| 07.1 首页 → 已登录账户 → 选择来源 | PASS 生产只读 | 用户指定的既有 Chrome 标签页展示五个选择和 My 2026 Wrapped。打开本人面板、刷新均返回 Create your first 2026 report。没有点击生产创建按钮 |
| 07.1 创建 → 签发 → 复制 | PASS 隔离 / BLOCKED 生产 | 同来源并发复用活动任务，只有创建胜方或明确重签返回凭证。模拟剪贴板核对完整文本。已登录生产任务及操作系统剪贴板逐字读回缺少样本 |
| 07.2–07.3 Prompt → Skill → 本地 V1 | PASS 正常样本 / FAIL All 范围兜底 | 实际运行校验过的内嵌程序，独立无 Node 证据见第 3 节。公开资源下载与业务上传使用不同步骤 |
| 07.2 确认 → Worker → Queue → 保存 | PASS 隔离 / BLOCKED 生产 | 实际请求处理器返回 202，消费前保持等待，消费后 SQLite 中的 JSON 和逐字段回读一致。队列传输及 D1 接口使用隔离适配器 |
| 07.4–07.5 队列中 → 解锁 → 个人前两页 | PASS 隔离浏览器 | 1440 和 390 像素视口均先看到排队封印，Ready 后点击重新核对状态，才进入含 215 tokens 的个人阅读器 |
| 07.3、07.6 收信 → 动态信纸 → 下载 | PASS 合成 / NOT VERIFIED 各真实产品签发 | 四种产品的独立凭证、零至四封组合走测试。浏览器实际导出两封合成信与前两页。未让其他产品代写 |
| 07.7 重新访问 → 重新生成 → 原 ID | PASS 隔离 / BLOCKED 生产 | 走实际服务函数验证旧版留存、失败隔离和稳定身份；线上当前账号为空，无法对比生成前后 |

服务层入口分别是 `scripts/home/server/services/endpoint.ts:24`、`scripts/home/worker.ts:7`、`scripts/home/consumer.ts:20`、`scripts/home/server/services/report-body.ts:7`。浏览器验收使用真实页面、Canvas 与下载控件，私有 API 返回的是合成响应。它与服务层测试各自覆盖一段链路，完整生产 E2E 仍待验。

## 3. Skill & Prompt Review

| 项目 | 状态 | 核对结果 |
|---|---|---|
| 公网 Skill 与构建产物 | PASS | `/skill.md` 200，169,783 字节，v2.0.0。SHA-256 `11794a1c375a10df4cc2fac1218d2ba65c221503be1643c4dfa7491dd9839f39` |
| 内嵌 Collector 与官方脚本 | PASS | 唯一 JS 块逐字节等于 `public/collector/wrapped.mjs`，v1.1.0，SHA-256 `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| 统计及寄语 Prompt 使用正确 Skill | PASS 源码、构建 | `scripts/build-collector.mjs` 分别生成两类 Prompt，验证 URL、版本和摘要。公开寄语包 `PZNOwpiR.js` 逐字节一致。整套工作区公网比对另见第 11 节 |
| 规范及 V1 基线 | PASS | 公开 spec 35,026 字节，摘要 `8359949ac0d01f604c1f4dea1f335ac1756ff580ac408645983f350d861b86d9`。线上、仓库两份 Schema 及 `git show 87ec613:shared/wrapped/report-v1.schema.json` 摘要同为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 展示与复制 | PASS 源码、隔离 / NOT VERIFIED 生产剪贴板 | `app/components/PromptBar.vue:71`、`:162` 共用生成文本，复制前再次查过期并比较 `displayed`。公开预览与签发后的完整文本有不同状态 |
| 本地采集与外层提交 | PASS 审查及合成 | Skill 与 Collector 不发业务请求。无 Node 的 Python 见证程序同样离线。仅专属外层 Prompt 描述业务 POST，公开预览无提交端点；两类令牌分别为 `ctw1_` 和 `ctl1_`，Prompt 无 Clerk 密钥或会话 |
| Agent Mode 数据范围 | PASS 规范与已测实现 / FAIL 接收约束 | 只选择一种模式，两种结果不得合并。All 应尝试五个来源，第三方执行器只读取获准的受支持来源。无法建立字段语义时停止或报告缺失；后端未完整执行范围规则，见 F01 |

**执行证据。** 本次 Codex 在隔离测试目录提取、验摘要并运行内嵌 Collector，仅指定合成 `--home`。取得总数 215，未执行真实业务提交。`scripts/wrapped-dual-mode.test.ts:35` 另起 Python `-I -S` 子进程，清空 PATH、绑定测试目录，验证无 Node、Schema、大小与独立对账，再与官方结果比较，略过实现版本标识。四组公开向量分别得到 **120、215、7、null**；空历史在本地合法，提交前返回 `NO_USABLE_DATA`。五来源去重样本各选项分别得到 Codex 120、Claude 95、Grok 10、Antigravity 36，All 为 261、4 会话、4 请求，上海时区峰值活动小时为 09。相同的 CLI/IDE 导入只计一次。覆盖的上游格式和手写 Python 见证有明确边界；未独立验证每个真实 Agent 临场编写采集器或在任意无 Node 设备完成审阅和发送。

另做了一次实际 Codex 自主实现验证。在空 PATH、Python `-I -S` 的本地子进程中，独立读取指定的已知 Codex 合成格式，校验 Skill、内嵌脚本、spec 和 Schema 的固定摘要，复用离线 Schema 检查函数，独立去重和分组对账。结果为 **120 total / 100 input / 20 output / 60 cache read / 10 cache creation / 5 reasoning**，1 会话、1 次请求。除采集器及适配器版本标记外，完整 V1 与官方路径深相等。本次实现只针对该格式和 UTC 样本，不能推广到其他来源或上游版本。

## 4. Data Accuracy Review

同一合成历史含重复 Codex 响应和 Claude 缓存。检查 **内嵌 Collector 输出 → 实际上传处理器 → 队列消息 report → 消费完成的 report_json → 授权正文服务 → 个人信纸模型**。请求返回 202，任务最终为 ready。队列对象及持久化对象与采集结果深相等。个人详情浏览器使用同一组输入的重新采集结果。测试实现见 `scripts/wrapped-dual-mode.test.ts:137`及 `scripts/wrapped-real-report.test.ts`。

| 指标 | 状态 | 实际口径或数值 |
|---|---|---|
| Total、Input、Output | PASS 正常样本 | 215 = 185 + 30。信纸、详情及 PNG 第一页均为 215 |
| Cache read、Cache creation、Reasoning | PASS | 80、15 属于 input；reasoning 为 null 且覆盖 partial。没有把缓存再加一次或将未知推理量置零 |
| Sessions、Model requests、Activity events | PASS | 此样本恰好均为 2。按会话、可证实调用及活动事件分别统计；Grok/Claude 子代理与重复响应另有来源级用例，活动事件不能代替调用数 |
| Active days、Longest streak | PASS | 两个相邻观测日，均为 2。按报告本地日历标签计算，不以固定 24 小时跨度推断 DST 连续性 |
| Agent、Model | FAIL All 来源守卫 / PASS 已知样本 | Codex 120，Claude 95。已知模型分别 120、95；未归属维度保留，份额只用该维度已知总数作分母。F01 导致来源总体不可信时可生成算术自洽的图表 |
| Hour | PASS | V1 mostActiveHour 比较活动次数，信纸 Peak hour 比较已归属 token；独立峰值、并列和未知小时有测试。时区取报告原始字段 |
| Weekday | PASS | 对已结束、有观测且总量已知的本地日期求日均；实测零进入分母，缺测与未结束当日不进入。明细含样本天数，稀疏样本限制峰值判断 |
| Month | PASS | 日桶按原始日历月合计。月状态区分未来、进行中、缺失、未知、部分和完整；上海月界、零值与部分覆盖见 `scripts/wrapped-real-report.test.ts:167` |
| 年度等级、称号、徽章 | NOT VERIFIED 产品规则 / PASS 私有展示 | `toPersonalLetterData` 固定 `identity: null`，私人 PNG 实际显示 Not rated。开发样例规则独立；尚无已确定的正式评分规则 |

合成报告还覆盖未知模型、缺时间归属、仅有会话、真实零和超大整数。`unattributed.model/date/hour` 可以重叠，不能相加。未使用任何真实用户历史评估上游日志完整率。

## 5. Privacy & Security Review

| 范围 | 状态 | 证据与限制 |
|---|---|---|
| 本地读取与输出 | PASS 已测程序 | 程序读取指定产品历史并输出聚合对象。用合成标记填充 prompt、模型名、目录或内容；双模式 stdout、上传体和队列消息断言均未出现标记或测试路径。Collector 测试拦截 fetch 后调用数为零。没有读取真实用户代码、对话、记忆、密钥、数据库或日志作为样本 |
| 第三方 Agent | FAIL 文案 / NOT VERIFIED 外部行为 | Skill 要求原始记录留在本地程序、避免进入模型上下文。CodeToken 的 V1 接收边界可以检查，第三方产品的对话、遥测及云端处理不可从本项目验证。见 F05 |
| 明确同意、拒绝、修改和放弃 | PASS 隔离 / NOT VERIFIED 真实人工同意 | 统计外层客户端在审阅前固定字节与摘要。拒绝、文件变化、过期等无请求。每封寄语独立确认，编辑后须重新校验与批准，支持跳过和明确换代；旧批准不覆盖新字节 |
| 私有权限与公开授权 | PASS 源码、隔离 | 每封仅发作者、语言、回顾、展望四个字段；服务端限定本人、任务、版本与槽位。创建、重签和提交不设置 is_public。自然语言过滤覆盖常见误传形式，无法识别任意隐私或证明作者身份、实际同意 |
| 未登录私有读取 | PASS 生产只读 | `/api/reports/overview` 返回 401、`private, no-store`；公网检查脚本在构建比对失败前还完成匿名统计状态与寄语 401 断言。未执行登录、退出或换号流程 |
| A 读 B 任务、报告、寄语 | PASS 隔离身份 / BLOCKED 双生产账号 | 路由及 SQL 绑定 owner、report、task、version，已有隔离反向用例通过。没有第二个获准使用的生产账号 |
| 过期、撤销、用途错配、旧版寄语及回执重放 | PASS 隔离 / BLOCKED 生产写入 | 统计与寄语独立鉴别；旧代次不能重新获得提交权，历史槽位不能写新版本；相同内容幂等，内容改变产生冲突。统计任务在创建时绑定 task 与 intent，提交后再关联版本 |
| 浏览器、缓存、日志和产物 | PASS 已审表面 / NOT VERIFIED 全量监控 | 凭证只随专属 Prompt 和提交 Authorization 头使用，前端保存在组件内存；登录意图 sessionStorage 只含来源等恢复信息。个人 URL 含任务标识与可选版本，无提交凭证。私有页面 no-referrer，canonical/OG 只用路径。发布资源通过已有硬编码凭证扫描。批处理日志仅统计数量、重试、耗时、积压。未读取平台完整日志、外部错误监控或任何第三方客户端的日志 |

源码证据见 `app/composables/usePromptTask.ts:56`、`app/composables/usePromptLogin.ts:46`、`app/constants/prompt.ts:73`、`app/constants/letter-prompt.ts:44`、`scripts/home/letters/content.ts:7`、`scripts/home/server/services/endpoint.ts:24`。隔离身份不是 Clerk 双账号生产验收。粘贴专属 Prompt 会把任务凭证交给用户选用的执行器，这是明确的信任边界。

## 6. Queue & D1 Reliability

| 项目 | 状态 | 源码及生产实际回读 |
|---|---|---|
| 统计 JSON / 整条 Queue 消息 | PASS | 110,000 / 120,000 UTF-8 bytes。除 `shared/wrapped/size.ts:1`、`scripts/home/submission.ts:6` 外，在线 Worker 内容只提取相应常量，实得 `11e4`、`12e4` |
| 主队列 | PASS | Queues API 返回批量 10、并发 2、等待 5 秒、重试 3 次、重试延迟 30 秒；目标死信队列为 codetoken-wrapped-dead |
| 死信队列 | PASS | 批量 5、并发 1、等待 5 秒、重试 100 次、重试延迟 1,800 秒 |
| 定时对账 / 在途恢复阈值 | PASS | Schedules API 返回 `*/10 * * * *`；在线 Worker 代码与 `scripts/home/recovery.ts:2` 均为 `15 * 60` 秒。一次查询时两队列 backlog_count 均为 0 |
| D1 绑定与迁移 | PASS | 当前版本 `WRAPPED_DB` 绑定与 `wrangler.home.jsonc` ID 相同，D1 只读回读 0000_report_tasks、0001_report_upload、0002_report_letters、0003_reliability 四条迁移 |

**PASS · 06.F 隔离回归。** R1 覆盖 D1 故障贯穿主队列最后一次投递、死信失败与恢复；R2 覆盖确认丢失、相同内容重发、取消或换代后的迟到消息；R3 覆盖重签与消费竞态，旧凭证不能复活；R4 拒绝空采集覆盖，保留有证据的零值及仅会话报告；R5 覆盖较早意图最后提交、得到更大 version 也不能覆盖较新意图。另有同内容重复上传只产生一次预留、重复消费不重写正文、批内独立 ack/retry、遗留无类型消息及历史迁移用例。详见 `scripts/wrapped-reliability.test.ts:79`、`:146`、`:185`、`:226`、`:274` 和 `scripts/wrapped-upload.test.ts`。

`consume` 顺序处理每条，单条异常只重试该条。最终失败以 message、digest、状态和未保存条件关闭任务；Cron 每类每轮至多标记 20 条，owner 读取也能根据时间计算可恢复，不必等待扫描完成。**NOT VERIFIED** 真实故障率、Cron 实际运行延迟、积压期间恢复耗时、生产死信耗尽后的行为。本次没有投递、拉取、重放或人为破坏生产消息。

## 7. Recovery Mechanisms

| 场景 | 状态 | 结果与证据 |
|---|---|---|
| 登录后未执行、拒绝或关闭浏览器 | PASS 隔离 | 等待任务保持封印；拒绝的外层客户端无传输；已往前推进的任务由服务端保存，可通过本人概览找回。遗失原凭证需明确重签 |
| 上传中断、确认丢失 | PASS 隔离 | 同一份已确认字节按回执和租约查询或重试，最终只保存一次；改动数据需要重新审阅。没有把传输中断显示为 Ready |
| 空报告、超大报告 | PASS 边界 / NOT VERIFIED 实际发生率 | 零来源 422，大小超限 413，未替换已完成报告。高使用量的有效 V1 也可能超限，详见第 10 节 |
| 过期、重复复制、重签 | PASS 隔离 | 前端提示重签或取消；失效代次不能提交。重复复制在有效期内可复用，准备中的请求单飞，剪贴板写失败可手动复制 |
| 连点重新生成、切换 Agent 时旧请求返回 | PASS 隔离 | 客户端取消或丢弃旧响应，创建端由同来源活动任务唯一约束兜底。不同来源有各自 intent，不依赖完成先后 |
| Queue 长等、提前拆信 | PASS 隔离及浏览器 | queued、processing、recoverable 均保持封印；只有当前或明确选定历史版本核对通过才打开。超时保留等待和恢复选择，不宣判丢失 |
| 部分寄语或全放弃 | PASS 隔离 | 0 至 4 封均可结束，未收到的寄语不制造占位正文；后来到达的寄语在下次阅读或刷新导出时纳入 |
| 刷新、恢复可见、账号变化 | PASS 隔离身份切换 / FAIL 阅读进度 | 正常恢复重新确认会话与版本，跨身份旧响应失效。读到中途回前台碰到一次 503 会退回封印并丢失页位 F03。真实重登按要求跳过 |
| 错误与加载反馈 | FAIL 局部 | 账号概览第一次加载和刷新都在无障碍树中宣告失败 F07。完成后为空态；本次没有观察到永久 Loading |

## 8. Report Version Management

| 不变量 | 状态 | 核对依据 |
|---|---|---|
| 用户、年度只有一个报告；重新生成保留 Report ID、Share ID | PASS 隔离 | `reports_owner_year` 唯一，创建对冲突复用。测试新建、成功、失败、再次成功及后来补信后核对同一 ID、路径和 `is_public=0` |
| 服务端意图决定当前；失败不覆盖旧版 | PASS 隔离 | `scripts/home/consumer.ts:52` 在事务中比较 `report_intents.sequence`。较老意图即使 version 更大也只入历史；提交、失败、取消均不会提前移动指针 |
| 历史统计与寄语独立 | PASS 隔离 | 读取同时限 owner、report、task、version。新版本零封，旧寄语可从授权旧版回读；历史态无签发入口 |
| 观看期间固定版本 | PASS 已测正常场景 | 阅读快照、Replay、历史版与迟到响应均有测试。回前台错误可中断当前阅读 F03，未观察到自动跳到新版本 |
| 重新生成不扩大公开权限 | PASS 已实现私有范围 | 服务端写入只更新当前指针与状态，默认私有；寄语不会迁移或取得公开同意。本轮未引入或验收公开分享 |
| 生产账号实际前后对比及跨账号拒绝 | BLOCKED | 当前账号无可读版本；缺额外授权账号和生产写入许可 |

关键用例位于 `scripts/wrapped-report-access.test.ts:53`、`:100`、`:137`、`:307`。历史每页返回至多 10 项，额外取一项判断下一页。分页输出有界，数据库内部扫描成本见 F02。

## 9. UI & Animation Integration

**PASS · 桌面和手机尺寸的真实 Chromium，使用隔离 API。** 测试视口 1440×850 和 390×850，手机尺寸启用减少动态效果。走 `/report/2026?task=…` 个人分支，先注入 queued，再返回 ready。实际点击封印、翻到数据页、打开详情、阅读两封合成寄语、在结束页下载、Replay 返回封印。桌面首次进入第三页出现 Skip writing，第四页无书写控件；移动端减少动态效果也能走完。未调用登录、创建或生产上传。

| 检查 | 状态 | 证据 |
|---|---|---|
| 信封与正文 | PASS 隔离 | 排队时 `aria-disabled=true`，拆开前再读状态。正文失败进入错误/重试分支，错误任务和失效版本不回落到 Demo。重复回包及迟到点击的动画闸门有独立回归 |
| 信纸与播放 | PASS 隔离 | 前两页显示合成报告实际值；第三、第四页按 Codex、Claude 显示确认正文。只有第三页取得个人书写资格。`useLetterPlayback.ts` 卸载时取消 RAF、渐变、观察器和尺寸计时器；轮询控制器卸载时中止 fetch 和定时器 |
| 新信、零封、重播 | PASS 隔离 | 阅读中的书页集合保持固定，服务端新增的信不会插入正在看的页；零封直接结束。0–4 封组合、重放与屏幕重排见 `scripts/wrapped-report-letters.test.ts:27` |
| 整册 PNG | PASS 两个视口样本 | 两份实际下载都叫 `CodeToken-Wrapped-2026.png`，1600×8504；桌面 14,013,976 bytes，手机视口 14,019,773 bytes。两张数据页、两封信、页脚均在；手机样本整图复看未见溢出或图表截断。网页两视口均无横向溢出 |
| 品牌、URL、二维码 | PASS 已测导出 | 导出显示 CodeToken Wrapped、wrapped.codetoken.cloud。对手机样本的实图用 Apple Vision 解码，内容为 `https://wrapped.codetoken.cloud`。文件名、可见版面和二维码均没有任务 ID 或凭证；个人导出没有传入 `brand.share` |
| 真实用户资料、超长自然语言、低内存整机 | NOT VERIFIED 生产 / PASS 合成排版用例 | 本轮图像抽检为两封信。长中英文逐字保留另有自动化；未将这些检查外推为所有字体、全部设备与账号头像的视觉保证 |

## 10. Performance Analysis

**NOT VERIFIED · 生产容量。** 50,000 PV / 300 秒为 **166.7 PV/s**。每个 SSR 页面、每次状态读取、每次上传和每封寄语的成本不同。没有对生产做压测。

**静态与首屏。** 正式首页匿名 GET 为 67,176 字节，官方 Demo HTML 为 37,916 字节，均 `private, no-store`。首页 HTML 引用 25 个不同的首方 JS/CSS，逐一 GET 均为 200，解压后共 897,390 字节，本地逐文件 gzip 合计 260,817 字节。候选 `dist/home/_nuxt` 全部 25 个 JS 合计 872,253 字节、gzip 298,516 字节，包含按需加载文件。独立 390×844 匿名浏览器冷启动，到 load 且 Copy Prompt 可见时观察到 33 次请求（文档 1、脚本 21、样式 4、字体 1、图像 1、其他 5），路径计数未见重复，loadEventEnd 约 1.69 秒。单次、无弱网仿真，不代表真实手机分位数。线上 732,312 字节的信封图及 Skill 均在边缘 HIT；抽查的带哈希 JS 仍需浏览器重新验证，见 F04。

**Worker 与 D1。** 首页和公开 Demo 要求逐请求处理 Clerk 状态，页面本身无 Wrapped 业务 D1 查询；打开本人概览才请求一次读取。个人页面通常至少经过状态 GET、正文 GET、拆封前再次状态 GET、寄语 GET，每个接口一次含 JOIN 的 SELECT，另加等待期间每轮一次。凭证上传在 `scripts/home/worker.ts:7` 先分流，不经过 Clerk。统计上传先限 IP、检查头部长度与凭证，再由有上限的 reader 检查实际字节；寄语上限 4,096 bytes。owner 小 JSON 路由读取顺序的例外见 F06。

正常首次生成（无重试、先收到队列发送确认）的顶层 SQL 估算为 **建任务 4 + 上传 4 + 消费 6 = 14 条**。建任务为三条写语句和一次查询；上传为查任务、预留、标 queued、查回执；消费为查预留、标 processing、写 JSON、更新指针、标 ready、查终态。约 7 次 D1 调用，batch 合并网络往返；触发器、副查询、索引维护、状态轮询、寄语及重新生成另计。重复消费也先 normalize、校验内容与摘要，再判断 ready。正文服务解析、校验已存 JSON，客户端映射时再次校验；这些 CPU 成本未在线测量。owner 状态、概览、历史与寄语读取未发现业务写入，隔离 `total_changes()` 回归通过。寄语一次查询读取最多四槽；历史每条有相关 count，概览的窗口函数须处理本人年度尝试记录，见 F02。

**历史查询的隔离对照。** SQLite 3.53.2 应用项目四个迁移，固定同一用户 15 个 ready 版本、同一份有效合成 V1、相同游标和 LIMIT 11。额外从 0 增至 100 个其他合成用户、各 100 个 ready 任务。两个场景均取回相同的 11 行；每 100 条虚拟机指令采样一次，单次查询从约 1,000 增至 71,100 条指令。各执行 21 次的本机耗时中位数分别为 0.102 ms、0.669 ms。生产 EXPLAIN 命中相同的 status 索引。这验证了无关任务增多也能放大查询工作量；本机耗时不能作为线上延迟预测。

**轮询。** 个人信封 5 → 15 → 30 秒退避，约 ±10% 抖动，单飞，12 秒单次请求超时。隐藏中止，重新可见即复核；Ready、failed、closed 等终态停止周期查询。寄语只在可见、收集面板开放且有在途信件时持续轮询（临时错误也会重试），遵守 Retry-After。Web Locks 只串行同源同资源的读取，各标签仍分别发请求，两个控制器也不共享结果。报告/寄语/历史同用 `TASK_READ` 每账号每位置约 60 次/分钟。5 个前台窗口在初始 5 秒档仅状态查询便约 60 次/分钟，另加手动刷新可触发 429。正常单标签页的信封 Ready 后已停止轮询，不能将所有用户一律按两个活跃轮询器估算。

| 假设场景 | 推算结果 | 用途 |
|---|---|---|
| 1% PV 各提交一份统计 | 500/300 = 1.67 份/秒；若每份另提交两封信，总入队约 5 条/秒 | 区分浏览流量与提交转化 |
| 10% PV 各提交一份统计 | 5,000/300 = 16.67 份/秒；每份另两封信约 50 条/秒 | 与实测服务时间比较，求可能的积压 |
| 同时有 500 个等待页面 | 5 秒档约 100 次状态读/秒，30 秒档约 16.7 次/秒 | 等待时间延长会改变在途人数；需另加恢复可见时的即时读取 |
| 主队列满并发，批内串行，单条平均耗时为 t 秒 | 理想消费约 2/t 条/秒；若假设 t=0.2，约 10 条/秒，输入 50 时每秒净增约 40 条 | t 是示例，批等待、重试、D1 串行争用及限流会改变结果 |

`UPLOAD_ADMISSION` 每位置约 60 次/10 秒；上传还查 Queue metrics，积压达到 5,000 返回 503。两类提交的 admission key 分别为 submissions 和 letters；此绑定和积压瞬时读数都不是全球硬上限。主队列批内逐条处理，单条慢消息拖延后项，失败仅重试该条。每十分钟每类最多标记 20 条，批量故障时标记可能跨多轮；owner 查询仍可按 15 分钟阈值提出恢复。样本 `synthetic(5,12,true)` 为 96,921 bytes，`synthetic(5,30,true)` 为 117,323 bytes，后者超出既定 110,000 上限；这说明有效高维报告也可能只能保留本地。维持既定上限，本阶段未将截断统计作为补救。

平台行为参照 [Cloudflare Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)、[Queue consumer concurrency](https://developers.cloudflare.com/queues/configuration/consumer-concurrency/) 和 [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)。

## 11. Production Verification

| 生产只读检查 | 状态 | 观察 |
|---|---|---|
| 已登录标签页、本人的报告入口 | PASS | 直接复用用户指定标签页。账户入口正常，空态稳定；未测试登录、退出或重新登录 |
| 匿名首页、官方 Demo、移动 Replay | PASS | 两页均 200。独立移动视口在官方 Demo 实际拆开并重播；这条公开路径展示官方卡片 |
| 已发布的公开资源 | PASS 对干净 HEAD | 将 `git archive 5eada86` 独立准备、构建 `build:home` 后执行 `node scripts/check-skill-http.mjs --production --home`，完整退出 0。Skill、规范、Schema、信封、两类 Prompt、控制脚本、匿名私有拒绝和排除路由均通过 |
| 当前工作区与线上完全相同 | FAIL | 当前构建要求 `/_nuxt/DrQ2F1ap.js`，线上 404。线上 HTML 实际引用 `/_nuxt/ZKld8USQ.js`，返回 200，67,941 字节、SHA-256 `e92251fed4ae9586d3df3a593836342234c8ef28f1799d87df746007f0ce612b`，与干净 HEAD 构建一致。这解释了工作区校验失败；线上首页引用的 25 个 JS/CSS 均有效 |
| Worker 版本与绑定 | PASS | `codetoken-wrapped` 版本 `ab5b081b-5139-4262-9676-ee8d036f4a17`，100% 流量。只读确认 ASSETS、WRAPPED_DB、REPORT_QUEUE、五个限流绑定、Clerk 私钥 secret_text 与公钥 plain_text；未记录密钥值 |
| Queue、D1、Cron | PASS 配置 | Queues API、Schedules API、Worker 现行代码常量、D1 迁移清单均已独立回读。D1 另外仅运行 EXPLAIN QUERY PLAN，不读取用户报告正文 |
| 生产已保存个人报告、实际授权任务、双账号 | BLOCKED | 已登录账号无现存报告，未提供单独可用的获准任务或第二身份。不能从其他租户选择已有报告补足此项 |

回读工具为 Wrangler `deployments status`、`versions view`、项目 `queue-check.mjs` 的只读主入口、Cloudflare GET 和 D1 只读查询。真实 Clerk/Queue/D1 **写入、再生成、故障恢复和跨账号拒绝没有生产实测**。阶段文档中的旧部署号、旧验收结论没有作为本轮线上结果。

## 12. Automated Test Results

环境为 Node 24.18.0、项目固定 pnpm 11.24.0、Wrangler 4.114.0。下表列出 package 脚本名或实际独立命令；单元测试等直接执行了 `package.json` 对应的原命令。三个测试数有重叠。

| 检查 | 状态 | 本轮结果 |
|---|---|---|
| `test:unit` | PASS | 364/364，0 fail、0 skipped，包含 Wrapped 和仓库其他单元测试 |
| `test:collector` | PASS | 60/60；含内嵌脚本从首页指令到私有 JSON、五来源、子代理、重放与未识别输入 |
| `test:wrapped` | PASS | 144/144；含 V1、统计对账、Prompt/Skill、寄语、06.F、状态机、版本权限和 PNG 编码 |
| `build-collector.mjs --check`、`collection-spec.mjs` | PASS | 两类 Prompt 的 pin、内嵌字节、四个公开合成向量一致。未运行写回生成器 |
| `registry:check` | PASS | 7 个组件 |
| `typecheck`、`typecheck:collector` | PASS | 两者均退出 0 |
| 附加 Worker 类型检查 | PASS | 首次独立 tsc 缺本地产生的 `WrappedEnv`；按项目文档用 `wrangler types` 生成忽略提交的类型后，`tsc -p scripts/home/tsconfig.worker.json` 退出 0 |
| `lint` | FAIL 脚本 / PASS 同配置 ESLint | 固定 pnpm 运行 `lint` 报 `eslint: command not found`。直接调用现有虚拟依赖库 ESLint 10.7.0 的 `bin/eslint.js .` 退出 0。原失败保留，见 F09 |
| `build` 根项目 | FAIL | 两次均在 Nitro SSR 打包阶段找不到 `shared/wrapped` 相对导入，一次为 `consistency.ts`，另一次为 `accounting.ts`。见 F08 |
| `build:home` 实际 Wrapped 生产目标 | PASS | 工作区与干净 HEAD 分别构建通过，当前工作区产出 61 个公开文件 |
| 正式配置 Wrangler dry-run | PASS | `wrangler deploy --dry-run --config wrangler.home.jsonc --outdir <临时目录>`，Worker 2,603.37 KiB / gzip 575.77 KiB，退出 0。根配置 `deploy:check` 的前置根构建失败，后续通用 dry-run 为 BLOCKED |
| `check:skill:http --production --home` | FAIL 工作区 / PASS 干净 HEAD | 两轮对照见第 11 节；没有跳过原脚本中的失败断言 |
| End-to-End | PASS 隔离分段 / BLOCKED 生产完整链路 | 无单独 `test:e2e` package 脚本。执行现有 Collector E2E、Prompt→上传→消费→保存用例，另做第 9 节个人页面双视口交互、实际 PNG 下载与解码 |

公开网络检查仅为普通访问。`scripts/home/check-upload.mjs` 等会写生产或注入故障的脚本没有执行。浏览器拦截只作用于隔离页面；正式首页及 Demo 的证据不使用替换响应。

## 13. Findings — P0 / P1 / P2 / P3

**P0：已审范围内未发现。** 生产双账号与外部监控仍有证据缺口。以下编号同时给出复查路径、实际证据、用户影响、上线风险与修复方向。

| 编号 / 等级 | 位置与复查方法 | 证据 | 用户影响与上线风险 | 建议修复与回归 |
|---|---|---|---|---|
| **F01 / P1** · All 缺少业务来源约束 | `public/collector/spec.md:17`、`shared/wrapped/coverage.ts:48`、`scripts/home/submission.ts:21`。在隔离进程用仓库 `synthetic(n,1,false,1)` 对 n=2、5、8 分别执行 `normalize` 和个人映射 | 三者均被接受，分别为 469,134、1,172,835、1,876,536 tokens。八来源多出 cursor、gemini-cli、opencode；两来源完全漏掉三条应有的尝试记录。官方正常向量仍正确 | 自主采集即使少扫描或额外纳入来源，仍可得到数值自洽、业务范围错误的年度报告。影响统计、图表及版本留存；生产实际受影响人数未知 | 在 Stage 07 任务业务校验中检查 `coverage.agents` 恰含规定来源，并约束 discovered/included 子集。未检测到的来源保留 `not_detected`。保持 V1 通用契约，覆盖缺行、预留来源和正常五来源；先评估历史已保存兼容性 |
| **F02 / P2** · 历史查询内部工作量无分页大小保证 | `scripts/home/server/services/report-access.ts:18`、`:62`。对源码 SQL 及生产 D1 取只读 EXPLAIN，历史使用整数游标和 LIMIT 11 | 生产历史计划为 `SEARCH t USING INDEX tasks_expiry (status=?)` 加 `USE TEMP B-TREE FOR ORDER BY`；该索引不以 report_id 开头。概览按 report_id 定位后仍物化、遍历和排序该报告的尝试；历史每行还做有索引的寄语计数 | 全库 ready 任务或个人历史增长时，读取十项也可能处理更多候选，拖慢同库请求。没有测到线上慢查询或越权返回 | 用不同租户与版本量级的隔离库记录 rows_read 和 p95；让历史访问顺序先限定报告再按游标定位，核对新计划、正确分页及权限 |
| **F03 / P2** · 短暂读取失败使阅读退回封印 | `app/composables/useEnvelopeTask.ts:164`、`app/pages/report/[year].vue:60`、`:135`。隔离控制器先 Ready 并打开，再切后台、回前台时返回一次 503 | 回前台前 reading=true/state=ready；其后 reading=false/state=retry，onLock 触发一次，已确认的数据键仍保留 | 用户在弱网切回页面会丢失当前页位，需要重新拆信。已保存内容和版本仍在 | 区分身份失效、版本不符和可重试传输异常。必要时暂停显示并保存页位；在同一身份、同一版本复核通过后恢复。回归 503、断网、401 与切换账号 |
| **F04 / P2** · 带哈希资源未应用长期浏览器缓存 | `scripts/home/prepare.mjs:39`。比较生成的 `_headers`、发布目录与线上哈希脚本响应 | 生成规则为 `/_nuxt/*` 一年 immutable，发布文件清单未包含 `_headers`；线上 `ZKld8USQ.js` 为 HIT，但返回 `public, max-age=0, must-revalidate` | 重访仍可能逐个重新验证资源。首屏引用 25 个 JS/CSS，集中访问时额外往返尤其影响移动网络 | 仅对内容寻址资源带出正确的缓存规则；保持身份相关 HTML/API 的私有策略和固定 Skill URL 的版本复核。验收时比较冷、暖缓存请求 |
| **F05 / P2** · 对设备本地隐私的承诺范围过宽 | `app/components/PromptBar.vue:381`、`app/constants/prompt-privacy.ts:13`、`app/constants/prompt.ts:73`。对照用户看到的隐私弹窗、实际专属 Prompt 与执行方 | 弹窗用“What stays on your device”列出对话、提示与代码；Prompt 也写对话、代码留在本地。CodeToken 能检查收到的字段，无法约束第三方 Agent 如何处理用户粘贴的任务凭证或自己的会话。首页 Privacy Policy 为不可点击的占位文本 | 用户可能把 CodeToken 的采集边界当作第三方服务的处理承诺。这是同意文案缺陷，未观察到原始历史被上传 | 明示 CodeToken 接收的统计或四个寄语字段，单独说明选用 Agent 的处理由其设置和服务决定；让用户在复制前能查看真实可用的隐私说明 |
| **F06 / P2** · owner 写接口的正文边界晚于缓冲 | `scripts/home/server/services/endpoint.ts:40` 与 `scripts/home/request.ts:11`。静态比对 owner 与统计上传的请求处理顺序 | owner 有声明长度时提前拒绝，实际长度检查在 `readRawBody` 收完整正文之后，用户限流也更晚；统计上传用有界 reader。未对线上发送异常请求 | 长度信息不完整时，错误提交可在最终被拒前占用超出 1 KiB 业务预算的 Worker 资源；生产影响未测 | 将已有有界读取思路用于 owner 小正文并前移适当限流，保留同源、会话、错误码与合法请求行为 |
| **F07 / P3** · 等待时向辅助技术宣告读取失败 | `app/components/PromptBar.vue:447`、`app/components/ui/AsyncState.vue:26`。在已有生产会话打开本人面板，再点 Refresh | 两次无障碍树先显示 Could not load your reports，随即正常出现 Create your first 2026 report。默认加载槽把错误标题放进 `sr-only` | 屏幕阅读器用户收到错误提示，可能重复刷新。普通视图的加载骨架与最终数据均正常 | 加载和错误提供不同的可访问标题，对 200 空态、成功列表和真实错误分别断言 |
| **F08 / P2** · 根生产构建失败 | `package.json` 的 `build`、`app/utils/report/letter-data.ts:1`。在当前工作区执行根构建，与 `build:home` 对照 | 固定 pnpm 的根构建及直接执行原脚本均失败。生成的 `_year_*.js` 含无法解析的 `../../../../../../../../shared/wrapped/…`，Nitro 报 externals are not allowed | 使用默认 build 或 deploy:check 的 CI 被阻断。专用 Wrapped Worker 构建和 dry-run 通过 | 检查根 Nuxt/Vite/Nitro 对共享模块的 SSR 路径解析，在干净目录分别构建两个目标，保留两套门禁 |
| **F09 / P3** · lint 依赖可执行文件未在项目入口暴露 | `package.json` 的 `lint` 与 devDependencies。运行固定 pnpm 的 `run lint`，对比已安装的 ESLint CLI | `eslint: command not found`。同一依赖树中的 ESLint 10.7.0 直接执行 `.` 退出 0 | 本地或 CI 的标准 lint 命令失败，难以复现统一检查 | 在后续修复中显式提供与配置兼容的 lint 入口，验证干净安装后原命令可运行 |
| **F10 / P2** · 多标签轮询仅串行、仍重复读 | `app/composables/useEnvelopeTask.ts:118`、`app/composables/useReportLetters.ts:117`、`scripts/home/server/services/endpoint.ts:52`。按同账号多可见窗口追踪调度与限流键 | 每个实例均在取得 Web Lock 后运行自身 fetch，标签之间不复用结果；共享 owner 的读额度。第 10 节给出五个前台窗口到达 60 次/分钟的初始档估算 | 多设备、多个可见窗口或积压导致等待时间变长时，容易增加 D1 读或延后状态更新。频率推算不代表已发生线上限流 | 在隔离环境测多标签真实请求数。需要时合并同资源的状态读取，保持身份和版本隔离，回归后台唤醒与 Retry-After |

## 14. Unverified Items

| 待验项 | 状态 | 缺失条件与复验标准 |
|---|---|---|
| 两个真实账号的本人及跨账号隔离 | BLOCKED | 需要两个已授权独立身份及各自测试任务/版本。逐项验证任务、正文、寄语、历史，保留脱敏状态码 |
| 真实生产 V1 → Queue → D1 → 拆信 → 下载 → 再生成 | BLOCKED | 当前账号为空且无新建生产数据许可。需专门授权的测试任务、测试数据及写入窗口；比较两次 Report ID、Share ID、版本、摘要和寄语归属 |
| 生产专属 Prompt 剪贴板及人工同意 | BLOCKED | 真实任务签发会写生产。需实际操作者在选用产品中逐份审阅、修改或拒绝，检查复制文本与预览，避免保存完整令牌 |
| 各产品临场实现、外部 Agent 行为和模型上下文边界 | NOT VERIFIED | 当前 Codex 对指定合成格式的独立实现及无 Node 子进程有证据；其他产品没有各自真实会话。无法从项目源码证明第三方零遥测或任意自主实现不会虚构统计 |
| 真机弱网、后台内存回收、全部极限寄语/头像的实际 PNG | NOT VERIFIED | 本轮双视口为桌面 Chromium，覆盖正常下载、尺寸与二维码。需真实设备及已获准数据，核实不同字体、截图缩放和低内存重试 |
| 生产故障恢复、峰值吞吐和 p95/p99 | NOT VERIFIED | 配置与查询计划已回读，尚无真实高峰观测。需既有脱敏指标或独立环境验证，不能用 0 backlog 推断容量 |
| 等级、称号和徽章 | NOT VERIFIED | 尚缺正式规则、版本和预期向量；当前“Not rated”展示符合实际 |
| 登录、退出和重新登录本身 | NOT VERIFIED | 按本轮范围跳过。已登录态的本人入口另有生产证据 |

## 15. Release Readiness

**FAIL · 不签收 Stage 07。** 合成核心流程可重复、已测持久化与展示一致、旧版保护和八项生产基线有证据。F01 直接影响业务统计范围；生产端到端和双账号又缺少必要证据。当前工作区也未满足“完整自动化及构建全部成功”，根构建与标准 lint 仍失败。

本次完成审查与问题记录，未改动业务代码、断言、Schema、Collector、Skill、数据库结构或生产配置。未创建生产任务、上传、故障注入、压测、部署或进入 Stage 08。

## 16. Recommended Fix Plan

1. **先处理数据正确性。** 为 F01 单独验证两面反例和完整五来源的未检测状态；保留正确的空值、未知模型及历史可读性。以相同字节在生产者、消费者、历史读取与纸面映射重复对账。
2. **复核发布门禁。** 处理 F08、F09，清洁安装后分别执行根与 Wrapped 构建、原 lint、全测试及正式配置 dry-run。保存与实际上线对象对应的构建清单，避免混比工作区产物。
3. **处理高峰与异常路径。** 对 F02、F04、F06、F10 在隔离环境记录读行数、延迟、冷暖缓存请求、单条消费时间和多窗口重试。优先解决历史查询扫大量无关记录的问题。保留现有 private/no-store、大小、重试与恢复边界。
4. **修正阅读与同意体验。** 针对 F03、F05、F07 验证弱网返回原页、第三方处理说明和屏幕阅读器提示；复测桌面、手机、零信/多信及 PNG。
5. **最后补授权验收。** 按第 14 节提供的条件执行真实 Agent、两个身份及指定测试任务的完整链路。只有核对生产版本/ID、私有权限和真实保存结果后，再决定 Stage 07 是否签收。
