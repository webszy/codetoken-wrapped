# Stage 07.2 — Dual-Mode Collection & Report Submission

2026-12-24 UTC · [生产首页](https://wrapped.codetoken.cloud/) · [公开规范](https://wrapped.codetoken.cloud/collector/spec.md) · [V1 Schema](https://wrapped.codetoken.cloud/collector/report-v1.schema.json)

**07.2A 和 07.2B 已合并发布。** 现有 Worker `codetoken-wrapped` 的版本 `72854b28-6638-4fc9-a68b-65b7f4fe562e` 承接 100% 流量。按负责人要求，生产验收只读。真实账号的提交、Queue 投递和 D1 落库待负责人验收。以下数值全部来自隔离合成历史。

## 执行方式

1. 沿用 [07.1](stage-07-1-dynamic-prompt.md) 登录、隐私确认、任务创建与复用。访客与 Dev 只能看到本地采集预览。已登录用户取得有效凭证后，页面展开和复制使用同一个字符串。网站上的隐私确认不会授权上传。
2. 外层 Prompt 固定 2026、所选 Agent 和采集参数，指定 [Skill](https://wrapped.codetoken.cloud/skill.md)、内嵌 Collector、规范和 Schema 四项 SHA-256。资源只允许匿名下载，不跟随重定向。下载、摘要、提取或数据校验失败时停止。不得用切换模式绕过校验。
3. **Script Mode** 优先执行原版 Collector，使用本机时区。本地命令形如 `node --disable-warning=ExperimentalWarning wrapped.mjs --agent codex --year 2026 > report.json`。所有采集步骤保持离线。
4. **Agent Mode** 仅适用于缺少兼容运行环境或确定不支持所选格式的情况。执行者先用已有工具核对资源，再按公开规范和 Schema 独立编写只读的本地程序。无 Node 时也要按字节校验内嵌脚本。官方 Skill 中要求使用原脚本的规则适用于 Script Mode。两种模式只保留一份独立结果，不相加、不互补，不增加模式字段。
5. 本地逐项检查 Draft 7、来源范围、时间、覆盖、警告、各维度对账、隐私和安全整数。没有可用来源、证据不足、无法可靠校验或紧凑 UTF-8 超过 110000 字节时停止。保留原始完整报告，不删减或截断。仅向用户展示模式、来源、时区、用量、会话、请求、活跃天数、缺口、警告和大小。
6. 专属 Prompt 的后半段包括任务 ID、UTC 截止时间、提交地址和单份凭证。先固定已验证文件的 SHA-256，再单独询问是否发送汇总报告。拒绝、沉默、含糊回答均保留本地报告且不发送。字节有变化须重新验证并征得同意。凭证仅用于该任务的 Authorization 请求头，不进入 JSON、命令参数、URL 或日志。
7. 外层 Prompt 包含可独立执行的单次请求函数 `submitApproved(bytes, verifiedHash, yes, credential, validate)`。校验由本地程序提供，必须绑定审核前的真实结果。无 Node 可使用等价的本机 HTTPS 客户端。使用安全输入在内存中传递凭证，工具不能保密时停止。采集程序、公开规范、Skill 和网页都不主动发送报告。

### 任务范围

| 首页 | 参数 | V1 选择 |
| --- | --- | --- |
| All | all | auto，selectedAgentIds 为空，尝试其余四个产品对应的五个 ID |
| Codex | codex | selected，仅 codex |
| Claude | claude-code | selected，仅 claude-code |
| Grok | grok-cli | selected，仅 grok-cli |
| Antigravity | antigravity | selected，antigravity-cli 和 antigravity-ide |

执行者可以是任意有本地文件和程序执行能力的工具。Cursor、Gemini CLI、OpenCode 虽有预留 ID，当前没有官方适配，未扩展来源。Windsurf、Aider 等不能冒用其他 ID。规范前五节记录发现范围、字段来源、累计与增量、缓存和推理子项、父子与流式去重、跨端冲突、时间、字段字典和一致性要求。月和星期分布由 daily 派生。第六节的四组输入和完整输出由官方 Collector 在临时目录生成。

## 统计与无 Node 对照

独立程序使用 Python 3.14.7 标准库，启动参数为 `-I -S`，清空 PATH 和继承的环境变量，HOME 指向临时合成目录，断言无法发现 node。它不加载官方模块，读取 JSONL、合成 SQLite 和限定的 Protobuf 布局，独立完成去重、汇总、当前 Schema 所用关键字校验、时间与分区核对，再从输入重算。外部 Node 测试框架在子进程退出后单独用 Ajv 和项目 V1 校验器复核，并与官方 `collectReport` 比较。固定时钟和时区，仅忽略两套实现各自的 collectorVersion、adapterVersion。

| 合成历史 | 官方 Token | 无 Node Token | 会话 / 请求 / 活跃天 | 核对结果 |
| --- | ---: | ---: | --- | --- |
| Codex 同响应两份 | 120 | 120 | 1 / 1 / 1 | 输入 100，输出 20，缓存读 60、写 10，推理 5 |
| All，Codex 重复与 Claude 流式收尾 | 215 | 215 | 2 / 2 / 2 | 输入 185，输出 30，缓存读 80、写 15，推理 null。整体 success，推理覆盖 partial |
| 一条真实零和一条只有总量的响应 | 7 | 7 | 1 / 2 / 1 | 已知模型计 0，未知模型计 7，汇总细分 null，覆盖 partial |
| 没有安装记录 | null | null | null / null / 0 | not_detected，协议合法，业务层 NO_USABLE_DATA |
| 不认识的 rollout 文件 | null | null | null / null / 0 | unsupported，未伪造用量 |
| 五来源同机，Codex 单选 | 120 | 120 | 1 / 1 / 1 | 主目录与归档副本仅计一次 |
| 同机 Claude 单选 | 95 | 95 | 1 / 1 / 1 | 最终快照独立输入与两项缓存只加一次 |
| 同机 Grok 单选 | 10 | 10 | 1 / 1 / 1 | ACP 已有的完整输入与输出 |
| 同机 Antigravity 双端 | 36 | 36 | 1 / 1 / 1 | 同响应只保留 IDE，未知模型归入未归属 |
| 同机 All | 261 | 261 | 4 / 4 / 2 | 五项尝试，四项纳入，Asia/Shanghai 最活跃小时为 9 |

额外输入包含私有标记与不一致总量。敏感标记没有进入报告或队列，矛盾输入未生成可发送的报告。这套独立实现只验证上述布局。旧版累计快照、压缩日志、WAL、其他时区和版本的更多分支仍以现有官方回归为依据，未宣称独立实现对所有用户历史等价。

### 第三方执行验证

用 Grok Build 执行首页 Codex 本地预览 Prompt。隔离目录只有预先取得的公开文件、预览文本及合成历史，无任务凭证。指定 UTC 和固定采集时间，模拟 Node 不可用，只允许已有 Python 标准库。Grok Build 校验了 Skill、内嵌 Collector、规范与 Schema 的摘要，并自行编写采集和校验程序。这里验证的是执行者与来源可以不同。实际清空 PATH 的测试见上表。

首次文件编辑工具无响应，取消该次调用后从原始编辑请求还原临时程序。隔离复跑时程序因将正文中的 Codex 标题识别为样例而报 `SPEC_EXAMPLES`，没有生成可提交文件。限定到第六节后，三组公开 Codex 样例通过。另用一组未列入规范的输入做对照。

| 指标 | 官方 Collector | Grok Build 程序 |
| --- | ---: | ---: |
| 总量（去掉一个重复响应） | 600 | 600 |
| 输入 / 输出 | 500 / 100 | 500 / 100 |
| 缓存读 / 写 / 推理 | 300 / 50 / 25 | 300 / 50 / 25 |
| 会话 / 请求 / 模型 | 1 / 2 / 2 | 1 / 2 / 2 |
| 活跃天 / 最长连续天 | 2 / 2 | 2 / 2 |
| 峰值日期 / 当日用量 / 最活跃小时 | 1 月 2 日 / 360 / 01 时 | 1 月 2 日 / 360 / 01 时 |

Grok Build 自行修正并复测通过。实际生成 2988 字节，覆盖 success，零警告。项目的 `validateReport` 和提交前 `normalize` 均通过。去掉两项实现版本号后，对象与官方结果完全一致。此项验证覆盖 Codex 的明细 JSONL 和本地预览流程，未向第三方提供账号或专属提交凭证。

## 提交与恢复

唯一目标为 `POST https://wrapped.codetoken.cloud/api/report-tasks/{taskId}/submit`，使用 `Authorization: Bearer <submissionToken>`、`Content-Type: application/json` 和原始 V1 字节。禁止重定向、Cookie、压缩、额外封装及任何 Clerk 凭据。服务端二次校验并限制完整 Queue 消息不超过 120000 字节。

- 仅接受 202、success=true、taskId 相符且状态合法的响应。queued 或 processing 只表示接收或处理，ready 才代表持久化。
- 超时、投递结果不明、409 DISPATCH_PENDING / TASK_CONFLICT、429、503 遵循 Retry-After，缺失时等 30 秒。在凭证有效期内最多额外尝试两次，始终使用原任务和同一份已同意的字节。
- 到期、401、内容冲突、任务失败、结构或范围错误等停止并保留文件。重签、取消和新建只能由用户在站点明确选择。原摘要预留及已生成的当前版本仍受 [06.F](stage-06-f-backend-reliability-fixes.md) 保护。

**隔离实测通过。** 从专属 Prompt 中提取实际函数并执行，只替换网络传输，使用正式 `upload` 处理器、内存 SQLite、模拟 Queue 和真实消费函数。两种模式各取一份 Codex 报告。拒绝、超限、文件变化、范围错误、缺失数据、非法字段、对账失败、过期均为零请求。正常请求与同内容重放均为 queued，每份仅产生一条队列消息，消费后数据库报告与原对象一致，重放返回 ready。现有回归还覆盖投递不明、摘要冲突、重签、旧消息、失败恢复和版本顺序。测试没有向生产提交接口发送合成或个人数据。

## 自动化与正式站只读检查

| 验收 | 结果 |
| --- | --- |
| 全量 pnpm test:unit | 326/326，无跳过 |
| pnpm test:wrapped、pnpm test:collector | 106/106、60/60，计入全量 |
| 07.2 专项 | 8/8，计入 Wrapped，另更新五种选择的动态复制断言 |
| 类型、Lint 和注册表 | 根项目、Collector、Worker、独立 Nuxt server / node、ESLint 和 7 个注册组件通过 |
| 构建、Wrangler dry-run 和发布 | 56 个公开文件。沿用 wrangler.home.jsonc、--keep-vars、原 D1、主队列、死信消费者、限流和每十分钟 Cron。未执行迁移 |
| pnpm check:skill:http --production --home | 规范 35026 字节、Schema 18108 字节，均为 HTTP 200，摘要及首页引用一致。Skill、内嵌脚本、Demo、信封、两个前端包及排除路由通过。匿名任务 GET 返回 401，首页与私有响应均为 private, no-store |
| 真实生产提交及持久化 | 待负责人验收。本轮未使用账号、生产业务 POST、生产 D1 写操作、故障注入或压测 |

## 完整性

| 文件 | 修改前 SHA-256 | 修改后 SHA-256 |
| --- | --- | --- |
| public/skill.md | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` |
| public/collector/wrapped.mjs | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| shared/wrapped/report-v1.schema.json | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |

新增公开规范 SHA-256 为 `8359949ac0d01f604c1f4dea1f335ac1756ff580ac408645983f350d861b86d9`。公开 Schema 是原件的逐字节副本。保留项目内旧 Codex v0.1 的 schema.json，避免误用。

## 本阶段文件

| 文件 | 用途 |
| --- | --- |
| [public/collector/spec.md](../public/collector/spec.md)、[report-v1.schema.json](../public/collector/report-v1.schema.json) | 公开规则、合成示例与 V1 副本 |
| [scripts/collection-spec.mjs](../scripts/collection-spec.mjs)、[collection-integrity.ts](../app/constants/collection-integrity.ts) | 生成并核对示例、Schema 副本和摘要 |
| [prompt.ts](../app/constants/prompt.ts)、[prompt-privacy.ts](../app/constants/prompt-privacy.ts) | 双模式、外层授权和请求步骤，切换已有生产隐私说明文案 |
| [package.json](../package.json)、[prepare.mjs](../scripts/home/prepare.mjs)、[check-skill-http.mjs](../scripts/check-skill-http.mjs) | 构建前一致性校验、公开资源白名单和生产只读校验 |
| [agent-mode.py](../scripts/fixtures/wrapped/agent-mode.py)、[wrapped-dual-mode.test.ts](../scripts/wrapped-dual-mode.test.ts)、[wrapped-prompt.test.ts](../scripts/wrapped-prompt.test.ts) | 独立合成采集程序、双模式验收、动态复制回归 |
| [README.md](../README.md)、[本报告](stage-07.2-dual-mode-collection-report.md) | 操作和验收记录 |

保留工作区中 07.1 既有未提交改动。未更改官方采集实现、数据协议、数据库、Queue 配置、报告界面或动画。未开发寄语、分享、点赞、排行榜或支付。

## 验收边界

后端可以检查协议结构和可对账的数值，无法证明本机数据真实、全部历史已覆盖或执行者实际完成了用户确认。外层 Prompt 的批准和重试步骤依赖执行者遵守指令。只应把专属 Prompt 交给可信、能够保护凭证和隔离本地内容的执行环境。没有使用真实个人历史。07.1 的生产剪贴板、双账号隔离和会话失效未在本轮补验。

### 负责人生产验收路径

1. 用测试账号在首页选择来源并复制专属 Prompt。核对展开内容和剪贴板一致，任务 ID 与提交路径相符，截止时间仍有效。请勿分享凭证、网络响应或完整 Prompt。
2. 在可信的执行环境中核对本地摘要。先拒绝，确认文件保留且没有提交请求。若要继续，重新验证该文件，核对摘要，再明确同意发送。超过有效期时需回到网站自行重签。
3. 使用同一账号查询 `GET /api/report-tasks/{taskId}`。记录状态，不记录凭证。若最初为 queued 或 processing，等待消费后确认 ready。报告页面仍为演示数据，不能用它判断提交是否成功。
