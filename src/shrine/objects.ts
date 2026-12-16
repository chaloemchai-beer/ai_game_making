import * as THREE from 'three';
import { SPOTS, type ShrineMap } from './map';

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, ...extra });

export type BeaconZone = 'west' | 'north' | 'east';

export interface Beacon { zone: BeaconZone; x: number; z: number; awake: boolean; crystal: THREE.Mesh; mat: THREE.MeshStandardMaterial; beam: THREE.MeshBasicMaterial }
export interface Vine { obj: THREE.Mesh; hp: number }

/** Ancient Beacons, blight vines, the push block + plate, the barrier and the Ancient Tree. */
export class Shrine {
  beacons: Beacon[] = [];
  vines: Vine[] = [];
  block: THREE.Mesh;
  plateMat = std(0x8a7a5a, { emissive: 0xffd36a, emissiveIntensity: 0.6 });
  plateDone = false;
  gateOpen = false;
  private gate: THREE.Mesh;
  private gateMat = new THREE.MeshBasicMaterial({ color: 0xb050ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
  private treeLeaves = std(0x6a6470);
  private treeTrunk = std(0x5a524e);
  private tree = new THREE.Group();
  private treeBloom = 0;
  private vineGeo = new THREE.TorusKnotGeometry(0.35, 0.12, 40, 6, 2, 3);
  private vineMat = std(0x3a1d4a, { emissive: 0x5a1a6a, emissiveIntensity: 0.5 });

  constructor(private scene: THREE.Scene) {
    const stone = std(0x9a94a0);
    for (const zone of ['west', 'north', 'east'] as BeaconZone[]) {
      const { x, z } = SPOTS[zone];
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 2.6, 6), stone);
      pillar.position.set(x, 1.3, z);
      pillar.castShadow = true;
      const mat = std(0x6a6a8a, { emissive: 0x302040, emissiveIntensity: 0.6 });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), mat);
      crystal.scale.y = 1.6;
      crystal.position.set(x, 3.6, z);
      crystal.castShadow = true;
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 30, 10, 1, true), beamMat);
      beam.position.set(x, 15, z);
      scene.add(pillar, crystal, beam);
      this.beacons.push({ zone, x, z, awake: false, crystal, mat, beam: beamMat });
    }

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 16), this.plateMat);
    plate.position.set(SPOTS.plate.x, 0.06, SPOTS.plate.z);
    this.block = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), std(0x8f8a80));
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), std(0xffd36a, { emissive: 0xffb020, emissiveIntensity: 0.8 }));
    rune.position.y = 0.71;
    rune.rotation.x = -Math.PI / 2;
    this.block.add(rune);
    this.block.castShadow = true;
    scene.add(plate, this.block);

    this.gate = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 5, 40, 1, true), this.gateMat);
    this.gate.position.y = 2.5;
    scene.add(this.gate);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 5, 8), this.treeTrunk);
    trunk.position.y = 2.5;
    this.tree.add(trunk);
    for (const [x, y, z, s] of [[0, 5.6, 0, 2.4], [1.6, 4.8, 0.6, 1.6], [-1.5, 4.9, -0.5, 1.7], [0.3, 4.6, -1.6, 1.5]]) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), this.treeLeaves);
      leaf.position.set(x, y, z);
      this.tree.add(leaf);
    }
    this.tree.traverse((o) => { o.castShadow = true; });
    scene.add(this.tree);
  }

  reset() {
    for (const b of this.beacons) {
      b.awake = false;
      b.mat.color.setHex(0x6a6a8a); b.mat.emissive.setHex(0x302040);
      b.beam.color.setHex(0xb070ff); b.beam.opacity = 0.15;
    }
    for (const v of this.vines) this.scene.remove(v.obj);
    this.vines = [];
    const w = SPOTS.west;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const obj = new THREE.Mesh(this.vineGeo, this.vineMat);
      obj.position.set(w.x + Math.cos(a) * 2.2, 0.5, w.z + Math.sin(a) * 2.2);
      obj.rotation.set(Math.random(), Math.random() * 6, 0);
      obj.castShadow = true;
      this.scene.add(obj);
      this.vines.push({ obj, hp: 2 });
    }
    this.block.position.set(SPOTS.block.x, 0.7, SPOTS.block.z);
    this.plateDone = false;
    this.plateMat.emissive.setHex(0xffd36a);
    this.gateOpen = false;
    this.gate.visible = true;
    this.gateMat.opacity = 0.28;
    this.treeLeaves.color.setHex(0x6a6470);
    this.treeTrunk.color.setHex(0x5a524e);
    this.tree.scale.setScalar(1);
    this.treeBloom = 0;
  }

  get awakeCount() { return this.beacons.filter((b) => b.awake).length; }

  awaken(b: Beacon) {
    b.awake = true;
    b.mat.color.setHex(0xbff8ff); b.mat.emissive.setHex(0x40e0ff);
    b.beam.color.setHex(0x9ff0ff); b.beam.opacity = 0.35;
  }

  /** Hits vines inside the slash fan. Returns how many were destroyed. */
  slashVines(x: number, z: number, angle: number, range: number, half: number) {
    let cut = 0;
    for (let i = this.vines.length - 1; i >= 0; i--) {
      const v = this.vines[i], p = v.obj.position, d = Math.hypot(p.x - x, p.z - z);
      const a = Math.atan2(p.x - x, p.z - z);
      if (d > range + 0.5 || (d > 1 && Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) > half)) continue;
      v.hp--;
      v.obj.scale.setScalar(0.75);
      if (v.hp <= 0) { this.scene.remove(v.obj); this.vines.splice(i, 1); cut++; }
    }
    return cut;
  }

  /** Pushes the block out of the knight's way; returns true the moment it lands on the plate. */
  pushBlock(kp: THREE.Vector3, map: ShrineMap) {
    if (this.plateDone) return false;
    const b = this.block.position;
    const dx = b.x - kp.x, dz = b.z - kp.z, d = Math.hypot(dx, dz);
    const minD = 1.25;
    if (d < minD && d > 0.001) {
      const push = minD - d;
      const nx = b.x + (dx / d) * push, nz = b.z + (dz / d) * push;
      const ok = map.walkable(nx, nz) && (this.gateOpen || Math.hypot(nx, nz) > 7.2);
      if (ok) { b.x = nx; b.z = nz; } else { kp.x -= (dx / d) * push; kp.z -= (dz / d) * push; }
    }
    if (Math.hypot(b.x - 11.6, b.z) < 0.9) {
      b.set(11.6, 0.7, 0);
      this.plateDone = true;
      this.plateMat.emissive.setHex(0x40ff80);
      return true;
    }
    return false;
  }

  /** Keeps the knight out of the barrier while it's up. */
  blockGate(kp: THREE.Vector3) {
    if (this.gateOpen) return;
    const d = Math.hypot(kp.x, kp.z);
    if (d < 6.9) { const k = 6.9 / (d || 1); kp.x *= k; kp.z *= k; }
  }

  openGate() { this.gateOpen = true; }
  bloomTree() { this.treeBloom = 0.0001; }

  update(dt: number, time: number) {
    for (const b of this.beacons) {
      b.crystal.rotation.y += dt * (b.awake ? 2 : 0.5);
      b.crystal.position.y = 3.6 + Math.sin(time * 2 + b.x) * 0.15;
    }
    for (const v of this.vines) { v.obj.rotation.y += dt * 0.6; v.obj.scale.lerp(new THREE.Vector3(1, 1, 1), dt * 6); }
    if (this.gateOpen && this.gate.visible) {
      this.gateMat.opacity -= dt * 0.3;
      this.gate.scale.y = Math.max(0.01, this.gateMat.opacity / 0.28);
      if (this.gateMat.opacity <= 0) this.gate.visible = false;
    } else if (this.gate.visible) this.gate.rotation.y += dt * 0.3;
    if (this.treeBloom > 0 && this.treeBloom < 1) {
      this.treeBloom = Math.min(1, this.treeBloom + dt * 0.6);
      this.treeLeaves.color.setHex(0x6a6470).lerp(new THREE.Color(0x3fbf4a), this.treeBloom);
      this.treeTrunk.color.setHex(0x5a524e).lerp(new THREE.Color(0x7a5534), this.treeBloom);
      this.tree.scale.setScalar(1 + Math.sin(this.treeBloom * Math.PI) * 0.15 + this.treeBloom * 0.2);
    }
  }
}

interface Critter { obj: THREE.Group; t: number; vx: number; vz: number; hop: number }
interface Heart { obj: THREE.Mesh; t: number }

/** Bunnies that appear on restored land, and heart seeds that heal. */
export class Life {
  private critters: Critter[] = [];
  private hearts: Heart[] = [];
  private bunnyMat = std(0xffffff);
  private heartGeo = new THREE.OctahedronGeometry(0.28, 0);
  private heartMat = std(0xff6a8a, { emissive: 0xff2a5a, emissiveIntensity: 1 });
  constructor(private scene: THREE.Scene) {}

  bunny(x: number, z: number) {
    if (this.critters.length > 24) return;
    const obj = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), this.bunnyMat);
    body.scale.set(1, 0.85, 1.2);
    obj.add(body);
    for (const ex of [-0.08, 0.08]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 3, 6), this.bunnyMat);
      ear.position.set(ex, 0.3, 0.1);
      obj.add(ear);
    }
    obj.traverse((o) => { o.castShadow = true; });
    obj.position.set(x, 0, z);
    this.scene.add(obj);
    this.critters.push({ obj, t: Math.random(), vx: 0, vz: 0, hop: 0 });
  }

  dropHeart(x: number, z: number) {
    const obj = new THREE.Mesh(this.heartGeo, this.heartMat);
    obj.position.set(x, 0.5, z);
    this.scene.add(obj);
    this.hearts.push({ obj, t: 0 });
  }

  /** Returns hearts picked up this frame. */
  update(dt: number, kp: THREE.Vector3, map: ShrineMap) {
    for (const c of this.critters) {
      c.t -= dt;
      const p = c.obj.position;
      if (c.hop > 0) {
        c.hop -= dt;
        const nx = p.x + c.vx * dt, nz = p.z + c.vz * dt;
        if (map.walkable(nx, nz)) { p.x = nx; p.z = nz; }
        p.y = Math.sin((1 - c.hop / 0.3) * Math.PI) * 0.35;
      } else if (c.t <= 0) {
        c.t = 0.4 + Math.random() * 1.5;
        c.hop = 0.3;
        const a = Math.random() * Math.PI * 2;
        c.vx = Math.sin(a) * 3; c.vz = Math.cos(a) * 3;
        c.obj.rotation.y = a;
      }
    }
    let got = 0;
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.t += dt;
      h.obj.rotation.y += dt * 3;
      h.obj.position.y = 0.5 + Math.sin(h.t * 4) * 0.12;
      if (Math.hypot(h.obj.position.x - kp.x, h.obj.position.z - kp.z) < 1 || h.t > 15) {
        if (h.t <= 15) got++;
        this.scene.remove(h.obj);
        this.hearts.splice(i, 1);
      }
    }
    return got;
  }

  clear() {
    for (const c of this.critters) this.scene.remove(c.obj);
    for (const h of this.hearts) this.scene.remove(h.obj);
    this.critters = []; this.hearts = [];
  }
}
