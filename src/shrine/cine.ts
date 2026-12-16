import * as THREE from 'three';
import { onLang, tr } from './i18n';

/** Scripted camera scenes inside the living world: a list of shots, sounds and events on a clock, and a line of text. */
export type P = [x: number, y: number, z: number];
export interface CineShot { dur: number; from: P; to: P; look: P; lookTo?: P; fov?: [number, number]; /** Draws the haze back this many times, for a long view. */ clear?: number }
export interface CineScene { shots: CineShot[]; cues?: [at: number, run: () => void][]; lines?: [at: number, text: string][]; done: () => void }

export class Cine {
  active = false; cut = false; fov = 60; clear = 1;
  readonly camPos = new THREE.Vector3(); readonly camLook = new THREE.Vector3();
  private t = 0; private shot = -1; private said = 0; private spoke = 0;
  private scene: CineScene | null = null;
  private ui = document.getElementById('cineCut')!; private p = this.ui.querySelector('p')!;

  constructor() { const s = this.ui.querySelector('span')!, put = () => { s.textContent = tr('SPACE  skip'); }; put(); onLang(put); }

  play(scene: CineScene) {
    this.scene = scene; this.active = true; this.t = 0; this.shot = -1; this.said = 0; this.spoke = 0;
    this.p.classList.remove('on'); this.ui.classList.add('on');
    this.update(0);
  }
  /** Jumps to the end; everything that was going to happen still does. */
  skip() { if (this.active) this.finish(); }

  update(dt: number) {
    const S = this.scene;
    if (!this.active || !S) return;
    this.t += dt;
    while (S.cues && this.said < S.cues.length && this.t >= S.cues[this.said][0]) S.cues[this.said++][1]();
    while (S.lines && this.spoke < S.lines.length && this.t >= S.lines[this.spoke][0]) {
      const line = S.lines[this.spoke++][1];
      this.p.classList.remove('on');
      if (line) { this.p.textContent = tr(line); void this.p.offsetWidth; this.p.classList.add('on'); }
    }
    let t = this.t, i = 0;
    while (i < S.shots.length && t >= S.shots[i].dur) t -= S.shots[i++].dur;
    if (i >= S.shots.length) { this.finish(); return; }
    const s = S.shots[i], x = t / s.dur, k = x * x * (3 - 2 * x), to = s.lookTo ?? s.look, f = s.fov ?? [55, 55];
    this.clear = s.clear ?? 1;
    this.cut = i !== this.shot; this.shot = i;
    this.camPos.set(s.from[0] + (s.to[0] - s.from[0]) * k, s.from[1] + (s.to[1] - s.from[1]) * k, s.from[2] + (s.to[2] - s.from[2]) * k);
    this.camLook.set(s.look[0] + (to[0] - s.look[0]) * k, s.look[1] + (to[1] - s.look[1]) * k, s.look[2] + (to[2] - s.look[2]) * k);
    this.fov = f[0] + (f[1] - f[0]) * k;
  }

  private finish() {
    const S = this.scene!;
    while (S.cues && this.said < S.cues.length) S.cues[this.said++][1]();
    this.stop(); S.done();
  }
  stop() { this.active = false; this.scene = null; this.clear = 1; this.ui.classList.remove('on'); this.p.classList.remove('on'); }
}
