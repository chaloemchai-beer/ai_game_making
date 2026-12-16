import * as THREE from 'three';
import { ISLAND_R, type World } from './world';
import type { Player } from './player';

const smogGeo = new THREE.IcosahedronGeometry(1, 1);
const blobGeo = new THREE.CircleGeometry(1, 20);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });

export interface Enemy {
  obj: THREE.Group; mat: THREE.MeshStandardMaterial; blob: THREE.Mesh;
  hp: number; maxHp: number; speed: number; radius: number; boss: boolean;
  flash: number; age: number; wobble: number; minionTimer: number;
}

/** Smog blobs: walk to the player, re-pollute the ground they cross. */
export class Enemies {
  list: Enemy[] = [];
  bossSpawned = false;
  surge = false;
  onBoss: () => void = () => {};
  private spawnTimer = 1.5;

  constructor(private scene: THREE.Scene) {}

  spawn(boss: boolean, at?: { x: number; z: number }) {
    const mat = new THREE.MeshStandardMaterial({
      color: boss ? 0x2a1420 : 0x2b2433, emissive: boss ? 0x6a1030 : 0x3a1d4a, emissiveIntensity: 0.6, roughness: 1, flatShading: true,
    });
    const obj = new THREE.Group();
    const size = boss ? 2.6 : 0.6 + Math.random() * 0.2;
    for (const [x, y, z, s] of [[0, 0, 0, 1], [0.6, 0.2, 0.2, 0.6], [-0.5, 0.3, -0.3, 0.55], [0.1, 0.6, -0.4, 0.5]]) {
      const puff = new THREE.Mesh(smogGeo, mat);
      puff.position.set(x, y, z);
      puff.scale.setScalar(s);
      puff.castShadow = true;
      obj.add(puff);
    }
    let x: number, z: number;
    if (at) { x = at.x; z = at.z; } else {
      const a = Math.random() * Math.PI * 2;
      x = Math.cos(a) * (ISLAND_R - 1); z = Math.sin(a) * (ISLAND_R - 1);
    }
    obj.position.set(x, size, z);
    obj.scale.setScalar(0.01);
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.rotation.x = -Math.PI / 2;
    this.scene.add(obj, blob);
    const hp = boss ? 45 : 1 + Math.floor(Math.random() * 2);
    this.list.push({
      obj, mat, blob, hp, maxHp: hp, speed: boss ? 1.7 : 2.4 + Math.random() * 1.2, radius: size, boss,
      flash: 0, age: 0, wobble: Math.random() * 10, minionTimer: 3,
    });
  }

  /** Returns contact damage dealt to the player this frame. */
  update(dt: number, time: number, player: Player, world: World): number {
    if (!this.bossSpawned && time >= 55) {
      this.bossSpawned = true;
      this.spawn(true);
      this.onBoss();
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.list.length < 110) {
      this.spawnTimer = Math.max(0.35, 1.8 - time * 0.016) * (this.surge ? 0.5 : 1);
      const n = 1 + Math.floor(time / 30);
      for (let i = 0; i < n; i++) this.spawn(false);
    }

    const pp = player.obj.position;
    let damage = 0;
    for (const e of this.list) {
      e.age += dt;
      e.wobble += dt * 2;
      const p = e.obj.position;
      const dx = pp.x - p.x, dz = pp.z - p.z, d = Math.hypot(dx, dz) || 1;
      const side = Math.sin(e.wobble) * 0.5;
      const spd = e.speed * (this.surge ? 1.25 : 1);
      p.x += ((dx / d) + (-dz / d) * side) * spd * dt;
      p.z += ((dz / d) + (dx / d) * side) * spd * dt;
      p.y = e.radius * 0.8 + Math.sin(e.wobble * 1.5) * 0.15;
      e.obj.rotation.y += dt * 0.8;
      e.blob.position.set(p.x, 0.05, p.z);
      e.blob.scale.setScalar(Math.min(1, e.age * 2.5) * e.radius * 1.1);
      const grow = Math.min(1, e.age * 2.5) * e.radius;
      e.obj.scale.setScalar(grow * (1 + Math.sin(e.wobble * 3) * 0.04));

      world.polluteCircle(p.x, p.z, e.boss ? 4 : 1.2, (e.boss ? 2.5 : 0.9) * dt);

      e.flash = Math.max(0, e.flash - dt);
      e.mat.emissive.setHex(e.flash > 0 ? 0xffffff : e.boss ? 0x6a1030 : 0x3a1d4a);

      if (d < e.radius + 0.6) { damage = Math.max(damage, e.boss ? 20 : 8); if (!e.boss) { p.x -= (dx / d) * 1.5; p.z -= (dz / d) * 1.5; } }

      if (e.boss) {
        e.minionTimer -= dt;
        if (e.minionTimer <= 0) {
          e.minionTimer = 3;
          for (let i = 0; i < 3; i++) this.spawn(false, { x: p.x + (Math.random() - 0.5) * 4, z: p.z + (Math.random() - 0.5) * 4 });
        }
      }
    }
    return damage;
  }

  damageCircle(x: number, z: number, r: number, dmg: number, onKill: (e: Enemy) => void) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i], p = e.obj.position;
      if (Math.hypot(p.x - x, p.z - z) > r + e.radius * 0.8) continue;
      e.hp -= dmg;
      e.flash = 0.1;
      if (e.hp <= 0) {
        this.remove(i);
        onKill(e);
      }
    }
  }

  get boss() { return this.list.find((e) => e.boss); }

  private remove(i: number) {
    const e = this.list[i];
    this.scene.remove(e.obj, e.blob);
    e.mat.dispose();
    this.list.splice(i, 1);
  }

  clear() {
    for (let i = this.list.length - 1; i >= 0; i--) this.remove(i);
    this.bossSpawned = false;
    this.surge = false;
    this.spawnTimer = 1.5;
  }
}
