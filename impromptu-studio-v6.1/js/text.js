/* Pure transcript metrics. No DOM access. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});

  function words(text) {
    return (String(text || '').match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) || []);
  }

  // Sounds that are almost always fillers.
  const DEFINITE = /\b(?:u+m+|u+h+|e+r+m+|e+r+|a+h+|h+m+)\b/gi;
  // Words that are fillers only in some contexts; counted when set off by commas or at a sentence boundary.
  const POSSIBLE = [
    /(?:^|[,.;!?]\s*)like\s*,/gi,           // "..., like, ..."
    /\blike\s*,/gi,                          // "it was like, huge"
    /\byou know(?=\s*[,.!?]|\s*$)/gi,        // "you know," / "you know."
    /\bi mean\s*,/gi,
    /\b(?:basically|actually|literally|honestly)\s*,/gi,
    /(?:^|[,.;!?]\s*)(?:so|well|right|okay|ok)\s*,/gi,
    /(?<!\b(?:what|which|this|that|the|a|any|some|every|no|one|same)\s)\b(?:sort|kind) of\b(?!\s+(?:thing|person|people|place|way|day|story|book|job|food|music|work|leader|friend)s?\b)/gi
  ];

  function fillers(text) {
    const t = String(text || '');
    const definite = (t.match(DEFINITE) || []).length;
    // Avoid double counting "like," matched by both of the first two patterns.
    const seen = new Set();
    let possible = 0;
    for (const re of POSSIBLE) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(t))) {
        const end = m.index + m[0].length;
        if (!seen.has(end)) { seen.add(end); possible++; }
        if (m[0].length === 0) re.lastIndex++;
      }
    }
    return { definite, possible, total: definite + possible };
  }

  function wpm(wordCount, seconds) {
    return seconds >= 10 ? Math.round((wordCount * 60) / seconds) : null;
  }

  /** Phrases of three words repeated within one answer (a hesitation habit). */
  function repeatedPhrases(text) {
    const w = words(text).map((x) => x.toLowerCase());
    const counts = new Map();
    for (let i = 0; i + 2 < w.length; i++) {
      const k = w.slice(i, i + 3).join(' ');
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...counts].filter(([, n]) => n > 1).map(([phrase, n]) => ({ phrase, n }));
  }

  /** Which target words appear in the text (matching simple plural/verb endings). */
  function wordsUsed(text, targets) {
    const set = new Set(words(text).map((x) => x.toLowerCase()));
    return targets.filter((t) => {
      const b = t.toLowerCase();
      return set.has(b) || set.has(b + 's') || set.has(b + 'es') || set.has(b + 'ed') || set.has(b + 'ing') || (b.endsWith('y') && set.has(b.slice(0, -1) + 'ies'));
    });
  }

  /**
   * Word-level difference between two texts (longest common subsequence, case-insensitive, ignoring punctuation for matching).
   * Returns segments [{type:'same'|'add'|'del', text}] that rebuild the new text from 'same'+'add' and the old from 'same'+'del'.
   */
  function diffWords(oldText, newText) {
    const a = String(oldText || '').split(/\s+/).filter(Boolean);
    const b = String(newText || '').split(/\s+/).filter(Boolean);
    const key = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
    const ka = a.map(key), kb = b.map(key);
    if (a.length * b.length > 1_500_000) return [{ type: 'del', text: a.join(' ') }, { type: 'add', text: b.join(' ') }];
    const n = a.length, m = b.length;
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = ka[i] && ka[i] === kb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [];
    const push = (type, text) => { const last = out[out.length - 1]; if (last && last.type === type) last.text += ' ' + text; else out.push({ type, text }); };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (ka[i] && ka[i] === kb[j]) { push('same', b[j]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) push('del', a[i++]);
      else push('add', b[j++]);
    }
    while (i < n) push('del', a[i++]);
    while (j < m) push('add', b[j++]);
    return out;
  }

  /** Share of the new text's words that were kept from the original (0..1). */
  function keptRatio(segments) {
    const count = (t) => t.split(/\s+/).filter(Boolean).length;
    const same = segments.filter((s) => s.type === 'same').reduce((x, s) => x + count(s.text), 0);
    const total = segments.filter((s) => s.type !== 'del').reduce((x, s) => x + count(s.text), 0);
    return total ? same / total : 0;
  }

  App.text = { words, fillers, wpm, repeatedPhrases, wordsUsed, diffWords, keptRatio };
  if (typeof module !== 'undefined') module.exports = App.text;
})(typeof window !== 'undefined' ? window : globalThis);
