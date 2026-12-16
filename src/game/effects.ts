import * as THREE from 'three';
import { Impact } from './impact';
import { BladeFx } from './bladefx';

/*
 * Anime-fantasy effects, all pooled and built once (no per-frame allocation):
 *  - Sparkles: twinkling four-point stars with a white-hot core ('spark'), or soft billowing puffs ('smoke').
 *  - Effects.ring: a glowing shockwave band with an inner rune ring and spokes, plus a light pillar on big rings.
 *  - Effects.hit: a quick star-flare at the point of impact with a burst of sparks.
 */

const tmpSize = new THREE.Vector2();
/** Pixel scale for size attenuation, refreshed from the renderer right before the points draw. */
function sizeHook(u: { value: number }) {
  return (r: THREE.WebGLRenderer) => { u.value = r.getDrawingBufferSize(tmpSize).y * 0.5; };
}

const POINT_VERT = /* glsl */ `
  attribute float aLife;
  attribute float aSeed;
  uniform float uSize, uScale, uGrow;
  varying float vLife; varying float vSeed;
  void main() {
    vLife = aLife; vSeed = aSeed;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float s = uSize * (0.6 + 0.8 * fract(aSeed * 7.13)) * (1.0 + uGrow * (1.0 - aLife));
    gl_PointSize = aLife > 0.0 ? s * uScale / -mv.z : 0.0;
    gl_Position = projectionMatrix * mv;
  }`;

const SPARK_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uTime;
  varying float vLife; varying float vSeed;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float a = vSeed * 6.28 + uTime * (1.5 + vSeed);
    p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
    float d2 = dot(p, p);
    float core = exp(-d2 * 18.0);
    float halo = exp(-d2 * 4.0) * 0.45;
    float tw = 0.65 + 0.35 * sin(uTime * 18.0 + vSeed * 40.0);
    float fade = smoothstep(0.0, 0.25, vLife) * smoothstep(1.0, 0.85, vLife);
    float i = (core * (0.6 + 0.4 * tw) + halo * 0.5) * fade;
    if (i < 0.01) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(core * 1.2, 0.0, 1.0)) * i, 1.0);
  }`;

const SMOKE_FRAG = /* glsl */ `
  float sh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + vec2(1, 1)), f.x), f.y); }
  float sfb(vec2 p){ return sn(p) * 0.6 + sn(p * 2.3 + 5.1) * 0.4; }
  uniform vec3 uColor; uniform float uTime;
  varying float vLife; varying float vSeed;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float n = sfb(p * 2.0 + vSeed * 37.0 + vec2(0.0, uTime * 0.35));
    float r = length(p) + (n - 0.5) * 0.85;
    float a = smoothstep(1.0, 0.2, r) * smoothstep(0.0, 0.3, n + vLife * 0.9 - 0.45) * smoothstep(0.0, 0.35, vLife) * smoothstep(1.0, 0.85, vLife) * 0.5;
    if (a < 0.01) discard;
    vec3 c = uColor * (0.5 + 0.9 * n - 0.25 * p.y) + vec3(0.22, 0.08, 0.3) * pow(max(0.0, 1.0 - r * 1.6), 2.0) * vLife;
    gl_FragColor = vec4(c, a);
  }`;

/** Pooled rising particles (restore sparkles, smog puffs). */
export class Sparkles {
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private lifeN: Float32Array;
  private geo = new THREE.BufferGeometry();
  private next = 0;
  private time = { value: 0 };
  readonly points: THREE.Points;

  constructor(scene: THREE.Scene, color: number, private n = 700, size = 0.3, private style: 'spark' | 'smoke' = 'spark') {
    this.pos = new Float32Array(n * 3).fill(-999);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.lifeN = new Float32Array(n);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) seed[i] = Math.random();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aLife', new THREE.BufferAttribute(this.lifeN, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const smoke = style === 'smoke';
    const scale = { value: 400 };
    const mat = new THREE.ShaderMaterial({
      vertexShader: POINT_VERT, fragmentShader: smoke ? SMOKE_FRAG : SPARK_FRAG, transparent: true, depthWrite: false,
      blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(color) }, uSize: { value: size * (smoke ? 3.4 : 2.6) }, uScale: scale, uGrow: { value: smoke ? 1.4 : 0 }, uTime: this.time },
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.onBeforeRender = sizeHook(scale);
    scene.add(this.points);
  }

  /** Ground height, where it isn't flat. */
  ground: ((x: number, z: number) => number) | null = null;

  emit(x: number, z: number, count = 1, spread = 0.5, up = 2.5, y = 0.2) {
    if (this.ground && y === 0.2) y += this.ground(x, z);
    for (let i = 0; i < count; i++) this.spawn(x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * 1.2, up * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 0.6);
  }

  /** A spherical burst from a point (hit sparks). */
  burst(x: number, y: number, z: number, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), v = speed * (0.4 + Math.random() * 0.8);
      this.spawn(x, y, z, Math.cos(a) * s * v, Math.abs(u) * v * 0.8 + 1, Math.sin(a) * s * v, 0.35 + Math.random() * 0.35);
    }
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    const j = this.next;
    this.next = (this.next + 1) % this.n;
    const o = j * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
    this.life[j] = this.max[j] = life;
  }

  update(dt: number) {
    this.time.value += dt;
    const drag = Math.exp(-dt * (this.style === 'smoke' ? 1.6 : 2.4));
    const lift = this.style === 'smoke' ? 0.6 * dt : -1.2 * dt; // smoke keeps rising, sparks float down
    for (let j = 0; j < this.n; j++) {
      if (this.life[j] <= 0) continue;
      this.life[j] -= dt;
      if (this.life[j] <= 0) { this.pos[j * 3 + 1] = -999; this.lifeN[j] = 0; continue; }
      this.lifeN[j] = this.life[j] / this.max[j];
      const o = j * 3;
      this.vel[o] *= drag; this.vel[o + 1] = this.vel[o + 1] * drag + lift; this.vel[o + 2] *= drag;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aLife as THREE.BufferAttribute).needsUpdate = true;
  }

  clear() { this.life.fill(0); this.lifeN.fill(0); this.pos.fill(-999); }
}

const RING_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uK, uOp;
  varying vec2 vUv;
  float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    // A pressure front: one ragged bright lip, air and grit dragged in behind it.
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p), a = atan(p.y, p.x), q = n(vec2(a * 5.0, uK * 2.0)) * 0.6 + n(vec2(a * 17.0, r * 6.0 - uK * 4.0)) * 0.4;
    float lip = 0.95 - 0.06 * q, front = smoothstep(0.035 + 0.03 * (1.0 - uK), 0.0, abs(r - lip));
    float wake = smoothstep(lip - 0.5, lip, r) * step(r, lip) * smoothstep(0.35, 0.8, n(vec2(a * 22.0, r * 3.0 + uK * 2.0)) * 0.6 + q * 0.5);
    float i = (front * 0.8 + wake * 0.34) * uOp * (1.0 - uK * 0.5);
    if (i < 0.01) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), front * 0.35) * i, 1.0);
  }`;
const PILLAR_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uK, uOp;
  varying vec2 vUv;
  void main() {
    float h = vUv.y;
    float streak = 0.35 + 0.5 * pow(abs(sin(vUv.x * 18.0 + h * 2.0)), 3.0) * smoothstep(0.0, 0.4, h + uK);
    float i = (1.0 - h) * (1.0 - h) * smoothstep(0.0, 0.08, h) * streak * uOp * 0.55;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.2) * i, 1.0);
  }`;
const UV_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

interface Fx { mesh: THREE.Mesh; u: { uColor: { value: THREE.Color }; uK: { value: number }; uOp: { value: number } }; t: number; dur: number; r: number }

/** Star-flare texture for hit flashes, drawn once. */
function flareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.15, 'rgba(255,255,255,0.8)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.1)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.translate(64, 64);
  for (let i = 0; i < 4; i++) { // long and short star rays
    g.rotate(Math.PI / 4);
    const len = i % 2 ? 0.01 : 40, ray = g.createLinearGradient(0, 0, len, 0);
    ray.addColorStop(0, 'rgba(255,255,255,0.95)'); ray.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ray;
    g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -3); g.lineTo(len, 0); g.lineTo(0, 3); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Shockwave rings, light pillars and hit flares, all pooled. */
export class Effects {
  private root = new THREE.Group();
  /** Sparks, stone, dust, cracks and cut lines. */
  readonly impact = new Impact();
  /** Cut-air crescents, thrown light and shards. */
  readonly blade = new BladeFx();
  private rings: Fx[] = [];
  private pillars: Fx[] = [];
  private flares: { s: THREE.Sprite; m: THREE.SpriteMaterial; t: number; size: number; rot: number }[] = [];
  private sparks: Sparkles;
  private ringNext = 0; private pillarNext = 0; private flareNext = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.impact.root, this.blade.root);
    const ringGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const pillarGeo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0);
    const mk = (geo: THREE.BufferGeometry, frag: string, list: Fx[], count: number, side: THREE.Side) => {
      const base = new THREE.ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side });
      for (let i = 0; i < count; i++) {
        const u = { uColor: { value: new THREE.Color() }, uK: { value: 0 }, uOp: { value: 0 } };
        const m = base.clone(); m.uniforms = u;
        const mesh = new THREE.Mesh(geo, m);
        mesh.visible = false; mesh.renderOrder = 4; mesh.frustumCulled = false;
        this.root.add(mesh);
        list.push({ mesh, u, t: 1, dur: 1, r: 1 });
      }
    };
    mk(ringGeo, RING_FRAG, this.rings, 20, THREE.DoubleSide);
    mk(pillarGeo, PILLAR_FRAG, this.pillars, 6, THREE.DoubleSide);
    const flare = flareTexture();
    for (let i = 0; i < 10; i++) {
      const m = new THREE.SpriteMaterial({ map: flare, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(m);
      s.visible = false; s.renderOrder = 7;
      this.root.add(s);
      this.flares.push({ s, m, t: 1, size: 1, rot: 0 });
    }
    this.sparks = new Sparkles(scene, 0xfff1b0, 240, 0.16);
    this.root.add(this.sparks.points);
  }

  /** Moves the effects into another scene (a zone such as the cave). */
  setScene(scene: THREE.Scene, ground?: (x: number, z: number) => number) { scene.add(this.root); this.impact.ground = ground ?? (() => 0); }

  ring(x: number, z: number, r: number, color: number, dur = 0.4) {
    const g = this.rings[this.ringNext];
    this.ringNext = (this.ringNext + 1) % this.rings.length;
    const gy = this.impact.ground(x, z);
    g.mesh.position.set(x, gy + 0.18, z);
    g.u.uColor.value.setHex(color);
    g.t = 0; g.dur = dur; g.r = r; g.mesh.visible = true;
    if (r >= 4) { // big moments also get a rising light pillar
      const p = this.pillars[this.pillarNext];
      this.pillarNext = (this.pillarNext + 1) % this.pillars.length;
      p.mesh.position.set(x, gy, z);
      p.u.uColor.value.setHex(color);
      p.t = 0; p.dur = dur * 1.6; p.r = Math.min(3, r * 0.3); p.mesh.visible = true;
    }
  }

  /** Impact flare and sparks where a blade connects. `big` for finishers and kills. */
  hit(x: number, y: number, z: number, color = 0xfff1b0, big = false, dx = 0, dz = 0) {
    this.impact.spray(x, y, z, dx, dz, big ? 34 : 16, big ? 13 : 9, 0xff9a3a);
    this.impact.cut(x, y, z, big ? 5.2 : 3.4, (Math.random() - 0.5) * 1.6 + (big ? 1.2 : 0.4), color);
    this.blade.glow(x, this.impact.ground(x, z), z, big ? 3.4 : 2, big ? 0xa8702a : 0x6a5a30, big ? 0.4 : 0.26);
    if (big) this.impact.billow(x, z, 5, 0.8, 0x9a8c7c, 0.8, 0.35);
    const f = this.flares[this.flareNext];
    this.flareNext = (this.flareNext + 1) % this.flares.length;
    y += this.impact.ground(x, z);
    f.s.position.set(x, y, z);
    f.m.color.setHex(color);
    f.t = 0; f.size = big ? 1.9 : 1.15; f.rot = Math.random() * Math.PI; f.s.visible = true;
    this.sparks.burst(x, y, z, big ? 8 : 4, big ? 6 : 4);
  }

  update(dt: number) {
    for (const g of this.rings) {
      if (!g.mesh.visible) continue;
      g.t += dt;
      const k = g.t / g.dur;
      if (k >= 1) { g.mesh.visible = false; continue; }
      g.mesh.scale.setScalar(Math.max(0.01, (1 - (1 - k) ** 3) * g.r));
      g.u.uK.value = k; g.u.uOp.value = 1 - k * k;
    }
    for (const p of this.pillars) {
      if (!p.mesh.visible) continue;
      p.t += dt;
      const k = p.t / p.dur;
      if (k >= 1) { p.mesh.visible = false; continue; }
      p.mesh.scale.set(p.r * (1 - k * 0.6), 2 + k * 9, p.r * (1 - k * 0.6));
      p.u.uK.value = k; p.u.uOp.value = (1 - k) * Math.min(1, k * 8) * 0.7;
    }
    for (const f of this.flares) {
      if (!f.s.visible) continue;
      f.t += dt;
      const k = f.t / 0.22;
      if (k >= 1) { f.s.visible = false; continue; }
      f.s.scale.setScalar(f.size * (0.4 + 0.9 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5)) * (1 - k * 0.3));
      f.m.rotation = f.rot + k * 0.6;
      f.m.opacity = 1 - k * k;
    }
    this.sparks.update(dt);
    this.impact.update(dt);
    this.blade.update(dt);
  }

  clear() {
    this.impact.clear(); this.blade.clear();
    for (const g of [...this.rings, ...this.pillars]) g.mesh.visible = false;
    for (const f of this.flares) f.s.visible = false;
    this.sparks.clear();
  }
}
