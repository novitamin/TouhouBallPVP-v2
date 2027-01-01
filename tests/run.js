/* tests/run.js — 迷你测试运行器：node tests/run.js [过滤词] */
'use strict';

const fs = require('fs');
const path = require('path');
const { createEnv } = require('./_harness');

const filter = process.argv[2] || '';
const files = fs.readdirSync(__dirname)
  .filter(f => f.endsWith('.test.js'))
  .filter(f => !filter || f.includes(filter))
  .sort();

let pass = 0, fail = 0;
const failures = [];

for (const f of files) {
  console.log('\n' + f);
  const env = createEnv();
  let register;
  try {
    register = require(path.join(__dirname, f));
  } catch (e) {
    fail++;
    failures.push(f + ' :: 加载失败');
    console.log('  ✗ 加载失败\n    ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n    '));
    continue;
  }
  const t = (name, fn) => {
    try {
      fn(env);
      pass++;
      console.log('  ✓ ' + name);
    } catch (e) {
      fail++;
      failures.push(f + ' :: ' + name);
      console.log('  ✗ ' + name + '\n    ' + String(e && e.message || e).split('\n').join('\n    '));
    }
  };
  try {
    register(t, env);
  } catch (e) {
    fail++;
    failures.push(f + ' :: 注册失败');
    console.log('  ✗ 注册失败\n    ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n    '));
  }
}

console.log('\n========================================');
console.log('结果：' + pass + ' 通过，' + fail + ' 失败');
if (fail) {
  console.log('失败项：\n - ' + failures.join('\n - '));
  process.exitCode = 1;
}
