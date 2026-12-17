import { SoundBank, type Track } from './soundbank';

/** Recorded sounds when they have loaded; otherwise Web Audio synthesis: filtered noise for air, steel and earth, oscillators for tone. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private fx!: GainNode; private room!: ConvolverNode;
  private noiseBuf!: AudioBuffer;
  private musicTimer = 0; private nextBar = 0; private bar = 0; private nextBeat = 0; private beat = 0;
  private wind: GainNode | null = null;
  private bank: SoundBank | null = null; private calmAt = 0;
  constructor(private recorded = false) {}
  /** Picks the score and ambience for what is happening; call once a frame. `mood` null is silence. */
  scene(mood: 'title' | 'play' | null, boss = false, alert = false) {
    const b = this.bank; if (!b) return;
    const t = performance.now();
    if (alert) this.calmAt = t + 4500; // the drums linger a moment after the last foe falls
    const track: Track | null = mood !== 'play' ? mood : boss ? 'boss' : t < this.calmAt ? 'battle' : 'explore';
    b.track(track); b.ambience(mood === 'play' ? this.dreadK : mood === 'title' ? 0 : -1);
    if (b.ready && this.musicTimer) this.stopMusic(); // recorded score is in: retire the synthesized one
  }
  wave() { this.bank?.play('wave') || this.dash(); }
  private vol = { master: 0.8, music: 0.6, effects: 0.9 };
  muted = false;
  tempo = 0.25; // kept for the older arena mode
  /** 0..1: how hard the fight is; brings in the drums. */
  tension = 0;

  /** 0..1: how close the Blight is. Brings up a sour drone, breath in the trees and a slow heart; thins the tune. */
  set dread(k: number) {
    this.dreadK = k;
    const c = this.ctx; if (!c) return;
    if (!this.gloom) {
      const g = (this.gloom = c.createGain()), lp = c.createBiquadFilter(), bp = c.createBiquadFilter(), bg = c.createGain(), n = c.createBufferSource();
      g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 170; lp.Q.value = 2;
      for (const f of [41.2, 43.9, 61.9]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); } // a semitone apart, so they beat
      lp.connect(g);
      n.buffer = this.noiseBuf; n.loop = true; bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 5; bg.gain.value = 0.16; // breath that comes and goes
      for (const [rate, to, depth] of [[0.13, bp.frequency, 420], [0.21, bg.gain, 0.14]] as [number, AudioParam, number][]) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = rate; d.gain.value = depth; l.connect(d).connect(to); l.start(); }
      n.connect(bp).connect(bg).connect(g); n.start(); g.connect(this.music); g.connect(this.room);
    }
    this.gloom.gain.setTargetAtTime(k < 0.15 ? 0 : k * 0.16, c.currentTime, 0.8);
    if (k > 0.45 && performance.now() > this.eerieAt) { this.eerieAt = performance.now() + 5000 + Math.random() * 9000; this.eerie(k); }
  }
  private dreadK = 0; private gloom: GainNode | null = null; private eerieAt = 0;
  /** Something out among the trees: a moan, a whisper, a snapped branch, or two heavy heartbeats. */
  private eerie(k: number) {
    const i = Math.floor(Math.random() * 4), n = this.ctx!.currentTime;
    if (i === 0) { const f = 130 + Math.random() * 60; this.tone(f, 2.8, 'sine', 0.07 * k, f * 0.62, 0, this.room, 0.9); this.tone(f * 1.06, 2.6, 'triangle', 0.04 * k, f * 0.65, n + 0.12, this.room, 0.9); }
    else if (i === 1) for (let q = 0; q < 5; q++) this.hiss(0.16 + Math.random() * 0.16, 'bandpass', 2200 + Math.random() * 1800, 1500 + Math.random() * 1500, 4, 0.07 * k, q * 0.2 + Math.random() * 0.07, 0.07, this.room);
    else if (i === 2) { this.hiss(0.05, 'bandpass', 1900, 700, 1.4, 0.3 * k, 0, 0.003, this.room); this.hiss(0.07, 'bandpass', 1300, 500, 1.6, 0.2 * k, 0.09, 0.003, this.room); }
    else for (let q = 0; q < 3; q++) { this.tone(52, 0.26, 'sine', 0.34 * k, 34, n + q * 1.05); this.tone(48, 0.24, 'sine', 0.22 * k, 32, n + q * 1.05 + 0.24); }
  }
  /** Thunder a long way off. */
  thunder(k: number) { this.hiss(3.2, 'lowpass', 240, 48, 0.8, 0.34 * k, 0.9, 0.5); this.hiss(2.4, 'lowpass', 420, 70, 0.8, 0.12 * k, 1.1, 0.3, this.room); }

  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.master.connect(comp).connect(c.destination);
    this.fx = c.createGain(); this.fx.connect(this.master);
    this.music = c.createGain(); this.music.connect(this.master);
    const n = c.sampleRate * 2; this.noiseBuf = c.createBuffer(1, n, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // A large stone room for music and the bigger blows.
    const len = c.sampleRate * 3, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const a = ir.getChannelData(ch); for (let i = 0; i < len; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    this.room = c.createConvolver(); this.room.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.5; this.room.connect(wet).connect(this.master);
    this.setVolumes(this.vol.master, this.vol.music, this.vol.effects);
    if (this.recorded) this.bank = new SoundBank(c, this.fx, this.music);
  }

  setVolumes(master: number, music: number, effects: number) {
    this.vol = { master, music, effects };
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : master * 0.75; this.music.gain.value = music * 0.55; this.fx.gain.value = effects;
  }
  toggleMute() { this.muted = !this.muted; this.setVolumes(this.vol.master, this.vol.music, this.vol.effects); }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, slide?: number, when = 0, dest?: AudioNode, attack = 0.008) {
    const c = this.ctx; if (!c) return;
    const t = Math.max(c.currentTime, when || c.currentTime), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest ?? this.fx); o.start(t); o.stop(t + dur + 0.05);
  }
  /** Filtered noise: f0 -> f1 sweep. Air, steel, gravel and thuds are all this with different filters. */
  private hiss(dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, vol: number, delay = 0, attack = 0.006, dest?: AudioNode) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest ?? this.fx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  private bellTone(f: number, vol: number, dur = 2.4, when = 0, dest?: AudioNode) { for (const [k, v, d] of [[1, 1, 1], [2.01, 0.5, 0.7], [2.98, 0.28, 0.45], [4.2, 0.14, 0.25]]) this.tone(f * k, dur * d, 'sine', vol * v, undefined, when, dest ?? this.room); }

  // movement
  step(run: boolean) { this.hiss(0.09, 'lowpass', run ? 620 : 420, 160, 0.6, run ? 0.16 : 0.09); this.hiss(0.05, 'bandpass', 2600, 1500, 0.8, 0.018); }
  jump() { this.hiss(0.2, 'bandpass', 500, 1400, 0.9, 0.1, 0, 0.04); }
  dash() { this.hiss(0.34, 'bandpass', 380, 1500, 1, 0.22, 0, 0.08); this.hiss(0.2, 'lowpass', 500, 120, 0.7, 0.14, 0.18); }
  // steel
  slash() { if (this.bank?.any(['slash1', 'slash2'], 0.6)) return; this.hiss(0.2, 'bandpass', 900, 4200, 1.4, 0.34, 0, 0.07); this.hiss(0.16, 'highpass', 5200, 7800, 0.7, 0.05, 0.04, 0.05); }
  heavy() { if (this.bank?.play('heavy', 0.85)) return; this.hiss(0.3, 'bandpass', 420, 1900, 1.1, 0.42, 0, 0.1); this.tone(92, 0.34, 'sine', 0.36, 38); }
  hit() { if (this.bank?.any(['hit1', 'hit2'], 0.8)) return; this.hiss(0.11, 'lowpass', 2400, 240, 1, 0.6); this.tone(150, 0.13, 'triangle', 0.3, 58); this.hiss(0.05, 'highpass', 4200, 3000, 0.8, 0.14); }
  kill() { if (this.bank?.play('kill', 0.7)) return; this.hiss(0.42, 'lowpass', 1500, 110, 1.2, 0.5); this.hiss(0.5, 'bandpass', 700, 220, 2.5, 0.2, 0.06); this.tone(96, 0.4, 'sine', 0.3, 36); }
  block() { if (this.bank?.play('block', 0.85)) return; this.hiss(0.09, 'bandpass', 1700, 900, 2, 0.5); this.tone(210, 0.16, 'triangle', 0.28, 120); this.tone(78, 0.2, 'sine', 0.35, 46); }
  parry() { if (this.bank?.play('parry', 0.8)) return; for (const [f, v] of [[1870, 0.13], [2790, 0.1], [4130, 0.06], [5320, 0.035]]) this.tone(f, 0.7, 'sine', v, f * 0.995, 0, this.room, 0.002); this.hiss(0.06, 'highpass', 5000, 3000, 1, 0.4); this.tone(110, 0.22, 'sine', 0.4, 44); }
  hurt() { if (this.bank?.play('hurt', 0.9)) return; this.hiss(0.16, 'lowpass', 1100, 180, 1, 0.55); this.tone(84, 0.3, 'sine', 0.45, 40); }
  warn() { const t = performance.now(); if (t - this.warnAt < 160) return; this.warnAt = t; this.hiss(0.3, 'bandpass', 240, 620, 5, 0.26, 0, 0.16); this.tone(70, 0.3, 'sawtooth', 0.05, 96, 0, undefined, 0.15); }
  private warnAt = 0;
  // earth and beasts
  rumble() { if (this.bank?.play('rumble', 0.9)) return; this.hiss(1.3, 'lowpass', 190, 50, 1, 0.85, 0, 0.03); this.tone(44, 1.1, 'sine', 0.5, 26); this.hiss(0.5, 'lowpass', 900, 200, 0.8, 0.3); }
  roar() {
    if (this.bank?.play('roar', 0.85)) return;
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter(), sh = c.createWaveShaper(), k = new Float32Array(257);
    for (let i = 0; i < 257; i++) k[i] = Math.tanh(((i - 128) / 128) * 5); sh.curve = k; f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(1150, t + 0.35); f.frequency.exponentialRampToValueAtTime(180, t + 1.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    for (const [a, b] of [[62, 41], [66, 45], [93, 57]]) { const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + 1.8); l.frequency.value = 23 + Math.random() * 9; lg.gain.value = 14; l.connect(lg).connect(o.frequency); o.connect(sh); o.start(t); l.start(t); o.stop(t + 2); l.stop(t + 2); }
    sh.connect(f).connect(g); g.connect(this.fx); g.connect(this.room);
    this.hiss(1.7, 'bandpass', 900, 320, 1.2, 0.3, 0, 0.2, this.room);
  }
  boss() { this.roar(); }
  thump() { const n = this.ctx?.currentTime ?? 0; this.tone(58, 0.3, 'sine', 0.6, 34); this.tone(54, 0.28, 'sine', 0.42, 32, n + 0.22); }
  // light
  orb() { this.hiss(0.6, 'bandpass', 700, 2400, 4, 0.08, 0, 0.35); this.tone(220, 0.6, 'sine', 0.05, 330, 0, undefined, 0.3); }
  heart() { if (this.bank?.play('heal', 0.55)) return; const n = this.ctx?.currentTime ?? 0; this.bellTone(659, 0.06, 1.2, n); this.bellTone(988, 0.05, 1.4, n + 0.09); }
  chain(n: number) { const t = this.ctx?.currentTime ?? 0; [392, 587, 784].forEach((f, i) => this.bellTone(f * (1 + n * 0.02), 0.07, 2, t + i * 0.11)); this.tone(98, 1.4, 'sine', 0.16, 97, 0, this.room, 0.1); }
  beacon() { if (this.bank?.play('beacon', 0.5, 0.02)) return; const t = this.ctx?.currentTime ?? 0; [196, 294, 392, 587, 784].forEach((f, i) => this.bellTone(f, 0.1, 3.4, t + i * 0.16)); this.hiss(2.2, 'bandpass', 300, 2600, 0.8, 0.16, 0, 0.9, this.room); this.tone(49, 2.6, 'sine', 0.4, 48, 0, undefined, 0.3); }
  bell(n: number) { const f = 196 * [1, 1, 1.189, 1.498][n]; for (const [k, v, d] of [[0.5, 0.22, 5], [1, 0.3, 4.2], [1.19, 0.12, 3], [2, 0.16, 2.8], [2.51, 0.1, 2], [4.1, 0.05, 1]]) this.tone(f * k, d, 'sine', v, undefined, 0, this.room, 0.004); this.hiss(0.05, 'bandpass', 3200, 2200, 1, 0.3); }
  // Verdant Judgment
  ultDraw() { this.hiss(0.7, 'highpass', 3200, 7800, 2, 0.12, 0, 0.3, this.room); this.tone(1480, 1.6, 'sine', 0.05, 1475, 0, this.room, 0.1); this.tone(55, 1.4, 'sine', 0.35, 58, 0, undefined, 0.4); }
  ultWhirl() { for (let i = 0; i < 3; i++) this.hiss(0.34, 'bandpass', 500 + i * 150, 2600 + i * 500, 1.2, 0.34, i * 0.27, 0.14); this.tone(73, 1, 'sawtooth', 0.06, 147, 0, this.room, 0.5); }
  ultLeap() { this.hiss(0.9, 'bandpass', 300, 3800, 0.9, 0.4, 0, 0.45); this.tone(110, 0.9, 'triangle', 0.12, 440, 0, this.room, 0.4); }
  ultDive() { this.hiss(0.2, 'bandpass', 5200, 700, 0.8, 0.6); }
  ultImpact() { if (this.bank?.play('impact', 1, 0.02)) { this.tone(60, 1.9, 'sine', 0.6, 22); return; } this.hiss(2.2, 'lowpass', 3000, 45, 0.9, 1, 0, 0.004); this.hiss(1.6, 'lowpass', 1400, 60, 1, 0.5, 0, 0.004, this.room); this.tone(60, 1.9, 'sine', 0.9, 22); const t = this.ctx?.currentTime ?? 0; [196, 294, 440].forEach((f, i) => this.bellTone(f, 0.08, 4, t + 0.12 + i * 0.05)); }
  win() { if (this.bank?.play('win', 0.9, 0)) return; this.beacon(); }
  lose() { if (this.bank?.play('lose', 0.9, 0)) return; const t = this.ctx?.currentTime ?? 0; [294, 262, 220, 147].forEach((f, i) => this.tone(f, 2.2, 'triangle', 0.1, f * 0.99, t + i * 0.5, this.room, 0.2)); }
  // older arena mode
  pulse() { this.hiss(0.3, 'bandpass', 400, 1400, 1, 0.2); } pickup() { this.tone(900, 0.1, 'triangle', 0.08, 1400); } rain() { this.hiss(0.4, 'highpass', 3000, 5000, 1, 0.1); } levelUp() { this.heart(); }

  // ---- score: slow modal pads and a plucked line; drums join a fight ----
  startMusic() {
    const c = this.ctx; if (!c || this.bank?.ready) return;
    this.stopMusic();
    this.bar = 0; this.nextBar = c.currentTime + 0.2; this.beat = 0; this.nextBeat = c.currentTime + 0.2;
    if (!this.wind) { const s = c.createBufferSource(), f = c.createBiquadFilter(), l = c.createOscillator(), lg = c.createGain(); this.wind = c.createGain(); this.wind.gain.value = 0.05; s.buffer = this.noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.7; l.frequency.value = 0.07; lg.gain.value = 190; l.connect(lg).connect(f.frequency); s.connect(f).connect(this.wind).connect(this.fx); s.start(); l.start(); }
    this.musicTimer = window.setInterval(() => this.schedule(), 200);
  }
  stopMusic() { clearInterval(this.musicTimer); this.musicTimer = 0; this.wind?.gain.setTargetAtTime(this.bank?.ready ? 0.0001 : 0.05, this.ctx!.currentTime, 0.6); }
  private pad(f: number, t: number, dur: number, vol: number) {
    const c = this.ctx!, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
    lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(900 + this.tension * 900, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(240, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const d of [-5, 4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.1); }
    lp.connect(g); g.connect(this.music); g.connect(this.room);
  }
  private schedule() {
    const c = this.ctx!, BAR = 6.4, hz = (n: number) => 146.83 * 2 ** (n / 12); // D3
    const chords = [[-12, 0, 7, 10, 14], [-16, -4, 3, 8, 12], [-9, 3, 7, 10, 15], [-14, -2, 5, 10, 14], [-12, 0, 5, 7, 14], [-7, -2, 5, 9, 12]];
    const scale = [12, 14, 15, 17, 19, 22, 24, 26];
    while (this.nextBar < c.currentTime + 0.8) {
      const ch = chords[this.bar % chords.length], t = this.nextBar;
      ch.forEach((n, i) => this.pad(hz(n), t, BAR * 1.35, i === 0 ? 0.075 : 0.03));
      if (this.bar > 0) { // a sparse plucked line, never the same twice
        let k = Math.floor(Math.random() * 5);
        for (let i = 0; i < 4; i++) if (Math.random() < 0.62 - 0.45 * this.dreadK) { k = Math.max(0, Math.min(7, k + Math.floor(Math.random() * 5) - 2)); const at = t + i * BAR / 4 + (Math.random() < 0.3 ? BAR / 8 : 0); this.tone(hz(scale[k]), 2.6, 'triangle', 0.075, undefined, at, this.music); this.tone(hz(scale[k]) * 2, 1.2, 'sine', 0.02, undefined, at, this.room); }
      }
      this.nextBar += BAR; this.bar++;
    }
    while (this.nextBeat < c.currentTime + 0.4) {
      if (this.tension > 0.05 && [0, 3, 6, 8, 11, 14].includes(this.beat % 16)) { const strong = this.beat % 8 === 0; this.tone(strong ? 74 : 96, 0.42, 'sine', (strong ? 0.55 : 0.3) * this.tension, 40, this.nextBeat, this.music, 0.003); }
      this.beat++; this.nextBeat += 0.2;
    }
  }
}
