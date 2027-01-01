/* =========================================================
 * js/core/match-descriptor.js — 对阵描述（模块 core/match-descriptor）
 * ---------------------------------------------------------
 * 与引擎无关的一局描述，所有页面 / 录制 / 视频 / 模拟共用：
 *   { teams: [['reimu','sakuya'], ['marisa','remilia']], muts: ['hp_double'], seed: 123, mode: 'fight' }
 *
 * 链接格式（新）：
 *   ?t=reimu,sakuya|marisa,remilia&mut=hp_double&seed=123&mode=fight
 * 兼容旧格式：
 *   ?p1=reimu,sakuya&p2=marisa,remilia
 *
 * 说明：
 *   · 本模块只做「字符串 ↔ 结构」的解析与规范化，不校验角色 / 异变 id 是否存在。
 *   · 不再有「2v2 总闸」：队伍数、每队人数完全由描述决定（页面层自行决定给用户选几队）。
 *   · muts 去重保序；teams 保持顺序、去掉空队；超出上限记入 errors 并截断。
 * ========================================================= */
TBP.define('core/match-descriptor', function () {
  'use strict';

  var LIMITS = { teams: 8, perTeam: 8, muts: 16 };
  var MODES = { move: true, skill: true, fight: true };

  function decode(v) {
    var s = String(v);
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  /* 在原始 query 里取值（不把 '+' 当空格：链接里 '+' 是分隔符） */
  function rawParam(search, key) {
    var m = new RegExp('[?&]' + key + '=([^&]*)').exec(String(search || ''));
    return m ? m[1] : null;
  }

  function splitList(decoded) {
    return String(decoded).split(/[,+]/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length > 0; });
  }

  function uniq(arr) {
    var seen = Object.create(null), out = [];
    for (var i = 0; i < arr.length; i++) {
      if (seen[arr[i]]) continue;
      seen[arr[i]] = true;
      out.push(arr[i]);
    }
    return out;
  }

  function empty() {
    return { teams: [], muts: [], seed: null, mode: null, errors: [] };
  }

  /* 解析链接。永远返回结构完整的对象，问题收集在 errors 里（不抛错） */
  function parseQuery(search) {
    var d = empty();

    /* --- 队伍：t= 优先，其次 p1/p2 --- */
    var tRaw = rawParam(search, 't');
    if (tRaw !== null) {
      d.teams = decode(tRaw).split('|').map(splitList).filter(function (g) { return g.length; });
    } else {
      var p1 = rawParam(search, 'p1'), p2 = rawParam(search, 'p2');
      if (p1 !== null && p2 !== null) {
        d.teams = [splitList(decode(p1)), splitList(decode(p2))].filter(function (g) { return g.length; });
      }
    }

    /* --- 异变 --- */
    var mRaw = rawParam(search, 'mut');
    if (mRaw !== null) d.muts = uniq(splitList(decode(mRaw)));

    /* --- 种子 --- */
    var sRaw = rawParam(search, 'seed');
    if (sRaw !== null && sRaw !== '') {
      if (/^\d+$/.test(sRaw)) d.seed = Number(sRaw) >>> 0;
      else d.errors.push('seed 不是非负整数: ' + sRaw);
    }

    /* --- 模式 --- */
    var mdRaw = rawParam(search, 'mode');
    if (mdRaw !== null && mdRaw !== '') {
      var md = decode(mdRaw);
      if (MODES[md]) d.mode = md;
      else d.errors.push('未知 mode: ' + md + '（可用 move / skill / fight）');
    }

    return normalize(d, d.errors);
  }

  /* 规范化：拷贝、去空队、去重 muts、执行上限截断；把问题追加进 errors */
  function normalize(input, carryErrors) {
    input = input || {};
    var errors = carryErrors ? carryErrors.slice() : [];

    var teams = [];
    var srcTeams = Array.isArray(input.teams) ? input.teams : [];
    if (srcTeams.length > LIMITS.teams) errors.push('队伍数超过上限 ' + LIMITS.teams + '，已截断');
    srcTeams.slice(0, LIMITS.teams).forEach(function (t, ti) {
      var arr = Array.isArray(t) ? t : (t == null || t === '' ? [] : [t]);
      var ids = [];
      for (var i = 0; i < arr.length; i++) {
        var id = String(arr[i] == null ? '' : arr[i]).trim();
        if (id) ids.push(id);
      }
      if (ids.length > LIMITS.perTeam) {
        errors.push('第 ' + (ti + 1) + ' 队人数超过上限 ' + LIMITS.perTeam + '，已截断');
        ids = ids.slice(0, LIMITS.perTeam);
      }
      if (ids.length) teams.push(ids);
    });

    var muts = uniq((Array.isArray(input.muts) ? input.muts : []).map(function (m) {
      return String(m == null ? '' : m).trim();
    }).filter(Boolean));
    if (muts.length > LIMITS.muts) {
      errors.push('异变数超过上限 ' + LIMITS.muts + '，已截断');
      muts = muts.slice(0, LIMITS.muts);
    }

    var seed = null;
    if (input.seed !== null && input.seed !== undefined && input.seed !== '') {
      var n = Number(input.seed);
      if (isFinite(n) && n >= 0) seed = Math.floor(n) >>> 0;
      else errors.push('seed 不是非负整数: ' + input.seed);
    }

    var mode = null;
    if (input.mode !== null && input.mode !== undefined && input.mode !== '') {
      if (MODES[input.mode]) mode = input.mode;
      else errors.push('未知 mode: ' + input.mode + '（可用 move / skill / fight）');
    }

    return { teams: teams, muts: muts, seed: seed, mode: mode, errors: errors };
  }

  /* 序列化回链接（不带前导 &，空描述返回空串） */
  function toQuery(desc) {
    var d = normalize(desc);
    var parts = [];
    if (d.teams.length) {
      parts.push('t=' + d.teams.map(function (t) {
        return t.map(encodeURIComponent).join(',');
      }).join('|'));
    }
    if (d.muts.length) parts.push('mut=' + d.muts.map(encodeURIComponent).join(','));
    if (d.seed !== null) parts.push('seed=' + d.seed);
    if (d.mode) parts.push('mode=' + d.mode);
    return parts.length ? '?' + parts.join('&') : '';
  }

  /* 人读的赛制名：3 队 × 2 人 => "3v2"；人数不齐时 "2v1" 这种逐队写 */
  function formatLabel(desc) {
    var d = normalize(desc);
    if (!d.teams.length) return '-';
    var sizes = d.teams.map(function (t) { return t.length; });
    var same = sizes.every(function (n) { return n === sizes[0]; });
    if (same && sizes.length > 2) return sizes.length + '队×' + sizes[0] + '人';
    return sizes.join('v');
  }

  return {
    LIMITS: LIMITS,
    MODES: MODES,
    parseQuery: parseQuery,
    normalize: normalize,
    toQuery: toQuery,
    formatLabel: formatLabel
  };
});
