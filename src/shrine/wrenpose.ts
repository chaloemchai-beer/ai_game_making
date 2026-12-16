import * as THREE from 'three';

interface Limb { bone: THREE.Bone; rest: THREE.Quaternion; dir: THREE.Vector3 }

/** Bones posed in code, parents first so each aim sees its parent's new orientation. */
const ORDER = ['Spine', 'Spine2', 'Neck', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'];
const CHILD: Record<string, string> = {
  Spine: 'Spine1', Spine2: 'Neck', Neck: 'Head',
  LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot',
  LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand',
};
const STEP = 0.95; // world units per step, about what Wren's legs reach
const RUN_STEP = 1.55; // running stride

type V3 = [number, number, number];
/** One attack key pose. Arm/sword x is in "toward her right" units; twist > 0 turns the chest to her right. */
interface Key { arm: V3; fore: V3; sword: V3; twist: number; lean: number }
/** Wind-up, strike, follow-through for: 1 right-to-left cut, 2 rising backhand, 3 overhead cleave, 4 air cleave. */
const ATTACKS: Record<number, { keys: [Key, Key, Key]; wind: number; hit: number; stance: number }> = {
  1: { wind: 0.26, hit: 0.46, stance: 1, keys: [
    { arm: [0.9, 0.3, -0.3], fore: [0.8, 0.4, -0.45], sword: [0.6, 0.35, -0.75], twist: 0.55, lean: 0.05 },
    { arm: [-0.3, 0, 1], fore: [-0.6, 0, 0.85], sword: [-0.85, 0, 0.5], twist: -0.45, lean: 0.18 },
    { arm: [-0.7, -0.2, 0.6], fore: [-0.85, -0.25, 0.45], sword: [-0.9, -0.3, 0.1], twist: -0.6, lean: 0.15 }] },
  2: { wind: 0.24, hit: 0.44, stance: 1, keys: [
    { arm: [-0.6, -0.1, 0.6], fore: [-0.85, -0.3, 0.3], sword: [-0.8, -0.5, -0.25], twist: -0.55, lean: 0.1 },
    { arm: [0.4, 0.15, 1], fore: [0.7, 0.3, 0.7], sword: [0.85, 0.35, 0.4], twist: 0.4, lean: 0.15 },
    { arm: [0.85, 0.4, 0.35], fore: [0.9, 0.5, 0.1], sword: [0.75, 0.65, -0.3], twist: 0.55, lean: 0.08 }] },
  3: { wind: 0.34, hit: 0.54, stance: 1.6, keys: [
    { arm: [0.25, 1, -0.25], fore: [0.15, 1, -0.55], sword: [0.05, 0.55, -1], twist: 0.3, lean: -0.12 },
    { arm: [0.1, -0.1, 1], fore: [0.05, -0.35, 1], sword: [0, -0.45, 1], twist: -0.1, lean: 0.45 },
    { arm: [0.15, -0.6, 0.75], fore: [0.1, -0.75, 0.6], sword: [0.05, -0.85, 0.45], twist: -0.1, lean: 0.4 }] },
  4: { wind: 0.28, hit: 0.5, stance: 0, keys: [
    { arm: [0.2, 1, -0.3], fore: [0.1, 1, -0.6], sword: [0, 0.5, -1], twist: 0.25, lean: -0.15 },
    { arm: [0.1, -0.2, 1], fore: [0.05, -0.5, 0.9], sword: [0, -0.7, 0.8], twist: 0, lean: 0.4 },
    { arm: [0.1, -0.7, 0.6], fore: [0.05, -0.9, 0.4], sword: [0, -1, 0.2], twist: 0, lean: 0.45 }] },
};
/** Charging the sword wave: blade drawn low behind her right side, shield thrust forward. */
const CHARGE: Key = { arm: [0.85, -0.35, -0.4], fore: [0.75, -0.5, -0.45], sword: [0.45, -0.5, -0.8], twist: 0.7, lean: 0.12 };
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
/** Fraction of an attack where the blade crosses the middle of its swing (when the hit lands). */
export const attackPhases = (attack: number): [number, number] => { const a = ATTACKS[attack]; return a ? [a.wind, a.hit] : [0, 0]; };
export const strikeAt = (attack: number) => { const a = ATTACKS[attack]; return a ? a.wind + (a.hit - a.wind) * 0.55 : 0; };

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

  update(dt: number, t: number, active: boolean, walking: boolean, speed: number, running = false, attack = 0, ap = 0, charge = 0) {
    this.weight += ((active || attack || charge > 0 ? 1 : 0) - this.weight) * Math.min(1, dt * 12);
    // Attack layer: snaps in, holds through the strike, eases out over the last fifth.
    const atkTarget = attack ? (ap > 0.75 ? (1 - ap) / 0.25 : 1) : 0;
    this.atkW += (atkTarget - this.atkW) * Math.min(1, dt * (attack ? 18 : 8));
    this.walkW += ((walking || running ? 1 : 0) - this.walkW) * Math.min(1, dt * 8);
    this.runW += ((running ? 1 : 0) - this.runW) * Math.min(1, dt * 6);
    this.chW += ((charge > 0 ? 1 : 0) - this.chW) * Math.min(1, dt * 14);
    this.speed += (speed - this.speed) * Math.min(1, dt * 10);
    // Two steps per cycle; cadence follows speed so the feet don't slide.
    const R = this.runW;
    this.phase += dt * Math.PI * Math.max(0.6, this.speed / (STEP + (RUN_STEP - STEP) * R));
    if (this.weight < 0.01) { this.model.position.y = this.baseY; return; }

    const s = this.side, P = this.P, w = this.walkW, br = Math.sin(t * 2.1);
    const A = (Math.min(0.55, 0.22 + this.speed * 0.08) * (1 - R) + 0.78 * R) * w; // hip swing, wider when running
    const set = (n: string, x: number, y: number, z: number) => P[n].set(x, y, z);
    set('Spine', 0, 1, 0.05 + 0.012 * br + 0.1 * w + 0.22 * R); // lean into the run
    set('Spine2', 0, 1, 0.03 + 0.04 * w + 0.08 * R);
    set('Neck', 0, 1, -0.02 - 0.08 * w - 0.22 * R); // eyes stay level
    let dip = 0;
    for (const [n, sg, ph] of [['Left', 1, 0], ['Right', -1, Math.PI]] as const) {
      const sp = Math.sin(this.phase + ph), cp = Math.cos(this.phase + ph);
      const th = A * sp;                                         // thigh forward angle
      const knee = 0.06 + w * (0.12 + (1.05 + 0.9 * R) * Math.pow(Math.max(0, cp), 1.5) * (A + 0.15)) + 0.18 * R; // bends while the leg swings forward; runners stay flexed
      const stand = n === 'Right' ? 0.03 : -0.01;                // idle: weight slightly on one leg
      set(`${n}UpLeg`, s * sg * 0.09, -Math.cos(th), Math.sin(th) + stand * (1 - w));
      set(`${n}Leg`, s * sg * 0.05, -Math.cos(th - knee), Math.sin(th - knee));
      dip = Math.max(dip, 1 - Math.cos(th));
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
    let twist = 0, drop = 0;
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
        drop = 0.1 * lw;
      }
    }
    const aw = this.atkW, A4 = ATTACKS[attack];
    if (aw > 0.001 && A4) {
      const [k0, k1, k2] = A4.keys;
      // Ease from the wind-up into a fast strike, then into the follow-through.
      let a: Key, b: Key, f: number;
      // Wind-up drifts a little further back (anticipation), the strike accelerates through,
      // and the follow-through settles slowly.
      if (ap < A4.wind) { a = k0; b = k0; f = 0; }
      else if (ap < A4.hit) { a = k0; b = k1; f = easeInOut((ap - A4.wind) / (A4.hit - A4.wind)); }
      else { a = k1; b = k2; f = easeOut(Math.min(1, (ap - A4.hit) / (0.9 - A4.hit))); }
      const pull = ap < A4.wind ? Math.sin((ap / A4.wind) * Math.PI * 0.5) : 1; // ease into the wind-up
      const R = -s; // her right in model x
      const mix = (n: string, u: V3, v: V3) => {
        this.ka.set(u[0] * R, u[1], u[2]).normalize().lerp(this.kb.set(v[0] * R, v[1], v[2]).normalize(), f);
        P[n].lerp(this.ka, aw);
      };
      mix('RightArm', a.arm, b.arm);
      mix('RightForeArm', a.fore, b.fore);
      this.ka.set(a.sword[0] * R, a.sword[1], a.sword[2]).normalize().lerp(this.kb.set(b.sword[0] * R, b.sword[1], b.sword[2]).normalize(), f);
      this.swordAim.lerp(this.ka, aw).normalize();
      const lean = a.lean + (b.lean - a.lean) * f;
      twist = (a.twist + (b.twist - a.twist) * f) * (ap < A4.wind ? pull : 1) * R * aw; // + about +y turns the chest toward +x
      P.Spine.lerp(this.ka.set(0, 1, 0.08 + lean), aw);
      P.Spine2.lerp(this.ka.set(0, 1, 0.04 + lean * 0.4), aw);
      P.Neck.lerp(this.ka.set(0, 1, -0.06 - lean * 1.1), aw); // keep her eyes on the target
      // Shield arm tucked in front of the chest.
      P.LeftArm.lerp(this.ka.set(s * 0.45, -0.6, 0.65), aw);
      P.LeftForeArm.lerp(this.ka.set(-s * 0.35, 0.1, 0.9), aw);
      const st = A4.stance, lw = aw * (1 - w); // while walking, the legs keep stepping
      if (st > 0) {
        // Lunge: left foot leads, right foot braces behind, knees bent.
        P.LeftUpLeg.lerp(this.ka.set(s * 0.14, -0.9, 0.32 * st), lw);
        P.LeftLeg.lerp(this.ka.set(s * 0.06, -1, -0.02), lw);
        P.RightUpLeg.lerp(this.ka.set(-s * 0.14, -0.92, -0.3 * st), lw);
        P.RightLeg.lerp(this.ka.set(-s * 0.05, -0.85, -0.5), lw);
        drop = (0.05 + 0.04 * st) * lw;
      } else {
        // In the air: knees tucked up.
        P.LeftUpLeg.lerp(this.ka.set(s * 0.12, -0.4, 0.9), aw);
        P.LeftLeg.lerp(this.ka.set(s * 0.05, -1, -0.2), aw);
        P.RightUpLeg.lerp(this.ka.set(-s * 0.12, -0.6, 0.7), aw);
        P.RightLeg.lerp(this.ka.set(-s * 0.05, -0.9, -0.45), aw);
      }
    }
    // Body rises over the planted leg and dips as the legs spread.
    const air = R * 0.07 * Math.abs(Math.sin(this.phase)); // brief float between strides
    this.model.position.y = this.baseY + ((-0.85 * dip * (1 - 0.4 * R) + 0.02 * w + air) * (1 - aw * (1 - w)) - drop) * this.weight;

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
  }
}
