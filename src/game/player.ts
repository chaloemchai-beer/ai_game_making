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
  private waveRing: THREE.Mesh;
  dirX = 0; dirZ = -1; moving = false;
  dashCd = 0; dashTime = 0; hurtTime = 0;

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
    // Faint ground ring = BloomWave reach, so players can read distance in 3D.
    this.waveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1, 64),
      new THREE.MeshBasicMaterial({ color: 0x9dff7a, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.waveRing.rotation.x = -Math.PI / 2;
    scene.add(this.obj, this.petalGroup, this.waveRing);
    this.reset();
  }

  reset() {
    Object.assign(this, {
      hp: 100, maxHp: 100, speed: 8, invuln: 0, waveRadius: 4.5, waveInterval: 1.2, waveTimer: 0.3, waveDamage: 1,
      rainInterval: 0, rainTimer: 0, rainRadius: 3, magnet: 3, xp: 0, level: 1, dashCd: 0, dashTime: 0, hurtTime: 0, dirX: 0, dirZ: -1,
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
    let len = Math.hypot(dx, dz);
    const p = this.obj.position;
    this.moving = len > 0.01;
    if (this.moving) { this.dirX = dx / len; this.dirZ = dz / len; }
    if (this.dashTime > 0) { dx = this.dirX; dz = this.dirZ; len = 1; }
    if (len > 0.01) {
      const spd = this.speed * (this.dashTime > 0 ? 3.2 : 1);
      p.x += (dx / len) * spd * dt;
      p.z += (dz / len) * spd * dt;
      const target = Math.atan2(dx, dz);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 12);
      this.obj.rotation.y = this.facing;
    }
    const r = Math.hypot(p.x, p.z), max = ISLAND_R - 0.6;
    if (r > max) { p.x *= max / r; p.z *= max / r; }
  }

  /** Short burst with brief invulnerability. Returns true if it fired. */
  dash() {
    if (this.dashCd > 0) return false;
    this.dashTime = 0.2;
    this.dashCd = 1.6;
    this.invuln = Math.max(this.invuln, 0.3);
    return true;
  }

  update(dt: number) {
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashTime = Math.max(0, this.dashTime - dt);
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    this.waveRing.position.set(this.obj.position.x, 0.06, this.obj.position.z);
    this.waveRing.scale.setScalar(this.waveRadius);
    this.bob += dt * 3;
    this.obj.position.y = 0.9 + Math.sin(this.bob) * 0.12;
    this.ring.rotation.z += dt * 2;
    this.invuln = Math.max(0, this.invuln - dt);
    const blink = this.hurtTime > 0 && Math.floor(this.hurtTime * 16) % 2 === 0;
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
