/* =========================================================
 * js/content/skills/sakuya.js — 十六夜咲夜技能模板（模块 content/skills/sakuya）
 * ---------------------------------------------------------
 * 已迁入：投掷飞刀、时间停止（定身 3 秒 + 延时环形刀阵齐射）。
 * ========================================================= */
TBP.define('content/skills/sakuya', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 投掷飞刀：直飞、碰墙反弹一次 --- */
  Registry.register({
    id: 'knife',
    name: '投掷飞刀',
    desc: '朝对手所在方向掷出飞刀，碰墙反弹一次',
    cd: 100,               /* 0.1 秒间隔：连珠飞刀 */
    cast: 0,               /* 瞬发 */
    range: 950,
    dmg: 10,
    color: '#dfe6f2',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      var speed = 21;
      Prims.spawnProjectile(g, {
        owner: u, team: u.team, skill: this,
        x: u.body.position.x + dir.x * (u.def.radius + 16),
        y: u.body.position.y + dir.y * (u.def.radius + 16),
        vx: dir.x * speed, vy: dir.y * speed,
        speed: speed, homing: 0,
        r: 10, dmg: this.dmg, color: this.color, dmgColor: this.dmgColor,
        life: 2600, knock: 4, style: 'knife', bounce: 1,
        ang: Math.atan2(dir.y, dir.x)
      });
    }
  });

  /* --- 时间停止：全场定身 3 秒 + 环形刀阵齐射 --- */
  Registry.register({
    id: 'time_stop',
    name: '时间停止',
    desc: '时停 3 秒：对手定住，绕其一周浮出刀阵（段数=hits）；时间恢复后齐射穿透',
    cd: 8000,
    cast: 500,
    range: 1000,
    dmg: 10,
    hits: 10,
    color: '#cfd6e4',
    want: function (u, ctx) {
      return ctx.d < this.range && ctx.game.time >= (ctx.game.tstopUntil || 0);
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      if (!t || t.dead) return;
      var c = t.body.position;
      var A = g.arena;
      var N = Math.max(1, this.hits | 0);
      var RING = 165;

      /* N 把刀绕目标一周，延时 3 秒后朝目标齐射（穿透） */
      for (var i = 0; i < N; i++) {
        var a = Math.PI * 2 * i / N + g.rng.range(-0.04, 0.04);
        Prims.spawnProjectile(g, {
          owner: u, team: u.team, target: t, skill: this,
          x: U.clamp(c.x + Math.cos(a) * RING, A.x + 14, A.x + A.w - 14),
          y: U.clamp(c.y + Math.sin(a) * RING, A.y + 14, A.y + A.h - 14),
          vx: 0, vy: 0, speed: 30,
          r: 10, dmg: this.dmg, color: this.color, dmgColor: this.dmgColor,
          life: 8200, knock: 4, style: 'knife',
          ang: a + Math.PI, pierce: 999,
          delay: 3000, aimAtLaunch: true
        });
      }

      /* 定身覆盖所有敌人；时间停止期间不重复释放（want 里判 tstopUntil） */
      g.tstopUntil = g.time + 3000;
      g.tstopSide = u.team;
      for (var ei = 0; ei < g.units.length; ei++) {
        var eu = g.units[ei];
        if (eu.dead || eu.team === u.team) continue;
        g.addStatus(eu, { id: 'timestop', ms: 3000, stun: true, spdMul: 0 });
      }

      g.bus.emit('zone', {
        game: g, x: u.body.position.x, y: u.body.position.y,
        radius: 320, color: this.color, label: '时间停止'
      });
    }
  });
});
