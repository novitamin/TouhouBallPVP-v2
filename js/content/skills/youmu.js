/* =========================================================
 * js/content/skills/youmu.js — 魂魄妖梦技能模板（模块 content/skills/youmu）
 * ---------------------------------------------------------
 * 已迁入：瞬步斩（穿透突进：路径上所有敌人各吃一次，不停车）。
 * 待迁入：十字斩。
 * ========================================================= */
TBP.define('content/skills/youmu', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 瞬步斩：穿透突进，撞到不停 --- */
  Registry.register({
    id: 'youmu_rush',
    name: '瞬步斩',
    desc: '化作残影高速突进，对途径的所有敌人造成伤害（穿透不停车）',
    cd: 5000,
    cast: 0,                /* 瞬发：刀起人已走 */
    range: 520,
    dmg: 80,
    power: 30,              /* 冲刺初速 */
    dur: 320,               /* 冲刺时长 ms */
    knock: 12,
    color: '#8ef0b6',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      Prims.dash(ctx.game, u, dir, this.power || 30, this.dur || 320, this.dmg, {
        skill: this, color: this.color, dmgColor: this.dmgColor,
        knock: this.knock || 12, through: true
      });
    }
  });
});
