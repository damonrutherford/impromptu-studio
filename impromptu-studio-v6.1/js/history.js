/* Versioned local history. Pure functions take a Storage-like object so they can be tested in Node. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});
  const SCHEMA = 2;
  const MAX = 500;

  function keys() {
    const c = (App.config && App.config.storage) || { history: 'impromptu-history-v2', legacyHistory: 'table-topics-studio-v1' };
    return c;
  }

  function migrateLegacy(entry) {
    return {
      schema: SCHEMA,
      type: 'practice',
      id: entry.id || Date.now(),
      date: entry.date || new Date().toISOString(),
      topicId: entry.topicId,
      question: entry.question,
      category: entry.category,
      difficulty: entry.difficulty,
      targetSeconds: entry.duration,
      speakingSeconds: entry.seconds || 0,
      words: entry.words || 0,
      wpm: entry.wpm ?? null,
      fillers: entry.fillers ?? null,
      transcript: entry.text || '',
      structure: entry.structure,
      aiScore: typeof entry.aiScore === 'number' ? entry.aiScore : null,
      audio: null,
      migrated: true
    };
  }

  function read(storage) {
    const k = keys();
    try {
      const raw = storage.getItem(k.history);
      if (raw) return JSON.parse(raw);
      const legacy = storage.getItem(k.legacyHistory);
      if (legacy) {
        const migrated = JSON.parse(legacy).map(migrateLegacy);
        storage.setItem(k.history, JSON.stringify(migrated));
        return migrated;
      }
    } catch { /* fall through */ }
    return [];
  }

  function write(storage, list) {
    try { storage.setItem(keys().history, JSON.stringify(list.slice(0, MAX))); return true; } catch { return false; }
  }

  /** Insert a new entry or replace one with the same id. Newest first. */
  function upsert(storage, entry) {
    const list = read(storage).filter((x) => x.id !== entry.id);
    list.unshift({ schema: SCHEMA, ...entry });
    list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return write(storage, list);
  }

  function remove(storage, id) {
    return write(storage, read(storage).filter((x) => x.id !== id));
  }

  function avg(items, f) {
    const v = items.map(f).filter((x) => typeof x === 'number' && Number.isFinite(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  /** Summary for the Progress tab. */
  function insights(list, totalTopics) {
    const practice = list.filter((x) => !x.type || x.type === 'practice');
    const drills = list.filter((x) => x.type === 'drill');
    const recent = practice.slice(0, 5), prior = practice.slice(5, 10);
    const lat = (x) => (x.audio && typeof x.audio.firstSpeechMs === 'number' ? x.audio.firstSpeechMs / 1000 : null);
    const best = {};
    for (const d of drills) if (typeof d.points === 'number' && (best[d.drillId] == null || d.points > best[d.drillId].points)) best[d.drillId] = d;
    return {
      sessions: practice.length,
      drills: drills.length,
      uniqueTopics: new Set(practice.map((x) => x.topicId)).size,
      totalTopics,
      days: new Set(list.map((x) => String(x.date).slice(0, 10))).size,
      recentWpm: avg(recent, (x) => x.wpm),
      priorWpm: avg(prior, (x) => x.wpm),
      recentLatency: avg(recent, lat),
      priorLatency: avg(prior, lat),
      recentPauses: avg(recent, (x) => (x.audio ? x.audio.pauseCount : null)),
      latestAi: (practice.find((x) => typeof x.aiScore === 'number') || {}).aiScore ?? null,
      bestDrills: best
    };
  }

  /** Stats for one drill's Progress tab and home card. Sessions are 'drill-session' entries; rounds are 'drill' entries. */
  function drillStats(list, drillId) {
    const rounds = list.filter((x) => x.type === 'drill' && x.drillId === drillId);
    const sessions = list.filter((x) => x.type === 'drill-session' && x.drillId === drillId);
    const pts = rounds.map((r) => r.points).filter((n) => typeof n === 'number');
    const recent = pts.slice(0, 5), prior = pts.slice(5, 10);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const lats = rounds.slice(0, 5).map((r) => (r.audio && typeof r.audio.firstSpeechMs === 'number' ? r.audio.firstSpeechMs / 1000 : null)).filter((x) => x != null);
    const confs = rounds.map((r) => r.confidence).filter((n) => typeof n === 'number');
    return {
      rounds: rounds.length, sessions: sessions.length,
      best: pts.length ? Math.max(...pts) : null,
      recentAvg: mean(recent), priorAvg: mean(prior),
      recentLatency: mean(lats),
      recentConfidence: mean(confs.slice(0, 5)), priorConfidence: mean(confs.slice(5, 10)),
      lastPlayed: rounds[0] ? rounds[0].date : null,
      days: new Set(rounds.map((r) => String(r.date).slice(0, 10))).size
    };
  }

  /* ---------- Streak: days in a row with any practice (local dates) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
  const practised = (x) => x.type === 'practice' || x.type === 'drill';
  /** { current, best, today, totalDays, recent: [{ key, on }] } — a streak stays alive until a whole day is missed. */
  function streak(list, now = new Date()) {
    const days = new Set(list.filter(practised).map((x) => dayKey(x.date)));
    const d = new Date(now); d.setHours(12, 0, 0, 0);
    const today = days.has(dayKey(d));
    if (!today) d.setDate(d.getDate() - 1);
    let current = 0;
    while (days.has(dayKey(d))) { current++; d.setDate(d.getDate() - 1); }
    let best = 0, run = 0, prev = null;
    for (const k of [...days].sort()) {
      const t = new Date(k + 'T12:00:00');
      run = prev && Math.round((t - prev) / 86400000) === 1 ? run + 1 : 1;
      best = Math.max(best, run); prev = t;
    }
    const recent = [];
    for (let i = 13; i >= 0; i--) { const x = new Date(now); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - i); recent.push({ key: dayKey(x), on: days.has(dayKey(x)) }); }
    return { current, best: Math.max(best, current), today, totalDays: days.size, recent };
  }

  /* ---------- Improvement: your first attempts compared with your latest ---------- */
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  /** Compares the mean of your first few values with your latest few (needs at least 6). */
  function trend(values) {
    if (values.length < 6) return null;
    const n = Math.min(5, Math.floor(values.length / 2));
    const first = mean(values.slice(0, n)), last = mean(values.slice(-n));
    return { first, last, change: last - first, count: values.length };
  }
  function improvement(list) {
    const chron = list.filter(practised).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
    const conf = [], ai = [], pauses = [], fillers = [];
    for (const x of chron) {
      if (x.type === 'practice') {
        if (typeof x.confidence === 'number') conf.push(x.confidence);
        if (typeof x.aiScore === 'number') ai.push(x.aiScore);
        const min = (x.speakingSeconds || 0) / 60;
        if (x.audio && typeof x.audio.pauseCount === 'number' && min >= 1 / 3) pauses.push(x.audio.pauseCount / min);
        if (x.words > 0 && typeof x.fillers === 'number' && min >= 1 / 3) fillers.push(x.fillers / min);
      } else {
        if (typeof x.confidence === 'number') conf.push(x.confidence);
        for (const a of x.answers || []) {
          if (typeof a.ai === 'number') ai.push(a.ai);
          const min = (a.seconds || 0) / 60;
          if (typeof a.pauses === 'number' && min >= 1 / 6) pauses.push(a.pauses / min);
          if (a.words > 0 && typeof a.fillers === 'number' && min >= 1 / 6) fillers.push(a.fillers / min);
        }
      }
    }
    // Game points differ between drills, so compare each drill with itself, then average the % change
    const byDrill = {};
    for (const x of chron) if (x.type === 'drill' && typeof x.points === 'number') (byDrill[x.drillId] = byDrill[x.drillId] || []).push(x.points);
    const pcts = Object.values(byDrill).filter((p) => p.length >= 4).map((p) => {
      const n = Math.min(3, Math.floor(p.length / 2)), first = mean(p.slice(0, n)), last = mean(p.slice(-n));
      return ((last - first) / Math.max(1, first)) * 100;
    });
    return {
      confidence: trend(conf), ai: trend(ai), pauses: trend(pauses), fillers: trend(fillers),
      points: pcts.length ? { pct: mean(pcts), drills: pcts.length } : null
    };
  }

  function rouletteStats(list) {
    const s = list.filter((x) => x.type === 'roulette-session');
    const avgs = s.map((x) => x.average).filter((n) => typeof n === 'number');
    const drillCounts = {};
    for (const x of s) for (const r of x.rounds || []) drillCounts[r.drillId] = (drillCounts[r.drillId] || 0) + 1;
    return { sessions: s.length, best: avgs.length ? Math.max(...avgs) : null, recentAvg: avgs.length ? avgs.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, avgs.length) : null, drillCounts, lastPlayed: s[0] ? s[0].date : null };
  }

  App.history = { SCHEMA, read, write, upsert, remove, insights, migrateLegacy, drillStats, rouletteStats, streak, improvement, trend };
  if (typeof module !== 'undefined') module.exports = App.history;
})(typeof window !== 'undefined' ? window : globalThis);
