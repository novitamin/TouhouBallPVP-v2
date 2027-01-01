/* =========================================================
 * js/content/skills/reimu.js — 博丽灵梦技能模板（模块 content/skills/reimu）
 * ---------------------------------------------------------
 * 只登记模板与逻辑；数值（cd / dmg / cast / range / color）由
 * characters-data.js 覆盖，调参走编辑数据，不用改这里。
 * 模板里所有随机都走 ctx.game.rng（逻辑随机流）。
 * ========================================================= */
TBP.define('content/skills/reimu', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 阴阳玉：追踪弹 --- */
  Registry.register({
    id: 'yin_yang',
    name: '阴阳玉',
    desc: '掷出追踪的阴阳玉',
    cd: 4000,
    cast: 300,
    range: 620,
    dmg: 50,
    color: '#ff5f63',
    want: function (u, ctx) { return ctx.d < this.range && ctx.d > 130; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      Prims.spawnProjectile(g, {
        owner: u, team: u.team, target: t, skill: this,
        x: u.body.position.x + dir.x * (u.def.radius + 18),
        y: u.body.position.y + dir.y * (u.def.radius + 18),
        vx: dir.x * 13.5, vy: dir.y * 13.5,
        speed: 17.25, homing: 0.075,
        r: 28, dmg: this.dmg, color: this.color, dmgColor: this.dmgColor,
        life: 2400, knock: 9, style: 'taiji'
      });
    }
  });

  /* --- 梦想封印：高速突进，撞上就炸 --- */
  Registry.register({
    id: 'dream_seal',
    name: '梦想封印',
    desc: '高速突进，撞上就炸',
    cd: 5000,
    cast: 220,
    range: 560,
    dmg: 70,
    color: '#ffd166',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      Prims.dash(ctx.game, u, dir, 26, 420, this.dmg, {
        skill: this, color: this.color, dmgColor: this.dmgColor, knock: 13
      });
    }
  });
});
