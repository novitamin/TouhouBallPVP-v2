# Changelog

## 未发布（P3b 技能迁移第二批，待验收）

- 技能迁移：魔理沙「流星雨」（延时范围落点 + 减速）、妖梦「十字斩」（锁定目标红白两刀）、幽幽子「死枪」（散射光束 + 追踪蝶弹）、永琳「弓与箭」（三支散射箭），累计已迁入 13 / 38 个技能
- 原语：`spawnAoe`（延时区域轰炸，到点在半径内结算伤害 + 附加状态，时停冻结）、`spawnSlash`（锁定目标的两段式刀光，中心跟随目标）
- 渲染：新增箭矢 / 蝶弹造型；fx 新增刀光残影与落点冲击环
- 测试：93 项全部通过（新增 4 项技能测试）

## v0.5.0 — 2027-01-01

- 技能迁移：冈格尼尔（直飞吸血弹）、瞬步斩（穿透突进）、红雾、地底蔷薇（共 9 个技能）
- 红雾改为「每人独立」：同一施放者只能保有一片自己的红雾，同队/不同队多人可各放各的，多片共存叠加结算
- 地底蔷薇改为「全局非唯一」：去掉 `Game.rose` 单例门闩，每次施放独立实例可并存；逐朵独立约束（按施放顺序推回）、对拥有者阵营不生效、弹幕穿透；撞墙伤害冷却全场共享（单位 `roseCd`）
- 原语补充：投射物吸血（`healFrac`）、突进穿透（`through`）、红雾实例（`spawnMist`）、蔷薇实例与边界修正（`spawnRose` / `roseRadiusAt` / `postUpdate`）
- 渲染：绘制多朵蔷薇（生长/淡出）与红雾色罩；`game.js` 物理步进后增加 `Prims.postUpdate`
- 测试：89 项全部通过（新增 `tests/skills.test.js` 4 项）

## v0.4.0 — 2027-01-01

- 技能运行时：`core/skill-registry`（模板登记）、`core/skill-primitives`（投射物 / 光束 / 范围伤害 / 突进）、`core/skills`（按角色数据套模板、冷却与前摇、AI 施放、施放统计）
- 首批 5 个技能：灵梦「阴阳玉」「梦想封印」、魔理沙「魔炮」、咲夜「投掷飞刀」「时间停止」（其余技能静默跳过）
- 时间停止改为**全局非唯一**：去掉全局 `tstopUntil` 互斥，每次施放独立实例可并存；定身所有非己方队伍（同队队友不受影响）、重叠取最晚结束；任意时停生效期间全场所有弹幕冻结（位置与寿命暂停），刀阵用 `holdUntil` 悬挂到期齐射
- 引擎：`core/game` 接入技能装配 / 每帧技能推进 / 投射物推进；`move` 模式不施放技能
- 表现：`render/renderer` 绘制弹幕（太极玉 / 飞刀 / 光球）与血条下技能冷却点；`render/fx` 增加起手飘字环、光束、领域环、突进环
- 测试：84 项全部通过（新增 `tests/skills.test.js` 7 项）

## v0.3.0 — 2027-01-01

- P2b 最小渲染：`render/fx`、`render/renderer`（1080×1440 固定输出）、`app/play` 固定步进主循环、`tools/smoke-browser.js`
- P2c 多页面壳：
  - `index.html` 主界面（模式卡片 + 次入口占位）、`setup.html` 阵容设置、`play.html` 对局
  - `content/modes` 模式模板（快速对战 / 自定义对战 / 随机大乱斗 / 视频导出占位）
  - `content/mutations` + `js/data/mutations-data.js` 异变接入（抽卡互斥、同组提示）
  - `app/session` 草稿会话（localStorage + URL 互转），`app/home`、`app/setup`
  - 旧直链 `index.html?t=...&seed=` 自动转到 `play.html`
  - `tools/smoke-browser.js` 支持 `--pre` 注入，默认地址改为 `play.html?seed=1`
  - 界面主题：主界面 / 阵容设置改用「晴空浅蓝」浅色主题（白卡片 + 天蓝主色 + 模式卡片分色）；对局页保留深色底衬托画布
  - 测试：75 项全部通过

## v0.2.0 — 2026-01-01

P2 完成（验收通过）：确定性对局引擎（无渲染）。

- 新增 `content/roster`：对阵描述 → 可开局角色定义（技能合并 schema 默认值、深拷贝隔离、未知角色报错）
- 新增 `core/game`：任意队伍数、Matter 物理、伤害管线、普攻、击杀判胜、到点按队求和、伤害统计、事件总线
- 新增 `core/ai`：漫游 / 缠斗走位与普攻（技能专属逻辑留待 P3）
- 新增 `core/sim` + `tools/sim.js`：无渲染模拟与命令行跑局（固定种子可复现）
- 新增 `tools/sandbox.js`：测试与命令行共用的 Node 沙箱
- 测试：58 项全部通过

## v0.1.0 — 2026-01-01

P0–P1 完成（验收通过）：地基与数据单源。

- 模块内核 `TBP.define` / `TBP.require`、模块清单 `js/manifest.js`、浏览器加载器
- 底层模块：`core/config`、`core/math`、`core/rng`（逻辑流 / 视觉流分离）、`core/events`、`core/match-descriptor`
- 技能 schema 单源 `content/skill-schema`：38 个技能的默认值、专属字段、通用行文案合一
- 角色数据校验 `content/characters`；测试 47 项
- 素材口径：立绘入库（署名 忍忍_ninnin）；`assets/audio`、`recordings` 不入库
