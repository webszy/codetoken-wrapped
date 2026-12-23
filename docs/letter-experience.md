# CodeToken Wrapped · Stage 05.1 多位 AI 伙伴的年度来信

[打开本地报告](http://127.0.0.1:3051/report/2026) · [九页成品大图](previews/letter-05-1/multi/all-nine.webp) · [手机阅读全程](previews/letter-05-1/multi/phone.webp) · [来信收集](previews/letter-05-1/multi/inboxd.webp)

这份开发预览把四位 AI 伙伴的年末寄语装进同一份年度报告。点击原有火漆开启。默认样例在桌面上有九页，手机会按实际字宽重排。Rowan、画像、统计、寄语和荣誉均为合成样例。纸张与下载图保留 PREVIEW 字样，未发布为用户报告或官方年度 Demo。

![年度身份、数据星盘、Claude 署名和最后一页](previews/letter-05-1/multi/highlights.webp)

## 从开信到收藏

原有信封、火漆、白手套、拆信刀、星轨、音效和开信时间轴保持不变。阅读器接收原场景的揭晓事件。深蓝信纸上保留同一座山间天文台，金线刻度盘依次承载头像、用量和通信者的徽记。最后一页的月亮下只出现实际收到的信，顺序跟随收件顺序。

| 桌面实拍 | 阅读内容 |
| --- | --- |
| [01 · Your 2026](previews/letter-05-1/multi/desktop-1.webp) | 头像和名字下方，两条金色轨道环绕全年 Token 数。活跃天数、最长连续天数、会话、等级、称号和徽章收在同一张纸上。 |
| [02 · Your Coding Habits](previews/letter-05-1/multi/desktop-2.webp) | 输入、缓存读取和输出，四位伙伴与四种模型的占比，24 小时时钟、星期柱、月度折线与夜间习惯。触摸或悬停可查看精确值，Details 可查[完整数字](previews/letter-05-1/multi/detailsp.webp)。 |
| [03 · Codex](previews/letter-05-1/multi/desktop-3.webp) · [04 · 续页](previews/letter-05-1/multi/desktop-4.webp) | 进入第 3 页时[钢笔开始书写](previews/letter-05-1/multi/inkfirst.webp)。第二页正文直接呈现，再签名、盖章。 |
| [05 · Claude](previews/letter-05-1/multi/desktop-5.webp) | 单页来信。暖铜色星盘与印记，正文直接呈现，[只播放落款](previews/letter-05-1/multi/inkclaude.webp)。 |
| [06 · Antigravity](previews/letter-05-1/multi/desktop-6.webp) · [07 · 续页](previews/letter-05-1/multi/desktop-7.webp) | 蓝色徽记与长签名。信内页码与整册页码分开。 |
| [08 · Grok](previews/letter-05-1/multi/desktop-8.webp) | 淡紫色印记和最后一封短笺。 |
| [09 · 结束页](previews/letter-05-1/multi/desktop-9.webp) | 四封微型来信和排行榜预告。Like、Share 明示未接入。Download 直接生成整册 PNG 长图。阅读中的下载图标仍可选任一页导出 1600 × 2000 PNG。Replay 从封好的信封重新开始，Create Your Wrapped 回到首页。 |

## 七个场景

本地运行 `pnpm dev --host 127.0.0.1 --port 3051`。下表的页数来自 1440 × 940 的 Chromium 实测，中英场景使用 390 × 844。页数包含独立结束页。

| 入口 | 来信 | 页数与检查点 |
| --- | --- | --- |
| [单 Agent](http://127.0.0.1:3051/report/2026?scenario=single) | Codex | 4 页。书写、署名和盖章同页完成。 |
| [All](http://127.0.0.1:3051/report/2026?scenario=all) | 四封短信 | 7 页。每位作者独立署名。 |
| [长短混排](http://127.0.0.1:3051/report/2026?scenario=mixed) | 四封，默认入口 | 9 页。Codex 和 Antigravity 自动分页。 |
| [部分收到](http://127.0.0.1:3051/report/2026?scenario=partial) | Codex、Antigravity | 5 页。左上角 Letters 里可以补收 Claude 或 Grok。 |
| [无来信](http://127.0.0.1:3051/report/2026?scenario=none) | 无 | 3 页。数据页后直接显示[结束画面](previews/letter-05-1/multi/noletter.webp)。 |
| [统计缺失](http://127.0.0.1:3051/report/2026?scenario=missing) | 四封 | 7 页。[纸面](previews/letter-05-1/multi/partialdata.webp)和[明细](previews/letter-05-1/multi/partialledger.webp)区分缺失、零值和未归属。 |
| [中英文](http://127.0.0.1:3051/report/2026?scenario=bilingual) | Claude、Codex、Grok | 手机 7 页。首封改由 Claude 执笔，中文两页，随后是双语和英文短笺。 |

[访客预览](http://127.0.0.1:3051/report/2026?scenario=partial&view=guest)可直接阅读，不挂载收集入口。`view=guest` 仅用于本地切换视图，不提供身份校验。未来由授权后的数据源决定是否提供收件能力。旧的 `?letter=short` 和 `?letter=none` 仍可使用。

- [桌面收集面板](previews/letter-05-1/multi/inboxd.webp)与[手机面板](previews/letter-05-1/multi/inboxm.webp)仅列出当前报告的伙伴。Copy Prompt 在浏览器确认写入剪贴板后才显示 Copied，失败时可手动选取。Add sample 仅在本地补入虚构寄语并定位到该信，Read letter 跳转到已收来信。重播保留当前收件状态，刷新恢复样例。
- 纸面左右滑动、方向键和页码两侧的箭头均可翻页。暂停、继续、Skip 或 Esc 控制当前书写，导航获得焦点时空格切换暂停。回看直接展示完成态。Replay 清空已播放记录，保留静音选择。系统减少动态效果时直接展示完成态。
- 手机按实际信纸宽度调整字号与分页。横屏时导航移到纸张右侧。切换尺寸后按作者和原页首文字的位置定位，避免回到报告开头。若正在书写的页面需要重新断行，则切为完成态。

![中英样例手机七页和拥有者收件面板](previews/letter-05-1/multi/phone.webp)

## Stage 05.2 · 整册 PNG 导出

在最后一页点击 Download 即可生成一份 `CodeToken-Wrapped-2026-Preview.png`。进度弹窗支持取消。图片读取或编码失败时可重试。长图首页右上角印有[官网二维码](../app/assets/letter/wrapped-site.svg)，下方仅印 wrapped.codetoken.cloud。底部保留原品牌和网址，各页保留 PREVIEW。开发样例扫码指向 https://wrapped.codetoken.cloud ，没有个人链接。单页下载与阅读界面不显示二维码。

[导出实现](../app/utils/report/letter-export.ts)使用点击时的信册分页和原绘制器，包括独立的结束信纸。只合成信纸和已完成的墨迹，不捕获网页控件。落款、印章和正文使用独立播放进度，后续信件的静态续页也会绘制。若屏幕在生成时旋转，当前下载保留开始时的排版。

每张纸为 1600 × 2000 像素，相邻页面间隔 80 像素，末尾品牌区高 264 像素。总高度为 `2000 × N + 80 × (N − 1) + 264`。官网码使用 29 × 29 个模块和四周各四个模块的静区，按每模块 4 像素绘制在浅金色底纹上。正式报告可通过 `brand.share` 提供与已发布链接匹配的二维码图像，码下仍只印域名。

[PNG 编码](../app/utils/report/png-stream.ts)逐页复用绘制层，按最多 64 行一块读取像素，通过浏览器原生 CompressionStream 生成无损 PNG。无需整张长图大小的画布，也无需 Worker、上传或服务端绘图。浏览器需支持原生 deflate 压缩。最终 Blob 仍占用设备存储，部分图片查看器可能限制超长图片的显示。

### 下载验收

使用 Chromium 在修改前保存单页 PNG，再从结束页实际下载长图。对每张信纸按坐标裁取、解码，和同一视口下的原图逐像素比较，加入官网码前，44 页全部一致。加入后，复核桌面九页与手机七页长图，仅首页右上角二维码及域名区域不同，单页导出未变。macOS 系统识别器可从原尺寸及缩至 1000、800、600 像素宽的首页解码。更小的缩略图请放大扫码。

| 场景 | 视口 | 页数 | 长图像素 |
| --- | --- | --- | --- |
| 单 Agent | 1440 × 940 | 4 | 1600 × 8504 |
| 四封短信 | 1440 × 940 | 7 | 1600 × 14744 |
| 长短混合 | 1440 × 940 | 9 | 1600 × 18904 |
| 部分来信 | 1440 × 940 | 5 | 1600 × 10584 |
| 无来信 | 1440 × 940 | 3 | 1600 × 6424 |
| 中英文 | 390 × 844 | 7 | 1600 × 14744 |
| 长短混合 | 375 × 667 | 9 | 1600 × 18904 |

额外验证了图片加载失败、重试、取消、重复点击、补收 Grok 后再导出，以及原单页下载。将测试浏览器里的单封寄语延长到 20 页并在导出期间改变视口，得到 23 页、1600 × 48024 的图片，记录到的最大画布高度为 2000 像素。[编码测试](../scripts/wrapped-letter-png.test.ts)覆盖 PNG 格式和校验、超长图尾行、透明或缺失像素以及中断。

## 统计口径

[样例生成](../app/utils/report/letter-fixture.ts)使用合成观测值。[显示适配器](../app/utils/report/letter-data.ts)首先调用项目现有的 `validateReport`，结构或跨维度校验失败时拒绝渲染该数据。个人资料和来信独立于 Collector V1。

- All 样例按 UTC 统计 183,721,306 Token、320 个活跃日、55 天最长连续活跃和 1,248 次会话。输入 150,651,471，输出 33,069,835。缓存读取 93,697,866、写入 14,697,704 已含在输入中。推理用量没有可核实的细分值，标记 Unknown。
- Antigravity CLI 和 IDE 在产品层合并为一位通信者。模型按模型名跨 Agent 聚合。时钟来自 hourly，星期和月份来自报告时区的 daily 日期。Token 峰值为 22 时、周三和 11 月。21 时至次日 3 时前占已知小时用量的 39.2%。
- 各维度占比分母仅包含该维度已归属且已知的 Token。没有正值时不标峰值，并列时保留全部并列项。纸面各列最多四项，Details 保留全部。
- 缺失样例中，04 时未知、05 时为零、6 月无观测值。折线不跨缺口。模型、日期、小时各有 4,812,195 Token 未归属，三者是相同用量在不同维度的缺口，不能相加。部分年度只显示已知小计，不授予演示等级。
- 等级和徽章采用前端演示规则。完整年度达到一亿 Token 对应 Level 08 · The Astronomer。Night Owl 要求完整小时数据的夜间占比至少 30%，Pathfinder 要求至少四种已知模型，Steadfast 要求至少连续活跃 30 天。

## 代码与素材

[报告入口](../app/pages/report/%5Byear%5D.vue)仅在开发模式的 2026 报告动态加载[样例](../app/utils/report/letter-preview.ts)和[阅读器](../app/components/report/LetterReader.vue)。[原信封场景](../app/utils/report/envelope.ts)仍负责开启、星空和音效。没有更改 Collector、Adapter、Skill、V1 Schema、首页 Prompt 或校验逻辑，没有增加 UI 框架或后端。

- [信册](../app/utils/report/letter-book.ts)接收经校验的报告、昵称、头像、独立的 letters 数组和可选的 inbox。每封来信含 agent、message 和 ISO 日期 date。接 API 时替换样例数据来源与收件操作即可。外域头像需允许跨域画布导出。
- [信纸](../app/utils/report/stationery.ts)共享逻辑尺寸和导出坐标。[年度身份](../app/utils/report/annual-print.ts)、[习惯分析](../app/utils/report/habits-print.ts)、[作者信头](../app/utils/report/companion-print.ts)、[结束画面](../app/utils/report/ending-print.ts)独立绘制。[来信收集](../app/components/report/LetterCollection.vue)和[统计明细](../app/components/report/LetterLedger.vue)复用 Nuxt UI，加载和错误沿用 UiAsyncState。
- [分页计划](../app/utils/report/letter-plan.ts)和[分页器](../app/utils/report/letter-pages.ts)按信件顺序、真实字宽和行高分配每页内容。跳过空白来信。中文优先使用设备上的楷体并逐级回退，不同设备的行数可能略有不同。
- [书写适配](../app/utils/report/ink/index.ts)直接复用用户提供的 CodeToken-Letter-Editor.html 提取的[原画笔、遮罩、签章与时间轴](../app/utils/report/ink/renderer.js)。Codex 保留附件原署名，另三位作者使用[专属签名笔画](../app/utils/report/ink/signatures.js)，复用同一动画机制。[播放控制](../app/composables/useLetterPlayback.ts)分别记录正文和每位作者的签章，独立导出不会改变当前播放进度。
- [山景](../app/assets/letter/observatory.webp)与[预览头像](../app/assets/letter/portrait.webp)沿用本阶段生成的原画，[提示词](previews/letter-05-1/image-prompts.txt)已保留。四枚品牌标志取自 [Lobe Icons](https://github.com/lobehub/lobe-icons)，本地使用金色版本，附 [MIT 许可](../app/assets/letter/marks/LICENSE)。书写字体附 [Caveat 许可](../app/utils/report/ink/OFL.txt)。运行时不会请求外部图标或读取 Downloads。

## 验收记录

| 检查 | 结果 |
| --- | --- |
| 注册表和设计系统 | `pnpm registry:check` 通过 7 个组件。在 /dev/design-system 检查 Ready、Loading、Empty、Error 状态。 |
| 数据与单测 | 2000–2099 年的三类合成报告共 300 份通过 V1 校验。`pnpm test:wrapped` 55 项通过，包含在 `pnpm test:unit` 的 275 项全部通过的测试中。 |
| 静态检查 | `pnpm typecheck`、`pnpm lint` 和 `git diff --check` 通过。Lint 使用项目已有的 pnpm 本地二进制目录。 |
| 两套生产构建 | `pnpm build:home` 与 `pnpm build` 均通过。检查 dist/home 和 .output 的页面、脚本、样式和资源，未找到合成来信、示例身份、手写字体或新信纸底图。原 Skill 与 Collector 的构建校验通过。未部署。 |
| Chromium | 七种场景、访客视图、补收、复制成功与失败分支、五类图表取值、触屏滑动、键盘翻页、暂停、跳过、回看、减少动态效果、静音重播与九份 PNG 导出均通过。复制测试使用隔离的剪贴板替身，未写入系统剪贴板。 |
| 响应式布局 | 测试 320 × 568、375 × 667、390 × 844、568 × 320、844 × 390、768 × 1024、1366 × 768 和 1440 × 940，检查纸张与操作区边界及重叠。[小屏](previews/letter-05-1/multi/tinyletter.webp) · [横屏](previews/letter-05-1/multi/widelast.webp) |

手机验收采用 Chromium 视口和触控模拟，未覆盖 iOS Safari 或 Android 真机。没有调用真实 Agent、提交寄语、上传数据或实现登录、点赞、分享、支付、动态 OG 及排行榜服务。
