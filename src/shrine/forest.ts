import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type ShrineMap, shapeDist, arenaDist, groundHeight, pathAmount, fbm, noise2, RAVINE, DEAD_GROVE, FALL, inVista, LANDMARK_CLEAR, ROOT_R, PROPS, OPEN, CAMPS, CHESTS, addTrunk, S } from './map';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const WORLD = 128, SEGS = 200;

// ---------- canvas textures (generated once) ----------
function leafTexture() {
  // 512px card of overlapping leaves: shaded blades with a darker rim, a light midrib and a few side veins.
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 190; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 205;
    const x = 256 + Math.cos(a) * r, y = 256 + Math.sin(a) * r, len = rand(17, 31), w = len * rand(0.36, 0.46);
    const h = rand(84, 120), sat = rand(36, 58), lit = rand(22, 42) * (0.75 + 0.25 * (1 - r / 185));
    g.save();
    g.translate(x, y);
    g.rotate(a + rand(-0.8, 0.8));
    const grad = g.createLinearGradient(0, -w, 0, w);
    grad.addColorStop(0, `hsl(${h}, ${sat}%, ${lit * 0.7}%)`);
    grad.addColorStop(0.5, `hsl(${h - 4}, ${sat + 6}%, ${lit * 1.15}%)`);
    grad.addColorStop(1, `hsl(${h}, ${sat}%, ${lit * 0.6}%)`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-len, 0);
    g.quadraticCurveTo(-len * 0.2, -w * 1.25, len, 0);
    g.quadraticCurveTo(-len * 0.2, w * 1.25, -len, 0);
    g.fill();
    g.strokeStyle = `hsla(${h}, ${sat}%, ${lit * 0.45}%, 0.6)`;
    g.lineWidth = 1.5;
    g.stroke();
    g.strokeStyle = 'rgba(225,255,180,0.38)';
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-len * 0.95, 0); g.lineTo(len * 0.9, 0); g.stroke();
    g.lineWidth = 0.9;
    g.strokeStyle = 'rgba(225,255,180,0.2)';
    for (let k = -3; k <= 3; k++) {
      if (!k) continue;
      const vx = (k / 4) * len * 0.8;
      g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx + len * 0.22, Math.sign(k) * w * 0.7); g.moveTo(vx, 0); g.lineTo(vx + len * 0.22, -Math.sign(k) * w * 0.7); g.stroke();
    }
    g.restore();
  }
  return finish(c);
}

function fernTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#3d5a22';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(32, 256); g.lineTo(32, 6); g.stroke();
  for (let y = 246; y > 10; y -= 9) {
    const t = (256 - y) / 256, len = 27 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.95) + 3;
    g.fillStyle = `hsl(${rand(92, 112)}, 50%, ${30 + t * 14}%)`;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(32 + s * len * 0.5, y - 3, len * 0.5, 4, s * -0.35, 0, Math.PI * 2);
      g.fill();
    }
  }
  return finish(c);
}

function finish(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2; // cards rarely face the camera edge-on; 4x cost ~0.5 ms on an iGPU for no visible gain
  return t;
}

// ---------- shader helpers ----------
/** Tileable value noise baked once into a small texture: one mipmapped fetch per lookup instead of four hashes. */
const NOISE_CELLS = 128, NOISE_PX = 4; // lattice cells across the tile, pixels per cell
const NOISE_TEX = (() => {
  const n = NOISE_CELLS * NOISE_PX, lat = new Float32Array(NOISE_CELLS * NOISE_CELLS), data = new Uint8Array(n * n);
  for (let i = 0; i < lat.length; i++) lat[i] = Math.random();
  const L = (x: number, y: number) => lat[(y % NOISE_CELLS) * NOISE_CELLS + (x % NOISE_CELLS)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const cx = Math.floor(x / NOISE_PX), cy = Math.floor(y / NOISE_PX);
    let fx = (x % NOISE_PX + 0.5) / NOISE_PX, fy = (y % NOISE_PX + 0.5) / NOISE_PX;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = L(cx, cy) + (L(cx + 1, cy) - L(cx, cy)) * fx, b = L(cx, cy + 1) + (L(cx + 1, cy + 1) - L(cx, cy + 1)) * fx;
    data[y * n + x] = Math.round((a + (b - a) * fy) * 255);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();
/** Value noise for surface detail; call useNoise(shader) in onBeforeCompile wherever this is injected. */
export const NOISE_GLSL = `
  uniform sampler2D uNoiseTex;
  float dNoise(vec2 p) { return texture2D(uNoiseTex, p * ${(1 / NOISE_CELLS).toFixed(6)}).r; }
  float dFbm(vec2 p) { return dNoise(p) * 0.62 + dNoise(p * 2.37 + 7.1) * 0.38; }
`;
export function useNoise(sh: { uniforms: Record<string, THREE.IUniform> }) { sh.uniforms.uNoiseTex = { value: NOISE_TEX }; }
/** Fragment-only (uses screen-space derivatives). */
const BUMP_GLSL = `
  // Bump from a scalar height via screen-space derivatives (like three's bumpmap, minus the texture).
  vec3 dBump(vec3 n, vec3 viewPos, float h, float k) {
    vec3 dpx = dFdx(viewPos), dpy = dFdy(viewPos);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g * k);
  }
`;

/** Rock mottling or bark streaks, with bump lighting, on an instanced vertex-colored Lambert material. */
/** A vertex-coloured material with weathered stone, bark or plaster detail and bump. */
export function surface(kind: Detail) { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); detailify(m, kind); return m; }
type Detail = 'rock' | 'bark' | 'plaster' | 'plain';
function detailify(mat: THREE.Material, kind: Detail) {
  mat.customProgramCacheKey = () => 'detail-' + kind; // the closure text is the same for both kinds
  mat.onBeforeCompile = (sh) => {
    useNoise(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 dw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          dw = instanceMatrix * dw;
        #endif
        vDW = (modelMatrix * dw).xyz;`);
    const body = kind === 'plain' // dressed stone, clean of moss
      ? `vec2 pu = vec2(vDW.x + vDW.z * 0.8, vDW.y * 1.4 + vDW.z * 0.4);
         float dh = dNoise(pu * 2.1) * 0.6 + dNoise(pu * 7.0 + 3.0) * 0.4;
         diffuseColor.rgb *= mix(0.8, 1.14, dh) * mix(0.9, 1.06, dFbm(vDW.xz * 0.25 + vDW.y * 0.2));`
      : kind === 'plaster'
      ? `vec2 pu = abs(normalize(cross(dFdx(vDW), dFdy(vDW))).y) > 0.7 ? vDW.xz : vec2(vDW.x + vDW.z, vDW.y);
         float big = dFbm(pu * 0.55), fine = dNoise(pu * 7.0) * 0.6 + dNoise(pu * 17.0) * 0.4, crk = 1.0 - smoothstep(0.0, 0.035, abs(dFbm(pu * 0.8 + 3.0) - 0.5)), chip = smoothstep(0.6, 0.66, dFbm(pu * 0.9 + 11.0));
         float dh = fine * 0.45 + (1.0 - chip) * 0.5 - crk * 0.4;
         diffuseColor.rgb *= mix(0.86, 1.12, big) * mix(0.9, 1.08, fine);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.55, 0.5), chip * 0.38);
         diffuseColor.rgb *= 1.0 - crk * 0.28;
         diffuseColor.rgb *= 1.0 - 0.24 * smoothstep(0.45, 0.8, dNoise(vec2(pu.x * 1.6, pu.y * 0.12)));`
      : kind === 'rock'
      ? `float dh = dNoise(vDW.xz * 2.6 + vDW.y * 1.7) * 0.7 + dNoise(vDW.xz * 6.0 + vDW.y * 5.0) * 0.3;
         diffuseColor.rgb *= mix(0.62, 1.22, dh);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.2, 0.09), smoothstep(0.62, 0.8, dNoise(vDW.xz * 1.3 + 4.0)) * 0.55);`
      : `float dh = dNoise(vec2((vDW.x + vDW.z) * 9.0, vDW.y * 0.9)) * 0.65 + dNoise(vec2((vDW.x - vDW.z) * 14.0, vDW.y * 2.5)) * 0.35;
         diffuseColor.rgb *= mix(0.6, 1.2, dh);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.16, 0.06), smoothstep(0.6, 0.85, dNoise(vec2((vDW.x + vDW.z) * 2.0, vDW.y * 1.5))) * smoothstep(2.5, 0.0, vDW.y) * 0.6);`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDW;\n${NOISE_GLSL}${BUMP_GLSL}\nfloat dH;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${body}\ndH = dh;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = dBump(normal, -vViewPosition, dH, ${kind === 'bark' ? '0.05' : '0.06'});`);
  };
}
/** Adds wind sway above height y0, and optionally lights thin cards on both faces with the same normal. */
function windify(mat: THREE.Material, time: { value: number }, amp: number, y0: number, twoSidedLight = true) {
  mat.customProgramCacheKey = () => `wind-${amp}-${y0}-${twoSidedLight}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xyz;
        #endif
        float sway = (sin(uTime * 1.1 + ip.x * 0.17 + ip.z * 0.23 + position.y * 0.35) * 0.7
                    + sin(uTime * 2.3 + ip.x * 0.5) * 0.3) * ${amp.toFixed(4)} * max(0.0, position.y - ${y0.toFixed(2)});
        transformed.x += sway; transformed.z += sway * 0.6;`);
    if (twoSidedLight)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
}

// ---------- geometry builders ----------
interface Builder { pos: number[]; nrm: number[]; col: number[]; uv: number[]; idx: number[] }
const builder = (): Builder => ({ pos: [], nrm: [], col: [], uv: [], idx: [] });
function build(b: Builder) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx);
  return g;
}

/** Leaf-card cluster on an ellipsoid. Normals point out from the center for soft, rounded shading. */
function foliage(center: THREE.Vector3, radii: THREE.Vector3, cards: number, size: [number, number], b = builder()) {
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  for (let i = 0; i < cards; i++) {
    n.randomDirection();
    n.y = Math.abs(n.y) * 0.8 + n.y * 0.2; // more cards on top
    const r = rand(0.55, 1);
    const p = new THREE.Vector3(center.x + n.x * radii.x * r, center.y + n.y * radii.y * r, center.z + n.z * radii.z * r);
    q.setFromEuler(e.set(rand(0, Math.PI), rand(0, Math.PI * 2), rand(0, Math.PI)));
    const s = rand(size[0], size[1]), base = b.pos.length / 3;
    for (const [cx, cy] of corners) {
      v.set(cx * s, cy * s, 0).applyQuaternion(q).add(p);
      b.pos.push(v.x, v.y, v.z);
      const on = v.clone().sub(center).divide(radii).normalize();
      b.nrm.push(on.x, on.y, on.z);
      const shade = 0.5 + 0.5 * (on.y * 0.5 + 0.5) * r; // darker underneath and inside
      b.col.push(shade, shade, shade);
      b.uv.push(cx + 0.5, cy + 0.5);
    }
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return b;
}

/** One mesh of leaf-card clumps (the Ancient Tree's crown). */
export function buildFoliage(clumps: { at: THREE.Vector3; r: THREE.Vector3; cards: number; size: [number, number] }[]) {
  const b = builder();
  for (const c of clumps) foliage(c.at, c.r, c.cards, c.size, b);
  return build(b);
}

/** Tall broadleaf trunk with a flared, rooty base and bark streaks. */
function trunkGeometry(height: number) {
  const g = new THREE.CylinderGeometry(0.26, 0.42, height, 8, 9, true).translate(0, height / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = y / height, a = Math.atan2(z, x);
    const flare = 1 + 1.6 * Math.pow(Math.max(0, 1 - t * 6), 2) * (0.7 + 0.6 * Math.abs(Math.sin(a * 2.5)));
    const k = flare * (1 + 0.12 * (noise2(a * 3, y * 1.5) - 0.5));
    const bend = Math.sin(t * 2.4) * 0.35 * t;
    p.setXYZ(i, x * k + bend, y - (t < 0.02 ? 0.2 : 0), z * k);
    const streak = 0.75 + 0.35 * noise2(a * 6, y * 0.6);
    const moss = Math.max(0, 1 - t * 5) * noise2(a * 4, y * 3);
    col.push((0.13 - moss * 0.08) * streak, (0.08 + moss * 0.03) * streak, (0.05 - moss * 0.03) * streak);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Lumpy boulder with moss on top. */
function rockGeometry() {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + 0.4 * noise2(x * 1.7 + z * 0.9 + 5, y * 1.7 - z * 0.6);
    p.setXYZ(i, x * k, Math.max(-0.3, y * k * 0.62), z * k);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute, col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const moss = THREE.MathUtils.smoothstep(n.getY(i) + (noise2(p.getX(i) * 3, p.getZ(i) * 3) - 0.5) * 0.6, 0.35, 0.7);
    const g0 = 0.1 + 0.07 * noise2(p.getX(i) * 4, p.getY(i) * 4);
    col.push(g0 + (0.04 - g0) * moss, g0 + (0.1 - g0) * moss, g0 * 0.95 + (0.02 - g0) * moss);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Fern: 7 arching fronds around a center. */
function fernGeometry() {
  const b = builder(), segs = 5;
  for (let f = 0; f < 7; f++) {
    const yaw = (f / 7) * Math.PI * 2 + rand(-0.2, 0.2), len = rand(0.8, 1.2), lift = rand(0.6, 1), w = 0.32;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), base = b.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, along = t * len, up = (t * lift - t * t * 0.95) * len;
      for (const s of [-1, 1]) {
        const lx = s * w * 0.5;
        b.pos.push(sy * along + cy * lx, up + 0.02, cy * along - sy * lx);
        b.nrm.push(0, 1, 0);
        const sh = 0.7 + 0.3 * t;
        b.col.push(sh, sh, sh);
        b.uv.push(s < 0 ? 0 : 1, t);
      }
      if (i < segs) { const a = base + i * 2; b.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
  }
  return build(b);
}

/** Tapered tube along a polyline with radius r(t) and bark-like bumps; appends to the builder. */
function tube(b: Builder, pts: THREE.Vector3[], r: (t: number) => number, sides: number, bump: number) {
  const base = b.pos.length / 3, n = pts.length;
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), ref = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    ref.set(0, 0, 1); if (Math.abs(T.z) > 0.9) ref.set(1, 0, 0);
    N.crossVectors(T, ref).normalize(); B.crossVectors(T, N);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const nx = N.x * c + B.x * sn, ny = N.y * c + B.y * sn, nz = N.z * c + B.z * sn;
      const rr = r(t) * (1 + bump * (noise2(a * 1.6 + pts[i].y * 0.3, pts[i].y * 2.2 + a) - 0.5));
      b.pos.push(pts[i].x + nx * rr, pts[i].y + ny * rr, pts[i].z + nz * rr);
      b.nrm.push(nx, ny, nz);
      const g = (0.07 + 0.05 * noise2(a * 5, pts[i].y * 4)) * (0.8 + 0.2 * t);
      b.col.push(g * 1.05, g, g * 0.95);
      b.uv.push(s / sides, t);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let s = 0; s < sides; s++) {
      const a = base + i * sides + s, b2 = base + i * sides + ((s + 1) % sides), c = a + sides, d = b2 + sides;
      b.idx.push(a, b2, d, a, d, c);
    }
}

/** Gnarled leafless tree: twisted trunk, crooked branches and twigs. Tips are returned for regrowing leaves. */
function deadTree(seed: number) {
  const b = builder(), tips: THREE.Vector3[] = [];
  const H = rand(6.5, 8.5), ph = seed * 2.1;
  const trunk: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    trunk.push(new THREE.Vector3(Math.sin(t * 3.2 + ph) * 0.55 * t, t * H, Math.cos(t * 2.4 + ph) * 0.45 * t));
  }
  tube(b, trunk, (t) => 0.13 + 0.32 * (1 - t) + 0.5 * Math.pow(Math.max(0, 1 - t * 7), 2), 9, 0.45);
  const v = new THREE.Vector3();
  const limb = (from: THREE.Vector3, yaw: number, pitch: number, len: number, r0: number, depth: number) => {
    const pts = [from.clone()], seg = 6;
    const dir = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
    for (let i = 1; i <= seg; i++) {
      const t = i / seg;
      v.copy(dir).multiplyScalar(len / seg);
      v.y += (0.35 - t * 0.5) * len / seg; // crooked: rises then droops
      v.x += rand(-0.25, 0.25); v.z += rand(-0.25, 0.25);
      pts.push(pts[i - 1].clone().add(v));
    }
    tube(b, pts, (t) => r0 * (1 - t * 0.85), depth ? 6 : 4, 0.25);
    if (depth > 0) for (let k = 0; k < 2; k++) limb(pts[3 + k * 2], yaw + rand(-1.1, 1.1), pitch + rand(0, 0.5), len * 0.5, r0 * 0.4, depth - 1);
    else tips.push(pts[seg]);
  };
  const nb = 5;
  for (let i = 0; i < nb; i++) {
    const t = 0.45 + 0.5 * (i / nb);
    const at = trunk[Math.round(t * 12)];
    limb(at, (i / nb) * Math.PI * 2 + rand(-0.4, 0.4) + seed, rand(0.25, 0.75), rand(2.2, 3.6) * (1.2 - t * 0.4), 0.12 + 0.06 * (1 - t), 1);
  }
  tips.push(trunk[12]);
  return { geo: build(b), tips };
}


// ---------- shared props (hub ruins, beacons, sprouts, the Ancient Tree) ----------
/** Wind clock shared by every swaying material; Forest.update advances it. */
export const WIND = { value: 0 };
let leafTexShared: THREE.Texture | null = null, stoneShared: THREE.MeshLambertMaterial | null = null, barkShared: THREE.MeshLambertMaterial | null = null;

/** Mottled, mossy, bump-lit stone; vertex colors carry the base tone. */
export function stoneMaterial() {
  if (!stoneShared) { stoneShared = new THREE.MeshLambertMaterial({ vertexColors: true }); detailify(stoneShared, 'rock'); }
  return stoneShared;
}
/** Streaked bark; pass fresh=true for a material whose color is tinted on its own. */
export function barkMaterial(fresh = false) {
  const make = () => { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); detailify(m, 'bark'); return m; };
  if (fresh) return make();
  return (barkShared ??= make());
}
/** Swaying leaf-card material plus a matching shadow-depth material (cut-out, not solid cards). */
export function leafMaterial(amp: number, y0: number) {
  leafTexShared ??= leafTexture();
  const mat = new THREE.MeshLambertMaterial({ map: leafTexShared, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
  windify(mat, WIND, amp, y0);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexShared, alphaTest: 0.5 });
  return { mat, depth };
}

/** Weathers a primitive into stone: noise-chipped surface, softened edges, grey tone with moss on top and at the foot. */
export function stoneGeometry(src: THREE.BufferGeometry, amp = 0.06, freq = 2.2, tone = 0.2, mossy = true) {
  src.deleteAttribute('uv'); src.deleteAttribute('normal');
  const g = mergeVertices(src);
  src.dispose();
  g.computeVertexNormals();
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  g.computeBoundingBox();
  const y0 = g.boundingBox!.min.y;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = ((noise2(x * freq + z * freq * 0.7, y * freq) - 0.5) * 2 + (noise2(x * freq * 3.1 + 3, z * freq * 3.1 + y * freq * 2.3) - 0.5) * 0.6) * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const v = tone * (0.85 + 0.3 * noise2(x * 3 + 11, y * 3 + z * 2));
    const moss = !mossy ? 0 : Math.min(1, THREE.MathUtils.smoothstep(n.getY(i) + (noise2(x * 2.5, z * 2.5) - 0.5) * 0.7, 0.45, 0.8)
      + THREE.MathUtils.smoothstep(0.7 - (y - y0) + (noise2(x * 4 + 7, z * 4) - 0.5) * 0.6, 0.2, 0.7) * 0.8);
    col.push(v + (0.05 - v) * moss, v * 0.98 + (0.1 - v * 0.98) * moss, v * 1.04 + (0.03 - v * 1.04) * moss);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Leaf-card shrub geometry for instancing (radius about 0.75, sitting on y=0). */
export function shrubGeometry(tiers: Array<[y: number, r: number, cards: number]>) {
  const b = builder();
  for (const [y, r, cards] of tiers) foliage(new THREE.Vector3(0, y, 0), new THREE.Vector3(r, r * 0.75, r), cards, [r * 0.8, r * 1.15], b);
  return build(b);
}

// ---------- the forest ----------
/** One big sheet of ground as many meshes over the same vertices, so only the blocks in view are drawn. */
function blocks(g: THREE.BufferGeometry, mat: THREE.Material, size: number) {
  const p = g.attributes.position, idx = g.index!.array, cells = new Map<string, number[]>(), out = new THREE.Group();
  for (let i = 0; i < idx.length; i += 3) { const k = `${Math.floor(p.getX(idx[i]) / size)}:${Math.floor(p.getZ(idx[i]) / size)}`, l = cells.get(k); if (l) l.push(idx[i], idx[i + 1], idx[i + 2]); else cells.set(k, [idx[i], idx[i + 1], idx[i + 2]]); }
  const v = new THREE.Vector3(), box = new THREE.Box3();
  for (const l of cells.values()) {
    const b = new THREE.BufferGeometry(); for (const n of Object.keys(g.attributes)) b.setAttribute(n, g.attributes[n]);
    b.setIndex(l); box.makeEmpty(); for (const i of l) box.expandByPoint(v.fromBufferAttribute(p as THREE.BufferAttribute, i)); b.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(b, mat); m.receiveShadow = true; out.add(m);
  }
  return out;
}

export class Forest {
  readonly time = WIND;
  private terrain: THREE.Group;
  private terrainR: THREE.BufferAttribute;
  private vtxTile: Int32Array;
  readonly global = { value: 0 };
  private leafMats: THREE.MeshLambertMaterial[] = [];
  private water: THREE.MeshStandardMaterial;
  private blightLeaf = new THREE.Color(0x8d8495);
  private white = new THREE.Color(0xffffff);
  /** Trunk positions and radii (x, z, r) for camera collision. */
  private trunks: Float32Array = new Float32Array(0);
  private waterDead = new THREE.Color(0x4a3a5a);
  private waterLive = new THREE.Color(0x2c6f78);
  /** Restore of the west beacon area (drives the dead grove's regrowth). */
  westK = 0;
  private westTiles: number[] = [];
  private grow = { value: 0 };
  private groveLeaves: THREE.Object3D[] = [];
  private cells: { o: THREE.Object3D; x: number; z: number; r: number; far: number }[] = [];

  constructor(scene: THREE.Scene, private map: ShrineMap) {
    // Terrain: one continuous mesh; vertices on the play area take their tile's restore value.
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEGS, SEGS).rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    this.vtxTile = new Int32Array(p.count);
    const tileIdx = new Map(map.tiles.map((t, i) => [t, i]));
    const path = new Float32Array(p.count), nz = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundHeight(x, z) - 0.02);
      const t = shapeDist(x, z) < 0.8 ? map.tileAt(x, z) : null;
      this.vtxTile[i] = t ? tileIdx.get(t)! : shapeDist(x, z) > 9 ? -2 : -1; // -2: open country, barely touched by the Blight
      path[i] = pathAmount(x, z);
      nz[i] = fbm(x * 0.35, z * 0.35);
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute, slope = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) slope[i] = 1 - nrm.getY(i);
    this.terrainR = new THREE.BufferAttribute(new Float32Array(p.count), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aR', this.terrainR);
    geo.setAttribute('aPath', new THREE.BufferAttribute(path, 1));
    geo.setAttribute('aN', new THREE.BufferAttribute(nz, 1));
    geo.setAttribute('aSlope', new THREE.BufferAttribute(slope, 1));
    const tmat = new THREE.MeshLambertMaterial();
    tmat.onBeforeCompile = (sh) => {
      useNoise(sh);
      sh.uniforms.uGlobal = this.global;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aR; attribute float aPath; attribute float aN; attribute float aSlope;
          uniform float uGlobal; varying float vR; varying float vPath; varying float vN; varying float vSlope; varying vec3 vTW; varying float vN1;
          ${NOISE_GLSL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vR = aR < -1.5 ? max(uGlobal, 0.72) : aR < 0.0 ? uGlobal : aR; vPath = aPath; vN = aN; vSlope = aSlope; vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vN1 = dFbm(vTW.xz * 0.55);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vR; varying float vPath; varying float vN; varying float vSlope; varying vec3 vTW; varying float vN1;
          ${NOISE_GLSL}${BUMP_GLSL}`)
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
          vec2 tw = vTW.xz, pw = tw / ${S.toFixed(2)};
          float n1 = vN1, n3 = dFbm(tw * 2.1 + 5.0), n2 = dNoise(tw * 7.0), n4 = dNoise(tw * 19.0);
          // Ragged trail edges instead of a smooth blend.
          float path = smoothstep(0.3, 0.7, vPath + (n3 - 0.5) * 0.55);
          vec3 deadGround = mix(vec3(0.06, 0.05, 0.07), vec3(0.13, 0.11, 0.14), vN) * mix(0.75, 1.2, n1);
          vec3 deadPath = vec3(0.16, 0.13, 0.15) * mix(0.8, 1.15, n3);
          vec3 grass = mix(vec3(0.035, 0.09, 0.02), vec3(0.12, 0.25, 0.05), vN) * mix(0.7, 1.25, n1);
          grass = mix(grass, vec3(0.15, 0.14, 0.05), smoothstep(0.6, 0.78, n3) * 0.55);   // dry patches
          grass = mix(grass, vec3(0.08, 0.055, 0.03), smoothstep(0.72, 0.95, n2) * 0.6);  // bare soil
          vec3 dirt = mix(vec3(0.16, 0.09, 0.045), vec3(0.26, 0.17, 0.09), vN) * mix(0.78, 1.15, n1 * 0.5 + n4 * 0.5);
          dirt = mix(dirt, vec3(0.33, 0.3, 0.25), smoothstep(0.82, 0.96, n4) * 0.75);     // pebbles
          float strata = sin(vTW.y * 5.5 + n3 * 5.0) * 0.5 + 0.5;
          vec3 rock = mix(vec3(0.11, 0.1, 0.09), vec3(0.2, 0.19, 0.17), vN) * mix(0.65, 1.2, strata * 0.55 + n4 * 0.45);
          rock = mix(rock, vec3(0.13, 0.17, 0.07), smoothstep(0.55, 0.75, n1) * 0.5 * vR); // lichen once restored
          // Regional ground: dry gold south, amber bracken east, grey turf west, snow on the northern heights.
          grass = mix(grass, grass * vec3(2.1, 1.45, 0.8), smoothstep(56.0, 70.0, pw.y + n3 * 8.0) * step(pw.x, 16.0));
          grass = mix(grass, vec3(0.2, 0.115, 0.035) * mix(0.6, 1.5, n1), smoothstep(-14.0, -26.0, pw.y + n3 * 8.0) * smoothstep(18.0, 26.0, pw.x) * 0.75);
          grass = mix(grass, vec3(dot(grass, vec3(0.4))) * vec3(0.85, 1.0, 0.85), smoothstep(-48.0, -60.0, pw.x + n3 * 8.0) * 0.45);
          vec3 live = mix(grass, dirt, path);
          vec3 dead = mix(deadGround, deadPath, path);
          vec3 c = mix(dead, live, vR);
          float rk = smoothstep(0.3, 0.52, vSlope);
          c = mix(c, rock * mix(0.8, 1.0, vR), rk);
          float snow = smoothstep(-48.0, -64.0, pw.y + (n3 - 0.5) * 14.0) * smoothstep(0.5, 0.3, vSlope + n2 * 0.12) * step(pw.x, 100.0);
          c = mix(c, vec3(0.62, 0.7, 0.8) * mix(0.85, 1.1, n1), snow);
          float tH = mix(n2 * 0.6 + n3 * 0.4, strata * 0.7 + n3 * 0.3, rk);
          float tK = mix(0.025, 0.07, rk) * vR + 0.015;
          vec4 diffuseColor = vec4(c, opacity);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = dBump(normal, -vViewPosition, tH, tK);');
    };
    this.terrain = blocks(geo, tmat, 32);
    scene.add(this.terrain);
    // The country beyond: four coarser strips out to the mountains, sharing the same ground shader.
    const W2 = WORLD / 2, FAR = OPEN + 34;
    for (const [x0, z0, x1, z1] of [[-FAR, -FAR, FAR, -W2 + 1], [-FAR, W2 - 1, FAR, FAR], [-FAR, -W2 + 1, -W2 + 1, W2 - 1], [W2 - 1, -W2 + 1, FAR, W2 - 1]]) {
      const w = x1 - x0, l = z1 - z0, g = new THREE.PlaneGeometry(w, l, Math.round(w / 1.5), Math.round(l / 1.5)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const gp = g.attributes.position as THREE.BufferAttribute, n = gp.count, fill = (f: (i: number) => number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i); return new THREE.BufferAttribute(a, 1); };
      for (let i = 0; i < n; i++) { const x = gp.getX(i), z = gp.getZ(i); gp.setY(i, groundHeight(x, z) - (Math.max(Math.abs(x), Math.abs(z)) < W2 ? 0.25 : 0.02)); }
      g.computeVertexNormals();
      const gn = g.attributes.normal as THREE.BufferAttribute;
      g.setAttribute('aR', fill(() => -2)); g.setAttribute('aPath', fill(() => 0)); g.setAttribute('aN', fill((i) => fbm(gp.getX(i) * 0.35, gp.getZ(i) * 0.35))); g.setAttribute('aSlope', fill((i) => 1 - gn.getY(i)));
      scene.add(blocks(g, tmat, 52));
    }

    // River at the bottom of the ravine.
    this.water = new THREE.MeshStandardMaterial({ color: 0x2c6f78, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 });
    this.water.onBeforeCompile = (sh) => {
      useNoise(sh);
      sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vW; uniform float uTime; float wH;\n${NOISE_GLSL}${BUMP_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          // Two layers of ripples sliding downstream, foam threads where they pile up and along the banks.
          float w1 = dFbm(vec2(vW.x * 1.5, vW.y * 0.5 - uTime * 0.9)), w2 = dFbm(vec2(vW.x * 3.1 + 7.0, vW.y * 1.1 - uTime * 1.7));
          wH = w1 * 0.6 + w2 * 0.4;
          float bank = smoothstep(1.5, 2.5, abs(vW.x / ${S.toFixed(2)} - ${RAVINE.cx.toFixed(2)}));
          float foam = smoothstep(0.6 - bank * 0.16, 0.72 - bank * 0.12, wH);
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.7, 1.35, wH), vec3(0.82, 0.94, 0.95), foam * 0.55);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = dBump(normal, -vViewPosition, wH, 0.22);');
    };
    const reach = OPEN + 30, lowLen = reach - FALL.z, highLen = reach + FALL.z;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(RAVINE.half * 2, lowLen).rotateX(-Math.PI / 2), this.water);
    water.position.set(RAVINE.cx, -3.4, FALL.z + lowLen / 2 - 0.3);
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(RAVINE.half * 2, highLen).rotateX(-Math.PI / 2), this.water);
    upper.position.set(RAVINE.cx, FALL.upperWater, FALL.z - highLen / 2 - 0.4);
    scene.add(water, upper);

    // Shared materials.
    const leafTex = leafTexture();
    const leafMat = () => {
      const m = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
      this.leafMats.push(m);
      return m;
    };
    const canopyMat = leafMat(); windify(canopyMat, this.time, 0.02, 4);
    const bushMat = leafMat(); windify(bushMat, this.time, 0.04, 0.3);
    const fernMat = new THREE.MeshLambertMaterial({ map: fernTexture(), alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
    this.leafMats.push(fernMat);
    windify(fernMat, this.time, 0.07, 0.1);
    const barkMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    detailify(barkMat, 'bark'); detailify(rockMat, 'rock');

    // Placement on a jittered grid, never on the trails or in the river.
    const deadA: THREE.Matrix4[] = [], deadB: THREE.Matrix4[] = [];
    const inGrove = (x: number, z: number) => Math.hypot(x - DEAD_GROVE.x, z - DEAD_GROVE.z) < DEAD_GROVE.r;
    const trees: THREE.Matrix4[] = [], bushes: THREE.Matrix4[] = [], ferns: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const put = (list: THREE.Matrix4[], x: number, z: number, s: number, sy = s, sink = 0) => {
      if (list === trees || list === deadA || list === deadB) for (const [lx, lz, lr] of LANDMARK_CLEAR) if (Math.hypot(x - lx, z - lz) < lr) return;
      q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
      list.push(m.compose(pos.set(x, groundHeight(x, z) - sink, z), q, scl.set(s, sy, s)).clone());
    };
    const riverClear = (x: number, pad: number) => Math.abs(x - RAVINE.cx) > RAVINE.half + pad;
    const half = OPEN + 12, IN = WORLD / 2 - 4;
    const keepClear = (x: number, z: number) => CAMPS.some(([a, b]) => Math.hypot(x - a, z - b) < 12) || CHESTS.some(([a, b]) => Math.hypot(x - a, z - b) < 3.5) || [[-78, -14, 14], [-34, 82, 11], [66, -52, 10], [-34, -78, 11], [-30, -56, 5], [-62, 2, 4], [-16, 67, 4], [44, -20, 4]].some(([a, b, r]) => Math.hypot(x - a, z - b) < r);
    for (let x = -half; x < half; x += 3.4)
      for (let z = -half; z < half; z += 3.4) {
        const tx = x + rand(-1.3, 1.3), tz = z + rand(-1.3, 1.3), d = shapeDist(tx, tz);
        // Beyond the old woods the trees gather in groves with open ground between.
        const out = Math.max(Math.abs(tx), Math.abs(tz)) > IN || d > 17;
        if (out && (fbm(tx * 0.034 + 2, tz * 0.034) < (tz > 62 ? 0.6 : 0.5) || Math.random() < 0.35)) continue;
        if (d > 4 && keepClear(tx, tz)) continue;
        if (d > 2.4 && arenaDist(tx, tz) > 4 && !inVista(tx, tz) && riverClear(tx, 1) && Math.random() < 0.9) {
          const s = rand(0.8, 1.25);
          if (inGrove(tx, tz)) put(Math.random() < 0.5 ? deadA : deadB, tx, tz, s, s * rand(0.9, 1.2), 0.1);
          else put(trees, tx, tz, s, s * rand(0.9, 1.3), 0.1);
        }
      }
    for (let i = 0; i < 15000; i++) {
      const x = rand(-half, half), z = rand(-half, half), d = shapeDist(x, z), ad = arenaDist(x, z);
      if (ad < 1.2 || (d > 3 && keepClear(x, z))) continue;
      if (!riverClear(x, 0.3)) continue;
      if (d > 1 && (d < 9 || fbm(x * 0.034 + 2, z * 0.034) > 0.47) && !inGrove(x, z) && !inVista(x, z) && bushes.length < 2300 && Math.random() < 0.45) put(bushes, x, z, rand(0.55, 1.05), rand(0.45, 0.85));
      else if (d > -0.2 && ferns.length < 4000) put(ferns, x, z, rand(0.45, 0.95));
      if (d > 1.3 && rocks.length < 420 && Math.random() < 0.07) { const s = d > 14 ? rand(0.5, 2.8) : rand(0.4, 1.6); if (d > 1.2 + s * 0.6) put(rocks, x, z, s, s, 0.15); }
    }
    // Boulders tumbled at the foot of the waterfall.
    for (let i = 0; i < 9; i++) { const x = RAVINE.cx + rand(-1, 1) * (RAVINE.half + 0.4), z = FALL.z + rand(0.6, 3.5); const s = rand(0.5, 1.2); put(rocks, x, z, s, s, 0.3); }
    // Where the rides toward the cities run out, boulders line the lip of the cliff.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 22; i++) { const t = rand(0, 27), flip = i % 2, s = rand(0.9, 2.2); put(rocks, sx * (flip ? OPEN + 0.9 : OPEN - t), sz * (flip ? OPEN - t : OPEN + 0.9), s, s, 0.2); }
    // A few boulders on the riverbanks.
    for (let i = 0; i < 18; i++) { const z = rand(-half, half), x = RAVINE.cx + (Math.random() < 0.5 ? -1 : 1) * rand(RAVINE.half - 0.6, RAVINE.half + 0.8); if (Math.abs(z) > 3 && arenaDist(x, z) > 1.5) put(rocks, x, z, rand(0.6, 1.5)); }

    // Split by map cell: the camera (and the sun's shadow camera) then skip every cell out of view.
    const CELL = 32;
    const tint = new THREE.Color(), leafTint = (x: number, z: number) => {
      const v = 0.85 + Math.random() * 0.3;
      if (x > 18 && z < -14) return tint.setRGB(2.3 * v, 0.95 * v, 0.35).lerp(new THREE.Color(1, 1, 1), Math.random() * 0.25);
      if (z > 60 && x < 16) return tint.setRGB(1.55 * v, 1.15 * v, 0.6);
      if (z < -50) return tint.setRGB(0.8 * v, 1.0 * v, 1.15 * v);
      if (x < -50) return tint.setRGB(0.85 * v, 0.95 * v, 0.85 * v);
      return tint.setRGB(v, v, v);
    };
    const inst = (g: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean, layer = 0, leafy = false) => {
      const cells = new Map<string, THREE.Matrix4[]>(), group = new THREE.Group();
      for (const mm of list) {
        const key = `${Math.floor(mm.elements[12] / CELL)},${Math.floor(mm.elements[14] / CELL)}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(mm);
      }
      for (const part of cells.values()) {
        const im = new THREE.InstancedMesh(g, mat, part.length);
        part.forEach((mm, i) => { im.setMatrixAt(i, mm); if (leafy) im.setColorAt(i, leafTint(mm.elements[12], mm.elements[14])); });
        im.castShadow = cast;
        im.receiveShadow = true;
        im.layers.set(layer);
        im.computeBoundingSphere();
        group.add(im);
        this.cells.push({ o: im, x: im.boundingSphere!.center.x, z: im.boundingSphere!.center.z, r: im.boundingSphere!.radius, far: layer ? 32 : mat === fernMat || mat === bushMat ? 46 : 999 });
      }
      scene.add(group);
      return group;
    };
    const trunkH = 9;
    const allTrunks = [...trees, ...deadA, ...deadB];
    for (const mm of allTrunks) addTrunk(mm.elements[12], mm.elements[14], 0.32 + 0.32 * Math.hypot(mm.elements[0], mm.elements[2]));
    for (const mm of rocks) { const s = Math.hypot(mm.elements[0], mm.elements[2]); if (s > 0.8) addTrunk(mm.elements[12], mm.elements[14], s * 0.72); }
    const big = rocks.filter((mm) => Math.hypot(mm.elements[0], mm.elements[2]) > 0.9);
    this.trunks = new Float32Array((allTrunks.length + big.length) * 3 + 9);
    big.forEach((mm, i) => this.trunks.set([mm.elements[12], mm.elements[14], Math.hypot(mm.elements[0], mm.elements[2]) * 0.95], (allTrunks.length + i) * 3 + 9));
    this.trunks.set([3.5, 31.7, 2.9, 5, 34, 4], allTrunks.length * 3 + 3); // the cave mouth's hillside
    this.trunks.set([0, 0, ROOT_R - 0.6], allTrunks.length * 3); // the Ancient Tree
    allTrunks.forEach((mm, i) => this.trunks.set([mm.elements[12], mm.elements[14], (i < trees.length ? 1.1 : 0.8) * Math.hypot(mm.elements[0], mm.elements[2])], i * 3));
    const trunkGeo = trunkGeometry(trunkH);
    inst(trunkGeo, barkMat, trees, false);
    const canopy = foliage(new THREE.Vector3(0.3, trunkH * 0.95, 0), new THREE.Vector3(3.4, 2.4, 3.4), 46, [2, 3]);
    foliage(new THREE.Vector3(-0.8, trunkH * 0.72, 0.6), new THREE.Vector3(1.8, 1.2, 1.8), 14, [1.4, 2.1], canopy);
    inst(build(canopy), canopyMat, trees, false, 0, true);

    // Shadows: only trees near the play area cast them, through a light proxy (few big leaf cards)
    // on layer 1, which only the sun's shadow camera renders. Full canopies in the shadow pass cost ~6x fps.
    const sun = scene.parent!.children.find((o): o is THREE.DirectionalLight => (o as THREE.DirectionalLight).isDirectionalLight);
    if (sun) {
      sun.shadow.camera.layers.enable(1);
      const near = trees.filter((mm) => {
        const x = mm.elements[12], z = mm.elements[14];
        return Math.max(Math.abs(x), Math.abs(z)) < OPEN + 4;
      });
      const proxyCanopy = build(foliage(new THREE.Vector3(0.3, trunkH * 0.92, 0), new THREE.Vector3(3.2, 2.2, 3.2), 12, [3, 4]));
      for (const [g, mat] of [[trunkGeo, barkMat], [proxyCanopy, canopyMat]] as const) inst(g, mat, near, true, 1);
    }

    // Dead grove: two gnarled tree shapes; leaf clusters at the twig tips grow back with the west restore.
    const deadBark = new THREE.MeshLambertMaterial({ vertexColors: true });
    detailify(deadBark, 'bark');
    const growMat = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
    this.leafMats.push(growMat);
    growMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrow = this.grow; sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aC; uniform float uGrow; uniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed = aC + (transformed - aC) * uGrow;
          transformed.x += sin(uTime * 1.3 + aC.x + position.y) * 0.05 * uGrow;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const nearPlay = (mm: THREE.Matrix4) => Math.abs(mm.elements[12]) < 40 && shapeDist(mm.elements[12], mm.elements[14]) < 9;
    for (const [list, seed] of [[deadA, 0.3], [deadB, 2.7]] as const) {
      if (!list.length) continue;
      const { geo, tips } = deadTree(seed);
      inst(geo, deadBark, list, false);
      if (sun) inst(geo, deadBark, list.filter(nearPlay), true, 1);
      const lb = builder(), cen: number[] = [];
      for (const tip of tips) {
        const before = lb.pos.length / 3;
        foliage(tip, new THREE.Vector3(0.9, 0.6, 0.9), 7, [0.8, 1.2], lb);
        for (let i = before; i < lb.pos.length / 3; i++) cen.push(tip.x, tip.y, tip.z);
      }
      const lg = build(lb);
      lg.setAttribute('aC', new THREE.Float32BufferAttribute(cen, 3));
      const leaves = inst(lg, growMat, list, false);
      leaves.visible = false;
      this.groveLeaves.push(leaves);
    }
    const wx = -26, wz = 0;
    map.tiles.forEach((t, i) => { if (Math.hypot(t.x - wx, t.z - wz) < 12) this.westTiles.push(i); });
    inst(build(foliage(new THREE.Vector3(0, 0.75, 0), new THREE.Vector3(1.1, 0.8, 1.1), 20, [0.9, 1.3])), bushMat, bushes, false, 0, true);
    inst(fernGeometry(), fernMat, ferns, false);
    inst(rockGeometry(), rockMat, rocks, true);
  }

  /** Shortest camera distance along (dx, dz) from the focus before a trunk blocks the view. */
  cameraLimit(fx: number, fz: number, dx: number, dz: number, dist: number) {
    fx /= S; fz /= S; dist /= S; // world metres in, plan units inside
    const tr = this.trunks;
    for (let i = 0; i < tr.length; i += 3) {
      const ox = tr[i] - fx, oz = tr[i + 1] - fz;
      const along = ox * dx + oz * dz;
      if (along <= 0 || along > dist + tr[i + 2] + 0.2) continue;
      const side = Math.abs(ox * dz - oz * dx);
      if (side < tr[i + 2] + 0.22) dist = Math.min(dist, along - tr[i + 2] - 0.22);
    }
    for (const p of PROPS) { // pillars, Seedstones, columns
      const ox = p.x - fx, oz = p.z - fz, along = ox * dx + oz * dz;
      if (along > 0.4 && along < dist + p.r && Math.abs(ox * dz - oz * dx) < p.r + 0.28) dist = Math.min(dist, along - p.r - 0.14);
    }

    return Math.max(1.4, dist * S);
  }

  /** (x, z): the player; cells past the haze (`far`) are skipped. */
  update(t: number, k: number, px: number, pz: number, far: number) {
    px /= S; pz /= S; far /= S;
    for (const c of this.cells) { const d = Math.hypot(c.x - px, c.z - pz) - c.r; c.o.visible = d < Math.min(far, c.far); }
    this.time.value = t;
    this.global.value = k;
    const a = this.terrainR.array as Float32Array, tiles = this.map.tiles, vt = this.vtxTile;
    let dirty = false;
    for (let i = 0; i < a.length; i++) {
      const v = vt[i] === -2 ? -2 : vt[i] < 0 ? -1 : tiles[vt[i]].shown;
      if (a[i] !== v) { a[i] = v; dirty = true; }
    }
    if (dirty) this.terrainR.needsUpdate = true;
    for (const m of this.leafMats) m.color.copy(this.blightLeaf).lerp(this.white, Math.max(k, 0.6));
    let w = 0;
    for (const i of this.westTiles) w += tiles[i].shown;
    this.westK = this.westTiles.length ? w / this.westTiles.length : k;
    this.grow.value = THREE.MathUtils.smoothstep(this.westK, 0.15, 0.85);
    for (const l of this.groveLeaves) l.visible = this.grow.value > 0.01;
    this.water.color.copy(this.waterDead).lerp(this.waterLive, k);
  }
}
