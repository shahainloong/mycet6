# 六级单词跟读（mycet6）

六级词汇录音的跟读练习，主体是 `pwa/` 下可离线、可安装的单词跟读 PWA。
原始录音是“英文单词，中文释义”交替朗读，按 A–Z 排列；生成流水线（`tools/`）从录音中只截出英文朗读，
配上音标和释义，写成 PWA 的课程数据。用户说中文，回复、提交信息、PR 说明都用中文。

## 目录

| 路径 | 内容 |
|---|---|
| `pwa/` | 单词跟读 PWA：`index.html`、`styles.css`、`app.js`（全部页面逻辑）、`shadow.js`（跟读打分算法）、`recorder.js`（录音练习）、`examples.js`（例句、重音节拍、字母动画）、`scenes.js`（例句动画的画图工具）、`scenes/lessonNN.js`（每课的动画小场景，打开那一课才加载）、`sw.js`（Service Worker）、`manifest.json`、`icons/` |
| `pwa/lessons/` | 课程数据：`lessonNN.json` + `lessonNN.mp3`（只含英文朗读），以及 `index.json`（课程清单和 hash）。由流水线生成，不要手改 |
| `tools/build_lesson.py` | 生成流水线：原录音 → 课程 JSON + 音频 |
| `tools/validate.py` | 校验课程数据和 PWA，改完任何东西都要跑 |
| `tools/compare_ref.py` | 把生成结果和人工核对的参考词表（`tools/reference/lessonNN.json`）对照 |
| `tools/cambridge.py` | 剑桥英汉词典查询（音标、词性、释义），限速每秒 1 次，缓存在 `tools/dict_cache/` |
| `tools/cet6.txt` | 四六级词表，来自 KyleBing/english-vocabulary（BSD-3），流水线用它纠正听错的词 |
| `tools/overrides.json` | 剑桥词典查不到或需要更正的词，手工补音标/词性/释义（例如 predestine） |
| `tools/fixes.json` | 用户听音发现的漏词/错词：按课写 `{"at": 原录音秒数, "word": 单词}`，每次重跑都会生效（见下文“人工更正”） |
| `tools/examples/lessonNN.txt` | 手写的例句：序号、音节和重音、字母动画、例句、翻译；`tools/build_examples.py` 由它生成 `pwa/examples/lessonNN.json` |
| `tools/export_audio.py` | 导出给普通播放器用的 mp3 和字幕 |
| `tools/sw_stamp.json` | `validate.py` 记录的页面文件指纹，用来检查改了页面是否升了版本号 |
| `tools/make_icons.py` | 生成 `pwa/icons/` 下的图标（纯 Python） |
| `mycet6/` | 旧网站（第 1–5、11–15 课的单页练习，音频以 base64 内嵌）。**保持不动**，除非用户明确要求 |
| `.run/PWA 本地服务.run.xml` | IDEA 运行配置 |
| `.claude/launch.json` | Claude 内置浏览器的预览服务器：`static`（旧网站，8765）、`pwa`（8766） |

不进仓库：`tools/work/`（识别缓存，按课存放）、`tools/dict_cache/`（词典缓存）。

## 环境

- Windows 11，Python 3.9（`C:\D\ProgramFiles\Python\Python39`），Git 2.56，Node 仅用于 `node --check` 语法检查。
- Python 依赖：faster-whisper 1.2（small 模型，CPU int8）、ctranslate2、av（PyAV，解码和 mp3 编码）、numpy、beautifulsoup4。
- 电脑是 i7-8565U 笔记本，**没有可用的 GPU 加速**（MX150 驱动太旧）。识别很慢：新课每课约 20–35 分钟，有缓存时几秒。
  长任务放后台跑，并保持电脑唤醒。
- 原始录音目录：`C:\D\OneDrive\LearnEnglish\六级词汇\Lesson_NN.mp3`（第 01、02、03、11、12 课实际是 M4A，流水线按文件头识别）。
- `gh` 不在 PATH 里：用 `"C:\Program Files\GitHub CLI\gh.exe"`。
- Shell 用 PowerShell 5.1；Python 脚本用 `python -I` 运行，控制台输出中文前先 `sys.stdout.reconfigure(encoding="utf-8")`。

## 常用命令

```powershell
python -I tools\build_lesson.py 13             # 生成第 13 课
python -I tools\build_lesson.py 1-5 13 20-30   # 生成多课；结束时自动跑 validate
python -I tools\build_lesson.py 13 --fresh     # 忽略识别缓存重新识别
python -I tools\validate.py                    # 校验，0 个错误才算通过
python -I tools\compare_ref.py 2 3 4 5 13 14 15   # 和人工参考词表对照
python -I tools\export_audio.py 1-30           # 导出给普通播放器用的 mp3（带字幕），见下
```

`export_audio.py` 默认输出到原始录音目录旁边：`英文朗读/Lesson NN 英文.mp3`（整课，字幕按每个词计时）和
`英文朗读（单词）/Lesson NN/NNN word.mp3`（每个词一个文件，下一曲就是下一个词）。每个 mp3 都写了 ID3v2.3 标签
（标题、专辑、曲目号）和内嵌字幕（USLT，LRC 格式），旁边另有同名 `.lrc`。课程重新生成后要重新导出。

线上地址：`https://shahainloong.github.io/mycet6/`。`.github/workflows/pages.yml` 在每次合并到 `master`（改了 `pwa/`）后自动发布 `pwa/` 文件夹，
一两分钟后生效；也可以在 GitHub 的 Actions 页手动运行。录音和词典内容用户确认可以公开。

发布流程用的官方组件（2026-12 升级，都跑在 Node.js 24 上）：

| 组件 | 版本 | 当时的最新正式版 |
|---|---|---|
| `actions/checkout` | `@v7` | v7.0.1 |
| `actions/configure-pages` | `@v6` | v6.0.0 |
| `actions/upload-pages-artifact` | `@v5` | v5.0.0（内部用 `upload-artifact` v7） |
| `actions/deploy-pages` | `@v5` | v5.0.1 |

- 发布运行出现弃用提示（例如 “Node.js XX is deprecated”）时再升级。查最新版本：`gh release list -R actions/checkout --limit 1 --exclude-pre-releases`
  （PowerShell 里不要用 `gh api … --jq '…'`，引号会被拆坏）；先看新大版本的发布说明有没有破坏性改动。
- Pages 环境只允许从 `master` 发布，改了流程只能合并后看第一次运行：`gh run list --workflow pages.yml --limit 1`，
  `gh run watch <id> --exit-status`；运行的提示（annotations）应为空。

本地预览：IDEA 运行配置“PWA 本地服务”（`python -m http.server 8766 -d pwa`），浏览器打开 `http://localhost:8766`。
PWA 不能用 `file://` 打开（读不到课程数据，也没有离线缓存）。

## 课程数据格式

`pwa/lessons/lessonNN.json`（2 空格缩进，LF 换行）：

```json
{
  "lesson": 13, "title": "Lesson 13", "audio": "lesson13.mp3", "duration": 169.15,
  "words": [
    {"id": "13-001", "word": "elevate", "start": 0.0, "end": 1.21,
     "ipa": {"uk": "ˈelɪveɪt", "us": "ˈeləveɪt"}, "pos": ["verb"], "en": "…", "zh": "…"}
  ],
  "retired": []
}
```

- `start`/`end` 是在 `lessonNN.mp3`（拼接后的音频，不是原录音）里的秒数。
- **id 一经分配永不改变**：重跑时按“单词 + 第几次出现”沿用旧 id；新找回的词排在已有 id 之后（例如 `05-062`），不插到中间；
  消失的词的 id 进 `retired`。`validate.py` 会对比 git HEAD 检查 id 是否变了。用户的星标和最高分都按 id 存。
- 同一个词可能出现两次（不同词性分别朗读），这是正常的。
- `index.json` 里每课的 `hash` 按 JSON + mp3 的字节计算，作为缓存键（`lessonNN.json?v=<hash>`）。

## 修改页面文件时（重要）

1. **升版本号**：改了 `index.html`、`styles.css`、`app.js`、`shadow.js`、`recorder.js`、`scenes.js`、`examples.js`、`manifest.json` 或图标，必须同时：
   - 把 `pwa/sw.js` 里的 `const VERSION = "vN"` 加一；
   - 把 `index.html` 里 `styles.css?v=vN`、`shadow.js?v=vN`、`app.js?v=vN`、`recorder.js?v=vN`、`scenes.js?v=vN`、`examples.js?v=vN` 改成同样的版本号。
   `validate.py` 会检查两者一致，并在页面文件变了而版本没升时报错。
2. **重新记录指纹**：在功能分支上反复修改时，如果 `validate.py` 报“页面文件改过了，但 VERSION 还是 vN”，而 vN 是这个分支新升的、还没合并，
   先把指纹恢复成 master 的再校验：`git show master:tools/sw_stamp.json | Set-Content -NoNewline -Encoding ascii tools\sw_stamp.json`。
3. **LF 换行**：`.gitattributes` 规定 `pwa/` 和 `tools/` 下的文本文件在工作区也用 LF。本机 Git 设了 `core.autocrlf=true`，
   如果文件变成 CRLF，课程 hash 会对不上，`validate.py` 报一串“hash 过期”。Python 写文件时用 `newline="\n"`。
4. 新增页面脚本要加进 `sw.js` 的 `SHELL_FILES`、`validate.py` 的 `SHELL` 和版本号检查。

## PWA 的设计要点

- **音频整个载入内存再播放**（`fetch` → Blob → `URL.createObjectURL`）。`python -m http.server` 不支持 Range 请求，
  直接用文件地址时浏览器无法跳到单词位置，会从错误的地方开始一直播下去。不要改回直接用 mp3 地址。
- 播放一个词：设 `currentTime = start`，用定时器加 `timeupdate` 在 `end` 处停下。
- **Service Worker**：页面文件“网络优先”（服务器连得上就取最新，离线才用缓存）；课程数据“缓存优先”，按 `?v=hash` 区分版本；
  对 Range 请求会从缓存的完整文件里切片返回（Safari 需要）。
- **播放方式**和旧页面一致：循环全部（默认）/ 重复单词 / 随机顺序；每词重复默认 2 遍，间隔默认 1.5 秒。停止时点列表里的词只读一遍。
- **跟读本词**：先播示范，再录音，用 `shadow.js`（原样取自旧页面：MFCC + DTW + 音高）比较，给总分和发音/语调/时长分、音高曲线、建议；
  每词最高分存在 `store.best`。录音只在浏览器里分析。
- **录音练习**（`recorder.js`，顶栏“录音练习”打开的 `<dialog>`）：录下自己读任意句子并回放，可听示范（浏览器自带语音）、对比播放、倒着练。
  录音只在内存里，刷新就没了；句子和选项存在 localStorage 的 `cet6pwa:rec`。“同时识别”用浏览器的语音识别，Chrome/Edge 会把声音发到它们的服务器。
  录音、示范和回放要互斥：开始录音或关闭面板时先停掉所有声音，等待麦克风授权期间不能重复开始。
- **两种声音，两种颜色**：`--acc`（青绿）代表示范，`--you`（橙红）代表用户自己的声音，按钮、波形、音高曲线、分数都按这个用，不要混用。
  深色配色在 `styles.css` 里有两份（跟随系统、手动选深色），改颜色时要一起改。外观选择存在 `settings.theme`。
- **波形**（`app.js` 的 `loadPeaks`/`drawWave`）：整课音频按 8 kHz 解码一次算出每词 72 根柱子；跟读后下半边画用户的录音。
  示范和录音必须用同一个 `audible()` 去掉首尾静音，否则上下两半对不齐。
- **例句和动画**（目前有第 13、14、15 课）。给一课加例句：
  1. 写 `tools/examples/lessonNN.txt`（照第 15 课的格式）。例句原创，不抄词典；5–14 个词，除目标词外用简单词，日常和书面混合。
     音节里重读的那节前面加 `'`，以剑桥音标为准，脚本会核对。
  2. `python -I tools\build_examples.py NN`，再把 `lessonNN` 加进 `examples.js` 的 `HAVE`（`validate.py` 会检查）。
  3. 在 `scenes/lessonNN.js` 里画场景（`addScenes(关键帧, 画图工具 => ({单词: …}))`，工具在 `scenes.js`；改了也要升版本号）：320×150 的 SVG，画例句里的场面；颜色用页面变量，人脸和深色细节用 `SKIN`、`var(--deep)`，深浅色都要看得清；
     动画写成 `k("s-名字 时长 …")`，共用的关键帧 `s-…`、`t-…` 在 `styles.css`，本课自己的写在 `addScenes` 的第一个参数里，次数有限，停在完整的画面上。键是小写单词；同一拼写有两个词条时用 id（如 `"14-015"`）。
  - 画完要按几个时间点截图逐个看。变色动画要量字母本身的颜色：`.syl` 上不能加 `color` 过渡，否则会挡住外层的变色（flush 踩过）。
  - 内置浏览器放不出例句朗读，声音要请用户听。
- 宽屏下播放按钮和跟读按钮在单词卡片里、释义上面（换词时位置不变）；手机上播放条固定在屏幕底部。播放设置默认收起成一行摘要。
- 设置、星标、最高分、上次位置都存在 localStorage 的 `cet6pwa:v1` 里。
- 快捷键：← → 切换单词，空格 播放/暂停，回车 重播，R 跟读，E 听例句，S 星标，H 隐藏中文；媒体键和耳机按键可切换上一个/下一个。

## 踩过的坑

- **SVG 没有 `.hidden` 属性**：`svgEl.hidden = true` 只是挂了个普通 JS 属性，HTML 的 `hidden` 属性不变。播放/暂停图标是 `<svg>`，要用 `toggleAttribute("hidden", …)`。
- **测试界面要看实际画面**：读 JS 属性只能证明代码设了值，不能证明屏幕变了。验证显示类改动要截图，或读 `getComputedStyle(...).display`。
- **浏览器缓存旧文件**：Python 的简易服务器不发缓存头，浏览器会自己缓存旧脚本；所以脚本和样式地址带 `?v=版本号`。
  用户浏览器里还是旧页面时，让他按 Ctrl+Shift+R，或点页面顶部“有新版本可用 → 刷新”。
- **左栏是可滚动的 flex 列**：里面的区块要 `flex-shrink:0`，否则会被压扁、互相遮挡。
- **PowerShell 引号**：`git commit -m` 和 `gh pr create --title/--body` 的参数里有中文引号（“”）时会被拆坏。
  提交信息和 PR 说明一律写到临时文件，用 `git commit -F <文件>`、`gh pr create --body-file <文件>`。
- **Git 后台拉取会卡住**：IDEA 偶尔留下卡住的 `git fetch` 进程，会挡住 Git 升级安装程序；让用户在任务管理器里结束。
- **剑桥词典**：查变形词（curbed、pros）会跳到原形页面，流水线只接受页面正好是这个词本身的结果；短语动词页面的音标在页头。

## 生成流水线要点

- 步骤：按静音切段 → 中文发音段内若紧跟英文词就再切开 → 整段中文识别 + 段首英文识别 → 按字母序用动态规划挑出单词 →
  用四六级词表纠正近音词 → 按中文释义找回漏词 → 逐个英文复核（必要时挪到相邻段）→ 对“可能漏词”的长段落逐段单独识别 →
  查剑桥词典 → 拼接音频（每词前 0.06 s、后 0.12 s，词间 0.5 s 静音）→ 写 JSON、分配 id、校验 → 打印可疑词和可能漏词的位置。
- 识别中间结果缓存在 `tools/work/LNN/`（`zh_whole.json`、`en_heads.json`、`probe.json`、`verify.json`、`gaps.json`、`cuts.json`、`segs.json`、`result.json`）。
  改了切段逻辑时，按段号存的缓存会按段落起止时间自动迁移，不用全部重跑。
- 质量基准：第 2、3、4、5、13、14、15 课和人工参考词表逐词一致（只有英美拼写差异）。改流水线后必须用 `compare_ref.py` 回归这几课，不能多出或漏掉词。
  第 1、11、12 课的参考词表来自旧网站，本身有错，以录音为准。
- **人工更正**：用户听音报告的错词或漏词，先用识别器单独听一下那一段确认（`Recognizer().single(x, (a, b), "en", EN_PROMPT)`），
  再看能不能修流水线本身（例如第 12 课 disposal、distort 被“按中文释义改为”改错，修法是：英文复核听到的正好是这个词时，不再按释义改）。
  修不了的写进 `tools/fixes.json`：`at` 是原录音里英文开始的秒数（构建报告里的“原音频”时间），流水线会在那里切段并收录这个词，
  报告里标“人工更正”。改完重跑这一课，跑 `compare_ref.py` 回归，并重新导出 mp3（`export_audio.py`）。
  注意 id 按“单词 + 第几次出现”沿用：改名的词会得到新 id，旧 id 进 `retired`。
- 已知认不出的词：第 29 课 tow，第 30 课 vacant、vegetation。人工听音的核对清单生成在 `tools/work/听音核对清单.md`（脚本 `tools/work/make_report.py <构建日志>`；`tools/work/` 不进仓库，只在本机）。

## 工作方式

- 每次改动：从最新的 `master` 开分支（`feature/…`、`fix/…`、`docs/…`）→ 提交 → 推送 → 用 `gh` 开 PR → 用户说“合并”后用 `gh pr merge --merge` 合并（保留合并提交）→ 切回 `master` 并 `git pull --ff-only`。
- **界面改动先给用户看效果**：在 `try/…` 试用分支上改好，让用户在自己的浏览器刷新查看，用户选定后再升版本号、提交、开 PR；不要就删掉试用分支。
- 合并前跑 `validate.py`（0 个错误）和 `node --check pwa/app.js pwa/sw.js pwa/shadow.js pwa/recorder.js pwa/scenes.js pwa/examples.js`。
- **内置浏览器的限制**：注册不了 Service Worker、不能用麦克风。离线缓存、“有新版本”提示和真实录音要请用户在自己的浏览器里确认，并在 PR 里写明没测到的部分。
  测试时 `http://127.0.0.1:8766` 和 `http://localhost:8766` 是不同的源，缓存互不影响，可以用来避开旧缓存。
