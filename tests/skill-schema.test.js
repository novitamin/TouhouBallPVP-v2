/* tests/skill-schema.test.js — 技能 schema 单源数据 */
'use strict';
const { assert, createEnv } = require('./_harness');

module.exports = function (t, env) {
  const S = env.TBP.require('content/skill-schema');
  const C = env.TBP.require('content/characters');

  t('38 个技能模板全部登记且带 name / desc / defaults', () => {
    assert.eq(S.count(), 38);
    S.ids().forEach(id => {
      const e = S.get(id);
      assert.ok(e && typeof e.name === 'string' && e.name.length > 0, id + ' 缺少 name');
      assert.eq(typeof e.desc, 'string', id + ' 缺少 desc');
      assert.ok(e.defaults && typeof e.defaults === 'object', id + ' 缺少 defaults');
      assert.ok(Array.isArray(e.fields), id + ' fields 必须是数组');
    });
  });

  t('抽样的模板默认值与旧版一致', () => {
    assert.deepEq(S.defaults('yin_yang'), { cd: 4000, cast: 300, range: 620, dmg: 50, enabled: true, color: '#ff5f63' });
    assert.eq(S.get('dream_seal').name, '梦想封印');
    assert.eq(S.get('phoenix').defaults.atkAfter, 20);
    assert.eq(S.get('lunatic_red_eyes').passive, true);
    assert.eq(S.get('lunatic_red_eyes').defaults.madMax, 10);
    assert.ok(Array.isArray(S.get('sanae_omikuji').defaults.slip) && S.get('sanae_omikuji').defaults.slip.length === 5);
  });

  t('专属字段与通用行文案（原 SKILL_EXTRA / SKILL_LABEL）', () => {
    assert.deepEq(S.fields('yin_yang'), []);
    const ds = S.fields('death_shot').map(f => f[0]);
    assert.deepEq(ds, ['dmg2', 'hits2', 'spread', 'spread2', 'arc2']);
    assert.eq(S.fields('death_shot')[0][1], '蝶弹伤害');
    assert.eq(S.labels('death_shot').dmg, '光束伤害');
    assert.eq(S.labels('yin_yang').hits, undefined);
    assert.ok(S.allowedKeys('satori_recall').copyPool);
    assert.ok(S.allowedKeys('yin_yang').cd);
  });

  t('角色数据里的每条技能都通过 schema 校验（无未知 id / 未知参数）', () => {
    const all = [];
    C.ids().forEach(cid => {
      C.get(cid).skills.forEach(sk => {
        S.validate(sk, cid).forEach(it => all.push(it));
      });
    });
    assert.deepEq(all, []);
  });

  t('默认值深拷贝：改返回值不影响 schema', () => {
    const d = S.defaults('yin_yang');
    d.cd = 1;
    assert.eq(S.defaults('yin_yang').cd, 4000);
    const slip = S.defaults('sanae_omikuji').slip;
    slip[0].p = 999;
    assert.eq(S.defaults('sanae_omikuji').slip[0].p, 10);
  });

  t('build：模板默认值 + 角色数据合并，不改入参', () => {
    const data = { id: 'yin_yang', cd: 3000, dmg: 45 };
    const out = S.build('yin_yang', data);
    assert.eq(out.id, 'yin_yang');
    assert.eq(out.cd, 3000);
    assert.eq(out.dmg, 45);
    assert.eq(out.cast, 300);
    assert.eq(out.range, 620);
    assert.eq(out.color, '#ff5f63');
    assert.eq(data.cast, undefined);
    assert.eq(S.build('not_exist', data), null);
  });

  t('validate：缺 id / 未知 id / 未知参数 / 字段类型错误', () => {
    assert.ok(S.validate({}, 'x').some(i => i.path === 'x.id' && /缺少/.test(i.message)));
    assert.ok(S.validate({ id: 'nope', cd: 1, dmg: 1 }, 'x').some(i => i.path === 'x.id' && /未知/.test(i.message)));
    assert.ok(S.validate({ id: 'yin_yang', cd: 1, dmg: 1, bogus: 3 }, 'x').some(i => i.path === 'x.bogus' && /未知参数/.test(i.message)));
    assert.ok(S.validate({ id: 'death_shot', cd: 1, dmg: 1, dmg2: 'a' }, 'x').some(i => i.path === 'x.dmg2'));
    assert.ok(S.validate({ id: 'yin_yang', cd: -1, dmg: 1 }, 'x').some(i => i.path === 'x.cd'));
  });

  t('validate：合法数据返回空问题列表', () => {
    assert.deepEq(S.validate({ id: 'yin_yang', cd: 4000, dmg: 40, enabled: true, cast: 300, range: 620, hits: 1, color: '#f00', dmgColor: '#fff' }, 'p'), []);
    assert.deepEq(S.validate({ id: 'satori_recall', cd: 8000, dmg: 0, hits: 1, copyPool: ['knife'], color: '#fff' }, 'p'), []);
  });

  t('角色校验会报未知技能 id', () => {
    const bad = createEnv({
      characters: { x: { name: 'X', radius: 50, hp: 100, atk: 10, speed: 5, skills: [{ id: 'ghost_skill', cd: 1, dmg: 1 }] } }
    });
    const CC = bad.TBP.require('content/characters');
    assert.ok(CC.issues().some(i => i.path === 'CHARACTERS.x.skills[0].id' && /未知技能/.test(i.message)));
  });
};
