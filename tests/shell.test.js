/* tests/shell.test.js — 多页面壳：模式、异变、草稿会话 */
'use strict';
const { assert, createEnv } = require('./_harness');

module.exports = function (t, env) {
  const Muts = env.TBP.require('content/mutations');
  const Modes = env.TBP.require('content/modes');
  const Session = env.TBP.require('app/session');
  const MD = env.TBP.require('core/match-descriptor');

  /* ---------------- 异变 ---------------- */

  t('异变数据 25 条且校验通过', () => {
    assert.eq(Muts.count(), 25);
    assert.eq(Muts.issues().length, 0, JSON.stringify(Muts.issues()));
    assert.ok(Muts.valid());
    assert.eq(Muts.get('hp_double').name, '血厚如山');
    assert.eq(Muts.layerLabel('A'), '装配期');
    assert.eq(Muts.get('nope'), null);
    assert.eq(Muts.has('meteor'), true);
  });

  t('异变冲突判定：同组 / excludes / 同 id', () => {
    assert.ok(Muts.conflict('hp_double', 'hp_half'), '同组 hp 应冲突');
    assert.ok(Muts.conflict('basic_rush', 'no_basic'), 'excludes 应冲突');
    assert.ok(Muts.conflict('no_basic', 'no_basic'), '同 id 应冲突');
    assert.eq(Muts.conflict('hp_double', 'meteor'), false);
  });

  t('随机抽异变：只在可选池内抽、互不冲突、不重复', () => {
    /* 可选池目前只有 cd_half（其余 24 条 available:false 未实装） */
    assert.eq(Muts.selectableCount(), 1);
    assert.deepEq(Muts.list().map(m => m.id), ['cd_half']);
    assert.eq(Muts.listAll().length, 25, '全量数据保留 25 条设计');
    const seq = [0.91, 0.33, 0.67, 0.14, 0.78, 0.42, 0.05, 0.88, 0.21, 0.56];
    let i = 0;
    const rand = () => seq[(i++) % seq.length];
    for (let k = 0; k < 20; k++) {
      const ids = Muts.roll(3, [], rand);
      assert.eq(ids.length, 1, '池子只有 1 张：抽 3 也只给 1（不兜底重复）');
      assert.eq(new Set(ids).size, ids.length, '重复抽取: ' + ids.join(','));
      ids.forEach(id => assert.eq(id, 'cd_half'));
    }
  });

  t('随机抽异变避开 base 里的已有异变', () => {
    const base = ['hp_double'];
    for (let k = 0; k < 30; k++) {
      const ids = Muts.roll(2, base);
      assert.eq(ids.indexOf('hp_double'), -1);
      assert.eq(ids.indexOf('hp_half'), -1, '同组 hp_half 不应被抽到');
    }
  });

  /* ---------------- 模式 ---------------- */

  t('模式注册表：4 个模式，视频导出未开放', () => {
    assert.deepEq(Modes.list().map(m => m.id), ['quick', 'custom', 'random', 'video']);
    assert.eq(Modes.get('video').available, false);
    assert.eq(Modes.ids().indexOf('video'), -1);
    assert.deepEq(Modes.get('quick').teamOptions, [2]);
    assert.eq(Modes.get('quick').muts.max, 0);
    assert.eq(Modes.get('random').fill, 'random');
    assert.eq(Modes.has('nope'), false);
    assert.eq(Modes.get('nope'), null);
  });

  t('模式配置返回副本，改动不影响注册表', () => {
    const copy = Modes.get('quick');
    copy.name = '改坏了';
    copy.teamOptions.push(4);
    assert.eq(Modes.get('quick').name, '快速对战');
    assert.deepEq(Modes.get('quick').teamOptions, [2]);
  });

  /* ---------------- 草稿会话 ---------------- */

  t('草稿默认值：quick = 灵梦 vs 魔理沙，2 队 1 人无异变', () => {
    const d = Session.sanitize({});
    assert.eq(d.mode, 'quick');
    assert.eq(d.teams, 2);
    assert.eq(d.size, 1);
    assert.deepEq([d.grid[0][0], d.grid[1][0]], ['reimu', 'marisa']);
    assert.eq(d.mutCount, 0);
    assert.eq(d.muts.length, 0);
    assert.eq(d.seed, null);
  });

  t('草稿合规：未知角色清空补默认，越界赛制与异变被夹住', () => {
    const d = Session.sanitize({
      mode: 'custom', teams: 9, size: 99,
      grid: [['ghost', 'reimu']],
      mutCount: 9, muts: ['hp_double', 'ghost', 'hp_double']
    });
    assert.eq(d.teams, 4);
    assert.eq(d.size, 4);
    assert.eq(d.grid[0][0], 'marisa', 'ghost 被清空后补未使用的默认角色');
    assert.eq(d.grid[0][1], 'reimu');
    assert.eq(d.mutCount, 3);
    /* hp_double 合法但不在可选池，roll 只能从 cd_half 补 1 张 */
    assert.eq(d.muts.length, 2);
    assert.eq(d.muts[0], 'hp_double');
    assert.eq(d.muts.indexOf('ghost'), -1);
    for (let a = 0; a < d.muts.length; a++) {
      for (let b = a + 1; b < d.muts.length; b++) {
        assert.eq(Muts.conflict(d.muts[a], d.muts[b]), false, d.muts[a] + ' 与 ' + d.muts[b] + ' 冲突');
      }
    }
  });

  t('草稿 → 启动链接 → 解析还原（3 队 × 2 人 + 异变 + 种子）', () => {
    const d = Session.sanitize({
      mode: 'custom', teams: 3, size: 2,
      grid: [['reimu', 'sakuya'], ['marisa', 'remilia'], ['youmu', 'alice']],
      mutCount: 2, muts: ['hp_double', 'meteor'], seed: 424242
    });
    const q = Session.toPlayQuery(d);
    const desc = MD.parseQuery(q);
    assert.deepEq(desc.teams, [['reimu', 'sakuya'], ['marisa', 'remilia'], ['youmu', 'alice']]);
    assert.deepEq(desc.muts, ['hp_double', 'meteor']);
    assert.eq(desc.seed, 424242);
    assert.eq(desc.errors.length, 0);
    assert.eq(q.indexOf('mode='), -1, '默认 fight 不带 mode 参数');
    assert.eq(q.indexOf('mut=hp_double,meteor') >= 0, true);
  });

  t('setup 链接带入阵容：open(mode, search) 优先解析 ?t=', () => {
    const r = Session.open('custom', '?mode=custom&t=reimu,sakuya|marisa,remilia&seed=7&mut=hp_double');
    assert.eq(r.mode.id, 'custom');
    assert.eq(r.draft.teams, 2);
    assert.eq(r.draft.size, 2);
    assert.deepEq(r.draft.grid[0].slice(0, 2), ['reimu', 'sakuya']);
    assert.deepEq(r.draft.grid[1].slice(0, 2), ['marisa', 'remilia']);
    assert.eq(r.draft.mutCount, 1);
    assert.deepEq(r.draft.muts, ['hp_double']);
    assert.eq(r.draft.seed, 7);
  });

  t('setup 链接带入 3 队', () => {
    const r = Session.open('custom', '?t=reimu|marisa|sakuya');
    assert.eq(r.draft.teams, 3);
    assert.eq(r.draft.size, 1);
    assert.deepEq([r.draft.grid[0][0], r.draft.grid[1][0], r.draft.grid[2][0]], ['reimu', 'marisa', 'sakuya']);
  });

  t('setup 链接只带 mut=/seed= 时也生效（无 t= 也认）', () => {
    const r = Session.open('custom', '?mode=custom&mut=giant,hp_double&seed=9');
    assert.eq(r.mode.id, 'custom');
    assert.eq(r.draft.teams, 2);
    assert.eq(r.draft.size, 1);
    assert.deepEq([r.draft.grid[0][0], r.draft.grid[1][0]], ['reimu', 'marisa']);
    assert.eq(r.draft.mutCount, 2);
    assert.deepEq(r.draft.muts, ['giant', 'hp_double']);
    assert.eq(r.draft.seed, 9);
  });

  t('未知模式回退到快速对战并标记 fellBack', () => {
    const r = Session.open('nope', '');
    assert.eq(r.mode.id, 'quick');
    assert.eq(r.fellBack, true);
    assert.eq(r.draft.mode, 'quick');
  });

  t('random 模式进入即随机，同模式保留草稿，换模式重新开始', () => {
    const a = Session.open('random', '');
    assert.eq(a.mode.id, 'random');
    assert.eq(a.draft.teams, 2);
    assert.eq(a.draft.size, 2);
    assert.ok(a.draft.grid[0][0] && a.draft.grid[1][1], '2×2 格子应被随机填满');
    assert.ok(a.draft.muts.length >= 1, 'random 模式应有异变');
    a.draft.grid[0][0] = 'alice';
    Session.save(a.draft);

    const b = Session.open('random', '');
    assert.eq(b.draft.grid[0][0], 'alice', '同模式再进入应保留草稿');

    const c = Session.open('quick', '');
    assert.eq(c.mode.id, 'quick');
    assert.eq(c.draft.grid[0][0], 'reimu');
    assert.eq(c.draft.teams, 2);
  });

  t('重抽一格避开其它可见格已选角色', () => {
    const d = Session.sanitize({
      mode: 'custom', teams: 2, size: 2,
      grid: [['reimu', 'marisa'], ['sakuya', 'remilia']]
    });
    for (let i = 0; i < 40; i++) {
      const prev = d.grid[0][0];
      const id = Session.rollCell(d, 0, 0);
      assert.eq(['marisa', 'sakuya', 'remilia'].indexOf(id), -1, '抽到了其它格已占用的 ' + id);
      assert.eq(id === prev, false, '重抽应换一个角色');
    }
  });

  t('异变数量越界被夹住；可选池不足时按池子大小补齐', () => {
    const d = Session.sanitize({ mode: 'random', mutCount: 99, muts: [] });
    assert.eq(d.mutCount, 3);
    assert.eq(d.muts.length, 1, '可选池只有 cd_half：抽 3 也只给 1');
    const m = Session.sanitize({ mode: 'random', mutCount: -5 });
    assert.eq(m.mutCount, 1);
    assert.eq(m.muts.length, 1);
    const q = Session.sanitize({ mode: 'quick', mutCount: 3, muts: ['hp_double'] });
    assert.eq(q.mutCount, 0);
    assert.eq(q.muts.length, 0);
  });

  t('toDescriptor 剪掉不可见格子（缩小赛制后原选择保留在草稿里）', () => {
    const d = Session.sanitize({
      mode: 'custom', teams: 3, size: 2,
      grid: [['reimu', 'sakuya'], ['marisa', 'remilia'], ['youmu', 'alice']]
    });
    d.teams = 2; d.size = 1;
    const desc = Session.toDescriptor(d);
    assert.deepEq(desc.teams, [['reimu'], ['marisa']]);
    assert.eq(d.grid[2][1], 'alice', '原草稿格子不被抹掉');
    d.teams = 3; d.size = 2;
    const back = Session.toDescriptor(d);
    assert.deepEq(back.teams, [['reimu', 'sakuya'], ['marisa', 'remilia'], ['youmu', 'alice']]);
  });
};
