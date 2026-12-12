/* Pure drill (game) definitions: settings, library collections, round building and scoring. No DOM access.
   A drill session = N rounds; a round = one or more timed stages built from the drill's library and settings.
   Points are game points to make practice motivating; they are not a validated assessment. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});

  // Everyday items for Mystery Pitch (emoji first: shown big when the item is revealed)
  const PITCH_ITEMS = ["🖇️ a stapler", "🥄 a teaspoon", "🧦 a single sock", "📎 a paperclip", "🪥 a toothbrush", "☂️ an umbrella", "🔦 a torch", "🧽 a kitchen sponge", "🪣 a bucket", "🧲 a fridge magnet", "🖊️ a ballpoint pen", "📏 a ruler", "🥤 a drinking straw", "🧻 a roll of toilet paper", "🪑 a plastic chair", "🕯️ a candle", "🧴 a bottle of hand cream", "🔑 a key ring", "🧸 a teddy bear", "🥚 an egg cup", "🧹 a broom", "🪞 a hand mirror", "⏰ an alarm clock", "🧤 a pair of oven gloves", "🍳 a frying pan", "🧺 a laundry basket", "🪴 a pot plant", "🎈 a balloon", "🧷 a safety pin", "🔋 a AA battery", "📦 a cardboard box", "🧀 a cheese grater", "🥢 a pair of chopsticks", "🧊 an ice-cube tray", "🪒 a shoehorn", "🖍️ a crayon", "📓 a notebook", "🎒 a backpack", "🧢 a baseball cap", "🕶️ a pair of sunglasses", "🪁 a kite", "🧯 a fire extinguisher", "🪤 a mousetrap", "🛁 a rubber duck", "🍌 a banana", "🥫 a tin opener", "🧃 a juice box", "🪀 a yo-yo", "🎲 a single die", "🧩 a jigsaw puzzle piece", "🪫 a phone charger cable", "🧼 a bar of soap", "🍽️ a dinner plate", "🪢 a ball of string", "🖼️ a picture frame", "🛎️ a desk bell", "🧮 an abacus", "🥾 a hiking boot", "🌂 a paper cocktail umbrella", "🧂 a salt shaker"];
  const STORY_WORDS = ['umbrella', 'volcano', 'bicycle', 'lighthouse', 'sandwich', 'passport', 'violin', 'penguin', 'ladder', 'mirror',
    'thunderstorm', 'library', 'kettle', 'compass', 'garden', 'rocket', 'museum', 'puzzle', 'island', 'candle', 'balloon', 'train',
    'dragon', 'cookie', 'telescope', 'river', 'wallet', 'guitar', 'snowman', 'treasure', 'elevator', 'pillow', 'castle', 'feather',
    'robot', 'market', 'bridge', 'notebook', 'parrot', 'clock', 'desert', 'trumpet', 'helmet', 'lemon', 'map', 'hammock', 'kite', 'tractor'];

  const KEY_MESSAGES = [
    'Small daily habits beat big occasional efforts', 'Listening is the most underrated leadership skill',
    'Every problem is a chance to learn something new', 'Kindness is a competitive advantage',
    'Preparation turns nerves into energy', 'Curiosity keeps us young',
    'Communities are stronger when everyone has a voice', 'Time outdoors makes us more creative',
    'Saying no protects what matters most', 'Feedback is a gift, even when it stings',
    'Simple solutions are usually the best ones', 'Reading widely makes you a better thinker',
    'Mistakes are proof that you are trying', 'Good questions matter more than quick answers'
  ];

  function pick(arr, n, rng) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, n);
  }
  const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
  const latencyPoints = (ms) => (ms == null ? 0 : clamp(100 - Math.max(0, ms / 1000 - 1) * 15)); // 1 s or faster = 100, −15 per extra second
  const s1 = (ms) => (ms / 1000).toFixed(1) + 's';

  /* Shared setting option lists */
  const ROUNDS = [[1, '1 round'], [2, '2 rounds'], [3, '3 rounds'], [5, '5 rounds'], [10, '10 rounds']];
  const secs = (...v) => v.map((n) => [n, n + ' seconds']);
  const LEVELS = [['easy', 'Beginner & Intermediate'], ['All', 'All levels'], ['Beginner', 'Beginner'], ['Intermediate', 'Intermediate'], ['Advanced', 'Advanced']];
  const roundsParam = { id: 'rounds', label: 'Default number of rounds', help: 'You can still change this on the Play screen.', options: ROUNDS, default: 1 };
  const levelFilter = (level) => (item) => item.mine || level === 'All' || !item.tag || (level === 'easy' ? item.tag !== 'Advanced' : item.tag === level);
  const topicItems = (topics, filter = () => true) => topics.filter(filter).map((t) => ({ text: t.question, tag: t.difficulty }));

  const drills = {
    rapidFire: {
      id: 'rapidFire', name: 'Rapid Fire', skill: 'Speed of starting',
      summary: 'Quick questions, one after another. Start talking as fast as you can.',
      how: ['A question appears and the clock starts at once — there is no thinking time.', 'Start speaking as soon as you can; a short gap separates questions.', 'Scored on how quickly you begin each answer.'],
      collections: [{ id: 'questions', label: 'Questions', noun: 'question', base: (topics) => topicItems(topics) }],
      params: [
        { id: 'questions', setup: true, label: 'Questions per round', options: [[3, '3 questions'], [5, '5 questions'], [8, '8 questions'], [10, '10 questions'], [15, '15 questions']], default: 5 },
        { id: 'seconds', setup: true, label: 'Seconds per question', options: secs(10, 15, 20, 30), default: 20 },
        { id: 'gap', label: 'Gap between questions', options: secs(2, 3, 5), default: 3 },
        { id: 'level', setup: true, label: 'Question difficulty', options: LEVELS, default: 'easy' },
        roundsParam
      ],
      perRound: (p) => `${p.questions} questions × ${p.seconds}s`,
      live: () => ({}),
      build(ctx) {
        const items = ctx.pool('questions', levelFilter(ctx.params.level));
        return pick(items, ctx.params.questions, ctx.rng).map((it, i, all) => ({ title: `Question ${i + 1} of ${all.length}`, prompt: it.text, prepSec: 0, speakSec: ctx.params.seconds, gapSec: ctx.params.gap }));
      },
      score(stages) {
        const lats = stages.map((s) => s.audio.firstSpeechMs);
        const answered = lats.filter((x) => x != null);
        const quick = answered.filter((x) => x <= 3000).length;
        const points = clamp(lats.map(latencyPoints).reduce((a, b) => a + b, 0) / Math.max(1, stages.length));
        const mean = answered.length ? answered.reduce((a, b) => a + b, 0) / answered.length : null;
        return {
          points, latencyMs: mean,
          headline: `${quick}/${stages.length} answers started within 3 seconds`,
          details: [mean != null ? `Average time to first word: ${s1(mean)}` : 'No speech detected — check your microphone.',
            ...stages.map((s, i) => `Q${i + 1}: ${s.audio.firstSpeechMs == null ? 'no speech detected' : s1(s.audio.firstSpeechMs) + ' to first word'}`)]
        };
      }
    },

    noHesitation: {
      id: 'noHesitation', name: 'No-Hesitation Minute', skill: 'Fluency under pressure',
      summary: 'Keep talking without a long pause. A buzzer sounds whenever you stall.',
      how: ['You get one topic and a few seconds to get ready.', 'Keep talking: a buzzer sounds after every stall of the length set in Settings, and keeps buzzing while you stay silent.', 'With live captions on, “um” and “uh” can buzz too.'],
      collections: [{ id: 'topics', label: 'Topics', noun: 'topic', base: (topics) => topicItems(topics, (t) => t.category !== 'Philosophy and challenge') }],
      params: [
        { id: 'seconds', setup: true, label: 'Speaking time', options: secs(30, 45, 60, 90, 120), default: 60 },
        { id: 'pause', setup: true, label: 'Buzz after a silence of', options: [[1.5, '1.5 seconds'], [2, '2 seconds'], [3, '3 seconds']], default: 2 },
        { id: 'fillers', label: 'Filler buzzer (needs live captions)', options: [['on', 'On'], ['off', 'Off']], default: 'on' },
        { id: 'prep', label: 'Get-ready time', options: secs(0, 5, 10), default: 5 },
        { id: 'level', setup: true, label: 'Topic difficulty', options: LEVELS, default: 'All' },
        roundsParam
      ],
      perRound: (p) => `${p.seconds}s, buzz after ${p.pause}s silence`,
      live: (p) => ({ buzzOnPause: true, buzzOnFiller: p.fillers === 'on', pauseMs: p.pause * 1000 }),
      build(ctx) {
        const it = pick(ctx.pool('topics', levelFilter(ctx.params.level)), 1, ctx.rng);
        return it.map((x) => ({ title: 'Keep talking', prompt: x.text, prepSec: ctx.params.prep, speakSec: ctx.params.seconds }));
      },
      score(stages, textApi, p) {
        const s = stages[0];
        const hes = s.buzzes || 0, fill = s.fillerBuzzes || 0;
        const points = s.audio.firstSpeechMs == null ? 0 : clamp(100 - hes * 15 - fill * 5 - Math.max(0, s.audio.firstSpeechMs / 1000 - 3) * 5);
        return {
          points, latencyMs: s.audio.firstSpeechMs,
          headline: hes === 0 ? 'No hesitations — excellent flow!' : `${hes} buzz${hes === 1 ? '' : 'es'} for silences of ${p ? p.pause : 2}s or more`,
          details: [`Longest pause: ${s1(s.audio.longestPauseMs)}`,
            s.audio.firstSpeechMs != null ? `Time to first word: ${s1(s.audio.firstSpeechMs)}` : 'No speech detected.',
            s.captionsUsed ? `Filler sounds caught by live captions: ${fill}` : 'Filler buzzer needs live captions (off in Settings, turned off for this drill, or not supported).']
        };
      }
    },

    threeWords: {
      id: 'threeWords', name: 'Three-Word Story', skill: 'Creative linking',
      summary: 'Tell a short story that uses random words.',
      how: ['You get random words from the word library and a moment to think.', 'Tell a story that uses every word.', 'Scored on how many words you used (needs live captions or a typed transcript) and how fast you started.'],
      collections: [{ id: 'words', label: 'Story words', noun: 'word', base: () => STORY_WORDS.map((w) => ({ text: w })) }],
      params: [
        { id: 'words', setup: true, label: 'Words per story', options: [[2, '2 words'], [3, '3 words'], [4, '4 words'], [5, '5 words']], default: 3 },
        { id: 'seconds', setup: true, label: 'Speaking time', options: secs(30, 45, 60, 90), default: 60 },
        { id: 'prep', setup: true, label: 'Thinking time', options: secs(0, 5, 10, 15), default: 10 },
        roundsParam
      ],
      perRound: (p) => `${p.words} words, ${p.seconds}s`,
      live: () => ({}),
      build(ctx) {
        const w = pick(ctx.pool('words'), ctx.params.words, ctx.rng).map((x) => x.text);
        return [{ title: 'Your words', prompt: `Tell a story that includes: ${w.join(', ')}`, targets: w, prepSec: ctx.params.prep, speakSec: ctx.params.seconds, needsTranscript: true }];
      },
      score(stages, textApi) {
        const s = stages[0];
        const used = textApi.wordsUsed(s.transcript || '', s.targets);
        const points = clamp((used.length / Math.max(1, s.targets.length)) * 75 + latencyPoints(s.audio.firstSpeechMs) * 0.25);
        return {
          points, latencyMs: s.audio.firstSpeechMs,
          headline: s.transcript ? `Used ${used.length} of ${s.targets.length} words` : 'Add a transcript (live captions or typed) to check the words',
          details: [`Words: ${s.targets.map((w) => (used.includes(w) ? '✓ ' : '✗ ') + w).join(' · ')}`,
            s.audio.firstSpeechMs != null ? `Time to first word: ${s1(s.audio.firstSpeechMs)}` : 'No speech detected.']
        };
      }
    },

    bridge: {
      id: 'bridge', name: 'Bridge It', skill: 'Staying on message',
      summary: 'Answer an unrelated question, then steer smoothly to your key message.',
      how: ['You get a question and a key message to steer towards.', 'Answer briefly, then bridge with a phrase like “What really matters here is…”.', 'Scored on how much of the key message you covered (needs a transcript) and how fast you started.'],
      collections: [
        { id: 'messages', label: 'Key messages', noun: 'key message', base: () => KEY_MESSAGES.map((m) => ({ text: m })) },
        { id: 'questions', label: 'Questions', noun: 'question', base: (topics) => topicItems(topics) }
      ],
      params: [
        { id: 'seconds', setup: true, label: 'Speaking time', options: secs(45, 60, 90), default: 60 },
        { id: 'prep', setup: true, label: 'Thinking time', options: secs(5, 10, 15), default: 10 },
        roundsParam
      ],
      perRound: (p) => `${p.seconds}s`,
      live: () => ({}),
      build(ctx) {
        const q = pick(ctx.pool('questions'), 1, ctx.rng), m = pick(ctx.pool('messages'), 1, ctx.rng);
        if (!q.length || !m.length) return [];
        return [{ title: 'Answer, then bridge', prompt: q[0].text, keyMessage: m[0].text, prepSec: ctx.params.prep, speakSec: ctx.params.seconds, needsTranscript: true }];
      },
      score(stages, textApi) {
        const s = stages[0];
        const stop = new Set(['the', 'a', 'an', 'is', 'are', 'and', 'of', 'to', 'it', 'us', 'when', 'than', 'more', 'most', 'every', 'even', 'what', 'new', 'one', 'ones', 'make', 'makes', 'keeps', 'that', 'you', 'your', 'are', 'be']);
        const keys = textApi.words(s.keyMessage).map((w) => w.toLowerCase()).filter((w) => !stop.has(w) && w.length > 2);
        const used = textApi.wordsUsed(s.transcript || '', keys);
        const ratio = keys.length ? used.length / keys.length : 0;
        return {
          points: clamp(ratio * 80 + latencyPoints(s.audio.firstSpeechMs) * 0.2), latencyMs: s.audio.firstSpeechMs,
          headline: s.transcript ? `Key message coverage: ${Math.round(ratio * 100)}%` : 'Add a transcript (live captions or typed) to check your bridge',
          details: [`Key message: “${s.keyMessage}”`, `Key words used: ${used.join(', ') || 'none'}`, 'Tip: answer briefly first, then bridge with “What really matters here is…”']
        };
      }
    },

    mysteryPitch: {
      id: 'mysteryPitch', name: 'Mystery Pitch', skill: 'Persuasion on the spot',
      summary: 'Sell a random everyday item in a minute. You only find out what it is when the clock starts.',
      how: ['Press Start: a mystery item is revealed and the clock starts at once (unless you set preparation time).',
        'Sell it! The five pitch tips light up in turn: catchy opener, fun description, outrageously dramatic function, the problem it solves, and a call to action.',
        'Scored on using your time, starting fast and (with live captions or a typed transcript) naming the item, vivid words and finishing with a call to action.'],
      collections: [{ id: 'items', label: 'Mystery items', noun: 'item', base: () => PITCH_ITEMS.map((t) => ({ text: t })) }],
      params: [
        { id: 'prep', setup: true, label: 'Preparation', options: secs(0, 5, 10), default: 0 },
        { id: 'seconds', setup: true, label: 'Pitch length', options: [[30, '30 seconds'], [60, '1 minute'], [90, '90 seconds']], default: 60 },
        { id: 'tips', label: 'Pitch tips light up as you go', options: [['on', 'On'], ['off', 'Off']], default: 'on' },
        roundsParam
      ],
      perRound: (p) => `${p.seconds === 60 ? '1-minute' : p.seconds + 's'} pitch` + (p.prep ? `, ${p.prep}s to prepare` : ', no preparation'),
      live: () => ({}),
      build(ctx) {
        const it = pick(ctx.pool('items'), 1, ctx.rng)[0];
        return [{ title: 'Sell this!', prompt: `Sell me ${it.text}`, item: it.text, mystery: true, pitchTips: ctx.params.tips === 'on', prepSec: ctx.params.prep, speakSec: ctx.params.seconds, canFinishEarly: true }];
      },
      score(stages, textApi, p) {
        const s = stages[0], t = (s.transcript || '').toLowerCase(), total = (p && p.seconds) || s.speakSec || 60;
        const spoke = Math.min(1, (s.elapsedMs || 0) / 1000 / total);
        const name = s.item.replace(/^[^a-z]*(an? |a pair of |a single |a roll of |a bottle of |a ball of )?/i, '').toLowerCase().split(' ').filter((w) => w.length > 2).pop() || '';
        const named = !!t && !!name && t.includes(name);
        const VIVID = ['sleek', 'stunning', 'incredible', 'revolutionary', 'life-changing', 'life changing', 'ultimate', 'amazing', 'luxurious', 'ergonomic', 'gorgeous', 'unbelievable', 'magnificent', 'genius', 'game-changer', 'game changer', 'miracle', 'magical', 'premium', 'dazzling', 'extraordinary', 'state-of-the-art', 'never again', 'imagine'];
        const vivid = VIVID.filter((w) => t.includes(w)).length;
        const cta = /\b(buy|order|get yours|grab|call now|today only|don'?t miss|sign up|pick (one|it) up|limited|act now|while stocks last)\b/.test(t);
        const hasText = t.split(/\s+/).filter(Boolean).length >= 8;
        const points = clamp(spoke * 45 + latencyPoints(s.audio.firstSpeechMs) * (hasText ? 0.2 : 0.55) + (hasText ? (named ? 10 : 0) + Math.min(3, vivid) * 5 + (cta ? 10 : 0) : 0));
        return {
          points, latencyMs: s.audio.firstSpeechMs,
          headline: hasText ? (cta ? `Sold! You closed with a call to action${vivid ? ` and ${vivid} vivid word${vivid === 1 ? '' : 's'}` : ''}.` : 'Good pitch: finish with a call to action next time (“Grab yours today!”).') : `You pitched for ${Math.round(spoke * 100)}% of the time`,
          details: [`Item: ${s.item}`, `Time used: ${Math.round((s.elapsedMs || 0) / 1000)}s of ${total}s`,
            s.audio.firstSpeechMs != null ? `Time to first word: ${s1(s.audio.firstSpeechMs)}` : 'No speech detected.',
            hasText ? `Named the item: ${named ? 'yes' : 'not heard'} · vivid words: ${vivid} · call to action: ${cta ? 'yes' : 'not heard'}` : 'Turn on live captions (or type what you said) to check your opener, vivid words and call to action.']
        };
      }
    },

    flipSide: {
      id: 'flipSide', name: 'Flip Side', skill: 'Flexible thinking',
      summary: 'Argue for a position, then argue against it.',
      how: ['You get a debate question.', 'Argue FOR it, then — after a short pause — argue AGAINST it.', 'Scored on how fast you start each side and how few long pauses you make.'],
      collections: [{ id: 'statements', label: 'Debate questions', noun: 'debate question', base: (topics) => topicItems(topics, (t) => t.category === 'Opinions and debate') }],
      params: [
        { id: 'seconds', setup: true, label: 'Speaking time per side', options: secs(30, 45, 60), default: 45 },
        { id: 'prep', setup: true, label: 'Thinking time', options: secs(5, 10), default: 10 },
        roundsParam
      ],
      perRound: (p) => `2 sides × ${p.seconds}s`,
      live: () => ({}),
      build(ctx) {
        const t = pick(ctx.pool('statements'), 1, ctx.rng);
        return t.length ? [
          { title: 'Argue FOR', prompt: t[0].text, side: 'for', prepSec: ctx.params.prep, speakSec: ctx.params.seconds },
          { title: 'Now argue AGAINST', prompt: t[0].text, side: 'against', prepSec: 5, speakSec: ctx.params.seconds }
        ] : [];
      },
      score(stages) {
        const per = stages.map((s) => (latencyPoints(s.audio.firstSpeechMs) + clamp(100 - s.audio.pauseCount * 15)) / 2);
        const lats = stages.map((s) => s.audio.firstSpeechMs).filter((x) => x != null);
        return {
          points: clamp(per.reduce((a, b) => a + b, 0) / per.length),
          latencyMs: lats.length ? lats.reduce((a, b) => a + b, 0) / lats.length : null,
          headline: `Switching sides: ${stages[1].audio.firstSpeechMs == null ? 'no speech detected' : s1(stages[1].audio.firstSpeechMs) + ' to start the counter-argument'}`,
          details: stages.map((s) => `${s.title}: ${s.audio.firstSpeechMs == null ? 'no speech' : s1(s.audio.firstSpeechMs) + ' to first word'}, ${s.audio.pauseCount} long pause(s)`)
        };
      }
    }
  };

  /* Roulette-only: a quick Impromptu round (topics come from the Impromptu Studio library; settings live in Roulette → Settings). */
  const extras = {
    quickImpromptu: {
      id: 'quickImpromptu', name: 'Impromptu round', skill: 'The full speech', rouletteOnly: true,
      summary: 'One topic, a little thinking time, then speak to the timing lights.',
      perRound: (p) => (p.impLength === 'standard' ? '1:00 – 2:00' : '0:30 – 1:00') + `, ${p.impPrep}s thinking`,
      live: () => ({}),
      build(ctx) {
        const [min, max] = ctx.params.impLength === 'standard' ? [60, 120] : [30, 60];
        const t = pick(ctx.pool('topics'), 1, ctx.rng);
        return t.map((x) => ({ title: `Impromptu · aim for ${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} – ${Math.floor(max / 60)}:${String(max % 60).padStart(2, '0')}`, prompt: x.text,
          prepSec: ctx.params.impPrep, speakSec: max, canFinishEarly: true, signals: { green: min, amber: Math.round((min + max) / 2), red: max } }));
      },
      score(stages) {
        const s = stages[0], sig = s.signals;
        const el = (s.elapsedMs ?? s.speakSec * 1000) / 1000;
        const timingPts = el >= sig.green ? 100 : clamp((el / sig.green) * 100);
        const lat = latencyPoints(s.audio.firstSpeechMs), flow = clamp(100 - s.audio.pauseCount * 15);
        const spoke = s.audio.firstSpeechMs != null;
        const points = spoke ? clamp(lat * 0.4 + flow * 0.3 + timingPts * 0.3) : 0;
        const verdict = el < sig.green ? 'finished before the green signal' : el < sig.red ? 'finished inside the timing window' : 'used the full time';
        return {
          points, latencyMs: s.audio.firstSpeechMs, elapsedS: Math.round(el),
          headline: spoke ? `Spoke for ${Math.round(el)}s and ${verdict}` : 'No speech detected — check your microphone.',
          details: [spoke ? `Time to first word: ${s1(s.audio.firstSpeechMs)}` : 'No speech detected.', `Long pauses (2s+): ${s.audio.pauseCount} · longest ${s1(s.audio.longestPauseMs)}`,
            el < sig.green ? 'Aim to reach green: add a second reason or develop your example.' : 'Good use of the time.']
        };
      }
    }
  };

  /* Roulette (picks drills; not itself a drill) */
  const roulette = {
    id: 'roulette', name: 'Roulette', skill: 'All-round practice',
    summary: 'Let chance choose the drill. Spin once, or play a session where every round is a surprise.',
    params: [
      { id: 'mode', label: 'Default mode', options: [['session', 'Roulette session (new drill each round)'], ['once', 'Spin once']], default: 'session' },
      roundsParam,
      { id: 'impLength', setup: true, label: 'Impromptu round length', options: [['quick', 'Quick 0:30 – 1:00'], ['standard', 'Standard 1:00 – 2:00']], default: 'quick' },
      { id: 'impPrep', setup: true, label: 'Impromptu round thinking time', options: secs(5, 10, 15, 30), default: 15 },
      { id: 'spin', label: 'Spin animation', options: [['on', 'On'], ['off', 'Off (land instantly)']], default: 'on' }
    ]
  };

  /** Settings for a drill: saved values where valid, otherwise defaults. */
  function resolveParams(def, saved = {}) {
    const out = {};
    for (const p of def.params) {
      const v = saved[p.id];
      out[p.id] = p.options.some(([val]) => val === v) ? v : p.default;
    }
    return out;
  }

  /** Summary across the rounds of a session. */
  function sessionSummary(roundScores) {
    const pts = roundScores.map((r) => r.points);
    const lats = roundScores.map((r) => r.latencyMs).filter((x) => typeof x === 'number');
    return {
      rounds: pts.length,
      points: pts,
      average: pts.length ? Math.round(pts.reduce((a, b) => a + b, 0) / pts.length) : 0,
      best: pts.length ? Math.max(...pts) : 0,
      bestRound: pts.length ? pts.indexOf(Math.max(...pts)) + 1 : null,
      latencyMs: lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null
    };
  }

  /** Order of drills for a roulette session: random, avoiding the same drill twice in a row when possible. */
  function rouletteOrder(ids, rounds, rng) {
    const out = [];
    for (let i = 0; i < rounds; i++) {
      const choices = ids.length > 1 ? ids.filter((x) => x !== out[i - 1]) : ids;
      out.push(choices[Math.floor(rng() * choices.length)]);
    }
    return out;
  }

  const drillDef = (id) => drills[id] || extras[id];
  App.drills = { drills, list: Object.values(drills), extras, drillDef, rouletteCandidates: [...Object.values(drills), ...Object.values(extras)], roulette, pick, STORY_WORDS, PITCH_ITEMS, KEY_MESSAGES, latencyPoints, resolveParams, sessionSummary, rouletteOrder, levelFilter };
  if (typeof module !== 'undefined') module.exports = App.drills;
})(typeof window !== 'undefined' ? window : globalThis);
