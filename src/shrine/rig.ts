import * as THREE from 'three';

/**
 * Pose-driven animation for every monster with a humanoid rig (none of the Tripo models ship with clips).
 * A pose is a flat array: 11 limb directions in model space, then 6 whole-body numbers. Tracks of key poses
 * are sampled, eased into the current pose, and solved onto the bones with plain quaternion math (no world
 * matrix walks), so a pack of sixteen stays cheap.
 */
export type V3 = [number, number, number];
export type Pose = Float32Array;
export type Ease = 'in' | 'out' | 'io';
/** [seconds, pose, easing into it] */
export type Track = [number, Pose, Ease][];

const LIMBS = ['sp', 'ch', 'nk', 'la', 'lf', 'ra', 'rf', 'lt', 'ls', 'rt', 'rs'] as const;
const NUMS = ['tw', 'spin', 'pitch', 'roll', 'hop', 'plant'] as const;
type LimbKey = (typeof LIMBS)[number];
export type PoseDef = Partial<Record<LimbKey, V3>> & Partial<Record<(typeof NUMS)[number], number>>;
export const SIZE = 39, TW = 33, SPIN = 34, PITCH = 35, ROLL = 36, HOP = 37, PLANT = 38;
export const at = (k: LimbKey) => LIMBS.indexOf(k) * 3;

/** x: + toward its left; y up; z forward. tw: chest turn to its left; pitch: + forward; plant: 1 = feet on the ground. */
const BASE: Required<PoseDef> = {
  sp: [0, 1, 0.2], ch: [0, 1, 0.28], nk: [0, 1, 0.05], la: [0.5, -1, 0.22], lf: [0.15, -0.8, 0.6], ra: [-0.5, -1, 0.22], rf: [-0.15, -0.8, 0.6],
  lt: [0.2, -1, 0.22], ls: [0.1, -1, -0.16], rt: [-0.2, -1, 0.12], rs: [-0.1, -1, -0.2], tw: 0, spin: 0, pitch: 0, roll: 0, hop: 0, plant: 1,
};
export function pose(...defs: PoseDef[]): Pose {
  const d = Object.assign({}, BASE, ...defs) as Required<PoseDef>, a = new Float32Array(SIZE);
  LIMBS.forEach((k, i) => { const v = d[k], l = Math.hypot(...v) || 1; a[i * 3] = v[0] / l; a[i * 3 + 1] = v[1] / l; a[i * 3 + 2] = v[2] / l; });
  NUMS.forEach((k, i) => { a[TW + i] = d[k]; });
  return a;
}
const E = { in: (x: number) => x * x * x, out: (x: number) => 1 - (1 - x) ** 3, io: (x: number) => x * x * (3 - 2 * x) };

/** Samples a track at `t` seconds into `out`. */
export function sample(tr: Track, t: number, out: Pose) {
  let i = 0;
  while (i < tr.length - 2 && t >= tr[i + 1][0]) i++;
  const [t0, a] = tr[i], [t1, b, e] = tr[Math.min(i + 1, tr.length - 1)], f = t1 > t0 ? E[e](Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))) : 1;
  for (let k = 0; k < SIZE; k++) out[k] = a[k] + (b[k] - a[k]) * f;
  return out;
}

/** Adds a stepping gait over a pose: legs, counter-swinging arms, hip roll. */
export function gait(out: Pose, phase: number, amt: number, stride = 0.5, arms = 0.5) {
  if (amt < 0.01) return;
  for (let side = 0; side < 2; side++) {
    const sg = side ? -1 : 1, th = side ? 27 : 21, sh = th + 3, ar = side ? 15 : 9, ph = phase + (side ? Math.PI : 0);
    const s = Math.sin(ph), a = stride * s + 0.12, b = a - 0.25 - Math.max(0, Math.cos(ph)) ** 1.5 * (0.7 + stride);
    out[th] += (sg * 0.18 - out[th]) * amt; out[th + 1] += (-Math.cos(a) - out[th + 1]) * amt; out[th + 2] += (Math.sin(a) - out[th + 2]) * amt;
    out[sh] += (sg * 0.1 - out[sh]) * amt; out[sh + 1] += (-Math.cos(b) - out[sh + 1]) * amt; out[sh + 2] += (Math.sin(b) - out[sh + 2]) * amt;
    out[ar + 2] -= s * arms * amt;
  }
  out[TW] += Math.sin(phase) * 0.22 * amt;
  out[ROLL] += Math.sin(phase) * 0.07 * amt;
}

/** limb -> [bone, the child it points at, posed ancestor] */
export type BoneMap = Record<string, [string, string, string?]>;
const MIXAMO: BoneMap = {
  sp: ['Spine', 'Spine1'], ch: ['Spine2', 'Neck', 'sp'], nk: ['Neck', 'Head', 'ch'],
  la: ['LeftArm', 'LeftForeArm', 'ch'], lf: ['LeftForeArm', 'LeftHand', 'la'], ra: ['RightArm', 'RightForeArm', 'ch'], rf: ['RightForeArm', 'RightHand', 'ra'],
  lt: ['LeftUpLeg', 'LeftLeg'], ls: ['LeftLeg', 'LeftFoot', 'lt'], rt: ['RightUpLeg', 'RightLeg'], rs: ['RightLeg', 'RightFoot', 'rt'],
};
interface Joint { key: string; o: number; bone: THREE.Object3D; rest: THREE.Quaternion; dir: THREE.Vector3; link: THREE.Quaternion; up: Joint | null; q: THREE.Quaternion }
interface Foot { bone: THREE.Object3D; rest: THREE.Quaternion; dir: THREE.Vector3; link: THREE.Quaternion; up: Joint; sg: number }
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export const boneKey = (n: string) => n.replace(/^mixamorig:?/, '').replace(/[^A-Za-z0-9_]/g, '');

export class Rig {
  readonly cur: Pose = pose();
  readonly want: Pose = pose();
  readonly bones: Record<string, THREE.Object3D> = {};
  private joints: Joint[] = [];
  private feet: Foot[] = [];
  private legs: { hip: THREE.Vector3; l1: number; l2: number; t: number; s: number }[] = [];
  private s = 1; private hipH = 1; private ankle = 0.1;

  /** `model` must already carry its scale; it ends up standing on its parent's origin. */
  constructor(readonly model: THREE.Object3D, map: BoneMap = MIXAMO) {
    const root = model.parent;
    model.removeFromParent();
    model.position.set(0, 0, 0); model.rotation.set(0, 0, 0);
    model.updateMatrixWorld(true);
    model.traverse((o) => { this.bones[boneKey(o.name)] ??= o; });
    const B = this.bones, pos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()), by: Record<string, Joint> = {};
    const linkOf = (b: THREE.Object3D, up: Joint | null) => { const q = new THREE.Quaternion(); for (let p = b.parent; p && p !== model && p !== up?.bone; p = p.parent) q.premultiply(p.quaternion); return q; };
    for (const key of LIMBS) {
      const [b, c, u] = map[key], bone = B[b], child = B[c];
      if (!bone || !child) continue;
      const up = u ? by[u] ?? null : null, rest = bone.quaternion.clone();
      const j: Joint = { key, o: at(key), bone, rest, dir: child.position.clone().normalize().applyQuaternion(rest), link: linkOf(bone, up), up, q: new THREE.Quaternion() };
      by[key] = j; this.joints.push(j);
    }
    if (by.lt && by.rt) {
      const l = pos(by.lt.bone), r = pos(by.rt.bone);
      this.s = Math.sign(l.x - r.x) || 1;
      this.hipH = (l.y + r.y) / 2;
      let low = Infinity;
      for (const [t, sh] of [['lt', 'ls'], ['rt', 'rs']] as const) {
        const hip = pos(by[t].bone), knee = pos(by[sh].bone), foot = pos(B[map[sh][1]]);
        low = Math.min(low, foot.y);
        this.legs.push({ hip: hip.clone().sub(va.set(0, this.hipH, 0)), l1: hip.distanceTo(knee), l2: knee.distanceTo(foot), t: at(t), s: at(sh) });
      }
      this.ankle = low;
      for (const [n, k, sg] of [['LeftFoot', 'ls', 1], ['RightFoot', 'rs', -1]] as const) {
        const f = B[n], toe = B[n.replace('Foot', 'ToeBase')];
        if (f && toe) this.feet.push({ bone: f, rest: f.quaternion.clone(), dir: toe.position.clone().normalize().applyQuaternion(f.quaternion), link: linkOf(f, by[k]), up: by[k], sg });
      }
    }
    root?.add(model);
  }

  /** Eases the current pose toward `want` (rate per second; Infinity snaps) and writes the bones. */
  update(dt: number, rate = 12) {
    const c = this.cur, w = this.want, k = rate === Infinity ? 1 : 1 - Math.exp(-dt * rate);
    for (let i = 0; i < SIZE; i++) {
      if (i === SPIN || i === PITCH) c[i] = w[i]; // turns follow the track exactly, so a finished one never unwinds
      else c[i] += (w[i] - c[i]) * k;
    }
    const s = this.s, m = this.model;
    for (const j of this.joints) {
      const pq = j.up ? qa.copy(j.up.q).multiply(j.link) : qa.copy(j.link);
      va.set(c[j.o] * s, c[j.o + 1], c[j.o + 2]).normalize().applyQuaternion(qb.copy(pq).invert());
      j.bone.quaternion.setFromUnitVectors(j.dir, va).multiply(j.rest);
      j.q.copy(pq).multiply(j.bone.quaternion);
      const tw = j.key === 'sp' ? 0.4 : j.key === 'ch' ? 0.6 : 0;
      if (tw && c[TW]) { // chest turn about the vertical
        j.q.premultiply(qc.setFromAxisAngle(UP, c[TW] * s * tw));
        j.bone.quaternion.copy(qb).multiply(j.q);
      }
    }
    for (const f of this.feet) {
      const pq = qa.copy(f.up.q).multiply(f.link);
      va.set(f.sg * s * 0.22, -0.4 - 0.9 * (1 - c[PLANT]), 1).normalize().applyQuaternion(qb.copy(pq).invert());
      f.bone.quaternion.setFromUnitVectors(f.dir, va).multiply(f.rest);
    }
    // Whole body turns about the hips; the lower foot stays on the ground.
    m.rotation.set(c[PITCH], c[SPIN] * s, c[ROLL], 'YXZ');
    let low = Infinity;
    for (const L of this.legs) {
      va.set(c[L.t] * s, c[L.t + 1], c[L.t + 2]).normalize().multiplyScalar(L.l1);
      va.add(vb.set(c[L.s] * s, c[L.s + 1], c[L.s + 2]).normalize().multiplyScalar(L.l2)).add(L.hip).applyEuler(m.rotation);
      low = Math.min(low, va.y);
    }
    const y = this.hipH + (low < Infinity ? (this.ankle - low - this.hipH) * c[PLANT] : 0) + c[HOP] * this.hipH;
    va.set(0, this.hipH, 0).applyEuler(m.rotation);
    m.position.set(-va.x, y - va.y, -va.z);
  }
}
