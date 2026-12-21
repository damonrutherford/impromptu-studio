/* Shared browser helpers: DOM shortcuts, toasts, escaping, preferences. */
'use strict';
(function () {
  const App = window.App;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg; el.style.display = 'block';
    clearTimeout(toast.t); toast.t = setTimeout(() => (el.style.display = 'none'), 3500);
  }
  const secs = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + 's');
  function download(name, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  const DEFAULTS = { theme: 'system', audience: '6', selection: 'new', timerDirection: 'down', browserSpeech: true, autoRecord: true, autoSave: true, autoAI: false, liveReactions: true, sound: true, preset: 'auto', aiMonthlyLimit: 0, practiceRounds: 1, drillSettings: {}, rouletteExclude: [], vrSeated: false, autoStage: true, audienceMotion: 'lively', audienceType: 'people', audienceByArea: {}, vrBoardPose: null };
  const listeners = [];
  const prefs = {
    values: { ...DEFAULTS },
    load() {
      const k = App.config.storage;
      try {
        const saved = JSON.parse(localStorage.getItem(k.prefs) || 'null');
        if (saved) this.values = { ...DEFAULTS, ...saved };
        else {
          const legacy = JSON.parse(localStorage.getItem(k.legacyPrefs) || '{}');
          this.values = { ...DEFAULTS, ...legacy };
        }
      } catch { this.values = { ...DEFAULTS }; }
      return this.values;
    },
    set(name, value) {
      this.values[name] = value;
      try { localStorage.setItem(App.config.storage.prefs, JSON.stringify(this.values)); } catch { toast('Unable to save settings in this browser'); }
      listeners.forEach((fn) => fn(name, value));
    },
    reset() {
      this.values = { ...DEFAULTS };
      try { localStorage.removeItem(App.config.storage.prefs); } catch { /* ignore */ }
      listeners.forEach((fn) => fn('*'));
    },
    /** Re-read settings saved by another part of the app (e.g. after syncing from the account). */
    reload() { this.load(); listeners.forEach((fn) => fn('*')); },
    onChange(fn) { listeners.push(fn); },
    get(name) { return this.values[name]; }
  };

  // Storage used by the app's progress modules. Writes are reported so signed-in users' progress can sync.
  const writeListeners = [];
  const store = {
    getItem: (k) => localStorage.getItem(k),
    setItem(k, v) { localStorage.setItem(k, v); writeListeners.forEach((fn) => fn(k)); },
    removeItem(k) { localStorage.removeItem(k); writeListeners.forEach((fn) => fn(k)); },
    onWrite(fn) { writeListeners.push(fn); }
  };
  App.ui = { $, esc, toast, secs, download, prefs, store };
})();
