/* =========================================================
 * js/content/skills/eirin.js — 八意永琳技能模板（模块 content/skills/eirin）
 * ---------------------------------------------------------
 * 已迁入：弓与箭（蓄力后散射高速箭）。
 * 待迁入：壶中银河（漩涡区域 + 吸附 + 组合技）。
 * ========================================================= */
TBP.define('content/skills/eirin', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 弓与箭：蓄力后朝对手射出 N 支散射箭，每支各结算一次 --- */
  Registry.register({
    id: 'eirin_arrow',
    name: '弓与箭',
    desc: '蓄力后朝对手射出三支高速散射箭，每支各结算一次伤害',
    cd: 8000,
    cast: 500,              /* 蓄力 */
    range: 900,
    dmg: 80,                /* 每支伤害 */
    hits: 3,                /* 箭的数量；spread 在其间均分 */
    spread: 30,             /* 总张角（度） */
    arrowSpeed: 26,         /* 箭速（px/帧 @60fps） */
    arrowR: 14,             /* 判定半径 */
    knock: 6,
    color: '#dfe6ff',
    want: function (u, ctx) { return !!ctx.target && ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var p = u.body.position;
      var base = ctx.target
        ? Math.atan2(ctx.tp.y - p.y, ctx.tp.x - p.x)
        : 0;

      var N = Math.max(1, this.hits | 0);
      var total = (this.spread || 0) * Math.PI / 180;
      var step = N > 1 ? total / (N - 1) : 0;
      var a0 = base - total / 2;
      var speed = this.arrowSpeed || 26;

      for (var i = 0; i < N; i++) {
        var ang = a0 + step * i;
        var ox = Math.cos(ang), oy = Math.sin(ang);
        Prims.spawnProjectile(g, {
          owner: u, team: u.team, skill: this,
          x: p.x + ox * (u.def.radius * 0.85),
          y: p.y + oy * (u.def.radius * 0.85),
          vx: ox * speed, vy: oy * speed,
          speed: speed, ang: ang,
          r: this.arrowR || 14, dmg: this.dmg,
          color: this.color, dmgColor: this.dmgColor,
          knock: this.knock || 0,
          life: 1500, style: 'arrow'
        });
      }
    }
  });
});
