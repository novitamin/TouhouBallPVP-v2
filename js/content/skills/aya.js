/* =========================================================
 * js/content/skills/aya.js — 射命丸文技能模板（模块 content/skills/aya）
 * ---------------------------------------------------------
 * 已迁入：红叶扇风（三波递增风波）。
 * 待迁入：无双风神（musou_fujin）。
 * ========================================================= */
TBP.define('content/skills/aya', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 红叶扇风：三道弧形风波逐波放大；每波出膛时重新看向对手 --- */
  Registry.register({
    id: 'maple_fan',
    name: '红叶扇风',
    desc: '甩出三道淡红色的弧形风波，一波比一波大、一波比一波重',
    cd: 9000,
    cast: 280,
    range: 900,
    dmg: 20,
    dmg2: 40,
    dmg3: 80,
    r: 28,
    r2: 40,
    r3: 54,
    speed: 11,
    speed2: 12,
    speed3: 13,
    knock: 4,
    knock2: 7,
    knock3: 11,
    gap: 450,
    life: 1600,
    color: '#ff9aa2',
    want: function (u, ctx) { return !!ctx.target && ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: u.face || 1, y: 0 };
      var ang = Math.atan2(dir.y, dir.x);
      var p0 = u.body.position;
      var waves = [
        [this.dmg, this.r, this.speed, this.knock, 0],
        [this.dmg2 === undefined ? this.dmg : this.dmg2,
          this.r2 || this.r, this.speed2 || this.speed, this.knock2 === undefined ? this.knock : this.knock2, 1],
        [this.dmg3 === undefined ? this.dmg : this.dmg3,
          this.r3 || this.r, this.speed3 || this.speed, this.knock3 === undefined ? this.knock : this.knock3, 2]
      ];
      for (var i = 0; i < waves.length; i++) {
        var w = waves[i];
        var sp = w[2] || 20;
        var off = u.def.radius + w[1] * 1.25 + 8;
        Prims.spawnProjectile(g, {
          owner: u, team: u.team, target: t, skill: this,
          x: p0.x + Math.cos(ang) * off,
          y: p0.y + Math.sin(ang) * off,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, speed: sp,
          aimAtLaunch: true,
          r: w[1], dmg: w[0], knock: w[3],
          color: this.color, dmgColor: this.dmgColor,
          life: this.life || 1600,
          delay: w[4] * (this.gap || 450),
          style: 'windarc', ang: ang
        });
      }
    }
  });
});
