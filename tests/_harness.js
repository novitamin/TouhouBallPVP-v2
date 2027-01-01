/* tests/_harness.js — 零依赖测试环境：在 vm 沙箱里按 manifest 加载模块 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function createEnv(opt) {
  opt = opt || {};
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance: { now: () => Date.now() }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  function load(rel) {
    const file = path.join(ROOT, rel);
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: rel });
  }

  load('js/kernel.js');
  load('js/manifest.js');
  if (!opt.noData) load('js/data/characters-data.js');
  if (opt.characters) sandbox.CHARACTERS = opt.characters;
  (sandbox.TBP_MANIFEST || []).forEach(load);

  return { ctx, window: sandbox, TBP: sandbox.TBP, load };
}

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

module.exports = { createEnv, assert, ROOT };
