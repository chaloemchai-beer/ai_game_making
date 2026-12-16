import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OLD_TOWN, groundHeight, noise2 } from './map';

/**
 * Old town ruins: what's left of the world before the Blight. Concrete shells, a wrecked bus, two
 * cars, bent lamp posts and cracked asphalt, overgrown with moss and vines. Everything solid is one
 * merged, vertex-coloured mesh (one draw call); the road is one decal mesh; the relic is two small meshes.
 */
export class Ruins {
  readonly group = new THREE.Group();
  relicTaken = false;
  private relic: THREE.Mesh;
  private glow: THREE.Sprite;
  private disposables: { dispose(): void }[] = [];

  constructor(scene: THREE.Scene) {
    const parts: THREE.BufferGeometry[] = [];
    const B = new Builder(parts);
    let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    for (const [cx, cz, w, d, floors] of OLD_TOWN.buildings) building(B, rnd, cx, cz, w, d, floors, cz < OLD_TOWN.center.z ? 1 : -1);
    const [bus, carA, carB] = OLD_TOWN.wrecks;
    wreckBus(B, rnd, ...bus);
    wreckCar(B, rnd, carA[0], carA[1], carA[2], carA[3], carA[4], 0x7a3a30);
    wreckCar(B, rnd, carB[0], carB[1], carB[2], carB[3], carB[4], 0x3f5a6e);
    props(B, rnd);

    const geo = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
    this.disposables.push(geo, mat);

    this.group.add(this.road());
    this.group.add(this.busStopSign());

    // Relic: a sunstone floating over a stone plinth at the north end of the cross street.
    const r = OLD_TOWN.relic, ry = groundHeight(r.x, r.z);
    const plinthGeo = new THREE.CylinderGeometry(0.55, 0.7, 0.9, 8), plinthMat = new THREE.MeshLambertMaterial({ color: 0x8a867c });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(r.x, ry + 0.45, r.z); plinth.castShadow = true;
    const stoneGeo = new THREE.OctahedronGeometry(0.32, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc23a, emissiveIntensity: 1.6, roughness: 0.3 });
    this.relic = new THREE.Mesh(stoneGeo, stoneMat);
    this.relic.position.set(r.x, ry + 1.55, r.z);
    const glowTex = radialTexture();
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffd36a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
    this.glow = new THREE.Sprite(glowMat);
    this.glow.scale.setScalar(2.4);
    this.glow.position.copy(this.relic.position);
    this.group.add(plinth, this.relic, this.glow);
    this.disposables.push(plinthGeo, plinthMat, stoneGeo, stoneMat, glowTex, glowMat);

    scene.add(this.group);
  }

  update(t: number) {
    if (this.relicTaken) return;
    this.relic.rotation.y = t * 1.2;
    const y = groundHeight(OLD_TOWN.relic.x, OLD_TOWN.relic.z) + 1.55 + Math.sin(t * 2) * 0.12;
    this.relic.position.y = y; this.glow.position.y = y;
    this.glow.material.opacity = 0.65 + Math.sin(t * 3.1) * 0.15;
  }

  /** Near the relic and it's still there. */
  nearRelic(x: number, z: number) { return !this.relicTaken && Math.hypot(x - OLD_TOWN.relic.x, z - OLD_TOWN.relic.z) < 2.2; }

  takeRelic() { this.relicTaken = true; this.relic.visible = false; this.glow.visible = false; }

  reset() { this.relicTaken = false; this.relic.visible = true; this.glow.visible = true; }

  dispose() { for (const d of this.disposables) d.dispose(); this.group.removeFromParent(); }

  /** Cracked asphalt over the streets: alpha-tested, so moss and dirt show through the holes. */
  private road() {
    const tex = asphaltTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const strip = (x0: number, z0: number, x1: number, z1: number, alongX: boolean, seedU: number) => {
      const w = x1 - x0, d = z1 - z0, len = alongX ? w : d;
      const g = new THREE.PlaneGeometry(alongX ? w : d, alongX ? d : w, Math.ceil(len / 2), 2).rotateX(-Math.PI / 2);
      if (!alongX) g.rotateY(Math.PI / 2);
      g.translate((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
      // Repeat the texture along the street; offset each strip so the cracks don't line up.
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 8) + seedU);
      return g;
    };
    const geo = mergeGeometries([
      strip(-38, 21, -12.5, 29, true, 0),
      strip(-14, 23.3, -5, 26.7, true, 0.37),
      strip(-28.5, 12.6, -23.5, 21, false, 0.61),
      strip(-28.5, 29, -23.5, 37.5, false, 0.13),
    ], false)!;
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    this.disposables.push(geo, mat, tex);
    return m;
  }

  /** A faded "BUS STOP" sign next to the wrecked bus. */
  private busStopSign() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 160;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2f5f6c'; g.fillRect(0, 0, 128, 160);
    g.fillStyle = '#d8d2bd'; g.fillRect(8, 8, 112, 144);
    g.fillStyle = '#2f5f6c'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
    g.fillText('BUS', 64, 58); g.fillText('STOP', 64, 96);
    g.fillRect(28, 112, 72, 22); g.fillStyle = '#d8d2bd'; g.fillRect(38, 116, 52, 8);
    // Weathering: grime speckles and a rust streak.
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${60 + Math.random() * 60},${45 + Math.random() * 30},20,${Math.random() * 0.35})`; g.fillRect(Math.random() * 128, Math.random() * 160, 3, 3); }
    g.fillStyle = 'rgba(110,60,25,.45)'; g.fillRect(84, 0, 7, 160);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const geo = new THREE.BoxGeometry(0.8, 1, 0.05);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(-23.4, 2.4, 29.3); m.rotation.set(0.05, -0.25, 0.12); // bent post leans it over
    m.castShadow = true;
    this.disposables.push(tex, mat, geo);
    return m;
  }
}

// ---------------- geometry builder ----------------

const TMP = new THREE.Color(), MOSS = new THREE.Color(0x3d5a22), GRIME = new THREE.Color(0x2a2620);

/** Collects coloured boxes and cylinders in a local frame (a group transform) for one merged mesh. */
class Builder {
  frame = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  constructor(private parts: THREE.BufferGeometry[]) {}

  /** Sets the local frame: position on the ground (plus `lift`), yaw, and small tilts. */
  at(x: number, z: number, yaw = 0, lift = 0, tiltX = 0, tiltZ = 0) {
    this.e.set(tiltX, yaw, tiltZ, 'YXZ');
    this.frame.compose(this.p.set(x, groundHeight(x, z) + lift, z), this.q.setFromEuler(this.e), this.s.set(1, 1, 1));
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, moss = 0.6, rx = 0, ry = 0, rz = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), x, y, z, color, moss, rx, ry, rz);
  }

  cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, color: number, moss = 0.3, rx = 0, ry = 0, rz = 0) {
    this.add(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, color, moss, rx, ry, rz);
  }

  ball(r: number, x: number, y: number, z: number, color: number) {
    this.add(new THREE.IcosahedronGeometry(r, 1), x, y, z, color, 0);
  }

  private add(g: THREE.BufferGeometry, x: number, y: number, z: number, color: number, moss: number, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    this.e.set(rx, ry, rz);
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e), this.s.set(1, 1, 1)).premultiply(this.frame);
    g.applyMatrix4(this.m);
    // Weathering: grime toward the ground, moss on upward faces, blotchy variation.
    const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3), base = new THREE.Color(color);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i), wy = pos.getY(i), wz = pos.getZ(i), ny = nor.getY(i);
      const n = noise2(wx * 0.9 + wy * 0.7, wz * 0.9 - wy * 0.5);
      TMP.copy(base).multiplyScalar(0.8 + 0.35 * n);
      TMP.lerp(GRIME, Math.max(0, 1 - (wy - groundHeight(wx, wz)) / 1.4) * 0.45);
      // Rain streaks: dark vertical bands on walls.
      if (Math.abs(ny) < 0.5) TMP.multiplyScalar(0.78 + 0.3 * noise2(wx * 2.3 + wz * 2.3, wy * 0.25));
      const hy = wy - groundHeight(wx, wz);
      const m = moss * (ny > 0.6 ? 0.95 : 0.4 + Math.max(0, 0.7 - hy * 0.35)) * THREE.MathUtils.smoothstep(n, 0.3, 0.62);
      TMP.lerp(MOSS, Math.min(0.9, m));
      col[i * 3] = TMP.r; col[i * 3 + 1] = TMP.g; col[i * 3 + 2] = TMP.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
  }
}

const CONCRETE = [0x6e6b64, 0x786f62, 0x646a67, 0x7c7262];
const DARK = 0x16191a, VINE = 0x365f1f, LEAF = 0x4f7f2a, RUST = 0x6a3b1e;

/** A concrete shell: floor slabs, walls with dark window holes, a broken top floor, rebar, vines and rubble. */
function building(B: Builder, rnd: () => number, cx: number, cz: number, w: number, d: number, floors: number, face: number) {
  const H = 3, T = 0.3, color = CONCRETE[Math.floor(rnd() * CONCRETE.length)];
  B.at(cx, cz, 0, -0.1);
  for (let f = 0; f < floors; f++) {
    const y0 = f * H, top = f === floors - 1;
    B.box(w + 0.3, 0.25, d + 0.3, 0, y0 + 0.12, 0, color, 0.5); // slab
    for (const [sx, sz, len, alongX] of [[0, d / 2, w, true], [0, -d / 2, w, true], [w / 2, 0, d, false], [-w / 2, 0, d, false]] as const) {
      // Top floor: broken walls of uneven height, some missing.
      const segs = top ? 3 : 1;
      for (let s = 0; s < segs; s++) {
        const sl = len / segs, off = -len / 2 + sl * (s + 0.5);
        const h = top ? (rnd() < 0.25 ? 0 : H * (0.25 + rnd() * 0.8)) : H;
        if (h <= 0) continue;
        const px = alongX ? off : sx, pz = alongX ? sz : off;
        B.box(alongX ? sl : T, h, alongX ? T : sl, px, y0 + h / 2 + 0.25, pz, color, 0.55);
        if (top && h < H * 0.9 && rnd() < 0.7) for (let r = 0; r < 3; r++) // rebar sticking out of the break
          B.box(0.04, 0.5 + rnd() * 0.6, 0.04, px + (alongX ? (rnd() - 0.5) * sl * 0.8 : 0), y0 + h + 0.45, pz + (alongX ? 0 : (rnd() - 0.5) * sl * 0.8), RUST, 0, (rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5);
      }
      // Windows: dark insets on the outer faces (ground floor on the street side is an open shopfront).
      const out = alongX ? Math.sign(sz) : Math.sign(sx), n = Math.max(1, Math.floor(len / 1.7));
      for (let i = 0; i < n; i++) {
        const o = -len / 2 + (len / n) * (i + 0.5);
        const shop = f === 0 && alongX && out === face;
        if (top && rnd() < 0.5) continue;
        const ww = shop ? (len / n) * 0.8 : 0.85, wh = shop ? 2.2 : 1.25, wy = y0 + (shop ? 1.35 : 1.75);
        const px = alongX ? o : sx + out * (T / 2 + 0.01), pz = alongX ? sz + out * (T / 2 + 0.01) : o;
        B.box(alongX ? ww : 0.04, wh, alongX ? 0.04 : ww, px, wy, pz, DARK, 0);
      }
    }
  }
  // Vines hanging down the street-side facade, and a few on the sides.
  for (let i = 0; i < 4 + floors; i++) {
    const alongX = rnd() < 0.65, out = alongX ? face : rnd() < 0.5 ? 1 : -1;
    const len = 1.5 + rnd() * floors * 2.2, o = (rnd() - 0.5) * (alongX ? w : d) * 0.9, topY = floors * H - rnd() * 1.5;
    const px = alongX ? o : out * (w / 2 + T / 2 + 0.04), pz = alongX ? out * (d / 2 + T / 2 + 0.04) : o;
    B.box(alongX ? 0.35 : 0.06, len, alongX ? 0.06 : 0.35, px, topY - len / 2, pz, VINE, 0);
  }
  // Rubble heaped at the foot of the walls.
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2, s = 0.3 + rnd() * 0.5;
    B.box(s, s * 0.6, s * 0.9, Math.cos(a) * (w / 2 + 0.6), s * 0.2, Math.sin(a) * (d / 2 + 0.6), color, 0.7, rnd(), rnd() * 3, rnd());
  }
  // A young tree growing out of the broken top.
  if (rnd() < 0.7) {
    const tx = (rnd() - 0.5) * w * 0.5, tz = (rnd() - 0.5) * d * 0.5, ty = (floors - 1) * H + 0.25;
    B.cyl(0.07, 0.12, 2.2, 5, tx, ty + 1.1, tz, 0x4a3524, 0);
    B.ball(1.0, tx, ty + 2.5, tz, LEAF); B.ball(0.7, tx + 0.5, ty + 2.1, tz - 0.3, LEAF);
  }
}

/** The wrecked city bus: faded yellow, windows gone, roof dented, tyres flat, a sapling growing through. */
function wreckBus(B: Builder, rnd: () => number, cx: number, cz: number, len: number, wid: number, yaw: number) {
  const body = 0xb88d3c, stripe = 0x3d6c74;
  B.at(cx, cz, yaw, -0.18, 0.05, -0.03); // sunk on flat tyres, listing to one side
  B.box(len, 1.25, wid, 0, 0.95, 0, body, 0.45); // lower body
  B.box(len * 0.98, 0.18, wid + 0.02, 0, 1.2, 0, stripe, 0.2);
  B.box(len * 0.96, 1.0, wid - 0.1, 0, 2.05, 0, DARK, 0); // window band (dark interior)
  for (let i = 0; i <= 8; i++) { const x = -len / 2 + 0.3 + (len - 0.6) * (i / 8); B.box(0.16, 1.0, wid + 0.02, x, 2.05, 0, body, 0.3); } // pillars
  B.box(len * 0.55, 0.14, wid, -len * 0.22, 2.62, 0, body, 0.9); // roof, rear part
  B.box(len * 0.45, 0.14, wid, len * 0.26, 2.5, 0, body, 0.9, 0, 0, -0.09); // dented front roof
  B.box(0.12, 2.3, wid, len / 2, 1.45, 0, body, 0.3); // nose
  B.box(0.06, 1.0, wid * 0.85, len / 2 + 0.05, 2.0, 0, DARK, 0); // windscreen gone
  B.box(0.3, 0.3, wid + 0.1, len / 2 + 0.05, 0.4, 0, 0x2c2c2a, 0.2); // bumper
  for (const x of [-len * 0.32, len * 0.3]) for (const z of [-wid / 2, wid / 2]) B.cyl(0.42, 0.42, 0.32, 10, x, 0.3, z, 0x1b1b1b, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 7; i++) { const x = (rnd() - 0.5) * len * 0.9, side = rnd() < 0.5 ? -1 : 1; B.box(0.4 + rnd() * 0.9, 0.3 + rnd() * 0.5, 0.03, x, 0.6 + rnd() * 0.8, side * (wid / 2 + 0.01), RUST, 0); } // rust patches
  for (let i = 0; i < 4; i++) B.box(0.2, 0.8 + rnd() * 0.9, 0.05, (rnd() - 0.5) * len * 0.8, 1.8, wid / 2 + 0.03, VINE, 0); // vines over the windows
  // A sapling pushing up through the roof hole.
  B.cyl(0.08, 0.12, 2.6, 5, -len * 0.05, 2.6, 0.2, 0x4a3524, 0);
  B.ball(1.1, -len * 0.05, 4.0, 0.2, LEAF); B.ball(0.8, -len * 0.05 + 0.6, 3.6, -0.3, LEAF);
}

/** A rusted car shell, glass gone, sitting on its rims. */
function wreckCar(B: Builder, rnd: () => number, cx: number, cz: number, len: number, wid: number, yaw: number, color: number) {
  B.at(cx, cz, yaw, -0.12, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12);
  B.box(len, 0.65, wid, 0, 0.55, 0, color, 0.5);
  B.box(len * 0.5, 0.55, wid * 0.92, -len * 0.05, 1.15, 0, DARK, 0); // cabin (windows gone)
  for (const x of [-len * 0.28, len * 0.2]) B.box(0.1, 0.55, wid * 0.94, x, 1.15, 0, color, 0.3); // pillars
  B.box(len * 0.52, 0.08, wid * 0.94, -len * 0.05, 1.45, 0, color, 0.9); // roof
  for (const x of [-len * 0.33, len * 0.33]) for (const z of [-wid / 2, wid / 2]) B.cyl(0.3, 0.3, 0.22, 8, x, 0.22, z, 0x1b1b1b, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) B.box(0.3 + rnd() * 0.6, 0.2 + rnd() * 0.3, 0.03, (rnd() - 0.5) * len * 0.8, 0.55, (rnd() < 0.5 ? -1 : 1) * (wid / 2 + 0.01), RUST, 0);
}

/** Street furniture: bent lamp posts, the bus-stop post, concrete barriers and rubble on the kerbs. */
function props(B: Builder, rnd: () => number) {
  const lamps: [number, number, number][] = [[-36.6, 20.6, 0.04], [-30.8, 29.5, -0.2], [-21.8, 20.5, 0.12], [-15, 29.4, 0.3], [-29, 13.4, 0], [-23, 36.8, -0.15]];
  for (const [x, z, lean] of lamps) {
    B.at(x, z, rnd() * Math.PI * 2, 0, lean, lean * 0.6);
    B.cyl(0.07, 0.1, 4.4, 6, 0, 2.2, 0, 0x4d5150, 0.2);
    B.box(1.1, 0.08, 0.1, 0.5, 4.35, 0, 0x4d5150, 0.2);
    B.box(0.4, 0.14, 0.22, 1.0, 4.28, 0, 0x2e3130, 0);
  }
  B.at(-23.4, 29.3, -0.25, 0, 0.05, 0.12);
  B.cyl(0.04, 0.05, 2.0, 5, 0, 1.0, 0, 0x4d5150, 0.1); // bus-stop post (the sign is its own mesh)
  // Concrete road barriers closing the far ends of the streets.
  for (const [x, z, yaw] of [[-38.6, 23.2, 1.57], [-38.6, 26.4, 1.4], [-26, 38.1, 0.05], [-24.2, 38.2, -0.2]] as [number, number, number][]) {
    B.at(x, z, yaw);
    B.box(2.0, 0.85, 0.5, 0, 0.42, 0, 0xa7a294, 0.6);
    B.box(2.0, 0.2, 0.8, 0, 0.1, 0, 0xa7a294, 0.6);
  }
  // Rubble and broken kerb slabs along the street edges.
  B.at(0, 0);
  for (let i = 0; i < 40; i++) {
    const onMain = rnd() < 0.6;
    const x = onMain ? -38 + rnd() * 25 : (rnd() < 0.5 ? -28.8 : -23.2), z = onMain ? (rnd() < 0.5 ? 20.8 : 29.2) : 12.6 + rnd() * 25;
    const s = 0.2 + rnd() * 0.45;
    B.at(x, z);
    B.box(s * 1.4, s * 0.5, s, 0, s * 0.15, 0, CONCRETE[i % 4], 0.6, rnd() * 0.5, rnd() * 3, rnd() * 0.5);
  }
}

// ---------------- textures ----------------

/** Cracked, faded asphalt with a dashed centre line; transparent holes let the ground show through. */
function asphaltTexture() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!;
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      // Tileable noise: sample on a torus so the texture repeats seamlessly along the street.
      const u = x / N, v = y / N;
      const n = noise2(Math.cos(u * 6.283) * 3 + 10, Math.sin(u * 6.283) * 3 + v * 9) * 0.6 + noise2(u * 40, v * 40) * 0.4;
      const hole = noise2(Math.cos(u * 6.283) * 1.6 + 30, Math.sin(u * 6.283) * 1.6 + v * 4.5);
      const edge = Math.min(v, 1 - v); // the asphalt crumbles toward the kerbs
      const o = (y * N + x) * 4, k = 52 + n * 34;
      img.data[o] = k; img.data[o + 1] = k * 0.98; img.data[o + 2] = k * 0.94;
      img.data[o + 3] = hole > 0.62 - edge * 0.5 || edge < 0.05 * (0.6 + n) ? 0 : 255;
    }
  g.putImageData(img, 0, 0);
  // Cracks: wandering dark lines.
  g.strokeStyle = 'rgba(18,18,16,.85)'; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let x = Math.random() * N, y = Math.random() * N, a = Math.random() * Math.PI * 2;
    g.lineWidth = 1 + Math.random() * 2.2; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 14; s++) { a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
    g.stroke();
  }
  // Faded dashed centre line (keeps the alpha from the base).
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(205,180,95,.55)';
  for (let x = 20; x < N; x += 128) g.fillRect(x, N / 2 - 6, 70, 12);
  g.globalCompositeOperation = 'source-over';
  return new THREE.CanvasTexture(c);
}

function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
