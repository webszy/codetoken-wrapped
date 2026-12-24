# Stage 07.L.1 — Privacy Policy & Terms of Service

## A. Implementation Summary

本阶段交付 `/privacy` 和 `/terms` 两个独立的英文协议页。页面内容发布日期固定为 2026 年 12 月 24 日，运营者为 SUN ZHENYU，联系邮箱为 `cycceme@gmail.com`，官方域名为 `wrapped.codetoken.cloud`。两页共用深色长文版式、品牌顶栏和页脚。桌面目录随正文滚动高亮，移动目录可用触摸和键盘展开。Hash 导航尊重减少动态效果的偏好。

首页法务链接位于原主视觉区域下方。现有 Copy Prompt 弹窗及 Data privacy 说明内的链接在新标签打开，保留审阅上下文。Wrapped 生产 Nuxt 路由白名单纳入两个页面，正文由 SSR 输出。公开版本各自拥有 canonical、Open Graph 和 Twitter Card。在公开主站和仓库均未找到独立 OG 封面或现有 Sitemap，故用现有品牌标志制作 1200 × 630 的共享预览图，并通过现有静态资源发布清单提供 Sitemap 和 robots 入口。

本报告以 `main` 上的 `5eada86` 及验收时工作区的 Stage 07.R 并行代码为证据。对有并行实现且尚未核实生产可用的功能，公开文案只承诺已能使用的流程。本阶段的改动集中在协议、链接、元数据和资源发布清单。

## B. Changed Files

| 改动 | 文件 | 用途 |
| --- | --- | --- |
| 新增 | [LegalDocument.vue](../app/components/marketing/LegalDocument.vue) | 两页共用结构、标题和 SEO、目录、正文渲染和响应式样式 |
| 新增 | [privacy.ts](../app/content/legal/privacy.ts) | 18 个正式章节及隐私承诺 |
| 新增 | [terms.ts](../app/content/legal/terms.ts) | 19 个正式章节 |
| 新增 | [shared.ts](../app/content/legal/shared.ts) | 联系方式、正文类型、共用分享规则 |
| 修改 | [privacy.vue](../app/pages/privacy.vue)、[terms.vue](../app/pages/terms.vue) | 将两个占位路由接至正式协议 |
| 修改 | [index.vue](../app/pages/index.vue)、[PromptBar.vue](../app/components/PromptBar.vue) | 首页页脚和已有隐私说明中的协议入口 |
| 修改 | [Wrapped Nuxt 配置](../scripts/home/nuxt.config.ts)、[静态资源准备脚本](../scripts/home/prepare.mjs) | 将两页和 SEO 资源纳入发布输出 |
| 新增 | [sitemap.xml](../public/sitemap.xml)、[robots.txt](../public/robots.txt)、[wrapped-og.png](../public/wrapped-og.png) | 搜索入口、爬虫发现和品牌分享图 |
| 修改及新增 | [组件注册表](../registry/components.json)、[组件文档](design-system/marketing-legal-document.md) | 登记长文组件及复用规则 |
| 新增 | [本实施报告](stage-07.L.1-legal-pages-report.md) | 页面预览、实现差异与验证证据 |

## C. Page Preview

| 页面 | Desktop 1440 × 900 | Mobile 390 × 844 |
| --- | --- | --- |
| Privacy Policy | [桌面截图](/Users/apple/.codex/visualizations/2026/12/24/01a2a747-44a6-74f0-b9d0-656c94515cb9/privacy-desktop.png) | [移动截图](/Users/apple/.codex/visualizations/2026/12/24/01a2a747-44a6-74f0-b9d0-656c94515cb9/privacy-mobile.png) |
| Terms of Service | [桌面截图](/Users/apple/.codex/visualizations/2026/12/24/01a2a747-44a6-74f0-b9d0-656c94515cb9/terms-desktop.png) | [移动截图](/Users/apple/.codex/visualizations/2026/12/24/01a2a747-44a6-74f0-b9d0-656c94515cb9/terms-mobile.png) |

另附[桌面阅读及目录高亮](/Users/apple/.codex/visualizations/2026/12/24/01a2a747-44a6-74f0-b9d0-656c94515cb9/privacy-desktop-reading.png)和[移动目录展开](/Users/apple/.codex/visualizations/2026/12/24/01a2a747-44a6-74f0-b9d0-656c94515cb9/privacy-mobile-toc.png)。

## D. Privacy Policy Coverage

| 章节 | 状态 |
| --- | --- |
| Our Privacy Promise | 完成，区分本地采集、提交、私有保存和用途限制 |
| 01. Who We Are | 完成 |
| 02. Information We Collect | 完成，按账号、V1 统计、寄语及技术信息分组 |
| 03. Local Data Processing | 完成，链接公开 Skill 和内嵌 Collector |
| 04. Information We Do Not Collect | 完成，区分统计字段和用户自行批准的寄语 |
| 05. Personalized AI Letters | 完成，说明可用上下文、编辑、单封确认及第三方处理 |
| 06. How We Use Your Information | 完成，依适用法律说明处理目的和依据 |
| 07. Aggregated and Anonymous Statistics | 完成，未来用途单独通知及授权 |
| 08. Public Sharing and Report Visibility | 完成，区分当前私有逻辑与未来分享规则 |
| 09. Cookies and Analytics | 完成，披露现有 GA4 和路径字段 |
| 10. Third-Party Services | 完成，链接官方政策 |
| 11. Data Retention | 完成，区分报告、凭证、日志及备份 |
| 12. Data Deletion | 完成，提供邮箱申请及验证说明 |
| 13. Data Security | 完成，描述可核实的访问控制和数据校验 |
| 14. International Data Transfers | 完成，未指定未经证实的处理位置 |
| 15. Your Privacy Rights | 完成，适用法律下的权利和行使方式 |
| 16. Children’s Privacy | 完成，提供监护人联系路径 |
| 17. Changes to This Policy | 完成 |
| 18. Contact Us | 完成 |

## E. Terms of Service Coverage

| 章节 | 状态 |
| --- | --- |
| 01. Introduction | 完成 |
| 02. Description of the Service | 完成，说明报告、寄语、图像下载及公开演示 |
| 03. Eligibility | 完成 |
| 04. Accounts and Authentication | 完成 |
| 05. Local AI Agents and Data Collection | 完成，包含组织数据权限和提交凭证范围 |
| 06. Accuracy of Reports | 完成，包含指定的账单及审计用途声明 |
| 07. AI-Generated Content | 完成 |
| 08. User Content and Ownership | 完成，许可限于提供报告服务 |
| 09. Public Sharing | 完成，与隐私政策共用核心文案 |
| 10. Acceptable Use | 完成，保留检查公开 Skill 和核对统计的权利 |
| 11. Intellectual Property | 完成 |
| 12. Third-Party Services and Non-Affiliation | 完成 |
| 13. Service Availability and Changes | 完成 |
| 14. Suspension and Termination | 完成 |
| 15. Disclaimers | 完成 |
| 16. Limitation of Liability | 完成，保留法定权利 |
| 17. Governing Law and Disputes | 完成，使用中性适用法律表述 |
| 18. Changes to These Terms | 完成 |
| 19. Contact Us | 完成 |

## F. Privacy Implementation Gap Analysis

| 隐私承诺 | 当前实现 | 实现证据 | 是否一致 | 后续建议 |
| --- | --- | --- | --- | --- |
| 本地统计 | 官方 Collector 读取本地记录并输出聚合 JSON。业务上传由外层 Prompt 在审阅后单独执行 | [Collector](../scripts/collector/report.ts)、[统计 Prompt](../app/constants/prompt.ts)、[V1 Schema](../shared/wrapped/schema.ts) | `IMPLEMENTED` | 维持各 Agent 和本地来源的脱敏回归 |
| 上传前确认 | 支持摘要和查看完整文件。拒绝、沉默和摘要变化走停止路径。统计接收端验证任务凭证和正文，无法独立证明第三方 Agent 获得了真实的人工同意 | [统计 Prompt](../app/constants/prompt.ts)、[上传处理](../scripts/home/upload.ts)、[两种采集模式测试](../scripts/wrapped-dual-mode.test.ts) | `IMPLEMENTED` | 使用获授权的真实 Agent 复验交互；公开页把确认描述为官方流程 |
| 寄语修改 | 由用户在 Agent 端编辑两句，修改后重新审阅和确认，保留用户原话。站点没有已保存寄语的正文编辑器 | [寄语 Prompt](../app/constants/letter-prompt.ts)、[寄语测试](../scripts/wrapped-letter-prompt.test.ts) | `IMPLEMENTED` | 维持修改后旧批准失效的回归 |
| 寄语独立上传授权 | 每封寄语有独立凭证及任务，上传只接受四个字段，并要求确认头。确认头是客户端声明 | [签发与作用域](../scripts/home/letters/scope.ts)、[寄语上传](../scripts/home/letters/upload.ts)、[寄语测试](../scripts/wrapped-letters.test.ts) | `IMPLEMENTED` | 持续验证统计、寄语及报告版本的绑定 |
| 默认私密 | `reports.is_public` 默认为 false。本人报告正文、历史及寄语读取均绑定 Clerk owner，返回 private/no-store | [D1 Schema](../scripts/home/server/database/schema.ts)、[鉴权端点](../scripts/home/server/services/endpoint.ts)、[正文查询](../scripts/home/server/services/report-body.ts) | `IMPLEMENTED` | 在发布环境复验两账号的隔离 |
| 寄语独立公开授权 | 寄语与统计分开提交。当前生产配置没有个人公开 `/r/:id` 或单封寄语公开授权入口 | [路由白名单](../scripts/home/nuxt.config.ts)、[寄语数据模型](../scripts/home/server/database/schema.ts) | `NOT IMPLEMENTED` | 上线分享时按报告、版本与单封寄语记录独立授权 |
| 同 Agent 报告覆盖 | 并行工作区按 owner、year、agent 建单独报告并保存稳定 share ID，消费者仅切换 current version；当前生产多 Agent 切换状态未确认 | [唯一约束与 share ID](../scripts/home/server/database/schema.ts)、[Consumer](../scripts/home/consumer.ts)、[单 Agent 迁移测试](../scripts/wrapped-single-agent-migration.test.ts) | `PARTIAL` | 联合发布后验证多 Agent、同 Agent 重建及链接行为 |
| 历史版本管理 | 新版保留旧版数据及其寄语，按本人和 report ID 分页读取历史，归档版本只读 | [报告概览及历史](../scripts/home/server/services/report-access.ts)、[寄语版本绑定](../scripts/home/letters/scope.ts)、[版本访问测试](../scripts/wrapped-report-access.test.ts) | `IMPLEMENTED` | 验证生产迁移后 legacy 归档和新版切换 |
| 停止分享 | 有受开关控制的 UI 和预设 API 契约，生产 Wrapped 路由未实现相应个人分享 API。删除报告时清公开位属于删除路径 | [分享客户端](../app/composables/useReportLink.ts)、[Wrapped 路由配置](../scripts/home/nuxt.config.ts)、[并行删除实现](../scripts/home/report-deletion.ts) | `NOT IMPLEMENTED` | 分享启用后验证停止访问、保留私有报告及重用链接 |
| 删除报告 | 本期公开邮箱申请。并行工作区已有 owner DELETE、前端删除入口和 0005 清理逻辑，生产发布、备份及队列中的最终清除未在本期验证 | [删除实现](../scripts/home/report-deletion.ts)、[鉴权端点](../scripts/home/server/services/endpoint.ts)、[迁移 0005](../scripts/home/drizzle/0005_report_deletion.sql) | `PARTIAL` | 核对生产部署、存量版本、在途队列和邮箱申请执行流程 |
| 注销账号 | 可通过邮件提出申请。无已验证的账号与 Clerk、报告及寄语联动注销流程 | [认证接入](../scripts/home/server/auth.ts)、[现有业务接口](../scripts/home/server/services/endpoint.ts)、[根目录说明](../README.md) | `NOT IMPLEMENTED` | 明确 Clerk 账户删除与所有报告数据的执行流程和身份核验 |
| GA4 数据限制 | 既有全站插件已启用，显式上报 pageview 的 path、title、referrer，剔除 query/hash，关闭 Google signals 和广告个性化，但路径仍可能带标识。未核查 GA 控制台增强衡量及数据接收配置 | [现有分析插件](../app/plugins/analytics.client.ts) | `PARTIAL` | 发布前核对控制台及网络事件，对报告路径和来源使用无标识路由模板 |
| Cookie Consent | 已有 GA4 加载逻辑没有 Cookie 同意门槛或站内 Cookie Settings | [分析插件配置与载入](../app/plugins/analytics.client.ts) | `NOT IMPLEMENTED` | 由运营者核定适用地区、同意要求及相应配置后另案实施 |
| 跨产品数据隔离 | Wrapped 发布配置使用独立 `WRAPPED_DB`。本次已审 API 按账户取报告，组织级 Cloudflare 权限与其他产品的实际访问未逐项盘点 | [Wrapped Worker 配置](../wrangler.home.jsonc)、[发布构建边界](../scripts/home/nuxt.config.ts)、[本人正文查询](../scripts/home/server/services/report-body.ts) | `PARTIAL` | 确认组织级权限、数据导出和其他产品绑定符合用途承诺 |
| 临时凭证及日志保留 | 统计与寄语凭证均为 30 分钟，失效后不再接受新提交。任务元数据可留存，未验证过期摘要、基础设施日志、备份和 DLQ 的整体清除周期 | [凭证签发](../scripts/home/credential.ts)、[寄语作用域](../scripts/home/letters/scope.ts)、[请求及消费者](../scripts/home/consumer.ts) | `PARTIAL` | 记录凭证摘要、日志、DLQ 和备份的保留期限与删除流程 |

## G. Legal Review Items

- 运营者确认适用法律及司法管辖、消费者不可排除权利及所需的经营者披露。本版本采用中性表述。
- 核定主要用户覆盖地区、各处理目的对应的法律依据及必要的通知与同意机制。欧盟规则对合同必要性、合法利益、法定义务和同意有独立要求。参考 [欧洲委员会处理依据说明](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data_en)及 [GDPR 正文](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)。
- 核定 Cloudflare、Clerk、Google 的角色、适用协议、子处理方、处理地区与跨境保障。确认常规运行记录、安全记录、备份、D1 与 Queue/DLQ 的保存和清理周期，以及第三方账号删除和备份限制。
- 确认邮件申请的身份验证、响应期限和操作责任人。单报告、完整账号及相关数据删除应有可核验流程。核对经营者对不出售、无模型训练及跨产品隔离的承诺和内部访问权限。
- 核查 GA4 的同意适用范围、数据保留、增强衡量及路径标识。在启用个人公开分享前确认分享授权和撤回行为。参考 [Google Analytics 个人信息限制](https://support.google.com/analytics/answer/6366371?hl=en)。
- 核定儿童及未成年人要求。当前页面未设统一年龄线，保留监护人联系及适用法律规定。

## H. Test Results

| 命令或检查 | 实际结果 |
| --- | --- |
| `npm run registry:check` | 8 个组件通过 |
| `npm run typecheck` | 工作区和固定快照运行通过，退出码 0 |
| `npm run lint` | 脚本退出码 127，当前安装未将 `eslint` 暴露给该脚本 |
| `node node_modules/.pnpm/eslint@10.7.0_jiti@2.7.0_supports-color@10.2.2/node_modules/eslint/bin/eslint.js .` | 使用仓库配置直接执行，0 个错误。并行修改的 `PromptBar.vue` 两处按钮格式警告位于本阶段链接以外 |
| `npm run test:unit` | 最终工作区 381 项，381 通过，0 失败，0 跳过。固定浏览器快照 375 项，375 通过，0 失败，0 跳过 |
| `npm run build` | 固定快照重新构建通过。实施前原工作目录一次构建在 Nitro 解析 `shared/wrapped/time.ts` 时失败 |
| `npm run build:home` | 工作区及固定快照构建通过，包括静态发布目录和资产校验 |
| Playwright Chrome | 两页各测 5 个视口，10 组通过。首页 5 组原有主视觉、Prompt Bar、Agent 选择器、代码雨及项目推广入口尺寸对比通过 |
| `wrangler dev --config wrangler.home.jsonc --local` 与本机 HTTP 断言 | 使用合成 Clerk 配置和临时状态目录。访客访问两个协议均为 200，SSR 中含完整 18/19 章节。Canonical、OG、Twitter、robots、Sitemap 和图像 MIME 校验通过 |
| `npm run check:skill:http -- http://127.0.0.1:4319 --home` | `/skill.md` 和 `/collector/spec.md` 的资源回读成功。脚本在首页 SSR 找不到 spec 摘要时失败。开工前工作树已改为无预选 Agent，首屏 HTML 在选择前只输出提示占位文案；脚本仍要求首屏出现完整 Prompt 摘要。该失败之后的脚本检查未运行 |
| HTTPS 第三方链接检查 | Clerk、Cloudflare、Google、OpenAI、Anthropic、Antigravity、Grok、GitHub 共 8 个官方隐私政策 URL 最终响应 200 |
| `git diff --check` | 通过。依赖声明和锁文件无本阶段修改 |

Chrome 测试覆盖 1440 × 900、1280 × 800、768 × 1024、390 × 844 和 375 × 812。验证了直接访问、刷新后的锚点位置、滚动高亮、桌面 Sticky、移动目录展开和收起、前进后退、键盘跳转、减少动画偏好、首页和两页之间的导航、既有隐私提示链接以及 `mailto:` 地址。页面无横向溢出，正文没有 Canvas。最终客户端检查无运行时异常或 Hydration 警告，协议页没有发出业务 `/api/` 请求。第三方网络在本地浏览器测试中拦截，官方链接使用独立 HTTPS 检查。邮箱仅验证链接目标，未发送邮件。

工作区并行迁移变动期间曾出现 `latest_task_id` 不匹配及报告流程断言失败。随后用固定快照和当前工作区重跑单测均全绿。生产 Clerk 的真实已登录会话访问新路由为 `NOT VERIFIED`。本地开发模式跳过 Clerk，发布预览使用无真实账号数据的合成配置。已核对协议页无登录要求与报告数据读取，生产账户实测留到可用的预发布或正式环境。

## I. Final Verdict

| 验收项 | 结论 |
| --- | --- |
| 页面开发 | 通过。两页及入口已接入 Wrapped 发布配置，完整英文正文经本机发布预览确认 |
| UI | 通过。五种视口、目录、历史导航、键盘路径和首页现有控件的布局对比均通过 |
| SEO | 本地发布产物通过。待发布后复核公网路由、站点地图和分享平台抓取 |
| 隐私承诺与实现 | 已按审查结果措辞。现有 GA4 如实披露，个人公开分享作为未来功能表述，删除请求落到邮箱。生产 GA4 设置、实际删除和跨产品权限见差异表 |
| 上线前事项 | 待运营者确认 G 节法律事项、隐私请求执行与 GA4 路径和同意策略，验证真实 Clerk 已登录访问，并跟进既有 Skill HTTP 检查的首屏假设 |

交付停在 Stage 07.L.1，改动保留于本地工作区。
