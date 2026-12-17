/** Recorded audio (made with ElevenLabs, see tools/gen-audio.mjs): one-shots, two ambience beds and four music tracks. */
export type Track = 'title' | 'explore' | 'battle' | 'boss';
const SHOTS = ['slash1', 'slash2', 'heavy', 'hit1', 'hit2', 'kill', 'block', 'parry', 'hurt', 'roar', 'wave', 'beacon', 'impact', 'heal', 'rumble', 'win', 'lose'];
const BEDS = ['amb_forest', 'amb_blight'];
const TRACKS: Track[] = ['title', 'explore', 'battle', 'boss']; // in the order they are needed
/** Seconds of tail folded into the head, so a track loops without a seam. */
const FOLD = 2.5;

interface Shot { buf: AudioBuffer; at: number; gain: number; last: number }
interface Loop { gain: GainNode; level: number }

export class SoundBank {
  private shots = new Map<string, Shot>();
  private loops = new Map<string, Loop>();
  private now: Track | null = null;
  private bedMix = -1;
  private duck = 1;

  constructor(private ctx: AudioContext, private fx: AudioNode, private music: AudioNode) {
    for (const n of SHOTS) void this.load(n).then((b) => b && this.shots.set(n, { buf: b, ...measure(b), last: -1 }));
    void (async () => { for (const n of [...BEDS, ...TRACKS]) await this.loadLoop(n); })();
  }
  private async load(name: string): Promise<AudioBuffer | null> {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}audio/${name}.mp3`);
      return r.ok ? await this.ctx.decodeAudioData(await r.arrayBuffer()) : null;
    } catch { return null; } // the synthesized sound plays instead
  }
  private async loadLoop(name: string) {
    const raw = await this.load(name); if (!raw) return;
    const bed = BEDS.includes(name), s = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    s.buffer = bed ? raw : fold(this.ctx, raw); s.loop = true; gain.gain.value = 0;
    s.connect(gain).connect(bed ? this.fx : this.music); s.start();
    this.loops.set(name, { gain, level: Math.min(5, (bed ? 0.035 : 0.27) / Math.max(0.005, rms(raw))) });
    if (name === this.now) this.fade(name, this.duck, 0.8);
    if (bed) this.bedMix = -1;
  }
  private fade(name: string, k: number, time: number) { const l = this.loops.get(name); if (l) l.gain.gain.setTargetAtTime(l.level * k, this.ctx.currentTime, time); }

  /** Plays a one-shot with a little pitch drift. False if it has not loaded, so the caller can synthesize it. */
  play(name: string, vol = 1, drift = 0.06): boolean {
    const s = this.shots.get(name); if (!s) return false;
    const t = this.ctx.currentTime;
    if (t - s.last < 0.04) return true; // several foes struck by one blow make one sound
    s.last = t;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = s.buf; src.playbackRate.value = 1 + (Math.random() - 0.5) * 2 * drift; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(s.gain * vol, t + 0.003);
    src.connect(g).connect(this.fx); src.start(0, s.at);
    return true;
  }
  any(names: string[], vol = 1) { return this.play(names[Math.floor(Math.random() * names.length)], vol); }

  /** Cross-fades to a track (null = silence). Safe to call every frame. */
  track(t: Track | null) {
    if (t === this.now) return;
    if (this.now) this.fade(this.now, 0, t === 'boss' ? 0.3 : 0.9);
    this.now = t;
    if (t) this.fade(t, this.duck, t === 'boss' || t === 'battle' ? 0.35 : 1.4);
  }
  /** Forest birdsong gives way to the Blight's breath, and the tune sinks with it. -1 silences both beds. */
  ambience(dread: number) {
    if (Math.abs(dread - this.bedMix) < 0.03) return;
    this.bedMix = dread;
    this.fade('amb_forest', dread < 0 ? 0 : 1 - dread * 0.9, 0.8);
    this.fade('amb_blight', dread < 0 ? 0 : dread * 1.2, 0.8);
    this.duck = 1 - Math.max(0, dread) * 0.45;
    if (this.now === 'explore') this.fade('explore', this.duck, 0.8);
  }
  get ready() { return this.loops.has('title') || this.loops.has('explore'); }
}

function rms(b: AudioBuffer) { const d = b.getChannelData(0); let s = 0, n = 0; for (let i = 0; i < d.length; i += 16) { s += d[i] * d[i]; n++; } return Math.sqrt(s / n); }
/** Where the sound really starts (so blows land on time) and the gain that brings its peak to a common level. */
function measure(b: AudioBuffer) {
  const d = b.getChannelData(0); let peak = 0.001, i = 0;
  for (let k = 0; k < d.length; k++) peak = Math.max(peak, Math.abs(d[k]));
  while (i < d.length && Math.abs(d[i]) < peak * 0.25) i++;
  return { at: Math.max(0, i / b.sampleRate - 0.03), gain: Math.min(6, 0.8 / peak) };
}
/** Equal-power blend of the last FOLD seconds into the first, returned as a shorter buffer that loops cleanly. */
function fold(ctx: AudioContext, b: AudioBuffer) {
  const f = Math.floor(FOLD * b.sampleRate), n = b.length - f, out = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const s = b.getChannelData(c), d = out.getChannelData(c);
    d.set(s.subarray(0, n));
    for (let i = 0; i < f; i++) { const k = (i / f) * Math.PI * 0.5; d[i] = s[i] * Math.sin(k) + s[n + i] * Math.cos(k); }
  }
  return out;
}
