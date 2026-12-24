# Stage 07.F + 07.V.1 — Final Release Readiness Review

2026-12-24 · CodeToken Wrapped V1 · 独立审计 · **FIX REQUIRED**

## 1. Executive Summary

**暂不批准生产迁移或部署。** F01–F16 按原缺陷在候选上的可复现条件逐项测试，14 项 PASS，F12、F14 FAIL。没有发现已证实的 P0。以下三项直接决定发布顺序。

1. **正式远端预检必然中断（RC-001）。** 本地预检和测试注入的查询函数绕开了正式读适配器。用正式只读命令复验返回 1。独立只读复核生产数据得到 3 份报告、2 个保存版本、4 封寄语、现有校验项 0 异常。该结果不能代替正式门禁。
2. **当前生产只到 0005，候选删除依赖 0006（RC-002）。** 隔离库上先换 Worker 会使删除报缺列，定时清理也无法取数。`deploy:home` 可独立执行，当前没有阻止这种顺序的程序检查。线上不需要重跑 0004、0005。
3. **删除恢复仍可饥饿（RC-003）。** 清理页执行失败后能轮转。若前五份持续在获取租约时失败，第六份连续五轮仍未清理。另有任务指针漏检、切版兼容和操作说明问题，见第 15 节。

干净安装和指定工程命令均已成功复跑。浏览器贯通了合成身份、实际任务及上传服务、本地队列替身、消费和下载。真实 Clerk 登录与退出、线上写链路、物理设备及切换演练仍缺证据。未读取私人 Coding 历史，未向生产发起故障、写入、压测、迁移或部署。仓库只新增本报告，未提交或推送。

## 2. Release Candidate Baseline

以 `AGENTS.md`、README、Stage 06.F/06.V、Stage 07 Final Review、07.R.1–R.3、07.L.1、07.F.1–F.5（含两份 F.2 文档）为检查清单。结论依据冻结源码、实际命令、浏览器和只读盘点。以本次指定的 F.2 采集拆分、F.3 工程、F.4 性能、F.5 体验划分复验。

| 项目 | 实测基线 |
|---|---|
| Git | `main`，HEAD、`origin/main` 与 GitHub `webszy/codetoken-wrapped@main` 均为 `b7ad628dd8fea36560867eee03becea5b7e19f3b`。未据此推断线上二进制来源 |
| 候选与远端差异 | 无暂存，53 个已跟踪修改，+1,574 / −401，另有 26 个候选新文件。未跟踪 `.openidea/` 为本地工具目录，排除。仅检出 HEAD 会缺少 0006、远端门禁、轮询工具及测试等 |
| 冻结方式 | 审计报告写入前提取 `git ls-files --cached --others --exclude-standard`，排除上述目录，C 排序，398 个已跟踪 + 26 个新增，共 424。每个相对路径运行 `shasum -a 256`，按序组成 manifest。源快照与安装、浏览器副本分开 |
| 临时证据 | `/private/tmp/wrapped-rc.Sq5oAj/` 下 `src/`、`files`、`manifest`、`candidate.tar.gz`。可在空目录解包并用 `shasum -a 256 -c /private/tmp/wrapped-rc.Sq5oAj/manifest` 核对。临时目录可能被系统回收，发布前需固化已审候选 |
| pnpm-lock.yaml SHA-256 | `89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a` |
| 清单 SHA-256 | `226a30bc996818c941cbbe864edc14296fc87b3d00728caad8ddce6bdf04ee32` |
| 归档 SHA-256 | `a2a3f978d20217338f7c24a989ed0939d715e0ecee38d63b9b1044d082cc9abe` |
| 工具 | macOS arm64，Node 24.19.0，隔离 pnpm 11.24.0（工作区默认 11.25.0），Nuxt 4.5.2，Nitro 2.13.4，Vite 8.3.1，Vue 3.5.40，Wrangler 4.114.0，Node SQLite 3.53.3，Chromium 149.0.7827.55 |
| D1 | 候选 journal 0000–0006，生产登记 0000–0005。与 HEAD 比较前六个 SQL 无差异。生产登记与结构比对不能证明每个已执行文件逐字节相同 |

| 资源 | 候选版本 | SHA-256 |
|---|---|---|
| `/skill.md` | 2.2.0，175,723 B | `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| 内嵌 Collector | 1.2.0 | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| `/collector/report-v1.schema.json` | V1 1.0.0 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| `/collector/spec.md` | V1 配套规范 | `4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447` |

<details>
<summary>冻结时的修改清单，未跟踪目录按候选文件展开</summary>

```text
分支 main，跟踪 origin/main
 M app/assets/css/report.css
 M app/components/CreatorProjectDock.vue
 M app/components/PromptBar.vue
 M app/components/auth/WrappedAccount.client.vue
 M app/components/marketing/LegalDocument.vue
 M app/composables/useEnvelopeTask.ts
 M app/composables/usePersonalReport.ts
 M app/composables/usePromptTask.ts
 M app/composables/useReportAccess.ts
 M app/composables/useReportLetters.ts
 M app/constants/collector-integrity.ts
 M app/constants/featured-report.ts
 M app/constants/prompt-privacy.ts
 M app/constants/prompt.ts
 M app/content/legal/privacy.ts
 M app/layouts/wrapped.vue
 M app/pages/index.vue
 M app/pages/report/[year].vue
 M app/utils/report/letter-book.ts
 M docs/stage-06-2-report-tasks.md
 M docs/stage-07.R.1-single-agent-report-architecture-report.md
 M nuxt.config.ts
 M package.json
 M pnpm-lock.yaml
 M public/skill.md
 M registry/components.json
 M scripts/build-collector.mjs
 M scripts/check-skill-http.mjs
 M scripts/collector/skill-template.md
 M scripts/collector/skill.test.ts
 M scripts/home/drizzle/meta/_journal.json
 M scripts/home/nuxt.config.ts
 M scripts/home/prepare.mjs
 M scripts/home/report-deletion.ts
 M scripts/home/server/database/schema.ts
 M scripts/home/server/services/endpoint.ts
 M scripts/home/server/services/report-access.ts
 M scripts/home/server/services/report-tasks.ts
 M scripts/home/test-fixture.ts
 M scripts/home/tsconfig.worker.json
 M scripts/home/worker.ts
 M scripts/wrapped-dual-mode.test.ts
 M scripts/wrapped-envelope.test.ts
 M scripts/wrapped-letter-prompt.test.ts
 M scripts/wrapped-prompt.test.ts
 M scripts/wrapped-reliability.test.ts
 M scripts/wrapped-report-access.test.ts
 M scripts/wrapped-report-deletion.test.ts
 M scripts/wrapped-report-tasks.test.ts
 M scripts/wrapped-single-agent-migration.test.ts
 M scripts/wrapped-single-agent-scope.test.ts
 M scripts/wrapped-upload.test.ts
 M wrangler.home.jsonc
?? app/assets/css/wrapped-sign-in.css
?? app/components/marketing/LegalLinks.vue
?? app/composables/useCollectionPrompt.ts
?? app/constants/report-review.ts
?? app/utils/envelope-poll.ts
?? docs/design-system/marketing-legal-links.md
?? docs/stage-07.F.1-data-safety-deletion-reliability-report.md
?? docs/stage-07.F.2-build-cache-owner-boundary-report.md
?? docs/stage-07.F.2-decoupled-collection-upload-report.md
?? docs/stage-07.F.3-build-release-gate-report.md
?? docs/stage-07.F.4-performance-reliability-report.md
?? docs/stage-07.F.5-ux-report-management-fixes-report.md
?? scripts/home/check-cache.mjs
?? scripts/home/check-envelope-tabs.mjs
?? scripts/home/check-release.mjs
?? scripts/home/drizzle/0006_deletion_schedule.sql
?? scripts/home/drizzle/meta/0006_snapshot.json
?? scripts/home/guarded-migrations/README.md
?? scripts/home/migrate.mjs
?? scripts/home/migration-benchmark.mjs
?? scripts/home/owner-request.ts
?? scripts/home/preflight.mjs
?? scripts/home/tsconfig.server.json
?? scripts/wrapped-envelope-poll.test.ts
?? scripts/wrapped-owner-boundary.test.ts
?? scripts/wrapped-preflight.test.ts
```

</details>

## 3. F01–F16 Regression Review

PASS 表示本轮复现条件下该缺陷已排除。线上旧版本、真实身份、容量等单列。FAIL 项即使有成功路径也保留失败结论。

| 编号 | 结论 | 独立证据与定位 |
|---|---|---|
| F01 | PASS | `scripts/home/submission.ts:17–46`。重跑单来源、双适配器及旧 All 五来源测试。缺失、额外来源、范围错配在接收和消费均被拒，合法历史可读 |
| F02 | PASS | `report-access.ts:78–105`。游标分页先取 11 行，返回至多 10 行。新提交不移动下一页边界，实际查询计划见第 7 节 |
| F03 | PASS | `useEnvelopeTask.ts` 和 `usePersonalReport.ts`。已授权第二页经历 503、断线、500/502/504、429、超时仍是同一 DOM，正文 1 次，401/403/404 清空。未验证响应不能开封 |
| F04 | PASS | `scripts/home/prepare.mjs:59–100`。本机最终 ASSETS 实际响应逐一比对 44 个版本化资源，以及 latest 和稳定路径。线上旧头见第 11 节 |
| F05 | PASS | `app/constants/prompt-privacy.ts:1–32`、隐私页及实际复制弹框区分本地处理、统计上传、寄语批准和 Agent 服务商遥测。未承诺外部 Agent 完全离线 |
| F06 | PASS | `owner-request.ts:7–20`、`endpoint.ts:36–74`、`request.ts:10–30`。重跑所有共用写入口，401/403/429 未读流，缺失或伪造长度仍受 1,024 B 限制，超限 413 不解析、不做 D1 业务操作，非法 JSON 400 |
| F07 | PASS | `PromptBar.vue`、`useReportAccess.ts`。750 ms 和 2.4 s 首读显示 Loading，刷新保留旧列表，空态、真实失败和重试分离，取消、迟到及切号不串数据 |
| F08 | PASS | `nuxt.config.ts:27–30` 保留共享依赖绝对路径至 Nitro 打包。两次根 SSR 与 Home 构建均完成，未再报 time/accounting 外部模块错误 |
| F09 | PASS | `package.json:16,56,62` 直接声明 ESLint 10.7.0，与 Nuxt ESLint 1.16.0 一起锁定。独立安装后 `eslint .` 通过 |
| F10 | PASS | `app/utils/envelope-poll.ts:16–55`。真实同源多标签分别首验，后续一轮只增加 1 个请求。关闭、后台、恢复、账号隔离和降级见第 9 节 |
| F11 | PASS | `report-tasks.ts:37–78`。先生成再删、先删再到达、同 Agent 新建、旧 ID 重试和并发创建均复跑。冲突不补建、不返回新凭证 |
| F12 | **FAIL** | `report-deletion.ts:25–71`。原清理页失败、长报告让位和租约丢失恢复通过，新增获取租约前失败反例未通过，见 RC-003 |
| F13 | PASS | `report-access.ts:25–59`。同一归档五来源、最新已终止、完成/删除及兄弟报告测试通过。双视口一次概览呈现五个进度入口，无新增签发能力 |
| F14 | **FAIL** | `migrate.mjs:27–50`、`preflight.mjs:20–22`。坏正文能阻断本地模拟，正式远端适配器连有效库也无法检查。另有指针盲点，见 RC-001、RC-004 |
| F15 | PASS | `migrate.mjs:16–22,54–57`。待执行 0004 计划将索引移至分类之前，七组基准均按报告查找，原记录与分类相同。正式门禁故障归入 F14 |
| F16 | PASS | `app/content/legal/privacy.ts:116–118`。浏览器核对 My Wrapped → Delete → Delete Report、逐份或邮件删除、账号申请、下载文件、备份和 `cycceme@gmail.com` |


## 4. V1 End-to-End Review

### 浏览器与服务的连接方式

两种视口为 1366×900 和 390×844（触摸模拟）。最终 Worker 的独立冒烟用临时本地绑定和示例 Clerk 域名。另在同一快照的开发副本中用测试插件注入 owner 和对话框状态，浏览器请求由 Playwright 转给 `createTask / getTask / getReportBody`，使用项目 Drizzle + SQLite fixture。系统剪贴板替换成内存接收器，外部请求被拦截。另一组弱网和管理测试直接返回合成 API 数据。开发分支与生产条件渲染存在差异，不能用注入状态证明真实 OAuth 回调可用。

| 验收路径 | 本轮观察 |
|---|---|
| 首页 | 两端可见 Copy Prompt、Sign in 和四个单选项，逐项点击 Claude、Grok、Antigravity、Codex 并经过同意弹框，复制文本匹配所选来源。首页无水平溢出，展开、装饰动画未做逐帧比对。Privacy 和 Terms 可进入 |
| Collect Only | 两端各四次复制，任务 POST 均为 0，未得到凭证。`useCollectionPrompt.ts:17–60` 只在写入成功后保存 agent/year/copiedAt，刷新恢复。`prompt.ts:20–49` 要求保存本地 JSON、呈现摘要并停止。允许匿名获取公开规范 |
| 同标签页续传 | 刷新后设置合成已登录身份，出现 Copy Upload Prompt，未点击时 0 次创建。点击后 1 次创建，短 Prompt 含对应有效任务且无采集脚本。实际文件存在性由 Part 2 校验 |
| 直接登录 | 两端新上下文无采集提示，点击前 0 次创建。一次确认复制 Full Workflow，1 次创建。组件测试另覆盖 Agent/账号切换、并发、剪贴板失败、凭证过期和重签 |
| 统计到下载 | 两个模式 × 两个视口均由测试驱动将合成 Codex JSON 交给真实 `upload` 函数。初次 202，1 条消息，`consume` ack，状态 ready 且是当前版本，再提交 202，消息总数仍为 1。真实读服务返回正文一次，点击开封、逐页到末页、下载 PNG，四次均为 1,600 × 4,344，6,974,915 B |
| My Wrapped | 一次列表读取呈现归档和独立报告。五个旧任务均能定位，历史页返回、确认整份删除后同级报告仍在。2.4 秒刷新保留内容，503 真失败有重试。该组使用合成响应 |
| 阅读及动画 | 无障碍减弱动画模式逐个注入断网、500/502/503/504、429 加 Retry-After 和约 12 秒超时。两端各 17 次状态检查，正文各 1 次，第二页 Your Coding Habits 节点持续连接，404 后移除。正常动画另在打开约 1.1 秒时注入 503，单次开封到第二页，桌面 401、移动 403 后清空 |
| 历史和寄语 | 独立测试覆盖旧版解锁、当前版本替换、四份独立报告各自寄语 Prompt → 实际提交处理 → 消费 → 原文私有回读、迟到寄语和中英文分页。长图浏览器样本为空寄语集合，没有测四封超长寄语在真机上的峰值 |

**证据边界**　浏览器流程使用预制统计输入。采集、审阅、用户拒绝和改文件后的再确认分别执行 `scripts/wrapped-dual-mode.test.ts:64–123,140–末尾` 和 Prompt 测试。文件缺失、坏 JSON、年份/Agent 错误、非规范字节、过期凭证均未获准上传。拒绝时零提交，批准后改文件必须重审，实际发送字节匹配新摘要。没有让外部 Coding Agent 读取用户目录，也没有让真实账号创建报告。

## 5. Data Accuracy

`scripts/collection-spec.mjs` 的四个公开向量和 Schema 检查通过。`wrapped-dual-mode.test.ts` 用独立实现对照官方 Collector，比较时只剔除实现版本标记。四个公开示例的总量依次为 120、95、7、null。无可用观测的本地诊断在服务端被拒。以下均为合成数据。

| 来源 | 同一组跨来源用例总量 | 另验的边界 |
|---|---:|---|
| Codex | 120 | 活跃与归档副本、fork、resume、滚动快照、跨年基线、缓存与推理不重复计数 |
| Claude Code | 95 | 输入 85、输出 10、缓存读取 20、创建 5、推理未知，最长连续 1 天。流式重复、父子归属、矛盾终值 |
| Grok Build CLI | 10 | 多模型拆分与父级不一致、部分缺失、别名冲突、未知维度不伪造为零 |
| Antigravity CLI / IDE | 36 | 两个 SQLite 适配器中的相同响应只计一次。时间冲突、复制顺序、不可解析格式与未检测到分开 |

另核实 session-only、一次请求跨模型、活跃日/连续日、上海跨午夜、按小时和月分布、未知与已测零、无归属项及部分覆盖。旧 All 的 2/8 来源反例和合法 5 来源重跑。Script Mode 与 Agent Mode 在这些规范向量上相符，未推断任意模型都能正确执行自然语言步骤。公开与共享 V1 Schema 字节摘要相同，均与生产一致。

## 6. Privacy & Security

- **身份与隔离**　`scripts/home/server/auth.ts:3–27` 限制 Clerk 授权来源，`server/services/endpoint.ts:36–74` 仅收 session_token，写入检查规范 Origin、JSON、长度、用户配额再读流。`owner-request.ts` 给 Nitro 空壳，原流保存在请求自身。读取按 owner、年份、报告、任务和版本联合限定，匿名 401，异主、错误版本及任务不能取得正文。`report-body.ts:7–22` 取出后再验回执摘要和统计一致性。
- **凭证与确认**　`credential.ts:4–28` 的统计凭证有效 30 分钟，摘要绑定任务、Clerk 用户、年份和产品。只有新建和显式轮换交付明文。复用仅元数据，轮换/取消使旧代失效。寄语另有任务、凭证、版本、作者与内容校验。统计批准、寄语两句批准、公开授权相互独立。文件复核依赖受信 Agent 执行，持有者必须保护剪贴板与会话中的短期凭证，服务端不能证明发生过真人点击。
- **删除**　先撤当前指针、公开标志并标记 deleting，分页删除子记录，最后退役 Report ID 和 Share ID。回放删除前的提交、主队列和 DLQ，或在消费最终 batch 前插入删除，均未恢复报告。旧再生成无法影响同产品新 ID。未清空前返回 deleting 或失败，租约失败仍不可读，完成时限受 RC-003 影响。
- **跨标签页**　锁和频道按账号与任务派生，等待状态、重试期限和重验信号不带私人正文或凭证。Ready 通知仅触发独立认证重验。切号、登出和对应删除通知使已读内容失效，后台标签也覆盖。断网时无法得知另一设备刚发生的撤权，恢复复核后执行真实拒绝。
- **留存与分析**　检查 `usePromptTask.ts:55–89`、`useCollectionPrompt.ts`、`app/plugins/analytics.client.ts:19–54`、`consumer.ts:137–140` 和 Worker 日志。票据保留在组件内存，显式页面事件剥离查询串和片段，消费和清理输出计数。未发现应用主动把报告、寄语或凭证写入这些事件或持久化提示。任务标识仍用于私人阅读 URL，平台访问日志、第三方 SDK 自动事件及留存未取得端到端证据。只读盘点仅保留脱敏结论。

## 7. D1 Migration Review

### 结构和实际执行计划

两套 Drizzle check 通过。Wrangler `--init-local` 全新安装 0000–0006，登记七项，独立 `--check --local` 空库无异常。对照 0006 快照的 7 张业务表逐表检查列名、类型、声明索引名、唯一及部分索引标志，`quick_check=ok`，`foreign_key_check` 零行。手写触发器另以迁移和行为用例检验。截取服务发给 D1 fixture 的原 SQL 与参数，用 Node SQLite 实际执行 `EXPLAIN QUERY PLAN`，关键节点如下。

| 实际路径 | 计划与判断 |
|---|---|
| 历史 | `SEARCH reports USING INDEX reports_task_parent`，`SEARCH s USING INDEX submissions_report_version (report_id=? AND version<?)`，`SCAN p LEFT-JOIN` 仅物化页，寄语计数 `letter_slot(report_id,version)` |
| 概览 | `reports_owner_year_agent(clerk_user_id,year)`，当前版本主键与任务主键查找。归档关联子查询命中 `tasks_active_report_agent(report_id=?)`，仅扫至多 5 个结果。一个 SQL，无逐任务往返，非归档依赖 latest_task_id |
| 删除页 | `tasks_report_created(report_id=?)` 取 16 个任务，`report_submissions_task_id_unique`、`letter_tasks_version`、`report_letters_version` 和 intent 唯一索引定位。外键反查命中子表索引 |
| 恢复 | `SEARCH reports USING COVERING INDEX reports_delete_due (delete_due<?)`。指标查询 `SCAN reports USING INDEX reports_delete_due` 遍历所有 deleting 行。积压大时这项成本随待删除数增长 |
| 0004 关联 | 前后均一次 `SCAN report_submissions`，逐行 `SEARCH report_tasks USING INDEX sqlite_autoindex_report_tasks_1 (id=?)`。对全部旧提交补 report_id 仍需一次遍历 |
| 0004 分类 | 旧 `CORRELATED SCALAR SUBQUERY 16 → SCAN report_submissions`。新 `SEARCH report_submissions USING INDEX submissions_report_version (report_id=?)`。候选集合仍需读任务及 count distinct 临时树 |

### 从旧版本升级与故障恢复

- 未改写 `0004_single_agent_reports.sql:32–86`。仅在尚未登记 0004 时，临时执行计划把原部分索引移动到关联之后、按来源分类之前。0005 增加删除、退役及最新尝试指针，0006 新增开始时间、到期、失败数、租约及部分索引，重建冻结触发器。已有删除的年龄从迁移开始估算下界。
- 本地 Wrangler 单独从 0003 注入 8 份合成历史，应用原 0004、0005。制造 0006 索引同名冲突，实际本地 D1 apply 失败，sqlite_schema 和登记回到原状，仍有六项。清除测试冲突后重跑，仅应用 0006。结果为 6 Codex、2 Legacy，12 个保存版本、4 封寄语。六张原表逐列摘要、外键、integrity_check 和预检一致。另在 SQLite 让一份报告处于 deleting，事务末失败回滚后重试，原行保留，delete_started 已设置。
- 正式读入口失败见 RC-001。直接调用检查器时逐批 100 份报告、8 个版本、32 封寄语，只读核验 JSON、Schema、统计、保存摘要、任务、指针、归属、Share ID 及寄语。将合成 version 11 正文替换为 `{}` 后，digest、schema、letterLink 各报 1。现有测试也覆盖 0004 最后触发器失败回滚。最新任务指针例外见 RC-004。

### 独立复跑迁移基准

`pnpm run db:benchmark:home`，每组各跑一次。单位 ms，左为原始、右为提前建索引。总时间为 0004 + 0005 SQL 事务，不计造数、计划、前后完整预检和 0006。六表行数按 reports / tasks / intents / submissions / letter_tasks / letters 排列，迁移前后相同。分类为 Codex / Legacy。

| 规模 | 总时间 | 关联回填 | 归属分类 | 六表行数 | 保存版本 | 分类 |
|---|---:|---:|---:|---|---:|---:|
| 100 单 | 6.31 → 4.78 | 0.12 → 0.1 | 4.29 → 2.92 | 100/100/100/100/0/0 | 100 | 100/0 |
| 100 多 | 8.39 → 6.28 | 0.3 → 0.29 | 4.92 → 2.98 | 100/300/300/300/200/100 | 200 | 50/50 |
| 500 单 | 50.39 → 19.06 | 0.48 → 0.51 | 46.09 → 14.81 | 500/500/500/500/0/0 | 500 | 500/0 |
| 500 多 | 77.89 → 35.78 | 1.74 → 1.54 | 55.27 → 14.7 | 500/1500/1500/1500/1000/500 | 1000 | 250/250 |
| 1000 单 | 165.71 → 36.15 | 0.98 → 1.08 | 158.12 → 28.58 | 1000/1000/1000/1000/0/0 | 1000 | 1000/0 |
| 1000 多 | 271.5 → 98.35 | 3.36 → 3.25 | 206.69 → 30.68 | 1000/3000/3000/3000/2000/1000 | 2000 | 500/500 |
| 10000 混合 | 45350.13 → 1690.61 | 28.95 → 28.41 | 44040.64 → 297.88 | 10000/20000/20000/20000/10000/5000 | 15000 | 7500/2500 |

七组均通过原列快照、分类摘要、27 个索引对照、关联编号、外键、完整性和前后只读预检。最大组另含 5,000 条待处理统计和 5,000 条待处理寄语。Report ID、Share ID、归属、当前指针、历史正文、摘要、回执和寄语关联无变化。最大组完整 SQL 耗时约缩短至原来的 1/27。**这是本机内存 SQLite 的单次测量**，无法推断 D1 执行时长或超时概率，参见 [D1 平台限制](https://developers.cloudflare.com/d1/platform/limits/)。


## 8. Worker & Queue Reliability

`scripts/home/worker.ts:10–24` 在同一 Worker 提供 fetch、queue、scheduled。两类 Agent submit 单独验证 Bearer，其余交给 Nitro。`upload.ts:18–52` 对 IP、任务、准入分别限流，先鉴权再按实际字节限流读取，条件预留确定派发者。统计上限 110,000 B，队列封装 120,000 B，寄语输入 4,096 B。消息上限低于 [Cloudflare Queues 128 KB 限制](https://developers.cloudflare.com/queues/platform/limits/)。两类上传均对 backlog ≥ 5,000 返回 503，重复内容按回执处理，异内容 409。预留、发送、确认跨服务，需保留失联恢复机制。

本轮 `scripts/wrapped-reliability.test.ts` 的 11 个测试通过，包含 R1–R5 十例及 0003 兼容。覆盖 D1 故障至最后一次投递及死信、DLQ 或 Owner 恢复、超时后迟到成功、重复死信、派发失败后的新意图、寄语轮换与替换、确认丢失、并发更新、无数据拒绝、真零/部分覆盖及旧 intent 晚完成。另跑统计/寄语删除与最终 batch 竞态。`reconcile.ts:6–26` 只标记超过 15 分钟的未决任务，每类至多 20，超时本身不能证明消息已丢。

对照 HEAD，统计/寄语上传、消息模型及 `consumer.ts` 无改动，旧无类型消息有回归。可以推断此次 SQL 新列无需改变队列载荷。尚无线上旧二进制与候选双向投递实测，尤其不能用这一判断放行混合版本 HTTP 请求。候选 Cron 在 0005 上取不到 delete_due，消费与定时入口也会随 Worker 同时换版。

## 9. Performance & Cost

### 实测

- 在本地 Wrangler 最终构建新开 Chromium 上下文，加载后观察 4 秒，拦截 Clerk 测试域和 Google Tag Manager。两端各 38 个同源资源，Resource Timing 的 encodedBodySize 合计 414,247 B，解码 1,184,005 B。26 个 JS 合计编码 256,496 B，HTML 17,458 B，未观测到同源业务 API 请求。排除了外部脚本、响应头和真实登录开销。
- `scripts/home/check-envelope-tabs.mjs` 同源真实 Chromium HTTP 计数如下。独立轮询参照列由本次两页降级实测和每页轮次数推算，原 Review 的双页 6.6 秒基线同为 4。

| 情形 | 6.6 s 累计 | 11.7 s 累计 | 同轮独立轮询参照 |
|---|---:|---:|---|
| 同账号同任务 2 页 | 3 | 4 | 4 / 6 |
| 同账号同任务 3 页 | 4 | 5 | 6 / 9（推算） |
| 分离账号 2 页 | 4 | 6 | 4 / 6 |
| 不支持频道 2 页 | 4 | 6 | 4 / 6 |

关闭和隐藏负责人后的相应累计为 5 和 6，均继续调度。终态每页独立确认后停轮询，断网恢复、退出、切号及隐藏页删除通过。初始认证读不会合并。定时采用 5/15/30 秒档及 Retry-After，避免把多页状态广播当作授权。

### 50,000 PV / 5 分钟模型

- 若全部为冷首页，平均 166.7 PV/s。按本地样本约 190 万次同源资源请求，20.71 GB 编码正文，其中约 0.87 GB 是 HTML。静态 ASSETS 直出，HTML private/no-store，需要约 5 万次动态处理。不能把 190 万当作 Worker 或 D1 次数。复访命中 immutable 后会下降，Clerk、分析脚本、实际内容编码及峰值分布未计。若额外有 1% 下载 Skill，500 次完整未压缩约 87.9 MB。
- 若 1% PV 各提交一份统计，平均 1.67 次/s。若这 500 人又各提交一封信，合计 3.33 次/s。准入配额 60/10 秒的单窗口平均为 6 次/s，突发仍会 429。若 5% 各提交一份统计则为 8.33 次/s，单一计数窗口可能超限。绑定不是全局吞吐保证。2 并发、每批最多 10 条，饱和时理论处理率约 `20 / 平均批耗时秒数`，未取得生产耗时分布。
- 同时 500 个不同活跃任务处于 5 秒档，约 100 次状态读/s，再加首读、重验和用户操作。`TASK_READ` 按用户共享，每人多任务仍会竞争。查询计划显示按索引定位，概览最多 5 份、历史 11 条候选，JSON 提取有解析成本。建任务、预留、确认、消费与多个索引均有写放大。未获取生产每次的计费 rows_read / rows_written、CPU 或账单，不能从返回条数换算账单。
- Cron 每天 144 轮，空转两条对账更新和两条删除查询，约 576 条基础 SQL/日。满负载每轮最多 5 页、每页 16 个任务，Cron 单独理论上限 480 个任务/小时，失败与短页会降低。积压指标会遍历待删除部分索引。优先监控最老等待和失败阶段，暂无证据需要扩容架构。
- 样本图单个 RGBA 全图等价约 26.5 MiB，编码、字体、临时拷贝另计。该数是像素换算，未测浏览器进程峰值。建议保留按需生成和真机大样本验证。

## 10. Build & Release Gates

独立 `run/` 从候选复制，隔离 HOME 和工具 PATH，使用锁定 pnpm 与复制到临时目录的离线包源和索引，无工作树 node_modules 或 Nuxt/Nitro 产物。安装校验 34,510 个文件，947 个包，正常执行 postinstall。本轮未验证从公网重新下载全部包。所有测试保持原断言。

| 本轮命令或检查 | 实际结果 |
|---|---|
| `pnpm install --frozen-lockfile` | PASS，6.8 s |
| `pnpm run test:unit` | PASS，403/403，36 suites，0 skip |
| `pnpm run test:collector` | PASS，61/61，0 skip |
| `pnpm run test:wrapped` | PASS，182/182，0 skip。与全量有重叠，不叠加 |
| `pnpm run typecheck`、`pnpm run typecheck:collector` | PASS / PASS |
| `pnpm run lint`、`pnpm run registry:check` | PASS / PASS，9 个组件 |
| `pnpm run build`、`pnpm run build:home` | PASS / PASS。根构建仍有 billing/history.get.ts:48 目标环境 BigInt 及插件耗时警告，Home 不含支付 API |
| `pnpm run check:release:home` | PASS，重跑 lint、双构建、dry-run 及本地 HTTP 校验。该脚本没有执行远端预检 |
| `pnpm run db:benchmark:home` | PASS，7 组，见第 7 节 |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | PASS，报告的上传包 2,717.02 KiB，gzip 603.90 KiB，dry-run 退出，未发布 |
| `pnpm exec wrangler types .wrangler/types/wrapped.d.ts --config wrangler.home.jsonc --env-interface WrappedEnv` | 初次本地监听 EPERM，获得沙箱授权后原参数重跑成功 |
| `pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit`、同命令 `tsconfig.server.json` | PASS / PASS |
| `pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts`、`pnpm run db:check` | PASS / PASS |
| `node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs`、构建后 HTTP 摘要检查 | PASS，Skill/Collector/Prompt/Schema/spec 一致 |
| `node scripts/home/migrate.mjs --init-local`、本地预检、升级和回滚 | PASS，正式远端只读入口另计 FAIL |
| `node scripts/home/check-envelope-tabs.mjs`、临时 Chromium 脚本 | PASS，范围见第 4、9 节。使用宿主 Playwright 与 Chromium，不依赖工作树应用包 |
| `git diff --check` | PASS，在有 Git 元数据的原工作树执行，原工作树及临时源快照均为 424/424 文件通过摘要复核，状态差异仅为本报告 |

`dist/home` 合计 72 个文件，71 个公开资源和 `_headers`。`prepare.mjs:58–123` 对照文件允许清单、普通文件类型、字节和敏感模式。复核无环境文件、私钥、提交凭证、测试夹具、源码映射、开发路由或额外目录。已构建 Clerk 登录及账户控件。最终本机 GET 对照 44 个版本化资源为 `public, max-age=31536000, immutable`，`latest.json` 为 no-cache，26 个稳定文件包括 Skill、规范和 Schema 为 `public, max-age=0, must-revalidate`。5 个 HTML 和 8 个未授权 API 均为 private, no-store。成功签发响应由中间件与服务测试覆盖，未在生产签发。

## 11. Production Baseline

2026-12-24 只读时间点。使用现有授权查看 Cloudflare 当前部署、版本元数据、域名、调度、队列、D1 登记和聚合。未读取队列消息、输出绑定值或导出私人正文。预检在内存校验需要的历史列，仅记录聚合。各查询并非同一冻结事务，不能作为切换时的最终计数。

| 对象 | 实际观察 |
|---|---|
| Worker | `codetoken-wrapped`，`c4f6e379-5ef4-4e37-a767-32be258c9a5e` 100%，部署时间 2026-12-24 11:44:59 UTC。production 自定义域 `wrapped.codetoken.cloud`，compatibility_date 2026-07-28，nodejs_compat |
| 绑定 | ASSETS 直出、drop-trailing-slash、未命中交 Worker。WRAPPED_DB 标识匹配，REPORT_QUEUE 指向主队列。Clerk 旧别名 NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY 和 CLERK_SECRET_KEY 的类型与 `server/auth.ts:9–12` 兼容，keep_vars 开启，公开页面是 live 模式。未校验生产控制台回调及密钥配对 |
| 速率 | UPLOAD_IP 30/60 s，UPLOAD_TASK 12/60 s，TASK_MUTATE 10/60 s，TASK_READ 60/60 s，UPLOAD_ADMISSION 60/10 s，与候选一致 |
| Cron | `*/10 * * * *`。本次未主动触发 |
| 主队列 | `codetoken-wrapped-submissions`，同 Worker，批 10、并发 2、等待 5 s、重试 3、延迟 30 s，关联下列 DLQ |
| DLQ | `codetoken-wrapped-dead`，批 5、并发 1、等待 5 s、重试 100、延迟 1,800 s。两队列保留 345,600 s，当次 backlog_count 和 backlog_bytes 均为 0。不证明无在途或历史死信 |
| D1 | 登记 0000–0005，排除系统和 journal 后，归一化 sqlite_master 对照本地 0005 的 52/52 个对象匹配。待迁移只有 0006 |
| 数据 | 报告 3，Legacy 3，有 All 任务历史的不同报告 3（同一集合）。保存版本 2，保存寄语 4。统计 awaiting_upload 1 且已过期，queued/processing 0。寄语 awaiting_letter 0、queued/processing 0。deleting 0，退役登记 0 |
| 完整性 | 正式 `--check --remote` 退出 1，未产生有效统计。独立 SELECT 适配器调用相同 preflight，报告/版本/寄语为 3/2/4，错误类别为空。只覆盖检查器已有规则，未执行 apply |

| 匿名 GET | 线上结果 |
|---|---|
| `/`、`/privacy`、`/terms` | 200，private, no-store。首页未见新版 Collect Only 提示，隐私页尚无候选自助删除说明 |
| `/report/WalterAIBuilder` | 404，no-cache。候选本地为 200，切换后需再验 |
| `/skill.md` | 200，2.1.0，167,460 B，SHA-256 `57c231f1a6784fa1248c0cb18b20d6c415a26787d0df6f4090fc889825e21d09`，声明 Collector 1.2.0 摘要同候选 |
| `/collector/report-v1.schema.json`、`/collector/spec.md` | 200，18,108 B 和 32,208 B，实际摘要同第 2 节。以上三个稳定 URL 均为 max-age=0, must-revalidate |
| 首页引用的 `C9n8jPFS.js`、`entry.tuX5DHqT.css` | 200，public, max-age=0, must-revalidate。线上未验证到候选 immutable |
| 概览与任务状态 | 401，private, no-store，未持生产登录态 |


## 12. Migration & Deployment Plan

**建议短维护窗口，以下全部未执行。** 从 0005 / Skill 2.1.0 到 0006 / 2.2.0，HTTP 创建契约、删除租约、Cron、前端资源和公开说明一起切换。`WRAPPED_WRITES_FROZEN=confirmed` 只表达操作员声明，不能锁住任何写入。任一门槛失败即停止，不允许把独立只读脚本接到正式写路径。

1. **准备。** 修复 RC-001 至 RC-004，处理 RC-005 的旧页面提示，完成真实授权预演和产品签核。固定提交、lockfile、构建产物清单、部署目标、Worker 旧版本 ID 及回退包。确认生产没有漂移、维护规则权限可用、D1 恢复窗口及恢复点可读。在隔离环境先演练暂停与恢复。没有可执行的停写手段或删除保护措施则取消窗口。
2. **阻断新写。** 在覆盖自定义域所有入口的已验证边缘维护规则上临时拒绝 API 写方法，含 Owner、统计和寄语 submit、重签、取消、删除，返回可识别维护提示及重试时间。禁止人工写库、旁路域名及并行 CI 发布。保留公开只读页，必要时同时停私人读。记录已经受理的删除，不能把维护期间拒绝的请求显示为成功。
3. **排空并冻结。** 等已接受的 HTTP 写结束，允许原消费者处理已有发送。核对 D1 未完成预留、queued/processing、主队列与 DLQ 的数量和最老消息，等待在执行批次落定。重复取样并对账，延迟重试不明时中止。暂停主队列及 DLQ 的投递，绝不 purge，见 [队列暂停与清除](https://developers.cloudflare.com/queues/configuration/pause-purge/)。暂停定时触发并等待旧执行结束，配置传播可能需要 15 分钟，见 [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)。保留过期的旧 All 等待记录，不续签、不改归属。核实两次快照稳定，确认无后台或人工写。
4. **恢复点和预检。** 在冻结后取得并受控保存 D1 Time Travel bookmark、UTC 时间、迁移清单、行数、删除中和退役标识的受保护核对记录。先确认可恢复范围及隔离恢复流程，参见 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)。用受限执行环境和同一目标身份运行修复后的 `pnpm run db:preflight:home --remote`，只接受退出 0、完整计数和零错误。核对 API 与 Wrangler 实际目标一致。任何新写都使本轮预检失效。
5. **迁移。** 仅在已验证停写后，在受控作业里设置冻结确认，执行 `pnpm run db:migrate:home`。程序内部必须再次检查，预期仅 0006，禁止直接改 migrations_dir 或重放历史 SQL。登记增至 7，重新核对七表、索引、冻结触发器、外键、指针、历史计数、回执及寄语预检。任何偏差维持维护状态。
6. **切换。** 队列仍暂停，避免新旧 Worker 混流。以通过检查的同一构建同步交付 Worker、ASSETS、`_headers`、Skill、Schema 与规范，不在验证后重新生成另一套产物。HTTP、queue、scheduled 属于一个模块，不能假设可独立部署。候选配置自带 Cron，须提前在预演中确认如何在发布时继续禁用触发，或确保数据库核验完毕且能接受新定时写后才部署。部署后重查暂停状态及 bindings。旧标签页必须刷新，旧 Prompt 完整性失败时重新复制并重审。
7. **分步开放。** 先验匿名页面、哈希资源、稳定文件摘要、无开发路由、匿名 401 和 no-store。确认新消费者生效，恢复主队列和 DLQ，在受控测试账号范围开放写入并验证真实登录、复制、确认、202、Ready、版本、寄语、下载、删除及旧凭证失效。验证 Cron 仅一个有效配置，观察至少一轮。再恢复公共写入，撤销临时授权。监测 4xx/5xx、429、D1 错误、队列重试、最老等待与删除进度，出现越权、未清除数据、异常积压或摘要不匹配即重新冻结。

## 13. Rollback Plan

- **迁移未提交。** 停止后续部署。确认 journal、旧列、触发器和数据完全回到 0005，旧 Worker 冒烟通过后才恢复入口。若出现部分应用，保持封锁，先查实际结构，禁止盲目重复迁移。
- **0006 完成、尚未放写。** 保留数据库，优先切换到预演过的兼容包，静态文件和 Skill 同步回退。旧代码用默认列可工作这一点仍需预演。旧版存在 F11 等已知问题，禁止直接放开旧写入。Worker 版本切换不会回滚数据库、积压和独立资源状态，参见 [Worker 版本回滚限制](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)。
- **已经放写。** 首选前向修复。先再冻结 HTTP、消费、Cron 和人工写，保存故障时点及恢复点后的合法上传、意图、撤销、轮换、删除请求和退役记录，保护记录本身。D1 恢复会回退同库中的 retired_report_ids，不能单靠恢复后的表判断用户是否已删除。
- **确需恢复数据。** 先在隔离、不可公开读取的环境验证恢复副本。把恢复点后的已受理删除、仍 deleting 和已退役的 Report/Share 标识合并为禁止恢复集合，先阻断可见性和凭证，再重放清理及退役。按任务代次、回执、版本与删除顺序核对合法新增和新建 ID。隔离迟到消息，防止旧凭证或队列恢复旧报告。复核 owner、指针、外键、摘要、删除不可读和旧消息反例后才允许恢复服务。若删除证据不完整，**保持私有服务关闭**，不得直接恢复旧快照并对外开放。

## 14. Product Decisions

| 事项 | 当前能力和需要决定的内容 |
|---|---|
| 等级、称号、徽章 | `app/utils/report/annual-print.ts:107` 个人导出仍写 Level, title & badges · Not rated。负责人需决定接受该文案、暂不呈现或另定规则。本次未定义算法 |
| 分享与排行榜 | `report-access.ts:54` 返回 Share ID 和预留路径。`scripts/home/nuxt.config.ts:80–86` 未发布通用 `/r/:id`，精选演示不等于用户公开分享。榜单、排名、百分位为后续功能。确认 V1 宣传只承诺实际能力 |
| 删除及法律页 | 单份报告自助删除，全量逐份或邮件，账号按申请处理。下载到设备的文件不受网站清理，备份遵循已有保留政策。Privacy 与 Terms 可读，未承诺账号自助删除或具体备份期限。此处为功能文案一致性核查 |
| AI 年度寄语 | 选定 Agent、版本、两句正文和独立批准，仅私有使用。当前无自动公开发布授权 |
| 移动端 | Chromium 触摸视口已测。真机 Safari、Android、系统剪贴板和实际保存体验需要负责人确认支持范围及验收设备 |

## 15. Consolidated Findings

以下按根因归并。路径均相对候选根目录，行号指冻结版本，标明 HEAD 的除外。未发现已证实的私人内容泄露或丢失。

### RC-001 · P1 · F14 正式远端查询在本地被拒绝

- **范围与位置**　所有远端预检及正式迁移。`scripts/home/migrate.mjs:27–42,46–52,88–99`，`scripts/home/preflight.mjs:20–22`。
- **复现和实际**　对正式只读入口使用合成格式合法的账号占位值、假令牌及记录并拒绝 fetch 的预加载模块，运行 `node scripts/home/migrate.mjs --check --remote`。返回 `WRAPPED_MIGRATION_BLOCKED`、退出 1、fetch 调用 0。已有授权的只读入口也退出 1。独立只读适配器可跑完相同 SQL。
- **预期与根因**　有效数据应得到聚合结果，损坏数据才拦截。适配器要求 `/^SELECT /i` 的字面空格，第一条能力探测实际为 `SELECT` 后紧跟换行。apply 先查登记，之后同样进入此检查。本地测试注入 read，未覆盖适配器。
- **建议和回归**　使静态查询与只读白名单一致，保持单语句、禁止写、结果及 rows_written 检查。用正式 CLI + 模拟网络覆盖多行 SELECT、非法 SQL、远端失败、合法和损坏历史，确认错误时写函数调用为零。再执行真实授权只读门禁。**阻塞发布。**

### RC-002 · P1 · 发布入口没有验证目标数据库已支持候选

- **范围与位置**　删除 API、定时清理及发布。`package.json:9,18–20,40`，`scripts/home/report-deletion.ts:50–69`，`scripts/home/drizzle/0006_deletion_schedule.sql:1–16`，`scripts/home/worker.ts:19–24`。
- **复现和实际**　用 `fixture(t,5)` 建与生产同代的隔离库，调用候选 `deleteReport(db,'owner','annual')`，得到 `no such column: delete_started`。同库调用候选 `resumeDeletions` 返回 `no such column: delete_due`。`check:release:home` 在这种生产基线下仍可全部通过，`deploy:home` 仅构建后部署。未实际部署。
- **预期与根因**　应在发布前拒绝错误目标或缺迁移的数据库。发布脚本和 DB 门禁相互独立，匿名冒烟未触及已认证 D1 写。
- **建议和回归**　发布作业绑定同一账户、数据库、已验证制品与迁移登记，核对必需列、索引、触发器和冻结证据。0005 必须阻止发布，0006 合法库通过，缺列、错误目标及任一检查失败都不得部署。**阻塞未受控发布，必须先升级并验证。**

### RC-003 · P2 · F12 租约写失败仍会占满调度窗口

- **范围与位置**　删除积压及指标。`scripts/home/report-deletion.ts:25–47,59–71`。
- **复现和实际**　隔离 0006 库插入 6 份 deleting 报告，起始与到期均为 100，标识依次为 1–6。仅测试库设置 `BEFORE UPDATE OF delete_lease` 触发器对前五行抛 ABORT。以 1,000 至 5,000 秒每次加 1,000 调用恢复。每轮 failures=5、pending=6、consecutiveFailures=0，最老等待 900 → 4,900 秒。去掉故障后两轮 pending 为 1、0。故障为定向注入，未推断生产存在同一触发器。
- **预期与根因**　第六份应获得机会。LIMIT 5 在尝试租约前截断，首个 UPDATE 在 try 外。失败时到期时间和失败数未变，外层只计本轮异常，重复选中原五行。页面删除失败后的退避不能覆盖此点。
- **建议和回归**　保留实际清理预算，对领取失败单独记录阶段并有界继续选取，跨轮用可持久轮转位置或等价机制跳过长期不可领取行。覆盖超过一个候选窗口的失败、重启、重叠 Cron、全部 D1 不可用、恢复后清空和删除始终不可读。**阻塞本轮删除可靠性验收。**

### RC-004 · P2 · F14 预检漏掉单 Agent 最新任务指针损坏

- **范围与位置**　`scripts/home/drizzle/0005_report_deletion.sql:7,13–19`，`scripts/home/preflight.mjs:23–41`，`scripts/home/server/services/report-access.ts:38–59`。
- **复现和实际**　在 `history(8,'varied')` 升至 0006 后，选第 1 份有 queued 任务的普通报告，仅将 latest_task_id 置为不存在值。`reportOverviews` 返回的任务数 1 → 0，实际任务仍在，预检仍为 8/12/4、errors 为空。未对生产注入，生产三份均为 Legacy。
- **预期与根因**　应识别悬空、跨报告或非最新尝试。此列由回填和 INSERT 触发器维护，无该指针外键。当前预检覆盖 current_version，遗漏概览所依赖的最新尝试。
- **建议和回归**　按列存在性和删除状态分支，对非删除报告用同报告 intent 顺序核对，区分无任务、合法终态、旧库无列和分页删除。输出聚合错误并阻断异常，不自动修数据。**现网未证实受损，建议与 RC-001 同批处理，作为完整性签核条件。**


### RC-005 · P2 · 跨版本页面与 Prompt 需要显式恢复路径

- **范围与位置**　切换前已打开的页面、尚未执行的旧 Prompt。HEAD `app/composables/usePromptTask.ts:23–29`，候选 `scripts/home/server/services/endpoint.ts:12–17,130–136`、`app/constants/prompt.ts:20–47,60–78`、`app/constants/collector-integrity.ts:2–3`。
- **复现和实际**　同一隔离 Owner handler 输入 HEAD 格式 `{"agent":"codex"}` 返回 400 INVALID_REQUEST、零新增。加入 `"operation":"create"` 返回 201、1 份报告。旧 Skill 摘要与线上 2.1.0 一致，与候选 2.2.0 不同。切换后仍指向稳定 URL 的旧摘要校验会拒绝新文件，这一点由实际字节比对和代码推导。
- **预期与根因**　必须继续拒绝含糊意图和不匹配资源，但用户应知道如何恢复。API 契约及固定摘要同时变化，缓存重验证无法刷新已执行的旧页面脚本。
- **建议和回归**　窗口公告要求刷新、检查已有任务、重新复制可信 Prompt。提供明确的版本过期提示和已审核的旧资源策略。保留本地 JSON，重新验证和确认，禁止自动降级创建、跳过固定摘要或自动重签。演练旧页 → 新 API、新页 → 旧 API、旧 Skill、旧任务和回退。**不单独阻塞，禁止无保护混流。**

### RC-006 · P3 · README 的 Wrapped 操作说明过时

- **范围与位置**　`README.md:3,26–39,77,81,133,144,157`，`scripts/home/guarded-migrations/README.md:3–4`。
- **复现和实际**　按首页说明找 All 或先登录的 Copy Prompt，与本轮四个选项和匿名复制不符。后文模板也提及相同域名和法律占位页，容易与 Home 实际入口混淆。
- **预期与根因**　入口应指向当前三种模式、正式预检、维护和专用发布步骤。模板与 Wrapped 说明共存，部分迭代未同步。
- **建议和回归**　整理 Home 专用操作入口，标明模板边界。用新检出副本对照菜单、域名、迁移和发布命令执行只读检查与 dry-run。**不单独阻塞。**

### RC-007 · Product Decision · V1 的未评级和公开范围

- **范围与位置**　`app/utils/report/annual-print.ts:107`、`app/components/report/LetterReader.vue:354–361`、`scripts/home/nuxt.config.ts:80–86`。
- **复现和实际**　检查个人打印逻辑及示例页，仍有 Not rated，示例 Like/Share 不可用，通用分享和榜单没有上线入口。
- **预期与根因**　需要冻结可交付范围，当前没有获批的评级规则。**产品签核待定**，不把可选功能缺席认定为技术缺陷。
- **建议和回归**　书面确认保留或调整占位、分享和榜单范围，逐项核对个人页、导出和宣传，不得由工程自行发明算法。**阻塞产品签核。**

### RC-008 · Unverified · 真实认证和部署环境的闭环证据缺失

- **范围与位置**　`scripts/home/server/auth.ts:3–27`、`app/components/auth/WrappedAccount.client.vue:5–18,42–46`、`scripts/home/check-release.mjs:16–27`、`scripts/home/worker.ts:10–24`、`app/components/report/LetterReader.vue:155–193`。
- **复现和实际**　运行发布检查只能获得示例 Clerk 配置和匿名响应。浏览器注入身份可贯通服务，尚无获授权的真实测试账号及相同配置的预演闭环。生产只读限制排除创建、消费、删除和恢复实验。
- **预期与根因**　需要真实 OAuth 回调、生产模式 Owner 成功响应、真实队列和设备的证据。当前测试替身不能判断这些集成是否正常，不能因此认定存在登录故障。
- **建议和回归**　在受控非生产同构环境用测试账户执行第 16 节清单，切换后按授权做最小冒烟。**真实身份及恢复演练阻塞无条件放行，设备矩阵按产品承诺决定。**

## 16. Unverified Items

| 证据缺口 | 状态 | 下一次应收集的证据 |
|---|---|---|
| 真实 Clerk 登录、退出、同标签页回跳、不同账号、刷新及正常 Owner 写 | BLOCKED | 已授权的隔离站点和测试身份。验证 GitHub/Google、Session 过期与切换、私有响应头、已登录写流及票据清除。没有改用其他账号 |
| 生产历史检查 | FAIL / RC-001 | 修复后以正式只读入口复跑，核对 RC-004 新规则，冻结后再验。现有聚合时间点没有持续有效性 |
| 生产变更、旧新版本互通、暂停及恢复点恢复 | NOT VERIFIED | 先演练旧消息、在途预留、Cron/队列暂停传播、0006 升级与 Worker 回退、恢复点之后删除保护。生产写操作在本阶段明确禁止 |
| 线上候选缓存、静态原子切换、真实容量、计费及遥测留存 | NOT VERIFIED | 发布后看实际域名响应与命中，预演环境采样 CPU、D1 读写、重试、成本及脱敏事件。没有对生产压测或查看私人日志 |
| 真机移动端、真实外部 Agent 自主执行 | NOT VERIFIED | iOS Safari 与 Android 浏览器实测剪贴板、切后台、手势、超长寄语和 PNG 保存。外部 Agent 仅使用授权合成历史对照摘要、拒绝和文件复用 |

## 17. Final Release Readiness

| 验收维度 | 结论 | 依据 |
|---|---|---|
| F01–F16 修复完整性 | **FAIL** | 14 PASS，F12、F14 FAIL |
| V1 核心业务 | **BLOCKED** | 本地业务分段通过，真实身份回调与成功写闭环未验证 |
| 数据安全 | **FAIL** | 隔离、撤权及旧消息反例通过，历史门禁和删除最终完成保障不足 |
| 数据库迁移 | **FAIL** | 远端正式预检失败，最新任务关联漏检。隔离回滚成功不抵消该问题 |
| 性能与可靠性 | **FAIL** | 轮询与回填改善，租约获取失败仍可饥饿，生产容量未测 |
| 工程发布门禁 | **PASS** | 第 10 节指定工程命令通过。部署作业与实际数据库就绪的联动另归生产准备 |
| 生产环境准备 | **FAIL** | 目标仍为 0005，正式升级门禁阻断，发布脚本不检查目标 schema，停写和恢复预演待补 |
| 产品决策 | **PENDING** | 未评级、公开范围与真机承诺待确认 |

**Release Readiness = FIX REQUIRED。** 当前候选未满足 V1 全部要求，存在已证实的阻断项，尚不具备执行生产迁移和 Worker 部署的条件。单独补充权限或重跑现有测试无法消除已复现问题。

## 18. Recommended Fix Plan

1. **先修发布链。** 处理 RC-001、RC-002、RC-004。要求正式只读命令可用，异常库及目标不符时零写入、零部署，候选从同一制品发布。固化包含未跟踪新文件的候选和摘要。
2. **再验删除与升级。** 处理 RC-003，注入租约前、中、后失败，验证健康报告获得机会、指标真实、重启后可清空。同步补 RC-005、RC-006 的版本恢复提示和操作说明。
3. **补齐放行证据。** 由负责人处理 RC-007，按 RC-008 完成真实登录、真机及停写恢复演练。重新冻结候选，跑全量门禁与反例，重新取得生产只读基线。仅在全部必要条件满足后，单独授权执行第 12 节窗口。
