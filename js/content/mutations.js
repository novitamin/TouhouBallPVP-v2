/* =========================================================
 * js/content/mutations.js — 异变数据接入（模块 content/mutations）
 * ---------------------------------------------------------
 * 数据源：js/data/mutations-data.js（window.MUTATIONS / window.MUT_LAYER_LABEL）。
 * 本模块只做读取、校验与抽卡约束（同组互斥 / excludes 死牌）：
 *   · UI（setup 页）用它列卡片、随机抽异变
 *   · 引擎消费异变在 P3 接入；这里不执行任何效果
 * 随机走传入的 rand 函数（默认 Math.random）—— 选人属于 UI 层，不消耗对局逻辑随机。
 * ========================================================= */
TBP.define('content/mutations', function () {
  'use strict';

  var RAW = (typeof window !== 'undefined' && Array.isArray(window.MUTATIONS)) ? window.MUTATIONS : [];
  var LAYER_LABEL = (typeof window !== 'undefined' && window.MUT_LAYER_LABEL) || { A: '装配期', B: '对局中', C: '场上事件' };
  var ID_RE = /^[a-z0-9_]+$/;
  var LAYERS = { A: true, B: true, C: true };

  var list = [];
  var byId = Object.create(null);
  var ids = [];
  var issues = [];

  RAW.forEach(function (raw, i) {
    var p = 'MUTATIONS[' + i + ']';
    if (!raw || typeof raw !== 'object') { issues.push({ path: p, message: '异变项必须是对象' }); return; }
    if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) { issues.push({ path: p + '.id', message: 'id 只能包含小写字母 / 数字 / 下划线' }); return; }
    if (byId[raw.id]) { issues.push({ path: p + '.id', message: '重复的异变 id: ' + raw.id }); return; }
    if (typeof raw.name !== 'string' || !raw.name.trim()) issues.push({ path: p + '.name', message: '缺少 name' });
    if (!LAYERS[raw.layer]) issues.push({ path: p + '.layer', message: 'layer 只能是 A / B / C' });
    if (raw.excludes !== undefined && !Array.isArray(raw.excludes)) issues.push({ path: p + '.excludes', message: 'excludes 必须是数组（可留空）' });

    var m = {
      id: raw.id,
      name: String(raw.name || raw.id),
      layer: LAYERS[raw.layer] ? raw.layer : 'A',
      group: raw.group ? String(raw.group) : '',
      excludes: Array.isArray(raw.excludes) ? raw.excludes.slice() : [],
      tag: raw.tag ? String(raw.tag) : '异变',
      desc: raw.desc ? String(raw.desc) : '',
      note: raw.note ? String(raw.note) : ''
    };
    list.push(m);
    byId[m.id] = m;
    ids.push(m.id);
  });

  function get(id) { return (typeof id === 'string' && byId[id]) ? byId[id] : null; }
  function has(id) { return !!get(id); }

  function layerLabel(layer) { return LAYER_LABEL[layer] || String(layer || ''); }

  /* 两张异变是否冲突（同 id / 同组 / 任一方 excludes 另一方） */
  function conflict(a, b) {
    a = typeof a === 'string' ? get(a) : a;
    b = typeof b === 'string' ? get(b) : b;
    if (!a || !b) return false;
    if (a.id === b.id) return true;
    if (a.group && a.group === b.group) return true;
    if (a.excludes.indexOf(b.id) >= 0) return true;
    if (b.excludes.indexOf(a.id) >= 0) return true;
    return false;
  }

  /* 随机抽 n 个与 base 不冲突的异变；抽不满时允许兜底重复（数量少、极端情况才发生） */
  function roll(n, baseIds, rand) {
    n = Math.max(0, Number(n) | 0);
    rand = typeof rand === 'function' ? rand : Math.random;
    var used = [];
    (baseIds || []).forEach(function (id) {
      var m = get(id);
      if (m && !used.some(function (u) { return u.id === m.id; })) used.push(m);
    });
    var out = [];
    var pool = list.filter(function (m) {
      return !used.some(function (u) { return conflict(u, m); });
    });
    while (out.length < n && pool.length) {
      var pick = pool[Math.floor(rand() * pool.length) % pool.length];
      out.push(pick.id);
      used.push(pick);
      pool = pool.filter(function (m) { return !conflict(pick, m); });
    }
    var guard = 0;
    while (out.length < n && list.length && guard++ < n * 4) {
      out.push(list[Math.floor(rand() * list.length) % list.length].id);
    }
    return out;
  }

  return {
    list: function () {
      return list.map(function (m) {
        return { id: m.id, name: m.name, layer: m.layer, group: m.group, excludes: m.excludes.slice(), tag: m.tag, desc: m.desc, note: m.note };
      });
    },
    ids: function () { return ids.slice(); },
    count: function () { return list.length; },
    get: get,
    has: has,
    layerLabel: layerLabel,
    conflict: conflict,
    roll: roll,
    issues: function () { return issues.slice(); },
    valid: function () { return issues.length === 0; }
  };
});
