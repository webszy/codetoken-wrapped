# CodeToken Wrapped · Marketing 01

首发版为 27 秒、4∶5、1080 × 1350、60 fps。英文版和简体中文版分别烧录字幕，无旁白。原始需求保存在 [PROMPT.md](PROMPT.md)。录制所用网站版本为仓库 `a3d19b4`，素材和程序均位于本目录或直接引用该版本仓库资源。

## 中文版

- [中文 MP4](output/zh-CN/codetoken-wrapped-launch-v1-zh-CN.mp4) · [封面](output/zh-CN/codetoken-wrapped-launch-v1-zh-CN-cover.png)
- [分镜](output/zh-CN/codetoken-wrapped-launch-v1-zh-CN-contact-sheet.jpg) · [手机预览](output/zh-CN/codetoken-wrapped-launch-v1-zh-CN-mobile-preview.jpg)
- [FFmpeg 检测记录](output/zh-CN/verification.json) · [Chrome 播放记录](output/zh-CN/playback.json)

中文版只替换后期字幕。首页、提示词、按钮、官方报告、等级和评语均沿用原始英文录制。开场用原始观测值除以一亿，保留一位小数，显示为「39.9 亿 Token。」。两版共用镜头时间轴，中文版直接复制英文定稿 MP4 的 AAC 音轨。

在本目录使用已有的 `recordings/` 和英文定稿运行以下命令。简体中文预览和成片分别写入 `previews/zh-CN/` 和 `output/zh-CN/`。无须启动网站、重录或重新混音。

```sh
npm run preview:zh
npm run render:zh
npm run verify:zh
npm run playback:zh
```

简体中文文案在 `src/config.mjs` 的 `chinese` 中。中文版另需 macOS 系统字体苹方简体与宋体简体，以及 Fontconfig 的 `fc-scan` 和 HarfBuzz 的 `hb-subset`。程序在内存中读取所需字形，工程不分发系统字体文件。若从头构建，先按下方命令生成英文版和录制素材。

### 中文图文配图

在本目录运行 `npm run carousel:zh` 可用已有的录屏、星空、信封和官方报告生成六张 1080 × 1350 PNG。脚本沿用中文字体环境，另需系统 `zip`。渲染不改动中英文 MP4。发布时按文件名前缀 01 至 06 顺序选图，预览拼图不在压缩包中。

- [整组预览](output/zh-CN/carousel-preview.jpg) · [六张原图 ZIP](output/zh-CN/codetoken-wrapped-zh-CN-photos.zip) · [单张 PNG](output/zh-CN/carousel/)

第二张为公开 Demo 英文评语的中文意译。第三张是完整年度卡片，第四张取自第二页的用量时钟。统计范围限于该 Demo 一台电脑保留的 Codex 对话，时区为上海。更换示例请同步核对 `scripts/carousel.mjs` 中的评语、时段和裁切位置。

## 英文原版

- [发布用 MP4](output/codetoken-wrapped-launch-v1.mp4)
- [封面 PNG](output/codetoken-wrapped-launch-v1-cover.png)
- [20 帧分镜](output/codetoken-wrapped-launch-v1-contact-sheet.jpg)
- [手机预览，每格 390 px](output/codetoken-wrapped-launch-v1-mobile-preview.jpg)
- [FFmpeg 检测记录](output/verification.json) 与 [Chrome 播放记录](output/playback.json)

## 环境与复现

本机使用 macOS arm64、Node.js 24.18.0、pnpm 11.24、FFmpeg 与 FFprobe 9.0.1。需要 FFmpeg 的 libx264、AAC 编码器、loudnorm、showinfo 等滤镜。采集使用 Playwright 1.65.2 和 Chromium。合成使用 @napi-rs/canvas 0.1.80。浏览器回放检查使用本机 Google Chrome。其他机器应安装支持 H.264 与 AAC 的 Chrome。可留出 2 GB 以上空间用于帧、工作音频和成片。

先在仓库根目录启动网站，若主项目尚未安装依赖，先按根目录 README 安装。开发服务器仅需在采集时运行。

```sh
pnpm dev --host 127.0.0.1 --port 3427
```

在第二个终端从仓库根目录进入本工程。子目录有独立的 npm 锁文件，避免向站点工作区添加依赖。已有对应 Chromium 的机器可以跳过浏览器安装步骤，或设置 `CHROMIUM_PATH` 指向本机无头 Chromium。

```sh
cd marketing/videos/launch-v1
npm ci --workspaces=false --no-audit --no-fund
npx playwright install chromium
npm run capture
npm run preview
npm run render
npm run verify
npm run playback
```

已有本地录制素材时可以从 `npm run preview` 开始。合成、编码和验收离线运行。原始音轨已保存，重做视频无需重新生成音乐。下列命令可以局部重录、查看指定秒数的构图或单独试听混音。

```sh
npm run capture -- home
npm run capture -- report
npm run capture -- rain
SHOTS=0.5,2,4,6.6,8.7,11.45,12.5,14,16,18,20,22,23.12,24 npm run preview
npm run mix
```

预览输出为 `previews/study.jpg` 和 `previews/study/*.jpg`。混音输出为 `previews/final-mix.wav`。验证会从成片解码至 `previews/desktop/` 和 `previews/mobile/`。成片、原始录制、浏览器缓存、临时预览均在本目录的忽略规则中。`assets/audio/` 中的 WAV 属于工程源素材。

## 实拍内容与剪辑

[公开首页](https://wrapped.codetoken.cloud/) 和 [官方示例](https://wrapped.codetoken.cloud/report/WalterAIBuilder) 在本机开发环境中录制。Playwright 使用全新浏览器上下文，桌面视口为 1240 × 1000 CSS 像素，3 倍设备密度，按镜头从桌面截取所需区域。首页的代码雨 Canvas 自身限制为 2 倍密度，因此该层为 2480 × 2000。没有将横屏录制整体缩入画布。

| 时间 | 内容 |
| --- | --- |
| 0–5.35 s | 从官网 Canvas 取出代码雨及两侧关键词。固定数字位置，快速计数到 3.99 BILLION，随后出现单台电脑和删过部分记录的反转。 |
| 5.35–7.78 s | 首页真实立体字逐字转入，叠加品牌标题。 |
| 7.78–10.66 s | 桌面鼠标依次从 Codex 切换到 Claude、Antigravity、Grok，再回到 Codex。特写取自选择器和同一帧 Prompt。当前创建入口没有 All。 |
| 10.66–13.34 s | 实际点击 Copy Prompt 和 Agree & Copy Prompt，核对 Copied 及剪贴板中的匿名 Collect Only 模式，点击官方示例。无私有客户端、历史采集、上传或模拟执行结果。 |
| 13.34–16.58 s | 点击真实蜡封，压缩网站拆封和金色文字显现所需时间，星空、手、信封、头像和卡片均来自产品。 |
| 16.58–20.47 s | 使用 Demo 原生下载的年度页及习惯页，跟随数字、统计项、模型、时段、星期和月度图表。 |
| 20.47–23.42 s | 放大真实等级和评语，用原报告的星空及山景延展。短暂拉远到年度长图的完整首张卡片，保留官网二维码。 |
| 23.42–27 s | 回到代码雨，依次显示品牌、问题、金色挑战文案 “Think You Can Beat Me?” 和域名。 |

官方示例是 @WalterAIBuilder 在一台电脑上的 Codex 剩余记录，属于部分覆盖。共 3,989,243,582 observed tokens、83 个活跃日、最长连续 15 天、687 个会话。真实等级为 Lv.3 · AI Geek。评语为 “You said \"one more prompt.\" A billion tokens ago.” 数据来自 `app/utils/report/official-demo.ts`，采集脚本核对实际页面后才保存。展示的数字不代表所有设备的完整历史。复制匿名 Prompt 只获得本地统计指令，在线个人报告还需用户登录并同意上传。

## 工程与调整

- `capture/browser.mjs` 仅在录制上下文控制 requestAnimationFrame、performance.now 和 Web Animations 的时间，等待页面、字体和图片就绪。仅访问本机，不执行 Prompt。每个视频帧单独推进时钟并绘制。开头代码雨、翻字和长拆封动画会变速。鼠标位置来自真实交互，按时间记录后独立绘制指针和点击反馈。
- `capture/home.mjs` 与 `capture/report.mjs` 定义动作、截取矩形和原生下载。浏览器加载站点的真实组件和 CSS。只在录制上下文隐藏开发工具、导航等干扰项，释放页面时自动消失。点击匿名复制时将两秒反馈计时切换到视频时钟。只验证剪贴板模式，不落盘其内容。
- `src/config.mjs` 中的 `words` 控制字幕，`times` 控制节拍及分镜，`settings` 控制宽高、FPS、时长、Demo 路由、音频和域名。字幕可直接改后重新预览与渲染。修改时间、FPS、源站视口或路由须重新录制相应分镜，并复查涉及的绝对时间和取景矩形。
- `src/product.mjs` 设置首页的缩放、焦点和鼠标跟随。`src/report.mjs` 使用报告原生 800 × 1000 逻辑坐标，`src/titles.mjs` 处理计数、品牌与片尾。缓动、裁切和文字排版在 `src/draw.mjs`。改比例时先设置偶数宽高，再调整 `setup()` 的画布映射、各镜头的安全区、背景延展和编码级别，并同步更改 `scripts/verify.mjs` 的 4∶5 验收预期。当前只验收本次竖版。
- `scripts/mix.mjs` 设置音效入出点、音量、落点和尾音，两遍测量并归一化响度。`scripts/render.mjs` 按帧将 RGBA 送入 FFmpeg，输出 BT.709、yuv420p、H.264 High、AAC LC 双声道和 faststart MP4。`scripts/verify.mjs` 检查全片解码、时间戳、重复帧、黑帧、音量及轨道。低运动量统计也会计入有意留给阅读的短暂停留。`scripts/playback.mjs` 使用 390 CSS 像素宽的 HTML5 视频元素从头播放到 ended，记录浏览器报告的丢帧和停顿。该检查不覆盖 X 转码或实体手机。

## 来源和使用范围

- 当前使用的 `assets/audio/ignition.wav` 是通过 OpenAI Sound 为本片生成的 27 秒原创电子摇滚配乐，目标 128 BPM。拆封时只拉长上升音效，14.95 秒收住，15.10 秒报告铺满画面时进入重鼓、贝斯和电吉他。主重拍由 `src/config.mjs` 中的 `times.reveal` 控制。换音乐时需在 `scripts/mix.mjs` 重新标记上升音、第一拍和尾音的时间。
- `assets/audio/launch.wav` 与 `assets/audio/challenge.wav` 保留前两版配乐。`assets/audio/actions.wav` 是单独用 Sound 生成的计数、点击、敲击、确认音、低频冲击与玻璃质感点音。全部为 48 kHz 立体声。本工程没有下载商业曲库音乐、使用第三方采样包或使用聊天语音。
- 生成内容受实际账户适用的 [OpenAI 条款](https://openai.com/policies/terms-of-use/) 和 [服务条款](https://openai.com/policies/service-terms/) 约束。未引入另需购买同步授权的外部曲目。AI 输出可能相似，未取得独占授权或第三方权利担保。
- 品牌、已公开示例头像、主站界面、代码雨、星空、信封及插画来自本仓库，用于本次产品宣传。字体直接读取 `public/aster/unbounded-latin.woff2`、`public/report/cormorant*.woff2`。参见 [Unbounded 的 OFL 1.1](https://github.com/google/fonts/blob/main/ofl/unbounded/OFL.txt) 和仓库 `public/report/font-licenses.txt`。没有重新分发字体包。已有视觉资产和头像依项目方权限使用，未独立审计权属。
