import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { chasm, rootGeometry } from './chasm';
import { NOISE_GLSL, surface, useNoise } from './forest';
import { groundY } from './map';
import type { Hazards } from './hazards';
import type { Knight } from './knight';
import { SKY_ENV, toStandard } from './pbr';
import { Rig, pose, sample, type Pose, type PoseDef, type Track } from './rig';

/*
 * Hollowroot, the last fight. What is left of the Blight Core runs into the Ancient Tree, the ground opens round it, and
 * the two climb out as one: a giant seen from the waist up, over a ring of land it cannot leave. Wren cannot reach its
 * body. She cuts the roots that hold it up; it slumps, its heart falls from its ribs, and she has until it wakes.
 */
export const RING = { in: 12.3, out: 21.4 };
const SCALE = 34, HIP = 0.458 * SCALE, HEART_R = 14;
const ROUNDS = [3, 4, 4], ROOT_R = 16.6, ROOT_HP = 4, SEGMENT = 12, OPEN_TIME = 9.5;

type State = 'off' | 'rise' | 'roots' | 'fall' | 'open' | 'wake' | 'beaten';
export interface Blow { x: number; y: number; z: number; what: 'root' | 'heart'; dead: boolean }
export interface ColossusHooks { impact(x: number, z: number, big: boolean): void; hurt(x: number, z: number): void; warn(): void; roar(): void; say(line: string): void; burst(x: number, y: number, z: number): void; beaten(): void }
interface Root { obj: THREE.Group; tube: THREE.Mesh; bulb: THREE.Mesh; x: number; z: number; hp: number; up: number; cd: number; lash: number; hurt: number; seed: number }
interface Attack { track: Track; end: number; round: number; start(): void; tick?(t: number, dt: number): void }

// ---- poses: the legs never move (they are under the land) ----
type V = [number, number, number];
const mir = (v: V): V => [-v[0], v[1], v[2]];
const both = (a: V, f: V): PoseDef => ({ la: a, lf: f, ra: mir(a), rf: mir(f) });
const body = (sp: number, ch: number, nk: number): PoseDef => ({ sp: [0, 1, sp], ch: [0, 1, ch], nk: [0, 1, nk] });
const LEGS: PoseDef = { lt: [0.22, -1, 0.1], ls: [0.1, -1, -0.08], rt: [-0.22, -1, 0.02], rs: [-0.1, -1, -0.1] };
const P = (...d: PoseDef[]) => pose(LEGS, ...d);
const LOOM = P(body(0.2, 0.42, 0.75), both([0.75, -0.65, 0.5], [0.05, -0.45, 1]));
const ROARING = P(body(-0.1, -0.35, 0.1), both([1, 0.25, 0.1], [0.75, 0.9, 0.3]));
const GATHER = P(body(0.5, 0.7, 0.8), both([0.6, -0.5, 0.8], [-0.2, -0.2, 1]));
const UPR = P(body(0.05, 0, 0.6), { ra: [-0.45, 1, 0], rf: [-0.1, 1, 0.25], la: [0.8, -0.6, 0.4], lf: [0.1, -0.5, 1], tw: -0.35 });
const UPL = P(body(0.05, 0, 0.6), { la: [0.45, 1, 0], lf: [0.1, 1, 0.25], ra: [-0.8, -0.6, 0.4], rf: [-0.1, -0.5, 1], tw: 0.35 });
const DOWNR = P(body(0.62, 0.8, 0.5), { ra: [-0.1, -0.35, 1], rf: [0.12, -0.75, 1], la: [0.9, -0.5, 0.1], lf: [0.4, -0.6, 0.6], tw: 0.3 });
const DOWNL = P(body(0.62, 0.8, 0.5), { la: [0.1, -0.35, 1], lf: [-0.12, -0.75, 1], ra: [-0.9, -0.5, 0.1], rf: [-0.4, -0.6, 0.6], tw: -0.3 });
const UPB = P(body(-0.2, -0.3, 0.5), both([0.4, 1, -0.1], [0, 1, 0.1]));
const DOWNB = P(body(0.75, 0.85, 0.5), both([0.25, -0.4, 1], [0, -0.8, 1]));
const WIDER = P(body(0.45, 0.5, 0.6), { ra: [-1, -0.3, 0.1], rf: [-1, -0.5, 0.35], la: [0.8, -0.4, 0.5], lf: [0.2, -0.3, 1], tw: -1 });
const SWEPT = P(body(0.5, 0.6, 0.6), { ra: [0.35, -0.4, 1], rf: [0.8, -0.35, 0.7], la: [0.9, -0.3, -0.1], lf: [0.7, -0.5, 0.2], tw: 1 });
const GAZE = P(body(0.35, 0.55, 1), both([0.9, -0.45, 0.35], [0.3, -0.6, 0.8]));
const SLUMPED = P(body(0.85, 1.15, 1.3), both([0.7, -0.75, 0.7], [0.25, -0.85, 0.55]));
const PIERCED = P(body(-0.35, -0.5, -0.9), both([1, -0.15, -0.15], [0.9, 0.3, -0.1]));
const blow = (up: Pose, down: Pose, w: number): Track => [[0, LOOM, 'out'], [w * 0.7, up, 'out'], [w * 0.88, up, 'io'], [w, down, 'in'], [w + 0.7, down, 'io'], [w + 1.4, LOOM, 'io']];
const UP = new THREE.Vector3(0, 1, 0), FENCE = 46;

export class Colossus {
  readonly name = 'Hollowroot';
  readonly title = 'The Tree That Forgot the Sun';
  readonly maxHp = SEGMENT * 3;
  state: State = 'off'; round = 0; hp = SEGMENT * 3;
  /** Light breaking out of it, and how much of it has gone to motes (0..1). */
  readonly light = { value: 0 }; readonly gone = { value: 0 };
  private heat = { value: 1 }; private clock = { value: 0 };
  private rise = 0; private split = 0; private opening = false; private rising = false;
  private obj = new THREE.Group(); private rig: Rig | null = null; private asked = false;
  private pit = chasm(); private fence: THREE.InstancedMesh; private fenceUp = 0;
  private roots: Root[] = [];
  private heartObj = new THREE.Group(); private heartMat: THREE.MeshStandardMaterial; private cords: THREE.Mesh[] = []; private drop = 0; private throb = 0;
  private beam: THREE.Mesh; private beamMat: THREE.ShaderMaterial; private spot = new THREE.Vector3(); private beamOn = false;
  private goo: THREE.Mesh; private gooT = -1; private gooAt = new THREE.Vector3();
  private facing = 0; private t = 0; private st = 0; private rest = 0; private cur: Attack | null = null; private last = ''; private was = 0; private swept = false; private burnT = 0;
  private k: Knight | null = null; private chest = new THREE.Vector3(); private v = new THREE.Vector3(); private w = new THREE.Vector3();
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  private script: Track | null = null; private ot = 0;

  constructor(scene: THREE.Scene, private haz: Hazards, private on: ColossusHooks) {
    scene.add(this.obj, this.pit.mesh); this.obj.visible = false;
    const bark = surface('bark'), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc040ff).multiplyScalar(1.7) }), bulb = new THREE.IcosahedronGeometry(0.62, 2);
    for (let i = 0; i < 4; i++) {
      const obj = new THREE.Group(), tube = new THREE.Mesh(rootGeometry(6.2 + i * 0.5, 0.85, 1, i * 1.7), bark), b = new THREE.Mesh(bulb, glow);
      tube.castShadow = true; b.position.set(0, 1.5, 0.75); obj.add(tube, b); obj.visible = false; scene.add(obj);
      this.roots.push({ obj, tube, bulb: b, x: 0, z: 0, hp: 0, up: 0, cd: 0, lash: 9, hurt: 0, seed: i * 2.3 });
    }
    // The fence: hooked roots shoulder to shoulder, leaning in over the ring.
    this.fence = new THREE.InstancedMesh(rootGeometry(4.6, 0.7, 1.1, 4), bark, FENCE); this.fence.visible = false; this.fence.frustumCulled = false; scene.add(this.fence);
    this.heartMat = new THREE.MeshStandardMaterial({ color: 0x5a1080, emissive: 0xd040ff, emissiveIntensity: 1.5, roughness: 0.2, flatShading: true });
    this.heartObj.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1).scale(1, 1.25, 1), this.heartMat));
    const shard = new THREE.ConeGeometry(0.26, 1.3, 5);
    for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(shard, this.heartMat), a = i * 1.05; s.position.set(Math.cos(a) * 0.95, Math.sin(i * 2.1) * 0.8, Math.sin(a) * 0.95); s.quaternion.setFromUnitVectors(UP, s.position.clone().normalize()); this.heartObj.add(s); }
    this.heartObj.visible = false; scene.add(this.heartObj);
    const cord = new THREE.CylinderGeometry(0.1, 0.22, 1, 6).translate(0, 0.5, 0), cm = new THREE.MeshStandardMaterial({ color: 0x2a0f38, emissive: 0x7a1fb0, emissiveIntensity: 0.5, roughness: 0.4 });
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(cord, cm); c.visible = false; scene.add(c); this.cords.push(c); }
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uA: { value: 0 }, uT: this.clock },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 q = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: 'varying vec2 vUv; varying vec3 vN, vV; uniform float uA, uT; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.0), s = 0.75 + 0.25 * sin(vUv.y * 50.0 + uT * 40.0); gl_FragColor = vec4((vec3(0.65, 0.12, 1.0) + vec3(1.0, 0.8, 1.0) * pow(f, 3.0)) * f * s * uA, 1.0); }',
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.3, 1, 14, 1, true).translate(0, 0.5, 0), this.beamMat); this.beam.visible = false; this.beam.frustumCulled = false; scene.add(this.beam);
    this.goo = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshStandardMaterial({ color: 0x3a1a58, emissive: 0x3a1060, emissiveIntensity: 0.35, roughness: 0.08, envMap: SKY_ENV.tex, envMapIntensity: 1.2 })); this.goo.visible = false; scene.add(this.goo);
  }

  /** Fetches the model; asked for when the last beacon is lit, so it is there in time. */
  load() {
    if (this.asked) return;
    this.asked = true;
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/colossus.glb`, (g) => {
      g.scene.scale.setScalar(SCALE);
      g.scene.traverse((o) => {
        const k = o as THREE.SkinnedMesh; if (!k.isMesh) return;
        k.castShadow = true; k.frustumCulled = false;
        const m = toStandard(k.material as THREE.Material, { emissive: 0x000000 }); k.material = m; this.wire(m);
      });
      this.obj.add(g.scene); this.rig = new Rig(g.scene); this.rig.want.set(LOOM); this.rig.update(0, Infinity);
    }, undefined, () => { this.asked = false; });
  }
  /** Its violet burns with `heat`; `light` breaks through the cracks in gold; `gone` eats it away. */
  private wire(m: THREE.MeshStandardMaterial) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uHeat: this.heat, uClock: this.clock, uLight: this.light, uGone: this.gone }); useNoise(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uHeat, uClock, uLight, uGone; ${NOISE_GLSL}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float vi = smoothstep(0.05, 0.32, min(diffuseColor.r, diffuseColor.b) - diffuseColor.g * 1.15), n = dFbm(vMapUv * 9.0);
            totalEmissiveRadiance += (diffuseColor.rgb * 1.5 + vec3(0.25, 0.03, 0.42)) * vi * uHeat;
            if (uLight > 0.01) { float c1 = abs(dFbm(vMapUv * 17.0) - 0.5), c2 = abs(dFbm(vMapUv * 31.0 + 5.0) - 0.5), cr = 1.0 - smoothstep(0.0, 0.012 + uLight * 0.02, min(c1, c2 * 1.4)); totalEmissiveRadiance += vec3(2.6, 1.45, 0.42) * cr * min(1.0, uLight * 1.8) + diffuseColor.rgb * vec3(1.2, 0.7, 0.25) * uLight; }
            if (uGone > 0.001) { float e = n * 0.8 + 0.1 - uGone; if (e < 0.0) discard; totalEmissiveRadiance += vec3(2.2, 1.6, 0.6) * smoothstep(0.07, 0.0, e); } }`);
    };
    m.customProgramCacheKey = () => 'colossus';
  }

  get active() { return this.state !== 'off'; }
  get ready() { return !!this.rig; }
  get fighting() { return this.state === 'roots' || this.state === 'fall' || this.state === 'open' || this.state === 'wake'; }
  get left() { return this.roots.filter((r) => r.hp > 0).length; }
  get heart() { return this.heartObj.position; }
  get yaw() { return this.facing; }
  objective() { return this.state === 'open' || this.state === 'fall' ? 'Its heart is bare. Strike!' : this.state === 'roots' ? `Cut the roots that hold it up (${this.left} left)` : 'Survive Hollowroot'; }

  // ---- played by the scenes ----
  melt(x: number, z: number) { this.load(); this.state = 'rise'; this.gooT = 0; this.gooAt.set(x, 0, z); this.goo.visible = true; }
  openGround() { this.opening = true; this.pit.mesh.visible = true; }
  climb(kx: number, kz: number) { this.facing = Math.atan2(kx, kz); this.rising = this.obj.visible = true; this.act([[0, GATHER, 'io'], [2.2, LOOM, 'io'], [3, LOOM, 'io']]); }
  private act(track: Track | null) { this.script = track; this.ot = 0; }
  shout() { this.act([[0, LOOM, 'out'], [0.4, GATHER, 'out'], [0.85, ROARING, 'in'], [2.6, ROARING, 'io']]); this.on.roar(); }
  begin() {
    this.load(); this.state = 'wake'; this.st = 1.2; this.round = 0; this.hp = this.maxHp; this.rise = this.split = 1; this.opening = this.rising = false; this.gooT = -1; this.goo.visible = false;
    this.obj.visible = this.pit.mesh.visible = this.fence.visible = true; this.light.value = this.gone.value = 0; this.act(null); this.rest = 1.4; this.cur = null; this.last = '';
  }
  /** The light gets out. */
  shine(dt: number, to: number) { this.light.value += (to - this.light.value) * Math.min(1, dt * 1.6); }
  closeGround(dt: number) { this.opening = false; this.split = Math.max(0, this.split - dt * 0.55); }
  clear() {
    this.state = 'off';
    for (const o of [this.obj, this.pit.mesh, this.fence, this.heartObj, this.beam, this.goo, ...this.cords]) o.visible = false;
    for (const r of this.roots) { r.hp = r.up = 0; r.obj.visible = false; }
    this.rise = this.split = this.fenceUp = this.drop = 0; this.beamOn = this.opening = this.rising = false; this.gooT = -1; this.light.value = this.gone.value = 0; this.script = null; this.cur = null; this.haz.cancel(this);
  }

  // ---- the fight ----
  private get kx() { return this.k!.pos.x; }
  private get kz() { return this.k!.pos.z; }
  private hit = (x: number, z: number) => this.on.hurt(x, z);
  private slam(x: number, z: number, r: number, delay: number, wave: number) {
    this.haz.add({ shape: 'circle', x, z, r, delay, owner: this, hit: this.hit, boom: () => { this.on.impact(x, z, true); if (wave) this.haz.wave(x, z, wave, this.hit); } });
  }
  private attacks: Record<string, Attack> = {
    fist: { // the great blow, where she stands
      track: blow(UPR, DOWNR, 1.35), end: 2.8, round: 0,
      start: () => { const R = Math.random() < 0.5; this.attacks.fist.track = blow(R ? UPR : UPL, R ? DOWNR : DOWNL, 1.35); this.slam(this.kx, this.kz, 4.2, 1.35, 0); },
    },
    both: { track: blow(UPB, DOWNB, 1.5), end: 3, round: 1, start: () => { const a = this.facing; this.slam(Math.sin(a) * 15.5, Math.cos(a) * 15.5, 5, 1.5, 17); } },
    sweep: { // its whole arm along the ring: jump
      track: [[0, LOOM, 'out'], [0.95, WIDER, 'out'], [1.15, WIDER, 'io'], [1.8, SWEPT, 'io'], [2.2, SWEPT, 'io'], [3, LOOM, 'io']], end: 3, round: 0,
      start: () => { this.swept = false; this.was = -1.1; this.haz.add({ shape: 'sector', x: 0, z: 0, yaw: this.facing, r: RING.out + 0.6, half: 1.1, delay: 1.25, owner: this, hit: null }); this.on.say('Jump the arm!'); },
      tick: (t) => {
        if (t < 1.15 || t > 1.85) return;
        const a = -1.1 + ((t - 1.15) / 0.7) * 2.2, at = this.facing + a;
        for (let r = 13; r < 22; r += 4) this.on.impact(Math.sin(at) * r, Math.cos(at) * r, false);
        const me = Math.atan2(this.kx, this.kz) - this.facing, rel = Math.atan2(Math.sin(me), Math.cos(me));
        if (!this.swept && rel > this.was - 0.06 && rel <= a + 0.06) { this.swept = true; if (!this.k!.airborne) this.on.hurt(0, 0); }
        this.was = a;
      },
    },
    spikes: { // small and many: thorns that follow her feet
      track: blow(UPL, DOWNL, 0.9), end: 3, round: 0, start: () => {},
      tick: (t, dt) => {
        if (t < 0.8 || t > 2.7 || Math.floor(t / 0.34) === Math.floor((t - dt) / 0.34)) return;
        const x = this.kx, z = this.kz; this.haz.add({ shape: 'circle', x, z, r: 1.5, delay: 0.75, spikes: true, owner: this, hit: this.hit, boom: () => this.on.impact(x, z, false) });
      },
    },
    rain: { // what is left of the crown comes down
      track: [[0, LOOM, 'out'], [0.8, UPB, 'out'], [2, UPB, 'io'], [2.8, LOOM, 'io']], end: 2.9, round: 1,
      start: () => {
        const a0 = Math.atan2(this.kx, this.kz);
        for (let i = 0; i < 6; i++) {
          const a = a0 + (i ? (i % 2 ? 1 : -1) * (0.14 + i * 0.07) : 0), r = i ? RING.in + 1 + Math.random() * 7 : Math.hypot(this.kx, this.kz), x = Math.sin(a) * r, z = Math.cos(a) * r, w = 0.6 + i * 0.17;
          this.haz.throwRock(x * 0.5, 17, z * 0.5, x, z, w, 0.8); this.haz.add({ shape: 'circle', x, z, r: 1.9, delay: w + 0.8, owner: this, hit: this.hit, boom: () => this.on.impact(x, z, false) });
        }
      },
    },
    gaze: { // a line of light from its ribs that hunts her; she must run
      track: [[0, LOOM, 'out'], [0.9, GAZE, 'out'], [3.3, GAZE, 'io'], [3.9, LOOM, 'io']], end: 4, round: 1,
      start: () => { const a = Math.atan2(this.kx, this.kz) + (Math.random() < 0.5 ? 0.42 : -0.42); this.spot.set(Math.sin(a) * 17, 0, Math.cos(a) * 17); this.burnT = 0; this.haz.add({ shape: 'circle', x: this.spot.x, z: this.spot.z, r: 1.8, delay: 1, owner: this, hit: null }); },
      tick: (t, dt) => {
        this.beamOn = t > 1 && t < 3.2; if (!this.beamOn) return;
        this.burnT -= dt;
        const dx = this.kx - this.spot.x, dz = this.kz - this.spot.z, d = Math.hypot(dx, dz) || 1, v = Math.min(d, (5.4 + this.round * 0.5) * dt);
        this.spot.x += (dx / d) * v; this.spot.z += (dz / d) * v;
        if (Math.floor(t * 10) !== Math.floor((t - dt) * 10)) this.on.impact(this.spot.x, this.spot.z, false);
        if (d < 1.5 && this.burnT <= 0) { this.burnT = 0.9; this.on.hurt(this.spot.x, this.spot.z); }
      },
    },
  };
  /** Throws up this round's roots, fanned out on Wren's side of the ring. */
  private grow() {
    const n = ROUNDS[Math.min(2, this.round)];
    this.roots.forEach((r, i) => {
      if (i >= n) { r.hp = 0; return; }
      const a = this.facing + (i - (n - 1) / 2) * 0.62;
      r.x = Math.sin(a) * ROOT_R; r.z = Math.cos(a) * ROOT_R; r.hp = ROOT_HP + this.round; r.up = 0.001; r.cd = 2.5 + i * 1.1; r.lash = 9;
      r.obj.position.set(r.x, groundY(r.x, r.z), r.z); r.obj.rotation.set(0, a, 0); r.obj.visible = true;
      this.on.impact(r.x, r.z, i === 0);
    });
  }

  /** Her blow against whatever of it can be reached. */
  slash(x: number, z: number, f: number, range: number, half: number, power: number): Blow[] {
    const out: Blow[] = [];
    if (!this.fighting) return out;
    const reach = (tx: number, tz: number, r: number) => { const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz) - f; return d < range + r && (d < r + 0.8 || Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < half); };
    for (const r of this.roots) {
      if (r.hp <= 0 || r.up < 0.6 || !reach(r.x, r.z, 1)) continue;
      r.hp -= power; r.hurt = 0.18;
      const dead = r.hp <= 0; out.push({ x: r.x, y: 1.6, z: r.z, what: 'root', dead });
      if (dead) { this.on.burst(r.x, 1.6, r.z); if (!this.left) { this.haz.cancel(this); this.cur = null; this.beamOn = false; this.state = 'fall'; this.st = 0; this.on.say('It falls! Strike the heart!'); } }
    }
    const h = this.heartObj.position;
    if (this.state === 'open' && reach(h.x, h.z, 1.8)) {
      const floor = this.maxHp - SEGMENT * (this.round + 1);
      this.hp = Math.max(floor, this.hp - power); this.throb = 1;
      out.push({ x: h.x, y: 1.9, z: h.z, what: 'heart', dead: this.hp <= 0 });
      if (this.hp <= 0) { this.state = 'beaten'; this.st = 0; this.haz.cancel(this); this.on.beaten(); } else if (this.hp <= floor) { this.round++; this.rouse('Hollowroot wakes in a rage!'); }
    }
    return out;
  }
  private rouse(line: string) { this.state = 'wake'; this.st = 0; this.on.roar(); this.on.say(line); this.haz.wave(0, 0, RING.out + 1, this.hit); }
  /** What the lock-on may take hold of. */
  marks(add: (ref: object, x: number, y: number, z: number, r: number) => void) {
    for (const r of this.roots) if (r.hp > 0 && r.up > 0.6) add(r, r.x, 1.6, r.z, 0.9);
    if (this.state === 'open') add(this.heartObj, this.heartObj.position.x, 1.9, this.heartObj.position.z, 1.5);
  }

  /** The fight itself; only runs while Wren is free to move. */
  update(dt: number, k: Knight) {
    this.k = k;
    if (!this.fighting) return;
    this.st += dt;
    const p = k.pos, d = Math.hypot(p.x, p.z) || 1, lim = Math.min(RING.out, Math.max(RING.in, d));
    if (lim !== d) { p.x *= lim / d; p.z *= lim / d; } // the pit on one side, the fence on the other
    for (const r of this.roots) { // each root lashes out by itself
      if (r.hp <= 0) continue;
      r.lash += dt; r.cd -= dt;
      const rd = Math.hypot(p.x - r.x, p.z - r.z) || 1;
      if (rd < 1.3) { p.x += ((p.x - r.x) / rd) * (1.3 - rd); p.z += ((p.z - r.z) / rd) * (1.3 - rd); }
      if (this.state !== 'roots' || r.cd > 0 || rd > 6.5 || r.up < 0.98) continue;
      r.cd = 4.2 + Math.random() * 1.6; r.lash = 0;
      const x = p.x, z = p.z, yaw = Math.atan2(x - r.x, z - r.z); r.obj.rotation.y = yaw;
      this.haz.add({ shape: 'line', x: r.x, z: r.z, yaw, r: Math.min(6.4, rd + 1.4), w: 1.5, delay: 0.85, owner: this, hit: this.hit, boom: () => this.on.impact(x, z, false) });
    }
    const want = Math.atan2(p.x, p.z), turn = Math.atan2(Math.sin(want - this.facing), Math.cos(want - this.facing));
    if (this.state === 'wake') { if (this.st > 2.2) { this.state = 'roots'; this.st = 0; this.rest = 1.2; this.facing = want; this.grow(); } return; }
    if (this.state === 'fall') { if (this.st > 1.3) { this.state = 'open'; this.st = 0; this.on.impact(this.heartObj.position.x, this.heartObj.position.z, true); } return; }
    if (this.state === 'open') { if (this.st > OPEN_TIME) this.rouse('Hollowroot wakes. Cut the roots again!'); return; }
    if (!this.cur) {
      this.facing += turn * Math.min(1, dt * 1.6);
      if ((this.rest -= dt) > 0) return;
      const can = Object.entries(this.attacks).filter(([n, a]) => a.round <= this.round && n !== this.last), [n, a] = can[(Math.random() * can.length) | 0];
      this.last = n; this.cur = a; this.st = 0; this.facing += turn * 0.8; this.on.warn(); a.start();
      return;
    }
    this.cur.tick?.(this.st, dt);
    if (this.st >= this.cur.end) { this.cur = null; this.beamOn = false; this.rest = [1.1, 0.75, 0.45][Math.min(2, this.round)]; }
  }

  /** How it looks this frame; runs in the scenes too. */
  look(dt: number) {
    if (!this.active) return;
    this.t += dt; this.clock.value = this.t; this.ot += dt;
    if (this.opening) this.split = Math.min(1, this.split + dt * 0.42);
    if (this.rising) this.rise = Math.min(1, this.rise + dt * 0.36);
    this.pit.u.uOpen.value = this.split * this.split * (3 - 2 * this.split); this.pit.u.uT.value = this.t;
    if (this.gooT >= 0) this.run(dt);
    const R = this.rig, e = 1 - (1 - this.rise) ** 2;
    this.obj.position.y = -HIP - 1.2 - (1 - e) * 22; this.obj.rotation.y = this.facing;
    if (R) {
      let rate = 5;
      if (this.script) { sample(this.script, this.ot, R.want); rate = 9; }
      else if (this.state === 'beaten') { R.want.set(PIERCED); rate = 3; }
      else if (this.state === 'fall' || this.state === 'open') { R.want.set(SLUMPED); R.want[2] += Math.sin(this.t * 1.3) * 0.04; }
      else if (this.state === 'wake') R.want.set(this.st < 1.7 ? ROARING : LOOM);
      else if (this.cur) { sample(this.cur.track, this.st, R.want); rate = 14; }
      else { R.want.set(LOOM); R.want[2] += Math.sin(this.t * 1.1) * 0.05; R.want[33] = Math.sin(this.t * 0.6) * 0.1; }
      R.update(dt, rate);
      this.obj.updateMatrixWorld(true); (R.bones.Spine2 ?? this.obj).getWorldPosition(this.chest);
    }
    this.heat.value += ((this.state === 'open' ? 0.5 : this.cur ? 2 : 1.2 + Math.sin(this.t * 2.2) * 0.25) - this.heat.value) * Math.min(1, dt * 4);
    if (this.fence.visible) this.lean(dt);
    for (const r of this.roots) if (r.obj.visible) this.sway(r, dt);
    this.beat(dt);
    const A = this.beamMat.uniforms.uA; A.value += ((this.beamOn ? 1.2 : 0) - A.value) * Math.min(1, dt * 12); this.beam.visible = A.value > 0.02;
    if (this.beam.visible) { this.beam.position.set(this.spot.x, 0.1, this.spot.z); this.w.copy(this.chest).sub(this.beam.position); const l = this.w.length() || 1; this.beam.scale.set(1.3, l, 1.3); this.beam.quaternion.setFromUnitVectors(UP, this.w.divideScalar(l)); }
  }
  /** The Core runs to the tree and up it. */
  private run(dt: number) {
    const c01 = (v: number) => Math.min(1, Math.max(0, v));
    this.gooT += dt;
    const a = c01(this.gooT / 1.6), b = c01((this.gooT - 1.5) / 1.5), c = c01((this.gooT - 2.8) / 1.6), e = b * b * (3 - 2 * b), gone = 1 - c01((this.gooT - 4.9) / 0.9), w = (1.5 + a * 1.5) * (1 - c * 0.3) * gone + 0.01, wob = 1 + Math.sin(this.t * 9) * 0.05;
    this.goo.position.set(this.gooAt.x * (1 - e), 0.1 + c * 8, this.gooAt.z * (1 - e));
    this.goo.scale.set(w * wob, (0.22 + 1.5 * (1 - a) + c * 8) * gone + 0.01, w / wob);
    if (this.rising && this.rise > 0.3) { this.goo.visible = false; this.gooT = -1; }
  }
  private lean(dt: number) {
    const was = this.fenceUp; this.fenceUp += ((this.state === 'beaten' ? 0 : 1) - this.fenceUp) * Math.min(1, dt * 1.6);
    if (Math.abs(was - this.fenceUp) < 1e-4) return;
    for (let i = 0; i < FENCE; i++) {
      const a = (i / FENCE) * 6.2832 + Math.sin(i * 7) * 0.03, r = RING.out + 1.4 + Math.sin(i * 3.3) * 0.35, s = 0.8 + 0.35 * Math.sin(i * 5.1) ** 2, x = Math.sin(a) * r, z = Math.cos(a) * r;
      this.fence.setMatrixAt(i, this.m4.compose(this.v.set(x, groundY(x, z) - (1 - this.fenceUp) * 6, z), this.q.setFromEuler(this.e.set(0, a + Math.PI + Math.sin(i * 2.7) * 0.5, 0)), this.w.set(s * 0.8, s * 0.36, s * 0.8))); // knee high: the camera looks over it
    }
    this.fence.instanceMatrix.needsUpdate = true;
  }
  private sway(r: Root, dt: number) {
    const on = r.hp > 0;
    r.up = Math.min(1, r.up + ((on ? 1.03 : -0.05) - r.up) * Math.min(1, dt * (on ? 4 : 3)));
    if (!on && r.up < 0.02) { r.obj.visible = false; return; }
    r.hurt = Math.max(0, r.hurt - dt);
    // rears back for 0.6 s, whips down by 0.85, drags itself up again
    const l = r.lash, bend = l < 0.6 ? -0.45 * Math.sin((l / 0.6) * 1.57) : l < 0.85 ? -0.45 + 1.75 * ((l - 0.6) / 0.25) ** 2 : l < 2 ? 1.3 * (1 - (l - 0.85) / 1.15) : 0;
    r.tube.rotation.x = bend + Math.sin(this.t * 1.5 + r.seed) * 0.09; r.tube.rotation.z = Math.sin(this.t * 1.1 + r.seed * 2) * 0.08 + r.hurt * 1.2 * Math.sin(this.t * 60);
    r.obj.scale.y = Math.max(0.01, r.up); r.bulb.visible = on; r.bulb.scale.setScalar((0.9 + Math.sin(this.t * 5 + r.seed) * 0.12) * (1 + r.hurt * 2.5));
  }
  /** The heart falls from the ribs to the edge of the ring, hanging on its cords. */
  private beat(dt: number) {
    const out = (this.state === 'open' || this.state === 'beaten' || (this.state === 'fall' && this.st > 0.7)) && this.gone.value < 0.3, H = this.heartObj;
    this.drop += ((out ? 1 : 0) - this.drop) * Math.min(1, dt * 5); this.throb = Math.max(0, this.throb - dt * 4);
    H.visible = this.drop > 0.03; for (const c of this.cords) c.visible = H.visible;
    if (!H.visible) return;
    const b = Math.max(0, Math.sin(this.t * 4.6)) ** 6;
    H.position.lerpVectors(this.chest, this.v.set(Math.sin(this.facing) * HEART_R, 2, Math.cos(this.facing) * HEART_R), this.drop); H.rotation.y = this.t * 0.4;
    H.scale.setScalar((1 + b * 0.12 + this.throb * 0.18) * Math.min(1, this.drop * 1.4));
    this.heartMat.emissiveIntensity = 1.2 + b * 1.3 + this.throb * 4 + this.light.value * 0.8;
    this.cords.forEach((c, i) => {
      const a = i * 1.57; this.w.set(Math.cos(a) * 1.5, Math.sin(a) * 1.1, 0).add(this.chest).sub(H.position);
      const l = this.w.length() || 1; c.position.copy(H.position); c.scale.set(1, l, 1); c.quaternion.setFromUnitVectors(UP, this.w.divideScalar(l));
    });
  }
}
