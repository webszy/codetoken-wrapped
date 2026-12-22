# CodeToken Wrapped V1 · Token Accounting Standard

版本 `1.0.0`，Stage 03.2。范围限定为用户选定时区和年度内，**当前本地设备留存且能够核实的历史**。删除、未同步和无法解码的记录会造成缺口。

- [完整 JSON Schema（Draft 7）](../shared/wrapped/report-v1.schema.json) 和 [TypeScript 定义](../shared/wrapped/schema.ts)
- [完整多 Agent 合成 JSON](../scripts/fixtures/wrapped/synthetic-multi-agent.valid.json) 和 [字段映射、03.3 接口与待核验项](agent-field-mapping.md)
- [本地记录类型](../shared/wrapped/local.ts)、[数值规则](../shared/wrapped/accounting.ts)、[时间规则](../shared/wrapped/time.ts)、[覆盖校验](../shared/wrapped/coverage.ts) 和 [一致性校验](../shared/wrapped/consistency.ts)

## 数据边界与使用

1. 本地 Adapter 负责识别格式、验证原始字段语义、折叠流式快照和解决来源重叠，产生 `NormalizedUsageRecord`。稳定标识只在这一步和最终本地去重检查期间使用。
2. 按统计窗口筛选，分维度聚合，从白名单字段构建全新的 `WrappedReportV1`。禁止展开原始对象或直接序列化本地记录。先过结构校验，再做数值与语义校验。
3. 通过两道校验的汇总报告是后续唯一允许提交的业务对象。一次性授权信息只在未来 HTTP 请求的外层处理。禁止携带用户、项目、设备、账号、路径、仓库、源码、对话、Prompt、原始 ID、数据库、凭证或错误文本。报告也不含邀请归属、支付和动画配置。

`shared/wrapped/schema.ts` 是定义源。Zod 的严格对象同时生成 TS 类型和独立 JSON Schema。所有对象关闭额外属性，以下字段全部必填，只有标有 `null` 的值可为空。未知版本直接拒绝。旧 `public/collector/schema.json` 为 Codex v0.1，和本协议并存，禁止直接改版本号后提交。

```ts
import { validateReport } from './shared/wrapped/consistency.ts'

const result = validateReport(candidate) // candidate 是解析后的不可信 JSON 值
if (result.ok) {
  const report = result.report // WrappedReportV1 的白名单副本
} else {
  const issues = result.issues // 只含 code 和字段路径 path
}
```

`validateReportSchema(unknown)` 只校验形状、范围和格式。`checkReportConsistency(report)` 接受已通过结构校验的对象，返回问题数组，空数组表示通过。实际入口使用组合函数 `validateReport(unknown)`。独立 JSON Schema 无法证明时区存在、归属正确、算术成立或源记录唯一。校验器不做类型转换、差额修补或未知字段静默删除。

## 数值与未知值

`Count` 为 0 至 9,007,199,254,740,991 的安全整数。所有原始计数、分组计数、求和中间值及结果都受此限制。拒绝负数、小数、数值字符串、NaN 和 Infinity。以下六项均为 `Count | null`。

| TokenMetrics 字段 | 含义与约束 |
| --- | --- |
| `totalTokens` | 可核实的用量。完整输入输出都已知时必须等于两者之和。仅能验证总量时保留总量 |
| `inputTokens` | 完整输入，含未缓存、缓存读取、缓存创建 |
| `outputTokens` | 完整输出，含已确认属于该输出的推理部分 |
| `cachedReadTokens` | 输入中缓存读取的部分 |
| `cacheCreationTokens` | 输入中缓存创建的部分。与读取部分互斥，两项已知部分之和不得超过完整输入 |
| `reasoningTokens` | 输出中推理的部分，不得超过完整输出 |

缓存和推理只作细分展示。输入或输出未知时，已知子项构成下界。例如只有缓存读取 60、创建 30 和推理 5 时，已知总量必须至少为 95。未知字段不能通过总量相减推算。原始总量与经确认的拆分不符时隔离该记录，记录 `UNVERIFIED_USAGE`。

**0 表示观测到了零，null 表示不知道。** 没有任何已核实总量时 `totalTokens = null`。当部分记录总量未知，允许汇总已核实总量，标记 `totalTokens: "partial"` 并发出警告。其他五项只有该组所有记录都具备完整同口径的值才可求和，缺一项就将该项置为 `null`。会话数和请求数的跨 Agent 汇总也采用完整求和。缺失的来源不得拿其他来源的子集代替。

总量已知与未知的记录混合时，即使每条都有输出数，全部输出之和与已核实总量也不再覆盖相同记录。该组细分维持 null，能证明有数据的字段标 partial。只知道会话存在时，无需创建虚构的模型或时间行。例如 Codex 的一天确实用了 0 个输入 Token，而 Grok 只知道存在一次会话，日表保留 0，年度输入为 null。

没有可统计 Agent 时，六个 Token 数值、会话数、请求数都为 `null`。Agent 数、已知模型数和已验证活动数为集合大小，可为 0。已验证的零用量请求保留会话、请求和活动证据。对比[未安装](../scripts/fixtures/wrapped/synthetic-empty.valid.json)和[已观测零用量](../scripts/fixtures/wrapped/synthetic-zero.valid.json)。

## 字段字典

`Instant` 固定为 UTC 毫秒时间 `YYYY-MM-DDTHH:mm:ss.sssZ`，`LocalDate` 为有效公历日期 `YYYY-MM-DD`。版本号限定为三个点分十进制整数，每段 0–9999，无多余前导零和自定义后缀。

| 顶层字段 | 类型、大小和含义 |
| --- | --- |
| `schemaVersion` | 常量字符串 `1.0.0` |
| `metadata` | 年度、时区、采集窗口、生成时间、版本和本地范围 |
| `selection` | 选择模式与三组 Agent ID |
| `coverage` | 整体覆盖以及每个尝试来源的覆盖信息 |
| `summary` | `tokens: TokenMetrics`，`sessions, modelRequests: Count 或 null`，`agentCount: 0–8`，`modelCount: 0–37`，`activityEvents: Count` |
| `agents[]` | 最多 8 行，每个实际纳入的 `agentId` 一行。含 `tokens, sessions, modelRequests` 和与覆盖一致的 `status`，状态只可为 `success` 或 `partial` |
| `models[]` | 最多 296 行，按 `(agentId, modelId)` 唯一。含 `tokens: TokenMetrics` 和 `modelRequests: Count 或 null`。仅接受 37 个明确允许的模型 ID，保留跨 Agent 的同名模型行 |
| `daily[]` | 最多 366 行。唯一 `date: LocalDate`、`tokens: TokenMetrics`、`activityEvents: 正 Count`。只列有证据的活跃日 |
| `hourly[]` | 最多 24 行。唯一 `hour: 0–23`、`tokens: TokenMetrics`、`activityEvents: 正 Count`。整年按当地钟点分桶 |
| `activity` | `activeDays, longestStreak: 0–366`，`peakDayTokens: Count 或 null`，`peakDate: LocalDate 或 null`，`mostActiveHour: 0–23 或 null` |
| `unattributed` | 模型、日期、小时三个分区各自的未归属部分，见下文 |
| `warnings[]` | 最多 9 项，按 `code` 唯一。每项只有受控 `code` 和正整数 `count` |

### 元数据与时区

| metadata 字段 | 规则 |
| --- | --- |
| `year` | 2000–2099 整数，首期 2026 |
| `timeZone` | 长度不超过 64 的 `UTC` 或 IANA 地区名，如 `Asia/Shanghai`。Schema 限制语法，一致性校验用 Intl 核实，禁止裸偏移和本地缩写 |
| `startAt` | Instant，所选时区当年 1 月 1 日开始，包含 |
| `endAt` | Instant，次年 1 月 1 日开始和 `collectedAt` 的较早者，不包含。必须晚于 `startAt` |
| `collectedAt` | Instant，本地采集快照的截止时刻 |
| `generatedAt` | Instant，报告生成时刻，不能早于 `collectedAt` |
| `collectorVersion` | 采集程序的三段数字版本 |
| `scope` | 固定 `current_device_available_history` |

2026 年上海时区的完整窗口是 `[2025-12-31T16:00:00.000Z, 2026-12-31T16:00:00.000Z)`。同一时刻在洛杉矶可能属于前一年。先以 UTC 比较范围，再转换到选定时区。跨日、月、年按实际事件分别归属。夏令时重复钟点归入同一小时，缺失钟点不造记录。

- `event` 使用发生时刻，进入日期与小时。目录日期、文件修改时间以及会话开始时间不能充当事件时刻。
- `day` 只进入已经证实的当地日期，小时部分放入 `unattributed.hour`。若是截止当天，Adapter 须能证明该事件属于采集快照。
- `session` 仅当实际起止都在窗口内，才计入会话总量。最后时刻等于上界也不纳入。该总量不产生日期或小时活动。无法拆开的跨年会话报 `CROSS_YEAR_SESSION`，不完整会话报 `INCOMPLETE_SESSION`。完全在窗口外的记录跳过。
- 时间和年度均无法核实的记录不计入，报 `MISSING_TIMESTAMP`。年度已验证但没有更细时间的已知用量保留在相应未归属分区。

### 选择与覆盖

`selection.mode` 为 `selected` 或 `auto`。三个 ID 数组各自去重，最多 8 项。`selectedAgentIds` 在指定模式为一个 ID，或 Antigravity 的 CLI 与 IDE 一对。只允许尝试所选集合。All 使用 `auto` 和空选择集，发现范围是所有已适配且允许访问的本地来源，不能从首页选项或 ID 枚举推断已支持范围。`discoveredAgentIds` 为实际发现的集合，含已定位但无记录、格式不支持或处理失败的来源。`includedAgentIds` 与 `agents[]` 对应，仅含实际入账的 Agent。

`coverage.agents[]` 对每个尝试的 Agent 保留一行，最多 8 行。每行有 `agentId`、`adapterVersion`、`sources[]` 和下面的公用字段。`sources[]` 最多 11 项，按受控 `type` 去重，来源必须匹配 Agent，另含 `firstRecordAt, lastRecordAt`。未检测到时来源列表为空。整体从各行读取来源和版本，避免重复两套描述。

| 整体及每个 Agent 的公用字段 | 规则 |
| --- | --- |
| `firstRecordAt, lastRecordAt` | 两端均为 Instant 或均为 null，表示范围内最早和最晚的已核实记录时刻。只有日期时不补午夜。取下一级有效端点的极值，**两端之间可能有空缺** |
| `timePrecision` | `event`、`day`、`session`、`unknown`、`mixed` 或 `none`。不同粒度同时存在为 mixed，未纳入为 none |
| `omittedRecords` | Count 或 null，已知漏掉、无法核验的记录数。正确去重的副本和已确定在年度外的记录不算遗漏。任一尝试数量未知，整体为 null |
| `tokenCoverage` | 与 TokenMetrics 同名的六个键，各为 `complete` 全部可用、`partial` 仅部分可用、`none` 完全未知。整体针对纳入的 Agent，同字段全部已知且同口径时为 complete，全部未知时为 none，其余为 partial。未纳入的来源由状态另行说明 |
| `status` | 下表六种结果之一。不可用来源仍有诊断记录 |

| status | 语义 |
| --- | --- |
| `success` | 可核实的总量完整，确认遗漏 0 条。个别来源可能从未提供某项细分 |
| `partial` | 有真实观测，但存在未核实用量、缺失拆分、时间精度不足或部分失败。只知道会话存在也可用该状态，Token 保持 null |
| `no_data` | 检测到来源，年度内没有可用记录 |
| `not_detected` | 没有检测到所选来源 |
| `unsupported` | 检测到来源，格式或版本无法支持 |
| `error` | 已定位来源，但处理失败且没有可用结果 |

有纳入项时，只要出现 partial、error 或 unsupported，整体为 partial，其余为 success。无纳入项时按 error、unsupported、no_data、not_detected 的顺序取首个命中状态，空发现集为 not_detected。状态只描述本次本地观测，不能推断全年留存完整性。

### 维度、活动和对账

`sessions` 是可验证且去重的逻辑会话数。`modelRequests` 是实际模型调用次数。一轮用户交互可能产生多次模型调用，V1 不上传用户轮次。`activityEvents` 是可验证的活动事件数，逐响应来源每个最终响应记一次，只有逐轮数据时每个已完成轮次记一次。流式更新、模型拆分、会话总量不增加活动次数。计数为零的请求仍能证明活动。`modelCount` 对已知模型 ID 跨 Agent 去重，排除 unknown。

`unattributed.models[]` 最多 8 行，每个 Agent 最多一行，结构同模型行，`modelId` 固定 `unknown`。不在 `models[]` 重列。模型别名、未知版本或不可信字符串经 `publicModelId` 归入 unknown。`unattributed.date` 和 `.hour` 各为 `null`（没有这类记录）或 `{ tokens: TokenMetrics, activityEvents: Count }`。会话总量无事件证据时活动数为 0。日期未归属的记录同时缺少小时，反向不一定成立。

每个分区单独核对以下等式。总量比较已确认部分，细分按完整求和规则降级。缺少子项时不补差额，也不允许把已知子集声明成完整数据。

```text
summary.tokens = Σ agents.tokens
agent.tokens   = Σ models[该 Agent].tokens + 该 Agent 的 unknown.tokens
summary.tokens = Σ daily.tokens  + unattributed.date.tokens
summary.tokens = Σ hourly.tokens + unattributed.hour.tokens
```

**不同维度的未归属量不能相加。** 合成示例中 Codex 的 80 个会话 Token 同时缺模型、日期、小时。OpenCode 的 50 个 Token 只知道日期。按 Agent 为 200 + 120 + 50，按日为 240 + 50 + 80，按小时为 120 + 120 + 130，分别等于 370。整体输入、输出和缓存均缺少会话拆分，故为 null。

同理核对活动次数、会话、请求、Agent 数及模型数。模型请求拆分不全时，已核实的 Agent 调用次数必须至少覆盖已知模型请求之和。活跃天数按唯一日期计数，同日跨 Agent 合并。连续性按相邻公历日期判断，不能用两次本地午夜相隔 24 小时判断。峰值取**已归属且总量已知**的日，最活跃钟点按活动次数选择。并列取较早日期或较小钟点。没有证据时峰值、日期、钟点为 null，没有可验证活跃日时天数和连续天数为 0。

### 警告

| 代码 | 计数对象 |
| --- | --- |
| `PARTIAL_TOKEN_COVERAGE` | 缺总量或造成细分覆盖不全的观测 |
| `UNKNOWN_MODEL` | 模型无法安全归属的观测 |
| `MISSING_TIMESTAMP` | 时间缺失或粒度不足的观测 |
| `UNSUPPORTED_LOG_FORMAT` | 不能识别的来源或格式 |
| `INCOMPLETE_SESSION` | 起止、完成状态或截止归属不明的会话 |
| `CROSS_YEAR_SESSION` | 无法按年度准确拆分的会话 |
| `PARSE_ERROR` | 无法解析的记录或来源 |
| `UNVERIFIED_USAGE` | 口径或总量无法核实的用量 |
| `UNRESOLVED_DUPLICATE` | 无法确认唯一归属的观测 |

同码合并。一次观测可触发多个代码，警告计数之和不能替代遗漏数。警告中不带任何自由文本。校验问题属于本地诊断，不能直接写入报告。

## 维护与复验

```sh
pnpm schema:wrapped
pnpm test:wrapped
pnpm test:unit
pnpm typecheck
```

改定义后重新导出并审查变更。测试用 Ajv 独立编译已提交的 Schema，检查与 Zod 导出结果一致，并区分[隐私违规](../scripts/fixtures/wrapped/synthetic-privacy.invalid.json)和[仅对账失败](../scripts/fixtures/wrapped/synthetic-accounting.invalid.json)。所有样例都是合成数据，不能证明真实设备适配成功。扩展 Agent 时登记稳定 ID 和来源归属，模型白名单独立维护。已发布契约发生变化时需分配相应版本并保留旧读者的校验边界。
