# Changelog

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
