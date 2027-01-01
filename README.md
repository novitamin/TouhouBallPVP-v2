# TouhouBallPVP v2

东方弹球 PVP 的零构建模块化重写版。Canvas 2D + Matter.js，支持多队对战、角色技能、异变随机大乱斗、种子复现与视频导出。

> 旧版（`D:/Project/TouhouBallPVP`）继续保留可玩，本仓库从零重建底层结构，功能逐步迁入。

## 当前状态

Phase 0–3 已完成（v0.9.0）；P3 技能迁移 38 / 38 全部完成；P4 音频层已实现（待验收）。主界面 UI 打磨、角色图鉴、角色 / 技能编辑器已在本阶段实现（待验收）。规划文档见 [docs/next-stage.md](docs/next-stage.md)。

### 页面与流程

```
index.html   主界面（模式卡片：快速对战 / 自定义对战 / 随机大乱斗 / 视频导出[占位]；次入口：图鉴 / 编辑器）
   ↓
setup.html   阵容设置（赛制 → 队伍与角色 → 异变 → 种子 → 开始对战；顶栏可跳图鉴 / 编辑器）
   ↓
play.html    对局（固定步进主循环 + 右上角时间/存活 HUD + 音效/BGM + 结算叠加层：再来一局 / 调整阵容 / 回主界面；M 静音）

codex.html   角色图鉴（只读：角色卡列表 + 详情属性 / AI / 技能卡，搜索与 ?char= 深链，页签可切异变总表）
editor.html  角色 / 技能编辑器（草稿 + 校验 + 写回 js/data/characters-data.js）
```

- 双击 `index.html` 即主界面；没有 `?seed=` 时每局随机换种子，固定种子则每次重开同一局
- 直接进对局（录制 / 脚本）：`play.html?t=reimu|marisa&seed=1&mut=hp_double`
- 旧直链兼容：`index.html?t=reimu|marisa&seed=1` 会自动转到 `play.html`
- 选人链接可带入：`setup.html?mode=custom&t=reimu,sakuya|marisa,remilia&mut=hp_double&seed=7`
- 选人草稿存在 localStorage（`tbp.v2.draft`），刷新 / 回到 setup 不丢；模式模板定义在 `js/content/modes.js`
- 命令行无渲染跑局：`node tools/sim.js`
- 浏览器自动冒烟：`node tools/smoke-browser.js`（`--url` / `--wait` / `--shot` / `--eval` / `--pre`）
- 测试：`node tests/run.js`（168 项）

> 尚未实现：异变对局效果、视频导出（离线音轨时间轴接口已就绪）。详见 [docs/architecture.md](docs/architecture.md)。

已完成模块：

- 地基（P0/P1）：模块内核、manifest、配置 / 数学 / 随机（逻辑流与视觉流分离）/ 事件 / 对阵描述、技能 schema 单源（38 技能）、角色校验
- 引擎（P2）：`content/roster`、`core/game`（任意队伍数、物理、伤害、普攻、判胜、统计、事件）、`core/ai`、`core/sim`
- 表现与入口（P2b）：`render/fx`（飘字 / 冲击环 / 碎粒 / 屏震 / 结算 / 光束）、`render/renderer`（固定 1080×1440、立绘 / 血条 / 技能冷却点 / 弹幕 / HUD / 结算遮罩）、`app/play`
- 外壳（P2c）：`app/home`、`app/setup`、`app/session`（草稿与链接互转）、`content/modes`（模式模板）、`content/mutations` + `js/data/mutations-data.js`（异变数据与抽卡约束）
- 音频（P4 首批）：`audio/table`（素材 / 音量 / 截断 / 阈值 / boom 技能表）、`audio/plan`（事件→音效计划表 + 多队满血占比雨爱状态机）、`audio/synth`（合成音回退）、`audio/player`（WebAudio buffer / `<audio>` 元素双路径、三 BGM 通道交叉淡变、静音 / 音量 / unlock / reset / capture）、`audio/timeline`（离线音轨时间轴）、`audio`（门面，接入 `app/play`）
- 技能（P3）：`core/skill-registry`、`core/skill-primitives`（投射物 / 游荡弹 / 减速转游荡 / 光束 / 扇形横扫 / 范围 / 突进 / 红雾 / 蔷薇边界 / 延时区域轰炸 / 锁定刀光 / 向日葵 / 壶中银河 / 火柱 / 跃起砸地 / 限时强化）、`core/skill-entities`（人偶 / 残影 / 结界波 / 竖墙 / 神签 / 列车 / 隙间 / 爱心回收 / 火焰护体）、`core/skills`（装配 / 冷却 / 前摇 / AI 施放 / 疯狂叠层 / 复写）、`content/skills/{reimu,marisa,sakuya,remilia,youmu,koishi,yuyuko,eirin,yuka,flandre,aya,mokou,alice,eiki,kaguya,reisen,sanae,satori,yukari}`：38 个技能全部迁入（灵梦 阴阳玉·梦想封印；魔理沙 魔炮·流星雨；咲夜 投掷飞刀·时间停止；蕾米 冈格尼尔·红雾；妖梦 瞬步斩·十字斩；恋 地底蔷薇·本我解放；幽幽子 死枪·无寿国；永琳 弓与箭·壶中银河；幽香 双重魔炮·花鸟风月；芙兰 莱瓦汀·四重存在；文 红叶扇风·无双风神；妹红 凯风快晴·不死鸟；爱丽丝 人偶操纵·歌利亚人偶；四季映姬 十王审判·净颇梨之镜；辉夜 神宝难题·永夜归返；铃仙 狂视调律·幻胧月睨；早苗 摩西开海·暴乱神签；觉 催眠术·恐怖回忆；紫 境界波·废弃列车）

## 目录

```
js/
  kernel.js       模块内核（define / require）
  manifest.js     模块清单（唯一加载顺序来源，测试与浏览器共用）
  platform/       平台层：脚本加载器、入口引导
  core/           引擎核心：config / math / rng / events / match-descriptor / game / ai / sim / 技能运行时（skill-registry / skill-primitives / skill-entities / skills）
  content/        内容层：角色、技能 schema、阵容、异变、模式、codex（图鉴数据）、editor-model（编辑器内核）、skills/（各角色技能模板）
  data/           纯数据：characters-data.js / mutations-data.js
  render/         渲染层：fx（事件驱动的特效）/ renderer（Canvas 2D）
  audio/          音频层：table（静态表）/ plan（事件→音效 + 雨爱状态机）/ synth（合成音回退）/ player（WebAudio + 元素双路径）/ timeline（离线音轨）/ index（门面）
  app/            页面与外壳：session（草稿）/ home（主界面）/ setup（阵容设置）/ play（对局）/ codex（图鉴）/ editor（编辑器）
assets/
  chara/          角色立绘（已入库）
  audio/          音频素材（不入库，本地自备）
tests/            Node 测试（零依赖，vm 沙箱加载 manifest）
docs/             架构与路线文档
tools/            命令行工具：sim（无渲染跑局）/ smoke-browser（浏览器冒烟）/ sandbox（Node 沙箱）
index.html        主界面入口
setup.html        阵容设置入口
play.html         对局入口
codex.html        角色图鉴入口
editor.html       角色 / 技能编辑器入口
css/              页面样式
```

## 素材与版权说明

- 立绘素材由 **忍忍_ninnin** 提供，使用时请标注原作者。
- 音频素材与录制成品不入库，本地放置即可运行（文件名清单见 `assets/audio/README.md`）。
- 本项目为东方 Project 非盈利二次创作，与官方无关。
