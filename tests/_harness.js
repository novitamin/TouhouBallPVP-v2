/* tests/_harness.js — 测试环境：沙箱加载 + 断言工具 */
'use strict';

const sandbox = require('../tools/sandbox');

function fail(msg) { throw new Error(msg); }

const assert = {
  ok(v, msg) { if (!v) fail(msg || '期望为真，实际: ' + v); },
  eq(a, b, msg) {
    if (a !== b) fail((msg ? msg + ' — ' : '') + '期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a));
  },
  close(a, b, eps, msg) {
    eps = eps || 1e-9;
    if (Math.abs(a - b) > eps) fail((msg ? msg + ' — ' : '') + '期望 ≈' + b + '，实际 ' + a);
  },
  deepEq(a, b, msg) {
    const sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) fail((msg ? msg + ' — ' : '') + '期望 ' + sb + '，实际 ' + sa);
  },
  throws(fn, re, msg) {
    try { fn(); } catch (e) {
      if (re && !re.test(String(e && e.message || e))) fail((msg ? msg + ' — ' : '') + '错误信息不匹配: ' + e.message);
      return;
    }
    fail((msg ? msg + ' — ' : '') + '期望抛出错误但没有抛');
  }
};

module.exports = { createEnv: sandbox.createEnv, assert, ROOT: sandbox.ROOT };
