# Stage 07.F.1 — 数据安全与删除可靠性

2026-12-24，工作树基线 b7ad628，Node 24.19.0，Wrangler 4.114.0。按 [最终审查 §18](./stage-07-final-review.md) 先在隔离库复现，再对实际服务和 SQL 回归。**F11–F15 本地 RESOLVED，生产切换尚未验收。** 统计仅使用合成数据。

## 发布状态改变了修复路径

本轮对 WRAPPED_DB 主库只执行迁移表文件名 SELECT。已登记 0000–0005，rows_read=6，rows_written=0，changed_db=false。审查时的 0003 基线已过时。没有读取线上业务行、执行生产迁移、部署、删除或故障注入。0004 和 0005 文件保持原样，SHA-256 分别为 `4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e` 和 `5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea`。登记表只证明名称，无法证明当时执行的字节。新增 0006 尚未应用到生产。

## F11 · RESOLVED

- 复现时旧 createTask 在 ready 后发起，先完成 deleteReport，再等待签发，得到不同 Report ID 和新凭证。
- [请求校验](../scripts/home/server/services/endpoint.ts) 的 createBody 和 create 分支要求显式 operation。旧版只传 agent 的调用和缺少 ID 的 regenerate 返回 400，需刷新旧页面。[createTask](../scripts/home/server/services/report-tasks.ts#L35) 仅为 create 插入新报告，重复请求至多获取活跃任务元数据。regenerate 的过期处理、INSERT SELECT 和结果查询在同一个 D1 batch 内约束 ID、owner、2026、产品、deleting 与退役表。无匹配返回 409 REPORT_CONFLICT。预生成的随机值不会在失败时落库、返回或成为有效凭证。
- [PromptBar.manage](../app/components/PromptBar.vue#L63) 在关闭面板前接收选中 ID。[usePromptTask](../app/composables/usePromptTask.ts#L23) 保留并验证目标，取消后重试仍绑定原报告，冲突不会自动创建。新建入口遇已有终态报告引导打开 My Wrapped。
- [删除竞态](../scripts/wrapped-report-deletion.test.ts)、[前端重试](../scripts/wrapped-prompt.test.ts)、[Owner API](../scripts/wrapped-single-agent-scope.test.ts) 覆盖先生成后清理、先删除后迟到、错误用户及产品、旧 ID 对新报告、连续两次冲突和六路显式重建。仅一份新报告、一个新任务、一次凭证。旧统计、寄语与 DLQ 重放不恢复报告。原版本、寄语及可靠性用例改为显式传入原 ID。

## F12 · RESOLVED

- 原版六份待删，前五份最终 DELETE 触发异常，三轮剩余均为 6。
- [0006](../scripts/home/drizzle/0006_deletion_schedule.sql) 与 [Drizzle schema](../scripts/home/server/database/schema.ts#L18) 只扩展 reports 和部分索引，附 snapshot、journal。冻结触发器保留业务列保护。旧积压从升级时开始计龄，年龄为下界。
- [清理服务](../scripts/home/report-deletion.ts#L25) 先提交撤权，再按到期时间和 ID 排序，每轮最多五份，各一批最多 16 个任务。清理前条件抢占 120 秒租约，重启后过期可重领。未完成功批排至当前时间后 1 秒，失败从 600 秒倍增至最多 6 小时。人工重试可提前处理，仍受租约限制。单批回滚不撤销 deleting，失败不返回删除成功。仅目标行消失后报告 deleted。既有 [Cron](../scripts/home/worker.ts#L19) 记录 pending、oldestSeconds、consecutiveFailures 和当轮 failures，无用户标识或内容。
- [回归](../scripts/wrapped-report-deletion.test.ts) 首轮 5 次失败，次轮第六份清除，故障移除、双调度及模拟重启租约到期后剩余 0，退役 6 条。19 任务中断回滚、分批续删、重复删除、不可读/不可提交、其他用户和产品隔离均通过。

## F13 · RESOLVED

- 原版同一 Legacy 有 All 和 Codex 两个等待任务，概览只返回一个。[概览](../scripts/home/server/services/report-access.ts#L25) 在原查询内按 tasks_active_report_agent 查活跃任务。五类旧来源各最多一个，LIMIT 5 覆盖全集，不按历史长度查询，不新增请求。
- [管理面板](../app/components/PromptBar.vue) 的 attempt 循环和 [useReportAccess](../app/composables/useReportAccess.ts) 展示历史来源、实际状态、凭证过期标记和 View progress。既有 Legacy 权限为只读，取消和换签都返回 LEGACY_READ_ONLY。保留原凭证有效期和原消息消费，未增加 All 创建或 Legacy 再生成。常规产品恢复和取消入口不变。
- [迁移回归](../scripts/wrapped-single-agent-migration.test.ts) 在最新任务已终止时仍一次读取 All 等待且过期、Codex 排队两条，命中部分索引。历史版本 5/9、在途统计与寄语按原绑定完成，新产品独立。未做真实登录浏览器验收。

## F14 · RESOLVED

- 原版只改已存 JSON 的合法 generatedAt，原摘要不变，0004+0005 仍能提交。现有 [只读预检](../scripts/home/preflight.mjs#L11) 比较原字符串 SHA-256，独立检查 JSON、原 V1、统计一致性、非空来源和年份。历史 All 按已保存正文的可读性校验。另查外键、任务、意图、版本、指针、退役冲突、Report/Share UUID 和唯一性、寄语关联、纳入产品及原寄语摘要。按游标分批，报告标识 100、已存版本 8、寄语 32，最后核对扫描计数。无凭证投影、正文导出、修复写入、自动删除或重签。
- [迁移入口](../scripts/home/migrate.mjs#L46) 和 [package.json](../package.json) 提供 `pnpm db:preflight:home --local <SQLite文件>` 或 `--remote`。远端由可信执行环境经 [D1 Query API](https://developers.cloudflare.com/api/d1/methods/query/) 在内存处理每页，使用环境提供的 CLOUDFLARE_ACCOUNT_ID 和 CLOUDFLARE_API_TOKEN。只输出聚合数量和错误类别，拒绝异常或不完整读取。不要开启请求体追踪。正式 `pnpm db:migrate:home` 强制重新预检、检查迁移前缀和执行后登记，只向 Wrangler 暂存待执行 SQL。默认 [Wrangler 配置](../wrangler.home.jsonc) 指向无 SQL 的门禁目录，原直接 apply 命令不再执行历史文件。持有数据库写权限者仍能绕过仓库工具，生产应限制直接写权限。
- [预检测试](../scripts/wrapped-preflight.test.ts) 在 0003、0005、0006 的 query_only 下分别通过 34 份、68 版本、34 封信，含历史两来源 All、旧版本及在途预留。合法正文改时、非法 JSON、Schema、统计、指针、任务、意图、信件归属及内容、Share ID 和报告标识损坏均阻止迁移回调，原行无变化。未确认停写拒绝执行，0005 只选择 0006。
- **07.V 必须验证停写窗口。** 暂停所有写入口、旧生产者、Consumer、DLQ、Cron 和人工写，等待在途写结束后才能设置 WRAPPED_WRITES_FROZEN=confirmed，保持至迁移、登记回读及复核完成。该标记是操作方声明，没有数据库锁保证。中途恢复写入必须停止切换并重新检查。实际生产全量预检、权限、回滚与删除决定重放仍未验证，历史迁移之前的状态也不能由当前检查倒推。

## F15 · RESOLVED（未执行 0004 的升级路径）

[indexedBackfill](../scripts/home/migrate.mjs#L16) 仅对仍待执行的 0004 在临时计划中将既有 submissions_report_version 的 CREATE INDEX 移至 report_id 回填之后、归属 UPDATE 之前。无重复建索引，分类条件逐字不变。已登记 0004 的库跳过该计划，不重复回填。既往生产耗时无法追溯优化。

[合成基准](../scripts/home/migration-benchmark.mjs#L62) 可用 `pnpm db:benchmark:home` 复跑。以下为单次内存 SQLite 完整 0004+0005，不计预检和 0006，不预测生产 D1 耗时。

| 报告数与样本 | 原 ms | 优化 ms | 前后 Codex / Legacy | 检查 |
|---|---:|---:|---|---|
| 100 单版本 | 5.93 | 5.08 | 100 / 0 | 通过 |
| 500 单版本 | 55.58 | 19.88 | 500 / 0 | 通过 |
| 1,000 单版本 | 179.28 | 36.69 | 1,000 / 0 | 通过 |
| 1,000 混合 | 403.97 | 105.85 | 500 / 500 | 通过 |

混合样本每份两个已存版本、一个排队统计预留、一封已存寄语、一个排队寄语任务。两路六表原字段快照摘要相同，逐 ID 分类、归档标记、最新任务、版本和归属一致。各组 foreign_key_check 返回 0 行，integrity_check 为 ok，27 个索引名称一致，检查关键索引存在。

EXPLAIN QUERY PLAN 的差异如下，完整双份输出由基准打印。两侧均一次遍历 tasks_report_created 构造 candidates，按主键定位报告，寄语按 letter_task_slot 查找。其余 JSON 虚表和来源映射计划相同。

```diff
 CORRELATED SCALAR SUBQUERY 16
-SCAN report_submissions
+SEARCH report_submissions USING INDEX submissions_report_version (report_id=?)
```

## 阶段门禁

通过 pnpm test:unit 387/387、test:wrapped 167/167、test:collector 60/60。迁移、删除、预检、来源、06.F 和访问单列 41/41。F01 两端检查、F02 历史索引和概览、F05 Prompt 隐私边界原回归保留。Nuxt、Collector、Worker 类型、registry 8 项、Drizzle check、git diff --check 通过。`node scripts/home/migrate.mjs --init-local` 在新临时 Wrangler D1 通过 0000–0006，空库只读预检通过。V1 SHA-256 为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030`。未改 Skill、Collector、统计协议、两类 Prompt、上传同意、队列参数或动画。

**本阶段原命令 pnpm build FAIL**，Nitro 无法解析 shared/wrapped/schema.ts，externals are not allowed。**pnpm lint FAIL**，eslint: command not found。两项保留为 F.2 输入。F03、F07、F10、F16、评级与 Stage 08 不在本次修复内。

后续联合复核见 [07.F.2](./stage-07.F.2-build-cache-owner-boundary-report.md)。追加五份各 33 个任务的大报告与一份小报告的轮转测试，第二轮先清除小报告，最终六份全部清除，冻结触发器拒绝撤销删除。F.1 专项合计 42/42。补充 Drizzle 选择字段别名并把相关服务纳入类型检查。以上复核不改变 F.1 截止时的构建和 lint 记录。
