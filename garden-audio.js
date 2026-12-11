/* garden-audio.js — "Peaceful Garden"
   An original, procedurally generated soundscape built with the Web Audio API:
   distant birds, a gentle breeze, rustling leaves, soft flowing water and a quiet, dreamy piano.
   Nothing is downloaded: no audio files, no samples, no licensing — it works on GitHub Pages as-is.
   The ambience is generated endlessly, so there is no loop point to hear. */

// ---- tune the mix here (all values 0..1, kept deliberately gentle) ----
const LEVEL = { master: .7, wind: .55, rustle: .22, water: .45, birds: .05, piano: .11 };

const R = (a, b) => a + Math.random() * (b - a);
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
// Cmaj9 · Am9 · Fmaj7 · G6/9 (MIDI notes) — a warm, unresolved, dreamy progression
const CHORDS = [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 48, 52, 55, 57], [43, 50, 52, 57, 59]];

export class GardenAudio {
  constructor() { this.ctx = null; this.muted = false; this.running = false; this.timer = 0; this.susp = 0; this.pi = { bar: 0, step: 0 }; }

  /** Call inside a user gesture (the YES click): creates and unlocks the AudioContext (autoplay policy). */
  prepare() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC(); this._build();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  /** Begin the soundscape with a slow, smooth fade-in (silent if the visitor had muted it). */
  start() {
    if (!this.ctx || this.running) return;
    const t = this.ctx.currentTime; this.running = true;
    this._next = { rustle: t + 1, drop: t + .5, bird: t + 4, piano: t + 3 };
    this.timer = setInterval(() => this._tick(), 250); this._tick();
    if (this.muted) this.ctx.suspend(); else this._ramp(0, LEVEL.master, 6);
  }

  setMuted(m) {
    if (!this.ctx) { this.muted = m; return; }
    this.muted = m; clearTimeout(this.susp);
    if (m) { this._ramp(this.master.gain.value, 0, .5); this.susp = setTimeout(() => { if (this.muted && this.ctx) this.ctx.suspend(); }, 600); }
    else if (this.running) { this.ctx.resume(); this._ramp(this.master.gain.value, LEVEL.master, 2.5); }
  }
  toggle() { this.setMuted(!this.muted); return this.muted; }

  /** Pause quietly when the tab is hidden, resume when it comes back. */
  onVisibility(hidden) {
    if (!this.ctx || !this.running) return; clearTimeout(this.susp);
    if (hidden) { this._ramp(this.master.gain.value, 0, .3); this.susp = setTimeout(() => this.ctx && this.ctx.suspend(), 350); }
    else if (!this.muted) { this.ctx.resume(); this._ramp(this.master.gain.value, LEVEL.master, 2); }
  }

  /** Fade out and release everything (leaving the bouquet presentation / closing the page). */
  stop() {
    if (!this.ctx) return; const c = this.ctx;
    clearInterval(this.timer); clearTimeout(this.susp); this.running = false;
    try { this._ramp(this.master.gain.value, 0, .4); } catch (e) {}
    this.ctx = null; setTimeout(() => c.close().catch(() => {}), 500);
  }

  /* ---------------- internals ---------------- */
  _ramp(from, to, sec) {                                   // smooth (ease in/out) master volume change
    const p = this.master.gain, t = this.ctx.currentTime, n = 64, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const k = i / (n - 1); curve[i] = from + (to - from) * k * k * (3 - 2 * k); }
    p.cancelScheduledValues(t); p.setValueAtTime(from, t); p.setValueCurveAtTime(curve, t, sec);
  }
  _gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _filt(type, f, q = .7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  _lfo(rate, depth, param) { const o = this.ctx.createOscillator(), g = this._gain(depth); o.frequency.value = rate; o.connect(g); g.connect(param); o.start(); }
  _noise(offset) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopEnd = this.loopEnd; s.start(0, offset); return s; }
  _out(node, pan, wet) {                                   // dry bus + reverb send, with stereo placement
    const c = this.ctx, p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (p.pan) p.pan.value = pan; node.connect(p); p.connect(this.bus); p.connect(this._send(wet));
  }
  _send(wet) { const g = this._gain(wet); g.connect(this.rev); return g; }

  _pink(sec) {                                             // pink noise, normalised, with a cross-faded loop point
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * sec), fade = 4096, buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, pk = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852;
        b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898;
        d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362; b6 = w * .115926; pk = Math.max(pk, Math.abs(d[i]));
      }
      const s = .5 / (pk || 1); for (let i = 0; i < len; i++) d[i] *= s;
      for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
    }
    this.loopEnd = (len - fade) / sr; return buf;
  }

  _build() {
    const c = this.ctx, sr = c.sampleRate;
    this.master = this._gain(0);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 3;
    this.bus = this._gain(1); this.bus.connect(this.master); this.master.connect(comp); comp.connect(c.destination);

    const len = Math.floor(sr * 3.2), ir = c.createBuffer(2, len, sr);            // soft hall reverb (generated)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = this._gain(.55); this.rev.connect(rg); rg.connect(this.bus);

    this.noise = this._pink(10);
    // breeze: low rolling wind + a faint airy gust band, both swelling slowly
    let s = this._noise(0), f = this._filt('lowpass', 420, .4), g = this._gain(LEVEL.wind * .6);
    s.connect(f); f.connect(g); g.connect(this.bus); this._lfo(.07, LEVEL.wind * .35, g.gain); this._lfo(.05, 140, f.frequency);
    s = this._noise(3.1); f = this._filt('bandpass', 1100, .5); g = this._gain(LEVEL.wind * .12);
    s.connect(f); f.connect(g); g.connect(this.bus); this._lfo(.09, LEVEL.wind * .08, g.gain);
    // flowing water: two drifting bands of noise + tiny droplets (scheduled)
    s = this._noise(5.3); f = this._filt('bandpass', 1100, .8); g = this._gain(LEVEL.water);
    s.connect(f); f.connect(g); g.connect(this.bus); this._lfo(.4, 250, f.frequency); this._lfo(.5, LEVEL.water * .15, g.gain);
    s = this._noise(7.7); f = this._filt('bandpass', 2600, 1.2); g = this._gain(LEVEL.water * .35);
    s.connect(f); f.connect(g); g.connect(this.bus); this._lfo(.27, 500, f.frequency);
    // rustling leaves: bright noise opened in short random bursts
    s = this._noise(1.9); f = this._filt('highpass', 2500, .5); const f2 = this._filt('bandpass', 5000, .6);
    this.rustleG = this._gain(LEVEL.rustle * .05); s.connect(f); f.connect(f2); f2.connect(this.rustleG); this.rustleG.connect(this.bus);
  }

  _tick() {
    const c = this.ctx; if (!c) return; const hz = c.currentTime + 1.5, n = this._next;
    while (n.rustle < hz) { this._rustle(n.rustle); n.rustle += R(.1, .8); }
    while (n.drop < hz) { this._drop(n.drop); n.drop += R(.18, .8); }
    while (n.bird < hz) { this._bird(n.bird); n.bird += R(2.5, 7); }
    while (n.piano < hz) n.piano = this._piano(n.piano);
  }
  _rustle(t) { const g = this.rustleG.gain; g.setTargetAtTime(LEVEL.rustle * R(.15, 1), t, .015); g.setTargetAtTime(LEVEL.rustle * .02, t + .04, .1); }
  _drop(t) {                                                // a soft "bloop" of water
    const c = this.ctx, o = c.createOscillator(), g = this._gain(0), f0 = R(500, 1100), d = R(.06, .11);
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * R(1.6, 2.4), t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(LEVEL.water * .05, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d + .05);
    o.connect(g); this._out(g, R(-.8, .8), .5); o.start(t); o.stop(t + d + .1);
  }
  _chirp(t, f0, f1, d, vol, pan) {                          // one distant bird note (gliding sine + vibrato)
    const c = this.ctx, o = c.createOscillator(), g = this._gain(0), lp = this._filt('lowpass', 6000, .5);
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
    const v = c.createOscillator(), vg = this._gain(28); v.frequency.value = R(40, 70); v.connect(vg); vg.connect(o.frequency); v.start(t); v.stop(t + d + .05);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(lp); lp.connect(g); this._out(g, pan, .7); o.start(t); o.stop(t + d + .05);
  }
  _bird(t) {
    const pan = R(-.9, .9), vol = LEVEL.birds * R(.6, 1), type = Math.floor(R(0, 4)), base = R(2400, 3600);
    if (type === 0) for (let i = 0; i < 3; i++) this._chirp(t + i * .14, base, base * 1.35, .09, vol, pan);                // tweet-tweet-tweet
    else if (type === 1) { this._chirp(t, base * 1.3, base * .75, .2, vol, pan); this._chirp(t + .26, base * 1.2, base * .8, .16, vol * .8, pan); }   // falling whistle
    else if (type === 2) for (let i = 0; i < 7; i++) this._chirp(t + i * .06, i % 2 ? base : base * 1.12, i % 2 ? base * 1.12 : base, .045, vol * .8, pan);   // trill
    else for (let i = 0; i < 4; i++) { const f = R(2400, 4200); this._chirp(t + i * .12, f, f * R(.8, 1.3), .08, vol, pan); }                     // cheerful phrase
    if (Math.random() < .4) this._bird(t + R(.9, 1.6));                                                          // a second bird answers
  }
  _pnote(t, m, vel, dur) {                                  // soft felt-piano note: a few sine partials, fast attack, long decay
    const c = this.ctx, f = mtof(m), g = this._gain(0), lp = this._filt('lowpass', Math.min(4200, f * 5), .4);
    [[1, 1], [2, .32], [3, .1], [4, .04]].forEach(([k, a], i) => {
      const o = c.createOscillator(), og = this._gain(a); o.frequency.value = f * k * (1 + i * .0006); o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + .1);
    });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * LEVEL.piano, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    g.connect(lp); this._out(lp, R(-.15, .15), .65);
  }
  _piano(t) {                                               // returns the time of the next note
    const s = this.pi, ch = CHORDS[s.bar % CHORDS.length];
    if (s.step === 0) { this._pnote(t, ch[0], .8, 6); this._pnote(t + .03, ch[2] + 12, .55, 5); }
    else if (Math.random() < .72) this._pnote(t, ch[1 + Math.floor(R(0, 4))] + 12 * (Math.random() < .35 ? 2 : 1), R(.4, .75), 4);
    if (++s.step >= 4) { s.step = 0; s.bar++; return t + R(2.6, 3.6); }
    return t + R(1.7, 2.9);
  }
}
