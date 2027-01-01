# 下一阶段准备：主界面 UI 优化 + 角色图鉴 + 角色 / 技能编辑器

> 状态：P3 技能迁移已全部完成（38 / 38），等待验收后推送 v0.9.0。
> 本文档把下一阶段的三个页面任务拆清、列出已确认的数据来源与可复用接口，供新对话直接接手。
> 还没写任何页面代码，只做了数据与接口盘点。

## 0. 不变的工程约定（接手前必读）

- **零构建、全局脚本**：每个文件 `TBP.define('层/名字', [依赖], fn)`，新文件必须登记进 `js/manifest.js`；不要引入 npm / 打包 / ES Module。
- **分层**：`core/` 不碰 DOM；`content/` 是纯数据与纯逻辑（可测）；`app/` 才是页面胶水。
- **随机流**：逻辑用 `game.rng`（种子流）；页面 / 特效的随机用视觉随机流，不得影响对局。
- **技能数值**：`js/data/characters-data.js` 是唯一数值源；技能默认值与字段说明在 `js/content/skill-schema.js`；对局装配走 `core/skills.attach`（数据覆盖默认值）。**编辑器只改 characters-data，不要改模板。**
- **验证四件套**：
  1. `node tests/run.js`（当前 118 项，新功能要补断言）
  2. `node tools/sim.js`（固定种子模拟，确认引擎没被改坏）
  3. `node tools/smoke-browser.js --url "xxx.html" --wait 900 --shot .preview/xxx.png --eval "(...)"`（真实浏览器 + 控制台错误检查）
  4. 跨进程确定性：同命令跑两次 `--json` 逐字节一致
- **素材**：立绘在 `assets/chara/`（已入库，署名 忍忍_ninnin）；音频与录像被 `.gitignore` 排除。

## 1. 已有可复用数据（图鉴 / 编辑器都靠它）

| 数据 | 位置 / 接口 | 说明 |
|---|---|---|
| 角色列表 | `TBP.require('content/characters')` → `ids() / get(id) / count()` | 已校验；含 `name/color/radius/hp/atk/basic/speed/turn/img/imgScale/imgFacing/dmgColor/ai/skills` |
| 单个角色 | `get(id)` | 技能项：`id/cd/dmg/enabled/cast/range/hits/color` + 专属字段 |
| 技能名称与描述 | `content/skill-schema` → `get(id)` = `{ name, desc, passive, fields, defaults }` | 38 个技能**全部**有 `name` 与 `desc`（已核查） |
| 技能字段与默认值 | `skill-schema` → `fields(id) / labels(id) / defaults(id) / allowedKeys(id) / build(id, data) / validate(id, data)` | 就是原旧版 `SKILL_EXTRA` + `SKILL_LABEL` + 校验，已单源化 |
| 技能运行逻辑 | `core/skill-registry` → `get(id)`（模板，含 `want/start/tick` 等） | 图鉴只读 `id/name/desc` 即可，不依赖模板内部 |
| 异变 | `content/mutations` → `list() / get(id) / count()`，数据在 `js/data/mutations-data.js` | 图鉴可选加异变页签 |
| 立绘 | `assets/chara/<img>`（角色字段 `img`、`imgScale`、`imgFacing`） | `app/setup.js` 已有头像加载写法可抄 |
| 旧版实现参考 | `D:\Project\TouhouBallPVP`：`codex.html` + `js/codex.js`（图鉴）、`editor.html` + `js/editor.js`（编辑器） | 只抄交互与操作项，**不抄 DOM 结构与全局写法** |

现成页面外壳：`index.html`（home，浅色主题）、`setup.html`（会话草稿 + 渲染模式）、`play.html`。
主题变量在 `css/style.css` 的 `:root`（浅色「晴空浅蓝」），`body.page-play` 覆盖回深色。新页面沿用浅色主题。

## 2. 任务 A：主界面与全局 UI 优化（先做，量小）

用户反馈过"先这样子吧，后续再优化"，所以保留现有结构、只做打磨，不改流程：

- **主界面 `index.html` / `js/app/home.js` / `css/style.css`**
  - "更多"两项目前是死占位（`MORE` 数组写死"即将开放"）：改成可点击入口，分别指向 `codex.html` 与 `editor.html`；由模块渲染，不再硬编码。
  - 背景从纯色渐变加一点轻装饰（低饱和光斑 / 云纹 / 格子），标题区增加副标题与版本号（可读 `CHANGELOG.md` 最新版或写常量）。
  - 模式卡片：可加一行"上次使用阵容"的小字（从 `localStorage` 的 `tbp.v2.draft` 读，有才显示）；保证手机窄屏单列可读。
- **设置页 `setup.html` / `js/app/setup.js`**
  - 顶栏加"图鉴""编辑器"小链接；移动端（<720px）方式/异变卡折行；"开始对战"和链接区更明显。
  - 不需要改 `app/session.js` 数据逻辑。
- **对局页 `play.html` / `js/app/play.js`**
  - 保持深色；左上返回和结算三按钮已有；可叠加一个小 HUD（时间、剩余存活数）——但不要动渲染器的 1080×1440 画布内容。
- **验收**：`node tests/run.js` 全过；smoke 截图 `index.html`、`setup.html?mode=custom&t=reimu,sakuya|marisa,remilia&mut=hp_double&seed=7`、`play.html?seed=1`，控制台无错误；"更多"里两个入口能跳转。

## 3. 任务 B：角色图鉴（`codex.html` + `js/app/codex.js`）

**页面结构**（浅色主题，建议左列表右详情，窄屏上下堆叠）：

1. 顶栏：标题、搜索框（角色名 / id / 技能名模糊过滤）、返回主界面。
2. 左栏：角色卡片网格（立绘头像 + 名称 + HP/攻/速 简标），点击切换详情；`?char=reimu` 可深链到指定角色。
3. 右侧详情：
   - 大立绘（沿用 `imgScale/imgFacing` 处理）+ 名称 + 基础属性（HP、普攻伤害 `atk`、速度 `speed`、半径 `radius`、转向 `turn`，普攻次数 `basic`）。
   - AI 参数（`c.ai` 里的 engagePad / aggro / caut 等）：用条状展示，字段含义可写简短中文说明。
   - 技能列表：每个技能一张卡——`schema.get(skill.id).name / desc`，当前数据值（`cd / dmg / cast / range / hits` 及专属 `fields`，字段名用 `schema.labels(id)`），`enabled === false` 时标"未启用"，`passive` 标"被动"。
   - 数值条：血量/伤害/冷却用相对全角色最大值的横条，便于横向比较。
4. 可选：顶部页签"角色 / 异变"，异变页读取 `content/mutations` 列出 25 条（按层级分组）。

**数据注意事项**
- 角色 `skills` 里的 `name` 大多没有（只有少数），**名称一律取 `skill-schema.get(id).name`**；若 schema 没有该 id 才回退到 `id`（未注册技能也应能显示，标记"技能逻辑未迁移"）。
- 图鉴纯只读，不写 `localStorage`（除了搜索词可不存）。
- 新增文件：`codex.html`、`js/app/codex.js`、`js/manifest.js` 登记、`css/style.css` 追加图鉴样式段。

**验收**
- 新增 `tests/`（可选但建议）：对 `characters + skill-schema` 的联合展示数据做一次纯函数抽取（如 `content/codex.js` 的 `buildEntries()`），断言 19 个角色、38 技能都有名字与描述。
- smoke：`codex.html` 默认渲染、`codex.html?char=reimu` 深链、搜索过滤、点击换角色，截图无错；tab 切异变正常。
- 手工：逐个点 19 个角色，不应有空白 / `undefined` 文本；立绘缺失时有占位。

## 4. 任务 C：角色与技能编辑器（`editor.html` + `js/app/editor.js`）

**先拆纯逻辑，再接页面**（这样逻辑能单测、可回归）：

- 新模块 `js/content/editor-model.js`（纯数据，不碰 DOM / 文件）：
  - `load()`：深拷贝 `content/characters` 的原始数据为可编辑草稿（不要直接改模块返回的对象；`characters.get` 是否冻结需要确认，稳妥做法是 deep clone）。
  - `validateAll(draft)`：复用 `characters.validate` 思路 + `skill-schema.validate`，返回 `{ ok, issues[] }`（带字段路径）。
  - `updateChar(draft, id, patch)` / `updateSkill(draft, charId, skillIdx, patch)` / `addSkill / removeSkill`（需要角色上限与重复技能规则，旧版允许重复吗？**接手时先看旧 editor 再定**，保守做法：同角色同技能 id 允许但给出提示）。
  - `serialize(draft)`：**输出与现有 `js/data/characters-data.js` 同格式的文件内容**（含头部注释、缩进、`window.CHARACTERS = {...}`）。必须保证"载入 → 不改 → 序列化 → 再载入"数据完全一致（往返测试）。
  - `resetToDefault(draft, id)`：用内置的原始数据恢复某个角色（原始值从 `characters` 模块拿，别写第二份）。
- 写回磁盘（浏览器限制）：
  - 首选 File System Access API：`showOpenFilePicker` 选 `js/data/characters-data.js` → 保留 handle（可存 IndexedDB，旧版有实现可参考）→ `createWritable()` 写回 → 页面提示"已保存，刷新生效"。
  - fallback（Firefox / file:// 限制）：生成内容并用 `<a download="characters-data.js">` 下载，提示手动覆盖 `js/data/characters-data.js`。
  - 不能直接修改磁盘时，不要假装保存成功（明确状态条）。
- 页面 `editor.html` / `js/app/editor.js`：
  - 左栏：角色列表 + 搜索 + "新增角色"（可选，先复制模板）+ 删除（需二次确认；只剩 1 个角色时禁止）。
  - 右栏：基础字段（名称、颜色、半径、HP、普攻、速度、转向、立绘文件名、立绘缩放/朝向、伤害飘字颜色）与 AI 数值；技能区：每个技能一块，通用字段 `cd / dmg / enabled / cast / range / hits / color` + `skill-schema.fields(id)` 生成的专属滑杆/数字框，标签用 `labels(id)`。
  - 特殊字段：`sanae_omikuji` 的 `slip` 档位表、`satori_recall` 的 `copyPool` 名单——旧 editor 有专门 UI，本轮可先用"只读 + JSON 文本框编辑并校验"，再考虑专用控件。
  - 顶栏：未保存标记、"校验问题"面板（点击问题定位字段）、"保存到文件"、"下载副本"、"还原此角色"、返回主界面 / 进入图鉴、以及"试玩"（按当前草稿生成 `play.html?t=...` 链接——可选，需要先想清楚不被保存数据拖累）。
  - 草稿自动存 `localStorage`（如 `tbp.v2.editor`），刷新不丢；提供丢弃草稿。
- **测试重点**
  - `editor-model`：序列化往返一致、修改后校验能报错（负数 HP、未知技能 id、未知参数）、`skill-schema` 字段都能被更新、`resetToDefault` 等于内置值、序列化输出可被 vm 重新加载且得到相同对象。
  - smoke：`editor.html` 能列出 19 个角色、改一个数值后校验通过、改成非法值出现提示、下载按钮存在（不测真实写盘）；控制台无错误。

## 5. 与后续阶段的关系（别踩）

- **异变对局效果**、**音频**、**视频导出**排在后面；`setup.html` 已能抽异变并拼接 `?mut=`，只是引擎尚未消费，编辑器 / 图鉴不要依赖这些未做的部分。
- 编辑器改的是 `characters-data.js`，这会改变模拟与测试基线（例如 `tests/engine.test.js` 里灵梦普攻 20 / 魔理沙 10 的回归断言）。保存后如果测试变了，别改测试去凑——把测试改成"从 `characters` 读取期望值"，或提示用户备份数值。**优先方案：把 engine.test.js 里写死的 20/10 改成读角色数据**，这样编辑器改数值不会让测试失败。
- 下一步发布节奏照旧：每个阶段自检 → 用户验证 → `git push`（走 `novitamin` SSH 通道）+ 升版本 + 更新 `CHANGELOG.md`。

## 6. 推荐顺序与工作量预估

1. 主界面 UI 优化（半天内）：照第 2 节清单改完 → smoke 截图 → 提交。
2. 图鉴（约 1 个阶段）：先 `content/codex.js` 的纯函数拼接数据 + 测试，再页面 + 样式 → smoke → 提交。
3. 编辑器（约 1 个阶段）：先 `content/editor-model.js` + 往返测试，再接页面与写回 → smoke → 手工验证写盘（用户本机 Chrome 才支持 File System Access）→ 提交。

## 7. 新对话开场白（可直接复制）

> 项目在 `D:\Project\TouhouBallPVP-v2`（旧版 `D:\Project\TouhouBallPVP` 保留不动作参考）。这是东方弹球 PVP 的零构建模块化重写版，仓库 GitHub `novitamin/TouhouBallPVP-v2`，通过 remote `novitamin`（SSH 别名 `github-novitamin`）推送；`origin`/givepeach 的 HTTPS 凭据保持不动。先读 `README.md`、`docs/architecture.md` 的"当前状态"，以及 `docs/next-stage.md`（下一阶段准备）。
>
> 已完成的进度：P0/P1 地基与技能 schema 单源；P2 确定性引擎 + 渲染 + 多页面壳（index 主界面 → setup 阵容设置 → play 对局）+ 浅色主题；P3 技能系统 38/38 全部迁入（`js/content/skills/*.js`、`js/core/skills.js`、`skill-primitives.js`、`skill-entities.js`），并已把时间停止、地底蔷薇改造成"全局非唯一"（口径：每次施放独立实例 / 定身或冷却按已确认规则 / 红雾每人独立 / 不死鸟每人一次）。最近提交 `54aae94` 是 v0.9.0（如已推送，`git log --oneline -3` 核对；未推送就按流程验证后 `git tag v0.9.0` + `git push novitamin main && git push novitamin v0.9.0`）。
>
> 工程约定：零构建全局脚本，新文件必须登记 `js/manifest.js`；`core/` 不碰 DOM；逻辑随机走 `game.rng`，视觉随机走视觉流；技能数值唯一源 `js/data/characters-data.js`，字段与默认值在 `js/content/skill-schema.js`；改任何机制前先核对 `tests/run.js`（当前 118 项）、smoke 浏览器（`node tools/smoke-browser.js --url "..." --wait 900 --shot .preview/x.png --eval "..."`）、`node tools/sim.js` 与跨进程确定性；遇到"全局唯一"的技能/机制要先推演后果并询问用户再改；每阶段完成后自检、告诉用户怎么验证，用户验收后再推送并升版本、更新 CHANGELOG。
>
> 现在要做的下一阶段（详见 `docs/next-stage.md`）：主界面 UI 优化 → 角色图鉴 → 角色/技能编辑器。先做第 2 节 UI 优化，完成后按第 3、4 节顺序做图鉴和编辑器；开始前先做一次 git 状态检查，保证工作区干净，并先给出实施计划再动手。
