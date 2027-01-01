/* =========================================================
 * js/content/skills/sanae.js — 东风谷早苗技能模板（模块 content/skills/sanae）
 * ---------------------------------------------------------
 * 摩西开海：立起一条竖光波，向左右推开两道海浪（竖墙原语 core/skill-entities）；
 * 暴乱神签：依次扔出三张御神签，炸开时按档位结算（伤害/自伤/回血/破防/自减速），
 *           三签同卦追加一次事件（三大吉追加伤害 / 三大凶自伤 + 对手回血）。
 * ========================================================= */
TBP.define('content/skills/sanae', ['core/skill-registry', 'core/skill-primitives', 'core/skill-entities', 'core/math'],
function (Registry, Prims, Ent, U) {
  'use strict';

  /* --- 摩西开海：光柱（一次判定）+ 左右两道海浪（共用一份命中表） --- */
  Registry.register({
    id: 'moses_split',
    name: '摩西开海',
    desc: '立起一条竖光波，向左右推开两道海浪',
    cd: 7000,
    cast: 450,
    range: 900,
    dmg: 80,
    color: '#7fe0ff',
    pillarW: 46,
    pillarMs: 600,
    surgeW: 60,
    surgeSpeed: 0.62,
    knock: 14,
    wavePad: 90,
    waveHold: 320,
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var x0 = u.body.position.x;
      var dmg = this.dmg;
      var def = this;
      var skill = g.curCast || this;

      /* ① 光波：贯通擂台高度的一条竖墙，判定一次性 */
      Ent.spawnSurge(g, {
        owner: u, team: u.team, skill: skill,
        x: x0, dir: 0,
        width: this.pillarW,
        speed: 0, dmg: dmg, knock: 0,
        color: this.color, dmgColor: this.dmgColor,
        life: this.pillarMs
      });

      /* ② 海浪：从同一条线向左右推到边界；两道共用一份 hitList（线上的人只被浪打一次） */
      var speed = this.surgeSpeed || 0.62;
      var pad = this.wavePad || 0;
      var w = this.surgeW || 60;
      var shared = [];
      var lip = (this.pillarW || 46) * 0.55;
      [-1, 1].forEach(function (dir) {
        var span = dir > 0 ? (A.x + A.w - x0) : (x0 - A.x);
        Ent.spawnSurge(g, {
          owner: u, team: u.team, skill: skill,
          x: x0 + dir * lip, dir: dir,
          width: w, speed: speed, dmg: dmg,
          knock: def.knock,
          color: def.color, dmgColor: def.dmgColor,
          hitList: shared,
          hold: def.waveHold,
          life: Math.round((span + w) / speed) + pad
        });
      });

      g.bus.emit('mosesCast', {
        game: g, unit: u, x: x0, y: u.body.position.y, color: this.color
      });
    }
  });

  /* --- 暴乱神签 --- */
  var OMIKUJI = [
    { name: '大吉', color: '#ff8a1e', p: 10, dmg: 100, self: 0, heal: 0, vuln: 1.3, slow: 1 },
    { name: '吉', color: '#ffd23c', p: 20, dmg: 60, self: 0, heal: 0, vuln: 1, slow: 1 },
    { name: '中吉', color: '#ffffff', p: 30, dmg: 30, self: 0, heal: 20, vuln: 1, slow: 1 },
    { name: '凶', color: '#e63b2e', p: 25, dmg: 15, self: 15, heal: 0, vuln: 1, slow: 1 },
    { name: '大凶', color: '#a01319', p: 15, dmg: 0, self: 40, heal: 0, vuln: 1, slow: 0.5 }
  ];

  /* 按权重抽一档（帧内归一；概率全 0 时取第 0 档） */
  function rollTier(g, table) {
    var sum = 0, i;
    for (i = 0; i < table.length; i++) sum += Math.max(0, table[i].p || 0);
    if (sum <= 0) return 0;
    var r = g.rng.next() * sum;
    for (i = 0; i < table.length; i++) {
      r -= Math.max(0, table[i].p || 0);
      if (r <= 0) return i;
    }
    return table.length - 1;
  }

  function clearStatus(u, id) {
    for (var i = u.status.length - 1; i >= 0; i--) {
      if (u.status[i].id === id) u.status.splice(i, 1);
    }
  }

  function settleSlip(g, def, slip, u, tgt, tier, table) {
    var dmg = tier.dmg || 0;
    var self = tier.self || 0;
    var heal = tier.heal || 0;
    var alive = tgt && !tgt.dead;

    if (dmg > 0 && alive) {
      g.applyDamage(u, tgt, dmg, {
        kind: 'skill', color: tier.color, dmgColor: tier.color,
        skill: slip.skill, hitstop: 62
      });
      /* 破防：刷新不叠层 */
      if ((tier.vuln || 1) !== 1 && !tgt.dead) {
        clearStatus(tgt, 'vuln');
        g.addStatus(tgt, { id: 'vuln', ms: def.vulnMs || 3000, vulnMul: tier.vuln });
      }
    }
    if (heal > 0) g.heal(u, heal, { color: tier.color });
    if (self > 0) {
      g.applyDamage(u, u, self, {
        kind: 'skill', raw: true, color: tier.color, dmgColor: tier.color,
        skill: slip.skill, hitstop: 30
      });
    }
    /* 大凶：自身减速（刷新不叠层） */
    if ((tier.slow || 1) !== 1) {
      clearStatus(u, 'slip_slow');
      g.addStatus(u, { id: 'slip_slow', ms: def.slowMs || 2000, spdMul: tier.slow });
    }

    g.bus.emit('omikujiBurst', {
      game: g, unit: u, x: slip.x, y: slip.y,
      color: tier.color, label: tier.name, index: slip.index, tier: slip.tier
    });

    var st = u._omi;
    if (st) {
      st.left -= 1;
      if (st.left <= 0) {
        u._omi = null;
        tripleCheck(g, def, u, tgt, st.idx, slip.skill, table);
      }
    }
  }

  /* 三签同卦：只有全大吉 / 全大凶有追加结算 */
  function tripleCheck(g, def, u, tgt, idx, skill, table) {
    if (idx.length !== 3) return;
    if (!(idx[0] === idx[1] && idx[1] === idx[2])) return;
    var top = idx[0] === 0;
    var bot = idx[0] === table.length - 1;
    var tc = (table[idx[0]] && table[idx[0]].color) || (top ? '#ff8a1e' : '#a01319');

    g.bus.emit('omikujiTriple', {
      game: g, unit: u, x: u.body.position.x, y: u.body.position.y,
      color: tc, top: top, bot: bot, skill: skill || null
    });
    if (!top && !bot) return;

    if (top && tgt && !tgt.dead) {
      g.applyDamage(u, tgt, def.tripleDmg || 0, {
        kind: 'skill', color: tc, dmgColor: tc, skill: skill || null, hitstop: 96
      });
    } else if (bot) {
      g.applyDamage(u, u, def.tripleSelf || 0, {
        kind: 'skill', raw: true, color: tc, dmgColor: tc, skill: skill || null, hitstop: 60
      });
      if (tgt && !tgt.dead) g.heal(tgt, def.tripleHeal || 0, { color: tc });
    }
  }

  Registry.register({
    id: 'sanae_omikuji',
    name: '暴乱神签',
    desc: '依次朝天扔出三张御神签，每张炸成一朵写着吉凶的烟花',
    cd: 8000,
    cast: 700,
    range: 900,
    dmg: 0,
    slip: OMIKUJI,
    slipCount: 3,
    throwGap: 300,
    flyMs: 380,
    holdMs: 220,
    burstUp: 380,
    burstSpread: 150,
    vulnMs: 3000,
    slowMs: 2000,
    tripleDmg: 150,
    tripleSelf: 80,
    tripleHeal: 100,
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var def = this;
      var skill = g.curCast || this;
      var tgt = ctx.target || g.enemyOf(u.team, u.body.position.x, u.body.position.y);
      var p0 = u.body.position;
      var table = (this.slip && this.slip.length) ? this.slip : OMIKUJI;
      var n = U.clamp(this.slipCount || 3, 1, 6) | 0;
      var up = this.burstUp === undefined ? 300 : this.burstUp;
      var spread = this.burstSpread === undefined ? 110 : this.burstSpread;
      var gap = this.throwGap === undefined ? 300 : this.throwGap;

      /* 档位在出手那一瞬全部抽完（三签同卦才能判） */
      var idx = [];
      for (var i = 0; i < n; i++) idx.push(rollTier(g, table));
      u._omi = { idx: idx.slice(), left: n, tgt: tgt };

      for (var k = 0; k < n; k++) {
        var tier = table[idx[k]] || table[0];
        var t01 = n <= 1 ? 0.5 : k / (n - 1);
        var off = (t01 - 0.5) * 2;
        var bx = p0.x + off * spread + g.rng.range(-12, 12);
        var by = p0.y - up + g.rng.range(-22, 22) + Math.abs(off) * 46;
        bx = U.clamp(bx, A.x + 100, A.x + A.w - 100);
        by = U.clamp(by, A.y + 120, A.y + A.h - 120);

        (function (tierNow, bxNow, byNow, kNow) {
          Ent.spawnSlip(g, {
            owner: u, team: u.team, skill: skill,
            from: p0, x: bxNow, y: byNow,
            tier: idx[kNow], label: tierNow.name, color: tierNow.color,
            index: kNow,
            delay: kNow * gap,
            fly: this.flyMs, hold: this.holdMs,
            settle: function (slip) {
              settleSlip(g, def, slip, u, tgt, tierNow, table);
            }
          });
        }).call(this, tier, bx, by, k);
      }

      g.bus.emit('omikujiCast', {
        game: g, unit: u, x: p0.x, y: p0.y, color: this.color, count: n
      });
    }
  });
});
