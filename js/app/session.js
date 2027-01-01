/* =========================================================
 * js/app/session.js — 选人草稿会话（模块 app/session）
 * ---------------------------------------------------------
 * 多页面壳下，主界面 → 选人 → 对局 靠一份「草稿」串起来：
 *   { mode, teams, size, grid(4×4 角色 id), mutCount, muts, seed }
 * · grid 永远保存 4×4 满格矩阵：缩小赛制后再改回来，原来选的人还在。
 * · 持久化到 localStorage（键 tbp.v2.draft），刷新 / 回到 setup 不丢；
 *   浏览器 / Node 沙箱没有 localStorage 时安全降级为内存对象。
 * · 对局链接一律由 toPlayQuery() 从草稿生成，play 页只认链接，
 *   因此「分享链接」「固定种子重开」「视频导出」都是同一份描述。
 * 本模块只做状态与描述转换，不碰 DOM、不执行对局逻辑。
 * ========================================================= */
TBP.define('app/session',
['core/match-descriptor', 'content/characters', 'content/mutations', 'content/modes'],
function (MD, Chars, Mutations, Modes) {
  'use strict';

  var KEY = 'tbp.v2.draft';
  var MAX_TEAMS = 4;
  var MAX_SIZE = 4;
  var memory = null;                   /* 没有 localStorage 时的内存兜底 */

  function storage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (e) {}
    return null;
  }

  function readRaw() {
    var s = storage();
    if (!s) return memory;
    try { return JSON.parse(s.getItem(KEY) || 'null'); } catch (e) { return null; }
  }

  function save(draft) {
    var copy = JSON.parse(JSON.stringify(draft || {}));
    var s = storage();
    if (!s) { memory = copy; return true; }
    try { s.setItem(KEY, JSON.stringify(copy)); return true; } catch (e) { return false; }
  }

  function emptyGrid() {
    var g = [];
    for (var t = 0; t < MAX_TEAMS; t++) g.push([null, null, null, null]);
    return g;
  }

  /* 默认角色顺序：灵梦 / 魔理沙 优先，其余按 id 补足 */
  function defaultIds() {
    var pref = ['reimu', 'marisa', 'sakuya', 'remilia', 'youmu', 'sanae', 'alice', 'yuyuko'];
    var out = pref.filter(function (id) { return Chars.has(id); });
    Chars.ids().forEach(function (id) { if (out.indexOf(id) < 0) out.push(id); });
    return out;
  }

  function nearestOption(options, v, fallback) {
    if (!Array.isArray(options) || !options.length) return fallback || 1;
    v = Number(v);
    if (!isFinite(v)) return fallback !== undefined ? fallback : options[0];
    var best = options[0], bd = Infinity;
    options.forEach(function (o) {
      var d = Math.abs(o - v);
      if (d < bd) { bd = d; best = o; }
    });
    return best;
  }

  function normGrid(raw) {
    var g = [];
    for (var t = 0; t < MAX_TEAMS; t++) {
      var row = [];
      for (var m = 0; m < MAX_SIZE; m++) {
        var c = raw && raw[t] && raw[t][m];
        row.push(typeof c === 'string' && Chars.has(c) ? c : null);
      }
      g.push(row);
    }
    return g;
  }

  /* 可见格子里空着的补默认角色（优先没被用过的） */
  function fillMissing(draft) {
    var defs = defaultIds();
    if (!defs.length) return draft;
    var used = {};
    var t, m;
    for (t = 0; t < draft.teams; t++) {
      for (m = 0; m < draft.size; m++) {
        if (draft.grid[t][m]) used[draft.grid[t][m]] = true;
      }
    }
    for (t = 0; t < draft.teams; t++) {
      for (m = 0; m < draft.size; m++) {
        if (draft.grid[t][m]) continue;
        var pick = defs.find(function (id) { return !used[id]; }) || defs[(t * draft.size + m) % defs.length];
        draft.grid[t][m] = pick;
        used[pick] = true;
      }
    }
    return draft;
  }

  /* 异变数量与已选列表对齐：多了截断、少了随机补（rand 可注入便于测试） */
  function fitMuts(draft, rand) {
    var def = Modes.get(draft.mode) || Modes.get(Modes.defaultId);
    var mm = def.muts || { min: 0, max: 0, def: 0 };
    var count = Number(draft.mutCount);
    if (!isFinite(count)) count = mm.def;
    draft.mutCount = Math.max(mm.min, Math.min(mm.max, Math.round(count)));

    var ms = [];
    (Array.isArray(draft.muts) ? draft.muts : []).forEach(function (id) {
      if (Mutations.has(id) && ms.indexOf(id) < 0) ms.push(id);
    });
    ms = ms.slice(0, draft.mutCount);
    if (ms.length < draft.mutCount) {
      ms = ms.concat(Mutations.roll(draft.mutCount - ms.length, ms, rand));
    }
    draft.muts = ms.slice(0, draft.mutCount);
    return draft;
  }

  /* 任何来源的草稿（localStorage / URL / 手改）都先过这里：合规模板、补齐、截断 */
  function sanitize(raw) {
    raw = raw || {};
    var modeId = (typeof raw.mode === 'string' && Modes.has(raw.mode) && Modes.get(raw.mode).available !== false)
      ? raw.mode : Modes.defaultId;
    var def = Modes.get(modeId);
    var draft = {
      mode: modeId,
      teams: nearestOption(def.teamOptions, raw.teams, def.defaultTeams),
      size: nearestOption(def.sizeOptions, raw.size, def.defaultSize),
      grid: normGrid(raw.grid),
      mutCount: raw.mutCount === undefined ? ((def.muts && def.muts.def) || 0) : raw.mutCount,
      muts: Array.isArray(raw.muts) ? raw.muts : [],
      seed: null
    };
    fillMissing(draft);
    fitMuts(draft, function () { return 0; });

    if (raw.seed !== null && raw.seed !== undefined && raw.seed !== '') {
      var n = Number(raw.seed);
      if (isFinite(n) && n >= 0) draft.seed = Math.floor(n) >>> 0;
    }
    return draft;
  }

  function blank(modeDef) {
    modeDef = modeDef || Modes.get(Modes.defaultId);
    return sanitize({
      mode: modeDef.id,
      teams: modeDef.defaultTeams,
      size: modeDef.defaultSize,
      grid: emptyGrid(),
      mutCount: modeDef.muts ? modeDef.muts.def : 0,
      muts: [],
      seed: null
    });
  }

  /* 把链接里的 ?t= 变成草稿（setup.html?mode=custom&t=... 分享用） */
  function fromDescriptor(desc, modeDef) {
    modeDef = modeDef || Modes.get(Modes.defaultId);
    var grid = emptyGrid();
    var teams = 2, size = 1;
    (desc.teams || []).forEach(function (ids, t) {
      if (t >= MAX_TEAMS) return;
      (ids || []).forEach(function (id, m) {
        if (m >= MAX_SIZE) return;
        grid[t][m] = id;
        if (m + 1 > size) size = m + 1;
      });
      if (t + 1 > teams) teams = t + 1;
    });
    var muts = (desc.muts || []).slice();
    return sanitize({
      mode: modeDef.id,
      teams: teams,
      size: size,
      grid: grid,
      mutCount: Math.max(muts.length, (modeDef.muts && modeDef.muts.min) || 0),
      muts: muts,
      seed: desc.seed
    });
  }

  /* 草稿 → 规范化对局描述（只含可见格子、有效角色） */
  function toDescriptor(draft) {
    draft = sanitize(draft);
    var teams = [];
    for (var t = 0; t < draft.teams; t++) {
      var ids = [];
      for (var m = 0; m < draft.size; m++) {
        var id = draft.grid[t][m];
        if (id && Chars.has(id)) ids.push(id);
      }
      if (ids.length) teams.push(ids);
    }
    var muts = draft.mutCount > 0 ? draft.muts.slice(0, draft.mutCount) : [];
    return MD.normalize({ teams: teams, muts: muts, seed: draft.seed, mode: 'fight' });
  }

  /* 草稿 → 对局页 query（?t=...&mut=...&seed=...；mode 为默认 fight 时省略） */
  function toPlayQuery(draft) {
    var d = toDescriptor(draft);
    return MD.toQuery({ teams: d.teams, muts: d.muts, seed: d.seed, mode: null });
  }

  function load() {
    return sanitize(readRaw() || {});
  }

  /* 已存草稿；没有则不新建（给 play 页决定“是否有草稿可回退”） */
  function current() {
    var raw = readRaw();
    return raw && typeof raw === 'object' ? sanitize(raw) : null;
  }

  /* setup 页入口：按模式取草稿（URL 队伍 > 同模式上次草稿 > 新建默认草稿） */
  function open(modeId, search) {
    var asked = typeof modeId === 'string' ? modeId : '';
    var m = (asked && Modes.has(asked) && Modes.get(asked).available !== false) ? Modes.get(asked) : null;
    var fellBack = !!asked && (!m || m.id !== asked);
    if (!m) m = Modes.get(Modes.defaultId);

    var q = search ? MD.parseQuery(search) : null;
    var hasQueryConfig = !!(q && (q.teams.length || q.muts.length || (q.seed !== null && q.seed !== undefined)));
    var draft;
    if (hasQueryConfig) {
      draft = fromDescriptor(q, m);
    } else {
      var raw = readRaw();
      if (raw && raw.mode === m.id) {
        draft = sanitize(raw);
      } else {
        draft = blank(m);
        if (m.fill === 'random') rollAll(draft);
      }
    }
    save(draft);
    return { mode: m, draft: draft, errors: q ? q.errors.slice() : [], fellBack: fellBack };
  }

  /* 恢复默认（random 模式直接给一局随机结果） */
  function reset(modeDef) {
    modeDef = modeDef || Modes.get(Modes.defaultId);
    var draft = blank(modeDef);
    if (modeDef.fill === 'random') rollAll(draft);
    return draft;
  }

  function randomFrom(pool) {
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length) % pool.length];
  }

  /* 重抽一格：尽量避开其它可见格已选的角色（全场去重，池子空了再允许重复） */
  function rollCell(draft, t, m) {
    var all = Chars.ids();
    var used = [];
    for (var tt = 0; tt < draft.teams; tt++) {
      for (var mm = 0; mm < draft.size; mm++) {
        var id = draft.grid[tt][mm];
        if (id && used.indexOf(id) < 0) used.push(id);   /* 包含本格当前值：重抽尽量换一个 */
      }
    }
    var pool = all.filter(function (id) { return used.indexOf(id) < 0; });
    if (!pool.length) pool = all;
    var pick = randomFrom(pool);
    if (pick) draft.grid[t][m] = pick;
    return pick;
  }

  /* 全部重抽：阵容逐格去重 + 异变按数量重抽 */
  function rollAll(draft) {
    var all = Chars.ids();
    var used = [];
    for (var t = 0; t < draft.teams; t++) {
      for (var m = 0; m < draft.size; m++) {
        var pool = all.filter(function (id) { return used.indexOf(id) < 0; });
        if (!pool.length) pool = all;
        var pick = randomFrom(pool);
        draft.grid[t][m] = pick;
        if (pick) used.push(pick);
      }
    }
    if (draft.mutCount > 0) draft.muts = Mutations.roll(draft.mutCount, []);
    return draft;
  }

  function rollMuts(draft) {
    draft.muts = draft.mutCount > 0 ? Mutations.roll(draft.mutCount, []) : [];
    return draft;
  }

  return {
    KEY: KEY,
    MAX_TEAMS: MAX_TEAMS,
    MAX_SIZE: MAX_SIZE,
    load: load,
    save: save,
    current: current,
    open: open,
    blank: blank,
    reset: reset,
    sanitize: sanitize,
    fitMuts: fitMuts,
    fromDescriptor: fromDescriptor,
    toDescriptor: toDescriptor,
    toPlayQuery: toPlayQuery,
    rollCell: rollCell,
    rollAll: rollAll,
    rollMuts: rollMuts,
    defaultIds: defaultIds
  };
});
