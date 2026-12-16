import * as THREE from 'three';
import { Enemies } from '../enemies';
import { Sparkles } from '../../game/effects';
import type { MapMarker } from '../hud';
import { disposeScene, type Zone, type ZoneAction } from './zone';

/** Rootbound Hollow: a glowing cavern under the Ancient Tree, built in its own scene when entered
 *  and disposed on leaving, so the overworld never pays for it. Walls and ceiling are two heightfields
 *  shaped by the walkable area; all clutter is instanced; only three small point lights. */

type C = { x: number; z: number; r: number };
const CHAMBERS: C[] = [
  { x: 0, z: 0, r: 6 },          // entry, under the cave mouth
  { x: 0, z: -7, r: 3 }, { x: 0.8, z: -11, r: 3.2 },
  { x: 2, z: -20, r: 9 },        // great hall with the pool
  { x: -1, z: -29.5, r: 3.4 }, { x: -3.5, z: -34, r: 3.4 },
  { x: -6, z: -42, r: 6.5 },     // seed chamber
];
const POOL = { x: 7.2, z: -22, r: 3.2 };
export const CAVE = { spawn: { x: 0, z: 2.5 }, exit: { x: 0, z: 5.2 }, seed: { x: -6, z: -45 } };
const CEIL = 7.5;
/** Laid out in plan units, drawn K times larger. */
const K = 1.4;

/** Signed distance to the walkable floor (negative inside), pool excluded. */
function dist(x: number, z: number) {
  let d = Infinity;
  for (const c of CHAMBERS) d = Math.min(d, Math.hypot(x - c.x, z - c.z) - c.r);
  return Math.max(d, POOL.r - Math.hypot(x - POOL.x, z - POOL.z));
}
const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

export class CaveZone implements Zone {
  readonly id = 'cave';
  readonly title = 'Rootbound Hollow';
  scene = new THREE.Scene();
  private land = new THREE.Group();
  spawn = { x: CAVE.spawn.x * K, z: CAVE.spawn.z * K, facing: Math.PI };
  bounds: [number, number, number] = [-24 * K, -52 * K, 60 * K];
  grade = 1;
  enemies: Enemies;
  sparkles: Sparkles;
  puffs: Sparkles;
  private seed: THREE.Group;
  private seedLight: THREE.PointLight;
  private lantern: THREE.PointLight;
  private motes: THREE.Points;
  private mushCaps: THREE.MeshStandardMaterial;
  private water: THREE.MeshStandardMaterial;
  seedTaken: boolean;

  constructor(seedTaken: boolean) {
    this.seedTaken = seedTaken;
    const s = this.scene;
    s.background = new THREE.Color(0x05070b);
    s.fog = new THREE.Fog(0x05070b, 9, 48);
    this.land.scale.setScalar(K); s.add(this.land);
    s.add(new THREE.HemisphereLight(0x4a6a8a, 0x120c08, 0.7));
    s.add(new THREE.AmbientLight(0x223040, 0.5));

    this.buildRock();
    this.mushCaps = this.buildClutter();
    this.water = this.buildPool();
    this.buildDaylight();

    // Wren's lantern glow: the one light that moves, warm and short-ranged.
    this.lantern = new THREE.PointLight(0xffc48a, 8, 13, 1.7);
    s.add(this.lantern);
    const crystalLight = new THREE.PointLight(0x8f7bff, 34, 23, 1.6);
    crystalLight.position.set(-6, 2.5, -20);
    this.land.add(crystalLight);

    // The Heart Seed on its pedestal.
    const stone = new THREE.MeshStandardMaterial({ color: 0x5f5a66, roughness: 0.95, flatShading: true });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.95, 1.1, 8), stone);
    ped.position.set(CAVE.seed.x, 0.55, CAVE.seed.z);
    this.land.add(ped);
    this.seed = new THREE.Group();
    const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ color: 0xff8fb5, emissive: 0xff4f8f, emissiveIntensity: 2.4, flatShading: true }));
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 5), new THREE.MeshStandardMaterial({ color: 0x9dff7a, emissive: 0x4fbf3a, emissiveIntensity: 1.4, flatShading: true }));
    leaf.position.y = 0.38; leaf.rotation.z = 0.4;
    this.seed.add(gem, leaf);
    this.seed.position.set(CAVE.seed.x, 1.7, CAVE.seed.z);
    this.seed.visible = !seedTaken;
    this.land.add(this.seed);
    this.seedLight = new THREE.PointLight(0xff6fa0, seedTaken ? 0 : 28, 17, 1.6);
    this.seedLight.position.set(CAVE.seed.x, 2.2, CAVE.seed.z);
    this.land.add(this.seedLight);

    // Drifting spores.
    const N = 220, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const c = CHAMBERS[Math.floor(rnd() * CHAMBERS.length)];
      const a = rnd() * 6.28, r = rnd() * c.r;
      pos.set([c.x + Math.cos(a) * r, 0.3 + rnd() * 5, c.z + Math.sin(a) * r], i * 3);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dc = document.createElement('canvas'); dc.width = dc.height = 32;
    const dg = dc.getContext('2d')!, rg = dg.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    dg.fillStyle = rg; dg.fillRect(0, 0, 32, 32);
    this.motes = new THREE.Points(mg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dc), color: 0x9ffff0, size: 0.08, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.land.add(this.motes);

    this.enemies = new Enemies(s);
    for (const [x, z] of [[-2, -18], [5, -16], [1, -25]]) this.enemies.spawn('slime', x * K, z * K, 'roam');
    for (const [x, z] of [[-3, -40], [-9, -42]]) this.enemies.spawn('wisp', x * K, z * K, 'roam');
    this.sparkles = new Sparkles(s, 0xb6ff6a);
    this.puffs = new Sparkles(s, 0x8a5aa8, 200, 0.45);
  }

  walkable(x: number, z: number) { return dist(x / K, z / K) < 0; }
  dist(x: number, z: number) { return dist(x / K, z / K) * K; }
  polluteCircle() { /* the hollow is untouched by the Blight */ }

  /** Pull the camera in before it passes into rock. */
  cameraLimit(fx: number, fz: number, dx: number, dz: number, d: number) {
    for (let t = 0.5; t <= d; t += 0.25) if (dist((fx + dx * t) / K, (fz + dz * t) / K) > -0.3) return Math.max(1.2, t - 0.3);
    return d;
  }
  get ceiling() { return (CEIL - 1.2) * K; }

  prompt(p: THREE.Vector3) {
    return this.nearSeed(p) ? 'Press E to take the Heart Seed' : this.nearExit(p) ? 'Press E to return to the shrine' : '';
  }
  interact(p: THREE.Vector3): ZoneAction | null {
    if (this.nearSeed(p)) { this.takeSeed(); return { maxHeart: true, heal: true, banner: 'Heart Seed! +1 max heart', sound: 'beacon' }; }
    if (this.nearExit(p)) return { exit: true };
    return null;
  }
  objective() { return this.seedTaken ? 'The hollow is quiet. Return to the shrine.' : 'Find the Heart Seed deep in the hollow'; }
  markers(): MapMarker[] {
    const m: MapMarker[] = [{ x: CAVE.exit.x * K, z: CAVE.exit.z * K, kind: 'exit' }];
    if (!this.seedTaken) m.push({ x: CAVE.seed.x * K, z: CAVE.seed.z * K, kind: 'seed' });
    for (const e of this.enemies.list) m.push({ x: e.obj.position.x, z: e.obj.position.z, kind: 'enemy' });
    return m;
  }

  nearExit(p: THREE.Vector3) { return Math.hypot(p.x - CAVE.exit.x * K, p.z - CAVE.exit.z * K) < 3.4; }
  nearSeed(p: THREE.Vector3) { return !this.seedTaken && Math.hypot(p.x - CAVE.seed.x * K, p.z - CAVE.seed.z * K) < 3; }
  takeSeed() {
    this.seedTaken = true;
    this.seed.visible = false;
    this.seedLight.intensity = 0;
    this.sparkles.emit(CAVE.seed.x * K, CAVE.seed.z * K, 60, 1.5, 4);
  }

  update(dt: number, t: number, kp: THREE.Vector3) {
    this.lantern.position.set(kp.x, kp.y + 2.2, kp.z);
    this.seed.rotation.y = t * 1.2;
    this.seed.position.y = 1.7 + Math.sin(t * 2) * 0.12;
    this.mushCaps.emissiveIntensity = 1.6 + Math.sin(t * 1.3) * 0.35;
    this.water.emissiveIntensity = 0.55 + Math.sin(t * 0.8) * 0.12;
    this.motes.rotation.y = Math.sin(t * 0.05) * 0.03;
    this.sparkles.update(dt);
    this.puffs.update(dt);
  }

  /** Frees every GPU resource of the zone (call after moving shared objects back out). */
  dispose() { disposeScene(this.scene); }

  // ---- builders ----

  /** Floor + walls (one heightfield rising out of the walkable area) and a lumpy ceiling. */
  private buildRock() {
    const W = 44, D = 62, cx = -1, cz = -20, seg = 0.5;
    const make = (ceiling: boolean) => {
      const g = new THREE.PlaneGeometry(W, D, W / seg, D / seg);
      g.rotateX(-Math.PI / 2);
      const p = g.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(p.count * 3), c = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + cx, z = p.getZ(i) + cz, d = dist(x, z), n = vnoise(x * 0.7, z * 0.7);
        let y: number;
        if (!ceiling) {
          y = d < 0 ? n * 0.12 : Math.min(CEIL + 1, (d * 1.6) ** 1.4 + n * 1.2);
          const k = THREE.MathUtils.clamp(y / CEIL, 0, 1);
          c.setRGB(0.2 + n * 0.06, 0.17 + n * 0.05, 0.15 + n * 0.04).lerp(c.clone().setRGB(0.27, 0.27, 0.31), k);
          if (d < 0 && vnoise(x * 0.3 + 9, z * 0.3) > 0.62) c.setRGB(0.14, 0.22, 0.13); // moss
        } else {
          y = CEIL - n * 1.4 - Math.max(0, -d) * 0.08 - (d > 0 ? 0 : 0.3);
          c.setRGB(0.13 + n * 0.05, 0.12 + n * 0.04, 0.12 + n * 0.05);
        }
        p.setY(i, y);
        col.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: ceiling ? THREE.BackSide : THREE.FrontSide }));
      mesh.position.set(cx, 0, cz);
      this.land.add(mesh);
    };
    make(false);
    make(true);
  }

  /** Instanced stalagmites, hanging roots, crystals and glowing mushrooms. Returns the cap material for pulsing. */
  private buildClutter() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const place = (n: number, test: (x: number, z: number) => boolean) => {
      const out: [number, number][] = [];
      for (let tries = 0; out.length < n && tries < n * 40; tries++) {
        const x = -22 + rnd() * 42, z = -50 + rnd() * 58;
        if (test(x, z)) out.push([x, z]);
      }
      return out;
    };
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, pts: [number, number][], f: (x: number, z: number, i: number) => void) => {
      const im = new THREE.InstancedMesh(geo, mat, pts.length);
      pts.forEach(([x, z], i) => { f(x, z, i); m.compose(v, q, sc); im.setMatrixAt(i, m); });
      this.land.add(im);
      return im;
    };
    const rock = new THREE.MeshStandardMaterial({ color: 0x4e4a52, roughness: 0.95, flatShading: true });
    // Stalagmites along the walls, stalactites above them.
    const rim = place(70, (x, z) => { const d = dist(x, z); return d > -1.6 && d < 0.6; });
    inst(new THREE.ConeGeometry(0.45, 1, 6), rock, rim, (x, z) => {
      const h = 0.8 + rnd() * 2.4; v.set(x, h / 2 - 0.1, z); q.setFromEuler(e.set((rnd() - 0.5) * 0.2, rnd() * 6, (rnd() - 0.5) * 0.2)); sc.set(0.6 + rnd(), h, 0.6 + rnd());
    });
    const top = place(90, (x, z) => dist(x, z) < 0.5);
    inst(new THREE.ConeGeometry(0.35, 1, 6), rock, top, (x, z) => {
      const h = 0.6 + rnd() * 2; v.set(x, CEIL - 0.6 - h / 2, z); q.setFromEuler(e.set(Math.PI, rnd() * 6, 0)); sc.set(0.6 + rnd(), h, 0.6 + rnd());
    });
    // Roots of the Ancient Tree hanging through the roof.
    const roots = place(110, (x, z) => dist(x, z) < 1);
    inst(new THREE.CylinderGeometry(0.05, 0.11, 1, 5), new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 1, flatShading: true }), roots, (x, z) => {
      const h = 1.5 + rnd() * 3.5; v.set(x, CEIL - 0.8 - h / 2, z); q.setFromEuler(e.set((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3)); sc.set(1, h, 1);
    });
    // Crystal clusters, densest along the great hall's west wall.
    const crys = place(46, (x, z) => { const d = dist(x, z); return d > -1.2 && d < 0.3 && (z < -12 || rnd() < 0.3); });
    inst(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: 0xb6a8ff, emissive: 0x7a5cff, emissiveIntensity: 2.2, roughness: 0.25, flatShading: true }), crys, (x, z) => {
      v.set(x, 0.3 + rnd() * 0.5, z); q.setFromEuler(e.set((rnd() - 0.5) * 0.9, rnd() * 6, (rnd() - 0.5) * 0.9)); const k = 0.7 + rnd() * 1.4; sc.set(k * 0.6, k * 1.8, k * 0.6);
    });
    // Glowing mushrooms in the open floor near the walls.
    const mush = place(80, (x, z) => { const d = dist(x, z); return d > -2.6 && d < -0.6; });
    const sizes = mush.map(() => 0.5 + rnd() * 0.9);
    inst(new THREE.CylinderGeometry(0.05, 0.07, 1, 5), new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: 0.8 }), mush, (x, z, i) => {
      v.set(x, sizes[i] * 0.22, z); q.identity(); sc.set(sizes[i], sizes[i] * 0.45, sizes[i]);
    });
    const caps = new THREE.MeshStandardMaterial({ color: 0x7ff6ff, emissive: 0x2fd8e0, emissiveIntensity: 1.6, roughness: 0.5, flatShading: true });
    inst(new THREE.SphereGeometry(0.2, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), caps, mush, (x, z, i) => {
      v.set(x, sizes[i] * 0.44, z); q.identity(); sc.set(sizes[i], sizes[i] * 0.8, sizes[i]);
    });
    return caps;
  }

  private buildPool() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x0d3a44, emissive: 0x1aa4b0, emissiveIntensity: 0.55, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.9 });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(POOL.r + 0.6, 28), mat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(POOL.x, -0.15, POOL.z);
    this.land.add(pool);
    const glow = new THREE.PointLight(0x3fe0ff, 18, 17, 1.6);
    glow.position.set(POOL.x, 1, POOL.z);
    this.land.add(glow);
    return mat;
  }

  /** The way out: a bright opening at the end of the entry chamber. */
  private buildDaylight() {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(2.3, 20), new THREE.MeshBasicMaterial({ color: 0xfff2d0, fog: false }));
    hole.position.set(0, 2.2, 6.4);
    hole.rotation.y = Math.PI;
    hole.scale.y = 1.2;
    this.land.add(hole);
  }
}
