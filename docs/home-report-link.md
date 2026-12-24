# 首页 My Link 与分享接口

## 当前接入范围

[首页账号组件](../app/components/auth/WrappedAccount.client.vue)通过 `useLoginModal` 打开 [Wrapped 登录弹框](../app/components/auth/LoginModal.vue)。生产环境内嵌 Clerk 的 `SignIn`，Google 和 GitHub 通过独立窗口授权，`useUser` 和 `UserButton` 负责会话状态、账号管理和退出。本地开发可以预览弹框及隐私说明，点击授权按钮会提示本地未启用登录。

[报告表](../scripts/home/server/database/schema.ts)已有年度归属、`status`、`share_id` 和 `is_public`。[任务接口](stage-06-2-report-tasks.md)需要任务 ID，[寄语接口](stage-06-4-multi-agent-letters.md)需要报告 ID。[Stage 07.7](stage-07.7-report-access-version-management-report.md) 增加了登录后的 My 2026 入口，通过 `GET /api/reports/overview` 获取当前版本、未完成任务及稳定的分享标识。无参数的 `/report/2026` 仍展示 Demo，带任务与版本参数的链接只用于本人阅读。

下列分享接口与 `/r/{shareId}` 路由是**待实现的契约建议**。目前 `reportLinksEnabled` 默认关闭，My Link 和分享菜单隐藏，My 2026 与头像独立可用。后端与报告页就绪后，在构建时设置 `NUXT_PUBLIC_REPORT_LINKS_ENABLED=true`，并确认 [Wrapped 路由白名单](../scripts/home/nuxt.config.ts) 已允许个人报告路由。如最终契约变更，同步调整[首页适配代码](../app/composables/useReportLink.ts)与[单测](../scripts/wrapped-report-link.test.ts)。

## 所有者分享接口（待实现）

沿用 Wrapped 现有接口约定，同源 Clerk 会话、服务端确定用户和报告年度、响应 `Cache-Control: private, no-store`。写请求校验 Origin 并只接受 JSON。浏览器不提交用户 ID、年份、分享标识或计数。

| 请求 | 成功响应与行为 |
| --- | --- |
| `GET /api/reports/me` | 查询当年已就绪报告。没有报告或仅有草稿时返回 HTTP 200 和 `{"success":true,"data":null}`。存在时返回下方快照，私密报告也返回相同路径。 |
| `POST /api/reports/me/sharing` | 请求体仅含布尔值 `isPublic`。仅主人能修改已就绪报告，幂等设置指定状态。成功后返回 HTTP 200 和提交后的完整快照。停止及重新分享都保留原始路径、内容和全部统计。 |

快照字段如下。

| 字段 | 约束 |
| --- | --- |
| `success` | 成功时为 `true`。 |
| `data.path` | 同源相对路径 `/r/{shareId}`，使用现有稳定的分享标识。路径段只含字母、数字、下划线和连字符，无查询参数和片段。 |
| `data.isPublic` | 布尔值，表示服务端已生效的分享状态。 |
| `data.views` | 非负安全整数。由服务端排除主人访问并去重，读取首页菜单不计入浏览。 |
| `data.likes` | 非负安全整数，由服务端返回当前有效的累计点赞数。 |

失败沿用 `{"success":false,"data":null,"code":"..."}` 和对应 HTTP 状态，如 401 会话失效、403 来源不符、404 写入目标不存在、409 状态冲突、429 限流、503 暂不可用。前端保留最近成功快照，下次展开重新读取。统计读取失败时暂停分享操作。发布成功而剪贴板被拒时保留公开状态，再点 Share 只重试复制。

## 分享页与 OG（待实现）

- `GET /r/{shareId}` 由服务端解析报告并校验访问权限。主人可访问已就绪的私密报告。私密状态下其他访问者看到 `This report is currently private.`，使用网站默认 OG 封面，不在 HTML、Nuxt payload、OG 或其他资源中返回私密报告数据。
- 公开时允许访客访问。切换状态后同步更新页面、数据及 OG 的访问控制和缓存，避免旧的公开响应泄露内容。寄语展示仍遵循独立授权约定。
- 联调时用主人、另一账号和匿名访客分别核验权限、统计去重、点赞计数、OG 及停止后恢复原链接。现有前端单测只验证客户端行为，无法证明服务端已实施这些规则。
