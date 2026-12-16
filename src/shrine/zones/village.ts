import * as THREE from 'three';
import { Merchant } from '../merchant';
import { Enemies } from '../enemies';
import { Sparkles } from '../../game/effects';
import type { MapMarker } from '../hud';
import { stoneGeometry } from '../forest';
import { disposeScene, type Zone, type ZoneAction } from './zone';

/** Mossbrook ruins: the village emptied when the Blight came, and the forest took it back.
 *  Roofless cottages with trees growing through them, a broken palisade, a giant plaza tree,
 *  and the old well, whose spring still heals. No one lives here: what the villagers knew is
 *  left in notes, chalk and carvings. Built on entry, disposed on exit; every repeated part is
 *  one InstancedMesh, one shadow-casting sun with a tight shadow box, no point lights. */

/** The village is laid out below in plan units and drawn K times larger, so a cottage is a cottage beside Wren. */
const K = 1.5;
const PLAZA = { x: 0, z: 0, r: 15 };
const ROAD = { x0: -2.2, x1: 2.2, z0: 10, z1: 24 };
const GATE = { x: 0, z: 23 };
type Spot = { x: number; z: number; r: number };
const HOUSES: (Spot & { tint: number })[] = [
  { x: -10.5, z: -5.5, r: 3, tint: 0xcfc4ae },
  { x: -4.5, z: -12, r: 3, tint: 0xc4b89c },
  { x: 5, z: -12, r: 3, tint: 0xd2c8b4 },
  { x: 11, z: -4.5, r: 3, tint: 0xc8b494 },
  { x: 11, z: 6.5, r: 3, tint: 0xd0c0a0 },
  { x: -11, z: 6.5, r: 3, tint: 0xc2b294 },
];
const WELL: Spot = { x: 3, z: -1, r: 1.5 };
const TREE: Spot = { x: -4.5, z: 0.5, r: 1.6 };

/** Oren's stall, beside the road just inside the gate. */
const STALL: Spot = { x: 5.2, z: 8.6, r: 1.15 }, STALL_FACE = -1.25;

const makeRnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Trees that have grown up inside the old plaza ring (solid, like the houses). */
const YARD_TREES: Spot[] = (() => {
  const r = makeRnd(23), out: Spot[] = [];
  for (let i = 0; out.length < 6 && i < 600; i++) {
    const a = r() * Math.PI * 2, d = 8 + r() * 6.5, x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (Math.abs(x) < 3.6 && z > 0) continue; // the road stays clear
    if ([...HOUSES, WELL, TREE, STALL, ...out].some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 2)) continue;
    out.push({ x, z, r: 0.75 });
  }
  return out;
})();
const SOLIDS: Spot[] = [...HOUSES, WELL, TREE, STALL, ...YARD_TREES];

/** Signed distance to open ground (negative = walkable). */
function openDist(x: number, z: number) {
  const dx = Math.max(ROAD.x0 - x, 0, x - ROAD.x1), dz = Math.max(ROAD.z0 - z, 0, z - ROAD.z1);
  const road = dx || dz ? Math.hypot(dx, dz) : Math.max(ROAD.x0 - x, x - ROAD.x1, ROAD.z0 - z, z - ROAD.z1);
  let d = Math.min(Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r, road);
  for (const s of SOLIDS) d = Math.max(d, s.r - Math.hypot(x - s.x, z - s.z));
  return d;
}
const groundY = (x: number, z: number) => { const out = Math.hypot(x, z * 0.9) - 17; return out > 0 && !(Math.abs(x) < 3 && z > 0) ? Math.min(7, (out * 0.32) ** 1.6) : 0; };

/** A spot one step in front of a house's (empty) doorway. */
const frontOf = (h: Spot, d = 3.7) => { const l = Math.hypot(h.x, h.z); return { x: h.x - (h.x / l) * d, z: h.z - (h.z / l) * d }; };

interface Note { name: string; x: number; z: number; lines: string[]; i: number; glint: THREE.Sprite; read: boolean }
const NOTES: { name: string; at: { x: number; z: number }; kind: 'book' | 'post' | 'chalk' | 'sign'; lines: string[] }[] = [
  { name: "Elder Bramble's journal", at: frontOf(HOUSES[1]), kind: 'book', lines: [
    "Elder Bramble's journal: 'The Blight crept in from the old shrine. Only the three Ancient Beacons can push it back.'",
    "'The north beacon is guarded by a Thorn Husk. Its front is all thorns. Strike its back.'",
    "'Raise your shield the very moment a blow lands and you will parry. Even the Husk reels from that.'",
    "'Under the waking clearing lies a hollow full of light. Some say a Heart Seed grows there.'",
    "'When all three beacons sing, the Blight Core will wake at the Ancient Tree. We cannot wait for that day. We leave at dawn.'",
  ] },
  { name: 'A note nailed to the well', at: { x: WELL.x + 2.3, z: WELL.z + 0.8 }, kind: 'post', lines: [
    "'The deep spring still runs clean. Drink, whoever finds this.' (signed: Miri)",
    "'Since the Blight came, the birds stopped singing. We are going where they went.'",
    "'Mind the river east of the shrine. Push the stone block onto the glowing plate to raise the bridge.'",
  ] },
  { name: "Pip's chalk drawings", at: frontOf(HOUSES[4]), kind: 'chalk', lines: [
    "Chalk on a broken wall: a little knight spinning a sword. Underneath, in big letters: 'CLICK THREE TIMES!'",
    "A purple heart with legs, drawn over the west woods. 'big heart thing lives here'",
    "A stick figure tumbling head over heels. 'press C to roll!! i practise all day'. The rain has washed half of it away.",
  ] },
  { name: 'A weathered signpost', at: { x: -3.6, z: 10.6 }, kind: 'sign', lines: [
    "'Mossbrook. The roots of the Ancient Tree guard us.' Someone has scratched out the last three words.",
    "Carved below, in a smaller hand: 'Pink seeds in the forest will mend you. The Blight hates them.'",
  ] },
];

const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _s = new THREE.Vector3();
/** Matrix from position, scale and YXZ rotation. */
const T = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));

/** Collects instances of one part, then becomes a single InstancedMesh. */
class Batch {
  private list: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  constructor(readonly geo: THREE.BufferGeometry, readonly mat: THREE.Material, private shadow = true) {}
  add(m: THREE.Matrix4, color = 0xffffff) { this.list.push({ m, c: new THREE.Color(color) }); }
  flush(scene: THREE.Object3D) {
    if (!this.list.length) { this.geo.dispose(); this.mat.dispose(); return; }
    const im = new THREE.InstancedMesh(this.geo, this.mat, this.list.length);
    this.list.forEach((e, i) => { im.setMatrixAt(i, e.m); im.setColorAt(i, e.c); });
    im.castShadow = this.shadow; im.receiveShadow = true;
    scene.add(im);
  }
}
const up0 = (g: THREE.BufferGeometry) => g.translate(0, 0.5, 0); // base at y = 0

function softDot(inner: string, outer: string) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!, rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, inner); rg.addColorStop(1, outer);
  g.fillStyle = rg; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** A tuft of seven thin, arching blades. */
function tuftGeometry() {
  const pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = 0.03 + (i % 3) * 0.045, x = Math.cos(a) * r, z = Math.sin(a) * r, wx = -Math.sin(a) * 0.014, wz = Math.cos(a) * 0.014, h = 0.28 + (i % 4) * 0.07, o = 0.05 + (i % 3) * 0.05, cx = Math.cos(a), cz = Math.sin(a);
    const l = [x - wx, 0, z - wz], q = [x + wx, 0, z + wz], ml = [x - wx * 0.7 + cx * o * 0.4, h * 0.6, z - wz * 0.7 + cz * o * 0.4], mr = [x + wx * 0.7 + cx * o * 0.4, h * 0.6, z + wz * 0.7 + cz * o * 0.4], t = [x + cx * o, h, z + cz * o];
    pos.push(...l, ...q, ...ml, ...q, ...mr, ...ml, ...ml, ...mr, ...t);
    for (let k = 0; k < 9; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export class VillageZone implements Zone {
  readonly id = 'village';
  readonly title = 'Ruins of Mossbrook';
  scene = new THREE.Scene();
  private land = new THREE.Group();
  enemies: Enemies;
  sparkles: Sparkles;
  puffs: Sparkles;
  spawn = { x: 0, z: 16 * K, facing: Math.PI };
  ceiling = Infinity;
  bounds: [number, number, number] = [-26 * K, -26 * K, 52 * K];
  grade = 0.8;
  private notes: Note[] = [];
  private leaves: THREE.Points;
  private drank = false;
  private merchant: Merchant;
  private rnd = makeRnd(11);
  // Shared parts, flushed to InstancedMeshes once everything is placed.
  private wall = new Batch(up0(stoneGeometry(new THREE.BoxGeometry(1, 1, 1, 4, 4, 2), 0.035, 3, 0.62)), new THREE.MeshLambertMaterial({ vertexColors: true }));
  private rubble = new Batch(stoneGeometry(new THREE.DodecahedronGeometry(0.5, 1), 0.08, 2.5, 0.55), new THREE.MeshLambertMaterial({ vertexColors: true }));
  private wood = new Batch(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  private post = new Batch(up0(new THREE.CylinderGeometry(0.1, 0.13, 1, 6)), new THREE.MeshLambertMaterial({ color: 0x5a4632 }));
  private trunk = new Batch(up0(new THREE.CylinderGeometry(0.62, 1, 1, 8, 3)), new THREE.MeshLambertMaterial({ color: 0x4e4032 }));
  private crown = new Batch(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
  private pine = new Batch(new THREE.ConeGeometry(1.9, 3.4, 7), new THREE.MeshLambertMaterial({ color: 0x35603a, flatShading: true }));
  private ivy = new Batch(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), false);

  constructor() {
    const s = this.scene;
    // Overcast and still: grey-green sky, soft fog, a weak sun.
    s.background = new THREE.Color(0x8e9f98);
    s.fog = new THREE.Fog(0x8fa298, 22, 115);
    this.land.scale.setScalar(K); s.add(this.land);
    s.add(new THREE.HemisphereLight(0xd4dedc, 0x4a5040, 1.35));
    const sun = new THREE.DirectionalLight(0xfff0d4, 2.3);
    sun.position.set(-27, 42, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -36; sc.right = sc.top = 36; sc.near = 5; sc.far = 120;
    sun.shadow.bias = -0.0006;
    s.add(sun, sun.target);

    this.buildGround();
    HOUSES.forEach((h) => this.ruin(h));
    this.buildPlaza();
    this.buildForest();
    this.buildFlora();
    this.buildNotes();
    for (const b of [this.wall, this.rubble, this.wood, this.post, this.trunk, this.crown, this.pine, this.ivy]) b.flush(this.land);

    // Falling leaves and drifting seed fluff instead of chimney smoke.
    const N = 140, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(this.rnd() - 0.5) * 44, this.rnd() * 12, (this.rnd() - 0.5) * 44], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.leaves = new THREE.Points(g, new THREE.PointsMaterial({ map: softDot('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: 0xc8b060, size: 0.28, transparent: true, opacity: 0.8, depthWrite: false }));
    this.land.add(this.leaves);

    this.merchant = new Merchant(s, STALL.x * K, STALL.z * K, STALL_FACE);
    this.enemies = new Enemies(s); // nothing hunts here any more
    this.sparkles = new Sparkles(s, 0xb6ff6a, 200);
    this.puffs = new Sparkles(s, 0xa89a7c, 120, 0.4);
  }

  walkable(x: number, z: number) { return openDist(x / K, z / K) < 0; }
  dist(x: number, z: number) { return openDist(x / K, z / K) * K; }
  polluteCircle() { /* the Blight passed through long ago */ }
  cameraLimit(fx: number, fz: number, dx: number, dz: number, d: number) {
    for (let t = 0.5; t <= d; t += 0.25) {
      const x = (fx + dx * t) / K, z = (fz + dz * t) / K;
      for (const h of SOLIDS) if (Math.hypot(x - h.x, z - h.z) < h.r - 0.1) return Math.max(1.2, t - 0.3);
    }
    return d;
  }

  private nearest(p: THREE.Vector3) {
    let best: Note | null = null, bd = 2.8;
    for (const n of this.notes) { const d = Math.hypot(p.x - n.x * K, p.z - n.z * K); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  private nearWell(p: THREE.Vector3) { return Math.hypot(p.x - WELL.x * K, p.z - WELL.z * K) < WELL.r * K + 1.4; }
  private nearGate(p: THREE.Vector3) { return Math.hypot(p.x - GATE.x * K, p.z - GATE.z * K) < 4; }

  private nearStall(p: THREE.Vector3) { return Math.hypot(p.x - STALL.x * K, p.z - STALL.z * K) < 3.8; }

  prompt(p: THREE.Vector3) {
    if (this.nearStall(p)) return 'Press E to trade with Oren';
    const n = this.nearest(p);
    if (n) return `Press E to examine ${n.name.replace(/^A /, 'the ').replace(/^a /, 'the ')}`;
    if (this.nearWell(p)) return 'Press E to drink from the old well';
    if (this.nearGate(p)) return 'Press E to return to the forest';
    return '';
  }

  interact(p: THREE.Vector3): ZoneAction | null {
    if (this.nearStall(p)) return { shop: true, sound: 'chime' };
    const n = this.nearest(p);
    if (n) {
      const text = n.lines[n.i % n.lines.length];
      n.i++;
      n.read = true;
      return { talk: { who: n.name, text }, sound: 'chime' };
    }
    if (this.nearWell(p)) {
      this.drank = true;
      this.sparkles.emit(WELL.x * K, WELL.z * K, 30, 1.2, 3);
      return { heal: true, banner: 'The spring still runs clean. You are restored', sound: 'heart' };
    }
    if (this.nearGate(p)) return { exit: true };
    return null;
  }

  objective() {
    const read = this.notes.filter((n) => n.read).length;
    if (!this.drank) return 'No Blight here. Trade shards with Oren, or drink from the old well to heal';
    return read < this.notes.length ? `Search the ruins for what the villagers left (${read}/${this.notes.length})` : 'Nothing left here but roots. Head back out';
  }

  markers(): MapMarker[] {
    const m: MapMarker[] = [{ x: GATE.x * K, z: GATE.z * K, kind: 'exit' }, { x: WELL.x * K, z: WELL.z * K, kind: 'well' }, { x: STALL.x * K, z: STALL.z * K, kind: 'trader' }];
    for (const n of this.notes) if (!n.read) m.push({ x: n.x * K, z: n.z * K, kind: 'memory' });
    return m;
  }

  update(dt: number, t: number, kp: THREE.Vector3) {
    this.merchant.update(dt, t, kp);
    const p = this.leaves.geometry.attributes.position as THREE.BufferAttribute, a = p.array as Float32Array;
    for (let i = 0; i < a.length / 3; i++) {
      a[i * 3] += (Math.sin(t * 0.9 + i) * 0.5 + 0.25) * dt;
      a[i * 3 + 1] -= dt * (0.35 + (i % 4) * 0.08);
      a[i * 3 + 2] += Math.cos(t * 0.7 + i * 1.3) * 0.4 * dt;
      if (a[i * 3 + 1] < 0) { a[i * 3] = (this.rnd() - 0.5) * 44; a[i * 3 + 1] = 9 + this.rnd() * 5; a[i * 3 + 2] = (this.rnd() - 0.5) * 44; }
    }
    p.needsUpdate = true;
    for (const n of this.notes) {
      const m = n.glint.material as THREE.SpriteMaterial;
      m.opacity = n.read ? 0.12 : 0.45 + Math.sin(t * 2.6 + n.x) * 0.3;
      n.glint.scale.setScalar(0.55 + Math.sin(t * 2.6 + n.x) * 0.08);
    }
    this.sparkles.update(dt);
    this.puffs.update(dt);
  }

  dispose() { this.merchant.dispose(); disposeScene(this.scene); }

  // ---- builders ----

  private buildGround() {
    const W = 80;
    const g = new THREE.PlaneGeometry(W, W, W, W);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), c = new THREE.Color();
    const grass = new THREE.Color(0x4e6838), grass2 = new THREE.Color(0x5e7640), dirt = new THREE.Color(0x7a6c50), litter = new THREE.Color(0x7a6438), hill = new THREE.Color(0x3e5a30);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), n = hash(Math.floor(x * 0.7), Math.floor(z * 0.7)), n2 = hash(Math.floor(x * 0.25) + 9, Math.floor(z * 0.25));
      const y = groundY(x, z) + (groundY(x, z) > 0 ? n * 0.4 : 0);
      p.setY(i, y);
      c.copy(grass).lerp(grass2, n);
      // The old paths are mostly grassed over: dirt only shows through in patches.
      const path = Math.min(Math.hypot(x, z) / 6.5, Math.abs(x) < 2.4 && z > 4 ? 0 : 9);
      if (path < 1 && n2 > 0.35) c.lerp(dirt, (1 - path * path) * 0.7);
      if (n2 > 0.75) c.lerp(litter, 0.5); // drifts of dead leaves
      if (y > 0.5) c.lerp(hill, Math.min(1, y / 5));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    ground.receiveShadow = true;
    this.land.add(ground);
  }

  /** A tree: trunk, then a crown of leaf clumps. `lean` tips it over toward `dir`. */
  private tree(x: number, y: number, z: number, h: number, r: number, crown: number, lean = 0, dir = 0) {
    const rx = lean * Math.cos(dir), rz = -lean * Math.sin(dir);
    this.trunk.add(T(x, y, z, r, h, r, rx, 0, rz), 0xb0a898);
    const top = _v.set(0, h, 0).applyEuler(new THREE.Euler(rx, 0, rz, 'YXZ')).add(new THREE.Vector3(x, y, z)).clone();
    const greens = [0x4a6e38, 0x587a40, 0x42663a, 0x667e44];
    const n = 3 + Math.floor(this.rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rnd(), d = i === 0 ? 0 : crown * 0.7;
      const k = crown * (0.6 + this.rnd() * 0.4);
      this.crown.add(T(top.x + Math.sin(a) * d, top.y - 0.3 + this.rnd() * crown * 0.5, top.z + Math.cos(a) * d, k, k * 0.8, k, 0, this.rnd() * 6), greens[(i + Math.floor(x)) & 3]);
    }
  }

  /** Thick roots fanning out from a trunk across the ground (or draped over walls). */
  private roots(x: number, z: number, n: number, len: number, r: number, y = 0.5) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rnd() * 0.5;
      this.trunk.add(T(x, y, z, r * (0.7 + this.rnd() * 0.5), len * (0.7 + this.rnd() * 0.5), r, Math.PI / 2 + 0.12 + this.rnd() * 0.15, a), 0xa0988a);
    }
  }

  /** One cottage gone to ruin: broken stone walls, a fallen roof, a tree grown up through it. */
  private ruin(h: Spot & { tint: number }) {
    const rnd = this.rnd, rot = Math.atan2(-h.x, -h.z);
    const base = new THREE.Matrix4().compose(_v.set(h.x, 0, h.z), _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), _s.set(1, 1, 1));
    const at = (m: THREE.Matrix4) => base.clone().multiply(m);
    const W = 2.3, D = 2, TH = 0.28, H = 2.5;
    const segs: [number, number, number, number][] = [
      [-W, -W / 3, -D, -D], [-W / 3, W / 3, -D, -D], [W / 3, W, -D, -D], // back
      [-W, -W, -D, 0], [-W, -W, 0, D], [W, W, -D, 0], [W, W, 0, D],    // sides
      [-W, -0.6, D, D], [0.6, W, D, D],                                // front, empty doorway between
    ];
    segs.forEach(([x0, x1, z0, z1], k) => {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = Math.max(TH, x1 - x0), sz = Math.max(TH, z1 - z0);
      const r = rnd();
      if (r < 0.15 && k < 7) { // collapsed into a heap
        for (let i = 0; i < 4; i++) this.rubble.add(at(T(cx + (rnd() - 0.5) * sx, 0.1, cz + (rnd() - 0.5) * sz, 0.5 + rnd() * 0.5, 0.35 + rnd() * 0.3, 0.5 + rnd() * 0.5, rnd(), rnd() * 6, rnd())), h.tint);
        return;
      }
      const hh = H * (r < 0.4 ? 0.35 + rnd() * 0.35 : 0.8 + rnd() * 0.2);
      this.wall.add(at(T(cx, 0, cz, sx, hh, sz)), h.tint);
      // Jagged top: a narrower block still standing on part of it.
      if (rnd() < 0.65) {
        const along = sx > sz, f = 0.25 + rnd() * 0.3, off = (rnd() - 0.5) * (1 - f) * (along ? sx : sz);
        this.wall.add(at(T(cx + (along ? off : 0), hh - 0.05, cz + (along ? 0 : off), along ? sx * f : sx, 0.25 + rnd() * 0.5, along ? sz : sz * f)), h.tint);
      }
      // Ivy over the top and trailing down the face.
      const nIvy = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < nIvy; i++) {
        const u = rnd() - 0.5, ix = cx + (sx > sz ? u * sx : 0), iz = cz + (sx > sz ? 0 : u * sz), k2 = 0.7 + rnd() * 0.8;
        this.ivy.add(at(T(ix, hh * (0.55 + rnd() * 0.5), iz, k2, k2 * (1.5 + rnd() * 1.5), k2, 0, rnd() * 6)), rnd() < 0.5 ? 0x3e6630 : 0x4d7a34);
      }
      if (rnd() < 0.5) this.rubble.add(at(T(cx + (rnd() - 0.5) * sx, 0.12, cz + (rnd() - 0.5) * sz + (rnd() < 0.5 ? 0.5 : -0.5), 0.45, 0.3, 0.45, rnd(), rnd() * 6, 0)), h.tint);
    });
    // Corner posts: some still standing at an angle, one or two snapped off.
    for (const [bx, bz] of [[-W, -D], [W, -D], [-W, D], [W, D]]) {
      const snapped = rnd() < 0.4;
      this.wood.add(at(T(bx, snapped ? 0.5 : 1.3, bz, 0.2, snapped ? 1 : 2.6, 0.2, (rnd() - 0.5) * 0.15, 0, (rnd() - 0.5) * 0.15)), 0x5e4a36);
    }
    // The roof fell in: plank slabs leaning from the wall tops down to the floor, a ridge beam across.
    for (const side of [-1, 1]) {
      if (rnd() < 0.25) continue;
      const tilt = 0.55 + rnd() * 0.35;
      this.wood.add(at(T((rnd() - 0.5) * 0.6, 1.0 + rnd() * 0.4, side * 0.65, 4.0 + rnd() * 0.6, 0.12, 2.4, side * tilt, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.2)), rnd() < 0.5 ? 0x5a4c3a : 0x4c5a38);
    }
    this.wood.add(at(T(0, 1.3, (rnd() - 0.5) * 0.8, 5, 0.22, 0.22, 0, 0, 0.45 * (rnd() < 0.5 ? -1 : 1))), 0x4e3c2c);
    // Rubble scattered round the footprint.
    for (let i = 0; i < 7; i++) {
      const a = rnd() * Math.PI * 2, d = 1.6 + rnd() * 1.3;
      this.rubble.add(at(T(Math.sin(a) * d * 1.1, 0.08, Math.cos(a) * d, 0.3 + rnd() * 0.35, 0.2 + rnd() * 0.25, 0.3 + rnd() * 0.35, rnd(), rnd() * 6, rnd())), h.tint);
    }
    // A tree has grown up through the floor; its roots spill over the walls.
    const tx = h.x + (rnd() - 0.5) * 1.4, tz = h.z + (rnd() - 0.5) * 1.2;
    this.tree(tx, 0, tz, 8 + rnd() * 3, 0.34 + rnd() * 0.12, 1.8 + rnd() * 0.6, (rnd() - 0.5) * 0.2, rnd() * 6);
    this.roots(tx, tz, 4, 2.6, 0.2, 0.9);
  }

  /** Plaza: giant tree, the old well, broken palisade and gate, toppled lantern posts. */
  private buildPlaza() {
    const s = this.land, rnd = this.rnd;
    // The plaza tree has become a giant; its roots sprawl across the square.
    this.tree(TREE.x, 0, TREE.z, 11, 1.15, 3.6);
    this.tree(TREE.x + 0.4, 6.5, TREE.z - 0.3, 4, 0.5, 2.6, 0.6, 2.2); // a big low bough
    this.roots(TREE.x, TREE.z, 8, 3.8, 0.36, 0.55);
    for (const t of YARD_TREES) { this.tree(t.x, 0, t.z, 6 + rnd() * 3, 0.32 + rnd() * 0.12, 1.8 + rnd() * 0.8, (rnd() - 0.5) * 0.2, rnd() * 6); this.roots(t.x, t.z, 3, 1.6, 0.14, 0.3); }

    // Well: stone ring with moss and ivy, roof fallen off beside it, water still clear.
    const ring = stoneGeometry(new THREE.CylinderGeometry(1.2, 1.3, 0.9, 14, 2, true), 0.04, 3, 0.5);
    const well = new THREE.Mesh(ring, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    well.position.set(WELL.x, 0.45, WELL.z); well.castShadow = well.receiveShadow = true; s.add(well);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.15, 14), new THREE.MeshStandardMaterial({ color: 0x2a5a6a, roughness: 0.05, metalness: 0.3 }));
    water.rotation.x = -Math.PI / 2; water.position.set(WELL.x, 0.55, WELL.z); s.add(water);
    this.wood.add(T(WELL.x - 1.05, 0, WELL.z, 0.16, 2.2, 0.16), 0x5a4632);
    this.wood.add(T(WELL.x + 1.05, 0.45, WELL.z, 0.16, 0.9, 0.16), 0x5a4632); // snapped
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.9, 4), new THREE.MeshLambertMaterial({ color: 0x4e4a34, flatShading: true }));
    roof.position.set(WELL.x + 2.2, 0.35, WELL.z - 1.6); roof.rotation.set(0.5, 0.7, 1.9); roof.castShadow = true; s.add(roof);
    for (let i = 0; i < 8; i++) { const a = rnd() * 6.3; this.ivy.add(T(WELL.x + Math.sin(a) * 1.25, 0.5 + rnd() * 0.4, WELL.z + Math.cos(a) * 1.25, 0.7, 1.2, 0.7, 0, a), 0x3e6630); }

    // Gate over the road: one post snapped, the crossbeam hanging from the other, sign in the grass.
    this.wood.add(T(GATE.x - 2.6, 0, GATE.z, 0.45, 4.2, 0.45, 0, 0, 0.05), 0x5a4632);
    this.wood.add(T(GATE.x + 2.6, 0, GATE.z, 0.45, 1.5, 0.45, 0.1, 0, -0.08), 0x5a4632);
    this.wood.add(T(GATE.x + 0.2, 2.7, GATE.z, 6.2, 0.4, 0.5, 0, 0, -0.42), 0x4e3c2c);
    this.wood.add(T(GATE.x + 3.4, 0.35, GATE.z + 0.8, 2.4, 0.8, 0.1, -1.2, 0.3, 0), 0x8a7650);
    for (let i = 0; i < 6; i++) this.ivy.add(T(GATE.x - 2.6 + (rnd() - 0.5) * 0.4, rnd() * 3.6, GATE.z + (rnd() - 0.5) * 0.4, 0.8, 1.6, 0.8, 0, rnd() * 6), 0x456e32);

    // Palisade: gaps, leaning stakes, some flat in the grass.
    const R = PLAZA.r + 0.8;
    const stake = (x: number, z: number) => {
      const r = rnd();
      if (r < 0.38) return;
      if (r < 0.52) { this.post.add(T(x, 0.12, z, 1, 1.3, 1, Math.PI / 2, rnd() * 6, 0)); return; }
      this.post.add(T(x, 0, z, 1, 1.3 * (0.5 + rnd() * 0.5), 1, (rnd() - 0.5) * 0.6, 0, (rnd() - 0.5) * 0.6));
    };
    for (let a = 0; a < Math.PI * 2; a += 1.15 / R) {
      const x = Math.sin(a) * R, z = Math.cos(a) * R;
      if (!(Math.abs(x) < 3 && z > 0)) stake(x, z);
    }
    for (let z = PLAZA.r + 0.5; z < GATE.z - 0.5; z += 1.15) { stake(-3, z); stake(3, z); }

    // Lantern posts, dark and askew; two have fallen.
    const lamps: [number, number][] = [[-3, 12], [3, 17], [-3, 21], [6, -6], [-7, -7], [7, 9], [-8, 10], [0, -14]];
    lamps.forEach(([x, z], i) => {
      if (i % 4 === 1) { this.wood.add(T(x + 0.6, 0.1, z, 0.12, 0.12, 2.6, 0, rnd() * 6, 0), 0x4a3a2a); return; }
      const lx = (rnd() - 0.5) * 0.3, lz = (rnd() - 0.5) * 0.3;
      this.wood.add(T(x, 0, z, 0.14, 2.6, 0.14, lx, 0, lz), 0x4a3a2a);
      this.wood.add(T(x + Math.sin(-lz) * 2.7, 2.75, z + Math.sin(lx) * 2.7, 0.3, 0.36, 0.3, lx, 0, lz), 0x3a3a34);
    });
  }

  /** The forest pressing in around the village: a mix of broadleaf and pine. */
  private buildForest() {
    const rnd = this.rnd;
    for (let i = 0, n = 0; n < 120 && i < 4000; i++) {
      const a = rnd() * Math.PI * 2, r = 20 + rnd() * 18, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(x) < 5 && z > 0) continue; // keep the road view open
      const y = groundY(x, z), k = 0.8 + rnd() * 0.7;
      if (rnd() < 0.55) this.tree(x, y, z, (5 + rnd() * 4) * k, 0.3 * k, 2.2 * k, (rnd() - 0.5) * 0.15, rnd() * 6);
      else {
        this.trunk.add(T(x, y, z, 0.3 * k, 2.2 * k, 0.3 * k), 0xa89c8c);
        this.pine.add(T(x, y + 3.2 * k, z, k, k, k, 0, rnd() * 6));
        this.pine.add(T(x, y + 4.8 * k, z, k * 0.72, k * 0.78, k * 0.72, 0, rnd() * 6), 0xc8dcc0);
      }
      n++;
    }
  }

  /** Tall grass everywhere, thinner on the old paths; ferns and saplings at the edges. */
  private buildFlora() {
    const rnd = this.rnd, m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    const gt: [number, number][] = [];
    for (let i = 0; gt.length < 3200 && i < 30000; i++) {
      const x = (rnd() - 0.5) * 40, z = (rnd() - 0.5) * 52, d = openDist(x, z);
      const onPath = (Math.abs(x) < 2 && z > 5) || Math.hypot(x, z) < 6;
      if (d < 3 && (!onPath || rnd() < 0.25)) gt.push([x, z]);
    }
    const tufts = new THREE.InstancedMesh(tuftGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), gt.length);
    const c = new THREE.Color();
    gt.forEach(([x, z], i) => {
      const k = 0.6 + rnd() * 0.9;
      tufts.setMatrixAt(i, m.compose(v.set(x, groundY(x, z) - 0.02, z), q.setFromEuler(e.set((rnd() - 0.5) * 0.2, rnd() * 6, (rnd() - 0.5) * 0.2)), s.set(k, k, k)));
      tufts.setColorAt(i, c.set(rnd() < 0.15 ? 0x8a8450 : rnd() < 0.5 ? 0x5e8038 : 0x4e7032));
    });
    this.land.add(tufts);
    // Saplings and bushes crowding the walls and fence line.
    for (let i = 0, n = 0; n < 70 && i < 3000; i++) {
      const x = (rnd() - 0.5) * 36, z = (rnd() - 0.5) * 36, d = openDist(x, z);
      if (d < -1.6 || d > 1.5 || (Math.abs(x) < 2.6 && z > 4)) continue;
      const k = 0.4 + rnd() * 0.6;
      this.ivy.add(T(x, 0.25 * k, z, 1.6 * k, 1.1 * k, 1.6 * k, 0, rnd() * 6), rnd() < 0.5 ? 0x456e32 : 0x557a38);
      n++;
    }
  }

  /** What the villagers left behind, each with a soft glint so it can be found. */
  private buildNotes() {
    const glintTex = softDot('rgba(255,244,210,1)', 'rgba(255,230,160,0)');
    for (const def of NOTES) {
      const { x, z } = def.at;
      if (def.kind === 'book') {
        this.rubble.add(T(x, 0.3, z, 1.1, 0.7, 0.9), 0xb8ae9a);
        this.wood.add(T(x, 0.62, z, 0.5, 0.08, 0.36, 0, 0.4, 0.06), 0x6a3a2a);
      } else if (def.kind === 'post') {
        this.wood.add(T(x, 0, z, 0.16, 1.5, 0.16), 0x5a4632);
        this.wood.add(T(x, 1.15, z + 0.1, 0.34, 0.44, 0.02, 0, 0, 0.12), 0xd8cca8);
      } else if (def.kind === 'sign') {
        this.wood.add(T(x, 0, z, 0.18, 2.1, 0.18, 0, 0, 0.12), 0x5a4632);
        this.wood.add(T(x + 0.25, 1.7, z, 1.3, 0.42, 0.08, 0, 0.5, -0.25), 0x7a6646);
      } else {
        // A low broken wall with a child's chalk drawing on it.
        this.wall.add(T(x, 0, z, 2.2, 1.3, 0.35, 0, Math.atan2(-x, -z)), 0xb8ae98);
        const c = document.createElement('canvas'); c.width = 128; c.height = 64;
        const g = c.getContext('2d')!;
        g.strokeStyle = 'rgba(240,240,232,.85)'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.arc(40, 20, 7, 0, 7); g.moveTo(40, 27); g.lineTo(40, 44); g.moveTo(40, 44); g.lineTo(32, 58); g.moveTo(40, 44); g.lineTo(48, 58);
        g.moveTo(28, 34); g.lineTo(52, 32); g.moveTo(52, 32); g.lineTo(70, 14); g.stroke();
        g.beginPath(); g.arc(58, 30, 22, -1.2, 1.4); g.stroke();
        g.fillStyle = 'rgba(200,120,255,.8)'; g.beginPath(); g.arc(98, 24, 10, 0, 7); g.fill();
        g.strokeStyle = 'rgba(200,120,255,.8)'; g.beginPath(); g.moveTo(92, 32); g.lineTo(88, 46); g.moveTo(104, 32); g.lineTo(108, 46); g.stroke();
        const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
        const art = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false }));
        const yaw = Math.atan2(-x, -z);
        art.position.set(x + Math.sin(yaw) * 0.19, 0.68, z + Math.cos(yaw) * 0.19);
        art.rotation.y = yaw;
        this.land.add(art);
      }
      const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      glint.position.set(x, def.kind === 'sign' ? 1.9 : def.kind === 'post' ? 1.3 : 0.95, z);
      this.land.add(glint);
      this.notes.push({ name: def.name, x, z, lines: def.lines, i: 0, glint, read: false });
    }
    // The chalk wall stands in front of a house: keep Wren from walking through it.
    const chalk = NOTES.find((n) => n.kind === 'chalk')!;
    if (!SOLIDS.some((s) => s.x === chalk.at.x && s.z === chalk.at.z)) SOLIDS.push({ x: chalk.at.x, z: chalk.at.z, r: 0.9 });
  }
}
