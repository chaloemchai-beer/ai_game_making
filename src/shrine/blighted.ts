import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { barkMaterial, buildFoliage, leafMaterial } from './forest';

/**
 * The hub's blighted landmarks: the stone gate on the south path, choked by black thorn vines,
 * and the Ancient Tree, swallowed by darkness until the Blight Core falls.
 * All procedural; each part merges into a few meshes.
 */

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rr = (a: number, b: number) => a + rnd() * (b - a);

/** Black vine material, shared by the gate and the tree (faint purple sheen of the Blight). */
const vineMat = new THREE.MeshStandardMaterial({ color: 0x0b0910, roughness: 0.55, emissive: 0x2a0a3a, emissiveIntensity: 0.4 });

/** A tube along `pts`, tapering from r0 to r1, with no uv (so it merges with anything). */
export function tube(pts: THREE.Vector3[], r0: number, r1: number, seg = 24, radial = 5) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const pos = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    curve.getPointAt(u, c);
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(r0 + (r1 - r0) * u).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** Small thorns studded along a polyline. */
function thorns(pts: THREE.Vector3[], n: number, size: number, out: THREE.BufferGeometry[]) {
  const curve = new THREE.CatmullRomCurve3(pts), p = new THREE.Vector3(), q = new THREE.Quaternion(), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    curve.getPointAt(rnd(), p);
    const g = new THREE.ConeGeometry(size * 0.35, size, 4).translate(0, size / 2, 0);
    d.set(rr(-1, 1), rr(-0.3, 1), rr(-1, 1)).normalize();
    g.applyQuaternion(q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)).translate(p.x, p.y, p.z);
    g.deleteAttribute('uv');
    out.push(g);
  }
}

/** A vine winding up a vertical pillar (centre cx, cz, radius r) from y0 to y1. */
function windUp(cx: number, cz: number, r: number, y0: number, y1: number, turns: number, phase: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, a = phase + t * turns * Math.PI * 2, rad = r + rr(0, 0.06);
    pts.push(new THREE.Vector3(cx + Math.cos(a) * rad, y0 + (y1 - y0) * t, cz + Math.sin(a) * rad));
  }
  return pts;
}

/** Stone gate on the south path, wrapped and hung with black thorn vines. */
export function buildVineGate(scene: THREE.Scene, x: number, z: number) {
  seed = 11;
  const stone: THREE.BufferGeometry[] = [];
  const block = (w: number, h: number, d: number, px: number, py: number, pz: number, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateZ(rz).rotateY(ry).translate(px, py, pz);
    g.deleteAttribute('uv');
    stone.push(g);
  };
  // Pillars of stacked, slightly shifted blocks; the right one has a chipped top.
  for (const sx of [-2.7, 2.7]) {
    block(1.3, 0.5, 1.3, sx, 0.25, 0); // plinth
    let y = 0.5;
    for (let i = 0; i < 4; i++) {
      const h = rr(0.85, 1.05);
      block(rr(0.86, 0.98), h, rr(0.86, 0.98), sx + rr(-0.05, 0.05), y + h / 2, rr(-0.05, 0.05), rr(-0.08, 0.08));
      y += h;
    }
  }
  // Lintel: a heavy beam with a cap stone, cracked and sagging a little on the left.
  block(6.9, 0.75, 1.05, 0, 4.4, 0, 0, 0.025);
  block(7.5, 0.35, 1.3, 0.1, 4.95, 0, 0.02, 0.02);
  block(1.2, 0.9, 1.06, 0, 4.42, 0); // keystone
  const stoneGeo = mergeGeometries(stone, false)!;
  stone.forEach((g) => g.dispose());
  stoneGeo.translate(x, 0, z);
  const stoneMesh = new THREE.Mesh(stoneGeo, new THREE.MeshStandardMaterial({ color: 0x7c7782, roughness: 0.95, flatShading: true }));
  stoneMesh.castShadow = stoneMesh.receiveShadow = true;

  // Vines: spirals up both pillars, ropes along the lintel, strands hanging down into the gateway.
  const vines: THREE.BufferGeometry[] = [];
  for (const sx of [-2.7, 2.7])
    for (let k = 0; k < 3; k++) {
      const pts = windUp(sx, 0, 0.55, 0.1, rr(3.6, 4.9), rr(1.2, 2), rr(0, 6));
      vines.push(tube(pts, rr(0.1, 0.14), 0.04, 40));
      thorns(pts, 14, 0.18, vines);
    }
  for (let k = 0; k < 3; k++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, px = -3.6 + 7.2 * t, a = rr(0, 6) + t * 14;
      pts.push(new THREE.Vector3(px, 4.4 + Math.sin(a) * 0.48, Math.cos(a) * 0.62));
    }
    vines.push(tube(pts, 0.12, 0.1, 50));
    thorns(pts, 18, 0.2, vines);
  }
  for (let k = 0; k < 9; k++) {
    const px = rr(-2.2, 2.2), len = rr(0.8, 2.4), side = rnd() < 0.5 ? -1 : 1;
    const pts = [new THREE.Vector3(px, 4.1, side * 0.5), new THREE.Vector3(px + rr(-0.2, 0.2), 4.1 - len * 0.5, side * 0.6), new THREE.Vector3(px + rr(-0.3, 0.3), 4.1 - len, side * 0.55)];
    vines.push(tube(pts, 0.06, 0.015, 10, 4));
  }
  // Roots of the vine clawing into the ground at the pillar feet.
  for (const sx of [-2.7, 2.7])
    for (let k = 0; k < 4; k++) {
      const a = rr(0, Math.PI * 2), l = rr(0.9, 1.8);
      vines.push(tube([new THREE.Vector3(sx + Math.cos(a) * 0.5, 0.6, Math.sin(a) * 0.5), new THREE.Vector3(sx + Math.cos(a) * l * 0.7, 0.2, Math.sin(a) * l * 0.7), new THREE.Vector3(sx + Math.cos(a) * l, -0.1, Math.sin(a) * l)], 0.11, 0.03, 8));
    }
  const vineGeo = mergeGeometries(vines, false)!;
  vines.forEach((g) => g.dispose());
  vineGeo.translate(x, 0, z);
  const vineMesh = new THREE.Mesh(vineGeo, vineMat);
  vineMesh.castShadow = true;
  scene.add(stoneMesh, vineMesh);
  return [stoneMesh, vineMesh];
}

// ---------------- the Ancient Tree ----------------

const DARK_BARK = new THREE.Color(0x4a4058), LIVE_BARK = new THREE.Color(0x7a6450);
const DARK_LEAF = new THREE.Color(0x1d1726), LIVE_LEAF = new THREE.Color(0x16401a);
const WHITE = new THREE.Color(0xffffff), DARK_VEIN = new THREE.Color(0xa040ff), LIVE_VEIN = new THREE.Color(0xc8ff7a);

/** The colossus at the heart of the map (about 33 m, four times the forest around it), black and veined with Blight; `bloom` (0..1) heals it back to life. */
export class DarkTree {
  readonly group = new THREE.Group();
  private bark = barkMaterial(true);
  private leaves = new THREE.MeshStandardMaterial({ color: DARK_LEAF, roughness: 0.8, flatShading: true, emissive: 0x1a0626, emissiveIntensity: 0.5 });
  private veins = new THREE.MeshBasicMaterial({ color: DARK_VEIN });
  private cards = leafMaterial(0.008, 12).mat;
  private vines: THREE.Mesh;
  private canopy: THREE.Mesh;
  private smoke: THREE.Sprite[] = [];
  private smokeMat: THREE.SpriteMaterial;
  private bloomT = 0;

  constructor() {
    seed = 23;
    const H = 20; // trunk height before it splits into limbs
    const barkParts: THREE.BufferGeometry[] = [], veinParts: THREE.BufferGeometry[] = [], vineParts: THREE.BufferGeometry[] = [], leafParts: THREE.BufferGeometry[] = [];

    // Trunk: a twisted, buttressed column.
    const trunk = new THREE.CylinderGeometry(1.5, 2.3, H, 18, 26).translate(0, H / 2, 0);
    const p = trunk.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), t = y / H;
      const ridge = 1 + 0.16 * Math.sin(a * 5 + t * 4) + 0.08 * Math.sin(a * 11 - t * 7);
      const flare = 1 + 0.9 * Math.pow(1 - t, 4) * (0.6 + 0.4 * Math.sin(a * 5)); // buttress roots
      const r = Math.hypot(x, z) * ridge * flare, tw = a + t * 1.1;
      p.setXYZ(i, Math.cos(tw) * r + Math.sin(t * 3) * 0.5, y, Math.sin(tw) * r);
    }
    trunk.deleteAttribute('uv');
    trunk.computeVertexNormals();
    barkParts.push(trunk);

    // Limbs: thick boughs curving up and out, each forking once; canopy clumps at the tips.
    const tips: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rr(-0.25, 0.25), out = rr(9, 15), up = rr(4, 10);
      const s = new THREE.Vector3(Math.cos(a) * 0.5, H - rr(0.8, 5), Math.sin(a) * 0.5);
      const m = new THREE.Vector3(Math.cos(a) * out * 0.5, s.y + up * 0.55, Math.sin(a) * out * 0.5);
      const e = new THREE.Vector3(Math.cos(a) * out, s.y + up, Math.sin(a) * out);
      barkParts.push(tube([s, m, e], 1.15, 0.28, 18, 8));
      tips.push(e);
      const a2 = a + rr(0.5, 0.9) * (rnd() < 0.5 ? -1 : 1);
      const f = new THREE.Vector3(m.x + Math.cos(a2) * 6, m.y + rr(3.5, 6), m.z + Math.sin(a2) * 6);
      barkParts.push(tube([m.clone(), m.clone().lerp(f, 0.5).add(new THREE.Vector3(0, 0.3, 0)), f], 0.6, 0.18, 10, 6));
      tips.push(f);
      // Glowing veins running up the bough.
      veinParts.push(tube([s.clone().add(new THREE.Vector3(0, 0, 0.8)), m.clone().add(new THREE.Vector3(0, 0.75, 0)), e.clone().add(new THREE.Vector3(0, 0.25, 0))], 0.12, 0.04, 14, 3));
    }
    tips.push(new THREE.Vector3(0, H + 10, 0));

    // Surface roots spreading over the hub floor.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rr(-0.2, 0.2), l = rr(6.5, 10);
      barkParts.push(tube([
        new THREE.Vector3(Math.cos(a) * 1.8, 1.7, Math.sin(a) * 1.8),
        new THREE.Vector3(Math.cos(a) * l * 0.45, 0.25, Math.sin(a) * l * 0.45),
        new THREE.Vector3(Math.cos(a + 0.2) * l, -0.15, Math.sin(a + 0.2) * l),
      ], 0.75, 0.1, 14, 7));
    }

    // Veins: glowing cracks spiralling up the trunk.
    for (let k = 0; k < 5; k++) {
      const pts: THREE.Vector3[] = [], ph = rr(0, 6);
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, y = 0.3 + t * (H - 0.5), a = ph + t * 1.7 + Math.sin(i * 1.9 + ph) * 0.16, r = (1.5 + 0.8 * (1 - t)) * (1.12 + 0.9 * Math.pow(1 - t, 4)) + 0.02;
        pts.push(new THREE.Vector3(Math.cos(a + t * 1.1) * r, y, Math.sin(a + t * 1.1) * r));
      }
      veinParts.push(tube(pts, 0.085, 0.03, 60, 4));
    }

    // Black vines strangling the trunk.
    for (let k = 0; k < 5; k++) {
      const pts = windUp(0, 0, 1.55, 0.2, H * rr(0.6, 0.95), rr(1.8, 3), rr(0, 6));
      pts.forEach((v) => { const t = v.y / H; const s = (1.5 + 0.8 * (1 - t)) / 1.55 + 0.12; v.x *= s; v.z *= s; });
      vineParts.push(tube(pts, 0.3, 0.1, 64, 6));
      thorns(pts, 34, 0.55, vineParts);
    }

    // Canopy: dark, withered leaf clumps at the bough tips.
    for (const t of tips)
      for (let j = 0; j < 2; j++) {
        const g = new THREE.IcosahedronGeometry(rr(1.7, 2.7), 1);
        const lp = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < lp.count; i++) lp.setXYZ(i, lp.getX(i) * rr(0.85, 1.1), lp.getY(i) * 0.75, lp.getZ(i) * rr(0.85, 1.1));
        g.translate(t.x + rr(-2, 2), t.y + rr(-0.6, 0.8), t.z + rr(-2, 2));
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        leafParts.push(g);
      }

    const merge = (parts: THREE.BufferGeometry[], mat: THREE.Material, shadow: boolean) => {
      const g = mergeGeometries(parts, false)!;
      parts.forEach((x) => x.dispose());
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadow; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    const wood = merge(barkParts, this.bark, true).geometry;
    wood.setAttribute('color', new THREE.BufferAttribute(new Float32Array(wood.attributes.position.count * 3).fill(1), 3)); // tinted by the material
    merge(veinParts, this.veins, false);
    this.vines = merge(vineParts, vineMat, true);
    // The dark clumps only fill the inside; leaf cards give the crown its ragged outline. Neither casts
    // shadow, or the whole hub would sit in the dark.
    this.canopy = merge(leafParts, this.leaves, false);
    const crown = new THREE.Mesh(buildFoliage(tips.map((t) => ({ at: t, r: new THREE.Vector3(5, 3, 5), cards: 74, size: [2.2, 3.6] as [number, number] }))), this.cards);
    this.cards.emissive.setHex(0x1a0830);
    this.canopy.add(crown);

    // Darkness seeping off the tree: soft black smoke drifting upward.
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    this.smokeMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0x0a0610, transparent: true, opacity: 0.55, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(this.smokeMat);
      s.userData = { a: rr(0, Math.PI * 2), r: rr(2.6, 5), y: rr(0, 12), v: rr(0.35, 0.7), k: rr(2.2, 4.2) };
      this.smoke.push(s);
      this.group.add(s);
    }
    this.bloom = 0;
  }

  /** 0 = swallowed by darkness, 1 = alive again. */
  set bloom(t: number) {
    this.bloomT = t;
    this.bark.color.copy(DARK_BARK).lerp(LIVE_BARK, t);
    this.leaves.color.copy(DARK_LEAF).lerp(LIVE_LEAF, t);
    this.leaves.emissiveIntensity = 0.5 * (1 - t);
    this.cards.color.setHex(0x54467a).lerp(WHITE, t);
    this.cards.emissiveIntensity = 1 - t;
    this.veins.color.copy(DARK_VEIN).lerp(LIVE_VEIN, t);
    this.vines.scale.setScalar(1 - t * 0.98); // the strangling vines wither away
    this.vines.visible = t < 0.99;
    this.smokeMat.opacity = 0.55 * (1 - t);
    for (const s of this.smoke) s.visible = t < 0.99;
    this.canopy.scale.setScalar(0.92 + t * 0.12);
  }
  get bloom() { return this.bloomT; }

  update(dt: number, time: number) {
    if (this.bloomT >= 0.99) return;
    // Veins pulse like a dark heartbeat.
    const beat = Math.pow(Math.max(0, Math.sin(time * 2.2)), 6);
    if (this.bloomT === 0) this.veins.color.copy(DARK_VEIN).multiplyScalar(0.55 + beat * 0.6);
    for (const s of this.smoke) {
      const u = s.userData;
      u.y += dt * u.v;
      if (u.y > 13) { u.y = 0; u.a = rr(0, Math.PI * 2); }
      u.a += dt * 0.15;
      const r = u.r + u.y * 0.12;
      s.position.set(Math.cos(u.a) * r, u.y, Math.sin(u.a) * r);
      s.scale.setScalar(u.k * (0.6 + u.y / 13));
      s.material.opacity = this.smokeMat.opacity;
    }
  }
}
