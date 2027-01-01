/* =========================================================
 * js/core/skill-registry.js — 技能模板注册表（模块 core/skill-registry）
 * ---------------------------------------------------------
 * 只负责「id → 模板」登记，不含运行逻辑；单独拆出来是为了避免循环依赖：
 *   content/skills/<角色>.js  →  core/skill-registry（登记模板）
 *   core/skills（运行时）     →  core/skill-registry + 各角色技能文件
 * 模板字段（数值可被 characters-data 覆盖）：
 *   id / name / desc / cd / cast / range / dmg / hits / color / dmgColor
 *   enabled        默认开关（数据里 enabled:false 则不装）
 *   want(u, ctx)   可选，返回 false 则不释放（不传则按 d < range）
 *   onCast(u, ctx) 可选，前摇开始瞬间
 *   tick(u, ms, ctx) 可选，前摇期间每帧
 *   start(u, ctx)  真正生效（无前摇则释放即执行）
 * ctx = { game, target, tp, tv, d, hpR }
 * ========================================================= */
TBP.define('core/skill-registry', function () {
  'use strict';

  var reg = Object.create(null);

  function register(def) {
    if (!def || typeof def.id !== 'string' || !def.id) throw new Error('[TBP] 技能缺少 id');
    if (reg[def.id]) throw new Error('[TBP] 技能重复注册: ' + def.id);
    reg[def.id] = def;
    return def;
  }

  function get(id) {
    return (typeof id === 'string' && reg[id]) ? reg[id] : null;
  }

  function has(id) { return !!get(id); }

  function ids() { return Object.keys(reg).sort(); }

  function all() {
    var out = {};
    ids().forEach(function (id) { out[id] = reg[id]; });
    return out;
  }

  return {
    register: register,
    get: get,
    has: has,
    ids: ids,
    all: all
  };
});
