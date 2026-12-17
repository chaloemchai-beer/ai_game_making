import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { barkMaterial, buildFoliage, leafMaterial, NOISE_GLSL, shrubGeometry, useNoise } from '../forest';
import { noise2 } from '../map';
import { tube } from '../blighted';
import { HOUSES, PLAZA, STALL, TREE, WELL, YOUNG, type Spot } from './village';
import { lantern, type Build } from './villagehouses';

/** The land of Mossbrook: sky, ground, brook, wood and gardens. Plan units throughout. */

/** Where the brook passes under the road. */
export const BROOK = 16.4;
/** The brook's line as it wanders east and west. */
const brookZ = (x: number) => BROOK + Math.sin(x * 0.21) * 1.5 * Math.min(1, Math.abs(x) / 6) + Math.sin(x * 0.09 + 1) * 1.2 * Math.min(1, Math.abs(x) / 9);
const groundY = (x: number, z: number) => {
  const out = Math.hypot(x, z * 0.8) - 18, hill = out > 0 ? Math.min(9, (out * 0.3) ** 1.55) * (z > 0 ? Math.min(1, Math.max(0, (Math.abs(x) - 4) / 5)) : 1) : 0;
  const b = Math.abs(z - brookZ(x)), bed = Math.max(0, 1 - (b / 1.9) ** 2);
  return (hill + (noise2(x * 0.3, z * 0.3) - 0.5) * 0.16 * Math.min(1, Math.max(0, out + 4) / 4)) * Math.min(1, b / 6) - bed * 0.75;
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** 0..1: how worn the ground is: the road, the ring round the well, and a trail to every door. */
function path(x: number, z: number) {
  const w = (noise2(x * 0.8, z * 0.8) - 0.5) * 1.1;
  let d = Math.min(Math.hypot(x - WELL.x, z - WELL.z) - 4.6, Math.max(Math.abs(x) - 1.55, -z));
  for (const h of [...HOUSES, STALL]) { const l = Math.hypot(h.x, h.z), k = Math.max(0, (x * h.x + z * h.z) / (l * l)); if (k < 1) d = Math.min(d, Math.hypot(x - h.x * k, z - h.z * k) - 0.75); }
  return Math.min(1, Math.max(0, (0.5 - d - w) / 0.9));
}

export function sky(scene: THREE.Scene, clock: { value: number }) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: clock, uNoiseTex: { value: null } }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uT; ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vP), L = normalize(vec3(-34.0, 33.0, 22.0)); float h = clamp(d.y, 0.0, 1.0), s = max(0.0, dot(d, L));
        vec3 c = mix(vec3(0.90, 0.69, 0.41), vec3(0.17, 0.40, 0.66), pow(h, 0.6));
        c += vec3(1.0, 0.72, 0.36) * (pow(s, 5.0) * 0.3 + pow(s, 60.0) * 0.6);
        if (d.y > 0.01) {
          vec2 p = d.xz / (d.y + 0.16); float a = dFbm(p * 0.9 + uT * 0.004) * 0.7 + dFbm(p * 2.6 + 4.0) * 0.3, b = dFbm((p + L.xz * 0.2) * 0.9 + uT * 0.004) * 0.7 + dFbm(p * 2.6 + 4.0) * 0.3;
          c = mix(c, mix(vec3(0.78, 0.60, 0.56), vec3(1.15, 0.98, 0.78), clamp(0.6 + (a - b) * 5.0, 0.0, 1.0)), smoothstep(0.5, 0.72, a) * smoothstep(0.01, 0.2, d.y) * 0.85);
        }
        gl_FragColor = vec4(c, 1.0); }`,
  });
  useNoise(m);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 28, 14), m);
  dome.renderOrder = -1; dome.frustumCulled = false;
  scene.add(dome);
}

export function ground({ land, clock, flats }: Build) {
  const g = new THREE.PlaneGeometry(96, 96, 120, 120).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const grass = new THREE.Color(0x5f8a35), grass2 = new THREE.Color(0x86a548), dirt = new THREE.Color(0xa8845a), pebble = new THREE.Color(0x8c8676), hill = new THREE.Color(0x56803a);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = groundY(x, z), b = Math.abs(z - brookZ(x));
    p.setY(i, y);
    c.copy(grass).lerp(grass2, noise2(x * 0.22, z * 0.22) * 0.75 + noise2(x * 0.9, z * 0.9) * 0.25);
    c.lerp(dirt, path(x, z) * 0.85);
    if (b < 2.4) c.lerp(pebble, Math.min(1, (2.4 - b) / 0.9));
    if (y > 0.6) c.lerp(hill, Math.min(0.8, y / 6));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const floor = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  floor.receiveShadow = true;
  land.add(floor); flats.push(floor);

  // The brook: a ribbon of moving light.
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= 60; i++) { const x = -45 + i * 1.5; for (const e of [-1.75, 1.75]) { pos.push(x, -0.3, brookZ(x) + e); uv.push(x, e / 1.75); } if (i < 60) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.setIndex(idx);
  const water = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: clock, uNoiseTex: { value: null } }, fog: true, transparent: true,
    vertexShader: `#include <fog_pars_vertex>
      varying vec2 vU; void main(){ vU = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      varying vec2 vU; uniform float uT; ${NOISE_GLSL}
      void main(){ vec2 p = vec2(vU.x * 0.55 - uT * 0.5, vU.y * 1.1); float n = dNoise(p * 1.7) * 0.6 + dNoise(p * vec2(2.0, 5.0) + 3.0) * 0.4, e = abs(vU.y);
        vec3 c = mix(vec3(0.10, 0.34, 0.34), vec3(0.40, 0.62, 0.56), n) + vec3(1.0, 0.8, 0.5) * smoothstep(0.66, 0.8, n) * 0.7;
        c = mix(c, vec3(0.92, 0.95, 0.88), smoothstep(0.74, 0.95, e + n * 0.16) * 0.55);
        gl_FragColor = vec4(c, 0.82);
        #include <fog_fragment>
      }`,
  });
  useNoise(water);
  land.add(new THREE.Mesh(wg, water));
}

function blossomTexture(r: () => number) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const a = r() * 6.3, d = Math.sqrt(r()) * 98, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, s = 13 + r() * 9, l = 78 + r() * 18, t = r() * 6;
    for (let p = 0; p < 5; p++) { g.fillStyle = `hsl(${338 + r() * 14}, 85%, ${l}%)`; g.beginPath(); g.ellipse(x + Math.cos(t + p * 1.257) * s * 0.62, y + Math.sin(t + p * 1.257) * s * 0.62, s * 0.62, s * 0.4, t + p * 1.257, 0, 7); g.fill(); }
    g.fillStyle = '#f7c65a'; g.beginPath(); g.arc(x, y, s * 0.2, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const tinted = (g: THREE.BufferGeometry, r: number, gr: number, b: number) => {
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.4 * noise2(p.getX(i) * 3 + p.getZ(i), p.getY(i) * 0.9); col.set([r * k, gr * k, b * k], i * 3); }
  return g.setAttribute('color', new THREE.BufferAttribute(col, 3));
};

/** The blossom tree behind the well, lanterns in its boughs, petals on the grass. */
export function blossomTree(b: Build) {
  const { land, rnd: r, paint } = b, bark: THREE.BufferGeometry[] = [], clumps: Parameters<typeof buildFoliage>[0] = [], H = 5.2;
  bark.push(tube([V(0.3, -0.4, 0), V(-0.1, 1.6, 0.15), V(0.35, 3.4, -0.1), V(0, H + 0.6, 0)], 1.35, 0.72, 22, 12));
  for (let i = 0; i < 8; i++) { const a = i * 0.785 + r() * 0.4, l = 2.6 + r() * 1.5; bark.push(tube([V(Math.cos(a) * 0.5, 1.5, Math.sin(a) * 0.5), V(Math.cos(a) * 1.4, 0.35, Math.sin(a) * 1.4), V(Math.cos(a + 0.25) * l, -0.15, Math.sin(a + 0.25) * l)], 0.5, 0.08, 12, 7)); }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.4, out = 3.4 + r() * 2.6, up = 1.8 + r() * 2.8, y0 = H - 0.4 - r() * 1.6, end = V(Math.cos(a) * out, y0 + up, Math.sin(a) * out);
    bark.push(tube([V(0.1, y0, 0), V(Math.cos(a) * out * 0.45, y0 + up * 0.35, Math.sin(a) * out * 0.45), end], 0.46, 0.1, 12, 7));
    clumps.push({ at: end.clone().add(V(0, 0.5, 0)), r: V(2.1 + r() * 0.5, 1.35, 2.1 + r() * 0.5), cards: 60, size: [1.1, 1.7] });
  }
  clumps.push({ at: V(0, H + 4, 0), r: V(3.1, 2, 3.1), cards: 100, size: [1.2, 1.9] }, { at: V(0.4, H + 2.2, 0.6), r: V(3.6, 1.2, 3.6), cards: 70, size: [1.2, 1.8] });
  const trunk = new THREE.Mesh(tinted(mergeGeometries(bark)!, 0.2, 0.12, 0.085), barkMaterial(true)); trunk.castShadow = trunk.receiveShadow = true; trunk.position.set(TREE.x, 0, TREE.z);
  const tex = blossomTexture(r), leaf = leafMaterial(0.012, 4); leaf.mat.map = tex; leaf.mat.alphaTest = 0.4; leaf.mat.color.setRGB(1.5, 1.28, 1.36); leaf.depth.map = tex;
  const crown = new THREE.Mesh(buildFoliage(clumps), leaf.mat); crown.customDepthMaterial = leaf.depth; crown.castShadow = true; crown.position.copy(trunk.position);
  land.add(trunk, crown);
  YOUNG.forEach((y, i) => { const k = 0.42 + (i % 2) * 0.06; for (const o of [trunk, crown]) { const c = o.clone(); c.customDepthMaterial = o.customDepthMaterial; c.position.set(y.x, 0, y.z); c.scale.setScalar(k); c.rotation.y = i * 1.9 + 1; land.add(c); } });
  const I = new THREE.Matrix4();
  for (const [x, y, z] of [[2.5, 3.6, 2], [-2.4, 3.9, 2.3], [0.5, 3.1, 3.1], [-3.6, 3.3, 0.4], [3.8, 3.4, -0.2]]) { lantern(b, I, TREE.x + x, y, TREE.z + z, 3.2); paint.pole(0x3a3026, [TREE.x + x, y + 0.3, TREE.z + z], [TREE.x + x * 0.96, y + 2.6, TREE.z + z * 0.96], 0.009, 0.009, 4); }
  const N = 420, fallen = new THREE.InstancedMesh(new THREE.CircleGeometry(0.075, 5).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xffffff }), N), m = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < N; i++) { const a = r() * 6.3, d = 1.6 + Math.sqrt(r()) * 8.5; fallen.setMatrixAt(i, m.makeRotationY(r() * 6).scale(V(1, 1, 0.65)).setPosition(TREE.x + Math.cos(a) * d, 0.1 + r() * 0.03, TREE.z + Math.sin(a) * d)); fallen.setColorAt(i, c.set(0xffb3c9).offsetHSL(0, 0, (r() - 0.5) * 0.12)); }
  fallen.receiveShadow = true; land.add(fallen);
}

/** The wood that shelters the village: three trees, repeated over the hills. Returns the shared leaf material. */
export function forest({ land, rnd: r }: Build) {
  const spots: { m: THREE.Matrix4; c: THREE.Color; x: number; z: number }[][] = [[], [], []];
  for (let i = 0, n = 0; n < 130 && i < 4000; i++) {
    const a = r() * Math.PI * 2, d = 20 + r() * 24, x = Math.sin(a) * d, z = Math.cos(a) * d;
    if ((Math.abs(x) < 5.5 && z > 0) || Math.abs(z - brookZ(x)) < 3.2 || spots.some((l) => l.some((q) => Math.hypot(q.x - x, q.z - z) < 2.6))) continue;
    const k = 0.85 + r() * 0.6, kind = n++ % 3;
    spots[kind].push({ x, z, m: new THREE.Matrix4().makeRotationY(r() * 6).scale(V(k, k * (0.9 + r() * 0.3), k)).setPosition(x, groundY(x, z) - 0.15, z), c: kind === 2 && r() < 0.5 ? new THREE.Color(1.7, 1.15, 0.45) : new THREE.Color().setHSL(0.2 + r() * 0.1, 0.45, 0.62 + r() * 0.16) });
  }
  const leaf = leafMaterial(0.014, 2.5), ARMS = [0.4, 2.6, 4.6];
  spots.forEach((list, kind) => {
    const H = [5, 6.2, 4.2][kind];
    const bark = tinted(mergeGeometries([tube([V(0, -0.5, 0), V(0.15, H * 0.5, 0.1), V(0, H + 0.6, 0)], 0.42, 0.16, 10, 7), ...ARMS.map((a) => tube([V(0.05, H * 0.62, 0), V(Math.cos(a), H * 0.82, Math.sin(a)), V(Math.cos(a) * 1.7, H * 0.98, Math.sin(a) * 1.7)], 0.16, 0.05, 6, 5))])!, 0.17, 0.11, 0.07);
    const crown = buildFoliage([{ at: V(0, H + 0.9, 0), r: V(2.2, 1.7, 2.2), cards: 26, size: [1.6, 2.3] }, ...ARMS.map((a) => ({ at: V(Math.cos(a) * 1.6, H + 0.1, Math.sin(a) * 1.6), r: V(1.4, 1, 1.4), cards: 12, size: [1.3, 1.8] as [number, number] }))]);
    const t = new THREE.InstancedMesh(bark, barkMaterial(true), list.length), l = new THREE.InstancedMesh(crown, leaf.mat, list.length);
    list.forEach((q, i) => { t.setMatrixAt(i, q.m); l.setMatrixAt(i, q.m); l.setColorAt(i, q.c); });
    t.castShadow = l.castShadow = true; l.customDepthMaterial = leaf.depth;
    land.add(t, l);
  });
  return leaf;
}

/** A clump of grass, or (with `petals`) five small flowers on stems. */
export function tuftGeometry(petals = false) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const tri = (p: number[][], c: number[]) => { for (const q of p) { pos.push(...q); nor.push(0, 1, 0); const k = 0.4 + 0.6 * Math.min(1, q[1] * 3); col.push(c[0] * k, c[1] * k, c[2] * k); } };
  for (let i = 0; i < (petals ? 4 : 6); i++) {
    const a = i * 2.4, r = 0.04 + (i % 4) * 0.045, x = Math.cos(a) * r, z = Math.sin(a) * r, w = petals ? 0.007 : 0.017, wx = -Math.sin(a) * w, wz = Math.cos(a) * w, h = (petals ? 0.24 : 0.2) + (i % 4) * 0.055, o = 0.04 + (i % 3) * 0.05, cx = Math.cos(a), cz = Math.sin(a);
    const l = [x - wx, 0, z - wz], q = [x + wx, 0, z + wz], ml = [x - wx * 0.7 + cx * o * 0.4, h * 0.6, z - wz * 0.7 + cz * o * 0.4], mr = [x + wx * 0.7 + cx * o * 0.4, h * 0.6, z + wz * 0.7 + cz * o * 0.4], t = [x + cx * o, h, z + cz * o];
    tri(petals ? [l, q, t] : [l, q, ml, q, mr, ml, ml, mr, t], petals ? [0.3, 0.6, 0.2] : [0.14, 0.34, 0.05]);
    if (petals) for (let p = 0; p < 5; p++) { const b = p * 1.257 + i, f = (d: number, k: number) => [t[0] + Math.cos(b + d) * 0.055 * k, h + 0.012 * k, t[2] + Math.sin(b + d) * 0.055 * k], mid = [t[0], h - 0.004, t[2]]; tri([mid, f(-0.42, 1.05), f(0.42, 1.05)], [1.5, 1.5, 1.5]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** Swaying and evenly lit from both sides, for grass and flowers. */
export function bladeMaterial() {
  const m = leafMaterial(0.12, 0).mat; m.map = null; m.alphaTest = 0;
  return m;
}

/** Grass on the greens, flower beds along walls and path, shrubs at every corner. */
export function flora({ land, rnd: r, low }: Build, leaf: ReturnType<typeof leafMaterial>, solids: Spot[]) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
  const lay = (g: THREE.BufferGeometry, n: number, pick: () => [number, number] | null, size: () => number, color: (x: number, z: number) => THREE.Color, mat: THREE.Material) => {
    const at: [number, number][] = [];
    for (let i = 0; at.length < n && i < n * 12; i++) { const p = pick(); if (p) at.push(p); }
    const im = new THREE.InstancedMesh(g, mat, at.length);
    at.forEach(([x, z], i) => { const k = size(); im.setMatrixAt(i, m.compose(v.set(x, groundY(x, z) - 0.01, z), q.setFromEuler(e.set(0, r() * 6.3, 0)), s.set(k, k, k))); im.setColorAt(i, color(x, z)); });
    im.receiveShadow = true; land.add(im); low.push(im);
    return im;
  };
  const free = (x: number, z: number, gap: number) => solids.every((o) => Math.hypot(x - o.x, z - o.z) > o.r * gap) && Math.abs(z - brookZ(x)) > 1.7 && Math.hypot(x, z - 24) > 3 && Math.hypot(x - STALL.x + 1.9, z - STALL.z - 1.7) > 2.3; // Oren keeps the front of the stall clear
  lay(tuftGeometry(), 5200, () => { const a = r() * 6.3, d = Math.sqrt(r()) * 25, x = Math.cos(a) * d, z = Math.sin(a) * d; return free(x, z, 0.8) && path(x, z) < 0.25 ? [x, z] : null; }, () => 0.65 + r() * 0.7, () => c.setHSL(0.19 + r() * 0.08, 0.45, 0.68 + r() * 0.25), bladeMaterial());
  const PETAL = [0xff7f9c, 0xffd95a, 0xfff6ea, 0xb79cff, 0xff9d52];
  lay(tuftGeometry(true), 760, () => {
    const x = (r() - 0.5) * 40, z = (r() - 0.5) * 46, p = path(x, z), bed = HOUSES.some((h) => { const d = Math.hypot(x - h.x, z - h.z); return d > 2.8 && d < 4.2; }), bank = Math.abs(Math.abs(z - brookZ(x)) - 2.3) < 0.6;
    return free(x, z, 0.85) && p < 0.4 && (bed || bank || noise2(x * 0.35 + 8, z * 0.35) > 0.66 || p > 0.02) ? [x, z] : null;
  }, () => 0.9 + r() * 0.8, (x, z) => c.set(PETAL[Math.floor(noise2(x * 0.5, z * 0.5 + r() * 1.5) * 4.99)]), bladeMaterial());
  const bush = lay(shrubGeometry([[0.3, 0.55, 18]]), 150, () => {
    const x = (r() - 0.5) * 40, z = (r() - 0.5) * 57, wall = Math.abs(Math.hypot(x, z) - PLAZA.r - 0.5) < 1.1 && Math.abs(x) > 3.4 || (Math.abs(Math.abs(x) - 3.5) < 0.5 && z > 13) || (z > 26.8 && z < 28.6 && Math.abs(x) < 4);
    const house = HOUSES.some((h) => { const l = Math.hypot(h.x, h.z); return Math.abs(Math.hypot(x - h.x, z - h.z) - 2.9) < 0.35 && (x * h.x + z * h.z) / l > l - 1.4; });
    return (wall || house) && Math.abs(z - brookZ(x)) > 2 ? [x, z] : null;
  }, () => 0.8 + r() * 0.9, () => c.setHSL(0.2 + r() * 0.1, 0.4, 0.7 + r() * 0.2), leaf.mat);
  bush.castShadow = true; bush.customDepthMaterial = leaf.depth; low.pop(); // leaves keep their own shading
}

/** Blossom on the wind, and fireflies low over the grass; moved entirely on the GPU. */
export function petals({ land, rnd, clock }: Build) {
  const N = 260, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos.set([rnd(), rnd(), rnd()], i * 3); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uT: clock, uH: { value: 800 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute float aS; uniform float uT, uH; varying float vF, vR, vA;
      void main(){ vF = step(0.72, aS); vec3 b = vF > 0.5 ? vec3(34.0, 2.2, 40.0) : vec3(34.0, 11.0, 40.0), q = position * b;
        if (vF > 0.5) { q += vec3(sin(uT * 0.4 + aS * 90.0), sin(uT * 0.7 + aS * 50.0) * 0.4 + 0.5, cos(uT * 0.35 + aS * 70.0)) * 1.2; vA = smoothstep(0.2, 1.0, sin(uT * 1.5 + aS * 200.0)); }
        else { q.y -= uT * (0.45 + aS * 0.5); q.x += uT * 0.5 + sin(uT * 0.9 + aS * 60.0) * 0.8; q.z += sin(uT * 0.6 + aS * 30.0) * 0.9; vA = 1.0; }
        q = mod(q, b) - vec3(b.x, 0.0, b.z) * 0.5; vR = uT * (1.0 + aS * 2.0) + aS * 60.0;
        vec4 mv = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uH * (vF > 0.5 ? 0.11 : 0.1) / max(0.6, -mv.z), 1.5, 26.0); }`,
    fragmentShader: `varying float vF, vR, vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); d = vec2(d.x * c - d.y * s, (d.x * s + d.y * c) * (1.6 + sin(vR * 1.7) * 0.9));
        if (vF > 0.5) { float k = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vec3(1.0, 0.85, 0.35) * 1.3, k * k * vA); }
        else { if (length(d) > 0.42) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.52, 0.64), vec3(1.0, 0.82, 0.85), gl_PointCoord.y), 0.95); } }`,
  }));
  p.frustumCulled = false; land.add(p);
  return p;
}
