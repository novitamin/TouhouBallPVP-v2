/* =========================================================
 * js/content/skills/satori.js — 古明地觉技能模板（模块 content/skills/satori）
 * ---------------------------------------------------------
 * 催眠术：给对手挂标记（移速 ×hypoSpd、技能伤害 ×hypoDmgMul、每秒 dot 伤害；刷新不叠层）；
 * 恐怖回忆：从对手技能表里随机挑一个可复制的招，原样复写一遍。
 *   · 只读对手真身（跳过四重存在 / 镜的分身 clone）
 *   · 复写品：浅拷贝对手技能 def（函数引用复用），cast 至少 1ms，copy=false
 *   · 拉黑 phoenix / time_stop / satori_recall；copyPool 白名单为「与」关系
 *   · 复写品走 ctx.cast(...) 正规施法入口（want 再判一次、进统计面板）
 * ========================================================= */
TBP.define('content/skills/satori', ['core/skill-registry', 'core/skill-primitives', 'core/math'],
function (Registry, Prims, U) {
  'use strict';

  /* --- 催眠术 --- */
  Registry.register({
    id: 'satori_hypno',
    name: '催眠术',
    desc: '让对手回想起创伤：减速 50%、技能伤害 -20%、每秒掉血',
    cd: 8000,
    cast: 320,
    range: 900,
    dmg: 0,
    color: '#c08ae8',
    hypoMs: 3000,
    hypoSpd: 0.5,
    hypoDmgMul: 0.8,
    dot: 30,
    dotEvery: 1000,
    want: function (u, ctx) {
      return !!ctx.target && ctx.d < this.range;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = ctx.target;
      if (!t || t.dead) return;

      /* 刷新而非叠层 */
      for (var i = t.status.length - 1; i >= 0; i--) {
        if (t.status[i].id === 'hypno') t.status.splice(i, 1);
      }
      g.addStatus(t, {
        id: 'hypno',
        ms: this.hypoMs || 3000,
        spdMul: this.hypoSpd === undefined ? 0.5 : this.hypoSpd,
        skillDmgMul: this.hypoDmgMul === undefined ? 0.8 : this.hypoDmgMul,
        dot: this.dot || 0,
        dotEvery: this.dotEvery || 1000,
        dotT: 0,
        src: u,
        skill: g.curCast || this,
        color: this.color
      });
      g.bus.emit('hypno', {
        game: g, unit: t, x: t.body.position.x, y: t.body.position.y, color: this.color
      });
    }
  });

  /* --- 恐怖回忆 --- */
  var COPY_BLOCK = { phoenix: 1, time_stop: 1, satori_recall: 1, shiki_mirror: 1 };

  function makeShim(src) {
    var shim = {};
    for (var k in src) {
      if (Object.prototype.hasOwnProperty.call(src, k)) shim[k] = src[k];
    }
    shim.copy = false;
    shim.cast = Math.max(1, shim.cast || 0);   /* 至少 1ms：避免与本次起手的 casting 状态互踩 */
    return shim;
  }

  /* 读心对象：只读真身（跳过 clone 分身） */
  function readTarget(g, u, ctx) {
    var t = ctx && ctx.target;
    if (t && !t.dead && !(t.def && t.def.clone)) return t;
    var best = null, bd = Infinity;
    for (var i = 0; i < g.units.length; i++) {
      var o = g.units[i];
      if (o.dead || o.team === u.team || o.veil) continue;
      if (o.def && o.def.clone) continue;
      var d = U.dist(o.body.position, u.body.position);
      if (d < bd) { bd = d; best = o; }
    }
    return best || (t && !t.dead ? t : null);
  }

  function cannotRead(g, u) {
    g.bus.emit('recallEmpty', {
      game: g, unit: u, x: u.body.position.x, y: u.body.position.y
    });
  }

  function castCopy(g, u, shim, selfDef, ctx) {
    var p = u.body.position;
    var col = shim.color || selfDef.color || '#b07be0';
    g.bus.emit('recallCopy', {
      game: g, unit: u, x: p.x, y: p.y, name: shim.name || '？', color: col
    });
    var inst = { def: shim, id: shim.id, cd: 0, cd0: shim.cd || 0 };
    if (ctx && ctx.cast) ctx.cast(inst);
  }

  Registry.register({
    id: 'satori_recall',
    name: '恐怖回忆',
    desc: '复写对手随机一个可复制的技能',
    cd: 8000,
    cast: 300,
    range: 1600,
    dmg: 0,
    color: '#b07be0',
    want: function (u, ctx) {
      return !!ctx.target;
    },
    start: function (u, ctx) {
      var g = ctx.game;
      var t = readTarget(g, u, ctx);
      if (!t || t.dead) return;

      var allow = this.copyPool;
      var hasAllow = Object.prototype.toString.call(allow) === '[object Array]';
      var pool = [], i;
      for (i = 0; i < t.skills.length; i++) {
        var d = t.skills[i] && t.skills[i].def;
        if (!d || d.enabled === false) continue;
        if (d.copy === false || COPY_BLOCK[d.id]) continue;
        if (hasAllow && allow.indexOf(d.id) < 0) continue;
        pool.push(d);
      }
      if (!pool.length) { cannotRead(g, u); return; }

      /* 洗牌：随机但不重复试同一个 */
      for (i = pool.length - 1; i > 0; i--) {
        var j = (g.rng.next() * (i + 1)) | 0;
        var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }

      for (i = 0; i < pool.length; i++) {
        var src = pool[i];
        var shim = makeShim(src);
        if (shim.want && !shim.want.call(shim, u, ctx)) continue;
        castCopy(g, u, shim, this, ctx);
        return;
      }
      cannotRead(g, u);
    }
  });
});
