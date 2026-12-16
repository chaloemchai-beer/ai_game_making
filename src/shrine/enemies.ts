import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Ground } from './map';
import type { Knight } from './knight';

export type Kind = 'slime' | 'wisp' | 'core';
export type Zone = 'west' | 'north' | 'east' | 'hub' | 'roam' | 'boss';

export interface Enemy {
  kind: Kind; zone: Zone; obj: THREE.Group; mat: THREE.MeshStandardMaterial; blob: THREE.Mesh;
  hp: number; maxHp: number; radius: number; home: { x: number; z: number };
  flash: number; timer: number; t: number; hopT: number; vx: number; vz: number; age: number;
}

interface Orb { obj: THREE.Mesh; vx: number; vz: number; life: number }

const slimeGeo = new THREE.SphereGeometry(0.6, 14, 10);
const wispGeo = new THREE.IcosahedronGeometry(0.5, 1);
const coreGeo = new THREE.IcosahedronGeometry(1.8, 1);
const eyeGeo = new THREE.SphereGeometry(0.09, 6, 6);
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd0ff });
const orbGeo = new THREE.SphereGeometry(0.28, 10, 8);
const orbMat = new THREE.MeshStandardMaterial({ color: 0x3a1050, emissive: 0xb040ff, emissiveIntensity: 1.2 });
const blobGeo = new THREE.CircleGeometry(1, 18);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
const EMISSIVE: Record<Kind, number> = { slime: 0x8a62a8, wisp: 0x5a2a7a, core: 0xa050c0 };

/** The Tripo slime creature, posed and baked to a plain mesh: 1.55 m tall, base at y = 0, facing +z. */
export interface SlimeAsset { geo: THREE.BufferGeometry; tex: Pick<THREE.MeshStandardMaterialParameters, 'map' | 'normalMap' | 'roughnessMap' | 'roughness' | 'metalness'> }
let slimeAsset: SlimeAsset | null = null;
const slimeWaiters: (() => void)[] = [];
export const getSlime = () => slimeAsset;
export const onSlime = (f: () => void) => { if (slimeAsset) f(); else slimeWaiters.push(f); };
/** A material for one slime-model instance (own copy so hit flashes stay per enemy). */
export const slimeMaterial = (a: SlimeAsset, emissive: number, tint = 0xffffff) =>
  new THREE.MeshStandardMaterial({ ...a.tex, color: new THREE.Color(tint).multiplyScalar(1.8), emissive, emissiveMap: a.tex.map, emissiveIntensity: 0.85 });
new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/slime.glb`, (gltf) => {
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
  constructor(private scene: THREE.Scene) {
    // Slimes spawned before the model arrived switch over once it loads.
    onSlime(() => { for (const e of this.list) if (e.kind !== 'wisp') this.dress(e); });
  }

  /** Puts the slime model on a slime (or a giant lumpy one on the Core). */
  private dress(e: Enemy) {
    const a = getSlime();
    if (!a || e.obj.userData.dressed) return;
    e.obj.userData.dressed = true;
    e.obj.rotation.order = 'YXZ'; // lean in the facing frame
    e.obj.clear();
    e.mat.dispose();
    e.mat = slimeMaterial(a, EMISSIVE[e.kind], e.kind === 'core' ? 0x8a6a9a : 0xffffff);
    const body = new THREE.Mesh(a.geo, e.mat);
    body.castShadow = true;
    e.obj.add(body);
    if (e.kind === 'core') {
      // Many slimes fused into one: a huge body with half-absorbed slimes bulging out of it.
      body.scale.set(3.1, 2.6, 3.1);
      body.position.y = -1.6;
      for (let i = 0; i < 7; i++) {
        const a2 = (i / 7) * Math.PI * 2, lump = new THREE.Mesh(a.geo, e.mat);
        const s = 0.9 + (i % 3) * 0.25;
        lump.scale.set(s, s * (0.7 + (i % 2) * 0.4), s);
        lump.position.set(Math.cos(a2) * 1.6, -1.5 + (i % 3) * 0.9, Math.sin(a2) * 1.6);
        lump.rotation.set((i % 2 ? 0.5 : -0.4), -a2 + Math.PI / 2, (i % 3) * 0.3);
        lump.castShadow = true;
        e.obj.add(lump);
      }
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
      flash: 0, timer: 1 + Math.random() * 2, t: Math.random() * 10, hopT: 0, vx: 0, vz: 0, age: 0,
    });
    if (kind !== 'wisp') this.dress(this.list[this.list.length - 1]);
  }

  count(zone: Zone) { return this.list.filter((e) => e.zone === zone).length; }
  get core() { return this.list.find((e) => e.kind === 'core'); }

  private shoot(x: number, z: number, angle: number, speed: number) {
    const obj = new THREE.Mesh(orbGeo, orbMat);
    obj.position.set(x, 1.1, z);
    this.scene.add(obj);
    this.orbs.push({ obj, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, life: 3.5 });
  }

  /** Moves everything; calls hit(x, z) when something touches the knight. */
  update(dt: number, knight: Knight, map: Ground, hit: (x: number, z: number, e?: Enemy) => void) {
    const kp = knight.pos;
    for (const e of this.list) {
      e.t += dt; e.age += dt; e.timer -= dt;
      e.flash = Math.max(0, e.flash - dt);
      const p = e.obj.position;
      const dx = kp.x - p.x, dz = kp.z - p.z, d = Math.hypot(dx, dz) || 1;
      const aggro = d < (e.zone === 'roam' ? 14 : 9);

      if (e.kind === 'slime') {
        if (e.hopT > 0) {
          e.hopT -= dt;
          const nx = p.x + e.vx * dt, nz = p.z + e.vz * dt;
          if (map.walkable(nx, nz)) { p.x = nx; p.z = nz; }
          p.y = Math.sin((1 - e.hopT / 0.4) * Math.PI) * (e.obj.userData.dressed ? 0.18 : 0.7);
        } else {
          p.y = 0;
          if (e.timer <= 0) {
            e.timer = 0.5 + Math.random() * 0.4;
            e.hopT = 0.4;
            let tx = dx / d, tz = dz / d;
            if (!aggro) {
              const a = Math.random() * Math.PI * 2;
              tx = Math.cos(a); tz = Math.sin(a);
              if (Math.hypot(p.x - e.home.x, p.z - e.home.z) > 4) { tx = e.home.x - p.x; tz = e.home.z - p.z; const l = Math.hypot(tx, tz); tx /= l; tz /= l; }
            }
            const s = aggro ? 5.5 : 2.5;
            e.vx = tx * s; e.vz = tz * s;
          }
        }
        if (e.obj.userData.dressed) {
          // A lurching lunge: lean into each step, sway while it waits.
          const lean = e.hopT > 0 ? 0.32 : 0.06 + Math.sin(e.t * 3) * 0.04;
          e.obj.rotation.x += (lean - e.obj.rotation.x) * Math.min(1, dt * 12);
          e.obj.rotation.z = Math.sin(e.t * 2.3) * 0.06;
          const breathe = 1 + Math.sin(e.t * 5) * 0.025;
          e.obj.scale.set(1 / breathe, breathe, 1 / breathe);
        } else {
          const squash = e.hopT > 0 ? 1.15 : 1 + Math.sin(e.t * 6) * 0.06;
          e.obj.scale.set(1 / squash, squash, 1 / squash);
        }
        e.obj.rotation.y = Math.atan2(dx, dz);
        map.polluteCircle(p.x, p.z, 1.0, dt * 0.5);
      } else if (e.kind === 'wisp') {
        p.y = 1.5 + Math.sin(e.t * 2.5) * 0.25;
        if (aggro) {
          const want = d > 6 ? 1 : d < 4 ? -1 : 0;
          const side = Math.sin(e.t * 0.8);
          const mx = (dx / d) * want - (dz / d) * side, mz = (dz / d) * want + (dx / d) * side;
          const nx = p.x + mx * 2.6 * dt, nz = p.z + mz * 2.6 * dt;
          if (map.walkable(nx, nz)) { p.x = nx; p.z = nz; }
          if (e.timer <= 0) { e.timer = 2.4; this.shoot(p.x, p.z, Math.atan2(dx, dz), 6); }
        }
        e.obj.rotation.y += dt * 1.5;
        map.polluteCircle(p.x, p.z, 1.4, dt * 0.35);
      } else {
        // Blight Core: floats around the Ancient Tree, fires orb rings and calls minions.
        const enraged = e.hp < e.maxHp / 2;
        const R = e.obj.userData.dressed ? 3.2 : 1.5; // the big slime body has to clear the tree trunk
        p.set(Math.sin(e.t * 0.5) * R, 2.4 + Math.sin(e.t * 1.7) * 0.3, Math.cos(e.t * 0.5) * R);
        e.obj.rotation.y += dt * (enraged ? 2 : 0.8);
        if (!e.obj.userData.dressed) e.obj.rotation.x += dt * 0.5;
        if (e.timer <= 0) {
          e.timer = enraged ? 2.2 : 3.2;
          const n = enraged ? 12 : 9, off = Math.random();
          for (let i = 0; i < n; i++) this.shoot(p.x, p.z, off + (i / n) * Math.PI * 2, enraged ? 6 : 5);
        }
        e.hopT -= dt;
        if (e.hopT <= -6) {
          e.hopT = 0;
          for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; this.spawn('slime', Math.cos(a) * 5, Math.sin(a) * 5, 'boss'); }
          this.onSpawnMinion();
        }
        map.polluteCircle(p.x, p.z, 5, dt * 0.4);
      }

      const grow = Math.min(1, e.age * 3);
      if (e.kind !== 'slime') e.obj.scale.setScalar(grow * (e.kind === 'core' ? 1 + Math.sin(e.t * 4) * 0.05 : 1));
      e.blob.position.set(p.x, 0.04, p.z);
      e.blob.scale.setScalar(e.radius * (e.kind === 'wisp' ? 0.8 : 1.2) * grow);
      e.mat.emissive.setHex(e.flash > 0 ? 0xffffff : EMISSIVE[e.kind]);

      const touch = e.kind === 'core' ? Math.hypot(kp.x - p.x, kp.z - p.z) < e.radius + 0.5 : d < e.radius + 0.4 && p.y < 1.2 + (e.kind === 'wisp' ? 1 : 0);
      if (touch && e.kind !== 'wisp') hit(p.x, p.z, e);
    }

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i], p = o.obj.position;
      o.life -= dt;
      p.x += o.vx * dt; p.z += o.vz * dt;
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
      if (e.kind === 'wisp' && p.y > 2.2) continue;
      if (!inFan(p.x, p.z, e.radius)) continue;
      e.hp -= dmg;
      e.flash = 0.12;
      if (e.kind !== 'core') {
        const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1;
        e.hopT = 0.25; e.vx = (dx / d) * 8; e.vz = (dz / d) * 8;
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
    if (e.kind !== 'core') { e.hopT = 0.35; e.vx = (dx / d) * 12; e.vz = (dz / d) * 12; }
    e.timer = Math.max(e.timer, e.kind === 'core' ? 0.8 : 1.6);
    e.hp -= 1;
    if (e.hp <= 0) { this.remove(i); return true; }
    return false;
  }

  private remove(i: number) {
    const e = this.list[i];
    this.scene.remove(e.obj, e.blob);
    e.mat.dispose();
    this.list.splice(i, 1);
  }

  clear() {
    for (let i = this.list.length - 1; i >= 0; i--) this.remove(i);
    for (const o of this.orbs) this.scene.remove(o.obj);
    this.orbs = [];
  }
}
