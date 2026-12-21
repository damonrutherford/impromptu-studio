/* Accounts: sign in with Google or Microsoft (Apple when enabled), or with an email and password, using Supabase Auth.
   Talks to Supabase's documented REST endpoints directly (no SDK to load), using the PKCE flow for redirects.
   Signed-in users' progress (history, own questions, library edits, settings) syncs through one row per user
   in the `user_data` table, protected by row-level security (see SUPABASE-SETUP.md).
   Without accounts configured in config.js, this module does nothing and the app works exactly as before. */
'use strict';
(function () {
  const App = window.App;
  const { $, esc, toast, download } = App.ui;
  const C = App.config.accounts || {};
  const enabled = !!(C.supabaseUrl && C.supabaseAnonKey);
  const KEYS = { session: 'impromptu-auth-v1', pkce: 'impromptu-auth-pkce', back: 'impromptu-auth-return', base: 'impromptu-sync-base-v1', owner: 'impromptu-sync-owner', at: 'impromptu-sync-at' };
  const PROVIDERS = { google: 'Google', azure: 'Microsoft', apple: 'Apple' };
  const SYNCED_STORAGE = () => Object.values(App.sync.keys());
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } }
  };
  const json = (raw, fallback = null) => { try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } };
  const api_base = () => String(C.supabaseUrl).replace(/\/+$/, '');
  const pageUrl = (extra = '') => location.origin + location.pathname + extra;

  /* ---------- Supabase REST ---------- */
  const FRIENDLY = [
    [/invalid login credentials/i, 'That email and password don’t match. Try again, or use “Forgot password?”.'],
    [/already registered|already been registered|user already exists/i, 'There’s already an account with that email. Sign in instead.'],
    [/email not confirmed/i, 'Please confirm your email first: open the link we sent you.'],
    [/rate limit|too many/i, 'Too many attempts. Please wait a minute and try again.'],
    [/provider is not enabled|unsupported provider/i, 'That sign-in option isn’t switched on yet.'],
    [/failed to fetch|networkerror|load failed/i, 'Can’t reach the sign-in service. Check your connection.']
  ];
  const friendly = (msg) => (FRIENDLY.find(([re]) => re.test(msg)) || [null, msg])[1];
  async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
    let r;
    try {
      r = await fetch(api_base() + path, {
        method,
        headers: { apikey: C.supabaseAnonKey, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) { const err = new Error(friendly(e.message || 'Failed to fetch')); err.offline = true; throw err; }
    const text = await r.text();
    const data = json(text, null);
    if (!r.ok) {
      const msg = (data && (data.msg || data.error_description || data.message || data.error)) || `Request failed (${r.status})`;
      const err = new Error(friendly(String(msg))); err.status = r.status; throw err;
    }
    return data;
  }

  /* ---------- Session ---------- */
  let session = enabled ? json(ls.get(KEYS.session)) : null;
  let refreshing = null, refreshTimer = null;
  const listeners = [];
  const emit = () => { listeners.forEach((fn) => fn()); renderButton(); if (dialog?.open) renderDialog(); };
  const fromToken = (d) => ({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600), user: d.user });
  function save(s) {
    session = s;
    if (s) ls.set(KEYS.session, JSON.stringify(s)); else ls.del(KEYS.session);
    scheduleRefresh(); emit();
  }
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (!session) return;
    const ms = Math.max(5_000, (session.expires_at - 120) * 1000 - Date.now());
    refreshTimer = setTimeout(() => refresh(), Math.min(ms, 2_000_000_000));
  }
  function refresh() {
    if (!session) return Promise.resolve(null);
    if (!refreshing) {
      refreshing = api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
        .then((d) => { save(fromToken(d)); return session.access_token; })
        .catch((e) => {
          if (e.status === 400 || e.status === 401 || e.status === 403) { forget(); toast('You were signed out. Please sign in again.'); }
          return null; // offline: keep the session and try again later
        })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }
  /** A current access token (refreshed when close to expiry), or null when signed out. */
  async function token() {
    if (!session) return null;
    if (session.expires_at - 60 < Date.now() / 1000) await refresh();
    return session ? session.access_token : null;
  }
  const user = () => session?.user || null;
  const uid = () => user()?.id || null;
  function displayName() {
    const u = user(); if (!u) return '';
    const m = u.user_metadata || {};
    return m.full_name || m.name || (u.email ? u.email.split('@')[0] : 'You');
  }
  const initials = () => displayName().split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '🙂';
  function providerLabel() {
    const p = user()?.app_metadata?.provider;
    return p === 'email' ? 'email and password' : PROVIDERS[p] || p || 'email';
  }

  /* ---------- PKCE (redirect sign-ins, confirmation and reset links) ---------- */
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function challenge() {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    ls.set(KEYS.pkce, verifier);
    ls.set(KEYS.back, location.hash || '#/home');
    return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  }

  async function signInWith(provider) {
    const q = new URLSearchParams({ provider, redirect_to: pageUrl(), code_challenge: await challenge(), code_challenge_method: 's256' });
    if (provider === 'azure') q.set('scopes', 'email openid profile');
    location.assign(api_base() + '/auth/v1/authorize?' + q);
  }
  async function signIn(email, password) {
    const d = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
    save(fromToken(d)); afterSignIn();
  }
  /** Returns 'in' (signed straight in) or 'confirm' (check your email). */
  async function signUp(name, email, password) {
    const d = await api('/auth/v1/signup?redirect_to=' + encodeURIComponent(pageUrl()), {
      method: 'POST', body: { email, password, data: { full_name: name }, code_challenge: await challenge(), code_challenge_method: 's256' }
    });
    if (d && d.access_token) { save(fromToken(d)); afterSignIn(); return 'in'; }
    return 'confirm';
  }
  async function sendReset(email) {
    await api('/auth/v1/recover?redirect_to=' + encodeURIComponent(pageUrl('?reset=1')), { method: 'POST', body: { email, code_challenge: await challenge(), code_challenge_method: 's256' } });
  }
  async function setPassword(password) {
    const u = await api('/auth/v1/user', { method: 'PUT', token: await token(), body: { password } });
    if (u && u.id && session) save({ ...session, user: u });
  }

  /** Coming back from Google/Microsoft, a confirmation email or a reset email: ?code=… (or an error). */
  function readReturn() {
    if (!enabled) return null;
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.startsWith('#/') ? '' : location.hash.slice(1));
    const code = q.get('code');
    const error = q.get('error_description') || h.get('error_description') || q.get('error') || h.get('error');
    if (!code && !error) return null;
    const back = ls.get(KEYS.back) || '#/home';
    ls.del(KEYS.back);
    // Tidy the address bar straight away (before the app reads the route), keeping where the user was
    window.history.replaceState(null, '', location.pathname + (back.startsWith('#/') ? back : '#/home'));
    return { code, error: error && error.replace(/\+/g, ' '), reset: q.get('reset') === '1' };
  }
  const pendingReturn = readReturn();
  async function finishReturn(r) {
    if (r.error) { openDialog('signin', { error: friendly(r.error) }); return; }
    const verifier = ls.get(KEYS.pkce);
    if (!verifier) { openDialog('signin', { note: 'Your email is confirmed. Please sign in.' }); return; }
    try {
      const d = await api('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: r.code, code_verifier: verifier } });
      ls.del(KEYS.pkce);
      save(fromToken(d));
      afterSignIn();
      if (r.reset) openDialog('password', { note: 'Choose a new password for your account.' });
      else toast('Signed in as ' + displayName());
    } catch (e) {
      openDialog('signin', { error: e.status ? 'That link has expired or was already used. Please sign in again.' : e.message });
    }
  }

  async function signOut({ quiet = false } = {}) {
    if (session) { await syncNow().catch(() => {}); }
    const t = session?.access_token;
    if (t) api('/auth/v1/logout', { method: 'POST', token: t }).catch(() => {});
    forget();
    if (!quiet) toast('Signed out. Your progress is safe in your account.');
  }
  /** Sign out locally and remove the account's progress from this device (so the next person starts fresh). */
  function forget() {
    const hadOwner = !!ls.get(KEYS.owner);
    clearTimeout(syncTimer);
    if (hadOwner) {
      const k = App.sync.keys();
      [k.history, k.topics, k.libraries].forEach(ls.del);
    }
    [KEYS.base, KEYS.owner, KEYS.at, KEYS.pkce].forEach(ls.del);
    syncState = { state: 'idle', message: '' };
    save(null);
    if (hadOwner) App.onSynced?.();
  }
  async function deleteAccount() {
    await api('/rest/v1/rpc/delete_my_account', { method: 'POST', token: await token(), body: {} });
    forget();
    toast('Your account and its synced data have been deleted.');
  }

  /* ---------- Sync ---------- */
  let syncState = { state: 'idle', message: '' };
  let syncing = null, again = false, syncTimer = null, applying = false;
  const setSync = (state, message = '') => { syncState = { state, message }; emit(); };
  function scheduleSync(ms = 4000) {
    if (!session) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncNow().catch(() => {}), ms);
  }
  async function pull(t) {
    const rows = await api('/rest/v1/user_data?select=data&user_id=eq.' + encodeURIComponent(uid()), { token: t });
    return Array.isArray(rows) && rows[0] ? rows[0].data : null;
  }
  async function push(t, data) {
    await api('/rest/v1/user_data?on_conflict=user_id', {
      method: 'POST', token: t, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: { user_id: uid(), data, updated_at: new Date().toISOString() }
    });
  }
  /** Pull the account copy, merge with this device, save both. Safe to call any time. */
  function syncNow() {
    if (!session) return Promise.resolve(false);
    if (syncing) { again = true; return syncing; }
    syncing = (async () => {
      setSync('syncing');
      try {
        const t = await token();
        if (!t) return false;
        const S = App.sync;
        const sameOwner = ls.get(KEYS.owner) === uid();
        // A different account's progress left on this device is never mixed into this account
        const foreign = !!ls.get(KEYS.owner) && !sameOwner;
        const base = sameOwner ? json(ls.get(KEYS.base), S.empty()) : S.empty();
        const local = foreign ? S.empty() : S.snapshot(localStorage);
        const remoteRaw = await pull(t);
        const remote = remoteRaw ? S.normal(remoteRaw) : S.empty();
        const merged = S.merge(base, local, remote);
        // Something was saved on this device while we were talking to the server: start again rather than overwrite it
        if (!foreign && !S.equal(S.snapshot(localStorage), local)) { again = true; return false; }
        if (foreign || !S.equal(merged, local)) {
          applying = true;
          try { S.apply(localStorage, merged); App.ui.prefs.reload(); } finally { applying = false; }
          App.onSynced?.();
        }
        if (!remoteRaw || !S.equal(merged, remote)) await push(t, merged);
        ls.set(KEYS.base, JSON.stringify(merged));
        ls.set(KEYS.owner, uid());
        ls.set(KEYS.at, String(Date.now()));
        setSync('synced');
        return true;
      } catch (e) {
        setSync(e.offline || navigator.onLine === false ? 'offline' : 'error', e.message);
        return false;
      } finally {
        syncing = null;
        if (again) { again = false; scheduleSync(1500); }
      }
    })();
    return syncing;
  }
  function afterSignIn() { syncNow().then((ok) => { if (ok && dialog?.open && view === 'account') renderDialog(); }); }

  // Local changes to synced data → sync a few seconds later (batched)
  App.ui.store.onWrite((k) => { if (!applying && session && SYNCED_STORAGE().includes(k)) scheduleSync(); });
  App.ui.prefs.onChange((name) => { if (!applying && session && name !== '*' && !App.sync.DEVICE_PREFS.includes(name)) scheduleSync(); });

  /* ---------- Header button ---------- */
  const button = $('account-btn');
  function syncText() {
    const at = Number(ls.get(KEYS.at)) || 0;
    const ago = !at ? '' : Date.now() - at < 60_000 ? 'just now' : Date.now() - at < 3_600_000 ? Math.round((Date.now() - at) / 60_000) + ' min ago' : new Date(at).toLocaleString();
    switch (syncState.state) {
      case 'syncing': return { cls: 'busy', text: 'Syncing…' };
      case 'offline': return { cls: 'warn', text: 'Offline: your progress will sync when you’re back online' };
      case 'error': return { cls: 'bad', text: 'Couldn’t sync: ' + syncState.message };
      default: return at ? { cls: 'ok', text: 'Progress synced ' + ago } : { cls: 'busy', text: 'Not synced yet' };
    }
  }
  function renderButton() {
    if (!button) return;
    button.classList.toggle('hidden', !enabled);
    if (!enabled) return;
    if (!session) {
      button.className = 'account-btn signed-out';
      button.innerHTML = 'Sign in';
      button.title = 'Sign in to save your progress across devices';
      button.setAttribute('aria-label', 'Sign in');
    } else {
      const s = syncText();
      button.className = 'account-btn signed-in';
      button.innerHTML = `<span class="avatar" aria-hidden="true">${esc(initials())}</span><span class="sync-dot ${s.cls}" aria-hidden="true"></span>`;
      button.title = `${displayName()} · ${s.text}`;
      button.setAttribute('aria-label', `Account: ${displayName()}. ${s.text}`);
    }
  }

  /* ---------- Account panel ---------- */
  const dialog = $('account-dialog');
  const body = $('account-body');
  let view = 'signin', tab = 'signin', notice = null, confirmDelete = false, lastDrawn = '';
  function openDialog(v, msg = null) {
    if (!enabled || !dialog) return;
    view = v || (session ? 'account' : 'signin');
    notice = msg; confirmDelete = false;
    renderDialog();
    if (!dialog.open) { lastDrawn = ''; body.innerHTML = ''; renderDialog(); dialog.showModal(); }
  }
  const close = () => dialog.open && dialog.close();
  const noticeInner = () => (notice?.error ? `<p class="acct-msg bad" role="alert">${esc(notice.error)}</p>` : notice?.note ? `<p class="acct-msg ok" role="status">${esc(notice.note)}</p>` : '');
  const noticeHTML = () => `<div class="acct-notice" aria-live="polite">${noticeInner()}</div>`;
  /** Show a message without redrawing the form (so nothing the person is typing is disturbed). */
  function showNotice(n) {
    notice = n;
    const el = body.querySelector('.acct-notice');
    if (el) el.innerHTML = noticeInner(); else renderDialog();
  }
  const field = (id, label, type, extra = '') => `<label class="acct-field"><span>${label}</span><input id="${id}" type="${type}" ${extra}></label>`;

  function renderDialog() {
    if (session && (view === 'signin' || view === 'forgot' || view === 'confirm')) view = 'account';
    if (!session && (view === 'account' || view === 'password')) view = 'signin';
    let h = '';
    if (view === 'signin') {
      const providers = (C.providers || []).filter((p) => PROVIDERS[p]);
      h = `<h2 id="account-title">${tab === 'create' ? 'Create your account' : 'Sign in'}</h2>
        <p class="muted">Save your practice history, streaks and settings, and pick up where you left off on any device. You can keep practising without an account.</p>
        ${noticeHTML()}
        ${providers.length ? `<div class="acct-providers">${providers.map((p) => `<button type="button" class="secondary acct-provider" data-provider="${p}">Continue with ${PROVIDERS[p]}</button>`).join('')}</div>
        <div class="acct-or"><span>or use your email</span></div>` : ''}
        <div class="acct-tabs" role="tablist">
          <button type="button" role="tab" data-tab="signin" aria-selected="${tab === 'signin'}">Sign in</button>
          <button type="button" role="tab" data-tab="create" aria-selected="${tab === 'create'}">Create account</button>
        </div>
        <form id="acct-form" class="acct-form" novalidate>
          ${tab === 'create' ? field('acct-name', 'Your name', 'text', 'autocomplete="name" maxlength="60"') : ''}
          ${field('acct-email', 'Email', 'email', 'autocomplete="email" required')}
          ${field('acct-password', tab === 'create' ? 'Password (at least 8 characters)' : 'Password', 'password', `autocomplete="${tab === 'create' ? 'new-password' : 'current-password'}" required minlength="${tab === 'create' ? 8 : 1}"`)}
          <button class="primary" type="submit">${tab === 'create' ? 'Create account' : 'Sign in'}</button>
          ${tab === 'signin' ? '<button type="button" class="link-button" data-view="forgot">Forgot password?</button>' : '<p class="tiny muted">We’ll email you a link to confirm your address.</p>'}
        </form>
        <p class="tiny muted acct-legal">We only keep what’s needed to sync your progress. <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a></p>`;
    } else if (view === 'forgot') {
      h = `<h2 id="account-title">Reset your password</h2>
        <p class="muted">Enter your email and we’ll send you a link to choose a new password. Open it in this browser.</p>${noticeHTML()}
        <form id="acct-form" class="acct-form" novalidate>${field('acct-email', 'Email', 'email', 'autocomplete="email" required')}
          <button class="primary" type="submit">Send reset link</button>
          <button type="button" class="link-button" data-view="signin">Back to sign in</button></form>`;
    } else if (view === 'confirm') {
      h = `<h2 id="account-title">Check your email</h2>${noticeHTML()}
        <p>We’ve sent a link to <b>${esc(notice?.email || 'your email')}</b>. Open it <b>in this browser</b> to finish ${notice?.reset ? 'resetting your password' : 'creating your account'}.</p>
        <p class="muted tiny">Nothing there? Check your spam folder, or try again in a minute.</p>
        <button type="button" class="secondary" data-view="signin">Back to sign in</button>`;
    } else if (view === 'password') {
      h = `<h2 id="account-title">Choose a new password</h2>${noticeHTML()}
        <form id="acct-form" class="acct-form" novalidate>
          ${field('acct-password', 'New password (at least 8 characters)', 'password', 'autocomplete="new-password" required minlength="8"')}
          ${field('acct-password2', 'Type it again', 'password', 'autocomplete="new-password" required minlength="8"')}
          <button class="primary" type="submit">Save password</button>
          <button type="button" class="link-button" data-view="account">Cancel</button></form>`;
    } else {
      const u = user() || {}, s = syncText(), c = App.sync.counts(App.sync.snapshot(localStorage));
      h = `<div class="acct-head"><span class="avatar big" aria-hidden="true">${esc(initials())}</span>
          <div><h2 id="account-title">${esc(displayName())}</h2><div class="muted tiny">${esc(u.email || '')} · signed in with ${esc(providerLabel())}</div></div></div>
        ${noticeHTML()}
        <div class="acct-sync"><span class="sync-dot ${s.cls}" aria-hidden="true"></span><span>${esc(s.text)}</span>
          <button type="button" class="secondary small" data-act="sync" ${syncState.state === 'syncing' ? 'disabled' : ''}>Sync now</button></div>
        <p class="muted tiny">In your account: ${c.history} practice result${c.history === 1 ? '' : 's'}, ${c.topics} question${c.topics === 1 ? '' : 's'} of your own, ${c.libraryItems} library change${c.libraryItems === 1 ? '' : 's'} and your settings. Your personal AI key is never uploaded.</p>
        <div class="acct-actions">
          <button type="button" class="secondary" data-act="export">Download my data</button>
          ${u.app_metadata?.provider === 'email' ? '<button type="button" class="secondary" data-view="password">Change password</button>' : ''}
          <button type="button" class="primary" data-act="signout">Sign out</button>
        </div>
        <details class="acct-danger"${confirmDelete ? ' open' : ''}><summary>Delete account</summary>
          <p class="tiny">This permanently deletes your account and the progress saved in it. Progress on this device is removed too. This can’t be undone.</p>
          ${confirmDelete ? '<button type="button" class="danger" data-act="delete-yes">Yes, delete my account forever</button> <button type="button" class="secondary" data-act="delete-no">Keep my account</button>'
            : '<button type="button" class="danger" data-act="delete">Delete my account…</button>'}
        </details>`;
    }
    // Keep what the person typed when the same form is redrawn (e.g. to show a message)
    const typed = {};
    if (lastDrawn === view + tab) body.querySelectorAll('input').forEach((i) => { typed[i.id] = i.value; });
    lastDrawn = view + tab;
    body.innerHTML = h;
    body.querySelectorAll('input').forEach((i) => { if (typed[i.id]) i.value = typed[i.id]; });
    const first = [...body.querySelectorAll('input')].find((i) => !i.value) || body.querySelector('input');
    if (first && !body.contains(document.activeElement)) first.focus();
  }

  async function busy(btn, fn) {
    const label = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = 'Please wait…'; }
    try { await fn(); } catch (e) { showNotice({ error: e.message }); }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
  }

  if (enabled && dialog) {
    $('account-close').onclick = close;
    dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); }); // click outside the card
    button.onclick = () => openDialog();
    body.addEventListener('click', (e) => {
      const p = e.target.closest('[data-provider]');
      if (p) { busy(p, () => signInWith(p.dataset.provider)); return; }
      const t = e.target.closest('[data-tab]');
      if (t) { tab = t.dataset.tab; notice = null; renderDialog(); return; }
      const v = e.target.closest('[data-view]');
      if (v) { view = v.dataset.view; notice = null; renderDialog(); return; }
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'sync') busy(a, async () => { await syncNow(); notice = syncState.state === 'synced' ? { note: 'All synced.' } : null; renderDialog(); });
      if (act === 'export') download(`impromptu-studio-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exported: new Date().toISOString(), account: user()?.email || null, ...App.sync.snapshot(localStorage) }, null, 2), 'application/json');
      if (act === 'signout') busy(a, async () => { await signOut(); close(); });
      if (act === 'delete') { confirmDelete = true; renderDialog(); }
      if (act === 'delete-no') { confirmDelete = false; renderDialog(); }
      if (act === 'delete-yes') busy(a, async () => { await deleteAccount(); close(); });
    });
    body.addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      const val = (id) => ($(id) ? $(id).value.trim() : '');
      const email = val('acct-email'), pw = $('acct-password') ? $('acct-password').value : '';
      const bad = (msg) => showNotice({ error: msg });
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (view === 'signin') {
        if (!emailOk) return bad('Please enter a valid email address.');
        if (tab === 'create' && pw.length < 8) return bad('Please use a password of at least 8 characters.');
        if (!pw) return bad('Please enter your password.');
        busy(btn, async () => {
          if (tab === 'signin') { await signIn(email, pw); close(); toast('Signed in as ' + displayName()); return; }
          const r = await signUp(val('acct-name'), email, pw);
          if (r === 'in') { close(); toast('Welcome, ' + displayName() + '! Your progress now saves to your account.'); }
          else { view = 'confirm'; notice = { email }; renderDialog(); }
        });
      } else if (view === 'forgot') {
        if (!emailOk) return bad('Please enter a valid email address.');
        busy(btn, async () => { await sendReset(email); view = 'confirm'; notice = { email, reset: true }; renderDialog(); });
      } else if (view === 'password') {
        if (pw.length < 8) return bad('Please use a password of at least 8 characters.');
        if (pw !== $('acct-password2').value) return bad('Those passwords don’t match.');
        busy(btn, async () => { await setPassword(pw); view = 'account'; notice = { note: 'Password saved.' }; renderDialog(); });
      }
    });
    // Another tab signed in or out
    window.addEventListener('storage', (e) => { if (e.key === KEYS.session) { session = json(e.newValue); scheduleRefresh(); emit(); } });
    // Catch up when the app comes back to the foreground or back online; save before it goes to the background
    document.addEventListener('visibilitychange', () => {
      if (!session) return;
      if (document.visibilityState === 'hidden') { if (syncTimer) { clearTimeout(syncTimer); syncNow().catch(() => {}); } }
      else if (Date.now() - (Number(ls.get(KEYS.at)) || 0) > 60_000) syncNow().catch(() => {});
    });
    window.addEventListener('online', () => session && syncNow().catch(() => {}));
    setInterval(() => { if (session && !dialog.open) renderButton(); }, 60_000); // keep "synced x min ago" fresh
  }

  renderButton();
  if (enabled) {
    if (pendingReturn) finishReturn(pendingReturn);
    else if (session) { scheduleRefresh(); syncNow().catch(() => {}); }
  }

  App.account = { enabled, open: openDialog, token, user, signedIn: () => !!session, syncNow, signOut, onChange: (fn) => listeners.push(fn), state: () => ({ ...syncState }) };
})();
