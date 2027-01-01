/* tests/core.test.js — 配置 / 数学 / 随机 / 事件 */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const TBP = env.TBP;
  const config = TBP.require('core/config');
  const M = TBP.require('core/math');
  const RNG = TBP.require('core/rng');
  const Events = TBP.require('core/events');

  /* ---------- config ---------- */
  t('config: 基础规格与旧版一致', () => {
    assert.eq(config.world.width, 1080);
    assert.eq(config.world.height, 1440);
    assert.eq(config.arena.x, 80);
    assert.eq(config.arena.w, 920);
    assert.eq(config.stepMs, 1000 / 60);
    assert.eq(config.rules.cooldown, 620);
    assert.eq(config.rules.timeLimit, 120000);
    assert.ok(config.engineVersion);
  });

  t('config: 深度冻结，运行期改不动', () => {
    assert.ok(Object.isFrozen(config));
    assert.ok(Object.isFrozen(config.rules));
    assert.ok(Object.isFrozen(config.arena));
  });

  /* ---------- math ---------- */
  t('math: 向量与几何', () => {
    assert.eq(M.clamp(5, 0, 3), 3);
    assert.eq(M.clamp(-1, 0, 3), 0);
    assert.close(M.len({ x: 3, y: 4 }), 5);
    assert.close(M.dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
    const n = M.norm({ x: 3, y: 4 });
    assert.close(n.x, 0.6); assert.close(n.y, 0.8);
    assert.deepEq(M.norm({ x: 0, y: 0 }), { x: 0, y: 0 });
    assert.deepEq(M.add({ x: 1, y: 2 }, { x: 3, y: 4 }), { x: 4, y: 6 });
    assert.deepEq(M.sub({ x: 3, y: 4 }, { x: 1, y: 2 }), { x: 2, y: 2 });
    assert.deepEq(M.mul({ x: 1, y: 2 }, 3), { x: 3, y: 6 });
    assert.deepEq(M.perp({ x: 1, y: 0 }), { x: 0, y: 1 });
    const r = M.rot({ x: 1, y: 0 }, Math.PI / 2);
    assert.close(r.x, 0); assert.close(r.y, 1);
    /* 不原地修改入参 */
    const v = { x: 1, y: 2 };
    M.add(v, v);
    assert.deepEq(v, { x: 1, y: 2 });
  });

  t('math: segDist 与 angDiff', () => {
    assert.close(M.segDist({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 3);
    assert.close(M.segDist({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
    assert.close(M.angDiff(0.1, 2 * Math.PI - 0.1), 0.2, 1e-9);
  });

  /* ---------- rng ---------- */
  t('rng: mulberry32 基准向量（与旧版 U.random 一致）', () => {
    const r1 = RNG.create(1);
    assert.close(r1.next(), 0.6270739406, 1e-9);
    assert.close(r1.next(), 0.0027357212, 1e-9);
    assert.close(r1.next(), 0.5274470400, 1e-9);

    const r2 = RNG.create(12345);
    assert.close(r2.next(), 0.9797282678, 1e-9);
    assert.close(r2.next(), 0.3067522645, 1e-9);
    assert.close(r2.next(), 0.4842054215, 1e-9);
  });

  t('rng: 同种子可复现，seed 0 视为 1', () => {
    const a = RNG.create(42), b = RNG.create(42);
    for (let i = 0; i < 20; i++) assert.eq(a.next(), b.next());
    const z = RNG.create(0), o = RNG.create(1);
    assert.eq(z.next(), o.next());
  });

  t('rng: range / int / chance / pick / sign', () => {
    const r = RNG.create(7);
    for (let i = 0; i < 50; i++) {
      const v = r.range(-5, 5);
      assert.ok(v >= -5 && v < 5);
      const n = r.int(1, 6);
      assert.ok(n >= 1 && n <= 6 && Number.isInteger(n));
    }
    assert.eq(r.chance(0), false);
    assert.eq(r.chance(1), true);
    assert.ok(['a', 'b', 'c'].includes(r.pick(['a', 'b', 'c'])));
    assert.ok([-1, 1].includes(r.sign()));
  });

  t('rng: fork 独立子流且不推进主流', () => {
    const main = RNG.create(99);
    const ref = RNG.create(99);
    const sub = main.fork('skills');
    assert.ok(typeof sub.next === 'function');
    /* 主流的下一个数不受 fork 影响 */
    assert.eq(main.next(), ref.next());
    /* 同 tag 子流可复现 */
    const s1 = RNG.create(99).fork('skills'), s2 = RNG.create(99).fork('skills');
    for (let i = 0; i < 5; i++) assert.eq(s1.next(), s2.next());
  });

  t('rng: newSeed 返回非零 32 位整数', () => {
    for (let i = 0; i < 50; i++) {
      const s = RNG.newSeed();
      assert.ok(s > 0 && s <= 0xFFFFFFFF && Number.isInteger(s));
    }
  });

  t('rng.visual 独立于逻辑流', () => {
    const v = RNG.visual.range(2, 4);
    assert.ok(v >= 2 && v < 4);
    assert.ok([-1, 1].includes(RNG.visual.sign()));
    assert.ok(['x', 'y'].includes(RNG.visual.pick(['x', 'y'])));
  });

  /* ---------- events ---------- */
  t('events: on / emit / off / once 行为', () => {
    const bus = Events.create();
    const seen = [];
    const off = bus.on('damage', p => seen.push(p.n));
    bus.once('damage', p => seen.push(p.n * 10));
    bus.emit('damage', { n: 1 });
    bus.emit('damage', { n: 2 });
    off();
    bus.emit('damage', { n: 3 });
    assert.deepEq(seen, [1, 10, 2]);
    assert.eq(bus.listenerCount('damage'), 0);
  });

  t('events: off(type, fn) 与 clear', () => {
    const bus = Events.create();
    let n = 0;
    const fn = () => n++;
    bus.on('a', fn);
    bus.on('a', fn);
    bus.off('a', fn);
    bus.emit('a');
    assert.eq(n, 1);
    bus.clear('a');
    assert.eq(bus.listenerCount('a'), 0);
    bus.on('b', fn);
    bus.clear();
    assert.eq(bus.listenerCount('b'), 0);
  });

  t('events: emit 期间新增监听不影响本次，监听器抛错向上抛', () => {
    const bus = Events.create();
    const calls = [];
    bus.on('x', () => {
      calls.push(1);
      bus.on('x', () => calls.push(2));
    });
    bus.emit('x');
    assert.deepEq(calls, [1]);
    bus.emit('x');
    assert.deepEq(calls, [1, 1, 2]);

    const bad = Events.create();
    bad.on('y', () => { throw new Error('boom'); });
    assert.throws(() => bad.emit('y'), /boom/);
  });
};
