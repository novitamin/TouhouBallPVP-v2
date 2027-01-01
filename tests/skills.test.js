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

  t('模板注册：38 个技能全部迁入，未登记 id 静默跳过', () => {
    assert.deepEq(Registry.ids(), ['alice_dolls', 'alice_goliath', 'boundary_wave', 'cross_slash',
      'death_shot', 'dream_seal', 'dual_spark', 'eirin_arrow', 'eirin_galaxy', 'flower_field',
      'four_of_a_kind', 'ghost_train', 'kaguya_return', 'kaguya_treasure', 'knife', 'laevatein',
      'lunatic_red_eyes', 'maple_fan', 'master_spark', 'meteor', 'mokou_kaifu', 'moses_split',
      'musou_fujin', 'phoenix', 'red_mist', 'sanae_omikuji', 'satori_hypno', 'satori_recall',
      'self_release', 'shiki_judgement', 'shiki_mirror', 'spear', 'subterranean_rose', 'time_stop',
      'visionary_tuning', 'wushouguo', 'yin_yang', 'youmu_rush']);
    assert.eq(Registry.ids().length, 38);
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

    /* 爱丽丝两个技能都已注册 */
    const gm = Game.create({ descriptor: desc('?t=marisa|alice'), seed: 1, mode: 'move' });
    assert.deepEq(gm.units[0].skills.map(s => s.id), ['master_spark', 'meteor']);
    assert.deepEq(gm.units[1].skills.map(s => s.id), ['alice_dolls', 'alice_goliath']);
    assert.eq(typeof gm.units[1].skills[0].def.start, 'function');
    assert.eq(typeof gm.units[1].skills[1].def.start, 'function');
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

  t('冈格尼尔：直飞命中并按实际伤害一半吸血', () => {
    const bus = Events.create();
    const heals = [];
    bus.on('heal', p => heals.push(p.amount));
    const g = Game.create({ descriptor: desc('?t=remilia|marisa'), seed: 13, mode: 'move', events: bus });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 620, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.hp = 700;
    u.target = foe;
    const sp = u.skills.find(s => s.id === 'spear');
    sp.cd = 0;

    Skills.cast(g, u, sp);
    const hpBefore = foe.hp;
    for (let i = 0; i < 200 && foe.hp === hpBefore; i++) g.step(STEP);
    assert.ok(foe.hp < hpBefore, '血枪应命中');
    assert.eq(hpBefore - foe.hp, sp.def.dmg);
    assert.eq(sp.def.dmg, 60);
    assert.ok(heals.indexOf(30) >= 0, '应回复伤害一半（30），实际 ' + JSON.stringify(heals));
    assert.eq(u.hp, 730);
  });

  t('瞬步斩：穿透突进，路径上的敌人各吃一次伤害且不停车', () => {
    const g = Game.create({ descriptor: desc('?t=youmu|marisa,remilia'), seed: 17, mode: 'move' });
    g.startT = 1e9;
    /* 目标 1 在冲刺路径上；目标 2 放在路径侧面（距离在判定半径内，但不会被目标 1 的击退连带撞飞） */
    pin(g, [[0, 250, 700], [1, 500, 700], [2, 560, 850]]);
    const u = g.units[0];
    u.target = g.units[1];
    const rush = u.skills.find(s => s.id === 'youmu_rush');
    rush.cd = 0;

    Skills.cast(g, u, rush);
    assert.ok(u.dash, '瞬发进入突进');
    assert.eq(u.dash.through, true);
    for (let i = 0; i < 40; i++) g.step(STEP);

    assert.eq(1000 - g.units[1].hp, rush.def.dmg, '目标 1 吃伤害');
    assert.eq(1000 - g.units[2].hp, rush.def.dmg, '目标 2 也被穿过并吃伤害');
    assert.eq(g.dmgStats[0].map['瞬步斩'].n, 2);
    assert.eq(g.dmgStats[0].map['瞬步斩'].dmg, rush.def.dmg * 2);
  });

  t('红雾·每人独立：同队两名蕾米各一片共存互不阻挡', () => {
    const g = Game.create({ descriptor: desc('?t=remilia,remilia|reimu,marisa'), seed: 19, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 250, 500], [1, 250, 900], [2, 700, 500], [3, 700, 900]]);
    const a = g.units[0], b = g.units[1];
    a.hp = 600; b.hp = 600;
    a.target = g.units[2]; b.target = g.units[3];
    const ma = a.skills.find(s => s.id === 'red_mist');
    const mb = b.skills.find(s => s.id === 'red_mist');
    ma.cd = 0; mb.cd = 0;

    Skills.cast(g, a, ma);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.eq(g.mists.length, 1);
    assert.eq(g.mists[0].owner, a);

    /* 同一施放者不能叠自己的第二片 */
    ma.cd = 0;
    assert.eq(Skills.cast(g, a, ma), false, '同一蕾米已有自己的红雾时不能再放');

    /* 同队另一名蕾米可放自己的（旧版按队唯一会挡） */
    Skills.cast(g, b, mb);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.eq(g.mists.length, 2, '同队两名蕾米各一片共存');
    assert.ok(g.mists[0].owner === a && g.mists[1].owner === b);

    const e0 = g.units[2], e1 = g.units[3];
    const hpE = [e0.hp, e1.hp];
    for (let i = 0; i < 70; i++) g.step(STEP);
    assert.ok(e0.hp < hpE[0] && e1.hp < hpE[1], '敌方全场掉血');
    assert.ok(a.hp > 600 && b.hp > 600, '己方因红雾回血');
  });

  t('地底蔷薇·非唯一：双方各施放一朵可并存（无全局门闩）', () => {
    const g = Game.create({ descriptor: desc('?t=koishi|koishi'), seed: 23, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 400, 700], [1, 700, 700]]);
    const a = g.units[0], b = g.units[1];
    a.target = b; b.target = a;
    const ra = a.skills.find(s => s.id === 'subterranean_rose');
    const rb = b.skills.find(s => s.id === 'subterranean_rose');
    ra.cd = 0; rb.cd = 0;

    Skills.cast(g, a, ra);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.eq(g.roses.length, 1, '第一朵蔷薇长出');
    assert.ok(Math.abs(g.roses[0].x - b.body.position.x) < 1e-6, '圆心在对手身上');
    assert.ok(g.roses[0].r >= 90);

    Skills.cast(g, b, rb);
    for (let i = 0; i < 31; i++) g.step(STEP);
    assert.eq(g.roses.length, 2, '对手随后也能种自己的花墙，两朵并存');
    assert.ok(g.roses[0].owner === a && g.roses[1].owner === b);
    assert.ok(g.dmgStats[0].casts['地底蔷薇'] === 1 && g.dmgStats[1].casts['地底蔷薇'] === 1);
  });

  t('地底蔷薇·约束与共享伤害冷却（逐朵独立约束 + 全场共享 roseCd）', () => {
    const Prims = TBP.require('core/skill-primitives');
    const bus = Events.create();
    const dmg = [];
    bus.on('damage', p => dmg.push({ amount: p.amount, skill: p.opt && p.opt.skill && p.opt.skill.name }));
    const g = Game.create({ descriptor: desc('?t=koishi|marisa'), seed: 29, mode: 'move', events: bus });
    g.startT = 1e9;
    pin(g, [[0, 300, 400], [1, 700, 700]]);
    const a = g.units[0], foe = g.units[1];
    const rad = foe.def.radius;
    const now = g.time;
    const skill = { name: '地底蔷薇' };
    const r1 = Prims.spawnRose(g, { owner: a, team: 0, skill, x: 700, y: 700, r: 200, color: '#3f8dff', dmg: 20, every: 600, grow: 1, until: now + 5000, goneAt: now + 5500 });
    Prims.spawnRose(g, { owner: a, team: 0, skill, x: 900, y: 700, r: 200, color: '#3f8dff', dmg: 20, every: 600, grow: 1, until: now + 5000, goneAt: now + 5500 });
    g.time += 50;   /* 让花墙长成（grow=1ms） */

    /* 1) 圈内越界（想穿向圈外）→ 被拉回圈内边界 */
    M.Body.setPosition(foe.body, { x: 700 + r1.r - 30, y: 700 });
    M.Body.setVelocity(foe.body, { x: 0, y: 0 });
    Prims.postUpdate(g, STEP);
    const dist = Math.abs(foe.body.position.x - 700);
    assert.ok(dist <= r1.r - rad + 0.5, '越界应被拉回圈内，实际距离 ' + dist);

    /* 2) 贴着内缘朝外压 → 吃一次 20 伤，并设置共享冷却 */
    const innerD = r1.r - rad - 20;   /* 在 touch 与 lim 之间 */
    M.Body.setPosition(foe.body, { x: 700 + innerD, y: 700 });
    M.Body.setVelocity(foe.body, { x: 6, y: 0 });
    const t0 = g.time;
    Prims.postUpdate(g, STEP);
    assert.eq(dmg.length, 1, '压墙应受一次伤害');
    assert.eq(dmg[0].amount, 20);
    assert.eq(dmg[0].skill, '地底蔷薇');
    assert.ok(foe.roseCd > t0, '设置共享冷却');
    assert.eq(foe.hp, 1000 - 20);

    /* 3) 同一时间被另一朵花墙压住 → 共享冷却期间不掉血 */
    const innerD2 = 200 - rad - 20;
    M.Body.setPosition(foe.body, { x: 900 - innerD2, y: 700 });
    M.Body.setVelocity(foe.body, { x: -6, y: 0 });
    Prims.postUpdate(g, STEP);
    assert.eq(dmg.length, 1, '共享冷却：600ms 内另一朵也不造成伤害');
    assert.eq(foe.hp, 1000 - 20);

    /* 4) 冷却结束后另一朵可再次造成伤害 */
    g.time = t0 + 700;
    M.Body.setPosition(foe.body, { x: 900 - innerD2, y: 700 });
    M.Body.setVelocity(foe.body, { x: -6, y: 0 });
    Prims.postUpdate(g, STEP);
    assert.eq(dmg.length, 2, '冷却结束后第二朵花墙可再次造成伤害');
    assert.eq(foe.hp, 1000 - 40);

    /* 5) 到期清空 */
    g.time = now + 6000;
    Prims.postUpdate(g, STEP);
    assert.eq(g.roses.length, 0, '枯萎后实例移除');
  });

  t('流星雨：延时落点范围伤害并附带减速', () => {
    const g = Game.create({ descriptor: desc('?t=marisa|reimu'), seed: 31, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 600, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const mt = u.skills.find(s => s.id === 'meteor');
    mt.cd = 0;

    Skills.cast(g, u, mt);
    for (let i = 0; i < 60 && g.aoes.length === 0; i++) g.step(STEP);
    assert.eq(g.aoes.length, mt.def.hits, '应生成 hits 个延时落点');
    assert.ok(g.aoes.every(a => a.delay > 0), '落点先预告、延时爆炸');
    assert.ok(g.aoes.every(a => a.r >= 85 && a.r <= 130));

    const foeHp0 = foe.hp;
    for (let i = 0; i < 300 && g.aoes.length > 0; i++) g.step(STEP);
    assert.eq(g.aoes.length, 0, '全部落点应爆炸完');
    assert.ok(foe.hp < foeHp0, '对手应在范围内吃到伤害');
    const st = g.dmgStats[0].map['流星雨'];
    assert.ok(st && st.n >= 1, '伤害计入流星雨');
    assert.eq(st.dmg, st.n * mt.def.dmg, '每颗伤害 = 数据 dmg');
    assert.ok(foe.status.some(s => s.id === 'slow' && s.spdMul === 0.55), '命中后附带减速');
  });

  t('十字斩：红白两刀锁定目标，先后各命中一次', () => {
    const g = Game.create({ descriptor: desc('?t=youmu|reimu'), seed: 37, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 620, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const cs = u.skills.find(s => s.id === 'cross_slash');
    cs.cd = 0;
    const slashes = [];
    g.bus.on('slash', p => slashes.push(p));

    Skills.cast(g, u, cs);
    let secondArmed = false;
    for (let i = 0; i < 400 && foe.hp > 1000 - cs.def.dmg * 2; i++) {
      g.step(STEP);
      if (g.slashes.some(s => s.delay === cs.def.slashGap)) secondArmed = true;
    }
    assert.ok(secondArmed, '第二刀带间隔延时');
    assert.eq(slashes.length, 2, '两刀都落地');
    assert.eq(slashes[0].color, cs.def.color, '第一刀红');
    assert.eq(slashes[1].ang, 0, '第二刀横切');
    assert.eq(1000 - foe.hp, cs.def.dmg * 2, '两刀各命中一次');
    assert.eq(g.dmgStats[0].map['十字斩'].n, 2);
  });

  t('死枪：散射光束与追踪蝶弹都能命中，分别按 dmg / dmg2 结算', () => {
    const bus = Events.create();
    const dmg = [];
    bus.on('damage', p => dmg.push({ name: p.opt && p.opt.skill && p.opt.skill.name, amount: p.amount, kind: p.kind }));
    const g = Game.create({ descriptor: desc('?t=yuyuko|reimu'), seed: 41, mode: 'move', events: bus });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const ds = u.skills.find(s => s.id === 'death_shot');
    ds.cd = 0;

    Skills.cast(g, u, ds);
    for (let i = 0; i < 80 && g.projectiles.length === 0; i++) g.step(STEP);
    const bfs = g.projectiles.filter(p => p.style === 'butterfly');
    assert.eq(bfs.length, ds.def.hits2, '蝶弹数量 = 数据 hits2');
    assert.ok(bfs.every(p => p.homing > 0), '蝶弹带追踪');

    for (let i = 0; i < 900 && g.projectiles.length > 0; i++) g.step(STEP);
    const beamsHit = dmg.filter(x => x.name === '死枪' && x.amount === ds.def.dmg).length;
    const bfsHit = dmg.filter(x => x.name === '死枪' && x.amount === ds.def.dmg2).length;
    assert.ok(beamsHit >= 1, '至少中心光束命中');
    assert.ok(bfsHit >= 1, '至少一只蝶弹命中');
    assert.eq(foe.hp, 1000 - (beamsHit * ds.def.dmg + bfsHit * ds.def.dmg2));
  });

  t('弓与箭：三支散射箭张角正确，命中按数据伤害结算', () => {
    const g = Game.create({ descriptor: desc('?t=eirin|reimu'), seed: 43, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 620, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const ea = u.skills.find(s => s.id === 'eirin_arrow');
    ea.cd = 0;

    Skills.cast(g, u, ea);
    for (let i = 0; i < 80 && g.projectiles.length === 0; i++) g.step(STEP);
    const arrows = g.projectiles.filter(p => p.style === 'arrow');
    assert.eq(arrows.length, ea.def.hits, '三支箭');
    const angs = arrows.map(p => Math.atan2(p.vy, p.vx)).sort((a, b) => a - b);
    assert.ok(Math.abs((angs[2] - angs[0]) - ea.def.spread * Math.PI / 180) < 1e-6, '总张角 = spread');

    for (let i = 0; i < 200 && g.projectiles.length > 0; i++) g.step(STEP);
    const st = g.dmgStats[0].map['弓与箭'];
    assert.ok(st && st.n >= 1, '至少中间一箭命中');
    assert.eq(1000 - foe.hp, st.dmg);
    assert.eq(st.dmg, st.n * ea.def.dmg);
  });

  t('无寿国：环绕自己生成 N 只游荡幽灵，碰撞限次且回气后可再次命中', () => {
    const g = Game.create({ descriptor: desc('?t=yuyuko|reimu'), seed: 47, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const w = u.skills.find(s => s.id === 'wushouguo');
    w.cd = 0;
    Skills.cast(g, u, w);
    for (let i = 0; i < 25 && g.projectiles.length === 0; i++) g.step(STEP);
    const ghosts = g.projectiles.filter(p => p.style === 'ghost');
    assert.eq(ghosts.length, w.def.hits, '幽灵数量 = hits');
    assert.ok(ghosts.every(p => p.wander === 1 && p.hitLeft === w.def.hitMax && p.rearmMs === w.def.rearmMs));

    /* 把一只幽灵按在对手身上：命中一次后进入回气，回气结束前不重复结算，
       结束后同一次施放的幽灵已打满 hitMax 次再碰一次就消散 */
    const ghost = ghosts[0];
    const hp0 = foe.hp;
    for (let i = 0; i < 140 && !ghost.dead; i++) {
      ghost.x = foe.body.position.x;
      ghost.y = foe.body.position.y;
      g.step(STEP);
    }
    assert.eq(hp0 - foe.hp, w.def.dmg * w.def.hitMax, '同一只幽灵最多命中 hitMax 次');
    assert.eq(ghost.dead, true, '打满次数后消散');
    const st = g.dmgStats[0].map['无寿国'];
    assert.ok(st && st.n >= 2 && st.dmg === st.n * w.def.dmg);

    /* 游荡到期：没打满次数的幽灵在 dur 后全部消散 */
    pin(g, [[0, 200, 300], [1, 900, 1200]]);
    for (let i = 0; i < 500 && g.projectiles.some(p => p.style === 'ghost'); i++) g.step(STEP);
    assert.eq(g.projectiles.filter(p => p.style === 'ghost').length, 0, '到达存活时长后全部消散');
  });

  t('双重魔炮：分身落在对手侧后方，本体与分身同时开炮各结算一次', () => {
    const g = Game.create({ descriptor: desc('?t=yuka|reimu'), seed: 53, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const ds = u.skills.find(s => s.id === 'dual_spark');
    ds.cd = 0;

    Skills.cast(g, u, ds);
    assert.ok(u._dualEcho, '前摇开场就锁好分身位置');
    const ex = u._dualEcho.x, ey = u._dualEcho.y;
    assert.ok(ey < 700 || ey > 700, '分身在对手侧后方而不是同一条线上');

    u.casting.remain = 0.001;
    g.step(STEP);
    assert.eq(u._dualEcho, null, '开炮后清掉分身引用');
    const st = g.dmgStats[0].map['双重魔炮'];
    assert.ok(st, '两次开火都命中');
    assert.eq(st.n, 2, '两发各结算一次');
    assert.eq(st.dmg, ds.def.dmg * 2);
    assert.eq(1000 - foe.hp, ds.def.dmg * 2);
    assert.ok(ex > 700, '分身站在对手另一侧');
  });

  t('莱瓦汀：扇形 90° 内命中、身后或侧面目标不受伤', () => {
    const g = Game.create({ descriptor: desc('?t=flandre|reimu|marisa'), seed: 59, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 400, 700], [1, 640, 700], [2, 400, 1000]]);
    const u = g.units[0], side = g.units[1], below = g.units[2];
    u.target = side;
    const lv = u.skills.find(s => s.id === 'laevatein');
    lv.cd = 0;

    Skills.cast(g, u, lv);
    u.casting.remain = 0.001;
    g.step(STEP);
    const st = g.dmgStats[0].map['莱瓦汀'];
    assert.ok(st && st.n === 1, '扇面内只命中正前方对手');
    assert.eq(1000 - side.hp, lv.def.dmg);
    assert.eq(below.hp, 1000, '正下方 90° 边界外不受伤');
  });

  t('红叶扇风：三波依次放大，出膛后逐波命中（数据伤害 20/30/40）', () => {
    const g = Game.create({ descriptor: desc('?t=aya|reimu'), seed: 61, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 260, 700], [1, 700, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const mf = u.skills.find(s => s.id === 'maple_fan');
    mf.cd = 0;

    Skills.cast(g, u, mf);
    u.casting.remain = 0.001;
    g.step(STEP);
    const waves = g.projectiles.filter(p => p.style === 'windarc');
    assert.eq(waves.length, 3, '三波风波');
    assert.deepEq(waves.map(p => p.dmg), [mf.def.dmg, mf.def.dmg2, mf.def.dmg3].map((d, i) => d || mf.def.dmg));
    assert.deepEq(waves.map(p => p.r), [mf.def.r, mf.def.r2, mf.def.r3]);
    /* 三波靠 delay 拉开出膛时间（这一帧刚推进过，第二三波剩余延迟各少了一帧） */
    const gap = mf.def.gap;
    assert.eq(waves[0].delay, 0, '第一波立刻出膛');
    assert.ok(Math.abs(waves[1].delay - (gap - STEP)) < 1e-6, '第二波延迟 ≈ gap');
    assert.ok(Math.abs(waves[2].delay - (gap * 2 - STEP)) < 1e-6, '第三波延迟 ≈ 2×gap');

    /* 把双方都按住，三波直线穿过对手位置 → 三波都应命中 */
    for (let i = 0; i < 260 && (g.dmgStats[0].map['红叶扇风'] || { n: 0 }).n < 3; i++) {
      M.Body.setPosition(u.body, { x: 260, y: 700 });
      M.Body.setVelocity(u.body, { x: 0, y: 0 });
      M.Body.setPosition(foe.body, { x: 700, y: 700 });
      M.Body.setVelocity(foe.body, { x: 0, y: 0 });
      g.step(STEP);
    }
    const st = g.dmgStats[0].map['红叶扇风'];
    assert.ok(st, '至少一波命中');
    assert.eq(st.n, 3, '三波都命中');
    assert.eq(st.dmg, (mf.def.dmg || 0) + mf.def.dmg2 + mf.def.dmg3);
  });


  t('花鸟风月：铺花轨迹、开花后敌人掉血减速、施放者回血、花可被打掉', () => {
    const Prims = TBP.require('core/skill-primitives');
    const g = Game.create({ descriptor: desc('?t=yuka|reimu'), seed: 71, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 400, 700], [1, 400, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const ff = u.skills.find(s => s.id === 'flower_field');
    ff.cd = 0;
    u.hp = 400;

    Skills.cast(g, u, ff);
    u.casting.remain = 0.001;
    g.step(STEP);
    assert.eq(g.flowers.length, 1, '起手先长一朵');
    const fl = g.flowers[0];
    assert.ok(u.flowerTrail && u.flowerTrail.left > 0, '铺花窗口已开启');
    assert.eq(fl.owner, u);
    assert.eq(fl.team, u.team);

    /* 把双方按在花心，直到开花后的第一次结算 */
    let ticks = 0;
    for (let i = 0; i < 90 && ticks === 0; i++) {
      M.Body.setPosition(foe.body, { x: fl.x, y: fl.y });
      M.Body.setPosition(u.body, { x: fl.x, y: fl.y });
      g.step(STEP);
      const st = g.dmgStats[0].map['花鸟风月'];
      if (st) ticks = st.n;
      if (g.flowers.indexOf(fl) < 0) break;
    }
    assert.ok(ticks >= 1, '开花后结算伤害');
    assert.eq(1000 - foe.hp, ticks * ff.def.dmg);
    assert.ok(u.hp > 400, '施放者站在花里回血');
    assert.ok(foe.flowerSlow && foe.flowerSlow.until > g.time, '对手被挂减速');
    assert.ok(g.speedOf(foe) < foe.def.speed, '减速后移速下降');

    /* 弹幕也能顺手打到花：直接用原语伤害打空血量 → 花移除且不触发结算 */
    const hpFlower = fl.hp;
    g.applyDamage(u, fl, hpFlower, { kind: 'skill' });
    assert.eq(fl.dead, true);
    assert.eq(g.flowers.indexOf(fl), -1, '花被打掉后移除');
    assert.eq(g.state, 'fight', '花被打掉不触发胜负结算');
    assert.ok(Prims.flowerCovers(fl, fl.x, fl.y) === false, '已凋谢的花不再覆盖任何范围');

    /* 走出一段距离会在轨迹上继续长新花 */
    for (let i = 0; i < 30; i++) {
      M.Body.setPosition(u.body, { x: 400 + (i + 1) * 18, y: 700 });
      g.step(STEP);
    }
    assert.ok(g.flowers.length >= 2, '移动后轨迹继续长花');
  });

  t('壶中银河：椭圆吸人吸弹、每秒结算、到期消失', () => {
    const Prims = TBP.require('core/skill-primitives');
    const g = Game.create({ descriptor: desc('?t=eirin|reimu'), seed: 73, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 400, 700], [1, 800, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const eg = u.skills.find(s => s.id === 'eirin_galaxy');
    eg.cd = 0;

    Skills.cast(g, u, eg);
    u.casting.remain = 0.001;
    g.step(STEP);
    assert.eq(g.galaxies.length, 1, '银河已展开');
    const gal = g.galaxies[0];
    assert.ok(Math.abs(gal.x - 800) < 25 && Math.abs(gal.y - 700) < 25, '中心落在对手脚下');

    /* 把对手放到椭圆外一点 → 被约束在椭圆内 */
    M.Body.setPosition(foe.body, { x: gal.x + gal.rx + 40, y: gal.y });
    M.Body.setVelocity(foe.body, { x: 0, y: 0 });
    for (let i = 0; i < 4; i++) g.step(STEP);
    const qx = (foe.body.position.x - gal.x) / gal.rx;
    const qy = (foe.body.position.y - gal.y) / gal.ry;
    assert.ok(qx * qx + qy * qy <= 1.02, '被约束在椭圆内');

    /* 圈内敌方弹幕被吸向中心并吞掉 */
    const pr = Prims.spawnProjectile(g, {
      owner: foe, team: foe.team, x: gal.x + 160, y: gal.y, vx: 0, vy: 0, r: 10, dmg: 5, life: 8000
    });
    let dist0 = Math.abs(pr.x - gal.x);
    let eaten = false;
    for (let i = 0; i < 240 && !eaten; i++) {
      M.Body.setPosition(foe.body, { x: gal.x, y: gal.y });
      g.step(STEP);
      if (pr.dead || g.projectiles.indexOf(pr) < 0) eaten = true;
      else if (i === 30) assert.ok(Math.abs(pr.x - gal.x) < dist0, '弹幕被拉向中心');
    }
    assert.ok(eaten, '圈内弹幕被吞掉');

    /* 每秒结算：把对手按在中心等到第一次结算 */
    const hp0 = foe.hp;
    for (let i = 0; i < 90 && foe.hp === hp0; i++) {
      M.Body.setPosition(foe.body, { x: gal.x, y: gal.y });
      M.Body.setVelocity(foe.body, { x: 0, y: 0 });
      g.step(STEP);
    }
    assert.eq(hp0 - foe.hp, eg.def.dmg, '每秒结算 dmg');
    assert.eq(g.dmgStats[0].map['壶中银河'].dmg, eg.def.dmg);

    /* 到期消失 */
    for (let i = 0; i < 500 && g.galaxies.length > 0; i++) g.step(STEP);
    assert.eq(g.galaxies.length, 0, '银河到期消失');
  });

  t('凯风快晴：跃起无敌、落地冲击与延迟火墙各结算一次', () => {
    const g = Game.create({ descriptor: desc('?t=mokou|reimu'), seed: 79, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 300, 700], [1, 620, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const kf = u.skills.find(s => s.id === 'mokou_kaifu');
    kf.cd = 0;

    Skills.cast(g, u, kf);
    u.casting.remain = 0.001;
    g.step(STEP);
    assert.ok(u.air, '进入空中状态');
    const air = u.air;
    assert.ok(air.fireAt.x > air.land.x, '火墙炸在对手脚下（比落点更靠对手）');
    assert.ok(u.body.collisionFilter.mask === 0, '空中摘掉碰撞');

    /* 空中无敌：伤害为 0 */
    const hpAir = u.hp;
    assert.eq(g.applyDamage(foe, u, 200, { kind: 'skill' }), 0, '空中不吃伤害');
    assert.eq(u.hp, hpAir);

    /* 空中被按在落点，直到落地：冲击命中一次 + 生成火柱 */
    const landX = air.land.x, landY = air.land.y;
    const fireX = air.fireAt.x, fireY = air.fireAt.y;
    for (let i = 0; i < 80 && u.air; i++) {
      M.Body.setPosition(foe.body, { x: landX, y: landY });
      M.Body.setPosition(u.body, { x: 300, y: 700 });
      g.step(STEP);
    }
    assert.eq(u.air, null, '到时落地');
    /* 落点被同时按在落点的对手占着，物理会把两球推开一小段：只校验确实砸到了落点附近 */
    assert.ok(Math.abs(u.body.position.x - landX) < 120 && Math.abs(u.body.position.y - landY) < 60,
      '归位到落点附近');
    assert.ok(g.erupts.length === 1, '落地后埋下火柱');
    assert.ok(g.dmgStats[0].map['凯风快晴'].n >= 1, '落地冲击已结算');

    /* 把对手按在火墙中心直到火柱喷发：第二段伤害 */
    for (let i = 0; i < 120 && g.dmgStats[0].map['凯风快晴'].n < 2; i++) {
      M.Body.setPosition(foe.body, { x: fireX, y: fireY });
      M.Body.setPosition(u.body, { x: 300, y: 700 });
      g.step(STEP);
    }
    const st = g.dmgStats[0].map['凯风快晴'];
    assert.eq(st.n, 2, '落地冲击 + 火墙各一次');
    assert.eq(st.dmg, kf.def.dmg + kf.def.dmgFire);
    assert.eq(1000 - foe.hp, kf.def.dmg + kf.def.dmgFire);
  });

  t('无双风神：限时强化移速 / 普攻间隔 / 贴身伤害，到期失效', () => {
    const AI = TBP.require('core/ai');
    const g = Game.create({ descriptor: desc('?t=aya|reimu'), seed: 89, mode: 'move' });
    g.startT = 1e9;
    pin(g, [[0, 400, 700], [1, 465, 700]]);
    const u = g.units[0], foe = g.units[1];
    u.target = foe;
    const mf = u.skills.find(s => s.id === 'musou_fujin');
    mf.cd = 0;

    Skills.cast(g, u, mf);
    u.casting.remain = 0.001;
    g.step(STEP);
    assert.ok(u.haste && u.haste.until > g.time, '强化生效');
    assert.eq(g.speedOf(u), u.def.speed * mf.def.spdMul, '移速按 spdMul 提升');
    assert.eq(g.speedOf(foe), foe.def.speed, '对手移速不变');

    /* 普攻间隔倍率：atkCdMul 直接乘在本次普攻设置的冷却上 */
    u.cd = 0; u.recover = 0;
    AI.tryAttack(g, u);
    assert.eq(u.cd, g.rules.cooldown * mf.def.atkCdMul, '普攻间隔乘以 atkCdMul');
    u.haste.atkCdMul = 0.5;
    u.cd = 0; u.recover = 0;
    AI.tryAttack(g, u);
    assert.eq(u.cd, g.rules.cooldown * 0.5, 'atkCdMul=0.5 时间隔减半');

    /* 贴身追加伤害：同一目标在 touchCd 内只吃一次；伤害计入「无双风神」 */
    for (let i = 0; i < 14; i++) {
      M.Body.setPosition(u.body, { x: 400, y: 700 });
      M.Body.setPosition(foe.body, { x: 465, y: 700 });
      M.Body.setPosition(u.body, { x: 400, y: 700 });
      g.step(STEP);
    }
    const st = g.dmgStats[0].map['无双风神'];
    assert.ok(st && st.n === 1, '贴身伤害只结算一次（touchCd 内不重复）');
    assert.eq(st.dmg, mf.def.touchDmg);

    /* 到期：强化自动清空、移速恢复 */
    for (let i = 0; i < 400 && u.haste; i++) {
      M.Body.setPosition(u.body, { x: 400, y: 700 });
      M.Body.setPosition(foe.body, { x: 465, y: 700 });
      g.step(STEP);
    }
    assert.eq(u.haste, null, '强化到期清空');
    assert.eq(g.speedOf(u), u.def.speed, '移速恢复');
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
