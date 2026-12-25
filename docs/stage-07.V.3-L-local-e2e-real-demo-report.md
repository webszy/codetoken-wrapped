# Stage 07.V.3-L · 本地端到端验收与 WalterAIBuilder 真实 Demo

验收日期为 2026-12-25，基线提交为 `30e89aa`，叠加本次工作树变更。

## 1. 本地运行环境

- macOS 27.2.1、Node 24.18.0、pnpm 11.24.0、Wrangler 4.114.0、Chrome 159.0.8154.113。
- `127.0.0.1:8796` 运行工作树构建出的 Home Worker，用于候选制品和匿名 HTTP 验收。`127.0.0.1:8797` 运行独立临时副本，用于私人流程和带测试身份的浏览器操作。
- 临时副本复用先前的隔离身份做法，仅替换测试身份入口及同源写入校验的期望地址。真实 H3 路由、Owner API、上传凭证、Miniflare D1、Queue 投递和 Consumer 均由本地 Worker 执行。Chrome 自动化只放行回环流量。任务和寄语 Prompt 指向回环服务，生产 Origin 和公开 Skill 原样保留。
- 独立 D1 使用新本地数据库标识及临时持久化目录。Wrangler `--local` 应用 0000–0007 共八项迁移。现有生产部署、生产迁移和生产队列均零操作。真实 Clerk 登录与双账号隔离不在本阶段验收范围内。

## 2. 端到端验收

本地 Chrome 验收记录以真实页面和 API 结果为准。浏览器复制的 Prompt 交给本地执行脚本做审阅、批准开关及提交，凭证仅在进程内存使用。命令行 Agent 未接收票据或 V1 JSON。

| 验收项 | 结果 |
| --- | --- |
| Collect Only | 未登录复制 Prompt，校验回环服务的 Skill、Collector、Spec 与 Schema。正式采集器产出 Codex V1，匿名流程无写请求 |
| Full Workflow | Chrome 选择 Grok 并复制完整 Prompt。Grok CLI 执行正式采集，离线审阅验证范围与文件摘要。拒绝分支返回 `DECLINED`，许可分支在回环服务收到 202 |
| Upload Only | Chrome 复用已生成的 24,996 B Codex V1，无重新扫描。逐字节复核摘要后提交本地任务，收到 202 |
| 任务、Queue、Consumer 与 D1 | Owner API 实际返回 201，提交进入本地 Queue。Consumer 处理后任务到 Ready，D1 保存的两个 V1 正文逐字节等于各自输入，摘要及当前版本指针匹配 |
| 火漆信封及阅读 | 私人路由在 Ready 后开启，页面数据与各自的 V1 一致。公开 Demo 从首页进入并完成开封、翻页、寄语和回放。移动视口 390 × 844 无横向溢出 |
| AI 年度寄语 | Chrome 对 Codex 创建寄语任务。实际提交处理返回 202，Consumer 写入原文、作者及所选版本。信纸显示两句原文 |
| PNG | Chrome 实际下载桌面与移动 Demo 长图，以及私人报告长图 |
| 重新生成与历史 | 从 My 2026 操作，生成同一 Codex 报告的显示版本 2。历史显示版本 2 为 Current，版本 1 仍可开封并保留其寄语 |
| 删除 | Chrome 分别确认删除 Codex 与 Grok。报告、任务、提交、寄语任务及寄语表均为零活跃行，两个报告标识退役，三个已测任务读回 404 |

未注入测试身份的最终构建另通过匿名 Chrome 和 HTTP 检查，含首页链接、Demo 统计与确认寄语、旧路径兼容、私人 API 匿名 401 和公开资源字节。私人浏览器副本允许出现隔离 Clerk 域名被拦截导致的 SDK 加载错误，业务身份由本地夹具提供。

## 3. Codex 与 Grok 实际执行

| 命令行 | 执行与产物 |
| --- | --- |
| Codex CLI 0.177.3 | 实际运行 `node --check wrapped.mjs`，并产出经同一寄语协议验证的两句中文内容。统计由本机正式 Skill 内嵌 Collector 1.2.0 执行 `--agent codex --year 2026` 产生，完整 V1 为 24,996 B |
| Grok Build CLI 1.0.116 | 实际运行相同语法检查，并通过仅回传退出结果的本地辅助程序执行 `--agent grok-cli --year 2026`。完整 V1 为 10,795 B，实测 966,736,452 Tokens、98 Sessions、7,436 Requests、30 活跃天，部分覆盖 |
| Claude Code、Antigravity | 沿用 Stage 07 已通过的 Collector 与流程用例。本阶段未另开真实 CLI 专项 |

## 4. WalterAIBuilder 数据来源与覆盖

在工作区及既有验收产物中找到的是合成或跨 Agent 样本。本次用正式 Skill 2.2.0 校验嵌入的 Collector 1.2.0 后采集一份设备可用的 Codex 历史，后续 Upload Only 和重新生成均复用这份文件。

| 字段 | 真实观测 |
| --- | --- |
| 统计区间 | Asia/Shanghai，从 2026-01-01 开始，到 2026-12-25 10:54 截止 |
| 实际有记录的范围 | 2026-01-20 至 2026-12-25 |
| 已观测 Token 小计 | 3,989,243,582，部分覆盖 |
| Sessions / Requests | 687 / Unknown |
| 输入、输出、缓存、推理 Token | Unknown |
| 活跃天数 / 最长连续活跃 | 83 / 15 天 |
| 可识别模型 | 10 个，另有 101,765,177 Tokens 未归属到已知模型 |
| 峰值时段 | 16:00，按 Asia/Shanghai 统计 |

Collector 记录 337 条省略项。保留未知、部分覆盖和未归属信息。月度统计按各月实际可归属的 Token 展示，有 Session 记录的日期可能没有可报告的 Token 小计。

## 5. Demo 快照、路由与确认

在现有报告工具目录保存 [公开展示快照](../app/utils/report/official-demo.ts)。快照与同一 V1 经 `toPersonalLetterData` 映射后的展示字段逐项相等，另保存观测日期范围。快照字段仅含公开别名、统计序列和确认后的寄语。通过现有翻页、火漆信封、详情面板和长图渲染读取，不附有 Owner 数据或第三方账号头像。

- 首页链接指向 `/report/WalterAIBuilder`。无任务参数的 `/report/2026` 继续打开同一公开 Demo。
- `/report/2026?task=…` 及历史版本沿用原私人流程。Walter 路由上的 `task` 或 `version` 查询返回 404。
- 可替换快照文件。将 [精选配置](../app/constants/featured-report.ts) 设为 `null` 可退役命名路由并回到原年份卡片。移除加载项后可删除快照文件。

Walter 已在本轮对话确认公开快照及下面两句寄语。内容原样写入快照。

> Walter，2026 年的这个收尾很实在：你要在本地验证 AI Coding Wrapped，再亲自看看公开示例。
>
> 愿你在 2027 年每次分享项目时，都能从容地跑一遍本地检查，再留几分钟亲自走一遍读者会看到的示例。

## 6. Demo 页面截图

以下证据文件保存在本机验收附件中。

- 桌面 1440 × 930。首页（`01-home.png`） · 信封（`02-desktop-envelope.png`） · 统计（`03-desktop-summary.png`） · 寄语（`04-desktop-letter.png`）
- 移动视口 390 × 844。统计（`05-mobile-summary.png`） · 寄语（`06-mobile-letter.png`）

## 7. 长图下载

- 桌面 Demo 为 1600 × 6424、10,150,019 B。实际下载 PNG（`WalterAIBuilder-2026.png`）
- 移动 Demo 为 1600 × 6424、10,164,000 B。实际下载 PNG（`WalterAIBuilder-2026-mobile.png`）
- 私人 Codex 报告长图为 1600 × 6424，使用隔离测试身份显示。实际下载 PNG（`local-private-codex.png`）

PNG 签名、尺寸和结束块已核验。Demo 下载文件另以 ImageMagick 完整解码。

## 8. 修改文件

| 用途 | 文件 |
| --- | --- |
| 快照与命名路由 | `app/utils/report/official-demo.ts`、`app/constants/featured-report.ts`、`app/pages/report/[year].vue`、`scripts/home/nuxt.config.ts` |
| 覆盖范围展示与导出 | `app/utils/report/letter-data.ts`、`app/utils/report/annual-print.ts`、`app/components/report/LetterReader.vue` |
| 回环测试 Prompt | `app/constants/prompt.ts`、`app/constants/letter-prompt.ts`、`app/composables/usePromptTask.ts`、`app/composables/useLetterPrompt.ts` |
| 回归与交付 | `scripts/wrapped-official-demo.test.ts`、`scripts/home/check-cache.mjs`、本报告 |

## 9. 工程检查

| 检查 | 结果 |
| --- | --- |
| `pnpm run test:unit` | 428 通过，0 失败，0 跳过 |
| `pnpm run lint` | 通过 |
| `pnpm run typecheck` | 通过 |
| `pnpm run build:home` | 通过，74 个 Home 公开资源 |
| `git diff --check` | 通过 |
| `pnpm run registry:check` | 通过，9 个注册组件 |

工程脚本使用锁定依赖。首次运行遇到 pnpm 对现有依赖目录的非交互自检中止，随后按冻结锁文件补齐，并用 `--config.verify-deps-before-run=ignore` 执行脚本，避免每条命令再次触发重装。

## 10. 部署准备

Walter 审阅与确认已完成，快照在候选工作树。正式发布作业可使用既有发布入口重建同一版源码，再按发布流程验收。代码与数据仍在本地，生产迁移、Queue、部署、真实账号登录及生产冒烟均没有在本阶段执行。

**PASS — LOCAL E2E VERIFIED & REAL DEMO READY**
