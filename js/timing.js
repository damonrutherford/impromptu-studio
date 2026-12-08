/* Pure timing rules: signal thresholds, clock text and progress. No DOM access. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});

  const presets = {
    auto: {
      label: 'Standard: aim for at least half your speaking time',
      fixedDuration: null,
      thresholds(d) {
        const amber = d - Math.min(30, Math.round(d / 4));
        return { green: Math.round(d / 2), amber, red: d, stop: d };
      }
    },
    club: {
      label: 'Speaking club: 1 to 2 minutes, 30s grace',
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

  /** How long the orange "wrap up" stretch lasts: the final 15 seconds, or a third of a short answer. */
  const warnWindow = (total) => Math.max(1, Math.min(15, Math.round(total / 3)));
  /**
   * The timeline colour while speaking: green, then orange for the final 15 s (a third of short answers),
   * then red once time is up. ('amber' is the orange signal's internal name.)
   */
  function colourAt(elapsed, total) {
    const left = total - elapsed, w = warnWindow(total);
    if (elapsed > total) return { colour: 'red', label: `Red · over time (+${mmss(elapsed - total)}) · finish now` };
    if (left <= 0) return { colour: 'red', label: 'Red · time is up' };
    if (left <= w) return { colour: 'amber', label: `Orange · ${Math.ceil(left)}s left · start concluding` };
    return { colour: 'green', label: `Green · ${mmss(left)} left · orange for the last ${w}s` };
  }

  /** Signal colour, label and bar percentage for a given phase and elapsed seconds. */
  function signal(phase, elapsed, t, prepTotal) {
    if (phase === 'idle') return { colour: 'neutral', percent: 0, label: `Ready · ${mmss(t.red)} to speak · green, then orange for the last ${warnWindow(t.red)}s, red at time` };
    if (phase === 'prep') {
      const pct = Math.min(100, Math.round((elapsed / Math.max(1, prepTotal)) * 100));
      return { colour: 'prep', percent: pct, label: 'Preparing · ' + mmss(prepTotal - elapsed) + ' remaining' };
    }
    const percent = Math.min(100, Math.round((elapsed / Math.max(1, t.red)) * 100));
    let { colour, label } = colourAt(elapsed, t.red);
    if (phase === 'done') label = elapsed >= t.red ? 'Finished at ' + mmss(elapsed) : 'Stopped at ' + mmss(elapsed);
    return { colour, percent, label };
  }

  /** Where the speaker finished relative to the signals. */
  function finishVerdict(elapsed, t) {
    if (elapsed < t.green) return { code: 'short', text: `Finished early (aim for at least ${mmss(t.green)})` };
    if (elapsed <= t.red) return { code: 'ok', text: 'Finished within your speaking time' };
    if (elapsed <= t.stop) return { code: 'grace', text: 'Ran into the grace period after red' };
    return { code: 'over', text: 'Ran over time' };
  }

  App.timing = { presets, thresholds, mmss, clockText, signal, finishVerdict, colourAt, warnWindow };
  if (typeof module !== 'undefined') module.exports = App.timing;
})(typeof window !== 'undefined' ? window : globalThis);
