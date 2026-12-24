# Stage 07.F.5 — UX & Report Management Fixes

2026-12-24 · CodeToken Wrapped · **本地候选 PASS**

| 编号 | 结论 | 本轮复验 |
| --- | --- | --- |
| F03 · P2 | **RESOLVED / PASS** | 第二页经历断网、超时、429、500、502、503、504 后仍是同一个阅读器，正文只请求一次。401、403、404、登出、换号及删除会清除私人内容 |
| F07 · P3 | **RESOLVED / PASS** | 750 ms 和 2.4 s 慢响应期间只显示加载提示。空列表仍可创建报告，刷新保留内容，真正失败可重试 |
| F13 · P2 | **RESOLVED / PASS** | 保留 F.1 的有界查询，五个来源同屏可找到。最新任务失败后其余四个仍可见，原有 All 任务能在归档内完成 |
| F16 · P3 | **RESOLVED / PASS** | 本地 Worker 的 /privacy 返回 200，说明与 My 2026 Wrapped 的删除及二次确认一致，保留邮件、设备文件和备份边界 |

## 1. 范围和基线

- 分支 main，HEAD `b7ad628dd8fea36560867eee03becea5b7e19f3b`。开始时 48 个已跟踪文件有修改、26 个未跟踪条目，无暂存。保留开始时的改动，以当时的工作树副本作对照。单独检出 HEAD 不包含此前各阶段全部修复。
- 开发前 `pnpm run test:unit` 398/398，36 suites，零跳过。Node 24.19.0，工作树 pnpm 11.25.0，干净安装按项目指定使用 11.24.0。检查了 AGENTS、组件注册表、UiAsyncState 与法律文档组件说明、报告权限、阅读和删除链路。
- 依据 [Final Review](./stage-07-final-review.md)、[F.1](./stage-07.F.1-data-safety-deletion-reliability-report.md)、[早期 Owner 边界修复](./stage-07.F.2-build-cache-owner-boundary-report.md)、[F.2](./stage-07.F.2-decoupled-collection-upload-report.md)、[F.3](./stage-07.F.3-build-release-gate-report.md) 和 [F.4](./stage-07.F.4-performance-reliability-report.md)。未变更数据库、身份认证、计费、V1、统计计算、Skill、队列、信封动画实现或等级规则。

## 2. F03 · 保持已打开报告的阅读状态

**复现。** 在原工作树副本打开个人历史版本，翻至第二页 Your Coding Habits，模拟离开后回到前台，让下一次任务 GET 返回 503。1366 px 和 390 px 两个页面的 .reading 数量都从 1 变为 0。原逻辑在 retry 和 limited 状态保留了部分键值，却仍执行 onLock，报告页 reset 关闭信封，LetterReader 在 open 变假时把页码重置为 1。

**处理。** [useEnvelopeTask](../app/composables/useEnvelopeTask.ts#L93) 区分下列结果。

| 结果 | 行为 |
| --- | --- |
| 已验证且成功打开，随后遇到断网、超时、429 或 500/502/503/504 | 保持原 confirmed 对象、已锁定版本、打开状态和组件实例。显示非阻塞的 Connection interrupted. Reconnecting…，按原抖动和 Retry-After 规则重试 |
| 恢复为相同任务、报告和版本 | 复用原键，清除提示、重置连续重试计数。usePersonalReport 的键未变化，已加载正文不会重取，读者无需再拆信。已打开版本被新版替代时仍沿用原只读机制 |
| 初次访问或点击拆信时尚未通过复核 | 保持锁定，网络失败、格式错误或不匹配的结果均不能授权播放。重试成功后由用户主动打开 |
| 任务、正文或寄语读取明确返回 401、403、404 | 清除已确认键和私人视图，取消相关读取。401 提示重新登录，403/404 停止当前访问。旧响应无法恢复阅读权限 |
| 会话、用户或任务切换，收到匹配的删除通知 | 同步清除旧版正文和打开状态。即使页面隐藏、复核失败或尚在限流期，删除通知也先撤销本地展示。其他报告的通知无影响 |

[阅读页](../app/pages/report/%5Byear%5D.vue#L65) 复用现有 role=status 提示。桌面初测底部提示与翻页栏重叠，已将宽屏重连提示移到顶部，移动端沿用原位置。保持 F.4 的 Web Locks 和 BroadcastChannel 等待态协调。首读、拆信、回到前台及终态仍由本标签页向服务端核实。没有在浏览器存储或跨标签广播中增加正文、凭证或阅读进度。

## 3. F07 · 加载、空列表和刷新

[UiAsyncState](../app/components/ui/AsyncState.vue) 会把 title 用作加载阶段的屏幕阅读器文本。原面板对所有阶段均传入 Could not load your reports。两种尺寸下把概览成功响应延迟 750 ms，都在 role=status 中复现了失败文案。修复位于[调用方](../app/components/PromptBar.vue#L553)，保留公共组件及其他调用点的原有行为。

| panelState | 处理 |
| --- | --- |
| idle | 面板未打开或已关闭，清除请求、历史页及私人行 |
| loading | 首次读取及切页使用骨架屏和 Loading your reports…，不渲染错误 |
| ready | 展示有效列表或版本历史 |
| empty | 空概览是成功的读取。UiAsyncState 展示 No reports yet，保留四种产品的创建入口 |
| refreshing | 已有概览继续显示，role=status 提示刷新，刷新按钮 aria-busy，避免并发删除或历史切页 |
| error | 首次失败、无效数据、访问被拒时显示 role=alert 与 Retry。已有列表遇临时刷新失败时保留原内容，单独显示刷新失败和 Retry |

[useReportAccess](../app/composables/useReportAccess.ts#L84) 将请求和显示状态分开。切换账号同步关闭面板，取消请求并清空记录。旧请求在解析之后检查中止信号，错误分支也检查当前控制器。过期请求即使迟到也不能写回。已有列表的刷新失败提示在下次读取前清除。

## 4. F13 · Legacy 多任务管理及契约

原审查中的概览只跟随 latest_task_id，后创建的终态任务会遮住其他来源。F.1 已修复查询，本阶段实际基线能返回多个任务。[reportOverviews](../scripts/home/server/services/report-access.ts#L25) 对当前用户和年份读取至多五份报告。仅未进入删除状态的 Legacy 使用同一条 SQL 内的关联子查询，按 report_id 和三个活跃状态查询，使用 tasks_active_report_agent。All 和四个单产品各最多一条活跃记录，按来源排序 LIMIT 5 覆盖全集。普通报告继续使用原任务指针。

**前后端契约。** 保留原 API、状态码和响应结构。父项 reportId 绑定其 tasks，每项携带原 taskId、agent、status、credentialExpired 及既有操作权限。独立显示凭证过期标记，不改变任务真实状态。前端校验有界数组及任务和来源唯一性。归档标记、来源和区分来源的进度链接复用原面板。Legacy 只允许现有查看、历史、进度及整份删除。禁止创建 All、重新生成归档、重签或恢复失效凭证。未改动任务归属。

[实际迁移及服务回归](../scripts/wrapped-single-agent-migration.test.ts#L261) 从 0003 旧库建立 All、Codex、Claude、Grok、Antigravity 五条任务，含等待上传、处理和排队状态。迁移后同账号另建普通 Codex。每次概览只有一条 SQL。最新任务失败后仍有四条，旧 All 用原有效凭证经上传和消费完成，在原 Legacy 形成可读历史，剩余三条。随后只留一条并验证重签被拒。删除归档后普通 Codex 不变，外键检查通过。原有过期、取消、越权及索引计划断言继续执行。

## 5. F16 · 仅调整与删除有关的隐私文案

核对 [删除实现](../scripts/home/report-deletion.ts#L52) 后更新 [Privacy Policy](../app/content/legal/privacy.ts#L114) 的删除摘要和 Data Deletion 段。旧版只有邮件申请。现在明确 My Wrapped（页面按钮 My 2026）→ 选定报告 → Delete → Delete Report。删除开始后报告不可用，历史版本和已保存 AI 寄语从活动存储分批清理。没有承诺确认瞬间完成所有物理清理。

删除全部报告可以逐份操作或发邮件。账号删除继续通过 cycceme@gmail.com 申请。明确无法移除用户设备上的下载文件，基础设施备份与第三方副本遵循适用的保留和删除流程。保留身份核实及勿发送凭证的提示。未新增账号自助删除、具体保留期限或更改 Terms。


## 6. 真实浏览器验收

在隔离 Nuxt 副本运行实际 PromptBar、报告页、信封和 LetterReader，Playwright 驱动 Chromium 149.0.7827.55。桌面为 1366 × 900，移动端为 390 × 844 并启用触摸和移动视口。开发模式无 Clerk，测试插件只在临时副本挂载后设置合成用户和面板开关。使用同源路由拦截返回合成 HTTP 响应和 V1 统计。测试不需要真实用户凭证或历史。前台复核通过页面的 pagehide 和 pageshow 事件触发。

| 复验 | 两种尺寸的结果 |
| --- | --- |
| 概览延迟 750 ms | 改造前 role=status 为 Could not load your reports。改造后为 Loading your reports…，随后一次 GET 展示五条 Legacy 进度链接 |
| 延迟 2.4 秒、空列表、失败与重试 | 1.4 秒时仍为加载，随后 No reports yet 及四个创建入口。503 后显示 alert，Retry 恢复列表。刷新 1.2 秒时原内容仍在 |
| 管理和隐私 | 进度链接分别指向对应 Task ID，归档无 Regenerate。打开历史、返回、确认删除只发一次绑定归档 ID 的 DELETE，普通报告仍在。切换身份关闭面板。/privacy 200，正文包含实际路径、账号申请、设备文件、备份和邮箱 |
| 第二页弱网组合 | 每个尺寸完成 17 次状态 GET 和 1 次正文 GET。503 后自动恢复，模拟网络连接断开及 500/502/504 后前台复核恢复。429 携带 Retry-After 7，立即切回前台未提前请求。将响应延迟至 12.8 秒，触发 12 秒超时后自动恢复。每次校验同一 sheet DOM 实例和 Your Coding Habits 页名，最后 404 清除内容 |
| 正常动画 | 另以正常动效在点击约 1.1 秒时触发一次 503。只点一次，继续打开，翻到第二页后复核通过。每页正文仍只读一次。桌面 401、移动端 403 都移除阅读器并锁定信封 |
| 提示和翻页操作 | 桌面提示纵向范围 9–27 px，翻页栏约 832–880 px。移动端分别约 809–830 和 671–715 px。两者不重叠 |
| 同源多标签 | 重跑并扩展 [F.4 浏览器回归](../scripts/home/check-envelope-tabs.mjs)。首读后观察 11.7 秒，两页共 4 次、三页共 5 次 GET，各自只有两次常规轮询。不同账号和无广播能力时两页各组共 6 次。关闭和隐藏负责人后成功接管，伪造 Ready 无效。三页已打开后遇 503 保留原键，再分别验证登出、换号和隐藏页收到删除通知时清除旧键 |

首次临时 Nuxt 副本缺少根类型产物，运行 nuxt prepare 后重启。测试插件改到 app:mounted 后注入，避免在水合时提前切换身份。早期连续复核累积到 30 秒退避，超出测试的 22 秒等待窗。现在每次 Ready 都会重置连续失败计数，等待态原有 5/15/30 秒策略仍由原回归覆盖。最终浏览器测试允许完整退避窗口，仍逐项断言恢复、原页、正文次数和拒绝访问。

## 7. 文件清单

| 文件 | 本阶段内容 |
| --- | --- |
| `app/composables/useEnvelopeTask.ts` | 临时失败与撤销分流、重试恢复、删除通知清理 |
| `app/composables/usePersonalReport.ts`、`app/composables/useReportLetters.ts`、`app/utils/report/letter-book.ts` | 内部 recheck 回调可附带拒绝状态码，正文和寄语读取统一撤销权限。无参数调用仍复核 |
| `app/pages/report/[year].vue`、`app/assets/css/report.css` | 接入拒绝回调及轻量提示，避开桌面翻页栏 |
| `app/composables/useReportAccess.ts`、`app/components/PromptBar.vue` | 六种面板状态、刷新保留、重试、Legacy 任务校验和归档显示 |
| `app/content/legal/privacy.ts` | 删除相关文案 |
| `scripts/wrapped-envelope.test.ts` | 3 项新回归，覆盖已开报告、拒绝及隐藏页删除 |
| `scripts/wrapped-report-access.test.ts` | 1 项新回归，含 750 ms、3 秒、刷新失败、乱序返回和无效任务集合 |
| `scripts/wrapped-single-agent-migration.test.ts` | 1 项新回归，覆盖 Legacy 五来源及任务生命周期和删除隔离 |
| `scripts/home/check-envelope-tabs.mjs`、`scripts/home/check-cache.mjs` | 多标签撤销和本地 Worker 隐私正文断言 |
| `docs/stage-07.F.5-ux-report-management-fixes-report.md` | 开发记录和统一回归结果 |

## 8. 自动化及发布门禁

| 检查 | 结果 |
| --- | --- |
| `pnpm run test:unit` | **403/403 PASS**，36 suites，较基线增加 5 项 |
| `pnpm run test:collector`、`pnpm run test:wrapped` | **61/61、182/182 PASS**。与全量套件有重合，三次运行均无跳过 |
| `pnpm run typecheck`、`pnpm run typecheck:collector` | PASS |
| `pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit`、同命令使用 tsconfig.server.json | PASS |
| `pnpm run db:check`、`pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts` | PASS |
| `pnpm run registry:check`、`git diff --check` | PASS，9 个注册组件 |
| `node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs` | PASS，4 组合成向量，V1 SHA-256 为 `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030`，保持不变 |
| `pnpm install --frozen-lockfile` | 独立目录 PASS。423 个候选文件逐字节核对，排除编辑器目录和本报告。隔离 HOME、PATH 和包存储，使用离线包文件与索引副本，未复用工作树 node_modules 或构建目录。安装 947 个包，下载 0 个，校验 34,510 个文件 |
| `pnpm run lint`、`pnpm run build`、`pnpm run build:home` | 工作树及干净副本均 PASS，完整 SSR 与 Home 发布目录均生成 |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | 两处均 PASS，Wrangler 4.114.0。工作树 2717.02 KiB / gzip 603.92 KiB，干净副本 2750.13 KiB / gzip 608.42 KiB。未执行部署 |
| `pnpm run check:release:home` | 两处均 PASS，涵盖 lint、两套构建、dry-run 和本地 HTTP。71 个公开资源，44 个版本化资源、latest.json、26 个稳定资源均通过。5 个 HTML 和 8 个未授权 API 响应符合 private, no-store。网站内 Skill 2.2.0、Collector 1.2.0 及 Prompt 摘要一致 |

## 9. Stage 07.F Review · 统一回归

**本地候选 PASS。** 将本轮四项实测与前四阶段已有断言放在同一份候选代码上复验。保留原始 Final Review 作为修复前记录。

| 范围 | 本轮依据 |
| --- | --- |
| F01、F02、F05 | 历史 All 缺失或额外来源在接收与消费端均被拒绝。历史分页、索引计划、提示词的本地处理范围和独立上传批准均通过 |
| F.1 · F11、F12、F13、F14 | 旧 Regenerate 不会复活已删 ID，主动重建隔离。前五项失败、长报告轮转和故障恢复通过。Legacy 五来源、损坏正文阻断回调、预检与回滚通过 |
| F.2 · 采集与上传 | Collect Only 未登录无任务凭证，登录后同标签页按产品衔接 Upload Only。Full Workflow、已审阅文件发生变化需重新批准、过期和切换账号的回归通过 |
| F.3 · F04、F08、F09 | 干净安装、标准 lint、两套构建、静态与动态响应缓存及 dry-run 均复验通过 |
| F.4 · F06、F10、F15 | 七类 Owner 写入先限流再有界读取。跨标签协调及网络恢复通过。重跑 `pnpm run db:benchmark:home` 七组基准，10,000 份混合数据本地 SQLite 的完整 0004+0005 为 32,301.14 → 1,598.75 ms。原六表列、分类、索引与外键检查通过 |
| F.5 · F03、F07、F13、F16 | 见第 2–6 节。弱网保留阅读、管理面板状态、归档任务与隐私文案通过 |
| Stage 06.F | R1–R5 共 10 项可靠性用例通过，覆盖 D1、DLQ、重试、轮换、收据、诊断及旧意图迟到。报告和寄语上传、版本、删除的现有回归继续通过 |

## 10. 尚未验证事项

- 浏览器使用真实 Chromium 和移动视口模拟。真实 Clerk 账号、物理手机、Safari/Firefox、操作系统实际冻结与恢复、真实跨设备网络均未验证。跨标签立即清除依赖浏览器能接收通知，无法接收时仍由下次已认证读取确认。页面刷新后不持久化私人阅读进度。
- 现有根构建仍有 billing/history 的 BigInt 与 ES2019 目标警告和插件耗时提示。Wrangler 本地开发未自动触发定时任务。两套发布门禁均退出 0，未要求或验证整个 Worker 包逐字节可重现。
- F15 计时来自合成数据和本地 SQLite。只对尚未执行 0004 的路径有意义。F.4 的本地 D1 失败重试记录见前一报告。本轮未执行远端迁移、生产部署、生产故障注入或生产数据操作。真实生产缓存、切换停写、D1 性能及清理时延仍待生产验证。隐私文案核对限产品行为，未验证人工邮件处理或供应商实际备份清除时间。
- Not rated、年度等级和称号仍待产品决定。未扩展公开分享、排行榜或账号自助删除。
