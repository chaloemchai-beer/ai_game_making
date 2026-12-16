import * as THREE from 'three';
import type { RegionId } from './world';
import { S, type ShrineMap } from './map';

/** How the Blight feels to stand in. `DREAD` holds every tunable; the class turns where Wren stands into one 0..1 value
 *  that darkens the light, thickens the haze, dirties the lens and wakes the voices, and puts eyes among the trees. */
export const DREAD = {
  /** Strength of each region while its ground is still blighted. */
  region: { hollow: 0.95, ashen: 1, thorn: 0.72, rusted: 0.85, river: 0.6, moss: 0.55, weald: 0.62, march: 0.6, frost: 0.35, dawn: 0.3, downs: 0.12, mere: 0.12 } as Record<RegionId, number>,
  /** Beside a camp, a nest or a sleeping guardian it is never less than this, fading out over `reach` metres. */
  lair: 0.95, reach: 26,
  /** Seconds it takes to settle in, and to lift. */
  rise: 2.2, fall: 1.4,
  /** Strength of the light Wren carries at full dread. */
  seed: 26,
  /** Eyes: pairs kept, how far off they open (metres), and how near Wren may come before they close. */
  eyes: 7, eyeFrom: 17, eyeTo: 34, eyeShy: 12,
  /** Seconds between flickers of far lightning at full dread. */
  flash: [9, 22],
};

const AROUND: [number, number][] = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [8, 8], [-8, 8], [8, -8], [-8, -8]];

/** 0..1: how blighted the ground is around a world position, or null off the shrine's own tiles. */
function taint(map: ShrineMap, x: number, z: number) {
  let sum = 0, n = 0;
  for (const [dx, dz] of AROUND) { const t = map.tileAt((x + dx) / S, (z + dz) / S); if (t) { sum += 1 - t.shown; n++; } }
  return n ? sum / n : null;
}

interface Eye { x: number; y: number; z: number; open: number; t: number; life: number; blink: number }

export class Dread {
  /** Smoothed value, 0..1. */
  k = 0;
  /** Brightness of the far lightning this frame, 0..1. */
  flash = 0;
  /** Called when lightning shows, with its strength. */
  onFlash: (k: number) => void = () => {};
  /** Steady light instead of flicker, for players who turn flashes off. */
  calm = false;
  /** The seed Wren carries gives a little warm light when the dark closes in, so she and what comes at her stay readable. */
  private seed = new THREE.PointLight(0xffc98a, 0, 11, 1.5);
  private mesh: THREE.InstancedMesh;
  private eyes: Eye[] = [];
  private state: THREE.InstancedBufferAttribute;
  private flashT = 8; private flashAge = 9;
  private next = 0;
  private m = new THREE.Matrix4();

  constructor(scene: THREE.Scene, private map: ShrineMap) {
    const g = new THREE.PlaneGeometry(1, 0.5), n = DREAD.eyes;
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aE', this.state);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec2 aE; varying vec2 vU, vE; void main(){ vU = uv * 2.0 - 1.0; vE = aE; vec4 mv = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0); mv.xy += position.xy * instanceMatrix[0].x; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec2 vU, vE;
        void main(){ // two slanted slits with a hot core; vE.x opens the lids
          vec2 p = vec2(abs(vU.x) - 0.42, vU.y); p.y -= p.x * 0.35;
          float lid = max(0.04, vE.x), d = length(vec2(p.x / 0.3, p.y / (0.42 * lid))), slit = smoothstep(0.05, 0.11, abs(p.x));
          float core = smoothstep(1.0, 0.5, d) * mix(0.35, 1.0, slit), glow = exp(-dot(p, p) * 9.0) * 0.3;
          gl_FragColor = vec4((vec3(1.0, 0.05, 0.08) * glow * 1.6 + vec3(1.7, 0.2, 0.14) * core) * vE.y, 1.0); }`,
    }), n);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    for (let i = 0; i < n; i++) this.eyes.push({ x: 0, y: 0, z: 0, open: 0, t: 0, life: 0, blink: 0 });
    scene.add(this.mesh, this.seed);
  }

  /** `lair`: metres to the nearest camp, nest or guardian still standing. `facing` is the way the camera looks. */
  update(dt: number, x: number, z: number, region: RegionId, restored: number, lair: number, yaw: number) {
    const ground = taint(this.map, x, z), base = DREAD.region[region] * (ground === null ? 1 : Math.min(1, ground * 1.15)) * (1 - restored * 0.75);
    const near = DREAD.lair * Math.min(1, Math.max(0, 1 - (lair - 10) / DREAD.reach));
    const want = Math.max(base, near);
    this.k += (want - this.k) * (1 - Math.exp(-dt / (want > this.k ? DREAD.rise : DREAD.fall)));
    this.seed.position.set(x, this.map.height(x, z) + 2.6, z); this.seed.intensity = DREAD.seed * Math.max(0, this.k - 0.25);
    this.lightning(dt);
    this.watch(dt, x, z, yaw);
  }

  /** Eyes open among the trees ahead, blink, and shut when she comes close. */
  private watch(dt: number, x: number, z: number, yaw: number) {
    this.next -= dt;
    let any = false;
    this.eyes.forEach((e, i) => {
      if (e.life <= 0) {
        if (this.k > 0.5 && this.next <= 0) {
          // Ahead of the camera, mostly among trees off the walkable ground.
          const a = yaw + Math.PI + (Math.random() - 0.5) * 2, d = DREAD.eyeFrom + Math.random() * (DREAD.eyeTo - DREAD.eyeFrom), ex = x + Math.sin(a) * d, ez = z + Math.cos(a) * d, off = this.map.dist(ex, ez);
          this.next = 0.25;
          if ((off > 0.8 && off < 9) || Math.random() < 0.3) { Object.assign(e, { x: ex, z: ez, y: this.map.height(ex, ez) + 0.8 + Math.random() * 1.7, life: 5 + Math.random() * 9, t: 0, open: 0, blink: 1 + Math.random() * 3 }); this.next = 0.8 + Math.random() * 2.2; }
        }
      } else {
        e.t += dt; e.life -= dt; e.blink -= dt;
        if (Math.hypot(e.x - x, e.z - z) < DREAD.eyeShy || this.k < 0.35) e.life = Math.min(e.life, 0.25);
        if (e.blink < -0.16) e.blink = 1.2 + Math.random() * 4;
        const want = e.life < 0.25 || e.blink < 0 ? 0 : 1;
        e.open += (want - e.open) * Math.min(1, dt * 16);
        any = true;
      }
      const s = e.life > 0 ? 1.1 + (i % 3) * 0.3 : 0;
      this.mesh.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(e.x, e.y, e.z));
      this.state.setXY(i, e.open, Math.min(1, e.t * 1.5) * (e.life > 0 ? Math.min(1, this.k * 1.4) : 0));
    });
    this.mesh.visible = any;
    if (any) { this.mesh.instanceMatrix.needsUpdate = true; this.state.needsUpdate = true; }
  }

  private lightning(dt: number) {
    this.flashAge += dt;
    if (this.k > 0.55 && (this.flashT -= dt) <= 0) { const [a, b] = DREAD.flash; this.flashT = a + Math.random() * (b - a); this.flashAge = 0; this.onFlash(this.k); }
    const t = this.flashAge;
    this.flash = t > 1.2 ? 0 : (this.calm ? Math.sin(Math.min(1, t / 1.2) * Math.PI) * 0.35 : Math.exp(-t * 9) + 0.75 * Math.exp(-((t - 0.24) ** 2) * 160) + 0.3 * Math.exp(-Math.max(0, t - 0.3) * 5) * (t > 0.3 ? 1 : 0)) * this.k;
  }

  reset() { this.k = 0; this.flash = 0; this.seed.intensity = 0; for (const e of this.eyes) e.life = 0; this.mesh.visible = false; }
}
