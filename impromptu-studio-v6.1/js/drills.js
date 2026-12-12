/* Drill areas and Roulette: Play (with rounds), Library, Progress and Settings, all driven by drills-data.js. */
'use strict';
(function () {
  const App = window.App;
  const { $, esc, toast, prefs } = App.ui;
  const { analysis, text, history, timing } = App;
  const DR = App.drills, LIB = App.libraries;
  const CFG = App.config.audio;
  const TOPICS = window.APP_TOPICS;
  const store = App.ui.store;
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const s1 = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + 's');
  const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const D = {
    area: null, phase: 'idle', view: 'intro',
    mic: null, meter: null, tracker: null, timer: null, captions: null, countdown: null,
    session: null, stage: null, stages: [], idx: 0, results: [], levels: [], live: {},
    rouletteMode: null, landed: null, libCol: null
  };

  /* ---------- Definitions, settings, libraries ---------- */
  const defOf = (area) => (area === 'roulette' ? DR.roulette : DR.drills[area]);
  const title = (area) => `${App.icons?.[area] || ''} ${defOf(area)?.name || ''}`.trim();
  const allSaved = () => prefs.get('drillSettings') || {};
  const paramsOf = (area) => DR.resolveParams(defOf(area), allSaved()[area] || {});
  function saveParam(area, id, value) {
    const all = { ...allSaved() };
    all[area] = { ...(all[area] || {}), [id]: value };
    prefs.set('drillSettings', all);
  }
  const baseItems = (drillId, colId) => DR.drills[drillId].collections.find((c) => c.id === colId).base(TOPICS);
  const poolFor = (drillId) => (colId, filter = () => true) => LIB.pool(store, drillId, colId, baseItems(drillId, colId)).filter(filter);
  const CANDIDATES = DR.rouletteCandidates;
  const included = () => {
    const ex = new Set(prefs.get('rouletteExclude') || []);
    const ids = CANDIDATES.map((d) => d.id).filter((id) => !ex.has(id));
    return ids.length ? ids : CANDIDATES.map((d) => d.id);
  };
  /** Impromptu round topics: the Impromptu Studio library (built-in, theme decks, your own), minus hidden questions. */
  const impromptuPool = () => {
    const hidden = LIB.hiddenSet(store, 'impromptu', 'questions');
    return App.practice.allTopics().filter((t) => !hidden.has(t.question.toLowerCase())).map((t) => ({ text: t.question, tag: t.difficulty, topicId: t.id, category: t.category }));
  };
  const paramsForRound = (drillId) => (drillId === 'quickImpromptu' ? paramsOf('roulette') : paramsOf(drillId));
  const poolForRound = (drillId) => (drillId === 'quickImpromptu' ? (colId, filter = () => true) => impromptuPool().filter(filter) : poolFor(drillId));

  function showView(v) {
    D.view = v;
    for (const id of ['drill-intro-view', 'drill-run-view', 'drill-between-view', 'drill-result-view']) $(id).classList.toggle('hidden', id !== 'drill-' + v + '-view');
  }

  /* ---------- Virtual audience (shared module) ---------- */
  const audience = App.audience.create({ view: 'drill-audience-view', caption: 'drill-audience-caption', message: 'drill-react-message' });

  /* ---------- Response structures & examples panel ---------- */
  const STRUCT = App.structures;
  const guideKey = () => (D.phase !== 'idle' && D.round ? D.round.drillId : D.area);
  function renderGuide() {
    const key = guideKey(), g = STRUCT.drillGuides[key] || STRUCT.drillGuides.roulette;
    D.structSel = D.structSel || {};
    const sel = g.structures.includes(D.structSel[key]) ? D.structSel[key] : g.structures[0];
    $('drill-structure').innerHTML = g.structures.map((id) => `<option value="${id}"${id === sel ? ' selected' : ''}>${esc(STRUCT.byId[id].name)}</option>`).join('');
    const st = STRUCT.byId[sel];
    $('drill-structure-guide').innerHTML = `<p class="structure-when">${esc(st.when)}</p><ol class="list">` + st.steps.map(([l, h]) => `<li><b>${esc(l)}</b> — ${esc(h)}</li>`).join('') + '</ol>';
    $('drill-model').innerHTML = `<div class="example-q">Example: “${esc(st.example.question)}”</div>` + st.example.parts.map(([l, t]) => `<div class="example-label">${esc(l)}</div><p class="example-text">${esc(t)}</p>`).join('');
    $('drill-tips-title').textContent = g.tipsTitle;
    $('drill-tips').innerHTML = g.tips.map((t) => '<li>' + esc(t) + '</li>').join('');
  }

  /* ---------- Set up your session (frequently changed settings) ---------- */
  function renderSetup() {
    const area = D.area, def = defOf(area), p = paramsOf(area);
    const roundsSel = `<label id="drill-rounds-wrap"><span class="label">Rounds</span><select id="drill-rounds">${roundOptions(p.rounds)}</select></label>`;
    const fields = def.params.filter((q) => q.setup).map((q) => `<label><span class="label">${esc(q.label)}</span><select data-setup="${q.id}">`
      + q.options.map(([v, l]) => `<option value="${esc(String(v))}"${v === p[q.id] ? ' selected' : ''}>${esc(l)}</option>`).join('') + '</select></label>').join('');
    $('drill-setup-form').innerHTML = fields + roundsSel;
  }

  /* ---------- Router entry point ---------- */
  function show(area, tab) {
    if (D.area !== area && D.phase === 'idle') { D.area = area; D.rouletteMode = null; D.landed = null; D.libCol = null; if (D.view !== 'intro') showView('intro'); }
    D.area = area;
    $('drill-' + tab).classList.remove('hidden');
    if (tab === 'play') { if (D.phase === 'idle' && D.view === 'intro') renderIntro(); audience.render(); renderGuide(); }
    if (tab === 'library') renderLibrary();
    if (tab === 'progress') renderProgress();
  }

  /* ---------- Play: intro ---------- */
  const roundOptions = (sel) => DR.drills.rapidFire.params.find((p) => p.id === 'rounds').options.map(([v, l]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${l}</option>`).join('');

  function renderIntro() {
    const area = D.area, def = defOf(area), p = paramsOf(area), isR = area === 'roulette';
    showView('intro');
    $('drill-intro-skill').textContent = def.skill;
    $('drill-intro-summary').textContent = def.summary;
    const how = isR ? ['Roulette session: choose how many rounds; each round spins to a random drill (or an Impromptu round), then you play one round of it.', 'Spin once: land on one drill, then play it with that drill’s usual number of rounds.', 'Choose which drills are on the wheel in the Library tab. Each drill uses its own settings.'] : def.how;
    $('drill-intro-how').innerHTML = how.map((h) => '<li>' + esc(h) + '</li>').join('');
    renderSetup();
    $('roulette-modes').classList.toggle('hidden', !isR);
    $('roulette-wheel').classList.toggle('hidden', !isR);
    $('roulette-landed').classList.add('hidden');
    if (isR) {
      D.rouletteMode = D.rouletteMode || p.mode;
      document.querySelectorAll('#roulette-modes [data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === D.rouletteMode)));
      renderWheel($('roulette-wheel'));
      $('drill-rounds-wrap').classList.toggle('hidden', D.rouletteMode === 'once');
      $('drill-start').textContent = D.rouletteMode === 'once' ? '🎲 Spin' : '🎲 Start roulette';
      $('drill-intro-settings').textContent = `${included().length} on the wheel (change them in Library). Each drill uses its own setup. Your choices here are saved for next time.`;
    } else {
      $('drill-rounds-wrap').classList.remove('hidden');
      $('drill-start').textContent = '▶ Play';
      $('drill-intro-settings').textContent = `Each round: ${def.perRound(p)}. Your choices are saved for next time.`;
    }
    renderSettings();
  }

  function renderWheel(el, landed) {
    const inc = new Set(included());
    el.innerHTML = CANDIDATES.map((d) => `<span data-w="${d.id}" class="${!inc.has(d.id) ? 'off' : ''}${landed === d.id ? ' landed' : ''}">${App.icons?.[d.id] || ''} ${esc(d.name)}</span>`).join('');
  }

  /** Animate the wheel highlight and land on target. Calls done() afterwards. */
  function spin(el, target, done) {
    renderWheel(el);
    const ids = included();
    if (paramsOf('roulette').spin === 'off' || reducedMotion()) { renderWheel(el, target); return setTimeout(done, 700); }
    const n = ids.length, ti = ids.indexOf(target);
    const steps = n * Math.max(2, Math.ceil(18 / n)) + ti;
    let step = 0, delay = 55;
    const tickSpin = () => {
      const id = ids[step % n];
      el.querySelectorAll('span').forEach((s) => s.classList.toggle('on', s.dataset.w === id));
      if (step >= steps) { el.querySelectorAll('span').forEach((s) => s.classList.remove('on')); renderWheel(el, target); App.audio.beep('go'); return setTimeout(done, 900); }
      step++; delay = Math.min(420, delay * 1.11);
      D.spinTimer = setTimeout(tickSpin, delay);
    };
    tickSpin();
  }

  async function startFromIntro() {
    const area = D.area, rounds = Number($('drill-rounds').value) || 1;
    if (App.practice.isBusy()) return toast('Finish your Impromptu practice first');
    if (area !== 'roulette') return startSession({ drillIds: Array(rounds).fill(area), roulette: false });
    if (D.rouletteMode === 'session') return startSession({ drillIds: DR.rouletteOrder(included(), rounds, Math.random), roulette: true });
    // Spin once: land, then offer to play that drill
    const target = DR.rouletteOrder(included(), 1, Math.random)[0];
    $('drill-start').disabled = true;
    $('roulette-landed').classList.add('hidden');
    spin($('roulette-wheel'), target, () => {
      $('drill-start').disabled = false;
      $('drill-start').textContent = '🎲 Spin again';
      const d = DR.drillDef(target), p = target === 'quickImpromptu' ? { rounds: 1 } : paramsOf(target);
      D.landed = target;
      const openTarget = target === 'quickImpromptu' ? 'impromptu' : target;
      $('roulette-landed').innerHTML = `<h3>${App.icons[target]} ${esc(d.name)}</h3><p class="muted">${esc(d.summary)}</p>`
        + `<div class="controls" style="justify-content:center"><button class="primary big" id="landed-play">▶ Play ${esc(d.name)} (${p.rounds} round${p.rounds === 1 ? '' : 's'})</button><button class="secondary" data-go="${openTarget}/play">Open ${target === 'quickImpromptu' ? 'Impromptu Studio' : esc(d.name)}</button></div>`;
      $('roulette-landed').classList.remove('hidden');
      $('landed-play').onclick = () => startSession({ drillIds: Array(p.rounds).fill(target), roulette: false, viaSpin: true });
    });
  }

  /* ---------- Session engine ---------- */
  async function startSession(opts) {
    if (!App.audio.Mic.supported()) return toast('Drills need a microphone, which this browser cannot use here. Try Chrome or Edge on localhost or HTTPS.');
    try { D.mic = await new App.audio.Mic().open(); }
    catch (e) { return toast('Microphone unavailable: ' + (e?.message || 'permission denied')); }
    D.session = { id: Date.now(), area: D.area, drillIds: opts.drillIds, total: opts.drillIds.length, round: 0, roulette: !!opts.roulette, viaSpin: !!opts.viaSpin, rounds: [] };
    D.meter = new App.audio.Meter(D.mic, CFG.frameMs, onFrame);
    D.meter.start();
    D.phase = 'between';
    nextRound();
  }

  function nextRound() {
    clearInterval(D.countdown);
    const S = D.session;
    S.round++;
    const drillId = S.drillIds[S.round - 1], def = DR.drillDef(drillId), params = paramsForRound(drillId);
    // The first round uses the question already shown on the board (see preview), if the settings still match
    const pv = S.round === 1 && D.preview && D.preview.drillId === drillId && JSON.stringify(D.preview.params) === JSON.stringify(params) ? D.preview : null;
    const stages = pv ? pv.stages : def.build({ params, rng: Math.random, pool: poolForRound(drillId) });
    D.preview = null;
    if (!stages.length) {
      toast(drillId === 'quickImpromptu' ? 'Every Impromptu question is hidden — show some in Impromptu Studio → Library.' : `The ${def.name} library is empty — add items or show hidden ones in its Library tab.`);
      return S.rounds.length ? finishSession() : abortSession();
    }
    D.round = { drillId, def, params, stages };
    App.audience.reroll(); // Random audience: a new mix every round
    D.stages = stages; D.results = []; D.idx = 0;
    D.live = def.live(params) || {};
    D.tracker = new analysis.LiveTracker({ frameMs: CFG.frameMs, pauseMs: D.live.pauseMs || CFG.pauseMs, minRms: CFG.minRms });
    $('drill-name').textContent = (S.roulette ? '🎲 Roulette · ' : '') + `${App.icons[drillId]} ${def.name}`;
    renderGuide(); audience.clear();
    $('drill-round-label').textContent = S.total > 1 ? `Round ${S.round} of ${S.total}` : 'One round';
    if (S.roulette) {
      // Spin before each roulette round
      showView('between');
      D.phase = 'between';
      $('between-label').textContent = `Round ${S.round} of ${S.total}`;
      $('between-points').textContent = '🎲';
      $('between-headline').textContent = 'Spinning…';
      $('between-next').innerHTML = '<div class="wheel" id="between-wheel"></div>';
      $('between-go').classList.add('hidden');
      spin($('between-wheel'), drillId, () => {
        $('between-headline').textContent = `${def.name}: ${def.summary}`;
        startCountdown(3, 'Starting', () => runStage());
      });
    } else runStage();
  }

  function startCountdown(n, label, then) {
    clearInterval(D.countdown);
    const btn = $('between-go');
    btn.classList.remove('hidden');
    let left = n;
    const paint = () => (btn.textContent = `${label} in ${left}… (start now)`);
    paint();
    btn.onclick = () => { clearInterval(D.countdown); then(); };
    D.countdown = setInterval(() => { left--; if (left <= 0) { clearInterval(D.countdown); then(); } else paint(); }, 1000);
  }

  function runStage() {
    clearInterval(D.countdown);
    showView('run');
    const s = (D.stage = { ...D.stages[D.idx], buzzes: 0, fillerBuzzes: 0, transcript: '', captionsUsed: false });
    $('drill-stage-title').textContent = s.title + (D.stages.length > 1 && !/ of \d/.test(s.title) ? ` · ${D.idx + 1}/${D.stages.length}` : '');
    $('drill-prompt').textContent = s.prompt;
    $('drill-extra').textContent = s.keyMessage ? `Bridge to: “${s.keyMessage}”` : s.side ? (s.side === 'for' ? 'Argue FOR' : 'Argue AGAINST') : s.targets ? s.targets.join(' · ') : s.pitchTips ? pitchTip(0, s.speakSec) : '';
    $('drill-buzz').textContent = ''; $('drill-caption').textContent = ''; $('drill-cue').textContent = '';
    $('drill-done').classList.add('hidden');
    D.signals = s.signals || timing.thresholds('auto', s.speakSec);
    if (s.prepSec > 0) phase('prep', s.prepSec); else beginSpeaking();
  }

  function phase(ph, total) {
    D.phase = ph; D.total = total; D.started = Date.now();
    $('drill-status').textContent = ph === 'prep' ? 'Get ready…' : ph === 'gap' ? 'Next question coming…' : 'Speak now!';
    clearInterval(D.timer);
    D.timer = setInterval(tick, 100);
    tick();
  }

  function beginSpeaking() {
    D.levels = []; D.tracker.reset(); D.nextBuzzAt = 0;
    App.audio.beep('go');
    phase('speaking', D.stage.speakSec);
    $('drill-done').classList.toggle('hidden', !D.stage.canFinishEarly);
    // Every answer is recorded (if "Record and measure my speech" is on) and captioned, so it can be reviewed.
    if (prefs.get('autoRecord') && D.mic && App.audio.Mic.canRecord()) D.stage.recording = D.mic.startRecording();
    const wantsCaptions = prefs.get('browserSpeech');
    if (wantsCaptions && App.audio.Captions.supported()) {
      let lastDefinite = 0;
      D.captions = new App.audio.Captions((final, interim) => {
        D.stage.transcript = final;
        const all = (final + ' ' + interim).trim();
        $('drill-caption').textContent = all.slice(-160);
        if (D.live.buzzOnFiller) {
          const n = text.fillers(all).definite;
          if (n > lastDefinite) { D.stage.fillerBuzzes += n - lastDefinite; buzz('Filler!'); }
          lastDefinite = n;
        }
      });
      D.stage.captionsUsed = D.captions.start('');
    }
  }

  function buzz(label) {
    App.audio.beep('buzz');
    const el = $('drill-buzz');
    el.textContent = label;
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    clearTimeout(buzz.t); buzz.t = setTimeout(() => (el.textContent = ''), 1200);
  }

  function onFrame(level) {
    if (D.phase !== 'speaking') { if (D.tracker && D.phase !== 'idle') D.tracker.calibrate(level); return; }
    D.levels.push(level);
    for (const ev of D.tracker.feed(level)) {
      if (ev.type === 'speech-start') { $('drill-status').textContent = 'Speaking'; $('drill-cue').textContent = `First words after ${(ev.atMs / 1000).toFixed(1)}s${ev.atMs <= 3000 ? ' — quick start!' : ''}`; }
      else audience.react(ev.type);
      if (ev.type === 'pause' && D.live.buzzOnPause) { D.stage.buzzes++; D.nextBuzzAt = ev.ms + D.tracker.pauseMs; buzz('Hesitation!'); }
    }
    if (D.live.buzzOnPause && D.tracker.pauseReported && D.tracker.silentMs >= D.nextBuzzAt && D.nextBuzzAt > 0) {
      D.stage.buzzes++; D.nextBuzzAt += D.tracker.pauseMs; buzz('Still hesitating!');
    }
  }

  /** Countdown display shared with Impromptu Studio: clock (count up or down), coloured bar and timing label. */
  function tick() {
    const elapsed = (Date.now() - D.started) / 1000, remaining = Math.max(0, D.total - elapsed);
    const dir = prefs.get('timerDirection');
    const fill = $('drill-fill'), label = $('drill-timing-label');
    let colour = 'prep', pct = Math.min(100, (elapsed / D.total) * 100), text = '';
    if (D.phase === 'prep') { text = `Thinking time · ${Math.ceil(remaining)}s left`; $('drill-clock').textContent = timing.clockText(Math.floor(elapsed), D.total, dir); }
    else if (D.phase === 'gap') { text = `Next question in ${Math.ceil(remaining)}s`; $('drill-clock').textContent = timing.mmss(Math.ceil(remaining)); }
    else if (D.phase === 'speaking') {
      $('drill-clock').textContent = timing.clockText(Math.floor(elapsed), D.total, dir);
      if (D.stage && D.stage.pitchTips) $('drill-extra').textContent = pitchTip(elapsed, D.total); // Mystery Pitch: the next tip lights up
      // Green, then orange for the final stretch, red at time (shared with Impromptu Studio: timing.colourAt)
      const c = timing.colourAt(elapsed, D.signals.red);
      colour = c.colour; text = c.label;
    }
    fill.style.width = pct + '%';
    fill.className = 'timer-fill ' + colour;
    label.textContent = text;
    $('drill-track').setAttribute('aria-valuenow', String(Math.round(pct)));
    $('drill-track').setAttribute('aria-valuetext', text);
    if (remaining > 0) return;
    if (D.phase === 'prep') beginSpeaking();
    else if (D.phase === 'gap') { D.idx++; runStage(); }
    else if (D.phase === 'speaking') endStage();
  }

  function endStage() {
    clearInterval(D.timer);
    $('drill-done').classList.add('hidden');
    if (D.phase === 'speaking') D.stage.elapsedMs = Math.min(D.stage.speakSec * 1000, Date.now() - D.started);
    if (D.captions) { D.stage.transcript = D.captions.stop() || D.stage.transcript; D.captions = null; }
    D.stage.audio = analysis.analyseLevels(D.levels, { frameMs: CFG.frameMs, pauseMs: CFG.pauseMs, minRms: CFG.minRms });
    if (D.stage.recording) { const st = D.stage; st.recording = false; st.blobReady = D.mic.stopRecording().then((b) => (st.blob = b)); }
    D.stage.confidence = answerConfidence(D.stage)?.score ?? null;
    D.results.push(D.stage);
    if (D.idx < D.stages.length - 1) {
      if (D.stage.gapSec) phase('gap', D.stage.gapSec); else { D.idx++; runStage(); }
    } else endRound();
  }

  function saveRound(r) {
    const S = D.session;
    if (r.drillId === 'quickImpromptu') {
      // Also record it as an Impromptu Studio attempt, so it shows in that area's Progress.
      const st = r.results[0], topic = App.practice.allTopics().find((t) => t.question === st.prompt) || {};
      history.upsert(store, { id: r.entryId + 50, type: 'practice', via: 'roulette', date: r.date, topicId: topic.id, question: st.prompt, category: topic.category, difficulty: topic.difficulty,
        speakingSeconds: r.score.elapsedS, targetSeconds: st.signals.red, finish: st.elapsedMs / 1000 < st.signals.green ? 'short' : 'ok', transcript: st.transcript || '',
        audio: { firstSpeechMs: st.audio.firstSpeechMs, pauseCount: st.audio.pauseCount, longestPauseMs: st.audio.longestPauseMs, speechSpanMs: st.audio.speechSpanMs } });
    }
    history.upsert(store, {
      id: r.entryId, type: 'drill', drillId: r.drillId, name: r.def.name, date: r.date, points: r.score.points, headline: r.score.headline,
      sessionId: S.id, round: r.round, rounds: S.total, via: S.roulette || S.viaSpin ? 'roulette' : undefined,
      prompts: r.results.map((x) => x.prompt), transcript: r.results.map((x) => x.transcript).join(' ').trim(),
      answers: r.results.map((x) => { const m = answerMetrics(x); return { prompt: x.prompt, confidence: x.confidence ?? null, ai: x.ai?.overall ?? null, seconds: m.elapsedS, pauses: m.pauseCount ?? null, words: m.words, fillers: m.words ? m.fillers : null }; }),
      confidence: avgConfidence(r.results),
      audio: { firstSpeechMs: r.score.latencyMs ?? r.results[0].audio.firstSpeechMs, pauseCount: r.results.reduce((a, x) => a + x.audio.pauseCount, 0) }
    });
  }

  function endRound() {
    const S = D.session, R = D.round;
    const score = R.def.score(D.results, text, R.params);
    audience.applaud();
    const r = { round: S.round, drillId: R.drillId, def: R.def, params: R.params, results: D.results, score, date: new Date().toISOString(), entryId: S.id * 100 + S.round };
    S.rounds.push(r);
    saveRound(r);
    if (S.round < S.total) {
      D.phase = 'between';
      showView('between');
      $('between-label').textContent = `Round ${S.round} of ${S.total} complete${S.roulette ? ' · ' + R.def.name : ''}`;
      $('between-points').textContent = score.points;
      $('between-headline').textContent = score.headline;
      $('between-next').textContent = S.roulette ? `Next: spin for round ${S.round + 1}.` : `Next: round ${S.round + 1} of ${S.total}.`;
      startCountdown(5, S.roulette ? 'Spinning' : 'Next round', () => nextRound());
    } else finishSession();
  }

  function releaseAudio() {
    clearInterval(D.timer); clearInterval(D.countdown); clearTimeout(D.spinTimer);
    D.meter?.stop(); D.meter = null;
    D.captions?.stop(); D.captions = null;
    D.mic?.close(); D.mic = null;
  }

  function abortSession() {
    releaseAudio();
    D.phase = 'idle'; D.session = null;
    if (D.area) { renderIntro(); renderGuide(); audience.clear(); }
  }

  function finishSession() {
    releaseAudio();
    D.phase = 'idle';
    const S = D.session;
    renderGuide(); audience.clear();
    saveSessionEntry();
    renderResult();
    showView('result');
    App.renderHome?.();
    if (S.total > 1 && S.rounds.length < S.total) toast(`Session ended after ${S.rounds.length} of ${S.total} rounds`);
  }

  function saveSessionEntry() {
    const S = D.session;
    const sum = DR.sessionSummary(S.rounds.map((r) => ({ points: r.score.points, latencyMs: r.score.latencyMs })));
    if (S.roulette) {
      history.upsert(store, { id: S.id * 100, type: 'roulette-session', date: new Date(S.id).toISOString(), plannedRounds: S.total, rounds: S.rounds.map((r) => ({ drillId: r.drillId, name: r.def.name, points: r.score.points })), average: sum.average, best: sum.best });
    } else {
      history.upsert(store, { id: S.id * 100, type: 'drill-session', drillId: S.rounds[0].drillId, date: new Date(S.id).toISOString(), plannedRounds: S.total, rounds: sum.rounds, points: sum.points, average: sum.average, best: sum.best });
    }
    return sum;
  }

  function renderResult() {
    const S = D.session, last = S.rounds[S.rounds.length - 1];
    const sum = DR.sessionSummary(S.rounds.map((r) => ({ points: r.score.points, latencyMs: r.score.latencyMs })));
    const multi = S.rounds.length > 1;
    $('drill-result-name').textContent = S.roulette ? `🎲 Roulette · ${S.rounds.length} round${S.rounds.length === 1 ? '' : 's'}` : `${App.icons[last.drillId]} ${last.def.name}${multi ? ` · ${S.rounds.length} rounds` : ''}`;
    $('drill-points').textContent = multi ? sum.average : last.score.points;
    $('drill-points-label').textContent = multi ? 'average points per round' : 'game points';
    $('drill-headline').textContent = multi ? `Best round: ${sum.bestRound} with ${sum.best} points${sum.latencyMs != null ? ` · average time to first word ${s1(sum.latencyMs)}` : ''}` : last.score.headline;
    $('drill-rounds-table').innerHTML = multi ? '<table class="compare"><thead><tr><th>Round</th>' + (S.roulette ? '<th>Drill</th>' : '') + '<th>Points</th><th>First word</th></tr></thead><tbody>'
      + S.rounds.map((r) => `<tr><td>${r.round}</td>${S.roulette ? `<td>${App.icons[r.drillId]} ${esc(r.def.name)}</td>` : ''}<td class="${r.score.points === sum.best ? 'better' : ''}">${r.score.points}</td><td>${s1(r.score.latencyMs)}</td></tr>`).join('') + '</tbody></table>' : '';
    $('drill-details').innerHTML = (multi ? `<li><b>Last round${S.roulette ? ' (' + esc(last.def.name) + ')' : ''}:</b> ${esc(last.score.headline)}</li>` : '') + last.score.details.map((d) => '<li>' + esc(d) + '</li>').join('');
    const c = avgConfidence(last.results);
    $('drill-confidence').innerHTML = c == null ? '' : `Speaking confidence <b>${c}</b>/100${last.results.length > 1 ? ' (average of this round’s answers)' : ''}`;
    renderReview();
    const needs = last.results.some((r) => r.needsTranscript);
    $('drill-transcript-wrap').classList.toggle('hidden', !needs);
    if (needs) $('drill-transcript').value = last.results.map((r) => r.transcript).join(' ').trim();
  }

  function rescore() {
    const S = D.session; if (!S) return;
    const last = S.rounds[S.rounds.length - 1];
    const t = $('drill-transcript').value;
    last.results.forEach((r) => { if (r.needsTranscript) r.transcript = t; });
    last.score = last.def.score(last.results, text, last.params);
    saveRound(last); saveSessionEntry(); renderResult();
    toast('Re-scored');
  }

  /** Stop button and leaving the page: keep completed rounds, discard the one in progress. */
  function stop() {
    if (D.phase === 'idle') return;
    const S = D.session;
    if (S && S.rounds.length) finishSession();
    else { abortSession(); toast('Stopped — nothing saved'); }
  }

  /* The first question, prepared before you press Start so the board can show it ("New question" swaps it). */
  function preview(fresh = false) {
    const area = D.area;
    if (!area || area === 'roulette' || D.phase !== 'idle') return null;
    const params = paramsForRound(area), key = JSON.stringify(params);
    if (fresh || !D.preview || D.preview.drillId !== area || JSON.stringify(D.preview.params) !== key) {
      const stages = DR.drillDef(area).build({ params, rng: Math.random, pool: poolForRound(area) });
      D.preview = stages.length ? { drillId: area, params, stages } : null;
    }
    if (!D.preview) return null;
    const s = D.preview.stages[0];
    return { prompt: s.mystery ? '🎁 Your mystery item is revealed when you press Start.' : s.prompt + (s.keyMessage ? ` → bridge to “${s.keyMessage}”` : s.side ? ` (argue ${s.side === 'for' ? 'FOR' : 'AGAINST'})` : ''),
      speakSec: s.speakSec, count: D.preview.stages.length };
  }

  /* Mystery Pitch: five tips, each lighting up at its point in the pitch (0, 1/6, 5/12, 2/3 and 5/6 of the time) */
  const PITCH_TIPS = [['Catchy opener', 'grab their attention'], ['Describe it with fun words', '“sleek, metallic, ergonomic…”'], ['Make its function outrageously life-changing', 'go big!'], ['The problem it solves in their life', 'name the pain'], ['Call to action', '“Grab yours today!”']];
  function pitchTip(elapsed, total) {
    const at = [0, 1 / 6, 5 / 12, 2 / 3, 5 / 6].filter((f) => elapsed >= f * total).length - 1;
    const i = Math.max(0, at), [tip, hint] = PITCH_TIPS[i];
    return `Tip ${i + 1}/5: ${tip} (${hint})`;
  }

  /* ---------- Per-answer review: recording, grades, confidence and AI feedback ---------- */
  function answerMetrics(st) {
    const au = st.audio, tx = st.transcript || '', words = text.words(tx).length, f = text.fillers(tx);
    const elapsedS = Math.round((st.elapsedMs || 0) / 1000);
    const spanS = au?.speechSpanMs ? au.speechSpanMs / 1000 : elapsedS;
    return { firstSpeechMs: au ? au.firstSpeechMs : undefined, pauseCount: au?.pauseCount, longestPauseMs: au?.longestPauseMs, speechSpanMs: au?.speechSpanMs,
      elapsedS, onTime: st.signals && !st.canFinishEarly ? null : st.signals ? elapsedS >= st.signals.green : null,
      words, wpm: words && spanS ? text.wpm(words, spanS) : null, fillers: f.definite, possibleFillers: f.possible };
  }
  const answerConfidence = (st) => App.feedback.confidence(answerMetrics(st));
  function avgConfidence(results) {
    const v = results.map((x) => x.confidence).filter((x) => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }
  /** What the drill asks for, so AI feedback judges the answer as that exercise. */
  function activityOf(r, st) {
    const d = r.def;
    let t = `${d.name} drill (${d.skill}): ${d.summary}`;
    if (st.keyMessage) t += ` Bridge to the key message: "${st.keyMessage}".`;
    if (st.side) t += ` Argue ${st.side === 'for' ? 'FOR' : 'AGAINST'} only.`;
    if (st.targets) t += ` Use these words: ${st.targets.join(', ')}.`;
    t += ` Time limit about ${st.speakSec} seconds.`;
    return t.slice(0, 300);
  }
  const reviewList = () => (D.session ? D.session.rounds.flatMap((r) => r.results.map((st, i) => ({ r, st, i }))) : []);
  function renderReview() {
    const list = reviewList(), S = D.session;
    $('drill-review').classList.toggle('hidden', !list.length);
    if (!list.length) return;
    const multiRound = S.rounds.length > 1;
    $('drill-review-pick').innerHTML = list.map(({ r, st, i }, k) => {
      const c = st.confidence != null ? ` · confidence ${st.confidence}` : '';
      const where = (multiRound ? `Round ${r.round} · ` : '') + (r.results.length > 1 ? `${i + 1}. ` : '');
      return `<option value="${k}">${esc(where + st.prompt.slice(0, 70) + (st.prompt.length > 70 ? '…' : '') + c)}</option>`;
    }).join('');
    // Start on the first answer of the last round
    const last = S.rounds[S.rounds.length - 1];
    D.reviewSel = list.findIndex((x) => x.r === last);
    $('drill-review-pick').value = String(D.reviewSel);
    renderAnswer();
  }
  const current = () => reviewList()[D.reviewSel] || null;
  function renderAnswerGrades() {
    const cur = current(); if (!cur) return;
    const conf = answerConfidence(cur.st);
    cur.st.confidence = conf ? conf.score : null;
    $('drill-review-meter').innerHTML = App.feedback.meterHTML(conf);
    $('drill-review-metrics').innerHTML = App.feedback.tilesHTML(answerMetrics(cur.st));
  }
  async function renderAnswer() {
    const cur = current(); if (!cur) return;
    const { st } = cur;
    $('drill-review-prompt').textContent = st.prompt + (st.keyMessage ? ` → bridge to “${st.keyMessage}”` : st.side ? ` (argue ${st.side === 'for' ? 'for' : 'against'})` : st.targets ? ` (words: ${st.targets.join(', ')})` : '');
    $('drill-review-transcript').value = st.transcript || '';
    renderAnswerGrades();
    for (const [id, key, html] of [['drill-coach-output', 'ai', (d) => App.feedback.coachHTML(d)], ['drill-rewrite-output', 'rewrite', (d) => App.feedback.rewriteHTML(d.from, d, text, 'drill-rewrite')], ['drill-example-output', 'example', (d) => `<b>An AI example answer</b><p style="white-space:pre-line">${esc(d.example)}</p><p class="note">One possible answer, written by AI. Use it for ideas, then try again in your own words.</p>`]]) {
      const out = $(id);
      out.classList.toggle('hidden', !st[key]);
      out.innerHTML = st[key] ? html(st[key]) : '';
    }
    if (st.rewrite) App.feedback.wireRewrite('drill-rewrite');
    const pb = $('drill-playback'), link = $('drill-save-audio');
    if (D.recUrl) { URL.revokeObjectURL(D.recUrl); D.recUrl = null; }
    if (!st.blob && st.blobReady) await st.blobReady;
    if (current()?.st !== st) return; // another answer was picked while the recording finished
    if (st.blob) {
      D.recUrl = URL.createObjectURL(st.blob);
      pb.src = D.recUrl; pb.classList.remove('hidden');
      link.href = D.recUrl; link.download = `${cur.r.def.name.replace(/\W+/g, '-').toLowerCase()}-answer-${Date.now()}${st.blob.type.includes('mp4') ? '.m4a' : '.webm'}`; link.classList.remove('hidden');
    } else { pb.removeAttribute('src'); pb.classList.add('hidden'); link.classList.add('hidden'); }
    updateAI();
  }
  function updateAI() {
    const cur = current(), on = App.ai.available;
    const why = on ? '' : (App.ai.serverRunning ? 'Add your own API key in Settings, or start the server with OPENAI_API_KEY, to enable AI features.' : 'Run the app with "node server.js" to enable AI features (see README).');
    $('drill-transcribe').disabled = !(on && cur?.st.blob);
    for (const id of ['drill-coach', 'drill-rewrite', 'drill-example', 'drill-theme-generate']) { $(id).disabled = !on; $(id).title = why; }
    $('drill-transcribe').title = why || (cur?.st.blob ? '' : 'Turn on “Record and measure my speech” to record your answers.');
    const st = $('drill-theme-status');
    if (!on) st.textContent = 'AI is not available: ' + why;
    else if (st.dataset.state !== 'msg') st.textContent = 'New items are added to this library and marked “Mine”.';
  }
  function saveAnswerRound(cur) { saveRound(cur.r); }
  async function aiTask(btn, label, busy, outId, work) {
    const b = $(btn), out = $(outId);
    b.disabled = true; b.textContent = busy;
    out.classList.remove('hidden'); out.textContent = busy;
    try { await work(out); } catch (e) { out.textContent = 'Could not complete this: ' + e.message; }
    finally { b.textContent = label; updateAI(); }
  }
  function readTranscript(cur) { cur.st.transcript = $('drill-review-transcript').value; return cur.st.transcript.trim(); }
  async function transcribeAnswer() {
    const cur = current(); if (!cur?.st.blob) return;
    await aiTask('drill-transcribe', 'Transcribe with AI', 'Transcribing…', 'drill-coach-output', async (out) => {
      const t = await App.ai.transcribe(cur.st.blob, Math.round((cur.st.elapsedMs || 0) / 1000));
      cur.st.transcript = t; $('drill-review-transcript').value = t;
      renderAnswerGrades(); saveAnswerRound(cur);
      out.classList.toggle('hidden', !cur.st.ai); out.innerHTML = cur.st.ai ? App.feedback.coachHTML(cur.st.ai) : '';
      toast('Transcription added');
    });
  }
  async function coachAnswer() {
    const cur = current(); if (!cur) return;
    if (!readTranscript(cur)) return toast('Add a transcript first, or use Transcribe with AI');
    const m = answerMetrics(cur.st);
    await aiTask('drill-coach', 'Get AI coaching', 'Analysing…', 'drill-coach-output', async (out) => {
      const d = await App.ai.coach({ topic: cur.st.prompt, category: cur.r.def.name, structure: 'prep', transcript: cur.st.transcript, targetSeconds: Math.max(15, cur.st.speakSec),
        activity: activityOf(cur.r, cur.st),
        metrics: { speakingSeconds: m.elapsedS, secondsToFirstWord: m.firstSpeechMs != null ? m.firstSpeechMs / 1000 : null, pausesOver2s: m.pauseCount ?? null, longestPauseSeconds: m.longestPauseMs != null ? m.longestPauseMs / 1000 : null, wordsPerMinute: m.wpm, fillerWords: m.fillers, finish: '' } });
      cur.st.ai = d; out.innerHTML = App.feedback.coachHTML(d); saveAnswerRound(cur);
    });
  }
  async function rewriteAnswer() {
    const cur = current(); if (!cur) return;
    const t = readTranscript(cur);
    if (text.words(t).length < 8) return toast('Add a transcript of at least a sentence or two first (captions, Transcribe with AI, or type it)');
    await aiTask('drill-rewrite', 'Show a better version', 'Rewriting…', 'drill-rewrite-output', async (out) => {
      const d = await App.ai.rewrite({ topic: cur.st.prompt, structure: 'prep', transcript: t, targetSeconds: Math.max(15, cur.st.speakSec), activity: activityOf(cur.r, cur.st) });
      cur.st.rewrite = { ...d, from: t };
      out.innerHTML = App.feedback.rewriteHTML(t, d, text, 'drill-rewrite'); App.feedback.wireRewrite('drill-rewrite');
    });
  }
  async function exampleAnswer() {
    const cur = current(); if (!cur) return;
    await aiTask('drill-example', 'Show an AI example', 'Writing an example…', 'drill-example-output', async (out) => {
      const d = await App.ai.example({ topic: cur.st.prompt, category: cur.r.def.name, structure: 'prep', targetSeconds: Math.max(15, cur.st.speakSec), activity: activityOf(cur.r, cur.st) });
      cur.st.example = d;
      out.innerHTML = `<b>An AI example answer</b><p style="white-space:pre-line">${esc(d.example)}</p><p class="note">One possible answer, written by AI. Use it for ideas, then try again in your own words.</p>`;
    });
  }

  /* ---------- AI: add library items from a theme ---------- */
  const KIND = { questions: 'questions', topics: 'questions', statements: 'debate', words: 'words', messages: 'messages', items: 'items' };
  function themeMsg(t) { $('drill-theme-status').textContent = t; $('drill-theme-status').dataset.state = 'msg'; }
  async function generateItems() {
    const area = D.area; if (area === 'roulette') return;
    const theme = $('drill-theme-input').value.trim();
    if (theme.length < 2) { $('drill-theme-input').focus(); return toast('Type a theme first, for example “job interviews”'); }
    const def = DR.drills[area], col = def.collections.find((c) => c.id === D.libCol), count = Number($('drill-theme-count').value) || 8;
    const b = $('drill-theme-generate');
    b.disabled = true; b.textContent = 'Generating…'; themeMsg(`Writing ${col.noun}s about “${theme}”…`);
    try {
      const d = await App.ai.topics({ theme, count, difficulty: 'Mixed', kind: KIND[col.id] || 'questions' });
      let added = 0;
      for (const t of d.topics) if (LIB.add(store, area, col.id, t.question, baseItems(area, col.id)).ok) added++;
      if (!added) themeMsg(`Those ${col.noun}s are already in your library. Try a different theme.`);
      else {
        themeMsg(`Added ${added} ${col.noun}${added === 1 ? '' : 's'} about “${theme}”. They’re marked Mine and will come up in ${def.name}.`);
        $('drill-theme-input').value = ''; $('drill-library-filter').value = 'mine'; $('drill-library-search').value = '';
      }
      renderLibrary();
    } catch (e) { themeMsg('Could not generate: ' + e.message); }
    finally { b.textContent = 'Generate'; updateAI(); }
  }

  /* ---------- Library ---------- */
  function renderLibrary() {
    const area = D.area;
    const isR = area === 'roulette';
    $('drill-library-title').textContent = isR ? 'Drills on the wheel' : 'Library';
    for (const id of ['drill-library-add-row', 'drill-library-tabs', 'drill-theme-row']) $(id).classList.toggle('hidden', isR);
    updateAI();
    $('drill-library-search').closest('.settings').classList.toggle('hidden', isR);
    if (isR) {
      const inc = new Set(included());
      $('drill-library-intro').textContent = 'Choose which drills Roulette can land on. At least one must stay on. Each drill’s prompts come from its own library.';
      $('drill-library-counts').textContent = `${inc.size} of ${CANDIDATES.length} on the wheel`;
      $('drill-library-list').innerHTML = CANDIDATES.map((d) => `<div class="lib-row${inc.has(d.id) ? '' : ' hidden-item'}"><div><div class="lib-text">${App.icons[d.id]} ${esc(d.name)}</div><div class="tiny muted">${esc(d.skill)}</div></div>`
        + `<div class="lib-actions"><button class="secondary" data-wheel="${d.id}" aria-pressed="${inc.has(d.id)}">${inc.has(d.id) ? 'Remove from wheel' : 'Add to wheel'}</button></div></div>`).join('');
      return;
    }
    const def = DR.drills[area];
    D.libCol = def.collections.some((c) => c.id === D.libCol) ? D.libCol : def.collections[0].id;
    const col = def.collections.find((c) => c.id === D.libCol);
    $('drill-library-tabs').innerHTML = def.collections.length > 1 ? def.collections.map((c) => `<button type="button" class="choice" role="tab" aria-selected="${c.id === col.id}" data-col="${c.id}">${esc(c.label)}</button>`).join('') : '';
    $('drill-library-intro').textContent = `${def.name} picks from this library. Add your own ${col.noun}s and hide any you don't want; changes are saved in this browser.`;
    $('drill-library-add').placeholder = `Add your own ${col.noun}`;
    $('drill-theme-label').textContent = `Add ${col.noun}s from a theme (AI)`;
    $('drill-theme-generate').textContent = 'Generate';
    const base = baseItems(area, col.id), items = LIB.list(store, area, col.id, base);
    const c = LIB.counts(store, area, col.id, base);
    const term = $('drill-library-search').value.trim().toLowerCase(), show = $('drill-library-filter').value;
    const shown = items.filter((x) => x.text.toLowerCase().includes(term) && (show === 'all' || (show === 'visible' && !x.hidden) || (show === 'hidden' && x.hidden) || (show === 'mine' && x.mine)));
    $('drill-library-counts').textContent = `${col.label}: ${c.visible} in use · ${c.mine} added by you · ${c.hidden} hidden${shown.length !== items.length ? ` · showing ${shown.length}` : ''}`;
    $('drill-library-list').innerHTML = shown.slice(0, 400).map((x, i) => `<div class="lib-row${x.hidden ? ' hidden-item' : ''}"><div><span class="lib-text">${esc(x.text)}</span>${x.tag ? `<span class="lib-tag">${esc(x.tag)}</span>` : ''}</div>`
      + `<div class="lib-actions"><button class="secondary" data-libhide="${i}" aria-pressed="${x.hidden}">${x.hidden ? 'Show' : 'Hide'}</button>${x.mine ? `<button class="secondary" data-libdel="${i}" aria-label="Delete">✕</button>` : ''}</div></div>`).join('')
      || '<p class="muted">Nothing to show.</p>';
    D.libShown = shown;
  }
  function addLibItem() {
    const area = D.area; if (area === 'roulette') return;
    const r = LIB.add(store, area, D.libCol, $('drill-library-add').value, baseItems(area, D.libCol));
    toast(r.reason || 'Added');
    if (r.ok) { $('drill-library-add').value = ''; $('drill-library-filter').value = 'visible'; }
    renderLibrary();
  }

  /* ---------- Progress ---------- */
  function renderProgress() {
    const area = D.area, all = history.read(store);
    $('drill-progress-title').textContent = 'Progress';
    if (area === 'roulette') {
      const rs = history.rouletteStats(all);
      const sessions = all.filter((x) => x.type === 'roulette-session');
      const fav = Object.entries(rs.drillCounts).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${DR.drillDef(id)?.name || id} ${n}`).join(' · ');
      $('drill-progress-insights').innerHTML = rs.sessions ? `<strong>${pl(rs.sessions, 'roulette session')}</strong> · best average <strong>${rs.best}</strong> · recent average <strong>${Math.round(rs.recentAvg)}</strong><br>Rounds by drill: ${esc(fav)}` : 'Play a Roulette session to see your progress here.';
      $('drill-progress-list').innerHTML = sessions.map((x) => `<div class="questionrow"><div><div class="tiny muted">${esc(new Date(x.date).toLocaleString())}</div><div><b>Average ${x.average}</b> over ${x.rounds.length} round${x.rounds.length === 1 ? '' : 's'}</div>`
        + `<div class="tiny">${x.rounds.map((r) => `${App.icons[r.drillId] || ''} ${esc(r.name)} ${r.points}`).join(' · ')}</div></div><button class="secondary" data-delsession="${x.id}" aria-label="Delete">✕</button></div>`).join('') + clearButton();
      return;
    }
    const st = history.drillStats(all, area);
    const f = (v, d = 0) => (v == null ? '—' : v.toFixed(d));
    $('drill-progress-insights').innerHTML = st.rounds ? `<strong>${pl(st.rounds, 'round')}</strong> in <strong>${pl(st.sessions || st.rounds, 'session')}</strong> · best <strong>${st.best}</strong> points · <strong>${pl(st.days, 'practice day')}</strong>`
      + `<br>Average points (last 5 rounds): <strong>${f(st.recentAvg)}</strong>${st.priorAvg != null ? ` · previous 5: ${f(st.priorAvg)}` : ''}`
      + (st.recentLatency != null ? `<br>Time to first word (last 5 rounds): <strong>${f(st.recentLatency, 1)}s</strong>` : '')
      + (st.recentConfidence != null ? `<br>Speaking confidence (last 5 rounds): <strong>${f(st.recentConfidence)}</strong>/100${st.priorConfidence != null ? ` · previous 5: ${f(st.priorConfidence)}` : ''}` : '')
      + '<br><span class="note">Points are game points for motivation, not a formal assessment.</span>' : `Play ${DR.drills[area].name} to see your progress here.`;
    // Group rounds by session
    const rounds = all.filter((x) => x.type === 'drill' && x.drillId === area);
    const groups = new Map();
    for (const r of rounds) { const k = r.sessionId || r.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    $('drill-progress-list').innerHTML = [...groups].map(([k, rs]) => {
      rs.sort((a, b) => (a.round || 0) - (b.round || 0));
      const avg = Math.round(rs.reduce((a, r) => a + r.points, 0) / rs.length);
      return `<div class="questionrow"><div><div class="tiny muted">${esc(new Date(rs[0].date).toLocaleString())}${rs[0].via === 'roulette' ? ' · via Roulette' : ''}</div>`
        + `<div><b>${rs.length > 1 ? `${rs.length} rounds · average ${avg}` : `${rs[0].points} points`}</b>${rs.length > 1 ? ` <span class="tiny">(${rs.map((r) => r.points).join(' · ')})</span>` : ''}</div>`
        + `<div class="muted tiny">${esc(rs[rs.length - 1].headline || '')}${rs.some((r) => r.confidence != null) ? ` · confidence ${rs.map((r) => r.confidence ?? '—').join(' · ')}` : ''}</div></div><button class="secondary" data-delgroup="${k}" aria-label="Delete">✕</button></div>`;
    }).join('') + clearButton();
  }
  const clearButton = () => `<div class="controls"><button class="secondary" id="drill-progress-clear">Clear ${D.area === 'roulette' ? 'Roulette' : esc(DR.drills[D.area].name)} history</button></div>`;

  /* ---------- Settings ---------- */
  function renderSettings() {
    const area = D.area, def = defOf(area), p = paramsOf(area);
    $('drill-more').classList.toggle('hidden', !def.params.some((q) => !q.setup));
    $('drill-settings-form').innerHTML = def.params.filter((q) => !q.setup).map((q) => `<label><span class="label">${esc(q.label)}</span><select data-param="${q.id}">`
      + q.options.map(([v, l]) => `<option value="${esc(String(v))}"${v === p[q.id] ? ' selected' : ''}>${esc(l)}</option>`).join('') + `</select>${q.help ? `<span class="note">${esc(q.help)}</span>` : ''}</label>`).join('');
    $('drill-settings-note').textContent = (area === 'roulette' ? 'Each drill Roulette lands on uses that drill’s own setup; the Impromptu round uses topics from Impromptu Studio’s library.'
        : def.params.some((q) => q.id === 'questions' || q.id === 'words') ? `Each round: ${def.perRound(p)}.` : `This drill uses one prompt per round (${def.perRound(p)}); choose more rounds to play more.`);
  }

  /* ---------- Wiring ---------- */
  function init() {
    $('drill-start').onclick = startFromIntro;
    $('drill-setup-form').onchange = (e) => {
      const sel = e.target.closest('[data-setup]'); if (!sel) return;
      const q = defOf(D.area).params.find((x) => x.id === sel.dataset.setup);
      const opt = q.options.find(([v]) => String(v) === sel.value);
      if (!opt) return;
      const rounds = $('drill-rounds').value;
      saveParam(D.area, q.id, opt[0]);
      renderIntro();
      $('drill-rounds').value = rounds;
    };
    $('drill-structure').onchange = () => { D.structSel = D.structSel || {}; D.structSel[guideKey()] = $('drill-structure').value; renderGuide(); };
    prefs.onChange((name) => { if (name === 'liveReactions' || name === '*') audience.render(); });
    $('drill-stop').onclick = stop;
    $('drill-done').onclick = () => { if (D.phase === 'speaking') endStage(); };
    $('between-end').onclick = () => { clearInterval(D.countdown); clearTimeout(D.spinTimer); D.session && D.session.rounds.length ? finishSession() : abortSession(); };
    $('drill-again').onclick = () => { D.landed = null; renderIntro(); };
    $('drill-back').onclick = () => { D.landed = null; renderIntro(); };
    $('drill-rescore').onclick = rescore;
    $('roulette-modes').onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) { D.rouletteMode = b.dataset.mode; renderIntro(); } };
    $('drill-library-add-btn').onclick = addLibItem;
    $('drill-theme-generate').onclick = generateItems;
    $('drill-theme-input').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); generateItems(); } };
    $('drill-review-pick').onchange = () => { D.reviewSel = Number($('drill-review-pick').value); renderAnswer(); };
    let typing = null;
    $('drill-review-transcript').oninput = () => { const cur = current(); if (!cur) return; cur.st.transcript = $('drill-review-transcript').value; clearTimeout(typing); typing = setTimeout(() => { renderAnswerGrades(); saveAnswerRound(cur); }, 400); };
    $('drill-transcribe').onclick = transcribeAnswer;
    $('drill-coach').onclick = coachAnswer;
    $('drill-rewrite').onclick = rewriteAnswer;
    $('drill-example').onclick = exampleAnswer;
    $('drill-library-add').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addLibItem(); } };
    $('drill-library-search').oninput = renderLibrary;
    $('drill-library-filter').onchange = renderLibrary;
    $('drill-library-tabs').onclick = (e) => { const b = e.target.closest('[data-col]'); if (b) { D.libCol = b.dataset.col; $('drill-library-search').value = ''; renderLibrary(); } };
    $('drill-library-list').onclick = (e) => {
      const w = e.target.closest('[data-wheel]');
      if (w) {
        const ex = new Set(prefs.get('rouletteExclude') || []);
        if (ex.has(w.dataset.wheel)) ex.delete(w.dataset.wheel);
        else if (CANDIDATES.length - ex.size <= 1) return toast('Keep at least one drill on the wheel');
        else ex.add(w.dataset.wheel);
        prefs.set('rouletteExclude', [...ex]); renderLibrary(); return;
      }
      const h = e.target.closest('[data-libhide]'), d = e.target.closest('[data-libdel]');
      if (h) { const it = D.libShown[Number(h.dataset.libhide)]; LIB.setHidden(store, D.area, D.libCol, it.text, !it.hidden); renderLibrary(); }
      if (d && confirm('Delete this item you added?')) { const it = D.libShown[Number(d.dataset.libdel)]; LIB.removeOwn(store, D.area, D.libCol, it.text); renderLibrary(); }
    };
    $('drill-progress-list').onclick = (e) => {
      const g = e.target.closest('[data-delgroup]'), s = e.target.closest('[data-delsession]');
      if (g && confirm('Delete this session from your history?')) {
        const k = Number(g.dataset.delgroup);
        history.write(store, history.read(store).filter((x) => !(x.id === k || x.sessionId === k || (x.type === 'drill-session' && x.id === k * 100))));
        renderProgress();
      }
      if (s && confirm('Delete this roulette session? Its rounds stay in each drill’s progress.')) { history.remove(store, Number(s.dataset.delsession)); renderProgress(); }
      if (e.target.id === 'drill-progress-clear' && confirm('Delete all of this history from this browser?')) {
        const area = D.area;
        history.write(store, history.read(store).filter((x) => area === 'roulette' ? x.type !== 'roulette-session' : !((x.type === 'drill' || x.type === 'drill-session') && x.drillId === area)));
        renderProgress();
      }
    };
    $('drill-settings-form').onchange = (e) => {
      const sel = e.target.closest('[data-param]'); if (!sel) return;
      const q = defOf(D.area).params.find((x) => x.id === sel.dataset.param);
      const opt = q.options.find(([v]) => String(v) === sel.value);
      if (opt) { saveParam(D.area, q.id, opt[0]); renderSettings(); toast('Saved'); }
    };
    $('drill-settings-reset').onclick = () => {
      const all = { ...allSaved() }; delete all[D.area]; prefs.set('drillSettings', all);
      if (D.area === 'roulette') prefs.set('rouletteExclude', []);
      renderSettings(); toast('Defaults restored');
    };
  }

  App.drillsUI = { init, show, title, stop, isBusy: () => D.phase !== 'idle', renderList: () => {}, updateAI, preview,
    perRound: () => { const a = D.area; if (!a || a === 'roulette') return ''; const def = DR.drillDef(a); return def.perRound(paramsForRound(a)); } };
})();
