/* ============================================================
   Audio — fully synthesised engine, wind, bells, splash and
   thunder. No samples: everything is oscillators + noise.
   ============================================================ */
export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.paused = false;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // ---- engine: two detuned oscillators through a lowpass ----
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineFilter.Q.value = 3.2;
    this.engineGain.connect(this.engineFilter);
    this.engineFilter.connect(this.master);

    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 64;
    this.osc1.connect(this.engineGain);
    this.osc1.start();

    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    this.osc2.frequency.value = 32.5;
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    this.osc2.connect(g2);
    g2.connect(this.engineGain);
    this.osc2.start();

    // ---- wind: looping filtered noise ----
    const len = 3;
    const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.92 + w * 0.08;
      d[i] = last * 3.2;
    }
    this.noiseBuffer = buf;
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    wind.start();

    this.ready = true;
  }

  resumeCtx() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  startEngine() {
    this.init();
    this.resumeCtx();
    this.setPaused(false);
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.cancelScheduledValues(t);
    this.engineGain.gain.setTargetAtTime(0.10, t, 0.4);
  }

  updatePlane(f, storm) {
    if (!this.ready || this.paused) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + f.throttle * 76 + f.speed * 0.34;
    this.osc1.frequency.setTargetAtTime(rpm, t, 0.08);
    this.osc2.frequency.setTargetAtTime(rpm * 0.502, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.055 + f.throttle * 0.09, t, 0.15);
    this.engineFilter.frequency.setTargetAtTime(320 + f.throttle * 780 + f.speed * 3.0, t, 0.15);
    const w = Math.min(1, f.speed / 150);
    this.windGain.gain.setTargetAtTime(w * w * 0.22 + storm * 0.10, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(380 + w * 1500 + storm * 300, t, 0.3);
  }

  bell(freq, dur, gain, when = 0, type = 'sine') {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  chime(index, total) {
    if (!this.ready) return;
    const scale = [0, 3, 5, 7, 10, 12, 15, 17];
    const base = 523.25 * Math.pow(2, (scale[index % scale.length]) / 12);
    this.bell(base, 0.9, 0.16);
    this.bell(base * 2.01, 0.55, 0.07, 0.02);
    this.bell(base * 1.5, 0.7, 0.05, 0.06);
    if (index === total - 1) {
      [1, 1.26, 1.5, 2].forEach((m, i) => this.bell(base * m, 2.2, 0.10, 0.1 + i * 0.16));
    }
  }

  splash(water = true) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(water ? 900 : 500, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 2, 1.25);
    this.bell(60, 0.8, 0.25, 0, 'sine');
  }

  thunder() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.5;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(60, t + 3.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3.4);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 3.6);
  }

  finish() {
    if (!this.ready) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, 2.4, 0.10, i * 0.14));
  }

  setPaused(p) {
    this.paused = p;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(p || this.muted ? 0 : 0.55, t, 0.2);
    if (p) {
      this.engineGain.gain.setTargetAtTime(0.0, t, 0.2);
      this.windGain.gain.setTargetAtTime(0.0, t, 0.2);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ready) this.master.gain.value = (this.muted || this.paused) ? 0 : 0.55;
    return this.muted;
  }
}
