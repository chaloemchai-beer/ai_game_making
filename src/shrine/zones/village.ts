import * as THREE from 'three';
import { Enemies } from '../enemies';
import { Sparkles } from '../../game/effects';
import type { MapMarker } from '../hud';
import { disposeScene, type Zone, type ZoneAction } from './zone';

/** Mossbrook: a sunny hamlet the Blight has not reached. A safe stop between fights:
 *  villagers with hints and lore, and a well that restores Wren to full health.
 *  Built on entry, disposed on exit. Houses, fences, trees, lanterns, flowers and grass are
 *  each one InstancedMesh; one shadow-casting sun with a tight shadow box. */

const PLAZA = { x: 0, z: 0, r: 15 };
const ROAD = { x0: -2.2, x1: 2.2, z0: 10, z1: 24 };
const GATE = { x: 0, z: 23 };
type Spot = { x: number; z: number; r: number };
const HOUSES: (Spot & { tint: number; roof: number })[] = [
  { x: -10.5, z: -5.5, r: 3, tint: 0xf0e2c4, roof: 0x9a6a3a },
  { x: -4.5, z: -12, r: 3, tint: 0xe8d6b4, roof: 0x6f8f4a },
  { x: 5, z: -12, r: 3, tint: 0xf3e7cf, roof: 0xa8743c },
  { x: 11, z: -4.5, r: 3, tint: 0xead2ae, roof: 0x7d5a3a },
  { x: 11, z: 6.5, r: 3, tint: 0xf1dfbd, roof: 0x5f8a52 },
  { x: -11, z: 6.5, r: 3, tint: 0xe6d3b0, roof: 0x9c5f34 },
];
const WELL: Spot = { x: 3, z: -1, r: 1.5 };
const TREE: Spot = { x: -4.5, z: 0.5, r: 1.1 };
const SOLIDS: Spot[] = [...HOUSES, WELL, TREE];

interface Npc { name: string; x: number; z: number; obj: THREE.Group; lines: string[]; i: number; home: { x: number; z: number }; wander: number }

const rnd = (() => { let s = 11; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Signed distance to open ground (negative = walkable), ignoring NPCs. */
function openDist(x: number, z: number) {
  const dx = Math.max(ROAD.x0 - x, 0, x - ROAD.x1), dz = Math.max(ROAD.z0 - z, 0, z - ROAD.z1);
  const road = dx || dz ? Math.hypot(dx, dz) : Math.max(ROAD.x0 - x, x - ROAD.x1, ROAD.z0 - z, z - ROAD.z1);
  let d = Math.min(Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r, road);
  for (const s of SOLIDS) d = Math.max(d, s.r - Math.hypot(x - s.x, z - s.z));
  return d;
}

export class VillageZone implements Zone {
  readonly id = 'village';
  readonly title = 'Mossbrook Village';
  scene = new THREE.Scene();
  enemies: Enemies;
  sparkles: Sparkles;
  puffs: Sparkles;
  spawn = { x: 0, z: 15.5, facing: Math.PI };
  ceiling = Infinity;
  bounds: [number, number, number] = [-26, -26, 52];
  grade = 1;
  private npcs: Npc[] = [];
  private smoke: THREE.Points;
  private lampMat: THREE.MeshStandardMaterial;
  private drank = false;

  constructor() {
    const s = this.scene;
    s.background = new THREE.Color(0xa8d3ef);
    s.fog = new THREE.Fog(0xc4e0ee, 30, 95);
    s.add(new THREE.HemisphereLight(0xd8ecff, 0x4f6234, 1.25));
    const sun = new THREE.DirectionalLight(0xffe2b0, 2.4);
    sun.position.set(-18, 28, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -26; sc.right = sc.top = 26; sc.near = 5; sc.far = 80;
    sun.shadow.bias = -0.0006;
    s.add(sun, sun.target);

    this.buildGround();
    this.buildHouses();
    this.lampMat = this.buildProps();
    this.buildTrees();
    this.buildFlora();
    this.buildNpcs();

    // Chimney smoke: one Points cloud cycling upward.
    const N = 90, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([0, -99, 0], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const cg = c.getContext('2d')!, rg = cg.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,255,255,.9)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    cg.fillStyle = rg; cg.fillRect(0, 0, 32, 32);
    this.smoke = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0xe8e4dc, size: 1.1, transparent: true, opacity: 0.35, depthWrite: false }));
    s.add(this.smoke);

    this.enemies = new Enemies(s); // the village is safe: none spawned
    this.sparkles = new Sparkles(s, 0xb6ff6a, 200);
    this.puffs = new Sparkles(s, 0xcbb894, 120, 0.4);
  }

  walkable(x: number, z: number) {
    if (openDist(x, z) >= 0) return false;
    for (const n of this.npcs) if ((x - n.obj.position.x) ** 2 + (z - n.obj.position.z) ** 2 < 0.36) return false;
    return true;
  }
  polluteCircle() { /* untouched by the Blight */ }
  cameraLimit(fx: number, fz: number, dx: number, dz: number, d: number) {
    for (let t = 0.5; t <= d; t += 0.25) {
      const x = fx + dx * t, z = fz + dz * t;
      for (const h of SOLIDS) if (Math.hypot(x - h.x, z - h.z) < h.r - 0.2) return Math.max(1.2, t - 0.3);
    }
    return d;
  }

  private nearest(p: THREE.Vector3) {
    let best: Npc | null = null, bd = 2.4;
    for (const n of this.npcs) { const d = Math.hypot(p.x - n.obj.position.x, p.z - n.obj.position.z); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  private nearWell(p: THREE.Vector3) { return Math.hypot(p.x - WELL.x, p.z - WELL.z) < WELL.r + 1.4; }
  private nearGate(p: THREE.Vector3) { return Math.hypot(p.x - GATE.x, p.z - GATE.z) < 2.8; }

  prompt(p: THREE.Vector3) {
    const n = this.nearest(p);
    if (n) return `Press E to talk to ${n.name}`;
    if (this.nearWell(p)) return 'Press E to drink from the well';
    if (this.nearGate(p)) return 'Press E to return to the shrine';
    return '';
  }

  interact(p: THREE.Vector3): ZoneAction | null {
    const n = this.nearest(p);
    if (n) {
      const text = n.lines[n.i % n.lines.length];
      n.i++;
      n.obj.rotation.y = Math.atan2(p.x - n.obj.position.x, p.z - n.obj.position.z);
      return { talk: { who: n.name, text }, sound: 'chime' };
    }
    if (this.nearWell(p)) {
      this.drank = true;
      this.sparkles.emit(WELL.x, WELL.z, 30, 1.2, 3);
      return { heal: true, banner: 'Cool well water restores you', sound: 'heart' };
    }
    if (this.nearGate(p)) return { exit: true };
    return null;
  }

  objective() { return this.drank ? 'Rested. Talk to the villagers, then head back out' : 'A safe village. Drink from the well to heal'; }

  markers(): MapMarker[] {
    const m: MapMarker[] = [{ x: GATE.x, z: GATE.z, kind: 'exit' }, { x: WELL.x, z: WELL.z, kind: 'well' }];
    for (const n of this.npcs) m.push({ x: n.obj.position.x, z: n.obj.position.z, kind: 'npc' });
    return m;
  }

  update(dt: number, t: number, kp: THREE.Vector3) {
    // Villagers: idle bob, little wander, turn to face Wren when close.
    for (const n of this.npcs) {
      const o = n.obj, d = Math.hypot(kp.x - o.position.x, kp.z - o.position.z);
      o.children[0].position.y = Math.abs(Math.sin(t * 2 + n.home.x)) * 0.03;
      if (d < 4) {
        const want = Math.atan2(kp.x - o.position.x, kp.z - o.position.z);
        o.rotation.y += Math.atan2(Math.sin(want - o.rotation.y), Math.cos(want - o.rotation.y)) * Math.min(1, dt * 5);
      } else if (n.wander > 0) {
        const a = t * 0.4 * n.wander + n.home.z;
        const tx = n.home.x + Math.cos(a) * 2.2, tz = n.home.z + Math.sin(a) * 2.2;
        o.rotation.y = Math.atan2(tx - o.position.x, tz - o.position.z);
        o.position.x = tx; o.position.z = tz;
      }
    }
    // Chimney smoke rising and fading, respawned at the chimneys.
    const p = this.smoke.geometry.attributes.position as THREE.BufferAttribute, a = p.array as Float32Array;
    for (let i = 0; i < a.length / 3; i++) {
      if (a[i * 3 + 1] < 0 || a[i * 3 + 1] > 12) {
        const h = HOUSES[i % HOUSES.length], c = chimney(h);
        a[i * 3] = c.x; a[i * 3 + 1] = 5.8 + rnd() * 6; a[i * 3 + 2] = c.z;
      }
      a[i * 3] += Math.sin(t + i) * dt * 0.2 + dt * 0.35;
      a[i * 3 + 1] += dt * (0.6 + (i % 5) * 0.08);
    }
    p.needsUpdate = true;
    this.lampMat.emissiveIntensity = 1.3 + Math.sin(t * 3.1) * 0.08;
    this.sparkles.update(dt);
    this.puffs.update(dt);
  }

  dispose() { disposeScene(this.scene); }

  // ---- builders ----

  private buildGround() {
    const W = 80, seg = 1;
    const g = new THREE.PlaneGeometry(W, W, W / seg, W / seg);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), c = new THREE.Color();
    const grass = new THREE.Color(0x6fa44a), grass2 = new THREE.Color(0x86b85a), dirt = new THREE.Color(0xb89a6c), hill = new THREE.Color(0x5a8a3e);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), n = hash(Math.floor(x * 0.7), Math.floor(z * 0.7));
      const out = Math.hypot(x, z * 0.9) - 17;
      const y = out > 0 && !(Math.abs(x) < 3 && z > 0) ? Math.min(7, (out * 0.32) ** 1.6) + n * 0.4 : 0;
      p.setY(i, y);
      const path = Math.min(Math.hypot(x, z) / 6.5, Math.abs(x) < 2.4 && z > 4 ? 0 : 9);
      c.copy(grass).lerp(grass2, n);
      if (path < 1) c.lerp(dirt, 1 - path * path);
      if (y > 0.5) c.lerp(hill, Math.min(1, y / 5));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  /** Six cottages from five instanced parts: walls, roofs, doors, windows, chimneys. */
  private buildHouses() {
    const n = HOUSES.length, m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.castShadow = true; im.receiveShadow = true;
      this.scene.add(im);
      return im;
    };
    const walls = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
    const roofs = mk(new THREE.ConeGeometry(0.75, 1, 4, 1), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), n);
    const doors = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.8 }), n);
    const wins = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffd38a, emissive: 0xffa640, emissiveIntensity: 1.1 }), n * 2);
    const chims = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8a817a, roughness: 1, flatShading: true }), n);
    const beams = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.9 }), n * 4);
    const col = new THREE.Color();
    HOUSES.forEach((h, i) => {
      const rot = Math.atan2(-h.x, -h.z); // door faces the plaza
      q.setFromAxisAngle(up, rot);
      const local = (lx: number, ly: number, lz: number) => v.set(lx, ly, lz).applyQuaternion(q).add(new THREE.Vector3(h.x, 0, h.z));
      walls.setMatrixAt(i, m.compose(local(0, 1.35, 0), q, s.set(4.2, 2.7, 3.6)));
      walls.setColorAt(i, col.set(h.tint));
      const rq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 4));
      roofs.setMatrixAt(i, m.compose(local(0, 3.75, 0), rq, s.set(6.6, 2.4, 5.8)));
      roofs.setColorAt(i, col.set(h.roof));
      doors.setMatrixAt(i, m.compose(local(0, 0.85, 1.82), q, s.set(0.95, 1.7, 0.1)));
      for (const k of [0, 1]) wins.setMatrixAt(i * 2 + k, m.compose(local(k ? 1.3 : -1.3, 1.6, 1.82), q, s.set(0.7, 0.6, 0.08)));
      const ch = chimney(h);
      chims.setMatrixAt(i, m.compose(v.set(ch.x, 4.3, ch.z), q, s.set(0.6, 1.6, 0.6)));
      // Timber corner posts.
      [[-2.05, -1.75], [2.05, -1.75], [-2.05, 1.75], [2.05, 1.75]].forEach(([bx, bz], k) =>
        beams.setMatrixAt(i * 4 + k, m.compose(local(bx, 1.35, bz), q, s.set(0.22, 2.75, 0.22))));
    });
  }

  /** Well, plaza tree, gate, fences and lantern posts. Returns the lantern glass material. */
  private buildProps() {
    const s = this.scene;
    const stone = new THREE.MeshStandardMaterial({ color: 0x9a948c, roughness: 1, flatShading: true });
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.9 });
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number) => { mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; s.add(mesh); return mesh; };
    // Well.
    add(new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.9, 12, 1, true), stone), WELL.x, 0.45, WELL.z).material = stone;
    (s.children[s.children.length - 1] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: 0x9a948c, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.15, 14), new THREE.MeshStandardMaterial({ color: 0x2a6a8a, roughness: 0.1, metalness: 0.2 }));
    water.rotation.x = -Math.PI / 2; water.position.set(WELL.x, 0.55, WELL.z); s.add(water);
    for (const sx of [-1.05, 1.05]) add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.16), wood), WELL.x + sx, 1.1, WELL.z);
    const wr = add(new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.9, 4), new THREE.MeshStandardMaterial({ color: 0x8a5a32, flatShading: true })), WELL.x, 2.55, WELL.z);
    wr.rotation.y = Math.PI / 4;
    // Plaza tree.
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 3.6, 8), new THREE.MeshStandardMaterial({ color: 0x5e4430, roughness: 1 })), TREE.x, 1.8, TREE.z);
    const leaf = new THREE.MeshStandardMaterial({ color: 0x5aa04a, roughness: 0.9, flatShading: true });
    for (const [dx, dy, dz, r] of [[0, 4.6, 0, 2.4], [1.3, 4, 0.6, 1.6], [-1.2, 4.2, -0.5, 1.7], [0.2, 5.6, -0.8, 1.5]])
      add(new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leaf), TREE.x + dx, dy, TREE.z + dz);
    // Gate (exit) over the road.
    for (const sx of [-2.6, 2.6]) add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.2, 0.45), wood), GATE.x + sx, 2.1, GATE.z);
    add(new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.45, 0.55), wood), GATE.x, 4.1, GATE.z);
    add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 0.12), new THREE.MeshStandardMaterial({ color: 0xc8a46a })), GATE.x, 3.35, GATE.z - 0.3);
    // Palisade around the plaza (gap for the road) and along the road.
    const posts: [number, number][] = [];
    for (let a = 0; a < Math.PI * 2; a += 1.15 / (PLAZA.r + 0.8)) {
      const x = Math.sin(a) * (PLAZA.r + 0.8), z = Math.cos(a) * (PLAZA.r + 0.8);
      if (Math.abs(x) < 3 && z > 0) continue;
      posts.push([x, z]);
    }
    for (let z = PLAZA.r + 0.5; z < GATE.z - 0.5; z += 1.15) posts.push([-3, z], [3, z]);
    const fence = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.14, 1.3, 5), wood, posts.length);
    const m = new THREE.Matrix4();
    posts.forEach(([x, z], i) => fence.setMatrixAt(i, m.makeTranslation(x, 0.65, z)));
    fence.castShadow = true;
    s.add(fence);
    // Lantern posts with warm glass; two real lights at the busiest spots.
    const lamps: [number, number][] = [[-3, 12], [3, 17], [-3, 21], [6, -6], [-7, -7], [7, 9], [-8, 10], [0, -14]];
    const lp = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 5), wood, lamps.length);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb050, emissiveIntensity: 1.3 });
    const lg = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.4, 0.32), lampMat, lamps.length);
    lamps.forEach(([x, z], i) => { lp.setMatrixAt(i, m.makeTranslation(x, 1.3, z)); lg.setMatrixAt(i, m.makeTranslation(x, 2.75, z)); });
    s.add(lp, lg);
    for (const [x, z] of [[3, 17], [6, -6]]) { const l = new THREE.PointLight(0xffb060, 6, 9, 1.8); l.position.set(x, 2.8, z); s.add(l); }
    return lampMat;
  }

  /** Forest ring around the village: instanced trunks and two leaf layers. */
  private buildTrees() {
    const pts: [number, number, number][] = [];
    for (let i = 0; pts.length < 110 && i < 4000; i++) {
      const a = rnd() * Math.PI * 2, r = 19 + rnd() * 18, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(x) < 6 && z > 0) continue; // keep the road view open
      pts.push([x, z, 0.8 + rnd() * 0.7]);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const groundY = (x: number, z: number) => { const out = Math.hypot(x, z * 0.9) - 17; return out > 0 ? Math.min(7, (out * 0.32) ** 1.6) : 0; };
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.4, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5b4130, roughness: 1 }), pts.length);
    const lo = new THREE.InstancedMesh(new THREE.ConeGeometry(1.9, 3.4, 7), new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.95, flatShading: true }), pts.length);
    const hi = new THREE.InstancedMesh(new THREE.ConeGeometry(1.35, 2.6, 7), new THREE.MeshStandardMaterial({ color: 0x4f8f42, roughness: 0.95, flatShading: true }), pts.length);
    pts.forEach(([x, z, k], i) => {
      const y = groundY(x, z);
      q.setFromAxisAngle(up, rnd() * 6);
      trunk.setMatrixAt(i, m.compose(v.set(x, y + 1.1 * k, z), q, s.set(k, 2.2 * k, k)));
      lo.setMatrixAt(i, m.compose(v.set(x, y + 3.2 * k, z), q, s.set(k, k, k)));
      hi.setMatrixAt(i, m.compose(v.set(x, y + 4.8 * k, z), q, s.set(k, k, k)));
    });
    for (const im of [trunk, lo, hi]) { im.castShadow = true; this.scene.add(im); }
  }

  /** Flower beds along the fence and around houses, and grass tufts on the green. */
  private buildFlora() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
    const fl: [number, number][] = [];
    for (let i = 0; fl.length < 260 && i < 6000; i++) {
      const x = (rnd() - 0.5) * 34, z = (rnd() - 0.5) * 34, d = openDist(x, z);
      if (d > -2.2 && d < -0.4 && Math.hypot(x, z) > 7) fl.push([x, z]);
    }
    const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: 0x222222 }), fl.length);
    const palette = [0xff8fb0, 0xffe066, 0xffffff, 0xb59cff, 0xff9a5a];
    fl.forEach(([x, z], i) => {
      flowers.setMatrixAt(i, m.compose(v.set(x, 0.22, z), q.identity(), s.set(1, 0.8, 1)));
      flowers.setColorAt(i, c.set(palette[i % palette.length]));
    });
    this.scene.add(flowers);
    const gt: [number, number][] = [];
    for (let i = 0; gt.length < 700 && i < 8000; i++) {
      const x = (rnd() - 0.5) * 38, z = (rnd() - 0.5) * 50, d = openDist(x, z);
      if (d < 3 && Math.hypot(x, z) > 7.5 && !(Math.abs(x) < 2.6 && z > 5)) gt.push([x, z]);
    }
    const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.55, 3), new THREE.MeshStandardMaterial({ color: 0x7fbf56, roughness: 1 }), gt.length);
    gt.forEach(([x, z], i) => {
      const k = 0.6 + rnd() * 0.8;
      tufts.setMatrixAt(i, m.compose(v.set(x, 0.25 * k, z), q.setFromEuler(e.set((rnd() - 0.5) * 0.5, rnd() * 6, (rnd() - 0.5) * 0.5)), s.set(k, k, k)));
    });
    this.scene.add(tufts);
  }

  private buildNpcs() {
    const mk = (name: string, x: number, z: number, robe: number, hat: number, scale: number, lines: string[], wander = 0, extra?: (g: THREE.Group) => void) => {
      const g = new THREE.Group(), body = new THREE.Group();
      const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.8 });
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.25, 8), new THREE.MeshStandardMaterial({ color: robe, roughness: 0.9, flatShading: true }));
      r.position.y = 0.62;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), skin);
      head.position.y = 1.42;
      const h = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.42, 8), new THREE.MeshStandardMaterial({ color: hat, roughness: 0.9, flatShading: true }));
      h.position.y = 1.72;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), skin);
      nose.position.set(0, 1.4, 0.23);
      body.add(r, head, h, nose);
      for (const o of [r, head, h]) o.castShadow = true;
      g.add(body);
      extra?.(body);
      g.scale.setScalar(scale);
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.npcs.push({ name, x, z, obj: g, lines, i: 0, home: { x, z }, wander });
    };
    mk('Elder Bramble', -1.8, -6.5, 0x6f7f4a, 0x4a5a32, 1.1, [
      'Ah, the Eco-Knight! The Blight crept in from the old shrine. Only the three Ancient Beacons can push it back.',
      'The north beacon is guarded by a Thorn Husk. Its front is all thorns. Strike its back.',
      'Raise your shield the very moment a blow lands and you will parry. Even the Husk reels from that.',
      'Under your waking clearing lies a hollow full of light. Some say a Heart Seed grows there.',
      'When all three beacons sing, the Blight Core will wake at the Ancient Tree. End it, and the forest breathes again.',
    ], 0, (b) => {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 5), new THREE.MeshStandardMaterial({ color: 0x6a4a2a }));
      staff.position.set(0.42, 0.85, 0.1); b.add(staff);
      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 6), new THREE.MeshStandardMaterial({ color: 0xeeeeea }));
      beard.position.set(0, 1.2, 0.17); beard.rotation.x = Math.PI; b.add(beard);
    });
    mk('Miri', WELL.x + 2.1, WELL.z + 0.4, 0xb05a4a, 0xe8d8a8, 1, [
      'Well water from the deep spring. Have a drink whenever you are hurt, it is free for heroes.',
      'Since the Blight came, the birds stopped singing. I miss them.',
      'Mind the river east of the hub. Push the stone block onto the glowing plate to raise the bridge.',
    ]);
    mk('Pip', 6, 4.5, 0x4a7ab0, 0xf0b040, 0.72, [
      'Are you really a knight? Can you do the spinning sword thing? Click three times!',
      'I saw purple light over the west woods. Mama says a big heart thing lives there.',
      'If you press C you roll! I practise it all day.',
    ], 1);
    mk('Old Tomas', -7.5, 9, 0x8a6a4a, 0x5a4a3a, 1.05, [
      'Those slimes cannot cross our fence. The roots of the Ancient Tree still guard Mossbrook.',
      'Pink seeds in the forest will mend you. The Blight hates them.',
    ]);
  }
}

function chimney(h: { x: number; z: number }) {
  const rot = Math.atan2(-h.x, -h.z);
  return { x: h.x + Math.cos(rot) * 1.2 - Math.sin(rot) * 0.6, z: h.z - Math.sin(rot) * 1.2 - Math.cos(rot) * 0.6 };
}
