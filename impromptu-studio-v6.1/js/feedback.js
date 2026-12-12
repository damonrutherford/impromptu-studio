/* Shared results for every activity: graded timing tiles, the Speaking confidence meter, and the layouts for
   AI coaching and the "better version" comparison. Impromptu Studio and every drill use the same pieces, so an
   answer is graded the same way wherever you practise. Pure functions are exported for the Node tests. */
'use strict';
(function (root) {
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const secs = (ms) => (ms / 1000).toFixed(1) + 's';
  const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /**
   * Speaking confidence (0-100) from measured delivery only — no AI needed.
   * m: { firstSpeechMs, pauseCount, longestPauseMs, speechSpanMs, elapsedS, words, fillers }
   *   firstSpeechMs undefined = not measured (returns null); null = no speech detected.
   * Parts: quick start 30%, flow 30%, pace 20% and fillers 20% (pace and fillers need 8+ words over 10+ seconds).
   */
  function confidence(m) {
    if (!m || m.firstSpeechMs === undefined) return null;
    if (m.firstSpeechMs === null) return { score: 0, label: 'No speech detected', level: 'low', parts: [] };
    const parts = [];
    const fs = m.firstSpeechMs;
    parts.push({ id: 'start', label: 'Quick start', weight: 0.3, score: clamp(fs <= 2000 ? 100 : 100 - (fs - 2000) / 80),
      note: `First words after ${secs(fs)}` });
    const pauses = m.pauseCount || 0, longest = m.longestPauseMs || 0;
    parts.push({ id: 'flow', label: 'Flow', weight: 0.3, score: clamp(100 - pauses * 15 - Math.max(0, longest - 2000) / 100),
      note: pauses ? `${pauses} pause${pauses === 1 ? '' : 's'} of 2s+ (longest ${secs(longest)})` : 'No long pauses' });
    const minutes = (m.speechSpanMs ? m.speechSpanMs / 60000 : 0) || (m.elapsedS || 0) / 60;
    if (m.words >= 8 && minutes * 60 >= 10) { // same 10-second minimum as the words-per-minute tile
      const wpm = Math.round(m.words / minutes);
      const off = wpm < 115 ? 115 - wpm : wpm > 165 ? wpm - 165 : 0;
      parts.push({ id: 'pace', label: 'Steady pace', weight: 0.2, score: clamp(100 - off * 2), note: `${wpm} words per minute` });
      const f = m.fillers || 0, perMin = f / Math.max(minutes, 0.25);
      parts.push({ id: 'fillers', label: 'Few fillers', weight: 0.2, score: clamp(100 - perMin * 25), note: f ? `${f} filler word${f === 1 ? '' : 's'}` : 'No filler words heard' });
    }
    const total = parts.reduce((a, p) => a + p.weight, 0);
    const score = clamp(parts.reduce((a, p) => a + p.score * p.weight, 0) / total);
    const label = score >= 80 ? 'Confident' : score >= 60 ? 'Steady' : score >= 40 ? 'Getting there' : 'Building confidence';
    return { score, label, level: score >= 80 ? 'high' : score >= 60 ? 'mid' : 'low', parts };
  }

  /** Graded tiles, the same rules as Impromptu Studio. a: { firstSpeechMs, pauseCount, longestPauseMs, elapsedS, onTime, wpm, words, fillers, possibleFillers } */
  function tiles(a) {
    const has = a.firstSpeechMs !== undefined;
    const t = (value, label, cls) => ({ value, label, cls: cls || '' });
    return [
      t(has ? (a.firstSpeechMs == null ? 'none' : secs(a.firstSpeechMs)) : '—', 'Time to first word', has && a.firstSpeechMs != null ? (a.firstSpeechMs <= 3000 ? 'good' : a.firstSpeechMs > 6000 ? 'warn' : '') : ''),
      t(a.elapsedS != null ? `${Math.floor(a.elapsedS / 60)}:${String(Math.round(a.elapsedS % 60)).padStart(2, '0')}` : '—', 'Speaking time', a.onTime == null ? '' : a.onTime ? 'good' : 'warn'),
      t(has ? String(a.pauseCount) : '—', 'Pauses of 2s+', has ? (a.pauseCount === 0 ? 'good' : a.pauseCount > 3 ? 'warn' : '') : ''),
      t(has ? secs(a.longestPauseMs) : '—', 'Longest pause', has && a.longestPauseMs >= 4000 ? 'warn' : ''),
      t(a.wpm ?? '—', 'Words per minute', a.wpm && (a.wpm < 100 || a.wpm > 175) ? 'warn' : ''),
      t(a.words ? (a.possibleFillers ? `${a.fillers} + ${a.possibleFillers}?` : String(a.fillers)) : '—', 'Filler words', '')
    ];
  }
  const tilesHTML = (a) => tiles(a).map((x) => `<div class="metric ${x.cls}"><strong>${escape(x.value)}</strong><span>${escape(x.label)}</span></div>`).join('');

  function meterHTML(c) {
    if (!c) return '<p class="note">Turn on “Record and measure my speech” to get a Speaking confidence score.</p>';
    const bar = (score, level, big) => `<div class="cmeter${big ? ' big' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${score}"><i class="${level}" style="width:${score}%"></i></div>`;
    const lvl = (s) => (s >= 80 ? 'high' : s >= 60 ? 'mid' : 'low');
    return `<div class="confidence"><div class="confidence-head"><b>Speaking confidence</b><span class="confidence-score ${c.level}">${c.score}<small>/100</small></span><span class="confidence-label">${escape(c.label)}</span></div>`
      + bar(c.score, c.level, true)
      + (c.parts.length ? '<div class="confidence-parts">' + c.parts.map((p) => `<div><span>${escape(p.label)}</span>${bar(p.score, lvl(p.score))}<small>${escape(p.note)}</small></div>`).join('') + '</div>' : '')
      + '<p class="note">Measured from your microphone and transcript (an estimate): how quickly you started, how smoothly you kept going, your pace and filler words.</p></div>';
  }

  function coachHTML(d) {
    const scores = [['Content', d.content], ['Structure', d.structure], ['Clarity', d.clarity]].map(([l, v]) => `<div class="feedback-score"><b>${v ?? '—'}</b><span>${l}</span></div>`).join('');
    const list = (x) => '<ul class="list">' + (x || []).map((y) => '<li>' + escape(y) + '</li>').join('') + '</ul>';
    return `<b>AI coaching · estimated overall ${escape(d.overall)}/100</b><div class="feedback-grid">${scores}</div><p>${escape(d.summary)}</p>`
      + `<div class="coaching-section"><b>What worked</b>${list(d.strengths)}</div><div class="coaching-section"><b>Improvements</b>${list(d.improvements)}</div>`
      + (d.deliveryNotes ? `<div class="coaching-section"><b>Measured timing (estimate)</b><p>${escape(d.deliveryNotes)}</p></div>` : '')
      + `<div class="coaching-section"><b>Stronger opening</b><p>${escape(d.betterOpening || '—')}</p><b>Stronger conclusion</b><p>${escape(d.betterClosing || '—')}</p></div>`
      + '<p class="note">The AI reads your words and the timing measurements only. It cannot hear your voice or see you, and its judgements may be wrong.</p>';
  }

  /** "Better version" of the speaker's own answer, with additions and removals highlighted. idPrefix keeps ids unique per screen. */
  function rewriteHTML(transcript, d, text, idPrefix) {
    const segs = text.diffWords(transcript, d.improved);
    const kept = Math.round(text.keptRatio(segs) * 100);
    const diffHtml = segs.map((x) => x.type === 'same' ? escape(x.text) : x.type === 'add' ? `<ins>${escape(x.text)}</ins>` : `<del>${escape(x.text)}</del>`).join(' ');
    return `<b>A stronger version of your answer</b>`
      + (d.changes.length ? `<div class="coaching-section" style="border-top:0;margin-top:4px;padding-top:4px"><b>What changed and why</b><ol class="changes">${d.changes.map((c, i) => `<li><b>${i + 1}. ${escape(c.change)}</b><span>${escape(c.why)}</span></li>`).join('')}</ol></div>` : '')
      + `<div class="coaching-section"><div class="legend-row"><span><ins>added</ins></span><span><del>removed</del></span><span>${kept}% of the new version uses your own words</span>`
      + `<label class="inline-check" style="margin-left:auto"><input type="checkbox" id="${idPrefix}-clean"> Show clean version</label></div>`
      + `<div class="diff" id="${idPrefix}-diff">${diffHtml}</div></div>`
      + (/\[[^\]]+\]/.test(d.improved) ? '<p class="note">Text in [square brackets] is a placeholder: swap in a real example of your own.</p>' : '')
      + '<p class="note">This is one way to improve your answer, written by AI. Keep what sounds like you, then try again in your own words.</p>';
  }
  /** Wire the "Show clean version" checkbox after inserting rewriteHTML. */
  function wireRewrite(idPrefix) {
    const box = document.getElementById(idPrefix + '-clean');
    if (box) box.onchange = (e) => document.getElementById(idPrefix + '-diff').classList.toggle('clean', e.target.checked);
  }

  const api = { confidence, tiles, tilesHTML, meterHTML, coachHTML, rewriteHTML, wireRewrite };
  if (root.App) root.App.feedback = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
