/* =========================================================
 * js/app/editor.js — 角色 / 技能编辑器页（模块 app/editor，入口 editor.html）
 * ---------------------------------------------------------
 * 数据流：characters 原始数据 → editor-model 深拷贝草稿 → 页面编辑
 * → 校验（editor-model.validateAll）→ 序列化写回 js/data/characters-data.js。
 * · 草稿自动存 localStorage（tbp.v2.editor），刷新不丢；「放弃草稿」还原
 * · 写盘首选 File System Access API（句柄存 IndexedDB，下次自动重连）；
 *   不可用时退「下载副本」，不假装保存成功
 * · 校验问题面板：点击问题定位到对应字段并闪烁高亮
 * · 技能字段与标签全部来自 content/skill-schema（编辑器只改数据不改模板）
 * 调试入口：控制台 TBP.editor.draft() / TBP.editor.state()
 * ========================================================= */
TBP.define('app/editor', ['content/editor-model', 'content/skill-schema'],
function (Model, Schema) {
  'use strict';

  var DRAFT_KEY = 'tbp.v2.editor';
  var HANDLE_KEY = 'characters-data';

  var draft = null;            /* { <角色id>: 角色数据 } */
  var dirty = false;           /* 改动未写盘 */
  var selected = '';           /* 当前编辑的角色 id */
  var lastValidation = { ok: true, issues: [] };
  var file = { handle: null, connected: false, name: '' };

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function readSearch() {
    try { return String(window.location && window.location.search || ''); } catch (e) { return ''; }
  }

  function queryParam(search, key) {
    var m = new RegExp('[?&]' + key + '=([^&]*)').exec(String(search || ''));
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  /* ---------- localStorage 草稿 ---------- */

  function saveLocal() {
    try { window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) {}
  }

  function readLocal() {
    try {
      var t = window.localStorage.getItem(DRAFT_KEY);
      return t ? JSON.parse(t) : null;
    } catch (e) { return null; }
  }

  function clearLocal() {
    try { window.localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }

  /* ---------- IndexedDB（文件句柄持久化） ---------- */

  function idbOpen() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('tbp-editor', 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore('handles');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbGet(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('handles', 'readonly');
        var req = tx.objectStore('handles').get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbSet(key, val) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('handles', 'readwrite');
        tx.objectStore('handles').put(val, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  /* ---------- 状态条 ---------- */

  function setStatus() {
    var st = $('ed-status');
    if (!st) return;
    var parts = [];
    if (file.connected) parts.push('已连接 ' + file.name);
    else parts.push('未连接文件（改数值请先「连接数据文件…」或「下载副本」手动覆盖）');
    parts.push(dirty ? '● 草稿未保存' : '草稿与文件一致');
    var errs = lastValidation.issues.filter(function (it) { return it.level !== 'warn'; }).length;
    var warns = lastValidation.issues.length - errs;
    if (errs) parts.push(errs + ' 个错误');
    if (warns) parts.push(warns + ' 个提示');
    st.textContent = parts.join(' · ');
    st.classList.toggle('ed-status-bad', errs > 0);

    var btn = $('ed-issues-btn');
    if (btn) {
      btn.hidden = lastValidation.issues.length === 0;
      btn.textContent = '校验问题（' + lastValidation.issues.length + '）';
    }
  }

  /* ---------- 修改入口（全部走 editor-model） ---------- */

  function validate() {
    lastValidation = Model.validateAll(draft);
    setStatus();
    return lastValidation;
  }

  function mutate(fn) {
    fn();
    dirty = true;
    saveLocal();
    validate();
  }

  /* ---------- 文件读写 ---------- */

  function fsaAvailable() {
    return typeof window.showOpenFilePicker === 'function';
  }

  function parseDataText(text) {
    var w = {};
    (new Function('window', text))(w);
    if (!w.CHARACTERS || typeof w.CHARACTERS !== 'object') {
      throw new Error('文件里没有 window.CHARACTERS 数据表');
    }
    return w.CHARACTERS;
  }

  function ensurePermission(handle) {
    if (!handle.queryPermission) return Promise.resolve(true);
    return handle.queryPermission({ mode: 'readwrite' }).then(function (st) {
      if (st === 'granted') return true;
      if (!handle.requestPermission) return false;
      return handle.requestPermission({ mode: 'readwrite' }).then(function (st2) {
        return st2 === 'granted';
      });
    });
  }

  function readFile() {
    if (!file.handle) return Promise.reject(new Error('未连接文件'));
    return ensurePermission(file.handle).then(function (ok) {
      if (!ok) throw new Error('没有文件读写权限');
      return file.handle.getFile();
    }).then(function (f) {
      return f.text();
    }).then(function (text) {
      draft = parseDataText(text);
      dirty = false;
      file.connected = true;
      saveLocal();
    });
  }

  function connectFile() {
    if (!fsaAvailable()) {
      window.alert('当前浏览器不支持直接写文件（需要 Chrome / Edge 的 File System Access API），请用「下载副本」后手动覆盖 js/data/characters-data.js。');
      return;
    }
    window.showOpenFilePicker({
      suggestedName: 'characters-data.js',
      types: [{ description: '角色数据', accept: { 'text/javascript': ['.js'] } }]
    }).then(function (handles) {
      file.handle = handles[0];
      return idbSet(HANDLE_KEY, file.handle).catch(function () {});
    }).then(function () {
      return readFile();
    }).then(function () {
      file.handle.getFile().then(function (f) { file.name = f.name; setStatus(); });
      selected = Object.keys(draft).sort()[0] || selected;
      if (!draft[selected]) selected = '';
      renderAll();
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      window.alert('连接失败：' + (err && err.message || err));
    });
  }

  function saveToFile() {
    var v = validate();
    if (!v.ok && !window.confirm('存在 ' + v.issues.length + ' 个校验问题，仍要写入文件吗？')) return;

    var write = file.handle
      ? Promise.resolve(file.handle)
      : (fsaAvailable()
        ? window.showOpenFilePicker({
            suggestedName: 'characters-data.js',
            types: [{ description: '角色数据', accept: { 'text/javascript': ['.js'] } }]
          }).then(function (handles) {
            file.handle = handles[0];
            return idbSet(HANDLE_KEY, file.handle).catch(function () {});
          }).then(function () { return file.handle; })
        : Promise.reject(new Error('当前浏览器不支持直接写文件')));

    write.then(function (handle) {
      return ensurePermission(handle).then(function (ok) {
        if (!ok) throw new Error('没有文件读写权限');
        return handle.createWritable();
      }).then(function (writable) {
        return writable.write(Model.serialize(draft)).then(function () {
          return writable.close();
        });
      }).then(function () {
        return handle.getFile();
      }).then(function (f) {
        file.connected = true;
        file.name = f.name;
        dirty = false;
        setStatus();
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      window.alert('保存失败：' + (err && err.message || err) + '。可改用「下载副本」手动覆盖。');
    });
  }

  function download() {
    try {
      var blob = new Blob([Model.serialize(draft)], { type: 'application/javascript' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'characters-data.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    } catch (e) {
      window.alert('下载失败：' + e);
    }
  }

  /* ---------- 左栏列表 ---------- */

  function visibleIds() {
    var q = ($('ed-search').value || '').trim().toLowerCase();
    return Object.keys(draft).sort().filter(function (id) {
      if (!q) return true;
      var c = draft[id];
      return id.toLowerCase().indexOf(q) >= 0 || (c && c.name || '').toLowerCase().indexOf(q) >= 0;
    });
  }

  function renderList() {
    var list = $('ed-list');
    if (!list) return;
    list.innerHTML = '';
    visibleIds().forEach(function (id) {
      var c = draft[id];
      var hasErr = lastValidation.issues.some(function (it) {
        return it.level === 'error' && it.path.indexOf('CHARACTERS.' + id) === 0;
      });
      var card = el('button', 'ed-card' + (id === selected ? ' active' : '') + (hasErr ? ' invalid' : ''));
      card.type = 'button';
      card.setAttribute('data-char', id);
      var dot = el('i', 'ed-dot');
      dot.style.background = (c && c.color) || '#8aa7c4';
      card.appendChild(dot);
      var body = el('div', 'ed-card-body');
      body.appendChild(el('div', 'ed-card-name', (c && c.name) || id));
      body.appendChild(el('div', 'ed-card-sub', id + ' · ' + ((c && c.skills) || []).length + ' 技能'));
      card.appendChild(body);
      if (hasErr) card.appendChild(el('span', 'ed-card-flag', '!'));
      card.addEventListener('click', function () { select(id); });
      list.appendChild(card);
    });
    if (!list.childNodes.length) list.appendChild(el('div', 'cx-empty', '没有匹配的角色。'));
  }

  /* ---------- 字段控件 ---------- */

  /* 通用字段行：label + input（data-path 用于校验问题定位） */
  function mkField(label, path, value, opts, onApply) {
    opts = opts || {};
    var row = el('label', 'ed-field');
    row.appendChild(el('span', 'ed-field-k', label));
    var input;
    if (opts.type === 'bool') {
      input = el('input');
      input.type = 'checkbox';
      input.checked = !!value;
    } else if (opts.type === 'select') {
      input = el('select');
      opts.options.forEach(function (o) {
        var op = el('option');
        op.value = o[0];
        op.textContent = o[1];
        input.appendChild(op);
      });
      input.value = String(value);
    } else {
      input = el('input');
      input.type = opts.type || 'text';
      if (opts.type === 'color') input.value = /^#[0-9a-fA-F]{3,8}$/.test(String(value || '')) ? value : '#ffffff';
      else if (opts.type === 'number') {
        input.min = opts.min !== undefined ? opts.min : '';
        input.max = opts.max !== undefined ? opts.max : '';
        input.step = opts.step !== undefined ? opts.step : 'any';
      }
      if (value !== undefined && value !== null && opts.type !== 'color') input.value = value;
      if (value === undefined || value === null) input.placeholder = opts.placeholder || '（未设置）';
    }
    if (path) input.setAttribute('data-path', path);

    input.addEventListener('change', function () {
      var v = opts.type === 'bool' ? input.checked : input.value;
      if (opts.type === 'number') {
        var n = Number(v);
        if (v === '' || !isFinite(n)) {
          input.classList.add('bad');
          return;
        }
        v = n;
      }
      if (opts.type === 'color' && !/^#[0-9a-fA-F]{3,8}$/.test(String(v))) {
        input.classList.add('bad');
        return;
      }
      input.classList.remove('bad');
      mutate(function () { onApply(v); });
    });
    row.appendChild(input);
    return row;
  }

  function applyChar(id, key) {
    return function (v) { Model.updateChar(draft, id, keyObj(key, v)); };
  }

  function keyObj(key, v) {
    var o = {};
    o[key] = v;
    return o;
  }

  function applyAi(id, key) {
    return function (v) { Model.updateAi(draft, id, keyObj(key, v)); };
  }

  function applyDmgColor(id, key) {
    return function (v) {
      var c = draft[id];
      if (!c) return;
      if (!c.dmgColor || typeof c.dmgColor !== 'object') c.dmgColor = {};
      c.dmgColor[key] = v;
    };
  }

  function applySkill(charId, idx, key) {
    return function (v) { Model.updateSkill(draft, charId, idx, keyObj(key, v)); };
  }

  /* ---------- 右侧详情 ---------- */

  function renderDetail() {
    var box = $('ed-detail');
    if (!box) return;
    box.innerHTML = '';
    var id = selected;
    var c = draft[id];
    if (!c) {
      box.appendChild(el('div', 'cx-empty', '左侧选择一个角色开始编辑。'));
      return;
    }
    var base = 'CHARACTERS.' + id;

    /* 头部：名字 + id + 角色级操作 */
    var head = el('div', 'panel ed-head');
    var headGrid = el('div', 'ed-grid');
    headGrid.appendChild(mkField('名字', base + '.name', c.name, {}, applyChar(id, 'name')));
    headGrid.appendChild(mkField('主题色', base + '.color', c.color, { type: 'color' }, applyChar(id, 'color')));
    var idRow = el('div', 'ed-field');
    idRow.appendChild(el('span', 'ed-field-k', '角色 id'));
    idRow.appendChild(el('code', 'ed-id', id));
    headGrid.appendChild(idRow);
    head.appendChild(headGrid);
    var headActions = el('div', 'ed-actions-row');
    var resetBtn = el('button', null, '还原此角色');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', function () {
      if (!window.confirm('把「' + id + '」还原为内置数值？当前改动会被覆盖（草稿自动保存）。')) return;
      mutate(function () { Model.resetToDefault(draft, id); });
      renderDetail();
      renderList();
    });
    headActions.appendChild(resetBtn);
    var delBtn = el('button', 'ed-danger', '删除角色');
    delBtn.type = 'button';
    delBtn.addEventListener('click', function () {
      if (!window.confirm('确定删除角色「' + (c.name || id) + '」（' + id + '）？此操作保存后才会写入文件。')) return;
      var r = Model.removeChar(draft, id);
      if (!r.ok) { window.alert(r.message); return; }
      selected = Object.keys(draft).sort()[0] || '';
      mutate(function () {});
      renderAll();
    });
    headActions.appendChild(delBtn);
    head.appendChild(headActions);
    box.appendChild(head);

    /* 基础数值 */
    var stat = el('div', 'panel');
    stat.appendChild(el('h2', null, '基础数值'));
    var g1 = el('div', 'ed-grid');
    g1.appendChild(mkField('血量 HP', base + '.hp', c.hp, { type: 'number', min: 1, step: 10 }, applyChar(id, 'hp')));
    g1.appendChild(mkField('普攻伤害', base + '.atk', c.atk, { type: 'number', min: 0, step: 1 }, applyChar(id, 'atk')));
    g1.appendChild(mkField('普攻可用', base + '.basic', c.basic !== false, { type: 'bool' }, applyChar(id, 'basic')));
    g1.appendChild(mkField('速度', base + '.speed', c.speed, { type: 'number', min: 0.1, step: 0.1 }, applyChar(id, 'speed')));
    g1.appendChild(mkField('半径', base + '.radius', c.radius, { type: 'number', min: 1, step: 1 }, applyChar(id, 'radius')));
    g1.appendChild(mkField('转向', base + '.turn', c.turn, { type: 'number', min: 0.01, step: 0.05 }, applyChar(id, 'turn')));
    stat.appendChild(g1);
    box.appendChild(stat);

    /* 立绘与飘字 */
    var gfx = el('div', 'panel');
    gfx.appendChild(el('h2', null, '立绘与伤害飘字'));
    var g2 = el('div', 'ed-grid');
    g2.appendChild(mkField('立绘路径', base + '.img', c.img, { placeholder: 'assets/chara/xxx.png' }, applyChar(id, 'img')));
    g2.appendChild(mkField('立绘缩放', base + '.imgScale', c.imgScale, { type: 'number', min: 0.1, step: 0.1 }, applyChar(id, 'imgScale')));
    g2.appendChild(mkField('立绘朝向', base + '.imgFacing', c.imgFacing || 'left', {
      type: 'select', options: [['left', 'left（默认）'], ['right', 'right']]
    }, applyChar(id, 'imgFacing')));
    var dc = (c.dmgColor && typeof c.dmgColor === 'object') ? c.dmgColor : {};
    g2.appendChild(mkField('飘字色·普攻', base + '.dmgColor.hit', dc.hit, { type: 'color' }, applyDmgColor(id, 'hit')));
    g2.appendChild(mkField('飘字色·技能', base + '.dmgColor.skill', dc.skill, { type: 'color' }, applyDmgColor(id, 'skill')));
    gfx.appendChild(g2);
    box.appendChild(gfx);

    /* AI 性格 */
    var aiPanel = el('div', 'panel');
    aiPanel.appendChild(el('h2', null, 'AI 性格'));
    var ai = (c.ai && typeof c.ai === 'object') ? c.ai : {};
    var g3 = el('div', 'ed-grid');
    g3.appendChild(mkField('风格', base + '.ai.style', ai.style || 'melee', {
      type: 'select', options: [['melee', '近战 melee'], ['ranged', '远程 ranged']]
    }, applyAi(id, 'style')));
    ['aggression:侵略性', 'caution:谨慎度', 'chaos:混乱度', 'bounceBias:贴边偏好', 'bounceJitter:走位抖动'].forEach(function (pair) {
      var kv = pair.split(':');
      g3.appendChild(mkField(kv[1], base + '.ai.' + kv[0], ai[kv[0]], { type: 'number', min: 0, max: 1, step: 0.01 }, applyAi(id, kv[0])));
    });
    g3.appendChild(mkField('保持距离(px)', base + '.ai.keepAway', ai.keepAway, { type: 'number', min: 0, step: 10 }, applyAi(id, 'keepAway')));
    aiPanel.appendChild(g3);
    box.appendChild(aiPanel);

    /* 技能 */
    var skPanel = el('div', 'panel');
    skPanel.appendChild(el('h2', null, '技能'));
    c.skills = c.skills || [];
    c.skills.forEach(function (s, i) { skPanel.appendChild(skillBlock(id, s, i)); });

    var addRow = el('div', 'ed-add-skill');
    var sel = el('select');
    var used = c.skills.map(function (s) { return s.id; });
    var candidates = Schema.ids().filter(function (sid) { return used.indexOf(sid) < 0; });
    candidates.forEach(function (sid) {
      var o = el('option');
      o.value = sid;
      o.textContent = (Schema.get(sid).name || sid) + '（' + sid + '）';
      sel.appendChild(o);
    });
    if (!candidates.length) addRow.appendChild(el('span', 'ed-note', '所有已注册技能都已携带。'));
    var addBtn = el('button', null, '+ 添加技能');
    addBtn.type = 'button';
    addBtn.disabled = !candidates.length;
    addBtn.addEventListener('click', function () {
      var r = Model.addSkill(draft, id, sel.value);
      if (!r.ok) { window.alert(r.message); return; }
      mutate(function () {});
      renderDetail();
      renderList();
    });
    if (candidates.length) {
      addRow.appendChild(sel);
      addRow.appendChild(addBtn);
    }
    skPanel.appendChild(addRow);
    box.appendChild(skPanel);
  }

  /* 单条技能块：通用字段 + schema 专属字段 + 特殊 JSON 字段 */
  function skillBlock(charId, s, idx) {
    var tpl = Schema.has(s.id) ? Schema.get(s.id) : null;
    var labels = tpl ? Schema.labels(s.id) : {};
    var base = 'CHARACTERS.' + charId + '.skills[' + idx + ']';

    var card = el('div', 'cx-skill ed-skill');
    card.style.setProperty('--sk', s.color || '#8aa7c4');

    var top = el('div', 'cx-skill-top');
    var left = el('div', 'cx-skill-name');
    var dot = el('i', 'cx-dot');
    dot.style.background = s.color || '#8aa7c4';
    left.appendChild(dot);
    left.appendChild(el('span', null, (tpl && tpl.name) || s.id));
    left.appendChild(el('code', 'ed-id', s.id));
    top.appendChild(left);
    var tags = el('div', 'cx-skill-tags');
    if (tpl && tpl.passive) tags.appendChild(el('span', 'cx-tag', '被动'));
    if (s.enabled === false) tags.appendChild(el('span', 'cx-tag off', '未启用'));
    if (!tpl) tags.appendChild(el('span', 'cx-tag off', '技能逻辑未迁移'));
    var delBtn = el('button', 'ed-skill-del', '删除');
    delBtn.type = 'button';
    delBtn.addEventListener('click', function () {
      if (!window.confirm('删除技能「' + ((tpl && tpl.name) || s.id) + '」？')) return;
      var r = Model.removeSkill(draft, charId, idx);
      if (!r.ok) { window.alert(r.message); return; }
      mutate(function () {});
      renderDetail();
    });
    tags.appendChild(delBtn);
    top.appendChild(tags);
    card.appendChild(top);

    var grid = el('div', 'ed-grid');
    var commonRows = [
      ['cd', '冷却(ms)', { type: 'number', min: 0, step: 100 }],
      ['cast', '前摇(ms)', { type: 'number', min: 0, step: 100 }],
      ['range', '射程', { type: 'number', min: 0, step: 10 }],
      ['dmg', labels.dmg || '伤害', { type: 'number', min: 0, step: 1 }],
      ['hits', labels.hits || '段数', { type: 'number', min: 1, step: 1 }],
      ['color', '主题色', { type: 'color' }],
      ['enabled', '启用', { type: 'bool' }]
    ];
    commonRows.forEach(function (row) {
      var k = row[0];
      grid.appendChild(mkField(row[1], base + '.' + k, s[k], row[2], applySkill(charId, idx, k)));
    });

    /* schema 专属数值字段 */
    if (tpl) (tpl.fields || []).forEach(function (f) {
      grid.appendChild(mkField(f[1] || f[0], base + '.' + f[0], s[f[0]], {
        type: 'number', min: f[2], max: f[3], step: f[4]
      }, applySkill(charId, idx, f[0])));
    });

    /* 特殊非数值字段（slip 档位表 / copyPool 名单等）：JSON 文本编辑。
       来源 = schema.special 登记 + 数据里实际出现的对象字段（如 omikuji 的 slip） */
    var jsonKeys = (tpl && tpl.special ? tpl.special.slice() : []);
    Object.keys(s).forEach(function (k) {
      if (jsonKeys.indexOf(k) < 0 && s[k] && typeof s[k] === 'object' && k !== 'dmgColor') {
        jsonKeys.push(k);
      }
    });
    jsonKeys.forEach(function (k) {
      var row = el('div', 'ed-field ed-field-wide');
      row.appendChild(el('span', 'ed-field-k', k + '（JSON）'));
      var ta = el('textarea', 'ed-json');
      ta.rows = 4;
      ta.value = s[k] !== undefined ? JSON.stringify(s[k]) : '';
      ta.setAttribute('data-path', base + '.' + k);
      ta.addEventListener('change', function () {
        if (ta.value.trim() === '') {
          mutate(function () { Model.updateSkill(draft, charId, idx, keyObj(k, undefined)); });
          ta.classList.remove('bad');
          return;
        }
        try {
          var parsed = JSON.parse(ta.value);
          mutate(function () { Model.updateSkill(draft, charId, idx, keyObj(k, parsed)); });
          ta.classList.remove('bad');
          ta.value = JSON.stringify(parsed);
        } catch (e) {
          ta.classList.add('bad');
        }
      });
      row.appendChild(ta);
      card.appendChild(row);
    });

    card.appendChild(grid);
    return card;
  }

  /* ---------- 校验问题面板 ---------- */

  function renderIssues() {
    var panel = $('ed-issue-panel');
    var list = $('ed-issue-list');
    if (!panel || !list) return;
    list.innerHTML = '';
    lastValidation.issues.forEach(function (it) {
      var item = el('button', 'ed-issue ' + (it.level === 'warn' ? 'warn' : 'error'));
      item.type = 'button';
      item.appendChild(el('code', null, it.path));
      item.appendChild(el('span', null, it.message));
      item.addEventListener('click', function () { locateIssue(it.path); });
      list.appendChild(item);
    });
    if (!lastValidation.issues.length) {
      list.appendChild(el('div', 'ed-note', '没有校验问题。'));
    }
    panel.hidden = false;
  }

  function locateIssue(path) {
    var m = /^CHARACTERS\.([A-Za-z0-9_]+)/.exec(path);
    if (m && draft[m[1]] && m[1] !== selected) select(m[1]);
    var target = document.querySelector('[data-path="' + path.replace(/"/g, '\\"') + '"]');
    if (!target) {
      /* 路径带下标的字段可能在删改后移动了；退而求其次定位角色块 */
      if (m) target = document.querySelector('.ed-card[data-char="' + m[1] + '"]');
      if (!target) return;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('flash');
    setTimeout(function () { target.classList.remove('flash'); }, 1600);
  }

  /* ---------- 交互与启动 ---------- */

  function select(id) {
    if (!draft[id]) return;
    selected = id;
    renderList();
    renderDetail();
    try {
      history.replaceState(null, '', location.pathname + (id ? '?char=' + encodeURIComponent(id) : ''));
    } catch (e) {}
  }

  function renderAll() {
    renderList();
    renderDetail();
    validate();
  }

  function boot() {
    var local = readLocal();
    if (local && typeof local === 'object' && Object.keys(local).length) {
      draft = local;
      dirty = true;
    } else {
      draft = Model.load();
      dirty = false;
    }
    selected = queryParam(readSearch(), 'char');
    if (!draft[selected]) selected = Object.keys(draft).sort()[0] || '';

    /* 搜索 / 新增 / 放弃草稿 */
    $('ed-search').addEventListener('input', renderList);
    $('ed-add-char').addEventListener('click', function () {
      var id = window.prompt('新角色 id（字母 / 数字 / 下划线，将复制当前「' + (draft[selected] ? draft[selected].name : '') + '」为模板）：', 'new_char');
      if (id === null) return;
      id = String(id || '').trim();
      var r = Model.addChar(draft, id, selected);
      if (!r.ok) { window.alert(r.message); return; }
      mutate(function () {});
      select(id);
    });
    $('ed-discard').addEventListener('click', function () {
      if (!window.confirm('放弃当前草稿，还原为' + (file.connected ? '文件内容' : '内置数据') + '？')) return;
      clearLocal();
      var apply = function () { dirty = false; saveLocal(); renderAll(); };
      if (file.handle) {
        readFile().then(apply).catch(function () { draft = Model.load(); apply(); });
      } else {
        draft = Model.load();
        apply();
      }
    });

    /* 文件操作 */
    $('ed-connect').addEventListener('click', connectFile);
    $('ed-save').addEventListener('click', saveToFile);
    $('ed-download').addEventListener('click', download);
    if (!fsaAvailable()) {
      $('ed-save').hidden = true;
      $('ed-connect').hidden = true;
    }

    /* 校验问题面板 */
    $('ed-issues-btn').addEventListener('click', renderIssues);
    $('ed-issue-close').addEventListener('click', function () { $('ed-issue-panel').hidden = true; });

    /* 已有句柄：自动重连并读取文件 */
    renderAll();
    idbGet(HANDLE_KEY).then(function (handle) {
      if (!handle) return;
      file.handle = handle;
      return ensurePermission(handle).then(function (ok) {
        if (!ok) throw new Error('无权限');
        return handle.getFile();
      }).then(function (f) {
        file.name = f.name;
        return f.text();
      }).then(function (text) {
        var parsed = parseDataText(text);
        if (!dirty) {
          draft = parsed;
          dirty = false;
          saveLocal();
        }
        file.connected = true;
        if (draft[selected] === undefined) selected = Object.keys(draft).sort()[0] || '';
        renderAll();
      });
    }).catch(function () { /* 无句柄或权限被拒：保持内置草稿 */ });

    TBP.editor = {
      draft: function () { return draft; },
      state: function () { return { selected: selected, dirty: dirty, file: file.name, issues: lastValidation.issues.length }; },
      select: select
    };
  }

  if (typeof document !== 'undefined') boot();
  return {};
});
