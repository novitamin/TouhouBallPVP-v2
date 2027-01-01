/* =========================================================
 * js/app/game.js — 游戏页面入口（模块 app/game）
 * ---------------------------------------------------------
 * 启动流程：
 *   1. 解析 location.search → MatchDescriptor（?t= 多队 / ?seed= 固定种子 / ?mode=）
 *   2. Game.create（不传 seed 时每局随机挑种子；传了 ?seed= 则每次重开同一局）
 *   3. 事件总线 → Fx 绑定（飘字/环/碎粒/屏震/结算）
 *   4. rAF 主循环：固定步长 1000/60 喂 Game.step，再绘制当前帧
 * 操作：R 重开；结算画面点击也可重开。
 * ========================================================= */
TBP.define('app/game', ['core/config', 'core/rng', 'core/match-descriptor', 'core/events', 'core/game', 'render/renderer', 'render/fx'],
function (C, RNG, MD, Events, Game, Renderer, Fx) {
  'use strict';

  function readSearch() {
    try { return String(window.location && window.location.search || ''); } catch (e) { return ''; }
  }

  function boot() {
    var canvas = document.getElementById('game');
    if (!canvas) throw new Error('[TBP] 找不到 #game 画布');

    var renderer = Renderer.create(canvas);
    var descriptor = MD.parseQuery(readSearch());
    if (descriptor.errors.length) {
      console.warn('[TBP] 链接参数有问题：' + descriptor.errors.join('；'));
    }
    var fixedSeed = descriptor.seed;     /* null = 每局随机；有值 = 每次重开同一局 */

    var game = null;
    var fx = null;
    var fatal = null;

    function setStatus(state) {
      try {
        var b = document.body;
        if (!b || !b.dataset) return;
        b.dataset.tbp = state;
        if (game && !fatal) {
          b.dataset.seed = String(game.seed);
          b.dataset.state = game.state;
          b.dataset.winner = String(game.winner);
        }
      } catch (e) {}
    }

    function start(seedOverride) {
      var seed = (seedOverride !== undefined && seedOverride !== null)
        ? seedOverride
        : (fixedSeed !== null ? fixedSeed : RNG.newSeed());

      var bus = Events.create();
      try {
        game = Game.create({
          descriptor: descriptor,
          seed: seed,
          mode: descriptor.mode || undefined,
          events: bus
        });
      } catch (err) {
        fatal = err && err.message ? err.message : String(err);
        game = null;
        fx = null;
        console.error('[TBP] 开局失败：' + fatal);
        setStatus('error');
        try { document.body.dataset.error = fatal; } catch (e) {}
        renderer.drawFatal(fatal);
        return;
      }
      fatal = null;
      try { delete document.body.dataset.error; } catch (e) {}

      if (game.setupErrors.length) console.warn('[TBP] ' + game.setupErrors.join('；'));

      fx = Fx.create();
      fx.bind(bus);

      /* 调试入口：控制台里 TBP.app.game() 拿当前对局 */
      TBP.app = {
        game: function () { return game; },
        fx: function () { return fx; },
        renderer: renderer,
        restart: restart
      };

      setStatus('ready');
      renderer.draw(game, fx);
    }

    function restart() {
      start();
      last = 0;
      acc = 0;
    }

    /* ---------- 主循环 ---------- */
    var STEP = C.stepMs;
    var acc = 0;
    var last = 0;
    var lastState = '';

    function frame(now) {
      if (fatal) {
        /* 开局失败：保持错误提示画面；按 R 重试成功后会恢复正常循环 */
        last = 0;
        window.requestAnimationFrame(frame);
        return;
      }
      if (!last) last = now;
      var dt = Math.min(now - last, 100);
      last = now;
      acc += dt;

      /* 固定步进：最多补 5 帧，避免切后台回来螺旋追帧 */
      var guard = 0;
      while (acc >= STEP && guard++ < 5) {
        game.step(STEP);
        acc -= STEP;
      }
      if (acc > STEP * 5) acc = 0;

      fx.update(dt);
      renderer.draw(game, fx);

      if (game.state !== lastState) {
        lastState = game.state;
        setStatus('running');
      }

      window.requestAnimationFrame(frame);
    }

    window.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      if (k === 'r') restart();
    });

    window.addEventListener('pointerdown', function () {
      if (game && game.state === 'over') restart();
    });

    /* 启动 */
    start();
    window.requestAnimationFrame(frame);
  }

  boot();
  return {};
});
