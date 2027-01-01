/* =========================================================
 * js/render/renderer.js — Canvas 2D 最小渲染（模块 render/renderer）
 * ---------------------------------------------------------
 * P2b：固定输出分辨率 1080×1440（与设备 DPR 解耦，方便以后逐帧出片）。
 * 只读 Game 状态与 FX 数据，不写对局状态、不消耗逻辑随机流。
 * 画：场地、立绘（未加载时退回色球）、血条与名字、特效、标题栏、结算遮罩。
 * ========================================================= */
TBP.define('render/renderer', ['core/config', 'core/math', 'core/skill-primitives'], function (C, U, Prims) {
  'use strict';

  var FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';

  function create(canvas) {
    var ctx = canvas.getContext('2d');
    /* 固定后备尺寸：不乘 devicePixelRatio —— 视频导出与浏览器画面保持同一规格 */
    canvas.width = C.video.width;
    canvas.height = C.video.height;
    if (ctx) ctx.setTransform(1, 0, 0, 1, 0, 0);

    var images = {};

    function imgOf(src) {
      if (!src) return null;
      if (images[src]) return images[src];
      var im = new Image();
      im.onerror = function () { console.warn('[TBP] 立绘加载失败，退回色球：', src); };
      im.src = src;
      images[src] = im;
      return im;
    }

    /* 圆角矩形路径 */
    function rrect(x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function drawArena() {
      var a = C.arena;
      ctx.save();
      ctx.strokeStyle = '#101010';
      ctx.lineWidth = 11;
      ctx.strokeRect(a.x, a.y, a.w, a.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(a.x + 8, a.y + 8, a.w - 16, a.h - 16);
      ctx.restore();
    }

    /* 地底蔷薇：每朵独立画圈（生长曲线与判定共用 Prims.roseRadiusAt） */
    function drawRoses(game) {
      var list = game.roses || [];
      if (!list.length) return;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (game.time >= r.goneAt) continue;
        var cur = Prims.roseRadiusAt(r, game.time);
        if (cur < 4) continue;
        var fade = game.time <= r.until
          ? 1
          : Math.max(0, 1 - (game.time - r.until) / Math.max(1, r.goneAt - r.until));

        ctx.save();
        ctx.globalAlpha = 0.13 * fade;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, cur, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.92 * fade;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(r.x, r.y, cur, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.6 * fade;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([10, 14]);
        ctx.beginPath();
        ctx.arc(r.x, r.y, Math.max(1, cur - 14), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.globalAlpha = 0.5 * fade;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    /* 红雾：叠一层低透明度色罩 + 场地内描边（多片每片各叠一层，重叠处更深） */
    function drawMists(game) {
      var list = game.mists || [];
      if (!list.length) return;
      var a = C.arena;
      ctx.save();
      for (var i = 0; i < list.length; i++) {
        ctx.globalAlpha = 0.10;
        ctx.fillStyle = list[i].color;
        ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = list[i].color;
        ctx.lineWidth = 6;
        ctx.strokeRect(a.x + 4, a.y + 4, a.w - 8, a.h - 8);
      }
      ctx.restore();
    }

    /* 画一个单位；返回其视觉盒子顶部 y（血条定位用） */
    function drawUnit(u, game) {
      var p = u.body.position;
      var r = u.def.radius;
      var top = p.y - r;

      /* 影子 */
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + r * 0.72, r * 0.82, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      var im = imgOf(u.def.img);
      if (im && im.complete && im.naturalWidth) {
        var iw = im.naturalWidth, ih = im.naturalHeight;
        var sc = (r * (u.def.imgScale || 2.5)) / ih;
        var vw = iw * sc, vh = ih * sc;
        var bob = Math.sin(game.time * 0.0036 + (u.body.id || 0) * 1.7) * vh * 0.013;
        var x = p.x, y = p.y + bob;
        var A = C.arena;
        if (vw < A.w) x = U.clamp(x, A.x + vw / 2, A.x + A.w - vw / 2);
        if (vh < A.h) y = U.clamp(y, A.y + vh / 2, A.y + A.h - vh / 2);
        ctx.drawImage(im, x - vw / 2, y - vh / 2, vw, vh);
        top = y - vh / 2;
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = u.def.color || '#ffffff';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.stroke();
        /* 朝向小标记 */
        var dx = u.ai && u.ai.heading ? u.ai.heading.x : 1;
        var dy = u.ai && u.ai.heading ? u.ai.heading.y : 0;
        ctx.beginPath();
        ctx.arc(p.x + dx * r * 0.45, p.y + dy * r * 0.45, r * 0.18, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();
      }

      /* 受击闪白（只叠一层薄光 + 外圈，不把整个立绘盖住） */
      if (u.flash > 0) {
        var fa = U.clamp(u.flash / 300, 0, 1);
        ctx.save();
        ctx.globalAlpha = 0.22 * fa;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.82, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.65 * fa;
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.98, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      return Math.max(C.arena.y + 10, top);
    }

    function drawHp(u, game, top) {
      var p = u.body.position;
      var w = 112, h = 13;
      var x = U.clamp(p.x - w / 2, C.arena.x + 8, C.arena.x + C.arena.w - w - 8);
      var y = Math.max(C.arena.y + 26, top - 36);

      /* 名字 + 血量数字 */
      var label = u.def.name + ' ' + Math.ceil(u.hp) + '/' + u.hpMax;
      ctx.save();
      ctx.font = '600 18px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(label, p.x, y - 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, p.x, y - 8);
      ctx.restore();

      /* 血条 */
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      rrect(x - 2, y - 2, w + 4, h + 4, 5);
      ctx.fill();
      var pct = U.clamp(u.hp / u.hpMax, 0, 1);
      if (pct > 0) {
        var team = game.teams[u.team];
        ctx.fillStyle = (team && team.color) || '#7dff8a';
        rrect(x, y, Math.max(4, w * pct), h, 3);
        ctx.fill();
      }
      ctx.restore();

      /* 技能冷却点：亮 = 可用，暗 = 冷却中，白圈 = 正在前摇 */
      var sks = u.skills || [];
      if (sks.length) {
        ctx.save();
        var pr = 5.5, gap = 16;
        var sx = p.x - (sks.length - 1) * gap / 2;
        var sy = y + h + 12;
        for (var si = 0; si < sks.length; si++) {
          var sk = sks[si].def;
          var ready = sks[si].cd <= 0;
          ctx.beginPath();
          ctx.arc(sx + si * gap, sy, pr, 0, Math.PI * 2);
          ctx.fillStyle = ready ? (sk.color || '#ffffff') : 'rgba(0,0,0,0.55)';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.stroke();
          if (u.casting && u.casting.inst === sks[si]) {
            ctx.beginPath();
            ctx.arc(sx + si * gap, sy, pr + 4, 0, Math.PI * 2);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      /* 多人局：血条左侧 P1/P2 标记 */
      if (game.multiTeam) {
        ctx.save();
        ctx.font = '700 15px ' + FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = (game.teams[u.team] && game.teams[u.team].color) || '#ffffff';
        ctx.fillText('P' + (u.team + 1), x - 8, y + h / 2);
        ctx.restore();
      }
    }

    /* 投射物：阴阳玉（太极球）/ 飞刀 / 普通光球 */
    function drawProjectiles(game) {
      var list = game.projectiles || [];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : (p.ang || 0);
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.delay > 0) ctx.globalAlpha = 0.85;

        if (p.style === 'taiji') {
          ctx.save();
          ctx.rotate(game.time * 0.006);
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 18;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.r, -Math.PI / 2, Math.PI / 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, p.r / 2, p.r / 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, -p.r / 2, p.r / 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (p.style === 'knife') {
          ctx.rotate(ang);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.r * 1.9, 0);
          ctx.lineTo(-p.r * 0.6, p.r * 0.75);
          ctx.lineTo(-p.r * 0.2, 0);
          ctx.lineTo(-p.r * 0.6, -p.r * 0.75);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (p.style === 'arrow') {
          ctx.rotate(ang);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.r * 2.3, 0);
          ctx.lineTo(-p.r * 0.4, p.r * 0.7);
          ctx.lineTo(-p.r * 0.1, 0);
          ctx.lineTo(-p.r * 0.4, -p.r * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (p.style === 'butterfly') {
          ctx.rotate(ang);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(-p.r * 0.55, 0, p.r * 0.85, p.r * 0.55, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(p.r * 0.55, 0, p.r * 0.85, p.r * 0.55, 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, p.r * 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.style === 'ghost') {
          /* 无寿国幽灵：半透明浮空，下摆小波浪 */
          ctx.globalAlpha = 0.9;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 16;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, -p.r * 0.15, p.r, Math.PI, Math.PI * 2);
          ctx.lineTo(p.r, p.r * 0.7);
          ctx.quadraticCurveTo(p.r * 0.6, p.r * 1.1, p.r * 0.33, p.r * 0.65);
          ctx.quadraticCurveTo(0, p.r * 1.1, -p.r * 0.33, p.r * 0.65);
          ctx.quadraticCurveTo(-p.r * 0.6, p.r * 1.1, -p.r, p.r * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(-p.r * 0.35, -p.r * 0.1, p.r * 0.18, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(p.r * 0.35, -p.r * 0.1, p.r * 0.18, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.style === 'windarc') {
          /* 红叶扇风：朝前开口的弧形风刃 */
          ctx.rotate(ang);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(4, p.r * 0.28);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(-p.r * 0.55, 0, p.r * 1.25, -1.05, 1.05);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = Math.max(2, p.r * 0.12);
          ctx.beginPath();
          ctx.arc(-p.r * 0.55, 0, p.r * 1.25, -0.9, 0.9);
          ctx.stroke();
        } else {
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 16;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.beginPath();
          ctx.arc(0, 0, p.r * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawHud(game) {
      var title = game.teams.map(function (t) { return t.name; }).join(' vs ');
      var maxW = 900;
      var size = 44;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      do {
        ctx.font = '800 ' + size + 'px ' + FONT;
        size -= 2;
      } while (ctx.measureText(title).width > maxW && size > 20);

      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.strokeText(title, C.world.width / 2, 118);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(title, C.world.width / 2, 118);

      ctx.font = '500 20px ' + FONT;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText('种子 ' + game.seed + ' · 模式 ' + game.mode + ' · R 重开', C.world.width / 2, 166);
      ctx.restore();
    }

    function drawOver(game) {
      var W = C.world.width, H = C.world.height;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(0, 0, W, H);

      var txt = game.winner < 0 ? '平手' : (game.teams[game.winner].name + ' 获胜');
      var size = 76;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var maxW = 880;
      do {
        ctx.font = '900 ' + size + 'px ' + FONT;
        size -= 3;
      } while (ctx.measureText(txt).width > maxW && size > 30);

      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(txt, W / 2, H / 2 - 40);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(txt, W / 2, H / 2 - 40);

      ctx.font = '600 26px ' + FONT;
      ctx.lineWidth = 6;
      var sub = (game.byTimeout ? '时间到 · 按剩余血量判定' : 'KO') + ' · 按 R 或点击重新开始';
      ctx.strokeText(sub, W / 2, H / 2 + 54);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sub, W / 2, H / 2 + 54);
      ctx.restore();
    }

    /* 主绘制入口 */
    function draw(game, fx) {
      var W = C.world.width, H = C.world.height;

      ctx.save();
      if (fx) fx.applyShake(ctx);
      ctx.fillStyle = C.bg;
      ctx.fillRect(-100, -100, W + 200, H + 200);

      drawArena();
      drawMists(game);
      drawRoses(game);
      if (fx) fx.drawUnder(ctx);

      /* 按 y 排序：靠下的后画，贴身时前后遮挡正确 */
      var order = game.units.filter(function (u) { return !u.dead; }).slice();
      order.sort(function (a, b) { return a.body.position.y - b.body.position.y; });

      var i, tops = [];
      for (i = 0; i < order.length; i++) tops[i] = drawUnit(order[i], game);
      for (i = 0; i < order.length; i++) {
        var u = order[i];
        if (!u.dead) drawHp(u, game, tops[i]);
      }

      drawProjectiles(game);
      if (fx) fx.drawOver(ctx);
      ctx.restore();

      drawHud(game);
      if (game.state === 'over') drawOver(game);
    }

    /* 启动失败等致命错误：直接把原因画在画布上 */
    function drawFatal(msg) {
      var W = C.world.width, H = C.world.height;
      ctx.save();
      ctx.fillStyle = '#0a1420';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff8a8a';
      ctx.font = '700 40px ' + FONT;
      ctx.fillText('开局失败', W / 2, H / 2 - 90);
      ctx.fillStyle = '#ffffff';
      ctx.font = '500 26px ' + FONT;
      var lines = String(msg || '未知错误').split(/[；;]/).slice(0, 6);
      for (var i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i].slice(0, 34), W / 2, H / 2 - 20 + i * 40);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '500 20px ' + FONT;
      ctx.fillText('检查链接里的队伍 / 参数，或按 R 重试', W / 2, H - 120);
      ctx.restore();
    }

    return {
      draw: draw,
      drawFatal: drawFatal,
      canvas: canvas,
      ctx: ctx,
      images: images
    };
  }

  return { create: create };
});
