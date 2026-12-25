# My 2026 与报告分享

[Stage 08.1 验收记录](stage-08.1-public-report-sharing-report.md) 以单 Agent 报告为单位。[Stage 08.2](stage-08.2-views-likes-sharing-report.md) 在管理菜单接入 My Link、Views 和 Likes。此前拟议的 `/r/{shareId}` 和 `/api/reports/me` 未发布。正式入口沿用 [My 2026](../app/components/PromptBar.vue)，不需要构建开关。

## 操作

1. 登录后打开 My 2026。已就绪的单 Agent 报告显示 Private 或 Public。草稿、删除中报告和只读 Legacy 不提供分享操作。
2. Share 公开该报告的最新有效统计并复制链接。任何获得链接的人均可查看和下载。以后同一 Agent、同一年的新版本成功保存后替换公开内容。未完成或失败的尝试不改变链接内容。
3. 复制失败时用 Share 重试，也可手动选中地址。复制不会重复开启分享。My Link 在已公开时打开公开页，私人状态下打开仅本人可读的报告。Views 和 Likes 展示本报告跨版本的累计访问与当前有效点赞。
4. Review AI letters 展示当前版本已收到的原文。Publish this letter 只批准这一封。Make letter private 仅撤回寄语，保留统计分享。
5. Stop Sharing 关闭链接，并撤回当前寄语授权。再次 Share 使用原链接，仅恢复统计。删除永久退役该链接。已取得的副本无法追回。

## 接口

| 请求 | 用途 |
| --- | --- |
| `GET /api/reports/overview`，请求头 `X-Report-View: list` | 本人的报告概览，包含报告级 `isPublic`、`shareId`、`path`、`shareUrl`、`views` 和 `likes` |
| `GET /api/reports/{reportId}/sharing` | Owner 复核当前版本及可授权的寄语 |
| `POST /api/reports/{reportId}/sharing` | Owner 设置分享状态或单独授权某封寄语，详见[契约](stage-08.1-public-report-sharing-report.md#api-契约) |
| `GET /api/reports/public/{shareId}` | 仅返回当前获准展示的统计和寄语 |
| `GET /report/{shareId}` | 匿名阅读和 PNG 下载，关闭时包括本人访问也返回 404 |

Owner 写入从 Clerk 会话确定身份，并检查同源、JSON、请求大小和配额。链接采用独立 UUID v4。公开读取不接受历史版本或任务选择器。私人报告仍通过 `/report/2026?task=…` 打开。官方 Demo 保持 `/report/WalterAIBuilder`。
