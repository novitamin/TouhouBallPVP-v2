/* =========================================================
 * js/app/home.js — 主界面（模块 app/home，入口页面 index.html）
 * ---------------------------------------------------------
 * 唯一默认入口：列出「模式卡片」与次入口，不再把每种玩法摆成并列按钮。
 * · 可用模式 → setup.html?mode=<id>，进入阵容设置后再开始对局
 * · 未开放模式（视频导出等）→ 卡片置灰占位
 * · 占位兼容：带 ?t= / ?p1= / ?seed= / ?mode= / ?mut= 打开 index.html 时，
 *   视为“直接开打”的旧链接 / 脚本链接，转到 play.html 并保留原 query。
 * ========================================================= */
TBP.define('app/home', ['content/modes', 'content/characters', 'content/mutations'],
function (Modes, Chars, Mutations) {
  'use strict';

  var MORE = [
    { name: '角色图鉴', note: '即将开放' },
    { name: '角色 / 技能编辑器', note: '即将开放' }
  ];

  function readSearch() {
    try { return String(window.location && window.location.search || ''); } catch (e) { return ''; }
  }

  function isDirectPlayLink(search) {
    return /[?&](t|p1|p2|seed|mode|mut)=/.test(search);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function buildCard(m) {
    var usable = m.available !== false;
    var card = el(usable ? 'a' : 'div', 'mode-card' + (usable ? '' : ' disabled'));
    card.setAttribute('data-mode', m.id);
    if (usable) card.setAttribute('href', 'setup.html?mode=' + encodeURIComponent(m.id));
    else card.setAttribute('aria-disabled', 'true');

    var top = el('div', 'mode-top');
    top.appendChild(el('span', 'mode-tag', m.tag || ''));
    top.appendChild(el('span', 'mode-go', usable ? '进入 →' : '即将开放'));

    card.appendChild(top);
    card.appendChild(el('h3', 'mode-name', m.name));
    card.appendChild(el('p', 'mode-desc', m.desc || ''));
    return card;
  }

  function render() {
    var list = document.getElementById('mode-list');
    if (list) {
      list.innerHTML = '';
      Modes.list().forEach(function (m) { list.appendChild(buildCard(m)); });
    }

    var more = document.getElementById('more-list');
    if (more) {
      more.innerHTML = '';
      MORE.forEach(function (it) {
        var item = el('div', 'more-item');
        item.appendChild(el('span', 'more-name', it.name));
        item.appendChild(el('span', 'more-note', it.note));
        more.appendChild(item);
      });
    }

    var meta = document.getElementById('home-meta');
    if (meta) {
      meta.textContent = '已收录 ' + Chars.count() + ' 名角色 · ' + Mutations.count() + ' 种异变 · 对局引擎 v2';
    }
  }

  function boot() {
    var search = readSearch();
    if (isDirectPlayLink(search) && window.location && typeof window.location.replace === 'function') {
      window.location.replace('play.html' + search);
      return;
    }
    render();
    TBP.home = { modes: Modes };
  }

  if (typeof document !== 'undefined') boot();
  return {};
});
