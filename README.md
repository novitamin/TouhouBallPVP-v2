# TouhouBallPVP v2

东方弹球 PVP 的零构建模块化重写版。Canvas 2D + Matter.js，支持多队对战、角色技能、异变随机大乱斗、种子复现与视频导出。

> 旧版（`D:/Project/TouhouBallPVP`）继续保留可玩，本仓库从零重建底层结构，功能逐步迁入。

## 当前状态

Phase 0–1 地基阶段：

- 模块内核（`js/kernel.js`）：`TBP.define` / `TBP.require`，无构建、显式依赖
- 通用底层模块：配置、数学、随机（逻辑流与视觉流分离）、事件总线、对阵描述（MatchDescriptor）
- 技能 schema 单源（`js/content/skill-schema.js`）：38 个技能的默认值、专属字段（原 SKILL_EXTRA）、行文案（原 SKILL_LABEL）合并到一份数据，编辑器与校验共用
- 角色数据接入与校验（`js/content/characters.js`）：角色字段 + 技能字段/未知技能 id 统一校验
Phase 2 引擎切片（无渲染）：

- 角色 -> 开局定义：`content/roster`（未知角色报错、技能套 schema 默认值、镜像对局各自独立）
- 对局引擎 `core/game`：任意队伍数、Matter 物理、伤害管线、普攻、击杀判胜、到点按队求和、伤害统计、事件广播
- 走位/普攻 AI `core/ai`：漫游与缠斗状态机（无技能部分）
- 模拟器 `core/sim` + 命令行 `node tools/sim.js`（固定种子逐帧复现）
- 测试：`node tests/run.js`（58 项）

> 本阶段还没有渲染页面与技能；下一步接最小渲染与 `index.html` 入口。

游戏入口页面与对局引擎将在后续里程碑加入，见 [docs/architecture.md](docs/architecture.md)。

## 目录

```
js/
  kernel.js       模块内核（define / require）
  manifest.js     模块清单（唯一加载顺序来源，测试与浏览器共用）
  platform/       平台层：脚本加载器、入口引导
  core/           引擎核心：config / math / rng / events / match-descriptor
  content/        内容层：角色、技能 schema、异变、技能注册表（逐步迁入）
  data/           纯数据：characters-data.js 等
  render/         渲染层（待建）
  audio/          音频层（待建）
  app/            页面入口逻辑（待建）
assets/
  chara/          角色立绘（已入库）
  audio/          音频素材（不入库，本地自备）
tests/            Node 测试（零依赖，vm 沙箱加载 manifest）
docs/             架构与路线文档
tools/            录制 / 预览 / 批量工具（待重建）
```

## 素材与版权说明

- 立绘素材由 **忍忍_ninnin** 提供，使用时请标注原作者。
- 音频素材与录制成品不入库，本地放置即可运行（文件名清单见 `assets/audio/README.md`）。
- 本项目为东方 Project 非盈利二次创作，与官方无关。
