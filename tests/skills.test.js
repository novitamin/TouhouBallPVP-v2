/* tests/skills.test.js — P3a 技能运行时与原语（注册、装配、释放、投射物/光束/定身） */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const TBP = env.TBP;
  const Skills = TBP.require('core/skills');
  const Registry = TBP.require('core/skill-registry');
  const Game = TBP.require('core/game');
  const Events = TBP.require('core/events');
  const MD = TBP.require('core/match-descriptor');
  const Sim = TBP.require('core/sim');
  const M = env.window.Matter;

  function desc(s) {
    const d = MD.parseQuery(s);
    if (d.errors.length) throw new Error(d.errors.join('; '));
    return d;
  }
  function pin(g, list) {
    list.forEach(function (it) {
      const u = g.units[it[0]];
      M.Body.setPosition(u.body, { x: it[1], y: it[2] });
      M.Body.setVelocity(u.body, { x: 0, y: 0 });
    });
  }
  const STEP = 1000 / 60;

  t('模板注册：已迁入 5 个技能，未迁入的静默跳过', () => {
    assert.deepEq(Registry.ids(), ['dream_seal', 'knife', 'master_spark', 'time_stop', 'yin_yang']);
    const g = Game.create({ descriptor: desc('?t=reimu|sakuya'), seed: 1, mode: 'move' });
    assert.deepEq(g.units[0].skills.map(s => s.id), ['yin_yang', 'dream_seal']);
    assert.deepEq(g.units[1].skills.map(s => s.id), ['time_stop', 'knife']);
    const yy = g.units[0].skills[0];
    assert.eq(yy.def.cd, 4000, '数据覆盖模板默认 cd');
    assert.eq(yy.def.dmg, 40, '数据覆盖模板默认 dmg');
    assert.eq(yy.def.cast, 300);
    assert.eq(typeof yy.def.start, 'function', '模板逻辑保留');
    assert.eq(yy.cd0, 4000);
    assert.ok(yy.cd >= 800 && yy.cd <= 2200, '初始冷却在 800~2200ms 之间');

    /* 魔理沙的 meteor 还没模板：不装、不报错；爱丽丝技能都未迁入 → 空数组 */
    const gm = Game.create({ descriptor: desc('?t=marisa|alice'), seed: 1, mode: 'move' });
    assert.deepEq(gm.units[0].skills.map(s => s.id), ['master_spark']);
    assert.deepEq(gm.units[1].skills, []);
  });

  t('阴阳玉：前摇后出弹、追踪命中、计入伤害统计', () => {
    const bus = Events.create();
    const dmg = [];
    bus.on('damage', function (p) {
      dmg.push({ kind: p.kind, team: p.src.team, amount: p.amount, name: p.opt && p.opt.skill && p.opt.skill.name });
    });
    const g = Game.create({ descriptor: desc('?t=reimu|marisa'), seed: 5, mode: 'move', events: bus });
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const inst = u.skills[0];
    inst.cd = 0;

    assert.eq(Skills.cast(g, u, inst), true);
    assert.eq(inst.cd, 4000, '释放后进入冷却');
    assert.eq(g.dmgStats[0].casts['阴阳玉'], 1);
    assert.ok(u.casting, '300ms 前摇中');
    assert.eq(g.projectiles.length, 0);

    for (let i = 0; i < 20; i++) g.step(STEP);
    assert.eq(g.projectiles.length, 1, '前摇结束出弹');
    assert.eq(g.projectiles[0].style, 'taiji');

    for (let i = 0; i < 240 && dmg.length === 0; i++) g.step(STEP);
    const hit = dmg.find(x => x.kind === 'skill');
    assert.ok(hit, '阴阳玉应命中');
    assert.eq(hit.amount, 40);
    assert.eq(hit.name, '阴阳玉');
    assert.eq(foe.hp, 960);
    assert.eq(g.dmgStats[0].map['阴阳玉'].dmg, 40);
    assert.eq(g.dmgStats[0].map['阴阳玉'].n, 1);
  });

  t('魔炮：蓄力 820ms 后光束直线命中，伤害等于角色数据 dmg', () => {
    const g = Game.create({ descriptor: desc('?t=marisa|reimu'), seed: 7, mode: 'move' });
    pin(g, [[0, 250, 700], [1, 620, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const inst = u.skills[0];
    assert.eq(inst.id, 'master_spark');
    inst.cd = 0;

    Skills.cast(g, u, inst);
    for (let i = 0; i < 50; i++) g.step(STEP);
    assert.eq(1000 - foe.hp, inst.def.dmg, '光束单次命中伤害');
    assert.eq(g.dmgStats[0].map['魔炮'].dmg, inst.def.dmg);
    assert.eq(1000 - foe.hp, 120);
  });

  t('时间停止：定身敌人 3 秒，环形刀阵悬停后齐射命中', () => {
    const g = Game.create({ descriptor: desc('?t=sakuya|reimu'), seed: 11, mode: 'move' });
    pin(g, [[0, 300, 700], [1, 600, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const ts = u.skills.find(s => s.id === 'time_stop');
    ts.cd = 0;

    Skills.cast(g, u, ts);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.ok(g.stunned(foe), '对手应被定身');
    assert.eq(g.tstops.length, 1, '一次施放 = 一个时停实例');
    assert.ok(g.tstops[0].until > g.time);
    assert.eq(g.projectiles.length, 12, '刀阵数量 = hits');
    assert.ok(g.projectiles.every(p => p.style === 'knife' && p.holdUntil === g.tstops[0].until && p.launched === false));

    const pos = { x: foe.body.position.x, y: foe.body.position.y };
    const hpBefore = foe.hp;
    for (let i = 0; i < 60; i++) g.step(STEP);
    assert.ok(Math.abs(foe.body.position.x - pos.x) < 1e-6 && Math.abs(foe.body.position.y - pos.y) < 1e-6,
      '定身期间对手不应移动');
    assert.eq(foe.hp, hpBefore, '时停未结束，刀还没出膛');

    for (let i = 0; i < 600 && (foe.hp === hpBefore || g.stunned(foe)); i++) g.step(STEP);
    assert.ok(foe.hp < hpBefore, '解冻后刀阵应命中');
    assert.eq(g.stunned(foe), false, '定身已结束');
    assert.eq(g.tstops.length, 0, '实例到期后应清空');
  });

  t('时间停止·全局非唯一：同队两人各放一个实例，定身取最晚结束，同队不冻结', () => {
    const g = Game.create({ descriptor: desc('?t=sakuya,sakuya|marisa,remilia'), seed: 21, mode: 'move' });
    pin(g, [[0, 300, 600], [1, 300, 900], [2, 700, 600], [3, 700, 900]]);
    const a = g.units[0], b = g.units[1], foe0 = g.units[2], foe1 = g.units[3];
    a.target = foe0; b.target = foe1;
    const tsA = a.skills.find(s => s.id === 'time_stop');
    const tsB = b.skills.find(s => s.id === 'time_stop');
    tsA.cd = 0; tsB.cd = 0;

    /* 两人前后脚放：第一个实例生效后，同队队友不受定身影响，照样能起手 */
    Skills.cast(g, a, tsA);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.eq(g.tstops.length, 1);
    assert.eq(g.stunned(a), false, '施放者不会被自己的时停定住');
    assert.eq(g.stunned(b), false, '同队队友不受时停影响');
    assert.ok(g.stunned(foe0) && g.stunned(foe1), '敌方全员被定身');

    Skills.cast(g, b, tsB);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.eq(g.tstops.length, 2, '两个时停实例应当并存');
    const latest = Math.max(g.tstops[0].until, g.tstops[1].until);
    assert.ok(g.tstops[0].until !== g.tstops[1].until, '两次施放时间不同 → 结束时间不同');
    assert.eq(g.tstops.length, 2, '没有全局互斥门闩');
    assert.eq(g.projectiles.length, 24, '两份刀阵同时存在：12 + 12');
    assert.eq(g.stunned(b), false, '后放的队友仍不被定身');

    const st0 = foe0.status.find(s => s.id === 'timestop');
    const st1 = foe1.status.find(s => s.id === 'timestop');
    assert.ok(st0 && st1, '敌人身上应有 timestop 状态');
    assert.eq(st0.until, latest, '重叠定身取最晚结束（续到最长，不累加）');
    assert.eq(st1.until, latest);

    /* 到最晚结束时间后：实例清空、敌人解冻、刀阵已齐射并造成伤害 */
    for (let i = 0; i < 800 && (g.tstops.length > 0 || g.stunned(foe0) || g.stunned(foe1)); i++) g.step(STEP);
    assert.eq(g.tstops.length, 0);
    assert.eq(g.stunned(foe0), false);
    assert.eq(g.stunned(foe1), false);
    for (let i = 0; i < 200 && g.projectiles.length > 0; i++) g.step(STEP);
    assert.ok(g.projectiles.length === 0, '刀阵应全部出膛并消散');
    assert.ok(foe0.hp < 1000 || foe1.hp < 1000, '两份刀阵应至少命中一次');
    assert.ok(g.dmgStats[0].casts['时间停止'] === 2, '同队两人各计一次释放');
  });

  t('时间停止·弹幕冻结：任意时停生效期间全场弹幕悬停，结束后恢复飞行', () => {
    const g = Game.create({ descriptor: desc('?t=sakuya,reimu|marisa,remilia'), seed: 31, mode: 'move' });
    pin(g, [[0, 300, 600], [1, 300, 800], [2, 700, 600], [3, 700, 800]]);
    const sak = g.units[0], rein = g.units[1], mar = g.units[2], rem = g.units[3];
    sak.target = mar;

    const Prims = TBP.require('core/skill-primitives');
    const shot = Prims.spawnProjectile(g, {
      owner: mar, team: 1, x: 500, y: 1150, vx: 6, vy: 0, speed: 6,
      r: 10, dmg: 0, color: '#ffffff', life: 6000, style: 'orb'
    });

    const ts = sak.skills.find(s => s.id === 'time_stop');
    ts.cd = 0;
    Skills.cast(g, sak, ts);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.ok(g.tstops.length === 1);
    assert.ok(g.stunned(mar) && g.stunned(rem), '敌方全员被定身');
    assert.eq(g.stunned(rein), false, '己方队友不被定身');

    const frozenAt = shot.x;
    const lifeAt = shot.life;
    for (let i = 0; i < 30; i++) g.step(STEP);
    assert.eq(shot.x, frozenAt, '时停期间全场弹幕（含敌方飞来的）必须冻结');
    assert.eq(shot.life, lifeAt, '冻结期间弹幕寿命暂停');

    /* 等到时停结束（敌人解冻后可能走动；弹幕恢复飞） */
    for (let i = 0; i < 500 && g.tstops.length > 0; i++) g.step(STEP);
    assert.eq(g.tstops.length, 0, '时停实例到期');
    const resumeAt = shot.x;
    for (let i = 0; i < 10; i++) g.step(STEP);
    assert.ok(shot.x > resumeAt, '时停结束后弹幕继续飞行');
  });

  t('梦想封印：前摇后突进撞击命中一次', () => {
    const g = Game.create({ descriptor: desc('?t=reimu|marisa'), seed: 9, mode: 'move' });
    pin(g, [[0, 300, 700], [1, 620, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const ds = u.skills.find(s => s.id === 'dream_seal');
    ds.cd = 0;
    Skills.cast(g, u, ds);
    for (let i = 0; i < 14; i++) g.step(STEP);
    assert.ok(u.dash, '前摇结束后进入突进');
    let hits = 0;
    for (let i = 0; i < 80 && hits === 0; i++) {
      const hpBefore = foe.hp;
      g.step(STEP);
      if (foe.hp < hpBefore) hits++;
    }
    assert.eq(hits, 1, '突进应撞到目标一次');
    assert.eq(1000 - foe.hp, ds.def.dmg);
    assert.eq(ds.def.dmg, 80);
    assert.eq(u.dash, null, '撞到后突进结束');
  });

  t('move 模式只走位：不自动施放、不产生技能伤害', () => {
    const r = Sim.runOne(desc('?t=reimu|sakuya&mode=move'), { seed: 1, rules: { timeLimit: 2000 } });
    assert.eq(r.dmgStats[0].total, 0);
    assert.eq(r.dmgStats[1].total, 0);
    assert.deepEq(r.dmgStats[0].casts, {});
    assert.deepEq(r.dmgStats[1].casts, {});
  });

  t('fight 对局：技能参与战斗、同种子逐字段复现', () => {
    const d = desc('?t=reimu|sakuya&mode=fight');
    const r1 = Sim.runOne(d, { seed: 1 });
    const r2 = Sim.runOne(d, { seed: 1 });
    assert.deepEq(r1, r2);
    const names0 = Object.keys(r1.dmgStats[0].casts || {});
    const names1 = Object.keys(r1.dmgStats[1].casts || {});
    assert.ok(names0.length > 0 || names1.length > 0, '对局中应有技能释放');
    /* 释放次数里有记录的技能名，必须都出现在伤害统计或至少被释放过 */
    names0.concat(names1).forEach(n => assert.ok(n.length > 0));
    /* 换了种子结果应当变化（技能随机冷却 / 追踪等确实吃逻辑随机流） */
    const r3 = Sim.runOne(d, { seed: 2 });
    assert.ok(r1.ms !== r3.ms || r1.hp[0] !== r3.hp[0] || JSON.stringify(r1.dmgStats) !== JSON.stringify(r3.dmgStats),
      '不同种子结果应不同');
  });
};
