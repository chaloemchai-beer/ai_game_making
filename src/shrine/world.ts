import * as THREE from 'three';
import { stoneGeometry } from './forest';
import { softBeam } from './beam';
import { groundHeight, PROPS, S as LAND } from './map';

/** Verdant Reach, the first continent: named regions, Seedstone waypoints, viewpoints and far landmarks.
 *  Spec: design/quick-specs/verdant-reach-world-map-2026-12-16.md */
export const WORLD = {
  name: 'Verdant Reach',
  wakeR: 4.4,        // m, walk this close to a Seedstone to wake it
  pillarH: 30,     // m, light pillar over a woken Seedstone (clears the canopy)
  cardTime: 3,     // s, region title on the first visit
  tagTime: 2,      // s, small region name on re-entry
  travelFade: 450, // ms, each way
  sweep: 5.5,      // s, viewpoint camera sweep (the last third holds on the Ancient Tree)
};

export type RegionId = 'hollow' | 'dawn' | 'ashen' | 'thorn' | 'river' | 'rusted' | 'moss' | 'mere' | 'frost' | 'weald' | 'downs' | 'march';
export interface Region { id: RegionId; name: string; sub: string; label: [number, number]; inside: (x: number, z: number) => boolean }

/** First match wins, so the hub claims its rim and Dawnroot takes whatever is left. */
export const REGIONS: Region[] = [
  { id: 'hollow', name: 'Heartwood Hollow', sub: 'Where the Ancient Tree sleeps', label: [-2.5, 5.5], inside: (x, z) => Math.hypot(x + 2.5, z) < 15.5 },
  { id: 'frost', name: 'Frostveil Ridge', sub: 'Where the old winter never left', label: [-30, -80], inside: (x, z) => z < -50 && x < 15 },
  { id: 'weald', name: 'Greywatch Weald', sub: 'Standing stones older than the shrine', label: [-76, 0], inside: (x, z) => x < -50 && z < 62 },
  { id: 'downs', name: 'Sunfall Downs', sub: 'Open fields no one harvests', label: [-26, 84], inside: (x, z) => z > 62 && x < 15 },
  { id: 'march', name: 'Amberfell March', sub: 'A battlefield gone to bracken', label: [58, -50], inside: (x, z) => x > 15 && (z < -16 || x > 68 || z > 66) },
  { id: 'moss', name: 'Mossbrook Trail', sub: 'The road to a hidden village', label: [-26, -17], inside: (x, z) => x < -18 && z < -9.5 },
  { id: 'thorn', name: 'Thornspire Heights', sub: 'Cliffs above the falling river', label: [0, -30], inside: (_x, z) => z < -12 },
  { id: 'ashen', name: 'Ashen Grove', sub: 'The wood the Blight burned grey', label: [-28, -4], inside: (x, z) => x < -12 && z < 11 },
  { id: 'mere', name: 'Mirror Meadow', sub: 'Downhill, all the streams run one way', label: [42, 36], inside: (x, z) => x > 18.2 && z > 12 },
  { id: 'river', name: 'Riverbend Isle', sub: 'Cut off by the river, waiting for a bridge', label: [28, -5], inside: (x) => x > 12.5 },
  { id: 'rusted', name: 'Rusted Quarter', sub: 'The road out to the old city', label: [-30, 34], inside: (x, z) => x < -7 && z >= 11 },
  { id: 'dawn', name: 'Dawnroot Glade', sub: 'Where Wren first woke', label: [4, 25], inside: () => true },
];
/** Region at a world position (the table above is in plan units). */
export const regionAt = (x: number, z: number) => REGIONS.find((r) => r.inside(x / LAND, z / LAND))!;
export const regionById = (id: RegionId) => REGIONS.find((r) => r.id === id)!;

export interface Seedstone { region: RegionId; x: number; z: number; face: number; awake: boolean; crystal: THREE.Mesh; pillar: THREE.Group; rune: THREE.Mesh }
export interface Viewpoint { name: string; x: number; z: number; yaw0: number; yaw1: number; reveals: RegionId[]; used: boolean; eye: THREE.Group }

/** [region, x, z, facing of the arrival spot]. Each sits at the edge of open ground, off the main paths. */
const STONES: [RegionId, number, number, number][] = [
  ['hollow', -6, 9.5, 0.4], ['dawn', -4.6, 21.6, 1.1], ['ashen', -20.5, -5, -2.2], ['thorn', 5, -20.5, -2.4],
  ['river', 22.5, 5, 2.4], ['rusted', -15, 21.4, 0.3], ['moss', -28.2, -21.2, 1.6], ['mere', 30.6, 17, 1.3], ['frost', -30, -56, 2.9], ['weald', -62, 2, -1.6], ['downs', -16, 67, 0.3], ['march', 44, -20, 2.4],
];
/** [name, x, z, yaw at start, yaw at end, regions revealed]. Yaw 0 looks south (+z), PI looks north. */
const VIEWS: [string, number, number, number, number, RegionId[]][] = [
  ['Thornspire Cliff', 0, -34, -0.9, 0, ['thorn', 'hollow', 'moss']],
  ['Riverbend Bluff', 33, -3, -Math.PI / 2 - 0.9, -1.48, ['river', 'hollow', 'dawn']],
  ['Mirrormere Landing', 34.8, 12.6, -0.75, 0.2, ['mere', 'river']],
  ['Quarter Overlook', -30, 38, -1.7, -0.6, ['rusted', 'dawn', 'ashen']],
];

export interface WorldEvent { region?: Region; first?: boolean; woke?: Seedstone }

export class World {
  readonly stones: Seedstone[] = [];
  readonly views: Viewpoint[] = [];
  readonly visited = new Set<RegionId>();
  readonly revealed = new Set<RegionId>();
  current: RegionId | null = null;
  private crystalOn = new THREE.MeshBasicMaterial({ color: 0xaefcff });
  private crystalOff = new THREE.MeshLambertMaterial({ color: 0x5e5a6e, emissive: 0x1a1626 });
  private beam: THREE.MeshBasicMaterial;
  private beamCore: THREE.MeshBasicMaterial;
  private runeMat: THREE.MeshBasicMaterial;
  private eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd77a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  private ev: WorldEvent = {};

  constructor(scene: THREE.Group) {
    // Vertical fade for the light pillars: bright at the stone, gone at the top.
    const c = document.createElement('canvas');
    c.width = 4; c.height = 128;
    const g = c.getContext('2d')!, grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.55, 'rgba(255,255,255,.35)'); grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad; g.fillRect(0, 0, 4, 128);
    const fade = new THREE.CanvasTexture(c);
    const beamOpts = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, alphaMap: fade } as const;
    this.beam = softBeam(new THREE.MeshBasicMaterial({ ...beamOpts, color: 0x58d8d0, opacity: 0.32 }));
    this.beamCore = softBeam(new THREE.MeshBasicMaterial({ ...beamOpts, color: 0xdfffff, opacity: 0.4 }));
    this.runeMat = new THREE.MeshBasicMaterial({ color: 0x7ff6e6, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });

    const stoneMat = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x9a948a });
    const plinth = stoneGeometry(new THREE.CylinderGeometry(1.05, 1.25, 0.35, 8, 1), 0.05, 2.4, 0.4);
    const obelisk = stoneGeometry(new THREE.CylinderGeometry(0.26, 0.5, 2.5, 4, 5), 0.04, 2.6, 0.42);
    obelisk.rotateY(Math.PI / 4); obelisk.translate(0, 1.5, 0); plinth.translate(0, 0.17, 0);
    const crystal = new THREE.OctahedronGeometry(0.34, 0); crystal.scale(1, 1.5, 1);
    const rune = new THREE.RingGeometry(1.35, 1.6, 32); rune.rotateX(-Math.PI / 2);
    const tube = new THREE.CylinderGeometry(0.55, 0.55, WORLD.pillarH, 12, 1, true); tube.translate(0, WORLD.pillarH / 2, 0);
    const core = new THREE.CylinderGeometry(0.16, 0.16, WORLD.pillarH, 8, 1, true); core.translate(0, WORLD.pillarH / 2, 0);
    for (const [region, x, z, face] of STONES) {
      const y = groundHeight(x, z), root = new THREE.Group();
      root.position.set(x, y, z);
      const a = new THREE.Mesh(plinth, stoneMat), b = new THREE.Mesh(obelisk, stoneMat);
      a.castShadow = b.castShadow = true; a.receiveShadow = true;
      const cr = new THREE.Mesh(crystal, this.crystalOff); cr.position.y = 3.25;
      const rn = new THREE.Mesh(rune, this.runeMat); rn.position.y = 0.04;
      const pillar = new THREE.Group();
      pillar.add(new THREE.Mesh(tube, this.beam), new THREE.Mesh(core, this.beamCore));
      pillar.position.y = 2.8;
      root.add(a, b, cr, rn, pillar);
      scene.add(root);
      PROPS.push({ x, z, r: 0.85 });
      this.stones.push({ region, x: x * LAND, z: z * LAND, face, awake: false, crystal: cr, pillar, rune: rn });
    }

    // Viewpoints: a worn stone platform with a floating golden eye.
    const pad = stoneGeometry(new THREE.CylinderGeometry(1.5, 1.7, 0.28, 10, 1), 0.05, 2.2, 0.4); pad.translate(0, 0.14, 0);
    const ring = new THREE.TorusGeometry(0.42, 0.05, 6, 28), pupil = new THREE.SphereGeometry(0.13, 10, 8);
    const lid = new THREE.TorusGeometry(0.62, 0.025, 4, 28, Math.PI); lid.scale(1, 0.55, 1);
    for (const [name, x, z, yaw0, yaw1, reveals] of VIEWS) {
      const root = new THREE.Group(), y = groundHeight(x, z);
      root.position.set(x, y, z);
      const p = new THREE.Mesh(pad, stoneMat); p.receiveShadow = true;
      const eye = new THREE.Group();
      const l2 = new THREE.Mesh(lid, this.eyeMat); l2.rotation.z = Math.PI;
      eye.add(new THREE.Mesh(ring, this.eyeMat), new THREE.Mesh(pupil, this.eyeMat), new THREE.Mesh(lid, this.eyeMat), l2);
      eye.position.y = 2.1;
      eye.rotation.y = (yaw0 + yaw1) / 2;
      root.add(p, eye);
      scene.add(root);
      this.views.push({ name, x: x * LAND, z: z * LAND, yaw0, yaw1, reveals, used: false, eye });
    }

    buildLandmarks(scene, stoneMat);
    this.reset();
  }

  reset() {
    this.visited.clear(); this.revealed.clear(); this.current = null;
    for (const s of this.stones) this.setAwake(s, s.region === 'hollow');
    for (const v of this.views) v.used = false;
  }

  /** Puts back what a saved journey had found. */
  restore(stones: boolean[], views: boolean[], visited: string[], revealed: string[]) {
    this.stones.forEach((s, i) => { if (stones[i]) this.setAwake(s, true); });
    this.views.forEach((v, i) => { v.used = !!views[i]; });
    for (const r of visited) this.visited.add(r as RegionId);
    for (const r of revealed) this.revealed.add(r as RegionId);
  }

  private setAwake(s: Seedstone, on: boolean) {
    s.awake = on;
    s.crystal.material = on ? this.crystalOn : this.crystalOff;
    s.pillar.visible = on;
    s.rune.visible = on;
  }

  /** Wakes and reveals everything (Oren's sketch). */
  wakeAll() { for (const s of this.stones) { this.setAwake(s, true); this.revealed.add(s.region); } }

  /** Call each overworld frame. Reports a region change and a woken stone (the object is reused). */
  tick(x: number, z: number): WorldEvent {
    const ev = this.ev;
    ev.region = undefined; ev.first = false; ev.woke = undefined;
    const r = regionAt(x, z);
    if (r.id !== this.current) {
      this.current = r.id;
      ev.region = r;
      ev.first = !this.visited.has(r.id);
      this.visited.add(r.id); this.revealed.add(r.id);
    }
    for (const s of this.stones)
      if (!s.awake && Math.hypot(x - s.x, z - s.z) < WORLD.wakeR) { this.setAwake(s, true); this.revealed.add(s.region); ev.woke = s; }
    return ev;
  }

  nearView(x: number, z: number) { return this.views.find((v) => Math.hypot(x - v.x, z - v.z) < 3.6) ?? null; }

  /** Where Wren lands when travelling to a stone: two steps out the front. */
  arrival(s: Seedstone) { return { x: s.x + Math.sin(s.face) * 3.2, z: s.z + Math.cos(s.face) * 3.2, facing: s.face }; }

  update(t: number) {
    const k = 0.5 + 0.5 * Math.sin(t * 2.2);
    this.beam.opacity = 0.12 + 0.06 * k;
    this.runeMat.opacity = 0.45 + 0.4 * k;
    this.eyeMat.opacity = 0.65 + 0.35 * k;
    for (const s of this.stones) {
      s.crystal.rotation.y = t * (s.awake ? 1.4 : 0.3);
      s.crystal.position.y = 3.25 + (s.awake ? Math.sin(t * 2 + s.x) * 0.12 : 0);
    }
    for (const v of this.views) v.eye.position.y = 2.1 + Math.sin(t * 1.6 + v.x) * 0.1;
  }
}

/** Far landmarks for regions that lacked one: a sun-stone over Dawnroot and a broken watchtower on the Mossbrook trail. */
function buildLandmarks(scene: THREE.Group, mat: THREE.Material) {
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, z: number, y = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, groundHeight(x, z) + y, z);
    o.rotation.set(0, ry, rz);
    o.castShadow = true;
    scene.add(o);
    return o;
  };
  // Dawnroot sun-stone: a leaning monolith holding a golden disc, catching the low sun.
  const mono = stoneGeometry(new THREE.BoxGeometry(2.8, 15, 1.7, 3, 14, 3), 0.11, 1.3, 0.4);
  mono.translate(0, 7.2, 0);
  const SUN_FACE = 2.2; // the disc faces the start clearing and the trail from the hub
  add(mono, mat, -9, 31, -0.2, SUN_FACE, 0.04);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(1.9, 36), new THREE.MeshBasicMaterial({ color: 0xffd983, side: THREE.DoubleSide, fog: false }));
  sun.position.set(-9 + Math.sin(SUN_FACE) * 1.05 - 0.4, groundHeight(-9, 31) + 12, 31 + Math.cos(SUN_FACE) * 1.05);
  sun.rotation.y = SUN_FACE;
  scene.add(sun);
  // Mossbrook watchtower: a round stone tower snapped off at the top, swallowed by the forest.
  const tower = stoneGeometry(new THREE.CylinderGeometry(1.9, 2.4, 14, 10, 10), 0.09, 1.4, 0.34);
  tower.translate(0, 7, 0);
  add(tower, mat, -31.5, -18.5);
  const block = stoneGeometry(new THREE.BoxGeometry(0.9, 1.4, 0.9, 1, 2, 1), 0.05, 2.5, 0.34);
  for (let i = 0; i < 7; i++) {
    if (i === 2 || i === 5) continue; // gaps in the crenellation
    const a = (i / 7) * Math.PI * 2;
    add(block, mat, -31.5 + Math.cos(a) * 1.7, -18.5 + Math.sin(a) * 1.7, 14.6 + (i % 3) * 0.2, a);
  }
}
