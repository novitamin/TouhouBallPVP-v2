/* =========================================================
 * js/kernel.js — 极简模块内核（零构建）
 * ---------------------------------------------------------
 * 用法：
 *   TBP.define('core/math', ['core/rng'], function (rng) {
 *     var api = { ... };
 *     return api;
 *   });
 *   var math = TBP.require('core/math');
 *
 * 规则：
 *   · 每个模块只定义一次，重复定义直接抛错（避免两个文件抢同一个 id）。
 *   · 依赖必须显式列在 deps 里；factory 只会在依赖就绪后执行一次并缓存。
 *   · 文件加载顺序无关 —— 只要所有文件都被加载，require 时按依赖链求解。
 *   · 缺模块 / 循环依赖时给出可定位的错误信息（带依赖栈）。
 * ========================================================= */
(function (global) {
  'use strict';

  var TBP = global.TBP = global.TBP || {};
  if (TBP.define && TBP.require) return;   /* 已初始化过，防重复执行 */

  var defs = Object.create(null);          /* id -> { deps, factory } */
  var values = Object.create(null);        /* id -> 导出值 */
  var done = Object.create(null);          /* id -> true */
  var stack = [];                          /* require 依赖栈（报错用） */

  function define(id, deps, factory) {
    if (typeof deps === 'function') { factory = deps; deps = []; }
    if (typeof id !== 'string' || !id) throw new Error('[TBP] define: 缺少模块 id');
    if (typeof factory !== 'function') throw new Error('[TBP] 模块 ' + id + ' 缺少 factory 函数');
    if (defs[id]) throw new Error('[TBP] 模块重复定义: ' + id);
    defs[id] = { id: id, deps: Array.isArray(deps) ? deps.slice() : [], factory: factory };
  }

  function require(id) {
    if (done[id]) return values[id];
    var def = defs[id];
    if (!def) {
      var from = stack.length ? '（被 ' + stack[stack.length - 1] + ' 依赖）' : '';
      throw new Error('[TBP] 模块未定义: "' + id + '"' + from +
        ' —— 检查 js/manifest.js 是否登记了对应文件');
    }
    var at = stack.indexOf(id);
    if (at >= 0) {
      throw new Error('[TBP] 循环依赖: ' + stack.slice(at).concat(id).join(' → '));
    }
    stack.push(id);
    var args = [];
    try {
      for (var i = 0; i < def.deps.length; i++) args.push(require(def.deps[i]));
      var out = def.factory.apply(null, args);
      if (out === undefined || out === null) out = {};
      values[id] = out;
      done[id] = true;
      return out;
    } finally {
      stack.pop();
    }
  }

  TBP.define = define;
  TBP.require = require;
  TBP.has = function (id) { return !!defs[id]; };
  TBP.modules = function () { return Object.keys(defs).sort(); };
  TBP.resolved = function () { return Object.keys(done).sort(); };
})(typeof window !== 'undefined' ? window : globalThis);
