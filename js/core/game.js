/* =========================================================
 * js/core/game.js — 确定性对局引擎（模块 core/game）
 * ---------------------------------------------------------
 * P2 切片：任意队伍数的单位、Matter 物理、漫游/缠斗 AI、普攻、伤害、
 * 击杀判胜、到点按队求和判胜、事件广播、伤害统计。
 * 技能逻辑（P3）与渲染（之后）不在这里：本模块不碰 DOM / Canvas / Audio，
 * 只通过事件总线向外通知（'attack' / 'damage' / 'death' / 'roundOver'）。
 *
 * 确定性约定：
 *   · 一切影响对局的随机只走 this.rng（RNG.create(seed) 的 mulberry32）
 *   · 所有计时用传入的 ms（固定 1000/60），不读系统时钟
 *   · 同一 描述(队伍+模式) + 种子 → 同一结果（胜负 / 血量 / 帧数 / 事件序列）
 * ========================================================= */
TBP.define('core/game', ['core/config', 'core/math', 'core/rng', 'core/events', 'content/roster', 'core/mutations', 'core/ai', 'core/skills', 'core/skill-primitives', 'core/skill-entities'],
function (C, U, RNG, Events, Roster, Mutations, AI, Skills, Prims, Entities) {
  'use strict';

  var M = window.Matter;
  if (!M) throw new Error('[TBP] 缺少 Matter.js：请先加载 vendor/matter.min.js');

  var MODES = { move: true, skill: true, fight: true };

  /* ============ 构造 ============ */
  function Game(o) {
    this.config = C;
    this.descriptor = o.descriptor;
    this.mode = o.mode;
    this.rules = o.rules;
    this.arena = C.arena;

    this.seed = o.seed;
    this.rng = RNG.create(o.seed);
    this.bus = o.bus;

    this.teams = o.setup.teams;
    this.setupErrors = o.setup.errors.slice();
    /* 异变（本局参数表 + 生效 id 列表）：折叠在 create() 里完成，
       各读数点（如 Skills.update 的 cdRate）只读 this.mut.params */
    this.mut = o.mut || null;
    this.multiTeam = this.teams.some(function (t) { return t.units.length > 1; });

    this.engine = M.Engine.create({ gravity: { x: 0, y: 0 } });
    this.world = this.engine.world;

    this.units = [];
    this.projectiles = [];
    this.tstops = [];           /* 时间停止实例列表：{ side, t0, until }，可多个同时存在 */
    this.mists = [];            /* 红雾实例列表（每人独立，可多片共存） */
    this.roses = [];            /* 地底蔷薇实例列表（每次施放独立，可多朵共存） */
    this.aoes = [];             /* 延时区域轰炸（流星雨等）：到点爆炸 */
    this.slashes = [];          /* 锁定刀光（十字斩）：中心跟目标，延时沿臂线结算 */
    this.flowers = [];          /* 向日葵（花鸟风月）：伪单位，可被打掉 */
    this.galaxies = [];         /* 壶中银河：椭圆吸人吸弹 + 每秒结算 */
    this.erupts = [];           /* 火柱（凯风快晴）：延迟矩形喷发 */
    this.dolls = [];            /* 人偶（爱丽丝）：伪单位，进 hittables 不进 units */
    this.echoes = [];           /* 残影（狂视调律）：纯视觉的第二枪口 */
    this.waves = [];            /* 结界波（境界波）：同心波纹 + 撞墙镜像弧 */
    this.surges = [];           /* 竖墙（摩西开海）：光柱 / 横扫浪 */
    this.slips = [];            /* 御神签（暴乱神签）：延时抛空后炸开结算 */
    this.trains = [];           /* 列车（废弃列车）：矩形车体 + 顶人到墙 */
    this.gaps = [];             /* 隙间：纯视觉 */
    this.curCast = null;        /* 当前正在同步执行的技能实例（供技能模板读取 inst） */
    this.time = 0;
    this.frames = 0;
    this.startT = this.rules.startDelay;
    this.hitstop = 0;

    this.state = 'fight';       /* fight | over */
    this.winner = 0;            /* 0..N-1 = 队伍下标；-1 = 平手 */
    this.byTimeout = false;
    this.overT = 0;

    /* 每队一份伤害统计；每局清零重建 */
    this.dmgStats = this.teams.map(function () {
      return { basic: { dmg: 0, color: '#ffffff', n: 0 }, map: {}, casts: {}, total: 0 };
    });

    this._walls();
    this._units();
  }

  /* ============ 场地静态墙 ============ */
  Game.prototype._walls = function () {
    var A = this.arena, t = 140;
    var opt = { isStatic: true, restitution: 0.55, friction: 0.02 };
    M.Composite.add(this.world, [
      M.Bodies.rectangle(A.x + A.w / 2, A.y - t / 2, A.w + t * 2, t, opt),
      M.Bodies.rectangle(A.x + A.w / 2, A.y + A.h + t / 2, A.w + t * 2, t, opt),
      M.Bodies.rectangle(A.x - t / 2, A.y + A.h / 2, t, A.h + t * 2, opt),
      M.Bodies.rectangle(A.x + A.w + t / 2, A.y + A.h / 2, t, A.h + t * 2, opt)
    ]);
  };

  /* ============ 建单位 ============
     同队多人沿「朝向对手」的垂直方向并排；单队 1 人时偏移恒为 0。
     随机消费顺序：出生点抖动 x → y → 初速度 x → y → 普攻初始冷却 → 初始航向。 */
  Game.prototype._units = function () {
    var self = this;
    var A = this.arena;
    var rng = this.rng;
    var R = this.rules;

    this.teams.forEach(function (team, ti) {
      var n = team.units.length;

      var sp = team.spawn || { x: 0.20, y: 0.80 };
      var bx = A.x + A.w * sp.x;
      var by = A.y + A.h * sp.y;

      /* 对手大概在哪：其他所有队伍出生点的均值（2 队时就是另一队的出生点） */
      var ox = 0, oy = 0, cnt = 0;
      self.teams.forEach(function (t, j) {
        if (j === ti) return;
        var s = t.spawn || { x: 0.80, y: 0.20 };
        ox += A.x + A.w * s.x;
        oy += A.y + A.h * s.y;
        cnt++;
      });
      if (cnt) { ox /= cnt; oy /= cnt; } else { ox = bx; oy = by; }

      var axx = ox - bx, axy = oy - by;
      var al = Math.sqrt(axx * axx + axy * axy) || 1;
      var pxn = -axy / al, pyn = axx / al;

      var rMax = 0;
      team.units.forEach(function (d) { if (d.radius > rMax) rMax = d.radius; });
      var step = rMax * 2 + 30;

      team.units.forEach(function (def, i) {
        var off = i - (n - 1) / 2;
        var x = U.clamp(bx + pxn * off * step + rng.range(-14, 14),
          A.x + def.radius + 12, A.x + A.w - def.radius - 12);
        var y = U.clamp(by + pyn * off * step + rng.range(-10, 10),
          A.y + def.radius + 12, A.y + A.h - def.radius - 12);

        var body = M.Bodies.circle(x, y, def.radius, {
          restitution: R.restitution,
          friction: 0.01,
          frictionAir: R.frictionAir,
          density: 0.001
        });
        M.Body.setVelocity(body, { x: rng.range(-1.5, 1.5), y: rng.range(-1.5, 1.5) });
        M.Composite.add(self.world, body);

        var c = def.ai || {};
        var toFoe = Math.atan2(oy - y, ox - x);
        var ang = c.style === 'ranged'
          ? toFoe + Math.PI / 2 * (rng.next() < 0.5 ? 1 : -1) + rng.range(-0.3, 0.3)
          : toFoe + rng.range(-0.35, 0.35);

        var u = {
          def: def,
          team: ti,
          body: body,
          hp: def.hp,
          hpMax: def.hp,
          cd: rng.range(260, 720),
          recover: 0,
          flash: 0,
          dead: false,
          status: [],
          target: null,
          lastHitAt: -1,
          atkNow: 0,
          veil: null,
          ai: {
            mode: 'roam',
            heading: { x: Math.cos(ang), y: Math.sin(ang) },
            knockT: -1,
            wasKnocked: false,
            engageT: 0,
            fatigue: 0,
            fatigueT: 0,
            calmUntil: 0,
            bounces: 0,
            lastMeet: 0
          }
        };
        self.units.push(u);
        Skills.attach(self, u);
      });
    });
  };

  /* ============ 查询 ============ */
  Game.prototype.alive = function (team) {
    return this.units.filter(function (u) { return !u.dead && u.team === team; });
  };

  Game.prototype.nearestEnemy = function (u) {
    var best = null, bd = Infinity, i, o, d;
    for (i = 0; i < this.units.length; i++) {
      o = this.units[i];
      if (o.dead || o.team === u.team || o.veil) continue;
      d = U.dist(o.body.position, u.body.position);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };

  /* 选目标（多单位对局）：没有队友或敌人不足 2 个时 = nearestEnemy；
     有队友时做简单的分工 + 迟滞，纯确定性比较，不掷骰子 */
  Game.prototype.enemyOf = function (team, x, y) {
    var best = null, bd = Infinity;
    for (var i = 0; i < this.units.length; i++) {
      var o = this.units[i];
      if (o.dead || o.team === team || o.veil) continue;
      var d = U.dist(o.body.position, { x: x, y: y });
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };

  Game.prototype.pickTarget = function (u) {
    var i, j, o;
    var foe = this.nearestEnemy(u);
    if (!foe) return null;

    var foes = [], allies = 0;
    for (i = 0; i < this.units.length; i++) {
      o = this.units[i];
      if (o.dead || o.veil) continue;
      if (o.team === u.team) {
        if (o !== u && !o.def.clone) allies++;
      } else {
        foes.push(o);
      }
    }
    if (allies === 0 || foes.length < 2) return foe;

    var cur = (u.target && !u.target.dead && u.target.team !== u.team && !u.target.veil) ? u.target : null;
    var best = null, bestScore = Infinity, curScore = Infinity;

    for (i = 0; i < foes.length; i++) {
      var e = foes[i];
      var dMe = U.dist(e.body.position, u.body.position);
      var dAlly = Infinity;
      for (j = 0; j < this.units.length; j++) {
        var a = this.units[j];
        if (a === u || a.dead || a.veil || a.team !== u.team || a.def.clone) continue;
        var da = U.dist(e.body.position, a.body.position);
        if (da < dAlly) dAlly = da;
      }
      /* 队友明显更近 → 加惩罚让我去打另一个；40 的等距死区避免互相让 */
      var score = dMe + (dAlly < dMe - 40 ? 520 : 0);
      if (score < bestScore) { bestScore = score; best = e; }
      if (e === cur) curScore = score;
    }
    /* 迟滞：新目标没有明显更划算就继续打原来那个 */
    if (cur && best !== cur && curScore - bestScore < 260) return cur;
    return best || foe;
  };

  /* 可被攻击的目标：真单位 + 向日葵 + 人偶（伪单位进 hittables，不进 units） */
  Game.prototype.hittables = function () {
    var extra = null;
    if (this.flowers && this.flowers.length) extra = this.flowers;
    if (this.dolls && this.dolls.length) extra = extra ? extra.concat(this.dolls) : this.dolls.slice();
    return extra ? this.units.concat(extra) : this.units;
  };

  /* ============ 状态 / 速度 ============ */
  Game.prototype.speedOf = function (u) {
    var m = 1;
    /* 限时强化（无双风神）：倍率只活在 u.haste 上，不写 def.speed */
    if (u.haste && u.haste.until > this.time) m *= u.haste.spdMul || 1;
    /* 不死鸟复活后的加速（reviveBuff 存在单位身上，不动 def.speed） */
    if (u.reviveBuff && u.reviveBuff !== 1) m *= u.reviveBuff;
    for (var i = 0; i < u.status.length; i++) {
      if (u.status[i].spdMul) m *= u.status[i].spdMul;
    }
    /* 花田减速（花鸟风月）：单一标记，重复踩只刷新时间，不叠乘 */
    if (u.flowerSlow && this.time < u.flowerSlow.until) m *= u.flowerSlow.mul;
    return u.def.speed * m;
  };

  Game.prototype.stunned = function (u) {
    if (u.trainPush) return true;      /* 被列车顶着走：期间动弹不得 */
    for (var i = 0; i < u.status.length; i++) {
      if (u.status[i].stun) return true;
    }
    return false;
  };

  Game.prototype.addStatus = function (u, st) {
    st.until = this.time + st.ms;
    st.t0 = this.time;
    u.status.push(st);
    return st;
  };

  /* ============ 时间停止（全局非唯一） ============
     每次施放是一个独立实例 { side, t0, until }，多个实例可同时存在；
     没有全局互斥，谁 CD 好了谁就能放。定身同步规则：
       · 定身所有「非施放方队伍」的单位（同队队友不受影响）
       · 同一单位被多个实例覆盖时，取最晚结束的时间（等效续到最长，不累加）
       · 任意实例生效期间，全场所有弹幕冻结（见 skill-primitives.updateProjectiles） */
  Game.prototype.addTimeStop = function (side, ms) {
    if (!this.tstops) this.tstops = [];
    var inst = { side: side, t0: this.time, until: this.time + ms };
    this.tstops.push(inst);
    this.syncTimeStops();
    return inst;
  };

  Game.prototype.tstopActive = function () {
    var out = [];
    if (!this.tstops) return out;
    for (var i = 0; i < this.tstops.length; i++) {
      if (this.time < this.tstops[i].until) out.push(this.tstops[i]);
    }
    return out;
  };

  Game.prototype.syncTimeStops = function () {
    if (!this.tstops) return;

    /* 清掉到期实例 */
    for (var i = this.tstops.length - 1; i >= 0; i--) {
      if (this.time >= this.tstops[i].until) this.tstops.splice(i, 1);
    }
    var active = this.tstops;

    for (var ui = 0; ui < this.units.length; ui++) {
      var u = this.units[ui];
      if (u.dead) continue;

      var latest = 0;
      for (var j = 0; j < active.length; j++) {
        if (active[j].side !== u.team && active[j].until > latest) latest = active[j].until;
      }

      var st = null, stAt = -1;
      for (var k = 0; k < u.status.length; k++) {
        if (u.status[k].id === 'timestop') { st = u.status[k]; stAt = k; break; }
      }

      if (latest > this.time) {
        if (!st) {
          u.status.push({
            id: 'timestop', stun: true, spdMul: 0,
            t0: this.time, ms: latest - this.time, until: latest
          });
        } else if (st.until < latest) {
          st.until = latest;          /* 取最晚结束 */
        }
      } else if (st) {
        /* 已经没有针对它的时停实例：立刻解冻（不等旧 until 自然过期） */
        u.status.splice(stAt, 1);
      }
    }
  };

  /* 持续伤害（DoT）结算 + 到期摘除；DoT 走 raw 绕开减伤层 */
  Game.prototype.tickStatus = function (u, ms) {
    if (u.status.length) {
      for (var j = 0; j < u.status.length && !u.dead; j++) {
        var s = u.status[j];
        if (!s.dot) continue;
        var every = s.dotEvery || 1000;
        s.dotT = (s.dotT || 0) + ms;
        while (s.dotT >= every && !u.dead) {
          s.dotT -= every;
          this.applyDamage(s.src || u, u, s.dot, {
            kind: 'skill', skill: s.skill || null, color: s.color, raw: true, hitstop: 20
          });
        }
      }
    }
    for (var i = u.status.length - 1; i >= 0; i--) {
      if (this.time >= u.status[i].until) u.status.splice(i, 1);
    }
  };

  /* ============ 伤害管线 ============
     伤害加成顺序与旧版一致：
       skillDmgMul(攻方·仅技能) → vulnMul(受方) → guardMul(受方) → dmgOutMul(攻方)
       → 暴击 roll → 浮动 roll → 扣血 → 击退 → hitstop → 事件 → 击杀判定 */
  Game.prototype.applyDamage = function (src, tgt, amount, opt) {
    opt = opt || {};
    if (!tgt || tgt.dead) return 0;
    /* 跃起（凯风快晴）：人在空中，什么都打不到她 */
    if (tgt.air) return 0;

    var i, hi, vi, gi, oi;
    if (opt.kind !== 'hit' && !opt.raw && src && src.status && src.status.length) {
      var hm = 1;
      for (hi = 0; hi < src.status.length; hi++) {
        if (src.status[hi].skillDmgMul) hm *= src.status[hi].skillDmgMul;
      }
      if (hm !== 1) amount = amount * hm;
    }
    if (!opt.raw && tgt.status && tgt.status.length) {
      var vm = 1;
      for (vi = 0; vi < tgt.status.length; vi++) {
        if (tgt.status[vi].vulnMul) vm *= tgt.status[vi].vulnMul;
      }
      if (vm !== 1) amount = amount * vm;

      var gm = 1;
      for (gi = 0; gi < tgt.status.length; gi++) {
        if (tgt.status[gi].guardMul) gm *= tgt.status[gi].guardMul;
      }
      if (gm !== 1) amount = amount * gm;
    }
    if (!opt.raw && src && src.status && src.status.length) {
      var om = 1;
      for (oi = 0; oi < src.status.length; oi++) {
        if (src.status[oi].dmgOutMul) om *= src.status[oi].dmgOutMul;
      }
      if (om !== 1) amount = amount * om;
    }

    var R = this.rules;
    /* 两次 roll 无论是否启用都消耗逻辑流（与旧版一致，便于对账） */
    var crit = opt.crit === undefined ? this.rng.next() < R.critChance : opt.crit;
    var dmg = Math.max(1, Math.round(amount * (1 - R.dmgJitter + this.rng.next() * R.dmgJitter * 2)));
    if (crit) dmg = Math.round(dmg * R.critMul);

    tgt.hp = Math.max(0, tgt.hp - dmg);

    /* 十王审判（四季映姬）：记录审判期内受到的敌方伤害，到期返还。
       noJudge 用于「返还的伤害本身」—— 否则双方都开审判时会来回记账 */
    if (tgt.judgement && src && src.team !== tgt.team && !opt.noJudge) {
      if (this.time < tgt.judgement.until) tgt.judgement.recorded += dmg;
    }

    /* 幻胧月睨（铃仙）：每对敌方造成一笔非 raw 伤害，就给对方叠一层疯狂。
       钩子认「攻击方技能表里有没有 def.madMax」，不认角色 id；
       DoT（opt.raw）不叠，否则疯狂每跳的流血会自己喂自己 */
    if (!opt.raw && src && src !== tgt && src.team !== tgt.team && tgt.hp > 0 && src.skills) {
      for (var msi = 0; msi < src.skills.length; msi++) {
        var mdef = src.skills[msi].def;
        if (mdef && mdef.enabled !== false && mdef.madMax) {
          Skills.madAdd(this, tgt, src, mdef, src.skills[msi], 1);
          break;
        }
      }
    }

    tgt.flash = 150;
    tgt.lastHitAt = this.time;

    var kind = opt.kind === 'hit' ? 'hit' : 'skill';
    var pal = (src && src.def && src.def.dmgColor) || {};
    var col = kind === 'hit'
      ? (pal.hit || '#ffffff')
      : (opt.dmgColor || pal.skill || opt.color || '#ffe066');

    /* 伤害统计（按来源方队伍累计；技能按技能名归类，普攻归 basic） */
    if (src && this.dmgStats && this.dmgStats[src.team]) {
      var st = this.dmgStats[src.team];
      st.total += dmg;
      if (kind === 'hit') {
        st.basic.dmg += dmg;
        st.basic.n += 1;
        st.basic.color = col;
      } else {
        var skName = (opt.skill && opt.skill.def && opt.skill.def.name)
          || (opt.skill && opt.skill.name) || '技能';
        var ent = st.map[skName];
        if (!ent) ent = st.map[skName] = { dmg: 0, color: col, n: 0 };
        ent.dmg += dmg;
        ent.n += 1;
        ent.color = col;
      }
    }

    /* 击退（只对真单位生效；花与人偶没有物理体不击退）；opt.knockFrom 可指定击退来源点 */
    if (opt.knock && src && src.body && !tgt.flower && !tgt.doll) {
      var p = tgt.body.position;
      var fromPos = (opt.knockFrom && opt.knockFrom.x !== undefined) ? opt.knockFrom : src.body.position;
      var dir = U.norm(U.sub(p, fromPos));
      if (U.len(dir) < 0.1) {
        var ra = this.rng.range(0, Math.PI * 2);
        dir = { x: Math.cos(ra), y: Math.sin(ra) };
      }
      var kb = opt.knock * (crit ? 1.4 : 1);
      M.Body.setVelocity(tgt.body, {
        x: tgt.body.velocity.x + dir.x * kb,
        y: tgt.body.velocity.y + dir.y * kb
      });
      if (tgt.ai) {
        tgt.ai.knockT = this.time + (opt.knockMs || 300);
        tgt.ai.wasKnocked = true;
      }
    }

    /* 命中停顿：由 Game.step 统一处理（期间 time 不前进） */
    this.hitstop = Math.max(this.hitstop, opt.hitstop !== undefined ? opt.hitstop : (crit ? 78 : 52));

    this.bus.emit('damage', {
      game: this, src: src, tgt: tgt, amount: dmg, kind: kind, crit: crit, color: col, opt: opt
    });

    if (tgt.hp <= 0) this.kill(tgt);
    return dmg;
  };

  Game.prototype.heal = function (u, amount, opt) {
    opt = opt || {};
    if (!u || u.dead || amount <= 0) return 0;
    if (u.hp >= u.hpMax) return 0;
    var amt = Math.min(amount, u.hpMax - u.hp);
    u.hp += amt;
    this.bus.emit('heal', { game: this, unit: u, amount: amt, opt: opt });
    return amt;
  };

  /* ============ 阵亡 / 判胜 ============ */
  Game.prototype.kill = function (u, opt) {
    if (u.dead) return;
    opt = opt || {};
    /* 向日葵（花鸟风月）：从场上摘掉即可，不参与胜负结算 */
    if (u.flower) {
      Prims.breakFlower(this, u);
      return;
    }
    /* 人偶（爱丽丝）：打空血就是散场（爆弹按半伤引爆），不走阵亡流程 */
    if (u.doll) {
      Entities.dollKilled(this, u);
      return;
    }

    /* 不死鸟：首次致死不判负，原地炸开 → 火茧 → 2 秒后带火复活 */
    if (!u.phoenixUsed && this.phoenixSkill(u)) {
      this.phoenix(u);
      return;
    }

    /* 阵亡时摘掉隐身与待回收，避免残留的心没人收 */
    u.veil = null;
    u.recallAt = 0;
    u.recallSkill = null;
    u.trainPush = false;

    u.dead = true;
    M.Composite.remove(this.world, u.body);
    this.bus.emit('death', { game: this, unit: u });

    /* 真身阵亡：己方分身（def.clone）一并消散 */
    if (!u.def.clone) {
      for (var i = 0; i < this.units.length; i++) {
        var o = this.units[i];
        if (!o.dead && o.team === u.team && o.def.clone) this.kill(o);
      }
    }

    /* 胜负只看真身：只剩一支存活队伍（或全灭）才结算，N 队混战继续打 */
    var aliveTeams = [];
    for (var j = 0; j < this.units.length; j++) {
      var w = this.units[j];
      if (w.dead || w.def.clone) continue;
      if (aliveTeams.indexOf(w.team) < 0) aliveTeams.push(w.team);
    }
    if (aliveTeams.length >= 2) return;

    this.state = 'over';
    this.winner = aliveTeams.length === 1 ? aliveTeams[0] : -1;
    this.overT = 0;
    this.bus.emit('roundOver', { game: this, winner: this.winner, byTimeout: false });
  };

  /* 到点：按队求和剩余血量（只算真身），血多者胜，差 < 1 算平 */
  Game.prototype.timeUp = function () {
    if (this.state !== 'fight') return;
    var sums = this.teams.map(function () { return 0; });
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (u.dead || u.def.clone) continue;
      if (sums[u.team] === undefined) sums[u.team] = 0;
      sums[u.team] += u.hp;
    }
    this.state = 'over';
    this.overT = 0;
    this.byTimeout = true;

    var best = -Infinity, worst = Infinity, bestT = -1;
    for (var t = 0; t < sums.length; t++) {
      if (sums[t] > best) { best = sums[t]; bestT = t; }
      if (sums[t] < worst) worst = sums[t];
    }
    this.winner = (best - worst) < 1 ? -1 : bestT;
    this.bus.emit('roundOver', { game: this, winner: this.winner, byTimeout: true });
  };

  Game.prototype.teamHp = function (ti) {
    var s = 0;
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (u.dead || u.def.clone || u.team !== ti) continue;
      s += Math.max(0, u.hp);
    }
    return Math.round(s);
  };

  Game.prototype.aliveTeams = function () {
    var out = [];
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (u.dead || u.def.clone) continue;
      if (out.indexOf(u.team) < 0) out.push(u.team);
    }
    return out;
  };

  /* ============ 召唤（四重存在 / 净颇梨之镜） ============
     def 由技能在 start 里拼好（hp / atk / ai / clone / skills / summonMs），
     这里只负责建物理体、组 unit 对象、塞进 units。分身会吃索敌、会被打死，
     到 summon.until 自动消散（见 step）。 */
  Game.prototype.spawnSummon = function (owner, def, x, y) {
    var A = this.arena;
    x = U.clamp(x, A.x + def.radius + 12, A.x + A.w - def.radius - 12);
    y = U.clamp(y, A.y + def.radius + 12, A.y + A.h - def.radius - 12);

    var body = M.Bodies.circle(x, y, def.radius, {
      restitution: this.rules.restitution,
      friction: 0.01,
      frictionAir: this.rules.frictionAir,
      density: 0.001
    });
    M.Body.setVelocity(body, { x: this.rng.range(-1.5, 1.5), y: this.rng.range(-1.5, 1.5) });
    M.Composite.add(this.world, body);

    var foe = this.nearestEnemy(owner);
    var ang = foe
      ? Math.atan2(foe.body.position.y - y, foe.body.position.x - x) + this.rng.range(-0.35, 0.35)
      : this.rng.range(0, Math.PI * 2);

    var skills = [];
    if (def.skills && def.skills.length) {
      for (var i = 0; i < def.skills.length; i++) {
        var sd = def.skills[i];
        if (!sd || !sd.id || sd.enabled === false) continue;
        skills.push({ def: sd, id: sd.id, cd: 0, cd0: sd.cd || 1000 });
      }
    }

    var u = {
      def: def,
      team: owner.team,
      body: body,
      hp: def.hp,
      hpMax: def.hp,
      cd: this.rng.range(260, 720),
      recover: 0,
      flash: 0,
      dead: false,
      status: [],
      target: null,
      lastHitAt: -1,
      atkNow: 0,
      veil: null,
      dash: null,
      haste: null,
      roseCd: 0,
      flowerSlow: null,
      flowerTrail: null,
      judgement: null,
      phoenixUsed: false,
      trainPush: false,
      summon: { owner: owner, until: this.time + (def.summonMs || 4000) },
      skills: skills,
      castGate: def.skillT ? this.time + def.skillT : 0,
      ai: {
        mode: 'roam',
        heading: { x: Math.cos(ang), y: Math.sin(ang) },
        knockT: -1,
        wasKnocked: false,
        engageT: 0,
        fatigue: 0,
        fatigueT: 0,
        calmUntil: 0,
        bounces: 0,
        lastMeet: 0
      }
    };
    this.units.push(u);
    this.bus.emit('summon', { game: this, unit: u, owner: owner });
    return u;
  };

  /* ============ 不死鸟（妹红）：首次致死 → 炸开火茧 → 带火复活 ============ */
  Game.prototype.phoenixSkill = function (u) {
    if (!u || !u.skills) return null;
    for (var i = 0; i < u.skills.length; i++) {
      if (u.skills[i] && u.skills[i].def && u.skills[i].def.id === 'phoenix') return u.skills[i];
    }
    return null;
  };

  Game.prototype.phoenix = function (u) {
    var inst = this.phoenixSkill(u);
    var d = (inst && inst.def) || {};
    var p = u.body.position;

    u.phoenixUsed = true;
    u.hp = 0;
    u.dead = true;
    u.revivePos = { x: p.x, y: p.y };
    u.reviveAt = this.time + (d.reviveMs === undefined ? 2000 : d.reviveMs);
    u.casting = null;
    u.dash = null;
    u.status.length = 0;
    u.veil = null;
    if (inst) inst.cd = inst.cd0 = 999999;
    M.Composite.remove(this.world, u.body);

    /* 原地爆开：半径内所有敌人吃伤害（dmg 可为 0：此时只击退） */
    var r = d.blastR || 260;
    var blastDmg = d.dmg === undefined ? 40 : d.dmg;
    var list = this.hittables();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead || e.team === u.team) continue;
      if (U.dist(e.body.position, p) >= r + e.def.radius) continue;
      if (blastDmg > 0) {
        this.applyDamage(u, e, blastDmg, {
          kind: 'skill', skill: inst, knock: d.knock || 16,
          color: d.color || '#ff6a12', dmgColor: d.dmgColor, hitstop: 110
        });
      } else if (d.knock && !e.doll && !e.flower) {
        var kdir = U.norm(U.sub(e.body.position, p));
        if (U.len(kdir) < 0.3) kdir = { x: 1, y: 0 };
        M.Body.setVelocity(e.body, {
          x: e.body.velocity.x + kdir.x * d.knock,
          y: e.body.velocity.y + kdir.y * d.knock
        });
        if (e.ai) { e.ai.knockT = this.time + 300; e.ai.wasKnocked = true; }
      }
    }
    this.bus.emit('phoenix', {
      game: this, unit: u, x: p.x, y: p.y,
      radius: r, color: d.color || '#ff6a12', reviveMs: d.reviveMs === undefined ? 2000 : d.reviveMs
    });
  };

  Game.prototype.revivePhoenix = function (u) {
    var inst = this.phoenixSkill(u);
    var d = (inst && inst.def) || {};
    var A = this.arena;
    var r = u.def.radius;
    var pos = u.revivePos || u.body.position;
    var x = U.clamp(pos.x, A.x + r + 12, A.x + A.w - r - 12);
    var y = U.clamp(pos.y, A.y + r + 12, A.y + A.h - r - 12);

    var body = M.Bodies.circle(x, y, r, {
      restitution: this.rules.restitution,
      friction: 0.01,
      frictionAir: this.rules.frictionAir,
      density: 0.001
    });
    M.Body.setVelocity(body, { x: 0, y: 0 });
    M.Composite.add(this.world, body);

    u.body = body;
    u.dead = false;
    u.reviveAt = 0;
    u.revivePos = null;
    u.hp = Math.min(u.hpMax, d.reviveHp || 500);
    u.flash = 0;
    u.recover = 0;

    /* 复活后的一身火：加速 / 自燃 / 贴身灼烧 / 狂化 */
    u.reviveBuff = d.spdMul || 1.5;
    u.atkNow = d.atkAfter || u.def.atk;
    u.flameDrain = {
      dmg: d.drain || 15,
      every: d.drainEvery || 500,
      t: 0,
      color: d.drainColor || '#ff8a3d'
    };
    u.aura = {
      dmg: d.auraDmg || 10,
      every: d.auraEvery || 500,
      r: d.auraR || 40,
      color: d.auraColor || '#ff6a12',
      skill: inst,
      t: 0
    };
    u.rage = d.enrage ? { pad: d.ragePad || 620 } : null;

    var foe = this.nearestEnemy(u);
    if (foe) {
      u.face = foe.body.position.x >= x ? 1 : -1;
      u.ai.heading = U.norm(U.sub(foe.body.position, { x: x, y: y }));
    }
    u.ai.knockT = -1;
    u.ai.wasKnocked = false;
    u.ai.calmUntil = 0;
    u.ai.engageT = 0;
    u.ai.fatigueT = 0;
    if (u.rage) {
      u.ai.mode = (foe && U.dist(foe.body.position, { x: x, y: y })
        - u.def.radius - foe.def.radius <= u.rage.pad) ? 'engage' : 'roam';
      u.ai.fatigue = 1e9;
    } else {
      u.ai.mode = 'roam';
    }
    this.bus.emit('phoenixRevive', {
      game: this, unit: u, x: x, y: y, radius: r, color: d.color || '#ff6a12'
    });
  };

  /* ============ 隐身到期（本我解放）：现身 → 排队回收 ============ */
  Game.prototype.unveil = function (u) {
    var v = u.veil;
    var col = (v && v.color) || u.def.color;
    var p = u.body.position;
    u.veil = null;

    var delay = (v && v.recallDelay) || 0;
    if (delay > 0) {
      u.recallAt = this.time + delay;
      u.recallSkill = v.skill;
    } else {
      Entities.recallHearts(this, u, v && v.skill);
    }
    this.bus.emit('unveil', { game: this, unit: u, x: p.x, y: p.y, color: col, delay: delay });

    var foe = this.nearestEnemy(u);
    if (foe) {
      u.ai.heading = U.norm(U.sub(foe.body.position, p));
      u.face = foe.body.position.x >= p.x ? 1 : -1;
    }
    u.ai.knockT = -1;
    u.ai.wasKnocked = false;
  };

  Game.prototype.recallNow = function (u) {
    if (!u) return;
    var inst = u.recallSkill;
    u.recallAt = 0;
    u.recallSkill = null;
    if (u.dead || !u.body) return;
    var n = Entities.recallHearts(this, u, inst);
    this.bus.emit('recall', { game: this, unit: u, count: n, x: u.body.position.x, y: u.body.position.y });
  };

  /* ============ 十王审判到期：把记录到的伤害一次性返还 ============ */
  Game.prototype.settleJudgement = function (u) {
    var j = u.judgement;
    if (!j) return;
    if (this.tstopActive().length) return;       /* 时停期间延后结算 */
    u.judgement = null;

    var amount = j.recorded || 0;
    if (j.cap > 0) amount = Math.min(amount, j.cap);
    if (amount <= 0) {
      this.bus.emit('judgeVerdict', { game: this, unit: u, amount: 0 });
      return;
    }
    var foe = this.enemyOf(u.team, u.body.position.x, u.body.position.y);
    if (!foe) return;
    var col = (j.skill && j.skill.def && j.skill.def.color) || (j.skill && j.skill.color) || '#7f6bd8';
    this.applyDamage(u, foe, amount, {
      kind: 'skill', skill: j.skill, noJudge: true,
      dmgColor: col, color: col, hitstop: 96
    });
    this.bus.emit('judgeSettle', {
      game: this, unit: u, target: foe, amount: amount, color: col
    });
  };

  /* ============ 血量历史（永夜归返）：每 hpTrackMs 记一格，滚动保留 ============ */
  Game.prototype.trackHpHist = function (inst, u, ms) {
    var H = inst.hist;
    if (!H) {
      H = inst.hist = { every: inst.def.hpTrackMs || 100, acc: 0, list: [] };
      H.list.push({ t: this.time, hp: u.hp });
    }
    var keep = (inst.def.rewindMs || 4000) + H.every * 2;
    H.acc += ms;
    while (H.acc >= H.every) {
      H.acc -= H.every;
      H.list.push({ t: this.time, hp: u.hp });
    }
    while (H.list.length > 2 && this.time - H.list[1].t > keep) H.list.shift();
  };

  Game.prototype.hpHistAt = function (inst, ago) {
    var H = inst && inst.hist;
    if (!H || !H.list.length) return null;
    var target = this.time - ago;
    if (target < H.list[0].t) return H.list[0].hp;
    var hp = H.list[0].hp;
    for (var i = 0; i < H.list.length; i++) {
      if (H.list[i].t > target) break;
      hp = H.list[i].hp;
    }
    return hp;
  };

  Game.prototype.result = function () {
    var self = this;
    return {
      winner: this.winner,
      byTimeout: this.byTimeout,
      ms: this.time,
      frames: this.frames,
      seed: this.seed,
      mode: this.mode,
      teams: this.teams.map(function (t) { return t.name; }),
      hp: this.teams.map(function (_, i) { return self.teamHp(i); }),
      dmgStats: JSON.parse(JSON.stringify(this.dmgStats))
    };
  };

  /* ============ 开一局：校验 + 默认值 ============ */
  function create(opt) {
    opt = opt || {};
    var descriptor = opt.descriptor || {};

    var setup = Roster.build(descriptor);
    if (setup.teams.length < 2) {
      throw new Error('[TBP] 至少需要 2 支有效队伍才能开局' +
        (setup.errors.length ? '：' + setup.errors.join('；') : ''));
    }

    /* 异变折叠：未知 / 未实装 / 互斥问题进 errors（并入 setupErrors），
       不抛错不崩。A 层挂点：装配期异变在这里改本局克隆出来的 def，
       characters-data 原始数据不受影响（改完才建单位，数值自然生效）。 */
    var muts = Mutations.resolve(descriptor.muts);
    Mutations.applyDefs(setup.teams, muts.params);
    setup.errors = setup.errors.concat(muts.errors);

    var mode = opt.mode || descriptor.mode || 'fight';
    if (!MODES[mode]) throw new Error('[TBP] 未知对局模式: ' + mode);

    var seed;
    if (opt.seed !== undefined && opt.seed !== null) seed = Number(opt.seed) >>> 0;
    else if (descriptor.seed !== undefined && descriptor.seed !== null) seed = Number(descriptor.seed) >>> 0;
    else seed = RNG.newSeed();

    var rules = {};
    Object.keys(C.rules).forEach(function (k) { rules[k] = C.rules[k]; });
    if (opt.rules) {
      Object.keys(opt.rules).forEach(function (k) {
        if (opt.rules[k] !== undefined) rules[k] = opt.rules[k];
      });
    }

    var bus = opt.events || Events.create();

    return new Game({
      descriptor: descriptor,
      setup: setup,
      mut: muts,
      seed: seed,
      mode: mode,
      rules: rules,
      bus: bus
    });
  }

  /* ============ 每帧推进（固定步长 1000/60，由外部驱动） ============ */
  Game.prototype.step = function (ms) {
    if (ms === undefined) ms = C.stepMs;
    this.frames++;

    if (this.state !== 'fight') { this.overT += ms; return; }

    /* 命中停顿：这一帧整场冻结，time 不前进（渲染仍可照常出帧） */
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - ms);
      return;
    }

    this.time += ms;

    if (this.rules.timeLimit > 0 && this.time >= this.rules.timeLimit) {
      this.timeUp();
      return;
    }

    if (this.startT > 0) this.startT -= ms;

    var i, u;
    /* 火茧到期（不死鸟）：dead 的单位在主循环里会被跳过，复活判定单独先跑 */
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (u.dead && u.reviveAt && this.time >= u.reviveAt) this.revivePhoenix(u);
    }
    /* 隐身到期（本我解放）→ 现身后排队回收 */
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (!u.dead && u.veil && this.time >= u.veil.until) this.unveil(u);
    }
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (!u.dead && u.recallAt && this.time >= u.recallAt) this.recallNow(u);
    }
    /* 十王审判到期 */
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (!u.dead && u.judgement && this.time >= u.judgement.until) this.settleJudgement(u);
    }
    /* 技能待发队列（恐怖回忆抄到的技能若需排队，由 Skills 自己处理） */
    if (Skills.drainCopyQueue) Skills.drainCopyQueue(this);

    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (u.dead) continue;
      u.cd = Math.max(0, u.cd - ms);
      u.flash = Math.max(0, u.flash - ms);
      u.recover = Math.max(0, u.recover - ms);
      this.tickStatus(u, ms);
      if (u.dead) continue;

      /* 自燃（不死鸟复活后）：时停期间暂停（计时不推进），到 0 直接退场 */
      if (u.flameDrain && !this.tstopActive().length) {
        var fd = u.flameDrain;
        fd.t += ms;
        while (fd.t >= fd.every && !u.dead) {
          fd.t -= fd.every;
          u.hp = Math.max(0, u.hp - fd.dmg);
          this.bus.emit('flameDrain', {
            game: this, unit: u, amount: fd.dmg, x: u.body.position.x, y: u.body.position.y,
            color: fd.color
          });
          if (u.hp <= 0) this.kill(u);
        }
        if (u.dead) continue;
      }

      /* 分身到期自动消散 */
      if (u.summon && this.time >= u.summon.until) {
        u.dead = true;
        M.Composite.remove(this.world, u.body);
        this.bus.emit('summonEnd', {
          game: this, unit: u, x: u.body.position.x, y: u.body.position.y, color: u.def.color
        });
        continue;
      }
    }

    /* 时停定身同步：先于 AI，定身/解冻当帧生效 */
    this.syncTimeStops();

    AI.update(this, ms);
    Skills.update(this, ms);
    Prims.update(this, ms);
    M.Engine.update(this.engine, ms);
    Entities.update(this, ms);      /* 人偶 / 残影 / 结界波 / 竖墙 / 神签 / 列车（物理之后：位置接管要压过物理） */
    Prims.postUpdate(this, ms);     /* 物理步进之后：蔷薇边界修正（不能放在物理前，否则下一帧被顶回去） */

    /* C 层挂点：场上事件异变（陨石 / 传送 / 空投 / 中立 / 神签）的每帧
       ticker。Mutations.tick 内部判空自守，没挂异变时零开销；
       实装时注意时停期间冻结（tick 内判 g.tstopActive()）。 */
    Mutations.tick(this, ms);
  };

  return {
    Game: Game,
    create: create
  };
});
