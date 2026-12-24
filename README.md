# CodeToken Wrapped

[CodeToken Wrapped](https://wrapped.codetoken.cloud) 统计用户设备上仍可验证的年度 AI 编程用量。首页可选择 Codex、Claude Code、Grok Build CLI、Antigravity 或 All。选择 Antigravity 时分别检查 CLI 和 IDE，只有 All 会发现所有已适配的本地来源。不同来源的实机验证范围见[开发与验收记录](docs/collector-development.md)。

首页 Prompt 优先使用 [Skill](https://wrapped.codetoken.cloud/skill.md) 中的官方 Collector。缺少兼容 Node 或所选格式确实不受支持时，执行 Agent 可根据[公开采集规范](https://wrapped.codetoken.cloud/collector/spec.md)和 [V1 Schema](https://wrapped.codetoken.cloud/collector/report-v1.schema.json) 用本机已有工具编写独立的只读采集程序。四项资源均须通过 SHA-256 校验，失败立即停止。采集器只生成本地 JSON。只有带任务凭证的外层 Prompt 才能在用户查看摘要并另行同意后提交统计。

## 独立寄语

[Skill 2.0](https://wrapped.codetoken.cloud/skill.md) 分别定义统计和寄语任务。统计报告持久化后，登录首页，打开 Copy Prompt → Letter Prompts。输入统计任务 ID 并点 Check report。同页已知的任务会自动填入。仅为当前版本实际纳入的产品逐一复制提示词，分别交给对应 Agent。Antigravity 两端共享一封寄语。

每份寄语 Prompt 带独立的 30 分钟凭证。Agent 只使用已有上下文，完整展示回顾 2026 和展望 2027 的两句话。可修改、重写或跳过。批准后只发送产品、语言和两句原文，公开分享需另行授权。寄语不影响报告可用性。重签会停用旧凭证，替换还会撤销待处理的原投递。详见 [07.3 验收记录](docs/stage-07.3-unified-skill-and-agent-letters-report.md)。

## 本地统计与验证

```sh
pnpm bundle:collector
pnpm test:collector
pnpm typecheck:collector
pnpm collect:wrapped --agent codex --year 2026 --timezone Asia/Shanghai
```

调整采集器或 [Skill 模板](scripts/collector/skill-template.md) 后重新打包。可直接运行 `node public/collector/wrapped.mjs --help` 查看参数。省略时区时使用设备时区。要测试隔离的合成历史，传入 `--home` 和测试主目录的绝对路径。开发者可运行 `pnpm debug:codex --summary` 查看脱敏统计。请勿将个人结果写入项目或静态目录。

## 公开 Skill 与发布验收

线上 Worker `codetoken-wrapped` 使用[独立 Nuxt 配置](scripts/home/nuxt.config.ts)和 [wrangler.home.jsonc](wrangler.home.jsonc)。Nuxt 4.5.2 和 Nitro 2.13.4 以 `cloudflare-module` 构建服务端入口 `scripts/home/.output/server/index.mjs`。[首页](https://wrapped.codetoken.cloud/)和[示例报告](https://wrapped.codetoken.cloud/report/2026)由 Worker 按请求渲染，HTML 禁止缓存。无参数的报告页使用内置演示数据，仅开放 [featuredReportUrl](app/constants/featured-report.ts) 指定的年份。登录后访问当前版本、历史版本和恢复任务的流程见 [Stage 07.7](docs/stage-07.7-report-access-version-management-report.md)。

[发布脚本](scripts/home/prepare.mjs)将 Skill、采集规范、V1 Schema 和所需资源复制到 `dist/home`。[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) 优先分发静态资源。[正式 Worker 入口](scripts/home/worker.ts)处理提交、Queue 和定时对账，其他请求交给 Nitro。保留 `ASSETS` 和专用 D1 的 `WRAPPED_DB` 绑定。首页沿用 [Stage 07.1](docs/stage-07-1-dynamic-prompt.md) 的任务生命周期。[Stage 07.2](docs/stage-07.2-dual-mode-collection-report.md) 只在专属 Prompt 中增加提交步骤。公开预览和 Dev 仍只在本地采集。

- 编辑 `public/collector/spec.md` 前五节后运行 `pnpm collection:spec`，用官方实现更新第六节的合成样例、V1 字节副本、统一 Skill 和前端摘要。Skill 模板通过占位符嵌入同一份规范，避免手动同步。旧版 `public/collector/schema.json` 只适用于 Codex v0.1。
- `pnpm test:wrapped` 和 `pnpm test:unit` 的独立对照用例需要 Python 3.9+ 和本机时区数据，无第三方包。该要求仅用于开发验收，用户的 Agent Mode 可选择本机可用语言。
- `pnpm build:home` 校验 Skill、规范、Schema、Prompt 摘要、登录组件、Worker 入口和静态目录。用 `pnpm exec wrangler deploy --config wrangler.home.jsonc --dry-run` 检查发布包。
- 本地开发使用 `pnpm dev`。该模式不加载 Clerk，不需要密钥文件。生产包必须运行在配置了 Clerk 的 Worker 上。
- `pnpm deploy:home` 重新构建并发布到 `wrapped.codetoken.cloud`。
- 在同一发布目录运行 `pnpm check:skill:http --production --home`，用本次产物核对报告、Skill 和前端脚本。脚本还会检查未发布年份的 Nitro 404 响应以及未开放的路径。此前的客户端实测范围见 [Stage 03.6 验收记录](docs/public-skill-acceptance.md)。

在 Cloudflare Dashboard 的 `codetoken-wrapped` 生产设置中，使用“添加变量”设置运行时变量，勾选“密钥”可添加 Secret。使用“添加绑定”连接资源。已设置 [`keep_vars: true`](https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth) 以便发布时保留控制台变量。以后添加资源绑定时，也要将绑定配置同步到 `wrangler.home.jsonc`。不要将密钥值写入仓库。

完整应用另用 `pnpm deploy:check` 核对生成文件、Nuxt 构建产物和首页 Prompt 的版本与摘要，再运行 Wrangler 发布演练。使用 `pnpm check:skill:http http://127.0.0.1:18736` 核对该端口上正在运行的本地 Worker。完整应用的 `wrangler.jsonc` 仍配置了不同的 Worker，切换前请核对域名归属。

## 年度报告 V1 数据协议

本地统计采用 Stage 03.2 的 [V1 Schema](shared/wrapped/report-v1.schema.json)。原 Codex v0.1 脚本与协议保留独立入口。参阅 [Token 统计规范](docs/token-accounting-standard.md)、[Agent 字段映射](docs/agent-field-mapping.md) 和[由采集器生成的合成报告](scripts/fixtures/wrapped/synthetic-collector.valid.json)。

修改 [TypeScript 定义](shared/wrapped/schema.ts) 后运行 `pnpm schema:wrapped` 导出 Schema，运行 `pnpm test:wrapped` 验证结构、计量和跨维度一致性。完整单测 `pnpm test:unit` 已包含这些检查。

## 已保留

- `/` 年度回顾首页、`/login` 登录/注册与全局登录弹窗。
- `/pricing` 通用定价；支付完成后回到 `/pricing?order=...`，从服务端轮询订单状态。
- Clerk 会话鉴权、D1 本地用户同步、安全登录返回地址。Clerk 控制台中配置的 OAuth/邮箱登录方式由 Clerk 组件承载。
- Creem 一次性购买、商品价格校验、幂等订单、HMAC webhook 验签、原子发放额度、退款按比例回收、争议记录。
- GA4 已接入 `G-SNYP5DWY31`，首次页面就绪及 Nuxt 页面切换后上报 pageview；地址中的查询参数和 hash 不参与上报。
- D1 + Drizzle 初始迁移、离线可展示的页面、Worker 本地预览及部署脚本。

已移除搜索、报告/PDF、R2、Queues、匿名免费额度、OpenWebNinja、Turnstile、Meta Pixel/CAPI、客服、通知中心及原站品牌资源。未引用的 Element Plus 等依赖也已清理。

## 本地启动

使用 Node 22.19+（22.x）、24.11+（24.x）或 >=26（推荐 Node 24 LTS），以及 pnpm 11.24。Nuxt 已升级并固定为 4.5.2，其余直接依赖保持原版本；Worker compatibility_date 沿用 2026-07-28，匹配 Wrangler 4.114.0 自带 workerd 支持范围。升级 Wrangler 后再验证并更新兼容日期。

```sh
pnpm install --frozen-lockfile
pnpm db:deploy-local
pnpm db:seed-local
pnpm dev
```

默认访问 `http://localhost:3000`。不填密钥也可查看首页、定价和法律页面，登录显示不可用，购买按钮禁用。默认 D1 使用占位 ID，仅用于本地模拟，不连接原项目数据库。仓库排除了环境文件和示例文件。需要配置本地服务时，可自行创建 `.env` 和 `.dev.vars`。

`.env` 由 Nuxt 开发/构建脚本读取；`.dev.vars` 为 Wrangler 本地运行环境。不要把 `.env` 当作生产 Worker secrets，也不要提交这两个文件。本地开发即使设置了密钥也不会启用 Clerk。

## Clerk

Wrapped 的 `pnpm build:home` 不需要密钥。生产 Worker 的[认证中间件](scripts/home/server/auth.ts)按请求读取 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `NUXT_CLERK_SECRET_KEY`，兼容已有的 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `CLERK_SECRET_KEY`。仅公钥进入公开配置。缺失或格式错误会返回 503。请勿在部署时覆盖现有绑定。

Clerk Production 提供 GitHub 和 Google 两种登录方式。访客可以选 Agent、预览 Prompt、查看 Skill 和 Demo。点击 Copy Prompt 后先登录，再确认隐私说明。确认后才创建或复用 2026 年任务。完整 Prompt 含短期提交凭证，只应粘贴给可信的本地 Agent。拥有者接口读取 Clerk 中间件提供的 `event.context.auth({ acceptsToken: 'session_token' })`，仅在 `isAuthenticated` 为真且存在 `userId` 时接受身份。

## SaaS 模板

以下 D1 和支付说明仅适用于独立的 SaaS 模板，不属于 `deploy:home`。

D1 用户通过受保护 API 中的 `ensureLocalUser` 按需同步；`/api/me` 返回基本资料和有效额度。保留原项目 Clerk 2.6.21 的 runtimeConfig 合并 patch，版本已固定，升级 SDK 时应重新检查该 patch。

没有保留 `/api/webhooks/clerk`：原实现只用于 Meta 注册转化，并非用户同步。当前不提供 Clerk 删除用户的自动同步；如需要，应新增独立的验签 webhook 和业务数据处理策略。

## Creem 配置

1. 使用自己的 Creem 测试商品。共享商品定义在 `shared/billing-catalog.ts`，默认示例是 5 / 10 / 30 credits，USD 4.99 / 8.99 / 19.99，有效期 365 天。
2. 初始 schema 迁移在 `drizzle/`；`database/catalog.sql` 创建默认禁用的商品，不含 provider ID。
3. 复制 `database/configure-products.sql.example` 到本地 SQL 文件，填写对应 Creem product ID，运行：

```sh
pnpm exec wrangler d1 execute DB --local --file /absolute/path/to/your-products.sql
```

4. `.dev.vars` 设置 `CREEM_API_KEY`、`CREEM_WEBHOOK_SECRET`。仅 `APP_ENVIRONMENT=production` 使用正式 Creem API，其余环境使用测试 API。正式和测试环境应使用不同 D1 数据库及商品 ID。
5. `.env` 与 `.dev.vars` 中同时设置 `NUXT_CREEM_PAYMENT_ENABLED=true` 和 `NUXT_PUBLIC_CREEM_PAYMENT_ENABLED=true`，重启应用。服务端开关控制是否允许创建订单，前端开关控制按钮。
6. 在 Creem 设置生产 webhook `https://wrapped.codetoken.cloud/api/webhooks/creem`。本地测试使用单独的 HTTPS 地址。`APP_URL` 用于生成支付成功后的回跳地址，应仅包含协议、主机和可选端口。

保留支持的事件：`checkout.completed`、`refund.created`、`dispute.created`。未知事件验签后确认接收，不提供订阅续费/取消功能。`billing_subscriptions` 表是现有支付关系的预留结构，不代表已实现订阅功能。退款处理是**处理 Creem 退款事件**，不提供用户主动调用 Creem 退款的接口；争议仅审计 opened 状态。

只有验证通过的 webhook 可以确认付款、发放额度，成功回跳 URL 本身不会触发到账。购买及退款写入额度流水；通用业务如何消费额度由新项目实现，本模板没有搜索扣费逻辑。

修改示例套餐后运行 `pnpm db:seed:generate` 更新初始化种子。种子对已有记录不会覆盖；上线后商品价格/权益变更请新建数据库迁移，历史订单保持购买时快照。共享商品编码同时用于服务端购买校验与账单摘要。

## Stripe 回调

`POST /api/webhooks/stripe` 接收 Stripe Snapshot 事件，使用 Stripe SDK 校验原始请求签名。此入口适用于模板的一次性积分包。模板自带的下单入口使用 Creem；接入方负责创建 Stripe Checkout Session。

1. 对目标 D1 应用迁移，本地使用 `pnpm db:deploy-local`。`0001_stripe_webhooks.sql` 为支付表增加 Stripe provider 并保留已有数据。
2. 本地在 `.dev.vars` 填写 `STRIPE_SECRET_KEY` 和 `STRIPE_WEBHOOK_SECRET`。部署时使用同名 Worker secrets。`APP_ENVIRONMENT=production` 配合 live key、live endpoint 和生产 D1，其余环境使用 test key、测试 endpoint 和独立 D1。使用 restricted key 时需要 Charge 和 Refund 的读取权限。
3. 创建支付时先保存 `pending` 本地订单、用户、金额、币种和权益快照。创建 `mode=payment` 的 Session，将本地订单 ID 填入 `client_reference_id`，将返回的 `cs_…` 保存到订单的 `provider_checkout_id`，`provider` 设为 `stripe`。回调按 Session ID 查找原订单，支付成功后保存 `pi_…` 到 `provider_order_id`。
4. 在 Stripe Workbench 配置生产端点 `https://wrapped.codetoken.cloud/api/webhooks/stripe`，选择 Snapshot 事件和 API 版本 `2026-10-28.endive`。开发时可用 `stripe listen --forward-to localhost:3000/api/webhooks/stripe`，此时使用该 CLI 会话输出的 `whsec_…`。

| 事件 | 本地处理 |
| --- | --- |
| `checkout.session.completed`、`checkout.session.async_payment_succeeded` | 已付款且金额、币种匹配时按订单快照发放积分。延迟支付先保持待支付。 |
| `checkout.session.async_payment_failed`、`checkout.session.expired` | 将待支付订单标记为失败或过期。 |
| `refund.created`、`refund.updated`、`refund.failed`、`charge.refunded` | 读取 Charge 和分页退款记录，按成功退款的累计金额比例回收积分。 |
| `charge.dispute.created` | 在原订单下记录争议。 |

其他事件验签后确认接收。事件 ID、处理状态、重试次数和错误码记录在 `billing_webhook_events`。订单尚未关联或 Stripe API 暂时不可用时，端点返回非 2xx，Stripe 可重新投递。重复成功事件不会重复发放或扣回积分。

## GA4 和站点信息

GA4 ID `G-SNYP5DWY31` 直接写在 `app/plugins/analytics.client.ts`，不需要 `.env` 或 Worker vars。插件在首次页面就绪和 Nuxt 页面切换完成后发送一次 `page_view`，同一路径的查询参数或 hash 变化不重复计数。页面地址和引荐地址均去掉查询参数及 hash，标题取自更新后的页面；Google Signals 和广告个性化已关闭。

为避免与手动上报重复，在 GA4「管理 → 数据流 → Web 数据流 → 增强型衡量 → 页面浏览 → 显示高级设置」中关闭“基于浏览器历史事件的页面变化”。上线后可通过 GA4 实时报告检查访问。

Nuxt 的 `NUXT_PUBLIC_SITE_NAME` 为 `CodeToken Wrapped`。首页的 canonical 和 Open Graph URL 共用 `NUXT_PUBLIC_SITE_URL`，开发默认使用 `http://localhost:3000`，生产构建默认使用 `https://wrapped.codetoken.cloud`。如需预览环境专用地址，在该环境单独覆盖 `NUXT_PUBLIC_SITE_URL` 和 `APP_URL`。本地 Worker 的地址由 `.dev.vars` 提供。

`/terms`、`/privacy`、`/refund-policy` 是明确的待发布占位页，没有复制原站法律条款，上线前填写自己的内容。UI 没有假称现有个人资料编辑页；账号管理使用 Clerk UserButton。

## 部署到自己的 Worker / D1

本模板未创建或部署任何云资源。先登录 Wrangler，创建你自己的 D1：

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create your-app-db
```

`wrangler.jsonc` 已声明自定义域名 `wrapped.codetoken.cloud`，并保留 workers.dev 访问。生产 `APP_URL` 和 `NUXT_PUBLIC_SITE_URL` 均为 `https://wrapped.codetoken.cloud`。部署前在 Cloudflare 核对 `codetoken.cloud` 区域、目标 Worker、同名 DNS 记录和域名绑定，确认没有冲突。

上线前核对 D1 的 `database_name` 和 `database_id`，并配置对应环境的密钥。确认生产支付环境就绪后再把 `APP_ENVIRONMENT` 从 `development` 切换到 `production`。

生产 secrets 使用 Wrangler 独立设置（不要提交到源码）：

```sh
pnpm exec wrangler secret put NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY
pnpm exec wrangler secret put NUXT_CLERK_SECRET_KEY
pnpm exec wrangler secret put CREEM_API_KEY
pnpm exec wrangler secret put CREEM_WEBHOOK_SECRET
```

Clerk publishable key 是公开配置，也可作为 vars；secret key 和 Creem keys 必须保持服务端 secret。模板的 `pnpm deploy` 另有环境检查，Wrapped 发布请使用上面的 `pnpm deploy:home`。以上命令仅为操作说明，本次抽取未执行。

```sh
pnpm db:deploy
pnpm db:seed
# 在自己的远端 D1 执行正式商品映射 SQL
pnpm cf-typegen
pnpm deploy:check
pnpm deploy
```

`deploy` 包含占位 D1 ID、生产 origin 和 Clerk 构建配置检查。`deploy:check` 仅构建和 dry-run 打包，不验证远端 secrets、Clerk 登录或真实支付。生产部署不会自动上传本地 `.env`。

## 验证和开发

```sh
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm build
pnpm db:check
pnpm preview:worker
```

`db:deploy-local` / `db:seed-local` 只修改本地模拟 D1；无 `local` 的对应命令操作你配置的远端 D1。Worker 预览默认端口 8787，测试支付时将 `.dev.vars` 中的 APP_URL 改成实际访问 origin。

核心文件：`shared/billing-catalog.ts`（商品）、`server/utils/zBilling`（支付核心）、`server/api/webhooks/creem.post.ts`（到账/退款）、`server/database/schema/index.ts`（数据库）、`app/plugins/analytics.client.ts`（GA）、`nuxt.config.ts` / `wrangler.jsonc`（运行配置）。

### Nuxt 4.5.2 升级说明

升级后已验证类型检查、lint、139 项单元测试、普通构建、启用 Clerk 模块的构建以及 Worker dry-run。开发服务器首页响应正常。当前上游 Nuxt CLI 的 `@bomb.sh/tab` 对 `cac` 的 peer 版本声明，以及 Nuxt DevTools 的 Vite hook 会出现兼容性警告；本次检查未发现影响启动或构建。真实 Clerk 登录和 Creem 支付仍需使用自己的配置验证。
