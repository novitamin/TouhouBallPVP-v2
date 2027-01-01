/* tests/characters.test.js — 角色数据接入与校验 */
'use strict';
const { assert, createEnv } = require('./_harness');

module.exports = function (t, env) {
  const Chars = env.TBP.require('content/characters');

  t('仓库自带角色数据完整且通过校验', () => {
    assert.eq(Chars.count(), 19);
    assert.eq(Chars.issues().length, 0, JSON.stringify(Chars.issues(), null, 2));
    assert.ok(Chars.valid());
  });

  t('ids / has / get / resolve', () => {
    const ids = Chars.ids();
    assert.ok(ids.includes('reimu') && ids.includes('marisa') && ids.includes('koishi'));
    assert.ok(Chars.has('reimu'));
    assert.eq(Chars.has('not_exist'), false);
    assert.eq(Chars.get('not_exist'), null);
    const r = Chars.get('reimu');
    assert.eq(r.name, '博丽灵梦');
    assert.ok(Array.isArray(r.skills) && r.skills.length >= 1);
    assert.deepEq(Chars.resolve(['reimu', 'ghost', 'marisa']), ['reimu', 'marisa']);
  });

  t('重复角色 id 允许（同队镜像合法）', () => {
    assert.deepEq(Chars.resolve(['reimu', 'reimu']), ['reimu', 'reimu']);
  });

  t('非法角色数据能定位到具体字段', () => {
    const bad = createEnv({
      characters: {
        broken: { name: '', radius: -1, hp: 0, atk: 'x', speed: 0, skills: [{ id: '', cd: -1, dmg: -1, hits: 0 }] }
      }
    });
    const C = bad.TBP.require('content/characters');
    assert.eq(C.valid(), false);
    const paths = C.issues().map(i => i.path);
    ['CHARACTERS.broken.name', 'CHARACTERS.broken.radius', 'CHARACTERS.broken.hp',
      'CHARACTERS.broken.atk', 'CHARACTERS.broken.speed',
      'CHARACTERS.broken.skills[0].id', 'CHARACTERS.broken.skills[0].cd',
      'CHARACTERS.broken.skills[0].dmg', 'CHARACTERS.broken.skills[0].hits'].forEach(p => {
      assert.ok(paths.includes(p), '缺少问题项: ' + p);
    });
  });

  t('非法 id 字符会被报告', () => {
    const bad = createEnv({
      characters: { 'bad id!': { name: 'x', radius: 50, hp: 100, atk: 10, speed: 5, skills: [] } }
    });
    const C = bad.TBP.require('content/characters');
    assert.ok(C.issues().some(i => /id 只能包含/.test(i.message)));
  });
};
