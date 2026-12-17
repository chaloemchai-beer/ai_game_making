import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Ground } from './map';
import type { Knight } from './knight';
import { slide } from './collide';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Rig, gait, sample, type Track } from './rig';
import { IDLE, READY, RUN, HURT, LUNGE, claws, leap, CRAWL_OUT, FALL_BACK, burst, smash, ROAR } from './monstermoves';
import { Hazards } from './hazards';
import { Spitter, boltTime, makeBolt, onSpitter, spitterMaterial } from './spitter';

export type Kind = 'slime' | 'wisp' | 'core';
export type Zone = 'west' | 'north' | 'east' | 'hub' | 'roam' | 'boss' | 'mere' | 'camp';

/** Slime attacks: seconds of wind-up (aim locked), of danger, and until it can act again. */
interface SlimeMove { track: Track; wind: number; strike: number; end: number }
const MOVES: Record<'lunge' | 'claw' | 'leap', SlimeMove> = {
  lunge: { track: LUNGE, wind: 0.52, strike: 0.2, end: 1.42 },
  claw: { track: claws(0.48, 0.3), wind: 0.48, strike: 0.34, end: 1.55 },
  leap: { track: leap(0.6, 0.5), wind: 0.6, strike: 0.5, end: 1.95 },
};
const LUNGE_SPEED = 13, WISP_WIND = 0.6;
/** Core attacks, by the moment they land. */
const CORE = { ring: { track: burst(0.95), hit: 0.95, end: 1.7 }, smash: { track: smash(1.05), hit: 1.05, end: 2.2 }, call: { track: ROAR, hit: 0.85, end: 1.9 } };
const MAX_ATTACKERS = 2, SPACING = 1.5;
/** The Core circles the Ancient Tree at this radius. */
export const CORE_ORBIT = 10.5;
export type Phase = 'move' | 'wind' | 'strike' | 'rest' | 'stun';
const HOT = new THREE.Color(0xff1a3c);

export interface Enemy {
  kind: Kind; zone: Zone; obj: THREE.Group; mat: THREE.MeshStandardMaterial; blob: THREE.Mesh;
  hp: number; maxHp: number; radius: number; home: { x: number; z: number };
  flash: number; timer: number; t: number; hopT: number; rig: Rig | null; fly: Spitter | null; shots: number;
  /** Current attack and seconds into it. */
  move: 'lunge' | 'claw' | 'leap' | 'ring' | 'smash' | 'call'; mt: number; tx: number; tz: number; turns: number;
  vx: number; vz: number; age: number;
  /** Ground height under it, already included in obj.position.y. */
  gy: number;
  phase: Phase; pt: number; face: number; roam: number; stride: number; landed: boolean;
}

interface Orb { obj: THREE.Mesh; vx: number; vz: number; life: number }

const slimeGeo = new THREE.SphereGeometry(0.6, 14, 10);
const wispGeo = new THREE.IcosahedronGeometry(0.5, 1);
const coreGeo = new THREE.IcosahedronGeometry(1.8, 1);
const eyeGeo = new THREE.SphereGeometry(0.09, 6, 6);
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd0ff });
const blobGeo = new THREE.CircleGeometry(1, 18);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
const EMISSIVE: Record<Kind, number> = { slime: 0x8a62a8, wisp: 0x5a2a7a, core: 0xa050c0 };

/** The Tripo slime creature, posed and baked to a plain mesh: 1.55 m tall, base at y = 0, facing +z. */
export interface SlimeAsset { geo: THREE.BufferGeometry; tex: Pick<THREE.MeshStandardMaterialParameters, 'map' | 'normalMap' | 'roughnessMap' | 'roughness' | 'metalness'> }
let slimeAsset: SlimeAsset | null = null;
/** The rigged original, cloned for every slime that has to move. */
let slimeProto: THREE.Object3D | null = null;
/** A posable slime body using `mat`, standing at its own origin, `h` times the usual 1.55 m. */
export function slimeBody(mat: THREE.Material, h = 1): Rig | null {
  if (!slimeProto) return null;
  const m = clone(slimeProto);
  m.scale.multiplyScalar(h);
  m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = mat; o.castShadow = true; } });
  const holder = new THREE.Group();
  holder.add(m);
  const rig = new Rig(m);
  rig.want.set(READY); rig.update(0, Infinity);
  return rig;
}
const slimeWaiters: (() => void)[] = [];
export const getSlime = () => slimeAsset;
export const onSlime = (f: () => void) => { if (slimeAsset) f(); else slimeWaiters.push(f); };
/** A material for one slime-model instance (own copy so hit flashes stay per enemy). */
export const slimeMaterial = (a: SlimeAsset, emissive: number, tint = 0xffffff) =>
  new THREE.MeshStandardMaterial({ ...a.tex, color: new THREE.Color(tint).multiplyScalar(1.8), emissive, emissiveMap: a.tex.map, emissiveIntensity: 0.85 });
new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/slime.glb`, (gltf) => {
  // Keep a rigged copy at game size before the pose below is baked for the static uses (the Core's lumps).
  {
    const m = clone(gltf.scene);
    m.updateMatrixWorld(true);
    const y = (n: string) => { let v = 0; m.traverse((o) => { if (o.name.endsWith(n)) v = o.getWorldPosition(new THREE.Vector3()).y; }); return v; };
    m.scale.multiplyScalar(1.5 / (y('HeadTop_End') - y('LeftToeBase')));
    m.updateMatrixWorld(true);
    m.traverse((o) => {
      const k = o as THREE.SkinnedMesh;
      if (k.isSkinnedMesh) k.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.7).applyMatrix4(k.matrixWorld.clone().invert());
    });
    slimeProto = m;
  }
  gltf.scene.updateMatrixWorld(true);
  let src: THREE.Mesh | undefined;
  gltf.scene.traverse((o) => { if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
  if (!src) return;
  const geo = src.geometry.clone();
  // Bake the skeleton's pose into the vertices (the file has no animation), then drop the skin.
  const sk = src as THREE.SkinnedMesh, pos = geo.attributes.position, v = new THREE.Vector3();
  const baked = new Float32Array(pos.count * 3);
  // The model comes in a T-pose: drop the arms, hunch the back, claws reaching forward.
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), wq = new THREE.Quaternion();
  const turn = (name: string, axis: THREE.Vector3, ang: number) => {
    const b = gltf.scene.getObjectByName(name);
    if (!b || !b.parent) return;
    b.parent.getWorldQuaternion(pq); b.getWorldQuaternion(wq);
    b.quaternion.copy(pq.invert().multiply(q.setFromAxisAngle(axis, ang)).multiply(wq));
    gltf.scene.updateMatrixWorld(true);
  };
  for (const [n, ax, a] of [
    ['mixamorigSpine1', X, 0.28], ['mixamorigNeck', X, -0.25],
    ['mixamorigLeftArm', Z, -1.2], ['mixamorigRightArm', Z, 1.2],
    ['mixamorigLeftArm', X, -0.35], ['mixamorigRightArm', X, -0.35],
    ['mixamorigLeftForeArm', X, -0.7], ['mixamorigRightForeArm', X, -0.7],
    ['mixamorigLeftUpLeg', Z, 0.1], ['mixamorigRightUpLeg', Z, -0.1],
  ] as [string, THREE.Vector3, number][]) turn(n, ax, a);
  if (sk.isSkinnedMesh) sk.skeleton.update();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (sk.isSkinnedMesh) sk.applyBoneTransform(i, v);
    v.applyMatrix4(src.matrixWorld);
    baked.set([v.x, v.y, v.z], i * 3);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(baked, 3));
  geo.deleteAttribute('skinIndex'); geo.deleteAttribute('skinWeight');
  geo.deleteAttribute('normal'); // quantized int8 in the file: rebuild as float for the posed shape
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const b = geo.boundingBox!, size = new THREE.Vector3(); b.getSize(size);
  geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  geo.scale(1.55 / size.y, 1.55 / size.y, 1.55 / size.y); // a bit shorter than Wren
  geo.computeBoundingSphere();
  const m = src.material as THREE.MeshStandardMaterial;
  slimeAsset = { geo, tex: { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, roughness: 1, metalness: 0 } };
  for (const f of slimeWaiters.splice(0)) f();
});

/** Blight Slimes (hop at you), Smog Wisps (keep distance, shoot orbs) and the Blight Core boss. */
export class Enemies {
  list: Enemy[] = [];
  orbs: Orb[] = [];
  onSpawnMinion: () => void = () => {};
  /** Fired as any enemy starts a wind-up (plays the warning sound). */
  static onWarn: () => void = () => {};
  readonly haz: Hazards;
  /** Slain slimes play their fall before they dissolve. */
  private fallen: { obj: THREE.Group; blob: THREE.Mesh; mat: THREE.MeshStandardMaterial; rig: Rig | null; fly: Spitter | null; t: number; gy: number }[] = [];
  private hit: (x: number, z: number, e?: Enemy) => void = () => {};
  /** Dust and shake for heavy landings. */
  onThud: (x: number, z: number, big: boolean) => void = () => {};
  /** `skin`: body tint and glow for the Blight's creatures in this place. */
  constructor(private scene: THREE.Scene, private skin?: [number, number]) {
    this.haz = new Hazards(scene);
    // Slimes spawned before the model arrived switch over once it loads.
    onSlime(() => { for (const e of this.list) if (e.kind !== 'wisp') this.dress(e); });
    onSpitter(() => { for (const e of this.list) if (e.kind === 'wisp') this.wing(e); });
  }

  /** Gives a shooter its winged body. */
  private wing(e: Enemy) {
    if (e.fly) return;
    e.obj.clear(); e.mat.dispose();
    e.mat = spitterMaterial(this.skin?.[1] ?? EMISSIVE.wisp);
    if (this.skin) e.mat.color.setHex(this.skin[0]);
    e.fly = new Spitter(e.mat);
    e.obj.add(e.fly.model);
  }

  /** Puts the slime model on a slime (or a giant lumpy one on the Core). */
  private dress(e: Enemy) {
    const a = getSlime();
    if (!a || e.obj.userData.dressed) return;
    e.obj.userData.dressed = true;
    e.obj.rotation.order = 'YXZ'; // lean in the facing frame
    e.obj.clear();
    e.mat.dispose();
    e.mat = slimeMaterial(a, this.skin?.[1] ?? EMISSIVE[e.kind], e.kind === 'core' ? 0x8a6a9a : this.skin?.[0] ?? 0xffffff);
    const core = e.kind === 'core';
    e.rig = slimeBody(e.mat, core ? 2.7 : 0.92 + Math.random() * 0.18);
    if (!e.rig) return;
    e.obj.add(e.rig.model);
    if (!core) return;
    // Many slimes fused into one: half-absorbed bodies bulge out of its back and hips and move with it.
    e.obj.updateMatrixWorld(true);
    for (let i = 0; i < 7; i++) {
      const a2 = (i / 7) * Math.PI * 2, lump = new THREE.Mesh(a.geo, e.mat), s = 0.85 + (i % 3) * 0.22, up = i % 3;
      lump.scale.set(s, s * (0.7 + (i % 2) * 0.4), s);
      lump.position.set(Math.cos(a2) * 0.75, 1.5 + up * 0.65, Math.sin(a2) * 0.55 - 0.25);
      lump.rotation.set(i % 2 ? 0.7 : -0.5, -a2 + Math.PI / 2, up * 0.4 - 0.4);
      lump.castShadow = true;
      e.obj.add(lump); lump.updateMatrixWorld(true);
      e.rig.bones[['Hips', 'Spine1', 'Spine2'][up]]?.attach(lump);
    }
  }

  spawn(kind: Kind, x: number, z: number, zone: Zone) {
    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'core' ? 0x2a0f24 : 0x2b2236, emissive: EMISSIVE[kind], emissiveIntensity: 0.7,
      roughness: kind === 'slime' ? 0.3 : 1, flatShading: kind !== 'slime', transparent: kind === 'wisp', opacity: kind === 'wisp' ? 0.85 : 1,
    });
    const obj = new THREE.Group();
    const main = new THREE.Mesh(kind === 'slime' ? slimeGeo : kind === 'wisp' ? wispGeo : coreGeo, mat);
    main.castShadow = true;
    if (kind === 'slime') main.scale.y = 0.75;
    obj.add(main);
    if (kind === 'wisp') for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(wispGeo, mat);
      puff.scale.setScalar(0.55);
      puff.position.set(Math.cos(i * 2.1) * 0.45, -0.3, Math.sin(i * 2.1) * 0.45);
      obj.add(puff);
    }
    if (kind !== 'core') for (const ex of [-0.18, 0.18]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(ex, kind === 'slime' ? 0.12 : 0.1, kind === 'slime' ? 0.5 : 0.45);
      obj.add(eye);
    }
    obj.position.set(x, 0, z);
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.rotation.x = -Math.PI / 2;
    this.scene.add(obj, blob);
    const hp = kind === 'core' ? 24 : 2;
    this.list.push({
      kind, zone, obj, mat, blob, hp, maxHp: hp, radius: kind === 'core' ? 1.8 : 0.6, home: { x, z },
      flash: 0, timer: 1 + Math.random() * 2, t: Math.random() * 10, hopT: 0, vx: 0, vz: 0, age: 0, rig: null, fly: null, shots: 0, move: 'lunge', mt: 0, tx: 0, tz: 0, turns: 0,
      gy: 0, phase: 'move', pt: 0, face: Math.random() * 6.28, roam: NaN, stride: Math.random() * 6, landed: false,
    });
    const last = this.list[this.list.length - 1];
    if (kind !== 'wisp') this.dress(last); else onSpitter(() => { if (this.list.includes(last)) this.wing(last); });
  }

  count(zone: Zone) { return this.list.filter((e) => e.zone === zone).length; }
  get core() { return this.list.find((e) => e.kind === 'core'); }

  private shoot(x: number, z: number, angle: number, speed: number) {
    const obj = makeBolt();
    obj.rotation.y = angle;
    obj.position.set(x, 1.1, z);
    this.scene.add(obj);
    this.orbs.push({ obj, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, life: 3.5 });
  }

  /** One slime: chase, then wind-up (aim locked) -> strike -> recovery. At most MAX_ATTACKERS commit at once. */
  private slime(e: Enemy, dt: number, map: Ground, dx: number, dz: number, d: number, aggro: boolean, kp: { x: number; z: number }) {
    const p = e.obj.position;
    let want = 0, dirX = dx / d, dirZ = dz / d;
    e.pt -= dt;
    switch (e.phase) {
      case 'move': {
        if (aggro) {
          const ready = e.timer <= 0, busy = this.attackers() >= MAX_ATTACKERS;
          const pick = d < 2.1 ? (e.turns % 2 ? 'lunge' : 'claw') : d < 3.4 ? 'lunge' : d > 4.5 && d < 7.2 && e.turns % 3 === 1 ? 'leap' : null;
          if (ready && !busy && pick && e.age > 1) { this.commit(e, pick, kp, map); break; }
          if (ready && !busy) want = 3.1;
          else { // wait a turn: hold a ring around the knight and circle it
            const side = e.home.x * 7 + e.home.z * 3 > 0 ? 1 : -1, gap = d - 3.8;
            const rx = dirX * Math.max(-1, Math.min(1, gap)) - dirZ * side * 0.6, rz = dirZ * Math.max(-1, Math.min(1, gap)) + dirX * side * 0.6, l = Math.hypot(rx, rz) || 1;
            dirX = rx / l; dirZ = rz / l; want = 1.9;
          }
        } else {
          // Idle wander: short strolls around home.
          if (e.pt <= 0) {
            e.pt = 1.2 + Math.random() * 1.6;
            const hx = e.home.x - p.x, hz = e.home.z - p.z;
            e.roam = Math.hypot(hx, hz) > 4 ? Math.atan2(hx, hz) : Math.random() < 0.4 ? NaN : Math.random() * Math.PI * 2;
          }
          if (!Number.isNaN(e.roam)) { dirX = Math.sin(e.roam); dirZ = Math.cos(e.roam); want = 1.1; }
        }
        const look = aggro ? Math.atan2(dx, dz) : want ? Math.atan2(dirX, dirZ) : e.face;
        e.face += Math.atan2(Math.sin(look - e.face), Math.cos(look - e.face)) * Math.min(1, dt * 7);
        const k = Math.min(1, dt * 6);
        e.vx += (dirX * want - e.vx) * k; e.vz += (dirZ * want - e.vz) * k;
        break;
      }
      case 'wind': case 'strike': case 'rest': {
        const m = MOVES[e.move as 'lunge'], was = e.mt;
        e.mt += dt;
        e.vx = e.vz = 0; p.y = 0;
        const k = (e.mt - m.wind) / m.strike;
        e.phase = k < 0 ? 'wind' : k < 1 ? 'strike' : 'rest';
        if (e.move === 'lunge') { const v = k < 0 ? 0 : k < 1 ? LUNGE_SPEED : 3 * Math.exp(-(k - 1) * 3); e.vx = Math.sin(e.face) * v; e.vz = Math.cos(e.face) * v; }
        else if (e.move === 'claw') { if (k > -0.2 && k < 1) { e.vx = Math.sin(e.face) * 2.6; e.vz = Math.cos(e.face) * 2.6; } }
        else if (k >= 0 && was < m.wind + m.strike) { // airborne: carried to the marked spot
          const left = Math.max(dt, m.wind + m.strike - was);
          e.vx = (e.tx - p.x) / left; e.vz = (e.tz - p.z) / left;
          p.y = Math.sin(Math.min(1, k) * Math.PI) * 1.9;
        }
        if (e.mt >= m.end) { e.phase = 'move'; e.timer = 0.4 + Math.random() * 0.8; e.pt = 0; p.y = 0; }
        break;
      }
      case 'stun': { // knockback bleeds off here
        const k = Math.exp(-dt * 9);
        e.vx *= k; e.vz *= k;
        if (e.pt <= 0) { e.phase = 'move'; e.timer = 0.5 + Math.random() * 0.7; e.pt = 0; }
        break;
      }
    }
    slide(map, p, e.vx * dt, e.vz * dt);

    const speed = Math.hypot(e.vx, e.vz);
    e.stride += speed * dt * 2.9;
    e.obj.rotation.y = e.face;
    const R = e.rig;
    if (!R) return;
    if (d > 34) return; // too far into the fog for the pose to read
    if (e.age < 0.9) { sample(CRAWL_OUT, e.age, R.want); p.y = -1.3 * (1 - Math.min(1, e.age / 0.7)) ** 2; }
    else if (e.phase === 'stun') { R.want.set(HURT); R.want[36] = Math.sin(e.t * 30) * 0.06; }
    else if (e.phase !== 'move') sample(MOVES[e.move as 'lunge'].track, e.mt, R.want);
    else {
      R.want.set(speed > 2.4 ? RUN : aggro ? READY : IDLE);
      gait(R.want, e.stride, Math.min(1, speed / 1.2), 0.32 + speed * 0.11, 0.35 + speed * 0.1);
      if (speed < 0.4) { const w = e.t + e.home.x; R.want[2] += Math.sin(w * 2.1) * 0.06; R.want[6] += Math.sin(w * 0.9) * Math.sin(w * 0.37) * 0.55; R.want[36] += Math.sin(w * 0.8) * 0.06; } // breathes, looks about
    }
    R.update(dt, e.phase === 'strike' ? 40 : e.phase === 'move' ? 11 : 20);
  }

  /** Locks the aim and marks the ground the attack will cover. */
  private commit(e: Enemy, move: 'lunge' | 'claw' | 'leap', kp: { x: number; z: number }, map: Ground) {
    const p = e.obj.position, m = MOVES[move], hit = (x: number, z: number) => this.hit(x, z, e);
    Object.assign(e, { phase: 'wind', move, mt: 0, landed: false, vx: 0, vz: 0, face: Math.atan2(kp.x - p.x, kp.z - p.z) });
    e.turns++;
    Enemies.onWarn();
    if (move === 'lunge') this.haz.add({ shape: 'line', x: p.x, z: p.z, yaw: e.face, r: LUNGE_SPEED * m.strike + 0.7, w: 1.2, delay: m.wind, hit: null, owner: e });
    else if (move === 'claw') for (const t of [0, 0.3]) this.haz.add({ shape: 'sector', x: p.x, z: p.z, yaw: e.face, r: 2.3, half: 0.85, delay: m.wind + t, hit, owner: e });
    else {
      e.tx = kp.x; e.tz = kp.z;
      if (!map.walkable(e.tx, e.tz)) { e.tx = p.x; e.tz = p.z; }
      this.haz.add({ shape: 'circle', x: e.tx, z: e.tz, r: 1.5, delay: m.wind + m.strike, hit, owner: e, boom: () => this.onThud(e.tx, e.tz, false) });
    }
  }

  /** A spitter: keeps its distance on the wing, then holds, swells and fires. Alternates a quick aimed pair with
   *  a fan of three; backs off in a hop if Wren gets under it. */
  private spitter(e: Enemy, dt: number, map: Ground, dx: number, dz: number, d: number, aggro: boolean) {
    const p = e.obj.position, look = Math.atan2(dx, dz);
    let mx = 0, mz = 0;
    if (e.phase === 'wind') {
      e.pt -= dt;
      const fan = e.turns % 2 === 1, at = [0, 0.16]; // seconds after the wind-up that each bolt of the pair leaves
      if (fan) { if (e.pt <= 0 && e.shots === 0) { e.shots = 1; for (const o of [-0.3, 0, 0.3]) this.shoot(p.x, p.z, e.face + o, 7); e.fly?.jolt(); } }
      else while (e.shots < at.length && e.pt <= -at[e.shots]) { this.shoot(p.x, p.z, e.face, 9.5); e.shots++; e.fly?.jolt(0.8); }
      if (e.pt < -0.34) { e.phase = 'move'; e.timer = 1.7 + Math.random() * 0.9; e.turns++; }
    } else if (aggro) {
      const want = d > 8 ? 1 : d < 4.5 ? -1.5 : 0, side = Math.sin(e.t * 0.7 + e.home.x) > 0 ? 1 : -1;
      mx = (dx / d) * want - (dz / d) * side * 0.8; mz = (dz / d) * want + (dx / d) * side * 0.8;
      e.face += Math.atan2(Math.sin(look - e.face), Math.cos(look - e.face)) * Math.min(1, dt * 6);
      if (e.timer <= 0 && d < 13) { e.phase = 'wind'; e.pt = WISP_WIND; e.face = look; e.shots = 0; Enemies.onWarn(); }
    } else {
      const a = e.t * 0.5 + e.home.z, tx = e.home.x + Math.cos(a) * 2 - p.x, tz = e.home.z + Math.sin(a) * 2 - p.z;
      mx = tx * 0.4; mz = tz * 0.4;
      if (Math.hypot(mx, mz) > 0.05) e.face += Math.atan2(Math.sin(Math.atan2(mx, mz) - e.face), Math.cos(Math.atan2(mx, mz) - e.face)) * Math.min(1, dt * 3);
    }
    const k = Math.min(1, dt * 4);
    e.vx += (mx * 3 - e.vx) * k; e.vz += (mz * 3 - e.vz) * k;
    slide(map, p, e.vx * dt, e.vz * dt);
    p.y = 1.55 + Math.sin(e.t * 1.9) * 0.22;
    e.obj.rotation.y = e.face;
    const fwd = (e.vx * Math.sin(e.face) + e.vz * Math.cos(e.face)) / 3, across = (e.vx * Math.cos(e.face) - e.vz * Math.sin(e.face)) / 3;
    e.obj.rotation.z = -across * 0.3;
    e.fly?.update(dt, e.t, e.phase === 'wind' && e.pt > 0 ? 1 - e.pt / WISP_WIND : 0, Math.max(0, Math.min(1, fwd)));
  }

  private attackers() {
    let n = 0;
    for (const e of this.list) if (e.kind === 'slime' && (e.phase === 'wind' || e.phase === 'strike')) n++;
    return n;
  }

  /** Soft push between bodies so a pack spreads out instead of stacking, and never stands inside the knight. */
  private separate(map: Ground, kp: { x: number; z: number }) {
    const L = this.list;
    for (let i = 0; i < L.length; i++) {
      const a = L[i], p = a.obj.position;
      if (a.kind === 'core') continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j], q = b.obj.position;
        if (b.kind !== a.kind) continue;
        const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
        if (d2 >= SPACING * SPACING) continue;
        const d = Math.sqrt(d2) || 0.01, m = ((SPACING - d) / d) * 0.16;
        slide(map, p, -dx * m, -dz * m); slide(map, q, dx * m, dz * m);
      }
      if (a.kind !== 'slime' || a.phase === 'strike') continue;
      const dx = p.x - kp.x, dz = p.z - kp.z, d = Math.hypot(dx, dz) || 0.01;
      if (d < 0.95) slide(map, p, (dx / d) * (0.95 - d) * 0.4, (dz / d) * (0.95 - d) * 0.4);
    }
  }

  /** The Core stalks around the Ancient Tree, then stops to smash, loose a ring of orbs or call slimes. */
  private coreAct(e: Enemy, dt: number, map: Ground, dx: number, dz: number, d: number) {
    const p = e.obj.position, rage = e.hp < e.maxHp / 2, R = e.rig;
    if (e.phase === 'move') {
      const a = e.t * 0.5, look = a + Math.PI / 2; // orbit heading
      p.set(Math.sin(a) * CORE_ORBIT, 0, Math.cos(a) * CORE_ORBIT);
      e.face += Math.atan2(Math.sin(look - e.face), Math.cos(look - e.face)) * Math.min(1, dt * 5);
      const was = Math.floor(e.stride / Math.PI + 0.5);
      e.stride += dt * 3.6;
      if (Math.floor(e.stride / Math.PI + 0.5) !== was) this.onThud(p.x, p.z, false); // footfalls
      if (R) { R.want.set(READY); gait(R.want, e.stride, 1, 0.5, 0.5); R.update(dt, 10); }
      if (e.timer <= 0) {
        e.turns++;
        const move = e.turns % 4 === 3 && this.count('boss') < 6 ? 'call' : d < 6.5 && e.turns % 2 ? 'smash' : 'ring';
        Object.assign(e, { phase: 'wind', move, mt: 0, landed: false });
        Enemies.onWarn();
        if (move === 'smash') {
          e.face = Math.atan2(dx, dz);
          const x = p.x + Math.sin(e.face) * 2.6, z = p.z + Math.cos(e.face) * 2.6, hit = (hx: number, hz: number) => this.hit(hx, hz, e);
          this.haz.add({ shape: 'circle', x, z, r: 3, delay: CORE.smash.hit, hit, owner: e, boom: () => { this.onThud(x, z, true); this.haz.wave(x, z, rage ? 13 : 9, hit); map.polluteCircle(x, z, 3, 0.8); } });
        }
      }
    } else {
      e.t -= dt; // the orbit waits for it
      const m = CORE[e.move as 'ring'], was = e.mt;
      e.mt += dt;
      e.phase = e.mt < m.hit ? 'wind' : 'rest';
      if (e.move !== 'smash') { const look = Math.atan2(dx, dz); e.face += Math.atan2(Math.sin(look - e.face), Math.cos(look - e.face)) * Math.min(1, dt * 4); }
      const volley = (at: number, n: number, off: number) => { if (was < at && e.mt >= at) for (let i = 0; i < n; i++) this.shoot(p.x, p.z, off + (i / n) * Math.PI * 2, rage ? 6 : 5); };
      if (e.move === 'ring') { volley(m.hit, rage ? 12 : 9, e.t); if (rage) volley(m.hit + 0.35, 12, e.t + 0.26); if (was < m.hit && e.mt >= m.hit) this.onThud(p.x, p.z, true); }
      if (e.move === 'call' && was < m.hit && e.mt >= m.hit) {
        this.onThud(p.x, p.z, true);
        for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; this.spawn('slime', Math.cos(a) * 9, Math.sin(a) * 9, 'boss'); }
        this.onSpawnMinion();
      }
      if (R) { sample(m.track, e.mt, R.want); R.update(dt, 22); }
      if (e.mt >= m.end) { e.phase = 'move'; e.timer = rage ? 0.8 : 1.5; }
    }
    e.obj.rotation.y = e.face;
  }

  /** Keeps the Core heaving and roaring while the intro holds the rest of the fight. */
  poseCore(dt: number) {
    const e = this.core;
    if (!e?.rig) return;
    e.mt += dt;
    e.face = e.t * 0.5; e.obj.rotation.y = e.face; // away from the tree, toward the camera
    sample(ROAR, Math.min(1.6, e.mt * 0.8), e.rig.want); e.rig.update(dt, 14);
  }

  private tickFallen(dt: number) {
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const f = this.fallen[i];
      f.t += dt;
      if (f.rig) { sample(FALL_BACK, f.t, f.rig.want); f.rig.update(dt, 24); }
      f.fly?.update(dt, f.t, 0, 0, true);
      const k = Math.max(0, (f.t - 0.7) / 0.5);
      f.obj.position.y = f.fly ? f.gy + Math.max(0.35, 1.5 - f.t * f.t * 9) - k * 0.6 : f.gy - k * 0.5;
      if (f.fly) f.obj.rotation.z = Math.min(1.1, f.t * 3.2); f.obj.scale.setScalar(Math.max(0.01, 1 - k * 0.6));
      f.mat.emissiveIntensity = Math.max(0, 1 - f.t);
      f.blob.scale.setScalar(Math.max(0.01, 0.7 * (1 - k)));
      if (k >= 1) { this.scene.remove(f.obj, f.blob); f.mat.dispose(); this.fallen.splice(i, 1); }
    }
  }

  /** Moves everything; calls hit(x, z) when something touches the knight. */
  update(dt: number, knight: Knight, map: Ground, hit: (x: number, z: number, e?: Enemy) => void) {
    const kp = knight.pos;
    this.hit = hit; boltTime.value += dt;
    this.haz.ground = map.height ? (x, z) => map.height!(x, z) : null;
    this.haz.update(dt, knight);
    this.tickFallen(dt);
    for (const e of this.list) {
      e.t += dt; e.age += dt; e.timer -= dt;
      e.flash = Math.max(0, e.flash - dt);
      const p = e.obj.position;
      const dx = kp.x - p.x, dz = kp.z - p.z, d = Math.hypot(dx, dz) || 1;
      if (d > 58 && e.kind !== 'core') { e.obj.visible = e.blob.visible = false; continue; } // out of sight, asleep
      e.obj.visible = e.blob.visible = true;
      p.y -= e.gy; // poses below work from ground level
      const aggro = d < (e.zone === 'roam' ? 14 : 9);

      if (e.kind === 'slime') {
        this.slime(e, dt, map, dx, dz, d, aggro, kp);
        map.polluteCircle(p.x, p.z, 1.0, dt * 0.5);
      } else if (e.kind === 'wisp') {
        this.spitter(e, dt, map, dx, dz, d, aggro);
        map.polluteCircle(p.x, p.z, 1.4, dt * 0.35);
      } else {
        this.coreAct(e, dt, map, dx, dz, d);
        map.polluteCircle(p.x, p.z, 5, dt * 0.4);
      }

      const grow = Math.min(1, e.age * 3);
      if (e.kind !== 'slime') e.obj.scale.setScalar(grow);
      e.gy = e.kind === 'core' ? 0 : map.height?.(p.x, p.z) ?? 0;
      p.y += e.gy;
      e.blob.position.set(p.x, e.gy + 0.05, p.z);
      e.blob.scale.setScalar(e.radius * (e.kind === 'wisp' ? 0.8 : 1.2) * grow);
      // Wind-up glow: the body heats from its own violet to a hot crimson.
      const wind = e.kind === 'core' ? CORE[e.move as 'ring']?.hit ?? 1 : MOVES[e.move as 'lunge']?.wind ?? 1;
      const warn = e.phase === 'wind' ? (e.kind === 'wisp' ? 1 - Math.max(0, e.pt) / WISP_WIND : Math.min(1, e.mt / wind)) : e.phase === 'strike' ? 1 : 0;
      if (e.flash > 0) e.mat.emissive.setHex(0xffffff); else e.mat.emissive.setHex(this.skin?.[1] ?? EMISSIVE[e.kind]).lerp(HOT, warn * (e.fly ? 0.45 : 0.8));
      e.mat.emissiveIntensity = (e.obj.userData.dressed || e.fly ? 0.85 : 0.7) + warn * (e.fly ? 0.35 : 1.1);

      // Slimes hurt only during the strike itself; brushing past one is harmless. The Core's body always burns.
      if (e.kind === 'core') { if (d < e.radius + 0.5) hit(p.x, p.z, e); }
      else if (e.phase === 'strike' && e.move === 'lunge' && !e.landed && d < e.radius + 0.55) { e.landed = true; hit(p.x, p.z, e); }
    }
    this.separate(map, kp);

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i], p = o.obj.position;
      o.life -= dt;
      p.x += o.vx * dt; p.z += o.vz * dt;
      p.y = (map.height?.(p.x, p.z) ?? 0) + 1.1;
      const off = !map.walkable(p.x, p.z) && o.life < 3;
      if (Math.hypot(kp.x - p.x, kp.z - p.z) < 0.7) { hit(p.x, p.z); o.life = 0; }
      if (o.life <= 0 || off) {
        if (!off) map.polluteCircle(p.x, p.z, 1.2, 0.6);
        this.scene.remove(o.obj);
        this.orbs.splice(i, 1);
      }
    }
  }

  /** Damages enemies inside the slash fan; also destroys orbs there. Returns the enemies killed. */
  slash(x: number, z: number, angle: number, range: number, half: number, dmg: number): Enemy[] {
    const inFan = (px: number, pz: number, r: number) => {
      const d = Math.hypot(px - x, pz - z);
      if (d > range + r) return false;
      const a = Math.atan2(px - x, pz - z);
      return d < r + 0.6 || Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) <= half;
    };
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      if (inFan(o.obj.position.x, o.obj.position.z, 0.3)) { this.scene.remove(o.obj); this.orbs.splice(i, 1); }
    }
    const killed: Enemy[] = [];
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i], p = e.obj.position;
      if (e.kind === 'wisp' && p.y - e.gy > 2.2) continue;
      if (!inFan(p.x, p.z, e.radius)) continue;
      e.hp -= dmg;
      e.flash = 0.12;
      e.fly?.jolt(1.2);
      if (e.kind !== 'core') {
        const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1;
        e.phase = e.kind === 'slime' ? 'stun' : 'move'; e.pt = 0.36; this.haz.cancel(e); if (e.kind === 'slime') p.y = e.gy; e.vx = (dx / d) * 9; e.vz = (dz / d) * 9;
      }
      if (e.hp <= 0) { this.remove(i); killed.push(e); }
    }
    return killed;
  }

  /** A parry: knock the enemy back, stun it and chip 1 HP. Returns true if it died. */
  parried(e: Enemy, fromX: number, fromZ: number): boolean {
    const i = this.list.indexOf(e); if (i < 0) return false;
    const p = e.obj.position, dx = p.x - fromX, dz = p.z - fromZ, d = Math.hypot(dx, dz) || 1;
    e.flash = 0.25;
    this.haz.cancel(e);
    if (e.kind === 'core') { e.phase = 'move'; e.mt = 0; }
    if (e.kind === 'slime') { p.y = e.gy; e.phase = 'stun'; e.pt = 1.3; e.vx = (dx / d) * 13; e.vz = (dz / d) * 13; }
    e.timer = Math.max(e.timer, e.kind === 'core' ? 0.8 : 1.6);
    e.hp -= 1;
    if (e.hp <= 0) { this.remove(i); return true; }
    return false;
  }

  private remove(i: number, now = false) {
    const e = this.list[i];
    this.haz.cancel(e);
    this.list.splice(i, 1);
    if ((e.rig || e.fly) && e.kind !== 'core' && !now) {
      e.obj.position.y = e.gy; e.mat.emissive.setHex(0xffffff);
      this.fallen.push({ obj: e.obj, blob: e.blob, mat: e.mat, rig: e.rig, fly: e.fly, t: 0, gy: e.gy });
      return;
    }
    this.scene.remove(e.obj, e.blob);
    e.mat.dispose();
  }

  clear() {
    for (let i = this.list.length - 1; i >= 0; i--) this.remove(i, true);
    for (const f of this.fallen) { this.scene.remove(f.obj, f.blob); f.mat.dispose(); }
    this.fallen = [];
    for (const o of this.orbs) this.scene.remove(o.obj);
    this.orbs = [];
    this.haz.clear();
  }
}
