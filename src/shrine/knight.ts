import * as THREE from 'three';
import type { ShrineMap } from './map';

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, ...extra });

export const SLASH_RANGE = 3.2;
export const SLASH_HALF = 1.0; // radians, ~115 degree fan
const DASH_CD = 0.8;

/** Eco-Knight: leaf sword + wooden shield. Placeholder primitives until the Tripo model is ready. */
export class Knight {
  obj = new THREE.Group();
  private sword = new THREE.Group();
  private tunic = std(0x3f8f4a);
  private bob = 0;
  facing = Math.PI; // facing -z (north) at start
  moving = false;
  hearts = 5; maxHearts = 5;
  invuln = 0; hurtTime = 0;
  dashTime = 0; dashCd = 0;
  slashCd = 0; slashT = 0;
  falling = 0;
  kbx = 0; kbz = 0;
  speed = 7;
  lastSafe = new THREE.Vector3();

  get dirX() { return Math.sin(this.facing); }
  get dirZ() { return Math.cos(this.facing); }
  get pos() { return this.obj.position; }
  get dashReady() { return 1 - this.dashCd / DASH_CD; }

  constructor(scene: THREE.Scene) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.75, 8), this.tunic);
    body.position.y = 0.55;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.35, 0.1, 8), std(0x6b4a2b));
    belt.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), std(0xf2c9a0, { flatShading: false }));
    head.position.y = 1.15;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 8), this.tunic);
    hat.position.set(0, 1.5, -0.12);
    hat.rotation.x = -0.5;
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.05), std(0x222222));
    eyes.position.set(0, 1.18, 0.26);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 10), std(0x8a5a32));
    shield.rotation.z = Math.PI / 2;
    shield.position.set(-0.42, 0.65, 0.08);
    const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.14, 6), std(0x7dff6a, { emissive: 0x3fdc3a, emissiveIntensity: 0.6 }));
    emblem.rotation.y = -Math.PI / 2;
    emblem.position.set(-0.47, 0.65, 0.08);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 1.0), std(0xa8ff8a, { emissive: 0x4fdc3a, emissiveIntensity: 0.7 }));
    blade.position.z = 0.6;
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.08), std(0x6b4a2b));
    hilt.position.z = 0.1;
    this.sword.add(blade, hilt);
    this.sword.position.set(0.42, 0.65, 0.05);
    this.obj.add(body, belt, head, hat, eyes, shield, emblem, this.sword);
    this.obj.traverse((o) => { o.castShadow = true; });
    scene.add(this.obj);
  }

  reset(x: number, z: number) {
    Object.assign(this, { facing: Math.PI, hearts: 5, maxHearts: 5, invuln: 0, hurtTime: 0, dashTime: 0, dashCd: 0, slashCd: 0, slashT: 0, falling: 0, kbx: 0, kbz: 0 });
    this.obj.position.set(x, 0, z);
    this.lastSafe.set(x, 0, z);
  }

  slash() {
    if (this.slashCd > 0 || this.falling > 0) return false;
    this.slashCd = 0.32;
    this.slashT = 0.16;
    return true;
  }

  dash() {
    if (this.dashCd > 0 || this.falling > 0) return false;
    this.dashTime = 0.16;
    this.dashCd = DASH_CD;
    this.invuln = Math.max(this.invuln, 0.25);
    return true;
  }

  hurt(fromX: number, fromZ: number) {
    if (this.invuln > 0 || this.falling > 0) return false;
    this.hearts--;
    this.invuln = 1.1;
    this.hurtTime = 1.1;
    const dx = this.pos.x - fromX, dz = this.pos.z - fromZ, d = Math.hypot(dx, dz) || 1;
    this.kbx = (dx / d) * 9;
    this.kbz = (dz / d) * 9;
    return true;
  }

  move(dx: number, dz: number, dt: number, map: ShrineMap) {
    if (this.falling > 0) return;
    const len = Math.hypot(dx, dz);
    this.moving = len > 0.01;
    if (this.moving && this.slashT <= 0) {
      const target = Math.atan2(dx, dz);
      const d = Math.atan2(Math.sin(target - this.facing), Math.cos(target - this.facing));
      this.facing += d * Math.min(1, dt * 14);
    }
    let vx = 0, vz = 0;
    if (this.dashTime > 0) { vx = this.dirX * this.speed * 3.6; vz = this.dirZ * this.speed * 3.6; }
    else if (this.moving) {
      const slow = this.slashT > 0 ? 0.4 : 1;
      vx = (dx / len) * this.speed * slow; vz = (dz / len) * this.speed * slow;
    }
    vx += this.kbx; vz += this.kbz;
    const p = this.pos, nx = p.x + vx * dt, nz = p.z + vz * dt;
    if (this.dashTime > 0) { p.x = nx; p.z = nz; }
    else if (map.walkable(nx, nz)) { p.x = nx; p.z = nz; }
    else if (map.walkable(nx, p.z)) p.x = nx;
    else if (map.walkable(p.x, nz)) p.z = nz;
  }

  /** Returns 'fell' on the frame the knight lands back after falling into the void. */
  update(dt: number, map: ShrineMap): 'fell' | null {
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashTime = Math.max(0, this.dashTime - dt);
    this.slashCd = Math.max(0, this.slashCd - dt);
    this.slashT = Math.max(0, this.slashT - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    const decay = Math.exp(-dt * 10);
    this.kbx *= decay; this.kbz *= decay;

    let event: 'fell' | null = null;
    const p = this.pos;
    if (this.falling > 0) {
      this.falling -= dt;
      p.y -= dt * 18;
      if (this.falling <= 0) {
        this.hearts--;
        p.copy(this.lastSafe);
        this.invuln = 1.5;
        this.hurtTime = 1.5;
        event = 'fell';
      }
    } else if (this.dashTime <= 0) {
      if (map.walkable(p.x, p.z)) this.lastSafe.set(p.x, 0, p.z);
      else this.falling = 0.7;
    }

    this.obj.rotation.y = this.facing;
    this.bob += dt * (this.moving ? 14 : 3);
    if (this.falling <= 0) p.y = this.moving ? Math.abs(Math.sin(this.bob)) * 0.12 : 0;
    // Sword sweeps right-to-left across the front while slashing.
    const k = this.slashT > 0 ? 1 - this.slashT / 0.16 : -1;
    this.sword.rotation.y = k >= 0 ? 1.4 - k * 2.8 : 0.35;
    this.obj.scale.setScalar(this.dashTime > 0 ? 0.9 : 1);
    const blink = this.hurtTime > 0 && Math.floor(this.hurtTime * 14) % 2 === 0;
    this.tunic.emissive.setHex(blink ? 0xff2020 : 0x000000);
    return event;
  }
}
