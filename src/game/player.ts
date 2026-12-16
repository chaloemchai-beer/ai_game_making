import * as THREE from 'three';
import { ISLAND_R } from './world';

const petalGeo = new THREE.SphereGeometry(0.28, 8, 6);
const petalMat = new THREE.MeshStandardMaterial({ color: 0xff9ad5, emissive: 0xff5fae, emissiveIntensity: 0.6 });

/** Guardian drone. Placeholder primitives until the Tripo model is ready. */
export class Player {
  obj = new THREE.Group();
  private bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f7f2, roughness: 0.4 });
  private ring: THREE.Mesh;
  private petalGroup = new THREE.Group();
  private bob = 0;
  private facing = 0;
  petalAngle = 0;

  hp = 100; maxHp = 100; speed = 8; invuln = 0;
  waveRadius = 4; waveInterval = 1.3; waveTimer = 0; waveDamage = 1;
  petals = 0;
  rainInterval = 0; rainTimer = 0; rainRadius = 3;
  magnet = 3; xp = 0; level = 1;

  get xpNeed() { return 3 + this.level * 2; }

  constructor(scene: THREE.Scene) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), this.bodyMat);
    body.castShadow = true;
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.8, 0.09, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0x7dff6a, emissive: 0x3fdc3a, emissiveIntensity: 0.9 }),
    );
    this.ring.rotation.x = Math.PI / 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0x4fbf4a }));
    leaf.position.y = 0.7;
    leaf.rotation.z = 0.3;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x1b3b2a, emissive: 0x7affc4, emissiveIntensity: 0.8 }));
    eye.position.set(0, 0.1, 0.5);
    this.obj.add(body, this.ring, leaf, eye);
    scene.add(this.obj, this.petalGroup);
    this.reset();
  }

  reset() {
    Object.assign(this, {
      hp: 100, maxHp: 100, speed: 8, invuln: 0, waveRadius: 4.5, waveInterval: 1.2, waveTimer: 0.3, waveDamage: 1,
      rainInterval: 0, rainTimer: 0, rainRadius: 3, magnet: 3, xp: 0, level: 1,
    });
    this.setPetals(0);
    this.obj.position.set(0, 0.9, 0);
  }

  setPetals(n: number) {
    this.petals = n;
    this.petalGroup.clear();
    for (let i = 0; i < n; i++) this.petalGroup.add(new THREE.Mesh(petalGeo, petalMat));
  }

  move(dx: number, dz: number, dt: number) {
    const len = Math.hypot(dx, dz);
    const p = this.obj.position;
    if (len > 0.01) {
      p.x += (dx / len) * this.speed * dt;
      p.z += (dz / len) * this.speed * dt;
      const target = Math.atan2(dx, dz);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 12);
      this.obj.rotation.y = this.facing;
    }
    const r = Math.hypot(p.x, p.z), max = ISLAND_R - 0.6;
    if (r > max) { p.x *= max / r; p.z *= max / r; }
  }

  update(dt: number) {
    this.bob += dt * 3;
    this.obj.position.y = 0.9 + Math.sin(this.bob) * 0.12;
    this.ring.rotation.z += dt * 2;
    this.invuln = Math.max(0, this.invuln - dt);
    const blink = this.invuln > 0 && Math.floor(this.invuln * 16) % 2 === 0;
    this.bodyMat.emissive.setHex(blink ? 0xff3030 : 0x000000);

    this.petalAngle += dt * 3.2;
    const p = this.obj.position;
    this.petalGroup.children.forEach((m, i) => {
      const a = this.petalAngle + (i / this.petals) * Math.PI * 2;
      m.position.set(p.x + Math.cos(a) * 2.2, 0.7, p.z + Math.sin(a) * 2.2);
    });
  }

  petalPositions() { return this.petalGroup.children.map((m) => m.position); }
}
