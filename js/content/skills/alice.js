/* =========================================================
 * js/content/skills/alice.js — 爱丽丝·玛格特罗伊德技能模板（模块 content/skills/alice）
 * ---------------------------------------------------------
 * 人偶操纵：放出上海（追踪弹）与蓬莱（细激光）两具定点炮台；
 * 歌利亚人偶：放出一具会走路的爆弹，贴身 / 到寿 / 被打掉时爆炸。
 * 人偶是伪单位（core/skill-entities）：进 hittables 可被打掉，不进 units 不参与索敌。
 * ========================================================= */
TBP.define('content/skills/alice', ['core/skill-registry', 'core/skill-primitives', 'core/skill-entities', 'core/math'],
function (Registry, Prims, Ent, U) {
  'use strict';

  /* --- 人偶操纵：上海（追踪弹）+ 蓬莱（细激光），一左一右夹住对手 --- */
  Registry.register({
    id: 'alice_dolls',
    name: '人偶操纵',
    desc: '放出上海与蓬莱，停在对手身前持续开火',
    cd: 6000,
    cast: 400,
    range: 900,
    dmg: 0,
    color: '#ff8fb0',
    dollHp: 60,
    dollR: 26,
    dollLife: 6000,
    dollCap: 4,
    dollGap: 300,
    dollSide: 150,
    flyMs: 260,
    atkRange: 900,
    shDmg: 10,
    shEvery: 800,
    shSpeed: 22,
    shHoming: 0.05,
    shR: 12,
    shColor: '#ff8fb0',
    hoDmg: 10,
    hoEvery: 900,
    hoW: 14,
    hoColor: '#8fd0ff',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var p = u.body.position;
      var t = ctx.target;
      var tp = t ? t.body.position : p;

      var dir = (t && ctx.d > 1) ? U.norm(U.sub(tp, p)) : { x: 1, y: 0 };
      var perp = { x: -dir.y, y: dir.x };
      var cap = this.dollCap || 4;

      /* 上限：这一发放两具，所以先把自己的炮台偶腾到 cap - 2（最旧的先散）。
         歌利亚（bomb）不占这个名额、也不会被顶掉 */
      var mine = [];
      for (var i = 0; i < g.dolls.length; i++) {
        var dd = g.dolls[i];
        if (dd.owner === u && !dd.dead && !dd.bomb) mine.push(dd);
      }
      while (mine.length > cap - 2 && mine.length) Ent.breakDoll(g, mine.shift());

      var gap = this.dollGap === undefined ? 300 : this.dollGap;
      var side = this.dollSide === undefined ? 150 : this.dollSide;
      var r = this.dollR || 26;
      var m = r + 16;
      var skill = g.curCast || this;

      var spec = [
        {
          kind: 'shanghai', name: '上海', sgn: -1,
          color: this.shColor || '#ff8fb0', every: this.shEvery || 800, dmg: this.shDmg,
          homing: this.shHoming === undefined ? 0.05 : this.shHoming
        },
        {
          kind: 'hourai', name: '蓬莱', sgn: 1,
          color: this.hoColor || '#8fd0ff', every: this.hoEvery || 900, dmg: this.hoDmg,
          homing: 0
        }
      ];

      for (var k = 0; k < spec.length; k++) {
        var sp = spec[k];
        var bx = tp.x - dir.x * gap + perp.x * sp.sgn * side;
        var by = tp.y - dir.y * gap + perp.y * sp.sgn * side;
        bx = U.clamp(bx, A.x + m, A.x + A.w - m);
        by = U.clamp(by, A.y + m, A.y + A.h - m);

        Ent.spawnDoll(g, {
          owner: u, team: u.team, skill: skill,
          kind: sp.kind, name: sp.name,
          hp: this.dollHp || 60, r: r,
          x: bx, y: by,
          from: { x: p.x, y: p.y },
          flyMs: this.flyMs === undefined ? 260 : this.flyMs,
          life: this.dollLife || 6000,
          every: sp.every, dmg: sp.dmg,
          range: this.atkRange || 900,
          bulletSpeed: this.shSpeed || 22,
          homing: sp.homing,
          beamW: this.hoW || 14,
          color: sp.color
        });
      }

      g.bus.emit('dollCast', {
        game: g, unit: u, x: p.x, y: p.y, color: this.color
      });
    }
  });

  /* --- 歌利亚人偶：朝对手走过去的爆弹，贴身 / 到寿 / 被打掉时爆炸 --- */
  function aliveGoliath(g, u) {
    for (var i = 0; i < g.dolls.length; i++) {
      var d = g.dolls[i];
      if (!d.dead && d.owner === u && d.bomb) return d;
    }
    return null;
  }

  Registry.register({
    id: 'alice_goliath',
    name: '歌利亚人偶',
    desc: '放出一具巨大的人偶朝对手走过去，贴身或被击破时爆炸',
    cd: 11000,
    cast: 500,
    range: 1600,
    dmg: 130,
    hits: 1,
    color: '#ff5f8f',
    walkSpeed: 70,
    lifeMs: 5000,
    goliathR: 90,
    goliathHp: 240,
    blastR: 300,
    knock: 24,
    halfOnDeath: true,
    spawnGap: 60,
    want: function (u, ctx) {
      return !!ctx.target && ctx.d < this.range && !aliveGoliath(ctx.game, u);
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var p = u.body.position;
      var t = ctx.target;
      var r = this.goliathR || 90;
      var m = r + 20;

      var dir = (t && !t.dead) ? U.norm(U.sub(t.body.position, p)) : { x: 1, y: 0 };
      var gap = this.spawnGap === undefined ? 120 : this.spawnGap;
      var bx = U.clamp(p.x + dir.x * gap, A.x + m, A.x + A.w - m);
      var by = U.clamp(p.y + dir.y * gap, A.y + m, A.y + A.h - m);

      Ent.spawnDoll(g, {
        owner: u, team: u.team, skill: g.curCast || this,
        kind: 'goliath', name: '歌利亚',
        hp: this.goliathHp || 240, r: r,
        x: bx, y: by,
        from: { x: p.x, y: p.y },
        flyMs: 320,
        life: this.lifeMs || 5000,
        walk: this.walkSpeed || 70,
        bomb: {
          r: this.blastR === undefined ? 300 : this.blastR,
          dmg: this.dmg,
          knock: this.knock === undefined ? 0 : this.knock,
          color: this.color,
          halfOnDeath: this.halfOnDeath !== false
        },
        every: 0, dmg: 0, range: 0,
        color: this.color
      });

      g.bus.emit('goliathCast', {
        game: g, unit: u, x: bx, y: by, radius: r, color: this.color
      });
    }
  });
});
