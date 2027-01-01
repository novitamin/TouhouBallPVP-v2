/* tests/mutations.test.js — 异变引擎接入切片（P3：钩子 + cd_half） */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const TBP = env.TBP;
  const Mutations = TBP.require('core/mutations');
  const MutData = TBP.require('content/mutations');
  const Game = TBP.require('core/game');
  const Sim = TBP.require('core/sim');
  const MD = TBP.require('core/match-descriptor');
  const Events = TBP.require('core/events');

  function desc(s) {
    const d = MD.parseQuery(s);
    if (d.errors.length) throw new Error(d.errors.join('; '));
    return d;
  }

  /* ---------- resolve / fold：纯函数行为 ---------- */

  t('resolve：cd_half → cdRate=2，其余参数保持默认', () => {
    const m = Mutations.resolve(['cd_half']);
    assert.deepEq(m.ids, ['cd_half']);
    assert.eq(m.params.cdRate, 2);
    assert.eq(m.params.hpMul, 1);
    assert.eq(m.params.dmgMul, 1);
    assert.eq(m.errors.length, 0);
    assert.deepEq(m.describe(), [{ id: 'cd_half', name: '冷却减半', desc: '全员技能冷却 ×0.5', layer: 'A' }]);
  });

  t('resolve：未知 id 记错误并忽略，不崩', () => {
    const m = Mutations.resolve(['cd_half', 'bogus_id']);
    assert.deepEq(m.ids, ['cd_half']);
    assert.ok(m.errors.some(e => /未知异变 id: bogus_id/.test(e)));
  });

  t('resolve：数据里有但内核未实装 → 提示并忽略', () => {
    assert.ok(MutData.has('hp_double'), 'hp_double 应在数据表里（此处验证口径）');
    const m = Mutations.resolve(['hp_double']);
    assert.eq(m.ids.length, 0);
    assert.ok(m.errors.some(e => /尚未实装/.test(e)));
    assert.eq(m.params.cdRate, 1, '未实装异变不能影响参数');
  });

  t('resolve：空列表 → 空参数表，无错误', () => {
    const m = Mutations.resolve([]);
    assert.deepEq(m.ids, []);
    assert.deepEq(m.params, Mutations.blankParams());
    assert.eq(m.errors.length, 0);
  });

  t('pruneConflicts：同组互斥按出现顺序后者覆盖前者', () => {
    const r = Mutations.pruneConflicts(['cd_half', 'cd_double']);
    assert.deepEq(r.ids, ['cd_double']);
    assert.eq(r.notes.length, 1);
  });

  t('pruneConflicts：excludes 声明方不成立（与顺序无关）', () => {
    /* 数据口径：basic_rush excludes cd_double —— 声明方 basic_rush 死 */
    const r1 = Mutations.pruneConflicts(['basic_rush', 'cd_double']);
    const r2 = Mutations.pruneConflicts(['cd_double', 'basic_rush']);
    assert.deepEq(r1.ids, ['cd_double']);
    assert.deepEq(r2.ids, ['cd_double']);
    assert.ok(r1.notes.length === 1 && r2.notes.length === 1);
  });

  t('pruneConflicts：无冲突原样返回', () => {
    const r = Mutations.pruneConflicts(['cd_half']);
    assert.deepEq(r.ids, ['cd_half']);
    assert.eq(r.notes.length, 0);
  });

  /* ---------- 行为：cd_half 让技能冷却 2 倍速推进 ---------- */

  /* mode=move：AI 不施放技能，但 Skills.update 仍推进冷却 ——
     正好隔离观察推进速率（不会有人 cast 把 cd 重置掉） */
  function cdAfter10Frames(mutParam) {
    const d = desc('?t=reimu|marisa&mode=move' + (mutParam ? '&mut=' + mutParam : ''));
    const g = Game.create({ descriptor: d, seed: 7, mode: 'move', events: Events.create() });
    const u = g.units[0];
    assert.ok(u.skills && u.skills.length, '灵梦应有技能');
    const inst = u.skills[0];
    inst.cd = 1000;
    for (let i = 0; i < 10; i++) g.step(1000 / 60);
    return inst.cd;
  }

  t('行为：cd_half 下技能冷却恰好 2 倍速推进', () => {
    const frame = 1000 / 60;
    const base = cdAfter10Frames(null);
    const half = cdAfter10Frames('cd_half');
    assert.close(base, 1000 - frame * 10, 0.01, '无变异：10 帧走 166.7ms');
    assert.close(half, 1000 - frame * 10 * 2, 0.01, 'cd_half：10 帧走 333.3ms');
    assert.close(base - half, frame * 10, 0.01, '两者差值恰好多走一倍');
  });

  t('行为：cd 推进不受 hitstop 语义影响（冻结帧不推进）——回归口径', () => {
    /* move 模式无伤害即无 hitstop；这里只验证 move 模式下 cd 确实在走 */
    const d = desc('?t=reimu|marisa&mode=move&mut=cd_half');
    const g = Game.create({ descriptor: d, seed: 7, mode: 'move', events: Events.create() });
    const inst = g.units[0].skills[0];
    inst.cd = 500;
    g.step(1000 / 60);
    assert.ok(inst.cd < 500 - 1000 / 60, '单帧至少推进 2 帧量（16.7ms × 2）');
  });

  t('可选池：抽取页只出 cd_half，全量数据与旧链接兼容', () => {
    const MutContent = TBP.require('content/mutations');
    assert.deepEq(MutContent.list().map(m => m.id), ['cd_half'], '抽取页口径只剩冷却减半');
    assert.eq(MutContent.selectableCount(), 1);
    assert.eq(MutContent.listAll().length, 25, '25 条设计全保留');
    assert.eq(MutContent.has('hp_double'), true, 'get/has 仍认全量：旧链接不算未知异变');
    assert.deepEq(MutContent.roll(5, []), ['cd_half'], '随机池只在可选池内抽，不兜底重复');
  });

  /* ---------- 对局级：确定性 + 实际效果 ---------- */

  function totalCasts(r) {
    return r.dmgStats.reduce((s, st) =>
      s + Object.keys(st.casts || {}).reduce((a, k) => a + st.casts[k], 0), 0);
  }

  t('确定性：同种子 mut=cd_half 两局结果逐字段一致', () => {
    const d = desc('?t=reimu|sakuya&mut=cd_half&mode=fight');
    const r1 = Sim.runOne(d, { seed: 987654321 });
    const r2 = Sim.runOne(d, { seed: 987654321 });
    assert.deepEq(r1, r2);
    assert.deepEq(r1.descriptor.muts, ['cd_half']);
  });

  t('效果：cd_half 技能施放次数多于无异变对照局', () => {
    const d0 = desc('?t=sakuya|marisa&mode=fight');
    const dm = desc('?t=sakuya|marisa&mut=cd_half&mode=fight');
    const r0 = Sim.runOne(d0, { seed: 123 });
    const rm = Sim.runOne(dm, { seed: 123 });
    assert.ok(!r0.cut && !rm.cut, '测试局不应触发安全阀截断');
    assert.ok(totalCasts(rm) > totalCasts(r0),
      'cd_half 施放次数（' + totalCasts(rm) + '）应多于对照局（' + totalCasts(r0) + '）');
  });

  t('多队多异变：3 队 + cd_half 完整跑完不崩', () => {
    const d = desc('?t=reimu|marisa|sakuya&mut=cd_half&mode=fight');
    const r = Sim.runOne(d, { seed: 5 });
    assert.ok([0, 1, 2, -1].indexOf(r.winner) >= 0);
    assert.ok(r.ms > 0);
  });

  t('多队多异变：4 队 2v2v1v1 + cd_half 跑通', () => {
    const d = desc('?t=reimu,sakuya|marisa,remilia|youmu|koishi&mut=cd_half&mode=fight');
    const r = Sim.runOne(d, { seed: 77 });
    assert.ok([0, 1, 2, 3, -1].indexOf(r.winner) >= 0);
  });

  /* ---------- 链路：URL → descriptor → Game.create ---------- */

  t('链接到引擎：未知异变进 setupErrors，对局照常开局', () => {
    const d = desc('?t=reimu|marisa&mut=cd_half,bogus&mode=fight');
    const g = Game.create({ descriptor: d, seed: 1, mode: 'fight', events: Events.create() });
    assert.ok(g.setupErrors.some(e => /未知异变 id: bogus/.test(e)),
      '未知 id 应进 setupErrors：' + JSON.stringify(g.setupErrors));
    assert.deepEq(g.mut.ids, ['cd_half']);
    assert.eq(g.mut.params.cdRate, 2);
    assert.eq(g.units.length, 2);
  });

  t('链接到引擎：未实装异变进 setupErrors，参数不受影响', () => {
    const d = desc('?t=reimu|marisa&mut=hp_double&mode=fight');
    const g = Game.create({ descriptor: d, seed: 1, mode: 'fight', events: Events.create() });
    assert.ok(g.setupErrors.some(e => /尚未实装/.test(e)));
    assert.eq(g.mut.params.hpMul, 1);
    assert.eq(g.units[0].hp, g.units[0].hpMax, '血量未被改动');
  });

  t('无异变对局：g.mut 空表、cdRate 缺省为 1（回归保护）', () => {
    const d = desc('?t=reimu|marisa&mode=fight');
    const g = Game.create({ descriptor: d, seed: 1, mode: 'fight', events: Events.create() });
    assert.ok(g.mut && g.mut.ids.length === 0);
    assert.eq(g.mut.params.cdRate, 1);
    assert.eq(g.setupErrors.length, 0);
  });
};
