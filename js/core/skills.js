/* =========================================================
 * js/core/skills.js — 技能运行时（模块 core/skills）
 * ---------------------------------------------------------
 * 依赖各角色技能模板（content/skills/*）以保证它们已登记。
 * 与 engine 的分工：
 *   · Game 创建单位时调 Skills.attach(g, u)：把角色数据（characters-data 的
 *     skills 项）按 id 对上模板，得到生效定义（数据覆盖模板默认值），跳过
 *     没有模板或 enabled:false 的技能。
 *   · 每帧 Game.step 调 Skills.update(g, ms)：递减冷却 → 推进前摇（tick / start）
 *     → 每个单位最多起手一个满足条件的技能（mode='move' 不施放）。
 * 技能逻辑只通过 ctx 与 Prims / g.rng / g.applyDamage 交互，不碰渲染与系统时钟。
 * 调试 / 测试：Skills.cast(g, u, inst) 可脱离 AI 直接触发某个技能。
 * ========================================================= */
TBP.define('core/skills',
['core/math', 'core/skill-registry', 'core/skill-primitives',
  'content/skills/reimu', 'content/skills/marisa', 'content/skills/sakuya',
  'content/skills/remilia', 'content/skills/youmu', 'content/skills/koishi',
  'content/skills/yuyuko', 'content/skills/eirin',
  'content/skills/yuka', 'content/skills/flandre', 'content/skills/aya',
  'content/skills/mokou', 'content/skills/alice', 'content/skills/eiki',
  'content/skills/kaguya', 'content/skills/reisen', 'content/skills/sanae',
  'content/skills/satori', 'content/skills/yukari'],
function (U, Registry, Prims) {
  'use strict';

  /* 生效定义 = 模板默认 ← 角色数据覆盖 */
  function merge(template, data) {
    var eff = {};
    Object.keys(template).forEach(function (k) { eff[k] = template[k]; });
    if (data) {
      Object.keys(data).forEach(function (k) {
        if (k === 'id') return;
        eff[k] = data[k];
      });
    }
    return eff;
  }

  /* 给单位装技能实例：{ def(生效定义), cd(剩余冷却), cd0 } */
  function attach(g, u) {
    u.skills = [];
    var dataList = (u.def && Array.isArray(u.def.skills)) ? u.def.skills : [];
    for (var i = 0; i < dataList.length; i++) {
      var data = dataList[i];
      if (!data || data.enabled === false) continue;
      var t = Registry.get(data.id);
      if (!t) continue;          /* 未迁入的技能：静默跳过，不报错 */
      var eff = merge(t, data);
      u.skills.push({
        def: eff,
        id: eff.id,
        cd: g.rng.range(800, 2200),   /* 初始随机冷却，避免开局同时开大 */
        cd0: eff.cd || 0
      });
    }
    return u.skills;
  }

  function ctxOf(g, u) {
    var t = u.target || g.nearestEnemy(u);
    var tp = t ? t.body.position : u.body.position;
    var d = t ? U.dist(tp, u.body.position) : 99999;
    return {
      game: g,
      target: t,
      tp: tp,
      tv: t ? t.body.velocity : { x: 0, y: 0 },
      d: d,
      hpR: u.hp / u.hpMax,
      /* 让技能内部可以再起手一个技能（恐怖回忆复写对手技能时用） */
      cast: function (inst) { return cast(g, u, inst); }
    };
  }

  /* 释放入口：want 不过不消耗冷却；无前摇则立刻 start */
  function cast(g, u, inst) {
    var def = inst.def;
    var ctx = ctxOf(g, u);
    if (def.want) {
      if (!def.want.call(def, u, ctx)) return false;
    } else if (def.range && ctx.d > def.range) {
      return false;
    }

    var cst = g.dmgStats && g.dmgStats[u.team];
    if (cst) {
      if (!cst.casts) cst.casts = {};
      var cname = def.name || '技能';
      cst.casts[cname] = (cst.casts[cname] || 0) + 1;
    }

    inst.cd = inst.cd0 = def.cd || 0;
    u.casting = { inst: inst, remain: def.cast || 0, fired: false };
    var prevCast = g.curCast;
    g.curCast = inst;
    g.bus.emit('cast', { game: g, unit: u, skill: def, inst: inst });
    if (def.onCast) def.onCast.call(def, u, ctx);

    if (!def.cast) {
      u.casting = null;
      def.start.call(def, u, ctx);
      g.bus.emit('skillFire', { game: g, unit: u, skill: def, inst: inst });
    }
    g.curCast = prevCast;
    return true;
  }

  function update(g, ms) {
    var i, u, s;

    /* 异变钩子（B 层·冷却推进）：mut=cd_half 时技能冷却按 cdRate 倍速走完。
       只改推进速率、不动 def.cd —— 初始随机冷却、召唤物技能、cast 时的
       cd0 重置全部自然吃到倍率；没挂异变的对局倍率恒为 1，行为不变。 */
    var cdRate = (g.mut && g.mut.params && g.mut.params.cdRate) || 1;

    /* 1) 冷却递减 + 施法前摇推进（被定身时前摇冻结） */
    for (i = 0; i < g.units.length; i++) {
      u = g.units[i];
      if (u.dead) continue;
      if (u.skills) {
        for (s = 0; s < u.skills.length; s++) {
          u.skills[s].cd = Math.max(0, u.skills[s].cd - ms * cdRate);
          /* 永夜归返这类要回溯血量的技能：声明 hpTrackMs 就记录血量历史 */
          if (u.skills[s].def && u.skills[s].def.hpTrackMs) {
            g.trackHpHist(u.skills[s], u, ms);
          }
        }
      }
      if (u.casting && !g.stunned(u)) {
        u.casting.remain -= ms;
        var cdef = u.casting.inst.def;
        var cinst = u.casting.inst;
        var ctx = ctxOf(g, u);
        var prevCast = g.curCast;
        g.curCast = cinst;
        if (cdef.tick) cdef.tick.call(cdef, u, ms, ctx);
        if (u.casting && !u.casting.fired && u.casting.remain <= 0) {
          u.casting.fired = true;
          cdef.start.call(cdef, u, ctx);
          g.curCast = cinst;
          g.bus.emit('skillFire', { game: g, unit: u, skill: cdef, inst: cinst });
        }
        if (u.casting && u.casting.fired && u.casting.remain <= 0) u.casting = null;
        g.curCast = prevCast;
      }
    }

    /* 2) AI 施放决策：只走位模式不放技能；开场缓冲结束后才出手 */
    if (g.mode === 'move') return;
    if (g.startT > 0) return;

    for (i = 0; i < g.units.length; i++) {
      u = g.units[i];
      if (u.dead || u.casting || g.stunned(u) || !u.skills || !u.skills.length) continue;
      if (u.veil || u.trainPush) continue;
      if (u.castGate && g.time < u.castGate) continue;
      for (s = 0; s < u.skills.length; s++) {
        var inst = u.skills[s];
        if (inst.cd > 0 || inst.def.passive) continue;
        if (cast(g, u, inst)) break;     /* 每帧最多起手一个 */
      }
    }
  }

  /* ============ 疯狂（幻胧月睨）============
     给 target 叠 n 层疯狂：自身伤害 +madDmgMul×层数，每 madTickMs 掉 madTickDmg×层数。
     状态只建一次，之后原地改字段（tickStatus 每帧读 s.dot）。 */
  function madAdd(g, tgt, src, cfg, inst, n) {
    var max = Math.max(1, cfg.madMax || 10);
    var st = null;
    for (var i = 0; i < tgt.status.length; i++) {
      if (tgt.status[i].id === 'madness') { st = tgt.status[i]; break; }
    }
    if (!st) {
      st = g.addStatus(tgt, {
        id: 'madness',
        ms: 6e7,
        color: cfg.color || '#c2185b',
        stacks: 0,
        max: max,
        src: src,
        skill: inst || null,
        dmgOutMul: 1,
        dot: 0,
        dotEvery: Math.max(50, cfg.madTickMs || 500),
        dotT: 0
      });
    }
    st.max = max;
    if (st.stacks < max) st.stacks = Math.min(max, st.stacks + (n || 1));
    st.dmgOutMul = 1 + (cfg.madDmgMul === undefined ? 0.05 : cfg.madDmgMul) * st.stacks;
    st.dot = (cfg.madTickDmg === undefined ? 5 : cfg.madTickDmg) * st.stacks;
    st.dotEvery = Math.max(50, cfg.madTickMs || 500);
    st.src = src;
    st.skill = inst || st.skill;
    st.until = g.time + 6e7;
    return st;
  }

  function madOf(u) {
    if (!u || !u.status) return null;
    for (var i = 0; i < u.status.length; i++) {
      if (u.status[i].id === 'madness') return u.status[i];
    }
    return null;
  }

  return {
    attach: attach,
    cast: cast,
    update: update,
    ctxOf: ctxOf,
    merge: merge,
    madAdd: madAdd,
    madOf: madOf
  };
});
