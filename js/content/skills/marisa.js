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

  /* --- 流星雨：在对手附近延时落下多颗流星（范围伤害 + 减速） --- */
  Registry.register({
    id: 'meteor',
    name: '流星雨',
    desc: '在对手附近落下多颗流星',
    cd: 6500,
    cast: 420,
    range: 780,
    dmg: 50,
    hits: 5,                /* 流星数量 */
    color: '#ff9b3d',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var base = ctx.target ? ctx.target.body.position : u.body.position;
      var colors = ['#ff6ec7', '#ffd93b', '#5df2a0', '#5cc8ff', '#b98bff'];
      var n = Math.max(1, this.hits | 0);
      for (var i = 0; i < n; i++) {
        var off = { x: g.rng.range(-150, 150), y: g.rng.range(-150, 150) };
        Prims.spawnAoe(g, {
          owner: u, team: u.team, skill: this,
          x: base.x + off.x,
          y: base.y + off.y,
          r: g.rng.range(85, 130),
          dmg: this.dmg,
          color: colors[i % colors.length],
          dmgColor: this.dmgColor,
          delay: 260 + i * 130,
          knock: 9,
          status: { id: 'slow', ms: 1100, spdMul: 0.55 }
        });
      }
    }
  });
});
