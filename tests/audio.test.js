/* tests/audio.test.js — 音频层：事件映射 / 多队血差口径 / BGM 状态机 / 降级 / 时间轴 */
'use strict';
const { assert } = require('./_harness');

/* ---------- 浏览器音频桩（全部同步，可单测播放层） ---------- */
function makeParam(v) {
  return {
    value: v,
    calls: [],
    setValueAtTime(x, t) { this.value = x; this.calls.push(['set', x, t]); },
    linearRampToValueAtTime(x, t) { this.value = x; this.calls.push(['ramp', x, t]); },
    setTargetAtTime(x, t, c) { this.value = x; this.calls.push(['target', x, t, c]); },
    cancelScheduledValues(t) { this.calls.push(['cancel', t]); },
    exponentialRampToValueAtTime(x, t) { this.value = x; this.calls.push(['exp', x, t]); }
  };
}

function FakeGain() {
  this.gain = makeParam(1);
  this.connected = [];
}
FakeGain.prototype.connect = function (d) { this.connected.push(d); return d; };
FakeGain.prototype.disconnect = function (d) { const i = this.connected.indexOf(d); if (i >= 0) this.connected.splice(i, 1); };

function FakeSource() {
  this.buffer = null; this.loop = false;
  this.connected = []; this.starts = []; this.stops = [];
}
FakeSource.prototype.connect = function (d) { this.connected.push(d); };
FakeSource.prototype.start = function (t, off, dur) { this.starts.push([t, off, dur]); };
FakeSource.prototype.stop = function (t) { this.stops.push(t); };

function FakeOsc() {
  this.type = ''; this.frequency = makeParam(440);
  this.connected = []; this.starts = []; this.stops = [];
}
FakeOsc.prototype.connect = function (d) { this.connected.push(d); };
FakeOsc.prototype.start = function (t) { this.starts.push(t); };
FakeOsc.prototype.stop = function (t) { this.stops.push(t); };

function FakeContext() {
  this.state = 'suspended';
  this.currentTime = 2;
  this.destination = { name: 'destination' };
  this.gains = []; this.sources = []; this.oscs = [];
  this.resumed = 0; this.mediaDest = null;
}
FakeContext.prototype.createGain = function () { const g = new FakeGain(); this.gains.push(g); return g; };
FakeContext.prototype.createBufferSource = function () { const s = new FakeSource(); this.sources.push(s); return s; };
FakeContext.prototype.createOscillator = function () { const o = new FakeOsc(); this.oscs.push(o); return o; };
FakeContext.prototype.createMediaStreamDestination = function () {
  this.mediaDest = { stream: { id: 'fake-stream' } };
  return this.mediaDest;
};
FakeContext.prototype.createMediaElementSource = function (el) {
  return { el: el, connected: [], connect(d) { this.connected.push(d); } };
};
FakeContext.prototype.resume = function () { this.resumed++; this.state = 'running'; return Promise.resolve(); };
FakeContext.prototype.decodeAudioData = function () { return Promise.resolve({ duration: 10 }); };

function FakeAudio(url) {
  this.src = url; this.loop = false; this.preload = ''; this.volume = 1;
  this.currentTime = 0; this.paused = true; this.ended = false; this.readyState = 4;
  this.duration = 10; this.plays = 0; this.pauses = 0; this.loads = 0;
  this._listeners = {};
  FakeAudio.instances.push(this);
}
FakeAudio.instances = [];
FakeAudio.prototype.addEventListener = function (type, fn) {
  (this._listeners[type] || (this._listeners[type] = [])).push(fn);
};
FakeAudio.prototype.removeEventListener = function (type, fn) {
  const l = this._listeners[type]; if (!l) return;
  const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
};
FakeAudio.prototype.play = function () { this.plays++; this.paused = false; return Promise.resolve(); };
FakeAudio.prototype.pause = function () { this.pauses++; this.paused = true; };
FakeAudio.prototype.load = function () { this.loads++; };
FakeAudio.prototype.emit = function (type) {
  (this._listeners[type] || []).slice().forEach(fn => fn({ type }));
};

function fakeTimers() {
  let id = 1;
  const q = new Map();
  return {
    setTimeout(fn, ms) { const i = id++; q.set(i, { fn, ms, kind: 'timeout' }); return i; },
    clearTimeout(i) { q.delete(i); },
    setInterval(fn, ms) { const i = id++; q.set(i, { fn, ms, kind: 'interval' }); return i; },
    clearInterval(i) { q.delete(i); },
    pending() { return q.size; },
    count(kind) { let n = 0; q.forEach(v => { if (v.kind === kind) n++; }); return n; }
  };
}

function fakeWindow() {
  const map = {};
  return {
    _map: map,
    addEventListener(t, fn) { (map[t] || (map[t] = [])).push(fn); },
    removeEventListener(t, fn) {
      const l = map[t]; if (!l) return;
      const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
    },
    dispatch(t) { (map[t] || []).slice().forEach(fn => fn({ type: t })); }
  };
}

function fakeUnit(team, hp, hpMax, clone) {
  return {
    team: team, hp: hp,
    hpMax: hpMax === undefined ? 1000 : hpMax,
    def: { clone: !!clone }
  };
}
function fakeGame(teamCount, units, state, time) {
  const teams = [];
  for (let i = 0; i < teamCount; i++) teams.push({ units: [] });
  return { teams: teams, units: units, state: state || 'fight', time: time || 0 };
}

module.exports = function (t, env) {
  const TBP = env.TBP;
  const Table = TBP.require('audio/table');
  const Plan = TBP.require('audio/plan');
  const Synth = TBP.require('audio/synth');
  const PlayerMod = TBP.require('audio/player');
  const Timeline = TBP.require('audio/timeline');
  const AudioMod = TBP.require('audio');
  const Events = TBP.require('core/events');
  const Game = TBP.require('core/game');
  const Sim = TBP.require('core/sim');
  const MD = TBP.require('core/match-descriptor');

  /* ================= 静态表 ================= */
  t('audio/table：6 个素材文件（boom/ko 共用）与旧版音量/截断/阈值一致', () => {
    const files = Table.FILES;
    assert.eq(files.hit, 'universfield-punch-140236.mp3');
    assert.eq(files.skill, 'universfield-bubble-pop-293342.mp3');
    assert.eq(files.boom, 'flutie8211-ray-gun-blast-2-573561.mp3');
    assert.eq(files.ko, files.boom, 'boom 与 ko 共用同一段');
    assert.eq(files.bgm, 'idoberg-relaxing-guitar-loop-v8-252351.mp3');
    assert.eq(files.rain, '雨爱DJ - 知己不足-望山而行.mp3');
    assert.eq(files.win, '胜利.mp3');
    assert.eq(new Set(Object.keys(files).map(k => files[k])).size, 6);
    assert.deepEq(Table.CLIP, { hit: 420, skill: 900, boom: 2200, ko: 2600 });
    assert.deepEq(Table.VOL, { hit: 0.45, skill: 0.55, boom: 0.62, ko: 0.70, bgm: 0.24, rain: 0.26, win: 0.45 });
    assert.eq(Table.RAIN_ON, 150);
    assert.eq(Table.RAIN_LOW_HP, 500);
    assert.close(Table.XFADE, 0.6);
    assert.ok(Table.BOOM_SKILLS.master_spark && Table.BOOM_SKILLS.dual_spark);
    assert.ok(!Table.BOOM_SKILLS.mokou_kaifu, '凯风快晴由 slam/erupt 触发 boom');
  });

  /* ================= 事件→音效计划表 ================= */
  t('audio/plan：事件映射（damage→hit / cast→skill / skillFire→boom / roundOver→ko+win）', () => {
    assert.deepEq(Plan.planEvent('damage', { crit: false }).sfx, [{ cue: 'hit', crit: false }]);
    assert.deepEq(Plan.planEvent('damage', { crit: true }).sfx, [{ cue: 'hit', crit: true }]);
    assert.deepEq(Plan.planEvent('cast', {}).sfx, [{ cue: 'skill' }]);
    assert.deepEq(Plan.planEvent('skillFire', { skill: { id: 'yin_yang' } }).sfx, []);
    assert.deepEq(Plan.planEvent('skillFire', { skill: { id: 'master_spark' } }).sfx, [{ cue: 'boom' }]);
    assert.deepEq(Plan.planEvent('skillFire', { skill: { id: 'mokou_kaifu' } }).sfx, [], '凯风快晴不重复 boom');
    assert.deepEq(Plan.planEvent('slam', {}).sfx, [{ cue: 'boom' }]);
    assert.deepEq(Plan.planEvent('erupt', {}).sfx, [{ cue: 'boom' }]);
    const ro = Plan.planEvent('roundOver', { winner: 0, byTimeout: false });
    assert.deepEq(ro.sfx, [{ cue: 'ko' }]);
    assert.eq(ro.music, 'win');
    assert.deepEq(Plan.planEvent('attack', {}), { sfx: [], music: null });
    assert.deepEq(Plan.planEvent('death', {}), { sfx: [], music: null });
    assert.ok(Plan.EVENT_TYPES.indexOf('damage') >= 0 && Plan.EVENT_TYPES.indexOf('roundOver') >= 0);
  });

  /* ================= 多队血量归一（满血占比口径） ================= */
  t('audio/plan hpState：1v1 / 2v2 / 血厚如山 与原版 teamScale 公式逐值等价', () => {
    /* 1v1：得分就是当前血量 */
    let hs = Plan.hpState(fakeGame(2, [fakeUnit(0, 700, 1000), fakeUnit(1, 450, 1000)]));
    assert.deepEq(hs.scores, [700, 450]);
    assert.eq(hs.gap, 250);
    assert.eq(hs.low, 450);
    assert.eq(hs.topTeam, 0);
    assert.eq(hs.lowTeam, 1);

    /* 2v2：队总血 / 2 */
    hs = Plan.hpState(fakeGame(2, [
      fakeUnit(0, 600), fakeUnit(0, 300), fakeUnit(1, 500), fakeUnit(1, 400)
    ]));
    assert.deepEq(hs.scores, [450, 450]);
    assert.eq(hs.gap, 0);
    assert.eq(hs.low, 450);

    /* 血厚如山（每人 2000）：血量 / 2，与 1000 血口径一致 */
    hs = Plan.hpState(fakeGame(2, [fakeUnit(0, 1400, 2000), fakeUnit(1, 900, 2000)]));
    assert.deepEq(hs.scores, [700, 450]);
    assert.eq(hs.gap, 250);
    assert.eq(hs.low, 450);
  });

  t('audio/plan hpState：多队按各队满血占比、人数不等公平、分身不计、死者留分母', () => {
    /* 3 队：每队人数 / 血量上限不同，但满血占比同为 50% / 100% / 25% */
    let hs = Plan.hpState(fakeGame(3, [
      fakeUnit(0, 500, 1000), fakeUnit(0, 500, 1000), /* 1000/2000 = 50% */
      fakeUnit(1, 2000, 2000),                         /* 100% */
      fakeUnit(2, 500, 2000)                           /* 25% */
    ]));
    assert.deepEq(hs.scores, [500, 1000, 250]);
    assert.eq(hs.gap, 750);
    assert.eq(hs.low, 250);
    assert.eq(hs.topTeam, 1);
    assert.eq(hs.lowTeam, 2);

    /* 分身不计入分子与分母；死者 hp=0 但满血仍在分母 */
    hs = Plan.hpState(fakeGame(2, [
      fakeUnit(0, 0), fakeUnit(0, 800), fakeUnit(0, 9999, 9999, true),
      fakeUnit(1, 400), fakeUnit(1, 0)
    ]));
    assert.deepEq(hs.scores, [400, 200]);
    assert.eq(hs.teams[0].hp, 800);
    assert.eq(hs.teams[0].hpMax, 2000);
  });

  /* ================= BGM 状态机 ================= */
  t('audio/plan 状态机：150/500 边界、两条路径先到先得、gap 优先、单向锁', () => {
    const m = Plan.createMusic();
    assert.eq(m.state().music, 'bgm');
    assert.eq(m.sync({ gap: 149.99, low: 999, topTeam: 0, lowTeam: 1, time: 100 }), null);
    assert.eq(m.sync({ gap: 0, low: 500, topTeam: 0, lowTeam: 1, time: 200 }), null, 'low 必须严格小于 500');

    /* gap 恰好 150 触发 */
    let tr = m.sync({ gap: 150, low: 900, topTeam: 0, lowTeam: 1, time: 300 });
    assert.ok(tr && tr.track === 'rain' && tr.reason === 'gap' && tr.team === 0 && tr.at === 300);
    let st = m.state();
    assert.eq(st.music, 'rain');
    assert.eq(st.gapHot, true);
    assert.eq(st.switches, 1);
    assert.eq(st.rainWhy, 'gap');
    assert.eq(st.rainTeam, 0);
    assert.eq(st.rainAt, 300);

    /* 单向锁：血量恢复后也不再切回 / 不再触发 */
    assert.eq(m.sync({ gap: 0, low: 1000, topTeam: 1, lowTeam: 0, time: 900 }), null);
    assert.eq(m.state().switches, 1);

    /* 低血路径：499.9 < 500，rainTeam 为最低方 */
    const m2 = Plan.createMusic();
    tr = m2.sync({ gap: 10, low: 499.9, topTeam: 0, lowTeam: 1, time: 420 });
    assert.ok(tr && tr.reason === 'lowhp' && tr.team === 1 && tr.at === 420);
    assert.eq(m2.state().rainWhy, 'lowhp');

    /* 同帧都满足：按 gap 路径记 */
    const m3 = Plan.createMusic();
    tr = m3.sync({ gap: 200, low: 400, topTeam: 1, lowTeam: 0, time: 50 });
    assert.eq(tr.reason, 'gap');
    assert.eq(tr.team, 1);
  });

  t('audio/plan 状态机：win 锁 / 重复 win 幂等 / reset 清锁可再次触发', () => {
    const m = Plan.createMusic();
    assert.eq(m.win().track, 'win');
    assert.eq(m.state().winLock, true);
    assert.eq(m.state().music, 'win');
    assert.eq(m.win(), null, '重复 win 不再触发');
    assert.eq(m.sync({ gap: 999, low: 0, topTeam: 0, lowTeam: 1, time: 1 }), null, '结算后不再判雨爱');

    m.reset();
    let st = m.state();
    assert.eq(st.music, 'bgm');
    assert.eq(st.gapHot, false);
    assert.eq(st.winLock, false);
    assert.eq(st.switches, 0);
    assert.eq(st.rainWhy, null);
    assert.eq(st.rainAt, null);
    assert.ok(m.sync({ gap: 200, low: 900, topTeam: 0, lowTeam: 1, time: 10 }), 'reset 后可以重新触发');

    /* 对局已结束（state=over）时 syncGame 不触发 */
    const m4 = Plan.createMusic();
    assert.eq(m4.syncGame(fakeGame(2, [fakeUnit(0, 900), fakeUnit(1, 100)], 'over', 100)), null);
    assert.ok(m4.syncGame(fakeGame(2, [fakeUnit(0, 900), fakeUnit(1, 100)], 'fight', 100)));
  });

  /* ================= 合成音回退 ================= */
  t('audio/synth：回退音色参数与 45ms 节流（纯参数 + 桩上下文）', () => {
    assert.deepEq(Synth.tonesFor('hit', false), [{ type: 'triangle', f0: 205, f1: 62, dur: 0.11, gain: 0.10, delay: 0 }]);
    assert.deepEq(Synth.tonesFor('hit', true), [{ type: 'square', f0: 330, f1: 95, dur: 0.11, gain: 0.15, delay: 0 }]);
    assert.deepEq(Synth.tonesFor('skill'), [{ type: 'sawtooth', f0: 480, f1: 180, dur: 0.22, gain: 0.10, delay: 0 }]);
    assert.deepEq(Synth.tonesFor('boom'), [{ type: 'square', f0: 130, f1: 40, dur: 0.30, gain: 0.14, delay: 0 }]);
    assert.eq(Synth.tonesFor('ko').length, 2);
    assert.eq(Synth.tonesFor('ko')[1].delay, 0.16);
    assert.deepEq(Synth.tonesFor('nope'), []);

    let clock = 1000;
    const s = Synth.create({ now: () => clock });
    const ctx = new FakeContext();
    assert.eq(s.play(ctx, null, 'hit', false, false), true);
    assert.eq(ctx.oscs.length, 1);
    assert.eq(ctx.oscs[0].type, 'triangle');
    assert.eq(s.play(ctx, null, 'hit', false, false), false, '45ms 内第二次 hit 被节流');
    clock += 50;
    assert.eq(s.play(ctx, null, 'hit', true, false), true);
    assert.eq(ctx.oscs.length, 2);
    assert.eq(ctx.oscs[1].type, 'square');
    assert.eq(s.play(ctx, null, 'hit', false, true), false, '静音不出声');
    assert.eq(s.play(ctx, null, 'ko', false, false), true);
    assert.eq(ctx.oscs.length, 4, 'ko 两声振荡器');
    assert.eq(ctx.oscs[3].starts[0], ctx.currentTime + 0.16);
    assert.eq(s.play(null, null, 'skill', false, false), false, '无上下文静默返回 false');
  });

  /* ================= 播放层：元素路径 / 缺文件 / 静音音量 / BGM ================= */
  t('audio/player：无音频环境（Node）全链路静默降级、不抛错、合成音回退计数', () => {
    FakeAudio.instances = [];
    const p = PlayerMod.create({ Audio: null, AudioContext: null, fetch: null, autoUnlock: false, timers: fakeTimers() });
    let st = p.state();
    assert.eq(st.hit.mode, 'missing');
    assert.eq(st.bgm.mode, 'missing');
    assert.eq(p.play('hit'), true);
    assert.eq(p.state().played.synth, 1);
    assert.eq(p.state().played.hit, 0);
    assert.eq(p.setMuted(true), true);
    assert.eq(p.setVolume(0.4), 0.4);
    p.unlock();
    p.setMusic('rain');
    p.playWin();
    p.reset();
    assert.eq(p.capture(), null);
    p.destroy();
  });

  t('audio/player：元素路径播放 / 缺失文件走合成音 / 静音与音量作用到元素', () => {
    FakeAudio.instances = [];
    const timers = fakeTimers();
    const p = PlayerMod.create({ Audio: FakeAudio, AudioContext: null, fetch: null, autoUnlock: false, timers: timers });
    let st = p.state();
    assert.eq(st.hit.mode, 'element');
    assert.eq(st.bgm.mode, 'element-idle');
    assert.eq(st.rain.mode, 'element-idle');
    assert.eq(st.win.mode, 'element-idle');

    const intr = p._internals();
    p.play('hit');
    assert.eq(p.state().played.hit, 1);
    assert.eq(intr.pool.hit.list[0].plays, 1);
    p.play('hit');
    assert.eq(intr.pool.hit.list[1].plays, 1, '4 个元素轮转');
    p.play('boom', { crit: false });
    assert.eq(p.state().played.boom, 1);

    /* 音量 / 静音：元素 volume = master * cueVol */
    p.setVolume(0.5);
    assert.close(intr.pool.hit.list[0].volume, 0.5 * 0.45, 1e-9);
    p.setMuted(true);
    assert.eq(intr.pool.hit.list[0].volume, 0);
    const before = p.state().played.hit;
    p.play('hit');
    assert.eq(p.state().played.hit, before, '静音时算已处理、不计数也不回退合成音');
    p.setMuted(false);
    assert.close(intr.pool.hit.list[0].volume, 0.5 * 0.45, 1e-9);

    /* 元素加载失败（缺文件）→ 标记 missing，下一次走合成音 */
    intr.pool.skill.list[0].emit('error');
    assert.eq(p.state().skill.mode, 'missing');
    p.play('skill');
    assert.eq(p.state().played.synth, 1);
    assert.eq(p.state().played.skill, 0);

    /* BGM：unlock 起播 / reset 硬切回第 0 秒满音量 / requestRain 换雨爱 / win 切胜利曲 */
    const bgmEl = intr.M.bgm.el;
    assert.eq(bgmEl.loop, true);
    p.unlock();
    assert.eq(p.state().unlocked, true);
    assert.eq(intr.M.bgm.on, true);
    assert.eq(intr.M.bgm.src, null);
    assert.ok(bgmEl.plays >= 1);

    p.setMuted(false);
    p.reset();
    assert.eq(intr.M.bgm.on, true);
    assert.eq(intr.M.bgm.level, 1);
    assert.eq(bgmEl.currentTime, 0);
    assert.close(bgmEl.volume, 0.5 * 0.24, 1e-9);

    p.setMusic('rain');
    assert.eq(p.state().music, 'rain');
    assert.eq(intr.M.bgm.on, false);
    assert.eq(intr.M.rain.on, true);
    assert.eq(intr.M.rain.el.loop, true);

    p.playWin();
    assert.eq(p.state().music, 'win');
    assert.eq(p.state().winLock, true);
    assert.eq(intr.M.rain.on, false);
    assert.eq(intr.M.win.on, true);
    assert.eq(intr.M.win.el.loop, false, '胜利曲不循环');
    const winPlays = intr.M.win.el.plays;
    p.playWin();
    assert.eq(intr.M.win.el.plays, winPlays, 'winLock 后重复调用无副作用');

    p.reset();
    assert.eq(p.state().music, 'bgm');
    assert.eq(p.state().winLock, false);
    assert.eq(intr.M.win.on, false);
    assert.eq(intr.M.win.el.paused, true);
    assert.eq(intr.M.rain.on, false);
    assert.eq(intr.M.bgm.on, true);
    assert.eq(intr.M.bgm.level, 1);
  });

  t('audio/player：WebAudio buffer 路径（截断淡出 / BGM 循环 / capture 混音流）', () => {
    FakeAudio.instances = [];
    /* fetch 永远挂起：不触发元素回退；AudioContext 在 load 时建好，随后手工注入 buffer */
    const pendingFetch = function () { return new Promise(function () {}); };
    const p = PlayerMod.create({ Audio: FakeAudio, AudioContext: FakeContext, fetch: pendingFetch, autoUnlock: false, timers: fakeTimers() });
    const intr = p._internals();
    const ctx = intr.ctx;
    assert.ok(ctx, 'AudioContext 已创建');
    assert.ok(intr.out, '总增益节点已连接');

    /* 注入已解码 buffer：hit 原长 5s → 截断 420ms + 尾部 60ms 淡出 */
    intr.buf.hit = { duration: 5 };
    intr.buf.bgm = { duration: 10 };
    p.unlock();
    assert.eq(ctx.state, 'running');
    let srcs = ctx.sources;
    assert.eq(srcs.length, 1, 'bgm buffer 循环起播');
    assert.eq(srcs[0].buffer, intr.buf.bgm);
    assert.eq(srcs[0].loop, true);
    const bgmGain = srcs[0].connected[0];
    assert.ok(bgmGain.gain.calls.some(c => c[0] === 'ramp' && c[1] === 0.24), 'bgm 淡入到 VOL.bgm');

    p.play('hit');
    assert.eq(p.state().played.hit, 1);
    const hitSrc = ctx.sources[ctx.sources.length - 1];
    assert.deepEq(hitSrc.starts[0].slice(1), [0, 0.42], '按 CLIP.hit 截断到 0.42s');
    const hitGain = hitSrc.connected[0];
    assert.ok(hitGain.gain.calls.some(c => c[0] === 'ramp' && c[1] < 0.01), '截断处淡出到近 0');

    /* capture：总节点接 MediaStreamDestination，元素轨被接入总节点 */
    const cap = p.capture();
    assert.ok(cap && cap.stream === ctx.mediaDest.stream);
    assert.ok(intr.out.connected.indexOf(ctx.mediaDest) >= 0);
    cap.stop();
    assert.eq(intr.out.connected.indexOf(ctx.mediaDest), -1);

    /* reset 立刻重开 bgm buffer */
    p.setMusic('rain'); /* rain 没 buffer → 元素路径 */
    p.playWin();
    p.reset();
    assert.eq(intr.M.bgm.on, true);
    assert.eq(intr.M.bgm.src, ctx.sources[ctx.sources.length - 1]);
    assert.eq(intr.M.bgm.gain.gain.value, 0.24, 'reset 直接满音量不淡入');
  });

  t('audio：自动解锁监听（pointerdown / keydown 触发一次后移除）', () => {
    FakeAudio.instances = [];
    const win = fakeWindow();
    const audio = AudioMod.create({
      window: win, Audio: FakeAudio, AudioContext: null, fetch: null, autoUnlock: true, timers: fakeTimers()
    });
    assert.eq(win._map.pointerdown.length, 1);
    assert.eq(win._map.keydown.length, 1);
    assert.eq(audio.state().unlocked, false);
    win.dispatch('pointerdown');
    assert.eq(audio.state().unlocked, true);
    assert.eq(win._map.pointerdown.length, 0);
    assert.eq(win._map.keydown.length, 0);
    assert.eq(audio.player._internals().M.bgm.on, true);
    audio.destroy();
  });

  /* ================= 门面：事件订阅 / reset / 多队阈值 ================= */
  t('audio 门面：绑定引擎事件 → 计划 → 播放；sync 驱动雨爱；reset 清锁', () => {
    FakeAudio.instances = [];
    const audio = AudioMod.create({
      Audio: FakeAudio, AudioContext: null, fetch: null, autoUnlock: false, timers: fakeTimers()
    });
    const bus = Events.create();
    audio.bind(bus);
    audio.unlock();

    bus.emit('damage', { crit: false });
    bus.emit('cast', {});
    bus.emit('skillFire', { skill: { id: 'master_spark' } });
    bus.emit('skillFire', { skill: { id: 'yin_yang' } });
    bus.emit('slam', {});
    bus.emit('erupt', {});
    let st = audio.state();
    assert.eq(st.played.hit, 1);
    assert.eq(st.played.skill, 1);
    assert.eq(st.played.boom, 3, 'master_spark + slam + erupt');
    assert.eq(st.music, 'bgm');

    /* 3 队混战：最高 100% vs 最低 30% → gap=700 >= 150，rainTeam = 最高队 */
    const g = fakeGame(3, [
      fakeUnit(0, 1000), fakeUnit(1, 300), fakeUnit(2, 600)
    ], 'fight', 1200);
    const tr = audio.sync(g);
    assert.ok(tr && tr.track === 'rain' && tr.reason === 'gap' && tr.team === 0 && tr.at === 1200);
    st = audio.state();
    assert.eq(st.music, 'rain');
    assert.eq(st.gapHot, true);
    assert.eq(st.switches, 1);
    assert.eq(st.rainWhy, 'gap');
    assert.eq(st.rainTeam, 0);
    assert.eq(st.rainAt, 1200);
    assert.eq(st.rainOn, 150);
    assert.eq(st.rainLowHp, 500);
    assert.eq(audio.sync(g), null, '单向锁不再重复切');

    bus.emit('roundOver', { winner: 0 });
    st = audio.state();
    assert.eq(st.played.ko, 1);
    assert.eq(st.music, 'win');
    assert.eq(st.winLock, true);

    audio.reset();
    st = audio.state();
    assert.eq(st.music, 'bgm');
    assert.eq(st.gapHot, false);
    assert.eq(st.winLock, false);
    assert.eq(st.switches, 0);
    assert.eq(st.rainWhy, null);
    assert.eq(st.played.hit, 1, '统计不因 reset 清零（与旧版一致）');

    /* 低血路径：1v1 双方都在半血附近且血差 < 150（490 < 500，gap=10）→ lowhp，team 为最低方 */
    const tr2 = audio.sync(fakeGame(2, [fakeUnit(0, 490), fakeUnit(1, 500)], 'fight', 50));
    assert.ok(tr2 && tr2.reason === 'lowhp' && tr2.team === 0 && tr2.at === 50);
  });

  /* ================= 离线时间轴 ================= */
  t('audio/timeline：完整一局记录结构 / 与事件计数一致 / 同种子确定', () => {
    const d = MD.parseQuery('?t=reimu|marisa&mode=fight');
    function run(seed) {
      const bus = Events.create();
      const counts = { damage: 0, cast: 0, skillFire: 0, slam: 0, erupt: 0, roundOver: 0 };
      Object.keys(counts).forEach(k => bus.on(k, () => counts[k]++));
      const rec = Timeline.createRecorder();
      rec.bind(bus);
      const g = Game.create({ descriptor: d, seed: seed, mode: 'fight', events: bus });
      let n = 0;
      while (g.state === 'fight' && n < 20000) {
        g.step(1000 / 60);
        rec.sync(g);
        n++;
      }
      return { tl: rec.finish(g.time), counts: counts, g: g };
    }
    const a = run(1);
    const b = run(1);
    const r = a.tl;

    assert.eq(r.version, 1);
    assert.ok(r.engineVersion);
    assert.close(r.stepMs, 1000 / 60);
    assert.ok(r.durationMs > 0);
    assert.deepEq(a.tl, b.tl, '同种子两次跑的离线音轨时间轴逐字节一致');
    assert.ok(r.events.length > 0);
    assert.deepEq(r.events[0], { seq: 0, t: 0, kind: 'music', track: 'bgm', action: 'start' });

    /* seq 严格递增，时间单调不降 */
    for (let i = 1; i < r.events.length; i++) {
      assert.eq(r.events[i].seq, i);
      assert.ok(r.events[i].t >= r.events[i - 1].t, '事件时间必须单调不降');
    }

    const sfx = r.events.filter(e => e.kind === 'sfx');
    const hit = sfx.filter(e => e.cue === 'hit');
    const skill = sfx.filter(e => e.cue === 'skill');
    const ko = sfx.filter(e => e.cue === 'ko');
    const wins = r.events.filter(e => e.kind === 'music' && e.track === 'win');
    assert.eq(hit.length, a.counts.damage, '每次 damage 一条 hit');
    assert.eq(skill.length, a.counts.cast, '每次 cast 一条 skill');
    assert.eq(ko.length, 1, 'roundOver 一次 ko');
    assert.eq(wins.length, 1, 'roundOver 一次 win');
    assert.ok(r.events.indexOf(wins[0]) > r.events.indexOf(ko[0]), 'ko 在 win 之前');
    assert.eq(r.events[r.events.length - 1].track, 'win', '最后一件事是切胜利曲');

    /* 带资源表，离线混音自包含 */
    assert.eq(r.assets.dir, 'assets/audio/');
    assert.eq(r.assets.files.hit, 'universfield-punch-140236.mp3');
    assert.eq(r.assets.vol.bgm, 0.24);
    assert.close(r.assets.xfade, 0.6);
  });

  t('audio/timeline：手工喂 3 队血量 → 记录 gap 雨爱触发（单向锁）', () => {
    const rec = Timeline.createRecorder();
    const bus = Events.create();
    rec.bind(bus);
    /* 3 队：最高 1000 vs 最低 851 → gap=149 不触发 */
    assert.eq(rec.sync(fakeGame(3, [fakeUnit(0, 1000), fakeUnit(1, 990), fakeUnit(2, 851)], 'fight', 100)), null);
    /* 最低 850 → gap=150，按其满血占比触发，rainTeam 为最高队 0 */
    const tr = rec.sync(fakeGame(3, [fakeUnit(0, 1000), fakeUnit(1, 990), fakeUnit(2, 850)], 'fight', 160));
    assert.ok(tr && tr.track === 'rain' && tr.reason === 'gap' && tr.team === 0 && tr.at === 160);
    let r = rec.finish(160);
    let sw = r.events.filter(e => e.kind === 'music' && e.track === 'rain');
    assert.eq(sw.length, 1);
    assert.eq(sw[0].t, 160);
    assert.eq(sw[0].reason, 'gap');
    assert.eq(sw[0].team, 0);
    /* 后续血量继续变化不再产生第二条雨爱 */
    rec.sync(fakeGame(3, [fakeUnit(0, 100), fakeUnit(1, 990), fakeUnit(2, 850)], 'fight', 200));
    r = rec.finish(200);
    assert.eq(r.events.filter(e => e.kind === 'music' && e.track === 'rain').length, 1);
    assert.eq(r.durationMs, 200);
  });

  t('audio：绑定音频与时间轴不改变对局结果 / 不消耗逻辑随机', () => {
    const d = MD.parseQuery('?t=reimu|marisa&mode=fight');
    const base = Sim.runOne(d, { seed: 20270101, mode: 'fight' });

    /* 手动跑一局：同时挂音频门面（无音频环境）与时间轴记录器，每步 sync */
    const bus = Events.create();
    const audio = AudioMod.create({ Audio: null, AudioContext: null, fetch: null, autoUnlock: false, timers: fakeTimers() });
    const rec = Timeline.createRecorder();
    audio.bind(bus);
    rec.bind(bus);
    const g = Game.create({ descriptor: d, seed: 20270101, mode: 'fight', events: bus });
    let n = 0;
    while (g.state === 'fight' && n < 20000) {
      g.step(1000 / 60);
      audio.sync(g);
      rec.sync(g);
      n++;
    }
    const r = g.result();
    r.cut = false;
    r.steps = n;
    r.descriptor = { teams: d.teams.map(t => t.slice()), muts: d.muts.slice(), seed: 20270101, mode: g.mode };
    assert.deepEq(r, base, '挂音频 / 时间轴后的结果必须与无音频基线逐字段一致');

    /* 时间轴的 sfx 计划与引擎事件计数一致（不额外触发逻辑随机） */
    const tl = rec.finish(g.time);
    const sfx = tl.events.filter(e => e.kind === 'sfx');
    assert.ok(sfx.length > 0);
    assert.ok(tl.events.filter(e => e.kind === 'music' && e.track === 'win').length === 1);
  });
};
