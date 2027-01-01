/* tests/kernel.test.js — 模块内核 */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const TBP = env.TBP;

  t('manifest 中的模块全部注册且可 require', () => {
    assert.ok(Array.isArray(env.window.TBP_MANIFEST) && env.window.TBP_MANIFEST.length > 0);
    const ids = ['core/config', 'core/math', 'core/rng', 'core/events', 'core/match-descriptor', 'content/characters'];
    ids.forEach(id => {
      assert.ok(TBP.has(id), '未注册: ' + id);
      assert.ok(typeof TBP.require(id) === 'object');
    });
  });

  t('require 结果缓存（同一对象）', () => {
    assert.eq(TBP.require('core/math'), TBP.require('core/math'));
  });

  t('重复 define 抛错', () => {
    TBP.define('test/dup', () => ({ a: 1 }));
    assert.throws(() => TBP.define('test/dup', () => ({ a: 2 })), /重复定义/, '重复定义应报错');
  });

  t('require 未定义模块抛错并带上 id', () => {
    assert.throws(() => TBP.require('test/missing'), /test\/missing/, '应提示缺失模块 id');
  });

  t('factory 懒执行：define 后不跑，require 时才跑一次', () => {
    let runs = 0;
    TBP.define('test/lazy', () => { runs++; return { n: runs }; });
    assert.eq(runs, 0, 'define 时不应执行');
    const a = TBP.require('test/lazy');
    const b = TBP.require('test/lazy');
    assert.eq(runs, 1);
    assert.eq(a, b);
  });

  t('依赖按顺序注入且先于本体求值', () => {
    const order = [];
    TBP.define('test/dep1', () => { order.push('dep1'); return { v: 10 }; });
    TBP.define('test/dep2', ['test/dep1'], (d1) => { order.push('dep2'); return { v: d1.v + 5 }; });
    TBP.define('test/consumer', ['test/dep1', 'test/dep2'], (d1, d2) => {
      order.push('consumer');
      return { sum: d1.v + d2.v };
    });
    const c = TBP.require('test/consumer');
    assert.eq(c.sum, 25);
    assert.deepEq(order, ['dep1', 'dep2', 'consumer']);
  });

  t('循环依赖抛出可定位错误', () => {
    TBP.define('test/cycleA', ['test/cycleB'], () => ({}));
    TBP.define('test/cycleB', ['test/cycleA'], () => ({}));
    assert.throws(() => TBP.require('test/cycleA'), /循环依赖.*test\/cycleA.*test\/cycleB.*test\/cycleA/);
  });

  t('factory 返回 undefined 时导出空对象', () => {
    TBP.define('test/void', () => {});
    assert.deepEq(TBP.require('test/void'), {});
  });

  t('缺失依赖报错时指出被谁依赖', () => {
    TBP.define('test/broken', ['test/nope'], () => ({}));
    assert.throws(() => TBP.require('test/broken'), /test\/nope.*test\/broken/);
  });
};
