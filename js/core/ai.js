/* =========================================================
 * js/core/ai.js — 弹球式漫游 / 缠斗 AI + 普攻（模块 core/ai）
 * ---------------------------------------------------------
 * 从旧版 ai.js 迁入的通用部分（去掉了技能专属判断：隐身、跃起、狂化、
 * 蔷薇 / 银河边界等留给 P3 以钩子形式接回）。
 *
 * 观感：roam 锁死航向直线走，撞墙才折射；贴够近进入 engage 追打，
 * 打一阵 / 被打飞后脱离继续漫游。
 * 所有随机都走 g.rng（逻辑随机流），不使用 Math.random。
 * ========================================================= */
TBP.define('core/ai', ['core/math'], function (U) {
  'use strict';

  var M = window.Matter;

  function num(v, dft) { return v === undefined ? dft : v; }

  /* 普攻开关：
     move  = 只走位，不打
     skill = 走位 + 技能；普攻按单位自己的 basic 开关
     fight = 全员普攻
     本阶段（P2）还没有技能逻辑，'skill' 与 'fight' 的差别只在 basic=false 的单位 */
  function attackOn(g, u) {
    if (g.mode === 'move') return false;
    if (g.mode === 'fight') return true;
    return !!(u.def && u.def.basic);
  }
  function roamOnly(g, u) { return !attackOn(g, u); }

  /* ============ 撞墙：按入射角反射，只在撞到的那一帧改航向 ============ */
  function wallBounce(g, u) {
    var a = g.arena, p = u.body.position, r = u.def.radius, m = 5;
    var sx = 0, sy = 0;

    if (p.x - r <= a.x + m) sx = 1;
    else if (p.x + r >= a.x + a.w - m) sx = -1;
    if (p.y - r <= a.y + m) sy = 1;
    else if (p.y + r >= a.y + a.h - m) sy = -1;
    if (!sx && !sy) return null;

    var c = u.def.ai || {};
    var chaos = num(c.chaos, 0.3);
    var ai = u.ai;
    var h = ai.heading;

    if (sx) h.x = Math.abs(h.x) * sx;
    if (sy) h.y = Math.abs(h.y) * sy;

    /* 入射角太贴墙时抬一点，否则会沿墙蹭很久 */
    if (sx && Math.abs(h.x) < 0.26) h.x = 0.26 * sx;
    if (sy && Math.abs(h.y) < 0.26) h.y = 0.26 * sy;

    /* 反射角带一点随机，避免周期性死轨迹 */
    h = U.rot(U.norm(h), g.rng.range(-1, 1) * (0.10 + chaos * 0.16));
    if (sx) h.x = Math.abs(h.x) * sx;
    if (sy) h.y = Math.abs(h.y) * sy;

    ai.heading = U.norm(h);
    ai.bounces = (ai.bounces || 0) + 1;
    return { sx: sx, sy: sy };
  }

  /* ============ 缠斗时的速度控制（带转向惯性） ============ */
  function steerTo(g, u, dir, speed, ms, turnMul) {
    var v = u.body.velocity;
    var vDes = { x: dir.x * speed, y: dir.y * speed };
    var dv = { x: vDes.x - v.x, y: vDes.y - v.y };
    var l = U.len(dv);
    var maxDv = Math.max(0.4, u.def.turn || 0.5) * 1.7 * (ms / 16.67) * (turnMul || 1);
    if (l > maxDv) dv = U.mul(dv, maxDv / l);

    var nv = { x: v.x + dv.x, y: v.y + dv.y };
    var cap = Math.max(g.rules.maxSpeed, speed * 1.15);
    var sp = U.len(nv);
    if (sp > cap) nv = U.mul(nv, cap / sp);
    M.Body.setVelocity(u.body, nv);
  }

  /* ============ 贴墙时的离墙推力（缠斗分支用） ============ */
  function wallPush(g, u) {
    var a = g.arena, p = u.body.position, r = u.def.radius, m = 130;
    var push = { x: 0, y: 0 };
    if (p.x - r < a.x + m) push.x += (a.x + m - (p.x - r)) / m;
    if (p.x + r > a.x + a.w - m) push.x -= ((p.x + r) - (a.x + a.w - m)) / m;
    if (p.y - r < a.y + m) push.y += (a.y + m - (p.y - r)) / m;
    if (p.y + r > a.y + a.h - m) push.y -= ((p.y + r) - (a.y + a.h - m)) / m;
    return push;
  }

  /* ============ 撞墙后的折射修正：近战朝对手掰，远战朝反方向掰 ============ */
  function bounceSteer(g, u, t, wall) {
    var c = u.def.ai || {};
    var style = c.style === 'ranged' ? 'ranged' : 'melee';
    var sx = wall.sx, sy = wall.sy;
    var ai = u.ai;
    var h = ai.heading;

    if (t && !t.dead) {
      var p = u.body.position, tp = t.body.position;
      var toT = U.norm(U.sub(tp, p));
      var want = style === 'ranged' ? { x: -toT.x, y: -toT.y } : toT;

      /* 意图方向如果会把自己按回墙上，改成沿墙切向 */
      if (sx && want.x * sx < 0.10) { want.x = 0.10 * sx; want = U.norm(want); }
      if (sy && want.y * sy < 0.10) { want.y = 0.10 * sy; want = U.norm(want); }

      var edge = U.dist(p, tp) - u.def.radius - t.def.radius;
      var keep = num(c.keepAway, 420);
      var urge = style === 'ranged' ? U.clamp(1 - edge / keep, 0, 1) : 1;

      var bias = num(c.bounceBias, style === 'ranged' ? 0.34 : 0.42) * urge;
      var jitter = num(c.bounceJitter, style === 'ranged' ? 0.24 : 0.18);

      /* 太久没碰头 → 折射掰得更准，逼它们重新相遇 */
      var bored = U.clamp((g.time - (ai.lastMeet || 0) - 3200) / 3200, 0, 1);
      if (bored > 0) {
        bias = Math.max(bias, bored * (style === 'ranged' ? 0.55 : 0.85));
        jitter *= 1 - bored * 0.7;
      }

      var cross = h.x * want.y - h.y * want.x;
      var dot = h.x * want.x + h.y * want.y;
      var rot = Math.atan2(cross, dot) * bias + g.rng.range(-1, 1) * jitter;
      h = U.rot(h, rot);
    }

    if (sx && h.x * sx < 0.34) h.x = 0.34 * sx;
    if (sy && h.y * sy < 0.34) h.y = 0.34 * sy;
    ai.heading = U.norm(h);
  }

  /* ============ 没有目标（敌人全灭之前理论上不会发生） ============ */
  function blindRoam(g, u) {
    var ai = u.ai, c = u.def.ai || {};
    if (g.stunned(u)) { M.Body.setVelocity(u.body, { x: 0, y: 0 }); return; }

    var wall = wallBounce(g, u);
    if (wall) bounceSteer(g, u, null, wall);

    var sp = g.speedOf(u) * num(c.roamSpeed, 1);
    if (u.recover > 0) sp *= 0.55;
    M.Body.setVelocity(u.body, { x: ai.heading.x * sp, y: ai.heading.y * sp });
  }

  /* ============ 隐身中的随机游走（本我解放） ============ */
  function veilWalk(g, u, ms) {
    var v = u.veil, ai = u.ai;
    var p = u.body.position, r = u.def.radius, a = g.arena;
    u.target = null;
    if (g.stunned(u)) { M.Body.setVelocity(u.body, { x: 0, y: 0 }); return; }

    v.nextTurn = (v.nextTurn || 0) - ms;
    if (v.nextTurn <= 0 || !v.head) {
      v.nextTurn = g.rng.range(200, 380);
      var ang = g.rng.range(0, Math.PI * 2);
      v.head = { x: Math.cos(ang), y: Math.sin(ang) };
    }
    var h = v.head;
    var m = r + 46;
    if (p.x - r < a.x + m && h.x < 0) h.x = Math.abs(h.x);
    else if (p.x + r > a.x + a.w - m && h.x > 0) h.x = -Math.abs(h.x);
    if (p.y - r < a.y + m && h.y < 0) h.y = Math.abs(h.y);
    else if (p.y + r > a.y + a.h - m && h.y > 0) h.y = -Math.abs(h.y);
    h = U.norm(h);
    v.head = h;

    var sp = g.speedOf(u) * 1.15;
    M.Body.setVelocity(u.body, { x: h.x * sp, y: h.y * sp });
    ai.heading = h;
  }

  /* ============ 单个单位：状态机 + 走位 ============ */
  function updateUnit(g, u, ms) {
    var ai = u.ai;
    var R = g.rules;
    var c = u.def.ai || {};

    /* 跃起（凯风快晴）：空中不接管移动（速度已清零、碰撞已摘掉），落地由 landSlam 归位 */
    if (u.air) return;
    /* 被列车顶着：位置由列车接管 */
    if (u.trainPush) { M.Body.setVelocity(u.body, { x: 0, y: 0 }); return; }
    /* 隐身（本我解放）：随机游走，不追不打 */
    if (u.veil) { veilWalk(g, u, ms); return; }

    var aggr = num(c.aggression, 0.6);
    var caut = num(c.caution, 0.5);

    var t = g.pickTarget(u);
    u.target = t;
    if (!t) { blindRoam(g, u); return; }

    var p = u.body.position;
    var tp = t.body.position;
    var edge = U.dist(p, tp) - u.def.radius - t.def.radius;

    if (edge < 300) ai.lastMeet = g.time;

    /* --- 被击退中：交给物理飞，飞完再把速度方向接回航向 --- */
    if (g.time < ai.knockT) { ai.wasKnocked = true; return; }
    if (ai.wasKnocked) {
      ai.wasKnocked = false;
      var v0 = u.body.velocity, l0 = U.len(v0);
      if (l0 > 1) ai.heading = { x: v0.x / l0, y: v0.y / l0 };
    }

    if (g.stunned(u)) { M.Body.setVelocity(u.body, { x: 0, y: 0 }); return; }

    /* --- 状态机：roam <-> engage --- */
    var engageAt = R.engagePad * num(c.engagePad, 1);
    /* 狂化（不死鸟复活后）：隔着半场就开始扑 */
    var rage = u.rage;
    if (rage) engageAt = Math.max(engageAt, rage.pad || 620);

    if (roamOnly(g, u)) {
      ai.mode = 'roam';
    } else if (ai.mode === 'roam') {
      if (edge <= engageAt && (rage || g.time > ai.calmUntil)) {
        ai.mode = 'engage';
        ai.engageT = 0;
        ai.fatigueT = 0;
        ai.fatigue = g.rng.range(1600, 2600) * (0.7 + aggr * 0.5);
      }
    } else {
      ai.engageT += ms;

      var leave = false;
      if (!rage) {
        leave = edge > R.disengagePad;
        if (!leave && edge > R.rangePad * 3 && ai.engageT > 2200) leave = true;
        if (!leave && ai.engageT > ai.fatigue) {
          ai.fatigueT += ms;
          if (ai.fatigueT > 400 + (1 - caut) * 420) leave = true;
        }
      }

      if (leave) {
        ai.mode = 'roam';
        ai.calmUntil = g.time + g.rng.range(2600, 4000) * (1.3 - aggr * 0.35);

        var away = U.norm(U.sub(p, tp));
        ai.heading = U.norm(U.rot(away, g.rng.range(-0.55, 0.55)));

        /* 给一记推力再交给物理：视觉上是"被弹开"而不是急转 */
        var sp0 = g.speedOf(u) * 1.5;
        M.Body.setVelocity(u.body, { x: ai.heading.x * sp0, y: ai.heading.y * sp0 });
        ai.knockT = g.time + 180;
        ai.wasKnocked = true;
        return;
      }
    }

    /* --- 移动 --- */
    var speed = g.speedOf(u);
    if (u.recover > 0) speed *= 0.55;

    if (c.style === 'ranged') {
      var keep = num(c.keepAway, 420);
      speed *= 1 + U.clamp(1 - edge / keep, 0, 1) * 0.38;
    } else if (edge < 300) {
      speed *= 1.10;
    }

    if (ai.mode === 'roam') {
      var wall = wallBounce(g, u);
      if (wall) bounceSteer(g, u, t, wall);

      var rs = num(c.roamSpeed, 1);
      M.Body.setVelocity(u.body, { x: ai.heading.x * speed * rs, y: ai.heading.y * speed * rs });
    } else {
      var dir = U.norm(U.sub(tp, p));
      var push = wallPush(g, u);
      if (push.x || push.y) dir = U.norm(U.add(dir, U.mul(push, 0.9)));
      var mul = 1.06;
      if (edge < R.rangePad * 0.5) mul = rage ? 0.50 : 0.35;
      steerTo(g, u, dir, speed * mul, ms, rage ? 1.6 : 1);
      ai.heading = dir;
    }
  }

  /* ============ 普攻 ============ */
  function tryAttack(g, u) {
    if (u.veil || u.trainPush) return;
    var t = u.target;
    if (!t || t.dead) return;
    if (u.recover > 0 || u.cd > 0 || g.stunned(u)) return;

    var R = g.rules;
    var p = u.body.position;
    var reach = u.def.radius + t.def.radius + R.rangePad;
    if (U.dist(p, t.body.position) > reach) return;

    u.cd = R.cooldown;
    /* 限时强化（无双风神）：普攻间隔倍率只乘在这一处，不改全局规则 */
    if (u.haste && u.haste.until > g.time) u.cd *= u.haste.atkCdMul || 1;
    u.recover = R.recover;
    t.recover = Math.max(t.recover, R.recover * 0.55);

    var atk = u.atkNow || u.def.atk;
    g.bus.emit('attack', { game: g, unit: u, target: t });
    g.applyDamage(u, t, atk, { kind: 'hit', knock: R.knockback });
  }

  /* ============ 入口：每帧由 Game.step 调用 ============ */
  function update(g, ms) {
    /* 开场缓冲：站定，别一上来就飘 */
    if (g.startT > 0) {
      for (var i = 0; i < g.units.length; i++) {
        var u0 = g.units[i];
        if (!u0.dead) M.Body.setVelocity(u0.body, { x: 0, y: 0 });
      }
      return;
    }

    for (var j = 0; j < g.units.length; j++) {
      var u = g.units[j];
      if (u.dead) continue;
      updateUnit(g, u, ms);
      if (attackOn(g, u)) tryAttack(g, u);
    }
  }

  return {
    update: update,
    updateUnit: updateUnit,
    tryAttack: tryAttack,
    attackOn: attackOn,
    roamOnly: roamOnly,
    wallBounce: wallBounce,
    steerTo: steerTo,
    wallPush: wallPush,
    bounceSteer: bounceSteer
  };
});
