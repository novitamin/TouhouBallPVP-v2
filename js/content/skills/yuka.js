/* =========================================================
 * js/content/skills/yuka.js — 风见幽香技能模板（模块 content/skills/yuka）
 * ---------------------------------------------------------
 * 已迁入：双重魔炮（本体 + 分身交叉魔炮）、花鸟风月（铺花轨迹：回血 / 掉血 / 减速 / 可被打掉）。
 * ========================================================= */
TBP.define('content/skills/yuka', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 双重魔炮：前摇中在对手侧后方摆好分身；到点本体与分身同时朝对手位置各打一道光束 --- */
  Registry.register({
    id: 'dual_spark',
    name: '双重魔炮',
    desc: '召唤分身蓄力 1 秒，本体与分身同时朝对手位置交叉发射魔炮，每发造成伤害 + 大击退',
    cd: 10000,
    cast: 1000,
    range: 1100,
    dmg: 100,
    echoGap: 300,          /* 分身离对手多远 */
    echoAngle: 42,         /* 分身偏离「本体→对手」的角度（度） */
    echoMs: 520,
    beamLen: 1300,
    beamW: 130,
    knock: 18,
    knockMs: 480,
    color: '#ffe14a',
    want: function (u, ctx) { return ctx.d < this.range; },

    onCast: function (u, ctx) {
      var g = ctx.game, A = g.arena;
      var p = u.body.position;
      var t = ctx.target;
      var tp = t && !t.dead ? t.body.position : { x: p.x + 1, y: p.y };
      var d = U.norm(U.sub(tp, p));
      if (U.len(d) < 0.1) d = { x: 1, y: 0 };

      /* 分身站在对手侧后方：沿「本体→对手」再偏开 echoAngle 度，
         两侧候选里挑被墙夹得最少的那个，保证两发光束在对手身上交叉成 X */
      var gap = this.echoGap === undefined ? 300 : this.echoGap;
      var ang = (this.echoAngle === undefined ? 42 : this.echoAngle) * Math.PI / 180;
      var cs = Math.cos(ang), sn = Math.sin(ang);
      var best = null;
      for (var s = -1; s <= 1; s += 2) {
        var rx = tp.x + (d.x * cs - d.y * sn * s) * gap;
        var ry = tp.y + (d.y * cs + d.x * sn * s) * gap;
        var bx = U.clamp(rx, A.x + 64, A.x + A.w - 64);
        var by = U.clamp(ry, A.y + 64, A.y + A.h - 64);
        var off = (rx - bx) * (rx - bx) + (ry - by) * (ry - by);
        if (!best || off < best.off) best = { x: bx, y: by, off: off };
      }
      u._dualEcho = { x: best.x, y: best.y };
      g.bus.emit('echo', { game: g, unit: u, x: best.x, y: best.y, color: this.color, skill: this });
    },

    start: function (u, ctx) {
      var g = ctx.game;
      var p = u.body.position;
      var t = ctx.target;
      var tp = t && !t.dead ? t.body.position : { x: p.x + 1, y: p.y };
      var e = u._dualEcho;

      /* 两个开火点：本体 + 分身（分身意外缺失时退化为单发） */
      var froms = [p];
      if (e) froms.push({ x: e.x, y: e.y });
      for (var i = 0; i < froms.length; i++) {
        var f = froms[i];
        var dx = tp.x - f.x, dy = tp.y - f.y;
        var l = Math.sqrt(dx * dx + dy * dy) || 1;
        var dir = { x: dx / l, y: dy / l };
        var mz = u.def.radius + 26;
        Prims.beam(g, u, dir, this.beamLen || 1300, this.beamW || 130, this.dmg, {
          skill: this, color: this.color, dmgColor: this.dmgColor, knock: this.knock,
          from: { x: f.x + dir.x * mz, y: f.y + dir.y * mz },
          hitstop: 110
        });
      }
      /* 交叉点（对手所在处）额外炸一圈 */
      g.bus.emit('zone', { game: g, x: tp.x, y: tp.y, radius: 210, color: this.color });
      u._dualEcho = null;
    }
  });

  /* --- 花鸟风月：施放后在轨迹上铺向日葵（开花后每秒：己方回血、敌人掉血并减速） --- */
  Registry.register({
    id: 'flower_field',
    name: '花鸟风月',
    desc: '接下来 4 秒，幽香走过的轨迹上会长出向日葵；每朵最长 4 秒，幽香在花中回血、对手掉血并被减速；花可以被弹幕、近战和范围伤害打掉',
    cd: 8000,
    cast: 400,
    range: 1600,        /* 自身铺场，不需要够得着对手 */
    dmg: 10,
    color: '#ffd23e',
    trailMs: 4000,      /* 铺花窗口 */
    trailGap: 120,      /* 走多远长一朵 */
    trailMax: 14,       /* 同时最多几朵（0 = 不限） */
    bloomMs: 500,       /* 长出到开花 */
    lifeMs: 4000,       /* 从长出算起的总寿命 */
    fadeMs: 400,        /* 枯萎淡出 */
    flowerHp: 50,       /* 每朵花的血量 */
    flowerR: 34,        /* 每朵花的判定 / 视觉半径 */
    effectR: 60,        /* 每朵花周围生效范围 */
    every: 1000,        /* 回血 / 掉血结算间隔 */
    heal: 10,
    slowMul: 0.5,
    slowMs: 160,
    color2: '#ff8fb0',
    want: function () { return true; },
    start: function (u, ctx) {
      var g = ctx.game;
      var p = u.body.position;

      /* 起手先长一朵：不然「接下来几秒」里要等走出第一步才看见花 */
      var first = Prims.spawnFlower(g, {
        owner: u, team: u.team, skill: this,
        x: p.x, y: p.y,
        flowerHp: this.flowerHp, flowerR: this.flowerR,
        bloomMs: this.bloomMs, lifeMs: this.lifeMs, fadeMs: this.fadeMs,
        every: this.every, heal: this.heal, dmg: this.dmg,
        effectR: this.effectR, slowMul: this.slowMul, slowMs: this.slowMs,
        color: this.color, color2: this.color2, dmgColor: this.dmgColor
      });

      /* 铺花窗口挂在单位上：剩余毫秒递减（时停时冻结），lastX/Y 记上一朵位置 */
      u.flowerTrail = {
        left: this.trailMs,
        gap: this.trailGap,
        max: this.trailMax,
        lastX: first.x,
        lastY: first.y,
        skill: this,
        flowerHp: this.flowerHp, flowerR: this.flowerR,
        bloomMs: this.bloomMs, lifeMs: this.lifeMs, fadeMs: this.fadeMs,
        every: this.every, heal: this.heal, dmg: this.dmg,
        effectR: this.effectR, slowMul: this.slowMul, slowMs: this.slowMs,
        color: this.color, color2: this.color2, dmgColor: this.dmgColor
      };
      g.bus.emit('flowerGrow', { game: g, flower: first });
    }
  });
});
