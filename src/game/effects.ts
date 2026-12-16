import * as THREE from 'three';

const ringGeo = new THREE.RingGeometry(0.85, 1, 48);

interface Ring { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; r: number }

/** Pooled rising particles (restore sparkles, smog puffs). */
export class Sparkles {
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private geo = new THREE.BufferGeometry();
  private next = 0;

  constructor(scene: THREE.Scene, color: number, private n = 700, size = 0.3) {
    this.pos = new Float32Array(n * 3).fill(-999);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(this.geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  emit(x: number, z: number, count = 1, spread = 0.5, up = 2.5) {
    for (let i = 0; i < count; i++) {
      const j = this.next;
      this.next = (this.next + 1) % this.n;
      this.pos.set([x + (Math.random() - 0.5) * spread, 0.2, z + (Math.random() - 0.5) * spread], j * 3);
      this.vel.set([(Math.random() - 0.5) * 1.2, up * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 1.2], j * 3);
      this.life[j] = 0.6 + Math.random() * 0.6;
    }
  }

  update(dt: number) {
    for (let j = 0; j < this.n; j++) {
      if (this.life[j] <= 0) continue;
      this.life[j] -= dt;
      if (this.life[j] <= 0) { this.pos[j * 3 + 1] = -999; continue; }
      for (let a = 0; a < 3; a++) this.pos[j * 3 + a] += this.vel[j * 3 + a] * dt;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  clear() { this.life.fill(0); this.pos.fill(-999); }
}

/** Expanding rings for BloomWave pulses, Dew Rain and kills. */
export class Effects {
  private rings: Ring[] = [];
  constructor(private scene: THREE.Scene) {}

  ring(x: number, z: number, r: number, color: number, dur = 0.4) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.15, z);
    this.scene.add(mesh);
    this.rings.push({ mesh, mat, t: 0, dur, r });
  }

  update(dt: number) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const g = this.rings[i];
      g.t += dt;
      const k = g.t / g.dur;
      if (k >= 1) {
        this.scene.remove(g.mesh);
        g.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      g.mesh.scale.setScalar(Math.max(0.01, (1 - (1 - k) ** 3) * g.r));
      g.mat.opacity = 0.9 * (1 - k);
    }
  }

  clear() {
    for (const g of this.rings) { this.scene.remove(g.mesh); g.mat.dispose(); }
    this.rings = [];
  }
}
