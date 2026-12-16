import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface } from './forest';
import { OLD_TOWN, groundHeight, noise2, S } from './map';

/**
 * Old town ruins: what's left of the world before the Blight. Concrete shells, a wrecked bus, two
 * cars, bent lamp posts and cracked asphalt, overgrown with moss and vines. Everything solid is one
 * merged, vertex-coloured mesh (one draw call); the road is one decal mesh; the relic is two small meshes.
 */
export interface Nest { x: number; z: number; hp: number; obj: THREE.Group; mat: THREE.MeshStandardMaterial; spawnT: number; flash: number; die: number }
export interface Memory { x: number; z: number; name: string; text: string; taken: boolean; obj: THREE.Group }

const NEST_HP = 8;
const NESTS: [number, number][] = [[-17.2, 23.4], [-35.6, 25.6], [-21.6, 50.6]];
const MEMORIES: [number, number, string, string, number][] = [
  [-21.2, 21.6, 'Old Radio', 'A cracked radio. A voice still loops, thin and far: "...the green belt is failing... stay indoors..."', 0],
  [-31.4, 52.4, 'Tin Robot', 'A child\'s wind-up robot. Someone scratched a name on its back and a little tree beside it.', 1],
  [-9.6, 47.6, 'Faded Photo', 'A photo of a crowded street lined with young trees. On the back: "Planting day. Every street, every year."', 2],
];

export class Ruins {
  readonly group = new THREE.Group();
  relicTaken = false;
  nests: Nest[] = [];
  memories: Memory[] = [];
  private cage: THREE.Group;
  private cageT = 1; // 1 = sealed, falls to 0 once every nest is gone
  private relic: THREE.Mesh;
  private glow: THREE.Sprite;
  private disposables: { dispose(): void }[] = [];

  constructor(scene: THREE.Scene) {
    const parts: THREE.BufferGeometry[] = [];
    const B = new Builder(parts);
    let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    for (const [cx, cz, w, d, floors, face] of OLD_TOWN.buildings) building(B, rnd, cx, cz, w, d, floors, face ?? (cz < OLD_TOWN.center.z ? 1 : -1));
    // The quarter's landmark: an eight-storey block that has sagged out over the west end of main street.
    building(B, rnd, -43.5, 25, 7, 7.5, 12, 1, -0.15);
    const [bus, carA, carB, fount, carC, van] = OLD_TOWN.wrecks;
    wreckBus(B, rnd, ...bus);
    wreckCar(B, rnd, carA[0], carA[1], carA[2], carA[3], carA[4], 0x7a3a30);
    wreckCar(B, rnd, carB[0], carB[1], carB[2], carB[3], carB[4], 0x3f5a6e);
    wreckCar(B, rnd, carC[0], carC[1], carC[2], carC[3], carC[4], 0x6b6e4a);
    wreckCar(B, rnd, van[0], van[1], van[2], van[3], van[4], 0x8a8478, 1.35);
    fountain(B, rnd, fount[0], fount[1]);
    overpass(B, rnd);
    props(B, rnd);

    const geo = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    const mat = surface('plaster');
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

    // Thorn cage sealing the Sunstone until the nests are gone.
    const spikeGeo = new THREE.ConeGeometry(0.16, 2.6, 5).translate(0, 1.3, 0);
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x0c0a10, roughness: 0.5, emissive: 0x3a0f50, emissiveIntensity: 0.5 });
    this.cage = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, s = new THREE.Mesh(spikeGeo, spikeMat);
      s.position.set(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15);
      s.rotation.set(Math.sin(a) * -0.45, 0, Math.cos(a) * 0.45); // lean inward over the stone
      s.castShadow = true;
      this.cage.add(s);
    }
    const domeGeo = new THREE.SphereGeometry(1.35, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x9a40ff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.scale.y = 1.7;
    this.cage.add(dome);
    this.cage.position.set(r.x, ry, r.z);
    this.group.add(this.cage);
    this.disposables.push(spikeGeo, spikeMat, domeGeo, domeMat);

    // Blight nests: a dark mound of pulsing pods ringed with thorns.
    const moundGeo = new THREE.SphereGeometry(1.1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1);
    const podGeo = new THREE.IcosahedronGeometry(0.42, 1);
    const thornGeo = new THREE.ConeGeometry(0.09, 0.9, 4).translate(0, 0.45, 0);
    this.disposables.push(moundGeo, podGeo, thornGeo, spikeMat);
    for (const [x, z] of NESTS) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x3a1a4a, emissive: 0x9a30ff, emissiveIntensity: 0.6, roughness: 0.35 });
      this.disposables.push(mat);
      const obj = new THREE.Group();
      const mound = new THREE.Mesh(moundGeo, spikeMat);
      obj.add(mound);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + x, pod = new THREE.Mesh(podGeo, mat), s = 0.7 + ((i * 37) % 10) / 18;
        pod.position.set(Math.cos(a) * 0.5 * (i ? 1 : 0), 0.45 + (i ? 0 : 0.35), Math.sin(a) * 0.5 * (i ? 1 : 0));
        pod.scale.set(s, s * 1.25, s);
        pod.castShadow = true;
        obj.add(pod);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.3, t = new THREE.Mesh(thornGeo, spikeMat);
        t.position.set(Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.95);
        t.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
        obj.add(t);
      }
      obj.position.set(x, groundHeight(x, z), z);
      this.group.add(obj);
      this.nests.push({ x: x * S, z: z * S, hp: NEST_HP, obj, mat, spawnT: 4, flash: 0, die: 0 });
    }

    // Memory fragments: small objects of the old world, each with a soft glow.
    const memMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb0, emissive: 0xffe0a0, emissiveIntensity: 0.35, roughness: 0.6 });
    const memGlow = new THREE.SpriteMaterial({ map: glowTex, color: 0xffe6a8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    const memGeos = [
      new THREE.BoxGeometry(0.5, 0.3, 0.18),                        // radio
      new THREE.BoxGeometry(0.22, 0.42, 0.18),                      // robot
      new THREE.BoxGeometry(0.4, 0.3, 0.04),                        // photo frame
    ];
    this.disposables.push(memMat, memGlow, ...memGeos);
    for (const [x, z, name, text, k] of MEMORIES) {
      const obj = new THREE.Group(), m = new THREE.Mesh(memGeos[k], memMat);
      m.castShadow = true;
      obj.add(m);
      const g = new THREE.Sprite(memGlow); g.scale.setScalar(1.3); obj.add(g);
      obj.position.set(x, groundHeight(x, z) + 0.6, z);
      this.group.add(obj);
      obj.scale.setScalar(1.25 / S);
      this.memories.push({ x: x * S, z: z * S, name, text, taken: false, obj });
    }

    scene.add(this.group);
  }

  get nestsLeft() { return this.nests.filter((n) => n.hp > 0).length; }
  get memoriesFound() { return this.memories.filter((m) => m.taken).length; }
  get sealed() { return this.nestsLeft > 0; }

  /** Blade or wave fan against the nests. Returns the nests it hit (hp already lowered). */
  slashNests(x: number, z: number, angle: number, range: number, half: number, dmg: number): Nest[] {
    const hit: Nest[] = [];
    for (const n of this.nests) {
      if (n.hp <= 0) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d > range + 1.7) continue;
      const a = Math.atan2(n.x - x, n.z - z);
      if (d > 2.3 && Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) > half) continue;
      n.hp = Math.max(0, n.hp - dmg);
      n.flash = 1;
      if (n.hp <= 0) n.die = 1;
      hit.push(n);
    }
    return hit;
  }

  /** Living nests near the player bud a slime every few seconds; returns where one spawns. */
  tickNests(dt: number, px: number, pz: number): Nest | null {
    let out: Nest | null = null;
    for (const n of this.nests) {
      if (n.hp <= 0 || Math.hypot(n.x - px, n.z - pz) > 22) continue;
      n.spawnT -= dt;
      if (n.spawnT <= 0 && !out) { n.spawnT = 9; out = n; }
    }
    return out;
  }

  nearMemory(x: number, z: number) { return this.memories.find((m) => !m.taken && Math.hypot(x - m.x, z - m.z) < 2.4) ?? null; }
  takeMemory(m: Memory) { m.taken = true; m.obj.visible = false; }

  update(t: number, dt = 1 / 60) {
    for (const n of this.nests) {
      if (n.die > 0) {
        n.die = Math.max(0, n.die - dt * 1.5);
        n.obj.scale.set(1 + (1 - n.die) * 0.3, n.die, 1 + (1 - n.die) * 0.3);
        if (n.die === 0) n.obj.visible = false;
        continue;
      }
      if (n.hp <= 0) continue;
      n.flash = Math.max(0, n.flash - dt * 4);
      const beat = Math.pow(Math.max(0, Math.sin(t * 2.6 + n.x)), 4);
      n.mat.emissiveIntensity = 0.5 + beat * 0.8 + n.flash * 2;
      n.obj.scale.setScalar(1 + beat * 0.06 - n.flash * 0.1);
    }
    for (const m of this.memories) if (!m.taken) { m.obj.position.y = groundHeight(m.x / S, m.z / S) + 0.5 + Math.sin(t * 2 + m.x) * 0.08; m.obj.children[0].rotation.y = t * 0.8; }
    if (!this.sealed && this.cageT > 0) {
      this.cageT = Math.max(0, this.cageT - dt * 0.7);
      this.cage.scale.set(1, this.cageT, 1);
      if (this.cageT === 0) this.cage.visible = false;
    }
    if (this.relicTaken) return;
    this.relic.rotation.y = t * 1.2;
    const y = groundHeight(OLD_TOWN.relic.x, OLD_TOWN.relic.z) + 1.55 + Math.sin(t * 2) * 0.12;
    this.relic.position.y = y; this.glow.position.y = y;
    this.glow.material.opacity = 0.65 + Math.sin(t * 3.1) * 0.15;
  }

  /** Near the relic and it's still there. */
  nearRelic(x: number, z: number) { return !this.relicTaken && Math.hypot(x / S - OLD_TOWN.relic.x, z / S - OLD_TOWN.relic.z) < 2.1; }
  /** Keeps the player out of the cage while it stands. */
  blockCage(p: THREE.Vector3) {
    if (this.cageT <= 0) return;
    const rx = OLD_TOWN.relic.x * S, rz = OLD_TOWN.relic.z * S, dx = p.x - rx, dz = p.z - rz, d = Math.hypot(dx, dz), R = 1.4 * S;
    if (d < R) { const k = R / (d || 1); p.x = rx + dx * k; p.z = rz + dz * k; }
  }

  takeRelic() { this.relicTaken = true; this.relic.visible = false; this.glow.visible = false; }

  reset() {
    this.relicTaken = false; this.relic.visible = true; this.glow.visible = true;
    this.cageT = 1; this.cage.visible = true; this.cage.scale.set(1, 1, 1);
    for (const n of this.nests) { n.hp = NEST_HP; n.die = 0; n.flash = 0; n.spawnT = 4; n.obj.visible = true; n.obj.scale.setScalar(1); }
    for (const m of this.memories) { m.taken = false; m.obj.visible = true; }
  }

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
      strip(-28.5, 29, -23.5, 41, false, 0.13),
      strip(-34, 46, -5, 50, true, 0.83),
      strip(-7, 29, -3, 46, false, 0.29),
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
  at(x: number, z: number, yaw = 0, lift = 0, tiltX = 0, tiltZ = 0, size = 1) {
    this.e.set(tiltX, yaw, tiltZ, 'YXZ');
    this.frame.compose(this.p.set(x, groundHeight(x, z) + lift, z), this.q.setFromEuler(this.e), this.s.setScalar(size));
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
const DARK = 0x16191a, VINE = 0x26401a, LEAF = 0x4a7628, RUST = 0x6a3b1e;

/** A concrete shell: floor slabs, walls with dark window holes, a broken top floor, rebar, vines and rubble. */
function building(B: Builder, rnd: () => number, cx: number, cz: number, w: number, d: number, floors: number, face: number, tilt = 0) {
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
function wreckBus(B: Builder, rnd: () => number, cx: number, cz: number, len: number, wid: number, yaw: number) {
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
function wreckCar(B: Builder, rnd: () => number, cx: number, cz: number, len: number, wid: number, yaw: number, color: number, tall = 1) {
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
function fountain(B: Builder, rnd: () => number, cx: number, cz: number) {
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

/** Highway overpass: two pillars, a deck with railings, and the south span collapsed onto the verge. */
function overpass(B: Builder, rnd: () => number) {
  const { x, z0, z1, y } = OLD_TOWN.overpass, len = z1 - z0, zc = (z0 + z1) / 2, C = 0x8a867e;
  B.at(x, zc);
  for (const pz of [44.3 - zc, 51.7 - zc]) {
    B.box(1.1, y, 1.1, 0, y / 2, pz, C, 0.5);
    B.box(4.6, 0.6, 1.3, 0, y - 0.1, pz, C, 0.4); // cross beam
  }
  B.box(4.2, 0.7, len, 0, y + 0.55, 0, C, 0.85); // deck
  for (const sx of [-2, 2]) B.box(0.18, 0.7, len, sx, y + 1.25, 0, C, 0.6); // parapets
  for (let i = 0; i < 6; i++) B.box(0.05, 0.6 + rnd() * 0.7, 0.05, -1.6 + rnd() * 3.2, y + 0.9, len / 2 + 0.1, RUST, 0, 0.5 + rnd() * 0.5, 0, (rnd() - 0.5) * 0.6); // rebar at the break
  for (let i = 0; i < 6; i++) B.box(0.05, 0.6 + rnd() * 0.7, 0.05, -1.6 + rnd() * 3.2, y + 0.9, -len / 2 - 0.1, RUST, 0, -0.5 - rnd() * 0.5, 0, (rnd() - 0.5) * 0.6);
  // Collapsed span: slab sloping from the break down onto the ground south of the highway.
  B.at(x, z1 + 3.2, 0, 0, 0, 0);
  B.box(4.0, 0.6, 7.2, 0.3, y * 0.45, 0, C, 0.9, 0.72, 0.06, 0.08);
  for (let i = 0; i < 10; i++) { const s = 0.3 + rnd() * 0.6; B.box(s * 1.3, s * 0.6, s, (rnd() - 0.5) * 5, s * 0.2, 2 + rnd() * 3, C, 0.7, rnd(), rnd() * 3, rnd()); }
  // Vines hanging off the deck edges.
  B.at(x, zc);
  for (let i = 0; i < 10; i++) { const l = 1 + rnd() * 3, side = rnd() < 0.5 ? -1 : 1; B.box(0.06, l, 0.35, side * 2.12, y + 0.4 - l / 2, (rnd() - 0.5) * len * 0.9, VINE, 0); }
}

/** Street furniture: bent lamp posts, the bus-stop post, concrete barriers and rubble on the kerbs. */
function props(B: Builder, rnd: () => number) {
  const lamps: [number, number, number][] = [[-36.6, 20.6, 0.04], [-30.8, 29.5, -0.2], [-21.8, 20.5, 0.12], [-15, 29.4, 0.3], [-29, 13.4, 0], [-23, 36.8, -0.15], [-31, 45.4, 0.1], [-18, 50.7, -0.2], [-12, 45.4, 0.35], [-2.4, 38, 0.1]];
  for (const [x, z, lean] of lamps) {
    B.at(x, z, rnd() * Math.PI * 2, 0, lean, lean * 0.6);
    B.cyl(0.07, 0.1, 4.4, 6, 0, 2.2, 0, 0x4d5150, 0.2);
    B.box(1.1, 0.08, 0.1, 0.5, 4.35, 0, 0x4d5150, 0.2);
    B.box(0.4, 0.14, 0.22, 1.0, 4.28, 0, 0x2e3130, 0);
  }
  B.at(-23.4, 29.3, -0.25, 0, 0.05, 0.12);
  B.cyl(0.04, 0.05, 2.0, 5, 0, 1.0, 0, 0x4d5150, 0.1); // bus-stop post (the sign is its own mesh)
  // Concrete road barriers closing the far ends of the streets.
  for (const [x, z, yaw] of [[-38.6, 23.2, 1.57], [-38.6, 26.4, 1.4], [-34.6, 47, 1.5], [-34.6, 49.4, 1.7]] as [number, number, number][]) {
    B.at(x, z, yaw, 0, 0, 0, 0.8);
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
