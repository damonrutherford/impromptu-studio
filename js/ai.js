/* Client for the optional AI bridge in server.js.
   A personal API key, if the user adds one, is kept in this browser and sent only to this app's own server with each AI request. */
'use strict';
(function () {
  const App = window.App;
  const KEY_NAME = 'impromptu-user-api-key';

  /* ---------- Personal key storage ---------- */
  const keyStore = {
    get() {
      try { return sessionStorage.getItem(KEY_NAME) || localStorage.getItem(KEY_NAME) || ''; } catch { return ''; }
    },
    remembered() { try { return !!localStorage.getItem(KEY_NAME); } catch { return false; } },
    set(key, remember) {
      this.clear();
      try { (remember ? localStorage : sessionStorage).setItem(KEY_NAME, key); } catch { /* storage unavailable */ }
    },
    clear() { try { sessionStorage.removeItem(KEY_NAME); localStorage.removeItem(KEY_NAME); } catch { /* ignore */ } },
    masked() { const k = this.get(); return k ? k.slice(0, 5) + '…' + k.slice(-4) : ''; }
  };

  async function call(path, init, timeoutMs = 95000, useKey = true) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const headers = { ...(init.headers || {}) };
    const k = keyStore.get();
    if (useKey && k) headers['X-User-Api-Key'] = k;
    // Signed in: the server can use the account for fair-use limits (and, if it requires it, to allow its AI key)
    const signedInToken = App.account?.signedIn?.() ? await App.account.token().catch(() => null) : null;
    if (signedInToken) headers.Authorization = 'Bearer ' + signedInToken;
    try {
      const r = await fetch(path, { ...init, headers, signal: ctl.signal });
      const data = await r.json().catch(() => ({ error: 'Unexpected response from the AI service.' }));
      if (!r.ok) throw new Error(data.error || 'AI request failed');
      return data;
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'The request timed out.' : e.message);
    } finally { clearTimeout(t); }
  }

  /** Runs one AI feature: checks the user's monthly cap, calls the server, records usage. */
  async function run(feature, path, init, extra = {}) {
    const limit = Number(App.ui.prefs.get('aiMonthlyLimit')) || 0;
    if (App.usage.overLimit(App.ui.store, limit)) throw new Error(`You have reached your monthly limit of ${limit} AI requests (Settings → Your AI usage).`);
    const data = await call(path, init);
    App.usage.record(App.ui.store, feature, data.usage, { ...extra, ownKey: !!keyStore.get() });
    ai.onUsage?.();
    return data;
  }
  const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const ai = {
    keyStore,
    available: false,
    serverRunning: false,
    serverConfigured: false,
    allowUserKeys: false,
    models: null,
    onUsage: null,
    async probe() {
      if (location.protocol === 'file:') { Object.assign(this, { available: false, serverRunning: false }); return this; }
      try {
        const d = await call('/api/status', {}, 3000, false);
        Object.assign(this, { serverRunning: true, serverConfigured: !!d.configured, allowUserKeys: !!d.allowUserKeys, models: d.models || null });
      } catch { Object.assign(this, { serverRunning: false, serverConfigured: false }); }
      this.available = this.serverRunning && (this.serverConfigured || (this.allowUserKeys && !!keyStore.get()));
      return this;
    },
    async verifyKey(key) {
      const r = await fetch('/api/verify-key', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Api-Key': key }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not check the key');
      return true;
    },
    coach(payload) { return run('coach', '/api/coach', json(payload)); },
    example(payload) { return run('example', '/api/example', json(payload)); },
    topics(payload) { return run('topics', '/api/topics', json(payload)); },
    rewrite(payload) { return run('rewrite', '/api/rewrite', json(payload)); },
    async transcribe(blob, seconds) {
      const fd = new FormData();
      fd.append('file', blob, 'speech.' + (blob.type.includes('mp4') ? 'm4a' : 'webm'));
      return (await run('transcribe', '/api/transcribe', { method: 'POST', body: fd }, { audioSeconds: seconds || 0 })).text || '';
    }
  };
  App.ai = ai;
})();
