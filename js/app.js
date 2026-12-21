/* App shell: navigation, library, progress, settings, AI status and WebXR check. */
'use strict';
(function () {
  const App = window.App;
  const { $, esc, toast, secs, download, prefs } = App.ui;
  const { history } = App;
  const TOPICS = window.APP_TOPICS;
  const allTopics = () => App.practice.allTopics();
  const store = App.ui.store;

  /* Brand */
  const [first, ...rest] = App.config.brand.split(' ');
  $('brand').innerHTML = esc(first) + (rest.length ? ' <span>' + esc(rest.join(' ')) + '</span>' : '');
  $('tagline').textContent = App.config.tagline;
  document.title = App.config.brand;
  $('foot').textContent = `${App.config.brand} ${App.config.version} · ${TOPICS.length} original questions · Impromptu Studio, five drills and Roulette · Offline-first · Optional AI · VR planned.`;
  $('foot').insertAdjacentHTML('beforeend', ' · <a href="privacy.html">Privacy</a>');

  /* ---------- Routing: #/home, #/settings, #/<area>/<tab> ---------- */
  const SECTIONS = ['home', 'area-bar', 'practice', 'library', 'history', 'drill-play', 'drill-library', 'drill-progress', 'preferences'];
  const IMPROMPTU_TABS = { play: 'practice', library: 'library', progress: 'history' };
  const TABS = ['play', 'library', 'progress']; // activity options live in each Play screen's set-up panel
  const areaIds = () => ['impromptu', ...App.drills.list.map((d) => d.id), 'roulette'];
  let current = { area: 'home', tab: null };

  function parseHash() {
    const [, area = 'home', tab = 'play'] = (location.hash || '#/home').split('/');
    if (area === 'home' || area === 'settings') return { area, tab: null };
    if (!areaIds().includes(area)) return { area: 'home', tab: null };
    return { area, tab: TABS.includes(tab) ? tab : 'play' };
  }
  function go(area, tab) {
    const h = area === 'home' || area === 'settings' ? `#/${area}` : `#/${area}/${tab || 'play'}`;
    if (location.hash === h) render(); else location.hash = h;
  }
  App.go = go;

  function render() {
    const next = parseHash();
    // Old links (e.g. a removed Settings tab) are rewritten to the screen actually shown
    const want = next.area === 'home' || next.area === 'settings' ? `#/${next.area}` : `#/${next.area}/${next.tab}`;
    if (location.hash && location.hash !== want) window.history.replaceState(null, '', want);
    // Leaving a running activity stops it cleanly (nothing half-recorded keeps running in the background).
    const leavingPlay = current.tab === 'play' && (next.area !== current.area || next.tab !== 'play');
    if (leavingPlay && current.area === 'impromptu' && App.practice.isBusy()) { App.practice.stop(); toast('Practice stopped'); }
    if (leavingPlay && current.area !== 'impromptu' && App.drillsUI.isBusy()) { App.drillsUI.stop(); toast('Drill stopped — nothing saved'); }
    current = next;
    if (next.area !== 'home' && next.area !== 'settings') App.audience.setArea(next.area); // each activity has its own audience
    for (const id of SECTIONS) $(id).classList.add('hidden');
    $('nav-settings').setAttribute('aria-current', next.area === 'settings' ? 'page' : 'false');
    if (next.area === 'home') { $('home').classList.remove('hidden'); renderHome(); }
    else if (next.area === 'settings') $('preferences').classList.remove('hidden');
    else {
      $('area-bar').classList.remove('hidden');
      document.querySelectorAll('#area-tabs [data-area-tab]').forEach((b) => b.setAttribute('aria-current', b.dataset.areaTab === next.tab ? 'page' : 'false'));
      $('vr-buttons').classList.toggle('hidden', next.tab !== 'play');
      if (next.area === 'impromptu') {
        $('area-title').textContent = '🎤 Impromptu Studio';
        $(IMPROMPTU_TABS[next.tab]).classList.remove('hidden');
        if (next.tab === 'library') renderLibrary();
        if (next.tab === 'progress') renderHistory();
      } else {
        $('area-title').textContent = App.drillsUI.title(next.area);
        App.drillsUI.show(next.area, next.tab);
      }
    }
    document.title = (next.area === 'home' ? '' : $('area-title').textContent.replace(/^\S+\s/, '') + ' · ') + App.config.brand;
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', render);
  // After progress arrives from the account, redraw whatever is showing (never interrupting a session in progress)
  App.onSynced = () => {
    if (current.area === 'home') renderHome();
    else if (current.area === 'impromptu' && current.tab === 'library') renderLibrary();
    else if (current.area === 'impromptu' && current.tab === 'progress') renderHistory();
    else if (current.area !== 'settings' && current.tab && current.tab !== 'play') App.drillsUI.show(current.area, current.tab);
  };
  document.addEventListener('click', (e) => {
    const su = e.target.closest('[data-setup]');
    if (su) { e.preventDefault(); App.stage.openSetup(su.dataset.setup); go(su.dataset.setup, 'play'); return; } // the activity's set-up page, not the theatre
    const g = e.target.closest('[data-go]');
    if (g) {
      e.preventDefault();
      // The ⚙ cog toggles: open App settings, or close them and go back where you were
      if (g.dataset.go === 'settings' && current.area === 'settings') { closeSettings(); return; }
      if (g.dataset.go === 'settings' && current.area !== 'settings') beforeSettings = location.hash || '#/home';
      const [a, t] = g.dataset.go.split('/'); go(a, t); return;
    }
    const t = e.target.closest('[data-area-tab]');
    if (t) go(current.area, t.dataset.areaTab);
  });
  $('brand').onclick = () => go('home');
  $('vr-board-reset').onclick = () => { App.ui.prefs.set('vrBoardPose', null); App.vrModule?.().then((m) => m.resetBoardPose()).catch(() => {}); toast('The VR board will be back in front of you'); };
  $('brand').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('home'); } };

  /* ---------- Home page ---------- */
  const ICONS = { impromptu: '🎤', quickImpromptu: '🎤', rapidFire: '⚡', noHesitation: '⏱️', threeWords: '📖', bridge: '🌉', flipSide: '🔄', mysteryPitch: '🎁', roulette: '🎲' };
  App.icons = ICONS;
  const ago = (d) => {
    if (!d) return '';
    const days = Math.floor((Date.now() - new Date(d)) / 86400000);
    return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago';
  };
  function card(id, name, skill, summary, stats, cls = '') {
    return `<div class="home-card ${cls}" data-card="${id}"><div class="icon" aria-hidden="true">${ICONS[id]}</div><h3>${esc(name)}</h3>`
      + `<span class="chip" style="align-self:flex-start">${esc(skill)}</span><p>${esc(summary)}</p><div class="stats">${esc(stats)}</div>`
      + `<div class="card-actions"><button class="primary" data-go="${id}/play" aria-label="Play ${esc(name)}">▶ Play</button><button class="secondary" data-setup="${id}" aria-label="${esc(name)} settings">⚙ Settings</button><button class="secondary" data-go="${id}/progress">Progress</button></div></div>`;
  }
  function renderHome() {
    const list = history.read(store);
    const ins = history.insights(list, TOPICS.length);
    const cards = [card('impromptu', 'Impromptu Studio', 'The full speech', 'Get a topic, think fast and speak to the timing lights, with measured delivery, structures and optional AI coaching.',
      ins.sessions ? `${ins.sessions} attempts${ins.recentLatency != null ? ` · ${ins.recentLatency.toFixed(1)}s to first word lately` : ''}` : 'Not played yet', 'feature')];
    for (const d of App.drills.list) {
      const st = history.drillStats(list, d.id);
      cards.push(card(d.id, d.name, d.skill, d.summary, st.rounds ? `Best ${st.best} points · ${st.rounds} round${st.rounds === 1 ? '' : 's'} · ${ago(st.lastPlayed)}` : 'Not played yet'));
    }
    const rs = history.rouletteStats(list);
    cards.push(card('roulette', 'Roulette', 'All-round practice', App.drills.roulette.summary, rs.sessions ? `${rs.sessions} session${rs.sessions === 1 ? '' : 's'} · best average ${rs.best}` : 'Spin to try a random drill', 'feature roulette'));
    $('home-grid').innerHTML = cards.join('');
    renderHomeProgress(list);
  }

  let beforeSettings = '#/home';
  function closeSettings() { location.hash = beforeSettings && beforeSettings !== '#/settings' ? beforeSettings : '#/home'; }
  $('settings-close').onclick = closeSettings;

  /* Streak and improvement banner */
  function renderHomeProgress(list) {
    const s = history.streak(list), imp = history.improvement(list);
    const dayName = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const dots = s.recent.map((d, i) => `<i class="${d.on ? 'on' : ''}${i === 13 ? ' today' : ''}" title="${esc(dayName(d.key))}${d.on ? ': practised' : ''}"></i>`).join('');
    const streakText = !s.totalDays ? 'Start your streak today: any activity counts.'
      : s.today ? `You've practised today ✓ · best streak ${s.best} day${s.best === 1 ? '' : 's'}`
        : s.current ? `Practise today to keep it going · best streak ${s.best} day${s.best === 1 ? '' : 's'}`
          : `Practise today to start a new streak · best ${s.best} day${s.best === 1 ? '' : 's'}`;
    // Improvement chips: your first attempts compared with your latest
    const chip = (label, t, fmt, higherIsBetter, unit = '') => {
      if (!t) return '';
      const good = higherIsBetter ? t.change > 0.05 : t.change < -0.05, flat = Math.abs(t.change) <= 0.05 * Math.max(1, Math.abs(t.first));
      const delta = (t.change > 0 ? '+' : t.change < 0 ? '−' : '±') + fmt(Math.abs(t.change));
      return `<div class="imp ${flat ? 'flat' : good ? 'good' : 'bad'}"><span>${label}</span><b>${fmt(t.first)} → ${fmt(t.last)}${unit}</b><small>${delta}${unit} since you started</small></div>`;
    };
    const one = (v) => v.toFixed(1), whole = (v) => String(Math.round(v));
    const chips = [
      chip('Speaking confidence', imp.confidence, whole, true),
      chip('AI score', imp.ai, whole, true),
      imp.points ? `<div class="imp ${imp.points.pct > 2 ? 'good' : imp.points.pct < -2 ? 'bad' : 'flat'}"><span>Drill points</span><b>${imp.points.pct > 0 ? '+' : imp.points.pct < 0 ? '−' : ''}${Math.abs(Math.round(imp.points.pct))}%</b><small>average change across ${imp.points.drills} drill${imp.points.drills === 1 ? '' : 's'}</small></div>` : '',
      chip('Long pauses per min', imp.pauses, one, false),
      chip('Fillers per min', imp.fillers, one, false)
    ].filter(Boolean);
    $('home-progress').innerHTML = `<div class="streak"><div class="flame" aria-hidden="true">${s.current ? '🔥' : '✨'}</div>`
      + `<div><b>${s.current ? `${s.current}-day streak` : 'No streak yet'}</b><small>${esc(streakText)}</small></div>`
      + `<div class="streak-days" aria-label="Last 14 days">${dots}</div></div>`
      + `<div class="improvement"><b>How you've improved</b>`
      + (chips.length ? `<div class="imp-row">${chips.join('')}</div><small class="muted">Your first attempts compared with your latest. Measured on this device.</small>`
        : `<small class="muted">Practise a few more times (6 or more) and your improvement in confidence, AI scores, drill points, pauses and filler words will show here.</small>`)
      + '</div>';
  }
  $('home-grid').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const c = e.target.closest('[data-card]'); if (c) go(c.dataset.card, 'play');
  });
  App.renderHome = renderHome;

  /* ---------- Impromptu library: browse, add your own, hide ---------- */
  const LIB = App.libraries;
  const hiddenTopics = () => LIB.hiddenSet(store, 'impromptu', 'questions');
  function refreshLibraryCats() {
    const keep = $('librarycat').value || 'All';
    const cats = [...new Set(allTopics().map((x) => x.category))];
    $('librarycat').innerHTML = '<option value="All">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
    $('librarycat').value = cats.includes(keep) ? keep : 'All';
  }
  function renderLibrary() {
    refreshLibraryCats();
    const term = $('search').value.trim().toLowerCase(), cat = $('librarycat').value, show = $('library-filter').value;
    const hidden = hiddenTopics();
    const arr = allTopics().filter((q) => {
      const h = hidden.has(q.question.toLowerCase());
      return (cat === 'All' || q.category === cat) && q.question.toLowerCase().includes(term) && (show === 'all' || (show === 'hidden') === h);
    });
    $('librarycount').textContent = arr.length;
    $('question-list').innerHTML = arr.map((q) => {
      const h = hidden.has(q.question.toLowerCase());
      const own = q.category === App.customTopics.OWN;
      return `<div class="lib-row${h ? ' hidden-item' : ''}"><div><div class="lib-text">${esc(q.question)}</div><div class="tiny muted">${esc(q.category)} · ${esc(q.difficulty)}${h ? ' · hidden' : ''}</div></div>`
        + `<div class="lib-actions"><button class="secondary" data-pick="${q.id}">Practise</button>`
        + `<button class="secondary" data-hide="${q.id}" aria-pressed="${h}">${h ? 'Show' : 'Hide'}</button>`
        + (own ? `<button class="secondary" data-delown="${q.id}" aria-label="Delete">✕</button>` : '') + '</div></div>';
    }).join('') || '<p class="muted">No matches found.</p>';
  }
  $('search').oninput = renderLibrary;
  $('librarycat').onchange = renderLibrary;
  $('library-filter').onchange = renderLibrary;
  $('question-list').onclick = (e) => {
    const find = (id) => allTopics().find((t) => t.id === Number(id));
    const pick = e.target.closest('[data-pick]');
    if (pick) { go('impromptu', 'play'); App.practice.chooseQuestion(Number(pick.dataset.pick)); return; }
    const hide = e.target.closest('[data-hide]');
    if (hide) { const t = find(hide.dataset.hide); LIB.setHidden(store, 'impromptu', 'questions', t.question, hide.getAttribute('aria-pressed') !== 'true'); renderLibrary(); return; }
    const del = e.target.closest('[data-delown]');
    if (del && confirm('Delete this question you added?')) { App.customTopics.removeOne(store, Number(del.dataset.delown)); App.practice.refreshCategories(); renderLibrary(); }
  };
  function addOwnQuestion() {
    const t = App.customTopics.addOwn(store, $('own-question').value);
    if (!t) return toast($('own-question').value.trim().length < 5 ? 'Type a question first' : 'That question is already in your library');
    $('own-question').value = '';
    App.practice.refreshCategories();
    refreshLibraryCats();
    $('librarycat').value = App.customTopics.OWN;
    $('library-filter').value = 'visible';
    renderLibrary();
    toast('Added to “My questions”');
  }
  $('own-question-add').onclick = addOwnQuestion;
  $('own-question').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwnQuestion(); } };

  /* ---------- Impromptu progress (practice attempts only) ---------- */
  function renderInsights(list) {
    const i = history.insights(list, TOPICS.length);
    if (!i.sessions) { $('progress-insights').textContent = 'Finish a few attempts to see your progress here.'; return; }
    const f = (v, d = 0) => (v == null ? '—' : v.toFixed(d));
    let html = `<strong>${i.sessions}</strong> practice attempt${i.sessions === 1 ? '' : 's'} · <strong>${i.uniqueTopics}/${i.totalTopics}</strong> built-in topics tried`;
    html += `<br>Time to first word (last 5): <strong>${f(i.recentLatency, 1)}s</strong>` + (i.priorLatency != null ? ` · previous 5: ${f(i.priorLatency, 1)}s` : '');
    html += `<br>Long pauses per attempt (last 5): <strong>${f(i.recentPauses, 1)}</strong> · Words per minute: <strong>${f(i.recentWpm)}</strong>` + (i.priorWpm != null ? ` (previous 5: ${f(i.priorWpm)})` : '');
    if (i.latestAi != null) html += `<br>Latest AI coaching estimate: <strong>${i.latestAi}/100</strong>`;
    html += '<br><span class="note">Timing figures are estimates from microphone loudness. Missing data is left out of averages. Drill results are in each drill’s Progress tab.</span>';
    $('progress-insights').innerHTML = html;
  }
  function renderHistory() {
    const all = history.read(store);
    renderInsights(all);
    const list = all.filter((x) => !x.type || x.type === 'practice');
    $('history-list').innerHTML = list.length ? list.map((x) => {
      const when = new Date(x.date).toLocaleString();
      const au = x.audio;
      const bits = [x.speakingSeconds + 's', au && au.firstSpeechMs != null ? secs(au.firstSpeechMs) + ' to first word' : null, au ? au.pauseCount + ' long pauses' : null, x.wpm ? x.wpm + ' WPM' : null, x.confidence != null ? 'confidence ' + x.confidence : null, x.aiScore != null ? 'AI ' + x.aiScore + '/100' : null].filter(Boolean).join(' · ');
      return `<div class="questionrow"><div><div class="tiny muted">${esc(when)} · ${esc(x.category || '')}${x.round ? ' · round ' + x.round + (x.rounds ? ' of ' + x.rounds : '') : ''}${x.attempt > 1 ? ' · attempt ' + x.attempt : ''}</div><div><b>${esc(x.question)}</b></div><div class="tiny">${esc(bits)}</div><div class="muted tiny">${esc((x.transcript || '').slice(0, 200))}</div></div><button class="secondary" data-del="${x.id}" aria-label="Delete">✕</button></div>`;
    }).join('') : '<p class="muted">No saved attempts yet.</p>';
  }
  $('history-list').onclick = (e) => { const b = e.target.closest('[data-del]'); if (b && confirm('Delete this entry?')) { history.remove(store, Number(b.dataset.del)); renderHistory(); } };
  $('export').onclick = () => download('impromptu-history.json', JSON.stringify(history.read(store), null, 2), 'application/json');
  $('export').textContent = 'Export all history (JSON)';
  $('clear').textContent = 'Clear Impromptu history';
  $('clear').onclick = () => { if (confirm('Delete all Impromptu Studio attempts from this browser? Drill results are kept.')) { history.write(store, history.read(store).filter((x) => x.type && x.type !== 'practice')); renderHistory(); } };

  /* Settings */
  const checks = { 'auto-stage': 'autoStage', 'vr-seated': 'vrSeated', 'browser-speech': 'browserSpeech', 'auto-save': 'autoSave', 'auto-ai': 'autoAI', 'live-reactions': 'liveReactions', sound: 'sound' };
  const selects = { selection: 'selection', 'timer-direction': 'timerDirection' };
  function effectiveTheme(m) { return m === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : m; }
  function applyPrefs() {
    const p = prefs.values;
    document.documentElement.dataset.theme = effectiveTheme(p.theme);
    for (const m of ['light', 'dark', 'system']) $('theme-' + m).setAttribute('aria-pressed', String(p.theme === m));
    for (const [id, k] of Object.entries(checks)) $(id).checked = !!p[k];
    for (const [id, k] of Object.entries(selects)) $(id).value = p[k];
    $('save').classList.toggle('hidden', !!p.autoSave);
  }
  for (const m of ['light', 'dark', 'system']) $('theme-' + m).onclick = () => prefs.set('theme', m);
  for (const [id, k] of Object.entries(checks)) $(id).onchange = () => prefs.set(k, $(id).checked);
  for (const [id, k] of Object.entries(selects)) $(id).onchange = () => prefs.set(k, $(id).value);
  $('reset-preferences').onclick = () => { prefs.reset(); toast('Settings reset; your history is unchanged'); };
  prefs.onChange(applyPrefs);
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (prefs.get('theme') === 'system') applyPrefs(); });

  /* WebXR check */
  $('xr-check').onclick = async () => {
    const el = $('xr-status');
    if (!window.isSecureContext) return (el.textContent = 'VR needs a secure page: open the app over HTTPS (or localhost on this device).');
    if (!navigator.xr) return (el.textContent = 'WebXR is not available in this browser or device. Desktop practice works normally.');
    try {
      const vr = await navigator.xr.isSessionSupported('immersive-vr');
      el.textContent = vr ? 'Immersive VR is supported here. Open a Play screen and press 🥽 Enter VR.' : 'WebXR is present, but immersive VR is not supported here. Practice uses the normal audience view on this device.';
    } catch (e) { el.textContent = 'Unable to test WebXR: ' + (e.message || e); }
  };

  /* Start-up */
  prefs.load();
  App.audience.bindPickers();
  App.practice.init();
  App.drillsUI.init();
  App.stage.init();
  applyPrefs();
  /* ---------- WebXR: Enter VR (Three.js scene loaded on demand from js/vr.js) ---------- */
  const VR = { mod: null, supported: false, webgl: false };
  try { const c = document.createElement('canvas'); VR.webgl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { VR.webgl = false; }
  const loadVR = () => (VR.mod ? Promise.resolve(VR.mod) : import(new URL('js/vr.js?v=' + App.config.version, location.href).href).then((m) => (VR.mod = m)));
  App.vrModule = () => loadVR();
  // The VR button is always shown. On devices that can't do VR it is greyed out and says why.
  function showVRButton(ok, why) {
    const b = $('vr-enter');
    b.classList.remove('hidden');
    b.disabled = !ok;
    b.textContent = ok ? '🥽 Enter VR' : 'VR not supported';
    b.title = ok ? 'Practise on a 3D stage in your headset' : why;
    // Surround audiences need a headset: only offer them when one is available
    if (App.vrSupported !== !!ok) { App.vrSupported = !!ok; App.audience.refresh(); }
  }
  async function detectXR() {
    showVRButton(false, 'Checking for a VR headset…');
    if (location.protocol === 'file:' || !window.isSecureContext) return showVRButton(false, 'VR needs the app served over HTTPS (or localhost).');
    if (!navigator.xr || !VR.webgl) return showVRButton(false, 'Open this page in the browser on a VR headset, such as Meta Quest, to practise in VR.');
    try { VR.supported = await navigator.xr.isSessionSupported('immersive-vr'); } catch { VR.supported = false; }
    showVRButton(VR.supported, 'Open this page in the browser on a VR headset, such as Meta Quest, to practise in VR.');
    if (VR.supported) loadVR().catch(() => {}); // fetch the 3D code early so Enter VR starts instantly
  }
  App.detectXR = detectXR;
  $('vr-enter').onclick = () => {
    if (App.practice.isBusy() || App.drillsUI.isBusy()) return toast('Finish or stop the current activity first, then enter VR');
    // requestSession must run straight from the click, before any await, or browsers refuse it.
    let req;
    try { req = navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] }); }
    catch (e) { return toast('Could not start VR: ' + e.message); }
    Promise.all([req, loadVR()]).then(([session, mod]) => mod.start(App, 'vr', session))
      .catch((e) => toast('Could not start VR: ' + (e?.message || e)));
  };
  detectXR();

  /* Topic decks */
  function renderDecks() {
    const decks = App.customTopics.decks(store);
    $('deck-list').innerHTML = decks.length ? decks.map((d) => `<div class="deck-row"><span><b>${esc(d.category)}</b> <span class="muted tiny">${d.count} topics</span></span><button class="secondary" data-deck="${esc(d.category)}" aria-label="Delete deck ${esc(d.category)}">Delete</button></div>`).join('')
      : '<p class="muted tiny">No decks yet. Use “Topics from a theme” on the Play screen.</p>';
  }
  $('deck-list').onclick = (e) => {
    const b = e.target.closest('[data-deck]'); if (!b) return;
    if (!confirm(`Delete the deck “${b.dataset.deck}”? Your practice history is kept.`)) return;
    App.customTopics.removeCategory(store, b.dataset.deck);
    renderDecks(); App.practice.refreshCategories();
  };
  // A new or deleted deck: refresh the deck list and the library (showing the new deck when one is given)
  App.onDecksChanged = (category) => {
    renderDecks();
    if (!$('library').classList.contains('hidden')) {
      refreshLibraryCats();
      if (category) { $('librarycat').value = category; $('library-filter').value = 'visible'; $('search').value = ''; }
      renderLibrary();
    }
  };

  /* AI status, personal key and usage */
  function renderAIStatus() {
    const ai = App.ai, own = !!ai.keyStore.get();
    $('api-status').textContent = !ai.serverRunning
      ? 'Offline mode: the app is not running through its server (node server.js), so AI features are unavailable. Practice and drills work fully.'
      : ai.available ? `AI connected using ${own ? 'your own API key (' + ai.keyStore.masked() + ')' : "this server's API key"}. Transcription, coaching, examples, theme topics and better versions are available.`
        : ai.allowUserKeys ? 'The server has no API key of its own. Add your own key below to turn on AI features.'
          : 'AI features are not configured on this server.';
    $('own-key-remember').checked = ai.keyStore.remembered();
    $('own-key').placeholder = own ? 'Saved: ' + ai.keyStore.masked() : 'sk-…';
    $('own-key-remove').disabled = !own;
    for (const id of ['own-key', 'own-key-save']) $(id).disabled = ai.serverRunning && !ai.allowUserKeys;
  }
  async function refreshAI() { await App.ai.probe(); renderAIStatus(); App.practice.updateAIButtons(); App.drillsUI.updateAI?.(); }

  $('own-key-save').onclick = async () => {
    const key = $('own-key').value.trim();
    const status = $('own-key-status');
    if (!App.ai.serverRunning) return (status.textContent = 'Start the app with "node server.js" first; personal keys work through the app\'s server.');
    if (!/^sk-[A-Za-z0-9_-]{20,300}$/.test(key)) return (status.textContent = 'That does not look like an OpenAI API key (it should start with “sk-”).');
    status.textContent = 'Checking your key with the AI provider…';
    try {
      await App.ai.verifyKey(key);
      App.ai.keyStore.set(key, $('own-key-remember').checked);
      $('own-key').value = '';
      status.textContent = 'Key checked and saved. AI features will now use your account.';
      await refreshAI();
    } catch (e) { status.textContent = 'Key not saved: ' + e.message; }
  };
  $('own-key-remove').onclick = async () => {
    App.ai.keyStore.clear();
    $('own-key-status').textContent = 'Your key has been removed from this browser.';
    await refreshAI();
  };
  $('own-key-remember').onchange = () => {
    const k = App.ai.keyStore.get();
    if (k) { App.ai.keyStore.set(k, $('own-key-remember').checked); $('own-key-status').textContent = $('own-key-remember').checked ? 'Your key will be remembered on this device.' : 'Your key will be forgotten when you close this tab.'; }
  };

  function renderUsage() {
    const U = App.usage, d = U.read(store), c = d.current;
    const total = U.totalCalls(c), limit = Number(prefs.get('aiMonthlyLimit')) || 0;
    const rows = Object.entries(U.FEATURES).map(([k, label]) => `<tr><td>${label}</td><td>${c.calls[k] || 0}</td></tr>`).join('');
    const cost = U.estimate(c, App.config.prices);
    const monthName = new Date(c.month + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const last = d.past && d.past[0];
    $('usage-panel').innerHTML = `<b>${esc(monthName)} · ${total} AI request${total === 1 ? '' : 's'}${limit ? ' of your ' + limit + ' limit' : ''}</b>`
      + `<table class="usage-table"><tbody>${rows}`
      + `<tr><td>Text tokens (in / out)</td><td>${c.inputTokens.toLocaleString()} / ${c.outputTokens.toLocaleString()}</td></tr>`
      + `<tr><td>Audio transcribed</td><td>${(c.audioSeconds / 60).toFixed(1)} min</td></tr>`
      + `<tr><td><b>Estimated cost</b></td><td><b>US$${cost.toFixed(cost < 1 ? 3 : 2)}</b></td></tr></tbody></table>`
      + `<p class="note">Counted in this browser only${c.ownKeyCalls ? ` (${c.ownKeyCalls} on your own key)` : ''}. The estimate uses list prices set in js/config.js; your provider's dashboard shows your actual charges.`
      + (last ? ` Last month (${esc(last.month)}): ${U.totalCalls(last)} requests, about US$${U.estimate(last, App.config.prices).toFixed(2)}.` : '') + '</p>';
    $('ai-limit').value = String(limit);
  }
  $('ai-limit').onchange = () => { prefs.set('aiMonthlyLimit', Number($('ai-limit').value)); renderUsage(); };
  $('usage-reset').onclick = () => { if (confirm('Reset the AI usage counter for this browser?')) { App.usage.reset(store); renderUsage(); } };
  $('usage-dashboard').href = App.config.usageDashboardUrl;
  App.ai.onUsage = renderUsage;

  renderDecks();
  renderUsage();
  refreshAI();
  App.practice.chooseQuestion();
  render();
  App.ready = true;
})();
