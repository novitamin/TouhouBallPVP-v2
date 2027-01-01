/* tests/editor-model.test.js — 编辑器数据模型：草稿 / 校验 / 增删 / 序列化往返 */
'use strict';
const { assert } = require('./_harness');
const fs = require('fs');
const path = require('path');

module.exports = function (t, env) {
  const Model = env.TBP.require('content/editor-model');
  const Chars = env.TBP.require('content/characters');
  const Schema = env.TBP.require('content/skill-schema');

  /* ---------- 载入与隔离 ---------- */

  t('load：19 个角色深拷贝，改草稿不影响源数据', () => {
    const draft = Model.load();
    assert.eq(Object.keys(draft).length, Chars.count());
    assert.eq(Object.keys(draft).length, 19);
    const before = JSON.stringify(Chars.get('reimu'));
    draft.reimu.hp = 999;
    draft.reimu.skills[0].cd = 1;
    assert.eq(JSON.stringify(Chars.get('reimu')), before, '源数据不能被草稿改到');
    assert.eq(Model.original('reimu').hp, 1000, 'original 也是独立副本');
  });

  /* ---------- 校验 ---------- */

  t('validateAll：内置草稿零问题', () => {
    const r = Model.validateAll(Model.load());
    assert.eq(r.ok, true);
    assert.eq(r.issues.length, 0, JSON.stringify(r.issues));
  });

  t('validateAll：负数 HP / 非法 ai / 未知技能 id / 未知参数都能定位到字段', () => {
    const draft = Model.load();
    draft.reimu.hp = -5;
    draft.reimu.ai.aggression = 2;
    draft.reimu.skills[0].id = 'not_a_skill';
    draft.marisa.skills[0].bogus = 1;
    const r = Model.validateAll(draft);
    assert.eq(r.ok, false);
    const find = (p) => r.issues.find((it) => it.path.indexOf(p) >= 0);
    assert.ok(find('CHARACTERS.reimu.hp'), 'hp 问题');
    assert.ok(find('CHARACTERS.reimu.ai.aggression'), 'ai 问题');
    assert.ok(find('CHARACTERS.reimu.skills[0].id'), '未知技能 id 问题');
    assert.ok(find('CHARACTERS.marisa.skills[0].bogus'), '未知参数问题');
  });

  t('validateAll：同角色重复技能 id 允许但给 warn，不判 error', () => {
    const draft = Model.load();
    draft.reimu.skills.push(JSON.parse(JSON.stringify(draft.reimu.skills[0])));
    const r = Model.validateAll(draft);
    assert.eq(r.ok, true, '重复技能只 warn 不 error');
    const warn = r.issues.filter((it) => it.level === 'warn');
    assert.eq(warn.length, 1);
    assert.ok(warn[0].path.indexOf('CHARACTERS.reimu.skills[2].id') >= 0, warn[0].path);
  });

  /* ---------- 修改接口 ---------- */

  t('updateChar / updateSkill：字段级修改，skills/ai 不走通用 patch', () => {
    const draft = Model.load();
    Model.updateChar(draft, 'reimu', { hp: 1200, atk: 25, bogus: 'x' });
    assert.eq(draft.reimu.hp, 1200);
    assert.eq(draft.reimu.atk, 25);
    assert.eq(draft.reimu.bogus, 'x');
    assert.deepEq(draft.reimu.skills, Model.load().reimu.skills, 'skills 不被通用 patch 动');

    Model.updateSkill(draft, 'reimu', 0, { dmg: 66, cd: 2500 });
    assert.eq(draft.reimu.skills[0].dmg, 66);
    assert.eq(draft.reimu.skills[0].cd, 2500);
    assert.eq(Model.updateSkill(draft, 'reimu', 99, { dmg: 1 }), null, '越界返回 null');
  });

  t('addSkill：schema 默认值起板；重复添加被拒绝；removeSkill 可删', () => {
    const draft = Model.load();
    const r = Model.addSkill(draft, 'reimu', 'master_spark');
    assert.eq(r.ok, true);
    const s = draft.reimu.skills[draft.reimu.skills.length - 1];
    assert.eq(s.id, 'master_spark');
    assert.eq(s.cd, Schema.get('master_spark').defaults.cd, 'cd 取 schema 默认值');

    const dup = Model.addSkill(draft, 'reimu', 'master_spark');
    assert.eq(dup.ok, false, '同角色同技能不允许重复添加');
    const unknown = Model.addSkill(draft, 'reimu', 'nope');
    assert.eq(unknown.ok, false, '未知技能 id 被拒绝');

    const n = draft.reimu.skills.length;
    Model.removeSkill(draft, 'reimu', n - 1);
    assert.eq(draft.reimu.skills.length, n - 1);
    assert.eq(Model.removeSkill(draft, 'reimu', 999).ok, false);
  });

  t('updateAi：AI 字段级修改（style / 数值），可整键删除', () => {
    const draft = Model.load();
    Model.updateAi(draft, 'reimu', { aggression: 0.5 });
    assert.eq(draft.reimu.ai.aggression, 0.5);
    assert.eq(draft.reimu.ai.style, 'melee', '原有键不动');
    Model.updateAi(draft, 'marisa', { keepAway: 300, style: 'ranged' });
    assert.eq(draft.marisa.ai.keepAway, 300);
    assert.eq(draft.marisa.ai.style, 'ranged');
    Model.updateAi(draft, 'reimu', { chaos: undefined });
    assert.eq('chaos' in draft.reimu.ai, false, 'undefined = 删除该键');
  });

  t('addChar / removeChar / resetToDefault', () => {
    const draft = Model.load();
    const r = Model.addChar(draft, 'test_clone', 'reimu');
    assert.eq(r.ok, true);
    assert.eq(draft.test_clone.skills.length, draft.reimu.skills.length, '复制模板技能');

    const bad = Model.addChar(draft, 'bad id!', 'reimu');
    assert.eq(bad.ok, false);
    const dup = Model.addChar(draft, 'test_clone', 'reimu');
    assert.eq(dup.ok, false);

    /* 删除保护：只剩一个角色时禁止 */
    const solo = { only: Model.load().only || { name: 'x', skills: [] } };
    assert.eq(Model.removeChar(solo, 'only').ok, false, '只剩 1 个角色时禁止删除');
    assert.eq(Model.removeChar(draft, 'test_clone').ok, true);
    assert.eq(Model.removeChar(draft, 'nobody').ok, false);

    /* 还原：改坏后恢复为内置值 */
    draft.reimu.hp = 1;
    draft.reimu.name = '坏档';
    const rst = Model.resetToDefault(draft, 'reimu');
    assert.eq(rst.ok, true);
    assert.deepEq(draft.reimu, Model.original('reimu'));
    assert.eq(Model.resetToDefault(draft, 'nobody').ok, false);
  });

  /* ---------- 序列化 ---------- */

  t('serialize：不改动时与 js/data/characters-data.js 逐字节一致', () => {
    const draft = Model.load();
    const text = Model.serialize(draft);
    const disk = fs.readFileSync(path.join(__dirname, '..', 'js', 'data', 'characters-data.js'), 'utf8');
    assert.eq(text, disk, 'serialize 输出应与数据文件完全一致');
  });

  t('serialize：输出可被重新求值载入，得到与草稿一致的对象（往返）', () => {
    const draft = Model.load();
    Model.updateChar(draft, 'reimu', { hp: 1500 });
    const text = Model.serialize(draft);
    const w = {};
    (new Function('window', text))(w);
    assert.deepEq(w.CHARACTERS, draft, '序列化 → 再载入 → 对象一致');

    /* 再序列化一次仍逐字节稳定（幂等） */
    assert.eq(Model.serialize(w.CHARACTERS), text);

    /* 载入的副本同样通过全量校验 */
    const r = Model.validateAll(w.CHARACTERS);
    assert.eq(r.ok, true, JSON.stringify(r.issues));
  });

  t('serialize：改动后的输出反映修改，且 characters 校验通过', () => {
    const draft = Model.load();
    Model.updateSkill(draft, 'marisa', 0, { dmg: 90 });
    const text = Model.serialize(draft);
    const w = {};
    (new Function('window', text))(w);
    assert.eq(w.CHARACTERS.marisa.skills[0].dmg, 90);
    assert.eq(Model.validateAll(w.CHARACTERS).ok, true);
  });
};
