'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/custom-topics.js');
const sync = require('../js/sync.js');

const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const h = (id, date, extra = {}) => ({ id, date, type: 'practice', ...extra });

test('sync: first sign-in merges guest progress with the account (union, newest first)', () => {
  const local = { history: [h(1, '2026-12-01'), h(2, '2026-12-03')] };
  const remote = { history: [h(3, '2026-12-02')] };
  const out = sync.merge(sync.empty(), local, remote);
  assert.deepEqual(out.history.map((x) => x.id), [2, 3, 1]);
});

test('sync: deletions on either side stay deleted; additions on either side are kept', () => {
  const base = { history: [h(1, '2026-12-01'), h(2, '2026-12-02')] };
  const local = { history: [h(2, '2026-12-02'), h(4, '2026-12-04')] }; // deleted 1 here, added 4
  const remote = { history: [h(1, '2026-12-01'), h(5, '2026-12-05')] }; // deleted 2 elsewhere, added 5
  assert.deepEqual(sync.merge(base, local, remote).history.map((x) => x.id), [5, 4]);
});

test('sync: an item edited here wins; otherwise the account copy wins', () => {
  const base = { history: [h(1, '2026-12-01', { aiScore: null }), h(2, '2026-12-02', { aiScore: null })] };
  const local = { history: [h(1, '2026-12-01', { aiScore: 80 }), h(2, '2026-12-02', { aiScore: null })] };
  const remote = { history: [h(1, '2026-12-01', { aiScore: null }), h(2, '2026-12-02', { aiScore: 65 })] };
  const out = sync.merge(base, local, remote).history;
  assert.equal(out.find((x) => x.id === 1).aiScore, 80);
  assert.equal(out.find((x) => x.id === 2).aiScore, 65);
});

test('sync: custom questions from two devices with clashing ids get fresh ids, and history follows', () => {
  const local = { topics: [{ id: 100001, question: 'Local question?' }], history: [h(9, '2026-12-09', { topicId: 100001 })] };
  const remote = { topics: [{ id: 100001, question: 'Remote question?' }] };
  const out = sync.merge(sync.empty(), local, remote);
  const ids = out.topics.map((t) => t.id);
  assert.equal(new Set(ids).size, 2);
  const moved = out.topics.find((t) => t.question === 'Local question?').id;
  assert.notEqual(moved, 100001);
  assert.equal(out.history[0].topicId, moved);
  // Same wording on both devices is one question, not two
  const dup = sync.merge(sync.empty(), { topics: [{ id: 100001, question: 'Same?' }] }, { topics: [{ id: 100005, question: 'same?' }] });
  assert.equal(dup.topics.length, 1);
});

test('sync: library additions and hidden items merge; removals stick', () => {
  const base = { libraries: { bridge: { messages: { added: ['Old one'], hidden: [] } } } };
  const local = { libraries: { bridge: { messages: { added: ['New here'], hidden: ['Built-in A'] } } } };
  const remote = { libraries: { bridge: { messages: { added: ['Old one', 'New there'], hidden: [] } } } };
  const s = sync.merge(base, local, remote).libraries.bridge.messages;
  assert.deepEqual(s.added.sort(), ['New here', 'New there']);
  assert.deepEqual(s.hidden, ['Built-in A']);
});

test('sync: settings changed here win, device-only settings never travel', () => {
  const base = { prefs: { theme: 'dark', sound: true } };
  const local = { prefs: { theme: 'light', sound: true, vrBoardPose: { p: [1, 2, 3] } } };
  const remote = { prefs: { theme: 'dark', sound: false } };
  const out = sync.merge(base, local, remote).prefs;
  assert.equal(out.theme, 'light');
  assert.equal(out.sound, false);
  assert.ok(!('vrBoardPose' in out));
});

test('sync: snapshot and apply round-trip through storage and keep this device\'s own settings', () => {
  const k = sync.keys();
  const store = mem({ [k.history]: JSON.stringify([h(1, '2026-12-01')]), [k.prefs]: JSON.stringify({ theme: 'dark', vrBoardPose: { p: [0, 1, 0] }, aiMonthlyLimit: 20 }) });
  const snap = sync.snapshot(store);
  assert.equal(snap.history.length, 1);
  assert.ok(!('vrBoardPose' in snap.prefs) && !('aiMonthlyLimit' in snap.prefs));
  sync.apply(store, { history: [h(7, '2026-12-07')], prefs: { theme: 'light' } });
  const prefs = JSON.parse(store.getItem(k.prefs));
  assert.equal(prefs.theme, 'light');
  assert.deepEqual(prefs.vrBoardPose, { p: [0, 1, 0] });
  assert.equal(prefs.aiMonthlyLimit, 20);
  assert.equal(JSON.parse(store.getItem(k.history))[0].id, 7);
  assert.ok(sync.equal(sync.merge(snap, snap, snap), snap));
});
