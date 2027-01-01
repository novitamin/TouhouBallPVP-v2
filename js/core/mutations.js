/* =========================================================
 * js/core/mutations.js — 异变引擎接入（模块 core/mutations）
 * ---------------------------------------------------------
 * 把 descriptor.muts（已由 match-descriptor 去重保序）折叠成一张
 * 确定性参数表，引擎各读数点只读参数，不认识具体异变 id。
 * 数据与互斥规则来自 content/mutations（表：js/data/mutations-data.js）。
 *
 * 三层挂钩（与数据表 layer 字段对应）：
 *   A 装配期   applyDefs(teams, params) —— 改本局克隆出来的 def
 *              （血量 / 体径 / 普攻开关），characters-data 不受影响。
 *              由 Game.create 在 Roster.build 之后、建单位之前调用。
 *   B 对局中   params 里的倍率被引擎各读数点消费：
 *              · cdRate 冷却推进 —— 已实装（core/skills.update）
 *              · spdMul / dmgMul / atkCdMul / timeScale / 吸血 / 反伤 /
 *                免死 / 暴击 —— 读数点随对应异变逐个接入
 *   C 场上事件 tick(g, ms) —— 由 Game.step 每帧调用；陨石 / 传送 /
 *              空投 / 中立 / 神签等需要 ticker 的异变在这里驱动。
 *              本轮为空实现，调用点已留好；实装时落点 / 判伤走 g.rng
 *              （种子流）与 g.applyDamage 保证确定性，时停期间冻结
 *              （进来先判 g.tstopActive().length）。
 *
 * 折叠规则（以数据 group / excludes 为准）：
 *   · 未知 id            → 记错误并忽略（不崩，最终进 setupErrors）
 *   · 数据有但内核未实装 → 记提示并忽略（IMPLEMENTED 白名单）
 *   · excludes 死牌      → 声明 excludes 的那张不成立（数据口径：
 *                          "抽到列表里的任意一个，这一张就不成立"）；
 *                          双方互相声明时按列表顺序先声明者先死（等效后位优先）
 *   · 同 group 多张      → 按出现顺序后者覆盖前者（抽卡页保证同组只出
 *                          一张，这里兜底 URL 手写的情况），记一条提示
 * ========================================================= */
TBP.define('core/mutations', ['content/mutations'], function (Mut) {
  'use strict';

  /* 内核已实装的异变白名单：fold 只为它们产出参数。
     新实装一个异变 = 这里加 id + fold() 加分支 + 引擎读数点消费参数。 */
  var IMPLEMENTED = { cd_half: true };

  /* 全量参数骨架：所有异变都折进这张表，钩子只读参数不认 id。
     未实装的键保持默认值，对应读数点接上后自然生效。 */
  function blankParams() {
    return {
      cdRate: 1,        /* 技能冷却推进倍率（B）：2 = 冷却减半 */
      hpMul: 1,         /* 血量倍率（A） */
      radMul: 1,        /* 体径倍率（A，连带立绘 imgScale） */
      spdMul: 1,        /* 移速倍率（读数点：speedOf 出口） */
      dmgMul: 1,        /* 全局伤害倍率（B，读数点：applyDamage） */
      atkCdMul: 1,      /* 普攻间隔倍率（A） */
      timeScale: 1,     /* 全局时间流速（B，Game.step 入参缩放） */
      lifesteal: 0,     /* 吸血比例（B，命中后续） */
      thorns: 0,        /* 反伤比例（B，命中后续） */
      rage: 0,          /* 残血狂化倍率（B，>1 生效，看攻击方血量） */
      crit: null,       /* 暴击率覆盖（B，null = 不覆盖） */
      onceSave: false,  /* 一人一次免死（B，kill 致死拦截） */
      freeStart: false, /* 开场无冷却（A，attach 初始 cd 归零） */
      twin: false,      /* 分身助战（A，阵容） */
      /* C 层事件间隔（ms），afterReset 时再铺首帧计时 */
      tMeteor: 0, tTeleport: 0, tAirdrop: 0, tNeutral: 0, tOmikuji: 0
    };
  }

  /* 把（已过滤、已消解冲突的）id 列表折成参数表。纯函数，不动全局 */
  function fold(ids) {
    var p = blankParams();
    ids.forEach(function (id) {
      switch (id) {
        case 'cd_half': p.cdRate = 2; break;
      }
    });
    return p;
  }

  /* 在有效 id 集合内消解 excludes / 同组互斥。
     纯函数：返回 { ids（保序）, notes[] }，不动全局。
     · excludes：声明方不成立，迭代到稳定（处理链式声明）
     · 同 group：保留最后一个，丢弃先出现的 */
  function pruneConflicts(ids) {
    var notes = [];
    var alive = ids.slice();

    /* excludes 迭代删除：任何一张声明了 excludes 且列表里有在场 id，
       它自己先出局（与顺序无关的声明方死亡；互为声明时先遍历到谁谁死） */
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < alive.length; i++) {
        var m = Mut.get(alive[i]);
        var ex = m.excludes || [];
        var dead = false;
        for (var k = 0; k < ex.length; k++) {
          if (ex[k] !== alive[i] && alive.indexOf(ex[k]) >= 0) { dead = true; break; }
        }
        if (dead) {
          notes.push('「' + m.name + '(' + m.id + ')」与已选异变互斥（excludes），已忽略');
          alive.splice(i, 1);
          changed = true;
          break;
        }
      }
    }

    /* 同组互斥：倒着扫，后出现的留下，先出现的丢弃 */
    var seenGroup = {};
    for (var j = alive.length - 1; j >= 0; j--) {
      var mm = Mut.get(alive[j]);
      var g = mm.group;
      if (!g) continue;
      if (seenGroup[g]) {
        notes.push('「' + mm.name + '(' + mm.id + ')」与后面的同组异变冲突，已忽略');
        alive.splice(j, 1);
      } else {
        seenGroup[g] = true;
      }
    }
    return { ids: alive, notes: notes };
  }

  /* 入口：descriptor.muts → { ids, params, errors, describe() }。
     永远返回完整结构；问题进 errors（Game.create 并入 setupErrors），
     不抛错、不崩。 */
  function resolve(muts) {
    var errors = [];
    var valid = [];
    (Array.isArray(muts) ? muts : []).forEach(function (id) {
      if (!Mut.has(id)) { errors.push('未知异变 id: ' + id); return; }
      if (!IMPLEMENTED[id]) {
        errors.push('异变「' + Mut.get(id).name + '(' + id + ')」尚未实装，本局忽略');
        return;
      }
      valid.push(id);
    });

    var pruned = pruneConflicts(valid);
    pruned.notes.forEach(function (n) { errors.push(n); });

    return {
      ids: pruned.ids,
      params: fold(pruned.ids),
      errors: errors,
      /* 给 HUD / 结算 / 战报读：本局实际生效的异变（名称 + 一句话口径） */
      describe: function () {
        return pruned.ids.map(function (id) {
          var m = Mut.get(id);
          return { id: id, name: m.name, desc: m.desc, layer: m.layer };
        });
      }
    };
  }

  /* ============ A 层：装配期改 def ============
     改的都是 Roster.build 克隆出来的本局 def（Game.create 里调用，
     在建单位之前），characters-data 的原始数值不受影响。
     本轮没有 A 层异变实装；hpMul / radMul / atkCdMul / basic 类 /
     freeStart（attach 初始 cd）分支随对应异变一起加。 */
  function applyDefs(teams, params) {
    if (!params || !teams) return;
    /* 实装示例（届时去掉注释）：
       if (params.hpMul !== 1) teams.forEach(function (t) {
         t.units.forEach(function (d) { d.hp = Math.max(1, Math.round(d.hp * params.hpMul)); });
       });
     */
  }

  /* ============ C 层：每帧事件 ticker ============
     Game.step 每帧调用（固定步长 ms）。实装时：
     · 落点 / 概率等一切影响对局的随机只走 g.rng（种子流，确定性）
     · 判伤统一走 g.applyDamage（面板 / 统计 / 击杀都认这一处）
     · 时停期间冻结：进来先判 g.tstopActive().length
     · 事件视觉走 bus.emit 广播给 fx / 渲染，core 不碰 DOM
     本轮为空实现，调用点已留好。 */
  function tick(g, ms) {
    if (!g.mut || !g.mut.ids.length) return;
    /* 事件计时器（params.tMeteor 等）与结算队列随第一批 C 层异变一起加 */
  }

  return {
    IMPLEMENTED: IMPLEMENTED,
    blankParams: blankParams,
    fold: fold,
    pruneConflicts: pruneConflicts,
    resolve: resolve,
    applyDefs: applyDefs,
    tick: tick
  };
});
