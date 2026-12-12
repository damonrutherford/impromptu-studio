/* Pure audio-level analysis. Input: microphone RMS levels sampled every frameMs. No DOM access.
   These are estimates from loudness only: they detect sound vs silence, not words. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});

  function percentile(values, p) {
    if (!values.length) return 0;
    const s = [...values].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
  }

  /**
   * Analyse a speaking phase.
   * @param {number[]} levels RMS values (0..1) for consecutive frames, starting when speaking time began.
   * @param {object} opts frameMs, pauseMs (min pause to count), minRms, minSpeechMs, bridgeGapMs
   */
  function analyseLevels(levels, opts = {}) {
    const frameMs = opts.frameMs || 50;
    const pauseMs = opts.pauseMs || 2000;
    const minRms = opts.minRms ?? 0.008;
    const minSpeechFrames = Math.max(1, Math.round((opts.minSpeechMs || 200) / frameMs));
    const bridgeFrames = Math.round((opts.bridgeGapMs || 300) / frameMs);
    const floor = percentile(levels, 0.1);
    const threshold = Math.max(minRms, floor * 2.5);
    const voiced = levels.map((l) => l > threshold);

    // Bridge tiny gaps between words so they are not counted as silence.
    for (let i = 0; i < voiced.length; i++) {
      if (voiced[i]) continue;
      let j = i;
      while (j < voiced.length && !voiced[j]) j++;
      if (i > 0 && j < voiced.length && j - i <= bridgeFrames) for (let k = i; k < j; k++) voiced[k] = true;
      i = j - 1;
    }

    // Speech onset: first run of voiced frames that lasts long enough.
    let first = -1;
    for (let i = 0, run = 0; i < voiced.length; i++) {
      run = voiced[i] ? run + 1 : 0;
      if (run >= minSpeechFrames) { first = i - run + 1; break; }
    }
    const result = {
      frames: levels.length,
      durationMs: levels.length * frameMs,
      threshold: Number(threshold.toFixed(4)),
      firstSpeechMs: null,
      lastSpeechMs: null,
      speechSpanMs: 0,
      voicedMs: 0,
      pauses: [],
      pauseCount: 0,
      longestPauseMs: 0
    };
    if (first < 0) return result;

    let last = voiced.length - 1;
    while (last > first && !voiced[last]) last--;
    result.firstSpeechMs = first * frameMs;
    result.lastSpeechMs = (last + 1) * frameMs;
    result.speechSpanMs = result.lastSpeechMs - result.firstSpeechMs;

    for (let i = first; i <= last; i++) {
      if (voiced[i]) { result.voicedMs += frameMs; continue; }
      let j = i;
      while (j <= last && !voiced[j]) j++;
      const ms = (j - i) * frameMs;
      result.longestPauseMs = Math.max(result.longestPauseMs, ms);
      if (ms >= pauseMs) result.pauses.push({ startMs: i * frameMs, durationMs: ms });
      i = j - 1;
    }
    result.pauseCount = result.pauses.length;
    return result;
  }

  /**
   * Live tracker for reactions during speaking. Feed one level per frame.
   * Emits: {type:'speech-start', atMs} once, {type:'pause', atMs, ms} once per long pause,
   * {type:'resume', atMs, pauseMs} when speech resumes after a reported pause, {type:'flow', atMs} after sustained speech.
   */
  class LiveTracker {
    constructor(opts = {}) {
      this.frameMs = opts.frameMs || 50;
      this.pauseMs = opts.pauseMs || 2000;
      this.flowMs = opts.flowMs || 20000;
      this.minRms = opts.minRms ?? 0.008;
      this.floor = opts.initialFloor ?? 0.004;
      this.reset();
    }
    reset() {
      this.t = 0; this.started = false; this.silentMs = 0; this.voicedRun = 0;
      this.pauseReported = false; this.flowMs_ = 0;
    }
    get threshold() { return Math.max(this.minRms, this.floor * 3); }
    /** Update the noise-floor estimate without producing events (e.g. during preparation). */
    calibrate(level) {
      if (level < this.floor) this.floor = this.floor * 0.7 + level * 0.3;
      else if (level < this.threshold) this.floor += (level - this.floor) * 0.02;
    }
    feed(level) {
      const events = [];
      this.t += this.frameMs;
      const voiced = level > this.threshold;
      if (!voiced) this.calibrate(level);
      if (voiced) {
        this.voicedRun += this.frameMs;
        if (!this.started && this.voicedRun >= 200) {
          this.started = true;
          events.push({ type: 'speech-start', atMs: this.t - this.voicedRun });
        }
        if (this.pauseReported && this.voicedRun >= 150) {
          events.push({ type: 'resume', atMs: this.t, pauseMs: this.silentMs });
          this.pauseReported = false;
        }
        if (this.voicedRun >= 150) this.silentMs = 0;
        this.flowMs_ += this.frameMs;
        if (this.flowMs_ >= this.flowMs) { events.push({ type: 'flow', atMs: this.t }); this.flowMs_ = 0; }
      } else {
        this.voicedRun = 0;
        this.silentMs += this.frameMs;
        if (this.started && !this.pauseReported && this.silentMs >= this.pauseMs) {
          this.pauseReported = true;
          this.flowMs_ = 0;
          events.push({ type: 'pause', atMs: this.t, ms: this.silentMs });
        }
      }
      return events;
    }
  }

  App.analysis = { analyseLevels, LiveTracker, percentile };
  if (typeof module !== 'undefined') module.exports = App.analysis;
})(typeof window !== 'undefined' ? window : globalThis);
