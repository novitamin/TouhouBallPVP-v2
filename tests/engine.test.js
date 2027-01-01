/* tests/engine.test.js — P2 确定性对局引擎切片（无渲染） */
'use strict';
const { assert } = require('./_harness');

module.exports = function (t, env) {
  const TBP = env.TBP;
  const Game = TBP.require('core/game');
  const Sim = TBP.require('core/sim');
  const Roster = TBP.require('content/roster');
  const MD = TBP.require('core/match-descriptor');
  const Events = TBP.require('core/events');
  const Chars = TBP.require('content/characters');

  function desc(s) {
    const d = MD.parseQuery(s);
    if (d.errors.length) throw new Error(d.errors.join('; '));
    return d;
  }

  t('模拟：同种子同结果（逐字段复现）', () => {
    const d = desc('?t=reimu|sakuya&mode=fight');
    const r1 = Sim.runOne(d, { seed: 987654321 });
    const r2 = Sim.runOne(d, { seed: 987654321 });
    assert.deepEq(r1, r2);
    assert.eq(r1.seed, 987654321);
    assert.ok(r1.winner === 0 || r1.winner === 1);
  });

  t('模拟：换种子 = 换一局（随机流确实生效）', () => {
    const d = desc('?t=reimu|sakuya&mode=fight');
    const r1 = Sim.runOne(d, { seed: 1 });
    const r2 = Sim.runOne(d, { seed: 2 });
    assert.ok(r1.ms !== r2.ms || r1.hp[0] !== r2.hp[0] || r1.steps !== r2.steps,
      '种子 1 与 2 的结果完全一致，随机流可能没参与');
  });

  t('1v1 fight：KO 收场，普攻伤害 / 次数 / 统计一致', () => {
    const d = desc('?t=reimu|marisa&mode=fight');
    const bus = Events.create();
    const ev = { attacks: 0, damage: [], deaths: [], over: [] };
    bus.on('attack', () => ev.attacks++);
    bus.on('damage', p => ev.damage.push({ team: p.src.team, amount: p.amount, kind: p.kind, crit: p.crit }));
    bus.on('death', p => ev.deaths.push(p.unit.team));
    bus.on('roundOver', p => ev.over.push({ winner: p.winner, byTimeout: p.byTimeout }));

    const g = Game.create({ descriptor: d, seed: 1, mode: 'fight', events: bus });
    assert.eq(g.units.length, 2);
    assert.eq(g.units[0].def.id, 'reimu');
    assert.eq(g.units[1].def.id, 'marisa');
    assert.eq(g.units[0].team, 0);
    assert.eq(g.units[1].team, 1);

    let n = 0;
    while (g.state === 'fight' && n < 20000) { g.step(1000 / 60); n++; }
    const r = g.result();

    assert.eq(g.state, 'over');
    assert.eq(r.byTimeout, false, '应当 KO 收场');
    assert.ok(r.winner === 0 || r.winner === 1);
    const loser = 1 - r.winner;
    assert.eq(r.hp[loser], 0, '败者血量必须归零');
    assert.ok(r.hp[r.winner] > 0, '胜者应当还有血');

    assert.eq(ev.over.length, 1, 'roundOver 只应触发一次');
    assert.eq(ev.over[0].byTimeout, false);
    assert.eq(ev.deaths.length, 1);
    assert.eq(ev.deaths[0], loser);

    /* 伤害分成普攻与技能两类：普攻每次出手一次、数值按角色口径 */
    const hits = ev.damage.filter(x => x.kind === 'hit');
    const skills = ev.damage.filter(x => x.kind === 'skill');
    assert.eq(ev.attacks, hits.length, '普攻每次出手恰好结算一次伤害');
    assert.ok(hits.length > 0);
    assert.ok(skills.length > 0, 'P3 起 fight 模式应当放出技能');
    hits.forEach(x => {
      assert.eq(x.crit, false);
      /* 普攻伤害读角色数据（编辑器改数值后测试仍成立），team0=reimu team1=marisa */
      const atk = [Chars.get('reimu').atk, Chars.get('marisa').atk];
      assert.eq(x.amount, atk[x.team]);
    });

    /* 伤害统计与事件逐项对账（普攻计入 basic，技能计入 map，total 为两者之和） */
    const c0 = ev.damage.filter(x => x.team === 0), c1 = ev.damage.filter(x => x.team === 1);
    assert.eq(r.dmgStats[0].basic.n, hits.filter(x => x.team === 0).length);
    assert.eq(r.dmgStats[1].basic.n, hits.filter(x => x.team === 1).length);
    assert.eq(r.dmgStats[0].total, c0.reduce((s, x) => s + x.amount, 0));
    assert.eq(r.dmgStats[1].total, c1.reduce((s, x) => s + x.amount, 0));
    const skillSum = st => Object.keys(st.map).reduce((s, k) => s + st.map[k].dmg, 0);
    assert.eq(skillSum(r.dmgStats[0]), skills.filter(x => x.team === 0).reduce((s, x) => s + x.amount, 0));
    assert.eq(skillSum(r.dmgStats[1]), skills.filter(x => x.team === 1).reduce((s, x) => s + x.amount, 0));
    /* 败者受到的伤害 ≥ 其初始血量（最后一击可能溢出） */
    const taken = r.dmgStats[r.winner].total;
    const loserHp = Chars.get(loser === 0 ? 'reimu' : 'marisa').hp;
    assert.ok(taken >= loserHp, '胜者总输出应打空败者血量');
  });

  t('mode move：只走位不造成伤害，到点平手', () => {
    const r = Sim.runOne(desc('?t=reimu|marisa&mode=move'), { seed: 1, rules: { timeLimit: 3000 } });
    assert.eq(r.byTimeout, true);
    assert.eq(r.winner, -1);
    assert.deepEq(r.hp, [Chars.get('reimu').hp, Chars.get('marisa').hp]);
    assert.eq(r.dmgStats[0].total, 0);
    assert.eq(r.dmgStats[1].total, 0);
    assert.ok(r.ms >= 3000);
  });

  t('mode skill：basic=false 不普攻，但技能照放（伤害只来自 skill 类）', () => {
    const bus = Events.create();
    const dmg = [];
    bus.on('damage', p => dmg.push({ kind: p.kind, team: p.src.team }));
    const g = Game.create({ descriptor: desc('?t=marisa|marisa&mode=skill'), seed: 1, mode: 'skill', events: bus, rules: { timeLimit: 3000 } });
    let n = 0;
    while (g.state === 'fight' && n < 4000) { g.step(1000 / 60); n++; }
    const r = g.result();
    assert.eq(r.byTimeout, true);
    assert.eq(r.dmgStats[0].basic.n, 0, 'mode=skill 下 basic 伤害必须为 0');
    assert.eq(r.dmgStats[1].basic.n, 0);
    assert.ok(dmg.length > 0, '技能应当造成伤害');
    dmg.forEach(x => assert.eq(x.kind, 'skill'));
    assert.ok(r.hp[0] < Chars.get('marisa').hp && r.hp[1] < Chars.get('marisa').hp);
    assert.ok(r.dmgStats[0].map['魔炮'] && r.dmgStats[0].map['魔炮'].dmg > 0, '魔炮应计入技能统计');
  });

  t('2v2：4 个单位、队名拼接、团灭判胜、只统计两队', () => {
    const d = desc('?t=reimu,sakuya|marisa,remilia&mode=fight');
    const g = Game.create({ descriptor: d, seed: 1, mode: 'fight' });
    assert.eq(g.units.length, 4);
    assert.deepEq(g.teams.map(x => x.name), ['博丽灵梦·十六夜咲夜', '雾雨魔理沙·蕾米莉亚']);
    assert.eq(g.multiTeam, true);
    assert.eq(g.units.filter(u => u.team === 0).length, 2);
    assert.eq(g.units.filter(u => u.team === 1).length, 2);

    const r = Sim.runOne(d, { seed: 1 });
    assert.eq(r.byTimeout, false);
    assert.ok(r.winner === 0 || r.winner === 1);
    assert.eq(r.hp[1 - r.winner], 0, '败队两人血量之和应为 0');
    assert.ok(r.hp[r.winner] > 0);
    assert.eq(r.dmgStats.length, 2);
  });

  t('3 队混战：胜者在 0..2，只打敌人不误伤队友', () => {
    const d = desc('?t=reimu|marisa|sakuya&mode=fight');
    const bus = Events.create();
    let friendly = 0, dmgEvents = 0;
    bus.on('damage', p => {
      dmgEvents++;
      if (p.src && p.src.team === p.tgt.team) friendly++;
    });
    const r = Sim.runOne(d, { seed: 1, events: bus });
    assert.eq(r.teams.length, 3);
    assert.ok(r.winner >= 0 && r.winner <= 2, 'winner=' + r.winner);
    assert.eq(r.cut, false);
    assert.eq(friendly, 0, '同队之间不应互相伤害');
    assert.ok(dmgEvents > 0);
    assert.ok(r.hp[r.winner] > 0);
    for (let i = 0; i < 3; i++) {
      if (i !== r.winner) assert.eq(r.hp[i], 0, '非胜者队伍 ' + i + ' 应被淘汰');
    }
  });

  t('到点按队求和判胜（2v2 比总血，不是只看某个人）', () => {
    function mk() {
      return Game.create({ descriptor: desc('?t=reimu,sakuya|marisa,remilia'), seed: 1, mode: 'move' });
    }
    /* 队0：100+100=200；队1：150+60=210 → 队1 胜 */
    let g = mk();
    let us = g.units;
    us[0].hp = 100; us[1].hp = 100; us[2].hp = 150; us[3].hp = 60;
    g.timeUp();
    assert.eq(g.state, 'over');
    assert.eq(g.byTimeout, true);
    assert.eq(g.winner, 1);

    /* 200 vs 200 → 平手 */
    g = mk(); us = g.units;
    us[0].hp = 100; us[1].hp = 100; us[2].hp = 120; us[3].hp = 80;
    g.timeUp();
    assert.eq(g.winner, -1);

    /* 队0 只剩一人活着（另一人 0 血）但总血 150 > 队1 140 → 队0 胜 */
    g = mk(); us = g.units;
    us[0].hp = 150; us[1].hp = 0; us[2].hp = 140; us[3].hp = 0;
    g.timeUp();
    assert.eq(g.winner, 0);
  });

  t('Roster：默认对阵、未知角色报错、技能合并 schema 默认值且深拷贝隔离', () => {
    const def = Roster.build({});
    assert.deepEq(def.teams.map(x => x.units.map(u => u.id)), [['reimu'], ['marisa']]);
    assert.deepEq(def.errors, []);

    const b = Roster.build({ teams: [['reimu', 'ghost_x'], ['marisa']] });
    assert.eq(b.teams[0].units.length, 1);
    assert.ok(b.errors.some(e => /ghost_x/.test(e)));

    const mirror = Roster.build({ teams: [['reimu'], ['reimu']] });
    const a = mirror.teams[0].units[0], c = mirror.teams[1].units[0];
    assert.ok(a !== c && a.skills !== c.skills && a.skills[0] !== c.skills[0], '镜像双方必须各拿一份独立定义');

    /* 灵梦·阴阳玉：角色数据 cd 4000 / dmg 40；模板补 cast 300 / range 620 */
    const yy = a.skills.find(s => s.id === 'yin_yang');
    assert.ok(yy);
    assert.eq(yy.cd, 4000);
    assert.eq(yy.dmg, 40);
    assert.eq(yy.cast, 300);
    assert.eq(yy.range, 620);
    assert.eq(yy.color, '#ff5f63');

    /* 改副本不影响另一方，也不污染源数据 */
    yy.cd = 1;
    assert.eq(c.skills.find(s => s.id === 'yin_yang').cd, 4000);
    assert.eq(Chars.get('reimu').skills.find(s => s.id === 'yin_yang').cd, 4000);
  });

  t('Game.create：不足两队抛错；seed 优先级（显式 > 描述 > 随机）', () => {
    assert.throws(() => Game.create({ descriptor: { teams: [['reimu']] }, seed: 1 }), /至少需要 2 支有效队伍/);
    const g = Game.create({ descriptor: desc('?t=reimu|marisa&seed=77'), seed: 88 });
    assert.eq(g.seed, 88);
    const g2 = Game.create({ descriptor: desc('?t=reimu|marisa&seed=77') });
    assert.eq(g2.seed, 77);
    const g3 = Game.create({ descriptor: desc('?t=reimu|marisa') });
    assert.ok(g3.seed > 0);
  });

  t('hitstop：命中后短暂冻结，time 不前进且冻结帧不丢', () => {
    const g = Game.create({ descriptor: desc('?t=reimu|marisa&mode=move'), seed: 1, mode: 'move', rules: { startDelay: 0 } });
    const a = g.units[0], b = g.units[1];
    g.hitstop = 0;
    g.applyDamage(a, b, 20, { kind: 'hit', hitstop: 50 });
    assert.eq(b.hp, 980);
    assert.eq(g.hitstop, 50);
    const t0 = g.time;
    g.step(1000 / 60);
    assert.eq(g.time, t0, '命中停顿帧里 time 不应前进');
    assert.ok(g.hitstop < 50, 'hitstop 应逐帧递减');
    for (let i = 0; i < 5; i++) g.step(1000 / 60);
    assert.ok(g.time > t0, '停顿结束后应继续推进');
  });
};
