/* =========================================================
 * js/core/events.js — 事件总线（模块 core/events）
 * ---------------------------------------------------------
 * 用途：对局事件（damage / cast / kill / roundOver …）与规则钩子，
 * 让异变、统计、音频、成就等模块订阅，而不是往 applyDamage / step 里塞 if。
 *
 *   var bus = TBP.require('core/events').create();
 *   var off = bus.on('damage', fn);
 *   bus.emit('damage', { ... });
 *
 * 约定：
 *   · emit 同步调用监听器；监听器抛错直接向上抛（开发期暴露问题，不静默吞掉）。
 *   · on 返回取消订阅函数；once 只触发一次；off(type, fn) 也可取消。
 *   · 回调按注册顺序执行；emit 过程中新增的监听器不会在本次触发。
 * ========================================================= */
TBP.define('core/events', function () {
  'use strict';

  function create() {
    var map = Object.create(null);   /* type -> [{ fn, once }] */

    function on(type, fn, opt) {
      if (typeof fn !== 'function') throw new Error('[TBP] events.on: 监听器必须是函数');
      var list = map[type] || (map[type] = []);
      var entry = { fn: fn, once: !!(opt && opt.once) };
      list.push(entry);
      var off = function () { remove(type, entry); };
      return off;
    }

    function once(type, fn) { return on(type, fn, { once: true }); }

    function remove(type, entry) {
      var list = map[type];
      if (!list) return;
      var i = list.indexOf(entry);
      if (i >= 0) list.splice(i, 1);
      if (!list.length) delete map[type];
    }

    /* off(type, fn)：移除该 type 下最近注册的那个 fn（重复注册时一次只移除一个） */
    function off(type, fn) {
      var list = map[type];
      if (!list) return;
      if (!fn) { delete map[type]; return; }
      for (var i = list.length - 1; i >= 0; i--) {
        if (list[i].fn === fn) { list.splice(i, 1); break; }
      }
      if (!list.length) delete map[type];
    }

    function emit(type, payload) {
      var list = map[type];
      if (!list || !list.length) return;
      var snap = list.slice();   /* 拷贝：回调里 on/off 不影响本次触发 */
      for (var i = 0; i < snap.length; i++) {
        var e = snap[i];
        if (e.once) remove(type, e);
        e.fn(payload);
      }
    }

    function clear(type) {
      if (type === undefined) map = Object.create(null);
      else delete map[type];
    }

    function listenerCount(type) {
      return map[type] ? map[type].length : 0;
    }

    return { on: on, once: once, off: off, emit: emit, clear: clear, listenerCount: listenerCount };
  }

  return { create: create };
});
