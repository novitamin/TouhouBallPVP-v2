# v2 对局表现对齐原版 · 对照清单

参照标准：`D:/Project/TouhouBallPVP/js/render.js`（4665 行）。
本阶段只改表现层（`js/render/renderer.js`、`js/render/fx.js`、`js/app/play.js`、`play.html`、`css/style.css`），
**没有改任何对局规则、数值、技能逻辑或随机消费**，也没有向 Game 状态补写字段。

## 做法

- `renderer.js`：原版 `render.js` 的全部绘制方法（`_arena / _rose / _flowers / _galaxies / _echoes / _ball / _hp / _mad / _orb / _projectiles / _orbProj / _bullet / _windArcProj / _arrow / _knife / _spear / _tstop / _taiji / _butterfly / _heart / _ghost / _fans / _beams / _deathBeam / _airMarks / _aoes / _erupts / _flames / _waves / _gapShape / _gapBow / _surges / _dolls / _slips / _gaps / _trains / _rr / _meteors / _mist / _rings / _parts / _ghosts / _slashes / _arcs / _popups / _hud / _mutLine / _omi / _over`）原样迁入；
  外层只包固定 1080×1440 输出（不乘 DPR）与**只读适配器**：v2 Game 状态 → 原版绘制读取的字段形状。
- `fx.js`：按原版 `TBP.Fx` 的数据形状重建（popups / rings / parts / beams / ghosts / arcs / fans / slashes / omi 视图），
  订阅 v2 事件；随机只走 `RNG.visual`，不碰 `game.rng`。

## 批次 0 · 对齐清单（开工对照）

| 类别 | 原版位置 | v2 旧状态 | 对齐结果 |
|---|---|---|---|
| 场地 | `_arena`：边框 11px #101010、内框 2px 白 16%、底部水印 `@去码头整杯冰咖啡`、底色 #3193da | 仅双层边框，无水印 | ✅ 原样 |
| 角色 | `_ball`：呼吸浮动、贴边夹取、落影、受击剪影闪白、翻面、脚底光圈、冲刺拖影、蓄力环、审判环、金刚石 shield、催眠 Z/波纹、火焰护体、隐身虚线、镜像素报/扫描线/八角框 | 简化立绘 + 色球 | ✅ 原样 |
| 血条 | `_hp` / `_orb`：46px 粗体血量数字、148/108 宽血条三段色、永夜归返白标尺、普攻冷却条、冷却能量球（从左充能+呼吸光）、P 标、多队错位 | 18px 名字 + 简单血条 + 冷却点 | ✅ 原样（P 标扩展到任意队号） |
| 疯狂条 | `_mad`：右侧竖条、分层线、叠层闪白、满层呼吸、层数数字 | 无 | ✅ 原样 |
| 弹幕 | `_projectiles` 分派 + `_taiji / _knife / _arrow / _spear / _butterfly / _heart / _ghost / _windArcProj / _orbProj / _bullet / _airMarks` | 占位几何图形 | ✅ 原样（含尾迹、蝶翼扇动、幽灵三段尾、风波弯月、宝珠柔光、子弹弹身） |
| 光束 | `_beams` 彩虹魔炮 / `_deathBeam` 紫白死枪 | 粗线渐隐 | ✅ 原样 |
| 场地技能 | `_rose` 三排咬合花墙 / `_flowers + _sunflower` / `_galaxies` 椭圆漩涡+星屑 / `_mist` 雾团+红雾条 / `_fans` 死枪折扇 / `_waves` 五层水波+浪脊+泡沫+镜像弧 / `_surges` 光柱+海浪 / `_gaps` 梭形隙间+红蝴蝶结 / `_trains` 五节电车+灯锥+开门隙间 | 简化圆/矩形 | ✅ 原样（蔷薇支持多朵独立） |
| 技能实体 | `_dolls` 上海/蓬莱/歌利亚立绘+血条+牵引线 / `_slips` 御神签抛空+烟花+档位字 / `_aoes` 预警圈 / `_meteors` 星形陨石+拖尾 / `_erupts` 三层火舌火墙 / `_slashes` 十字刀光 / `_arcs` 莱瓦汀扇面+火舌+剑尖 / `_tstop` 灰幕+施法者彩色重绘+时间条 | 占位图形 | ✅ 原样 |
| 飘字 / 粒子 | `_popups`（默认 80px / 普攻 58 / 暴击 92，描边 11/9/14，上浮 `130 * k^0.62`，弹入缩放，暴击角标）/ `_rings` / `_parts` / `_ghosts` | 34px 小字 44px 上浮 | ✅ 原样 |
| 文字排版 | 常量 `FONT = "PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif`、`FONT_ART = "STKaiti","KaiTi","Songti SC","SimSun",serif`; `_hud` 红色标题白描边；`_mutLine` 异变胶囊条 | 白色 44px 标题 + 小字种子行 | ✅ 原样（3 队以上标题横向写全队名） |
| 结算 | `_over`：遮罩 0.16；主标题「胜负已分 / 时间到」bold 196px FONT_ART，描边 20px #7c1a10，渐变 #ffe98a→#f5b32a→#d62b1c，easeOutBack 520ms 0.4→1，(W/2,H/2-40)；副行「平手 / 队名+血量领先 / 队名+胜」bold 58px FONT 自动缩，300ms 后淡入，(W/2,H/2+150) | 76px 白字「获胜」+ 遮罩 0.42 | ✅ 原样（保留底部三按钮，不遮主/副标题） |
| 专属面板 | `_omi` 四行（档位名 66px 按列宽缩 / 概率 20px / 效果 26px / 三签同卦 28px，200ms smoothstep 填入）；`_tstop`；`_popups`；`hudInfo()` 模式提示 + 快捷键 `R 重开 · M 静音` | 无 omi / 无 hint | ✅ 原样（hint 挂左侧黑边，窄屏自动收起） |

## 验证（本阶段实测）

- `node tests/run.js` → **168 通过，0 失败**
- `node tools/sim.js --json` 与改动前基线 **逐字节一致**（表现层未触碰逻辑 / 随机）
- 无头 Chrome 冒烟：19 名角色两两对局（10 组）+ 3 队对局 + 2v2 + `mut=cd_half`，**控制台 0 错误**
- 逐技能手动施放截图核对：`sc-*.png`（阴阳玉、飞刀/时停、死枪光束+折扇+蝶、摩西开海、凯风快晴火墙、莱瓦汀扇面、壶中银河、废弃列车、人偶、铃仙子弹、红雾、十字斩、弓与箭、蔷薇、冈格尼尔、向日葵、爱心、幽灵、心理疯狂条、神签读数、结算）

## 浏览器逐项核对

1. `node tests/run.js`、`node tools/sim.js --json`
2. 静态服务（如 `npx serve .` 或 `python -m http.server`）后打开：
   - 常规：`play.html?t=reimu|marisa&seed=1` — 对照标题红字白描边、水系反例、立绘呼吸/落影/受击剪白、血条数字/冷却球、水印
   - 时停：`play.html?t=sakuya|reimu&seed=4` — 灰幕 + 施法者保持彩色 + 「时间停止」计时条
   - 死枪/无寿国：`play.html?t=yuyuko|eirin&seed=7` — 背后折扇、紫白光束、蝴蝶、幽灵
   - 摩西/神签：`play.html?t=sanae|sakuya&seed=3` — 竖光柱/海浪、擂台下方四行档位读数
   - 红雾/蔷薇：`play.html?t=koishi|remilia&seed=20` — 花墙、红雾罩 + 顶部红雾条
   - 火墙/扇面：`play.html?t=mokou|flandre&seed=9` — 火舌墙、莱瓦汀扇面
   - 银河/人偶/列车：`play.html?t=eirin|alice&seed=13`、`play.html?t=yukari|alice&seed=14`
   - 多队 / 异变：`play.html?t=reimu,sakuya|marisa,remilia&seed=2&mut=cd_half`、`play.html?t=reimu|marisa|sakuya&seed=1`
   - 结算：任意局打到结束（或控制台 `const g=TBP.app.game(); g.state='over'; g.winner=0; g.overT=1200;`）— 核对遮罩、书法大标题、副行、底部按钮不挡字
   - 技能测试提示：`play.html?mode=skill&t=reimu|marisa`，在宽窗口（画布两侧有黑边）看左侧提示；窄窗口自动隐藏

## 已知取舍

- v2 没有任何技能产生原版 `g.flames`（突进沿途火苗）；`_flames` 已随原版代码迁入，当前数据路径为空。
- 原版右侧 DOM 伤害统计面板（`damage-stats.js`）不属于 `render.js`，本阶段未迁。
- 原版只对部分技能调用 `Fx.popup` 写技能名；v2 统一在所有 `cast > 0` 技能起手时显示技能名飘字（数据与配色取自技能定义）。
- 原版 `Fx.ring / burst` 的每个调用点参数（如 52 个莱瓦汀余烬粒子）在 v2 只能从事件重建等效效果，个别粒子数量/尺寸为等效近似。
