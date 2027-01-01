/* =========================================================
 * js/audio/index.js — 音频门面（模块 audio）
 * ---------------------------------------------------------
 * 组合三块：
 *   audio/table   静态表（素材 / 音量 / 阈值 / boom 技能）
 *   audio/plan    事件→音效计划表 + 血差曲状态机（纯逻辑）
 *   audio/player  Web Audio / <audio> 元素播放层
 * 对页面只暴露一个控制器：
 *   var audio = TBP.require('audio').create();
 *   audio.bind(bus);            // 订阅对局事件（damage / cast / skillFire / slam / erupt / roundOver）
 *   audio.sync(game);           // 主循环每帧喂一次（雨爱判定；roundOver 后自动不判）
 *   audio.reset();              // 重开一局：硬切回常规曲开头并清空单向锁
 *   audio.toggleMute(); setMuted(v); setVolume(0~1); unlock(); capture(); state()
 * 不写对局状态、不消耗逻辑随机；任何声音缺失都静默降级，不抛错。
 * ========================================================= */
TBP.define('audio', ['audio/table', 'audio/plan', 'audio/player'], function (Table, Plan, PlayerMod) {
  'use strict';

  function create(opt) {
    opt = opt || {};
    var player = PlayerMod.create(opt.player || opt);
    var th = opt.thresholds || {};
    var rainOn = th.rainOn !== undefined ? th.rainOn : Table.RAIN_ON;
    var rainLowHp = th.rainLowHp !== undefined ? th.rainLowHp : Table.RAIN_LOW_HP;
    var music = Plan.createMusic({ rainOn: rainOn, rainLowHp: rainLowHp });

    var offs = [];
    var bus = null;
    var defaultGame = null;
    var api;

    /* 执行一次事件映射（也供单测 / 手工触发） */
    function handle(type, payload) {
      var plan = Plan.planEvent(type, payload);
      if (!plan) return null;
      for (var i = 0; i < plan.sfx.length; i++) {
        var sfx = plan.sfx[i];
        player.play(sfx.cue, { crit: sfx.crit });
      }
      if (plan.music === 'win') {
        var tr = music.win();
        if (tr) player.playWin();
      }
      return plan;
    }

    function unbind() {
      for (var i = 0; i < offs.length; i++) {
        try { offs[i](); } catch (e) {}
      }
      offs = [];
      bus = null;
    }

    function bind(b, game) {
      unbind();
      bus = b || null;
      defaultGame = game || null;
      if (!bus) return api;
      for (var i = 0; i < Plan.EVENT_TYPES.length; i++) {
        (function (type) {
          offs.push(bus.on(type, function (p) { handle(type, p); }));
        })(Plan.EVENT_TYPES[i]);
      }
      return api;
    }

    /* 主循环每帧调用（与旧版 main.js 的 requestRain 同口径）：
       只在该局 fight 状态判；已经触发雨爱 / 已结算自动跳过 */
    function sync(game) {
      game = game || defaultGame;
      if (!game) return null;
      var tr = music.syncGame(game);
      if (tr) player.setMusic(tr.track);
      return tr;
    }

    /* 兼容旧版 TBP.Audio.requestRain(gap, minHp)：直接送归一后的血差 / 最低值 */
    function requestRain(gap, low, meta) {
      meta = meta || {};
      var tr = music.sync({
        gap: gap, low: low,
        topTeam: meta.topTeam, lowTeam: meta.lowTeam,
        time: meta.time !== undefined ? meta.time : (defaultGame && defaultGame.time) || 0
      });
      if (tr) player.setMusic(tr.track);
      return tr;
    }

    /* 兼容旧版 TBP.Audio.win()：结算换胜利曲（内部有锁，重复调无副作用） */
    function win() {
      var tr = music.win();
      if (tr) player.playWin();
      return tr;
    }

    function reset() {
      music.reset();
      player.reset();
      return api;
    }

    function state() {
      var ps = player.state();
      var ms = music.state();
      var out = {};
      for (var k in ps) out[k] = ps[k];
      out.music = ms.music;
      out.gapHot = ms.gapHot;
      out.winLock = ms.winLock;
      out.switches = ms.switches;
      out.rainWhy = ms.rainWhy;
      out.rainTeam = ms.rainTeam;
      out.rainAt = ms.rainAt;
      out.rainOn = ms.rainOn;
      out.rainLowHp = ms.rainLowHp;
      return out;
    }

    api = {
      bind: bind,
      unbind: unbind,
      handle: handle,
      sync: sync,
      requestRain: requestRain,
      win: win,
      reset: reset,
      play: function (cue, opts) { return player.play(cue, opts); },
      unlock: function () { player.unlock(); return api; },
      capture: function () { return player.capture(); },
      setMuted: function (v) { return player.setMuted(v); },
      isMuted: function () { return player.isMuted(); },
      toggleMute: function () { return player.toggleMute(); },
      setVolume: function (v) { return player.setVolume(v); },
      getVolume: function () { return player.getVolume(); },
      state: state,
      player: player,
      music: music,
      destroy: function () {
        unbind();
        if (player.destroy) player.destroy();
      }
    };

    Object.defineProperty(api, 'muted', {
      get: function () { return player.isMuted(); },
      set: function (v) { player.setMuted(v); },
      enumerable: true
    });
    Object.defineProperty(api, 'volume', {
      get: function () { return player.getVolume(); },
      set: function (v) { player.setVolume(v); },
      enumerable: true
    });
    Object.defineProperty(api, 'rainOn', {
      get: function () { return rainOn; },
      enumerable: true
    });
    Object.defineProperty(api, 'rainLowHp', {
      get: function () { return rainLowHp; },
      enumerable: true
    });

    return api;
  }

  return {
    create: create,
    table: Table,
    planEvent: Plan.planEvent,
    hpState: Plan.hpState,
    thresholds: { rainOn: Table.RAIN_ON, rainLowHp: Table.RAIN_LOW_HP }
  };
});
