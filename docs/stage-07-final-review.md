# Stage 07 Final End-to-End Review

## 1. Executive Summary

**本地候选版本验收为 FAIL。可以进入 07.F 修复，暂不具备进入 07.V 生产切换的条件。** 四种产品的报告、版本、分享标识及寄语隔离通过。首次 Review 的 P1 来源问题 F01 已用原反例在接收端和消费端验证关闭。用户确认后改动统计文件会使原授权失效。普通删除能清除所有版本，迟到的统计、寄语和死信均不能恢复旧正文。

影响发布决定的两个新发现是：旧报告的重新生成请求与删除并发时可以创建一个新报告并签发凭证；历史正文与原回执摘要不一致时，迁移可以通过，拥有者打开报告才发现错误。另有删除恢复队列的公平性、Legacy 在途任务展示、迁移扫描成本及隐私说明问题。见第 18 节。根构建和标准 lint 均在干净安装后复现失败。

| 验收项 | 状态 | 本轮证据 |
|---|---|---|
| 单 Agent 数据模型、正常历史迁移、F01、提交授权、06.F | PASS | 实际服务函数、隔离 SQLite、真实本地 workerd/D1、离线双模式及生成的 Prompt |
| 基础删除、旧消息重投、同产品重新生成与删除交错、异常清理 | FAIL | 前两项通过，后两项存在 F11、F12 |
| 用户侧主流程 | PASS | 真实 Chrome 页面、动画、下载，私有 API 使用合成响应。503 恢复及 Legacy 多任务发现另列失败 |
| 工程门禁 | FAIL | 单元 381/381、专用构建及 Wrangler dry-run 通过；根构建 F08、标准 lint F09 失败 |
| 现网只读基线 | PASS | 匿名 GET 和 Cloudflare 配置元数据。线上仍为旧 Worker、旧 Skill 和 0003 数据库 |
| 候选版生产闭环 | BLOCKED | 本轮授权为只读，未向生产提交、投递、迁移、删除或部署 |

**审查对象。** 2026-12-24 UTC，macOS Darwin arm64，Node 24.18.0、npm 12.2.0、干净安装使用项目固定的 pnpm 11.24.0，Nuxt 4.5.2、Nitro 2.13.4、Wrangler 4.114.0。分支 main，HEAD 为 `5eada8678d2e0a26cc9b3c6cd36c5f7b6cfe2671`。报告写入前有 62 个已跟踪修改、21 个未跟踪文件，无暂存修改。候选包括 R.1–R.3、法律页、首页及发布资源准备等工作树改动。按 Git 已跟踪及非忽略的未跟踪文件，逐路径排序后汇总“路径、NUL、内容 SHA-256 原始字节”，397 个文件的 SHA-256 为 `71d54b27932d4db66f1a8d0a6535a385aaea6bdfce88a3af96a9abfd3f91f276`。该指纹不包含本报告。此次 Review 只新增本文件。

通过 CodeGraph CLI 定位调用链，再逐项核对实际工作树、契约和测试。输入包括 07.1–07.7、06.F、06.V、07.L.1、三份 R 系列开发报告及上次 Review。以下 PASS 只涵盖注明的环境；各测试组有交集。[第一次 Review](./stage-07-end-to-end-review.md) · [R.1](./stage-07.R.1-single-agent-report-architecture-report.md) · [R.2](./stage-07.R.2-single-agent-skill-prompt-report.md) · [R.3](./stage-07.R.3-multi-report-management-deletion-report.md)

## 2. Previous Findings F01–F10

| 原问题 | 追踪结论 | 候选验收 | 本轮复查 |
|---|---|---|---|
| F01 · P1 · 来源范围 | RESOLVED | PASS | 旧 All 的 2、8 来源均在 Worker 返回 422，已有预留的同类消息也未能持久化。5 来源正常完成。单产品及 Antigravity 缺行另验。见第 5 节 |
| F02 · P2 · 历史内部扫描 | RESOLVED | PASS | 实际 SQL 计划以 submissions_report_version 按 report_id 和版本先取至多 11 行，外层只扫描已取的一页。概览以一个查询连接两个任务指针。迁移本身的扫描另记 F15 |
| F03 · P2 · 弱网打断阅读 | UNRESOLVED | FAIL | Chrome 已在第二页 Your Coding Habits，回前台复核返回一次 503，reading 变为 false。服务恢复后重开回到第一页 Your 2026。`useEnvelopeTask.ts:155–189` 对可重试错误仍调用 onLock |
| F04 · P2 · 哈希资源缓存 | UNRESOLVED | FAIL | 专用构建生成的 _headers 含一年 immutable，实际发布目录 dist/home 缺少该文件。线上抽取首页引用的 L11ghDuR.js，返回 200 和 public, max-age=0, must-revalidate。见 `scripts/home/prepare.mjs:44` |
| F05 · P2 · 隐私承诺过宽 | RESOLVED | PASS | 复制弹窗列出统计提交排除项，独立说明 Coding Agent 的遥测、会话及云处理；两类 Prompt 标注批准范围；候选 /privacy 可打开。删除入口的说明另记 F16 |
| F06 · P2 · Owner 正文限制过晚 | UNRESOLVED | FAIL | `scripts/home/server/services/endpoint.ts:37–56` 先检查声明长度，再 readRawBody 读完、检查实际 1,024 字节并解析，之后才执行用户写限流。新增 DELETE 共用该顺序。结论来自控制流，未向生产发送异常正文 |
| F07 · P3 · 加载时误报失败 | UNRESOLVED | FAIL | 对概览的合成成功响应延迟 750 ms，1366 和 390 px 的 role=status 均先出现 “Could not load your reports”，随后正常显示报告。见 `PromptBar.vue:480`、`ui/AsyncState.vue:26` |
| F08 · P2 · 根构建 | UNRESOLVED | FAIL | 既有工作区的 Nitro SSR 无法解析 shared/wrapped/time.ts；干净安装后无法解析 accounting.ts，均报 externals are not allowed。专用构建单列 PASS |
| F09 · P3 · 标准 lint | UNRESOLVED | FAIL | 工作区 npm run lint 及干净锁文件安装后的 pnpm run lint 均报 eslint: command not found。package.json 的 lint 引用 eslint，项目未直接声明它 |
| F10 · P2 · 多标签重复轮询 | UNRESOLVED | FAIL | 两个同源、同时可见的真实 Chrome 页面打开同一合成 queued 任务，各自发 2 次状态 GET（首读后观测 6.6 秒），共 4 次。Web Lock 串行化读取，未共享结果。管理面板本身没有四产品常驻轮询 |

## 3. Single-Agent Architecture

**PASS。** 0004 以唯一索引 `reports_owner_year_agent(clerk_user_id,year,agent)` 替换旧 owner/year 索引。归属字段受 CHECK 和不可变触发器约束。业务入口只接受四个产品，旧综合报告使用内部 legacy。活跃任务另有按报告及 Agent 的部分唯一索引。默认 is_public=0。

建立四种产品并逆序消费，得到 4 个 Report ID、4 个 Share ID、各自报告内版本 1。六次同 Agent 并发创建只留下一个逻辑报告、一个活跃任务和一次新凭证签发。跨产品凭证、跨报告正文、寄语和错配版本均无法读写。实际创建 SQL 使用 owner/year/agent；概览的 owner/year 返回有界列表；旧客户端未传列表视图且有多份报告时返回 409。其余私人读取按拥有者、Report ID、任务及版本定位。[创建服务](../scripts/home/server/services/report-tasks.ts) · [概览与历史](../scripts/home/server/services/report-access.ts) · [架构回归](../scripts/wrapped-single-agent-migration.test.ts)

## 4. Migration & Legacy Compatibility

| 隔离场景 | 状态 | 结果 |
|---|---|---|
| 新建本地 D1 | PASS | 通过 Wrangler --local 对全新 /tmp 持久化目录执行 0000–0005；Drizzle snapshot/journal 检查通过 |
| 已有单 Agent / 有 All 的报告 | PASS | 两组分别比较六张表的全部原字段。每组 1 份报告、3 个统计任务、3 条 intent、3 条提交、2 个寄语任务、1 封已保存寄语。Report ID、Share ID、可见性、原版本 5/9、当前 9、原正文、凭证代次、回执、消息及寄语关联一致 |
| 混合 Agent 版本、单任务标签与正文来源矛盾、空草稿 | PASS | 分类为归档 legacy，后续产品报告独立创建。确属单 Agent 的记录沿用原 ID。未拆分或重算统计。已有 Legacy 可读、可查历史、可整份删除，公开入口拒绝新 All/Legacy |
| 在途统计、寄语、旧队列载荷 | PASS | 升级后原消息可按原任务完成，保留寄语的原版本。旧凭证提交到新任务返回拒绝。复合外键、原触发器语义、现行版本指针和唯一索引有正反向用例 |
| 真实旧处理器的重复提交回执 | PASS | 从 HEAD 取 0003 生产者，在隔离库对同一 All 任务提交相同字节两次，得到一个回执、一条消息。升级后逐字段比对回执；候选 Consumer 两次收到原消息均 ack；原凭证相同内容重投返回 ready，仍只有一个已保存版本 |
| 损坏当前指针 | PASS | 预检中止并整体回滚，未留下新的归属列或业务变更 |
| 既有正文语法合法但摘要不符 | FAIL | 0004 和 0005 均通过，候选读正文时报告 INVALID_STORED_REPORT。F14 |
| 同一 Legacy 有多个旧任务进行中 | FAIL | 数据保留，概览只展示一个。F13 |

R.1 的历史生产盘点记录了 3 份报告，均包含 All。本轮只回读了线上迁移登记，未重新检查用户正文或业务行。实际切换仍需新鲜的聚合预检结果。[0004](../scripts/home/drizzle/0004_single_agent_reports.sql) · [0005](../scripts/home/drizzle/0005_report_deletion.sql)

## 5. Skill & Prompt

**PASS。** 公开 Skill 2.1.0、内嵌 Collector 1.2.0、规范 1.1.0 与两类 Prompt 的版本及摘要匹配。正文生成器比对实际脚本，已签发 Prompt 在显示与复制前检查相同内容及有效期。旧 Prompt 的固定摘要与候选 Skill 不同，完整性失败须重新领取。每次采集必须有明确的产品参数，缺失、未知和 all 均拒绝。Agent Mode 的规范同样限定获选目录。

| 项目 | 本地 SHA-256 |
|---|---|
| Skill | `57c231f1a6784fa1248c0cb18b20d6c415a26787d0df6f4090fc889825e21d09` |
| 内嵌及源 Collector | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| 公开统计规范 | `4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447` |
| V1，含 git show 87ec613 的 04.2 基线 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |

F01 的反例都通过通用 V1，再由业务校验裁决。旧 All 有 2 行或 8 行时，入口返回 SCOPE_MISMATCH 且没有新增预留；对既有预留独立消费，无法发布或更新指针。完整 5 行的真实既有任务返回 202，消费后 ready。Antigravity 缺 IDE 行拒绝，IDE 明确标为 not_detected 且 CLI 有可靠观测则通过。接收、消费各自检查任务绑定、模式、选择集合、覆盖、发现、纳入、Agent 和模型归属。已经保存的旧正文只读，匹配的终态回执可以重放。这里验证客户端所声明的业务范围；原始历史的真实性仍由客户端决定。[范围校验](../scripts/home/submission.ts) · [两端反例](../scripts/wrapped-single-agent-scope.test.ts)

## 6. Collection & Data Accuracy

**PASS，限合成向量和仓库覆盖的上游格式。** 在同一组历史上分别运行官方脚本与无 Node 的独立 Python 程序，比对完整 V1 统计及覆盖，忽略实现版本标记。Codex、Claude Code、Grok Build、Antigravity 分别为 120、95、10、36 tokens。Antigravity CLI/IDE 两行覆盖，重复导入只计一次。对照涉及缓存、推理、请求、会话、日期及小时分布、模型、未知与实测零值；空采集在提交前被挡住。

另用官方入口只读合成目录，得到 Codex 总量 120，输入 100、输出 20、缓存读取 60、缓存创建 10、推理 5，1 个会话、1 次请求。浏览器个人信纸和详情实际显示 120。没有用用户私有历史作样本。不同真实产品在未知日志格式上自主编写新程序的正确率为 **NOT VERIFIED**。[双模式对照](../scripts/wrapped-dual-mode.test.ts) · [适配器选择](../scripts/collector/dispatch.ts)

## 7. Submission Review & Consent

**PASS，实测生成 Prompt 中的发送函数。** 两种模式的审阅都从已校验文件产生摘要，含产品、模式、年份、时区、Token 明细、请求与会话、活跃天数、连续天数、覆盖及警告、字节数和固定 HTTPS 目标。null 显示 Unknown，零保留。可打开完整本地 JSON。拒绝、查看、未明确回答、超限、过期的测试均为零提交请求。

独立实验在审阅后**实际改写磁盘上的文件**，只改变合法的生成时间；重读后携旧摘要及肯定答复得到 CHANGED，网络发送计数仍为 0。对新文件重新校验、展示、确认后，捕获的请求字节与新文件完全相同。首页隐私确认只允许准备任务。浏览器站点、发送函数和服务端都无法独立证明第三方 Agent 确实向真人展示过内容。真实产品交互单列 **NOT VERIFIED**。[Report Prompt](../app/constants/prompt.ts) · [确认回归](../scripts/wrapped-dual-mode.test.ts)

## 8. AI Letter Review

**PASS。** 独立 Letter Prompt 只为拥有者的已保存当前版本和对应产品签发。一封包括用户语言的一句 2026 回顾及一句 2027 展望，每句最多 200 个 Unicode 码点。可使用已知项目和经历；指令禁止额外调查记忆或冒充其他产品。真实性及作者身份属于运行方约束。

回归运行各产品的发送函数、上传处理器、Consumer 并回读，最终文字逐字相同。用户修改任一句或重写后须重新校验、显示两句并确认，原摘要拒绝；跳过无请求，统计报告仍可读。上传正文白名单为 agent、language、retrospective、outlook。新版本有自己的槽，历史版本只读，已收到的信不能重复创建。统计凭证无法签发寄语权。保存和日后公开分别授权。[Letter Prompt](../app/constants/letter-prompt.ts) · [四产品逐字对照](../scripts/wrapped-letter-prompt.test.ts)

## 9. Multi-Report Management

**PASS，四种产品槽位。** 管理面板发送一次 GET /api/reports/overview，带 X-Report-View: list。打开不创建任务、不重签、不加载正文。按实际服务数据绑定尚未创建、等待上传、过期、进行中、失败及已保存状态。新任务处理中仍能访问原版本。History 按所选 Report ID 加载；阅读链接固定 task 和底层 version，显示报告内序号。换账号中止旧请求、清空面板及内存凭证。

1366、390 px 的隔离管理流程均展示四种产品并单列 Legacy。打开概览、点击 History、返回概览共两次概览 GET、一页历史，零创建；显示版本 1，链接指向底层版本 7。取消删除为零写入，确认发送一次绑定到选定 ID 的 DELETE，兄弟报告仍可见。此处账号和 HTTP 响应为合成。**FAIL** 包括 Legacy 同时有多个在途任务时的可发现性 F13。[管理 composable](../app/composables/useReportAccess.ts) · [管理面板](../app/components/PromptBar.vue)

## 10. Report Deletion & Race Conditions

| 场景 | 状态 | 实际结果 |
|---|---|---|
| 二次确认、拥有者、同源和限流 | PASS | 先确认框再请求。缺 Session 401、外账号 404、跨源 403、超写额度 429、未确认 400。路由接受 Clerk session_token；统计和寄语凭证不能删除 |
| Consumer 先完成 | PASS | 18 个版本均已保存统计及寄语，另有一个等待任务。删除后六张业务表中相应数据均清除，外键检查通过。其他 Agent、其他用户、其他年度及账号保留 |
| 删除先取得标记 / 正在最终消费 | PASS | 按 owner、年度、Report ID 提交 deleting，清 current_version 和可见性。两种 Consumer 在 processing 和最终事务之间插入删除，无法持久化。重新创建后，旧消息及 DLQ 重投无法污染新报告 |
| 删除与上传、换签、DLQ、Cron 交错 | PASS | 分别暂停统计及寄语的 Queue send，在已预留、尚未收到发送确认时删除，再放行；两个上传均返回 401，迟到消息处理后业务报告数仍为 0。重签统计、重签寄语、死信和 Cron 分别与删除并发，六表对目标均为空，退役标识各保留一条 |
| 分批删除、重复请求、故障恢复 | PASS，限可恢复的单项故障 | 状态标记先提交，每批最多 16 个任务及关联项，D1 batch 原子删除。真实 workerd/D1 中断该批后仍有 19 个任务、读取及写入已封锁；重试剩 3，恢复后 0。202 表示待继续，200 才表示结束；重复操作只针对旧 ID |
| 正在删除时创建；旧重新生成请求跨过清理提交点 | FAIL | 标记存在时不能创建替代报告。已发出的产品级重新生成请求若在最后清理之后取得事务，可签发新报告的凭证，F11 |
| 多份待删除报告，其中前几份持续出错 | FAIL | 固定选取前五个 ID 会使后续健康报告长期得不到后台清理，F12 |

删除触及统计任务、report_submissions（含正文、回执和版本）、report_intents、letter_tasks、report_letters、reports；retired_report_ids 仅登记两种退役标识。旧权限随原业务行一起失效。已下载的 PNG 仍在用户设备。平台队列和数据库备份另见第 17 节。[删除事务](../scripts/home/report-deletion.ts) · [竞态回归](../scripts/wrapped-report-deletion.test.ts)

## 11. Version & Share ID

**PASS。** 同 Agent 重新生成保留 Report ID 和 Share ID；其他产品独立。只有同一报告内意图较新的成功版本才能推进 current_version。较早任务迟到，即使底层版本号更大也只进入历史；新任务失败时保留原有效版本。历史正文、寄语按 report、task、version 一起读。删除后旧业务链接无法解析原报告，库拒绝重新分配已退役 Report ID 或 Share ID；主动重新创建取得两个新 ID。公开分享路由尚未实现，其实际访问体验为 **NOT VERIFIED**。[发布事务](../scripts/home/consumer.ts) · [私人正文](../scripts/home/server/services/report-body.ts) · [版本测试](../scripts/wrapped-report-access.test.ts)

## 12. UI & Animation

| 项目 | 状态 | 证据 |
|---|---|---|
| 排队封印 → Ready 复核 → 私人数据页 | PASS | 1440、390 px Chrome 使用受控私有 API；排队不可拆，消费就绪后复核，再显示指定任务的 120 tokens 和详情 |
| 页数、签名、印章和翻页 | PASS | 390 px 预览分别为 2、3、4 张内容页再结束。无寄语无占位；单封为第三页；多封保留 Legacy 展示能力。个人路径桌面首封实际完整播放约 16.9 秒，普通翻回再进不重播；Replay 可回到封印。逐帧印章外观未做像素比对 |
| 长图 | PASS | 真实个人页面分支在两个尺寸均下载 1600×6424 PNG，均约 9.95 MB，无横向溢出。使用同一份 Codex 统计和一封合成已确认寄语。PNG 绘制布局、品牌及签名另有回归。真实手机内存峰值和当前样本二维码解码未实测 |
| 失权、删除、换号 | PASS，隔离 | 收到同源删除通知后重新查任务，404 清理、锁回；不合法的个人链接不进入 Demo；账户变化丢弃滞后响应 |
| 临时失败保持阅读进度 | FAIL | 第二页遇 503 后退回封印，重开第一页，F03 |
| 正式等级及称号 | FAIL，按 R.3 第一页的显示要求 | 上轮已单列的产品缺口仍在。个人映射返回 identity: null，导出显示 Not rated，见 letter-data.ts:207、annual-print.ts:107。评分标准本身为 NOT VERIFIED，示例等级不计入验收 |

## 13. Privacy & Security

**PASS，已检查的业务边界。** 拥有者路由检查 Clerk Session、私有读取、同源写和用户限流；私人响应设置 private, no-store。统计与寄语有独立任务、用途、代次、过期和回执条件。上传端有字段白名单和 UTF-8 字节上限。私人 URL 携带查阅所需的 task/version；所审代码未将提交令牌放进 URL、持久化存储、业务日志或专门的分析事件。短期凭证由用户主动复制给执行方，服务端不能约束第三方会话和遥测。Owner 写正文的读取顺序仍为 **FAIL F06**。

候选 /privacy、/terms 均实际返回 200。内容说明 CodeToken 的提交范围、第三方处理、批准后保存、公开须另行授权、基础设施副本，以及通过邮件申请账户删除。排行榜及公开分享表述为未来功能。自助删除单份报告的入口尚未写入隐私页，**FAIL F16**。本次只核对产品行为与页面文字；第三方平台日志、法律合规结论和后台实际人工处理邮件均为 **NOT VERIFIED**。[隐私内容](../app/content/legal/privacy.ts) · [条款内容](../app/content/legal/terms.ts) · [Owner 路由](../scripts/home/server/services/endpoint.ts)

## 14. Queue & D1 Reliability

**PASS，06.F 隔离回归。** 统计 JSON 上限 110,000 B，整条消息 120,000 B，寄语体 4,096 B。主队列批量 10、并发 2、重试 3；死信队列批量 5、并发 1。Cron 每 10 分钟；代码的在途恢复阈值为 15 分钟。本轮线上控制面回读的主队列及死信配置与候选一致，见第 17 节。

R1–R5 覆盖发送确认丢失、批内单消息重试、末次投递、死信、恢复提示、同内容幂等、摘要冲突、凭证换代、UUID、取消后的迟到投递、有效零值、拒绝空采集及意图序号保护。同一条旧消息重投只保存一次。业务返回 202、queued 或 processing 时仍须等消费后才能拆信。删除冻结触发器和缺任务检查在原报告边界内工作。高峰吞吐量和真实故障时间为 **NOT VERIFIED**。[Worker 配置](../wrangler.home.jsonc) · [06.F 回归](../scripts/wrapped-reliability.test.ts)

## 15. Performance

| 路径 | 状态 | 本轮观察 |
|---|---|---|
| 概览 / 历史 | PASS | 从服务源码取 SQL 运行 EXPLAIN QUERY PLAN。概览使用 reports_owner_year_agent、提交整数主键、两个任务主键；历史使用 submissions_report_version(report_id,version)、任务主键、letter_slot，SCAN p 仅覆盖至多 11 条。概览对至多五份当前正文提取两个 JSON 字段，客户端不下载正文 |
| 隔离 SQLite 时间 | PASS，限该样本 | 1,000 个 owner 各一份报告、各一个已保存版本。每条查询暖运行 200 次，概览 p50/p95 为 0.009/0.009 ms，历史 0.064/0.083 ms。单机内存库，一次观测；不能外推 D1 网络、排队或长历史 p95 |
| 迁移 / 删除 | FAIL 特定场景 | 删除任务页走 tasks_report_created，关联清理按任务或版本索引，最多 16 个任务/批。后台每轮最多清理五份各一批。0004 归属回填存在相关全表扫描 F15；删除恢复的排队风险见 F12 |
| 请求量 | FAIL 同任务多窗口 | 管理面板无 N+1 请求，也不轮询全部产品。隔离个人页面从 queued 到 PNG 的样本每个尺寸各观察到 5 次私有读请求。相同等待任务双窗口重复发读见 F10。60 次/分钟的 owner 读额度还由历史和寄语等共享 |
| JSON 体积 | PASS 合成 / NOT VERIFIED 真实超限率 | 四产品各取 1、180、365 天、5 个轮换模型、无缺口的合成向量。统计 JSON 范围分别为 2,544–3,631、42,318–44,467、78,112–80,231 B。该组 12 份均在限额内。不能据此给出用户总体超限率 |
| 静态资源 / PNG | FAIL 哈希缓存 / NOT VERIFIED 真机峰值 | F04。专用 Worker dry-run gzip 593.92 KiB。样本 PNG 解压为单一 RGBA 画布就约 39.2 MiB，浏览器合成、编码及其他画布会另占内存 |

**容量判定为 NOT VERIFIED。** 50,000 PV/300 秒约为 167 PV/s。估算消息量需要生成用户数、每人产品数、重新生成频率、寄语选择率和重试率：每次获准统计提交约一条初始消息，用户另交一封寄语再加一条。单个用户四份完整报告可产生八条初始业务消息。PV 不能直接代入生成任务数。上传准入分别使用 submissions/letters 限流键，积压达到 5,000 会暂缓接收，主消费并发仍为 2。没有生产压测或生产分位数结论。[概览 SQL](../scripts/home/server/services/report-access.ts) · [统计上传](../scripts/home/upload.ts)

## 16. Automated Tests

| 实际命令 / 对象 | 状态 | 本轮结果 |
|---|---|---|
| npm run test:unit | PASS | 381/381 |
| npm run test:collector | PASS | 60/60 |
| npm run test:wrapped | PASS | 161/161 |
| node --test 单列 migration、scope、deletion、reliability、report-access（TS 使用 Node 类型剥离） | PASS | 36/36，涵盖迁移、跨报告隔离、F01、删除及 06.F |
| 单列 wrapped-report、accounting、dual-mode、letter-prompt | PASS | 44/44，涵盖 V1、双模式、实际 Prompt 及提交 |
| node scripts/build-collector.mjs --check、node scripts/collection-spec.mjs | PASS | Skill、Prompt、Collector 及规范一致，四组合成向量通过；04.2 Schema 字节摘要相同 |
| npm run typecheck、npm run typecheck:collector、tsc -p scripts/home/tsconfig.worker.json --noEmit | PASS | Nuxt、Collector、Worker 三项均成功退出 |
| registry:check、drizzle-kit check --config scripts/home/drizzle.config.ts、git diff --check | PASS | 8 个组件，专用 Drizzle 元数据一致 |
| 干净安装 | PASS | 将 Git 非忽略候选文件复制到临时目录。固定 pnpm 离线安装缺一个缓存包；联网按原 frozen lockfile 重试成功，Nuxt prepare 完成 |
| npm run lint / 干净安装后 pnpm run lint | FAIL | 标准入口找不到 eslint，F09；保留原断言及原脚本 |
| npm run build / 干净安装后 pnpm run build | FAIL | Nitro SSR 的 shared/wrapped 相对导入解析失败，F08 |
| npm run build:home | PASS | 工作区和干净副本均成功，prepare 筛出 70 项公开文件。构建提示 ES2019 目标下 BigInt 兼容性，老浏览器兼容性未验 |
| wrangler deploy --dry-run --config wrangler.home.jsonc | PASS | 列出 WRAPPED_DB、REPORT_QUEUE、限流、静态绑定后 dry-run 退出 |
| Wrangler 本地迁移 / workerd 中断恢复 / 浏览器 | PASS 已列正常场景；FAIL 已列反例 | 见第 4、9、10、12、15 节。浏览器使用临时报表与合成 API，服务测试走真实代码；没有把两者写成同一次生产 E2E |

## 17. Production Baseline

**PASS，限只读观测。** 现网 Worker 版本 `ab5b081b-5139-4262-9676-ee8d036f4a17` 承接 100% 流量。D1 迁移表返回 0000–0003，rows_read=4、rows_written=0。匿名首页 200，仍有 All；公开 Skill 169,783 B，SHA-256 为 `11794a1c375a10df4cc2fac1218d2ba65c221503be1643c4dfa7491dd9839f39`。匿名个人概览 401、private, no-store。现网 /privacy、/terms 均为 404，候选本地两个地址均为 200。上述版本差异与本次候选验收分开记录。[生产首页](https://wrapped.codetoken.cloud/)

生产主队列和 DLQ 的实际消息保留期均为 **345,600 秒（4 天）**。主队列批量/并发/重试/重试延迟为 10/2/3/30 秒，DLQ 为 5/1/100/1,800 秒，两队列 batch wait 均为 5 秒。线上 Cron 为 */10 * * * *。D1 API 返回 production 存储后端，未返回账户实际恢复窗口。平台说明 Time Travel 按 Free/Paid 分别为 7/30 天，队列保留期依计划和设置。业务清理不会撤回已下载 PNG、立即擦除备份或逐条移除已投递消息。恢复生产快照前须能重放恢复点之后的删除决定，连同在库内的退役标识重新核对。[Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [Cloudflare Queues 限制](https://developers.cloudflare.com/queues/platform/limits/)

## 18. New Findings

| 编号 / 等级 | 位置及复验步骤 | 观察及影响 | 建议修复、复验 |
|---|---|---|---|
| **F11 / P2** 重新生成缺少目标 Report ID | `app/components/PromptBar.vue:42`、`app/composables/usePromptTask.ts:26`、`scripts/home/server/services/report-tasks.ts:35`。将 Codex 报告置 ready，先调用 createTask 启动原报告重新生成，在等待签发与数据库 batch 之间对原 ID 完成 deleteReport，再等待首个调用 | 用户未在删除后发起 Create，旧意图仍新建报告、新任务并返回可用凭证。两个新 ID 与原 ID 不同；实验中没有恢复旧正文 | 区分首次创建与针对已有报告的重新生成。后者随请求带预期 Report ID，并在写事务检查同一条未删除记录，目标消失返回冲突。回归先后两个提交顺序 |
| **F12 / P2** 自动清理可长期跳过健康报告 | `scripts/home/report-deletion.ts:32–40`。建 6 份删除中报告，只使按 ID 排序的前 5 份最终清理暂时失败，连续执行真实 resumeDeletions 三次 | 第 6 份每次均未被选中；前五份持续失败时，其后的私人数据也会一直等待。已撤销的业务读取没有恢复。撤除故障后两轮清空 | 持久化公平游标或按下次重试时间挑选，失败退避、可观察积压年龄。复验前五份长期失败时第六份仍被清理 |
| **F13 / P2** Legacy 概览漏掉其他在途任务 | `scripts/home/drizzle/0005_report_deletion.sql:13`、`scripts/home/server/services/report-access.ts:30–43`。在 0003 的同一报告保留 All 与 Codex 各一条 awaiting_upload，升级并调用 reportOverviews | 迁移后两条均存在，API tasks 仅有最新的 Codex；失去旧入口的拥有者无法从面板找回另一任务。旧消息与正文未被删除 | 对 Legacy 单独有界列出旧来源活跃任务及进度入口；保留禁止新建、重签 All 的边界。检查新旧任务并行和最新尝试已终止的组合 |
| **F14 / P2** 迁移前未验证历史正文与回执摘要 | `scripts/home/drizzle/0004_single_agent_reports.sql:4–19`、`scripts/home/server/services/report-body.ts:17`。用 HEAD 的真实处理器保存合成 Codex 报告，在隔离旧库只改正文的合法生成时间，使原回执与正文不一致，再运行两条新迁移 | 迁移成功，归属 codex、状态 ready、当前指针 1；拥有者读取报 INVALID_STORED_REPORT。错误已存在于旧库，迁移未能发现。没有观察到生产用户受影响 | 切换前以受控、分批、只输出计数的只读程序校验每份已保存正文的原摘要、V1 与可读关系，异常阻止该次切换。不要替用户重算摘要或改写正文 |
| **F15 / P2** 0004 回填时重复扫描提交表 | `scripts/home/drizzle/0004_single_agent_reports.sql:36–86`。对实际归属 UPDATE 运行 EXPLAIN，相关子查询显示 SCAN report_submissions；按 report_id 的新索引在归属更新之后才建 | 在每 owner 一份正常正文的隔离库跑完整 0004+0005，100/500/1,000 份分别约 9/64/213 ms。多份候选会重复处理不相关提交；这与线上历史分页 F02 是两条不同路径 | 使按 report_id 定位正文的索引在回填前可用，或预先按报告归集证据。用生产量级副本验证分类逐项相同及事务耗时，按迁移发布状态选择兼容变更方式 |
| **F16 / P3** 隐私页缺少已提供的自助删除路径 | `app/content/legal/privacy.ts:18,114–117`、`app/components/PromptBar.vue:473–478`。在候选打开 /privacy 的 Data Deletion，再对照 My Wrapped 操作 | 隐私页只引导发邮件，遗漏单份报告可直接永久删除；邮件路径、备份例外及账户删除说明并未因此失效 | 写明 My Wrapped → 指定报告 → Delete → 二次确认；区分单份报告、所有报告和账户请求，并保留基础设施保留说明 |

## 19. Unverified Items

| 项目 | 状态 | 正式切换前需要的证据 |
|---|---|---|
| 两个真实 Clerk 账户以及登出、重登、跨设备访问；生产完整同意→提交→回读 | BLOCKED | 候选未部署，本轮生产只读。使用获准的验收账号、合成数据和明确的写入范围完成 07.V |
| 四个真实 Agent 临场执行无 Node 采集、展示审阅、用户编辑寄语和作者身份 | NOT VERIFIED | 当前证据为实际 Prompt 函数和独立见证程序；分别用四个产品受控走一次用户交互 |
| 当前生产所有正文的摘要/V1、真实数据迁移耗时、删除后的快照恢复演练 | NOT VERIFIED | 生产规模隔离副本，安全预检、升级前后聚合校对、在途旧回执、退役标识与恢复点后删除决定核对 |
| D1 账户实际 Time Travel 天数及平台副本到期 | NOT VERIFIED | 由有相应权限的账户核实套餐与工程恢复窗口；本轮实测了两队列的保留配置 |
| 50,000 PV/5 分钟的 D1/Worker/Queue p95、真实超限率、多设备及低内存手机 PNG | NOT VERIFIED | 隔离压测测行数、延迟、队列积压、清理公平性及移动端峰值；按真实生成转化率建模 |
| 独立公开分享、排行、正式评级 | NOT VERIFIED | 公开分享、排行未作为已实现功能验收；评级待产品定义 |

## 20. Release Readiness

**本地候选整体 FAIL；07.F 可以开始；07.V 暂缓。** 在已审边界内未发现开放的 P0 或 P1。原 P1 F01 已关闭；原 F02、F05 在候选关闭。仍开放的 **P2 为 F03、F04、F06、F08、F10、F11、F12、F13、F14、F15**；**P3 为 F07、F09、F16**。R.3 第一页的等级与称号仍待产品确认评分规则或明确接受 Not rated；该项在上轮已有记录，本轮未作新缺陷重复编号。三个已关闭项的状态不代表其修复已经部署。旧版本的生产访问、候选的隔离验收、将来的生产切换是三个独立结论。

## 21. Recommended Fix Plan

1. **先保护用户的删除决定和历史数据。** 为重新生成绑定原 ID；让删除恢复具有公平性；补迁移前摘要及 V1 检查。回归同一请求跨过删除、长期故障后的健康报告清理，以及不合格旧库的中止与回滚。
2. **在 07.F 修好可重复发布的门禁。** 固定锁文件干净安装，修复根 SSR 路径和直接 lint 入口，再执行两个构建、原测试和专用 dry-run。对以内容寻址的资源验证最终发布目录和实际缓存头。
3. **补齐管理、弱网及容量边界。** 覆盖 Legacy 多在途、503 保留页位并区分真实撤权、跨标签共享状态、限流前有界读、加载宣告和自助删除说明。对回填前后的执行计划和大历史清理做隔离基准。
4. **进入 07.V 前重新冻结候选。** 记录可重建提交及资源摘要，盘点旧任务与回执，仅输出匿名计数；在生产规模副本联演 0004/0005、匹配的 Worker/Consumer/Cron、旧消息及前端资源。核实回滚读取、恢复删除决定和备份窗口。获准后再执行双账号、真实 Agent 的业务验收及生产切换。
