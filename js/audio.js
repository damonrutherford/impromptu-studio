/* Browser audio: microphone, level meter, recorder, live captions and a simple buzzer. */
'use strict';
(function () {
  const App = window.App;
  const AC = window.AudioContext || window.webkitAudioContext;

  class Mic {
    static supported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && AC); }
    static canRecord() { return typeof MediaRecorder !== 'undefined'; }
    async open() {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.ctx = new AC();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      src.connect(this.analyser);
      this.buf = new Float32Array(this.analyser.fftSize);
      return this;
    }
    level() {
      if (!this.analyser) return 0;
      this.analyser.getFloatTimeDomainData(this.buf);
      let s = 0; for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
      return Math.sqrt(s / this.buf.length);
    }
    startRecording() {
      if (!Mic.canRecord() || !this.stream) return false;
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m));
      const chunks = (this.chunks = []);
      this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
      this.recorder.chunks = chunks; // each recording keeps its own pieces, even if the next one starts straight away
      this.recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      this.recorder.start(500);
      return true;
    }
    stopRecording() {
      return new Promise((resolve) => {
        const r = this.recorder;
        if (!r || r.state === 'inactive') return resolve(null);
        r.onstop = () => resolve(new Blob(r.chunks, { type: r.mimeType || 'audio/webm' }));
        r.stop();
      });
    }
    close() {
      try { this.stream?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      try { this.ctx?.close(); } catch { /* ignore */ }
      this.analyser = null;
    }
  }

  /** Samples the mic every frameMs. If the tab is throttled, repeats the reading so the timeline stays in step with real time. */
  class Meter {
    constructor(mic, frameMs, onFrame) { this.mic = mic; this.frameMs = frameMs; this.onFrame = onFrame; }
    start() {
      this.last = performance.now();
      this.id = setInterval(() => {
        const now = performance.now();
        const n = Math.min(40, Math.max(1, Math.round((now - this.last) / this.frameMs)));
        this.last += n * this.frameMs;
        const lvl = this.mic.level();
        for (let i = 0; i < n; i++) this.onFrame(lvl);
      }, this.frameMs);
    }
    stop() { clearInterval(this.id); }
  }

  /** Browser speech recognition with automatic restart (Chrome ends sessions after silence). */
  class Captions {
    static supported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
    constructor(onUpdate) { this.onUpdate = onUpdate; this.finalText = ''; this.active = false; }
    start(initial = '') {
      if (!Captions.supported()) return false;
      this.finalText = initial; this.active = true; this.used = true;
      this._spawn();
      return true;
    }
    _spawn() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new SR();
      rec.lang = navigator.language || 'en-GB';
      rec.continuous = true; rec.interimResults = true;
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) this.finalText = (this.finalText + ' ' + t).trim(); else interim += t;
        }
        this.onUpdate(this.finalText, interim);
      };
      rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.active = false; };
      rec.onend = () => { if (this.active) setTimeout(() => this.active && this._spawn(), 150); };
      try { rec.start(); this.rec = rec; } catch { this.active = false; }
    }
    stop() { this.active = false; try { this.rec?.stop(); } catch { /* ignore */ } return this.finalText; }
  }

  let beepCtx;
  function beep(kind = 'buzz') {
    if (!App.ui.prefs.get('sound') || !AC) return;
    try {
      beepCtx = beepCtx || new AC();
      const o = beepCtx.createOscillator(), g = beepCtx.createGain();
      o.type = kind === 'buzz' ? 'square' : 'sine';
      o.frequency.value = kind === 'buzz' ? 140 : 660;
      g.gain.setValueAtTime(0.12, beepCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, beepCtx.currentTime + (kind === 'buzz' ? 0.35 : 0.15));
      o.connect(g).connect(beepCtx.destination);
      o.start(); o.stop(beepCtx.currentTime + 0.4);
    } catch { /* ignore */ }
  }

  App.audio = { Mic, Meter, Captions, beep };
})();
