# Stage 07.RC.F — Consolidated Release Candidate Fixes

2026-12-24 · CodeToken Wrapped V1 · **PASS — READY FOR FINAL RE-REVIEW**

## 1. Executive Summary

[最终审计第 15 节](stage-07-final-release-readiness-review.md)列出的六项已确认问题均已修复并复验。工作树和独立安装均通过 414 项单测、两套构建和本地发布检查。**生产目前仍禁止发布**。正式远端预检已能核验历史数据，正式就绪检查正确拦截缺少 0006 的库。未在生产执行迁移、部署、任务创建、上传、删除、队列操作或故障注入。

| 项目 | 优先级 | 结果 | 验收依据 |
| --- | --- | --- | --- |
| RC-001 正式预检 | P1 | PASS / RESOLVED | 原 CLI 通过真实只读检查，错误响应和坏数据均阻断 |
| RC-002 发布门禁 | P1 | PASS / RESOLVED | 0005、伪登记、错误目标及缺失结构均零发布回调，合法 0006 一次 |
| RC-003 删除调度 | P2 | PASS / RESOLVED | 前五份领取失败时第六份首轮完成，双重写失败也可轮换 |
| RC-004 最新任务 | P2 | PASS / RESOLVED | 原反例产生 latestTask 错误，迁移回调零次 |
| RC-005 跨版本 | P2 | PASS / RESOLVED | 旧请求拒绝且提示恢复，新旧方向均无隐式创建或重签 |
| RC-006 操作说明 | P3 | PASS / RESOLVED | 对照实际入口、切换顺序、回退与隔离安装复核 |
| RC-007 产品范围 | 产品决策 | PENDING | 保留未评级与公开功能现状 |
| RC-008 环境证据 | 验证缺口 | PARTIAL | 完成本地服务、浏览器和切换模拟，真实身份及基础设施仍待验证 |

## 2. Candidate Baseline

- 分支 `main`，HEAD `b7ad628dd8fea36560867eee03becea5b7e19f3b`，无暂存改动。初始工作树已有 53 个已跟踪文件变更、27 个候选未跟踪文件，另有无关的 `.openidea/`。此前审计清单 424/424 匹配，另有审计报告本身。基线单测 403 项通过。保留之前各阶段改动，未提交、推送或重置。
- 本轮先读 AGENTS、注册表、已有设计系统文档、Stage 07 各阶段报告、审计和相关源码。按 Git 已跟踪及未忽略的新文件排序，排除 `.openidea/`，以逐文件 SHA-256 和归档冻结源码。写本报告前 427 文件，其中 54 个已跟踪文件有改动、29 个候选未跟踪文件。两处验收结束后再次对比均 427/427 一致。单独检出 HEAD 会遗漏修复。
- 工具为 macOS arm64、Node 24.19.0、pnpm 工作树 11.25.0 / 独立目录 11.24.0、Nuxt 4.5.2、Nitro 2.13.4、Vite 8.3.1、Vue 3.5.40、Wrangler 4.114.0、Node SQLite 3.53.3。未升级依赖。

| 对象 | SHA-256 |
| --- | --- |
| 验收源码清单，未含本报告 | `97be65e9d2dad99b086b72ac7019b7dae92d0c9429f45117b58c00b3cb5c9f63` |
| 本次临时 tar.gz，含文件元数据 | `29b44574fb8598805e966442803889d95596c6c6ef2a53e823901c8ac42a3476` |
| pnpm-lock.yaml | `89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a` |
| Skill 2.2.0 | `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| Collector 1.2.0 | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| V1 Schema 1.0.0 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 统计规范 | `4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447` |

## 3. RC-001 Remote Preflight Fix

**P1 · RESOLVED**。原 `migrate.mjs` 只接受 SELECT 后接字面空格，首条能力查询紧跟换行。原命令返回 1，拒绝网络的探针记录 0 次 fetch。本地直接注入查询函数绕过了这一层。

- `scripts/home/preflight.mjs:8–28,67–105` 将实际能力探测、总数、分页及完整性 SQL 形成固定集合。`scripts/home/migrate.mjs:17–20,81–102,158–178` 只接收这些原文和固定登记、目录查询，支持多行空白，拒绝分号、额外语句、任意 SELECT、DDL、DML 和错误游标。单个非负安全整数参数仅用于分页。
- 保留 D1 指定库、禁止跟随重定向、30 秒超时、HTTP 与两层 success 校验，要求恰好一组结果、数组及 `rows_written=0`。每页最多 100 报告、8 正文或 32 寄语，游标须前进，末尾复核总数。正文只在内存校验，输出仅含聚合和受控错误类别。未改写数据、摘要或历史 All 兼容规则。
- `scripts/wrapped-release-gate.test.ts:24–94` 经子进程正式 CLI 和只读 SQLite 网络替身跑完整 SQL，8/12/4 通过。超时、写计数异常、畸形结果、损坏正文均退出 1。七类非法 SQL 零网络请求，错误远端响应零迁移回调。真实远端结果见第 16 节。分批读取仍需维护窗口保证一致性。

## 4. RC-002 Database Readiness & Deployment Gate

**P1 · RESOLVED**。原 `deploy:home` 仅构建后发布。隔离 0005 库上候选删除缺 `delete_started`，Cron 缺 `delete_due`。本地匿名冒烟碰不到上述写入。现在把拦截放在正式发布入口，保留 0006 为运行前提。

1. `package.json:9,18–21,41–42` 分离历史检查、只读就绪、迁移、本地发布验证与正式发布。`scripts/home/migrate.mjs:10–66,136–166` 对正式就绪及写入核对账户、Worker、唯一绑定和 DB ID 的组合指纹。顺序核对登记前缀，在空内存库重放对应原始 SQL，与实际 sqlite_master 比较名称、类型和 DDL，覆盖列、约束、外键、部分索引和触发器。排除平台内部对象，保留字符串字面量。最后运行同一历史预检。结构漂移直接阻断。
2. `scripts/home/check-release.mjs:17–58,62–116`、`scripts/home/release-gate.mjs:5–11` 先核对目标及维护声明，工程验证后从 dry-run 复制已打包 Worker 及静态资源，隔离模块根目录。对同一份包执行 no-bundle dry-run 和本地 HTTP 冒烟，实时核验目标 D1，再核对目标，最后才允许对该包调用发布。生产 API 凭证从本地构建子进程环境剔除。发布不自动迁移，检查失败直接退出，不提供跳过参数。
3. 迁移命令独立要求停写声明、目标、登记、结构与完整历史检查，只允许执行缺少的后缀，之后再验证就绪。`WRAPPED_WRITES_FROZEN=confirmed` 是操作人声明，不能替代真实停写。历史内容只读命令本身不提供目标签核，发布以就绪命令为准。
4. `scripts/wrapped-release-gate.test.ts:96–139` 对 0005、假冒 0006 登记、缺删除索引、缺活动任务索引、缺冻结触发器、错误或断裂登记、坏正文、坏指针、错误目标、离线和构建失败均拦截。累计发布回调 0 次，合法 0006 模拟回调仅 1 次且收到验证过的制品。真实发布未执行。脚本不能约束另行持有直接发布权限的操作人，CI 仍须隔离凭证。

## 5. RC-003 Deletion Scheduling Reliability

**P2 · RESOLVED**。原先按到期顺序只选 5 行，首次写租约又在异常处理之外。按审计构造 6 份待删除报告，在隔离库令前五份的租约 UPDATE 始终失败。原 1,000–5,000 秒五轮每轮仍有 6 份、失败 5、累计 0，最老等待由 900 增至 4,900 秒。同样时钟复测首轮尝试 6、领取并清完第六份，五轮剩余数均为 5，失败数依次 5/5/0/5/0，持久化连续失败合计 5/10/10/15/15。解除故障后第 7,000 秒清零。

- `scripts/home/report-deletion.ts:22–85,96–133` 保留每次最多领取 5 个清理页。按 `delete_due,id` 取 10 行，成功领取才占用清理预算。领取异常时另行条件更新到期时间和失败数，600 秒起指数退避，封顶 21,600 秒。若响应丢失而写入实际已提交，条件保护现有 120 秒租约。页失败仅释放自己持有的租约，成功但未完成的长报告让位下一轮。
- 领取和退避都写不进且首窗已满时，按 600 秒 Cron 时槽从到期索引轮转第二个 10 行窗口。每次最多尝试 20 个不同标识，无需进程游标、额外表或新队列。双故障时记录本轮调度失败，无法落库的次数不虚计入持久化合计。全库不可用时单次读取失败直接退出。全量不可用期间不能保证物理删除时限。
- `pending / oldestSeconds / consecutiveFailures` 为轮末积压、最老已知等待秒数和待删行连续失败数之和。`attempts / claimed / completed / skipped` 区分尝试、实际领到、完成整份清理与竞争跳过。`failures` 统计失败任务，`claimFailures / pageFailures / scheduleFailures` 分阶段计数，后者可与前两者重合。Cron 仅记录聚合值。请求受理时撤权，只有清理结束才报告 deleted，退役规则未变。

**逐轮复测**。每组仅最后 1 或 5 份健康，起始秒 90、到期秒 100，每 600 秒执行一次。双故障令前 95 份所有 UPDATE 失败。每轮页失败与竞争跳过均为 0，本轮失败任务数等于领取失败数。

| 总数 | 轮次 | 尝试 | 领取 | 清完 | 领取失败 | 调度失败 | 剩余 | 最老秒 | 持久化失败合计 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 6 | 1 | 6 | 1 | 1 | 5 | 0 | 5 | 510 | 5 |
| 20 | 1 | 10 | 0 | 0 | 10 | 0 | 20 | 510 | 10 |
| 20 | 2 | 10 | 5 | 5 | 5 | 0 | 15 | 1110 | 15 |
| 100 | 1 | 10 | 0 | 0 | 10 | 0 | 100 | 510 | 10 |
| 100 | 2 | 10 | 0 | 0 | 10 | 0 | 100 | 1110 | 20 |
| 100 | 3 | 10 | 0 | 0 | 10 | 0 | 100 | 1710 | 30 |
| 100 | 4 | 10 | 0 | 0 | 10 | 0 | 100 | 2310 | 40 |
| 100 | 5 | 10 | 0 | 0 | 10 | 0 | 100 | 2910 | 50 |
| 100 | 6 | 10 | 0 | 0 | 10 | 0 | 100 | 3510 | 60 |
| 100 | 7 | 10 | 0 | 0 | 10 | 0 | 100 | 4110 | 70 |
| 100 | 8 | 10 | 0 | 0 | 10 | 0 | 100 | 4710 | 80 |
| 100 | 9 | 10 | 0 | 0 | 10 | 0 | 100 | 5310 | 90 |
| 100 | 10 | 10 | 5 | 5 | 5 | 0 | 95 | 5910 | 95 |
| 100 双故障 | 1 | 20 | 0 | 0 | 20 | 20 | 100 | 510 | 0 |
| 100 双故障 | 2 | 20 | 0 | 0 | 20 | 20 | 100 | 1110 | 0 |
| 100 双故障 | 3 | 20 | 0 | 0 | 20 | 20 | 100 | 1710 | 0 |
| 100 双故障 | 4 | 20 | 0 | 0 | 20 | 20 | 100 | 2310 | 0 |
| 100 双故障 | 5 | 20 | 0 | 0 | 20 | 20 | 100 | 2910 | 0 |
| 100 双故障 | 6 | 20 | 0 | 0 | 20 | 20 | 100 | 3510 | 0 |
| 100 双故障 | 7 | 20 | 0 | 0 | 20 | 20 | 100 | 4110 | 0 |
| 100 双故障 | 8 | 20 | 0 | 0 | 20 | 20 | 100 | 4710 | 0 |
| 100 双故障 | 9 | 20 | 5 | 5 | 15 | 15 | 95 | 5310 | 0 |

`scripts/wrapped-report-deletion.test.ts:204–305` 覆盖页失败、长报告、上述四组、数据库离线、租约写入后失联。撤销故障并跨过最大退避期，从第 40,000 秒起使用同库重新调度，分别 1、3、19、19 轮清零，退役数分别 6、20、100、100，外键检查为空。另以两次同时触发的恢复调用处理 60 份无任务报告，6 轮每次各领 5 份，新增退役恰好 60，空跑两轮均为 0。统计已扣除测试夹具初始化时删除的占位行。原有删除中不可访问、不能提交、旧消息与旧再生成不恢复报告的断言继续通过。

## 6. RC-004 Historical Task Pointer Integrity

**P2 · RESOLVED**。0005 的 `latest_task_id` 由迁移和插入触发器维护，未设指针外键。原预检只核对当前版本。合成 8 份混合报告中破坏首份普通报告指针后，概览任务数从 1 变 0，原检查仍返回 8 报告、12 正文、4 寄语且无异常。现复测返回 `latestTask=1`，停止迁移和发布。

`scripts/home/preflight.mjs:8–14,30–50,83–100` 在存在该列的版本中，用一次聚合查询核对未删除报告的最新尝试。要求同报告、用户、年份、普通 Agent 和该报告最大 intent 序号。Legacy 允许历史来源混合。无任务且指针为空合法，存在任务但指针为空、悬空、跨报告或非最新均失败。已过期、失败、已完成和进行中任务都按真实意图顺序判定。分页删除可先移除任务，因此仅跳过 deleting 的最新尝试判断，其余检查保留。

`scripts/wrapped-release-gate.test.ts:141–末尾` 逐代覆盖 0000–0006，七种指针或归属损坏均阻断、零迁移写回调，合法失败、过期、Legacy、删除中库通过。另测无任务空指针 60 份通过。组合破坏正文及指针时 latestTask、letterLink、digest、schema 各 1。保留原始内容，发现异常须独立调查。没有证据表明生产存在这类损坏。

## 7. RC-005 Cross-Version Compatibility

**P2 · RESOLVED**。HEAD 页面只发送 agent，缺少创建或重新生成意图。旧 Prompt 固定的 Skill 2.1.0 摘要也不能用于候选 2.2.0。刷新稳定资源无法更换已运行脚本。隔离加载 HEAD 和候选两个真实 Owner handler，注入同源合成会话和本地 D1，得到以下结果。

| 请求 | HEAD 接口 / 新增任务 | RC.F 接口 / 新增任务 |
| --- | --- | --- |
| 仅 agent | 201 / 1 | 400 INVALID_REQUEST / 0，附恢复头 |
| 显式 create | 400 INVALID_REQUEST / 0 | 201 / 1 |
| regenerate 指向不存在 ID | 400 INVALID_REQUEST / 0 | 409 REPORT_CONFLICT / 0 |

- `scripts/home/server/services/endpoint.ts:130–140` 严格匹配合法单 Agent 的旧请求，保留原 400 和错误结构，增加 `X-Wrapped-Recovery: CLIENT_UPDATE_REQUIRED`。初版更改错误码触发既有断言，最终恢复原码。其他非法请求不误标为旧客户端。
- `app/composables/usePromptTask.ts:25–46` 在收到恢复头时明确提示已升级、刷新、核查 My Wrapped 并重新复制。遇到旧 Worker 通用拒绝只提示刷新核查。无自动重试、降级创建或重签。已加载的旧 JS 可能仍只显示通用错误，切换公告及旧页面刷新不可省略。
- `app/constants/prompt.ts:20–47,75–78` 三种模式保持原职责。下载、摘要、提取失败或凭证过期时停止，保留私人 JSON 并重新复制。Upload Only 只复用本地文件，重新核验 Skill、V1、年份、Agent、任务范围，重新审阅、显式同意及提交前复读摘要。无降级摘要、历史重扫或自动上传。旧资源不新增公开镜像。
- `scripts/wrapped-owner-boundary.test.ts:7–95`、`scripts/wrapped-prompt.test.ts:460–末尾` 验证响应头范围、错误文案、原请求意图、四产品三种模式与完整性。切换前已合法入队消息的回放见第 11 节。旧 Agent 对话的实际执行仍需实机验收。

## 8. RC-006 Documentation Alignment

**P3 · RESOLVED**。原 README 仍引导 All、先登录再复制，混合了根模板部署及法律占位页。`README.md:3–15,34–56,58–104,130–136,188–214` 和 `scripts/home/guarded-migrations/README.md:1–7` 改为四个产品、三种流程、Legacy 只读边界、独立上传确认、删除与支持渠道，以及 Home 专用命令。区分根模板、域名、Clerk、法律页、停写、授权、只读检查、独立迁移、同包发布、跨版本恢复和回退。未改付费、认证、协议或数据库。以第 13–16 节命令和浏览器行为复核可执行步骤，生产操作仅核对顺序和保护条件。

## 9. RC-007 Product Decisions

**PRODUCT DECISION PENDING**。维持 Not rated、年度等级与称号现状。未启用示例 Like/Share、通用公开分享、榜单，未改变个人报告或导出。产品负责人仍需确认 V1 公开边界、未评级呈现和对外说明。

## 10. RC-008 Verification Coverage

**PARTIAL**。本轮新增真实 D1 只读入口、正式 CLI 网络替身、旧版与候选服务互操作、隔离切换回退、真实 Chromium 与本地 workerd 验证。真实 Clerk OAuth、生产模式下成功登录后的 Owner 请求、外部 Agent 实机执行、真实 Queue/DLQ、Cron、流量切换与恢复点回放仍缺同构环境证据。未将本地替身当作真实外部服务。

## 11. Database Migration & Rollback Tests

**PASS，隔离环境**。本轮没有新增或修改任何 SQL 迁移、Drizzle 快照及登记。核对 0000–0006 七份文件 SHA-256 均与开始时一致。

```text
0795c1e2388bb5ac5c57341a79c490237e8091aaac2ff35fdc4882ed4987e643  scripts/home/drizzle/0000_report_tasks.sql
370d0147e3d582df4457831a02837dbd9804642e796b5a00c8d5d183543d956f  scripts/home/drizzle/0001_report_upload.sql
c56d555d6576989b51776952047e74ce7d4ffa9fe05fdcc1ac4150e67fd0a3cb  scripts/home/drizzle/0002_report_letters.sql
f2607f48ecb1f16982996ab385a93abdafe1e3e5222411f2ec61b2d740ddda01  scripts/home/drizzle/0003_reliability.sql
4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e  scripts/home/drizzle/0004_single_agent_reports.sql
5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea  scripts/home/drizzle/0005_report_deletion.sql
5258bc8cf7a015fdd6dc50fad32d574719b0eed7a1cbe4ae3f7702cba72b8508  scripts/home/drizzle/0006_deletion_schedule.sql
```

| 演练 | 实际结果 |
| --- | --- |
| `node scripts/home/migrate.mjs --init-local` 后对临时 SQLite 文件执行两条 --local 命令 | 本地 D1 从空库应用到 0006，登记 7，预检 0/0/0，DATABASE_READY。7 张业务表的列名、类型、声明索引、唯一和部分索引属性匹配快照，quick_check 为 ok，外键异常 0 |
| 混合 0003 → 0004 → 0005 | 合成 8 报告、12 正文、4 寄语，6 Codex、2 Legacy，数据快照、外键及预检一致。另有 0004 最后触发器失败回滚测试 |
| 本地 D1 0005 → 0006 失败重试 | 临时建立同名索引造成冲突，以 Wrangler 本地迁移实测事务回滚，登记仍 6、结构与历史不变。撤销冲突后仅应用 0006，登记 7，数据、外键与预检通过 |
| SQLite 含待删除记录 | 在 0006 登记后事务提交前注入失败，登记回到 6，新列未残留。重试保留 1 份 deleting，迁移后 8/12/4 无异常。旧删除起始时间未知，等待时长从迁移时计，为下界 |
| 0006 合法库重跑 | 已登记版本不重放，通过就绪。缺冻结声明时写回调 0 次 |

**跨版本切换演练**。从 Git HEAD 提取真实旧服务，在内存 0005 创建两份合成报告，旧消费者先完成一份，保留一条寄语和另一条统计消息待投递。停写声明缺失时拒绝迁移。模拟停写后仅应用 0006，预检 2/1/0。模拟发布回调失败，旧版仍能读取 Ready 和 Queued。候选消费者接收旧消息，二者均 ack，预检变为 2/2/1。该结果只证明上述路径，未验证整套旧 Worker 可安全接管生产。

**删除后恢复演练**。隔离库用保存点模拟回到已受理删除之前，确认旧行会重新出现。保持外部访问关闭，利用独立于恢复点的合成删除记录重新执行撤权和退役，再向 DLQ、主队列各回放旧统计及寄语消息，均 ack。原任务不可见，退役恰好 1，另一账号仍 Ready，预检 1/1/0。生产如需还原，必须先对账恢复点之后的删除、退役与凭证变更，无法证明时保持关闭。保存点没有验证 Cloudflare 实际恢复能力。

## 12. Performance & Cost Regression

**PASS，本地测量**。`pnpm run db:benchmark:home` 在隔离 SQLite 对照历史原版与已有待执行计划。此项复验保留 Stage 07.F 的优化，未改已发布迁移。仅在从未执行过 0004 的库，临时计划将原部分索引提前到关联回填后、归属判断前。生产已登记 0004/0005，不能重放。

以下为独立安装的一次实测，单位 ms。每格为原版 → 索引提前。总计为 0004+0005 SQL 事务耗时，不含预检。六表行数依次为报告、任务、意图、统计提交、寄语任务、保存寄语，前后相同。

| 规模 | 总计 | 0004 | 关联回填 | 归属回填 | 六表行数 | 保存正文 | Codex/Legacy |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 100 单 | 28.68 → 8.07 | 28.03 → 5.89 | 0.34 → 0.37 | 25.29 → 3.01 | 100/100/100/100/0/0 | 100 | 100/0 |
| 100 多 | 8.03 → 6.82 | 7.3 → 6.02 | 0.29 → 0.51 | 4.56 → 3.17 | 100/300/300/300/200/100 | 200 | 50/50 |
| 500 单 | 78.7 → 32.25 | 75.91 → 31.22 | 1.19 → 0.55 | 70.47 → 27.23 | 500/500/500/500/0/0 | 500 | 500/0 |
| 500 多 | 176.63 → 51.53 | 175.05 → 49.31 | 8.93 → 1.72 | 134.84 → 27.37 | 500/1500/1500/1500/1000/500 | 1000 | 250/250 |
| 1000 单 | 464.34 → 52.11 | 461.13 → 50.65 | 1.03 → 3.8 | 447.61 → 34.68 | 1000/1000/1000/1000/0/0 | 1000 | 1000/0 |
| 1000 多 | 640.65 → 161.46 | 638.1 → 158.92 | 4.28 → 4.43 | 502.31 → 43.26 | 1000/3000/3000/3000/2000/1000 | 2000 | 500/500 |
| 10000 混合 | 79028.2 → 1638.32 | 79003.94 → 1622.31 | 32.94 → 30.7 | 77480.21 → 299.62 | 10000/20000/20000/20000/10000/5000 | 15000 | 7500/2500 |

七组原始列快照、Report/Share ID、归属、当前指针、版本、正文、摘要、回执、在途任务及寄语关联保持一致。分类与最新指针匹配，均有 27 个索引，foreign_key_check 为空，integrity_check 为 ok。工作树另跑 10,000 组总计 69,503.23 → 3,870.02 ms，耗时会随并发负载变化。

**EXPLAIN QUERY PLAN 摘要**

| 查询 | 访问方式 |
| --- | --- |
| 0004 一次性补 report_id，两者相同 | `SCAN report_submissions`，按任务主键 `SEARCH report_tasks USING INDEX sqlite_autoindex_report_tasks_1 (id=?)` |
| 0004 归属相关子查询 | 原 `SCAN report_submissions`，提前后 `SEARCH report_submissions USING INDEX submissions_report_version (report_id=?)` |
| 最新尝试 | 一次 `SCAN r`，目标任务使用主键，报告内尝试使用 `tasks_report_created (report_id=?)`，两处序号均通过 `report_intents_task_id_unique (task_id=?)` |
| 删除 | `SEARCH reports USING COVERING INDEX reports_delete_due (delete_due<?)`，租约及退避按主键；积压聚合扫描删除部分索引 |
| 历史与概览 | `reports_task_parent`、`submissions_report_version`、`reports_owner_year_agent` 和 `tasks_active_report_agent`，无逐任务额外网络查询 |

**预检成本**。同一合成 0006 库开启 query_only，交替执行审计版及本轮检查器各三次，取耗时中位数。下表为本地 SQL 回调数量，未包含就绪检查另读登记及目录的两次调用。

| 规模 | 分布 | 原 ms | 现 ms | 原调用 | 现调用 | 最新指针 SQL ms |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 单 | 18 | 20 | 29 | 31 | 0.09 |
| 100 | 多 | 37 | 40 | 45 | 47 | 0.14 |
| 500 | 单 | 81 | 83 | 83 | 85 | 0.38 |
| 500 | 多 | 180 | 169 | 161 | 163 | 0.61 |
| 1000 | 单 | 156 | 160 | 150 | 152 | 0.76 |
| 1000 | 多 | 343 | 412 | 307 | 309 | 1.22 |
| 10000 | 混合 | 2334 | 2311 | 2147 | 2149 | 11.18 |

每组固定增加两次调用，包含最新任务聚合与版本范围检查。10,000 份时最新指针检查约 11 ms，未新增逐报告客户端请求。1,000 多版本组总时长上浮，测试期间另有构建负载，不承诺固定加速比例。删除正常路径首窗最多 10 行，单次最多处理 5 页。双故障可能另读 10 行，窗口函数需遍历到期部分索引，积压指标亦随待删规模增长。数据库读取行数和 Worker 收到的行数不同。没有推算生产 D1 时长、账单或故障期间的完成上界。

## 13. Full Automated Test Results

两处均实际执行下表。套件有重叠，不将子集加到总数。全量比审计基线新增 11 项，未跳过用例或降低验收标准。

| 命令 | 工作树 | 干净目录 |
| --- | --- | --- |
| `pnpm run test:unit` | 414/414 | 414/414 |
| `pnpm run test:collector` | 61/61 | 61/61 |
| `pnpm run test:wrapped` | 193/193 | 193/193 |
| `pnpm run typecheck`、`pnpm run typecheck:collector` | PASS | PASS |
| `pnpm run lint`、`pnpm run registry:check` | PASS，9 组件 | PASS，9 组件 |
| `node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs` | PASS，4 向量 | PASS，4 向量 |
| `pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts`、`pnpm run db:check` | PASS | PASS |
| `pnpm exec wrangler types .wrangler/types/wrapped.d.ts --config wrangler.home.jsonc --env-interface WrappedEnv` | PASS | PASS |
| `pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit`、同目录 `tsconfig.server.json` | PASS | PASS |
| `pnpm run build`、`pnpm run build:home` | PASS | PASS |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | PASS | PASS |
| `pnpm run check:release:home`、`pnpm run db:benchmark:home` | PASS | PASS |
| `git diff --check` | PASS | 源码归档无 .git，逐文件复核清单 |

原有四产品隔离、单来源、可靠性、Schema、凭证过期和轮换、用户确认、提交幂等、版本、寄语、队列重试、删除、身份隔离、权限拒绝、轮询与历史兼容测试继续通过。新增 4 项正式读适配器、发布和指针测试，5 项租约与调度测试，2 项客户端与 Prompt 测试。扩展已有 Owner 请求边界测试。

## 14. Clean Installation & Release Build

- 将冻结候选解压到独立临时目录，隔离 HOME、工具 PATH、包存储副本、node_modules 与构建目录。关闭共享虚拟存储和副作用缓存，使用本机已有 pnpm 元数据缓存和离线包副本。`pnpm install --frozen-lockfile` 安装 947 包，下载 0，校验 34,510 个文件，14.8 秒。未测试从空网络缓存重新下载。
- 首次 no-bundle 冒烟暴露模块目录包含邻近静态文本的问题。最终把 Worker 单独放入 code/，ASSETS、源映射、临时本地配置和 D1 状态均在模块根之外。重新冻结并全量复跑。最终发布检查打包和 no-bundle 两次 dry-run 各为 2,720.43 KiB，压缩后独立目录 604.82 KiB、工作树 604.87 KiB。独立构建可产生不同字节，正式入口在同一轮内复用冒烟通过的包。
- `dist/home` 核对 71 份公开文件与 `_headers`。本地 HTTP 实测 44 项版本资源长期 immutable，latest.json 和 26 项稳定资源按现有更新策略，校验字节、Skill 与 Collector 固定摘要、示例报告、Nitro 回退与排除路径。5 个 HTML 与 8 个未认证 API 响应均 private, no-store，匿名报告及寄语访问被拒。未向公开目录引入开发路由、测试夹具或密钥。
- 根构建仍有 `server/api/billing/history.get.ts:48` 的 ES2019 BigInt 警告，命令退出 0。本轮未调整根模板计费功能。未验证生产边缘缓存。

## 15. Browser Regression Results

本地 Chromium 149.0.7827.55，桌面 1366×900 和触摸模拟 390×844。临时测试副本注入合成身份、剪贴板及受控 HTTP 响应，服务链路另接真实任务、上传、消费和读取代码及隔离数据库。测试插件不在交付源码或发布目录中。

| 场景 | 实测 |
| --- | --- |
| 未登录与同页登录 | 两种视口逐个选择 Claude、Grok、Antigravity、Codex，Collect Only 不含凭证，写请求 0。刷新后注入登录，点击前仍 0，Codex Upload Only 点击后 1 |
| 已登录直达 | 两端 Full Workflow 各 1 个任务。与上述 Upload Only 合计 4 条 Codex 合成贯通流程，提交均 202、消费 ack、Ready，重复提交 202，队列发送数仍 1 |
| 阅读与下载 | 每条流程首次打开读正文 1 次，完成翻页和下载。4 张 PNG 均 1600×4344、6,974,915 字节 |
| My Wrapped | 延迟 750 ms、2.4 秒、空态、失败重试、Legacy 5 项进度、无重新生成、确认删除与兄弟报告保留均通过 |
| 弱网及撤权 | 第二页经过 503、离线、500/502/504、429、超时恢复，正文总计 1 次，404 清理。正常动画中 503 只开封一次，仍在第二页，桌面 401、移动 403 均撤权 |
| 同源多标签 | `scripts/home/check-envelope-tabs.mjs` 实测 6.6 秒两标签/三标签/不同账户/回退请求 3/4/4/4，11.7 秒累计 4/5/6/6。关闭或隐藏负责人后累计 5/6，接管成功。Ready 逐页复验、终态停止、断线恢复、退出、换号与跨页删除均通过 |

浏览器模拟身份不能验证真实 OAuth 和生产会话。真实服务测试使用合成统计，未采集个人编程历史。下载和页面交互已验证，不代表所有物理设备的显示与保存权限。

## 16. Production Read-Only Verification

仅用已有授权在受控进程内执行正式只读入口。沿用审计的 0000–0005 登记基线，本轮就绪命令核验目标、登记前缀及实际结构，在完整性检查后以缺迁移退出。未读取或写出用户可识别明细到报告，未导出正文。

| 命令 | 退出码 | 聚合结果 | 解释 |
| --- | --- | --- | --- |
| `pnpm run db:preflight:home --remote` | 0 | reports 3、versions 2、letters 4、errors {} | 历史预检通过 |
| `pnpm run db:readiness:home --remote` | 1 | 同上，MIGRATION_REQUIRED | 拦截正确，生产尚不具备发布条件 |

上述结论只覆盖取样时点。未运行生产迁移和正式部署，未改动 Cloudflare 配置、触发器或队列。D1 只读查询经 [D1 Query API](https://developers.cloudflare.com/api/d1/methods/query/) 发送，操作说明另参见 [Wrangler 命令](https://developers.cloudflare.com/workers/wrangler/commands/)及 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)。实际恢复窗口及权限需在切换前核实。

## 17. Changed Files

按此前候选清单逐文件比对，排除原先已有的审计报告。本轮 15 个源码、测试与操作文档文件，另新增本报告。完整工作树还含此前阶段的变更。

| 范围 | 路径 |
| --- | --- |
| 命令与发布 | `package.json`、`scripts/home/check-release.mjs`、新增 `scripts/home/release-gate.mjs` |
| 预检与迁移保护 | `scripts/home/migrate.mjs`、`scripts/home/preflight.mjs` |
| 删除 | `scripts/home/report-deletion.ts` |
| 版本恢复 | `scripts/home/server/services/endpoint.ts`、`app/composables/usePromptTask.ts`、`app/constants/prompt.ts` |
| 回归 | 新增 `scripts/wrapped-release-gate.test.ts`、`scripts/wrapped-report-deletion.test.ts`、`scripts/wrapped-owner-boundary.test.ts`、`scripts/wrapped-prompt.test.ts` |
| 说明 | `README.md`、`scripts/home/guarded-migrations/README.md` |
| 开发报告 | `docs/stage-07.RC.F-consolidated-release-candidate-fixes-report.md` |

无迁移文件、依赖、锁文件、Worker 基础设施、队列参数、登录或支付架构、V1 Schema、统计规则、Skill、Collector、Letter Prompt、页面视觉与动画变更。仅更新任务恢复信息及统计 Prompt 的失败处理提示。

## 18. Remaining Risks & Unverified Items

1. 维护窗口前重新核对目标、发布包、登记、备份恢复点和旧版本。需真实暂停所有写入入口、旧请求、人工写、Cron 与队列消费并复核稳定性。脚本声明与只读预检均不提供跨系统写锁。并行发布、直接使用 Wrangler、外部控制台操作需通过权限管理约束。
2. 生产缺 0006。若后续另获授权，先按 [README](../README.md#wrapped-发布顺序) 和[审计切换清单](stage-07-final-release-readiness-review.md)操作，仅应用待执行版本，迁移后再验结构、数据、删除状态和就绪。不得重放 0004/0005。Worker 回退不会还原数据库或队列。
3. 部分故障期间轮转依赖 Cron 持续推进，极端积压与连续全库不可用仍需监控。旧页面须公告刷新。没有独立删除对账依据时禁止恢复后开放私人访问。
4. RC-007、RC-008 仍待产品签核和受控环境证据。未验证真实 Cloudflare 限流、D1 耗时、队列投递、物理设备、多浏览器、生产缓存与真实恢复点回放。

## 19. Final Acceptance

| 维度 | 结论 |
| --- | --- |
| 六项已确认技术缺陷 | PASS / RESOLVED |
| 数据安全 | PASS，覆盖历史完整性、撤权和隔离恢复 |
| 数据库迁移程序 | PASS，本地 D1、SQLite、正式远端只读入口 |
| 删除可靠性 | PASS，含领取和退避双故障 |
| 跨版本兼容性 | PASS，拒绝含糊意图，保留已合法入队任务 |
| 性能与成本回归 | PASS，本地测量及查询计划 |
| 工程发布门禁 | PASS，两处安装及本地制品复验 |
| 生产数据库当前就绪状态 | **MIGRATION REQUIRED** |
| 产品决策 | **PENDING** |
| 真实外部环境覆盖 | **PARTIAL** |

**Stage 07.RC.F = PASS — READY FOR FINAL RE-REVIEW**。可以进入候选复审。当前生产发布继续阻断。

## 20. Recommended Next Stage

进入 **Stage 07.RC.V — Final Release Candidate Verification**。固定包含未跟踪新文件的可交付版本，复跑六项反例与正式只读门禁，取得产品决定和同构环境登录、真机、队列、停写及删除保护恢复证据。待单独授权后再安排生产维护窗口。
