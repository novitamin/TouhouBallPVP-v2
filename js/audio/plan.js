/* =========================================================
 * js/audio/plan.js — 事件→音效计划表 + BGM 状态机（模块 audio/plan）
 * ---------------------------------------------------------
 * 纯逻辑，不碰 Audio / DOM / 定时器，可在 Node 里单测。
 *
 * 一、事件映射（对齐旧版 Sfx / audio.js 口径）
 *   damage   → hit（crit 时用暴击音）      旧版 applyDamage 命中即 Sfx.hit
 *   cast     → skill                       旧版 castSkill 起手 Sfx.skill
 *   skillFire→ boom（仅 BOOM_SKILLS）      旧版魔炮等技能手动 Sfx.boom
 *   slam     → boom                        旧版凯风快晴落地砸击
 *   erupt    → boom                        旧版火柱喷发
 *   roundOver→ ko + 音乐切 win             旧版收局 Sfx.ko + Audio.win()
 *   attack / death 不单独出声（旧版没有出拳 / 阵亡音，收局才 ko）
 *
 * 二、血差 / 低血触发雨爱（多队口径：按各队满血占比归一 ×1000）
 *   teamScore = 队内真身当前总血 / 队内真身满血上限 × 1000（分身不计；死人保留在分母）
 *   gap = 最高队 - 最低队；low = 最低队
 *   2 队等人数 / 等血量时与原版 main.js 的 teamScale 公式逐值等价：
 *     1v1：score = 当前血量；2v2：score = 队总血 / 2；血厚如山：血量 / 2。
 *   触发条件：gap >= 150 或 low < 500（先判 gap），触发后单向锁，重开才清。
 *   触发时记录 rainWhy（'gap' | 'lowhp'）、rainTeam（领先方 / 最低方）、rainAt（ms）。
 * ========================================================= */
TBP.define('audio/plan', ['audio/table'], function (Table) {
  'use strict';

  /* 音效计划关心的引擎事件（订阅清单与时间轴共用） */
  var EVENT_TYPES = ['damage', 'cast', 'skillFire', 'slam', 'erupt', 'roundOver'];

  /* 事件 → { sfx: [{ cue, crit? }], music: null | 'win' } */
  function planEvent(type, payload) {
    var p = payload || {};
    var out = { sfx: [], music: null };
    switch (type) {
      case 'damage':
        out.sfx.push({ cue: 'hit', crit: !!p.crit });
        break;
      case 'cast':
        out.sfx.push({ cue: 'skill' });
        break;
      case 'skillFire': {
        var id = p.skill && p.skill.id;
        if (id && Table.BOOM_SKILLS[id]) out.sfx.push({ cue: 'boom' });
        break;
      }
      case 'slam':
      case 'erupt':
        out.sfx.push({ cue: 'boom' });
        break;
      case 'roundOver':
        out.sfx.push({ cue: 'ko' });
        out.music = 'win';
        break;
      default:
        break;
    }
    return out;
  }

  /* 各队血量归一状态（纯函数，只读 game，不改任何字段） */
  function hpState(game) {
    var units = (game && game.units) || [];
    var n = (game && game.teams && game.teams.length) ? game.teams.length : 0;
    var i, u;

    for (i = 0; i < units.length; i++) {
      u = units[i];
      if (u.team !== undefined && u.team + 1 > n) n = u.team + 1;
    }

    var sums = [], maxes = [];
    for (i = 0; i < n; i++) { sums.push(0); maxes.push(0); }

    for (i = 0; i < units.length; i++) {
      u = units[i];
      /* 分身 / 镜像（def.clone）不计入血量判定（与旧版 hpSide 一致） */
      if (u.def && u.def.clone) continue;
      var t = u.team;
      if (t === undefined || t < 0) continue;
      if (sums[t] === undefined) { sums[t] = 0; maxes[t] = 0; }
      sums[t] += Math.max(0, Number(u.hp) || 0);
      var mx = u.hpMax !== undefined ? u.hpMax : (u.def && u.def.hp);
      maxes[t] += Math.max(0, Number(mx) || 0);
    }

    var scores = [];
    var teams = [];
    for (i = 0; i < n; i++) {
      var score = maxes[i] > 0 ? (sums[i] / maxes[i]) * Table.HP_SCALE : 0;
      scores.push(score);
      teams.push({ hp: sums[i], hpMax: maxes[i], score: score });
    }

    var gap = 0, low = Infinity, topTeam = -1, lowTeam = -1;
    if (scores.length) {
      var hi = scores[0], lo = scores[0];
      topTeam = 0; lowTeam = 0;
      for (i = 1; i < scores.length; i++) {
        if (scores[i] > hi) { hi = scores[i]; topTeam = i; }
        if (scores[i] < lo) { lo = scores[i]; lowTeam = i; }
      }
      gap = hi - lo;
      low = lo;
    }

    return { scores: scores, teams: teams, gap: gap, low: low, topTeam: topTeam, lowTeam: lowTeam };
  }

  /* BGM 状态机：bgm → rain（单向锁）→ win（结算锁）；reset 全部清零回 bgm */
  function createMusic(opt) {
    opt = opt || {};
    var rainOn = opt.rainOn !== undefined ? opt.rainOn : Table.RAIN_ON;
    var rainLow = opt.rainLowHp !== undefined ? opt.rainLowHp : Table.RAIN_LOW_HP;

    function fresh() {
      return {
        music: 'bgm', gapHot: false, winLock: false, switches: 0,
        rainWhy: null, rainTeam: null, rainAt: null
      };
    }
    var st = fresh();

    function state() {
      return {
        music: st.music,
        gapHot: st.gapHot,
        winLock: st.winLock,
        switches: st.switches,
        rainWhy: st.rainWhy,
        rainTeam: st.rainTeam,
        rainAt: st.rainAt,
        rainOn: rainOn,
        rainLowHp: rainLow
      };
    }

    /* 输入归一后的血差 / 最低值；返回 null 或切歌描述 */
    function sync(m) {
      m = m || {};
      if (st.gapHot || st.winLock) return null;
      var gap = Number(m.gap) || 0;
      var low = m.low === undefined || m.low === null ? Infinity : Number(m.low);
      var gapHit = gap >= rainOn;
      var lowHit = low < rainLow;
      if (!gapHit && !lowHit) return null;

      st.gapHot = true;
      st.music = 'rain';
      st.switches++;
      if (gapHit) {
        st.rainWhy = 'gap';
        st.rainTeam = m.topTeam !== undefined ? m.topTeam : null;
      } else {
        st.rainWhy = 'lowhp';
        st.rainTeam = m.lowTeam !== undefined ? m.lowTeam : null;
      }
      st.rainAt = m.time !== undefined ? m.time : 0;
      return {
        type: 'music', track: 'rain', reason: st.rainWhy,
        team: st.rainTeam, at: st.rainAt, switches: st.switches
      };
    }

    /* 直接从对局读血量（对局已结束不判，结算由 roundOver 事件驱动） */
    function syncGame(game) {
      if (!game || game.state === 'over') return null;
      if (st.gapHot || st.winLock) return null;
      var hs = hpState(game);
      if (!hs.scores.length) return null;
      return sync({
        gap: hs.gap, low: hs.low,
        topTeam: hs.topTeam, lowTeam: hs.lowTeam,
        time: game.time
      });
    }

    function win() {
      if (st.winLock) return null;
      st.winLock = true;
      st.music = 'win';
      return { type: 'music', track: 'win', action: 'win', switches: st.switches };
    }

    function reset() {
      st = fresh();
      return { type: 'music', track: 'bgm', action: 'reset', instant: true, switches: 0 };
    }

    return {
      sync: sync,
      syncGame: syncGame,
      win: win,
      reset: reset,
      state: state
    };
  }

  return {
    EVENT_TYPES: EVENT_TYPES,
    planEvent: planEvent,
    hpState: hpState,
    createMusic: createMusic
  };
});
