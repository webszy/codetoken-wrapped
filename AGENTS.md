# 给 AI 编码工具

做界面之前，先读 `registry/components.json`，再打开对应文档。能复用已有组件或 Nuxt UI 组件时，不要新写一套。

## 顺序

1. 在注册表里按用途查找。名称、源码、文档、props、slots 和状态都在 `registry/components.json`。
2. 注册表没有时，直接使用 Nuxt UI 4.10.0 已有组件：`UButton`、`UCard`、`UAlert`、`UEmpty`、`USkeleton`、`UContainer`、`UModal`、`UTable`、`UForm`、`UInput`。
3. 仍然不够，并且至少会有第二处复用时，再在 `app/components/ui/` 或 `app/components/marketing/` 增加组件。同时补 `docs/design-system/` 文档和注册表条目，并运行 `pnpm registry:check`。

## 不要做的事

- 不要安装另一套 UI 框架，也不要把组件抽成独立 npm 包。
- 不要为 `UButton`、`UCard`、`UModal`、`UAlert`、`UEmpty`、`UTable` 再包一层只转发属性的组件。
- 不要在 `app/assets/css/main.css` 里新增固定色值或全局元素选择器。颜色和圆角用 `--ui-*` 语义变量；组件默认样式写在 `app/app.config.ts`。
- 页面里的 Loading、Empty、Error 使用 `UiAsyncState`。
- 营销页顶部使用 `MarketingHero`。`UPageHero` 自带容器和另一套字号，不要放进现有的 `main`。
- `app/pages/dev/design-system` 只用于本地查看组件。生产构建会去掉 `/dev` 路由，不要把它链到公开导航。
- 不要为了调整界面去改 Clerk、Creem、D1、登录或支付逻辑。

## 本地检查

```sh
pnpm registry:check
pnpm dev
```

开发服务器打开 `/dev/design-system` 查看组件的 Ready、Loading、Empty 和 Error 状态。

## 年度报告 OG 分享图

- 只在 `scripts/home/server/services/preview-svg.ts` 排版 1200 × 630 sRGB PNG。保持复古证书的象牙白纸纹、金色双线与枝叶、酒红衬线主数字、右侧火漆和底部品牌。网站首页、信封和报告长图各自独立。文字必须动态渲染，按实际字形宽度适配。
- `public/report/certificate/stationery.png` 合并纸张、边框及外围植物。各级透明火漆单独放在同目录。服务端字体在 `scripts/home/server/assets/og/`，中文回退用 `public/report/og-noto-serif-sc.ttf`，更新字体时同步 `public/report/font-licenses.txt`。
- 只使用已授权的公开快照。由 `app/utils/report/preview.ts` 将原始 Token 数传给 `resolveAnnualLevel`，`annualLevelLabel` 生成称号。禁止在图片代码中复制等级门槛或用格式化数字判断等级。缺少公开名时图中用 Anonymous，不从 Clerk、邮箱、寄语或访问者资料补全。
- 已有业务等级需要新素材时，放入 `level-NN.png`，按 `scripts/home/server/services/certificate-assets.ts` 的 `levelSeals` 用等级编号登记路径和尺寸。当前画布为 320 × 320 透明像素，正面蜡体约 280 像素高，左上光源，保留接触阴影。构建清单自动读取映射。同步增加预览样本，避免在渲染器中新增等级分支。
- 图片接口每次先校验当前公开权限及版本。`render-preview.ts` 只读本地素材，按需取当前印章，用 Resvg Wasm 合成，在单个 Worker 实例中最多保留 8 张成图。修改模板、字体或素材后递增 `preview.ts` 的 `template`，保持 `private, no-store`，禁止由查询参数选择历史版本或外部资源。
- 运行 `pnpm preview:og` 和 `node --test scripts/wrapped-og.test.ts`。查看 `docs/previews/certificate/` 的各等级原图和 600、360 像素缩略图，核对超长名称、中文、极值、基线、印章及等级。

## Wrapped 发布

根目录 `wrangler.jsonc` 是唯一发布配置。保留 `codetoken-wrapped`、`WRAPPED_DB`、队列、Cron、限流、`keep_vars` 和 `dist/home` 资源白名单。禁止将模板的 `DB` 迁移或商品种子指向生产库。不要将密钥和管理员 ID 写入仓库。

`pnpm deploy:check` 运行本地发布验收。已授权的兼容更新使用 `pnpm deploy`，保留写入和调度。需要生产迁移或维护窗口时先阅读 [发布顺序](README.md#wrapped-发布顺序)，使用独立的维护入口。不要用裸 `wrangler deploy` 跳过发布检查。
