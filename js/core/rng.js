/* =========================================================
 * js/core/rng.js — 随机数（模块 core/rng）
 * ---------------------------------------------------------
 * 两条流严格分开：
 *   · 逻辑流 rng = RNG.create(seed)：mulberry32，对局内一切影响胜负的随机
 *     只能走它；同种子 → 同一串数（旧版 core.js 的 U.random 与此完全一致）。
 *   · 视觉流 RNG.visual：粒子抖动 / 屏震 / 飘字偏移等纯表现随机，
 *     走 Math.random，绝不消耗逻辑流，也不能影响对局状态。
 * ========================================================= */
TBP.define('core/rng', function () {
  'use strict';

  var MUL = 0x6D2B79F5;

  /* mulberry32：seed 为 0 时按 1 处理（与旧版 U.seed 相同） */
  function create(seed) {
    var s = (Number(seed) >>> 0) || 1;

    function next() {
      var t = s += MUL;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    return {
      /* 当前内部状态（调试 / 序列化用） */
      state: function () { return s >>> 0; },
      next: next,
      range: function (a, b) { return a + next() * (b - a); },
      /* 闭区间 [a, b] 整数 */
      int: function (a, b) { return Math.floor(a + next() * (b - a + 1)); },
      chance: function (p) { return next() < p; },
      sign: function () { return next() < 0.5 ? -1 : 1; },
      pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
      /* 独立派生一条子流（未来多系统各用各的、互不干扰）：不改主流通用状态 */
      fork: function (tag) {
        var h = s >>> 0;
        var str = String(tag == null ? '' : tag);
        for (var i = 0; i < str.length; i++) {
          h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
        }
        return create(h);
      }
    };
  }

  /* 新局的随机种子：32 位非零整数（真随机，不占逻辑流） */
  function newSeed() {
    var n = 0;
    while (!n) n = (Math.random() * 4294967296) >>> 0;
    return n;
  }

  /* 视觉流：纯表现用，绝不进入逻辑 */
  var visual = {
    range: function (a, b) { return a + Math.random() * (b - a); },
    pick: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    sign: function () { return Math.random() < 0.5 ? -1 : 1; }
  };

  return { create: create, newSeed: newSeed, visual: visual, algorithm: 'mulberry32' };
});
