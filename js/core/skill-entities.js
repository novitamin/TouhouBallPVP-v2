/* =========================================================
 * js/core/skill-entities.js — 技能实体原语（模块 core/skill-entities）
 * ---------------------------------------------------------
 * 承接后半批技能需要的「场上有形之物」，全部是确定性纯逻辑（不碰 DOM）：
 *   · 人偶    spawnDoll / breakDoll / hurtDoll / bombBlast / dollsInCircle
 *   · 残影    spawnEcho（纯视觉，只是第二个枪口）
 *   · 结界波  spawnWave（同心波纹 + 撞墙镜像弧）
 *   · 竖墙    spawnSurge（摩西开海：光柱 / 横扫浪）
 *   · 神签    spawnSlip（暴乱神签：延迟出手 → 抛空 → 炸开结算）
 *   · 列车    spawnTrain（废弃列车：矩形车体冲撞 + 顶人到墙）
 *   · 隙间    spawnGap（纯视觉）
 *   · 爱心回收 recallHearts（本我解放第二段）
 *   · 火焰护体 updateAuras（不死鸟复活后贴身灼烧）
 * 人偶是「伪单位」：进 hittables 可被弹幕/范围打掉，不进 units 不参与索敌与胜负。
 * 每帧由 Game.step 调用 update(g, ms)；任意时停生效期间整体冻结。
 * ========================================================= */
TBP.define('core/skill-entities', ['core/math', 'core/skill-primitives'], function (U, Prims) {
  'use strict';

  var FRAME = 1000 / 60;

  function frozen(g) {
    return !!(g.tstopActive && g.tstopActive().length > 0);
  }

  /* =========================================================
   * 人偶（爱丽丝「人偶操纵」「歌利亚人偶」）
   * ========================================================= */
  function spawnDoll(g, opt) {
    if (!g.dolls) g.dolls = [];
    var r = opt.r || 26;
    var hp = opt.hp || 60;
    var from = opt.from || { x: opt.x, y: opt.y };
    var d = {
      doll: true,
      owner: opt.owner || null,
      skill: opt.skill || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      kind: opt.kind || 'shanghai',
      name: opt.name || '',
      dead: false,
      hp: hp, hpMax: hp, flash: 0, lastHitAt: -1,
      status: [],
      skills: [],
      recover: 0,
      def: { radius: r },
      body: { position: { x: opt.x, y: opt.y }, velocity: { x: 0, y: 0 } },
      r: r,
      x: from.x, y: from.y,
      sx: from.x, sy: from.y,
      tx: opt.x, ty: opt.y,
      flyMs: opt.flyMs === undefined ? 260 : opt.flyMs,
      flyT: 0,
      life: opt.life || 6000,
      t: 0,
      every: opt.every || 800,
      fireT: opt.every || 800,
      dmg: opt.dmg || 10,
      range: opt.range || 900,
      bulletSpeed: opt.bulletSpeed || 22,
      homing: opt.homing === undefined ? 0 : opt.homing,
      beamW: opt.beamW || 14,
      color: opt.color || '#ff8fb0',
      walk: opt.walk || 0,
      walkAng: null,
      bomb: opt.bomb || null,
      exploding: false,
      born: g.time
    };
    g.dolls.push(d);
    g.bus.emit('dollSpawn', { game: g, doll: d });
    return d;
  }

  function breakDoll(g, d, opt) {
    if (!d || d.dead) return;
    opt = opt || {};
    d.dead = true;
    var i = (g.dolls || []).indexOf(d);
    if (i >= 0) g.dolls.splice(i, 1);
    g.bus.emit('dollBreak', { game: g, doll: d, big: !!opt.big });
  }

  function hurtDoll(g, d, amount, opt) {
    opt = opt || {};
    if (!d || d.dead) return 0;
    var dmg = Math.max(1, Math.round(amount));
    d.hp -= dmg;
    d.flash = 120;
    g.bus.emit('dollHit', { game: g, doll: d, amount: dmg, color: opt.color || d.color });
    if (d.hp <= 0) {
      if (d.bomb) bombBlast(g, d, d.bomb.halfOnDeath === false ? 1 : 0.5);
      else breakDoll(g, d, { big: true });
    }
    return dmg;
  }

  /* 被 applyDamage 打空血时由 Game.kill 转到这里 */
  function dollKilled(g, d) {
    if (!d || d.dead) return;
    if (d.bomb) bombBlast(g, d, d.bomb.halfOnDeath === false ? 1 : 0.5);
    else breakDoll(g, d, { big: true });
  }

  function bombBlast(g, d, mult) {
    if (!d || d.dead || d.exploding) return;
    var b = d.bomb;
    if (!b) { breakDoll(g, d, { big: true }); return; }
    d.exploding = true;
    var m = mult === undefined ? 1 : mult;
    var dmg = Math.round((b.dmg || 0) * m);
    var r = b.r || 260;
    var col = b.color || '#ff5f8f';

    for (var i = 0; i < g.units.length; i++) {
      var eu = g.units[i];
      if (eu.dead || eu.team === d.team) continue;
      if (U.dist(eu.body.position, { x: d.x, y: d.y }) > r + eu.def.radius) continue;
      g.applyDamage(d.owner, eu, dmg, {
        kind: 'skill', skill: d.skill || null, color: col, dmgColor: col,
        knock: b.knock || 0, hitstop: 90
      });
    }
    /* 对手的人偶也一起炸掉 */
    dollsInCircle(g, d.team, d.x, d.y, r, dmg, { color: col });
    g.bus.emit('bomb', { game: g, x: d.x, y: d.y, radius: r, color: col, mult: m });
    breakDoll(g, d, { big: true });
  }

  function dollsInCircle(g, team, x, y, r, dmg, opt) {
    var n = 0;
    var list = (g.dolls || []).slice();
    for (var i = list.length - 1; i >= 0; i--) {
      var d = list[i];
      if (d.dead || d.team === team) continue;
      if (U.dist({ x: d.x, y: d.y }, { x: x, y: y }) > r + d.r) continue;
      hurtDoll(g, d, dmg, opt);
      n++;
    }
    return n;
  }

  function updateDolls(g, ms) {
    var list = g.dolls;
    if (!list || !list.length) return;
    var M = window.Matter;
    var snap = list.slice();
    for (var i = snap.length - 1; i >= 0; i--) {
      var dl = snap[i];
      if (!dl || dl.dead) continue;
      dl.t += ms;
      if (dl.flash > 0) dl.flash = Math.max(0, dl.flash - ms);
      g.tickStatus(dl, ms);
      if (dl.dead) continue;

      /* 主人没了：偶跟着散 */
      if (!dl.owner || dl.owner.dead) {
        if (dl.bomb) breakDoll(g, dl, { big: true });
        else breakDoll(g, dl);
        continue;
      }

      /* 到寿：炸弹到点也炸 */
      if (dl.t >= dl.life) {
        if (dl.bomb) bombBlast(g, dl, 1);
        else breakDoll(g, dl);
        continue;
      }

      dl.fireT -= ms;

      /* 飞行段：从主人身上滑到落点（ease-out），不开火 */
      if (dl.flyT < dl.flyMs) {
        dl.flyT = Math.min(dl.flyMs, dl.flyT + ms);
        var fk = dl.flyMs > 0 ? dl.flyT / dl.flyMs : 1;
        var fe = 1 - (1 - fk) * (1 - fk);
        dl.x = dl.sx + (dl.tx - dl.sx) * fe;
        dl.y = dl.sy + (dl.ty - dl.sy) * fe;
        if (dl.flyT >= dl.flyMs) { dl.x = dl.tx; dl.y = dl.ty; }
        if (dl.fireT < 0) dl.fireT = 0;
        dl.body.position.x = dl.x;
        dl.body.position.y = dl.y;
        continue;
      }

      dl.body.position.x = dl.x;
      dl.body.position.y = dl.y;

      /* 自走爆弹（歌利亚）：朝最近的敌人挪，贴身即引爆 */
      if (dl.walk > 0) {
        var wt = g.enemyOf(dl.team, dl.x, dl.y);
        if (wt && !wt.dead) {
          var wp = wt.body.position;
          var wa = Math.atan2(wp.y - dl.y, wp.x - dl.x);
          if (dl.walkAng === null || dl.walkAng === undefined) dl.walkAng = wa;
          var wdiff = ((wa - dl.walkAng + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          dl.walkAng += wdiff * Math.min(1, ms / 120);

          var wstep = dl.walk * ms / 1000;
          dl.x += Math.cos(dl.walkAng) * wstep;
          dl.y += Math.sin(dl.walkAng) * wstep;

          var WA = g.arena;
          dl.x = U.clamp(dl.x, WA.x + dl.r, WA.x + WA.w - dl.r);
          dl.y = U.clamp(dl.y, WA.y + dl.r, WA.y + WA.h - dl.r);
          dl.body.position.x = dl.x;
          dl.body.position.y = dl.y;

          if (U.dist(wp, { x: dl.x, y: dl.y }) <= dl.r + (wt.def.radius || 0) * 0.9) {
            bombBlast(g, dl, 1);
            continue;
          }
        }
        continue;
      }

      /* 开火 */
      if (dl.fireT > 0) continue;
      var foe = g.enemyOf(dl.team, dl.x, dl.y);
      if (!foe) continue;
      var fp = foe.body.position;
      var fd = U.dist(fp, { x: dl.x, y: dl.y });
      if (fd > dl.range) continue;
      dl.fireT = dl.every;

      var fa = Math.atan2(fp.y - dl.y, fp.x - dl.x);
      if (dl.kind === 'hourai') {
        /* 蓬莱：瞄准对手的细激光（开火点是偶，归属是主人） */
        Prims.beam(g, dl.owner, { x: Math.cos(fa), y: Math.sin(fa) },
          fd + 60, dl.beamW, dl.dmg, {
            from: { x: dl.x, y: dl.y },
            skill: dl.skill, color: dl.color, dmgColor: dl.color,
            knock: 0, hitstop: 18
          });
      } else {
        /* 上海：追踪弹（每帧自动锁最近敌人） */
        Prims.spawnProjectile(g, {
          owner: dl.owner, team: dl.team, skill: dl.skill,
          x: dl.x + Math.cos(fa) * (dl.r + 6),
          y: dl.y + Math.sin(fa) * (dl.r + 6),
          vx: Math.cos(fa) * dl.bulletSpeed,
          vy: Math.sin(fa) * dl.bulletSpeed,
          speed: dl.bulletSpeed,
          homing: dl.homing,
          ang: fa,
          r: 12, dmg: dl.dmg, color: dl.color, dmgColor: dl.color,
          life: 1700, knock: 3
        });
      }
      g.bus.emit('dollFire', { game: g, doll: dl, x: dl.x, y: dl.y, color: dl.color });
    }
  }

  /* =========================================================
   * 残影（狂视调律）：纯视觉的第二枪口
   * ========================================================= */
  function spawnEcho(g, opt) {
    if (!g.echoes) g.echoes = [];
    var u = opt.owner;
    var e = {
      echo: true,
      owner: u,
      inst: opt.inst || null,
      x: opt.x, y: opt.y,
      r: opt.r || (u ? u.def.radius : 70),
      color: opt.color || (u ? u.def.color : '#ffffff'),
      face: opt.face || 1,
      t: 0,
      life: opt.life || 1800,
      fadeMs: opt.fadeMs || 340,
      fade: 1,
      charge: 0,
      fired: false,
      dead: false
    };
    g.echoes.push(e);
    return e;
  }

  function updateEchoes(g, ms) {
    var list = g.echoes;
    if (!list || !list.length) return;
    for (var i = list.length - 1; i >= 0; i--) {
      var ec = list[i];
      if (ec.dead) { list.splice(i, 1); continue; }
      ec.t += ms;
      var owner = ec.owner;
      if (!owner || owner.dead) ec.t = Math.max(ec.t, ec.life - ec.fadeMs * 0.6);
      var left = ec.life - ec.t;
      if (left <= 0) { ec.dead = true; list.splice(i, 1); continue; }
      ec.fade = U.clamp(left / ec.fadeMs, 0, 1);
    }
  }

  /* =========================================================
   * 结界波（八云紫「境界波」）
   * ========================================================= */
  function spawnWave(g, opt) {
    if (!g.waves) g.waves = [];
    var count = Math.max(1, (opt.count | 0) || 1);
    var gap = opt.gap || 0;
    var rings = [];
    for (var i = 0; i < count; i++) {
      rings.push({
        x: opt.x, y: opt.y,
        off: i * gap,
        spawnR: 0,
        hitList: [],
        mirror: false,
        walls: 0
      });
    }
    var speed = opt.speed || 1.5;
    var w = {
      owner: opt.owner || null,
      skill: opt.skill || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      x: opt.x, y: opt.y,
      r: 0,
      max: opt.max || 600,
      speed: speed,
      width: opt.width || 34,
      count: count,
      gap: gap,
      dmg: opt.dmg || 40,
      color: opt.color || '#b18cf0',
      dmgColor: opt.dmgColor || null,
      knock: opt.knock || 0,
      bounces: opt.bounces || 0,
      hitMax: opt.hitMax || 0,
      life: opt.life || Math.round(((opt.max || 600) / speed) * 1.35),
      rings: rings,
      t: 0
    };
    g.waves.push(w);
    return w;
  }

  function updateWaves(g, ms) {
    var list = g.waves;
    if (!list || !list.length) return;
    var A = g.arena;
    for (var i = list.length - 1; i >= 0; i--) {
      var wv = list[i];
      wv.t += ms;
      wv.r += wv.speed * ms;
      if (wv.t > wv.life) { list.splice(i, 1); continue; }

      for (var ri = 0; ri < wv.rings.length; ri++) {
        var rg = wv.rings[ri];
        var rr = wv.r - rg.off;
        if (rr <= 0 || rr > wv.max) continue;

        /* 撞墙反射：每条本体波纹每面墙只折一次，圆心落在墙上，半径从 0 重长 */
        if (wv.bounces > 0 && !rg.mirror) {
          var wl = [
            [4, rg.x - A.x, A.x, rg.y],
            [8, A.x + A.w - rg.x, A.x + A.w, rg.y],
            [1, rg.y - A.y, rg.x, A.y],
            [2, A.y + A.h - rg.y, rg.x, A.y + A.h]
          ];
          for (var wi = 0; wi < wl.length; wi++) {
            var ww = wl[wi];
            if (rg.walls & ww[0]) continue;
            if (ww[1] <= 1) continue;
            if (rr < ww[1]) continue;
            rg.walls |= ww[0];
            wv.rings.push({
              x: ww[2], y: ww[3],
              off: wv.r,
              spawnR: 0,
              hitList: [],
              mirror: true,
              walls: 0
            });
            g.bus.emit('waveReflect', { game: g, x: ww[2], y: ww[3], color: wv.color });
          }
        }

        /* 命中：每条波前各自结算，同一波前同一目标只打一次 */
        var hl = g.hittables ? g.hittables() : g.units;
        for (var j = 0; j < hl.length; j++) {
          var wu = hl[j];
          if (wu.dead || wu.team === wv.team) continue;
          if (rg.hitList.indexOf(wu) >= 0) continue;
          if (Math.abs(U.dist(wu.body.position, rg) - rr) >= wv.width / 2 + wu.def.radius) continue;

          if (wv.hitMax > 0) {
            var got = 0;
            for (var rk = 0; rk < wv.rings.length; rk++) {
              if (wv.rings[rk].hitList.indexOf(wu) >= 0) got++;
            }
            if (got >= wv.hitMax) { rg.hitList.push(wu); continue; }
          }

          rg.hitList.push(wu);
          g.applyDamage(wv.owner, wu, wv.dmg, {
            kind: 'skill', skill: wv.skill, knock: wv.knock,
            color: wv.color, dmgColor: wv.dmgColor, hitstop: 62
          });
        }
      }
    }
  }

  /* =========================================================
   * 竖墙（摩西开海）：光柱（speed 0）与海浪（speed > 0）
   * ========================================================= */
  function spawnSurge(g, opt) {
    if (!g.surges) g.surges = [];
    var A = g.arena;
    var width = opt.width || 46;
    var dist = opt.dir > 0 ? (A.x + A.w - opt.x) : (opt.x - A.x);
    var s = {
      owner: opt.owner || null,
      skill: opt.skill || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      x: opt.x,
      y0: opt.y0 === undefined ? A.y : opt.y0,
      y1: opt.y1 === undefined ? A.y + A.h : opt.y1,
      dir: opt.dir === undefined ? 0 : opt.dir,
      width: width,
      speed: opt.speed || 0,
      dmg: opt.dmg || 80,
      color: opt.color || '#7fd7ff',
      dmgColor: opt.dmgColor || null,
      knock: opt.knock || 0,
      hitList: opt.hitList || [],
      wallHold: opt.hold === undefined ? 300 : opt.hold,
      landed: false,
      landT: 0,
      t: 0,
      life: opt.life || (opt.speed > 0
        ? Math.round((dist + width * 2) / opt.speed * 1.2)
        : 600)
    };
    g.surges.push(s);
    return s;
  }

  function updateSurges(g, ms) {
    var list = g.surges;
    if (!list || !list.length) return;
    var A = g.arena;
    for (var i = list.length - 1; i >= 0; i--) {
      var sg = list[i];
      sg.t += ms;
      var shw = sg.width / 2;

      if (sg.speed > 0 && !sg.landed) {
        sg.x += sg.dir * sg.speed * ms;
        var edge = sg.dir > 0 ? A.x + A.w : A.x;
        if (sg.dir > 0 ? sg.x >= edge : sg.x <= edge) {
          sg.x = edge - sg.dir * 10;
          sg.landed = true;
          sg.landT = sg.t;
          g.bus.emit('surgeLand', { game: g, x: sg.x, y0: sg.y0, y1: sg.y1, dir: sg.dir, color: sg.color });
        }
      }

      var hl = g.hittables ? g.hittables() : g.units;
      for (var j = 0; j < hl.length; j++) {
        var su = hl[j];
        if (su.dead || su.team === sg.team) continue;
        if (sg.hitList.indexOf(su) >= 0) continue;
        var sp = su.body.position;
        if (sp.y < sg.y0 - su.def.radius || sp.y > sg.y1 + su.def.radius) continue;
        if (Math.abs(sp.x - sg.x) >= shw + su.def.radius) continue;

        sg.hitList.push(su);
        g.applyDamage(sg.owner, su, sg.dmg, {
          kind: 'skill', skill: sg.skill, knock: su.flower || su.doll ? 0 : sg.knock,
          color: sg.color, dmgColor: sg.dmgColor, hitstop: 62
        });
      }

      var gone = sg.landed
        ? (sg.t - sg.landT > (sg.wallHold || 300))
        : (sg.t > sg.life);
      if (gone) list.splice(i, 1);
    }
  }

  /* =========================================================
   * 御神签（暴乱神签）：延迟出手 → 抛空 → 悬停 → 炸开结算
   * ========================================================= */
  function spawnSlip(g, opt) {
    if (!g.slips) g.slips = [];
    var s = {
      owner: opt.owner || null,
      skill: opt.skill || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      from: { x: opt.from.x, y: opt.from.y },
      x: opt.x, y: opt.y,
      tier: opt.tier | 0,
      label: opt.label || '',
      index: opt.index | 0,
      delay: opt.delay || 0,
      fly: opt.fly === undefined ? 380 : opt.fly,
      hold: opt.hold === undefined ? 220 : opt.hold,
      settle: opt.settle || null,
      color: opt.color || '#ffd75e',
      burst: false,
      burstT: 0,
      t: 0,
      spin: g.rng.range(0, Math.PI * 2),
      launched: false
    };
    g.slips.push(s);
    return s;
  }

  function updateSlips(g, ms) {
    var list = g.slips;
    if (!list || !list.length) return;
    for (var i = list.length - 1; i >= 0; i--) {
      var sl = list[i];
      sl.t += ms;
      sl.spin += ms * 0.006;
      var lt = sl.t - sl.delay;
      if (lt < 0) continue;

      if (!sl.launched) {
        sl.launched = true;
        if (sl.owner && !sl.owner.dead) {
          var op = sl.owner.body.position;
          sl.from.x = op.x;
          sl.from.y = op.y;
        }
      }

      var burstAt = sl.fly + sl.hold;
      if (!sl.burst && lt >= burstAt) {
        sl.burst = true;
        sl.burstT = lt;
        if (typeof sl.settle === 'function') sl.settle(sl);
      }
      if (lt >= burstAt + 1000) list.splice(i, 1);
    }
  }

  /* =========================================================
   * 列车（废弃列车）：矩形车体 + 顶人到墙
   * ========================================================= */
  function spawnTrain(g, opt) {
    if (!g.trains) g.trains = [];
    var dir = U.norm(opt.dir || { x: 1, y: 0 });
    var tr = {
      owner: opt.owner || null,
      skill: opt.skill || null,
      team: opt.team !== undefined ? opt.team : (opt.owner ? opt.owner.team : -1),
      x: opt.x, y: opt.y,
      dir: dir,
      ang: Math.atan2(dir.y, dir.x),
      speed: opt.speed || 1.42,
      len: opt.len || 716,
      hw: opt.hw || 38,
      dmg: opt.dmg || 100,
      color: opt.color || '#b18cf0',
      dmgColor: opt.dmgColor || null,
      gapMs: opt.gapMs || 1200,
      state: 'run',
      target: null,
      wallLeft: 0,
      hitList: [],
      t: 0,
      out: false,
      outDist: 0
    };
    g.trains.push(tr);
    return tr;
  }

  function trainHits(tr, e) {
    var p = e.body.position;
    var dx = p.x - tr.x, dy = p.y - tr.y;
    var along = dx * tr.dir.x + dy * tr.dir.y;
    var perp = Math.abs(dx * -tr.dir.y + dy * tr.dir.x);
    var r = e.def.radius;
    if (along > r) return false;
    if (along < -(tr.len + r)) return false;
    return perp < tr.hw + r;
  }

  function trainWallDist(g, p, dir, r) {
    var A = g.arena;
    var best = 1e9;
    if (dir.x > 1e-4) best = Math.min(best, (A.x + A.w - r - p.x) / dir.x);
    else if (dir.x < -1e-4) best = Math.min(best, (A.x + r - p.x) / dir.x);
    if (dir.y > 1e-4) best = Math.min(best, (A.y + A.h - r - p.y) / dir.y);
    else if (dir.y < -1e-4) best = Math.min(best, (A.y + r - p.y) / dir.y);
    return Math.max(0, best);
  }

  function releaseTrain(g, tr) {
    var u = tr.target;
    tr.target = null;
    tr.state = 'run';
    if (!u || u.dead) return;
    u.trainPush = false;
    if (u.ai) {
      u.ai.knockT = g.time + 160;
      u.ai.wasKnocked = true;
    }
    if (window.Matter && u.body) window.Matter.Body.setVelocity(u.body, { x: 0, y: 0 });
  }

  function updateTrains(g, ms) {
    var list = g.trains;
    if (!list || !list.length) return;
    var M = window.Matter;
    var A = g.arena;
    for (var i = list.length - 1; i >= 0; i--) {
      var tr = list[i];
      tr.t += ms;
      var step = tr.speed * ms;

      if (tr.out) {
        tr.x += tr.dir.x * step;
        tr.y += tr.dir.y * step;
        tr.outDist += step;
        if (tr.outDist > tr.len + 380) list.splice(i, 1);
        continue;
      }

      /* 正顶着人走：球钉在车头，贴墙松手 */
      if (tr.state === 'push') {
        var tu = tr.target;
        if (!tu || tu.dead) {
          if (tu) tu.trainPush = false;
          tr.target = null;
          tr.state = 'run';
        } else {
          var ur = tu.def.radius;
          var uMove = Math.min(step, Math.max(0, tr.wallLeft));
          tr.wallLeft -= step;
          tr.x += tr.dir.x * uMove;
          tr.y += tr.dir.y * uMove;
          if (M) {
            M.Body.setPosition(tu.body, {
              x: tr.x + tr.dir.x * (ur + 6),
              y: tr.y + tr.dir.y * (ur + 6)
            });
            M.Body.setVelocity(tu.body, { x: 0, y: 0 });
          }
          if (tu.ai) tu.ai.knockT = g.time + 200;
          if (tr.wallLeft <= 0) {
            g.bus.emit('trainWall', { game: g, unit: tu, color: tr.color });
            releaseTrain(g, tr);
          }
          continue;
        }
      }

      tr.x += tr.dir.x * step;
      tr.y += tr.dir.y * step;

      var inside = tr.x >= A.x && tr.x <= A.x + A.w &&
                   tr.y >= A.y && tr.y <= A.y + A.h;
      if (inside) {
        var hl = g.hittables ? g.hittables() : g.units;
        for (var j = 0; j < hl.length; j++) {
          var eu = hl[j];
          if (eu.dead || eu.team === tr.team) continue;
          if (tr.hitList.indexOf(eu) >= 0) continue;
          if (!trainHits(tr, eu)) continue;

          tr.hitList.push(eu);
          g.applyDamage(tr.owner, eu, tr.dmg, {
            kind: 'skill', skill: tr.skill, knock: 0,
            color: tr.color, dmgColor: tr.dmgColor, hitstop: 96
          });
          if (eu.dead) break;
          if (eu.flower) continue;
          if (eu.doll) break;

          tr.state = 'push';
          tr.target = eu;
          eu.trainPush = true;
          if (eu.ai) { eu.ai.knockT = g.time + 1e6; eu.ai.wasKnocked = true; }
          if (M) {
            M.Body.setPosition(eu.body, {
              x: tr.x + tr.dir.x * (eu.def.radius + 6),
              y: tr.y + tr.dir.y * (eu.def.radius + 6)
            });
            M.Body.setVelocity(eu.body, { x: 0, y: 0 });
          }
          tr.wallLeft = trainWallDist(g, eu.body.position, tr.dir, eu.def.radius);
          break;
        }
      }

      if (tr.x < A.x || tr.x > A.x + A.w || tr.y < A.y || tr.y > A.y + A.h) {
        tr.out = true;
      }
    }
  }

  /* =========================================================
   * 隙间（纯视觉）
   * ========================================================= */
  function spawnGap(g, opt) {
    if (!g.gaps) g.gaps = [];
    var gp = {
      x: opt.x, y: opt.y,
      ang: opt.ang || 0,
      hl: opt.hl || 150,
      hw: opt.hw || 54,
      open: opt.open == null ? 190 : opt.open,
      close: opt.close == null ? 260 : opt.close,
      life: opt.life || 1000,
      color: opt.color || '#b18cf0',
      t: 0
    };
    g.gaps.push(gp);
    return gp;
  }

  function updateGaps(g, ms) {
    var list = g.gaps;
    if (!list || !list.length) return;
    for (var i = list.length - 1; i >= 0; i--) {
      list[i].t += ms;
      if (list[i].t >= list[i].life) list.splice(i, 1);
    }
  }

  /* =========================================================
   * 爱心回收（本我解放第二段）
   * ========================================================= */
  function recallHearts(g, owner, inst, opt) {
    opt = opt || {};
    if (!owner || !owner.body) return 0;
    var home = owner.body.position;
    var def = (inst && inst.def) || inst || {};
    var speed = opt.speed || def.recallSpeed || 28;
    var life = opt.life || def.recallLife || 2600;
    var n = 0;
    var list = g.projectiles || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.tag !== 'koishi_heart' || p.owner !== owner) continue;
      if (p.recall) continue;

      var dir = U.norm(U.sub(home, { x: p.x, y: p.y }));
      p.recall = true;
      p.noRetarget = true;
      p.target = owner;
      p.homing = 0.16;
      p.speed = speed;
      p.vx = dir.x * speed;
      p.vy = dir.y * speed;
      p.wander = 0;
      p.slowAt = 0;
      p.slowT = 0;
      p.v0 = speed;
      p.hitList.length = 0;
      p.rearm = 0;
      p.life = Math.max(p.life, life);
      if (!p.skill) p.skill = inst || null;
      n++;
    }
    return n;
  }

  /* =========================================================
   * 火焰护体（不死鸟复活后）：贴身灼烧
   * ========================================================= */
  function updateAuras(g, ms) {
    for (var i = 0; i < g.units.length; i++) {
      var au = g.units[i];
      if (au.dead || !au.aura) continue;
      var ar = au.aura;
      ar.t += ms;
      if (ar.t < ar.every) continue;
      ar.t -= ar.every;
      var hl = g.hittables ? g.hittables() : g.units;
      for (var j = 0; j < hl.length; j++) {
        var te = hl[j];
        if (te.dead || te.team === au.team) continue;
        if (U.dist(te.body.position, au.body.position) < te.def.radius + au.def.radius + ar.r) {
          g.applyDamage(au, te, ar.dmg, {
            kind: 'skill', skill: ar.skill,
            color: ar.color, dmgColor: (au.def.dmgColor && au.def.dmgColor.skill) || ar.color,
            knock: 0, hitstop: 30
          });
        }
      }
    }
  }

  function update(g, ms) {
    if (!g) return;
    if (frozen(g)) return;            /* 时停：所有技能实体整体冻结 */
    updateDolls(g, ms);
    updateEchoes(g, ms);
    updateWaves(g, ms);
    updateSurges(g, ms);
    updateSlips(g, ms);
    updateTrains(g, ms);
    updateGaps(g, ms);
    updateAuras(g, ms);
  }

  return {
    spawnDoll: spawnDoll,
    breakDoll: breakDoll,
    hurtDoll: hurtDoll,
    dollKilled: dollKilled,
    bombBlast: bombBlast,
    dollsInCircle: dollsInCircle,
    spawnEcho: spawnEcho,
    spawnWave: spawnWave,
    spawnSurge: spawnSurge,
    spawnSlip: spawnSlip,
    spawnTrain: spawnTrain,
    trainWallDist: trainWallDist,
    spawnGap: spawnGap,
    recallHearts: recallHearts,
    update: update
  };
});
