# Stage 08.1 — Public Report URL & Sharing Permissions

2026-12-25 · 本地开发与验收 · **PASS**

已实现按年度和 Agent 独立的公开报告链接、停止与恢复分享、单封 AI 寄语授权。13 个相关测试文件共 83 项通过，另完成本地 Worker HTTP 检查、桌面和移动视口交互及 PNG 核验。未执行生产迁移、部署、真实账号操作或真实报告发布。

## 使用与权限

在 My 2026 中，选择已就绪的单 Agent 报告。Share 开启公开访问并复制 `https://wrapped.codetoken.cloud/report/{shareId}`。界面事先告知任何获得链接的人都能阅读、下载并看到未来更新。Clipboard 被拒时保留已生效的公开状态，可选中地址或用 Copy link 重试。重试只复制，不再写库。

| 报告 | 当前寄语 | 匿名读取 |
| --- | --- | --- |
| 私有 | 未授权或已授权 | 页面及 API 均为 404 |
| 公开 | 未授权 | 统计与图表 |
| 公开 | 已授权 | 统计、图表和本版本获准的寄语 |

- 创建、生成、上传、提交寄语和下载均不会开启分享。登录本身不改变权限。草稿、删除中、无效版本无法公开。沿用 Legacy 只读归档约束。
- Review AI letters 先展示原文。Publish this letter 需单独点击。Make letter private 仅撤回这封寄语。寄语授权绑定报告、当前版本、寄语 ID、内容摘要与原文。版本已变化、文本已变更或未公开报告均不能用旧请求授权。
- Stop Sharing 立即关闭链接，也撤回当前寄语授权。重新分享恢复同一链接，只显示统计。此处选择重新确认寄语，避免停止后无提示地重新展示原文。
- 读取始终跟随 `reports.current_version`。等待上传、排队、处理中和失败时保留上一有效版本。新版成功后同一链接显示新版，历史版本只能通过 Owner 路径访问。当前正文或摘要异常时拒绝公开读取。
- 删除入口原有的撤权写入立即生效。清理完成后，退役表和触发器阻止重新绑定旧 ID。已交付的页面内容、下载和截图无法追回。

## API 契约

成功外层为 `{ success: true, data }`。失败返回 `success: false` 和 `data: null`，Owner 接口沿用错误码。所有读取和写入均为 `Cache-Control: private, no-store`。

| 方法及路径 | 身份 | 数据和行为 |
| --- | --- | --- |
| `GET /api/reports/overview` | Owner | 原有列表请求头 `X-Report-View: list`。每份报告带 `isPublic`、`shareId`、`path`、`shareUrl`，保留 current 与 tasks |
| `GET /api/reports/{reportId}/sharing` | Owner | 当前 `version` 与可复核的 `letters[]`。每封含 id、digest、agent、language、retrospective、outlook、isPublic |
| `POST /api/reports/{reportId}/sharing` | Owner | 严格二选一，设置报告或单封寄语的权限 |
| `GET /api/reports/public/{shareId}` | 匿名 | 仅 `{ report: LetterData, letters: CompanionLetter[] }`。禁止查询参数，无历史、任务或身份选择器 |
| `GET /report/{shareId}` | 匿名 | 小写 UUID v4。SSR 从公开 API 读取，客户端沿用授权结果。附带 task 或 version 返回 404 |

**设置报告权限** 使用 `{"isPublic":true,"version":10}` 或 `{"isPublic":false}`。version 为可选的当前版本校验值，界面开启时携带它。撤权不依赖旧正文可正常解析。成功返回 `{ isPublic, shareId, path, shareUrl }`。

**设置寄语权限** 使用 `{"letter":{"id":"<letter UUID>","version":10,"digest":"<64 位十六进制摘要>","isPublic":true}}`。关闭时将布尔值改为 false。成功返回 `{ letter: { id, version, isPublic } }`。该操作不会打开报告分享。

Owner 请求沿用会话、固定 Origin、JSON、1024 字节上限、读写限流和数据库阻写。无会话 401，来源不符 403，格式错误 400，目标不存在、非所有者或版本不匹配 404，超限 429，服务不可用 503。匿名读取使用独立键前缀按来源 IP 复用 TASK_READ。公开页和公开 JSON 不建立访问者的服务端 Clerk 身份，公开链接不授予 Owner API 权限。

## 数据库与并发

复用 `reports.share_id`、`reports.is_public`、唯一索引 `reports_share`、原有 UUID v4 生成逻辑与 `retired_report_ids`。不重写正文，不复制整份报告，不改 V1、任务生成、上传、消费、版本切换或删除流程。

[0008_letter_visibility.sql](../scripts/home/drizzle/0008_letter_visibility.sql) 仅新增 `report_letters.is_public`，默认 false。原有寄语全部私有。两个触发器分别在内容或归属字段更新时清除授权，以及报告停止公开时清除当前版本授权。沿用 0007 写入保护。

公开读取通过同一条 SQL 检查报告状态、当前提交、就绪任务、归属及寄语公开位。随后核对正文摘要、V1 一致性、产品范围、寄语格式及摘要。打开分享使用条件更新复核已验证的版本与正文，寄语授权在写入时复核公开状态及当前版本，防止检查与提交之间的版本变更导致误授权。

## 展示层与路由

- 保留 `/report/2026`、`/report/2026?task=…`、带 version 的私人历史和 `/report/WalterAIBuilder`。动态路由仅额外接受 Share ID 格式。官方快照、作者资料、首页 Demo 入口及统计未改。
- 私人接口沿用原有的会话及任务校验。公开接口复用 `toPersonalLetterData` 生成明确的展示投影，仅交付统计、序列、等级、称号、评语等展示字段。已批准的寄语只含 agent、language、date、message。未传递数据库行、原始 V1、账号、凭证、历史或未授权文本。
- 公开页用 Agent 名称与首字母替代账号资料。私人页通过工厂函数提供收信操作。阅读器不再接触任务键，公开报告和 Demo 不提供管理能力。三种来源都进入同一 LetterEdition、信封、LetterReader、prepareBook 和 PNG 导出路径。
- 保留现有 SSR 和资源交付方式。仅首次水合复用当前请求数据，离开页面清理缓存，浏览器从往返缓存恢复时重载。没有为个人生成 HTML、增加浏览器持久化、SSG、额外服务、公开列表或统计事件。长图沿用原站点标记，未新增分享二维码。

## 修改文件清单

下表按仓库相对目录列出本阶段文件。原工作树中的 README、GA4 插件、.openidea 和未跟踪的 Stage 07.V.3 文档保留，不计入本阶段。

| 目录 | 文件 |
| --- | --- |
| 根目录 | `nuxt.config.ts` |
| `shared/wrapped/` | `sharing.ts` |
| `app/components/` | `PromptBar.vue`、`auth/WrappedAccount.client.vue`、`report/LetterReader.vue` |
| `app/composables/` | `useReportAccess.ts`、`useReportLink.ts`、`useReportLetters.ts` |
| `app/` | `constants/featured-report.ts`、`pages/report/[year].vue`、`utils/report/letter-book.ts` |
| `app/content/legal/` | `shared.ts`、`privacy.ts`、`terms.ts`，同步原有分享说明 |
| `scripts/home/` | `nuxt.config.ts`、`prepare.mjs`、`migrate.mjs`、`check-release.mjs`、`check-cache.mjs`、`test-fixture.ts` |
| `scripts/home/drizzle/` | `0008_letter_visibility.sql`、`meta/0008_snapshot.json`、`meta/_journal.json` |
| `scripts/home/server/` | `auth.ts`、`database/schema.ts`、`services/endpoint.ts`、`services/report-access.ts`、`services/report-body.ts`、`services/sharing.ts` |
| `scripts/home/server/api/reports/` | `public/[shareId].get.ts`、`[id]/sharing.get.ts`、`[id]/sharing.post.ts` |
| `scripts/` | `wrapped-sharing.test.ts`、`wrapped-report-link.test.ts`、`wrapped-report-access.test.ts`、`wrapped-official-demo.test.ts`、`wrapped-preflight.test.ts`、`wrapped-release-gate.test.ts` |
| `docs/` | `home-report-link.md`、`stage-08.1-public-report-sharing-report.md` |

## 针对性验收

| 编号 | 结果 | 证据 |
| --- | --- | --- |
| T01 | PASS | 新建草稿不能分享，首次保存后按 Share ID 仍不可读 |
| T02 | PASS | 桌面及移动视口实际点击 Share 并读回剪贴板。另测拒绝写入后重试、不重复 POST 和账号切换 |
| T03 | PASS | 本地 Worker 匿名 HTML 和 API 均 200，浏览器成功开封阅读 |
| T04 | PASS | 合成非所有者读写被拒。匿名、跨 Origin、错误请求体、限流、写入保护均覆盖 |
| T05 | PASS | 停止后同一页面及 JSON 连续读取均 404，原私人正文仍可读 |
| T06 | PASS | 原链接恢复为 200，寄语未自动恢复 |
| T07 | PASS | 同一 Share ID 从 3 个活跃日切换到 8 个活跃日，保留开启状态 |
| T08 | PASS | 等待上传、排队、处理中及失败时上一版本与获准寄语仍可读 |
| T09 | PASS | 停止分享后重新生成仍私有，链接标识未变 |
| T10 | PASS | 删除中尚有寄语记录，页面和 API 已拒绝。清理后复用旧 Share ID 被数据库拒绝 |
| T11 | PASS | Codex、Claude 的链接及权限互不影响，四 Agent 归属回归通过 |
| T12 | PASS | 未授权寄语在公开 JSON、SSR HTML 及两页长图中均不存在 |
| T13 | PASS | 单独授权后页面和 API 返回核准原文，翻页可读，长图新增寄语页 |
| T14 | PASS | 同文新版本默认私有，旧授权请求失效，原地改写清除授权 |
| T15 | PASS | WalterAIBuilder 匿名阅读、原头像和名称、3,989,243,582 tokens、Lv.3 AI Geek 及长图通过 |
| T16 | PASS | 私人当前版本、历史版本、寄语与跨账号拒绝回归通过 |
| T17 | PASS | 合成样本网页与 PNG 显示 4.93M tokens、21 个活跃日、Lv.1 Zen Coder 及相同评语 |
| T18 | PASS | 对照完整展示投影，检查 HTML 和 JSON 不含合成 Owner、报告 ID、任务 ID、凭证及未授权原文 |
| T19 | PASS | 公开页面与 API 带 task、version 均返回 404。私人请求头不能切换报告 |
| T20 | PASS | Chromium 1366 × 900、390 × 844 开封、翻页、下载无横向溢出。两个宽度的管理操作通过 |

### 可复核检查

```sh
node --test scripts/wrapped-{sharing,report-link,report-access,report-deletion,report-letters,official-demo,letter-png,letter-data,release-gate,preflight,owner-boundary,rollback,single-agent-migration}.test.ts
pnpm registry:check
pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts
pnpm run build:home
pnpm run typecheck
pnpm exec tsc -p scripts/home/tsconfig.server.json --noEmit
pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit
git diff --check
```

以上通过，83/83 测试通过，跳过 0。另对变更的 TS、Vue、MJS 文件执行 ESLint 通过。临时 Wrangler D1 完整应用 0000 至 0008，本地 readiness 返回 DATABASE_READY。历史夹具升级后 34 封寄语全部为私有。空库 Worker 上运行 `node scripts/home/check-cache.mjs`，核验 44 个版本化资源、latest.json、27 个稳定资源、6 个 HTML 页面、10 个无会话 API 响应及新增公开 404 检查。

浏览器额外验收使用临时 Playwright 脚本。匿名访问运行在本地构建的 Worker 和隔离 D1 上。Owner 点击测试使用合成登录状态，请求接到真实服务函数和临时 SQLite 副本。会话与请求边界由单独的端点测试覆盖。浏览器外部请求被拦截，模拟 Clerk 域名的 SDK 加载失败符合预期。带寄语长图为 1600 × 6424，无寄语长图为 1600 × 4344。检查了实际导出的 PNG 与阅读器内容。临时脚本、截图和数据库均未加入发布资源。

## 未解决问题与上线边界

本阶段本地范围内未发现阻塞项。未验证真实 Clerk 双账号、真实移动设备、生产流量或生产缓存。既有 GA4 页面浏览仍按路径统计，公开链接路径可能含 Share ID。本阶段未新增或修改统计逻辑。上线前仍需按既有流程在获授权窗口应用 0008 并发布匹配的 Worker，本次未执行。

**PASS**
