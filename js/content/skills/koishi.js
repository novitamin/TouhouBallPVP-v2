/* =========================================================
 * js/content/skills/koishi.js — 古明地恋技能模板（模块 content/skills/koishi）
 * ---------------------------------------------------------
 * 已迁入：地底蔷薇（非唯一：每次施放一朵独立花墙，可多朵共存）。
 * 待迁入：本我解放。
 * ========================================================= */
TBP.define('content/skills/koishi', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 地底蔷薇：以对手为圆心长出蔷薇边界 ---
     全局非唯一改造（用户口径）：
       · 每次施放独立实例：去掉"场上已有一朵就不放"的全局门闩，可多朵并存
       · 逐朵独立约束：每朵各自把非己方单位保持在自己的内/外侧，按施放顺序依次推回
       · 伤害冷却全场共享：单位被任意一朵撞到后 every 毫秒内免疫所有花墙伤害
       · 对拥有者及其队友不生效；弹幕不受影响 */
  Registry.register({
    id: 'subterranean_rose',
    name: '地底蔷薇',
    desc: '以对手为圆心长出蔷薇边界（半径 = 他与最近墙面距离的 1.2~3 倍），除她与弹幕外谁都穿不过去',
    cd: 11000,
    cast: 480,
    range: 1500,
    dmg: 20,
    color: '#3f8dff',
    color2: '#0b1e55',
    mul: 3,                 /* 贴墙时的倍数上限 */
    mulCenter: 1.2,         /* 站在场地中央时的倍数下限 */
    minR: 90,
    life: 4000,
    fade: 420,
    grow: 380,
    every: 600,
    knock: 0,
    hitstop: 46,
    want: function (u, ctx) {
      return !!ctx.target && ctx.d < this.range;   /* 没有全局唯一门闩，射程够就能放 */
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var foe = ctx.target || u.target || g.nearestEnemy(u);
      var cx, cy;
      if (foe && foe.body) {
        cx = foe.body.position.x;
        cy = foe.body.position.y;
      } else {
        cx = A.x + A.w / 2;
        cy = A.y + A.h / 2;
      }

      /* 到最近一面墙的距离 → 贴墙放大倍数、靠中间收小（旧版同款公式） */
      var d = Math.min(cx - A.x, A.x + A.w - cx, cy - A.y, A.y + A.h - cy);
      d = Math.max(0, d);
      var dMax = Math.min(A.w, A.h) * 0.5;
      var mulEdge = this.mul === undefined ? 3 : this.mul;
      var mulMid = this.mulCenter === undefined ? 1.2 : this.mulCenter;
      var mul = mulEdge + (mulMid - mulEdge) * U.clamp(d / dMax, 0, 1);
      var r = Math.max(this.minR || 90, d * mul);

      var life = this.life === undefined ? 4000 : this.life;
      var fade = this.fade === undefined ? 420 : this.fade;

      Prims.spawnRose(g, {
        owner: u, team: u.team, skill: this,
        x: cx, y: cy, r: r,
        color: this.color,
        dmg: this.dmg,
        every: this.every === undefined ? 600 : this.every,
        knock: this.knock || 0,
        hitstop: this.hitstop === undefined ? 46 : this.hitstop,
        grow: this.grow === undefined ? 380 : this.grow,
        until: g.time + life,
        goneAt: g.time + life + fade
      });

      g.bus.emit('zone', {
        game: g, x: cx, y: cy, radius: Math.min(r, 520),
        color: this.color, label: '地底蔷薇'
      });
    }
  });

  /* --- 本我解放：撒出 12 颗爱心 → 隐去身形 2 秒 → 现身 → 再等 recallDelay 后爱心倒流回收 --- */
  Registry.register({
    id: 'self_release',
    name: '本我解放',
    desc: '撒出 12 颗爱心，随后隐去身形两秒；再现身两秒后爱心倒流回收，再打一遍',
    cd: 7000,
    cast: 300,
    range: 1400,
    dmg: 10,
    hits: 12,
    color: '#7bf05f',
    heartSpeed: 11,
    heartSlowAt: 260,
    heartSlowMs: 420,
    heartDrift: 3.2,
    heartBias: 0.65,
    heartArc: 90,
    driftPull: 0.3,
    heartTurnEvery: 500,
    heartR: 30,
    heartLife: 9000,
    heartKnock: 4,
    recallSpeed: 28,
    recallLife: 2600,
    recallDelay: 2000,
    veilMs: 2000,
    want: function (u, ctx) {
      return !u.veil && ctx.d < this.range;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var n = Math.max(1, this.hits || 12);
      var p0 = u.body.position;

      /* 撒开方向：按 heartBias 把大部分颗数集中到对手方向 ± heartArc 扇区，其余撒背面 */
      var bias = U.clamp(this.heartBias === undefined ? 0.65 : this.heartBias, 0, 1);
      var arcD = U.clamp(this.heartArc === undefined ? 90 : this.heartArc, 5, 180);
      var arc = arcD * Math.PI / 180;
      var foe = (ctx && ctx.target) || u.target || g.nearestEnemy(u);
      var aim = (foe && foe.body)
        ? Math.atan2(foe.body.position.y - p0.y, foe.body.position.x - p0.x)
        : g.rng.range(0, Math.PI * 2);
      var nFocus = Math.round(n * bias);
      var skill = g.curCast || this;

      for (var i = 0; i < n; i++) {
        var a;
        if (nFocus <= 0) {
          a = (i / n) * Math.PI * 2;
        } else if (i < nFocus) {
          a = aim + ((i + 0.5) / nFocus - 0.5) * 2 * arc;
        } else {
          var m = n - nFocus;
          a = aim + arc + (2 * Math.PI - 2 * arc) * ((i - nFocus + 0.5) / m);
        }
        a += g.rng.range(-0.07, 0.07);
        var rr = u.def.radius + 8 + g.rng.range(0, 26);
        Prims.spawnProjectile(g, {
          owner: u, team: u.team, target: null, skill: skill,
          x: p0.x + Math.cos(a) * rr,
          y: p0.y + Math.sin(a) * rr,
          vx: Math.cos(a) * (this.heartSpeed || 11),
          vy: Math.sin(a) * (this.heartSpeed || 11),
          speed: this.heartDrift || 3.2,
          r: this.heartR || 20,
          dmg: this.dmg,
          color: this.color,
          dmgColor: this.dmgColor,
          recallColor: this.recallColor,
          style: 'heart',
          tag: 'koishi_heart',
          knock: this.heartKnock === undefined ? 4 : this.heartKnock,
          pull: this.driftPull || 0,
          turnEvery: this.heartTurnEvery || 700,
          bounce: 2,
          hitLeft: 6,
          rearmMs: 1200,
          slowAt: this.heartSlowAt || 0,
          slowMs: this.heartSlowMs || 0,
          slowTo: this.heartDrift || 3.2,
          life: this.heartLife || 9000
        });
      }

      /* 隐身：不可被索敌、随机乱走；两段节奏（隐 2s → 现身 → 再等 recallDelay → 回收）
         一起挂在 veil 上交给 Game.unveil / recallNow 推进 */
      u.veil = {
        until: g.time + (this.veilMs || 2000),
        skill: skill,
        color: this.color,
        recallDelay: this.recallDelay === undefined ? 2000 : this.recallDelay,
        nextTurn: 0,
        head: null
      };
      g.bus.emit('veil', {
        game: g, unit: u, x: p0.x, y: p0.y, color: this.color, count: n
      });
    }
  });
});
