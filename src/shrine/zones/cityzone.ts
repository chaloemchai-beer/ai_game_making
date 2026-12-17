import * as THREE from 'three';
import { Enemies, type Enemy } from '../enemies';
import { Sparkles } from '../../game/effects';
import { CITIES, type City, type CityId, type CityState } from '../cities';
import { S } from '../map';
import { lightmapOf, RANGE, unwrap } from '../lightmap';
import { LavaGolem } from '../golem';
import type { Keeper } from '../keeper';
import { RimeQueen } from '../queen';
import { ScrapTitan } from '../titan';
import type { MapMarker } from '../hud';
import { pillar, Site, type CityPlan, type Solid } from './citykit';
import { buildFireCity } from './firecity';
import { buildIceCity } from './icecity';
import { buildMirrorCity } from './mirrorcity';
import { buildOldCity } from './oldcity';
import { PORTAL, Portal } from './portal';
import { disposeScene, type Zone, type ZoneAction } from './zone';

const BUILD: Record<CityId, (s: Site) => CityPlan> = { old: buildOldCity, mere: buildMirrorCity, fire: buildFireCity, ice: buildIceCity };
/** Play values shared by the cities (metres). */
export const CITY = {
  /** Guards stir when Wren is this near a seal; they hold it while any stands within `hold`. */
  stir: 26, hold: 13, guards: 4, spitters: 1, brute: { hp: 7, size: 1.45 },
  /** How strongly the baked light is shown. */
  glow: { old: 1.05, mere: 1.05, fire: 1.1, ice: 1 } as Record<CityId, number>,
  touch: 4.4, read: 2.6, pillar: 5, nestSpawn: 10, maxFoes: 14,
};
/** Half of Wren's width, in plan units. */
const BODY = 0.36 / S;

/** Solids binned on a grid, so a step tests only what is near. */
class Walls {
  private bins = new Map<number, Solid[]>();
  private static C = 8;
  constructor(list: Solid[]) {
    for (const s of list) { const e = ('r' in s ? s.r : Math.hypot(s.w, s.d) / 2) + 4, C = Walls.C; for (let i = Math.floor((s.x - e) / C); i <= Math.floor((s.x + e) / C); i++) for (let j = Math.floor((s.z - e) / C); j <= Math.floor((s.z + e) / C); j++) { const k = i * 4096 + j, b = this.bins.get(k); if (b) b.push(s); else this.bins.set(k, [s]); } }
  }
  /** Distance to the nearest (negative inside), or 4 when nothing is near. */
  dist(x: number, z: number) {
    let d = 4;
    for (const s of this.bins.get(Math.floor(x / Walls.C) * 4096 + Math.floor(z / Walls.C)) ?? []) {
      if ('r' in s) { d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r); continue; }
      const c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), dx = x - s.x, dz = z - s.z, a = Math.abs(dx * c - dz * n) - s.w / 2, b = Math.abs(dx * n + dz * c) - s.d / 2;
      d = Math.min(d, a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b));
    }
    return d;
  }
}

/** One of the four cities: built on entry from its plan, disposed on leaving. What was done there lives in CityState. */
export class CityZone implements Zone {
  readonly id: CityId; readonly title: string; readonly city: City;
  readonly scene = new THREE.Scene();
  readonly enemies: Enemies; readonly sparkles: Sparkles; readonly puffs: Sparkles;
  readonly spawn; readonly ceiling = Infinity; readonly bounds: [number, number, number];
  readonly plan: CityPlan;
  readonly bosses: Keeper[] = [];
  /** Floor height (m), where a city has raised plates. */
  height?: (x: number, z: number) => number;
  private walls: Walls; private portal: Portal;
  private awake: number; private stirred = [false, false, false]; private nestT = [4, 4, 4];

  constructor(id: CityId, readonly state: CityState) {
    this.id = id; this.city = CITIES[id]; this.title = this.city.name;
    const site = new Site(this.scene, state, 17 + id.length * 31 + id.charCodeAt(0));
    const p = (this.plan = BUILD[id](site));
    const post = pillar(site, p.pillar, this.city.light);
    site.solids.push(...p.solids.filter((s) => !site.solids.includes(s)));
    site.finish();
    this.site = site;
    const lit = lightmapOf(id); if (lit) { site.applyLight(lit, p.R + 10); for (const m of [...site.statics, ...site.flats, ...site.copies]) { const q = m.material as THREE.MeshLambertMaterial; if (q.lightMap) q.lightMapIntensity = RANGE * Math.PI * CITY.glow[id]; } }
    this.tick = (t) => { site.clock.value = t; post(t, state.mapped); };
    this.walls = new Walls([...p.solids, { ...p.pillar, r: 0.7 }]);
    this.awake = state.saved ? 1 : 0;
    p.seals.forEach((s, i) => s.set(state.seals[i]));
    this.spawn = { x: p.spawn.x * S, z: p.spawn.z * S, facing: Math.PI };
    this.bounds = [-(p.R + 4) * S, -(p.R + 4) * S, (p.R + 4) * 2 * S];
    this.portal = new Portal(this.scene, p.gate.x * S, 0.02, p.gate.z * S, Math.PI, false, 'village', 'The Verdant Reach', [0x1c4a30, 0x8fd05a, 0xe0ffb0]);
    this.enemies = new Enemies(this.scene, p.skin);
    if (!state.saved) p.roam.forEach((q, i) => { if (i % 2) return this.put(i === 3 ? 'wisp' : 'slime', q.x, q.z); this.put('slime', q.x, q.z); this.put('slime', q.x + 1.6, q.z + 0.8); });
    if (id === 'fire') this.height = (x, z) => { const d = Math.hypot(x, z); return d < 8 ? 0.71 : d < 14.5 ? 0.39 : d < 28.2 ? 0.23 : 0; }; // the forge's stepped floor
    if (id === 'old') this.height = () => 0.08; // the road lies this far over the bare ground, and would hide the warnings
    if (id === 'ice') this.height = (x, z) => { const d = Math.hypot(x, z); return d < 5.5 ? 0.77 : d < 10.3 ? 0.48 : d < 22.2 ? 0.25 : 0; }; // the crystal hall's
    if (state.guarded) { // asleep at the heart of the city, facing the road in
      const haz = this.enemies.haz, g = id === 'fire' ? new LavaGolem(this.scene, haz) : id === 'ice' ? new RimeQueen(this.scene, haz) : new ScrapTitan(this.scene, haz);
      g.lit = state.done === 3; g.spawn(id === 'old' ? -3.2 * S : 0, (id === 'fire' ? 8 : id === 'ice' ? 5.6 : 6.6) * S, 0); this.bosses.push(g);
    }
    this.sparkles = new Sparkles(this.scene, 0xb6ff6a, 260); this.puffs = new Sparkles(this.scene, 0x8a7a8a, 160, 0.45, 'smoke');
  }
  private tick: (t: number) => void;
  /** Kept for the light baker. */
  readonly site: Site;
  /** Wren has just touched the pillar. */
  onMapped: () => void = () => {};
  /** The chart of this city, once drawn. */
  chart: HTMLCanvasElement | null = null;
  private put(kind: 'slime' | 'wisp', x: number, z: number) { // the nearest open ground to a wanted spot
    for (let i = 0; i < 24; i++) { const a = i * 2.4, d = i * 0.35, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d; if (this.away(u, v) < -0.5) { this.enemies.spawn(kind, u * S, v * S, 'roam'); return this.enemies.list[this.enemies.list.length - 1]; } }
    return undefined;
  }

  /** Signed distance to open ground, plan units. */
  private away(x: number, z: number) { return Math.max(this.plan.bar?.(x, z) ?? -9, BODY - this.walls.dist(x, z)); }
  walkable(x: number, z: number) { return this.away(x / S, z / S) < 0; }
  dist(x: number, z: number) { return this.away(x / S, z / S) * S; }
  polluteCircle() { /* the stones here do not hold the stain */ }
  cameraLimit(fx: number, fz: number, dx: number, dz: number, d: number) {
    for (let t = 0.6; t <= d; t += 0.3) if (this.walls.dist((fx + dx * t) / S, (fz + dz * t) / S) < 0.12 || (fz + dz * t) / S > this.plan.gate.z - 0.5) return Math.max(1.3, t - 0.3);
    return d;
  }
  get dread() { return this.city.dread * (1 - this.state.done / 3); }
  get grade() { return 0.35 + 0.65 * (this.state.done / 3); }

  private near(p: THREE.Vector3, q: { x: number; z: number }, r: number) { return Math.hypot(p.x - q.x * S, p.z - q.z * S) < r; }
  /** Foes still holding a seal. */
  guards(i: number) { const q = this.plan.seals[i]; return this.enemies.list.filter((e) => Math.hypot(e.obj.position.x - q.x * S, e.obj.position.z - q.z * S) < CITY.hold).length; }
  private sealAt(p: THREE.Vector3) { return this.city.seal === 'nest' ? -1 : this.plan.seals.findIndex((q, i) => !this.state.seals[i] && this.near(p, q, CITY.touch)); }
  private loreAt(p: THREE.Vector3) { return this.plan.lore.findIndex((q) => this.near(p, q, CITY.read)); }
  leaving(p: THREE.Vector3) { return this.near(p, this.plan.gate, PORTAL.step); }

  prompt(p: THREE.Vector3) {
    const i = this.sealAt(p); if (i >= 0) return this.guards(i) ? this.city.guarded : this.city.prompt;
    const l = this.loreAt(p); if (l >= 0) return `Press E to examine ${this.city.lore[l].name}`;
    return this.near(p, this.plan.gate, 3.6) ? 'Press E to return to the forest' : '';
  }
  interact(p: THREE.Vector3): ZoneAction | null {
    const i = this.sealAt(p); if (i >= 0) return this.guards(i) ? null : { seal: i };
    const l = this.loreAt(p); if (l >= 0) { this.state.read[l] = true; return { talk: { who: this.city.lore[l].name, text: this.city.lore[l].text }, sound: 'chime' }; }
    return this.near(p, this.plan.gate, 3.6) ? { exit: true } : null;
  }
  /** Marks a seal done. True when that saved the city; with a guardian left, it wakes instead. */
  finish(i: number) { this.state.seals[i] = true; this.plan.seals[i].set(true); if (this.state.done === 3) for (const b of this.bosses) b.lit = true; return this.state.saved; }

  /** A blow against the nests: where it landed, and which one (if any) it finished. */
  smash(x: number, z: number, angle: number, range: number, half: number, dmg: number) {
    const out: { x: number; y: number; z: number; done: number }[] = [];
    this.plan.seals.forEach((s, i) => {
      if (s.hp <= 0) return;
      const sx = s.x * S, sz = s.z * S, d = Math.hypot(sx - x, sz - z); if (d > range + 2.4) return;
      const a = Math.atan2(sx - x, sz - z) - angle; if (d > 3 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > half) return;
      s.hp -= dmg; out.push({ x: sx, y: s.y * S * 0.6, z: sz, done: s.hp <= 0 ? i : -1 });
    });
    return out;
  }
  /** Things besides foes worth aiming at. */
  marks(add: (ref: object, x: number, y: number, z: number, r: number) => void) { for (const s of this.plan.seals) if (s.hp > 0) add(s, s.x * S, s.y, s.z * S, 2); }

  objective() { return this.state.done === 3 && this.state.guarded ? this.city.keeper!.goal : this.state.saved ? 'The city is at peace. The portal leads back out' : this.city.goal.replace('#', `${this.state.done}`); }
  markers(): MapMarker[] {
    const m: MapMarker[] = [{ x: this.plan.gate.x * S, z: this.plan.gate.z * S, kind: 'exit' }, { x: this.plan.pillar.x * S, z: this.plan.pillar.z * S, kind: this.state.mapped ? 'stoneOn' : 'stone' }], kind = this.city.seal === 'nest' ? 'nest' : this.city.seal === 'bell' ? 'bell' : 'beacon';
    this.plan.seals.forEach((q, i) => { if (!this.state.seals[i]) m.push({ x: q.x * S, z: q.z * S, kind }); });
    this.plan.lore.forEach((q, i) => { if (!this.state.read[i]) m.push({ x: q.x * S, z: q.z * S, kind: 'memory' }); });
    for (const e of this.enemies.list) m.push({ x: e.obj.position.x, z: e.obj.position.z, kind: 'enemy' });
    for (const b of this.bosses) if (b.alive && b.lit) m.push({ x: b.pos.x, z: b.pos.z, kind: 'boss' });
    return m;
  }

  update(dt: number, t: number, kp: THREE.Vector3) {
    this.tick(t); this.portal.update(t);
    if (this.state.saved) this.awake = Math.min(1, this.awake + dt * 0.45);
    this.plan.update(dt, t, this.awake, kp);
    if (!this.state.mapped && this.near(kp, this.plan.pillar, CITY.pillar)) { this.state.mapped = true; this.onMapped(); }
    this.sparkles.update(dt); this.puffs.update(dt);
    this.plan.seals.forEach((q, i) => {
      if (this.state.seals[i]) return;
      const d = Math.hypot(kp.x - q.x * S, kp.z - q.z * S);
      if (!this.stirred[i] && d < CITY.stir) {
        this.stirred[i] = true;
        for (let k = 0; k < CITY.guards; k++) { const a = (k / CITY.guards) * 6.283 + i, e = this.put('slime', q.x + Math.cos(a) * 3.6, q.z + Math.sin(a) * 3.6); if (e && k === 0) this.brute(e); }
        for (let k = 0; k < CITY.spitters; k++) this.put('wisp', q.x + 2, q.z - 4 + k * 2);
      }
      if (q.hp > 0 && d < CITY.stir && (this.nestT[i] -= dt) < 0) { this.nestT[i] = CITY.nestSpawn; if (this.enemies.list.length < CITY.maxFoes) { this.put('slime', q.x + 2.4, q.z + 1.4); this.puffs.emit(q.x * S, q.z * S, 10, 1, 2); } }
    });
  }
  /** The one that leads the others: bigger, and harder to put down. */
  private brute(e: Enemy) { e.hp = e.maxHp = CITY.brute.hp; e.radius *= CITY.brute.size; e.obj.scale.setScalar(CITY.brute.size); }
  /** What the light baker needs (development only). */
  bakeJob() {
    const s = this.site, L = s.sunlight!, E = this.plan.R + 10, charts = s.boxes();
    unwrap(s.statics.map((m) => m.geometry), charts, E);
    return { scene: this.scene, land: s.land, charts, E, ground: s.flats.slice(0, 1).map((m) => m.geometry), sun: { dir: new THREE.Vector3(...L.from), color: new THREE.Color(L.sun), power: L.power }, sky: new THREE.Color(L.sky), below: new THREE.Color(L.below), hemi: L.hemi, lamps: s.lamps, hide: [...this.enemies.list.flatMap((e) => [e.obj, e.blob]), ...this.bosses.map((b) => b.obj), ...s.flats] };
  }
  dispose() { for (const b of this.bosses) b.dispose(); disposeScene(this.scene); }
}
