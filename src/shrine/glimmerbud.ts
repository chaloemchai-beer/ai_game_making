import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Glimmerbuds: little seed-pod spirits that sprout from restored ground and follow Wren.
 *  Hits fill the Bloom gauge; when it is full, Q sends the swarm at nearby Blight.
 *  One InstancedMesh for all of them, animated in code (hop, squash and stretch, turn). */

export const MAX_BUDS = 12;
const HEIGHT = 0.7; // metres, model is normalised to this
const FRENZY = 7;

interface Bud { x: number; z: number; y: number; face: number; phase: number; born: number; hitCd: number; speed: number }
export interface BudTarget { x: number; z: number; r: number }

export class Glimmerbuds {
  bloom = 0;
  frenzyT = 0;
  private buds: Bud[] = [];
  private mesh: THREE.InstancedMesh | null = null;
  private mat: THREE.MeshStandardMaterial | null = null;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene, private height: (x: number, z: number) => number) {
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/glimmerbud.glb`, (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      let src: THREE.Mesh | null = null;
      gltf.scene.traverse((o) => { if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
      if (!src) return;
      const mesh = src as THREE.Mesh;
      // Bake the bind pose into a plain geometry: no skeleton needed, it only hops and turns.
      const g = mesh.geometry.clone();
      g.deleteAttribute('skinIndex');
      g.deleteAttribute('skinWeight');
      g.applyMatrix4(mesh.matrixWorld);
      g.computeBoundingBox();
      const b = g.boundingBox!, k = HEIGHT / (b.max.y - b.min.y);
      g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      g.scale(k, k, k);
      g.computeBoundingSphere();
      this.mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      this.mat.emissive = new THREE.Color(0xffc861);
      this.mat.emissiveIntensity = 0.12;
      this.mesh = new THREE.InstancedMesh(g, this.mat, MAX_BUDS);
      this.mesh.count = 0;
      this.mesh.castShadow = true;
      this.mesh.frustumCulled = false; // instances spread around Wren; one cheap draw call
      scene.add(this.mesh);
      (mesh.material as THREE.Material).dispose();
      mesh.geometry.dispose();
    });
  }

  get count() { return this.buds.length; }
  get ready() { return this.bloom >= 1 && this.buds.length > 0; }

  reset() { this.buds.length = 0; this.bloom = 0; this.frenzyT = 0; if (this.mesh) this.mesh.count = 0; }

  /** A new bud pops out of the ground at x, z. */
  add(x: number, z: number) {
    if (this.buds.length >= MAX_BUDS) return false;
    this.buds.push({ x, z, y: 0, face: Math.random() * 6.28, phase: Math.random() * 6, born: 0, hitCd: Math.random() * 0.4, speed: 0 });
    return true;
  }

  charge(a: number) { if (this.frenzyT <= 0) this.bloom = Math.min(1, this.bloom + a); }

  /** Q: spend a full Bloom gauge to send the swarm. */
  command() {
    if (!this.ready) return false;
    this.bloom = 0;
    this.frenzyT = FRENZY;
    return true;
  }

  /** `target` finds the nearest Blight to a point; `hit` deals one bud strike from x, z toward angle. */
  update(dt: number, t: number, wx: number, wz: number, wFace: number,
         target: (x: number, z: number) => BudTarget | null, hit: (x: number, z: number, angle: number) => void) {
    if (this.frenzyT > 0) this.frenzyT = Math.max(0, this.frenzyT - dt);
    const n = this.buds.length;
    for (let i = 0; i < n; i++) {
      const b = this.buds[i];
      b.born = Math.min(1, b.born + dt * 1.6);
      b.hitCd -= dt;
      let tx: number, tz: number, run = 4.6, tgt: BudTarget | null = null;
      if (this.frenzyT > 0 && (tgt = target(b.x, b.z))) {
        const a = Math.atan2(b.x - tgt.x, b.z - tgt.z) + (i - n / 2) * 0.5; // ring the target
        tx = tgt.x + Math.sin(a) * (tgt.r + 0.45); tz = tgt.z + Math.cos(a) * (tgt.r + 0.45);
        run = 7.5;
      } else {
        const a = wFace + Math.PI + (i - (n - 1) / 2) * 0.42, d = 1.5 + (i % 3) * 0.55;
        tx = wx + Math.sin(a) * d; tz = wz + Math.cos(a) * d;
      }
      const dx = tx - b.x, dz = tz - b.z, dist = Math.hypot(dx, dz);
      if (Math.hypot(wx - b.x, wz - b.z) > 16) { b.x = tx; b.z = tz; b.born = 0; continue; } // left behind: re-sprout
      const want = dist > 0.15 ? Math.min(run, dist * 3.2) : 0;
      b.speed += (want - b.speed) * Math.min(1, dt * 8);
      if (dist > 0.01) { b.x += (dx / dist) * b.speed * dt; b.z += (dz / dist) * b.speed * dt; }
      const faceTo = tgt ? Math.atan2(tgt.x - b.x, tgt.z - b.z) : b.speed > 0.4 ? Math.atan2(dx, dz) : Math.atan2(wx - b.x, wz - b.z);
      b.face += Math.atan2(Math.sin(faceTo - b.face), Math.cos(faceTo - b.face)) * Math.min(1, dt * 8);
      b.phase += dt * (b.speed > 0.4 ? 5 + b.speed * 1.4 : 2.2);
      if (tgt && b.hitCd <= 0 && Math.hypot(tgt.x - b.x, tgt.z - b.z) < tgt.r + 1.1) {
        b.hitCd = 0.7 + Math.random() * 0.3;
        hit(b.x, b.z, Math.atan2(tgt.x - b.x, tgt.z - b.z));
        b.phase = Math.PI * 0.5; // leap on the strike
      }
    }
    if (!this.mesh) return;
    this.mat!.emissiveIntensity = this.frenzyT > 0 ? 0.55 + Math.sin(t * 10) * 0.15 : 0.12 + Math.sin(t * 2) * 0.05;
    for (let i = 0; i < n; i++) {
      const b = this.buds[i];
      const moving = b.speed > 0.4;
      const hop = Math.abs(Math.sin(b.phase)) * (moving ? 0.32 : 0.06);
      const squash = moving ? 1 + Math.cos(b.phase * 2) * 0.12 : 1 + Math.sin(b.phase * 2) * 0.04;
      const grow = b.born < 1 ? easeBack(b.born) : 1;
      const rise = (1 - Math.min(1, b.born * 1.4)) * -HEIGHT;
      this.p.set(b.x, this.height(b.x, b.z) + hop + rise, b.z);
      this.q.setFromEuler(this.e.set(moving ? 0.15 : 0, b.face, Math.sin(b.phase) * (moving ? 0.12 : 0.05)));
      const k = grow * (0.9 + (i % 4) * 0.06);
      this.s.set(k / Math.sqrt(squash), k * squash, k / Math.sqrt(squash));
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const easeBack = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
