# 架构说明（v2）

## 总原则

1. **零构建**：浏览器 `<script>` 直接加载，`file://` 双击可用；Node 测试用 `vm` 沙箱加载同一套文件。
2. **显式依赖**：每个模块 `TBP.define(id, deps, factory)` 自注册，加载顺序无关；入口用 `TBP.require(id)` 取用。
3. **单向分层**：上层可依赖下层，下层不得反向引用上层；`core` 不认识 `render` / `audio` / DOM。

```
app / platform     页面入口、输入、引导加载
      ↓
render / audio     表现层：只读游戏状态，不写对局数据、不消耗逻辑随机流
      ↓
content            角色 / 技能模板 / 异变 / 校验（数据与规则定义）
      ↓
core               配置、数学、随机、事件、对阵描述、对局引擎
```

## 模块规则

- 文件路径与模块 id 对应：`js/core/rng.js` → `core/rng`。
- 每个文件只调用一次 `TBP.define`，`return` 出的对象就是模块导出。
- 禁止模块内部直接读别的模块私有字段；跨模块协作走导出接口或事件总线。
- 新增模块必须登记到 `js/manifest.js`（测试与页面加载器共用这份清单）。
- 测试文件 `tests/*.test.js`：`module.exports = function (t, env) { t('名字', () => {...}) }`。

## 确定性（视频与种子复现的地基）

- 对局逻辑只允许使用 `core/rng` 创建的**逻辑随机流** `rng.next/range/int/pick`。
- 纯视觉抖动（屏幕震动、粒子偏移、飘字抖动）一律使用 `rng.visual`（基于 `Math.random`），
  绝不能消耗逻辑流 —— 否则帧率、特效存活时间会改变对局走向。
- 引擎按固定步长 `1000/60 ms` 推进，不读系统时钟；渲染与实时循环只负责"喂步长"。
- 视频导出 = 固定步进 + 逐帧取样；实时游戏 = 同一 `step(STEP)`，只是由 rAF 驱动。

## MatchDescriptor（对阵描述）

与引擎无关的一局描述，所有页面 / 录制 / 视频共用：

```
{ teams: [['reimu','sakuya'], ['marisa','remilia']], muts: ['hp_double'], seed: 123456, mode: 'fight' }
```

- 链接格式：`?t=reimu,sakuya|marisa,remilia&mut=hp_double&seed=123456&mode=fight`
- 兼容旧格式 `?p1=a,b&p2=c,d`；`t=` 优先。
- 引擎不设"2v2 总闸"，队伍数与每队人数由描述直接决定；是否只跑 1v1 属于页面 / 选人策略层。

## 技能系统（P3 起）

```
core/skill-registry     id → 模板（纯登记，避免循环依赖）
core/skill-primitives   招式原语：spawnProjectile / beam / areaDamage / dash / update
core/skills             运行时：按 id 把角色数据套进模板（数据覆盖默认值）；冷却 / 前摇 / AI 施放
content/skills/<角色>.js 各角色技能模板（reimu / marisa / sakuya / remilia / youmu / koishi / yuyuko / eirin / yuka / flandre / aya / mokou 已迁入 21 个技能）
```

- 模板只管逻辑（want / onCast / tick / start）与默认值，数值（cd / dmg / cast / range / hits / color）以 `js/data/characters-data.js` 为准；调数值不用改技能代码。
- 没有模板的技能（尚未迁入）静默跳过，不报错；`enabled:false` 的技能不装配。
- 施放规则：冷却走 `Skills.update`（每帧递减）；`want` 不过不消耗冷却；前摇期间被定身会冻结；每帧每单位最多起手一个技能；`mode=move` 不施放技能。
- 技能内随机一律走 `ctx.game.rng`（逻辑随机流）；视觉（光束、飘字、环、粒子）全在 `render/fx` 订阅事件（`cast / beam / zone / dash`）后用视觉随机流画。
- 投射物 / 冲刺是纯逻辑实体（不挂 Matter 刚体），每帧按 `ms` 比例移动并做圆碰撞 / 线段判定；命中统一走 `game.applyDamage`（技能归类进 `dmgStats.map`，`casts` 记释放次数）。
- **时间停止（全局非唯一）**：每次施放都是独立实例（`game.tstops = [{ side, t0, until }]`），没有全局互斥门闩，同队多人 / 多方都可以各自放。定身规则：`Game.syncTimeStops()` 每帧同步——定身所有非施放方队伍（同队队友不受影响）；同一单位被多个实例覆盖时取最晚结束时间（续到最长，不累加）；任意实例生效期间全场所有弹幕冻结（`skill-primitives.updateProjectiles` 的 `freezeAll`，位置与寿命都暂停）。时停自带刀阵用投射物的 `holdUntil` 悬挂，到期那一帧上膛齐射。
- **红雾（每人独立）**：`game.mists = [{ owner, team, ... }]`，每个施放者只挡自己的上一片（同一人不能叠两片），同队/不同队多人可各放各的、多片共存叠加结算；任意时停生效期间整体冻结。
- **地底蔷薇（全局非唯一）**：`game.roses = [{ owner, team, x, y, r, born, grow, until, goneAt, ... }]`，每次施放独立实例、可多朵并存。边界修正放在物理步进之后（`Prims.postUpdate`）：逐朵独立约束非拥有者阵营单位（按施放顺序推回，保持各自在圈内/圈外一侧），拥有者及其队友不受影响、弹幕穿透；撞墙伤害冷却全场共享（单位 `u.roseCd`）。渲染每帧按 `roseRadiusAt` 画生长/淡出圈。
- **向日葵（花鸟风月）**：`game.flowers = [{ owner, team, x, y, r, hp, t, bloomMs, lifeMs, fadeMs, ... }]`，伪单位：进 `hittables()`（弹幕/光束/范围顺手可打，`Game.kill` 分岔到 `Prims.breakFlower`），不进 `units`（不会被索敌、不参与胜负）；无物理体（`body` 是假壳，击退对它跳过）。起手先长一朵，`u.flowerTrail` 在 `trailMs` 内每走 `trailGap` 长一朵（受 `trailMax` 上限约束）；开花后每 `every` 给圈内敌方掉血、施放者回血，并给敌方挂 `u.flowerSlow` 减速标记（单一标记每帧刷新，`Game.speedOf` 读取）。
- **壶中银河**：`game.galaxies = [{ owner, team, x, y, rx, ry, life, dmg, every, pull, swirl, grav, leash, yankMs, t, dmgT }]`，在 `Prims.postUpdate`（物理之后）做位置级拉扯：圈内敌方被弱吸 + 拖出 `leash` 后猛拽 `yankMs`，冲刺/被击退放行；圈内非己方弹幕被吸向核心并吞掉（带阻尼螺旋吸入）；每 `every` 对圈内所有敌人结算伤害；任意时停生效期间整体冻结。
- **火柱与跃起砸地（凯风快晴）**：`game.erupts = [{ x, y, halfW, halfH, dmg, delay, dur, t, fired }]`（矩形判定，延迟到点喷发一次），`Prims.jumpSlam/landSlam` 让单位进入 `u.air`：摘掉碰撞掩码、速度清零、AI 不接管（`AI.updateUnit` 提前返回）、`applyDamage` 对 `u.air` 返回 0（空中无敌），到时落到落点并砸出范围伤害 + 火柱。
- **限时强化（无双风神）**：`u.haste = { until, spdMul, atkCdMul, touchDmg, touchCd, touchRec }`，`Game.speedOf` 乘 `spdMul`，`AI.tryAttack` 把 `atkCdMul` 乘在本次普攻冷却上，`Prims.updateHastes` 每帧处理残影通知与贴身追加伤害（按目标各自记冷却）；到时自动清空。

## 页面壳（多页面 + 共享草稿）

只有一个默认入口 `index.html`（主界面）；模式不是按钮，而是 `content/modes` 里的一份配置模板。
页面之间不共享 JS 内存，靠 `app/session` 的草稿（localStorage `tbp.v2.draft`）+ URL 参数传状态。

```
index.html   主界面    模式卡片（可用 → setup.html?mode=<id>；未开放置灰占位）+ 次入口（占位）
   │         兜底：带 ?t= / ?p1= / ?seed= / ?mode= / ?mut= 打开时 → replace 到 play.html（旧直链 / 脚本链接）
   ▼
setup.html   阵容设置  所有模式共用：赛制 → 队伍与角色 → 异变 → 种子 → 启动链接；由 mode 模板控制显示与锁定
   │         链接可带入配置：setup.html?mode=custom&t=...&mut=...&seed=...
   ▼
play.html    对局      只认 URL 里的 MatchDescriptor（没带队伍时回退到草稿）；固定步进 rAF，结算叠加层三按钮
                       直接进对局：play.html?t=reimu|marisa&seed=1&mut=hp_double（录制 / 脚本入口）
```

- 模式模板字段：`teamOptions / sizeOptions / defaultTeams / defaultSize / fill('default'|'random') / muts{min,max,def} / rerollCell / rerollAll / available`。
- 加新玩法通常只需在 `content/modes` 加一条；要新界面才在 `app/` 加一个屏幕并在主界面放卡片。
- 异变数据已接入（`content/mutations` + `js/data/mutations-data.js`）用于选人页抽卡与互斥提示；**引擎消费异变在 P3 接入**。
- 画面上的"开始对战"按钮只是跳 `play.html?<草稿生成的 query>`，分享链接 / 固定种子 / 后续视频导出都复用同一份描述。

## 目录职责

| 目录 | 负责 | 禁止 |
|---|---|---|
| `js/core/` | 配置默认值、数学、随机、事件总线、对阵描述、对局运行时 | 碰 DOM / Canvas / Audio |
| `js/content/` | 角色数据校验、技能 schema（默认值+编辑器字段+校验单源）、技能模板注册 | 依赖渲染具体绘制 |
| `js/render/` | 画布绘制、固定输出分辨率、实体绘制注册表 | 修改对局状态、消耗逻辑随机 |
| `js/audio/` | 音效/BGM 播放、离线混音事件时间轴 | 影响对局 |
| `js/platform/` | 脚本加载、页面引导、存储、输入 | 承载玩法规则 |
| `js/app/` | 各页面入口与外壳（`session` 草稿、`home` 主界面、`setup` 阵容设置、`play` 对局），以后的图鉴 / 编辑器 / 导出也放这里 | 复制核心逻辑 |

## 重写路线（与旧版并存，逐阶段验收）

- **P0 地基**（完成 · v0.1.0）：仓库、忽略规则、内核、manifest、测试骨架、架构文档。
- **P1 数据单源**（完成 · v0.1.0）：技能 schema（默认值 + 编辑器字段 + 校验合一，38 个技能）、角色加载校验、MatchDescriptor。
- **P2 核心切片**（无渲染完成 · v0.2.0）：`content/roster`、`core/game`（单位/物理/伤害/普攻/判胜/事件/统计）、`core/ai`（漫游+缠斗）、`core/sim` + `tools/sim.js`；固定种子可逐帧复现。
- **P2b 最小渲染**（已实现 · 待验收）：`render/fx`（事件驱动特效，只用视觉随机流）、`render/renderer`（固定 1080×1440 输出、立绘/血条/HUD/结算）、`app/play`（固定步进 rAF 循环、R/点击重开、结算叠加层）、`play.html`、`tools/smoke-browser.js`（无依赖 CDP 冒烟，支持 `--pre` 注入）。
- **P2c 多页面壳**（已实现 · 待验收）：`index.html` 主界面（模式卡片）、`setup.html` 阵容设置（`content/modes` 模板驱动）、`content/mutations` + 异变数据、`app/session`（草稿持久化与链接互转）；旧直链 `index.html?t=...` 自动转到 `play.html`。
- **P3 内容迁入**（进行中 · P3a 已实现待验收）：
  - P3a 技能运行时与原语：`core/skill-registry`、`core/skill-primitives`（投射物 / 光束 / 范围 / 突进）、`core/skills`（装配 / 冷却 / 前摇 / AI 施放）、首批 5 个技能（灵梦 阴阳玉·梦想封印、魔理沙 魔炮、咲夜 投掷飞刀·时间停止）、渲染增加弹幕与技能冷却点、fx 增加光束 / 起手 / 领域特效。
  - P3b 技能迁移（进行中）：已迁入 21 个技能（蕾米莉亚 冈格尼尔·红雾、妖梦 瞬步斩·十字斩、恋 地底蔷薇、魔理沙 流星雨、幽幽子 死枪·无寿国、永琳 弓与箭·壶中银河、幽香 双重魔炮·花鸟风月、芙兰 莱瓦汀、文 红叶扇风·无双风神、妹红 凯风快晴）；红雾「每人独立」、地底蔷薇「每次施放独立实例」均为非唯一改造。原语新增吸血弹 / 穿透突进 / 游荡弹与限次命中回气 / 光束自定义开火点 / 扇形横扫（`arcDamage`）/ 红雾实例 / 蔷薇边界（`postUpdate`）/ 延时区域轰炸（`spawnAoe`）/ 锁定刀光（`spawnSlash`）/ 向日葵 / 壶中银河 / 火柱 / 跃起砸地 / 限时强化，渲染新增蔷薇圈、红雾色罩、箭矢、蝶弹、幽灵、弧形风刃、向日葵、银河漩涡、火墙与空中偏移，fx 新增刀光残影、落点冲击环、分身出场、扇形横扫、起跳落地、花的生长与打落、残影特效。
  - 之后：其余 25 个技能模板逐个迁入（再遇到全局唯一按「改非唯一，先与用户确认口径」处理）、异变三层钩子（`content/mutations` 数据已就绪，引擎消费待接）、N 队通用化收尾。
- **P4 表现层**：渲染按层/实体拆分注册，音频、伤害统计、HUD、图鉴 / 编辑器 / 视频导出页（作为主界面次入口接入壳）。
- **P5 视频管线**：视频导出模式（固定步进逐帧、离线音轨、批量、meta.json、版本化）。
- **P6 性能与清理**：渲染热点优化、旧版对照验收、文档收尾。
