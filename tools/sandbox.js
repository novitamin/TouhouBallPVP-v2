/* =========================================================
 * tools/sandbox.js — Node 沙箱加载器（测试与命令行共用）
 * ---------------------------------------------------------
 * 在 vm 上下文里按 manifest 加载与浏览器完全相同的模块文件，
 * 额外注入 Matter.js 与角色数据；不依赖任何第三方包。
 * ========================================================= */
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
  if (!opt.noData) {
    load('js/data/characters-data.js');
    load('js/data/mutations-data.js');
  }
  if (opt.characters) sandbox.CHARACTERS = opt.characters;
  sandbox.Matter = require(path.join(ROOT, 'vendor/matter.min.js'));
  (sandbox.TBP_MANIFEST || []).forEach(load);

  return { ctx, window: sandbox, TBP: sandbox.TBP, load, ROOT };
}

module.exports = { createEnv, ROOT };
