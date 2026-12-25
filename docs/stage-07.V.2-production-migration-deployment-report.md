# Stage 07.V.2 — Production Migration & Deployment

## V.2 恢复执行记录

**PASS — PRODUCTION DEPLOYED**

[CodeToken Wrapped](https://wrapped.codetoken.cloud/) 已恢复正常访问。维护作业于 00:22 启动，临时外层阻写约 00:24–01:12，01:13:47 终检完成。D1 已登记至 0007，状态为 `DATABASE_READY`。新版 Worker 承接 100% 流量，Skill 2.2.0 已上线。主队列、DLQ 和 Cron 全部恢复。

2026-12-25 UTC，用户明确批准本次完整生产维护窗口，确认自己是唯一操作人并暂停窗口内其他写入。数据库恢复和异常回滚需另行确认。本文首节记录实际切换，文后 12 月 24 日暂停记录仅作历史依据。

### 两项修复与回归

| 项目 | 结果 |
| --- | --- |
| 首页与路由 | 恢复 `/report/2026` 和原 Demo 文案。Home 只匹配 2026，移除创作者用户名别名。保留 task、version 参数存在即走私人分支的规则。未更改动画、数据、登录、权限或统计协议 |
| 最终 Home Worker HTTP | 本地实际无二次打包的 Worker 通过。首页链接正确，Demo 200。正常 task、空 task、错误 task、仅 version、错误 version 均为私人页面，带 noindex 且无 Demo 标识。Walter 地址、有 task 的 Walter 地址、任意 UUID、未发布年份均为 404。匿名私人 API 返回 401 及 private, no-store |
| 后台写保护 | `scripts/home/background.ts` 在执行 Cron 与两队列回调之前检查 0007 控制行。阻写、控制行缺失或查询失败时，Cron 不运行，队列整批 [retryAll](https://developers.cloudflare.com/queues/configuration/batching-retries/) 延迟 900 秒，不确认、不执行业务。该防线不替代暂停投递和保留期监控。原有 0007 触发器保护并发切换时的业务写入 |
| 维护入口 | `scripts/home/maintenance.mjs` 仅供操作人。验证冻结声明、目标、单版本 100% 流量、真实绑定、队列暂停和空 Cron。锁定和解锁均先后校验完整结构及历史，以单行条件更新核实开关。解锁必须匹配冒烟通过的新版 Version ID 且区别于旧版。无公开切换 API |
| 正式门禁 | `deploy:home` 要求真实的 DATABASE_READY_WRITES_BLOCKED，缺迁移、目录或历史异常均阻断。发布前再核对控制面和已冒烟包的摘要，使用空 Cron 配置发布，不解除数据库阻写。常规就绪检查保留 DATABASE_READY。运维步骤见 [Home 发布顺序](../README.md#wrapped-发布顺序) |
| 专项与工程 | 发布及回滚专项 10/10。独立目录冻结安装成功。`pnpm run check:release:home` 退出 0，含 test:unit 425/425、0 跳过、lint、registry、应用和 Collector 类型、Drizzle、根及 Home 构建、Worker 和 Server 类型、两次 dry-run、HTTP 验收。45 个版本资源、latest.json 和 26 个稳定资源通过。git diff --check 通过 |

### 冻结候选

以 main 的 `f5a3bb85514dbdc6b1949dd4fb6d62b948bc51f2` 为基线，叠加本轮修正，独立快照未提交、未推送。排除 .openidea/、未跟踪 V.3 报告、依赖、构建缓存与私有环境。原迁移 0000–0007、锁文件、Skill、Collector、Schema 摘要不变。原 HEAD 单独无法复现候选。制品在正式发布作业中重新构建并就地验收，不能把本地摘要当作生产制品摘要。

| SHA-256 对象 | 摘要 |
| --- | --- |
| 437 项源码清单 | `b645fcc0840ad49cad228415919963f92520b6da2237c3aae21158f1a8954f5b` |
| 源码归档 | `9d9a17d66a97fa5ffbb290e719a4aed78c4212d8a4f737f9072828f8ac13f6fe` |
| 最终本地门禁 Worker | `35de5a29be63197a56697d21c43253515e90f16f62105e82e924214e5e1074c1` |
| 最终本地门禁静态清单 | `4f160f8c3e1d53396420828b049fe862f24c16af1bce9a4a42372dc06c2f2123` |
| 无 Cron 发布配置 | `67bf64ea8c886d6380c85f23e763a81925eb541d679250a732395c8d7ad1290f` |

<details>
<summary>437 项清单的增量，覆盖文末原始 434 项清单中的同路径条目并添加新路径，按路径字节排序，UTF-8 LF</summary>

本报告自身使用本次补记前的快照。完整清单及归档保存在本机受限临时目录 `/private/tmp/wrapped-cutover.ps0QBFlV/` 的 `rc.sha256` 和 `src.tar`。临时路径可能被系统清理。

```text
ba54b23a4be15218cbcff107e48144e0a5be0e2bc02265f6653b75a990918425  README.md
4bf7d2b7d159ca1a848dfc251bf350e3a936945dd2f16c8e8c0f15bab9593c15  app/constants/featured-report.ts
445893b0bc6d3f941603a87a3bcacdd4614cb67d12f0221e24cc65432a7f61ad  app/pages/index.vue
b3808c9fde30b010d54ab817368b7df63cb7152a2ddacb6e79f48417e1859886  app/pages/report/[year].vue
f66c8c812d6917425b87a038d07ed90b114b12057471d0a95628e4d7537a563f  docs/stage-07.V.2-production-migration-deployment-report.md
4d069536c61a50f0bbd62286519b193482a044b2b94a18c6ad6cf0de85647fcb  scripts/home/background.ts
2605726c42e6ab85b55ff00d21bee8907e3b49e5b7c44d2df3adc4621d5223e9  scripts/home/check-cache.mjs
b9a7ef89b40caeb68d8ce525764828d3f349141b4e9555c39b285d8edc175f34  scripts/home/check-release.mjs
e38421172747a1457f3a1c0a13f18451ca1bc9b8d5ddfe936c5f57c7f4f11afe  scripts/home/guarded-migrations/README.md
8f203b89791ab941e0348a8321bf6e5b1a825b8b6cf27b25edb84243a66ccf53  scripts/home/maintenance.mjs
d9ac622a85b3ef1f8383c0077700762bbd4a461ac51333a7611fc80036a10ffb  scripts/home/migrate.mjs
b17f7325aac19cf7fdc9097cdb06c11a74e4851d08340fbae2b81bfeb8484fc5  scripts/home/nuxt.config.ts
ff06f7fc61188cc3ce8ced7f3334bb4fe8117041ca6f89d1dce3783d28cacf4a  scripts/home/release-gate.mjs
1e38a76114f21009664d98a0d062cb2c34e5cc3111783c7243c4a967c2732b67  scripts/home/worker.ts
69caaa0bfa11a9cea737a27e62958969252a649aec232ed73d4ae4055cb69b42  scripts/wrapped-release-gate.test.ts
a1f63cd2f3d1037b000c237679ec51a4212b103673f67fda588fb8641c7d0a3a  scripts/wrapped-rollback.test.ts
```

</details>

### 维护前基线（2026-12-24 UTC）

23:44–23:49 UTC 只读复核。账户及 WRAPPED_DB 目标指纹通过，生产仍为 Deployment `2d3bb6d2-8162-40cd-abeb-b1772e098c11`、Version `c4f6e379-5ef4-4e37-a767-32be258c9a5e` 承接 100%。域名、5 个限流绑定、两队列标识与消费者、Clerk live 配置匹配。无额外普通 Worker 路由，预览和 workers.dev 关闭。WAF API 403，Chrome 已登录，自定义规则 0/5。未创建或修改规则。

- 正式 preflight 退出 0。3 报告、2 个已保存版本、4 寄语、0 异常。1 个过期的等待上传任务，另有 1 条终止任务的无正文回执。发送租约、待删除、退役均为 0。
- readiness 退出 1 并返回 MIGRATION_REQUIRED。登记 0000–0005，7 表、21 索引、24 触发器。待补 0006 和 0007。旧站为 Skill 2.1.0、Collector 1.2.0。主队列和 DLQ 均未暂停，积压均为 0，Cron 每 10 分钟。

### 维护与停写证据（2026-12-25 UTC）

| 时间 | 生产操作及复核 |
| --- | --- |
| 00:22–00:23 | 启动窗口。复核 `wrangler.home.jsonc`、账户、`codetoken-wrapped`、生产域名、WRAPPED_DB 和两队列，确认旧版本仍为 100%。采集七张业务表的关联字段摘要与计数作为基线 |
| 00:24 | 经 Chrome 在 codetoken.cloud 启用临时 WAF 规则 `Wrapped V2 maintenance 20261225`，仅拦截 wrapped.codetoken.cloud 上 GET、HEAD 以外的方法。九个匿名无凭证写入探针全部收到边缘 403，覆盖创建及重新生成共用入口、补发、取消、统计提交、寄语创建、补发、更新、提交和删除 |
| 00:25:26 | 依次暂停 `codetoken-wrapped-submissions` 和 `codetoken-wrapped-dead` 投递，保留消息和消费者，清空 Cron 配置。回读两队列均暂停且积压为 0 |
| 00:26–00:41 | 等待传播。尽管配置已空，00:30 仍有一次定时执行，错误为 0。00:26:15、00:30:56、00:35:38、00:40:19、00:41:13 五次采样与基线一致。发送租约、排队或处理中任务、无法对账的空回执、待删除、退役及外键错误均为 0 |
| 00:41:31 | 确认停写后记录并回读 D1 Time Travel 书签、目标指纹、迁移登记、汇总与摘要。恢复记录仅存本机权限 0700 的受限目录，文件权限 0600。书签和用户数据不入库。停写声明仅传给后续受保护作业的子进程 |

### 数据库迁移与保护

- 00:42:03–00:42:20，正式 `db:preflight:home --remote` 通过，`db:readiness:home --remote` 按预期返回 `MIGRATION_REQUIRED`。实际登记截至 0005。
- 00:42:20–00:42:41，`pnpm run db:migrate:home` 退出 0，仅应用 `0006_deletion_schedule.sql` 和 `0007_home_control.sql`，返回 `applied=2`。未重放已登记迁移。00:42:59 再次通过预检和 `DATABASE_READY`。
- 00:43:22，登记 0000–0007。8 张应用表、21 个索引、48 个触发器。3 份报告、4 个统计任务、3 条回执（2 个已保存版本，1 条终止任务无正文）、4 条意图、4 个寄语任务、4 条寄语、0 个退役记录。报告与分享标识、归属、当前版本、任务指针、回执摘要、寄语关联等字段的分表摘要与恢复点一致。历史正文校验 0 异常，外键错误 0。
- 00:44 首次锁定返回 `MAINTENANCE_CHECK_FAILED`。保持外层封锁，回读控制行仍为 0，核对历史摘要、暂停状态及旧版流量后，使用原维护入口附加脱敏 HTTP 诊断。00:45:48 确认单行条件更新，00:46:07 正式回滚检查及就绪检查均为 `DATABASE_READY_WRITES_BLOCKED`。首次失败的具体原因未确认。

### 正式 Worker 与资源

00:46–00:47 首次 `pnpm run deploy:home` 在本地 Skill 验证后、制品指纹及上传前返回 `WRAPPED_RELEASE_BLOCKED`。未取得更具体错误。复核本地 Worker 的 HTTP 验收、旧版 100% 流量及持续阻写后，使用同一冻结源码重新运行完整正式入口。未复用首次失败的制品，未跳过检查。

00:49:03–00:50:34 第二次正式作业退出 0。425/425，跳过 0，工程门禁、两套构建、dry-run、同作业实际制品 HTTP 检查及生产阻写检查通过。45 个版本化资源、latest.json 和 26 个稳定资源通过检查。以下摘要取自成功发布作业的本地待上传包。

| 项目 | 实际值 |
| --- | --- |
| Cloudflare 创建部署时间 | 2026-12-25 00:50:23 UTC |
| Deployment ID | `b2682aca-14f2-4127-9297-7a591bb9817f` |
| Worker Version ID | `aac2ba0a-5b46-4488-bcd8-5936acce52bf`，单版本 100% |
| Worker SHA-256 | `0a21bb144f325825b2970398ee281256dc0471fc43cf26bd2a65e74142af1c08` |
| 静态资源清单 SHA-256 | `b577827ac490e408ab4e14c14936df85e3040ad02fa9b3cbe96ece7142bbb7e0` |
| 发布配置 SHA-256 | `67bf64ea8c886d6380c85f23e763a81925eb541d679250a732395c8d7ad1290f` |

### 生产冒烟与恢复

00:50:57–00:51:48 在外层封锁及 D1 阻写下完成线上检查。重新核实唯一部署版本、域名、D1、队列、静态绑定、Clerk 生产配置与 5 个限流绑定。两队列仍暂停，积压均为 0，Cron 为空，九个写入探针仍为 403。正式历史预检无异常，`db:rollback-check:home` 返回 `DATABASE_READY_WRITES_BLOCKED`，七表摘要仍一致。

| 在线检查 | 结果 |
| --- | --- |
| 首页、/privacy、/terms | 均为 200，首页链接指向 /report/2026 |
| /report/2026 | 200。带随机 task、空 task 或仅 version 时进入私人页面，均无 Demo 标识 |
| /report/WalterAIBuilder、随机报告标识 | 均为 404 |
| 私人 API | 匿名访问拒绝，概览 401，`private, no-store` |
| `pnpm check:skill:http --production --home` | 退出 0。Skill 2.2.0、内嵌 Collector 1.2.0 和线上 Prompt 包匹配。Skill SHA-256 为 `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| 缓存和内容 | 抽查哈希 JS、CSS，逐字节摘要匹配且 `max-age=31536000, immutable`。Skill、统计规范和 V1 Schema 摘要匹配且 `max-age=0, must-revalidate` |

00:58:02–00:58:38 在保留 WAF、暂停两队列和 Cron 的情况下再次复核 100% 新版流量。正式维护入口解除 D1 阻写，仅一行变更，入口复验和独立就绪检查均返回 `DATABASE_READY`。

| 时间（UTC） | 恢复步骤及结果 |
| --- | --- |
| 00:59:15、00:59:46 | 依次恢复主队列和 DLQ。两次均核验新版流量、数据库正常就绪与外层封锁，两个队列积压均为 0。未清空、重投或人为制造消息 |
| 00:59:53、01:00:21 | 队列恢复后重算业务摘要，与恢复点匹配。控制行唯一且 writes_blocked=0。恢复原 Cron `*/10 * * * *` 并回读 |
| 01:10–01:12 | Cloudflare 聚合指标确认 01:10 定时执行 1 次，错误 0。两队列均未暂停且无积压，业务摘要、历史完整性、外键及就绪检查通过，九个入口仍受 WAF 保护 |
| 01:12:45–01:13:09 | 仅撤销本窗口临时规则，控制台恢复至 0/5。九个匿名写入探针全部由边缘 403 转为应用 JSON 401，均为 `private, no-store`。解封后重新验证页面、路由、私人 API、实际资源及缓存，全部通过 |
| 01:13:47 | 确认同一 Deployment 及 Version 100%，两队列正常、积压 0、Cron 配置匹配。生产预检及就绪检查退出 0，`DATABASE_READY`。3 份报告、2 个已保存版本、4 条寄语，异常 0。停写声明未留在运行环境 |

### 回滚状态、剩余风险与验收结论

本次未执行数据库恢复、Worker 回滚或队列重放。若后续发生异常，先恢复维护保护并优先前向修复，禁止旧版直接接管写入。恢复数据库前须另行获准并核对书签之后的删除决定、退役记录及凭证变更。无法确认权限安全时保持私人服务关闭。书签及候选归档在本机受限临时目录，可能被系统清理。部署时的基线提交 `f5a3bb8` 不含本轮最终修复。部署后提交前复核了冻结清单的 437 个文件，除补记切换结果的本报告外，其余 436 个文件的 SHA-256 均与部署快照一致。

终检时 Cloudflare 近 20 分钟聚合视图可见 12 次 fetch 和 1 次 Cron，错误均为 0。该视图有采集延迟。原有一项已过期等待上传和一条终止任务空回执仍保留，发送租约及待删除均为 0。队列恢复按投递开关、绑定、积压及 D1 对账验收，窗口内没有生产业务消息用于验证新提交。未执行真实 Clerk 登录上传闭环、创建个人报告或发布 Walter 示例，这些项目留给 V.3。

本节为 V.2 最终结果。Demo 兼容、维护阻写、工程门禁、迁移及历史校验、正式发布、生产冒烟、后台恢复与外部解封全部通过。下方为此前的历史记录。

---

## V.2 复查与隔离演练

以下记录更新 16:30 暂停时的结论。时间均为 2026-12-24 UTC。**生产变更仍为 0，未进入 V.3。** 本次授权覆盖同账户内一个无公网入口的隔离 Worker、一个测试 D1 和两个测试队列的演练及清理，以及在 Chrome 只读检查 WAF。用户确认自己是唯一操作人，维护期间能停止人工、脚本、CI 和其他旁路写入。此确认不包含启用生产维护规则、迁移、发布或恢复生产 D1。

### 已取得的证据

- 已推送的 main 提交 `f5a3bb85514dbdc6b1949dd4fb6d62b948bc51f2` 含下方原快照 434 项及本报告初版。隔离解包后逐项匹配。435 项清单按 Git 路径顺序逐文件计算 SHA-256，再对清单求 SHA-256，结果为 `f9ffc46ed4e82afd37a3cdfae19d62f254d97016f5bc660773982cb834c9638b`。未带入未跟踪的 .openidea/ 或 V.3 文档。冻结安装及 `pnpm run check:release:home` 均退出 0，422/422，跳过 0。这个结果只适用于该提交。
- 17:23–17:24 生产资源、部署版本、100% 流量、绑定、域名、Cron、限流、两队列及旧站资源与原基线一致。Worker 预览及 workers.dev 关闭。正式预检 3 报告、2 版本、4 寄语，0 错误。正式就绪检查返回 `MIGRATION_REQUIRED`，登记至 0005，待补 0006、0007。删除中和退役均为零，两个队列积压均为零。17:32 另一次只读比对含 4 统计任务、3 统计回执、4 意图、4 寄语任务。关联字段仅在内存求整体摘要，未保存私人记录。当前和 24 小时前书签可查，实际演练所需恢复点落在可用时间范围内。数据库可用历史受建库时间限制，未据此推断套餐期限。[D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- 17:26 隔离 D1 应用 0000–0005，记录书签，删除一份合成报告并验证退役。实际恢复至删除前的书签后，报告重新出现。依照独立保留的删除决定重新删除，验证报告 0、退役 1。17:27 用现有受保护迁移逻辑仅补 0006、0007，核验 `DATABASE_READY`。开启数据库阻写后 `DATABASE_READY_WRITES_BLOCKED`，合成重建被拒绝，解除后再次 `DATABASE_READY`。验证了当前授权对隔离资源的恢复能力，未在生产试恢复。
- 17:28–17:30 测试 Worker 关闭 workers.dev 和预览，不配置公网路由。两个独立队列先暂停投递，再各发一条合成探针。积压依次为 1/1、0/1、0/0，主队列、DLQ 各消费一次，无清空或人工重投。[暂停投递时仍应核对消息期限](https://developers.cloudflare.com/queues/configuration/pause-purge/)。
- 17:33:25 测试 Cron 首次记账。17:33:28 清空后至 17:39:16 又观察到 6 次执行，随后 144 秒无变化且计划为空。17:41:43 重新启用，17:48:10 观测到第 8 次执行，随后再次停用。这里使用每分钟的隔离触发器，时间为轮询观测值，不能推断生产 10 分钟计划的具体延迟。
- 17:48–17:49 复用同一组临时资源。用 0005 测试夹具生成合成统计和寄语，移除统计消息的 type 以回放旧协议。暂停两队列并放入旧消息，在同一无公网 Worker 重新发布候选 Consumer 测试适配器。只绑定测试 D1，适配器在内存将测试 DLQ 名称对应到候选的死信分支。部署后控制面仍为两队列暂停、各积压 1、Cron 列表为空。恢复主队列后实际统计任务 ready，当前版本存在且摘要匹配。寄语 received，关联版本 1。恢复 DLQ 后重复旧回执未覆盖已保存统计，寄语仍为 1，既有退役仍为 1。两个队列均回到 0。这是针对消息处理的隔离验证，未执行生产用户流程或人为触发自动死信转移。
- 17:49:54–17:50:18 仅清理本次临时消费者、测试 Worker、两个测试队列及测试 D1。按唯一名称与绑定复查，4 个资源均已不存在。未修改正式绑定、队列或调度。
- 17:50–17:51 再次复核生产。仍是第 3 节旧版本承接 100%，Skill 2.1.0、Collector 1.2.0，Cron 每 10 分钟，两队列积压均为 0。正式预检仍为 0 异常，就绪检查仍为 MIGRATION_REQUIRED。17:32 与 17:51 的 7 张业务表所选字段摘要完全一致。两次观测均未停写，不能代替窗口内的最终对账。
- Wrangler 凭据读 WAF 仍为 403。Chrome 只读确认 codetoken.cloud 安全规则页可见，自定义规则 0/5，创建入口可用。未测试保存权限，未更改任何规则。[自定义规则操作](https://developers.cloudflare.com/waf/custom-rules/create-dashboard/)
- 17:35 生产 [Worker 聚合指标](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/) 查询可用。前 20 分钟 fetch 7 次、Cron 2 次，错误均为 0。此前 Chrome 已验证真实登录态可打开管理面板。双真实账号测试按用户指示暂缓，不标记通过。完整新版本交互和受控生产报告测试留待 V.3。

### 发现的切换问题

1. 17:34 匿名 GET 对照。旧站首页指向 `/report/2026`，该地址 200，Walter 地址 404。提交副本首页指向 `/report/WalterAIBuilder`，该地址 200，原示例 404。两边带 task 查询的年份页均为 200，只验证了页面入口。候选引用的是合成示例，未上传或公开 Walter 真实数据。原因见 `app/constants/featured-report.ts`、`app/pages/report/[year].vue` 及 `scripts/home/nuxt.config.ts`。当前门禁跟随候选常量，无法检测旧入口丢失。
2. `scripts/home/check-release.mjs` 打包复制原配置中的 Cron。若发布时重装定时器，可能早于冒烟恢复写入。17:33:28 隔离 Cron 配置已为空，17:34:30 仍观察到执行数从 1 变成 2。实际停写需覆盖[最长 15 分钟的 Cron 传播时间](https://developers.cloudflare.com/workers/configuration/cron-triggers/)，再核对触发记录、在途完成、发送租约与连续稳定快照。

### 操作分工与准入顺序

| 阶段 | Codex 可执行 | 用户需要做的事 |
| --- | --- | --- |
| 候选 | 在独立副本验证旧 Demo、私人入口、发布时定时器及整套工程门禁，生成精确清单 | 确认原候选之外的最小修正及快照。无需提供密钥 |
| 窗口 | 复查目标与绑定，提交明确范围和时长。获准后通过 Chrome 临时封锁写入口，确认跨入口生效 | 在证据齐备后另行批准窗口及规则启停，保持旁路停写，必要时本人完成 Cloudflare 身份验证 |
| 停写 | 两个队列分别暂停投递，停止 Cron，核对传播、在途、重试、积压及稳定快照。保存受限最终书签和删除对账记录 | 如发现并行操作，立即告知并暂停切换 |
| 迁移 | 仅在证据齐备后设置局部停写声明，重跑远端预检和就绪检查，使用 `pnpm run db:migrate:home` 只补缺失版本 | 生产 D1 恢复不在迁移授权内，若需恢复另行确认 |
| 发布 | 核对历史及 `DATABASE_READY`，只用 `pnpm run deploy:home`。同一作业验证及发布，复核暂停、流量和绑定，执行生产技能摘要、缓存、页面、登录入口及匿名 401 冒烟 | 任何门禁失败均保持维护，不授权旧 Worker 重新接管写入 |
| 解封 | 仅在新版冒烟通过后依次恢复主队列、DLQ，对账后恢复 Cron，核验成功触发再撤除维护规则并清除停写声明 | 确认维护结束后再恢复人工操作。V.3 测试、真实统计上传及公开授权均独立处理 |

维护规则应优先于可能跳过安全规则的配置，动作 Block，仅匹配目标主机的非 GET/HEAD 请求。拟用表达式为 `(http.host eq "wrapped.codetoken.cloud" and http.request.method ne "GET" and http.request.method ne "HEAD")`。先检查备用路由、预览地址及内部写入，再以无凭证、无有效正文请求核对创建、重签、取消、统计及寄语提交和删除均在边缘阻断。结合规则命中与 Worker 指标区分边缘拒绝和应用层拒绝。若任何路径可绕过、控制台拒绝保存、后端未静止或授权过期，禁止迁移。回滚或无法确认读取安全时另行关闭私人读取。不得将提交身份声明或观察到瞬时零积压作为实际停写证明。

**当前结论为 BLOCKED — MIGRATION OR DEPLOYMENT NOT AUTHORIZED / NOT READY。** 隔离演练已完成，候选示例兼容性和发布时 Cron 配置仍待处理。确认最小调整后重新验收并冻结。维护授权尚未取得，预计需预留约 60 分钟，取决于实际传播和检查结果。当前不启动维护，未设置停写声明，未产生最终生产恢复点。

---

## 首次暂停记录（历史快照）

记录时间为 UTC，2026-12-24 16:24–16:30（北京时间 12 月 25 日 00:24–00:30）。本报告记录执行到暂停时的状态。

## 1. Executive Summary

用户确认冻结独立快照，不提交、不推送。用户随后确认缺少相关演练证据，指示暂不执行。没有授权维护窗口。**生产变更 0 项**，未停写、修改路由、暂停消费或定时器、迁移、部署、回滚、恢复数据库或制造生产测试数据。最后一次只读观察仍为旧版本承接全部流量。

核对了项目指引、[发布流程](../README.md#wrapped-发布顺序)、[RC.V](stage-07.RC.V-final-release-candidate-verification.md)、[RC.F.2](stage-07.RC.F.2-final-blocking-fixes-report.md)、[回滚流程](../scripts/home/guarded-migrations/README.md)、Home 配置、迁移及发布脚本。RCV-01、RCV-02 本地修复通过。真实停写、受控恢复与回滚权限仍缺证据。

## 2. Frozen Release Candidate

| 项目 | 实际结果 |
| --- | --- |
| 分支与 HEAD | main · `b7ad628dd8fea36560867eee03becea5b7e19f3b` |
| 冻结前状态 | 已跟踪修改 54，暂存 0，未跟踪 37 项，排除无关 .openidea/。HEAD 落后于候选 |
| 版本来源 | 16:26:58 按用户确认冻结工作树。RC.F.2 的 433 项摘要全部匹配，含 F.1–F.5、RC.F 及 RC.F.2 修改，另加 RC.F.2 报告。未纳入环境文件、密钥、本地库、依赖目录或本报告 |
| 434 项清单 SHA-256 | `bff3e638e3dca0da265b76f914aef7299aad500e151d29514931baf452e8a487` |
| 源码归档 SHA-256 | `5f683ac3207f524d72e92887068ded7fcec54ced811056701e5ec971c95dd948` |
| 存放位置 | 受限临时目录 `/private/tmp/wrapped-v2.mcnIem63/` 中的 `frozen.tar.gz` 和 `manifest.sha256`。临时文件可能被系统清理，完整清单随本报告保存。重启作业须重新核对全部文件，禁止仅取旧 HEAD |
| 本地工程门禁 | 从归档解包，首个离线缓存缺依赖，改用已有完整缓存副本。pnpm 11.24.0 按锁文件干净安装成功。独立副本 `pnpm run check:release:home` 退出 0，422/422，跳过 0，Lint、类型、Drizzle、两套构建、dry-run 与本地 HTTP 冒烟通过。作业前后 434 项一致 |

| 文件或版本 | SHA-256 |
| --- | --- |
| pnpm-lock.yaml | `89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a` |
| Skill 2.2.0 | `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| Collector 1.2.0 | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| V1 Schema 1.0.0 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 0000_report_tasks.sql | `0795c1e2388bb5ac5c57341a79c490237e8091aaac2ff35fdc4882ed4987e643` |
| 0001_report_upload.sql | `370d0147e3d582df4457831a02837dbd9804642e796b5a00c8d5d183543d956f` |
| 0002_report_letters.sql | `c56d555d6576989b51776952047e74ce7d4ffa9fe05fdcc1ac4150e67fd0a3cb` |
| 0003_reliability.sql | `f2607f48ecb1f16982996ab385a93abdafe1e3e5222411f2ec61b2d740ddda01` |
| 0004_single_agent_reports.sql | `4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e` |
| 0005_report_deletion.sql | `5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea` |
| 0006_deletion_schedule.sql | `5258bc8cf7a015fdd6dc50fad32d574719b0eed7a1cbe4ae3f7702cba72b8508` |
| 0007_home_control.sql | `51c7c7fb485d4d70390adb54c8fc24578c091570310651cb9a384d6a7549b2fe` |

## 3. Production Baseline

仅使用 `wrangler.home.jsonc`。16:26:39–16:27:00 核实目标账户、Worker、绑定与数据库联合指纹 `409c42afd19d485589ff5608d87a19476a4c66ba65c4987f8c562b4736f9174b`。16:27:55–16:28:02 只读核对 Cloudflare 控制面与生产站。16:29:06–16:29:15 复核规则可见性、历史书签与公开配置。

| 资源 | 变更前实测 |
| --- | --- |
| 域名 | https://wrapped.codetoken.cloud 自定义域名指向 codetoken-wrapped production。workers.dev 和预览 URL 均关闭，该区域未发现指向此 Worker 的额外普通路由 |
| 旧部署 | Deployment `2d3bb6d2-8162-40cd-abeb-b1772e098c11`，2026-12-24 11:44:59 UTC，Version `c4f6e379-5ef4-4e37-a767-32be258c9a5e` 承接 100% |
| D1 | WRAPPED_DB → codetoken-wrapped-db，实际 ID 与 Home 配置匹配。登记 0000–0005，业务目录 7 表、21 索引、24 触发器 |
| 主队列 | REPORT_QUEUE → codetoken-wrapped-submissions，目标消费者匹配，批量 10、并发 2、等待 5 秒、重试 3、间隔 30 秒，死信目标匹配 |
| DLQ | codetoken-wrapped-dead，消费者匹配，批量 5、并发 1、等待 5 秒、重试 100、间隔 1800 秒。两队列保留 345600 秒 |
| Cron | `*/10 * * * *`，未暂停 |
| 限流 | UPLOAD_IP 6301 30/60s，UPLOAD_TASK 6302 12/60s，TASK_MUTATE 6303 10/60s，TASK_READ 6304 60/60s，UPLOAD_ADMISSION 6305 60/10s，均匹配 |
| Clerk | 公私钥绑定存在，live 公钥与页面配置一致，所属域名匹配，公开环境接口 200。未发现单独的 NUXT_PUBLIC_SITE_URL 绑定，首页包含目标站点 URL。未检验真实用户会话和双账号隔离 |
| ASSETS | 绑定存在，资源实测见第 11 节。未取得独立的生产静态清单版本号 |

## 4. Maintenance Window

**未启动，未授权。** 授权仅覆盖独立快照。未公告窗口，未切流。后续须先核验第 15 节证据，再提交具体操作范围及窗口供用户独立批准。

## 5. Write Freeze Verification

**BLOCKED**。当前授权读取区域自定义 WAF 入口返回 HTTP 403、Cloudflare 10000，无法据此确认是否存在或能启用全入口阻写规则。未取得替代阻写、人工与内部旁路隔离、在途请求退出或连续稳定快照的证据。0005 尚无 0007 数据库开关。未设置 `WRAPPED_WRITES_FROZEN=confirmed`。

16:27 聚合结果为 3 份报告、2 个保存版本、4 封寄语、0 待删、0 退役。统计任务中 1 条处于等待上传且已过期，寄语在途 0。统计及寄语发送租约均为 0。另有 1 条无正文统计回执，后续关联查询确认所属任务已终止，与过期等待上传项不同。未删除、重投或修改任何记录。两队列当时积压均为 0，瞬时读数不能证明停写。

## 6. Recovery Point

生产库创建于 2026-12-23 13:42:55 UTC。当前、1 小时前和 24 小时前的 Time Travel 书签均可查询。6 天和 29 天前均早于建库，查询返回 HTTP 500、7500，不能据此判定保留期限。实际套餐窗口、恢复执行权限、隔离恢复演练及删除决定对账未完整确认。参见 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)。未停写，**没有最终恢复点**。不记录书签或私人标识。

## 7. Database Migration Results

未调用 `pnpm run db:migrate:home`。本次只读观察下待应用 0006_deletion_schedule.sql 和 0007_home_control.sql。再次执行前必须以新的只读结果为准，禁止重放 0004、0005 或伪造登记。

## 8. Post-Migration Integrity Check

未执行迁移后检查。迁移前 `pnpm run db:preflight:home --remote` 退出 0，3 份报告、2 个版本、4 封寄语、0 异常。受保护读取校验零写入。后续须在实际停写后重新记录基线，再比对 ID、Share ID、历史正文摘要、关联、任务指针、删除及退役状态。

## 9. Database Readiness

最初两次本地命令启动或依赖环境未给出有效预检结果，改用锁定的 pnpm 及当前候选依赖重新运行。正式 `pnpm run db:readiness:home --remote` 返回 1 和 **MIGRATION_REQUIRED**。已登记结构及历史校验通过，尚未达到 DATABASE_READY。发布门禁保持阻断。

## 10. Worker Deployment

未调用 `pnpm run deploy:home`，无新部署 ID、版本、时间、流量、Worker 或静态制品摘要。第 3 节标识均属于此前部署。现有 [发布入口](../scripts/home/check-release.mjs) 在同一作业中对打包副本 dry-run、执行本地冒烟，再由 [发布门禁](../scripts/home/release-gate.mjs) 复查实时 D1 与目标并发布同包。不得把独立本地检查制品直接发布。

## 11. Static Assets & Skill Verification

旧站 `/skill.md` 为 **2.1.0**，SHA-256 为 `57c231f1a6784fa1248c0cb18b20d6c415a26787d0df6f4090fc889825e21d09`。从该文件唯一 JavaScript 代码块提取的 Collector 1.2.0 与第 2 节候选摘要一致。独立 `/collector/wrapped.mjs` 按 Home 设计返回 404。公开 V1 Schema 与候选一致。Skill 与 Schema 均要求重新验证。

旧站样本 `/_nuxt/C9n8jPFS.js` 返回 200，SHA-256 为 `8e7fe40635fd0b008290136875b1ca65b7b3ad00bc778eb400051ef01bb54056`，缓存为 `public, max-age=0, must-revalidate`，没有 immutable。候选仅在本地验证了 Skill 2.2.0、44 个版本资源、latest.json 及 26 个稳定资源。

## 12. Production Smoke Tests

仅执行旧站匿名只读基线。首页、Privacy、Terms 均为 200，`/api/reports/overview` 未登录为 401，均有 `private, no-store`。未开展发布后冒烟、生产 Collect Only 交互、`pnpm check:skill:http --production --home` 或新版日志观察。

## 13. Queue & Cron Recovery

主队列、DLQ 各自的 [实时积压](https://developers.cloudflare.com/queues/observability/metrics/) 为 0 条、0 字节。未暂停、清空、重投或恢复。正式包包含 Cron 与消费者声明，必须先证明发布期间出现自动恢复时仍能独立阻写。0007 的开关初值允许写入，不能代替外层停写。[Cron 配置变更存在传播时间](https://developers.cloudflare.com/workers/configuration/cron-triggers/)，需核验实际最后执行和退出。只有通过正式发布与冒烟才能依次恢复主队列、DLQ、对账、Cron 及业务写入。

## 14. Rollback Status

未回滚。保留 RC.F.2 前向修复优先策略。旧 HEAD 严禁接管写入。0007 及所有外层阻断证据齐全、回退包权限和读兼容性验证通过后才可有限只读。无法确认时保持维护并拒绝私人访问。数据库恢复另需独立确认，必须核对恢复点以后的删除与退役决定、凭证变更和队列状态。

## 15. Remaining Risks

- **窗口前**须提供全入口与旁路阻写证据、主队列与 DLQ 暂停和旧消息兼容演练、Cron 暂停及恢复演练、D1 实际恢复能力与删除对账、真实 Clerk 授权和双账号隔离验证。RC.V 中受控 Agent 与支持设备覆盖仍待补证。
- **窗口内**先经用户批准，再验证停写、对账、最终恢复点及完整预检。生产迁移后必须取得 DATABASE_READY，核对制品与触发器，执行新版低风险冒烟。
- **V.3**验证生产真实用户完整生成、寄语、下载与管理全流程，以及生产边缘缓存持续表现。未将这些结果提前记为通过。

## 16. Final Acceptance

| 验收项 | 状态 |
| --- | --- |
| 独立候选冻结、RC.F.2 本地修复、工程门禁 | PASS |
| 目标绑定与变更前历史预检 | PASS |
| 维护授权、实际停写、最终恢复点 | BLOCKED |
| 生产 D1 | MIGRATION_REQUIRED |
| 迁移、迁移后核验、部署、上线冒烟与恢复 | NOT RUN |
| 回退 | 本地阻写演练通过，生产恢复证据未齐 |

**BLOCKED — MIGRATION OR DEPLOYMENT NOT AUTHORIZED / NOT READY**。按用户指示暂停，生产保持原状。

<details>
<summary>附录 · 冻结清单 434 项，SHA-256 后接两个空格及项目相对路径，UTF-8 LF</summary>

```text
fed0f38a5bacb9d08a1246fc9f73d66a4dd4c4ab54f03e9f330e6fd766d4f3df  .gitignore
46da51caf6f437fd227a11c112082e935fe59bc09759de61edd063f161533308  AGENTS.md
a258ac0641f204a47c53b5212d29f70af935ee2444e32172a3fdf87228f8c304  README.md
21000737539331aa6e9cb739bbf52634f602ca88f86f9d3cfdad2f14029128dd  app/app.config.ts
e8f7b4ff45919407b8c4080b431ff357a2f87e820bfa9f3d21eeecf5828dbd64  app/app.vue
b1c3cf752ce51172e7edd5e3856a12bc00edbdb42444bde1ed701a1491b7bdf3  app/assets/css/letter-reader.css
17e3eb8bdded6f6170ad80669771ad2d74b2f57996db1bcec4bdc2a1d18561bc  app/assets/css/main.css
1c6e909a4586b2314a7b3b768413895132bc50779c2d75225c30f116560e5000  app/assets/css/report.css
29ce6f111d9711289b1fd868acb034c302dddb56183cb4884340e42c9cedbebe  app/assets/css/wrapped-login.css
958903e57777fddc0a65ec7b76758ed5c55ea21bf57e5eacebbfacfa2f257c09  app/assets/css/wrapped-sign-in.css
add9d7531d1b21646317a8958e38fc727506fa39d24bdecb44154d943c82753a  app/assets/letter/marks/LICENSE
663b6c6036d4b6591926c4dcc86c7389ec6fe3befb63aebc65c2f733509abb7e  app/assets/letter/marks/antigravity.svg
06549cf6d8cacd688ed083fd7957ac8e41a8922187a107d77c4f06de80df04f7  app/assets/letter/marks/claude.svg
d02ee48dd47c957f79765ab438f5a76b76e3dea604b640ed08a68a01d8b77d83  app/assets/letter/marks/codex.svg
0a104518b4f99b2dee442ee9f437bc24818dcfbbbc40d0d3d7419b9d51e7bec1  app/assets/letter/marks/grok.svg
000080128790ada223fd9edd89264e8206b4a80a110b6ab69f68a3a35f512737  app/assets/letter/observatory.webp
4d468260a9419e3e285ea1659fefcd5368758af4ca16cf9f38230fd19f5a42d9  app/assets/letter/portrait.webp
f1345e2e4e6503628bfc9cebd8c6c88c35189262b32a3bd011f869ffc9425d65  app/assets/letter/wrapped-site.svg
57a8af51820bfc92ee5826a799eeaf25a34761bf1c3f080174b8d0cb051482ab  app/components/CreatorProjectDock.vue
bbcaa5d825e1d5099faddf63a96a7491560a5d97eb9f039ead6d8b2e913011e4  app/components/CyberpunkCodeRain.vue
467177deffe3401f03c846c3c653d79f7abfbbe2038470543cb1b2a3e2048975  app/components/PromptBar.vue
5ee91b1a8dfb553d500a8b9f8c94efe0b0b93a161dc7910622cf6397e3f76b08  app/components/auth/Actions.vue
3e25334931412a027c84cb260bb04bae3ba77c1b2c73b1aa15b3861b61826ec8  app/components/auth/ClerkActions.client.vue
74a5931df20521b06e1abde2fa9bb088e09fa38acf3ff62227bb479f24892541  app/components/auth/ClerkLoginPanel.client.vue
af803a867cab9a85c6ad38f5e887fde941f188617797a8282f03463006280b3f  app/components/auth/LoginModal.vue
5f67eb8c732307a8f9f629e8cb4d8d6a44be69d83646b2d182d74b4e6581e943  app/components/auth/LoginPanel.vue
72a553d689ee6a9309486b7f5483e997b65b62254eae405ac37bdf08c4196cea  app/components/auth/WrappedAccount.client.vue
a9c99c17e23f3ecd9029627d821c710e8e0e916c86ca00ff509736110b6d0a19  app/components/billing/Account.client.vue
4142a6b5c4a7f1f1a3940fedb0add4b58b27936bc9f3c86ebd6f585022244e4c  app/components/billing/CheckoutButton.vue
352864158b88ccaae176059bbb3fdedd5ee6e4fd74736ecebb50c210898fd3dc  app/components/billing/ClerkCheckoutButton.client.vue
2719328810f1e0281edb6e86025454792ae9337d21d1873c55aba54ad78f6f5a  app/components/billing/PaymentStatus.client.vue
a8ea28438981ea903dae8362d6cd5ac4a75893623d97bcd0d4a876c6fdd162fd  app/components/billing/Plans.vue
c01e37c24ae2a18a2d89c4d86ab9479d8f9a20035fedbc0c1f86dc03ccd42a1c  app/components/marketing/Article.vue
3ca1694254074f9e0c13e5fc7adbb3716a1a8f12b72ba67d7b95e6a4e67181f5  app/components/marketing/FeatureGrid.vue
85677287dcec1796d96b2fd9ad4da1de0a571f1a17fcfae68cc12503fc1a027a  app/components/marketing/Hero.vue
871c34892dbce50e96cb03be50d81f0ea0ab6574e0e7693bd29b383891ddf280  app/components/marketing/LegalDocument.vue
8eed38a4c5ab409b452b43e13ee3760a20896b48959ac72273f3d711880715d5  app/components/marketing/LegalLinks.vue
748a480b95330117952f551e33cc3969018d73de5242149cf463048abd18a497  app/components/marketing/SiteFooter.vue
66ef00f812fff7aa7b39f8f0a5b3cc4d601f5da1b9dd74d0dd7f36f38388eb6d  app/components/marketing/SiteHeader.vue
55606abc4aa8ee029b7e15956f4fce5283b72c9997d8ea42646d74eeea1ba22a  app/components/report/LetterCollection.vue
e4ee0e1230cf4750c0dcf9ef05a6d870aaa548af951757b1a267221a34dba928  app/components/report/LetterLedger.vue
e40c7d7aac09fd80f4b9beb881006f6593648b74f7f39e57c8d4204c54e5c0bf  app/components/report/LetterReader.vue
ff2e306be5888ed56d6f86311fdb2da92e87eb86de86384e78b0a90d9ea0abcd  app/components/ui/AsyncState.vue
30b0069e9ce474811736b105796754e70dd03381dd3cc51d58a91bc38f677d54  app/components/ui/Metric.vue
a16f563a5b485c041b7b4eded11cc0ec78569bd2dbc8cafebc4ad5d51e5d30aa  app/composables/useCollectionPrompt.ts
653b4e688d02a2bd981474d7b58aad930d038cbfb1d2fb775d4f556a2381ef0a  app/composables/useEnvelopeTask.ts
414f1623d4795fbfd4fd121b8694eafcc35577bfa57bf7c19832ba694dd93c34  app/composables/useLetterPlayback.ts
e48445823fd5f85ff0dd9d2f28cbad1e0bc80549a695eaeb954f1a45a7f72fc6  app/composables/useLetterPrompt.ts
d97775c06f1f6ef9ccbeae551da1477666fe35e7f6fe4d0559b3c42b5b34b05c  app/composables/useLoginModal.ts
cac52475b45b1c97f470173edf47bf431dfa0d8446eed1434b125edfb704f482  app/composables/usePersonalReport.ts
1e6a8b7d54eca271d4dbd8431ad8264dec3d1889c65352d7c3b0857cfcdb1bbd  app/composables/usePromptLogin.ts
6abe5841e6360ab46929b24e53eb11d9eb0e275bc66e2212eb0bee65bd274d79  app/composables/usePromptTask.ts
5ce04fc5bbbbd45b2608c5b1557f83070752e871c12a08455cd3b0658562b911  app/composables/useReportAccess.ts
3f2787ecb39ca5221fdee9bd7c4f65f21d8c419954fd626474d7338e6f45e14b  app/composables/useReportLetters.ts
ef115b4a59e92ae52029c6499dc3fa96186d2aac0c1a33ce6c0bedf9af8b98de  app/composables/useReportLink.ts
a55a6dbb09bed74502e60d9e50cf7d01d24d9a3dd1dc23ad145cdfc90f87eda7  app/constants/collection-integrity.ts
4dba8c181cac8cbcded58630241f522b4ab6c9c3b3aee92b2b9f1ad58a342197  app/constants/collector-integrity.ts
13490103b713aadbbec73c2abe152ebf03d719cee5b1e2969e89c5d136256b1e  app/constants/creator-projects.ts
7f0b8cc3a88d065ade1b0c7d882402701d43fd6a4b0d85b7583ab78e8c539cbe  app/constants/featured-report.ts
66f4e0f82146233ecc54bdbac0b7c31a182de2978dd4a783df9c239d9c998806  app/constants/letter-prompt.ts
9f7c52d19c8adb3a4853986530c642e76a40b6018f93da8b703881f5ecc1f7d7  app/constants/prompt-privacy.ts
f8587d0d97f94eaf3f3fb0f4638969199be439a44ee110f596948ecfcda3489c  app/constants/prompt.ts
4e29ab15a86c4b3ff68b89b2f676e417ea6b5959ca1954265f77b00b4c9586a8  app/constants/rain-content.ts
12d72fdafb53e32fa8ac892004255950b21bfbe9976acc03b864b85871050cc4  app/constants/report-review.ts
86dadee36bd215f91c2c77a53aa699f6fab085146efbe8ad2f997f38f7abf53a  app/content/legal/privacy.ts
71083b07fa6e7f80421a2abc744b79dd1d375356048bf6e0b26109d7f293ee7b  app/content/legal/shared.ts
28b32f3eb29b467c9d37dd4ed56429987ed230f0cff177a80ce343210dc59fcb  app/content/legal/terms.ts
fdaf12d2a06fa381f3c8c88bb982dd1a07bc0fa7f729a89cad580ddaa57cd76a  app/layouts/default.vue
167b5cf56f9d58148f322c48db07e6bd18800aea04ed9288a36ad6b4c71e36a4  app/layouts/wrapped.vue
fe5c014e5d9173ddeea95153f33d26320bb403fd09d95a9f40484e6bb3a9a1a7  app/pages/dev/design-system.vue
3ca819fe664c35e23a14bc7bca6448ab17d86c54101522437034ec560214bd80  app/pages/index.vue
f19e18d0327e3d4487230cbd7d8e166ed2c514627634676281656287ea1c3c05  app/pages/login.vue
0365aeee60db9f4a4f1eeca68ff37fed0b58dcbc77fb11de5e01eea0bc5784a2  app/pages/pricing.vue
091c8fbef3aa6b09a615aa8365b8ce86affeef55b169dc2f9f642a7d16e74955  app/pages/privacy.vue
47910d6a25b518acfa8bf4d4be040b50af07073be2d0a101dedcb28df466eac9  app/pages/refund-policy.vue
c97770520f2adaf5c8604ee27cc5b97b7a355f7bc6e576455a03b5e9928be92a  app/pages/report/[year].vue
315ae1b8ad3c6ba0b9134e6c61499ffd9089989c1a668cf7952e595e21610c95  app/pages/terms.vue
f71a4afb942348ea684a3849d9624fb0e4e9af0f41ee30450344e9ab84f142dc  app/plugins/analytics.client.ts
dd680d0a525cf89a4363d920b4e5e14b0880860809ec4b7c66cb53df2fcc6114  app/utils/envelope-poll.ts
c31b3ff74bcfa38b05c346e9dfd5bafe410eee07a9cff8947637483cced3fb1a  app/utils/prompt-clipboard.ts
624edf1b7f8605efb77ee7508b2e4cee9ee5ae0fd67c7708af3ac7cc3dcfc2c4  app/utils/rain-sampler.test.ts
e4fb84d78c182faf8d1309f3576fb2f8e4894b75c9702694109c4e6effb56bf9  app/utils/rain-sampler.ts
ee438af0356bbd1f1f425e4a1cc7bc15ff93ceb3ac3c8d939a65ca10f338bad3  app/utils/report/annual-print.ts
173e61aac562c212615ae1c725b9b2a5fa3aee87577ee26f77d087a74e9756d3  app/utils/report/artwork.ts
8efc991a37c3764077edb4a1bbc3048041af6a51f0a384d5d444b67865a68b73  app/utils/report/companion-print.ts
ee50ab973d8950585aaee237e797dcc2066f1c038ee91a78231b3c566e4167c9  app/utils/report/companions.ts
3959de7af2b471a746d97348b3edf30edcb2bada35c1421c0b094ee49bd3df06  app/utils/report/ending-print.ts
7b5c83a0a40ee6e90c930975735e0f9fa6d26e962288d4ad84337bdf710ec44e  app/utils/report/envelope.ts
e9986b34a2565be3626c5129510e6c7b52cd03941764b6ea5dbfad4b7e0756af  app/utils/report/habits-print.ts
47b6fd7321f58ff6342bdc1af031556284843ba59bfbd13e8040268a292fcac0  app/utils/report/ink/OFL.txt
271ee7c4a60b1be2ba13a66990e7475c76c982ac6e906c9db25139976282f6b8  app/utils/report/ink/caveat.ttf
3034c8151248d91d13707967d049bbe538cdf67a5ec8e87e4d4679cf287a9569  app/utils/report/ink/index.ts
54b2eb23e103e31ee7e6171b8a8e3882a2bc58e65ab0f9f597443f13fb14707d  app/utils/report/ink/renderer.js
3066557d2828839e0ed156f79f80d0d13e0de94663cb590c85242f4347c9b660  app/utils/report/ink/signatures.js
653ac8b256bf0280462ad5a97c29962c1177bfb75a99fc5597e1781727df58be  app/utils/report/letter-book.ts
9d8a6c5fa837de5d2b1436576c2be14cec5435af9b499eeed3fcbdf118cc9f60  app/utils/report/letter-data.ts
3b7f0f82632215ab092b85b37688ab881143203f72a1a23e0076fe07fb52bf30  app/utils/report/letter-export.ts
fbb413e54796d4cb90fb65ed2a712da9518cf9d2e051ec533e63d8328574545a  app/utils/report/letter-fixture.ts
aebb6d5d26032982b344c7767a6e5e31f3327b9da362889262da6f2b16791499  app/utils/report/letter-pages.ts
23ff7c1db148d8c1689e1cf49b54a47b83e104f21479bc5d757f8f78af7e6683  app/utils/report/letter-plan.ts
7cc2d8e134f8f1daada47d87baf3378b51e6259ab80b74ce6dbb01d0f831a614  app/utils/report/letter-preview.ts
5b8230bf4b8bf2328418b9cff9b484245c21b780ed2b4690da0bef53abefbabf  app/utils/report/png-stream.ts
bd1f3390f91c4ae572b3f2eb7c3c04dbb27bd7b0eea8ba408a9f06f275090477  app/utils/report/sound.ts
7830dac1e1e0a39ec0b5aee809c347bf16b17185da25ca282a7a35dff4484a6d  app/utils/report/stars.ts
c853d2a04c823b30222c40c7d908d850302054b07c1eee0ccc9fd57bd351e855  app/utils/report/stationery.ts
0db0ee4bd4a9472a215eda839328a5c5e8d21bb8c7aa6cf30348a92ab82df27c  app/utils/safe-return-to.test.ts
895784d5f242f17c8176bc008e7e5a1ad6657207982f6ab936f7db52c5b55a6b  app/utils/safe-return-to.ts
7ff1d148acf1adbc8c48525e2b0fbd16a83be9515f4883d85d38c4b3929f4086  database/catalog.sql
9986b35c4fe34ce712398dfdfa30a2c3640b97e49c8ee80457b63e49341f067a  database/configure-products.sql.example
54ccdda399d94531ac08988cef34ed1777c020f6b6388d6572a432f639e54780  docs/agent-field-mapping.md
386b6bcbb70db2a43c6f84052c2d5e7bb87793613db622309513f1adc1ef4766  docs/annual-report-data-audit.md
f945d81c16ddc77f6803e1d4dc9fc2044f5f57474c479e20ed02b7e31d400952  docs/collector-development.md
dae064d5aba82b3544c01afa033a1546d13276e2ec01dd8a6ac72e65fd05a45a  docs/collector-reliability-fixes.md
9a1112bc1f688fcfcd5deca4da8c1d23797c04eef8f1f8707a63650fa5019af6  docs/design-system/marketing-article.md
bc8a77ce2b4087720ce7bf21895efc916bdf9c2c19032199ed65967d4e41a89f  docs/design-system/marketing-feature-grid.md
064c927a1786dce6156de2988f3621199b034e874b04689008072550a6f7536a  docs/design-system/marketing-hero.md
e0dc976433a8ce75602163cef9111b7126a4285c62d64d84d1d1353647b8d5bf  docs/design-system/marketing-legal-document.md
97d6722d9f27c82928a288c5176a8a9cc119c75593f4a781b42262d2be007681  docs/design-system/marketing-legal-links.md
df3809dfa6c5b51fe2e289f5cf95b2671edc7d7b3ab7d11dd724526d4257be94  docs/design-system/marketing-site-footer.md
1fb912caae032c4ca983addfd298f3f1dea2ad07a627ba5ff5919341d712f769  docs/design-system/marketing-site-header.md
ab9c017a63a84af88f97976c24f34fda387666f6956e4087f0bc1efe63dacdef  docs/design-system/ui-async-state.md
8f18a53cc83f68380bb18574e6c60e5a0a266e270614835084efe7c2f6960969  docs/design-system/ui-metric.md
ebae3886622220c3df353ef9243064a175ac2e112c68074332daa0fe58c8787f  docs/home-report-link.md
982c7f4f4874a83d1197057b1809560b5a5daed18a4314d588bca820ec927f72  docs/letter-experience.md
2d584d201c8de78618277b5c8e6290e30d5e29039e7522c9723ce7f47da8c6c6  docs/previews/letter-05-1/desktop-1.webp
0e7876612d3d53592f55557cc4d086c3da26d55ecf3f239a5b6722f1fb4b8acb  docs/previews/letter-05-1/desktop-2.webp
eca4ea7bf086ba8f8d6418b2b2b826a3fedcd3765ab0c94a37f46a87dbb4e76a  docs/previews/letter-05-1/desktop-3.webp
593e8beef69130d2a396fd2fc2efd93989fab85cd4929eb769d085ff7654544e  docs/previews/letter-05-1/desktop-4.webp
7c84ae58c55522326ec7f25291d740b23bdd1d4cabf7bad246a8150a86c83a9f  docs/previews/letter-05-1/image-prompts.txt
cc111cfe9dbe5728bf15dd63c277f425bfeb4d1185599bf8e5978636973e7351  docs/previews/letter-05-1/mobile-1.webp
201036edee905ba684c72c662aed213e60de2fce184fe6ad3adf8cc4a095733a  docs/previews/letter-05-1/mobile-2.webp
1f906c889aa03c6842943635f0d0c22d0bdfbd1dccce6f6952db995750202613  docs/previews/letter-05-1/mobile-3.webp
5e0b79054b11139c00ed61c67fa73b843b4223474a6d29fd836930c29cb8cad8  docs/previews/letter-05-1/mobile-4.webp
1c2c227c8ae6e593aba70f7732de39d109822b0ff5fc4cad55242f70725605ff  docs/previews/letter-05-1/multi/all-nine.webp
7f043b7f4f82f7efb3e50738ac09ac43c4e97008a25ecaeecdc4d5b77186fa9f  docs/previews/letter-05-1/multi/desktop-1.webp
618ca53d3fb1fc19375bbd921212cf6ba0e1c4820665de49ea2f25d74fa0b87d  docs/previews/letter-05-1/multi/desktop-2.webp
2afa27205dfd3b14612b251f4972cb8f3bb4f17a71a5be3e5a724b761569df0b  docs/previews/letter-05-1/multi/desktop-3.webp
9476c15e08a3bfe713365a8c11075496aff76ab18ed331cb54a19071152ae291  docs/previews/letter-05-1/multi/desktop-4.webp
9d6f2a1b070fbab7f0c94713be810831aa413e0b94d788ec6651f27d33e1db43  docs/previews/letter-05-1/multi/desktop-5.webp
150b5ac3da76da9628f5e82ed15a6a584e48bc75a1da28e1eae29f0f490e4575  docs/previews/letter-05-1/multi/desktop-6.webp
4a78d5cdd25f13f0e0250d682ea1da543bae2888b3faa27084a4f8ffe2de15d5  docs/previews/letter-05-1/multi/desktop-7.webp
2bfd05b49d60091c44c2647c892085208f4deaa17ca4823020b6623c45025ca0  docs/previews/letter-05-1/multi/desktop-8.webp
05a5caf057d4d4fc240ac0d59880588a1fabd5c5ecaabf9991048a454317c08b  docs/previews/letter-05-1/multi/desktop-9.webp
778682da4d0854494796039867081443ea22d0747bd241839b72a75d2ca38db4  docs/previews/letter-05-1/multi/detailsp.webp
218d2b72e9f13a0829390e59ae0b6e9bfdb14b155bed9c2800698bb4093a8e90  docs/previews/letter-05-1/multi/highlights.webp
45347759fd7d0e1fdcdb85152946a4932516e87f1a9c68b2d1679cc249504094  docs/previews/letter-05-1/multi/inboxd.webp
02b805155631e5d40c405d8fba2ee9392a1c1939615c73d587df8f1261fcd092  docs/previews/letter-05-1/multi/inboxm.webp
4f2687226bceadd4c33c9ea0daa1d5368e9c24ee5354af2c240722d337561935  docs/previews/letter-05-1/multi/inkclaude.webp
5c63df48dfed52074d9ae5932de18a7e013e81f34c112517aa1bd0b1267bc78a  docs/previews/letter-05-1/multi/inkfirst.webp
afbf2ff72c198d6c36858ceb1bdec1f4b88d0fed4e2069c9428a1e4038eb3b4c  docs/previews/letter-05-1/multi/mobile-1.webp
63e168cf186921db263eee1ff69fa15bb3188c56ae69a93a40e4e4793acfd7bd  docs/previews/letter-05-1/multi/mobile-2.webp
871b09b064da4865009bf3dd287f897ce4999cc4fe377589fd38c2b21755521c  docs/previews/letter-05-1/multi/mobile-3.webp
0a433bcd75ba671ce4ea13bccc89efa0a7c4b27b1d4d1dca019379f98954ca5c  docs/previews/letter-05-1/multi/mobile-4.webp
e392288d19ba3cf9c3272b7983e9c4074cc164e7485034979437d71dc1051ca6  docs/previews/letter-05-1/multi/mobile-5.webp
7d8ac2cf7c4ae6b23b1261dc10f2eb371dc8cd77a59d152e1de7532861403bd3  docs/previews/letter-05-1/multi/mobile-6.webp
b56d8f01b08223676f92c399fa67da861a9e115ee9df672106f5c27690694751  docs/previews/letter-05-1/multi/mobile-7.webp
35b81323ec86491997517ee7d401c7abc46df322901443a3e1d7af63774f2a68  docs/previews/letter-05-1/multi/noletter.webp
d6fca709e20264f23d684e0bb2fcf7d9594ad946fc2fefc194d4d7fda1ae410f  docs/previews/letter-05-1/multi/partialdata.webp
38079dfd9064a3e9c0dba1ff202a7c04e5f29c7300f3c6ff0dde539685a3b67d  docs/previews/letter-05-1/multi/partialledger.webp
e53104d321ce21aba319ec6d29f49ebcd8d7f310c3eb7f133793d88859e784aa  docs/previews/letter-05-1/multi/phone.webp
fd96b9445dc0e8465288213fd6ab72f639a96781e6b83d030b032a7aa6c75f2d  docs/previews/letter-05-1/multi/tinyletter.webp
2568aebefd45ebb348e8007894c923fc7802f4b5ae239ee2efb5cff34469918c  docs/previews/letter-05-1/multi/widelast.webp
fd44b7b5688ee8e0d5c2ab5153ecf9159ca5fa894065496934472e3c4a7fa681  docs/previews/letter-05-1/print-preview.webp
9dd0b4a46a3797776dc0c13569b5b04870bdc62a94dcb6cf9729cb490afb9596  docs/previews/letter-05-1/stamp.webp
1e8c32d947b0242bbb3a976c24554043d8f3cfbed217c81d6529057771608c3c  docs/previews/letter-05-1/writing.webp
a4baa9e785659bd6fbd63c69fa1f09e10cb6f372e7217035f22194c0ad85454a  docs/public-skill-acceptance.md
38d6fd2c6aeeecb88e2cf78732c745e47396b316b16ab872e320f81852246d3a  docs/stage-06-1-clerk-production.md
04a8728674871475d8a1ec31cc38c9ec878887cd60c748ee0f0c0c7f4332c1fa  docs/stage-06-2-report-tasks.md
71801ed05e78c4e3d20a499b6e6255211fd85ebc722de195b272838c4470499a  docs/stage-06-3-report-upload.md
c73455bb8b4c2aa952c89f0a4cc6d4ee1f06ca8575258585cbc5b557ceebcec7  docs/stage-06-4-multi-agent-letters.md
bb02a3621f0253fc9391731a3b550238c01ba1193c664803e672911255d45c9a  docs/stage-06-backend-review.md
304847da7fe8621f669e9851f74d593477a437df7744e4e1a3bb6498c122a955  docs/stage-06-f-backend-reliability-fixes.md
7771fde6396d29b97769073d3660630e34e26b7cfd2592a64ebdd47054e6fb6a  docs/stage-06-v-production-verification.md
5d723a571f7e2eb303c9737b69cc27e6310fb934f86a4055d3e0e538d15ec13b  docs/stage-07-1-dynamic-prompt.md
8bb75629e73ea180aacec7264580e6aec0757e01884f82b4ad7ceacf035dfffb  docs/stage-07-end-to-end-review.md
cdf102418a35b310065a0600ada3279b45e6ba76b00d192645be95c8c0d4bcc6  docs/stage-07-final-release-readiness-review.md
acb131ffb06e3db8404d0a5f19bc5588fe35f1f9a81d66cd6491088415742ec9  docs/stage-07-final-review.md
d6806b80858bb67f0bc7b215d3b7e629c4816a80ab26d0060bac8b136e86a351  docs/stage-07.2-dual-mode-collection-report.md
95be3ab35b084c9271df55b9b533245c64d8e51b2a558bfc1dc9f871eb3bbf5f  docs/stage-07.3-unified-skill-and-agent-letters-report.md
6a4ff298ea8fd74859949536c1de57c7b49b8e6488e9fec0e1360b01bb5170c6  docs/stage-07.4-report-status-envelope-unlock-report.md
f5935c92b8736171ceefc330f1d452e6722db192e222e32333a0381d6819871a  docs/stage-07.5-real-report-data-integration-report.md
0059e0b0f05daba23d8a1a4630014dcfb996a28062af419b8e576b1a8fa162a5  docs/stage-07.6-multi-agent-letter-integration-report.md
8146b9a6704f0b5be4e6912e65f727820351a56629047a85fbd0fccff61e0b99  docs/stage-07.7-report-access-version-management-report.md
1a7986d3b7c347665e9906a9c5e2bc44d263edd157e42ba427ee9b26a13f0a75  docs/stage-07.F.1-data-safety-deletion-reliability-report.md
c86f0c3887735dc31ffd64bdb489d18c071ed395206813ef0d82b76fb95a1857  docs/stage-07.F.2-build-cache-owner-boundary-report.md
730ba987eb7444a1fa663cdd8a1a7c04701d7fcffbab997a2b029ae1ee1b6bee  docs/stage-07.F.2-decoupled-collection-upload-report.md
fc3be4e7a567f172257f59948f103f99113ca86b8f96e5128dc01c912ac82ae8  docs/stage-07.F.3-build-release-gate-report.md
02a2559dd7d5fff921dea5c00aac832bee9af58d1c10694a2b258a57d60fef9d  docs/stage-07.F.4-performance-reliability-report.md
dc86fd51ca5cacb3ef69a5d501c73a78ce93478fc7a130f99b14957e50e467ba  docs/stage-07.F.5-ux-report-management-fixes-report.md
6ce6804a73ef8ff88866b77028988ccd5b6a1208dde0e070904720bc8df95567  docs/stage-07.L.1-legal-pages-report.md
5660dd007eb8eb3bafce450ccb8b5db0b5d08320b7fd6b5a06fda9ee3c38eb92  docs/stage-07.R.1-single-agent-report-architecture-report.md
cefc3dd83f04b0229eae03f819f0ce3bb95535d9885c35ec06ec2bd89ac65896  docs/stage-07.R.2-single-agent-skill-prompt-report.md
46b04024318e317a81382e54e8d8d7585bd5988a2ab9f80ee4e1301c4a16cb7d  docs/stage-07.R.3-multi-report-management-deletion-report.md
7774df670e53770b6295a6c044b5869cb5bfdf9d61cc2fa24dd7e965b5637b53  docs/stage-07.RC.F-consolidated-release-candidate-fixes-report.md
d517e7d384e859344edd32371d5b4e59a48a9c130913dfa1f3a070a66c76fb8b  docs/stage-07.RC.F.2-final-blocking-fixes-report.md
bbebdef18526248c3f92f2cb70c7afa7e50c9a91f8c912d701458e29d37ec0ea  docs/stage-07.RC.V-final-release-candidate-verification.md
142f009c680a3921202ca31d96e74fe64c9d633c4255d5b50e4872f46f612fe3  docs/token-accounting-standard.md
59d65b4c43072326a1c3f5a84536cdb9ac476a9de0bf3f5835b7ca7cdce8b116  drizzle.config.ts
d56c012e7d9b84af6fcf20a1ff0f7ec061903a13bba22bec092f9f5d5233f387  drizzle/0000_fast_magdalene.sql
41574b68ad7e2f2c28bc94fdd581fef484690accb16928a6add5103898faea91  drizzle/0001_stripe_webhooks.sql
5040896ca8b667ed2f68c91f86f5081fc2975de76e8e57b2adcb9ae7019078a1  drizzle/meta/0000_snapshot.json
4288c54b893aa1a2aa0b53914b7de50358872ee2543e43ff95fef7a30ee6a0c6  drizzle/meta/0001_snapshot.json
a51d4f93ca1556fd45eaaf57744c3abde4614d4cf8b09d77c2f966483761ed6a  drizzle/meta/_journal.json
d8389dd8cb28d08d8ad21cf724400a3a8a50d738cc1c249fdc23411e891a41c6  eslint.config.mjs
d3eebc6cde1ac192af378fa6d22f1b368a298e5c5cf10e3641ffcf9d05c0dd66  nuxt.config.ts
466f4f2728b91643113c4ace7cae5bb353453a971dfd18f95bc68700b805dc98  package.json
3019428358704851d20428050cf06690e9c05875960a2230152fbe2048d61908  patches/@clerk__nuxt@2.6.21.patch
89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a  pnpm-lock.yaml
db68e87d8cfcab37d79b388bc950d146880fed1cfef798fe06abab823d4c3d22  pnpm-workspace.yaml
5501f713602e4960a52d096d6a4afb72b5d163c5bf27173e93da41a6837e3a2d  public/aster/unbounded-cyrillic-ext.woff2
c3880f0c5afb7890a102bc4b9c8257703664388f708b4be880ec5f5f68e8ea9d  public/aster/unbounded-cyrillic.woff2
ed84482df7b95e6a56a113de1ba2a8d54337f499ba19d54ca697a7e15427ff5f  public/aster/unbounded-latin-ext.woff2
d7f07f8a308ce0a7287d79a65a85cfbc0f4741ef426bf1a3902d24392cc71723  public/aster/unbounded-latin.woff2
54a956ea5b2cfddfea2d336dd36bfcba64f40fa8b2d41685d9d4edf4a2910ab8  public/aster/unbounded-vietnamese.woff2
99d82a51a79f1e1df27b2f62d8331b8c0991a1fb0e6dae2740506de09ca40688  public/codetoken-logo.svg
111dd604e315287ca86654ea9c33cc88882103b04f00a00f9f11070e332c7430  public/collector/codex.mjs
c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030  public/collector/report-v1.schema.json
55edd0078df1a37333cc8c59937aa039a34486f2b21953868c2a37eca34a858e  public/collector/schema.json
4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447  public/collector/spec.md
e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d  public/collector/wrapped.mjs
58fc7a2fe65afafc41e83bc5a3baaf017215fbdb9f5aba5885ffb8f5621a34d1  public/creator-projects/deepusername.svg
f17705de1fd391b212a9d5239df56c5bf6a16b83d85d2c64de258ad8b71399b9  public/creator-projects/nativetype.webp
eabd866d1e92c703bff7961a5f13dc4ae146d4abd9a9adacfabfcf5bcbe10b93  public/creator-projects/webify.webp
c541fff67146ee94e4ac86c2bae97eb73146c3eac1d96943368f717c90110684  public/login/envelope.webp
3643d6423b955c8b9ced3c00a18160fc5667c5771dbacc6c51f2506b7a4ec6cd  public/login/github.svg
f81665d5306b4999eb2a263b7fea74a5b7a84de9a46b9ee6297dddd5ac6b778e  public/login/google.svg
e01f7cb800b3598f81c53d56d3939ff69fd8e5f93c1b3889b549edced7d6cc67  public/login/mont-bold.woff
0ceb8af64c9c9f5acd8ae7942607931a5c872017f83314b8abd1654b0b564a55  public/login/mont-regular.woff
d6c046fa85a2ddb5655053bbea7a0ab4c6de86d46e94f45c4153e4194c08e314  public/report/cormorant-italic.woff2
de1ba01dab8f79cc5e61b490d39712719b7ea810d2e94c924320af9228513646  public/report/cormorant.woff2
1da168ae32fa4a19e6790a9735e8d6c9c9a4a533210c9c4d83324bacf5f19ccc  public/report/envelope.webp
96e6700a8163373724fea201f23c0e65c3bdf7ab9f2249246ef7719efb9a5481  public/report/font-licenses.txt
5bed8f3814a9d8a925b7bd72e71cc0e792231dab93f28d36fe154488ea3e8738  public/report/hand.webp
ecaa938b16f714c4304bbee97a79b7f8c37d61e0bddaf8107aa9025fd8318ff4  public/report/noto-serif.woff2
b0414ae2b802e71f9fddc9c50c2fd9be49d865bf8e965eef4f806f7cd661f1ef  public/robots.txt
a84dc1bcc8a553971897a656d8d4232644195419eb39848ce78735af2953ae39  public/sitemap.xml
adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28  public/skill.md
e38bea550e0479bff0e414d57f5585d57cb0b98319352bcbe45797c090826728  public/wrapped-og.png
d4d55ca1fa164803a4930769212a39646b4b95b20aaa41fbfe4c9f29727468e3  registry/components.json
14bded7dbe55e85738a7bedc592bf6b11a1c87c6247445357b63c52b13464fa0  scripts/alias-loader.mjs
ee3a29aeea7ae985354abc099bd9d4ae4d2f11fe9d585757698831fd4073902f  scripts/alias-register.mjs
882ac7fb409b7daeff5736b82cc851da2970bd873f36b32be788e27fb0aedb5c  scripts/build-collector.mjs
f68974835022eb41705ba9596c2a18ec5fde7dab119057f8a7b9e9f1c59f0519  scripts/check-deployment.mjs
c600f20b5c3bea44c4cbf7791d123e285aa1d973d420ee56b5006626c90692df  scripts/check-registry.mjs
f9f741d951fd41de91646ade03d6721b6e4e77e13e5b6b3fa9f1727441a14236  scripts/check-registry.test.ts
d2d0b5da232e3639640cf20596fb62b523f173d110936f5c335da2697718ec53  scripts/check-skill-http.mjs
fb4f39a904458c2347ef16896fa8f0264dc53d89f76a6992f7fdda4946d91d35  scripts/codex-collector.test.mjs
fed15826bef8fef066e4f9392b2406e1be746a5b3f531968ac73a69a1d7bf3d0  scripts/collection-spec.mjs
24b8cf8133689ab020a4c36f007b282c2c95d3a063e0522998fc478217776300  scripts/collector/aggregate.test.ts
931caa13452f9dfd212eda6312290ab61440129df4ac8d67d5031470da076795  scripts/collector/aggregate.ts
5a5e9f922b40e7014052fba5453698543bcc6a8f88f7ab1690b734040e879cbf  scripts/collector/antigravity.test.ts
2ce2740447f7ab434722540429125bb2a511d26bc2edc7e5cd45e85b4a1d0dc0  scripts/collector/antigravity.ts
5910337287e3d2eda3ef1d1091705750a52c5cdf45e4bc91583c4a55de5d68d9  scripts/collector/bundle.test.ts
74a01f81eabc42a5f344f69299e8bad01ddefbb513ff7eb2a8c623f1f17f599d  scripts/collector/claude.test.ts
2fa89d9fdc028000e1e9649f8afc25d2c1b875db4f0d6508b4823a56247a5178  scripts/collector/claude.ts
5096780d6aef3a7384ed0d10f495c36749cfc383df1e88f2c8ae812cd5a8fd18  scripts/collector/clean.test.ts
5dde6473ddd205f7c5be35d4247f050fa5c3f2be1e19796ff741c371cf609a58  scripts/collector/clean.ts
5f35e9467eb6255b89d447385c50c1e7f04a3745de684f899273ffa0c00be17c  scripts/collector/cli.ts
e56a9b880d64a00689ce59d75ed3b0b364cf89188859ba10493b0973977fbe92  scripts/collector/codex.test.ts
2cb0c256aefed9a6dc805fe3c72832e733bf47032a8c8f838f6985572769aa47  scripts/collector/codex.ts
eaf501a780214e52d07d8d1c758d4360b7ffbacab8e4f63e505c7b7ada2bf583  scripts/collector/debug.ts
fccd0a1a125707656add399da5d4c99f39285aef21eaecd12af188a7d229b0f0  scripts/collector/dispatch.test.ts
310fd37fb5b14cfee97d695cfee74f9f0bf00f0a00e7578f35f4ff70c9375ad1  scripts/collector/dispatch.ts
45b2b0f400a2ea0d700fed3135c9c69035b4c27fdf1fc7a3687916fb2510e4f1  scripts/collector/end-to-end.test.ts
fe328a5c83db26b3bee16c00012f97079524fd11d475208ce14bf3a07f8297a7  scripts/collector/files.ts
bd60ad0fb17ae541eb063798cd41eedd5eb5c46d0c7577ae7a62d77b45416558  scripts/collector/grok.test.ts
023042c2676c6c6c11935b527c99963d0a15ddc5c06e8aa6f23dc06e7733c023  scripts/collector/grok.ts
503c73762188a33309711095797e67ad6faf22f098cdcc693f25f101bdacb24f  scripts/collector/local.ts
0dc977c2d073e3fcd4cdc03b75ac53cb72a629538ec072b907c1c86dbb1a2b4b  scripts/collector/output.ts
28d201d0bbf0790ef5c628e44073a72fd9e47616cf07dc8439a65b9e639ca5c0  scripts/collector/report.test.ts
fe947b644e4011e5fdf66a4e17e6e0a1be28e55bab0893b91a01a034f29fad37  scripts/collector/report.ts
02416e44bd6f3790df9c5b43230d88cde46a957ff60bb2861a7dae3e803bf42f  scripts/collector/skill-template.md
92068541b5cc1cf744e60359d3492118f1d0e44d61750b0186c8f1258257db8a  scripts/collector/skill.test.ts
8322775b27a9e7aae5503bd2b1adf625b268fa274762d24276c59db801248e15  scripts/collector/testing.ts
c8b5d32dd4ecac04a4c623457800a0989006e672daf89462e5dca7d5df664412  scripts/collector/tsconfig.json
6216014e5ff90d1feb0005ceb40be584972bfe15b181746998755e20cf22e3b3  scripts/dev-pages.mjs
6675a65d2d665be4afd48e9dbe95f8223886bec93a9834472459666c8a75c88b  scripts/dev-pages.test.ts
23f7818c421ac532f7102f9ffef48aeec4b3336a707936de0e48231458ed9518  scripts/fixtures/wrapped/agent-mode.py
c2e0e27621cca0e896f6ec7b3cbbf717df733c8303e42b2485b5a69659973318  scripts/fixtures/wrapped/synthetic-accounting.invalid.json
b9a7cfa6490a112210a3896544939d75b8ef3a46273a3e5ff4ec0d303cc7e83d  scripts/fixtures/wrapped/synthetic-collector.valid.json
764d17d223e320cfd69cf8d7472f062d136e8b855134847eb843d02f62f446b9  scripts/fixtures/wrapped/synthetic-empty.valid.json
b507b4826b117e6c8f5bdb4ac3b557517e56786947ab827fc265f6d275e14802  scripts/fixtures/wrapped/synthetic-multi-agent.valid.json
dd9f3d7d0a529ceab7aa31276d23a9763b7dc63f6255390d51dd529a4cfce698  scripts/fixtures/wrapped/synthetic-privacy.invalid.json
0b222315e8bde6ccc15527ad8af7f2ea908fc144b47d06035db9c0e28acebb29  scripts/fixtures/wrapped/synthetic-zero.valid.json
b42e55a49d502b99c78bb059fb4a2c6478f94a4e8d76ee2fb7a1e6529f20e9af  scripts/generate-catalog.mjs
431ccb3053dc2d0f621ff090557398e69fa95e510f8a10711c2783458ef79118  scripts/generate-wrapped-schema.mjs
8171e9ee0278a47be29b48c564e540be1526f953441a8e3533d8063f48a01a12  scripts/home/app.vue
05566494d7c54584d217fc4480c193ef64167c55b657a466e92d8ce9364e39c9  scripts/home/check-cache.mjs
f3cba187e1beb7d4a32d97ad1b4bf48958d50ec550dc037e6784cd4c0a8e8ed3  scripts/home/check-envelope-tabs.mjs
c04e2f43aae713f30f393c9b434a9edec6c623a98f327c27b65e9d5869ee393b  scripts/home/check-letters.mjs
aa9f205724c565e1a884c7455469275ad8921e6f8fafe6c748e6a61f97bd73e4  scripts/home/check-release.mjs
418874e3d6f13307b77f9b047fa151f4e6ecbac12996d6c444f03e94c811d58e  scripts/home/check-tasks.mjs
7ce865f82363deca2ffeb79fb3bd94f716c5388467ce2075bb83c75c2b2c79f5  scripts/home/check-upload.mjs
51e14b7ccdc5bb09b30f29fb73c323d90bef0dc7fdb00b2a019563e8d7e0af21  scripts/home/consumer.ts
0a7c7e3d5924bc6a9b920d9abbf7a22eaeb0e09984f138b27cd07d1e2bfff75c  scripts/home/credential.ts
e845066891a89e71d39a6ecab30979949f08c7e731a867bef16edb29e961dbe7  scripts/home/drizzle.config.ts
0795c1e2388bb5ac5c57341a79c490237e8091aaac2ff35fdc4882ed4987e643  scripts/home/drizzle/0000_report_tasks.sql
370d0147e3d582df4457831a02837dbd9804642e796b5a00c8d5d183543d956f  scripts/home/drizzle/0001_report_upload.sql
c56d555d6576989b51776952047e74ce7d4ffa9fe05fdcc1ac4150e67fd0a3cb  scripts/home/drizzle/0002_report_letters.sql
f2607f48ecb1f16982996ab385a93abdafe1e3e5222411f2ec61b2d740ddda01  scripts/home/drizzle/0003_reliability.sql
4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e  scripts/home/drizzle/0004_single_agent_reports.sql
5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea  scripts/home/drizzle/0005_report_deletion.sql
5258bc8cf7a015fdd6dc50fad32d574719b0eed7a1cbe4ae3f7702cba72b8508  scripts/home/drizzle/0006_deletion_schedule.sql
51c7c7fb485d4d70390adb54c8fc24578c091570310651cb9a384d6a7549b2fe  scripts/home/drizzle/0007_home_control.sql
c1739dd9295e76258d27c5c217c5e28feed2847079eba7059589575ed8272ab2  scripts/home/drizzle/meta/0000_snapshot.json
dfe0dd0769fe6e2c6a30d67a55248935149f40c7d58dc626fa2c41ed3301a75f  scripts/home/drizzle/meta/0001_snapshot.json
bc0848ee06a2ad3b249efa51dbe35241504d0047f644d19f86283e8e91b2ccd9  scripts/home/drizzle/meta/0002_snapshot.json
099d5d03612f24ad3295a8210aaa9d9102723ce1c25041f340df6704ada51b46  scripts/home/drizzle/meta/0003_snapshot.json
9e2246492f1b6896c52dc8b117002ad7d1518d3fd4e4e1f90d80d78314dec00d  scripts/home/drizzle/meta/0004_snapshot.json
aa01a6d2ef1067712ababb0cc18a4f467a7fb009d3dacb50fdb3477803cd4b88  scripts/home/drizzle/meta/0005_snapshot.json
5158ac5e86065505fdd168a6a4417f5e90bd0c1836d8f72b5fa704499278b919  scripts/home/drizzle/meta/0006_snapshot.json
885010893eb7c49a545389926fe9ca90bae81ecd1a46a7817abdf9f91c659bf5  scripts/home/drizzle/meta/0007_snapshot.json
5f4d162f266570cf3ea42cfe7ff43a937b5571dcef8ec276cc7a0a97db3e57a8  scripts/home/drizzle/meta/_journal.json
d883d172125692c3a4093651a66ff678be75a53c5677101e0c64acc4bea79e11  scripts/home/guarded-migrations/README.md
584565f8cdac7e4124d08ac728c93d46de728f3229511b8cf2b88bd81c10f2b0  scripts/home/letters/consumer.ts
89842652add138aa4c19946386f20ae2b0fb09944c4c618949f5f4c04cf15c21  scripts/home/letters/content.ts
0ea3d84dbb4bda6971c87406e5e9189b621ee1b8fc201589d7f1f6de6e7bdd5b  scripts/home/letters/owner.ts
eb51aa9243e683565c937fa4ce23eae64e5082e15bc553ba8f5b86e0f2045d19  scripts/home/letters/scope.ts
bbda2c1dc730c562595d4cba300126bac0f1935cc68b96317fc591a00f310b6d  scripts/home/letters/upload.ts
837331fe972bdb4ee09ce4d47fb3feda75e87a6c1fc4b09e9dc5022748b91f20  scripts/home/migrate.mjs
36bf93d0b037a31bafaebe084f5ea67cb90bd927e857d73eab49ee4f486e4ba7  scripts/home/migration-benchmark.mjs
c10c7c37ecdbecaf40ecc2be0b66902464fc75f877c088d168f1de19ff6e7971  scripts/home/nitro.d.ts
181fe45d48ebff1c2dad9ad5940e64c56c0170cf300714697e0bb7e1ecfed56d  scripts/home/nuxt.config.ts
9743b6cbbacf99877d1fc03181c0530845c43774a4df13dc921f89192a939b7c  scripts/home/owner-request.ts
40f7e79561d3412cead35b52b47c0f2aa5c8a08f582425e221193646d56f289e  scripts/home/preflight.mjs
d567942f9f37120f05db577e5ff6b2e2bd0717fd9aa6419e4282ad7708f09ddd  scripts/home/prepare.mjs
850c32438fd8e4caad60c3144615dbb015f1194bbfb68e8cc914ccc9e61f5484  scripts/home/queue-check.mjs
1338ad9d0b4be922056e3de7603a19ca793b1c3a74f7a283fcd1ac2ab30b9b4f  scripts/home/reconcile.ts
5a5b7af888ef544da70f8518859b8237fbe424c88c1e0a56957aa8290678c5e3  scripts/home/recovery.ts
5b834a56442d15076acb219df3126c9fdc02a5bc6c2fd83eb95555fb22d539df  scripts/home/release-gate.mjs
17a9bb187214f3f156cf89a5006670451a71a5fd7eaf08af0b2c2a35c2baaf06  scripts/home/report-deletion.ts
5f5f5ef91e76f9031cd96a44394b1252fd480f1c34c213fd540f368433be46c6  scripts/home/request.ts
c829b96e8a6f1be6eb2641b98ef7279390f38fe78fc69d029cb6534375643385  scripts/home/server/api/letter-tasks/[id]/reissue.post.ts
5527adf6a6e7a435225c38fd064657f2904b45a0ee34289469880797773dfd1b  scripts/home/server/api/letter-tasks/[id]/replace.post.ts
76c5ceab11f738b46ff9bf260593bb038d3bcf5ba6f2e62bf9062120cf45a5fc  scripts/home/server/api/report-tasks/[id].get.ts
828237573469d1a8aa678f1914e001150defd6b61b4167e585d20c34ed624802  scripts/home/server/api/report-tasks/[id]/cancel.post.ts
1f57b7ae3e9ed7545eb8d631947f2b7cbdfa6eedcd0e65dc3f16c8aac79ff7f8  scripts/home/server/api/report-tasks/[id]/reissue.post.ts
ef2bace41b5f8f3c2011b0dd689634953122449ba1a243d1b0e098baa967fc1f  scripts/home/server/api/report-tasks/index.post.ts
7ad1609b39aefa43fa99d148293140b99ee070918d5d5d4e9d5380e87a2a70ad  scripts/home/server/api/reports/[id].delete.ts
5d8e911628bd4a39fdf707aecb1344fbf411c480b0e933067b0035da98fc5850  scripts/home/server/api/reports/[id]/letter-tasks.post.ts
b41102ee1fd3351f55acd893569ea4caea594a6bf2f1b839c3701c99a85b655f  scripts/home/server/api/reports/[id]/letters.get.ts
79495e1cc8dc1ad1d2df322c82966a69b5885dd94395858e6200e85c3f2fa84b  scripts/home/server/api/reports/[id]/versions.get.ts
fc21e7bc468a6088019f1d814e08b5f94b3df8b98cc6c6e33698039c236835c0  scripts/home/server/api/reports/[id]/versions/[version].get.ts
92ba82d4f3adff536f88b97c28f0b36ee88d6be962590a92afb29e099e2855ac  scripts/home/server/api/reports/overview.get.ts
7542b8f71a81899886e673e1999ebfb34a91cdf4baf4ab51421eac0e8413280c  scripts/home/server/auth.ts
793fcf48d160540e03af4373a37321337bdbe5e10c62fe8adf0a3ebf1c368e81  scripts/home/server/database/schema.ts
097270298ca5f83b076e5619c163f35316eabad2febf8996245d82d60e8b38a9  scripts/home/server/services/endpoint.ts
1e05c279682ed349deee3157ef37e4d6cfcf9faece9c1888885ade3e8db0f623  scripts/home/server/services/report-access.ts
fc61035b49396591fb64069a7d91f76577a9a3736d5301c1fcd7b7cc4dbfd998  scripts/home/server/services/report-body.ts
c06cc68690e8fd955298878be99e1a04bca7d078bcbf881b445c184a630adb2e  scripts/home/server/services/report-tasks.ts
ea7b34c4c69cb443a812f1dfd3acebdc3eba40b9fe8e4cca452c1a3b1999a512  scripts/home/submission.ts
c87c78deccbeb9265119c5aabf4f87a9dd61bfb0d0d4e57d927332d5a2bd65f8  scripts/home/synthetic-letters.ts
a2754531a53d6a83f3f5f7f3bf5fd21075062076040f1c2be12fd5e958df8a07  scripts/home/synthetic.ts
2676c89252cd8071855492899880d1b8f75993739309c5603f39f217a0cc6f27  scripts/home/test-fixture.ts
a18cedb2e0327969812a7a2d8043e59648751f25b43ed9a0dd96c81eff279e93  scripts/home/tsconfig.server.json
081528189c1bbe745f25d3e967e90d2fa5543407b393c0edb3e095c83e555e15  scripts/home/tsconfig.worker.json
20adf5a6b9fc91f0de43d37be0721ff66b3358c082cca7def53ec120f5d9f8e7  scripts/home/upload.ts
a5bc5cfcf6f49bfbb07a9502b4821df3bd55a54aeaf79c04e1cbc4c21ed3cd49  scripts/home/worker.ts
eaf9b4fd4ca04afee223d076d5b56ce9daaaf10f687e842cb6ca6034d7b3957c  scripts/skill-assets.mjs
cb3bfb7555a04738dc0b3d2ee2fd9e5ff84a064d7166dda6c4fc72864037aabe  scripts/wrapped-accounting.test.ts
287451fdb24f72da2420b2717104402822315367cbdf1dab5cf022ce24e9fec2  scripts/wrapped-deletion-cursor.test.ts
88f6e643acf825cc2489a0f0ba19119021923dddf8abc48f955e6eba86a23e50  scripts/wrapped-dual-mode.test.ts
113fe81b5d2c81433cc45db3bdc6efa40d41fa848277d2d35dcc62cf5f616f3c  scripts/wrapped-envelope-poll.test.ts
80a2dcaacb7bdd0364247c187e1a5805f7463fab17f5a196eda70e807736e4fa  scripts/wrapped-envelope.test.ts
0e0479898c9a4bd796e837398539c064875b6ecd394e61f08349194cabb06cfd  scripts/wrapped-letter-data.test.ts
5e5e4653d493893f64dce3608a0ab60e34512a9cbe416faf3bf8d456ec6e6cac  scripts/wrapped-letter-pages.test.ts
9e0cf459418c2ce14fdec3ac1f3f44da9493aba15b12482405cfb0964d2a1e30  scripts/wrapped-letter-plan.test.ts
203da24c1d86d1a39c238baed0d6decc3deb03f0f3044666c23433c7cb8fb863  scripts/wrapped-letter-png.test.ts
cd8f9a9217218800afd08e0c11fc74db18825dcc19f1c0123b44f2993dc2fb71  scripts/wrapped-letter-prompt.test.ts
468c98a344f869c387fc073b3e915fa6856937d2c79824098981a011647399bc  scripts/wrapped-letters.test.ts
4d6be8d0c8f9eb78f490a062f580f1fc6e4bc9ca0651ee39375e7cfb15635642  scripts/wrapped-owner-boundary.test.ts
6235382c0dedec1950e22cd01bbf6aa32d68cb12ba8ce529bcb3432a145aeca5  scripts/wrapped-preflight.test.ts
57c76959ea28ab785dc23c179aa9d7a3aa9fa652079c95b77e66c2ab2c6c60b0  scripts/wrapped-prompt.test.ts
5914d06588f4262068666adf68338b57e65842f5ac6bd70bb78b83431bc54bbc  scripts/wrapped-real-report.test.ts
f35b5da9b3dd5531899957b2d06bcd4e6c120e9d1b999d072f8e05f37b35cbb8  scripts/wrapped-release-gate.test.ts
61190c1a912eed5871760ede5f74aa473c00d0737a41f11cf54ef0cbb228028f  scripts/wrapped-reliability.test.ts
326c32be3bc3521809f0dccae3749dfff96f25a91813daddf6d3e6fc4e09df45  scripts/wrapped-report-access.test.ts
b96e8517aa9b54e7d80f2d5510ee62b17dd4d4b24cae155a934b7d35921a1f98  scripts/wrapped-report-deletion.test.ts
e2077ab779b091cf8a77d4b65b7b9ba7ec3af438dae84a336acbe3964018f158  scripts/wrapped-report-letters.test.ts
6c54f23151816f40e7ede12fb9f08cc875debac6323456c9253ab7a6badee5a1  scripts/wrapped-report-link.test.ts
7cf4d9ecde488ae1c7d7d980c6f400189eb9942a0389548c731f3c6c67683013  scripts/wrapped-report-tasks.test.ts
6a9d24e96bcceab1523257607535c7649cbc391c4caf522bd0fa0acd4540038f  scripts/wrapped-report.test.ts
0bd436d65930b7ffbdda4a543ba6c4c12123c57c416434954b20ef4e394a0060  scripts/wrapped-rollback.test.ts
8cf0ac32ac08261636e74046280e0f9958c1ba92bc53afb549284a9d689c9caa  scripts/wrapped-single-agent-migration.test.ts
574aeb7da59d531725659cd69ab97b1de75b6b05e086733c2be3e590c9418354  scripts/wrapped-single-agent-scope.test.ts
eb859637e5addc51ed38cf221e0617d6582f832c7855e0f72b18be28877d2779  scripts/wrapped-upload.test.ts
ae57b9e818d1f4f68c32c75f0736aa7f7c7ea25e78121536d4c78eea4f71692f  server/api/billing/checkout.post.ts
555c20e40ad046dffac88b90f29ce301dbc6b01533b4bafe910d2135265a66ea  server/api/billing/history.get.ts
394a9e1d274e513077dfb280069ceededeeefb2d0e7c4939d10439c4ae849a25  server/api/billing/orders/[id].get.ts
d4cb5b12f63a7d961f13679dd9983f34976c3364f236f8428093964304275de9  server/api/billing/summary.get.ts
e58ca22f7118a257557e9b4a70b039048dbd4fba9b34c18b75cfa6cd7079f609  server/api/me.get.ts
00c82c0da171e7d9546931b915ffb896b00bf49cf43d50bf7a78da6f63b813a3  server/api/webhooks/creem.post.ts
40aa57aaa916d0ed25f870e1cbb043728b69508f700a7497b8770aa78f137788  server/api/webhooks/creem.test.ts
dd97cb8202824973fb222d9ff2c9b6de08558b7162570ed56e46b4f744d36845  server/api/webhooks/stripe.post.ts
9677e2aaa8ebc8eb9913909649ec78756728a25f3b83b0e488540021603d79d2  server/database/client.ts
a227864879d0d92a7ef28bf4825b1ebf8746a82a4ca17a898a03bbaec350a7e0  server/database/schema/index.ts
3968f4df31106a42ec44c5848f27bdbc7f59be9172320e4488007a2c7345f354  server/services/billing-checkout.test.ts
b115ee6446d9157c5a2b7fd0d6aa08d8b43b2e5700b9672dc456034ba14976b8  server/services/billing-checkout.ts
ab3ac50bc90d6f16bc10edce780d74481a29cea2a12a4bd31cbe0111140cbee9  server/services/billing-fulfillment.ts
1beaa95cd7e57e25c78273d19f0ad2ed62593be5abbe07082dbf40ff8339e152  server/services/stripe-webhook.test.ts
2c34bd59d0478b0fe28dceccb7da9347af1492117071970df7149d98ec5979ca  server/services/stripe-webhook.ts
078d2bf0b4508a80f07d2f01d82e577f3161dc9c38f4083e595bb268485c2bd1  server/services/user-profile.test.ts
da5fd1512f625dc8cf9fd256fad275d0eaebb1e12e296116e4e45c6a3db49bdc  server/services/user-profile.ts
d22c22365fe07d59d46111a1de64ae5a17902b7c2856808ee954ea297230db38  server/services/users.ts
596195758a7aea6fa613b1f9ccdf0db1b071827a49ab9d841d451b0cea84975c  server/types/api.ts
7f53593f79cc34e247372577e4cc170df7da8e762a62d6ee0091999849e8c04f  server/types/billing.ts
b1d362b006d2f40b1c4ee1c7a1aaf77044ffc2f929aaedb12e2f26a96a29863c  server/utils/errors.ts
c35820c2ea9181db5deadc877c2c2861f1ed7523f205c8bfd7cbaee4707f6803  server/utils/zBilling/application/create-checkout.ts
02d7f0aec2f966c82e9bc134e11aad32f2f34623ebd1eb16d06f677e2c4cddf6  server/utils/zBilling/application/handle-webhook.ts
144327756a19fc95e03905856157b5c99416c4dea4bad79322e86e6344c7f700  server/utils/zBilling/domain/account-summary.test.ts
ba77c05054bffd8414295f7e1e7a07a988ec14859b87602e9c1b733ab50fe019  server/utils/zBilling/domain/account-summary.ts
5ee407fb4cc726196cc9cf0e5b5b0ded64ecf111781ca74bb4d72ef1d497c5af  server/utils/zBilling/domain/billing-history.test.ts
4de5cefba505156aa96e49553efe06393d57c6a5116dd3db4b89d58aede56982  server/utils/zBilling/domain/billing-history.ts
ab4e440d692c031b818e5ae5be7da6deb337235c71cd60e6666029838cf8d54b  server/utils/zBilling/domain/credit-ledger.ts
7fac667da0bc61e4e82b40c24ffa5351e16f197bf8478cf2d556f01e9b0d9236  server/utils/zBilling/domain/order.ts
5188fd9d5f46fcfd527ef02efd25a0b5081462af227e189807d2cc522ad672a4  server/utils/zBilling/domain/refund.test.ts
bff52d50563cd9c6bb29f90a39f642a6004d5ebb67bf4533e8279f8674768299  server/utils/zBilling/domain/refund.ts
7d16b5f911474f41326108ab3ab069bb2d485ea54970681a64b66f6f9d62eb28  server/utils/zBilling/providers/creem.ts
956a01374c3d5f5ba54abaaf47b1e9b23d0101c58d08ee70fd1d8137a17d6bab  server/utils/zBilling/test/create-checkout.test.ts
3002cdfde19e96f8f07445a5375cc321c2f3b4cc17978669bb024f8232e80e83  server/utils/zBilling/test/creem.test.ts
6b777966dc8454ae4e337a39de845a02bba4cc5ac3108e360454f8c26b4e2436  server/utils/zBilling/test/handle-webhook.test.ts
e7ef9feceaff7f8d2b4367c69bd3c4eb4a68400df5b948f014760007872472a3  shared/billing-catalog.ts
a007478b10a44642e2669269f08cfc14e6399b3ca61baa2a22c9286cf7e850bb  shared/wrapped/accounting.ts
1e90e164f8e39b3e6ba74b0bc79259050f29dbf967238728975915b61daf5323  shared/wrapped/consistency.ts
63fc30f397019d5195a549e85b29bdd71350fb59a5e2985edcfac437573dad95  shared/wrapped/coverage.ts
70fa7e6db04e02f80ac352422587358c16762567b4d652b7c4d72e6a1b6ca21a  shared/wrapped/local.ts
5ac1ab2929f821cf72b60cf42d5265f0658c34a5e352c09bd46ea1f5c67ebd67  shared/wrapped/products.ts
c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030  shared/wrapped/report-v1.schema.json
85175be627d446bf2ab9cd636c55e9bac3b61e8ee622185033a9bc4dc6042bef  shared/wrapped/schema.ts
048f361abf6a338db838de83afb058f893c3aa9c33ff8b1156c2a26252202b99  shared/wrapped/size.ts
50341412e9de81dbc6a71879490c0be592dd4d3bf6df85134dcb4bb9db4ef7cf  shared/wrapped/time.ts
74887e8e62629a64d7b2f2cf5c48032f798a34d4e17629854ea5fa1e4ac776bf  tsconfig.json
c2baf27080a42ed8290c4d3167a38072098e864877b277e77356105388150c16  wrangler.home.jsonc
74286d59937157ec844561e511dd0aa257d10c045a15bb06e2a658df01770dbd  wrangler.jsonc
```

</details>
