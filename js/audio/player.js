/* =========================================================
 * js/audio/player.js — Web Audio 播放层（模块 audio/player）
 * ---------------------------------------------------------
 * 沿用旧版 audio.js 的两条播放路径，自动选：
 *   1. WebAudio（http/https）：fetch + decodeAudioData → 精确截断 / 淡出 / 无缝循环
 *   2. <audio> 元素（file:// 或被拦 / 缺 AudioContext）：元素池轮转 + BGM 单元素
 * 缺文件 / 无音频环境一律静默降级，不抛错；音效可回退合成音（Synth）。
 *
 * BGM 三通道互斥：bgm（常规循环）/ rain（雨爱，元素）/ win（胜利曲，元素，只播一遍）。
 *   · rain / win 是几 MB 整首歌，固定走 <audio> 不 fetch 不解码（省内存）
 *   · bgm 优先解码成 buffer 循环；失败则元素
 *   · bgm↔rain 0.6s 交叉淡变；win 0.6s 交叉淡变；reset 硬切回 bgm 开头
 * 具体「什么时候切」由 audio/plan 的状态机决定，本层只执行。
 * ========================================================= */
TBP.define('audio/player', ['audio/table', 'audio/synth'], function (Table, Synth) {
  'use strict';

  var noop = function () {};
  function prop(obj, key, fallback) {
    if (!obj) return fallback;
    return obj[key] !== undefined ? obj[key] : fallback;
  }

  function create(opt) {
    opt = opt || {};

    var dir = prop(opt, 'dir', Table.DIR) || '';
    if (dir && dir.charAt(dir.length - 1) !== '/') dir += '/';

    var FILES = prop(opt, 'files', Table.FILES);
    var CLIP = prop(opt, 'clip', Table.CLIP);
    var VOL = prop(opt, 'vol', Table.VOL);
    var XFADE = Table.XFADE;
    var BGM_FADE_IN = Table.BGM_FADE_IN;
    var ELEMENT_FADE_IN = Table.ELEMENT_FADE_IN;

    var win = prop(opt, 'window', (typeof window !== 'undefined' ? window : null));
    var AudioCtor = prop(opt, 'Audio', (win && win.Audio) || null);
    var AudioContextCtor = prop(opt, 'AudioContext',
      (win && (win.AudioContext || win.webkitAudioContext)) || null);
    var fetchFn = prop(opt, 'fetch', (win && win.fetch ? win.fetch.bind(win) : null));
    var now = prop(opt, 'now', function () {
      try {
        if (win && win.performance && win.performance.now) return win.performance.now();
      } catch (e) {}
      return Date.now();
    });
    var timers = prop(opt, 'timers', {
      setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
      clearTimeout: function (id) { return clearTimeout(id); },
      setInterval: function (fn, ms) { return setInterval(fn, ms); },
      clearInterval: function (id) { return clearInterval(id); }
    });
    var autoUnlock = opt.autoUnlock !== false;

    /* ---------- 状态 ---------- */
    var ctx = null;
    var out = null;
    var ctxTried = false;
    var muted = false;
    var volume = 1;
    var unlocked = false;

    var buf = {};        /* name -> AudioBuffer（解码完成，boom/ko 共用 url 只解码一次） */
    var cache = {};      /* url -> AudioBuffer */
    var urlPending = {}; /* url -> Promise<AudioBuffer>（共享文件去重） */
    var loading = {};    /* name -> true 正在 fetch / decode */
    var broken = {};     /* name -> true 文件缺失 / 无法播放 */
    var pool = {};       /* name -> { list, i, clip }（<audio> 元素池，音效用） */

    var curMusic = 'bgm';
    var winLock = false;

    var M = {
      bgm: track('bgm'), rain: track('rain'), win: track('win')
    };

    function track(name) {
      return {
        name: name, vol: VOL[name] || 0.3, level: 0,
        el: null, src: null, gain: null,
        on: false, want: false, timer: 0, tok: 0, broken: false
      };
    }

    var stat = { hit: 0, skill: 0, boom: 0, ko: 0, synth: 0 };
    var synth = Synth.create({ now: now });

    /* ---------- 音频图 ---------- */
    function graph() {
      if (ctx) return ctx;
      if (!AudioContextCtor || ctxTried) return null;
      ctxTried = true;
      try { ctx = new AudioContextCtor(); } catch (e) { ctx = null; return null; }
      try {
        if (ctx.createGain) {
          out = ctx.createGain();
          if (out && out.connect) out.connect(ctx.destination);
          if (out && out.gain) out.gain.value = muted ? 0 : volume;
        }
      } catch (e) { out = null; }
      return ctx;
    }

    function resumeCtx(c) {
      if (!c || c.state !== 'suspended' || !c.resume) return;
      try {
        var p = c.resume();
        if (p && p.catch) p.catch(noop);
      } catch (e) {}
    }

    /* ---------- 音量 / 静音 ---------- */
    function elementVol(v) {
      v = Number(v) || 0;
      return muted ? 0 : Math.max(0, Math.min(1, volume * v));
    }

    function syncEl(t) {
      if (!t || !t.el) return;
      try {
        t.el.volume = muted ? 0 : Math.max(0, Math.min(1, volume * t.vol * t.level));
      } catch (e) {}
    }

    function applyVolume() {
      if (out && ctx && out.gain) {
        try {
          if (out.gain.setTargetAtTime) out.gain.setTargetAtTime(muted ? 0 : volume, Number(ctx.currentTime) || 0, 0.04);
          else out.gain.value = muted ? 0 : volume;
        } catch (e) {
          try { out.gain.value = muted ? 0 : volume; } catch (e2) {}
        }
      }
      syncEl(M.bgm); syncEl(M.rain); syncEl(M.win);
      for (var k in pool) {
        if (!pool[k]) continue;
        var list = pool[k].list;
        for (var i = 0; i < list.length; i++) list[i].volume = elementVol(VOL[k] || 0.6);
      }
    }

    function setMuted(v) {
      muted = !!v;
      applyVolume();
      return muted;
    }
    function isMuted() { return muted; }
    function toggleMute() { return setMuted(!muted); }
    function setVolume(v) {
      v = Number(v);
      if (!isFinite(v)) return volume;
      volume = Math.max(0, Math.min(1, v));
      applyVolume();
      return volume;
    }
    function getVolume() { return volume; }

    /* ---------- 加载 ---------- */
    function decode(c, ab) {
      return new Promise(function (res, rej) {
        var settled = false;
        function ok(b) { if (!settled) { settled = true; res(b); } }
        function err(e) { if (!settled) { settled = true; rej(e); } }
        try {
          var ret = c.decodeAudioData(ab, ok, err);
          if (ret && typeof ret.then === 'function') ret.then(ok, err);
        } catch (e) { err(e); }
      });
    }

    function bind(name, b) {
      if (!b) return;
      buf[name] = b;
      delete broken[name];
      if (M[name]) startTrack(name);
    }

    /* file:// 下 fetch 会被浏览器 CORS 拦掉（还会在控制台报错）：直接走 <audio> 元素 */
    function canFetch() {
      if (!fetchFn) return false;
      try {
        var proto = win && win.location && win.location.protocol;
        if (proto && proto !== 'http:' && proto !== 'https:') return false;
      } catch (e) {}
      return true;
    }

    function load(name, file) {
      var url = encodeURI(dir + file);
      if (buf[name] || loading[name]) return;
      if (cache[url]) { bind(name, cache[url]); return; }

      if (!canFetch()) { useEl(name, url); return; }
      var c = graph();
      if (!c) { useEl(name, url); return; }

      loading[name] = true;
      var p = urlPending[url];
      if (!p) {
        p = Promise.resolve().then(function () {
          return fetchFn(url);
        }).then(function (r) {
          if (!r || r.ok === false) throw new Error('HTTP ' + (r && r.status));
          return r.arrayBuffer();
        }).then(function (ab) {
          return decode(c, ab);
        });
        urlPending[url] = p;
      }
      p.then(function (b) {
        cache[url] = b;
        loading[name] = false;
        bind(name, b);
      }, function () {
        loading[name] = false;
        /* fetch 失败（file:// / 404）→ 退回元素；元素再失败才标记 missing（不能在这里提前标，否则 useEl 不建池） */
        useEl(name, url);
      });
    }

    function attachError(name, el) {
      if (!el || !el.addEventListener) return;
      el.addEventListener('error', function () {
        broken[name] = true;
        if (M[name]) {
          M[name].broken = true;
          M[name].on = false;
        } else if (pool[name]) {
          pool[name] = null;
        }
      });
    }

    /* file:// / 缺文件 / 解码失败时的退路：<audio> 元素 */
    function useEl(name, url) {
      var t = M[name];
      if (t) {                                   /* BGM 通道 */
        if (t.el || t.broken) return;
        if (!AudioCtor) { t.broken = true; broken[name] = true; return; }
        try { t.el = new AudioCtor(url); } catch (e) { t.broken = true; broken[name] = true; return; }
        t.el.loop = name !== 'win';              /* 胜利曲只播一遍，不循环 */
        /* 雨爱 / 胜利曲体积大：开局只取 metadata，unlock 后再后台预取 */
        t.el.preload = name === 'bgm' ? 'auto' : 'metadata';
        t.level = 0;
        attachError(name, t.el);
        syncEl(t);
        /* 胜利曲不走 startTrack，只由 playWin 播 */
        if (name !== 'win' && t.want && curMusic === name) startTrack(name);
        return;
      }

      if (pool[name] || broken[name]) return;
      if (!AudioCtor) { broken[name] = true; return; }
      var list = [];
      try {
        for (var i = 0; i < 4; i++) {
          var a = new AudioCtor(url);
          a.preload = 'auto';
          a.volume = elementVol(VOL[name] || 0.6);
          attachError(name, a);
          list.push(a);
        }
      } catch (e) { broken[name] = true; return; }
      pool[name] = { list: list, i: 0, clip: CLIP[name] || 0 };
    }

    /* ---------- 音效播放 ---------- */
    function playCue(cue, opts) {
      if (muted) return true;                    /* 静音算已处理，不回退合成音 */
      if (!cue || VOL[cue] === undefined) return false;

      var b = buf[cue];
      if (b && ctx) {
        resumeCtx(ctx);
        var t = Number(ctx.currentTime) || 0;
        var vol = VOL[cue] || 0.6;
        var bdur = Number(b.duration) || 0;
        var clipMs = CLIP[cue] || bdur * 1000;
        var dur = bdur > 0 ? Math.min(bdur, clipMs / 1000) : clipMs / 1000;
        if (!(dur > 0)) dur = 0.2;

        var s = ctx.createBufferSource();
        if (!s) return false;
        var g = ctx.createGain();
        if (!g) return false;
        try {
          s.buffer = b;
          if (g.gain) {
            g.gain.setValueAtTime(vol, t);
            if (dur < bdur - 0.01) {
              g.gain.setValueAtTime(vol, t + Math.max(0, dur - 0.06));
              g.gain.linearRampToValueAtTime(0.0001, t + dur);
            }
          }
          if (s.connect) s.connect(g);
          if (g.connect) g.connect(out || ctx.destination);
          if (s.start) s.start(t, 0, dur);
        } catch (e) { return false; }
        stat[cue]++;
        return true;
      }

      var p = (!broken[cue] && pool[cue]) ? pool[cue] : null;
      if (p) {
        var a = p.list[p.i++ % p.list.length];
        try {
          a.currentTime = 0;
          var pr = a.play();
          if (pr && pr.catch) pr.catch(noop);
          if (p.clip) {
            var tok = a._tok = (a._tok || 0) + 1;
            timers.setTimeout(function () {
              if (a._tok === tok) { try { a.pause(); } catch (e) {} }
            }, p.clip);
          }
        } catch (e) {}
        stat[cue]++;
        return true;
      }

      stat.synth++;
      return false;
    }

    /* 播放音效：成功走素材；缺文件 / 未解码 / 无环境 → 合成音回退（无 ctx 时静默） */
    function play(cue, opts) {
      opts = opts || {};
      if (muted) return true;
      if (playCue(cue, opts)) return true;
      synth.play(ctx, out, cue, !!opts.crit, muted);
      return true;
    }

    /* ---------- BGM 通道 ---------- */
    function fadeTo(t, target, sec) {
      if (!t) return;
      if (t.timer) { timers.clearInterval(t.timer); t.timer = 0; }
      var from = t.level || 0;
      if (!sec) { t.level = target; syncEl(t); return; }
      var t0 = now(), dur = sec * 1000;
      t.timer = timers.setInterval(function () {
        var k = Math.min(1, Math.max(0, (now() - t0) / dur));
        t.level = from + (target - from) * k;
        syncEl(t);
        if (k >= 1) { timers.clearInterval(t.timer); t.timer = 0; }
      }, 40);
    }

    function startTrack(name, instant) {
      var t = M[name];
      if (!t) return;
      t.want = true;
      if (!unlocked || t.on || curMusic !== name) return;

      if (buf[name] && ctx) {
        resumeCtx(ctx);
        var s = ctx.createBufferSource();
        if (!s) return;
        s.buffer = buf[name];
        s.loop = true;
        var g = ctx.createGain();
        if (g && g.gain) {
          if (instant) {
            g.gain.value = t.vol;
          } else {
            g.gain.value = 0;
            if (g.gain.linearRampToValueAtTime) {
              g.gain.linearRampToValueAtTime(t.vol, (Number(ctx.currentTime) || 0) + BGM_FADE_IN);
            } else {
              g.gain.value = t.vol;
            }
          }
        }
        if (s.connect) s.connect(g);
        if (g && g.connect) g.connect(out || ctx.destination);
        if (s.start) s.start(0);
        t.src = s; t.gain = g; t.on = true; t.level = 1;
        return;
      }

      if (t.el && !t.broken) {
        try { t.el.currentTime = 0; } catch (e) {}
        try {
          var pr = t.el.play();
          if (pr && pr.catch) pr.catch(noop);
        } catch (e) {}
        t.on = true;
        if (instant) {
          if (t.timer) { timers.clearInterval(t.timer); t.timer = 0; }
          t.level = 1;
          syncEl(t);
        } else {
          t.level = 0;
          syncEl(t);
          fadeTo(t, 1, ELEMENT_FADE_IN);
        }
      }
    }

    function stopTrack(name, sec) {
      var t = M[name];
      if (!t) return;
      t.want = false;
      if (!t.on) return;
      t.on = false;

      if (t.src && t.gain && ctx) {
        var s = t.src, g = t.gain;
        t.src = null; t.gain = null;
        var ct = Number(ctx.currentTime) || 0;
        try {
          if (g.gain) {
            if (g.gain.cancelScheduledValues) g.gain.cancelScheduledValues(ct);
            if (g.gain.setValueAtTime) g.gain.setValueAtTime(g.gain.value, ct);
            if (g.gain.linearRampToValueAtTime) g.gain.linearRampToValueAtTime(0.0001, ct + sec);
          }
          if (s.stop) s.stop(ct + sec + 0.05);
        } catch (e) {}
        return;
      }

      if (t.el) {
        var el = t.el;
        var tok = t.tok = (t.tok || 0) + 1;
        fadeTo(t, 0, sec);
        timers.setTimeout(function () {
          if (t.tok !== tok || t.on) return;
          try { el.pause(); } catch (e) {}
        }, sec * 1000 + 80);
      }
    }

    function killTrack(t) {
      if (!t) return;
      if (t.timer) { timers.clearInterval(t.timer); t.timer = 0; }
      t.tok = (t.tok || 0) + 1;
      t.on = false;
      t.want = false;
      t.level = 0;
      if (t.src) {
        try { if (t.src.stop) t.src.stop(0); } catch (e) {}
        t.src = null; t.gain = null;
      }
      if (t.el) {
        try { t.el.pause(); } catch (e) {}
        try { t.el.currentTime = 0; } catch (e) {}
      }
      syncEl(t);
    }

    /* 常规曲 ↔ 雨爱：0.6s 交叉淡变 */
    function setMusic(name) {
      if (!M[name] || winLock) return;
      if (curMusic === name) return;
      var prev = curMusic;
      curMusic = name;
      stopTrack(prev, XFADE);
      startTrack(name);
    }

    function startWin() {
      var w = M.win;
      if (!w || !w.el || w.broken) return;
      if (w.timer) { timers.clearInterval(w.timer); w.timer = 0; }
      try { w.el.currentTime = 0; } catch (e) {}
      w.level = 0;
      syncEl(w);
      try {
        var pr = w.el.play();
        if (pr && pr.catch) pr.catch(noop);
      } catch (e) {}
      w.on = true;
      fadeTo(w, 1, XFADE);
    }

    /* 结算：旧曲 0.6s 淡出，胜利曲同时淡入从头播一遍（不循环） */
    function playWin() {
      if (winLock) return;
      winLock = true;
      stopTrack('bgm', XFADE);
      stopTrack('rain', XFADE);
      curMusic = 'win';

      var w = M.win;
      w.want = true;
      if (!w.el || w.broken) return;             /* 缺素材 / 没建好元素：静默，锁定保持 */

      if (w.el.readyState !== undefined && w.el.readyState < 2) {
        var once = function () {
          if (w.el && w.el.removeEventListener) w.el.removeEventListener('canplay', once);
          if (!winLock) return;
          startWin();
        };
        if (w.el.addEventListener) w.el.addEventListener('canplay', once);
        return;
      }
      startWin();
    }

    /* 重开：三条通道硬切，回常规曲第 0 秒（不淡入不淡出） */
    function reset() {
      killTrack(M.rain);
      killTrack(M.win);
      killTrack(M.bgm);
      curMusic = 'bgm';
      winLock = false;
      startTrack('bgm', true);
    }

    /* ---------- 解锁 ---------- */
    function onUnlockEvent() { unlock(); }

    function unlock() {
      unlocked = true;
      var c = graph();
      if (c) resumeCtx(c);
      if (!winLock) startTrack(curMusic);
      ['rain', 'win'].forEach(function (n) {
        var t = M[n];
        if (!t || t === M[curMusic] || !t.el || t.broken) return;
        if (t.el.preload === 'auto') return;
        t.el.preload = 'auto';
        try { if (t.el.load) t.el.load(); } catch (e) {}
      });
      if (win && win.removeEventListener) {
        win.removeEventListener('pointerdown', onUnlockEvent);
        win.removeEventListener('keydown', onUnlockEvent);
      }
    }

    /* ---------- 录制用：含全部混音的 MediaStream ---------- */
    function capture() {
      var c = graph();
      if (!c || !out || !c.createMediaStreamDestination) return null;
      resumeCtx(c);
      var dest;
      try { dest = c.createMediaStreamDestination(); } catch (e) { return null; }
      try { out.connect(dest); } catch (e) { return null; }

      ['bgm', 'rain', 'win'].forEach(function (n) {
        var t = M[n];
        if (!t || !t.el || t.el.__tapped) return;
        try {
          var s = c.createMediaElementSource(t.el);
          if (s && s.connect) {
            s.connect(out);
            t.el.__tapped = s;
          }
        } catch (e) { /* 跨源 / 已接管：忽略这一条 */ }
      });

      return {
        stream: dest.stream,
        stop: function () { try { out.disconnect(dest); } catch (e) {} }
      };
    }

    /* ---------- 调试状态 ---------- */
    function cueState(name) {
      if (buf[name]) return { mode: 'buffer', dur: +(Number(buf[name].duration) || 0).toFixed(2) };
      if (pool[name]) return { mode: 'element' };
      if (broken[name]) return { mode: 'missing' };
      return { mode: 'pending' };
    }

    function trackState(name) {
      var t = M[name];
      if (t.on) {
        if (name === 'win') {
          return {
            mode: 'element', level: +(t.level || 0).toFixed(2),
            at: t.el ? +(Number(t.el.currentTime) || 0).toFixed(2) : null,
            ended: t.el ? !!t.el.ended : null,
            paused: t.el ? !!t.el.paused : null
          };
        }
        if (name === 'bgm') {
          return { mode: t.src ? 'buffer-loop' : 'element-loop', level: +(t.level || 0).toFixed(2) };
        }
        var out2 = { mode: 'element-loop', level: +(t.level || 0).toFixed(2) };
        out2.dur = (t.el && isFinite(t.el.duration)) ? +(Number(t.el.duration)).toFixed(1) : null;
        return out2;
      }
      if (buf[name]) return { mode: 'buffer-ready', level: +(t.level || 0).toFixed(2) };
      if (t.el && !t.broken) {
        var o = { mode: 'element-idle', level: +(t.level || 0).toFixed(2), paused: !!t.el.paused };
        if (name === 'win') o.ready = t.el.readyState;
        return o;
      }
      if (t.broken) return { mode: 'missing', level: +(t.level || 0).toFixed(2) };
      return { mode: 'pending' };
    }

    function state() {
      var o = {};
      for (var i = 0; i < Table.SFX.length; i++) o[Table.SFX[i]] = cueState(Table.SFX[i]);
      o.music = curMusic;
      o.winLock = winLock;
      o.bgm = trackState('bgm');
      o.rain = trackState('rain');
      o.win = trackState('win');
      o.unlocked = unlocked;
      o.muted = muted;
      o.volume = volume;
      o.ctx = ctx ? ctx.state : 'none';
      o.played = {
        hit: stat.hit, skill: stat.skill, boom: stat.boom, ko: stat.ko, synth: stat.synth
      };
      return o;
    }

    /* ---------- 初始化：加载素材表 ---------- */
    for (var k in FILES) {
      /* 雨爱 / 胜利曲体积大：固定走 <audio>，不 fetch 不解码 */
      if (k === 'rain' || k === 'win') {
        useEl(k, encodeURI(dir + FILES[k]));
      } else {
        load(k, FILES[k]);
      }
    }

    /* 首次手势解锁（浏览器自动播放策略） */
    if (autoUnlock && win && win.addEventListener) {
      win.addEventListener('pointerdown', onUnlockEvent);
      win.addEventListener('keydown', onUnlockEvent);
    }

    function destroy() {
      if (win && win.removeEventListener) {
        win.removeEventListener('pointerdown', onUnlockEvent);
        win.removeEventListener('keydown', onUnlockEvent);
      }
    }

    var api = {
      play: play,
      playCue: playCue,
      setMusic: setMusic,
      playWin: playWin,
      reset: reset,
      unlock: unlock,
      capture: capture,
      state: state,
      setMuted: setMuted,
      isMuted: isMuted,
      toggleMute: toggleMute,
      setVolume: setVolume,
      getVolume: getVolume,
      isUnlocked: function () { return unlocked; },
      destroy: destroy,
      /* 给测试 / 调试用的句柄（不参与常规流程） */
      _internals: function () { return { ctx: ctx, out: out, M: M, buf: buf, pool: pool, broken: broken, synth: synth }; }
    };

    Object.defineProperty(api, 'muted', {
      get: function () { return muted; },
      set: function (v) { setMuted(v); },
      enumerable: true
    });
    Object.defineProperty(api, 'volume', {
      get: function () { return volume; },
      set: function (v) { setVolume(v); },
      enumerable: true
    });

    return api;
  }

  return { create: create };
});
