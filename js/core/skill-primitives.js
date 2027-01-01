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
      /* 弱追踪（爱心）：游荡换向时朝目标偏 pull 比例 */
      pull: opt.pull || 0,
      noRetarget: !!opt.noRetarget,
      /* 减速→游荡（爱心 / 玉枝）：先直飞 slowAt，再 slowMs 压到 slowTo、转游荡 */
      slowAt: opt.slowAt || 0,
      slowMs: opt.slowMs || 0,
      slowTo: opt.slowTo === undefined ? 0 : opt.slowTo,
      slowT: 0,
      v0: opt.v0 || Math.sqrt((opt.vx || 0) * (opt.vx || 0) + (opt.vy || 0) * (opt.vy || 0)) || opt.speed || 0,
      tag: opt.tag || '',
      recall: false,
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
          var wAng = Math.atan2(p.vy, p.vx) + g.rng.range(-2.4, 2.4);
          if (p.pull > 0 && !p.recall) {
            var wt = (p.target && !p.target.dead)
              ? p.target
              : (p.noRetarget ? null : g.enemyOf(p.team, p.x, p.y));
            if (wt) {
              var wTo = Math.atan2(wt.body.position.y - p.y, wt.body.position.x - p.x);
              var wDif = wTo - wAng;
              while (wDif > Math.PI) wDif -= Math.PI * 2;
              while (wDif < -Math.PI) wDif += Math.PI * 2;
              wAng += wDif * Math.min(1, p.pull);
            }
          }
          p.turnAng = wAng;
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
        if (!t && !p.noRetarget && !p.recall && g.enemyOf) t = g.enemyOf(p.team, p.x, p.y);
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

      /* 被动减速 → 转游荡：先按出膛速度直飞 slowAt，再用 slowMs 压到 slowTo */
      if (p.slowAt > 0) {
        p.slowAt -= ms;
        if (p.slowAt <= 0) p.slowT = p.slowMs || 1;
      }
      if (p.slowT > 0) {
        p.slowT -= ms;
        var sk2 = 1 - Math.max(0, p.slowT) / (p.slowMs || 1);
        var sp2 = (p.v0 || 0) + (p.slowTo - (p.v0 || 0)) * U.clamp(sk2, 0, 1);
        var sv2 = Math.atan2(p.vy, p.vx);
        p.vx = Math.cos(sv2) * sp2;
        p.vy = Math.sin(sv2) * sp2;
        if (p.slowT <= 0) {
          p.speed = p.slowTo;
          p.wander = 1;
          p.turnT = 0;
        }
      }

      /* 回收完成：贴到施法者身上被吸掉（同队本来就不结算伤害） */
      if (p.recall) {
        var ow = p.owner;
        if (!ow || ow.dead) {
          p.recall = false;
        } else if (U.dist(ow.body.position, { x: p.x, y: p.y }) < ow.def.radius + p.r * 0.5) {
          p.dead = true;
          continue;
        }
      }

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

      /* 命中敌人（穿透弹每个目标只打一次；hittables 含向日葵） */
      var hlist = g.hittables ? g.hittables() : g.units;
      for (var j = 0; j < hlist.length; j++) {
        var u = hlist[j];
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
    var hl = g.hittables ? g.hittables() : g.units;
    for (var i = 0; i < hl.length; i++) {
      var u = hl[i];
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
    var hl = g.hittables ? g.hittables() : g.units;
    for (var i = 0; i < hl.length; i++) {
      var e = hl[i];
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
    var hl = g.hittables ? g.hittables() : g.units;
    for (var i = 0; i < hl.length; i++) {
      var u = hl[i];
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

      var hlist = g.hittables ? g.hittables() : g.units;
      for (var j = 0; j < hlist.length; j++) {
        var e = hlist[j];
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

      var hla = g.hittables ? g.hittables() : g.units;
      for (var j = 0; j < hla.length; j++) {
        var u = hla[j];
        if (u.dead || u.team === a.team) continue;
        if (U.dist(u.body.position, { x: a.x, y: a.y }) > a.r + u.def.radius) continue;
        g.applyDamage(a.owner, u, a.dmg, {
          kind: 'skill', skill: a.skill, color: a.color, dmgColor: a.dmgColor,
          knock: a.knock, hitstop: a.hitstop
        });
        if (!u.dead && !u.air && a.status) g.addStatus(u, JSON.parse(JSON.stringify(a.status)));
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
      var hls = g.hittables ? g.hittables() : g.units;
      for (var j = 0; j < hls.length; j++) {
        var u = hls[j];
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

  /* =========================================================
   * 向日葵（风见幽香「花鸟风月」）
   * 花是「伪单位」挂在 g.flowers：进 hittables（会被弹幕/光束/范围顺手打到），
   * 不进 units（不会被索敌）；没有物理体（body 是假壳）。
   * 每朵独立计时：bloomMs 开花 → 每 every 结算（敌方掉血 / 施放者回血）→
   * lifeMs 后判定停止、fadeMs 淡出摘除；开花后给 effectR 内敌人挂减速标记。
   * ========================================================= */
  function spawnFlower(g, opt) {
    if (!g.flowers) g.flowers = [];
    var A = g.arena;
    var fr = opt.flowerR || 34;
    var hp = opt.flowerHp === undefined ? 50 : opt.flowerHp;
    var bloomMs = opt.bloomMs === undefined ? 500 : opt.bloomMs;
    var x = U.clamp(opt.x, A.x + fr + 8, A.x + A.w - fr - 8);
    var y = U.clamp(opt.y, A.y + fr + 8, A.y + A.h - fr - 8);
    var f = {
      flower: true,
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      dead: false,
      hp: hp, hpMax: hp, flash: 0, lastHitAt: -1,
      status: [],
      def: { radius: fr },
      body: { position: { x: x, y: y }, velocity: { x: 0, y: 0 } },
      x: x, y: y, r: fr,
      seed: g.rng.range(0, Math.PI * 2),      /* 渲染摇摆相位（逻辑随机，保证同种子画面一致） */
      t: 0, born: g.time, bloomMs: bloomMs,
      lifeMs: opt.lifeMs === undefined ? 4000 : opt.lifeMs,
      fadeMs: opt.fadeMs === undefined ? 400 : opt.fadeMs,
      every: opt.every || 1000,
      nextTick: bloomMs,
      bloomed: false,
      heal: opt.heal === undefined ? 10 : opt.heal,
      dmg: opt.dmg === undefined ? 10 : opt.dmg,
      slowMul: opt.slowMul === undefined ? 0.5 : opt.slowMul,
      slowMs: opt.slowMs === undefined ? 160 : opt.slowMs,
      effectR: opt.effectR === undefined ? 60 : opt.effectR,
      color: opt.color || '#ffd23e',
      color2: opt.color2 || '#ff8fb0',
      dmgColor: opt.dmgColor || null
    };
    g.flowers.push(f);
    return f;
  }

  function flowerCovers(f, x, y) {
    if (!f || f.dead || f.t >= f.lifeMs) return false;
    var dx = x - f.x, dy = y - f.y;
    return dx * dx + dy * dy <= f.effectR * f.effectR;
  }

  function breakFlower(g, f) {
    if (!f || f.dead) return;
    f.dead = true;
    var list = g.flowers || [];
    var i = list.indexOf(f);
    if (i >= 0) list.splice(i, 1);
    g.bus.emit('flowerBreak', { game: g, flower: f });
  }

  function updateFlowers(g, ms) {
    var list = g.flowers;
    if (!list) return;
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停冻结 */

    var i, j, k;
    /* ① 铺花：施法后 trailMs 内每走 trailGap 长一朵（剩余毫秒计时，随冻结暂停） */
    for (i = 0; i < g.units.length; i++) {
      var tu = g.units[i];
      var tr = tu.flowerTrail;
      if (!tr) continue;
      if (tu.dead) { tu.flowerTrail = null; continue; }
      tr.left -= ms;
      if (tr.left <= 0) { tu.flowerTrail = null; continue; }
      var tp = tu.body.position;
      var tdx = tp.x - tr.lastX, tdy = tp.y - tr.lastY;
      if (tdx * tdx + tdy * tdy < tr.gap * tr.gap) continue;
      var live = 0;
      for (j = 0; j < list.length; j++) {
        if (!list[j].dead && list[j].owner === tu) live++;
      }
      if (tr.max > 0 && live >= tr.max) continue;
      var nf = spawnFlower(g, {
        owner: tu, team: tu.team, skill: tr.skill,
        x: tp.x, y: tp.y,
        flowerHp: tr.flowerHp, flowerR: tr.flowerR,
        bloomMs: tr.bloomMs, lifeMs: tr.lifeMs, fadeMs: tr.fadeMs,
        every: tr.every, heal: tr.heal, dmg: tr.dmg,
        effectR: tr.effectR, slowMul: tr.slowMul, slowMs: tr.slowMs,
        color: tr.color, color2: tr.color2, dmgColor: tr.dmgColor
      });
      tr.lastX = nf.x;
      tr.lastY = nf.y;
      g.bus.emit('flowerGrow', { game: g, flower: nf });
    }

    /* ② 每朵花独立时间轴 */
    for (i = list.length - 1; i >= 0; i--) {
      var fl = list[i];
      if (fl.dead) { list.splice(i, 1); continue; }
      fl.t += ms;
      if (fl.flash > 0) fl.flash = Math.max(0, fl.flash - ms);

      if (!fl.bloomed && fl.t >= fl.bloomMs) {
        fl.bloomed = true;
        g.bus.emit('flowerBloom', { game: g, flower: fl });
      }

      if (fl.bloomed) {
        /* 减速：每帧刷新单一标记，离开后 slowMs 自然失效 */
        for (j = 0; j < g.units.length; j++) {
          var su = g.units[j];
          if (su.dead || su.team === fl.team) continue;
          if (!flowerCovers(fl, su.body.position.x, su.body.position.y)) continue;
          su.flowerSlow = { until: g.time + fl.slowMs, mul: fl.slowMul };
        }
      }

      while (fl.bloomed && fl.t >= fl.nextTick && fl.t < fl.lifeMs) {
        fl.nextTick += fl.every;
        var tickOwner = fl.owner;
        /* 施放者站在自己的花里：回血 */
        if (fl.heal > 0 && tickOwner && !tickOwner.dead &&
            flowerCovers(fl, tickOwner.body.position.x, tickOwner.body.position.y)) {
          g.heal(tickOwner, fl.heal);
        }
        /* 敌方站在花里：掉血 */
        if (fl.dmg > 0) {
          var hl = g.hittables ? g.hittables() : g.units;
          for (k = 0; k < hl.length; k++) {
            var fue = hl[k];
            if (fue.dead || fue.team === fl.team || fue.flower) continue;
            if (!flowerCovers(fl, fue.body.position.x, fue.body.position.y)) continue;
            g.applyDamage(tickOwner, fue, fl.dmg, {
              kind: 'skill', skill: fl.skill, color: fl.color, dmgColor: fl.dmgColor,
              knock: 0, hitstop: 22
            });
          }
        }
        g.bus.emit('flowerTick', { game: g, flower: fl });
      }

      if (fl.t >= fl.lifeMs + fl.fadeMs) {
        fl.dead = true;
        list.splice(i, 1);
      }
    }
  }

  /* =========================================================
   * 壶中银河（八意永琳）：钉在地上的椭圆漩涡
   *   ① 吸人：圈内敌人被拉扯（弱吸 + 拖太远就猛拽），冲刺/刚被击退放行
   *   ② 吸弹：圈内非己方弹幕被卷向中心，贴到核心吞掉
   *   ③ 结算：每 every 毫秒对圈内所有敌人结算一次伤害
   * ========================================================= */
  function spawnGalaxy(g, opt) {
    if (!g.galaxies) g.galaxies = [];
    var gal = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      x: opt.x, y: opt.y,
      rx: opt.rx || 300, ry: opt.ry || 190,
      life: opt.life || 4000,
      dmg: opt.dmg || 20,
      every: opt.every || 1000,
      pull: opt.pull === undefined ? 2.4 : opt.pull,
      swirl: opt.swirl === undefined ? 1.1 : opt.swirl,
      grav: opt.grav === undefined ? 18 : opt.grav,
      leash: opt.leash === undefined ? 130 : opt.leash,
      yankMs: opt.yankMs === undefined ? 280 : opt.yankMs,
      color: opt.color || '#9b8cff',
      color2: opt.color2 || '#2a1b5e',
      dmgColor: opt.dmgColor || null,
      t: 0, dmgT: 0
    };
    g.galaxies.push(gal);
    return gal;
  }

  function updateGalaxies(g, ms) {
    var list = g.galaxies;
    if (!list || !list.length) return;
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停冻结 */
    var M = window.Matter;
    var gdt = ms / FRAME;

    for (var i = list.length - 1; i >= 0; i--) {
      var gal = list[i];
      gal.t += ms;
      gal.dmgT += ms;

      /* ① 吸人（位置级拉扯，由于物理步进后调用，不会被物理覆盖） */
      for (var j = 0; j < g.units.length; j++) {
        var gu = g.units[j];
        if (gu.dead || gu.team === gal.team) continue;
        var gp = gu.body.position;
        var gx = (gp.x - gal.x) / gal.rx, gy = (gp.y - gal.y) / gal.ry;
        var gq = Math.sqrt(gx * gx + gy * gy);
        if (gq > 1 && gu.galaxyCap !== gal) continue;      /* 原本就在圈外：不抓 */
        if (gu.dash || (gu.ai && gu.ai.knockT > g.time)) { gu.galaxyCap = null; continue; }
        gu.galaxyCap = gal;

        var gdx = gp.x - gal.x, gdy = gp.y - gal.y;
        var gdd = Math.sqrt(gdx * gdx + gdy * gdy) || 1e-4;
        var gnx = gdx / gdd, gny = gdy / gdd;
        var gtug = gu.galaxyTug;
        if (!gtug || gtug.gal !== gal) gtug = gu.galaxyTug = { gal: gal, yankUntil: 0 };
        var gIn;
        if (g.time < gtug.yankUntil) {
          gIn = gal.grav * gdt;                           /* 张：猛拽 */
        } else {
          gIn = g.speedOf(gu) * 0.55 * gdt;               /* 弛：弱吸 */
          if (gdd > gal.leash) gtug.yankUntil = g.time + gal.yankMs;
        }
        gIn = Math.min(gIn, Math.max(0, gdd - 20));
        var tx = gp.x - gnx * gIn, ty = gp.y - gny * gIn;

        /* 硬边界：不许跨出椭圆；夹回时剥掉朝外的法向速度 */
        var qx = (tx - gal.x) / gal.rx, qy = (ty - gal.y) / gal.ry;
        var q2 = Math.sqrt(qx * qx + qy * qy);
        if (q2 > 1) {
          var k = 1 / q2;
          tx = gal.x + (tx - gal.x) * k;
          ty = gal.y + (ty - gal.y) * k;
          var gv = gu.body.velocity;
          var gvn = gv.x * gnx + gv.y * gny;
          if (gvn > 0 && M) M.Body.setVelocity(gu.body, { x: gv.x - gvn * gnx, y: gv.y - gvn * gny });
        }
        if (M) M.Body.setPosition(gu.body, { x: tx, y: ty });
      }

      /* ② 吸弹：圈内非己方弹幕被卷向中心，贴到核心被吞 */
      var plist = g.projectiles;
      if (plist && plist.length) {
        for (var pi = plist.length - 1; pi >= 0; pi--) {
          var pp = plist[pi];
          if (pp.dead || pp.team === gal.team) continue;
          var pdx = pp.x - gal.x, pdy = pp.y - gal.y;
          var pq = (pdx * pdx) / (gal.rx * gal.rx) + (pdy * pdy) / (gal.ry * gal.ry);
          if (pq > 1) continue;
          var pd = Math.sqrt(pdx * pdx + pdy * pdy) || 1e-4;
          if (pd < 56) { pp.dead = true; continue; }      /* 贴到核心：被吞 */
          if (gal.pull > 0) {
            var pnx = pdx / pd, pny = pdy / pd;
            /* 吸向中心 + 切向漩涡，并带一点阻尼：弹幕螺旋旋入核心而不是永远绕圈 */
            pp.vx = (pp.vx + (-pnx * gal.pull - pny * gal.swirl) * gdt) * 0.93;
            pp.vy = (pp.vy + (-pny * gal.pull + pnx * gal.swirl) * gdt) * 0.93;
          }
        }
      }

      /* ③ 每 every 毫秒：圈内所有敌人结算一次 */
      while (gal.dmgT >= gal.every) {
        gal.dmgT -= gal.every;
        var hitN = 0;
        var hl = g.hittables ? g.hittables() : g.units;
        for (j = 0; j < hl.length; j++) {
          var gsE = hl[j];
          if (gsE.dead || gsE.team === gal.team) continue;
          var gsP = gsE.body.position;
          var sx = (gsP.x - gal.x) / gal.rx, sy = (gsP.y - gal.y) / gal.ry;
          if (sx * sx + sy * sy > 1.02) continue;
          g.applyDamage(gal.owner, gsE, gal.dmg, {
            kind: 'skill', skill: gal.skill, color: gal.color, dmgColor: gal.dmgColor,
            knock: 0, hitstop: 24
          });
          hitN++;
        }
        if (hitN) g.bus.emit('galaxyTick', { game: g, galaxy: gal });
      }

      if (!gal.owner || gal.owner.dead || gal.t >= gal.life) {
        list.splice(i, 1);
        for (j = 0; j < g.units.length; j++) {
          var cu = g.units[j];
          if (cu.galaxyCap === gal) cu.galaxyCap = null;
          if (cu.galaxyTug && cu.galaxyTug.gal === gal) cu.galaxyTug = null;
        }
      }
    }
  }

  /* =========================================================
   * 火柱（凯风快晴）：矩形范围延迟喷发的一次性伤害墙
   * ========================================================= */
  function spawnErupt(g, opt) {
    if (!g.erupts) g.erupts = [];
    var er = {
      owner: opt.owner || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      skill: opt.skill || null,
      x: opt.x, y: opt.y,
      halfW: opt.halfW || 200,
      halfH: opt.halfH || 150,
      dmg: opt.dmg === undefined ? 60 : opt.dmg,
      knock: opt.knock === undefined ? 14 : opt.knock,
      color: opt.color || '#ff6a12',
      dmgColor: opt.dmgColor || null,
      delay: opt.delay === undefined ? 240 : opt.delay,
      dur: opt.dur || 1500,
      t: 0, fired: false
    };
    g.erupts.push(er);
    return er;
  }

  function updateErupts(g, ms) {
    var list = g.erupts;
    if (!list || !list.length) return;
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停冻结 */

    for (var i = list.length - 1; i >= 0; i--) {
      var er = list[i];
      er.t += ms;
      if (!er.fired && er.t >= er.delay) {
        er.fired = true;
        var hl = g.hittables ? g.hittables() : g.units;
        for (var j = 0; j < hl.length; j++) {
          var ee = hl[j];
          if (ee.dead || ee.team === er.team) continue;
          if (Math.abs(ee.body.position.x - er.x) > er.halfW + ee.def.radius) continue;
          if (Math.abs(ee.body.position.y - er.y) > er.halfH + ee.def.radius) continue;
          g.applyDamage(er.owner, ee, er.dmg, {
            kind: 'skill', skill: er.skill, color: er.color, dmgColor: er.dmgColor,
            knock: er.knock, hitstop: 80
          });
        }
        g.bus.emit('erupt', {
          game: g, x: er.x, y: er.y, halfW: er.halfW, halfH: er.halfH, color: er.color
        });
      }
      if (er.t >= er.dur) list.splice(i, 1);
    }
  }

  /* =========================================================
   * 跃起砸地（凯风快晴）：空中无敌、不吃伤害；落地砸出冲击 + 延迟火柱
   * ========================================================= */
  function jumpSlam(g, u, opt) {
    var M = window.Matter;
    var p = u.body.position;
    if (u.air) return null;
    u.air = {
      t: 0,
      dur: opt.airMs === undefined ? 500 : opt.airMs,
      from: { x: p.x, y: p.y },
      land: { x: opt.land.x, y: opt.land.y },
      fireAt: opt.fireAt ? { x: opt.fireAt.x, y: opt.fireAt.y } : { x: opt.land.x, y: opt.land.y },
      mask: u.body.collisionFilter.mask,
      radius: opt.blastR === undefined ? 150 : opt.blastR,
      dmg: opt.dmg === undefined ? 60 : opt.dmg,
      knock: opt.knock === undefined ? 16 : opt.knock,
      dmgFire: opt.dmgFire === undefined ? 60 : opt.dmgFire,
      fireDelay: opt.fireDelay === undefined ? 240 : opt.fireDelay,
      fireHalfW: opt.fireHalfW || 200,
      fireHalfH: opt.fireHalfH || 150,
      fireLife: opt.fireLife === undefined ? 1500 : opt.fireLife,
      color: opt.color || u.def.color,
      dmgColor: opt.dmgColor || null,
      skill: opt.skill || null
    };
    if (M) {
      u.body.collisionFilter.mask = 0;
      M.Body.setVelocity(u.body, { x: 0, y: 0 });
    }
    if (u.ai) {
      u.ai.knockT = g.time + u.air.dur + 120;
      u.ai.wasKnocked = true;
    }
    g.bus.emit('jump', { game: g, unit: u, x: p.x, y: p.y, color: u.air.color });
    return u.air;
  }

  function landSlam(g, u) {
    var M = window.Matter;
    var a = u.air;
    if (!a) return;
    u.air = null;
    if (M && u.body) {
      u.body.collisionFilter.mask = a.mask;
      M.Body.setPosition(u.body, { x: a.land.x, y: a.land.y });
      M.Body.setVelocity(u.body, { x: 0, y: 0 });
    }
    var hl = g.hittables ? g.hittables() : g.units;
    for (var i = 0; i < hl.length; i++) {
      var e = hl[i];
      if (e.dead || e.team === u.team) continue;
      if (U.dist(e.body.position, a.land) < a.radius + e.def.radius) {
        g.applyDamage(u, e, a.dmg, {
          kind: 'skill', skill: a.skill, color: a.color, dmgColor: a.dmgColor,
          knock: a.knock, hitstop: 100
        });
      }
    }
    spawnErupt(g, {
      owner: u, team: u.team, skill: a.skill,
      x: a.fireAt.x, y: a.fireAt.y,
      halfW: a.fireHalfW, halfH: a.fireHalfH,
      dmg: a.dmgFire, delay: a.fireDelay, dur: a.fireLife,
      color: a.color, dmgColor: a.dmgColor, knock: 14
    });
    g.bus.emit('slam', {
      game: g, unit: u, x: a.land.x, y: a.land.y, radius: a.radius, color: a.color
    });
  }

  function updateAir(g, ms) {
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停冻结 */
    for (var i = 0; i < g.units.length; i++) {
      var u = g.units[i];
      if (!u.air) continue;
      if (u.dead) {
        if (u.body) u.body.collisionFilter.mask = u.air.mask;
        u.air = null;
        continue;
      }
      u.air.t += ms;
      if (u.air.t >= u.air.dur) landSlam(g, u);
    }
  }

  /* =========================================================
   * 限时强化（无双风神）：残影通知 + 贴身追加伤害
   * 移速倍率由 Game.speedOf 读 u.haste.spdMul，普攻间隔由 AI.tryAttack 读 atkCdMul
   * ========================================================= */
  function updateHastes(g, ms) {
    if (g.tstopActive && g.tstopActive().length > 0) return;   /* 时停整段跳过 */

    for (var i = 0; i < g.units.length; i++) {
      var hu = g.units[i];
      if (hu.dead || !hu.haste) continue;
      if (g.time >= hu.haste.until) { hu.haste = null; continue; }
      var hst = hu.haste;

      hst.t -= ms;
      if (hst.t <= 0) {
        hst.t = hst.every || 40;
        g.bus.emit('ghostTrail', {
          game: g, unit: hu, x: hu.body.position.x, y: hu.body.position.y, color: hst.color
        });
      }

      if (hst.touchDmg > 0) {
        var hl = g.hittables ? g.hittables() : g.units;
        for (var j = 0; j < hl.length; j++) {
          var te = hl[j];
          if (te.dead || te.team === hu.team || te.flower) continue;
          if (U.dist(te.body.position, hu.body.position) >=
              te.def.radius + hu.def.radius + 12) continue;

          var lastTouch = -1, touchIdx = -1;
          for (var r = 0; r < hst.touchRec.length; r++) {
            if (hst.touchRec[r].u === te) {
              lastTouch = hst.touchRec[r].at;
              touchIdx = r;
              break;
            }
          }
          if (lastTouch >= 0 && g.time - lastTouch < (hst.touchCd || 400)) continue;
          if (touchIdx >= 0) hst.touchRec[touchIdx].at = g.time;
          else hst.touchRec.push({ u: te, at: g.time });

          g.applyDamage(hu, te, hst.touchDmg, {
            kind: 'skill', skill: hst.skill, color: hst.color, dmgColor: hst.dmgColor,
            knock: 0, hitstop: 40
          });
          g.bus.emit('hasteHit', {
            game: g, unit: hu, target: te, x: te.body.position.x, y: te.body.position.y,
            color: hst.color
          });
        }
      }
    }
  }

  function update(g, ms) {
    updateDashes(g, ms);
    updateProjectiles(g, ms);
    updateMists(g, ms);
    updateAoes(g, ms);
    updateSlashes(g, ms);
    updateFlowers(g, ms);
    updateErupts(g, ms);
    updateAir(g, ms);
    updateHastes(g, ms);
  }

  /* 物理步进之后调用：边界类修正（蔷薇）与位置级拉扯（银河）必须放在物理之后 */
  function postUpdate(g, ms) {
    updateRoses(g);
    updateGalaxies(g, ms);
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
    spawnFlower: spawnFlower,
    flowerCovers: flowerCovers,
    breakFlower: breakFlower,
    spawnGalaxy: spawnGalaxy,
    spawnErupt: spawnErupt,
    jumpSlam: jumpSlam,
    landSlam: landSlam,
    update: update,
    postUpdate: postUpdate
  };
});
