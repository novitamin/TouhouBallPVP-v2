/* =========================================================
 * js/content/skills/kaguya.js — 蓬莱山辉夜技能模板（模块 content/skills/kaguya）
 * ---------------------------------------------------------
 * 神宝难题：依「血量 + 距离」切换神宝（金刚石 / 火蜥蜴盾 / 龙玉 / 玉枝，残血追加生命泉）；
 * 永夜归返：血量回到 rewindMs 之前（严格还原，血量历史由 Skills 每帧记录在技能实例上）。
 * ========================================================= */
TBP.define('content/skills/kaguya', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  Registry.register({
    id: 'kaguya_treasure',
    name: '神宝难题',
    desc: '依血量与距离切换神宝：近战火蜥蜴盾 / 金刚石，远程龙玉 / 玉枝，残血固定追加生命泉',
    cd: 8000,
    cast: 300,
    range: 1600,
    dmg: 20,
    color: '#f08fc0',
    nearDist: 380,
    lowHp: 200,
    midHp: 500,
    diamondMs: 3000,
    diamondGuard: 0.7,
    shieldDmg: 80,
    shieldR: 240,
    shieldKnock: 30,
    dragonDmg: 20,
    dragonCount: 5,
    dragonHoming: 0.09,
    dragonSpeed: 9,
    dragonLife: 3200,
    dragonR: 30,
    branchDmg: 50,
    branchCount: 5,
    branchLife: 4000,
    branchSpeed: 8,
    branchSlowTo: 1.2,
    branchR: 38,
    healAmt: 100,

    want: function (u, ctx) {
      return !!ctx.target && !ctx.target.dead;
    },

    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      if (!t || t.dead) return;

      var skill = g.curCast || this;
      var p = u.body.position;
      var nearDist = this.nearDist === undefined ? 380 : this.nearDist;
      var lowHp = this.lowHp === undefined ? 200 : this.lowHp;
      var midHp = this.midHp === undefined ? 500 : this.midHp;
      var near = ctx.d < nearDist;
      var hp = u.hp;
      var low = hp < lowHp;

      var self = this;
      function spring() {
        g.heal(u, self.healAmt === undefined ? 100 : self.healAmt);
        g.bus.emit('healSpring', {
          game: g, unit: u, x: p.x, y: p.y, color: '#7fe08a'
        });
      }

      /* ① 近 & 残血：佛体金刚石（减伤）+ 生命泉 */
      if (near && low) {
        for (var si = u.status.length - 1; si >= 0; si--) {
          if (u.status[si].id === 'kaguya_diamond') u.status.splice(si, 1);
        }
        g.addStatus(u, {
          id: 'kaguya_diamond',
          ms: this.diamondMs === undefined ? 3000 : this.diamondMs,
          guardMul: this.diamondGuard === undefined ? 0.7 : this.diamondGuard,
          color: '#9fe6ff'
        });
        g.bus.emit('treasure', {
          game: g, unit: u, x: p.x, y: p.y, label: '佛体金刚石', color: '#9fe6ff', kind: 'diamond'
        });
        spring();
        return;
      }

      /* ② 近 & 血够：火蜥蜴之盾（范围爆发 + 击退） */
      if (near) {
        var R = this.shieldR === undefined ? 240 : this.shieldR;
        var sdmg = this.shieldDmg === undefined ? 80 : this.shieldDmg;
        var knock = this.shieldKnock === undefined ? 30 : this.shieldKnock;
        var hl = g.hittables();
        for (var hi = 0; hi < hl.length; hi++) {
          var e = hl[hi];
          if (!e || e.dead || e.team === u.team) continue;
          if (U.dist(e.body.position, p) > R + e.def.radius) continue;
          g.applyDamage(u, e, sdmg, {
            kind: 'skill', skill: skill, knock: knock,
            color: '#ff7a3c', dmgColor: '#ffb37a', hitstop: 90
          });
        }
        g.bus.emit('treasure', {
          game: g, unit: u, x: p.x, y: p.y, radius: R,
          label: '火蜥蜴之盾', color: '#ff9a55', kind: 'shield'
        });
        return;
      }

      /* ③ 远 & 低血 / 中血：耀眼的龙玉（五发并列追踪弹） */
      if (hp <= midHp) {
        var n = Math.max(1, (this.dragonCount === undefined ? 5 : this.dragonCount) | 0);
        var ddmg = this.dragonDmg === undefined ? 20 : this.dragonDmg;
        var base = Math.atan2(t.body.position.y - p.y, t.body.position.x - p.x);
        var lat = 76;
        for (var di = 0; di < n; di++) {
          var off = (di - (n - 1) / 2) * lat;
          var dx = Math.cos(base), dy = Math.sin(base);
          Prims.spawnProjectile(g, {
            owner: u, team: u.team, target: t, skill: skill,
            x: p.x + dx * (u.def.radius + 12) - dy * off,
            y: p.y + dy * (u.def.radius + 12) + dx * off,
            vx: dx * (this.dragonSpeed || 9),
            vy: dy * (this.dragonSpeed || 9),
            speed: this.dragonSpeed || 9,
            homing: this.dragonHoming === undefined ? 0.09 : this.dragonHoming,
            r: this.dragonR === undefined ? 30 : this.dragonR,
            dmg: ddmg, color: '#ffe066', dmgColor: '#fff3b0',
            style: 'orb', life: this.dragonLife || 3200, knock: 5
          });
        }
        g.bus.emit('treasure', {
          game: g, unit: u, x: p.x, y: p.y,
          label: '耀眼的龙玉', color: '#ffe066', kind: 'dragon'
        });
        if (low) spring();
        return;
      }

      /* ④ 远 & 高血：蓬莱的玉枝（七彩散弹 → 减速漂流） */
      var bn = Math.max(1, (this.branchCount === undefined ? 5 : this.branchCount) | 0);
      var bdmg = this.branchDmg === undefined ? 50 : this.branchDmg;
      var bcols = ['#ff5f7a', '#ffb03a', '#ffe95c', '#5ce1a0', '#6aa8ff'];
      var bb = Math.atan2(t.body.position.y - p.y, t.body.position.x - p.x);
      for (var bi = 0; bi < bn; bi++) {
        var a2 = bb + (bi - (bn - 1) / 2) * 0.24;
        Prims.spawnProjectile(g, {
          owner: u, team: u.team, target: t, skill: skill,
          x: p.x + Math.cos(a2) * (u.def.radius + 12),
          y: p.y + Math.sin(a2) * (u.def.radius + 12),
          vx: Math.cos(a2) * (this.branchSpeed || 8),
          vy: Math.sin(a2) * (this.branchSpeed || 8),
          speed: this.branchSpeed || 8,
          r: this.branchR === undefined ? 38 : this.branchR,
          dmg: bdmg,
          color: bcols[bi % bcols.length],
          dmgColor: bcols[bi % bcols.length],
          style: 'orb', life: this.branchLife || 4000, knock: 6,
          slowAt: 300, slowMs: 800,
          slowTo: this.branchSlowTo === undefined ? 1.2 : this.branchSlowTo,
          turnEvery: 900
        });
      }
      g.bus.emit('treasure', {
        game: g, unit: u, x: p.x, y: p.y,
        label: '蓬莱的玉枝', color: '#ffb8dc', kind: 'branch'
      });
      if (low) spring();
    }
  });

  /* --- 永夜归返：回到 rewindMs 之前的血量（严格还原） --- */
  Registry.register({
    id: 'kaguya_return',
    name: '永夜归返',
    desc: '血量回到 4 秒前，严格还原；血条上的淡白段标出会补到 / 掉到哪',
    cd: 10000,
    cast: 200,
    range: 1600,
    dmg: 0,
    color: '#eaf4ff',
    rewindMs: 4000,
    hpTrackMs: 100,
    want: function () { return true; },
    start: function (u, ctx) {
      var g = ctx.game;
      var inst = g.curCast;
      var ago = this.rewindMs === undefined ? 4000 : this.rewindMs;
      var p = u.body.position;

      var target = g.hpHistAt(inst, ago);
      if (target === null || target === undefined) target = u.hp;
      target = U.clamp(Math.round(target), 1, u.hpMax);

      var diff = target - u.hp;
      u.hp = target;
      g.bus.emit('rewind', {
        game: g, unit: u, x: p.x, y: p.y, diff: diff, color: this.color
      });
    }
  });
});
