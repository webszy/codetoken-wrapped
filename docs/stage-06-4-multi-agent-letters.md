# CodeToken Wrapped Stage 06.4 多 Agent 寄语

2026-12-23 已部署至 [wrapped.codetoken.cloud](https://wrapped.codetoken.cloud/)。沿用 Worker `codetoken-wrapped`，发布版本为 `915b306a-3666-46d7-bf0c-2f7fc3e027f6`。本阶段交付后端接口和异步入库，前端尚未接入来信收集。

## 公网结论

私有合成报告 `306b983d-8183-4747-b7a5-05fb628821af` 经正式统计上传接口返回 202 queued，真实 Queue 消费后 D1 当前版本为 3。五个统计来源折算为四个产品。来信查询服务依次读到 **0/4、1/4、4/4**。只有一封时其余三个槽位仍为 awaiting_letter，年度报告无需等待寄语。最终回读每封正文均与合成输入逐字一致。

| 产品 | 语言 | 凭证版本 | D1 来信数 | 状态 |
| --- | --- | ---: | ---: | --- |
| Codex | zh-CN | 1 | 1 | received |
| Claude | en | 1 | 1 | received |
| Antigravity | zh-CN | 1 | 1 | received |
| Grok | en | 2 | 1 | received |

| 实际验证 | 结果 |
| --- | --- |
| 四次独立公网寄语 POST | 全部 202 queued，随后各自持久化 |
| Codex 原文重放、修改后重放 | 原文 202 queued，修改返回 409 CONTENT_CONFLICT |
| 统计和寄语凭证互换、其他任务凭证 | 均为 401 INVALID_TOKEN |
| 正确凭证但声明其他产品 | 403 WRONG_AGENT |
| 缺失用户确认声明 | 400 CONFIRMATION_REQUIRED |
| 额外记忆字段、单句 201 个码点 | 均为 422 INVALID_LETTER |
| 实际请求体超限 | 413 LETTER_TOO_LARGE |
| Grok 凭证过期、重签后再用旧凭证 | 401 TOKEN_EXPIRED、401 INVALID_TOKEN，新凭证提交成功 |
| 拥有者接口的访客访问 | 查询、创建、重签均返回 401，响应带 no-store |
| 最终数据库和队列 | 报告 ready，is_public 为 0。主队列 0，死信仍为上一阶段的 1 条、87,636 字节，无新增 |
| 现有服务 | 首页、Skill、Prompt 资源、年度 Demo、信封图片、Nitro 404 和原任务访客访问控制通过。原 Clerk、D1、限流和 Queue 绑定仍在 |

**验收边界**　使用 `scripts/home/check-letters.mjs --production` 经 Wrangler 为合成身份准备统计任务，直接调用同一套拥有者服务对生产 D1 签发、重签和查询。统计及寄语上传均从正式域名发起，使用真实 Worker、Queue 与 D1。未添加测试路由或模拟 Clerk 会话。尚未用真实登录用户从 HTTP 端走完拥有者创建、重签、读取和第二账号拒绝流程。四个产品均为合成测试输入，没有调用真实 Agent 代写。私有合成数据保留在生产库，重复运行该脚本会新增数据。

## 产品与内容约定

- 从当前 ready 版本持久化的 V1 `selection.includedAgentIds` 建立槽位。codex 对应 Codex，claude-code 对应 Claude，grok-cli 对应 Grok，antigravity-cli 和 antigravity-ide 去重映射到 Antigravity。All、未纳入统计和暂不支持的来源都不产生槽位。
- 每个实际撰写者仅领取自己产品的凭证。先用用户的语言写一句 2026 编程旅程回顾，再写一句 2027 祝愿。没有可靠记忆时用诚实的通用表达。用户确认最终两句后才可提交。原始记忆、对话、项目和代码留在本地。
- 凭证只证明持有对应槽位的提交权限。服务端无法独立证明实际作者、知晓用户是否真的审阅过、验证经历真伪或判断自然语言中的全部隐私。确认请求头是提交方声明。应由后续客户端分别交付凭证，不能把所有槽位凭证交给一个 Agent。
- 每句最多 200 个 Unicode 码点。按独立字段存储，禁止换行、控制字符、明显的多句、常见路径、代码、对话标记和凭证模式。语言标签支持常见语言、文字系统和地区组合。启发式检查可能误拒缩写或漏掉语义隐私，不能替代人工确认。后续展示须按纯文本渲染，不允许作为 HTML 执行。设计参考 [OWASP 自由文本输入验证](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html)。
- 只存最终文字和语言，不接受图片、签名或印章。默认只有拥有者能查询，即便报告以后公开也须另行获得寄语展示授权。

## 接口

基址为 [https://wrapped.codetoken.cloud](https://wrapped.codetoken.cloud/)。所有接口均禁止查询参数，返回私有、不可缓存响应。失败结构为 `{"success":false,"data":null,"code":"错误码"}`。

### 拥有者操作

服务端从 Clerk Production 已验证的 session_token 取用户 ID。写操作要求正式站 Origin、application/json 和不超过 1024 字节的请求体。使用原有每用户每分钟 10 次写入和 60 次查询限流。

| 方法及路径 | 请求 | 成功响应 data |
| --- | --- | --- |
| GET /api/reports/{reportId}/letters | 无请求体 | reportId、year、version、expected、received、slots |
| POST /api/reports/{reportId}/letter-tasks | `{"version":3,"agent":"codex"}` | 首次 201，含 taskId、reportId、version、agent、status、tokenVersion、expiresAt、submissionToken、reused。重复创建 200，reused 为 true 且不返回凭证 |
| POST /api/letter-tasks/{taskId}/reissue | `{"tokenVersion":1}` | 200，新凭证、递增的 tokenVersion 与到期时间。只允许待提交或已失败任务 |

查询中每个槽位包含 agent、status、taskId、tokenVersion、expiresAt、letter。未收到时 letter 为 null，收到后仅含 language、retrospective、outlook。未创建任务的产品也以 awaiting_letter 计入 expected。过期可用 expiresAt 判断并重签。查询不返回明文凭证或哈希。无权限或无当前就绪版本返回 404，版本变化、未纳入产品、已收到和并发重签冲突返回 409。已收到后没有普通覆盖或替换入口。

### Agent 提交

`POST /api/letter-tasks/{taskId}/submit` 由 Worker 独立处理，不依赖 Clerk Cookie。使用 `Authorization: Bearer <submissionToken>`、`Content-Type: application/json` 和 `X-Letter-Confirmed: true`。选择 4096 字节作为 UTF-8 请求体上限，流式计数并严格解码。不接受压缩体或附加字段。

```json
{
  "agent": "codex",
  "language": "zh-CN",
  "retrospective": "回望2026年，很高兴能陪你探索编程的乐趣。",
  "outlook": "愿你在2027年依然有勇气把小小的灵感变成作品。"
}
```

202 返回 `{"success":true,"data":{"taskId":"<uuid>","status":"queued"}}`。同内容重放可看到 processing 或 received。只有 received 表示正文已经入库。400 表示请求格式或确认问题，401 表示凭证无效、失效或过期，403 表示产品错误，405 和 415 分别表示方法、媒体类型错误，413 和 422 分别表示字节超限与内容不合规。409 表示内容冲突、任务失败或投递占用。收到 Retry-After 时等待指定秒数后用相同内容重试，适用于暂时冲突、429 或 503。凭证只放在请求头，禁止写入日志、链接或统计事件。

## 数据库与凭证

迁移前核对原有 2 份报告、3 个统计任务、2 个提交版本。仅执行 Drizzle 增量迁移 [0002_report_letters.sql](../scripts/home/drizzle/0002_report_letters.sql)。执行后检查迁移记录、原报告数量、新表初始空表和外键。未改动原统计表。

| 表 | 关键字段及约束 |
| --- | --- |
| letter_tasks | id、report_id、clerk_user_id、year、version、agent、status、token_hash、token_version、expires_at、message_id、digest、submitted_at、dispatch_until、创建与更新时间。报告、版本、产品组合唯一，消息 ID 唯一 |
| report_letters | id、task_id、report_id、year、version、agent、retrospective、outlook、language、status、创建与更新时间。报告、版本、产品组合唯一，复合外键约束任务归属，正文行仅在 received 时存在 |

复用统计凭证的安全随机数和 30 分钟有效期。寄语使用独立前缀，SHA-256 输入包含提交用途、任务、拥有者、报告、版本、年度、产品、凭证版本、到期时间和随机令牌。D1 仅保存哈希。普通重签比较 tokenVersion 并原子递增。提交、重签和消费均核实当前报告版本与实际产品。版本切换后旧消息无法写入新版本。

## 异步入库与恢复

1. 沿用 REPORT_QUEUE 和 `codetoken-wrapped-submissions`。新消息明确区分 report_submission 和 letter_submission，旧版无 type 的统计消息仍可处理。寄语信封仅含类型、任务及消息 ID、提交时间、摘要和最终四字段，不含用户身份、凭证或上下文。
2. awaiting_letter 先在 D1 以条件更新锁定摘要和 30 秒投递窗口。只有实际发送确认后返回 202。投递结果不明时可在窗口结束后重发同一正文，沿用消息 ID。快速消费也能推进任务，迟到的 queued 更新不会覆盖 received。
3. 消费者复核消息和可用槽位，进入 processing。[D1 batch 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/) 将正文写入和任务 received 一起提交，提交成功再确认。重复消息不能覆盖原文。寄语消费不更新报告状态或统计正文。
4. Cloudflare 回读配置为每批 10 条、并发 2、等待 5 秒、重试 3 次、重试延迟 30 秒。顺序消费，[逐条确认或重试](https://developers.cloudflare.com/queues/configuration/batching-retries/)。最终失败只标记匹配的寄语任务 failed，交由 codetoken-wrapped-dead 保留。拥有者可重签失败任务，新消息使用新 ID。若最终 D1 状态写入也失败，需要在 4 天保留期内依据死信与 unreconciled 指标人工核对。

## 自动化检查与边界

Collector 60/60、Wrapped 70/70、全量单元 290/290，套件有重叠。项目、独立 Worker、Nuxt server/node、Collector 类型检查、Lint、registry:check、build:home、Wrangler dry-run 均通过。合成单测覆盖单产品报告、四产品、跨用户和跨报告、并发签发、旧版本、重复消费、混合批次、丢失投递确认、事务回滚和最终失败恢复。未在公网主动制造 D1 故障或进行压力测试。

以下 SHA-256 在阶段前后逐一相同。

| 文件 | SHA-256 |
| --- | --- |
| V1 Schema | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| Collector | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| Skill | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` |
| 首页 Prompt | `0370e27aea5d17febde21f076fe0941f105e5579cfe6e3651b502d20b6b64deb` |

未启动本地 Dev Server，未新增本地环境文件或更改 Clerk 配置。未修改统计协议、信封、信纸、钢笔动画或前端。未实现正式生成 Prompt、真实报告联调、公开分享、点赞、OG、支付和排行榜。
