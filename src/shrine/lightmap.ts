import * as THREE from 'three';

/**
 * Baked light for the places that never change. Every static mesh gets a second set of texture coordinates (uv1) into
 * one 2048 px atlas per place: the ground takes the first quarter as seen from above, each building a strip of four
 * walls and a roof. The light itself (soft sun, sky with its occlusion, lamps) is baked by tools in lightbake.ts and
 * kept in public/bake. With it, static things cast no real-time shadow and cost no light at all: one texture read.
 */
export const ATLAS = 2048;
const GROUND = 1024, CELL_W = 204, CELL_H = 100, WALL = 40, ROOF = 44, PAD = 1.5;
/** Brightest light the map can hold; its colours are stored as a share of this. */
export const RANGE = 2;

/** A building as a box: plan place, size, turn, and height (found while unwrapping). */
export interface Chart { x: number; z: number; w: number; d: number; yaw: number; h: number }
export const chart = (x: number, z: number, w: number, d: number, yaw = 0): Chart => ({ x, z, w, d, yaw, h: 0 });

const cell = (i: number): [number, number] => (i < 50 ? [GROUND + (i % 5) * CELL_W, Math.floor(i / 5) * CELL_H] : [((i - 50) % 10) * CELL_W, GROUND + Math.floor((i - 50) / 10) * CELL_H]);
export const MAX_CHARTS = 150;
/** Atlas place (0..1) of a wall (side 0 +z, 1 +x, 2 -z, 3 -x) at `a` along and `b` up, both 0..1; side 4 is the roof. */
export function wallUv(i: number, side: number, a: number, b: number, out: [number, number]) {
  const [x, y] = cell(i), w = side === 4 ? ROOF : WALL, c = (v: number) => Math.min(1, Math.max(0, v));
  out[0] = (x + side * WALL + PAD + c(a) * (w - 2 * PAD)) / ATLAS; out[1] = (y + PAD + c(b) * (CELL_H - 2 * PAD)) / ATLAS;
  return out;
}
/** Atlas place of a spot on the ground; `E` is half the width covered. */
export const groundUv = (x: number, z: number, E: number, out: [number, number]) => { const k = GROUND / ATLAS / (2 * E), m = 0.5 / ATLAS, t = GROUND / ATLAS - m; out[0] = Math.min(t, Math.max(m, (x + E) * k)); out[1] = Math.min(t, Math.max(m, (z + E) * k)); return out; };

/** Writes uv1 for static geometry already in the land's own space. Faces on or against a building take its strip, the rest the ground beneath them. */
export function unwrap(geos: THREE.BufferGeometry[], charts: Chart[], E: number) {
  const C = 8, bins = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / C) * 4096 + Math.floor(z / C), uv: [number, number] = [0, 0];
  charts.forEach((c, i) => { const e = Math.hypot(c.w, c.d) / 2 + 1.4; for (let a = Math.floor((c.x - e) / C); a <= Math.floor((c.x + e) / C); a++) for (let b = Math.floor((c.z - e) / C); b <= Math.floor((c.z + e) / C); b++) { const k = a * 4096 + b, l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); } });
  const at = (x: number, z: number) => {
    let best = -1, low = 1;
    for (const i of bins.get(key(x, z)) ?? []) { const c = charts[i], n = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z, d = Math.max(Math.abs(dx * k - dz * n) - c.w / 2, Math.abs(dx * n + dz * k) - c.d / 2); if (d < low) { low = d; best = i; } }
    return best;
  };
  const owner = geos.map((g) => { const p = g.attributes.position.array, o = new Int16Array(p.length / 9); for (let t = 0; t < o.length; t++) { const q = t * 9, i = (o[t] = at((p[q] + p[q + 3] + p[q + 6]) / 3, (p[q + 2] + p[q + 5] + p[q + 8]) / 3)); if (i >= 0) charts[i].h = Math.max(charts[i].h, Math.min(60, p[q + 1], p[q + 4], p[q + 7]) + 0.5); } return o; });
  geos.forEach((g, gi) => {
    const p = g.attributes.position.array, o = owner[gi], out = new Float32Array((p.length / 3) * 2);
    for (let t = 0; t < o.length; t++) {
      const q = t * 9, i = o[t], ux = p[q + 3] - p[q], uy = p[q + 4] - p[q + 1], uz = p[q + 5] - p[q + 2], vx = p[q + 6] - p[q], vy = p[q + 7] - p[q + 1], vz = p[q + 8] - p[q + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1, flat = Math.abs(ny / nl) > 0.75, c = i >= 0 ? charts[i] : null, low = Math.max(p[q + 1], p[q + 4], p[q + 7]) < 0.45;
      const n = c ? Math.sin(c.yaw) : 0, k = c ? Math.cos(c.yaw) : 1, lx = nx * k - nz * n, lz = nx * n + nz * k, side = !c || (flat && low) ? -1 : flat ? 4 : Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 3) : lz > 0 ? 0 : 2;
      // Posts and other slim things read the ground a step outside themselves: the spot beneath them is in their own shade.
      const ox = low && flat ? 0 : flat ? -0.8 : (nx / nl) * 0.8, oz = low && flat ? 0 : flat ? 0.6 : (nz / nl) * 0.8;
      for (let v = 0; v < 3; v++) {
        const x = p[q + v * 3], y = p[q + v * 3 + 1], z = p[q + v * 3 + 2];
        if (side < 0 || !c) groundUv(x + ox, z + oz, E, uv);
        else { const dx = x - c.x, dz = z - c.z, a = (dx * k - dz * n) / c.w + 0.5, b = (dx * n + dz * k) / c.d + 0.5; if (side === 4) wallUv(i, 4, a, b, uv); else wallUv(i, side, side % 2 ? b : a, y / c.h, uv); }
        const w = (t * 3 + v) * 2; out[w] = uv[0]; out[w + 1] = uv[1];
      }
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(out, 2));
  });
}
/** Ground and roads: seen straight from above. */
export function unwrapFlat(g: THREE.BufferGeometry, E: number) {
  const p = g.attributes.position, out = new Float32Array(p.count * 2), uv: [number, number] = [0, 0];
  for (let i = 0; i < p.count; i++) { groundUv(p.getX(i), p.getZ(i), E, uv); out[i * 2] = uv[0]; out[i * 2 + 1] = uv[1]; }
  g.setAttribute('uv1', new THREE.BufferAttribute(out, 2));
}

const done = new WeakSet<THREE.Material>();
/** Lights a Lambert material from the atlas alone; only moving things still shade it. `world`: instanced, so each copy
 *  reads the ground where it stands (`scale` turns metres into plan units). */
export function bakeLit(mat: THREE.Material, tex: THREE.Texture, world?: { E: number; scale: number }) {
  const m = mat as THREE.MeshLambertMaterial;
  if (done.has(m) || !m.isMeshLambertMaterial) return;
  done.add(m);
  m.lightMap = tex; m.lightMapIntensity = RANGE * Math.PI;
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.call(m);
  m.customProgramCacheKey = () => `${key}|baked${world ? world.E : ''}`;
  m.onBeforeCompile = (sh, r) => {
    before(sh, r);
    if (world) { const k = GROUND / ATLAS / (2 * world.E); sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 lw = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
        #endif
        vLightMapUv = (lw.xz + ${world.E.toFixed(2)}) * ${k.toFixed(8)}; }`); }
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', '#undef RE_Direct\n#include <lights_fragment_begin>\nirradiance = vec3(0.0);').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        if (receiveShadow) { DirectionalLightShadow ds = directionalLightShadows[0]; irradiance *= mix(0.5, 1.0, getShadow(directionalShadowMap[0], ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, vDirectionalShadowCoord[0])); }
      #endif`);
  };
  m.needsUpdate = true;
}

const maps = new Map<string, THREE.Texture>(), PLACES = ['old', 'mere', 'fire', 'ice', 'village'];
/** Set while baking, so places are built the plain way. */
export const BAKING = { on: false };
/** Fetches every place's light a little after the start; a place entered before its map has arrived is lit in real time. */
export function loadLightmaps() {
  for (const id of PLACES) new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}bake/${id}.webp`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; maps.set(id, t); }, undefined, () => {});
}
export const lightmapOf = (id: string) => (BAKING.on ? null : maps.get(id) ?? null);
