/* Theatre view: on computers and phones, every Play screen opens straight into the theatre. The audience
   fills the screen and the information board (the lectern top) is anchored to the bottom, laid out like a
   club timing board: question, clock, status, three timing lights, a row of settings and the actions.
   The page's own engines keep running everything; this file reads their state into one board model that
   the 3D board (js/vr.js), the VR lectern and the 2D fallback all draw from, and presses the page's own
   buttons and selects when you use the board. */
(function (root) {
  'use strict';
  const App = (root.App = root.App || {});
  const $ = (id) => document.getElementById(id);
  const visible = (el) => !!el && !el.closest('.hidden') && el.getClientRects().length > 0;
  const txt = (id) => ($(id)?.textContent || '').trim();
  const usable = (el) => !!el && !el.disabled && !el.classList.contains('hidden') && !el.closest('.hidden');
  const clean = (s) => String(s || '').trim().replace(/^[▶■↺✓🎲↻→]\s*/u, '').replace(/\s*→$/u, '');
  const SIGNAL_TEXT = { prep: 'Preparing', neutral: 'Speaking', green: 'Green', amber: 'Orange', red: 'Red', idle: '' };
  const COLOURS = { go: ['#57ca9c', '#08251b'], start: ['#36578a', '#ffffff'], stop: ['#a8503f', '#ffffff'], plain: ['#3b4a63', '#ffffff'] };

  let el = null, reopen = null, openFor = null, dismissed = false, lastRoute = '', moved = [], lastKey = '', current = null;

  function route() {
    const r = (location.hash || '#/home').split('/');
    return { area: r[1] || 'home', tab: r[2] || 'play' };
  }
  function signalFrom(fill) {
    if (!fill) return 'idle';
    for (const c of ['red', 'amber', 'green', 'prep', 'neutral']) if (fill.classList.contains(c)) return c;
    return 'idle';
  }
  /** Which Play screen (if any) is showing: 'impromptu', 'drill' or null. */
  function playScreen() {
    const { area, tab } = route();
    if (tab !== 'play' || area === 'home' || area === 'settings') return null;
    if (area === 'impromptu') return visible($('practice')) ? 'impromptu' : null;
    return visible($('drill-play')) ? 'drill' : null;
  }

  /* ---------- The board model ---------- */
  function act(id, label, el, enabled, colour) {
    const [bg, ink] = COLOURS[colour] || COLOURS.plain;
    return { id, label, el, enabled: !!(enabled && el), bg, ink };
  }
  function cellFromSelect(sel, label, enabled) {
    if (!sel || !sel.options.length) return null;
    const opt = sel.options[sel.selectedIndex] || sel.options[0];
    const tidy = (t) => t.replace(/\s+audience$/i, '').trim();
    const choose = (i) => { sel.selectedIndex = i; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); };
    const n = sel.options.length;
    return { id: sel.id || sel.dataset.setup || label, label, value: tidy(opt.text), enabled: enabled && !sel.disabled,
      options: [...sel.options].map((o) => tidy(o.text)), index: sel.selectedIndex, choose,
      step: (d) => choose((sel.selectedIndex + d + n) % n) };
  }
  const labelOf = (sel) => (sel.closest('label')?.querySelector('.label')?.textContent || sel.getAttribute('aria-label') || '').trim();
  function statusLine(status, label) {
    // The timing label often already starts with the status word ("Speaking · green 00:10 …"), so show it once.
    if (label && status && label.startsWith(status)) return label;
    return [status, label && label !== status ? label : ''].filter(Boolean).join(' · ');
  }

  function model() {
    const m = { kind: playScreen(), title: '', chips: [], prompt: '', extra: '', big: '', clock: '', signal: 'idle', status: '', cue: '', buzz: '',
      settings: [], actions: [], primary: null, secondary: null, audienceEl: null, running: false };
    if (!m.kind) { m.title = 'Impromptu Studio'; m.prompt = 'Open an activity to practise.'; return m; }
    if (m.kind === 'impromptu') {
      m.audienceEl = $('audience-view'); m.title = 'Impromptu Studio';
      m.running = usable($('finish'));
      const result = visible($('result-panel')) && !m.running;
      m.chips = [txt('cat-chip'), txt('level-chip'), visible($('round-chip')) ? txt('round-chip') : ''].filter(Boolean);
      m.prompt = txt('topic');
      m.clock = txt('clock');
      m.signal = m.running ? signalFrom($('timer-fill')) : 'idle';
      m.status = statusLine(txt('status'), txt('timing-label')) || SIGNAL_TEXT[m.signal];
      m.cue = txt('live-cue') || txt('live-caption');
      if (result) {
        const v = (id) => $(id)?.querySelector('strong')?.textContent || '—';
        const conf = $('confidence-meter')?.querySelector('.confidence-score')?.firstChild?.textContent;
        m.extra = (conf ? `Confidence ${conf}/100 · ` : '') + `First word ${v('m-first')} · Pauses ${v('m-pauses')} · Time ${v('m-time')}`;
        m.cue = 'Recording, grades and AI feedback: ⚙ Settings';
      }
      m.settings = [['category', 'Category'], ['difficulty', 'Difficulty'], ['duration', 'Speaking time'], ['prep', 'Preparation'], ['imp-audience-size', 'Audience']]
        .map(([id, label]) => cellFromSelect($(id), label, !m.running)).filter(Boolean);
      const go = result ? (usable($('next-round')) ? $('next-round') : $('retry')) : $('start');
      m.actions = [
        act('new', '↻  New question', $('new'), usable($('new')) && !m.running, 'go'),
        act('start', '▶  ' + (clean(go?.textContent) || 'Start'), go, usable(go) && !m.running, 'start'),
        act('finish', '■  Finish', $('finish'), m.running, 'stop'),
      ];
      m.primary = m.running ? m.actions[2] : m.actions[1].enabled ? m.actions[1] : m.actions[0];
      m.secondary = m.running ? null : m.actions[0];
      return withPopup(m);
    }
    // Drills (including Roulette and its Impromptu rounds)
    m.audienceEl = $('drill-audience-view');
    m.title = txt('drill-name') || txt('area-title');
    const intro = !visible($('drill-run-view')) && !visible($('drill-between-view')) && !visible($('drill-result-view'));
    if (visible($('drill-run-view'))) {
      m.running = true;
      m.chips = [txt('drill-round-label')].filter(Boolean);
      m.prompt = txt('drill-prompt'); m.extra = [txt('drill-stage-title'), txt('drill-extra')].filter(Boolean).join(' — ');
      m.clock = txt('drill-clock'); m.signal = signalFrom($('drill-fill'));
      m.status = statusLine(txt('drill-status'), txt('drill-timing-label')) || SIGNAL_TEXT[m.signal];
      m.buzz = txt('drill-buzz'); m.cue = txt('drill-cue') || txt('drill-caption');
      m.actions = [act('done', '✓  Done speaking', $('drill-done'), usable($('drill-done')), 'go'), act('stop', '■  Stop', $('drill-stop'), usable($('drill-stop')), 'stop')].filter((a) => a.el && !a.el.classList.contains('hidden'));
      m.primary = m.actions.find((a) => a.id === 'done' && a.enabled) || null;
      m.secondary = m.actions.find((a) => a.id === 'stop') || null;
    } else if (visible($('drill-between-view'))) {
      m.chips = [txt('between-label')].filter(Boolean); m.big = txt('between-points'); m.prompt = txt('between-headline'); m.extra = txt('between-next');
      m.actions = [act('go', '▶  ' + (clean(txt('between-go')) || 'Next round'), $('between-go'), usable($('between-go')), 'go'), act('end', '■  End session', $('between-end'), usable($('between-end')), 'stop')];
      [m.primary, m.secondary] = m.actions;
    } else if (visible($('drill-result-view'))) {
      m.chips = [txt('drill-result-name')].filter(Boolean); m.big = txt('drill-points'); m.prompt = txt('drill-headline');
      m.extra = [txt('drill-points-label'), txt('drill-confidence')].filter(Boolean).join(' · ');
      m.cue = 'Recording, grades and AI feedback: ⚙ Settings';
      m.actions = [act('again', '↻  Play again', $('drill-again'), usable($('drill-again')), 'go'), act('back', 'Back to start', $('drill-back'), usable($('drill-back')), 'plain')];
      [m.primary, m.secondary] = m.actions;
    } else {
      const landed = visible($('roulette-landed'));
      m.chips = ['Ready'];
      m.prompt = landed ? `Landed on ${txt('roulette-landed').split('\n')[0]}` : txt('drill-intro-summary');
      const play = landed ? $('landed-play') : $('drill-start');
      m.actions = [act('play', '▶  ' + (clean(play?.textContent) || 'Play'), play, usable(play), 'go')];
      m.primary = m.actions[0];
    }
    // Settings row: Roulette mode, the drill's set-up choices and the audience
    if (visible($('roulette-modes'))) {
      const btns = [...document.querySelectorAll('#roulette-modes [data-mode]')];
      const on = btns.find((b) => b.getAttribute('aria-checked') === 'true') || btns[0];
      const name = (b) => b.querySelector('b')?.textContent || b.textContent.trim();
      if (on) m.settings.push({ id: 'roulette-mode', label: 'Mode', value: name(on), enabled: intro, options: btns.map(name), index: btns.indexOf(on),
        choose: (i) => btns[i].click(), step: (d) => btns[(btns.indexOf(on) + d + btns.length) % btns.length].click() });
    }
    for (const sel of document.querySelectorAll('#drill-setup-form select')) { const c = cellFromSelect(sel, labelOf(sel), intro); if (c) m.settings.push(c); }
    m.settings = m.settings.slice(0, 4);
    const aud = cellFromSelect($('drill-audience-select'), 'Audience', intro); if (aud) m.settings.push(aud);
    return withPopup(m);
  }

  /* Option pop-up: tapping a category opens its options (shared by every board: flat screen, VR and 2D). */
  let popupFor = null;
  function withPopup(m) {
    const c = popupFor && m.settings.find((x) => x.id === popupFor);
    if (popupFor && !(c && c.enabled)) popupFor = null; // e.g. you started speaking
    if (c && c.enabled) m.popup = { id: c.id, label: c.label, options: c.options, index: c.index };
    return m;
  }
  /**
   * Press a board region: an action 'a:<id>'; a setting 's:<id>' (opens its pop-up), 's:<id>:prev' / 's:<id>:next'
   * (quick arrows); a pop-up option 'o:<n>' or 'o:cancel'; 'settings'; 'vr'.
   */
  function press(id) {
    const m = model();
    if (id.startsWith('a:')) { const a = m.actions.find((x) => 'a:' + x.id === id); if (a?.enabled) { popupFor = null; a.el.click(); } }
    else if (id === 'settings') { popupFor = null; dismissed = true; close(); }
    else if (id === 'vr') { $('vr-enter')?.click(); }
    else if (id.startsWith('s:')) {
      const [cellId, dir] = id.slice(2).split(':');
      const c = m.settings.find((x) => x.id === cellId);
      if (c?.enabled) { if (dir === 'prev') c.step(-1); else if (dir === 'next') c.step(1); else popupFor = popupFor === cellId ? null : cellId; }
    } else if (id === 'o:cancel') popupFor = null;
    else if (id.startsWith('o:')) {
      const c = m.popup && m.settings.find((x) => x.id === m.popup.id), i = Number(id.slice(2));
      if (c && Number.isInteger(i) && i >= 0 && i < c.options.length) c.choose(i);
      popupFor = null;
    }
    lastKey = ''; setTimeout(tick, 0);
  }

  /* ---------- The view ---------- */
  function build() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'stage';
    el.className = 'stage-view';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Theatre view');
    // The hall fills the screen; the board (2D version) is anchored to the bottom. With 3D on, the board is
    // drawn in the scene instead and this one is kept off-screen for keyboards and screen readers.
    el.innerHTML = `
      <div class="stage-hall">
        <div class="stage-3d"></div>
        <div class="stage-slot"></div>
        <button class="stage-vr" id="stage-vr" type="button"></button>
      </div>
      <div class="stage-desk">
        <div class="desk-inner">
          <div class="desk-head"><span class="stage-title"></span><span class="stage-chips"></span><span class="stage-buzz"></span></div>
          <div class="stage-big hidden"></div>
          <div class="stage-prompt" aria-live="polite"></div>
          <div class="stage-extra"></div>
          <div class="desk-row">
            <span class="stage-clock"></span>
            <div class="desk-lights" aria-hidden="true"><i class="g"></i><i class="a"></i><i class="r"></i></div>
          </div>
          <div class="desk-status"><div class="stage-label"></div><div class="stage-cue"></div><div class="stage-react"></div></div>
          <div class="desk-cells"></div>
          <div class="stage-actions"></div>
        </div>
      </div>
      <div class="stage-popup hidden" id="stage-popup" role="dialog" aria-modal="true" aria-labelledby="stage-popup-title">
        <div class="popup-card"><h3 id="stage-popup-title"></h3><div class="popup-options"></div><button type="button" class="popup-cancel" data-id="o:cancel">Cancel</button></div>
      </div>
      <button class="stage-corner" id="stage-exit" type="button" title="Set-up, structures, library, progress and full results (Esc)">⚙ Settings</button>`;
    document.body.append(el);
    reopen = document.createElement('button');
    reopen.id = 'stage-reopen';
    reopen.className = 'primary hidden';
    reopen.textContent = '👥 Audience';
    reopen.title = 'Back to the theatre and your audience';
    document.body.append(reopen);
    $('stage-exit').onclick = () => press('settings');
    $('stage-vr').onclick = () => press('vr');
    el.querySelector('.desk-cells').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) press(b.dataset.id); };
    $('stage-popup').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) press(b.dataset.id); else if (e.target.id === 'stage-popup') press('o:cancel'); };
    el.querySelector('.stage-actions').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) press(b.dataset.id); };
    reopen.onclick = () => { dismissed = false; const k = playScreen(); if (k) open(k); };
    addEventListener('keydown', (e) => {
      if (!isOpen() || e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') { e.preventDefault(); press(current?.popup ? 'o:cancel' : 'settings'); }
      else if (e.key === 'Enter' && is3D() && current?.primary?.enabled) { e.preventDefault(); press('a:' + current.primary.id); }
      else if ((e.key === 'n' || e.key === 'N') && current?.secondary?.enabled) { e.preventDefault(); press('a:' + current.secondary.id); }
    });
    addEventListener('resize', fit);
  }
  const is3D = () => !!el && el.classList.contains('is3d');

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
    if (!isOpen() || is3D()) return;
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
    mount3D(kind);
  }
  /* Use the 3D theatre when this device can draw it; otherwise keep the 2D audience and board. */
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

  /* 2D board (fallback, and the off-screen accessible copy when the 3D board is showing) */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function draw(m) {
    const vrBtn = $('vr-enter');
    const vrKey = vrBtn ? vrBtn.textContent + vrBtn.disabled : '';
    const key = JSON.stringify([m.title, m.chips, m.buzz, m.prompt, m.extra, m.big, m.clock, m.status, m.cue, m.signal, m.settings.map((c) => [c.label, c.value, c.enabled]), m.actions.map((a) => [a.label, a.enabled]), vrKey, m.popup ? [m.popup.id, m.popup.index] : null]);
    if (key === lastKey) return;
    lastKey = key;
    const q = (c) => el.querySelector(c);
    q('.stage-title').textContent = m.title;
    q('.stage-chips').innerHTML = m.chips.map((c) => `<span>${esc(c)}</span>`).join('');
    q('.stage-buzz').textContent = m.buzz;
    q('.stage-prompt').textContent = m.prompt;
    q('.stage-extra').textContent = m.extra;
    q('.stage-big').textContent = m.big;
    q('.stage-big').classList.toggle('hidden', !m.big);
    q('.stage-clock').textContent = m.clock;
    q('.desk-row').classList.toggle('no-clock', !m.clock);
    q('.stage-label').textContent = m.status;
    q('.stage-cue').textContent = m.cue;
    for (const k of ['g', 'a', 'r']) q('.desk-lights .' + k).classList.toggle('on', m.signal === { g: 'green', a: 'amber', r: 'red' }[k]);
    el.dataset.signal = m.signal;
    const dis = (c) => (c.enabled ? '' : ' disabled');
    q('.desk-cells').innerHTML = m.settings.map((c) => `<div class="cell"><button type="button" class="arr" data-id="s:${esc(c.id)}:prev" aria-label="Previous ${esc(c.label)}"${dis(c)}>‹</button>`
      + `<button type="button" class="cell-main" data-id="s:${esc(c.id)}" aria-haspopup="dialog"${dis(c)}><small>${esc(c.label)}</small><b>${esc(c.value)}</b></button>`
      + `<button type="button" class="arr" data-id="s:${esc(c.id)}:next" aria-label="Next ${esc(c.label)}"${dis(c)}>›</button></div>`).join('');
    // Option pop-up
    const pop = $('stage-popup'), wasOpen = !pop.classList.contains('hidden');
    pop.classList.toggle('hidden', !m.popup);
    if (m.popup) {
      $('stage-popup-title').textContent = 'Choose ' + m.popup.label.toLowerCase();
      pop.querySelector('.popup-options').innerHTML = m.popup.options.map((o, i) => `<button type="button" data-id="o:${i}" class="${i === m.popup.index ? 'current' : ''}" aria-pressed="${i === m.popup.index}">${i === m.popup.index ? '✓ ' : ''}${esc(o)}</button>`).join('');
      if (!wasOpen) pop.querySelector('.popup-options .current, .popup-options button')?.focus();
    }
    q('.stage-actions').innerHTML = m.actions.map((a) => `<button type="button" data-id="a:${esc(a.id)}" style="--bg:${a.bg};--ink:${a.ink}"${a.enabled ? '' : ' disabled'}>${esc(a.label)}</button>`).join('');
    // VR button mirrors the page's Enter VR button (always shown; greyed when this device can't do VR)
    const vb = $('stage-vr');
    vb.textContent = vrBtn ? vrBtn.textContent : '🥽 Enter VR';
    vb.disabled = !vrBtn || vrBtn.disabled;
    vb.title = vrBtn?.title || '';
    requestAnimationFrame(fit);
  }

  function tick() {
    const kind = playScreen();
    const r = location.hash;
    if (r !== lastRoute) { dismissed = false; lastRoute = r; } // a new Play screen starts in the theatre
    const on = App.ui?.prefs?.get('autoStage') !== false;
    if (!kind) {
      if (isOpen()) close();
      if (reopen) reopen.classList.add('hidden');
      return;
    }
    if (isOpen() && openFor !== kind) close();
    if (!isOpen() && on && !dismissed) open(kind);
    if (reopen) reopen.classList.toggle('hidden', isOpen() || document.body.classList.contains('vr-open'));
    if (isOpen()) { current = model(); draw(current); }
  }

  function init() {
    build();
    setInterval(tick, 150);
    // Fetch the 3D theatre early so Play screens open straight into it.
    setTimeout(() => { if (can3D() && App.vrModule) App.vrModule().then((m) => (mod = m)).catch(() => {}); }, 600);
    addEventListener('hashchange', () => setTimeout(tick, 0));
  }

  App.stage = { init, model, press, close, isOpen,
    open: () => { const k = playScreen(); if (k) { dismissed = false; open(k); } },
    debug: () => ({ open: isOpen(), for: openFor, dismissed, is3d: is3D(), canvas: !!el?.querySelector('.stage-3d canvas'), audienceInside: !!el?.querySelector('.stage-slot .audience'),
      prompt: current?.prompt || '', clock: current?.clock || '', signal: current?.signal || null, primary: current?.primary?.label || null, secondary: current?.secondary?.label || null,
      settings: (current?.settings || []).map((c) => c.label + ': ' + c.value + (c.enabled ? '' : ' (locked)')), popup: current?.popup ? { label: current.popup.label, options: current.popup.options, index: current.popup.index } : null, actions: (current?.actions || []).map((a) => a.label.replace(/^\S+\s+/, '') + (a.enabled ? '' : ' (off)')) }) };
})(typeof window !== 'undefined' ? window : globalThis);
