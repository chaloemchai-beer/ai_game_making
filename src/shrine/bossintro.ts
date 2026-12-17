import * as THREE from 'three';
import type { Boss } from './boss';
import { tr } from './i18n';

/** Entrance cutscene for a beacon guardian: a few camera shots set in the boss's own frame, cut to its
 *  entrance track, with the name card landing on the roar. */
type P3 = [forward: number, right: number, up: number];
interface Shot { until: number; from: P3; to: P3; look: P3; lookTo: P3; fov: [number, number] }
export interface IntroHooks { cue(c: 'beat' | 'stir' | 'land' | 'slam' | 'roar'): void; done(): void }

const SHOTS: Record<string, { shots: Shot[]; cues: [number, 'beat' | 'stir' | 'land' | 'slam' | 'roar'][] }> = {
  'Thorn Husk': {
    cues: [[0.1, 'beat'], [1.2, 'stir'], [2.95, 'roar']],
    shots: [
      { until: 0.8, from: [12, -3.4, 2.6], to: [9, -2.6, 1.5], look: [0, 0, 2.6], lookTo: [0, 0, 1.9], fov: [58, 52] },
      { until: 1.35, from: [2.9, 1.1, 0.9], to: [2.5, 0.8, 1], look: [0.3, 0, 1.6], lookTo: [0.3, 0, 1.65], fov: [40, 34] },
      { until: 2.7, from: [2.7, -1.6, 0.35], to: [3.3, -1.2, 0.45], look: [0, 0, 1.1], lookTo: [0, 0, 2.3], fov: [52, 52] },
      { until: 3.7, from: [2.5, 0.2, 1.5], to: [2.2, 0.15, 1.7], look: [0, 0, 2.3], lookTo: [0, 0, 2.35], fov: [58, 50] },
      { until: 9, from: [5.2, 1.4, 0.7], to: [8.6, 2.6, 1.5], look: [0, 0, 2.3], lookTo: [0, 0, 2.1], fov: [60, 54] },
    ],
  },
  'Blight Heart': {
    cues: [[0.1, 'beat'], [0.7, 'beat'], [1.25, 'stir'], [3.1, 'roar']],
    shots: [
      { until: 0.75, from: [11, 4, 5], to: [8.6, 3, 2.6], look: [0, 0, 1.4], lookTo: [0, 0, 1.5], fov: [56, 50] },
      { until: 1.3, from: [1.9, 0.5, 1.65], to: [1.5, 0.3, 1.5], look: [0, 0, 1.5], lookTo: [0, 0, 1.45], fov: [36, 30] },
      { until: 2.8, from: [2.8, 1.9, 0.5], to: [3.6, 1.1, 0.6], look: [0, 0, 1.4], lookTo: [0, 0, 2.3], fov: [50, 56] },
      { until: 3.9, from: [2.7, -0.2, 1.8], to: [2.4, -0.1, 2.1], look: [0, 0, 2.4], lookTo: [0, 0, 2.5], fov: [58, 50] },
      { until: 9, from: [5.4, -1.8, 0.7], to: [8.8, -3, 1.6], look: [0, 0, 2.4], lookTo: [0, 0, 2.1], fov: [60, 54] },
    ],
  },
  'Scrap Titan': {
    cues: [[0.1, 'beat'], [0.8, 'beat'], [1.4, 'stir'], [2.95, 'roar']],
    shots: [
      { until: 0.9, from: [10, 4.6, 4.4], to: [8.2, 3.4, 2.4], look: [0, 0, 2.6], lookTo: [0, 0, 2.2], fov: [58, 50] },
      { until: 1.5, from: [4.2, 0.9, 1.7], to: [3.6, 0.6, 1.9], look: [0.4, 0, 2.2], lookTo: [0.4, 0, 2.4], fov: [44, 36] },
      { until: 2.8, from: [4.8, 2.6, 0.7], to: [5.6, 2, 0.8], look: [0, 0, 1.7], lookTo: [0, 0, 3.4], fov: [56, 58] },
      { until: 3.8, from: [4.4, 0.3, 2.2], to: [3.8, 0.2, 2.6], look: [0, 0, 3.4], lookTo: [0, 0, 3.5], fov: [58, 50] },
      { until: 9, from: [7, 2.6, 1.1], to: [9.4, 4, 2.2], look: [0, 0, 3.1], lookTo: [0, 0, 2.8], fov: [62, 56] },
    ],
  },
  'Rime Queen': {
    cues: [[0.1, 'beat'], [0.75, 'beat'], [1.25, 'stir'], [3.1, 'roar']],
    shots: [
      { until: 0.75, from: [9, 2.2, 1.2], to: [7, 1.6, 1.8], look: [0, 0, 2.2], lookTo: [0, 0, 2.2], fov: [56, 48] },
      { until: 1.3, from: [2.6, 0.5, 2.4], to: [2.3, 0.35, 2.7], look: [0, 0, 2.7], lookTo: [0, 0, 2.9], fov: [40, 34] },
      { until: 2.8, from: [4.4, 1.8, 0.8], to: [4.9, 1, 1], look: [0, 0, 1.9], lookTo: [0, 0, 2.5], fov: [54, 56] },
      { until: 3.9, from: [3.4, -0.2, 2.3], to: [3, -0.1, 2.6], look: [0, 0, 2.9], lookTo: [0, 0, 3], fov: [58, 50] },
      { until: 9, from: [5.8, -1.8, 1], to: [8.6, -2.6, 1.9], look: [0, 0, 2.6], lookTo: [0, 0, 2.3], fov: [60, 54] },
    ],
  },
  'Cinder Colossus': {
    cues: [[0.1, 'beat'], [1.2, 'stir'], [2.95, 'roar']],
    shots: [
      { until: 0.9, from: [10.5, 6, 4.6], to: [8.6, 4.6, 2.6], look: [0, 0, 3], lookTo: [0, 0, 2.4], fov: [58, 52] },
      { until: 1.5, from: [4.6, 1.4, 1.9], to: [4, 1, 2.1], look: [0.4, 0, 2.4], lookTo: [0.4, 0, 2.6], fov: [44, 38] },
      { until: 2.8, from: [4.8, 2.8, 0.9], to: [5.6, 2.2, 1], look: [0, 0, 1.8], lookTo: [0, 0, 3.5], fov: [56, 58] },
      { until: 3.8, from: [4.4, 0.3, 2.3], to: [3.8, 0.2, 2.7], look: [0, 0, 3.5], lookTo: [0, 0, 3.6], fov: [58, 50] },
      { until: 9, from: [7, 2.6, 1.3], to: [9, 4.6, 2.4], look: [0, 0, 3.3], lookTo: [0, 0, 3], fov: [62, 56] },
    ],
  },
  'Mirestone Warden': {
    cues: [[0.05, 'beat'], [1.05, 'land'], [3.05, 'slam'], [3.6, 'roar']],
    shots: [
      { until: 1.2, from: [9, 3, 0.8], to: [7.6, 2.5, 0.7], look: [0, 0, 16], lookTo: [0, 0, 1.4], fov: [70, 58] },
      { until: 2.6, from: [3.9, 1.6, 0.5], to: [3.4, 1.1, 0.8], look: [0, 0, 1.0], lookTo: [0, 0, 2.5], fov: [50, 48] },
      { until: 3.4, from: [2.6, -3.6, 1.2], to: [3.2, -3.2, 1.2], look: [0.6, 0, 1.6], lookTo: [0.6, 0, 1.3], fov: [56, 56] },
      { until: 4.2, from: [2.9, 0.2, 1.7], to: [2.5, 0.1, 2], look: [0, 0, 2.5], lookTo: [0, 0, 2.6], fov: [58, 50] },
      { until: 9, from: [5.6, 1.6, 0.7], to: [9, 2.8, 1.6], look: [0, 0, 2.5], lookTo: [0, 0, 2.2], fov: [60, 54] },
    ],
  },
};
const ease = (k: number) => k * k * (3 - 2 * k);

export class BossIntro {
  active = false;
  t = 0; cut = false; fov = 60;
  readonly camPos = new THREE.Vector3(); readonly camLook = new THREE.Vector3();
  boss: Boss | null = null;
  private said = 0; private shot = -1; private hooks: IntroHooks | null = null;
  private ui = document.getElementById('bossCut')!;

  start(boss: Boss, facing: number, hooks: IntroHooks) {
    this.boss = boss; this.hooks = hooks; this.active = true;
    this.t = 0; this.said = 0; this.shot = -1;
    boss.beginIntro(facing);
    this.ui.querySelector('b')!.textContent = tr(boss.name);
    this.ui.querySelector('small')!.textContent = tr(boss.title);
    this.ui.classList.add('on');
  }
  skip() { if (this.active) this.finish(); }

  update(dt: number) {
    const b = this.boss;
    if (!this.active || !b) return;
    this.t += dt;
    const t = this.t, S = SHOTS[b.name];
    b.pose(t, dt);
    while (this.said < S.cues.length && t >= S.cues[this.said][0]) this.hooks!.cue(S.cues[this.said++][1]);
    this.ui.classList.toggle('name', t > b.intro.roar && t < b.intro.end - 0.3);
    const i = S.shots.findIndex((s) => t < s.until), s = S.shots[i], t0 = i ? S.shots[i - 1].until : 0;
    this.cut = i !== this.shot; this.shot = i;
    const k = ease(Math.min(1, (t - t0) / (Math.min(s.until, b.intro.end) - t0))), fx = Math.sin(b.facing), fz = Math.cos(b.facing), o = b.pos;
    const put = (v: THREE.Vector3, p: P3, q: P3) => { const f = p[0] + (q[0] - p[0]) * k, r = p[1] + (q[1] - p[1]) * k; v.set(o.x + fx * f - fz * r, p[2] + (q[2] - p[2]) * k, o.z + fz * f + fx * r); };
    put(this.camPos, s.from, s.to); put(this.camLook, s.look, s.lookTo);
    this.fov = s.fov[0] + (s.fov[1] - s.fov[0]) * k;
    if (t >= b.intro.end) this.finish();
  }

  private finish() { const h = this.hooks; this.boss?.endIntro(); this.stop(); h?.done(); }
  stop() { this.active = false; this.boss = null; this.hooks = null; this.ui.classList.remove('on', 'name'); }
}
