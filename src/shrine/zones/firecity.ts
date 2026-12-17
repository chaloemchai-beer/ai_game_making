import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, useNoise } from '../forest';
import { noise2 } from '../map';
import { CITIES } from '../cities';
import { ashlar, loreStone, type CityPlan, type SealSite, type Site } from './citykit';

/** Cinderhold: a city of smiths in the bowl of a volcano. A ring of lava lies round the great forge, crossed by four
 *  bridges; four channels run out from it to the rim, crossed by the ring road. Furnaces stand west, north and east. */
const R = 56, MOAT = 24, HALF = 3, ROAD = 41, CH = 2.1; // moat radius and half-width, ring road, channel half-width
const LORE = [{ x: 16.5, z: 46 }, { x: -46, z: -17 }, { x: 45, z: -18 }];
const FURNACES = [{ x: -49, z: 0 }, { x: 0, z: -49 }, { x: 49, z: 0 }];

/** Distance into lava (positive inside it), bridges taken out. */
function lava(x: number, z: number) {
  const d = Math.hypot(x, z), moat = HALF - Math.abs(d - MOAT);
  let out = -99;
  if (d < MOAT + HALF + 0.6) out = Math.min(moat, Math.max(Math.min(Math.abs(x), Math.abs(z)) - 2.4, -9));
  if (d > MOAT) { const u = (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2, v = Math.abs(Math.abs(x) - Math.abs(z)) * Math.SQRT1_2; out = Math.max(out, Math.min(CH - v, u - MOAT, Math.abs(d - ROAD) - 2.5)); }
  return out;
}

export function buildFireCity(site: Site): CityPlan {
  const { rnd: r, scene, solids } = site, BAS = 0xb9aaa6, IRON = 0x3a3032, COPPER = 0xa85a34, HOT = 0xff7a22;
  scene.fog = new THREE.Fog(0x74382a, 16, 160);
  // Lit from below as much as above: the hemisphere's ground colour is the lava's.
  const shade = site.light(0xc4b0c0, 0xe0703a, 2.2, 0xffb888, 3.6, [-26, 34, 24]);
  site.sky([-26, 34, 24], `
    c = mix(vec3(0.34, 0.11, 0.05), vec3(0.055, 0.04, 0.065), pow(h, 0.5)) + vec3(1.0, 0.36, 0.1) * (pow(s, 4.0) * 0.3 + pow(s, 40.0) * 0.5);
    float a = cl(p * 0.8 + uT * 0.012), b = cl((p + vec2(0.1, 0.14)) * 0.8 + uT * 0.012); c = mix(c, mix(vec3(0.035, 0.025, 0.035), vec3(0.62, 0.19, 0.07), clamp(0.35 + (a - b) * 6.0, 0.0, 1.0)), smoothstep(0.34, 0.6, a) * smoothstep(0.0, 0.2, d.y) * 0.93);
    vec3 V = normalize(vec3(0.0, 0.46, -1.0)); c += vec3(1.0, 0.25, 0.05) * pow(max(0.0, dot(d, V)), 14.0) * 0.5;`);
  const rock = new THREE.Color(0x5a4c4c), ash = new THREE.Color(0x80706a), glow = new THREE.Color(0xb8431a), pave = new THREE.Color(0xa08c82);
  site.ground(96, 120, (x, z, c) => {
    const d = Math.hypot(x, z), L = lava(x, z), way = Math.min(Math.min(Math.abs(x), Math.abs(z)) - 2.6, Math.abs(d - ROAD) - 2.6, d - 19);
    c.copy(rock).lerp(ash, noise2(x * 0.2, z * 0.2)).lerp(pave, d < R ? Math.min(1, Math.max(0, 0.6 - way)) * 0.8 : 0).lerp(glow, Math.min(1, Math.max(0, (L + 1.5) / 1.5)) * 0.75);
  }, (x, z) => { const d = Math.hypot(x, z); return (d > R ? Math.min(30, ((d - R) * 0.42) ** 1.4) * (0.7 + 0.6 * noise2(x * 0.12, z * 0.12)) : 0) - Math.min(1, Math.max(0, lavaBed(x, z) + 0.5)) * 1.1; });

  // Lava: crusted plates over white heat, flowing outward.
  const lm = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: site.clock, uNoiseTex: { value: null } }, fog: true,
    vertexShader: '#include <fog_pars_vertex>\nvarying vec3 vW; void main(){ vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <fog_pars_fragment>
      varying vec3 vW; uniform float uT; ${NOISE_GLSL}
      void main(){ vec2 d = normalize(vW.xz + 0.001), p = vW.xz * 0.42 - d * uT * 0.16; float n = dFbm(p + dFbm(p * 0.6 + uT * 0.02) * 0.8), m = dNoise(p * 3.1 + 4.0), e = abs(n - 0.5) * 2.0;
        float crack = 1.0 - smoothstep(0.02, 0.28, e + m * 0.1), plate = smoothstep(0.35, 0.75, n + m * 0.2);
        vec3 c = mix(vec3(0.95, 0.20, 0.02), vec3(0.10, 0.025, 0.02), plate * 0.85); c = mix(c, vec3(2.0, 0.85, 0.18), crack); c *= 0.9 + 0.12 * sin(uT * 0.9 + vW.x * 0.2);
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  useNoise(lm);
  const flat: THREE.BufferGeometry[] = [new THREE.RingGeometry(MOAT - HALF - 0.8, MOAT + HALF + 0.8, 96, 2).rotateX(-Math.PI / 2)];
  for (let i = 0; i < 4; i++) flat.push(new THREE.PlaneGeometry(40, CH * 2 + 1.4, 40, 2).rotateX(-Math.PI / 2).translate(MOAT + 20, -0.01, 0).rotateY(Math.PI / 4 + (i * Math.PI) / 2));
  const pool = new THREE.Mesh(mergeGeometries(flat)!, lm); pool.position.y = -0.36; site.land.add(pool);
  for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283; if (lava(Math.cos(a) * MOAT, Math.sin(a) * MOAT) > 1) site.halo(Math.cos(a) * MOAT, 0.5, Math.sin(a) * MOAT, 7, 0.3, 0.07, 0.01); }
  for (let i = 0; i < 4; i++) for (const d of [32, 36, 46, 51]) { const a = Math.PI / 4 + (i * Math.PI) / 2; site.halo(Math.cos(a) * d, 0.4, Math.sin(a) * d, 5, 0.28, 0.065, 0.01); }

  // Bridges: slabs of dressed basalt with chained posts and fire bowls.
  const bowl = (x: number, z: number, y: number, s = 1) => {
    site.kit('wood', x, z, 0, y).add(new THREE.LatheGeometry([[0.05, 0], [0.34, 0.16], [0.46, 0.4], [0.4, 0.4], [0.3, 0.22], [0.02, 0.16]].map(([a, b]) => new THREE.Vector2(a * s, b * s)), 10), IRON);
    site.kit('glow', x, z, 0, y).add(new THREE.ConeGeometry(0.27 * s, 0.9 * s, 7), HOT, 0, 0.68 * s, 0).add(new THREE.ConeGeometry(0.14 * s, 0.6 * s, 6), 0xffd27a, 0, 0.58 * s, 0);
    site.halo(x, y + 0.7 * s, z, 3.4 * s, 0.85, 0.34, 0.07);
  };
  const bridge = (x: number, z: number, yaw: number, len: number, w: number) => {
    const k = site.kit('stone', x, z, yaw);
    for (let i = 0; i < Math.round(len / 1.1); i++) k.add(ashlar(new THREE.BoxGeometry(1.04, 0.42, w * 2, 2, 1, 4), 0.03, 2, 0.3), BAS, -len / 2 + 0.55 + i * 1.1, -0.17, 0);
    for (const s of [-1, 1]) for (const e of [-1, 0, 1]) {
      const lx = (e * (len - 0.8)) / 2, px = x + Math.cos(yaw) * lx + Math.sin(yaw) * s * w, pz = z - Math.sin(yaw) * lx + Math.cos(yaw) * s * w;
      k.add(ashlar(new THREE.BoxGeometry(0.5, 1.3, 0.5, 2, 3, 2), 0.03, 2, 0.26), BAS, lx, 0.5, s * w);
      if (e) bowl(px, pz, 1.12, 0.8);
      if (e < 1) site.kit('wood', x, z, yaw).pole(IRON, [lx, 0.95, s * w], [lx + (len - 0.8) / 4, 0.62, s * w], 0.045).pole(IRON, [lx + (len - 0.8) / 4, 0.62, s * w], [lx + (len - 0.8) / 2, 0.95, s * w], 0.045);
    }
  };
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, b = a + Math.PI / 4; bridge(Math.cos(a) * MOAT, Math.sin(a) * MOAT, -a, HALF * 2 + 1.6, 2.5); bridge(Math.cos(b) * ROAD, Math.sin(b) * ROAD, -b + Math.PI / 2, CH * 2 + 1.8, 2.6); }

  // Houses: battered basalt blocks with a lit forge inside, copper caps and stout chimneys.
  const house = (x: number, z: number, w: number, d: number, h: number, tiers: number) => {
    const yaw = Math.atan2(-x, -z), st = site.kit('stone', x, z, yaw), wd = site.kit('wood', x, z, yaw), gl = site.kit('glow', x, z, yaw);
    solids.push({ x, z, w: w + 0.4, d: d + 0.4, yaw });
    let y = 0, k = 1;
    for (let t = 0; t < tiers; t++) {
      const H = h * (t ? 0.62 : 1), W = w * k, D = d * k;
      st.add(ashlar(new THREE.CylinderGeometry(0.62, 0.7071, 1, 4, 5).rotateY(Math.PI / 4).scale(W, H, D), 0.07, 1.5, 0.26), t % 2 ? 0xa89490 : BAS, 0, y + H / 2, 0);
      wd.box(COPPER, W * 0.94, 0.2, D * 0.94, 0, y + H, 0);
      for (const s of [-1, 1]) for (const e of t ? [-0.22, 0.22] : [0.26]) { gl.box(HOT, W * 0.13, H * 0.32, 0.05, s * W * Math.abs(e), y + H * 0.55, D * 0.46, -0.1); gl.box(HOT, 0.05, H * 0.32, D * 0.13, s * W * 0.465, y + H * 0.55, D * e, 0, 0, s * 0.1); }
      for (const s of [-1, 1]) wd.box(IRON, 0.16, H * 0.98, 0.2, s * W * 0.42, y + H / 2, D * 0.455, -0.11, 0, s * -0.1);
      y += H; k *= 0.74;
    }
    // Door: an iron arch with the forge burning behind it.
    const a = new THREE.Shape(); a.moveTo(-0.62, 0); a.lineTo(0.62, 0); a.lineTo(0.62, 1.15); a.absarc(0, 1.15, 0.62, 0, Math.PI, false);
    wd.add(new THREE.ExtrudeGeometry(a, { depth: 0.22, bevelEnabled: false }), IRON, 0, 0, d * 0.49); gl.add(new THREE.ShapeGeometry(a), 0xff5a14, 0, 0.02, d * 0.49 + 0.235, 0, 0, 0, 0.76, 0.84, 1);
    site.halo(x + Math.sin(yaw) * (d * 0.5 + 0.7), 0.9, z + Math.cos(yaw) * (d * 0.5 + 0.7), 3.6, 0.6, 0.18, 0.03);
    wd.add(new THREE.ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4).scale(w * k * 1.35, h * 0.34, d * k * 1.35), COPPER, 0, y + h * 0.17 + 0.08, 0);
    const cx = w * 0.3, cz = -d * 0.22; st.add(new THREE.CylinderGeometry(0.34, 0.5, y * 0.7 + 1.6, 8), 0x5a4a48, cx, y * 0.55 + 0.8, cz); wd.add(new THREE.CylinderGeometry(0.44, 0.44, 0.22, 8), IRON, cx, y * 0.9 + 1.5, cz); gl.add(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 8), 0xff8a2a, cx, y * 0.9 + 1.64, cz);
  };
  for (let q = 0; q < 4; q++) for (const s of [-1, 1]) {
    const card = (q * Math.PI) / 2;
    for (const [off, d, w, h, t] of [[0.2, 32.8, 5, 3.4, 2], [0.48, 33, 4.6, 3, 1], [0.155, 48.5, 5.4, 4.2, 3], [0.31, 49.5, 5, 3.4, 2], [0.47, 50, 5.4, 4.6, 3], [0.62, 50, 4.6, 3, 2]]) {
      const a = card + s * off, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (FURNACES.some((f) => Math.hypot(x - f.x, z - f.z) < 7.6) || (z > 40 && Math.abs(x) < 6.5) || LORE.some((l) => Math.hypot(x - l.x, z - l.z) < 4.2)) continue;
      house(x, z, w, w * 0.92, h * (0.9 + r() * 0.35), t);
    }
  }
  // Street lamps on the ring road and avenues; stacks of ingots and anvils outside the doors.
  for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283 + 0.13, d = ROAD + (i % 2 ? 3.1 : -3.1), x = Math.cos(a) * d, z = Math.sin(a) * d; if (lava(x, z) > -1 || Math.min(Math.abs(x), Math.abs(z)) < 3.4) continue; site.kit('wood', x, z).pole(IRON, [0, 0, 0], [0, 2.5, 0], 0.11, 0.07); bowl(x, z, 2.45, 0.75); solids.push({ x, z, r: 0.2 }); }
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.283, d = (i % 2 ? 37.4 : 44.8) + r() * 0.7, x = Math.cos(a) * d, z = Math.sin(a) * d; if (lava(x, z) > -1.4 || Math.min(Math.abs(x), Math.abs(z)) < 4) continue;
    const k = site.kit('wood', x, z, r() * 6);
    if (i % 3) for (let j = 0; j < 9; j++) k.box(j % 4 === 0 ? 0xc87a3a : 0x6a5654, 0.6, 0.13, 0.2, (j % 3 - 1) * 0.04, 0.07 + Math.floor(j / 3) * 0.135, (j % 3 - 1) * 0.23, 0, Math.floor(j / 3) % 2 ? Math.PI / 2 : 0);
    else k.box(0x4a3a2c, 0.5, 0.42, 0.5, 0, 0.2, 0).box(0x55505a, 0.28, 0.2, 0.28, 0, 0.5, 0).box(0x6a6570, 0.95, 0.2, 0.32, 0, 0.68, 0);
  }
  // Basalt columns crowding the foot of the crater wall.
  const cols: Parameters<Site['scatter']>[2] = [];
  for (let i = 0; i < 560; i++) { const a = r() * 6.283, d = R - 0.6 + r() ** 1.6 * 13, x = Math.cos(a) * d, z = Math.sin(a) * d, L = (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2, v = Math.abs(Math.abs(x) - Math.abs(z)) * Math.SQRT1_2; if ((z > 40 && z < R + 1.5 && Math.abs(x) < 5) || (v < 3 && L < R + 5)) continue; const h = 1.5 + (d - R + 1) * 0.75 + r() * 4; cols.push({ x, z, y: h / 2 - 0.6, s: [0.75 + r() * 0.45, h, 0.75 + r() * 0.45], ry: 0.2, c: new THREE.Color().setHSL(0.02, 0.1, 0.22 + r() * 0.12) }); }
  site.scatter(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshLambertMaterial({ flatShading: true }), cols, true);
  site.peaks(98, 17, [34, 62], 19, (y, n, c) => { c.setRGB(0.07 + n * 0.05, 0.05 + n * 0.03, 0.055 + n * 0.03); if (n > 0.7 && y < 0.6) c.setRGB(0.9, 0.2, 0.03); }, (a) => Math.sin(a) < -0.86);
  // The mountain itself, behind the north furnace, spilling fire.
  { const H = 92, g = new THREE.CylinderGeometry(9, 62, H, 44, 26, true), q = g.attributes.position, col = new Float32Array(q.count * 3), c = new THREE.Color();
    for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i) / H + 0.5, z = q.getZ(i), a = Math.atan2(z, x), f = 1 + (noise2(a * 5 + 20, y * 4) - 0.5) * 0.35 + (noise2(a * 17 + 9, y * 11) - 0.5) * 0.14, run = noise2(a * 8 + 3 + Math.sin(y * 9) * 0.25, 2.5); q.setXYZ(i, x * f, (y ** 1.35) * H - 2, z * f); const n = noise2(a * 22, y * 18); c.setRGB(0.085 + n * 0.05, 0.06 + n * 0.035, 0.065 + n * 0.035); if (run > 0.73 - y * 0.12) c.setRGB(1.5, 0.34 + n * 0.2, 0.05); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })); m.position.set(0, 0, -142); site.land.add(m); site.halo(0, 92, -142, 90, 0.9, 0.26, 0.05); }

  // The great forge on its island: stepped floor, four pillars with fire at their heads, a crown of iron, the anvil.
  for (const [rad, y] of [[17.5, 0.04], [9, 0.16], [5, 0.34]]) site.kit('stone', 0, 0).add(ashlar(new THREE.CylinderGeometry(rad, rad + 0.3, 0.2, 40, 1), 0.03, 1.2, 0.3), 0x9a8580, 0, y, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a) * 9.5, z = Math.sin(a) * 9.5, st = site.kit('stone', x, z, -a); solids.push({ x, z, r: 1.6 });
    st.add(ashlar(new THREE.CylinderGeometry(1, 1.6, 11, 6, 8), 0.1, 1.2, 0.28), BAS, 0, 5.5, 0, 0, 0, 0.09).box(0x8a7672, 3.4, 0.7, 3.4, 0, 0.35, 0); bowl(x * 0.92, z * 0.92, 10.9, 2.4);
    site.kit('wood', x, z, -a).pole(COPPER, [-0.4, 10.2, 0], [-5.4, 14.4, 0], 0.42, 0.3).add(new THREE.TorusGeometry(1.35, 0.16, 6, 14).rotateX(Math.PI / 2), COPPER, -0.2, 3.2, 0).add(new THREE.TorusGeometry(1.15, 0.14, 6, 14).rotateX(Math.PI / 2), COPPER, -0.45, 7.6, 0);
  }
  site.kit('wood', 0, 0).add(new THREE.TorusGeometry(4.2, 0.42, 8, 40).rotateX(Math.PI / 2), COPPER, 0, 14.6, 0);
  site.kit('stone', 0, 0).box(0x6a5f66, 3.4, 0.75, 1.5, 0, 1.75, 0).box(0x5d535a, 1.5, 0.9, 1.1, 0, 1, 0).box(0x6a5f66, 2.5, 0.35, 1.5, 0, 0.6, 0); solids.push({ x: 0, z: 0, r: 2.2 });

  // Furnaces: squat towers with a mouth that lights when the fire is back.
  const seals: SealSite[] = FURNACES.map((f) => {
    const yaw = Math.atan2(-f.x, -f.z), g = new THREE.Group(); g.position.set(f.x, 0, f.z); g.rotation.y = yaw; site.land.add(g);
    const bx = f.x - Math.sin(yaw) * 2.6, bz = f.z - Math.cos(yaw) * 2.6, st = site.kit('stone', bx, bz, yaw); solids.push({ x: bx, z: bz, r: 2.5 });
    st.add(ashlar(new THREE.CylinderGeometry(1.5, 2.7, 6.4, 8, 6), 0.1, 1.4, 0.28), BAS, 0, 3.2, 0).add(new THREE.CylinderGeometry(0.75, 1, 4, 8), 0x5a4a48, 0, 8, 0);
    const wd = site.kit('wood', bx, bz, yaw); for (const [y, q] of [[1, 2.62], [3.2, 2.2], [5.4, 1.78]]) wd.add(new THREE.TorusGeometry(q, 0.13, 6, 24).rotateX(Math.PI / 2), COPPER, 0, y, 0);
    const mouth = new THREE.Shape(); mouth.moveTo(-0.95, 0); mouth.lineTo(0.95, 0); mouth.lineTo(0.95, 1.1); mouth.absarc(0, 1.1, 0.95, 0, Math.PI, false);
    wd.add(new THREE.ExtrudeGeometry(mouth, { depth: 0.5, bevelEnabled: false }), IRON, 0, 0.3, 2.25);
    const fire = new THREE.MeshBasicMaterial({ color: 0x1a0e12 }), m = new THREE.Mesh(new THREE.ShapeGeometry(mouth).scale(0.8, 0.84, 1), fire); m.position.set(0, 0.36, 0.2);
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.6, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a2a).multiplyScalar(1.6) })); top.position.set(0, 11, -2.6);
    g.add(m, top);
    return { x: f.x, z: f.z, y: 1.6, obj: g, hp: 0, set: (on) => { fire.color.setHex(on ? 0xff7a1e : 0x1a0e12).multiplyScalar(on ? 1.7 : 1); top.visible = on; } };
  });
  for (const l of LORE) loreStone(site, l, 0x9a8580);
  const heart = site.heart(0, 0, 4.4, 0xff5a1a, new THREE.IcosahedronGeometry(0.8, 0));
  site.motes(340, 0.055, [1, 0.45, 0.12], [0.35, 1.1, 0.2], true); site.motes(130, 0.05, [0.2, 0.17, 0.17], [0.5, -0.5, 0.2], false);
  return {
    title: CITIES.fire.name, R, gate: { x: 0, z: 52.6 }, spawn: { x: 0, z: 46.6 }, pillar: { x: 3, z: 14.4 }, heart: { x: 0, z: 0, y: 4.4 }, seals, lore: LORE, solids, fog: [0x74382a, 16, 160], skin: [0xff9a70, 0xe04a10],
    bar: (x, z) => Math.max(Math.hypot(x, z) - R + 1, lava(x, z) + 0.35),
    roam: [{ x: 3, z: 33 }, { x: -33, z: 3 }, { x: 24, z: -32 }, { x: -12, z: 4 }, { x: 11, z: -5 }, { x: 37, z: 12 }],
    update(_dt, t, awake, kp) { shade(kp); heart(t, awake); seals.forEach((s) => { const f = s.obj.children[1]; if (f.visible) f.scale.set(1 + Math.sin(t * 7 + s.x) * 0.1, 1 + Math.sin(t * 9.3 + s.z) * 0.14, 1 + Math.cos(t * 7) * 0.1); }); },
  };
}
/** Like `lava`, without the bridges: how deep the bed lies under them. */
function lavaBed(x: number, z: number) {
  const d = Math.hypot(x, z), v = Math.abs(Math.abs(x) - Math.abs(z)) * Math.SQRT1_2;
  return Math.max(HALF - Math.abs(d - MOAT), d > MOAT && d < R + 8 ? CH - v : -9);
}
