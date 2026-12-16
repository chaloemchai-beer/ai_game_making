import * as THREE from 'three';

const ringGeo = new THREE.RingGeometry(0.85, 1, 48);

interface Ring { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; r: number }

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
