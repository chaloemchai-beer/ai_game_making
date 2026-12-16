import * as THREE from 'three';
import { toStandard } from './pbr';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ShrineMap } from './map';
import type { Knight } from './knight';

type State = 'dormant' | 'walk' | 'windup' | 'slam' | 'recover' | 'chargeUp' | 'charge' | 'dying' | 'dead';
export type HuskHit = 'armor' | 'hit' | 'kill' | null;

const MAX_HP = 12;
const SCALE = 3; // the Tripo model is ~0.92 m tall -> ~2.8 units, towering over Wren
const SLAM_R = 2.6, SLAM_REACH = 1.6;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

interface Limb { bone: THREE.Bone; rest: THREE.Quaternion; dir: THREE.Vector3 }

/**
 * Thorn Husk, the first miniboss (guards the north beacon). Slow and armored at the front:
 * hits from behind or during its stagger after a slam do full damage. Below half HP it charges.
 * The Tripo model has a Mixamo skeleton but no clips, so poses are aimed bone by bone in code.
 */
export class ThornHusk {
  obj = new THREE.Group();
  hp = MAX_HP;
  state: State = 'dead';
  facing = 0;
  onSlam: () => void = () => {};
  private model: THREE.Object3D | null = null;
  private mats: THREE.MeshStandardMaterial[] = [];
  private limbs: Record<string, Limb> = {};
  private side = 1; // +1 if the model's left arm points to +x
  private t = 0; private stateT = 0; private flash = 0; private walkPhase = 0;
  private cx = 0; private cz = 0; private home = new THREE.Vector2();
  private warn: THREE.Mesh;
  private warnMat = new THREE.MeshBasicMaterial({ color: 0xff3a4a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  // scratch
  private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); private va = new THREE.Vector3(); private vb = new THREE.Vector3();
  private pose: Record<string, THREE.Vector3> = {};

  get pos() { return this.obj.position; }
  get alive() { return this.state !== 'dead' && this.state !== 'dying'; }
  get engaged() { return this.alive && this.state !== 'dormant'; }
  get hpFrac() { return Math.max(0, this.hp / MAX_HP); }

  constructor(scene: THREE.Scene) {
    this.warn = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), this.warnMat);
    this.warn.scale.setScalar(SLAM_R);
    scene.add(this.obj, this.warn);
    this.obj.visible = false;
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/thorn_husk.glb`, (gltf) => this.setup(gltf.scene));
  }

  private setup(m: THREE.Object3D) {
    m.scale.setScalar(SCALE);
    m.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const mat = toStandard(mesh.material as THREE.Material, { emissive: 0x000000 });
      mesh.material = mat;
      this.mats.push(mat);
    });
    this.obj.add(m);
    this.model = m;
    m.updateMatrixWorld(true);
    const bones: Record<string, THREE.Bone> = {};
    m.traverse((o) => { if ((o as THREE.Bone).isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o as THREE.Bone; });
    const link = (name: string, child: string) => {
      const b = bones[name], c = bones[child];
      if (b && c) this.limbs[name] = { bone: b, rest: b.quaternion.clone(), dir: c.position.clone().normalize() };
    };
    link('Spine', 'Spine1'); link('Spine2', 'Neck'); link('Neck', 'Head');
    for (const s of ['Left', 'Right']) {
      link(`${s}Arm`, `${s}ForeArm`); link(`${s}ForeArm`, `${s}Hand`);
      link(`${s}UpLeg`, `${s}Leg`); link(`${s}Leg`, `${s}Foot`);
    }
    const la = bones.LeftArm, lf = bones.LeftForeArm;
    if (la && lf) this.side = Math.sign(lf.getWorldPosition(this.va).x - la.getWorldPosition(this.vb).x) || 1;
  }

  spawn(x: number, z: number) {
    this.home.set(x, z);
    this.obj.position.set(x, 0, z);
    this.obj.scale.setScalar(1);
    this.obj.visible = true;
    this.hp = MAX_HP;
    this.facing = 0;
    this.set('dormant');
    for (const m of this.mats) { m.transparent = false; m.opacity = 1; }
  }

  clear() { this.state = 'dead'; this.obj.visible = false; this.warnMat.opacity = 0; }

  private set(s: State) { this.state = s; this.stateT = 0; }

  /** Parried: a long stagger (the vulnerable 'recover' state, held for `secs`). */
  stagger(secs: number) { if (!this.alive) return; this.set('recover'); this.stateT = (this.hp < MAX_HP / 2 ? 1.0 : 1.4) - secs; this.warnMat.opacity = 0; }

  /** Slash from (x, z) facing angle. Front hits glance off the thorn armor. */
  slash(x: number, z: number, angle: number, range: number, half: number): HuskHit {
    if (!this.alive) return null;
    const p = this.pos, d = Math.hypot(p.x - x, p.z - z);
    if (d > range + 1.1) return null;
    const a = Math.atan2(p.x - x, p.z - z);
    if (d > 1.6 && Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) > half) return null;
    // Where did the blow land, relative to the husk's facing? 0 = in front of it.
    const from = Math.atan2(x - p.x, z - p.z), rel = Math.abs(Math.atan2(Math.sin(from - this.facing), Math.cos(from - this.facing)));
    const staggered = this.state === 'recover';
    const dmg = staggered ? 1.5 : rel < 1.0 ? 0.34 : 1;
    this.hp -= dmg;
    this.flash = 0.14;
    if (this.state === 'dormant') this.set('walk');
    if (this.hp <= 0) { this.set('dying'); this.warnMat.opacity = 0; return 'kill'; }
    return dmg < 1 ? 'armor' : 'hit';
  }

  /** hit(x, z) hurts the knight from that point. Returns true on the frame it slams the ground. */
  update(dt: number, knight: Knight, map: ShrineMap, hit: (x: number, z: number) => void): boolean {
    if (this.state === 'dead') return false;
    this.t += dt; this.stateT += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = this.pos, kp = knight.pos;
    const dx = kp.x - p.x, dz = kp.z - p.z, d = Math.hypot(dx, dz) || 1;
    const toward = Math.atan2(dx, dz);
    const turn = (rate: number) => { this.facing += Math.atan2(Math.sin(toward - this.facing), Math.cos(toward - this.facing)) * Math.min(1, dt * rate); };
    const step = (speed: number) => {
      const nx = p.x + Math.sin(this.facing) * speed * dt, nz = p.z + Math.cos(this.facing) * speed * dt;
      if (map.walkable(nx, nz)) { p.x = nx; p.z = nz; return true; }
      return false;
    };
    const enraged = this.hp < MAX_HP / 2;
    let slammed = false;

    switch (this.state) {
      case 'dormant':
        if (d < 9) this.set('walk');
        break;
      case 'walk':
        turn(2.2);
        if (Math.hypot(p.x - this.home.x, p.z - this.home.y) > 13 && d > 6) { this.facing = Math.atan2(this.home.x - p.x, this.home.y - p.z); step(2.2); }
        else if (d > 2.6) step(enraged ? 2.6 : 2.0);
        this.walkPhase += dt * (enraged ? 5.5 : 4.5);
        if (d < 3.2 && this.stateT > 0.5) this.set('windup');
        else if (enraged && d > 5 && d < 11 && this.stateT > 2.5) this.set('chargeUp');
        break;
      case 'windup':
        turn(1.2);
        if (this.stateT > (enraged ? 0.75 : 0.95)) this.set('slam');
        break;
      case 'slam':
        if (this.stateT - dt <= 0) {
          slammed = true;
          this.cx = p.x + Math.sin(this.facing) * SLAM_REACH; this.cz = p.z + Math.cos(this.facing) * SLAM_REACH;
          if (Math.hypot(kp.x - this.cx, kp.z - this.cz) < SLAM_R + 0.3) hit(this.cx, this.cz);
          map.polluteCircle(this.cx, this.cz, SLAM_R, 0.8);
          this.onSlam();
        }
        if (this.stateT > 0.25) this.set('recover');
        break;
      case 'recover':
        if (this.stateT > (enraged ? 1.0 : 1.4)) this.set('walk');
        break;
      case 'chargeUp':
        turn(4);
        if (this.stateT > 0.7) this.set('charge');
        break;
      case 'charge':
        this.walkPhase += dt * 9;
        if (!step(10) || this.stateT > 0.9) { this.set('recover'); break; }
        if (d < 1.6) { hit(p.x, p.z); this.set('recover'); }
        break;
      case 'dying':
        p.y = -this.stateT * 1.4;
        this.obj.scale.setScalar(Math.max(0.01, 1 - this.stateT * 0.5));
        if (this.stateT > 1.4) { this.state = 'dead'; this.obj.visible = false; }
        break;
    }

    // Slam warning ring grows during the windup.
    if (this.state === 'windup') {
      const k = Math.min(1, this.stateT / 0.9);
      this.warn.position.set(p.x + Math.sin(this.facing) * SLAM_REACH, 0.06, p.z + Math.cos(this.facing) * SLAM_REACH);
      this.warn.scale.setScalar(SLAM_R * (0.4 + 0.6 * k));
      this.warnMat.opacity = 0.35 + 0.45 * k;
    } else this.warnMat.opacity = Math.max(0, this.warnMat.opacity - dt * 4);

    if (this.alive) map.polluteCircle(p.x, p.z, 1.2, dt * 0.4);
    this.obj.rotation.y = this.facing;
    for (const m of this.mats) m.emissive.setRGB(this.flash > 0 ? 0.9 : this.state === 'windup' ? 0.25 : 0, this.flash > 0 ? 0.9 : 0.02, this.flash > 0 ? 0.9 : 0.05);
    this.animate(dt);
    return slammed;
  }

  // ---------- procedural posing (model space: +z forward, +y up) ----------
  private animate(dt: number) {
    if (!this.model) return;
    const s = this.side, P = this.pose, w = Math.sin(this.walkPhase), k = this.stateT;
    const set = (name: string, x: number, y: number, z: number) => (P[name] ??= new THREE.Vector3()).set(x, y, z).normalize();
    // Default: hunched walk, arms hanging forward.
    set('Spine', 0, 1, 0.18); set('Spine2', 0, 1, 0.25); set('Neck', 0, 1, 0.3);
    for (const [n, sg] of [['Left', 1], ['Right', -1]] as const) {
      const sw = w * sg * (this.state === 'walk' || this.state === 'charge' ? 1 : 0);
      set(`${n}Arm`, s * sg * 0.45, -1, 0.25 - sw * 0.4);
      set(`${n}ForeArm`, s * sg * 0.2, -1, 0.6);
      set(`${n}UpLeg`, s * sg * 0.12, -1, sw * 0.45);
      set(`${n}Leg`, s * sg * 0.05, -1, sw * 0.45 - Math.max(0, sw) * 0.5);
    }
    if (this.state === 'windup') {
      const e = Math.min(1, k / 0.6);
      set('Spine', 0, 1, -0.35 * e); set('Spine2', 0, 1, -0.3 * e);
      for (const [n, sg] of [['Left', 1], ['Right', -1]] as const) {
        P[`${n}Arm`].lerp(v(s * sg * 0.25, 1, -0.25), e).normalize();
        P[`${n}ForeArm`].lerp(v(-s * sg * 0.15, 1, -0.4), e).normalize();
      }
    } else if (this.state === 'slam' || (this.state === 'recover' && k < 0.5)) {
      set('Spine', 0, 1, 0.75); set('Spine2', 0, 1, 0.6); set('Neck', 0, 1, 0.5);
      for (const [n, sg] of [['Left', 1], ['Right', -1]] as const) {
        set(`${n}Arm`, s * sg * 0.15, -0.5, 1); set(`${n}ForeArm`, s * sg * 0.05, -1, 0.5);
        set(`${n}UpLeg`, s * sg * 0.3, -1, 0.15); set(`${n}Leg`, s * sg * 0.1, -1, -0.1);
      }
    } else if (this.state === 'recover') {
      set('Spine', 0, 1, 0.55); set('Neck', 0, 1, 0.1); // staggered: slumped, head up
    } else if (this.state === 'chargeUp' || this.state === 'charge') {
      set('Spine', 0, 1, 0.7); set('Spine2', 0, 1, 0.5);
      for (const [n, sg] of [['Left', 1], ['Right', -1]] as const) set(`${n}Arm`, s * sg * 0.5, -0.6, -0.7);
    }
    const blend = 1 - Math.exp(-dt * (this.state === 'slam' ? 40 : 10));
    const modelInv = this.model.getWorldQuaternion(this.qa).invert().clone();
    for (const name of ['Spine', 'Spine2', 'Neck', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm']) {
      const L = this.limbs[name], target = P[name];
      if (!L || !target) continue;
      // Parent orientation in model space, then aim the bone's rest direction at the target.
      const parentQ = L.bone.parent!.getWorldQuaternion(this.qb).premultiply(modelInv);
      const tl = this.va.copy(target).applyQuaternion(parentQ.invert());
      const cur = this.vb.copy(L.dir).applyQuaternion(L.rest);
      const want = this.qa.setFromUnitVectors(cur, tl).multiply(L.rest);
      L.bone.quaternion.slerp(want, blend);
      L.bone.updateMatrixWorld(true);
    }
    // Body bob while walking; slam drops the hips.
    this.model.position.y = -0.13 + (this.state === 'walk' ? Math.abs(w) * 0.08 : this.state === 'slam' ? -0.12 : 0); // posed legs bend, keep feet on the ground
  }
}
