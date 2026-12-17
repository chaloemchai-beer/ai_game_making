import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, surface, useNoise } from './forest';
import { cards, puffTexture } from './scenery';
import { noise2, S as LAND, tintNoise, type Shape } from './map';

/** The lake and what can be walked on it: a landing in the south, a cross of causeways over the rotunda's island, a
 *  square of them further out, and a small island at every corner. Plan units, centred on the Heart. */
export const LAKE = { x: 0, z: 0, r: 47 };
const C4 = (x: number, z: number, rr: number): Shape => ({ k: 'c', x, z, r: rr }), B4 = (x0: number, z0: number, x1: number, z1: number): Shape => ({ k: 'r', x0, z0, x1, z1 });
const MERE: Shape[] = [
  C4(0, 0, 9.5), C4(0, 40, 6), C4(-29, 0, 6.5), C4(29, 0, 6.5), C4(0, -29, 6.5), ...[[-29, -29], [29, -29], [-29, 29], [29, 29]].map(([x, z]) => C4(x, z, 4.8)),
  B4(-2, 0, 2, 38), B4(-2, -29, 2, 0), B4(-29, -2, 0, 2), B4(0, -2, 29, 2), B4(-30.8, -29, -27.2, 29), B4(27.2, -29, 30.8, 29), B4(-29, -30.8, 29, -27.2), B4(-29, 27.2, 29, 30.8),
];
/** The three Tide Bells: [x, z, facing]. */
const MERE_BELLS: [number, number, number][] = [[-32.6, 0, Math.PI / 2], [32.6, 0, -Math.PI / 2], [0, -32.6, 0]];
/** Distance to the stones underfoot; negative on them. */
export function shapeDist(x: number, z: number) {
  let d = 99;
  for (const s of MERE) { if (s.k === 'c') { d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r); continue; } const a = Math.max(s.x0 - x, x - s.x1), b = Math.max(s.z0 - z, z - s.z1); d = Math.min(d, a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)); }
  return d;
}
/** Columns and posts Wren cannot walk through. */
export const MERE_SOLIDS = [
  { x: 0, z: 0, r: 2.7 }, ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return { x: Math.cos(a) * 5.2, z: Math.sin(a) * 5.2, r: 0.7 }; }), ...MERE_BELLS.map(([x, z]) => ({ x, z, r: 0.9 })),
];

/**
 * Mirrormere: a half-drowned city on a lake 94 units across, walked on stone causeways, ringed by cliffs whose
 * falls pour in toward it. Quest: ring the three Tide Bells to wake the Heart of the Mere,
 * the globe of water hanging in the rotunda. Everything is merged or instanced; about 25 draw calls.
 */
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), C = new THREE.Color();
const T = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz));
/** Arc of the falls, measured from +x toward +z round the lake. */
const FALL_A0 = Math.PI / 2 + 0.2, FALL_A1 = Math.PI * 2.5 - 0.2, TOP = 19;
let seed = 41;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Collects coloured primitives into one mesh per block of the map. */
class Kit {
  private cells = new Map<string, THREE.BufferGeometry[]>();
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: number, stain = true) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv'); g.applyMatrix4(m);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      C.setHex(color).multiplyScalar(0.84 + 0.3 * tintNoise(x * 0.9 + y * 0.6, z * 0.9 - y * 0.4));
      if (stain) C.lerp(TIDE, Math.max(0, Math.min(1, 1 - (y - 0.1 - tintNoise(x * 2, z * 2) * 0.9) / 1.3)) * 0.6); // waterline weed
      col.set([C.r, C.g, C.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const at = `${Math.floor(m.elements[12] / 26)}:${Math.floor(m.elements[14] / 26)}`, l = this.cells.get(at);
    if (l) l.push(g); else this.cells.set(at, [g]);
  }
  build(mat: THREE.Material, scene: THREE.Scene, shadow = true) {
    return [...this.cells.values()].map((parts) => {
      const m = new THREE.Mesh(mergeGeometries(parts, false)!, mat);
      parts.forEach((p) => p.dispose());
      m.castShadow = shadow; m.receiveShadow = true;
      scene.add(m);
      return m;
    });
  }
}
const TIDE = new THREE.Color(0x2f6a5c);
const PALE = 0xb9b7ab, WARM = 0xc4ad8b, ROOF = 0x2f8b8c, ROOF2 = 0xc4614b, TRIM = 0xd0bf94;

export interface Bell { x: number; z: number; rung: boolean; swing: number; obj: THREE.Group; glow: THREE.Mesh }

export class Mirrormere {
  readonly bells: Bell[] = [];
  /** For the baked light: meshes that stand still, the paving, and the towers' places and radii. */
  readonly statics: THREE.Mesh[] = []; pave!: THREE.Mesh; readonly towers: [number, number, number][] = [];
  /** 0 = asleep; climbs to 1 once all three bells have rung. */
  woken = 0;
  private time = { value: 0 }; private clear = { value: 0 };
  private heart: THREE.Mesh; private column: THREE.Mesh; private colMat: THREE.ShaderMaterial; private halo: THREE.Mesh;
  private jelly: THREE.InstancedMesh; private jellyAt: { x: number; z: number; y: number; s: number; p: number }[] = [];
  private boats: THREE.Group[] = [];
  private mist;
  private glowOff = new THREE.MeshBasicMaterial({ color: 0x5d6f78 }); private glowOn = new THREE.MeshBasicMaterial({ color: 0xbdfbff });
  private m = new THREE.Matrix4();

  constructor(scene: THREE.Group) {
    const root = new THREE.Group(), sc = { add: (...o: THREE.Object3D[]) => { root.add(...o); return root; } } as unknown as THREE.Scene;
    scene.add(root);
    this.water(sc, scene);
    this.paving(sc);
    this.city(sc);
    this.cliffs(sc);

    // Heart of the Mere: a globe of living water in the rotunda, and the column it becomes.
    const fres = (body: string) => ({
      transparent: true, depthWrite: false,
      uniforms: { uT: this.time, uK: { value: 0 }, uNoiseTex: { value: null as THREE.Texture | null } },
      vertexShader: 'varying vec3 vN, vV, vP; varying vec2 vUv; void main(){ vUv = uv; vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uT, uK; varying vec3 vN, vV, vP; varying vec2 vUv; ${NOISE_GLSL} void main(){ ${body} }`,
    });
    const hm = new THREE.ShaderMaterial(fres(`float f = pow(1.0 - min(1.0, abs(dot(vN, vV))), 2.2), n = dFbm(vP.xy * 2.2 + vec2(uT * 0.25, -uT * 0.4)) * 0.6 + dFbm(vP.zy * 2.6 - uT * 0.3) * 0.4;
      vec3 c = mix(vec3(0.03, 0.26, 0.42), vec3(0.25, 0.85, 0.95), smoothstep(0.35, 0.7, n)) + vec3(0.6, 0.95, 1.0) * f * 1.1 + smoothstep(0.66, 0.74, n) * 0.5;
      gl_FragColor = vec4(c * (0.8 + uK * 0.5), 0.72 + f * 0.28);`));
    useNoise(hm);
    this.heart = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 5), hm);
    this.heart.position.set(LAKE.x, 5.6, LAKE.z);
    this.colMat = new THREE.ShaderMaterial({ ...fres(`float a = vUv.x * 26.0, n = dNoise(vec2(a, vUv.y * 5.0 - uT * 2.2)) * 0.6 + dNoise(vec2(a * 2.3, vUv.y * 11.0 - uT * 3.6)) * 0.4;
      float e = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
      gl_FragColor = vec4(mix(vec3(0.1, 0.55, 0.75), vec3(0.85, 1.0, 1.0), smoothstep(0.4, 0.75, n)) * e, 1.0) * uK;`), blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    useNoise(this.colMat);
    this.column = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.3, 50, 28, 1, true).translate(0, 25, 0), this.colMat);
    this.column.position.set(LAKE.x, 0.2, LAKE.z); this.column.visible = false;
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.05, 6, 48), this.glowOn);
    this.halo.position.copy(this.heart.position);
    root.add(this.heart, this.column, this.halo);

    this.buildBells(root);

    // Lantern jellies drifting over the water.
    const jg = mergeGeometries([new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).toNonIndexed(), ...[0, 1, 2, 3].map((i) => new THREE.CylinderGeometry(0.015, 0.03, 0.7, 4).translate(Math.cos(i * 1.57) * 0.14, -0.32, Math.sin(i * 1.57) * 0.14).toNonIndexed())], false)!;
    this.jelly = new THREE.InstancedMesh(jg, new THREE.MeshBasicMaterial({ color: 0x8ff2ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 70);
    for (let i = 0; i < 70; i++) { const a = rnd() * 6.28, d = 6 + rnd() * 36; this.jellyAt.push({ x: LAKE.x + Math.cos(a) * d, z: LAKE.z + Math.sin(a) * d, y: 1.6 + rnd() * 4.5, s: 0.6 + rnd() * 0.9, p: rnd() * 6 }); }
    this.jelly.frustumCulled = false;
    root.add(this.jelly);

    this.mist = cards(48, (i) => { const a = FALL_A0 + (FALL_A1 - FALL_A0) * (i / 47), r = LAKE.r + 0.2; return [LAKE.x + Math.cos(a) * r, 0.4 + (i % 3) * 0.7, LAKE.z + Math.sin(a) * r, 8, 4.5]; }, puffTexture(), new THREE.Color(0xe6f8ff));
    this.mist.u.uAlpha.value = 0.17;
    root.add(this.mist.mesh);
    this.reset();
  }

  // ---- pieces ----

  private water(sc: THREE.Scene, land: THREE.Group) {
    const fog = (land.parent as THREE.Scene).fog as THREE.Fog;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: this.time, uK: this.clear, uSky: { value: fog.color }, uNear: { value: 0 }, uFar: { value: 1 }, uNoiseTex: { value: null } },
      vertexShader: 'varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      // Two ripple layers bend a fake sky reflection; foam rings spread from the falls; light net on the shallows.
      fragmentShader: `uniform float uT, uK, uNear, uFar; uniform vec3 uSky; varying vec3 vW; varying float vD; ${NOISE_GLSL}
        void main(){
          vec2 p = vW.xz * 0.8, q = vW.xz / ${LAND.toFixed(2)} - vec2(0.0);
          float r = length(q), a = atan(q.y, q.x);
          vec2 f1 = p * 0.55 + vec2(uT * 0.22, uT * 0.13), f2 = p * 1.3 - vec2(uT * 0.17, uT * 0.31);
          float n1 = dFbm(f1), n2 = dFbm(f2), n = n1 * 0.6 + n2 * 0.4;
          vec2 g = vec2(dFbm(f1 + vec2(0.35, 0.0)) - n1, dFbm(f1 + vec2(0.0, 0.35)) - n1) * 1.6 + vec2(dNoise(f2 * 2.0 + 0.4) - n2, dNoise(f2 * 2.0 + 9.0) - n2) * 0.35;
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), I = normalize(vW - cameraPosition), R = reflect(I, N);
          float fr = 0.06 + 0.94 * pow(1.0 - clamp(dot(-I, N), 0.0, 1.0), 4.0);
          vec3 deep = mix(vec3(0.045, 0.12, 0.17), vec3(0.01, 0.2, 0.34), uK), shal = mix(vec3(0.10, 0.26, 0.31), vec3(0.06, 0.55, 0.62), uK);
          vec3 c = mix(deep, shal, smoothstep(0.36, 0.72, n));
          float net = pow(max(0.0, 1.0 - abs(dFbm(p * 1.1 + g * 2.0 + uT * 0.1) * 2.0 - 1.0)), 7.0);
          c += vec3(0.25, 0.6, 0.6) * net * (0.12 + 0.2 * uK);
          c = mix(c, mix(uSky, vec3(0.45, 0.72, 0.95), 0.35 * uK) * (0.75 + 0.4 * max(0.0, R.y)), fr * 0.75);
          c += vec3(1.0, 0.92, 0.75) * pow(max(0.0, dot(R, normalize(vec3(18.0, 34.0, 14.0)))), 180.0) * 2.2;
          float rim = smoothstep(4.5, 0.2, ${LAKE.r.toFixed(1)} + 1.2 - r);
          float foam = smoothstep(0.62, 0.8, dNoise(vec2(a * 14.0, r * 0.9 + uT * 1.6)) * 0.6 + rim * 0.55) * rim;
          c = mix(c, vec3(0.85, 0.96, 1.0), foam * 0.85);
          c = mix(c, uSky, smoothstep(uNear, uFar, vD));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    useNoise(mat);
    const m = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 1.6, 96).rotateX(-Math.PI / 2), mat);
    m.position.set(LAKE.x, -0.4, LAKE.z);
    m.onBeforeRender = () => { mat.uniforms.uNear.value = fog.near; mat.uniforms.uFar.value = fog.far; };
    sc.add(m);
  }

  /** Flagstones over every walkable shape, with a kerb of posts and lanterns where they meet the water. */
  private paving(sc: THREE.Scene) {
    const mat = new THREE.MeshLambertMaterial({ color: 0x8b9a9b });
    mat.onBeforeCompile = (sh) => {
      useNoise(sh); sh.uniforms.uK = this.clear;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uK; ${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
        vec2 b = vW.xz * vec2(0.95, 1.5); b.x += floor(b.y) * 0.5;
        vec2 cell = floor(b), e = abs(fract(b) - 0.5);
        float joint = smoothstep(0.44, 0.49, max(e.x, e.y)), tone = dNoise(cell * 3.7 + 2.0), wet = smoothstep(0.5, 0.72, dFbm(vW.xz * 0.3 + 5.0));
        diffuseColor.rgb *= mix(0.72, 1.1, tone) * (1.0 - joint * 0.45);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.36, 0.26), joint * 0.4 * uK + smoothstep(0.66, 0.85, dFbm(vW.xz * 0.9)) * 0.45);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.64, 0.72), wet * 0.7);
        if (vW.y < -0.02) diffuseColor.rgb *= vec3(0.5, 0.62, 0.58);`);
    };
    const parts: THREE.BufferGeometry[] = [];
    MERE.forEach((s) => {
      if (s.k === 'c') parts.push(new THREE.CylinderGeometry(s.r + 0.12, s.r + 0.5, 1.8, 44).translate(s.x, -0.86, s.z));
      else parts.push(new THREE.BoxGeometry(s.x1 - s.x0 + 0.2, 1.8, s.z1 - s.z0).translate((s.x0 + s.x1) / 2, -0.875, (s.z0 + s.z1) / 2));
    });
    const pave = new THREE.Mesh(mergeGeometries(parts.map((p) => { const g = p.toNonIndexed(); g.deleteAttribute('uv'); return g; }), false)!, mat);
    pave.receiveShadow = true;
    sc.add(pave); this.pave = pave;
    // Posts: knee-high, so nothing to bump into.
    const post: THREE.Matrix4[] = [], lamp: THREE.Matrix4[] = [];
    const place = (x: number, z: number, nx: number, nz: number, n: number) => {
      if (Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r - 0.5 || shapeDist(x + nx * 0.35, z + nz * 0.35) < 0.25) return;
      post.push(T(x, 0.22, z)); if (n % 3 === 0) lamp.push(T(x, 0.72, z));
    };
    for (const s of MERE) {
      if (s.k === 'c') { const n = Math.round(s.r * 4.2); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; place(s.x + Math.cos(a) * (s.r - 0.05), s.z + Math.sin(a) * (s.r - 0.05), Math.cos(a), Math.sin(a), i); } }
      else for (let t = 0, i = 0; t <= 1.001; t += 1.5 / Math.max(s.x1 - s.x0, s.z1 - s.z0), i++) {
        const along = s.x1 - s.x0 > s.z1 - s.z0, x = s.x0 + (s.x1 - s.x0) * t, z = s.z0 + (s.z1 - s.z0) * t;
        if (along) { place(x, s.z0, 0, -1, i); place(x, s.z1, 0, 1, i); } else { place(s.x0, z, -1, 0, i); place(s.x1, z, 1, 0, i); }
      }
    }
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], shadow: boolean) => { const im = new THREE.InstancedMesh(g, m, list.length); list.forEach((q, i) => im.setMatrixAt(i, q)); im.castShadow = shadow; im.computeBoundingSphere(); sc.add(im); };
    inst(new THREE.CylinderGeometry(0.09, 0.14, 0.5, 6), new THREE.MeshLambertMaterial({ color: 0xb4ad98 }), post, true);
    inst(new THREE.SphereGeometry(0.13, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffd98a }), lamp, false);
    const pads: THREE.Matrix4[] = [];
    for (let i = 0; i < 1200 && pads.length < 220; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 44, x = LAKE.x + Math.cos(a) * d, z = LAKE.z + Math.sin(a) * d; if (shapeDist(x, z) > 0.7 && noise2(x * 0.3, z * 0.3) > 0.45) pads.push(T(x, -0.36, z, 0.35 + rnd() * 0.5, 1, undefined, 0, rnd() * 6)); }
    pads.forEach((p) => { p.elements[10] = p.elements[0]; });
    inst(new THREE.CircleGeometry(1, 12, 0.3, 5.7).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x4f9a5a, side: THREE.DoubleSide }), pads, false);
  }

  private city(sc: THREE.Scene) {
    const k = new Kit(), glass = new Kit();
    // Drowned houses and towers: round, domed, standing to their windows in water, some leaning.
    const tower = (x: number, z: number, r: number, h: number, roof: number, lean = 0, dir = 0) => {
      const base = T(x, -2.6, z, 1, 1, 1, Math.cos(dir) * lean, 0, -Math.sin(dir) * lean), put = (g: THREE.BufferGeometry, m: THREE.Matrix4, c: number, s = true) => k.add(g, base.clone().multiply(m), c, s), H = h + 2.6;
      put(new THREE.CylinderGeometry(r * 0.94, r, H, 14), T(0, H / 2, 0), rnd() < 0.5 ? PALE : WARM);
      for (const y of [0.45, 0.96]) put(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.24, 14), T(0, H * y, 0), TRIM);
      put(new THREE.SphereGeometry(r * 1.02, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), T(0, H, 0, 1, 1.15, 1), roof, false);
      put(new THREE.ConeGeometry(r * 0.12, r * 0.9, 6), T(0, H + r * 1.5, 0), TRIM, false);
      const n = 5, rows = Math.max(1, Math.floor(h / 2.4));
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + j * 0.6, y = 2.6 + 1.3 + j * 2.4;
        if (y > H - 0.7) continue;
        const m = base.clone().multiply(T(Math.sin(a) * r * 0.95, y, Math.cos(a) * r * 0.95, 1, 1, 1, 0, a));
        (rnd() < 0.55 ? glass : k).add(new THREE.CapsuleGeometry(0.24, 0.6, 1, 6).scale(1, 1, 0.35), m, rnd() < 0.55 ? 0xffd590 : 0x27424c, false);
      }
    };
    const set: [number, number, number][] = [];
    for (let i = 0; i < 3000 && set.length < 74; i++) {
      const a = rnd() * 6.28, d = 9 + Math.sqrt(rnd()) * 35, x = Math.cos(a) * d, z = Math.sin(a) * d, big = rnd() < 0.3, r = big ? 1.9 + rnd() * 0.9 : 1.1 + rnd() * 0.7;
      if (shapeDist(x, z) < r + 0.7 || d > LAKE.r - r - 2.5 || (Math.abs(x) < 7 && z > 30) || set.some(([u, v, w]) => Math.hypot(u - x, v - z) < w + r + 0.9)) continue;
      set.push([x, z, r]); this.towers.push([x, z, r]);
      tower(x, z, r, (big ? 8 + rnd() * 9 : 3 + rnd() * 5) * (0.8 + d / 70), rnd() < 0.6 ? ROOF : ROOF2, rnd() < 0.25 ? 0.07 + rnd() * 0.12 : 0, rnd() * 6);
    }

    // Rotunda around the Heart: eight columns, a ring beam and a broken crown of ribs.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8, x = LAKE.x + Math.cos(a) * 5.2, z = LAKE.z + Math.sin(a) * 5.2;
      k.add(new THREE.CylinderGeometry(0.34, 0.42, 7.6, 10), T(x, 3.8, z), PALE, false);
      for (const y of [0.2, 7.5]) k.add(new THREE.BoxGeometry(1.05, 0.4, 1.05), T(x, y, z, 1, 1, 1, 0, -a), TRIM, false);
      if (i !== 2 && i !== 5) k.add(new THREE.TorusGeometry(4.4, 0.2, 6, 12, Math.PI * 0.42), T(LAKE.x, 8, LAKE.z, 1, 1.25, 1, 0, -a).multiply(T(0.8, 0, 0)), ROOF, false);
    }
    k.add(new THREE.TorusGeometry(5.2, 0.38, 6, 48).rotateX(Math.PI / 2), T(LAKE.x, 7.95, LAKE.z), TRIM, false);
    k.add(new THREE.CylinderGeometry(2.2, 2.6, 0.5, 28), T(LAKE.x, 0.25, LAKE.z), PALE, false);
    k.add(new THREE.CylinderGeometry(1.2, 1.7, 0.6, 24), T(LAKE.x, 0.75, LAKE.z), ROOF, false);

    // A broken aqueduct striding across the water from the cliffs.
    const A = new THREE.Vector2(47, -12), B = new THREE.Vector2(12, -45), n = 13, ya = -Math.atan2(B.y - A.y, B.x - A.x);
    for (let i = 0; i <= n; i++) {
      const x = A.x + (B.x - A.x) * (i / n), z = A.y + (B.y - A.y) * (i / n), len = A.distanceTo(B) / n;
      if (shapeDist(x, z) > 1.2) k.add(new THREE.BoxGeometry(1.1, 12, 1.3), T(x, 3.4, z, 1, 1, 1, 0, ya), WARM);
      if (i === n || i === 4 || i === 9) continue; // one span has fallen
      const mx = x + (B.x - A.x) / n / 2, mz = z + (B.y - A.y) / n / 2;
      k.add(new THREE.TorusGeometry(len / 2 - 0.45, 0.4, 5, 12, Math.PI), T(mx, 8.2, mz, 1, 0.7, 1.2, 0, ya), PALE, false);
      k.add(new THREE.BoxGeometry(len + 0.2, 0.7, 1.7), T(mx, 10, mz, 1, 1, 1, 0, ya), TRIM, false);
    }
    const mat = surface('plaster');
    this.statics.push(...k.build(mat, sc));
    glass.build(new THREE.MeshBasicMaterial({ vertexColors: true }), sc, false);

    // Little skiffs, moored and bobbing.
    for (const [x, z, a] of [[-4.6, 33, 0.5], [5, 24, 2.1], [-24, 5.4, 1.2], [24, -5.6, 2.6], [7, -24, 0.3], [-33.6, 18, 1.6], [34, 20, 1.5]]) {
      const b = new Kit(), g = new THREE.Group();
      b.add(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), T(0, 0.25, 0, 0.62, 0.45, 1.7), 0x7a5134, false);
      b.add(new THREE.TorusGeometry(1, 0.06, 5, 20).rotateX(Math.PI / 2), T(0, 0.25, 0, 0.62, 1, 1.7), TRIM, false);
      b.add(new THREE.CylinderGeometry(0.04, 0.05, 2.2, 5), T(0, 1.2, 0.2), 0x5d4028, false);
      b.add(new THREE.ConeGeometry(0.8, 1.6, 3).scale(1, 1, 0.12), T(0.35, 1.5, 0.2, 1, 1, 1, 0, 1.57), ROOF2, false);
      b.build(mat, g as unknown as THREE.Scene);
      g.position.set(x, -0.4, z); g.rotation.y = a;
      this.boats.push(g); sc.add(g);
    }
  }

  /** Amphitheatre of rock with falls pouring in, and jagged peaks behind. */
  private cliffs(sc: THREE.Scene) {
    const N = 190, R = 7, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = FALL_A0 - 0.25 + (FALL_A1 - FALL_A0 + 0.5) * t, end = Math.min(1, 0.55 + Math.min(t, 1 - t) * 14);
      for (let j = 0; j <= R; j++) {
        const y = j / R, top = (TOP + noise2(a * 7, 3) * 7) * end, lump = (noise2(a * 13, y * 4) - 0.5) * 2 + (noise2(a * 34, y * 9) - 0.5) * 0.7;
        const r = j === R ? LAKE.r + 9 : LAKE.r + 1.2 + y * 1.6 + lump * (j ? 0.7 : 0.2), h = j === R ? top - 1.5 : -1.5 + (top + 1.5) * (j / (R - 1));
        pos.push(LAKE.x + Math.cos(a) * r, h, LAKE.z + Math.sin(a) * r);
        const g = 0.17 + 0.16 * noise2(a * 22, y * 12), moss = j >= R - 1 ? 0.8 : Math.max(0, noise2(a * 9, y * 3 + 8) - 0.55) * 1.4;
        col.push(g * 0.85 + (0.08 - g * 0.85) * moss, g + (0.25 - g) * moss, g * 1.2 + (0.1 - g * 1.2) * moss);
        if (i < N && j < R) { const q = i * (R + 1) + j; idx.push(q, q + 1, q + R + 1, q + 1, q + R + 2, q + R + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const rockM = surface('rock'); rockM.side = THREE.DoubleSide;
    sc.add(new THREE.Mesh(g, rockM));

    // Curtains of water, broken by buttresses of rock.
    const fp: number[] = [], fu: number[] = [], fi: number[] = [], M = 260;
    for (let i = 0; i <= M; i++) { const t = i / M, a = FALL_A0 + (FALL_A1 - FALL_A0) * t, top = TOP - 0.2 + noise2(a * 7, 3) * 7; for (const [y, r] of [[top, LAKE.r + 1.9], [top * 0.8, LAKE.r + 0.9], [-0.5, LAKE.r + 0.2]]) { fp.push(LAKE.x + Math.cos(a) * r, y, LAKE.z + Math.sin(a) * r); fu.push(a * LAKE.r, y); } if (i < M) for (const q of [0, 1]) { const b = i * 3 + q; fi.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); } }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2)); fg.setIndex(fi); fg.computeBoundingSphere();
    const fm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      uniforms: { uT: this.time, uK: this.clear, uNoiseTex: { value: null }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: '#include <fog_pars_vertex>\nvarying vec2 vUv; void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `#include <fog_pars_fragment>
        uniform float uT, uK; varying vec2 vUv; ${NOISE_GLSL}
        void main(){
          float fall = vUv.y + uT * 5.5, s = dNoise(vec2(vUv.x * 2.1, fall * 0.22)) * 0.55 + dNoise(vec2(vUv.x * 5.3, fall * 0.5)) * 0.45;
          float sheet = smoothstep(0.34, 0.5, dFbm(vec2(vUv.x * 0.16, 2.0)) + 0.06 * s), foot = smoothstep(2.4, 0.0, vUv.y);
          vec3 c = mix(mix(vec3(0.16, 0.36, 0.44), vec3(0.1, 0.5, 0.72), uK), vec3(0.86, 0.96, 1.0), smoothstep(0.45, 0.78, s) * 0.7 + foot * 0.35);
          gl_FragColor = vec4(c, sheet * (0.6 + 0.4 * s + foot * 0.3));
          #include <fog_fragment>
        }`,
    });
    useNoise(fm);
    const falls = new THREE.Mesh(fg, fm); falls.renderOrder = 1;
    sc.add(falls);

    // Peaks: slate blades, pale toward the tips.
    const pk: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rnd() * 0.15, r = LAKE.r + 13 + rnd() * 9, h = 34 + rnd() * 34, w = 11 + rnd() * 6;
      const c = new THREE.ConeGeometry(w, h, 9, 9), p = c.attributes.position, cc = new Float32Array(p.count * 3), lean = (rnd() - 0.5) * 10;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) / h + 0.5, x = p.getX(i), z = p.getZ(i), f = 1 + (noise2(x * 0.25 + a * 9, y * 7) - 0.5) * 0.9 + (noise2(z * 0.45, y * 15 + a) - 0.5) * 0.4;
        p.setXYZ(i, x * f + lean * y * y, y * h - 2, z * f * 0.8);
        const s = 0.24 + 0.3 * y + (noise2(x * 2, y * 20) - 0.5) * 0.1, green = Math.max(0, 0.5 - y) * 0.9;
        cc.set([s * 0.82 * (1 - green) + 0.1 * green, s * 0.93 * (1 - green) + 0.26 * green, s * 1.12 * (1 - green) + 0.12 * green], i * 3);
      }
      c.setAttribute('color', new THREE.BufferAttribute(cc, 3)); c.deleteAttribute('uv');
      const q = c.toNonIndexed(); q.applyMatrix4(T(LAKE.x + Math.cos(a) * r, 0, LAKE.z + Math.sin(a) * r, 1, 1, 1, 0, rnd() * 6)); pk.push(q);
    }
    sc.add(new THREE.Mesh(mergeGeometries(pk, false)!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  }

  private buildBells(root: THREE.Group) {
    const stone = new THREE.MeshLambertMaterial({ color: 0xd9d3c2 }), bronze = new THREE.MeshStandardMaterial({ color: 0x5fa69a, roughness: 0.4, metalness: 0.35, emissive: 0x10302c });
    const prof = [[0, 1.05], [0.2, 1.02], [0.36, 0.85], [0.42, 0.45], [0.52, 0.14], [0.68, 0], [0.62, 0], [0.4, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
    const bg = new THREE.LatheGeometry(prof, 20).translate(0, -1.1, 0), post = new THREE.CylinderGeometry(0.14, 0.2, 3.3, 8).translate(0, 1.65, 0), beam = new THREE.BoxGeometry(2.6, 0.26, 0.36), orb = new THREE.SphereGeometry(0.17, 10, 8);
    for (const [x, z, face] of MERE_BELLS) {
      const g = new THREE.Group(), bell = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = face;
      for (const sx of [-1.05, 1.05]) { const p = new THREE.Mesh(post, stone); p.position.x = sx; p.castShadow = true; g.add(p); }
      const b = new THREE.Mesh(beam, stone); b.position.y = 3.35; b.castShadow = true;
      const m = new THREE.Mesh(bg, bronze); m.castShadow = true;
      const glow = new THREE.Mesh(orb, this.glowOff); glow.position.y = -1.22;
      bell.position.y = 3.2; bell.add(m, glow);
      g.add(b, bell); root.add(g);
      this.bells.push({ x: x * LAND, z: z * LAND, rung: false, swing: 0, obj: bell, glow });
    }
  }

  // ---- play ----
  get rung() { return this.bells.filter((b) => b.rung).length; }
  near(x: number, z: number) { return this.bells.find((b) => !b.rung && Math.hypot(x - b.x, z - b.z) < 3.9) ?? null; }
  ring(b: Bell) { b.rung = true; b.swing = 1; b.glow.material = this.glowOn; if (this.rung === this.bells.length) { for (const q of this.bells) q.swing = 1; this.woken = 0.001; } }
  reset() { this.woken = 0; this.clear.value = 0; this.column.visible = false; for (const b of this.bells) { b.rung = false; b.swing = 0; b.glow.material = this.glowOff; } }

  update(dt: number, t: number) {
    this.time.value = t;
    if (this.woken > 0) this.woken = Math.min(1, this.woken + dt * 0.45);
    const goal = Math.max(this.woken, this.rung * 0.2);
    this.clear.value += (goal - this.clear.value) * Math.min(1, dt * 1.2);
    const k = this.woken, e = k * k * (3 - 2 * k), hy = 5.4 + Math.sin(t * 0.9) * 0.25;
    this.heart.position.y = hy; this.heart.rotation.y = t * 0.2;
    this.heart.scale.set(1 + Math.sin(t * 1.7) * 0.03 + e * 0.15, 1 + Math.cos(t * 1.7) * 0.03 + e * 0.15, 1 + Math.sin(t * 1.3) * 0.03 + e * 0.15);
    (this.heart.material as THREE.ShaderMaterial).uniforms.uK.value = this.clear.value;
    this.halo.position.y = hy; this.halo.rotation.set(1.2 + Math.sin(t * 0.5) * 0.3, t * 0.6, 0);
    this.column.visible = e > 0.01; this.colMat.uniforms.uK.value = e * 0.34; this.column.scale.set(1, Math.max(0.01, e), 1);
    for (const b of this.bells) { b.swing = Math.max(0, b.swing - dt * 0.22); b.obj.rotation.x = Math.sin(t * 5.2) * 0.75 * b.swing * b.swing; }
    this.jellyAt.forEach((j, i) => { const p = t * 1.8 + j.p, q = 1 + Math.sin(p) * 0.14; this.jelly.setMatrixAt(i, this.m.compose(V.set(j.x + Math.sin(t * 0.17 + j.p) * 1.6, j.y + Math.sin(t * 0.5 + j.p) * 0.6, j.z + Math.cos(t * 0.14 + j.p) * 1.6), Q.identity(), S.set(j.s / q, j.s * q, j.s / q))); });
    this.jelly.instanceMatrix.needsUpdate = true;
    this.boats.forEach((b, i) => { b.position.y = -0.4 + Math.sin(t * 1.1 + i * 2) * 0.06; b.rotation.z = Math.sin(t * 0.9 + i) * 0.05; });
    this.mist.u.uTime.value = t * 2;
  }
}
