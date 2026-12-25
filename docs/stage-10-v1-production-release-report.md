# Stage 10 — CodeToken Wrapped V1 生产发布报告

2026-12-25 · 全文时间均为 UTC · **DEPLOYED — VERIFICATION REQUIRED**

[正式网站](https://wrapped.codetoken.cloud/)已上线。D1 已迁移至 0010 并返回 `DATABASE_READY`。新 Worker 独占 100% 流量。真实登录会话、合成报告上传到 Ready、分享与撤销、互动计数、官方 Demo、动态预览和管理员读取均已验证。

**待验收项为 GA4 生产上报。** 正式 ID 已配置，隐私门禁生效。当前版本没有独立统计授权入口，无法验证生产 `page_view`、核心事件及后台接收。保留上线版本，未回滚。双真实账号隔离按原安排由用户后续手验。

## 1. V1 发布范围

| 阶段 | 随包交付 |
| --- | --- |
| 01–06 | 首页、Collector、公开 Skill、报告阅读、基础服务。保留 Codex、Claude Code、Grok Build、Antigravity 与 Collect Only、Full Workflow、Upload Only |
| 07 | Clerk、报告任务、上传、Queue 与 Consumer、单 Agent 报告、版本、寄语、删除和已确认的真实作者快照 |
| 08.1–08.3 | 稳定公开链接、分享与寄语独立授权、Views、Likes、分享交互、动态 Meta 与 OG PNG |
| 09.1 | 正式 GA4 配置及受独立授权控制的事件代码，发送状态见第 9 节 |
| 09.2 | 真实业务与传播统计、管理员界面、Demo 独立统计及定时聚合 |

保留既有等级、英文称号及评语、AI 年度寄语、长图下载和报告 DOM、样式、数据分离结构。沿用 Home 的 Nuxt SSR。未改 Collector、Skill、V1 协议、认证、支付或报告设计，未引入混合渲染。

## 2. 发布候选版本

仓库 [webszy/codetoken-wrapped](https://github.com/webszy/codetoken-wrapped) 的 main 基线为 [a3d19b4](https://github.com/webszy/codetoken-wrapped/commit/a3d19b4c9fd149e18d2ebeda9ec2997305b032ef)。交付依据是**500 项文件的冻结快照及实际发布包**。快照含未提交的 Stage 08–09 源码、SQL、快照、字体、依赖和本次两处发布调整。单独检出该提交无法复现本次上线内容。

- 仅使用 [wrangler.home.jsonc](../wrangler.home.jsonc) 和独立 Home 产物。快照内另一应用的 `wrangler.jsonc` 取自基线，不使用现场并行编辑的根配置。未包含本机环境文件、依赖目录、缓存、`.openidea/` 或本报告。
- 现场工作树后来出现新的 OG 字体、预览渲染及相关构建改动，未混入正式制品。未覆盖并行工作，未创建或推送 Git 提交。
- 受限本机目录 `.wrangler/recovery/stage10-20261225/` 由 Git 忽略。保存 `manifest.sha256`、`source.tar.gz`、`artifact.tar.gz`、`deployed.json` 与独立恢复记录。归档展开后 500/500 项摘要一致，制品中的 Worker、WASM、配置和静态资源均逐字节匹配。

| 对象 | SHA-256 |
| --- | --- |
| 源码清单 | `9ef551c1585ab15bb4e43e6859a3af7fd52aef0ec4e0805c607304f5f76c0a1d` |
| 源码归档 | `4bf95efedadf0385516c145394c1d62a5407e4a79e1617339295ef205a8258d0` |
| pnpm-lock.yaml | `d47488a60cc91f537b49e8028e8d28f72340826b13132e9371154d1ee9c39dd9` |
| 正式制品归档 | `8c1ab283df2adf174670f676d7f6a10c30fed4b045efabed841382a6a1d5861c` |

## 3. 继承的验收记录

| 依据 | 本次沿用的结论 |
| --- | --- |
| [Stage 07 最终审查](stage-07-final-release-readiness-review.md)、[RC.F](stage-07.RC.F-consolidated-release-candidate-fixes-report.md)、[RC.F.2](stage-07.RC.F.2-final-blocking-fixes-report.md) | 正式预检、就绪门禁、删除调度、跨版本请求及回退阻写已专项复验 |
| [07.V.2 生产部署](stage-07.V.2-production-migration-deployment-report.md)、[07.V.3 旧基线](stage-07.V.3-automated-production-e2e-report.md) | V.3 的 12 月 24 日阻塞早于 V.2 次日完成的 0006–0007 迁移。本次按实测登记与部署版本判断 |
| [07.V.3-L](stage-07.V.3-L-local-e2e-real-demo-report.md)、[07.V.4](stage-07.V.4-unified-report-letter-report.md) | 三种流程、真实本地采集、历史版本、补寄语、合并上传、删除、桌面和移动长图及作者确认值 |
| [08.1](stage-08.1-public-report-sharing-report.md)、[08.2](stage-08.2-views-likes-sharing-report.md)、[08.3](stage-08.3-dynamic-seo-og-image-report.md) | 权限切换和换版、互动去重、复制与恢复、匿名 SEO、OG 权限及图像验收均已本地通过 |
| [09.1](stage-09.1-ga4-analytics-integration-report.md)、[09.2](stage-09.2-business-analytics-distribution-report.md) | 前者在本地拦截虚拟 ID 的浏览及 27 项自定义事件，后者 T01–T23 覆盖统计口径、三种身份及聚合故障恢复。生产证据另列 |

未再次执行四种 Agent 全流程、全量 Collector 回归、历史端到端套件、压力测试或全库审计。

## 4. 必要发布检查

| 检查 | 结果 |
| --- | --- |
| 隔离安装 | Node 24.19.0、pnpm 11.24.0、Wrangler 4.114.0。按锁文件离线安装，依赖策略校验通过 |
| 工程门禁 | `pnpm run check:release:home` 的内置 `verify:home` 完成 Lint、注册表、Nuxt 与 Collector 类型、Drizzle 检查、根和 Home 构建。内置单测只执行一轮，466 通过，0 失败、0 跳过。Worker、Server 类型检查通过 |
| 制品 | Skill 2.3.0、Collector 1.2.0、采集规范及 V1 Schema 一致。Worker 打包与最终 `--no-bundle` dry run 均通过，gzip 约 1,719 KiB，包含 OG WASM |
| 本地 HTTP | 首次因旧脚本要求规范链接指向回环地址而失败。修正 [check-skill-http.mjs](../scripts/check-skill-http.mjs) 为明确检查正式 canonical 及信封。复用双构建，仅复验脚本 Lint、打包与 HTTP，退出 0。49 个版本化资源、latest.json、28 个稳定资源、6 个 HTML 与 10 个匿名 API 响应均通过 |

本次遵照用户最终指示在线覆盖更新。[默认维护流程](../README.md#wrapped-发布顺序)要求暂停消费、数据库阻写和空 Cron，与本次在线切换不兼容。在隔离副本保留正常调度并保存已验收包，迁移只允许已核准的三份 SQL，发布通过 [guardedDeployment](../scripts/home/release-gate.mjs) 的非维护模式复验。未声明虚假的停写状态，未改仓库的默认维护门禁，未直接执行根项目发布命令。

## 5. 生产数据库

生产目标 `codetoken-wrapped-db`，绑定 `WRAPPED_DB`。账户、Worker、绑定、数据库联合指纹和线上绑定均匹配。

| 时间 | 实测结果 |
| --- | --- |
| 迁移前 | `db:preflight:home --remote` 通过，`db:readiness:home --remote` 返回 `MIGRATION_REQUIRED`。实际目录与 0000–0007 一致。3 份报告记录、2 个已保存版本、4 封寄语，错误为 0 |
| 15:27:19.776 | [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) 取得并回读同一书签。两次稳定快照与恢复点后复核均无在途、租约、待删除、退役或外键错误。恢复记录为本机受限目录中的 `recovery.json`，目录 0700、文件 0600。文件摘要为 `5bbbf8d658d7e85fc59ca818fadda512da2aa19d7e2db5c35004af4e8fcfe0ac` |
| 15:27:21–15:27:43 | 隔离版 `pnpm run db:migrate:home` 保留目标、登记、历史、结构与 Wrangler 顺序执行检查。在线模式要求旧版本匹配、写保护关闭、无在途任务及三份 SQL 摘要匹配。返回 `applied=3`、`DATABASE_READY` |
| 迁移后 | 已登记 0000–0010。15 张应用表、29 个索引、68 个触发器。7 张原业务表关联字段摘要及计数一致，历史正文检查无异常，外键错误 0。原有寄语公开数 0。部署前再次返回 `DATABASE_READY` |

- [0008](../scripts/home/drizzle/0008_letter_visibility.sql) 增加默认私密的寄语授权字段及撤销触发器。
- [0009](../scripts/home/drizzle/0009_engagement.sql) 增加互动、访问和点赞表与去重、退役及写保护触发器。
- [0010](../scripts/home/drizzle/0010_business_analytics.sql) 增加传播统计、引流、匿名删除和覆盖起点。核实 `channel`、`recorded_at`、`share_changed_at` 及 0009–0010 合计 8 个新增索引。传播覆盖自 15:27:32 开始。

未重放或修改历史 SQL，未重建、清库、导出全量用户数据或执行恢复。在线恢复点之后可能存在新写入，恢复前须独立核对后续删除、退役及新提交，不能直接覆盖生产库。

## 6. Cloudflare Worker 部署

| 项目 | 生产值 |
| --- | --- |
| Worker 与域名 | `codetoken-wrapped` · [wrapped.codetoken.cloud](https://wrapped.codetoken.cloud/) |
| 初次盘点 | Version `65806705-e16a-4e08-8851-4a3d0d681b08`。线上已有 Skill 2.3.0、Walter Demo，尚无动态 OG Meta |
| 管理员配置生效后、上传前 | Deployment `07440721-3907-4156-b95d-714f224f2841` · Version `20b45882-a847-4e96-b2b4-ee546cc42464` |
| 新部署创建时间 | 2026-12-25 15:28:18.550773 UTC |
| Deployment ID | `533b70ad-305e-4fd1-b281-1b5b4f89cd08` |
| Worker Version ID | `8de2c012-cc26-41b2-ba2b-4b09cf687ab2` · 单版本 100% |
| Worker SHA-256 | `617116ca352f9b262b6b9b15303839a81d13b3001fa9e212f8a062bbb849ac40` |
| OG WASM SHA-256 | `22bf6e9f9a100d972da0411a69c5ba504367fc1fa87b3b64e3f35e53926d2d70` |
| 静态资源清单 SHA-256 | `91b3b6f315f2bf41146d7f2b33a1d3969616b0cf6f8333f7a8e66b5ae4755271` |
| 发布配置 SHA-256 | `6e057f04886b8049e73b3a3e055995b3300490d436a866fca6ad24444bc81451` |

上传前再次核对 Worker、WASM、资源及配置摘要，Wrangler `deploy --no-bundle` 退出 0。域名、ASSETS、D1、5 个限流绑定、Clerk、管理员及 GA4 绑定均已回读。workers.dev 与预览关闭。

准备维护时于 15:17:31 暂停 Cron。15:20 仍观察到一次执行，符合[调度变更传播](https://developers.cloudflare.com/workers/configuration/cron-triggers/)的特性。用户改为在线更新后，15:23:58 已恢复 `*/10 * * * *`，迁移与发布均保留该计划。WAF 草稿未启用，D1 未阻写。主队列 `codetoken-wrapped-submissions` 和 DLQ `codetoken-wrapped-dead` 始终开放，未清空或重放。两个消费者均指向正式 Worker，批量、等待时间、并发、重试、保留期和死信目标与原配置一致。

## 7. 生产 Smoke Tests

| 编号 | 结果 | 生产证据 |
| --- | --- | --- |
| P01 首页 | PASS | HTTP 200，浏览器正常渲染。官方入口指向 `/report/WalterAIBuilder` |
| P02 法律页 | PASS | Privacy 和 Terms 均 200，标题及内容匹配 |
| P03 Skill | PASS | `pnpm run check:skill:http --production --home` 退出 0。Skill 2.3.0、内嵌 Collector 1.2.0、规范、Schema 和网页 Prompt 摘要一致 |
| P04 Clerk | PASS | 真实 Chrome 现有会话打开 My 2026 Wrapped，可见四种 Agent 和管理入口。未注销或重新注册 |
| P05 私人权限 | PASS | 匿名概览 401。抽查一份现有私人报告及合成报告，匿名页面、正文、互动和 OG 均 404，无私人数据 |
| P06 官方 Demo | PASS | 独立匿名浏览器完成开封、翻页、查看详情、阅读寄语和下载 |
| P07 公开报告 | PASS | 合成报告开启后匿名 HTML 与 JSON 均 200，展示值匹配，未授权寄语不返回 |
| P08 分享权限 | PASS | 正式分享服务开启、停止成功。撤销后页面、正文、互动及原 OG URL 均 404 |
| P09 Views / Likes | PASS | 合成报告同一访客两次访问仅计 1，点赞后 1，取消后 0。D1 访问键、点赞关系及增减记录匹配。Demo 只读核对见第 8 节 |
| P10 SEO | PASS | 无需执行 JS，原始 HTML 的标题、描述、canonical、og:url、og:image 及 Twitter 大图与公开数据一致 |
| P11 OG | PASS | Demo 和合成报告均返回 1200 × 630 PNG。Demo 完整解码，合成报告核对 CRC 与解压行 |
| P12 GA4 | 待验证 | 生产 ID 正确，debug 关闭。未取得独立授权，未验证有效事件发送或入库 |
| P13 管理员 | PASS | 已登录管理员能打开统计页并刷新，真实汇总与 D1 匹配 |
| P14 非管理员 | 部分验证 | 生产匿名页面和 API 均 401、无数据。登录普通账号 403 沿用 09.2 本地 T19–20，未在生产另开第二个真实账号 |
| P15 运行状态 | PASS | 15:33:14 复核新版 100%、两队列均无积压、Cron 已于 15:30 成功执行。近 20 分钟聚合含切换前后共 54 次 fetch、1 次队列及 2 次 Cron，三类错误均 0。该视图有采集延迟 |

**唯一合成报告**于 15:29:09 创建。沿用项目运维验收做法，以随机独立合成身份调用冻结版 `createTask`、`changeSharing`、`deleteReport` 服务操作正式 D1。未使用普通用户身份，未增加测试路由。上传、匿名页面与公开 API 通过正式域名实际请求。一次 Codex 统计及私密寄语合并提交返回 202，15:29:16 观察到 Queue → Consumer → Ready，V1 摘要和当前版本一致，寄语保留私密。

15:29:24 停止分享验证完成，随后执行项目删除流程。首次清理核验脚本未识别换行开头的只读 SELECT，独立检查确认报告已删除，修正查询格式后于 15:30:19 确认全部活跃关联、互动、日分桶及引流记录均清理。保留正常删除产生的 1 条退役记录与 1 次匿名删除计数，未回减统计。终检仍为原有 3 份报告记录、2 个已保存版本、4 封寄语，待删除、在途及外键错误均为 0。

## 8. WalterAIBuilder 官方 Demo

[公开示例](https://wrapped.codetoken.cloud/report/WalterAIBuilder)使用 [已确认的单机 Codex 快照](stage-07.V.3-L-local-e2e-real-demo-report.md)。本次未重新采集、修改或替换作者数据。

| 验收项 | 实测 |
| --- | --- |
| 作者 | `@WalterAIBuilder`，正式头像 `/report/walter-ai-builder.jpg` 与发布文件字节一致 |
| 观测值 | 快照 3,989,243,582 Tokens，页面及 OG 显示 3.99B。83 个活跃日、最长连续 15 天、687 次会话、10 个模型、峰值 16:00 |
| 等级与评语 | Lv.3 · AI Geek。You said "one more prompt." A billion tokens ago. |
| 观测范围 | Asia/Shanghai · 2026-01-20 至 2026-12-25。界面标为 Partial coverage，缺失拆分项保持 Unknown |
| 预览 | 标题为 WalterAIBuilder's 2026 Codex Wrapped \| CodeToken。正式头像、信封及字体共 7 个资源与制品一致。OG 文件 396,746 字节，完整解码并目视检查 |
| 长图 | 浏览器实际下载 `CodeToken-Wrapped-2026.png`，完整解码为 1600 × 6424，10,260,551 字节 |
| 互动 | 匿名读完后显示 Views 1、Likes 0，与正式 API、D1 和管理面板一致。普通报告仍为 0 / 0。未给官方 Demo 人为点赞 |

页面完整保留作者说明。

> These stats reflect the remaining Codex history on just one of my computers after I deleted some conversations.

## 9. GA4 启用状态

按用户确认沿用公开 Measurement ID `G-TL5QEKV3ZP`。已核对 Worker 绑定和首页 HTML，`gaDebug=false`。生产首页和 Demo 阅读完成后均未观察到加载的 Google Analytics 标签。未强制设置授权值、注入事件、使用私有报告地址测试或添加第三方服务。

[客户端插件](../app/plugins/analytics.client.ts)要求 `wrapped-analytics-consent` 明确为真，当前候选没有提供该授权状态的用户入口。现有 GA4 会话未能按产品名或指定 ID 定位目标媒体资源。未取得真实 `page_view`、核心事件网络回执、DebugView 或实时接收证据。去重、脱敏及事件白名单仅继承 09.1 本地结果。后续需在具备有效授权及目标数据流访问权时核验增强型衡量设置和一次真实浏览及核心事件，避免重复采集。

## 10. 运营统计后台

[生产统计页](https://wrapped.codetoken.cloud/admin/stats)通过服务端管理员名单校验，现有管理员会话可读取并刷新。生产匿名请求页面及 `/api/admin/stats?range=today` 均为 401、`private, no-store`、`noindex`、`no-referrer`，响应不含统计内容。

- 15:30–15:33 读到 3 个已知报告用户、2 个有效报告用户、2 份有效报告、2 个已保存版本、0 公开、2 私有，分享率 0%。已知数含草稿，不能推断全部 Clerk 注册用户。
- 存量 2 份均为 Legacy All，四种单 Agent 的有效存量均为 0。报告传播与官方 Demo 分开。合成报告删除后普通 Views / Likes 为 0 / 0，Demo 为 1 / 0。
- 现存业务数据始于 12 月 23 日。传播和删除覆盖始于 12 月 25 日 15:27 UTC，首日不完整。此前不可用的每日值显示为破折号。聚合沿用原 Cron，未等待跨日归档或虚构历史数据。

## 11. 最终生产入口

| 页面 | 地址 |
| --- | --- |
| 官网 | [wrapped.codetoken.cloud](https://wrapped.codetoken.cloud/) |
| 官方 Demo | [WalterAIBuilder](https://wrapped.codetoken.cloud/report/WalterAIBuilder) |
| 用户公开报告 | `https://wrapped.codetoken.cloud/report/{shareId}`，仅开启分享时可用。验收链接已撤销 |
| Skill | [skill.md](https://wrapped.codetoken.cloud/skill.md) |
| 隐私政策 | [Privacy Policy](https://wrapped.codetoken.cloud/privacy) |
| 服务条款 | [Terms of Service](https://wrapped.codetoken.cloud/terms) |

## 12. 验收边界与最终结论

- **仍需验证** GA4 独立授权后的生产事件发送与后台接收。当前无真实生产上报通过结论。
- **非阻塞** 双真实账号隔离与普通登录用户访问管理后台的生产 403 由用户后续手验。合成报告走服务端操作入口，未声称完整覆盖真实账号的分享按钮写入。未重复四种 Agent 生产全流程。
- **恢复边界** 未回滚或恢复数据库。回退前须核对 0010 结构兼容性、合并消息及分享撤权语义。恢复点之后已出现合成删除和 Demo 访问，不能直接覆盖生产数据。

**DEPLOYED — VERIFICATION REQUIRED**。新版与官方 Demo 已可公开访问，关键报告链路和运营后台通过。V1 功能开发到此停止。
