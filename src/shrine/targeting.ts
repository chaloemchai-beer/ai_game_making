import * as THREE from 'three';
import { TARGET } from './combatconfig';

/** Something that can be aimed at this frame. `ref` is what it belongs to; `weight` above 1 makes it a later choice. */
export interface Mark { ref: object; x: number; y: number; z: number; r: number; weight: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function reticle(hard: boolean) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; g.translate(64, 64); g.lineCap = 'round'; g.lineJoin = 'round';
  const draw = () => {
    if (!hard) { g.beginPath(); g.moveTo(0, -13); g.lineTo(13, 0); g.lineTo(0, 13); g.lineTo(-13, 0); g.closePath(); g.stroke(); return; }
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.arc(0, 0, 45, -0.42, 0.42); g.stroke(); g.beginPath(); g.moveTo(45, 0); g.lineTo(33, 0); g.stroke(); }
    g.beginPath(); g.moveTo(0, -10); g.lineTo(10, 0); g.lineTo(0, 10); g.lineTo(-10, 0); g.closePath(); g.fill();
  };
  g.strokeStyle = g.fillStyle = 'rgba(0,0,0,.6)'; g.lineWidth = hard ? 12 : 10; draw();
  g.strokeStyle = g.fillStyle = hard ? '#ffd98a' : '#fff6df'; g.lineWidth = hard ? 5 : 4.5; draw();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Picks who Wren strikes at. Softly: whoever is nearest to where she is heading or looking. Locked (Tab): one foe, held
 *  until it dies, gets away, or the player lets go; when it dies the lock passes to the next one close by. */
export class Targeting {
  target: Mark | null = null;
  locked = false;
  readonly sprite: THREE.Sprite;
  private marks: Mark[] = []; private n = 0;
  private soft = reticle(false); private hard = reticle(true);
  private pop = 0; private shown: object | null = null;
  private flick = 0;
  private px = 0; private pz = 0;
  /** The lock moved to someone new, or (null) was let go. */
  onLock: (m: Mark | null) => void = () => {};

  constructor(scene: THREE.Scene) {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.soft, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false, toneMapped: false }));
    this.sprite.renderOrder = 50; this.sprite.visible = false;
    scene.add(this.sprite);
  }

  /** Refill the list each frame: begin(), add() for each foe, then update(). Marks are reused. */
  begin(px: number, pz: number) { this.n = 0; this.px = px; this.pz = pz; }
  add(ref: object, x: number, y: number, z: number, r: number, weight = 1) {
    const m = (this.marks[this.n] ??= { ref, x, y, z, r, weight });
    m.ref = ref; m.x = x; m.y = y; m.z = z; m.r = r; m.weight = weight; this.n++;
  }
  private dist(m: Mark) { return Math.hypot(m.x - this.px, m.z - this.pz) - m.r; }
  private find(ref: object | undefined) { if (ref) for (let i = 0; i < this.n; i++) if (this.marks[i].ref === ref) return this.marks[i]; return null; }

  /** `aim`: the way the stick is held, or where the camera looks. */
  private best(range: number, aim: number, arc: number, skip?: object) {
    let out: Mark | null = null, low = Infinity;
    for (let i = 0; i < this.n; i++) {
      const m = this.marks[i], d = this.dist(m);
      if (m.ref === skip || d > range) continue;
      const off = Math.abs(wrap(Math.atan2(m.x - this.px, m.z - this.pz) - aim));
      if (off > arc && d > TARGET.beside) continue;
      const s = (Math.max(0, d) + 1) * (1 + off * TARGET.turnCost) * m.weight * (m.ref === this.target?.ref ? TARGET.sticky : 1);
      if (s < low) { low = s; out = m; }
    }
    return out;
  }

  update(dt: number, aim: number, assist: boolean) {
    const held = this.find(this.target?.ref);
    if (this.locked) {
      if (held && this.dist(held) < TARGET.lockBreak) this.target = held;
      else { this.target = null; const next = this.best(TARGET.passRange, aim, 4); if (next) { this.target = next; this.onLock(next); } else this.release(); }
    }
    if (!this.locked) { this.target = held; this.target = assist ? this.best(TARGET.softRange, aim, TARGET.softArc) : null; }
    this.flick *= Math.exp(-dt * 7);
    this.draw(dt);
  }

  /** Tab or the middle button: take hold of whoever is ahead, or let go. */
  toggle(view: number) {
    if (this.locked) { this.release(); return; }
    const m = this.best(TARGET.lockRange, view, TARGET.lockArc) ?? this.best(TARGET.passRange, view, 4);
    if (!m) return;
    this.locked = true; this.target = m; this.onLock(m);
  }
  release() { if (!this.locked) return; this.locked = false; this.onLock(null); }

  /** A quick sideways flick of the mouse, while locked, moves to the next foe on that side. */
  nudge(dx: number, view: number) { this.flick += dx; if (Math.abs(this.flick) > TARGET.flick) { this.cycle(Math.sign(this.flick), view); this.flick = 0; } }
  /** dir 1: the next foe to the right of the current one on screen. */
  cycle(dir: number, view: number) {
    if (!this.locked || !this.target) return;
    const here = wrap(Math.atan2(this.target.x - this.px, this.target.z - this.pz) - view);
    let out: Mark | null = null, low = Infinity;
    for (let i = 0; i < this.n; i++) {
      const m = this.marks[i];
      if (m.ref === this.target.ref || this.dist(m) > TARGET.lockRange) continue;
      const step = (here - wrap(Math.atan2(m.x - this.px, m.z - this.pz) - view)) * dir; // turning right lowers the angle
      const s = step > 0 ? step : step + Math.PI * 2;
      if (s < low) { low = s; out = m; }
    }
    if (out) { this.target = out; this.onLock(out); }
  }

  reset() { this.locked = false; this.target = null; this.sprite.visible = false; this.shown = null; }
  hide() { this.sprite.visible = false; }

  private draw(dt: number) {
    const m = this.target, s = this.sprite;
    s.visible = !!m;
    if (!m) { this.shown = null; return; }
    if (this.shown !== m.ref) { this.shown = m.ref; this.pop = 1; s.position.set(m.x, m.y, m.z); }
    this.pop *= Math.exp(-dt * 11);
    s.position.set(m.x, m.y, m.z);
    const map = this.locked ? this.hard : this.soft;
    if (s.material.map !== map) { s.material.map = map; this.pop = 1; }
    s.scale.setScalar((this.locked ? 0.085 : 0.12) * (1 + this.pop * 0.8));
    s.material.rotation = this.locked ? this.pop * 1.2 : 0;
    s.material.opacity = this.locked ? 1 : 0.75;
  }
}
