/* =========================================================
 * js/core/sim.js — 无渲染对局模拟（模块 core/sim）
 * ---------------------------------------------------------
 * 驱动 Game.step(1000/60) 直到分出胜负 / 到达时间上限。
 * 不加载渲染与音频；浏览器端平衡性模拟、命令行 tools/sim.js、
 * 以后的批量出片选种子都可以走这里。
 *   runOne(descriptor, { seed?, mode?, rules?, maxFrames? }) → result
 * ========================================================= */
TBP.define('core/sim', ['core/config', 'core/game', 'core/match-descriptor', 'core/rng'],
function (C, Game, MD, RNG) {
  'use strict';

  function runOne(descriptor, opt) {
    opt = opt || {};
    var d = MD.normalize(descriptor || {});

    var seed;
    if (opt.seed !== undefined && opt.seed !== null) seed = Number(opt.seed) >>> 0;
    else if (d.seed !== null) seed = d.seed;
    else seed = RNG.newSeed();

    var game = Game.create({
      descriptor: d,
      seed: seed,
      mode: opt.mode,
      rules: opt.rules,
      events: opt.events
    });

    var limit = (opt.rules && opt.rules.timeLimit !== undefined) ? opt.rules.timeLimit : C.rules.timeLimit;
    var maxFrames = opt.maxFrames || (limit > 0 ? Math.ceil(limit / C.stepMs) + 3600 : 20000);

    var n = 0;
    while (game.state === 'fight' && n < maxFrames) {
      game.step(C.stepMs);
      n++;
    }

    /* 安全阀：极端情况下仍未结束 → 按当前血量收局（结果里标 cut） */
    var cut = false;
    if (game.state === 'fight') {
      cut = true;
      game.timeUp();
    }

    var r = game.result();
    r.cut = cut;
    r.steps = n;
    r.descriptor = { teams: d.teams.map(function (t) { return t.slice(); }), muts: d.muts.slice(), seed: seed, mode: game.mode };
    return r;
  }

  return { runOne: runOne, STEP: C.stepMs };
});
