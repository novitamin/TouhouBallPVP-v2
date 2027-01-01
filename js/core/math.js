/* =========================================================
 * js/core/math.js — 纯函数向量 / 几何工具（模块 core/math）
 * ---------------------------------------------------------
 * 不读写任何全局状态；所有向量函数返回新对象，不原地修改入参。
 * ========================================================= */
TBP.define('core/math', function () {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function len(v) { return Math.sqrt(v.x * v.x + v.y * v.y); }
  function len2(v) { return v.x * v.x + v.y * v.y; }
  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function mul(v, s) { return { x: v.x * s, y: v.y * s }; }
  function neg(v) { return { x: -v.x, y: -v.y }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function perp(v) { return { x: -v.y, y: v.x }; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function dist2(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }

  function norm(v) {
    var l = Math.sqrt(v.x * v.x + v.y * v.y) || 1;
    return { x: v.x / l, y: v.y / l };
  }
  function fromAngle(a, l) {
    l = l === undefined ? 1 : l;
    return { x: Math.cos(a) * l, y: Math.sin(a) * l };
  }
  function angleOf(v) { return Math.atan2(v.y, v.x); }
  function rot(v, a) {
    var c = Math.cos(a), s = Math.sin(a);
    return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
  }

  /* 点到线段距离（光束 / 刀光判定用） */
  function segDist(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var l2 = dx * dx + dy * dy;
    if (l2 === 0) return dist(p, a);
    var t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
    return dist(p, { x: a.x + dx * t, y: a.y + dy * t });
  }

  /* 角度差归一到 (-π, π] */
  function angDiff(a, b) {
    var d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d <= -Math.PI) d += Math.PI * 2;
    return d;
  }

  return {
    clamp: clamp, lerp: lerp,
    len: len, len2: len2,
    add: add, sub: sub, mul: mul, neg: neg, dot: dot, perp: perp,
    dist: dist, dist2: dist2, norm: norm,
    fromAngle: fromAngle, angleOf: angleOf, rot: rot,
    segDist: segDist, angDiff: angDiff
  };
});
