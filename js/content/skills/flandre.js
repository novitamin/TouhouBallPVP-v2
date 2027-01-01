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

  /* --- 四重存在：召唤 3 个只会普攻的分身（clone 单位），最多存在 dur 毫秒 --- */
  Registry.register({
    id: 'four_of_a_kind',
    name: '四重存在',
    desc: '召唤 3 个分身（各 100 血，只会普攻），最多存在 4 秒；场上已有分身时不重复放',
    cd: 12000,
    cast: 420,
    range: 1600,
    dmg: 0,
    hits: 3,
    dur: 4000,
    hp: 100,
    atk: 10,
    color: '#ffd23e',
    /* 场上还有自己活的分身就不放，避免叠罗汉 */
    want: function (u, ctx) {
      var g = ctx.game;
      for (var i = 0; i < g.units.length; i++) {
        var o = g.units[i];
        if (o.dead || !o.def.clone) continue;
        if (o.summon && o.summon.owner === u) return false;
      }
      return true;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var N = Math.max(1, this.hits | 0);
      var R0 = u.def.radius;

      for (var i = 0; i < N; i++) {
        var a = Math.PI * 2 * i / N + g.rng.range(-0.18, 0.18);
        var d = R0 * 2 + 58;
        var x = u.body.position.x + Math.cos(a) * d;
        var y = u.body.position.y + Math.sin(a) * d;

        var def = {
          name: u.def.name,
          color: u.def.color,
          radius: Math.round(R0 * 0.78),
          hp: this.hp,
          atk: this.atk != null ? this.atk : u.def.atk,
          basic: true,
          speed: u.def.speed,
          turn: u.def.turn,
          img: u.def.img,
          imgScale: u.def.imgScale,
          imgFacing: u.def.imgFacing,
          dmgColor: u.def.dmgColor,
          ai: { style: 'melee', aggression: 0.9, caution: 0.15, chaos: 0.45, bounceBias: 0.5, bounceJitter: 0.2 },
          skills: [],
          clone: true,
          summonMs: this.dur
        };

        var su = g.spawnSummon(u, def, x, y);
        g.bus.emit('summonBurst', {
          game: g, unit: su, x: su.body.position.x, y: su.body.position.y,
          color: this.color, radius: su.def.radius
        });
      }
      g.bus.emit('fourCast', {
        game: g, unit: u, x: u.body.position.x, y: u.body.position.y, color: this.color
      });
    }
  });
});
