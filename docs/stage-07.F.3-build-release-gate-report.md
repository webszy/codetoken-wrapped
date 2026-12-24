# Stage 07.F.3 — Build & Release Gate Hardening

2026-12-24 · CodeToken Wrapped · **本地发布门禁 PASS，生产缓存未验证**

| 编号 | 结论 | 本轮直接证据 |
| --- | --- | --- |
| F08 · P2 | **RESOLVED / PASS** | 旧配置复现 Nitro 外部导入失败。冻结安装后根 Nuxt SSR 和 Home Worker 均构建成功，最终服务端产物无未解析的共享 TS 导入 |
| F09 · P3 | **RESOLVED / PASS** | 对照安装找不到 eslint。候选使用项目内 ESLint 10.7.0，原命令 `pnpm run lint` 退出 0 |
| F04 · P2 | **RESOLVED / PASS（本地）** | 旧目录丢失规则，JS、CSS 实测需重新验证。新目录逐文件验证通过，44 个版本化资源均返回一年期 immutable，稳定地址和动态响应另验 |

只复核 [Final Review §2、§16](./stage-07-final-review.md) 的三项工程缺陷。已对照 [F.1 数据安全报告](./stage-07.F.1-data-safety-deletion-reliability-report.md)、[原构建与缓存修复报告](./stage-07.F.2-build-cache-owner-boundary-report.md) 及 [F.2 采集上传报告](./stage-07.F.2-decoupled-collection-upload-report.md)。前一轮工作树已有三项基础修复，本轮保留它们，复现旧行为并加强候选包检查。未改动 API、数据库、统计规则、登录、报告页面或动画。未执行生产部署、迁移或线上探测。

## 1. 基线与隔离方式

- 分支 `main`，HEAD `b7ad628dd8fea36560867eee03becea5b7e19f3b`。首次读取有 44 个已跟踪文件修改、20 个未跟踪条目，无暂存。检查时另有首页示例链接的三个文件发生变化，包括 `featured-report.ts`、报告页和 Home 路由配置。快照基线为 47 个修改、20 个未跟踪条目。保留所有已有修改。结果适用于含未提交文件的候选，单独检出 HEAD 不包含这些修复。
- Node 24.19.0，工作区 Git 2.55.0。默认 pnpm 为 11.25.0，验收按项目 `packageManager` 选用 11.24.0。Nuxt 4.5.2、Nitro 2.13.4、Vite 8.3.1、Vue 3.5.40、TypeScript 6.0.3、Wrangler 4.114.0、Drizzle Kit 0.31.10 均由候选锁文件提供。
- 在独立临时目录分别创建旧配置对照、候选和最终复验副本。用 `git ls-files --cached --others --exclude-standard` 选择源码并排除编辑器目录 `.openidea`。不复制原有依赖、构建目录、Wrangler 状态、环境文件或 Git 元数据。最终 418 个文件与工作树逐字节比对一致，计数不含本报告。
- 隔离 HOME、PATH 和 pnpm 虚拟存储，使用本地离线包镜像的原始文件与索引副本、pnpm 注册表及供应链验证元数据，关闭全局虚拟存储和安装副作用缓存，包以复制方式导入。全局 PATH 中没有 ESLint。对照首次尝试缺少离线注册表元数据，补齐元数据来源后按原锁文件安装，未跳过供应链检查。两份候选均在空目录执行 `pnpm install --frozen-lockfile` 成功，各安装 947 个包、检查 34,510 个文件，下载 0 个包。postinstall 的 `nuxt prepare` 正常生成 ESLint 配置和类型。

## 2. 根因和对应实现

### F08 · Nuxt SSR 与 Nitro 的共享模块解析

[报告数据层](../app/utils/report/letter-data.ts) 使用共享的 accounting、time 和 schema。旧根应用的 SSR 构建把 shared 模块外部化，Rolldown 再将绝对外部引用转换为从生成目录向上回溯的相对路径。Nitro 的 cloudflare-module 打包无法解析这些外部 TS 引用，报 `externals are not allowed`。

对照副本使用 HEAD 的根配置、包清单与锁文件，业务源码保留候选版本。本轮首先报错的是 `../../../../../../../../shared/wrapped/products.ts`。同批年报 SSR 代码中的 accounting、time、schema 和 consistency 均使用相同的相对路径形式，符合原审查先后报错文件不同的现象。

保留 [nuxt.config.ts](../nuxt.config.ts#L27) 的 `vite.build.rolldownOptions.makeAbsoluteExternalsRelative: false`。候选 SSR 中间产物中 accounting 和 time 均指向当前隔离目录下原始共享文件，Nitro 随后完成打包。额外扫描最终根应用 54 个及 Home 52 个服务端 JS/MJS 文件，均无裸露的 shared/wrapped TS 导入或对应构建机绝对路径。两套入口、SSR、页面和原有构建前后校验均保留。没有复制共享实现。

### F09 · 本地 ESLint 可执行文件

原脚本是 `eslint .`。Nuxt 模块提供配置，ESLint 仅出现在依赖图时，pnpm 的隔离安装没有在项目根暴露 CLI。对照中 `pnpm run lint` 实测 `sh: eslint: command not found`。

保留 [package.json](../package.json#L62) 的直接开发依赖 `eslint@10.7.0`，满足 `@nuxt/eslint@1.16.0` 的 peer 范围。相对 HEAD，[pnpm-lock.yaml](../pnpm-lock.yaml#L60) 仅新增根 importer 的三行声明，复用原有版本和 peer 解析。上轮已将[跨标签测试的完成信号](../scripts/wrapped-report-access.test.ts#L390) 统一为 undefined。本轮不再改动依赖、锁文件、[ESLint 配置](../eslint.config.mjs)、[工作区安装规则](../pnpm-workspace.yaml) 或扫描范围。最终锁文件 SHA-256 为 `89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a`。

### F04 · 发布目录和响应缓存

[Wrangler](../wrangler.home.jsonc) 将 ASSETS 绑定到 `dist/home`。旧脚本按白名单复制静态文件，未携带 Nitro 在 `scripts/home/.output/public` 生成的 197 字节 `_headers`。用旧版整理脚本构建后确认文件缺失，实际请求 JS 和 CSS 均返回 200、`public, max-age=0, must-revalidate`。

[prepare.mjs](../scripts/home/prepare.mjs#L59) 继续在最终目录生成互不重叠的精确路径规则。只接受当前构建的 JS、CSS、字体、图片命名形式和 latest 指向的唯一 UUID 元数据。校验 latest 与 meta 的 ID 一致，拒绝从手写 public 目录占用 `_nuxt` 命名空间。避免通配规则将长期缓存同时施加给 latest。静态资产与 Worker 生成的动态响应分开验证，规则语义参见 [Cloudflare 静态资源响应头说明](https://developers.cloudflare.com/workers/static-assets/headers/)。

## 3. 本轮修改与复跑

| 文件 | 本轮变更 |
| --- | --- |
| [package.json](../package.json#L40) | 增加 `check:release:home`，串联标准 lint、两套构建、指定配置 dry-run 和本地 HTTP 检查。没有调用正式部署脚本 |
| [scripts/home/prepare.mjs](../scripts/home/prepare.mjs#L37) | 收紧公开文件和版本化资源清单，核对原始静态文件、构建元数据、产物文字标记、缓存规则、实际发布文件和字节。新增只读 `--check` |
| [scripts/home/check-cache.mjs](../scripts/home/check-cache.mjs) | 从发布目录独立枚举全部资源并请求，核对规则覆盖与响应字节，补充 HTML、任务和私有 API 检查 |
| [scripts/home/check-release.mjs](../scripts/home/check-release.mjs) | 启动本地 Wrangler，使用临时合成配置、隔离状态和项目内 CLI，执行既有 Skill HTTP 检查与缓存测试，结束后关闭进程并清理临时配置 |
| 本报告 | 记录对照、复验和未验证项 |

在独立候选目录使用以下命令复跑。需要本机回环端口 8796、9896 可用。发布检查在任一步失败时退出，不会发布。运行正式部署命令仍属于独立操作。

```sh
pnpm install --frozen-lockfile
pnpm run check:release:home
```

首次候选逐条执行以下命令，最终冻结安装副本又通过上面的一键命令完整执行一遍。

```sh
pnpm run lint
pnpm run build
pnpm run build:home
pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc
node scripts/home/check-release.mjs
```

只检查已有产物可执行 `node scripts/home/prepare.mjs --check`，需保留同一份构建的 Nitro 输出。该命令不会重写被检查目录。

## 4. 最终发布目录与实际响应

干净构建的 `dist/home` 有 71 个公开文件和一个 3,400 字节的 `_headers`。核对 Nuxt 客户端 manifest，30 JS、11 CSS、1 TTF、1 WebP 共 43 个文件全部与客户端构建逐字节一致。另有一个构建 ID 元数据文件、latest 和 26 个稳定地址。两次干净构建的 43 个客户端文件与 26 个稳定文件逐字节相同。构建 ID、时间、meta 文件名和 `_headers` 中对应路径随构建变化，整个目录不保证字节级相同。

| 实际请求 | 结果 | Cache-Control |
| --- | --- | --- |
| 43 个客户端资源及 1 个 UUID 元数据 | 全部 200，字节匹配 | `public, max-age=31536000, immutable` |
| `/_nuxt/builds/latest.json` | 200，指向有效 meta | `no-cache` |
| `/skill.md`、公开规范、V1 Schema 等 26 个稳定地址 | 全部 200，字节匹配 | `public, max-age=0, must-revalidate` |
| 首页、Privacy、Terms、公开示例、带合成 task 参数的个人报告页 | 全部 200 HTML | `private, no-store` |
| 概览、私有版本、任务状态、创建、统计和寄语换签、两种提交端点 | 8 个匿名请求全部 401，data 为 null | `private, no-store` |

首次独立页面探测把裸 `/report/2026` 当公开示例，实际返回 404。按现有页面路由改为读取 `featuredReportUrl` 和带合成任务参数的个人路径，两者均验收通过。未改变产品路由或认证逻辑。

另用合成身份、内存 SQLite/D1 适配和实际 Owner、上传及消费处理函数检查成功响应。创建为 201，换签和状态读取为 200，提交为 202，消费后 ready 及私有版本读取为 200。全部带 `private, no-store`。测试只核对凭证是否存在及轮换，不记录凭证值。此组为处理函数验证，真实 HTTP 请求覆盖的是上一表的页面和匿名路径。

发布清单不含环境文件、私有开发目录、源映射、测试夹具、独立 Collector 或开发页面。检查公开内容未命中私钥、Clerk 密钥、提交凭证及测试标记。保留官方统计规范中的公开合成向量。HTTP 检查确认 `/dev/design-system`、`/collector/wrapped.mjs` 等排除路径返回 404。独立副本分别移除或篡改 `_headers`、加入 `.env`、加入测试文件、篡改 Skill、篡改 Schema、移除必要图片、混入额外 JS，八种情况全部被 `--check` 拒绝，恢复后重新通过。

### 采集和上传一致性

[Skill 构建检查](../scripts/build-collector.mjs) 校验三种报告 Prompt 和寄语 Prompt。[最终目录检查](../scripts/home/prepare.mjs#L120) 在发布包中复核三种模式、资源版本与摘要。[HTTP 验证](../scripts/check-skill-http.mjs) 比对实际返回字节和唯一嵌入的 Collector。Collect Only 与 Full Workflow 使用同一 Skill，Upload Only 核对本地保留的 Skill 摘要，未放宽不匹配时的停止条件。

| 资源 | SHA-256 |
| --- | --- |
| Skill 2.2.0 | `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| Collector 1.2.0 | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| 公开统计规范 | `4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447` |
| V1 Schema | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |

## 5. 回归与打包结果

| 命令或检查 | 最终结果 |
| --- | --- |
| `pnpm run lint` | PASS，项目内 `node_modules/.bin/eslint` 为 10.7.0 |
| `pnpm run build` | PASS，SSR、Nitro、构建前后 Skill 校验均完成 |
| `pnpm run build:home` | PASS，cloudflare-module，最终发布清单与规则检查通过 |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | PASS，最终 2740.12 KiB，gzip 607.44 KiB。识别 ASSETS、D1、Queue 和限流绑定，显示 `--dry-run: exiting now.` |
| `pnpm run test:unit` | PASS，393/393，36 个套件，零跳过 |
| `pnpm run test:collector`、`pnpm run test:wrapped` | PASS，61/61、172/172，已包含在全量计数中 |
| `pnpm run typecheck`、`pnpm run typecheck:collector` | PASS |
| Worker 与 Home 服务端 `tsc --noEmit` | PASS，使用当前配置生成声明，命令见下方 |
| `pnpm run registry:check` | PASS，9 个组件 |
| `node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs` | PASS，四组规范向量通过 |
| `pnpm run db:check`、`pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts` | PASS，仅检查根和 Home 元数据 |
| `git diff --check` | PASS，在原 Git 工作树执行 |

在 Home 构建后执行类型检查。首次沙箱禁止监听 127.0.0.1，Wrangler 生成声明失败，两个依赖该声明的检查随之失败。允许临时回环监听后，重新生成并运行全部通过。未使用旧声明或跳过检查。

```sh
mkdir -p .wrangler/types
pnpm exec wrangler types --config wrangler.home.jsonc --env-interface WrappedEnv .wrangler/types/wrapped.d.ts
pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit
pnpm exec tsc -p scripts/home/tsconfig.server.json --noEmit
```

## 6. 边界与未验证事项

- 本地回归覆盖四产品隔离、三种 Skill 工作流、确认与摘要、任务凭证、报告版本和删除、独立寄语等。Clerk 控件进入构建，匿名请求被拒绝。未登录真实账号，未验证第三方 OAuth、真实用户报告或线上 Queue。
- 根构建有插件耗时提示，两套构建仍有 ES2019 目标下的 BigInt 兼容性警告。未更改构建目标或禁用规则。未做旧浏览器、真实设备动画和页面视觉验收。
- 验收使用已有的离线包镜像，仅验证冻结安装与当前平台的可重复构建。没有测试外部注册表可用性或跨平台重建。Nuxt 更改产物命名、引入新资源类型或接近当前规则预算时需重新核对清单。
- 生产未部署。实际边缘响应头、跨版本更新、旧页面与新 Skill 切换、真实会话的缓存隔离仍需单独验证。本结论不覆盖其他 Final Review 问题。
