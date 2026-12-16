import * as THREE from 'three';
import type { World } from './world';

const crystalGeo = new THREE.OctahedronGeometry(0.6, 0);
const crystalMat = new THREE.MeshStandardMaterial({ color: 0xffb8f0, emissive: 0xff5fd0, emissiveIntensity: 1.1, flatShading: true });
const beamGeo = new THREE.CylinderGeometry(0.18, 0.35, 14, 10, 1, true);
const beamMat = new THREE.MeshBasicMaterial({ color: 0xff9be6, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });

export interface BloomNode { obj: THREE.Group; x: number; z: number; t: number }

/** Bloom Nodes: glowing crystals on polluted ground. A BloomWave that touches one bursts it and can chain to others. */
export class BloomNodes {
  list: BloomNode[] = [];
  private timer = 2;
  constructor(private scene: THREE.Scene) {}

  update(dt: number, world: World) {
    this.timer -= dt;
    if (this.timer <= 0 && this.list.length < 4) {
      this.timer = 5;
      this.trySpawn(world);
    }
    for (const n of this.list) {
      n.t += dt;
      const s = Math.min(1, n.t * 2);
      n.obj.scale.setScalar(s);
      n.obj.children[0].rotation.y += dt * 1.5;
      n.obj.children[0].position.y = 1.2 + Math.sin(n.t * 3) * 0.2;
    }
  }

  private trySpawn(world: World) {
    for (let tries = 0; tries < 10; tries++) {
      const t = world.randomPollutedTile();
      if (!t || Math.hypot(t.x, t.z) < 5) continue;
      if (this.list.some((n) => Math.hypot(n.x - t.x, n.z - t.z) < 8)) continue;
      const obj = new THREE.Group();
      const crystal = new THREE.Mesh(crystalGeo, crystalMat);
      crystal.scale.set(1, 1.6, 1);
      crystal.castShadow = true;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 7;
      obj.add(crystal, beam);
      obj.position.set(t.x, 0, t.z);
      this.scene.add(obj);
      this.list.push({ obj, x: t.x, z: t.z, t: 0 });
      return;
    }
  }

  /** Removes and returns nodes inside the circle. */
  take(x: number, z: number, r: number): BloomNode[] {
    const hit = this.list.filter((n) => Math.hypot(n.x - x, n.z - z) <= r);
    for (const n of hit) this.scene.remove(n.obj);
    this.list = this.list.filter((n) => !hit.includes(n));
    return hit;
  }

  clear() {
    for (const n of this.list) this.scene.remove(n.obj);
    this.list = [];
    this.timer = 2;
  }
}
