/* =========================================================
 * js/render/fx.js — 纯视觉特效（模块 render/fx）
 * ---------------------------------------------------------
 * 订阅对局事件（damage / death / roundOver），生成飘字、冲击环、碎粒与屏震。
 * 只读事件数据、只使用视觉随机流（RNG.visual）—— 绝不碰对局逻辑随机或对局状态。
 * 计时由渲染循环按真实帧间隔传入 dt，命中停顿期间照样能播放（不依赖 game.time）。
 * ========================================================= */
TBP.define('render/fx', ['core/rng'], function (RNG) {
  'use strict';

  var V = RNG.visual;

  function create() {
    var popups = [], rings = [], parts = [], beams = [], slashes = [], arcs = [], ghosts = [], shake = 0, over = null;

    function bind(bus) {
      bus.on('damage', function (p) {
        var t = p.tgt;
        if (!t || !t.body) return;
        var pos = t.body.position;
        var r = t.def.radius;
        var crit = !!p.crit;

        popups.push({
          x: pos.x + V.range(-14, 14),
          y: pos.y - r * 0.55,
          text: '-' + p.amount,
          color: p.color || (p.kind === 'hit' ? '#ffffff' : '#ffe066'),
          t: 0, life: 760, size: crit ? 48 : 34
        });

        rings.push({
          x: pos.x, y: pos.y,
          r0: r * 0.5, r1: r * 1.35,
          t: 0, life: 240, color: p.color || '#ffffff', width: 7
        });

        if (p.src && p.src.body) {
          var sp = p.src.body.position;
          rings.push({
            x: (sp.x + pos.x) / 2, y: (sp.y + pos.y) / 2,
            r0: 10, r1: 48,
            t: 0, life: 200, color: crit ? '#ffe066' : '#ffb347', width: 5
          });
        }
        shake = Math.max(shake, crit ? 14 : 8);
      });

      bus.on('death', function (p) {
        var u = p.unit;
        if (!u || !u.body) return;
        var pos = u.body.position;
        var col = u.def.color || '#ffffff';
        for (var i = 0; i < 18; i++) {
          var a = V.range(0, Math.PI * 2), sp = V.range(2, 9);
          parts.push({
            x: pos.x, y: pos.y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            r: V.range(4, 9), color: col,
            t: 0, life: V.range(420, 720)
          });
        }
        rings.push({
          x: pos.x, y: pos.y,
          r0: u.def.radius * 0.6, r1: u.def.radius * 2.4,
          t: 0, life: 360, color: '#ffffff', width: 12
        });
        shake = Math.max(shake, 18);
      });

      bus.on('roundOver', function (p) {
        over = { winner: p.winner, byTimeout: !!p.byTimeout, t: 0 };
      });

      /* 有前摇的技能：起手时飘技能名 + 一圈聚气环 */
      bus.on('cast', function (p) {
        var u = p.unit, sk = p.skill;
        if (!u || !u.body || !sk) return;
        if ((sk.cast || 0) > 0) {
          popups.push({
            x: u.body.position.x, y: u.body.position.y - u.def.radius - 56,
            text: sk.name || '', color: sk.color || '#ffffff', t: 0, life: 800, size: 32
          });
          rings.push({
            x: u.body.position.x, y: u.body.position.y,
            r0: u.def.radius * 0.8, r1: u.def.radius * 2.2,
            t: 0, life: 300, color: sk.color || '#ffffff', width: 6
          });
        }
      });

      /* 光束（魔炮等）：粗线渐隐 + 白色核心 */
      bus.on('beam', function (p) {
        beams.push({
          x: p.x, y: p.y, dir: { x: p.dir.x, y: p.dir.y },
          length: p.length, width: p.width,
          color: p.color || '#ffffff', t: 0, life: 340
        });
        shake = Math.max(shake, 22);
      });

      /* 大范围招式（时间停止等）：扩散大环 + 文字 */
      bus.on('zone', function (p) {
        if (p.x === undefined) return;
        rings.push({
          x: p.x, y: p.y, r0: 40, r1: p.radius || 320,
          t: 0, life: 640, color: p.color || '#ffffff', width: 12
        });
        if (p.label) {
          popups.push({
            x: p.x, y: p.y - 92, text: p.label,
            color: p.color || '#ffffff', t: 0, life: 1150, size: 40
          });
        }
        shake = Math.max(shake, 10);
      });

      /* 突进：脚下起一圈 */
      bus.on('dash', function (p) {
        if (!p.unit || !p.unit.body) return;
        rings.push({
          x: p.unit.body.position.x, y: p.unit.body.position.y,
          r0: p.unit.def.radius * 0.7, r1: p.unit.def.radius * 1.9,
          t: 0, life: 240, color: p.color || '#ffffff', width: 8
        });
      });

      /* 范围轰炸落地（流星雨等）：一圈冲击波 */
      bus.on('aoe', function (p) {
        rings.push({
          x: p.x, y: p.y, r0: 20, r1: p.radius || 100,
          t: 0, life: 360, color: p.color || '#ffb347', width: 12
        });
        shake = Math.max(shake, 9);
      });

      /* 分身出场（双重魔炮）：落点一圈 + 一小撮光点 */
      bus.on('echo', function (p) {
        rings.push({
          x: p.x, y: p.y, r0: 12, r1: 78,
          t: 0, life: 380, color: p.color || '#ffffff', width: 7
        });
        for (var i = 0; i < 8; i++) {
          var a = V.range(0, Math.PI * 2), sp = V.range(1.5, 5);
          parts.push({
            x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            r: V.range(3, 6), color: p.color || '#ffffff',
            t: 0, life: V.range(260, 420)
          });
        }
      });

      /* 扇形横扫（莱瓦汀）：从起始角扫到终止角的扇面渐隐 + 亮弧 */
      bus.on('arc', function (p) {
        arcs.push({
          x: p.x, y: p.y, base: p.base, half: p.half, r: p.r,
          color: p.color || '#ff6a12', t: 0, life: 560, sweep: p.sweepMs || 300
        });
        shake = Math.max(shake, 20);
      });

      /* 起跳（凯风快晴）：脚下踩散一圈 */
      bus.on('jump', function (p) {
        rings.push({ x: p.x, y: p.y, r0: 14, r1: 92, t: 0, life: 300, color: p.color || '#ff6a12', width: 12 });
        shake = Math.max(shake, 9);
      });

      /* 落地砸击：白热冲击环 + 火星 */
      bus.on('slam', function (p) {
        rings.push({ x: p.x, y: p.y, r0: 20, r1: (p.radius || 150) * 1.1, t: 0, life: 320, color: '#ffffff', width: 16 });
        rings.push({ x: p.x, y: p.y, r0: 16, r1: (p.radius || 150) * 0.85, t: 0, life: 380, color: '#ffb347', width: 12 });
        for (var i = 0; i < 16; i++) {
          var a = V.range(0, Math.PI * 2), sp = V.range(2, 10);
          parts.push({
            x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1,
            r: V.range(4, 9), color: i % 2 ? '#ffd23e' : (p.color || '#ff6a12'),
            t: 0, life: V.range(320, 620)
          });
        }
        shake = Math.max(shake, 22);
      });

      /* 火柱喷发（凯风快晴火墙）：白闪环 + 震屏 */
      bus.on('erupt', function (p) {
        rings.push({ x: p.x, y: p.y, r0: 20, r1: (p.halfW || 200) * 0.9, t: 0, life: 300, color: '#fff2c4', width: 14 });
        shake = Math.max(shake, 24);
      });

      /* 花鸟风月：长花 / 开花 / 每秒结算 / 被打掉 */
      bus.on('flowerGrow', function (p) {
        var fl = p.flower;
        if (!fl) return;
        rings.push({ x: fl.x, y: fl.y, r0: 6, r1: fl.r * 1.6, t: 0, life: 240, color: fl.color, width: 4 });
      });
      bus.on('flowerBloom', function (p) {
        var fl = p.flower;
        if (!fl) return;
        rings.push({ x: fl.x, y: fl.y, r0: 12, r1: fl.effectR, t: 0, life: 300, color: fl.color, width: 5 });
        for (var i = 0; i < 5; i++) {
          var a = V.range(0, Math.PI * 2), sp = V.range(1, 3.5);
          parts.push({
            x: fl.x, y: fl.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.5,
            r: V.range(2.5, 5), color: i % 2 ? fl.color : (fl.color2 || '#ff8fb0'),
            t: 0, life: V.range(260, 480)
          });
        }
      });
      bus.on('flowerBreak', function (p) {
        var fl = p.flower;
        if (!fl) return;
        rings.push({ x: fl.x, y: fl.y, r0: fl.r * 0.6, r1: fl.r * 2.2, t: 0, life: 240, color: fl.color, width: 6 });
        for (var i = 0; i < 8; i++) {
          var a = V.range(0, Math.PI * 2), sp = V.range(1.5, 5);
          parts.push({
            x: fl.x, y: fl.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            r: V.range(3, 6), color: i % 2 ? fl.color : '#7fd44a',
            t: 0, life: V.range(260, 460)
          });
        }
      });
      bus.on('flowerTick', function (p) {
        var fl = p.flower;
        if (!fl) return;
        rings.push({ x: fl.x, y: fl.y, r0: 8, r1: fl.effectR * 0.8, t: 0, life: 220, color: fl.color, width: 3 });
      });

      /* 壶中银河每秒结算：轻震屏（不画边界环） */
      bus.on('galaxyTick', function () {
        shake = Math.max(shake, 4);
      });

      /* 无双风神：残影（纯视觉，固定淡化） */
      bus.on('ghostTrail', function (p) {
        ghosts.push({ x: p.x, y: p.y, color: p.color || '#8fd0ff', t: 0, life: 260 });
      });
      bus.on('hasteHit', function (p) {
        rings.push({ x: p.x, y: p.y, r0: 10, r1: 58, t: 0, life: 200, color: p.color || '#8fd0ff', width: 6 });
      });

      /* 刀光（十字斩）：中心 + 角度 + 半长 + 宽度 */
      bus.on('slash', function (p) {
        slashes.push({
          x: p.x, y: p.y, ang: p.ang || 0,
          halfLen: p.halfLen || 300, width: p.width || 80,
          color: p.color || '#ffffff', t: 0, life: 280
        });
        shake = Math.max(shake, 7);
      });
    }

    function update(dt) {
      var i;
      for (i = popups.length - 1; i >= 0; i--) {
        popups[i].t += dt;
        if (popups[i].t >= popups[i].life) popups.splice(i, 1);
      }
      for (i = rings.length - 1; i >= 0; i--) {
        rings[i].t += dt;
        if (rings[i].t >= rings[i].life) rings.splice(i, 1);
      }
      for (i = beams.length - 1; i >= 0; i--) {
        beams[i].t += dt;
        if (beams[i].t >= beams[i].life) beams.splice(i, 1);
      }
      for (i = slashes.length - 1; i >= 0; i--) {
        slashes[i].t += dt;
        if (slashes[i].t >= slashes[i].life) slashes.splice(i, 1);
      }
      for (i = arcs.length - 1; i >= 0; i--) {
        arcs[i].t += dt;
        if (arcs[i].t >= arcs[i].life) arcs.splice(i, 1);
      }
      for (i = ghosts.length - 1; i >= 0; i--) {
        ghosts[i].t += dt;
        if (ghosts[i].t >= ghosts[i].life) ghosts.splice(i, 1);
      }
      for (i = parts.length - 1; i >= 0; i--) {
        var q = parts[i];
        q.t += dt;
        if (q.t >= q.life) { parts.splice(i, 1); continue; }
        var f = dt / 16.67;
        q.x += q.vx * f;
        q.y += q.vy * f;
        q.vx *= Math.pow(0.94, f);
        q.vy *= Math.pow(0.94, f);
      }
      if (over) over.t += dt;
      shake *= Math.pow(0.84, dt / 16.67);
      if (shake < 0.35) shake = 0;
    }

    function applyShake(ctx) {
      if (shake > 0.4) {
        ctx.translate(V.range(-shake, shake), V.range(-shake, shake));
      }
    }

    /* 单位下方的环（画在单位之前） */
    function drawUnder(ctx) {
      for (var i = 0; i < rings.length; i++) {
        var r = rings[i];
        var k = r.t / r.life;
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.width * (1 - k * 0.6);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * k, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    /* 碎粒 + 光束 + 伤害飘字（画在单位之后） */
    function drawOver(ctx) {
      var i;
      for (i = 0; i < ghosts.length; i++) {
        var gg = ghosts[i];
        var gk = gg.t / gg.life;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 0.35 * (1 - gk));
        ctx.fillStyle = gg.color;
        ctx.beginPath();
        ctx.arc(gg.x, gg.y, 26 * (1 - gk * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (i = 0; i < beams.length; i++) {
        var b = beams[i];
        var bk = b.t / b.life;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - bk * bk);
        ctx.lineCap = 'round';
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.width * (1 - bk * 0.55);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + b.dir.x * b.length, b.y + b.dir.y * b.length);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(4, b.width * 0.28 * (1 - bk * 0.6));
        ctx.stroke();
        ctx.restore();
      }
      for (i = 0; i < slashes.length; i++) {
        var sl = slashes[i];
        var sk = sl.t / sl.life;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - sk);
        ctx.translate(sl.x, sl.y);
        ctx.rotate(sl.ang);
        ctx.lineCap = 'round';
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = sl.width * (1 - sk * 0.5);
        ctx.beginPath();
        ctx.moveTo(-sl.halfLen, 0);
        ctx.lineTo(sl.halfLen, 0);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(3, sl.width * 0.22 * (1 - sk * 0.5));
        ctx.beginPath();
        ctx.moveTo(-sl.halfLen, 0);
        ctx.lineTo(sl.halfLen, 0);
        ctx.stroke();
        ctx.restore();
      }
      for (i = 0; i < arcs.length; i++) {
        var ar = arcs[i];
        var ak = Math.min(1, ar.t / ar.sweep);
        var fade = ar.t > ar.sweep
          ? Math.max(0, 1 - (ar.t - ar.sweep) / Math.max(1, ar.life - ar.sweep))
          : 1;
        var lead = ar.base - ar.half + ar.half * 2 * ak;
        ctx.save();
        ctx.translate(ar.x, ar.y);
        ctx.globalAlpha = fade * 0.3;
        ctx.fillStyle = ar.color;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, ar.r, ar.base - ar.half, lead);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = fade * 0.95;
        ctx.strokeStyle = ar.color;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(lead) * ar.r, Math.sin(lead) * ar.r);
        ctx.stroke();
        ctx.strokeStyle = '#ffd23e';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(lead) * ar.r, Math.sin(lead) * ar.r);
        ctx.stroke();
        ctx.restore();
      }
      for (i = 0; i < parts.length; i++) {
        var q = parts[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - q.t / q.life);
        ctx.fillStyle = q.color;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.r * (1 - q.t / q.life * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (i = 0; i < popups.length; i++) {
        var p = popups[i];
        var k = p.t / p.life;
        var y = p.y - k * 44;
        ctx.save();
        ctx.globalAlpha = k < 0.7 ? 1 : Math.max(0, (1 - k) / 0.3);
        ctx.font = '800 ' + p.size + 'px "PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(p.text, p.x, y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, y);
        ctx.restore();
      }
    }

    return {
      bind: bind,
      update: update,
      applyShake: applyShake,
      drawUnder: drawUnder,
      drawOver: drawOver,
      over: function () { return over; },
      shake: function () { return shake; }
    };
  }

  return { create: create };
});
