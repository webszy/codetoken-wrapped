# Stage 10.1 — Account & Data Deletion 验收报告

2026-12-27 · 基线 `de90988` · **本地模拟验收通过，真实环境验收待办，未上线**

本阶段正式验收仅覆盖本地模拟。128 项定向测试全部通过，桌面端和移动端交互、本地 Worker、D1、队列、SSR 与 OG 均已检查。最终版本的真实 Clerk 删除及 Google、GitHub 重新注册保留为待验项。未连接生产 D1，未执行生产迁移、删除生产用户或部署 Worker。

## 1. 变更文件

以下清单以仓库根目录为基准。同一行的文件共用所列目录。

| 目录 | 新增 | 修改 |
| --- | --- | --- |
| 根目录和文档 | `docs/stage-10.1-account-deletion-report.md` | `README.md` |
| `app/` | `composables/useAccountDeletion.ts` | `components/auth/WrappedAccount.client.vue` |
| `scripts/home/` | `account-deletion.ts`、`clerk-account.ts`、`view-retention.ts`、`check-account-ui.mjs`、`check-account-worker.mjs` | `background.ts`、`credential.ts`、`nuxt.config.ts`、`test-fixture.ts`、`check-cache.mjs` |
| `scripts/home/server/` | `api/account.delete.ts` | `auth.ts`、`database/schema.ts`、`api/reports/public/[shareId]/og.png.get.ts` |
| `scripts/home/server/services/` | — | `endpoint.ts`、`report-tasks.ts`、`engagement.ts`、`engagement-endpoint.ts`、`referral.ts`、`render-preview.ts` |
| `scripts/home/drizzle/` | `0011_account_deletions.sql`、`meta/0011_snapshot.json` | `meta/_journal.json` |
| `scripts/` | `wrapped-account-api.test.ts`、`wrapped-account-deletion.test.ts`、`wrapped-account-ui.test.ts` | `wrapped-preflight.test.ts`、`wrapped-release-gate.test.ts`、`wrapped-report-deletion.test.ts`、`wrapped-report-tasks.test.ts`、`wrapped-single-agent-migration.test.ts`、`wrapped-single-agent-scope.test.ts`、`wrapped-upload.test.ts` |
| `marketing/videos/launch-v1/` | — | `capture/rain.mjs`、`scripts/render.mjs` |

最后两份文件仅修复基线全仓 Lint 的 7 处报错，显式引用已有画布并移除未使用的导入。未修改其他页面 UI、支付、Collector、公开 Skill 或发布配置。

## 2. Worker API

[路由](../scripts/home/server/api/account.delete.ts)复用[拥有者请求处理](../scripts/home/server/services/endpoint.ts)和[Clerk 中间件](../scripts/home/server/auth.ts)。唯一有效的请求格式如下。

```http
DELETE /api/account
Origin: https://wrapped.codetoken.cloud
Authorization: Bearer <Clerk Session Token>
Content-Type: application/json

{"confirmation":"DELETE"}
```

服务端使用 `session_token` 身份，核对 Bearer 与已验证的 Token，拒绝代理身份、查询参数、目标 ID 和其他额外字段。沿用 1,024 字节流式限制与 `TASK_MUTATE`。通过 [Clerk 最近验证检查](https://clerk.com/docs/guides/secure/reverification) 的 `strict_mfa` 策略复核，当前 SDK 要求十分钟内验证可用因子。随后向 Clerk 查询当前会话，检查会话 ID、用户 ID、活动状态及代理身份。仅服务端读取 Secret Key。

| HTTP | 结果 |
| --- | --- |
| 200 | 仅完成时返回 `{"success":true,"data":{"status":"deleted"}}` |
| 400 / 413 / 415 | `INVALID_REQUEST`、`REQUEST_TOO_LARGE`、`JSON_REQUIRED` |
| 401 | `UNAUTHORIZED`，未登录、凭证不符、会话失效或账号已删除 |
| 403 | `INVALID_ORIGIN` 或 `REVERIFICATION_REQUIRED`，后者提示退出并重新登录，再次手动确认 |
| 429 | `RATE_LIMITED`，等待 60 秒 |
| 503 | `SERVICE_UNAVAILABLE` 表示暂时无法确认结果。`DELETION_PENDING` 表示已受理且仍在清理，允许重试，返回 `Retry-After: 60` |

拥有者接口的失败结构为 `{"success":false,"data":null,"code":"..."}`。中间件级配置或认证服务故障沿用 Nuxt 的 503 错误。响应禁止缓存，客户端只接受 HTTP 200 和明确的完成状态。

## 3. 数据范围与存储

| 资源 | 实际处理 |
| --- | --- |
| `reports` | 按 Clerk ID 覆盖所有年份、产品及 Legacy 归档。立即关闭分享、移除当前指针，再删除整行 |
| `report_tasks`、`report_intents`、`report_submissions` | 删除上传任务、意图、每一版报告正文、收据和凭证摘要 |
| `letter_tasks`、`report_letters` | 删除独立及随报告提交的寄语、授权和凭证 |
| `report_engagement`、`report_views`、`report_likes`、`distribution_daily`、`report_referrals` | 清除本人报告的互动、关系、渠道汇总和双向引流。对其他报告和独立 Demo，按原算法复算该账号的访客摘要，仅删除该账号的关系。触发器维护点赞数，浏览唯一键移除前先做匿名汇总 |
| `retired_report_ids`、`deleted_daily` | 保留不可复用的随机报告和分享 ID 对，以及按日汇总的删除数量。均不保存 Clerk ID 或正文 |
| `account_deletions` | 新增且仅用于恢复和拦截旧凭证。进行中保留拥有者 ID、摘要、扫描游标、到期时间和租约。完成后清空原始 ID 与游标，摘要保留 15 分钟后由 Cron 清理 |
| `home_control`、`analytics_coverage` | 保留维护开关、调度游标和统计起点 |
| Clerk、浏览器 | 删除用户、确认所有活动会话失效。清理发起页的 `wrapped:` 会话状态、报告与登录状态，返回首页。浏览器独立的统计同意偏好及无法关联账号的匿名访客身份不作账号归并 |
| OG、CDN | 用户成图只服务当前请求，渲染后复核公开权限和版本。仅缓存独立 Demo 成图与共用静态素材。动态响应保持 `private, no-store`，无 R2、KV、Cache API 或预生成个人图片 |

Wrapped 只绑定 `WRAPPED_DB`。没有单独的用户表、用户配置表、Clerk 创建用户 Webhook 或自动注册同步。SaaS 模板的 `DB`、账单和用户表不在本 Worker 内。新登录按新的 Clerk ID 使用服务，无邮箱、昵称或第三方身份回填逻辑。

## 4. 删除过程

1. 首页登录后，原有 Manage account、Sign out 下方显示带分隔线和垃圾桶的红色 Delete Account。使用 Clerk UserButton、Nuxt UI 的 UModal、UInput、UButton 及 UiAsyncState。只有精确输入 `DELETE` 才能提交。取消不发请求，提交中禁止重复点击与关闭。
2. 浏览器取当前会话的新令牌，提交时不回退到 Cookie。切换会话会清空确认状态。通过服务端校验后，[删除服务](../scripts/home/account-deletion.ts)在一个 D1 批次写入任务并冻结全部报告，所有分享与上传凭证立即失效。
3. 新报告与互动操作在写入语句内再次检查账号锁。原有报告写保护和任务条件阻止迟到的上传、寄语、消费和重新公开。公开 API、SSR、动态 Meta 和 OG 使用同一公开权限判断。
4. 复用原来的报告清理器，按外键顺序分批删除，确认该账号已无报告，再清理在他人报告和 Demo 上的互动。已删除的分享 ID 不允许复用。
5. [Clerk 服务](../scripts/home/clerk-account.ts)调用[删除用户](https://clerk.com/docs/reference/backend/user/delete-user)，再[查询活动会话](https://clerk.com/docs/reference/backend/sessions/get-session-list)。发现残留时仅[撤销属于目标用户的会话](https://clerk.com/docs/reference/backend/sessions/revoke-session)，再次确认列表为空。D1 完成记录写入成功才响应 200。
6. 成功后关闭弹框，清除发起会话及用户状态，回到首页并显示 `Your account has been deleted.`。若用户已切换账号，不会退出新账号。

## 5. 故障与恢复

- 锁定和撤销使用同一个事务。事务失败时全部回滚。成功后不恢复分享，后续清理即使中断也会继续。重复请求复用相同的任务，账号租约为 120 秒。
- 每次推进最多触及 6 份报告，每份沿用每页 16 个任务的清理器。互动每页 256 个目标，每轮最多 4 页。每页的关系删除、匿名计数和游标一起提交。无报告但有点赞的账号也执行完整扫描。
- 服务故障或超出单次预算时返回未完成。正常释放的任务 60 秒后到期。现有每十分钟 Cron 每轮最多尝试 5 个到期账号，另有原报告清理器独立推进。维护开关阻写时不运行。异常只记固定事件和计数。
- Clerk 已删除但响应丢失时，重试仅将明确的用户不存在错误 `404 resource_not_found` 视为用户已移除，仍要求查到零活动会话。前端重试不会替换目标 ID。已失效的会话只能得到 401，由 Cron 处理余下工作。
- 已签发的短效 JWT 由 D1 摘要锁拦截。[Clerk 标准会话令牌](https://clerk.com/docs/guides/how-clerk-works/overview)有效期为 60 秒。生产若自定义令牌时长，须确保摘要保护窗口覆盖最长有效期。

## 6. 本地模拟验收记录

| 检查 | 结果 |
| --- | --- |
| 项目检查 | `pnpm lint`、`pnpm registry:check`、`pnpm typecheck`、根应用 Vue 类型检查、Home Worker 与 Server 两份 TypeScript 配置、Drizzle check、`pnpm build`、制品白名单复核全部通过 |
| 数据迁移 | 临时 Wrangler D1 从 0000 到 0011 就绪，16 张应用表、31 个索引、72 个触发器。0010 增量升级用例确认原数据摘要不变，缺索引、缺触发器及维护阻写均有覆盖 |
| 定向回归 | 21 个测试文件，128 项通过、0 失败、0 跳过。含严格确认、跨账号拒绝、两会话、并发写入、多 Agent 和历史、寄语、Queue/DLQ 重放、Clerk 故障、D1 最后写入失败、1,025 个互动目标跨轮恢复、他人数据隔离及再注册 |
| 生产构建的本地 HTTP 验收 | workerd、真实 Clerk SDK 验签、合成 JWT、模拟 Clerk 网络、本地 D1、队列和 SSR。首次删除注入 Clerk 503，立即失去分享和写权限。重试成功，模拟残留会话被撤销。旧 URL、Meta、带版本和无版本 OG 均不可用 |
| 缓存与制图 | 52 个版本化资源、latest.json、35 个稳定资源、6 个 HTML 和 11 个未登录 API 检查通过。OG 专项 6 项通过，临时重新渲染的 11 份预览与仓库逐字节一致 |
| 前端 | Playwright 在 1440×900、375×812、320×568 均通过。使用真实 Nuxt 组件、模拟远端 Clerk 菜单和删除响应，验证红色样式、居中、严格输入、取消、加载、防重、失败重试、成功提示及状态清理 |
| 真实环境 | **待验**。后续单独验证最终版本的 Clerk 删除、所有会话失效和同一 Google 或 GitHub 身份重新注册 |

未运行全量历史套件及生产发布命令。

本地可重复运行以下检查。最后一项使用内存 D1 和模拟的 Clerk 网络，无需外部凭据。

```sh
pnpm lint
pnpm registry:check
pnpm typecheck
pnpm exec vue-tsc --noEmit -p .nuxt/tsconfig.app.json
pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts
node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/wrapped-{account-api,account-deletion,account-ui,business-analytics,deletion-cursor,engagement,og,owner-boundary,preflight,release-gate,reliability,report-access,report-deletion,report-tasks,rollback,sharing,single-agent-migration,single-agent-scope,upload,letters,combined}.test.ts
pnpm build
pnpm cf-typegen
pnpm exec tsc --noEmit -p scripts/home/tsconfig.worker.json
pnpm exec tsc --noEmit -p scripts/home/tsconfig.server.json
node scripts/home/check-account-worker.mjs
```

浏览器回归使用本地 Wrangler 服务、模拟 Clerk 绑定和 Playwright。执行 `node scripts/home/check-account-ui.mjs http://127.0.0.1:8796`。该脚本只接受本机地址，并拦截账号请求。实际 Clerk 验收需单独的 Development 实例及专用新账号。

### 补充操作记录（不计入本阶段验收）

在收到仅做本地模拟的确认前，已使用独立 Clerk Development 临时实例和专用测试邮箱，在 375×812 浏览器窗口完成一次探索性联调。使用打包产物的临时副本，将生产密钥前缀及本站 Origin 检查替换为测试前缀和 localhost。仓库的生产限制保持不变。

- 测试用户经邮箱验证码登录，取消一次后上传合成报告和寄语、公开分享并确认删除。Worker 返回 200，浏览器显示提示并退出。Clerk 用户及第二会话回查 404，活跃会话为 0。原网页、公开 API 和 OG 均返回 404。
- 同一测试邮箱重新注册后得到新 ID，初始报告为空，新草稿为私密状态且统计为零，分享 ID 不同。清理后测试邮箱关联用户数为零。本机临时密钥、会话和测试数据库已移除。
- 此后增加了任务摘要一致性校验，收紧了 Clerk 会话列表返回 404 的处理。最终版本仅重跑本地模拟与定向测试。

## 7. 生产部署注意事项

1. 按 [Wrapped 发布顺序](../README.md#wrapped-发布顺序)申请独立维护窗口。先验证制品、备份恢复点和停写条件，暂停队列、DLQ 与 Cron，确保没有在途任务。仅对 `WRAPPED_DB` 执行受保护的 [0011 迁移](../scripts/home/drizzle/0011_account_deletions.sql)，完成结构、数据、外键与就绪检查后经维护入口发布。
2. 核实 Clerk 绑定指向同一个正式实例，支持会话查询、撤销和删除。检查 Clerk 自带的用户自助删除设置，避免 Manage account 中存在绕过 Worker 的第二个删号入口。管理员从 Clerk 后台直接删号也不会触发当前流程。
3. 确认新版独占流量且旧实例退出后再开放写入和调度。观察 `account_cleanup`、`account_cleanup_incomplete`、`account_recovery_failed` 和待处理行数。只查询汇总，不向日志输出身份或正文。
4. 回退旧版本前核查未完成删除及仍有效的凭证。保留 0011 和写保护。不得通过恢复旧备份重新公开已删除报告或恢复历史账号。

## 8. 边界与遗留事项

- 实际 Google/GitHub OAuth 重注册待验。未改动正式 Clerk 配置。法律页保留邮件渠道，本阶段未修改其文案和界面。
- [Cloudflare 队列整队清空](https://developers.cloudflare.com/queues/configuration/pause-purge/)会影响其他用户。已发出的消息随消费确认或平台保留期清理，删除后无法写回。服务不逐条清除平台在途副本。第三方分享预览、用户下载、已加载的其他窗口和基础设施备份也不在实时撤回范围内。
- 跨服务无统一事务。若浏览器在 Clerk 已删除后丢失响应，后续可能已登出，无法收到完成提示。Cron 仍会收尾。超大历史或持续外部故障可能跨多个调度周期，需监控积压。
- 额外尝试单独运行 Home 自动生成的 `.nuxt/tsconfig.app.json`，该配置同时引入模板的账单路径与 Nitro 的 Worker 声明，单独检查会报路径和 Cloudflare 类型缺失。仓库规定的根应用、Worker、Server 分开检查均通过。未改动模板支付或全局类型配置。
