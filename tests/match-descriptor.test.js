/* tests/match-descriptor.test.js — 对阵描述解析与序列化 */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const MD = env.TBP.require('core/match-descriptor');

  t('解析新格式 ?t= 多队多人', () => {
    const d = MD.parseQuery('?t=reimu,sakuya|marisa,remilia|youmu&mut=hp_double,cd_halve&seed=123456789&mode=fight');
    assert.deepEq(d.teams, [['reimu', 'sakuya'], ['marisa', 'remilia'], ['youmu']]);
    assert.deepEq(d.muts, ['hp_double', 'cd_halve']);
    assert.eq(d.seed, 123456789);
    assert.eq(d.mode, 'fight');
    assert.deepEq(d.errors, []);
  });

  t('兼容旧格式 ?p1=&p2=', () => {
    const d = MD.parseQuery('?p1=reimu%2Csakuya&p2=marisa+remilia');
    assert.deepEq(d.teams, [['reimu', 'sakuya'], ['marisa', 'remilia']]);
    assert.eq(d.seed, null);
    assert.eq(d.mode, null);
  });

  t('t= 优先于 p1/p2', () => {
    const d = MD.parseQuery('?t=a|b&p1=x&p2=y');
    assert.deepEq(d.teams, [['a'], ['b']]);
  });

  t('空段 / 空队伍被丢弃', () => {
    const d = MD.parseQuery('?t=reimu,,sakuya||marisa|');
    assert.deepEq(d.teams, [['reimu', 'sakuya'], ['marisa']]);
  });

  t('muts 去重保序；空串忽略', () => {
    const d = MD.parseQuery('?t=a|b&mut=x,y,x,z,y');
    assert.deepEq(d.muts, ['x', 'y', 'z']);
  });

  t('无参数返回空描述且不报错', () => {
    assert.deepEq(MD.parseQuery(''), { teams: [], muts: [], seed: null, mode: null, errors: [] });
    assert.deepEq(MD.parseQuery('?foo=bar'), { teams: [], muts: [], seed: null, mode: null, errors: [] });
  });

  t('非法 seed / mode 记入 errors', () => {
    const d = MD.parseQuery('?t=a|b&seed=abc&mode=xx');
    assert.eq(d.seed, null);
    assert.eq(d.mode, null);
    assert.eq(d.errors.length, 2);
    assert.ok(/seed/.test(d.errors[0]));
    assert.ok(/mode/.test(d.errors[1]));
  });

  t('上限截断：队伍 8 / 每队 8 / 异变 16', () => {
    const manyTeams = '?t=' + Array.from({ length: 9 }, (_, i) => 'c' + i).join('|');
    const dt = MD.parseQuery(manyTeams);
    assert.eq(dt.teams.length, 8);
    assert.ok(dt.errors.some(e => /队伍数超过上限/.test(e)));

    const manyInTeam = '?t=' + Array.from({ length: 9 }, (_, i) => 'c' + i).join(',');
    const dp = MD.parseQuery(manyInTeam);
    assert.eq(dp.teams[0].length, 8);
    assert.ok(dp.errors.some(e => /人数超过上限/.test(e)));

    const manyMuts = '?mut=' + Array.from({ length: 17 }, (_, i) => 'm' + i).join(',');
    const dm = MD.parseQuery(manyMuts);
    assert.eq(dm.muts.length, 16);
    assert.ok(dm.errors.some(e => /异变数超过上限/.test(e)));
  });

  t('toQuery / parseQuery 往返一致', () => {
    const src = { teams: [['reimu', 'sakuya'], ['marisa', 'remilia']], muts: ['a', 'b'], seed: 42, mode: 'skill' };
    const q = MD.toQuery(src);
    assert.eq(q, '?t=reimu,sakuya|marisa,remilia&mut=a,b&seed=42&mode=skill');
    const back = MD.parseQuery(q);
    assert.deepEq(back.teams, src.teams);
    assert.deepEq(back.muts, src.muts);
    assert.eq(back.seed, 42);
    assert.eq(back.mode, 'skill');
    assert.deepEq(back.errors, []);
  });

  t('toQuery 空描述返回空串；3 队 2 人标签', () => {
    assert.eq(MD.toQuery({}), '');
    assert.eq(MD.formatLabel(MD.parseQuery('?t=a|b')), '1v1');
    assert.eq(MD.formatLabel(MD.parseQuery('?t=a,b|c,d')), '2v2');
    assert.eq(MD.formatLabel(MD.parseQuery('?t=a,b|c,d|e,f')), '3队×2人');
    assert.eq(MD.formatLabel(MD.parseQuery('?t=a|b,c')), '1v2');
    assert.eq(MD.formatLabel({}), '-');
  });

  t('normalize 不修改入参', () => {
    const teams = [['a'], ['b']];
    const src = { teams, muts: ['m'], seed: 1 };
    const out = MD.normalize(src);
    out.teams[0].push('x');
    assert.deepEq(teams, [['a'], ['b']]);
  });
};
