/* =========================================================
 * js/app/codex.js — 角色图鉴页（模块 app/codex，入口页面 codex.html）
 * ---------------------------------------------------------
 * 纯只读页面：数据全部来自 content/codex（characters × skill-schema 拼接）。
 * · 左栏角色卡片网格（立绘头像 + 名称 + HP/攻/速），点击切换右侧详情
 * · 右侧详情：大立绘 + 基础属性相对条 + AI 性格条 + 技能卡列表
 * · 搜索框：角色名 / id / 技能名模糊过滤；?char=reimu 深链定位
 * · 顶部页签：角色 / 异变（异变按层级分组展示，纯只读）
 * 调试入口：控制台 TBP.codex.entries() / TBP.codex.select(id)
 * ========================================================= */
TBP.define('app/codex',
['content/codex', 'content/characters', 'content/mutations'],
function (Codex, Chars, Mutations) {
  'use strict';

  var entries = Codex.buildEntries();
  var maxes = Codex.maxes(entries);
  var byId = Object.create(null);
  entries.forEach(function (e) { byId[e.id] = e; });

  var state = { tab: 'char', selected: '', query: '' };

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

  /* 立绘 img：加载失败换成色块首字占位 */
  function portrait(e, cls) {
    var wrap = el('div', cls || 'cx-avatar');
    wrap.style.background = '#e9f2fa';
    if (e.img) {
      var img = el('img');
      img.alt = e.name;
      img.src = e.img;
      img.addEventListener('error', function () {
        img.remove();
        wrap.textContent = e.name.charAt(0);
        wrap.style.color = e.color;
        wrap.classList.add('cx-avatar-fallback');
      });
      wrap.appendChild(img);
    } else {
      wrap.textContent = e.name.charAt(0);
      wrap.style.color = e.color;
      wrap.classList.add('cx-avatar-fallback');
    }
    return wrap;
  }

  /* 相对条：value / max（max<=0 时不画条） */
  function bar(label, value, max, text, color) {
    var row = el('div', 'cx-bar-row');
    var head = el('div', 'cx-bar-head');
    head.appendChild(el('span', 'cx-bar-k', label));
    head.appendChild(el('span', 'cx-bar-v', text !== undefined ? text : String(value)));
    row.appendChild(head);
    if (max > 0) {
      var track = el('div', 'cx-bar-track');
      var fill = el('i');
      fill.style.width = Math.max(2, Math.min(100, Math.round((value / max) * 100))) + '%';
      if (color) fill.style.background = color;
      track.appendChild(fill);
      row.appendChild(track);
    }
    return row;
  }

  /* ---------- 左栏 ---------- */
  function renderList() {
    var list = $('codex-list');
    if (!list) return;
    list.innerHTML = '';
    var q = state.query;
    var shown = 0;
    entries.forEach(function (e) {
      if (!Codex.matchQuery(e, q)) return;
      shown++;
      var card = el('button', 'cx-card' + (e.id === state.selected ? ' active' : ''));
      card.type = 'button';
      card.setAttribute('data-char', e.id);
      card.appendChild(portrait(e));
      var body = el('div', 'cx-card-body');
      body.appendChild(el('div', 'cx-card-name', e.name));
      body.appendChild(el('div', 'cx-card-stats', 'HP ' + e.hp + ' · 攻 ' + e.atk + ' · 速 ' + e.speed));
      card.appendChild(body);
      card.addEventListener('click', function () { select(e.id); });
      list.appendChild(card);
    });
    if (!shown) {
      list.appendChild(el('div', 'cx-empty', '没有匹配「' + q + '」的角色或技能。'));
    }
  }

  /* ---------- 右侧详情 ---------- */
  function renderDetail(e) {
    var box = $('codex-detail');
    if (!box) return;
    box.innerHTML = '';

    /* 头部：大立绘 + 名字 + 定位 */
    var head = el('div', 'cx-head panel');
    var ph = portrait(e, 'cx-portrait');
    head.appendChild(ph);
    var info = el('div', 'cx-head-info');
    var title = el('div', 'cx-title');
    var dot = el('i', 'cx-dot');
    dot.style.background = e.color;
    title.appendChild(dot);
    title.appendChild(el('h2', 'cx-name', e.name));
    info.appendChild(title);
    info.appendChild(el('div', 'cx-sub', e.id + ' · ' + e.trait));
    var tags = el('div', 'cx-tags');
    tags.appendChild(el('span', 'cx-tag', e.basic ? '普攻可用' : '无普攻'));
    tags.appendChild(el('span', 'cx-tag ghost', e.skills.length + ' 个技能'));
    info.appendChild(tags);
    head.appendChild(info);
    box.appendChild(head);

    /* 基础属性 */
    var stat = el('div', 'panel');
    stat.appendChild(el('h2', null, '基础属性'));
    var statBox = el('div', 'cx-bars');
    statBox.appendChild(bar('血量 HP', e.hp, maxes.hp, String(e.hp), '#4caf7d'));
    statBox.appendChild(bar('普攻伤害', e.atk, maxes.atk, e.basic ? String(e.atk) : '—（无普攻）', '#e08545'));
    statBox.appendChild(bar('速度', e.speed, maxes.speed, String(e.speed), '#3f8fd4'));
    statBox.appendChild(bar('半径', e.radius, maxes.radius, String(e.radius), '#8a6fd0'));
    statBox.appendChild(bar('转向', e.turn, 1, String(e.turn), '#5aa6a0'));
    stat.appendChild(statBox);
    box.appendChild(stat);

    /* AI 性格 */
    var ai = e.ai || {};
    var aiBox = el('div', 'panel');
    aiBox.appendChild(el('h2', null, 'AI 性格'));
    var aiBars = el('div', 'cx-bars');
    aiBars.appendChild(bar('风格', 0, 0, ai.style === 'melee' ? '近战' : (ai.style === 'ranged' ? '远程' : '未知')));
    if (ai.aggression !== undefined) aiBars.appendChild(bar('侵略性', ai.aggression, 1, ai.aggression.toFixed(2), '#d45959'));
    if (ai.caution !== undefined) aiBars.appendChild(bar('谨慎度', ai.caution, 1, ai.caution.toFixed(2), '#4a8fd4'));
    if (ai.chaos !== undefined) aiBars.appendChild(bar('混乱度', ai.chaos, 1, ai.chaos.toFixed(2), '#9a5cd0'));
    if (ai.bounceBias !== undefined) aiBars.appendChild(bar('贴边偏好', ai.bounceBias, 1, ai.bounceBias.toFixed(2), '#5aa6a0'));
    if (ai.bounceJitter !== undefined) aiBars.appendChild(bar('走位抖动', ai.bounceJitter, 1, ai.bounceJitter.toFixed(2), '#7f95a8'));
    if (ai.keepAway !== undefined) aiBars.appendChild(bar('保持距离', ai.keepAway, 600, ai.keepAway + ' px', '#c78a3d'));
    aiBox.appendChild(aiBars);
    box.appendChild(aiBox);

    /* 技能列表 */
    var sk = el('div', 'panel');
    sk.appendChild(el('h2', null, '技能'));
    var skList = el('div', 'cx-skills');
    e.skills.forEach(function (s) {
      skList.appendChild(skillCard(s));
    });
    sk.appendChild(skList);
    box.appendChild(sk);
  }

  function skillCard(s) {
    var card = el('div', 'cx-skill');
    card.style.setProperty('--sk', s.color);

    var top = el('div', 'cx-skill-top');
    var left = el('div', 'cx-skill-name');
    var dot = el('i', 'cx-dot');
    dot.style.background = s.color;
    left.appendChild(dot);
    left.appendChild(el('span', null, s.name));
    top.appendChild(left);
    var tags = el('div', 'cx-skill-tags');
    if (s.passive) tags.appendChild(el('span', 'cx-tag', '被动'));
    if (!s.enabled) tags.appendChild(el('span', 'cx-tag off', '未启用'));
    if (s.missing) tags.appendChild(el('span', 'cx-tag off', '技能逻辑未迁移'));
    top.appendChild(tags);
    card.appendChild(top);

    if (s.desc) card.appendChild(el('p', 'cx-skill-desc', s.desc));

    if (s.rows.length) {
      var rows = el('div', 'cx-skill-rows');
      s.rows.forEach(function (r) {
        var row = el('div', 'cx-skill-row');
        row.appendChild(el('span', 'k', r.label));
        row.appendChild(el('span', 'v', r.text));
        rows.appendChild(row);
      });
      card.appendChild(rows);
    }
    return card;
  }

  /* ---------- 异变页签 ---------- */
  function renderMuts() {
    var box = $('mut-list');
    if (!box) return;
    box.innerHTML = '';
    var q = state.query.trim().toLowerCase();
    Codex.mutationGroups().forEach(function (g) {
      var items = g.items.filter(function (m) {
        if (!q) return true;
        return (m.name + ' ' + m.id + ' ' + m.tag + ' ' + m.desc).toLowerCase().indexOf(q) >= 0;
      });
      if (!items.length) return;
      var sec = el('div', 'mut-group');
      sec.appendChild(el('h2', 'mut-group-title', g.label + '（' + items.length + '）'));
      var grid = el('div', 'mut-cards');
      items.forEach(function (m) {
        var card = el('div', 'mut-card' + (m.available === false ? ' unavailable' : ''));
        card.setAttribute('data-layer', m.layer);
        var top = el('div', 'mut-top');
        top.appendChild(el('div', 'mut-name', m.name));
        var tags = el('div', 'mut-tags');
        tags.appendChild(el('span', 'mut-tag layer', Mutations.layerLabel(m.layer)));
        tags.appendChild(el('span', 'mut-tag ghost', m.tag));
        if (m.available === false) tags.appendChild(el('span', 'mut-tag off', '未实装'));
        top.appendChild(tags);
        card.appendChild(top);
        card.appendChild(el('p', 'mut-desc', m.desc));
        if (m.note) card.appendChild(el('div', 'mut-note', m.note));
        grid.appendChild(card);
      });
      sec.appendChild(grid);
      box.appendChild(sec);
    });
    if (!box.childNodes.length) {
      box.appendChild(el('div', 'cx-empty', '没有匹配「' + q + '」的异变。'));
    }
  }

  /* ---------- 交互 ---------- */
  function select(id) {
    if (!byId[id]) return;
    state.selected = id;
    renderList();
    renderDetail(byId[id]);
    try {
      var url = location.pathname + (id ? '?char=' + encodeURIComponent(id) : '');
      history.replaceState(null, '', url);
    } catch (e) {}
  }

  function setTab(tab) {
    state.tab = tab;
    var tabs = document.querySelectorAll('#codex-tabs a[data-tab]');
    Array.prototype.forEach.call(tabs, function (a) {
      a.classList.toggle('active', a.getAttribute('data-tab') === tab);
    });
    var isChar = tab === 'char';
    $('codex-list').hidden = !isChar;
    $('codex-detail').hidden = !isChar;
    $('mut-list').hidden = isChar;
    $('codex-search').placeholder = isChar ? '搜索角色名 / id / 技能名…' : '搜索异变名 / 效果…';
  }

  function boot() {
    var search = readSearch();
    var asked = queryParam(search, 'char');
    state.selected = byId[asked] ? asked : (entries[0] && entries[0].id);

    var countEl = $('codex-count');
    if (countEl) {
      countEl.textContent = entries.length + ' 名角色 · ' +
        entries.reduce(function (n, e) { return n + e.skills.length; }, 0) + ' 个技能';
    }

    $('codex-search').addEventListener('input', function () {
      state.query = this.value;
      if (state.tab === 'char') renderList();
      else renderMuts();
    });

    document.querySelectorAll('#codex-tabs a[data-tab]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        setTab(this.getAttribute('data-tab'));
      });
    });

    setTab('char');
    renderList();
    renderDetail(byId[state.selected]);
    renderMuts();

    TBP.codex = {
      entries: function () { return entries; },
      select: select,
      state: function () { return state; }
    };
  }

  if (typeof document !== 'undefined') boot();
  return {};
});
