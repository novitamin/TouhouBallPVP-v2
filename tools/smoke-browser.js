#!/usr/bin/env node
/* =========================================================
 * tools/smoke-browser.js — 无依赖浏览器冒烟测试（Chrome + CDP）
 * ---------------------------------------------------------
 * 用系统 Chrome / Edge 的无头模式打开页面，真实等待一段时间后：
 *   · 收集 console.error / 未捕获异常
 *   · 用 Runtime.evaluate 读取页面状态（默认读 TBP 当前对局摘要）
 *   · 可选截图（.preview/ 目录，已被 git 忽略）
 *
 * 用法：
 *   node tools/smoke-browser.js                          # 打开 play.html?seed=1 等 4 秒
 *   node tools/smoke-browser.js --url "play.html?t=reimu,sakuya|marisa,remilia&seed=1"
 *   node tools/smoke-browser.js --url "index.html" --eval "document.querySelectorAll('.mode-card').length"
 *   node tools/smoke-browser.js --wait 6000 --shot .preview/game.png
 *   node tools/smoke-browser.js --eval "TBP.app.game().state" --json
 * 选项：
 *   --url <相对项目路径>   默认 play.html?seed=1（自动转 file:// 绝对路径）
 *   --wait <ms>          打开后等待的毫秒数（默认 4000）
 *   --shot <路径>        截图输出路径（默认 .preview/smoke.png）
 *   --no-shot            不截图
 *   --eval "<js>"        自定义求值表达式
 *   --json               以 JSON 打印求值结果
 *   --pre "<js>"         在目标页面脚本执行前注入（种子 / localStorage 打桩）
 *   --chrome <路径>      指定浏览器（默认自动寻找 Chrome / Edge）
 * ========================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const opt = {
  url: 'play.html?seed=1',
  wait: 4000,
  shot: '.preview/smoke.png',
  noShot: false,
  eval: '',
  json: false,
  chrome: '',
  pre: ''
};

(function parse() {
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    switch (a[i]) {
      case '--url': opt.url = a[++i]; break;
      case '--wait': opt.wait = Number(a[++i]); break;
      case '--shot': opt.shot = a[++i]; break;
      case '--no-shot': opt.noShot = true; break;
      case '--eval': opt.eval = a[++i]; break;
      case '--json': opt.json = true; break;
      case '--chrome': opt.chrome = a[++i]; break;
      case '--pre': opt.pre = a[++i]; break;
      case '-h': case '--help':
        console.log('用法：node tools/smoke-browser.js [--url play.html?seed=1] [--wait 4000] [--shot .preview/smoke.png] [--eval "..."] [--json]');
        process.exit(0);
        break;
      default: break;
    }
  }
})();

function findChrome() {
  const cands = [
    opt.chrome, process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const p of cands) { try { if (fs.existsSync(p)) return p; } catch (e) {} }
  return '';
}

function toUrl(u) {
  if (/^file:\/\//i.test(u) || /^https?:\/\//i.test(u)) return u;
  const q = u.indexOf('?');
  const file = q >= 0 ? u.slice(0, q) : u;
  const search = q >= 0 ? u.slice(q) : '';
  return pathToFileURL(path.resolve(ROOT, file)).href + search;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let s = '';
      res.on('data', c => s += c);
      res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

async function main() {
  const chrome = findChrome();
  if (!chrome) throw new Error('找不到 Chrome / Edge，可用 --chrome <路径> 指定');

  const port = 9300 + Math.floor(Math.random() * 400);
  const prof = path.join(os.tmpdir(), 'tbp-smoke-' + Date.now() + '-' + process.pid);
  fs.mkdirSync(prof, { recursive: true });

  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', '--disable-features=Translate,MediaRouter',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + prof,
    '--window-size=1080,1440',
    'about:blank'
  ];
  const child = spawn(chrome, args, { stdio: 'ignore', windowsHide: true });

  const errors = [];
  const logs = [];
  let ws = null;
  let seq = 0;
  const pending = new Map();
  function send(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }

  try {
    /* 等 DevTools 端口就绪 */
    let target = null;
    for (let i = 0; i < 80 && !target; i++) {
      await sleep(150);
      try {
        const list = await getJson('http://127.0.0.1:' + port + '/json/list');
        target = (list || []).find(t => t.type === 'page' && t.webSocketDebuggerUrl) || null;
      } catch (e) {}
    }
    if (!target) throw new Error('浏览器调试端口未就绪');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    ws.addEventListener('message', ev => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        const text = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception';
        errors.push(String(text).split('\n')[0]);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params.entry || {};
        if (e.level === 'error') errors.push(e.text || 'log error');
        else if (e.level === 'warning') logs.push(e.text || 'warn');
      }
    });

    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');

    /* --pre：在页面脚本执行前注入（例如给 localStorage 塞草稿、打桩） */
    if (opt.pre) {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: opt.pre });
    }
    await send('Page.navigate', { url: toUrl(opt.url) });

    await sleep(opt.wait);

    const expr = opt.eval ||
      "(() => { const g = window.TBP && TBP.app && TBP.app.game && TBP.app.game();" +
      " if (!g) return { ready: false, tbp: document.body.dataset.tbp || '' };" +
      " return { ready: true, seed: g.seed, time: Math.round(g.time), state: g.state, winner: g.winner," +
      " units: g.units.map(u => ({ id: u.def.id, team: u.team, hp: u.hp, x: Math.round(u.body.position.x), y: Math.round(u.body.position.y), dead: u.dead })) }; })()";
    const evalRes = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    let value = evalRes && evalRes.result ? evalRes.result.value : undefined;
    if (value === undefined && evalRes && evalRes.result) value = evalRes.result.description;

    if (!opt.noShot) {
      try {
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const out = path.resolve(ROOT, opt.shot);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
        console.log('截图：' + path.relative(ROOT, out));
      } catch (e) { errors.push('截图失败: ' + e.message); }
    }

    console.log('页面求值：' + (opt.json ? JSON.stringify(value, null, 2) : (typeof value === 'string' ? value : JSON.stringify(value))));
    if (logs.length) console.log('warn(' + logs.length + ')：' + logs.slice(0, 5).join(' | '));
    if (errors.length) {
      console.log('错误(' + errors.length + ')：\n  - ' + errors.slice(0, 10).join('\n  - '));
      process.exitCode = 1;
    } else {
      console.log('控制台错误：无');
    }
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    } catch (e) {}
    await sleep(150);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  }
}

main().catch(e => {
  console.error('[smoke] 失败：' + (e && e.message || e));
  process.exit(1);
});
