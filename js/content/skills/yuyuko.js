/* =========================================================
 * js/content/skills/yuyuko.js — 西行寺幽幽子技能模板（模块 content/skills/yuyuko）
 * ---------------------------------------------------------
 * 已迁入：死枪（散射光束 + 追踪蝶弹）。
 * 待迁入：无寿国（游荡幽灵）。
 * ========================================================= */
TBP.define('content/skills/yuyuko', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 死枪：朝对手扇形散射多束死之光束 + 多只追踪蝶弹 ---
     光束：以正前方为中心均分铺开、直线判定（不追踪）；
     蝶弹：出生点沿弧线铺开，出膛方向带随机偏差，飞一段后追踪对手。 */
  Registry.register({
    id: 'death_shot',
    name: '死枪',
    desc: '背后张开扇子，面朝对手乱射 5 束死之光束与 5 只蝶弹（带 30° 偏差）',
    cd: 10000,
    cast: 520,
    range: 1100,
    dmg: 50,                /* 单束光束伤害 */
    dmg2: 20,               /* 单只蝶弹伤害 */
    hits: 5,                /* 光束数量 */
    hits2: 5,               /* 蝶弹数量 */
    spread: 30,             /* 光束总散布角（度） */
    spread2: 30,            /* 蝶弹单发飞行偏移（度） */
    arc2: 76,               /* 蝶弹起始位置铺开弧（度） */
    color: '#d9b8ff',
    color2: '#ff9ed8',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var base = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      var baseAng = Math.atan2(base.y, base.x);
      var N = Math.max(1, this.hits | 0);
      var M = Math.max(1, this.hits2 | 0);
      var sp = (this.spread === undefined ? 30 : this.spread) * Math.PI / 180;
      var sp2 = (this.spread2 === undefined ? 30 : this.spread2) * Math.PI / 180;
      var arc2 = (this.arc2 === undefined ? 76 : this.arc2) * Math.PI / 180;
      var i;

      /* 1) 死之光束：直线判定，逐束各结算一次 */
      for (i = 0; i < N; i++) {
        var a = baseAng + (N > 1 ? (-0.5 + i / (N - 1)) * sp : 0) + g.rng.range(-0.015, 0.015);
        Prims.beam(g, u, { x: Math.cos(a), y: Math.sin(a) }, 1250, 48, this.dmg, {
          skill: this, color: this.color, dmgColor: this.dmgColor, knock: 10
        });
      }

      /* 2) 蝶弹：沿弧线分散出生，出膛角/速度带随机偏差，之后追踪对手 */
      for (i = 0; i < M; i++) {
        var sa = baseAng + (M > 1 ? (-0.5 + i / (M - 1)) * arc2 : 0) + g.rng.range(-0.04, 0.04);
        var fa = sa + g.rng.range(-sp2, sp2);
        var spd = 16 * g.rng.range(0.82, 1.18);
        var dist = u.def.radius + 12 + g.rng.range(0, 30);
        Prims.spawnProjectile(g, {
          owner: u, team: u.team, target: t, skill: this,
          x: u.body.position.x + Math.cos(sa) * dist,
          y: u.body.position.y + Math.sin(sa) * dist,
          vx: Math.cos(fa) * spd * 0.75, vy: Math.sin(fa) * spd * 0.75,
          speed: spd, homing: 0.062,
          r: 14, dmg: this.dmg2, color: this.color2, dmgColor: this.dmgColor,
          life: 2800, knock: 6, style: 'butterfly',
          ang: fa
        });
      }
    }
  });
});
