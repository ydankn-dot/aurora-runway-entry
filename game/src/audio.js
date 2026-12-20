// Sound from oscillators and filtered noise only: engine thrum that follows
// the throttle, wind that follows the airspeed, gate chimes, warnings and
// the thump of arrival. Nothing is loaded; the context starts on the first
// user gesture, as browsers require.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch set per frame.
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 62;
    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    oscB.frequency.value = 31;
    oscA.connect(engineFilter);
    oscB.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(this.master);
    oscA.start();
    oscB.start();
    this.engine = { oscA, oscB, gain: engineGain, filter: engineFilter };

    // Wind: looping noise buffer through a bandpass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.55;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.master);
    noise.start();
    this.wind = { gain: windGain, filter: windFilter };
    this.noiseBuffer = buffer;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  update(plane, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + plane.throttle * 0.75 + (plane.boosting ? 0.22 : 0) : 0;
    this.engine.oscA.frequency.setTargetAtTime(48 + rpm * 96, t, 0.09);
    this.engine.oscB.frequency.setTargetAtTime(24 + rpm * 48, t, 0.09);
    this.engine.filter.frequency.setTargetAtTime(300 + rpm * 720, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.028 + rpm * 0.05 : 0, t, 0.12);
    const windLevel = flying ? Math.min(0.16, Math.pow(plane.speed / 95, 2) * 0.17) : 0;
    this.wind.gain.gain.setTargetAtTime(windLevel, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(420 + plane.speed * 11, t, 0.15);
  }

  tone(freq, when, dur, type = 'sine', gain = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  gateChime(count) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 660 * Math.pow(1.059, Math.min(count, 8));
    this.tone(base, t, 0.34, 'sine', 0.18);
    this.tone(base * 1.5, t + 0.07, 0.4, 'sine', 0.15);
    this.tone(base * 2, t + 0.14, 0.5, 'triangle', 0.1);
  }

  warning() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(880, t, 0.16, 'square', 0.05);
    this.tone(880, t + 0.2, 0.16, 'square', 0.05);
  }

  touchdown(hard) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = hard ? 320 : 190;
    const g = ctx.createGain();
    g.gain.setValueAtTime(hard ? 0.5 : 0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (hard ? 0.7 : 0.4));
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.8);
    if (!hard) {
      this.tone(523, t + 0.18, 0.5, 'triangle', 0.12);
      this.tone(784, t + 0.34, 0.7, 'triangle', 0.12);
    }
  }

  crash() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 1.3);
    this.tone(58, t, 1.1, 'sine', 0.4);
  }
}
