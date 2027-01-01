/* =========================================================
 * js/platform/loader.js — 浏览器端脚本加载器
 * ---------------------------------------------------------
 * 页面只需：
 *   <script src="js/manifest.js"></script>
 *   <script src="js/kernel.js"></script>
 *   <script src="js/platform/loader.js"></script>
 * 需要的数据文件（js/data/characters-data.js）在 loader 之前引入。
 * 加载完成后，若全局声明了 window.TBP_ENTRY，则自动 require 该入口模块。
 * ========================================================= */
(function (global, document) {
  'use strict';

  var list = (global.TBP_MANIFEST || []).slice();
  var i = 0;

  function next() {
    if (i >= list.length) {
      var entry = global.TBP_ENTRY;
      if (entry) {
        try {
          global.TBP.require(entry);
        } catch (e) {
          console.error('[TBP] 入口模块启动失败: ' + entry, e);
          throw e;
        }
      }
      return;
    }
    var src = list[i++];
    var s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = next;
    s.onerror = function () {
      console.error('[TBP] 脚本加载失败: ' + src + ' —— 检查 js/manifest.js');
      next();
    };
    document.head.appendChild(s);
  }

  next();
})(window, document);
