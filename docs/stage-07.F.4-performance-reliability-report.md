# Stage 07.F.4 — Performance & Reliability Hardening

2026-12-24 · CodeToken Wrapped · **本地候选 PASS**

| 缺陷 | 结论 | 直接证据 |
| --- | --- | --- |
| F06 · Owner 写入 | **RESOLVED / PASS** | 7 类写操作共用入口。429 零次拉取，流式超限当块取消，零次解析、零次 D1 业务调用 |
| F10 · 多标签轮询 | **RESOLVED / PASS** | 同账号同任务三页、两轮常规 GET 从 6 次减到 2 次。含每页首读，总计 9 → 5 次。各页独立确认 Ready |
| F15 · 归属回填 | **RESOLVED / PASS（尚未执行 0004 的升级路径）** | 7 组执行计划均从相关全表扫描变为按 report_id 查索引。10,000 份混合报告的完整 0004+0005 由 40,927.30 降到 1,577.47 ms。已执行库跳过该优化 |

## 1. 基线与范围

对照 [Final Review](./stage-07-final-review.md)、[F.1](./stage-07.F.1-data-safety-deletion-reliability-report.md)、[早期 Owner 边界修复](./stage-07.F.2-build-cache-owner-boundary-report.md)、[F.2](./stage-07.F.2-decoupled-collection-upload-report.md) 和 [F.3](./stage-07.F.3-build-release-gate-report.md)。入口检查时 main 与 origin/main 同步，HEAD 为 `b7ad628dd8fea36560867eee03becea5b7e19f3b`，47 个已跟踪文件修改、22 个未跟踪条目，无暂存。保留原工作树，单独检出 HEAD 不包含这些阶段的全部成果。改动前 `pnpm run test:unit` 393/393，零跳过。

本轮使用 Node 24.19.0、SQLite 3.53.3、pnpm 11.25.0（项目声明 11.24.0）、Wrangler 4.114.0。未变更依赖、锁文件、Worker 配额、生产 SQL、V1、采集及上传模式、统计规则、登录支付、报告 UI 或动画。F03、F07、F13、F16 留在本轮范围外。

## 2. F06 · 在读流前完成请求头检查与用户限流

原审查发现 H3 先读完整正文再限流，Nitro 的适配器还可能提前缓冲写请求。进入 F.4 时，[Worker](../scripts/home/worker.ts#L10) 已先分流两种凭证提交，[forNitro](../scripts/home/owner-request.ts#L7) 用无正文的请求交给 Nitro，把原始流保留在本次请求的非枚举 Symbol 上。[Owner 入口](../scripts/home/server/services/endpoint.ts#L25) 已在读流前限流，但声明长度检查仍在扣额度之后。本轮把它移到请求头阶段，声明和流式上限共用一个常量。

1. Clerk session 和用户 ID → 路由参数 → 固定 Origin → JSON 类型 → 原始请求及声明长度。非数字长度 400，声明超过 1,024 字节即 413。
2. 使用现有 [TASK_MUTATE](../wrangler.home.jsonc#L46)，每用户每 60 秒 10 次。超额返回 429 和 Retry-After 60。读请求仍用 TASK_READ。检查 D1 绑定是否可用不会发起查询。
3. [readJson](../scripts/home/request.ts#L10) 使用固定 1,024 字节缓冲区，逐块检查实际字节数。恰好填满时仍需辨别 EOF 或第一个多余字节。超限块不写入缓冲区，立即取消流，不继续拉取。底层可一次交付大块，1,024 指应用累计保存的正文上限。
4. 通过后才严格解码 UTF-8、解析 JSON、验证业务字段和执行数据库操作。失败沿用 `{ success: false, data: null, code }` 和 private, no-store。

[入口回归](../scripts/wrapped-owner-boundary.test.ts#L7) 覆盖 401、403、429 均不拉取，非法 JSON、非法 UTF-8 和危险键返回 400，恰好 1,024 字节的有效创建返回 201。1,022 字节接三字节汉字时第二块即取消。[新增逐操作测试](../scripts/wrapped-owner-boundary.test.ts#L87) 覆盖创建/重生成共用的 create、reissue、cancel、createLetter、renewLetter、replaceLetter、deleteReport。声明无效或过大即使配额耗尽也先返回 400/413，未扣额度。无长度、少报为 1、声明 1,024 三种情况下，实际流均在 1,024 + 1 字节的第二次拉取时取消，第三块未读。解析探针和 prepare/batch 探针均无调用。

## 3. F10 · 每账号、每任务一个常规轮询者

旧 Web Lock 仅覆盖单次读取，每页都保留自己的下一次定时器。现在[个人报告页](../app/pages/report/%5Byear%5D.vue#L65) 仅增加传入原有 Clerk userId 响应式引用。[每页首读](../app/composables/useEnvelopeTask.ts#L109) 仍通过同源、no-store 的 Owner GET 验证任务。仅验证成功且处于等待态的普通任务加入协调。指定历史版本继续走原有独立验证。

- [协调逻辑](../app/utils/envelope-poll.ts#L16) 用账号和 Task ID 数组的 SHA-256 作为锁与频道的作用域。锁覆盖等待循环。只有持锁页安排 5/15/30 秒抖动定时器，其他页排队。频道只传白名单内的等待状态及重试时间，或单独的 `recheck` 通知。频道名不含明文用户 ID、任务 ID 或会话。
- [状态更新](../app/composables/useEnvelopeTask.ts#L170) 沿用超时、网络重试及 Retry-After。跟随页不从广播设置 confirmed。终态通知只触发各页重新请求，Ready 必须来自本页通过校验的服务端结果，拆信仍有额外确认。无会话令牌、提交凭证、报告正文、报告键或寄语进入轮询广播。
- [页面离开、切换任务或身份](../app/composables/useEnvelopeTask.ts#L208) 取消定时、进行中的请求和锁等待，关闭频道。持锁页隐藏或销毁会释放锁，关闭标签由浏览器释放。下一可见等待页接管，恢复前台重新鉴权。协调能力缺失或取得锁失败则使用各页本地定时器。无需持久租约或新增服务。

### 同源 Chromium 实测

[浏览器回归](../scripts/home/check-envelope-tabs.mjs) 使用 Playwright 和 Chromium 149.0.7827.55 的不同真实页面，同一回环 HTTP 服务打包实际 Vue composable，按任务统计服务端收到的 GET。会话、任务和响应为合成数据。各页面可见，使用真实计时、Web Locks、BroadcastChannel。首读完成后开始计时。对照在临时副本用改造前的 useEnvelopeTask.ts（与 HEAD 一致）运行 `node scripts/home/check-envelope-tabs.mjs --baseline`，候选去掉该参数。测试主机提供 Playwright 和 Chromium，可用 NODE_PATH 与 CHROMIUM_PATH 指定，项目未新增浏览器依赖。

| 同时打开 | 每组首读 | 6.6 秒总 GET，前 → 后 | 11.7 秒总 GET，前 → 后 | 两轮常规 GET，前 → 后 |
| --- | ---: | ---: | ---: | ---: |
| 任务 A 两页 | 2 | 4 → 3 | 6 → 4 | 4 → 2 |
| 同账号另一任务 B 三页 | 3 | 6 → 4 | 9 → 5 | 6 → 2 |
| 任务 C 两个不同账号 | 2 | 4 → 4 | 6 → 6 | 4 → 4 |
| 任务 D 两页禁用 BroadcastChannel | 2 | 4 → 4 | 6 → 6 | 4 → 4 |

A、B 同时独立推进。实际关闭 A 持锁页、将 B 持锁页的 visible 输入切为后台，累计分别从 4、5 增至 5、6，其余可见页获得 processing。恢复 B 前台增加一次首读，Ready 再增加 3 次独立复核，总数 10，之后观察 6.1 秒不再增长。伪造 Ready 未解锁。A 模拟断连后进入 retry，恢复连接后到达 Ready。C 两页退出后保持 6 次，其中一页改为新账号登录只增加 1 次，另一页仍退出。另有[单元回归](../scripts/wrapped-envelope-poll.test.ts) 覆盖排队取消、接管、跨账号与任务隔离、缺少 Web Locks 和拒绝加锁。

## 4. F15 · 已发布 SQL 和待执行计划

本轮仅对 WRAPPED_DB 主库的 d1_migrations 执行文件名 SELECT。0004、0005 均已登记，rows_read=6，rows_written=0，changed_db=false。迁移登记只能核实名称。以下本地文件 SHA-256 与 F.1 一致，未修改、重放或补做远端迁移。

- [0004](../scripts/home/drizzle/0004_single_agent_reports.sql) `4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e`
- [0005](../scripts/home/drizzle/0005_report_deletion.sql) `5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea`

原 0004 先从任务填充 report_id、report_version，再对每份候选报告核实已存正文，此时按 report_id 的部分索引尚未创建。保留 F.1 [indexedBackfill](../scripts/home/migrate.mjs#L16)，只在未应用 0004 的临时执行计划中，把已有的 `submissions_report_version(report_id,version) WHERE report_json IS NOT NULL` 移到首次填充后、归属判断前。这样第一次写回不需要逐行维护新索引，后续只定位相关的已保存版本。分类谓词、JSON 证据验证和最终索引定义不变。无需运行时新表。

[正式门禁](../scripts/home/migrate.mjs#L46) 仍检查停写声明、迁移登记顺序、[只读历史预检](../scripts/home/preflight.mjs) 和执行后登记。已应用库只选择待执行步骤。停写声明本身不能锁住写入，生产切换时必须覆盖请求、队列消费者、Cron 和手工写入，直至迁移与复核结束。

### EXPLAIN QUERY PLAN

[基准](../scripts/home/migration-benchmark.mjs#L150) 对每个数据集、两种顺序分别在两条语句实际运行前的结构上取完整计划，回滚后独立计时。各规模与各自的首组完整计划逐行相等。以下节选保留区分单次写回与重复扫描的节点，完整计划由 `pnpm run db:benchmark:home` 输出。

```text
report_id UPDATE，前后相同
SCAN report_submissions
CORRELATED SCALAR SUBQUERY 1
SEARCH report_tasks USING INDEX sqlite_autoindex_report_tasks_1 (id=?)

归属 UPDATE，共同部分
MATERIALIZE candidates
SCAN report_tasks USING INDEX tasks_report_created
USE TEMP B-TREE FOR count(DISTINCT)
SCAN c
SEARCH r USING INDEX sqlite_autoindex_reports_1 (id=?)
CORRELATED SCALAR SUBQUERY 8
SEARCH l USING COVERING INDEX letter_task_slot (report_id=?)

原归属判断
CORRELATED SCALAR SUBQUERY 16
SCAN report_submissions

待执行计划
CORRELATED SCALAR SUBQUERY 16
SEARCH report_submissions USING INDEX submissions_report_version (report_id=?)
```

关联填充需要写每一条提交，只线性遍历一次，内层按任务主键定位。优化消除的是归属判断对每份候选重复做的提交表扫描。JSON 虚表仍核实来源、统计和覆盖证据。

### 合成基准

每格均为原顺序 → 索引前移，单位 ms。完整耗时覆盖 0004 和 0005 各自从 BEGIN 至 COMMIT 的全部 SQL，含索引、约束和触发器。另列 0004 和两个关键语句。数据生成、前后预检、EXPLAIN、快照比较及无关的 0006 单独执行，不计入 SQL 耗时。表内为最终一次本地内存 SQLite 运行，未设时间阈值，不能据此推算生产 D1 时长。

| 报告及版本 | 完整 0004+0005 | 0004 | report_id 写回 | 归属 UPDATE |
| --- | ---: | ---: | ---: | ---: |
| 100 单 | 5.93 → 4.74 | 5.36 → 4.18 | 0.11 → 0.10 | 4.08 → 2.88 |
| 100 多 | 8.02 → 6.51 | 7.36 → 5.78 | 0.30 → 0.28 | 4.82 → 3.29 |
| 500 单 | 50.91 → 19.05 | 49.92 → 18.08 | 0.50 → 0.51 | 46.41 → 14.76 |
| 500 多 | 71.11 → 34.58 | 69.46 → 33.14 | 1.48 → 1.45 | 50.59 → 14.53 |
| 1000 单 | 162.08 → 38.17 | 160.68 → 36.65 | 1.00 → 1.60 | 154.83 → 29.31 |
| 1000 多 | 337.90 → 95.90 | 335.25 → 93.39 | 3.23 → 3.22 | 271.65 → 29.62 |
| 10000 混合 | 40927.30 → 1577.47 | 40911.74 → 1562.07 | 35.76 → 28.57 | 39558.67 → 284.90 |

[合成数据](../scripts/home/migration-benchmark.mjs#L19) 单版本每份有一个已存版本。多版本每份有两个已存版本、一条排队统计、一封已保存寄语和一条排队寄语，其中一半报告含历史 All。混合组有一半单版本、一半多版本。下表六表依次为 reports、report_tasks、report_intents、report_submissions、letter_tasks、report_letters。单元格为两种执行顺序迁移前后均相同的实测行数。

| 报告及版本 | 六表行数 | 已存版本 / 在途统计 | 已存信 / 在途信 | 归属 Codex / Legacy |
| --- | --- | ---: | ---: | ---: |
| 100 单 | 100 / 100 / 100 / 100 / 0 / 0 | 100 / 0 | 0 / 0 | 100 / 0 |
| 100 多 | 100 / 300 / 300 / 300 / 200 / 100 | 200 / 100 | 100 / 100 | 50 / 50 |
| 500 单 | 500 / 500 / 500 / 500 / 0 / 0 | 500 / 0 | 0 / 0 | 500 / 0 |
| 500 多 | 500 / 1500 / 1500 / 1500 / 1000 / 500 | 1000 / 500 | 500 / 500 | 250 / 250 |
| 1000 单 | 1000 / 1000 / 1000 / 1000 / 0 / 0 | 1000 / 0 | 0 / 0 | 1000 / 0 |
| 1000 多 | 1000 / 3000 / 3000 / 3000 / 2000 / 1000 | 2000 / 1000 | 1000 / 1000 | 500 / 500 |
| 10000 混合 | 10000 / 20000 / 20000 / 20000 / 10000 / 5000 | 15000 / 5000 | 5000 / 5000 | 7500 / 2500 |

- [逐项比较](../scripts/home/migration-benchmark.mjs#L68) 固定原始列集合及 rowid 顺序，流式计算每表行数与 SHA-256。两套初始快照一致，每套迁移后都与原快照一致。覆盖 Report ID、Share ID、用户归属、原版本与当前指针、正文原字符串、摘要、上传回执、寄语关联、意图顺序及在途任务。另按行核对新增的 report_id、report_version、latest_task_id、agent 和 legacy_archived，比较两套归属结果摘要。
- 7 组 × 2 套全部通过迁移前后 query_only 预检，原始摘要、V1、统计一致性和历史 All 兼容规则均保留。每组两边 27 个索引目录项的名称及 SQL 相同，foreign_key_check 无结果，integrity_check 均为 ok。
- [故障回归](../scripts/wrapped-preflight.test.ts#L93) 在 0004 最后一个触发器制造名称冲突，回滚后完整 sqlite_schema、六表内容和迁移登记均与原快照一致。原损坏正文阻止迁移用例继续通过。
- **Wrangler 本地 D1**。先用 `node scripts/home/migrate.mjs --init-local` 在独立空库执行 0000–0006，再以只读方式执行本地预检、外键和完整性检查，均通过。另在临时本地配置向 0003 样本库写入 8 份合成报告。在临时测试副本的 0004 末尾重复创建最终触发器，Wrangler 实际报错，登记保持 4 项，结构及六表原列不变。恢复正确的待执行计划，重新通过预检后应用 3 项，登记变为 7 项。失败前、回滚后、重试后均通过 8 份报告、12 个版本、4 封寄语预检和外键检查。最终为 6 Codex、2 Legacy。没有对线上做故障注入。

## 5. 本阶段文件清单

| 文件 | 本次改动 |
| --- | --- |
| `scripts/home/server/services/endpoint.ts` | 长度校验前移、统一大小常量 |
| `scripts/wrapped-owner-boundary.test.ts` | 七类写入调用次序及流式拒绝 |
| `app/composables/useEnvelopeTask.ts` | 协调轮询、身份与可见性清理、终态复核 |
| `app/pages/report/[year].vue` | 只补传现有账号引用 |
| `app/utils/envelope-poll.ts` | 新增锁和频道协调 |
| `scripts/wrapped-envelope-poll.test.ts` | 新增选举、隔离、安全及回退回归 |
| `scripts/home/check-envelope-tabs.mjs` | 新增多页真实 HTTP 对照 |
| `scripts/home/migration-benchmark.mjs` | 七组 SQL 计时、计划、历史快照和预检 |
| `scripts/wrapped-preflight.test.ts` | 归属分类、在途记录及失败回滚 |
| `docs/stage-07.F.4-performance-reliability-report.md` | 本报告 |

## 6. 自动化与发布门禁

| 验收项 | 本次结果 |
| --- | --- |
| `pnpm run test:unit` | PASS，398/398，36 suites，新增 5 项 |
| `pnpm run test:collector`、`pnpm run test:wrapped` | PASS，61/61、177/177，均包含于全量覆盖，零跳过 |
| `pnpm run typecheck`、`pnpm run typecheck:collector` | PASS |
| `pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit` 及同命令换用 tsconfig.server.json | PASS |
| `pnpm run db:check`、`pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts` | PASS |
| `pnpm run registry:check`、`git diff --check` | PASS，注册表 9 项 |
| `node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs` | PASS，4 组合成向量，V1 SHA-256 保持 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| `pnpm run lint` | 首次发现新测试的两个 void 泛型问题，改用布尔完成信号后原命令 PASS |
| `pnpm run build`、`pnpm run build:home` | PASS，根 SSR 和 Home 均成功 |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | PASS，2713.60 KiB，gzip 603.02 KiB，dry-run 后退出 |
| `pnpm run check:release:home` | PASS，串行覆盖上述 lint、两套构建和 dry-run，再验证最终产物与本地 HTTP。Skill 2.2.0、Collector 1.2.0、网站摘要一致。44 个版本化资源、latest.json、26 个稳定资源，5 个 HTML 和 8 个未授权 API 的缓存检查均通过 |

## 7. 验证边界

本轮在现有依赖上复跑发布门禁，未再次从空目录安装。构建保留插件耗时和根应用 billing/history 的 BigInt 与 ES2019 目标警告。本地 Wrangler 未自动触发定时任务。F06 的流式断言使用真实 Request 和服务入口，认证与限流由测试替身提供。早期报告中 Wrangler dev 代理在分块 413 后断连的问题本轮未重新定位。真实 Clerk、多浏览器兼容性、操作系统实际冻结标签页、生产网络和缓存效果仍待验证。浏览器后台场景驱动可见性输入，关闭场景实际关闭页面。未执行生产部署、生产迁移、生产数据修改或性能压测。
