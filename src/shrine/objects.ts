import * as THREE from 'three';
import { DarkTree } from './blighted';
import { beamTime, softBeam } from './beam';
import { SPOTS, S, type ShrineMap, groundY } from './map';
import { stoneMaterial, stoneGeometry, NOISE_GLSL, useNoise } from './forest';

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
  /** Blight smoke around the Ancient Tree: three swirling layers that thin out once the beacons are lit. */
  private gate = new THREE.Group();
  private smoke = { uTime: { value: 0 }, uOp: { value: 1 }, uCol: { value: new THREE.Color(0x2b2236) } };
  private gateMat = (() => {
    const m = new THREE.ShaderMaterial({
      uniforms: this.smoke, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vW; varying float vH;
        void main(){ vH = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime, uOp; uniform vec3 uCol; varying vec3 vW; varying float vH;
        ${NOISE_GLSL}
        void main(){
          float t = uTime;
          vec2 a = vec2(vW.x * 0.55 + t * 0.12, vW.y * 0.45 - t * 0.3), b = vec2(vW.z * 0.55 - t * 0.1, vW.y * 0.45 - t * 0.26);
          float n = mix(dNoise(a * 3.0) * 0.6 + dNoise(a * 7.0 + 13.0) * 0.4, dNoise(b * 3.0 + 5.0) * 0.6 + dNoise(b * 7.0 + 31.0) * 0.4, 0.5);
          float d = smoothstep(0.32, 0.72, n) * (1.0 - smoothstep(0.3, 1.0, vH)) * smoothstep(0.0, 0.06, vH);
          vec3 c = uCol * (0.7 + 0.8 * n) + vec3(0.18, 0.05, 0.25) * smoothstep(0.7, 0.9, n) * (1.0 - vH);
          gl_FragColor = vec4(c, (0.35 + 0.6 * d) * d * uOp);
        }`,
    });
    useNoise(m);
    return m;
  })();
  /** Seconds until the "too thick" message may show again. */
  private smokeMsgCd = 0;
  private tree = new DarkTree();
  private static ONE = new THREE.Vector3(1, 1, 1);
  private treeBloom = 0;
  private vineGeo = new THREE.TorusKnotGeometry(0.35, 0.12, 40, 6, 2, 3);
  private vineMat = std(0x3a1d4a, { emissive: 0x5a1a6a, emissiveIntensity: 0.5 });

  constructor(private scene: THREE.Group) {
    const stone = stoneMaterial();
    const pillarGeo = stoneGeometry(new THREE.CylinderGeometry(0.6, 0.8, 2.6, 14, 6), 0.07, 2.4, 0.22);
    for (const zone of ['west', 'north', 'east'] as BeaconZone[]) {
      const { x, z } = SPOTS[zone];
      const pillar = new THREE.Mesh(pillarGeo, stone);
      pillar.position.set(x, 1.3, z);
      pillar.castShadow = pillar.receiveShadow = true;
      const mat = std(0x6a6a8a, { emissive: 0x302040, emissiveIntensity: 0.6 });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), mat);
      crystal.scale.y = 1.6;
      crystal.position.set(x, 3.6, z);
      crystal.castShadow = true;
      const beamMat = softBeam(new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }));
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 46, 20, 1, true), beamMat);
      beam.position.set(x, 24, z);
      scene.add(pillar, crystal, beam);
      this.beacons.push({ zone, x: x * S, z: z * S, awake: false, crystal, mat, beam: beamMat });
    }

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 16), this.plateMat);
    plate.position.set(SPOTS.plate.x, 0.06, SPOTS.plate.z);
    this.block = new THREE.Mesh(stoneGeometry(new THREE.BoxGeometry(1.15, 1.15, 1.15, 5, 5, 5), 0.035, 3, 0.26), stone);
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), std(0xffd36a, { emissive: 0xffb020, emissiveIntensity: 0.8 }));
    rune.position.y = 0.61;
    rune.rotation.x = -Math.PI / 2;
    this.block.add(rune);
    this.block.castShadow = true;
    this.block.position.set(SPOTS.block.x, 0.57, SPOTS.block.z); // beside the plate from the start, not under the tree
    scene.add(plate, this.block);

    for (const [r, h] of [[5.6, 7], [6.3, 6], [7.0, 4.2]]) {
      const layer = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h, 48, 1, true).translate(0, h / 2 - 0.2, 0), this.gateMat);
      layer.renderOrder = 2;
      this.gate.add(layer);
    }
    scene.add(this.gate);

    scene.add(this.tree.group);
  }

  reset() {
    for (const b of this.beacons) {
      b.awake = false;
      b.mat.color.setHex(0x6a6a8a); b.mat.emissive.setHex(0x302040);
      b.beam.color.setHex(0xb070ff); b.beam.opacity = 0.42;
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
    this.block.position.set(SPOTS.block.x, 0.57, SPOTS.block.z);
    this.plateDone = false;
    this.plateMat.emissive.setHex(0xffd36a);
    this.gateOpen = false;
    this.gate.visible = true;
    this.smoke.uOp.value = 1;
    this.gate.scale.y = 1;
    this.tree.bloom = 0; this.sink = -1; this.tree.group.position.set(0, 0, 0); this.tree.group.visible = true;
    this.tree.group.scale.setScalar(1);
    this.treeBloom = 0;
  }

  get awakeCount() { return this.beacons.filter((b) => b.awake).length; }

  awaken(b: Beacon) {
    b.awake = true;
    b.mat.color.setHex(0xbff8ff); b.mat.emissive.setHex(0x40e0ff);
    b.beam.color.setHex(0x9ff0ff); b.beam.opacity = 0.7;
  }

  /** Puts back a saved journey: lit beacons, vines already cut, and the block on its plate. */
  restore(beacons: string[], vines: number, plate: boolean) {
    for (const b of this.beacons) if (beacons.includes(b.zone)) this.awaken(b);
    while (this.vines.length > vines) this.scene.remove(this.vines.pop()!.obj);
    if (plate) { this.block.position.set(SPOTS.plate.x, 0.57, 0); this.plateDone = true; this.plateMat.emissive.setHex(0x40ff80); }
    if (this.awakeCount === this.beacons.length) this.openGate();
  }

  /** Hits vines inside the slash fan. Returns how many were destroyed. */
  slashVines(x: number, z: number, angle: number, range: number, half: number) {
    let cut = 0;
    for (let i = this.vines.length - 1; i >= 0; i--) {
      const v = this.vines[i], p = v.obj.position, dx = p.x * S - x, dz = p.z * S - z, d = Math.hypot(dx, dz);
      const a = Math.atan2(dx, dz);
      if (d > range + 0.9 || (d > 1.5 && Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) > half)) continue;
      v.hp--;
      v.obj.scale.setScalar(0.75);
      if (v.hp <= 0) { this.scene.remove(v.obj); this.vines.splice(i, 1); cut++; }
    }
    return cut;
  }

  /** Pushes the block out of the knight's way; returns true the moment it lands on the plate. */
  pushBlock(kp: THREE.Vector3, map: ShrineMap) {
    if (this.plateDone) return false;
    const at = this.block.position, b = { x: at.x * S, z: at.z * S };
    const dx = b.x - kp.x, dz = b.z - kp.z, d = Math.hypot(dx, dz);
    const minD = 1.5;
    if (d < minD && d > 0.001) {
      const push = minD - d;
      const nx = b.x + (dx / d) * push, nz = b.z + (dz / d) * push;
      const ok = (x: number, z: number) => map.walkable(x, z) && (this.gateOpen || Math.hypot(x, z) > 7.2 * S);
      // Against a wall it slides along it instead of sticking, so it can never be wedged for good.
      if (ok(nx, nz)) { b.x = nx; b.z = nz; } else if (ok(nx, b.z)) b.x = nx; else if (ok(b.x, nz)) b.z = nz; else { kp.x -= (dx / d) * push; kp.z -= (dz / d) * push; }
    }
    at.set(b.x / S, 0.57, b.z / S);
    if (Math.hypot(b.x - SPOTS.plate.x * S, b.z) < 1.9) { // near enough: it slides home onto the plate
      at.set(SPOTS.plate.x, 0.57, 0);
      this.plateDone = true;
      this.plateMat.emissive.setHex(0x40ff80);
      return true;
    }
    return false;
  }

  /** Keeps the knight out of the smoke while it's up. True when it just turned them back (show the message). */
  blockGate(kp: THREE.Vector3) {
    if (this.gateOpen) return false;
    const d = Math.hypot(kp.x, kp.z);
    if (d >= 7.1 * S) return false;
    const k = (7.1 * S) / (d || 1); kp.x *= k; kp.z *= k;
    if (this.smokeMsgCd > 0) return false;
    this.smokeMsgCd = 4;
    return true;
  }

  openGate() { this.gateOpen = true; }
  bloomTree() { this.treeBloom = 0.0001; this.sink = -1; this.tree.group.position.y = 0; this.tree.group.visible = true; }
  /** The ground takes the tree: it goes down whole, shuddering. */
  sinkTree() { this.sink = 0; }
  hideTree() { this.sink = 1; this.tree.group.visible = false; }
  private sink = -1;

  update(dt: number, time: number) {
    for (const b of this.beacons) {
      b.crystal.rotation.y += dt * (b.awake ? 2 : 0.5);
      b.crystal.position.y = 3.6 + Math.sin(time * 2 + b.x) * 0.15;
    }
    for (const v of this.vines) { v.obj.rotation.y += dt * 0.6; v.obj.scale.lerp(Shrine.ONE, dt * 6); }
    this.smokeMsgCd = Math.max(0, this.smokeMsgCd - dt);
    this.smoke.uTime.value = time;
    if (this.gateOpen && this.gate.visible) {
      this.smoke.uOp.value -= dt * 0.35;
      this.gate.scale.y = Math.max(0.01, 0.4 + 0.6 * this.smoke.uOp.value);
      if (this.smoke.uOp.value <= 0) this.gate.visible = false;
    } else if (this.gate.visible) this.gate.children.forEach((l, i) => { l.rotation.y += dt * (0.05 + i * 0.04) * (i % 2 ? -1 : 1); });
    if (this.treeBloom > 0 && this.treeBloom < 1) {
      this.treeBloom = Math.min(1, this.treeBloom + dt * 0.6);
      this.tree.bloom = this.treeBloom;
      this.tree.group.scale.setScalar(1 + Math.sin(this.treeBloom * Math.PI) * 0.08 + this.treeBloom * 0.06);
    }
    if (this.sink >= 0 && this.sink < 1) {
      this.sink = Math.min(1, this.sink + dt * 0.4);
      this.tree.group.position.set(Math.sin(time * 47) * 0.12, -this.sink * this.sink * 34, Math.cos(time * 39) * 0.12);
      if (this.sink >= 1) this.tree.group.visible = false;
    }
    this.tree.update(dt, time);
    beamTime.value = time;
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
    obj.position.set(x, groundY(x, z) + 0.5, z);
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
      h.obj.position.y = groundY(h.obj.position.x, h.obj.position.z) + 0.5 + Math.sin(h.t * 4) * 0.12;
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
