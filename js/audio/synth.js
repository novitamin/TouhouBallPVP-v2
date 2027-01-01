/* =========================================================
 * js/audio/synth.js — 合成音回退（模块 audio/synth）
 * ---------------------------------------------------------
 * 素材未就绪 / 缺失 / 被浏览器拦掉时的回退音色，参数逐项照旧版 core.js 的 Sfx：
 *   hit   triangle 205→62Hz 0.11s / 暴击 square 330→95Hz 0.15s，45ms 节流
 *   skill sawtooth 480→180Hz 0.22s
 *   boom  square 130→40Hz 0.30s
 *   ko    sawtooth 220→110Hz 0.28s + 0.16s 后再来一声 300→140Hz
 * tonesFor 是纯数据（可单测）；create 出来的 play 才碰 AudioContext。
 * ========================================================= */
TBP.define('audio/synth', ['audio/table'], function (Table) {
  'use strict';

  var HIT_THROTTLE_MS = 45;

  /* 纯函数：返回该 cue 要合成的音色列表（delay 秒） */
  function tonesFor(cue, crit) {
    switch (cue) {
      case 'hit':
        return [crit
          ? { type: 'square', f0: 330, f1: 95, dur: 0.11, gain: 0.15, delay: 0 }
          : { type: 'triangle', f0: 205, f1: 62, dur: 0.11, gain: 0.10, delay: 0 }];
      case 'skill':
        return [{ type: 'sawtooth', f0: 480, f1: 180, dur: 0.22, gain: 0.10, delay: 0 }];
      case 'boom':
        return [{ type: 'square', f0: 130, f1: 40, dur: 0.30, gain: 0.14, delay: 0 }];
      case 'ko':
        return [
          { type: 'sawtooth', f0: 220, f1: 110, dur: 0.28, gain: 0.13, delay: 0 },
          { type: 'sawtooth', f0: 300, f1: 140, dur: 0.28, gain: 0.13, delay: 0.16 }
        ];
      default:
        return [];
    }
  }

  function create(opt) {
    opt = opt || {};
    var now = opt.now || function () {
      try {
        if (typeof performance !== 'undefined' && performance.now) return performance.now();
      } catch (e) {}
      return Date.now();
    };
    var lastHitAt = -Infinity;

    function resume(c) {
      if (!c || c.state !== 'suspended' || !c.resume) return;
      try {
        var p = c.resume();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }

    /* 返回是否真的发出了合成音（无 ctx / 静音 / 被节流都返回 false） */
    function play(ctx, dest, cue, crit, muted) {
      if (muted || !ctx || typeof ctx.createOscillator !== 'function') return false;
      if (cue === 'hit') {
        var tnow = now();
        if (tnow - lastHitAt < HIT_THROTTLE_MS) return false;
        lastHitAt = tnow;
      }
      var tones = tonesFor(cue, !!crit);
      if (!tones.length) return false;
      if (ctx.state === 'suspended') resume(ctx);
      var base = Number(ctx.currentTime) || 0;

      for (var i = 0; i < tones.length; i++) {
        var tn = tones[i];
        try {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          if (!o || !g) continue;
          o.type = tn.type;
          var t0 = base + tn.delay;
          if (o.frequency) {
            o.frequency.setValueAtTime(tn.f0, t0);
            o.frequency.exponentialRampToValueAtTime(Math.max(20, tn.f1), t0 + tn.dur);
          }
          if (g.gain) {
            g.gain.setValueAtTime(tn.gain, t0);
            g.gain.exponentialRampToValueAtTime(0.0008, t0 + tn.dur + 0.02);
          }
          if (o.connect) o.connect(g);
          if (g.connect) {
            if (dest) g.connect(dest);
            else if (ctx.destination) g.connect(ctx.destination);
          }
          if (o.start) o.start(t0);
          if (o.stop) o.stop(t0 + tn.dur + 0.03);
        } catch (e) { /* 节点创建失败：静默跳过，不影响对局 */ }
      }
      return true;
    }

    function reset() { lastHitAt = -Infinity; }

    return { play: play, reset: reset, lastHitAt: function () { return lastHitAt; }, throttleMs: HIT_THROTTLE_MS };
  }

  return { HIT_THROTTLE_MS: HIT_THROTTLE_MS, tonesFor: tonesFor, create: create };
});
