import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface } from '../forest';
import { noise2, S } from '../map';
import { asphaltTexture, Builder, building, fountain, wreckBus, wreckCar } from '../ruins';
import { CITIES } from '../cities';
import { loreStone, type CityPlan, type SealSite, type Site } from './citykit';
import { bladeMaterial, tuftGeometry } from './villageland';

/** The Old City: a grid of streets 116 units (186 m) across. The avenue runs from the portal through a round plaza;
 *  blocks of broken flats stand on either side, towers of twice their height close the view, and grass has the rest. */
const STREETS = [-44, -22, 0, 22, 44], R = 58, PLAZA = 12.5;
const half = (c: number) => (c === 0 ? 4.4 : 3.2);
const NESTS = [{ x: -33, z: 0 }, { x: 22, z: -22 }, { x: 0, z: -44 }], LORE = [{ x: 24.8, z: 19 }, { x: -24.6, z: 41 }, { x: -41.4, z: -25 }];

export function buildOldCity(site: Site): CityPlan {
  const { rnd, scene, state } = site, cells = new Map<string, THREE.BufferGeometry[]>();
  const at = (x: number, z: number) => { const k = `${Math.floor(x / 29)}:${Math.floor(z / 29)}`; let l = cells.get(k); if (!l) cells.set(k, (l = [])); return new Builder(l); };
  scene.fog = new THREE.Fog(0xb08d78, 16, 135);
  const shade = site.light(0xf0dccc, 0x7a6e58, 2, 0xffcf9c, 3.6, [-30, 34, 18]);
  site.sky([-30, 34, 18], `
    c = mix(vec3(0.46, 0.29, 0.20), vec3(0.16, 0.19, 0.27), pow(h, 0.55)) + vec3(1.0, 0.6, 0.3) * (pow(s, 5.0) * 0.3 + pow(s, 50.0) * 0.5);
    float a = cl(p * 0.9 + uT * 0.006), b = cl((p + L.xz * 0.2) * 0.9 + uT * 0.006); c = mix(c, mix(vec3(0.17, 0.13, 0.15), vec3(0.75, 0.5, 0.36), clamp(0.5 + (a - b) * 5.0, 0.0, 1.0)), smoothstep(0.38, 0.6, a) * smoothstep(0.0, 0.2, d.y) * 0.9);`);

  // Flats on the blocks, with alleys between; here and there a lot has come down and gone back to trees.
  const trees: { x: number; z: number }[] = [], house = (x: number, z: number, w: number, d: number, floors: number, face: number, tilt = 0) => { building(at(x, z), rnd, x, z, w, d, floors, face, tilt); site.solids.push({ x, z, w: w + 0.3, d: d + 0.3 }); };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x0 = STREETS[i] + half(STREETS[i]) + 0.9, x1 = STREETS[i + 1] - half(STREETS[i + 1]) - 0.9, z0 = STREETS[j] + half(STREETS[j]) + 0.9, z1 = STREETS[j + 1] - half(STREETS[j + 1]) - 0.9;
    for (const u of [0, 1]) for (const v of [0, 1]) {
      const w = (x1 - x0 - 2.4) / 2, d = (z1 - z0 - 2.4) / 2, x = u ? x1 - w / 2 : x0 + w / 2, z = v ? z1 - d / 2 : z0 + d / 2;
      if (Math.hypot(x, z) < PLAZA + 3.6 || NESTS.some((n) => Math.hypot(x - n.x, z - n.z) < 5)) { if (Math.hypot(x, z) > PLAZA + 1) trees.push({ x, z }); continue; }
      if (rnd() < 0.13) { trees.push({ x: x - 1.5, z: z + 1 }, { x: x + 1.8, z: z - 1.4 }); const B = at(x, z); B.at(x, z); for (let q = 0; q < 9; q++) { const k = 0.5 + rnd(); B.box(k * 1.6, k * 0.6, k, (rnd() - 0.5) * w, k * 0.2, (rnd() - 0.5) * d, 0x77716a, 0.8, rnd() * 0.5, rnd() * 3, rnd() * 0.5); } continue; }
      house(x, z, w, d, 2 + Math.floor(rnd() * 4.6 + (Math.abs(x) < 14 ? 1.5 : 0)), v ? 1 : -1);
    }
  }
  // The towers beyond the last streets.
  for (const s of [-1, 1]) for (let t = -52; t <= 52; t += 11.5) {
    if (STREETS.every((q) => Math.abs(q - t) > 1)) house(s * 54.5, t, 8.4, 9, 7 + Math.floor(rnd() * 7), 1, rnd() < 0.2 ? s * 0.05 : 0);
    if (Math.abs(t) > 6 || s < 0) house(t, s * 54.5, 9, 8.4, 7 + Math.floor(rnd() * 8), -s, rnd() < 0.2 ? 0.05 : 0);
  }
  // Walkways strung between the flats over the avenue, one of them broken.
  for (const [z, y, cut] of [[15.5, 7.2, 0], [-15.5, 9.4, 0], [30, 5.4, 1]]) {
    const B = at(0, z); B.at(0, z);
    for (const s of cut ? [-1] : [-1, 1]) { B.box(6, 0.4, 2.2, s * 3, y, 0, 0x8a867e, 0.85, 0, 0, cut ? 0.06 : 0); for (const e of [-1, 1]) B.box(6, 0.75, 0.12, s * 3, y + 0.5, e * 1.05, 0x77736b, 0.6, 0, 0, cut ? 0.06 : 0); for (let i = 0; i < 4; i++) B.box(0.3, 1 + rnd() * 2.4, 0.05, s * (0.8 + i * 1.4), y - 0.9, 1.12, 0x2e4a1e, 0); }
  }
  // Wrecks: buses and cars where they were left.
  const park = (x: number, z: number, len: number, wid: number, yaw: number) => { site.solids.push({ x, z, w: len / S, d: wid / S, yaw }); return [x, z, len / S, wid / S, yaw] as const; };
  for (const [x, z, yaw] of [[-2.2, 24.5, 1.35], [12, -22.6, 0.12], [-30, 22.8, -0.1], [43, 9, 1.6]]) wreckBus(at(x, z), rnd, ...park(x, z, 10.6, 2.6, yaw));
  const PAINT = [0x7a3a30, 0x3f5a6e, 0x6b6e4a, 0x8a8478, 0x4a5a52, 0x9a7a3a];
  let n = 0;
  for (const [x, z, yaw] of [[2.6, 38, 1.5], [-1.6, 33, 1.9], [14, 21, 0.2], [34, 23.2, -0.3], [23.4, 8, 1.4], [21, -9, 1.7], [-22.8, 12, 1.5], [-20.8, -12, 1.2], [-34, -21, 0.1], [-12, -21, -0.4], [1.8, -27, 1.6], [-2.2, -36, 1.35], [32, -43, 0.2], [-30, -45, 0], [-43, 14, 1.5], [44.6, -14, 1.7], [-16, 44.6, 0.1], [14, 43.6, -0.2]]) wreckCar(at(x, z), rnd, ...park(x, z, 4.4, 1.9, yaw), PAINT[n++ % 6], n % 5 === 0 ? 1.35 : 1);
  // Lamp posts, most of them leaning; two or three still burn.
  for (const x of STREETS) for (let z = -50; z <= 50; z += 12.5) {
    if (Math.hypot(x, z) < PLAZA || STREETS.some((q) => Math.abs(q - z) < 4) || rnd() < 0.25) continue;
    const s = rnd() < 0.5 ? -1 : 1, px = x + s * (half(x) + 0.25), B = at(px, z), lean = (rnd() - 0.5) * 0.4; B.at(px, z, s > 0 ? Math.PI : 0, 0, lean, lean * 0.5);
    B.cyl(0.07, 0.1, 4.4, 6, 0, 2.2, 0, 0x4d5150, 0.2); B.box(1.1, 0.08, 0.1, 0.5, 4.35, 0, 0x4d5150, 0.2); B.box(0.4, 0.14, 0.22, 1, 4.28, 0, 0x2e3130, 0);
    if (rnd() < 0.2) site.halo(px - s * 1, 4.1, z, 2.4, 0.5, 0.36, 0.18);
  }
  { const B = at(0, 0); fountain(B, rnd, 0, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39; B.at(Math.cos(a) * 8.6, Math.sin(a) * 8.6, -a); B.box(0.5, 0.45, 1.9, 0, 0.22, 0, 0x8f8a80, 0.7); } }
  // Every street ends under a fallen front: slabs, spoil and rebar heaped from wall to wall. Gaps between towers are bricked up.
  for (const c of STREETS) for (const [x, z, along] of [[c, -55.4, 1], [c, 56.2, 1], [-55.4, c, 0], [55.4, c, 0]]) {
    if (c === 0 && z > 50) continue; // the portal's own end
    const B = at(x, z), W = half(c) * 2 + 4.6; B.at(x, z, along ? 0 : Math.PI / 2); site.solids.push(along ? { x, z, w: W, d: 4.4 } : { x, z, w: 4.4, d: W });
    for (let q = 0; q < 16; q++) { const k = 1 + rnd() * 1.7, t = (q / 15 - 0.5) * W; B.box(k * 2, k * 0.5, k * 1.5, t, 0.5 + (1 - Math.abs(t) / W) * rnd() * 3.4, (rnd() - 0.5) * 3, [0x7a746c, 0x8a8278, 0x6e6860][q % 3], 0.8, (rnd() - 0.5) * 1.1, rnd() * 3, (rnd() - 0.5) * 1.1); }
    B.box(W * 0.8, 0.5, 4.2, 0, 2.6, 0.6, 0x8a867e, 0.8, 0.55, 0.1, 0.12); B.box(W * 0.55, 0.45, 3.4, W * 0.16, 1.5, -1, 0x77736b, 0.8, -0.5, -0.2, -0.16);
    for (let q = 0; q < 9; q++) B.box(0.06, 1.4 + rnd(), 0.06, (rnd() - 0.5) * W, 3 + rnd(), (rnd() - 0.5) * 2, 0x6a3b1e, 0, (rnd() - 0.5), 0, (rnd() - 0.5));
  }
  for (const s of [-1, 1]) for (const [x, z, w, d] of [[s * 57.6, 0, 1, 118], [0, s * 58.4, 118, 1]]) for (let q = -5; q <= 5; q++) { const u = w > d ? q * 10.6 : x, v = w > d ? z : q * 10.6, B = at(u, v); B.at(u, v); B.box(w > d ? 10.7 : 0.6, 5.4 + ((q * 7 + 70) % 5) * 0.7, w > d ? 0.6 : 10.7, 0, 2.6, 0, 0x756f67, 0.7); }
  const mat = surface('plaster');
  for (const l of cells.values()) { const m = new THREE.Mesh(mergeGeometries(l)!, mat); l.forEach((g) => g.dispose()); m.castShadow = m.receiveShadow = true; site.land.add(m); site.statics.push(m); }

  // Cracked asphalt down every street.
  const tex = asphaltTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const strips: THREE.BufferGeometry[] = [];
  STREETS.forEach((c, i) => { for (const along of [true, false]) {
    const g = new THREE.PlaneGeometry(R * 2, half(c) * 2, 40, 1).rotateX(-Math.PI / 2), uv = g.attributes.uv; if (!along) g.rotateY(Math.PI / 2);
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * (R * 2) / 8 + i * 0.37);
    strips.push(g.translate(along ? 0 : c, along ? 0.035 : 0.045, along ? c : 0));
  } });
  const road = new THREE.Mesh(mergeGeometries(strips)!, new THREE.MeshLambertMaterial({ color: new THREE.Color(1.7, 1.6, 1.5), map: tex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); road.receiveShadow = true; site.land.add(road); site.flats.push(road);
  const street = (x: number, z: number) => Math.min(...STREETS.map((c) => Math.min(Math.abs(x - c), Math.abs(z - c)) - half(c)));
  const dirt = new THREE.Color(0x6a5e4a), moss = new THREE.Color(0x55662f), ash = new THREE.Color(0x5b525a);
  site.ground(86, 110, (x, z, c) => { c.copy(dirt).lerp(moss, noise2(x * 0.22, z * 0.22)).lerp(ash, noise2(x * 0.07 + 9, z * 0.07) * 0.6); });
  // Grass through the pavement, thin on the streets.
  const tufts: { x: number; z: number; s: number; ry: number; c: THREE.Color }[] = [];
  for (let i = 0; tufts.length < 4200 && i < 20000; i++) { const x = (rnd() - 0.5) * 104, z = (rnd() - 0.5) * 104, d = street(x, z); if (d < -0.8 && rnd() < 0.9 && Math.hypot(x, z) > 7) continue; tufts.push({ x, z, s: 0.8 + rnd() * 1.1, ry: rnd() * 6, c: new THREE.Color().setHSL(0.14 + rnd() * 0.1, 0.35, 0.5 + rnd() * 0.25) }); }
  site.scatter(tuftGeometry(), bladeMaterial(), tufts, false, true);
  site.trees([...trees, ...[[7.5, 12], [-9, 11.5], [10.5, -9], [-11, -8]].map(([x, z]) => ({ x, z }))], (r) => new THREE.Color().setHSL(0.13 + r() * 0.1, 0.4, 0.5 + r() * 0.15), 0.9);
  for (const l of LORE) loreStone(site, l, 0x8a867c);

  // The nests: mounds of beating pods; the Sunstone over the plaza.
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0a10, roughness: 0.5, emissive: 0x3a0f50, emissiveIntensity: 0.5 }), pods = new THREE.MeshStandardMaterial({ color: 0x3a1a4a, emissive: 0x9a30ff, emissiveIntensity: 0.6, roughness: 0.35 });
  const mound = new THREE.SphereGeometry(1.6, 14, 7, 0, 6.2832, 0, 1.5708).scale(1, 0.5, 1), pod = new THREE.IcosahedronGeometry(0.6, 1), thorn = new THREE.ConeGeometry(0.13, 1.3, 4).translate(0, 0.65, 0);
  const seals: SealSite[] = NESTS.map(({ x, z }, i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.add(new THREE.Mesh(mound, dark));
    for (let k = 0; k < 6; k++) { const a = k * 1.26 + x, m = new THREE.Mesh(pod, pods), q = 0.7 + ((k * 37) % 10) / 18; m.position.set(k ? Math.cos(a) * 0.8 : 0, k ? 0.6 : 1.2, k ? Math.sin(a) * 0.8 : 0); m.scale.set(q, q * 1.3, q); m.castShadow = true; g.add(m); }
    for (let k = 0; k < 10; k++) { const a = k * 0.628 + 0.3, m = new THREE.Mesh(thorn, dark); m.position.set(Math.cos(a) * 1.4, 0.1, Math.sin(a) * 1.4); m.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); g.add(m); }
    site.land.add(g);
    return { x, z, y: 1.4, obj: g, hp: state.seals[i] ? 0 : 9, set: (on) => { g.visible = !on; } };
  });
  const heart = site.heart(0, 0, 3.4, 0xffc23a, new THREE.OctahedronGeometry(0.7, 0));
  site.motes(220, 0.05, [0.85, 0.72, 0.6], [0.5, -0.35, 0.2], false);
  return {
    title: CITIES.old.name, R, gate: { x: 0, z: 52 }, spawn: { x: 0, z: 46.5 }, pillar: { x: 3.4, z: 7.6 }, heart: { x: 0, z: 0, y: 3.4 }, seals, lore: LORE, solids: site.solids, fog: [0xb08d78, 16, 135],
    bar: (x, z) => Math.max(2.5 - Math.hypot(x, z), Math.max(Math.abs(x), Math.abs(z)) - 56),
    roam: [{ x: 3, z: 28 }, { x: -22, z: 26 }, { x: 22, z: 2 }, { x: 44, z: -22 }, { x: -20, z: -44 }, { x: -44, z: -8 }],
    update(_dt, t, awake, kp) { shade(kp); heart(t, awake); const beat = Math.max(0, Math.sin(t * 2.6)) ** 4; pods.emissiveIntensity = 0.5 + beat * 0.9; for (const q of seals) if (q.hp > 0) q.obj.scale.setScalar(1 + beat * 0.05); },
  };
}
