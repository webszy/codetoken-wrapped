# Stage 07.V.3 — Automated Production End-to-End Verification

官方示例目标地址 [https://wrapped.codetoken.cloud/report/WalterAIBuilder](https://wrapped.codetoken.cloud/report/WalterAIBuilder) · **本次匿名 GET 返回 HTTP 404，真实报告未发布。**

**BLOCKED — VERIFICATION REQUIRED**

证据时间为 2026-12-24 UTC，生产请求集中在 16:34–16:36（北京时间 12 月 25 日 00:34–00:36）。以下是切换前核查及可独立执行的验证。

## 1. Executive Summary

[RC.F.2](stage-07.RC.F.2-final-blocking-fixes-report.md) 的本地修复已完成。[V.2](stage-07.V.2-production-migration-deployment-report.md) 暂停后，仓库已提交推送，生产仍在运行旧版。正式就绪命令返回 MIGRATION_REQUIRED，线上 Skill 未达到候选版本。按 V.3 前提停止生产写入类验收，未启动 V.2 的维护操作。已完成真实 Chrome 只读盘点、生产匿名 HTTP 核查、Cloudflare 只读核查及 85 项本地专项测试。

## 2. Production Deployment Baseline

| 项目 | 实测 |
| --- | --- |
| 本地候选 | main · `f5a3bb85514dbdc6b1949dd4fb6d62b948bc51f2`，V.2 冻结清单 434/434 项匹配 |
| 生产 Worker | codetoken-wrapped，Deployment `2d3bb6d2-8162-40cd-abeb-b1772e098c11`，Version `c4f6e379-5ef4-4e37-a767-32be258c9a5e` 仍为 100%，与 V.2 切换前相同 |
| 目标 | Home 账户及 WRAPPED_DB 指纹校验通过，生产域名、D1、队列和 ASSETS 绑定匹配 |
| 数据库 | 0000–0005，缺 0006_deletion_schedule 和 0007_home_control |
| Skill | 线上 2.1.0，SHA-256 `57c231f1a6784fa1248c0cb18b20d6c415a26787d0df6f4090fc889825e21d09` |
| 候选 Prompt | 要求 Skill 2.2.0，SHA-256 `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28`。本地 public 与 dist/home 相同 |
| Collector | 线上 Skill 唯一嵌入块 1.2.0，SHA-256 `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d`，与候选一致 |

`pnpm check:skill:http --production --home` 退出 1，首个失败点为 `Served bytes differ from the build for /skill.md`。这证明线上与候选制品不同。未签发线上动态任务，无法断言旧站自身的带凭证 Prompt 是否匹配。

## 3. Chrome Automation Results

通过用户指定的 Chrome 标签页确认登录态，打开 My 2026 Wrapped 后四种 Agent 均显示尚未创建及对应创建入口。只读取可见状态，随后关闭面板并确认回到首页。未点击创建、重新生成或删除。该盘点仅适用于当时会话，后续写入前必须重新核对。未读取、导出或记录 Cookie、Clerk Session Token 或上传凭证。

独立无痕窗口的浏览器连接中断，未取得可验证的匿名 Chrome 上下文。另用不带凭证的 HTTP GET 检查公开页面及私人接口。没有注销原会话。移动布局、代码雨交互、复制弹框、剪贴板及登录衔接均未完成验收。

## 4. Real Codex Verification

`codex --version` 返回 codex-cli 0.179.0，另有沙箱无法创建 PATH 别名的警告。仅证实可启动。未使用自造 Prompt 或旧站任务替代目标版本的 Collect Only、Full Workflow、Upload Only。真实采集、文件复用、审阅、确认及上传均 BLOCKED。

## 5. Real Grok Verification

`grok --version` 返回 1.0.46。未启动真实 Agent 采集、上传或生产消费。未读取本机 Grok 私人历史。

## 6. Other Agent Regression

本地 13 个测试文件共 **85/85 PASS**，失败和跳过均为 0。Claude Code 覆盖合成流式记录、统计合并和异常输入。Antigravity 覆盖合成 SQLite、CLI/IDE 归并、重复记录和损坏数据。四产品测试从候选 Prompt 使用的参数执行嵌入式 Collector 并验证私人 V1 JSON。另覆盖已保存报告归属、跨账号拒绝、不同 Agent 隔离、重复提交、删除撤权、迟到请求、寄语和 PNG 相关逻辑。没有将本地适配器结果计入生产验收。

```sh
node --disable-warning=ExperimentalWarning --test \
  scripts/collector/{claude,antigravity,end-to-end,skill}.test.ts \
  scripts/wrapped-{prompt,dual-mode,single-agent-scope,report-access,report-tasks,report-deletion,letter-png,upload,letters}.test.ts
```

## 7. Production End-to-End Results

| 匿名只读请求 | HTTP | 响应情况 |
| --- | --- | --- |
| /、/privacy、/terms | 200 | private, no-store |
| /api/reports/overview | 401 | private, no-store |
| /api/report-tasks/{随机测试 ID}、/api/reports/{随机测试 ID}/versions/1 | 401 | UNAUTHORIZED，private, no-store |
| /skill.md | 200 | max-age=0, must-revalidate |
| /_nuxt/C9n8jPFS.js | 200 | max-age=0, must-revalidate，未见 immutable |

未创建生产测试任务，故无可核对的提交回执、消息 ID、消费轨迹、D1 新版本或授权页面。匿名拒绝测试没有使用任何现有私人报告标识。

## 8. Report Lifecycle Verification

首次生成、重复提交、重新生成、历史、寄语、长图下载、单份删除及删除后重放均未在生产执行。已有本地回归通过。当前候选的个人阅读经 `useEnvelopeTask` 与 `usePersonalReport` 校验，服务端 `report-body.ts` 绑定所有者、任务、版本并核对摘要。年度长图由 `LetterReader.vue` 与 `letter-book.ts` 导出。未产生可供实测尺寸及解码的生产 PNG。

## 9. WalterAIBuilder Real Report Generation

**BLOCKED**。按要求须先完成合成报告生命周期。本轮未扫描 Walter 的 Codex 历史，未生成或上传真实统计、寄语。没有可批准的版本，未获得统计公开授权或独立的寄语公开授权。

## 10. Official Public Demo Verification

生产匿名访问 `/report/2026` 返回 200，包含信封资源。旧站首页仍指向该地址。目标固定地址返回 404。未启用任何通用公开能力。

**候选兼容问题**　[scripts/home/nuxt.config.ts 第 84 行](../scripts/home/nuxt.config.ts#L84) 接受 2026 和 WalterAIBuilder，但 [页面 validate 第 14–17 行](../app/pages/report/%5Byear%5D.vue#L14) 要求年份路径带 task 或 version。临时脚本直接抽取并执行候选校验函数，结果如下。这组结果只反映页面校验，不代表服务端授权或生产 HTTP。

| 输入 | 校验 |
| --- | --- |
| /report/2026 | false，与保留原 Demo 的要求冲突 |
| /report/2026?task={合成值} | true，仍需私人权限校验 |
| /report/WalterAIBuilder | true |
| 固定地址附 task 或 version | false |
| 其他任意标识 | false |

[页面第 74、182 行](../app/pages/report/%5Byear%5D.vue#L74) 显示候选公开分支使用示例卡片，尚无获准公开的真实持久化版本映射。按发现问题先记录的要求，未改冻结候选。建议单独恢复年份 Demo 兼容，固定地址仅在明确授权后绑定一个 Codex 版本，删除或撤销即停止提供，寄语单独授权。不得使用 URL 参数选择其他报告。

## 11. Worker, D1 & Queue Results

- 16:34:05–16:34:13 核对部署与配置。主队列和 DLQ 均为 0 条、0 字节，Cron 配置为每 10 分钟。没有用瞬时积压或配置证明消费成功、定时器执行或切换后恢复。
- 16:34:15–16:34:34 正式 `db:preflight:home --remote` 退出 0，3 份报告、2 个保存版本、4 封寄语，异常 0。`db:readiness:home --remote` 退出 1，MIGRATION_REQUIRED。聚合查询零写入。
- 待删和退役均为 0。1 个过期等待上传任务，1 条未保存正文的回执关联终止任务，发送租约 0。未变更任何记录。没有此次端到端业务对应的 Worker 错误、D1 查询异常、重试或 Cron 运行日志证据。

## 12. Test Data Cleanup

本轮生产创建、上传、重新生成、删除、公开均为 0。没有测试数据需要清理。未执行生产迁移、部署、回滚或 Cloudflare 配置变更。

## 13. Screenshots & Evidence

- 公开 HTTP 专项脚本 6 次匿名 GET，分别为首页、Skill、两条报告路由、任务与版本接口。另有控制面核查、基线资源检查及 Skill 检查，未将其计入这 6 次。未记录浏览器全部网络请求。
- 登录标签页浏览器日志中观察到 1 条 error，未确认来源，未保存可能含私人内容的原文。未留存账号界面截图。匿名浏览器中断，缺少独立匿名截图。没有上传、Ready、下载或官方示例发布截图。
- 临时受限目录 `/private/tmp/wrapped-v3.ons30qBf/` 中的 inventory、check、public、skill、route、tests 保留本次运行输出，可能随系统清理。主要结果已写入本报告。

## 14. Remaining Issues

首先恢复 V.2 的准入流程，取得停写、可恢复性及维护授权，采用受保护入口完成必要迁移、DATABASE_READY、部署和恢复。新站上线后重验 Skill 及公开资源，再盘点账号、确认合成报告操作范围并执行生命周期。真实统计仅在用户审阅后上传，官方示例、寄语公开及部署分别确认。双真实账号隔离按本轮要求暂缓。

## 15. Final Acceptance

| 验收项 | 结论 |
| --- | --- |
| 生产首页和法律页 HTTP、匿名私人 API 拒绝 | PASS |
| 生产匿名 Collect Only 与浏览器完整交互 | BLOCKED |
| 真实 Clerk 现有会话与管理面板只读访问 | PASS |
| Codex 真实执行 | BLOCKED |
| Grok 真实执行 | BLOCKED |
| Claude Code 合成回归 | PASS |
| Antigravity 合成回归 | PASS |
| 生产 Skill 对候选制品校验 | FAIL |
| Queue、Consumer、D1 生产闭环 | BLOCKED |
| 报告生成及阅读、长图下载 | BLOCKED |
| AI 年度寄语 | BLOCKED |
| 重新生成及版本管理 | BLOCKED |
| 删除功能 | BLOCKED |
| WalterAIBuilder 真实报告生成 | BLOCKED |
| 固定地址匿名 HTTP 200 | FAIL，实际 404 |
| 候选保留无参数的年份 Demo | FAIL，页面校验返回 false |
| 两个真实账号隔离 | NOT VERIFIED，本轮暂缓 |

**BLOCKED — VERIFICATION REQUIRED**。当前生产环境尚未达到 V.3 所需基线。
