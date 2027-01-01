/* =========================================================
 * js/core/config.js — 全局配置（模块 core/config）
 * ---------------------------------------------------------
 * 只管「擂台规则 / 输出规格」这类常量；角色数值在 js/data/characters-data.js。
 * 导出对象深度冻结：对局中需要改规则时（异变等）由引擎复制一份覆盖，不改全局。
 * ========================================================= */
TBP.define('core/config', function () {
  'use strict';

  var config = {
    /* 引擎版本：进入录像 meta / 种子标签，规则或随机流含义变化时递增 */
    engineVersion: '2.0.0',

    /* 发布版本：页面展示用，与 CHANGELOG.md 最新版同步 */
    releaseVersion: '0.9.0',

    world: { width: 1080, height: 1440 },
    arena: { x: 80, y: 210, w: 920, h: 1060 },
    bg: '#3193da',

    /* 固定步进：逻辑与渲染都以它为准，不读系统时钟（视频导出的前提） */
    stepMs: 1000 / 60,

    /* 视频导出默认规格：1080×1440 竖屏 @60fps，画布后备尺寸固定为 width×height */
    video: { width: 1080, height: 1440, fps: 60, bitrateMbps: 12 },

    rules: {
      rangePad: 34,        /* 判定距离 = 双方半径之和 + rangePad */
      cooldown: 620,       /* 普攻间隔 ms */
      recover: 380,        /* 出手后收招硬直 ms */
      knockback: 8,        /* 击退强度 */
      critChance: 0,       /* 暴击概率（测试期关闭） */
      critMul: 1.7,        /* 暴击倍率 */
      dmgJitter: 0,        /* 伤害浮动（测试期关闭） */
      mergePopups: true,   /* 多段伤害合并成一个飘字 */
      frictionAir: 0.03,   /* 空气阻力 */
      restitution: 0.62,   /* 碰撞弹性 */
      maxSpeed: 16,        /* 速度上限兜底 */
      startDelay: 500,     /* 开场缓冲 ms */
      timeLimit: 120000,   /* 单局上限 ms，到点按剩余血量判胜；0 = 不限时 */
      engagePad: 85,       /* 边缘距离小于它 → 扑上去打 */
      disengagePad: 430    /* 拉开到这个距离 → 结束缠斗 */
    }
  };

  /* 深度冻结（未冻结的规则常量一旦被运行期改写，种子会悄悄失效） */
  (function deepFreeze(o) {
    Object.freeze(o);
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
    });
  })(config);

  return config;
});
