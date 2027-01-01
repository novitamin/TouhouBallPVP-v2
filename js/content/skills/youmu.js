/* =========================================================
 * js/content/skills/youmu.js — 魂魄妖梦技能模板（模块 content/skills/youmu）
 * ---------------------------------------------------------
 * 已迁入：瞬步斩（穿透突进：路径上所有敌人各吃一次，不停车）。
 * 待迁入：十字斩。
 * ========================================================= */
TBP.define('content/skills/youmu', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 瞬步斩：穿透突进，撞到不停 --- */
  Registry.register({
    id: 'youmu_rush',
    name: '瞬步斩',
    desc: '化作残影高速突进，对途径的所有敌人造成伤害（穿透不停车）',
    cd: 5000,
    cast: 0,                /* 瞬发：刀起人已走 */
    range: 520,
    dmg: 80,
    power: 30,              /* 冲刺初速 */
    dur: 320,               /* 冲刺时长 ms */
    knock: 12,
    color: '#8ef0b6',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, u.body.position)) : { x: 1, y: 0 };
      Prims.dash(ctx.game, u, dir, this.power || 30, this.dur || 320, this.dmg, {
        skill: this, color: this.color, dmgColor: this.dmgColor,
        knock: this.knock || 12, through: true
      });
    }
  });

  /* --- 十字斩：锁定敌人，红刀先落、白刀随后，各结算一段伤害 --- */
  Registry.register({
    id: 'cross_slash',
    name: '十字斩',
    desc: '锁定敌人，切出红色、白色两道十字交叉的刀光，每刀一段伤害',
    cd: 10000,
    cast: 300,
    range: 700,
    dmg: 60,
    hits: 2,
    armLen: 320,            /* 刀光半长 */
    slashWidth: 96,         /* 刀光判定宽度 */
    slashGap: 170,          /* 红刀与白刀间隔 ms */
    slashLife: 340,
    knock: 8,
    color: '#ff4d5e',
    want: function (u, ctx) { return ctx.d < this.range; },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      if (!t || t.dead) return;
      var self = this;
      /* 红刀纵切先落（delay 0），白刀横切随后（slashGap）；中心锁定目标跟着走 */
      [[Math.PI / 2, 0, this.color], [0, this.slashGap, '#f2f6ff']].forEach(function (cfg) {
        Prims.spawnSlash(g, {
          owner: u, team: u.team, skill: self, target: t,
          x: t.body.position.x, y: t.body.position.y,
          ang: cfg[0], delay: cfg[1],
          dmg: self.dmg,
          halfLen: self.armLen, width: self.slashWidth,
          color: cfg[2], dmgColor: self.dmgColor,
          knock: self.knock || 8
        });
      });
    }
  });
});
