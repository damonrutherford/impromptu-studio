/* Practice screen: one flow from Start → preparation → speaking (auto-recorded and measured) → results → try again. */
'use strict';
(function () {
  const App = window.App;
  const { $, esc, toast, secs, prefs } = App.ui;
  const { timing, analysis, text, history } = App;
  const allTopics = () => [...window.APP_TOPICS, ...App.customTopics.read(App.ui.store)];
  const CFG = App.config.audio;

  const S = {
    topic: null, phase: 'idle', started: 0, timer: null,
    mic: null, meter: null, tracker: null, levels: [], captions: null, recordingOn: false,
    attempts: [], current: null, busy: false, reactTimer: null
  };

  const running = () => S.phase === 'prep' || S.phase === 'speaking';

  /* ---------- Settings on the practice panel ---------- */
  const duration = () => Number($('duration').value);
  const prepSecs = () => Number($('prep').value);
  const presetId = () => $('preset').value;
  const thresholds = () => timing.thresholds(presetId(), duration());

  function applyPreset() {
    const p = timing.presets[presetId()];
    if (p.fixedDuration) { $('duration').value = String(p.fixedDuration); $('duration').disabled = true; } else $('duration').disabled = false;
    if (S.phase === 'idle' || S.phase === 'done') renderClock(0);
  }

  /* ---------- Clock & signals ---------- */
  function renderClock(elapsed) {
    const t = thresholds();
    const dir = prefs.get('timerDirection');
    const total = S.phase === 'prep' ? prepSecs() : t.red;
    $('clock').textContent = S.phase === 'done' ? timing.mmss(elapsed) : timing.clockText(elapsed, total, dir);
    const sig = timing.signal(S.phase, elapsed, t, prepSecs());
    const fill = $('timer-fill');
    fill.style.width = sig.percent + '%';
    fill.className = 'timer-fill ' + sig.colour;
    $('timing-label').textContent = sig.label;
    $('timer-track').setAttribute('aria-valuenow', String(sig.percent));
    $('timer-track').setAttribute('aria-valuetext', sig.label);
  }
  const setStatus = (s) => ($('status').textContent = s);
  const cue = (s) => ($('live-cue').textContent = s);

  /* ---------- Audience ---------- */
  // Virtual audience is shared with the drills (js/audience.js).
  const audience = App.audience.create({ view: 'audience-view', caption: 'audience-caption', message: 'react-message' });
  const renderAudience = () => audience.render();
  const audienceReact = (kind) => audience.react(kind);

  /* ---------- Structures ---------- */
  function renderStructure() {
    const st = App.structures.byId[$('structure').value] || App.structures.byId.prep;
    $('structure-guide').innerHTML = `<p class="structure-when">${esc(st.when)}</p><ol class="list">`
      + st.steps.map(([label, hint]) => `<li><b>${esc(label)}</b> — ${esc(hint)}</li>`).join('') + '</ol>';
    $('model').innerHTML = `<div class="example-q">Example question: “${esc(st.example.question)}”</div>`
      + st.example.parts.map(([label, txt]) => `<div class="example-label">${esc(label)}</div><p class="example-text">${esc(txt)}</p>`).join('');
  }

  /* ---------- Question selection ---------- */
  function chooseQuestion(id, keepSession) {
    if (S.phase === 'prep' || S.phase === 'speaking') abort();
    if (!keepSession) S.session = null;
    const TOPICS = allTopics();
    const hidden = App.libraries.hiddenSet(App.ui.store, 'impromptu', 'questions');
    let pool = TOPICS.filter((q) => !hidden.has(q.question.toLowerCase()) && ($('category').value === 'All' || q.category === $('category').value) && ($('difficulty').value === 'All' || q.difficulty === $('difficulty').value));
    let q;
    if (id) q = TOPICS.find((x) => x.id === id);
    else {
      if (!pool.length) return toast('No topics match those filters. Try another category or level.');
      if (prefs.get('selection') === 'new') {
        const seen = new Set(history.read(App.ui.store).map((x) => x.topicId));
        const fresh = pool.filter((x) => !seen.has(x.id));
        if (fresh.length) pool = fresh;
      }
      const others = pool.filter((x) => !S.topic || x.id !== S.topic.id);
      const from = others.length ? others : pool;
      q = from[Math.floor(Math.random() * from.length)];
    }
    S.topic = q; S.attempts = []; S.current = null; S.phase = 'idle';
    renderRoundChip();
    $('session-summary').classList.add('hidden');
    $('topic').textContent = q.question;
    $('topic-number').textContent = '#' + q.id;
    $('cat-chip').textContent = q.category;
    $('level-chip').textContent = q.difficulty;
    $('start').disabled = false; $('finish').disabled = true;
    $('result-panel').classList.add('hidden');
    $('example-ai-result').classList.add('hidden');
    $('rewrite-output').classList.add('hidden');
    $('model-details').open = false;
    cue(''); $('live-caption').textContent = ''; $('react-message').textContent = '';
    setStatus('Ready to practise');
    renderAudience(); renderStructure(); renderClock(0);
  }

  /* ---------- Session flow ---------- */
  async function start() {
    if (!S.topic || S.phase === 'prep' || S.phase === 'speaking' || S.busy) return;
    if (App.drillsUI?.isBusy()) return toast('Finish or stop the drill first');
    S.busy = true;
    $('start').disabled = true;
    cue(''); $('live-caption').textContent = ''; $('react-message').textContent = '';
    renderAudience();
    S.recordingOn = false;
    if ($('auto-record').checked) {
      if (!App.audio.Mic.supported()) toast('This browser cannot use the microphone here. Timing will still run.');
      else {
        try {
          S.mic = await new App.audio.Mic().open();
          S.recordingOn = true;
        } catch (e) {
          toast('Microphone unavailable (' + (e?.message || 'permission denied') + '). Timing will still run.');
          S.mic = null;
        }
      }
    }
    S.levels = [];
    S.tracker = new analysis.LiveTracker({ frameMs: CFG.frameMs, pauseMs: CFG.liveReactionPauseMs, minRms: CFG.minRms });
    if (S.mic) {
      S.meter = new App.audio.Meter(S.mic, CFG.frameMs, onFrame);
      S.meter.start();
    }
    const wanted = Number($('practice-rounds').value) || 1;
    if (!S.session || S.session.done) S.session = { total: wanted, round: 1, results: [], done: false };
    renderRoundChip();
    S.current = { n: S.attempts.length + 1, transcript: '', audio: null, blob: null, ai: null, firstWordLive: null, entryId: null };
    $('finish').disabled = false;
    S.busy = false;
    if (prepSecs() > 0) phaseGo('prep'); else beginSpeaking();
    clearInterval(S.timer);
    S.timer = setInterval(tick, 200);
  }

  function phaseGo(phase) {
    S.phase = phase; S.started = Date.now();
    setStatus(phase === 'prep' ? 'Prepare your answer' : 'Speak now');
    renderClock(0);
  }

  function beginSpeaking() {
    phaseGo('speaking');
    S.levels = [];
    S.tracker.reset();
    if (S.mic) S.mic.startRecording();
    if (S.recordingOn) cue('Listening… start whenever you are ready.');
    if (prefs.get('browserSpeech') && App.audio.Captions.supported()) {
      S.captions = new App.audio.Captions((final, interim) => {
        S.current.transcript = final;
        $('live-caption').textContent = (final + ' ' + interim).trim().slice(-180);
      });
      S.captions.start('');
    }
  }

  function onFrame(level) {
    if (S.phase === 'prep') return S.tracker.calibrate(level);
    if (S.phase !== 'speaking') return;
    S.levels.push(level);
    for (const ev of S.tracker.feed(level)) {
      if (ev.type === 'speech-start') {
        S.current.firstWordLive = ev.atMs;
        cue(`First words after ${secs(ev.atMs)}${ev.atMs <= 3000 ? ' — quick start!' : ''}`);
      } else audienceReact(ev.type);
    }
  }

  function tick() {
    const elapsed = Math.floor((Date.now() - S.started) / 1000);
    if (S.phase === 'prep') {
      if (elapsed >= prepSecs()) beginSpeaking(); else renderClock(elapsed);
    } else if (S.phase === 'speaking') {
      renderClock(elapsed);
      if (elapsed >= thresholds().stop) finish();
    }
  }

  function releaseAudio() {
    S.meter?.stop(); S.meter = null;
    S.captions?.stop(); S.captions = null;
    S.mic?.close(); S.mic = null;
  }

  /** Stop without producing a result (e.g. changing question mid-session, or stopping during preparation). */
  function abort() {
    clearInterval(S.timer);
    releaseAudio();
    S.phase = 'idle';
    $('start').disabled = !S.topic; $('finish').disabled = true;
    setStatus('Stopped'); cue('');
    renderClock(0);
  }

  async function finish() {
    if (S.phase === 'prep') { abort(); setStatus('Preparation stopped — press Start when ready'); return; }
    if (S.phase !== 'speaking') return;
    clearInterval(S.timer);
    const elapsedMs = Date.now() - S.started;
    S.phase = 'done';
    $('finish').disabled = true;
    S.meter?.stop(); S.meter = null;
    const finalCaptions = S.captions ? S.captions.stop() : '';
    S.captions = null;
    const blob = S.mic ? await S.mic.stopRecording() : null;
    S.mic?.close(); S.mic = null;

    const a = S.current;
    a.elapsed = Math.round(elapsedMs / 1000);
    a.question = S.topic.question;
    a.thresholds = thresholds();
    a.preset = presetId();
    a.date = new Date().toISOString();
    a.targetSeconds = a.thresholds.red;
    a.transcript = finalCaptions || a.transcript || '';
    a.blob = blob;
    a.audio = S.recordingOn ? analysis.analyseLevels(S.levels, { frameMs: CFG.frameMs, pauseMs: CFG.pauseMs, minRms: CFG.minRms }) : null;
    a.verdict = timing.finishVerdict(a.elapsed, a.thresholds);
    S.attempts.push(a);
    if (S.session) {
      a.round = S.session.round; a.rounds = S.session.total;
      S.session.results[S.session.round - 1] = a;
      if (S.session.round >= S.session.total) S.session.done = true;
    }

    renderClock(a.elapsed);
    setStatus('Done — review your result');
    cue(''); $('live-caption').textContent = '';
    $('start').disabled = false;
    showResult();
    if (prefs.get('autoSave')) save(true);
    if (prefs.get('autoAI') && App.ai.available) await runAutoAI();
  }

  /* ---------- Results ---------- */
  function metricsFor(a) {
    const w = text.words(a.transcript).length;
    const spanS = a.audio && a.audio.speechSpanMs >= 10000 ? a.audio.speechSpanMs / 1000 : a.elapsed;
    const f = text.fillers(a.transcript);
    return { words: w, wpm: w ? text.wpm(w, spanS) : null, fillers: f };
  }

  function setMetric(id, value, cls) {
    const el = $(id);
    el.querySelector('strong').textContent = value;
    el.className = 'metric' + (cls ? ' ' + cls : '');
  }

  function renderMetrics() {
    const a = S.current; if (!a || !a.thresholds) return;
    const m = metricsFor(a);
    const au = a.audio;
    setMetric('m-first', au ? (au.firstSpeechMs == null ? 'none' : secs(au.firstSpeechMs)) : '—', au && au.firstSpeechMs != null ? (au.firstSpeechMs <= 3000 ? 'good' : au.firstSpeechMs > 6000 ? 'warn' : '') : '');
    setMetric('m-time', timing.mmss(a.elapsed), a.verdict.code === 'ok' ? 'good' : 'warn');
    setMetric('m-pauses', au ? String(au.pauseCount) : '—', au ? (au.pauseCount === 0 ? 'good' : au.pauseCount > 3 ? 'warn' : '') : '');
    setMetric('m-longest', au ? secs(au.longestPauseMs) : '—', au && au.longestPauseMs >= 4000 ? 'warn' : '');
    setMetric('m-wpm', m.wpm ?? '—', m.wpm && (m.wpm < 100 || m.wpm > 175) ? 'warn' : '');
    setMetric('m-fillers', m.words ? (m.fillers.possible ? `${m.fillers.definite} + ${m.fillers.possible}?` : String(m.fillers.definite)) : '—');
    $('metrics-note').textContent = au
      ? 'Timing figures are estimated from microphone loudness; background noise can affect them. Fillers shown as “definite + possible?”. Live captions often leave out “um” and “uh”.'
      : 'Turn on “Record and measure my speech” to measure time to first word and pauses. Words per minute and fillers need a transcript.';
  }

  function showResult() {
    const a = S.current;
    $('result-panel').classList.remove('hidden');
    $('attempt-label').textContent = (a.rounds > 1 ? `· round ${a.round} of ${a.rounds}` : '') + ` · attempt ${a.n} at “${S.topic.question}”`;
    renderRoundButtons();
    $('finish-verdict').innerHTML = `<span class="chip ${a.verdict.code === 'ok' ? 'good' : 'warn'}">${esc(a.verdict.text)}</span>`;
    $('transcript').value = a.transcript;
    const pb = $('playback'), link = $('save-audio');
    if (S.recUrl) URL.revokeObjectURL(S.recUrl);
    if (a.blob) {
      S.recUrl = URL.createObjectURL(a.blob);
      pb.src = S.recUrl; pb.classList.remove('hidden');
      link.href = S.recUrl; link.download = 'practice-' + Date.now() + (a.blob.type.includes('mp4') ? '.m4a' : '.webm'); link.classList.remove('hidden');
    } else { pb.classList.add('hidden'); link.classList.add('hidden'); }
    $('ai-feedback-output').classList.add('hidden');
    $('rewrite-output').classList.add('hidden');
    updateAIButtons();
    $('save').classList.toggle('hidden', !!prefs.get('autoSave'));
    renderMetrics();
    localFeedback();
    renderCompare();
    $('result-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function localFeedback() {
    const a = S.current; if (!a) return;
    const m = metricsFor(a), au = a.audio, r = [];
    if (au) {
      if (au.firstSpeechMs == null) r.push('No speech was detected. Check that the right microphone is selected and not muted.');
      else if (au.firstSpeechMs <= 3000) r.push(`You started speaking after ${secs(au.firstSpeechMs)} — a confident, quick start.`);
      else r.push(`You took ${secs(au.firstSpeechMs)} to start. Try a rescue opener such as “My first thought is…” to begin within 3 seconds while you think.`);
      if (au.pauseCount === 0 && au.firstSpeechMs != null) r.push('No pauses of 2 seconds or more — good flow.');
      else if (au.pauseCount > 0) r.push(`${au.pauseCount} pause${au.pauseCount > 1 ? 's' : ''} of 2 seconds or more (longest ${secs(au.longestPauseMs)}). A short, deliberate pause is fine; long ones usually mean you lost your thread — keep a simple structure in mind.`);
    }
    if (a.verdict.code === 'short') r.push('You finished before the green signal. Develop your example further, or add a second reason.');
    else if (a.verdict.code === 'ok') r.push('You finished inside the timing window.');
    else r.push('You ran past red. Practise signalling your conclusion when amber appears.');
    if (m.words) {
      r.push(m.words < 35 ? 'Your transcript is brief — try adding one reason and one concrete example.' : m.words > 300 ? 'You covered a lot of ground. Consider focusing on one main message.' : 'There is enough material here to review your structure.');
      if (m.fillers.definite > 3) r.push(`${m.fillers.definite} filler sounds (“um”, “uh”) found. Replace them with a silent breath.`);
      if (m.wpm) r.push(m.wpm > 175 ? 'Your pace looks fast; allow more pauses for emphasis.' : m.wpm < 100 ? 'Your pace looks slow; check whether long pauses were intentional.' : 'Your pace is in a comfortable conversational range.');
    } else r.push('Add a transcript (live captions, AI transcription or typed notes) for feedback on content, pace and fillers.');
    $('feedback-output').innerHTML = '<b>Quick feedback</b><ul class="list">' + r.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul><div class="muted tiny">Rule-based estimates, not an assessment.</div>';
  }

  function renderCompare() {
    const at = S.attempts.slice(-4);
    $('compare').classList.toggle('hidden', at.length < 2);
    if (at.length < 2) return;
    const rows = [
      ['Time to first word', (a) => a.audio?.firstSpeechMs, (v) => secs(v), 'low'],
      ['Speaking time', (a) => a.elapsed, (v) => timing.mmss(v), null],
      ['Pauses of 2s+', (a) => a.audio?.pauseCount, (v) => String(v), 'low'],
      ['Longest pause', (a) => a.audio?.longestPauseMs, (v) => secs(v), 'low'],
      ['Words per minute', (a) => metricsFor(a).wpm, (v) => String(v), null],
      ['Filler sounds', (a) => (a.transcript ? metricsFor(a).fillers.definite : null), (v) => String(v), 'low'],
      ['AI overall (estimate)', (a) => a.ai?.overall, (v) => String(v), 'high']
    ];
    let html = '<table class="compare"><thead><tr><th></th>' + at.map((a) => `<th>Attempt ${a.n}</th>`).join('') + '</tr></thead><tbody>';
    for (const [label, get, fmt, better] of rows) {
      const vals = at.map(get);
      if (vals.every((v) => v == null)) continue;
      const nums = vals.filter((v) => typeof v === 'number');
      const best = better === 'low' ? Math.min(...nums) : better === 'high' ? Math.max(...nums) : null;
      html += `<tr><th>${label}</th>` + vals.map((v) => `<td class="${best != null && v === best && nums.length > 1 ? 'better' : ''}">${v == null ? '—' : esc(fmt(v))}</td>`).join('') + '</tr>';
    }
    $('compare-table').innerHTML = html + '</tbody></table>';
  }

  /* ---------- Rounds ---------- */
  function renderRoundChip() {
    const chip = $('round-chip');
    const total = S.session ? S.session.total : Number($('practice-rounds').value) || 1;
    const round = S.session ? S.session.round : 1;
    chip.classList.toggle('hidden', total <= 1);
    chip.textContent = S.session && S.session.done ? `Session complete · ${total} rounds` : `Round ${round} of ${total}`;
  }

  function renderRoundButtons() {
    const ses = S.session, more = ses && !ses.done;
    $('next-round').classList.toggle('hidden', !more);
    if (more) $('next-round').textContent = `Next round (${ses.round + 1} of ${ses.total}) →`;
    $('new2').textContent = ses && ses.total > 1 ? (ses.done ? 'Start a new session' : 'Skip to a new question') : 'Next question';
    $('retry').classList.toggle('primary', !more); $('retry').classList.toggle('secondary', !!more);
    renderRoundChip();
    renderSessionSummary();
  }

  function renderSessionSummary() {
    const ses = S.session, box = $('session-summary');
    if (!ses || !ses.done || ses.total <= 1) { box.classList.add('hidden'); return; }
    const rs = ses.results.filter(Boolean);
    const mean = (f) => { const v = rs.map(f).filter((x) => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const lat = mean((r) => r.audio?.firstSpeechMs), pauses = mean((r) => r.audio?.pauseCount), ai = mean((r) => r.ai?.overall);
    const inWindow = rs.filter((r) => r.verdict.code === 'ok').length;
    box.innerHTML = `<b>Session complete: ${rs.length} rounds</b><p>${inWindow} of ${rs.length} finished inside the timing window`
      + (lat != null ? ` · average time to first word ${secs(lat)}` : '') + (pauses != null ? ` · ${pauses.toFixed(1)} long pauses per round` : '') + (ai != null ? ` · AI average ${Math.round(ai)}/100` : '') + '</p>'
      + '<table class="compare"><thead><tr><th>Round</th><th>Question</th><th>First word</th><th>Pauses</th><th>Time</th></tr></thead><tbody>'
      + rs.map((r) => `<tr><td>${r.round}</td><td>${esc(r.question || '')}</td><td>${secs(r.audio?.firstSpeechMs)}</td><td>${r.audio ? r.audio.pauseCount : '—'}</td><td>${timing.mmss(r.elapsed)}</td></tr>`).join('') + '</tbody></table>';
    box.classList.remove('hidden');
  }

  function nextRound() {
    if (!S.session || S.session.done) return;
    S.session.round++;
    chooseQuestion(undefined, true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    start();
  }

  /** "New question" button: during a session it moves on (if this round is done) or swaps the question for this round. */
  function newQuestion() {
    const ses = S.session;
    if (ses && !ses.done) {
      if (ses.results[ses.round - 1]) ses.round++;
      chooseQuestion(undefined, true);
    } else chooseQuestion();
  }

  /* ---------- Saving ---------- */
  function save(silent) {
    const a = S.current;
    if (!a || !a.thresholds) return toast('Finish an attempt first');
    if (!a.entryId) a.entryId = Date.now();
    const m = metricsFor(a);
    const ok = history.upsert(App.ui.store, {
      id: a.entryId, type: 'practice', date: a.date, topicId: S.topic.id, question: S.topic.question, category: S.topic.category, difficulty: S.topic.difficulty,
      attempt: a.n, round: a.rounds > 1 ? a.round : undefined, rounds: a.rounds > 1 ? a.rounds : undefined, preset: a.preset, targetSeconds: a.targetSeconds, speakingSeconds: a.elapsed, finish: a.verdict.code,
      words: m.words, wpm: m.wpm, fillers: m.fillers.definite, transcript: a.transcript, structure: $('structure').value,
      audio: a.audio ? { firstSpeechMs: a.audio.firstSpeechMs, pauseCount: a.audio.pauseCount, longestPauseMs: a.audio.longestPauseMs, speechSpanMs: a.audio.speechSpanMs } : null,
      aiScore: a.ai?.overall ?? null
    });
    if (!ok) toast('Storage is full or unavailable');
    else if (!silent) toast('Saved to Progress');
  }
  const resave = () => { if (S.current?.entryId || prefs.get('autoSave')) save(true); };

  /* ---------- AI ---------- */
  function updateAIButtons() {
    const a = S.current;
    $('transcribe-audio').disabled = !(App.ai.available && a?.blob);
    $('ai-feedback').disabled = !App.ai.available;
    $('ai-example').disabled = !App.ai.available;
    $('rewrite').disabled = !App.ai.available;
    $('theme-generate').disabled = !App.ai.available;
    const why = App.ai.available ? '' : (App.ai.serverRunning ? 'Add your own API key in Settings, or start the server with OPENAI_API_KEY, to enable AI features.' : 'Run the app with "node server.js" to enable AI features (see README).');
    for (const id of ['transcribe-audio', 'ai-feedback', 'ai-example', 'rewrite', 'theme-generate']) $(id).title = why;
    if (!App.ai.available) $('theme-status').textContent = 'AI is not available: ' + why;
    else if ($('theme-status').dataset.state !== 'msg') $('theme-status').textContent = 'New topics are saved in this browser as their own deck under Topic category.';
  }

  async function transcribe() {
    const a = S.current;
    if (!a?.blob) return toast('Record an attempt first');
    if ($('transcript').value.trim() && !confirm('Replace the current transcript with the AI transcription?')) return false;
    const b = $('transcribe-audio'); b.disabled = true; b.textContent = 'Transcribing…';
    try {
      a.transcript = await App.ai.transcribe(a.blob, a.elapsed);
      $('transcript').value = a.transcript;
      renderMetrics(); localFeedback(); renderCompare(); resave();
      toast('Transcription added');
      return true;
    } catch (e) { toast('AI transcription failed: ' + e.message); return false; }
    finally { b.textContent = 'Transcribe with AI'; updateAIButtons(); }
  }

  async function coach() {
    const a = S.current;
    a.transcript = $('transcript').value;
    if (!a.transcript.trim()) return toast('Add a transcript first, or use Transcribe with AI');
    const b = $('ai-feedback'), out = $('ai-feedback-output');
    b.disabled = true; b.textContent = 'Analysing…';
    out.classList.remove('hidden'); out.textContent = 'Analysing your answer…';
    const m = metricsFor(a), au = a.audio;
    try {
      const d = await App.ai.coach({
        topic: S.topic.question, category: S.topic.category, difficulty: S.topic.difficulty, structure: $('structure').value,
        transcript: a.transcript, targetSeconds: a.targetSeconds,
        metrics: { speakingSeconds: a.elapsed, secondsToFirstWord: au?.firstSpeechMs != null ? au.firstSpeechMs / 1000 : null, pausesOver2s: au?.pauseCount ?? null, longestPauseSeconds: au ? au.longestPauseMs / 1000 : null, wordsPerMinute: m.wpm, fillerWords: m.fillers.definite, finish: a.verdict.text }
      });
      a.ai = d;
      const scores = [['Content', d.content], ['Structure', d.structure], ['Clarity', d.clarity]].map(([l, v]) => `<div class="feedback-score"><b>${v ?? '—'}</b><span>${l}</span></div>`).join('');
      const list = (x) => '<ul class="list">' + (x || []).map((y) => '<li>' + esc(y) + '</li>').join('') + '</ul>';
      out.innerHTML = `<b>AI coaching · estimated overall ${esc(d.overall)}/100</b><div class="feedback-grid">${scores}</div><p>${esc(d.summary)}</p>`
        + `<div class="coaching-section"><b>What worked</b>${list(d.strengths)}</div><div class="coaching-section"><b>Improvements</b>${list(d.improvements)}</div>`
        + (d.deliveryNotes ? `<div class="coaching-section"><b>Measured timing (estimate)</b><p>${esc(d.deliveryNotes)}</p></div>` : '')
        + `<div class="coaching-section"><b>Stronger opening</b><p>${esc(d.betterOpening || '—')}</p><b>Stronger conclusion</b><p>${esc(d.betterClosing || '—')}</p></div>`
        + '<p class="note">The AI reads your words and the timing measurements only. It cannot hear your voice or see you, and its judgements may be wrong.</p>';
      renderCompare(); resave();
    } catch (e) { out.textContent = 'Could not complete AI coaching: ' + e.message; }
    finally { b.textContent = 'Get AI coaching'; updateAIButtons(); }
  }

  async function runAutoAI() {
    const a = S.current;
    if (a.blob && !a.transcript.trim()) { const ok = await transcribe(); if (!ok) return; }
    if ($('transcript').value.trim()) await coach();
  }

  async function example() {
    if (!S.topic) return toast('Choose a question first');
    const b = $('ai-example'), out = $('example-ai-result');
    b.disabled = true; b.textContent = 'Generating…'; out.classList.remove('hidden'); out.textContent = 'Writing an example answer…';
    try {
      const d = await App.ai.example({ topic: S.topic.question, category: S.topic.category, difficulty: S.topic.difficulty, structure: $('structure').value, targetSeconds: thresholds().red });
      out.textContent = d.example;
    } catch (e) { out.textContent = 'Could not generate an example: ' + e.message; }
    finally { b.textContent = 'Generate a tailored AI example'; updateAIButtons(); }
  }

  /* ---------- Topics from a theme ---------- */
  function refreshCategories(select) {
    const keep = select || $('category').value || 'All';
    const cats = [...new Set(allTopics().map((x) => x.category))];
    $('category').innerHTML = '<option value="All">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
    $('category').value = cats.includes(keep) ? keep : 'All';
  }

  function themeMsg(text) { $('theme-status').textContent = text; $('theme-status').dataset.state = 'msg'; }

  async function generateTopics() {
    const theme = $('theme-input').value.trim();
    if (theme.length < 2) { $('theme-input').focus(); return toast('Type a theme first, for example “job interviews”'); }
    if (running()) return toast('Finish your attempt first');
    const b = $('theme-generate');
    b.disabled = true; b.textContent = 'Generating…'; themeMsg('Writing topics about “' + theme + '”…');
    try {
      const d = await App.ai.topics({ theme, count: 8, difficulty: $('theme-level').value });
      const added = App.customTopics.add(App.ui.store, theme, d.topics);
      const category = App.customTopics.categoryFor(theme);
      if (!added.length) { themeMsg('Those topics are already in your “' + category + '” deck. Try a different theme.'); return; }
      refreshCategories(category);
      $('difficulty').value = 'All';
      themeMsg(`Added ${added.length} topics to “${category}”. That deck is now selected; press New question for the next one.`);
      $('theme-input').value = '';
      chooseQuestion(added[0].id);
      App.onDecksChanged?.();
    } catch (e) { themeMsg('Could not generate topics: ' + e.message); }
    finally { b.textContent = 'Generate 8 topics'; updateAIButtons(); }
  }

  /* ---------- Better version (rewrite) ---------- */
  async function rewrite() {
    const a = S.current;
    if (!a) return;
    a.transcript = $('transcript').value;
    const words = text.words(a.transcript).length;
    if (words < 15) return toast('Add a transcript of at least a few sentences first (live captions, Transcribe with AI, or type it)');
    const b = $('rewrite'), out = $('rewrite-output');
    b.disabled = true; b.textContent = 'Rewriting…';
    out.classList.remove('hidden'); out.textContent = 'Writing a stronger version of your answer…';
    try {
      const d = await App.ai.rewrite({ topic: S.topic.question, structure: $('structure').value, transcript: a.transcript, targetSeconds: a.targetSeconds });
      a.rewrite = d;
      const segs = text.diffWords(a.transcript, d.improved);
      const kept = Math.round(text.keptRatio(segs) * 100);
      const diffHtml = segs.map((x) => x.type === 'same' ? esc(x.text) : x.type === 'add' ? `<ins>${esc(x.text)}</ins>` : `<del>${esc(x.text)}</del>`).join(' ');
      out.innerHTML = `<b>A stronger version of your answer</b>`
        + (d.changes.length ? `<div class="coaching-section" style="border-top:0;margin-top:4px;padding-top:4px"><b>What changed and why</b><ol class="changes">${d.changes.map((c, i) => `<li><b>${i + 1}. ${esc(c.change)}</b><span>${esc(c.why)}</span></li>`).join('')}</ol></div>` : '')
        + `<div class="coaching-section"><div class="legend-row"><span><ins>added</ins></span><span><del>removed</del></span><span>${kept}% of the new version uses your own words</span>`
        + `<label class="inline-check" style="margin-left:auto"><input type="checkbox" id="rewrite-clean"> Show clean version</label></div>`
        + `<div class="diff" id="rewrite-diff">${diffHtml}</div></div>`
        + (/\[[^\]]+\]/.test(d.improved) ? '<p class="note">Text in [square brackets] is a placeholder: swap in a real example of your own.</p>' : '')
        + '<p class="note">This is one way to improve your answer, written by AI. Keep what sounds like you, then press Try again and say it in your own words.</p>';
      $('rewrite-clean').onchange = (e) => $('rewrite-diff').classList.toggle('clean', e.target.checked);
    } catch (e) { out.textContent = 'Could not write a better version: ' + e.message; }
    finally { b.textContent = 'Show a better version'; updateAIButtons(); }
  }

  /* ---------- Wiring ---------- */
  function init() {
    refreshCategories();
    $('preset').innerHTML = Object.entries(timing.presets).map(([id, p]) => `<option value="${id}">${esc(p.label)}</option>`).join('');
    $('preset').value = prefs.get('preset') in timing.presets ? prefs.get('preset') : 'auto';
    $('auto-record').checked = !!prefs.get('autoRecord');
    $('cat-chip').textContent = window.APP_TOPICS.length + ' original topics';
    applyPreset();

    $('new').onclick = newQuestion;
    $('new2').onclick = newQuestion;
    $('next-round').onclick = nextRound;
    $('practice-rounds').value = String(prefs.get('practiceRounds') || 1);
    $('practice-rounds').onchange = () => {
      prefs.set('practiceRounds', Number($('practice-rounds').value));
      if (S.session && !S.session.done && S.session.results.length) toast('The new number of rounds applies to your next session');
      else S.session = null;
      renderRoundChip();
    };
    $('start').onclick = start;
    // Try again redoes the current round (its latest attempt counts), even on the last round of a session.
    $('retry').onclick = () => { if (S.session && S.session.total > 1) S.session.done = false; window.scrollTo({ top: 0, behavior: 'smooth' }); start(); };
    $('finish').onclick = finish;
    $('preset').onchange = () => { prefs.set('preset', $('preset').value); applyPreset(); };
    $('duration').onchange = () => { if (S.phase === 'idle' || S.phase === 'done') renderClock(0); };
    $('auto-record').onchange = () => prefs.set('autoRecord', $('auto-record').checked);
    $('structure').onchange = renderStructure;
    $('transcript').oninput = () => { if (S.current) { S.current.transcript = $('transcript').value; renderMetrics(); } };
    $('transcript').onchange = () => { if (S.current) { localFeedback(); renderCompare(); resave(); } };
    $('save').onclick = () => save(false);
    $('transcribe-audio').onclick = transcribe;
    $('ai-feedback').onclick = coach;
    $('ai-example').onclick = example;
    $('rewrite').onclick = rewrite;
    $('theme-generate').onclick = generateTopics;
    $('theme-input').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!$('theme-generate').disabled) generateTopics(); } };
    prefs.onChange((name) => {
      if (name === 'audience' || name === 'audienceType' || name === '*') renderAudience();
      if (name === 'timerDirection' || name === '*') renderClock(0);
      if (name === '*') { $('auto-record').checked = !!prefs.get('autoRecord'); $('preset').value = prefs.get('preset'); applyPreset(); }
    });
    renderAudience(); renderStructure(); renderClock(0);
  }

  App.practice = { init, chooseQuestion, updateAIButtons, refreshCategories, allTopics, isBusy: () => S.phase === 'prep' || S.phase === 'speaking', stop: () => { if (S.phase === 'prep' || S.phase === 'speaking') abort(); }, state: S };
})();
