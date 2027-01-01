/* =========================================================
 * js/app/setup.js — 阵容设置页（模块 app/setup，入口页面 setup.html）
 * ---------------------------------------------------------
 * 所有模式共用这一个页面，界面由 content/modes 的模板驱动：
 *   赛制（队伍数 × 每队人数）→ 队伍与角色 → 异变 → 种子 → 开始对战
 * · 草稿状态由 app/session 管理（localStorage 持久化 + 链接互转）
 * · 每次改动都即时保存并刷新底部启动链接（play.html?t=...&mut=...&seed=...）
 * · 快捷提示：setup.html?mode=custom&t=reimu,sakuya|marisa,remilia 可直接带入阵容
 * 调试入口：控制台 TBP.setup.mode() / TBP.setup.draft()
 * ========================================================= */
TBP.define('app/setup',
['content/modes', 'content/characters', 'content/mutations', 'content/roster', 'app/session', 'core/match-descriptor'],
function (Modes, Chars, Mutations, Roster, Session, MD) {
  'use strict';

  var mode = null;
  var draft = null;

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

  function fillSelect(sel, values, label) {
    sel.innerHTML = '';
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = String(v);
      o.textContent = label(v);
      sel.appendChild(o);
    });
  }

  /* ---------- 赛制 ---------- */
  function renderFormat() {
    var tc = $('team-count'), sc = $('size-count');
    if (!tc || !sc) return;
    fillSelect(tc, mode.teamOptions, function (n) { return n + ' 队'; });
    fillSelect(sc, mode.sizeOptions, function (n) { return n + ' 人'; });
    tc.value = String(draft.teams);
    sc.value = String(draft.size);
    tc.disabled = mode.teamOptions.length <= 1;
    sc.disabled = mode.sizeOptions.length <= 1;
    var name = $('format-name');
    if (name) {
      name.textContent = draft.teams + ' 队 × ' + draft.size + ' 人 · ' + MD.formatLabel(Session.toDescriptor(draft));
    }
  }

  /* ---------- 队伍与角色 ---------- */
  function paintSlot(slot, t, m) {
    var id = draft.grid[t][m];
    var c = id ? Chars.get(id) : null;
    var img = slot.querySelector('.slot-img');
    var sub = slot.querySelector('.slot-stats');
    if (img) {
      img.src = c && c.img ? c.img : '';
      img.style.visibility = (c && c.img) ? 'visible' : 'hidden';
      img.style.borderColor = c && c.color ? c.color : 'transparent';
    }
    if (sub) {
      sub.textContent = c
        ? ('HP ' + c.hp + ' · 攻 ' + c.atk + ' · 速 ' + c.speed)
        : '未知角色';
    }
  }

  function buildSlot(t, m) {
    var slot = el('div', 'slot');

    var img = el('img', 'slot-img');
    img.alt = '';
    img.addEventListener('error', function () { img.style.visibility = 'hidden'; });
    slot.appendChild(img);

    var body = el('div', 'slot-body');
    var sel = el('select', 'slot-select');
    sel.setAttribute('aria-label', '第 ' + (t + 1) + ' 队第 ' + (m + 1) + ' 位角色');
    Chars.ids().forEach(function (id) {
      var o = document.createElement('option');
      o.value = id;
      o.textContent = Chars.get(id).name;
      sel.appendChild(o);
    });
    sel.value = draft.grid[t][m] || '';
    sel.addEventListener('change', function () {
      draft.grid[t][m] = sel.value;
      Session.save(draft);
      paintSlot(slot, t, m);
      updateUrl();
    });
    body.appendChild(sel);
    body.appendChild(el('div', 'slot-stats'));
    slot.appendChild(body);

    if (mode.rerollCell) {
      var btn = el('button', 'slot-roll', '随机');
      btn.type = 'button';
      btn.title = '重抽这一格';
      btn.addEventListener('click', function () {
        Session.rollCell(draft, t, m);
        Session.save(draft);
        sel.value = draft.grid[t][m];
        paintSlot(slot, t, m);
        updateUrl();
      });
      slot.appendChild(btn);
    }

    paintSlot(slot, t, m);
    return slot;
  }

  function renderTeams() {
    var wrap = $('teams');
    if (!wrap) return;
    wrap.innerHTML = '';
    wrap.setAttribute('data-teams', String(draft.teams));
    wrap.setAttribute('data-size', String(draft.size));

    for (var t = 0; t < draft.teams; t++) {
      var team = el('div', 'team');
      var head = el('div', 'team-head');
      var badge = el('span', 'team-badge', draft.teams > 2 ? ('第 ' + (t + 1) + ' 队') : ('P' + (t + 1)));
      badge.style.setProperty('--team', Roster.TEAM_COLORS[t % Roster.TEAM_COLORS.length]);
      head.appendChild(badge);
      team.appendChild(head);

      var slots = el('div', 'slots');
      for (var m = 0; m < draft.size; m++) slots.appendChild(buildSlot(t, m));
      team.appendChild(slots);
      wrap.appendChild(team);
    }
  }

  /* ---------- 异变 ---------- */
  function mutConflictText() {
    var msgs = [];
    var list = draft.muts.map(function (id) { return Mutations.get(id); });
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        if (!list[i] || !list[j] || !Mutations.conflict(list[i], list[j])) continue;
        if (list[i].id === list[j].id) msgs.push('第 ' + (i + 1) + '、' + (j + 1) + ' 张是同一个异变');
        else if (list[i].group && list[i].group === list[j].group) msgs.push('「' + list[i].name + '」与「' + list[j].name + '」同组，效果会互相抵消');
        else msgs.push('「' + list[i].name + '」与「' + list[j].name + '」互斥');
      }
    }
    return msgs.join('；');
  }

  function renderMutPanel() {
    var mm = mode.muts || { min: 0, max: 0, def: 0 };
    var countEl = $('mut-count');
    var rollEl = $('roll-mut');
    var cards = $('mut-cards');
    var warn = $('mut-warn');

    if (mm.max <= 0) {
      if (countEl) {
        fillSelect(countEl, [0], function () { return '0 个'; });
        countEl.value = '0';
        countEl.disabled = true;
      }
      if (rollEl) rollEl.hidden = true;
      if (cards) {
        cards.innerHTML = '';
        cards.appendChild(el('div', 'mut-empty', '本模式不带异变（纯常规对局）。想加异变请回主界面选「自定义对战」或「随机大乱斗」。'));
      }
      if (warn) warn.hidden = true;
      return;
    }

    if (countEl) {
      var opts = [];
      for (var n = mm.min; n <= mm.max; n++) opts.push(n);
      fillSelect(countEl, opts, function (v) { return v + ' 个'; });
      countEl.value = String(draft.mutCount);
      countEl.disabled = false;
    }
    if (rollEl) rollEl.hidden = false;

    if (cards) {
      cards.innerHTML = '';
      if (draft.mutCount <= 0) {
        cards.appendChild(el('div', 'mut-empty', '本局不带异变（纯常规对局）。'));
      } else {
        for (var i = 0; i < draft.mutCount; i++) cards.appendChild(buildMutCard(i));
      }
    }

    if (warn) {
      var msg = mutConflictText();
      warn.textContent = msg;
      warn.hidden = !msg;
    }
  }

  function buildMutCard(idx) {
    var m = Mutations.get(draft.muts[idx]);
    var card = el('div', 'mut-card');
    if (m) card.setAttribute('data-layer', m.layer);

    var sel = el('select', 'mut-select');
    sel.setAttribute('aria-label', '第 ' + (idx + 1) + ' 张异变');
    Mutations.list().forEach(function (x) {
      var o = document.createElement('option');
      o.value = x.id;
      o.textContent = x.name + '（' + Mutations.layerLabel(x.layer) + '）';
      sel.appendChild(o);
    });
    if (m) sel.value = m.id;
    sel.addEventListener('change', function () {
      draft.muts[idx] = sel.value;
      Session.save(draft);
      renderDimCard(card, sel.value);
      var warn = $('mut-warn');
      if (warn) {
        var msg = mutConflictText();
        warn.textContent = msg;
        warn.hidden = !msg;
      }
      updateUrl();
    });
    card.appendChild(sel);

    var top = el('div', 'mut-top');
    top.appendChild(el('div', 'mut-name'));
    var tags = el('div', 'mut-tags');
    tags.appendChild(el('span', 'mut-tag layer'));
    tags.appendChild(el('span', 'mut-tag ghost'));
    top.appendChild(tags);
    card.appendChild(top);

    card.appendChild(el('p', 'mut-desc'));
    card.appendChild(el('div', 'mut-note'));
    renderDimCard(card, m ? m.id : '');
    return card;
  }

  function renderDimCard(card, id) {
    var m = Mutations.get(id);
    if (!m) return;
    card.setAttribute('data-layer', m.layer);
    card.querySelector('.mut-name').textContent = m.name;
    card.querySelector('.mut-tag.layer').textContent = Mutations.layerLabel(m.layer);
    card.querySelector('.mut-tag.ghost').textContent = m.tag;
    card.querySelector('.mut-desc').textContent = m.desc;
    card.querySelector('.mut-note').textContent = m.note || '';
  }

  /* ---------- 种子 ---------- */
  function renderSeed() {
    var input = $('seed');
    if (!input) return;
    input.value = draft.seed === null || draft.seed === undefined ? '' : String(draft.seed);
    input.classList.remove('bad');
  }

  /* ---------- 启动链接 ---------- */
  function updateUrl() {
    var q = Session.toPlayQuery(draft);
    var url = 'play.html' + q;
    var urlEl = $('play-url');
    if (urlEl) urlEl.textContent = url;
    var start = $('start');
    if (start) start.setAttribute('href', url);
    var name = $('format-name');
    if (name) {
      name.textContent = draft.teams + ' 队 × ' + draft.size + ' 人 · ' + MD.formatLabel(Session.toDescriptor(draft));
    }
  }

  function commit() {
    Session.save(draft);
    updateUrl();
  }

  function copyLink() {
    var text = 'play.html' + Session.toPlayQuery(draft);
    var btn = $('copy-url');
    function ok() {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(function () { btn.textContent = old; }, 1200);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, fallback);
        return;
      }
    } catch (e) {}
    fallback();

    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        ok();
      } catch (e) {}
    }
  }

  /* ---------- 绑定 ---------- */
  function bind() {
    var tc = $('team-count'), sc = $('size-count');
    if (tc) tc.addEventListener('change', function () {
      draft.teams = Number(tc.value);
      draft = Session.sanitize(draft);
      Session.save(draft);
      renderFormat();
      renderTeams();
      updateUrl();
    });
    if (sc) sc.addEventListener('change', function () {
      draft.size = Number(sc.value);
      draft = Session.sanitize(draft);
      Session.save(draft);
      renderFormat();
      renderTeams();
      updateUrl();
    });

    var rollAll = $('roll-all');
    if (rollAll) rollAll.addEventListener('click', function () {
      Session.rollAll(draft);
      Session.save(draft);
      renderTeams();
      renderMutPanel();
      updateUrl();
    });

    var reset = $('reset');
    if (reset) reset.addEventListener('click', function () {
      draft = Session.reset(mode);
      Session.save(draft);
      renderFormat();
      renderTeams();
      renderMutPanel();
      renderSeed();
      updateUrl();
    });

    var mutCount = $('mut-count');
    if (mutCount) mutCount.addEventListener('change', function () {
      draft.mutCount = Number(mutCount.value);
      Session.fitMuts(draft);
      Session.save(draft);
      renderMutPanel();
      updateUrl();
    });

    var rollMut = $('roll-mut');
    if (rollMut) rollMut.addEventListener('click', function () {
      Session.rollMuts(draft);
      Session.save(draft);
      renderMutPanel();
      updateUrl();
    });

    var seed = $('seed');
    if (seed) seed.addEventListener('input', function () {
      var v = String(seed.value || '').trim();
      if (v === '') {
        draft.seed = null;
        seed.classList.remove('bad');
      } else if (/^\d+$/.test(v)) {
        draft.seed = Number(v) >>> 0;
        seed.classList.remove('bad');
      } else {
        draft.seed = null;
        seed.classList.add('bad');
      }
      commit();
    });

    var copy = $('copy-url');
    if (copy) copy.addEventListener('click', copyLink);
  }

  function boot() {
    var search = readSearch();
    var opened = Session.open(queryParam(search, 'mode'), search);
    mode = opened.mode;
    draft = opened.draft;

    document.title = mode.name + ' · 东方弹球 PVP v2';
    var nameEl = $('mode-name');
    if (nameEl) nameEl.textContent = mode.name;
    var descEl = $('mode-desc');
    if (descEl) descEl.textContent = mode.desc || '';
    var notice = $('mode-notice');
    if (notice && opened.fellBack) {
      notice.textContent = '未找到该模式，已回到「' + mode.name + '」。';
      notice.hidden = false;
    }
    if (opened.errors && opened.errors.length) console.warn('[TBP] 链接参数有问题：' + opened.errors.join('；'));

    var rollAll = $('roll-all');
    if (rollAll) rollAll.hidden = !mode.rerollAll;
    var reset = $('reset');
    if (reset) reset.hidden = !mode.rerollAll;

    bind();
    renderFormat();
    renderTeams();
    renderMutPanel();
    renderSeed();
    updateUrl();

    TBP.setup = {
      mode: function () { return mode; },
      draft: function () { return draft; }
    };
  }

  if (typeof document !== 'undefined') boot();
  return {};
});
