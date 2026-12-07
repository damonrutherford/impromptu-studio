/* Pure timing rules: signal thresholds, clock text and progress. No DOM access. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});

  const presets = {
    auto: {
      label: 'Standard: green at halfway, amber near the end, red at time',
      fixedDuration: null,
      thresholds(d) {
        const amber = d - Math.min(30, Math.round(d / 4));
        return { green: Math.round(d / 2), amber, red: d, stop: d };
      }
    },
    club: {
      label: 'Speaking-club impromptu: green 1:00, amber 1:30, red 2:00, 30s grace',
      fixedDuration: 120,
      thresholds() {
        return { green: 60, amber: 90, red: 120, stop: 150 };
      }
    }
  };

  function thresholds(presetId, duration) {
    const p = presets[presetId] || presets.auto;
    return p.thresholds(p.fixedDuration || duration);
  }

  function mmss(n) {
    const s = Math.max(0, Math.floor(n));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  /** Clock text for a phase. Past the red time the clock shows overtime as +mm:ss. */
  function clockText(elapsed, total, direction) {
    if (elapsed > total) return '+' + mmss(elapsed - total);
    return direction === 'up' ? mmss(elapsed) : mmss(total - elapsed);
  }

  /** Signal colour, label and bar percentage for a given phase and elapsed seconds. */
  function signal(phase, elapsed, t, prepTotal) {
    if (phase === 'idle') return { colour: 'neutral', percent: 0, label: `Ready · green ${mmss(t.green)} · amber ${mmss(t.amber)} · red ${mmss(t.red)}` };
    if (phase === 'prep') {
      const pct = Math.min(100, Math.round((elapsed / Math.max(1, prepTotal)) * 100));
      return { colour: 'prep', percent: pct, label: 'Preparing · ' + mmss(prepTotal - elapsed) + ' remaining' };
    }
    const percent = Math.min(100, Math.round((elapsed / Math.max(1, t.red)) * 100));
    let colour = 'neutral';
    let label = 'Speaking · ' + mmss(t.red - elapsed) + ' to red';
    if (elapsed > t.red) { colour = 'red'; label = 'Over time · wrap up now (+' + mmss(elapsed - t.red) + ')'; }
    else if (elapsed >= t.red) { colour = 'red'; label = 'Red · time is up'; }
    else if (elapsed >= t.amber) { colour = 'amber'; label = 'Amber · start concluding'; }
    else if (elapsed >= t.green) { colour = 'green'; label = 'Green · minimum time reached'; }
    if (phase === 'done') label = elapsed >= t.red ? 'Finished at ' + mmss(elapsed) : 'Stopped at ' + mmss(elapsed);
    return { colour, percent, label };
  }

  /** Where the speaker finished relative to the signals. */
  function finishVerdict(elapsed, t) {
    if (elapsed < t.green) return { code: 'short', text: 'Finished before the green signal' };
    if (elapsed <= t.red) return { code: 'ok', text: 'Finished within the green–red window' };
    if (elapsed <= t.stop) return { code: 'grace', text: 'Ran into the grace period after red' };
    return { code: 'over', text: 'Ran over time' };
  }

  App.timing = { presets, thresholds, mmss, clockText, signal, finishVerdict };
  if (typeof module !== 'undefined') module.exports = App.timing;
})(typeof window !== 'undefined' ? window : globalThis);
