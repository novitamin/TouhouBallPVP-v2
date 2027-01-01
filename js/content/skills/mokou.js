/* =========================================================
 * js/content/skills/mokou.js — 藤原妹红技能模板（模块 content/skills/mokou）
 * ---------------------------------------------------------
 * 已迁入：凯风快晴（跃起砸地 + 延迟火柱）。
 * 待迁入：不死鸟（phoenix）。
 * ========================================================= */
TBP.define('content/skills/mokou', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 凯风快晴：跃到对手身前砸地（范围冲击），随后对手脚下整块炸起火墙 --- */
  Registry.register({
    id: 'mokou_kaifu',
    name: '凯风快晴',
    desc: '跃起砸向对手，落地造成伤害；随即地面炸开火墙，再造成一次伤害',
    cd: 7000,
    cast: 260,
    range: 780,
    dmg: 60,               /* 落地冲击 */
    dmgFire: 60,           /* 火墙 */
    knock: 16,
    airMs: 500,            /* 空中时长：0.5 秒后落地 */
    blastR: 150,           /* 落地冲击半径 */
    fireDelay: 240,        /* 落地到火起的延迟（给被砸的人一点时间往外爬） */
    fireHalfW: 200,        /* 火墙半宽 */
    fireHalfH: 150,        /* 火墙半高 */
    fireLife: 1500,        /* 火柱存续时长 */
    color: '#ff6a12',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var t = ctx.target;
      var src = t ? t.body.position : u.body.position;
      var pad = u.def.radius + 8;
      /* 火柱炸在对手脚下；她本人砸在对手身前一个身位，避免两个球完全重叠 */
      var aim = {
        x: U.clamp(src.x, A.x + pad, A.x + A.w - pad),
        y: U.clamp(src.y, A.y + pad, A.y + A.h - pad)
      };
      var dx = aim.x - u.body.position.x;
      var dy = aim.y - u.body.position.y;
      var dl = Math.sqrt(dx * dx + dy * dy) || 1;
      var stop = u.def.radius + (t ? t.def.radius : u.def.radius) + 10;
      var back = dl > stop ? (dl - stop) / dl : 0;
      var land = {
        x: u.body.position.x + dx * back,
        y: u.body.position.y + dy * back
      };
      u.face = aim.x >= u.body.position.x ? 1 : -1;

      Prims.jumpSlam(g, u, {
        land: land,
        fireAt: aim,
        airMs: this.airMs,
        blastR: this.blastR,
        dmg: this.dmg,
        knock: this.knock,
        dmgFire: this.dmgFire,
        fireDelay: this.fireDelay,
        fireHalfW: this.fireHalfW,
        fireHalfH: this.fireHalfH,
        fireLife: this.fireLife,
        color: this.color,
        dmgColor: this.dmgColor,
        skill: this
      });
    }
  });
});
