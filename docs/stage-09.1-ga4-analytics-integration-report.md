# Stage 09.1 — GA4 Analytics Integration & Core Event Tracking

2026-12-25 · 本地开发与专项验收 · **PASS**

已完成浏览器端 GA4 接入。Chromium 使用官方 gtag.js 和虚拟 ID，拦截并解析发送前的请求，覆盖 `page_view` 和 27 个现有界面可触发的自定义事件。51 项自动化测试通过。未发送真实统计数据，未操作 GA4 后台，未部署。

**生产保持关闭。** 当前没有独立的统计授权机制。配置 ID 仍不会自动加载 Google 脚本。上线前需要接入用户授权、核对数据流设置，并在独立测试 Property 验证 DebugView。

## 接入与运行配置

根 Nuxt 配置和 Wrapped 专用构建共用以下公开配置。原插件中的固定 ID 已移除。无需 GTM 容器、服务端密钥或 Measurement Protocol。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `NUXT_PUBLIC_GA_MEASUREMENT_ID` | 空 | 对应 Web 数据流的公开 ID，形如 `G-XXXXXXXXXX`。空值或格式错误不初始化。 |
| `NUXT_PUBLIC_GA_DEBUG` | `false` | 开发、自动化、非正式域名均需显式设为 `true` 并得到授权才能测试。开启后传 `debug_mode`，请使用独立测试 Property。 |
| `NUXT_PUBLIC_GA_APP_VERSION` | `09.1` | package.json 没有版本号，默认用阶段号。允许两段或三段数字版本。 |

插件只在客户端运行。挂载后，页面可见、非预渲染、未命中常见爬虫或预览 UA、未设置 DNT、GPC 或对应 GA 停用标志，且 `useState<boolean>('wrapped-analytics-consent')` 明确为 `true` 时，才初始化并异步加载 gtag.js。授权默认关闭，未来由可信隐私偏好组件在客户端同步这个状态。Prompt 确认、登录和寄语授权各自独立。撤回时同步断开埋点、设置 GA 停用标志并清理登录状态标记。未授权期间的操作不排队补发。

业务只调用统一的 `track`、任务观察函数和有限参数构造函数。上报不等待响应。脚本失败即停用本次页面的发送器。应用无重试循环。没有新增 UI、法律文案、Worker 接口、队列消息、D1 写入或迁移，没有修改 Clerk、支付、上传、生成、删除、轮询间隔、Views / Likes 规则、Collector、Skill、V1、动态 Meta、OG 或 PNG 生成算法。

## 页面与去重

| 浏览器入口 | page_type | GA4 路径 | report_type |
| --- | --- | --- | --- |
| 首页 | home | `/` | — |
| 年度链接含 task 或 version | private_report | `/report/private` | private |
| 普通公开报告 | public_report | `/report/public` | public |
| WalterAIBuilder | official_demo | `/report/WalterAIBuilder` | demo |
| 原年度入口，无私人参数 | legacy_demo | `/report/2026` | demo |
| 隐私政策 | privacy | `/privacy` | — |
| 使用条款 | terms | `/terms` | — |
| 路由不存在、公开报告已失效 | not_found | `/404` | — |

- 关闭配置默认浏览，挂载、Nuxt 页面完成、同路径导航以及恢复可见时共用一次判定。只在内存中比较上次页面分类、路由路径、task 和 version。不同报告可各有一次浏览，原始键不会进入 dataLayer。哈希、营销参数、登录水合、轮询、开封、翻页、互动刷新都不改变浏览计数。浏览器往返缓存恢复会重新记录，普通公开页沿用原有重载复核权限的逻辑。
- 公开页等待本次授权查询结果，404 用固定路径。年度 Demo 目前展示同一份官方快照，按入口区分来源。不执行客户端脚本的纯 HTTP 错误响应和图片不产生浏览。
- 初始配置和切页均覆盖 GA 默认页面字段，每个手动事件也附上固定标题、归一化绝对地址、路径和安全来源。无需读取 DOM 标题。站内来源同样归一化，外站只保留获准搜索、社交、视频和社区域名的根地址。未知域名、私有子域名、凭证、查询和片段均舍弃。未知来源可能归为直接访问。
- [Google 的手动浏览说明](https://developers.google.com/analytics/devguides/collection/ga4/views)指出增强型衡量中的历史变化监听可独立发送浏览事件。上线必须关闭该选项及其他自动采集，避免二次发送、链接和表单信息进入 GA。

## 事件与参数

所有事件都含 `page_type` 和合规的 `app_version`。报告路由附带 `report_type`、`report_year`。账号状态已确认时附带 `auth_state`。各行列出额外信息或触发条件。

| 事件 | 浏览器观察点与附加参数 |
| --- | --- |
| page_view | 首次可见、有效导航、前进或后退，使用上表分类 |
| select_agent | 首页单选控件主动更新，带 agent、report_year、entry_point。默认值和会话恢复不触发 |
| select_year | 已登记。当前只有固定年度，无年度选择控件，暂不触发 |
| open_prompt_dialog | 首页或管理面板实际打开，带 agent、workflow_mode、auth_state、report_year 和 entry_point |
| copy_prompt | 剪贴板成功，带上述工作流信息和 result |
| copy_prompt_failed | 有效准备失败或剪贴板失败，带工作流、result 和 error_category。取消、等待用户决策不计 |
| official_demo_click | 点击首页示例入口，带 report_year、entry_point |
| open_report_management | 打开 My Wrapped 面板，带 entry_point |
| sign_in_click | 首页登录入口打开登录框，带 entry_point |
| login / logout | 已确认登录态发生转换，带 auth_state。忽略未水合状态。首次发现已登录只建基线，显式登录尝试有 10 分钟同标签跳转标记。未可靠区分注册，省略 sign_up |
| report_create / report_regenerate | 对应新建或重新生成操作收到有效 201、新任务且 reused 为 false。带工作流、report_type 和 result。复用、补发、取消不计 |
| report_ready_view / report_generation_failed | 有效任务响应或管理列表首次确认 Ready / Failed，带 agent（可用时）、report_year、report_type、auth_state、entry_point、result，失败带 error_category。网络中断、凭证过期、历史版本浏览不视作生成失败或新完成 |
| report_view | 有效书册准备完毕且页面可见，每个阅读器一次，单 Agent 时带 agent |
| envelope_open | 信封动画完成回调，带 entry_point。再次拆信是新的开封行为 |
| report_page_view | 开封后实际进入某页，带 page_number，往返去重 |
| report_read_complete | 首次进入最后一页，带 page_number。只表明抵达末页 |
| report_download / report_download_failed | 单页或年度 PNG 触发下载后记录成功。单页带 page_number。失败带 result、error_category，主动取消不计。无法确认最终保存到磁盘 |
| letter_view | 阅读器进入实际寄语页，按作者去重，带 agent、page_number。不会读取寄语内容 |
| letter_publish / letter_unpublish | 管理面板收到匹配寄语、版本和授权状态的成功响应，带 agent、report_year、entry_point |
| share_enabled / share_disabled | 公开权限确认改变，带 agent、report_year、entry_point。已公开时重复复制不计开启 |
| share_link_copied | 管理面板或阅读器成功写入剪贴板，按 entry_point 区分。不能据此判断外部平台发布成功 |
| report_like / report_unlike | 原有 PUT 成功且返回的 liked 与此前不同、符合目标值，带 entry_point。失败、只读刷新不计 |

任务在页面内按任务和终态去重。为覆盖同标签页刷新，只在 sessionStorage 写入本地摘要标记，不传原值或摘要。存储不可用时降级为内存去重。管理面板也可能首次观察到已有的 Ready 报告。新标签页、不同设备或新会话可再次观察，GA 不承担全局任务计数。用户主动 Replay 重新开始一次阅读，分开记录翻页、寄语和抵达末页。没有上报本地 Agent 执行、网页关闭后的完成情况或后台任务。

### 白名单和数据边界

| 字段 | 允许值 |
| --- | --- |
| agent | codex、claude、grok、antigravity。Legacy 或混合来源无法唯一确定时省略，不开放 All |
| workflow_mode | collect_only 为匿名本地采集，full_workflow 为登录后完整流程，upload_only 为上传之前的本地报告。主动重新采集使用 full_workflow |
| auth_state | anonymous、signed_in |
| report_year / page_number | 当前报告年度 2026、1 至 100 的整数页码 |
| page_type / report_type | 见页面表 |
| entry_point | homepage、management、reader、envelope |
| result | success、failure |
| error_category | clipboard、preparation、generation、network、export |
| app_version | 见运行配置 |

按白名单新建事件对象，不透传请求、响应、错误对象或报告。没有设置 GA User-ID。Clerk 身份、邮箱、私人用户名、Task / Report / Share ID、会话和上传凭证、Prompt、Skill、文件路径、对话、报告 JSON、统计数值、等级、评语、寄语及异常原文均不进入事件。GA 自身仍有获准的客户端、会话、浏览器及设备字段。禁止广告存储、广告用户数据、广告个性化和 Google Signals，Cookie 限当前主机。无指纹、跨产品关联或分享追踪参数。

## 渠道归因和漏斗

只接受单值、1 至 48 位小写字母、数字、下划线或连字符，并逐字段匹配已审核的营销代码。通过 [GA4 标准 campaign 字段](https://developers.google.com/analytics/devguides/collection/ga4/reference/config)传递，归一化地址不包含查询。重复键、未知值和其他参数直接舍弃。新活动须先扩展 `pages.ts` 词表及测试。原 Canonical、OG 和复制地址均保持原样。

| 输入 | GA 字段 | 允许代码 |
| --- | --- | --- |
| utm_source | campaign_source | x、youtube、github、reddit、producthunt、discord、twitter、google、newsletter、linkedin |
| utm_medium | campaign_medium | social、video、referral、community、email、organic、cpc |
| utm_campaign | campaign_name | wrapped_2026_launch、wrapped_2026 |
| utm_content | campaign_content | demo、official_demo、homepage、hero、cta、post、video、bio、banner、description、pinned_comment |
| utm_term | campaign_term | codex、claude、antigravity、grok、ai_coding、wrapped、codetoken |

建议在 GA4 探索中按事件顺序构建下列漏斗，允许中间出现其他事件。默认 Agent 不产生选择事件，可另看不限定 select_agent 的漏斗。

- 匿名用户从 home → select_agent → copy_prompt（collect_only）→ login → copy_prompt（upload_only）→ report_ready_view → envelope_open → share_enabled 或 report_download。
- 已登录用户从 home → select_agent → copy_prompt（full_workflow）→ report_ready_view → envelope_open → share_enabled 或 report_download。
- 官方 Demo 从 page_view（official_demo）→ envelope_open → report_page_view 或 report_read_complete → page_view（home）→ copy_prompt → login 或 report_create。可按 campaign_source 和 campaign_medium 分组。跨设备或阻止 Cookie 的用户可能无法串联。

## 浏览器请求与专项验收

本机 Chromium、Nuxt dev 和本地 Wrangler Worker 使用临时 D1 夹具、合成账号状态及任务响应。管理面板写操作接入本地分享服务和 SQLite 副本，点赞使用可控的服务端响应。真实 Clerk SDK 的外部加载在 Worker 浏览器测试中被拦截。测试授权通过 Nuxt 客户端状态注入，没有在业务代码中加入测试绕过入口。

临时 Playwright 脚本向浏览器提供用虚拟 ID 获取的 Google 官方 gtag.js，拦截所有外部请求。在网络层解析 `/g/collect` URL、POST 分批正文及 HTTP Referer，正常情况本地返回 204，故障场景直接中止。脚本请求禁用 Referrer。检查到的采集请求 HTTP Referer 为空或站点根地址。下表省略 GA 自己的客户端、会话和设备字段。

| 样本 | 实际解码字段 |
| --- | --- |
| 首页推广 | `en=page_view`、`dp=/`、`dt=CodeToken Wrapped · home`、`dr=https://github.com/`、`cs=x`、`cm=social`、`cn=wrapped_2026_launch`、`cc=hero`、`ck=codex`、`npa=1` |
| 私人任务 | `dl=http://127.0.0.1:8971/report/private`、`ep.page_type=private_report`、`en=report_ready_view`、`ep.agent=codex` |
| 普通公开直达 | `dl=http://127.0.0.1:8972/report/public`、`ep.page_type=public_report`、`cs=github`、`cm=referral` |
| 官方 Demo | `dp=/report/WalterAIBuilder`、`ep.page_type=official_demo`、`cs=youtube`、`cm=video`、`en=letter_view`、`epn.page_number=3` |

**DebugView 未验证。** 没有可用的测试 Property 及后台访问权限。虚拟 ID 的脚本验证了浏览器打包请求，未验证 Google 入库、真实数据流的自动采集配置、报表归因或 Key Events 生效。

| 编号 | 结果 | 验证内容 |
| --- | --- | --- |
| T01 | PASS | 清空 ID 并模拟已授权，未请求脚本或收集端点 |
| T02 | PASS | 虚拟测试 ID 加 debug 和授权后只加载一次，在本地 Worker 读到环境绑定 |
| T03 | PASS | 首页首访一条 page_view |
| T04 | PASS | 首页 → 隐私 → 后退 → 前进共四条，条款页更改锚点无额外浏览 |
| T05 | PASS | 浏览器主动选择 Claude、Grok、Antigravity，单测覆盖四项枚举 |
| T06–08 | PASS | 同一流程先后收到 collect_only、upload_only、full_workflow，拒绝剪贴板只计失败 |
| T09 | PASS | 合成匿名转登录和退出各一次，已登录首访、刷新和重复水合均未增加 login |
| T10–11 | PASS | processing、ready、开封复核三次请求只计一次 Ready。失败任务只记录 generation。创建、复用、重新生成分开验证 |
| T12 | PASS | 开封、前后翻页、寄语和末页事件正确。重复进入页码不重计 |
| T13 | PASS | 官方和私人报告实际触发 PNG 下载。模拟压缩异常只发送 export 失败 |
| T14 | PASS | 首次开启和重复复制，收到一次开启、两次复制、一次停止。寄语授权和撤回各一次 |
| T15 | PASS | Demo 确认点赞及取消各一次，初始状态读取不计 |
| T16 | PASS | 官方直达、年度别名、普通公开页、失效链接分别分类 |
| T17 | PASS | 五个标准渠道字段均出现在采集请求，非法和重复值被丢弃 |
| T18 | PASS | 检查请求地址、正文和来源，无合成 UUID、任务参数、凭证、账号、异常或内容标记，标题固定 |
| T19 | PASS | 模拟 blockedbyclient 后仍能创建合成任务、复制、开封、翻页和下载 |
| T20 | PASS | 中止采集请求后任务与阅读导出正常。观察到 Google 标签向备用域名重试一次，应用没有重复发事件 |
| T21 | PASS | 模拟预览 UA 无请求。直接 GET 官方 OG 返回 200、image/png、396746 字节，没有客户端执行 |
| T22 | PASS | 未授权无脚本和事件，撤回后切换 Agent 或路由无新增事件 |
| T23 | PASS | Nuxt 类型检查、全库 ESLint、根构建、Wrapped 构建、组件注册表和 diff 检查通过 |

### 可复核命令

```sh
node --test scripts/wrapped-{analytics,prompt,report-link,envelope,report-access,official-demo}.test.ts
pnpm registry:check
pnpm typecheck
pnpm lint
pnpm build
pnpm run build:home
git diff --check
```

6 个测试文件共 51 项通过，无失败、无跳过。首次类型检查发现现有 pnpm 提升链接解析到 H3 2 RC，Nitro 使用 H3 1。临时目录按锁文件离线全新安装后，类型检查和根构建通过。按该安装结果将工作区 node_modules 内单个 H3 提升链接恢复到 1.15.11，随后工作区检查通过。未改依赖清单、锁文件或支付代码。临时浏览器脚本、夹具、第三方脚本和原始请求均未加入仓库。

## 生产启用步骤

1. 在独立 GA4 测试 Web 数据流关闭增强型衡量，尤其是历史变化、站内搜索、出站点击、文件下载、表单和视频。关闭用户提供的数据收集、Google Signals、广告个性化及跨域关联，检查没有额外标签或关联目标。
2. 由正式的隐私偏好机制在取得独立统计授权后设置 `useState<boolean>('wrapped-analytics-consent', () => false).value`，拒绝和撤回时设为 false。上线前复核隐私说明、撤回及已有 Analytics Cookie 的处理。本阶段未新增同意弹框，也未改法律页。
3. 在隔离环境通过现有 Worker 公开变量配置测试 ID 和 debug。用合成数据验证上述三类报告，逐条核对采集请求和 DebugView，特别检查自动事件、来源及动态标题。未通过前保持生产 ID 为空。
4. 在 GA4 后台按需注册事件范围的 agent、workflow_mode、auth_state、page_type、report_type、report_year、entry_point、page_number、result、error_category、app_version 自定义定义。将下表事件标为 Key Events，常规点击和翻页保留为普通事件。
5. 授权、属性和隐私验收完成后，由发布负责人在正式 Worker 现有环境配置设置生产 ID，关闭 debug，配置发布版本并走原有发布流程。若要停用，清空 ID 并验证新页面不再加载脚本。此次未执行生产发布。

| 优先级 | 推荐 Key Events | 含义 |
| --- | --- | --- |
| P0 | copy_prompt、report_ready_view、share_enabled | 成功复制、浏览器看到就绪、用户开启公开 |
| P1 | login、share_link_copied、report_download | 登录成功、链接复制、PNG 导出 |

## 本阶段修改文件

- 配置与入口为 `nuxt.config.ts`、`scripts/home/nuxt.config.ts`、`app/plugins/analytics.client.ts`。
- 统一模块为 `app/utils/analytics/events.ts`、`app/utils/analytics/pages.ts`。
- 首页和阅读器为 `app/pages/index.vue`、`app/components/PromptBar.vue`、`app/pages/report/[year].vue`、`app/components/report/LetterReader.vue`。
- 业务观察点位于 `app/composables/` 下的 `usePromptTask.ts`、`useEnvelopeTask.ts`、`useReportAccess.ts`、`useReportLink.ts`、`useReportEngagement.ts`。
- 测试与报告为 `scripts/wrapped-analytics.test.ts`、`docs/stage-09.1-ga4-analytics-integration-report.md`。保留工作树中原有和并行的 Stage 08 修改。

未使用真实账号、生产流量、真实移动设备或线上 GA4 数据。尚未验证不同浏览器拦截策略、所有爬虫变体、部署后的授权及实际转化归因。服务端业务计数、传播分析和运营后台仍留待 Stage 09.2。

## 结论

**PASS**
