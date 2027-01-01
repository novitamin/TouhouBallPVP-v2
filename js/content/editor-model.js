/* =========================================================
 * js/content/editor-model.js — 编辑器数据模型（模块 content/editor-model，纯函数）
 * ---------------------------------------------------------
 * 编辑器（editor.html）的可测内核：加载草稿、改字段、增删技能 / 角色、
 * 校验、序列化写回 js/data/characters-data.js 同格式文本。
 * · 草稿是 characters 原始数据的深拷贝，改草稿不动模块里的源数据
 * · resetToDefault 从 content/characters 取内置值恢复，不写第二份数据
 * · serialize 输出与 js/data/characters-data.js 完全同格式
 *   （同头注释 + window.CHARACTERS = { 2 空格缩进 JSON } + 分号换行），
 *   「载入 → 不改 → 序列化 → 再载入」逐字节一致
 * · 校验：结构检查 + skill-schema.validate；同角色重复技能 id 允许但给 warn
 * 不碰 DOM / localStorage / 文件系统，页面胶水在 app/editor。
 * ========================================================= */
TBP.define('content/editor-model', ['content/characters', 'content/skill-schema'],
function (Chars, Schema) {
  'use strict';

  var ID_RE = /^[a-z0-9_]+$/i;

  /* 与 js/data/characters-data.js 现有头注释保持一致（序列化时原样写出） */
  var FILE_HEADER = [
    '/* =========================================================',
    ' * characters-data.js — 角色数据总表（唯一数据源）',
    ' * ---------------------------------------------------------',
    ' * 本文件由 editor.html 自动维护，也可以手动编辑后刷新生效。',
    ' * 每个角色包含：',
    ' *   name / color / radius / hp / atk / basic（普攻开关）/ speed / turn',
    ' *   img 立绘路径 / imgScale / imgFacing / dmgColor 伤害飘字配色',
    ' *   ai 性格（style aggression caution chaos bounceBias bounceJitter keepAway）',
    ' *   skills 技能数组，每项：',
    ' *     id 技能id（对应 js/skills.js 注册表）',
    ' *     cd 冷却ms / dmg 单次伤害 / enabled 开关',
    ' *     cast 前摇ms / range 射程 / hits 段数 / color 主题色',
    ' *     dmgColor 伤害飘字色（可选，配了就优先于角色的 dmgColor.skill）',
    ' * 角色级 dmgColor：hit 普攻飘字色 / skill 技能飘字全局覆盖',
    ' * 优先级：技能 dmgColor > 角色 dmgColor.skill > 技能主题色',
    ' * 技能的逻辑（want/tick/start）在 js/skills.js，本文件只管数据。',
    ' * ========================================================= */',
    ''
  ].join('\n');

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  /* ---------- 草稿生命周期 ---------- */

  /* 原始数据键序（与文件一致，serialize 才能逐字节重建）；window 缺席时回退排序 id */
  function rawKeys() {
    if (typeof window !== 'undefined' && window.CHARACTERS) return Object.keys(window.CHARACTERS);
    return Chars.ids();
  }

  /* 内置原始数据的深拷贝草稿：{ <角色id>: {name, skills: [...], ...} }（保持文件键序） */
  function load() {
    var out = {};
    rawKeys().forEach(function (id) {
      if (Chars.has(id)) out[id] = clone(Chars.get(id));
    });
    return out;
  }

  /* 单个角色的内置原始值（resetToDefault 用，别写第二份） */
  function original(id) {
    return Chars.has(id) ? clone(Chars.get(id)) : null;
  }

  /* ---------- 校验 ---------- */

  /* 全量校验；issues 带 CHARACTERS.<id>... 路径，可定位到字段 */
  function validateAll(draft) {
    var issues = [];
    function bad(path, message, level) {
      issues.push({ path: path, message: message, level: level || 'error' });
    }
    var isNum = function (v) { return typeof v === 'number' && isFinite(v); };

    Object.keys(draft || {}).forEach(function (id) {
      var c = draft[id];
      var base = 'CHARACTERS.' + id;
      if (!c || typeof c !== 'object') { bad(base, '角色数据必须是对象'); return; }

      if (!ID_RE.test(id)) bad(base, '角色 id 只能包含字母 / 数字 / 下划线');
      if (typeof c.name !== 'string' || !c.name.trim()) bad(base + '.name', '缺少名字');
      if (!isNum(c.radius) || c.radius <= 0) bad(base + '.radius', 'radius 必须是正数');
      if (!isNum(c.hp) || c.hp <= 0) bad(base + '.hp', 'hp 必须是正数');
      if (!isNum(c.atk) || c.atk < 0) bad(base + '.atk', 'atk 必须是非负数');
      if (!isNum(c.speed) || c.speed <= 0) bad(base + '.speed', 'speed 必须是正数');
      if (c.turn !== undefined && (!isNum(c.turn) || c.turn <= 0)) bad(base + '.turn', 'turn 必须是正数');
      if (c.basic !== undefined && typeof c.basic !== 'boolean') bad(base + '.basic', 'basic 必须是布尔值');
      if (c.img !== undefined && typeof c.img !== 'string') bad(base + '.img', 'img 必须是字符串');
      if (c.imgScale !== undefined && (!isNum(c.imgScale) || c.imgScale <= 0)) bad(base + '.imgScale', 'imgScale 必须是正数');
      if (c.imgFacing !== undefined && c.imgFacing !== 'left' && c.imgFacing !== 'right') {
        bad(base + '.imgFacing', 'imgFacing 只能是 left / right');
      }
      if (c.ai !== undefined && (typeof c.ai !== 'object' || c.ai === null)) bad(base + '.ai', 'ai 必须是对象');
      if (c.ai) {
        Object.keys(c.ai).forEach(function (k) {
          var v = c.ai[k];
          if (k === 'style') {
            if (v !== 'melee' && v !== 'ranged') bad(base + '.ai.style', 'style 只能是 melee / ranged');
          } else if (k === 'keepAway') {
            if (!isNum(v) || v < 0) bad(base + '.ai.' + k, 'keepAway 必须是非负数');
          } else if (!isNum(v) || v < 0 || v > 1) {
            bad(base + '.ai.' + k, k + ' 应为 0..1 的数');
          }
        });
      }
      if (c.dmgColor !== undefined && (typeof c.dmgColor !== 'object' || c.dmgColor === null)) {
        bad(base + '.dmgColor', 'dmgColor 必须是对象');
      }

      if (!Array.isArray(c.skills)) {
        bad(base + '.skills', 'skills 必须是数组');
      } else {
        var seen = Object.create(null);
        c.skills.forEach(function (s, i) {
          var p = base + '.skills[' + i + ']';
          Schema.validate(s, p).forEach(function (it) {
            bad(it.path, it.message);
          });
          if (s && typeof s.id === 'string') {
            if (seen[s.id] !== undefined) {
              bad(p + '.id', '与第 ' + (seen[s.id] + 1) + ' 条技能重复（允许但通常不是本意）', 'warn');
            } else {
              seen[s.id] = i;
            }
          }
        });
      }
    });

    return {
      ok: !issues.some(function (it) { return it.level === 'error'; }),
      issues: issues
    };
  }

  /* ---------- 修改 ---------- */

  function ensureChar(draft, id) {
    if (!draft[id]) draft[id] = { name: id, radius: 60, hp: 1000, atk: 10, basic: true, speed: 8, turn: 0.5, skills: [] };
    return draft[id];
  }

  /* patch = { 字段: 新值 }，浅合并；未知字段也允许（校验会抓） */
  function updateChar(draft, id, patch) {
    var c = ensureChar(draft, id);
    if (!patch || typeof patch !== 'object') return c;
    Object.keys(patch).forEach(function (k) {
      if (k === 'skills' || k === 'ai') return;    /* 这两个字段走专用接口 */
      if (patch[k] === undefined) delete c[k];
      else c[k] = patch[k];
    });
    return c;
  }

  /* AI 性格 patch（updateChar 不收 ai，走这里；字段含义见 characters-data 头注释） */
  function updateAi(draft, charId, patch) {
    var c = ensureChar(draft, charId);
    if (!c.ai || typeof c.ai !== 'object') c.ai = { style: 'melee' };
    Object.keys(patch || {}).forEach(function (k) {
      if (patch[k] === undefined) delete c.ai[k];
      else c.ai[k] = patch[k];
    });
    return c.ai;
  }

  function updateSkill(draft, charId, skillIdx, patch) {
    var c = ensureChar(draft, charId);
    if (!Array.isArray(c.skills) || !c.skills[skillIdx]) return null;
    var s = c.skills[skillIdx];
    Object.keys(patch || {}).forEach(function (k) {
      if (k === 'id') return;                      /* 技能 id 不走这里改，走增删 */
      if (patch[k] === undefined) delete s[k];
      else s[k] = patch[k];
    });
    return s;
  }

  /* 新增技能：从 schema 默认值起板；同角色已有的不再重复添加（沿用旧版口径） */
  function addSkill(draft, charId, skillId) {
    if (!Schema.has(skillId)) return { ok: false, message: '未知技能 id: ' + skillId };
    var c = ensureChar(draft, charId);
    c.skills = c.skills || [];
    if (c.skills.some(function (s) { return s.id === skillId; })) {
      return { ok: false, message: '「' + (Schema.get(skillId).name || skillId) + '」已在该角色身上' };
    }
    var d = Schema.defaults(skillId);
    var s = {
      id: skillId,
      cd: d.cd !== undefined ? d.cd : 4000,
      dmg: d.dmg !== undefined ? d.dmg : 50,
      enabled: true,
      cast: d.cast !== undefined ? d.cast : 0,
      range: d.range !== undefined ? d.range : 600,
      hits: d.hits !== undefined ? d.hits : 1,
      color: d.color || '#ffffff'
    };
    Object.keys(d).forEach(function (k) {
      if (s[k] === undefined) s[k] = clone(d[k]);
    });
    c.skills.push(s);
    return { ok: true, index: c.skills.length - 1 };
  }

  function removeSkill(draft, charId, skillIdx) {
    var c = draft[charId];
    if (!c || !Array.isArray(c.skills) || !c.skills[skillIdx]) return { ok: false, message: '技能不存在' };
    c.skills.splice(skillIdx, 1);
    return { ok: true };
  }

  /* 新增角色：从 fromId 复制一份模板（不传则用第一个内置角色） */
  function addChar(draft, newId, fromId) {
    if (typeof newId !== 'string' || !ID_RE.test(newId)) {
      return { ok: false, message: '角色 id 只能包含字母 / 数字 / 下划线' };
    }
    if (draft[newId]) return { ok: false, message: '角色 id 已存在: ' + newId };
    var src = original(fromId && draft[fromId] !== undefined ? fromId : (Chars.ids()[0] || 'reimu'));
    if (!src) return { ok: false, message: '找不到可复制的模板角色' };
    draft[newId] = clone(src);
    draft[newId].name = src.name + '·副本';
    return { ok: true };
  }

  function removeChar(draft, id) {
    if (!draft[id]) return { ok: false, message: '角色不存在' };
    if (Object.keys(draft).length <= 1) return { ok: false, message: '至少保留一个角色' };
    delete draft[id];
    return { ok: true };
  }

  /* 还原单个角色为内置值（草稿里没有该角色时 = 从内置补回来） */
  function resetToDefault(draft, id) {
    var src = original(id);
    if (!src) return { ok: false, message: '内置数据里没有角色: ' + id };
    draft[id] = clone(src);
    return { ok: true };
  }

  /* ---------- 序列化 ---------- */

  /* 与 js/data/characters-data.js 同格式：头注释 + window.CHARACTERS = {…};  */
  function serialize(draft) {
    return FILE_HEADER + 'window.CHARACTERS = ' + JSON.stringify(draft, null, 2) + ';\n';
  }

  return {
    FILE_HEADER: FILE_HEADER,
    load: load,
    original: original,
    validateAll: validateAll,
    updateChar: updateChar,
    updateAi: updateAi,
    updateSkill: updateSkill,
    addSkill: addSkill,
    removeSkill: removeSkill,
    addChar: addChar,
    removeChar: removeChar,
    resetToDefault: resetToDefault,
    serialize: serialize
  };
});
