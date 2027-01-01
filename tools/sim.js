#!/usr/bin/env node
/* =========================================================
 * tools/sim.js — 无渲染对局命令行（P2 引擎切片自测 / 批量跑局入口）
 * ---------------------------------------------------------
 * 用法：
 *   node tools/sim.js                                    跑内置示例对局
 *   node tools/sim.js --t "reimu|marisa" --seed 1        单局详细结果
 *   node tools/sim.js --t "reimu,sakuya|marisa,remilia" --seed 1 --mode fight
 * 选项：
 *   --seed <n>    种子（默认 1）
 *   --mode <m>    fight（默认）| skill | move
 *   --json        以 JSON 输出结果（方便脚本二次处理）
 * ========================================================= */
'use strict';

const { createEnv } = require('./sandbox');

function parseArgs(argv) {
  const out = { t: '', seed: 1, mode: '', json: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--t') out.t = argv[++i] || '';
    else if (k === '--mut') out.mut = argv[++i] || '';
    else if (k === '--seed') out.seed = Number(argv[++i]);
    else if (k === '--mode') out.mode = argv[++i] || '';
    else if (k === '--json') out.json = true;
    else if (k === '-h' || k === '--help') { out.help = true; }
  }
  return out;
}

function fmtMs(ms) { return (ms / 1000).toFixed(1) + 's'; }

function winnerLabel(r) {
  if (r.winner < 0) return '平手';
  return r.teams[r.winner] || ('队伍' + (r.winner + 1));
}

function verdict(r) {
  return r.byTimeout ? '到点比血' : 'KO';
}

function statLines(r) {
  const lines = [];
  r.dmgStats.forEach((st, i) => {
    const parts = [];
    if (st.basic && st.basic.n > 0) parts.push('普攻 ' + st.basic.dmg + '（' + st.basic.n + ' 次）');
    Object.keys(st.map || {}).forEach(name => {
      parts.push(name + ' ' + st.map[name].dmg + '（' + st.map[name].n + ' 次）');
    });
    lines.push('  P' + (i + 1) + ' ' + r.teams[i] + '：' + (parts.length ? parts.join('，') : '无伤害') + '　合计 ' + st.total);
  });
  return lines;
}

function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.help) {
    console.log('用法：node tools/sim.js [--t "a,b|c,d"] [--mut "cd_half,hp_double"] [--seed n] [--mode fight|skill|move] [--json]');
    process.exit(0);
  }

  const env = createEnv();
  const TBP = env.TBP;
  const Sim = TBP.require('core/sim');
  const MD = TBP.require('core/match-descriptor');
  const Events = TBP.require('core/events');

  if (opt.t) {
    /* --mut 与 play 页链接同格式：逗号分隔的异变 id（未知 id 会被
       core/mutations 记进 setupErrors 并忽略，不崩） */
    const desc = MD.parseQuery('?t=' + opt.t +
      (opt.mut ? '&mut=' + opt.mut : '') +
      (opt.mode ? '&mode=' + opt.mode : ''));
    const bus = Events.create();
    const counts = { attack: 0, damage: 0, death: 0, roundOver: 0 };
    Object.keys(counts).forEach(k => bus.on(k, () => counts[k]++));
    const r = Sim.runOne(desc, { seed: opt.seed, mode: opt.mode || desc.mode || 'fight', events: bus });
    if (opt.json) { console.log(JSON.stringify(r, null, 2)); return; }
    console.log('');
    console.log('对阵：' + r.teams.join(' vs ') + '　种子：' + r.seed + '　模式：' + r.mode);
    if (r.descriptor.muts.length) console.log('异变：' + r.descriptor.muts.join(', '));
    const tail = (r.cut ? '·安全阀截断' : '');
    console.log('结果：' + (r.winner < 0
      ? '平手（' + verdict(r) + tail + '）'
      : winnerLabel(r) + ' 胜（' + verdict(r) + tail + '）'));
    console.log('用时：' + fmtMs(r.ms) + '（游戏时间）　模拟步数：' + r.steps + '（含命中停顿帧）');
    console.log('剩余血量：' + r.teams.map((n, i) => n + ' ' + r.hp[i]).join(' / '));
    console.log('伤害统计：');
    statLines(r).forEach(l => console.log(l));
    console.log('事件：攻击 ' + counts.attack + ' / 伤害 ' + counts.damage + ' / 击杀 ' + counts.death + ' / 结算 ' + counts.roundOver);
    console.log('');
    return;
  }

  const cases = [
    { t: 'reimu|marisa', seed: 1, mode: 'fight' },
    { t: 'reimu|sakuya', seed: 2, mode: 'fight' },
    { t: 'marisa|alice', seed: 3, mode: 'fight' },
    { t: 'reimu,sakuya|marisa,remilia', seed: 1, mode: 'fight' },
    { t: 'reimu|marisa|sakuya', seed: 1, mode: 'fight' },
    { t: 'reimu|marisa', seed: 1, mode: 'move' }
  ];

  console.log('');
  console.log('内置示例对局（固定种子，可重复验证）：');
  cases.forEach((c, idx) => {
    const desc = MD.parseQuery('?t=' + c.t);
    const r = Sim.runOne(desc, { seed: c.seed, mode: c.mode });
    console.log('');
    console.log('[' + (idx + 1) + '] ' + MD.formatLabel(desc) + '　' + r.teams.join(' vs ') +
      '　seed ' + c.seed + '　' + c.mode);
    const tail = (r.cut ? '·安全阀截断' : '');
    console.log('    → ' + (r.winner < 0
      ? '平手（' + verdict(r) + tail + '）'
      : winnerLabel(r) + ' 胜（' + verdict(r) + tail + '）') +
      '　' + fmtMs(r.ms) + '　剩余血 ' + r.hp.join(' / '));
  });
  console.log('');
}

try {
  main();
} catch (e) {
  console.error('[sim] 失败：' + (e && e.stack || e));
  process.exit(1);
}
