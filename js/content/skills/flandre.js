/* =========================================================
 * js/content/skills/flandre.js — 芙兰朵露技能模板（模块 content/skills/flandre）
 * ---------------------------------------------------------
 * 已迁入：莱瓦汀（火焰巨剑扇形横扫）。
 * 待迁入：四重存在（four_of_a_kind）。
 * ========================================================= */
TBP.define('content/skills/flandre', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 莱瓦汀：朝对手方向挥出巨大火焰剑，剑长 = 场地宽，扇形内敌人一次性结算 --- */
  Registry.register({
    id: 'laevatein',
    name: '莱瓦汀',
    desc: '挥舞巨大的火焰剑横扫四分之一圆：剑长等于场地宽，扇形内敌人全部吃伤害',
    cd: 6000,
    cast: 520,
    range: 920,
    dmg: 90,
    arc: Math.PI / 2,
    sweepMs: 300,
    knock: 14,
    color: '#e83820',
    /* 剑长始终取场地宽；贴身也在扇内，不设下限 */
    want: function (u, ctx) { return ctx.d < ctx.game.arena.w; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: u.face || 1, y: 0 };
      var half = (this.arc || Math.PI / 2) / 2;
      Prims.arcDamage(g, u, dir, half, g.arena.w, this.dmg, {
        skill: this, color: this.color, dmgColor: this.dmgColor,
        knock: this.knock || 0, sweepMs: this.sweepMs || 300, hitstop: 90
      });
    }
  });
});
