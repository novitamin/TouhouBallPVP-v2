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
});
