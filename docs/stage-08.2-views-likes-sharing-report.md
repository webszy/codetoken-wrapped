# Stage 08.2 — Views, Likes & Sharing Interactions

2026-12-25 · 仅本地开发与验收

普通公开报告与 WalterAIBuilder 官方 Demo 已支持访问去重、点赞、取消和刷新恢复。My 2026 中可查看每个 Agent 的统计、打开 My Link、分享和停止分享。本阶段沿用 Stage 08.1 的服务端权限、报告正文和渲染组件。未执行生产迁移、部署或真实账号操作。

## 统计口径与权限

- Views 累加每份报告每天首次有效访问，以服务端 UTC 日期为准。同一人跨日再次打开可增加一次。累计数不能用来推算独立人数。
- 浏览器等阅读器发出 ready 且页面可见、未处于预渲染状态后，再异步获取互动数据。仅在服务端指示需要计数时提交访问。SSR、正文 GET、统计 GET、预取、已识别的爬虫与链接预览、下载、翻页和点赞不会写入访问。页面重新可见时重新检查互动状态。
- Clerk 服务端核验的会话优先。普通报告排除已登录所有者的 Views，允许其在公开页点赞。匿名访客通过首次统计 GET 取得随机 UUID v4 第一方 Cookie `__Host-wrapped-visitor`，具备 Secure、HttpOnly、SameSite=Lax、Path=/，有效期一年。浏览器支持 Web Locks 时串行处理同源标签页的首次读取和按需计数。
- D1 只存按目标和身份类型区分的 SHA-256 摘要。原始 IP 只参与现有短期限流，互动表不保存 IP、Cookie 原值、账号 ID 或指纹。公开响应不包含访客名单及私人字段。
- 普通报告以不可复用的 share_id 为键。每次读写都检查公开状态、删除标记、当前有效版本及其任务归属。成功换版保留互动，停止分享立即拒绝公开读写，重新开启恢复原计数及点赞。物理删除报告时清理互动。不同 Agent 各自独立。
- 官方快照使用固定目标 `WalterAIBuilder`。年度入口 `/report/2026` 展示同一官方快照时共用该目标。带任务参数的私人页、历史版本以及开发预览不进入互动流程。没有为 Demo 创建私人报告或修改作者数据。

## 分享和展示

My Link 在已公开时打开公开页，私人状态下打开所有者报告。已公开时保留 View 供本人查看私人内容。Views 与 Likes 为只读数据。Share 在必要时先发布，再复制正式公开链接。重复点击已公开报告的 Share 只复制。成功反馈为 `Link copied!`，停止分享为 `Sharing stopped.`。剪贴板拒绝时仍可重试或选中管理菜单中的公开地址。原有 AI 寄语独立授权规则保持不变。

阅读器末页复用 Like、Share、Download 和 Replay。空心与实心爱心反映服务端状态，请求期间锁定按钮，失败保留原值并允许重试。公开页 Share 仅复制规范地址。收到 404 后隐藏互动操作。独立的 useReportEngagement 维护当前页面的互动状态，阅读器只接收展示数据并发出操作事件。互动请求不取正文、不重建书页，不写入 V1、历史版本、PNG 或浏览器报告缓存。

## API 契约

以下三条路由共用前缀 `/api/reports/public/{shareId}`。允许 UUID v4 或官方标识，拒绝附带查询参数。

| 方法与路径 | 请求与效果 |
| --- | --- |
| GET `/engagement` | 读取累计 Views、有效 Likes、本人 liked。符合条件时响应头带 `X-Wrapped-Record-View: 1`。可设置匿名 Cookie，无统计写入。 |
| POST `/view` | 请求体 `{}`。按服务端时间、身份和公开权限判断是否新增一次访问。 |
| PUT `/like` | 严格接受 `{"liked":true}` 或 `{"liked":false}`，明确设置目标状态。 |

成功响应采用项目统一的 `{"success":true,"data":{"views":1,"likes":1,"liked":true}}` 格式。数值来自当次数据库快照。所有者 `GET /api/reports/overview` 的每个报告增加整数 `views` 与 `likes`，无互动时均为 0。

互动响应使用 `private, no-store`。写操作要求正式站同源 Origin、application/json 和最多 128 字节。匿名写须先建立 Cookie。错误包括 400 参数错误、403 Origin 错误、404 不可用、413 超长、415 类型错误、428 缺少匿名 Cookie、429 超限、503 服务异常。按动作和 IP 复用 TASK_READ 与 TASK_MUTATE 限流，分别为每分钟 60 和 10 次。写入沿用 home_control 数据库写保护。

## 数据库与开销

增量迁移 `0009_engagement.sql` 不改写现有报告。以下是 SQL 语句及逻辑数据行的开销，实际计费还受索引维护影响。

| 对象或操作 | 约束与开销 |
| --- | --- |
| report_engagement | target 主键，首次互动惰性创建，views、likes 有非负约束。 |
| report_views | 主键 (target, visitor, day)，day 为 UTC 日序号。独立 view_expiry 索引支持清理。 |
| report_likes | 主键 (target, visitor)，只保留有效点赞。 |
| 读取与刷新 | 每次统计 GET 一条 SELECT。按主键读取汇总，两个 EXISTS 分别检查点赞和当天访问。管理概览在原查询中 LEFT JOIN 汇总，无逐报告请求或全表 COUNT。 |
| 访问或点赞 | 一次 D1 batch 包含条件写入和结果读取。首次访问或点赞插入一行关系，由触发器新增或更新一行汇总。取消时删除一行并减一。重复设置由唯一约束或条件删除处理，影响零行。关系和计数在同一事务提交。 |
| 清理 | 复用每 10 分钟的定时任务，按索引每轮最多清理 500 条早于昨日的去重记录，保留累计 Views。删除报告时由触发器删除汇总，并按外键级联清理剩余关系。 |

本机 Wrangler 临时 D1 从空库应用 0000 至 0009，readiness 返回 DATABASE_READY。SQLite 的 EXPLAIN QUERY PLAN 验证普通报告读取命中 reports_share、汇总与两类访客索引，清理命中 view_expiry。

## 本阶段修改文件

以下清单仅列出本次改动，保留工作树中已有的 Stage 08.1 与其他修改。

| 范围 | 文件 |
| --- | --- |
| 共享类型、官方标识 | `shared/wrapped/sharing.ts`、`app/constants/featured-report.ts` |
| 页面与交互 | `app/pages/report/[year].vue`、`app/components/report/LetterReader.vue`、`app/components/PromptBar.vue`、`app/composables/useReportEngagement.ts`、`app/composables/useReportAccess.ts`、`app/composables/useReportLink.ts` |
| 服务端 | `scripts/home/server/services/engagement.ts`、`scripts/home/server/services/engagement-endpoint.ts`、`scripts/home/server/services/sharing.ts`、`scripts/home/server/services/report-access.ts`、`scripts/home/background.ts` |
| API | `scripts/home/server/api/reports/public/[shareId]/` 下的 `engagement.get.ts`、`view.post.ts`、`like.put.ts` |
| 数据库 | `scripts/home/server/database/schema.ts`、`scripts/home/drizzle/0009_engagement.sql`、`scripts/home/drizzle/meta/0009_snapshot.json`、`scripts/home/drizzle/meta/_journal.json` |
| 合成数据与专项用例 | `scripts/home/test-fixture.ts`、`scripts/home/sharing-fixture.ts`、`scripts/wrapped-engagement.test.ts`、`scripts/wrapped-sharing.test.ts`、`scripts/wrapped-report-link.test.ts` |
| 迁移相关测试适配 | `scripts/wrapped-preflight.test.ts`、`scripts/wrapped-release-gate.test.ts`、`scripts/wrapped-report-deletion.test.ts`、`scripts/wrapped-single-agent-migration.test.ts` |
| 使用和隐私说明 | `app/content/legal/privacy.ts`、`docs/home-report-link.md`、`docs/stage-08.2-views-likes-sharing-report.md` |

## 专项验收

Node 测试 9 个文件，59 项通过，0 失败，0 跳过。使用以下命令复现。另通过 home 构建、Nuxt typecheck、服务端与 Worker 的 tsc、改动文件 ESLint、Drizzle check、组件注册表检查及 git diff --check。

```sh
node --test scripts/wrapped-{engagement,report-link,sharing,report-access,report-deletion,single-agent-migration,preflight,release-gate,rollback}.test.ts
```

浏览器专项使用本机 Chromium、临时 Wrangler D1 与合成报告。匿名读写经本地 Worker，浏览器测试仅在回环请求中模拟允许的 Origin。管理菜单使用合成所有者与本地服务响应，私人阅读器使用开发模式和合成任务响应。没有连接生产站点进行验收。

| 场景 | 结果 | 验证内容 |
| --- | --- | --- |
| T01–02 匿名与刷新 | PASS | 首访 +1，同日刷新只读、不再 POST。UTC 午夜两侧分别计数。 |
| T03 所有者 | PASS | 合成 Clerk 会话优先于匿名 Cookie，本人访问没有写入。 |
| T04–07 点赞与恢复 | PASS | 首次 +1、重复设置不变、刷新恢复实心、取消至 0。模拟请求中断保持原心形，重试成功。 |
| T08 多标签 | PASS | 两个初始无 Cookie 的标签同时打开同一报告，只发一次访问 POST。并发点赞均返回 1，取消均返回 0。另测 12 路同状态请求及混合顺序。 |
| T09–10 Agent 与版本 | PASS | Codex、Claude 各自计数。换版后同一链接、累计量及个人点赞状态不变。 |
| T11–13 撤销、恢复、删除 | PASS | 撤销后读写均拒绝，概览保留计数。恢复后可见原值。进入删除即失效，物理删除清理三表，新报告从零开始。 |
| T14 官方 Demo | PASS | 独立浏览器会话实际访问、点赞、刷新、取消均成功。保留 WalterAIBuilder、3.99B tokens、Lv.3 AI Geek 和原评语。 |
| T15 接口故障 | PASS | 统计 GET 模拟 503，仍可拆信、翻页到末页并看到下载按钮。写保护失败不影响正文读取。 |
| T16 管理菜单 | PASS | 两种视口均显示合成的 2 Views、1 Like。核对 My Link 两种地址、首次分享、重复复制、撤销和寄语权限。 |
| T17 私人报告 | PASS | 读到末页只有 Download 与 Replay，全程未发公开互动请求。 |
| T18 PNG | PASS | 桌面与移动合成报告、移动 Demo 共三份 1600 × 6424 长图与 Stage 08.1 各自基线逐字节相同。下载未增加访问。 |
| T19 预取和爬虫 | PASS | 纯 GET 无统计写入。Twitterbot、facebookexternalhit、预取及预渲染标记不发计数指示，模拟 POST 也不增量。 |
| T20 桌面与移动 | PASS | 1366 × 900 与 390 × 844 完成拆信、翻页、末页互动、复制和下载。互动保留当前页，无横向溢出。 |

另测 501 个过期去重键分两轮清理，当日与昨日条目保留，历史累计量不变。验证 Origin、限流、写保护、Cookie 属性、非法请求体以及响应字段白名单。

## 尚存边界

- 官方 Demo 暂无可核验的作者账号映射，无法排除作者本人访问。未按用户名猜测身份。
- 未登录所有者按普通匿名访客计数。切换设备、清除 Cookie、切换登录状态可能得到新身份。禁用第一方 Cookie 时匿名用户仍可阅读，无法可靠计数或点赞。无 Web Locks 的浏览器在多个标签同时首次打开且尚无 Cookie 时可能产生多个匿名身份。
- 预览过滤依赖可见性、请求用途和已知 User-Agent，不能识别所有模拟真实用户的自动化浏览器。限流按动作和 IP 计算，共享出口可能触发同一配额。高峰期过期记录可能需多轮清理。
- 本次只验收本地构建、合成身份与 Chromium 视口，未测试真实 Clerk 账号或生产负载。未来上线前需应用 0009 迁移。本阶段未变更 GA4、SEO、OG、Collector、报告生成或导出逻辑。

## 结论

**PASS**
