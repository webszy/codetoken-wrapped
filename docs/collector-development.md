# CodeToken Wrapped · Stage 03.3–03.5 开发与验收

已完成本地实现与 03.5D 验证。[首页](../app/pages/index.vue) 根据选择生成带独立 SHA-256 的 Prompt。[Skill](../public/skill.md) 包含整个 Node 脚本，使用者无需安装 Collector 或 npm 包。Nuxt 生成的静态路径为 `/skill.md`。目标地址为 [wrapped.codetoken.cloud/skill.md](https://wrapped.codetoken.cloud/skill.md)，本轮未发布到生产站点。

采集器只读所选工具的本地历史，结果仅覆盖设备上仍可核实的记录。边界到本地 V1 JSON 和摘要为止。未添加登录、业务 API、上传、业务数据库、报告页面、邀请或支付逻辑。

## 使用和复核

用户端需要支持原生 SQLite、Zstandard 和 IANA 时区的 Node。已验证 macOS、Node 24.19.0。脚本以 Node 22.19+ 的 22.x 及 Node 24.11+ 为目标。Windows 和 Linux 的路径逻辑使用 Node 原生路径与用户目录函数，未在这两种系统上实机验收。

| 首页选择 | `--agent` | 可读取的历史范围 |
| --- | --- | --- |
| Codex | `codex` | Codex 会话、归档和状态库 |
| Claude | `claude-code` | Claude Code 主会话与子代理 |
| Grok | `grok-cli` | xAI Grok Build CLI 已留存的完成事件 |
| Antigravity | `antigravity` | CLI 与 IDE 分开检测，可分别用 `antigravity-cli`、`antigravity-ide` |
| All | `all` | 自动发现以上五个已适配 ID，不扫描其他目录 |

未选择来源或重复传入相同选项时拒绝运行。年份默认 2026，省略时区时采用设备时区。统计起点为当地年度第一刻，截止时间取下一个当地年度起点和采集时刻中较早者，不含截止点。没有数据时保持原选择。以下命令在项目根目录执行，真实报告只写标准输出。

```sh
node public/collector/wrapped.mjs --help
node --disable-warning=ExperimentalWarning public/collector/wrapped.mjs --agent codex --year 2026 --timezone Asia/Shanghai
pnpm collect:wrapped --agent all --year 2026 --timezone UTC
pnpm debug:codex --year 2026 --timezone Asia/Shanghai --summary
```

调试命令默认仅给出发现与状态。加 `--summary` 会输出读取会话数、有效记录数、去重与补充数、来源、时间范围、已观测用量、模型和警告，不含原始标识。调试中的 `observedTokens` 是保留记录的统计。最终报告还会根据覆盖情况隐藏不完整的细分。调试用 `--root` 指定 Codex 测试根，独立脚本的 `--home` 指向包含各工具子目录的合成主目录。两者均使用绝对路径。

## 分阶段结果

### 03.3A · Codex

实机运行 Codex CLI 0.179.0。解析器开发前对已知目录作只读结构核验。初次发现 735 份会话文件，其中普通 JSONL 43 份、Zstandard 692 份，包含 4 份归档。出现了新旧事件混合、多个会话头、子代理和不同的线程与会话标识。实际库为 `state_5.sqlite`，核验了 `threads` 的 id、rollout_path、tokens_used、created_at、updated_at、毫秒字段及 model。只检查字段类型、结构和脱敏计数。

- 根据 [Codex 目录优先级](https://learn.chatgpt.com/docs/config-file/environment-variables) 使用顶层 `sqlite_home`、`CODEX_SQLITE_HOME` 或 Codex 根。根由 `CODEX_HOME` 或系统用户目录下的 `.codex` 确定。仅识别顶层简单引号路径，只选数字后缀最大的状态库。数据库不可读时保留可信 JSONL，避免叠加旧库。
- 按响应标识折叠 `token_usage_record`，以线程和会话头关联，按响应或匹配轮次的模型归属。仅用事件时间。缓存与推理作为输入、输出的子项，不重复累加。原始总量与细分冲突时隔离。
- 旧 `event_msg/token_count` 使用累计快照的前值作基线，对照最近增量和稳定调用边界。跨年前值只参与差分。重复快照、估算和限额更新不计。累计回退、继承和混合来源无法确认独立时保留可信子集。实机发现一次线程内轮次切换与响应同刻的旧快照，最终隔离该快照。不同响应即使用量相同也分别计数。
- JSONL 已关联的会话不再用 SQLite 总量或差额补齐。仅在完全位于统计窗口内且可排除重叠时加入线程总量。不给会话总量虚构模型、日期、小时、请求或活动。只知道会话存在时仅增加会话数。有独占写锁、不完整 WAL 或异常结构时降级，不执行修复或迁移。
- 12 项 Codex 自动化测试通过。除上述情形，还覆盖归档副本、恢复、fork、父子响应、压缩输入、损坏与超大行、符号链接、时区、截止点、零与未知、只读及脱敏。

### 03.3B · Claude Code

2 项合成测试通过。以 `CLAUDE_CONFIG_DIR` 或 `.claude` 下的 projects 为根，按请求和响应标识归并主会话及 subagents 的流式快照，只计有终态证据的 assistant 用量。未缓存输入、缓存读取和创建分别加一次，缺失字段保持未知。未采用无法排除明细重叠的 stats-cache，无法恢复已清理历史。实机只有一条合成占位消息，返回 `no_data`。真实历史的终态字段仍待核验。

### 03.3C · Grok Build CLI

3 项合成测试通过。实机在 `GROK_HOME` 或 `.grok` 的 sessions 结构中发现 75 个完成事件，其中 73 个有真实 usage，均通过完整输入加输出校验。该批模型不在 V1 白名单中，归入 unknown。ACP 按 prompt_id 等事件标识去重，不把上下文占用当作消耗。

依据 [xAI 的 headless 用量说明](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/14-headless-mode.md) 分开处理缓存。仅处理已留存的 headless.json 或 headless.jsonl 终态，缺事件时间时不推断。仅采用核实的模型调用数，不用主代理轮数替代。模型分项完整对账后才采用，否则整轮归 unknown。父轮可能包含子代理，无法分离时不追加子会话。对不完整标记和 ACP 重叠作降级处理。

### 03.3D · Antigravity

CLI 与 IDE 分别检测 `.gemini` 下各自的 conversations。实机未发现 CLI 库，IDE 候选目录没有可读会话。当前仅支持经过合成样本验证的 SQLite 和 Protobuf 布局，不能承诺具体实机版本。依据 [Tokscale 字段研究](https://github.com/junhoyeo/tokscale/blob/main/crates/tokscale-core/src/sessions/antigravity_cli.rs) 和[时间字段变更记录](https://github.com/junhoyeo/tokscale/issues/1184)，限定读取 gen_metadata.idx/data 与步骤类型 15 的 metadata。按生成时刻或步骤关联，模型枚举不计作 Token。

3 项合成测试通过，覆盖两种时间定位、未知布局、冲突副本、损坏 Protobuf 和不透明文件。只接受带响应标识且输出拆分可核实的布局，缓存字段缺失时完整输入可能未知。不支持的布局报告 `UNSUPPORTED_LOG_FORMAT`。不推测缺失时间，不解密、不启动 IDE 或 RPC。

### 03.3E · 发现与调度

2 项测试通过。先限制选择集合，再实例化 Adapter。All 不实例化仅预留的 ID。未检测到、无可用数据、不支持与解析失败分别报告。单源失败不会阻断其他来源。

### 03.4A · 清洗与去重

1 项联合测试通过，覆盖非法数值、私有模型别名、同响应标识跨工具与 IDE 导入副本。各来源先按自身语义归并，再执行 `assertUniqueLocalUsage`。独立工具的同名 ID 不合并。Antigravity 两端响应标识和计量一致的导入副本保留 IDE 归属，冲突时隔离。标识仅在本地内存中使用。

### 03.4B · 聚合

2 项聚合测试通过。合成 440 Token 分别按工具、模型、日期和小时核对，其中 80 个会话 Token 只进入未归属分区。Grok 一次完成轮次的两个已核实模型分项保留两次模型调用和一次活动。不同维度的未归属量可能重合，不跨维度累加。

### 03.4C · 报告 JSON

5 项生成测试通过。每个最终报告均经过 V1 严格结构和一致性校验。测试还用 Ajv 验证导出的 JSON Schema，检查敏感标记、未知会话、异常计数、零值和重复运行。总量只汇总可核实部分，细分缺失时输出 null。只有会话证据时不创建模型或时间行，不能确认完整的调用数时保持 null。

[完整合成示例](../scripts/fixtures/wrapped/synthetic-collector.valid.json) 可由 [report.test.ts](../scripts/collector/report.test.ts) 重新生成并逐字段核对。Codex 两条重复记录只纳入一次 120 Token，Claude Code 的 95 Token 另计。下面摘录该示例的 `summary`。Claude 没有推理细分，因此汇总为 null，保留对应的部分覆盖警告。

```json
{
  "tokens": {
    "totalTokens": 215,
    "inputTokens": 190,
    "outputTokens": 25,
    "cachedReadTokens": 100,
    "cacheCreationTokens": 30,
    "reasoningTokens": null
  },
  "modelRequests": 2,
  "sessions": 2,
  "agentCount": 2,
  "modelCount": 2,
  "activityEvents": 2
}
```

### 03.5A · 独立脚本

2 项测试通过。复用已有 esbuild 与 Zod，保留许可，打包时只允许所需 Node 内置模块。独立目录、限制文件访问、无项目依赖的执行测试覆盖压缩文件、无效选项和时区。第二项检查打包源码、Skill 及 Prompt 摘要是否同步。Zod 导入调整仅用于减小打包体积，重新导出的 V1 Schema 与 03.2 逐字节一致。

### 03.5B · Skill 生成

生成文件包含参数、环境检查、隐私规则、失败处理和完整 JS。1 项提取测试通过，覆盖 CRLF、拒绝篡改和拒绝覆盖已存在的脚本。Skill 结构通过 skill-creator 的 quick_validate.py。开发校验所需 PyYAML 仅安装在临时目录，不进入发布文件。

### 03.5C · 首页 Prompt

复用现有 URadioGroup 与 PromptBar，标签、采集参数和背景选项同步。五个选项和三个来源地址的 Prompt 测试通过。本地 Chrome 在宽度 1360 和 375 像素下逐一点击五个选项，核对复制的参数、站点来源与 SHA-256，页面无水平溢出。首页、Skill 与组件预览均可访问。浏览器测试模拟剪贴板并限制为本地页面。

### 03.5D · 端到端与真实记录复核

- 2 项端到端自动化测试通过。使用首页实际参数提取并执行内嵌代码，分别核对单选、Antigravity 双来源和 All。第一组合成样本的 Codex、Claude、Grok、Antigravity、All 各为 128、25、10、36、199 Token，CLI 与 IDE 的同一响应只算一次。源文件及数据库逐字节不变。没有真实 usage 的来源返回 null。
- 另一组隔离样本使用上面的 215 Token 示例。独立 Codex 验证按 Skill 提取执行，All 为 215，Claude 单选为 95。Claude Code 2.1.347 与 Grok Build CLI 1.0.112 分别以本机模拟模型响应驱动各自终端工具，执行读取 Skill、核对摘要、提取并运行脚本的测试命令，均得到 V1 和 215。该检查验证客户端工具执行链路，不代表真实云模型自主理解指令，也不证明这些客户端存在真实历史。未调用外部模型。未进行 Antigravity 客户端实机执行。
- 真实记录使用 2026 年 UTC 窗口，固定截止 `2026-12-20T00:00:00.000Z`。独立只读探针核对了 30,904 条唯一 Codex 响应，记录数和原始总量之差均为零。另有 104 条通过累计差分核验的旧格式记录。SQLite 独立补充为零，回退行为通过合成库验证。All 同时纳入 Codex 和 Grok，覆盖为 `partial`，未能排除重叠、口径不全与缺失记录的情况均保留警告。个人 Token 总量仅在本地验收反馈中列出，不写入项目样例或静态分发目录。
- 此次 Codex 输入约 932 MB，包含压缩文件。固定截止全流程约 6.2 秒，峰值常驻内存约 459 MiB。复用单个时区格式器后，同一数据集对照测试的峰值从约 1.23 GiB 降至约 433 MiB，统计值不变。最终独立脚本按运行当时的截止时间执行 All 约 7.9 秒，输出通过 V1、Ajv 和敏感标记检查。测量受本机负载和历史增量影响。
- Nuxt 生产构建成功。输出目录内的 Skill 和独立脚本与源产物逐字节相同，客户端包内存在对应 SHA-256。尚未部署或进行公网验收。

## 验证命令与结果

以下命令在项目根目录执行。各专项测试已包含在全量单测中，数量不重复累加。

| 校验 | 结果 |
| --- | --- |
| `pnpm bundle:collector` 和 `node scripts/build-collector.mjs --check` | 生成成功，内嵌脚本、独立脚本和首页校验值同步 |
| `pnpm test:collector` | 35 项全部通过 |
| `pnpm test:wrapped` | V1 专项 30 项全部通过 |
| `pnpm test:unit` | 223 项全部通过，失败 0，跳过 0 |
| `pnpm typecheck:collector` 和 `pnpm typecheck` | 采集器和 Nuxt 类型检查通过 |
| `pnpm registry:check` | 7 个组件通过 |
| `PATH="$PWD/node_modules/.pnpm/node_modules/.bin:$PATH" pnpm lint` | 通过，使用项目现有的 ESLint 可执行文件 |
| `pnpm schema:wrapped` | 导出前后 SHA-256 与 Stage 03.2 一致 |
| `pnpm build` | 本地构建成功，仅有构建插件耗时提示 |

可用 `pnpm dev` 启动本地站点，在首页切换 Agent，再访问 `/skill.md` 和 `/dev/design-system` 复核。本次使用已经运行的开发服务器。没有执行部署命令。

## 文件与调用关系

`cli.ts` 接收选项，`collectReport(choice, options)` 依次调用 `dispatch`、`clean`、`aggregate`、`validateReport`。报告从受控字段重新构建，只有通过校验的结果进入标准输出。需要单独检查 Codex 时可调用 `new CodexAdapter({ year, timeZone }).collect()`。返回的本地记录含去重标识，禁止直接打印或序列化。V1 接口也提供 `detect()`、`read(window)`、`coverage()` 与 `warnings()`。

| 路径 | 本轮变更 |
| --- | --- |
| `scripts/collector/files.ts`、`local.ts` | 新增流式文件、只读 SQLite、窗口与覆盖工具及 Adapter 基类 |
| `scripts/collector/codex.ts`、`claude.ts`、`grok.ts`、`antigravity.ts` | 新增四组解析器，Antigravity 分别实例化 CLI 和 IDE |
| `scripts/collector/dispatch.ts`、`clean.ts`、`aggregate.ts`、`report.ts` | 新增发现调度、清洗去重、分维度聚合和最终报告 |
| `scripts/collector/cli.ts`、`debug.ts`、`tsconfig.json` | 新增独立入口、Codex 调试和类型检查配置 |
| `scripts/collector/testing.ts` 及同目录 `codex.test.ts`、`claude.test.ts`、`grok.test.ts`、`antigravity.test.ts`、`dispatch.test.ts`、`clean.test.ts`、`aggregate.test.ts`、`report.test.ts`、`bundle.test.ts`、`skill.test.ts`、`end-to-end.test.ts` | 新增合成输入辅助函数与自动化测试 |
| `scripts/fixtures/wrapped/synthetic-collector.valid.json` | 新增可复现的完整合成报告 |
| `scripts/build-collector.mjs`、`scripts/collector/skill-template.md` | 新增打包、生成和产物同步检查 |
| `public/collector/wrapped.mjs`、`public/skill.md`、`app/constants/collector-integrity.ts` | 新增脚本和摘要，更新公开 Skill，三者均由打包命令生成 |
| `app/constants/prompt.ts`、`app/pages/index.vue`、`scripts/codex-collector.test.mjs` | 修改选择联动、动态提示词与原有入口测试 |
| `shared/wrapped/coverage.ts`、`schema.ts`、`time.ts` | 导出既有覆盖函数、调整 Zod 导入、复用单个时区格式器。V1 接口、校验条件及计量语义保持原样 |
| `package.json`、`pnpm-lock.yaml` | 新增开发脚本，将已有 esbuild 版本声明为直接开发依赖 |
| `README.md`、`docs/agent-field-mapping.md`、`docs/collector-development.md` | 更新入口说明与协议文档索引，新增本验收记录 |

原 `public/collector/codex.mjs`、`public/collector/schema.json` 和 V1 的 `shared/wrapped/report-v1.schema.json` 已核对基线，内容未变。
