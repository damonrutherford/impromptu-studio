/* Topic decks generated from a user's theme, saved in this browser. Pure functions take a Storage-like object. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});
  const KEY = 'impromptu-custom-topics-v1';
  const FIRST_ID = 100001; // well clear of the built-in question ids
  const MAX = 300;

  function read(storage) {
    try { const v = JSON.parse(storage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  function write(storage, list) { try { storage.setItem(KEY, JSON.stringify(list.slice(-MAX))); return true; } catch { return false; } }

  const categoryFor = (theme) => 'Theme: ' + String(theme).trim().replace(/\s+/g, ' ').slice(0, 40);

  /** Add generated topics for a theme. Skips questions already saved. Returns the newly added topics. */
  function add(storage, theme, topics, now = new Date(), categoryOverride) {
    const list = read(storage);
    const existing = new Set(list.map((t) => t.question.toLowerCase()));
    let next = list.reduce((m, t) => Math.max(m, t.id), FIRST_ID - 1) + 1;
    const category = categoryOverride || categoryFor(theme);
    const added = [];
    for (const t of topics) {
      const q = String(t.question || '').trim();
      if (!q || existing.has(q.toLowerCase())) continue;
      existing.add(q.toLowerCase());
      added.push({ id: next++, category, question: q, difficulty: t.difficulty || 'Intermediate', theme: String(theme).trim(), custom: true, created: now.toISOString() });
    }
    write(storage, [...list, ...added]);
    return added;
  }

  function removeCategory(storage, category) {
    return write(storage, read(storage).filter((t) => t.category !== category));
  }

  /** Decks: [{category, count}] in the order first created. */
  function decks(storage) {
    const m = new Map();
    for (const t of read(storage)) m.set(t.category, (m.get(t.category) || 0) + 1);
    return [...m].map(([category, count]) => ({ category, count }));
  }

  const OWN = 'My questions';
  /** Add one question the user wrote themselves. Returns the new topic, or null if it already exists. */
  function addOwn(storage, question, difficulty = 'Intermediate', now = new Date()) {
    const q = String(question || '').trim().replace(/\s+/g, ' ').slice(0, 160);
    if (q.length < 5) return null;
    return add(storage, OWN, [{ question: q, difficulty }], now, OWN)[0] || null;
  }
  function removeOne(storage, id) { return write(storage, read(storage).filter((t) => t.id !== id)); }

  App.customTopics = { KEY, FIRST_ID, OWN, read, add, addOwn, removeOne, removeCategory, decks, categoryFor };
  if (typeof module !== 'undefined') module.exports = App.customTopics;
})(typeof window !== 'undefined' ? window : globalThis);
