/* =========================================================
 * js/audio/timeline.js — 离线音轨时间轴（模块 audio/timeline）
 * ---------------------------------------------------------
 * 给视频导出用的确定性音轨事件表：不碰 Audio / DOM / 系统时钟 / 逻辑随机。
 *
 * 用法（视频导出逐帧跑局时）：
 *   var rec = Timeline.createRecorder();
 *   rec.bind(bus);                  // 与实时对局同一份事件总线
 *   ... 每帧 game.step(STEP) 之后：
 *   rec.sync(game);                 // 用 game.time / 血量推进雨爱判定
 *   ... 结束时：
 *   var track = rec.finish(durationMs);   // 纯数据，可 JSON 序列化
 *
 * 输出结构：
 *   {
 *     version: 1,
 *     engineVersion: '2.0.0',
 *     stepMs: 1000/60,
 *     durationMs: 对局时长（ms）,
 *     events: [
 *       { seq, t, kind:'music', track:'bgm',  action:'start' },
 *       { seq, t, kind:'sfx',   cue:'hit', crit:false },
 *       { seq, t, kind:'music', track:'rain', action:'switch', reason:'gap'|'lowhp', team },
 *       { seq, t, kind:'sfx',   cue:'ko' },
 *       { seq, t, kind:'music', track:'win',  action:'win' }
 *     ],
 *     assets: { dir, files, vol, clip, xfade }   // 离线混音所需素材表（与实时一致）
 *   }
 * 时间 t 一律是 game.time（ms），同一帧内按 seq 保序；离线渲染直接按 t/1000 排程：
 *   · sfx cue 走 decode 后的 buffer，缺文件按 synth.tonesFor(cue, crit) 合成或静音；
 *   · music switch bgm→rain / win 按 xfade 做交叉淡变，重复的 win 只认第一条。
 * ========================================================= */
TBP.define('audio/timeline', ['core/config', 'audio/table', 'audio/plan'], function (C, Table, Plan) {
  'use strict';

  var VERSION = 1;

  function copy(o) {
    var out = {};
    Object.keys(o).forEach(function (k) { out[k] = o[k]; });
    return out;
  }

  function createRecorder(opt) {
    opt = opt || {};
    var music = Plan.createMusic(opt);
    var events = [];
    var seq = 0;
    var durationMs = 0;
    var lastTime = 0;
    var offs = [];
    var api;

    function emit(ev) {
      /* seq 放最前，保证 JSON 键序稳定（深比较 / 序列化可复现） */
      var o = { seq: seq++ };
      for (var k in ev) o[k] = ev[k];
      events.push(o);
      return o;
    }

    function initTrack() {
      emit({ t: 0, kind: 'music', track: 'bgm', action: 'start' });
    }
    initTrack();

    function eventTime(payload) {
      var g = payload && payload.game;
      var t = (g && typeof g.time === 'number') ? g.time : lastTime;
      if (t > durationMs) durationMs = t;
      return t;
    }

    function recordEvent(type, payload) {
      var p = payload || {};
      var t = eventTime(p);
      var plan = Plan.planEvent(type, p);
      if (!plan) return;
      var i;
      for (i = 0; i < plan.sfx.length; i++) {
        var sfx = plan.sfx[i];
        var ev = { t: t, kind: 'sfx', cue: sfx.cue };
        if (sfx.cue === 'hit') ev.crit = !!sfx.crit;
        emit(ev);
      }
      if (plan.music === 'win') {
        var tr = music.win();
        if (tr) emit({ t: t, kind: 'music', track: 'win', action: 'win' });
      }
    }

    function unbind() {
      for (var i = 0; i < offs.length; i++) {
        try { offs[i](); } catch (e) {}
      }
      offs = [];
    }

    function bind(bus) {
      unbind();
      if (!bus) return api;
      for (var i = 0; i < Plan.EVENT_TYPES.length; i++) {
        (function (type) {
          offs.push(bus.on(type, function (p) { recordEvent(type, p); }));
        })(Plan.EVENT_TYPES[i]);
      }
      return api;
    }

    /* 每步（或每帧）调用：更新时长 + 推进雨爱状态机（己方记录，不依赖外部状态） */
    function sync(game) {
      if (!game) return null;
      if (typeof game.time === 'number') {
        lastTime = game.time;
        if (game.time > durationMs) durationMs = game.time;
      }
      var tr = music.syncGame(game);
      if (tr) {
        emit({
          t: game.time, kind: 'music', track: tr.track,
          action: 'switch', reason: tr.reason, team: tr.team
        });
      }
      return tr;
    }

    function reset() {
      events.length = 0;
      seq = 0;
      durationMs = 0;
      lastTime = 0;
      music.reset();
      initTrack();
      return api;
    }

    /* 结束：返回纯数据时间轴（拷贝，调用方改写不影响内部） */
    function finish(msOverride) {
      if (typeof msOverride === 'number' && isFinite(msOverride)) {
        durationMs = Math.max(durationMs, msOverride);
      }
      var outEvents = events.map(function (e) { return copy(e); });
      return {
        version: VERSION,
        engineVersion: C.engineVersion,
        stepMs: C.stepMs,
        durationMs: durationMs,
        events: outEvents,
        assets: {
          dir: Table.DIR,
          files: copy(Table.FILES),
          vol: copy(Table.VOL),
          clip: copy(Table.CLIP),
          xfade: Table.XFADE
        }
      };
    }

    function state() {
      var ms = music.state();
      return {
        bound: offs.length > 0,
        events: events.length,
        durationMs: durationMs,
        music: ms.music,
        gapHot: ms.gapHot,
        winLock: ms.winLock,
        switches: ms.switches,
        rainWhy: ms.rainWhy,
        rainTeam: ms.rainTeam,
        rainAt: ms.rainAt
      };
    }

    api = {
      bind: bind,
      unbind: unbind,
      sync: sync,
      reset: reset,
      finish: finish,
      state: state
    };
    return api;
  }

  return {
    VERSION: VERSION,
    createRecorder: createRecorder
  };
});
