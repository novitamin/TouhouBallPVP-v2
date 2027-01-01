# TouhouBallPVP v2

东方弹球 PVP 的零构建模块化重写版。Canvas 2D + Matter.js，支持多队对战、角色技能、异变随机大乱斗、种子复现与视频导出。

> 旧版（`D:/Project/TouhouBallPVP`）继续保留可玩，本仓库从零重建底层结构，功能逐步迁入。

## 当前状态

Phase 0–2 已完成（v0.2.0 已推送）；当前待验收：**P2b 最小渲染与浏览器入口**。

**现在可以打开浏览器看对局了（无技能版）**：
- 双击 `index.html`（或起本地静态服务）打开游戏页
- 默认 1v1（reimu vs marisa）；链接参数：`?t=reimu,sakuya|marisa,remilia`（多队多人）、`?seed=1`（固定种子，重开复现同一局）、`?mode=move|skill|fight`
- 操作：`R` 重开；结算画面点击也可重开
- 命令行无渲染跑局：`node tools/sim.js`
- 浏览器自动冒烟：`node tools/smoke-browser.js`（可加 `--url` / `--wait` / `--shot` / `--eval`）
- 测试：`node tests/run.js`（58 项）

已完成模块：

- 地基（P0/P1）：模块内核、manifest、配置 / 数学 / 随机（逻辑流与视觉流分离）/ 事件 / 对阵描述、技能 schema 单源（38 技能）、角色校验
- 引擎（P2）：`content/roster`、`core/game`（任意队伍数、物理、伤害、普攻、判胜、统计、事件）、`core/ai`、`core/sim`
- 表现与入口（P2b）：`render/fx`（飘字 / 冲击环 / 碎粒 / 屏震 / 结算）、`render/renderer`（固定 1080×1440、立绘 / 血条 / HUD / 结算遮罩）、`app/game`（固定步进主循环）

> 尚未实现：技能释放（P3）、异变、音频、编辑器 / 抽取 / 图鉴页、视频导出。详见 [docs/architecture.md](docs/architecture.md)。

## 目录

```
js/
  kernel.js       模块内核（define / require）
  manifest.js     模块清单（唯一加载顺序来源，测试与浏览器共用）
  platform/       平台层：脚本加载器、入口引导
  core/           引擎核心：config / math / rng / events / match-descriptor
  content/        内容层：角色、技能 schema、异变、技能注册表（逐步迁入）
  data/           纯数据：characters-data.js 等
  render/         渲染层：fx（事件驱动的特效）/ renderer（Canvas 2D）
  audio/          音频层（待建）
  app/            页面入口逻辑：game（游戏页主循环）
assets/
  chara/          角色立绘（已入库）
  audio/          音频素材（不入库，本地自备）
tests/            Node 测试（零依赖，vm 沙箱加载 manifest）
docs/             架构与路线文档
tools/            命令行工具：sim（无渲染跑局）/ smoke-browser（浏览器冒烟）/ sandbox（Node 沙箱）
index.html        游戏页入口（P2b）
css/              页面样式
```

## 素材与版权说明

- 立绘素材由 **忍忍_ninnin** 提供，使用时请标注原作者。
- 音频素材与录制成品不入库，本地放置即可运行（文件名清单见 `assets/audio/README.md`）。
- 本项目为东方 Project 非盈利二次创作，与官方无关。
