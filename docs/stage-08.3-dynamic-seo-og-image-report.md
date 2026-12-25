# Stage 08.3 — Dynamic SEO Meta & OG Share Image

2026-12-25 · 本地开发与验收 · **PASS**

已为公开报告和 WalterAIBuilder 官方 Demo 接入服务端 Meta 与 1200 × 630 PNG。T01–T19 本地验收通过。未执行生产部署、数据库迁移、真实用户报告发布或第三方平台提交。

## 服务端输出

报告页沿用 Nuxt SSR。普通报告先通过 Stage 08.1 的公开 API 取得当前授权展示数据，随后将同一份 report 交给预览构建器和原阅读器。官方 Demo 读取现有 officialDemo 快照。调整了快照的 TypeScript 类型依赖，使服务端可独立读取数据，无需引入 Canvas 阅读器类型。官方快照的各项数值、作者信息和信件未改动。

构建器只选取展示名称、年度、Agent、Observed Tokens、Active Days、Longest Streak、Sessions、等级及英文称号。复用 letterNames、formatReportNumber、fullReportNumber、resolveAnnualLevel 和 annualLevelLabel。缺失统计从英文摘要中省略，图片以破折号代替缺失值，等级未知时省略。没有额外查询用户资料。

**公开名称边界**　Stage 08.1 的普通报告没有已授权的公开昵称或头像。普通报告使用中性称呼 A Coder 与字母 C，标题按年份和 Agent 生成，统计摘要和图片由各报告实际数据决定。相同年度及 Agent 的匿名报告标题可能相同，规范 URL 各自独立。官方 Demo 使用已公开的 WalterAIBuilder 与字母 W。未把登录者、Clerk 资料或查询参数作为作者来源。未新增姓名公开开关或数据库字段。

在页面 setup 中使用 useSeoMeta 和 useHead 输出 title、description、og:type、og:site_name、og:title、og:description、og:url、og:image 及宽高、类型、alt，以及 twitter:card、twitter:title、twitter:description、twitter:image 和 canonical。项目未配置 twitter:site，未添加账号。正式域名来自现有 shareLink，忽略追踪参数。普通公开和私人页面保留 noindex、nofollow，官方 Demo 允许索引。年度 Demo 别名指向同一官方规范地址。首页配置和 Sitemap 保持原样。

对本地 Worker 的匿名原始 GET 直接解析 HTML 的 head，不执行 JavaScript。每个要求的字段都只有一份。官方 Demo 的结果如下。

```text
WalterAIBuilder's 2026 Codex Wrapped | CodeToken
3.99B observed tokens, 83 active days, 687 sessions. Lv.3 · AI Geek. Discover WalterAIBuilder's 2026 Codex Wrapped.
https://wrapped.codetoken.cloud/report/WalterAIBuilder
https://wrapped.codetoken.cloud/api/reports/public/WalterAIBuilder/og.png?v=50e3248e75e83ee398655081
```

## 图片生成、权限及缓存

- `GET /api/reports/public/{shareId}/og.png` 支持不带参数或只带当前 `?v=…`。普通报告每次请求都走 publicReport 校验分享状态、删除标记、当前就绪版本和正文一致性。官方标识只对应固定公开快照。GET 无需登录，沿用 TASK_READ 来源限流。
- 无效、未分享、停止分享、删除中、已删除、未知标识及不匹配的版本均返回 404。多余参数或重复 v 不参与绘制。超限返回 429，依赖不可用返回 503。成功返回 image/png，响应设置 private, no-store 和 nosniff。授权失败时不提供报告专属 Meta 或图片。
- 图片版本由模板版本 celestial-1、实际预览字段及有效的原始 Token 数计算 SHA-256，取前 24 个十六进制字符。新版本改变展示数据时更新图片 URL。若所有输入都相同，沿用原内容版本。访问、点赞、AI 寄语和内部记录 ID 不参与计算。v 只能断言当前版本，不能选择历史数据。
- 每个 Worker 实例最多保留 8 张按版本区分的 PNG。先读取当前公开快照、校验版本，再查图片缓存。权限判断不缓存。停止分享后，即使字节仍在实例内也无法访问。没有新增 CDN 长缓存、独立 Worker、KV、R2、SSG、HTML 文件或数据库图片存储。
- 固定 SVG 模板绘制星空、星座、金色星盘和带环行星。采用 @resvg/resvg-wasm 2.6.2，Nitro 将 Wasm 作为独立模块交给 Wrangler。复用项目的 Cormorant Garamond 等高数字与 Unbounded 拉丁字形。中文名按需通过已有 ASSETS 绑定加载固定路径的 Noto Serif SC，仅使用站内字体。姓名经过规范化、字符限制、截短和宽度适配。无第三方资源抓取。每次渲染释放 Wasm 图像和 SVG 对象。
- 当前报告 DOM、CSS、动画、长图与互动计数逻辑均未因本阶段改变。图片、Meta 和爬虫 GET 不调用访问写接口。

## 实际 PNG 预览

前两张从本地 Worker 的带版本接口保存。后两张用同一套 SVG 模板、字体与 Wasm 渲染器直接输入合成展示数据，覆盖当前公开接口没有的用户名和等级组合。均检查了实际图像、尺寸和文字布局。测试数据不对外开放。

### WalterAIBuilder 官方 Demo

![官方 Codex 报告，3.99B，Lv.3 AI Geek](previews/stage-08.3/official.png)

### 普通用户合成报告

![合成 Codex 报告，4.93M，Lv.1 Zen Coder](previews/stage-08.3/synthetic.png)

### 超长中文与 Unicode 名称

![中文、拉丁重音及西里尔字母混排，Antigravity，缺失 Sessions](previews/stage-08.3/long.png)

### Lv.6 Token Black Hole

![合成 Grok 报告，136.25B，Lv.6 Token Black Hole](previews/stage-08.3/level6.png)

## 本地性能与构建影响

本地 Wrangler 打包产物通过回环 HTTP 读取完整响应，计时包括路由、权限读取、渲染或缓存读取与传输。两轮抽样，非生产 CPU 时间或延迟分位数。

| 样本 | 首次未命中 | 后续命中 | PNG 字节数 |
| --- | ---: | ---: | ---: |
| 官方 Demo | 312 ms，包含首次初始化 | 3–6 ms | 396746 |
| 合成 Codex | 195–199 ms | 5–8 ms | 394013 |
| 合成 Claude | 193–209 ms | 5–9 ms | 394901 |

Wrangler dry-run 初始工作树为 2822.84 KiB，gzip 626.71 KiB。最终为 5594.01 KiB，gzip 1696.54 KiB，压缩后增加约 1070 KiB。独立 Wasm 模块 2420.51 KiB，已纳入发布副本与指纹检查。约 3.3 MiB 的简体中文字体单独作为静态资源，无需随普通页面下载。构建对比包含工作树中的并行改动，数值反映整个构建的变化。

## 专项验收

| 编号 | 结果 | 本地证据 |
| --- | --- | --- |
| T01–T03 | PASS | 匿名 HTML 中直接取得官方、合成 Codex 和 Claude 三份独立摘要与图片。分别核对 3.99B、4.93M、20.17M，PNG 内容各不相同。 |
| T04–T06 | PASS | 校验 PNG 签名、IHDR 1200 × 630、Content-Type、summary_large_image、图片地址与唯一 canonical。带追踪参数的页面仍输出干净正式 URL。 |
| T07–T08 | PASS | 实际渲染中英文混排与超长名、缺失统计、不同 Agent、百万至千亿级数值、Lv.1、3、4、6。修正旧式数字下沿后未见重叠。 |
| T09–T10 | PASS | 同一 Worker 实例中，访问、点赞、待上传和失败均保留原 Meta 与 PNG。成功换版从 4.93M、21 天变为 7.74M、33 天。图片版本从 680e255ac22df9d81c11d62a 变为 494cbbb655bdf0a4ad5dea49，旧 v 返回 404。 |
| T11–T13 | PASS | 在已缓存图片的实例中停止分享，页面、无版本图片及两个版本地址均为 404。重新分享恢复当前内容。进入删除与完成物理删除后均无法再访问。 |
| T14 | PASS | 私人任务及历史版本页的 head 无任务号、报告统计或动态图片。不存在或未授权的报告无专属预览。已公开寄语也未进入 Meta 或图片字段。 |
| T15–T16 | PASS | Twitterbot、Discordbot、Slackbot、LinkedInBot、图片首读和命中后，三份报告 Views 均为 0。伪造版本、重复参数、task、姓名、Token、外部头像 URL 均被拒绝。 |
| T17 | PASS | Chromium 桌面与手机检查水合后标签、拆信、翻页、点赞、复制和下载。相同夹具生成的桌面、手机和 Demo 三份 1600 × 6424 长图与 Stage 08.2 基线逐字节一致。 |
| T18–T19 | PASS | 本地 Wrangler 与 Miniflare 临时 D1、Home 构建、标准 dry-run 和发布副本 --no-bundle dry-run 均通过。项目缓存检查通过，含 6 个页面及 10 个未登录接口。 |

以下 4 个测试文件共 17 项通过，0 失败、0 跳过。Nuxt typecheck、Worker 与服务器 tsc、相关文件 ESLint、registry:check、git diff --check 通过。

```sh
node --test scripts/wrapped-{og,official-demo,sharing,engagement}.test.ts
pnpm run build:home
node scripts/home/prepare.mjs --check
pnpm exec wrangler deploy --config wrangler.home.jsonc --dry-run
```

## 修改文件清单

- 页面和展示数据：`app/pages/report/[year].vue`、`app/utils/report/preview.ts`、`app/utils/report/official-demo.ts`。
- 图片路由与渲染：`scripts/home/server/api/reports/public/[shareId]/og.png.get.ts`、`scripts/home/server/services/preview-svg.ts`、`scripts/home/server/services/render-preview.ts`、`scripts/home/server/auth.ts`。
- 字体资源：`scripts/home/server/assets/og/serif.ttf`、`scripts/home/server/assets/og/sans.ttf`、`public/report/og-noto-serif-sc.ttf`、`public/report/font-licenses.txt`。
- 依赖与构建：`package.json`、`pnpm-lock.yaml`、`scripts/home/nuxt.config.ts`、`scripts/home/nitro.d.ts`、`scripts/home/prepare.mjs`、`scripts/home/check-release.mjs`。
- 测试与交付：`scripts/wrapped-og.test.ts`、`scripts/home/check-cache.mjs`、`docs/previews/stage-08.3/{official,synthetic,long,level6}.png`、本报告。

## 尚未验证与边界

仅本地验证，未测生产 Worker CPU 额度、跨区域冷启动、真实设备或第三方平台抓取与缓存。外部平台已经保存的副本可能继续显示。本地用模拟爬虫和匿名 HTTP 验证了本站输出。字体覆盖常用简体中文、拉丁及西里尔字母，未穷举全部 Unicode 字形。普通报告若要显示真实姓名，需要另行提供公开授权数据源。

保留现有工作树与并行出现的统计相关改动，未在本阶段开发或验收 GA4。未修改 Collector、Skill、数据协议、分享设置、版本、删除和互动业务，也未新增数据库迁移。

## 结论

**PASS**
