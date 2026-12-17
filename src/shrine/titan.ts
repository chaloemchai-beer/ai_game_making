import * as THREE from 'three';
import type { Move } from './boss';
import { Keeper } from './keeper';
import type { Hazards } from './hazards';
import type { Ground } from './map';
import type { Knight } from './knight';
import { slide } from './collide';
import { at, type Rig } from './rig';
import { CHARGE, ROAR, WAKE, burst, hurl, plunge, smash, sweep } from './monstermoves';

const NECK = at('nk') + 2;
/** The Old City's guardian: buses, pipes and pavement the Blight has pulled together round a beating heart. A brawler.
 *  It bulldozes, and drags Wren in by the iron she carries; the heart in its chest is the place to strike when it tires. */
export class ScrapTitan extends Keeper {
  readonly name = 'Scrap Titan';
  readonly title = 'All They Left Behind';
  readonly intro = { track: WAKE, end: 4.9, roar: 2.95 };
  readonly tone: [number, number] = [0x9a40ff, 0xb08a60];
  readonly fury = 'Its chest tears open. Strike the heart!';
  protected maxHp = 32;
  protected ember: [number, number, number] = [0.03, 0.02, 0.03];
  protected speed = 2; protected radius = 1.7; protected stride = 0.5; protected cadence = 1.4;
  protected isle = 20;
  private pulse = { value: 0.1 }; private pull = 0;

  protected moves: Record<string, Move> = {
    pound: {
      track: smash(1), end: 2.4, open: 1.2, min: 0, max: 6, turn: [1.4, 0.5], start: () => {},
      tick: (t, dt) => { if (t >= 0.5 && t - dt < 0.5) { const { x, z } = this.pos, fx = this.fx, fz = this.fz; this.haz.add({ shape: 'line', x, z, yaw: this.facing, r: 7, w: 3.2, delay: 0.5, owner: this, hit: this.strike, boom: () => this.onImpact(x + fx * 3.8, z + fz * 3.8, true) }); } },
    },
    bus: { track: sweep(0.95), end: 2, open: 1.15, min: 0, max: 5.4, start: () => { this.aim(); this.sector(6, 1.6, 0.95); } },
    charge: { // straight through
      track: CHARGE, end: 3.1, open: 1.75, min: 6, max: 19,
      start: () => { this.aim(); this.haz.add({ shape: 'line', x: this.pos.x, z: this.pos.z, yaw: this.facing, r: 15, w: 3.4, delay: 0.85, hit: null, owner: this }); this.rammed = false; },
      tick: (t, dt) => {
        if (t < 0.85 || t > 1.7) return;
        slide(this.map, this.pos, this.fx * 17 * dt, this.fz * 17 * dt);
        if (Math.floor(t * 9) !== Math.floor((t - dt) * 9)) this.onImpact(this.pos.x, this.pos.z, false);
        if (!this.rammed && Math.hypot(this.kx - this.pos.x, this.kz - this.pos.z) < 2.5) { this.rammed = true; this.hit(this.pos.x, this.pos.z); }
      },
    },
    debris: { // whatever is to hand
      track: hurl(0.95), end: 2, open: 1.1, min: 7, max: 30,
      start: () => {
        this.aim();
        for (let i = 0; i < this.phase + 1; i++) {
          const a = i * 2.2 + 0.5, o = i ? 3 : 0, x = this.kx + Math.cos(a) * o, z = this.kz + Math.sin(a) * o;
          if (!this.map.walkable(x, z)) continue;
          this.haz.throwRock(this.pos.x + this.fx, 4.4, this.pos.z + this.fz, x, z, 0.95 + i * 0.14, 0.7);
          this.circle(x, z, 2.1, 1.65 + i * 0.14);
        }
      },
    },
    magnet: { // run, or be under it when it lands
      track: burst(1.75), end: 3.2, open: 2, min: 3, max: 15,
      start: () => { this.pull = 1; this.circle(this.pos.x, this.pos.z, 4.6, 1.75); },
    },
    cables: { // cracks run out in a star, then between the points of it
      track: plunge(0.85), end: 2.7, open: 1.75, min: 0, max: 14, phase: 2,
      start: () => { for (let i = 0; i < 8; i++) this.crack(this.facing + (i * Math.PI) / 4, i % 2 ? 1.5 : 0.9); },
    },
    throb: { track: burst(1.2), end: 3, open: 1.9, min: 0, max: 12, phase: 2, start: () => { this.circle(this.pos.x, this.pos.z, 3.2, 1.2, { wave: 15 }); this.circle(this.pos.x, this.pos.z, 3.2, 1.85, { wave: 15, quiet: true }); } },
    roar: { track: ROAR, end: 2, open: 9, min: 99, max: 99, start: () => this.circle(this.pos.x, this.pos.z, 4.4, 0.8, { wave: 14 }) },
  };
  private rammed = false;

  constructor(scene: THREE.Scene, haz: Hazards) {
    super(scene, haz);
    this.tall = 4.5;
    this.load('scrap_titan.glb', 5.2);
  }
  /** Its head sits low and forward; the shared poses would tip the bus's face to the sky. */
  protected adopt(rig: Rig) {
    const solve = rig.update.bind(rig);
    rig.update = (dt: number, rate?: number) => { rig.want[NECK] = Math.max(0.35, rig.want[NECK] + 0.75); solve(dt, rate); };
    super.adopt(rig);
  }
  private crack(yaw: number, delay: number) {
    const { x, z } = this.pos, dx = Math.sin(yaw), dz = Math.cos(yaw);
    this.haz.add({ shape: 'line', x, z, yaw, r: 10, w: 1.4, delay, owner: this, hit: this.strike, boom: () => { for (let k = 2.5; k < 10; k += 1.8) this.haz.erupt(x + dx * k, z + dz * k, 0.4, 2, 0.8); this.onImpact(x + dx * 5, z + dz * 5, false); } });
  }

  update(dt: number, knight: Knight, map: Ground, hit: (x: number, z: number) => void) {
    super.update(dt, knight, map, hit);
    if (this.state !== 'move' || this.st > 1.7) this.pull = 0;
    if (this.pull && this.st > 0.35) { // her blade and shield lean toward it; running outpaces it, walking does not
      const dx = this.pos.x - knight.pos.x, dz = this.pos.z - knight.pos.z, d = Math.hypot(dx, dz) || 1;
      if (d > 2.6 && knight.dashTime <= 0) slide(map, knight.pos, (dx / d) * 4.6 * dt, (dz / d) * 4.6 * dt);
    }
  }
  /** The heart faces forward: from the front, a tired titan takes twice the blow. */
  protected armor(rel: number, open: boolean) { return open ? (rel < 1 ? 2 : 1.3) : 0.8; }

  protected look(dt: number) {
    super.look(dt);
    for (const m of this.mats) if (!m.userData.heart) this.wire(m);
    const s = this.state, on = this.lit && s !== 'dying' && s !== 'dead', beat = Math.max(0, Math.sin(this.t * (this.phase > 1 ? 6 : 3.4))) ** 4;
    const to = !on ? 0.08 : s === 'dormant' ? 0.4 : this.pull ? 3.4 : (this.phase > 1 ? 1.7 : 1) + beat * 1.1 + (s === 'stagger' ? 1 : 0);
    this.pulse.value += (to - this.pulse.value) * Math.min(1, dt * 9);
  }
  /** Lights the violet of its texture with `pulse`; the scrap stays dull. */
  private wire(m: THREE.MeshStandardMaterial) {
    m.userData.heart = true;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uPulse = this.pulse;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPulse;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float v = smoothstep(0.04, 0.3, min(diffuseColor.r, diffuseColor.b) - diffuseColor.g * 1.1);
            totalEmissiveRadiance += (diffuseColor.rgb * 1.6 + vec3(0.22, 0.03, 0.4)) * v * uPulse; }`);
    };
    m.customProgramCacheKey = () => 'scrap-titan';
    m.needsUpdate = true;
  }
}
