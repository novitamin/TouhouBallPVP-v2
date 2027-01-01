/* =========================================================
 * js/content/characters.js — 角色数据接入与校验（模块 content/characters）
 * ---------------------------------------------------------
 * 数据源：js/data/characters-data.js（window.CHARACTERS，唯一数值源，
 * 之后由 editor.html 自动维护）。本模块只做读取 + 结构校验，
 * 不修改原始数据、不依赖技能模板（技能 id 是否存在由技能注册表再校验）。
 * ========================================================= */
TBP.define('content/characters', function () {
  'use strict';

  var RAW = (typeof window !== 'undefined' && window.CHARACTERS) ? window.CHARACTERS : {};
  var ID_RE = /^[a-z0-9_]+$/i;

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /* 校验单个角色；返回问题列表 [{ path, message }] */
  function validateOne(id, c) {
    var out = [];
    function bad(path, message) { out.push({ path: 'CHARACTERS.' + id + path, message: message }); }

    if (!ID_RE.test(id)) bad('', 'id 只能包含字母 / 数字 / 下划线');
    if (!c || typeof c !== 'object') { bad('', '角色数据必须是对象'); return out; }

    if (typeof c.name !== 'string' || !c.name.trim()) bad('.name', '缺少名字');
    if (!isNum(c.radius) || c.radius <= 0) bad('.radius', 'radius 必须是正数');
    if (!isNum(c.hp) || c.hp <= 0) bad('.hp', 'hp 必须是正数');
    if (!isNum(c.atk) || c.atk < 0) bad('.atk', 'atk 必须是非负数');
    if (!isNum(c.speed) || c.speed <= 0) bad('.speed', 'speed 必须是正数');
    if (c.turn !== undefined && (!isNum(c.turn) || c.turn <= 0)) bad('.turn', 'turn 必须是正数');
    if (c.basic !== undefined && typeof c.basic !== 'boolean') bad('.basic', 'basic 必须是布尔值');
    if (c.ai !== undefined && (typeof c.ai !== 'object' || c.ai === null)) bad('.ai', 'ai 必须是对象');

    if (!Array.isArray(c.skills)) {
      bad('.skills', 'skills 必须是数组');
    } else {
      c.skills.forEach(function (s, i) {
        var p = '.skills[' + i + ']';
        if (!s || typeof s !== 'object') { bad(p, '技能项必须是对象'); return; }
        if (typeof s.id !== 'string' || !s.id) bad(p + '.id', '缺少技能 id');
        if (!isNum(s.cd) || s.cd < 0) bad(p + '.cd', 'cd 必须是非负数');
        if (!isNum(s.dmg) || s.dmg < 0) bad(p + '.dmg', 'dmg 必须是非负数');
        if (s.enabled !== undefined && typeof s.enabled !== 'boolean') bad(p + '.enabled', 'enabled 必须是布尔值');
        if (s.range !== undefined && (!isNum(s.range) || s.range < 0)) bad(p + '.range', 'range 必须是非负数');
        if (s.cast !== undefined && (!isNum(s.cast) || s.cast < 0)) bad(p + '.cast', 'cast 必须是非负数');
        if (s.hits !== undefined && (!isNum(s.hits) || s.hits < 1)) bad(p + '.hits', 'hits 必须是 ≥1 的数');
      });
    }
    return out;
  }

  var issues = [];
  var ids = Object.keys(RAW).sort();
  ids.forEach(function (id) {
    issues = issues.concat(validateOne(id, RAW[id]));
  });

  function get(id) { return Object.prototype.hasOwnProperty.call(RAW, id) ? RAW[id] : null; }
  function has(id) { return !!get(id); }
  function count() { return ids.length; }

  /* 按 id 列表取存在的角色（保序、跳过不存在的），用于把 MatchDescriptor 落到具体角色 */
  function resolve(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      if (has(list[i])) out.push(list[i]);
    }
    return out;
  }

  return {
    ids: function () { return ids.slice(); },
    count: count,
    has: has,
    get: get,
    resolve: resolve,
    issues: function () { return issues.slice(); },
    valid: function () { return issues.length === 0; }
  };
});
