import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { barkMaterial, buildFoliage, leafMaterial, NOISE_GLSL, stoneGeometry, surface, useNoise } from '../forest';
import { haloTexture, Kit } from '../kit';
import { bakeLit, chart, MAX_CHARTS, unwrap, unwrapFlat, type Chart } from '../lightmap';
import { noise2, S } from '../map';
import { tube } from '../blighted';
import type { CityState } from '../cities';

/** What the four cities are built with. Plan units throughout (the land group is scaled by S), so sizes match the open world. */
export type Solid = { x: number; z: number; r: number } | { x: number; z: number; w: number; d: number; yaw?: number };
export type Spot = { x: number; z: number };

/** One of a city's three tasks: where it stands, and how it looks when done. */
export interface SealSite extends Spot { obj: THREE.Object3D; /** Height to aim at and to glow from. */ y: number; set(on: boolean): void; hp: number }

/** Everything the running zone needs to know about a built city. */
export interface CityPlan {
  title: string;
  /** How far out the city is open, and the minimap's half-width. */
  R: number;
  gate: Spot; spawn: Spot;
  /** The city's pillar, near its heart: touching it opens the map. */
  pillar: Spot;
  heart: Spot & { y: number }; seals: SealSite[]; lore: Spot[];
  /** Foes wandering between the seals. */
  roam: Spot[];
  solids: Solid[];
  /** Distance to open ground where something other than a solid is in the way (lava, deep water); negative is open. */
  bar?: (x: number, z: number) => number;
  fog: [color: number, near: number, far: number];
  /** Tint for the Blight's creatures here: body, glow. */
  skin?: [number, number];
  update(dt: number, t: number, awake: number, kp: THREE.Vector3): void;
}

export const makeRnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Dressed stone, worn but clean of moss. */
export const ashlar = (g: THREE.BufferGeometry, amp: number, freq: number, tone: number) => stoneGeometry(g, amp, freq, tone, false);

type Surface = 'stone' | 'wall' | 'wood' | 'paint' | 'glow';
/** Kits by material and by map cell, so only the blocks in view are drawn. */
export class Site {
  readonly land = new THREE.Group();
  readonly solids: Solid[] = [];
  readonly clock = { value: 0 };
  private mats: Record<Surface, THREE.Material> = {
    stone: surface('plain'), wall: surface('plain'), wood: surface('bark'),
    paint: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  private kits = new Map<string, Kit>();
  private halos: number[] = [];
  /** Everything that stands still: kit meshes, the ground and roads, and instanced props. They take the baked light. */
  readonly statics: THREE.Mesh[] = []; readonly flats: THREE.Mesh[] = []; readonly copies: THREE.InstancedMesh[] = [];
  /** Buildings with walls worth a strip of the atlas, beyond those in `solids`. */
  readonly charts: Chart[] = [];
  /** What the baker needs to know about the light here. */
  sunlight: { sky: number; below: number; hemi: number; sun: number; power: number; from: [number, number, number] } | null = null;
  get lamps() { const out: number[][] = []; for (let i = 0; i < this.halos.length; i += 7) out.push(this.halos.slice(i, i + 7)); return out; }

  /** The atlas charts: one per building big enough to have walls. */
  boxes() {
    for (const s of this.solids) { if ('r' in s) { if (s.r > 1.3) this.charts.push(chart(s.x, s.z, s.r * 2, s.r * 2)); } else if (Math.min(s.w, s.d) > 2.6) this.charts.push(chart(s.x, s.z, s.w, s.d, s.yaw ?? 0)); }
    if (this.charts.length > MAX_CHARTS) this.charts.length = MAX_CHARTS;
    return this.charts;
  }
  /** Hands everything static over to the baked light: no shadows cast, no lamps or sun worked out. `E`: half the ground covered. */
  applyLight(tex: THREE.Texture, E: number) {
    unwrap(this.statics.map((m) => m.geometry), this.boxes(), E);
    this.land.traverse((o) => { o.castShadow = false; });
    for (const m of this.statics) { bakeLit(m.material as THREE.Material, tex); m.castShadow = m.receiveShadow = false; }
    for (const m of this.flats) { unwrapFlat(m.geometry, E); bakeLit(m.material as THREE.Material, tex); m.receiveShadow = true; m.castShadow = false; }
    for (const m of this.copies) { m.castShadow = m.receiveShadow = false; if (m.userData.low) bakeLit(m.material as THREE.Material, tex, { E, scale: S }); }
  }
  readonly rnd: () => number;
  constructor(readonly scene: THREE.Scene, readonly state: CityState, seed: number, private cell = 26) { this.land.scale.setScalar(S); scene.add(this.land); this.rnd = makeRnd(seed); }

  /** The kit for a material at a place; its frame is set to stand there, turned by `yaw`. */
  kit(s: Surface, x: number, z: number, yaw = 0, y = 0) {
    const key = `${s}:${Math.floor(x / this.cell)}:${Math.floor(z / this.cell)}`;
    let k = this.kits.get(key);
    if (!k) this.kits.set(key, (k = new Kit(this.mats[s], s === 'glow' ? 0.02 : 0.08)));
    k.at.makeRotationY(yaw).setPosition(x, y, z);
    return k;
  }
  /** A glow that always faces the camera: plan position, size across, colour (linear 0..1). */
  halo(x: number, y: number, z: number, size: number, r: number, g: number, b: number) { this.halos.push(x, y, z, size, r, g, b); }

  finish() {
    for (const [key, k] of this.kits) { const m = k.build(this.land, !key.startsWith('glow')); if (m && key.startsWith('glow')) m.receiveShadow = false; else if (m) this.statics.push(m); }
    this.kits.clear();
    if (!this.halos.length) return;
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), n = this.halos.length / 7, P = new Float32Array(n * 4), C = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { P.set(this.halos.slice(i * 7, i * 7 + 4), i * 4); C.set(this.halos.slice(i * 7 + 4, i * 7 + 7), i * 3); }
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 3));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uMap: { value: haloTexture() }, uT: this.clock }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 aP; attribute vec3 aC; uniform float uT; varying vec2 vU; varying vec3 vC; void main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0); mv.xy += position.xy * aP.w * 1.6; mv.z += 0.3; vC = aC * (0.94 + 0.06 * sin(uT * 2.0 + aP.x * 9.0)) * smoothstep(150.0, 50.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * texture2D(uMap, vU).a, 1.0); }',
    }));
    m.frustumCulled = false; this.land.add(m);
  }

  // ---- the land ----

  /** Flat ground, painted by `color` and lifted past the rim by `height`. */
  ground(half: number, seg: number, color: (x: number, z: number, c: THREE.Color) => void, height: (x: number, z: number) => number = () => 0) {
    const g = new THREE.PlaneGeometry(half * 2, half * 2, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, height(x, z)); color(x, z, c); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.receiveShadow = true;
    this.land.add(m); this.flats.unshift(m); // first: the light baker takes the first flat as the terrain
    return m;
  }

  /** Sky dome. `body` is GLSL that shades `c` from direction `d`, height `h` and sun closeness `s`. */
  sky(sun: [number, number, number], body: string) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uT: this.clock, uNoiseTex: { value: null } }, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; uniform float uT; ${NOISE_GLSL}
        float cl(vec2 p){ return dFbm(p) * 0.68 + dFbm(p * 2.7 + 3.1) * 0.32; }
        void main(){ vec3 d = normalize(vP), L = normalize(vec3(${sun.map((v) => v.toFixed(2)).join(', ')})); float h = clamp(d.y, 0.0, 1.0), s = max(0.0, dot(d, L)); vec3 c = vec3(0.0); vec2 p = d.xz / (max(d.y, 0.0) + 0.16);
          ${body}
          gl_FragColor = vec4(max(c, 0.0), 1.0); }`,
    });
    useNoise(m);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), m);
    dome.renderOrder = -1; dome.frustumCulled = false;
    dome.onBeforeRender = (_r, _s, cam) => dome.position.copy(cam.position);
    this.scene.add(dome);
  }

  light(sky: number, below: number, hemi: number, sun: number, power: number, from: [number, number, number]) {
    this.sunlight = { sky, below, hemi, sun, power, from };
    const s = new THREE.DirectionalLight(sun, power);
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 5, far: 190 });
    s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05;
    this.scene.add(new THREE.HemisphereLight(sky, below, hemi), s, s.target);
    const dir = new THREE.Vector3(...from).normalize(), right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right), v = new THREE.Vector3(), tx = 68 / 2048;
    /** Keeps the shadow box on Wren, in whole texels so edges hold still. */
    return (p: THREE.Vector3) => {
      const a = Math.round(p.dot(right) / tx) * tx, b = Math.round(p.dot(up) / tx) * tx;
      s.target.position.copy(v.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, p.dot(dir)));
      s.position.copy(s.target.position).addScaledVector(dir, 95);
    };
  }

  /** Points that drift in a box round the camera, moved on the GPU. `vel` is metres a second. */
  motes(n: number, size: number, color: [number, number, number], vel: [number, number, number], additive: boolean, sway = 0.8) {
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([Math.random(), Math.random(), Math.random()], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uT: this.clock, uH: { value: 800 }, uC: { value: new THREE.Vector3(...color) } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float aS; uniform float uT, uH; varying float vA;
        void main(){ vec3 b = vec3(40.0, 15.0, 40.0), q = position * b + vec3(${vel.map((v) => v.toFixed(2)).join(', ')}) * uT * (0.6 + aS * 0.8) + vec3(sin(uT * 0.7 + aS * 40.0), 0.0, cos(uT * 0.6 + aS * 23.0)) * ${sway.toFixed(2)};
          q = mod(q - cameraPosition + b * 0.5, b) - b * 0.5; vec4 mv = viewMatrix * vec4(q + cameraPosition, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uH * ${size.toFixed(3)} * (0.5 + aS) / max(0.5, -mv.z), 1.0, 22.0);
          vA = smoothstep(20.0, 13.0, length(q.xz)) * smoothstep(0.6, 2.0, -mv.z) * ${additive ? '(0.55 + 0.45 * sin(uT * 3.0 + aS * 60.0))' : '1.0'}; }`,
      fragmentShader: `uniform vec3 uC; varying float vA; void main(){ float k = smoothstep(0.5, ${additive ? '0.0' : '0.15'}, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(uC, k * vA); }`,
    }));
    p.frustumCulled = false; p.onBeforeRender = () => { (p.material as THREE.ShaderMaterial).uniforms.uH.value = innerHeight; };
    this.scene.add(p);
  }

  /** Full-grown broadleaf trees at the given spots. */
  trees(spots: Spot[], tint: (r: () => number) => THREE.Color, size = 1) {
    if (!spots.length) return;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), ARMS = [0.4, 2.6, 4.6], H = 4.4, leaf = leafMaterial(0.014, 2.5), r = this.rnd;
    const bark = mergeGeometries([tube([V(0, -0.5, 0), V(0.2, H * 0.5, 0.1), V(0, H + 0.6, 0)], 0.36, 0.14, 9, 7), ...ARMS.map((a) => tube([V(0.05, H * 0.6, 0), V(Math.cos(a), H * 0.82, Math.sin(a)), V(Math.cos(a) * 1.7, H, Math.sin(a) * 1.7)], 0.15, 0.05, 6, 5))])!;
    const bc = new Float32Array(bark.attributes.position.count * 3); for (let i = 0; i < bc.length; i += 3) bc.set([0.13, 0.09, 0.06], i);
    bark.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    const crown = buildFoliage([{ at: V(0, H + 0.9, 0), r: V(2, 1.5, 2), cards: 26, size: [1.4, 2.1] }, ...ARMS.map((a) => ({ at: V(Math.cos(a) * 1.5, H + 0.2, Math.sin(a) * 1.5), r: V(1.3, 1, 1.3), cards: 12, size: [1.2, 1.7] as [number, number] }))]);
    const t = new THREE.InstancedMesh(bark, barkMaterial(true), spots.length), l = new THREE.InstancedMesh(crown, leaf.mat, spots.length), m = new THREE.Matrix4();
    spots.forEach((q, i) => { const k = size * (0.75 + r() * 0.6); m.makeRotationY(r() * 6).scale(V(k, k, k)).setPosition(q.x, 0, q.z); t.setMatrixAt(i, m); l.setMatrixAt(i, m); l.setColorAt(i, tint(r)); });
    t.castShadow = l.castShadow = true; l.customDepthMaterial = leaf.depth;
    this.land.add(t, l); this.copies.push(t, l);
  }

  /** Many copies of one shape in a single draw. `low` ones hug the ground and share its baked light; they are also cut into
   *  blocks, so only the blocks in view are drawn. */
  scatter(g: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y?: number; z: number; s: number | [number, number, number]; ry?: number; rx?: number; rz?: number; c?: THREE.Color }[], shadow = false, low = false): THREE.InstancedMesh | null {
    if (!list.length) return null;
    if (low && list.length > 300) {
      const C = 30, cells = new Map<string, typeof list>(); for (const o of list) { const k = `${Math.floor(o.x / C)}:${Math.floor(o.z / C)}`, l = cells.get(k); if (l) l.push(o); else cells.set(k, [o]); }
      for (const l of cells.values()) this.scatterOne(g, mat, l, shadow, true);
      return null;
    }
    return this.scatterOne(g, mat, list, shadow, low);
  }
  private scatterOne(g: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y?: number; z: number; s: number | [number, number, number]; ry?: number; rx?: number; rz?: number; c?: THREE.Color }[], shadow: boolean, low: boolean) {
    const im = new THREE.InstancedMesh(g, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), s = new THREE.Vector3();
    list.forEach((o, i) => { if (typeof o.s === 'number') s.setScalar(o.s); else s.set(...o.s); im.setMatrixAt(i, m.compose(v.set(o.x, o.y ?? 0, o.z), q.setFromEuler(e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), s)); if (o.c) im.setColorAt(i, o.c); });
    im.castShadow = shadow; im.receiveShadow = true; im.userData.low = low; this.land.add(im); this.copies.push(im);
    return im;
  }

  /** Jagged peaks in a ring far outside, pale toward the tips; `paint` colours by height 0..1. */
  peaks(R: number, n: number, h: [number, number], w: number, paint: (y: number, n: number, c: THREE.Color) => void, skip?: (a: number) => boolean) {
    const r = this.rnd, parts: THREE.BufferGeometry[] = [], c = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.2; if (skip?.(a)) continue;
      const H = h[0] + r() * (h[1] - h[0]), W = w * (0.8 + r() * 0.6), g = new THREE.ConeGeometry(W, H, 9, 9), p = g.attributes.position, col = new Float32Array(p.count * 3), lean = (r() - 0.5) * W * 0.7, D = R + r() * 14;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) / H + 0.5, x = p.getX(i), z = p.getZ(i), f = 1 + (noise2(x * 0.3 + a * 9, y * 7) - 0.5) * 0.9 + (noise2(z * 0.5, y * 15 + a) - 0.5) * 0.4;
        p.setXYZ(i, x * f + lean * y * y, y * H - 3, z * f * 0.85); paint(y, noise2(x * 0.6 + k * 7, y * 14), c); col.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv');
      const q = g.toNonIndexed(); q.rotateY(r() * 6).translate(Math.cos(a) * D, 0, Math.sin(a) * D); parts.push(q); g.dispose();
    }
    this.land.add(new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  }

  /** The heart of a city: a floating stone, dim until it wakes, with a column of light that rises then. */
  heart(x: number, z: number, y: number, color: number, geo: THREE.BufferGeometry) {
    const c = new THREE.Color(color), mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.2, flatShading: true }), m = new THREE.Mesh(geo, mat);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.7, 46, 24, 1, true).translate(0, 23, 0), new THREE.ShaderMaterial({
      uniforms: { uT: this.clock, uK: { value: 0 }, uC: { value: c } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vU; uniform float uT, uK; uniform vec3 uC; void main(){ float s = 0.6 + 0.4 * sin(vU.x * 44.0 + vU.y * 9.0 - uT * 5.0) * sin(vU.y * 30.0 - uT * 7.0 + vU.x * 12.0); gl_FragColor = vec4((uC + 0.25) * s * uK * smoothstep(0.0, 0.03, vU.y) * pow(clamp(1.0 - vU.y, 0.0, 1.0), 1.2) * 0.42, 1.0); }',
    }));
    col.position.set(x, 0.1, z); m.position.set(x, y, z); m.castShadow = true; col.visible = false;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: c, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.set(x, y, z);
    this.land.add(m, col, halo);
    return (t: number, k: number) => {
      m.rotation.y = t * 0.6; m.position.y = halo.position.y = y + Math.sin(t * 1.3) * 0.16; m.scale.setScalar(1 + k * 0.25);
      mat.emissiveIntensity = 0.25 + k * 1.8; halo.material.opacity = 0.22 + k * 0.6; halo.scale.setScalar(5 + k * 5);
      col.visible = k > 0.01; (col.material as THREE.ShaderMaterial).uniforms.uK.value = k; col.scale.set(1, Math.max(0.01, k), 1);
    };
  }
}

/** The city's pillar: a carved obelisk with a crystal over it that wakes, with its beam, when Wren comes near. */
export function pillar(site: Site, p: Spot, light: [number, number, number]) {
  const st = site.kit('stone', p.x, p.z, Math.PI / 4), gl = site.kit('glow', p.x, p.z, Math.PI / 4), c = new THREE.Color(light[2]);
  for (const [r, h, y] of [[1.15, 0.3, 0.15], [0.85, 0.3, 0.42]]) st.add(ashlar(new THREE.CylinderGeometry(r, r + 0.1, h, 8), 0.02, 2, 0.5), 0xd8d2c6, 0, y, 0);
  st.add(ashlar(new THREE.CylinderGeometry(0.3, 0.52, 4.6, 4, 8), 0.025, 2, 0.5), 0xd8d2c6, 0, 2.85, 0).add(new THREE.ConeGeometry(0.42, 0.5, 4), 0x8a8478, 0, 5.4, 0);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) { const a = (i * Math.PI) / 2 + Math.PI / 4, q = 0.36 - k * 0.032; gl.add(new THREE.OctahedronGeometry(0.09, 0), light[2], Math.cos(a) * q, 1.3 + k * 0.95, Math.sin(a) * q, 0, -a, 0, 0.35, 1.7, 1); }
  site.solids.push({ x: p.x, z: p.z, r: 0.7 });
  const mat = new THREE.MeshBasicMaterial({ color: 0x6a7078 }), gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mat), beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 40, 10, 1, true).translate(0, 20, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  gem.scale.y = 1.6; gem.position.set(p.x, 6.6, p.z); beam.position.set(p.x, 6.4, p.z); site.land.add(gem, beam);
  return (t: number, on: boolean) => { gem.rotation.y = t * (on ? 1.4 : 0.3); gem.position.y = 6.6 + (on ? Math.sin(t * 2) * 0.12 : 0); beam.visible = on; mat.color.copy(c).multiplyScalar(on ? 1.5 : 0.28); };
}

/** A keepsake lying about: a little pedestal of the place's own stone, with a soft light over it. */
export function loreStone(site: Site, p: Spot, color: number) { site.kit('stone', p.x, p.z, p.x).add(new THREE.CylinderGeometry(0.34, 0.42, 0.5, 8), color, 0, 0.25, 0).box(0x8a5a38, 0.34, 0.09, 0.24, 0, 0.55, 0, 0, 0.4); site.halo(p.x, 0.9, p.z, 0.9, 0.5, 0.42, 0.25); }
