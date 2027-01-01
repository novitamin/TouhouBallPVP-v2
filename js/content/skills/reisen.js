/* =========================================================
 * js/content/skills/reisen.js — 铃仙·优昙华院·因幡技能模板（模块 content/skills/reisen）
 * ---------------------------------------------------------
 * 狂视调律：创造虚影（第二枪口），本体射追踪弹、分身射直线弹，各一对同线先后出膛；
 * 幻胧月睨：被动——对手每受一次来自铃仙的伤害就叠一层疯狂
 *   （每层 +madDmgMul 伤害并每 madTickMs 掉 madTickDmg×层数 血，叠层钩子在 Game.applyDamage）。
 * ========================================================= */
TBP.define('content/skills/reisen', ['core/skill-registry', 'core/skill-primitives', 'core/skill-entities', 'core/math'],
function (Registry, Prims, Ent, U) {
  'use strict';

  Registry.register({
    id: 'visionary_tuning',
    name: '狂视调律',
    desc: '创造出一个分身：本体射追踪弹、分身射直线弹，各一对、同一条线上先后出膛，每颗 20 伤害',
    cd: 6000,
    cast: 320,
    range: 900,
    dmg: 20,
    hits: 2,
    color: '#ff2e63',
    speed: 13.5,
    bulletR: 20,
    burstMs: 130,
    homing: 0.08,
    echoGap: 210,
    echoMs: 460,
    life: 2600,
    want: function (u, ctx) { return ctx.d < this.range; },

    /* 虚影站位：朝垂直于弹道方向平移 echoGap，两侧都试、取被边框挤掉最少的那边 */
    echoSpot: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var p = u.body.position;
      var t = ctx && ctx.target;
      var tp = t && !t.dead ? t.body.position : { x: p.x + 1, y: p.y };
      var d = U.norm(U.sub(tp, p));
      if (U.len(d) < 0.1) d = { x: 1, y: 0 };
      var gap = this.echoGap === undefined ? 210 : this.echoGap;
      var px = -d.y, py = d.x;
      var best = null;
      for (var s = -1; s <= 1; s += 2) {
        var rx = p.x + px * gap * s;
        var ry = p.y + py * gap * s;
        var bx = U.clamp(rx, A.x + 64, A.x + A.w - 64);
        var by = U.clamp(ry, A.y + 64, A.y + A.h - 64);
        var off = (rx - bx) * (rx - bx) + (ry - by) * (ry - by);
        if (!best || off < best.off) best = { x: bx, y: by, off: off };
      }
      return best;
    },

    onCast: function (u, ctx) {
      var g = ctx.game;
      var p = u.body.position;
      var spot = this.echoSpot(u, ctx);
      var life = (this.cast || 320) + (this.echoMs || 460) + 600;
      var e = Ent.spawnEcho(g, {
        owner: u, inst: g.curCast || this,
        x: spot.x, y: spot.y, r: u.def.radius,
        color: this.color, life: life, fadeMs: 300,
        face: spot.x <= p.x ? 1 : -1
      });
      u.tuneEcho = e;
      g.bus.emit('echo', {
        game: g, unit: u, x: spot.x, y: spot.y, color: this.color, radius: u.def.radius
      });
    },

    tick: function (u, ms, ctx) {
      var e = u.tuneEcho;
      if (!e || e.dead) return;
      var cast0 = this.cast || 320;
      var k = u.casting ? U.clamp(1 - u.casting.remain / cast0, 0, 1) : 1;
      e.charge = k;
    },

    start: function (u, ctx) {
      var g = ctx.game;
      var p = u.body.position;
      var t = ctx.target;
      var tp = t && !t.dead ? t.body.position : { x: p.x + 1, y: p.y };
      var e = u.tuneEcho;

      var N = Math.max(1, this.hits | 0);
      var spd = this.speed === undefined ? 13.5 : this.speed;
      var br = this.bulletR === undefined ? 20 : this.bulletR;
      var gapMs = this.burstMs === undefined ? 130 : this.burstMs;
      var homing = this.homing === undefined ? 0.08 : this.homing;
      var muzzle = u.def.radius + 12;
      var skill = g.curCast || this;

      /* 两处枪口各自算一次弹道，再沿这条线按 gapMs 依次出膛（同一线上先后出膛） */
      var froms = [{ x: p.x, y: p.y, fixed: false }];
      if (e && !e.dead) froms.push({ x: e.x, y: e.y, fixed: true });

      for (var i = 0; i < froms.length; i++) {
        var f = froms[i];
        var dx = tp.x - f.x, dy = tp.y - f.y;
        var ang = Math.atan2(dy, dx);
        var vx = Math.cos(ang) * spd;
        var vy = Math.sin(ang) * spd;
        var mx = f.x + Math.cos(ang) * muzzle;
        var my = f.y + Math.sin(ang) * muzzle;
        var hmg = f.fixed ? 0 : homing;

        for (var k = 0; k < N; k++) {
          Prims.spawnProjectile(g, {
            owner: u, team: u.team, target: t, skill: skill,
            x: mx, y: my,
            vx: vx, vy: vy, ang: ang,
            speed: spd, homing: hmg,
            r: br, dmg: this.dmg,
            color: this.color, dmgColor: this.dmgColor,
            style: 'bullet',
            life: this.life || 2600, knock: 5,
            noRetarget: true,
            delay: k * gapMs
          });
        }
        g.bus.emit('tuneMuzzle', {
          game: g, unit: u, x: mx, y: my, color: this.color
        });
      }

      if (e && !e.dead) {
        e.fired = true;
        e.life = e.t + (this.echoMs || 460);
        e.fadeMs = 300;
        e.charge = 1;
      }
      u.tuneEcho = null;
    }
  });

  /* --- 幻胧月睨：被动（参数供 Game.applyDamage 的疯狂钩子读取） --- */
  Registry.register({
    id: 'lunatic_red_eyes',
    name: '幻胧月睨',
    desc: '被动：对手每受到一次来自铃仙的伤害就叠一层疯狂。每层 +5% 伤害（加在对手身上），每 0.5 秒扣 5 血',
    cd: 0,
    cast: 0,
    range: 0,
    dmg: 0,
    hits: 1,
    passive: true,
    color: '#c2185b',
    madMax: 10,
    madDmgMul: 0.05,
    madTickMs: 500,
    madTickDmg: 5,
    want: function () { return false; }
  });
});
