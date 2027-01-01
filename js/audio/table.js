/* =========================================================
 * js/audio/table.js — 音频静态表（模块 audio/table）
 * ---------------------------------------------------------
 * 素材表 / 截断时长 / 音量 / 阈值 / 哪些技能放 boom，全部集中在这里。
 * 口径以旧版 js/audio.js 为准：
 *   · FILES 对应 assets/audio/README.md 的 6 个文件（boom 与 ko 共用同一段）；
 *   · CLIP 截断（普攻间隔 620ms，punch 原长 1520ms）；
 *   · 雨爱阈值：血差 >= 150 或 最低队 < 500（按每队满血占比 ×1000 归一）。
 * 纯数据，不碰 DOM / Audio。
 * ========================================================= */
TBP.define('audio/table', function () {
  'use strict';

  var DIR = 'assets/audio/';

  /* 素材表：换音效只改这里（文件名与 assets/audio/README.md 对齐） */
  var FILES = {
    hit: 'universfield-punch-140236.mp3',                    /* 普攻 / 命中 */
    skill: 'universfield-bubble-pop-293342.mp3',             /* 施放技能 */
    boom: 'flutie8211-ray-gun-blast-2-573561.mp3',           /* 魔炮 / 大爆炸 */
    ko: 'flutie8211-ray-gun-blast-2-573561.mp3',             /* 收尾（原版暂用同一段） */
    bgm: 'idoberg-relaxing-guitar-loop-v8-252351.mp3',       /* 背景音乐，循环 */
    rain: '雨爱DJ - 知己不足-望山而行.mp3',                   /* 血量告急 / 血差触发曲 */
    win: '胜利.mp3'                                          /* 胜利曲，只播一遍 */
  };

  /* 截断时长 ms */
  var CLIP = { hit: 420, skill: 900, boom: 2200, ko: 2600 };

  /* 音量：punch 录得比较冲，压低一点 */
  var VOL = { hit: 0.45, skill: 0.55, boom: 0.62, ko: 0.70, bgm: 0.24, rain: 0.26, win: 0.45 };

  /* 音效 / BGM 通道名 */
  var SFX = ['hit', 'skill', 'boom', 'ko'];
  var TRACKS = ['bgm', 'rain', 'win'];

  /* 雨爱阈值（旧版口径：单人 1000 血标尺；v2 按每队满血占比 ×1000 归一） */
  var RAIN_ON = 150;         /* 最高队 - 最低队 >= 150（满血占比差 15%） */
  var RAIN_LOW_HP = 500;     /* 最低队 < 500（满血占比 < 50%） */
  var HP_SCALE = 1000;       /* 归一化标尺：满血 = 1000 */
  var XFADE = 0.6;           /* 换曲 / 结算交叉淡变秒数 */
  var BGM_FADE_IN = 1.2;     /* 常规曲 buffer 淡入秒数 */
  var ELEMENT_FADE_IN = 0.7; /* 元素通道淡入秒数 */

  /* 原版在技能实现里手动调 Sfx.boom 的技能（v2 在 skillFire 时触发 boom）。
     凯风快晴不在此表：原版的 boom 在落地 / 火柱两个时刻，v2 分别由 slam / erupt 事件触发。 */
  var BOOM_SKILLS = {
    master_spark: true,
    death_shot: true,
    wushouguo: true,
    laevatein: true,
    eirin_arrow: true,
    eirin_galaxy: true,
    dual_spark: true
  };

  function copy(o) {
    var out = {};
    Object.keys(o).forEach(function (k) { out[k] = o[k]; });
    return out;
  }

  return {
    DIR: DIR,
    FILES: Object.freeze(copy(FILES)),
    CLIP: Object.freeze(copy(CLIP)),
    VOL: Object.freeze(copy(VOL)),
    SFX: SFX.slice(),
    TRACKS: TRACKS.slice(),
    RAIN_ON: RAIN_ON,
    RAIN_LOW_HP: RAIN_LOW_HP,
    HP_SCALE: HP_SCALE,
    XFADE: XFADE,
    BGM_FADE_IN: BGM_FADE_IN,
    ELEMENT_FADE_IN: ELEMENT_FADE_IN,
    BOOM_SKILLS: Object.freeze(copy(BOOM_SKILLS))
  };
});
