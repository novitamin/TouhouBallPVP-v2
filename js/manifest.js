/* =========================================================
 * js/manifest.js — 模块清单（零构建下的唯一加载顺序来源）
 * ---------------------------------------------------------
 * · 浏览器：index.html 等页面只引 kernel.js + 本文件 + platform/loader.js，
 *           loader 按本清单依次注入脚本。
 * · Node 测试：_harness.js 在 vm 沙箱里按同一份清单加载。
 * 新增 js 模块时：在对应目录写文件（TBP.define），再到本数组登记路径。
 * 纯数据文件（js/data/*.js）不是模块，由页面 / 测试显式先加载。
 * ========================================================= */
window.TBP_MANIFEST = [
  'js/core/config.js',
  'js/core/math.js',
  'js/core/rng.js',
  'js/core/events.js',
  'js/core/match-descriptor.js',
  'js/content/skill-schema.js',
  'js/content/characters.js',
  'js/content/roster.js',
  'js/content/mutations.js',
  'js/core/mutations.js',
  'js/content/modes.js',
  'js/content/codex.js',
  'js/content/editor-model.js',
  'js/core/skill-registry.js',
  'js/core/skill-primitives.js',
  'js/core/skill-entities.js',
  'js/content/skills/reimu.js',
  'js/content/skills/marisa.js',
  'js/content/skills/sakuya.js',
  'js/content/skills/remilia.js',
  'js/content/skills/youmu.js',
  'js/content/skills/koishi.js',
  'js/content/skills/yuyuko.js',
  'js/content/skills/eirin.js',
  'js/content/skills/yuka.js',
  'js/content/skills/flandre.js',
  'js/content/skills/aya.js',
  'js/content/skills/mokou.js',
  'js/content/skills/alice.js',
  'js/content/skills/eiki.js',
  'js/content/skills/kaguya.js',
  'js/content/skills/reisen.js',
  'js/content/skills/sanae.js',
  'js/content/skills/satori.js',
  'js/content/skills/yukari.js',
  'js/core/skills.js',
  'js/core/ai.js',
  'js/core/game.js',
  'js/core/sim.js',
  'js/render/fx.js',
  'js/render/renderer.js',
  'js/audio/table.js',
  'js/audio/plan.js',
  'js/audio/synth.js',
  'js/audio/player.js',
  'js/audio/timeline.js',
  'js/audio/index.js',
  'js/app/session.js',
  'js/app/home.js',
  'js/app/setup.js',
  'js/app/play.js',
  'js/app/codex.js',
  'js/app/editor.js'
];
