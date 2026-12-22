# CodeToken Wrapped V1 · Agent 字段映射与 Adapter 约定

本规范依据用户提供的《CodeToken Wrapped — Stage 03.1：Agent 本地数据源调研》（2026-12-22）。下表记录最初的换算约定。当前各来源的支持范围、合成测试与实机证据见[开发与验收记录](collector-development.md)。统一字段、窗口、警告和对账方法见 [Token Accounting Standard](token-accounting-standard.md)。

## 身份、发现和数据来源

| Agent ID | 展示名 | V1 的 `coverage.agents[].sources[].type` | 03.1 依据或待办 |
| --- | --- | --- | --- |
| `codex` | Codex | `codex_usage_record`、`codex_token_count`、`codex_threads` | 响应明细、旧累计快照和线程总量三条互斥计量路径 |
| `claude-code` | Claude | `claude_messages` | assistant 消息的最终 usage，含子代理去重 |
| `antigravity-cli` | Antigravity CLI | `antigravity_cli_sqlite` | 待逐版本核验的 SQLite + Protobuf |
| `antigravity-ide` | Antigravity IDE | `antigravity_ide_local` | 独立核实离线记录及其与 CLI 导入历史的关系 |
| `grok-cli` | Grok | `grok_acp`、`grok_headless` | xAI 官方 Grok Build CLI，ACP 和 headless 分开核算 |
| `cursor` | Cursor | `cursor_local` | 仅预留标识 |
| `gemini-cli` | Gemini CLI | `gemini_cli_local` | 仅预留标识 |
| `opencode` | OpenCode | `opencode_local` | 仅预留标识，合成样例用来验证 All 范围 |

首页保留 Codex、Claude、Antigravity、Grok、All 五种选择。Antigravity 展示可合并，存储保留两个 Agent ID。指定模式先限制可调用的 Adapter，不能先读取其他来源再过滤报告。All 只发现已适配、获准读取的本机来源。注册表、可用 Adapter 和实际发现集合互相独立。禁止扫描项目目录、其他账号或网络盘。每个 Adapter 只读必要的本地用量元数据。

模型来自真实响应、已核实的轮次上下文或可靠分项。禁止根据模型名推断 Agent，禁止用当前默认模型覆盖历史。只向报告传递 `publicModelId` 返回的受控标识。无法安全识别时使用 `unknown`，在 `unattributed.models` 按 Agent 归集。同一模型经由不同工具调用要分行保存。

## 换算约定

[normalizeTokenMetrics](../shared/wrapped/accounting.ts) 只接受已经提取并验证语义的数字。它不解析日志。输入 `TokenParts` 的六个字段均为非负安全整数或 null。

| 中间字段 | 来源含义 |
| --- | --- |
| `reportedTotal` | 可独立验证的实际用量总数。上下文占用、限额、价格和字符估算不能填入 |
| `reportedInput`、`reportedOutput` | 来源报告的输入和输出，尚未做包含关系的换算 |
| `cachedRead`、`cacheCreation`、`reasoning` | 三个已核实的子项。取不到填 null |

`TokenSemantics` 分别声明缓存读取、缓存创建相对输入，以及推理相对输出的包含关系。`included` 表示已经计入，不追加任何量，即使无法读出子项也可以保留完整父项。`separate` 表示要把独立子项加回一次，缺少数值则父项未知。`unknown` 表示无法确认是否已包含，父项降为 null。总数优先保留经核验的来源值，否则只在两个父项都已知时求和。任何可验证的矛盾都必须隔离，不能把某个字段改成差额。以下数字均为合成算例。

### Codex

| 03.1 发现 | 映射与边界 |
| --- | --- |
| 新 `token_usage_record` | 响应级真实 usage 优先。`response_id` 为本地去重标识，`turn_id` 辅助归属，按事件时刻和响应实际模型统计。共享轮次的多次模型调用分别计数 |
| 旧 `event_msg / token_count` | 核对 `info.total_token_usage` 的累计增量、`info.last_token_usage` 和真实调用边界。重复限额/估算快照不计。初始基线未知、重置、跳变、回退或新旧重叠无法判定时隔离，不能逐行累加 |
| 线程表 `threads.tokens_used` | 只为完全缺少可靠明细、能证明整段在窗口内且与其他记录不重叠的会话保留总量。输入、输出、子项、请求和具体小时未知。只有部分明细时不得追加整条线程或用差额补齐 |

`input_tokens` 已包括 `cached_input_tokens`。仅当版本证明 `cache_write_input_tokens` 语义与覆盖关系后才映射为缓存创建。已验证 `output_tokens` 包括 `reasoning_output_tokens` 的版本无需追加推理。以 `total_tokens` 复核。例如 100 输入含 60 缓存，20 输出含 5 推理，总量为 120。

同一响应在活跃、归档、恢复、fork、父子线程和混合日志中只保留一次。旧模型信息只接受能可靠对应的 `turn_context`。目录日期和历史 Prompt 均不可当作用量依据。

### Claude Code

| 原始 assistant 字段 | 映射 |
| --- | --- |
| `message.usage.input_tokens` | 未命中、未用于创建缓存的输入 |
| `cache_read_input_tokens`、`cache_creation_input_tokens` | 两个独立输入子项，均为 separate |
| `output_tokens` | 经确认的完整输出，不对缺失的推理拆分填零 |
| `timestamp`、`message.model` | 实际使用时刻与模型 |

完整输入等于上述三项输入之和，总量再加输出。例如 10 + 60 + 30 得到 100 个输入，输出 20，总量 120。缺少任一独立输入且未核实缺省语义时，完整输入为 null。

利用 `requestId`、`message.id` 和 `sessionId` 在本地折叠流式快照，选择有可靠结束证据的最终用量。不能仅按最大值、首行或文件末行选择。主会话和子代理共享的调用只计一次。留存清理造成的缺口如实说明。核验日期、模型覆盖和与明细重叠前，`stats-cache.json` 不进入精确统计。

### Grok Build CLI

| 来源 | 输入与输出 | 计数边界 |
| --- | --- | --- |
| ACP `turn_completed.usage` | `inputTokens` 是完整输入，`cachedReadTokens`、`cacheCreationTokens` 是子项。用 `outputTokens` 和 `totalTokens` 验证输出、`reasoningTokens` 的包含关系 | 一个完成轮次是一条活动。用核实的 `modelCalls` 统计模型请求，缺失为 null。只用 `modelUsage` 拆分已计量的轮次 |
| 已留存的 headless JSON | `input_tokens` 是未缓存输入。按对应版本核验读取、创建、推理字段是否分列，再用来源实际总量复核 | 不能把同一调用的 ACP 和 headless 输出累计两次。无需启动新请求取得历史 |

合成版本中两个独立缓存项为 60、30，输出 20，ACP 完整输入 100 与 headless 未缓存输入 10 对应同一个总量 120。该算例只验证已知包含关系下的算术，不预设所有 headless 版本的字段名。旧流式 `_meta.totalTokens` 和 `signals.contextTokensUsed` 可能表示上下文占用，不能充当累计消耗。

结合 `session_kind`、`parent_session_id`、`prompt_id` 和稳定事件标识核验 fork 复制及父轮对已完成子代理的包含关系。父轮已含子代理时不再加入子记录。模型拆分不全时，只归入能够证明的分项和未归属部分，无法证明拆分则整笔归 unknown。不要把分模型分项再算作新调用或新活动。

### Antigravity CLI 与 IDE

CLI 只针对**经过脱敏样本核验的版本**建立 SQLite 表结构与 Protobuf 字段映射。对 `gen_metadata.data` 提取已识别的输入、缓存、输出、推理、模型与本地 responseId，按版本核对 `steps.metadata` 或可靠生成时刻。03.1 提到 1.1.18 的时间位置变化风险，禁止硬编码所有版本共用的字段编号或把会话开始时刻套给每次生成。

- 如果该版本将未缓存输入与读取分列，按 separate 加一次。推理已经计入时使用 included，独立时使用 separate，无法判断用 unknown。独立核实的总量可以保留，不能确认的子项为 null。
- 完全不认识的格式标为 unsupported。部分可验证时标为 partial。只有会话存在证据时可保留会话数，不构造 Token 或小时分布。不能解密、修改源库、加载扩展或从凭证获取数据。
- IDE 的离线路径、表结构、计量语义独立确认。首轮范围不含启动 IDE、调用未公开的本地服务或使用运行中账号。CLI 导入 IDE、副本、fork、子代理共享响应均按原始归属去重，无法确定时隔离。

## Stage 03.3 接口约定

[local.ts](../shared/wrapped/local.ts) 定义纯接口。[采集器](../scripts/collector/local.ts) 实现统一的发现、读取、覆盖统计和警告处理。

| 接口或字段 | 约定 |
| --- | --- |
| `UsageAdapter.agentId / version` | 自身稳定 ID 与三段数字的解析版本。另在脱敏样本中维护实际 Agent 版本、原字段和结构证据 |
| `read(window: AdapterWindow)` | 返回 `AsyncIterable<NormalizedUsageRecord>`。只接收只读 `year, timeZone, startAt, endAt`，与授权、网络、用户身份无关 |
| `coverage() / warnings()` | 读取结束后分别返回该 Agent 的 `AgentCoverage` 和只读代码计数列表。跨源去重后按最终纳入范围复核覆盖 |
| `agentId, source, adapterVersion` | 记录所在工具、来源类型和解析版本，三者须与 Adapter 一致 |
| `kind` 和 `modelRequests` | `response` 为一条最终响应，调用数 1。`turn` 为实际轮次，调用数独立核实或 null。`session_total` 只有会话总量，`session_only` 只有会话证据，后二者调用数均为 null |
| `modelId, tokens, time` | 受控模型身份、标准 TokenMetrics 和 `UsageTime`。时间分别为 event.at、day.date、session.startedAt/endedAt 或 unknown。会话级记录只用 session 精度 |
| `identity` | 本地临时 `originAgentId, sessionId, requestId, responseId, eventId`。后四者允许 null。来源副本使用原始归属，不能给复制的历史重新分配身份 |

1. 在 Adapter 内解决流式修订、累计快照、父子包容与复制历史。一个请求若能生成多个独立调用，必须按真实调用粒度识别，不能用共享轮次 ID 冒充唯一请求 ID。只保留语义稳定且能标识同一计量单元的键，缺乏证据则报 `UNRESOLVED_DUPLICATE`。
2. 使用 `reportWindow` 建立统计窗口，`attributeTime` 判断归属。只有原始起止均核实且没有明细重叠的会话总量可以回退。缺失时刻不能通过当前时间、目录名或会话首日填补。
3. 聚合前对已折叠记录执行 `assertUniqueLocalUsage`。任一稳定响应、请求或事件键在同一原始 Agent 重复即拒绝。禁止会话总量与对应明细并存。明细没有可核实会话归属时，不能与同一来源的会话回退同时使用。冲突必须先在本地解决或隔离，不能用数组顺序决定取舍。
4. 每份已核实用量只进一条 Agent 分区、一个模型分区和各自的日期与小时分区。使用 `aggregateTokens`、`deriveActivity` 汇总，以 `validateReport` 收尾。禁止把本地标识传入报告。汇总校验无法从数字反推原始响应是否重复，也无法处理传输重试。未来接收端须单独实现一次性提交幂等。

## 实机验收缺口

| 待核验范围 | 所需证据 |
| --- | --- |
| Codex | 响应级事件、新旧混合、累计重置、压缩归档、恢复与 fork、父子线程、缓存写入和 SQLite 缺明细回退的同范围对账 |
| Claude | 流式最终快照、缺失 ID、主/子代理重叠、留存清理，以及聚合缓存与明细的覆盖关系 |
| Grok | 各版本 ACP 与 headless 真实字段、总量、模型调用数、部分模型拆分、取消轮次、父轮吸收和复制历史 |
| Antigravity | CLI 每版表与字段编号、时间关联、缓存和推理包含关系。独立核实 IDE 离线可读性、跨工具克隆和 responseId 稳定性 |
| 共通 | 经授权的 macOS、Linux、Windows 与 WSL 分环境脱敏样本。验证配置覆盖、只读访问、边界/符号链接、锁和 WAL、空目录、损坏数据、跨年、时区与模型切换。重复运行一致，手工或可信同范围基准可复核，输出无敏感信息 |

此阶段仅有协议和合成测试。真实样本核验、Adapter 实现和发布均未执行。
