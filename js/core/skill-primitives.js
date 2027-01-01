/* =========================================================
 * js/core/skill-primitives.js — 技能效果原语（模块 core/skill-primitives）
 * ---------------------------------------------------------
 * 技能模板里能直接调用的「招式零件」，全部是确定性逻辑（不碰 DOM / Canvas）：
 *   spawnProjectile(g, opt)          投射物：直飞 / 追踪 / 碰墙反弹 / 延时出膛 / 穿透
 *   update(g, ms)                    每帧推进投射物与冲刺（由 Game.step 调用）
 *   beam(g, owner, dir, len, w, dmg, opt)  瞬时直线光束（按点到线段距离判定）
 *   areaDamage(g, src, x, y, r, dmg, opt)  范围伤害（给以后流星雨 / 爆炸用）
 *   dash(g, owner, dir, speed, ms, dmg, opt) 突进撞击（撞到第一个敌人就结算）
 * 视觉通知只通过事件总线向外广播（'beam' / 'area' / 'dash' ...），由 render/fx 消费。
 * 随机只走 g.rng；位置单位为像素、速度单位为「每 1/60 秒」。
 * ========================================================= */
TBP.define('core/skill-primitives', ['core/math'], function (U) {
  'use strict';

  var FRAME = 1000 / 60;

  function spawnProjectile(g, opt) {
    if (!g.projectiles) g.projectiles = [];
    var p = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      target: opt.target || null,
      skill: opt.skill || null,
      x: opt.x,
      y: opt.y,
      vx: opt.vx || 0,
      vy: opt.vy || 0,
      speed: opt.speed || Math.sqrt((opt.vx || 0) * (opt.vx || 0) + (opt.vy || 0) * (opt.vy || 0)),
      homing: opt.homing || 0,
      r: opt.r || 20,
      dmg: opt.dmg || 0,
      color: opt.color || '#ffffff',
      dmgColor: opt.dmgColor || null,
      style: opt.style || 'orb',
      life: opt.life || 2400,
      knock: opt.knock || 0,
      pierce: opt.pierce || 0,
      bounce: opt.bounce || 0,
      delay: opt.delay || 0,
      delay0: opt.delay || 0,
      aimAtLaunch: !!opt.aimAtLaunch,
      /* 时间停止的悬挂弹（刀阵）：holdUntil 之前原地不动、不判定、不掉寿命；
         到期那一帧按 aimAtLaunch / ang 上膛，之后交给通用逻辑（仍会被其它时停冻结） */
      holdUntil: opt.holdUntil !== undefined && opt.holdUntil !== null ? opt.holdUntil : null,
      launched: false,
      ang: opt.ang || 0,
      healFrac: opt.healFrac || 0,
      /* 游荡 / 限次命中（无寿国幽灵）：wander 时每隔 turnEvery 换向、恒速漂移；
         hitLeft > 0 时打满这么多次就消散，没打满进 rearm 回气后能再碰同一目标 */
      wander: opt.wander ? 1 : 0,
      turnEvery: opt.turnEvery || 720,
      turnAng: opt.turnAng !== undefined ? opt.turnAng : Math.atan2(opt.vy || 0, opt.vx || 0),
      turnT: 0,
      hitLeft: opt.hitLeft === undefined ? -1 : opt.hitLeft,
      rearmMs: opt.rearmMs || 420,
      rearm: 0,
      hitList: [],
      dead: false
    };
    g.projectiles.push(p);
    return p;
  }

  function updateProjectiles(g, ms) {
    var list = g.projectiles;
    if (!list || !list.length) return;
    var dt = ms / FRAME;
    var A = g.arena;
    var pad = 4;
    /* 任意时间停止生效期间：全场所有弹幕冻结（不移动、不判定、寿命暂停） */
    var freezeAll = !!(g.tstopActive && g.tstopActive().length > 0);

    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.dead) continue;

      /* 时停悬挂弹：到期前原地悬停（冻结优先级高于一切） */
      if (p.holdUntil !== null) {
        if (g.time < p.holdUntil) continue;
        if (!p.launched) {
          p.launched = true;
          if (p.aimAtLaunch) {
            var holdTgt = (p.target && !p.target.dead) ? p.target : null;
            var hd = holdTgt ? U.norm(U.sub(holdTgt.body.position, { x: p.x, y: p.y })) : U.fromAngle(p.ang || 0);
            p.vx = hd.x * p.speed;
            p.vy = hd.y * p.speed;
          } else {
            p.vx = Math.cos(p.ang || 0) * p.speed;
            p.vy = Math.sin(p.ang || 0) * p.speed;
          }
          p.ang = Math.atan2(p.vy, p.vx);
        }
      }

      if (freezeAll) continue;

      /* 回气：rearm 到期清空命中表，允许再次碰到同一目标 */
      if (p.rearm > 0) {
        p.rearm -= ms;
        if (p.rearm <= 0) p.hitList.length = 0;
      }

      /* 游荡弹（无寿国幽灵）：每隔 turnEvery 随机换一个新朝向，再按固定角速度
         转过去 —— 速度大小不变，只有方向在变；撞墙在下方安静折回 */
      if (p.wander) {
        p.turnT -= ms;
        if (p.turnT <= 0) {
          p.turnT = p.turnEvery;
          p.turnAng = Math.atan2(p.vy, p.vx) + g.rng.range(-2.4, 2.4);
        }
        var curA = Math.atan2(p.vy, p.vx);
        var difA = p.turnAng - curA;
        while (difA > Math.PI) difA -= Math.PI * 2;
        while (difA < -Math.PI) difA += Math.PI * 2;
        var nA = curA + difA * Math.min(1, ms / 260);
        p.vx = Math.cos(nA) * p.speed;
        p.vy = Math.sin(nA) * p.speed;
      }

      p.life -= ms;
      if (p.life <= 0) { p.dead = true; continue; }

      /* 延时出膛：悬挂原位，不动、不判定 */
      if (p.delay > 0) {
        p.delay -= ms;
        if (p.delay > 0) continue;
        if (p.aimAtLaunch) {
          var tgt = (p.target && !p.target.dead) ? p.target : null;
          var d = tgt ? U.norm(U.sub(tgt.body.position, { x: p.x, y: p.y })) : U.fromAngle(p.ang || 0);
          p.vx = d.x * p.speed;
          p.vy = d.y * p.speed;
        } else {
          p.vx = Math.cos(p.ang || 0) * p.speed;
          p.vy = Math.sin(p.ang || 0) * p.speed;
        }
      } else if (p.homing > 0) {
        var t = (p.target && !p.target.dead) ? p.target : null;
        if (t) {
          var want = U.norm(U.sub(t.body.position, { x: p.x, y: p.y }));
          var cur = U.norm({ x: p.vx, y: p.vy });
          if (!isFinite(cur.x) || !isFinite(cur.y)) cur = want;
          var nx = cur.x * (1 - p.homing) + want.x * p.homing;
          var ny = cur.y * (1 - p.homing) + want.y * p.homing;
          var nl = Math.sqrt(nx * nx + ny * ny) || 1;
          var sp = p.speed || Math.sqrt(p.vx * p.vx + p.vy * p.vy);
          p.vx = nx / nl * sp;
          p.vy = ny / nl * sp;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      /* 撞墙：有反弹次数就反，没有就消失 */
      var wall = false;
      if (p.x - p.r < A.x + pad) { p.x = A.x + pad + p.r; p.vx = Math.abs(p.vx); wall = true; }
      else if (p.x + p.r > A.x + A.w - pad) { p.x = A.x + A.w - pad - p.r; p.vx = -Math.abs(p.vx); wall = true; }
      if (p.y - p.r < A.y + pad) { p.y = A.y + pad + p.r; p.vy = Math.abs(p.vy); wall = true; }
      else if (p.y + p.r > A.y + A.h - pad) { p.y = A.y + A.h - pad - p.r; p.vy = -Math.abs(p.vy); wall = true; }
      if (wall) {
        if (p.wander) {
          /* 游荡体安静折回：按镜像后的速度重设目标角，不消耗反弹次数、不消散 */
          p.turnAng = Math.atan2(p.vy, p.vx);
        } else if (p.bounce > 0) p.bounce--;
        else { p.dead = true; continue; }
      }

      /* 命中敌人（穿透弹每个目标只打一次） */
      for (var j = 0; j < g.units.length; j++) {
        var u = g.units[j];
        if (u.dead || u.team === p.team) continue;
        if (p.hitList.indexOf(u) >= 0) continue;
        var dx = u.body.position.x - p.x;
        var dy = u.body.position.y - p.y;
        var rr = u.def.radius + p.r;
        if (dx * dx + dy * dy > rr * rr) continue;
        p.hitList.push(u);
        var dealt = g.applyDamage(p.owner, u, p.dmg, {
          kind: 'skill', skill: p.skill, color: p.color, dmgColor: p.dmgColor,
          knock: p.knock, hitstop: p.knock ? 60 : 40
        });
        /* 吸血弹（冈格尼尔）：按实际造成伤害的比例回血 */
        if (p.healFrac && dealt > 0 && p.owner) g.heal(p.owner, dealt * p.healFrac);
        /* 限次命中（无寿国幽灵）：打满 hitLeft 次消散，没打满进回气等下一轮 */
        if (p.hitLeft > 0) {
          p.hitLeft--;
          if (p.hitLeft <= 0) { p.dead = true; break; }
          p.rearm = p.rearmMs;
        } else if (p.pierce > 0) p.pierce--;
        else { p.dead = true; break; }
      }
    }

    /* 原地压缩（保持 g.projectiles 数组引用不变） */
    var w = 0;
    for (i = 0; i < list.length; i++) {
      if (!list[i].dead) list[w++] = list[i];
    }
    list.length = w;
  }

  /* ---------- 光束：瞬时直线判定 ----------
     opt.from = {x,y} 可从别的开火点发射（双重魔炮的分身）；默认施放者自身位置 */
  function beam(g, owner, dir, length, width, dmg, opt) {
    opt = opt || {};
    var a = (opt.from && opt.from.x !== undefined)
      ? { x: opt.from.x, y: opt.from.y }
      : owner.body.position;
    var b = { x: a.x + dir.x * length, y: a.y + dir.y * length };
    var hits = [];
    for (var i = 0; i < g.units.length; i++) {
      var u = g.units[i];
      if (u.dead || u.team === owner.team) continue;
      if (U.segDist(u.body.position, a, b) <= width / 2 + u.def.radius) hits.push(u);
    }
    for (var j = 0; j < hits.length; j++) {
      g.applyDamage(owner, hits[j], dmg, {
        kind: 'skill', skill: opt.skill, color: opt.color, dmgColor: opt.dmgColor,
        knock: opt.knock || 0, knockFrom: a,
        hitstop: opt.hitstop !== undefined ? opt.hitstop : 70
      });
    }
    g.bus.emit('beam', {
      game: g, owner: owner, skill: opt.skill || null,
      x: a.x, y: a.y, dir: { x: dir.x, y: dir.y },
      length: length, width: width, color: opt.color || '#ffffff'
    });
    return hits;
  }

  /* ---------- 扇形横扫（莱瓦汀等）：朝向两侧各 halfArc 的扇面内一次性结算 ---------- */
  function arcDamage(g, owner, dir, halfArc, radius, dmg, opt) {
    opt = opt || {};
    var p0 = owner.body.position;
    var base = Math.atan2(dir.y, dir.x);
    var hits = [];
    for (var i = 0; i < g.units.length; i++) {
      var e = g.units[i];
      if (e.dead || e.team === owner.team) continue;
      var dx = e.body.position.x - p0.x, dy = e.body.position.y - p0.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > radius + e.def.radius) continue;
      var ang = Math.atan2(dy, dx);
      var diff = Math.atan2(Math.sin(ang - base), Math.cos(ang - base));
      /* 近身按自身体积放宽角度（asin 补偿），贴身不会被扇面判定漏掉 */
      var pad = d > 1 ? Math.asin(Math.min(1, e.def.radius / d)) : halfArc;
      if (Math.abs(diff) > halfArc + pad) continue;
      hits.push(e);
    }
    for (var j = 0; j < hits.length; j++) {
      g.applyDamage(owner, hits[j], dmg, {
        kind: 'skill', skill: opt.skill, color: opt.color, dmgColor: opt.dmgColor,
        knock: opt.knock || 0, hitstop: opt.hitstop !== undefined ? opt.hitstop : 90
      });
    }
    g.bus.emit('arc', {
      game: g, x: p0.x, y: p0.y, base: base, half: halfArc,
      r: radius, color: opt.color || '#ffffff', sweepMs: opt.sweepMs || 300
    });
    return hits;
  }

  /* ---------- 范围伤害 ---------- */
  function areaDamage(g, src, x, y, radius, dmg, opt) {
    opt = opt || {};
    var team = src ? src.team : opt.team;
    var hits = [];
    for (var i = 0; i < g.units.length; i++) {
      var u = g.units[i];
      if (u.dead || u.team === team) continue;
      if (U.dist(u.body.position, { x: x, y: y }) > radius + u.def.radius) continue;
      hits.push(u);
    }
    for (var j = 0; j < hits.length; j++) {
      g.applyDamage(src, hits[j], dmg, {
        kind: 'skill', skill: opt.skill, color: opt.color, dmgColor: opt.dmgColor,
        knock: opt.knock || 0, hitstop: opt.hitstop !== undefined ? opt.hitstop : 55
      });
    }
    g.bus.emit('area', {
      game: g, x: x, y: y, radius: radius, color: opt.color || '#ffffff', skill: opt.skill || null
    });
    return hits;
  }

  /* ---------- 突进：沿方向高速冲刺；默认撞到第一个敌人就停，
     opt.through = true 时穿透（途径所有敌人各吃一次，不停车） ---------- */
  function dash(g, owner, dir, speed, ms, dmg, opt) {
    opt = opt || {};
    owner.dash = {
      dir: { x: dir.x, y: dir.y },
      speed: speed,
      until: g.time + ms,
      dmg: dmg,
      skill: opt.skill || null,
      color: opt.color || '#ffffff',
      dmgColor: opt.dmgColor || null,
      knock: opt.knock || 0,
      through: !!opt.through,
      hit: []
    };
    g.bus.emit('dash', { game: g, unit: owner, dir: { x: dir.x, y: dir.y }, color: opt.color || '#ffffff' });
  }

  function updateDashes(g, ms) {
    var M = window.Matter;
    for (var i = 0; i < g.units.length; i++) {
      var u = g.units[i];
      if (u.dead) { u.dash = null; continue; }
      var d = u.dash;
      if (!d) continue;
      if (g.time >= d.until) { u.dash = null; continue; }
      if (g.stunned(u)) continue;          /* 被时停定身：突进冻结 */

      if (M) M.Body.setVelocity(u.body, { x: d.dir.x * d.speed, y: d.dir.y * d.speed });

      for (var j = 0; j < g.units.length; j++) {
        var e = g.units[j];
        if (e.dead || e.team === u.team || d.hit.indexOf(e) >= 0) continue;
        var reach = u.def.radius + e.def.radius + 12;
        if (U.dist(e.body.position, u.body.position) > reach) continue;
        d.hit.push(e);
        g.applyDamage(u, e, d.dmg, {
          kind: 'skill', skill: d.skill, color: d.color, dmgColor: d.dmgColor,
          knock: d.knock, hitstop: 80
        });
        if (!d.through) { u.dash = null; break; }
      }
    }
  }

  /* ---------- 红雾：全场持续区域（每个施放者独立一片，可多片共存） ---------- */
  function spawnMist(g, opt) {
    if (!g.mists) g.mists = [];
    var m = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      dmg: opt.dmg || 10,
      heal: opt.heal || 0,
      color: opt.color || '#c9364a',
      dmgColor: opt.dmgColor || null,
      ms: opt.ms || 4000,
      every: opt.every || 1000,
      t: 0,
      nextTick: 0
    };
    g.mists.push(m);
    return m;
  }

  function updateMists(g, ms) {
    var list = g.mists;
    if (!list || !list.length) return;
    /* 任意时停生效期间：红雾整体冻结（与弹幕同口径） */
    if (g.tstopActive && g.tstopActive().length > 0) return;

    for (var i = list.length - 1; i >= 0; i--) {
      var m = list[i];
      m.t += ms;

      /* 每 every 结算一次：敌方全场掉血，己方全员回血（t < ms 兜住最后一下） */
      if (m.t >= m.nextTick && m.t < m.ms) {
        m.nextTick += m.every;
        for (var j = 0; j < g.units.length; j++) {
          var eu = g.units[j];
          if (eu.dead || eu.team === m.team) continue;
          g.applyDamage(m.owner, eu, m.dmg, {
            kind: 'skill', skill: m.skill, color: m.color, dmgColor: m.dmgColor,
            knock: 0, hitstop: 1
          });
        }
        if (m.heal > 0) {
          for (var k = 0; k < g.units.length; k++) {
            var hu = g.units[k];
            if (hu.dead || hu.team !== m.team) continue;
            g.heal(hu, m.heal);
          }
        }
      }

      if (m.t >= m.ms) list.splice(i, 1);
    }
  }

  /* ---------- 延时区域轰炸（流星雨等）：delay 到点后在半径内结算伤害 ---------- */
  function spawnAoe(g, opt) {
    if (!g.aoes) g.aoes = [];
    var a = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      x: opt.x, y: opt.y,
      r: opt.r || 100,
      dmg: opt.dmg || 0,
      color: opt.color || '#ffffff',
      dmgColor: opt.dmgColor || null,
      delay: opt.delay || 0,
      knock: opt.knock || 0,
      status: opt.status ? JSON.parse(JSON.stringify(opt.status)) : null,
      hitstop: opt.hitstop === undefined ? 55 : opt.hitstop,
      dead: false
    };
    g.aoes.push(a);
    return a;
  }

  function updateAoes(g, ms) {
    var list = g.aoes;
    if (!list || !list.length) return;
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停冻结 */

    for (var i = list.length - 1; i >= 0; i--) {
      var a = list[i];
      a.delay -= ms;
      if (a.delay > 0) continue;

      for (var j = 0; j < g.units.length; j++) {
        var u = g.units[j];
        if (u.dead || u.team === a.team) continue;
        if (U.dist(u.body.position, { x: a.x, y: a.y }) > a.r + u.def.radius) continue;
        g.applyDamage(a.owner, u, a.dmg, {
          kind: 'skill', skill: a.skill, color: a.color, dmgColor: a.dmgColor,
          knock: a.knock, hitstop: a.hitstop
        });
        if (!u.dead && a.status) g.addStatus(u, JSON.parse(JSON.stringify(a.status)));
      }
      g.bus.emit('aoe', { game: g, x: a.x, y: a.y, radius: a.r, color: a.color, skill: a.skill || null });
      list.splice(i, 1);
    }
  }

  /* ---------- 锁定刀光（十字斩）：中心随目标移动，延时后沿臂线结算一段伤害 ---------- */
  function spawnSlash(g, opt) {
    if (!g.slashes) g.slashes = [];
    var s = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      target: opt.target || null,
      x: opt.x, y: opt.y,
      ang: opt.ang || 0,
      delay: opt.delay || 0,
      t: 0,
      fired: false,
      dmg: opt.dmg || 0,
      halfLen: opt.halfLen || 300,
      width: opt.width || 80,
      color: opt.color || '#ffffff',
      dmgColor: opt.dmgColor || null,
      knock: opt.knock || 0
    };
    g.slashes.push(s);
    return s;
  }

  function updateSlashes(g, ms) {
    var list = g.slashes;
    if (!list || !list.length) return;
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停冻结 */

    for (var i = list.length - 1; i >= 0; i--) {
      var s = list[i];
      if (s.target && !s.target.dead) {
        s.x = s.target.body.position.x;
        s.y = s.target.body.position.y;
      }
      s.t += ms;
      if (s.fired || s.t < s.delay) continue;
      s.fired = true;

      var dx = Math.cos(s.ang), dy = Math.sin(s.ang);
      var p1 = { x: s.x - dx * s.halfLen, y: s.y - dy * s.halfLen };
      var p2 = { x: s.x + dx * s.halfLen, y: s.y + dy * s.halfLen };
      for (var j = 0; j < g.units.length; j++) {
        var u = g.units[j];
        if (u.dead || u.team === s.team) continue;
        if (U.segDist(u.body.position, p1, p2) > s.width / 2 + u.def.radius) continue;
        g.applyDamage(s.owner, u, s.dmg, {
          kind: 'skill', skill: s.skill, color: s.color, dmgColor: s.dmgColor,
          knock: s.knock, hitstop: 60
        });
      }
      g.bus.emit('slash', {
        game: g, x: s.x, y: s.y, ang: s.ang,
        halfLen: s.halfLen, width: s.width, color: s.color
      });
      list.splice(i, 1);
    }
  }

  /* ---------- 地底蔷薇：非唯一边界（每次施放一朵，可多朵共存） ----------
     用户口径：逐朵独立约束（按施放顺序依次推回），伤害冷却全场共享（单位只记一个 roseCd）。
     每朵：圆内/外两侧都拦（按单位当前在圈内还是圈外保持该侧）；
     施放者及其队友不受这朵约束；弹幕不归这里管（天然穿墙）。 */
  function spawnRose(g, opt) {
    if (!g.roses) g.roses = [];
    var r = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      x: opt.x,
      y: opt.y,
      r: opt.r,
      color: opt.color || '#3f8dff',
      dmg: opt.dmg || 20,
      every: opt.every === undefined ? 600 : opt.every,
      knock: opt.knock || 0,
      hitstop: opt.hitstop === undefined ? 46 : opt.hitstop,
      born: g.time,
      grow: opt.grow === undefined ? 380 : opt.grow,
      until: opt.until,
      goneAt: opt.goneAt
    };
    g.roses.push(r);
    return r;
  }

  function roseRadiusAt(r, time) {
    var prog = Math.max(0, Math.min(1, (time - r.born) / Math.max(1, r.grow)));
    return r.r * (1 - Math.pow(1 - prog, 3));
  }

  function updateRoses(g) {
    var list = g.roses;
    if (!list || !list.length) return;
    var M = window.Matter;
    var A = g.arena;

    for (var ri = list.length - 1; ri >= 0; ri--) {
      if (g.time >= list[ri].goneAt) list.splice(ri, 1);
    }

    for (var k = 0; k < list.length; k++) {
      var r = list[k];
      if (g.time >= r.until) continue;                 /* 淡出期只渲染，不再挡人 */
      var cur = roseRadiusAt(r, g.time);
      if (cur < 8) continue;
      var pad = U.clamp(cur * 0.25, 37, 63);

      for (var ui = 0; ui < g.units.length; ui++) {
        var u = g.units[ui];
        if (u.dead) continue;
        if (r.owner && (u === r.owner || u.team === r.team)) continue;

        var p = u.body.position, rad = u.def.radius;
        var dx = p.x - r.x, dy = p.y - r.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1e-4) { dx = 1; dy = 0; d = 1e-4; }
        if (cur <= rad + 3) continue;                  /* 圈比人还小：圈不住谁 */

        var inside = d < cur;
        var nx = dx / d, ny = dy / d;
        var v = u.body.velocity;
        var vn = v.x * nx + v.y * ny;
        var lim = inside ? (cur - rad - 0.6) : (cur + rad + 0.6);
        var touch = inside ? (cur - rad - pad) : (cur + rad + pad);
        var over = inside ? (d > lim) : (d < lim);
        var hit = inside ? (touch > 2 && d > touch) : (d < touch);

        if (over) {
          var tx = U.clamp(r.x + nx * lim, A.x + rad, A.x + A.w - rad);
          var ty = U.clamp(r.y + ny * lim, A.y + rad, A.y + A.h - rad);
          if (M) M.Body.setPosition(u.body, { x: tx, y: ty });
        }
        if (!hit) continue;

        /* 撞 vs 蹭：法向速度够大才算撞 */
        var pressing = inside ? vn > 1.6 : vn < -1.6;
        if (!pressing) continue;

        if (inside ? vn > 0 : vn < 0) {
          if (M) M.Body.setVelocity(u.body, { x: v.x - vn * nx * 1.6, y: v.y - vn * ny * 1.6 });
        }

        /* 全场共享冷却：被任意一朵撞后 r.every 毫秒内免疫所有花墙伤害 */
        if ((u.roseCd || 0) > g.time) continue;
        var dealt = g.applyDamage(r.owner, u, r.dmg, {
          kind: 'skill', skill: r.skill, color: r.color, dmgColor: r.color,
          knock: r.knock, hitstop: r.hitstop
        });
        if (dealt > 0) u.roseCd = Math.max(u.roseCd || 0, g.time + r.every);
      }
    }
  }

  function update(g, ms) {
    updateDashes(g, ms);
    updateProjectiles(g, ms);
    updateMists(g, ms);
    updateAoes(g, ms);
    updateSlashes(g, ms);
  }

  /* 物理步进之后调用：边界类修正（蔷薇）必须放在引擎算完位置之后 */
  function postUpdate(g, ms) {
    updateRoses(g);
  }

  return {
    spawnProjectile: spawnProjectile,
    beam: beam,
    arcDamage: arcDamage,
    areaDamage: areaDamage,
    dash: dash,
    spawnMist: spawnMist,
    spawnRose: spawnRose,
    roseRadiusAt: roseRadiusAt,
    spawnAoe: spawnAoe,
    spawnSlash: spawnSlash,
    update: update,
    postUpdate: postUpdate
  };
});
