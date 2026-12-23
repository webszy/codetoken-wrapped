# Stage 06.1 · Clerk 生产登录与公网验收

2026-12-23 已发布到 [CodeToken Wrapped](https://wrapped.codetoken.cloud/)。Cloudflare Worker 为 `codetoken-wrapped`，最终版本为 `58daf8b1-5a06-4c39-b1b1-800a7f575672`。按最新确认，登录方式包括 GitHub 和 Google。两个入口均已跳转到对应的正式授权页面。尚未批准第三方授权，不能据此判定登录闭环通过。

## 实现与边界

- [独立 Nuxt 配置](../scripts/home/nuxt.config.ts)沿用 Nuxt 4.5.2、Nitro 2.13.4、官方 `@clerk/nuxt` 2.6.21 和现有补丁。首页及 Demo 通过 Worker 按请求渲染并返回 `Cache-Control: private, no-store`。静态目录不含页面 HTML 或会话数据，避免[静态资源优先匹配](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)跳过认证中间件。
- [服务端中间件](../scripts/home/server/auth.ts)优先读取 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `NUXT_CLERK_SECRET_KEY`。发布前后核对生产版本，实际绑定为公开变量 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和机密 `CLERK_SECRET_KEY`，因此兼容这组名称。保留原实例、域名、绑定和 Secret。只将公钥放入公开配置。
- 生产密钥缺失、前缀不符或中间件初始化抛错时返回 503，不返回未认证替代实现。未在线删除密钥做故障注入。客户端若 15 秒仍未就绪会提示认证不可用并提供重试。访客复制 Prompt 和访问 Demo 不要求登录。
- [Clerk 官方中间件](https://clerk.com/docs/reference/nuxt/clerk-middleware)限定正式站来源并处理会话及握手。后续报告归属只能从 `event.context.auth({ acceptsToken: 'session_token' })` 获取，须同时检查 `isAuthenticated` 和 `userId`。本次未新增用户表、业务接口、任务、凭证、队列、支付、邀请或个人中心。
- [首页账号控件](../app/components/auth/WrappedAccount.client.vue)使用 [Clerk 官方登录弹框](https://clerk.com/docs/js-frontend/reference/components/authentication/sign-in)及 Appearance。授权使用独立窗口，避免离开当前 Prompt。账号菜单优先显示 GitHub 头像和昵称，缺失时使用 Clerk 资料。登录、过期与退出状态由 SDK 驱动。
- 本地两个 Nuxt 入口在 dev 模式均跳过 Clerk 注册。首页不挂载登录控件，模板里其他认证组件也采用开发模式守卫及延迟加载。未启动本地开发服务器，未创建测试实例、密钥文件或模拟登录状态。本阶段未编辑 Collector、Skill 和 V1 Schema，发布的是工作区已有且通过完整性校验的 Skill 版本。

## 检查结果

| 项目 | 结果与依据 |
| --- | --- |
| 类型与静态检查 | `pnpm typecheck`、独立站生成的 node/server TypeScript 项目、`pnpm registry:check`、`git diff --check` 均通过。根目录缺少 eslint 可执行入口，使用已安装的 Nuxt ESLint 依赖目录加入 PATH 后运行 `pnpm lint` 通过。 |
| 单元测试 | `pnpm test:unit` 通过 275 项，包含报告数据、分页、寄语及 PNG 编码相关测试。 |
| 本地开发隔离 | 用 Nuxt Kit 分别加载根目录和 `scripts/home` 开发配置，设置 `dev: true`、`dotenv: false`。断言无 Clerk 环境变量、模块、插件、服务端处理器和启用标志。检查范围为配置和代码路径。 |
| 生产构建与发布 | `pnpm build:home` 通过，生成 41 个公开文件。使用 Wrangler 4.114.0 对 `wrangler.home.jsonc` 先执行 dry-run，再以 `--keep-vars` 发布相同产物。无本地 Clerk 密钥依赖。 |
| 运行时与客户端 | 首页和 Demo 均返回 200、生产公钥及 Clerk SSR 状态。公开 HTML、静态目录及生产构建扫描未发现 Clerk 私钥。部署切换时新脚本曾短暂返回 404，重新加载后恢复，最终线上 26 个 JS、CSS、JSON 与本地产物逐字节一致。 |
| 首页与登录框 | Chrome 实测右上角 Sign in，打开后显示 Sign in to CodeToken Wrapped、Continue with GitHub、Continue with Google。关闭后仍选中 Codex，Prompt 保持对应内容。 |
| GitHub 与 Google | 最终版分别打开 GitHub 的 Authorize CodeToken Wrapped 和 Google 账号选择页。未代选账号或同意授权。关闭 Google 窗口后可重新选择登录方式。 |
| 取消授权 | 早期同页跳转在 GitHub Cancel 后遇到 Clerk 授权错误，最终改用官方 popup。当前首页保持原地址及 Agent 状态。GitHub Cancel 的回调窗口曾连接失败，重试停在账户门户的 Cloudflare 安全验证，关闭窗口和弹框后首页正常。自动关闭回调窗口待验证。 |
| Prompt、Skill 与 Collector | 访客选择 Codex 并确认复制后出现 Copied，浏览器工具未读回剪贴板内容。运行 `pnpm check:skill:http --production --home` 通过，Skill v1.1.1 和嵌入的 Collector v1.0.1 的 SHA-256 与前端一致。 |
| 访客报告 | 通过首页链接打开 [2026 Demo](https://wrapped.codetoken.cloud/report/2026)，实测拆信、生成 1350 × 1800 卡片及 PNG 保存链接。多页信件、AI 寄语和长图导出仍遵循原有开发预览限制，未作为生产 UI 验收通过。 |
| 路由边界 | 未发布年份、`/login`、`/api/me`、`/dev/design-system` 和独立 Collector 路径均返回 404。 |

## 待负责人验收

1. 在正式首页分别使用 GitHub、Google 完成真实授权。如账户门户出现安全验证，由本人完成。确认回到首页、头像及账号菜单昵称正确。
2. 刷新首页确认有效会话保留。点击 Sign out 后确认恢复 Sign in，再刷新确认仍为访客。另用已过期或已撤销的会话复测。
3. 在 GitHub 点击 Cancel，检查账户门户完成安全验证后是否自动关闭。确认原窗口仍保留选择和 Prompt。
4. 将复制内容粘贴至纯文本编辑器核对所选 Agent 和完整命令。未要求执行采集或上传个人数据。
