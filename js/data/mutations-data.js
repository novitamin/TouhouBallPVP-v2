/* =========================================================
 * mutations-data.js — 异变（随机大乱斗）数据表
 * ---------------------------------------------------------
 * 数据源给 setup.html（v2 阵容设置页）读；引擎经 core/mutations 消费。
 * 抽出来的异变会以 ?mut=id1,id2 写进启动链接。
 *
 * 字段说明
 *   id        唯一标识，写进 URL 的就是它（只用小写明驼峰 / 下划线）
 *   name      展示名
 *   layer     'A' 装配期（改 def 数值 / 阵容）
 *             'B' 对局中（全局倍率，如伤害、吸血、时间流速）
 *             'C' 场上事件（需要每帧 ticker 的东西）
 *   group     同组互斥 —— 一次抽多张时，同组只会出现一张
 *             （血翻倍 / 血减半 是同一组，不会同时抽到）
 *   excludes  跨组死牌：抽到列表里的任意一个，这一张就不成立
 *             （禁普攻 × 普攻狂潮 = 后者完全无效）
 *   available false = 尚未实装：抽取页不显示、随机池不抽；
 *             链接里手写这个 id 时引擎记「尚未实装」提示并忽略。
 *             内核实装后删掉这个标记即可上池（25 条设计全保留，
 *             note 是后续实装的口径备忘）。
 *   tag       卡片上那行小标签
 *   desc      一句话效果（观众能看懂的口径）
 *   note      实现提示 / 副作用，给接内核的人看
 *
 * 加异变 = 往下面数组里 push 一条，页面会自动多一张卡。
 * ========================================================= */
window.MUTATIONS = [

  /* ---------- A · 数值 ---------- */
  {
    id: 'cd_half',
    name: '冷却减半',
    layer: 'A',
    group: 'cd',
    tag: '数值',
    desc: '全员技能冷却 ×0.5',
    note: '改 unit 技能实例的 cd0 与 def.cd 即可；技能密度翻倍，一局可能从 40 秒压到 20 秒'
  },
  {
    id: 'cd_double',
    name: '慢速咏唱',
    layer: 'A',
    group: 'cd',
    available: false,
    tag: '数值',
    desc: '全员技能冷却 ×2',
    note: '反过来打，靠普攻的角色会突然变强；注意别和「禁普攻」一起抽'
  },
  {
    id: 'hp_double',
    name: '血厚如山',
    layer: 'A',
    group: 'hp',
    available: false,
    tag: '数值',
    desc: '全员血量 ×2',
    note: '要同步把雨爱阈值（500 / 血差 150）改成 hpMax 占比，否则 BGM 切得异常晚'
  },
  {
    id: 'hp_half',
    name: '玻璃大炮',
    layer: 'A',
    group: 'hp',
    available: false,
    tag: '数值',
    desc: '全员血量 ×0.5',
    note: '快局制造机；和「伤害狂暴」同抽会变成 8 秒秒杀局'
  },
  {
    id: 'speed_up',
    name: '疾风',
    layer: 'A',
    group: 'speed',
    available: false,
    tag: '数值',
    desc: '全员移速 ×1.35',
    note: '读取点在 speedOf，末尾乘一个倍率就行'
  },
  {
    id: 'speed_down',
    name: '泥沼',
    layer: 'A',
    group: 'speed',
    available: false,
    tag: '数值',
    desc: '全员移速 ×0.7',
    note: '命中率暴涨，弹幕类角色（咲夜 / 魔理沙）明显变强'
  },
  {
    id: 'giant',
    name: '巨人化',
    layer: 'A',
    group: 'size',
    available: false,
    tag: '数值',
    desc: '体径 ×1.4、血量 ×1.3、移速 ×0.9',
    note: '半径同时影响物理体和判定距离（rangePad），观感很强'
  },
  {
    id: 'basic_rush',
    name: '普攻狂潮',
    layer: 'A',
    group: 'atk',
    available: false,
    excludes: ['no_basic', 'cd_double'],
    tag: '数值',
    desc: '全员普攻间隔 ×0.5',
    note: '改普攻间隔一处即可；只有 basic=true 的角色真正受益'
  },
  {
    id: 'no_basic',
    name: '禁普攻',
    layer: 'A',
    group: 'atk',
    available: false,
    excludes: ['basic_rush', 'all_basic'],
    tag: '数值',
    desc: '全员只能放技能',
    note: '贴脸磨血的角色（灵梦 / 妖梦）会明显变弱，属于结构性强异变'
  },
  {
    id: 'all_basic',
    name: '全员可普攻',
    layer: 'A',
    group: 'atk',
    available: false,
    excludes: ['no_basic'],
    tag: '数值',
    desc: '原本没有普攻的角色也能贴脸打',
    note: '把 def.basic 全置 true，魔理沙 / 蕾米莉亚的定位会被改写'
  },
  {
    id: 'cd_free_start',
    name: '开场即燃',
    layer: 'A',
    group: 'cdstart',
    available: false,
    tag: '数值',
    desc: '技能开局无冷却，落地就能放',
    note: 'skills.attach 里初始 cd 是 rng.range(800,2200)，改成 0 即可'
  },
  {
    id: 'twin_ally',
    name: '分身助战',
    layer: 'A',
    group: 'roster',
    available: false,
    tag: '阵容',
    desc: '每人一个 500 血、只会普攻的分身队友',
    note: '复用 spawnSummon（芙兰「四重存在」）的结构，去掉存续时限；胜负仍只看本体'
  },

  /* ---------- B · 全局倍率 ---------- */
  {
    id: 'dmg_up',
    name: '伤害狂暴',
    layer: 'B',
    group: 'dmg',
    available: false,
    tag: '倍率',
    desc: '全局伤害 ×1.5',
    note: 'applyDamage 是全项目唯一伤害入口，一个倍数就够，DoT 记得一起算'
  },
  {
    id: 'dmg_down',
    name: '伤害削弱',
    layer: 'B',
    group: 'dmg',
    available: false,
    tag: '倍率',
    desc: '全局伤害 ×0.6',
    note: '和「血厚如山」同抽会把一局拖到时长上限，要靠时长预算拦住'
  },
  {
    id: 'lifesteal',
    name: '全员吸血',
    layer: 'B',
    group: 'lifesteal',
    available: false,
    tag: '倍率',
    desc: '造成伤害的 30% 转化为回血',
    note: '接在 applyDamage 结算之后调 heal()，口径参考蕾米莉亚「冈格尼尔」'
  },
  {
    id: 'thorns',
    name: '全员反伤',
    layer: 'B',
    group: 'thorns',
    available: false,
    tag: '倍率',
    desc: '受到伤害的 25% 反弹给攻击者',
    note: '要避开四季映姬「十王审判」的记账，否则反伤会被再记一遍'
  },
  {
    id: 'crit_all',
    name: '暴击全开',
    layer: 'B',
    group: 'crit',
    available: false,
    tag: '倍率',
    desc: '暴击率 100%，单发数字全部放大',
    note: 'rules.critChance = 1（critMul 默认 1.7），一行改动，视觉冲击最大'
  },
  {
    id: 'rage_low',
    name: '残血狂化',
    layer: 'B',
    group: 'rage',
    available: false,
    tag: '倍率',
    desc: '血量低于 30% 时伤害 ×1.5',
    note: '复用妹红复活后的 rage 结构，翻盘局制造机'
  },
  {
    id: 'once_save',
    name: '一人一次免死',
    layer: 'B',
    group: 'save',
    available: false,
    tag: '规则',
    desc: '每方首个阵亡单位免死一次',
    note: '复用不死鸟「火茧 + 2 秒复活」流程，能救回很多差一点的局'
  },
  {
    id: 'time_fast',
    name: '时间加速',
    layer: 'B',
    group: 'time',
    available: false,
    tag: '规则',
    desc: '全局时间流速 ×1.4',
    note: '缩放 Game.step 的入参，所有动画一起快；注意别和时停叠得太怪'
  },

  /* ---------- C · 场上事件 ---------- */
  {
    id: 'meteor',
    name: '陨石雨',
    layer: 'C',
    group: 'event',
    available: false,
    tag: '事件',
    desc: '每 8 秒全场随机落 3 颗陨石，双方都会被砸',
    note: '在 Mutations.tick 里加计时循环，落点用 g.rng，判伤走 applyDamage'
  },
  {
    id: 'teleport',
    name: '随机传送',
    layer: 'C',
    group: 'event',
    available: false,
    tag: '事件',
    desc: '每 12 秒双方随机交换位置',
    note: '直接换 body.position 并清掉速度；注意瞬移后 AI 的 heading 要重算'
  },
  {
    id: 'airdrop',
    name: '空投补给',
    layer: 'C',
    group: 'event',
    available: false,
    tag: '事件',
    desc: '场上随机掉落血包 / 冷却重置 / 疾走',
    note: '逼双方抢资源，是最能改变走位的异变；落地 9 秒内谁先贴上谁拿'
  },
  {
    id: 'neutral',
    name: '中立小怪',
    layer: 'C',
    group: 'event',
    available: false,
    tag: '事件',
    desc: '每 15 秒刷一只攻击最近目标的第三方单位',
    note: 'nearestEnemy 判的是 team !== u.team，所以 team: 2 天然就是第三方'
  },
  {
    id: 'omikuji',
    name: '随机神签',
    layer: 'C',
    group: 'event',
    available: false,
    tag: '事件',
    desc: '每 15 秒全场随机一个签筒效果',
    note: '早苗的 omi 系统（暴乱神签）可以整套借来用'
  }
];

/* 层级说明：抽取页卡片上那行小标签读这里 */
window.MUT_LAYER_LABEL = {
  A: '装配期',
  B: '对局中',
  C: '场上事件'
};
