/* Audience view: a full-screen 2D stage that opens by itself when a round starts on desktop and phones.
   It mirrors the live Play screen (prompt, clock, timing light, cues) and borrows the page's own
   audience element while open, so reactions keep working. The page itself keeps running the round. */
(function (root) {
  'use strict';
  const App = (root.App = root.App || {});
  const $ = (id) => document.getElementById(id);
  const visible = (el) => !!el && !el.closest('.hidden') && el.getClientRects().length > 0;
  const txt = (id) => ($(id)?.textContent || '').trim();
  const usable = (el) => el && !el.disabled && !el.classList.contains('hidden') && !el.closest('.hidden');
  const clean = (el, label) => label || el.textContent.trim().replace(/^[▶■↺✓🎲↻]\s*/u, '');
  const action = (id, label) => { const el = $(id); return usable(el) ? { el, label: clean(el, label) } : null; };
  const SIGNAL_TEXT = { prep: 'Preparing', neutral: 'Speaking', green: 'Green', amber: 'Amber', red: 'Red', idle: '' };

  let el = null, reopen = null, openFor = null, dismissed = false, wasRound = false, moved = [], lastKey = '';

  function route() {
    const r = (location.hash || '#/home').split('/');
    return { area: r[1] || 'home', tab: r[2] || 'play' };
  }
  function signalFrom(fill) {
    if (!fill) return 'idle';
    for (const c of ['red', 'amber', 'green', 'prep', 'neutral']) if (fill.classList.contains(c)) return c;
    return 'idle';
  }

  /** Which activity (if any) has a round in progress right now. */
  function activeRound() {
    const { area, tab } = route();
    if (tab !== 'play' || area === 'home' || area === 'settings') return null;
    if (area === 'impromptu') return usable($('finish')) && visible($('practice')) ? 'impromptu' : null;
    if (!visible($('drill-play'))) return null;
    return visible($('drill-run-view')) || visible($('drill-between-view')) ? 'drill' : null;
  }

  function readState(kind) {
    const s = { title: '', sub: '', buzz: '', prompt: '', extra: '', clock: '', label: '', status: '', cue: '', big: '', signal: 'idle', primary: null, secondary: null };
    if (kind === 'impromptu') {
      s.title = 'Impromptu Studio';
      s.sub = [txt('cat-chip'), txt('level-chip'), visible($('round-chip')) ? txt('round-chip') : ''].filter(Boolean).join(' · ');
      s.prompt = txt('topic'); s.clock = txt('clock'); s.status = txt('status'); s.label = txt('timing-label');
      s.cue = txt('live-cue') || txt('live-caption');
      s.signal = signalFrom($('timer-fill'));
      s.primary = action('finish', 'Finish');
      return s;
    }
    if (visible($('drill-run-view'))) {
      s.title = txt('drill-name'); s.sub = txt('drill-round-label');
      s.prompt = txt('drill-prompt'); s.extra = [txt('drill-stage-title'), txt('drill-extra')].filter(Boolean).join(' — ');
      s.clock = txt('drill-clock'); s.status = txt('drill-status'); s.label = txt('drill-timing-label');
      s.buzz = txt('drill-buzz'); s.cue = txt('drill-cue') || txt('drill-caption');
      s.signal = signalFrom($('drill-fill'));
      s.primary = action('drill-done', 'Done speaking'); s.secondary = action('drill-stop', 'Stop');
    } else {
      s.title = txt('drill-name'); s.sub = txt('between-label'); s.big = txt('between-points'); s.prompt = txt('between-headline'); s.extra = txt('between-next');
      s.primary = action('between-go'); s.secondary = action('between-end', 'End session');
    }
    return s;
  }

  function build() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'stage';
    el.className = 'stage-view';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Audience view');
    // Top: the hall (3D room or 2D audience). Bottom: the lectern top with everything you need, so the
    // panel never sits over a listener.
    el.innerHTML = `
      <div class="stage-hall">
        <div class="stage-3d"></div>
        <div class="stage-slot"></div>
        <div class="stage-big hidden"></div>
      </div>
      <div class="stage-desk">
        <div class="desk-inner">
          <div class="desk-head"><span class="stage-title"></span><span class="stage-chips"></span><span class="stage-buzz"></span></div>
          <div class="stage-prompt"></div>
          <div class="stage-extra"></div>
          <div class="desk-row">
            <span class="stage-clock"></span>
            <div class="desk-status"><div class="stage-label"></div><div class="stage-cue"></div><div class="stage-react"></div></div>
            <div class="desk-lights" aria-hidden="true"><i class="g"></i><i class="a"></i><i class="r"></i></div>
          </div>
          <div class="stage-actions">
            <button class="primary" id="stage-primary"></button>
            <button class="secondary" id="stage-secondary"></button>
            <button class="secondary" id="stage-exit" title="Return to the full page (Esc)">Show full page</button>
          </div>
        </div>
      </div>`;
    document.body.append(el);
    reopen = document.createElement('button');
    reopen.id = 'stage-reopen';
    reopen.className = 'primary hidden';
    reopen.textContent = '👥 Audience view';
    document.body.append(reopen);
    $('stage-primary').onclick = () => press('primary');
    $('stage-secondary').onclick = () => press('secondary');
    $('stage-exit').onclick = () => { dismissed = true; close(); };
    reopen.onclick = () => { dismissed = false; const k = activeRound(); if (k) open(k); };
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); dismissed = true; close(); } });
    addEventListener('resize', fit);
  }

  let current = null;
  function press(which) {
    const a = current && current[which];
    if (a) a.el.click();
    lastKey = ''; tick();
  }

  /* Borrow the page's audience (and its reaction line) while the view is open. */
  function borrow(kind) {
    // The 3D room reads its listeners' reactions from this same element, wherever it sits.
    const ids = kind === 'impromptu' ? ['audience-view', 'react-message'] : ['drill-audience-view', 'drill-react-message'];
    const slots = [el.querySelector('.stage-slot'), el.querySelector('.stage-react')];
    ids.forEach((id, i) => {
      const node = $(id); if (!node) return;
      const mark = document.createComment('stage:' + id);
      node.before(mark);
      slots[i].append(node);
      moved.push({ node, mark });
    });
  }
  function giveBack() {
    for (const { node, mark } of moved) { if (mark.parentNode) mark.replaceWith(node); }
    moved = [];
  }
  function fit() {
    if (!isOpen() || el.classList.contains('is3d')) return;
    const aud = el.querySelector('.stage-slot .audience');
    const slot = el.querySelector('.stage-slot');
    if (!aud || !slot) return;
    aud.style.zoom = '1';
    const w = aud.scrollWidth || 1, h = aud.offsetHeight || 1;
    const z = Math.max(1, Math.min(4, (slot.clientWidth - 8) / w, slot.clientHeight / h));
    aud.style.zoom = String(Math.round(z * 100) / 100);
  }

  function open(kind) {
    build();
    if (isOpen()) return;
    if (document.body.classList.contains('vr-open')) return; // a headset session shows its own stage
    openFor = kind; lastKey = '';
    borrow(kind);
    el.classList.add('open');
    document.body.classList.add('stage-open');
    reopen.classList.add('hidden');
    tick();
    requestAnimationFrame(fit);
    setTimeout(fit, 120);
    try { $('stage-primary').focus({ preventScroll: true }); } catch { /* old browsers */ }
    mount3D(kind);
  }
  /* Use the VR room with a fixed camera when this device can draw 3D; otherwise keep the 2D audience. */
  const can3D = () => { if (location.protocol === 'file:') return false; try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };
  let has3D = null, mod = null;
  function mount3D(kind) {
    if (has3D === null) has3D = can3D();
    if (!has3D || !App.vrModule) return;
    App.vrModule().then((m) => {
      mod = m;
      if (!isOpen() || openFor !== kind) return;
      if (m.mountFixed(App, el.querySelector('.stage-3d'))) el.classList.add('is3d');
    }).catch(() => { has3D = false; });
  }
  function close() {
    if (!el || !isOpen()) return;
    el.classList.remove('open', 'is3d');
    document.body.classList.remove('stage-open');
    if (mod) mod.unmountFixed();
    const aud = el.querySelector('.stage-slot .audience'); if (aud) aud.style.zoom = '';
    giveBack();
    openFor = null;
  }
  const isOpen = () => !!el && el.classList.contains('open');

  function draw(s) {
    const key = JSON.stringify([s.title, s.sub, s.buzz, s.prompt, s.extra, s.clock, s.label, s.status, s.cue, s.big, s.signal, s.primary?.label, s.secondary?.label]);
    if (key === lastKey) return;
    lastKey = key;
    const q = (c) => el.querySelector(c);
    q('.stage-title').textContent = s.title;
    q('.stage-chips').innerHTML = '';
    for (const chip of s.sub.split(' · ').filter(Boolean)) { const b = document.createElement('span'); b.textContent = chip; q('.stage-chips').append(b); }
    q('.stage-buzz').textContent = s.buzz;
    q('.stage-prompt').textContent = s.prompt;
    q('.stage-extra').textContent = s.extra;
    q('.stage-big').textContent = s.big;
    q('.stage-big').classList.toggle('hidden', !s.big);
    q('.stage-clock').textContent = s.clock;
    q('.desk-row').classList.toggle('no-clock', !s.clock);
    // The timing label often already starts with the status word ("Speaking · green 00:10 …"), so show it once.
    const label = s.label && s.status && s.label.startsWith(s.status) ? s.label : [s.status, s.label && s.label !== s.status ? s.label : ''].filter(Boolean).join(' · ');
    q('.stage-label').textContent = label || SIGNAL_TEXT[s.signal];
    q('.stage-cue').textContent = s.cue;
    for (const k of ['g', 'a', 'r']) q('.desk-lights .' + k).classList.toggle('on', s.signal === { g: 'green', a: 'amber', r: 'red' }[k]);
    el.dataset.signal = s.signal;
    const p = $('stage-primary'), sec = $('stage-secondary');
    p.textContent = s.primary ? s.primary.label : ''; p.classList.toggle('hidden', !s.primary);
    sec.textContent = s.secondary ? s.secondary.label : ''; sec.classList.toggle('hidden', !s.secondary);
    requestAnimationFrame(fit); // the desk may have grown or shrunk
  }

  function tick() {
    const kind = activeRound();
    const on = App.ui?.prefs?.get('autoStage') !== false;
    if (kind && !wasRound) dismissed = false;           // a new round starts fresh
    if (!kind) {
      if (isOpen()) close();
      dismissed = false;
      if (reopen) reopen.classList.add('hidden');
    } else {
      if (isOpen() && openFor !== kind) close();
      if (!isOpen() && on && !dismissed) open(kind);
      if (reopen) reopen.classList.toggle('hidden', isOpen() || document.body.classList.contains('vr-open'));
      if (isOpen()) { current = readState(kind); draw(current); }
    }
    wasRound = !!kind;
  }

  function init() {
    build();
    setInterval(tick, 150);
    // Fetch the 3D room early so the audience view opens straight into it.
    setTimeout(() => { if (can3D() && App.vrModule) App.vrModule().then((m) => (mod = m)).catch(() => {}); }, 1200);
    addEventListener('hashchange', () => setTimeout(tick, 0));
  }

  App.stage = { init, open: () => { const k = activeRound(); if (k) { dismissed = false; open(k); } }, close, isOpen,
    debug: () => ({ open: isOpen(), for: openFor, dismissed, prompt: el?.querySelector('.stage-prompt')?.textContent || '', clock: el?.querySelector('.stage-clock')?.textContent || '',
      primary: current?.primary?.label || null, secondary: current?.secondary?.label || null, signal: el?.dataset.signal || null,
      audienceInside: !!el?.querySelector('.stage-slot .audience'), is3d: !!el?.classList.contains('is3d'), canvas: !!el?.querySelector('.stage-3d canvas'), zoom: el?.querySelector('.stage-slot .audience')?.style.zoom || '' }) };
})(typeof window !== 'undefined' ? window : globalThis);
