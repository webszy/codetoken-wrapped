# Stage 07.F.2 — Decoupled Collection & Upload

**结论为本地 PASS。** 访客可以直接复制采集指令，在设备上生成完整 V1 文件并查看摘要。同一标签页登录后，可以复用该文件。已登录且没有对应采集记录的用户仍可一次复制完成采集、审阅和提交。真实第三方 Agent 与生产 Clerk 的联调尚未验证。

开发前核对了 [最终审查](./stage-07-final-review.md)、[F.1 数据安全报告](./stage-07.F.1-data-safety-deletion-reliability-report.md) 和现有实现。F11–F15 已完成本地回归，生产切换仍独立待验。此前同编号的[构建、缓存和 Owner API 工作](./stage-07.F.2-build-cache-owner-boundary-report.md) 单独记录。以下只列本次拆分的变更。

## 1. 工作流对照

原来生产首页在打开复制确认框前要求登录，访客只看到本地预览。登录后复制的报告 Prompt 同时包含采集步骤和上传凭证。现在仍使用同一个 PromptBar 和原有隐私确认框。

| 当前状态 | 主按钮 | 用户确认复制后 | 结束条件 |
| --- | --- | --- | --- |
| 访客 | Copy Prompt | Collect Only，仅 Part 1 | 本地摘要和文件位置，提示需要网页版时登录，随即结束 |
| 登录且当前产品和年份有复制记录 | Copy Upload Prompt | Upload Only，仅 Part 2 | 复用上次文件，未获得明确批准就停止 |
| 登录且无匹配记录 | Copy Prompt | Full Workflow，Part 1 接 Part 2 | 一次复制，采集后另行确认上传 |

Upload Only 弹框保留 **Collect again with Full Workflow**。用户可以在本次操作中切换到完整采集，也可以切回已有文件。无文件时 Agent 不会自行执行采集。

## 2. 统一 Skill 和本地文件

[Skill 模板](../scripts/collector/skill-template.md#L42) 升至 2.2.0。三种工作流共享一个嵌入式 Collector 1.2.0、原 V1 Schema、统计规范和单产品来源映射。原来的 Script Mode 和 Agent Mode 仍是两种本地采集实现，均可用于 Collect Only 和 Full Workflow。

- [Part 1](../scripts/collector/skill-template.md#L48) 只匿名读取并验证公开静态资源。要求在项目和云同步目录之外创建私有目录，运行原始 Collector 或离线 Agent Mode，完成 V1、统计一致性和来源检查。保留完整的 `report.json`、已核验的 `skill.md`、规范和 Schema。单独的本地 `review.txt` 记录执行模式与原始字节的 SHA-256，不改变 V1。Agent 在对话中显示安全摘要和可定位文件的相对路径或主目录别名。原始历史和完整 JSON 不进入对话。无可用数据或超限遵循原停止规则。
- [Part 2](../scripts/collector/skill-template.md#L85) 只读原对话对应的文件。来源不明确时先要求定位，禁止搜索磁盘、重扫历史或补算。找不到有效文件时明确要求先完成 Part 1。必须验证配套资源的摘要。原始摘要只用于核对，不能证明授权。文件变化后需要重新校验和审阅，无法确认来源或有效性时停止。
- [离线审阅函数](../app/constants/report-review.ts#L5) 由构建脚本注入 Skill，并复用于完整 Prompt。调用方提供实际的离线 V1 校验器或等价实现。函数重新读取文件、校验字节长度和编码、匹配年份及所有来源，返回摘要与 SHA-256。确认后再次读取并比较字节摘要，只返回允许提交的快照或错误状态。公开函数没有网络调用或凭证。110000 字节文件上限和服务端 120000 字节消息上限保持不变。

## 3. Prompt 生成与签发

[createWrappedPrompt](../app/constants/prompt.ts#L20) 生成 Collect Only，包含选择的产品、年份、下载地址及校验值，没有任务 ID、提交凭证、提交路由或执行上传的授权。[createTaskPrompt](../app/constants/prompt.ts#L61) 为两个登录流程统一校验产品、年份、UUID、凭证格式和过期时间，由任务 ID 构造固定站点提交地址。

| 样例 | Codex 2026 字符数 | 内容 |
| --- | ---: | --- |
| Collect Only | 4842 | 采集、校验、本地保存及停止条件 |
| Full Workflow | 12808 | 同一份采集说明、动态任务、审阅与一次性 HTTPS 请求示例 |
| Upload Only | 951 | 续传指令、已保存 Skill 的完整性校验值、产品、年份、任务、到期时间、凭证和地址 |

长度取正式站点地址和合成凭证的 JavaScript 字符串长度。短 Prompt 不带 Collector、采集命令或 Skill 全文。

## 4. 首页状态、权限与隐私

[useCollectionPrompt](../app/composables/useCollectionPrompt.ts#L11) 按年份和产品保存 `wrapped:collection:<year>:<agent>`。仅在剪贴板写入成功且身份、选择和操作仍有效时写入 `{agent, year, copiedAt}`。复制失败、操作中断和登录本身都不写入采集记录。刷新恢复最近成功复制的产品，各产品单独匹配。禁用存储时仅当前页面内存有效。新标签页和关闭后重开不保证恢复。该记录只能选择提示文案，无法证明本地文件存在、授权上传或恢复任何账号凭证。

[PromptBar](../app/components/PromptBar.vue#L204) 直接打开原确认框，移除了复制路径中的登录拦截。Clerk 原登录入口和身份来源不变。身份未确定时只提供本地采集。登录、刷新和切换产品不会自动创建任务或上传。登录用户主动确认复制后才调用 [usePromptTask.prepare](../app/composables/usePromptTask.ts#L118)。服务端仍区分新建和绑定 Report ID 的重新生成。已有终态报告沿用 My Wrapped 管理入口，冲突时不自动新建。

同一组件中仅在 GET 核实相同任务、凭证代次、等待上传状态和有效期后才可复用内存票据生成不同模式的 Prompt。刷新丢失票据时按原规则显式换签。身份或产品切换会取消在途操作、清空文本和票据。会话存储不包含正文、摘要、任务、用户标识或 Token。

登录、复制、隐私确认及 Part 1 摘要都不能代替 Agent 中对当前快照的明确同意。用户可查看本地全文、拒绝或批准。拒绝、静默、修改、过期或范围错误均停止发送。仅向指定地址发送批准的 JSON，凭证仅用于 Bearer 请求头。202 的排队或处理状态不表示已保存，只有 ready 才报告完成。查看进度和结果使用 My Wrapped。没有新增匿名账号、表、服务端 API 或队列，未改动报告版本、分享、删除、寄语业务和报告动画。

## 5. 本次修改文件

| 文件 | 变动 |
| --- | --- |
| [PromptBar.vue](../app/components/PromptBar.vue)、[prompt-privacy.ts](../app/constants/prompt-privacy.ts) | 复用原按钮和弹框，按工作流展示隐私说明与重采入口 |
| [useCollectionPrompt.ts](../app/composables/useCollectionPrompt.ts)、[usePromptTask.ts](../app/composables/usePromptTask.ts) | 复制分流、会话记录、票据复核和按模式生成 |
| [prompt.ts](../app/constants/prompt.ts)、[report-review.ts](../app/constants/report-review.ts) | 三种 Prompt 和共享离线校验 |
| [skill-template.md](../scripts/collector/skill-template.md)、[build-collector.mjs](../scripts/build-collector.mjs) | 分阶段说明、生成及工作流一致性检查 |
| [skill.md](../public/skill.md)、[collector-integrity.ts](../app/constants/collector-integrity.ts) | 重新生成公开 Skill 和版本校验值 |
| [check-skill-http.mjs](../scripts/check-skill-http.mjs) | 检查实际发布包的采集记录键与上传按钮，替换旧登录拦截标记 |
| [skill.test.ts](../scripts/collector/skill.test.ts#L96)、[wrapped-prompt.test.ts](../scripts/wrapped-prompt.test.ts#L356)、[wrapped-dual-mode.test.ts](../scripts/wrapped-dual-mode.test.ts#L204) | 新增四条自动化用例，保留原断言和测试范围 |

## 6. 自动化验证

| 场景 | 本地实测 |
| --- | --- |
| 访客复制、剪贴板拒绝、复制中切换身份 | 成功复制不调用任务服务，任务数量不变。失败与中断没有写入标记 |
| 采集与保存 | 从公开 Skill 提取原程序，按实际 Prompt 参数运行并写入私有文件。合成 Codex 样本为 120 tokens，V1 通过。运行时拦截 fetch，未触发上传 |
| 同标签页登录、刷新、切换产品、清空会话 | 恢复匹配的 Grok 记录并显示上传按钮。Claude 无记录走完整流程。过期年份、错误产品、损坏记录被忽略。清空存储后无提示继承 |
| 未采集便登录、找不到文件、非法 JSON、BOM、尾换行、错误年份或产品 | 可以取得短 Prompt。隔离目录中的审阅函数拒绝无效输入，无提交 |
| 复用文件、拒绝、过期、确认后修改 | 仅向离线函数提供读取该文件的回调和校验器。无历史和采集程序。非明确同意、过期和摘要变化下发送次数均为零 |
| 重新校验批准、重试、幂等 | 两次提交相同快照均为 202，队列仅一条。实际消费后状态 ready，持久化 JSON 与批准内容一致 |
| 直接完整流程、切回完整流程、账号隔离 | 两种采集模式均通过原完整请求和消费链。主动切换可复用已核验票据。换账号后没有旧任务或旧凭证 |
| 本地 Chromium，375 × 820 | 使用临时 Playwright 脚本、模拟 Clerk、剪贴板及任务响应。访客复制 Grok、同标签刷新后登录、上传按钮、切回完整采集均通过，未出现页面横向溢出 |

| 检查 | 结果 |
| --- | --- |
| `pnpm test:collector` | 61/61 |
| `pnpm test:wrapped` | 172/172 |
| `pnpm test:unit` | 393/393，包含上述套件，零跳过 |
| `pnpm bundle:collector`、`node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs` | 通过，四组合成向量和 Schema 一致 |
| `pnpm typecheck`、`pnpm typecheck:collector`、`pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit` 及对应 server 配置 | 全部通过 |
| `pnpm lint`、`pnpm registry:check`、`git diff --check` | 通过，注册表 9 组件 |
| `pnpm build`、`pnpm build:home` | 通过，根产物校验通过，专用构建准备 72 份公开文件 |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | Wrangler 4.114.0 通过，gzip 600.63 KiB，未发布 |
| 本地 Worker 的 `scripts/check-skill-http.mjs http://127.0.0.1:8796 --home` 和 `scripts/home/check-cache.mjs` | 通过，公开文件字节、匿名 API 拒绝、缓存和 45 个带哈希资源均通过。首次本地运行的 canonical 和上游地址不一致，统一 NUXT_PUBLIC_SITE_URL 与 --local-upstream 到回环地址后原断言通过 |

| SHA-256 | 校验值 |
| --- | --- |
| Skill 2.2.0 | `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| Collector 1.2.0，未变 | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| V1 Schema，公开与共享文件相同，未变 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 统计规范，未变 | `4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447` |

## 7. 尚未验证及上线注意事项

本阶段没有生产部署、生产迁移或真实用户数据访问。实际 Clerk OAuth、系统剪贴板权限、四款真实 Coding Agent 遵循指令的表现和线上上传仍需联调。Agent 的对话处理受其提供商与用户设置影响。自动化执行了采集、校验、审阅和服务端链路，不能保证外部 Agent 一定遵循每条自然语言指令。

需保留 Part 1 的私有目录。若文件丢失或配套 Skill 与短 Prompt 的校验值不符，应停止，不能自动重采或跳过校验。部署时需要同时发布首页和对应 Skill 资源。根构建仍提示原有 billing/history 的 ES2019 BigInt 兼容性和插件耗时警告，未在本次工作中修改无关计费代码。
