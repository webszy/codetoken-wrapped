# Stage 07.3 — Unified Skill & Multi-Agent Letters

2026-12-24 UTC · [生产首页](https://wrapped.codetoken.cloud/) · [Skill 2.0.0](https://wrapped.codetoken.cloud/skill.md) · [独立采集规范](https://wrapped.codetoken.cloud/collector/spec.md) · [V1 Schema](https://wrapped.codetoken.cloud/collector/report-v1.schema.json)

**已发布。** 现有 Worker `codetoken-wrapped` 从 `72854b28-6638-4fc9-a68b-65b7f4fe562e` 更新到 `25e8454c-ecea-4b49-8095-e4f64c89c9ec`，Wrangler 回读新版本承接 100% 流量。生产业务验收仅执行匿名 GET。报告和四份寄语的写入、消费、回读均在隔离环境完成。

## 如何领取寄语

1. 在正式首页选择来源，登录并复制 Report Prompt。采集完成后查看摘要，另行确认是否提交。`queued` 和 `processing` 仍在处理，`ready` 表示统计已保存。
2. 打开首页 **Copy Prompt → Letter Prompts**。此入口位于原确认弹窗内，无需再建统计任务。同页有已知任务时会预填并检查。刷新后可输入 Report Prompt 的 Task ID，再点 **Check report**。只填任务 UUID，切勿粘贴凭证或整段 Prompt。
3. 站点用登录态核对当前就绪版本，从服务端返回的实际产品中选择一位作者。点击 **Copy letter prompt**，只交给该产品。可以点击 **Other authors** 再选其他作者，或直接关闭。领取和关闭不影响报告。
4. 作者完整展示两句，用户可以修改、重写、跳过或确认。每次修改均须再次审阅。提交后可再次检查，只有 `received` 表示该封寄语已入库。批准私下提交不代表同意公开。
5. 凭证有效期 30 分钟。弹窗关闭、切换账号或来源、页面离开、凭证过期会清除寄语 Prompt。剪贴板由用户管理。重新领取时注意重签会作废旧凭证，替换待处理寄语还会撤销原投递。已经收到的寄语不能替换。

发布前复制的旧 Prompt 绑定旧 Skill 摘要。若尚未执行，完整性校验会按设计停止。需刷新首页，重新获取匹配新版的 Prompt，不能跳过摘要校验。若已有在途任务，应先查状态，避免重复创建。

## Skill 和两类 Prompt

- [模板](../scripts/collector/skill-template.md) 根据外层任务选择统计或寄语。统计优先使用 Collector 1.1.0。缺少兼容 Node 或已确认格式不支持时，可在本机用已有工具独立实现全部选定来源。校验失败立即停止，禁止混合或估算。字段字典、去重、时间窗口、Token、覆盖、隐私和四组完整合成输入输出均取自[同一规范](../public/collector/spec.md)。
- [构建脚本](../scripts/build-collector.mjs) 将规范标题降一级后嵌入 Skill，保留原公开地址和原字节。`pnpm collection:spec` 重新生成样例、协议副本、摘要与 Skill。构建校验生成物，提取唯一 JavaScript 块逐字节比较，还会创建临时的两类 Prompt，检查真实 URL、版本、摘要和凭证隔离。发布目录检查寄语客户端和两类明文凭证模式。
- [Report Prompt](../app/constants/prompt.ts) 只负责统计，沿用 110000 字节限制、独立确认与原接口。接收后指引用户回站领取寄语。统计凭证不会交给其他作者。访客预览和 Dev 仍只执行本地统计。
- [Letter Prompt](../app/constants/letter-prompt.ts) 注入报告 ID、版本、产品、寄语任务 ID、凭证代次、专属凭证、截止时间、Skill URL、摘要及正式提交地址。只读取已校验 Skill 的介绍与寄语部分，无需运行 Collector。按执行环境独立确认身份，身份不明或产品不符立即停止。禁止代写、启动其他 Agent、扫描聊天记录、记忆或项目目录。
- 每封寄语仅用已有上下文和用户自己的语言写两句。第一句回顾 2026，第二句展望 2027。缺少记忆时诚实说明视角有限，不虚构陪伴。禁止标题、署名、日期行、附言、项目或隐私细节。正文只含 `agent`、`language`、`retrospective`、`outlook`。语言采用接口允许的语言、文字系统及地区组合，最长 35 字符。两句各不超过 200 个 Unicode 码点，总计不超过 4096 个 UTF-8 字节。
- [登录态业务逻辑](../app/composables/useLetterPrompt.ts) 仅保留槽位元数据。收到的其他作者正文不会传入 Prompt，也不批量领证。每次只持有一份寄语 Prompt。校验返回的报告、版本、产品、任务、代次和有效期。重复创建返回的元数据不能用于生成凭证。
- [复制弹窗](../app/components/PromptBar.vue)、[登录隐私说明](../app/components/auth/LoginModal.vue)和[共享文案](../app/constants/prompt-privacy.ts) 分别说明统计与可选寄语的内容和授权。未增加收集页、寄语展示页、轮询或信封解锁。

## 复用接口与恢复

| 调用者 | 请求 | 约束 |
| --- | --- | --- |
| 统计外层 Prompt | `POST /api/report-tasks/{taskId}/submit` | 使用统计凭证 `ctw1_`，只发送已确认 V1 |
| 登录网站 | `GET /api/report-tasks/{taskId}` | 确认 2026、ready、isCurrent，取得报告 ID 和版本 |
| 登录网站 | `GET /api/reports/{reportId}/letters` | 版本须匹配。以已持久化的 includedAgentIds 为准。codex、claude-code、grok-cli 分别对应 codex、claude、grok。两种 Antigravity 来源共用 antigravity。没有 all 寄语 |
| 登录网站 | `POST /api/reports/{reportId}/letter-tasks` | 用户逐个选择产品，发送 version 和 agent。201 首次签发，200 复用时不重放原凭证 |
| 登录网站 | `POST /api/letter-tasks/{taskId}/reissue` | 明确重签，提交当前 tokenVersion。已有预留时只允许重试原文 |
| 登录网站 | `POST /api/letter-tasks/{taskId}/replace` | 用户明确选择替换可恢复的投递，核对 tokenVersion，旧消息失效 |
| 寄语外层 Prompt | `POST /api/letter-tasks/{taskId}/submit` | 限 `https://wrapped.codetoken.cloud`，独立 `ctl1_` Bearer，`Content-Type: application/json` 和 `X-Letter-Confirmed: true`。无 Cookie、重定向或其他正文 |

寄语客户端在审阅前固定字节和 SHA-256。拒绝、无明确批准、字节改变、作者不符、非法语言、敏感内容、超限和过期均停止。只有任务 ID 相符且状态合法的 202 才视作接收。网络结果不明、409 DISPATCH_PENDING 或 TASK_CONFLICT、429 和 503 按 Retry-After 等待，缺省 30 秒，最多追加两次原样重试。过期、无权限、内容冲突和失败返回网站处理。Agent 不签发、替换或创建版本。沿用 [06.4](stage-06-4-multi-agent-letters.md) 和 [06.F](stage-06-f-backend-reliability-fixes.md) 的服务端校验、Queue、死信、D1 事务和版本保护。

## 校验与验收

| 文件 | 之前 SHA-256 | 发布后 SHA-256 |
| --- | --- | --- |
| public/skill.md | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` | `11794a1c375a10df4cc2fac1218d2ba65c221503be1643c4dfa7491dd9839f39` |
| public/collector/wrapped.mjs | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| shared/wrapped/report-v1.schema.json | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |

| 验收项 | 结果 |
| --- | --- |
| 全量自动化 | `pnpm test:unit` 332/332，无跳过。Wrapped 112/112、Collector 60/60，均计入全量 |
| 新增[寄语测试](../scripts/wrapped-letter-prompt.test.ts) | 6/6。执行实际 Prompt 内的请求函数，替换网络传输，连接正式拥有者服务、上传处理器、模拟 Queue、真实消费函数及内存 SQLite |
| 双模式 | Script Mode 提取与校验通过。空 PATH 下的 Python 独立统计与官方实现继续一致，五来源去重后 261 Token。统计接受、重放和消费回归通过 |
| 四个作者 | 五个来源合并为四个产品，分别获得不同凭证。重复投递每份只入队一次，回读从 0/4 到 4/4，中英文合成正文逐字相同。少信时报告仍可用 |
| 隔离及恢复 | 拒绝、跳过、修改、身份不符和无效内容均零提交。重签和切换报告版本后旧凭证均返回 401。投递不明后更换代次，迟到消息未写入，替换内容成功 |
| 项目检查 | 根项目、Collector、Worker、独立 Nuxt server 和 node 类型检查通过。ESLint、7 项组件注册表、`pnpm build:home` 及 Wrangler dry-run 通过 |
| 生产只读 | 首次回读 Skill 字节不符，检查立即失败。随后原 URL 和带查询参数的 GET 均为新摘要，整套 `pnpm check:skill:http --production --home` 重跑通过。未放宽任何校验 |
| 生产资源 | Skill 169783 字节，规范 35026 字节，V1 18108 字节。首页、两份前端包、Demo 和信封资源与构建一致。匿名查询统计任务和寄语均为 401，带 private, no-store |

### 实际 Agent 与未验证事项

本次由实际 Codex 会话以合成任务离线执行 Letter Prompt 的写作与拒绝路径。使用与线上摘要一致的 Skill，依据当前对话起草中文两句，另模拟没有过往记忆的英文两句。中文为 35、27 个码点，共 238 字节。英文为 82、80 个码点，共 229 字节。两份均通过现有 `parseLetter` 校验。未授权提交，实际函数均返回 DECLINED，请求数为零。没有保存草稿正文、搜索个人历史或启动其他 Agent。

其余产品的身份和内容使用合成用例，未声称实机代写。未在生产登录、操作系统剪贴板、签发或重签任务、提交正文、验证真实 Queue 和 D1 写入。真实账号流程由负责人验收。服务端能核对槽位、凭证、结构和部分内容规则，无法独立证明实际作者、真实记忆、完整语义隐私或用户是否亲自确认。使用者需要信任执行环境并审阅最终两句。

未修改统计协议、官方采集器、后端服务、数据库结构、Queue 配置、报告展示或动画。未进入 07.4。
