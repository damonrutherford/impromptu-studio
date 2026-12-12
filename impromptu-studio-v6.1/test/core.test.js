'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
const timing = require('../js/timing.js');
const { analyseLevels, LiveTracker } = require('../js/analysis.js');
const text = require('../js/text.js');
const history = require('../js/history.js');
const drillsApi = require('../js/drills-data.js');
const TOPICS = require('../data/topics.js');

// Helper: build a level series from [ms, level] segments at 50 ms frames.
const series = (...segs) => segs.flatMap(([ms, lvl]) => Array(Math.round(ms / 50)).fill(lvl));
const SIL = 0.002, TALK = 0.08;

test('topics: 250 unique ids, three difficulty levels, seven categories', () => {
  assert.equal(TOPICS.length, 250);
  assert.equal(new Set(TOPICS.map((t) => t.id)).size, 250);
  assert.deepEqual([...new Set(TOPICS.map((t) => t.difficulty))].sort(), ['Advanced', 'Beginner', 'Intermediate']);
  assert.equal(new Set(TOPICS.map((t) => t.category)).size, 7);
});

test('timing: auto thresholds and club preset', () => {
  assert.deepEqual(timing.thresholds('auto', 120), { green: 60, amber: 90, red: 120, stop: 120 });
  assert.deepEqual(timing.thresholds('auto', 30), { green: 15, amber: 22, red: 30, stop: 30 });
  assert.deepEqual(timing.thresholds('club', 300), { green: 60, amber: 90, red: 120, stop: 150 });
});

test('timing: signal colours and overtime clock', () => {
  const t = timing.thresholds('club');
  // Green while speaking, orange (internally 'amber') for the final 15 s, red once time is up
  assert.equal(timing.signal('speaking', 0, t).colour, 'green');
  assert.equal(timing.signal('speaking', 104, t).colour, 'green');
  assert.equal(timing.signal('speaking', 105, t).colour, 'amber');
  assert.equal(timing.signal('speaking', 119, t).colour, 'amber');
  assert.equal(timing.signal('speaking', 120, t).colour, 'red');
  assert.equal(timing.signal('speaking', 125, t).colour, 'red');
  // Short drill answers: orange for the last third instead of 15 s
  assert.equal(timing.warnWindow(20), 7);
  assert.equal(timing.colourAt(12, 20).colour, 'green');
  assert.equal(timing.colourAt(14, 20).colour, 'amber');
  assert.equal(timing.colourAt(20, 20).colour, 'red');
  assert.equal(timing.clockText(125, 120, 'down'), '+00:05');
  assert.equal(timing.clockText(20, 120, 'down'), '01:40');
  assert.equal(timing.clockText(20, 120, 'up'), '00:20');
  assert.equal(timing.finishVerdict(45, t).code, 'short');
  assert.equal(timing.finishVerdict(100, t).code, 'ok');
  assert.equal(timing.finishVerdict(140, t).code, 'grace');
});

test('analysis: time to first word, pauses and longest pause', () => {
  const lv = series([2500, SIL], [5000, TALK], [2500, SIL], [4000, TALK], [800, SIL], [3000, TALK], [3000, SIL]);
  const r = analyseLevels(lv);
  assert.equal(r.firstSpeechMs, 2500);
  assert.equal(r.pauseCount, 1);
  assert.equal(r.pauses[0].durationMs, 2500);
  assert.equal(r.longestPauseMs, 2500);
  assert.equal(r.lastSpeechMs, 2500 + 5000 + 2500 + 4000 + 800 + 3000);
});

test('analysis: short gaps between words are not silence; no speech returns nulls', () => {
  const lv = series([1000, SIL], [400, TALK], [200, SIL], [400, TALK], [1000, SIL]);
  const r = analyseLevels(lv);
  assert.equal(r.longestPauseMs, 0);
  const none = analyseLevels(series([5000, SIL]));
  assert.equal(none.firstSpeechMs, null);
  assert.equal(none.pauseCount, 0);
});

test('live tracker: speech-start, pause and resume events', () => {
  const tr = new LiveTracker();
  const events = series([1000, SIL], [3000, TALK], [3500, SIL], [1000, TALK]).flatMap((l) => tr.feed(l));
  const types = events.map((e) => e.type);
  assert.deepEqual(types, ['speech-start', 'pause', 'resume']);
  assert.equal(events[0].atMs, 1000);
});

test('text: fillers distinguish definite and contextual', () => {
  const f = text.fillers('Um, I think, like, it was like a dream. You know, what kind of day. It was kind of fun, you know.');
  assert.equal(f.definite, 1);
  // "like," + "You know," + "kind of fun" + "you know." = 4 (not "like a dream", not "what kind of")
  assert.equal(f.possible, 4);
  assert.equal(text.fillers('I like apples and actually prefer pears').total, 0);
});

test('text: words, wpm, repeated phrases, wordsUsed', () => {
  assert.equal(text.words("It's a well-known fact").length, 4);
  assert.equal(text.wpm(100, 60), 100);
  assert.equal(text.wpm(10, 5), null);
  assert.deepEqual(text.repeatedPhrases('I think that I think that is right'), [{ phrase: 'i think that', n: 2 }]);
  assert.deepEqual(text.wordsUsed('Two penguins rode bicycles past the volcano', ['penguin', 'bicycle', 'kettle']), ['penguin', 'bicycle']);
});

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('history: migrates legacy entries once and upserts by id', () => {
  const legacy = [{ id: 1, topicId: 5, question: 'Q', category: 'C', difficulty: 'Beginner', date: '2026-01-01T00:00:00Z', duration: 120, seconds: 90, words: 200, wpm: 133, fillers: 2, text: 'hi', aiScore: 70 }];
  const s = memStorage({ 'table-topics-studio-v1': JSON.stringify(legacy) });
  const list = history.read(s);
  assert.equal(list.length, 1);
  assert.equal(list[0].schema, 2);
  assert.equal(list[0].transcript, 'hi');
  assert.ok(s.map.has('impromptu-history-v2'));
  history.upsert(s, { id: 2, type: 'practice', date: '2026-02-01T00:00:00Z', topicId: 6, audio: { firstSpeechMs: 1500, pauseCount: 1 } });
  history.upsert(s, { id: 2, type: 'practice', date: '2026-02-01T00:00:00Z', topicId: 6, aiScore: 80, audio: { firstSpeechMs: 1500, pauseCount: 1 } });
  const after = history.read(s);
  assert.equal(after.length, 2);
  assert.equal(after[0].id, 2);
  assert.equal(after[0].aiScore, 80);
  const ins = history.insights(after, 250);
  assert.equal(ins.sessions, 2);
  assert.equal(ins.uniqueTopics, 2);
  assert.equal(ins.recentLatency, 1.5);
  assert.equal(ins.latestAi, 80);
});

test('drills: every drill builds rounds from its library and settings, and scores without throwing', () => {
  const libs = require('../js/libraries.js');
  let seed = 1;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const store = memStorage();
  for (const d of drillsApi.list) {
    const params = drillsApi.resolveParams(d, {});
    const ctx = { params, rng, pool: (colId, filter = () => true) => libs.pool(store, d.id, colId, d.collections.find((c) => c.id === colId).base(TOPICS)).filter(filter) };
    const stages = d.build(ctx);
    assert.ok(stages.length >= 1, d.id);
    const results = stages.map((st) => ({ ...st, transcript: 'A penguin on a bicycle near a volcano. Small daily habits beat big efforts.', buzzes: 1, fillerBuzzes: 0, captionsUsed: true,
      audio: analyseLevels(series([1500, SIL], [6000, TALK], [2500, SIL], [6000, TALK])) }));
    const sc = d.score(results, text, params);
    assert.ok(sc.points >= 0 && sc.points <= 100, d.id + ' points ' + sc.points);
    assert.ok(sc.headline && Array.isArray(sc.details), d.id);
    assert.ok(d.perRound(params) && d.how.length >= 2 && d.collections.length >= 1, d.id);
  }
  assert.equal(drillsApi.latencyPoints(1000), 100);
  assert.equal(drillsApi.latencyPoints(null), 0);
});

test('drills: settings resolve to valid values; questions per round and difficulty are honoured', () => {
  const rf = drillsApi.drills.rapidFire;
  assert.deepEqual(drillsApi.resolveParams(rf, {}), { questions: 5, seconds: 20, gap: 3, level: 'easy', rounds: 1 });
  assert.deepEqual(drillsApi.resolveParams(rf, { questions: 10, seconds: 999, level: 'Advanced', rounds: 3 }), { questions: 10, seconds: 20, gap: 3, level: 'Advanced', rounds: 3 });
  const items = [{ text: 'a', tag: 'Beginner' }, { text: 'b', tag: 'Advanced' }, { text: 'c', tag: 'Mine', mine: true }];
  assert.deepEqual(items.filter(drillsApi.levelFilter('easy')).map((x) => x.text), ['a', 'c']);
  assert.deepEqual(items.filter(drillsApi.levelFilter('Advanced')).map((x) => x.text), ['b', 'c']);
  const ctx = { params: { questions: 10, seconds: 15, gap: 2, level: 'All' }, rng: Math.random, pool: () => TOPICS.map((t) => ({ text: t.question, tag: t.difficulty })) };
  const st = rf.build(ctx);
  assert.equal(st.length, 10);
  assert.equal(st[0].speakSec, 15);
  assert.equal(st[9].title, 'Question 10 of 10');
  const tw = drillsApi.drills.threeWords.build({ params: { words: 5, seconds: 30, prep: 0 }, rng: Math.random, pool: () => drillsApi.STORY_WORDS.map((w) => ({ text: w })) });
  assert.equal(tw[0].targets.length, 5);
  assert.deepEqual(drillsApi.drills.flipSide.build({ params: { seconds: 30, prep: 5 }, rng: Math.random, pool: () => [] }), []); // empty library -> no stages
});

test('drills: session summary and roulette order', () => {
  const sum = drillsApi.sessionSummary([{ points: 60, latencyMs: 2000 }, { points: 90, latencyMs: 1000 }, { points: 75, latencyMs: null }]);
  assert.deepEqual(sum, { rounds: 3, points: [60, 90, 75], average: 75, best: 90, bestRound: 2, latencyMs: 1500 });
  const order = drillsApi.rouletteOrder(['a', 'b', 'c'], 50, Math.random);
  assert.equal(order.length, 50);
  for (let i = 1; i < order.length; i++) assert.notEqual(order[i], order[i - 1]);
  assert.deepEqual(drillsApi.rouletteOrder(['a'], 3, Math.random), ['a', 'a', 'a']);
  assert.deepEqual(drillsApi.resolveParams(drillsApi.roulette, {}), { mode: 'session', rounds: 1, impLength: 'quick', impPrep: 15, spin: 'on' });
  assert.deepEqual(drillsApi.rouletteCandidates.map((d) => d.id), ['rapidFire', 'noHesitation', 'threeWords', 'bridge', 'mysteryPitch', 'flipSide', 'quickImpromptu']);
  assert.equal(drillsApi.drillDef('quickImpromptu').name, 'Impromptu round');
});

test('roulette impromptu round: builds from Impromptu topics with timing signals; scores timing, start and flow', () => {
  const qi = drillsApi.extras.quickImpromptu;
  const st = qi.build({ params: { impLength: 'standard', impPrep: 10 }, rng: Math.random, pool: () => [{ text: 'What makes a good friend?' }] });
  assert.deepEqual(st[0].signals, { green: 60, amber: 90, red: 120 });
  assert.equal(st[0].speakSec, 120); assert.equal(st[0].prepSec, 10); assert.ok(st[0].canFinishEarly);
  const audio = analyseLevels(series([1000, SIL], [8000, TALK]));
  const good = qi.score([{ ...st[0], elapsedMs: 75000, audio }]);
  const short = qi.score([{ ...st[0], elapsedMs: 20000, audio }]);
  assert.ok(good.points > short.points, `${good.points} > ${short.points}`);
  assert.match(good.headline, /inside the timing window/);
  assert.match(short.headline, /before the green/);
  assert.equal(qi.score([{ ...st[0], elapsedMs: 30000, audio: analyseLevels(series([5000, SIL])) }]).points, 0);
  assert.equal(qi.build({ params: { impLength: 'quick', impPrep: 5 }, rng: Math.random, pool: () => [] }).length, 0);
});

test('libraries: add own, hide, unhide, remove, pool and counts', () => {
  const libs = require('../js/libraries.js');
  const s = memStorage();
  const base = [{ text: 'umbrella' }, { text: 'volcano' }];
  assert.equal(libs.add(s, 'threeWords', 'words', '  giraffe ', base).ok, true);
  assert.equal(libs.add(s, 'threeWords', 'words', 'Giraffe', base).ok, false);
  assert.equal(libs.add(s, 'threeWords', 'words', 'UMBRELLA', base).ok, false);
  assert.equal(libs.add(s, 'threeWords', 'words', 'x', base).ok, false);
  libs.setHidden(s, 'threeWords', 'words', 'volcano', true);
  assert.deepEqual(libs.pool(s, 'threeWords', 'words', base).map((x) => x.text), ['giraffe', 'umbrella']);
  assert.deepEqual(libs.counts(s, 'threeWords', 'words', base), { total: 3, visible: 2, mine: 1, hidden: 1 });
  assert.ok(libs.hiddenSet(s, 'threeWords', 'words').has('volcano'));
  assert.match(libs.add(s, 'threeWords', 'words', 'volcano', base).reason, /visible again/);
  libs.removeOwn(s, 'threeWords', 'words', 'giraffe');
  assert.deepEqual(libs.pool(s, 'threeWords', 'words', base).map((x) => x.text), ['umbrella', 'volcano']);
  assert.equal(libs.pool(s, 'bridge', 'messages', base).length, 2); // other drills unaffected
});

test('history: drill and roulette stats; practice insights ignore drill sessions', () => {
  const s = memStorage();
  const d = (i, pts, ms) => history.upsert(s, { id: i, type: 'drill', drillId: 'rapidFire', points: pts, date: `2026-12-0${i}T10:00:00Z`, audio: { firstSpeechMs: ms } });
  d(1, 50, 4000); d(2, 70, 2000); d(3, 90, 1000);
  history.upsert(s, { id: 9, type: 'drill-session', drillId: 'rapidFire', date: '2026-12-03T10:01:00Z', average: 70 });
  history.upsert(s, { id: 10, type: 'roulette-session', date: '2026-12-04T10:00:00Z', average: 66, rounds: [{ drillId: 'bridge', points: 66 }] });
  const list = history.read(s);
  const st = history.drillStats(list, 'rapidFire');
  assert.equal(st.rounds, 3); assert.equal(st.sessions, 1); assert.equal(st.best, 90); assert.equal(st.recentAvg, 70);
  assert.equal(st.recentLatency, 7 / 3);
  assert.equal(history.drillStats(list, 'bridge').rounds, 0);
  const rs = history.rouletteStats(list);
  assert.equal(rs.sessions, 1); assert.equal(rs.best, 66); assert.equal(rs.drillCounts.bridge, 1);
  assert.equal(history.insights(list, 250).sessions, 0);
});

test('custom topics: own questions go into "My questions" and can be removed', () => {
  const ct = require('../js/custom-topics.js');
  const s = memStorage();
  const t = ct.addOwn(s, '  What is your favourite word, and why? ');
  assert.equal(t.category, 'My questions');
  assert.equal(t.question, 'What is your favourite word, and why?');
  assert.equal(ct.addOwn(s, 'what is your favourite word, and why?'), null);
  assert.equal(ct.addOwn(s, 'hi'), null);
  ct.removeOne(s, t.id);
  assert.equal(ct.read(s).length, 0);
});

test('text: word diff rebuilds both texts and reports kept ratio', () => {
  const a = 'Um I think cooking is good because it saves money';
  const b = 'I believe every adult should cook, because it saves money.';
  const segs = text.diffWords(a, b);
  const rebuild = (types) => segs.filter((s) => types.includes(s.type)).map((s) => s.text).join(' ');
  assert.equal(rebuild(['same', 'add']), b);
  const bare = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, '');
  assert.equal(bare(rebuild(['same', 'del'])), bare(a)); // matching ignores punctuation, so 'same' words carry the new punctuation
  assert.ok(segs.some((s) => s.type === 'del' && /Um/.test(s.text)));
  const r = text.keptRatio(segs);
  assert.ok(r > 0.3 && r < 0.8, String(r));
  assert.deepEqual(text.diffWords('', 'New words'), [{ type: 'add', text: 'New words' }]);
});

test('usage: records per month, estimates cost, enforces limit, rolls over', () => {
  const usage = require('../js/usage.js');
  const s = memStorage();
  const dec = new Date('2026-12-06T00:00:00Z');
  usage.record(s, 'coach', { inputTokens: 1000, outputTokens: 500 }, {}, dec);
  usage.record(s, 'transcribe', null, { audioSeconds: 120, ownKey: true }, dec);
  const c = usage.read(s, dec).current;
  assert.equal(usage.totalCalls(c), 2);
  assert.equal(c.ownKeyCalls, 1);
  assert.equal(usage.estimate(c, { textInputPerM: 0.4, textOutputPerM: 1.6, transcribePerMinute: 0.003 }), 0.0072);
  assert.equal(usage.overLimit(s, 2, dec), true);
  assert.equal(usage.overLimit(s, 0, dec), false);
  const jan = new Date('2027-01-02T00:00:00Z');
  const d = usage.read(s, jan);
  assert.equal(usage.totalCalls(d.current), 0);
  assert.equal(d.past[0].month, '2026-12');
});

test('custom topics: decks, ids, duplicates and delete', () => {
  const ct = require('../js/custom-topics.js');
  const s = memStorage();
  const added = ct.add(s, ' job interviews ', [{ question: 'What makes a great first impression?', difficulty: 'Beginner' }, { question: 'Describe your ideal team.' }]);
  assert.equal(added.length, 2);
  assert.equal(added[0].id, 100001);
  assert.equal(added[0].category, 'Theme: job interviews');
  assert.equal(added[1].difficulty, 'Intermediate');
  assert.equal(ct.add(s, 'job interviews', [{ question: 'what makes a great first impression?' }]).length, 0);
  ct.add(s, 'travel', [{ question: 'Where would you go tomorrow?' }]);
  assert.deepEqual(ct.decks(s), [{ category: 'Theme: job interviews', count: 2 }, { category: 'Theme: travel', count: 1 }]);
  assert.equal(ct.read(s)[2].id, 100003);
  ct.removeCategory(s, 'Theme: job interviews');
  assert.equal(ct.read(s).length, 1);
});

test('structures: all seven present with guidance, steps, labelled example; server and page accept every id', () => {
  const st = require('../js/structures.js');
  assert.deepEqual(st.ids, ['prep', 'past', 'star', 'psb', 'verdict', 'three', 'story']);
  for (const x of st.list) {
    assert.ok(x.when && x.steps.length >= 3 && x.example.question && x.example.parts.length >= 3, x.id);
    for (const [label, txt] of x.example.parts) assert.ok(label && txt.length > 20, x.id + ' ' + label);
  }
  const fs = require('node:fs'), path = require('node:path');
  const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const id of st.ids) {
    assert.match(serverSrc, new RegExp(`'${id}'`), 'server list missing ' + id);
    assert.match(html, new RegExp(`<option value="${id}">`), 'dropdown missing ' + id);
  }
});

test('drill play screens: every activity has structures with examples and phrases; setup vs settings split', () => {
  const st = require('../js/structures.js');
  for (const id of [...drillsApi.list.map((d) => d.id), 'quickImpromptu', 'roulette']) {
    const g = st.drillGuides[id];
    assert.ok(g && g.structures.length >= 2 && g.tips.length >= 3 && g.tipsTitle, id);
    for (const sid of g.structures) {
      const s = st.byId[sid];
      assert.ok(s && s.when && s.steps.length >= 3 && s.example.parts.length >= 3, id + ' → ' + sid);
    }
  }
  for (const d of [...drillsApi.list, drillsApi.roulette]) {
    assert.ok(d.params.some((p) => p.setup), d.id + ' has setup fields');
    assert.ok(d.params.some((p) => p.id === 'rounds' && !p.setup), d.id + ' default rounds stays in Settings');
  }
});

/* ---------- Speaking confidence (shared by every activity) ---------- */
const FB = require('../js/feedback.js');
test('confidence: quick, smooth, well-paced answers score high; slow starts and long pauses score lower', () => {
  assert.equal(FB.confidence({}), null); // not measured
  assert.equal(FB.confidence({ firstSpeechMs: null }).score, 0);
  const great = FB.confidence({ firstSpeechMs: 1200, pauseCount: 0, longestPauseMs: 0, speechSpanMs: 60000, elapsedS: 60, words: 140, fillers: 0 });
  assert.equal(great.score, 100); assert.equal(great.label, 'Confident'); assert.equal(great.parts.length, 4);
  const shaky = FB.confidence({ firstSpeechMs: 7000, pauseCount: 4, longestPauseMs: 6000, speechSpanMs: 60000, elapsedS: 60, words: 80, fillers: 6 });
  assert.ok(shaky.score < 40, 'shaky ' + shaky.score); assert.equal(shaky.label, 'Building confidence');
  const noTranscript = FB.confidence({ firstSpeechMs: 2500, pauseCount: 1, longestPauseMs: 2500, elapsedS: 20, words: 0 });
  assert.equal(noTranscript.parts.length, 2); // pace and fillers need words
  assert.ok(noTranscript.score > 80 && noTranscript.score < 100);
});
test('tiles: graded like Impromptu Studio', () => {
  const t = FB.tiles({ firstSpeechMs: 2000, pauseCount: 0, longestPauseMs: 0, elapsedS: 75, onTime: true, words: 0 });
  assert.deepEqual(t.map((x) => x.cls), ['good', 'good', 'good', '', '', '']);
  assert.equal(t[1].value, '1:15');
  const w = FB.tiles({ firstSpeechMs: 8000, pauseCount: 5, longestPauseMs: 5000, elapsedS: 10, onTime: false, wpm: 200, words: 30, fillers: 2, possibleFillers: 1 });
  assert.deepEqual(w.map((x) => x.cls), ['warn', 'warn', 'warn', 'warn', 'warn', '']);
  assert.equal(w[5].value, '2 + 1?');
});

/* ---------- Streak and improvement ---------- */
test('streak: days in a row, kept alive until a whole day is missed', () => {
  const now = new Date('2026-12-10T09:00:00');
  const at = (daysAgo, type = 'practice') => { const d = new Date(now); d.setDate(d.getDate() - daysAgo); return { type, date: d.toISOString() }; };
  let s = history.streak([at(0), at(1), at(1, 'drill'), at(2), at(5), at(6), at(7), at(8)], now);
  assert.deepEqual([s.current, s.best, s.today, s.totalDays], [3, 4, true, 7]);
  assert.equal(s.recent.length, 14); assert.equal(s.recent[13].on, true); assert.equal(s.recent[10].on, false);
  s = history.streak([at(1), at(2)], now); // nothing yet today: the streak is still alive
  assert.deepEqual([s.current, s.today], [2, false]);
  s = history.streak([at(2), at(3)], now); // missed yesterday
  assert.equal(s.current, 0); assert.equal(s.best, 2);
  assert.equal(history.streak([{ type: 'drill-session', date: now.toISOString() }], now).current, 0); // session summaries don't count twice
});
test('improvement: first attempts compared with the latest', () => {
  const day = (i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString();
  const list = [];
  for (let i = 0; i < 10; i++) list.push({ type: 'practice', date: day(i), confidence: 50 + i * 4, aiScore: i < 3 ? null : 60 + i, speakingSeconds: 60, words: 120, fillers: 10 - i, audio: { pauseCount: 6 - Math.floor(i / 2) } });
  for (let i = 0; i < 6; i++) list.push({ type: 'drill', drillId: 'rapidFire', date: day(i), points: 40 + i * 5, answers: [] });
  const imp = history.improvement(list.reverse()); // stored newest first
  assert.equal(imp.confidence.first, 58); assert.equal(imp.confidence.last, 78); assert.equal(imp.confidence.change, 20);
  assert.equal(imp.ai.count, 7);
  assert.ok(imp.pauses.change < 0 && imp.fillers.change < 0);
  assert.equal(Math.round(imp.points.pct), 33); // (60-45)/45
  assert.equal(history.improvement([]).confidence, null);
});
