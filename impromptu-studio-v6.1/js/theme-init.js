/* Runs before CSS paints to avoid a flash of the wrong theme. Also shows a clear message if part of the app fails to load (kept in this file because older servers already serve it). */
(function () {
  var t = 'system';
  try {
    var p = JSON.parse(localStorage.getItem('impromptu-preferences-v3') || localStorage.getItem('tts-preferences-v21') || '{}');
    if (p.theme) t = p.theme;
  } catch (e) { /* storage unavailable */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
})();

(function () {
  var failed = [];
  function banner(msg) {
    var b = document.getElementById('boot-error');
    if (!b) {
      b = document.createElement('div');
      b.id = 'boot-error';
      b.setAttribute('role', 'alert');
      b.style.cssText = 'position:sticky;top:0;z-index:50;background:#7a1f1f;color:#fff;padding:14px 18px;font:15px/1.5 system-ui,sans-serif';
      document.body.prepend(b);
    }
    b.textContent = msg;
  }
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT') failed.push(t.getAttribute('src'));
  }, true);
  window.addEventListener('load', function () {
    var ok = window.App && window.App.practice && window.App.ready;
    if (failed.length || !ok) {
      banner('Part of the app did not load' + (failed.length ? ' (' + failed.join(', ') + ')' : '') +
        '. If you have just updated, stop the old server (Ctrl+C in its window), start it again with "node server.js", then refresh this page.');
    }
  });
})();
