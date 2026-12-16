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

/**
 * Procedural idle and walk for Wren, layered over the clips. The baked Walk only moves the legs
 * (arms frozen, short stride that slides) and the Idle holds the sword arm stiffly behind her.
 * Each bone is aimed at a direction in model space (+z forward, +y up); `weight` fades the layer in and out
 * so switching to a slash or roll cross-fades from the procedural pose instead of popping.
 */
export class WrenPose {
  private limbs: Record<string, Limb> = {};
  private side = 1; // +1 if her left side is +x in model space
  private phase = 0; private speed = 0; private weight = 0; private walkW = 0; private runW = 0;
  private baseY: number;
  /** Sword blade direction in the right hand's local space (from the mesh's bounds), if found. */
  private hand: THREE.Bone | null = null; private blade = new THREE.Vector3(); private swordAim = new THREE.Vector3();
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
      this.blade.set(0, 0, 0).setComponent(ax, Math.sign(c.getComponent(ax)) || 1).transformDirection(sword.matrix);
      this.hand = hand;
    }
    for (const n of ORDER) this.P[n] = new THREE.Vector3();
  }

  /** Call after mixer.update. `active` is true in Idle/Walk/Run; `speed` is her ground speed. */
  update(dt: number, t: number, active: boolean, walking: boolean, speed: number, running = false) {
    this.weight += ((active ? 1 : 0) - this.weight) * Math.min(1, dt * 12);
    this.walkW += ((walking || running ? 1 : 0) - this.walkW) * Math.min(1, dt * 8);
    this.runW += ((running ? 1 : 0) - this.runW) * Math.min(1, dt * 6);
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
    // Body rises over the planted leg and dips as the legs spread.
    const air = R * 0.07 * Math.abs(Math.sin(this.phase)); // brief float between strides
    this.model.position.y = this.baseY + (-0.85 * dip * (1 - 0.4 * R) + 0.02 * w + air) * this.weight;

    const modelInv = this.qm.copy(this.model.getWorldQuaternion(this.qa)).invert();
    for (const n of ORDER) {
      const L = this.limbs[n];
      if (!L) continue;
      const parentQ = L.bone.parent!.getWorldQuaternion(this.qb).premultiply(modelInv);
      const want = this.va.copy(P[n]).normalize().applyQuaternion(parentQ.invert());
      const cur = this.vb.copy(L.dir).applyQuaternion(L.rest);
      const q = this.qa.setFromUnitVectors(cur, want).multiply(L.rest);
      L.bone.quaternion.slerp(q, this.weight);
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
