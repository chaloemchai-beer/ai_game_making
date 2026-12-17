import * as THREE from 'three';
import { Boss, type BossHit, type Move } from './boss';
import type { Ground } from './map';
import type { Knight } from './knight';
import type { Hazards } from './hazards';
import { NOISE_GLSL, useNoise } from './forest';
import { ROAR, WAKE, burst, hurl, leap, plunge, smash, sweep } from './monstermoves';

/** Where it may leap to: the forge island, metres from the city's centre. */
const ISLE = 23;
const N_POOL = 12, POOL_LIFE = 4.6;

/** Lava left burning on the stone. Pooled discs; they hurt anyone standing in them. */
class Pools {
  private list: { mesh: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; r: number }[] = [];
  private next = 0;
  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < N_POOL; i++) {
      const u: Record<string, THREE.IUniform> = { uT: { value: i * 7 }, uK: { value: 0 }, uSeed: { value: i * 3.7 }, uNoiseTex: { value: null } };
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: u,
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uT, uK, uSeed; varying vec2 vP; ${NOISE_GLSL}
          void main(){ vec2 p = vP * 2.2 + uSeed; float n = dFbm(p + uT * 0.12), edge = length(vP) + (dNoise(vP * 3.0 + uSeed) - 0.5) * 0.5;
            float a = smoothstep(uK, uK - 0.16, edge); if (a < 0.01) discard;
            float crack = 1.0 - smoothstep(0.0, 0.3, abs(n - 0.5) * 2.0), cool = 1.0 - smoothstep(0.1, 0.75, uK);
            vec3 c = mix(vec3(1.0, 0.24, 0.03), vec3(0.14, 0.03, 0.02), smoothstep(0.4, 0.8, n + cool * 0.4)); c = mix(c, vec3(2.0, 0.95, 0.25), crack * (1.0 - cool * 0.7));
            gl_FragColor = vec4(c, a); }`,
      });
      useNoise(mat);
      const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh);
      this.list.push({ mesh, u, t: 99, r: 1 });
    }
  }
  add(x: number, y: number, z: number, r: number) {
    const p = this.list[this.next++ % N_POOL];
    p.t = 0; p.r = r; p.mesh.position.set(x, y + 0.05 + (this.next % 5) * 0.004, z); p.mesh.scale.setScalar(r * 1.25); p.mesh.visible = true;
  }
  /** Ages the pools; true when (x, z) is standing in a live one. */
  update(dt: number, x: number, z: number) {
    let burnt = false;
    for (const p of this.list) {
      if (!p.mesh.visible) continue;
      p.t += dt; p.u.uT.value += dt;
      p.u.uK.value = Math.min(1, p.t * 5) * Math.min(1, (POOL_LIFE - p.t) / 1.2) * 0.8;
      if (p.t > POOL_LIFE) { p.mesh.visible = false; continue; }
      if (p.t > 0.45 && p.t < POOL_LIFE - 0.8 && Math.hypot(x - p.mesh.position.x, z - p.mesh.position.z) < p.r * 0.85) burnt = true;
    }
    return burnt;
  }
  clear() { for (const p of this.list) { p.t = 99; p.mesh.visible = false; } }
}

/** Cinderhold's guardian. Cold stone until the third furnace is lit; then it fights in slabs and floods: every heavy
 *  blow leaves lava behind, and below half health it calls fire down from the crater. */
export class LavaGolem extends Boss {
  readonly name = 'Cinder Colossus';
  readonly title = 'Keeper of the Great Forge';
  readonly intro = { track: WAKE, end: 4.9, roar: 2.95 };
  /** The furnaces are lit: it can wake, and be hurt. */
  lit = false;
  protected maxHp = 34;
  protected ember: [number, number, number] = [0.05, 0.012, 0];
  protected speed = 1.8; protected radius = 1.7; protected stride = 0.55; protected cadence = 1.35;
  private heat = { value: 0.06 }; private clock = { value: 0 };
  private pools: Pools; private burnT = 0;
  private pool = (x: number, z: number, r: number) => { if (Math.hypot(x, z) < ISLE + 3) this.pools.add(x, this.haz.top(x, z, r * 0.9), z, r); };

  protected moves: Record<string, Move> = {
    slam: {
      track: smash(1.05), end: 2.5, open: 1.25, min: 0, max: 6.5, turn: [1.4, 0.55], start: () => {},
      tick: (t, dt) => {
        if (t < 0.55 || t - dt >= 0.55) return;
        const { x, z } = this.pos, fx = this.fx, fz = this.fz;
        this.haz.add({ shape: 'line', x, z, yaw: this.facing, r: 7.4, w: 3, delay: 0.5, owner: this, hit: this.strike, boom: () => { this.onImpact(x + fx * 3.6, z + fz * 3.6, true); for (let i = 0; i < this.phase + 1; i++) this.pool(x + fx * (3.4 + i * 2), z + fz * (3.4 + i * 2), 1.5); } });
      },
    },
    sweep: { track: sweep(0.95), end: 2.05, open: 1.15, min: 0, max: 5, start: () => { this.aim(); this.sector(5.6, 1.45, 0.95); } },
    quake: { track: leap(0.85, 0.8), end: 2.9, open: 1.75, min: 5, max: 15, start: () => { this.hold(); this.markLeap(3.4, 0.85, 0.8, 12, 12); }, tick: (t) => this.flyLeap(t, 0.85, 0.8, 4.2) },
    magma: {
      track: hurl(0.95), end: 2.1, open: 1.15, min: 6, max: 34,
      start: () => {
        this.aim();
        for (let i = 0; i < this.phase + 1; i++) { const a = i * 2.1 + 0.4, o = i ? 3.2 : 0; this.lob(this.pos.x + this.fx, 4.6, this.pos.z + this.fz, this.kx + Math.cos(a) * o, this.kz + Math.sin(a) * o, 0.95 + i * 0.12, 0.75, 1.9); }
      },
    },
    vents: { // fists in the floor: the ground splits toward Wren
      track: plunge(0.85), end: 2.4, open: 1.5, min: 3, max: 18,
      start: () => {
        this.aim();
        const d = Math.hypot(this.kx - this.pos.x, this.kz - this.pos.z) + 2, n = Math.min(7, Math.ceil(d / 2.1));
        for (let i = 0; i < n; i++) { const k = 2.6 + i * 2.1, s = Math.sin(i * 1.9) * 0.7; this.flood(this.pos.x + this.fx * k + this.fz * s, this.pos.z + this.fz * k - this.fx * s, 1.45, 0.9 + i * 0.13); }
      },
    },
    rain: { // fire from the crater
      track: burst(1.2), end: 3, open: 1.7, min: 0, max: 34, phase: 2,
      start: () => {
        const a0 = Math.random() * 6.28;
        for (let i = 0; i < 6; i++) { const a = a0 + i * 1.26, o = i ? 3.4 + (i % 2) * 2.2 : 0; this.lob(this.kx + Math.cos(a) * o + 5, 19, this.kz + Math.sin(a) * o - 5, this.kx + Math.cos(a) * o, this.kz + Math.sin(a) * o, 0.75 + i * 0.16, 0.85, 1.7); }
      },
    },
    roar: { track: ROAR, end: 2, open: 9, min: 99, max: 99, start: () => this.circle(this.pos.x, this.pos.z, 4.4, 0.8, { wave: 14 }) },
  };

  constructor(scene: THREE.Scene, haz: Hazards) {
    super(scene, haz);
    this.tall = 4.4;
    haz.kindle();
    this.pools = new Pools(scene);
    this.load('lava_golem.glb', GOLEM_SCALE);
  }

  get dormant() { return this.lit && this.state === 'dormant'; }
  slash(...a: Parameters<Boss['slash']>): BossHit { return this.lit ? super.slash(...a) : null; }
  protected armor(_rel: number, open: boolean) { return open ? 1.6 : 0.8; }
  protected hurt() { if (this.phase === 1 && this.hp < this.maxHp / 2) { this.phase = 2; this.haz.cancel(this); this.pos.y = 0; this.begin('roar'); this.onPhase(2); } }
  clear() { super.clear(); this.pools.clear(); }

  /** Keeps its leaps on the island when Wren has stepped off it. */
  private hold() { const d = Math.hypot(this.kx, this.kz); if (d > ISLE) { this.kx *= ISLE / d; this.kz *= ISLE / d; } }
  private flood(x: number, z: number, r: number, delay: number) {
    if (!this.map.walkable(x, z)) return;
    this.haz.add({ shape: 'circle', x, z, r, delay, owner: this, hit: this.strike, boom: () => { this.onImpact(x, z, false); this.pool(x, z, r); } });
  }
  /** A glowing boulder to (x, z) that leaves a pool. */
  private lob(fx: number, fy: number, fz: number, x: number, z: number, wait: number, dur: number, r: number) {
    if (!this.map.walkable(x, z)) return;
    this.haz.throwRock(fx, fy, fz, x, z, wait, dur);
    this.flood(x, z, r, wait + dur);
  }

  update(dt: number, knight: Knight, map: Ground, hit: (x: number, z: number) => void) {
    super.update(dt, knight, map, hit);
    const p = knight.pos;
    this.burnT -= dt;
    if (this.pools.update(dt, p.x, p.z) && !knight.airborne && this.burnT <= 0) { this.burnT = 1; hit(p.x, p.z); }
  }

  protected look(dt: number) {
    super.look(dt);
    if (this.rig) this.rig.model.position.y += this.haz.ground?.(this.pos.x, this.pos.z) ?? 0.39; // the rig stands it at zero; the forge floor is higher
    if (!this.mats.length) return;
    for (const m of this.mats) if (!m.userData.lava) this.kindle(m);
    this.clock.value += dt;
    const s = this.state, to = !this.lit || s === 'dying' || s === 'dead' ? 0.06 : s === 'dormant' ? 0.25 : s === 'stagger' ? 0.5 : (this.phase > 1 ? 1.9 : 1.15) + (s === 'move' ? 0.5 : 0);
    this.heat.value += (to - this.heat.value) * Math.min(1, dt * 2.2);
  }
  /** Makes the red and yellow of its texture burn with `heat`, and leaves the stone alone. */
  private kindle(m: THREE.MeshStandardMaterial) {
    m.userData.lava = true;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHeat = this.heat; sh.uniforms.uClock = this.clock;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHeat, uClock;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float lv = smoothstep(0.12, 0.5, diffuseColor.r - diffuseColor.b * 1.25) * smoothstep(0.18, 0.5, diffuseColor.r);
            totalEmissiveRadiance += (diffuseColor.rgb * vec3(1.5, 0.95, 0.5) + vec3(0.25, 0.04, 0.0)) * lv * uHeat * (0.85 + 0.15 * sin(uClock * 2.6 + vViewPosition.y * 1.4));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.3, 0.26, 0.28), lv * (1.0 - min(1.0, uHeat))); }`);
    };
    m.customProgramCacheKey = () => 'lava-golem';
    m.needsUpdate = true;
  }
  dispose() { for (const m of this.mats) for (const t of [m.normalMap, m.roughnessMap, m.metalnessMap]) t?.dispose(); }
}
/** The export stands just under one unit tall; this makes it about 4.6 m. */
const GOLEM_SCALE = 4.7;
