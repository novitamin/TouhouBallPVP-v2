/* =========================================================
 * js/content/codex.js — 图鉴展示数据（模块 content/codex，纯函数）
 * ---------------------------------------------------------
 * 把 content/characters（数值）与 content/skill-schema（名称 / 描述 /
 * 字段标签 / 默认值）拼成图鉴页面直接可用的展示数据：
 *   · buildEntries()    角色条目数组（含技能卡 rows，技能名取 schema）
 *   · maxes(entries)    全角色最大值（hp / atk / speed / radius / dmg / cd）
 *   · matchQuery(e, q)  搜索过滤（角色名 / id / 技能名模糊匹配）
 *   · mutationGroups()  异变按层级 A/B/C 分组
 * 只读、不碰 DOM、不写任何状态；技能数值一律来自 characters 数据
 * 经 schema.build 合并默认值后的「实际生效值」。
 * ========================================================= */
TBP.define('content/codex', ['content/characters', 'content/skill-schema', 'content/mutations'],
function (Chars, Schema, Mutations) {
  'use strict';

  /* 通用数值行的展示顺序（enabled / color 等非数值项不进 rows） */
  var ROW_ORDER = ['cd', 'cast', 'range', 'dmg', 'hits'];
  var ROW_UNIT = { cd: 'duration', cast: 'duration' };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function fmtDuration(ms) {
    var s = ms / 1000;
    return (Math.round(s * 10) / 10) + 's';
  }

  function fmtValue(key, v) {
    if (v === null || v === undefined) return '—';
    if (ROW_UNIT[key] === 'duration') return fmtDuration(v);
    if (typeof v === 'number') return String(Math.round(v * 100) / 100);
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }

  /* AI 定位：近战 / 远程 + 强攻 / 风筝 / 均衡（口径沿用旧版图鉴） */
  function traitOf(c) {
    var ai = c.ai || {};
    var style = ai.style === 'melee' ? '近战' : (ai.style === 'ranged' ? '远程' : '未知');
    var trait = '均衡';
    if ((ai.aggression || 0) >= 0.7) trait = '强攻';
    else if ((ai.caution || 0) >= 0.7) trait = '风筝';
    else if ((ai.aggression || 0) >= 0.45) trait = '均衡';
    else if ((ai.caution || 0) >= 0.45) trait = '稳健';
    return style + ' · ' + trait;
  }

  /* 单条技能 → 图鉴卡数据；schema 没有该 id 时标记 missing（仍可展示） */
  function buildSkill(raw) {
    var tpl = Schema.has(raw.id) ? Schema.get(raw.id) : null;
    var labels = tpl ? Schema.labels(raw.id) : {};
    var built = tpl ? Schema.build(raw.id, raw) : clone(raw);
    var out = {
      id: raw.id,
      name: (tpl && tpl.name) || raw.name || raw.id,
      desc: (tpl && tpl.desc) || '',
      passive: tpl ? !!tpl.passive : !!raw.passive,
      enabled: raw.enabled !== false,
      missing: !tpl,
      color: raw.color || (tpl && tpl.defaults && tpl.defaults.color) || '#8aa7c4',
      rows: []
    };

    /* 通用数值行（按固定顺序，值取合并默认值后的生效值） */
    ROW_ORDER.forEach(function (key) {
      if (built[key] === undefined || built[key] === null) return;
      if (key === 'hits' && !(built.hits > 1)) return;    /* 单段不值得展示 */
      var label = labels[key] || ({
        cd: '冷却', cast: '前摇', range: '射程', dmg: '伤害', hits: '段数'
      })[key] || key;
      out.rows.push({ key: key, label: label, value: built[key], text: fmtValue(key, built[key]) });
    });

    /* 专属字段（schema.fields 的元组 [key,label,min,max,step]） */
    if (tpl) (tpl.fields || []).forEach(function (f) {
      var key = f[0];
      if (built[key] === undefined) return;
      out.rows.push({ key: key, label: f[1] || key, value: built[key], text: fmtValue(key, built[key]) });
    });

    /* 特殊非数值字段（如 slip 档位表 / copyPool 名单）：压成一行文本 */
    if (tpl) (tpl.special || []).forEach(function (key) {
      if (built[key] === undefined) return;
      out.rows.push({ key: key, label: key, value: built[key], text: fmtValue(key, built[key]) });
    });

    return out;
  }

  /* 全部角色 → 图鉴条目 */
  function buildEntries() {
    return Chars.ids().map(function (id) {
      var c = Chars.get(id);
      if (!c) return null;
      return {
        id: id,
        name: c.name,
        color: c.color || '#8aa7c4',
        radius: c.radius,
        hp: c.hp,
        atk: c.atk,
        basic: c.basic !== false,
        speed: c.speed,
        turn: c.turn === undefined ? 0.5 : c.turn,
        img: c.img || '',
        imgScale: c.imgScale || 2.5,
        imgFacing: c.imgFacing || 'left',
        ai: clone(c.ai || {}),
        trait: traitOf(c),
        skills: (c.skills || []).map(buildSkill)
      };
    }).filter(function (e) { return !!e; });
  }

  /* 各指标的全体最大值，用于相对条 */
  function maxes(entries) {
    entries = entries || buildEntries();
    var m = { hp: 0, atk: 0, speed: 0, radius: 0, dmg: 0, cd: 0 };
    entries.forEach(function (e) {
      m.hp = Math.max(m.hp, e.hp || 0);
      m.atk = Math.max(m.atk, e.atk || 0);
      m.speed = Math.max(m.speed, e.speed || 0);
      m.radius = Math.max(m.radius, e.radius || 0);
      e.skills.forEach(function (s) {
        s.rows.forEach(function (r) {
          if (r.key === 'dmg') m.dmg = Math.max(m.dmg, Number(r.value) || 0);
          if (r.key === 'cd') m.cd = Math.max(m.cd, Number(r.value) || 0);
        });
      });
    });
    return m;
  }

  /* 搜索：角色名 / id / 技能名与描述模糊匹配（大小写不敏感） */
  function matchQuery(entry, q) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return true;
    if (entry.name.toLowerCase().indexOf(q) >= 0) return true;
    if (entry.id.toLowerCase().indexOf(q) >= 0) return true;
    return entry.skills.some(function (s) {
      return s.name.toLowerCase().indexOf(q) >= 0 ||
        s.desc.toLowerCase().indexOf(q) >= 0 ||
        s.id.toLowerCase().indexOf(q) >= 0;
    });
  }

  /* 异变按层级分组（A/B/C）。图鉴展示全量数据（含 available:false 的
     未实装项，页面会给它们标「未实装」）；抽取页口径的过滤在 content/mutations */
  function mutationGroups() {
    var groups = [];
    ['A', 'B', 'C'].forEach(function (layer) {
      groups.push({
        layer: layer,
        label: Mutations.layerLabel(layer),
        items: Mutations.listAll().filter(function (m) { return m.layer === layer; })
      });
    });
    return groups;
  }

  return {
    buildEntries: buildEntries,
    maxes: maxes,
    matchQuery: matchQuery,
    mutationGroups: mutationGroups,
    traitOf: traitOf,
    fmtValue: fmtValue
  };
});
