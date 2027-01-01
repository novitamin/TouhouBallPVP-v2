/* =========================================================
 * js/content/roster.js — 把对阵描述落成可开局的角色定义（模块 content/roster）
 * ---------------------------------------------------------
 * 输入 MatchDescriptor（teams = 角色 id 列表的数组），输出：
 *   { teams: [{ name, color, spawn, units: [unitDef...] }], errors: [] }
 * 每个 unitDef = 角色数据深拷贝 + 技能用 skill-schema 合并默认值后的完整定义。
 * 未知角色 id 跳过并记入 errors；队伍顺序 / 同队重复角色都合法。
 * 空描述回落默认对阵（reimu vs marisa）。
 * ========================================================= */
TBP.define('content/roster', ['content/characters', 'content/skill-schema'], function (Chars, Schema) {
  'use strict';

  /* 队伍标识色（前两项与旧版一致：蓝 P1 / 橙 P2） */
  var TEAM_COLORS = ['#4ea1ff', '#ff8a5c', '#5ad48a', '#c48bff', '#ffd23e', '#ff6ec7', '#5cc8ff', '#ff9b6a'];

  /* 出生点（归一化到擂台坐标） */
  var SPAWNS = [
    { x: 0.20, y: 0.80 },
    { x: 0.80, y: 0.20 },
    { x: 0.20, y: 0.20 },
    { x: 0.80, y: 0.80 },
    { x: 0.50, y: 0.80 },
    { x: 0.50, y: 0.20 },
    { x: 0.20, y: 0.50 },
    { x: 0.80, y: 0.50 }
  ];

  var DEFAULT_TEAMS = [['reimu'], ['marisa']];

  /* 单个角色：深拷贝原始数据 + 技能套模板默认值（不共享引用） */
  function buildDef(id) {
    var raw = Chars.get(id);
    if (!raw) return null;
    var def = JSON.parse(JSON.stringify(raw));
    def.id = id;
    def.skills = (raw.skills || []).map(function (sd) {
      return Schema.build(sd.id, sd);
    }).filter(Boolean);
    return def;
  }

  function build(descriptor) {
    var errors = [];
    var srcTeams = (descriptor && Array.isArray(descriptor.teams) && descriptor.teams.length)
      ? descriptor.teams : DEFAULT_TEAMS;

    var teams = [];
    srcTeams.forEach(function (ids) {
      var units = [];
      (ids || []).forEach(function (id) {
        if (!Chars.has(id)) { errors.push('未知角色 id: ' + id); return; }
        var def = buildDef(id);
        if (def) units.push(def);
      });
      if (!units.length) return;
      var ti = teams.length;      /* 连续编号：队伍列表从 0 开始 */
      teams.push({
        name: units.map(function (u) { return u.name; }).join('·'),
        color: TEAM_COLORS[ti % TEAM_COLORS.length],
        spawn: SPAWNS[ti % SPAWNS.length],
        units: units
      });
    });

    return { teams: teams, errors: errors };
  }

  return {
    build: build,
    buildDef: buildDef,
    TEAM_COLORS: TEAM_COLORS,
    SPAWNS: SPAWNS,
    DEFAULT_TEAMS: DEFAULT_TEAMS
  };
});
