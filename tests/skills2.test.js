/* tests/skills2.test.js — P3 后半批技能（人偶 / 审判 / 镜像 / 分身 / 神宝 / 归返 / 本我 / 调律 / 疯狂 / 神签 / 催眠 / 回忆 / 境界波 / 列车） */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const TBP = env.TBP;
  const Skills = TBP.require('core/skills');
  const Game = TBP.require('core/game');
  const Events = TBP.require('core/events');
  const MD = TBP.require('core/match-descriptor');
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
  /* 钉住两个单位跑 n 帧 */
  function pulsing(n, pins, g) {
    for (let i = 0; i < n; i++) { pins(); g.step(STEP); }
  }
  const STEP = 1000 / 60;

  function makeGame(q, seed, mode, bus) {
    return Game.create({ descriptor: desc(q), seed: seed, mode: mode || 'move', events: bus });
  }
  function findSkill(u, id) { return u.skills.find(s => s.id === id); }

  t('人偶操纵：放出上海与蓬莱（伪单位不进 units），飞行后开火，可被打掉', () => {
    const g = makeGame('?t=alice|reimu', 3);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 600, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'alice_dolls');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    assert.ok(u.casting, '前摇中');
    for (let i = 0; i < 24 && g.dolls.length === 0; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
    assert.eq(g.dolls.length, 2, '两具人偶');
    assert.deepEq(g.dolls.map(d => d.kind), ['shanghai', 'hourai']);
    assert.eq(g.units.length, 2, '人偶不进 units');
    assert.eq(g.dolls[0].hp, 80, '血量取数据 dollHp');
    assert.eq(g.dolls[0].doll, true);

    /* 打掉一具：从 g.dolls 摘掉，不参与胜负 */
    const d0 = g.dolls[0];
    g.applyDamage(u, d0, 999, { kind: 'skill' });
    assert.eq(d0.dead, true);
    assert.eq(g.dolls.length, 1, '被打掉后移除');
    assert.eq(g.state, 'fight', '人偶散场不影响对局');

    /* 继续跑：剩下的人偶开火打中对手（伤害统计归到「人偶操纵」） */
    for (let i = 0; i < 260 && foe.hp === 1000; i++) {
      pin(g, [[0, 300, 700], [1, 600, 700]]);
      g.step(STEP);
    }
    assert.ok(foe.hp < 1000, '人偶开火造成伤害');
    assert.ok(g.dmgStats[0].map['人偶操纵'] && g.dmgStats[0].map['人偶操纵'].n >= 1);
  });

  t('歌利亚人偶：落地后朝对手走，贴身引爆（满伤）；被打掉则半伤', () => {
    const g = makeGame('?t=alice|reimu', 4);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'alice_goliath');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 30 && g.dolls.length === 0; i++) { pin(g, [[0, 300, 700], [1, 700, 700]]); g.step(STEP); }
    assert.eq(g.dolls.length, 1);
    assert.ok(g.dolls[0].bomb, '带 bomb 配置');
    assert.eq(g.dolls[0].bomb.dmg, 100, '引爆伤害取数据 dmg');
    assert.eq(g.dolls[0].bomb.halfOnDeath, true);

    /* 走过去引爆：最多 300 帧 */
    for (let i = 0; i < 300 && g.dolls.length > 0; i++) {
      pin(g, [[0, 300, 700], [1, 700, 700]]);
      g.step(STEP);
    }
    assert.eq(g.dolls.length, 0, '已引爆');
    assert.eq(1000 - foe.hp, 100, '贴身引爆满伤 100');
    assert.eq(g.dmgStats[0].map['歌利亚人偶'].n, 1);

    /* 半伤：放出来后直接打掉 */
    const g2 = makeGame('?t=alice|reimu', 4);
    const u2 = g2.units[0], foe2 = g2.units[1];
    pin(g2, [[0, 300, 700], [1, 600, 700]]);
    u2.target = foe2;
    const it2 = findSkill(u2, 'alice_goliath');
    it2.cd = 0;
    Skills.cast(g2, u2, it2);
    for (let i = 0; i < 40 && g2.dolls.length === 0; i++) { pin(g2, [[0, 300, 700], [1, 600, 700]]); g2.step(STEP); }
    assert.eq(g2.dolls.length, 1);
    g2.applyDamage(u2, g2.dolls[0], 999, { kind: 'skill' });
    assert.eq(1000 - foe2.hp, 50, '被击破半伤 50');
  });

  t('十王审判：记录期内敌方伤害，到期一次性返还（返还本身不再记账）', () => {
    const g = makeGame('?t=eiki|reimu', 6);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'shiki_judgement');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 14 && !u.judgement; i++) { pin(g, [[0, 300, 700], [1, 700, 700]]); g.step(STEP); }
    assert.ok(u.judgement, '审判期开启');
    assert.eq(inst.cd = 0, 0);
    /* 记录期内：对手打她 260（100 + 160） */
    g.applyDamage(foe, u, 100, { kind: 'skill' });
    g.applyDamage(foe, u, 160, { kind: 'skill' });
    assert.eq(u.judgement.recorded, 260, '账本累计敌方伤害');
    assert.eq(u.hp, 1000 - 260);
    /* 自己打对手不计入自己的审判账本 */
    g.applyDamage(u, foe, 50, { kind: 'skill' });
    assert.eq(u.judgement.recorded, 260);

    /* 审判期内不能再开一次 */
    assert.eq(Skills.cast(g, u, inst), false, 'want 挡住重复释放');

    /* 到期：返还 260 给对手 */
    for (let i = 0; i < 300 && u.judgement; i++) { pin(g, [[0, 300, 700], [1, 700, 700]]); g.step(STEP); }
    assert.eq(u.judgement, null, '审判已结算');
    assert.eq(foe.hp, 1000 - 50 - 260, '对手吃回 260');
    assert.eq(g.dmgStats[0].map['十王审判'].n, 1);
    assert.eq(g.dmgStats[0].map['十王审判'].dmg, 260);
  });

  t('净颇梨之镜：复制对手镜像（血量 / 技能），可放技能，到期消散', () => {
    const g = makeGame('?t=eiki|reimu', 8, 'fight');
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    const inst = findSkill(u, 'shiki_mirror');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    let m = null;
    for (let i = 0; i < 30 && !m; i++) {
      pin(g, [[0, 300, 700], [1, 700, 700]]);
      g.step(STEP);
      m = g.units.find(x => x.mirror);
    }
    assert.ok(m, '镜像已召唤');
    assert.eq(m.def.clone, true);
    assert.eq(m.hp, 1000, '继承对手当前血量');
    assert.eq(m.team, u.team);
    assert.deepEq(m.skills.map(s => s.id), ['yin_yang', 'dream_seal'], '复制对手技能');
    assert.ok(m.castGate >= g.time, '出场后短暂延迟再考虑出招');

    /* 场上已有自己的镜像：want 挡住 */
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), false);
    /* 镜像真的会放对手的技能（计入 eiki 队统计） */
    for (let i = 0; i < 120; i++) {
      pin(g, [[0, 300, 700], [1, 700, 700]]);
      g.step(STEP);
    }
    const casts = g.dmgStats[0].casts || {};
    assert.ok(casts['阴阳玉'] || casts['梦想封印'], '镜像释放了复制的技能');

    /* 到期消散 */
    for (let i = 0; i < 260 && !m.dead; i++) {
      pin(g, [[0, 300, 700], [1, 700, 700]]);
      g.step(STEP);
    }
    assert.eq(m.dead, true, '镜像到期消散');
    assert.eq(g.state, 'fight', '镜像消散不判负');
  });

  t('四重存在：召出 3 个只会普攻的分身（100 血），4 秒后消散；场上已有分身时不重复放', () => {
    const g = makeGame('?t=flandre|reimu', 10);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 400, 700], [1, 800, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'four_of_a_kind');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 30 && g.units.length === 2; i++) { pin(g, [[0, 400, 700], [1, 800, 700]]); g.step(STEP); }
    const clones = g.units.filter(x => x.def.clone);
    assert.eq(clones.length, 3, '3 个分身');
    clones.forEach(c => {
      assert.eq(c.hp, 100);
      assert.eq(c.hpMax, 100);
      assert.eq(c.def.atk, 10);
      assert.eq(c.skills.length, 0, '分身只会普攻');
      assert.ok(c.summon && c.summon.owner === u);
    });
    assert.eq(g.aliveTeams().length, 2, '分身不计入存活队伍');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), false, '有在场分身时不重复放');

    /* 分身到期：自动消散，不影响胜负 */
    for (let i = 0; i < 300 && g.units.some(x => x.def.clone && !x.dead); i++) {
      pin(g, [[0, 400, 700], [1, 800, 700]]);
      g.step(STEP);
    }
    assert.ok(clones.every(c => c.dead), '分身到期消散');
    assert.eq(g.state, 'fight');
  });

  t('神宝难题：四条分支按血量与距离切换（金刚石+生命泉 / 火蜥蜴盾 / 龙玉 / 玉枝）', () => {
    /* ① 近 & 残血：金刚石减伤 + 回 100 血 */
    {
      const g = makeGame('?t=kaguya|reimu', 12);
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 400, 700], [1, 400, 600]]);
      u.hp = 150; u.target = foe;
      const inst = findSkill(u, 'kaguya_treasure'); inst.cd = 0;
      Skills.cast(g, u, inst);
      for (let i = 0; i < 22 && u.hp === 150; i++) { pin(g, [[0, 400, 700], [1, 400, 600]]); g.step(STEP); }
      assert.eq(u.hp, 250, '残血近战：生命泉 +100');
      const st = u.status.find(s => s.id === 'kaguya_diamond');
      assert.ok(st, '挂上佛体金刚石');
      assert.eq(st.guardMul, 0.7, '受伤倍率 0.7');
      /* 实际减伤：吃 100 只掉 70 */
      g.applyDamage(foe, u, 100, { kind: 'skill' });
      assert.eq(u.hp, 250 - 70);
    }
    /* ② 近 & 血够：火蜥蜴盾范围爆发 */
    {
      const g = makeGame('?t=kaguya|reimu', 12);
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 400, 700], [1, 400, 600]]);
      u.target = foe;
      const inst = findSkill(u, 'kaguya_treasure'); inst.cd = 0;
      Skills.cast(g, u, inst);
      for (let i = 0; i < 22 && foe.hp === 1000; i++) { pin(g, [[0, 400, 700], [1, 400, 600]]); g.step(STEP); }
      assert.eq(1000 - foe.hp, 100, '火蜥蜴盾伤害取数据 shieldDmg');
      assert.eq(g.dmgStats[0].map['神宝难题'].n, 1);
    }
    /* ③ 远 & 中血：五发并列追踪的龙玉 */
    {
      const g = makeGame('?t=kaguya|reimu', 12);
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 300, 700], [1, 800, 700]]);
      u.hp = 400; u.target = foe;
      const inst = findSkill(u, 'kaguya_treasure'); inst.cd = 0;
      Skills.cast(g, u, inst);
      for (let i = 0; i < 22 && g.projectiles.length === 0; i++) { pin(g, [[0, 300, 700], [1, 800, 700]]); g.step(STEP); }
      assert.eq(g.projectiles.length, 5, '五发龙玉');
      assert.ok(g.projectiles.every(p => p.homing === 0.09 && p.r === 30 && p.dmg === 20 && p.style === 'orb'));
      assert.eq(u.hp, 400, '中血不触发生命泉（lowHp 200）');
      /* 龙玉命中：每颗 20 */
      for (let i = 0; i < 80 && foe.hp === 1000; i++) { pin(g, [[0, 300, 700], [1, 800, 700]]); g.step(STEP); }
      assert.ok(foe.hp < 1000);
      assert.eq(g.dmgStats[0].map['神宝难题'].dmg % 20, 0);
    }
    /* ④ 远 & 高血：玉枝（减速 → 转游荡），残血追加生命泉 */
    {
      const g = makeGame('?t=kaguya|reimu', 12);
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 150, 300], [1, 950, 1150]]);
      u.hp = 800; u.target = foe;
      const inst = findSkill(u, 'kaguya_treasure'); inst.cd = 0;
      Skills.cast(g, u, inst);
      for (let i = 0; i < 22 && g.projectiles.length === 0; i++) { pin(g, [[0, 150, 300], [1, 950, 1150]]); g.step(STEP); }
      assert.eq(g.projectiles.length, 5, '五发玉枝');
      assert.ok(g.projectiles.every(p => p.slowAt > 0 && p.slowMs === 800 && p.slowTo === 1.2 && p.turnEvery === 900));
      for (let i = 0; i < 80; i++) { pin(g, [[0, 150, 300], [1, 950, 1150]]); g.step(STEP); }
      const alive = g.projectiles.filter(p => !p.dead);
      assert.ok(alive.length === 5, '远处目标未被命中：五发都还在');
      assert.ok(alive.every(p => p.wander === 1 && p.speed === 1.2), '减速结束后转为游荡');
      /* 低血情形（同距离，hp 150 < lowHp 200）→ 玉枝 + 生命泉 */
      const g2 = makeGame('?t=kaguya|reimu', 12);
      const u2 = g2.units[0], foe2 = g2.units[1];
      pin(g2, [[0, 150, 300], [1, 950, 1150]]);
      u2.hp = 150; u2.target = foe2;
      const it2 = findSkill(u2, 'kaguya_treasure'); it2.cd = 0;
      Skills.cast(g2, u2, it2);
      for (let i = 0; i < 22 && g2.projectiles.length === 0; i++) { pin(g2, [[0, 150, 300], [1, 950, 1150]]); g2.step(STEP); }
      assert.eq(u2.hp, 250, '残血追加生命泉');
    }
  });

  t('永夜归返：血量回到 rewindMs 之前（严格还原）', () => {
    const bus = Events.create();
    const rewinds = [];
    bus.on('rewind', p => rewinds.push(p.diff));
    const g = Game.create({ descriptor: desc('?t=kaguya|reimu'), seed: 15, mode: 'move', events: bus });
    const u = g.units[0], foe = g.units[1];
    const pins = () => pin(g, [[0, 300, 700], [1, 700, 700]]);
    pulsing(30, pins, g);        /* 约 500ms：满血历史 */
    g.applyDamage(foe, u, 300, { kind: 'skill' });
    assert.eq(u.hp, 700);
    pulsing(110, pins, g);       /* 约 1833ms：受伤历史 */
    const inst = findSkill(u, 'kaguya_return');
    inst.cd = 0;
    u.target = foe;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 16 && Math.abs(rewinds.length) === 0; i++) { pins(); g.step(STEP); }
    assert.eq(u.hp, 1000, '回到 3 秒前的满血');
    assert.deepEq(rewinds, [300]);
  });

  t('本我解放：撒 12 颗爱心并隐身（不可被索敌），现身后回收倒流再打一遍', () => {
    const g = makeGame('?t=koishi|reimu', 18);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 650, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'self_release');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 20 && !u.veil; i++) { pin(g, [[0, 300, 700], [1, 650, 700]]); g.step(STEP); }
    assert.ok(u.veil, '已隐身');
    const hearts = g.projectiles.filter(p => p.tag === 'koishi_heart');
    assert.eq(hearts.length, 12, '12 颗爱心');
    assert.ok(hearts.every(p => p.style === 'heart' && p.hitLeft === 6 && p.bounce === 2 && p.r === 30));
    assert.eq(g.nearestEnemy(foe), null, '隐身期间不可被索敌');
    assert.eq(g.enemyOf(foe.team, foe.body.position.x, foe.body.position.y), null, 'enemyOf 也不认隐身者');

    /* 等隐身结束（2 秒）；recallDelay=0 → 立刻回收 */
    let sawRecall = false;
    for (let i = 0; i < 180; i++) {
      pin(g, [[1, 650, 700]]);
      g.step(STEP);
      if (g.projectiles.some(p => p.tag === 'koishi_heart' && p.recall)) sawRecall = true;
      if (!u.veil && sawRecall) break;
    }
    assert.eq(u.veil, null, '隐身结束');
    assert.eq(sawRecall, true, '爱心倒流回收');
    const rec = g.projectiles.filter(p => p.tag === 'koishi_heart' && p.recall);
    assert.ok(rec.length > 0, '场上还有回收中的爱心');
    assert.ok(rec.every(p => p.target === u && p.homing === 0.16 && p.speed === 28 && p.wander === 0 && p.hitList.length === 0));
    assert.ok(g.nearestEnemy(foe) !== null, '现身之后重新可被索敌');
  });

  t('狂视调律：虚影第二枪口；本体追踪弹 / 虚影直线弹，各一对同线先后出膛', () => {
    const g = makeGame('?t=reisen|reimu', 21);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 700, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'visionary_tuning');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    assert.eq(g.echoes.length, 1, '前摇开场就有虚影');
    const e = g.echoes[0];
    /* 虚影站在垂直于弹道的方向（对 (300,700)→(700,700) 是竖直方向 ±210） */
    assert.ok(Math.abs(e.x - 300) < 1e-6 && Math.abs(Math.abs(e.y - 700) - 210) < 1e-6);

    for (let i = 0; i < 22 && g.projectiles.length === 0; i++) { pin(g, [[0, 300, 700], [1, 700, 700]]); g.step(STEP); }
    assert.eq(g.projectiles.length, 4, '两处枪口 × 两发');
    const homingOn = g.projectiles.filter(p => p.homing > 0);
    const straight = g.projectiles.filter(p => p.homing === 0);
    assert.eq(homingOn.length, 2, '本体两发追踪弹');
    assert.eq(straight.length, 2, '虚影两发直线弹');
    assert.ok(homingOn.every(p => p.style === 'bullet' && p.dmg === 10), '伤害取数据 dmg');
    const delays = g.projectiles.map(p => p.delay0).sort((a, b) => a - b);
    assert.deepEq(delays, [0, 0, 130, 130], '同一枪口两发间隔 burstMs=130');
    assert.eq(e.fired, true);

    /* 命中（目标钉在同一直线上）：四发都可命中，计入统计 */
    for (let i = 0; i < 140 && foe.hp === 1000; i++) { pin(g, [[0, 300, 700], [1, 700, 700]]); g.step(STEP); }
    assert.ok(foe.hp < 1000, '子弹命中');
    assert.ok(g.dmgStats[0].map['狂视调律'] && g.dmgStats[0].map['狂视调律'].dmg % 10 === 0);
    /* 虚影过一会儿自动散场 */
    for (let i = 0; i < 120 && g.echoes.length > 0; i++) { pin(g, [[0, 300, 700], [1, 700, 700]]); g.step(STEP); }
    assert.eq(g.echoes.length, 0, '虚影淡出摘除');
  });

  t('幻胧月睨：每次伤害叠疯狂（+5% 伤害 / 每跳掉血），上限 madMax，raw 不叠', () => {
    const g = makeGame('?t=reisen|reimu', 23);
    const u = g.units[0], foe = g.units[1];
    const pins = () => pin(g, [[0, 300, 700], [1, 700, 700]]);
    pins();
    const mad = () => foe.status.find(s => s.id === 'madness');

    g.applyDamage(u, foe, 10, { kind: 'skill' });
    assert.ok(mad(), '首次伤害叠上疯狂');
    assert.eq(mad().stacks, 1);
    assert.ok(Math.abs(mad().dmgOutMul - 1.05) < 1e-9, '每层 +5% 伤害');
    assert.eq(mad().dot, 5, '每跳 5 血（数据 madTickDmg）');

    /* 疯狂挂在中招者身上：他打人也变疼（100 → 105） */
    const hpBefore = u.hp;
    g.applyDamage(foe, u, 100, { kind: 'skill' });
    assert.eq(hpBefore - u.hp, 105, '中招者输出 +5%');

    /* raw（DoT / 自伤）不叠层 */
    const s0 = foe.hp;
    g.applyDamage(u, foe, 5, { kind: 'skill', raw: true });
    assert.eq(mad().stacks, 1, 'raw 不叠层');
    assert.eq(s0 - foe.hp, 5);

    /* 每 1 秒（数据 madTickMs）掉 5 */
    const beforeDot = foe.hp;
    for (let i = 0; i < 65; i++) { pins(); g.step(STEP); }
    assert.eq(beforeDot - foe.hp, 5, '疯狂 DoT 跳一次 5');
    assert.ok(g.dmgStats[0].map['幻胧月睨'] && g.dmgStats[0].map['幻胧月睨'].dmg === 5);

    /* 叠层与上限（数据 madMax 20） */
    for (let i = 0; i < 30; i++) g.applyDamage(u, foe, 1, { kind: 'skill' });
    assert.eq(mad().stacks, 20, '封顶 madMax');
    assert.ok(Math.abs(mad().dmgOutMul - 2.0) < 1e-9, '20 层 = +100%');
    assert.eq(mad().dot, 100, '20 层每跳 100');
  });

  t('摩西开海：光柱 + 左右两道浪；共用命中表（线上只被浪打一次）', () => {
    const g = makeGame('?t=sanae|reimu', 25);
    const u = g.units[0], foe = g.units[1];
    const pins = () => pin(g, [[0, 400, 700], [1, 400, 500]]);
    pins();
    u.target = foe;
    const inst = findSkill(u, 'moses_split');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 30 && g.surges.length === 0; i++) { pins(); g.step(STEP); }
    assert.eq(g.surges.length, 3, '一根光柱 + 两道浪');
    assert.eq(g.surges[0].speed, 0, '光柱不动');
    assert.eq(g.surges[1].speed > 0 && g.surges[2].speed > 0, true);
    assert.eq(g.surges[1].hitList, g.surges[2].hitList, '两道浪共享命中表');

    for (let i = 0; i < 6; i++) { pins(); g.step(STEP); }
    assert.eq(1000 - foe.hp, 140, '线上：光柱 70 + 一道浪 70（另一道被共享表挡掉）');
    assert.eq(g.dmgStats[0].map['摩西开海'].n, 2);

    for (let i = 0; i < 150 && g.surges.length > 0; i++) { pins(); g.step(STEP); }
    assert.eq(g.surges.length, 0, '浪拍岸后碎完清空');
    assert.eq(1000 - foe.hp, 140, '后续不再重复结算');
  });

  t('暴乱神签：三张签依次炸开并结算；三签同卦（大凶）追加自伤与对手回血', () => {
    /* 普通一组：逐张结算，最后 u._omi 清空，统计归属「暴乱神签」 */
    {
      const bus = Events.create();
      const bursts = [], dmgEv = [], healEv = [];
      bus.on('omikujiBurst', p => bursts.push(p.label));
      bus.on('damage', p => dmgEv.push({ src: p.src, tgt: p.tgt, amount: p.amount, name: (p.opt && p.opt.skill && (p.opt.skill.def || p.opt.skill).name) }));
      bus.on('heal', p => healEv.push({ unit: p.unit, amount: p.amount }));
      const g = Game.create({ descriptor: desc('?t=sanae|reimu'), seed: 1, mode: 'move', events: bus });
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 300, 700], [1, 600, 700]]);
      u.target = foe;
      const inst = findSkill(u, 'sanae_omikuji');
      inst.cd = 0;
      assert.eq(Skills.cast(g, u, inst), true);
      for (let i = 0; i < 100 && !u._omi; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
      assert.ok(u._omi, '抽签完成');
      const idx = u._omi.idx.slice();
      const table = inst.def.slip;
      assert.eq(idx.length, 3);
      assert.eq(g.slips.length, 3, '三张签已入场');
      assert.deepEq(g.slips.map(s => s.delay), [0, 300, 600], '依次扔出（间隔 throwGap）');
      assert.deepEq(g.slips.map(s => s.label), idx.map(k => table[k].name));

      for (let i = 0; i < 200 && g.slips.length > 0; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
      assert.eq(g.slips.length, 0);
      assert.eq(u._omi, null, '三张结算完关闭读数');
      assert.eq(bursts.length, 3, '三张各自炸开一次');
      assert.deepEq(bursts, idx.map(k => table[k].name));

      /* 事件与血量对账（考虑破防放大：applyDamage 的 amount 就是实际伤害） */
      const dmgToFoe = dmgEv.filter(e => e.tgt === foe).reduce((s, e) => s + e.amount, 0);
      const dmgToSelf = dmgEv.filter(e => e.tgt === u).reduce((s, e) => s + e.amount, 0);
      const same = idx[0] === idx[1] && idx[1] === idx[2];
      if (same && idx[0] === 0 && dmgEv.some(e => e.tgt === foe && e.amount === inst.def.tripleDmg)) {
        /* 三大吉：追加伤害 */
      }
      /* 按档位表回放结算顺序（大吉先伤害 → 挂破防 → 回血 → 自伤），与事件对账 */
      const healedSelf = healEv.filter(e => e.unit === u).reduce((s, e) => s + e.amount, 0);
      const healedFoe = healEv.filter(e => e.unit === foe).reduce((s, e) => s + e.amount, 0);
      assert.eq(1000 - foe.hp, Math.min(1000, dmgToFoe) - healedFoe, '对手掉血 = 伤害 - 对其回血');
      assert.eq(1000 - u.hp, dmgToSelf - healedSelf, '自身掉血 = 自伤 - 自身回血');
      assert.ok(dmgEv.filter(e => e.tgt === foe || e.tgt === u).every(e => e.name === '暴乱神签'), '全部伤害归属暴乱神签');
      assert.ok(g.dmgStats[0].casts['暴乱神签'] === 1);
    }

    /* 三签同卦（大凶）：seed 105 → [4,4,4]，追加 80 自伤 + 对手回血 100 */
    {
      const g = makeGame('?t=sanae|reimu', 105);
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 300, 700], [1, 600, 700]]);
      foe.hp = 500;
      u.target = foe;
      const inst = findSkill(u, 'sanae_omikuji');
      inst.cd = 0;
      Skills.cast(g, u, inst);
      for (let i = 0; i < 100 && !u._omi; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
      assert.deepEq(u._omi.idx, [4, 4, 4], '该种子抽出三大凶');
      const table = inst.def.slip;
      assert.eq(table[4].dmg, 0);
      assert.eq(table[4].self, 50);
      for (let i = 0; i < 240 && g.slips.length > 0; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
      assert.eq(1000 - u.hp, 3 * 50 + inst.def.tripleSelf, '三次自伤 + 同卦追加自伤');
      assert.eq(foe.hp, 500 + inst.def.tripleHeal, '三大凶让对手回血');
      assert.ok(u.status.find(s => s.id === 'slip_slow'), '大凶自减速标记');
      /* 确定性 */
      const g2 = makeGame('?t=sanae|reimu', 105);
      pin(g2, [[0, 300, 700], [1, 600, 700]]);
      g2.units[1].hp = 500;
      g2.units[0].target = g2.units[1];
      const i2 = findSkill(g2.units[0], 'sanae_omikuji'); i2.cd = 0;
      Skills.cast(g2, g2.units[0], i2);
      for (let i = 0; i < 340; i++) { pin(g2, [[0, 300, 700], [1, 600, 700]]); g2.step(STEP); }
      assert.eq(g2.units[0].hp, u.hp);
      assert.eq(g2.units[1].hp, foe.hp);
    }

    /* 三签同卦（大吉）：把档位表临时改成 2 档且只会抽到第 0 档 → 追加伤害 */
    {
      const bus = Events.create();
      const dmgEv = [];
      bus.on('damage', p => { if (p.tgt !== p.src) dmgEv.push(p.amount); });
      const g = Game.create({ descriptor: desc('?t=sanae|reimu'), seed: 1, mode: 'move', events: bus });
      const u = g.units[0], foe = g.units[1];
      pin(g, [[0, 300, 700], [1, 600, 700]]);
      u.target = foe;
      const inst = findSkill(u, 'sanae_omikuji');
      inst.cd = 0;
      inst.def.slip = [
        { name: '大吉', color: '#ff8a1e', p: 1, dmg: 100, self: 0, heal: 0, vuln: 1.3, slow: 1 },
        { name: '凶', color: '#e63b2e', p: 0, dmg: 0, self: 0, heal: 0, vuln: 1, slow: 1 }
      ];
      Skills.cast(g, u, inst);
      for (let i = 0; i < 100 && !u._omi; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
      assert.deepEq(u._omi.idx, [0, 0, 0]);
      for (let i = 0; i < 240 && g.slips.length > 0; i++) { pin(g, [[0, 300, 700], [1, 600, 700]]); g.step(STEP); }
      assert.eq(dmgEv.length, 4, '三张签各一次 + 三签同卦追加一次');
      assert.ok(dmgEv[3] >= inst.def.tripleDmg, '追加伤害 = tripleDmg（命中时破防会放大）');
      assert.eq(1000 - foe.hp, dmgEv.reduce((s, x) => s + x, 0));
      assert.ok(foe.status.find(s => s.id === 'vuln'), '大吉破防标记');
    }
  });

  t('催眠术：减速 50%、技能伤害 ×0.8、每秒掉血；重复命中刷新不叠层', () => {
    const g = makeGame('?t=satori|reimu', 27);
    const u = g.units[0], foe = g.units[1];
    const pins = () => pin(g, [[0, 300, 700], [1, 600, 700]]);
    pins();
    u.target = foe;
    const inst = findSkill(u, 'satori_hypno');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    for (let i = 0; i < 22 && !foe.status.find(s => s.id === 'hypno'); i++) { pins(); g.step(STEP); }
    const st = foe.status.find(s => s.id === 'hypno');
    assert.ok(st, '挂上催眠标记');
    assert.eq(g.speedOf(foe), foe.def.speed * 0.5, '移速减半');

    /* 被催眠者放技能伤害 ×0.8（读攻击方标记；普攻不受影响） */
    const hp0 = u.hp;
    g.applyDamage(foe, u, 100, { kind: 'skill' });
    assert.eq(hp0 - u.hp, 80, '技能伤害 100 → 80');
    const hp1 = u.hp;
    g.applyDamage(foe, u, 100, { kind: 'hit' });
    assert.eq(hp1 - u.hp, 100, '普攻不受催眠影响');

    /* 每秒 40 持续伤害，归到「催眠术」名下（前面两次受击带命中停顿，多跑几帧） */
    const hpFoe0 = foe.hp;
    for (let i = 0; i < 80; i++) { pins(); g.step(STEP); }
    assert.eq(hpFoe0 - foe.hp, 40, '1 秒跳 40');
    assert.eq(g.dmgStats[0].map['催眠术'].dmg, 40);

    /* 刷新而非叠层 */
    inst.cd = 0;
    Skills.cast(g, u, inst);
    for (let i = 0; i < 22; i++) { pins(); g.step(STEP); }
    assert.eq(foe.status.filter(s => s.id === 'hypno').length, 1, '同名标记只有一条');
  });

  t('恐怖回忆：复制对手随机一个可复制技能并原样放出；白名单过滤读不到', () => {
    /* 正常：从灵梦技能里抽一个，成功复写并走正规施法 */
    const g = makeGame('?t=satori|reimu', 29);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 600, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'satori_recall');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    const copied = [];
    for (let i = 0; i < 120; i++) {
      pin(g, [[0, 300, 700], [1, 600, 700]]);
      g.step(STEP);
      if (i > 25) {
        const c = g.dmgStats[0].casts || {};
        if (c['阴阳玉']) copied.push('阴阳玉');
        if (c['梦想封印']) copied.push('梦想封印');
      }
    }
    assert.ok(copied.length >= 1, '复制的技能已释放');
    assert.deepEq(u.skills.map(s => s.id), ['satori_hypno', 'satori_recall'], '自身技能表不被替换');
    /* 复写出的技能真的产生效果（弹幕 / 突进 / 伤害至少出现一种） */
    const fired = g.dmgStats[0].casts['阴阳玉'] || g.dmgStats[0].casts['梦想封印'];
    assert.ok(fired >= 1);
    /* 同种子确定性 */
    const gA = makeGame('?t=satori|reimu', 29), gB = makeGame('?t=satori|reimu', 29);
    [gA, gB].forEach(x => {
      pin(x, [[0, 300, 700], [1, 600, 700]]);
      x.units[0].target = x.units[1];
      const it = findSkill(x.units[0], 'satori_recall'); it.cd = 0;
      Skills.cast(x, x.units[0], it);
      for (let i = 0; i < 100; i++) { pin(x, [[0, 300, 700], [1, 600, 700]]); x.step(STEP); }
    });
    assert.deepEq(gA.dmgStats[0].casts, gB.dmgStats[0].casts);
    assert.eq(gA.units[1].hp, gB.units[1].hp);

    /* 白名单只有被拉黑的 phoenix → 池子为空：不发任何技能，触发 recallEmpty */
    const bus = Events.create();
    let emptyEvents = 0;
    bus.on('recallEmpty', () => emptyEvents++);
    const g2 = Game.create({ descriptor: desc('?t=satori|mokou'), seed: 29, mode: 'move', events: bus });
    const u2 = g2.units[0], foe2 = g2.units[1];
    pin(g2, [[0, 300, 700], [1, 600, 700]]);
    u2.target = foe2;
    const it2 = findSkill(u2, 'satori_recall');
    it2.def.copyPool = ['phoenix'];
    it2.cd = 0;
    Skills.cast(g2, u2, it2);
    for (let i = 0; i < 30; i++) { pin(g2, [[0, 300, 700], [1, 600, 700]]); g2.step(STEP); }
    assert.eq(emptyEvents, 1, '读不到（池子为空）');
    assert.eq(u2.casting, null, '没有进入复写施法');
    assert.deepEq(g2.dmgStats[0].casts, { '恐怖回忆': 1 });
  });

  t('境界波：前摇尾巴撕开两道隙间，瞬移到至少一个擂台宽之外，放出结界波（撞墙反射、单目标封顶）', () => {
    const g = makeGame('?t=yukari|reimu', 31);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 180, 320], [1, 900, 1100]]);
    u.target = foe;
    const inst = findSkill(u, 'boundary_wave');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    let sawGaps = false;
    for (let i = 0; i < 40 && g.waves.length === 0; i++) {
      if (g.waves.length === 0) pin(g, [[0, 180, 320], [1, 900, 1100]]);
      g.step(STEP);
      if (g.gaps.length >= 2) sawGaps = true;
    }
    assert.eq(sawGaps, true, '瞬移前已撕开两道隙间');
    assert.eq(g.waves.length, 1, '结界波已放出');
    const w = g.waves[0];
    assert.eq(w.rings.length, 1, '数据 waveCount=1');
    assert.eq(w.bounces, 1, '撞墙反射一次');
    assert.eq(w.hitMax, 6, '单目标封顶 6 下');
    assert.eq(w.width, 22);
    assert.eq(w.dmg, 20, '伤害取数据 dmg');
    const moved = Math.hypot(u.body.position.x - 180, u.body.position.y - 320);
    assert.ok(moved >= 920 - 1, '瞬移距离 ≥ 一个擂台宽（实际 ' + Math.round(moved) + '）');

    /* 波扫过钉住的对手：造成伤害并最多 6 下 */
    for (let i = 0; i < 200; i++) {
      pin(g, [[1, 900, 1100]]);
      g.step(STEP);
    }
    assert.ok(foe.hp < 1000, '结界波命中');
    assert.ok(g.dmgStats[0].map['境界波'].n >= 1 && g.dmgStats[0].map['境界波'].n <= 6, '命中次数受 hitMax 限制');
    assert.eq(g.dmgStats[0].map['境界波'].dmg, g.dmgStats[0].map['境界波'].n * 20);
    assert.eq(g.waves.length, 0, '波按时间收场');
  });

  t('废弃列车：矩形车体撞中对手一次，顶着推到墙上松开，自己飞出边界', () => {
    const g = makeGame('?t=yukari|reimu', 33);
    const u = g.units[0], foe = g.units[1];
    pin(g, [[0, 300, 700], [1, 800, 700]]);
    u.target = foe;
    const inst = findSkill(u, 'ghost_train');
    inst.cd = 0;
    assert.eq(Skills.cast(g, u, inst), true);
    let pushed = false;
    let maxX = 0;
    for (let i = 0; i < 340; i++) {
      if (foe.hp === 1000) pin(g, [[0, 300, 700], [1, 800, 700]]);
      g.step(STEP);
      if (foe.trainPush) pushed = true;
      if (foe.body.position.x > maxX) maxX = foe.body.position.x;
    }
    assert.eq(foe.hp, 1000 - 120, '撞击伤害取数据 dmg（只一次）');
    assert.eq(pushed, true, '撞中后进入顶着走状态');
    assert.eq(foe.trainPush, false, '到墙后松开');
    assert.ok(maxX > 880, '被顶到右侧墙边（最远 x=' + Math.round(maxX) + '）');
    assert.eq(g.dmgStats[0].map['废弃列车'].n, 1);
    assert.eq(g.trains.length, 0, '列车飞出边界后清空');
  });

  t('不死鸟：首次致死不判负 → 炸开击退 → 2 秒后带火复活（加速/普攻抬档/自燃/灼烧/狂化），第二次死亡才真死', () => {
    const bus = Events.create();
    let drains = 0, revives = 0;
    bus.on('flameDrain', () => drains++);
    bus.on('phoenixRevive', () => revives++);
    const g = Game.create({ descriptor: desc('?t=mokou|reimu'), seed: 41, mode: 'move', events: bus });
    const u = g.units[0], foe = g.units[1];
    const pins = () => pin(g, [[0, 300, 700], [1, 470, 700]]);
    pins();

    /* 致死一击：不判负，进入火茧 */
    g.applyDamage(foe, u, 9999, { kind: 'skill' });
    assert.eq(u.dead, true, '火茧中（dead）');
    assert.eq(u.phoenixUsed, true, '每人一次');
    assert.eq(g.state, 'fight', '不判负');
    assert.ok(u.reviveAt > g.time, '等待复活');
    assert.eq(g.nearestEnemy(foe), null, '火茧中不可被索敌');
    assert.eq(g.applyDamage(foe, u, 100, { kind: 'skill' }), 0, '火茧中不吃伤害');
    assert.ok(foe.body.velocity.x > 1, '炸开击退（dmg 0 时只击退）');

    /* 2 秒后复活 */
    for (let i = 0; i < 160 && u.dead; i++) { pins(); g.step(STEP); }
    assert.eq(u.dead, false, '已复活');
    assert.eq(revives, 1);
    assert.eq(u.hp, 450, '复活血量取数据 reviveHp');
    assert.eq(u.reviveBuff, 2, '复活加速倍率取数据 spdMul');
    assert.eq(g.speedOf(u), u.def.speed * 2, '移速 ×2');
    assert.eq(u.atkNow, 20, '普攻抬到 atkAfter');
    assert.ok(u.flameDrain && u.aura && u.rage, '自燃 / 灼烧 / 狂化都就位');
    assert.eq(g.state, 'fight');

    /* 自燃 + 贴近灼烧 */
    const hpU = u.hp, hpF = foe.hp;
    for (let i = 0; i < 100; i++) { pins(); g.step(STEP); }
    assert.ok(u.hp < hpU, '自燃掉血');
    assert.ok(drains >= 1);
    assert.ok(foe.hp < hpF, '贴身灼烧伤害');
    assert.ok(g.dmgStats[0].map['不死鸟'] && g.dmgStats[0].map['不死鸟'].dmg % 15 === 0, '灼烧归到不死鸟');
    assert.eq(u.hp, hpU - drains * 20, '自燃每跳 20（数据 drain）');

    /* 第二次死亡：真正阵亡并判负 */
    g.applyDamage(foe, u, 99999, { kind: 'skill' });
    assert.eq(u.dead, true);
    assert.ok(!u.reviveAt, '不再复活');
    assert.eq(g.state, 'over', '判负');
    assert.eq(g.winner, 1, '对手获胜');
  });
};
