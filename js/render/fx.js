/* =========================================================
 * js/render/fx.js — 纯视觉特效（模块 render/fx）
 * ---------------------------------------------------------
 * 视觉状态按原版 js/core.js 的 Fx 形状组织（popups / rings / parts /
 * beams / ghosts / arcs / fans / slashes），由对局事件驱动：
 *   · 只读事件数据、只使用视觉随机流（RNG.visual），不碰对局逻辑随机
 *   · 不写 Game 状态；神签读数（omi）只是根据事件回放出来的展示副本
 * 计时用真实帧间隔 dt（命中停顿期间也照常播放，不依赖 game.time）。
 * ========================================================= */
TBP.define('render/fx', ['core/rng', 'core/config'], function (RNG, C) {
  'use strict';

  var V = RNG.visual;
  var FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';

  function create() {
    var self = {
      popups: [],
      rings: [],
      parts: [],
      beams: [],
      ghosts: [],
      arcs: [],
      fans: [],
      slashes: [],
      echoes: [],          /* 幻影分身（风见幽香双重魔炮的演出事件转存） */
      shake: 0,
      over: null,
      omiLatest: null,
      omiByUnit: typeof WeakMap !== 'undefined' ? new WeakMap() : null
    };

    function shakeAdd(v) { if (v > self.shake) self.shake = v; }

    /* ---------- 原版 Fx.popup 同口径：同源合并 + 叠放偏移 + 擂台内夹取 ---------- */
    function popup(x, y, text, opt) {
      opt = opt || {};
      var kind = opt.kind || 'skill';
      var color = opt.color || (opt.crit ? '#ffe14a' : '#ffffff');
      var raw = String(text);
      var val = parseFloat(raw.replace(/[^0-9.]/g, ''));
      var numeric = !isNaN(val);
      if (!numeric) val = 0;
      var A = C.arena;

      if (C.rules.mergePopups && !opt.noMerge && numeric) {
        for (var i = self.popups.length - 1; i >= 0; i--) {
          var q = self.popups[i];
          if (q.t > 200) continue;
          if (!q.numeric) continue;
          if (q.kind !== kind || q.color !== color) continue;
          if (Math.abs(q.x - x) > 80 || Math.abs(q.y - y) > 96) continue;
          q.sum += val;
          q.n += 1;
          q.text = (q.sum < 0 ? '' : '-') + q.sum;
          q.life = Math.max(q.life, q.t + 560);
          return;
        }
      }

      var stack = 0;
      for (var s = 0; s < self.popups.length; s++) {
        var p = self.popups[s];
        if (p.t < 420 && Math.abs(p.x - x) < 110 && Math.abs(p.y - y) < 130) stack++;
      }
      var dy = Math.min(stack, 2) * 40;
      var side = stack > 2 ? (stack % 2 ? 1 : -1) * (34 + (stack - 3) * 22) : 0;
      var px = clamp(x + side + V.range(-8, 8), A.x + 56, A.x + A.w - 56);
      var py = clamp(y - dy, A.y + 56, A.y + A.h - 40);

      if (self.popups.length > 20) self.popups.shift();
      self.popups.push({
        x: px, y: py, text: raw, sum: val, numeric: numeric, n: 1,
        crit: !!opt.crit, kind: kind, color: color,
        size: opt.size || 0, t: 0, life: opt.life || 780
      });
    }

    function ring(x, y, opt) {
      opt = opt || {};
      self.rings.push({
        x: x, y: y, t: 0,
        life: opt.life || 260,
        max: opt.max || 96,
        color: opt.color || '#ffb347',
        width: opt.width || 9,
        grow: opt.grow === undefined ? 18 : opt.grow,
        inward: !!opt.inward
      });
    }

    function burst(x, y, color, n, speed) {
      n = n || 12;
      speed = speed || 7;
      for (var i = 0; i < n; i++) {
        var ang = Math.PI * 2 * i / n + V.range(-0.3, 0.3);
        var sp = V.range(speed * 0.35, speed);
        self.parts.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          r: V.range(4, 11), color: color, t: 0, life: V.range(380, 720)
        });
      }
      if (self.parts.length > 260) self.parts.splice(0, self.parts.length - 260);
    }

    function beam(x1, y1, x2, y2, color, width, life, style) {
      self.beams.push({
        x1: x1, y1: y1, x2: x2, y2: y2,
        color: color, width: width, style: style || null,
        t: 0, life: life || 320
      });
    }

    function fan(x, y, ang, opt) {
      opt = opt || {};
      var f = {
        x: x, y: y, ang: ang,
        span: opt.span || Math.PI * 0.9,
        r: opt.r || 150,
        color: opt.color || '#ff9ed8',
        edge: opt.edge || '#b98bff',
        open: opt.open || 260,
        off: opt.off || 0,
        follow: opt.follow || null,
        track: opt.track || null,
        turn: opt.turn || 80,
        t: 0, life: opt.life || 900
      };
      self.fans.push(f);
      return f;
    }

    function arc(x, y, a0, a1, opt) {
      opt = opt || {};
      self.arcs.push({
        x: x, y: y, a0: a0, a1: a1,
        r: opt.r || 300, color: opt.color || '#ff7a2e',
        sweep: opt.sweep || 240, t: 0, life: opt.life || 420
      });
    }

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

    function unitPos(p) {
      if (!p) return null;
      if (p.body && p.body.position) return p.body.position;
      if (p.x !== undefined) return { x: p.x, y: p.y };
      return null;
    }
    function unitR(p) {
      if (!p) return 40;
      if (p.def && p.def.radius) return p.def.radius;
      if (p.r) return p.r;
      return 40;
    }

    /* ---------- 神签读数：根据事件重建原版 g.omi / u.omi 的数据形状 ---------- */
    function slipEffect(tier) {
      var s = [];
      if (tier.dmg) s.push(tier.dmg + ' 伤害');
      if ((tier.vuln || 1) > 1) s.push('破防' + Math.round((tier.vuln - 1) * 100) + '%');
      if (tier.heal) s.push('回血' + tier.heal);
      if (tier.self) s.push('自伤' + tier.self);
      if ((tier.slow || 1) < 1) s.push('自身减速' + Math.round((1 - tier.slow) * 100) + '%');
      return s.length ? s.join(' · ') : '无附加效果';
    }
    function slipPct(tier, sum) {
      if (!sum) return '';
      var v = Math.max(0, tier.p || 0) / sum * 100;
      v = Math.round(v * 10) / 10;
      return (v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)) + '%';
    }
    function sanaeSkillOf(u) {
      if (!u || !u.skills) return null;
      for (var i = 0; i < u.skills.length; i++) {
        var d = u.skills[i].def;
        if (d && d.id === 'sanae_omikuji') return d;
      }
      return null;
    }
    function setOmiLatest(o) {
      self.omiLatest = o;
      if (o.owner && self.omiByUnit) self.omiByUnit.set(o.owner, o);
    }
    function omiFor(unit) {
      if (!unit) return null;
      if (self.omiByUnit) return self.omiByUnit.get(unit) || null;
      return self.omiLatest && self.omiLatest.owner === unit ? self.omiLatest : null;
    }

    self.popup = popup;
    self.ring = ring;
    self.burst = burst;
    self.beam = beam;
    self.fan = fan;
    self.arc = arc;
    self.shakeAdd = shakeAdd;
    self.omiFor = omiFor;
    self.reset = function () {
      self.popups.length = 0; self.rings.length = 0; self.parts.length = 0;
      self.beams.length = 0; self.ghosts.length = 0; self.arcs.length = 0;
      self.fans.length = 0; self.slashes.length = 0; self.echoes.length = 0;
      self.shake = 0; self.over = null;
      self.omiLatest = null;
      if (typeof WeakMap !== 'undefined') self.omiByUnit = new WeakMap();
    };

    /* =========================================================
     * 事件 → 视觉
     * ========================================================= */
    function bind(bus) {
      bus.on('damage', function (p) {
        var t = p.tgt;
        var pos = unitPos(t);
        if (!pos) return;
        var r = unitR(t);
        popup(pos.x, pos.y - r * 0.25, '-' + p.amount, {
          crit: !!p.crit, kind: p.kind === 'hit' ? 'hit' : 'skill', color: p.color
        });
        shakeAdd(p.crit ? 15 : 9);
      });

      bus.on('heal', function (p) {
        var u = p.unit, pos = unitPos(u);
        if (!pos) return;
        popup(pos.x, pos.y - unitR(u) * 0.25, '+' + Math.round(p.amount), {
          color: (p.opt && p.opt.color) || '#7dff8a', kind: 'skill', noMerge: true
        });
      });

      bus.on('death', function (p) {
        var u = p.unit, pos = unitPos(u);
        if (!pos) return;
        var r = unitR(u);
        burst(pos.x, pos.y, (u.def && u.def.color) || '#ffffff', 16, 8);
        ring(pos.x, pos.y, { max: r * 2.2, color: '#ffffff', width: 16, life: 320 });
        shakeAdd(18);
      });

      bus.on('roundOver', function (p) {
        self.over = { winner: p.winner, byTimeout: !!p.byTimeout, t: 0 };
      });

      /* 施法前摇：技能名飘字 + 聚气环；死枪额外张折扇 */
      bus.on('cast', function (p) {
        var u = p.unit, sk = p.skill;
        if (!u || !sk) return;
        var pos = unitPos(u);
        if (!pos) return;
        var r = unitR(u);
        if ((sk.cast || 0) > 0) {
          popup(pos.x, pos.y - r - 90, sk.name || '', {
            kind: 'skill', color: sk.color || '#ffffff', noMerge: true
          });
          ring(pos.x, pos.y, {
            max: r * 2.0, grow: 6, color: sk.color || '#ffffff',
            width: 8, life: 300, inward: true
          });
        }
        if (sk.id === 'death_shot') {
          var tgt = u.target || null;
          var tp = tgt && !tgt.dead ? tgt.body.position : null;
          var away = tp ? { x: pos.x - tp.x, y: pos.y - tp.y } : { x: -1, y: 0 };
          if (Math.abs(away.x) + Math.abs(away.y) < 0.01) away = { x: -1, y: 0 };
          fan(pos.x, pos.y, Math.atan2(away.y, away.x), {
            span: Math.PI * 0.92,
            r: r * 2.7,
            off: r * 0.4,
            color: sk.color2 || '#ff9ed8',
            edge: sk.color || '#b98bff',
            open: Math.max(220, (sk.cast || 520) * 0.72),
            life: 1150,
            follow: u,
            track: tgt,
            turn: 70
          });
        }
      });

      bus.on('beam', function (p) {
        if (!p.dir) return;
        var isDeath = p.skill && (p.skill.id === 'death_shot');
        var x2 = p.x + p.dir.x * p.length;
        var y2 = p.y + p.dir.y * p.length;
        beam(p.x, p.y, x2, y2, p.color || '#ffffff', p.width || 40,
          isDeath ? 320 : 340, isDeath ? 'death' : null);
        shakeAdd(isDeath ? 10 : ((p.width || 40) >= 120 ? 22 : 12));
      });

      bus.on('zone', function (p) {
        if (p.x === undefined) return;
        ring(p.x, p.y, {
          max: p.radius || 320, grow: 24,
          color: p.color || '#ffffff', width: 12, life: 560
        });
        if (p.label) {
          popup(p.x, p.y - 92, p.label, {
            color: p.color || '#ffffff', size: 68, life: 1100, noMerge: true
          });
        }
        shakeAdd(10);
      });

      bus.on('dash', function (p) {
        var u = p.unit, pos = unitPos(u);
        if (!pos) return;
        ring(pos.x, pos.y, {
          max: unitR(u) * 2.3, grow: 12,
          color: p.color || '#ffffff', width: 10, life: 300
        });
        burst(pos.x, pos.y, p.color || '#ffffff', 10, 6);
      });

      bus.on('aoe', function (p) {
        ring(p.x, p.y, {
          max: (p.radius || 100) * 1.08, grow: 8,
          color: p.color || '#ffb347', width: 14, life: 360
        });
        burst(p.x, p.y, p.color || '#ffb347', 14, 8);
        shakeAdd(10);
      });

      bus.on('area', function (p) {
        ring(p.x, p.y, {
          max: (p.radius || 100) * 0.95, grow: 10,
          color: p.color || '#ffffff', width: 10, life: 320
        });
      });

      bus.on('echo', function (p) {
        var u = p.unit;
        ring(p.x, p.y, { max: 78, color: p.color || '#ffffff', width: 7, life: 360 });
        burst(p.x, p.y, p.color || '#ffffff', 8, 5);
        /* 幻影分身：原版 g.echoes 的纯演出对象；存进 fx.echoes 由渲染读取 */
        if (u && p.skill && p.skill.id === 'dual_spark') {
          self.echoes.push({
            x: p.x, y: p.y, r: p.radius || unitR(u),
            color: p.color || '#ffe14a',
            owner: u, life: (p.skill && p.skill.cast || 450) + 500,
            t: 0, fade: 1, charge: 0,
            aimX: u.target && !u.target.dead ? u.target.body.position.x : null,
            aimY: u.target && !u.target.dead ? u.target.body.position.y : null
          });
        }
      });

      bus.on('arc', function (p) {
        arc(p.x, p.y, p.base - p.half, p.base + p.half, {
          r: p.r, color: p.color, sweep: p.sweepMs || 300, life: 560
        });
        shakeAdd(20);
      });

      bus.on('jump', function (p) {
        var r = p.unit ? unitR(p.unit) : 60;
        ring(p.x, p.y, { max: r * 2.4, color: p.color || '#ff6a12', width: 12, life: 300, grow: 14 });
        burst(p.x, p.y, '#ffd23e', 14, 7);
        shakeAdd(9);
      });

      bus.on('slam', function (p) {
        var r = p.radius || 150;
        ring(p.x, p.y, { max: r * 1.22, color: '#ffffff', width: 24, life: 380, grow: 26 });
        ring(p.x, p.y, { max: r * 0.92, color: '#ffb347', width: 18, life: 460, grow: 14 });
        ring(p.x, p.y, { max: r * 0.60, color: '#ff3d00', width: 12, life: 560, grow: 8 });
        burst(p.x, p.y, '#ffd23e', 24, 11);
        burst(p.x, p.y, p.color || '#ff6a12', 18, 9);
        shakeAdd(22);
      });

      bus.on('erupt', function (p) {
        ring(p.x, p.y, {
          max: (p.halfW || 200) * 1.05, color: '#ffd23e', width: 14, life: 340, grow: 12
        });
        burst(p.x, p.y - (p.halfH || 150) * 0.4, '#ffd23e', 26, 12);
        shakeAdd(20);
      });

      bus.on('flowerGrow', function (p) {
        var fl = p.flower;
        if (!fl) return;
        ring(fl.x, fl.y, { max: fl.r * 1.8, color: fl.color, width: 4, life: 240 });
      });
      bus.on('flowerBloom', function (p) {
        var fl = p.flower;
        if (!fl) return;
        ring(fl.x, fl.y, { max: fl.r * 2.4, color: '#ffd23e', width: 6, life: 240 });
        burst(fl.x, fl.y, '#ffd23e', 10, 6);
        burst(fl.x, fl.y, '#ff8fb0', 6, 4);
      });
      bus.on('flowerBreak', function (p) {
        var fl = p.flower;
        if (!fl) return;
        ring(fl.x, fl.y, { max: fl.r * 2.0, color: '#7fd44a', width: 6, life: 220 });
        burst(fl.x, fl.y, '#7fd44a', 6, 4);
        burst(fl.x, fl.y, fl.color || '#ffd23e', 6, 4);
      });
      bus.on('flowerTick', function (p) {
        var fl = p.flower;
        if (!fl) return;
        ring(fl.x, fl.y, { max: fl.effectR * 0.9, color: fl.color, width: 3, life: 200 });
      });

      bus.on('galaxyTick', function () { shakeAdd(4); });

      bus.on('ghostTrail', function (p) {
        self.ghosts.push({
          x: p.x, y: p.y, r: p.r || (p.unit && p.unit.def ? p.unit.def.radius : 26), color: p.color || '#8fd0ff', unit: p.unit || null,
          t: 0, life: 260,
          img: p.img || null, imgScale: p.imgScale, imgFacing: p.imgFacing,
          face: p.face || 1
        });
      });
      bus.on('hasteHit', function (p) {
        ring(p.x, p.y, { max: 58, color: p.color || '#8fd0ff', width: 6, life: 200 });
        burst(p.x, p.y, p.color || '#8fd0ff', 8, 6);
      });

      bus.on('slash', function (p) {
        self.slashes.push({
          x: p.x, y: p.y, ang: p.ang || 0,
          halfLen: p.halfLen || 300, width: p.width || 80,
          color: p.color || '#ffffff', delay: 0, t: 0, life: 340, fired: true
        });
        ring(p.x, p.y, { max: (p.width || 80) * 1.6, color: p.color || '#ffffff', width: 10, life: 300 });
        burst(p.x, p.y, p.color || '#ffffff', 12, 8);
        shakeAdd(8);
      });

      /* ---- 人偶 / 歌利亚 ---- */
      bus.on('dollHit', function (p) {
        var d = p.doll;
        if (!d) return;
        popup(d.x + V.range(-6, 6), d.y - d.r * 0.6, '-' + p.amount, {
          kind: 'skill', color: p.color || d.color
        });
        burst(d.x, d.y, p.color || d.color, 4, 3);
        shakeAdd(4);
      });
      bus.on('dollBreak', function (p) {
        var d = p.doll;
        if (!d) return;
        burst(d.x, d.y, d.color || '#ff8fb0', p.big ? 18 : 10, p.big ? 7 : 5);
        ring(d.x, d.y, { max: d.r * 3.0, color: d.color || '#ff8fb0', width: 8, life: 320 });
        shakeAdd(p.big ? 10 : 5);
      });
      bus.on('bomb', function (p) {
        var r = p.radius || 260, col = p.color || '#ff5f8f';
        burst(p.x, p.y, col, 24, 10);
        burst(p.x, p.y, '#ffe3ec', 12, 7);
        ring(p.x, p.y, { max: r * 0.78, color: col, width: 14, life: 340, grow: 14 });
        ring(p.x, p.y, { max: r * 1.04, color: '#ffffff', width: 22, life: 380, grow: 26 });
        shakeAdd(18);
      });

      /* ---- 不死鸟 / 十王审判 / 永夜 ---- */
      bus.on('phoenix', function (p) {
        var r = p.radius || 260, col = p.color || '#ff6a12';
        burst(p.x, p.y, '#ffd23e', 26, 11);
        burst(p.x, p.y, col, 20, 8);
        ring(p.x, p.y, { max: r * 1.22, color: '#ffffff', width: 24, life: 380, grow: 26 });
        ring(p.x, p.y, { max: r * 0.92, color: '#ffb347', width: 18, life: 460, grow: 14 });
        ring(p.x, p.y, { max: r * 0.60, color: '#ff3d00', width: 12, life: 560, grow: 8 });
        shakeAdd(26);
        popup(p.x, p.y - unitR(p.unit) - 110, '不死鸟', {
          color: '#ffb347', size: 54, life: 1100, noMerge: true
        });
      });
      bus.on('phoenixRevive', function (p) {
        var r = unitR(p.unit);
        burst(p.x, p.y, '#ffd23e', 30, 12);
        burst(p.x, p.y, p.color || '#ff6a12', 24, 9);
        ring(p.x, p.y, { max: r * 4.2, color: '#ffb347', width: 18, life: 460, grow: 20 });
        ring(p.x, p.y, { max: r * 2.4, color: '#ffffff', width: 12, life: 320 });
        shakeAdd(20);
        popup(p.x, p.y - r - 100, '复活', { color: '#ffd23e', size: 50, life: 900, noMerge: true });
      });
      bus.on('judgeStart', function (p) {
        var pos = unitPos(p.unit);
        if (pos) popup(pos.x, pos.y - unitR(p.unit) - 104, '十王审判', {
          color: p.color || '#b9a8ff', size: 54, life: 1000, noMerge: true
        });
        shakeAdd(8);
      });
      bus.on('judgeVerdict', function (p) {
        var pos = unitPos(p.unit);
        if (!pos) return;
        ring(pos.x, pos.y, { max: unitR(p.unit) * 3.2, color: '#ffffff', width: 14, life: 400 });
        popup(pos.x, pos.y - unitR(p.unit) - 104, '无罪', {
          color: '#b9a8ff', size: 54, life: 900, noMerge: true
        });
      });
      bus.on('judgeSettle', function (p) {
        var pos = unitPos(p.target) || unitPos(p.unit);
        if (pos) {
          ring(pos.x, pos.y, { max: 180, color: p.color || '#b9a8ff', width: 14, life: 420, grow: 16 });
          ring(pos.x, pos.y, { max: 96, color: '#ffffff', width: 8, life: 300 });
          shakeAdd(14);
        }
      });
      bus.on('rewind', function (p) {
        var pos = unitPos(p.unit);
        if (!pos) return;
        ring(pos.x, pos.y, { max: unitR(p.unit) * 3.4, color: '#f4f9ff', width: 14, life: 420, grow: 16 });
        burst(pos.x, pos.y, '#f4f9ff', 16, 7);
        shakeAdd(10);
      });
      bus.on('treasure', function (p) {
        var pos = { x: p.x, y: p.y };
        if (typeof pos.x !== 'number') pos = unitPos(p.unit);
        if (!pos) return;
        ring(pos.x, pos.y, { max: p.radius || 150, color: p.color || '#ffe066', width: 10, life: 320 });
      });
      bus.on('healSpring', function (p) {
        var pos = { x: p.x, y: p.y };
        if (typeof pos.x !== 'number') return;
        ring(pos.x, pos.y, { max: 110, color: '#7dff8a', width: 8, life: 360 });
        burst(pos.x, pos.y, '#7dff8a', 8, 4);
      });

      /* ---- 摩西开海 / 境界波 / 隙间 / 列车 ---- */
      bus.on('mosesCast', function (p) {
        if (!p || p.y === undefined) return;
        ring(p.x, p.y, { max: 380, color: p.color || '#7fe0ff', width: 16, life: 420, grow: 16 });
        burst(p.x, p.y, p.color || '#7fe0ff', 16, 8);
        shakeAdd(12);
      });
      bus.on('surgeLand', function (p) {
        var cy = (p.y0 !== undefined && p.y1 !== undefined) ? (p.y0 + p.y1) / 2 : p.y || 0;
        burst(p.x, cy, p.color || '#7fe0ff', 10, 6);
        shakeAdd(6);
      });
      bus.on('waveReflect', function (p) {
        burst(p.x, p.y, p.color || '#b18cf0', 7, 5);
      });
      bus.on('bwStart', function (p) {
        var pos = unitPos(p.unit) || { x: p.x, y: p.y };
        if (pos) ring(pos.x, pos.y, { max: 160, color: p.color || '#b18cf0', width: 10, life: 360, inward: true });
      });
      bus.on('bwGap', function (p) {
        ring(p.x, p.y, { max: 120, color: p.color || '#b18cf0', width: 8, life: 320 });
        ring(p.tx, p.ty, { max: 120, color: p.color || '#b18cf0', width: 8, life: 320 });
      });
      bus.on('bwTeleport', function (p) {
        if (p.x === undefined) return;
        burst(p.x, p.y, p.color || '#b18cf0', 14, 7);
      });
      bus.on('trainStart', function (p) {
        ring(p.x, p.y, { max: 180, color: p.color || '#b18cf0', width: 10, life: 360 });
        shakeAdd(12);
      });
      bus.on('trainWall', function (p) {
        var pos = p.unit && p.unit.body ? p.unit.body.position : null;
        if (!pos) return;
        var col = p.color || '#b18cf0';
        burst(pos.x, pos.y, col, 18, 8);
        burst(pos.x, pos.y, '#ffffff', 12, 7);
        ring(pos.x, pos.y, { max: 190, color: col, width: 14, life: 360 });
        ring(pos.x, pos.y, { max: 120, color: '#ffffff', width: 8, life: 280 });
        shakeAdd(22);
      });

      /* ---- 御神签：读数 + 烟花 ---- */
      bus.on('omikujiCast', function (p) {
        var u = p.unit;
        if (!u) return;
        var def = sanaeSkillOf(u);
        var table = (def && def.slip && def.slip.length) ? def.slip : [];
        var sum = 0;
        for (var i = 0; i < table.length; i++) sum += Math.max(0, table[i].p || 0);
        var n = clamp(p.count || 3, 1, 6) | 0;
        var om = {
          owner: u, n: n,
          slots: new Array(n).fill(null),
          pctSum: sum, table: table, triple: null, at: u && p.game ? 0 : 0
        };
        self._omiAt = (p.game && p.game.time) || 0;
        om.at = self._omiAt;
        setOmiLatest(om);
      });
      bus.on('omikujiBurst', function (p) {
        var col = p.color || '#ffd75e';
        ring(p.x, p.y, { max: 210, color: col, width: 7, life: 460 });
        ring(p.x, p.y, { max: 142, color: '#ffffff', width: 3, life: 340 });
        burst(p.x, p.y, col, 22, 9.5);
        shakeAdd(7);
        var u = p.unit;
        if (!u) return;
        var om = omiFor(u);
        if (!om) {
          var n = (p.index !== undefined && p.index >= 0) ? Math.max(3, p.index + 1) : 3;
          var def0 = sanaeSkillOf(u);
          om = { owner: u, n: n, slots: new Array(n).fill(null), table: (def0 && def0.slip) || [], triple: null, at: 0 };
          setOmiLatest(om);
        }
        var table = om.table || [];
        var sum = 0;
        for (var i = 0; i < table.length; i++) sum += Math.max(0, table[i].p || 0);
        var tier = table[p.tier] || null;
        if (!tier) {
          for (var k = 0; k < table.length; k++) if (table[k].name === p.label) { tier = table[k]; break; }
        }
        if (!tier) tier = { name: p.label, color: col, dmg: 0 };
        if (p.index >= 0 && p.index < om.n) {
          om.slots[p.index] = {
            label: tier.name || p.label, color: tier.color || col,
            eff: slipEffect(tier), pct: slipPct(tier, sum),
            at: (p.game && p.game.time) || 0
          };
        }
        setOmiLatest(om);
      });
      bus.on('omikujiTriple', function (p) {
        var u = p.unit;
        if (!u) return;
        var om = omiFor(u);
        if (!om) return;
        var def = sanaeSkillOf(u) || {};
        var tc = p.color || (p.top ? '#ff8a1e' : '#a01319');
        var note = p.top ? ('追加 ' + (def.tripleDmg || 0) + ' 伤害')
          : p.bot ? ('自伤 ' + (def.tripleSelf || 0) + ' · 对手回血 ' + (def.tripleHeal || 0))
            : '';
        om.triple = { color: tc, note: note, at: (p.game && p.game.time) || 0 };
        setOmiLatest(om);
        var pos = unitPos(u);
        if (pos) {
          ring(pos.x, pos.y, { max: 260, color: tc, width: 10, life: 520 });
          popup(pos.x, pos.y - unitR(u) * 1.3, '三签同卦', {
            kind: 'skill', color: tc, noMerge: true, size: 70, life: 1100
          });
          burst(pos.x, pos.y, tc, 18, 9);
        }
        shakeAdd(p.top ? 16 : 10);
      });

      /* ---- 其余通用事件 ---- */
      bus.on('mirror', function (p) {
        if (p.x === undefined) return;
        burst(p.x, p.y, p.color || '#b9a8ff', 12, 6);
        ring(p.x, p.y, { max: 130, color: p.color || '#b9a8ff', width: 8, life: 340 });
      });
      bus.on('fourCast', function (p) {
        if (!p || p.x === undefined) return;
        ring(p.x, p.y, { max: 140, color: p.color || '#ff5f8f', width: 8, life: 340 });
      });
      bus.on('summonBurst', function (p) {
        if (!p || p.x === undefined) return;
        burst(p.x, p.y, p.color || '#ff5f8f', 12, 6);
      });
      bus.on('veil', function (p) {
        var pos = unitPos(p.unit);
        if (pos) ring(pos.x, pos.y, { max: 120, color: p.color || '#5cf0a0', width: 8, life: 320 });
      });
      bus.on('unveil', function (p) {
        if (p.x === undefined) return;
        burst(p.x, p.y, p.color || '#5cf0a0', 12, 7);
        ring(p.x, p.y, { max: 140, color: p.color || '#5cf0a0', width: 8, life: 320 });
      });
      bus.on('hypno', function (p) {
        var pos = unitPos(p.unit);
        if (pos) ring(pos.x, pos.y, { max: 110, color: p.color || '#c08ae8', width: 8, life: 360 });
      });
      bus.on('recall', function (p) {
        var pos = unitPos(p.unit);
        if (pos) ring(pos.x, pos.y, { max: 200, color: '#5cf0a0', width: 10, life: 420, inward: true });
      });
      bus.on('recallCopy', function () {
        popup(540, 360, '恐怖回忆', { color: '#c08ae8', size: 54, life: 900, noMerge: true });
      });
    }

    /* ---------- 每帧推进 ---------- */
    function update(dt) {
      var i, q;
      for (i = self.popups.length - 1; i >= 0; i--) {
        self.popups[i].t += dt;
        if (self.popups[i].t >= self.popups[i].life) self.popups.splice(i, 1);
      }
      for (i = self.rings.length - 1; i >= 0; i--) {
        self.rings[i].t += dt;
        if (self.rings[i].t >= self.rings[i].life) self.rings.splice(i, 1);
      }
      for (i = self.parts.length - 1; i >= 0; i--) {
        q = self.parts[i];
        q.t += dt;
        q.x += q.vx * (dt / 16.67);
        q.y += q.vy * (dt / 16.67);
        q.vx *= 0.94;
        q.vy *= 0.94;
        if (q.t >= q.life) self.parts.splice(i, 1);
      }
      for (i = self.beams.length - 1; i >= 0; i--) {
        self.beams[i].t += dt;
        if (self.beams[i].t >= self.beams[i].life) self.beams.splice(i, 1);
      }
      for (i = self.ghosts.length - 1; i >= 0; i--) {
        self.ghosts[i].t += dt;
        if (self.ghosts[i].t >= self.ghosts[i].life) self.ghosts.splice(i, 1);
      }
      for (i = self.arcs.length - 1; i >= 0; i--) {
        self.arcs[i].t += dt;
        if (self.arcs[i].t >= self.arcs[i].life) self.arcs.splice(i, 1);
      }
      for (i = self.slashes.length - 1; i >= 0; i--) {
        self.slashes[i].t += dt;
        if (self.slashes[i].t >= self.slashes[i].life) self.slashes.splice(i, 1);
      }
      for (i = self.echoes.length - 1; i >= 0; i--) {
        var ec = self.echoes[i];
        ec.t += dt;
        ec.fade = clamp((ec.life - ec.t) / 380, 0, 1);
        if (ec.t >= ec.life) self.echoes.splice(i, 1);
      }
      for (i = self.fans.length - 1; i >= 0; i--) {
        var fn = self.fans[i];
        if (fn.track && !fn.track.dead && fn.follow && !fn.follow.dead) {
          var want = Math.atan2(
            fn.follow.body.position.y - fn.track.body.position.y,
            fn.follow.body.position.x - fn.track.body.position.x
          );
          var dif = want - fn.ang;
          while (dif > Math.PI) dif -= Math.PI * 2;
          while (dif < -Math.PI) dif += Math.PI * 2;
          fn.ang += dif * Math.min(1, dt / (fn.turn || 80));
        }
        fn.t += dt;
        if (fn.t >= fn.life) self.fans.splice(i, 1);
      }
      if (self.over) self.over.t += dt;
      if (self.shake > 0) self.shake = Math.max(0, self.shake - dt * 0.055);
    }

    self.bind = bind;
    self.update = update;
    /* 视觉层自己不再直接画（改由 renderer 统一绘制）；保留旧接口为空实现 */
    self.applyShake = function (ctx) {
      if (self.shake > 0.4) ctx.translate(V.range(-self.shake, self.shake), V.range(-self.shake, self.shake));
    };
    self.drawUnder = function () {};
    self.drawOver = function () {};
    self.overInfo = function () { return self.over; };

    return self;
  }

  return { create: create };
});
