/* =========================================================
 * js/content/skills/marisa.js — 雾雨魔理沙技能模板（模块 content/skills/marisa）
 * ---------------------------------------------------------
 * 已迁入：魔炮（蓄力直线光束）。
 * 待迁入：流星雨（meteor）。
 * ========================================================= */
TBP.define('content/skills/marisa', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 魔炮：蓄力直线光束 --- */
  Registry.register({
    id: 'master_spark',
    name: '魔炮',
    desc: '蓄力后射出贯穿光束',
    cd: 8000,
    cast: 820,
    range: 1100,
    dmg: 100,
    color: '#ffe14a',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      Prims.beam(g, u, dir, 1300, 312, this.dmg, {
        skill: this, color: this.color, dmgColor: this.dmgColor, knock: 14
      });
    }
  });
});
