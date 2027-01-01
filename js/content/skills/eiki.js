/* =========================================================
 * js/content/skills/eiki.js — 四季映姬·亚玛萨那度技能模板（模块 content/skills/eiki）
 * ---------------------------------------------------------
 * 十王审判：开 4 秒审判期，期间受到的敌方伤害全部记账，到期一次性返还；
 * 净颇梨之镜：复制一个对手的镜像（继承当前血量与技能），立刻攻击对手，存续 3 秒。
 * 镜像用 Game.spawnSummon 建为 clone 单位：不参与胜负，会吃索敌、会被打死。
 * ========================================================= */
TBP.define('content/skills/eiki', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 十王审判：记账 → 到期返还（记账在 Game.applyDamage，返还见 Game.settleJudgement） --- */
  Registry.register({
    id: 'shiki_judgement',
    name: '十王审判',
    desc: '开 4 秒审判期：期间受到的伤害全部记账，到期一次性返还给对手',
    cd: 8000,
    cast: 200,
    range: 1600,
    dmg: 0,
    dur: 4000,
    cap: 0,
    hits: 1,
    color: '#7f6bd8',
    want: function (u) {
      return !u.judgement;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      u.judgement = {
        until: g.time + (this.dur || 4000),
        recorded: 0,
        skill: g.curCast || this,
        cap: this.cap || 0
      };
      g.bus.emit('judgeStart', {
        game: g, unit: u, x: u.body.position.x, y: u.body.position.y,
        color: this.color, dur: this.dur || 4000
      });
    }
  });

  /* 镜像不抄这三个：镜子会套娃、不死鸟是致死被动、恐怖回忆会再抽一次技能 */
  var MIRROR_SKIP = { shiki_mirror: 1, phoenix: 1, satori_recall: 1 };

  /* --- 净颇梨之镜：复制对手镜像 --- */
  Registry.register({
    id: 'shiki_mirror',
    name: '净颇梨之镜',
    desc: '复制一个对手的镜像（继承其血量与技能），立刻攻击对手，存在 3 秒',
    cd: 10000,
    cast: 300,
    range: 1600,
    dmg: 0,
    mirrorMs: 3000,
    mirrorT: 200,
    hits: 1,
    color: '#8f7bff',
    want: function (u, ctx) {
      var g = ctx.game;
      for (var i = 0; i < g.units.length; i++) {
        var o = g.units[i];
        if (!o.dead && o.mirror && o.mirrorOwner === u) return false;
      }
      return true;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      if (!t || t.dead) return;

      var src = t.def;

      /* 复制技能：浅拷贝保留 want/tick/start 等函数，数据字段一起带走 */
      var skills = (t.skills || []).map(function (inst) {
        var sd = inst && inst.def;
        if (!sd || !sd.id || MIRROR_SKIP[sd.id] || sd.enabled === false) return null;
        var c = {};
        for (var k in sd) {
          if (Object.prototype.hasOwnProperty.call(sd, k)) c[k] = sd[k];
        }
        return c;
      }).filter(Boolean);

      var def = {
        name: src.name,
        color: src.color,
        radius: src.radius,
        hp: Math.max(1, Math.round(t.hp)),      /* 继承对手当前血量 */
        atk: src.atk,
        basic: src.basic,
        speed: src.speed,
        turn: src.turn,
        img: src.img,
        imgScale: src.imgScale,
        imgFacing: src.imgFacing,
        dmgColor: src.dmgColor,
        ai: src.ai || { style: 'melee' },
        skills: skills,
        clone: true,
        mirror: true,
        summonMs: this.mirrorMs || 3000,
        skillT: this.mirrorT || 200
      };

      var dir = U.norm(U.sub(t.body.position, u.body.position));
      var dist = u.def.radius * 2.4;
      var m = g.spawnSummon(u, def,
        u.body.position.x + dir.x * dist,
        u.body.position.y + dir.y * dist);
      m.mirror = true;
      m.mirrorOwner = u;
      m.mirrorOf = t;

      g.bus.emit('mirror', {
        game: g, unit: m, x: m.body.position.x, y: m.body.position.y,
        color: this.color, radius: m.def.radius
      });
    }
  });
});
