# Stage 07.RC.V — Final Release Candidate Verification

2026-12-24 至 12-25（UTC+8） · CodeToken Wrapped · **FAIL — FIX REQUIRED**

## 1. Executive Summary

**暂不进入生产维护窗口。** 六项原反例均按审计路径重新运行。RC-003 在连续调度下通过，但在周期性漏跑与租约、退避双故障叠加时，健康报告可能永久得不到清理机会。复测 91 份报告、1,000 个模拟时槽，900 次实际调度没有选中最后一份。仅调整漏跑时槽就能恢复。详见第 14 节 RCV-01。本轮未修复任何代码。

- 其他五项在候选代码和已覆盖的环境内通过。全量 414、Collector 61、Wrapped 193，均零失败、零跳过。独立安装、两套构建、发布包本地 HTTP 检查和隔离迁移回滚通过。
- 生产只读预检 3 份报告、2 个保存版本、4 封寄语，异常 0。实际登记到 0005，就绪检查正确返回 `MIGRATION_REQUIRED`。待应用的 0006 本身不构成本轮技术失败。
- 旧版可读测试通过，但 HEAD 原样回滚后若放开写入，旧请求可以新建另一份报告并签发凭证。必须限制回退权限并演练安全写入路径。真实认证、同构队列和停止写入的证据仍有缺口。
- 按 [RC.F 交付报告](stage-07.RC.F-consolidated-release-candidate-fixes-report.md)和[最终审计](stage-07-final-release-readiness-review.md)定位反例。已复核 AGENTS、README、各 F.1–F.5 报告、guarded-migrations 说明、检查器、发布入口与 Home 配置。本报告引用本轮复跑结果。未提交、推送、修改业务代码或 SQL、改动生产配置、执行生产迁移或部署。生产未创建或删除任何数据。

## 2. Frozen Release Candidate

| 项目 | 本轮记录 |
| --- | --- |
| 分支 / HEAD | main · `b7ad628dd8fea36560867eee03becea5b7e19f3b` |
| 冻结前 Git 状态 | 已跟踪文件修改 54，暂存 0，未跟踪 31 项，其中项目文件 30，另有无关的 .openidea/ |
| 冻结目录 | `/private/tmp/wrapped-rcv.3sgsJL`，验收副本 run，另有 HEAD 对照 old、浏览器测试副本 ui |
| 候选文件数 | 428，包括前轮报告、新测试、预检与发布脚本、全部迁移及锁文件。验收报告在冻结后新增，不参与自身散列 |
| 整体指纹，清单 SHA-256 | `d0895590f85819e0ece1bc71cf3ff1ecb4410450150841d44f7b1cad58e348a4` |
| frozen.tar.gz SHA-256 | `a6dcd3d8118e362400b958050ce8e790b050390d3b8a7595cc4f34db57a7c64c` |
| 排除 RC.F 报告后的 427 项 | `97be65e9d2dad99b086b72ac7019b7dae92d0c9429f45117b58c00b3cb5c9f63`，逐行对比原清单仅多 RC.F 报告 |
| pnpm-lock.yaml | `89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a` |
| Skill 2.2.0 | `adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28` |
| Collector 1.2.0 | `e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d` |
| V1 Schema 1.0.0 | `c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030` |
| 统计规范 | `4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447` |

用 `git ls-files --cached --others --exclude-standard` 枚举，剔除 .openidea/，按 LC_ALL=C 排序，逐文件 `shasum -a 256`。未打入私有环境文件、授权凭证、编辑器目录、运行数据库、node_modules 或临时产物。完整文件清单内嵌于文末，格式为小写十六进制、两个空格、相对路径、LF。验收后工作树与隔离副本均通过 428/428 复核。归档含文件元数据，内容比对使用清单指纹。临时路径不承担长期制品保管职责。**不得仅从当前 HEAD 上线**，整改后需重新固化并重新验收。

Home 迁移文件 SHA-256 如下，七份与前一阶段均一致。

```text
0795c1e2388bb5ac5c57341a79c490237e8091aaac2ff35fdc4882ed4987e643  scripts/home/drizzle/0000_report_tasks.sql
370d0147e3d582df4457831a02837dbd9804642e796b5a00c8d5d183543d956f  scripts/home/drizzle/0001_report_upload.sql
c56d555d6576989b51776952047e74ce7d4ffa9fe05fdcc1ac4150e67fd0a3cb  scripts/home/drizzle/0002_report_letters.sql
f2607f48ecb1f16982996ab385a93abdafe1e3e5222411f2ec61b2d740ddda01  scripts/home/drizzle/0003_reliability.sql
4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e  scripts/home/drizzle/0004_single_agent_reports.sql
5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea  scripts/home/drizzle/0005_report_deletion.sql
5258bc8cf7a015fdd6dc50fad32d574719b0eed7a1cbe4ae3f7702cba72b8508  scripts/home/drizzle/0006_deletion_schedule.sql
```

## 3. RC-001–RC-006 Regression

| 编号 | 独立执行与结果 | 判定 |
| --- | --- | --- |
| RC-001 | 用拒绝网络的 fetch 探针运行原审计版和候选的正式 --check --remote。旧版在 fetch 前失败，候选进入 fetch 后因模拟断网安全退出。正常生产读见第 6 节 | PASS |
| RC-002 | 强制在隔离 0005 直接调用删除与恢复分别报缺 delete_started、delete_due。正式就绪路径在到达发布回调前拒绝此库。补齐 0006 后检验第 7–8 节场景 | PASS |
| RC-003 | 前五份故障的原反例首轮清完第六份。扩大窗口并引入周期性漏跑后仍存在确定性饥饿，见 RCV-01 | **FAIL** |
| RC-004 | 8 报告、12 版本、4 寄语，破坏首份 queued 指针后概览任务 1 → 0，预检 latestTask=1。扩大为 211 份并分别在 0005、0006 阻断错误输入 | PASS |
| RC-005 | 用 HEAD 与候选真实 usePromptTask 和 Owner handler 组合测试。旧客户端请求候选无新增、无凭证，旧页面不解析新响应头，必须公告刷新。旧版回滚写风险见 RCV-02 | PASS，限候选接管写流量 |
| RC-006 | README:3–21、56–104、130–136、188–214 及 guarded-migrations/README.md 与 package.json、UI、路由和实际命令相符。保留历史 All 兼容说明，无新建 All 或先登录采集指引 | PASS |

### 只读入口与指针

- `scripts/home/migrate.mjs:81–102` 和 `preflight.mjs:8–28,67–105`。CLI 子进程以只读 SQLite 网络替身执行真实多行 SQL，超时、异常结果、rows_written 非零、内容损坏全部阻断。非白名单 SELECT、附加语句、写 PRAGMA、INSERT、UPDATE、DROP、ALTER 均零网络请求。敏感字段及合成标记未出现在预检输出。
- 另用 `gates-extra.mjs` 在 query_only 库模拟 D1 响应。211 报告、316 正文、105 寄语分别发起 4、41、5 次分页查询，含末尾空页，实测每页上限 100、8、32。旧 All 与单来源混合合法。单独改摘要触发 digest，替换正文触发 digest、schema、letterLink。
- `preflight.mjs:44–50,95–99` 用 intent 最大序号而非完成时间。两代库各测空指针、有值悬空、跨报告、回指旧任务及两类正文异常，共 12 个场景全部拒绝，迁移写回调及异常发布回调均 0。另跑错用户、年份、Agent，合法无任务、过期、失败、混合 Legacy 和分页删除。删除中允许最新任务已被分批清走，其他关联检查仍执行。合法 0006 的独立模拟发布回调 1 次。

### 删除调度复测

| 场景 | 结果 |
| --- | --- |
| 原审计 6 份、前五份租约写失败 | 时钟 1,000–5,000 秒每千秒一轮，五轮 pending 均 5，failures 为 5/5/0/5/0。第六份首轮清完，撤故障后 7,000 秒清零 |
| 连续 600 秒调度，6/20/100 份，前 5/15/95 份租约失败 | 健康部分分别在第 1/2/10 轮清完 |
| 100 份、前 95 份领取及退避双失败 | 连续时槽第 9 轮清完后 5 份。解除故障并跨过退避期，上述四组全部清零 |
| 已领取但页事务失败 | 前 5 份首轮页失败 5、持久失败合计 5，第六份下一轮清完。丢失领取响应未提前抢占租约 |
| 大报告与并发 | 5 份各 33 个任务，首轮每份剩 17 个，第二轮短报告完成。另测 60 份、两次并发恢复各最多 5 页，6 轮退役 60，空跑无重复退役 |
| 删除不可逆 | 18 版本及寄语、页回滚、持有旧票据、晚到主队列和 DLQ、消费者最终写入前删除均通过。撤权立即生效，分批期间不谎报物理完成 |
| 同时漏跑和双失败 | 11 份及 91 份反例均稳定复现，健康报告无清理机会，详见第 14 节 |

### 跨版本与文档

| 客户端 → 服务端 | 实测 |
| --- | --- |
| HEAD → HEAD、候选 → 候选的合法新建 | 各 201、1 份、返回对应 Prompt |
| HEAD → 候选（删除后） | 400 INVALID_REQUEST，X-Wrapped-Recovery 为 CLIENT_UPDATE_REQUIRED，0 份、无凭证。旧脚本显示通用错误 |
| 候选 → HEAD | 创建及重新生成均 400，0 新增。候选提示刷新并核查 My Wrapped |
| 候选旧 Report ID → 候选 | 删除后 409 REPORT_CONFLICT，0 新增。客户端未自动降级或重签 |
| 旧生产者 → 新消费者 | 隔离 0005 用旧服务生成 Ready、待消费统计和寄语。升级后候选两条均 ack，2 报告、2 保存版本、1 寄语 |

实际比对 HEAD Skill 2.1.0 与候选 2.2.0 字节，旧 SHA-256 为 `57c231f1a6784fa1248c0cb18b20d6c415a26787d0df6f4090fc889825e21d09`，与新版不匹配。下载器完整性失败测试通过，三种候选 Prompt 均固定当前摘要。恢复路径为停用旧 Prompt、保留 JSON、刷新、核对任务、重新复制、重新校验和明确批准。旧程序无法显示新增文案，维护期间要直接告知用户。未声称真实外部 Agent 已执行该提示。

文档核对覆盖四种 Agent、三种模式、复制与授权分离、Legacy 禁止重建与重签、预检和就绪分离、仅应用缺失迁移、Home 专用部署入口和故障回退。根 SaaS 模板与 Wrapped 的配置不可混用。生产命令只审核入口，未执行写操作。

## 4. F01–F16 Regression

| 项目 | 复验重点 | 结果 |
| --- | --- | --- |
| F01 | 单来源接收与消费，Antigravity 双端，旧 All 数据 | PASS |
| F02 | 历史版本按游标分页，新增版本不移动下一页，授权隔离 | PASS |
| F03 | 第二页弱网、动画中 503、撤权、退出、切号 | PASS |
| F04 | 发布目录 _headers 及实际 HTTP，稳定资源可更新 | PASS，本地 |
| F05 | 本地处理、服务商边界、统计和寄语分别授权 | PASS |
| F06 | Owner 认证、Origin、写限流在前，流式 1,024 字节上限，拒绝不访问业务库 | PASS |
| F07 | 750 ms 加载、2.4 秒刷新、空态、失败重试、取消与迟到 | PASS |
| F08 | Nuxt 根 SSR 及独立 Home 构建 | PASS |
| F09 | 独立安装执行 eslint . | PASS |
| F10 | 真实 Chromium 多标签选举、接管、终态、跨账号及降级 | PASS |
| F11 | 候选按 Report ID 再生成，删除优先、主动重建、旧请求隔离 | PASS，禁止旧版混写 |
| F12 | 单一故障及连续时槽恢复通过，复合故障存在饥饿 | **FAIL** |
| F13 | 单次概览展示 Legacy 五个历史来源，终态不掩盖其余任务，归档限制保留 | PASS |
| F14 | 正式远端入口、历史正文、回执、指针、寄语与异常阻断 | PASS |
| F15 | 待执行迁移的部分索引提前，原 SQL 未修改，七组合成历史一致 | PASS |
| F16 | /privacy、单份和所有报告、账号申请、下载、备份与邮箱 | PASS |

## 5. Core End-to-End Verification

使用冻结代码的 Collector、Skill 内校验函数、Owner 服务、上传处理器与消费者。独立脚本 products.mjs 以隔离合成历史作为输入，按产品验证，未读取用户本地会话。真实 Clerk、外部 Agent 和 Cloudflare Queue 由测试替身或本地调用代替。

| 产品 | 预期与实际总 Token | Collect Only | Upload Only | Full Workflow |
| --- | ---: | --- | --- | --- |
| Codex | 120 | 通过 | 通过，版本 1 | 通过，版本 2 |
| Claude Code | 95 | 通过 | 通过，版本 1 | 通过，版本 2 |
| Grok Build CLI | 10 | 通过 | 通过，版本 1 | 通过，版本 2 |
| Antigravity | 36 | 通过，CLI/IDE 去重 | 通过，版本 1 | 通过，版本 2 |

1. 每个产品先匿名生成 Prompt，检查无 API、票据及任务新增，保存完整 JSON。Upload Only 在仅包含保存文件的目录执行审阅，不重新采集。Full Workflow 另行执行采集及授权，同产品绑定既有报告生成第二版本。另有独立直建与无 Node 的 Agent Mode 对照测试。
2. 每条上传先拒绝，再改变文件字节，分别返回 DECLINED、CHANGED，均未入队。重新审阅批准后 202、消费 ack、Ready，重复提交不二次入队。核对 4 个独立报告、8 个版本和 8 封单独确认的合成寄语。另一账号看不到任务、正文、寄语和概览。逐份删除后剩余数按 3、2、1、0 下降，退役 4，外键异常 0。
3. Chromium 149.0.7827.55 在 1366×900 与 390×844 触摸模拟中，四产品匿名复制零写入。登录状态注入后点击 Upload Only 或直接 Full 各建一个 Codex 任务。四条浏览器链路全部开封、翻页、下载，PNG 均为 1600×4344、6,974,915 字节。其他产品的上传与寄语由服务级测试覆盖。
4. 两端阅读第二页经历离线、500/502/503/504、429、超时后保留位置，正文仅 1 次。正常动画期间 503 未重复开封，401、403、404 终止访问。Legacy 5 个入口只需一次概览。多标签脚本在 6.6 秒和 11.7 秒分别观察到两页、三页、分账号、降级累计请求 3/4/4/4 和 4/5/6/6。关闭或隐藏负责人后接管，Ready 独立复核、登出、换号与跨页删除通过。
5. 测试副本过早注入模拟登录时出现首页文本 hydration 警告。另以未注入身份的发布包检查首页、隐私、条款，两种视口均 200、零 hydration 警告，匿名复制成功且零 POST。该对照不能替代真实登录后首屏验证。

## 6. Production Read-Only Preflight

本轮实际执行时间为 2026-12-24 15:54:51–15:55:16 UTC。通过已有授权的 Wrangler 身份在内存传递凭证。正式检查前核对账户、codetoken-wrapped、WRAPPED_DB 和配置的数据库 ID 联合指纹，匹配。仅统计历史与结构，不输出私人标识。首轮 pnpm 启动环境与安装环境不一致，命令未进入预检。统一隔离环境后以下为有效复跑结果。

| 项目 | 本轮实测 |
| --- | --- |
| `pnpm run db:preflight:home --remote` | 退出 0，reports 3、versions 2、letters 4、errors {} |
| `pnpm run db:readiness:home --remote` | 退出 1，同样的历史计数和零异常，MIGRATION_REQUIRED |
| 实际登记 | 0000、0001、0002、0003、0004、0005，名称顺序与项目一致 |
| 结构 | 排除平台内部对象及登记表后 7 张表、21 个显式索引、24 个触发器。与 0005 前缀重建的 52 项 DDL 对齐 |
| 在途统计任务 | 1 条数据库活动状态，其中 1 条 awaiting_upload 已过期，queued/processing 为 0，不能视为可继续上传 |
| 在途寄语任务 / 待删除报告 | 0 / 0 |
| 只读约束 | 所有 D1 查询响应均检查 rows_written 为 0。未运行任何生产写入、清队、恢复或配置操作 |

该结果只代表本轮读取时点。待处理状态不等于真实队列深度。切换前需重新核对过期任务有无提交预留、消息、旧投递及应保留的凭证状态，不自动重签或删除。接口依据见 [D1 Query API](https://developers.cloudflare.com/api/d1/methods/query/)。

## 7. Database Migration Readiness

**MIGRATION REQUIRED**。Stage 07.V.2 在重新获准后，仅当登记与结构仍为本轮基线，才允许执行 `0006_deletion_schedule.sql`。此迁移新增 delete_started、delete_due、delete_failures、delete_lease，替换部分索引及冻结触发器。旧待删行的起始时间只能作为等待下界。禁止在生产重放 0004、0005。

- `node scripts/home/migrate.mjs --init-local` 用 Wrangler 本地 D1 从空库完成 0000–0006，登记 7，预检 0/0/0，DATABASE_READY。逐表对照 0006 Drizzle 快照列名、类型和索引属性，quick_check 为 ok，外键异常 0。
- 另在本地 D1 从混合 0003 升至 0005，8 份、12 版本、4 寄语，分类 6/2。制造同名索引冲突使 0006 中途失败，结构与登记仍为 0005，原列散列和外键一致。移除测试冲突后只补 0006，登记 7。SQLite 另测含正在删除报告的失败回滚及重试，保留删除标记。0004 最后触发器失败回滚原测试通过。
- 旧生产者消息切换及隔离恢复测试见第 13 节。未调用生产 D1 恢复接口。实际生产 D1 执行时长、恢复权限和停写能力仍未验证。

**本地性能回归**。下列为 `db:benchmark:home` 在隔离 SQLite 中对照原 0004+0005 与既有待执行优化计划的一次测量，单位 ms。原始顺序 → 提前建立索引。

| 数据集 | 两迁移合计 | 归属回填 | Codex/Legacy | 已存版本/寄语 |
| --- | --- | --- | --- | --- |
| 100 单版本 | 6.27 → 4.75 | 4.29 → 2.88 | 100/0 | 100/0 |
| 100 多版本 | 7.35 → 6.24 | 4.31 → 2.98 | 50/50 | 200/100 |
| 500 单版本 | 47.65 → 17.79 | 43.56 → 13.68 | 500/0 | 500/0 |
| 500 多版本 | 105.84 → 34.64 | 82.72 → 14.18 | 250/250 | 1000/500 |
| 1000 单版本 | 494.99 → 36.59 | 421.52 → 29.13 | 1000/0 | 1000/0 |
| 1000 多版本 | 249.49 → 94.79 | 183.46 → 28.92 | 500/500 | 2000/1000 |
| 10000 混合 | 42128.98 → 1554.76 | 40750.52 → 276.86 | 7500/2500 | 15000/5000 |

七组结果均一致，27 个索引，外键及完整性检查通过。归属相关子查询从 `SCAN report_submissions` 变为 `SEARCH report_submissions USING INDEX submissions_report_version (report_id=?)`。一次性 report_id 回填仍按提交扫描并按主键查任务。该对照不代表本次生产 0006 的耗时。

## 8. Release Artifact Verification

macOS arm64、Node 24.19.0、pnpm 11.24.0、Wrangler 4.114.0。独立 HOME、PATH、node_modules，使用离线包存储副本及已有缓存元数据。初次指到了缺包的缓存，改取项目实际包存储，重新解压冻结归档完成安装。未修改锁文件。回环端口初次被沙箱拒绝，类型生成和依赖的 Worker/Server 类型检查首次未通过。开放本机回环权限后原命令复跑及整体验收均通过。浏览器测试副本单独补跑 Nuxt 根 prepare，未改业务文件。

| 运行项 | 实际结果 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 947 个包，校验 34,510 文件，8.4 秒 |
| `pnpm run test:unit`、`test:collector`、`test:wrapped` | 414/414、61/61、193/193，与基线一致，失败及跳过均 0，子集不重复累加 |
| `pnpm run lint`、`typecheck`、`typecheck:collector`、`registry:check` | PASS，9 组件 |
| `pnpm run db:check`、`pnpm exec drizzle-kit check --config scripts/home/drizzle.config.ts`、`pnpm run db:benchmark:home` | PASS |
| `node scripts/build-collector.mjs --check`、`node scripts/collection-spec.mjs` | PASS，4 向量、V1、Skill、Collector、Prompt 摘要一致 |
| `pnpm exec wrangler types .wrangler/types/wrapped.d.ts --config wrangler.home.jsonc --env-interface WrappedEnv` | PASS |
| `pnpm exec tsc -p scripts/home/tsconfig.worker.json --noEmit` 及同目录 tsconfig.server.json | PASS |
| `pnpm run build`、`pnpm run build:home` | PASS，根模板 billing/history.get.ts:48 的 ES2019 BigInt 警告仍在 |
| `pnpm run check:release:home` | PASS，内部再次 414 项通过，两次打包各 2,720.43 KiB，gzip 604.78 KiB |
| `pnpm exec wrangler deploy --dry-run --config wrangler.home.jsonc` | PASS，独立首轮 2,753.56 KiB，gzip 609.29 KiB。最终构建后另带 --outdir 复核 2,720.43 KiB |
| `node scripts/home/check-envelope-tabs.mjs`、`git diff --check` | PASS，冻结副本使用原 Git 对象及独立索引副本，原工作树亦通过 |

**正式入口核验**。`package.json:9,41–42` 的 deploy:home 指向 `scripts/home/check-release.mjs --deploy`。`check-release.mjs:17–58,62–100` 检查目标及维护声明，调用 verify:home、prepare --check、类型及 dry-run。只复制一次 Worker 到 code/worker.mjs 和静态目录到 assets，以同一个临时配置执行 no-bundle 演练、本地服务和后续发布回调。`release-gate.mjs:5–11` 在回调前强制重新检查实时数据库、再次检查目标。无自动迁移，未调用真实发布。独立执行 check:release:home 后未来的部署会重新构建，必须在正式作业内再次验收同一份包，不能用前一次运行的大小证明字节一致。

用模拟回调重跑伪造登记、漏登记、错误目标、构建或远端异常、缺索引、缺触发器、坏正文和指针，均阻断。另对最终构建的打包副本核对 Worker、配置、Skill 与 _headers 哈希，合法 0006 路径仅一次模拟回调。独立复核 Worker SHA-256 为 `56e7508de93714f97c363812a14ee08dcb1d800dd01f538c8c78db581316c86b`，72 文件静态清单摘要 `3dfd282b2efa5299a30027e881590a5a3a2d6622ce688ff4d380e6bc6f85b70e`。不是生产已上传的制品。

本地 workerd 实测 44 项哈希资源一年 immutable，latest.json 为 no-cache，26 项稳定资源 max-age=0, must-revalidate。71 份公开文件逐字节核对及 _headers 规则均通过，5 个 HTML 和 8 个匿名 API 响应 private, no-store，匿名 API 全部 401。已验证示例、未开放路径、稳定资源及法律页面。生产 CDN 另验。

## 9. RC-007 Product Decisions

**PENDING**。Stage 07 只验收本地统计、登录、授权上传、生成、私人阅读与下载、AI 寄语、版本、重新生成及删除。公开 URL、公开权限、SEO/OG 和分享入口留至 Stage 08。GA4、行为埋点、业务和传播统计、看板留至 Stage 09。以上延期项不计本轮缺陷。年度评级、称号及 Not rated 保留现状，尚无产品批准记录，未自行定义规则。

## 10. RC-008 Environment Coverage

**PARTIAL**。仅有生产只读授权和本地隔离环境，未找到已授权的同构测试站及专用双账号。未创建付费资源、启用系统权限或改变浏览器安全设置。

| 能力 | 本轮状态及证据边界 | 应补齐阶段 |
| --- | --- | --- |
| Clerk 登录、回调和退出 | BLOCKED，只有模拟身份和真实匿名响应 | 申请 V.2 前，测试域名及真实测试账号 |
| 两个真实账号隔离 | BLOCKED，合成账号正反向检查通过 | V.2 前，核对会话切换和权限拒绝 |
| 四种真实 Agent 执行 Skill | NOT VERIFIED，四产品合成输入及两种采集实现已测 | V.2 前在受控历史上验证各模式和拒绝路径 |
| Cloudflare Queue / DLQ | BLOCKED，模拟队列、实际消费者代码 | V.2 前，同构环境验证暂停、延迟、重投和旧消息 |
| Cron | BLOCKED，本地调用恢复函数，未触发生产定时器 | V.2 前，修复 RCV-01，验证跳轮、恢复及定时器重启 |
| D1 Migration | PASS，本地 D1 隔离迁移和回滚。远端同构恢复未验证 | V.2 前确认受控恢复演练、备份和权限，生产迁移仅 V.2 |
| 真实设备下载 | NOT VERIFIED，双视口 Chromium 下载通过 | 按发布支持范围在 V.2 前实机补证 |
| Safari / Firefox | Safari 27.0.1 WebDriver 拒绝会话，未改设置。未找到 Firefox 安装或对应运行时 | V.2 前按承诺的支持矩阵补测 |
| 生产 HTTP 缓存 | NOT VERIFIED，仅本地打包后的实际 HTTP | V.3 对比真实域名及边缘响应 |
| 生产完整报告生成 | NOT VERIFIED，本阶段禁止线上造数 | V.3 经授权的测试用户完成全链路及清理 |

本轮不可用的关键证据包括真实授权成功链路、停写及恢复能力、可信回滚包。即使技术缺陷关闭，也须取得这些证据后再评估准入。生产独有结果留在 V.3，不要求现在制造生产数据。

## 11. Maintenance Window Checklist

> RC.F.2 运维更新　以下第 11–13 节保留 RC.V 当时的证据。当前切换按 [README](../README.md#wrapped-发布顺序) 和 [0007 阻写及恢复流程](../scripts/home/guarded-migrations/README.md) 执行。若仍在 0005，只补 0006、0007。旧 HEAD 永不恢复写入，未验证阻写或读取安全时维持维护状态。

以下仅供后续 Stage 07.V.2 获授权后执行。**当前不放行**。每步需有负责人、UTC 时间、结果和可核查证据，敏感记录置于受限运维系统。

| 顺序 | 操作 | 进入下一步所需证据 |
| --- | --- | --- |
| 1 | 核准再次复验后的完整候选及目标 | 清单、锁文件、旧版本标识和对应资源包、目标账户及绑定指纹，阻止并行发布 |
| 2 | 核实恢复能力 | D1 可用恢复窗口、恢复点与执行权限，已演练停写及删除保护，持有独立对账记录 |
| 3 | 公告维护与旧页刷新 | 要求保留本地 JSON、停止旧 Prompt、刷新并核对 My Wrapped，说明切换后的审阅批准 |
| 4 | 阻止新的所有写入 | 覆盖主域名、旁路入口、Owner 创建/重签/取消/删除、统计与寄语提交、人工及批处理。以维护规则命中和源站零业务写确认 |
| 5 | 排空并暂停后台写 | 停止 Cron，核对传播与最后一批退出。对账已接收提交、延迟重试和死信，暂停主队列及 DLQ 投递，禁止 purge，等待全部在途执行结束 |
| 6 | 冻结状态下重新检查 | 满足第 12 节停写证据后，记录最终恢复点，生产历史预检无异常，当前登记明确 |
| 7 | 仅执行待应用迁移 | 若仍为 0005，仅运行 0006 一次。未知漂移立即停止 |
| 8 | 核对迁移后数据 | 登记、四列、部分索引、冻结触发器、外键、历史计数、摘要、指针、待删和退役对账一致 |
| 9 | 执行正式就绪检查 | 退出 0 且 DATABASE_READY。其他结果均停止 |
| 10 | 发布本作业验收过的 Worker 与 ASSETS | 部署回调复用同包，记录真实版本和路由。确认配置是否重新启用 Cron 或投递，禁止旧新混写 |
| 11 | 只读生产冒烟 | 线上首页、法律页、匿名拒绝、Skill 与资源摘要、私有缓存、路由及绑定正确 |
| 12 | 有序恢复 | 确认新消费者后恢复投递，监控积压及重试；核对 Cron，观察一轮，再开放获准流量。清除冻结声明，解除人工写和并行发布限制放在最后 |
| 13 | 转入 Stage 07.V.3 | 实际登录、受控生成、阅读、寄语、下载、删除与旧消息回放安全性，记录真实缓存和运行指标 |

## 12. Migration & Deployment Runbook

**停写证据**。`WRAPPED_WRITES_FROZEN=confirmed` 仅为操作人声明。不能据此断言已完成停写。先在同构环境演练并证明有权执行下列动作。

1. 从实际路由及绑定列出所有写入者。确认旁路域名、旧客户端和人工 D1 权限都受控。记录维护规则生效版本与命中，使用无副作用探针核实拒绝发生在处理器之前，核查旧 HTTP 请求结束。不能仅凭首页维护文案判断。
2. 核对主队列 codetoken-wrapped-submissions 和死信队列 codetoken-wrapped-dead 的投递状态、存量、最老年龄、延迟重试、最后一次消费时间及执行中批次。暂停投递不会禁止新入队。现有主队列批量 10、并发 2、重试延时 30 秒，DLQ 批量 5、并发 1、延时 1,800 秒，禁止靠短时空队列推断无延迟任务。锁定 Cron 修改并核对最近执行槽及结束日志。未确认全部写源停下时不迁移。
3. 等待配置传播、在途请求和批次结束。至少两次独立读取登记、结构、提交预留、任务状态、版本及寄语、删除与退役记录的受保护摘要，比较变更时间、D1 写入指标和源站、队列、Cron 日志。覆盖原定时触发边界，延迟消息另行逐项对账。条数相同仍可能原地更新，不能只比数量。任何新增写入、未知消费者、缺失恢复记录或监控盲区均停止并重新建立基线。
4. 写入停止后记录最终可恢复书签、旧 Worker 与资源版本、核查时间、未完成删除及退役证据。维持外部写入封锁直至恢复步骤。若发布会重建触发器，提前验证独立的阻写手段或受控重启时点。确认数据库和恢复准备均已满足后才可允许后台写入恢复。

**后续获批作业命令顺序**。将只读、迁移、发布权限分离，目标与凭证经受保护进程注入，不写入命令或报告。发布凭证需满足脚本对目标 D1 的只读复核。严禁直接对 Drizzle 目录或根 SaaS 配置执行生产操作。

| 节点 | 命令与判断 |
| --- | --- |
| 已冻结 | `pnpm run db:preflight:home --remote` 必须为 0。再运行 `pnpm run db:readiness:home --remote`，仅在已证实 0005 且唯独缺少 0006 时允许 MIGRATION_REQUIRED 进入迁移分支 |
| 独立迁移 | 获批且确认停写后才设置声明，执行 `pnpm run db:migrate:home`。若已为完整 0006，跳过迁移。登记变化或错误先调查，不手工补登记 |
| 迁移复检 | 重跑上述两条只读命令，比较冻结证据和实际 DDL，检查 reports_delete_due、freeze_deleting_report 及四个删除字段，两命令均须成功 |
| 正式发布 | `pnpm run deploy:home`，确认构建、no-bundle 冒烟、目标与实时就绪全部通过。禁止裸 Wrangler 另行构建发布。该命令不执行迁移 |
| 发布核查 | 在同一次构建目录使用 `pnpm check:skill:http --production --home`，另核对线上缓存及匿名响应。审批恢复主队列与 DLQ，检查触发器，观察错误率、积压、最老等待和删除失败分项。出现异常立即恢复维护封锁 |

已对照项目锁定版本的帮助和 [Wrangler 命令](https://developers.cloudflare.com/workers/wrangler/commands/)、[队列暂停与清空的区别](https://developers.cloudflare.com/queues/configuration/pause-purge/)。这份清单未在生产执行。

## 13. Rollback Runbook

所有回退先暂停新写、投递与 Cron，保存版本、事务、积压和删除对账证据。若权限状态不确定，同时关闭私人报告读取。各层独立核查。

| 失败点 | 处理及复开条件 |
| --- | --- |
| 数据库迁移执行失败 | 比较登记和真实 DDL，确认是否整笔回滚。若仍为完整 0005，保持旧版本受限运行，调查后重新预检。若部分生效或不一致，保持封锁，禁止盲重试 |
| 迁移成功但 Worker 发布失败 | 保留通过检查的 0006，确认实际流量版本。优先前向修复，或切到已验证能读当前结构的版本。旧版写操作保持关闭，见 RCV-02 |
| 新 Worker 核心接口异常 | 隔离异常流量，查绑定、鉴权和错误率，回退到验证过的代码，并单独核查静态资源版本。未核对权限及删除约束不恢复写入 |
| 消费者与消息不兼容 | 保留队列和 DLQ，不清空、不盲目重放。核对两代消息、预留、幂等回执及凭证轮次。先切兼容消费者，再小规模恢复投递并监控 |
| ASSETS 或 Skill 版本不一致 | 暂停复制与提交，核对 Worker、HTML、latest.json、哈希 chunk、Skill、Collector、规范和 Schema。恢复同版本资源组合，稳定路径重新验证，旧页面刷新，不跳过摘要 |
| 登录失败 | 确认 Clerk 域名、回调、绑定及会话校验，保持未验证请求拒绝。真实测试账户登录、退出与跨账号隔离通过才复开 |
| 生成或删除异常 | 暂停相关入口，检查已入队回执、租约、失败阶段、最老删除时间。保留 deleting 撤权、退役和用户已确认的删除，禁止重签、隐式重建或清空积压 |
| 必须恢复 D1 | 在无私人访问的隔离区核对书签、时间和影响范围。先重放撤权及删除，核对退役 Report ID、Share ID、凭证轮换/撤销、任务取消、新提交及队列状态。复验外键、历史指针和旧票据拒绝后再决定是否复开 |

**实际演练范围**。本地模拟发布回调抛错后，旧服务可在 0006 读取 Ready 和 Queued。SQLite 保存点回放证明删除前的历史行会重新出现。在私人访问关闭的假设下，依据独立保存的合成删除决定重新执行删除，再向主队列及 DLQ 各投递旧统计和寄语，全部 ack，原任务不可见，另一账号仍 Ready，预检 1/1/0。另做反向对照确认旧写接口不可直接恢复。

[Worker 回滚](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)不能还原 D1 数据或队列状态，需独立验证旧资源和路由。实际 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) 还受可用恢复窗口限制。**无法证明已删除报告不会重新公开或恢复私人访问时，禁止恢复私人服务。**

## 14. Remaining Findings

### RCV-01 · P2 · RC-003 / F12 在周期性漏跑时仍可能长期饥饿

**位置**　`scripts/home/report-deletion.ts:96–126`，特别是第 119–125 行的应急窗口计算与第 101、107 行的本轮去重。`wrangler.home.jsonc:18` 每 10 分钟触发一次。`scripts/home/worker.ts:20–23` 直接调用恢复函数。

**复现步骤**（仅隔离 0006 SQLite，模拟时钟，无生产注入）

1. 建 11 个 deleting 行，等宽递增标识、相同到期时间 100、开始时间 90。前 10 个用测试触发器令租约 UPDATE 和失败退避 UPDATE 都中止，第 11 个无故障。
2. 模拟 144 个十分钟时槽，只在偶数时槽调用 `resumeDeletions(db,600*i)`。另以奇数时槽数据库不可达模拟相同漏跑。每个可用时槽均可访问第 11 行。
3. 首窗固定取前 10 个。第二窗以 `floor(now/600) % ceil(n/10)` 选取，共两个窗口时偶数时槽永远重复首窗。本轮 seen 又跳过已尝试的行。只要这一周期持续，健康报告就没有执行机会。
4. 放行一次原本会漏掉的时槽，或改变漏跑相位，其余条件不变。再扩大为 91 份、前 90 份双失败，仅漏掉每 10 个时槽中余数为 9 的那一个。

| 待删 / 故障 | 模拟时槽 | 实际调度 | 尝试次数 | 健康完成 | 对照 |
| --- | ---: | ---: | ---: | ---: | --- |
| 11 / 10 | 144 | 72 | 720 | 0 | 放行第 145 槽立即完成。改为漏偶数槽，第 1 槽完成 |
| 91 / 90 | 1,000 | 900 | 17,000 | 0 | 放行第 1,009 槽立即完成。漏跑余数改为 8，第 9 槽完成 |

**影响和建议**　两组解除故障后退役数均正确、外键无异常。缺陷影响物理清理及时性和重复开销，未观察到已删除内容重新可读。该反例要求双写故障与漏跑周期重合，不代表线上已经发生。建议让应急窗口依据实际成功调度进度推进，轮转信息独立于无法写入的报告行，避免重复首窗。保留每轮 5 页、20 候选上限、租约和撤权。加入漏跑、跨重启、并发以及 10/90 个阻塞行的对照回归。仅跳过首窗不足以解决多个备用窗口按周期漏跑。本轮未修改实现。复验脚本 phase.mjs、cadence.mjs、rare.mjs 位于隔离目录。

### RCV-02 · P2 · 回滚限制，不能直接启用 HEAD 旧写入口

**位置与复现**　HEAD `app/composables/usePromptTask.ts:22–29` 只发送 agent，HEAD `scripts/home/server/services/report-tasks.ts:35–69` 可在缺报告时插入。隔离 0006 完成删除及旧消息回放后，候选绑定退役 ID 的请求被拒绝，报告数仍 0。改用 HEAD 的同账号、年份、Agent 旧服务请求，实际出现新 ID 并签发凭证，原 ID 仍退役。

**影响和建议**　旧服务无法区分旧重新生成和新建。没有还原原正文，但可能违背用户删除决定。此项为回滚和混流风险，候选对该旧请求的 400 保护已验证。预演只读回退或准备保留操作意图校验的兼容版本，切换规则须阻断旧写流量。在同构环境复验前禁止直接把 HEAD 当作可写回退包。脚本 rollbackcontrol.mjs 位于隔离目录。

## 15. Final Acceptance

| 维度 | 判定 | 理由 |
| --- | --- | --- |
| RC-001–RC-006 | FAIL | 5 项通过，RC-003 扩展故障反例失败 |
| F01–F16 回归 | FAIL | 15 项在所列范围内通过，F12 重开 |
| 核心业务流程 | BLOCKED | 本地贯通通过，外部身份与真实执行证据不足 |
| 数据安全 | FAIL | 撤权、历史校验与消息隔离通过，健康报告清理仍可能无限推迟 |
| 迁移与回滚程序 | BLOCKED | 本地迁移与故障回滚通过，实际恢复能力与可安全复写的回退版本未证实 |
| 发布门禁 | PASS | 正式入口连接工程及实时就绪检查，错误路径未发布 |
| 候选版本冻结 | PASS | 428 个文件，两处复核一致 |
| 生产数据库 | MIGRATION REQUIRED | 实际到 0005，待应用 0006 |
| RC-007 产品决定 | PENDING | 等级、称号、Not rated 待确认 |
| RC-008 环境覆盖 | PARTIAL | 见第 10 节 |

**最终结论为 FAIL — FIX REQUIRED。** 建议先关闭 RCV-01、验证 RCV-02 回退约束，补齐切换前环境证据，再冻结新候选并重跑独立复验。本轮不申请执行生产切换。

<details>
<summary>冻结文件清单及逐文件 SHA-256（428 项）</summary>

```text
fed0f38a5bacb9d08a1246fc9f73d66a4dd4c4ab54f03e9f330e6fd766d4f3df  .gitignore
46da51caf6f437fd227a11c112082e935fe59bc09759de61edd063f161533308  AGENTS.md
50527dc21d988c8798759bff69d04a2718ccf99ea60aef1d073d1cd57ac22071  README.md
21000737539331aa6e9cb739bbf52634f602ca88f86f9d3cfdad2f14029128dd  app/app.config.ts
e8f7b4ff45919407b8c4080b431ff357a2f87e820bfa9f3d21eeecf5828dbd64  app/app.vue
b1c3cf752ce51172e7edd5e3856a12bc00edbdb42444bde1ed701a1491b7bdf3  app/assets/css/letter-reader.css
17e3eb8bdded6f6170ad80669771ad2d74b2f57996db1bcec4bdc2a1d18561bc  app/assets/css/main.css
1c6e909a4586b2314a7b3b768413895132bc50779c2d75225c30f116560e5000  app/assets/css/report.css
29ce6f111d9711289b1fd868acb034c302dddb56183cb4884340e42c9cedbebe  app/assets/css/wrapped-login.css
958903e57777fddc0a65ec7b76758ed5c55ea21bf57e5eacebbfacfa2f257c09  app/assets/css/wrapped-sign-in.css
add9d7531d1b21646317a8958e38fc727506fa39d24bdecb44154d943c82753a  app/assets/letter/marks/LICENSE
663b6c6036d4b6591926c4dcc86c7389ec6fe3befb63aebc65c2f733509abb7e  app/assets/letter/marks/antigravity.svg
06549cf6d8cacd688ed083fd7957ac8e41a8922187a107d77c4f06de80df04f7  app/assets/letter/marks/claude.svg
d02ee48dd47c957f79765ab438f5a76b76e3dea604b640ed08a68a01d8b77d83  app/assets/letter/marks/codex.svg
0a104518b4f99b2dee442ee9f437bc24818dcfbbbc40d0d3d7419b9d51e7bec1  app/assets/letter/marks/grok.svg
000080128790ada223fd9edd89264e8206b4a80a110b6ab69f68a3a35f512737  app/assets/letter/observatory.webp
4d468260a9419e3e285ea1659fefcd5368758af4ca16cf9f38230fd19f5a42d9  app/assets/letter/portrait.webp
f1345e2e4e6503628bfc9cebd8c6c88c35189262b32a3bd011f869ffc9425d65  app/assets/letter/wrapped-site.svg
57a8af51820bfc92ee5826a799eeaf25a34761bf1c3f080174b8d0cb051482ab  app/components/CreatorProjectDock.vue
bbcaa5d825e1d5099faddf63a96a7491560a5d97eb9f039ead6d8b2e913011e4  app/components/CyberpunkCodeRain.vue
467177deffe3401f03c846c3c653d79f7abfbbe2038470543cb1b2a3e2048975  app/components/PromptBar.vue
5ee91b1a8dfb553d500a8b9f8c94efe0b0b93a161dc7910622cf6397e3f76b08  app/components/auth/Actions.vue
3e25334931412a027c84cb260bb04bae3ba77c1b2c73b1aa15b3861b61826ec8  app/components/auth/ClerkActions.client.vue
74a5931df20521b06e1abde2fa9bb088e09fa38acf3ff62227bb479f24892541  app/components/auth/ClerkLoginPanel.client.vue
af803a867cab9a85c6ad38f5e887fde941f188617797a8282f03463006280b3f  app/components/auth/LoginModal.vue
5f67eb8c732307a8f9f629e8cb4d8d6a44be69d83646b2d182d74b4e6581e943  app/components/auth/LoginPanel.vue
72a553d689ee6a9309486b7f5483e997b65b62254eae405ac37bdf08c4196cea  app/components/auth/WrappedAccount.client.vue
a9c99c17e23f3ecd9029627d821c710e8e0e916c86ca00ff509736110b6d0a19  app/components/billing/Account.client.vue
4142a6b5c4a7f1f1a3940fedb0add4b58b27936bc9f3c86ebd6f585022244e4c  app/components/billing/CheckoutButton.vue
352864158b88ccaae176059bbb3fdedd5ee6e4fd74736ecebb50c210898fd3dc  app/components/billing/ClerkCheckoutButton.client.vue
2719328810f1e0281edb6e86025454792ae9337d21d1873c55aba54ad78f6f5a  app/components/billing/PaymentStatus.client.vue
a8ea28438981ea903dae8362d6cd5ac4a75893623d97bcd0d4a876c6fdd162fd  app/components/billing/Plans.vue
c01e37c24ae2a18a2d89c4d86ab9479d8f9a20035fedbc0c1f86dc03ccd42a1c  app/components/marketing/Article.vue
3ca1694254074f9e0c13e5fc7adbb3716a1a8f12b72ba67d7b95e6a4e67181f5  app/components/marketing/FeatureGrid.vue
85677287dcec1796d96b2fd9ad4da1de0a571f1a17fcfae68cc12503fc1a027a  app/components/marketing/Hero.vue
871c34892dbce50e96cb03be50d81f0ea0ab6574e0e7693bd29b383891ddf280  app/components/marketing/LegalDocument.vue
8eed38a4c5ab409b452b43e13ee3760a20896b48959ac72273f3d711880715d5  app/components/marketing/LegalLinks.vue
748a480b95330117952f551e33cc3969018d73de5242149cf463048abd18a497  app/components/marketing/SiteFooter.vue
66ef00f812fff7aa7b39f8f0a5b3cc4d601f5da1b9dd74d0dd7f36f38388eb6d  app/components/marketing/SiteHeader.vue
55606abc4aa8ee029b7e15956f4fce5283b72c9997d8ea42646d74eeea1ba22a  app/components/report/LetterCollection.vue
e4ee0e1230cf4750c0dcf9ef05a6d870aaa548af951757b1a267221a34dba928  app/components/report/LetterLedger.vue
e40c7d7aac09fd80f4b9beb881006f6593648b74f7f39e57c8d4204c54e5c0bf  app/components/report/LetterReader.vue
ff2e306be5888ed56d6f86311fdb2da92e87eb86de86384e78b0a90d9ea0abcd  app/components/ui/AsyncState.vue
30b0069e9ce474811736b105796754e70dd03381dd3cc51d58a91bc38f677d54  app/components/ui/Metric.vue
a16f563a5b485c041b7b4eded11cc0ec78569bd2dbc8cafebc4ad5d51e5d30aa  app/composables/useCollectionPrompt.ts
653b4e688d02a2bd981474d7b58aad930d038cbfb1d2fb775d4f556a2381ef0a  app/composables/useEnvelopeTask.ts
414f1623d4795fbfd4fd121b8694eafcc35577bfa57bf7c19832ba694dd93c34  app/composables/useLetterPlayback.ts
e48445823fd5f85ff0dd9d2f28cbad1e0bc80549a695eaeb954f1a45a7f72fc6  app/composables/useLetterPrompt.ts
d97775c06f1f6ef9ccbeae551da1477666fe35e7f6fe4d0559b3c42b5b34b05c  app/composables/useLoginModal.ts
cac52475b45b1c97f470173edf47bf431dfa0d8446eed1434b125edfb704f482  app/composables/usePersonalReport.ts
1e6a8b7d54eca271d4dbd8431ad8264dec3d1889c65352d7c3b0857cfcdb1bbd  app/composables/usePromptLogin.ts
6abe5841e6360ab46929b24e53eb11d9eb0e275bc66e2212eb0bee65bd274d79  app/composables/usePromptTask.ts
5ce04fc5bbbbd45b2608c5b1557f83070752e871c12a08455cd3b0658562b911  app/composables/useReportAccess.ts
3f2787ecb39ca5221fdee9bd7c4f65f21d8c419954fd626474d7338e6f45e14b  app/composables/useReportLetters.ts
ef115b4a59e92ae52029c6499dc3fa96186d2aac0c1a33ce6c0bedf9af8b98de  app/composables/useReportLink.ts
a55a6dbb09bed74502e60d9e50cf7d01d24d9a3dd1dc23ad145cdfc90f87eda7  app/constants/collection-integrity.ts
4dba8c181cac8cbcded58630241f522b4ab6c9c3b3aee92b2b9f1ad58a342197  app/constants/collector-integrity.ts
13490103b713aadbbec73c2abe152ebf03d719cee5b1e2969e89c5d136256b1e  app/constants/creator-projects.ts
7f0b8cc3a88d065ade1b0c7d882402701d43fd6a4b0d85b7583ab78e8c539cbe  app/constants/featured-report.ts
66f4e0f82146233ecc54bdbac0b7c31a182de2978dd4a783df9c239d9c998806  app/constants/letter-prompt.ts
9f7c52d19c8adb3a4853986530c642e76a40b6018f93da8b703881f5ecc1f7d7  app/constants/prompt-privacy.ts
f8587d0d97f94eaf3f3fb0f4638969199be439a44ee110f596948ecfcda3489c  app/constants/prompt.ts
4e29ab15a86c4b3ff68b89b2f676e417ea6b5959ca1954265f77b00b4c9586a8  app/constants/rain-content.ts
12d72fdafb53e32fa8ac892004255950b21bfbe9976acc03b864b85871050cc4  app/constants/report-review.ts
86dadee36bd215f91c2c77a53aa699f6fab085146efbe8ad2f997f38f7abf53a  app/content/legal/privacy.ts
71083b07fa6e7f80421a2abc744b79dd1d375356048bf6e0b26109d7f293ee7b  app/content/legal/shared.ts
28b32f3eb29b467c9d37dd4ed56429987ed230f0cff177a80ce343210dc59fcb  app/content/legal/terms.ts
fdaf12d2a06fa381f3c8c88bb982dd1a07bc0fa7f729a89cad580ddaa57cd76a  app/layouts/default.vue
167b5cf56f9d58148f322c48db07e6bd18800aea04ed9288a36ad6b4c71e36a4  app/layouts/wrapped.vue
fe5c014e5d9173ddeea95153f33d26320bb403fd09d95a9f40484e6bb3a9a1a7  app/pages/dev/design-system.vue
3ca819fe664c35e23a14bc7bca6448ab17d86c54101522437034ec560214bd80  app/pages/index.vue
f19e18d0327e3d4487230cbd7d8e166ed2c514627634676281656287ea1c3c05  app/pages/login.vue
0365aeee60db9f4a4f1eeca68ff37fed0b58dcbc77fb11de5e01eea0bc5784a2  app/pages/pricing.vue
091c8fbef3aa6b09a615aa8365b8ce86affeef55b169dc2f9f642a7d16e74955  app/pages/privacy.vue
47910d6a25b518acfa8bf4d4be040b50af07073be2d0a101dedcb28df466eac9  app/pages/refund-policy.vue
c97770520f2adaf5c8604ee27cc5b97b7a355f7bc6e576455a03b5e9928be92a  app/pages/report/[year].vue
315ae1b8ad3c6ba0b9134e6c61499ffd9089989c1a668cf7952e595e21610c95  app/pages/terms.vue
f71a4afb942348ea684a3849d9624fb0e4e9af0f41ee30450344e9ab84f142dc  app/plugins/analytics.client.ts
dd680d0a525cf89a4363d920b4e5e14b0880860809ec4b7c66cb53df2fcc6114  app/utils/envelope-poll.ts
c31b3ff74bcfa38b05c346e9dfd5bafe410eee07a9cff8947637483cced3fb1a  app/utils/prompt-clipboard.ts
624edf1b7f8605efb77ee7508b2e4cee9ee5ae0fd67c7708af3ac7cc3dcfc2c4  app/utils/rain-sampler.test.ts
e4fb84d78c182faf8d1309f3576fb2f8e4894b75c9702694109c4e6effb56bf9  app/utils/rain-sampler.ts
ee438af0356bbd1f1f425e4a1cc7bc15ff93ceb3ac3c8d939a65ca10f338bad3  app/utils/report/annual-print.ts
173e61aac562c212615ae1c725b9b2a5fa3aee87577ee26f77d087a74e9756d3  app/utils/report/artwork.ts
8efc991a37c3764077edb4a1bbc3048041af6a51f0a384d5d444b67865a68b73  app/utils/report/companion-print.ts
ee50ab973d8950585aaee237e797dcc2066f1c038ee91a78231b3c566e4167c9  app/utils/report/companions.ts
3959de7af2b471a746d97348b3edf30edcb2bada35c1421c0b094ee49bd3df06  app/utils/report/ending-print.ts
7b5c83a0a40ee6e90c930975735e0f9fa6d26e962288d4ad84337bdf710ec44e  app/utils/report/envelope.ts
e9986b34a2565be3626c5129510e6c7b52cd03941764b6ea5dbfad4b7e0756af  app/utils/report/habits-print.ts
47b6fd7321f58ff6342bdc1af031556284843ba59bfbd13e8040268a292fcac0  app/utils/report/ink/OFL.txt
271ee7c4a60b1be2ba13a66990e7475c76c982ac6e906c9db25139976282f6b8  app/utils/report/ink/caveat.ttf
3034c8151248d91d13707967d049bbe538cdf67a5ec8e87e4d4679cf287a9569  app/utils/report/ink/index.ts
54b2eb23e103e31ee7e6171b8a8e3882a2bc58e65ab0f9f597443f13fb14707d  app/utils/report/ink/renderer.js
3066557d2828839e0ed156f79f80d0d13e0de94663cb590c85242f4347c9b660  app/utils/report/ink/signatures.js
653ac8b256bf0280462ad5a97c29962c1177bfb75a99fc5597e1781727df58be  app/utils/report/letter-book.ts
9d8a6c5fa837de5d2b1436576c2be14cec5435af9b499eeed3fcbdf118cc9f60  app/utils/report/letter-data.ts
3b7f0f82632215ab092b85b37688ab881143203f72a1a23e0076fe07fb52bf30  app/utils/report/letter-export.ts
fbb413e54796d4cb90fb65ed2a712da9518cf9d2e051ec533e63d8328574545a  app/utils/report/letter-fixture.ts
aebb6d5d26032982b344c7767a6e5e31f3327b9da362889262da6f2b16791499  app/utils/report/letter-pages.ts
23ff7c1db148d8c1689e1cf49b54a47b83e104f21479bc5d757f8f78af7e6683  app/utils/report/letter-plan.ts
7cc2d8e134f8f1daada47d87baf3378b51e6259ab80b74ce6dbb01d0f831a614  app/utils/report/letter-preview.ts
5b8230bf4b8bf2328418b9cff9b484245c21b780ed2b4690da0bef53abefbabf  app/utils/report/png-stream.ts
bd1f3390f91c4ae572b3f2eb7c3c04dbb27bd7b0eea8ba408a9f06f275090477  app/utils/report/sound.ts
7830dac1e1e0a39ec0b5aee809c347bf16b17185da25ca282a7a35dff4484a6d  app/utils/report/stars.ts
c853d2a04c823b30222c40c7d908d850302054b07c1eee0ccc9fd57bd351e855  app/utils/report/stationery.ts
0db0ee4bd4a9472a215eda839328a5c5e8d21bb8c7aa6cf30348a92ab82df27c  app/utils/safe-return-to.test.ts
895784d5f242f17c8176bc008e7e5a1ad6657207982f6ab936f7db52c5b55a6b  app/utils/safe-return-to.ts
7ff1d148acf1adbc8c48525e2b0fbd16a83be9515f4883d85d38c4b3929f4086  database/catalog.sql
9986b35c4fe34ce712398dfdfa30a2c3640b97e49c8ee80457b63e49341f067a  database/configure-products.sql.example
54ccdda399d94531ac08988cef34ed1777c020f6b6388d6572a432f639e54780  docs/agent-field-mapping.md
386b6bcbb70db2a43c6f84052c2d5e7bb87793613db622309513f1adc1ef4766  docs/annual-report-data-audit.md
f945d81c16ddc77f6803e1d4dc9fc2044f5f57474c479e20ed02b7e31d400952  docs/collector-development.md
dae064d5aba82b3544c01afa033a1546d13276e2ec01dd8a6ac72e65fd05a45a  docs/collector-reliability-fixes.md
9a1112bc1f688fcfcd5deca4da8c1d23797c04eef8f1f8707a63650fa5019af6  docs/design-system/marketing-article.md
bc8a77ce2b4087720ce7bf21895efc916bdf9c2c19032199ed65967d4e41a89f  docs/design-system/marketing-feature-grid.md
064c927a1786dce6156de2988f3621199b034e874b04689008072550a6f7536a  docs/design-system/marketing-hero.md
e0dc976433a8ce75602163cef9111b7126a4285c62d64d84d1d1353647b8d5bf  docs/design-system/marketing-legal-document.md
97d6722d9f27c82928a288c5176a8a9cc119c75593f4a781b42262d2be007681  docs/design-system/marketing-legal-links.md
df3809dfa6c5b51fe2e289f5cf95b2671edc7d7b3ab7d11dd724526d4257be94  docs/design-system/marketing-site-footer.md
1fb912caae032c4ca983addfd298f3f1dea2ad07a627ba5ff5919341d712f769  docs/design-system/marketing-site-header.md
ab9c017a63a84af88f97976c24f34fda387666f6956e4087f0bc1efe63dacdef  docs/design-system/ui-async-state.md
8f18a53cc83f68380bb18574e6c60e5a0a266e270614835084efe7c2f6960969  docs/design-system/ui-metric.md
ebae3886622220c3df353ef9243064a175ac2e112c68074332daa0fe58c8787f  docs/home-report-link.md
982c7f4f4874a83d1197057b1809560b5a5daed18a4314d588bca820ec927f72  docs/letter-experience.md
2d584d201c8de78618277b5c8e6290e30d5e29039e7522c9723ce7f47da8c6c6  docs/previews/letter-05-1/desktop-1.webp
0e7876612d3d53592f55557cc4d086c3da26d55ecf3f239a5b6722f1fb4b8acb  docs/previews/letter-05-1/desktop-2.webp
eca4ea7bf086ba8f8d6418b2b2b826a3fedcd3765ab0c94a37f46a87dbb4e76a  docs/previews/letter-05-1/desktop-3.webp
593e8beef69130d2a396fd2fc2efd93989fab85cd4929eb769d085ff7654544e  docs/previews/letter-05-1/desktop-4.webp
7c84ae58c55522326ec7f25291d740b23bdd1d4cabf7bad246a8150a86c83a9f  docs/previews/letter-05-1/image-prompts.txt
cc111cfe9dbe5728bf15dd63c277f425bfeb4d1185599bf8e5978636973e7351  docs/previews/letter-05-1/mobile-1.webp
201036edee905ba684c72c662aed213e60de2fce184fe6ad3adf8cc4a095733a  docs/previews/letter-05-1/mobile-2.webp
1f906c889aa03c6842943635f0d0c22d0bdfbd1dccce6f6952db995750202613  docs/previews/letter-05-1/mobile-3.webp
5e0b79054b11139c00ed61c67fa73b843b4223474a6d29fd836930c29cb8cad8  docs/previews/letter-05-1/mobile-4.webp
1c2c227c8ae6e593aba70f7732de39d109822b0ff5fc4cad55242f70725605ff  docs/previews/letter-05-1/multi/all-nine.webp
7f043b7f4f82f7efb3e50738ac09ac43c4e97008a25ecaeecdc4d5b77186fa9f  docs/previews/letter-05-1/multi/desktop-1.webp
618ca53d3fb1fc19375bbd921212cf6ba0e1c4820665de49ea2f25d74fa0b87d  docs/previews/letter-05-1/multi/desktop-2.webp
2afa27205dfd3b14612b251f4972cb8f3bb4f17a71a5be3e5a724b761569df0b  docs/previews/letter-05-1/multi/desktop-3.webp
9476c15e08a3bfe713365a8c11075496aff76ab18ed331cb54a19071152ae291  docs/previews/letter-05-1/multi/desktop-4.webp
9d6f2a1b070fbab7f0c94713be810831aa413e0b94d788ec6651f27d33e1db43  docs/previews/letter-05-1/multi/desktop-5.webp
150b5ac3da76da9628f5e82ed15a6a584e48bc75a1da28e1eae29f0f490e4575  docs/previews/letter-05-1/multi/desktop-6.webp
4a78d5cdd25f13f0e0250d682ea1da543bae2888b3faa27084a4f8ffe2de15d5  docs/previews/letter-05-1/multi/desktop-7.webp
2bfd05b49d60091c44c2647c892085208f4deaa17ca4823020b6623c45025ca0  docs/previews/letter-05-1/multi/desktop-8.webp
05a5caf057d4d4fc240ac0d59880588a1fabd5c5ecaabf9991048a454317c08b  docs/previews/letter-05-1/multi/desktop-9.webp
778682da4d0854494796039867081443ea22d0747bd241839b72a75d2ca38db4  docs/previews/letter-05-1/multi/detailsp.webp
218d2b72e9f13a0829390e59ae0b6e9bfdb14b155bed9c2800698bb4093a8e90  docs/previews/letter-05-1/multi/highlights.webp
45347759fd7d0e1fdcdb85152946a4932516e87f1a9c68b2d1679cc249504094  docs/previews/letter-05-1/multi/inboxd.webp
02b805155631e5d40c405d8fba2ee9392a1c1939615c73d587df8f1261fcd092  docs/previews/letter-05-1/multi/inboxm.webp
4f2687226bceadd4c33c9ea0daa1d5368e9c24ee5354af2c240722d337561935  docs/previews/letter-05-1/multi/inkclaude.webp
5c63df48dfed52074d9ae5932de18a7e013e81f34c112517aa1bd0b1267bc78a  docs/previews/letter-05-1/multi/inkfirst.webp
afbf2ff72c198d6c36858ceb1bdec1f4b88d0fed4e2069c9428a1e4038eb3b4c  docs/previews/letter-05-1/multi/mobile-1.webp
63e168cf186921db263eee1ff69fa15bb3188c56ae69a93a40e4e4793acfd7bd  docs/previews/letter-05-1/multi/mobile-2.webp
871b09b064da4865009bf3dd287f897ce4999cc4fe377589fd38c2b21755521c  docs/previews/letter-05-1/multi/mobile-3.webp
0a433bcd75ba671ce4ea13bccc89efa0a7c4b27b1d4d1dca019379f98954ca5c  docs/previews/letter-05-1/multi/mobile-4.webp
e392288d19ba3cf9c3272b7983e9c4074cc164e7485034979437d71dc1051ca6  docs/previews/letter-05-1/multi/mobile-5.webp
7d8ac2cf7c4ae6b23b1261dc10f2eb371dc8cd77a59d152e1de7532861403bd3  docs/previews/letter-05-1/multi/mobile-6.webp
b56d8f01b08223676f92c399fa67da861a9e115ee9df672106f5c27690694751  docs/previews/letter-05-1/multi/mobile-7.webp
35b81323ec86491997517ee7d401c7abc46df322901443a3e1d7af63774f2a68  docs/previews/letter-05-1/multi/noletter.webp
d6fca709e20264f23d684e0bb2fcf7d9594ad946fc2fefc194d4d7fda1ae410f  docs/previews/letter-05-1/multi/partialdata.webp
38079dfd9064a3e9c0dba1ff202a7c04e5f29c7300f3c6ff0dde539685a3b67d  docs/previews/letter-05-1/multi/partialledger.webp
e53104d321ce21aba319ec6d29f49ebcd8d7f310c3eb7f133793d88859e784aa  docs/previews/letter-05-1/multi/phone.webp
fd96b9445dc0e8465288213fd6ab72f639a96781e6b83d030b032a7aa6c75f2d  docs/previews/letter-05-1/multi/tinyletter.webp
2568aebefd45ebb348e8007894c923fc7802f4b5ae239ee2efb5cff34469918c  docs/previews/letter-05-1/multi/widelast.webp
fd44b7b5688ee8e0d5c2ab5153ecf9159ca5fa894065496934472e3c4a7fa681  docs/previews/letter-05-1/print-preview.webp
9dd0b4a46a3797776dc0c13569b5b04870bdc62a94dcb6cf9729cb490afb9596  docs/previews/letter-05-1/stamp.webp
1e8c32d947b0242bbb3a976c24554043d8f3cfbed217c81d6529057771608c3c  docs/previews/letter-05-1/writing.webp
a4baa9e785659bd6fbd63c69fa1f09e10cb6f372e7217035f22194c0ad85454a  docs/public-skill-acceptance.md
38d6fd2c6aeeecb88e2cf78732c745e47396b316b16ab872e320f81852246d3a  docs/stage-06-1-clerk-production.md
04a8728674871475d8a1ec31cc38c9ec878887cd60c748ee0f0c0c7f4332c1fa  docs/stage-06-2-report-tasks.md
71801ed05e78c4e3d20a499b6e6255211fd85ebc722de195b272838c4470499a  docs/stage-06-3-report-upload.md
c73455bb8b4c2aa952c89f0a4cc6d4ee1f06ca8575258585cbc5b557ceebcec7  docs/stage-06-4-multi-agent-letters.md
bb02a3621f0253fc9391731a3b550238c01ba1193c664803e672911255d45c9a  docs/stage-06-backend-review.md
304847da7fe8621f669e9851f74d593477a437df7744e4e1a3bb6498c122a955  docs/stage-06-f-backend-reliability-fixes.md
7771fde6396d29b97769073d3660630e34e26b7cfd2592a64ebdd47054e6fb6a  docs/stage-06-v-production-verification.md
5d723a571f7e2eb303c9737b69cc27e6310fb934f86a4055d3e0e538d15ec13b  docs/stage-07-1-dynamic-prompt.md
8bb75629e73ea180aacec7264580e6aec0757e01884f82b4ad7ceacf035dfffb  docs/stage-07-end-to-end-review.md
cdf102418a35b310065a0600ada3279b45e6ba76b00d192645be95c8c0d4bcc6  docs/stage-07-final-release-readiness-review.md
acb131ffb06e3db8404d0a5f19bc5588fe35f1f9a81d66cd6491088415742ec9  docs/stage-07-final-review.md
d6806b80858bb67f0bc7b215d3b7e629c4816a80ab26d0060bac8b136e86a351  docs/stage-07.2-dual-mode-collection-report.md
95be3ab35b084c9271df55b9b533245c64d8e51b2a558bfc1dc9f871eb3bbf5f  docs/stage-07.3-unified-skill-and-agent-letters-report.md
6a4ff298ea8fd74859949536c1de57c7b49b8e6488e9fec0e1360b01bb5170c6  docs/stage-07.4-report-status-envelope-unlock-report.md
f5935c92b8736171ceefc330f1d452e6722db192e222e32333a0381d6819871a  docs/stage-07.5-real-report-data-integration-report.md
0059e0b0f05daba23d8a1a4630014dcfb996a28062af419b8e576b1a8fa162a5  docs/stage-07.6-multi-agent-letter-integration-report.md
8146b9a6704f0b5be4e6912e65f727820351a56629047a85fbd0fccff61e0b99  docs/stage-07.7-report-access-version-management-report.md
1a7986d3b7c347665e9906a9c5e2bc44d263edd157e42ba427ee9b26a13f0a75  docs/stage-07.F.1-data-safety-deletion-reliability-report.md
c86f0c3887735dc31ffd64bdb489d18c071ed395206813ef0d82b76fb95a1857  docs/stage-07.F.2-build-cache-owner-boundary-report.md
730ba987eb7444a1fa663cdd8a1a7c04701d7fcffbab997a2b029ae1ee1b6bee  docs/stage-07.F.2-decoupled-collection-upload-report.md
fc3be4e7a567f172257f59948f103f99113ca86b8f96e5128dc01c912ac82ae8  docs/stage-07.F.3-build-release-gate-report.md
02a2559dd7d5fff921dea5c00aac832bee9af58d1c10694a2b258a57d60fef9d  docs/stage-07.F.4-performance-reliability-report.md
dc86fd51ca5cacb3ef69a5d501c73a78ce93478fc7a130f99b14957e50e467ba  docs/stage-07.F.5-ux-report-management-fixes-report.md
6ce6804a73ef8ff88866b77028988ccd5b6a1208dde0e070904720bc8df95567  docs/stage-07.L.1-legal-pages-report.md
5660dd007eb8eb3bafce450ccb8b5db0b5d08320b7fd6b5a06fda9ee3c38eb92  docs/stage-07.R.1-single-agent-report-architecture-report.md
cefc3dd83f04b0229eae03f819f0ce3bb95535d9885c35ec06ec2bd89ac65896  docs/stage-07.R.2-single-agent-skill-prompt-report.md
46b04024318e317a81382e54e8d8d7585bd5988a2ab9f80ee4e1301c4a16cb7d  docs/stage-07.R.3-multi-report-management-deletion-report.md
7774df670e53770b6295a6c044b5869cb5bfdf9d61cc2fa24dd7e965b5637b53  docs/stage-07.RC.F-consolidated-release-candidate-fixes-report.md
142f009c680a3921202ca31d96e74fe64c9d633c4255d5b50e4872f46f612fe3  docs/token-accounting-standard.md
59d65b4c43072326a1c3f5a84536cdb9ac476a9de0bf3f5835b7ca7cdce8b116  drizzle.config.ts
d56c012e7d9b84af6fcf20a1ff0f7ec061903a13bba22bec092f9f5d5233f387  drizzle/0000_fast_magdalene.sql
41574b68ad7e2f2c28bc94fdd581fef484690accb16928a6add5103898faea91  drizzle/0001_stripe_webhooks.sql
5040896ca8b667ed2f68c91f86f5081fc2975de76e8e57b2adcb9ae7019078a1  drizzle/meta/0000_snapshot.json
4288c54b893aa1a2aa0b53914b7de50358872ee2543e43ff95fef7a30ee6a0c6  drizzle/meta/0001_snapshot.json
a51d4f93ca1556fd45eaaf57744c3abde4614d4cf8b09d77c2f966483761ed6a  drizzle/meta/_journal.json
d8389dd8cb28d08d8ad21cf724400a3a8a50d738cc1c249fdc23411e891a41c6  eslint.config.mjs
d3eebc6cde1ac192af378fa6d22f1b368a298e5c5cf10e3641ffcf9d05c0dd66  nuxt.config.ts
d2fca47dfc8c7c7c6b73a19c37d5e37f73ded6cc7f9d45e11c8d787d7c218d53  package.json
3019428358704851d20428050cf06690e9c05875960a2230152fbe2048d61908  patches/@clerk__nuxt@2.6.21.patch
89c840345dd1cb36b0eb0d5a132581151d6f157fe4cd0ea2e11bb135a1eea07a  pnpm-lock.yaml
db68e87d8cfcab37d79b388bc950d146880fed1cfef798fe06abab823d4c3d22  pnpm-workspace.yaml
5501f713602e4960a52d096d6a4afb72b5d163c5bf27173e93da41a6837e3a2d  public/aster/unbounded-cyrillic-ext.woff2
c3880f0c5afb7890a102bc4b9c8257703664388f708b4be880ec5f5f68e8ea9d  public/aster/unbounded-cyrillic.woff2
ed84482df7b95e6a56a113de1ba2a8d54337f499ba19d54ca697a7e15427ff5f  public/aster/unbounded-latin-ext.woff2
d7f07f8a308ce0a7287d79a65a85cfbc0f4741ef426bf1a3902d24392cc71723  public/aster/unbounded-latin.woff2
54a956ea5b2cfddfea2d336dd36bfcba64f40fa8b2d41685d9d4edf4a2910ab8  public/aster/unbounded-vietnamese.woff2
99d82a51a79f1e1df27b2f62d8331b8c0991a1fb0e6dae2740506de09ca40688  public/codetoken-logo.svg
111dd604e315287ca86654ea9c33cc88882103b04f00a00f9f11070e332c7430  public/collector/codex.mjs
c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030  public/collector/report-v1.schema.json
55edd0078df1a37333cc8c59937aa039a34486f2b21953868c2a37eca34a858e  public/collector/schema.json
4715759d480bc356763faedc4c43c8135f5e408b022981a153e2c898b0dc7447  public/collector/spec.md
e26a459c5ecf37381ed507237120866156d76f944276d5e44cbf75263663955d  public/collector/wrapped.mjs
58fc7a2fe65afafc41e83bc5a3baaf017215fbdb9f5aba5885ffb8f5621a34d1  public/creator-projects/deepusername.svg
f17705de1fd391b212a9d5239df56c5bf6a16b83d85d2c64de258ad8b71399b9  public/creator-projects/nativetype.webp
eabd866d1e92c703bff7961a5f13dc4ae146d4abd9a9adacfabfcf5bcbe10b93  public/creator-projects/webify.webp
c541fff67146ee94e4ac86c2bae97eb73146c3eac1d96943368f717c90110684  public/login/envelope.webp
3643d6423b955c8b9ced3c00a18160fc5667c5771dbacc6c51f2506b7a4ec6cd  public/login/github.svg
f81665d5306b4999eb2a263b7fea74a5b7a84de9a46b9ee6297dddd5ac6b778e  public/login/google.svg
e01f7cb800b3598f81c53d56d3939ff69fd8e5f93c1b3889b549edced7d6cc67  public/login/mont-bold.woff
0ceb8af64c9c9f5acd8ae7942607931a5c872017f83314b8abd1654b0b564a55  public/login/mont-regular.woff
d6c046fa85a2ddb5655053bbea7a0ab4c6de86d46e94f45c4153e4194c08e314  public/report/cormorant-italic.woff2
de1ba01dab8f79cc5e61b490d39712719b7ea810d2e94c924320af9228513646  public/report/cormorant.woff2
1da168ae32fa4a19e6790a9735e8d6c9c9a4a533210c9c4d83324bacf5f19ccc  public/report/envelope.webp
96e6700a8163373724fea201f23c0e65c3bdf7ab9f2249246ef7719efb9a5481  public/report/font-licenses.txt
5bed8f3814a9d8a925b7bd72e71cc0e792231dab93f28d36fe154488ea3e8738  public/report/hand.webp
ecaa938b16f714c4304bbee97a79b7f8c37d61e0bddaf8107aa9025fd8318ff4  public/report/noto-serif.woff2
b0414ae2b802e71f9fddc9c50c2fd9be49d865bf8e965eef4f806f7cd661f1ef  public/robots.txt
a84dc1bcc8a553971897a656d8d4232644195419eb39848ce78735af2953ae39  public/sitemap.xml
adaf78a58fa8174f0b292372496a14bef266b3c8042afed080c7171c61696b28  public/skill.md
e38bea550e0479bff0e414d57f5585d57cb0b98319352bcbe45797c090826728  public/wrapped-og.png
d4d55ca1fa164803a4930769212a39646b4b95b20aaa41fbfe4c9f29727468e3  registry/components.json
14bded7dbe55e85738a7bedc592bf6b11a1c87c6247445357b63c52b13464fa0  scripts/alias-loader.mjs
ee3a29aeea7ae985354abc099bd9d4ae4d2f11fe9d585757698831fd4073902f  scripts/alias-register.mjs
882ac7fb409b7daeff5736b82cc851da2970bd873f36b32be788e27fb0aedb5c  scripts/build-collector.mjs
f68974835022eb41705ba9596c2a18ec5fde7dab119057f8a7b9e9f1c59f0519  scripts/check-deployment.mjs
c600f20b5c3bea44c4cbf7791d123e285aa1d973d420ee56b5006626c90692df  scripts/check-registry.mjs
f9f741d951fd41de91646ade03d6721b6e4e77e13e5b6b3fa9f1727441a14236  scripts/check-registry.test.ts
d2d0b5da232e3639640cf20596fb62b523f173d110936f5c335da2697718ec53  scripts/check-skill-http.mjs
fb4f39a904458c2347ef16896fa8f0264dc53d89f76a6992f7fdda4946d91d35  scripts/codex-collector.test.mjs
fed15826bef8fef066e4f9392b2406e1be746a5b3f531968ac73a69a1d7bf3d0  scripts/collection-spec.mjs
24b8cf8133689ab020a4c36f007b282c2c95d3a063e0522998fc478217776300  scripts/collector/aggregate.test.ts
931caa13452f9dfd212eda6312290ab61440129df4ac8d67d5031470da076795  scripts/collector/aggregate.ts
5a5e9f922b40e7014052fba5453698543bcc6a8f88f7ab1690b734040e879cbf  scripts/collector/antigravity.test.ts
2ce2740447f7ab434722540429125bb2a511d26bc2edc7e5cd45e85b4a1d0dc0  scripts/collector/antigravity.ts
5910337287e3d2eda3ef1d1091705750a52c5cdf45e4bc91583c4a55de5d68d9  scripts/collector/bundle.test.ts
74a01f81eabc42a5f344f69299e8bad01ddefbb513ff7eb2a8c623f1f17f599d  scripts/collector/claude.test.ts
2fa89d9fdc028000e1e9649f8afc25d2c1b875db4f0d6508b4823a56247a5178  scripts/collector/claude.ts
5096780d6aef3a7384ed0d10f495c36749cfc383df1e88f2c8ae812cd5a8fd18  scripts/collector/clean.test.ts
5dde6473ddd205f7c5be35d4247f050fa5c3f2be1e19796ff741c371cf609a58  scripts/collector/clean.ts
5f35e9467eb6255b89d447385c50c1e7f04a3745de684f899273ffa0c00be17c  scripts/collector/cli.ts
e56a9b880d64a00689ce59d75ed3b0b364cf89188859ba10493b0973977fbe92  scripts/collector/codex.test.ts
2cb0c256aefed9a6dc805fe3c72832e733bf47032a8c8f838f6985572769aa47  scripts/collector/codex.ts
eaf501a780214e52d07d8d1c758d4360b7ffbacab8e4f63e505c7b7ada2bf583  scripts/collector/debug.ts
fccd0a1a125707656add399da5d4c99f39285aef21eaecd12af188a7d229b0f0  scripts/collector/dispatch.test.ts
310fd37fb5b14cfee97d695cfee74f9f0bf00f0a00e7578f35f4ff70c9375ad1  scripts/collector/dispatch.ts
45b2b0f400a2ea0d700fed3135c9c69035b4c27fdf1fc7a3687916fb2510e4f1  scripts/collector/end-to-end.test.ts
fe328a5c83db26b3bee16c00012f97079524fd11d475208ce14bf3a07f8297a7  scripts/collector/files.ts
bd60ad0fb17ae541eb063798cd41eedd5eb5c46d0c7577ae7a62d77b45416558  scripts/collector/grok.test.ts
023042c2676c6c6c11935b527c99963d0a15ddc5c06e8aa6f23dc06e7733c023  scripts/collector/grok.ts
503c73762188a33309711095797e67ad6faf22f098cdcc693f25f101bdacb24f  scripts/collector/local.ts
0dc977c2d073e3fcd4cdc03b75ac53cb72a629538ec072b907c1c86dbb1a2b4b  scripts/collector/output.ts
28d201d0bbf0790ef5c628e44073a72fd9e47616cf07dc8439a65b9e639ca5c0  scripts/collector/report.test.ts
fe947b644e4011e5fdf66a4e17e6e0a1be28e55bab0893b91a01a034f29fad37  scripts/collector/report.ts
02416e44bd6f3790df9c5b43230d88cde46a957ff60bb2861a7dae3e803bf42f  scripts/collector/skill-template.md
92068541b5cc1cf744e60359d3492118f1d0e44d61750b0186c8f1258257db8a  scripts/collector/skill.test.ts
8322775b27a9e7aae5503bd2b1adf625b268fa274762d24276c59db801248e15  scripts/collector/testing.ts
c8b5d32dd4ecac04a4c623457800a0989006e672daf89462e5dca7d5df664412  scripts/collector/tsconfig.json
6216014e5ff90d1feb0005ceb40be584972bfe15b181746998755e20cf22e3b3  scripts/dev-pages.mjs
6675a65d2d665be4afd48e9dbe95f8223886bec93a9834472459666c8a75c88b  scripts/dev-pages.test.ts
23f7818c421ac532f7102f9ffef48aeec4b3336a707936de0e48231458ed9518  scripts/fixtures/wrapped/agent-mode.py
c2e0e27621cca0e896f6ec7b3cbbf717df733c8303e42b2485b5a69659973318  scripts/fixtures/wrapped/synthetic-accounting.invalid.json
b9a7cfa6490a112210a3896544939d75b8ef3a46273a3e5ff4ec0d303cc7e83d  scripts/fixtures/wrapped/synthetic-collector.valid.json
764d17d223e320cfd69cf8d7472f062d136e8b855134847eb843d02f62f446b9  scripts/fixtures/wrapped/synthetic-empty.valid.json
b507b4826b117e6c8f5bdb4ac3b557517e56786947ab827fc265f6d275e14802  scripts/fixtures/wrapped/synthetic-multi-agent.valid.json
dd9f3d7d0a529ceab7aa31276d23a9763b7dc63f6255390d51dd529a4cfce698  scripts/fixtures/wrapped/synthetic-privacy.invalid.json
0b222315e8bde6ccc15527ad8af7f2ea908fc144b47d06035db9c0e28acebb29  scripts/fixtures/wrapped/synthetic-zero.valid.json
b42e55a49d502b99c78bb059fb4a2c6478f94a4e8d76ee2fb7a1e6529f20e9af  scripts/generate-catalog.mjs
431ccb3053dc2d0f621ff090557398e69fa95e510f8a10711c2783458ef79118  scripts/generate-wrapped-schema.mjs
8171e9ee0278a47be29b48c564e540be1526f953441a8e3533d8063f48a01a12  scripts/home/app.vue
05566494d7c54584d217fc4480c193ef64167c55b657a466e92d8ce9364e39c9  scripts/home/check-cache.mjs
f3cba187e1beb7d4a32d97ad1b4bf48958d50ec550dc037e6784cd4c0a8e8ed3  scripts/home/check-envelope-tabs.mjs
c04e2f43aae713f30f393c9b434a9edec6c623a98f327c27b65e9d5869ee393b  scripts/home/check-letters.mjs
3af8e2c528404795eb7111c0677ab61b319af8e10c5f5bc2523026f4d7131ab3  scripts/home/check-release.mjs
418874e3d6f13307b77f9b047fa151f4e6ecbac12996d6c444f03e94c811d58e  scripts/home/check-tasks.mjs
7ce865f82363deca2ffeb79fb3bd94f716c5388467ce2075bb83c75c2b2c79f5  scripts/home/check-upload.mjs
51e14b7ccdc5bb09b30f29fb73c323d90bef0dc7fdb00b2a019563e8d7e0af21  scripts/home/consumer.ts
0a7c7e3d5924bc6a9b920d9abbf7a22eaeb0e09984f138b27cd07d1e2bfff75c  scripts/home/credential.ts
e845066891a89e71d39a6ecab30979949f08c7e731a867bef16edb29e961dbe7  scripts/home/drizzle.config.ts
0795c1e2388bb5ac5c57341a79c490237e8091aaac2ff35fdc4882ed4987e643  scripts/home/drizzle/0000_report_tasks.sql
370d0147e3d582df4457831a02837dbd9804642e796b5a00c8d5d183543d956f  scripts/home/drizzle/0001_report_upload.sql
c56d555d6576989b51776952047e74ce7d4ffa9fe05fdcc1ac4150e67fd0a3cb  scripts/home/drizzle/0002_report_letters.sql
f2607f48ecb1f16982996ab385a93abdafe1e3e5222411f2ec61b2d740ddda01  scripts/home/drizzle/0003_reliability.sql
4b5eedf3fb90f4f07247fe037f5baa699518d15d9a0ab65f1da2618d686ae83e  scripts/home/drizzle/0004_single_agent_reports.sql
5fc1330fbc1118fb66e8f7ca99aa15b2536f9206811385c239c07cf669624aea  scripts/home/drizzle/0005_report_deletion.sql
5258bc8cf7a015fdd6dc50fad32d574719b0eed7a1cbe4ae3f7702cba72b8508  scripts/home/drizzle/0006_deletion_schedule.sql
c1739dd9295e76258d27c5c217c5e28feed2847079eba7059589575ed8272ab2  scripts/home/drizzle/meta/0000_snapshot.json
dfe0dd0769fe6e2c6a30d67a55248935149f40c7d58dc626fa2c41ed3301a75f  scripts/home/drizzle/meta/0001_snapshot.json
bc0848ee06a2ad3b249efa51dbe35241504d0047f644d19f86283e8e91b2ccd9  scripts/home/drizzle/meta/0002_snapshot.json
099d5d03612f24ad3295a8210aaa9d9102723ce1c25041f340df6704ada51b46  scripts/home/drizzle/meta/0003_snapshot.json
9e2246492f1b6896c52dc8b117002ad7d1518d3fd4e4e1f90d80d78314dec00d  scripts/home/drizzle/meta/0004_snapshot.json
aa01a6d2ef1067712ababb0cc18a4f467a7fb009d3dacb50fdb3477803cd4b88  scripts/home/drizzle/meta/0005_snapshot.json
5158ac5e86065505fdd168a6a4417f5e90bd0c1836d8f72b5fa704499278b919  scripts/home/drizzle/meta/0006_snapshot.json
8e64750a3cb7dd0be030b5bfad44b6819e1156c18f4e43feccc05276d5a98342  scripts/home/drizzle/meta/_journal.json
00922cc05238a0bc0742f66e7d2a5154b36627b4e3749301b98028f81cda57d5  scripts/home/guarded-migrations/README.md
584565f8cdac7e4124d08ac728c93d46de728f3229511b8cf2b88bd81c10f2b0  scripts/home/letters/consumer.ts
89842652add138aa4c19946386f20ae2b0fb09944c4c618949f5f4c04cf15c21  scripts/home/letters/content.ts
0ea3d84dbb4bda6971c87406e5e9189b621ee1b8fc201589d7f1f6de6e7bdd5b  scripts/home/letters/owner.ts
eb51aa9243e683565c937fa4ce23eae64e5082e15bc553ba8f5b86e0f2045d19  scripts/home/letters/scope.ts
bbda2c1dc730c562595d4cba300126bac0f1935cc68b96317fc591a00f310b6d  scripts/home/letters/upload.ts
ede2c9a39a41554bd27dbc6e5c45eaa39fdd029bc4dc41458094d402639ff831  scripts/home/migrate.mjs
36bf93d0b037a31bafaebe084f5ea67cb90bd927e857d73eab49ee4f486e4ba7  scripts/home/migration-benchmark.mjs
c10c7c37ecdbecaf40ecc2be0b66902464fc75f877c088d168f1de19ff6e7971  scripts/home/nitro.d.ts
181fe45d48ebff1c2dad9ad5940e64c56c0170cf300714697e0bb7e1ecfed56d  scripts/home/nuxt.config.ts
9743b6cbbacf99877d1fc03181c0530845c43774a4df13dc921f89192a939b7c  scripts/home/owner-request.ts
d34b2e50ba92dc1b0ac89da4c741b986f6f8e15a9a24f9278ea01dc84aec32df  scripts/home/preflight.mjs
d567942f9f37120f05db577e5ff6b2e2bd0717fd9aa6419e4282ad7708f09ddd  scripts/home/prepare.mjs
850c32438fd8e4caad60c3144615dbb015f1194bbfb68e8cc914ccc9e61f5484  scripts/home/queue-check.mjs
1338ad9d0b4be922056e3de7603a19ca793b1c3a74f7a283fcd1ac2ab30b9b4f  scripts/home/reconcile.ts
5a5b7af888ef544da70f8518859b8237fbe424c88c1e0a56957aa8290678c5e3  scripts/home/recovery.ts
5b834a56442d15076acb219df3126c9fdc02a5bc6c2fd83eb95555fb22d539df  scripts/home/release-gate.mjs
42b7fdd0405902f7c55db393e373cc5353288cc3c6b1d4f55b9001e9bef82033  scripts/home/report-deletion.ts
5f5f5ef91e76f9031cd96a44394b1252fd480f1c34c213fd540f368433be46c6  scripts/home/request.ts
c829b96e8a6f1be6eb2641b98ef7279390f38fe78fc69d029cb6534375643385  scripts/home/server/api/letter-tasks/[id]/reissue.post.ts
5527adf6a6e7a435225c38fd064657f2904b45a0ee34289469880797773dfd1b  scripts/home/server/api/letter-tasks/[id]/replace.post.ts
76c5ceab11f738b46ff9bf260593bb038d3bcf5ba6f2e62bf9062120cf45a5fc  scripts/home/server/api/report-tasks/[id].get.ts
828237573469d1a8aa678f1914e001150defd6b61b4167e585d20c34ed624802  scripts/home/server/api/report-tasks/[id]/cancel.post.ts
1f57b7ae3e9ed7545eb8d631947f2b7cbdfa6eedcd0e65dc3f16c8aac79ff7f8  scripts/home/server/api/report-tasks/[id]/reissue.post.ts
ef2bace41b5f8f3c2011b0dd689634953122449ba1a243d1b0e098baa967fc1f  scripts/home/server/api/report-tasks/index.post.ts
7ad1609b39aefa43fa99d148293140b99ee070918d5d5d4e9d5380e87a2a70ad  scripts/home/server/api/reports/[id].delete.ts
5d8e911628bd4a39fdf707aecb1344fbf411c480b0e933067b0035da98fc5850  scripts/home/server/api/reports/[id]/letter-tasks.post.ts
b41102ee1fd3351f55acd893569ea4caea594a6bf2f1b839c3701c99a85b655f  scripts/home/server/api/reports/[id]/letters.get.ts
79495e1cc8dc1ad1d2df322c82966a69b5885dd94395858e6200e85c3f2fa84b  scripts/home/server/api/reports/[id]/versions.get.ts
fc21e7bc468a6088019f1d814e08b5f94b3df8b98cc6c6e33698039c236835c0  scripts/home/server/api/reports/[id]/versions/[version].get.ts
92ba82d4f3adff536f88b97c28f0b36ee88d6be962590a92afb29e099e2855ac  scripts/home/server/api/reports/overview.get.ts
7542b8f71a81899886e673e1999ebfb34a91cdf4baf4ab51421eac0e8413280c  scripts/home/server/auth.ts
26032bfc851dc7997df593d76e3c497e7b4eaa8dcd7145acea12f19fdd0ad92c  scripts/home/server/database/schema.ts
097270298ca5f83b076e5619c163f35316eabad2febf8996245d82d60e8b38a9  scripts/home/server/services/endpoint.ts
1e05c279682ed349deee3157ef37e4d6cfcf9faece9c1888885ade3e8db0f623  scripts/home/server/services/report-access.ts
fc61035b49396591fb64069a7d91f76577a9a3736d5301c1fcd7b7cc4dbfd998  scripts/home/server/services/report-body.ts
c06cc68690e8fd955298878be99e1a04bca7d078bcbf881b445c184a630adb2e  scripts/home/server/services/report-tasks.ts
ea7b34c4c69cb443a812f1dfd3acebdc3eba40b9fe8e4cca452c1a3b1999a512  scripts/home/submission.ts
c87c78deccbeb9265119c5aabf4f87a9dd61bfb0d0d4e57d927332d5a2bd65f8  scripts/home/synthetic-letters.ts
a2754531a53d6a83f3f5f7f3bf5fd21075062076040f1c2be12fd5e958df8a07  scripts/home/synthetic.ts
a02424b72a5fb95327d75de544e2ca86434be0495b2f9396f6ce23fbaa4770c3  scripts/home/test-fixture.ts
a18cedb2e0327969812a7a2d8043e59648751f25b43ed9a0dd96c81eff279e93  scripts/home/tsconfig.server.json
081528189c1bbe745f25d3e967e90d2fa5543407b393c0edb3e095c83e555e15  scripts/home/tsconfig.worker.json
20adf5a6b9fc91f0de43d37be0721ff66b3358c082cca7def53ec120f5d9f8e7  scripts/home/upload.ts
fcdbdeb52f6d21c79e797867cdfdb3e7d992b01cca90979409f13f16b806edcf  scripts/home/worker.ts
eaf9b4fd4ca04afee223d076d5b56ce9daaaf10f687e842cb6ca6034d7b3957c  scripts/skill-assets.mjs
cb3bfb7555a04738dc0b3d2ee2fd9e5ff84a064d7166dda6c4fc72864037aabe  scripts/wrapped-accounting.test.ts
88f6e643acf825cc2489a0f0ba19119021923dddf8abc48f955e6eba86a23e50  scripts/wrapped-dual-mode.test.ts
113fe81b5d2c81433cc45db3bdc6efa40d41fa848277d2d35dcc62cf5f616f3c  scripts/wrapped-envelope-poll.test.ts
80a2dcaacb7bdd0364247c187e1a5805f7463fab17f5a196eda70e807736e4fa  scripts/wrapped-envelope.test.ts
0e0479898c9a4bd796e837398539c064875b6ecd394e61f08349194cabb06cfd  scripts/wrapped-letter-data.test.ts
5e5e4653d493893f64dce3608a0ab60e34512a9cbe416faf3bf8d456ec6e6cac  scripts/wrapped-letter-pages.test.ts
9e0cf459418c2ce14fdec3ac1f3f44da9493aba15b12482405cfb0964d2a1e30  scripts/wrapped-letter-plan.test.ts
203da24c1d86d1a39c238baed0d6decc3deb03f0f3044666c23433c7cb8fb863  scripts/wrapped-letter-png.test.ts
cd8f9a9217218800afd08e0c11fc74db18825dcc19f1c0123b44f2993dc2fb71  scripts/wrapped-letter-prompt.test.ts
468c98a344f869c387fc073b3e915fa6856937d2c79824098981a011647399bc  scripts/wrapped-letters.test.ts
4d6be8d0c8f9eb78f490a062f580f1fc6e4bc9ca0651ee39375e7cfb15635642  scripts/wrapped-owner-boundary.test.ts
cfb2cb01407380d3324f3d816e8c0b7194959f64fa4e5846840735c14350451b  scripts/wrapped-preflight.test.ts
57c76959ea28ab785dc23c179aa9d7a3aa9fa652079c95b77e66c2ab2c6c60b0  scripts/wrapped-prompt.test.ts
5914d06588f4262068666adf68338b57e65842f5ac6bd70bb78b83431bc54bbc  scripts/wrapped-real-report.test.ts
2f08895b71bc682a9feb6b5e6293966b37815fc7faa56d973b776dbdb84cbb22  scripts/wrapped-release-gate.test.ts
61190c1a912eed5871760ede5f74aa473c00d0737a41f11cf54ef0cbb228028f  scripts/wrapped-reliability.test.ts
326c32be3bc3521809f0dccae3749dfff96f25a91813daddf6d3e6fc4e09df45  scripts/wrapped-report-access.test.ts
b96e8517aa9b54e7d80f2d5510ee62b17dd4d4b24cae155a934b7d35921a1f98  scripts/wrapped-report-deletion.test.ts
e2077ab779b091cf8a77d4b65b7b9ba7ec3af438dae84a336acbe3964018f158  scripts/wrapped-report-letters.test.ts
6c54f23151816f40e7ede12fb9f08cc875debac6323456c9253ab7a6badee5a1  scripts/wrapped-report-link.test.ts
7cf4d9ecde488ae1c7d7d980c6f400189eb9942a0389548c731f3c6c67683013  scripts/wrapped-report-tasks.test.ts
6a9d24e96bcceab1523257607535c7649cbc391c4caf522bd0fa0acd4540038f  scripts/wrapped-report.test.ts
8cf0ac32ac08261636e74046280e0f9958c1ba92bc53afb549284a9d689c9caa  scripts/wrapped-single-agent-migration.test.ts
574aeb7da59d531725659cd69ab97b1de75b6b05e086733c2be3e590c9418354  scripts/wrapped-single-agent-scope.test.ts
eb859637e5addc51ed38cf221e0617d6582f832c7855e0f72b18be28877d2779  scripts/wrapped-upload.test.ts
ae57b9e818d1f4f68c32c75f0736aa7f7c7ea25e78121536d4c78eea4f71692f  server/api/billing/checkout.post.ts
555c20e40ad046dffac88b90f29ce301dbc6b01533b4bafe910d2135265a66ea  server/api/billing/history.get.ts
394a9e1d274e513077dfb280069ceededeeefb2d0e7c4939d10439c4ae849a25  server/api/billing/orders/[id].get.ts
d4cb5b12f63a7d961f13679dd9983f34976c3364f236f8428093964304275de9  server/api/billing/summary.get.ts
e58ca22f7118a257557e9b4a70b039048dbd4fba9b34c18b75cfa6cd7079f609  server/api/me.get.ts
00c82c0da171e7d9546931b915ffb896b00bf49cf43d50bf7a78da6f63b813a3  server/api/webhooks/creem.post.ts
40aa57aaa916d0ed25f870e1cbb043728b69508f700a7497b8770aa78f137788  server/api/webhooks/creem.test.ts
dd97cb8202824973fb222d9ff2c9b6de08558b7162570ed56e46b4f744d36845  server/api/webhooks/stripe.post.ts
9677e2aaa8ebc8eb9913909649ec78756728a25f3b83b0e488540021603d79d2  server/database/client.ts
a227864879d0d92a7ef28bf4825b1ebf8746a82a4ca17a898a03bbaec350a7e0  server/database/schema/index.ts
3968f4df31106a42ec44c5848f27bdbc7f59be9172320e4488007a2c7345f354  server/services/billing-checkout.test.ts
b115ee6446d9157c5a2b7fd0d6aa08d8b43b2e5700b9672dc456034ba14976b8  server/services/billing-checkout.ts
ab3ac50bc90d6f16bc10edce780d74481a29cea2a12a4bd31cbe0111140cbee9  server/services/billing-fulfillment.ts
1beaa95cd7e57e25c78273d19f0ad2ed62593be5abbe07082dbf40ff8339e152  server/services/stripe-webhook.test.ts
2c34bd59d0478b0fe28dceccb7da9347af1492117071970df7149d98ec5979ca  server/services/stripe-webhook.ts
078d2bf0b4508a80f07d2f01d82e577f3161dc9c38f4083e595bb268485c2bd1  server/services/user-profile.test.ts
da5fd1512f625dc8cf9fd256fad275d0eaebb1e12e296116e4e45c6a3db49bdc  server/services/user-profile.ts
d22c22365fe07d59d46111a1de64ae5a17902b7c2856808ee954ea297230db38  server/services/users.ts
596195758a7aea6fa613b1f9ccdf0db1b071827a49ab9d841d451b0cea84975c  server/types/api.ts
7f53593f79cc34e247372577e4cc170df7da8e762a62d6ee0091999849e8c04f  server/types/billing.ts
b1d362b006d2f40b1c4ee1c7a1aaf77044ffc2f929aaedb12e2f26a96a29863c  server/utils/errors.ts
c35820c2ea9181db5deadc877c2c2861f1ed7523f205c8bfd7cbaee4707f6803  server/utils/zBilling/application/create-checkout.ts
02d7f0aec2f966c82e9bc134e11aad32f2f34623ebd1eb16d06f677e2c4cddf6  server/utils/zBilling/application/handle-webhook.ts
144327756a19fc95e03905856157b5c99416c4dea4bad79322e86e6344c7f700  server/utils/zBilling/domain/account-summary.test.ts
ba77c05054bffd8414295f7e1e7a07a988ec14859b87602e9c1b733ab50fe019  server/utils/zBilling/domain/account-summary.ts
5ee407fb4cc726196cc9cf0e5b5b0ded64ecf111781ca74bb4d72ef1d497c5af  server/utils/zBilling/domain/billing-history.test.ts
4de5cefba505156aa96e49553efe06393d57c6a5116dd3db4b89d58aede56982  server/utils/zBilling/domain/billing-history.ts
ab4e440d692c031b818e5ae5be7da6deb337235c71cd60e6666029838cf8d54b  server/utils/zBilling/domain/credit-ledger.ts
7fac667da0bc61e4e82b40c24ffa5351e16f197bf8478cf2d556f01e9b0d9236  server/utils/zBilling/domain/order.ts
5188fd9d5f46fcfd527ef02efd25a0b5081462af227e189807d2cc522ad672a4  server/utils/zBilling/domain/refund.test.ts
bff52d50563cd9c6bb29f90a39f642a6004d5ebb67bf4533e8279f8674768299  server/utils/zBilling/domain/refund.ts
7d16b5f911474f41326108ab3ab069bb2d485ea54970681a64b66f6f9d62eb28  server/utils/zBilling/providers/creem.ts
956a01374c3d5f5ba54abaaf47b1e9b23d0101c58d08ee70fd1d8137a17d6bab  server/utils/zBilling/test/create-checkout.test.ts
3002cdfde19e96f8f07445a5375cc321c2f3b4cc17978669bb024f8232e80e83  server/utils/zBilling/test/creem.test.ts
6b777966dc8454ae4e337a39de845a02bba4cc5ac3108e360454f8c26b4e2436  server/utils/zBilling/test/handle-webhook.test.ts
e7ef9feceaff7f8d2b4367c69bd3c4eb4a68400df5b948f014760007872472a3  shared/billing-catalog.ts
a007478b10a44642e2669269f08cfc14e6399b3ca61baa2a22c9286cf7e850bb  shared/wrapped/accounting.ts
1e90e164f8e39b3e6ba74b0bc79259050f29dbf967238728975915b61daf5323  shared/wrapped/consistency.ts
63fc30f397019d5195a549e85b29bdd71350fb59a5e2985edcfac437573dad95  shared/wrapped/coverage.ts
70fa7e6db04e02f80ac352422587358c16762567b4d652b7c4d72e6a1b6ca21a  shared/wrapped/local.ts
5ac1ab2929f821cf72b60cf42d5265f0658c34a5e352c09bd46ea1f5c67ebd67  shared/wrapped/products.ts
c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030  shared/wrapped/report-v1.schema.json
85175be627d446bf2ab9cd636c55e9bac3b61e8ee622185033a9bc4dc6042bef  shared/wrapped/schema.ts
048f361abf6a338db838de83afb058f893c3aa9c33ff8b1156c2a26252202b99  shared/wrapped/size.ts
50341412e9de81dbc6a71879490c0be592dd4d3bf6df85134dcb4bb9db4ef7cf  shared/wrapped/time.ts
74887e8e62629a64d7b2f2cf5c48032f798a34d4e17629854ea5fa1e4ac776bf  tsconfig.json
c2baf27080a42ed8290c4d3167a38072098e864877b277e77356105388150c16  wrangler.home.jsonc
74286d59937157ec844561e511dd0aa257d10c045a15bb06e2a658df01770dbd  wrangler.jsonc
```

</details>
