import * as THREE from 'three';
import { toStandard } from './pbr';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ShrineMap } from './map';
import type { Knight } from './knight';

type State = 'dormant' | 'walk' | 'swipeUp' | 'swipe' | 'rootsUp' | 'rootsSlam' | 'pulseUp' | 'pulse' | 'roar' | 'recover' | 'dying' | 'dead';
export type HeartHit = 'armor' | 'hit' | 'kill' | null;

const MAX_HP = 30;
const SCALE = 4; // Tripo model is 0.84 tall -> ~3.4 units
const SWIPE_R = 4.2, SWIPE_HALF = 1.15;
const ROOT_R = 1.15, ROOT_SITES = 6, SPIKES = 5;
const WAVE_SPEED = 8, WAVE_MAX = 15, WAVE_BAND = 0.7;

/** Bones aimed in code: [bone, child it points at]. Left = +x (the model faces +z). */
const LIMBS: Record<string, [string, string]> = {
  Spine: ['tripoSpine_0', 'bone_2'], Chest: ['bone_3', 'bone_4'], Neck: ['tripoHead_0', 'tripoHead_1'],
  LUp: ['bone_28', 'bone_29'], LFore: ['bone_29', 'bone_30'], RUp: ['bone_44', 'bone_45'], RFore: ['bone_45', 'bone_46'],
  LThigh: ['bone_61', 'bone_62'], LShin: ['bone_62', 'bone_63'], RThigh: ['bone_70', 'bone_71'], RShin: ['bone_71', 'bone_72'],
};
const ORDER = Object.keys(LIMBS);
const key = (n: string) => n.replace(/[^A-Za-z0-9_]/g, '');

interface Limb { bone: THREE.Bone; rest: THREE.Quaternion; dir: THREE.Vector3 }

/**
 * Blight Heart, boss of the dead grove. Phase 1: claw swipes. Phase 2 (below 2/3 HP, after a roar):
 * roots erupt under and around Wren. Phase 3 (below 1/3): the heart blazes, double swipes and a
 * blight shockwave that has to be jumped. Its heart is exposed while it recovers (extra damage).
 * The Tripo rig has no clips, so every pose is aimed bone by bone like the Thorn Husk.
 */
export class BlightHeart {
  readonly name = 'Blight Heart';
  obj = new THREE.Group();
  hp = MAX_HP;
  state: State = 'dead';
  phase = 1;
  facing = 0;
  /** Camera shake / dust hook: called on swipes, root eruptions and the shockwave. */
  onImpact: (x: number, z: number, big: boolean) => void = () => {};
  onPhase: (phase: number) => void = () => {};
  private model: THREE.Object3D | null = null;
  private mats: THREE.MeshStandardMaterial[] = [];
  private limbs: Record<string, Limb> = {};
  private tendrils: { bone: THREE.Bone; rest: THREE.Quaternion; seed: number }[] = [];
  private ankles: THREE.Bone[] = [];
  private t = 0; private stateT = 0; private flash = 0; private walkPhase = 0;
  private home = new THREE.Vector2(); private combo = 0; private arm = 1; private attacks = 0;
  private heart: THREE.Mesh;
  private heartMat = new THREE.MeshBasicMaterial({ color: 0xd04dff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  // telegraphs and effects, created once and reused
  private sector: THREE.Mesh;
  private warnMat = new THREE.MeshBasicMaterial({ color: 0xff3a5a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  private rootRings: THREE.Mesh[] = [];
  private rootMat = new THREE.MeshBasicMaterial({ color: 0xb04dff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  private roots = Array.from({ length: ROOT_SITES }, () => new THREE.Vector2());
  private rootN = 0; private rootT = -1;
  private spikes: THREE.InstancedMesh;
  private spikeOff = Array.from({ length: ROOT_SITES * SPIKES }, () => new THREE.Vector4()); // x, z offset, tilt, height
  private wave: THREE.Mesh;
  private waveMat = new THREE.MeshBasicMaterial({ color: 0xc060ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private waveR = -1; private waveHit = false; private waveX = 0; private waveZ = 0;
  // scratch
  private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); private qm = new THREE.Quaternion();
  private va = new THREE.Vector3(); private vb = new THREE.Vector3(); private m4 = new THREE.Matrix4();
  private eu = new THREE.Euler();
  private P: Record<string, THREE.Vector3> = {};

  get pos() { return this.obj.position; }
  get alive() { return this.state !== 'dead' && this.state !== 'dying'; }
  get engaged() { return this.alive && this.state !== 'dormant'; }
  get hpFrac() { return Math.max(0, this.hp / MAX_HP); }

  constructor(scene: THREE.Scene) {
    this.sector = new THREE.Mesh(new THREE.RingGeometry(0.15, 1, 32, 1, Math.PI / 2 - SWIPE_HALF, SWIPE_HALF * 2).rotateX(-Math.PI / 2), this.warnMat);
    this.sector.scale.setScalar(SWIPE_R);
    const ringGeo = new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2);
    for (let i = 0; i < ROOT_SITES; i++) {
      const r = new THREE.Mesh(ringGeo, this.rootMat);
      r.scale.setScalar(ROOT_R); r.visible = false;
      this.rootRings.push(r); scene.add(r);
    }
    this.spikes = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 1.7, 5).translate(0, 0.85, 0), new THREE.MeshLambertMaterial({ color: 0x2a1830, emissive: 0x3a0f4a }), ROOT_SITES * SPIKES);
    this.spikes.count = 0; this.spikes.frustumCulled = false; this.spikes.castShadow = true;
    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), this.waveMat);
    this.wave.visible = false;
    this.heart = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), this.heartMat);
    for (let i = 0; i < this.spikeOff.length; i++) {
      const a = Math.random() * Math.PI * 2, r = (i % SPIKES === 0 ? 0 : 0.35 + Math.random() * 0.5) * ROOT_R;
      this.spikeOff[i].set(Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.6);
    }
    scene.add(this.obj, this.sector, this.spikes, this.wave);
    this.obj.visible = false;
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/blight_heart.glb`, (gltf) => this.setup(gltf.scene));
  }

  private setup(m: THREE.Object3D) {
    m.scale.setScalar(SCALE);
    m.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const src = mesh.material as THREE.MeshStandardMaterial;
      // Physical (specular/volume) is costly and unneeded here: keep the texture on a standard material.
      const mat = toStandard(src, { roughnessMap: null, metalnessMap: null, roughness: 0.85, metalness: 0, emissive: 0x000000 });
      mesh.material = mat;
      this.mats.push(mat);
    });
    this.obj.add(m);
    this.model = m;
    m.updateMatrixWorld(true);
    const bones: Record<string, THREE.Bone> = {};
    m.traverse((o) => { if ((o as THREE.Bone).isBone) bones[key(o.name)] = o as THREE.Bone; });
    for (const n of ORDER) {
      const [b, c] = LIMBS[n].map((s) => bones[s]);
      if (b && c) this.limbs[n] = { bone: b, rest: b.quaternion.clone(), dir: c.position.clone().normalize() };
    }
    for (let i = 11; i <= 26; i++) {
      const b = bones[`bone_${i}`];
      if (b) this.tendrils.push({ bone: b, rest: b.quaternion.clone(), seed: i * 1.7 });
    }
    m.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.fixArmWeights(o as THREE.SkinnedMesh, m); });
    for (const n of ['bone_63', 'bone_72']) if (bones[n]) this.ankles.push(bones[n]);
    const chest = bones.bone_3;
    if (chest) { chest.add(this.heart); this.heart.position.set(0, 0.03, 0.06).applyQuaternion(chest.getWorldQuaternion(this.qb).invert()); } // just in front of the chest
    for (const n of ORDER) this.P[n] = new THREE.Vector3();
  }

  /**
   * Tripo's auto-rig leaves claw and forearm vertices partly weighted to the root and hip bones, so they
   * tear into long streaks when an arm lifts. Past the shoulder, keep only weights from that arm's chain.
   */
  private fixArmWeights(sm: THREE.SkinnedMesh, model: THREE.Object3D) {
    const bones = sm.skeleton.bones, si = sm.geometry.attributes.skinIndex, sw = sm.geometry.attributes.skinWeight;
    const byName = (n: string) => bones.findIndex((b) => key(b.name) === n);
    const chain = (lo: number, hi: number) => new Set(bones.map((b, i) => { const n = +b.name.replace(/\D/g, ''); return /^bone_\d+$/.test(key(b.name)) && n >= lo && n <= hi ? i : -1; }).filter((i) => i >= 0));
    const left = chain(27, 42), right = chain(43, 58);
    const far = new Set([...chain(8, 26), ...chain(59, 79), byName('tripoRoot'), byName('tripoHead_1'), byName('tripoHead_2'), byName('tripoHead_3')]);
    const seg = { L: ['bone_27', 'bone_28', 'bone_29', 'bone_30'].map(byName), R: ['bone_43', 'bone_44', 'bone_45', 'bone_46'].map(byName) };
    const inv = this.m4.copy(model.matrixWorld).invert(), v = this.va;
    for (let i = 0; i < si.count; i++) {
      sm.getVertexPosition(i, v);
      v.applyMatrix4(sm.matrixWorld).applyMatrix4(inv); // rest pose, model space
      const ax = Math.abs(v.x);
      if (ax < 0.3 && (ax < 0.22 || v.y < 0.36)) {
        // Near the body: a vertex shared between an arm and a far bone (feet, root, head tendrils) keeps only the larger side.
        let armW = 0, farW = 0;
        for (let c = 0; c < 4; c++) { const b = si.getComponent(i, c), w = sw.getComponent(i, c); if (left.has(b) || right.has(b)) armW += w; else if (far.has(b)) farW += w; }
        if (armW === 0 || farW === 0) continue;
        const dropArm = farW > armW;
        let keep = 0;
        for (let c = 0; c < 4; c++) {
          const b = si.getComponent(i, c), isArm = left.has(b) || right.has(b);
          if ((dropArm && isArm) || (!dropArm && far.has(b))) sw.setComponent(i, c, 0); else keep += sw.getComponent(i, c);
        }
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

  spawn(x: number, z: number) {
    this.home.set(x, z);
    this.obj.position.set(x, 0, z);
    this.obj.scale.setScalar(1);
    this.obj.visible = true;
    this.hp = MAX_HP; this.phase = 1; this.combo = 0; this.attacks = 0;
    this.facing = Math.PI / 2;
    this.set('dormant');
    this.clearFx();
  }

  clear() { this.state = 'dead'; this.obj.visible = false; this.clearFx(); }

  private clearFx() {
    this.warnMat.opacity = 0; this.rootMat.opacity = 0; this.rootT = -1; this.rootN = 0;
    for (const r of this.rootRings) r.visible = false;
    this.spikes.count = 0; this.waveR = -1; this.wave.visible = false;
  }

  private set(s: State) { this.state = s; this.stateT = 0; }

  /** Parried: open the heart for `secs`. */
  stagger(secs: number) {
    if (!this.alive || this.state === 'roar') return;
    this.set('recover'); this.stateT = this.recoverTime() - secs; this.warnMat.opacity = 0;
  }

  private recoverTime() { return this.phase === 3 ? 1.0 : 1.3; }

  /** Slash from (x, z). Roaring shrugs hits off; a recovering heart takes extra damage. */
  slash(x: number, z: number, angle: number, range: number, half: number): HeartHit {
    if (!this.alive) return null;
    const p = this.pos, d = Math.hypot(p.x - x, p.z - z);
    if (d > range + 1.3) return null;
    const a = Math.atan2(p.x - x, p.z - z);
    if (d > 1.8 && Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) > half) return null;
    if (this.state === 'dormant') this.set('walk');
    if (this.state === 'roar') { this.flash = 0.06; return 'armor'; }
    this.hp -= this.state === 'recover' ? 1.6 : 1;
    this.flash = 0.14;
    if (this.hp <= 0) { this.set('dying'); this.clearFx(); return 'kill'; }
    const ph = this.hp < MAX_HP / 3 ? 3 : this.hp < (MAX_HP * 2) / 3 ? 2 : 1;
    if (ph > this.phase) { this.phase = ph; this.set('roar'); this.warnMat.opacity = 0; this.onPhase(ph); }
    return 'hit';
  }

  /** hit(x, z) hurts the knight from that point. */
  update(dt: number, knight: Knight, map: ShrineMap, hit: (x: number, z: number) => void) {
    if (this.state === 'dead') return;
    this.t += dt; this.stateT += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = this.pos, kp = knight.pos;
    const dx = kp.x - p.x, dz = kp.z - p.z, d = Math.hypot(dx, dz) || 1;
    const toward = Math.atan2(dx, dz);
    const turn = (rate: number) => { this.facing += Math.atan2(Math.sin(toward - this.facing), Math.cos(toward - this.facing)) * Math.min(1, dt * rate); };
    const step = (speed: number) => {
      const nx = p.x + Math.sin(this.facing) * speed * dt, nz = p.z + Math.cos(this.facing) * speed * dt;
      if (map.walkable(nx, nz)) { p.x = nx; p.z = nz; }
    };
    const fast = this.phase === 3 ? 0.75 : this.phase === 2 ? 0.88 : 1;

    switch (this.state) {
      case 'dormant':
        if (d < 10) this.set('roar');
        break;
      case 'walk': {
        turn(2.4);
        const leash = Math.hypot(p.x - this.home.x, p.z - this.home.y) > 12;
        if (leash && d > 7) { this.facing = Math.atan2(this.home.x - p.x, this.home.y - p.z); step(2.4); }
        else if (d > 3.2) step(this.phase === 1 ? 2.1 : 2.6);
        this.walkPhase += dt * (this.phase === 1 ? 4 : 5);
        if (this.stateT < 0.6 * fast) break;
        // Pick the next attack: roots and the shockwave rotate in once their phase unlocks.
        if (this.phase === 3 && this.attacks % 3 === 2 && d < 13) { this.set('pulseUp'); this.attacks++; }
        else if (this.phase >= 2 && this.attacks % 3 === 1 && d < 12) { this.set('rootsUp'); this.attacks++; }
        else if (d < 4.2) { this.arm = -this.arm; this.combo = this.phase === 3 ? 1 : 0; this.set('swipeUp'); this.attacks++; }
        break;
      }
      case 'swipeUp':
        turn(this.combo ? 3 : 1.8);
        if (this.stateT > 0.8 * fast) this.set('swipe');
        break;
      case 'swipe':
        if (this.stateT - dt <= 0) {
          const off = Math.abs(Math.atan2(Math.sin(toward - this.facing), Math.cos(toward - this.facing)));
          if (d < SWIPE_R + 0.3 && off < SWIPE_HALF) hit(p.x, p.z);
          this.onImpact(p.x + Math.sin(this.facing) * 2.5, p.z + Math.cos(this.facing) * 2.5, false);
        }
        if (this.stateT > 0.3) {
          if (this.combo > 0) { this.combo--; this.arm = -this.arm; this.set('swipeUp'); this.stateT = 0.4 * fast; }
          else this.set('recover');
        }
        break;
      case 'rootsUp':
        turn(2);
        if (this.stateT - dt <= 0) this.placeRoots(kp.x, kp.z, map);
        if (this.stateT > 0.9 * fast) this.set('rootsSlam');
        break;
      case 'rootsSlam':
        if (this.stateT > 0.5) this.set('recover');
        break;
      case 'pulseUp':
        if (this.stateT > 1.1) {
          this.set('pulse');
          this.waveR = 0.5; this.waveHit = false; this.waveX = p.x; this.waveZ = p.z;
          this.onImpact(p.x, p.z, true);
        }
        break;
      case 'pulse':
        if (this.stateT > 0.6) this.set('recover');
        break;
      case 'roar':
        if (this.stateT - dt < 1.0 && this.stateT >= 1.0) {
          this.onImpact(p.x, p.z, true);
          if (d < 3.4) hit(p.x, p.z);
          map.polluteCircle(p.x, p.z, 4, 1);
        }
        if (this.stateT > 1.8) this.set('walk');
        break;
      case 'recover':
        if (this.stateT > this.recoverTime()) this.set('walk');
        break;
      case 'dying':
        p.y = -Math.max(0, this.stateT - 0.8) * 1.6;
        if (this.stateT > 2.4) { this.state = 'dead'; this.obj.visible = false; }
        break;
    }

    this.updateRoots(dt, knight, map, hit);
    this.updateWave(dt, knight, map, hit);

    // Swipe telegraph: a red sector in front that fills during the windup.
    if (this.state === 'swipeUp') {
      const k = Math.min(1, this.stateT / (0.8 * fast));
      this.sector.position.set(p.x, 0.07, p.z);
      this.sector.rotation.y = this.facing;
      this.sector.scale.setScalar(SWIPE_R * (0.5 + 0.5 * k));
      this.warnMat.opacity = 0.25 + 0.45 * k;
    } else this.warnMat.opacity = Math.max(0, this.warnMat.opacity - dt * 5);
    this.sector.visible = this.warnMat.opacity > 0.01;

    if (this.alive) map.polluteCircle(p.x, p.z, 1.6, dt * 0.5);
    this.obj.rotation.y = this.facing;
    const glow = this.state === 'recover' ? 1 : this.phase === 3 ? 0.55 + 0.35 * Math.sin(this.t * 9) : this.state === 'pulseUp' ? this.stateT : 0.25 + 0.1 * Math.sin(this.t * 3);
    this.heartMat.opacity = Math.min(1, glow);
    this.heart.scale.setScalar(1 + glow * 0.6 + (this.state === 'pulseUp' ? Math.sin(this.t * 22) * 0.25 : 0));
    const tele = this.state === 'swipeUp' || this.state === 'rootsUp' || this.state === 'pulseUp' ? 0.12 : 0;
    for (const m of this.mats) m.emissive.setRGB(this.flash > 0 ? 0.9 : tele * 0.6 + 0.02 * (this.phase - 1), this.flash > 0 ? 0.9 : 0.01, this.flash > 0 ? 0.9 : tele + 0.04 * (this.phase - 1));
    this.animate(dt);
  }

  /** One ring under Wren plus a few around her (more in phase 3). */
  private placeRoots(x: number, z: number, map: ShrineMap) {
    this.rootN = this.phase === 3 ? ROOT_SITES : 4;
    this.roots[0].set(x, z);
    const a0 = Math.random() * Math.PI * 2;
    for (let i = 1; i < this.rootN; i++) {
      const a = a0 + (i / (this.rootN - 1)) * Math.PI * 2, r = 2.2 + Math.random() * 1.2;
      this.roots[i].set(x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (!map.walkable(this.roots[i].x, this.roots[i].y)) this.roots[i].copy(this.roots[0]);
    }
    this.rootT = 0;
  }

  private updateRoots(dt: number, knight: Knight, map: ShrineMap, hit: (x: number, z: number) => void) {
    if (this.rootT < 0) return;
    const ERUPT = 1.0, HOLD = 0.7, SINK = 0.35;
    const prev = this.rootT;
    this.rootT += dt;
    const t = this.rootT;
    this.rootMat.opacity = t < ERUPT ? 0.3 + 0.5 * (t / ERUPT) + 0.15 * Math.sin(t * 30) : Math.max(0, 0.6 - (t - ERUPT) * 2);
    for (let i = 0; i < ROOT_SITES; i++) {
      const r = this.rootRings[i];
      r.visible = i < this.rootN && this.rootMat.opacity > 0.01;
      if (r.visible) { r.position.set(this.roots[i].x, 0.08, this.roots[i].y); r.scale.setScalar(ROOT_R * (t < ERUPT ? 0.5 + 0.5 * t / ERUPT : 1)); }
    }
    if (prev < ERUPT && t >= ERUPT) {
      const kp = knight.pos;
      for (let i = 0; i < this.rootN; i++) {
        const c = this.roots[i];
        map.polluteCircle(c.x, c.y, ROOT_R, 0.6);
        if (!knight.airborne && Math.hypot(kp.x - c.x, kp.z - c.y) < ROOT_R + 0.2) { hit(c.x, c.y); break; }
      }
      this.onImpact(this.roots[0].x, this.roots[0].y, false);
    }
    const h = t < ERUPT ? 0 : t < ERUPT + 0.12 ? (t - ERUPT) / 0.12 : t < ERUPT + HOLD ? 1 : Math.max(0, 1 - (t - ERUPT - HOLD) / SINK);
    if (h <= 0.001) { this.spikes.count = 0; if (t > ERUPT + HOLD + SINK) { this.rootT = -1; for (const r of this.rootRings) r.visible = false; } return; }
    let n = 0;
    for (let i = 0; i < this.rootN; i++) for (let s = 0; s < SPIKES; s++) {
      const o = this.spikeOff[i * SPIKES + s];
      this.eu.set(o.z, i + s, -o.z * 0.7);
      this.qa.setFromEuler(this.eu);
      this.va.set(this.roots[i].x + o.x, -0.1, this.roots[i].y + o.y);
      this.vb.set(1, h * o.w * (s === 0 ? 1.4 : 1), 1);
      this.spikes.setMatrixAt(n++, this.m4.compose(this.va, this.qa, this.vb));
    }
    this.spikes.count = n;
    this.spikes.instanceMatrix.needsUpdate = true;
  }

  /** Expanding blight ring: grounded Wren inside the band is hit (jump over it). */
  private updateWave(dt: number, knight: Knight, map: ShrineMap, hit: (x: number, z: number) => void) {
    if (this.waveR < 0) { this.wave.visible = false; return; }
    this.waveR += dt * WAVE_SPEED;
    const k = this.waveR / WAVE_MAX;
    if (k >= 1) { this.waveR = -1; this.wave.visible = false; return; }
    this.wave.visible = true;
    this.wave.position.set(this.waveX, 0.1, this.waveZ);
    this.wave.scale.setScalar(this.waveR);
    this.waveMat.opacity = 0.85 * (1 - k * k);
    const kd = Math.hypot(knight.pos.x - this.waveX, knight.pos.z - this.waveZ);
    if (!this.waveHit && !knight.airborne && Math.abs(kd - this.waveR) < WAVE_BAND) { this.waveHit = true; hit(this.waveX, this.waveZ); }
    map.polluteCircle(this.waveX + Math.sin(this.t * 7) * this.waveR, this.waveZ + Math.cos(this.t * 7) * this.waveR, 1, dt * 2);
  }

  // ---------- procedural posing (model space: +z forward, +y up, left = +x) ----------
  private animate(dt: number) {
    if (!this.model) return;
    const P = this.P, k = this.stateT, w = Math.sin(this.walkPhase);
    const set = (n: string, x: number, y: number, z: number) => P[n].set(x, y, z).normalize();
    const walking = this.state === 'walk';
    // Base: hunched, claws forward, legs stepping when walking.
    set('Spine', 0, 1, 0.12); set('Chest', 0, 1, 0.22); set('Neck', 0, 1, 0.3);
    set('LUp', 0.55, -1, 0.25 - w * 0.25 * +walking); set('LFore', 0.25, -0.7, 0.75);
    set('RUp', -0.55, -1, 0.25 + w * 0.25 * +walking); set('RFore', -0.25, -0.7, 0.75);
    for (const [n, sg] of [['L', 1], ['R', -1]] as const) {
      const sw = walking ? w * sg : 0;
      set(`${n}Thigh`, sg * 0.18, -1, sw * 0.5 + 0.05);
      set(`${n}Shin`, sg * 0.06, -1, sw * 0.5 - Math.max(0, sw) * 0.6 - 0.05);
    }
    let crouch = walking ? Math.abs(w) * 0.06 : 0;
    const A = this.arm > 0 ? 'L' : 'R', sa = this.arm; // the swiping arm and its side sign
    switch (this.state) {
      case 'swipeUp': {
        const e = Math.min(1, k / 0.45);
        set('Spine', -0.15 * sa * e, 1, 0.05); set('Chest', -0.25 * sa * e, 1, -0.1 * e);
        P[`${A}Up`].lerp(this.va.set(sa * 0.8, 0.7, -0.45).normalize(), e).normalize();
        P[`${A}Fore`].lerp(this.va.set(sa * 0.2, 1, 0.1).normalize(), e).normalize();
        break;
      }
      case 'swipe': {
        const e = Math.min(1, k / 0.12);
        set('Spine', 0.2 * sa * e, 1, 0.4); set('Chest', 0.35 * sa * e, 1, 0.5);
        set(`${A}Up`, sa * (0.8 - 1.5 * e), -0.25, 1);
        set(`${A}Fore`, sa * (0.5 - 1.4 * e), -0.45, 1);
        crouch = 0.12;
        break;
      }
      case 'rootsUp': {
        const e = Math.min(1, k / 0.5);
        set('Spine', 0, 1, -0.15 * e); set('Chest', 0, 1, -0.2 * e); set('Neck', 0, 1, -0.1 * e);
        P.LUp.lerp(this.va.set(0.3, 1, 0.1).normalize(), e).normalize(); P.LFore.lerp(this.va.set(-0.15, 1, 0.2).normalize(), e).normalize();
        P.RUp.lerp(this.va.set(-0.3, 1, 0.1).normalize(), e).normalize(); P.RFore.lerp(this.va.set(0.15, 1, 0.2).normalize(), e).normalize();
        break;
      }
      case 'rootsSlam':
        set('Spine', 0, 1, 0.9); set('Chest', 0, 1, 0.8); set('Neck', 0, 1, 0.6);
        set('LUp', 0.2, -0.6, 1); set('LFore', 0.05, -1, 0.4); set('RUp', -0.2, -0.6, 1); set('RFore', -0.05, -1, 0.4);
        set('LThigh', 0.35, -1, 0.35); set('LShin', 0.1, -1, -0.25); set('RThigh', -0.35, -1, 0.35); set('RShin', -0.1, -1, -0.25);
        crouch = 0.5;
        break;
      case 'pulseUp': {
        const e = Math.min(1, k / 0.6), q = Math.sin(this.t * 30) * 0.04 * e;
        set('Spine', q, 1, 0.45 * e); set('Chest', -q, 1, 0.55 * e); set('Neck', 0, 1, 0.5);
        set('LUp', 0.35, -0.5, 0.7); set('LFore', -0.9, 0.15, 0.4); set('RUp', -0.35, -0.5, 0.7); set('RFore', 0.9, 0.15, 0.4);
        set('LThigh', 0.3, -1, 0.3); set('LShin', 0.1, -1, -0.2); set('RThigh', -0.3, -1, 0.3); set('RShin', -0.1, -1, -0.2);
        crouch = 0.35 * e;
        break;
      }
      case 'pulse':
        set('Spine', 0, 1, -0.2); set('Chest', 0, 1, -0.35); set('Neck', 0, 1, -0.3);
        set('LUp', 1, 0.25, -0.1); set('LFore', 1, 0.35, 0.1); set('RUp', -1, 0.25, -0.1); set('RFore', -1, 0.35, 0.1);
        break;
      case 'roar': {
        const e = Math.min(1, k / 0.5), sh = Math.sin(this.t * 40) * 0.03 * e;
        set('Spine', sh, 1, -0.2 * e); set('Chest', -sh, 1, -0.35 * e); set('Neck', 0, 1, -0.7 * e);
        set('LUp', 0.85, 0.6 * e, -0.2); set('LFore', 0.6, 0.9, 0.2); set('RUp', -0.85, 0.6 * e, -0.2); set('RFore', -0.6, 0.9, 0.2);
        break;
      }
      case 'recover':
        set('Spine', 0, 1, 0.55); set('Chest', 0, 1, 0.45); set('Neck', 0, 1, 0.1);
        set('LUp', 0.25, -1, 0.35); set('LFore', 0.1, -1, 0.3); set('RUp', -0.25, -1, 0.35); set('RFore', -0.1, -1, 0.3);
        crouch = 0.15;
        break;
      case 'dying': {
        const e = Math.min(1, k / 0.8);
        set('Spine', 0, 1, 0.3 + 0.9 * e); set('Chest', 0, 1, 0.6 * e); set('Neck', 0, 1, -0.4);
        set('LUp', 0.9, 0.3, -0.3); set('RUp', -0.9, 0.3, -0.3);
        crouch = 0.6 * e;
        break;
      }
    }
    const blend = 1 - Math.exp(-dt * (this.state === 'swipe' || this.state === 'pulse' ? 30 : 9));
    const modelInv = this.qm.copy(this.model.getWorldQuaternion(this.qa)).invert();
    for (const n of ORDER) {
      const L = this.limbs[n];
      if (!L) continue;
      const parentQ = L.bone.parent!.getWorldQuaternion(this.qb).premultiply(modelInv);
      const tl = this.va.copy(P[n]).applyQuaternion(parentQ.invert());
      const cur = this.vb.copy(L.dir).applyQuaternion(L.rest);
      L.bone.quaternion.slerp(this.qa.setFromUnitVectors(cur, tl).multiply(L.rest), blend);
      L.bone.updateMatrixWorld(true);
    }
    // Head tendrils writhe, harder when enraged.
    const amp = 0.12 + 0.08 * this.phase;
    for (const td of this.tendrils) {
      this.eu.set(Math.sin(this.t * 3 + td.seed) * amp, 0, Math.cos(this.t * 2.3 + td.seed) * amp);
      td.bone.quaternion.copy(td.rest).multiply(this.qa.setFromEuler(this.eu));
    }
    // Keep the lowest foot on the ground whatever the legs do.
    this.model.position.y = 0;
    this.model.updateMatrixWorld(true);
    let low = Infinity;
    for (const a of this.ankles) low = Math.min(low, a.getWorldPosition(this.va).y - this.obj.position.y);
    if (low < Infinity) this.model.position.y = 0.06 * SCALE - low - crouch * 0.04;
  }
}
