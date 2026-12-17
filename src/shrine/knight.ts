import * as THREE from 'three';
import { toStandard } from './pbr';
import { WrenPose, strikeAt, attackPhases } from './wrenpose';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Ground } from './map';
import { slide } from './collide';
import { ULT } from './wrenmoves';
import { COMBAT } from './combatconfig';

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, ...extra });

export const SLASH_RANGE = 3.2;
export const SLASH_HALF = 1.0; // radians, ~115 degree fan
const JUMP_V = 7.5, GRAVITY = 24; // ~1.2 m apex, ~0.62 s airtime
const JUMP_T = 0.62;
const AIR_SLASH_T = 0.6;
/** Swing lengths per combo step (seconds). */
const SWING = [0.62, 0.68, 1.0];
const ROLL_T = 0.5;        // roll duration (s); 'dash' fields below now mean the roll
const ROLL_CD = 0.75;
const ROLL_SPEED = 10;
const WALK_SPEED = 3.4; // matched to the procedural stride (WrenPose) so the feet don't slide
const RUN_SPEED = 8;
const PARRY_WINDOW = 0.25; // block pressed this recently when a hit lands = parry
const GUARD_ARC = 1.4;     // radians either side of facing that the shield covers
export type HitResult = 'hit' | 'block' | 'parry' | null;

/** Eco-Knight: leaf sword + wooden shield. Placeholder primitives until the Tripo model is ready. */
export class Knight {
  obj = new THREE.Group();
  private sword = new THREE.Group();
  private tunic = std(0x3f8f4a);
  private bob = 0;
  private placeholder = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private acts: Record<string, THREE.AnimationAction> = {};
  private cur = '';
  facing = Math.PI; // facing -z (north) at start
  moving = false;
  hearts = 5; maxHearts = 5;
  invuln = 0; hurtTime = 0;
  dashTime = 0; dashCd = 0; rollBack = false; rollX = 0; rollZ = 1;
  running = false; blocking = false; private blockAt = -9; private t = 0; parryT = 0;
  slashCd = 0; slashT = 0; combo = 0; private comboT = 0; private queued = false;
  falling = 0;
  /** Height above ground while jumping, and vertical speed. */
  airY = 0; vy = 0;
  /** Set for one frame on touchdown (read by main for the landing puff). */
  landed = false;
  /** Air slash: timer, one per jump; `slam` is set for one frame when an air slash lands. */
  airSlashT = 0; private airSlashed = false; slam = false;
  /** Sword-wave charge 0..1 (set by main while F is held); slows her and holds the wind-up pose. */
  charging = 0;
  /** Time until the current swing's blade crosses the target, and which step it is. */
  private strikeT = 0; private strikeStep = 0;
  kbx = 0; kbz = 0;
  /** A spring toward a foe, timed to arrive as the blade lands. */
  private lungeT = 0; private lx = 0; private lz = 0;
  lastSafe = new THREE.Vector3();
  wpose: WrenPose | null = null;
  /** Seconds into the ultimate, or -1; main drives it and the pose layer follows. */
  ultT = -1;
  /** Speed multiplier from gear. */
  swift = 1;
  /** Ground level under her feet. */
  gy = 0;
  private vx = 0; private vz = 0; private prevFace = Math.PI;
  private prevX = 0; private prevZ = 0;
  private head: THREE.Bone | null = null;
  private hq = new THREE.Quaternion(); private hq2 = new THREE.Quaternion(); private hv = new THREE.Vector3(); private hAxis = new THREE.Vector3();

  get dirX() { return Math.sin(this.facing); }
  get dirZ() { return Math.cos(this.facing); }
  get pos() { return this.obj.position; }
  get dashReady() { return 1 - this.dashCd / ROLL_CD; }

  constructor(scene: THREE.Scene) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.75, 8), this.tunic);
    body.position.y = 0.55;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.35, 0.1, 8), std(0x6b4a2b));
    belt.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), std(0xf2c9a0, { flatShading: false }));
    head.position.y = 1.15;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 8), this.tunic);
    hat.position.set(0, 1.5, -0.12);
    hat.rotation.x = -0.5;
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.05), std(0x222222));
    eyes.position.set(0, 1.18, 0.26);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 10), std(0x8a5a32));
    shield.rotation.z = Math.PI / 2;
    shield.position.set(-0.42, 0.65, 0.08);
    const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.14, 6), std(0x7dff6a, { emissive: 0x3fdc3a, emissiveIntensity: 0.6 }));
    emblem.rotation.y = -Math.PI / 2;
    emblem.position.set(-0.47, 0.65, 0.08);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 1.0), std(0xa8ff8a, { emissive: 0x4fdc3a, emissiveIntensity: 0.7 }));
    blade.position.z = 0.6;
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.08), std(0x6b4a2b));
    hilt.position.z = 0.1;
    this.sword.add(blade, hilt);
    this.sword.position.set(0.42, 0.65, 0.05);
    this.placeholder.add(body, belt, head, hat, eyes, shield, emblem, this.sword);
    this.obj.add(this.placeholder);
    this.obj.traverse((o) => { o.castShadow = true; });
    scene.add(this.obj);
    this.loadModel();
  }

  /** Swaps the placeholder for Wren (Tripo model, rigged and animated in Blender). */
  private loadModel() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.load(`${import.meta.env.BASE_URL}models/wren.glb`, (gltf) => {
      const m = gltf.scene;
      m.scale.setScalar(1.75); // Blender model is ~1 m tall; the knight is ~1.75 units
      m.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true; mesh.frustumCulled = false;
        if ((mesh.material as THREE.Material).type === 'MeshPhysicalMaterial') mesh.material = toStandard(mesh.material as THREE.Material);
      });
      this.obj.add(m);
      this.obj.remove(this.placeholder);
      this.model = m;
      m.traverse((o) => { if ((o as THREE.Bone).isBone && /Head$/.test(o.name)) this.head = o as THREE.Bone; });
      this.mixer = new THREE.AnimationMixer(m);
      for (const clip of gltf.animations) this.acts[clip.name] = this.mixer.clipAction(clip);
      const once = (n: string, seconds: number) => {
        const a = this.acts[n]; if (!a) return;
        a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = a.getClip().duration / seconds;
      };
      once('Slash', SWING[0]); once('Slash2', SWING[1]); once('Slash3', SWING[2]); once('Jump', JUMP_T); once('Roll', ROLL_T); once('RollBack', ROLL_T); once('Parry', 0.35);
      this.play('Idle');
      this.wpose = new WrenPose(m);
    });
  }

  private play(name: string, fade = 0.15) {
    const next = this.acts[name];
    if (!next || (this.cur === name && !['Slash', 'Slash2', 'Slash3', 'Parry'].includes(name))) return;
    const prev = this.acts[this.cur];
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next) next.crossFadeFrom(prev, fade, false);
    this.cur = name;
  }

  reset(x: number, z: number) {
    Object.assign(this, { facing: Math.PI, hearts: 5, maxHearts: 5, invuln: 0, hurtTime: 0, dashTime: 0, dashCd: 0, slashCd: 0, slashT: 0, combo: 0, comboT: 0, queued: false, falling: 0, airY: 0, vy: 0, airSlashT: 0, airSlashed: false, slam: false, strikeT: 0, strikeStep: 0, kbx: 0, kbz: 0, blocking: false, running: false, parryT: 0, ultT: -1 });
    this.vx = this.vz = 0;
    this.obj.position.set(x, 0, z);
    this.lastSafe.set(x, 0, z);
  }

  /** Starts the next hit of the 3-hit combo and returns its step (1-3), or 0 if it can't swing yet.
   *  A press during the last moments of a swing is buffered and fires when the swing ends (takeQueued). */
  slash(): number {
    if (this.falling > 0 || this.dashTime > 0 || this.blocking) return 0;
    if (this.airY > 0) {
      // Jump attack: a downward cleave with a brief hang, then a slam on landing.
      if (this.airSlashed) return 0;
      this.airSlashed = true;
      this.airSlashT = AIR_SLASH_T;
      this.vy = Math.max(this.vy, 2.5);
      this.slashCd = 0.45; this.slashT = 0.3; this.combo = 0; this.comboT = 0;
      this.strikeT = AIR_SLASH_T * strikeAt(4); this.strikeStep = 4;
      return 4;
    }
    if (this.slashCd > 0) { if (this.slashCd < 0.36 && this.comboT > 0 && this.combo < 3) this.queued = true; return 0; }
    const step = this.comboT > 0 && this.combo < 3 ? this.combo + 1 : 1;
    this.combo = step;
    const dur = SWING[step - 1];
    this.slashCd = dur * (step === 3 ? 0.95 : 0.78);
    this.strikeT = dur * strikeAt(step); this.strikeStep = step;
    this.slashT = this.strikeT + 0.08; // facing locks and steps slow until the blade connects
    this.comboT = this.slashCd + 0.5;
    this.queued = false;
    const drive = step === 3 ? COMBAT.finisherDrive : COMBAT.stepDrive; // every cut steps in behind the blade
    this.kbx += this.dirX * drive; this.kbz += this.dirZ * drive;
    this.play(['Slash', 'Slash2', 'Slash3'][step - 1], 0.06);
    return step;
  }

  /** Springs `dist` metres the way she faces before this swing connects; replaces the swing's own step. Returns the speed. */
  lunge(dist: number, top: number) {
    const t = Math.max(0.06, this.strikeT), v = Math.min(top, dist / t);
    this.lungeT = t; this.lx = this.dirX * v; this.lz = this.dirZ * v; this.kbx = this.kbz = 0;
    return v;
  }

  /** Can she start gathering a sword wave right now? */
  get canCharge() { return this.falling <= 0 && this.dashTime <= 0 && !this.blocking && this.airY <= 0 && this.slashCd <= 0.12; }

  /** The release cut that throws the sword wave (the first combo swing, without its damage). */
  waveCut() {
    this.charging = 0;
    this.combo = 0; this.comboT = 0; this.queued = false;
    const hit = SWING[0] * strikeAt(1);
    this.slashCd = SWING[0] * 0.78; this.slashT = hit + 0.08;
    this.play('Slash', 0.06);
    return hit; // seconds until the blade crosses: the wave leaves then
  }

  /** Where the aura gathers: most of the way up the blade (falls back to in front of her chest). */
  bladePoint(out: THREE.Vector3) {
    if (this.wpose?.bladePoint(out, 0.75)) return out;
    return out.set(this.pos.x + this.dirX * 0.6, this.pos.y + 1, this.pos.z + this.dirZ * 0.6);
  }

  /** When (s from now) and for how long the blade sweeps for this attack step, for the trail effect. */
  swingWindow(step: number): [number, number] {
    const dur = step === 4 ? AIR_SLASH_T : SWING[step - 1], [w, h] = attackPhases(step);
    return [dur * w, dur * (h - w)];
  }

  /** The combo step whose blade connects this frame (0 if none); main applies the damage then. */
  takeStrike(dt: number): number {
    if (this.strikeStep === 0) return 0;
    this.strikeT -= dt;
    if (this.strikeT > 0) return 0;
    const s = this.strikeStep; this.strikeStep = 0;
    if (s === 3) { this.kbx += this.dirX * 5; this.kbz += this.dirZ * 5; } // lunge into the cleave
    return s;
  }

  /** True once when a buffered combo press is ready to fire. */
  takeQueued() {
    if (!this.queued || this.slashCd > 0) return false;
    this.queued = false;
    return true;
  }

  /** Space: jump. Clears pits and low hazards while airborne. */
  jump() {
    if (this.airY > 0 || this.falling > 0 || this.dashTime > 0 || this.blocking) return false;
    this.vy = JUMP_V;
    this.airY = 0.001;
    this.play('Jump', 0.05);
    return true;
  }

  get airborne() { return this.airY > 0; }

  /** C: roll toward (dx, dz). back = roll away from the facing while still facing forward. */
  dash(dx: number, dz: number, back: boolean) {
    if (this.dashCd > 0 || this.falling > 0 || this.airY > 0) return false;
    this.rollBack = back;
    if (back) { this.rollX = -this.dirX; this.rollZ = -this.dirZ; }
    else {
      const l = Math.hypot(dx, dz);
      if (l > 0.01) this.facing = Math.atan2(dx, dz);
      this.rollX = this.dirX; this.rollZ = this.dirZ;
    }
    this.dashTime = ROLL_T; this.strikeStep = 0; this.lungeT = 0;
    this.dashCd = ROLL_CD;
    this.invuln = Math.max(this.invuln, ROLL_T * 0.8);
    this.play(back ? 'RollBack' : 'Roll', 0.05);
    return true;
  }

  /** Right mouse: raise / lower the shield. */
  block(on: boolean) {
    if (on && !this.blocking) this.blockAt = this.t;
    this.blocking = on;
  }

  hurt(fromX: number, fromZ: number): HitResult {
    if (this.invuln > 0 || this.falling > 0) return null;
    if (this.blocking && this.dashTime <= 0) {
      const ang = Math.atan2(fromX - this.pos.x, fromZ - this.pos.z);
      const off = Math.abs(Math.atan2(Math.sin(ang - this.facing), Math.cos(ang - this.facing)));
      if (off < GUARD_ARC) {
        const dx = this.pos.x - fromX, dz = this.pos.z - fromZ, d = Math.hypot(dx, dz) || 1;
        if (this.t - this.blockAt < PARRY_WINDOW) {
          this.invuln = 0.4; this.parryT = 0.35; this.play('Parry', 0.04);
          return 'parry';
        }
        this.kbx = (dx / d) * 5; this.kbz = (dz / d) * 5; this.invuln = 0.4;
        return 'block';
      }
    }
    this.hearts--;
    this.wpose?.recoil();
    this.invuln = 1.1;
    this.hurtTime = 1.1; this.strikeStep = 0; this.lungeT = 0;
    const dx = this.pos.x - fromX, dz = this.pos.z - fromZ, d = Math.hypot(dx, dz) || 1;
    this.kbx = (dx / d) * 9;
    this.kbz = (dz / d) * 9;
    return 'hit';
  }

  move(dx: number, dz: number, dt: number, map: Ground) {
    if (this.falling > 0) return;
    const len = Math.hypot(dx, dz);
    this.moving = len > 0.01 && this.dashTime <= 0;
    if (this.moving && this.slashT <= 0) {
      const target = Math.atan2(dx, dz);
      const d = Math.atan2(Math.sin(target - this.facing), Math.cos(target - this.facing));
      this.facing += d * Math.min(1, dt * (this.blocking ? 6 : 14));
    }
    let vx = 0, vz = 0;
    if (this.dashTime > 0) {
      const k = Math.min(1, this.dashTime / ROLL_T * 1.6); // ease out at the end of the roll
      vx = this.rollX * ROLL_SPEED * k; vz = this.rollZ * ROLL_SPEED * k;
    } else if (this.moving) {
      const speed = (this.blocking ? WALK_SPEED * 0.45 : this.running ? RUN_SPEED : WALK_SPEED) * this.swift;
      const slow = this.slashT > 0 ? 0.4 : this.charging > 0 ? 0.72 : 1;
      vx = (dx / len) * speed * slow; vz = (dz / len) * speed * slow;
    }
    // Feet push off and brake over a few frames, so starts, stops and turns carry weight.
    const grip = this.dashTime > 0 ? 1 : 1 - Math.exp(-dt * (this.moving ? 15 : 19));
    this.vx += (vx - this.vx) * grip; this.vz += (vz - this.vz) * grip;
    if (this.lungeT > 0) { const k = Math.min(1, this.lungeT / dt); this.lungeT -= dt; this.vx = this.vz = 0; vx = this.lx * k; vz = this.lz * k; }
    else { vx = this.vx; vz = this.vz; }
    vx += this.kbx; vz += this.kbz;
    const p = this.pos, nx = p.x + vx * dt, nz = p.z + vz * dt;
    // A roll can carry Wren over the ravine's edge; everything else glides along whatever it meets.
    const over = this.dashTime > 0 && map.canFall;
    if (over && (map.canFall!(nx, nz) || map.canFall!(p.x, p.z))) {
      if (map.canFall!(nx, nz) || map.walkable(nx, nz)) { p.x = nx; p.z = nz; }
    } else slide(map, p, vx * dt, vz * dt);
  }

  /** Returns 'fell' on the frame the knight lands back after falling into the void. */
  update(dt: number, map: Ground): 'fell' | null {
    this.t += dt;
    this.landed = false;
    this.slam = false;
    this.airSlashT = Math.max(0, this.airSlashT - dt);
    this.parryT = Math.max(0, this.parryT - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashTime = Math.max(0, this.dashTime - dt);
    this.slashCd = Math.max(0, this.slashCd - dt);
    this.slashT = Math.max(0, this.slashT - dt);
    this.comboT = Math.max(0, this.comboT - dt);
    if (this.comboT <= 0) { this.combo = 0; this.queued = false; }
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    const decay = Math.exp(-dt * 10);
    this.kbx *= decay; this.kbz *= decay;

    let event: 'fell' | null = null;
    const p = this.pos;
    if (this.falling > 0) {
      this.falling -= dt;
      p.y -= dt * 18;
      if (this.falling <= 0) {
        this.hearts--;
        p.copy(this.lastSafe);
        this.invuln = 1.5;
        this.hurtTime = 1.5;
        event = 'fell';
      }
    } else if (this.airY > 0) {
      this.vy -= GRAVITY * dt;
      this.airY += this.vy * dt;
      if (this.airY <= 0) { this.airY = 0; this.vy = 0; this.landed = true; if (this.airSlashed) this.slam = true; this.airSlashed = false; this.airSlashT = 0; this.wpose?.land(this.slam ? 1 : 0.6); }
    } else if (this.dashTime <= 0) {
      if (map.walkable(p.x, p.z)) this.lastSafe.set(p.x, map.height?.(p.x, p.z) ?? 0, p.z);
      else this.falling = 0.7;
    }

    this.obj.rotation.y = this.facing;
    this.bob += dt * (this.moving ? 14 : 3);
    if (this.falling <= 0) { this.gy += ((map.height?.(p.x, p.z) ?? 0) - this.gy) * Math.min(1, dt * 22); p.y = this.gy + (this.airY > 0 ? this.airY : this.moving && !this.model ? Math.abs(Math.sin(this.bob)) * 0.12 : 0); }
    if (this.mixer) {
      const busy = ['Slash', 'Slash2', 'Slash3', 'Parry', 'Roll', 'RollBack'].includes(this.cur) && this.acts[this.cur].isRunning();
      if (!busy && this.airY > 0) { if (this.cur !== 'Jump') this.play('Jump', 0.1); } else
      if (!busy) this.play(this.blocking ? 'Block' : !this.moving ? 'Idle' : this.running ? 'Run' : 'Walk');
      this.mixer.update(dt);
      const gs = dt > 0 ? Math.hypot(this.pos.x - this.prevX, this.pos.z - this.prevZ) / dt : 0;
      const si = ['Slash', 'Slash2', 'Slash3'].indexOf(this.cur), sa = si >= 0 ? this.acts[this.cur] : null;
      const atk = this.ultT >= 0 ? 5 : this.airSlashT > 0 ? 4 : sa && sa.isRunning() ? si + 1 : 0;
      const turn = dt > 0 ? Math.atan2(Math.sin(this.facing - this.prevFace), Math.cos(this.facing - this.prevFace)) / dt : 0;
      this.prevFace = this.facing;
      const ap = atk === 5 ? Math.min(1, this.ultT / ULT.end) : atk === 4 ? 1 - this.airSlashT / AIR_SLASH_T : sa ? sa.time / sa.getClip().duration : 0;
      this.wpose?.update(dt, this.t, this.cur === 'Idle' || this.cur === 'Walk' || this.cur === 'Run', this.cur === 'Walk' || (atk > 0 && atk < 4 && this.moving && gs > 0.4), Math.min(gs, 9), this.cur === 'Run', atk, ap, this.charging, turn);
      if (this.head && this.cur.startsWith('Slash')) this.levelHead();
    }
    this.prevX = this.pos.x; this.prevZ = this.pos.z;
    // Sword sweeps right-to-left across the front while slashing.
    const k = this.slashT > 0 ? 1 - Math.min(1, this.slashT / 0.3) : -1;
    this.sword.rotation.y = k >= 0 ? 1.4 - k * 2.8 : 0.35;
    this.obj.scale.setScalar(this.dashTime > 0 ? 0.9 : 1);
    const blink = this.hurtTime > 0 && Math.floor(this.hurtTime * 14) % 2 === 0;
    this.tunic.emissive.setHex(blink ? 0xff2020 : 0x000000);
    if (this.model) this.model.visible = !blink;
    return event;
  }

  /** The slash clips tip the head back (~16 deg); level it so Wren keeps her eyes on the target. */
  private levelHead() {
    const h = this.head!;
    this.obj.updateMatrixWorld(true);
    const q = h.getWorldQuaternion(this.hq);
    const up = this.hv.set(0, 1, 0).applyQuaternion(q).applyQuaternion(this.hq2.copy(this.obj.quaternion).invert());
    const pitch = Math.atan2(up.z, up.y); // < 0: tipped back, looking up
    if (pitch > -0.04) return;
    // Rotate about the character's right axis (world space), then convert back to the bone's local frame.
    this.hAxis.set(1, 0, 0).applyQuaternion(this.obj.quaternion);
    const fix = this.hq2.setFromAxisAngle(this.hAxis, -0.04 - pitch);
    q.premultiply(fix);
    const parentInv = h.parent!.getWorldQuaternion(this.hq2).invert();
    h.quaternion.copy(parentInv.multiply(q));
  }
}