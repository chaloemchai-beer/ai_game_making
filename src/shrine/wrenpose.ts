import * as THREE from 'three';
import { MOVES, type Pose, type V3 } from './wrenmoves';

interface Limb { bone: THREE.Bone; rest: THREE.Quaternion; dir: THREE.Vector3 }

/** Bones posed in code, parents first so each aim sees its parent's new orientation. */
const ORDER = ['Spine', 'Spine2', 'Neck', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'];
const CHILD: Record<string, string> = {
  Spine: 'Spine1', Spine2: 'Neck', Neck: 'Head',
  LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', LeftFoot: 'LeftToeBase', RightFoot: 'RightToeBase',
  LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand',
};
const STEP = 0.95; // world units per step, about what Wren's legs reach
const RUN_STEP = 1.55; // running stride

interface Key { arm: V3; fore: V3; sword: V3; twist: number; lean: number }
/** Charging the sword wave: blade drawn low behind her right side, shield thrust forward. */
const CHARGE: Key = { arm: [0.85, -0.35, -0.4], fore: [0.75, -0.5, -0.45], sword: [0.45, -0.5, -0.8], twist: 0.7, lean: 0.12 };
const EASE = { in: (x: number) => x * x * x, out: (x: number) => 1 - (1 - x) ** 3, io: (x: number) => x * x * (3 - 2 * x) };
/** Human gait, one cycle from mid-stance (thigh and knee flexion in radians, 8 samples, periodic). */
const GAIT = {
  walkT: [0.08, -0.16, -0.36, -0.26, 0.2, 0.5, 0.48, 0.34], walkK: [0.16, 0.12, 0.2, 0.75, 1.05, 0.72, 0.18, 0.12],
  runT: [0.12, -0.28, -0.6, -0.42, 0.3, 0.92, 0.98, 0.6], runK: [0.68, 0.46, 0.36, 1.15, 2.0, 1.75, 0.95, 0.48],
};
/** Smooth periodic lookup; `p` in cycles. */
const curve = (a: number[], p: number) => {
  const x = (p - Math.floor(p)) * 8, i = Math.floor(x), f = x - i, g = (k: number) => a[(i + k + 8) % 8], p0 = g(-1), p1 = g(0), p2 = g(1), p3 = g(2);
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
};
/** Follow-through: natural frequency (Hz) and damping of each limb's spring. Hands trail the body, legs are tight. */
const SPRING: Record<string, [number, number]> = { Spine: [7, 0.75], Spine2: [6, 0.7], Neck: [5, 0.75], LeftArm: [5.5, 0.6], LeftForeArm: [4.6, 0.55], RightArm: [6.5, 0.7], RightForeArm: [6, 0.65], sword: [7, 0.6] };
const HIP = 0.92; // m, pivot for leaning and somersaults
/** Fraction of an attack where the blade crosses the middle of its swing (when the hit lands). */
export const attackPhases = (attack: number): [number, number] => { const a = MOVES[attack]; return a ? [a.wind, a.hit] : [0, 0]; };
export const strikeAt = (attack: number) => { const a = MOVES[attack]; return a ? a.wind + (a.hit - a.wind) * 0.75 : 0; };

/**
 * Procedural idle and walk for Wren, layered over the clips. The baked Walk only moves the legs
 * (arms frozen, short stride that slides) and the Idle holds the sword arm stiffly behind her.
 * Each bone is aimed at a direction in model space (+z forward, +y up); `weight` fades the layer in and out
 * so switching to a slash or roll cross-fades from the procedural pose instead of popping.
 */
export class WrenPose {
  private limbs: Record<string, Limb> = {};
  private side = 1; // +1 if her left side is +x in model space
  private phase = 0; private speed = 0; private weight = 0; private walkW = 0; private runW = 0; private atkW = 0; private chW = 0;
  private qc = new THREE.Quaternion(); private qd = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0);
  private ka = new THREE.Vector3(); private kb = new THREE.Vector3();
  private baseY: number;
  /** Feet: ankle and toe bones with their standing heights, for pinning the lower foot to the ground. */
  private feet: { bone: THREE.Object3D; y: number }[] = [];
  private ground = 0; private plant = 1; private bank = 0; private squat = 0; private flinch = 0;
  private vel: Record<string, THREE.Vector3> = {}; private sm: Record<string, THREE.Vector3> = {};
  private accel = 0; private lastSpeed = 0; private alertW = 0; private headYaw = 0; private fidget = 4; private fidT = -1;
  /** Enemies near: she stands ready. `gaze` is the bearing of the nearest one relative to her facing, or null. */
  alert = false; gaze: number | null = null;
  /** True on the frame a running or walking foot lands. */
  footfall = false; private lastHalf = 0;
  private pv = new THREE.Vector3();
  /** Sword blade direction in the right hand's local space (from the mesh's bounds), if found. */
  private hand: THREE.Bone | null = null; private swordMesh: THREE.Mesh | null = null; private tipL = new THREE.Vector3(); private blade = new THREE.Vector3(); private swordAim = new THREE.Vector3();
  private P: Record<string, THREE.Vector3> = {};
  private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); private qm = new THREE.Quaternion();
  private va = new THREE.Vector3(); private vb = new THREE.Vector3();

  constructor(private model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const bones: Record<string, THREE.Bone> = {};
    model.traverse((o) => { if ((o as THREE.Bone).isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o as THREE.Bone; });
    for (const n of ORDER) {
      const b = bones[n], c = bones[CHILD[n]];
      if (b && c) this.limbs[n] = { bone: b, rest: b.quaternion.clone(), dir: c.position.clone().normalize() };
    }
    const l = bones.LeftUpLeg, r = bones.RightUpLeg;
    if (l && r) this.side = Math.sign(model.worldToLocal(l.getWorldPosition(this.va)).x - model.worldToLocal(r.getWorldPosition(this.vb)).x) || 1;
    this.baseY = model.position.y;
    const y0 = model.parent ? model.parent.getWorldPosition(this.va).y : 0;
    for (const n of ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase']) if (bones[n]) this.feet.push({ bone: bones[n], y: bones[n].getWorldPosition(this.va).y - y0 });
    const hand = bones.RightHand;
    const sword = hand?.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
    if (hand && sword) {
      sword.geometry.computeBoundingBox();
      const bb = sword.geometry.boundingBox!, size = bb.getSize(this.va), c = bb.getCenter(this.vb);
      const ax = size.x > size.y && size.x > size.z ? 0 : size.y > size.z ? 1 : 2;
      const sg = Math.sign(c.getComponent(ax)) || 1;
      this.tipL.copy(c).setComponent(ax, (sg > 0 ? bb.max : bb.min).getComponent(ax));
      this.blade.set(0, 0, 0).setComponent(ax, sg).transformDirection(sword.matrix);
      this.swordMesh = sword;
      this.hand = hand;
    }
    for (const n of ORDER) this.P[n] = new THREE.Vector3();
  }

  /** Call after mixer.update. `active` is true in Idle/Walk/Run; `speed` is her ground speed. */
  /** `attack` 1-4 with progress `ap` 0..1 layers a sword strike over everything else. */
  /** World position `k` of the way from the hilt (0) to the blade tip (1); false if the sword wasn't found. */
  bladePoint(out: THREE.Vector3, k = 1) {
    if (!this.swordMesh || !this.hand) return false;
    this.swordMesh.localToWorld(out.copy(this.tipL));
    if (k < 1) out.lerp(this.hand.getWorldPosition(this.vb), 1 - k);
    return true;
  }

  /** Knees absorb a landing (0..1). */
  land(k: number) { this.squat = Math.max(this.squat, k); }
  /** Recoil from a blow. */
  recoil() { this.flinch = 1; }

  update(dt: number, t: number, active: boolean, walking: boolean, speed: number, running = false, attack = 0, ap = 0, charge = 0, turn = 0) {
    this.weight += ((active || attack || charge > 0 ? 1 : 0) - this.weight) * Math.min(1, dt * 12);
    // Attack layer: snaps in, holds through the strike, eases out over the last fifth.
    const atkTarget = attack ? (ap > 0.86 ? (1 - ap) / 0.14 : 1) : 0;
    this.atkW += (atkTarget - this.atkW) * Math.min(1, dt * (attack ? 26 : 9));
    this.walkW += ((walking || running ? 1 : 0) - this.walkW) * Math.min(1, dt * 8);
    this.runW += ((running ? 1 : 0) - this.runW) * Math.min(1, dt * 6);
    this.chW += ((charge > 0 ? 1 : 0) - this.chW) * Math.min(1, dt * 14);
    this.speed += (speed - this.speed) * Math.min(1, dt * 10);
    // Two steps per cycle; cadence follows speed so the feet don't slide.
    const R = this.runW;
    this.phase += dt * Math.PI * Math.max(0.6, this.speed / (STEP + (RUN_STEP - STEP) * R));
    this.squat *= Math.exp(-dt * 7); this.flinch *= Math.exp(-dt * 6);
    this.bank += (Math.max(-0.3, Math.min(0.3, -turn * 0.045 * Math.min(1, this.speed / 6))) - this.bank) * Math.min(1, dt * 7);
    this.accel += ((this.speed - this.lastSpeed) / Math.max(dt, 0.004) - this.accel) * Math.min(1, dt * 9); this.lastSpeed = this.speed;
    this.alertW += ((this.alert ? 1 : 0) - this.alertW) * Math.min(1, dt * 5);
    const half = Math.floor(this.phase / Math.PI + 0.5);
    this.footfall = half !== this.lastHalf && this.walkW > 0.5 && !attack;
    this.lastHalf = half;
    if (this.weight < 0.01) { this.model.position.set(0, this.baseY, 0); this.model.rotation.set(0, 0, 0); this.ground = 0; return; }

    const s = this.side, P = this.P, w = this.walkW, br = Math.sin(t * 2.1);
    const A = (Math.min(0.55, 0.22 + this.speed * 0.08) * (1 - R) + 0.78 * R) * w; // arm swing, wider when running
    const gk = Math.min(1.1, 0.55 + this.speed * 0.13) * (1 - R) + R, push = Math.max(-0.16, Math.min(0.16, this.accel * 0.012)) * (1 - this.atkW); // leans into a start, back into a stop
    const set = (n: string, x: number, y: number, z: number) => P[n].set(x, y, z);
    const calm = 1 - w, shift = Math.sin(t * 0.55) * calm, look = Math.sin(t * 0.37) * Math.sin(t * 0.83) * calm; // idle: weight rolls from hip to hip, eyes wander
    const hip = Math.sin(this.phase) * w, fl = this.flinch, sq = this.squat;
    set('Spine', -0.05 * shift - 0.05 * hip * (1 - R), 1, 0.05 + 0.014 * br + 0.08 * w + 0.16 * R - 0.35 * fl + 0.45 * sq + push + 0.1 * this.alertW * calm); // lean into the run
    set('Spine2', 0.05 * shift, 1, 0.03 + 0.022 * br + 0.04 * w + 0.06 * R - 0.2 * fl);
    set('Neck', 0.16 * look, 1, -0.02 - 0.08 * w - 0.2 * R + 0.35 * fl - 0.3 * sq); // eyes stay level
    for (const [n, sg, ph] of [['Left', 1, 0], ['Right', -1, Math.PI]] as const) {
      const sp = Math.sin(this.phase + ph), cp = Math.cos(this.phase + ph);
      const cyc = (this.phase + ph) / (Math.PI * 2) + 0.5;      // 0 = mid-stance
      const th = w * gk * (curve(GAIT.walkT, cyc) * (1 - R) + curve(GAIT.runT, cyc) * R);
      const knee = 0.06 + w * gk * (curve(GAIT.walkK, cyc) * (1 - R) + curve(GAIT.runK, cyc) * R);
      const stand = n === 'Right' ? 0.03 : -0.01;                // idle: weight slightly on one leg
      const bend = 0.85 * sq; // landing: both knees fold
      set(`${n}UpLeg`, s * (sg * (0.09 + 0.06 * calm) - 0.05 * shift), -Math.cos(th + bend), Math.sin(th + bend) + stand * (1 - w));
      set(`${n}Leg`, s * (sg * 0.05 - 0.05 * shift), -Math.cos(th - knee - bend), Math.sin(th - knee - bend));
      // Heel strikes first, the sole flattens under her, then she pushes off the toes.
      const off = w * Math.max(0, cp > 0 ? -sp + 0.35 * cp : 0), heel = w * Math.max(0, sp - 0.55);
      set(`${n}Foot`, s * sg * 0.16, -0.42 - 1.5 * off + 0.9 * heel, 1);
      // Arms swing against the legs; the shield arm (left) swings less and keeps the shield in front.
      const sw = -sp * A * (n === 'Left' ? 0.9 : 1.6);
      const ra = -sp * 0.95 * R; // running arm pump, against the legs
      if (n === 'Left') {
        set('LeftArm', s * (0.3 + 0.05 * R), -1, 0.14 + sw * (1 - R) + ra + 0.01 * br);
        set('LeftForeArm', s * 0.06, -0.55 + 0.45 * R, 1); // elbow bent, shield tucked
      } else {
        set('RightArm', -s * (0.24 + 0.08 * R), -1, 0.06 + sw * (1 - R) - ra * 0.8);
        set('RightForeArm', -s * 0.04, -0.8 + 0.5 * R, 0.7 + sw * 0.6 * (1 - R) + 0.15 * R - ra * 0.4);
        // Walk: blade forward and down. Run: blade trails low behind her.
        this.swordAim.set(-s * (0.25 + 0.15 * R), -0.55 - 0.15 * R, (0.8 + sw * 0.5) * (1 - R) - 0.75 * R).normalize();
      }
    }
    // Shoulders turn against the hips; ready stance when something hunts her.
    let twist = -Math.sin(this.phase) * w * (0.15 + 0.2 * R) * s;
    const rw = this.alertW * (1 - this.atkW) * (1 - 0.65 * w) * (1 - R);
    if (rw > 0.01) {
      const b2 = Math.sin(t * 3.1) * 0.03, rdy = (n: string, x: number, y: number, z: number, k = rw) => P[n].lerp(this.ka.set(x * s, y, z).normalize(), k);
      rdy('RightArm', -0.5, -0.75, 0.3 + b2); rdy('RightForeArm', -0.25, 0.1 + b2, 1); this.swordAim.lerp(this.ka.set(0.15 * s, 0.75 + b2, 0.75).normalize(), rw).normalize();
      rdy('LeftArm', 0.35, -0.55, 0.75 + b2); rdy('LeftForeArm', -0.35, 0.3, 0.95);
      const lw = rw * (1 - w);
      rdy('LeftUpLeg', 0.2, -0.85, 0.5, lw); rdy('LeftLeg', 0.08, -1, -0.12, lw); rdy('RightUpLeg', -0.26, -0.92, -0.06, lw); rdy('RightLeg', -0.1, -0.85, -0.5, lw);
      twist -= 0.25 * s * rw;
    }
    // Left alone a while, she rolls her wrist and twirls the blade.
    if (this.alert || w > 0.05 || attack || charge > 0) { this.fidget = 5; this.fidT = -1; }
    else if (this.fidT < 0 && (this.fidget -= dt) < 0) this.fidT = 0;
    if (this.fidT >= 0) {
      this.fidT += dt;
      const f = this.fidT / 1.7, k = Math.sin(Math.min(1, f) * Math.PI) ** 0.6, a = Math.min(1, Math.max(0, (f - 0.18) / 0.6)) * Math.PI * 4;
      if (f >= 1) { this.fidT = -1; this.fidget = 7 + Math.random() * 6; }
      else {
        P.RightArm.lerp(this.ka.set(-0.55 * s, -0.7, 0.55).normalize(), k); P.RightForeArm.lerp(this.ka.set(-0.35 * s, 0.05, 1).normalize(), k);
        this.swordAim.lerp(this.ka.set(-0.25 * s, Math.cos(a + 2.4), Math.sin(a + 2.4)).normalize(), k).normalize();
        P.Neck.lerp(this.ka.set(-0.22 * s, 1, 0.16).normalize(), k);
      }
    }
    const cw = this.chW * (1 - this.atkW);
    if (cw > 0.001) {
      // Sword-wave charge: wound up to the right, shield forward, a faint tremble as power builds.
      const rx = -s, k = CHARGE, tr = 0.03 * charge * Math.sin(t * 47);
      const put = (n: string, v: V3) => P[n].lerp(this.ka.set(v[0] * rx, v[1], v[2]).normalize(), cw);
      put('RightArm', k.arm); put('RightForeArm', k.fore);
      this.swordAim.lerp(this.ka.set(k.sword[0] * rx, k.sword[1] + tr, k.sword[2]).normalize(), cw).normalize();
      twist = k.twist * rx * cw;
      P.Spine.lerp(this.ka.set(0, 1, 0.08 + k.lean), cw);
      P.Spine2.lerp(this.ka.set(0, 1, 0.04 + k.lean * 0.4), cw);
      P.Neck.lerp(this.ka.set(0, 1, -0.06 - k.lean * 1.1), cw);
      P.LeftArm.lerp(this.ka.set(s * 0.35, -0.25, 1), cw);
      P.LeftForeArm.lerp(this.ka.set(-s * 0.15, 0.05, 1), cw);
      const lw = cw * (1 - w); // braced stance only while standing still
      if (lw > 0.001) {
        P.LeftUpLeg.lerp(this.ka.set(s * 0.16, -0.9, 0.4), lw);
        P.LeftLeg.lerp(this.ka.set(s * 0.06, -1, -0.02), lw);
        P.RightUpLeg.lerp(this.ka.set(-s * 0.16, -0.92, -0.38), lw);
        P.RightLeg.lerp(this.ka.set(-s * 0.05, -0.85, -0.5), lw);
      }
    }
    const aw = this.atkW, mv = MOVES[attack];
    let spin = 0, pitch = 0, hop = 0, plant = 1;
    if (aw > 0.001 && mv) {
      const tr = mv.track;
      let i = 0;
      while (i < tr.length - 2 && ap >= tr[i + 1][0]) i++;
      const [t0, A] = tr[i], [t1, B, ease] = tr[i + 1], f = EASE[ease](Math.max(0, Math.min(1, (ap - t0) / (t1 - t0)))), R = -s; // her right in model x
      const num = (k: 'twist' | 'lean' | 'spin' | 'pitch' | 'hop' | 'plant') => A[k] + (B[k] - A[k]) * f;
      const mix = (n: string, k: keyof Pose, amt = aw) => {
        const u = A[k] as V3, v = B[k] as V3;
        this.ka.set(u[0] * R, u[1], u[2]).normalize().lerp(this.kb.set(v[0] * R, v[1], v[2]).normalize(), f);
        P[n].lerp(this.ka, amt);
      };
      mix('RightArm', 'arm'); mix('RightForeArm', 'fore'); mix('LeftArm', 'larm'); mix('LeftForeArm', 'lfore');
      this.ka.set(A.sword[0] * R, A.sword[1], A.sword[2]).normalize().lerp(this.kb.set(B.sword[0] * R, B.sword[1], B.sword[2]).normalize(), f);
      this.swordAim.lerp(this.ka, aw).normalize();
      const lean = num('lean');
      twist = num('twist') * R * aw; // + about +y turns the chest toward +x
      P.Spine.lerp(this.ka.set(0, 1, 0.08 + lean), aw);
      P.Spine2.lerp(this.ka.set(0, 1, 0.04 + lean * 0.4), aw);
      P.Neck.lerp(this.ka.set(-twist * 0.35, 1, -0.06 - lean * 1.1), aw); // keep her eyes on the target
      plant = 1 + (num('plant') - 1) * aw;
      const lw = aw * (1 - w * plant); // while walking, the legs keep stepping
      mix('LeftUpLeg', 'lth', lw); mix('LeftLeg', 'lsh', lw); mix('RightUpLeg', 'rth', lw); mix('RightLeg', 'rsh', lw);
      for (const n of ['LeftFoot', 'RightFoot']) P[n].lerp(this.ka.set(P[n].x, -0.42 - 1.1 * (1 - plant), 1), lw); // toes point in the air
      const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x)); // a finished turn is no turn, so fading out never unwinds it
      spin = wrap(num('spin')) * R * aw; pitch = wrap(num('pitch')) * aw; hop = num('hop') * aw;
    }
    // Overlapping action: every upper-body limb chases its pose on a spring, so it drags, overshoots and settles.
    const ds = Math.min(dt, 1 / 30);
    for (const n in SPRING) {
      const want = n === 'sword' ? this.swordAim : P[n].normalize(), x = (this.sm[n] ??= want.clone()), v = (this.vel[n] ??= new THREE.Vector3());
      const [hz, z] = SPRING[n], o = hz * Math.PI * 2 * (attack ? 1.75 : 1);
      for (let i = 0; i < 2; i++) { v.addScaledVector(this.ka.copy(want).sub(x).multiplyScalar(o * o), ds / 2).multiplyScalar(1 / (1 + 2 * z * o * ds / 2)); x.addScaledVector(v, ds / 2); }
      if (!(x.lengthSq() > 0.05)) { x.copy(want); v.set(0, 0, 0); }
      want.copy(x).normalize();
    }
    // Eyes on the nearest threat.
    const gz = this.gaze !== null && !attack ? Math.max(-0.95, Math.min(0.95, this.gaze)) : 0;
    this.headYaw += (gz - this.headYaw) * Math.min(1, dt * 6);
    // Whole body: spins, somersaults, banking into turns, all about the hips.
    const m = this.model, we = this.weight;
    m.rotation.set((pitch + (0.1 * R + push * 0.6) * (1 - aw)) * we, (spin + (0.07 + 0.09 * R) * hip * s * (1 - aw)) * we, (this.bank + 0.02 * hip * (1 - aw)) * we, 'YXZ');
    this.pv.set(0, HIP, 0).applyEuler(m.rotation);
    const float = R * 0.07 * Math.abs(Math.sin(this.phase)) * (1 - aw); // brief float between strides
    this.plant = attack === 4 ? 0 : plant;
    m.position.set(-this.pv.x, this.baseY + HIP - this.pv.y + (hop + float + this.ground * this.plant) * we, -this.pv.z);
    m.updateMatrixWorld(true);

    const modelInv = this.qm.copy(this.model.getWorldQuaternion(this.qa)).invert();
    for (const n of ORDER) {
      const L = this.limbs[n];
      if (!L) continue;
      const parentQ = L.bone.parent!.getWorldQuaternion(this.qb).premultiply(modelInv);
      const want = this.va.copy(P[n]).normalize().applyQuaternion(parentQ.invert());
      const cur = this.vb.copy(L.dir).applyQuaternion(L.rest);
      const q = this.qa.setFromUnitVectors(cur, want).multiply(L.rest);
      L.bone.quaternion.slerp(q, this.weight);
      if (twist && (n === 'Spine' || n === 'Spine2')) {
        // Turn the chest about the vertical, split over two spine bones.
        const pq = this.qc.copy(L.bone.parent!.getWorldQuaternion(this.qd)).premultiply(modelInv);
        const mq = this.qd.copy(pq).multiply(L.bone.quaternion).premultiply(this.qb.setFromAxisAngle(this.up, twist * (n === 'Spine' ? 0.4 : 0.6)));
        L.bone.quaternion.copy(pq.invert().multiply(mq));
      }
      if (n === 'Neck' && Math.abs(this.headYaw) > 0.01) {
        const pq = this.qc.copy(L.bone.parent!.getWorldQuaternion(this.qd)).premultiply(modelInv);
        const mq = this.qd.copy(pq).multiply(L.bone.quaternion).premultiply(this.qb.setFromAxisAngle(this.up, this.headYaw * this.weight));
        L.bone.quaternion.copy(pq.invert().multiply(mq));
      }
      L.bone.updateMatrixWorld(true);
    }
    // Turn the hand so the blade points along swordAim (the baked pose holds it backwards).
    const h = this.hand;
    if (h) {
      const handQ = h.getWorldQuaternion(this.qa).premultiply(modelInv);
      const cur = this.va.copy(this.blade).applyQuaternion(handQ);
      const turned = this.qb.setFromUnitVectors(cur, this.swordAim).multiply(handQ);
      const parentQ = h.parent!.getWorldQuaternion(this.qa).premultiply(modelInv).invert();
      h.quaternion.slerp(parentQ.multiply(turned), this.weight);
      h.updateMatrixWorld(true);
    }
    // Pin the lower foot: measure how far it ended up from the ground and correct it next frame.
    if (this.feet.length && this.plant > 0.5) {
      const y0 = m.parent!.getWorldPosition(this.va).y;
      let low = Infinity;
      for (const q of this.feet) low = Math.min(low, q.bone.getWorldPosition(this.vb).y - y0 - q.y);
      const err = low - (hop + float) * we;
      this.ground = Math.max(-0.75, Math.min(0.25, this.ground - err * Math.min(1, dt * 22)));
    }
  }
}
