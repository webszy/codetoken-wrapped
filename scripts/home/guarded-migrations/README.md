# Wrapped D1

这里有意不放 SQL。不要改为直接执行 Drizzle 目录中的历史迁移。

- 只读历史检查使用 `pnpm run db:preflight:home --remote`。
- 只读发布就绪检查使用 `pnpm run db:readiness:home --remote`。MIGRATION_REQUIRED 表示当前库尚不可发布。
- 获批停写窗口内，按[正式切换流程](../../../README.md#wrapped-发布顺序)单独执行 `pnpm run db:migrate:home`，再次核验后才能发布。发布命令不会自动迁移。

数据库已就绪且保持可写、两队列及 Cron 正常运行的兼容更新可直接用 `pnpm deploy`。该命令只读核对数据库并保留调度。

## 迁移与切换

以 [wrangler.jsonc](../../../wrangler.jsonc) 的 WRAPPED_DB 为目标，按仓库 journal 和数据库实际登记确定待执行项。禁止重放已登记迁移。0007 在一个事务中建立单行 `home_control` 和写保护触发器，初始 `writes_blocked=0`。迁移前后都要保持外部停写。失败先核对实际结构与登记，禁止伪造登记或绕过门禁。成功后核对版本、外键、历史摘要、删除及退役计数，再跑就绪检查。维护入口 `pnpm run deploy:maintenance` 要求全部迁移已登记，只允许在数据库已阻写、两队列均暂停且 Cron 列表为空时发布。按根 README 第 5、6 步使用维护命令切换开关。维护包的 Cron 列表为空，发布后必须复查后台暂停状态。仅在已验证的新版本独占流量并解除数据库阻写后，依次恢复主队列、DLQ 和原 Cron。

## 回滚阻写与恢复

优先前向修复。旧 HEAD 缺少创建意图检查，永远禁止作为可写版本。以下 SQL 仅供获批维护窗口中的独立运维人员对已确认的目标库执行。每次变更须记录目标、审批人、版本、时间及返回值，不留正文、标识或凭证。任一步无法确认就维持维护，拒绝私人读取和所有业务写。

1. 在外层路由对所有生产及旁路入口默认拒绝，包含旧域名、预览地址和内部服务绑定。阻断创建、重新生成、重签、取消、统计上传、寄语创建/更新/上传和删除。撤销旁路脚本、CI 和人工改库或发布权限，只留受控操作人。关闭私人访问，等待在途 HTTP 退出。分别[暂停主队列和 DLQ 投递](https://developers.cloudflare.com/queues/configuration/pause-purge/)，保留消息，核对积压、延迟重试和保留窗口。停 Cron，确认配置生效和在途批次退出。保存路由拒绝记录、两队列暂停状态、最后投递、触发器配置、操作审计与连续稳定的任务/回执/删除/退役快照。
2. 确认目标指纹及 0007 的就绪检查通过后，在切换代码前启用数据库阻写。若已阻写，直接重新核验。0007 缺失、状态不明或操作失败时禁止切到旧版提供私人访问。

   ```sql
   UPDATE home_control SET writes_blocked=1
   WHERE id=1 AND writes_blocked=0 RETURNING writes_blocked;
   ```

3. 变更须恰好返回一行 1。用**当前候选**的 `pnpm run db:rollback-check:home --remote` 验证目标、登记、完整目录、历史和开关，必须退出 0 并输出 `DATABASE_READY_WRITES_BLOCKED`。七张业务表的 INSERT、UPDATE、DELETE 均受保护。数据库触发器不能阻止管理员解除开关、执行 DDL、旧入口先前已开始的队列发送或消费确认。必须独立确认第 1 步。普通就绪通过或 `WRAPPED_WRITES_FROZEN=confirmed` 都不足以证明阻写。
4. 仅在隔离库验证目标回退包对当前结构、本人、越权、已删除及删除中报告均正确，并验证只读请求无副作用后，才可在外层逐条放行验证过的认证 GET。禁止放通整个旧站。切换后及只读期间持续复核阻写、路由、Cron、主队列与 DLQ，任何偏差立即关闭。无法独立隔离旧写入口时保持维护。
5. 恢复时重新关闭所有流量。保持阻写，发布并确认只有独立验证过操作意图、绑定 ID、退役和消息兼容性的版本及匹配静态资源接管。核对所有路由、旧实例和请求退出、消息版本、删除决定及凭证轮换，重跑阻写检查。若[回滚 Worker](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)还涉及 D1 恢复，先按根 README 在隔离环境重放恢复点以后的删除和撤权，重新确认数据库结构和阻写状态。证据不足时不得解封。
6. 经独立复核后，由授权操作人执行下式，须恰好返回一行 0。旧 HEAD 在流量路径上时禁止执行。

   ```sql
   UPDATE home_control SET writes_blocked=0
   WHERE id=1 AND writes_blocked=1 RETURNING writes_blocked;
   ```

7. 重跑 `pnpm run db:readiness:home --remote` 确认 `DATABASE_READY`。只恢复已核验的新消费者，分别观察主队列、DLQ，再恢复并观察一轮 Cron。受控验证迟到请求被拒、另一账号隔离、合法新建和删除后再开放业务。出现异常立即重新封锁并回到第 1 步。

## 删除调度故障

正常按到期时间和 ID 选前 10 份，仍受每轮 5 页限制。领取和重排都发生错误且还有清理预算时，从首窗末尾与持久化游标的较大者之后再取最多 10 份。只推进到实际尝试的位置，走完尾部回到起点。并发更新须匹配原代次，过时写入不覆盖新进度。漏跑不消耗窗口。保留撤权、租约、退避、分批清理和退役记录。

观察 `report_cleanup` 的 pending、oldestSeconds、claimFailures、pageFailures、scheduleFailures 和 completed。若出现 `report_cleanup_failed`，按 cursor 或 database 检查阻写状态、0007、单行完整性及 D1 可用性。维护期间先核对 Cron 是否误开。禁止清空游标、重置 deleting 或把失败视为已删。恢复后观察代次推进、积压消退及退役记录，只有清理完成才是 deleted。全库不可用、游标无法持久化或没有有效调度时无物理清理时限保证。
