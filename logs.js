/* BananaV — Logs panel
 * Window.BVLogs: a small event log with five levels — info, completed, warning, failed, error.
 * The panel lives in the left dock ("Logs" tab). app.js and the loader call these helpers. */
(function () {
  'use strict';
  var LEVELS = ['info', 'completed', 'warning', 'failed', 'error'];
  var MAX = 500;
  var entries = []; // { level, msg, time }
  var filter = 'all';

  var css = document.createElement('style');
  css.textContent = [
    '#pane-logs{display:flex;flex-direction:column;min-height:0}',
    '#pane-logs .pane-tools{flex-wrap:wrap;gap:4px}',
    '.log-chip{padding:2px 8px;border:1px solid var(--border2);border-radius:10px;background:none;color:var(--text-dim);font-size:11px}',
    '.log-chip.on{background:var(--accent);border-color:var(--accent);color:var(--accent-t)}',
    '#logs-list{flex:1;overflow-y:auto;padding:4px 6px;font:11px/1.5 ui-monospace,Consolas,monospace;user-select:text}',
    '.log-row{display:flex;gap:8px;padding:2px 4px;border-radius:3px;white-space:pre-wrap;word-break:break-word}',
    '.log-row:hover{background:var(--hover)}',
    '.log-t{color:var(--text-dim);flex:none}',
    '.log-l{flex:none;width:70px;font-weight:600}',
    '.log-row.lv-info .log-l{color:var(--text-dim)}',
    '.log-row.lv-completed .log-l{color:#5fd068}',
    '.log-row.lv-warning .log-l{color:#f5c518}',
    '.log-row.lv-failed .log-l{color:#ff9a5c}',
    '.log-row.lv-error .log-l{color:#ff6b4a}',
    '.log-row.lv-error{background:rgba(255,90,60,.07)}',
    '#logs-empty{color:var(--text-dim);padding:10px;text-align:center}'
  ].join('\n');
  document.head.appendChild(css);

  function stamp() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  var listEl = null, countEl = null;
  function els() {
    listEl = listEl || document.getElementById('logs-list');
    countEl = countEl || document.getElementById('logs-count');
    return !!(listEl && countEl);
  }

  function render() {
    if (!els()) return;
    var rows = filter === 'all' ? entries : entries.filter(function (e) { return e.level === filter; });
    if (!rows.length) {
      listEl.innerHTML = '<div id="logs-empty">' + (entries.length ? 'No entries at this level.' : 'No log entries yet.') + '</div>';
    } else {
      var html = '';
      for (var i = 0; i < rows.length; i++) {
        var e = rows[i];
        html += '<div class="log-row lv-' + e.level + '"><span class="log-t">' + e.time +
          '</span><span class="log-l">' + e.level.toUpperCase() + '</span><span class="log-m"></span></div>';
      }
      listEl.innerHTML = html;
      var ms = listEl.querySelectorAll('.log-m');
      for (var j = 0; j < rows.length; j++) ms[j].textContent = rows[j].msg;
      listEl.scrollTop = listEl.scrollHeight;
    }
    var n = entries.length;
    countEl.textContent = n ? '(' + n + ')' : '';
  }

  function log(level, msg) {
    if (LEVELS.indexOf(level) < 0) level = 'info';
    entries.push({ level: level, msg: String(msg), time: stamp() });
    if (entries.length > MAX) entries = entries.slice(-MAX);
    render();
  }

  window.BVLogs = {
    log: log,
    info: function (m) { log('info', m); },
    completed: function (m) { log('completed', m); },
    warning: function (m) { log('warning', m); },
    failed: function (m) { log('failed', m); },
    error: function (m) { log('error', m); },
    clear: function () { entries = []; render(); },
    /** Map a toast() call into the log: warn → warning, err → failed, else info. */
    fromToast: function (msg, kind) { log(kind === 'err' ? 'error' : kind === 'warn' ? 'warning' : 'info', msg); }
  };

  function init() {
    render();
    var pane = document.getElementById('pane-logs');
    if (!pane) return;
    pane.addEventListener('click', function (e) {
      var chip = e.target.closest('.log-chip');
      if (chip) {
        filter = chip.dataset.lvl;
        pane.querySelectorAll('.log-chip').forEach(function (c) { c.classList.toggle('on', c.dataset.lvl === filter); });
        render();
        return;
      }
      if (e.target.closest('#logs-clear')) window.BVLogs.clear();
    });
    window.addEventListener('error', function (e) { log('error', (e.message || 'Script error') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')); });
    window.addEventListener('unhandledrejection', function (e) { var r = e.reason; log('error', 'Unhandled: ' + (r && r.message ? r.message : r)); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
