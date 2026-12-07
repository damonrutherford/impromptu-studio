/* Per-drill libraries: built-in items plus the user's own additions, minus items they have hidden.
   Pure functions take a Storage-like object so they can be tested in Node. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});
  const KEY = 'impromptu-drill-libraries-v1';
  const MAX_LEN = 160;
  const norm = (t) => String(t || '').trim().replace(/\s+/g, ' ');
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  function readAll(storage) {
    try { const v = JSON.parse(storage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  }
  function writeAll(storage, all) { try { storage.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; } }
  function slot(all, drillId, colId) {
    all[drillId] = all[drillId] || {};
    const s = (all[drillId][colId] = all[drillId][colId] || {});
    s.added = Array.isArray(s.added) ? s.added : [];
    s.hidden = Array.isArray(s.hidden) ? s.hidden : [];
    return s;
  }

  /** Every item for the library screen: [{text, tag, mine, hidden}] — user's own first. */
  function list(storage, drillId, colId, baseItems) {
    const s = slot(readAll(storage), drillId, colId);
    const hidden = (t) => s.hidden.some((h) => same(h, t));
    return [
      ...s.added.map((text) => ({ text, tag: 'Mine', mine: true, hidden: hidden(text) })),
      ...baseItems.map((b) => ({ ...b, mine: false, hidden: hidden(b.text) }))
    ];
  }

  /** Items a drill may use: visible built-in items plus the user's own. */
  function pool(storage, drillId, colId, baseItems) {
    return list(storage, drillId, colId, baseItems).filter((x) => !x.hidden);
  }

  /** Add the user's own item. Returns {ok, reason}. */
  function add(storage, drillId, colId, text, baseItems = []) {
    const t = norm(text);
    if (t.length < 2) return { ok: false, reason: 'Type something first.' };
    if (t.length > MAX_LEN) return { ok: false, reason: `Keep it under ${MAX_LEN} characters.` };
    const all = readAll(storage), s = slot(all, drillId, colId);
    if (s.added.some((x) => same(x, t)) || baseItems.some((b) => same(b.text, t))) {
      // If it exists but is hidden, adding it again simply shows it.
      const wasHidden = s.hidden.some((h) => same(h, t));
      s.hidden = s.hidden.filter((h) => !same(h, t));
      writeAll(storage, all);
      return wasHidden ? { ok: true, reason: 'That item was hidden; it is visible again.' } : { ok: false, reason: 'That is already in the library.' };
    }
    s.added.unshift(t);
    writeAll(storage, all);
    return { ok: true };
  }

  function setHidden(storage, drillId, colId, text, hide) {
    const all = readAll(storage), s = slot(all, drillId, colId);
    s.hidden = s.hidden.filter((h) => !same(h, text));
    if (hide) s.hidden.push(norm(text));
    return writeAll(storage, all);
  }

  function removeOwn(storage, drillId, colId, text) {
    const all = readAll(storage), s = slot(all, drillId, colId);
    s.added = s.added.filter((x) => !same(x, text));
    s.hidden = s.hidden.filter((h) => !same(h, text));
    return writeAll(storage, all);
  }

  function counts(storage, drillId, colId, baseItems) {
    const l = list(storage, drillId, colId, baseItems);
    return { total: l.length, visible: l.filter((x) => !x.hidden).length, mine: l.filter((x) => x.mine).length, hidden: l.filter((x) => x.hidden).length };
  }

  /** Set of hidden texts (lower-case) for quick filtering. */
  function hiddenSet(storage, drillId, colId) {
    return new Set(slot(readAll(storage), drillId, colId).hidden.map((h) => h.toLowerCase()));
  }

  App.libraries = { KEY, list, pool, add, setHidden, removeOwn, counts, hiddenSet };
  if (typeof module !== 'undefined') module.exports = App.libraries;
})(typeof window !== 'undefined' ? window : globalThis);
