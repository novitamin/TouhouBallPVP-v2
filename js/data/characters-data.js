/* =========================================================
 * characters-data.js — 角色数据总表（唯一数据源）
 * ---------------------------------------------------------
 * 本文件由 editor.html 自动维护，也可以手动编辑后刷新生效。
 * 每个角色包含：
 *   name / color / radius / hp / atk / basic（普攻开关）/ speed / turn
 *   img 立绘路径 / imgScale / imgFacing / dmgColor 伤害飘字配色
 *   ai 性格（style aggression caution chaos bounceBias bounceJitter keepAway）
 *   skills 技能数组，每项：
 *     id 技能id（对应 js/skills.js 注册表）
 *     cd 冷却ms / dmg 单次伤害 / enabled 开关
 *     cast 前摇ms / range 射程 / hits 段数 / color 主题色
 *     dmgColor 伤害飘字色（可选，配了就优先于角色的 dmgColor.skill）
 * 角色级 dmgColor：hit 普攻飘字色 / skill 技能飘字全局覆盖
 * 优先级：技能 dmgColor > 角色 dmgColor.skill > 技能主题色
 * 技能的逻辑（want/tick/start）在 js/skills.js，本文件只管数据。
 * ========================================================= */
window.CHARACTERS = {
  "reimu": {
    "name": "博丽灵梦",
    "color": "#e4484b",
    "radius": 78,
    "hp": 1000,
    "atk": 20,
    "basic": true,
    "speed": 9,
    "turn": 0.5,
    "img": "assets/chara/reimu.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#ffd6d6",
      "skill": "#ff5f63"
    },
    "ai": {
      "style": "melee",
      "aggression": 0.88,
      "caution": 0.3,
      "chaos": 0.22,
      "bounceBias": 0.46,
      "bounceJitter": 0.16
    },
    "skills": [
      {
        "id": "yin_yang",
        "cd": 4000,
        "dmg": 40,
        "enabled": true,
        "cast": 300,
        "range": 620,
        "hits": 1,
        "color": "#ff5f63"
      },
      {
        "id": "dream_seal",
        "cd": 5000,
        "dmg": 80,
        "enabled": true,
        "cast": 220,
        "range": 560,
        "hits": 1,
        "color": "#ffd166"
      }
    ]
  },
  "marisa": {
    "name": "雾雨魔理沙",
    "color": "#f0b429",
    "radius": 76,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9.4,
    "turn": 0.55,
    "img": "assets/chara/marisa.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#feeecd",
      "skill": "#ffcc2e"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.2,
      "caution": 0.75,
      "chaos": 0.4,
      "bounceBias": 0.36,
      "bounceJitter": 0.22,
      "keepAway": 430
    },
    "skills": [
      {
        "id": "master_spark",
        "cd": 8000,
        "dmg": 120,
        "enabled": true,
        "cast": 820,
        "range": 1100,
        "hits": 1,
        "color": "#ffe14a"
      },
      {
        "id": "meteor",
        "cd": 6500,
        "dmg": 40,
        "enabled": true,
        "cast": 420,
        "range": 780,
        "hits": 5,
        "color": "#ff9b3d"
      }
    ]
  },
  "sakuya": {
    "name": "十六夜咲夜",
    "color": "#aeb8c9",
    "radius": 74,
    "hp": 1000,
    "atk": 10,
    "basic": true,
    "speed": 9.2,
    "turn": 0.58,
    "img": "assets/chara/sakuya.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#c3ecfe",
      "skill": "#668cff"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.22,
      "caution": 0.82,
      "chaos": 0.32,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 400
    },
    "skills": [
      {
        "id": "time_stop",
        "cd": 9500,
        "dmg": 10,
        "enabled": true,
        "cast": 500,
        "range": 1000,
        "hits": 12,
        "color": "#9ebeff"
      },
      {
        "id": "knife",
        "cd": 400,
        "dmg": 10,
        "enabled": true,
        "cast": 0,
        "range": 950,
        "hits": 1,
        "color": "#4a8bfc"
      }
    ]
  },
  "remilia": {
    "name": "蕾米莉亚",
    "color": "#c2344a",
    "radius": 76,
    "hp": 1000,
    "atk": 10,
    "basic": true,
    "speed": 9.2,
    "turn": 0.55,
    "img": "assets/chara/remilia.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#ffd6d6",
      "skill": "#ff6b7d"
    },
    "ai": {
      "style": "melee",
      "aggression": 0.5,
      "caution": 0.6,
      "chaos": 0.3,
      "bounceBias": 0.4,
      "bounceJitter": 0.2,
      "keepAway": 420
    },
    "skills": [
      {
        "id": "spear",
        "cd": 4000,
        "dmg": 60,
        "enabled": true,
        "cast": 450,
        "range": 900,
        "hits": 1,
        "color": "#e24a5a"
      },
      {
        "id": "red_mist",
        "cd": 10000,
        "dmg": 10,
        "enabled": true,
        "cast": 500,
        "range": 1300,
        "hits": 4,
        "color": "#c9364a"
      }
    ]
  },
  "youmu": {
    "name": "魂魄妖梦",
    "color": "#59c98f",
    "radius": 74,
    "hp": 1000,
    "atk": 15,
    "basic": true,
    "speed": 10,
    "turn": 0.5,
    "img": "assets/chara/youmu.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#d9fbe8",
      "skill": "#bff0cf"
    },
    "ai": {
      "style": "melee",
      "aggression": 0.78,
      "caution": 0.42,
      "chaos": 0.35,
      "bounceBias": 0.4,
      "bounceJitter": 0.2
    },
    "skills": [
      {
        "id": "youmu_rush",
        "cd": 4500,
        "dmg": 50,
        "enabled": true,
        "cast": 0,
        "range": 520,
        "hits": 1,
        "color": "#8ef0b6",
        "power": 30,
        "dur": 350,
        "ghost": true,
        "ghostEvery": 26
      },
      {
        "id": "cross_slash",
        "cd": 10000,
        "dmg": 45,
        "enabled": true,
        "cast": 300,
        "range": 700,
        "hits": 2,
        "color": "#ff4d5e",
        "armLen": 320,
        "slashWidth": 96,
        "slashGap": 170,
        "slashLife": 340
      }
    ]
  },
  "flandre": {
    "name": "芙兰朵露",
    "color": "#f2a13c",
    "radius": 72,
    "hp": 1000,
    "atk": 10,
    "basic": true,
    "speed": 9.2,
    "turn": 0.55,
    "img": "assets/chara/flandre.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#ffe3c0",
      "skill": "#ff5a2e"
    },
    "ai": {
      "style": "melee",
      "aggression": 0.85,
      "caution": 0.3,
      "chaos": 0.35,
      "bounceBias": 0.4,
      "bounceJitter": 0.2
    },
    "skills": [
      {
        "id": "laevatein",
        "cd": 6000,
        "dmg": 80,
        "enabled": true,
        "cast": 520,
        "range": 920,
        "hits": 1,
        "color": "#e83820",
        "arc": 1.5707963267948966,
        "sweepMs": 300,
        "knock": 14
      },
      {
        "id": "four_of_a_kind",
        "cd": 12000,
        "dmg": 0,
        "enabled": true,
        "cast": 500,
        "range": 1600,
        "hits": 3,
        "color": "#ffd23e",
        "dur": 4000,
        "hp": 100,
        "atk": 10
      }
    ]
  },
  "yuyuko": {
    "name": "西行寺幽幽子",
    "color": "#e7a4f4",
    "radius": 76,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9.1,
    "turn": 0.55,
    "img": "assets/chara/yuyuko.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#f6e5ff",
      "skill": "#9569e8"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.24,
      "caution": 0.8,
      "chaos": 0.42,
      "bounceBias": 0.38,
      "bounceJitter": 0.22,
      "keepAway": 430
    },
    "skills": [
      {
        "id": "death_shot",
        "cd": 9000,
        "dmg": 20,
        "enabled": true,
        "cast": 520,
        "range": 1100,
        "hits": 5,
        "color": "#d9b8ff",
        "dmg2": 15,
        "hits2": 3,
        "spread": 30,
        "spread2": 30,
        "arc2": 76,
        "color2": "#fe71c6"
      },
      {
        "id": "wushouguo",
        "cd": 6000,
        "dmg": 15,
        "enabled": true,
        "cast": 300,
        "range": 1200,
        "hits": 5,
        "color": "#d9f2ff",
        "dur": 6000,
        "hitMax": 3,
        "rearmMs": 420,
        "speed": 9,
        "turnEvery": 720
      }
    ]
  },
  "yukari": {
    "name": "八云紫",
    "color": "#b18cf0",
    "radius": 74,
    "hp": 1000,
    "atk": 5,
    "basic": false,
    "speed": 8.8,
    "turn": 0.52,
    "img": "assets/chara/yukari.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#efe2ff",
      "skill": "#b18cf0"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.18,
      "caution": 0.78,
      "chaos": 0.3,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 440
    },
    "skills": [
      {
        "id": "boundary_wave",
        "cd": 6500,
        "dmg": 20,
        "enabled": true,
        "cast": 500,
        "range": 1600,
        "color": "#b18cf0",
        "hopMin": 0,
        "hopPad": 26,
        "waveSpeed": 1.5,
        "waveCount": 1,
        "waveGap": 130,
        "waveWidth": 22,
        "waveTail": 250,
        "bounce": 1,
        "hitMax": 6,
        "gapLinger": 800,
        "gapHw": 40
      },
      {
        "id": "ghost_train",
        "cd": 8000,
        "dmg": 120,
        "enabled": true,
        "cast": 520,
        "range": 1600,
        "color": "#b18cf0",
        "gapOffset": 90,
        "trainSpeed": 1.6,
        "trainLen": 716,
        "trainHalfW": 38,
        "gapMs": 1200
      }
    ]
  },
  "mokou": {
    "name": "藤原妹红",
    "color": "#e8503a",
    "radius": 74,
    "hp": 1000,
    "atk": 15,
    "basic": true,
    "speed": 9.6,
    "turn": 0.52,
    "img": "assets/chara/mokou.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#b81200",
      "skill": "#ff6a12"
    },
    "ai": {
      "style": "melee",
      "aggression": 0.95,
      "caution": 0.22,
      "chaos": 0.38,
      "bounceBias": 0.45,
      "bounceJitter": 0.18
    },
    "skills": [
      {
        "id": "mokou_kaifu",
        "cd": 7000,
        "dmg": 50,
        "dmgFire": 50,
        "enabled": true,
        "cast": 200,
        "range": 780,
        "hits": 1,
        "color": "#ff6a12",
        "knock": 16,
        "airMs": 300,
        "blastR": 150,
        "fireDelay": 100,
        "fireHalfW": 200,
        "fireHalfH": 150,
        "fireLife": 1500
      },
      {
        "id": "phoenix",
        "cd": 0,
        "dmg": 0,
        "enabled": true,
        "cast": 0,
        "range": 0,
        "color": "#e00000",
        "blastR": 260,
        "knock": 16,
        "reviveMs": 2000,
        "reviveHp": 450,
        "spdMul": 2,
        "atkAfter": 20,
        "drain": 20,
        "drainEvery": 500,
        "auraDmg": 15,
        "auraEvery": 500,
        "auraR": 40,
        "enrage": true,
        "ragePad": 620,
        "dmgColor": "#d60a0a"
      }
    ]
  },
  "koishi": {
    "name": "古明地恋",
    "color": "#b8d94a",
    "radius": 70,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9.3,
    "turn": 0.58,
    "img": "assets/chara/koishi.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#f0f7d8",
      "skill": "#15bc31"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.28,
      "caution": 0.45,
      "chaos": 0.62,
      "bounceBias": 0.34,
      "bounceJitter": 0.24,
      "keepAway": 360
    },
    "skills": [
      {
        "id": "self_release",
        "cd": 6000,
        "dmg": 15,
        "enabled": true,
        "cast": 300,
        "range": 1400,
        "hits": 12,
        "color": "#7bf05f",
        "heartSpeed": 11,
        "heartSlowAt": 260,
        "heartSlowMs": 420,
        "heartDrift": 3.2,
        "heartBias": 0.7,
        "heartArc": 90,
        "driftPull": 0.3,
        "heartTurnEvery": 500,
        "heartR": 30,
        "heartLife": 9000,
        "heartKnock": 4,
        "recallSpeed": 28,
        "recallLife": 2600,
        "recallDelay": 0,
        "veilMs": 2000
      },
      {
        "id": "subterranean_rose",
        "cd": 9000,
        "dmg": 20,
        "enabled": true,
        "cast": 480,
        "range": 1500,
        "color": "#3f8dff",
        "color2": "#0b1e55",
        "mul": 2,
        "mulCenter": 1,
        "minR": 90,
        "life": 4000,
        "fade": 420,
        "grow": 380,
        "every": 600,
        "knock": 0,
        "shake": 7,
        "hitstop": 46
      }
    ]
  },
  "satori": {
    "name": "古明地觉",
    "color": "#b07be0",
    "radius": 74,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9,
    "turn": 0.55,
    "img": "assets/chara/satori.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#efe2ff",
      "skill": "#e743ea"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.24,
      "caution": 0.78,
      "chaos": 0.3,
      "bounceBias": 0.38,
      "bounceJitter": 0.2,
      "keepAway": 420
    },
    "skills": [
      {
        "id": "satori_hypno",
        "cd": 9000,
        "dmg": 0,
        "enabled": true,
        "cast": 320,
        "range": 900,
        "hits": 1,
        "color": "#8f4fcf",
        "hypoMs": 3000,
        "hypoSpd": 0.5,
        "hypoDmgMul": 0.8,
        "dot": 40,
        "dotEvery": 1000
      },
      {
        "id": "satori_recall",
        "cd": 8000,
        "dmg": 0,
        "enabled": true,
        "cast": 300,
        "range": 1600,
        "hits": 1,
        "color": "#e17fd4",
        "copyPool": [
          "yin_yang",
          "dream_seal",
          "master_spark",
          "meteor",
          "knife",
          "spear",
          "death_shot",
          "wushouguo",
          "youmu_rush",
          "cross_slash",
          "laevatein",
          "four_of_a_kind",
          "boundary_wave",
          "ghost_train",
          "mokou_kaifu",
          "self_release",
          "subterranean_rose",
          "satori_hypno",
          "satori_recall",
          "moses_split",
          "sanae_omikuji",
          "alice_dolls",
          "eirin_arrow",
          "eirin_galaxy",
          "maple_fan",
          "musou_fujin",
          "flower_field",
          "dual_spark",
          "shiki_judgement",
          "kaguya_treasure",
          "kaguya_return",
          "visionary_tuning"
        ]
      }
    ]
  },
  "sanae": {
    "name": "东风谷早苗",
    "color": "#6cc48c",
    "radius": 74,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9.1,
    "turn": 0.55,
    "img": "assets/chara/sanae.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#d9ffe9",
      "skill": "#66ffcc"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.3,
      "caution": 0.72,
      "chaos": 0.38,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 420
    },
    "skills": [
      {
        "id": "moses_split",
        "cd": 7500,
        "dmg": 70,
        "enabled": true,
        "cast": 450,
        "range": 900,
        "hits": 1,
        "color": "#7fe0ff",
        "pillarW": 46,
        "pillarMs": 600,
        "surgeW": 60,
        "surgeSpeed": 0.62,
        "knock": 40,
        "wavePad": 90,
        "waveHold": 320
      },
      {
        "id": "sanae_omikuji",
        "cd": 7000,
        "dmg": 0,
        "enabled": true,
        "cast": 700,
        "range": 900,
        "hits": 3,
        "color": "#ffd75e",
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
        "tripleHeal": 100,
        "slip": [
          {
            "name": "大吉",
            "color": "#ff8a1e",
            "p": 10,
            "dmg": 100,
            "self": 0,
            "heal": 30,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "吉",
            "color": "#ffd23c",
            "p": 25,
            "dmg": 60,
            "self": 0,
            "heal": 0,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "中吉",
            "color": "#ffffff",
            "p": 35,
            "dmg": 30,
            "self": 0,
            "heal": 0,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "凶",
            "color": "#e63b2e",
            "p": 20,
            "dmg": 20,
            "self": 20,
            "heal": 0,
            "vuln": 1,
            "slow": 1
          },
          {
            "name": "大凶",
            "color": "#a01319",
            "p": 10,
            "dmg": 0,
            "self": 50,
            "heal": 0,
            "vuln": 1,
            "slow": 0.5
          }
        ]
      }
    ]
  },
  "alice": {
    "name": "爱丽丝",
    "color": "#6f8fd8",
    "radius": 74,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9,
    "turn": 0.55,
    "img": "assets/chara/alice.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#fff58a"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.26,
      "caution": 0.72,
      "chaos": 0.3,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 460
    },
    "skills": [
      {
        "id": "alice_dolls",
        "cd": 6000,
        "dmg": 0,
        "enabled": true,
        "cast": 400,
        "range": 900,
        "hits": 1,
        "color": "#fff942",
        "dollHp": 80,
        "dollR": 26,
        "dollLife": 8000,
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
      {
        "id": "alice_goliath",
        "cd": 10000,
        "dmg": 100,
        "enabled": true,
        "cast": 500,
        "range": 1600,
        "hits": 1,
        "color": "#15e0be",
        "walkSpeed": 100,
        "lifeMs": 5000,
        "goliathR": 90,
        "goliathHp": 240,
        "blastR": 300,
        "knock": 24,
        "halfOnDeath": true,
        "spawnGap": 60,
        "imgH": 2.4
      }
    ]
  },
  "eirin": {
    "name": "八意永琳",
    "color": "#a99bf0",
    "radius": 74,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9.1,
    "turn": 0.55,
    "img": "assets/chara/eirin.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#e8e0ff",
      "skill": "#b39bff"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.26,
      "caution": 0.74,
      "chaos": 0.34,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 430
    },
    "skills": [
      {
        "id": "eirin_arrow",
        "cd": 7500,
        "dmg": 70,
        "enabled": true,
        "cast": 500,
        "range": 900,
        "hits": 3,
        "color": "#dfe6ff",
        "spread": 40,
        "arrowSpeed": 40,
        "arrowR": 14,
        "knock": 6
      },
      {
        "id": "eirin_galaxy",
        "cd": 6500,
        "dmg": 25,
        "enabled": true,
        "cast": 400,
        "range": 800,
        "hits": 1,
        "color": "#9b8cff",
        "color2": "#2a1b5e",
        "rx": 300,
        "ry": 190,
        "dur": 4000,
        "every": 1000,
        "pull": 2.4,
        "swirl": 1.1,
        "grav": 18,
        "leash": 130,
        "yankMs": 280
      }
    ]
  },
  "aya": {
    "name": "射命丸文",
    "color": "#46607f",
    "radius": 66,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 12,
    "turn": 0.6,
    "img": "assets/chara/aya.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#e8f2ff",
      "skill": "#8fd0ff"
    },
    "ai": {
      "style": "melee",
      "aggression": 0.85,
      "caution": 0.32,
      "chaos": 0.42,
      "bounceBias": 0.5,
      "bounceJitter": 0.2
    },
    "skills": [
      {
        "id": "maple_fan",
        "cd": 6000,
        "dmg": 20,
        "enabled": true,
        "cast": 280,
        "range": 900,
        "hits": 3,
        "color": "#ff9aa2",
        "dmgColor": "#ffb0b8",
        "dmg2": 30,
        "dmg3": 40,
        "r": 28,
        "r2": 40,
        "r3": 54,
        "speed": 35,
        "speed2": 35,
        "speed3": 35,
        "knock": 10,
        "knock2": 15,
        "knock3": 20,
        "gap": 450,
        "life": 1600
      },
      {
        "id": "musou_fujin",
        "cd": 8000,
        "dmg": 0,
        "enabled": true,
        "cast": 200,
        "range": 1600,
        "hits": 1,
        "color": "#8fd0ff",
        "dur": 4000,
        "spdMul": 4,
        "atkCdMul": 1,
        "ghostEvery": 40,
        "touchDmg": 20,
        "touchCd": 300
      }
    ]
  },
  "eiki": {
    "name": "四季映姬",
    "color": "#7f6bd8",
    "radius": 74,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 9,
    "turn": 0.55,
    "img": "assets/chara/eiki.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#e6dcff",
      "skill": "#9f8bff"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.24,
      "caution": 0.78,
      "chaos": 0.34,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 430
    },
    "skills": [
      {
        "id": "shiki_judgement",
        "cd": 8000,
        "dmg": 0,
        "enabled": true,
        "cast": 200,
        "range": 1600,
        "hits": 1,
        "dur": 4000,
        "cap": 0,
        "color": "#7f6bd8"
      },
      {
        "id": "shiki_mirror",
        "cd": 10000,
        "dmg": 0,
        "enabled": true,
        "cast": 300,
        "range": 1600,
        "hits": 1,
        "mirrorMs": 3000,
        "mirrorT": 200,
        "color": "#8f7bff"
      }
    ]
  },
  "yuka": {
    "name": "风见幽香",
    "color": "#e8b93a",
    "radius": 76,
    "hp": 1000,
    "atk": 10,
    "basic": true,
    "speed": 8.6,
    "turn": 0.52,
    "img": "assets/chara/yuka.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#62e01f",
      "skill": "#ffcf3a"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.3,
      "caution": 0.62,
      "chaos": 0.34,
      "bounceBias": 0.36,
      "bounceJitter": 0.2,
      "keepAway": 380
    },
    "skills": [
      {
        "id": "flower_field",
        "cd": 7500,
        "dmg": 15,
        "enabled": true,
        "cast": 200,
        "range": 1600,
        "hits": 1,
        "color": "#ffd23e",
        "flowerHp": 40,
        "every": 500,
        "heal": 10,
        "trailMs": 5500
      },
      {
        "id": "dual_spark",
        "cd": 11000,
        "dmg": 80,
        "enabled": true,
        "cast": 1000,
        "range": 1100,
        "hits": 2,
        "echoGap": 400,
        "echoMs": 520,
        "beamLen": 1300,
        "beamW": 250,
        "knock": 20,
        "color": "#fcff4d"
      }
    ]
  },
  "kaguya": {
    "name": "蓬莱山辉夜",
    "color": "#e88fc0",
    "radius": 78,
    "hp": 1000,
    "atk": 10,
    "basic": false,
    "speed": 8.8,
    "turn": 0.5,
    "img": "assets/chara/kaguya.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#ffe3f1",
      "skill": "#ff8fc8"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.28,
      "caution": 0.66,
      "chaos": 0.3,
      "bounceBias": 0.34,
      "bounceJitter": 0.18,
      "keepAway": 380
    },
    "skills": [
      {
        "id": "kaguya_treasure",
        "cd": 5000,
        "dmg": 20,
        "enabled": true,
        "cast": 300,
        "range": 1600,
        "hits": 5,
        "color": "#ec90fe",
        "nearDist": 300,
        "lowHp": 200,
        "midHp": 500,
        "diamondMs": 3000,
        "diamondGuard": 0.7,
        "shieldDmg": 100,
        "shieldR": 240,
        "shieldKnock": 30,
        "dragonDmg": 20,
        "dragonCount": 5,
        "dragonHoming": 0.09,
        "dragonSpeed": 9,
        "dragonLife": 6000,
        "dragonR": 30,
        "branchDmg": 50,
        "branchCount": 5,
        "branchLife": 4000,
        "branchSpeed": 8,
        "branchSlowTo": 1.2,
        "branchR": 38,
        "healAmt": 100
      },
      {
        "id": "kaguya_return",
        "cd": 10000,
        "dmg": 0,
        "enabled": true,
        "cast": 200,
        "range": 1600,
        "color": "#eaf4ff",
        "rewindMs": 3000,
        "hpTrackMs": 100
      }
    ]
  },
  "reisen": {
    "name": "铃仙",
    "color": "#e0517f",
    "radius": 76,
    "hp": 1000,
    "atk": 5,
    "basic": false,
    "speed": 9.2,
    "turn": 0.52,
    "img": "assets/chara/reisen.png",
    "imgScale": 2.5,
    "imgFacing": "left",
    "dmgColor": {
      "hit": "#ffd6e6",
      "skill": "#ff4d8d"
    },
    "ai": {
      "style": "ranged",
      "aggression": 0.55,
      "caution": 0.62,
      "chaos": 0.26,
      "bounceBias": 0.5,
      "bounceJitter": 0.16,
      "keepAway": 620
    },
    "skills": [
      {
        "id": "visionary_tuning",
        "cd": 6000,
        "dmg": 10,
        "enabled": true,
        "cast": 320,
        "range": 900,
        "hits": 2,
        "color": "#ff2e63",
        "speed": 20,
        "bulletR": 20,
        "burstMs": 130,
        "homing": 0.08,
        "echoGap": 210,
        "echoMs": 460,
        "life": 2600
      },
      {
        "id": "lunatic_red_eyes",
        "cd": 0,
        "dmg": 0,
        "enabled": true,
        "cast": 0,
        "range": 1600,
        "hits": 1,
        "color": "#c2185b",
        "passive": true,
        "madMax": 20,
        "madDmgMul": 0.05,
        "madTickMs": 1000,
        "madTickDmg": 5
      }
    ]
  }
};
