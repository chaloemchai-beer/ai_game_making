import * as THREE from 'three';
import { NOISE_GLSL, useNoise } from '../forest';
import { haloTexture } from '../kit';
import { noise2 } from '../map';
import { CITIES } from '../cities';
import { ashlar, loreStone, type CityPlan, type SealSite, type Site } from './citykit';

/** Rimeholt: a white city stopped mid-winter. Six avenues run from a frozen canal and the crystal hall at its centre to
 *  the old walls; the hearths stand at the ends of three of them. Steep snow-loaded roofs, warm windows, aurora. */
const R = 56, CANAL = 21, ROAD = 38;
const AV = Array.from({ length: 6 }, (_, i) => Math.PI / 2 + (i * Math.PI) / 3); // the first runs south, to the gate
const HEARTHS = [2, 3, 4].map((i) => ({ x: Math.cos(AV[i]) * 47, z: Math.sin(AV[i]) * 47 }));
const LORE = [{ x: 22.5, z: 36.5 }, { x: -47, z: 10.5 }, { x: 29, z: -17.4 }];

/** Distance to the nearest avenue's middle. */
const avenue = (x: number, z: number) => Math.min(...AV.map((a) => { const u = x * Math.cos(a) + z * Math.sin(a); return u < 0 ? 99 : Math.abs(-x * Math.sin(a) + z * Math.cos(a)); }));

export function buildIceCity(site: Site): CityPlan {
  const { rnd: r, scene, solids } = site, WHITE = 0xd8e2ec, SNOW = 0xf6fbff, BLUE = 0x4f7fb4, TIMBER = 0x5a4a48, WARM = 0xffc070;
  scene.fog = new THREE.Fog(0x7ea4d4, 22, 175);
  const shade = site.light(0x9cc0f4, 0x5c78a8, 1.35, 0xffd8ae, 2.3, [30, 26, 22]);
  site.sky([30, 26, 22], `
    c = mix(vec3(0.50, 0.66, 0.84), vec3(0.035, 0.09, 0.26), pow(h, 0.5)) + vec3(1.0, 0.78, 0.55) * (pow(s, 5.0) * 0.25 + pow(s, 50.0) * 0.6);
    if (d.y > 0.02) { // curtains of aurora, folded and rising
      for (int i = 0; i < 3; i++) { float f = float(i), w = dFbm(p * 0.55 + vec2(f * 3.7 + uT * 0.012, uT * 0.008)), band = p.y * 0.5 + (w - 0.5) * 2.6 + f * 0.55 - 0.2, k = exp(-band * band * 16.0), ray = 0.55 + 0.45 * dNoise(vec2(p.x * 9.0 + w * 7.0 + uT * 0.12, f));
        c += mix(vec3(0.10, 0.85, 0.55), vec3(0.45, 0.30, 0.95), clamp(h * 1.5 + f * 0.2 - 0.2, 0.0, 1.0)) * k * ray * 0.5 * smoothstep(0.04, 0.3, d.y); }
      c += vec3(1.0) * step(0.985, dNoise(p * 60.0)) * smoothstep(0.35, 0.8, h) * 0.5; }
    float a = cl(p * 0.7 + uT * 0.004); c = mix(c, vec3(0.80, 0.87, 0.97), smoothstep(0.55, 0.8, a) * smoothstep(0.0, 0.16, d.y) * 0.5);`);
  const snow = new THREE.Color(0xdfeaf6), drift = new THREE.Color(0xb4cbe6), slab = new THREE.Color(0x7688a0), ice = new THREE.Color(0x6aa6cf);
  site.ground(98, 104, (x, z, c) => {
    const d = Math.hypot(x, z), way = Math.min(avenue(x, z) - 2.2, Math.abs(d - ROAD) - 2.2, d - 15);
    c.copy(snow).lerp(drift, noise2(x * 0.16, z * 0.16) * 0.8); if (d < R) c.lerp(slab, Math.min(1, Math.max(0, 0.6 - way + (noise2(x, z) - 0.6) * 1.6)) * 0.75);
    c.lerp(ice, Math.min(1, Math.max(0, 3.4 - Math.abs(d - CANAL))));
  }, (x, z) => { const d = Math.hypot(x, z); return d > R + 1 ? Math.min(26, ((d - R - 1) * 0.36) ** 1.4) * (0.7 + 0.6 * noise2(x * 0.1, z * 0.1)) : -0.12 * Math.min(1, Math.max(0, 3 - Math.abs(d - CANAL))); });

  // The canal, frozen clear: deep blue, white cracks, a skin of light from the sky.
  const im = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNoiseTex: { value: null } }, fog: true,
    vertexShader: '#include <fog_pars_vertex>\nvarying vec3 vP, vW; void main(){ vP = position; vW = (modelMatrix * vec4(position, 1.0)).xyz; vec4 mvPosition = viewMatrix * vec4(vW, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <fog_pars_fragment>
      varying vec3 vP, vW; ${NOISE_GLSL}
      void main(){ vec3 I = normalize(vW - cameraPosition); vec2 p = vP.xz, deep = p + I.xz / max(0.15, -I.y) * 0.7; float f = pow(clamp(1.0 + I.y, 0.0, 1.0), 3.0);
        float c1 = 1.0 - smoothstep(0.0, 0.03, abs(dFbm(p * 0.35) - 0.5)), c2 = 1.0 - smoothstep(0.0, 0.05, abs(dFbm(deep * 0.5 + 7.0) - 0.5)), b = dFbm(deep * 0.3);
        vec3 c = mix(vec3(0.02, 0.12, 0.26), vec3(0.14, 0.42, 0.62), b) + c2 * 0.16 + c1 * 0.5; c = mix(c, vec3(0.62, 0.78, 0.95), f * 0.75); c = mix(c, vec3(0.88, 0.94, 1.0), smoothstep(0.6, 0.75, dFbm(p * 0.22 + 4.0)) * 0.7);
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  useNoise(im);
  const canal = new THREE.Mesh(new THREE.RingGeometry(CANAL - 3, CANAL + 3, 90, 1).rotateX(-Math.PI / 2), im); canal.position.y = 0.03; site.land.add(canal);

  // Ice crystals: six-sided spires, clear at the edge and blue at the heart.
  const cm = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, fog: true,
    vertexShader: '#include <fog_pars_vertex>\nvarying vec3 vN, vV; varying float vY; void main(){ vec4 q = instanceMatrix * vec4(position, 1.0); vY = position.y; vN = normalize(normalMatrix * mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))); vec4 mvPosition = modelViewMatrix * q; vV = normalize(-mvPosition.xyz); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <fog_pars_fragment>
      varying vec3 vN, vV; varying float vY;
      void main(){ float f = pow(1.0 - min(1.0, abs(dot(normalize(vN), normalize(vV)))), 1.6), l = 0.5 + 0.5 * dot(normalize(vN), normalize((viewMatrix * vec4(0.65, 0.56, 0.48, 0.0)).xyz));
        vec3 c = mix(vec3(0.08, 0.30, 0.56), vec3(0.45, 0.78, 0.98), l) * (0.42 + 0.5 * vY) + vec3(0.5, 0.8, 1.0) * f * 0.5; c = mix(vec3(0.6, 0.74, 0.92), c, smoothstep(0.0, 0.1, vY));
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  const spire = new THREE.CylinderGeometry(0.82, 1, 0.78, 6, 1).translate(0, 0.39, 0).toNonIndexed(), tip = new THREE.ConeGeometry(0.82, 0.22, 6, 1).translate(0, 0.89, 0).toNonIndexed(), cg = new THREE.BufferGeometry();
  for (const k of ['position', 'normal'] as const) cg.setAttribute(k, new THREE.Float32BufferAttribute([...spire.attributes[k].array, ...tip.attributes[k].array], 3)); cg.computeVertexNormals();
  const crystals: Parameters<Site['scatter']>[2] = [];
  const cluster = (x: number, z: number, n: number, h: number, solid = 0) => { for (let i = 0; i < n; i++) { const a = i * 2.4 + x, q = i ? 0.4 + r() * 0.45 : 1, w = h * 0.11 * (0.7 + q * 0.5), d = i ? h * (0.09 + r() * 0.12) : 0; crystals.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, y: -0.2, s: [w, h * q, w], ry: r() * 6, rx: i ? Math.sin(a) * 0.34 : 0, rz: i ? -Math.cos(a) * 0.34 : (r() - 0.5) * 0.08 }); } if (solid) solids.push({ x, z, r: solid }); };

  // Houses: white stone under steep gables heaped with snow, blue ridge tiles, lit windows, icicles at the eaves.
  const icicles: Parameters<Site['scatter']>[2] = [];
  const house = (x: number, z: number, w: number, d: number, h: number, yaw: number) => {
    const wall = site.kit('wall', x, z, yaw), st = site.kit('stone', x, z, yaw), wd = site.kit('wood', x, z, yaw), pt = site.kit('paint', x, z, yaw), gl = site.kit('glow', x, z, yaw), W = w / 2, D = d / 2, P = h + w * 0.95;
    solids.push({ x, z, w: w + 0.3, d: d + 0.3, yaw });
    wall.add(new THREE.ExtrudeGeometry(new THREE.Shape([[-W, 0], [W, 0], [W, h], [0, P], [-W, h]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: d, bevelEnabled: false }).translate(0, 0, -D), WHITE);
    st.add(ashlar(new THREE.BoxGeometry(w + 0.3, 0.8, d + 0.3, 8, 2, 8), 0.05, 2, 0.5), 0xb8c4d4, 0, 0.3, 0);
    const L = Math.hypot(W + 0.5, P - h + 0.5), tilt = Math.atan2(P - h + 0.5, W + 0.5);
    for (const s of [-1, 1]) {
      const mx = s * (W + 0.5) / 2, my = P + 0.16 - (P - h + 0.5) / 2;
      wd.box(BLUE, L, 0.16, d + 1, mx, my, 0, 0, 0, -s * tilt);
      const g = new THREE.BoxGeometry(L * 0.96, 0.3, d + 1.05, 7, 1, 9), q = g.attributes.position; // snow, slumped and uneven
      for (let i = 0; i < q.count; i++) if (q.getY(i) > 0) q.setY(i, 0.12 + noise2(q.getX(i) * 0.8 + x, q.getZ(i) * 0.7 + z) * 0.34); g.computeVertexNormals();
      pt.add(g, SNOW, mx, my + 0.2, 0, 0, 0, -s * tilt);
      const c = Math.cos(yaw), n = Math.sin(yaw); for (let i = 0; i < 9; i++) { const lx = s * (W + 0.5), lz = (i / 8 - 0.5) * d; icicles.push({ x: x + lx * c + lz * n, z: z - lx * n + lz * c, y: h - 0.42, s: [1, 0.4 + r() * 1.1, 1], rx: Math.PI }); }
    }
    pt.add(new THREE.CapsuleGeometry(0.22, d + 0.7, 4, 8).rotateX(Math.PI / 2), SNOW, 0, P + 0.3, 0);
    for (const e of [-1, 1]) {
      const f = e * (D + 0.03); for (const a of [-W, W]) wd.box(TIMBER, 0.2, h, 0.2, a, h / 2, e * D); wd.box(TIMBER, w + 0.2, 0.18, 0.14, 0, h, f);
      const rows = Math.max(1, Math.floor(h / 2.1));
      for (let q = 0; q < rows; q++) for (const a of rows > 1 || e < 0 ? [-0.5, 0.5] : [0.52]) { if (!q && e > 0 && a < 0) continue; const wy = 1.45 + q * 2.1; gl.add(new THREE.CapsuleGeometry(0.3, 0.55, 3, 10).scale(1, 1, 0.12), r() < 0.82 ? WARM : 0x6f93b8, a * W, wy, f); pt.box(SNOW, 0.85, 0.12, 0.24, a * W, wy - 0.68, f + e * 0.08); }
      gl.add(new THREE.CircleGeometry(0.34, 16), WARM, 0, h + w * 0.34, f + e * 0.02, 0, e < 0 ? Math.PI : 0); wd.add(new THREE.TorusGeometry(0.38, 0.07, 6, 18), TIMBER, 0, h + w * 0.34, f);
    }
    const a = new THREE.Shape(); a.moveTo(-0.5, 0); a.lineTo(0.5, 0); a.lineTo(0.5, 1.2); a.absarc(0, 1.2, 0.5, 0, Math.PI, false); wd.add(new THREE.ExtrudeGeometry(a, { depth: 0.1, bevelEnabled: false }), 0x3a6a9a, -W * 0.45, 0.1, D); pt.box(SNOW, 1.4, 0.24, 0.8, -W * 0.45, 0.08, D + 0.5);
    st.add(ashlar(new THREE.BoxGeometry(0.7, P * 0.55, 0.7, 2, 5, 2), 0.04, 2, 0.45), 0xa8b4c4, W * 0.5, P * 0.78, -D * 0.45); pt.box(SNOW, 0.85, 0.2, 0.85, W * 0.5, P * 1.06, -D * 0.45);
    const fx = Math.sin(yaw) * (D + 0.8), fz = Math.cos(yaw) * (D + 0.8); site.halo(x + fx, 1.6, z + fz, 3.2, 0.42, 0.24, 0.09);
  };
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) for (const [off, d, w, dp, h] of [[0.2, 29.6, 4.6, 5.2, 3], [0.42, 29.6, 4.2, 5, 4.6], [0.14, 46.5, 5, 5.6, 5.2], [0.28, 47, 4.4, 5.2, 3.2], [0.42, 46.6, 4.8, 5.6, 6.6]]) {
    const a = AV[i] + s * off, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (HEARTHS.some((q) => Math.hypot(x - q.x, z - q.z) < 6.6) || LORE.some((q) => Math.hypot(x - q.x, z - q.z) < 4) || r() < 0.06) continue;
    house(x, z, w, dp, h * (0.9 + r() * 0.3), Math.atan2(-x, -z) + (d < 35 ? Math.PI : 0));
  }
  // Walls and blue-capped towers close the city.
  const N = 30; for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.283 + Math.PI / 2, x = Math.cos(a) * (R + 1.5), z = Math.sin(a) * (R + 1.5), yaw = -a + Math.PI / 2;
    if (i) { site.kit('stone', x, z, yaw).add(ashlar(new THREE.BoxGeometry(12.2, 6.5, 1.8, 10, 6, 2), 0.1, 1.2, 0.5), 0xb4c2d4, 0, 3, 0); site.kit('paint', x, z, yaw).box(SNOW, 12.2, 0.4, 2.1, 0, 6.35, 0); }
    if (i % 3 === 0 && i) { const q = a + 0.105, tx = Math.cos(q) * (R + 1.5), tz = Math.sin(q) * (R + 1.5), h = 11 + r() * 5; site.kit('stone', tx, tz).add(ashlar(new THREE.CylinderGeometry(2.1, 2.5, h, 14, 8), 0.08, 1.2, 0.52), 0xc0cede, 0, h / 2, 0); site.kit('wood', tx, tz).add(new THREE.ConeGeometry(2.9, 5.6, 14), BLUE, 0, h + 2.7, 0); site.kit('paint', tx, tz).add(new THREE.ConeGeometry(2.1, 3.9, 14), SNOW, 0, h + 3.75, 0).add(new THREE.TorusGeometry(2.6, 0.28, 6, 20).rotateX(Math.PI / 2), SNOW, 0, h + 0.1, 0); for (let w = 0; w < 5; w++) site.kit('glow', tx, tz).add(new THREE.CapsuleGeometry(0.26, 0.6, 3, 8), WARM, Math.cos(w * 1.256) * 2.15, h * 0.72, Math.sin(w * 1.256) * 2.15); }
  }
  for (const s of [-1, 1]) { const x = s * 4.2, z = R + 0.4; site.kit('stone', x, z).add(ashlar(new THREE.CylinderGeometry(1.5, 1.9, 10, 12, 8), 0.08, 1.2, 0.52), 0xc0cede, 0, 5, 0); site.kit('wood', x, z).add(new THREE.ConeGeometry(2.1, 4.4, 12), BLUE, 0, 12.1, 0); site.kit('paint', x, z).add(new THREE.ConeGeometry(1.5, 3.1, 12), SNOW, 0, 12.9, 0); solids.push({ x, z, r: 1.8 }); }

  // The south gate, shut for the winter: oak leaves, iron bands, snow blown up against them.
  { const z = R + 0.6, w = site.kit('wood', 0, z), p = site.kit('paint', 0, z); for (let i = -5; i <= 5; i++) w.box(i % 2 ? TIMBER : 0x6a5650, 0.62, 6.6, 0.4, i * 0.62, 3.3, 0); for (const y of [1.2, 3.4, 5.6]) w.box(0x39424e, 7, 0.34, 0.6, 0, y, 0); site.kit('stone', 0, z).box(0xc0cede, 8, 1.5, 1.6, 0, 7.4, 0); p.box(SNOW, 8.2, 0.4, 1.9, 0, 8.3, 0).add(new THREE.SphereGeometry(1, 12, 6, 0, 6.2832, 0, 1.5708), SNOW, -1.6, -0.1, -0.5, 0, 0, 0, 2.2, 1.1, 1.2).add(new THREE.SphereGeometry(1, 12, 6, 0, 6.2832, 0, 1.5708), SNOW, 1.9, -0.1, -0.5, 0, 0, 0, 1.9, 0.8, 1.1); }

  // Lamp posts along the avenues, snowed-in pines between the houses, ice breaking through at the corners.
  for (const a of AV) for (const d of [16.6, 26, 34, 42.4, 50]) for (const s of [-1, 1]) {
    const x = Math.cos(a) * d - Math.sin(a) * s * 3.1, z = Math.sin(a) * d + Math.cos(a) * s * 3.1; if (Math.abs(d - CANAL) < 3.6 || HEARTHS.some((q) => Math.hypot(x - q.x, z - q.z) < 4.5)) continue;
    site.kit('wood', x, z).pole(0x3c4656, [0, 0, 0], [0, 2.7, 0], 0.1, 0.06).add(new THREE.ConeGeometry(0.34, 0.3, 6), 0x3c4656, 0, 3.3, 0); site.kit('glow', x, z).add(new THREE.CapsuleGeometry(0.17, 0.2, 3, 8), WARM, 0, 2.95, 0); site.kit('paint', x, z).add(new THREE.ConeGeometry(0.3, 0.2, 6), SNOW, 0, 3.46, 0); site.halo(x, 2.95, z, 3.2, 0.6, 0.36, 0.14); solids.push({ x, z, r: 0.2 });
  }
  const pines: Parameters<Site['scatter']>[2] = [], caps: typeof pines = [];
  for (let i = 0; i < 2600 && pines.length < 3 * 150; i++) {
    const a = r() * 6.283, d = i % 3 ? R + 5 + r() * 30 : 24 + r() * 30, x = Math.cos(a) * d, z = Math.sin(a) * d; if ((d < R + 4 && (avenue(x, z) < 4.2 || Math.abs(d - ROAD) < 4)) || solids.some((q) => Math.hypot(q.x - x, q.z - z) < 4.6)) continue;
    const k = 0.8 + r() * 0.7, y = d > R + 1 ? Math.min(26, ((d - R - 1) * 0.36) ** 1.4) * (0.7 + 0.6 * noise2(x * 0.1, z * 0.1)) : 0; if (d < R) solids.push({ x, z, r: 0.5 });
    for (let t = 0; t < 3; t++) { const w = (1.9 - t * 0.5) * k; pines.push({ x, z, y: y + (1.6 + t * 1.35) * k, s: [w, 2.3 * k, w], ry: t + a }); caps.push({ x, z, y: y + (1.95 + t * 1.35) * k, s: [w * 0.86, 1.9 * k, w * 0.86], ry: t + a + 0.3 }); }
  }
  site.scatter(new THREE.ConeGeometry(1, 1, 8), new THREE.MeshLambertMaterial({ color: 0x27463f, flatShading: true }), pines, true);
  site.scatter(new THREE.ConeGeometry(1, 1, 8), new THREE.MeshLambertMaterial({ color: 0xeaf4ff, flatShading: true }), caps);
  for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = 25 + r() * 29, x = Math.cos(a) * d, z = Math.sin(a) * d; if (avenue(x, z) < 4.6 || Math.abs(d - ROAD) < 4.2 || solids.some((q) => Math.hypot(q.x - x, q.z - z) < 4.2)) continue; cluster(x, z, 5, 2.4 + r() * 3.4, 0.9); }

  // The crystal hall: six great spires leaning together over the heart, a ring of lesser ones behind.
  for (let i = 0; i < 6; i++) {
    const a = AV[i] + Math.PI / 6, x = Math.cos(a) * 11, z = Math.sin(a) * 11; solids.push({ x, z, r: 2.3 });
    crystals.push({ x, z, y: -0.4, s: [1.9, 27, 1.9], rx: -Math.sin(a) * 0.2, rz: Math.cos(a) * 0.2, ry: 0.3 }); cluster(Math.cos(a) * 12.8, Math.sin(a) * 12.8, 6, 8 + (i % 2) * 3);
    site.halo(x, 4, z, 9, 0.06, 0.2, 0.34);
  }
  for (const [q, y] of [[13.8, 0.06], [6.4, 0.2], [3.4, 0.38]]) site.kit('stone', 0, 0).add(ashlar(new THREE.CylinderGeometry(q, q + 0.3, 0.22, 36, 1), 0.03, 1.2, 0.5), 0xc4d2e2, 0, y, 0);
  site.scatter(cg, cm, crystals)!.frustumCulled = false;
  site.scatter(new THREE.ConeGeometry(0.075, 1, 5).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xcfeaff, emissive: 0x2a5a80 }), icicles);
  site.peaks(104, 20, [36, 78], 21, (y, n, c) => { const k = 0.34 + 0.5 * y + n * 0.16; c.setRGB(k * 0.78, k * 0.92, k * 1.12); if (n > 0.62 && y < 0.7) c.setRGB(0.16, 0.22, 0.33); });

  // Hearths: stone bowls under carved hoods, black until kindled.
  const seals: SealSite[] = HEARTHS.map((f) => {
    const yaw = Math.atan2(-f.x, -f.z), g = new THREE.Group(); g.position.set(f.x, 0, f.z); site.land.add(g);
    const st = site.kit('stone', f.x, f.z, yaw); solids.push({ x: f.x, z: f.z, r: 1.35 });
    st.add(ashlar(new THREE.CylinderGeometry(1.5, 1.7, 0.5, 12, 1), 0.04, 2, 0.5), 0xc4d2e2, 0, 0.25, 0).add(new THREE.LatheGeometry([[0.2, 0.4], [0.9, 0.7], [1.25, 1.35], [1.1, 1.35], [0.7, 1], [0.02, 0.9]].map(([a, b]) => new THREE.Vector2(a, b)), 14), 0x8a9ab0);
    for (const s of [-1, 1]) st.add(ashlar(new THREE.BoxGeometry(0.42, 4.2, 0.42, 2, 6, 2), 0.04, 2, 0.5), 0xc4d2e2, s * 1.6, 2.1, -0.4); site.kit('wood', f.x, f.z, yaw).box(BLUE, 4.3, 0.24, 1.8, 0, 4.4, -0.3); site.kit('paint', f.x, f.z, yaw).box(SNOW, 4.4, 0.32, 1.9, 0, 4.66, -0.3);
    const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3a).multiplyScalar(1.6) }), core = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe0a0).multiplyScalar(1.6) });
    const fire = new THREE.Group(), a = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2, 8), lit), b = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.3, 7), core), halo = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff9a40, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, map: haloTexture() }));
    a.position.y = 2; b.position.y = 1.7; halo.position.y = 2; halo.scale.setScalar(7); fire.add(a, b, halo);
    const rime = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), new THREE.MeshLambertMaterial({ color: 0x8fc4ea, emissive: 0x1a3a5a, flatShading: true })); rime.position.y = 1.35; rime.scale.y = 0.6;
    g.add(fire, rime);
    return { x: f.x, z: f.z, y: 1.8, obj: g, hp: 0, set: (on) => { fire.visible = on; rime.visible = !on; } };
  });
  for (const l of LORE) loreStone(site, l, 0xc4d2e2);
  const heart = site.heart(0, 0, 3.4, 0x7fd0ff, new THREE.OctahedronGeometry(0.85, 0));
  site.motes(420, 0.055, [0.97, 0.99, 1], [0.6, -1.3, 0.3], false, 0.7);
  return {
    title: CITIES.ice.name, R, gate: { x: 0, z: 52.6 }, spawn: { x: 0, z: 46.6 }, pillar: { x: 2.8, z: 15.4 }, heart: { x: 0, z: 0, y: 3.4 }, seals, lore: LORE, solids, fog: [0x7ea4d4, 22, 175], skin: [0xb8e0ff, 0x3a9ae0],
    bar: (x, z) => Math.max(Math.hypot(x, z) - R + 1.2, 1.1 - Math.hypot(x, z)),
    roam: [{ x: 3, z: 29 }, { x: -30, z: 14 }, { x: 33, z: 16 }, { x: -18, z: -33 }, { x: 20, z: -34 }, { x: 5, z: -5 }],
    update(_dt, t, awake, kp) { shade(kp); heart(t, awake); seals.forEach((s) => { const f = s.obj.children[0]; if (f.visible) f.children[0].scale.set(1 + Math.sin(t * 7 + s.x) * 0.1, 1 + Math.sin(t * 9 + s.z) * 0.16, 1); }); },
  };
}
