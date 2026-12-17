import * as THREE from 'three';
import { INKED } from '../game/bladefx';

/**
 * F, Crescent Wave. Tap: one crescent leaves at once. Hold (0.7 s to full): three larger ones in a fan. Either way
 * they seek what stands ahead, so there is nothing to line up and no way to fizzle.
 */
export const WAVE = {
  cooldown: 2.4, full: 0.7,
  /** Held at least this share of a full charge, the release counts as charged. */
  heavy: 0.85,
  speed: 24, range: 18, step: 1.6, fan: 0.3, seek: 2.6, seekRange: 12, reach: 2.1,
};
export const WAVE_CD = WAVE.cooldown;
const IN = 0.9, OUT = 2.5, HALF = 1.15, MID = (IN + OUT) / 2, N_AURA = 46;
const NOISE = `float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }`;

interface Crescent { mesh: THREE.Mesh; ghost: THREE.Mesh; u: Record<string, THREE.IUniform>; x: number; z: number; f: number; d: number; next: number; power: number; on: boolean; roll: number }
export interface WaveHooks {
  /** A stretch of flight with a sector to strike. */
  strike(x: number, z: number, f: number, range: number, half: number, power: number): void;
  /** Bearing of the nearest target ahead of (x, z, f), or null. */
  seek(x: number, z: number, f: number, range: number): number | null;
  ground(x: number, z: number): number;
}

export class SwordWave {
  charge = 0; held = false; cd = 0;
  /** True for one update when the charge tops out. */
  justFull = false;
  private pend: { t: number; power: number } | null = null;
  private list: Crescent[] = []; private t = 0;
  private aura: THREE.Points; private apos = new Float32Array(N_AURA * 3); private seed = new Float32Array(N_AURA * 3);
  private lane: THREE.Mesh; private laneU = { uK: { value: 0 }, uT: { value: 0 } };

  /** Moves its meshes into `scene` (a zone has a scene of its own, and they must go with Wren). */
  moveTo(scene: THREE.Scene) { scene.add(this.aura, this.lane); for (const w of this.list) scene.add(w.mesh, w.ghost); }

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < N_AURA * 3; i++) this.seed[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.apos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d')!, r = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(210,255,190,.7)'); r.addColorStop(1, 'rgba(120,255,120,0)'); x.fillStyle = r; x.fillRect(0, 0, 32, 32);
    this.aura = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0x9be07a, size: 0.11, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.aura.frustumCulled = false; this.aura.visible = false;

    // Aim: faint chevrons running out along the ground while F is held.
    this.lane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 11).rotateX(-Math.PI / 2).translate(0, 0, 6.4), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.laneU, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uK, uT; varying vec2 vUv; void main(){ float x = abs(vUv.x - 0.5) * 2.0, y = 1.0 - vUv.y, v = fract(y * 6.0 + x * 0.55 - uT * 1.6);
        float a = smoothstep(0.0, 0.25, v) * smoothstep(0.5, 0.3, v) * smoothstep(1.0, 0.75, x) * smoothstep(1.0, 0.3, y) * smoothstep(0.0, 0.1, y) + smoothstep(0.06, 0.0, abs(x - 0.92)) * smoothstep(1.0, 0.2, y) * 0.5;
        gl_FragColor = vec4(mix(vec3(0.25, 0.6, 0.2), vec3(0.9, 0.75, 0.3), step(0.99, uK)) * a * 0.55 * uK, 1.0); }`,
    }));
    this.lane.visible = false; this.lane.renderOrder = 2;
    scene.add(this.aura, this.lane);

    const geo = new THREE.RingGeometry(IN, OUT, 48, 4, -HALF, HALF * 2); geo.translate(-MID, 0, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, -0.34 * p.getY(i) ** 2);
    for (let i = 0; i < 6; i++) {
      const u = { uT: { value: 0 }, uA: { value: 1 }, uP: { value: 0 } };
      const mat = new THREE.ShaderMaterial({
        uniforms: u, ...INKED,
        vertexShader: 'varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // A white cutting edge; behind it, pressure torn into filaments that stream off the back.
        fragmentShader: `uniform float uT, uA, uP; varying vec3 vL; ${NOISE}
          void main(){ vec2 c = vL.xy + vec2(${MID.toFixed(2)}, 0.0); float k = clamp((length(c) - ${IN.toFixed(2)}) / ${(OUT - IN).toFixed(2)}, 0.0, 1.0), a = atan(c.y, c.x) / ${HALF.toFixed(2)};
            float ends = pow(max(0.0, 1.0 - a * a), 0.8), edgeAt = 0.93 - a * a * 0.12;
            float q = n(vec2(a * 9.0, k * 2.6 + uT * 5.0)) * 0.6 + n(vec2(a * 26.0, k * 5.0 + uT * 9.0)) * 0.4;
            float edge = smoothstep(0.07, 0.0, abs(k - edgeAt)), body = smoothstep(0.0, edgeAt, k) * step(k, edgeAt) * smoothstep(0.28, 0.75, q + k * 0.35);
            vec3 col = mix(vec3(0.06, 0.5, 0.16), vec3(0.85, 0.4, 0.06), uP * 0.75);
            gl_FragColor = vec4(col * body * 0.5 + (col * 0.7 + 0.25) * edge, body * 0.55 + edge * 0.5) * ends * uA; }`,
      });
      const mesh = new THREE.Mesh(geo, mat), ghost = new THREE.Mesh(geo, mat);
      for (const m of [mesh, ghost]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 6; scene.add(m); }
      this.list.push({ mesh, ghost, u, x: 0, z: 0, f: 0, d: 0, next: 0, power: 0, on: false, roll: 0 });
    }
  }

  get ready() { return this.cd <= 0 && !this.held && !this.pend; }
  start() { if (!this.ready) return false; this.held = true; this.charge = 0; return true; }
  cancel() { this.held = false; this.charge = 0; }
  /** Ends the hold; the crescents leave after `delay`. Returns true for a charged release. */
  release(delay: number) {
    const heavy = this.charge >= WAVE.heavy;
    this.cancel();
    this.pend = { t: Math.max(0.01, delay), power: heavy ? 1 : 0.5 };
    this.cd = WAVE.cooldown;
    return heavy;
  }

  private launch(x: number, z: number, f: number, power: number, roll: number) {
    const w = this.list.find((q) => !q.on) ?? this.list[0];
    Object.assign(w, { x: x + Math.sin(f) * 0.8, z: z + Math.cos(f) * 0.8, f, d: 0, next: 0, power, on: true, roll });
    w.mesh.visible = w.ghost.visible = true; w.u.uP.value = power >= 1 ? 1 : 0;
  }

  /** `tip`: where the light gathers on the blade; x, y, z, f: Wren. */
  update(dt: number, tip: THREE.Vector3, x: number, y: number, z: number, f: number, hk: WaveHooks) {
    this.t += dt; this.cd = Math.max(0, this.cd - dt); this.justFull = false;
    if (this.held) { const was = this.charge; this.charge = Math.min(1, this.charge + dt / WAVE.full); this.justFull = was < 1 && this.charge >= 1; }
    const c = this.held ? this.charge : 0;
    this.aura.visible = c > 0.1; this.lane.visible = c > 0.1;
    if (c > 0.1) {
      for (let i = 0; i < N_AURA; i++) {
        const o = i * 3, life = (this.seed[o] + this.t * (1.1 + c)) % 1, r = (1 - life) ** 1.5 * 1.5, a = this.seed[o + 1] * 6.28 + life * 4, on = i < N_AURA * c;
        this.apos[o] = tip.x + Math.cos(a) * r; this.apos[o + 1] = on ? tip.y + (this.seed[o + 2] - 0.5) * 2 * r : -99; this.apos[o + 2] = tip.z + Math.sin(a) * r;
      }
      this.aura.geometry.attributes.position.needsUpdate = true;
      this.lane.position.set(x, y + 0.12, z); this.lane.rotation.y = f;
      this.laneU.uK.value = c; this.laneU.uT.value = this.t;
    }
    if (this.pend && (this.pend.t -= dt) <= 0) {
      const p = this.pend.power; this.pend = null;
      if (p >= 1) for (const k of [0, -1, 1]) this.launch(x, z, f + k * WAVE.fan, 1, 0.3 - k * 0.75);
      else this.launch(x, z, f, p, 0.4);
    }
    for (const w of this.list) {
      if (!w.on) continue;
      const to = hk.seek(w.x, w.z, w.f, WAVE.seekRange);
      if (to !== null) w.f += Math.max(-1, Math.min(1, Math.atan2(Math.sin(to - w.f), Math.cos(to - w.f)) * 4)) * WAVE.seek * dt;
      const go = WAVE.speed * dt, sx = Math.sin(w.f), sz = Math.cos(w.f);
      w.x += sx * go; w.z += sz * go; w.d += go;
      const k = w.d / WAVE.range, s = (w.power >= 1 ? 1.15 : 0.85) * (0.6 + 0.4 * Math.min(1, w.d / 2)) * (1 + k * 0.35), gy = hk.ground(w.x, w.z) + 1.15;
      w.mesh.position.set(w.x, gy, w.z); w.mesh.rotation.set(0, w.f, w.roll, 'YXZ'); w.mesh.scale.setScalar(s);
      w.ghost.position.set(w.x - sx * 0.9, gy, w.z - sz * 0.9); w.ghost.rotation.copy(w.mesh.rotation); w.ghost.scale.setScalar(s * 0.86);
      w.u.uT.value = this.t; w.u.uA.value = Math.min(1, (1 - k) * 4);
      while (w.next <= w.d) { hk.strike(w.x, w.z, w.f, WAVE.reach, 1.5, w.power); w.next += WAVE.step; }
      if (k >= 1) { w.on = w.mesh.visible = w.ghost.visible = false; }
    }
  }

  clear() {
    this.cancel(); this.cd = 0; this.pend = null;
    for (const w of this.list) w.on = w.mesh.visible = w.ghost.visible = false;
    this.aura.visible = this.lane.visible = false;
  }
}
