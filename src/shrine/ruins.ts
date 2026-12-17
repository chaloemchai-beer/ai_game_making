import * as THREE from 'three';
import { tintNoise, S } from './map';

/** Pieces of the world before the Blight: concrete shells, buses, cars, a fountain and cracked asphalt, overgrown with
 *  moss and vines. Plan units, on level ground. The Old City (zones/oldcity.ts) is put together from them. */

// ---------------- geometry builder ----------------

const TMP = new THREE.Color(), MOSS = new THREE.Color(0x3d5a22), GRIME = new THREE.Color(0x2a2620);

/** Collects coloured boxes and cylinders in a local frame (a group transform) for one merged mesh. */
export class Builder {
  frame = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  constructor(private parts: THREE.BufferGeometry[]) {}

  /** Sets the local frame: position on the ground (plus `lift`), yaw, and small tilts. */
  at(x: number, z: number, yaw = 0, lift = 0, tiltX = 0, tiltZ = 0, size = 1) {
    this.e.set(tiltX, yaw, tiltZ, 'YXZ');
    this.frame.compose(this.p.set(x, lift, z), this.q.setFromEuler(this.e), this.s.setScalar(size));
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
      const n = tintNoise(wx * 0.9 + wy * 0.7, wz * 0.9 - wy * 0.5);
      TMP.copy(base).multiplyScalar(0.8 + 0.35 * n);
      TMP.lerp(GRIME, Math.max(0, 1 - wy / 1.4) * 0.45);
      // Rain streaks: dark vertical bands on walls.
      if (Math.abs(ny) < 0.5) TMP.multiplyScalar(0.78 + 0.3 * tintNoise(wx * 2.3 + wz * 2.3, wy * 0.25));
      const hy = wy;
      const m = moss * (ny > 0.6 ? 0.95 : 0.4 + Math.max(0, 0.7 - hy * 0.35)) * THREE.MathUtils.smoothstep(n, 0.3, 0.62);
      TMP.lerp(MOSS, Math.min(0.9, m));
      col[i * 3] = TMP.r; col[i * 3 + 1] = TMP.g; col[i * 3 + 2] = TMP.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
  }
}

const CONCRETE = [0x6e6b64, 0x786f62, 0x646a67, 0x7c7262];
const DARK = 0x16191a, VINE = 0x26401a, LEAF = 0x4a7628, RUST = 0x6a3b1e;

/** A concrete shell: floor slabs, walls with dark window holes, a broken top floor, rebar, vines and rubble. */
export function building(B: Builder, rnd: () => number, cx: number, cz: number, w: number, d: number, floors: number, face: number, tilt = 0) {
  const H = 2.1, T = 0.2, color = CONCRETE[Math.floor(rnd() * CONCRETE.length)];
  B.at(cx, cz, 0, tilt ? -0.9 : -0.1, 0, tilt); // a storey is 2.1 units, 3.4 m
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
      const out = alongX ? Math.sign(sz) : Math.sign(sx), n = Math.max(1, Math.floor(len / 1.25));
      for (let i = 0; i < n; i++) {
        const o = -len / 2 + (len / n) * (i + 0.5);
        const shop = f === 0 && alongX && out === face;
        if (top && rnd() < 0.5) continue;
        const ww = shop ? (len / n) * 0.8 : 0.66, wh = shop ? 1.5 : 0.95, wy = y0 + (shop ? 0.98 : 1.24);
        const px = alongX ? o : sx + out * (T / 2 + 0.01), pz = alongX ? sz + out * (T / 2 + 0.01) : o;
        B.box(alongX ? ww : 0.04, wh, alongX ? 0.04 : ww, px, wy, pz, DARK, 0);
      }
    }
  }
  // Vines hanging down the street-side facade, and a few on the sides.
  for (let i = 0; i < 4 + floors; i++) {
    const alongX = rnd() < 0.65, out = alongX ? face : rnd() < 0.5 ? 1 : -1;
    const len = 1.2 + rnd() * floors * 1.5, o = (rnd() - 0.5) * (alongX ? w : d) * 0.9, topY = floors * H - rnd() * 1.5;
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
export function wreckBus(B: Builder, rnd: () => number, cx: number, cz: number, len: number, wid: number, yaw: number) {
  const body = 0xb88d3c, stripe = 0x3d6c74;
  len *= S; wid *= S; // built in real metres
  B.at(cx, cz, yaw, -0.18 / S, 0.05, -0.03, 1 / S); // sunk on flat tyres, listing to one side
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
export function wreckCar(B: Builder, rnd: () => number, cx: number, cz: number, len: number, wid: number, yaw: number, color: number, tall = 1) {
  len *= S; wid *= S;
  B.at(cx, cz, yaw, -0.12 / S, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12, 1 / S);
  B.box(len, 0.65 * tall, wid, 0, 0.55 * tall, 0, color, 0.5);
  B.box(len * 0.5, 0.55, wid * 0.92, -len * 0.05, 1.15, 0, DARK, 0); // cabin (windows gone)
  for (const x of [-len * 0.28, len * 0.2]) B.box(0.1, 0.55, wid * 0.94, x, 1.15, 0, color, 0.3); // pillars
  B.box(len * 0.52, 0.08, wid * 0.94, -len * 0.05, 1.45, 0, color, 0.9); // roof
  for (const x of [-len * 0.33, len * 0.33]) for (const z of [-wid / 2, wid / 2]) B.cyl(0.3, 0.3, 0.22, 8, x, 0.22, z, 0x1b1b1b, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) B.box(0.3 + rnd() * 0.6, 0.2 + rnd() * 0.3, 0.03, (rnd() - 0.5) * len * 0.8, 0.55, (rnd() < 0.5 ? -1 : 1) * (wid / 2 + 0.01), RUST, 0);
}

/** The plaza fountain: a cracked octagonal basin of mossy water and a broken column. */
export function fountain(B: Builder, rnd: () => number, cx: number, cz: number) {
  B.at(cx, cz, 0.39);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, h = i === 3 ? 0.25 : 0.6; // one side broken down
    B.box(1.35, h, 0.3, Math.cos(a) * 1.55, h / 2, Math.sin(a) * 1.55, 0x9a958a, 0.7, 0, -a + Math.PI / 2, 0);
  }
  B.box(2.9, 0.1, 2.9, 0, 0.35, 0, 0x2f4a2c, 0, 0, 0.39, 0); // still, green water
  B.cyl(0.35, 0.45, 1.6, 8, 0, 0.8, 0, 0x9a958a, 0.6);
  B.cyl(0.32, 0.35, 0.9, 8, 0.9, 0.25, 0.4, 0x9a958a, 0.7, 0.2, 0, 1.45); // toppled top of the column
  for (let i = 0; i < 4; i++) B.box(0.35, 0.25, 0.3, rnd() * 2 - 1, 0.12, rnd() * 2 - 1, 0x9a958a, 0.8, rnd(), rnd() * 3, rnd());
}

// ---------------- textures ----------------

/** Cracked, faded asphalt with a dashed centre line; transparent holes let the ground show through. */
let asphalt: THREE.CanvasTexture | null = null;
/** Drawn once, then shared by every visit. */
export const asphaltTexture = () => (asphalt ??= drawAsphalt());
function drawAsphalt() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!;
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      // Tileable noise: sample on a torus so the texture repeats seamlessly along the street.
      const u = x / N, v = y / N;
      const n = tintNoise(Math.cos(u * 6.283) * 3 + 10, Math.sin(u * 6.283) * 3 + v * 9) * 0.6 + tintNoise(u * 40, v * 40) * 0.4;
      const hole = tintNoise(Math.cos(u * 6.283) * 1.6 + 30, Math.sin(u * 6.283) * 1.6 + v * 4.5);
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
