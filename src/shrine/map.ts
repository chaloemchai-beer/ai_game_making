import * as THREE from 'three';
import { buildVineGate } from './blighted';
import { stoneMaterial, stoneGeometry, barkMaterial, leafMaterial, shrubGeometry } from './forest';

/**
 * The land is laid out in plan units and drawn inside one group scaled by S, so every clearing, road, tree and building
 * keeps its proportions while standing at a believable size beside Wren (1.7 m). Builders work in plan units; anything
 * that deals with actors uses world metres. Convert with `groundY`, `plan` and `W`.
 */
export const S = 1.6;
export const W = (p: { x: number; z: number }) => ({ x: p.x * S, z: p.z * S });
/** Ground height in world metres. */
export const groundY = (x: number, z: number) => groundHeight(x / S, z / S) * S;
export const TILE = 1;
const BLIGHT = new THREE.Color(0x4b4552);
const GREEN = new THREE.Color(0x62c24a);

export type Shape = { k: 'c'; x: number; z: number; r: number } | { k: 'r'; x0: number; z0: number; x1: number; z1: number };
const circle = (x: number, z: number, r: number): Shape => ({ k: 'c', x, z, r });
const rect = (x0: number, z0: number, x1: number, z1: number): Shape => ({ k: 'r', x0, z0, x1, z1 });
const inside = (s: Shape, x: number, z: number) =>
  s.k === 'c' ? (x - s.x) ** 2 + (z - s.z) ** 2 <= s.r * s.r : x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1;

export const SPOTS = {
  start: { x: 0, z: 25 }, west: { x: -25, z: 0 }, north: { x: 0, z: -25 }, east: { x: 25, z: 0 },
  block: { x: 7, z: 6 }, plate: { x: 11.6, z: 0 },
};
/** Chasm between the hub and the east island. The bridge spans it once the plate is pressed. */
export const GAP = { x0: 12.6, x1: 18, z0: -1.8, z1: 1.8 };

// Hub with the Ancient Tree, start platform (south) and three beacon islands joined by paths.
// Combat arenas: open clearings where monsters wait, kept free of trees, rocks and bushes.
export const ARENAS = [
  { x: -2.5, z: 0, r: 15 },  // hub: wide ring around the smoke; east edge stops at the ravine (x 12.5)
  { x: -26, z: 0, r: 10 },   // west
  { x: 0, z: -26, r: 11 },   // north, Thorn Husk
  { x: 27, z: 0, r: 9.5 },   // east (stops short of the ravine)
  { x: -26, z: 25, r: 5.5 }, // old town crossroads
  { x: -26, z: 48, r: 8.5 }, // old town plaza
];

/**
 * Old town: ruins of the world before the Blight, southwest of the start. A main street runs west
 * from the start clearing, crossed by a north-south street; buildings stand on the blocks between.
 */
export const OLD_TOWN = {
  center: { x: -26, z: 25 },
  relic: { x: -26, z: 14.6 },
  /** Building footprints [cx, cz, width (x), depth (z), floors]. Kept off the streets. */
  buildings: [
    [-34, 16.6, 6, 6.2, 5], [-21.2, 16.4, 4.6, 5.6, 6], [-16, 17.4, 4.6, 5, 3],
    [-34.6, 33.4, 5.2, 6, 4], [-20.4, 33.2, 5.6, 5.4, 5], [-14.6, 32.6, 3.6, 4.4, 2],
    // South: around the plaza and along the old highway.
    [-38.6, 47.5, 5, 6, 4, 1], [-15, 41.5, 5, 4.4, 5, 1], [-20, 55, 6, 5, 3, -1], [-33, 56, 5, 4.6, 2, -1],
  ] as [number, number, number, number, number, number?][],
  /** Kept clear of trees but not built on: under the highway overpass. */
  clear: [[-9, 50, 5, 18]] as [number, number, number, number][],
  /** Overpass across the highway: deck along z at x, from z0 to z1, broken south end collapsed. */
  overpass: { x: -9, z0: 42, z1: 53.5, y: 5.2 },
  /** Wrecks parked on the streets (oriented boxes): [cx, cz, length, width, yaw]. Vehicles are real metres / S. Not walkable. */
  wrecks: [
    [-18.6, 27.2, 10.6 / S, 2.6 / S, 0.1], // the bus
    [-33.2, 22.7, 4.4 / S, 1.9 / S, -0.45], // a car
    [-24.4, 34.6, 4.3 / S, 1.9 / S, 1.35],  // a car on the south street
    [-26, 48, 3.4, 3.4, 0.785],     // the plaza fountain
    [-17.5, 47, 4.4 / S, 1.9 / S, 0.25],    // a car on the highway
    [-29.8, 48.7, 4.6 / S, 2 / S, -0.6],  // a van at the plaza edge
  ] as [number, number, number, number, number][],
};
/** True inside a building lot (grown by `pad`), so the forest keeps out of the town. */
export function inRuins(x: number, z: number, pad = 0) {
  for (const [cx, cz, w, d] of OLD_TOWN.buildings) if (Math.abs(x - cx) < w / 2 + pad && Math.abs(z - cz) < d / 2 + pad) return true;
  for (const [cx, cz, w, d] of OLD_TOWN.clear) if (Math.abs(x - cx) < w / 2 + pad && Math.abs(z - cz) < d / 2 + pad) return true;
  return false;
}
/** Circles kept free of trees for the far landmarks (landmarks.ts): [x, z, radius]. */
export const LANDMARK_CLEAR: [number, number, number][] = [
  [-15, -33, 5], [-11.5, -40, 4.5], [-18, -26, 4], [7.5, -40.5, 4.5], [10.5, -37.5, 4],
  [41, 0, 5], [41, 6, 5], [41, -6, 5], [-42, -8, 8.5], [-43.5, 25, 8.5], [-9, 31, 5],
];
/** Inside a standing building (keeps the camera out of the walls). */
export const inBuilding = (x: number, z: number, pad: number) => x < -5 && z > 11 && OLD_TOWN.buildings.some(([cx, cz, w, d]) => Math.abs(x - cx) < w / 2 + pad && Math.abs(z - cz) < d / 2 + pad);
/** Round colliders for things taller than the waist: the Ancient Tree, pillars, beacons, Seedstones. Grass, pebbles,
 *  rubble and low roots have none, so Wren walks straight through them. */
export const ROOT_R = 3.5;
export const PROPS: { x: number; z: number; r: number }[] = [
  { x: 0, z: 0, r: ROOT_R },
  ...Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + (i * Math.PI) / 4; return { x: Math.cos(a) * 11, z: Math.sin(a) * 11, r: 0.75 }; }),
  { x: -2.7, z: 15, r: 0.8 }, { x: 2.7, z: 15, r: 0.8 }, // the vine gate's pillars
  // Mirrormere: the Heart's basin, the rotunda's columns, the gate and the bells' posts.
  { x: 39.5, z: 35, r: 2.7 }, ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return { x: 39.5 + Math.cos(a) * 5.2, z: 35 + Math.sin(a) * 5.2, r: 0.75 }; }),
  { x: 32.3, z: 16.2, r: 0.8 }, { x: 37.3, z: 16.2, r: 0.8 }, { x: 23.7, z: 38, r: 0.9 }, { x: 52.9, z: 31, r: 0.9 }, { x: 41, z: 51, r: 0.9 },
  // Far landmarks and cliffs met off the trails.
  { x: -9, z: 31, r: 1.7 }, { x: -31.5, z: -18.5, r: 2.7 }, { x: -42, z: -8, r: 4.6 }, { x: 4.6, z: 33.6, r: 4.4 }, { x: -15, z: -33, r: 2.2 }, { x: -11.5, z: -40, r: 1.6 }, { x: -18, z: -26, r: 1.4 }, { x: 7.5, z: -40.5, r: 1.9 },
  { x: 41, z: 8, r: 1.3 }, { x: 41, z: -8, r: 1.3 }, { x: -43.5, z: 25, r: 4.9 }, { x: -26, z: -27.5, r: 2.6 },
  { x: SPOTS.west.x, z: SPOTS.west.z, r: 1 }, { x: SPOTS.north.x, z: SPOTS.north.z, r: 1 }, { x: SPOTS.east.x, z: SPOTS.east.z, r: 1 },
];
/** The playable country is a square this far each way from the Ancient Tree; mountains close it off. */
export const OPEN = 96;
/** Blight camps: [x, z, slimes, spitters]. */
export const CAMPS: [number, number, number, number][] = [
  [-66, 30, 4, 1], [-72, -44, 4, 2], [-14, -62, 4, 1], [-58, -80, 3, 2], [-6, 74, 4, 1], [-62, 74, 5, 1], [50, -30, 4, 2], [80, -72, 4, 2], [82, 2, 5, 2],
];
/** Chests: [x, z, shards, has a tonic, guarding camp or -1]. */
export const CHESTS: [number, number, number, number, number][] = [
  [-66, 35.5, 6, 1, 0], [-72, -49.5, 8, 0, 1], [-14, -67.5, 6, 1, 2], [-58, -85.5, 8, 0, 3], [-6, 79.5, 6, 1, 4], [-62, 79.5, 8, 1, 5], [50, -35.5, 8, 1, 6], [80, -77.5, 10, 0, 7], [82, 7.5, 10, 1, 8],
  [-78, -9.5, 4, 1, -1], [-40, 82, 4, 0, -1], [61, -47, 4, 1, -1], [-28, -70, 4, 0, -1], [-88, 88, 6, 1, -1], [88, -90, 6, 1, -1], [-90, -90, 6, 0, -1], [-50, 52, 3, 0, -1], [40, -12, 3, 1, -1],
];
/** Tree trunks and boulders, binned for quick lookup. Filled by the forest. */
const BIN = 4, bins = new Map<number, number[]>();
const binKey = (x: number, z: number) => Math.floor(x / BIN) * 4096 + Math.floor(z / BIN);
export function addTrunk(x: number, z: number, r: number) { const k = binKey(x, z), b = bins.get(k); if (b) b.push(x, z, r); else bins.set(k, [x, z, r]); }
function trunkDist(x: number, z: number) {
  let d = 4;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const b = bins.get(binKey(x + i * BIN, z + j * BIN));
    if (b) for (let k = 0; k < b.length; k += 3) d = Math.min(d, Math.hypot(x - b[k], z - b[k + 1]) - b[k + 2]);
  }
  return d;
}
/** Body radius already counted into the box colliders below. */
const BODY = 0.35 / S;
const boxDist = (u: number, v: number, hu: number, hv: number) => {
  const a = Math.abs(u) - hu, b = Math.abs(v) - hv;
  return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
};
/** Distance to the nearest solid object (negative inside one). */
function solidDist(x: number, z: number) {
  let d = Infinity;
  for (const p of PROPS) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r);
  if (x > -5 || z < 11) return d; // the rest stands in the old town
  for (const [cx, cz, len, wid, yaw] of OLD_TOWN.wrecks) {
    const dx = x - cx, dz = z - cz, c = Math.cos(yaw), s = Math.sin(yaw);
    d = Math.min(d, boxDist(dx * c - dz * s, dx * s + dz * c, len / 2, wid / 2) - BODY);
  }
  for (const [cx, cz, w, dp] of OLD_TOWN.buildings) d = Math.min(d, boxDist(x - cx, z - cz, w / 2, dp / 2) - BODY);
  return d;
}
/** Mirrormere, the water realm southeast of Riverbend: a lake crossed by causeways. */
export const LAKE = { x: 39.5, z: 35, r: 19.5 };
export const MERE: Shape[] = [
  rect(33, 6, 36.6, 19), // the forest path down from Riverbend
  circle(34.8, 19.5, 3.9), rect(33, 19.5, 36.6, 31), circle(LAKE.x, LAKE.z, 8.4),
  rect(28, 36.3, 33, 39.7), circle(26, 38, 4.4), rect(46, 29.3, 49, 32.7), circle(50.6, 31, 4.2), rect(39.3, 42, 42.7, 47), circle(41, 48.8, 4.4),
];
/** The three Tide Bells: [x, z, facing]. */
export const MERE_BELLS: [number, number, number][] = [[23.7, 38, Math.PI / 2], [52.9, 31, -Math.PI / 2], [41, 51, Math.PI]];
const lakeDist = (x: number, z: number) => Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r;
const SHAPES: Shape[] = [
  ...MERE,
  ...ARENAS.map((a) => circle(a.x, a.z, a.r)),
  circle(0, 25, 6.5), rect(-2.2, 10, 2.2, 19.5),
  circle(-25, 0, 7.5), rect(-19, -2.2, -10, 2.2),
  circle(0, -25, 7.5), rect(-2.2, -19, 2.2, -10),
  rect(10, -2.6, 13, 2.6), circle(25, 0, 7.5),
  // Old town: road from the start clearing, main street, cross street.
  rect(-14, 23.3, -5, 26.7), rect(-38, 21, -12.5, 29), rect(-28.5, 12.6, -23.5, 41),
  // South: plaza, old highway east to a road back up to the start clearing.
  rect(-34, 46, -5, 50), rect(-7, 29, -3, 50),
  // Northwest: an overgrown trail from the west beacon up to the ruined Mossbrook gate.
  rect(-27.6, -24, -24.4, -9.5), circle(-26, -22.4, 3.2),
];
/** Distance from an arena's rim (negative inside). Clutter stays out past `pad`. */
export function arenaDist(x: number, z: number) {
  let d = Infinity;
  for (const a of ARENAS) d = Math.min(d, Math.hypot(x - a.x, z - a.z) - a.r);
  return d;
}

const exact = (s: Shape, x: number, z: number) => {
  if (s.k === 'c') return Math.hypot(x - s.x, z - s.z) - s.r;
  const a = Math.max(s.x0 - x, x - s.x1), b = Math.max(s.z0 - z, z - s.z1);
  return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
};
/** Shapes that can be nearest anywhere in an 8 m cell, worked out once per cell. */
const CELL8 = 8, nearShapes = new Map<number, Shape[]>();
function shapesNear(x: number, z: number) {
  const i = Math.floor(x / CELL8), j = Math.floor(z / CELL8), k = i * 4096 + j;
  let l = nearShapes.get(k);
  if (!l) {
    const cx = (i + 0.5) * CELL8, cz = (j + 0.5) * CELL8, ds = SHAPES.map((s) => exact(s, cx, cz)), m = Math.min(...ds) + CELL8 * 1.42 + 1.7;
    l = SHAPES.filter((_, n) => ds[n] <= m);
    nearShapes.set(k, l);
  }
  return l;
}
/** Signed distance to the trails and clearings (negative inside). */
export function shapeDist(x: number, z: number) {
  let d = Infinity;
  for (const s of shapesNear(x, z)) {
    if (s.k === 'c') d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r);
    else {
      const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1);
      d = Math.min(d, dx || dz ? Math.hypot(dx, dz) : Math.max(s.x0 - x, x - s.x1, s.z0 - z, z - s.z1));
    }
  }
  return d;
}

/** Walkable margin past the trail edge, up to the bushes and well short of the trunks. */
const SHOULDER = 1.2;
/** Like shapeDist, but neighbouring shapes melt together so the corners between them are rounded. */
function softDist(x: number, z: number) {
  const K = 1.6;
  let d = 1e3;
  for (const s of shapesNear(x, z)) {
    const e = s.k === 'c' ? Math.hypot(x - s.x, z - s.z) - s.r
      : boxDist(x - (s.x0 + s.x1) / 2, z - (s.z0 + s.z1) / 2, (s.x1 - s.x0) / 2, (s.z1 - s.z0) / 2);
    const h = Math.max(0, K - Math.abs(d - e)) / K;
    d = Math.min(d, e) - h * h * K * 0.25;
  }
  return d;
}
/** Signed distance to where actors may stand: the whole country, less the gorge, the lake, the falls' cliffs and anything solid. */
export function walkDist(x: number, z: number, bridge: boolean) {
  const dx = Math.abs(x - RAVINE.cx), ld = lakeDist(x, z);
  let d = Math.max(Math.abs(x) - OPEN, Math.abs(z) - OPEN, RAVINE.half - dx, Math.min(8.2 - dx, FALL.z + 1.6 - z), 0.3 - ld);
  if (ld < 12) { const a = Math.atan2(z - LAKE.z, x - LAKE.x); if ((a < -1.6 ? a + 6.2832 : a) > -1.1 && a > -1.1 || a < -3.0) d = Math.max(d, 10.5 - ld); }
  d = Math.min(d, shapeDist(x, z));
  if (bridge) d = Math.min(d, boxDist(x - (GAP.x0 + GAP.x1) / 2, z - (GAP.z0 + GAP.z1) / 2, (GAP.x1 - GAP.x0) / 2 + 0.5, (GAP.z1 - GAP.z0) / 2));
  return Math.max(d, -solidDist(x, z), -trunkDist(x, z));
}
/** The trails and clearings only (level ground): guardians keep to these. */
export function trailDist(x: number, z: number, bridge: boolean) {
  const dx = Math.abs(x - RAVINE.cx);
  // No shoulder under the waterfall cliff.
  const k = Math.min(1, Math.max(0, (z - FALL.z - 1.5) / 3, dx - 7.5), Math.max(0, lakeDist(x, z) / 2));
  let d = shapeDist(x, z);
  if (k > 0) d = Math.min(d, Math.max(softDist(x, z) - SHOULDER * k, RAVINE.half - dx));
  if (bridge) d = Math.min(d, boxDist(x - (GAP.x0 + GAP.x1) / 2, z - (GAP.z0 + GAP.z1) / 2, (GAP.x1 - GAP.x0) / 2 + 0.5, (GAP.z1 - GAP.z0) / 2));
  return Math.max(d, -solidDist(x, z));
}

/** River ravine between the hub and the east beacon (crossed by the bridge). */
export const RAVINE = { cx: 15.1, half: 2.6 };
export const inRavine = (x: number, z: number) => Math.abs(x - RAVINE.cx) < RAVINE.half && shapeDist(x, z) > 0;
export const inLake = (x: number, z: number) => lakeDist(x, z) < 0 && shapeDist(x, z) > 0;
export { lakeDist };

const hash = (x: number, y: number) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
export function noise2(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number) => noise2(x, y) * 0.5 + noise2(x * 2.1, y * 2.1) * 0.3 + noise2(x * 4.3, y * 4.3) * 0.2;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Ground height: flat trails and clearings, rolling forest hills around them, a ravine to the east. */
/** Dead, twisted grove around the west beacon (leaves regrow once that area is restored). */
export const DEAD_GROVE = { x: -34, z: 0, r: 24 };
/** Waterfall: the ravine ends at a rock plateau north of here; the river drops off its edge. */
export const FALL = { z: -24, top: 7.5, upperWater: 6.9 };
/** View corridor north of the north arena: no trees, so the far mountains open up behind the beacon. */
export const inVista = (x: number, z: number) => z < -35 && Math.abs(x + 2) < 4 + (-35 - z) * 0.75;

const levels = new Map<number, number>();
function campLevel(x: number, z: number) {
  const k = x * 1000 + z;
  let v = levels.get(k);
  if (v === undefined) { levels.set(k, 3); v = 2.5 + (fbm(x * 0.021 + 7, z * 0.021) - 0.42) * 13 + sstep(-46, -84, z) * 6; levels.set(k, v); }
  return v;
}
export function groundHeight(x: number, z: number) {
  const raw = shapeDist(x, z);
  if (raw <= 0) return 0;
  const far = sstep(10, 42, raw), edge = sstep(OPEN - 8, OPEN + 14, Math.max(Math.abs(x), Math.abs(z)));
  const d = Math.max(0, raw - SHOULDER - 0.1), north = sstep(-46, -84, z); // the shoulder is level, hills start past it
  const dx = Math.abs(x - RAVINE.cx);
  const plateau = sstep(FALL.z + 0.5, FALL.z - 1.5, z) * sstep(7.5, 3.5, dx) * FALL.top;
  let h = Math.max(plateau, sstep(0, 12, d) * 3.5 + (fbm(x * 0.09, z * 0.09) - 0.5) * 3 * sstep(0, 6, d) + far * ((fbm(x * 0.021 + 7, z * 0.021) - 0.42) * (15 + north * 16) + north * 5) + edge * (20 + fbm(x * 0.05, z * 0.05) * 18));
  // The vista corridor sinks to a low meadow so the view runs out to the mountains.
  const vw = 4 + Math.max(0, -35 - z) * 0.75;
  const vista = sstep(-33, -38, z) * sstep(vw + 4, vw - 1, Math.abs(x + 2)) * sstep(0, 3, d);
  h += (-0.6 + (fbm(x * 0.2, z * 0.2) - 0.5) * 0.6 - h) * vista;
  // The old town sits on a flat terrace (its blocks stay level; hills rise again past its edge).
  const tx = Math.max(-42 - x, 0, x + (z > 30 ? 1 : 10)), tz = Math.max(11 - z, 0, z - 58.5);
  h *= 1 - sstep(5, 0.5, Math.hypot(tx, tz)) * 0.94;
  for (const [cx, cz] of CAMPS) { const c = Math.hypot(x - cx, z - cz); if (c < 16) h += (campLevel(cx, cz) - h) * sstep(16, 9, c); } // camps sit on levelled ground
  // Mirrormere's bed drops away from the causeways; its shore is level.
  const ld = lakeDist(x, z);
  if (ld < 5) h += (-0.12 - 2.6 * sstep(0.05, 0.9, raw) * sstep(0.6, -1.2, ld) - h) * sstep(5, 1, ld);
  const rv = sstep(RAVINE.half + 0.2, RAVINE.half - 1.2, dx);
  const bed = -4.5 + (FALL.top - 1.2 + 4.5) * sstep(FALL.z + 0.3, FALL.z - 0.6, z);
  return h + (bed - h) * rv;
}

/** 0..1 dirt amount: worn trails along the paths, dirt patches in clearings. */
export function pathAmount(x: number, z: number) {
  if (lakeDist(x, z) < 0.5) return 1; // paved
  let p = 0;
  for (const s of SHAPES) {
    if (s.k !== 'r') continue;
    const along = s.x1 - s.x0 > s.z1 - s.z0;
    const inLen = along ? x >= s.x0 - 1 && x <= s.x1 + 1 : z >= s.z0 - 1 && z <= s.z1 + 1;
    if (!inLen) continue;
    const off = along ? Math.abs(z - (s.z0 + s.z1) / 2) : Math.abs(x - (s.x0 + s.x1) / 2);
    p = Math.max(p, sstep(1.5, 0.5, off + (noise2(x * 0.7, z * 0.7) - 0.5) * 0.8));
  }
  if (shapeDist(x, z) < 0) p = Math.max(p, sstep(0.6, 0.78, fbm(x * 0.18 + 3, z * 0.18)));
  return p;
}

export interface Tile { x: number; z: number; health: number; shown: number; jitter: number; sprout: Sprout | null }
interface Sprout { x: number; y: number; z: number; rot: number; size: number; age: number; dying: boolean; kind: number; tile: Tile }

const easeOutBack = (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);

/** A small stand of wildflowers: three stems with five-petalled heads. Petals take the instance colour. */
function flowerGeometry() {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const tri = (a: number[], c: [number, number, number]) => { pos.push(...a); for (let i = 0; i < 3; i++) { col.push(...c); nor.push(0, 1, 0); } };
  for (const [sx, sz, h, s, lean] of [[0, 0, 0.42, 1, 0.2], [0.16, 0.09, 0.31, 0.8, -0.35], [-0.12, 0.14, 0.26, 0.7, 0.4]]) {
    const tx = sx + lean * 0.12, tz = sz + 0.03, w = 0.008;
    tri([sx - w, 0, sz, sx + w, 0, sz, tx, h, tz], [0.1, 0.22, 0.06]); tri([sx, 0, sz - w, sx, 0, sz + w, tx, h, tz], [0.1, 0.22, 0.06]);
    tri([sx, h * 0.3, sz, sx + 0.09, h * 0.55, sz + 0.03, sx + 0.02, h * 0.42, sz + 0.02], [0.14, 0.3, 0.07]);
    q.setFromEuler(e.set(lean, 0, lean * 0.6));
    const P = (x: number, y: number, z: number) => { v.set(x * s, y * s, z * s).applyQuaternion(q); return [tx + v.x, h + v.y, tz + v.z]; };
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), c1 = Math.cos(a - 0.45), n1 = Math.sin(a - 0.45), c2 = Math.cos(a + 0.45), n2 = Math.sin(a + 0.45), base = P(0, 0, 0), l = P(c1 * 0.055, 0.022, n1 * 0.055), r = P(c2 * 0.055, 0.022, n2 * 0.055), t = P(c * 0.1, 0.018, n * 0.1); tri([...base, ...r, ...l], [0.75, 0.7, 0.7]); tri([...l, ...r, ...t], [1, 1, 1]); }
    for (let i = 0; i < 4; i++) { const a = i * 1.571; tri([...P(Math.cos(a) * 0.018, 0.03, Math.sin(a) * 0.018), ...P(Math.cos(a + 1.571) * 0.018, 0.03, Math.sin(a + 1.571) * 0.018), ...P(0, 0.042, 0)], [0.9, 0.62, 0.12]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Instanced vegetation: kind 0 = pine, 1 = round tree, 2 = flower. */
class Sprouts {
  list: Sprout[] = [];
  private trunk: THREE.InstancedMesh;
  private pine: THREE.InstancedMesh;
  private round: THREE.InstancedMesh;
  private flower: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private flowerColors = [0xd9798f, 0xe8c65a, 0xf0ece0, 0x8f86c9].map((c) => new THREE.Color(c));

  constructor(scene: THREE.Scene, private cap = 500) {
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.castShadow = true;
      im.count = 0;
      scene.add(im);
      return im;
    };
    const trunkGeo = new THREE.CylinderGeometry(0.09, 0.17, 1.1, 7, 3).translate(0, 0.5, 0);
    const tp = trunkGeo.attributes.position, tc: number[] = [];
    for (let i = 0; i < tp.count; i++) { const k = 0.8 + 0.4 * noise2(tp.getX(i) * 9, tp.getY(i) * 3); tc.push(0.14 * k, 0.095 * k, 0.06 * k); }
    trunkGeo.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3));
    this.trunk = mk(trunkGeo, barkMaterial());
    const leaves = leafMaterial(0.05, 0.4);
    this.pine = mk(shrubGeometry([[0.95, 0.72, 12], [1.45, 0.52, 9], [1.9, 0.32, 6]]), leaves.mat);
    this.round = mk(shrubGeometry([[1.2, 0.8, 18], [1.55, 0.5, 8]]), leaves.mat);
    this.pine.customDepthMaterial = this.round.customDepthMaterial = leaves.depth;
    this.flower = mk(flowerGeometry(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }));
    this.flower.castShadow = false;
  }

  add(t: Tile, kind: number) {
    if (this.list.length >= this.cap) return;
    const sp: Sprout = {
      x: t.x + (Math.random() - 0.5) * 0.7, y: 0, z: t.z + (Math.random() - 0.5) * 0.7, rot: Math.random() * 6.28,
      size: kind === 2 ? (1.15 + Math.random() * 0.7) / S : 0.7 + Math.random() * 0.6, age: 0, dying: false, kind, tile: t,
    };
    sp.y = groundHeight(sp.x, sp.z) - 0.05;
    t.sprout = sp;
    this.list.push(sp);
  }

  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const sp = this.list[i];
      if (sp.tile.health < 0.3) sp.dying = true;
      if (sp.dying) {
        sp.age -= dt * 3;
        if (sp.age <= 0) { sp.tile.sprout = null; this.list.splice(i, 1); }
      } else sp.age = Math.min(1, sp.age + dt * 2.5);
    }
    let nt = 0, np = 0, nr = 0, nf = 0;
    for (const sp of this.list) {
      const k = Math.max(0.001, (sp.dying ? sp.age : easeOutBack(sp.age)) * sp.size);
      this.m.compose(this.v.set(sp.x, sp.y, sp.z), this.q.setFromAxisAngle(this.up, sp.rot), this.s.setScalar(k));
      if (sp.kind === 2) {
        this.flower.setMatrixAt(nf, this.m);
        this.flower.setColorAt(nf, this.flowerColors[Math.floor(sp.rot) % 4]);
        nf++;
      } else {
        this.trunk.setMatrixAt(nt++, this.m);
        if (sp.kind === 0) this.pine.setMatrixAt(np++, this.m); else this.round.setMatrixAt(nr++, this.m);
      }
    }
    for (const [im, n] of [[this.trunk, nt], [this.pine, np], [this.round, nr], [this.flower, nf]] as const) {
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  clear() { for (const sp of this.list) sp.tile.sprout = null; this.list = []; }
}

interface Wave { x: number; z: number; r: number; max: number; speed: number }

/** Shrine island: blighted tiles (health 0) that turn green (health 1) when purified. */
/** What actors need from the floor they walk on: the shrine map, or a zone such as the cave. */
export interface Ground {
  walkable(x: number, z: number): boolean;
  /** Signed distance to open ground (negative = walkable); drives wall sliding. */
  dist(x: number, z: number): number;
  /** Open drops a roll may carry the knight into (the ravine). */
  canFall?(x: number, z: number): boolean;
  /** Height of the ground (0 where a zone is flat). */
  height?(x: number, z: number): number;
  /** Where large guardians may go, if narrower than `dist`. */
  arena?: Ground;
  polluteCircle(x: number, z: number, r: number, amount: number): void;
}

export class ShrineMap implements Ground {
  tiles: Tile[] = [];
  restored = 0;
  bridgeOpen = false;
  onRestored: (t: Tile) => void = () => {};
  private N = Math.ceil(52 / TILE);
  private side = this.N * 2 + 1;
  private grid = new Int32Array(this.side * this.side).fill(-1);
  private mesh: THREE.InstancedMesh;
  private sprouts: Sprouts;
  private waves: Wave[] = [];
  private bridge: THREE.Group;
  private color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    for (let ix = 0; ix < this.side; ix++)
      for (let iz = 0; iz < this.side; iz++) {
        const x = (ix - this.N) * TILE, z = (iz - this.N) * TILE;
        if (!SHAPES.some((s) => inside(s, x, z))) continue;
        this.grid[ix * this.side + iz] = this.tiles.length;
        this.tiles.push({ x, z, health: 0, shown: 0, jitter: Math.random(), sprout: null });
      }

    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(TILE * 0.97, 0.5, TILE * 0.97), new THREE.MeshStandardMaterial({ roughness: 0.9 }), this.tiles.length);
    this.mesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    this.tiles.forEach((t, i) => {
      m.makeTranslation(t.x, -0.25 + t.jitter * 0.07, t.z);
      this.mesh.setMatrixAt(i, m);
      this.paint(i);
    });
    this.mesh.visible = false; // the forest terrain (forest.ts) draws the ground now
    scene.add(this.mesh);
    this.sprouts = new Sprouts(scene);

    // Ruins: pillars around the hub and an arch on the south path.
    const stone = stoneMaterial();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4, h = 1.5 + Math.random() * 2.2;
      const p = new THREE.Mesh(stoneGeometry(new THREE.CylinderGeometry(0.42, 0.56, h, 14, Math.ceil(h * 3)), 0.07, 2.2, 0.21), stone);
      p.position.set(Math.cos(a) * 11, h / 2 - 0.1, Math.sin(a) * 11);
      p.rotation.set(Math.random() * 0.06, Math.random() * 6, Math.random() * 0.06);
      p.castShadow = p.receiveShadow = true;
      scene.add(p);
    }
    buildVineGate(scene, 0, 15);
    // Bridge planks (hidden below until raised).
    this.bridge = new THREE.Group();
    const plank = new THREE.MeshStandardMaterial({ color: 0x5f4a36, roughness: 0.95, flatShading: true });
    for (let x = GAP.x0; x < GAP.x1; x += 0.6) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.25, 3.8), plank);
      b.position.set(x + 0.3, -0.12, 0);
      b.castShadow = b.receiveShadow = true;
      this.bridge.add(b);
    }
    this.bridge.visible = false;
    scene.add(this.bridge);
  }

  tileAt(x: number, z: number): Tile | null {
    const ix = Math.round(x / TILE + this.N), iz = Math.round(z / TILE + this.N);
    if (ix < 0 || iz < 0 || ix >= this.side || iz >= this.side) return null;
    const i = this.grid[ix * this.side + iz];
    return i < 0 ? null : this.tiles[i];
  }

  get percent() { return this.restored / this.tiles.length; }

  dist(x: number, z: number) { return walkDist(x / S, z / S, this.bridgeOpen) * S; }
  walkable(x: number, z: number) { return this.dist(x, z) < 0; }
  height(x: number, z: number) { return groundY(x, z); }
  readonly arena: Ground = { dist: (x, z) => trailDist(x / S, z / S, this.bridgeOpen) * S, walkable: (x, z) => trailDist(x / S, z / S, this.bridgeOpen) < 0, polluteCircle: (x, z, r, a) => this.polluteCircle(x, z, r, a) };
  canFall(x: number, z: number) { return (inRavine(x / S, z / S) || inLake(x / S, z / S)) && !this.walkable(x, z); }

  private bridgeT = 0;
  openBridge() { this.bridgeOpen = true; this.bridge.visible = true; this.bridgeT = 0; }

  private paint(i: number) {
    const t = this.tiles[i];
    this.color.copy(BLIGHT).lerp(GREEN, t.shown).offsetHSL(0, 0, (t.jitter - 0.5) * 0.06);
    this.mesh.setColorAt(i, this.color);
  }

  private forCircle(x: number, z: number, r: number, fn: (t: Tile) => void) {
    const n = this.side, N = this.N, r2 = r * r;
    const ix0 = Math.max(0, Math.floor((x - r) / TILE + N)), ix1 = Math.min(n - 1, Math.ceil((x + r) / TILE + N));
    const iz0 = Math.max(0, Math.floor((z - r) / TILE + N)), iz1 = Math.min(n - 1, Math.ceil((z + r) / TILE + N));
    for (let ix = ix0; ix <= ix1; ix++)
      for (let iz = iz0; iz <= iz1; iz++) {
        const idx = this.grid[ix * n + iz];
        if (idx < 0) continue;
        const t = this.tiles[idx];
        if ((t.x - x) ** 2 + (t.z - z) ** 2 <= r2) fn(t);
      }
  }

  private heal(t: Tile) {
    if (t.health < 0.5) {
      this.onRestored(t);
      if (!t.sprout) {
        const r = Math.random();
        if (r < 0.22) this.sprouts.add(t, 2);
      }
    }
    t.health = 1;
  }

  // The calls below take world metres.
  restoreCircle(x: number, z: number, r: number) { this.forCircle(x / S, z / S, r / S, (t) => this.heal(t)); }

  /** Purify a cone in front of (x, z): angle is the facing, half is the half-width in radians. */
  restoreFan(x: number, z: number, angle: number, range: number, half: number) {
    x /= S; z /= S;
    this.forCircle(x, z, range / S, (t) => {
      const a = Math.atan2(t.x - x, t.z - z);
      const d = Math.atan2(Math.sin(a - angle), Math.cos(a - angle));
      if (Math.abs(d) <= half || Math.hypot(t.x - x, t.z - z) < 0.8) this.heal(t);
    });
  }

  polluteCircle(x: number, z: number, r: number, amount: number) {
    this.forCircle(x / S, z / S, r / S, (t) => { t.health = Math.max(0, t.health - amount); });
  }

  /** Expanding purification ring (beacons, finale). */
  wave(x: number, z: number, max: number, speed = 14) { this.waves.push({ x, z, r: 0, max, speed }); }

  randomBlightedTile(farFrom?: { x: number; z: number }, minDist = 0) {
    for (let i = 0; i < 40; i++) {
      const t = this.tiles[(Math.random() * this.tiles.length) | 0];
      if (t.health >= 0.5) continue;
      if (farFrom && Math.hypot(t.x * S - farFrom.x, t.z * S - farFrom.z) < minDist) continue;
      return t;
    }
    return null;
  }

  update(dt: number) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r = Math.min(w.max, w.r + w.speed * dt);
      this.restoreCircle(w.x, w.z, w.r);
      if (w.r >= w.max) this.waves.splice(i, 1);
    }

    let restored = 0, dirty = false;
    const k = Math.min(1, dt * 6);
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t.health >= 0.5) restored++;
      if (Math.abs(t.shown - t.health) > 0.01) {
        t.shown += (t.health - t.shown) * k;
        this.paint(i);
        dirty = true;
      }
    }
    this.restored = restored;
    if (dirty && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.sprouts.update(dt);

    if (this.bridge.visible && this.bridgeT < 3) { // plank by plank, out of the water and into place
      this.bridgeT += dt;
      this.bridge.children.forEach((b, i) => { const k = Math.min(1, Math.max(0, (this.bridgeT - i * 0.12) / 0.75)), e = 1 - (1 - k) ** 3; b.position.y = -0.12 - 5 * (1 - e) + Math.sin(k * Math.PI) * 0.5; b.rotation.set((1 - e) * 1.4, 0, (1 - e) * (i % 2 ? 0.9 : -0.9)); });
    }
  }

  reset() {
    this.waves = [];
    this.sprouts.clear();
    for (const t of this.tiles) t.health = 0;
    this.restoreCircle(SPOTS.start.x * S, SPOTS.start.z * S, 6.6 * S);
    this.bridgeOpen = false;
    this.bridge.visible = false;
  }
}
