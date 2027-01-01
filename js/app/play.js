/* =========================================================
 * js/app/play.js — 对局页（模块 app/play，入口页面 play.html）
 * ---------------------------------------------------------
 * 启动流程：
 *   1. 解析 location.search → MatchDescriptor（?t= 多队 / ?mut= / ?seed= / ?mode=）
 *      链接没带队伍时，回退到上次 setup 保存的草稿（app/session）
 *   2. Game.create（不传 seed 时每局随机挑种子；传了 ?seed= 则每次重开同一局）
 *   3. 事件总线 → Fx 绑定（飘字/环/碎粒/屏震/结算）+ audio 绑定（音效 / BGM）
 *   4. rAF 主循环：固定步长 1000/60 喂 Game.step，再绘制当前帧；每帧 audio.sync(game) 判雨爱
 * 操作：R 重开（audio.reset 硬切回原曲）；M 静音；结算后底部出现「再来一局 / 调整阵容 / 回主界面」。
 * 直接进对局（录制 / 脚本）：play.html?t=reimu|marisa&seed=1&mut=hp_double
 * ========================================================= */
TBP.define('app/play',
['core/config', 'core/rng', 'core/match-descriptor', 'core/events', 'core/game', 'render/renderer', 'render/fx', 'audio', 'app/session'],
function (C, RNG, MD, Events, Game, Renderer, Fx, Audio, Session) {
  'use strict';

  function readSearch() {
    try { return String(window.location && window.location.search || ''); } catch (e) { return ''; }
  }

  /* 把当前对局 query 里的 mode= 去掉，拼回 setup 页的「调整阵容」链接 */
  function setupHref(search, draft) {
    var modeId = (draft && draft.mode) ? draft.mode : 'custom';
    var extra = String(search || '').replace(/^\?/, '').split('&').filter(function (kv) {
      if (!kv) return false;
      var k = kv.split('=')[0];
      return k !== 'mode' && k !== 'autostart';
    }).join('&');
    return 'setup.html?mode=' + encodeURIComponent(modeId) + (extra ? '&' + extra : '');
  }

  function boot() {
    var canvas = document.getElementById('game');
    if (!canvas) throw new Error('[TBP] 找不到 #game 画布');

    var renderer = Renderer.create(canvas);
    var search = readSearch();
    var descriptor = MD.parseQuery(search);
    var draft = null;
    try { draft = Session.current(); } catch (e) { draft = null; }

    if (!descriptor.teams.length && draft) {
      descriptor = Session.toDescriptor(draft);
    }
    if (descriptor.errors.length) {
      console.warn('[TBP] 链接参数有问题：' + descriptor.errors.join('；'));
    }
    var fixedSeed = descriptor.seed;     /* null = 每局随机；有值 = 每次重开同一局 */

    var overEl = document.getElementById('over-actions');
    var setupLink = document.getElementById('btn-setup');
    if (setupLink) setupLink.setAttribute('href', setupHref(search, draft));

    /* 小 HUD：时间 + 各队存活数（DOM 覆盖层，节流刷新，不进画布） */
    var hudEl = document.getElementById('play-hud');
    var hudAt = -1;
    function hudPad(n) { return (n < 10 ? '0' : '') + n; }
    function renderHud(force) {
      if (!hudEl) return;
      if (fatal || !game || game.state === 'over') { hudEl.hidden = true; return; }
      if (!force && game.time - hudAt < 200) return;
      hudAt = game.time;
      var secs = Math.floor(game.time / 1000);
      var parts = [hudPad(Math.floor(secs / 60)) + ':' + hudPad(secs % 60)];
      for (var t = 0; t < game.teams.length; t++) {
        parts.push('P' + (t + 1) + ' ' + game.alive(t).length + '/' + game.teams[t].units.length);
      }
      hudEl.textContent = parts.join(' · ');
      hudEl.hidden = false;
    }

    /* 模式说明 / 快捷键提示：对齐原版 hudInfo()（画布左侧黑边上，不够宽就整块收起） */
    var hintEl = document.getElementById('play-hint');
    var hintTip = document.getElementById('hud-tip');
    var hintKeys = document.getElementById('hud-keys');
    function fitHint() {
      if (!hintEl) return;
      hintEl.classList.remove('hide');
      var room = hintEl.clientWidth - 28;
      var need = Math.max(hintTip ? hintTip.scrollWidth : 0, hintKeys ? hintKeys.scrollWidth : 0);
      if (room <= 0 || need > room) hintEl.classList.add('hide');
    }
    function refreshHint() {
      if (!renderer.hudInfo || !hintTip || !hintKeys) return;
      try {
        var info = renderer.hudInfo();
        hintTip.textContent = info.tip || '';
        hintKeys.textContent = info.keys || '';
        fitHint();
      } catch (e) {}
    }
    window.addEventListener('resize', fitHint);

    var game = null;
    var fx = null;
    var fatal = null;
    var audio = Audio.create();          /* 首次交互由 player 自动 unlock；重开走 reset */
    try { TBP.Audio = audio; } catch (e) {}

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

    function syncOver() {
      if (!overEl) return;
      overEl.hidden = !(game && !fatal && game.state === 'over');
    }

    function start(seedOverride) {
      var seed = (seedOverride !== undefined && seedOverride !== null)
        ? seedOverride
        : (fixedSeed !== null ? fixedSeed : RNG.newSeed());

      var bus = Events.create();
      audio.unbind();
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
        audio.reset();
        console.error('[TBP] 开局失败：' + fatal);
        setStatus('error');
        try { document.body.dataset.error = fatal; } catch (e) {}
        renderer.drawFatal(fatal);
        syncOver();
        return;
      }
      fatal = null;
      try { delete document.body.dataset.error; } catch (e) {}

      if (game.setupErrors.length) console.warn('[TBP] ' + game.setupErrors.join('；'));

      fx = Fx.create();
      fx.bind(bus);

      /* 音频：重开先硬切回常规曲开头并清空雨爱锁，再绑定本局事件 */
      audio.reset();
      audio.bind(bus, game);

      /* 调试入口：控制台里 TBP.app.game() 拿当前对局 */
      TBP.app = {
        game: function () { return game; },
        fx: function () { return fx; },
        audio: function () { return audio; },
        renderer: renderer,
        restart: restart
      };

      setStatus('ready');
      renderer.draw(game, fx);
      refreshHint();
      syncOver();
      renderHud(true);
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

      audio.sync(game);
      fx.update(dt);
      renderer.draw(game, fx);
      renderHud(false);

      if (game.state !== lastState) {
        lastState = game.state;
        setStatus('running');
        syncOver();
        renderHud(true);
      }

      window.requestAnimationFrame(frame);
    }

    window.addEventListener('keydown', function (e) {
      if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
      var k = (e.key || '').toLowerCase();
      if (k === 'm') audio.toggleMute();
      if (k === 'r') restart();
    });

    /* 点击画面重开；点按钮 / 链接时不触发 */
    window.addEventListener('pointerdown', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('a,button,#over-actions,#play-nav')) return;
      if (game && game.state === 'over') restart();
    });

    var again = document.getElementById('btn-again');
    if (again) again.addEventListener('click', function () { restart(); });

    /* 启动 */
    start();
    window.requestAnimationFrame(frame);
  }

  if (typeof document !== 'undefined') boot();
  return {};
});
