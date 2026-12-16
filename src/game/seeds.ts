import * as THREE from 'three';
import type { Player } from './player';

const geo = new THREE.OctahedronGeometry(0.22, 0);
const mat = new THREE.MeshStandardMaterial({ color: 0xe8ff7a, emissive: 0xb8ff3a, emissiveIntensity: 1.2 });

interface Seed { obj: THREE.Mesh; vx: number; vz: number; t: number }

/** Bio-Seeds: XP pickups dropped by smog and restored ground. */
export class Seeds {
  private list: Seed[] = [];
  constructor(private scene: THREE.Scene) {}

  spawn(x: number, z: number, n = 1) {
    for (let i = 0; i < n && this.list.length < 250; i++) {
      const obj = new THREE.Mesh(geo, mat);
      obj.position.set(x, 0.5, z);
      this.scene.add(obj);
      const a = Math.random() * Math.PI * 2, s = n > 1 ? 2 + Math.random() * 4 : 1;
      this.list.push({ obj, vx: Math.cos(a) * s, vz: Math.sin(a) * s, t: Math.random() * 6 });
    }
  }

  /** Returns how many seeds the player collected this frame. */
  update(dt: number, player: Player): number {
    const pp = player.obj.position;
    let got = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], p = s.obj.position;
      s.t += dt;
      p.x += s.vx * dt; p.z += s.vz * dt;
      s.vx *= 1 - Math.min(1, dt * 3); s.vz *= 1 - Math.min(1, dt * 3);
      p.y = 0.5 + Math.sin(s.t * 4) * 0.12;
      s.obj.rotation.y += dt * 3;
      const dx = pp.x - p.x, dz = pp.z - p.z, d = Math.hypot(dx, dz);
      if (d < player.magnet) {
        const pull = 16 * dt / Math.max(d, 0.001);
        p.x += dx * Math.min(1, pull); p.z += dz * Math.min(1, pull);
      }
      if (d < 0.9) {
        this.scene.remove(s.obj);
        this.list.splice(i, 1);
        got++;
      }
    }
    return got;
  }

  clear() {
    for (const s of this.list) this.scene.remove(s.obj);
    this.list = [];
  }
}
