/* tests/codex.test.js — 图鉴展示数据：characters × skill-schema 联合拼接 */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const Codex = env.TBP.require('content/codex');
  const Chars = env.TBP.require('content/characters');

  const entries = Codex.buildEntries();
  const maxes = Codex.maxes(entries);

  t('buildEntries：19 个角色全部有名字与颜色', () => {
    assert.eq(entries.length, Chars.count());
    assert.eq(entries.length, 19);
    entries.forEach((e) => {
      assert.ok(e.name && e.name.trim(), '角色 ' + e.id + ' 缺名字');
      assert.ok(e.color, '角色 ' + e.id + ' 缺颜色');
      assert.ok(e.trait && e.trait.indexOf(' · ') > 0, '角色 ' + e.id + ' 缺定位');
    });
  });

  t('全部 38 条技能都有名字与描述（schema 单源）', () => {
    let total = 0;
    entries.forEach((e) => e.skills.forEach((s) => {
      total++;
      assert.ok(s.name && s.name !== s.id, e.id + ' 的技能 ' + s.id + ' 名字应来自 schema');
      assert.ok(s.desc && s.desc.trim(), e.id + ' 的技能 ' + s.id + ' 缺描述');
      assert.eq(s.missing, false, '技能 ' + s.id + ' 不应缺模板');
    }));
    assert.eq(total, 38);
  });

  t('技能 rows：通用行带中文标签，值来自生效数据（含默认值合并）', () => {
    const reimu = entries.find((e) => e.id === 'reimu');
    const yy = reimu.skills.find((s) => s.id === 'yin_yang');
    assert.eq(yy.name, '阴阳玉');
    const rowOf = (k) => yy.rows.find((r) => r.key === k);
    assert.eq(rowOf('cd').text, '4s');
    assert.ok(rowOf('range'), '阴阳玉应显示射程');
    assert.ok(!rowOf('hits'), '单段技能不显示段数');

    /* 灵梦数据里 dmg=40 覆盖模板默认 50 → 展示生效值 40 */
    assert.eq(rowOf('dmg').value, 40);

    /* 有专属字段的技能（如 time_stop 无专属、master_spark 无；用 sanae_omikuji 或 koishi_rose 类） */
    const withFields = [];
    entries.forEach((e) => e.skills.forEach((s) => {
      if (s.rows.some((r) => ['cd', 'cast', 'range', 'dmg', 'hits'].indexOf(r.key) < 0)) {
        withFields.push(e.id + '/' + s.id + ':' + s.rows.map((r) => r.key).join(','));
      }
    }));
    assert.ok(withFields.length >= 2, '至少有 2 个技能带专属字段行，实际: ' + withFields.join('; '));
  });

  t('maxes：各指标为全体最大值且为正', () => {
    ['hp', 'atk', 'speed', 'radius', 'dmg', 'cd'].forEach((k) => {
      assert.ok(maxes[k] > 0, 'maxes.' + k + ' 应为正');
    });
    assert.ok(entries.every((e) => e.hp <= maxes.hp), 'hp 不超过最大值');
    let dmgMax = 0;
    entries.forEach((e) => e.skills.forEach((s) => s.rows.forEach((r) => {
      if (r.key === 'dmg') dmgMax = Math.max(dmgMax, Number(r.value) || 0);
    })));
    assert.eq(maxes.dmg, dmgMax);
  });

  t('matchQuery：角色名 / id / 技能名都能命中', () => {
    const reimu = entries.find((e) => e.id === 'reimu');
    assert.eq(Codex.matchQuery(reimu, ''), true);
    assert.eq(Codex.matchQuery(reimu, '灵梦'), true);
    assert.eq(Codex.matchQuery(reimu, 'REIMU'), true);
    assert.eq(Codex.matchQuery(reimu, '梦想封印'), true);
    assert.eq(Codex.matchQuery(reimu, '魔炮'), false, '灵梦不该匹配到魔理沙的魔炮');
    const marisa = entries.find((e) => e.id === 'marisa');
    assert.eq(Codex.matchQuery(marisa, '魔炮'), true);
  });

  t('mutationGroups：25 条异变按 A/B/C 分层且不重不漏', () => {
    const groups = Codex.mutationGroups();
    assert.eq(groups.length, 3);
    const total = groups.reduce((n, g) => n + g.items.length, 0);
    assert.eq(total, 25);
    groups.forEach((g) => assert.ok(g.label, '层级 ' + g.layer + ' 应有中文标签'));
  });

  t('buildEntries 返回深拷贝：改展示数据不影响角色源数据', () => {
    const before = JSON.stringify(Chars.get('reimu'));
    entries[0].name = 'X';
    entries[0].skills[0].rows.push({ key: 'zzz', label: 'zzz', value: 1, text: '1' });
    assert.eq(JSON.stringify(Chars.get('reimu')), before);
  });
};
