/* Progress sync between this browser and the user's account.
   Pure functions (snapshot / merge / apply) take a Storage-like object so they can be tested in Node.
   The merge is three-way: BASE (what this device last synced), LOCAL (this device now) and REMOTE (the account now).
   Something deleted on either side since the last sync stays deleted; something added on either side is kept;
   when both sides have an item, the side that changed it since the last sync wins. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});
  const VERSION = 1;
  const HISTORY_MAX = 500;
  const K = () => ({
    history: (App.config && App.config.storage && App.config.storage.history) || 'impromptu-history-v2',
    prefs: (App.config && App.config.storage && App.config.storage.prefs) || 'impromptu-preferences-v3',
    topics: 'impromptu-custom-topics-v1',
    libraries: 'impromptu-drill-libraries-v1'
  });
  // Settings that belong to one device, never copied between devices (headset board position, seated VR, this device's AI spending cap).
  const DEVICE_PREFS = ['vrBoardPose', 'vrSeated', 'aiMonthlyLimit'];
  const SEP = '\u0001';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const parse = (raw, fallback) => { try { const v = JSON.parse(raw); return v == null ? fallback : v; } catch { return fallback; } };

  const empty = () => ({ v: VERSION, history: [], topics: [], libraries: {}, prefs: {} });
  function normal(s) {
    s = s && typeof s === 'object' ? s : {};
    return {
      v: VERSION,
      history: Array.isArray(s.history) ? s.history : [],
      topics: Array.isArray(s.topics) ? s.topics : [],
      libraries: s.libraries && typeof s.libraries === 'object' ? s.libraries : {},
      prefs: s.prefs && typeof s.prefs === 'object' ? s.prefs : {}
    };
  }

  /** What this browser holds that belongs in the account. */
  function snapshot(storage) {
    const k = K();
    const prefs = { ...parse(storage.getItem(k.prefs), {}) };
    DEVICE_PREFS.forEach((p) => delete prefs[p]);
    return normal({
      history: parse(storage.getItem(k.history), []),
      topics: parse(storage.getItem(k.topics), []),
      libraries: parse(storage.getItem(k.libraries), {}),
      prefs
    });
  }

  /** Write a merged snapshot back into this browser (device-only settings are kept). */
  function apply(storage, snap) {
    const k = K(), s = normal(snap);
    const devicePrefs = {};
    const current = parse(storage.getItem(k.prefs), {});
    DEVICE_PREFS.forEach((p) => { if (p in current) devicePrefs[p] = current[p]; });
    storage.setItem(k.history, JSON.stringify(s.history));
    storage.setItem(k.topics, JSON.stringify(s.topics));
    storage.setItem(k.libraries, JSON.stringify(s.libraries));
    storage.setItem(k.prefs, JSON.stringify({ ...s.prefs, ...devicePrefs }));
  }

  /** Three-way merge of two lists of records identified by keyOf. Returns [{key, item, from}] in local-then-remote order. */
  function mergeList(base, local, remote, keyOf) {
    const b = new Map(base.map((x) => [keyOf(x), x]));
    const l = new Map(local.map((x) => [keyOf(x), x]));
    const r = new Map(remote.map((x) => [keyOf(x), x]));
    const out = new Map();
    for (const [key, x] of l) {
      if (b.has(key) && !r.has(key)) continue; // deleted in the account since this device last synced
      const changedHere = !b.has(key) || !same(b.get(key), x);
      out.set(key, { key, item: r.has(key) && !changedHere ? r.get(key) : x, from: r.has(key) ? 'both' : 'local' });
    }
    for (const [key, x] of r) {
      if (out.has(key)) continue;
      if (b.has(key) && !l.has(key)) continue; // deleted on this device since it last synced
      out.set(key, { key, item: x, from: 'remote' });
    }
    return [...out.values()];
  }

  function flattenLibraries(libs) {
    const rows = [];
    for (const [drill, cols] of Object.entries(libs || {})) {
      for (const [col, slot] of Object.entries(cols || {})) {
        for (const kind of ['added', 'hidden']) {
          for (const text of (slot && Array.isArray(slot[kind]) ? slot[kind] : [])) rows.push({ drill, col, kind, text: String(text) });
        }
      }
    }
    return rows;
  }
  function buildLibraries(rows) {
    const out = {};
    for (const { drill, col, kind, text } of rows) {
      out[drill] = out[drill] || {};
      const s = (out[drill][col] = out[drill][col] || { added: [], hidden: [] });
      s[kind].push(text);
    }
    return out;
  }

  function mergePrefs(base, local, remote) {
    const out = {};
    const keys = new Set([...Object.keys(remote), ...Object.keys(local)]);
    for (const key of keys) {
      if (DEVICE_PREFS.includes(key)) continue;
      const changedHere = key in local && !same(local[key], base[key]);
      out[key] = changedHere || !(key in remote) ? local[key] : remote[key];
    }
    return out;
  }

  /** Merge base/local/remote snapshots into the new shared state. */
  function merge(base, local, remote) {
    base = normal(base); local = normal(local); remote = normal(remote);

    // Custom questions: identified by their wording. Ids are per device, so a local-only question whose id is
    // already taken by another question gets a fresh id (and its history entries follow it).
    const topicRows = mergeList(base.topics, local.topics, remote.topics, (t) => String(t.question || '').trim().toLowerCase());
    const used = new Set(topicRows.filter((r) => r.from !== 'local').map((r) => r.item.id));
    let nextId = Math.max(App.customTopics?.FIRST_ID || 100001, ...topicRows.map((r) => Number(r.item.id) || 0)) + 1;
    const remap = new Map();
    const topics = topicRows.map((r) => {
      if (r.from !== 'local' || !used.has(r.item.id)) { used.add(r.item.id); return r.item; }
      const id = nextId++; remap.set(r.item.id, id); used.add(id);
      return { ...r.item, id };
    });

    const historyRows = mergeList(base.history, local.history, remote.history, (h) => String(h.id));
    const history = historyRows
      .map((r) => (r.from === 'local' && remap.has(r.item.topicId) ? { ...r.item, topicId: remap.get(r.item.topicId) } : r.item))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, HISTORY_MAX);

    const libKey = (x) => [x.drill, x.col, x.kind, x.text.toLowerCase()].join(SEP);
    const libraries = buildLibraries(mergeList(flattenLibraries(base.libraries), flattenLibraries(local.libraries), flattenLibraries(remote.libraries), libKey).map((r) => r.item));

    return { v: VERSION, history, topics, libraries, prefs: mergePrefs(base.prefs, local.prefs, remote.prefs) };
  }

  /** Comparable form, ignoring order-free noise. */
  const equal = (a, b) => same(normal(a), normal(b));
  const counts = (s) => { s = normal(s); return { history: s.history.length, topics: s.topics.length, libraryItems: flattenLibraries(s.libraries).length }; };

  App.sync = { VERSION, DEVICE_PREFS, keys: K, empty, normal, snapshot, apply, merge, mergeList, equal, counts };
  if (typeof module !== 'undefined') module.exports = App.sync;
})(typeof window !== 'undefined' ? window : globalThis);
