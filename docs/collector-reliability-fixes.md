# CodeToken Wrapped · Stage 04.2 — Collector Reliability Fixes Report

基线 `13d4d18`，范围限于 [Stage 04.1 审计的 P5、P6](annual-report-data-audit.md)。Collector 1.0.1，Skill 1.1.1，V1 协议仍为 `1.0.0`。本轮仅用隔离的合成输入、已提交样例和本地构建产物验收，未读取个人历史，未部署。

**结果**　Antigravity 双端相同响应不再仅凭用量相等就采用 IDE 的日期和模型。Grok 的不可信模型拆分在进入聚合前降级。原 P6 反例现在保留 Codex 120 与 Grok 20，共 140 Token、2 次请求、2 次活动，通过原有 V1 校验。新增 23 项回归测试，全部通过。

## 1. 根本原因

| 问题 | 原因 | 影响 |
| --- | --- | --- |
| P5 双端归属冲突 | 跨端清洗按响应键和六项 Token 判重，相同即保留 IDE。没有核对会话、事件时刻与模型。窗外副本在清洗前已经滤除 | 总量能对账，但日期、小时、模型和会话可能选错，跨窗口还可能重复 |
| P6 请求分项冲突 | 完整求和遇到未知返回 null，旧逻辑只在完整求和有值时比较父级。分项只读取 `modelCalls`。缺拆分时仅凭轮次标签分配全部请求 | 部分已知调用数已超过父级仍进入聚合，最终触发 `INVALID_REPORT_REQUEST_MISMATCH`，导致整份 All 无输出。多调用轮次也可能错归一个模型 |

## 2. P5 修复与证据规则

[antigravity.ts](../scripts/collector/antigravity.ts#L136) 复用原本已读取的生成时间、步骤表、响应标识和库文件名。在本地内存中标记时间交叉验证结果和不能再采信的响应键，未增加外发字段。[clean.ts](../scripts/collector/clean.ts#L22) 按来源身份判定两份记录，读取先后不影响取舍。

| 条件 | 处理与覆盖 |
| --- | --- |
| 响应、会话、六项计量、时刻和模型一致 | 沿用导入副本归 IDE 的约定，仅计一次用量、会话、请求与活动。副本不算遗漏 |
| 其余证据一致，仅模型不一致 | 保留一份可信用量和请求，模型进入 `unattributed.models[]`，发出 `UNKNOWN_MODEL`，不新增已知模型 |
| 同一响应的时间不同 | 比较 UTC 毫秒时刻。仅一端的生成时间与按响应键关联的类型 15 步骤时间完全相符时，保留该端。仅索引关联不足以裁决。另一端记副本与 `UNRESOLVED_DUPLICATE`，不增加遗漏数 |
| 两端时间均无独立佐证，或两端各自有佐证但彼此冲突 | 隔离两条记录，每端记一次 `UNRESOLVED_DUPLICATE` 和遗漏。V1 无法安全表达该事件的确切时间，不生成虚构的日期、小时或会话 |
| 会话不符、任一计量不同 | 两端均隔离，同样披露冲突。端内同键跨会话或其他冲突也不能由另一端副本重新入账 |
| 同键副本跨统计窗口 | 窗外项不计入、不计遗漏。窗内同键项保守隔离，避免跨窗双计 |

[local.ts](../scripts/collector/local.ts#L99) 将单纯警告与跳过记录分开。正确折叠副本不扣减已观测覆盖。发生实际隔离且该来源仍有有效行时按既有规则为 `partial`。仅剩重复冲突且无可用行时可为 `no_data`，必须同时查看警告和遗漏数。模型降为 unknown 本身不表示 Token 遗漏。

## 3. P6 修复与 All 隔离

[Grok 分项校验](../scripts/collector/grok.ts#L23) 与[轮次组装](../scripts/collector/grok.ts#L112) 在保留原始父轮次的前提下处理可选分项。

1. 父级与分项统一读取 `modelCalls`、`model_calls`。同时有两个非空值时必须相等。拒绝非法计数。接受 `modelUsage` 和 `model_usage` 两种写法，不使用主轮数或模型数量推测调用数。
2. 逐项核对六项 Token。父级缺失某项时，不能用分项的部分已知值绕过覆盖校验。父级请求数已知时，完整分项之和必须相等，部分分项的已知和不得超过父级。下界等于父级时，其他未知项仍为 null。
3. 父级请求数未知时仅在分项完整且可信时取其和。只有一个已验证模型分项而其调用数未知时，也保留分项 null。可选拆分损坏、矛盾或不可信时退回父级，模型归 unknown。没有拆分时仅在明确为一次调用时使用轮次模型标签。
4. [跨轮次检查](../scripts/collector/grok.ts#L52) 防止未知父级下的已知调用小计在跨轮相加时超出安全整数。对引起风险的部分拆分一起降级，保留父轮用量，不按输入顺序截断。

**All 的处理边界**　降级发生在 Grok 模型分项进入公共聚合前。父级用量和请求仍可信时，保留 `coverage.tokenCoverage.totalTokens=complete`，来源可为 `success`，模型缺口由 `UNKNOWN_MODEL` 单独披露。未通过吞掉最终错误或修改 [validateReport](../shared/wrapped/consistency.ts#L168) 实现降级。

## 4. 新增回归测试与结果

| 测试文件 | 新增 | 本轮结果 |
| --- | ---: | --- |
| [clean.test.ts](../scripts/collector/clean.test.ts) | 7 | 相同副本、不同日期、不同小时、同小时异时刻、模型冲突、会话冲突、同总量异细分。每项均交换 CLI / IDE 批次顺序，按同一展示顺序比较完整聚合结果 |
| [antigravity.test.ts](../scripts/collector/antigravity.test.ts) | 1 | 合成 SQLite / Protobuf 同时覆盖 CLI 有佐证、IDE 有佐证、双方佐证矛盾、跨年副本及模型冲突。保留 90 Token、3 次活动，30 Token 归未知模型，遗漏 3 条，整体 partial |
| [grok.test.ts](../scripts/collector/grok.test.ts) | 14 | 完整相等、低于或超过父级，部分下界小于、等于及超过父级，两种字段写法、别名冲突、无拆分多调用、异常拆分、子项覆盖、未知请求、All、headless 与跨轮安全整数边界 |
| [end-to-end.test.ts](../scripts/collector/end-to-end.test.ts) | 1 | 从新 Skill 提取并执行内嵌脚本，P6 反例以 All 输出有效 JSON，退出码 0 |

**P6 反例复核**　合成 Codex 有 120 Token、1 次请求。Grok 父轮为 20 Token、1 次请求，两个模型各 10 Token，调用数为 2 和 null。修复后仅 Codex 的 120 归已知模型，Grok 的 20 与 1 次请求归 unknown。父级和整体均为 success，总量覆盖 complete。另有跨轮溢出样本，All 保留 160 Token，整体请求为 null，Codex 的 1 次请求仍可单独核实。

**既有正常样例**　[215 Token 示例](../scripts/fixtures/wrapped/synthetic-collector.valid.json)由原合成输入重新生成，和基线逐字段比较，仅 Collector 与三个受影响的 Adapter 版本变化。旧、新 JSON 均通过 V1。原五种选择的内嵌执行结果仍为 Codex 128、Claude 25、Grok 10、Antigravity 36、All 199。440 Token 多维对账及 30 Token 对应 2 次请求、1 次活动的多模型样例也通过。

## 5. V1 兼容性与 SHA-256

| [report-v1.schema.json](../shared/wrapped/report-v1.schema.json) | SHA-256 |
| --- | --- |
| 修复前 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 修复后 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |

与基线文件经 `cmp` 比较逐字节一致。`shared/wrapped/` 无变更，版本、字段、枚举、计量和校验规则未改。未对旧报告做迁移。

## 6. 发布产物与本地验收

[Collector 版本](../scripts/collector/report.ts#L8) 和 Grok、Antigravity CLI / IDE Adapter 按补丁版本更新至 1.0.1。其他 Adapter 保持 1.0.0。[构建脚本](../scripts/build-collector.mjs#L27) 将 Skill 版本更新至 1.1.1。执行 `pnpm bundle:collector` 自动生成以下文件和[完整性常量](../app/constants/collector-integrity.ts)。

| 产物 | 版本 | 修复后 SHA-256 |
| --- | --- | --- |
| [独立 Collector](../public/collector/wrapped.mjs) | 1.0.1 | `840e3cd2eff82bd78ab9b36e6276874b491bf2af6d83d9de25c456bfec2a48cb` |
| [公开 Skill](../public/skill.md) | 1.1.1 | `aaa7967871ac9ff4aacaea920b568b48bf85096caff37cb354b03ea18833309b` |

[动态 Prompt](../app/constants/prompt.ts) 直接引用生成的版本和两份摘要。五种选择逐一检查均含这两个值。首页 UI 和 Prompt 源文件均未修改。

| 检查 | 实际结果 |
| --- | --- |
| `pnpm test:collector` | 60/60，通过 Adapter、聚合、打包、Skill 下载模拟与提取、All 合成端到端 |
| `pnpm test:wrapped` | 30/30，严格结构、计量与一致性校验通过 |
| `pnpm test:unit` | 250/250，失败 0、跳过 0，包含上述专项 |
| `pnpm typecheck:collector`、`pnpm typecheck` | 均通过 |
| `PATH="$PWD/node_modules/.pnpm/node_modules/.bin:$PATH" pnpm lint` | 通过，使用项目现有 ESLint |
| `node scripts/build-collector.mjs --check`、`pnpm build` | 通过。生产构建自动执行 `--built`，核对两个分发文件字节及客户端版本和摘要。有插件耗时提示 |
| `pnpm build:home` | 通过。静态包 38 个文件，首页摘要与 Skill 校验通过。Nuxt 依赖有未使用导入提示 |

## 7. 仍需验证的限制

- 本轮没有新的实机历史验证。Antigravity 的会话键仍取本地库文件名，改名副本可能被保守隔离。时间佐证只使用现有字段，未证明所有客户端版本都能提供两份证据。跨窗冲突优先防止重复，可能少计。
- Grok 的两种字段写法已由合成输入验证，实际版本分布仍待脱敏实机核实。多调用或调用数未知且没有可靠拆分时，已知模型份额可能降低，可信年度总量不因模型降级而减少。
- 隔离限于本阶段的冲突与异常分项。原有全局安全整数限制和最终严格校验仍有效，不能保证任意损坏输入都能生成报告。未变更采集范围或新增统计指标。

本阶段完成本地验收并停止，未进行生产发布或后续页面开发。
