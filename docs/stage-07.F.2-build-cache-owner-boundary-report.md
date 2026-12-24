# Stage 07.F.2 — 构建、静态缓存与 Owner API 请求边界

2026-12-24，接续 [07.F.1](./stage-07.F.1-data-safety-deletion-reliability-report.md)。本阶段处理 F04、F06、F08、F09。全部结论限本地候选。没有执行生产迁移、部署、故障注入或报告操作。

## 修复和复验

| 项目 | 复现 | 实现 | 本地结果 |
|---|---|---|---|
| F08 | 根 pnpm build 在 Nitro 解析 shared/wrapped/schema.ts 时失败。查看 SSR 产物发现从 Nuxt 缓存目录向上跳转的相对导入 | [nuxt.config.ts](../nuxt.config.ts#L27) 配置 Rolldown 保留绝对外部路径至 Nitro 打包，保留完整构建及协议校验 | RESOLVED，现有工作区和干净副本均完成根构建及专用构建 |
| F09 | pnpm lint 找不到 eslint，直接使用锁中已有版本诊断还有一处 no-invalid-void-type | [package.json](../package.json) 和 [锁文件](../pnpm-lock.yaml) 显式声明 10.7.0。[跨标签删除测试](../scripts/wrapped-report-access.test.ts#L390) 将完成信号类型与 resolve 参数统一为 undefined。没有禁用规则或排除源码 | RESOLVED，两个环境原命令通过 |
| F04 | Nitro 生成 _headers，筛选发布资源时遗漏。直接套用宽泛的通配规则还会匹配 latest.json | [prepare.mjs](../scripts/home/prepare.mjs#L79) 从通过白名单的构建产物生成互不重叠的精确路径规则，遇到无法识别的产物拒绝构建 | RESOLVED，最终工作区 45 条带版本标识的文件均为 200、public, max-age=31536000, immutable。latest.json 返回 no-cache。Skill、V1 Schema、robots.txt 未获得 immutable，逐文件字节一致 |
| F06 | Owner 在限流之前读完整个请求，Nitro cloudflare-module 适配器在调用 H3 前也执行 arrayBuffer | [Worker](../scripts/home/worker.ts#L17) 先分流独立的两类提交，余下写请求使用 [请求适配](../scripts/home/owner-request.ts) 保留原始流，向 Nitro 提供空正文。原始请求通过非枚举 Symbol 绑定到本次 Request。[Owner 路由](../scripts/home/server/services/endpoint.ts#L42) 经 Clerk 会话、同源、类型、用户写额度和绑定检查，再验证声明长度、调用已有流式 readJson。最多累计 1,024 字节，超限停读，严格解码 UTF-8 | RESOLVED，服务测试和直连本地 workerd 通过。Wrangler 本地开发代理限制见下文 |

## 证据和边界

- 使用 pnpm 11.24.0 在临时干净目录离线 frozen-lockfile 安装 947 个包。根构建、标准 lint、专用构建全部成功。工作区中途产生 92 个与 TS/Vue 同名的未跟踪 JS，造成重复导入及 lint 噪声。已移至临时目录保留，移出期间的一次专用构建引用了已移走的 JS，随后从头重跑通过。未修改用户同期的首页、登录及法律页工作。干净副本当时含 70 个白名单文件，最终工作区含 72 个，均另写 _headers。最终 Wrangler dry-run 约 599.20 KiB gzip，未发布。两类构建仍提示 ES2019 目标下 BigInt 兼容性，未验证旧浏览器。
- 本地运行 `pnpm exec wrangler dev --config wrangler.home.jsonc --local --ip 127.0.0.1 --port 8796` 后执行 [node scripts/home/check-cache.mjs](../scripts/home/check-cache.mjs)。先验证干净副本 43 个哈希文件，随后另验最新工作区 45 个。未验证生产边缘缓存。
- [请求回归](../scripts/wrapped-owner-boundary.test.ts) 覆盖 POST、DELETE、401、403、429 拒绝时读取次数为零，声明长度超限或非法、缺失或低报、跨块多字节溢出、非法编码与 JSON、原型字段和 1,024 字节合法边界。超限流在第二块停止，未读取第三块。标准上传和寄语读写限制未改。
- 在临时隔离构建用合成会话替代认证，保留 Worker、Nitro、Owner、D1 实际处理链。Wrangler 4.114.0 dev 代理在分块请求返回 413 后出现 ProxyController / Network connection lost，接续请求收到 500。临时对照移除 reader.cancel 也复现，正式代码保留取消。将原逻辑构建成 Worker 直接在 Miniflare/workerd 和内存 D1 运行，连续九次响应为 POST 413、201、200，DELETE 413、200，旧请求 POST 409，主动重建 201，旧请求 409，DELETE 200。均为 private, no-store。代理断连根因尚未定位，真实 Clerk 和线上网络路径需 07.V 再验。
- 最终 pnpm test:unit 389/389，test:wrapped 169/169。F.1 的 Collector 60/60，专项复核 42/42。registry:check 最终 9 个组件。为 [Worker 类型检查](../scripts/home/tsconfig.worker.json) 增加两个服务，并用 [专用服务端配置](../scripts/home/tsconfig.server.json) 合并 Nuxt 和 Wrangler 生成类型。干净副本运行 `pnpm exec wrangler types --config wrangler.home.jsonc --env-interface WrappedEnv .wrangler/types/wrapped.d.ts` 后，两项 tsc --noEmit 通过。最终 V1 SHA-256 仍为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030`。

仍需生产停写验证、迁移前只读预检和真实账号验证。F03、F07、F10、F16 和年度评级未处理。没有进入 Stage 08。
