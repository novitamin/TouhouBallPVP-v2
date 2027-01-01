/* =========================================================
 * js/content/modes.js — 模式注册表（模块 content/modes）
 * ---------------------------------------------------------
 * 模式不是页面，而是一份配置模板：决定 setup 页显示哪些控件、
 * 默认赛制与异变数量范围、是否允许“随机 / 重抽”。
 * 主界面（app/home）每个可用模式渲染一张卡片；加新玩法 = 往这里加一条。
 * 字段：
 *   id / name / tag / desc
 *   teamOptions / sizeOptions   可选队伍数与每队人数（第一个之外都算可调）
 *   defaultTeams / defaultSize  进入时的默认值
 *   fill                        'default' 填默认角色（灵梦/魔理沙…）| 'random' 进入即随机抽
 *   muts                        { min, max, def } 异变数量范围
 *   rerollCell / rerollAll      是否显示每格 / 全局随机按钮
 *   available                   false = 卡片占位（显示“即将开放”，不可进入）
 * ========================================================= */
TBP.define('content/modes', function () {
  'use strict';

  var MODES = [
    {
      id: 'quick',
      name: '快速对战',
      tag: '1v1',
      desc: '默认 1v1 直接开打：博丽灵梦 vs 魔理沙，无异变，可微调人选与种子',
      teamOptions: [2], sizeOptions: [1],
      defaultTeams: 2, defaultSize: 1,
      fill: 'default',
      muts: { min: 0, max: 0, def: 0 },
      rerollCell: false, rerollAll: false,
      available: true
    },
    {
      id: 'custom',
      name: '自定义对战',
      tag: '自选',
      desc: '2–4 队 × 1–4 人，手选角色，异变 0–3 个，可随机抽也可以手动改',
      teamOptions: [2, 3, 4], sizeOptions: [1, 2, 3, 4],
      defaultTeams: 2, defaultSize: 1,
      fill: 'default',
      muts: { min: 0, max: 3, def: 0 },
      rerollCell: true, rerollAll: true,
      available: true
    },
    {
      id: 'random',
      name: '随机大乱斗',
      tag: '抽选',
      desc: '随机抽阵容与异变，每格可重抽，赛制可调',
      teamOptions: [2, 3, 4], sizeOptions: [1, 2, 3, 4],
      defaultTeams: 2, defaultSize: 2,
      fill: 'random',
      muts: { min: 1, max: 3, def: 1 },
      rerollCell: true, rerollAll: true,
      available: true
    },
    {
      id: 'video',
      name: '视频导出',
      tag: '未开放',
      desc: '固定帧率逐帧导出：对阵、种子、异变确定后可重复出片',
      available: false
    }
  ];

  var byId = Object.create(null);
  MODES.forEach(function (m) { byId[m.id] = m; });

  function clone(m) { return JSON.parse(JSON.stringify(m)); }

  return {
    list: function () { return MODES.map(clone); },
    ids: function () { return MODES.filter(function (m) { return m.available !== false; }).map(function (m) { return m.id; }); },
    get: function (id) { return (typeof id === 'string' && byId[id]) ? clone(byId[id]) : null; },
    has: function (id) { return typeof id === 'string' && !!byId[id]; },
    defaultId: 'quick'
  };
});
