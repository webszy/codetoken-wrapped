# Stage 07.V.4 统计和 AI 寄语统一审阅

2026-12-25 · 本地业务验收

## 用户流程

登录后，Full Workflow 采集并校验统计，Upload Only 只复用同一对话里已保存的 V1 文件。两种模式都让当前 Agent 用已有上下文起草一封寄语。用户可在同一条回复里查看统计、缺失项、上传目的地、2026 回顾和 2027 展望。

- 选择 Upload Both 后，一次请求提交两项。选择 Upload Stats Only 后，仅发送原始统计文件。
- Edit Letter 和 Regenerate Letter 会重新校验并展示完整审阅。查看本地 JSON、跳过寄语或保持沉默都不会触发提交。
- Keep Local 保留本地文件。Collect Only 继续止于本地采集。
- 缺少寄语的当前 Ready 版本仍可通过 Copy Prompt → Letter Prompts 单独补交。已有寄语不可由这一入口覆盖。
- 只有选定的 Agent 可以为自己对应的报告起草寄语。没有可用寄语时可以只提交统计。私人提交不授权公开分享。

## 提交和保存

Skill 2.3.0 复用 Collector 1.2.0、V1 Schema 和统计规则。公开 Skill 及长 Prompt 共享离线审阅代码。单独寄语和合并提交共用四字段文本校验。合并确认绑定审阅前的统计和寄语各自的 SHA-256。发送前复查两份内容，改动后须重新审阅。

原报告提交接口继续接受原始 V1。合并模式使用同一个报告凭证，一次 POST 发送 `{report,letter}` 并带 `X-Letter-Confirmed: true`。确认头是发送方声明，不能代替身份验证。服务端检查任务、有效期、作者、严格字段、内容和大小。两种模式都受原有队列消息上限约束。

合并消息以任务 ID 和规范化寄语生成稳定的 SHA-256 消息 ID，原始 V1 的回执摘要保持不变。纯统计消息沿用 UUID。首次受理后，同任务无法替换、添加或移除寄语。发送结果不确定时，只有相同内容可以复用原回执。Consumer 重新校验报告和寄语，在同一个 D1 批次提交报告内容、版本、已接收寄语与 Ready 状态。寄语写入失败会回滚整个发布批次。已接收记录不发放新的寄语凭证。无需新增数据库迁移。

## 验收环境与方法

- Node 24.18.0、pnpm 11.24.0、Wrangler 本地模式、独立 D1、迁移 0000–0007、本地主队列和死信队列。测试服务仅监听回环地址，Chrome 拦截所有非本地请求。
- 临时构建副本复用上阶段的隔离身份与回环同源校验。真实业务 API、Worker、Queue、Consumer 和 D1 正常运行。测试域名的 Clerk JS/UI 加载被主动拦截，未验收真实 Clerk 登录。
- 从本地服务获取并校验 Skill、规范、Schema 和内嵌 Collector。正式程序对两种来源各采集一次。Codex 文件 25,000 字节，Grok 文件 10,804 字节，均为部分覆盖。Upload Only 复用相同文件，核对文件摘要和数据库内容。
- Codex CLI 0.177.3 和 Grok CLI 1.0.116 分别在两个场景中按 Skill 起草中文寄语。另用合成摘要验证实际 CLI 审阅回复，四组均完整展示各自的两句原文和六个选项，并等待选择。
- Chrome 从页面复制真实本地 Prompt。采集、CLI 起草、审阅和发送分段执行。测试客户端模拟用户选择，在内存中使用本地凭证执行 Full Workflow 的请求代码或 Upload Only 的 Skill 审阅函数和本地发送逻辑。真实统计仅进入本地服务。没有把凭证或私人统计文件交给模型，也未测试 CLI 在无辅助程序时自行保管凭证并发出请求。

## 本地结果

| 场景 | 提交与保存 | Chrome 阅读 |
| --- | --- | --- |
| Codex Full Workflow | 1 次合并 POST，版本 1 进入 Ready | 开封、翻页、两句原文相符 |
| Grok Full Workflow | 1 次合并 POST，版本 1 进入 Ready | 开封、翻页、两句原文相符 |
| Codex Upload Only | 1 次合并 POST，版本 2 成为当前版本 | 新寄语正确，历史版本 1 仍为原寄语 |
| Grok Upload Only | 1 次合并 POST，版本 2 成为当前版本 | 新寄语正确，历史版本 1 仍为原寄语 |
| 仅上传统计与补寄语 | Codex 版本 3 先单独 Ready，之后用独立入口提交寄语 | 重新打开可读补交的原文 |

“1 次”只计算提交业务内容的 POST。浏览器仍需创建任务并读取进度。测试结束通过管理入口删除两份本地报告，核对报告、统计任务、提交、寄语任务与寄语五张表均无活动记录。

本地证据保存在本次会话的 `stage-074` 目录。包括 `consent.png`，两个产品的 `*-full.png`、`*-upload.png`、`*-history.png`，补寄语截图 `codex-supplement.png` 和四份 `*-review.md`。证据不打入公开构建。

## 工程检查和范围

- `pnpm run test:unit` 通过 438 项，失败和跳过均为 0。新增覆盖确认、错误作者、字段越界、改稿、重试冲突、消息篡改、重复消费、事务回滚、历史版本和独立补交。
- `pnpm run lint`、`pnpm run typecheck`、Worker TypeScript 检查、`pnpm run registry:check`、`pnpm run build:home` 和 `git diff --check` 通过。
- Prompt 与文案涉及 `app/components/PromptBar.vue`、`app/constants/{prompt,prompt-privacy,report-review,letter-review,letter-prompt,collector-integrity}.ts`、`app/content/legal/{privacy,terms}.ts` 和 README。
- Skill 涉及 `scripts/collector/skill-template.md`、`scripts/build-collector.mjs` 和生成的 `public/skill.md`。
- 后端涉及 `scripts/home/{request,upload,consumer}.ts` 和 `scripts/home/letters/bundled.ts`。回归测试见 `scripts/wrapped-{combined,dual-mode,letter-prompt}.test.ts`。
- 工作区另有报告视觉、数字格式、Demo 和相关资源改动，本阶段保留这些改动。未提交、推送或部署，未操作生产 D1、Queue 或 Cron。

后续正式发布须同步更新 Skill、网页和 Worker。旧 Consumer 无法处理合并消息，回滚到旧版前应按现有发布流程停止新提交并确认无在途合并消息。
