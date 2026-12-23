# Stage 06.2 · 年度报告任务与提交凭证

生产站点为 [CodeToken Wrapped](https://wrapped.codetoken.cloud/)。认证沿用 Clerk Production。首页、Prompt、Skill、Collector 和 V1 数据协议均未改动。本站没有上传接口、消费者或模拟进度，访客仍可复制 Prompt 和访问 Demo。

## 数据与迁移

现有 Worker `codetoken-wrapped` 通过 `WRAPPED_DB` 绑定独立 D1 `codetoken-wrapped-db`。库位于 WNAM，UUID 为 `01471ca8-5293-4a99-a041-386cf582a173`。根目录的 `wrangler.jsonc` 与 `drizzle/` 属于另一个 SaaS 模板，不能用于本库。

[Drizzle Schema](../scripts/home/server/database/schema.ts) · [迁移 SQL](../scripts/home/drizzle/0000_report_tasks.sql) · [Worker 配置](../wrangler.home.jsonc)

| 表 | 字段和约束 |
| --- | --- |
| `reports` | 随机 `id`、`clerk_user_id`、`year`、`status`、`is_public`、独立随机 `share_id`、`created_at`、`updated_at`。按用户和年份唯一，分享标识全局唯一。初始为私有 `draft`，仅 `ready` 可公开。 |
| `report_tasks` | 随机 `id`、`report_id`、`clerk_user_id`、`year`、`agent`、`status`、`token_hash`、`token_version`、`expires_at`、`created_at`、`updated_at`。复合外键强制任务与报告的所有者和年份一致。 |
| 任务索引 | 活跃任务按用户、年份、Agent 部分唯一。另有报告与创建时间索引、状态与到期时间索引。数据库时间使用 Unix 秒，API 返回 UTC ISO 8601。 |

同一用户同一年复用报告和分享标识。重新生成不会重置已有报告的可见性或就绪状态。五个来源各自可有一个活跃任务，均关联同一年度报告。后续多 Agent 寄语可使用 `report_id` 关联。没有用户资料表或寄语表。

使用[独立 Drizzle 配置](../scripts/home/drizzle.config.ts)生成和校验迁移。发布前核对远端库 ID、现有结构、待迁移列表和 SQL，确认后才执行最后一条命令。禁止把模板的 seed 或迁移用于这个库。

```sh
pnpm exec drizzle-kit generate --config scripts/home/drizzle.config.ts
pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts
pnpm exec wrangler d1 info codetoken-wrapped-db --config wrangler.home.jsonc
pnpm exec wrangler d1 execute WRAPPED_DB --remote --config wrangler.home.jsonc --command "SELECT type, name, sql FROM sqlite_schema"
pnpm exec wrangler d1 migrations list WRAPPED_DB --remote --config wrangler.home.jsonc
pnpm exec wrangler d1 migrations apply WRAPPED_DB --remote --config wrangler.home.jsonc
```

## 接口清单

所有路径均在正式站同源调用，使用 [Clerk 中间件](https://clerk.com/docs/reference/nuxt/clerk-middleware)验证的 `session_token`。服务端仅从 `event.context.auth` 取身份。POST 要求正式站 Origin 与 `application/json`，请求体最多 1024 字节。禁止查询参数、额外字段及自报用户 ID、年份。任务 ID 使用 UUID v4。响应禁止缓存。

| 方法和路径 | 请求及结果 |
| --- | --- |
| `POST /api/report-tasks` | 仅接受 `{"agent":"codex"}` 这样的单字段对象。可选 `all`、`codex`、`claude`、`antigravity`、`grok`，服务端固定 2026。新建返回 201、`reused=false` 和一次明文 `submissionToken`。复用返回 200、`reused=true`，不重放或轮换凭证。 |
| `GET /api/report-tasks/:id` | 仅所有者可查询。返回 200 和任务元数据，不返回凭证、哈希、分享标识或 Clerk 用户 ID。 |
| `POST /api/report-tasks/:id/reissue` | 传入查询结果中的当前版本，例如 `{"tokenVersion":1}`。成功返回 200、更新后的元数据及一次新明文凭证。相同版本的并发重签只有一个成功，旧版本返回 409。 |

成功返回 `{ success: true, data }`，其中元数据包括 `taskId`、`reportId`、`year`、`agent`、`status`、`createdAt`、`updatedAt`、`expiresAt` 和 `tokenVersion`。初始版本为 1。失败返回 `{ success: false, data: null, code }`。400 表示参数错误，401 未登录，403 来源无效，404 ID 无效、任务不存在或不属于本人，409 任务状态或版本冲突，413 请求体过大，415 非 JSON，503 服务不可用。Clerk 中间件的握手与配置错误在接口之前处理。

## 凭证和生命周期

[任务服务](../scripts/home/server/services/report-tasks.ts)使用 Web Crypto 生成 32 字节安全随机数，有效期 30 分钟。数据库仅保存任务 ID、用户 ID、年份、Agent 与明文凭证规范序列化后的 SHA-256 摘要。明文仅在所有者成功创建或重签的响应中出现，不写日志、数据库、分析事件或链接。调用方也不能记录含凭证的响应。分享 ID 与凭证独立生成，凭证不能登录或查询任务。

创建通过 [D1 事务批处理](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)完成报告复用、旧任务过期、新任务创建与结果读取。若首个响应丢失，重复创建会返回已有任务，使用其版本显式重签即可。重签通过条件更新替换摘要并递增版本。未到期的旧凭证也立即失效。

- `awaiting_upload`、`queued`、`processing` 属于活跃状态。当前只创建 `awaiting_upload`，不推进处理进度。
- 到期瞬间验证即失败，查询返回 `expired`，不依赖定时任务。尚未被替换的逾期任务可原地重签。再次创建同来源任务时，旧任务才持久化为 `expired` 并清除摘要，之后不能恢复。
- `ready`、`failed` 及已被替换的 `expired` 为终态。离开待上传状态时数据库约束要求清除凭证哈希。
- `verifySubmissionToken` 是内部的非消费式校验，核对任务、用户、年份、Agent、摘要、状态与有效期。当前没有公开校验接口。一次性消费将在上传阶段用条件写入和幂等控制完成，不能把本阶段的只读校验当作成功消费。

## 生产验收记录

2026-12-23，现有 Worker 部署版本 `70cf3197-72c4-4ebd-828f-de38480c099e`。通过 `wrangler.home.jsonc` 构建、演练后以 `--keep-vars` 发布。核对发布版本保留了原有静态资源、Clerk 公开配置和 Secret 绑定，并增加了目标 D1 绑定。

| 检查 | 实测结果 |
| --- | --- |
| 迁移前检查 | 新库创建后业务表数为 0。应用前再次检查，仅有 Cloudflare 系统表和 Wrangler 迁移记录表。待执行清单只有 `0000_report_tasks.sql`，无删除和覆盖语句。 |
| 迁移后检查 | 生产 D1 新增 2 张业务表和 6 个显式索引。无剩余迁移，外键检查无异常，`quick_check` 返回 `ok`。生产查询计划确认使用 `tasks_active_source` 联合索引。 |
| 静态和构建检查 | 根项目及独立站 server、node 类型检查、Drizzle 校验、Lint、`pnpm build:home`、Wrangler dry-run 均通过。Lint 通过已安装的 Nuxt ESLint 依赖目录补足 PATH。客户端目录扫描未发现提交凭证、哈希字段、D1 绑定或 Clerk 私钥。 |
| 本地隔离 | 用 Nuxt Kit 加载两套 dev 配置，关闭 dotenv 后断言无 Clerk 环境变量、模块、插件或认证处理器。没有启动 Dev Server，没有创建本地密钥文件或本地 D1。 |
| 单元测试 | `pnpm test:unit` 279 项通过。[任务单测](../scripts/wrapped-report-tasks.test.ts)使用内存 SQLite 执行迁移与服务逻辑，覆盖五个来源、并发重复创建、所有者隔离、稳定分享标识、重签并发冲突、过期、旧凭证失效、状态限制。 |
| 访客请求 | 运行 `node scripts/home/check-tasks.mjs`。普通创建、带伪造用户和年份的创建、随机任务查询及重签共四次请求均为 401，错误码 `UNAUTHORIZED`，响应无凭证且带 `private, no-store`。检查后两表仍为 0 行。 |
| 公开功能 | `pnpm check:skill:http --production --home` 通过。首页、2026 Demo 和信封资源可访问，Skill 与内嵌 Collector 的 SHA-256 及前端版本一致。旧模板登录页、用户接口、开发页面、未发布年份和独立采集脚本仍为 404。 |

### 待真实会话验证

Chrome 扩展弹窗阻止浏览器自动化，未取得可用的生产登录会话。未绕过 Clerk、未伪造会话、未写入测试用户或任务。以下为预期结果，不能计入已通过的线上验收。

1. 使用本人登录后的同源会话创建 2026 任务。首次返回 201 和凭证。重复请求应返回相同任务 ID、200 和 `reused=true`，不再次返回明文。附加用户 ID、年份或未知来源应返回 400。
2. 查询自己的任务应为 200，同一账号切换来源应复用报告。第二个账号查询或重签首个账号的任务应为 404。
3. 使用当前版本并发重签，两条请求预期分别为 200 和 409。30 分钟后查询预期为 `expired`，再次重签或创建新任务验证两种恢复路径。只核对字段存在性和状态，不记录明文响应。
4. 正式提交、幂等消费和 Queue 的验收留待后续阶段。
