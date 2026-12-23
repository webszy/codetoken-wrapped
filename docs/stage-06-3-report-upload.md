# CodeToken Wrapped Stage 06.3 开发与公网验收

2026-12-23 已发布至 [wrapped.codetoken.cloud](https://wrapped.codetoken.cloud/)。既有 Worker `codetoken-wrapped` 的版本为 `7ef7d09c-f35f-47a2-a78b-baebf33ccca8`。本次验收用专用私有合成任务，未使用真实用户历史或模拟 Clerk 登录。

## 公网实测

| 场景 | 观察结果 |
| --- | --- |
| 成功任务 `91e19906-c1e9-4d22-a744-47b328f29100` | All，5 个来源、60 条模型分布、有未归属数据和覆盖警告。正式 POST 连续两次返回 202 queued。D1 初查为 queued 和 draft，约 6 秒后任务和报告均 ready，当前版本 2。完整 JSON 96,921 字节，与本地逐字节相同。按相同字段序列化的消息为 97,132 字节 |
| 相同凭证重放 | 变更内容返回 409 CONTENT_CONFLICT。完成后提交原文返回 202 ready。最终回查只有一条提交记录、一份报告正文 |
| 无效、过期凭证 | 分别为 401 INVALID_TOKEN、401 TOKEN_EXPIRED。过期样本保留在 awaiting_upload 行，按到期时间判定 expired，未写入正文 |
| 非法请求 | 非法 JSON 返回 400，153,322 字节合法大报告返回 413，额外 Prompt 字段、破坏日统计一致性和 Agent 不匹配均返回 422 |
| 故障任务 `cf4ac190-f78f-4895-aa0a-ddda8bed2047` | 独立预置 queued 任务，使用 [Cloudflare 消息 API](https://developers.cloudflare.com/api/queues/messages/methods/push/) 直投一条与预留摘要不符的 V1 消息。约 103 秒后任务 failed，报告 draft，正文及当前版本为空。没有在公网上传接口加入测试特例 |
| 实际死信 | 初始两个队列均为 0。最终主队列 0，死信队列 1 条、87,636 字节。死信保留作为证据，未清空队列。两组 D1 合成数据均为私有，合计 2 份报告、3 个任务、1 份正文 |
| 登录与页面 | 访客创建、状态查询和重签均为 401 且 no-store。首页、[Skill](https://wrapped.codetoken.cloud/skill.md)、[年度 Demo](https://wrapped.codetoken.cloud/report/2026)、信封图片及 Prompt 资源通过 HTTP 校验。未发布年份与排除路径返回 404。HTML 和公开资源检查未发现 Clerk 私钥。线上绑定名称、类型和 D1 ID 已复核 |

耗时按 D1 秒级时间戳计算，故障任务从预置回执开始计时。短暂的 processing 在本地回滚测试中确认，公网轮询未捕获该瞬间。未做生产压测、真实账号 OAuth 回归、浏览器动画和 PNG 导出的手动全流程测试。现有页面、导出、信封与报告数据接线均未改动。

## 本地生成与发布

Collector 1.1.0 在 V1 校验通过后一次性输出紧凑 JSON，不附加换行。按 UTF-8 字节计数，恰好 110000 允许继续。超出时 stdout 仍是完整报告，stderr 单独给出 REPORT_TOO_LARGE 与实际大小，退出码为 2。Skill 1.2.0 和首页 Prompt 要求保留完整本地文件并停止。未引入上传逻辑，未限制历史读取、裁剪统计项、改写 null 或修改精度。

下表由 `scripts/home/synthetic.ts` 经 Collector 聚合和现有 V1 校验生成。每个样本都覆盖 2026 年 365 天、24 个小时。模型行按来源与模型组合计数。

| 来源数 | 模型行 | 特征 | 紧凑 UTF-8 字节 | 结果 |
| ---: | ---: | --- | ---: | --- |
| 1 | 5 | Codex | 78,112 | 通过 |
| 1 | 37 | 单来源全模型 | 85,209 | 通过 |
| 5 | 25 | All | 87,425 | 通过 |
| 5 | 60 | All，含未归属及 3 种警告 | 96,921 | 通过 |
| 5 | 90 | 每来源 18 种模型 | 102,138 | 通过 |
| 5 | 185 | 每来源均使用全部 37 个模型 | 123,834 | 原文保留并停止 |
| 8 | 296 | V1 注册表全部组合，含未归属及警告 | 153,322 | 原文保留并停止 |

常规合成组合均低于阈值，跨来源全模型组合会超限。这里没有真实用户分布，不能推算线上超限率。若后续大量正常报告触及上限，建议先评估无损压缩和解压上限，再调整协议。

| 文件 | SHA-256 |
| --- | --- |
| V1 Schema 开始前 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| V1 Schema 发布后 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| public/collector/wrapped.mjs | `8c1c3f6bbc2c8ae7037c464e605a0e341f63e9a60f6f0cdd912d05466146787e` |
| public/skill.md | `b867c7e649ee7edc3f6acbf7f84466199f992ca63b7b3c2f66e53992e6a3284c` |

使用 `pnpm bundle:collector` 更新脚本、Skill 及完整性常量。Prompt 读取同一组常量。线上仍只通过 Skill 内嵌分发 Collector。Skill 自身大小不受报告上限约束。

## 上传 API

`POST https://wrapped.codetoken.cloud/api/report-tasks/{taskId}/submit` 只接受 UUID v4 和无查询参数的路径。使用 `Authorization: Bearer <submissionToken>` 与 `Content-Type: application/json`，可附 UTF-8 charset。请求体是裸 V1 报告，不接受压缩体、外层封装、AI 寄语、额外字段或原始记录。凭证不得写入 URL、日志、统计事件或消息。

服务端使用任务中保存的拥有者、任务 ID、年份和 Agent 重新计算凭证哈希并检查有效期。无需浏览器会话。任务创建、查询、重签仍仅接受 Clerk 本人会话。2026 年的 all 对应 auto，codex 对应 codex，claude 对应 claude-code，grok 对应 grok-cli，antigravity 必须包含 CLI 和 IDE 两个选择。

流式读取实际字节并严格解码。原始请求与规范化 JSON 分别限制为 110000 字节。消息只含 messageId、taskId、digest、submittedAt 和嵌套 report，按实际发送的 UTF-8 文本独立限制为 120000 字节。V1 严格结构、统计一致性、范围及摘要会在消费端复检。

- 成功响应示例为 `{"success":true,"data":{"taskId":"<uuid>","status":"queued"}}`。HTTP 202 表示已接受，重放可能看到 processing 或 ready。仅当前状态为 ready 才表示落库完成。
- 失败格式为 `{"success":false,"data":null,"code":"INVALID_REPORT"}`。400 表示请求或 JSON 非法，401 表示令牌无效或过期，405 表示方法错误，413 表示报告或消息过大，415 表示媒体类型或编码不支持，422 表示 V1 或任务范围不匹配。
- 409 CONTENT_CONFLICT 禁止切换正文，TASK_FAILED 应创建新任务。409 DISPATCH_PENDING、TASK_CONFLICT 及 429、503 可按 Retry-After 等待，用同一份已验证文件重试。凭证过期后由拥有者登录重签。不得以更换内容或反复新建任务绕过限制。

## 部署、状态与故障恢复

`wrangler.home.jsonc` 指向源码 `scripts/home/worker.ts`。该入口接收 Queue 事件和上传请求，其他请求交给 Nuxt/Nitro cloudflare-module。未修改生成文件、Clerk Secrets、域名或其他 Worker。未引入 R2、单独 Consumer Worker、前端数据联调或外层 Prompt 上传。

实际 API 回读主队列 `codetoken-wrapped-submissions` 仅有一个生产者和一个消费者，均为原 Worker。绑定为 REPORT_QUEUE。[队列配置](https://developers.cloudflare.com/queues/configuration/configure-queues/) 中 max_batch_size 为 10，max_concurrency 为 2，max_batch_timeout 为 5 秒，max_retries 为 3，retry_delay 为 30 秒。死信队列为 `codetoken-wrapped-dead`，不自动消费。两个队列均保留 345600 秒，即 4 天。

迁移前核对 WRAPPED_DB 指向 codetoken-wrapped-db，仅有 Stage 06.2 的两张业务表，均为 0 行，只有 0001_report_upload.sql 待执行。已应用 Drizzle 增量迁移并核对列及外键。reports 增加可空 current_version。report_submissions 用自增 version 排序，task_id 外键与 message_id 分别唯一，另存 digest、receipt_hash、submitted_at、dispatch_until 和可空 report_json。回执只保存凭证哈希。正文写入前为空，写入时受 SQL 字节约束。

1. awaiting_upload 阶段使用条件 SQL 同时核对凭证、期限、状态并抢占 30 秒投递窗口。首次预留锁定摘要。并发请求只有一个能投递。没有成功回执就不返回 202。
2. 发送失败或结果不明时保留凭证，窗口结束后以相同消息 ID 和正文重试。重签不解除已登记的摘要。已预留的任务不会因为凭证到期被新任务替换，以免丢弃在途消息。若原文件丢失且投递长期未确认，需先核实队列再人工处理该预留。
3. 发送确认或真实消息先到达时，条件更新为 queued 并清除任务上的可用凭证哈希。有效期内的回执哈希只允许同内容重放返回状态。Consumer 顺序处理每条消息，进入 processing 后使用 [D1 batch 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/) 写入完整 JSON、按版本递增更新报告指针、将对应任务设为 ready。失败回滚，重复消费不会重写，旧版本晚到不会取代更新的版本。
4. 每条独立 ack 或 retry。最后一次失败只更新身份匹配、没有正文且未完成的任务，然后交给 [Cloudflare 死信机制](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/)。若 D1 持续不可用，连最终 failed 写入都失败，或信封损坏无法定位任务，监控 unreconciled。须在 4 天内核对死信、任务 ID、消息 ID、摘要及正文是否已存在，恢复 D1 后对未完成任务做人工对账。禁止覆盖 ready 或无条件重放。当前没有自动死信修复服务。

## 流量与运维

5 分钟 50,000 PV 平均约 167 PV/s。假设 1% 和 5% 的访问各提交一次，平均约为 1.67 和 8.33 次提交/s。普通页面访问没有新增 D1 业务写入。上传会进行查询、投递预留和状态更新，Queue 主要平滑正文持久化压力。未据此宣称实际吞吐量。

[Workers 限流绑定](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) 按位置近似计数。上传 IP 每分钟 30 次，校验凭证后的每任务每分钟 12 次，Clerk 用户创建与重签合计每分钟 10 次，状态查询每分钟 60 次。新增投递每位置每 10 秒 60 次。主队列积压达 5000 时仅暂停新投递，返回 503 和 60 秒等待。已接受的报告继续消费。初始阈值需结合实际流量调整。

使用 `node scripts/home/queue-check.mjs` 只读回查两个队列的设置、积压数量、字节及最老消息时间。配合 [Queues 指标](https://developers.cloudflare.com/queues/configuration/javascript-apis/)、D1 仪表盘和 report_batch 日志观察消费速度、批耗时、重试率、最终失败、未对账数量及 D1 写入耗时。批耗时包含验证，不能当作纯 SQL 耗时。上线后建议为最老消息时间增长、持续积压、死信新增和 D1 延迟设告警。本阶段未配置外部告警。

## 检查记录

- Collector 60/60，Wrapped 65/65，全量单元 285/285，各套件有重叠。单测覆盖无 Content-Length 的读流边界、超限原文保留、并发、丢失确认、快速消费、部分消息失败、重复投递、事务故障回滚、旧版本保护和限流。未在生产人为中断 Queue 或 D1。
- 通过 Collector、Worker、项目 TypeCheck、Nuxt 独立 server/node 类型检查、Lint、registry:check、build:home、发布资源检查及 Wrangler dry-run。独立 Worker 检查前用 `pnpm exec wrangler types .wrangler/types/wrapped.d.ts --config wrangler.home.jsonc --env-interface WrappedEnv` 生成忽略提交的类型。未启动本地 Dev Server，未新增环境密钥文件。
- 公网检查使用 `pnpm check:skill:http --production --home`、`node scripts/home/check-tasks.mjs`。专用 `scripts/home/check-upload.mjs` 的 `--production-success` 与 `--production-failure` 会新增真实私有合成记录，后者还会产生一条死信，仅用于明确授权的线上验收。两者均不加入默认测试流程。

本阶段结束，未启动 Stage 06.4。
