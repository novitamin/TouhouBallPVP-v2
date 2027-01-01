/* =========================================================
 * js/render/renderer.js — Canvas 2D 绘制（对齐原版 js/render.js）
 * ---------------------------------------------------------
 * 视觉实现来自原版 js/render.js（场景 / 立绘 / 血条 / 弹幕 / 技能实体 /
 * HUD / 神签读数 / 结算）。这里只做两件事：
 *   1. 固定 1080×1440 输出（不乘 devicePixelRatio，缩放交给 CSS）
 *   2. 把 v2 Game 状态适配成原版绘制读取的字段形状（只读，不写对局状态，
 *      不消耗逻辑随机流；视觉状态只存在渲染器内部）
 * 对外接口保持不变：create(canvas) → { draw(game, fx), drawFatal(msg), ... }
 * ========================================================= */
TBP.define('render/renderer', ['core/config', 'core/math', 'core/rng', 'core/skill-primitives'],
function (Cfg, U0, RNG, Prims) {
  'use strict';

  var V = RNG.visual;

  function create(canvas) {
    var ctx = canvas.getContext('2d');
    canvas.width = Cfg.video.width;
    canvas.height = Cfg.video.height;
    if (ctx) ctx.setTransform(1, 0, 0, 1, 0, 0);

    /* ---------- 兼容对象：供原版绘制代码读取 ---------- */
    var LU = {
      clamp: U0.clamp,
      vrand: function (a, b) { return V.range(a, b); }
    };
    var compatC = {
      bg: Cfg.bg, arena: Cfg.arena, rules: Cfg.rules,
      mode: 'fight', teams: []
    };
    var compatFx = {
      popups: [], rings: [], parts: [], beams: [], ghosts: [], arcs: [], fans: [], shake: 0
    };
    var LT = { Game: null, Render: { dpr: 1 }, Mut: null, loadImg: null };

    var imgCache = {};
    function imgOf(src) {
      if (!src) return null;
      if (imgCache[src]) return imgCache[src];
      var im = new Image();
      im.onerror = function () { console.warn('[TBP] 立绘加载失败，退回色球：', src); };
      im.src = src;
      imgCache[src] = im;
      return im;
    }
    LT.loadImg = function (src, cb) {
      var im = imgOf(src);
      if (im.complete && im.naturalWidth) { cb(im); return; }
      im.addEventListener('load', function () { cb(im); }, { once: true });
    };

    var C = compatC;
    var U = LU;
    var Fx = compatFx;

    /* =========================================================
     * 原版 js/render.js 主体
     * ========================================================= */
  var FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
  var FONT_ART = '"STKaiti","KaiTi","Songti SC","SimSun",serif';

  /* 跃起中的"视觉坐标"：身体物理上还停在起跳点（否则会撞人），
     但画面上要真的飞过去 —— 按 air.t 在 from → land 之间插值，再按正弦抬起来。
     不插值的话看起来只是"原地弹一下、随后瞬移到落点"，完全读不出"冲过去砸"。
     smoothstep 让起步和落地都慢一点，中间快，像被甩出去的一段弧。 */
  function airPos(u) {
    var a = u.air;
    var k = U.clamp(a.t / Math.max(1, a.dur), 0, 1);
    var e = k * k * (3 - 2 * k);
    return {
      x: a.from.x + (a.land.x - a.from.x) * e,
      y: a.from.y + (a.land.y - a.from.y) * e,
      k: k,
      lift: Math.sin(k * Math.PI) * (u.def.radius * 3.6)
    };
  }

  /* 立绘的视觉位置：含呼吸浮动与贴边补偿。
     绘制和血条都用它，否则贴边时血条会和头顶脱开 */
  function visual(u) {
    var p = u.body.position, r = u.def.radius;
    var ap = u.air ? airPos(u) : null;
    if (!u.image) {
      return ap
        ? { x: ap.x, y: ap.y - ap.lift, w: r * 2, h: r * 2 }
        : { x: p.x, y: p.y, w: r * 2, h: r * 2 };
    }
    var iw = u.image.naturalWidth || 240;
    var ih = u.image.naturalHeight || 240;
    var sc = (r * (u.def.imgScale || 2.5)) / ih;
    /* 跃起（凯风快晴）：离地那 0.5 秒立绘往上错开、略微缩小。
       影子仍然画在地面上，有了这个参照，"她飞过去了"就一眼能读出来 */
    var airK = ap ? Math.sin(ap.k * Math.PI) : 0;
    sc *= 1 - airK * 0.12;
    var vw = iw * sc, vh = ih * sc;
    var bob = Math.sin(LT.Game.time * 0.0036 + (u.body.id || 0) * 1.7) * vh * 0.013;
    var ar = LT.Game.arena;
    var x = ap ? ap.x : p.x;
    var y = (ap ? ap.y - ap.lift : p.y) + bob;
    if (vw < ar.w) x = U.clamp(x, ar.x + vw / 2, ar.x + ar.w - vw / 2);
    if (vh < ar.h) y = U.clamp(y, ar.y + vh / 2, ar.y + ar.h - vh / 2);
    return { x: x, y: y, w: vw, h: vh };
  }

  /* 关于「缓存渐变对象」的一个坑：
     CanvasGradient 的坐标在创建那一刻就按当时的 CTM 固定了，之后
     ctx.scale() / translate() 都不会带着渐变一起变。所以「建一个
     -1..1 的单位渐变，画的时候缩放复用」这条路走不通 —— 渐变会被
     压在创建时的几像素里，看起来就是一条白线。
     只有坐标本来就固定不变的渐变才值得缓存，跟尺寸绑定的一律每帧建。 */

  /* 立绘白色剪影：受击闪白用。按图片路径缓存，只生成一次 */
  var SIL = {};
  function silhouette(img) {
    var key = img.src || '_';
    if (SIL[key]) return SIL[key];
    var c = document.createElement('canvas');
    c.width = img.naturalWidth || 240;
    c.height = img.naturalHeight || 240;
    var x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, c.width, c.height);
    SIL[key] = c;
    return c;
  }


   /* '#ff6ec7' + 0.4 → 'rgba(255,110,199,0.4)'。渐变停靠点必须自带 alpha，
     globalAlpha 是整块生效的，没法让一条渐变自己淡出 */
  function hexA(hex, a) {
    if (!hex || hex.charAt(0) !== '#') return hex;
    var h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* 正多边形路径：护盾的六边晶体壳用（描边/填充都由调用方决定） */
  function polyPath(c, cx, cy, rad, sides, rot) {
    c.beginPath();
    for (var i = 0; i < sides; i++) {
      var a = rot + (i / sides) * Math.PI * 2;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }

  /* =========================================================
   * 离屏精灵缓存
   * ---------------------------------------------------------
   * 每帧现建的 createRadialGradient / createLinearGradient 是要花钱的：
   * 解析颜色串、建渐变对象、再由光栅器逐像素求值。死枪一次放 5 束光 +
   * 5 只蝶，一帧就能建出二三十个大面积渐变 —— 释放技能那一下的卡顿
   * 主要来自这里。
   *
   * 做法：把「形状固定，只有位置 / 大小 / 透明度在变」的东西先画进一张
   * 小 canvas，运行时只 drawImage。key 里带颜色和尺寸档，换色才重建。
   * ========================================================= */
  var SPR = {};
  var SPR_CAP = 160;        /* 上限兜底：颜色被乱调也不会把缓存撑爆 */

  function sprite(key, w, h, paint) {
    var s = SPR[key];
    if (s) return s;
    if (Object.keys(SPR).length > SPR_CAP) SPR = {};
    var dpr = (LT.Render && LT.Render.dpr) || 1;
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    var x = c.getContext('2d');
    x.scale(dpr, dpr);
    paint(x, w, h);
    SPR[key] = c;
    return c;
  }

  /* 人偶立绘：按路径缓存一份已加载的 Image。
     LT.loadImg 自己按 src 缓存原始对象，这里只是别每帧都挂回调 */
  var DOLL_IMG = {};
  function dollImgOf(path) {
    if (!path) return null;
    var rec = DOLL_IMG[path];
    if (!rec) {
      rec = DOLL_IMG[path] = { im: null };
      LT.loadImg(path, function (im) { rec.im = im; });
    }
    return rec.im;
  }

  /* 径向光点：白芯 → 色晕 → 全透明。枪口闪 / 蝶弹外晕 / 幽灵光晕共用 */
  function glowSprite(color, core) {
    var k = 'glow|' + color + '|' + core;
    return sprite(k, 64, 64, function (x, w, h) {
      var cx = w / 2, cy = h / 2;
      var g = x.createRadialGradient(cx, cy, 0, cx, cy, cx);
      g.addColorStop(0, 'rgba(255,255,255,' + (0.95 * core) + ')');
      g.addColorStop(0.42, hexA(color, 0.40));
      g.addColorStop(1, hexA(color, 0));
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, cx, 0, Math.PI * 2);
      x.fill();
    });
  }

  /* 宝珠（辉夜的神宝弹）：中心纯白 → 中段转本色 → 边缘 alpha 归零，
     整颗没有描边。颜色固定、只有大小在变，按颜色烘一张精灵缓存，
     运行时一次 drawImage —— 十颗弹每帧现建径向渐变太浪费。
     精灵的可见半径正好是画布半径（边缘本来就是全透明，不需要留白） */
  function orbSprite(color) {
    var k = 'orb|' + color;
    return sprite(k, 96, 96, function (x, w, h) {
      var c = w / 2, R = c;
      /* 白芯必须落在正中心：偏一点在 2 倍尺寸下会被看成"高光偏了" */
      var g = x.createRadialGradient(c, c, 0, c, c, R);
      g.addColorStop(0.00, 'rgba(255,255,255,1)');
      g.addColorStop(0.30, 'rgba(255,255,255,1)');
      g.addColorStop(0.44, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.56, hexA(color, 1));
      g.addColorStop(0.80, hexA(color, 1));
      g.addColorStop(0.93, hexA(color, 0.86));
      g.addColorStop(1.00, hexA(color, 0));
      x.fillStyle = g;
      x.beginPath();
      x.arc(c, c, R, 0, Math.PI * 2);
      x.fill();
    });
  }

  /* 蔷薇花（霓虹描边）：波浪花冠 + 四道内瓣弧线，只有轮廓在发光。
     参考图就是这种"空心发光的花" —— 实心五瓣圆点在几十朵连成一排时
     只会糊成一条粉带，远看根本认不出是花。

     沿边界可能有三百朵，一朵朵现画会掉帧，所以整朵（含辉光）预渲染。
     另外烘 4 个转角版本：整圈用同一张图会看出"同一个图章盖了一圈"，
     隔几朵转个角度，花冠的波浪就对不齐，才像各长各的 */
  function roseSprite(color, color2, v) {
    var k = 'rose|' + color + '|' + color2 + '|' + v;
    return sprite(k, 128, 128, function (x, w, h) {
      var R = 40;
      x.translate(w / 2, h / 2);
      x.rotate(v * 0.62);
      x.lineJoin = 'round';
      x.lineCap = 'round';

      /* 花冠：7 瓣的波浪剪影。等半径的圆看着像塑料环，有起伏才像
         "一圈花瓣挤在一起" */
      x.beginPath();
      for (var i = 0; i <= 168; i++) {
        var t = (i / 168) * Math.PI * 2;
        var rr = R * (1 + 0.085 * Math.cos(7 * t));
        var px = Math.cos(t) * rr, py = Math.sin(t) * rr;
        if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.closePath();

      /* 花腔：中心压暗、边缘提亮 —— 亮边要有"暗底"才跳得出来，
         整朵都填成浅粉就成了一张贴纸 */
      var g = x.createRadialGradient(0, 0, R * 0.06, 0, 0, R);
      g.addColorStop(0, hexA(color2, 0.88));
      g.addColorStop(0.55, hexA(color2, 0.72));
      g.addColorStop(0.86, hexA(color, 0.66));
      g.addColorStop(1, hexA(color, 0.9));
      x.fillStyle = g;
      x.fill();

      /* 外轮廓：粗描边带 shadowBlur 做辉光，再压一条发白的芯线 */
      x.shadowColor = color;
      x.shadowBlur = 26;
      x.lineWidth = 8;
      x.strokeStyle = hexA(color, 0.95);
      x.stroke();
      x.shadowBlur = 10;
      x.lineWidth = 3.2;
      x.strokeStyle = 'rgba(255,240,250,0.96)';
      x.stroke();
      x.shadowBlur = 0;

      /* 内瓣：四道同心但错开的弧。整圈闭合的椭圆会看成"同心圈"，
         只画一段弧才像叠起来的花瓣 */
      x.shadowColor = color;
      x.shadowBlur = 13;
      for (var q = 0; q < 4; q++) {
        var rad = R * (0.66 - q * 0.145);
        var a0 = -0.5 + q * 2.05;
        x.beginPath();
        x.arc(0, 0, rad, a0, a0 + Math.PI * 1.30);
        x.lineWidth = 3.6 - q * 0.5;
        x.strokeStyle = q === 0 ? 'rgba(255,238,248,0.9)' : hexA(color, 0.95);
        x.stroke();
      }
      x.shadowBlur = 0;
    });
  }

  /* 爱心（古明地恋「本我解放」）：霓虹描边 —— 中间透、边缘一圈亮到发白，
     外面糊一层同色辉光。12 颗同时在场，整颗烘成精灵，运行时只 rotate + scale。
     尺寸基准 HEART_UNIT 与 _heart 里的 s 对得上（sprite 160 见方，含辉光留白） */
  var HEART_UNIT = 34;
  function heartSprite(color, recall) {
    var k = 'heart|' + color + '|' + (recall ? 1 : 0);
    return sprite(k, 160, 160, function (x, w, h) {
      var s = HEART_UNIT;
      x.translate(w / 2, h / 2);
      x.lineJoin = 'round';

      /* 心形：两条三次贝塞尔镜像拼，尖朝下（运行时整体转 -90° 对齐速度） */
      x.beginPath();
      x.moveTo(0, s * 0.86);
      x.bezierCurveTo(-s * 1.16, s * 0.02, -s * 0.70, -s * 1.06, 0, -s * 0.44);
      x.bezierCurveTo(s * 0.70, -s * 1.06, s * 1.16, s * 0.02, 0, s * 0.86);
      x.closePath();

      /* 心腔只留一层很淡的同色，背景能透上来 —— 像参考图那样"空心" */
      var g2 = x.createLinearGradient(0, -s, 0, s);
      g2.addColorStop(0, hexA(color, 0.30));
      g2.addColorStop(0.62, hexA(color, 0.11));
      g2.addColorStop(1, hexA(color, 0.26));
      x.fillStyle = g2;
      x.fill();

      /* 辉光：靠 shadowBlur 往外糊，比再叠一层圆斑干净（圆斑会烘成泡泡） */
      x.shadowColor = color;
      x.shadowBlur = 30;
      x.lineWidth = 9;
      x.strokeStyle = hexA(color, 0.6);
      x.stroke();
      x.shadowBlur = 15;
      x.lineWidth = 6;
      x.strokeStyle = hexA(color, 0.98);
      x.stroke();
      x.shadowBlur = 0;
      x.lineWidth = 3;
      x.strokeStyle = recall ? '#dcfff0' : '#f4ffe8';
      x.stroke();
    });
  }

  /* 死之光束的横切剖面（法线方向 0→1）：紫边 → 白芯 → 紫边，两端软边。
     贴的时候沿长度方向拉伸即可，长度和宽度都不影响这张图 */
  function deathProfile() {
    return sprite('beam|death', 8, 96, function (x, w, h) {
      var g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.00, 'rgba(150,110,255,0)');
      g.addColorStop(0.18, hexA('#8f5ce8', 0.95));
      g.addColorStop(0.40, '#cdb0ff');
      g.addColorStop(0.50, '#ffffff');
      g.addColorStop(0.60, '#cdb0ff');
      g.addColorStop(0.82, hexA('#8f5ce8', 0.95));
      g.addColorStop(1.00, 'rgba(150,110,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    });
  }

  /* 蝴蝶：按「翅膀张开度」量化成 12 档各烘一张，运行时只按档位贴图。
     内部以 r = 15 画在 96×96 的中心，调用方按 r / 15 缩放 */
  var BF_UNIT = 15;
  var BF_N = 12;
  function butterflySprite(idx) {
    return sprite('bf|' + idx, 96, 96, function (x, w, h) {
      var r = BF_UNIT;
      var flap = 0.55 + 0.45 * (idx / (BF_N - 1));
      x.translate(w / 2, h / 2);

      /* 翅膀：以速度方向为轴，左右（上下）各一对；前翅大、后翅小 */
      for (var s = -1; s <= 1; s += 2) {
        for (var q = 0; q < 2; q++) {
          var sc = q === 0 ? 1 : 0.68;
          var off = q === 0 ? r * 0.15 : -r * 0.78;
          x.beginPath();
          x.moveTo(off, 0);
          x.bezierCurveTo(
            off + r * 0.66, s * r * 2.05 * flap * sc,
            off + r * 1.92, s * r * 1.52 * flap * sc,
            off + r * 1.06, s * r * 0.16
          );
          x.closePath();
          var wg = x.createLinearGradient(off, 0, off + r * 1.2, s * r * 1.5 * flap);
          wg.addColorStop(0, '#ffffff');
          wg.addColorStop(0.52, '#ffd6ec');
          wg.addColorStop(1, hexA('#ff9ed8', 0.92));
          x.fillStyle = wg;
          x.fill();
          x.lineWidth = 1.2;
          x.strokeStyle = 'rgba(255,255,255,0.85)';
          x.stroke();
        }
      }

      /* 蝶身：白色纺锤 + 两根触角 */
      x.beginPath();
      x.ellipse(0, 0, r * 0.95, r * 0.30, 0, 0, Math.PI * 2);
      x.fillStyle = '#ffffff';
      x.fill();
      x.beginPath();
      x.moveTo(r * 0.82, -r * 0.06);
      x.quadraticCurveTo(r * 1.6, -r * 0.58, r * 1.95, -r * 0.34);
      x.moveTo(r * 0.82, r * 0.06);
      x.quadraticCurveTo(r * 1.6, r * 0.58, r * 1.95, r * 0.34);
      x.strokeStyle = 'rgba(255,255,255,0.9)';
      x.lineWidth = 1.4;
      x.stroke();
    });
  }

  /* 幽灵：冷白光团 + 圆头 + 三段波浪裙 + 两点眼睛，按颜色烘一张。
     内部以 r = 24 画，调用方按 r / 24 缩放；透明度靠 globalAlpha 叠 */
  var GH_UNIT = 24;
  function ghostSprite(color) {
    return sprite('ghost|' + color, 124, 124, function (x, w, h) {
      var r = GH_UNIT;
      x.translate(w / 2, h / 2);

      /* 外晕 */
      x.globalCompositeOperation = 'lighter';
      var halo = x.createRadialGradient(0, 0, 0, 0, 0, r * 1.9);
      halo.addColorStop(0, hexA('#ffffff', 0.26));
      halo.addColorStop(0.45, hexA(color, 0.20));
      halo.addColorStop(1, hexA(color, 0));
      x.fillStyle = halo;
      x.beginPath();
      x.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      x.fill();
      x.globalCompositeOperation = 'source-over';

      /* 身体：圆头 + 三段波浪裙，下摆淡出成雾 */
      var g = x.createLinearGradient(0, -r, 0, r * 1.15);
      g.addColorStop(0, hexA('#ffffff', 0.95));
      g.addColorStop(0.5, hexA(color, 0.88));
      g.addColorStop(1, hexA(color, 0.16));
      x.beginPath();
      x.arc(0, -r * 0.12, r * 0.84, Math.PI, 0);
      x.lineTo(r * 0.84, r * 0.42);
      x.quadraticCurveTo(r * 0.56, r * 1.02, r * 0.30, r * 0.48);
      x.quadraticCurveTo(0, r * 0.02, -r * 0.30, r * 0.48);
      x.quadraticCurveTo(-r * 0.56, r * 1.02, -r * 0.84, r * 0.42);
      x.closePath();
      x.fillStyle = g;
      x.fill();
      x.lineWidth = 2;
      x.strokeStyle = hexA('#ffffff', 0.75);
      x.stroke();

      /* 眼睛：两点深蓝，保留"有脸"的辨识度 */
      x.fillStyle = '#3a4a7a';
      x.beginPath();
      x.ellipse(-r * 0.30, -r * 0.26, r * 0.10, r * 0.16, 0, 0, Math.PI * 2);
      x.fill();
      x.beginPath();
      x.ellipse(r * 0.30, -r * 0.26, r * 0.10, r * 0.16, 0, 0, Math.PI * 2);
      x.fill();
    });
  }

  /* 五角星路径：外半径 R、内半径 R×inner，rot 是自转角 */
  function starPath(ctx, cx, cy, R, inner, arms, rot) {
    ctx.beginPath();
    for (var i = 0; i < arms * 2; i++) {
      var rr = (i % 2) ? R * inner : R;
      var a = rot + i * Math.PI / arms - Math.PI / 2;
      var px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }

  var R = {
    ctx: null,
    canvas: null,

    init: function (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.dpr = dpr;
      canvas.width = LT.Game.W * dpr;
      canvas.height = LT.Game.H * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },

    draw: function () {
      var ctx = this.ctx;
      var g = LT.Game;
      var W = g.W, H = g.H;

      ctx.save();
      if (Fx.shake > 0.4) {
        /* vrand：纯视觉随机，不碰对局随机流（U.rand），否则种子复现会被帧率打乱 */
        var dprS = this.dpr || 1;
        var sx = U.vrand(-Fx.shake, Fx.shake);
        var sy = U.vrand(-Fx.shake, Fx.shake);
        /* 量化到整物理像素再平移。非整数平移会让底下的全屏填充和所有
           图形都掉进重采样路径，一次抖动能把整帧成本翻好几倍
           （实测空场 0.8ms → 6.2ms），而 1 物理像素的差别肉眼看不出来 */
        ctx.translate(Math.round(sx * dprS) / dprS, Math.round(sy * dprS) / dprS);
      }

      ctx.fillStyle = C.bg;
      ctx.fillRect(-80, -80, W + 160, H + 160);

      this._arena();
      this._rose();
      this._flowers();
      this._galaxies();
      this._fans();
      this._airMarks();
      this._aoes();
      this._erupts();
      this._flames();
      this._waves();
      this._surges();
      this._slips();
      this._dolls();
      this._gaps();
      this._trains();
      this._projectiles();
      this._rings();
      this._parts();
      this._ghosts();
      this._echoes();

      var i;
      /* 按 y 排序绘制：靠下的后画，贴身时前后关系才对 */
      var order = [];
      for (i = 0; i < g.units.length; i++) if (!g.units[i].dead) order.push(g.units[i]);
      order.sort(function (a, b) { return a.body.position.y - b.body.position.y; });
      for (i = 0; i < order.length; i++) this._ball(order[i]);
      for (i = 0; i < order.length; i++) this._hp(order[i]);
      for (i = 0; i < order.length; i++) this._mad(order[i]);
      this._meteors();
      this._mist();

      /* 时间停止：灰幕盖全场，只有发动者保持彩色（重绘一遍） */
      this._tstop();

      this._slashes();
      this._arcs();
      this._beams();
      this._popups();
      this._hud();
      this._mutLine();
      this._omi();

      ctx.restore();

      if (g.state === 'over') this._over();
    },

    /* ---------- 场地 ---------- */
    _arena: function () {
      var ctx = this.ctx, a = LT.Game.arena;
      ctx.save();
      ctx.strokeStyle = '#101010';
      ctx.lineWidth = 11;
      ctx.strokeRect(a.x, a.y, a.w, a.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(a.x + 8, a.y + 8, a.w - 16, a.h - 16);
      ctx.restore();

      ctx.save();
      ctx.font = '24px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillText('@去码头整杯冰咖啡', a.x + a.w / 2, a.y + a.h - 26);
      ctx.restore();
    },

    /* ---------- 蔷薇边界（地底蔷薇） ---------- */
    /* 整圈只由蔷薇自己拼出来：三排错开的花，花与花互相咬合才连成"墙"。
       不画任何圆弧描边 —— 一描边就变成"一圈花贴在圆环上"，
       而不是"花长成的一圈墙"。半径可能比擂台还大（= 对手到最近墙
       距离的 2 倍），所以整体裁到场地内，免得花画到黑框外面。 */
    /* 银河（壶中银河）：躺在地上的一团椭圆漩涡。
       整体在 scale(1, ry/rx) 的坐标里画 —— 后面所有 arc 都自动变成椭圆。
       配色注意：**这个场地是纯蓝底（#3193da）**，紫色系低透明度直接看不见
       （第一版 alpha 0.4 的旋臂在截图里几乎等于没有）。所以：
         ① 先用暗紫把椭圆"挖成一个洞"，靠明度差把它从蓝底上剥出来；
         ② 旋臂画两遍：宽的淡紫打底 + 细的白色提亮；
         ③ 星屑与边界线全部用白 / 近白。 */
    _galaxies: function () {
      var ctx = this.ctx;
      var gs = LT.Game.galaxies;
      var TAU = Math.PI * 2;
      for (var i = 0; i < gs.length; i++) {
        var g = gs[i];
        var fade = Math.min(1, g.t / 260) *
                   Math.min(1, Math.max(0, (g.life - g.t) / 420));
        if (fade <= 0) continue;
        var rot = g.t * 0.0006;

        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(g.x, g.y);
        ctx.scale(1, g.ry / g.rx);

        /* 1. 暗底：把椭圆挖成一个深色的洞。
           渐变半径取到 1.18rx —— 判定边缘（rx）落在渐变 0.847 的位置，
           那里正好是 20% 不透明度，再往外继续柔到 0；所以边缘是一条
           慢慢淡掉的过渡带，不是一圈硬边（用户要求"边缘柔和淡出到 20%"） */
        var edgeStop = 1 / 1.18;
        var hole = ctx.createRadialGradient(0, 0, 0, 0, 0, g.rx * 1.18);
        hole.addColorStop(0, hexA('#070318', 0.94));
        hole.addColorStop(0.45, hexA('#0f0826', 0.84));
        hole.addColorStop(0.70, hexA('#170d36', 0.55));
        hole.addColorStop(edgeStop, hexA('#241447', 0.20));
        hole.addColorStop(1, hexA('#2a1b5e', 0));
        ctx.fillStyle = hole;
        ctx.beginPath();
        ctx.arc(0, 0, g.rx * 1.18, 0, TAU);
        ctx.fill();

        /* 3. 三条旋臂：宽淡紫打底 + 细白提亮 */
        ctx.lineCap = 'round';
        for (var a = 0; a < 3; a++) {
          var base = rot * (1 + a * 0.05) + a * (TAU / 3);
          ctx.beginPath();
          for (var s = 0; s <= 1.001; s += 0.035) {
            var ang = base + s * 3.1;
            var rr = s * g.rx * 0.95;
            var px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          /* 旋臂的亮度要一直撑到外圈再淡出 —— 只在中心亮的话，
             臂的大部分长度都落在"已经淡成 0"的区间里，画面上就只剩中间一小截 */
          var ag = ctx.createRadialGradient(0, 0, 0, 0, 0, g.rx);
          ag.addColorStop(0, hexA('#ffffff', 1));
          ag.addColorStop(0.55, hexA('#d9d0ff', 0.88));
          ag.addColorStop(0.86, hexA(g.color, 0.5));
          ag.addColorStop(1, hexA(g.color, 0));
          ctx.strokeStyle = ag;
          ctx.lineWidth = 15;
          ctx.globalAlpha = fade * 0.30;
          ctx.stroke();
          ctx.globalAlpha = fade;
          ctx.lineWidth = 3.5;
          ctx.stroke();
        }

        /* 4. 星屑：位置在生成时就算好了（star.d / star.a），这里只让它们转 */
        for (var k = 0; k < g.stars.length; k++) {
          var st = g.stars[k];
          var sa = st.a + rot * st.sp * 1.6;
          var sr = st.d * g.rx * 0.96;
          var tw = 0.55 + 0.45 * Math.sin(g.t * 0.004 * st.sp + st.ph);
          ctx.globalAlpha = fade * tw;
          ctx.fillStyle = k % 3 === 0 ? '#ffffff' : '#e6e0ff';
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * sr, Math.sin(sa) * sr, st.s, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = fade;

        /* 5. 核心：白点 + 一枚十字光芒 */
        var core = ctx.createRadialGradient(0, 0, 0, 0, 0, 52);
        core.addColorStop(0, hexA('#ffffff', 1));
        core.addColorStop(0.26, hexA('#ffffff', 0.72));
        core.addColorStop(0.58, hexA(g.color, 0.42));
        core.addColorStop(1, hexA(g.color, 0));
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, TAU);
        ctx.fill();

        ctx.globalAlpha = fade * 0.8;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-68, 0); ctx.lineTo(68, 0);
        ctx.moveTo(0, -68); ctx.lineTo(0, 68);
        ctx.stroke();

        ctx.restore();
      }
    },

    _rose: function () {
      var g = LT.Game, ctx = this.ctx, A = g.arena, now = g.time;
      var list = g.roses || [];
      for (var ri = 0; ri < list.length; ri++) {
        var r = list[ri];
        if (now >= r.goneAt) continue;
        var cur = g.roseRadiusOf(r);
        if (cur < 2) continue;
        var a = 1;
        if (now >= r.until) {
          var kf = U.clamp((now - r.until) / Math.max(1, r.goneAt - r.until), 0, 1);
          a = (1 - kf) * (1 - kf);
        }
        if (a <= 0.01) continue;
        var c2 = r.color2 || '#ff9ed8';
        var sps = [roseSprite(r.color, c2, 0), roseSprite(r.color, c2, 1),
                   roseSprite(r.color, c2, 2), roseSprite(r.color, c2, 3)];
        ctx.save();
        ctx.beginPath();
        ctx.rect(A.x, A.y, A.w, A.h);
        ctx.clip();
        ctx.globalAlpha = a;
        var spin = now * 0.00022 + ri * 1.3;
        var roseD = U.clamp(cur * 0.5, 75, 126);
        var hw = roseD * 0.5;
        var step = roseD * 0.48;
        var n = U.clamp(Math.round(cur * Math.PI * 2 / step), 8, 200);
        for (var q = 0; q < 2; q++) {
          var off = spin + q * (Math.PI / n);
          for (var i = 0; i < n; i++) {
            var ang = off + (i / n) * Math.PI * 2;
            var s = 1 + 0.10 * Math.sin(now * 0.004 + i * 1.7 + q * 2.1);
            var hm = hw * s;
            var rad = cur + (q ? 3 : -3);
            ctx.drawImage(sps[(i + q * 2) % 4],
              r.x + Math.cos(ang) * rad - hm,
              r.y + Math.sin(ang) * rad - hm,
              hm * 2, hm * 2);
          }
        }
        ctx.restore();
      }
    },

    /* ---------- 向日葵（风见幽香「花鸟风月」） ---------- */
    /* 每朵花自己计时：长出 → 0.5 秒开花 → 4 秒枯萎。
       这里是纯绘制：花的数据与判定在 skills.js（spawnFlower / Prims.update）。 */
    _flowers: function () {
      var ctx = this.ctx, g = LT.Game, now = g.time;
      var fs = g.flowers;
      if (!fs || !fs.length) return;

      for (var i = 0; i < fs.length; i++) {
        var f = fs[i];
        if (f.dead) continue;

        /* 判定期结束后的淡出：lifeMs 之后按 fadeMs 线性消失 */
        var fade = 1;
        if (f.t > f.lifeMs) {
          fade = U.clamp(1 - (f.t - f.lifeMs) / Math.max(1, f.fadeMs), 0, 1);
        }
        if (fade <= 0.02) continue;

        var reach = (f.effectR || 60) * 0.9 + (f.r || 34) + 24;

        /* 地面光斑：花心的暖黄 + 外圈草绿，收边到完全透明 */
        var grd = ctx.createRadialGradient(f.x, f.y, reach * 0.12, f.x, f.y, reach);
        grd.addColorStop(0, hexA(f.color || '#ffd23e', 0.24 * fade));
        grd.addColorStop(0.55, hexA('#7fd44a', 0.12 * fade));
        grd.addColorStop(1, hexA('#3f7a2a', 0));
        ctx.save();
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(f.x, f.y, reach, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        /* 开花进度：bloomMs 之前是花苞，之后才张开 */
        var bloom = U.clamp(f.t / Math.max(1, f.bloomMs), 0, 1);
        var ge = bloom * bloom * (3 - 2 * bloom);      /* smoothstep，开得不突兀 */

        this._sunflower(f, ge, fade, now);
      }
    },

    /* ---------- 幻影分身（风见幽香「双重魔炮」） ---------- */
    /* 纯绘制：一个半透明的自己站在对手背后陪本体蓄力。
       没有血条、没有实体圈 —— 它不参与战斗，只是一段演出（见 g.echoes）。 */
    _echoes: function () {
      var ctx = this.ctx, g = LT.Game, now = g.time;
      var es = g.echoes;
      if (!es || !es.length) return;

      for (var i = 0; i < es.length; i++) {
        var e = es[i];
        if (e.dead) continue;
        var fade = e.fade == null ? 1 : e.fade;
        if (fade <= 0.02) continue;

        var r = e.r || 74;
        var col = e.color || '#ffe14a';
        var ch = U.clamp(e.charge || 0, 0, 1);

        ctx.save();

        /* 脚下：一圈虚影环，和真人的实心光圈区分开 */
        ctx.globalAlpha = 0.18 * fade;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + r * 0.88, r * 1.02, r * 0.33, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.55 * fade;
        ctx.strokeStyle = hexA(col, 0.8);
        ctx.lineWidth = 4;
        ctx.stroke();

        if (e.img) {
          var ih = e.img.naturalHeight || 240;
          var iw = e.img.naturalWidth || 240;
          var sc = (r * (e.imgScale || 2.5)) / ih;
          var vw = iw * sc, vh = ih * sc;
          var flip = (e.face || 1) * (e.imgFacing === 'right' ? 1 : -1);
          var bob = Math.sin(now * 0.005 + i * 1.7) * vh * 0.012;

          /* 背后一层暖光：让"影子"从深色背景里浮出来 */
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          var grd = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, vw * 0.55);
          grd.addColorStop(0, hexA(col, (0.16 + 0.16 * ch) * fade));
          grd.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(e.x, e.y, vw * 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          /* 主体：半透明立绘 */
          ctx.save();
          ctx.translate(e.x, e.y + bob);
          ctx.scale(flip, 1);
          ctx.globalAlpha = (0.44 + 0.10 * ch) * fade;
          ctx.drawImage(e.img, -vw / 2, -vh / 2, vw, vh);
          ctx.restore();

          /* 叠一层叠加混合的亮边，像投影仪打出来的影像 */
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.translate(e.x, e.y + bob);
          ctx.scale(flip, 1);
          ctx.globalAlpha = (0.10 + 0.10 * ch) * fade;
          ctx.drawImage(e.img, -vw / 2 - 3, -vh / 2 - 3, vw + 6, vh + 6);
          ctx.restore();
        } else {
          ctx.globalAlpha = 0.28 * fade;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(e.x, e.y, r * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }

        /* 蓄力光球：跟着"朝对手"的方向浮在身前 */
        if (ch > 0.02 && e.aimX != null) {
          var dx = e.aimX - e.x, dy = e.aimY - e.y;
          var dl = Math.sqrt(dx * dx + dy * dy) || 1;
          var mx = e.x + dx / dl * (r + 26);
          var my = e.y + dy / dl * (r + 26);
          var orbR = 10 + 26 * ch;

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          var og = ctx.createRadialGradient(mx, my, 0, mx, my, orbR * 2.2);
          og.addColorStop(0, hexA('#ffffff', 0.95 * fade));
          og.addColorStop(0.35, hexA(col, 0.75 * fade));
          og.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = og;
          ctx.beginPath();
          ctx.arc(mx, my, orbR * 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.restore();
      }
    },

    /* 单朵向日葵：影子 + 茎 + 两片叶 + 12 瓣 + 花心 + 血条。
       ge = 开花进度（0 = 花苞、1 = 全开），fade = 整片田的淡出 */
    _sunflower: function (f, ge, fade, now) {
      var ctx = this.ctx;
      var x = f.x, y = f.y;
      var r = (f.r || 34) * (0.4 + 0.6 * ge);
      var sway = Math.sin(now * 0.002 + (f.seed || 0)) * (1.6 + 1.6 * ge);

      ctx.save();
      ctx.globalAlpha = fade * (0.35 + 0.65 * ge);

      /* 影子：花站在地上，没有影子会像贴纸 */
      ctx.fillStyle = 'rgba(22,48,18,0.26)';
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.95, r * 0.8, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();

      /* 茎：从根部弯向花盘（sway 就是风吹的那点偏） */
      ctx.strokeStyle = '#3f8a37';
      ctx.lineWidth = Math.max(3, r * 0.15);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + r * 0.95);
      ctx.quadraticCurveTo(x + sway * 0.5, y + r * 0.25, x + sway, y - r * 0.1);
      ctx.stroke();

      /* 两片叶：一左一右，位置跟着茎的弯度走 */
      ctx.fillStyle = '#4da33f';
      ctx.beginPath();
      ctx.ellipse(x + sway * 0.4 - r * 0.44, y + r * 0.46, r * 0.42, r * 0.16, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + sway * 0.6 + r * 0.42, y + r * 0.60, r * 0.34, r * 0.14, 0.45, 0, Math.PI * 2);
      ctx.fill();

      /* 花盘 */
      var cx = x + sway, cy = y - r * 0.42;

      /* 花瓣：12 瓣两色交错，慢慢转 */
      for (var p = 0; p < 12; p++) {
        var a = p / 12 * Math.PI * 2 + now * 0.00035 + (f.seed || 0);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.fillStyle = (p % 2) ? '#ffd83a' : '#ffbf1f';
        ctx.beginPath();
        ctx.ellipse(r * 0.52, 0, r * 0.36, r * 0.165, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      /* 花心：深褐 + 一点高光，别画成纯黑 */
      ctx.fillStyle = '#7a4a1e';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,214,120,0.55)';
      ctx.beginPath();
      ctx.arc(cx - r * 0.10, cy - r * 0.10, r * 0.13, 0, Math.PI * 2);
      ctx.fill();

      /* 血条：掉过血才画（三朵花各自一条，一眼看出还差几下） */
      if (f.hp < f.hpMax) {
        var bw = Math.max(46, r * 1.5), bh = 5;
        var bx = x - bw / 2, by = y - r * 1.75;
        ctx.globalAlpha = fade;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
        ctx.fillStyle = '#ffd23e';
        ctx.fillRect(bx, by, bw * U.clamp(f.hp / f.hpMax, 0, 1), bh);
      }

      ctx.restore();
    },

    /* ---------- 单位 ---------- */
    _ball: function (u) {
      var ctx = this.ctx;
      var p = u.body.position, r = u.def.radius;
      var now = LT.Game.time;
      /* 隐身（本我解放）：整个人淡到几乎看不见，只留一圈虚线说她还在。
         血条照常画（_hp 不受影响）—— 观众靠血条追位置，否则真像画面出 bug */
      var veiled = !!u.veil;
      var va = veiled ? 0.22 : 1;

      /* 跃起中：地面点跟着插值走 —— 影子落在她正下方，光靠影子就能
         读出"她飞到哪了"，而不是原地弹一下再瞬移 */
      var ap = u.air ? airPos(u) : null;
      var gx = ap ? ap.x : p.x, gy = ap ? ap.y : p.y;

      /* 朝向：横向速度够大才翻，翻完锁 240ms —— 否则贴墙抖动时会左右闪
         u.face = 屏幕朝向（1 朝右 / -1 朝左），再乘原图朝向才是绘制缩放 */
      if (Math.abs(u.body.velocity.x) > 1.2 && now >= u.faceLock) {
        var want = u.body.velocity.x > 0 ? 1 : -1;
        if (want !== u.face) { u.face = want; u.faceLock = now + 240; }
      }
      var flip = u.face * (u.def.imgFacing === 'right' ? 1 : -1);

      ctx.save();

      /* 冲刺拖影 */
      if (u.dash && !veiled) {
        var sp = Math.sqrt(u.body.velocity.x * u.body.velocity.x + u.body.velocity.y * u.body.velocity.y);
        var gn = Math.min(7, Math.ceil(sp / 3.5));
        for (var g = 1; g <= gn; g++) {
          var gk = g / gn;
          ctx.beginPath();
          ctx.arc(p.x - u.body.velocity.x * g * 1.7, p.y - u.body.velocity.y * g * 1.7,
                  r * (1 - gk * 0.40), 0, Math.PI * 2);
          ctx.fillStyle = u.def.color;
          ctx.globalAlpha = 0.26 * (1 - gk) + 0.04;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      /* 影子：立绘是"站"着的，投影更宽更扁。隐身时连影子也不留。
         跃起时影子缩小并变淡 —— 在俯视图里它是判断"离地多高"的唯一参照，
         没有它，立绘只是往上挪了一点，看起来像画歪了 */
      if (!veiled) {
        var airK0 = ap ? Math.sin(ap.k * Math.PI) : 0;
        var shr = 1 - airK0 * 0.42;
        ctx.fillStyle = 'rgba(0,0,0,' + (0.15 * (1 - airK0 * 0.6)).toFixed(3) + ')';
        ctx.beginPath();
        if (u.image) ctx.ellipse(gx, gy + r * 0.92, r * 0.86 * shr, r * 0.22 * shr, 0, 0, Math.PI * 2);
        else ctx.ellipse(gx, gy + r * 0.95, r * 0.66 * shr, r * 0.19 * shr, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      /* 起跳点：脚下被踩散的火焰（只在她刚离地那一小段亮，免得整段空中都糊着） */
      if (u.air) {
        var ak0 = U.clamp(u.air.t / Math.max(1, u.air.dur), 0, 1);
        if (ak0 < 0.55) {
          var gk = ak0 / 0.55;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.beginPath();
          ctx.arc(p.x, p.y + r * 0.55, r * (0.9 + gk * 1.0), 0, Math.PI * 2);
          ctx.strokeStyle = '#ff6a12';
          ctx.lineWidth = 8 * (1 - gk);
          ctx.globalAlpha = 0.55 * (1 - gk);
          ctx.stroke();
          ctx.restore();
        }
      }

      /* 脚下光圈：立绘没有圆边，靠它区分敌我 + 表示"站在地上"。
         跃起时人不在地上，这圈光跟着淡掉，免得看起来像还站着。

         多单位对局（2v2 / 3v3）：这一圈改用**队伍色** —— 四个人同场时
         观众要认的是"谁跟谁一队"，角色本身靠立绘就认得出来。
         1v1 仍然用角色自己的颜色，画面与以前完全一致 */
      if (u.image && !veiled && !u.air) {
        var pl = 0.5 + 0.5 * Math.sin(now * 0.004 + (u.body.id || 0) * 1.3);
        var ch = u.casting ? 1 : 0;
        var ringCol = LT.Game.multiTeam ? teamColor(u.team) : u.def.color;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + r * 0.88, r * 1.06, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fillStyle = ringCol;
        ctx.globalAlpha = ch ? 0.20 + pl * 0.10 : 0.10;
        ctx.fill();
        ctx.strokeStyle = ringCol;
        ctx.lineWidth = ch ? 7 + pl * 4 : 5;
        ctx.globalAlpha = ch ? 0.70 + pl * 0.30 : 0.48;
        ctx.stroke();
        /* 多人局：光圈再描一道更实的边，缩小的画面上也能一眼分阵营 */
        if (LT.Game.multiTeam) {
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.85;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      /* 十王审判进行中：脚下一圈缓慢旋转的判决环 */
      if (u.judgement) {
        var jc = (u.judgement.skill && u.judgement.skill.def && u.judgement.skill.def.color) || '#b9a8ff';
        ctx.save();
        ctx.translate(p.x, p.y + r * 0.9);
        ctx.rotate(now * 0.0012);
        ctx.beginPath();
        for (var jo = 0; jo < 10; jo++) {
          var ja = Math.PI * 2 * jo / 10;
          var jx = Math.cos(ja) * r * 1.18, jy = Math.sin(ja) * r * 0.4;
          if (jo === 0) ctx.moveTo(jx, jy); else ctx.lineTo(jx, jy);
        }
        ctx.closePath();
        ctx.strokeStyle = hexA(jc, 0.6);
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      /* 蓄力光环 */
      if (u.casting && !veiled) {
        var col = u.casting.inst.def.color || '#fff';
        var pulse = 0.5 + 0.5 * Math.sin(LT.Game.time * 0.03);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 16 + pulse * 10, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 5;
        ctx.globalAlpha = 0.5 + pulse * 0.4;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      /* 催眠：脚下一块 50% 透明度的紫色实心椭圆。
         必须画在立绘**之前** —— 这个是"地面"，画在后面会把裙摆、腿一起
         染成紫的，看着像人物掉了色。外扩波和头顶 Z 仍然在人物之后画 */
      for (var he = 0; he < u.status.length; he++) {
        if (u.status[he].id !== 'hypno') continue;
        var hec = u.status[he].color || '#c08ae8';
        var hev = visual(u);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + r * 0.92, hev.w * 0.58, hev.w * 0.22, 0, 0, Math.PI * 2);
        ctx.fillStyle = hexA(hec, 0.5);
        ctx.fill();
      }

      /* 跃起拖出的白色速度线：从起跳点指向她此刻的位置，
         几条平行白光 + 身前一团白热。参考的是"冲过去把对手撞飞"那一下的观感，
         没有这道线，插值飞行的立绘看起来像被拖动了 */
      if (ap && !veiled) {
        var tx = ap.x, ty = ap.y - ap.lift;
        var dxa = ap.x - u.air.from.x, dya = ap.y - u.air.from.y;
        var la = Math.sqrt(dxa * dxa + dya * dya);
        if (la > 8) {
          var ux = dxa / la, uy = dya / la;
          var nx = -uy, ny = ux;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          for (var t = 0; t < 7; t++) {
            var off = (t - 3) * r * 0.17;
            var lg = la * (0.5 + 0.14 * Math.sin(t * 2.1 + now * 0.02));
            ctx.beginPath();
            ctx.moveTo(tx + nx * off, ty + ny * off);
            ctx.lineTo(tx + nx * off - ux * lg, ty + ny * off - uy * lg);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.4;
            ctx.globalAlpha = 0.34 * (1 - Math.abs(t - 3) / 4);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(tx, ty, r * 0.85, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,246,214,0.50)';
          ctx.fill();
          ctx.restore();
        }
      }

      if (u.image) {
        var v = visual(u);
        var vw = v.w, vh = v.h;

        ctx.save();
        if (u.mirror) {
          /* 镜像（净颇梨之镜）：虚影 —— 三层残影 + 低透明度主体 +
             横向扫描线 + 八角镜框，一眼看出"不是真人" */
          var mvx = u.body.velocity.x, mvy = u.body.velocity.y;
          var ml = Math.sqrt(mvx * mvx + mvy * mvy);
          var mnx = ml > 0.2 ? mvx / ml : 0, mny = ml > 0.2 ? mvy / ml : 0;

          for (var mg = 3; mg >= 1; mg--) {
            ctx.save();
            ctx.translate(v.x - mnx * mg * 11, v.y - mny * mg * 11);
            ctx.scale(flip, 1);
            ctx.globalAlpha = 0.13 - mg * 0.028;
            ctx.drawImage(u.image, -vw / 2, -vh / 2, vw, vh);
            ctx.restore();
          }

          /* 背后的青光 */
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          var mgr = ctx.createRadialGradient(v.x, v.y, 0, v.x, v.y, vw * 0.62);
          mgr.addColorStop(0, hexA('#8f7bff', 0.26));
          mgr.addColorStop(0.55, hexA('#6f8bff', 0.10));
          mgr.addColorStop(1, hexA('#6f8bff', 0));
          ctx.fillStyle = mgr;
          ctx.beginPath();
          ctx.arc(v.x, v.y, vw * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          /* 主体：低透明度 + 呼吸 */
          ctx.save();
          ctx.translate(v.x, v.y);
          ctx.scale(flip, 1);
          ctx.globalAlpha = 0.46 + 0.06 * Math.sin(now * 0.02);
          ctx.drawImage(u.image, -vw / 2, -vh / 2, vw, vh);
          ctx.restore();

          /* 横向扫描线：把"半透明立绘"读成"投影" */
          ctx.save();
          ctx.beginPath();
          ctx.rect(v.x - vw / 2, v.y - vh / 2, vw, vh);
          ctx.clip();
          ctx.strokeStyle = 'rgba(190, 210, 255, 0.16)';
          ctx.lineWidth = 2;
          var scanY = ((now * 0.12) % (vh + 60)) - 30;
          for (var sy = scanY; sy < vh; sy += 46) {
            ctx.beginPath();
            ctx.moveTo(v.x - vw / 2, v.y - vh / 2 + sy);
            ctx.lineTo(v.x + vw / 2, v.y - vh / 2 + sy);
            ctx.stroke();
          }
          ctx.restore();

          /* 八角镜框：脚下 */
          var mr = r * 1.35;
          ctx.save();
          ctx.translate(p.x, p.y + r * 0.9);
          ctx.rotate(now * 0.0006);
          ctx.beginPath();
          for (var mo = 0; mo < 8; mo++) {
            var ma = Math.PI * 2 * mo / 8 + Math.PI / 8;
            var mx2 = Math.cos(ma) * mr, my2 = Math.sin(ma) * mr * 0.36;
            if (mo === 0) ctx.moveTo(mx2, my2); else ctx.lineTo(mx2, my2);
          }
          ctx.closePath();
          ctx.strokeStyle = hexA('#b9a8ff', 0.55);
          ctx.lineWidth = 3;
          ctx.setLineDash([9, 7]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        } else {
          ctx.translate(v.x, v.y);
          ctx.scale(flip, 1);
          /* 分身：半透明立绘，和真身一眼区分 */
          if (u.def.clone) ctx.globalAlpha = 0.78;
          if (veiled) ctx.globalAlpha = va;
          ctx.drawImage(u.image, -vw / 2, -vh / 2, vw, vh);
        }
        ctx.restore();

        /* 受击闪白：染剪影，不盖白圆 —— 否则整块立绘糊成一坨 */
        if (u.flash > 0) {
          var sil = silhouette(u.image);
          ctx.save();
          ctx.translate(v.x, v.y);
          ctx.scale(flip, 1);
          ctx.globalAlpha = (u.flash / 150) * 0.72 * va;
          ctx.drawImage(sil, -vw / 2, -vh / 2, vw, vh);
          ctx.restore();
          ctx.globalAlpha = 1;
        }
      } else {
        ctx.save();
        ctx.globalAlpha = va;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = u.def.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x - r * 0.20, p.y - r * 0.26, r * 0.54, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fill();

        /* 受击闪光：叠白但保留本色，不要糊成白饼 */
        if (u.flash > 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = (u.flash / 150) * 0.45 * va;
          ctx.fill();
          ctx.globalAlpha = va;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.lineWidth = 9;
        ctx.strokeStyle = 'rgba(12,12,12,0.78)';
        ctx.stroke();

        ctx.font = 'bold ' + Math.round(r * 0.80) + 'px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 9;
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.strokeText(u.def.name.charAt(0), p.x, p.y + r * 0.04);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(u.def.name.charAt(0), p.x, p.y + r * 0.04);
        ctx.restore();
      }

      /* 减速状态：冰蓝描边（催眠在下面单独画，不共用一个环 —— 
         两种减速叠在身上时，光看颜色分不出是被谁减速的） */
      for (var i = 0; i < u.status.length; i++) {
        if (u.status[i].spdMul && u.status[i].id !== 'hypno') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(120,220,255,0.75)';
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      }

      /* 减伤护盾（佛体金刚石）：包住整个立绘的一层六边晶体壳。
         壳在 = 正在减伤，壳消失 = 减伤结束 —— 比在头顶挂个字直观得多。
         用六边形而不是圆：圆环在这游戏里已经被减速、审判、隐身用过了，
         一眼分不出是谁的；有切面才像"金刚石" */
      for (var gi = 0; gi < u.status.length; gi++) {
        var gsh = u.status[gi];
        if (!gsh.guardMul || gsh.guardMul >= 1) continue;
        var gc = gsh.color || '#9fe6ff';
        var gv = visual(u);
        var gcx = gv.x, gcy = gv.y;
        var grd = Math.max(gv.w, gv.h) * 0.60;
        var gp = 0.5 + 0.5 * Math.sin(now * 0.005);
        var grot = now * 0.0006;

        ctx.save();

        /* 外膜：只在外圈上色，中间透出立绘 */
        polyPath(ctx, gcx, gcy, grd, 6, grot);
        var ggr = ctx.createRadialGradient(gcx, gcy, grd * 0.45, gcx, gcy, grd);
        ggr.addColorStop(0, hexA(gc, 0));
        ggr.addColorStop(0.80, hexA(gc, 0.14 + gp * 0.06));
        ggr.addColorStop(1, hexA(gc, 0.40 + gp * 0.12));
        ctx.fillStyle = ggr;
        ctx.fill();

        /* 主棱：先铺一道粗而淡的辉光，再压一条细亮线，棱才有"发光"感 */
        ctx.strokeStyle = hexA(gc, 0.16 + gp * 0.08);
        ctx.lineWidth = 14;
        ctx.stroke();

        ctx.strokeStyle = hexA(gc, 0.72 + gp * 0.24);
        ctx.lineWidth = 5;
        ctx.stroke();

        /* 内层六边：反向慢转，细白线，给壳一点厚度 */
        polyPath(ctx, gcx, gcy, grd * 0.84, 6, -grot * 0.7 + 0.5);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.18 + gp * 0.14).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.stroke();

        /* 三个顶点上的小菱形：绕着壳公转，壳因此是"活的" */
        for (var gk = 0; gk < 3; gk++) {
          var ga = -grot * 1.4 + (gk / 3) * Math.PI * 2;
          var gsx = gcx + Math.cos(ga) * grd, gsy = gcy + Math.sin(ga) * grd;
          var gss = 6 + gp * 2;
          ctx.save();
          ctx.translate(gsx, gsy);
          ctx.rotate(ga + Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(gss, 0);
          ctx.lineTo(0, -gss);
          ctx.lineTo(-gss, 0);
          ctx.lineTo(0, gss);
          ctx.closePath();
          ctx.fillStyle = 'rgba(255,255,255,' + (0.55 + gp * 0.35).toFixed(3) + ')';
          ctx.fill();
          ctx.restore();
        }

        ctx.restore();
      }

      /* 催眠标记：脚下一块紫椭圆 + 头顶 Z。尺寸全按 visual() 的包围盒取 ——
         立绘是 imgScale(2.5)×r 画的，按 r 画环会正好切在胸口上，
         那是画错了不是没醒目标 */
      for (var hi = 0; hi < u.status.length; hi++) {
        var hs = u.status[hi];
        if (hs.id !== 'hypno') continue;
        var hc = hs.color || '#c08ae8';
        var hv = visual(u);
        var hph = (now - (hs.t0 || now)) / 1000;

        /* 地面外扩波：两圈周期 0.9 秒的细线残影（实心椭圆在立绘之前画，
           见上面那段）。尺寸和那块椭圆同一套参数，才像从它上面荡开的 */
        var hgw = hv.w * 0.58, hgh = hv.w * 0.22;
        var hgy = p.y + r * 0.92;

        for (var hwv = 0; hwv < 2; hwv++) {
          var hk2 = ((hph / 0.9) + hwv * 0.5) % 1;
          ctx.beginPath();
          ctx.ellipse(p.x, hgy, hgw * (1 + hk2 * 0.62), hgh * (1 + hk2 * 0.62),
                      0, 0, Math.PI * 2);
          ctx.strokeStyle = hc;
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.5 * (1 - hk2);
          ctx.stroke();
        }

        /* ③ 头顶 Z：三个错相位往上飘，越飘越小越淡。
           放在人物右侧（hv.w*0.40）而不是正上方 —— 正上方一定会撞到血条 */
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var hz = 0; hz < 3; hz++) {
          var hkz = ((hph / 1.5) + hz / 3) % 1;
          var hzs = 24 + 14 * hkz;
          var hzx = hv.x + hv.w * 0.40 + hkz * hv.w * 0.10;
          var hzy = hv.y - hv.h * 0.16 - hkz * hv.h * 0.18;
          ctx.font = 'bold ' + Math.round(hzs) + 'px ' + FONT;
          ctx.lineWidth = 6;
          ctx.strokeStyle = 'rgba(38,10,56,0.85)';
          ctx.globalAlpha = 0.95 * (1 - hkz * 0.65);
          ctx.strokeText('Z', hzx, hzy);
          ctx.fillStyle = '#f6d9ff';
          ctx.fillText('Z', hzx, hzy);
        }
        ctx.globalAlpha = 1;
      }

      /* 火焰护体（不死鸟复活后）：一圈火团贴着球烧。
         底层一片暖红给出"热"的体积，上面 14 个小火团各自错相位抖动 ——
         比整圈描边更像火，也比画 14 个三角形便宜。
         半径在 r+4 ~ r+25 之间抖动、单团 5~13px，看着是散开的一圈火星，
         不是规规矩矩的圆环 —— 之前几版把它做成贴着立绘的火舌环，
         整圈形状太"设计"，反而比这版碎火难看 */
      if (u.aura) {
        var ac = u.aura.color || '#ff6a12';
        var ax = u.aura.r || 40;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + ax * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = ac;
        ctx.globalAlpha = 0.15 + 0.05 * Math.sin(now * 0.009);
        ctx.fill();

        var an = 14;
        for (var k = 0; k < an; k++) {
          var aa = (k / an) * Math.PI * 2 + now * 0.0035;
          var af = 0.5 + 0.5 * Math.sin(now * 0.013 + k * 1.9);
          var arr = r + 4 + af * ax * 0.52;
          ctx.beginPath();
          ctx.arc(p.x + Math.cos(aa) * arr, p.y + Math.sin(aa) * arr,
                  5 + af * 8, 0, Math.PI * 2);
          ctx.fillStyle = af > 0.62 ? '#ffe066' : ac;
          ctx.globalAlpha = 0.28 + af * 0.42;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      /* 隐身的"存在感"：一圈断续的虚线环。没有它的话，人淡到 0.15
         会被当成掉帧/没画出来；有了这圈虚线，观众立刻读成"她在，但看不见" */
      if (veiled) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 13, 0, Math.PI * 2);
        ctx.setLineDash([12, 15]);
        ctx.lineDashOffset = -now * 0.03;
        ctx.strokeStyle = u.veil.color || u.def.color;
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = 0.42;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    },

    _hp: function (u) {
      /* 镜像不画血条/技能球：3 秒的幻影，画了会让人以为是第二个真身 */
      if (u.mirror) return;
      /* 只看移动时不画血条：血量永远满格，画出来只会挡视线 */
      if ((C.mode || 'fight') === 'move') return;

      var ctx = this.ctx;
      var now = LT.Game.time;
      var num = String(Math.max(0, Math.ceil(u.hp)));

      /* 队内序号：0 = 首发，1 = 队友。多单位对局里用来错开血条、左右分标 */
      var idx = 0;
      if (LT.Game.multiTeam) {
        for (var ti = 0; ti < LT.Game.units.length; ti++) {
          var ou = LT.Game.units[ti];
          if (ou.team !== u.team) continue;
          if (ou === u) break;
          if (!ou.def.clone) idx++;
        }
      }

      /* 跟着立绘的视觉头顶走（同一个 visual()，贴边时不会脱开） */
      var v = visual(u);
      /* 四人挤成一团时血量数字会互相压死：队友的血条整体抬高 38px，
         两层的错位足够看清，又不会飘到别人的立绘上 */
      var by = v.y - v.h / 2 - (u.image ? 44 : 52) - (idx % 2 === 1 ? 38 : 0);

      /* 血条始终跟着角色头顶走，贴到上边框就直接画到框外，
         不要挪到脚下 —— 位置固定了才好在乱战里一眼找到人 */
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';

      ctx.font = 'bold 46px ' + FONT;
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.strokeText(num, v.x, by);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(num, v.x, by);

      var bw = LT.Game.multiTeam ? 108 : 148, bh = 15;
      var bx = v.x - bw / 2;
      var ty = by + 10;

      /* 队伍标：多单位对局时血条外侧贴一个小方块写 P1 / P2，
         颜色就是队伍色。1v1 不画。
         队里第 2 个人（P1 的队友）标在血条右侧 —— 两个队友常常挤在一起，
         都标左边会互相压住，左右分开就没这个问题 */
      if (LT.Game.multiTeam) {
        var tag = 'P' + (u.team + 1);
        var tagW = 30, tagH = bh;
        var tagX = idx % 2 === 1 ? (bx + bw + 7) : (bx - tagW - 7);
        tagX = U.clamp(tagX, 4, LT.Game.W - tagW - 4);
        ctx.fillStyle = teamColor(u.team);
        ctx.globalAlpha = 0.92;
        ctx.fillRect(tagX, ty, tagW, tagH);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, tagX + tagW / 2, ty + tagH / 2 + 0.5);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
      }

      ctx.fillStyle = 'rgba(8,8,8,0.85)';
      ctx.fillRect(bx, ty, bw, bh);

      var ratio = Math.max(0, u.hp / u.hpMax);
      ctx.fillStyle = ratio > 0.5 ? '#5ee08a' : ratio > 0.25 ? '#ffd23f' : '#ff4d4d';
      ctx.fillRect(bx + 2, ty + 2, Math.max(0, (bw - 4) * ratio), bh - 4);

      /* 永夜归返标尺：从当前血量画到「rewindMs 之前」的血量位置。
         白段落在黑底上 = 发动后会补到这里；压在彩条上 = 这部分会被抹掉。
         数据来自技能实例的 inst.hist（core.trackHpHist 记的），这里只画 */
      for (var wi = 0; wi < u.skills.length; wi++) {
        var wdef = u.skills[wi].def;
        if (!wdef || !wdef.rewindMs) continue;
        var whp = LT.Game.hpHistAt(u.skills[wi], wdef.rewindMs);
        if (whp === null || whp === undefined) break;
        var wr = U.clamp(whp / u.hpMax, 0, 1);
        var inner = bw - 4;
        var wa = bx + 2 + inner * Math.min(U.clamp(ratio, 0, 1), wr);
        var wb = bx + 2 + inner * Math.max(U.clamp(ratio, 0, 1), wr);
        var wp = 0.5 + 0.5 * Math.sin(now * 0.004 + 0.6);
        ctx.fillStyle = '#f4f9ff';
        ctx.globalAlpha = 0.50 + wp * 0.10;
        ctx.fillRect(wa, ty + 2, Math.max(0, wb - wa), bh - 4);
        /* 一圈极淡的边框：白段压在彩条上时，靠它和"血条本身"分开 */
        ctx.globalAlpha = 0.55 + wp * 0.20;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(wa + 0.5, ty + 2.5, Math.max(0, wb - wa) - 1, bh - 6);
        /* 前沿一根亮一点的竖线：目标值本身要看得见 */
        ctx.globalAlpha = 0.55 + wp * 0.25;
        ctx.fillRect(bx + 2 + inner * wr - 1, ty + 1, 2.5, bh - 2);
        ctx.globalAlpha = 1;
        break;
      }

      /* 普攻冷却 */
      var cdR = 1 - Math.min(1, u.cd / LT.Game.rules.cooldown);
      ctx.fillStyle = 'rgba(8,8,8,0.5)';
      ctx.fillRect(bx, ty + bh + 4, bw, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillRect(bx, ty + bh + 4, bw * cdR, 6);

      /* 技能能量球：冷却期间随时间从左往右充满，满格才亮。
         被动技（幻胧月睨）没有冷却，画成一颗常亮的球只会让人以为
         "这招随时能按"，所以整颗跳过，它的状态由右侧的疯狂条表达 */
      var oy = ty + bh + 18;
      var oi = 0;
      for (var i = 0; i < u.skills.length; i++) {
        if (u.skills[i].def && u.skills[i].def.passive) continue;
        this._orb(bx + 10 + oi * 26, oy, 8.5, u.skills[i], now, (u.body.id || 0) * 0.7 + i * 1.9);
        oi++;
      }

      ctx.restore();
    },

    /* 疯狂条（铃仙 · 幻胧月睨）：画在角色右侧的竖条。
       条高 = 层数上限，填充 = 当前层数；层数越高颜色越暗红，满了开始呼吸。
       观众不用去数飘字，看这一根就知道"对面快疯了没有" */
    _mad: function (u) {
      var st = null;
      for (var i = 0; i < u.status.length; i++) {
        if (u.status[i].id === 'madness') { st = u.status[i]; break; }
      }
      if (!st || !st.stacks) return;

      var ctx = this.ctx;
      var now = LT.Game.time;
      var v = visual(u);
      var h = 104, w = 15;
      var x = v.x + v.w / 2 + 16;
      var y = v.y - h / 2;
      var max = st.max || 10;
      var k = Math.min(1, st.stacks / max);
      var full = st.stacks >= max;

      ctx.save();

      /* 槽底 + 外框 */
      ctx.fillStyle = 'rgba(8,8,8,0.78)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x, y, w, h);

      /* 填充从下往上：低层偏粉，接近满层转暗红，颜色本身就是危险度 */
      var fh = Math.max(0, (h - 4) * k);
      ctx.fillStyle = k < 0.4 ? '#ff6f9c' : k < 0.8 ? '#f0345f' : '#b3122f';
      ctx.fillRect(x + 2, y + h - 2 - fh, w - 4, fh);

      /* 每层一根分隔线：条再长也能一眼数出几层 */
      if (max <= 20) {
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 1;
        for (var s = 1; s < max; s++) {
          var sy = y + h - 2 - (h - 4) * (s / max);
          ctx.beginPath();
          ctx.moveTo(x + 2, sy);
          ctx.lineTo(x + w - 2, sy);
          ctx.stroke();
        }
      }

      /* 刚叠层：整条闪一下白，让"这一下打中 = 又疯一层"对得上 */
      var since = now - (st.popAt || 0);
      if (since >= 0 && since < 220) {
        ctx.globalAlpha = 0.55 * (1 - since / 220);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
      }

      /* 满层：外圈呼吸，提示"到顶了，再打也不会更疯" */
      if (full) {
        var pl = 0.5 + 0.5 * Math.sin(now * 0.008);
        ctx.strokeStyle = '#ff2e63';
        ctx.globalAlpha = 0.45 + pl * 0.45;
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 2.5, y - 2.5, w + 5, h + 5);
        ctx.globalAlpha = 1;
      }

      /* 层数写在条下方：黑描边保证在任何底色上都读得出来 */
      ctx.font = 'bold 28px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.strokeText(String(st.stacks), x + w / 2, y + h + 26);
      ctx.fillStyle = full ? '#ff5f8f' : '#ffd6e6';
      ctx.fillText(String(st.stacks), x + w / 2, y + h + 26);

      ctx.restore();
    },

    /* 一颗技能能量球。
       cd0 是这一轮冷却的满值，cd/cd0 决定充了多少；
       用圆形 clip + 从左往右的矩形铺色，进度是连续的，不会突然整颗变色 */
    _orb: function (cx, cy, r, inst, now, phase) {
      var ctx = this.ctx;
      var col = inst.def.color || '#ffffff';
      var span = inst.cd0 || inst.def.cd || 1;
      var ready = inst.cd <= 0;
      var k = ready ? 1 : U.clamp(1 - inst.cd / span, 0, 1);

      /* 空槽：压暗的底，留一丝本色好认出是哪一招 */
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,8,8,0.8)';
      ctx.fill();
      ctx.globalAlpha = 0.20;
      ctx.fillStyle = col;
      ctx.fill();
      ctx.globalAlpha = 1;

      if (k > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();

        /* 已充能：从左往右铺满，宽度就是进度 */
        var w = r * 2 * k;
        ctx.fillStyle = col;
        ctx.globalAlpha = ready ? 1 : 0.92;
        ctx.fillRect(cx - r, cy - r, w, r * 2);

        /* 液面前沿一道白线：看得出是在涨，不是跳变 */
        if (!ready && w > 2.5) {
          ctx.globalAlpha = 0.8;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cx - r + w - 2, cy - r, 2.5, r * 2);
        }

        /* 球面高光，别糊成一块色饼；刚起步时压淡，免得像"空球里飘着个白点" */
        ctx.globalAlpha = 0.34 * Math.min(1, k * 3);
        ctx.beginPath();
        ctx.arc(cx - r * 0.28, cy - r * 0.32, r * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();
      }

      /* 外框 */
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.stroke();

      /* 就绪：整颗亮起，外面套一圈呼吸光 */
      if (ready) {
        var pl = 0.5 + 0.5 * Math.sin(now * 0.006 + phase);
        ctx.beginPath();
        ctx.arc(cx, cy, r + 2.5 + pl * 1.6, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.18 + pl * 0.46;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    },

    /* ---------- 技能实体 ---------- */
    _projectiles: function () {
      var ctx = this.ctx;
      var ps = LT.Game.projectiles;
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        var taiji = p.style === 'taiji';
        var knife = p.style === 'knife';
        var spear = p.style === 'spear';
        var butterfly = p.style === 'butterfly';
        var ghost = p.style === 'ghost';
        var heart = p.style === 'heart';
        var arrow = p.style === 'arrow';
        var windArc = p.style === 'windarc';
        var orb = p.style === 'orb';
        var bullet = p.style === 'bullet';

        for (var j = 0; j < p.trail.length; j++) {
          /* 蝶弹 / 幽灵 / 爱心 / 箭 / 风波 / 宝珠自带尾迹，这里不再叠通用圆点 */
          if (butterfly || ghost || heart || arrow || windArc || orb) break;
          var k = j / p.trail.length;
          ctx.beginPath();
          ctx.arc(p.trail[j].x, p.trail[j].y, p.r * 0.75 * k, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = 0.05 + 0.30 * k;
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        if (taiji) { this._taiji(p); continue; }
        if (knife) { this._knife(p); continue; }
        if (spear) { this._spear(p); continue; }
        if (butterfly) { this._butterfly(p); continue; }
        if (ghost) { this._ghost(p); continue; }
        if (heart) { this._heart(p); continue; }
        if (arrow) { this._arrow(p); continue; }
        if (windArc) { this._windArcProj(p); continue; }
        if (orb) { this._orbProj(p); continue; }
        if (bullet) { this._bullet(p); continue; }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.9;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    },

    /* 宝珠（耀眼的龙玉 / 蓬莱的玉枝）：中心亮白、往外过渡到本色、
       边缘不透明度掉到 0，外面再叠一层加法柔光 —— 没有任何描边。

       判定半径 p.r 仍然是圆心到球体边缘；球体视觉放大到 1.16 倍、
       柔光铺到 4.6 倍，这样"看着大、判定小"的那点容错留给了命中手感 */
    _orbProj: function (p) {
      var ctx = this.ctx;
      var t = LT.Game.time;
      var R = p.r * 1.16;
      /* 呼吸：同一批五颗用一个相位会整齐地一起胀缩，像在打拍子；
         用坐标错开相位，各弹各的才像活的光 */
      var pulse = 1 + 0.05 * Math.sin(t * 0.005 + p.x * 0.017 + p.y * 0.011);

      /* 0. 尾迹：一串由小到大、由淡到浓的圆，一次 fill 收工。
         不做成一个个小光球 —— 十颗弹各拖一串光球会糊成一条灯带 */
      var tl = p.trail.length;
      if (tl > 1) {
        ctx.beginPath();
        for (var j = 0; j < tl; j += 2) {
          var q = p.trail[j];
          ctx.moveTo(q.x + p.r * 0.5, q.y);
          ctx.arc(q.x, q.y, p.r * (0.14 + 0.50 * (j / tl)), 0, Math.PI * 2);
        }
        ctx.fillStyle = hexA(p.color, 0.16);
        ctx.fill();
      }

      /* 1. 外晕：加法混合的柔光，负责"彩色边缘自然淡进背景"这一段。
         白色核心压到 0.35 —— 光晕自己那颗白芯叠上来会把球体的白芯糊成一团 */
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22;
      var gs = glowSprite(p.color, 0.35);
      var gd = R * 2.9 * pulse;
      ctx.drawImage(gs, p.x - gd / 2, p.y - gd / 2, gd, gd);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      /* 2. 球体：白芯 → 本色 → 透明（见 orbSprite） */
      var d = R * 2 * pulse;
      ctx.drawImage(orbSprite(p.color), p.x - d / 2, p.y - d / 2, d, d);
    },

    /* 子弹（铃仙 · 狂视调律）：长方形弹身 + 前头一个半圆弹头，朝行进方向躺着。
       判定仍然是半径 p.r 的圆 —— 造型比判定长，尾巴和弹头尖那一点不算命中，
       和宝珠"看着大、判定小"是同一套取舍：宁可多给一点容错。
       出膛前（delay > 0）整颗不画，见 _projectiles 开头那一道。 */
    _bullet: function (p) {
      var ctx = this.ctx;
      var ang = (Math.abs(p.vx) + Math.abs(p.vy)) > 0.01
        ? Math.atan2(p.vy, p.vx)
        : (p.ang || 0);

      var hl = p.r * 1.55;        /* 半长（含弹头） */
      var hw = p.r * 0.62;        /* 半宽 */
      var neck = hl - hw;         /* 弹身与半圆的交界 */

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      /* 弹身 + 弹头：一条闭合路径，先长方形再半圆，避免接缝 */
      ctx.beginPath();
      ctx.moveTo(-hl, -hw);
      ctx.lineTo(neck, -hw);
      ctx.arc(neck, 0, hw, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-hl, hw);
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.stroke();

      /* 弹身一道白芯：和默认圆弹的"白芯"同一个口径，看起来是同一套弹幕 */
      ctx.beginPath();
      ctx.moveTo(-hl * 0.62, 0);
      ctx.lineTo(neck + hw * 0.35, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = hw * 0.72;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.restore();
    },

    /* 弧形风波（红叶扇风）：朝行进方向张开的弯月，淡红。
       r 只是判定半径，视觉上的弯月半径约 2.6 倍、宽度也更宽 ——
       判定是圆的、画的是弧，这一层不匹配是故意的：
       弧的两端不该有伤害，只有推出去的那道风压有。

       delay 期间（还在扇面上"蓄"）缩到 35% 并半透明，
       出膛后恢复到全尺寸：这样"依次变大"的三波才不会一上来就重叠成一团。 */
    _windArcProj: function (p) {
      /* 还没出膛（delay > 0）：不画。
         原来是"跟着手慢慢长大、由透明变实"，那就是一团在蓄的气 ——
         挥手的手感全没了。现在这颗弹在出膛前根本不存在，
         扇到哪一刻，哪一刻凭空甩出一道风。 */
      if (p.delay > 0) return;

      var ctx = this.ctx;
      var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : (p.ang || 0);

      /* 出膛后 130ms 内张开：一道很窄的弧迅速向两侧拉开 —— 这是"甩"的形状，
         不是"长大"的形状。只影响视觉，判定半径 p.r 全程不变。 */
      var age = p.launchT ? (LT.Game.time - p.launchT) : 999;
      /* 80ms 内成型：起始就已经是九成大小，只做透明度淡入 + 一点点撑开。
         张开太快太满会变成"从球里长出来"，一样是生长感；甩出去应该是刷地出现 */
      var open = age >= 80 ? 1 : Math.max(0, age / 80);
      var eo = open * open;
      var grow = 0.90 + 0.10 * eo;
      var alpha = 0.30 + 0.70 * eo;
      var spread = 0.55 + 0.45 * eo;               /* 张角从 55% 展开到满 */

      var R = p.r * 2.6 * grow;                    /* 弯月半径 */
      var half = 1.06 * spread;                    /* 张角半角（满时约 61°） */
      var th = Math.max(11, p.r * 0.72 * grow);    /* 弧的厚度 */

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      /* 底光：蓝底上一块淡红会发灰，先用加法光晕把它托起来 */
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.20;
      var halo = ctx.createRadialGradient(p.r * 0.5, 0, 0, p.r * 0.5, 0, R * 1.05);
      halo.addColorStop(0, hexA(p.color, 0.26));
      halo.addColorStop(0.55, hexA(p.color, 0.09));
      halo.addColorStop(1, hexA(p.color, 0));
      ctx.beginPath();
      ctx.arc(p.r * 0.5, 0, R * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      /* 弯月本体：把圆心往后退 (R - r)，让前缘正好落在判定半径上 */
      ctx.translate(p.r - R, 0);
      ctx.globalAlpha = alpha;
      /* 内弧的张角收窄到 87% —— 同心圆环带的两端是平的（像切了一刀的香肠），
         收窄之后两端自然收成尖，才是一道"刃" */
      ctx.beginPath();
      ctx.arc(0, 0, R, -half, half);
      ctx.arc(0, 0, R - th, half * 0.87, -half * 0.87, true);
      ctx.closePath();
      /* 厚度方向的渐变：外缘淡进、中段压一条偏白的高光带、内缘再淡出。
         起点必须从**圆心**（0）开始 —— 之前从 R-th 起，弧的两翼
         （x ≈ 0.49R）正好落在渐变范围外，被第一个全透明的色标整条吃掉，
         看起来就只剩中间一小截"眉毛"。 */
      var g = ctx.createLinearGradient(0, 0, R, 0);
      g.addColorStop(0, hexA('#ff5f6d', 0.34));
      g.addColorStop(0.45, hexA('#ff6b7a', 0.46));
      g.addColorStop(0.70, hexA('#ff8f9a', 0.88));
      g.addColorStop(0.86, hexA('#ffc3c9', 0.97));
      g.addColorStop(0.95, hexA('#ff4a5c', 0.99));
      g.addColorStop(1, hexA('#ff4a5c', 0.42));
      ctx.fillStyle = g;
      ctx.fill();

      /* 弧的一点点描边：只描外缘，白、很细，用来把边缘从蓝底上"切"出来 */
      ctx.globalAlpha = alpha * 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, R - th * 0.1, -half * 0.94, half * 0.94);
      ctx.strokeStyle = hexA('#ff5f6d', 0.85);
      ctx.lineWidth = Math.max(1.5, th * 0.1);
      ctx.stroke();

      /* 拖尾：三道更小更淡的弧，落在身后 —— 这是扇子扫过去的轨迹，
         不是"光"的余晖，所以用细线、不用填充 */
      for (var w = 1; w <= 3; w++) {
        ctx.globalAlpha = alpha * (0.34 / w);
        ctx.beginPath();
        ctx.arc(-w * th * 0.9, 0, (R - th * 0.55) * (1 - w * 0.05),
          -half * (0.86 - w * 0.04), half * (0.86 - w * 0.04));
        ctx.strokeStyle = hexA('#ff8f9a', 0.75);
        ctx.lineWidth = Math.max(2, th * 0.13 / w);
        ctx.stroke();
      }

      ctx.restore();
    },

    /* 箭（弓与箭）：细长杆 + 三角箭头 + 尾羽 + 一道光尾。
       r 是判定半径（14），视觉长度约 4.2 倍 —— 箭是长的，圆只是命中范围 */
    _arrow: function (p) {
      var ctx = this.ctx;
      var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : (p.ang || 0);
      var L = p.r * 4.4, W = p.r * 0.9;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      /* 底光：蓝底上一条白线太单薄，先垫一层加法的光晕把箭"托"出来 */
      ctx.globalCompositeOperation = 'lighter';
      var halo = ctx.createRadialGradient(0, 0, 0, 0, 0, L * 0.95);
      halo.addColorStop(0, hexA(p.color, 0.55));
      halo.addColorStop(0.6, hexA(p.color, 0.16));
      halo.addColorStop(1, hexA(p.color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, L * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      /* 光尾：从身后拖出来，往外淡掉 */
      var tail = ctx.createLinearGradient(-L * 1.7, 0, L * 0.4, 0);
      tail.addColorStop(0, hexA(p.color, 0));
      tail.addColorStop(1, hexA(p.color, 0.72));
      ctx.strokeStyle = tail;
      ctx.lineWidth = W * 0.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-L * 1.7, 0);
      ctx.lineTo(L * 0.4, 0);
      ctx.stroke();

      /* 箭杆 */
      ctx.fillStyle = '#f4f7ff';
      ctx.fillRect(-L * 0.9, -W * 0.17, L * 1.3, W * 0.34);
      ctx.fillStyle = 'rgba(60,50,110,0.35)';
      ctx.fillRect(-L * 0.9, W * 0.09, L * 1.3, W * 0.1);

      /* 箭头：细长三角，尖在行进方向 */
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(L * 0.34, -W);
      ctx.lineTo(L * 0.62, 0);
      ctx.lineTo(L * 0.34, W);
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(40,30,80,0.55)';
      ctx.stroke();

      /* 尾羽 */
      ctx.beginPath();
      ctx.moveTo(-L * 0.86, 0);
      ctx.lineTo(-L * 1.28, -W * 1.15);
      ctx.lineTo(-L * 0.52, 0);
      ctx.lineTo(-L * 1.28, W * 1.15);
      ctx.closePath();
      ctx.fillStyle = hexA(p.color, 0.95);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(40,30,80,0.4)';
      ctx.stroke();

      /* 箭尖的高光点 */
      ctx.beginPath();
      ctx.arc(L * 0.88, 0, W * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.restore();
    },

    /* 飞刀：刀身朝速度方向，银色渐变刀刃 + 深色柄。
       r 是判定半径（10），视觉长度约为它的 3 倍 —— 刀是长的，圆只是命中范围。
       时停里悬停的刀没有速度，改用出手时记下的 p.ang（刀尖对着对手） */
    _knife: function (p) {
      var ctx = this.ctx;
      var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : (p.ang || 0);
      var L = p.r * 3.2, W = p.r * 0.95;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      /* 刀身：细长五边形，白刃尖 → 银灰刀根 */
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(L * 0.12, -W);
      ctx.lineTo(-L * 0.5, -W * 0.62);
      ctx.lineTo(-L * 0.5, W * 0.62);
      ctx.lineTo(L * 0.12, W);
      ctx.closePath();
      var grad = ctx.createLinearGradient(-L * 0.5, 0, L, 0);
      grad.addColorStop(0, '#8f97a6');
      grad.addColorStop(0.65, '#e8edf6');
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(18,22,30,0.6)';
      ctx.stroke();

      /* 柄 + 护手 */
      ctx.fillStyle = '#343a46';
      ctx.fillRect(-L * 1.02, -W * 0.4, L * 0.5, W * 0.8);
      ctx.fillStyle = '#9aa2b1';
      ctx.fillRect(-L * 0.56, -W * 0.75, L * 0.1, W * 1.5);
      ctx.restore();
    },

    /* 冈格尼尔：巨大化的结晶血枪。参考原作立绘 ——
       多面晶体枪尖（亮红渐白高光）+ 深红棱面 + 枪身侧伸的碎晶，
       背后还绕着几片公转的小晶体。r 是判定半径（16），视觉长度约为 4.6 倍 */
    _spear: function (p) {
      var ctx = this.ctx;
      var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : (p.ang || 0);
      /* 头部宽、枪尖饱满；柄部收细拉长 —— 重剑头+细长柄的比例 */
      var L = p.r * 5.8, Wd = p.r * 1.15;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      /* 1. 血色外晕（加法混合，托在最底层） */
      ctx.globalCompositeOperation = 'lighter';
      var halo = ctx.createRadialGradient(0, 0, 0, 0, 0, L * 0.72);
      halo.addColorStop(0, hexA(p.color, 0.42));
      halo.addColorStop(0.55, hexA(p.color, 0.16));
      halo.addColorStop(1, hexA(p.color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, L * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      /* 2. 绕枪公转的碎晶（3 片小晶体，位置随 p.spin 走） */
      for (var s = 0; s < 3; s++) {
        var sa = p.spin * (0.055 + s * 0.008) + s * 2.094;
        var sr = Wd * (1.25 + 0.3 * (s % 2));
        var sx = -L * 0.30 + Math.cos(sa) * sr * 0.8;
        var sy = Math.sin(sa) * sr;
        var ss = Wd * (0.30 + 0.08 * s);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(sa);
        ctx.beginPath();
        ctx.moveTo(ss, 0);
        ctx.lineTo(0, -ss * 0.55);
        ctx.lineTo(-ss, 0);
        ctx.lineTo(0, ss * 0.55);
        ctx.closePath();
        ctx.fillStyle = s % 2 ? '#7e0f1f' : '#c9364a';
        ctx.fill();
        ctx.restore();
      }

      /* 3. 枪身侧伸的两片大碎晶：从头部肩点向后外侧张开的结晶棘刺 */
      for (var d = -1; d <= 1; d += 2) {
        ctx.beginPath();
        ctx.moveTo(L * 0.30, d * Wd * 0.62);
        ctx.lineTo(-L * 0.06, d * Wd * 1.85);
        ctx.lineTo(-L * 0.28, d * Wd * 0.90);
        ctx.lineTo(-L * 0.12, d * Wd * 0.40);
        ctx.closePath();
        var sg2 = ctx.createLinearGradient(L * 0.30, 0, -L * 0.28, 0);
        sg2.addColorStop(0, '#e24a5a');
        sg2.addColorStop(1, hexA('#5c0a18', 0.55));
        ctx.fillStyle = sg2;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(40,4,10,0.5)';
        ctx.stroke();
      }

      /* 4. 主枪体：棱面晶体 —— 头部最宽、柄部收细，做出"结晶锤头+细枪柄"的多面感 */
      var body = ctx.createLinearGradient(-L * 0.85, 0, L, 0);
      body.addColorStop(0, hexA('#5c0a18', 0.25));
      body.addColorStop(0.48, '#a11226');
      body.addColorStop(0.84, '#ff2e4d');
      body.addColorStop(1, '#ff8fa0');
      ctx.beginPath();
      ctx.moveTo(L, 0);                              /* 枪尖 */
      ctx.lineTo(L * 0.30, -Wd);                     /* 头部最宽肩点 */
      ctx.lineTo(-L * 0.14, -Wd * 0.90);
      ctx.lineTo(-L * 0.85, -Wd * 0.20);             /* 柄部收细 */
      ctx.lineTo(-L * 0.85, Wd * 0.20);
      ctx.lineTo(-L * 0.14, Wd * 0.90);
      ctx.lineTo(L * 0.30, Wd);
      ctx.closePath();
      ctx.fillStyle = body;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(40,4,10,0.62)';
      ctx.stroke();

      /* 中脊棱面：上半亮、下半暗，制造"切了一刀"的光感 */
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(-L * 0.85, 0);
      ctx.lineTo(-L * 0.14, -Wd * 0.90);
      ctx.lineTo(L * 0.30, -Wd);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fill();

      /* 中脊白线 */
      ctx.beginPath();
      ctx.moveTo(L * 0.92, 0);
      ctx.lineTo(-L * 0.78, 0);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255,235,238,0.8)';
      ctx.stroke();

      /* 白热枪尖：加宽的前棱晶体，占头部近半宽 */
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(L * 0.58, -Wd * 0.46);
      ctx.lineTo(L * 0.42, 0);
      ctx.lineTo(L * 0.58, Wd * 0.46);
      ctx.closePath();
      ctx.fillStyle = '#fff5f6';
      ctx.fill();

      ctx.restore();
    },

    /* 时间停止：整块灰幕压住全场（含对手、冻结的弹），然后单独把发动者
       原样重绘一遍 —— 这是"全场只有 TA 是彩色的"最省事的画法。
       灰幕插在流星之后、光束/飘字之前：伤害数字和结算文字保持明亮 */
    _tstop: function () {
      var g = LT.Game;
      if (!(g.tstopUntil > g.time)) return;
      var ctx = this.ctx;

      ctx.save();
      ctx.fillStyle = 'rgba(62, 66, 74, 0.62)';
      ctx.fillRect(0, 0, g.W, g.H);

      for (var i = 0; i < g.units.length; i++) {
        var u = g.units[i];
        if (u.team !== g.tstopSide || u.dead) continue;
        this._ball(u);
        this._hp(u);
      }
      ctx.restore();

      /* 提示 + 剩余时间条 */
      var a = g.arena;
      var remain = Math.max(0, g.tstopUntil - g.time);
      var k = remain / 3000;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '34px ' + FONT_ART;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText('时间停止', a.x + a.w / 2, a.y + 70);

      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(a.x + a.w / 2 - 150, a.y + 88, 300, 7);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(a.x + a.w / 2 - 150, a.y + 88, 300 * k, 7);
      ctx.restore();
    },

    /* 阴阳玉：纯代码画的太极球（白/红两鱼 + 鱼眼 + 球面光）。
       图案跟着 p.spin 自转，但高光和投影不转 —— 光从左上打下来是固定的 */
    _taiji: function (p) {
      var ctx = this.ctx;
      var r = p.r;
      var LIGHT = '#f8f3e6', DARK = '#d63a33';

      ctx.save();
      ctx.translate(p.x, p.y);

      /* 血色外晕，蓝底上也能一眼认出是灵梦的东西 */
      var halo = ctx.createRadialGradient(0, 0, r * 0.75, 0, 0, r * 1.95);
      halo.addColorStop(0, 'rgba(214,58,51,0.40)');
      halo.addColorStop(1, 'rgba(214,58,51,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.95, 0, Math.PI * 2);
      ctx.fill();

      /* --- 太极图案 --- */
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.rotate(p.spin * 0.06);

      ctx.fillStyle = LIGHT;
      ctx.fillRect(-r, -r, r * 2, r * 2);

      /* 红区 = 右半圆 + 下小圆左半 - 上小圆右半，刚好拼出那条 S */
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
      ctx.arc(0, r / 2, r / 2, Math.PI / 2, Math.PI * 1.5, false);
      ctx.arc(0, -r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true);
      ctx.closePath();
      ctx.fillStyle = DARK;
      ctx.fill();

      /* 鱼眼：白鱼里一颗红、红鱼里一颗白 */
      ctx.beginPath();
      ctx.arc(0, -r / 2, r / 5.2, 0, Math.PI * 2);
      ctx.fillStyle = DARK;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, r / 2, r / 5.2, 0, Math.PI * 2);
      ctx.fillStyle = LIGHT;
      ctx.fill();
      ctx.restore();

      /* --- 球面：左上提亮、右下压暗，别像张纸片 --- */
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.clip();
      var sh = ctx.createRadialGradient(-r * 0.36, -r * 0.42, r * 0.06, 0, 0, r * 1.15);
      sh.addColorStop(0, 'rgba(255,255,255,0.42)');
      sh.addColorStop(0.42, 'rgba(255,255,255,0)');
      sh.addColorStop(0.84, 'rgba(70,12,16,0.20)');
      sh.addColorStop(1, 'rgba(48,6,10,0.55)');
      ctx.fillStyle = sh;
      ctx.fillRect(-r, -r, r * 2, r * 2);

      var hl = ctx.createRadialGradient(-r * 0.34, -r * 0.44, 0, -r * 0.34, -r * 0.44, r * 0.52);
      hl.addColorStop(0, 'rgba(255,255,255,0.80)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hl;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();

      /* 描边 */
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(110,25,22,0.62)';
      ctx.stroke();

      ctx.restore();
    },

    /* 蝶弹（幽幽子「死枪」）：粉白蝴蝶 —— 两对翅膀随 p.spin 扇动，
       蝶身白热，外圈一层粉白光雾。判定半径 r 只对应蝶身，
       视觉放大到约 2.2r，看的是"蝴蝶"，不是"球"。

       翅膀形状按张开度烘成 8 张精灵，这里只选档 + 旋转 + 缩放，
       不再每帧新建 5 个渐变（5 只蝶 = 每帧 25 个渐变，是卡顿大头） */
    _butterfly: function (p) {
      var ctx = this.ctx;
      var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : (p.ang || 0);
      var r = p.r * 2.2;          /* 判定半径 14，视觉放大到 2.2 倍才看得清蝴蝶 */
      var flap = 0.55 + 0.45 * Math.abs(Math.sin(p.spin * 0.16));
      var idx = Math.round((flap - 0.55) / 0.45 * (BF_N - 1));

      /* 鳞粉尾迹：前半段一条 path 亮一点，后半段一条更淡，两次 fill 收工 */
      var tl = p.trail.length;
      if (tl > 1) {
        ctx.beginPath();
        for (var j = 0; j < tl; j += 3) {
          var q = p.trail[j];
          ctx.moveTo(q.x + r * 0.34, q.y);
          ctx.arc(q.x, q.y, r * (0.18 + 0.34 * (j / tl)), 0, Math.PI * 2);
        }
        ctx.fillStyle = hexA('#ffb3e0', 0.12);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(p.x, p.y);

      /* 1. 外晕：粉白光雾（预渲染的光点，加法混合） */
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.62;
      var gs = glowSprite('#ff9ed8', 0.9);
      ctx.drawImage(gs, -r * 2.1, -r * 2.1, r * 4.2, r * 4.2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      /* 2. 本体：按档位取精灵，缩放到目标尺寸后旋转到速度方向 */
      ctx.rotate(ang);
      var sc = r / BF_UNIT;
      var half = 48 * sc;
      ctx.drawImage(butterflySprite(idx), -half, -half, half * 2, half * 2);

      ctx.restore();
    },

    /* 爱心（古明地恋「本我解放」）：霓虹描边的心（见 heartSprite）。
       去程是亮粉，回程（p.recall）换成偏紫的冷色 ——"撒出去"和"收回来"
       在画面上必须是两批不同的东西，否则观众看不懂同一颗心为什么飞两遍。 */
    _heart: function (p) {
      var ctx = this.ctx;
      /* 视觉尺寸 = 判定半径的 1.84 倍（心形本来就比圆"瘦"，
         视觉略大于判定圈才显得饱满） */
      var s = p.r * 1.84;
      var ang = (p.vx || p.vy) ? Math.atan2(p.vy, p.vx) : 0;
      /* 呼吸：12 颗同时放会闪成一片，用 p.spin 错开相位 */
      var pulse = 1 + 0.10 * Math.sin(p.spin * 1.6);
      /* 回程换成淡薄荷绿：同属绿色系，但和去程一眼分得开。
         觉抄来的本我解放是粉色的，回程走 p.recallColor（技能 def 配的），
         不配就还是恋的薄荷绿 */
      var main = p.recall ? (p.recallColor || '#5cf0a0') : p.color;

      /* 精灵是 160 见方、以 HEART_UNIT 为半径基准画的，缩放比 = s / 基准 */
      var hw = (s / HEART_UNIT) * 80;

      ctx.save();
      ctx.translate(p.x, p.y);
      /* 心尖朝前：图里的心是"尖朝下"画的，转 ang - 90° 才会把尖端对到速度方向
         （转 +90° 是尖朝后，看着像被拖着飞） */
      ctx.rotate(ang - Math.PI / 2);
      ctx.scale(pulse, pulse);
      ctx.drawImage(heartSprite(main, !!p.recall), -hw, -hw, hw * 2, hw * 2);
      ctx.restore();
    },

    /* 幽灵（幽幽子「无寿国」）：半透明的冷白团子 ——
       圆头 + 三段波浪裙边 + 两点眼睛，身后拖一条淡雾尾。
       碰过一次会淡一档，剩最后 0.32 秒整体淡出，消散不突兀。

       身体+光晕是固定的，烘一张精灵按颜色缓存；尾巴从"每段一次
       stroke"（14 段 = 14 次 draw call）压成三段，每段一条 path */
    _ghost: function (p) {
      var ctx = this.ctx;
      var t = LT.Game.time;
      var r = p.r;
      var fade = U.clamp(p.life / 320, 0, 1);
      var left = p.hitLeft > 0 ? p.hitLeft : 1;
      var a = (0.44 + 0.26 * Math.min(2, left) / 2) * fade;
      a = U.clamp(a, 0, 1);
      var bob = Math.sin(t * 0.005 + p.spin * 0.25) * r * 0.08;
      var sway = Math.sin(t * 0.0038 + p.spin * 0.18) * 0.06;

      /* 1. 尾巴：沿轨迹分三段，每段一条 path；越靠近本体越粗越实 */
      var tl = p.trail.length;
      if (tl > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var seg = 0; seg < 3; seg++) {
          var from = Math.floor(tl * seg / 3);
          var to = Math.min(tl - 1, Math.floor(tl * (seg + 1) / 3));
          if (to <= from) continue;
          var kMid = 1 - (from + to) / 2 / tl;      /* 1 = 贴近本体 */
          ctx.beginPath();
          for (var j = from; j < to; j++) {
            ctx.moveTo(p.trail[j].x, p.trail[j].y + bob * 0.6);
            ctx.lineTo(p.trail[j + 1].x, p.trail[j + 1].y + bob * 0.6);
          }
          ctx.strokeStyle = hexA(p.color, (0.05 + 0.16 * kMid * kMid) * fade);
          ctx.lineWidth = r * (0.16 + 0.68 * kMid);
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.rotate(sway);
      ctx.globalAlpha = a;
      var gh = ghostSprite(p.color);
      var half = 62 * (r / GH_UNIT);
      ctx.drawImage(gh, -half, -half, half * 2, half * 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    },

    /* 折扇：幽幽子「死枪」前摇在背后张开的光扇。
       面积大、透明度低 —— 只要"张扇"的剪影，不抢角色立绘 */
    _fans: function () {
      var ctx = this.ctx;
      var fs = Fx.fans;
      var now = LT.Game.time;
      for (var i = 0; i < fs.length; i++) {
        var f = fs[i];
        if (f.follow) {
          if (f.follow.dead) f.follow = null;
          else {
            f.x = f.follow.body.position.x;
            f.y = f.follow.body.position.y;
          }
        }
        var k = U.clamp(f.t / f.open, 0, 1);
        var ease = 1 - Math.pow(1 - k, 3);                  /* 先快后慢地"抖开" */
        var half = f.span / 2 * ease;
        var fade = f.t < f.life * 0.58 ? 1 : U.clamp((f.life - f.t) / (f.life * 0.42), 0, 1);
        var r = f.r * (0.90 + 0.10 * ease);
        var wob = Math.sin(now * 0.006 + i * 1.7) * 0.02;
        var cx = f.x - Math.cos(f.ang) * (f.off || 0);
        var cy = f.y - Math.sin(f.ang) * (f.off || 0);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(f.ang + wob);
        ctx.globalAlpha = fade;

        /* 扇面：内层几乎透明的粉，外缘淡紫 */
        var g = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
        g.addColorStop(0, hexA(f.color, 0.05));
        g.addColorStop(0.62, hexA(f.color, 0.34));
        g.addColorStop(0.94, hexA(f.edge, 0.55));
        g.addColorStop(1, hexA(f.edge, 0));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, -half, half);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();

        /* 扇骨：两侧边缘更亮，中间细线 */
        var ribs = 11;
        for (var n = 0; n <= ribs; n++) {
          var a2 = -half + (2 * half) * n / ribs;
          var isEdge = (n === 0 || n === ribs);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a2) * r * 0.06, Math.sin(a2) * r * 0.06);
          ctx.lineTo(Math.cos(a2) * r * 0.985, Math.sin(a2) * r * 0.985);
          ctx.strokeStyle = isEdge ? 'rgba(255,255,255,0.95)' : hexA(f.edge, 0.72);
          ctx.lineWidth = isEdge ? 4 : 1.8;
          ctx.stroke();
        }

        /* 外缘弧：白边压紫影，张开的"扇锋" */
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.985, -half, half);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.948, -half, half);
        ctx.strokeStyle = hexA(f.edge, 0.85);
        ctx.lineWidth = 2.6;
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.restore();
      }
    },

    /* 魔炮：横向彩虹渐变的光柱 + 白热芯 + 沿光束流动的能量条纹 */
    _beams: function () {
      var ctx = this.ctx;
      var bs = Fx.beams;
      var t = LT.Game.time;
      for (var i = 0; i < bs.length; i++) {
        var b = bs[i];
        if (b.style === 'death') { this._deathBeam(b); continue; }
        var k = b.t / b.life;
        var a = 1 - k;
        /* 出场弹开：前 90ms 宽度从 35% 弹到 100%，先给一记"砸出来"的重拳 */
        var snap = Math.min(1, b.t / 90);
        var w = b.width * (0.8 + 0.2 * (1 - k)) * (0.35 + 0.65 * (1 - Math.pow(1 - snap, 3)));

        var dx = b.x2 - b.x1, dy = b.y2 - b.y1;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / len, ny = dx / len;          /* 法线方向，用来横切光柱 */
        var mx = (b.x1 + b.x2) / 2, my = (b.y1 + b.y2) / 2;

        var line = function () {
          ctx.beginPath();
          ctx.moveTo(b.x1, b.y1);
          ctx.lineTo(b.x2, b.y2);
          ctx.stroke();
        };

        ctx.save();
        ctx.lineCap = 'round';

        /* 横向渐变：垂直于光束切一刀，粉→黄→白→绿→青（两端透明 = 软边） */
        var g = ctx.createLinearGradient(
          mx + nx * w / 2, my + ny * w / 2,
          mx - nx * w / 2, my - ny * w / 2
        );
        g.addColorStop(0.00, 'rgba(255,79,163,0)');
        g.addColorStop(0.10, '#ff4fa3');
        g.addColorStop(0.34, '#ffd93b');
        g.addColorStop(0.50, '#fff6cf');
        g.addColorStop(0.66, '#5df2a0');
        g.addColorStop(0.90, '#4fc3ff');
        g.addColorStop(1.00, 'rgba(79,195,255,0)');

        /* 1. 外圈辉光：同一条渐变铺到 1.5 倍宽，颜色不会糊成一片白 */
        ctx.globalAlpha = 0.35 * a;
        ctx.strokeStyle = g;
        ctx.lineWidth = w * 1.5;
        line();

        /* 2. 主体 */
        ctx.globalAlpha = a;
        ctx.lineWidth = w;
        line();

        /* 3. 白热芯：细一点，别把彩虹盖掉 */
        ctx.globalAlpha = a * 0.92;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = w * 0.18;
        line();

        /* 4. 流动条纹：虚线沿光束往目标方向跑 */
        ctx.globalAlpha = a * 0.40;
        ctx.setLineDash([64, 44]);
        ctx.lineDashOffset = -(t * 1.1 + i * 24);
        ctx.lineWidth = w * 0.09;
        line();
        ctx.setLineDash([]);

        /* 5. 炮口闪 */
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.75;
        var mz = ctx.createRadialGradient(b.x1, b.y1, 0, b.x1, b.y1, w * 0.8);
        mz.addColorStop(0, 'rgba(255,255,255,0.9)');
        mz.addColorStop(0.45, 'rgba(255,225,150,0.45)');
        mz.addColorStop(1, 'rgba(255,180,80,0)');
        ctx.fillStyle = mz;
        ctx.beginPath();
        ctx.arc(b.x1, b.y1, w * 0.8, 0, Math.PI * 2);
        ctx.fill();

        /* 6. 出场白闪：刚发射的一瞬整条光柱过曝一下，加重"开炮"的分量 */
        if (b.t < 90) {
          ctx.globalAlpha = (1 - b.t / 90) * 0.55;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = w * 0.7;
          line();
        }

        /* 7. 远端命中闪：光柱末端也给一团亮斑，打击感落在终点上 */
        ctx.globalAlpha = a * 0.6;
        var hit = ctx.createRadialGradient(b.x2, b.y2, 0, b.x2, b.y2, w * 0.55);
        hit.addColorStop(0, 'rgba(255,255,255,0.85)');
        hit.addColorStop(0.5, 'rgba(255,220,140,0.35)');
        hit.addColorStop(1, 'rgba(255,190,90,0)');
        ctx.fillStyle = hit;
        ctx.beginPath();
        ctx.arc(b.x2, b.y2, w * 0.55, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    },

    /* 死之光束（幽幽子「死枪」）：细长的紫白光柱 ——
       紫色外晕 + 淡紫主体 + 白热芯，沿光束逆向流动的紫色虚线。
       和魔炮的彩虹粗柱刻意拉开：魔炮是"砸"，死枪是"穿刺"。

       三层颜色是同一套横切剖面，只是宽度不同：预渲染成一条
       「紫边→白芯→紫边」的竖条，贴的时候沿长度拉伸、按宽度缩放。
       这样一束光只剩 3~4 次 drawImage + 一条细虚线，不再每帧建渐变 */
    _deathBeam: function (b) {
      var ctx = this.ctx;
      var t = LT.Game.time;
      var k = b.t / b.life;
      var a = 1 - k;
      var snap = Math.min(1, b.t / 70);
      var w = b.width * (0.6 + 0.4 * a) * (0.3 + 0.7 * (1 - Math.pow(1 - snap, 3)));

      var dx = b.x2 - b.x1, dy = b.y2 - b.y1;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len, ny = dx / len;
      var mx = (b.x1 + b.x2) / 2, my = (b.y1 + b.y2) / 2;

      var line = function () {
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
      };

      ctx.save();
      ctx.lineCap = 'round';

      /* 横切渐变：紫（透明）→ 深紫 → 淡紫 → 白芯，两端软边。
         这个渐变跟宽度 w 绑定，坐标每帧都变，所以必须每帧建
         （渐变坐标在创建时就固定了，缩放 context 不会带着它一起变） */
      var g = ctx.createLinearGradient(
        mx + nx * w / 2, my + ny * w / 2,
        mx - nx * w / 2, my - ny * w / 2
      );
      g.addColorStop(0.00, 'rgba(150,110,255,0)');
      g.addColorStop(0.18, hexA('#8f5ce8', 0.95));
      g.addColorStop(0.40, '#cdb0ff');
      g.addColorStop(0.50, '#ffffff');
      g.addColorStop(0.60, '#cdb0ff');
      g.addColorStop(0.82, hexA('#8f5ce8', 0.95));
      g.addColorStop(1.00, 'rgba(150,110,255,0)');

      /* 1. 外晕：紫色雾边（正常混合，浅色擂台底上才看得出紫） */
      ctx.globalAlpha = 0.32 * a;
      ctx.strokeStyle = g;
      ctx.lineWidth = w * 2.6;
      line();

      /* 2. 主体 */
      ctx.globalAlpha = 0.92 * a;
      ctx.lineWidth = w;
      line();

      /* 3. 白热芯：只有这一层走加法，芯是白的、边是紫的 */
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * 0.95;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = w * 0.26;
      line();

      /* 4. 逆向流动的紫色虚线：往枪口方向跑，做出"被吸出去"的穿刺感 */
      ctx.globalAlpha = 0.5 * a;
      ctx.strokeStyle = '#efe2ff';
      ctx.setLineDash([38, 58]);
      ctx.lineDashOffset = t * 0.9 + ((b.x2 + b.y2) % 97);
      ctx.lineWidth = Math.max(1, w * 0.10);
      line();
      ctx.setLineDash([]);

      /* 5. 枪口爆点 + 远端闪：光点用预渲染精灵，省掉两个径向渐变 */
      var gs = glowSprite('#8f5ce8', 1);
      ctx.globalAlpha = a * 0.85;
      ctx.drawImage(gs, b.x1 - w * 0.9, b.y1 - w * 0.9, w * 1.8, w * 1.8);
      ctx.globalAlpha = a * 0.6;
      ctx.drawImage(gs, b.x2 - w * 0.7, b.y2 - w * 0.7, w * 1.4, w * 1.4);

      /* 6. 出场白闪 */
      if (b.t < 80) {
        ctx.globalAlpha = (1 - b.t / 80) * 0.6;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = w * 0.8;
        line();
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.restore();
    },

    /* 落点标记（凯风快晴）：她还在空中时，地面上先画出要砸的那一点。
       三层：外圈虚线（半径 = 落地冲击半径）+ 从中心涨满的填充 + 中心十字。
       填充涨满的那一刻正好是落地 —— 观众不用看数字就知道还剩多久。
       外面再框一个矩形：那是落地后火墙的范围，挨砸的人要往框外爬 */
    _airMarks: function () {
      var us = LT.Game.units;
      var ctx = this.ctx;
      var now = LT.Game.time;
      for (var i = 0; i < us.length; i++) {
        var u = us[i];
        if (!u.air) continue;
        var a = u.air;
        var k = U.clamp(a.t / Math.max(1, a.dur), 0, 1);
        var x = a.land.x, y = a.land.y;

        ctx.save();

        /* ⓪ 火墙范围：细虚线矩形（画在火柱真正要炸的那一点上） */
        if (a.fireHalfW) {
          var fx = a.fireAt.x, fy0 = a.fireAt.y;
          ctx.beginPath();
          ctx.rect(fx - a.fireHalfW, fy0 - a.fireHalfH, a.fireHalfW * 2, a.fireHalfH * 2);
          ctx.strokeStyle = '#ffb347';
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.18 + 0.30 * k;
          ctx.setLineDash([10, 10]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        /* ① 外圈：虚线，缓慢转，表示"这块地方要挨一下" */
        ctx.beginPath();
        ctx.arc(x, y, a.radius, 0, Math.PI * 2);
        ctx.strokeStyle = a.color;
        ctx.lineWidth = 5;
        ctx.globalAlpha = 0.32 + 0.45 * k;
        ctx.setLineDash([18, 12]);
        ctx.lineDashOffset = -now * 0.03;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;

        /* ② 填充：从中心涨到满圈 = 倒计时 */
        ctx.beginPath();
        ctx.arc(x, y, a.radius * k, 0, Math.PI * 2);
        ctx.fillStyle = a.color;
        ctx.globalAlpha = 0.10 + 0.16 * k;
        ctx.fill();

        /* ③ 中心十字 */
        ctx.beginPath();
        ctx.moveTo(x - 18, y); ctx.lineTo(x + 18, y);
        ctx.moveTo(x, y - 18); ctx.lineTo(x, y + 18);
        ctx.strokeStyle = '#ffd23e';
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.55 + 0.35 * k;
        ctx.stroke();
        ctx.restore();
      }
    },

    _aoes: function () {
      var ctx = this.ctx;
      var as = LT.Game.aoes;
      for (var i = 0; i < as.length; i++) {
        var a = as[i];
        if (!a.fired) {
          var k = U.clamp(a.t / (a.delay || 1), 0, 1);
          ctx.save();
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
          ctx.strokeStyle = a.color;
          ctx.lineWidth = 4;
          ctx.globalAlpha = 0.35 + 0.5 * k;
          ctx.setLineDash([16, 14]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r * k, 0, Math.PI * 2);
          ctx.globalAlpha = 0.12;
          ctx.fillStyle = a.color;
          ctx.fill();
          ctx.restore();
        }
      }
    },

    /* 火柱（凯风快晴）：落点上整片地面烧起来的一堵火墙。
       分三段演出：
         ① 预热——落点先烧出一圈红光与裂纹，告诉人"这里马上要炸"
         ② 喷发——十几根火舌从地面同时窜起来，中间高、两边低，
            高度各自带相位抖动，看起来是"整片地同时在喷"而不是一根火柱
         ③ 余焰——喷发结束后仍烧一会儿，最后按剩余寿命淡出
       每根火舌三层（外焰橙红 / 焰身金橙 / 焰芯近白），全部实心填充。
       这里**不用 lighter** 铺整片：底色是浅蓝的球场，加色叠上去整片发白、
       连火舌轮廓一起糊掉 —— 只有火星用加色，因为它们本来就该是亮点。 */
    _erupts: function () {
      var ls = LT.Game.erupts;
      if (!ls || !ls.length) return;
      var ctx = this.ctx;
      var now = LT.Game.time;
      var TAU = Math.PI * 2;

      /* 单片火舌：底边在 (x,y)，向上收成圆头 */
      function tongue(x, y, w, h, color, alpha) {
        ctx.beginPath();
        ctx.moveTo(x - w, y);
        ctx.bezierCurveTo(x - w * 1.06, y - h * 0.36, x - w * 0.58, y - h, x, y - h);
        ctx.bezierCurveTo(x + w * 0.58, y - h, x + w * 1.06, y - h * 0.36, x + w, y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.fill();
      }

      for (var i = 0; i < ls.length; i++) {
        var E = ls[i];
        var left = E.dur - E.t;
        var fade = left < 420 ? Math.max(0, left / 420) : 1;
        var hw = E.halfW, hh = E.halfH;
        var rise = E.t < E.delay ? 0 : U.clamp((E.t - E.delay) / 160, 0, 1);
        var baseY = E.y + hh * 0.28;

        ctx.save();
        /* 火墙比擂台宽（半宽 200），贴着墙放会烧出黑边框外。
           裁到擂台内 —— 看起来就是"火在场地里烧"，不会糊到背景上 */
        var AR = LT.Game.arena;
        ctx.beginPath();
        ctx.rect(AR.x, AR.y, AR.w, AR.h);
        ctx.clip();

        /* ① 焦土：一块压扁的暗色椭圆，火才"踩得住"地 */
        ctx.globalAlpha = 0.42 * fade;
        ctx.fillStyle = '#170604';
        ctx.beginPath();
        ctx.ellipse(E.x, baseY, hw * 0.98, hh * 0.40, 0, 0, TAU);
        ctx.fill();

        if (!E.fired) {
          /* 预热：红光从中心涨满 + 几道往外裂开的光缝 */
          var pk = U.clamp(E.t / Math.max(1, E.delay), 0, 1);
          ctx.globalAlpha = (0.10 + 0.26 * pk) * fade;
          ctx.fillStyle = E.color;
          ctx.beginPath();
          ctx.ellipse(E.x, baseY, hw * (0.35 + 0.65 * pk), hh * (0.30 + 0.50 * pk), 0, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = (0.35 + 0.50 * pk) * fade;
          ctx.strokeStyle = '#ffd23e';
          ctx.lineWidth = 2.5;
          for (var c = 0; c < 7; c++) {
            var ca = c / 7 * TAU + i;
            var cr = hw * (0.25 + 0.75 * pk);
            ctx.beginPath();
            ctx.moveTo(E.x + Math.cos(ca) * cr * 0.15, baseY + Math.sin(ca) * cr * 0.08);
            ctx.lineTo(E.x + Math.cos(ca) * cr, baseY + Math.sin(ca) * cr * 0.45);
            ctx.stroke();
          }
          ctx.restore();
          continue;
        }

        /* ② 地面余晖：整片被烤亮 */
        ctx.globalAlpha = 0.34 * fade;
        ctx.fillStyle = '#ff5a00';
        ctx.beginPath();
        ctx.ellipse(E.x, baseY, hw * 1.0, hh * 0.46, 0, 0, TAU);
        ctx.fill();

        /* ③ 火墙：沿横向排两排火舌（后排更高更暗、前排更矮更亮），
           中间高两边低，每一根的相位都不一样 —— 看起来是整片地同时在喷 */
        var N = Math.max(9, Math.round(hw * 2 / 22));
        var stepX = hw * 2 / N;
        for (var n = 0; n < N; n++) {
          var fk = (n + 0.5) / N;                       /* 0..1 横向位置 */
          var edge = 1 - Math.abs(fk * 2 - 1);          /* 中间 1，两边 0 */
          var jx = Math.sin(n * 1.7 + i * 2.1) * hw * 0.04;
          var px = E.x - hw + fk * hw * 2 + jx;
          var py = baseY + Math.abs(fk * 2 - 1) * hh * 0.10;   /* 两边稍微靠下 */

          /* 后排：高、宽、略暗，负责"墙"的体量。
             横向错开半格，两排才咬得密；每根再乘一个跟相位无关的杂讯，
             免得排成整齐的栅栏 */
          var bk = 0.62 + 0.38 * Math.sin(now * 0.010 + n * 1.3 + i * 0.7);
          var br = 0.68 + 0.55 * Math.abs(Math.sin(n * 1.37 + i * 2.7));
          var bh = (150 + 120 * edge) * (0.72 + 0.28 * bk) * br * rise;
          var bw = 17 + 6 * (0.5 + 0.5 * Math.sin(n * 2.6 + i));
          tongue(px + stepX * 0.5 + Math.sin(n * 2.2 + now * 0.006) * 6, py,
                 bw, bh, '#ff4d00', 0.78 * fade);

          /* 前排：矮一点、亮一点，给火焰分出前后 */
          var fk2 = 0.70 + 0.30 * Math.sin(now * 0.014 + n * 1.9 + i * 1.3);
          var fr = 0.70 + 0.50 * Math.abs(Math.sin(n * 2.13 + i * 1.1));
          var fh = (95 + 105 * edge) * fk2 * fr * rise;
          var fw = 13 + 6 * (0.5 + 0.5 * Math.sin(n * 2.2 + now * 0.011 + i));
          tongue(px, py - 2, fw, fh, '#ff9a1e', 0.88 * fade);
          tongue(px, py - 6, fw * 0.44, fh * 0.55, '#ffe98a', 0.78 * fade);
        }

        /* 地面一团被烤亮的余晖（不是一条直线：直线会把火墙切成"幕布"） */
        ctx.globalAlpha = 0.42 * fade * rise;
        ctx.fillStyle = '#ff9a1e';
        ctx.beginPath();
        ctx.ellipse(E.x, baseY + 3, hw * 0.92, hh * 0.16, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.34 * fade * rise;
        ctx.fillStyle = '#fff2c4';
        ctx.beginPath();
        ctx.ellipse(E.x, baseY + 3, hw * 0.62, hh * 0.09, 0, 0, TAU);
        ctx.fill();

        /* ④ 喷发瞬间的白热：火起来之后 220ms 内中心一团白光 */
        var burst = (E.t - E.delay) / 220;
        if (burst < 1) {
          ctx.globalAlpha = (1 - burst) * 0.72 * fade;
          ctx.fillStyle = '#fffbe6';
          ctx.beginPath();
          ctx.ellipse(E.x, baseY - hh * 0.16, hw * 0.55 * (0.6 + burst * 0.7),
                      hh * 0.42 * (0.6 + burst * 0.7), 0, 0, TAU);
          ctx.fill();
        }

        /* ⑤ 火星：沿火墙往上飘，用加色让它们真的是"亮点" */
        ctx.globalCompositeOperation = 'lighter';
        for (var s = 0; s < 16; s++) {
          var lf = (now * 0.0009 + s * 0.37 + i * 0.21) % 1;
          var sx = E.x - hw + ((s * 0.618) % 1) * hw * 2 + Math.sin(lf * 9 + s) * 10;
          var sy = baseY - lf * (150 + (s % 5) * 34);
          ctx.globalAlpha = (1 - lf) * 0.9 * fade;
          ctx.fillStyle = lf < 0.42 ? '#fff3b0' : '#ff8a1a';
          ctx.beginPath();
          ctx.arc(sx, sy, 1.6 + (1 - lf) * 2.2, 0, TAU);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';

        ctx.restore();
      }
    },

    /* 火苗（突进留火）：留在地上的一小片火。
       四层叠出来：
         ① 烧痕——压扁的暗色椭圆，给火一个暗底，否则贴在蓝地上看不见边
         ② 热晕——加色混合的暖色扁椭圆，火周围才有"烤到地上"的光
         ③ 外焰——三簇贝塞尔水滴形，顶端切线水平，收成圆头而不是一根尖刺
         ④ 内焰——同样形状缩窄压低、提亮，中心再点一小团白热
       加色混合（lighter）只用在 ②③④，每片火单独 save/restore ——
       漏出去会把整个画面染亮。最后 900ms 按剩余寿命淡出。
       不用径向渐变：每帧新建渐变是这个项目里已知的绘制瓶颈 */
    _flames: function () {
      var fs = LT.Game.flames;
      if (!fs || !fs.length) return;
      var ctx = this.ctx;
      var now = LT.Game.time;
      var TAU = Math.PI * 2;

      function tongue(x, y, w, h, color, alpha) {
        ctx.beginPath();
        ctx.moveTo(x - w, y);
        ctx.bezierCurveTo(x - w * 1.02, y - h * 0.38, x - w * 0.62, y - h, x, y - h);
        ctx.bezierCurveTo(x + w * 0.62, y - h, x + w * 1.02, y - h * 0.38, x + w, y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.fill();
      }

      for (var i = 0; i < fs.length; i++) {
        var f = fs[i];
        var left = f.life - f.t;
        var fade = left < 900 ? Math.max(0, left / 900) : 1;
        var R0 = f.r;
        var br = 1 + 0.05 * Math.sin(now * 0.007 + i * 1.9);   /* 呼吸 */

        ctx.save();

        /* ① 地面烧痕 */
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + R0 * 0.30, R0 * 0.94 * br, R0 * 0.30 * br, 0, 0, TAU);
        ctx.fillStyle = '#2a0a00';
        ctx.globalAlpha = 0.16 * fade;
        ctx.fill();

        /* ② 热晕：加色混合的一层暖光。火苗之间间距约 55px、半径 46，
           火光会互相叠加 —— 所以这一层必须很淡，否则一排火糊成一条白带 */
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + R0 * 0.10, R0 * 0.86 * br, R0 * 0.44 * br, 0, 0, TAU);
        ctx.fillStyle = '#ff3d00';
        ctx.globalAlpha = 0.12 * fade;
        ctx.fill();

        /* ③④ 火舌回到普通混合：实心的橙色才有轮廓，
           全用加色会一路加到白，火苗之间就分不出边界了 */
        ctx.globalCompositeOperation = 'source-over';
        for (var k = 0; k < 3; k++) {
          var ph = now * 0.010 + i * 1.3 + k * 2.2;
          var ox = (k - 1) * R0 * 0.56 + Math.sin(ph * 0.8) * 3;
          var hh = R0 * (0.74 + Math.sin(ph) * 0.26) * br;
          var wd = R0 * 0.56;
          var yy = f.y + R0 * 0.16;

          tongue(f.x + ox, yy, wd, hh, '#ff4a00', 0.62 * fade);
          tongue(f.x + ox, yy - 1, wd * 0.50, hh * 0.58,
                 k === 1 ? '#ffd166' : '#ffa227', 0.80 * fade);
        }

        /* ⑤ 中心白热：一小团加色的芯，火才不像一片橙色纸片 */
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + R0 * 0.04, R0 * 0.18 * br, R0 * 0.11 * br, 0, 0, TAU);
        ctx.fillStyle = '#ffe9a8';
        ctx.globalAlpha = 0.22 * fade;
        ctx.fill();

        ctx.restore();
      }
    },

    /* 环形波（境界波）：一串同心波纹 + 撞墙折回的镜像波，全部裁进擂台框里。
       半径直接读实体上的（领头半径 - 各自的落后量），不在渲染层另做缓动 ——
       判定和画面必须是同一个半径，否则"看着没碰到却掉血"。
       镜像圆心在场地外，画出来就是一段从墙上折回来往内扫的弧；
       不同墙面的弧彼此交叉，就是水波撞墙的样子。
       外面套一层"这块弧和擂台有没有交集"的粗筛：波纹涨到 1500 半径以后
       大部分弧已经在框外，白白描边很贵（这个项目之前就栽在绘制成本上） */
    /* ---------- 结界波（境界波） ----------
       一条波前 = 一圈「有厚度的水」，四层叠出来：
         ① 体积：五道同心描边，越窄越亮 —— 边缘自然变软，不用每帧建径向渐变
         ② 回声：内侧再压一圈更暗更薄的带子，波浪才有"层层叠叠"
         ③ 浪脊：沿圆走一圈的起伏折线，相位随时间推，浪在往前涌
         ④ 泡沫：同一路径改用白色虚线甩出去，短划随时间滑
       判定半径始终是 w.r（视觉不给判定让路），看着碰到和实际掉血一致 */
    _waves: function () {
      var ws = LT.Game.waves;
      if (!ws || !ws.length) return;
      var ctx = this.ctx;
      var A = LT.Game.arena;
      var TAU = Math.PI * 2;
      /* 由宽到窄、由淡到浓：五道描边叠出体积 */
      var PASS = [[2.05, 0.075], [1.42, 0.125], [0.96, 0.20], [0.56, 0.33], [0.26, 0.58]];

      ctx.save();
      ctx.beginPath();
      ctx.rect(A.x, A.y, A.w, A.h);
      ctx.clip();
      ctx.lineCap = 'butt';

      for (var i = 0; i < ws.length; i++) {
        var w = ws[i];
        var bw = Math.max(16, w.width * 2.4);   /* 视觉带宽；判定仍按 w.width */

        for (var ri = 0; ri < w.rings.length; ri++) {
          var rg = w.rings[ri];
          var r = w.r - rg.off;
          if (r <= 0 || r > w.max) continue;

          /* 弧到框的最近/最远距离：两头都够不着就不画 */
          var dxa = Math.max(A.x - rg.x, 0, rg.x - (A.x + A.w));
          var dya = Math.max(A.y - rg.y, 0, rg.y - (A.y + A.h));
          var near = Math.sqrt(dxa * dxa + dya * dya);
          var far = Math.hypot(
            Math.max(rg.x - A.x, A.x + A.w - rg.x),
            Math.max(rg.y - A.y, A.y + A.h - rg.y)
          );
          if (r + bw < near || r - bw > far) continue;

          /* 本体按"涨到 max"淡出；镜像波整体压暗一档，
             交叉的弧太多时会糊成一团 */
          var span = Math.max(1, w.max - rg.spawnR);
          var k = U.clamp((r - rg.spawnR) / span, 0, 1);
          var a = (rg.mirror ? 0.45 : 1) * (1 - k * 0.5);
          if (a <= 0.01) continue;

          /* ① 体积：雾边 + 水身 */
          for (var pi = 0; pi < PASS.length; pi++) {
            ctx.beginPath();
            ctx.arc(rg.x, rg.y, r, 0, TAU);
            ctx.lineWidth = bw * PASS[pi][0];
            ctx.strokeStyle = hexA(w.color, PASS[pi][1] * a);
            ctx.stroke();
          }
          /* 水身：窄而实的一圈浅色，波才有"厚度"而不是一团雾 */
          ctx.beginPath();
          ctx.arc(rg.x, rg.y, r, 0, TAU);
          ctx.lineWidth = bw * 0.36;
          ctx.strokeStyle = hexA('#d9ccff', 0.42 * a);
          ctx.stroke();

          /* ② 回声：内侧一圈更薄的暗带，像前一排浪的余波 */
          var re = r - bw * 1.15;
          if (re > 2) {
            ctx.beginPath();
            ctx.arc(rg.x, rg.y, re, 0, TAU);
            ctx.lineWidth = bw * 0.66;
            ctx.strokeStyle = hexA(w.color, 0.11 * a);
            ctx.stroke();
          }

          /* ③ 浪脊 + ④ 泡沫：同一条起伏闭环，泡沫再往外挪半个带宽 */
          var n = Math.min(160, Math.max(56, Math.round(r / 9)));
          var amp = bw * 0.18;
          var ph = w.t * 0.0055 + ri * 1.7;
          var beats = 5;
          ctx.beginPath();
          for (var s = 0; s <= n; s++) {
            var th = (s / n) * TAU;
            var rr = r + Math.sin(th * beats + ph) * amp;
            var qx = rg.x + Math.cos(th) * rr;
            var qy = rg.y + Math.sin(th) * rr;
            if (s === 0) ctx.moveTo(qx, qy);
            else ctx.lineTo(qx, qy);
          }
          ctx.lineWidth = 4.4;
          ctx.strokeStyle = hexA('#ffffff', 0.78 * a);
          ctx.stroke();

          /* 泡沫：再往外半个带宽，虚线的短划随时间滑，像浪尖碎掉的沫 */
          var fo = r + bw * 0.34;
          ctx.beginPath();
          for (var s2 = 0; s2 <= n; s2++) {
            var th2 = (s2 / n) * TAU;
            var rr2 = fo + Math.sin(th2 * beats + ph + 0.5) * amp * 0.8;
            var fx = rg.x + Math.cos(th2) * rr2;
            var fy = rg.y + Math.sin(th2) * rr2;
            if (s2 === 0) ctx.moveTo(fx, fy);
            else ctx.lineTo(fx, fy);
          }
          ctx.setLineDash([bw * 0.55, bw * 1.5]);
          ctx.lineDashOffset = -(w.t * 0.085 + ri * 41);
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = hexA('#ffffff', 0.5 * a);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      ctx.restore();
    },

    /* ---------- 隙间（空间裂隙） ----------
       照参考图做的形状：一枚两端收尖的暗紫梭形，边缘泛绯红，
       两端各炸开一簇红绸。眼睛省略 —— 只留形状和色调。
       都画在「原点在缝心、x 轴沿长轴」的局部坐标里，调用方负责摆位。
         hl  半长（缝心到尖端）
         hw  半宽（最肥处）
         s   展开系数 0~1：先裂开长度，再撑开厚度
         a   整体透明度 */
    _gapShape: function (ctx, hl, hw, s, a) {
      if (s <= 0.02 || a <= 0.01 || hl <= 1) return;
      var x = hl * s;
      var y = Math.max(2, hw * (0.18 + 0.82 * s));

      ctx.save();
      ctx.globalAlpha = a;

      /* 缝体：两条三次曲线拼成的梭形，两端是尖的 */
      ctx.beginPath();
      ctx.moveTo(-x, 0);
      ctx.bezierCurveTo(-x * 0.32, -y * 1.08, x * 0.32, -y * 1.08, x, 0);
      ctx.bezierCurveTo(x * 0.32, y * 1.08, -x * 0.32, y * 1.08, -x, 0);
      ctx.closePath();

      /* 靠阴影当辉光：缝的边缘本来就该糊一圈红光 */
      ctx.shadowColor = 'rgba(198,40,86,0.85)';
      ctx.shadowBlur = 26;
      ctx.fillStyle = '#0a0410';
      ctx.fill();
      ctx.shadowBlur = 0;

      /* 缝里透出来的紫：中间亮、边缘沉，看着像"里面还有一层空间" */
      var gg = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, x));
      gg.addColorStop(0, 'rgba(104,48,132,0.50)');
      gg.addColorStop(0.45, 'rgba(58,20,72,0.34)');
      gg.addColorStop(1, 'rgba(6,2,10,0)');
      ctx.fillStyle = gg;
      ctx.fill();

      /* 内层亮芯：一层更小的梭形，把"深处"再压亮一点 */
      ctx.beginPath();
      ctx.moveTo(-x * 0.84, 0);
      ctx.bezierCurveTo(-x * 0.3, -y * 0.52, x * 0.3, -y * 0.52, x * 0.84, 0);
      ctx.bezierCurveTo(x * 0.3, y * 0.52, -x * 0.3, y * 0.52, -x * 0.84, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(128,76,178,0.16)';
      ctx.fill();

      /* 顺着长轴的几道细纹，暗示缝里是"有纵深的空间" */
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(196,150,255,0.22)';
      for (var v = -1; v <= 1; v++) {
        ctx.beginPath();
        ctx.moveTo(-x * 0.66, v * y * 0.24);
        ctx.quadraticCurveTo(0, v * y * 0.4, x * 0.66, v * y * 0.24);
        ctx.stroke();
      }

      /* 边缘：先铺一层宽的红雾，再压一道清晰的绯红线 */
      ctx.beginPath();
      ctx.moveTo(-x, 0);
      ctx.bezierCurveTo(-x * 0.32, -y * 1.08, x * 0.32, -y * 1.08, x, 0);
      ctx.bezierCurveTo(x * 0.32, y * 1.08, -x * 0.32, y * 1.08, -x, 0);
      ctx.closePath();
      ctx.lineWidth = 9;
      ctx.strokeStyle = 'rgba(226,58,96,0.10)';
      ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(232,72,108,0.9)';
      ctx.stroke();

      /* 两端的红绸 */
      this._gapBow(ctx, -x * 0.9, -1, s);
      this._gapBow(ctx, x * 0.9, 1, s);

      ctx.restore();
    },

    /* 缝尖那簇红绸：几块尖三角拼成的蝴蝶结，跟着展开度一起长出来 */
    _gapBow: function (ctx, tx, dir, s) {
      var k = 0.5 + 0.5 * s;
      ctx.save();
      ctx.translate(tx, 0);
      ctx.scale(dir * k, k);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(30, -27);
      ctx.lineTo(15, -6);
      ctx.lineTo(47, -3);
      ctx.lineTo(17, 7);
      ctx.lineTo(29, 31);
      ctx.lineTo(0, 9);
      ctx.closePath();
      ctx.fillStyle = 'rgba(205,30,56,0.94)';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(255,124,144,0.62)';
      ctx.stroke();
      ctx.restore();
    },

    /* ---------- 竖直墙（摩西开海）：光波与海浪 ----------
       一套画法两种形态，只差 speed：
         speed = 0  光波：立着不动的竖光柱，按寿命淡出，中间一根白芯
         speed > 0  海浪：浪头在最前，身后拖一段水体，浪头外侧打一串泡沫短划
       判定和视觉用同一个 width（和环形波那条规矩一致：视觉不给判定让路） */
    _surges: function () {
      var ss = LT.Game.surges;
      if (!ss || !ss.length) return;
      var ctx = this.ctx;
      var A = LT.Game.arena;

      ctx.save();
      ctx.beginPath();
      ctx.rect(A.x, A.y, A.w, A.h);
      ctx.clip();
      ctx.lineCap = 'butt';

      for (var i = 0; i < ss.length; i++) {
        var s = ss[i];
        var y0 = Math.max(A.y, s.y0);
        var y1 = Math.min(A.y + A.h, s.y1);
        var hh = y1 - y0;
        if (hh <= 0) continue;
        var bw = Math.max(10, s.width);

        if (s.speed > 0) {
          /* 海浪。底色 #3193da 本身就是蓝的，纯用主题色描一遍等于没画 ——
             靠"白（泡沫）+ 主题色（水体）"两层叠出来才看得见。
             关键改动：浪头不再是"一根竖白杠"，而是沿 y 起伏的曲线，
             水墙随曲线包起来，看着才是在推水，不是在平移一块色板 */
          var dir = s.dir >= 0 ? 1 : -1;
          var t = s.t;
          var amp = bw * 0.18;

          /* 拍岸后原地碎：wallHold 毫秒里淡出，别到墙就凭空消失 */
          var fade = 1;
          if (s.landed) {
            fade = U.clamp(1 - (t - s.landT) / (s.wallHold || 300), 0, 1);
            if (fade <= 0.01) continue;
          }

          /* 浪头轮廓（从 y0 到 y1 的一条正弦曲线） */
          var pts = [];
          var stepY = 26;
          for (var yy = y0 - stepY; yy <= y1 + stepY; yy += stepY) {
            pts.push([s.x + Math.sin(yy * 0.026 + t * 0.006) * amp, yy]);
          }

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          /* ① 水体：从浪头往后再渐隐，顺着曲线包一遍 */
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (var q = 1; q < pts.length; q++) ctx.lineTo(pts[q][0], pts[q][1]);
          for (var q2 = pts.length - 1; q2 >= 0; q2--) {
            ctx.lineTo(pts[q2][0] - dir * bw * 2.2, pts[q2][1]);
          }
          ctx.closePath();
          var wg = ctx.createLinearGradient(s.x, 0, s.x - dir * bw * 2.2, 0);
          wg.addColorStop(0, hexA(s.color, 0.62 * fade));
          wg.addColorStop(0.34, hexA(s.color, 0.30 * fade));
          wg.addColorStop(1, hexA(s.color, 0));
          ctx.fillStyle = wg;
          ctx.fill();

          /* ② 浪头的四层线：白芯压最前，主题色的两道拖在水体里 */
          var layers = [
            [0, 13, 'rgba(255,255,255,' + (0.18 * fade).toFixed(3) + ')'],
            [0, 6, 'rgba(255,255,255,' + (0.95 * fade).toFixed(3) + ')'],
            [-dir * bw * 0.55, 5, hexA(s.color, 0.9 * fade)],
            [-dir * bw * 1.15, 3, hexA(s.color, 0.5 * fade)]
          ];
          for (var L = 0; L < layers.length; L++) {
            var ly = layers[L];
            ctx.beginPath();
            for (var p1 = 0; p1 < pts.length; p1++) {
              var lx = pts[p1][0] + ly[0];
              if (p1) ctx.lineTo(lx, pts[p1][1]); else ctx.moveTo(lx, pts[p1][1]);
            }
            ctx.lineWidth = ly[1];
            ctx.strokeStyle = ly[2];
            ctx.stroke();
          }

          /* ③ 泡沫：沿浪头外侧一串大小不一的点，随波起伏（水花的"碎"）。
             步长比轮廓点小一半 —— 光靠轮廓点撒，珠子太稀，看着像一串念珠 */
          for (var fy = y0; fy <= y1; fy += 15) {
            /* 两条不同频率的波叠在一起，泡沫才不会排成一条整齐的珠链 */
            var wob = 0.5 + 0.32 * Math.sin(fy * 0.37 + t * 0.004)
              + 0.18 * Math.sin(fy * 0.11 - t * 0.009);
            var fx2 = s.x + Math.sin(fy * 0.026 + t * 0.006) * amp + dir * (5 + 12 * wob);
            ctx.beginPath();
            ctx.arc(fx2, fy, 1.2 + 2.6 * Math.abs(wob), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,' + (0.55 * fade).toFixed(3) + ')';
            ctx.fill();
          }

          /* ④ 飞沫：浪头外侧的短划，一路往外甩（有了它浪才"在打"） */
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.46 * fade).toFixed(3) + ')';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (var f3 = 0; f3 < pts.length; f3 += 2) {
            var p3 = pts[f3];
            if (p3[1] < y0 || p3[1] > y1) continue;
            var fly = 0.5 + 0.5 * Math.sin(p3[1] * 0.29 + t * 0.012);
            var sx0 = p3[0] + dir * 13;
            ctx.moveTo(sx0, p3[1]);
            ctx.lineTo(sx0 + dir * (10 + 14 * fly), p3[1] - 9);
          }
          ctx.stroke();

          /* ⑤ 拍岸：一到墙先甩一圈短水花（先急后缓），不是横七竖八的长线 ——
             之前每 2 个点拉一条长横线，整面墙看着像横梯 */
          if (s.landed) {
            var sp = 1 - fade;
            var burstK = Math.sin(Math.PI * U.clamp(sp * 1.6, 0, 1));   /* 0→1→0 */
            ctx.strokeStyle = 'rgba(255,255,255,' + (0.62 * fade).toFixed(3) + ')';
            ctx.lineWidth = 3;
            ctx.beginPath();
            for (var w2 = 0; w2 < pts.length; w2 += 3) {
              var pw = pts[w2];
              var len = 6 + 18 * burstK;
              ctx.moveTo(pw[0] - dir * 3, pw[1]);
              ctx.lineTo(pw[0] - dir * len, pw[1] + 6 * burstK);
            }
            ctx.stroke();

            /* 贴墙那一下的白光：浪碎在墙上，墙面本身要亮一下再退 */
            ctx.fillStyle = 'rgba(255,255,255,' + (0.28 * fade * burstK).toFixed(3) + ')';
            ctx.fillRect(Math.min(s.x, s.x - dir * 12), y0, 12, hh);
          }
        } else {
          /* 光波：先立住、最后三成才淡出（全程线性淡会整段都看着发虚） */
          var a = U.clamp((s.life - s.t) / Math.max(1, s.life * 0.3), 0, 1);
          if (a <= 0.01) continue;
          var pulse = 1 + Math.sin(s.t * 0.02) * 0.06;

          ctx.fillStyle = 'rgba(255,255,255,' + (0.13 * a).toFixed(3) + ')';
          ctx.fillRect(s.x - bw * 1.1 * pulse, y0, bw * 2.2 * pulse, hh);
          ctx.fillStyle = hexA(s.color, 0.34 * a);
          ctx.fillRect(s.x - bw * 0.5, y0, bw, hh);
          ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(3) + ')';
          ctx.fillRect(s.x - 5, y0, 10, hh);
        }
      }
      ctx.restore();
    },

    /* ---------- 人偶（爱丽丝「人偶操纵」）----------
       造型是"道具"而不是角色：一颗圆头 + 一条三角裙，靠配色区分
       上海（粉）与蓬莱（蓝）。不画立绘 —— 4 具同屏时立绘会把场子糊满，
       而且它们是爱丽丝放出来的东西，看起来就该比人小一号。

       血量用头顶那一段弧，不画血条：4 条血条在场子上太吵，
       弧长足够看出"快被打掉了"。 */
    _dolls: function () {
      var ds = LT.Game.dolls;
      if (!ds || !ds.length) return;
      var ctx = this.ctx;
      var TAU = Math.PI * 2;

      for (var i = 0; i < ds.length; i++) {
        var d = ds[i];
        var x = d.x, y = d.y, r = d.r;

        /* 临散前淡出（最后 600ms），给观众一点"它要没了"的预告 */
        var left = d.life - d.t;
        var fade = left < 600 ? Math.max(0.15, left / 600) : 1;

        ctx.save();
        ctx.globalAlpha = fade;

        /* 与主人的虚线：呼应「注力 Trip Wire」，纯视觉不参与判定 */
        if (d.owner && !d.owner.dead) {
          var op = d.owner.body.position;
          ctx.save();
          ctx.globalAlpha = 0.16 * fade;
          ctx.strokeStyle = d.color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 11]);
          ctx.beginPath();
          ctx.moveTo(op.x, op.y);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.restore();
        }

        /* 脚下影子 */
        ctx.save();
        ctx.globalAlpha = 0.2 * fade;
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.78, r * 0.66, r * 0.24, 0, 0, TAU);
        ctx.fill();
        ctx.restore();

        /* 脚下魔法阵：两层扁椭圆 + 四道刻度。
           原来这里画的是 r 半径的整圆，结果和血量弧套成"靶心"，
           远看像地图上的标记而不是人偶 —— 改成贴地的阵 */
        ctx.save();
        ctx.globalAlpha = 0.5 * fade;
        ctx.strokeStyle = hexA(d.color, 0.85);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.78, r * 0.8, r * 0.28, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.26 * fade;
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.78, r * 1.02, r * 0.36, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.45 * fade;
        ctx.beginPath();
        for (var q4 = 0; q4 < 4; q4++) {
          var qa = Math.PI * 0.25 + q4 * Math.PI * 0.5;
          var qx = Math.cos(qa), qy = Math.sin(qa);
          ctx.moveTo(x + qx * r * 0.66, y + r * 0.78 + qy * r * 0.22);
          ctx.lineTo(x + qx * r * 0.92, y + r * 0.78 + qy * r * 0.3);
        }
        ctx.stroke();
        ctx.restore();

        /* 底色光斑：一小团同色雾，给小人偶一个"看得见的颜色"。
           不描边 —— 描边会变成靶心，虚的才像光 */
        ctx.save();
        ctx.globalAlpha = 0.3 * fade;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.05, r * 1.05, r * 1.0, 0, 0, TAU);
        ctx.fill();
        ctx.restore();

        /* 自走爆弹（歌利亚）：脚下一圈"引信"虚线环。
           脉动频率随剩余寿命加快 —— 一眼能看出它不是炮台偶，
           而是个正在倒计时、迟早要响的东西 */
        if (d.bomb) {
          var fuse = 1 - U.clamp(d.t / Math.max(1, d.life), 0, 1);   /* 1 → 0 */
          var pulse = 0.5 + 0.5 * Math.sin(d.t / (55 + 230 * fuse));
          ctx.save();
          ctx.globalAlpha = (0.3 + 0.45 * pulse) * fade;
          ctx.strokeStyle = d.color;
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 9]);
          ctx.beginPath();
          ctx.ellipse(x, y + r * 0.78, r * (1.0 + 0.12 * pulse), r * (0.36 + 0.04 * pulse), 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }

        var im = dollImgOf(d.img);
        if (im) {
          /* 有立绘就画立绘：脚底钉在脚下魔法阵上，朝向跟着最近的敌人翻面。
             高度 = r × imgH，宽度按原图比例算 —— 立绘比判定半径高是故意的，
             和角色立绘溢出圆球是同一套观感 */
          var hh = r * (d.imgH || 2.4);
          var ww = hh * (im.naturalWidth / im.naturalHeight);
          var dFoe = LT.Game.enemyOf(d.team, d.x, d.y);
          var faceL = !!(dFoe && dFoe.body.position.x < x);

          ctx.save();
          ctx.translate(x, y + r * 0.78);
          if (faceL) ctx.scale(-1, 1);
          /* 爆弹立绘要大得多，而 doll.png 只有 33×46 —— 双线性放大到 200px 以上
             会糊成一团色块；关掉平滑走最近邻，至少还能认出是个"大玩具"。
             只对 bomb 生效，普通人偶维持原来的平滑放大 */
          if (d.bomb) ctx.imageSmoothingEnabled = false;
          ctx.drawImage(im, -ww / 2, -hh, ww, hh);
          /* 受击白闪：把同一张图再叠一遍并用 lighter 提亮 */
          if (d.flash > 0) {
            ctx.globalAlpha = Math.min(1, d.flash / 120) * 0.55;
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(im, -ww / 2, -hh, ww, hh);
          }
          ctx.restore();
        } else {
        /* 立绘没配或还没加载完：画一个程序生成的小偶顶上，
           免得人偶在加载的那几十毫秒里是隐形的 */

        /* 人偶本体：裙（梯形）+ 头（圆）+ 两条垂手。
           全部加深色描边 —— 只填色的话，在蓝底和浅色场地特效里会糊掉 */
        var INK = 'rgba(40,28,54,0.55)';
        ctx.save();
        ctx.lineJoin = 'round';

        /* 垂手（先画，压在裙子后面） */
        ctx.strokeStyle = hexA(d.color, 0.9);
        ctx.lineWidth = r * 0.13;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - r * 0.34, y - r * 0.05);
        ctx.lineTo(x - r * 0.44, y + r * 0.26);
        ctx.moveTo(x + r * 0.34, y - r * 0.05);
        ctx.lineTo(x + r * 0.44, y + r * 0.26);
        ctx.stroke();

        /* 裙 */
        ctx.beginPath();
        ctx.moveTo(x, y - r * 0.2);
        ctx.lineTo(x + r * 0.58, y + r * 0.56);
        ctx.lineTo(x - r * 0.58, y + r * 0.56);
        ctx.closePath();
        ctx.fillStyle = hexA(d.color, 0.96);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        /* 围裙：裙面中间一块浅色窄条，一眼能看出"这是人偶不是光斑"。
           别给太宽太白 —— 整片白会把裙子的颜色盖掉，远看就只剩个白点 */
        ctx.beginPath();
        ctx.moveTo(x, y + r * 0.06);
        ctx.lineTo(x + r * 0.17, y + r * 0.5);
        ctx.lineTo(x - r * 0.17, y + r * 0.5);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.fill();

        /* 头 */
        var hy = y - r * 0.46;
        ctx.beginPath();
        ctx.arc(x, hy, r * 0.34, 0, TAU);
        ctx.fillStyle = '#fff4f8';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        /* 头发：头顶半圆盖一层，两个颜色才分得开 */
        ctx.beginPath();
        ctx.arc(x, hy, r * 0.34, Math.PI * 1.06, Math.PI * 1.94);
        ctx.fillStyle = hexA(d.color, 1);
        ctx.fill();

        /* 上海胸口一颗圆扣、蓬莱一颗菱：远看也能分辨谁在打激光 */
        ctx.fillStyle = d.kind === 'hourai' ? '#dff0ff' : '#ffffff';
        if (d.kind === 'hourai') {
          ctx.beginPath();
          ctx.moveTo(x, y + r * 0.1);
          ctx.lineTo(x + r * 0.15, y + r * 0.26);
          ctx.lineTo(x, y + r * 0.42);
          ctx.lineTo(x - r * 0.15, y + r * 0.26);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(x, y + r * 0.26, r * 0.1, 0, TAU);
          ctx.fill();
        }

        /* 受击白闪 */
        if (d.flash > 0) {
          ctx.globalAlpha = Math.min(1, d.flash / 120) * 0.75;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(x, y + r * 0.1, r * 0.62, r * 0.78, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
        }

        /* 血量条：人偶不会被锁定，但会吃范围 / 弹幕 / 普攻的伤害，
           血量得看得见（玩家要知道这具偶还能撑多久）。
           配色和角色血条同一套（绿 / 黄 / 红），只是小一号、不写数字 ——
           场上最多四具，四个大数字会把画面糊掉 */
        var headTop = im ? (y + r * 0.78 - r * (d.imgH || 4.8)) : (y - r * 1.15);
        var bw = r * 1.7, bh = 7;
        var bx = x - bw / 2, by = headTop - 13;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.fillStyle = 'rgba(8,8,8,0.72)';
        ctx.fillRect(bx, by, bw, bh);
        var hpK = U.clamp(d.hp / d.hpMax, 0, 1);
        ctx.fillStyle = hpK > 0.5 ? '#5ee08a' : hpK > 0.25 ? '#ffd23f' : '#ff4d4d';
        ctx.fillRect(bx + 1.5, by + 1.5, Math.max(0, (bw - 3) * hpK), bh - 3);
        ctx.restore();

        /* 循环开头那一层 save（globalAlpha = 淡出）在这里收口；
           血量弧删掉之后，这里不能跟着少一个 restore，否则
           canvas 的状态栈会一层层漏下去，整帧都被 fade 拖累 */
        ctx.restore();
      }
    },

    /* ---------- 御神签：抛向空中 → 悬一拍 → 炸成烟花 ----------
       一张签分三段画：
         ① 飞行：从手里划一道抛物线上去，纸片翻转
         ② 悬停：钉在爆开点，面朝下、轻微浮沉（这半秒是"看牌"的沉默）
         ③ 爆开：外扩的双环 + 十二道芒 + 中心的「大吉 / 凶」，1 秒散尽
       爆开后结算已经在 update 里跑完了，这里只负责好看 */
    _slips: function () {
      var ls = LT.Game.slips;
      if (!ls || !ls.length) return;
      var ctx = this.ctx;
      var TAU = Math.PI * 2;

      for (var i = 0; i < ls.length; i++) {
        var s = ls[i];
        var lt = s.t - s.delay;
        if (lt < 0) continue;                     /* 还没轮到它出手 */

        var burstAt = s.fly + s.hold;

        /* ---- ③ 已经炸开：烟花 ---- */
        if (s.burst) {
          var bt = Math.max(0, lt - burstAt);
          /* quick = 被后一朵顶掉了，余晖缩到 240ms 收干净 */
          var k = U.clamp(bt / (s.quick || 900), 0, 1);
          var ease = 1 - Math.pow(1 - k, 2.2);    /* 先冲出去，再慢慢摊平 */
          var fade = 1 - k;

          /* 外环：两圈，颜色一档一色 */
          ctx.save();
          ctx.globalAlpha = 0.85 * fade;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 30 + 190 * ease, 0, TAU);
          ctx.lineWidth = 5 * (1 - k) + 1;
          ctx.strokeStyle = s.color;
          ctx.stroke();

          ctx.globalAlpha = 0.6 * fade;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 18 + 130 * ease, 0, TAU);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();

          /* 芒：十二道短线，长度到顶后整根淡掉 */
          ctx.globalAlpha = 0.9 * fade;
          ctx.lineCap = 'round';
          ctx.lineWidth = 3;
          ctx.strokeStyle = s.color;
          ctx.beginPath();
          for (var rj = 0; rj < 12; rj++) {
            var ra = TAU * rj / 12 + s.spin * 0.35;
            var r0 = 26 + 120 * ease;
            var r1 = r0 + 26 * (1 - k);
            ctx.moveTo(s.x + Math.cos(ra) * r0, s.y + Math.sin(ra) * r0);
            ctx.lineTo(s.x + Math.cos(ra) * r1, s.y + Math.sin(ra) * r1);
          }
          ctx.stroke();
          ctx.restore();

          /* 中间那个词：先弹一下再缩回，过半程开始淡 */
          var pop = k < 0.1 ? 1.26 - k * 2.6 : 1;
          var ta = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
          ctx.save();
          ctx.globalAlpha = Math.max(0, ta);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.translate(s.x, s.y);
          ctx.scale(pop, pop);
          ctx.font = 'bold 70px ' + FONT;
          ctx.lineWidth = 14;
          ctx.strokeStyle = 'rgba(0,0,0,0.9)';
          ctx.strokeText(s.label, 0, 0);
          ctx.fillStyle = s.color;
          ctx.fillText(s.label, 0, 0);
          ctx.restore();
          continue;
        }

        /* ---- ① 飞行 / ② 悬停 ---- */
        var fx = s.x, fy = s.y;
        if (lt < s.fly) {
          var kf = U.clamp(lt / Math.max(1, s.fly), 0, 1);
          fx = s.from.x + (s.x - s.from.x) * kf;
          fy = s.from.y + (s.y - s.from.y) * kf - Math.sin(kf * Math.PI) * 34;
        } else {
          fy += Math.sin(lt * 0.011) * 6;         /* 悬停时轻轻浮 */
        }

        var appear = U.clamp(lt / 90, 0, 1);
        var w = 34;
        var h = 50;

        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(Math.sin(s.spin + s.t * 0.006) * 0.5);
        ctx.globalAlpha = appear;

        ctx.fillStyle = '#f4efe0';
        ctx.beginPath();
        ctx.rect(-w / 2, -h / 2, w, h);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(120,100,60,0.7)';
        ctx.stroke();

        /* 面朝下：一道红绳 */
        ctx.strokeStyle = 'rgba(190,60,50,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 5, 0);
        ctx.lineTo(w / 2 - 5, 0);
        ctx.stroke();
        ctx.restore();
      }
    },

    /* ---------- 场上独立的隙间（瞬移用） ---------- */
    _gaps: function () {
      var gs = LT.Game.gaps;
      if (!gs || !gs.length) return;
      var ctx = this.ctx;
      var A = LT.Game.arena;

      /* 裁进擂台框：贴边放技能时缝的尖端会伸到边框上，露在框外像画脏了。
         内缩 6px 正好让开 11px 的边框线（边框压在缝上面就成了一张贴纸） */
      ctx.save();
      ctx.beginPath();
      ctx.rect(A.x + 6, A.y + 6, A.w - 12, A.h - 12);
      ctx.clip();

      for (var i = 0; i < gs.length; i++) {
        var gp = gs[i];
        /* 张开：easeOutCubic + 一点过冲，像被硬撕开 */
        var u1 = U.clamp(gp.t / Math.max(1, gp.open), 0, 1);
        var s = 1 - Math.pow(1 - u1, 3);
        s *= 1 + 0.14 * Math.sin(u1 * Math.PI);
        /* 收口：最后 close 毫秒往回缩 */
        var left = gp.life - gp.t;
        if (gp.close > 0 && left < gp.close) {
          var ck = U.clamp(left / gp.close, 0, 1);
          s *= ck * ck;
        }
        /* 张开后轻微呼吸，别像一张贴纸 */
        s *= 0.97 + 0.03 * Math.sin(gp.t * 0.009);

        ctx.save();
        ctx.translate(gp.x, gp.y);
        ctx.rotate(gp.ang);
        this._gapShape(ctx, gp.hl, gp.hw, s, 0.35 + 0.65 * Math.min(1, s * 1.4));
        ctx.restore();
      }

      ctx.restore();
    },

    /* ---------- 列车（废弃列车） ---------- */
    _trains: function () {
      var ts = LT.Game.trains;
      if (!ts || !ts.length) return;
      var ctx = this.ctx;

      for (var i = 0; i < ts.length; i++) {
        var tr = ts[i];
        var alpha = 1;
        if (tr.out) {
          /* 飞出边界以后在蓝底上再滑一段就淡掉，别在画面上凭空消失 */
          alpha = U.clamp((tr.len + 380 - tr.outDist) / 300, 0, 1);
        }
        if (alpha <= 0.01) continue;

        /* ② 车身。以隙间为原点换算车头位置。
             关键：整列车按"隙间开口"裁一刀，只画开口前方那截 ——
             还没开出来的车厢本来就该藏在缝里，不能提前躺在场地上。
             裁切放在平移 travelled 之前，裁的是"离隙间多远"这个绝对位置；
             车往前走、身后的车厢才会一段段露出来，正好是"逐渐钻出缝隙"。
             车全长开出来后整列都落在 x > 0，这刀裁切自然失效，不会砍到车尾 */
        var travelled = (tr.x - tr.gapX) * tr.dir.x + (tr.y - tr.gapY) * tr.dir.y;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(tr.gapX, tr.gapY);
        ctx.rotate(tr.ang);
        ctx.beginPath();
        ctx.rect(0, -6000, 6000, 12000);
        ctx.clip();
        ctx.translate(Math.max(0, travelled), 0);

        var hw = tr.hw;
        var cars = 5;
        var gapC = 4;
        var carLen = (tr.len - gapC * (cars - 1)) / cars;
        var noseLen = 48;                       /* 前车给车头留的长度 */

        /* 底架：先铺一条深色长条垫在车厢底下，车厢之间的缝隙就露出这个色，
           而不是漏出蓝场地（漏蓝看着像车被切成几段） */
        this._rr(ctx, -tr.len + 6, -hw + 3, tr.len - 12, hw * 2 - 6, 8);
        ctx.fillStyle = '#2f2a3c';
        ctx.fill();

        for (var ci = 0; ci < cars; ci++) {
          var xEnd = -ci * (carLen + gapC);
          var x0 = xEnd - carLen;
          var front = ci === 0;
          var bodyEnd = front ? xEnd - noseLen : xEnd;   /* 车身到这儿为止，前面让给子弹头 */

          /* 影子：往右下偏一点，白车身没有影子会像贴纸 */
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.fillRect(x0 + 6, -hw + 9, bodyEnd - x0, hw * 2);

          /* 车体：白漆 + 淡紫描边 */
          this._rr(ctx, x0, -hw, bodyEnd - x0, hw * 2, 12);
          ctx.fillStyle = '#e4e8f1';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(112,96,152,0.95)';
          ctx.stroke();

          /* 两侧一排深色车窗：连续色带在这个尺寸下会糊掉，独立小窗才认得出是车 */
          var wx0 = x0 + 8, wx1 = bodyEnd - 8;
          ctx.fillStyle = '#232b3a';
          for (var wx = wx0; wx + 10 < wx1; wx += 16) {
            ctx.fillRect(wx, -hw + 7, 10, 8);
            ctx.fillRect(wx, hw - 15, 10, 8);
          }

          /* 紫红腰线（参考图那条），比窗低一档，白底上很显眼 */
          ctx.fillStyle = '#bd357c';
          ctx.fillRect(wx0, -hw + 22, wx1 - wx0, 6);
          ctx.fillRect(wx0, hw - 28, wx1 - wx0, 6);

          /* 车顶：中间一条浅灰设备带，白车才有体积感 */
          ctx.fillStyle = 'rgba(140,142,170,0.26)';
          ctx.fillRect(wx0 + 12, -9, wx1 - wx0 - 24, 18);

          /* 前车：深色子弹头 + 驾驶室玻璃 + 两盏前灯 */
          if (front) {
            var nb = bodyEnd + 6;
            ctx.beginPath();
            ctx.moveTo(nb, -hw);
            ctx.lineTo(nb, hw);
            ctx.quadraticCurveTo(-2, hw * 0.9, 0, 0);
            ctx.quadraticCurveTo(-2, -hw * 0.9, nb, -hw);
            ctx.closePath();
            var ng = ctx.createLinearGradient(nb, 0, 0, 0);
            ng.addColorStop(0, '#1e1628');
            ng.addColorStop(0.55, '#2a1f38');
            ng.addColorStop(1, '#54426f');
            ctx.fillStyle = ng;
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = hexA(tr.color, 0.6);
            ctx.stroke();

            ctx.beginPath();
            ctx.ellipse(-20, 0, 20, hw * 0.46, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(130,185,240,0.36)';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(255,255,255,0.4)';
            ctx.stroke();

            ctx.fillStyle = '#fff6d8';
            ctx.beginPath();
            ctx.arc(-7, -hw * 0.4, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(-7, hw * 0.4, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        /* 车头灯：一小段锥光，车头是深色的，光看得很清楚 */
        var lg = ctx.createLinearGradient(0, 0, 190, 0);
        lg.addColorStop(0, hexA('#fff3cf', 0.34));
        lg.addColorStop(1, hexA('#fff3cf', 0));
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(190, -86);
        ctx.lineTo(190, 86);
        ctx.lineTo(0, 16);
        ctx.closePath();
        ctx.fillStyle = lg;
        ctx.fill();

        ctx.restore();

        /* ③ 缝口压回最上层：车身是从缝里钻出来的，缝的近侧边缘本来就该
             挡在车身上 —— 这样才像"穿过一道口子"，而不是车平铺在地面上。
             长轴横切行车方向，所以旋转要多转 90° */
        var gk = U.clamp(tr.t / (tr.gapMs || 700), 0, 1);
        if (gk < 1) {
          var go = Math.min(1, tr.t / 170);
          go = 1 - Math.pow(1 - go, 3);
          var gs = go * (1 - gk * gk);
          ctx.save();
          ctx.translate(tr.gapX, tr.gapY);
          ctx.rotate(tr.ang + Math.PI / 2);
          this._gapShape(ctx, 150, 24, gs, alpha * Math.min(1, 1 - gk * 0.6));
          ctx.restore();
        }
      }
    },

    /* 圆角矩形路径（Canvas 的 roundRect 兼容性不够，自己画） */
    _rr: function (ctx, x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    },

    /* 流星雨：从天而降的火球。纯视觉，只读 aoes 的时间，不改判定 */
    _meteors: function () {
      var ctx = this.ctx;
      var g = LT.Game, A = g.arena;
      var as = g.aoes;
      for (var i = 0; i < as.length; i++) {
        var a = as[i];
        if (!a.fall || a.fired) continue;

        /* 时间轴：流星在 landT（爆炸前）落地；落地后画地面余温光斑，
           等 delay 结算爆炸。伤害永远发生在流星落地之后 */
        var landT = a.landT || a.delay || 1;
        if (a.t >= landT) {
          var glow = 0.22 + 0.14 * Math.sin(g.time * 0.03);
          ctx.save();
          ctx.globalAlpha = glow;
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r * 0.55, 0, Math.PI * 2);
          ctx.fillStyle = a.color;
          ctx.fill();
          ctx.restore();
          continue;
        }

        var k = U.clamp(a.t / landT, 0, 1);
        var e = k * k * (3 - 2 * k);          /* smoothstep：起步缓、落地前也缓，
                                                 最后一帧精确压在地面上 */
        var sy = A.y - 320;                   /* 从擂台上方斜着进场 */
        /* 斜向起点夹在擂台宽度内，否则打边角时火球会从画布外面飞进来 */
        var sx = U.clamp(a.x - (a.y - sy) * 0.4, A.x + 30, A.x + A.w - 30);
        var x = sx + (a.x - sx) * e;
        var y = sy + (a.y - sy) * e;

        var dx = a.x - sx, dy = a.y - sy;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        dx /= len; dy /= len;

        /* 星芒头：每颗流星一种颜色（由 skills.js 的调色板分配），
           头是五角星，尾焰跟着星色走 */
        var head = 24 + 15 * e;
        var rot = g.time * 0.0015 + i * 0.9;
        ctx.save();

        /* 锥形尾焰：一个随下落变长的三角，前端最亮、尾端透明。
           用实色（source-over）而不是加法混合——底色是亮蓝，
           加法会把彩色冲成灰白，只有实色才留得住颜色 */
        var tl = 78 + 78 * e;
        var tailX = x - dx * tl, tailY = y - dy * tl;
        var tg = ctx.createLinearGradient(tailX, tailY, x, y);
        tg.addColorStop(0, hexA(a.color, 0));
        tg.addColorStop(0.42, hexA(a.color, 0.55));
        tg.addColorStop(1, hexA(a.color, 0.95));
        ctx.beginPath();
        ctx.moveTo(x - dy * head * 0.72, y + dx * head * 0.72);
        ctx.lineTo(x + dy * head * 0.72, y - dx * head * 0.72);
        ctx.lineTo(tailX, tailY);
        ctx.closePath();
        ctx.fillStyle = tg;
        ctx.fill();

        /* 火星：尾部飘散的几粒，位置用正弦打散，看着不规则但每帧连贯 */
        for (var n = 1; n <= 6; n++) {
          var f = n / 7;
          var side = Math.sin(i * 2.1 + n * 1.9) * (5 + 11 * f);
          var bx = x - dx * (tl * f + 4) - dy * side;
          var by = y - dy * (tl * f + 4) + dx * side;
          ctx.globalAlpha = 0.6 * (1 - f);
          ctx.beginPath();
          ctx.arc(bx, by, Math.max(1.2, head * 0.20 * (1 - f)), 0, Math.PI * 2);
          ctx.fillStyle = n < 3 ? '#ffffff' : a.color;
          ctx.fill();
        }

        /* 外圈光晕，只在这一层用加法混合 */
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5;
        var glow = ctx.createRadialGradient(x, y, head * 0.2, x, y, head * 2.0);
        glow.addColorStop(0, hexA(a.color, 0.65));
        glow.addColorStop(1, hexA(a.color, 0));
        ctx.beginPath();
        ctx.arc(x, y, head * 2.0, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';

        /* 五角星本体：只有最中心一点白，其余都是本色，颜色才认得出来 */
        ctx.globalAlpha = 1;
        starPath(ctx, x, y, head, 0.46, 5, rot);
        var sg = ctx.createRadialGradient(x, y, head * 0.04, x, y, head);
        sg.addColorStop(0, '#ffffff');
        sg.addColorStop(0.22, hexA(a.color, 1));
        sg.addColorStop(1, hexA(a.color, 0.92));
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.60)';
        ctx.stroke();

        /* 芯：小一号的白星，做出层次，别糊成一坨 */
        starPath(ctx, x, y, head * 0.34, 0.5, 5, rot);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fill();
        ctx.restore();
      }
    },

    /* 红雾：漂雾团 + 整场红调，淡入 0.3s / 淡出 0.6s，
       顶部仿时停画剩余时间条。只读 mists 的时间，不改判定 */
    _mist: function () {
      var g = LT.Game;
      var ms = g.mists;
      if (!ms || !ms.length) return;
      var ctx = this.ctx;
      var A = g.arena;

      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        var k;
        if (m.t < 300) k = m.t / 300;
        else if (m.t > m.ms - 600) k = Math.max(0, (m.ms - m.t) / 600);
        else k = 1;
        if (k <= 0) continue;

        /* 漂雾团：径向渐变软斑 */
        for (var f = 0; f < m.fogs.length; f++) {
          var fo = m.fogs[f];
          var gr = ctx.createRadialGradient(fo.x, fo.y, 0, fo.x, fo.y, fo.r);
          gr.addColorStop(0, hexA(m.color, 0.16 * k));
          gr.addColorStop(1, hexA(m.color, 0));
          ctx.fillStyle = gr;
          ctx.fillRect(fo.x - fo.r, fo.y - fo.r, fo.r * 2, fo.r * 2);
        }

        /* 整场红调 */
        ctx.fillStyle = hexA(m.color, 0.12 * k);
        ctx.fillRect(A.x, A.y, A.w, A.h);
      }

      /* 标签 + 剩余时间条（第一团雾为准） */
      var m0 = ms[0];
      var kk = Math.max(0, (m0.ms - m0.t) / m0.ms);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '30px ' + FONT_ART;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText('红雾', A.x + A.w / 2, A.y + 120);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(A.x + A.w / 2 - 130, A.y + 138, 260, 7);
      ctx.fillStyle = hexA(m0.color, 0.95);
      ctx.fillRect(A.x + A.w / 2 - 130, A.y + 138, 260 * kk, 7);
      ctx.restore();
    },

    _rings: function () {
      var ctx = this.ctx;
      var rs = Fx.rings;
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        var k = r.t / r.life;
        /* inward = 聚气环：从外圈收拢到中心，配合蓄力技能的"吸气"感 */
        var e = 1 - Math.pow(1 - k, 3);
        var rad = r.inward
          ? r.max - (r.max - r.grow) * e
          : r.grow + (r.max - r.grow) * e;
        ctx.globalAlpha = 1 - k;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.lineWidth = r.width * (1 - k) + 1;
        ctx.strokeStyle = r.color;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },

    /* 粒子：按「颜色 × 5 档透明度」分桶，每桶一条 path 一次填充。
       5 只蝶弹齐中会一口气掉出 100+ 个粒子，逐个 arc+fill 就是
       受击那一下掉帧的主因；合桶后通常只剩 2~6 次绘制。
       透明度分档肉眼看不出（每档差 0.2，且粒子本身就在淡出） */
    _parts: function () {
      var ctx = this.ctx;
      var ps = Fx.parts;
      var n = ps.length;
      if (!n) return;

      var seen = this._pseen || (this._pseen = []);
      seen.length = 0;

      /* 第一趟：收集出现过的桶 —— [pk, color, bin, alpha] × m */
      var i, q, bin;
      for (i = 0; i < n; i++) {
        q = ps[i];
        bin = ((1 - q.t / q.life) * 4.999) | 0;
        var pk = q.color + '#' + bin;
        var hit = 0;
        for (var s = 0; s < seen.length; s += 4) {
          if (seen[s] === pk) { hit = 1; break; }
        }
        if (!hit) seen.push(pk, q.color, bin, (bin + 1) / 5);
      }

      /* 第二趟：逐桶把同桶的粒子塞进同一条 path */
      for (var b = 0; b < seen.length; b += 4) {
        var color = seen[b + 1], want = seen[b + 2];
        ctx.fillStyle = color;
        ctx.globalAlpha = seen[b + 3];
        ctx.beginPath();
        for (i = 0; i < n; i++) {
          q = ps[i];
          if (q.color !== color) continue;
          if ((((1 - q.t / q.life) * 4.999) | 0) !== want) continue;
          var k = q.t / q.life;
          ctx.moveTo(q.x + q.r, q.y);
          ctx.arc(q.x, q.y, q.r * (1 - k * 0.5), 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },

    /* 残影：冲刺途中留下的单位淡影（画在角色层下面）。
       有立绘就画半透明立绘剪影，没有就画色球 */
    _ghosts: function () {
      var ctx = this.ctx;
      var gs = Fx.ghosts;
      for (var i = 0; i < gs.length; i++) {
        var q = gs[i];
        var k = U.clamp(q.t / q.life, 0, 1);
        var a = 0.42 * (1 - k);
        if (q.img && q.img.complete && q.img.naturalWidth) {
          var iw = q.img.naturalWidth;
          var ih = q.img.naturalHeight;
          var sc = (q.r * (q.imgScale || 2.5)) / ih;
          var vw = iw * sc, vh = ih * sc;
          var flip = q.face * (q.imgFacing === 'right' ? 1 : -1);
          ctx.save();
          ctx.translate(q.x, q.y);
          ctx.scale(flip, 1);
          ctx.globalAlpha = a;
          ctx.drawImage(q.img, -vw / 2, -vh / 2, vw, vh);
          ctx.restore();
          ctx.globalAlpha = 1;
        } else {
          ctx.save();
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(q.x, q.y, q.r * (1 - k * 0.25), 0, Math.PI * 2);
          ctx.fillStyle = q.color;
          ctx.fill();
          ctx.restore();
        }
      }
    },

    /* 刀光（十字斩）：两端尖、中段宽的梭形刀痕 + 白色刀芯。
       出手瞬间快速甩开（scale-in），随后整体淡出 */
    _slashes: function () {
      var ctx = this.ctx;
      var ss = LT.Game.slashes || [];
      for (var i = 0; i < ss.length; i++) {
        var s = ss[i];
        if (!s.fired) continue;
        var k = U.clamp((s.t - s.delay) / s.life, 0, 1);
        var a = 1 - k;
        var sc = 0.55 + 0.45 * Math.min(1, k * 5);   /* 前 20% 快速甩出 */
        var L = s.halfLen * sc;
        var w = s.width * sc;

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.ang);
        ctx.globalAlpha = a;

        /* 刀光主体：本色渐变梭形，边缘透明出软边 */
        ctx.beginPath();
        ctx.moveTo(L, 0);
        ctx.quadraticCurveTo(L * 0.45, -w * 0.12, 0, -w * 0.5);
        ctx.quadraticCurveTo(-L * 0.45, -w * 0.12, -L, 0);
        ctx.quadraticCurveTo(-L * 0.45, w * 0.12, 0, w * 0.5);
        ctx.quadraticCurveTo(L * 0.45, w * 0.12, L, 0);
        ctx.closePath();
        var g1 = ctx.createLinearGradient(0, -w * 0.5, 0, w * 0.5);
        g1.addColorStop(0, hexA(s.color, 0));
        g1.addColorStop(0.5, s.color);
        g1.addColorStop(1, hexA(s.color, 0));
        ctx.fillStyle = g1;
        ctx.fill();

        /* 白色刀芯：细一号的白色梭形，做出"切了一刀"的光感 */
        ctx.globalAlpha = a * 0.95;
        ctx.beginPath();
        ctx.moveTo(L * 0.96, 0);
        ctx.quadraticCurveTo(0, -w * 0.10, -L * 0.96, 0);
        ctx.quadraticCurveTo(0, w * 0.10, L * 0.96, 0);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.restore();
      }
    },

    /* 扇形扫击（莱瓦汀）：巨大炎剑的扇面刀火。
       剑锋在 sweep 时长内从 a0 扫到 a1，之后整片淡出。
       视觉三层：浓红扇面火海 → 外缘火舌 → 剑锋处一把白热剑芯、
       周身缠火舌的巨型炎剑。纯视觉；伤害由技能一次性结算 */
    _arcs: function () {
      var ctx = this.ctx;
      var now = LT.Game.time;
      for (var i = 0; i < Fx.arcs.length; i++) {
        var a = Fx.arcs[i];
        var k = U.clamp(a.t / a.life, 0, 1);
        var fade = 1 - k;                                 /* 整体淡出 */
        /* 剑锋角度：sweep 期间从 a0 推进到 a1（先快后慢） */
        var sk = U.clamp(a.t / (a.sweep || 1), 0, 1);
        var tip = a.a0 + (a.a1 - a.a0) * (1 - Math.pow(1 - sk, 2));
        var cw = a.a1 < a.a0;                             /* 反向扫（逆时针） */

        ctx.save();
        ctx.translate(a.x, a.y);

        /* ---- 1. 扇面火海：浓红为主，贴外缘烧成橙黄 ----
           双层渐变叠出"内红外黄"的火焰层次 */
        ctx.globalAlpha = fade;
        var g1 = ctx.createRadialGradient(0, 0, a.r * 0.14, 0, 0, a.r);
        g1.addColorStop(0, hexA('#8c1408', 0));
        g1.addColorStop(0.45, hexA('#b31e0c', 0.55));
        g1.addColorStop(0.82, hexA('#e83820', 0.9));
        g1.addColorStop(1, hexA('#ff6a1e', 0.98));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, a.r, a.a0, tip, cw);
        ctx.closePath();
        ctx.fillStyle = g1;
        ctx.fill();

        /* 内圈火海中心再压一层暗红，让近处不那么"空" */
        ctx.globalAlpha = fade * 0.55;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, a.r * 0.55, a.a0, tip, cw);
        ctx.closePath();
        var g2 = ctx.createRadialGradient(0, 0, a.r * 0.1, 0, 0, a.r * 0.55);
        g2.addColorStop(0, hexA('#6e0e06', 0));
        g2.addColorStop(1, hexA('#d02a12', 0.85));
        ctx.fillStyle = g2;
        ctx.fill();

        /* ---- 2. 外缘火舌：沿已扫过的弧边冒出抖动的火苗 ----
           用时间伪噪声让每撮火苗独立跳动，比纯色弧线有"烧"感 */
        var span = tip - a.a0;
        if (Math.abs(span) > 0.01) {
          var n = Math.max(6, Math.round(Math.abs(span) / 0.13));
          for (var f = 0; f <= n; f++) {
            var fa = a.a0 + span * (f / n);
            if (fa === a.a0 && f === 0 && sk < 1) continue;
            var wig = Math.sin(now * 0.021 + f * 2.7) * 0.5
                    + Math.sin(now * 0.037 + f * 1.31) * 0.5;   /* -1..1 抖动 */
            var len = a.r * (0.10 + 0.055 * wig) * (f === n ? 1.5 : 1);
            var fr = a.r * (0.97 + 0.02 * Math.sin(now * 0.03 + f));
            var fx = Math.cos(fa) * fr, fy = Math.sin(fa) * fr;
            var tx = Math.cos(fa) * (fr + len) + Math.sin(fa) * wig * 14;
            var ty = Math.sin(fa) * (fr + len) - Math.cos(fa) * wig * 14;
            ctx.globalAlpha = fade * (0.5 + 0.3 * wig);
            ctx.beginPath();
            ctx.moveTo(Math.cos(fa) * (fr - len * 0.9), Math.sin(fa) * (fr - len * 0.9));
            ctx.quadraticCurveTo(
              fx + Math.cos(fa + Math.PI / 2) * 16 * (wig > 0 ? 1 : -1),
              fy + Math.sin(fa + Math.PI / 2) * 16 * (wig > 0 ? 1 : -1),
              tx, ty);
            ctx.quadraticCurveTo(
              fx - Math.cos(fa + Math.PI / 2) * 16 * (wig > 0 ? 1 : -1),
              fy - Math.sin(fa + Math.PI / 2) * 16 * (wig > 0 ? 1 : -1),
              Math.cos(fa) * (fr - len * 0.9), Math.sin(fa) * (fr - len * 0.9));
            ctx.fillStyle = f === n ? '#ffd23e' : (wig > 0.3 ? '#ff8c2e' : '#e83820');
            ctx.fill();
          }
        }

        /* ---- 3. 剑锋处的巨型炎剑 ----
           剑柄在圆心，剑尖顶在剑锋角；白热剑芯 + 深红剑刃 + 缠绕火舌。
           sweep 结束后剑随扇面一起淡出 */
        ctx.save();
        ctx.rotate(tip);
        ctx.globalAlpha = fade * (sk < 1 ? 1 : 0.75);

        var BL0 = a.r * 0.10;        /* 剑柄起点 */
        var GRD = a.r * 0.17;        /* 护手位置 */
        var BW = a.r * 0.042;        /* 剑刃半宽（≈38px，巨大的剑） */
        var TIPX = a.r * 0.985;      /* 剑尖 */

        /* 剑刃周身的火光外晕：铺一层大的橙红光斑，越亮越有"烧红铁"感 */
        var gg = ctx.createRadialGradient(a.r * 0.55, 0, a.r * 0.05, a.r * 0.55, 0, a.r * 0.55);
        gg.addColorStop(0, hexA('#ff8c4a', 0.85));
        gg.addColorStop(0.45, hexA('#ff5a2e', 0.55));
        gg.addColorStop(1, hexA('#e83820', 0));
        ctx.fillStyle = gg;
        ctx.fillRect(a.r * 0.02, -a.r * 0.55, a.r * 0.98, a.r * 1.1);

        /* 剑刃主体：通体红色的长梭形，剑尖收锋；内浅外深两层红 */
        ctx.beginPath();
        ctx.moveTo(GRD, -BW);
        ctx.quadraticCurveTo(a.r * 0.62, -BW * 0.92, TIPX, 0);
        ctx.quadraticCurveTo(a.r * 0.62, BW * 0.92, GRD, BW);
        ctx.closePath();
        var gb = ctx.createLinearGradient(GRD, 0, TIPX, 0);
        gb.addColorStop(0, '#b31e0c');
        gb.addColorStop(0.5, '#e83820');
        gb.addColorStop(1, '#ff5a2e');
        ctx.fillStyle = gb;
        ctx.fill();

        /* 剑刃边缘的抖动火舌：沿上下刃线各一排，长度随时间跳动 */
        for (var b = 0; b < 9; b++) {
          var bx = GRD + (TIPX - GRD) * (0.12 + 0.82 * b / 8);
          var bw2 = BW * (1 - 0.7 * b / 8) * (0.9 + 0.25 * Math.sin(now * 0.028 + b * 2.1));
          for (var s2 = -1; s2 <= 1; s2 += 2) {
            var fh = bw2 * (0.9 + 0.7 * Math.abs(Math.sin(now * 0.019 + b * 1.7 + s2)));
            ctx.beginPath();
            ctx.moveTo(bx - a.r * 0.045, s2 * bw2 * 0.85);
            ctx.quadraticCurveTo(bx, s2 * (bw2 + fh), bx + a.r * 0.05, s2 * bw2 * 0.7);
            ctx.closePath();
            ctx.fillStyle = b % 2 ? '#ff5a1e' : '#e83820';
            ctx.globalAlpha = fade * 0.85;
            ctx.fill();
          }
        }

        /* 内芯：亮红细芯（不再用白），做出"烧透"的层次 */
        ctx.globalAlpha = fade * 0.9;
        ctx.beginPath();
        ctx.moveTo(GRD, -BW * 0.34);
        ctx.quadraticCurveTo(a.r * 0.62, -BW * 0.3, TIPX * 0.99, 0);
        ctx.quadraticCurveTo(a.r * 0.62, BW * 0.3, GRD, BW * 0.34);
        ctx.closePath();
        var gc = ctx.createLinearGradient(GRD, 0, TIPX, 0);
        gc.addColorStop(0, '#ff5a2e');
        gc.addColorStop(0.6, '#ff7a3e');
        gc.addColorStop(1, '#ff5a2e');
        ctx.fillStyle = gc;
        ctx.fill();

        /* 护手 + 剑柄：通体红色 */
        ctx.globalAlpha = fade;
        ctx.fillStyle = '#c0200c';
        ctx.fillRect(BL0, -a.r * 0.007, GRD - BL0, a.r * 0.014);
        ctx.fillStyle = '#ff5a2e';
        ctx.fillRect(GRD - a.r * 0.008, -BW * 1.5, a.r * 0.016, BW * 3);

        ctx.restore();   /* 剑的 rotate */
        ctx.restore();   /* translate */
      }
    },

    _popups: function () {
      var ctx = this.ctx;
      var ar = LT.Game.arena;
      for (var i = 0; i < Fx.popups.length; i++) {
        var p = Fx.popups[i];
        var k = p.t / p.life;
        var y = p.y - 130 * Math.pow(k, 0.62);
        /* 别让上浮的伤害数字飘出擂台框 */
        if (y < ar.y + 34) y = ar.y + 34;
        var a = k < 0.72 ? 1 : 1 - (k - 0.72) / 0.28;
        var pop = k < 0.14 ? 1.35 - k * 2.5 : 1;

        ctx.save();
        ctx.globalAlpha = Math.max(0, a);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.translate(p.x, y);
        ctx.scale(pop, pop);

        /* 普攻小字、技能大字：配合 config 里的 dmgColor，前后排一眼分清 */
        var size = p.size || (p.crit ? 92 : (p.kind === 'hit' ? 58 : 80));
        ctx.font = 'bold ' + size + 'px ' + FONT;
        ctx.lineWidth = p.crit ? 14 : (p.kind === 'hit' ? 9 : 11);
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, 0, 0);

        if (p.crit) {
          ctx.font = 'bold 30px ' + FONT;
          ctx.lineWidth = 8;
          ctx.strokeStyle = 'rgba(0,0,0,0.9)';
          ctx.strokeText('暴击', 0, 56);
          ctx.fillStyle = '#ffe14a';
          ctx.fillText('暴击', 0, 56);
        }
        ctx.restore();
      }
    },

    /* ---------- HUD ---------- */
    _hud: function () {
      var ctx = this.ctx;
      var g = LT.Game;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';

      /* 3 队以上（v2 支持任意队伍数）：一行写全「队 vs 队 vs 队」，按宽度自动缩 */
      if (C.teams.length > 2) {
        var many = C.teams.map(function (tm) { return tm.name; }).join(' vs ');
        var mfs = 44, mmax = g.W - 120;
        ctx.font = 'bold ' + mfs + 'px ' + FONT;
        var mlw = ctx.measureText(many).width;
        if (mlw > mmax) {
          mfs = Math.max(20, Math.floor(mfs * mmax / mlw));
          ctx.font = 'bold ' + mfs + 'px ' + FONT;
        }
        ctx.lineWidth = Math.max(6, 12 * mfs / 56);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(many, g.W / 2, 130);
        ctx.fillStyle = '#e01f27';
        ctx.fillText(many, g.W / 2, 130);
        ctx.restore();
        return;
      }

      /* 多单位对局：左右各占一半，写成「P1 角色 / 角色」并挂上队伍色。
         一行「A vs B」在 2v2 里会变成二十来个字，怎么缩都挤不下 */
      if (g.multiTeam) {
        for (var i = 0; i < C.teams.length && i < 2; i++) {
          var team = C.teams[i];
          var names = (team.units || []).map(function (d) { return d.name; }).join(' / ');
          var line = (i === 0 ? 'P1  ' : 'P2  ') + names;
          var cx = i === 0 ? g.W * 0.27 : g.W * 0.73;
          var room = g.W * 0.46;

          var hfs = 34;
          ctx.font = 'bold ' + hfs + 'px ' + FONT;
          var hw = ctx.measureText(line).width;
          if (hw > room) {
            hfs = Math.max(18, Math.floor(hfs * room / hw));
            ctx.font = 'bold ' + hfs + 'px ' + FONT;
          }
          ctx.lineWidth = 8;
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.strokeText(line, cx, 130);
          ctx.fillStyle = teamColor(i);
          ctx.fillText(line, cx, 130);
        }
        ctx.restore();
        return;
      }

      var label = C.teams[0].name + ' vs ' + C.teams[1].name;
      var fs = 56, maxW = g.W - 120;
      ctx.font = 'bold ' + fs + 'px ' + FONT;
      var lw = ctx.measureText(label).width;
      if (lw > maxW) {
        fs = Math.max(24, Math.floor(fs * maxW / lw));
        ctx.font = 'bold ' + fs + 'px ' + FONT;
      }
      ctx.lineWidth = Math.max(6, 12 * fs / 56);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeText(label, g.W / 2, 130);
      ctx.fillStyle = '#e01f27';
      ctx.fillText(label, g.W / 2, 130);

      ctx.restore();
    },

    /* ---------- 本局异变：标题下面那一条 ----------
       随机大乱斗一局挂 1~3 个异变，不写出来观众根本不知道这局规则是什么。
       位置在标题（y=130）与擂台顶边（y=210）之间那条空带上，不压任何东西。
       数据来自 LT.Mut（js/mutations.js），这里只画，不做判定 */
    _mutLine: function () {
      var mut = LT.Mut;
      if (!mut || !mut.ids || !mut.ids.length) return;

      var ctx = this.ctx;
      var g = LT.Game;
      var list = mut.describe();
      var text = '异变 · ' + list.map(function (m) { return m.name; }).join(' + ');

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      var fs = 30, maxW = g.W - 100;
      ctx.font = 'bold ' + fs + 'px ' + FONT;
      var w = ctx.measureText(text).width;
      if (w > maxW) {
        fs = Math.max(16, Math.floor(fs * maxW / w));
        ctx.font = 'bold ' + fs + 'px ' + FONT;
        w = ctx.measureText(text).width;
      }

      /* 一条半透明黑底，压在白字下面，免得撞上蓝底看不清 */
      var pad = 14;
      var bx = g.W / 2 - w / 2 - pad;
      var by = 168 - fs * 0.85;
      var bw = w + pad * 2;
      var bh = fs * 1.7;
      ctx.fillStyle = 'rgba(12,18,26,0.34)';
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, fs * 0.85);
        ctx.fill();
      } else {
        ctx.fillRect(bx, by, bw, bh);
      }

      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.72)';
      ctx.strokeText(text, g.W / 2, 168);
      ctx.fillStyle = '#ffe98c';
      ctx.fillText(text, g.W / 2, 168);

      ctx.restore();
    },

    /* 操作提示 / 模式说明：不画在画布里了，交给页面左右两侧的 .hud-side
       （见 main.js，只在窗口比画布宽、两侧真有黑边时才显示） */
    hudInfo: function () {
      var md = C.mode || 'fight';
      var tip = md === 'move'
        ? '移动测试模式 · 无攻击 / 无技能'
        : md === 'skill' ? skillTip() : '完整对战 · 普攻 + 技能全开';
      return { tip: tip, keys: 'R 重开 · M 静音' };
    },

    /* ---------- 神签读数：擂台黑框下方那条空白 ----------
       最近一次「暴乱神签」的三张结果，一格一张：上面是档位名（该档颜色），
       下面一行小字写这档实际结算的东西，三签同卦时再补一行。
       为什么放这儿：签本身炸在角色头顶，人一被挡住就看不见了；
       黑框下面那块是空的，而且永远不参与战斗。
       数据来自 Game.omi（skills.js 结算时填），这里只画，不做任何判定 */
    _omi: function () {
      var g = LT.Game;
      /* 读数现在按人存（u.omi），g.omi 只是"最近一次"的别名。
         这里按 at 挑最新的一份 —— 同场两个早苗时，谁最后放的显示谁，
         不会出现"后放的把前一格的数字写串" */
      var o = g.omi;
      for (var oi = 0; oi < g.units.length; oi++) {
        var uo = g.units[oi].omi;
        if (uo && (!o || uo.at > o.at)) o = uo;
      }
      if (!o || !o.slots || !o.n) return;

      var ctx = this.ctx;
      var A = g.arena, n = o.n, W = g.W;
      var baseY = A.y + A.h;
      /* 三列各占 (画布宽 - 40) / n：档位名放大到 72px 后，300 一栏已经装不下
         "自伤 40 · 自身减速 50%" 这种长小字了 */
      var colW = Math.min(346, (W - 40) / n);
      /* 四行：档位名 / 概率 / 效果 / 三签同卦。
         加了概率这一行，字号得让出 26px，所以档位名 72 → 60、效果 30 → 26：
         这一条 170px 的空白只装得下这么多，再大就要压黑框 */
      var y1 = baseY + 58;          /* 档位名（66px，字顶 1279） */
      var y2 = y1 + 24;             /* 概率（20px），紧贴名字下面 */
      var y3 = y2 + 28;             /* 效果小字（26px） */
      var y4 = y3 + 31;             /* 三签同卦（26px），基线 1411 */

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';

      for (var i = 0; i < n; i++) {
        var s = o.slots[i];
        if (!s) continue;           /* 还没炸开的格子先空着，结果随烟花一格格填 */

        var cx = W / 2 + (i - (n - 1) / 2) * colW;
        var k = U.clamp((g.time - s.at) / 200, 0, 1);
        var a = k * k * (3 - 2 * k);          /* smoothstep */
        var dy = (1 - a) * 10;                /* 填进来时从下往上顶一点 */

        ctx.globalAlpha = a;

        /* 档位名：字号按列宽收 —— 列数调到 6 时一栏只有 173px，60px 的两个字会顶出去 */
        ctx.font = 'bold 66px ' + FONT;
        var nw = ctx.measureText(s.label).width;
        var ns = Math.min(66, 66 * (colW - 16) / Math.max(1, nw));
        ctx.font = 'bold ' + ns.toFixed(1) + 'px ' + FONT;
        ctx.lineWidth = 14;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(s.label, cx, y1 + dy);
        ctx.fillStyle = s.color;
        ctx.fillText(s.label, cx, y1 + dy);

        /* 概率：夹在档位名和效果之间，压成一行浅白小字 ——
           它是"这一档有多难得"，不是结果本身，所以不抢档位名的颜色 */
        if (s.pct) {
          ctx.font = '500 20px ' + FONT;
          ctx.lineWidth = 5;
          ctx.strokeStyle = 'rgba(0,0,0,0.30)';
          ctx.strokeText(s.pct, cx, y2 + dy);
          ctx.fillStyle = 'rgba(255,255,255,0.78)';
          ctx.fillText(s.pct, cx, y2 + dy);
        }

        /* 效果小字：白字压在蓝底上，同样按列宽收号 */
        ctx.font = '500 26px ' + FONT;
        var ew = ctx.measureText(s.eff).width;
        var es = Math.min(26, 26 * (colW - 10) / Math.max(1, ew));
        ctx.font = '500 ' + es.toFixed(1) + 'px ' + FONT;
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.strokeText(s.eff, cx, y3 + dy);
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        ctx.fillText(s.eff, cx, y3 + dy);
      }

      /* 三签同卦：三大吉 / 三大凶有追加结算，中间三档只写四个字 */
      if (o.triple) {
        var tb = o.triple;
        var kt = U.clamp((g.time - tb.at) / 240, 0, 1);
        var line = tb.note ? ('三签同卦 · ' + tb.note) : '三签同卦';

        ctx.globalAlpha = kt * kt * (3 - 2 * kt);
        ctx.font = 'bold 28px ' + FONT;
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(line, W / 2, y4);
        ctx.fillStyle = tb.color;
        ctx.fillText(line, W / 2, y4);
      }

      ctx.restore();
    },

    _over: function () {
      var ctx = this.ctx;
      var g = LT.Game;
      var t = Math.min(1, g.overT / 520);
      var s = 0.4 + 0.6 * easeOutBack(t);

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, 0, g.W, g.H);

      ctx.translate(g.W / 2, g.H / 2 - 40);
      ctx.scale(s, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      /* 到点判定和打死用不同标题 */
      var title = g.byTimeout ? '时间到' : '胜负已分';
      ctx.font = 'bold 196px ' + FONT_ART;
      ctx.lineWidth = 20;
      ctx.strokeStyle = '#7c1a10';
      ctx.strokeText(title, 0, 0);

      var grd = ctx.createLinearGradient(0, -110, 0, 110);
      grd.addColorStop(0, '#ffe98a');
      grd.addColorStop(0.45, '#f5b32a');
      grd.addColorStop(1, '#d62b1c');
      ctx.fillStyle = grd;
      ctx.fillText(title, 0, 0);
      ctx.restore();

      if (t > 0.55) {
        var a2 = Math.min(1, (g.overT - 300) / 300);
        ctx.save();
        ctx.globalAlpha = a2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        var line = g.winner < 0
          ? '平手'
          : C.teams[g.winner].name + (g.byTimeout ? ' 血量领先' : ' 胜');

        /* 2v2 的队名是两个人拼起来的，58px 会顶出画布 —— 按宽度自动缩 */
        var ofs = 58;
        ctx.font = 'bold ' + ofs + 'px ' + FONT;
        var ow = ctx.measureText(line).width;
        if (ow > g.W - 90) {
          ofs = Math.max(26, Math.floor(ofs * (g.W - 90) / ow));
          ctx.font = 'bold ' + ofs + 'px ' + FONT;
        }
        ctx.lineWidth = Math.max(6, 12 * ofs / 58);
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.strokeText(line, g.W / 2, g.H / 2 + 150);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(line, g.W / 2, g.H / 2 + 150);
        ctx.restore();
      }
    }
  };

  function easeOutBack(x) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  /* 队伍标识色：读 config 的 teams[i].color，没配就按老规矩蓝 / 橙。
     和 damage-stats.js 的 TEAM_COLOR 是同一套颜色 */
  var TEAM_FALLBACK = ['#4ea1ff', '#ff8a5c'];
  function teamColor(t) {
    var tm = C && C.teams && C.teams[t];
    return (tm && tm.color) || TEAM_FALLBACK[t] || '#ffffff';
  }

  /* 技能测试模式下 HUD 的说明行：按 basic 列出谁能普攻、谁只能放技能 */
  function skillTip() {
    var hit = [], cast = [];
    for (var i = 0; i < C.teams.length; i++) {
      var us = C.teams[i].units || [];
      for (var j = 0; j < us.length; j++) {
        (us[j].basic ? hit : cast).push(us[j].name);
      }
    }
    var s = [];
    if (hit.length) s.push('普攻 ' + hit.join('/'));
    if (cast.length) s.push('只放技能 ' + cast.join('/'));
    return '技能测试模式 · ' + (s.join('　') || '仅技能');
  }
    /* =========================================================
     * v2 状态适配器（只读）
     * ========================================================= */
    var unitCache = new WeakMap();
    var spinCache = new WeakMap();
    var aoeCache = new WeakMap();
    var curGame = null;
    var curFx = null;

    function copyInto(dst, src) {
      for (var k in src) {
        if (k === 'face' || k === 'faceLock' || k === 'image') continue;
        dst[k] = src[k];
      }
      return dst;
    }

    function unitViewOf(u) {
      var v = unitCache.get(u);
      if (!v) {
        v = {
          face: typeof u.face === 'number' ? u.face : 1,
          faceLock: 0,
          _rawFace: u.face
        };
        unitCache.set(u, v);
      }
      copyInto(v, u);
      if (typeof u.face === 'number' && u.face !== v._rawFace) {
        v._rawFace = u.face;
        v.face = u.face;
      }
      var im = (u.def && u.def.img) ? imgOf(u.def.img) : null;
      v.image = (im && im.complete && im.naturalWidth) ? im : null;
      if (curFx && curFx.omiFor) v.omi = curFx.omiFor(u);
      return v;
    }

    function projViewOf(p) {
      var v = {};
      copyInto(v, p);
      var base = spinCache.get(p);
      if (base === undefined) {
        base = V.range(0, Math.PI * 2);
        spinCache.set(p, base);
      }
      v.spin = base + curGame.time * 0.02;
      var vx = p.vx || 0, vy = p.vy || 0;
      var moving = (Math.abs(vx) + Math.abs(vy)) > 0.05 && !(p.delay > 0);
      var tr = [];
      var T = 12;
      for (var j = 0; j < T; j++) {
        var back = (T - 1 - j) * 0.7;
        tr.push(moving ? { x: p.x - vx * back, y: p.y - vy * back } : { x: p.x, y: p.y });
      }
      v.trail = tr;
      v.delay = p.delay > 0 ? p.delay : 0;
      return v;
    }

    function aoeViewOf(a) {
      var rec = aoeCache.get(a);
      if (!rec) {
        rec = { total: Math.max(1, a.delay || 1) };
        aoeCache.set(a, rec);
      }
      var v = {};
      copyInto(v, a);
      v.r = a.r;
      v.delay = rec.total;
      v.t = Math.max(0, rec.total - Math.max(0, a.delay));
      v.fired = false;
      if (a.skill && a.skill.id === 'meteor') {
        v.fall = true;
        v.landT = rec.total;
      }
      return v;
    }

    function mistViewOf(m, idx) {
      var v = {};
      copyInto(v, m);
      if (!v.fogs) {
        var A = Cfg.arena, fogs = [];
        for (var i = 0; i < 6; i++) {
          var h1 = Math.sin((idx + 1) * 12.9898 + (i + 1) * 78.233) * 43758.5453;
          h1 = h1 - Math.floor(h1);
          var h2 = Math.sin((idx + 1) * 39.3467 + (i + 1) * 11.135) * 24634.6345;
          h2 = h2 - Math.floor(h2);
          fogs.push({
            x: A.x + 70 + h1 * (A.w - 140),
            y: A.y + 70 + h2 * (A.h - 140),
            r: 120 + h1 * 90
          });
        }
        v.fogs = fogs;
      }
      return v;
    }

    function galaxyViewOf(gal, idx) {
      var v = {};
      copyInto(v, gal);
      if (!v.stars) {
        var stars = [];
        for (var i = 0; i < 46; i++) {
          var a1 = Math.sin((idx + 1) * 12.3 + i * 7.7) * 43758.5; a1 -= Math.floor(a1);
          var a2 = Math.sin((idx + 1) * 31.7 + i * 3.1) * 24634.6; a2 -= Math.floor(a2);
          var a3 = Math.sin((idx + 1) * 17.9 + i * 5.3) * 12345.7; a3 -= Math.floor(a3);
          var a4 = Math.sin((idx + 1) * 23.4 + i * 9.1) * 54321.3; a4 -= Math.floor(a4);
          var a5 = Math.sin((idx + 1) * 41.2 + i * 2.7) * 34567.9; a5 -= Math.floor(a5);
          stars.push({
            a: a1 * Math.PI * 2,
            d: 0.10 + a2 * 0.86,
            s: 1.2 + a3 * 2.1,
            sp: (0.45 + a4 * 0.9) * (i % 2 ? 1 : -1),
            ph: a5 * Math.PI * 2
          });
        }
        v.stars = stars;
      }
      return v;
    }

    function echoViewOf(e) {
      var v = {};
      copyInto(v, e);
      var owner = e.owner;
      if (owner && owner.def) {
        var im = (owner.def.img) ? imgOf(owner.def.img) : null;
        v.img = (im && im.complete && im.naturalWidth) ? im : null;
        v.imgScale = owner.def.imgScale;
        v.imgFacing = owner.def.imgFacing;
      }
      if (v.face === undefined) v.face = 1;
      if (v.img === undefined) v.img = null;
      if (e.charge > 0.02 && e.aimX == null && owner && owner.target && !owner.target.dead) {
        v.aimX = owner.target.body.position.x;
        v.aimY = owner.target.body.position.y;
      }
      return v;
    }

    function adaptView(game, fx) {
      curGame = game;
      curFx = fx;
      var now = game.time || 0;
      var A = game.arena || Cfg.arena;
      var view = {
        W: Cfg.world.width,
        H: Cfg.world.height,
        arena: A,
        rules: game.rules || Cfg.rules,
        time: now,
        multiTeam: !!game.multiTeam,
        state: game.state,
        winner: game.winner,
        byTimeout: !!game.byTimeout,
        overT: game.overT || 0,
        units: [],
        projectiles: [],
        aoes: [],
        mists: [],
        roses: game.roses || [],
        flowers: game.flowers || [],
        galaxies: [],
        erupts: game.erupts || [],
        flags: null,
        waves: [],
        surges: game.surges || [],
        slips: game.slips || [],
        dolls: [],
        gaps: game.gaps || [],
        trains: [],
        slashes: (fx && fx.slashes) ? fx.slashes : [],
        echoes: [],
        omi: (fx && fx.omiLatest) ? fx.omiLatest : null,
        mode: game.mode || 'fight',
        hpHistAt: function (inst, ago) {
          return game.hpHistAt ? game.hpHistAt(inst, ago) : null;
        },
        enemyOf: function (team, x, y) {
          return game.enemyOf ? game.enemyOf(team, x, y) : null;
        },
        roseRadiusOf: function (r) {
          return Prims.roseRadiusAt ? Prims.roseRadiusAt(r, game.time) : r.r;
        }
      };

      var i, list;
      list = game.units || [];
      for (i = 0; i < list.length; i++) view.units.push(unitViewOf(list[i]));

      list = game.projectiles || [];
      for (i = 0; i < list.length; i++) {
        if (list[i].dead) continue;
        view.projectiles.push(projViewOf(list[i]));
      }

      list = game.aoes || [];
      for (i = 0; i < list.length; i++) view.aoes.push(aoeViewOf(list[i]));

      list = game.mists || [];
      for (i = 0; i < list.length; i++) view.mists.push(mistViewOf(list[i], i));

      list = game.galaxies || [];
      for (i = 0; i < list.length; i++) view.galaxies.push(galaxyViewOf(list[i], i));

      list = game.waves || [];
      for (i = 0; i < list.length; i++) {
        var w = list[i];
        var wv = {};
        copyInto(wv, w);
        var rs = [];
        for (var wi = 0; wi < (w.rings || []).length; wi++) {
          var rg = w.rings[wi];
          var rv = {};
          copyInto(rv, rg);
          if (rv.mirror && !rv.spawnR) rv.spawnR = rg.off;
          rs.push(rv);
        }
        wv.rings = rs;
        view.waves.push(wv);
      }

      list = game.dolls || [];
      for (i = 0; i < list.length; i++) {
        var d = list[i];
        if (d.dead) continue;
        var dv = {};
        copyInto(dv, d);
        dv.img = dv.bomb ? 'assets/chara/doll.png' : 'assets/chara/doll.png';
        dv.imgH = dv.bomb ? 2.4 : 4.8;
        view.dolls.push(dv);
      }

      list = game.trains || [];
      for (i = 0; i < list.length; i++) {
        var tr = list[i];
        var tv = {};
        copyInto(tv, tr);
        tv.gapX = tr.x - tr.dir.x * tr.speed * tr.t;
        tv.gapY = tr.y - tr.dir.y * tr.speed * tr.t;
        tv.gapMs = tr.gapMs || 1200;
        view.trains.push(tv);
      }

      list = game.echoes || [];
      for (i = 0; i < list.length; i++) view.echoes.push(echoViewOf(list[i]));
      if (fx && fx.echoes) {
        for (i = 0; i < fx.echoes.length; i++) view.echoes.push(echoViewOf(fx.echoes[i]));
      }

      /* 时间停止：v2 用实例数组表达，原版绘制读 tstopUntil / tstopSide */
      var active = (game.tstopActive ? game.tstopActive() : []);
      if (active.length) {
        var latest = active[0];
        for (i = 1; i < active.length; i++) if (active[i].until > latest.until) latest = active[i];
        view.tstopUntil = latest.until;
        view.tstopSide = latest.side;
      } else {
        view.tstopUntil = 0;
        view.tstopSide = -1;
      }

      return view;
    }

    function draw(game, fx) {
      var view = adaptView(game, fx);
      LT.Game = view;
      compatC.arena = view.arena;
      compatC.mode = game.mode || 'fight';
      compatC.rules = view.rules;
      compatC.bg = Cfg.bg;
      var teams = [];
      for (var ti = 0; ti < (game.teams || []).length; ti++) {
        var tm = game.teams[ti];
        teams.push({
          name: tm.name || '',
          color: tm.color || ['#4ea1ff', '#ff8a5c'][ti] || '#ffffff',
          units: (tm.units || []).map(function (d) { return { name: d.name || '', basic: !!d.basic }; })
        });
      }
      compatC.teams = teams;
      LT.Mut = game.mut && game.mut.ids && game.mut.ids.length ? game.mut : null;
      if (fx) {
        compatFx.popups = fx.popups || [];
        compatFx.rings = fx.rings || [];
        compatFx.parts = fx.parts || [];
        compatFx.beams = fx.beams || [];
        var gv = [];
        var graw = fx.ghosts || [];
        for (var gi = 0; gi < graw.length; gi++) {
          var gq = graw[gi];
          var gim = null;
          var gunit = gq.unit;
          if (!gq.img && gunit && gunit.def && gunit.def.img) {
            var ii = imgOf(gunit.def.img);
            if (ii && ii.complete && ii.naturalWidth) gim = ii;
          }
          var gvItem = {};
          for (var gk in gq) gvItem[gk] = gq[gk];
          gvItem.img = gq.img || gim;
          if (gunit && gunit.def) {
            gvItem.imgScale = gq.imgScale || gunit.def.imgScale;
            gvItem.imgFacing = gq.imgFacing || gunit.def.imgFacing;
            if (!gvItem.face) gvItem.face = typeof gunit.face === 'number' ? gunit.face : 1;
          }
          gv.push(gvItem);
        }
        compatFx.ghosts = gv;
        compatFx.arcs = fx.arcs || [];
        compatFx.fans = fx.fans || [];
        compatFx.shake = fx.shake || 0;
      } else {
        compatFx.popups = []; compatFx.rings = []; compatFx.parts = [];
        compatFx.beams = []; compatFx.ghosts = []; compatFx.arcs = [];
        compatFx.fans = []; compatFx.shake = 0;
      }
      R.ctx = ctx;
      R.canvas = canvas;
      R.dpr = 1;
      R.draw();
    }

    /* 启动失败等致命错误：直接把原因画在画布上 */
    function drawFatal(msg) {
      var W = Cfg.world.width, H = Cfg.world.height;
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

    function hudInfo() {
      /* 用当前对局信息刷新兼容配置后调用原版 hudInfo() */
      if (curGame) {
        var teams = [];
        for (var ti = 0; ti < (curGame.teams || []).length; ti++) {
          var tm = curGame.teams[ti];
          teams.push({
            name: tm.name || '',
            color: tm.color || '',
            units: (tm.units || []).map(function (d) { return { name: d.name || '', basic: !!d.basic }; })
          });
        }
        compatC.teams = teams;
        compatC.mode = curGame.mode || 'fight';
      }
      return R.hudInfo();
    }

    return {
      draw: draw,
      drawFatal: drawFatal,
      hudInfo: hudInfo,
      canvas: canvas,
      ctx: ctx,
      images: imgCache
    };
  }

  return { create: create };
});
