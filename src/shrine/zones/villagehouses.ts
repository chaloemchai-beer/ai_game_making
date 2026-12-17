import * as THREE from 'three';
import { stoneGeometry, surface } from '../forest';
import { noise2 } from '../map';
import type { Kit } from '../kit';
import { PLAZA, WELL, type House } from './village';
import { BROOK } from './villageland';

/** What the builders of Mossbrook share. Parts go into the kits; lit things into `fire`; glows into `halos` as [x, y, z, size]. */
export interface Build {
  land: THREE.Group; rnd: () => number; clock: { value: number };
  stone: Kit; wood: Kit; plaster: Kit; paint: Kit;
  /** The ground, and instanced props that hug it: they take the baked light. */
  flats: THREE.Mesh[]; low: THREE.InstancedMesh[];
  fire: THREE.BufferGeometry[]; halos: [number, number, number, number][];
}

const OAK = 0x5a3c26, PALE = 0x8a6240, IRON = 0x2e2a26;
const turned = (pts: [number, number][], seg = 14) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg);
const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);

/** Layered, sagging, mossy thatch over a ridge along Z, with a thick rim. */
function thatch(hue: number, r: () => number) {
  const BASE = [[0.34, 0.2, 0.075], [0.25, 0.19, 0.09], [0.3, 0.13, 0.06]][hue], pos: number[] = [], col: number[] = [], idx: number[] = [], ph = r() * 50;
  const J = 15, I = 14, L = 5.1, ROWS = 5;
  const at = (s: number, t: number, u: number) => {
    const row = (t * ROWS) % 1, n = noise2(u * 9 + ph, t * 7 + s * 5);
    return [s * t * (2.95 + 0.14 * u * u), 4.75 + 0.16 * u * u - 2.72 * t ** 0.94 + 0.3 * t ** 5 - row * 0.07 + (n - 0.5) * 0.09, u * L * 0.5 * (1 + 0.05 * (1 - t))];
  };
  for (const s of [-1, 1]) for (const under of [0, 1]) {
    const b = pos.length / 3;
    for (let j = 0; j <= J; j++) for (let i = 0; i <= I; i++) {
      const t = j / J, u = (i / I) * 2 - 1, p = at(s, t, u), th = 0.26 * under;
      pos.push(p[0] - s * th * 0.5, p[1] - th, p[2] * (1 - under * 0.015));
      const moss = Math.min(1, Math.max(0, noise2(u * 3.4 + ph, t * 4 + s * 9) * 1.9 - 0.75 + (hue === 1 ? 0.3 : 0))), k = (under ? 0.45 : 1) * (0.72 + 0.4 * noise2(u * 46 + ph, t * 5)) * (1 - 0.32 * ((t * ROWS) % 1) ** 3);
      col.push((BASE[0] + (0.1 - BASE[0]) * moss) * k, (BASE[1] + (0.2 - BASE[1]) * moss) * k, (BASE[2] + (0.045 - BASE[2]) * moss) * k);
      if (i < I && j < J) { const a = b + j * (I + 1) + i, c = a + I + 1; if (s > 0 !== !!under) idx.push(a, a + 1, c, a + 1, c + 1, c); else idx.push(a, c, a + 1, a + 1, c, c + 1); }
    }
    if (under) { // close the rims between the two skins
      const o = (I + 1) * (J + 1), seam = (p: number, q: number) => idx.push(p, q, p - o, q, q - o, p - o);
      for (let i = 0; i < I; i++) seam(b + J * (I + 1) + i, b + J * (I + 1) + i + 1);
      for (let j = 0; j < J; j++) { seam(b + j * (I + 1), b + (j + 1) * (I + 1)); seam(b + j * (I + 1) + I, b + (j + 1) * (I + 1) + I); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A hanging lantern in the space of `M`; its hook is at y + 0.34. */
export function lantern({ paint: p, fire, halos }: Build, M: THREE.Matrix4, x: number, y: number, z: number, halo = 2.6) {
  const keep = p.at.clone(), v = new THREE.Vector3(x, y, z).applyMatrix4(M);
  p.at.copy(M);
  p.add(new THREE.ConeGeometry(0.13, 0.1, 6), IRON, x, y + 0.2, z).add(new THREE.CylinderGeometry(0.1, 0.11, 0.03, 6), IRON, x, y - 0.14, z).pole(IRON, [x, y + 0.2, z], [x, y + 0.34, z], 0.012, 0.012, 4);
  for (let q = 0; q < 6; q++) { const a = (q / 6) * 6.283; p.pole(IRON, [x + Math.cos(a) * 0.095, y - 0.14, z + Math.sin(a) * 0.095], [x + Math.cos(a) * 0.1, y + 0.16, z + Math.sin(a) * 0.1], 0.008, 0.008, 4); }
  fire.push(flat(new THREE.CapsuleGeometry(0.06, 0.1, 3, 8).translate(x, y, z).applyMatrix4(M)));
  halos.push([v.x, v.y, v.z, halo]);
  p.at.copy(keep);
}

/** A thatched cottage: stone foot, plaster and oak, lamplight in every window, flowers under them. Front is +Z. */
export function cottage(b: Build, h: House) {
  const { stone, wood, plaster, paint } = b, all = [stone, wood, plaster, paint];
  const M = new THREE.Matrix4().makeRotationY(Math.atan2(-h.x, -h.z)).setPosition(h.x, 0, h.z), v = new THREE.Vector3(), W = 2.1, D = 1.95;
  for (const k of all) k.at.copy(M);
  stone.add(stoneGeometry(new THREE.BoxGeometry(W * 2 + 0.25, 0.7, D * 2 + 0.25, 12, 2, 12), 0.06, 2.4, 0.3), 0xffffff, 0, 0.28, 0);
  const wall = new THREE.Shape([[-W, 0.55], [W, 0.55], [W, 2.35], [0, 4.5], [-W, 2.35]].map(([x, y]) => new THREE.Vector2(x, y)));
  plaster.add(new THREE.ExtrudeGeometry(wall, { depth: D * 2, bevelEnabled: false }).translate(0, 0, -D), h.wall);
  paint.add(thatch(h.roof, b.rnd), 0xffffff);
  wood.pole(PALE, [0, 4.88, -2.75], [0, 4.88, 2.75], 0.13, 0.13, 8);
  for (const s of [-1, 1]) for (const e of [-1, 1]) wood.pole(OAK, [0, 4.52, e * 2.36], [s * 2.82, 2.02, e * 2.36], 0.075, 0.075, 6);
  // Oak frame on the gables and corners.
  for (const e of [-1, 1]) {
    const z = e * (D + 0.02);
    for (const x of [-W, W]) wood.box(OAK, 0.2, 1.9, 0.2, x, 1.5, e * D);
    wood.box(OAK, W * 2 + 0.2, 0.17, 0.12, 0, 2.38, z).box(OAK, 1.5, 0.12, 0.1, 0, 3.22, z);
    for (const s of [-1, 1]) wood.pole(OAK, [s * 1.5, 2.42, z], [s * 0.66, 3.22, z], 0.06, 0.06, 4);
    wood.box(OAK, 0.14, 1, 0.1, 0, 3.75, z);
  }
  for (const s of [-1, 1]) wood.box(OAK, 0.12, 0.15, D * 2, s * (W + 0.02), 0.86, 0);
  // Round-headed door on a stone step.
  const arch = (w: number) => { const q = new THREE.Shape(); q.moveTo(-w, 0); q.lineTo(w, 0); q.lineTo(w, 1.05); q.absarc(0, 1.05, w, 0, Math.PI, false); q.lineTo(-w, 0); return q; };
  const dx = -0.85, z = D + 0.02, DOOR = [0x3f7a62, 0xa8452e, 0x3c6a8c][h.roof];
  wood.add(new THREE.ExtrudeGeometry(arch(0.55), { depth: 0.07, bevelEnabled: false }), OAK, dx, 0.3, z - 0.02);
  paint.add(new THREE.ExtrudeGeometry(arch(0.42), { depth: 0.05, bevelEnabled: false }), DOOR, dx, 0.3, z + 0.05);
  for (const s of [-1, 0, 1]) paint.box(0x2a1e14, 0.014, 1.15, 0.012, dx + s * 0.2, 0.9, z + 0.103);
  for (const y of [0.62, 1.22]) paint.box(0x2c2824, 0.62, 0.055, 0.02, dx, y, z + 0.108);
  paint.add(new THREE.SphereGeometry(0.045, 8, 6), 0xd9a441, dx + 0.28, 0.92, z + 0.13);
  stone.add(stoneGeometry(new THREE.BoxGeometry(1.35, 0.2, 0.7, 6, 1, 4), 0.04, 2.5, 0.34), 0xffffff, dx, 0.1, z + 0.4);
  // Windows: panes of lamplight, shutters, a box of flowers.
  const windowAt = (x: number, y: number, zz: number, ry: number, w: number, hh: number) => {
    const L = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, zz).premultiply(M);
    wood.at.copy(L); paint.at.copy(L);
    b.fire.push(flat(new THREE.PlaneGeometry(w, hh).translate(0, 0, 0.025).applyMatrix4(L)));
    v.set(0, 0, 0.3).applyMatrix4(L); b.halos.push([v.x, v.y, v.z, 1.9]);
    for (const s of [-1, 1]) { wood.box(OAK, 0.08, hh + 0.14, 0.09, s * (w / 2 + 0.03), 0, 0.03).box(OAK, w + 0.2, 0.08, 0.09, 0, s * (hh / 2 + 0.03), 0.03); paint.box(DOOR, w * 0.48, hh, 0.045, s * (w * 0.76 + 0.06), 0, 0.06, 0, s * -0.2); }
    wood.box(OAK, 0.035, hh, 0.05, 0, 0, 0.035).box(OAK, w, 0.035, 0.05, 0, 0, 0.035).box(PALE, w + 0.25, 0.16, 0.2, 0, -hh / 2 - 0.15, 0.14);
    for (let i = 0; i < 9; i++) {
      const fx = (i / 8 - 0.5) * w * 1.1;
      paint.add(new THREE.IcosahedronGeometry(0.085, 0), 0x4f8a3a, fx, -hh / 2 - 0.04, 0.16, i, i);
      paint.add(new THREE.IcosahedronGeometry(0.055 + (i % 3) * 0.012, 0), [0xf25f7c, 0xffd05a, 0xf7f0e0, 0xb48af0][(i + h.roof) % 4], fx + 0.02, -hh / 2 + 0.035 + (i % 2) * 0.05, 0.2, i * 2, i);
    }
    wood.at.copy(M); paint.at.copy(M);
  };
  windowAt(0.85, 1.45, z, 0, 0.74, 0.72);
  windowAt(W + 0.02, 1.55, 0.3, Math.PI / 2, 0.7, 0.66); windowAt(-W - 0.02, 1.55, 0.1, -Math.PI / 2, 0.7, 0.66);
  // Attic light, chimney, a lantern by the door.
  b.fire.push(flat(new THREE.CircleGeometry(0.2, 18).translate(0, 2.8, z + 0.05).applyMatrix4(M)));
  wood.add(new THREE.TorusGeometry(0.22, 0.045, 6, 20), OAK, 0, 2.8, z + 0.05);
  stone.add(stoneGeometry(new THREE.BoxGeometry(0.62, 2.9, 0.62, 3, 8, 3), 0.05, 2.6, 0.3), 0xffffff, 1.25, 3.75, -0.9).add(stoneGeometry(new THREE.BoxGeometry(0.8, 0.16, 0.8, 3, 1, 3), 0.03, 2.6, 0.26), 0xffffff, 1.25, 5.2, -0.9);
  lantern(b, M, dx + 0.82, 1.75, z + 0.2); wood.box(OAK, 0.05, 0.05, 0.3, dx + 0.82, 2.1, z + 0.1);
  // Barrel or bench, and the winter's firewood.
  if (h.roof !== 1) { wood.add(turned([[0.2, 0], [0.27, 0.22], [0.27, 0.42], [0.21, 0.64], [0.001, 0.64]]), PALE, 1.75, 0, z + 0.4); for (const y of [0.17, 0.48]) paint.add(new THREE.TorusGeometry(0.262, 0.016, 5, 16), 0x3a342e, 1.75, y, z + 0.4, Math.PI / 2); }
  else { wood.box(PALE, 1.2, 0.07, 0.36, 1, 0.42, z + 0.45); for (const s of [-1, 1]) wood.box(OAK, 0.08, 0.4, 0.32, 1 + s * 0.5, 0.2, z + 0.45); }
  for (let i = 0; i < 9; i++) wood.add(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 7), i % 2 ? PALE : 0xa87c50, W + 0.45, 0.12 + Math.floor(i / 3) * 0.19, -0.9 + (i % 3) * 0.21 + (Math.floor(i / 3) % 2) * 0.1, 0, 0, Math.PI / 2);
  for (const k of all) k.at.identity();
}

/** The square: cobbles, the old well, lamp posts and strings of lights, the bridge, garden walls, hives and a cart. */
export function plaza(b: Build) {
  const { stone, wood, paint, rnd: r } = b, I = new THREE.Matrix4(), V = new THREE.Vector3(), S = new THREE.Vector3();
  // Cobbles in rings round the well, and stepping stones down the road.
  const at: [number, number, number][] = [];
  for (let k = 0; k < 5; k++) { const R = 2 + k * 0.72, n = Math.round(R * 8.4); for (let i = 0; i < n; i++) { if (r() < 0.06 + k * 0.06) continue; const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2; at.push([WELL.x + Math.cos(a) * R, WELL.z + Math.sin(a) * R, 0.36]); } }
  for (let z = 4.6; z < 23.4; z += 0.62) for (let q = 0; q < 4; q++) { if (Math.abs(z - BROOK) < 2.6 || r() < 0.22) continue; at.push([(q - 1.5) * 0.72 + (r() - 0.5) * 0.24 + (Math.round(z / 0.62) % 2) * 0.22, z + (r() - 0.5) * 0.14, 0.3 + r() * 0.08]); }
  const slab = stoneGeometry(new THREE.CylinderGeometry(0.88, 1, 0.5, 8, 1), 0.08, 2, 0.5).toNonIndexed(); slab.computeVertexNormals(); { const k = slab.attributes.color as THREE.BufferAttribute; for (let i = 0; i < k.count; i++) k.setXYZ(i, 0.42, 0.39, 0.34); } // clean, trodden tops
  const cob = new THREE.InstancedMesh(slab, surface('rock'), at.length), m = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  at.forEach(([x, z, s], i) => { cob.setMatrixAt(i, m.compose(V.set(x, -0.02, z), q4.setFromEuler(e.set((r() - 0.5) * 0.08, r() * 6, (r() - 0.5) * 0.08)), S.set(s, 0.16, s * (0.8 + r() * 0.3)))); cob.setColorAt(i, c.setHSL(0.09, 0.14, 0.62 + r() * 0.3)); });
  cob.receiveShadow = true; b.land.add(cob); b.low.push(cob);

  // The well: dressed stone, shingled roof, bucket on its rope, light in the water.
  for (let k = 0; k < 3; k++) for (let i = 0; i < 13; i++) { const a = ((i + k * 0.5) / 13) * Math.PI * 2; stone.add(stoneGeometry(new THREE.BoxGeometry(0.6, 0.3, 0.32, 3, 2, 2), 0.035, 2.8, 0.36), 0xffffff, WELL.x + Math.cos(a) * 1.2, 0.17 + k * 0.29, WELL.z + Math.sin(a) * 1.2, 0, Math.PI / 2 - a); }
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3fc8b4).multiplyScalar(0.9) })); water.position.set(WELL.x, 0.6, WELL.z); b.land.add(water);
  b.halos.push([WELL.x, 0.95, WELL.z, -3.4]);
  for (const s of [-1, 1]) { wood.box(OAK, 0.18, 2.5, 0.18, WELL.x + s * 1.3, 1.3, WELL.z); for (const d of [-1, 1]) wood.pole(OAK, [WELL.x + s * 1.3, 2.5, WELL.z], [WELL.x + s * 1.3, 2.05, WELL.z + d * 0.95], 0.05, 0.05, 5); }
  wood.pole(PALE, [WELL.x - 1.35, 1.9, WELL.z], [WELL.x + 1.35, 1.9, WELL.z], 0.09, 0.09, 8).add(new THREE.CylinderGeometry(0.2, 0.16, 0.3, 12), PALE, WELL.x, 1.15, WELL.z + 0.08);
  paint.pole(0xc9a774, [WELL.x, 1.9, WELL.z + 0.08], [WELL.x, 1.28, WELL.z + 0.08], 0.018);
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) for (let i = 0; i < 8; i++) wood.box([0x8a5434, 0x7a4a30, 0x9a6440][(i + k) % 3], 0.43, 0.05, 0.4, WELL.x - 1.55 + i * 0.44, 2.98 - k * 0.2 + (k % 2) * 0.004, WELL.z + s * (0.14 + k * 0.29), s * 0.62);
  wood.pole(OAK, [WELL.x - 1.8, 3.1, WELL.z], [WELL.x + 1.8, 3.1, WELL.z], 0.08, 0.08, 8);

  // Bridge over the brook.
  for (let i = 0; i < 15; i++) wood.box(i % 2 ? PALE : 0x9a7048, 4.5, 0.09, 0.31, 0, 0.02, BROOK - 2.35 + i * 0.335, 0, (r() - 0.5) * 0.02);
  for (const s of [-1, 1]) {
    wood.box(OAK, 0.2, 0.22, 5.1, s * 2.15, -0.12, BROOK);
    for (const z of [-2.3, 0, 2.3]) { wood.box(OAK, 0.2, 1.15, 0.2, s * 2.3, 0.5, BROOK + z); paint.add(new THREE.ConeGeometry(0.17, 0.16, 4), 0x3a2a1c, s * 2.3, 1.14, BROOK + z, 0, Math.PI / 4); }
    for (const y of [0.5, 0.88]) wood.pole(PALE, [s * 2.3, y, BROOK - 2.3], [s * 2.3, y, BROOK + 2.3], 0.055, 0.055, 6);
  }
  // Split-rail fences keep the road, with hedges behind them; the last stretch closes behind the portal.
  for (const s of [-1, 1]) for (let z = 14.2; z < 26.4; z += 1.5) {
    if (Math.abs(z - BROOK) < 2.7 || Math.abs(z + 1.5 - BROOK) < 2.4) continue;
    wood.box(OAK, 0.16, 1.1, 0.16, s * 2.62, 0.5, z, 0, 0, (r() - 0.5) * 0.08);
    for (const y of [0.42, 0.84]) wood.pole(PALE, [s * 2.62, y, z], [s * 2.62, y + (r() - 0.5) * 0.06, z + 1.5], 0.06, 0.05, 5);
  }
  for (let x = -2.6; x < 2.6; x += 1.3) { wood.box(OAK, 0.16, 1.1, 0.16, x, 0.5, 26.4); for (const y of [0.42, 0.84]) wood.pole(PALE, [x, y, 26.4], [x + 1.3, y, 26.4], 0.06, 0.05, 5); }
  // Lamp posts down the road and round the square, joined by strings of small lights and pennants.
  const posts: [number, number][] = [[-2.9, 20.6], [2.9, 20.6], [-3.1, 9.6], [3.1, 9.6], [-5.4, 3.4], [4.6, -5.6], [-5, -5.4]];
  for (const [x, z] of posts) {
    const s = x < 0 ? 1 : -1;
    stone.add(stoneGeometry(new THREE.CylinderGeometry(0.2, 0.28, 0.35, 8, 2), 0.03, 2.5, 0.32), 0xffffff, x, 0.15, z);
    wood.pole(OAK, [x, 0.2, z], [x, 2.7, z], 0.085, 0.065).pole(OAK, [x, 2.45, z], [x + s * 0.52, 2.62, z], 0.04, 0.035);
    lantern(b, I, x + s * 0.48, 2.24, z, 3.4);
    paint.add(new THREE.ConeGeometry(0.12, 0.16, 6), 0x3a2a1c, x, 2.78, z);
  }
  for (const [p, q] of [[2, 3], [2, 4], [4, 6], [3, 5], [0, 1]]) {
    const [x0, z0] = posts[p], [x1, z1] = posts[q], len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 0.75), pt = (t: number): [number, number, number] => [x0 + (x1 - x0) * t, 2.66 - Math.sin(t * Math.PI) * len * 0.06, z0 + (z1 - z0) * t];
    for (let i = 0; i < n; i++) {
      paint.pole(0x3a3026, pt(i / n), pt((i + 1) / n), 0.009, 0.009, 4);
      if (!i) continue;
      const [x, y, z] = pt(i / n), [fx, fy, fz] = pt((i + 0.5) / n);
      b.fire.push(flat(new THREE.SphereGeometry(0.052, 7, 5).translate(x, y - 0.07, z)));
      paint.add(new THREE.ConeGeometry(0.1, 0.2, 3), [0xe8604a, 0xf2c14e, 0x4f9a8a, 0xf2ead8][i % 4], fx, fy - 0.1, fz, Math.PI, Math.atan2(z0 - z1, x1 - x0), 0, 1, 1, 0.15);
    }
  }
  // Low garden walls close the square between the cottages; a gap for the road.
  const R = PLAZA.r + 0.5;
  for (let a = 0; a < Math.PI * 2; a += 1.02 / R) {
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    if (Math.abs(x) < 2.9 && z > 0) continue;
    stone.add(stoneGeometry(new THREE.BoxGeometry(1.08, 0.72 + r() * 0.14, 0.42, 4, 3, 2), 0.06, 2.2, 0.3), 0xffffff, x, 0.32, z, 0, a);
  }
  // Beehives on the left green, a cart of pumpkins by the far lamp.
  for (const [x, z] of [[-6.6, 9.8], [-7.7, 9.2]]) {
    wood.box(PALE, 0.8, 0.07, 0.8, x, 0.42, z);
    for (const [p, q] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) wood.box(OAK, 0.07, 0.4, 0.07, x + p, 0.2, z + q);
    for (let k = 0; k < 6; k++) paint.add(new THREE.TorusGeometry(0.33 * Math.cos(k * 0.25), 0.085, 6, 16), 0xd9a860, x, 0.53 + k * 0.115, z, Math.PI / 2);
    paint.add(new THREE.SphereGeometry(0.12, 10, 6), 0xd9a860, x, 1.18, z).add(new THREE.CircleGeometry(0.07, 10), 0x2a1c10, x + 0.05, 0.6, z + 0.43);
  }
  const C = new THREE.Matrix4().makeRotationY(0.5).setPosition(7.4, 0, -6.4);
  wood.at.copy(C); paint.at.copy(C);
  wood.box(PALE, 1.7, 0.08, 1, 0, 0.62, 0);
  for (const s of [-1, 1]) { wood.box(PALE, 1.7, 0.32, 0.06, 0, 0.8, s * 0.5).box(OAK, 1.1, 0.06, 0.06, 1.3, 0.6, s * 0.4).add(new THREE.TorusGeometry(0.46, 0.06, 6, 22), OAK, 0, 0.48, s * 0.62); for (let k = 0; k < 4; k++) wood.box(OAK, 0.05, 0.9, 0.05, 0, 0.48, s * 0.62, 0, 0, (k * Math.PI) / 4); }
  for (let i = 0; i < 16; i++) paint.add(new THREE.SphereGeometry(0.2 + r() * 0.07, 10, 7), [0xe8832a, 0xd96a1e, 0xf0a040][i % 3], (r() - 0.5) * 1.3, 0.8 + (i % 3) * 0.14, (r() - 0.5) * 0.7, 0, r() * 6, 0, 1, 0.74, 1);
  wood.at.identity(); paint.at.identity();
}
