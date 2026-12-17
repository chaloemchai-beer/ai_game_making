import * as THREE from 'three';
import type { Knight } from './knight';
import { surface } from './forest';

/** Every monster attack that lands on the ground: a red decal that fills while it is coming, then one instant of
 *  danger. Also shockwaves (jump them), thorn eruptions and thrown boulders. All pooled. */
type HitFn = (x: number, z: number) => void;
export interface HazardDef {
  shape: 'circle' | 'sector' | 'line';
  x: number; z: number;
  /** Radius, or the length of a line. */
  r: number;
  delay: number;
  yaw?: number; half?: number; w?: number;
  /** Null: a warning only, the attacker's body does the damage. */
  hit?: HitFn | null;
  boom?: () => void;
  /** Thorns burst out of it as it goes off. */
  spikes?: boolean;
  /** Can be jumped. */
  jump?: boolean;
  owner?: unknown;
}
interface Live extends HazardDef { t: number; mesh: THREE.Mesh | null }
interface Wave { x: number; z: number; r: number; max: number; done: boolean; hit: HitFn; mesh: THREE.Mesh }
interface Rock { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; wait: number }
const SHAPE = { circle: 0, sector: 1, line: 2 };
const N_DECAL = 16, N_SPIKE = 70;

/** A curved, ridged thorn, dark at the tip and caked with soil at the foot. */
function thornGeometry() {
  const g = new THREE.CylinderGeometry(0.012, 0.21, 2, 7, 9).translate(0, 0.95, 0), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = Math.max(0, y / 1.95), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.2 * Math.sin(a * 3 + y * 2.4) + 0.1 * Math.sin(y * 13);
    p.setXYZ(i, p.getX(i) * k + t * t * 0.34, y, p.getZ(i) * k + Math.sin(t * 3) * 0.05);
    const v = 0.1 + 0.07 * (1 - t);
    c.set([v * 1.12, v * 0.9, v * 1.02], i * 3);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv');
  return g;
}
const decalMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uS: { value: 0 }, uK: { value: 0 }, uHalf: { value: 1 }, uA: { value: 1 } },
  vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // `e` runs from 0 at the attacker to 1 at the rim; the fill sweeps out to the rim as the blow nears.
  fragmentShader: `uniform float uS, uK, uHalf, uA; varying vec2 vP;
    void main(){
      float r = length(vP), e = r, side = 1.0;
      if (uS > 1.5) { e = vP.y * 0.5 + 0.5; side = 1.0 - abs(vP.x); }
      else if (uS > 0.5) side = (uHalf - abs(atan(vP.x, vP.y))) * max(r, 0.25) * 2.0;
      if (e > 1.0 || side < 0.0) discard;
      float rim = max(smoothstep(0.93, 0.98, e), uS > 0.5 ? smoothstep(0.1, 0.03, side) : 0.0);
      float fill = smoothstep(uK + 0.02, uK - 0.02, e), front = smoothstep(0.08, 0.0, abs(e - uK));
      float a = 0.13 + fill * 0.24 + rim * 0.6 + front * 0.35;
      gl_FragColor = vec4(mix(vec3(0.85, 0.03, 0.06), vec3(1.0, 0.35, 0.15), max(rim, front)), a * uA);
    }`,
});

export class Hazards {
  private live: Live[] = [];
  private decals: THREE.Mesh[] = [];
  private waves: Wave[] = [];
  private spikes: THREE.InstancedMesh;
  private sp = Array.from({ length: N_SPIKE }, () => ({ x: 0, z: 0, t: 9, h: 1, tx: 0, tz: 0, ry: 0 })); private spN = 0; private spOn = false;
  private rocks: Rock[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3();
  /** Ground height, where it isn't flat. */
  ground: ((x: number, z: number) => number) | null = null;
  /** The floor is flat plates at different heights: warnings lie on the highest they touch. */
  private stepped = false;
  top(x: number, z: number, r: number) { const g = this.ground; return g ? Math.max(g(x, z), g(x + r, z), g(x - r, z), g(x, z + r), g(x, z - r)) : 0; }
  /** A thrown boulder landed. */
  onBurst: HitFn = () => {};

  constructor(scene: THREE.Scene) {
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(Math.PI / 2);
    for (let i = 0; i < N_DECAL; i++) { const d = new THREE.Mesh(plane, decalMat()); d.visible = false; d.renderOrder = 1; this.decals.push(d); scene.add(d); }
    const ring = new THREE.CylinderGeometry(1, 1.04, 1, 64, 1, true).translate(0, 0.5, 0);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uT: { value: 0 }, uDeep: { value: new THREE.Color(0.22, 0.02, 0.42) }, uHot: { value: new THREE.Color(0.95, 0.45, 1) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uA, uT; uniform vec3 uDeep, uHot; varying vec2 vUv; float h(vec2 p){ p.x = mod(p.x, 64.0); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float q = n(vec2(vUv.x * 64.0, vUv.y * 2.4 - uT * 3.4)) * 0.65 + n(vec2(vUv.x * 192.0, vUv.y * 5.0 - uT * 6.0)) * 0.35, f = smoothstep(0.0, 0.45, 1.05 - vUv.y * 1.25 - q * 0.85);
            vec3 c = mix(uDeep, uHot, smoothstep(0.35, 1.0, f) * (1.0 - vUv.y)) + vec3(1.0, 0.8, 1.0) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 14.0); gl_FragColor = vec4(c * f, f * uA); }`,
      });
      const mesh = new THREE.Mesh(ring, mat); mesh.visible = false; scene.add(mesh);
      this.waves.push({ x: 0, z: 0, r: -1, max: 1, done: true, hit: () => {}, mesh });
    }
    this.spikes = new THREE.InstancedMesh(thornGeometry(), surface('bark'), N_SPIKE);
    this.spikes.castShadow = true; this.spikes.frustumCulled = false; this.spikes.visible = false;
    scene.add(this.spikes);
    const rg = new THREE.IcosahedronGeometry(0.75, 1), p = rg.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.22 * Math.sin(p.getX(i) * 7 + p.getY(i) * 5) * Math.cos(p.getZ(i) * 6); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    const rm = new THREE.MeshStandardMaterial({ color: 0x7d8a86, roughness: 1, flatShading: true });
    for (let i = 0; i < 6; i++) { const mesh = new THREE.Mesh(rg, rm); mesh.castShadow = true; mesh.visible = false; scene.add(mesh); this.rocks.push({ mesh, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 0, wait: 0 }); }
  }

  add(z: HazardDef) {
    const mesh = this.decals.find((d) => !d.visible) ?? null;
    if (mesh) {
      const u = (mesh.material as THREE.ShaderMaterial).uniforms, line = z.shape === 'line', yaw = z.yaw ?? 0;
      u.uS.value = SHAPE[z.shape]; u.uHalf.value = z.half ?? 1; u.uK.value = 0; u.uA.value = 1;
      mesh.scale.set(line ? (z.w ?? 1) / 2 : z.r, 1, line ? z.r / 2 : z.r);
      mesh.rotation.y = yaw;
      const cx = z.x + (line ? Math.sin(yaw) * z.r / 2 : 0), cz = z.z + (line ? Math.cos(yaw) * z.r / 2 : 0), gh = this.ground;
      mesh.position.set(cx, 0.07, cz);
      if (gh && this.stepped) { mesh.quaternion.setFromAxisAngle(this.v.set(0, 1, 0), yaw); mesh.position.y = this.top(cx, cz, (line ? z.w ?? 1 : z.r) * 0.9) + 0.06; } else if (gh) { // lie along the slope
        const e = 0.8, nx = gh(cx - e, cz) - gh(cx + e, cz), nz = gh(cx, cz - e) - gh(cx, cz + e);
        mesh.position.y = gh(cx, cz) + 0.08;
        mesh.quaternion.setFromUnitVectors(this.v.set(0, 1, 0), this.s.set(nx, e * 2, nz).normalize()).multiply(this.q.setFromAxisAngle(this.v.set(0, 1, 0), yaw));
      }
      mesh.visible = true;
    }
    this.live.push({ ...z, t: 0, mesh });
  }

  /** Recolours the shockwaves and boulders for a city's guardian. */
  private tint(deep: [number, number, number], hot: [number, number, number], rock: number, glow: number, k: number) {
    this.stepped = true;
    for (const w of this.waves) { const u = (w.mesh.material as THREE.ShaderMaterial).uniforms; u.uDeep.value.setRGB(...deep); u.uHot.value.setRGB(...hot); }
    const m = this.rocks[0].mesh.material as THREE.MeshStandardMaterial; m.color.setHex(rock); m.emissive.setHex(glow); m.emissiveIntensity = k;
  }
  /** Fire, for the lava golem. */
  kindle() { this.tint([0.75, 0.08, 0.01], [1.7, 0.75, 0.16], 0x3a2620, 0xff4a10, 1.1); }
  /** Ice, for the Rime Queen: the thorns become icicles. */
  frost() {
    this.tint([0.04, 0.24, 0.62], [0.65, 1.15, 1.5], 0x9fd0f0, 0x2a6aa0, 0.5);
    this.spikes.material = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x1f5f9a, emissiveIntensity: 0.55, roughness: 0.15, flatShading: true });
  }

  /** Drops whatever `owner` still had coming (it was stunned or killed). */
  cancel(owner: unknown) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const z = this.live[i];
      if (z.owner !== owner) continue;
      if (z.mesh) z.mesh.visible = false;
      this.live.splice(i, 1);
    }
  }

  /** Expanding blight ring; hits a grounded target as it passes. */
  wave(x: number, z: number, max: number, hit: HitFn) { Object.assign(this.waves.find((q) => q.r < 0) ?? this.waves[0], { x, z, r: 0.5, max, done: false, hit }); }

  /** Thorns bursting up in a disc. */
  erupt(x: number, z: number, r: number, n = 6, h = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, d = i ? (0.35 + Math.random() * 0.6) * r : 0, lean = i ? 0.4 : 0;
      Object.assign(this.sp[this.spN++ % N_SPIKE], { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, t: -i * 0.015, h: h * (0.7 + Math.random() * 0.6) * (i ? 1 : 1.3), tx: Math.sin(a) * lean, tz: -Math.cos(a) * lean, ry: a });
    }
    this.spOn = true;
  }

  throwRock(x: number, y: number, z: number, tx: number, tz: number, wait: number, dur: number) {
    const r = this.rocks.find((q) => q.dur <= 0) ?? this.rocks[0];
    r.from.set(x, y, z); r.to.set(tx, 0.2, tz); r.t = 0; r.dur = dur; r.wait = wait;
  }

  private inside(z: Live, kp: { x: number; z: number }) {
    const dx = kp.x - z.x, dz = kp.z - z.z, d = Math.hypot(dx, dz), yaw = z.yaw ?? 0;
    if (z.shape === 'circle') return d < z.r + 0.2;
    const f = dx * Math.sin(yaw) + dz * Math.cos(yaw), s = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    if (z.shape === 'line') return f > -0.3 && f < z.r + 0.2 && Math.abs(s) < (z.w ?? 1) / 2 + 0.25;
    return d < z.r + 0.2 && (d < 0.8 || Math.abs(Math.atan2(s, f)) < (z.half ?? 1) + 0.1);
  }

  update(dt: number, knight: Knight | null) {
    const kp = knight?.pos;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const z = this.live[i], first = z.t < z.delay;
      z.t += dt;
      const u = z.mesh && (z.mesh.material as THREE.ShaderMaterial).uniforms;
      if (z.t < z.delay) { if (u) u.uK.value = Math.pow(z.t / z.delay, 1.3); continue; }
      if (first) {
        if (u) u.uK.value = 1;
        if (z.spikes) this.erupt(z.x, z.z, z.r, 6, 0.75 + z.r * 0.25);
        z.boom?.();
        if (kp && z.hit && !(z.jump && knight!.airborne) && this.inside(z, kp)) z.hit(z.x, z.z);
        if (!this.live.includes(z)) continue; // the hit was parried and cancelled its owner's attacks
      }
      if (u) u.uA.value = Math.max(0, 1 - (z.t - z.delay) / 0.2);
      if (z.t > z.delay + 0.2) { if (z.mesh) z.mesh.visible = false; this.live.splice(this.live.indexOf(z), 1); }
    }
    for (const w of this.waves) {
      if (w.r < 0) continue;
      w.r += dt * 8.5;
      const k = w.r / w.max;
      w.mesh.visible = k < 1;
      if (k >= 1) { w.r = -1; continue; }
      w.mesh.position.set(w.x, 0.02 + (this.stepped ? this.top(w.x, w.z, 0) : 0), w.z); w.mesh.scale.set(w.r, 1.25 * (1 - k * 0.45), w.r);
      (w.mesh.material as THREE.ShaderMaterial).uniforms.uA.value = 1 - k * k; (w.mesh.material as THREE.ShaderMaterial).uniforms.uT.value += dt;
      if (kp && !w.done && !knight!.airborne && Math.abs(Math.hypot(kp.x - w.x, kp.z - w.z) - w.r) < 0.6) { w.done = true; w.hit(w.x, w.z); }
    }
    if (this.spOn) {
      let any = false;
      for (let i = 0; i < N_SPIKE; i++) {
        const s = this.sp[i];
        s.t += dt;
        const k = s.t < 0 ? 0 : s.t < 0.1 ? s.t / 0.1 : s.t < 0.75 ? 1 : Math.max(0, 1 - (s.t - 0.75) / 0.35), w = k ? s.h : 0.0001;
        if (s.t < 1.1) any = true;
        this.spikes.setMatrixAt(i, this.m.compose(this.v.set(s.x, this.stepped ? this.top(s.x, s.z, 0) - 0.08 : -0.08, s.z), this.q.setFromEuler(this.e.set(s.tx, s.ry, s.tz)), this.s.set(w, k * s.h + 0.0001, w)));
      }
      this.spikes.instanceMatrix.needsUpdate = true;
      this.spikes.visible = this.spOn = any;
    }
    for (const r of this.rocks) {
      if (r.dur <= 0) continue;
      r.t += dt;
      const k = (r.t - r.wait) / r.dur;
      r.mesh.visible = k >= 0;
      if (k < 0) continue;
      r.mesh.position.lerpVectors(r.from, r.to, Math.min(1, k)); r.mesh.position.y += Math.sin(Math.min(1, k) * Math.PI) * 4.5;
      r.mesh.rotation.x += dt * 7; r.mesh.rotation.z += dt * 4;
      if (k >= 1) { r.dur = 0; r.mesh.visible = false; this.onBurst(r.to.x, r.to.z); }
    }
  }

  clear() {
    for (const z of this.live) if (z.mesh) z.mesh.visible = false;
    this.live = [];
    for (const w of this.waves) { w.r = -1; w.mesh.visible = false; }
    for (const s of this.sp) s.t = 9;
    this.spikes.visible = this.spOn = false;
    for (const r of this.rocks) { r.dur = 0; r.mesh.visible = false; }
  }
}
