# Stage 06.V — Production Verification Report

2026-12-23 UTC · [CodeToken Wrapped 正式站](https://wrapped.codetoken.cloud/) · [Stage 06 Review](stage-06-backend-review.md) · [Stage 06.F 修复报告](stage-06-f-backend-reliability-fixes.md)

## 放行结论

**BLOCKED · 暂不允许进入 Stage 07。** 生产访客权限、既有合成数据关系、部署配置和本地回归符合预期。本次没有取得两个负责人确认的独立 Clerk 会话，且负责人限定仅做只读验收。R10 的真实身份验证、跨账号写入拒绝和 06.F 发布后的完整生产提交链路缺少证据。已执行项没有观察到 FAIL。

本次只使用浏览器访客界面、匿名 HTTP GET、Cloudflare 控制面只读查询、D1 SELECT 和隔离测试。未授权 OAuth、未更改账号或会话、未发起生产业务 POST、未拉取或重投消息。未修改业务代码、配置、Schema 或部署，未注入生产故障、未压测。旧脚本会直写 D1 或发起 POST，因此没有运行生产写入脚本。

| 标记 | 含义 |
| --- | --- |
| PASS | 在该行明确限定的环境和范围内观察到预期结果 |
| FAIL | 已执行且结果不符合预期 |
| BLOCKED | 需要本次范围外的授权、账号或人工操作 |
| NOT VERIFIED | 未取得该项所需的直接证据 |

## 1. Clerk Production

| 验收项 | 结果 | 本次证据 |
| --- | --- | --- |
| 正式站访客入口、实际显示的登录方式 | PASS | 独立浏览器加载首页，点击 Sign In 后显示 Clerk 弹框，提供 Continue with GitHub、Continue with Google 两项 |
| 取消登录弹框 | PASS | 点击 Close modal 后弹框消失，仍显示 Sign In，All 仍选中，Copy Prompt 仍在。此项仅覆盖发起 OAuth 前关闭 |
| GitHub、Google 真实授权及成功回调 | BLOCKED | 未选择账号、未授权。两项入口可见不能证明任一回调成功 |
| 头像、昵称、刷新后会话持续有效 | BLOCKED | 缺少负责人确认的已登录测试会话 |
| Sign out、退出后私有请求被拒 | BLOCKED | 未操作任何已登录用户的会话 |
| 会话到期或撤销后服务端拒绝旧会话 | NOT VERIFIED | 本次取得的是从未登录的访客响应，不能证明原有效会话失效行为 |

代码核对 **PASS**。[认证中间件](../scripts/home/server/auth.ts#L3) 限定正式站来源，生产密钥缺失或初始化异常返回 503。[统一入口](../scripts/home/server/services/endpoint.ts#L24) 要求已认证的 session_token，从 Clerk 取 userId。线上未删改密钥验证失败分支。

## 2. 私有访问与双账号隔离

| 验收项 | 结果 | 本次证据 |
| --- | --- | --- |
| 匿名查询任务 GET /api/report-tasks/:id | PASS | 对既有 06.4 私有合成任务和无对应记录的测试标识各查一次，均为 401 UNAUTHORIZED |
| 匿名查询私有报告来信 GET /api/reports/:id/letters | PASS | 对同一合成报告和测试标识各查一次，均为 401 UNAUTHORIZED。两类现存资源响应均为 private, no-store，success=false、data=null |
| 匿名读取私有报告正文 | NOT VERIFIED | 该阶段没有私有正文读取接口。公开 Demo 不作为私有访问证据 |
| A 创建、查询本人任务 | BLOCKED | 没有经确认的 A 会话，且禁止新建生产任务 |
| B 读取 A 的任务与来信 | BLOCKED | 未取得两个独立且经确认的测试身份和对应资源。匿名 401 不能证明已登录的 B 会被拒绝 |
| B 取消、重签 A 的任务或替换 A 的寄语 | BLOCKED | 这些请求具有写入能力，即使预期拒绝也未发送 |
| 用有效统计或寄语凭证单独访问会话接口 | BLOCKED | 未签发或取用真实凭证。代码的会话限制和本地凭证测试不能证明此线上结果 |

## 3. 真实业务链路与历史数据

| 验收项 | 结果 | 范围 |
| --- | --- | --- |
| 历史合成报告持久化 | PASS | 仅筛选 [06.4 脚本](../scripts/home/check-letters.mjs#L81) 的专用合成记录。当前版本为私有、任务和报告均 ready、正文存在，纳入 5 个来源。记录的提交摘要与重新生成的同一合成 V1 样本一致 |
| 历史四产品寄语持久化 | PASS | 同一版本的 Codex、Claude、Antigravity、Grok 各 1 封，任务和寄语均 received，两字段非空，4 个寄语任务摘要均与合成样本一致。未输出标识、正文或凭证 |
| 经 Clerk 创建任务、签发凭证、上传 V1 | BLOCKED | 本次不写入生产数据 |
| 本轮新消息入队、消费并生成 ready 版本 | NOT VERIFIED | 无新上传。历史 ready 和当前积压为零无法证明新消息的处理过程 |
| 经 Clerk 创建四个来信任务并提交、入库、查询 | BLOCKED | 缺少真实会话和生产写入许可 |
| 线上重复提交、幂等回执、重签后旧凭证失效 | BLOCKED | 未重放历史凭证或提交历史数据 |

既有样本由早期验收脚本建立。历史数据核对仅说明存量结果和关系仍在，不计入本轮真实用户的端到端验收。

## 4. 06.F 回归与接口契约

**PASS · 仅限本地。** 运行 `node --test scripts/wrapped-{reliability,report-tasks,upload,letters}.test.ts`，26/26 通过，无跳过。包含 11 个 [06.F 专项用例](../scripts/wrapped-reliability.test.ts#L78)。另运行 V1 accounting 与 report 专项，30/30 通过。

| 项目 | 隔离回归 | 已核对的行为 |
| --- | --- | --- |
| R1 | PASS | 主消费与死信写入均失败后，分别通过死信重试和拥有者恢复。超时只开放恢复，迟到成功不回退 |
| R2 | PASS | 统计可明确取消后新建。寄语明确换代隔离旧消息。普通重签仍保留原摘要 |
| R3 | PASS | 投递确认丢失、并发重签与消费之后，旧凭证保持失效，新凭证只取得同内容回执 |
| R4 | PASS | 空采集被拒绝且不影响已有来信。真实零值、仅有会话证据及部分覆盖可通过 |
| R5 | PASS | 早创建的任务后完成不会取代较新成果。历史版本、分享标识及寄语归属保留 |

**PASS · 源码和已有本地构建产物检查。** [任务状态和取消](../scripts/home/server/services/report-tasks.ts#L68)提供 version、intentOrder、isCurrent、canCancel、recoverable。[寄语状态和换代](../scripts/home/letters/owner.ts#L29)提供 canReplace、recoverable。核对到统计 cancel、reissue 与寄语 replace、reissue 四条 POST 路由，要求当前正整数 tokenVersion、本人会话及生产同源。未找到本人任务应返回 404，状态或代次冲突应返回 409。等待中的统计可主动取消，queued 或 processing 停留满 15 分钟可按条件恢复。**BLOCKED · 上述正向和跨账号 HTTP 写入契约未在生产执行。**

## 5. 生产配置、数据关系和泄露检查

| 验收项 | 结果 | 直接证据 |
| --- | --- | --- |
| 正式 Worker | PASS | Wrangler 回读 codetoken-wrapped 版本 `cfe0f31f-bd62-403e-847b-ce381ca66d31` 承接 100% 流量，与 06.F 一致 |
| 主 Queue | PASS | Cloudflare API 回读 codetoken-wrapped-submissions，批量 10、最大并发 2、等待 5 秒、重试 3 次、延迟 30 秒，指定 codetoken-wrapped-dead |
| Dead Letter Queue | PASS | 已配置 Worker Consumer，批量 5、并发 1、等待 5 秒、重试 100 次、延迟 1800 秒。两条队列保留期均 345600 秒，查询时积压均为 0 |
| Cron 配置 | PASS | Schedules API 返回 HTTP 200，表达式为 `*/10 * * * *` |
| 生产 Cron 实际恢复及死信重试耗尽 | NOT VERIFIED | 没有观察到符合条件的故障任务，未触发生产实验 |
| D1 结构和归属 | PASS | 24/24 个结构对象与隔离迁移一致。3 个报告、4 个任务、4 个意图、3 条预留、2 份正文、4 封来信。外键、当前报告关联、ready 缺正文、已收来信对应、寄语版本归属、意图缺失和有效回执代次不符均为 0。在途统计和来信均为 0 |
| V1 Schema | PASS | 与 [04.2 基线](collector-reliability-fixes.md#L53)摘要一致，与提交 `87ec613` 同路径文件 cmp 逐字节相同 |
| Skill、Collector 和 Prompt | PASS | `node scripts/build-collector.mjs --check` 和 `pnpm check:skill:http --production --home` 均通过。正式站 Skill v1.2.0、内嵌 Collector v1.1.0、首页引用的 Prompt 包与本地发布产物匹配 |
| 公共响应和客户端产物泄露检查 | PASS | 绑定类型回读为 Clerk 私钥 secret_text、公钥 plain_text。首页、Demo、Skill、现存私有资源的匿名拒绝响应及本地 33 个文本类发布文件均未命中所检查的私钥或明文提交凭证模式 |
| 已登录响应、生产日志全量排查 | NOT VERIFIED | 没有带身份的请求样本，未读取历史日志或真实用户内容。公开面抽查不能保证所有渠道从未泄露 |

| 文件 | 本次 SHA-256 |
| --- | --- |
| V1 Schema | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| Skill | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` |
| Collector | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |

## 6. 放行前仍需取得的证据

1. 负责人确认两个独立测试身份，分别亲自完成 GitHub 和 Google OAuth。确认它们没有被合并为同一 Clerk 用户。核对刷新、退出和会话失效，不通过聊天传递密码、验证码、Cookie 或令牌。
2. 在另行授权的专用合成数据范围内，由 A 经正式接口创建和查询任务，验证 B 无法读取、取消、重签或替换。单独提交凭证应无法访问会话接口，拒绝后核对 A 的状态未被改变。
3. 在相同授权范围内验证新一轮 V1 提交、Queue 消费、D1 ready、四产品来信、同内容重试及当前代次回执。保留脱敏结果后再决定是否放行。
