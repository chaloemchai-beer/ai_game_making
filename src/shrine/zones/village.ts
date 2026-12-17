import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Merchant } from '../merchant';
import { Enemies } from '../enemies';
import { Sparkles } from '../../game/effects';
import type { MapMarker } from '../hud';
import { stoneGeometry, surface, WIND } from '../forest';
import { haloTexture, Kit } from '../kit';
import { bakeLit, chart, lightmapOf, unwrap, unwrapFlat } from '../lightmap';
import { PORTAL, Portal } from './portal';
import { cottage, plaza, type Build } from './villagehouses';
import { blossomTree, flora, forest, ground, petals, sky } from './villageland';
import { disposeScene, type Zone, type ZoneAction } from './zone';

/** Mossbrook: the one place the Blight never found. The villagers left, but Oren keeps the lamps lit, the thatch
 *  mended and the gardens watered, under a blossom tree grown from the Ancient Tree's own root. The road runs
 *  straight from the portal, over the brook, to the old well; the stall stands on the right, the tree behind.
 *  Built on entry, disposed on exit; painted parts are merged and repeated ones instanced.
 *  Buildings are in villagehouses.ts, land and plants in villageland.ts. */

/** The village is laid out below in plan units and drawn K times larger, so a cottage is a cottage beside Wren. */
const K = 1.5;
export const PLAZA = { x: 0, z: 0, r: 15 };
const ROAD = { x0: -2.2, x1: 2.2, z0: 10, z1: 25 };
const GATE = { x: 0, z: 24.2 };
export type Spot = { x: number; z: number; r: number };
/** `roof` picks the thatch and door colour, `wall` the plaster. */
export type House = Spot & { roof: number; wall: number };
export const HOUSES: House[] = [
  { x: -11.2, z: -3.4, r: 3, roof: 0, wall: 0xe8dcc0 },
  { x: -8, z: -11.2, r: 3, roof: 1, wall: 0xe6d2b0 },
  { x: 8, z: -11.2, r: 3, roof: 0, wall: 0xdfe0cc },
  { x: 11.6, z: -3.6, r: 3, roof: 2, wall: 0xe8d8bc },
  { x: 11.8, z: 5.6, r: 3, roof: 1, wall: 0xe6dcc4 },
  { x: -11, z: 6.2, r: 3, roof: 2, wall: 0xe4d4b4 },
];
export const WELL: Spot = { x: 0, z: -0.6, r: 1.5 };
export const TREE: Spot = { x: 0, z: -9.4, r: 2 };
/** Her saplings round the square. */
export const YOUNG: Spot[] = [[6.6, 10], [-5.8, 12.6], [-12.4, 1.4], [12.8, 1]].map(([x, z]) => ({ x, z, r: 0.55 }));
/** Oren's stall, on the right of the road as Wren walks in. */
export const STALL: Spot = { x: 6, z: 3.4, r: 1.75 }, STALL_FACE = -0.85;

const SOLIDS: Spot[] = [...HOUSES, WELL, TREE, STALL, ...YOUNG];

/** Signed distance to open ground (negative = walkable). */
function openDist(x: number, z: number) {
  const dx = Math.max(ROAD.x0 - x, 0, x - ROAD.x1), dz = Math.max(ROAD.z0 - z, 0, z - ROAD.z1);
  const road = dx || dz ? Math.hypot(dx, dz) : Math.max(ROAD.x0 - x, x - ROAD.x1, ROAD.z0 - z, z - ROAD.z1);
  let d = Math.min(Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r, road);
  for (const s of SOLIDS) d = Math.max(d, s.r - Math.hypot(x - s.x, z - s.z));
  return d;
}

const makeRnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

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
  { name: 'A note nailed to the well', at: { x: WELL.x - 2.5, z: WELL.z + 0.9 }, kind: 'post', lines: [
    "'The deep spring still runs clean. Drink, whoever finds this.' (signed: Miri)",
    "'Since the Blight came, the birds stopped singing. We are going where they went.'",
    "'Mind the river east of the shrine. Push the stone block onto the glowing plate to raise the bridge.'",
  ] },
  { name: "Pip's chalk drawings", at: frontOf(HOUSES[5]), kind: 'chalk', lines: [
    "Chalk on a broken wall: a little knight spinning a sword. Underneath, in big letters: 'CLICK THREE TIMES!'",
    "A purple heart with legs, drawn over the west woods. 'big heart thing lives here'",
    "A stick figure tumbling head over heels. 'press C to roll!! i practise all day'. The rain has washed half of it away.",
  ] },
  { name: 'A weathered signpost', at: { x: -3.2, z: 12.2 }, kind: 'sign', lines: [
    "'Mossbrook. The roots of the Ancient Tree guard us.' Someone has scratched out the last three words.",
    "Carved below, in a smaller hand: 'Pink seeds in the forest will mend you. The Blight hates them.'",
  ] },
];

const LIGHT = { sky: 0xdfeaff, below: 0x8a7a4c, hemi: 1.55, sun: 0xffdb9e, power: 3.4, from: [-34, 33, 22] as [number, number, number] };
/** Half the ground the baked light covers (plan units). */
const LIT = 30;

export class VillageZone implements Zone {
  readonly id = 'village';
  readonly title = 'Mossbrook';
  scene = new THREE.Scene();
  private land = new THREE.Group();
  enemies: Enemies;
  sparkles: Sparkles;
  puffs: Sparkles;
  spawn = { x: 0, z: 19 * K, facing: Math.PI };
  ceiling = Infinity;
  bounds: [number, number, number] = [-26 * K, -26 * K, 52 * K];
  grade = 1;
  private notes: Note[] = [];
  private portal: Portal;
  private petals: THREE.Points;
  private clock = { value: 0 };
  private drank = false;
  readonly merchant: Merchant;

  /** `owned`: wares already bought, gone from the counter. */
  constructor(owned: ReadonlySet<string>) {
    const s = this.scene;
    // Late gold light, and a haze the colour of it.
    s.fog = new THREE.Fog(0xf3d9ac, 30, 150);
    this.land.scale.setScalar(K); s.add(this.land);
    s.add(new THREE.HemisphereLight(LIGHT.sky, LIGHT.below, LIGHT.hemi));
    const sun = new THREE.DirectionalLight(LIGHT.sun, LIGHT.power);
    sun.position.set(...LIGHT.from);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -36; sc.right = sc.top = 36; sc.near = 5; sc.far = 120;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    s.add(sun, sun.target);

    const b: Build = {
      land: this.land, rnd: makeRnd(11), clock: this.clock, fire: [], halos: [], flats: [], low: [],
      stone: new Kit(surface('rock'), 0.1), wood: new Kit(surface('bark'), 0.14), plaster: new Kit(surface('plaster'), 0.03),
      paint: new Kit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.05),
    };
    sky(s, this.clock);
    ground(b);
    HOUSES.forEach((h) => cottage(b, h));
    plaza(b);
    blossomTree(b);
    const leaf = forest(b);
    flora(b, leaf, SOLIDS);
    this.buildNotes(b);
    const still = [b.stone, b.wood, b.plaster, b.paint].map((k) => k.build(this.land)!);
    this.land.add(new THREE.Mesh(mergeGeometries(b.fire)!, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc267).multiplyScalar(1.7) })));
    this.buildHalos(b.halos);
    this.petals = petals(b);

    this.portal = new Portal(s, GATE.x * K, 0.02, GATE.z * K, Math.PI, false, 'village', 'The Verdant Reach');
    this.merchant = new Merchant(s, STALL.x * K, STALL.z * K, STALL_FACE, owned);
    this.enemies = new Enemies(s); // nothing hunts here
    this.kept = { still, flats: b.flats, halos: b.halos };
    const tex = lightmapOf('village');
    if (tex) {
      unwrap(still.map((m) => m.geometry), this.boxes(), LIT);
      this.land.traverse((o) => { o.castShadow = false; });
      this.merchant.still();
      for (const m of still) { bakeLit(m.material as THREE.Material, tex); m.receiveShadow = false; }
      for (const m of b.flats) { unwrapFlat(m.geometry, LIT); bakeLit(m.material as THREE.Material, tex); }
      for (const m of b.low) { bakeLit(m.material as THREE.Material, tex, { E: LIT, scale: K }); m.receiveShadow = false; }
    }
    this.sparkles = new Sparkles(s, 0xb6ff6a, 200);
    this.puffs = new Sparkles(s, 0xa89a7c, 120, 0.4);
  }

  private kept: { still: THREE.Mesh[]; flats: THREE.Mesh[]; halos: [number, number, number, number][] };
  private boxes() { return [...HOUSES.map((h) => chart(h.x, h.z, 4.2, 3.9, Math.atan2(-h.x, -h.z))), chart(WELL.x, WELL.z, 2.9, 2.9)]; }
  /** What the light baker needs (development only). */
  bakeJob() {
    const charts = this.boxes(), { still, flats, halos } = this.kept;
    unwrap(still.map((m) => m.geometry), charts, LIT);
    return { scene: this.scene, land: this.land, charts, E: LIT, ground: flats.map((m) => m.geometry), sun: { dir: new THREE.Vector3(...LIGHT.from), color: new THREE.Color(LIGHT.sun), power: LIGHT.power }, sky: new THREE.Color(LIGHT.sky), below: new THREE.Color(LIGHT.below), hemi: LIGHT.hemi,
      lamps: halos.map(([x, y, z, s]) => (s < 0 ? [x, y, z, -s, 0.12, 0.55, 0.5] : [x, y, z, s, 0.62, 0.34, 0.11])), hide: [this.merchant.obj, this.petals, ...flats] as THREE.Object3D[] };
  }

  walkable(x: number, z: number) { return openDist(x / K, z / K) < 0; }
  dist(x: number, z: number) { return openDist(x / K, z / K) * K; }
  polluteCircle() { /* the Blight cannot reach this place */ }
  cameraLimit(fx: number, fz: number, dx: number, dz: number, d: number) {
    for (let t = 0.5; t <= d; t += 0.25) {
      const x = (fx + dx * t) / K, z = (fz + dz * t) / K;
      if (z > GATE.z - 0.5 && Math.abs(x) < 3.5) return Math.max(1.2, t - 0.3); // not back through the portal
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
  private nearGate(p: THREE.Vector3) { return Math.hypot(p.x - GATE.x * K, p.z - GATE.z * K) < 3.4; }
  /** Wren has walked into the light. */
  leaving(p: THREE.Vector3) { return Math.hypot(p.x - GATE.x * K, p.z - GATE.z * K) < PORTAL.step; }

  private nearStall(p: THREE.Vector3) { return Math.hypot(p.x - STALL.x * K, p.z - STALL.z * K) < 4.9; }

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
    return read < this.notes.length ? `Read what the villagers left behind (${read}/${this.notes.length})` : 'Rest as long as you like. The portal leads back out';
  }

  markers(): MapMarker[] {
    const m: MapMarker[] = [{ x: GATE.x * K, z: GATE.z * K, kind: 'exit' }, { x: WELL.x * K, z: WELL.z * K, kind: 'well' }, { x: STALL.x * K, z: STALL.z * K, kind: 'trader' }];
    for (const n of this.notes) if (!n.read) m.push({ x: n.x * K, z: n.z * K, kind: 'memory' });
    return m;
  }

  update(dt: number, t: number, kp: THREE.Vector3) {
    this.merchant.update(dt, t, kp);
    this.portal.update(t);
    WIND.value = t; this.clock.value = t;
    (this.petals.material as THREE.ShaderMaterial).uniforms.uH.value = innerHeight;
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

  /** Every halo in one draw: a glow that always faces the camera. A negative size is the well's blue-green. */
  private buildHalos(halos: [number, number, number, number][]) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(halos.flat()), 4));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uMap: { value: haloTexture() }, uT: this.clock }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 aP; uniform float uT; varying vec2 vU; varying vec3 vC; void main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0); mv.xy += position.xy * abs(aP.w); mv.z += 0.25; vC = (aP.w < 0.0 ? vec3(0.12, 0.55, 0.5) : vec3(0.62, 0.34, 0.11)) * (0.95 + 0.05 * sin(uT * 2.1 + aP.x * 9.0)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * texture2D(uMap, vU).a, 1.0); }',
    }));
    m.frustumCulled = false; this.land.add(m);
  }

  /** What the villagers left behind, each with a soft glint so it can be found. */
  private buildNotes({ stone, wood, paint }: Build) {
    for (const def of NOTES) {
      const { x, z } = def.at;
      if (def.kind === 'book') {
        stone.add(stoneGeometry(new THREE.BoxGeometry(0.9, 0.62, 0.7, 4, 3, 4), 0.05, 2.4, 0.34), 0xffffff, x, 0.28, z);
        paint.box(0x8a2f2a, 0.5, 0.07, 0.36, x, 0.64, z, 0, 0.4, 0).box(0xf2e6c8, 0.46, 0.04, 0.33, x, 0.69, z, 0, 0.4, 0);
      } else if (def.kind === 'post') {
        wood.box(0x5a3c26, 0.14, 1.5, 0.14, x, 0.75, z);
        paint.box(0xf0e2bc, 0.4, 0.5, 0.02, x, 1.2, z + 0.085, 0, 0, 0.08);
      } else if (def.kind === 'sign') {
        wood.box(0x5a3c26, 0.16, 2.1, 0.16, x, 1.05, z).box(0x9a7048, 1.25, 0.4, 0.08, x + 0.2, 1.72, z + 0.08, 0, 0.35, -0.04).box(0x9a7048, 0.95, 0.3, 0.08, x + 0.1, 1.24, z + 0.08, 0, -0.2, 0.05);
      } else {
        // A low garden wall with a child's chalk drawing on it.
        stone.add(stoneGeometry(new THREE.BoxGeometry(2.2, 1.3, 0.35, 8, 5, 2), 0.03, 2.4, 0.24), 0xffffff, x, 0.6, z, 0, Math.atan2(-x, -z));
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
        art.position.set(x + Math.sin(yaw) * 0.215, 0.68, z + Math.cos(yaw) * 0.215);
        art.rotation.y = yaw;
        this.land.add(art);
      }
      const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffe6a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      glint.position.set(x, def.kind === 'sign' ? 1.9 : def.kind === 'post' ? 1.3 : 0.95, z);
      this.land.add(glint);
      this.notes.push({ name: def.name, x, z, lines: def.lines, i: 0, glint, read: false });
    }
    // The chalk wall stands in front of a house: keep Wren from walking through it.
    const chalk = NOTES.find((n) => n.kind === 'chalk')!;
    if (!SOLIDS.some((s) => s.x === chalk.at.x && s.z === chalk.at.z)) SOLIDS.push({ x: chalk.at.x, z: chalk.at.z, r: 0.9 });
  }
}
