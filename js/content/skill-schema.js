/* =========================================================
 * js/content/skill-schema.js — 技能参数 schema（单源，模块 content/skill-schema）
 * ---------------------------------------------------------
 * 本文件由旧项目 js/skills.js 模板默认值 + js/editor.js 的 SKILL_EXTRA /
 * SKILL_LABEL 提取合并而来，今后是技能参数字段的唯一来源：
 *   · defaults  模板默认值（角色数据没配的字段回落到它）
 *   · fields    技能专属可调参数 [key, label, min, max, step]
 *   · labels    覆盖通用行文案（dmg / hits / hitsNote）
 *   · special   非数值的特殊字段（如 satori_recall 的 copyPool）
 * 技能的 want / tick / start 逻辑模板在后续阶段另行迁入，不放在本文件。
 * 修改字段说明：改这里，同时跑 node tests/run.js 验证全部角色数据仍合法。
 * ========================================================= */
TBP.define('content/skill-schema', function () {
  'use strict';

  /* 通用字段（编辑器 / 校验共用；type=duration 的值以 ms 存储、界面按秒显示） */
  var COMMON_FIELDS = [
    { key: 'cd', label: '冷却', type: 'duration', min: 100, max: 60000, step: 100 },
    { key: 'cast', label: '前摇', type: 'duration', min: 0, max: 3000, step: 100 },
    { key: 'range', label: '射程', type: 'number', min: 100, max: 1500, step: 10 },
    { key: 'dmg', label: '伤害', type: 'number', min: 0, max: 999, step: 1 },
    { key: 'hits', label: '段数', type: 'number', min: 1, max: 20, step: 1 },
    { key: 'enabled', label: '启用', type: 'bool' },
    { key: 'color', label: '主题色', type: 'color' },
    { key: 'dmgColor', label: '飘字色', type: 'color', optional: true },
    { key: 'color2', label: '副色', type: 'color', optional: true }
  ];

  var SKILLS = {
    "yin_yang": {
      "name": "阴阳玉",
      "desc": "掷出追踪的阴阳玉",
      "passive": false,
      "defaults": {
        "cd": 4000,
        "cast": 300,
        "range": 620,
        "dmg": 50,
        "enabled": true,
        "color": "#ff5f63"
      },
      "fields": []
    },
    "dream_seal": {
      "name": "梦想封印",
      "desc": "高速突进，撞上就炸",
      "passive": false,
      "defaults": {
        "cd": 5000,
        "cast": 220,
        "range": 560,
        "dmg": 70,
        "enabled": true,
        "color": "#ffd166"
      },
      "fields": []
    },
    "master_spark": {
      "name": "魔炮",
      "desc": "蓄力后射出贯穿光束",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 820,
        "range": 1100,
        "dmg": 100,
        "enabled": true,
        "color": "#ffe14a"
      },
      "fields": []
    },
    "meteor": {
      "name": "流星雨",
      "desc": "在对手附近落下多颗流星",
      "passive": false,
      "defaults": {
        "cd": 6500,
        "cast": 420,
        "range": 780,
        "dmg": 50,
        "hits": 5,
        "enabled": true,
        "color": "#ff9b3d"
      },
      "fields": []
    },
    "knife": {
      "name": "投掷飞刀",
      "desc": "朝对手所在方向掷出飞刀，碰墙反弹一次",
      "passive": false,
      "defaults": {
        "cd": 100,
        "cast": 0,
        "range": 950,
        "dmg": 10,
        "enabled": true,
        "color": "#dfe6f2"
      },
      "fields": []
    },
    "time_stop": {
      "name": "时间停止",
      "desc": "时停 3 秒：对手定住，绕其一周浮出刀阵（段数=hits）；时间恢复后齐射穿透",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 500,
        "range": 1000,
        "dmg": 10,
        "hits": 10,
        "enabled": true,
        "color": "#cfd6e4"
      },
      "fields": []
    },
    "spear": {
      "name": "冈格尼尔",
      "desc": "结晶血枪巨大化后掷出（直飞不追踪），命中后吸血一半",
      "passive": false,
      "defaults": {
        "cd": 4000,
        "cast": 300,
        "range": 900,
        "dmg": 60,
        "healFrac": 0.5,
        "enabled": true,
        "color": "#e24a5a"
      },
      "fields": []
    },
    "red_mist": {
      "name": "红雾",
      "desc": "血色红雾弥漫全场：每秒对手掉血，自己回等量血（持续秒数 = 段数）",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 500,
        "range": 1300,
        "dmg": 18,
        "hits": 4,
        "dur": 4000,
        "every": 1000,
        "enabled": true,
        "color": "#c9364a"
      },
      "fields": []
    },
    "death_shot": {
      "name": "死枪",
      "desc": "背后张开扇子，面朝对手乱射 5 束死之光束与 5 只蝶弹（带 30° 偏差）",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 520,
        "range": 1100,
        "dmg": 50,
        "dmg2": 20,
        "hits": 5,
        "hits2": 5,
        "spread": 30,
        "spread2": 30,
        "arc2": 76,
        "enabled": true,
        "color": "#d9b8ff",
        "color2": "#ff9ed8"
      },
      "fields": [
        [
          "dmg2",
          "蝶弹伤害",
          0,
          999,
          1
        ],
        [
          "hits2",
          "蝶弹数量",
          1,
          20,
          1
        ],
        [
          "spread",
          "光束散布(度)",
          0,
          180,
          1
        ],
        [
          "spread2",
          "蝶弹偏移(度)",
          0,
          180,
          1
        ],
        [
          "arc2",
          "蝶弹铺开弧(度)",
          0,
          180,
          1
        ]
      ],
      "labels": {
        "dmg": "光束伤害",
        "hits": "光束段数",
        "hitsNote": "一次放几束"
      }
    },
    "wushouguo": {
      "name": "无寿国",
      "desc": "召唤 5 只四处游荡的幽灵，敌人碰到受 10 点伤害；每只碰 2 次或存活 4 秒后消散",
      "passive": false,
      "defaults": {
        "cd": 7000,
        "cast": 300,
        "range": 1200,
        "dmg": 10,
        "hits": 5,
        "dur": 4000,
        "hitMax": 2,
        "rearmMs": 420,
        "speed": 4.6,
        "turnEvery": 720,
        "enabled": true,
        "color": "#d9f2ff"
      },
      "fields": [
        [
          "dur",
          "幽灵存活(ms)",
          500,
          12000,
          100
        ],
        [
          "hitMax",
          "可碰次数",
          1,
          10,
          1
        ],
        [
          "rearmMs",
          "二次相碰间隔(ms)",
          100,
          3000,
          20
        ],
        [
          "speed",
          "游荡速度",
          0.5,
          20,
          0.2
        ],
        [
          "turnEvery",
          "换向间隔(ms)",
          100,
          5000,
          50
        ]
      ],
      "labels": {
        "dmg": "单次伤害",
        "hits": "幽灵数量",
        "hitsNote": "一次招几只"
      }
    },
    "youmu_rush": {
      "name": "瞬步斩",
      "desc": "化作残影高速突进，对途径的所有敌人造成伤害（穿透不停车）",
      "passive": false,
      "defaults": {
        "cd": 5000,
        "cast": 0,
        "range": 520,
        "dmg": 80,
        "power": 30,
        "dur": 320,
        "knock": 12,
        "ghost": true,
        "ghostEvery": 26,
        "enabled": true,
        "color": "#8ef0b6"
      },
      "fields": [
        [
          "power",
          "冲刺初速",
          8,
          60,
          1
        ],
        [
          "dur",
          "冲刺时长(ms)",
          120,
          800,
          10
        ],
        [
          "ghostEvery",
          "残影间隔(ms)",
          10,
          80,
          2
        ]
      ]
    },
    "cross_slash": {
      "name": "十字斩",
      "desc": "锁定敌人，切出红色、白色两道十字交叉的刀光，每刀一段伤害",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 300,
        "range": 700,
        "dmg": 60,
        "hits": 2,
        "armLen": 320,
        "slashWidth": 96,
        "slashGap": 170,
        "slashLife": 340,
        "knock": 8,
        "enabled": true,
        "color": "#ff4d5e"
      },
      "fields": [
        [
          "armLen",
          "刀光半长",
          100,
          700,
          10
        ],
        [
          "slashWidth",
          "刀光宽度",
          40,
          220,
          4
        ],
        [
          "slashGap",
          "两刀间隔(ms)",
          0,
          600,
          10
        ],
        [
          "slashLife",
          "刀光残留(ms)",
          150,
          800,
          10
        ]
      ]
    },
    "laevatein": {
      "name": "莱瓦汀",
      "desc": "挥舞巨大的火焰剑横扫四分之一圆：剑长=场地黑线的宽，扇形内敌人全部吃伤害",
      "passive": false,
      "defaults": {
        "cd": 6000,
        "cast": 520,
        "range": 920,
        "dmg": 90,
        "arc": 1.5707963267948966,
        "sweepMs": 300,
        "knock": 14,
        "enabled": true,
        "color": "#e83820"
      },
      "fields": []
    },
    "four_of_a_kind": {
      "name": "四重存在",
      "desc": "召唤 3 个分身（各 100 血，只会普攻），最多存在 4 秒；场上已有分身时不重复放",
      "passive": false,
      "defaults": {
        "cd": 12000,
        "cast": 420,
        "range": 1600,
        "dmg": 0,
        "hits": 3,
        "dur": 4000,
        "hp": 100,
        "atk": 10,
        "enabled": true,
        "color": "#ffd23e"
      },
      "fields": []
    },
    "boundary_wave": {
      "name": "境界波",
      "desc": "瞬移到至少一个擂台宽的位置，以落点为圆心放出结界波，撞墙反弹一次",
      "passive": false,
      "defaults": {
        "cd": 7000,
        "cast": 1000,
        "range": 1600,
        "dmg": 40,
        "enabled": true,
        "color": "#b18cf0",
        "hopMin": 0,
        "hopPad": 26,
        "gapHl": 0,
        "gapHw": 58,
        "gapLead": 220,
        "gapLinger": 1000,
        "waveSpeed": 1.5,
        "waveCount": 3,
        "waveGap": 130,
        "waveWidth": 22,
        "waveTail": 250,
        "bounce": 1,
        "hitMax": 5,
        "knock": 6
      },
      "fields": [
        [
          "hopMin",
          "瞬移最小距离(0=擂台宽)",
          0,
          1600,
          20
        ],
        [
          "hopPad",
          "落点离墙(px)",
          0,
          300,
          10
        ],
        [
          "gapHl",
          "隙间半长(0=自动)",
          0,
          400,
          10
        ],
        [
          "gapHw",
          "隙间厚度",
          10,
          160,
          2
        ],
        [
          "gapLead",
          "瞬移前几毫秒撕缝",
          0,
          900,
          20
        ],
        [
          "gapLinger",
          "瞬移后缝留多久(ms)",
          0,
          3000,
          50
        ],
        [
          "waveSpeed",
          "波速(px/ms)",
          0.2,
          5,
          0.1
        ],
        [
          "waveCount",
          "波纹条数",
          1,
          6,
          1
        ],
        [
          "waveGap",
          "波纹间隔(波长)",
          0,
          400,
          10
        ],
        [
          "waveWidth",
          "波前厚度",
          6,
          140,
          2
        ],
        [
          "waveTail",
          "越过最远角后多跑",
          0,
          1200,
          50
        ],
        [
          "bounce",
          "墙面反射(0/1)",
          0,
          1,
          1
        ],
        [
          "hitMax",
          "单目标命中上限",
          1,
          20,
          1
        ]
      ],
      "labels": {
        "dmg": "单次伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（按波前扫过结算）"
      }
    },
    "ghost_train": {
      "name": "废弃列车",
      "desc": "在身前撕开隙间开出一列废弃电车：撞中对手造成伤害，并一路把他顶到墙上",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 520,
        "range": 1600,
        "dmg": 100,
        "enabled": true,
        "color": "#b18cf0",
        "gapOffset": 90,
        "trainSpeed": 1.42,
        "trainLen": 716,
        "trainHalfW": 38,
        "gapMs": 1200
      },
      "fields": [
        [
          "gapOffset",
          "隙间离身前(px)",
          0,
          400,
          10
        ],
        [
          "trainSpeed",
          "车速(px/ms)",
          0.2,
          4,
          0.05
        ],
        [
          "trainLen",
          "车长(判定)",
          120,
          2000,
          10
        ],
        [
          "trainHalfW",
          "车半宽(判定)",
          30,
          160,
          5
        ],
        [
          "gapMs",
          "隙间停留(ms)",
          100,
          2000,
          50
        ]
      ],
      "labels": {
        "dmg": "撞击伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（每个目标只撞一次）"
      }
    },
    "mokou_kaifu": {
      "name": "凯风快晴",
      "desc": "跃起砸向对手，落地 60 伤害；随即整片地面炸开火墙，再 60 伤",
      "passive": false,
      "defaults": {
        "cd": 7000,
        "cast": 260,
        "range": 780,
        "dmg": 60,
        "dmgFire": 60,
        "knock": 16,
        "airMs": 500,
        "blastR": 150,
        "fireDelay": 240,
        "fireHalfW": 200,
        "fireHalfH": 150,
        "fireLife": 1500,
        "enabled": true,
        "color": "#ff6a12"
      },
      "fields": [
        [
          "airMs",
          "空中时长(ms)",
          100,
          1500,
          20
        ],
        [
          "blastR",
          "落地冲击半径",
          60,
          400,
          10
        ],
        [
          "knock",
          "落地击退",
          0,
          40,
          1
        ],
        [
          "dmgFire",
          "火墙伤害",
          0,
          300,
          5
        ],
        [
          "fireDelay",
          "落地到火起(ms)",
          0,
          1200,
          20
        ],
        [
          "fireHalfW",
          "火柱半宽(px)",
          40,
          400,
          10
        ],
        [
          "fireHalfH",
          "火柱半高(px)",
          40,
          320,
          10
        ],
        [
          "fireLife",
          "火柱存续(ms)",
          300,
          5000,
          50
        ]
      ],
      "labels": {
        "dmg": "落地冲击伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（落地一次、火柱每个目标一次）"
      }
    },
    "phoenix": {
      "name": "不死鸟",
      "desc": "全局一次：首次阵亡不判负，原地炸开，2 秒后带火复活（更快、自燃、贴身灼烧）",
      "passive": false,
      "defaults": {
        "cd": 0,
        "cast": 0,
        "range": 0,
        "dmg": 40,
        "blastR": 260,
        "knock": 16,
        "reviveMs": 2000,
        "reviveHp": 500,
        "spdMul": 1.5,
        "atkAfter": 20,
        "drain": 15,
        "drainEvery": 500,
        "drainColor": "#ff8a3d",
        "auraDmg": 10,
        "auraEvery": 500,
        "auraR": 40,
        "auraColor": "#ff6a12",
        "enrage": true,
        "ragePad": 620,
        "enabled": true,
        "color": "#ff6a12"
      },
      "fields": [
        [
          "blastR",
          "爆开半径",
          60,
          600,
          10
        ],
        [
          "knock",
          "爆开击退",
          0,
          40,
          1
        ],
        [
          "reviveMs",
          "火茧时长(ms)",
          200,
          8000,
          100
        ],
        [
          "reviveHp",
          "复活血量",
          50,
          1000,
          10
        ],
        [
          "spdMul",
          "复活移速倍率",
          1,
          3,
          0.05
        ],
        [
          "drain",
          "自燃每次伤害",
          0,
          100,
          1
        ],
        [
          "drainEvery",
          "自燃间隔(ms)",
          100,
          2000,
          50
        ],
        [
          "auraDmg",
          "灼烧伤害",
          0,
          60,
          1
        ],
        [
          "auraEvery",
          "灼烧间隔(ms)",
          100,
          2000,
          50
        ],
        [
          "auraR",
          "灼烧范围(px)",
          0,
          160,
          5
        ]
      ],
      "labels": {
        "dmg": "爆开伤害(0=只推不扣血)",
        "hits": "段数",
        "hitsNote": "本技能不用（触发即炸一次）"
      }
    },
    "self_release": {
      "name": "本我解放",
      "desc": "撒出 12 颗爱心，随后隐去身形两秒；再现身两秒后爱心倒流回收，再打一遍",
      "passive": false,
      "defaults": {
        "cd": 7000,
        "cast": 300,
        "range": 1400,
        "dmg": 10,
        "hits": 12,
        "enabled": true,
        "color": "#7bf05f",
        "heartSpeed": 11,
        "heartSlowAt": 260,
        "heartSlowMs": 420,
        "heartDrift": 3.2,
        "heartBias": 0.65,
        "heartArc": 90,
        "driftPull": 0.3,
        "heartTurnEvery": 500,
        "heartR": 30,
        "heartLife": 9000,
        "heartKnock": 4,
        "recallSpeed": 28,
        "recallLife": 2600,
        "recallDelay": 2000,
        "veilMs": 2000
      },
      "fields": [
        [
          "veilMs",
          "隐身时长(ms)",
          0,
          6000,
          100
        ],
        [
          "recallDelay",
          "现身到回收(ms)",
          0,
          6000,
          100
        ],
        [
          "heartSpeed",
          "爱心出膛速度",
          2,
          30,
          0.5
        ],
        [
          "heartSlowAt",
          "飞出多久减速(ms)",
          0,
          2000,
          20
        ],
        [
          "heartSlowMs",
          "减速时长(ms)",
          1,
          2000,
          20
        ],
        [
          "heartDrift",
          "减速后游荡速度",
          0.5,
          20,
          0.2
        ],
        [
          "heartBias",
          "朝对手集中比例",
          0,
          1,
          0.05
        ],
        [
          "heartArc",
          "集中扇区半角(°)",
          5,
          180,
          5
        ],
        [
          "driftPull",
          "游荡追人强度",
          0,
          1,
          0.02
        ],
        [
          "heartTurnEvery",
          "换向间隔(ms)",
          120,
          2000,
          20
        ],
        [
          "heartR",
          "爱心判定半径",
          6,
          60,
          1
        ],
        [
          "heartLife",
          "爱心存活(ms)",
          500,
          15000,
          100
        ],
        [
          "heartKnock",
          "爱心击退",
          0,
          30,
          1
        ],
        [
          "recallSpeed",
          "回收速度",
          2,
          60,
          0.5
        ],
        [
          "recallLife",
          "回收后剩余寿命(ms)",
          300,
          8000,
          100
        ]
      ]
    },
    "subterranean_rose": {
      "name": "地底蔷薇",
      "desc": "以对手为圆心长出蔷薇边界（半径 = 他与最近墙面距离的 1.2~3 倍），除她与弹幕外谁都穿不过去",
      "passive": false,
      "defaults": {
        "cd": 11000,
        "cast": 480,
        "range": 1500,
        "dmg": 20,
        "enabled": true,
        "color": "#3f8dff",
        "color2": "#0b1e55",
        "mul": 3,
        "mulCenter": 1.2,
        "minR": 90,
        "life": 4000,
        "fade": 420,
        "grow": 380,
        "every": 600,
        "knock": 0,
        "shake": 7,
        "hitstop": 46
      },
      "fields": [
        [
          "mul",
          "半径倍数·贴墙",
          0.5,
          4,
          0.1
        ],
        [
          "mulCenter",
          "半径倍数·中心",
          0.5,
          4,
          0.1
        ],
        [
          "minR",
          "半径下限(px)",
          20,
          300,
          10
        ],
        [
          "life",
          "存在时长(ms)",
          500,
          12000,
          100
        ],
        [
          "every",
          "同目标再次受伤(ms)",
          100,
          3000,
          50
        ],
        [
          "grow",
          "长出时间(ms)",
          0,
          1500,
          20
        ],
        [
          "fade",
          "枯萎淡出(ms)",
          0,
          2000,
          20
        ],
        [
          "knock",
          "撞界弹开力度",
          0,
          40,
          1
        ]
      ]
    },
    "satori_hypno": {
      "name": "催眠术",
      "desc": "让对手回想起创伤：减速 50%、技能伤害 -20%、每秒掉血",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 320,
        "range": 900,
        "dmg": 0,
        "enabled": true,
        "color": "#c08ae8",
        "hypoMs": 3000,
        "hypoSpd": 0.5,
        "hypoDmgMul": 0.8,
        "dot": 30,
        "dotEvery": 1000
      },
      "fields": [
        [
          "hypoMs",
          "催眠时长(ms)",
          500,
          8000,
          100
        ],
        [
          "hypoSpd",
          "移速倍率",
          0.1,
          1,
          0.05
        ],
        [
          "hypoDmgMul",
          "技能伤害倍率",
          0.1,
          1,
          0.05
        ],
        [
          "dot",
          "每秒伤害",
          0,
          200,
          1
        ],
        [
          "dotEvery",
          "掉血间隔(ms)",
          100,
          3000,
          50
        ]
      ]
    },
    "satori_recall": {
      "name": "恐怖回忆",
      "desc": "复写对手随机一个可复制的技能",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 300,
        "range": 1600,
        "dmg": 0,
        "enabled": true,
        "color": "#b07be0"
      },
      "fields": [],
      "special": [
        "copyPool"
      ]
    },
    "moses_split": {
      "name": "摩西开海",
      "desc": "立起一条竖光波，向左右推开两道海浪",
      "passive": false,
      "defaults": {
        "cd": 7000,
        "cast": 450,
        "range": 900,
        "dmg": 80,
        "pillarW": 46,
        "pillarMs": 600,
        "surgeW": 60,
        "surgeSpeed": 0.62,
        "knock": 14,
        "wavePad": 90,
        "waveHold": 320
      },
      "fields": [
        [
          "pillarW",
          "光柱宽度",
          10,
          160,
          2
        ],
        [
          "pillarMs",
          "光柱停留(ms)",
          0,
          3000,
          50
        ],
        [
          "surgeW",
          "海浪厚度",
          10,
          200,
          2
        ],
        [
          "surgeSpeed",
          "海浪速度(px/ms)",
          0.1,
          5,
          0.05
        ],
        [
          "knock",
          "海浪击退",
          0,
          40,
          1
        ],
        [
          "wavePad",
          "兜底寿命余量(ms)",
          0,
          800,
          10
        ],
        [
          "waveHold",
          "拍岸后碎(ms)",
          0,
          1200,
          20
        ]
      ],
      "labels": {
        "dmg": "光波/海浪伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（光波与浪各结算一次）"
      }
    },
    "sanae_omikuji": {
      "name": "暴乱神签",
      "desc": "依次朝天扔出三张御神签，每张炸成一朵写着吉凶的烟花",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 700,
        "range": 900,
        "dmg": 0,
        "slip": [
          {
            "name": "大吉",
            "color": "#ff8a1e",
            "p": 10,
            "dmg": 100,
            "self": 0,
            "heal": 0,
            "vuln": 1.3,
            "slow": 1
          },
          {
            "name": "吉",
            "color": "#ffd23c",
            "p": 20,
            "dmg": 60,
            "self": 0,
            "heal": 0,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "中吉",
            "color": "#ffffff",
            "p": 30,
            "dmg": 30,
            "self": 0,
            "heal": 20,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "凶",
            "color": "#e63b2e",
            "p": 25,
            "dmg": 15,
            "self": 15,
            "heal": 0,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "大凶",
            "color": "#a01319",
            "p": 15,
            "dmg": 0,
            "self": 40,
            "heal": 0,
            "vuln": 1,
            "slow": 0.5
          }
        ],
        "slipCount": 3,
        "throwGap": 300,
        "flyMs": 380,
        "holdMs": 220,
        "burstUp": 380,
        "burstSpread": 150,
        "vulnMs": 3000,
        "slowMs": 2000,
        "tripleDmg": 150,
        "tripleSelf": 80,
        "tripleHeal": 100
      },
      "fields": [
        [
          "slipCount",
          "签的张数",
          1,
          6,
          1
        ],
        [
          "throwGap",
          "出手间隔(ms)",
          0,
          900,
          10
        ],
        [
          "flyMs",
          "抛到空中(ms)",
          0,
          1200,
          20
        ],
        [
          "holdMs",
          "空中悬停(ms)",
          0,
          1500,
          20
        ],
        [
          "burstUp",
          "爆开高度(px)",
          0,
          700,
          10
        ],
        [
          "burstSpread",
          "爆开横向散布(px)",
          0,
          500,
          10
        ],
        [
          "vulnMs",
          "破防时长(ms)",
          0,
          10000,
          100
        ],
        [
          "slowMs",
          "自减速时长(ms)",
          0,
          10000,
          100
        ],
        [
          "tripleDmg",
          "三大吉追加伤害",
          0,
          400,
          10
        ],
        [
          "tripleSelf",
          "三大凶自伤",
          0,
          400,
          10
        ],
        [
          "tripleHeal",
          "三大凶对手回血",
          0,
          400,
          10
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（张数看下面「签的张数」）"
      }
    },
    "alice_dolls": {
      "name": "人偶操纵",
      "desc": "放出上海与蓬莱，停在对手身前持续开火",
      "passive": false,
      "defaults": {
        "cd": 6000,
        "cast": 400,
        "range": 900,
        "dmg": 0,
        "enabled": true,
        "color": "#ff8fb0",
        "dollHp": 60,
        "dollR": 26,
        "dollLife": 6000,
        "dollCap": 4,
        "dollGap": 300,
        "dollSide": 150,
        "flyMs": 260,
        "atkRange": 900,
        "shDmg": 10,
        "shEvery": 800,
        "shSpeed": 22,
        "shHoming": 0.05,
        "shR": 12,
        "shColor": "#ff8fb0",
        "hoDmg": 10,
        "hoEvery": 900,
        "hoW": 14,
        "hoColor": "#8fd0ff",
        "dollImg": "assets/chara/doll.png",
        "dollImgH": 4.8
      },
      "fields": [
        [
          "dollHp",
          "人偶血量",
          10,
          500,
          5
        ],
        [
          "dollR",
          "人偶尺寸",
          12,
          60,
          1
        ],
        [
          "dollLife",
          "人偶寿命(ms)",
          500,
          20000,
          100
        ],
        [
          "dollCap",
          "场上上限(具)",
          2,
          8,
          1
        ],
        [
          "dollGap",
          "停在对手身前",
          40,
          600,
          10
        ],
        [
          "dollSide",
          "左右各偏(px)",
          0,
          400,
          10
        ],
        [
          "flyMs",
          "飞出时间(ms)",
          0,
          900,
          20
        ],
        [
          "atkRange",
          "开火射程",
          100,
          1600,
          20
        ],
        [
          "shDmg",
          "上海伤害",
          0,
          200,
          1
        ],
        [
          "shEvery",
          "上海间隔(ms)",
          100,
          3000,
          50
        ],
        [
          "shSpeed",
          "上海弹速",
          2,
          30,
          0.5
        ],
        [
          "shHoming",
          "上海追踪强度",
          0,
          0.5,
          0.005
        ],
        [
          "shR",
          "上海弹径",
          4,
          40,
          1
        ],
        [
          "hoDmg",
          "蓬莱伤害",
          0,
          200,
          1
        ],
        [
          "hoEvery",
          "蓬莱间隔(ms)",
          100,
          3000,
          50
        ],
        [
          "hoW",
          "蓬莱激光粗细",
          4,
          60,
          1
        ],
        [
          "dollImgH",
          "人偶立绘大小",
          0.8,
          5,
          0.1
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（人偶的伤害在下面各自的滑杆上）"
      }
    },
    "alice_goliath": {
      "name": "歌利亚人偶",
      "desc": "放出一具巨大的人偶朝对手走过去，贴身或被击破时爆炸",
      "passive": false,
      "defaults": {
        "cd": 11000,
        "cast": 500,
        "range": 1600,
        "dmg": 130,
        "hits": 1,
        "enabled": true,
        "color": "#ff5f8f",
        "walkSpeed": 70,
        "lifeMs": 5000,
        "goliathR": 90,
        "goliathHp": 240,
        "blastR": 300,
        "knock": 24,
        "halfOnDeath": true,
        "spawnGap": 60,
        "dollImg": "assets/chara/doll.png",
        "imgH": 2.4
      },
      "fields": [
        [
          "walkSpeed",
          "移动速度(px/秒)",
          10,
          260,
          5
        ],
        [
          "lifeMs",
          "走多久自爆(ms)",
          1000,
          12000,
          100
        ],
        [
          "goliathR",
          "体积半径",
          30,
          160,
          2
        ],
        [
          "goliathHp",
          "血量",
          20,
          800,
          10
        ],
        [
          "blastR",
          "爆炸半径",
          60,
          600,
          10
        ],
        [
          "knock",
          "冲击波击退",
          0,
          80,
          1
        ],
        [
          "spawnGap",
          "放出距离",
          0,
          400,
          10
        ],
        [
          "imgH",
          "立绘高度倍数",
          1,
          6,
          0.1
        ]
      ],
      "labels": {
        "dmg": "引爆伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（一次性爆炸）"
      }
    },
    "eirin_arrow": {
      "name": "弓与箭",
      "desc": "蓄力后朝对手射出三支高速散射箭，每支各结算一次伤害",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 500,
        "range": 900,
        "dmg": 80,
        "hits": 3,
        "spread": 30,
        "arrowSpeed": 26,
        "arrowR": 14,
        "knock": 6,
        "enabled": true,
        "color": "#dfe6ff"
      },
      "fields": [
        [
          "spread",
          "散射总张角(度)",
          0,
          120,
          1
        ],
        [
          "arrowSpeed",
          "箭速(px/帧)",
          4,
          60,
          0.5
        ],
        [
          "arrowR",
          "箭矢判定半径",
          4,
          40,
          1
        ],
        [
          "knock",
          "击退",
          0,
          40,
          1
        ]
      ],
      "labels": {
        "dmg": "每支伤害",
        "hits": "箭的数量",
        "hitsNote": "一次射几支（张角按总数均分）"
      }
    },
    "eirin_galaxy": {
      "name": "壶中银河",
      "desc": "在对手脚下展开椭圆银河，吸走敌方弹幕并每秒伤害圈内所有敌人",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 400,
        "range": 800,
        "dmg": 20,
        "hits": 1,
        "rx": 300,
        "ry": 190,
        "dur": 4000,
        "every": 1000,
        "pull": 2.4,
        "swirl": 1.1,
        "grav": 18,
        "leash": 130,
        "yankMs": 280,
        "enabled": true,
        "color": "#9b8cff",
        "color2": "#2a1b5e"
      },
      "fields": [
        [
          "rx",
          "椭圆横半轴",
          60,
          700,
          10
        ],
        [
          "ry",
          "椭圆竖半轴",
          40,
          700,
          10
        ],
        [
          "dur",
          "存活(ms)",
          500,
          12000,
          100
        ],
        [
          "every",
          "结算间隔(ms)",
          200,
          3000,
          50
        ],
        [
          "pull",
          "吸弹加速度",
          0,
          12,
          0.1
        ],
        [
          "swirl",
          "吸弹漩涡切向",
          0,
          8,
          0.1
        ],
        [
          "grav",
          "猛拽力度(px/帧)",
          0,
          40,
          0.5
        ],
        [
          "leash",
          "拽人触发距离",
          30,
          400,
          5
        ],
        [
          "yankMs",
          "一次拽多久(ms)",
          60,
          1200,
          20
        ]
      ],
      "labels": {
        "dmg": "每次结算伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（按「结算间隔」走）"
      }
    },
    "maple_fan": {
      "name": "红叶扇风",
      "desc": "甩出三道淡红色的弧形风波，一波比一波大、一波比一波重",
      "passive": false,
      "defaults": {
        "cd": 9000,
        "cast": 280,
        "range": 900,
        "dmg": 20,
        "dmg2": 40,
        "dmg3": 80,
        "r": 28,
        "r2": 40,
        "r3": 54,
        "speed": 11,
        "speed2": 12,
        "speed3": 13,
        "knock": 4,
        "knock2": 7,
        "knock3": 11,
        "gap": 450,
        "life": 1600,
        "hits": 3,
        "enabled": true,
        "color": "#ff9aa2"
      },
      "fields": [
        [
          "dmg2",
          "第二波伤害",
          0,
          400,
          1
        ],
        [
          "dmg3",
          "第三波伤害",
          0,
          400,
          1
        ],
        [
          "r",
          "第一波判定半径",
          8,
          120,
          2
        ],
        [
          "r2",
          "第二波判定半径",
          8,
          120,
          2
        ],
        [
          "r3",
          "第三波判定半径",
          8,
          160,
          2
        ],
        [
          "speed",
          "第一波波速",
          2,
          40,
          0.5
        ],
        [
          "speed2",
          "第二波波速",
          2,
          40,
          0.5
        ],
        [
          "speed3",
          "第三波波速",
          2,
          40,
          0.5
        ],
        [
          "knock",
          "第一波击退",
          0,
          40,
          1
        ],
        [
          "knock2",
          "第二波击退",
          0,
          40,
          1
        ],
        [
          "knock3",
          "第三波击退",
          0,
          60,
          1
        ],
        [
          "gap",
          "两波间隔(ms)",
          80,
          1500,
          10
        ],
        [
          "life",
          "出膛后存活(ms)",
          300,
          5000,
          50
        ]
      ],
      "labels": {
        "dmg": "第一波伤害",
        "hits": "波数",
        "hitsNote": "本技能不用（固定三波，伤害在下面三行）"
      }
    },
    "musou_fujin": {
      "name": "无双风神",
      "desc": "4 秒限时强化：移速翻倍、普攻间隔减半，期间留下残影",
      "passive": false,
      "defaults": {
        "cd": 9000,
        "cast": 200,
        "range": 1600,
        "dmg": 0,
        "dur": 4000,
        "spdMul": 2,
        "atkCdMul": 0.5,
        "ghostEvery": 40,
        "touchDmg": 10,
        "touchCd": 400,
        "hits": 1,
        "enabled": true,
        "color": "#8fd0ff"
      },
      "fields": [
        [
          "dur",
          "强化时长(ms)",
          500,
          12000,
          100
        ],
        [
          "spdMul",
          "移速倍率",
          1,
          4,
          0.05
        ],
        [
          "atkCdMul",
          "普攻间隔倍率",
          0.1,
          1.5,
          0.05
        ],
        [
          "ghostEvery",
          "残影间隔(ms)",
          10,
          200,
          5
        ],
        [
          "touchDmg",
          "撞人追加伤害(0=关)",
          0,
          100,
          1
        ],
        [
          "touchCd",
          "同一目标再撞间隔(ms)",
          50,
          3000,
          50
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（纯强化，不造成伤害）"
      }
    },
    "flower_field": {
      "name": "花鸟风月",
      "desc": "接下来 4 秒，幽香走过的轨迹上会长出向日葵；每朵最长 4 秒，幽香在花中回血、对手掉血并被减速；花可以被弹幕、近战和范围伤害打掉",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 400,
        "range": 1600,
        "dmg": 10,
        "hits": 1,
        "enabled": true,
        "color": "#ffd23e",
        "trailMs": 4000,
        "trailGap": 120,
        "trailMax": 14,
        "bloomMs": 500,
        "lifeMs": 4000,
        "fadeMs": 400,
        "flowerHp": 50,
        "flowerR": 34,
        "effectR": 60,
        "every": 1000,
        "heal": 10,
        "slowMul": 0.5,
        "slowMs": 160,
        "color2": "#ff8fb0"
      },
      "fields": [
        [
          "trailMs",
          "铺花时长(ms)",
          500,
          12000,
          100
        ],
        [
          "trailGap",
          "每走多远一朵",
          20,
          400,
          5
        ],
        [
          "trailMax",
          "场上上限(0=不限)",
          0,
          40,
          1
        ],
        [
          "bloomMs",
          "开花时间(ms)",
          0,
          2000,
          50
        ],
        [
          "lifeMs",
          "每朵寿命(ms)",
          500,
          12000,
          100
        ],
        [
          "fadeMs",
          "枯萎淡出(ms)",
          0,
          1500,
          20
        ],
        [
          "flowerHp",
          "每朵花血量",
          10,
          500,
          5
        ],
        [
          "flowerR",
          "花的大小",
          10,
          80,
          2
        ],
        [
          "effectR",
          "每朵生效半径",
          20,
          220,
          5
        ],
        [
          "every",
          "结算间隔(ms)",
          200,
          3000,
          50
        ],
        [
          "heal",
          "幽香每次回血",
          0,
          100,
          1
        ],
        [
          "slowMul",
          "对手移速倍率",
          0.1,
          1,
          0.05
        ]
      ],
      "labels": {
        "dmg": "对手每秒伤害",
        "hits": "段数",
        "hitsNote": "本技能不用（开花后每 1 秒结算一次）"
      }
    },
    "dual_spark": {
      "name": "双重魔炮",
      "desc": "召唤分身蓄力 1 秒，本体与分身同时朝对手位置交叉发射魔炮，每发 100 伤害 + 大击退",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 1000,
        "range": 1100,
        "dmg": 100,
        "hits": 2,
        "enabled": true,
        "color": "#ffe14a",
        "echoGap": 300,
        "echoAngle": 42,
        "echoMs": 520,
        "beamLen": 1300,
        "beamW": 130,
        "knock": 18,
        "knockMs": 480
      },
      "fields": [
        [
          "echoGap",
          "分身站位距离",
          80,
          700,
          10
        ],
        [
          "echoAngle",
          "分身偏离角度(度)",
          0,
          90,
          2
        ],
        [
          "echoMs",
          "开炮后分身残留(ms)",
          0,
          2000,
          20
        ],
        [
          "beamLen",
          "光束长度",
          400,
          2400,
          50
        ],
        [
          "beamW",
          "光束判定宽度",
          20,
          300,
          5
        ],
        [
          "knock",
          "每发击退",
          0,
          60,
          1
        ]
      ],
      "labels": {
        "dmg": "每发伤害",
        "hits": "魔炮数量",
        "hitsNote": "本技能不用（固定本体 + 分身两发）"
      }
    },
    "shiki_judgement": {
      "name": "十王审判",
      "desc": "开 4 秒审判期：期间受到的伤害全部记账，到期一次性返还给对手",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 200,
        "range": 1600,
        "dmg": 0,
        "dur": 4000,
        "cap": 0,
        "hits": 1,
        "enabled": true,
        "color": "#7f6bd8"
      },
      "fields": [
        [
          "dur",
          "记录时长(ms)",
          500,
          10000,
          100
        ],
        [
          "cap",
          "返还上限(0=不封顶)",
          0,
          1000,
          10
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（返还的是记录到的伤害）"
      }
    },
    "shiki_mirror": {
      "name": "净颇梨之镜",
      "desc": "复制一个对手的镜像（继承其血量与技能），立刻攻击对手，存在 3 秒",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 300,
        "range": 1600,
        "dmg": 0,
        "mirrorMs": 3000,
        "mirrorT": 200,
        "hits": 1,
        "enabled": true,
        "color": "#8f7bff"
      },
      "fields": [
        [
          "mirrorMs",
          "镜像存在(ms)",
          500,
          8000,
          100
        ],
        [
          "mirrorT",
          "出场后几毫秒出招",
          0,
          1500,
          20
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（镜像照搬对手的技能）"
      }
    },
    "kaguya_treasure": {
      "name": "神宝难题",
      "desc": "依血量与距离切换神宝：近战火蜥蜴盾 / 金刚石，远程龙玉 / 玉枝，残血固定追加生命泉",
      "passive": false,
      "defaults": {
        "cd": 8000,
        "cast": 300,
        "range": 1600,
        "dmg": 20,
        "enabled": true,
        "color": "#f08fc0",
        "nearDist": 380,
        "lowHp": 200,
        "midHp": 500,
        "diamondMs": 3000,
        "diamondGuard": 0.7,
        "shieldDmg": 80,
        "shieldR": 240,
        "shieldKnock": 30,
        "dragonDmg": 20,
        "dragonCount": 5,
        "dragonHoming": 0.09,
        "dragonSpeed": 9,
        "dragonLife": 3200,
        "dragonR": 30,
        "branchDmg": 50,
        "branchCount": 5,
        "branchLife": 4000,
        "branchSpeed": 8,
        "branchSlowTo": 1.2,
        "branchR": 38,
        "healAmt": 100
      },
      "fields": [
        [
          "nearDist",
          "远近分界(px)",
          100,
          800,
          10
        ],
        [
          "lowHp",
          "残血线(金刚石/回血)",
          0,
          1000,
          10
        ],
        [
          "midHp",
          "龙玉/玉枝分界",
          0,
          1000,
          10
        ],
        [
          "diamondMs",
          "金刚石时长(ms)",
          500,
          8000,
          100
        ],
        [
          "diamondGuard",
          "受伤倍率(0.7=减30%)",
          0.1,
          1,
          0.05
        ],
        [
          "shieldDmg",
          "火蜥蜴盾伤害",
          0,
          300,
          5
        ],
        [
          "shieldR",
          "火蜥蜴盾半径",
          60,
          500,
          10
        ],
        [
          "shieldKnock",
          "火蜥蜴盾击退",
          0,
          60,
          1
        ],
        [
          "dragonDmg",
          "龙玉每发伤害",
          0,
          200,
          5
        ],
        [
          "dragonCount",
          "龙玉数量",
          1,
          12,
          1
        ],
        [
          "dragonHoming",
          "龙玉追踪强度",
          0,
          0.4,
          0.01
        ],
        [
          "dragonSpeed",
          "龙玉速度",
          1,
          30,
          0.5
        ],
        [
          "dragonLife",
          "龙玉寿命(ms)",
          300,
          8000,
          100
        ],
        [
          "dragonR",
          "龙玉半径(判定)",
          8,
          80,
          1
        ],
        [
          "branchDmg",
          "玉枝每颗伤害",
          0,
          200,
          5
        ],
        [
          "branchCount",
          "玉枝数量",
          1,
          12,
          1
        ],
        [
          "branchLife",
          "玉枝寿命(ms)",
          500,
          8000,
          100
        ],
        [
          "branchSpeed",
          "玉枝初速",
          1,
          30,
          0.5
        ],
        [
          "branchSlowTo",
          "玉枝漂浮速度",
          0,
          10,
          0.1
        ],
        [
          "branchR",
          "玉枝半径(判定)",
          8,
          80,
          1
        ],
        [
          "healAmt",
          "生命泉回血",
          0,
          500,
          10
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（五支各有下面的滑杆）"
      }
    },
    "kaguya_return": {
      "name": "永夜归返",
      "desc": "血量回到 4 秒前，严格还原；血条上的淡白段标出会补到 / 掉到哪",
      "passive": false,
      "defaults": {
        "cd": 10000,
        "cast": 200,
        "range": 1600,
        "dmg": 0,
        "enabled": true,
        "color": "#eaf4ff",
        "rewindMs": 4000,
        "hpTrackMs": 100
      },
      "fields": [
        [
          "rewindMs",
          "回溯时长(ms)",
          500,
          8000,
          100
        ],
        [
          "hpTrackMs",
          "血量采样间隔(ms)",
          30,
          500,
          10
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（只回溯血量，不造成伤害）"
      }
    },
    "visionary_tuning": {
      "name": "狂视调律",
      "desc": "创造出一个分身：本体射追踪弹、分身射直线弹，各一对、同一条线上先后出膛，每颗 20 伤害",
      "passive": false,
      "defaults": {
        "cd": 6000,
        "cast": 320,
        "range": 900,
        "dmg": 20,
        "hits": 2,
        "enabled": true,
        "color": "#ff2e63",
        "speed": 13.5,
        "bulletR": 20,
        "burstMs": 130,
        "homing": 0.08,
        "echoGap": 210,
        "echoMs": 460,
        "life": 2600
      },
      "fields": [
        [
          "speed",
          "子弹速度",
          1,
          30,
          0.5
        ],
        [
          "bulletR",
          "子弹半径(判定)",
          6,
          60,
          1
        ],
        [
          "burstMs",
          "两发间隔(ms)",
          0,
          800,
          10
        ],
        [
          "homing",
          "本体追踪强度(0=直线)",
          0,
          0.4,
          0.01
        ],
        [
          "life",
          "子弹寿命(ms)",
          300,
          8000,
          100
        ],
        [
          "echoGap",
          "分身距离(px)",
          60,
          500,
          10
        ],
        [
          "echoMs",
          "开火后分身残留(ms)",
          0,
          2000,
          20
        ]
      ],
      "labels": {
        "dmg": "每颗伤害",
        "hits": "每个枪口几颗",
        "hitsNote": "本体 + 分身各射这么多"
      }
    },
    "lunatic_red_eyes": {
      "name": "幻胧月睨",
      "desc": "被动：对手每受到一次来自铃仙的伤害就叠一层疯狂。每层 +5% 伤害（加在对手身上），每 0.5 秒扣 5 血",
      "passive": true,
      "defaults": {
        "cd": 0,
        "cast": 0,
        "range": 0,
        "dmg": 0,
        "hits": 1,
        "enabled": true,
        "color": "#c2185b",
        "madMax": 10,
        "madDmgMul": 0.05,
        "madTickMs": 500,
        "madTickDmg": 5
      },
      "fields": [
        [
          "madMax",
          "疯狂层数上限",
          1,
          50,
          1
        ],
        [
          "madDmgMul",
          "每层伤害加成",
          0,
          0.5,
          0.01
        ],
        [
          "madTickMs",
          "掉血间隔(ms)",
          100,
          2000,
          50
        ],
        [
          "madTickDmg",
          "每层每次掉血",
          0,
          100,
          1
        ]
      ],
      "labels": {
        "dmg": "通用伤害(0=不用)",
        "hits": "段数",
        "hitsNote": "本技能不用（被动，数值看下面的滑杆）"
      }
    }
  };

  var ids = Object.keys(SKILLS);

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function has(id) { return Object.prototype.hasOwnProperty.call(SKILLS, id); }
  function get(id) { return has(id) ? SKILLS[id] : null; }
  function list() { return ids.slice(); }
  function count() { return ids.length; }

  /* 模板默认值的拷贝（不暴露内部对象，防被改写） */
  function defaults(id) {
    return has(id) ? clone(SKILLS[id].defaults) : null;
  }

  /* 专属字段定义 [key, label, min, max, step] */
  function fields(id) {
    return has(id) ? clone(SKILLS[id].fields || []) : [];
  }

  function labels(id) {
    return has(id) && SKILLS[id].labels ? clone(SKILLS[id].labels) : {};
  }

  /* 该技能允许出现在角色数据里的全部字段名（key -> true） */
  function allowedKeys(id) {
    var t = get(id);
    if (!t) return {};
    var out = { id: true };
    COMMON_FIELDS.forEach(function (f) { out[f.key] = true; });
    if (t.passive) out.passive = true;
    Object.keys(t.defaults).forEach(function (k) { out[k] = true; });
    (t.fields || []).forEach(function (f) { out[f[0]] = true; });
    (t.special || []).forEach(function (k) { out[k] = true; });
    return out;
  }

  /* 模板默认值 + 角色数据 → 一份完整的技能数据（不修改入参） */
  function build(id, data) {
    if (!has(id)) return null;
    var out = clone(SKILLS[id].defaults);
    if (data) {
      Object.keys(data).forEach(function (k) {
        if (k === 'id') return;
        out[k] = (data[k] && typeof data[k] === 'object') ? clone(data[k]) : data[k];
      });
    }
    out.id = id;
    return out;
  }

  /* 校验单条技能数据；prefix 用于拼出可定位的路径
     返回 [{ path, message }] */
  function validate(data, prefix) {
    var base = prefix || 'skill';
    var out = [];
    function bad(field, message) {
      out.push({ path: base + (field ? '.' + field : ''), message: message });
    }
    if (!isObj(data)) { bad('', '技能项必须是对象'); return out; }

    if (typeof data.id !== 'string' || !data.id) { bad('id', '缺少技能 id'); }
    else if (!has(data.id)) { bad('id', '未知技能 id: ' + data.id); }

    if (!isNum(data.cd) || data.cd < 0) bad('cd', 'cd 必须是非负数');
    if (!isNum(data.dmg) || data.dmg < 0) bad('dmg', 'dmg 必须是非负数');
    if (data.enabled !== undefined && typeof data.enabled !== 'boolean') bad('enabled', 'enabled 必须是布尔值');
    if (data.cast !== undefined && (!isNum(data.cast) || data.cast < 0)) bad('cast', 'cast 必须是非负数');
    if (data.range !== undefined && (!isNum(data.range) || data.range < 0)) bad('range', 'range 必须是非负数');
    if (data.hits !== undefined && (!isNum(data.hits) || data.hits < 1)) bad('hits', 'hits 必须是 ≥1 的数');
    if (data.passive !== undefined && typeof data.passive !== 'boolean') bad('passive', 'passive 必须是布尔值');

    /* 技能 id 未知时只做通用字段校验，不再按 schema 检查专属字段 */
    if (!has(data.id)) return out;
    var t = SKILLS[data.id];
    var allowed = allowedKeys(data.id);
    (t.fields || []).forEach(function (f) {
      if (data[f[0]] !== undefined && !isNum(data[f[0]])) {
        bad(f[0], f[0] + ' 必须是数字');
      }
    });

    Object.keys(data).forEach(function (k) {
      if (!allowed[k]) bad(k, '未知参数: ' + k);
    });

    return out;
  }

  return {
    COMMON_FIELDS: COMMON_FIELDS,
    has: has,
    get: get,
    ids: list,
    count: count,
    defaults: defaults,
    fields: fields,
    labels: labels,
    allowedKeys: allowedKeys,
    build: build,
    validate: validate
  };
});
