/* =========================================================
 * js/content/skills/yukari.js — 八云紫技能模板（模块 content/skills/yukari）
 * ---------------------------------------------------------
 * 境界波：前摇中撕开两道隙间 → 瞬移到至少一个擂台宽之外的落点 →
 *         以落点为圆心放出结界波（同心波纹，撞墙折回镜像弧，单目标最多吃 hitMax 下）；
 * 废弃列车：在身前（被墙堵住时改为身后）撕开隙间开出一列电车：
 *         矩形车体冲撞 + 撞中后把对手一路顶到墙上。
 * ========================================================= */
TBP.define('content/skills/yukari', ['core/skill-registry', 'core/skill-primitives', 'core/skill-entities', 'core/math'],
function (Registry, Prims, Ent, U) {
  'use strict';

  Registry.register({
    id: 'boundary_wave',
    name: '境界波',
    desc: '瞬移到至少一个擂台宽的位置，以落点为圆心放出结界波，撞墙反弹一次',
    cd: 7000,
    cast: 1000,
    range: 1600,
    dmg: 40,
    color: '#b18cf0',
    hopMin: 0,
    hopPad: 26,
    gapHl: 0,
    gapHw: 58,
    gapLead: 220,
    gapLinger: 1000,
    waveSpeed: 1.5,
    waveCount: 3,
    waveGap: 130,
    waveWidth: 22,
    waveTail: 250,
    bounce: 1,
    hitMax: 5,
    knock: 6,

    /* 落点：在「一个擂台宽」之外的候选里，挑离对手最远的（网格采样即可） */
    pickSpot: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var from = { x: u.body.position.x, y: u.body.position.y };
      var pad = u.def.radius + (this.hopPad || 0);
      var need = this.hopMin > 0 ? this.hopMin : A.w;
      var NX = 6, NY = 7;
      var pool = [], gx, gy, cx, cy;
      for (gx = 0; gx <= NX; gx++) {
        for (gy = 0; gy <= NY; gy++) {
          cx = A.x + pad + (A.w - pad * 2) * gx / NX;
          cy = A.y + pad + (A.h - pad * 2) * gy / NY;
          if (U.dist({ x: cx, y: cy }, from) < need) continue;
          var foe = g.enemyOf(u.team, cx, cy);
          pool.push({
            x: cx, y: cy,
            score: foe ? U.dist(foe.body.position, { x: cx, y: cy }) : 9999
          });
        }
      }
      /* 一个都不剩（场地太窄 / hopMin 调过头）时退一步：取离起点最远的点 */
      if (!pool.length) {
        for (gx = 0; gx <= NX; gx++) {
          for (gy = 0; gy <= NY; gy++) {
            cx = A.x + pad + (A.w - pad * 2) * gx / NX;
            cy = A.y + pad + (A.h - pad * 2) * gy / NY;
            pool.push({ x: cx, y: cy, score: U.dist({ x: cx, y: cy }, from) });
          }
        }
      }
      var spot = pool[0];
      for (var i = 1; i < pool.length; i++) if (pool[i].score > spot.score) spot = pool[i];
      return spot;
    },

    onCast: function (u, ctx) {
      var g = ctx.game;
      u._bwSpot = this.pickSpot(u, ctx);
      u._bwGapFrom = null;
      u._bwGapTo = null;
      g.bus.emit('bwStart', {
        game: g, unit: u, x: u.body.position.x, y: u.body.position.y, color: this.color
      });
    },

    /* 撕开两道隙间：脚下一道吞进去，落点一道等着钻出来（坐标钉死不留跟手） */
    openGaps: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var from = { x: u.body.position.x, y: u.body.position.y };
      var spot = u._bwSpot;
      if (!spot) return;
      var ang = Math.atan2(spot.y - from.y, spot.x - from.x) + Math.PI / 2;
      var hl = this.gapHl > 0 ? this.gapHl : u.def.radius * 2.05;
      var hw = this.gapHw || 58;
      var lead = this.gapLead > 0 ? this.gapLead : 0;
      var linger = this.gapLinger > 0 ? this.gapLinger : 1000;
      var life = lead + linger + 400;
      var fx = U.clamp(from.x, A.x + hl * 0.4, A.x + A.w - hl * 0.4);
      var fy = U.clamp(from.y, A.y + hl * 0.4, A.y + A.h - hl * 0.4);
      u._bwGapFrom = Ent.spawnGap(g, {
        x: fx, y: fy, ang: ang, hl: hl, hw: hw, open: 160, close: 260, life: life, color: this.color
      });
      u._bwGapTo = Ent.spawnGap(g, {
        x: spot.x, y: spot.y, ang: ang, hl: hl, hw: hw, open: 160, close: 260, life: life, color: this.color
      });
      g.bus.emit('bwGap', { game: g, unit: u, x: from.x, y: from.y, tx: spot.x, ty: spot.y, color: this.color });
    },

    tick: function (u, ms, ctx) {
      /* 前摇尾巴：到点撕缝 */
      if (!u._bwGapFrom) {
        var cast0 = this.cast || 0;
        var lead = this.gapLead > 0 ? this.gapLead : 0;
        var elapsed = cast0 - (u.casting ? u.casting.remain : 0);
        if (elapsed >= cast0 - lead) this.openGaps(u, ctx);
      }
    },

    start: function (u, ctx) {
      var g = ctx.game;
      var M = window.Matter;
      var A = g.arena;
      var from = { x: u.body.position.x, y: u.body.position.y };
      var spot = u._bwSpot || this.pickSpot(u, ctx);
      u._bwSpot = spot;
      if (!u._bwGapFrom) this.openGaps(u, ctx);
      u._bwSpot = null;

      /* 瞬移：直接搬身体 + 速度清零；航向掰向背离对手的一侧 */
      if (M) {
        M.Body.setPosition(u.body, { x: spot.x, y: spot.y });
        M.Body.setVelocity(u.body, { x: 0, y: 0 });
      }
      var near = g.enemyOf(u.team, spot.x, spot.y);
      if (near) {
        if (u.ai) u.ai.heading = U.norm(U.sub(spot, near.body.position));
        u.face = near.body.position.x >= spot.x ? 1 : -1;
      }
      if (u.ai) { u.ai.knockT = g.time; u.ai.wasKnocked = false; }

      /* 两道缝从瞬移这一刻起再活 gapLinger */
      var linger = this.gapLinger > 0 ? this.gapLinger : 1000;
      var pair = [u._bwGapFrom, u._bwGapTo];
      for (var gi = 0; gi < pair.length; gi++) {
        if (pair[gi]) pair[gi].life = pair[gi].t + linger;
      }
      u._bwGapFrom = u._bwGapTo = null;

      /* 结界波：半径上限 = 最远角 + 一段余程（给远墙折回的弧留时间） */
      var maxR = 0;
      var cs = [[A.x, A.y], [A.x + A.w, A.y], [A.x, A.y + A.h], [A.x + A.w, A.y + A.h]];
      for (var c = 0; c < cs.length; c++) {
        maxR = Math.max(maxR, U.dist({ x: cs[c][0], y: cs[c][1] }, spot));
      }
      maxR += this.waveTail || 0;
      Ent.spawnWave(g, {
        owner: u, team: u.team, skill: g.curCast || this,
        x: spot.x, y: spot.y,
        max: maxR,
        speed: this.waveSpeed,
        count: this.waveCount,
        gap: this.waveGap,
        width: this.waveWidth,
        dmg: this.dmg,
        color: this.color,
        dmgColor: this.dmgColor,
        knock: this.knock,
        bounces: this.bounce,
        hitMax: this.hitMax
      });

      g.bus.emit('bwTeleport', {
        game: g, unit: u,
        x: spot.x, y: spot.y, fx: from.x, fy: from.y, color: this.color
      });
    }
  });

  /* --- 废弃列车 --- */
  Registry.register({
    id: 'ghost_train',
    name: '废弃列车',
    desc: '在身前撕开隙间开出一列废弃电车：撞中对手造成伤害，并一路把他顶到墙上',
    cd: 10000,
    cast: 520,
    range: 1600,
    dmg: 100,
    color: '#b18cf0',
    gapOffset: 90,
    trainSpeed: 1.42,
    trainLen: 716,
    trainHalfW: 38,
    gapMs: 1200,
    want: function (u, ctx) {
      return !!ctx.target && ctx.d < this.range;
    },
    onCast: function (u, ctx) {
      var g = ctx.game;
      var p = u.body.position;
      var t = ctx.target;
      var dir = t ? U.norm(U.sub(t.body.position, p)) : { x: 1, y: 0 };
      if (!isFinite(dir.x) || !isFinite(dir.y) || (!dir.x && !dir.y)) dir = { x: 1, y: 0 };
      u.face = dir.x >= 0 ? 1 : -1;
      g.bus.emit('trainCast', {
        game: g, unit: u,
        x: p.x + dir.x * (this.gapOffset || 110),
        y: p.y + dir.y * (this.gapOffset || 110),
        color: this.color
      });
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var A = g.arena;
      var p = u.body.position;
      var t = ctx.target || g.nearestEnemy(u);
      var dir = t ? U.norm(U.sub(t.body.position, p)) : { x: u.face || 1, y: 0 };
      if (!dir || (!dir.x && !dir.y) || !isFinite(dir.x) || !isFinite(dir.y)) {
        dir = { x: u.face || 1, y: 0 };
      }
      u.face = dir.x >= 0 ? 1 : -1;

      var off = this.gapOffset || 110;
      var gx = U.clamp(p.x + dir.x * off, A.x + 24, A.x + A.w - 24);
      var gy = U.clamp(p.y + dir.y * off, A.y + 24, A.y + A.h - 24);

      /* 身前被墙堵住时改从身后开出来（否则刚出生就撞墙、白扔 10 秒冷却） */
      if (Ent.trainWallDist(g, { x: gx, y: gy }, dir, 0) < 240) {
        gx = U.clamp(p.x - dir.x * off, A.x + 24, A.x + A.w - 24);
        gy = U.clamp(p.y - dir.y * off, A.y + 24, A.y + A.h - 24);
      }

      var len = this.trainLen || 716;
      var hw = this.trainHalfW || 38;
      Ent.spawnGap(g, {
        x: gx, y: gy,
        ang: Math.atan2(dir.y, dir.x) + Math.PI / 2,
        hl: hw * 2.4, hw: 46, open: 180, close: 260,
        life: this.gapMs || 1200, color: this.color
      });
      Ent.spawnTrain(g, {
        owner: u, team: u.team, skill: g.curCast || this,
        x: gx, y: gy, dir: dir,
        speed: this.trainSpeed,
        len: len, hw: hw,
        dmg: this.dmg,
        color: this.color,
        dmgColor: this.dmgColor,
        gapMs: this.gapMs
      });
      g.bus.emit('trainStart', {
        game: g, unit: u, x: gx, y: gy,
        dir: { x: dir.x, y: dir.y }, len: len, hw: hw, color: this.color
      });
    }
  });
});
