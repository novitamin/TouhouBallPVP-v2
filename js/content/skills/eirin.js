/* =========================================================
 * js/content/skills/eirin.js — 八意永琳技能模板（模块 content/skills/eirin）
 * ---------------------------------------------------------
 * 已迁入：弓与箭（蓄力后散射高速箭）、壶中银河（椭圆漩涡：吸人 / 吸弹 / 每秒结算）。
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

  /* --- 壶中银河：在对手脚下钉一个椭圆漩涡 --- */
  Registry.register({
    id: 'eirin_galaxy',
    name: '壶中银河',
    desc: '在对手脚下展开椭圆银河，吸走敌方弹幕并每秒伤害圈内所有敌人',
    cd: 10000,
    cast: 400,
    range: 800,
    dmg: 20,
    rx: 300,
    ry: 190,
    dur: 4000,
    every: 1000,
    pull: 2.4,
    swirl: 1.1,
    grav: 18,
    leash: 130,
    yankMs: 280,
    color: '#9b8cff',
    color2: '#2a1b5e',
    want: function (u, ctx) { return !!ctx.target && ctx.d < this.range; },
    start: function (u, ctx) {
      if (!ctx.target) return;
      var g = ctx.game;
      var A = g.arena;
      var tp = ctx.tp;
      var x = U.clamp(tp.x, A.x + 40, A.x + A.w - 40);
      var y = U.clamp(tp.y, A.y + 40, A.y + A.h - 40);
      Prims.spawnGalaxy(g, {
        owner: u, team: u.team, skill: this,
        x: x, y: y,
        rx: this.rx, ry: this.ry,
        life: this.dur,
        dmg: this.dmg, every: this.every,
        pull: this.pull, swirl: this.swirl,
        grav: this.grav, leash: this.leash, yankMs: this.yankMs,
        color: this.color, color2: this.color2, dmgColor: this.dmgColor
      });
      g.bus.emit('zone', { game: g, x: x, y: y, radius: Math.max(this.rx || 300, this.ry || 190), color: this.color });
    }
  });
});
