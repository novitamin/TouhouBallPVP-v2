/* =========================================================
 * js/content/skills/remilia.js — 蕾米莉亚技能模板（模块 content/skills/remilia）
 * ---------------------------------------------------------
 * 已迁入：冈格尼尔（吸血直飞弹）、红雾（每人独立一片，可多人多片共存）。
 * 数值（cd / dmg / cast / range / hits / color）以 characters-data 为准。
 * ========================================================= */
TBP.define('content/skills/remilia', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 冈格尼尔：结晶血枪巨大化后直飞，命中按实际伤害的一半吸血 --- */
  Registry.register({
    id: 'spear',
    name: '冈格尼尔',
    desc: '结晶血枪巨大化后掷出（直飞不追踪），命中后吸血一半',
    cd: 4000,
    cast: 300,
    range: 900,
    dmg: 60,
    healFrac: 0.5,          /* 按实际伤害结算（暴击跟着放大） */
    color: '#e24a5a',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      var speed = 27;
      Prims.spawnProjectile(g, {
        owner: u, team: u.team, skill: this,
        x: u.body.position.x + dir.x * (u.def.radius + 26),
        y: u.body.position.y + dir.y * (u.def.radius + 26),
        vx: dir.x * speed, vy: dir.y * speed,
        speed: speed, homing: 0,
        r: 16, dmg: this.dmg, color: this.color, dmgColor: this.dmgColor,
        healFrac: this.healFrac,
        life: 2200, knock: 10, style: 'spear',
        ang: Math.atan2(dir.y, dir.x)
      });
    }
  });

  /* --- 红雾：全场弥漫，每秒敌方掉血、己方回血（持续 = 段数 × every） ---
     全局非唯一改造（用户口径）：每人独立一片 ——
       同一名施放者同时只能有一片自己的红雾（避免自己叠自己）；
       不同施放者（含同队两名蕾米、镜像双方）可各自放、多片共存叠加结算。 */
  Registry.register({
    id: 'red_mist',
    name: '红雾',
    desc: '血色红雾弥漫全场：每秒对手掉血，自己回等量血（持续秒数 = 段数）',
    cd: 10000,
    cast: 500,
    range: 1300,
    dmg: 18,
    hits: 4,                /* 结算次数：弥漫时长 = hits × every */
    dur: 4000,
    every: 1000,
    color: '#c9364a',
    want: function (u, ctx) {
      var g = ctx.game;
      if (ctx.d > this.range) return false;
      for (var i = 0; i < g.mists.length; i++) {
        if (g.mists[i].owner === u) return false;   /* 只挡自己上一片，不挡队友/对手 */
      }
      return true;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      Prims.spawnMist(g, {
        owner: u, team: u.team, skill: this,
        dmg: this.dmg,
        heal: this.dmg,                 /* 1:1：治疗量 = 每跳伤害 */
        ms: (this.hits || 4) * this.every,
        every: this.every,
        color: this.color, dmgColor: this.dmgColor
      });
      g.bus.emit('zone', {
        game: g, x: u.body.position.x, y: u.body.position.y,
        radius: 420, color: this.color, label: '红雾'
      });
    }
  });
});
