# Stage 07.5 — Real Report Data Integration

基于 [07.4 解锁流程](stage-07.4-report-status-envelope-unlock-report.md)，个人入口 `/report/2026?task=<taskId>` 已接入两页 V1 信纸。**仅本地开发和验收，未部署，生产授权验收待进行。** 本轮未访问生产业务数据，未使用真实账号或本机历史。没有改动 V1 协议、数据库结构、队列配置、采集器、Skill、Prompt 或动画时序。

## 读取与版本约束

1. [解锁控制器](../app/composables/useEnvelopeTask.ts) 继续通过 `GET /api/report-tasks/:id` 确认年度、任务、`ready`、`isCurrent`、报告 ID 与版本号。只有验证通过才向正文加载器提供三元组。点击火漆时再复核，任务未就绪时不取正文。
2. [正文加载器](../app/composables/usePersonalReport.ts) 在首次解锁时发起 `GET /api/reports/:id/versions/:version`，其中 `:id` 是报告 ID，`X-Report-Task` 是同一任务的 UUID。客户端使用同源会话、`no-store` 和禁止重定向。成功响应为 `{ success: true, data: { reportId, taskId, version, report } }`，`report` 为 V1 对象。
3. [接口](../scripts/home/server/services/endpoint.ts) 复用 Clerk 的 `session_token`、用户级 `TASK_READ` 限流和 `WRAPPED_DB`。拒绝查询串。仅接受 UUID v4 和规范的正安全整数版本。响应包含 `Cache-Control: private, no-store` 和 `Referrer-Policy: no-referrer`。未登录返回 401，越权、非当前版本、任务不匹配或未就绪统一返回 404，限流返回 429。服务或内容校验异常返回 503，错误不回显正文或 SQL。
4. [读取服务](../scripts/home/server/services/report-body.ts) 在同一条只读查询中关联 `reports`、`report_submissions`、`report_tasks`。要求报告和任务都为 ready，归属同一登录用户与 2026 年，当前版本对应指定任务且已有正文。核对落库 JSON 的 SHA-256 与提交摘要，再用现有 `validateReport` 验证结构、分区一致性及活动统计。客户端再核对响应三元组、年度和 V1。
5. 当前页面仅在内存中保留成功转换的结果。状态复核、翻页、重播和导出复用它。页面刷新会重新授权读取。登出、切换任务或确认版本失效时取消旧请求，移除旧阅读器并清空数据。正文超时或错误时通过 `UiAsyncState` 提供重试。素材准备失败可单独重试，统计图只在数据和画布准备完成后显示。没有把正文写入日志、分析事件、SSR 载荷或浏览器持久存储。

## 字段与统计口径

[转换层](../app/utils/report/letter-data.ts) 的个人入口为 `toPersonalLetterData`。统计依据见 [Stage 04.2 审计](annual-report-data-audit.md)。保留信纸原有位置和四行分类上限，全部分类和数值可在第二页 Details 中查看。

| 信纸或明细 | 来源 | 口径 |
| --- | --- | --- |
| 昵称、头像 | Clerk `useUser` | 取全名、用户名、名字中首个非空值，缺失显示破折号。头像以匿名 CORS 加载，不发送来源页。缺失、超时或解码失败时显示昵称首字符或破折号，保证画布可导出 |
| 年份、时区与截止点 | `metadata.year / timeZone / endAt` | 按报告本地时间处理右开窗口，不使用浏览者时区或当前日期 |
| 年度总量 | `summary.tokens.totalTokens` | 仅使用已核实总量。窗口未满全年、状态或总量覆盖不完整、遗漏数非零或未知时显示已观测口径 |
| 输入、输出与缓存 | `summary.tokens` | 延续第二页 Input、Output、cache reads。明细列出缓存读取、创建和推理。输入已包含缓存，输出已包含推理，均不二次相加 |
| 活跃天数、最长连续天数 | `activity.activeDays / longestStreak` | 由一致性校验对照 `deriveActivity`。依据已观测活动日期，实测零及有活动但用量未知的日期仍可活跃，缺行中断连续记录 |
| 会话、请求 | `summary.sessions / modelRequests` | 使用已核实汇总，未知请求数不以事件次数代替 |
| 来源、产品、模型数 | `summary.agentCount / modelCount`、合并后的产品行 | 保留纳入来源 ID 数与产品数两种口径。已识别模型跨来源去重，不计 unknown |
| Agent 分布 | `agents[].tokens.totalTokens` | 每条来源只计一次，Antigravity CLI 和 IDE 合为一个产品，沿用采集层去重结果 |
| 模型分布 | `models[].modelId / tokens.totalTokens` | 同模型跨来源求已知小计。`unattributed.models` 单列，不计入已识别模型分母 |
| 24 小时星轨 | `hourly[].hour / tokens.totalTokens / activityEvents` | 原时区 00–23 点，按 Token 绘图，事件次数在明细单列。夜间描述沿用 21 点至次日 3 点前的已归属用量口径，不授予称号 |
| 星期 | `daily[].date / tokens.totalTokens` | 周一到周日，按已结束且有已知总量的当地日期分组。日均为组小计除以有效样本数，包含实测零，排除 null、缺行与尚未结束的当天。明细分别显示样本数、日均和样本小计。七组均有样本且覆盖完整，或部分覆盖时七组样本数相同且非零，才高亮正均值峰值 |
| 月份 | `daily[]`、`metadata.endAt` | 按当地公历月求已知小计，包含截止当天已记录量。未来标为省略号，缺失或未知标为破折号，实测零显示 0。明细标明进行中、未来、缺行、用量未知、部分或已观测，并列出采样天数。峰值仅指截至采集时的已知小计 |
| 等级、称号、徽章 | `identity = null` | 仓库只有预览阈值，正式规则未确定。在原位置显示 `Not rated`，不授予徽章或生成排名 |

分类份额使用本维度已归属的已知 Token 小计。分母为零、未知或分子未知时不生成百分比。极小正份额与接近 100% 的非满额分别用 `<0.1%` 和 `>99.9%` 表示。可核实的并列正峰值全部保留。未归属的模型、日期、小时是可能重叠的集合，不互相补差或累加。

## 展示与导出

- [报告页](../app/pages/report/%5Byear%5D.vue) 将个人任务和公开 Demo 分开。无任务的官方示例继续走 `createReportCard`。本地预览的 Rowan、预览等级和寄语样本只用于开发场景。个人页没有样本收件箱、第三页、榜单或虚构寄语。
- [信纸排版](../app/utils/report/letter-book.ts) 让屏幕、单页 PNG 和年度长图复用同一个 `paint` 与同一份报告。个人导出移除 Preview 标记，保留站点二维码、页间距和页脚。第一页星轨沿用装饰，真实小时维度使用第二页原有放射图。没有新增统计区域或替换动画。
- [构建筛选](../scripts/home/prepare.mjs) 放行带构建哈希的既有 `observatory.webp` 与 `caveat.ttf`。本地生产构建可打包阅读器和正文路由，浏览器包中没有 Rowan 和预览称号。

## 本地验收结果

| 验收项 | 结果与证据 |
| --- | --- |
| 自动化 | [专项测试](../scripts/wrapped-real-report.test.ts) 10 项通过。`pnpm test:unit` 350/350、`pnpm test:wrapped` 130/130，两套有重叠 |
| 读取与权限 | 临时 SQLite 使用项目迁移和 D1 测试适配器，走实际任务、上传、消费与查询代码。模拟 Nitro 事件和 Clerk 身份，覆盖 401、跨用户、错误 ID 或版本、未就绪、替换旧版本、损坏正文、私有缓存头、只读无写入 |
| 数据一致性 | 370 Token 样本中模型已归属 290、小时 240、日期 290，三类未归属分别为 80、130、80。覆盖单及多来源、同模型归并、极端偏斜、活动峰值与用量峰值不同、上海跨日、部分月、零值、未知、迟到响应和重试 |
| 浏览器 | 本地 Nuxt 与隔离 Chromium，拦截外部网络，以合成 V1 和任务响应验收。1280 × 800 常规动画与 390 × 844 减少动态效果均通过。排队时零正文请求，成功后翻页和重播不新增请求，手机端首次 503 后重试成功。版本失效清空信纸。无任务开发预览、独立示例卡片和组件页均可打开 |
| 数值与导出 | 手机检查 0、100 万、1 亿、10 亿及 9,007,199,254,740,991。画布使用精确总数与原宽度限制，明细未横向溢出。桌面和手机均实际下载 `1600 × 4344` 双页 PNG，对照屏幕和长图绘制调用中的 42,222,060、评级占位、Antigravity、星期和月度标签 |
| 构建 | `pnpm lint`、`pnpm registry:check`、Nuxt、Collector、Worker、Home Node 与 Server 类型检查、`pnpm build:home` 和 `git diff --check` 通过 |
| 完整性 | `shared/wrapped/report-v1.schema.json` 与 `public/collector/report-v1.schema.json` 的 SHA-256 均为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030`，与阶段前一致。Prompt、Skill、公开采集脚本、信封动画、音效和报告 CSS 基线校验通过 |

## 生产与遗留项

- **生产授权验收未执行。** 本地浏览器使用合成接口响应，服务端使用隔离数据库。真实 Clerk 会话和头像跨域行为、线上 Worker 与 D1 读取、生产站点导出仍待发布后验证。
- 产品需确定正式等级阈值、习惯称号的证据要求与优先级、徽章命中条件和规则版本。V1 缺少逐日完整性证明，不能据此推断缺行零消耗或全年自然日日均。
- 07.6 再接入实际寄语。07.7 处理历史版本入口和重新生成。本阶段只允许读取当前解锁版本。
