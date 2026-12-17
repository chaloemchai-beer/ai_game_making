import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Ground } from './map';
import type { Knight } from './knight';
import type { Hazards } from './hazards';
import { slide } from './collide';
import { toStandard } from './pbr';
import { stoneGeometry } from './forest';
import { Rig, gait, sample, HOP, type BoneMap, type Track } from './rig';
import { CHARGE, DEATH, DROP_IN, HURT, READY, ROAR, SLEEP, TIRED, UNFURL, WAKE, burst, claws, hurl, leap, plunge, smash, sweep, whirl } from './monstermoves';
import { slimeBody, slimeMaterial, getSlime, onSlime } from './enemies';

/**
 * The three beacon guardians. Each is a list of moves over the shared rig, pose library and hazard system:
 * the base class walks, picks a move, plays its track, and leaves an opening afterwards.
 */
export type BossHit = 'armor' | 'hit' | 'kill' | null;
type State = 'dead' | 'dormant' | 'intro' | 'walk' | 'move' | 'recover' | 'stagger' | 'dying';
type HitFn = (x: number, z: number) => void;

export interface Move {
  track: Track;
  /** Seconds until it can act again (the tail of it is an opening). */
  end: number;
  /** When the danger is over and full-damage hits begin. */
  open: number;
  min: number; max: number;
  phase?: number;
  /** How fast it keeps turning toward Wren, and until when. */
  turn?: [rate: number, until: number];
  start(): void;
  tick?(t: number, dt: number): void;
}

export abstract class Boss {
  abstract readonly name: string;
  abstract readonly title: string;
  abstract readonly intro: { track: Track; end: number; roar: number };
  protected abstract maxHp: number;
  protected abstract moves: Record<string, Move>;
  protected speed = 2.2; protected radius = 1.1; protected stride = 0.5; protected cadence = 2.1;
  readonly obj = new THREE.Group();
  hp = 0; state: State = 'dead'; phase = 1; facing = 0;
  /** Where each introduction looks: heights of the head and chest. */
  tall = 3;
  onImpact: (x: number, z: number, big: boolean) => void = () => {};
  onPhase: (phase: number) => void = () => {};
  onWarn: () => void = () => {};
  protected rig: Rig | null = null;
  protected mats: THREE.MeshStandardMaterial[] = [];
  protected t = 0; protected st = 0; protected flash = 0; protected rest = 0;
  private walk = 0; private home = new THREE.Vector2(); private cur: Move | null = null; private last = '';
  protected kx = 0; protected kz = 0; protected hit: HitFn = () => {}; protected map!: Ground;

  constructor(scene: THREE.Scene, protected haz: Hazards) { scene.add(this.obj); this.obj.visible = false; }

  get pos() { return this.obj.position; }
  get alive() { return this.state !== 'dead' && this.state !== 'dying'; }
  get dormant() { return this.state === 'dormant'; }
  get engaged() { return this.alive && this.state !== 'dormant' && this.state !== 'intro'; }
  get hpFrac() { return Math.max(0, this.hp / this.maxHp); }
  protected get fx() { return Math.sin(this.facing); }
  protected get fz() { return Math.cos(this.facing); }

  protected load(url: string, scale: number, map?: BoneMap, fix?: (m: THREE.Object3D) => void, extra: THREE.MeshStandardMaterialParameters = {}) {
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/${url}`, (g) => {
      const m = g.scene;
      m.scale.setScalar(scale);
      m.traverse((o) => {
        const k = o as THREE.SkinnedMesh;
        if (!k.isMesh) return;
        k.castShadow = true; k.frustumCulled = false;
        const mat = toStandard(k.material as THREE.Material, { emissive: 0x000000, ...extra });
        k.material = mat; this.mats.push(mat);
      });
      fix?.(m);
      this.obj.add(m);
      this.adopt(new Rig(m, map));
    });
  }
  protected adopt(rig: Rig) { this.rig = rig; sample(SLEEP, 0, rig.want); rig.update(0, Infinity); }

  spawn(x: number, z: number, facing = 0) {
    this.home.set(x, z);
    this.obj.position.set(x, 0, z); this.obj.scale.setScalar(1); this.obj.visible = true;
    this.hp = this.maxHp; this.phase = 1; this.facing = facing; this.rest = 1; this.cur = null; this.last = '';
    this.set('dormant');
  }
  clear() { this.state = 'dead'; this.obj.visible = false; this.haz.cancel(this); }
  protected set(s: State) { this.state = s; this.st = 0; }

  beginIntro(facing: number) { this.facing = facing; this.set('intro'); }
  endIntro() { if (this.state === 'intro') { this.set('walk'); this.rest = 1; } this.obj.position.y = 0; }

  stagger(secs: number) {
    if (!this.alive) return;
    this.haz.cancel(this); this.cur = null; this.pos.y = 0;
    this.set('stagger'); this.rest = secs;
  }

  /** Damage multiplier for a blow from `rel` radians off its front; 0 shrugs it off. */
  protected armor(_rel: number, open: boolean): number { return open ? 1.5 : 1; }

  slash(x: number, z: number, angle: number, range: number, half: number, power = 1): BossHit {
    if (!this.alive || this.state === 'intro') return null;
    const p = this.pos, d = Math.hypot(p.x - x, p.z - z);
    if (d > range + this.radius || p.y > 1.5) return null;
    const a = Math.atan2(p.x - x, p.z - z);
    if (d > this.radius + 0.6 && Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) > half) return null;
    const from = Math.atan2(x - p.x, z - p.z), rel = Math.abs(Math.atan2(Math.sin(from - this.facing), Math.cos(from - this.facing)));
    const open = this.state === 'stagger' || this.state === 'dormant' || (this.state === 'move' && !!this.cur && this.st > this.cur.open);
    if (this.state === 'dormant') this.set('walk');
    const k = this.armor(rel, open);
    this.flash = k ? 0.14 : 0.06;
    if (!k) return 'armor';
    this.hp -= k * power;
    if (this.hp <= 0) { this.haz.cancel(this); this.cur = null; this.set('dying'); return 'kill'; }
    this.hurt();
    return k < 1 ? 'armor' : 'hit';
  }
  protected hurt() {}

  /** Starts a named move now. */
  protected begin(name: string) {
    this.last = name; this.cur = this.moves[name];
    this.set('move');
    this.onWarn();
    this.cur.start();
  }

  update(dt: number, knight: Knight, map: Ground, hit: HitFn) {
    if (this.state === 'dead') return;
    this.t += dt; this.st += dt; this.flash = Math.max(0, this.flash - dt);
    const all = map;
    map = (map.arena ?? map) as Ground;
    this.map = map; this.hit = hit;
    const p = this.pos, kp = knight.pos, dx = kp.x - p.x, dz = kp.z - p.z, d = Math.hypot(dx, dz) || 1, R = this.rig;
    this.kx = kp.x; this.kz = kp.z;
    if (this.state === 'dormant') { this.obj.visible = d < 95; if (!this.obj.visible) return; } // asleep behind the haze: not drawn, not posed
    const turn = (rate: number, to = Math.atan2(dx, dz)) => { this.facing += Math.atan2(Math.sin(to - this.facing), Math.cos(to - this.facing)) * Math.min(1, dt * rate); };
    let rate = 12;
    switch (this.state) {
      case 'dormant': if (R) { sample(SLEEP, 0, R.want); R.want[2] += Math.sin(this.t * 1.4) * 0.06; } break;
      case 'walk': {
        const away = Math.hypot(p.x - this.home.x, p.z - this.home.y) > 15 && d > 7;
        turn(2.8, away ? Math.atan2(this.home.x - p.x, this.home.y - p.z) : undefined);
        const go = away || d > 2.9 ? this.speed * (this.phase > 1 ? 1.25 : 1) : 0;
        const moved = go ? slide(map, p, this.fx * go * dt, this.fz * go * dt) : 0;
        const was = Math.floor(this.walk / Math.PI + 0.5);
        this.walk += dt * go * this.cadence * Math.min(1, moved + 0.3);
        if (Math.floor(this.walk / Math.PI + 0.5) !== was) this.onImpact(p.x, p.z, false);
        if (R) { R.want.set(READY); gait(R.want, this.walk, go ? 1 : 0, this.stride, 0.5); R.want[2] += Math.sin(this.t * 2.4) * 0.05; }
        if ((this.rest -= dt) > 0) break;
        const can = Object.entries(this.moves).filter(([n, m]) => d >= m.min && d <= m.max && (m.phase ?? 1) <= this.phase && n !== this.last && n !== 'roar');
        if (can.length) this.begin(can[(Math.random() * can.length) | 0][0]);
        else if (this.last && d < 6) this.last = ''; // nothing else fits: allow a repeat
        break;
      }
      case 'move': {
        const m = this.cur!;
        if (m.turn && this.st < m.turn[1]) turn(m.turn[0]);
        m.tick?.(this.st, dt);
        if (R) sample(m.track, this.st, R.want);
        rate = 26;
        if (this.st >= m.end) { this.cur = null; p.y = 0; this.set('walk'); this.rest = this.phase > 1 ? 0.35 : 0.7; }
        break;
      }
      case 'stagger':
        if (R) { R.want.set(this.st < 0.3 ? HURT : TIRED); R.want[36] = Math.sin(this.t * 7) * 0.08; }
        if (this.st > this.rest) { this.set('walk'); this.rest = 0.3; }
        break;
      case 'dying':
        if (R) sample(DEATH, this.st, R.want);
        rate = 20;
        if (this.st > 1.9 && this.st - dt <= 1.9) this.onImpact(p.x + this.fx * 1.5, p.z + this.fz * 1.5, true);
        p.y = -Math.max(0, this.st - 2.6) * 1.1;
        if (this.st > 4) { this.state = 'dead'; this.obj.visible = false; }
        break;
    }
    this.obj.rotation.y = this.facing;
    R?.update(dt, rate);
    this.look(dt);
    if (this.alive) map.polluteCircle(p.x, p.z, 1.4, dt * 0.45);
    if (this.alive && d < this.radius + 0.35) { const k = (this.radius + 0.35 - d) / d; slide(all, kp, dx * k * 0.5, dz * k * 0.5); } // solid to walk into
  }

  /** The introduction: same body, driven by the cutscene clock. */
  pose(t: number, dt: number) {
    this.t += dt; this.st = t;
    if (this.rig) { sample(this.intro.track, t, this.rig.want); this.rig.update(dt, 18); }
    this.obj.rotation.y = this.facing;
    this.look(dt);
  }

  /** Resting glow of the body. */
  protected ember: [number, number, number] = [0, 0.01, 0.03];
  /** Flash and glow. */
  protected look(_dt: number) {
    const wind = this.state === 'move' && this.cur && this.st < this.cur.open ? 0.07 : 0;
    for (const m of this.mats) if (this.flash > 0) m.emissive.setRGB(0.8, 0.8, 0.8); else m.emissive.setRGB(this.ember[0] + wind + 0.03 * (this.phase - 1), this.ember[1], this.ember[2] + wind * 0.25);
  }

  // ---- building blocks for moves ----
  protected circle(x: number, z: number, r: number, delay: number, o: { spikes?: boolean; wave?: number; jump?: boolean; quiet?: boolean } = {}) {
    this.haz.add({
      shape: 'circle', x, z, r, delay, spikes: o.spikes, jump: o.jump, owner: this, hit: this.strike,
      boom: () => { if (!o.quiet) this.onImpact(x, z, !o.spikes); this.map.polluteCircle(x, z, r, 0.6); if (o.wave) this.haz.wave(x, z, o.wave, this.strike); },
    });
  }
  protected sector(r: number, half: number, delay: number) {
    const p = this.pos;
    this.haz.add({ shape: 'sector', x: p.x, z: p.z, yaw: this.facing, r, half, delay, owner: this, hit: this.strike, boom: () => this.onImpact(p.x + this.fx * r * 0.6, p.z + this.fz * r * 0.6, false) });
  }
  protected strike: HitFn = (x, z) => this.hit(x, z);
  protected aim() { this.facing = Math.atan2(this.kx - this.pos.x, this.kz - this.pos.z); }
  /** Leap target: Wren's spot, up to `max` away. */
  private lx = 0; private lz = 0; private sx = 0; private sz = 0;
  protected markLeap(r: number, w: number, air: number, max: number, wave = 0) {
    this.aim();
    const p = this.pos, d = Math.min(max, Math.max(0, Math.hypot(this.kx - p.x, this.kz - p.z) - 0.8));
    this.sx = p.x; this.sz = p.z; this.lx = p.x + this.fx * d; this.lz = p.z + this.fz * d;
    if (!this.map.walkable(this.lx, this.lz)) { this.lx = p.x; this.lz = p.z; }
    this.circle(this.lx, this.lz, r, w + air, { wave });
  }
  protected flyLeap(t: number, w: number, air: number, h: number) {
    const k = Math.min(1, Math.max(0, (t - w) / air)), p = this.pos;
    if (k <= 0) return;
    p.x = this.sx + (this.lx - this.sx) * k; p.z = this.sz + (this.lz - this.sz) * k;
    p.y = Math.sin(k * Math.PI) * h;
  }
}

// ---------------------------------------------------------------- north

/** Armoured in front: strike its back, or punish it after a missed blow. */
export class ThornHusk extends Boss {
  readonly name = 'Thorn Husk';
  readonly title = 'Last Sentry of the Spire';
  readonly intro = { track: WAKE, end: 4.9, roar: 2.95 };
  protected maxHp = 16;
  private ran = false;
  protected moves: Record<string, Move> = {
    slam: { track: smash(0.95), end: 2.2, open: 1.1, min: 0, max: 3.6, turn: [1.6, 0.6], start: () => {}, tick: (t, dt) => { if (t >= 0.45 && t - dt < 0.45) this.circle(this.pos.x + this.fx * 1.8, this.pos.z + this.fz * 1.8, 2.6, 0.5); } },
    rake: { track: claws(0.65, 0.4), end: 1.9, open: 1.2, min: 0, max: 3.4, start: () => { this.aim(); this.sector(3.5, 0.95, 0.65); this.sector(3.5, 0.95, 1.05); }, tick: (t, dt) => { if (t > 0.5 && t < 1.05) slide(this.map, this.pos, this.fx * 2 * dt, this.fz * 2 * dt); } },
    // A row of thorns running out along the ground.
    thorns: { track: plunge(0.85), end: 2.1, open: 1.1, min: 3.2, max: 12, start: () => { this.aim(); for (let i = 0; i < 7; i++) this.circle(this.pos.x + this.fx * (2 + i * 1.5), this.pos.z + this.fz * (2 + i * 1.5), 1, 0.85 + i * 0.09, { spikes: true }); } },
    charge: {
      track: CHARGE, end: 2.8, open: 1.65, min: 4, max: 13, phase: 2,
      start: () => { this.aim(); this.ran = false; this.haz.add({ shape: 'line', x: this.pos.x, z: this.pos.z, yaw: this.facing, r: 9.5, w: 2.4, delay: 0.85, hit: null, owner: this }); },
      tick: (t, dt) => {
        if (t < 0.85 || t > 1.65) return;
        slide(this.map, this.pos, this.fx * 11.5 * dt, this.fz * 11.5 * dt);
        if (!this.ran && Math.hypot(this.kx - this.pos.x, this.kz - this.pos.z) < 1.7) { this.ran = true; this.hit(this.pos.x, this.pos.z); }
      },
    },
    roar: { track: ROAR, end: 2, open: 9, min: 99, max: 99, start: () => { this.circle(this.pos.x, this.pos.z, 3.6, 0.8, { spikes: true }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.circle(this.pos.x + Math.cos(a) * 5, this.pos.z + Math.sin(a) * 5, 1.1, 1.05, { spikes: true, quiet: i > 0 }); } } },
  };
  constructor(scene: THREE.Scene, haz: Hazards) { super(scene, haz); this.load('thorn_husk.glb', 3); }
  protected armor(rel: number, open: boolean) { return open ? 1.5 : rel < 1 ? 0.34 : 1; }
  protected hurt() { if (this.phase === 1 && this.hp < this.maxHp / 2) { this.phase = 2; this.haz.cancel(this); this.pos.y = 0; this.begin('roar'); this.onPhase(2); } }
}

// ---------------------------------------------------------------- west

const HEART_BONES: BoneMap = {
  sp: ['tripoSpine_0', 'bone_2'], ch: ['bone_3', 'bone_4', 'sp'], nk: ['tripoHead_0', 'tripoHead_1', 'ch'],
  la: ['bone_28', 'bone_29', 'ch'], lf: ['bone_29', 'bone_30', 'la'], ra: ['bone_44', 'bone_45', 'ch'], rf: ['bone_45', 'bone_46', 'ra'],
  lt: ['bone_61', 'bone_62'], ls: ['bone_62', 'bone_63', 'lt'], rt: ['bone_70', 'bone_71'], rs: ['bone_71', 'bone_72', 'rt'],
};

/** Three phases: claws and pounces; then roots and a whirl; then a shockwave that has to be jumped. */
export class BlightHeart extends Boss {
  readonly name = 'Blight Heart';
  readonly title = 'What the Grove Became';
  readonly intro = { track: UNFURL, end: 5, roar: 3.1 };
  protected maxHp = 32;
  protected radius = 1.3;
  private tendrils: { bone: THREE.Object3D; rest: THREE.Quaternion; seed: number }[] = [];
  private glow = new THREE.MeshBasicMaterial({ color: 0xd04dff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  private heart = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), this.glow);
  private e = new THREE.Euler(); private q = new THREE.Quaternion();
  protected moves: Record<string, Move> = {
    claws: { track: claws(0.7, 0.42), end: 2, open: 1.3, min: 0, max: 4.2, start: () => { this.aim(); this.sector(4.3, 1.05, 0.7); this.sector(4.3, 1.05, 1.12); }, tick: (t, dt) => { if (t > 0.55 && t < 1.12) slide(this.map, this.pos, this.fx * 2.4 * dt, this.fz * 2.4 * dt); } },
    pounce: { track: leap(0.7, 0.6), end: 2.4, open: 1.4, min: 4.5, max: 12, start: () => this.markLeap(2.5, 0.7, 0.6, 10), tick: (t) => this.flyLeap(t, 0.7, 0.6, 3.2) },
    whirl: { track: whirl(0.75, 1.65, 2), end: 2.7, open: 1.7, min: 0, max: 5, phase: 2, start: () => { for (const t of [0.95, 1.4]) this.circle(this.pos.x, this.pos.z, 3.9, t, { quiet: t > 1 }); } },
    roots: {
      track: plunge(0.8), end: 2.1, open: 1.2, min: 2.5, max: 13, phase: 2,
      start: () => {
        this.aim();
        const n = this.phase === 3 ? 7 : 5, a0 = Math.random() * 6.28;
        this.circle(this.kx, this.kz, 1.3, 1.05, { spikes: true });
        for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283, x = this.kx + Math.cos(a) * 2.9, z = this.kz + Math.sin(a) * 2.9; if (this.map.walkable(x, z)) this.circle(x, z, 1.15, 1.2 + (i % 2) * 0.2, { spikes: true, quiet: true }); }
      },
    },
    pulse: { track: burst(1.15), end: 2.5, open: 1.4, min: 0, max: 14, phase: 3, start: () => this.circle(this.pos.x, this.pos.z, 2.4, 1.15, { wave: 16 }) },
    roar: { track: ROAR, end: 2, open: 9, min: 99, max: 99, start: () => this.circle(this.pos.x, this.pos.z, 3.8, 0.8) },
  };

  constructor(scene: THREE.Scene, haz: Hazards) {
    super(scene, haz);
    this.tall = 3.4;
    this.load('blight_heart.glb', 4, HEART_BONES, (m) => {
      m.updateMatrixWorld(true);
      m.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) fixArmWeights(o as THREE.SkinnedMesh, m); });
    }, { roughnessMap: null, metalnessMap: null, roughness: 0.85, metalness: 0 });
  }
  protected adopt(rig: Rig) {
    for (let i = 11; i <= 26; i++) { const b = rig.bones[`bone_${i}`]; if (b) this.tendrils.push({ bone: b, rest: b.quaternion.clone(), seed: i * 1.7 }); }
    const chest = rig.bones.bone_3;
    // The bones are still in their bind pose here, so "in front of the chest" can be given in model space.
    if (chest) { rig.model.updateMatrixWorld(true); chest.add(this.heart); this.heart.position.set(0, 0.03, 0.06).applyQuaternion(chest.getWorldQuaternion(this.q).premultiply(rig.model.getWorldQuaternion(new THREE.Quaternion()).invert()).invert()); }
    super.adopt(rig);
  }
  protected hurt() {
    const ph = this.hp < this.maxHp / 3 ? 3 : this.hp < (this.maxHp * 2) / 3 ? 2 : 1;
    if (ph > this.phase) { this.phase = ph; this.haz.cancel(this); this.pos.y = 0; this.begin('roar'); this.onPhase(ph); }
  }
  protected look(dt: number) {
    super.look(dt);
    const open = this.state === 'stagger' || this.state === 'move', beat = Math.pow(Math.max(0, Math.sin(this.t * (this.phase === 3 ? 7 : 3.4))), 4);
    const g = this.state === 'intro' ? 0.35 + 0.65 * beat : (open ? 0.6 : 0.3) + 0.4 * beat;
    this.glow.opacity = Math.min(1, g); this.heart.scale.setScalar(1 + g * 0.8);
    const amp = 0.14 + 0.09 * this.phase + (this.state === 'intro' ? 0.15 : 0);
    for (const d of this.tendrils) d.bone.quaternion.copy(d.rest).multiply(this.q.setFromEuler(this.e.set(Math.sin(this.t * 3 + d.seed) * amp, 0, Math.cos(this.t * 2.3 + d.seed) * amp)));
  }
}

/** Tripo's auto-rig leaves claw vertices partly weighted to the root and hips, so they tear into streaks when an
 *  arm lifts. Past the shoulder keep only that arm's weights; near the body keep whichever side is stronger. */
function fixArmWeights(sm: THREE.SkinnedMesh, model: THREE.Object3D) {
  const bones = sm.skeleton.bones, si = sm.geometry.attributes.skinIndex, sw = sm.geometry.attributes.skinWeight, key = (n: string) => n.replace(/[^A-Za-z0-9_]/g, '');
  const byName = (n: string) => bones.findIndex((b) => key(b.name) === n);
  const chain = (lo: number, hi: number) => new Set(bones.map((b, i) => { const n = +b.name.replace(/\D/g, ''); return /^bone_\d+$/.test(key(b.name)) && n >= lo && n <= hi ? i : -1; }).filter((i) => i >= 0));
  const left = chain(27, 42), right = chain(43, 58);
  const far = new Set([...chain(8, 26), ...chain(59, 79), byName('tripoRoot'), byName('tripoHead_1'), byName('tripoHead_2'), byName('tripoHead_3')]);
  const seg = { L: ['bone_27', 'bone_28', 'bone_29', 'bone_30'].map(byName), R: ['bone_43', 'bone_44', 'bone_45', 'bone_46'].map(byName) };
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert(), v = new THREE.Vector3();
  for (let i = 0; i < si.count; i++) {
    sm.getVertexPosition(i, v);
    v.applyMatrix4(sm.matrixWorld).applyMatrix4(inv); // rest pose, model space
    const ax = Math.abs(v.x);
    if (ax < 0.3 && (ax < 0.22 || v.y < 0.36)) {
      let armW = 0, farW = 0;
      for (let c = 0; c < 4; c++) { const b = si.getComponent(i, c), w = sw.getComponent(i, c); if (left.has(b) || right.has(b)) armW += w; else if (far.has(b)) farW += w; }
      if (armW === 0 || farW === 0) continue;
      const dropArm = farW > armW;
      let keep = 0;
      for (let c = 0; c < 4; c++) { const b = si.getComponent(i, c), isArm = left.has(b) || right.has(b); if ((dropArm && isArm) || (!dropArm && far.has(b))) sw.setComponent(i, c, 0); else keep += sw.getComponent(i, c); }
      if (keep > 0) for (let c = 0; c < 4; c++) sw.setComponent(i, c, sw.getComponent(i, c) / keep);
      continue;
    }
    const set = v.x > 0 ? left : right;
    let keep = 0;
    for (let c = 0; c < 4; c++) { if (set.has(si.getComponent(i, c))) keep += sw.getComponent(i, c); else sw.setComponent(i, c, 0); }
    if (keep > 0.3) { for (let c = 0; c < 4; c++) sw.setComponent(i, c, sw.getComponent(i, c) / keep); continue; }
    const s = v.x > 0 ? seg.L : seg.R, b = s[ax < 0.2 ? 1 : ax < 0.3 ? 2 : 3];
    if (b < 0) continue;
    si.setXYZW(i, b, 0, 0, 0); sw.setXYZW(i, 1, 0, 0, 0);
  }
  si.needsUpdate = sw.needsUpdate = true;
}

// ---------------------------------------------------------------- east

/** A blight giant wearing pieces of the broken ring: boulders from afar, leaps and a stone maul up close. */
export class MirestoneWarden extends Boss {
  readonly name = 'Mirestone Warden';
  readonly title = 'Breaker of the Ring';
  readonly intro = { track: DROP_IN, end: 5.2, roar: 3.6 };
  protected maxHp = 22;
  protected ember: [number, number, number] = [0.06, 0.5, 0.46];
  protected speed = 1.9; protected radius = 1.25; protected stride = 0.6; protected cadence = 1.7;
  protected moves: Record<string, Move> = {
    maul: { track: smash(1), end: 2.3, open: 1.15, min: 0, max: 5, turn: [1.4, 0.5], start: () => {}, tick: (t, dt) => { if (t >= 0.5 && t - dt < 0.5) this.haz.add({ shape: 'line', x: this.pos.x, z: this.pos.z, yaw: this.facing, r: 5.6, w: 2.4, delay: 0.5, owner: this, hit: this.strike, boom: () => { for (let i = 0; i < 4; i++) this.haz.erupt(this.pos.x + this.fx * (2 + i), this.pos.z + this.fz * (2 + i), 0.9, 3, 0.8); this.onImpact(this.pos.x + this.fx * 3, this.pos.z + this.fz * 3, true); } }); } },
    sweep: { track: sweep(0.9), end: 1.9, open: 1.1, min: 0, max: 4.4, start: () => { this.aim(); this.sector(4.7, 1.5, 0.9); } },
    quake: { track: leap(0.75, 0.75), end: 2.7, open: 1.6, min: 4, max: 13, start: () => this.markLeap(2.8, 0.75, 0.75, 10, 9), tick: (t) => this.flyLeap(t, 0.75, 0.75, 4.5) },
    boulder: { track: hurl(0.9), end: 2, open: 1.1, min: 6, max: 18, start: () => { this.aim(); const n = this.phase > 1 ? 2 : 1; for (let i = 0; i < n; i++) { const x = this.kx + (i ? 2.4 : 0), z = this.kz + (i ? 1.2 : 0); this.haz.throwRock(this.pos.x + this.fx, 3.4, this.pos.z + this.fz, x, z, 0.9 + i * 0.12, 0.75); this.circle(x, z, 1.8, 1.65 + i * 0.12, { quiet: true }); } } },
    roar: { track: ROAR, end: 2, open: 9, min: 99, max: 99, start: () => this.circle(this.pos.x, this.pos.z, 3.4, 0.8, { wave: 12 }) },
  };

  constructor(scene: THREE.Scene, haz: Hazards) {
    super(scene, haz);
    this.tall = 3.3;
    onSlime(() => {
      const a = getSlime()!, mat = slimeMaterial(a, 0x2a8a86, 0x7fb8b0);
      const rig = slimeBody(mat, 2.05);
      if (!rig) return;
      this.mats.push(mat);
      this.obj.add(rig.model);
      rig.model.traverse((o) => { o.frustumCulled = false; });
      this.wear(rig);
      this.adopt(rig);
    });
  }
  /** River stone grown onto it: fitted plates on shoulders, spine and arms, and a maul made from the broken ring. */
  private wear(rig: Rig) {
    const B = rig.bones, obj = this.obj, at = (n: string) => B[n].getWorldPosition(new THREE.Vector3());
    const stone = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x93a39b, flatShading: true }), rune = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2fc4b4).multiplyScalar(1.3) });
    const wood = new THREE.MeshStandardMaterial({ color: 0x3d2f22, roughness: 1, flatShading: true }), cord = new THREE.MeshStandardMaterial({ color: 0x7a6746, roughness: 1 });
    const rock = (sx: number, sy: number, sz: number) => { const m = new THREE.Mesh(stoneGeometry(new THREE.IcosahedronGeometry(0.5, 2).scale(sx, sy, sz), 0.16, 2.6, 0.85), stone); m.castShadow = true; return m; };
    const put = (bone: string, o: THREE.Object3D, x: number, y: number, z: number, rx = 0, rz = 0) => {
      if (!B[bone]) return;
      obj.updateMatrixWorld(true);
      o.position.copy(at(bone)).sub(obj.position).add(new THREE.Vector3(x, y, z)); o.rotation.set(rx, 0, rz);
      obj.add(o); o.updateMatrixWorld(true); B[bone].attach(o);
    };
    obj.updateMatrixWorld(true);
    const L = Math.sign(at('LeftArm').x - obj.position.x) || 1;
    put('LeftArm', rock(0.62, 0.42, 0.6), L * 0.07, 0.1, 0, 0, L * -0.5); put('RightArm', rock(0.78, 0.52, 0.74), -L * 0.08, 0.12, 0, 0, L * 0.5);
    put('RightArm', rock(0.5, 0.3, 0.52), -L * 0.2, -0.08, 0, 0, L * 0.8);
    put('Spine2', rock(0.6, 0.62, 0.34), 0, 0.02, -0.26, -0.4); put('Spine1', rock(0.46, 0.46, 0.28), 0, 0, -0.24, -0.2);
    /** A stone sleeve lying along a forearm. */
    const sleeve = (side: string, r: number) => {
      const a = at(side + 'ForeArm'), b = at(side + 'Hand'), m = rock(r * 2, a.distanceTo(b) * 0.95, r * 2);
      m.position.copy(a).lerp(b, 0.48).sub(obj.position); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); obj.add(m); m.updateMatrixWorld(true); B[side + 'Hand'].parent!.attach(m);
    };
    sleeve('Right', 0.155); sleeve('Left', 0.13);

    // The grip. The rig never moves wrists or fingers, so they are set once: the wrist turns until the knuckles line up
    // with an upright haft, then every finger closes round it.
    const spin = (bone: THREE.Object3D, axis: THREE.Vector3, a: number) => { // about a world axis
      const q = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis.clone().applyQuaternion(q), a)); obj.updateMatrixWorld(true);
    };
    const frame = () => { const h = at('RightHand'), f = at('RightHandMiddle1').sub(h).normalize(), k = at('RightHandIndex1').sub(at('RightHandPinky1')); k.addScaledVector(f, -k.dot(f)).normalize(); return { h, f, k }; };
    {
      const { f, k } = frame(), want = new THREE.Vector3(-L * 0.3, 1, 0.1); want.addScaledVector(f, -want.dot(f)).normalize();
      spin(B.RightHand, f, Math.atan2(new THREE.Vector3().crossVectors(k, want).dot(f), k.dot(want)));
    }
    const { h, f, k } = frame(), n = new THREE.Vector3().crossVectors(f, k).normalize(); // out of the palm, or the back of the hand:
    if (at('RightHandThumb4').sub(h).dot(n) < 0) n.negate(); // the thumb knows which
    const curl = Math.sign(new THREE.Vector3().crossVectors(k, f).dot(n)) || 1;
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) for (const [i, a] of [[1, 1.15], [2, 1.45], [3, 0.95]]) { const b = B[`RightHand${finger}${i}`]; if (b) spin(b, k, curl * a); }
    for (const [i, a] of [[1, 0.35], [2, 0.6], [3, 0.6]]) { const b = B[`RightHandThumb${i}`]; if (b) spin(b, k, curl * a); }

    // The maul, built along +y with the grip at its origin.
    const maul = new THREE.Group(), haft = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.07, 2.5, 8, 6).translate(0, 0.6, 0), wood), p = haft.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 2.6) * 0.018); p.setZ(i, p.getZ(i) + Math.cos(y * 3.1) * 0.014); }
    haft.geometry.computeVertexNormals(); haft.castShadow = true; maul.add(haft);
    const wrap = (y: number, r: number, t = 0.02) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 5, 14).rotateX(Math.PI / 2 + 0.12), cord); m.position.y = y; maul.add(m); };
    for (let i = 0; i < 9; i++) wrap(-0.2 + i * 0.05, 0.068); // under the hand
    for (let i = 0; i < 5; i++) wrap(1.2 + i * 0.045, 0.068, 0.024);
    const cap = rock(0.2, 0.2, 0.2); cap.position.y = -0.66; maul.add(cap);
    // Its head: a length of the old ring, broken at both ends, the carving still lit.
    const head = new THREE.Group(), block = new THREE.Mesh(stoneGeometry(new THREE.BoxGeometry(1.25, 0.66, 0.66, 7, 4, 4), 0.085, 2.4, 0.85), stone); block.castShadow = true; head.add(block);
    for (const s of [-1, 1]) { const c = rock(0.42, 0.74, 0.74); c.position.x = s * 0.56; c.rotation.x = s * 0.5; head.add(c); }
    for (const x of [-0.2, 0.2]) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.04, 5, 4).rotateZ(Math.PI / 4).rotateY(Math.PI / 2), cord); m.position.x = x; head.add(m); }
    for (const s of [-1, 1]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 4, 18), rune), bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.42, 0.02), rune); ring.position.z = bar.position.z = s * 0.385; head.add(ring, bar); }
    head.position.y = 1.66; head.rotation.y = Math.PI / 2; maul.add(head); // the blunt end leads the swing
    // Through the closed hand, leaning past the knuckles, so the head meets the ground at the end of a blow.
    const up = k.clone().addScaledVector(f, 0.55).normalize();
    maul.position.copy(h).lerp(at('RightHandMiddle1'), 0.86).addScaledVector(n, 0.075).sub(obj.position);
    maul.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, f).normalize(), up, new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(up, f).normalize(), up).normalize()));
    obj.add(maul); maul.updateMatrixWorld(true); B.RightHand.attach(maul);
  }
  protected armor(_rel: number, open: boolean) { return open ? 1.6 : 0.8; }
  protected hurt() { if (this.phase === 1 && this.hp < this.maxHp / 2) { this.phase = 2; this.haz.cancel(this); this.pos.y = 0; this.begin('roar'); this.onPhase(2); } }
  pose(t: number, dt: number) {
    super.pose(t, dt);
    this.pos.y = t < 1.05 ? 22 * (1 - (t / 1.05) ** 2) : 0;
    if (this.rig && t < 1.05) this.rig.want[HOP] = 0;
  }
}
