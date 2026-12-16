/** All sound is synthesized with Web Audio, so there are no audio files to load. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private musicTimer = 0;
  private nextNote = 0;
  private step = 0;
  private lastPickup = 0;
  muted = false;
  tempo = 0.25;

  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.music = this.ctx.createGain();
    this.music.gain.value = 0.16;
    this.music.connect(this.master);
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, slide?: number, when = 0, dest?: AudioNode) {
    const c = this.ctx;
    if (!c) return;
    const t = Math.max(c.currentTime, when || c.currentTime);
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(dest ?? this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private seq(freqs: number[], gap: number, dur: number, type: OscillatorType, vol: number) {
    const now = this.ctx?.currentTime ?? 0;
    freqs.forEach((f, i) => this.tone(f, dur, type, vol, undefined, now + i * gap));
  }

  pulse() { this.tone(220, 0.35, 'sine', 0.22, 440); this.tone(660, 0.25, 'triangle', 0.06, 990); }
  pickup() {
    const now = performance.now();
    if (now - this.lastPickup < 45) return;
    this.lastPickup = now;
    this.tone(900 + Math.random() * 400, 0.1, 'triangle', 0.1, 1600);
  }
  kill() { this.tone(320, 0.14, 'square', 0.05, 90); }
  hurt() { this.tone(170, 0.3, 'sawtooth', 0.18, 60); }
  rain() { this.tone(1400, 0.4, 'sine', 0.06, 500); }
  levelUp() { this.seq([523, 659, 784, 1047], 0.07, 0.25, 'triangle', 0.16); }
  boss() { this.tone(75, 1.4, 'sawtooth', 0.28, 38); }
  chain(n: number) { this.seq([659, 880, 1175, 1568].map((f) => f * (1 + n * 0.06)), 0.05, 0.5, 'sine', 0.2); this.tone(110, 0.8, 'sine', 0.3, 55); }
  // Ultimate, beat by beat: a drawn chime, a rising whirl, the leap, the fall and the blow.
  ultDraw() { this.tone(2093, 1.1, 'sine', 0.12, 2637); this.seq([523, 784, 1047], 0.16, 0.9, 'triangle', 0.12); this.tone(65, 1.2, 'sine', 0.3, 98); }
  ultWhirl() { this.tone(180, 1, 'sawtooth', 0.1, 900); this.seq([587, 740, 880, 1175, 1480], 0.16, 0.35, 'triangle', 0.14); }
  ultLeap() { this.tone(260, 0.8, 'sine', 0.22, 1500); this.seq([1175, 1480, 1760, 2349], 0.1, 0.7, 'sine', 0.13); }
  ultDive() { this.tone(2600, 0.2, 'sawtooth', 0.09, 160); }
  ultImpact() { this.tone(70, 1.8, 'sine', 0.6, 28); this.tone(120, 0.6, 'sawtooth', 0.3, 40); this.tone(48, 1.2, 'square', 0.16, 30); this.seq([1047, 1319, 1568, 2093], 0.07, 1.2, 'sine', 0.14); }
  roar() { this.tone(95, 1.5, 'sawtooth', 0.34, 42); this.tone(143, 1.2, 'square', 0.14, 55); this.tone(310, 0.9, 'sawtooth', 0.07, 90); this.tone(48, 1.7, 'sine', 0.4, 30); }
  thump() { this.tone(62, 0.35, 'sine', 0.55, 34); this.tone(58, 0.3, 'sine', 0.35, 32, (this.ctx?.currentTime ?? 0) + 0.2); }
  /** Tide Bell: a struck bell's inharmonic partials, pitched up with each one rung. */
  bell(n: number) { const f = 196 * [1, 1, 1.189, 1.498][n]; for (const [k, v, d] of [[1, 0.3, 3.2], [2, 0.2, 2.6], [2.4, 0.16, 2.2], [3, 0.1, 1.6], [4.5, 0.07, 1]]) this.tone(f * k, d, 'sine', v); }
  private warnAt = 0;
  /** Enemy wind-up cue; overlapping cues are dropped. */
  warn() { const t = performance.now(); if (t - this.warnAt < 140) return; this.warnAt = t; this.tone(620, 0.16, 'triangle', 0.11, 980); this.tone(1240, 0.1, 'sine', 0.05, 1500); }
  jump() { this.tone(320, 0.12, 'triangle', 0.07, 620); }
  heavy() { this.tone(140, 0.25, 'sawtooth', 0.12, 60); this.tone(2400, 0.12, 'triangle', 0.05, 900); }
  block() { this.tone(180, 0.12, 'square', 0.1, 140); this.tone(90, 0.15, 'sine', 0.2, 60); }
  parry() { this.tone(1568, 0.25, 'triangle', 0.18, 2093); this.tone(784, 0.3, 'sine', 0.15, 1046); this.tone(120, 0.2, 'square', 0.08, 70); }
  dash() { this.tone(500, 0.18, 'sine', 0.12, 1400); }
  slash() { this.tone(900, 0.13, 'sawtooth', 0.05, 250); this.tone(1800, 0.08, 'triangle', 0.04, 700); }
  hit() { this.tone(240, 0.1, 'square', 0.08, 120); }
  beacon() { this.seq([523, 784, 1047, 1319, 1568], 0.08, 0.7, 'sine', 0.18); this.tone(65, 1.5, 'sine', 0.35, 130); }
  rumble() { this.tone(55, 1.2, 'sawtooth', 0.2, 35); }
  heart() { this.seq([880, 1320], 0.06, 0.2, 'triangle', 0.15); }
  orb() { this.tone(400, 0.25, 'sine', 0.05, 200); }
  win() { this.seq([523, 659, 784, 1047, 1319], 0.12, 0.4, 'triangle', 0.2); }
  lose() { this.seq([392, 330, 262, 196], 0.18, 0.45, 'sine', 0.2); }

  startMusic() {
    if (!this.ctx) return;
    this.stopMusic();
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 50);
  }

  stopMusic() { clearInterval(this.musicTimer); }

  private schedule() {
    const c = this.ctx!;
    const melody = [0, 4, 7, 12, 9, 7, 4, 2, 0, 4, 7, 9, 12, 14, 12, 7];
    const roots = [0, -3, -7, -5];
    while (this.nextNote < c.currentTime + 0.2) {
      const s = this.step;
      if (s % 16 !== 15) this.tone(523.25 * 2 ** (melody[s % 16] / 12), 0.22, 'triangle', 0.35, undefined, this.nextNote, this.music);
      if (s % 4 === 0) this.tone(130.81 * 2 ** (roots[Math.floor(s / 16) % 4] / 12), 0.6, 'sine', 0.7, undefined, this.nextNote, this.music);
      this.nextNote += this.tempo;
      this.step++;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.value = this.muted ? 0 : 0.5;
  }
}
