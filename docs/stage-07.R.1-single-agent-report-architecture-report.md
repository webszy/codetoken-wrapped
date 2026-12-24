# Stage 07.R.1 · 单 Agent 年度报告架构

**本地架构和隔离迁移验收通过。生产仍使用 0003。** 四种产品现在可以在同一账户、同一年度各有一份私有报告。现网只读审计发现的 3 份报告都有 All 历史，按本次规则均应归档为 `legacy`。R.1 不能单独上线，F01 与多报告前端分别由 R.2、R.3 接续。

审计日期为 2026-12-24 UTC，代码基线为 `5eada8678d2e0a26cc9b3c6cd36c5f7b6cfe2671` 加本阶段工作树。审计对象是 `wrangler.home.jsonc` 绑定的 `WRAPPED_DB` 和 `scripts/home/drizzle`。根目录的计费数据库有独立的迁移链。

## 1. 迁移前的只读审计

生产 D1 的两轮查询只返回计数、任务类型和状态、版本号及数据库结构名。Wrangler 返回的每条查询均为 `rows_written=0`。下表每行代表一份报告，省略账户、Report ID 和 Share ID。

| 关联统计任务类型 | 已保存版本 | 当前版本 | 寄语与在途情况 | 预期归属 |
| --- | --- | --- | --- | --- |
| All | 无 | 无 | 0 封寄语 | legacy |
| All、Codex | 2 | 2 | 1 个 Codex 任务仍为 awaiting_upload，凭证期限已过 | legacy |
| All | 3 | 3 | 4 封已接收寄语 | legacy |

共 3 份报告、3 个不同的 Share ID、0 份公开。4 个统计任务各有一条 intent。All 有 2 个 ready、1 个 failed，Codex 有 1 个 awaiting_upload。3 条提交预留中有 2 条正文，均为各自报告的当前版本；当前快照没有被后续版本替代的已保存正文。4 个寄语任务均已 received，对应 4 条寄语。统计和寄语的 queued、processing 均为 0；这里统计的是 D1 状态，未将其当作 Queue 积压量。

已执行迁移为 0000–0003。外键违规、错误当前指针、寄语版本指向另一报告均为 0。原有三个触发器为 `assign_report_intent`、`rotate_report_receipt`、`legacy_report_receipt`。下述迁移后数量全部来自隔离库，生产表中的归属尚未改变。

## 2. 数据模型和版本标识

| 对象 | 0003 | 0004 |
| --- | --- | --- |
| reports | 用户和年度唯一 | `UNIQUE(clerk_user_id, year, agent)`，产品归属和 Share ID 在创建后固定 |
| report_tasks | 活跃任务按用户、年度、任务 Agent 排他 | 按 `(report_id, agent)` 排他。旧归档中的活跃任务与新产品报告可以并存 |
| report_intents | 每个任务一次性取得服务端 sequence | 继续由原触发器分配。发布时只比较同一 Report ID 的 incoming/prior intent |
| report_submissions | 全局 version、任务回执和版本正文 | 增加 report_id 和报告内 report_version。正文仍只存一份 |
| letter_tasks / report_letters | 关联报告、版本、产品、任务 | 保留原复合外键、槽位与正文。新增写入同时核对版本所属报告及产品 |

服务端复用已有产品标识 `codex`、`claude`、`antigravity`、`grok`。Claude 对应 Claude Code，Antigravity 的 CLI 和 IDE 共用一个逻辑报告，Grok 对应 Grok Build CLI。内部 `legacy` 不在用户创建任务的枚举中。

**两个版本字段的用途不同。** `version` 是既有的全局提交标识，也是私人链接、历史游标、寄语外键和回执使用的值。`reportVersion` 是同一报告内的序号。新报告独立从 1 开始，预留提交时原子分配；失败的预留也占号。历史行沿用原版本数字，下一次从该报告已有最大值继续。任务状态、历史和概览均返回报告内序号。是否为当前版本始终以 intent 比较和 `reports.current_version` 为准。

## 3. Migration、约束和索引

[0004_single_agent_reports.sql](../scripts/home/drizzle/0004_single_agent_reports.sql) 原地增加字段并回填，仅创建一个用于断言的短生命周期表。迁移沿用六张业务表、既有主键和外键，全程启用外键。Drizzle Schema、0004 snapshot 与 journal 已同步，0000–0003 原样保留。

- 用 `reports_owner_year_agent` 替换 `reports_owner_year`。CHECK 限定四种产品与 legacy，`legacy_archived=1` 仅可用于 legacy。原 `reports_share` 和 `reports_task_parent` 唯一索引保留。
- 用 `tasks_active_report_agent` 替换 `tasks_active_source`，沿用 awaiting_upload、queued、processing 的局部唯一条件。相同 Agent 并发创建时，D1 batch 内的数据库冲突处理只向胜者发一次凭证。
- 新增 `submissions_local_version(report_id, report_version)` 唯一索引，以及仅覆盖已存正文的 `submissions_report_version(report_id, version)` 索引。新增 report_id 外键指向 reports。两个回填字段在 SQLite 物理定义上可空，插入触发器在同一语句事务内根据任务归属补齐并分配本地序号。数据库拒绝错误归属、调用方自填本地序号及后续改绑。
- 新增触发器保护报告归属、Share ID、任务身份、版本指针及寄语父关系。三个 06.F 触发器和其他原索引继续生效。

在已升级的隔离 D1 文件上用实际服务 SQL 做 EXPLAIN。逻辑定位命中 `reports_owner_year_agent (clerk_user_id=? AND year=? AND agent=?)`。历史分页先命中 `submissions_report_version (report_id=? AND version<?)`，再按主键取统计任务；每页最多取 11 条候选，寄语计数命中 `letter_slot (report_id=? AND version=?)`。测试对历史计划的关键索引做断言。概览仍按所属报告和任务 Agent 使用窗口函数，本阶段未测生产 p95。

## 4. 历史归属与停止条件

1. 从所有状态的统计任务提取产品候选，包括失败、过期及未上传的尝试。仅当任务非空、均为同一单 Agent，才继续检查。
2. 核对每份已存正文的 V1 标识、年度、selected 模式、选择／发现／包含列表，以及覆盖、实际用量、模型中的 Agent 和采集来源。Antigravity 两种来源映射到同一产品。寄语任务产品也须一致，已接收寄语通过原复合外键复核。尚无正文的预留继承其任务归属。
3. All、混合任务、来源矛盾、证据不足及没有任务的草稿均归档为 `agent='legacy', legacy_archived=1`。全部旧版本、正文、寄语及分享标识按原关系保留。
4. 发现外键损坏、缺 intent、无效当前指针、ready 与正文不对应、非法 JSON、寄语跨报告或收件状态与记录不对应，预检会让整条迁移失败。隔离反例已验证事务回滚后原字段逐列一致。遇到该结果应先查清异常，再重新演练。

## 5. 隔离迁移前后核对

| 环境和样本 | 结果 |
| --- | --- |
| Wrangler / Miniflare 全新临时 D1 | 0000–0004 全部执行成功 |
| Wrangler / Miniflare 已有 0003，含 Antigravity CLI+IDE、All 混合历史、queued 统计和寄语 | 升级后分别为 antigravity 与归档 legacy。迁移前后均为 2 份报告、4 个任务、4 条提交、4 条 intent、2 个寄语任务、0 条已收寄语。所有原列的有序快照摘要一致，外键违规为 0 |
| 自动化单 Agent 历史升级，以及混合历史升级，两组分别执行 | 每组前后均为 1 份报告、3 个统计任务、3 条 intent、3 条提交、2 个寄语任务、1 条已收寄语。全部原字段逐值摘要相同，覆盖正文、Share ID、可见性、原版本 5 和 9、当前指针、UUID、凭证代次、回执和寄语 |
| 不能安全升级的错误指针 | 预检中止，回滚后未产生归属列，原始业务记录一致 |

历史升级测试还检查本人可读历史版本及寄语，其他账户被拒绝。演练样本均为合成数据，未导出生产正文或提交凭证。

## 6. 任务、寄语和分享隔离

- 同一用户并发创建四种产品、反向消费四条 Queue 消息，得到 4 个不同的 Report ID、4 个不同的 Share ID 和 4 个报告内版本 1。新报告默认私有。
- 6 个并发 Codex 创建请求仅产生 1 份报告、1 个活跃任务和 1 次凭证签发。手工插入同一唯一键也被数据库拒绝。
- 再生成 Codex 复用原 ID，报告内版本升为 2，其余三个报告的概览及指针逐项相同。再一次 Codex 提交由死信消费者标记失败，四份报告都保留原当前版本。迟到旧意图、重复消息和已保存版本读取继续经过 06.F 回归。
- 用一个产品的令牌提交另一个任务、向本产品任务上传其他产品正文、跨报告读取正文、传入其他报告的寄语版本或用另一报告的寄语令牌提交，均被拒绝。直接把当前指针或提交改绑到同一用户的另一报告也被数据库拒绝。
- 分享路径仍由逻辑报告的 Share ID 派生；重新生成及翻阅历史不会重签。R.1 没有公开路由和公开授权入口。

## 7. 在途任务与 All 过渡

迁移只补充提交所属报告和报告内序号。统计与寄语消费者仍用原任务、message ID、摘要及提交时间匹配回执；既有的代次、租约、重复投递、过期、失败恢复和 DLQ 条件继续生效。在两组历史样本中，先投递原 queued 寄语，再投递原统计消息及其重复件，全部得到 ack，原寄语仍在版本 9，新统计仍在原 Report ID。若同一报告先发布新版本，旧寄语仍遵守原有 current-version 写入条件。

归档后，拥有者可读取原报告、版本及寄语。新统计和新寄语、重签、替换或取消均不能作为拥有者操作修改归档。已签发且仍有效的凭证、已预留的统计和寄语消息按旧规则自然完成。已过期凭证继续过期。新建单 Agent 报告拥有独立任务名额。

R.1 保留 All 入口。对于没有历史 legacy 归档的用户，过渡期间的 All 使用独立的、未归档的 legacy 槽位。已有归档的用户再请求新 All 会收到 `409 LEGACY_READ_ONLY`。该选择避免新 All 修改旧分享所对应的内容。R.2 需要关闭新 All 创建，并决定如何冻结过渡期槽位。

## 8. Owner 概览与旧前端

`GET /api/reports/overview` 继续进行 Clerk 鉴权、限流并返回 private/no-store。请求头 `X-Report-View: list` 可获取本人的报告数组，各项包含产品、归档状态、稳定 ID、当前版本及本报告的尝试。无此请求头时，0 份返回 null，1 份保留原对象形状，多份明确返回 `409 REPORT_SELECTION_REQUIRED`。R.3 应改用列表并按用户选择的 Report ID 获取历史。现有旧 UI 在多报告账户上不能完整展示，是联合切换的依赖。

## 9. 自动化和构建

| 检查 | 本轮结果 |
| --- | --- |
| test:unit / test:wrapped | 370/370、150/150 通过，含 06.F、迁移与四产品用例 |
| Nuxt typecheck / Wrapped Worker 独立 tsc | 通过 |
| Drizzle check / generate | 通过，再次 generate 无差异 |
| registry:check / build:home | 7 个组件通过；Wrapped 实际构建和资源校验通过，准备 61 个文件 |
| V1 Schema | 工作树与基线 SHA-256 均为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 根项目 build | 失败。Nitro SSR 解析不到 `shared/wrapped/consistency.ts`，与 07.8 的 F08 一致 |
| lint | 标准脚本找不到 eslint，与 07.8 的 F09 一致；直接调用已安装的 ESLint 10.7.0 使用同一配置全仓检查通过 |

核心复验可运行 `npm run test:unit`、`npm run test:wrapped`、`npm run build:home`。迁移用例位于 [wrapped-single-agent-migration.test.ts](../scripts/wrapped-single-agent-migration.test.ts)。Wrangler 空库复验可指定新的临时目录运行 `wrangler d1 migrations apply WRAPPED_DB --config wrangler.home.jsonc --local --persist-to <临时目录>`。本阶段没有运行生产写入验收脚本。

## 10. 生产切换及后续工作

1. **R.2 修复 F01。** 关闭所有新 All 任务入口，在统计上传和消费端落实产品对应的严格来源范围。为切换前已签发、已预留、主队列与 DLQ 中的旧消息保留可辨认的兼容路径。明确过期、失败和受 F01 影响的数据处置；保留原内容供本人读取。
2. **R.3 完成选择和展示。** My Wrapped 使用列表接口，展示产品及只读归档。显示报告内版本号，读取、寄语和旧链接继续携带对应报告的稳定版本标识。验证多报告、单报告和旧链接三种入口。
3. **联合切换。** 切换前再做只读盘点并建立可验证的 D1 恢复点，在隔离副本演练迁移及恢复。安排短维护窗口协调 producer、consumer 与迁移，暂停新创建和投递处理，保留队列中的原消息。旧 producer 的二列 ON CONFLICT 在 0004 后已无对应唯一索引，旧概览也无法处理多报告；新消费者依赖 0004 新列。
4. **恢复流量前复核。** 对比六表原字段、报告与分享一一对应、公开标记、当前指针、在途任务与回执、外键及查询计划。在维护窗口内通过兼容读写验证后恢复消费和创建。如果已有新模型写入，单独回滚旧 Worker 或恢复旧库都可能丢失新版本；应保持写入暂停，按恢复点和消息确认状态制定恢复操作。

生产 D1 始终停留在 0003。本阶段未部署 Worker，也未改动 Skill、Collector、外层 Prompt、前端 UI 或 Queue 配置。
