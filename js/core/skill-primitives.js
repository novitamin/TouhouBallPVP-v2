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
        if (p.bounce > 0) p.bounce--;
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
        g.applyDamage(p.owner, u, p.dmg, {
          kind: 'skill', skill: p.skill, color: p.color, dmgColor: p.dmgColor,
          knock: p.knock, hitstop: p.knock ? 60 : 40
        });
        if (p.pierce > 0) p.pierce--;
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

  /* ---------- 光束：瞬时直线判定 ---------- */
  function beam(g, owner, dir, length, width, dmg, opt) {
    opt = opt || {};
    var a = owner.body.position;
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
        knock: opt.knock || 0, hitstop: opt.hitstop !== undefined ? opt.hitstop : 70
      });
    }
    g.bus.emit('beam', {
      game: g, owner: owner, skill: opt.skill || null,
      x: a.x, y: a.y, dir: { x: dir.x, y: dir.y },
      length: length, width: width, color: opt.color || '#ffffff'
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

  /* ---------- 突进：沿方向高速冲刺，撞到第一个敌人即结算并停下 ---------- */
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
        u.dash = null;
        break;
      }
    }
  }

  function update(g, ms) {
    updateDashes(g, ms);
    updateProjectiles(g, ms);
  }

  return {
    spawnProjectile: spawnProjectile,
    beam: beam,
    areaDamage: areaDamage,
    dash: dash,
    update: update
  };
});
