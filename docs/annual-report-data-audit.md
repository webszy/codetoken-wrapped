# CodeToken Wrapped · Stage 04.1 — Annual Report Data Audit

审计基线为 `13d4d18`，Skill 1.1.0，Collector 与 Adapter 1.0.0，Report V1 `1.0.0`。范围为本次双面年度报告需求。文中“年度”均指选定时区、年度和采集截止点内，当前设备仍可核验的历史。所有算例均为合成数据。

**结论**　保留 V1 即可提供已观测的年度用量、活跃天数、连续天数、单日峰值，以及按日和小时的两套分布。星期和月份的已归属统计可直接从 Daily 派生。**不建议在 Collector 重存 Weekday、Monthly、Insights 或 Achievements。**

| 对报告有直接影响的发现 | 决策 |
| --- | --- |
| Hourly 同时有 Token 和活动次数。`activity.mostActiveHour` 只按次数选取 | Token 峰值另算。按小时可归属的同一指标作分母 |
| Daily 稀疏且没有逐日覆盖证据。已列出的日总量也可能只是小计 | 可展示观测热力图。不能把空白补零、发布无条件的自然日日均或断言全年稳定性 |
| All 只保留合并活动次数。不同来源的活动分布可能输出完全相同的 JSON | 若双面报告必须显示逐 Agent 活动数，需扩展契约。不能用模型请求数替代 |
| Grok 的部分模型请求拆分冲突能使整个 All 失败。Antigravity 双端同量副本可静默改变日期和模型 | 先补异常路径验证，优先在原契约内解决归属和隔离问题，再考虑扩字段 |

## 1. 现有协议与证据范围

依据 [03.1 来源映射与约定](agent-field-mapping.md)、[03.2 计量规范](token-accounting-standard.md)、[03.3–03.5 开发与验收](collector-development.md) 和 [03.6 客户端验收](public-skill-acceptance.md)，逐项回查本地实现。03.1 的建议和旧示例仅作对照。[现有示例](../app/utils/report/artwork.ts#L113)使用固定指标和[伪随机图形](../app/utils/report/artwork.ts#L184)，不能证明真实统计已接通。本轮未采集个人历史、未访问生产站点。

[首页参数](../app/constants/prompt.ts)固定 2026 年，默认设备时区，传递原选择。[公开 Skill](../public/skill.md)要求核对整份文件和内嵌脚本摘要、本地运行、仅展示摘要和覆盖缺口，失败停止。[CLI](../scripts/collector/cli.ts)另支持显式年度和时区。[入口](../scripts/collector/report.ts)按 [dispatch](../scripts/collector/dispatch.ts) → [clean](../scripts/collector/clean.ts) → [aggregate](../scripts/collector/aggregate.ts) → [validateReport](../shared/wrapped/consistency.ts#L168) 生成一份 JSON。Skill 不另算指标。旧版 `public/collector/schema.json` 属 Codex v0.1，不参与本审计。

下表对应 [Draft 7 JSON Schema](../shared/wrapped/report-v1.schema.json) 行号及 [Zod 定义源](../shared/wrapped/schema.ts#L129)。模块状态仅指结构及写入路径存在。细项可用性见后文。

| 逻辑模块 | 状态 / 分类 | V1 路径、边界与写入依据 |
| --- | --- | --- |
| metadata | SUPPORTED A | L9–52，`metadata.{year,timeZone,startAt,endAt,collectedAt,generatedAt,scope,collectorVersion}`，由 dispatch、report 写入 |
| summary | SUPPORTED A | L136–170，`summary.tokens` 和五项计数，aggregate L96–100 |
| agents | SUPPORTED A | L172–207，`agents[]` 按纳入 ID，最多 8 行，aggregate L51–55 |
| models | SUPPORTED A | L208–274，`models[]` 按 Agent 与已知模型成对分组，最多 296 行，aggregate L56–75 |
| daily | SUPPORTED A | L275–298，`daily[]` 唯一当地日期，最多 366 行，aggregate L61–65、79 |
| hourly | SUPPORTED A | L299–322，`hourly[]` 唯一当地钟点，最多 24 行，aggregate L61–66、80 |
| coverage | SUPPORTED A | L82–135、520–550、586–690，整体与按 Agent 的覆盖、来源和时间边界，[Collection.coverage](../scripts/collector/local.ts#L130)、[合并校验](../shared/wrapped/coverage.ts) |
| 选择、活动、未归属、警告 | SUPPORTED A | L54–81、323–459，`selection`、`activity`、`unattributed`、`warnings[]`，aggregate L68–102。警告仅有受控代码和次数 |

**判定规则**　SUPPORTED 已有可直接使用的观测值。DERIVABLE 可用现有值派生。PARTIAL 受来源或覆盖限制。MISSING 缺必要字段或证据。UNRELIABLE 有候选值但不足以支撑该结论。A 为 Collector 已输出的采集或聚合结果，B 为报告侧派生，C 为需要新增采集证据或扩展协议。即使标为 SUPPORTED，具体报告仍须检查空值与覆盖。后文 T1–T7 为已有测试，P1–P6 为本轮只读核验，索引见第 10 节。

## 2. 年度基础统计与字段映射

正面核心数字与背面明细共用同一份报告。下表的 Token 子项对应 [TokenMetrics](../shared/wrapped/report-v1.schema.json#L692)，各来源的原始字段见第 3 节。计量依据为 [normalizeTokenMetrics、aggregateTokens、deriveActivity](../shared/wrapped/accounting.ts) 和 [聚合过程](../scripts/collector/aggregate.ts#L34)。

| 需求 | 状态 / 分类 | 字段、计算口径与覆盖 | 依据 |
| --- | --- | --- | --- |
| 年度 Token 总量 | SUPPORTED A | `summary.tokens.totalTokens`，汇总已核实总量。部分已知时为小计，无总量证据为 null。必须联读 `coverage.tokenCoverage.totalTokens` 与来源状态 | T1、T3、P1 |
| Input Tokens | PARTIAL A | `summary.tokens.inputTokens`，完整输入含缓存读、写。缺独立缓存项时可能未知 | T1、T4 |
| Output Tokens | PARTIAL A | `summary.tokens.outputTokens`，完整输出含已计入的推理。仅会话总量无拆分 | T1、T3 |
| Cached Read Tokens | PARTIAL A | `summary.tokens.cachedReadTokens`，输入中的读取量。来源未给时不能倒算 | T1、T4–T6 |
| Cache Creation Tokens | PARTIAL A | `summary.tokens.cacheCreationTokens`，输入中的创建量。Codex 写缓存语义需按版本再核实 | T1、T4–T6 |
| Reasoning Tokens | PARTIAL A | `summary.tokens.reasoningTokens`，输出子项。Claude 固定 null，混合来源常失去汇总拆分 | T1、T3、P1 |
| 年度活跃天数 | SUPPORTED A | `activity.activeDays` = 唯一活动日期数。零 Token 和总量未知的已证实活动均计入 | T1、T3、P2 |
| 最长连续活跃天数 | SUPPORTED A | `activity.longestStreak`，按日历日期相邻的最长段，缺行断开，窗口外不延伸 | T1、T3、P2 |
| 年度会话次数 | SUPPORTED A | `summary.sessions`，从每个 Agent 留存记录的本地会话键去重再相加。计有入窗证据的会话，含仅会话证据，不按会话开始年份或文件数统计 | T3、T4 |
| 模型请求次数 | PARTIAL A | `summary.modelRequests`，响应计 1，轮次按可核实调用数。任一纳入项未知则合计 null。遗漏的记录不会自动令存量请求数变 null | T3、T5、P6 |
| 活动次数 | SUPPORTED A | `summary.activityEvents`，每条保留的 response 或 turn 计 1。会话回退、模型拆分不增加次数。跨来源粒度有差别 | T3、T5 |
| 使用 Agent 数量 | SUPPORTED A | `summary.agentCount` = `agents.length`，含只有会话的 ID。CLI、IDE 可计两个，按产品合并属于 B | T2、T7 |
| 使用模型数量 | SUPPORTED A | `summary.modelCount` = `models[].modelId` 跨 Agent 去重数，排除 unknown。可为 0，即使有用量 | T2、T3 |
| 最常用 Agent | DERIVABLE B | 可按 `agents[].tokens.totalTokens` 选“已核实用量最高的 Agent”。若按调用频率，须有完整 `modelRequests`。按活动次数排名缺字段 | T3、P4 |
| 最常用模型 | DERIVABLE B | 按 `modelId` 合并各 Agent 同名行，再按已知总量或完整请求数排序。仅限可识别模型 | T2、T3、P1 |

“最常用”尚无唯一口径。建议按实际指标命名，避免把耗量说成频率。合计时复用完整求和与已知总量规则。并列保留并列，空集、全未知不选赢家。全零不作偏好判断。缺源、缺值或 unknown 足以改变结果时，只能报告观测范围内排名或暂缓结论。单选报告不能推断所有工具的偏好。

## 3. Agent × 字段支持矩阵

**证据分级**　实 = 03.3–03.6 曾从真实设备历史验证该路径或结果，限所述范围。合 = 有合成样本执行该路径，真实语义仍未逐项验证。未 = 仅有代码候选，未见相应验证。缺 = 当前无该能力。各列是验证证据，需求状态与 A/B/C 分类见 3.1。实机只发现目录、客户端会运行 Skill 和真实用量已核对是三种不同证据。矩阵中的活动列指**在同一份多来源 JSON 中取某个 Agent**，日/时列指该来源能否向全局桶贡献数据。

| 来源 / 模式 | 总量 | 输入 | 输出 | 缓存读 | 缓存创建 | 推理 | 会话 | 请求 | 分源活动 | 已知模型分项 | 日 / 时 | 依据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Codex 响应明细 | 实 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 缺 | 合 | 合 | T3、T4、T7 |
| Codex 旧快照 | 实 | 合 | 合 | 合 | 合 | 合 | 合 | 合，部分未知 | 缺 | 合 | 合 | T4 |
| Codex 线程回退 | 合，可空 | 缺 | 缺 | 缺 | 缺 | 缺 | 合 | 缺 | 缺 | 缺 | 缺 | T3、T4 |
| Claude Code | 合 | 合 | 合 | 合 | 合 | 缺 | 合 | 合 | 缺 | 合 | 合 | T3、T5、T7 |
| Antigravity CLI | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 缺 | 合 | 合 | T6、T7 |
| Antigravity IDE | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 缺 | 合 | 合 | T6、T7 |
| Antigravity 双端 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 合 | 缺 | 合，归属有限 | 合 | T6、T7、P5 |
| Grok ACP | 实 | 实 | 实 | 合 | 合 | 合 | 合 | 合，可空 | 缺 | 合，实机 unknown | 合 | T5、P6 |
| Grok headless | 合 | 合 | 合 | 合 | 合 | 未 | 合 | 合，缺值路径 | 缺 | 未 | 合 | T5 |
| All | 实，部分 | 合 | 合 | 合 | 合 | 合，可空 | 合 | 合，可空 | 缺 | 合 | 合 | T3、T7、P3–P6 |

矩阵按可核实的最窄证据填写。合成路径通过不代表每个拆分均有独立基准。03.5D 实机只读对照确认 Codex 响应数和总量相符，另有旧差分，未验证实机 SQLite 独立补量。Grok ACP 有真实完整输入加输出对账，样本模型未命中白名单。03.6 中 Codex、Grok 和 All 为 `partial`，All 仅纳入前两者。Claude 为 `no_data`，Antigravity CLI 为 `not_detected`、IDE 为 `no_data`。客户端或 SDK 的无数据验收不能证明有效历史格式。Windows、Linux、WSL 及跨版本完整性未获实机证明。

### 3.1 各维度的实际可读性

| 需求 | 状态 / 分类 | 写入、来源限制与验证 |
| --- | --- | --- |
| 各 Agent 总量及五项细分 | PARTIAL A | `agents[].tokens.*` 与 `coverage.agents[].tokenCoverage.*` 按 ID 关联。总量允许小计，细分仅完整时返回。T3–T7 |
| 各 Agent 会话数 | SUPPORTED A | `agents[].sessions` 为有记录的会话集合大小。Antigravity 以库文件名作为本地会话键，真实逻辑会话对应关系 UNRELIABLE。T3、T6 |
| 各 Agent 请求数 | PARTIAL A | `agents[].modelRequests` 完整求和。单个未知可使该 Agent 和全局为 null。T3–T5 |
| 单一纳入 ID 的活动数 | SUPPORTED A | 仅一个 ID 入账时即 `summary.activityEvents`，Antigravity 双选时可取产品合计。T3、T7 |
| 多 ID 中各 Agent 活动数 | MISSING C | `agents[]` 无 `activityEvents`，All 的 `daily/hourly` 无 Agent 键。丢失的信息无法通过会话或请求还原。P4 |
| 各模型总量及五项细分 | PARTIAL A | `models[].tokens.*` 对应 `(agentId,modelId)`。按保留的模型分项聚合，无逐模型覆盖状态。跨工具同名合计 DERIVABLE B。T2、T3 |
| 各模型请求数 | PARTIAL A | `models[].modelRequests`，分项不全可为 null，存在 `session_only` 时该 Agent 所有模型行请求均置 null。T3、P6 |
| 未知模型和未归属 | SUPPORTED A | `unattributed.models[]` 每 Agent 最多一行，含 Token 和请求数。日期、小时另列。unknown 不能拆成多个猜测的模型。T2、T3 |
| 跨 Agent 去重 | PARTIAL A | 只处理可识别的 Antigravity CLI / IDE 副本。独立工具复用标识仍分别保留。T1、T6、P5 |
| 单源不可用时降级 | PARTIAL A | 调度和清洗可隔离常见来源失败。最终汇总或一致性错误仍可终止整份报告。T3、T7、P6 |

### 3.2 Adapter 来源、归属与去重

- **Codex**　[读取与差分](../scripts/collector/codex.ts#L77)遍历 sessions 与 archived_sessions 的 JSONL / Zstandard。[文件筛选](../scripts/collector/files.ts#L159)仅识别指定目录层级和命名。新 `token_usage_record` 用 `response_id`，从 `usage` 或 `token_usage` 读 `total_tokens/input_tokens/output_tokens`，另有三个子项来自 `cached_input_tokens/cache_write_input_tokens/reasoning_output_tokens`，均作已包含处理。旧 `event_msg/token_count` 用累计量差分、前一年基线、最近用量和轮次证据。首条可与 last 一致时采用，只有累计量且无基线不采用。有响应 ID 和 last 的独立路径也可保留。[合并](../scripts/collector/codex.ts#L194)优先响应，排除估算、重叠、回退歧义及跨窗副本。无明确调用数的纯累计增量按 turn 记活动，不能断言一次调用。模型取记录或对应轮次上下文，再取末段过白名单。已知计量一致的副本没有全面校验日期、模型及所属会话，首个有效时间可能决定归属。
- **Codex SQLite**　[补充路径](../scripts/collector/codex.ts#L281)只看最高编号状态库。已关联线程即跳过，已读文件路径、父子或 fork 重叠风险另隔离。仅窗口内独立线程使用 `threads.tokens_used`，不按差额补齐。数值已知的 `session_total` 只计会话和总量，模型为 unknown，日期与小时未归属。数值为空的 `session_only` 仅增加会话，连未归属 Token 行也不创建。库中创建与更新时间不能定出实际消费时刻。
- **Claude Code**　[claude.ts L19–106](../scripts/collector/claude.ts#L19)读取 projects 主会话和 subagents。按 `requestId/message.id` 折叠，要求 `sessionId` 与终态证据，冲突或未完成隔离，不使用 stats-cache。时间取终态 `timestamp`，模型取 `message.model`。`message.usage.input_tokens` 加 `cache_read_input_tokens` 和 `cache_creation_input_tokens` 各一次，再计 `output_tokens`。可保留独立总量，推理固定 null。缺缓存且无总量仍可留下有效响应活动。
- **Antigravity**　[antigravity.ts L67–175](../scripts/collector/antigravity.ts#L67)独立读取两端 conversations 的 SQLite `gen_metadata.idx/data`。合成布局中 usage 字段 2 为基础输入，5 为读取，4 为创建，3 为完整输出，以 9 推理和 10 可见部分复核，11 为响应键，模型取 chat 字段 19。时间优先生成时间，再用类型 15 的 steps 按响应或索引关联。未知布局或不透明文件降级。没有实机版本保证，缺独立缓存可使总量未知。端内同响应需同时间与量，模型冲突降 unknown。跨端 [clean L32–51](../scripts/collector/clean.ts#L32) 仅比较响应键与六个计量值，相同保留 IDE，计量冲突两端隔离，时间或模型冲突风险见 P5。
- **Grok Build CLI**　[grok.ts L10–40](../scripts/collector/grok.ts#L10) 和[事件处理](../scripts/collector/grok.ts#L63)读取 ACP `turn_completed.usage` 或 `_meta.usage` 与留存 headless 结果。ACP 的 `inputTokens` 已含 `cachedReadTokens/cacheCreationTokens`，headless 的 `input_tokens` 加分列的缓存读、建。`outputTokens` 含推理，兼容相应蛇形字段。上下文占用与 `num_turns` 不参与计量。每轮记一次活动，调用取 `modelCalls/model_calls` 或完整分项之和，分项代码只读 `modelCalls`。按 prompt 或事件等稳定键折叠 fork，排除可能已被父轮吸收的子会话和同会话 ACP 重叠的 headless。带不完整标记的用量可保留并降级。headless 还接受无 type 或 error 等带用量结果，是否代表成功完成未验证。
- **Grok 模型归属**　有 `modelUsage` 时比对六个 Token 数值和可完整求和的调用数。拆分失败则整轮 unknown，多模型仅分摊已核实分项，不另增活动。没有拆分时直接用 `update.model`，即使多次调用也可能整体归一个模型。其跨模型真实性 UNRELIABLE，见 P6。所有来源最终经 [publicModelId](../shared/wrapped/schema.ts#L46) 限定 37 个已知 ID。
- **All**　[dispatch L8–39](../scripts/collector/dispatch.ts#L8) 在实例化前限制选择。All 为 auto，选择集为空，尝试上述五个 ID，不包含仅预留的 Cursor、Gemini CLI、OpenCode。Antigravity 是两个 ID 的 selected。发现、尝试、纳入集合不同，只有 success / partial 入账。[本地唯一性检查](../shared/wrapped/local.ts#L40)按批次核对原始来源与响应、请求、事件键，拒绝同会话明细与回退并存。跨工具同名模型、相同数值或同名 ID 均不足以认定重复。禁止把多次单选报告相加替代同窗 All。

## 4. Daily 与 Hourly 专项

### 4.1 Daily

[时间归属](../shared/wrapped/time.ts#L63)与[日时分组](../scripts/collector/aggregate.ts#L58)使用同一窗口。按活动证据生成稀疏行，不按年度预置 365 或 366 条。

| 需求 | 状态 / 分类 | 可用口径与边界 | 依据 |
| --- | --- | --- | --- |
| 本地自然日 | SUPPORTED A | `daily[].date` 为所选时区的 YYYY-MM-DD。按日期标签处理，不在查看设备上重新换时区 | T1、T4 |
| 每日 Token 总量 | SUPPORTED A | `daily[].tokens.totalTokens` 是该日已知小计，可为 0 或 null。同日已知与未知混合时仍显示已知小计 | T3、P3 |
| 每日活动次数 | SUPPORTED A | `daily[].activityEvents` 是正整数，同日跨来源合并。无活动的会话总量不入日表 | T2、T3 |
| 每日数据覆盖状态 | MISSING C | 无逐日完整度、应有记录数或无活动证明。只能由日期、是否有行、数值及全局覆盖区分部分状态 | T2、P1、P3 |
| 活跃天数、最长连续、单日峰值 | SUPPORTED A | [deriveActivity](../shared/wrapped/accounting.ts#L90) 已算出三项。峰值仅比较非 null 的日总量，平局取最早日，返回 `peakDayTokens/peakDate`。无可比值时两者 null | T1、T3、P2 |
| 年度活跃热力图 | DERIVABLE B | 日期映射到当地年历，可按活动次数或已知 Token 分别着色。全年无遗漏的零值底图 UNRELIABLE | T1、T2、P2、P3 |

建议保留以下状态。未来日期在窗口外。进行中的当日标截至采集时。窗口内无行表示未见可归属活动。有行且总量 null 表示活动已知、Token 未知。有行且为 0 表示观测零，仍计活跃。正数表示已观测用量。后两者如有缺口，均不能断言该日完整。窗口内缺行会截断**已观测**连续天数，不证明用户当天停用。

### 4.2 Hourly

| 需求 | 状态 / 分类 | 字段与计算 | 依据 |
| --- | --- | --- | --- |
| 00–23 点 Token 分布 | SUPPORTED A | `hourly[].hour` 与 `tokens.totalTokens`，跨日期累计，每行也有五项可空拆分 | T2、T3、P2 |
| 00–23 点活动分布 | SUPPORTED A | 同一行的 `activityEvents`，按事件计数，不能充当 Token | T1、T3、P2 |
| 活动峰值小时 | SUPPORTED A | `activity.mostActiveHour` 按次数最大，并列取较小钟点，无行 null | T1、P2 |
| Token 峰值小时 | DERIVABLE B | 单独比较已知小时总量。建议保留并列，无值或总量全零不推断高峰 | P2 |
| 主要活跃时段 | DERIVABLE B | 按选定的整点区间合并活动次数。若另算消耗时段则合并 Token。跨午夜用两段并集，每小时只算一次 | T3、P2 |
| 深夜使用比例 | DERIVABLE B | 深夜钟点集合的已知用量 / 全部已知小时用量。次数版单独按次数求比 | P1、P2 |
| 清晨使用比例 | DERIVABLE B | 清晨钟点集合与同单位、同覆盖的分母，区间边界待产品定义 | P1、P2 |

设 `H` 为报告选定的整点集合。Token 占比取 `Σ已知小时Token(H) / Σ已知小时Token(全部)`，活动占比取 `Σ小时活动(H) / Σ小时活动(全部)`。分母为 0 或未知时不计算。区间完全无数值证据时不把未知报为 0%。有未知或未归属时须披露可归属范围，无法支撑比较则停用结论。可另列小时已归属量占已核实总量之比，不能把未归属按小时均摊。P1 中 240 / 370 是小时归属比例，两个小时各占已归属用量的 50%。

无行钟点没有观测证据，轴可列满 24 个标签，不生成零值记录。小时表只含全年当地钟点，无法恢复逐日小时、按月或周末的小时分布、每晚使用天数、分钟级时段或真实在线时长。这些交叉维度若成为要求均为 MISSING C。

## 5. Weekday 与 Monthly 专项

两者按 `daily[].date` 的当地公历标签分组。保留已知小计、有效样本数、活动天数和未知情况，不跨分区补差。V1 没有现成星期或月份数组，以下为派生可行性与建议口径，未实现统计功能。

### 5.1 Weekday

| 需求 | 状态 / 分类 | 统计口径 | 依据 |
| --- | --- | --- | --- |
| 周一至周日累计 Token | DERIVABLE B | 日期标签转公历星期，周一至周日分组，汇总各组非 null 日总量。无值组留空 | T1、P1、P2 |
| 各星期几的自然日日均 | UNRELIABLE C | 可算已过去几次该星期，无法证明缺行都是零或所有已列日完整。要作完整日均需逐日覆盖证据 | T2、P2、P3 |
| 各星期几的已观测活跃日日均 | DERIVABLE B | 仅纳入已结束且有行、总量已知的日期，分母为同组这些日期数。含实测零，不含 null。须标样本数及覆盖限制 | P2、P3 |
| 平均消耗最高的星期几 | PARTIAL B | 仅在同口径、可比样本间比较上述均值。缺组或覆盖不均时不外推完整七天的冠军。自然日日均冠军 UNRELIABLE | P2、P3 |
| 工作日和周末使用比例 | DERIVABLE B | 建议周一至五、周六日各自已知 Token / 同一日期集合的已知 Token。次数版改用活动数。未考虑节假日调休 | P1、P2 |

**分母与窗口**　累计量可含截止当日，标注截至时刻。均值比较建议只用从当地年初到 `endAt` 之间完整结束的自然日，按当地日期边界判断，不能用经过毫秒数除以 24 小时。若将来能证明连续覆盖，某星期的自然日日均分母是该窗口内实际出现的该星期次数，含经证明无活动的日期。若只能证明部分天完整，应同时限定分子、分母并命名为“已覆盖日均”。不能固定除以 52、以整年天数或以全部活跃天数作每组分母。分母为零无结果。

P2 中两个有观测的星期日分别是 95、0，按观测活跃日算为 47.5。其余星期日无行，不能据此断言自然日日均。若仅计有正用量的日期会错算为 95。日期标签可用公历算法或 UTC 日期索引取星期，避免把字符串解析为 UTC 午夜再用设备本地星期。

### 5.2 Monthly

| 需求 | 状态 / 分类 | 统计口径与边界 | 依据 |
| --- | --- | --- | --- |
| 1–12 月 Token 总量 | DERIVABLE B | 按 `date` 的 YYYY-MM 分组，汇总已知日总量。无有效 Token 的月份无数值 | P1、P2、P3 |
| 每月活跃天数 | DERIVABLE B | 每月唯一日行数，包含零和未知用量的活动日。无行时仅能说未见活动 | T3、P2 |
| 峰值月份 | DERIVABLE B | 在已知月小计中取最大并保留并列。含当月只能称截至当前的已观测峰值 | P2 |
| 月度用量集中程度 | DERIVABLE B | 可比较各月已知小计占同窗已归日小计的份额，例如峰月份额。分母须为正，展示范围与缺口 | P1、P2 |
| 全年使用稳定性 | UNRELIABLE C | 完整且可比的月序列缺覆盖证明，当前年亦可能未结束。仅观测月份的波动可派生，不能据此断言全年稳定 | P2、P3 |

不把当月与完整月直接比较稳定性。需要比较时限定同一组已结束且覆盖可比的月份，月长差异可用已覆盖日均解释。未开始的月排除，进行中月份单列，历史空月留未知。任何月度序列都不吸收 `unattributed.date`。P2 的一月 5、二月 95 对应活跃日 1、2，二月占已归属量 95%，三月进行中且无纳入记录。这里无需新增月度字段。

## 6. 年度等级、称号与徽章

以下判断仅涉及输入证据。暂不设等级阈值、深夜或清晨边界、稳定性公式、命中优先级或徽章匹配算法。

| 需求 | 状态 / 分类 | 可用输入与限制 | 依据 |
| --- | --- | --- | --- |
| Token 消耗等级 | DERIVABLE B | `summary.tokens.totalTokens` 及覆盖。仅可按已核实量评价，null 不定级，部分数据不能断言最终等级 | T1、P1 |
| 深夜建筑师 | PARTIAL B | 深夜已归属小时 Token 或活动份额可算。按多少个夜晚持续使用无法验证 | P1、P2 |
| 黎明创造者 | PARTIAL B | 清晨同单位份额可算。无小时证据或缺口足以改变判断时暂缓 | P1、P2 |
| 周末独立开发者 | PARTIAL B | 可取周末 Token 或活动份额。记录不证明个人职业、协作方式或工作安排 | P2 |
| 持续进化者 | DERIVABLE B | `activeDays/longestStreak` 和跨月活跃日可衡量持续性。若要求逐月增长，须另验覆盖 | T1、P2 |
| 爆发型创造者 | DERIVABLE B | 已归属日峰值、月峰值及同窗集中程度可用，单个可见月不足以证明全年爆发 | T3、P2 |
| 稳定输出者 | UNRELIABLE C | 全年缺日、缺月与真实停用无法分开。若特指输出 Token，还需 `daily[].tokens.outputTokens` 覆盖一致 | T3、P3 |
| 多模型探索者 | DERIVABLE B | `summary.modelCount` 为已识别模型数，unknown 不增加种类。模型缺失时只能证明已见范围 | T2、T3 |
| 多 Agent 玩家 | DERIVABLE B | 从 `includedAgentIds` 或 `agents[]` 取已使用 ID，按产品口径可合并双端。若要求实际消耗，应核实各行用量 | T2、T7、P5 |

没有可用观测时不授予或否定基于偏好的称号。仅有正向证据能支持的描述，可限定为当前设备已核实范围。

## 7. 准确性、覆盖与对账

### 7.1 时间和保留范围

| 审计项 | 状态 | 实现与限制 |
| --- | --- | --- |
| 本地时区与年度窗口 | SUPPORTED | [windowFor](../scripts/collector/local.ts#L22) 默认设备时区，也可传指定时区。[reportWindow](../shared/wrapped/time.ts#L47) 用 Intl 校验，按当地年初第一瞬间确定 UTC 边界，支持非整小时偏移。年份 2000–2099，采集时刻不晚于年初则拒绝空窗口。T1 |
| 当前截止和未来日期 | SUPPORTED | [dispatch](../scripts/collector/dispatch.ts#L23) 扫描前固定全源共用的 `collectedAt`。窗口为 `[startAt, min(次年当地年初, collectedAt))`，末日用 `endAt - 1ms` 取当地日期。生成时间不延长窗口。未来日、月不进统计。T1、T2、P2 |
| 日期与小时一致性、夏令时 | SUPPORTED | [calendar 与 localTime](../shared/wrapped/time.ts#L20) 同一格式器一次取日和小时。春跳无对应事件，秋回重复钟点合并，连续天数按日期标签比较。差旅也统一使用报告时区。T1、P2 |
| 时间精度不足 | PARTIAL | event 入日和小时，day 仅入日，session 需起止均在窗内且不生成活动。未知时间不入账。当前五个 Adapter 主要产 event，另有 Codex session。day 是协议能力，未见当前 Adapter 产出，截止日仅日期的窗内证明要由来源提供。T1、T2 |
| 历史完整性 | UNRELIABLE | 删除、留存清理、未同步、未识别布局及设备外历史无法补回。[文件读取](../scripts/collector/files.ts#L57)有变化检测和只读库事务，所有来源并非同一个原子快照。首末记录间不能推定连续覆盖。T4–T7 |

本轮仅用时钟调用 `windowFor`，显式指定 2026 年和 Asia/Shanghai。核验瞬间为 `2026-12-23T11:18:27.586Z`，窗口起点为 `2025-12-31T16:00:00.000Z`，终点等于核验瞬间，12 月 23 日是进行中的当地日期。此例没有读取历史。实际消费每份 JSON 时使用该份 `metadata.endAt`，不能沿用审计时刻、03.5D 的固定截止或浏览器当前时间。

### 7.2 零、未知与降级

- **SUPPORTED**　[数值校验](../shared/wrapped/accounting.ts#L7)接受非负安全整数或 null。0 是测得的零，null 是未知。空报告的六项 Token、会话与请求均 null，Agent、已知模型、活动和活跃日计数可以为 0。无数据状态不能描述为全年零消耗。T1、T2、P1。
- **SUPPORTED**　完整输入 + 完整输出 = 总量。缓存读 + 创建 ≤ 完整输入，推理 ≤ 完整输出。父项不全时只校验已知下界，禁止相减补项。已包含项不再加，独立缓存只加一次。代码能校验算术，不能独立证明上游版本的包含关系。T1、T4–T6。
- **PARTIAL**　`aggregateTokens` 仅允许总量取已知子集。已知和未知总量混合时五项细分均置 null。其他情况下各项分别要求完整求和。[tokenAvailability](../scripts/collector/local.ts#L56) 和 [usage](../scripts/collector/aggregate.ts#L11) 还会在有遗漏时隐藏 Agent 和年度的不完整细分。模型、日、小时按自身分组计算，可能仍有数值，不能借它们恢复年度细分。T3、P3。
- **PARTIAL**　[overallStatus](../shared/wrapped/coverage.ts#L14) 只要有 partial 就整体 partial。有 success 时合并 error / unsupported 降 partial，仅伴随 no_data / not_detected 仍可 success。无人入账时依次优先 error、unsupported、no_data、not_detected。字段覆盖只针对已纳入项。success 允许某项 none、跨来源某项 partial、未知模型或未知调用数。必须同时看选择、各来源状态、各字段覆盖和警告。P1、P6。
- **PARTIAL**　[skip 和 warnings](../scripts/collector/local.ts#L99) 统计可见异常，`omittedRecords=null` 表示遗漏规模未知，0 也不证明历史无损。部分解析、冲突、子会话检查早于年度过滤，次数不能当作该年丢失的唯一调用数。正确折叠的副本不再计量，重复条数不进 V1。警告按代码合并，无逐日、逐模型或逐 Agent 的警告明细。
- **PARTIAL**　单选不自动扩大范围。All 保留失败项的 coverage，通常继续其他来源。清洗还可隔离批次内非唯一记录或溢出。跨批次合计超出安全整数、最终对账失败时无可用报告，CLI 非零退出。不能把失败转换为 no_data。T3、T7、P6。

### 7.3 独立分区核对

**SUPPORTED**　[checkPartition、checkRequests 和 checkDistributions](../shared/wrapped/consistency.ts#L64) 逐分区校验。以下等式对有观测的已核实总量成立，缺项按空值与覆盖规则处理。未归属对象为 null 代表该桶不存在，不把对象中未知的量改成零。

| 分区 | 应满足的关系 | 依据 |
| --- | --- | --- |
| Agent | 年度总量 = 各 Agent 总量之和。会话、请求按完整求和。核对纳入集合与数目 | T2、T3 |
| 模型 | 每 Agent 总量 = 其已知模型之和 + 其 unknown。分项请求齐全时相等，部分未知且父级已知时父级至少覆盖已知调用 | T2、T5、P6 |
| 日期 | 年度总量 = 日小计之和 + `unattributed.date.tokens.totalTokens`，活动数同样核对 | T2、T3、P1 |
| 小时 | 年度总量 = 小时小计之和 + `unattributed.hour.tokens.totalTokens`，活动数独立核对 | T2、T3、P1 |
| 派生与覆盖 | 复算 activity、唯一键、已知模型去重、警告、边界与日期未归属包含于小时未归属等约束 | T1、T2 |

**限制**　完整细分按分区核对，partial 细分要求父项为 null，none 要求子项也无值。不能据此证明每个局部小计完整或事件原始归属正确。日期、小时和模型的未归属可能是同一笔，三者绝不能相加。未归属桶只保留已入账而缺维度的部分，不能反映所有被排除记录，更不能反推未知总量。通过结构与一致性校验也无法恢复原始去重键或验证所有跨维度交叉关系。

## 8. 缺失字段与必要调整方案

| 缺口 | 状态 / 分类 | 最小调整建议与边界 |
| --- | --- | --- |
| 多来源逐 Agent 活动 | MISSING C | 若确需，复用清洗后的 response / turn 计数，在新版 `agents[]` 提供活动数并校验合计为 summary。无需读取更多日志。旧报告保持未知，见 P4 |
| 每日覆盖、可证明的零活动日 | MISSING C | 单独保留来源可证的覆盖区间、已知缺口和证据不足状态，区分时间已过与记录完整。必要时在新版按日期或区间表达，不向现有日表插零活动行。没有来源证明就保留未知 |
| 日期、小时、模型局部 Token 完整度 | MISSING C | 若需精确标注，聚合前保留分组总量缺失、部分已知的证据。不可定位的漏数留在整体提示。仅加状态字段不能补回已删除历史。P3 |
| 请求、会话与模型完整性 | PARTIAL A | 现有 nullable 数值可展示观测结果。若要求知道缺失规模或来源可信度，需补采证据。先核实 Grok 拆分、模型词表、Claude 终态和 Antigravity 版本，避免按模型名猜测 |
| 按 Agent 切换日时图、日期与小时交叉 | MISSING C | 仅当设计要求在同一份 All 内切换或判断多晚习惯时，评估最小交叉汇总。当前独立日、小时、Agent 三张表不可逆。不需要为现有四种全局分布采集事件明细 |
| Token 峰时、时段份额、星期、月份、排名、洞察及称号 | DERIVABLE B | 在报告侧从可用字段计算，沿用各专项的限制。缺覆盖时跳过不可靠结论。无需把展示结果写回 V1 |

## 9. V1 兼容性

- **可直接兼容**　只读 V1 派生指标、按产品合并双端、空值与未归属提示均不改变协议。可在保持原有计量定义的前提下加强 Adapter 冲突识别和测试，追踪 Collector / Adapter 版本。
- **不能直接新增字段**　[Schema L461–475](../shared/wrapped/report-v1.schema.json#L461) 要求全部顶层字段，嵌套对象同样关闭额外属性，`schemaVersion` 固定。旧读者会拒绝新增字段，即使新定义把它声明为可选。日时行活动数必须为正。模型词表、Agent 枚举、上限和警告代码也受契约约束。T2、P1。
- **如需扩展**　先确定必要的 C 类需求，再单独版本化定义、导出、校验和样例，保留 V1 精确读取路径。按版本选择校验器，在报告侧统一消费。不得改旧报告版本号、推算缺失数据或把 null 迁移成 0。独立 JSON Schema 只校形状，还要经过语义校验。
- **范围外**　AI 年末寄语、用户头像、昵称、登录身份、提交凭证、分享信息及展示配置均不进入 Collector 核心协议。无需传输本地标识、原始事件、会话文本或私有模型别名。

## 10. 验证记录与后续任务

### 10.1 现有测试

本轮 Node 24.19.0。本地执行 `pnpm test:wrapped` 通过 30/30，`pnpm test:collector` 通过 37/37，共 67 项，无跳过。未重建或改写分发产物。以下证据不包括新业务实现。

| 编号 | 文件 | 已验证内容 |
| --- | --- | --- |
| T1 | [wrapped-accounting.test.ts](../scripts/wrapped-accounting.test.ts) | 包含关系、未知数值、溢出、身份冲突、时区切换、会话窗口、DST 与并列 |
| T2 | [wrapped-report.test.ts](../scripts/wrapped-report.test.ts) | Ajv 与 Zod、导出一致性、严格字段、选择、零与未知、跨维度篡改、边界和隐私 |
| T3 | [aggregate.test.ts](../scripts/collector/aggregate.test.ts)、[report.test.ts](../scripts/collector/report.test.ts) | 440 总量中 80 同时缺三维归属，多模型 30 Token 对应 2 请求、1 活动，215 示例复现、部分回退和批次溢出 |
| T4 | [codex.test.ts](../scripts/collector/codex.test.ts) | 归档压缩、跨年差分、重置、混合事件、fork、SQLite、截止、锁和 WAL |
| T5 | [claude.test.ts](../scripts/collector/claude.test.ts)、[grok.test.ts](../scripts/collector/grok.test.ts) | 流式终态、主子代理、缓存缺失、ACP / headless、模型拆分及副本 |
| T6 | [antigravity.test.ts](../scripts/collector/antigravity.test.ts)、[clean.test.ts](../scripts/collector/clean.test.ts) | SQLite 与 Protobuf、两种时间来源、冲突、未知布局、双端去重和独立工具同 ID |
| T7 | [dispatch.test.ts](../scripts/collector/dispatch.test.ts)、[bundle.test.ts](../scripts/collector/bundle.test.ts)、[skill.test.ts](../scripts/collector/skill.test.ts)、[end-to-end.test.ts](../scripts/collector/end-to-end.test.ts) | 先选后读、失败隔离、摘要同步、篡改拒绝、五种选择经内嵌脚本验证。合成 All 为 199，双端副本仅计一次 |

### 10.2 补充只读核验

以下为独立于 67 项既有测试的内存核验，未写入测试代码或样本。P2–P5 使用时间、聚合或校验函数及合成标准化记录。P6 以内存文件读取替身提供合成行，经过实际 Adapter 与 `collectReport`。均不代表实机发生过这些异常。

| 编号 | 复核输入 | 观察与意义 |
| --- | --- | --- |
| P1 | [collector](../scripts/fixtures/wrapped/synthetic-collector.valid.json)、[multi-agent](../scripts/fixtures/wrapped/synthetic-multi-agent.valid.json)、[zero](../scripts/fixtures/wrapped/synthetic-zero.valid.json)、[empty](../scripts/fixtures/wrapped/synthetic-empty.valid.json) | 四份均通过 validateReport。215 = 190 + 25，整体 success 但推理 partial 且值 null。370 = 200 + 120 + 50 = 已知模型 290 + 未知 80 = 周四 240 + 周五 50 + 未归日 80 = 两小时各 120 + 未归时 130。该样例含预留 OpenCode，不能证明已有 Adapter。零样例有 1 次活动，空样例无活动且总量 null。在 215 样例副本分别加 Agent 活动、日状态、monthly 或改版本至 1.0.1，四次均被拒绝 |
| P2 | UTC 截止 2026-03-02 08 时。1 月 31 日 01 时、2 月 1 日 01 与 17 时、2 月 8 日 23 时分别为 5、5、90、0，截止点另放 99 | 截止点排除。01 时 10 Token / 2 活动，17 时 90 / 1，23 时 0 / 1。活动峰时 01，Token 峰时 17，3 个活跃日、最长 2 天、单日峰值 95。另验纽约 3 月 8 日 06:59:59.999Z 到 07:00Z 从当地 01 跳到 03，11 月 1 日 05:30Z 和 06:30Z 都在当地 01。2024 年 2 月 28、29 与 3 月 1、3 日用量 0、null、30、60，得 4 活跃日、最长 3 天 |
| P3 | 同小时 Codex 有 10 Token，Claude 有一次总量未知但输出已知的响应 | 日行总量 10、活动 2，日期和小时未归属均 null，全局总量覆盖 partial。非空日行加无未归属仍不能证明完整 |
| P4 | 同一时刻 Codex 旧 turn 和 Grok turn 各一会话、各 20 Token、请求未知。第一组分别 1 与 2 次活动，第二组互换，双活动拆为 10 + 10 | 两份结果均过校验且完整对象深度相等。总活动 3，无法辨认哪个 Agent 有两次活动 |
| P5 | CLI 与 IDE 同响应键、六项计量相同，分别归于不同日期和不同已知模型 | [跨端清洗](../scripts/collector/clean.ts#L41)只保留 IDE 的日期与模型，整体 success 且无警告。总量未重复，日期和模型证据冲突未显式报告 |
| P6 | All 中 Codex 有独立有效响应。Grok 一轮总量 20、请求 1，两个模型各 10，分项调用为 2 和 null | [partitions](../scripts/collector/grok.ts#L29) 的完整求和为 null，跳过请求相等检查，后续 [checkRequests](../shared/wrapped/consistency.ts#L79) 发现已知下界 2 超过 1，collectReport 抛出 `INVALID_REPORT_REQUEST_MISMATCH`，整份 All 无输出。对照分项 1 和 1 时能识别冲突并整轮归 unknown。另验无拆分且轮次请求 2 时，两次都归入 update.model |

### 10.3 后续任务建议，按影响排序

1. **先修正和验证来源冲突。** 为 P6 补部分调用数超过父级的回归用例，核实可选分项失败时能否保留可信轮次、隔离错误拆分并保留其他 Agent。覆盖分项字段变体和无拆分多调用。为 P5 及其他同键等量异时、异模型、异会话副本补顺序互换用例，冲突信息不得静默变为确定归属。
2. **确认报告口径。** 确定 Agent 按产品还是 ID、最常用按请求还是用量、时段边界、日均名称和分母、缺口披露与跳过条件。先验证 P1–P4、跨年、闰日、未结束月份、全零和全未知，再决定可展示的派生指标。
3. **补实机证据。** 优先复核 Claude 真实终态与缓存、Antigravity 两端布局及会话键、Grok headless 与多模型调用、Codex 写缓存与线程独立补量。按来源版本和系统做同窗脱敏对账，不以 SDK 执行成功代替真实计量核对。
4. **按必要性决定协议升级。** 只在逐 Agent 活动或可证明的覆盖需求确立后评估新契约。缺乏来源证明的历史完整性继续标未知。保持 V1 不变即可开展其余已观测指标的派生验证。

本阶段交付仅限本审计报告。未改动 Collector、Adapter、Skill、Schema、首页 Prompt 或其他业务代码，未实现页面、服务、上传、分享或部署。
