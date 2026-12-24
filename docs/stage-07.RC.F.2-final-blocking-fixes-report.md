# Stage 07.RC.F.2 — Final Blocking Fixes

2026-12-25（UTC+8） · CodeToken Wrapped · **PASS — BLOCKING FIXES RESOLVED**

本次结论限于两个阻断项的本地修复与演练。生产只读核对仍到 0005。没有执行生产迁移、部署、回滚、停写、故障注入或配置变更。未提交或推送。

## 1. 候选版本基线

- main，HEAD `b7ad628dd8fea36560867eee03becea5b7e19f3b`。开始时已有 54 个已跟踪文件修改、32 项未跟踪、0 暂存。保留原工作树，不包含无关的 `.openidea/`。
- 对照 [RC.V 第 2 节及清单](stage-07.RC.V-final-release-candidate-verification.md)，原 428 项逐文件摘要全部相同，另有 RC.V 报告。修复前 429 项清单 SHA-256 为 `1081cc24a48529f4926ef35a14523bab8be887596e7c5fd9e8cd5a13f8d9e72c`。修复后 433 项为 `5081a4232f51e6f3248f1582649caccc9f93937fa29c3320bd0d79b5a9cc131a`。按路径字节序排列项目文件，以 shasum -a 256 清单计算，不含本报告。不能仅取 HEAD 发布。
- Node 24.19、pnpm 11.25.0、Wrangler 4.114.0。使用 RC.V 副本复现原调度，用旧 HEAD 源码、当前候选及合成数据做回退对照。旧任务服务与 git show HEAD 的摘要一致。仅复验本阶段范围。

## 2. RCV-01 根因及修复

原实现用十分钟时槽对窗口数取模。前排无法领取租约且写回退避也失败时，队首长期不动。固定缺席的时槽可以覆盖健康报告所在的全部窗口。旧应急查询还会为所有到期项编号。

[scripts/home/report-deletion.ts](../scripts/home/report-deletion.ts#L96) 保留首窗最多 10 份。首窗满、存在领取和重排失败、尚有清理预算时，按已有 `reports_delete_due` 索引从首窗末键和持久化游标中较大的键之后再查最多 10 份。实际 SQLite 计划为 `SEARCH reports USING COVERING INDEX reports_delete_due ((delete_due,id)>(?,?) AND delete_due<?)`。积压聚合仍单独计算。每轮按 ID 去重，最多 20 份、5 页，每页最多 16 个任务。原租约、失败退避、立即撤权、删除完成才返回 deleted、双 ID 退役保护不变。

## 3. 调度进度、公平性与故障边界

- 0007 用独立一行保存 `generation` 和排序键 `(due,report_id)`。候选行删除后仍可从键值继续。按实际尝试推进，预算耗尽不会跳过剩余项。短页走完或到达空尾则回起点，较小的新键可在下一圈进入。漏跑不推进。时钟只影响到期、租约和重试。
- 更新要求代次仍匹配且未阻写。冲突后读取新代次，若无法证明其他运行已推进则报错。旧运行即使在回绕后才完成也不能覆盖新进度。每项仍由条件领取保护。若进程在清理后、写游标前退出，下一轮可重新查找，实际清理以数据库为准。
- 对同一固定到期集合，前 N−1 份始终双失败，末项健康且一页可完成，从空游标开始，N≤10 时 1 轮，否则最多 `ceil((N−10)/10)` 次有效调度。首窗以外每个完整失败窗口恰好推进 10 个键。任意既有游标落在末项之后时最多再增加 1 次空尾回绕。对稳定键集、每次都有应急预算的更一般情形，每次成功推进至少尝试一个后续键或到尾回绕，至多 N+1 次串行有效推进即可覆盖原有持续到期键一次。并发竞争者不另计为成功推进。多页报告要按页重新到期。
- 上界不涵盖持续改变排序的负载、停调、持久化失败、租约或业务行持续不可写。全库故障首查即失败，游标故障返回 `DELETE_CURSOR_UNAVAILABLE`。[Worker](../scripts/home/worker.ts#L20) 仅记录 cursor/database 分类并让定时任务失败。单行失败沿用聚合统计，不记录报告、凭证或用户标识。

## 4. 原始反例对照

时槽从 1 开始，间隔 600 秒。首组只运行偶数槽，第二组固定跳过余数为 9 的槽。双失败触发器覆盖整个观察期，不改相位。SQL 数由调度器的 prepare 调用计数，含清理批次内 7 条语句，不含建库、断言、触发器内部执行及解除故障后的清理。它不代表 D1 网络次数、读行数或生产费用。

| 报告 / 双失败 | 时槽 / 实跑 | 原尝试 / SQL / 完成 | 新尝试 / SQL / 完成 | 新首次完成轮 / 时槽 | 截至完成尝试 / SQL / 清理页 |
| --- | --- | --- | --- | --- | --- |
| 11 / 10 | 144 / 72 | 720 / 1,656 / 0 | 721 / 1,808 / 1 | 1 / 2 | 11 / 33 / 1 |
| 91 / 90 | 1,000 / 900 | 17,000 / 36,700 / 0 | 17,001 / 38,508 / 1 | 9 / 10 | 171 / 393 / 1 |

持久化增加了应急路径的读写。健康项完成后仍跑满余下轮次，未重复清理。解除故障后分别再用 2、18 轮，各轮 5 页，积压清零，退役 11、91 份，外键无异常。另用 9 个独立 Node 进程每轮重开同一文件库，代次依次为 1–9，末项第 9 轮完成。

## 5. RCV-02 安全回滚方案

旧 HEAD 的创建批次只以用户、年份和 Agent 定位，缺失时可插入新 ID。退役约束保护原 ID，无法识别这次操作来自迟到的重新生成。策略为优先前向修复。旧 HEAD 永远不能恢复写入。只读访问须先独立验证权限、当前结构、删除状态和无写副作用，否则保持维护，私人报告关闭。

- 外层默认拒绝所有入口，隔离旁路、人工与自动脚本，分别暂停主队列、DLQ 和 Cron，等待在途请求及批次退出。受控操作人启用 `home_control.writes_blocked`。旧二进制无需识别开关，七张业务表的 INSERT、UPDATE、DELETE 在 D1 层拒绝。控制行缺失同样拒绝。禁止通过应用接口切换开关。
- 使用当前版本 `pnpm run db:rollback-check:home --remote` 做只读核验，要求退出 0 且输出 `DATABASE_READY_WRITES_BLOCKED`。冻结声明、常规就绪或隐藏 UI 均不充分。数据库不能阻止有管理权限者移除保护，也不能暂停消息确认或撤回在途发送。缺少外层阻断和审计证据时不放行。
- 仅限独立验证过创建意图、报告绑定、退役与消息兼容性的版本恢复业务。在阻写中完成版本切换，核实旧实例退出后人工解除，再确认普通就绪，分步恢复消费者、Cron 和写流量。具体 SQL、证据、失败处理和恢复顺序见[切换与回滚 Runbook](../scripts/home/guarded-migrations/README.md#回滚阻写与恢复)。

## 6. 阻写与恢复演练

| 隔离操作 | 实际结果 |
| --- | --- |
| 原始负对照 | 0006 上候选删除后，指定退役 ID 的重新生成被拒。改由 HEAD 处理旧请求，创建不同 ID 并签发凭证，原 ID 仍退役 |
| 升级、删除与重复投递 | 旧服务生成合法统计、寄语消息，0005 补至 0007，候选消费并完成删除。保存点模拟数据恢复后重新执行删除，重放主队列和 DLQ，旧任务不可读，未恢复正文或寄语 |
| 回退旧服务，阻写开启 | 相同旧请求经实际 HEAD endpoint 和模拟认证事件得到 503 SERVICE_UNAVAILABLE，无凭证。直接调用旧服务也被拒。第二账号本人可读，跨账号、已删正文、删除中任务均不可读 |
| 活跃业务及人工旁路 | 当前创建、重新生成、续签、取消、寄语创建和更新、删除均被拒。有效统计及寄语上传返回 503，无新消息。七表共 21 类直接 DML 全部拒绝。控制行删除、替换及阻写中推进游标均被拒 |
| 后台投递 | 隔离分发器模拟暂停，5 条消息保持待处理。另强制调用新旧消费者和恢复逻辑，活跃消息重试，旧清理与任务恢复写入被挡。阻写区间 SQLite total_changes 增量 0 |
| 缺失证据 | 仅设置冻结声明得到 WRITE_FENCE_REQUIRED。缺触发器得到 SCHEMA_MISMATCH。控制行丢失时状态验证报 INVALID_HOME_CONTROL，业务表仍拒写 |
| 恢复候选 | 旧客户端请求返回 400 INVALID_REQUEST，原 ID 重新生成仍被拒。合法积压恢复 Ready，待删项完成，主动创建获得不同 ID，原退役记录保留，另一账号仍 Ready。外键无异常，最终预检 3 份报告、2 版本、0 寄语、0 错误 |

旧代码演练使用隔离脚本和旧 HEAD 源码，仓库回归固定了旧批次的第一条隐式插入及现有服务行为。认证和队列由测试适配器提供，未进行线上流量切换。

## 7. Schema、迁移与就绪

- 2026-12-25 00:11:48 UTC+8 对既有授权目标只读核对，目标匹配，登记 0000–0005，业务目录 7 表、21 索引、24 触发器。此次仅核对登记和结构数量，没有重新审计生产历史正文。
- 0000–0006 原文件摘要不变。新增 `0007_home_control.sql`，SHA-256 为 `51c7c7fb485d4d70390adb54c8fc24578c091570310651cb9a384d6a7549b2fe`。只新增一行内部状态，3 个控制触发器及 21 个业务写入触发器。初始阻写关闭，切换期间必须保持外层隔离。未增加运行服务或队列。
- Wrangler 临时本地 D1 全新 0000–0007 成功。分别在 0005 和 0006 注入 0006 索引及 0007 触发器同名冲突，失败后目录和登记与对应基线一致。排除冲突后分别只补 2、1 项。8 份报告（Codex 6、Legacy 2）、12 版本、4 寄语的原列摘要、预检、外键及 integrity_check 均通过。
- 正式发布仍经过 guardedDeployment。0006 或 0007 缺失、伪造登记、缺控制表或触发器均阻断。允许发布经校验的前向修复制品到已阻写库，发布脚本不会解封。0007 就绪与旧版可安全读取须分别验证。

## 8. 相对本轮基线的修改文件

| 范围 | 路径及位置 |
| --- | --- |
| 应急轮转与错误记录 | `scripts/home/report-deletion.ts:96–156`、`scripts/home/worker.ts:20–28` |
| 状态与迁移 | `scripts/home/server/database/schema.ts:169`、`scripts/home/drizzle/0007_home_control.sql:1–110`、`scripts/home/drizzle/meta/0007_snapshot.json`、`scripts/home/drizzle/meta/_journal.json` |
| 预检、回滚检查与发布门禁 | `scripts/home/preflight.mjs:9,69–99`、`scripts/home/migrate.mjs:57–69,140–180`、`scripts/home/check-release.mjs:103`、`package.json:20` |
| 测试 | `scripts/home/test-fixture.ts:10–12`、`scripts/wrapped-deletion-cursor.test.ts:21–134`、`scripts/wrapped-rollback.test.ts:18–115`、`scripts/wrapped-preflight.test.ts:19–31,72`、`scripts/wrapped-release-gate.test.ts:24,105,209` |
| 运维 | `README.md:96–102`、`scripts/home/guarded-migrations/README.md:9–41`、`docs/stage-07.RC.V-final-release-candidate-verification.md` 第 11 节仅加现行流程引用，保留历史结论 |
| 交付 | `docs/stage-07.RC.F.2-final-blocking-fixes-report.md` |

## 9. 针对性回归

`node --test scripts/wrapped-{rollback,release-gate,preflight,report-deletion,deletion-cursor}.test.ts` 通过 29/29。保留原连续调度、18 版本、多个大报告轮转、数据库不可用及不确定租约测试。增加 5 个游标测试、2 个阻写测试和 1 个回滚 CLI 测试。覆盖固定及伪随机漏跑、模块重启、游标所在行移除、插入、重新到期、满页与尾部回绕、延迟并发写、并发领取和游标写失败恢复。预检同时覆盖 0006 与 0007。

## 10. 工程门禁

| 检查 | 结果 |
| --- | --- |
| pnpm run test:unit | PASS，422/422，较 414 增 8，零失败、零跳过 |
| pnpm run lint、pnpm run typecheck、registry:check | PASS |
| pnpm run db:check、Home Drizzle 元数据检查 | PASS |
| Worker 与 Server TypeScript、Collector 类型检查 | PASS |
| 根构建、Home 构建、Wrangler dry-run | PASS |
| pnpm run check:release:home | PASS，本地制品冒烟验证 Skill 2.2.0、Collector 1.2.0、44 份版本资源、latest.json、26 份稳定资源、5 个 HTML 和 8 个匿名 API 的私有缓存策略 |
| git diff --check | PASS |

按现有门禁执行必要工程回归。没有另跑无关业务手工审计、全浏览器矩阵或大规模性能基准。

## 11. 生产待验证事项

生产仍为 **MIGRATION REQUIRED**。下次获批窗口重新核实候选、目标、恢复点、停写与完整历史预检，若登记仍为 0005，只执行 0006 和 0007。生产 D1 触发器开销、正式权限隔离、旁路封锁、真实 Queue/DLQ 暂停与重试、Cron 停止传播、旧包认证读取和恢复点之后的删除决定对账仍需现场证据。未验证前不得开放旧版私人报告服务。部署后须复查运行版本、阻写状态、旧任务和退役记录、清理失败率及最老等待时间。

## 12. 独立结论

| 编号 | 结论 | 依据 |
| --- | --- | --- |
| RCV-01 | PASS | 原相位与完整轮次下末项在第 1、9 次有效调度完成，恢复、并发及预算断言通过 |
| RCV-02 | PASS | 旧写反例被数据库阻断，独立回滚检查拒绝未阻写状态，前向恢复与账号隔离通过 |

**PASS — BLOCKING FIXES RESOLVED**。本地修复验收完成，生产切换仍须单独授权与复核。
