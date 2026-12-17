import '../style.css';
import '@fontsource/trirong/latin-400.css';
import '@fontsource/trirong/thai-400.css';
import '@fontsource/trirong/latin-400-italic.css';
import '@fontsource/sarabun/latin-400.css';
import '@fontsource/sarabun/thai-400.css';
import '@fontsource/sarabun/latin-500.css';
import '@fontsource/sarabun/thai-500.css';
import '@fontsource/sarabun/latin-600.css';
import '@fontsource/sarabun/thai-600.css';
import './shrine.css';
import { Progress, XP, type Save } from './progress';
import { Keeper } from './keeper';
import { Colossus } from './colossus';
import { onLang, tr } from './i18n';
import { guessQuality, settings, SettingsScreen } from './settings';
import { Story, OPENING, ENDING } from './story';
import { Tutorial } from './tutorial';
import * as THREE from 'three';
import { createScene } from '../game/scene';
import { Effects, Sparkles } from '../game/effects';
import { Sfx } from '../game/audio';
import { ShrineMap, SPOTS, GAP, S, W, groundY } from './map';
import { Knight, SLASH_RANGE, SLASH_HALF } from './knight';
import { SwordWave, WAVE, WAVE_CD, type WaveHooks } from './swordwave';
import { Enemies, type Enemy } from './enemies';
import { Shrine, Life, type Beacon } from './objects';
import { Visuals } from './visuals';
import { ThornHusk, BlightHeart, MirestoneWarden, type Boss } from './boss';
import { BossIntro } from './bossintro';
import { Cine, type CineScene } from './cine';
import { arrivalScene, beaconScene, bloomScene, bridgeScene, heartScene, fallScene, fuseScene } from './scenes';
import { Purse, Shop, MAX_TONICS, type Ware } from './merchant';
import { MenuRays } from './menurays';
import { Hud, HP_PER_HEART, type MapMarker } from './hud';
import { Glimmerbuds, type BudTarget } from './glimmerbud';
import { CaveZone } from './zones/cave';
import { VillageZone } from './zones/village';
import type { Zone } from './zones/zone';
import { buildDoors, DOORS, PORTAL, type Place } from './zones/portal';
import { CityZone } from './zones/cityzone';
import { CITIES, CITY_LIST, CityState, type CityId } from './cities';
import { FarCities } from './farcities';
import { CityMap, drawCity } from './citymap';
import { batch } from './batch';
import { stoneMaterial } from './forest';
import { BAKING, loadLightmaps } from './lightmap';
import { warePicture } from './wares';
import { Dread } from './dread';
import { Targeting } from './targeting';
import { buildCaveMouth, CAVE_MOUTH } from './zones/cavemouth';
import { SwordTrail } from './swordtrail';
import { SlimeMerge } from './slimemerge';
import { Wild, type Camp } from './wild';
import { Ultimate, ULT_RANGE } from './ultimate';
import { ULT } from './wrenmoves';
import { World, WORLD, type Region, type Viewpoint, type Seedstone } from './world';
import { COMBAT, TARGET } from './combatconfig';
import { WorldMap, MAP_AREA } from './worldmap';

type State = 'menu' | 'play' | 'intro' | 'finale' | 'end' | 'map' | 'vista' | 'ult' | 'boss' | 'shop' | 'story' | 'pause' | 'cine';

const { renderer, scene, camera } = createScene(document.getElementById('app')!);
/** Everything that stands still lives in this group, laid out in plan units (see map.ts). */
const land = new THREE.Group();
land.scale.setScalar(S);
scene.add(land);
const map = new ShrineMap(land as unknown as THREE.Scene);
const visuals = new Visuals(renderer, scene, land, camera, map);
/** Key spots, in world metres. */
const AT = { start: W(SPOTS.start), west: W(SPOTS.west), north: W(SPOTS.north), east: W(SPOTS.east) };
const knight = new Knight(scene);
const menuRays = new MenuRays(scene, AT.start.x, AT.start.z);
const enemies = new Enemies(scene);
const thud = (x: number, z: number, big: boolean) => {
  if (big) { sfx.rumble(); shake = Math.max(shake, 0.5); fx.impact.shatter(x, z, 2.9, 0xa040ff); fx.blade.glow(x, 0, z, 6, 0x7a30c0, 0.6); blast(x, 0.5, z, 0.45); visuals.kick(0.45); puffs.emit(x, z, 10, 2.4, 2.5); }
  else { shake = Math.max(shake, 0.08); fx.impact.billow(x, z, 3, 0.7, 0x857a72, 0.4, 0.35); }
};
/** The same for a city's guardian, in its own colours. */
const keeperBlow = ([light, dust]: [number, number]) => (x: number, z: number, big: boolean) => {
  fx.blade.glow(x, 0.2, z, big ? 7 : 3, light, big ? 0.7 : 0.4); cave?.puffs.emit(x, z, big ? 10 : 2, big ? 2.4 : 1, 2);
  if (big) { sfx.rumble(); shake = Math.max(shake, 0.6); fx.impact.shatter(x, z, 3.4, dust); blast(x, 0.5, z, 0.5); visuals.kick(0.5); }
  else shake = Math.max(shake, 0.1);
};
enemies.onThud = thud;
enemies.haz.onBurst = (x, z) => thud(x, z, true);
/** The beacon guardians: north, west, east. */
const husk = new ThornHusk(scene, enemies.haz), heart = new BlightHeart(scene, enemies.haz), warden = new MirestoneWarden(scene, enemies.haz);
const bosses: Boss[] = [husk, heart, warden], NONE: Boss[] = [];
/** The guardians of wherever Wren is now. */
const guardiansHere = () => (cave ? cave.bosses ?? NONE : bosses);
const GUARD = { north: husk, west: heart, east: warden };
const bossIntro = new BossIntro(), cine = new Cine();
const purse = new Purse(), shop = new Shop(purse, bought, () => sfx.block());
shop.onClose = closeShop;
shop.picture = (id) => warePicture(renderer, id);
shop.onPick = (i) => { if (cave instanceof VillageZone) cave.merchant.pick(i); };
let armorHint = false;
for (const b of bosses) { b.onImpact = thud; b.onWarn = () => sfx.warn(); }
husk.onPhase = () => { sfx.roar(); banner('The Husk tears free of its roots!'); };
heart.onPhase = (ph) => { sfx.roar(); banner(ph === 2 ? 'The Blight Heart roars... roots stir beneath you!' : 'The Heart blazes! Jump the blight waves!'); };
warden.onPhase = () => { sfx.roar(); banner('The Warden rages! Two boulders at once!'); };
const shrine = new Shrine(land);
const life = new Life(scene);
const fx = new Effects(scene);
const sparkles = new Sparkles(scene, 0xb6ff6a);
const puffs = new Sparkles(scene, 0x4a3458, 300, 0.45, 'smoke');
const sfx = new Sfx(true);
// Browsers hold audio until the player acts, so the title theme starts on the first click or key.
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sfx.init(), { once: true });
const wave = new SwordWave(scene);
const waveTip = new THREE.Vector3();
Enemies.onWarn = () => sfx.warn();
buildCaveMouth(land);
const doors = buildDoors(scene);
const cities = Object.fromEntries(CITY_LIST.map((c) => [c.id, new CityState(!!c.keeper)])) as Record<CityId, CityState>;
const cityMap = new CityMap();
cityMap.onClose = () => closeMap(); cityMap.onWorld = () => { cityMap.hide(); openWorld(); };
const far = new FarCities(land, scene.fog as THREE.Fog, cities);
const dread = new Dread(scene, map);
dread.onFlash = (k) => sfx.thunder(k);
const aim = new Targeting(scene);
aim.onLock = (m) => { if (m) sfx.pickup(); };
function lockOn() { aim.toggle(cam.yaw + Math.PI); tutorial.did('lock'); }
/** The door Wren last used, whether she has stepped clear of it since, and whether she has been in the village. */
let door = 0, doorClear = true, knowsVillage = false;
const merge = new SlimeMerge(scene);
const wild = new Wild(land);
fx.impact.ground = (x, z) => (cave ? cave.height?.(x, z) ?? 0 : groundY(x, z)); sparkles.ground = puffs.ground = groundY;
const ult = new Ultimate(scene);
fx.blade.hero = knight.pos; fx.blade.onPickup = () => sfx.pickup();
let hitStop = 0; // seconds the action hangs after a heavy blow
let slowT = 0; // seconds of slow motion left
/** A blow worth stopping for: the picture ripples from it, and `ink` flashes stark for a few frames. */
function blast(x: number, y: number, z: number, k: number, ink = false) { visuals.shock(x, y + fx.impact.ground(x, z), z, k); if (ink) visuals.ink(); }
const buds = new Glimmerbuds(scene, groundY);
/** The last guardian. `coreDown`: the slime Core is slain, so this is what waits at the tree. */
let coreDown = false, coup = false, coupT = 0, shineTo = 0, scatter = false;
const colossus = new Colossus(scene, enemies.haz, {
  impact: (x, z, big) => { thud(x, z, big); if (big) shake = Math.max(shake, 0.8); },
  hurt: (x, z) => hurtBy(enemies, sparkles, x, z),
  warn: () => sfx.warn(), roar: () => { sfx.roar(); shake = Math.max(shake, 0.9); visuals.kick(0.8); }, say: (l) => banner(l),
  burst(x, y, z) { sfx.kill(); sfx.chain(1); shake = Math.max(shake, 0.5); puffs.emit(x, z, 30, 2, 4); fx.impact.shatter(x, z, 3, 0xb040ff); fx.blade.glow(x, y, z, 7, 0x9a40ff, 0.8); life.dropHeart(x + 0.8, z); prog.gain(XP.seal); },
  beaten() { coup = false; coupT = 0.5; slowT = 1.2; hitStop = 0.14; shake = 1; sfx.ultImpact(); const h = colossus.heart; blast(h.x, 2, h.z, 1, true); },
});
const prog = new Progress();
let budBase = 0, budHint = false;
const ui = new Hud();
ui.ground = (x, z) => (cave ? cave.height?.(x, z) ?? 0 : groundY(x, z));
const world = new World(land);
const worldMap = new WorldMap();
let bossOverride: { name: string; frac: number } | null = null;
/** Show a boss bar (e.g. from another boss's update); null hides it unless the husk or core is active. */
function bossBar(name: string | null, frac = 1) { bossOverride = name ? { name, frac } : null; }
/** The zone being played when not in the shrine world; built on entry, disposed on exit. */
let cave: Zone | null = null; // the active zone (cave, village), null = overworld
let caveSeed = false, fading = false;

let state: State = 'menu';
let time = 0, kills = 0, shake = 0, menuAngle = 0, roamTimer = 0, finaleT = 0;
map.onRestored = (t) => { if (Math.random() < 0.4) sparkles.emit(t.x * S, t.z * S); };

// ---- blade trail ----
const swordTrail = new SwordTrail();
scene.add(swordTrail.mesh);
const trailBase = new THREE.Vector3(), trailTip = new THREE.Vector3();
/** Emission window for the current swing, in seconds from its start. */
const trail = { t: -1, from: 0, to: 0 };

/** Arms the trail for an attack step; it traces the blade from just before the strike to the follow-through. */
function startTrail(step: number) {
  const [delay, len] = knight.swingWindow(step);
  Object.assign(trail, { t: 0, from: delay * 0.8, to: delay + len + 0.1 });
  swordTrail.peak = step >= 3 ? 1 : 0.85;
}

function updateTrail(dt: number) {
  let emit = false;
  if (trail.t >= 0) {
    trail.t += dt;
    emit = trail.t >= trail.from && trail.t <= trail.to && knight.dashTime <= 0;
    if (trail.t > trail.to) trail.t = -1;
  }
  if (ult.active) emit = (ult.t > ULT.vow && ult.t < ULT.whirl) || (ult.t > ULT.apex && ult.t < ULT.hit + 0.08);
  if (emit) { knight.wpose?.bladePoint(trailBase, 0.16); knight.wpose?.bladePoint(trailTip, 1.16); }
  swordTrail.update(dt, emit && !!knight.wpose, trailBase, trailTip);
}

// ---- UI ----
const $ = (id: string) => document.getElementById(id)!;
const show = (id: string, on: boolean) => $(id).classList.toggle('hidden', !on);
let bannerTimer = 0;
function banner(line: string) {
  const b = $('banner'), text = tr(line);
  if (!text) return;
  b.textContent = text;
  b.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => b.classList.remove('show'), 2600);
}
/** Text sinks: the game writes plain English lines, these show them in the chosen language. */
const objEl = { last: '', set textContent(v: string) { if (v !== this.last) { this.last = v; $('objective').textContent = tr(v); } } };
const promptEl = {
  last: '',
  set textContent(v: string) {
    if (v === this.last) return;
    this.last = v;
    const el = $('prompt');
    el.classList.toggle('plain', !v.startsWith('Press E'));
    el.replaceChildren(...(v.startsWith('Press E') ? [Object.assign(document.createElement('kbd'), { textContent: 'E' })] : []), ...(v ? [tr(v)] : []));
  },
};
onLang(() => { objEl.last = promptEl.last = '\0'; });
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---- input ----
const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (state === 'story') { story.key(e.code); e.preventDefault(); return; }
  if (setScreen.isOpen) { if (['Arrow', 'Space'].some((k) => e.code.startsWith(k))) e.preventDefault(); setScreen.key(e.code); return; }
  if (prog.isOpen) { if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); prog.key(e.code); return; }
  if (!$('howto').classList.contains('hidden')) { if (['Escape', 'Enter', 'Space'].includes(e.code)) show('howto', false); return; }
  if (e.code === 'KeyN') sfx.toggleMute();
  if (state === 'menu') titleNav.key(e.code);
  else if (state === 'pause') { if (e.code === 'Escape') resume(); else pauseNav.key(e.code); }
  else if (state === 'end' && (e.code === 'KeyR' || e.code === 'Enter')) $($('endCont').classList.contains('hidden') ? 'restartBtn' : 'endCont').click();
  else if (state === 'intro' && (e.code === 'Space' || e.code === 'Escape' || e.code === 'KeyE' || e.code === 'Enter')) merge.skip();
  else if (state === 'map') {
    if (e.code === 'KeyM' || e.code === 'Escape') closeMap();
    else if (cityMap.open) { if (e.code === 'Tab') cityMap.onWorld(); }
    else if (e.code === 'Enter' || e.code === 'KeyE') worldMap.go();
  }
  else if (state === 'shop') shop.key(e.code);
  else if (state === 'boss' && (e.code === 'Space' || e.code === 'Escape')) bossIntro.skip();
  else if (state === 'cine' && (e.code === 'Space' || e.code === 'Escape')) cine.skip();
  else if (state === 'ult' && (e.code === 'Space' || e.code === 'Escape')) ult.skip();
  else if (state === 'vista' && (e.code === 'Space' || e.code === 'Escape' || e.code === 'KeyE' || e.code === 'Enter')) vistaT = Math.max(vistaT, WORLD.sweep);
  else if (state === 'play') {
    if (e.code === 'Escape') pause();
    if (e.code === 'KeyX' && tutorial.active) tutorial.stop();
    if (e.code === 'Space' && knight.jump()) { sfx.jump(); tutorial.did('jump'); }
    if (e.code === 'KeyC') doDash();
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyM' && !fading) { openMap(); tutorial.did('map'); }
    if (e.code === 'KeyQ') commandBuds();
    if (e.code === 'KeyR') doUlt();
    if (e.code === 'KeyT') drinkTonic();
    if (e.code === 'KeyF') waveKey(true);
    if (e.code === 'Tab') lockOn();
  }
  if (e.code === 'Tab' && state !== 'menu') e.preventDefault();
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyF') waveKey(false); });
addEventListener('blur', () => keys.clear());
// Mouse look: click the game to capture the mouse, Esc to release.
const cam = { yaw: 0, pitch: 0.32, lastMouse: -99, fwdHeld: false };
const canvasEl = renderer.domElement;
const locked = () => document.pointerLockElement === canvasEl;
const lockMouse = () => { if (!locked()) void canvasEl.requestPointerLock()?.catch?.(() => {}); };
addEventListener('mousemove', (e) => {
  if (!locked() || state !== 'play') return;
  if (aim.locked) aim.nudge(e.movementX, cam.yaw + Math.PI); else cam.yaw -= e.movementX * 0.0028 * settings.sens;
  cam.pitch = THREE.MathUtils.clamp(cam.pitch + e.movementY * 0.002 * settings.sens * (settings.invert ? -1 : 1), -0.25, 1.05);
  tutorial.did('look', (Math.abs(e.movementX) + Math.abs(e.movementY)) * 0.0028);
  cam.lastMouse = performance.now();
});
canvasEl.addEventListener('pointerdown', (e) => {
  if (state !== 'play') return;
  if (!locked()) { lockMouse(); return; }
  if (e.button === 0) doSlash();
  if (e.button === 2) knight.block(true);
  if (e.button === 1) { e.preventDefault(); lockOn(); }
});
canvasEl.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll
addEventListener('wheel', (e) => { if (state === 'play' && aim.locked && Math.abs(e.deltaY) > 5 && performance.now() - wheelAt > 220) { wheelAt = performance.now(); aim.cycle(Math.sign(e.deltaY), cam.yaw + Math.PI); } }, { passive: true });
let wheelAt = 0;
addEventListener('pointerup', (e) => { if (e.button === 2) knight.block(false); });
addEventListener('blur', () => knight.block(false));
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
// ---- title and pause menus: arrows or W/S move, Enter picks ----
class Nav {
  private i = 0;
  private get items() { return this.all.filter((el) => !el.classList.contains('hidden')); }
  private all: HTMLElement[];
  constructor(sel: string) {
    this.all = [...document.querySelectorAll<HTMLElement>(sel)];
    for (const el of this.all) el.addEventListener('mouseenter', () => this.focus(this.items.indexOf(el)));
  }
  focus(i: number) { this.i = (i + this.items.length) % this.items.length; this.items.forEach((el, k) => el.classList.toggle('on', k === this.i)); }
  key(code: string) {
    if (code === 'ArrowUp' || code === 'KeyW') this.focus(this.i - 1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.focus(this.i + 1);
    else if (code === 'Enter' || code === 'Space') this.items[this.i].click();
  }
}
const titleNav = new Nav('#menu .item'), pauseNav = new Nav('#pause .item');
const story = new Story(), tutorial = new Tutorial();
const setScreen = new SettingsScreen((c) => {
  visuals.setQuality({ level: c.quality, scale: c.scale, auto: c.auto, bloom: c.bloom, grass: c.grass, shadows: c.shadows });
  sfx.setVolumes(c.master, c.music, c.effects);
  ui.numbers = c.numbers; visuals.strobe = c.shake >= 0.4; dread.calm = !visuals.strobe;
  show('fps', c.fps);
});
let fpsN = 0, fpsT = 0;
function countFrames(now: number) { fpsN++; if (now - fpsT > 500) { if (settings.fps) $('fps').textContent = `${Math.round((fpsN * 1000) / (now - fpsT))} fps`; fpsN = 0; fpsT = now; } }
// New Game and Restart erase the saved journey, so with one on file they ask for a second press.
function sure(id: string, go: () => void) {
  const b = $(id); let armed = 0;
  b.addEventListener('click', () => {
    if (!prog.load() || performance.now() - armed < 3500) { armed = 0; b.textContent = tr(b.dataset.t!); go(); return; }
    armed = performance.now(); b.textContent = tr('Erase this journey? Press again');
    window.setTimeout(() => { if (performance.now() - armed >= 3400) b.textContent = tr(b.dataset.t!); }, 3500);
  });
}
sure('startBtn', newGame);
for (const id of ['contBtn', 'endCont']) $(id).addEventListener('click', continueGame);
for (const id of ['bdBtn', 'pBadges', 'endBadges']) $(id).addEventListener('click', () => prog.open());
for (const id of ['setBtn', 'pSettings']) $(id).addEventListener('click', () => setScreen.open());
for (const id of ['howBtn', 'pControls']) $(id).addEventListener('click', () => show('howto', true));
$('howClose').addEventListener('click', () => show('howto', false));
$('pResume').addEventListener('click', resume);
sure('pRestart', () => { show('pause', false); startGame(); });
$('pQuit').addEventListener('click', () => { autosave(); show('pause', false); leaveZone(); tutorial.stop(); sfx.stopMusic(); state = 'menu'; show('hud', false); show('menu', true); visuals.air.region = 'dawn'; placeKnight(AT.start.x, AT.start.z, Math.PI * 0.85); titleMenu(); });
function pause() { if (state !== 'play' || fading) return; state = 'pause'; keys.clear(); waveWant = 'no'; wave.cancel(); knight.block(false); pauseNav.focus(0); show('pause', true); if (locked()) document.exitPointerLock(); }
function resume() { if (state !== 'pause') return; show('pause', false); state = 'play'; lockMouse(); }
// While the mouse is captured the browser keeps Esc for itself and only releases it: that is our pause key.
document.addEventListener('pointerlockchange', () => { if (!locked() && state === 'play') pause(); });
/** New Game: the opening first, then the first steps. */
function newGame() {
  sfx.init(); sfx.startMusic();
  state = 'story';
  story.play(OPENING, () => { startGame(); roll(arrivalScene(AT.start, () => { time = 0; if (settings.tutorial) tutorial.start(); })); });
}
knight.reset(AT.start.x, AT.start.z); // stand Wren in the title shot
knight.facing = Math.PI * 0.85;
sure('restartBtn', () => startGame());
onLang(titleMenu); titleMenu();


// ---- flow ----
/** Boss intro: the Blight's slimes fuse into the Core (slimemerge.ts drives the camera). */
/** The Core is slain, and runs into the Ancient Tree. From here until the end the two are one. */
function startHollow(x: number, z: number) {
  if (ult.active) endUlt();
  coreDown = true; { const s = prog.load(); if (s && s.beacons.length === 3) { s.coreDown = true; s.level = prog.level; s.xp = prog.xp; prog.store(s); } }
  slowT = 0; hitStop = 0; wave.cancel(); aim.reset(); enemies.clear(); camped.clear(); shrine.openGate();
  for (const b of bosses) if (b.engaged) b.clear();
  const card = $('bossCut');
  roll(fuseScene({ x, z }, {
    melt() { colossus.melt(x, z); sfx.kill(); sfx.rumble(); shake = 0.4; puffs.emit(x, z, 50, 3, 4); },
    climb() { sfx.orb(); sfx.rumble(); shake = 0.5; puffs.emit(0, 0, 40, 5, 6); placeKnight(0, 17.5, Math.PI); },
    split() { colossus.openGround(); sfx.ultImpact(); sfx.rumble(); shake = 1.3; visuals.kick(0.9); blast(0, 1, 0, 1); for (let i = 0; i < 10; i++) { const a = i * 0.63; fx.impact.billow(Math.sin(a) * 11, Math.cos(a) * 11, 5, 2, 0x6a5a58, 2, 0.5); fx.impact.shatter(Math.sin(a) * 12, Math.cos(a) * 12, 3, 0xb040ff); } },
    sink() { shrine.sinkTree(); sfx.rumble(); shake = 1.1; },
    rise() { shrine.hideTree(); colossus.climb(0, 1); sfx.rumble(); sfx.thump(); shake = 1.2; puffs.emit(0, 0, 70, 9, 9); for (let i = 0; i < 8; i++) { const a = i * 0.785; fx.impact.billow(Math.sin(a) * 10, Math.cos(a) * 10, 4, 2.4, 0x4a3a50, 2.6, 0.5); } },
    roar() { colossus.shout(); blast(0, 10, 0, 1, true); card.querySelector('b')!.textContent = tr(colossus.name); card.querySelector('small')!.textContent = tr(colossus.title); card.classList.add('on', 'name'); },
  }, () => {
    card.classList.remove('on', 'name'); shrine.hideTree(); placeKnight(0, 17.5, Math.PI); colossus.begin(); cam.pitch = 0.1; lockMouse();
    knight.hearts = Math.min(knight.maxHearts, knight.hearts + 2); banner('Cut the roots. Bring it down!');
  }));
}
/** Her last blow has landed. */
function startFall() {
  state = 'finale'; finaleT = 0.2; slowT = 0; shineTo = 0; scatter = false;
  roll(fallScene(colossus.yaw, {
    crack() { shineTo = 0.45; sfx.rumble(); sfx.beacon(); shake = 0.8; },
    blaze() { shineTo = 1; sfx.roar(); sfx.chain(2); shake = 0.7; visuals.kick(0.7); },
    scatter() { scatter = true; sfx.ultImpact(); sfx.chain(3); shake = 1; blast(0, 9, 0, 1); for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 2 + (i % 3) * 3; sparkles.emit(Math.sin(a) * r, Math.cos(a) * r, 22, 4, 9 + (i % 3) * 4); } fx.ring(0, 0, 40, 0xffe0a0, 2.4); map.wave(0, 0, 60, 20); },
  }, () => { colossus.clear(); startFinale(); }));
}

/** With all three beacons lit the Core must come, even if the moment finds her paused, in a menu or inside a city. */
function wakeCore() {
  if (shrine.awakeCount < 3 || enemies.core || colossus.active || state === 'menu' || state === 'end' || state === 'finale' || state === 'intro') return;
  colossus.load();
  if (state === 'play' && !cave && !fading) { if (coreDown) startHollow(0, 9); else startIntro(); } else window.setTimeout(wakeCore, 700);
}
let introYaw = 0;
function startIntro() {
  if (state !== 'play' || cave) return;
  introYaw = Math.atan2(knight.pos.x, knight.pos.z) || cam.yaw;
  state = 'intro';
  knight.block(false);
  $('hud').style.opacity = '0';
  merge.start({
    puff: (x, z, n) => puffs.emit(x, z, n, 0.9, 2.5),
    rumble: () => { sfx.rumble(); shake = Math.max(shake, 0.35); },
    merge: () => {
      enemies.spawn('core', 0, 0, 'boss');
      const c = enemies.core!;
      c.age = 1; // the intro grows it in itself
      c.t = 2 * introYaw; // start its orbit where the slimes fused
      sfx.boss(); shake = 0.9; hitStop = 0.1; visuals.kick(1); blast(c.obj.position.x, 2.6, c.obj.position.z, 1, true); fx.blade.glow(0, 0, 0, 22, 0x7a30c0, 1.6);
      fx.ring(0, 0, 10, 0xb040ff, 1.2);
      puffs.emit(0, 0, 60, 3, 5);
      return c.obj;
    },
    caption: () => {},
    done: () => {
      state = 'play';
      $('hud').style.opacity = '';
      banner('The barrier falls... the Blight Core awakens!');
    },
  }, introYaw);
}

/** Plays a scene in the living world; the fight and the clock on the wall wait for it. */
function roll(s: CineScene) {
  if (state !== 'play' && state !== 'finale') { for (const [, run] of s.cues ?? []) run(); s.done(); return; }
  const back = state;
  state = 'cine';
  wave.cancel(); knight.charging = 0; waveWant = 'no'; knight.block(false); knight.moving = false; keys.clear(); talk(null);
  $('hud').style.opacity = '0';
  cine.play({ ...s, done() { if (state !== 'cine') return; state = back; $('hud').style.opacity = ''; camera.fov = 60; camera.updateProjectionMatrix(); knight.invuln = Math.max(knight.invuln, 0.8); s.done(); } });
}

// ---- the saved journey ----
/** Title entries: Continue leads when there is a journey to return to. */
function titleMenu() {
  const s = prog.load();
  show('contBtn', !!s);
  if (s) $('contInfo').textContent = `${tr(`Level ${s.level}`)}, ${tr(`Beacons ${s.beacons.length}/3`)}, ${fmt(s.time)}`;
  titleNav.focus(0);
}
function continueGame() {
  const s = prog.load();
  if (s) { startGame(s); banner('The Reach remembers you'); } else newGame();
}
let saveT = 0, hurtless = false;
/** An awake guardian within `r`. One she has fled stays awake, but is no longer a fight. */
function bossNear(r: number) { return guardiansHere().some((b) => b.engaged && Math.hypot(b.pos.x - knight.pos.x, b.pos.z - knight.pos.z) < r); }
/** Writes the journey down. Never mid-fight or mid-scene, so returning is always to somewhere safe. */
function autosave() {
  if (!['play', 'pause', 'map', 'shop'].includes(state) || fading || knight.hearts <= 0 || time < 1 || enemies.core || colossus.active || bossNear(24)) return;
  saveT = 0;
  const at = cave ? exitSpot(cave.id) : { x: knight.lastSafe.x, z: knight.lastSafe.z, facing: knight.facing };
  prog.store({
    v: 1, at: Date.now(), time, kills, level: prog.level, xp: prog.xp, ...at, maxHearts: knight.maxHearts, ult: ult.energy,
    shards: purse.shards, tonics: purse.tonics, ember: purse.ember, owned: [...purse.owned],
    beacons: shrine.beacons.filter((b) => b.awake).map((b) => b.zone), vines: shrine.vines.length, plate: shrine.plateDone, bosses: bosses.map((b) => b.alive), land: map.pack(),
    stones: world.stones.map((q) => q.awake), views: world.views.map((q) => q.used), visited: [...world.visited], revealed: [...world.revealed],
    camps: wild.camps.map((c) => c.state === 'cleared'), chests: wild.chests.map((c) => c.open),
    cities: Object.fromEntries(CITY_LIST.map((c) => { const q = cities[c.id]; return [c.id, { seals: [...q.seals], read: [...q.read], seen: q.seen, mapped: q.mapped, guarded: q.guarded }]; })),
    caveSeed, knowsVillage, coreDown,
  });
}
addEventListener('pagehide', autosave);
document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
/** Lays a saved journey over a fresh start. */
function restore(s: Save) {
  time = s.time; kills = s.kills; caveSeed = s.caveSeed; knowsVillage = s.knowsVillage; coreDown = !!s.coreDown;
  Object.assign(purse, { shards: s.shards, tonics: s.tonics, ember: s.ember }); for (const id of s.owned) purse.owned.add(id);
  knight.maxHearts = knight.hearts = s.maxHearts; knight.swift = purse.stride; ult.energy = s.ult;
  shrine.restore(s.beacons, s.vines, s.plate); if (s.plate) map.openBridge();
  map.unpack(s.land); sparkles.clear();
  world.restore(s.stones, s.views, s.visited, s.revealed); wild.restore(s.camps, s.chests);
  for (const c of CITY_LIST) { const q = s.cities[c.id]; if (q) Object.assign(cities[c.id], { seals: [...q.seals], read: [...q.read], seen: q.seen, mapped: q.mapped, guarded: q.guarded ?? (!!c.keeper && !q.seals.every(Boolean)) }); }
  bosses.forEach((b, i) => { if (!s.bosses[i]) b.clear(); });
  if (map.walkable(s.x, s.z)) placeKnight(s.x, s.z, s.facing); else placeKnight(AT.start.x, AT.start.z, Math.PI);
  cam.pitch = 0.32; bag();
  if (s.beacons.length === 3) window.setTimeout(wakeCore, 2600);
}
prog.onLevel = (_, heart) => {
  purse.might = prog.might;
  if (heart) knight.maxHearts++;
  knight.hearts = knight.maxHearts;
  const p = knight.pos; sfx.chain(2); sfx.heart(); fx.ring(p.x, p.z, 4.5, 0xffd98a, 0.9); (cave ? cave.sparkles : sparkles).emit(p.x, p.z, 34, 1.4, 5);
};
prog.onBadge = () => sfx.chain(3);

function startGame(s?: Save) {
  if (cine.active) cine.stop();
  slowT = 0;
  if (ult.active) endUlt();
  if (!s) prog.wipe();
  prog.start(s?.level, s?.xp); saveT = 0; hurtless = false; colossus.clear(); coreDown = coup = scatter = false; $('bossCut').classList.remove('on', 'name');
  ult.energy = 0.6; hitStop = 0; seen.clear(); purse.reset(); purse.might = prog.might; knight.swift = 1; shop.hide();
  $('hud').style.opacity = '';
  if (merge.active) { merge.clear(); $('hud').style.opacity = ''; }
  leaveZone();
  caveSeed = false;
  fading = false;
  $('fade').classList.remove('on');
  sfx.init();
  sfx.tempo = 0.27;
  sfx.startMusic();
  enemies.clear();
  if (bossIntro.active) bossIntro.stop();
  for (const b of bosses) b.clear();
  wave.clear(); waveWant = 'no'; knight.charging = 0;
  life.clear();
  fx.clear();
  sparkles.clear();
  puffs.clear();
  map.reset();
  shrine.reset();
  knowsVillage = false; doorClear = true; dread.reset(); aim.reset(); world.reset(); visuals.air.region = 'dawn'; worldMap.close(); regionCard(null);
  knight.reset(AT.start.x, AT.start.z);
  const ring = (kind: 'slime' | 'wisp', c: { x: number; z: number }, n: number, zone: 'west' | 'north' | 'east' | 'hub', r = 4, off = 0) => {
    if (s?.beacons.includes(zone)) return;
    for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; enemies.spawn(kind, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, zone); }
  };
  ring('slime', AT.west, 3, 'west', 6);
  ring('wisp', AT.north, 2, 'north', 7.5, 0.8);
  ring('wisp', AT.east, 1, 'east', 7, 1);
  ring('slime', { x: 0, z: 0 }, 4, 'hub', 15, 0.6);
  husk.spawn(AT.north.x, AT.north.z + 6.4);
  warden.spawn(AT.east.x + 10, AT.east.z + 2.4, -Math.PI / 2);
  armorHint = false;
  for (const c of CITY_LIST) cities[c.id].reset();
  wild.reset(); camped.clear();
  heart.spawn(AT.west.x - 8, AT.west.z, Math.PI / 2);
  time = 0; kills = 0; roamTimer = 10; shake = 0;
  buds.reset(); budBase = -1; budHint = false;
  cam.yaw = 0; cam.pitch = 0.32;
  camera.position.set(AT.start.x, 6, AT.start.z + 8);
  if (s) restore(s);
  lockMouse();
  state = 'play';
  show('menu', false); show('end', false); show('pause', false); show('hud', true);
  if (!s) banner('Awaken the 3 Ancient Beacons');
}

function endGame(win: boolean) {
  state = 'end';
  if (locked()) document.exitPointerLock();
  sfx.stopMusic();
  if (win) sfx.win(); else sfx.lose();
  tutorial.stop();
  if (win) { prog.wipe(); prog.earn('dawn'); if (time < 25 * 60) prog.earn('swift'); }
  show('endCont', !win && !!prog.load());
  $('endTitle').textContent = tr(win ? 'The shrine blooms again!' : 'The Blight prevails...');
  $('endText').textContent = tr(win ? `The Ancient Tree is alive. Time: ${fmt(time)}` : 'Your hearts ran out. The shrine still needs you.');
  const stat = (k: string, v: string) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })];
  const th = settings.lang === 'th';
  $('endStats').replaceChildren(...stat(th ? 'เวลา' : 'Time', fmt(time)), ...stat(th ? 'ประภาคาร' : 'Beacons', `${shrine.awakeCount} / 3`), ...stat(th ? 'แผ่นดินที่ฟื้นคืน' : 'Land restored', `${Math.floor(map.percent * 100)}%`), ...stat(th ? 'ศัตรูที่ปราบ' : 'Enemies felled', `${kills}`), ...stat(th ? 'เลเวล' : 'Level', `${prog.level}`));
  show('hud', false); show('end', true);
}

function onKill(e: Enemy) {
  kills++; prog.add('kills'); prog.gain(e.kind === 'core' ? XP.core : e.kind === 'wisp' ? XP.wisp : XP.slime);
  const p = e.obj.position;
  if (e.kind !== 'core') loot(p.x, p.z, 1);
  puffs.emit(p.x, p.z, e.kind === 'core' ? 80 : 10, e.radius * 1.5, 3);
  map.restoreCircle(p.x, p.z, e.kind === 'core' ? 6 : 2.2);
  if (e.kind !== 'core' && Math.random() < (e.kind === 'wisp' ? 0.4 : 0.25)) life.dropHeart(p.x, p.z);
  if (e.kind === 'core') startHollow(p.x, p.z);
}

/** What the hearts of fire and ice give for good. */
const CITY_GIFT = { ember: 1.25, frost: 1.6 };
/** Landed hits fill both the Glimmerbuds' Bloom and the ultimate. */
function gain(a: number) { buds.charge(a); ult.gain(a * 0.55 * (cities.ice.saved ? CITY_GIFT.frost : 1)); }

/** Nearest foe within `r`: fills `foe` with its position. */
const foe = { x: 0, z: 0, d: 0 };
function nearestFoe(r: number) {
  foe.d = r;
  const see = (x: number, z: number) => { const d = Math.hypot(x - knight.pos.x, z - knight.pos.z); if (d < foe.d) { foe.d = d; foe.x = x; foe.z = z; } };
  for (const e of (cave ? cave.enemies : enemies).list) see(e.obj.position.x, e.obj.position.z);
  for (const b of guardiansHere()) if (b.engaged) see(b.pos.x, b.pos.z);
  if (!cave) colossus.marks((_, x, _y, z) => see(x, z));
  return foe.d < r;
}
/** Who can be struck at right now, and which of them Wren has marked. */
function pickTarget(dt: number) {
  const p = knight.pos;
  aim.begin(p.x, p.z);
  for (const e of (cave ? cave.enemies : enemies).list) { const q = e.obj.position; aim.add(e, q.x, q.y + (e.kind === 'core' ? 2 : e.kind === 'slime' ? 0.9 : 0.2), q.z, e.radius); }
  for (const b of guardiansHere()) if (b.engaged) aim.add(b, b.pos.x, b.pos.y + b.tall * 0.55, b.pos.z, 1.1);
  if (!cave) colossus.marks((ref, x, y, z, r) => aim.add(ref, x, y, z, r));
  if (cave instanceof CityZone) cave.marks((ref, x, y, z, r) => aim.add(ref, x, y, z, r, 1.6));
  const [dx, dz] = readMove();
  aim.update(dt, dx || dz ? Math.atan2(dx, dz) : cam.yaw + Math.PI, settings.assist);
  const m = aim.target;
  if (m && knight.blocking) { const a = Math.atan2(m.x - p.x, m.z - p.z) - knight.facing; knight.facing += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 12); } // the shield faces the threat
}
/** Wren squares up to whatever threatens her. */
function watchFoes() {
  const p = knight.wpose;
  if (!p) return;
  p.alert = nearestFoe(COMBAT.alertRange);
  sfx.tension += ((p.alert ? (guardiansHere().some((b) => b.engaged) || enemies.core ? 1 : 0.6) : 0) - sfx.tension) * 0.02;
  const a = Math.atan2(foe.x - knight.pos.x, foe.z - knight.pos.z) - knight.facing, off = Math.atan2(Math.sin(a), Math.cos(a));
  p.gaze = p.alert && Math.abs(off) < 2 ? off : null;
}

function doSlash() {
  // She turns on whoever she has marked and springs at them, so the blade arrives with her.
  const m = aim.target;
  if (m && knight.slashCd <= 0 && !knight.blocking && knight.dashTime <= 0) knight.facing = Math.atan2(m.x - knight.pos.x, m.z - knight.pos.z);
  const step = knight.slash();
  if (step) startTrail(step);
  if (step && m) {
    const gap = Math.hypot(m.x - knight.pos.x, m.z - knight.pos.z) - m.r - TARGET.reach;
    if (gap < 0.3) knight.lunge(0, 0);
    else if (gap < TARGET.lunge) { knight.lunge(gap, TARGET.lungeSpeed); if (gap > 1.6) { sfx.dash(); visuals.kick(0.16); if (!cave) fx.impact.billow(knight.pos.x, knight.pos.z, 5, 0.5, 0x9b8d7a, 0.6, 0.35); } }
  }
  if (step === 3) tutorial.did('combo');
}

/** The blade connects: sound, shake and damage land on the swing, not on the click. */
function doStrike(step: number) {
  const fin = step === 3; // combo finisher: wider, longer, 2 damage
  const air = step === 4; // jump attack: wide downward cleave
  const range = SLASH_RANGE * (fin ? 1.3 : air ? 1.15 : 1), half = SLASH_HALF * (fin ? 1.4 : air ? 1.5 : 1);
  sfx.slash();
  { const q = knight.pos, up = knight.pos.y + 1.05, f = knight.facing, ax = q.x + knight.dirX * 0.25, az = q.z + knight.dirZ * 0.25;
    if (fin) { fx.blade.arc(ax, up + 0.1, az, f, 3.5, 1.12, 1, 0xe0801c, 0xfff0c0, 0.5); fx.blade.arc(ax, up, az, f, 3.2, 0.3, -1, 0x2fa850, 0xfff0c0, 0.46, 0.05); }
    else if (air) fx.blade.arc(ax, up + 0.3, az, f, 3.4, 1.3, 1, 0xe0801c, 0xfff0c0, 0.46);
    else fx.blade.arc(ax, up, az, f, 3, step === 1 ? 0.5 : -0.6, step === 1 ? 1 : -1, 0x2fa850, 0xe9ffd0, 0.4); }
  if (fin || air) { sfx.heavy(); shake = Math.max(shake, 0.25); visuals.kick(0.35); fx.impact.shatter(knight.pos.x + knight.dirX * 1.9, knight.pos.z + knight.dirZ * 1.9, 1.5, 0xb6ff6a); }
  const p = knight.pos, f = knight.facing;
  if (cave) {
    if (zoneStrike(cave, p.x, p.z, f, range, half, fin ? 2 : 1, fin)) { gain(fin ? 0.22 : 0.12); hitStop = fin || air ? COMBAT.heavyStop : COMBAT.hitStop; }
    return;
  }
  map.restoreFan(p.x, p.z, f, range, half);
  if (strike(p.x, p.z, f, range, half, fin, false)) { if (fin || air) blast(p.x + knight.dirX * 2, 1, p.z + knight.dirZ * 2, 0.4); gain(fin ? 0.22 : 0.12); hitStop = fin || air ? COMBAT.heavyStop : COMBAT.hitStop; }
  const cut = shrine.slashVines(p.x, p.z, f, range, half);
  if (cut) { sfx.hit(); fx.hit(p.x + knight.dirX * 2, 0.8, p.z + knight.dirZ * 2, 0xd8b0ff, fin); puffs.emit(p.x + knight.dirX * 2, p.z + knight.dirZ * 2, 12, 1, 2); if (!shrine.vines.length) banner('The vines are gone!'); }
}

/** One blade (or bud) strike from x, z toward f against the overworld bosses and enemies. True if it hurt anything. */
function strike(x: number, z: number, f: number, range: number, half: number, fin: boolean, bud: boolean): boolean {
  let any = strikeGuardians(x, z, f, range, half, fin, bud);
  if (colossus.fighting) for (const h of colossus.slash(x, z, f, range, half, bud ? 0.5 : (fin ? 2 : 1) * purse.power * (byWave ? 0.45 : 1))) {
    any = true; if (!bud) sfx.hit();
    ui.number(h.x, h.y + 1.6, h.z, dmgText(fin, bud), fin || h.what === 'heart' ? 'crit' : ''); fx.hit(h.x - knight.dirX * 0.8, h.y, h.z - knight.dirZ * 0.8, h.what === 'heart' ? 0xff9aff : fin ? 0xffd36a : 0xfff1b0, fin || h.dead, -knight.dirX, -knight.dirZ);
    puffs.emit(h.x, h.z, 5, 0.9, 2);
  }
  const killed = slashNumbers(enemies, fin, () => enemies.slash(x, z, f, range, half, (fin ? 2 : 1) * purse.power), bud);
  if (killed.length) sfx.hit();
  killed.forEach(onKill);
  return any || hitAny;
}
/** The part of a blow that lands on the guardians of wherever she is. */
function strikeGuardians(x: number, z: number, f: number, range: number, half: number, fin: boolean, bud: boolean): boolean {
  let any = false;
  const smoke = cave ? cave.puffs : puffs;
  for (const b of guardiansHere()) {
    const h = b.slash(x, z, f, range, half, bud ? 0.5 : purse.power * (byWave ? 0.45 : 1));
    if (!h) continue;
    any = true;
    if (!bud) sfx.hit();
    const bp = b.pos, y = b.tall * 0.7;
    ui.number(bp.x, b.tall, bp.z, h === 'armor' ? (b === husk ? 'Deflected' : 'Resisted') : dmgText(fin, bud), h === 'armor' ? 'note' : fin ? 'crit' : '');
    if (h === 'armor') {
      fx.ring(bp.x, bp.z, 1.5, 0xffb070, 0.25);
      if (b === husk && !armorHint && !bud) { armorHint = true; banner('Thorns deflect your blade! Strike its back, or wait for it to miss.'); }
      continue;
    }
    fx.hit(bp.x - knight.dirX * 0.7, y, bp.z - knight.dirZ * 0.7, fin ? 0xffd36a : 0xfff1b0, fin, -knight.dirX, -knight.dirZ);
    smoke.emit(bp.x, bp.z, 7, 0.9, 2.2);
    if (h === 'kill') {
      kills++; prog.add('kills'); prog.gain(XP.boss); prog.earn('giant'); if (!cave) prog.best('guardians', bosses.filter((q) => !q.alive).length); if (hurtless) prog.earn('clean'); saveT = 99;
      loot(bp.x, bp.z, 8);
      visuals.kick(0.9); fx.impact.shatter(bp.x, bp.z, 4, 0xb040ff);
      sfx.chain(3); sfx.roar(); shake = 0.8; hitStop = 0.12; slowT = COMBAT.killSlowTime;
      blast(bp.x, 1.6, bp.z, 1, true); fx.blade.glow(bp.x, 0, bp.z, 11, 0xb07a30, 1.2);
      for (let i = 0; i < 3; i++) fx.blade.arc(bp.x - knight.dirX * 1.6, 1.5, bp.z - knight.dirZ * 1.6, knight.facing, 5.4, -1.1 + i * 1.05, i % 2 ? -1 : 1, 0xe09a34, 0xfff0c0, 0.7, i * 0.09);
      smoke.emit(bp.x, bp.z, 70, 3, 5);
      if (!cave) map.restoreCircle(bp.x, bp.z, 13);
      fx.ring(bp.x, bp.z, 10, 0xb6ff8a, 1);
      if (!cave) for (let i = 0; i < 3; i++) life.dropHeart(bp.x + (Math.random() - 0.5) * 3, bp.z + (Math.random() - 0.5) * 3);
      banner(`${b.name} falls!`);
      if (cave instanceof CityZone) { cave.state.guarded = false; objEl.textContent = cave.objective(); prog.earn(({ fire: 'forge', ice: 'rime', old: 'scrap', mere: '' })[cave.id]); for (const q of cave.enemies.list) q.hp = Math.min(q.hp, 1); if (cave.state.saved) cityWon(cave, 4200); }
    }
  }
  return any;
}
/** A blow inside a zone: its foes, then whatever else there can be broken. True if it hurt anything. */
function zoneStrike(z: Zone, x: number, zz: number, f: number, range: number, half: number, dmg: number, fin: boolean) {
  const killed = slashNumbers(z.enemies, fin, () => z.enemies.slash(x, zz, f, range, half, dmg * purse.power));
  let any = hitAny;
  if (strikeGuardians(x, zz, f, range, half, fin, false)) any = true;
  for (const e of killed) {
    const p = e.obj.position;
    kills++; prog.add('kills'); prog.gain(XP.zone); sfx.kill(); loot(p.x, p.z, e.maxHp > 2 ? 4 : 1); z.puffs.emit(p.x, p.z, 12, e.radius * 1.5, 3);
    if (z instanceof CityZone && knight.hearts < knight.maxHearts && Math.random() < 0.3) { knight.hearts++; sfx.heart(); ui.number(p.x, 2.2, p.z, `+${HP_PER_HEART}`, 'heal'); } // no hearts lie about in the cities: some foes give one up
  }
  if (z instanceof CityZone) for (const n of z.smash(x, zz, f, range, half, fin ? 2 : 1)) {
    any = true; sfx.hit(); z.puffs.emit(n.x, n.z, 6, 0.8, 2); fx.hit(n.x, n.y, n.z, fin ? 0xffd36a : 0xfff1b0, fin); ui.number(n.x, 2.6, n.z, dmgText(fin, false), fin ? 'crit' : '');
    if (n.done >= 0) { shake = Math.max(shake, 0.5); z.puffs.emit(n.x, n.z, 40, 1.8, 4); blast(n.x, 1, n.z, 0.7); loot(n.x, n.z, 4); undoSeal(z, n.done); }
  }
  return any;
}
const dmgText = (fin: boolean, bud: boolean) => `${bud ? Math.round(dmgRoll(false) * 0.35) : dmgRoll(fin)}`;

/** Runs a slash against `list` and floats a damage number over every enemy it hurt. */
let hitAny = false;
function slashNumbers(list: Enemies, fin: boolean, run: () => Enemy[], bud = false) {
  const before = new Map(list.list.map((e) => [e, e.hp] as const));
  const killed = run();
  hitAny = false;
  for (const [e, hp0] of before) {
    const lost = hp0 - (killed.includes(e) ? 0 : e.hp);
    if (lost > 0) { hitAny = true; fx.hit(e.obj.position.x, 0.6 + e.radius * 0.8, e.obj.position.z, bud ? 0xb6ff8a : fin ? 0xffd36a : 0xfff1b0, fin || killed.includes(e), knight.dirX, knight.dirZ); ui.number(e.obj.position.x, 1.4 + e.radius, e.obj.position.z, bud ? dmgText(false, true) : `${dmgRoll(fin) * Math.min(lost, 2)}`, fin ? 'crit' : bud ? 'bud' : ''); }
  }
  return killed;
}
const dmgRoll = (fin: boolean) => Math.round(((fin ? 260 : 120) + Math.random() * (fin ? 90 : 50)) * purse.might);

/** Landing after a jump attack: a shockwave that hits everything close around Wren. */
function doSlam() {
  const p = knight.pos;
  sfx.heavy(); shake = Math.max(shake, 0.35);
  visuals.kick(0.4); fx.impact.shatter(p.x, p.z, 2.3, 0xb6ff6a); fx.blade.glow(p.x, p.y, p.z, 5, 0x3f9a40, 0.5); blast(p.x, 0.3, p.z, 0.55);
  for (let i = 0; i < 2; i++) fx.blade.arc(p.x, p.y + 0.35, p.z, knight.facing + i * Math.PI, 3, 0, 1, 0x3fbf62, 0xe9ffd0, 0.5);
  if (cave) {
    if (zoneStrike(cave, p.x, p.z, knight.facing, 2.4, Math.PI, 1, true)) gain(0.15);
    cave.puffs.emit(p.x, p.z, 18, 1.6, 2);
    return;
  }
  fx.ring(p.x, p.z, 2.6, 0xd8ffb0, 0.35);
  puffs.emit(p.x, p.z, 18, 1.6, 2);
  map.restoreCircle(p.x, p.z, 2.2);
  if (strike(p.x, p.z, knight.facing, 2.4, Math.PI, true, false)) gain(0.15);
}

/** F. Tap for one crescent, hold for three; pressing early in a swing is remembered. */
let waveWant: 'no' | 'hold' | 'tap' = 'no';
function throwWave() {
  aimAssist(WAVE.seekRange, 1.35);
  const heavy = wave.release(knight.waveCut());
  tutorial.did('wave');
  startTrail(1);
  sfx.slash();
  if (heavy) { sfx.heavy(); visuals.kick(0.3); }
  sfx.wave();
  shake = Math.max(shake, heavy ? 0.3 : 0.12);
}
/** Turns Wren toward the nearest foe within `r` and `arc` of where the camera looks, else along the view. */
function aimAssist(r: number, arc: number) {
  const view = cam.yaw + Math.PI;
  let to = view;
  if (aim.locked && aim.target) to = Math.atan2(aim.target.x - knight.pos.x, aim.target.z - knight.pos.z);
  else if (settings.assist && nearestFoe(r)) { const a = Math.atan2(foe.x - knight.pos.x, foe.z - knight.pos.z); if (Math.abs(Math.atan2(Math.sin(a - view), Math.cos(a - view))) < arc) to = a; }
  knight.facing = to;
}
const waveHooks: WaveHooks = {
  ground: (x, z) => (cave ? cave.height?.(x, z) ?? 0 : groundY(x, z)),
  seek(x, z, f, r) {
    let best = r, at: number | null = null;
    const see = (tx: number, tz: number) => { const d = Math.hypot(tx - x, tz - z), a = Math.atan2(tx - x, tz - z); if (d > 1 && d < best && Math.abs(Math.atan2(Math.sin(a - f), Math.cos(a - f))) < 0.9) { best = d; at = a; } };
    for (const e of (cave ? cave.enemies : enemies).list) see(e.obj.position.x, e.obj.position.z);
    for (const b of guardiansHere()) if (b.alive) see(b.pos.x, b.pos.z);
    return at;
  },
  strike(x, z, f, range, half, power) {
    const fin = power >= 1;
    if (cave) {
      if (zoneStrike(cave, x, z, f, range, half, fin ? 2 : 1, fin)) gain(0.05);
      return;
    }
    fx.impact.billow(x, z, fin ? 2 : 1, 0.6, 0x9a927c, 0.5, 0.22);
    map.restoreCircle(x, z, 0.9 + 0.6 * power);
    byWave = true;
    if (strike(x, z, f, range, half, fin, false)) gain(0.05);
    byWave = false;
    if (shrine.slashVines(x, z, f, range, half)) { sfx.hit(); if (!shrine.vines.length) banner('The vines are gone!'); }
  },
};
/** True while a crescent is dealing damage: it passes through a guardian several times, so each pass counts for less. */
let byWave = false;

/** Charge aura and flying crescents; call after knight.update so the aura sits on this frame's blade. */
function tickWave(dt: number) {
  if (waveWant !== 'no' && wave.ready && knight.canCharge) {
    wave.start();
    if (waveWant === 'tap') { waveWant = 'no'; throwWave(); } else sfx.orb();
  }
  if (wave.held && (knight.falling > 0 || knight.dashTime > 0 || knight.blocking)) { wave.cancel(); waveWant = 'no'; }
  if (wave.held) { const m = aim.locked ? aim.target : null, to = m ? Math.atan2(m.x - knight.pos.x, m.z - knight.pos.z) : cam.yaw + Math.PI; knight.facing += Math.atan2(Math.sin(to - knight.facing), Math.cos(to - knight.facing)) * Math.min(1, dt * 12); }
  knight.charging = wave.held ? Math.max(0.01, wave.charge) : 0;
  if (wave.justFull) { sfx.heart(); fx.ring(knight.pos.x, knight.pos.z, 1.5, 0x9a7a3a, 0.3); }
  const p = knight.pos;
  wave.update(dt, knight.bladePoint(waveTip), p.x, p.y, p.z, knight.facing, waveHooks);
}
function waveKey(down: boolean) {
  if (down) { if (state === 'play' && !fading && wave.cd < 0.35) waveWant = 'hold'; return; }
  if (wave.held) { waveWant = 'no'; if (state === 'play') throwWave(); else wave.cancel(); }
  else if (waveWant === 'hold') waveWant = 'tap';
}

const bag = () => { $('shards').textContent = `${purse.shards}`; $('tonics').textContent = `${purse.tonics}/${MAX_TONICS}`; };
/** Oren's wares, applied the moment they change hands. */
function bought(w: Ware) {
  bag(); prog.earn('trade'); saveT = 99;
  sfx.heart(); sfx.chain(1);
  if (w.id === 'ember') ult.energy = 1;
  else if (w.id === 'boots') knight.swift = purse.stride;
  else if (w.id === 'charm') { knight.maxHearts++; knight.hearts = knight.maxHearts; }
  else if (w.id === 'sketch') world.wakeAll();
  $('shopSay').textContent = tr({ tonic: 'Bitter going down, sweet after.', ember: 'Careful. It wants to be used.', sketch: 'I walked every line of it myself.', boots: 'They belonged to no one slow.', charm: 'It will beat along with yours.', whet: 'Now let the Blight feel the sun.' }[w.id]!);
}
function openShop() {
  if (state !== 'play') return;
  state = 'shop'; knight.block(false); knight.moving = false; keys.clear();
  if (locked()) document.exitPointerLock();
  talk(null); promptEl.textContent = '';
  $('shopSay').textContent = tr(purse.shards ? 'Shards of the Blight? I can turn those into something kinder.' : 'Fell the Blight and bring me the shards it leaves behind.');
  knight.obj.visible = false; $('hud').style.opacity = '0';
  shop.show();
}
function closeShop() { if (state !== 'shop') return; shop.hide(); shop.onPick(-1); knight.obj.visible = true; $('hud').style.opacity = ''; state = 'play'; lockMouse(); }
/** Shards left by something slain. */
function loot(x: number, z: number, n: number) { purse.shards += n; fx.blade.drop(x, fx.impact.ground(x, z), z, n); ui.number(x, 1.2, z, `+${n} shard${n > 1 ? 's' : ''}`, 'shard'); }
function drinkTonic() {
  if (!purse.tonics) { ui.number(knight.pos.x, 2.4, knight.pos.z, 'No tonics', 'note'); return; }
  if (knight.hearts >= knight.maxHearts) { ui.number(knight.pos.x, 2.4, knight.pos.z, 'Already full', 'note'); return; }
  purse.tonics--;
  const n = Math.min(2, knight.maxHearts - knight.hearts);
  knight.hearts += n; sfx.heart();
  ui.number(knight.pos.x, 2.2, knight.pos.z, `+${n * HP_PER_HEART}`, 'heal');
  (cave ? cave.sparkles : sparkles).emit(knight.pos.x, knight.pos.z, 18, 0.9, 3);
}

/** A guardian's entrance: the fight holds its breath while it wakes. */
const seen = new Set<Boss>();
function startBossIntro(b: Boss) {
  if (state !== 'play') return;
  seen.add(b); hurtless = true;
  wave.cancel(); knight.charging = 0; knight.block(false); knight.moving = false;
  state = 'boss';
  $('hud').style.opacity = '0';
  const p = b.pos, haz = (cave ? cave.enemies : enemies).haz, smoke = cave ? cave.puffs : puffs, keeper = b instanceof Keeper ? b : null;
  bossIntro.start(b, Math.atan2(knight.pos.x - p.x, knight.pos.z - p.z), {
    cue(c) {
      if (c === 'beat') sfx.thump();
      else if (c === 'stir') { sfx.rumble(); shake = 0.3; if (!keeper) for (let i = 0; i < 6; i++) { const a = b.facing + Math.PI + (i - 2.5) * 0.55; haz.erupt(p.x + Math.sin(a) * 2.8, p.z + Math.cos(a) * 2.8, 0.6, 4, 1.2); } /* behind it, clear of the lens */ smoke.emit(p.x, p.z, 24, 3, 2); }
      else if (c === 'land') { sfx.ultImpact(); shake = 1.1; hitStop = 0.08; fx.impact.shatter(p.x, p.z, 6, 0x58d0c0); fx.blade.glow(p.x, 0, p.z, 10, 0x2a8a80, 0.9); visuals.kick(0.8); blast(p.x, 0.5, p.z, 1); smoke.emit(p.x, p.z, 40, 5, 3); haz.wave(p.x, p.z, 10, () => {}); }
      else if (c === 'slam') thud(p.x + Math.sin(b.facing) * 2, p.z + Math.cos(b.facing) * 2, true);
      else { sfx.roar(); shake = 1; hitStop = 0.1; visuals.kick(1); blast(p.x, 2.4, p.z, 1, true); fx.blade.glow(p.x, 0, p.z, 12, keeper ? keeper.tone[0] : 0x7a30c0, 1.2); haz.wave(p.x, p.z, 14, () => {}); smoke.emit(p.x, p.z, 30, 3, 3); }
    },
    done() {
      state = 'play'; $('hud').style.opacity = '';
      knight.invuln = Math.max(knight.invuln, 1);
      cam.yaw = Math.atan2(knight.pos.x - p.x, knight.pos.z - p.z); cam.pitch = 0.25; knight.facing = cam.yaw + Math.PI;
    },
  });
}

/** R: Verdant Judgment. Enemies hang in time while it plays; Wren can't be hurt. */
function doUlt() {
  if (state !== 'play' || fading) return;
  if (!ult.ready) { ui.number(knight.pos.x, 2.4, knight.pos.z, `Judgment ${Math.floor(ult.energy * 100)}%`, 'note'); return; }
  if (knight.airborne || knight.falling > 0 || knight.dashTime > 0) return;
  if (aim.target) knight.facing = Math.atan2(aim.target.x - knight.pos.x, aim.target.z - knight.pos.z);
  wave.cancel(); knight.charging = 0; knight.block(false); keys.clear();
  Object.assign(knight, { slashT: 0, slashCd: 0, combo: 0, kbx: 0, kbz: 0, moving: false });
  state = 'ult'; prog.earn('ult');
  $('hud').style.opacity = '0';
  const bits = cave ? cave.sparkles : sparkles, smoke = cave ? cave.puffs : puffs, p = knight.pos;
  ult.start(cave ? cave.scene : scene, knight, camera, [swordTrail.mesh], cave ? cave.ceiling : 99, {
    cue(c) {
      if (c === 'draw') sfx.ultDraw();
      else if (c === 'whirl') { sfx.ultWhirl(); swordTrail.peak = 1; }
      else if (c === 'leap') { sfx.ultLeap(); smoke.emit(p.x, p.z, 14, 1.5, 2); }
      else if (c === 'dive') sfx.ultDive();
      else {
        sfx.ultImpact(); shake = 1.2; hitStop = 0.16; visuals.kick(1); blast(p.x + knight.dirX * 3, 0.8, p.z + knight.dirZ * 3, 1, true); fx.blade.glow(p.x + knight.dirX * 3, p.y, p.z + knight.dirZ * 3, 15, 0x3fae4c, 1.5);
        for (let i = 0; i < 4; i++) fx.impact.shatter(p.x + knight.dirX * (1.2 + i * 1.9), p.z + knight.dirZ * (1.2 + i * 1.9), 2 + i * 0.5, 0x9aff5a);
        const fl = $('ultFlash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
        bits.emit(p.x, p.z, 40, 9, 6); fx.impact.billow(p.x + knight.dirX * 3, p.z + knight.dirZ * 3, 26, 3.4, 0x8d8468, 1.6, 0.55);
        if (!cave) { fx.ring(p.x, p.z, ULT_RANGE + 3, 0x6fc85a, 0.9); map.wave(p.x, p.z, ULT_RANGE + 2, 22); }
      }
    },
    blow(x, z, i) {
      shake = Math.max(shake, 0.4);
      { const gold = i % 2 > 0, side = i % 2 ? 1 : -1; fx.blade.arc(x - knight.dirX * 2.4, knight.pos.y + 1.5, z - knight.dirZ * 2.4, knight.facing + side * 0.25, 7.4 + i * 0.7, side * (0.35 + i * 0.22), side as 1 | -1, gold ? 0xe09a34 : 0x3fbf62, 0xfff0c0, 0.62); if (i > 0) fx.impact.spray(x, 1, z, 0, 0, 18, 13, 0xffb050); }
      if (cave) {
        zoneStrike(cave, x, z, knight.facing, ULT_RANGE, Math.PI, 2, true);
        return;
      }
      strike(x, z, knight.facing, ULT_RANGE, Math.PI, true, false);
      shrine.slashVines(x, z, knight.facing, ULT_RANGE, Math.PI);
    },
    done: () => endUlt(),
  });
}
function endUlt() {
  ult.stop();
  knight.ultT = -1;
  knight.invuln = Math.max(knight.invuln, 1);
  if (state === 'ult') { state = 'play'; $('hud').style.opacity = ''; cam.yaw = knight.facing + Math.PI; cam.pitch = 0.3; }
  camera.fov = 60; camera.updateProjectionMatrix();
}

function commandBuds() {
  if (state !== 'play' || cave || fading) return;
  if (!buds.ready) { if (buds.count) ui.number(knight.pos.x, 2.4, knight.pos.z, 'Bloom not full', 'note'); return; }
  buds.command();
  sfx.beacon();
  fx.ring(knight.pos.x, knight.pos.z, 4, 0xffd36a, 0.5);
  sparkles.emit(knight.pos.x, knight.pos.z, 30, 2, 3);
  banner('Glimmerbuds, go!');
}
const budT: BudTarget = { x: 0, z: 0, r: 0 };
/** Nearest Blight within 14 m of a bud (reused object: no per-frame allocation). */
function budTarget(x: number, z: number): BudTarget | null {
  let best = 14 * 14, found = false;
  const consider = (tx: number, tz: number, r: number) => {
    const d = (tx - x) ** 2 + (tz - z) ** 2;
    if (d < best) { best = d; budT.x = tx; budT.z = tz; budT.r = r; found = true; }
  };
  for (const e of enemies.list) if (e.hp > 0) consider(e.obj.position.x, e.obj.position.z, e.radius);
  for (const b of bosses) if (b.engaged) consider(b.pos.x, b.pos.z, 1.5);
  return found ? budT : null;
}
const budHit = (x: number, z: number, a: number) => { strike(x, z, a, 1.6, 0.7, false, true); };

/** More of the forest restored, more Glimmerbuds: one to start, one per 1.5% healed, up to 12. */
function growBuds() {
  if (time < 3 || budBase < 0) budBase = Math.max(budBase, map.percent); // the start clearing blooms in first
  const want = Math.min(12, 1 + Math.floor((map.percent - budBase) * 66));
  while (buds.count < want) {
    const a = knight.facing + Math.PI + (Math.random() - 0.5) * 2, x = knight.pos.x + Math.sin(a) * 2, z = knight.pos.z + Math.cos(a) * 2;
    if (!buds.add(x, z)) break;
    sparkles.emit(x, z, 14, 0.5, 2.2);
    sfx.heart();
    if (!budHint && buds.count === 2) { budHint = true; banner('Glimmerbuds follow you! Hits fill Bloom: press Q'); }
  }
}

function doDash() {
  const [dx, dz] = readMove();
  const back = keys.has('KeyS') || keys.has('ArrowDown') || Math.hypot(dx, dz) < 0.01;
  if (!knight.dash(dx, dz, back)) return;
  tutorial.did('roll');
  sfx.dash();
}

function blockers(b: Beacon): string | null {
  const g0 = GUARD[b.zone as 'north'];
  if (g0?.alive) return `Defeat the ${g0.name}`;
  if (b.zone === 'west' && shrine.vines.length) return `Cut the blight vines (${shrine.vines.length} left)`;
  const g = enemies.count(b.zone);
  return g ? `Defeat the guardians (${g} left)` : null;
}

function tryAwaken(pressed: boolean) {
  for (const b of shrine.beacons) {
    if (b.awake) continue;
    const d = Math.hypot(knight.pos.x - b.x, knight.pos.z - b.z);
    if (d > 5 || blockers(b)) continue;
    if (!pressed && d > 3.4) continue;
    b.awake = true;
    for (let i = 0; i < 3; i++) life.bunny(b.x + (Math.random() - 0.5) * 6, b.z + (Math.random() - 0.5) * 6);
    const n = shrine.awakeCount;
    knight.facing = Math.atan2(b.x - knight.pos.x, b.z - knight.pos.z);
    roll(beaconScene(b, knight.pos, { west: 'In the grey wood, something green.', north: 'The heights remember the light.', east: 'The river runs toward it.' }[b.zone], {
      draw() { sfx.orb(); sparkles.emit(b.x, b.z, 26, 3.4, 2.2); },
      light() { shrine.awaken(b); sfx.beacon(); sfx.ultImpact(); shake = 0.7; visuals.kick(0.9); blast(b.x, 5.6, b.z, 1); fx.ring(b.x, b.z, 9, 0x9ff0ff, 0.9); fx.blade.glow(b.x, 0, b.z, 16, 0x3a9ab0, 1.6); sparkles.emit(b.x, b.z, 90, 3, 8); },
      heal() { map.wave(b.x, b.z, 23, 9); fx.ring(b.x, b.z, 23, 0x9fe0a0, 2.6); },
    }, () => {
      banner(`Beacon awakened ${n}/3`);
      prog.earn('light1'); if (n === 3) prog.earn('light3'); prog.gain(XP.beacon); autosave();
      if (n === 3) { shrine.openGate(); window.setTimeout(wakeCore, 1400); }
    }));
    return;
  }
}

function startFinale() {
  if (ult.active) { endUlt(); $('hud').style.opacity = ''; }
  state = 'finale';
  finaleT = 0.2;
  slowT = 0;
  for (const e of [...enemies.list]) puffs.emit(e.obj.position.x, e.obj.position.z, 10, 1, 3);
  enemies.clear();
  for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, r = 12 + Math.random() * 6; life.bunny(Math.cos(a) * r, Math.sin(a) * r); }
  { const c = knight.pos; blast(c.x, 1.5, c.z, 1, true); }
  shake = 1;
  roll(bloomScene({
    stir() { sfx.rumble(); },
    bloom() { shrine.bloomTree(); sfx.beacon(); shake = 0.5; fx.blade.glow(0, 0, 0, 26, 0x6a9a3a, 3); for (let i = 0; i < 6; i++) { const a = i * 1.05; sparkles.emit(Math.cos(a) * 7, Math.sin(a) * 7, 22, 5, 9); } },
    heal() { map.wave(0, 0, 84, 22); map.wave(0, 0, 300, 75); fx.ring(0, 0, 60, 0xd8ffc0, 3.4); sfx.chain(3); visuals.kick(0.5); },
  }, () => {}));
}

// ---- Verdant Reach: regions, Seedstones, viewpoints and the world map ----
let cardTimer = 0, tagTimer = 0;
function regionCard(r: Pick<Region, 'name' | 'sub'> | null, first = true) {
  clearTimeout(cardTimer); clearTimeout(tagTimer);
  $('regionCard').classList.remove('show'); $('regionTag').classList.remove('show');
  if (!r) return;
  if (first) {
    $('rcName').textContent = tr(r.name); $('rcSub').textContent = tr(r.sub);
    $('regionCard').classList.add('show');
    cardTimer = window.setTimeout(() => $('regionCard').classList.remove('show'), WORLD.cardTime * 1000);
    sfx.chain(0);
  } else {
    $('regionTag').textContent = tr(r.name);
    $('regionTag').classList.add('show');
    tagTimer = window.setTimeout(() => $('regionTag').classList.remove('show'), WORLD.tagTime * 1000);
  }
}

function tickWorld() {
  const ev = world.tick(knight.pos.x, knight.pos.z);
  if (world.current) visuals.air.region = world.current;
  if (ev.region) { regionCard(ev.region, ev.first); if (ev.first) { prog.best('regions', world.visited.size); if (world.visited.size > 1) prog.gain(XP.region); saveT = 99; } }
  if (ev.woke) wakeFx(ev.woke);
}

function wakeFx(s: Seedstone) {
  sfx.beacon(); shake = 0.25;
  fx.ring(s.x, s.z, 6, 0x7ff6e6, 0.8);
  sparkles.emit(s.x, s.z, 40, 1.5, 4);
  banner('Seedstone awakened! Travel here from the map (M)');
}

function openMap() {
  if (state !== 'play') return;
  state = 'map';
  knight.block(false); keys.clear();
  if (locked()) document.exitPointerLock();
  if (cave instanceof CityZone) {
    const z = cave;
    cityMap.show({ city: z.city, chart: chartOf(z), size: z.bounds[2], marks: z.markers(), px: knight.pos.x, pz: knight.pos.z, facing: knight.facing, goal: z.objective() });
    sfx.orb(); return;
  }
  openWorld();
}
/** A city's chart, drawn the first time it is wanted; null until its pillar has been touched. */
function chartOf(z: CityZone) {
  if (!z.state.mapped) return null;
  if (!z.chart) { const hero = knight.obj.visible; knight.obj.visible = aim.sprite.visible = false; z.chart = drawCity(renderer, z.scene, z.bounds[2], z.city.light[1], z.id === 'old' ? z.plan.solids.flatMap((b) => ('w' in b && b.w > 4 && !b.yaw ? [{ x: b.x * S, z: b.z * S, w: b.w * S, d: b.d * S }] : [])) : []); knight.obj.visible = hero; }
  return z.chart;
}
function openWorld() {
  const at = cave ? exitSpot(cave.id) : { x: knight.pos.x, z: knight.pos.z, facing: knight.facing };
  worldMap.open({
    px: at.x, pz: at.z, facing: at.facing,
    markers: overworldMarks([]),
    stones: world.stones, views: world.views, revealed: world.revealed,
    goal: shrine.awakeCount < 3 ? { text: `Awaken the Ancient Beacons (${shrine.awakeCount}/3)`, at: shrine.beacons.filter((b) => !b.awake) } : { text: 'Destroy the Blight Core at the Ancient Tree', at: [{ x: 0, z: 0 }] },
    blocked: cave ? 'Step back out into the open world to travel.' : null,
    enter: (to) => (beenTo(to) ? () => { closeMap(); toPlace(DOORS.findIndex((d) => d.to === to)); } : null), saved: (to) => to !== 'village' && cities[to].saved,
    travel: (s) => {
      closeMap();
      const a = world.arrival(s);
      fadeTo(() => { placeKnight(a.x, a.z, a.facing); sfx.beacon(); }, WORLD.travelFade);
    },
  });
  sfx.orb();
}
function closeMap() {
  if (state !== 'map') return;
  worldMap.close(); cityMap.hide();
  state = 'play';
  lockMouse();
}
$('wmClose').addEventListener('click', closeMap);
addEventListener('resize', () => worldMap.resize());

let vista: Viewpoint | null = null, vistaT = 0;
function startVista(v: Viewpoint) {
  vista = v; vistaT = 0;
  state = 'vista';
  knight.block(false); keys.clear();
  $('hud').style.opacity = '0';
  for (const id of v.reveals) world.revealed.add(id);
  v.used = true;
  sfx.chain(2);
}
function endVista() {
  if (state !== 'vista' || !vista) return;
  state = 'play';
  $('hud').style.opacity = '';
  cam.yaw = vista.yaw1 + Math.PI; // stay looking the way the sweep ended
  vista = null;
  banner('The lands below are marked on your map (M)');
}

function prompt(): string {
  const p = knight.pos;
  { const c = wild.nearChest(p.x, p.z); if (c) return wild.locked(c) ? 'Sealed until the camp is cleared' : 'Press E to open the chest'; }
  if (nearMouth()) return 'Press E to enter Rootbound Hollow';
  { const i = nearGate(); if (i >= 0) return `Press E to enter ${DOORS[i].name}`; }
  { const v = world.nearView(p.x, p.z); if (v) return `Press E to take in the view from ${v.name}`; }
  for (const b of shrine.beacons) {
    if (b.awake || Math.hypot(p.x - b.x, p.z - b.z) > 7) continue;
    return blockers(b) ?? 'Press E to awaken the beacon';
  }
  if (!shrine.plateDone && Math.hypot(p.x - shrine.block.position.x * S, p.z - shrine.block.position.z * S) < 4) return 'Push the stone block onto the glowing plate';
  if (!map.bridgeOpen && p.x > 9 * S && p.x < GAP.x1 * S && Math.abs(p.z) < 6) return 'The bridge is down. Find a way to raise it.';
  return '';
}

function readMove(): [number, number] {
  let dx = 0, dz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dz += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  // Camera-relative: W = away from the camera, D = camera's right.
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  const fwd = -dz, right = dx;
  cam.fwdHeld = fwd > 0;
  return [-s * fwd + c * right, -c * fwd - s * right];
}

/** A hit from an enemy of `list`: hurt, block or parry, with the matching feedback. */
// ---- zones: the cave is its own scene, swapped in behind a fade so the overworld never draws it ----
const near = (p: { x: number; z: number }, r = 3.2) => !cave && Math.hypot(knight.pos.x - p.x, knight.pos.z - p.z) < r;
const nearMouth = () => near(CAVE_MOUTH, 4.8);
const nearGate = () => DOORS.findIndex((d) => near(d, PORTAL.reach));

function interact() {
  if (fading) return;
  if (cave) {
    const a = cave.interact(knight.pos);
    if (!a) return;
    if (a.exit) { fadeTo(leaveZone); return; }
    if (a.seal !== undefined) { undoSeal(cave as CityZone, a.seal); return; }
    if (a.shop) { sfx.chain(1); openShop(); return; }
    if (a.maxHeart) { knight.maxHearts++; caveSeed = true; shake = 0.3; prog.earn('seed'); saveT = 99; }
    if (a.heal) knight.hearts = knight.maxHearts;
    if (a.sound === 'beacon') sfx.beacon(); else if (a.sound === 'heart') sfx.heart(); else if (a.sound === 'chime') sfx.chain(1);
    if (a.banner) banner(a.banner);
    if (a.heal && !a.maxHeart) ui.number(knight.pos.x, 2.2, knight.pos.z, 'Full HP', 'heal');
    talk(a.talk ?? null);
    objEl.textContent = cave.objective();
    return;
  }
  if (openChest()) return;
  else if (nearMouth()) fadeTo(enterCave);
  else if (nearGate() >= 0) toPlace(nearGate());
  else if (world.nearView(knight.pos.x, knight.pos.z)) startVista(world.nearView(knight.pos.x, knight.pos.z)!);
  else tryAwaken(true);
}

/** Monsters of each woken camp; the camp is cleared when none are left. */
const camped = new Map<Camp, Enemy[]>();
function tickWild(dt: number) {
  wild.update(dt, time, knight.pos.x, knight.pos.z);
  const c = wild.tick(knight.pos.x, knight.pos.z);
  if (c) {
    const from = enemies.list.length;
    for (let i = 0; i < c.n + c.spitters; i++) { const a = (i / (c.n + c.spitters)) * 6.283, r = 4.4 + (i % 2) * 2.2; enemies.spawn(i < c.n ? 'slime' : 'wisp', c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 'camp'); }
    camped.set(c, enemies.list.slice(from));
  }
  for (const [k, list] of camped) if (k.state === 'awake' && !list.some((e) => enemies.list.includes(e))) {
    k.state = 'cleared'; camped.delete(k); prog.add('camps'); prog.gain(XP.camp); saveT = 99;
    sfx.chain(1); banner('Camp cleared'); fx.ring(k.x, k.z, 7, 0x9fd88a, 0.9);
  }
}
function openChest() {
  const c = wild.nearChest(knight.pos.x, knight.pos.z);
  if (!c || wild.locked(c)) return false;
  c.open = true; sfx.heart(); sfx.chain(1); prog.add('chests'); prog.gain(XP.chest); saveT = 99;
  sparkles.emit(c.x, c.z, 24, 0.8, 3.5, groundY(c.x, c.z) + 0.6);
  loot(c.x, c.z, c.shards);
  if (c.tonic && purse.tonics < MAX_TONICS) { purse.tonics++; ui.number(c.x, 2.1, c.z, '+1 tonic', 'heal'); }
  return true;
}

/** One of a city's three seals comes undone; the last wakes the heart of the place. */
function undoSeal(z: CityZone, i: number) {
  const q = z.plan.seals[i], c = z.city, last = z.finish(i), n = z.state.done, x = q.x * S, zz = q.z * S, tone = c.light[1];
  if (c.seal === 'bell') sfx.bell(n); else { sfx.beacon(); if (c.seal === 'furnace') sfx.rumble(); }
  shake = Math.max(shake, 0.25); fx.ring(x, zz, 4.5, tone, 0.9); z.sparkles.emit(x, zz, 26, 2.4, 4); gain(0.4);
  objEl.textContent = z.objective(); prog.gain(XP.seal); saveT = 99;
  if (!last && z.state.done === 3) { banner(c.keeper!.wakes); sfx.rumble(); shake = 0.5; return; }
  if (!last) { banner(c.step.replace('#', `${n}`)); return; }
  cityWon(z, 900);
}
/** A city is free: its gift, then its heart wakes `wait` ms later, a breath after the blow or the bell. */
function cityWon(z: CityZone, wait: number) {
  const c = z.city, tone = c.light[1];
  if (c.id === 'old' || c.id === 'mere') knight.maxHearts++;
  if (c.id === 'fire') purse.ember = CITY_GIFT.ember;
  prog.gain(XP.city); prog.earn('city1'); prog.best('cities', CITY_LIST.filter((q) => cities[q.id].saved).length);
  knight.hearts = knight.maxHearts; loot(knight.pos.x, knight.pos.z, 10);
  for (const e of [...z.enemies.list]) z.puffs.emit(e.obj.position.x, e.obj.position.z, 14, 1, 3);
  z.enemies.clear();
  const h = z.plan.heart;
  window.setTimeout(() => {
    if (cave !== z || state !== 'play') { banner(c.won); return; }
    roll(heartScene({ x: h.x * S, z: h.z * S }, h.y * S, c.line, {
      stir() { sfx.rumble(); sfx.orb(); shake = 0.5; },
      wake() { sfx.beacon(); sfx.ultImpact(); shake = 0.8; blast(h.x * S, h.y * S, h.z * S, 1); fx.ring(h.x * S, h.z * S, 26, tone, 2); fx.blade.glow(h.x * S, 0.4, h.z * S, 22, tone, 2); },
    }, () => { banner(c.won); talk({ who: c.voice, text: c.says }); }));
  }, wait);
}

let talkT = 0;
function talk(t: { who: string; text: string } | null) {
  show('talk', !!t);
  if (!t) return;
  $('talkWho').textContent = tr(t.who);
  $('talkText').textContent = tr(t.text);
  talkT = 7;
}

/** Fade to black, run the swap (scene build / dispose happens unseen), fade back in. */
function fadeTo(swap: () => void, ms = 380) {
  fading = true;
  knight.block(false);
  $('fade').classList.add('on');
  window.setTimeout(() => {
    swap();
    renderer.compile(cave ? cave.scene : scene, camera); // shaders ready before the first visible frame
    $('fade').classList.remove('on');
    window.setTimeout(() => { fading = false; }, 200);
  }, ms);
}

function placeKnight(x: number, z: number, facing: number) {
  const gy = cave ? 0 : groundY(x, z);
  knight.pos.set(x, gy, z); knight.gy = gy;
  knight.lastSafe.set(x, gy, z);
  knight.facing = facing;
  cam.yaw = facing + Math.PI;
  camera.position.set(x + Math.sin(cam.yaw) * 6, gy + 3, z + Math.cos(cam.yaw) * 6);
}

/** Where Wren reappears in the overworld when leaving a zone: a step in front of its door, facing away. */
function exitSpot(id: string) {
  if (id !== 'cave') { const d = DOORS[door]; return { x: d.x + Math.sin(d.face) * 7, z: d.z + Math.cos(d.face) * 7, facing: d.face }; } // out of the door she came in by
  const d = CAVE_MOUTH, hz = AT.start.z;
  const dx = -d.x, dz = hz - d.z, l = Math.hypot(dx, dz);
  return { x: d.x + (dx / l) * 4.6, z: d.z + (dz / l) * 4.6, facing: Math.atan2(dx, dz) };
}

function enterZone(z: Zone) {
  cave = z;
  z.scene.add(knight.obj, swordTrail.mesh, aim.sprite); wave.moveTo(z.scene); aim.reset();
  placeKnight(z.spawn.x, z.spawn.z, z.spawn.facing);
  visuals.setScene(z.scene); fx.setScene(z.scene);
  $('hud').classList.add('zone');
  objEl.textContent = z.objective();
  if (!(z instanceof CityZone)) banner(z.title); // a city shows its own card
}
function enterCave() { enterZone(new CaveZone(caveSeed)); }
function enterVillage() { knowsVillage = true; doorClear = false; enterZone(new VillageZone(purse.owned)); }
function enterCity(id: CityId) { cities[id].seen = true; doorClear = false; const z = new CityZone(id, cities[id]); enterZone(z); for (const b of z.bosses) { b.onImpact = keeperBlow(b.tone); b.onWarn = () => sfx.warn(); b.onPhase = () => { sfx.roar(); banner(b.fury); }; } z.onMapped = () => { const q = z.plan.pillar; sfx.beacon(); shake = 0.25; fx.ring(q.x * S, q.z * S, 6, CITIES[id].light[1], 0.8); z.sparkles.emit(q.x * S, q.z * S, 40, 1.5, 4); chartOf(z); banner('City map unlocked (M)'); }; chartOf(z); regionCard({ name: CITIES[id].name, sub: CITIES[id].sub }); }
/** Through door `i` of the open world. */
function toPlace(i: number) { if (fading) return; door = i; const to = DOORS[i].to; sfx.beacon(); visuals.kick(0.8); fadeTo(() => (to === 'village' ? enterVillage() : enterCity(to))); }
const beenTo = (p: Place) => (p === 'village' ? knowsVillage : cities[p].seen);
/** Metres to the nearest camp, nest or guardian still standing. */
function lairDist(x: number, z: number) {
  let d = 999;
  for (const c of wild.camps) if (c.state !== 'cleared') d = Math.min(d, Math.hypot(c.x - x, c.z - z));
  for (const b of bosses) if (b.alive) d = Math.min(d, Math.hypot(b.pos.x - x, b.pos.z - z));
  return d;
}
/** Walking into a portal's light is enough; she must step clear of one before it takes her again. */
function tickDoors() {
  if (cave) {
    if (!(cave instanceof VillageZone || cave instanceof CityZone)) return;
    if (!cave.leaving(knight.pos)) doorClear = true;
    else if (doorClear) { doorClear = false; sfx.beacon(); visuals.kick(0.8); fadeTo(leaveZone); }
    return;
  }
  const i = DOORS.findIndex((d) => near(d, PORTAL.step));
  if (i < 0) doorClear = true; else if (doorClear) { doorClear = false; toPlace(i); }
}

function leaveZone() {
  if (!cave) return;
  const id = cave.id;
  scene.add(knight.obj, swordTrail.mesh, aim.sprite); wave.moveTo(scene); aim.reset(); // move shared objects home before the zone is freed
  cave.dispose();
  cave = null;
  talk(null);
  visuals.setScene(null); fx.setScene(scene, groundY);
  $('hud').classList.remove('zone');
  const e = exitSpot(id);
  placeKnight(e.x, e.z, e.facing);
}

function updateZone(dt: number, z: Zone) {
  const [dx, dz] = readMove();
  knight.running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  knight.move(dx, dz, dt, z);
  if (knight.takeQueued()) doSlash();
  { const st = knight.takeStrike(dt); if (st) doStrike(st); }
  if (knight.landed) z.puffs.emit(knight.pos.x, knight.pos.z, 6, 0.5, 1.5);
  if (knight.slam) doSlam();
  knight.update(dt, z);
  tickWave(dt);
  z.enemies.update(dt, knight, z, (x, zz, e) => hurtBy(z.enemies, z.sparkles, x, zz, e));
  for (const b of z.bosses ?? NONE) {
    if (b.alive && !seen.has(b) && (b.engaged || (b.dormant && Math.hypot(knight.pos.x - b.pos.x, knight.pos.z - b.pos.z) < 15))) { startBossIntro(b); return; }
    b.update(dt, knight, z, (x, zz) => hurtBy(z.enemies, z.sparkles, x, zz, undefined, b));
  }
  if (talkT > 0 && (talkT -= dt) <= 0) talk(null);
  hud(z.prompt(knight.pos), dt);
  if (knight.hearts <= 0) endGame(false);
}

function hud(promptText: string, dt = 0.016) {
  ui.hp(knight.hearts, knight.maxHearts, dt);
  $('timer').textContent = fmt(time);
  promptEl.textContent = promptText;
  ui.skill('skRoll', 1 - Math.min(1, knight.dashReady), (1 - Math.min(1, knight.dashReady)) * 0.75, knight.dashTime > 0);
  ui.skill('skSlash', knight.slashCd > 0 ? Math.min(1, knight.slashCd / 0.78) : 0, 0, knight.slashT > 0);
  ui.combo(knight.combo);
  ui.skill('skGuard', 0, 0, knight.blocking);
  ui.skill('skJump', 0, 0, knight.airborne);
  ui.skill('skWave', wave.cd / WAVE_CD, wave.cd, wave.held);
  $('skWave').classList.toggle('ready', wave.held && wave.charge >= 1);
  ui.skill('skBloom', 1 - buds.bloom, 0, buds.frenzyT > 0);
  $('skBloom').classList.toggle('ready', buds.ready);
  $('skBloom').classList.toggle('none', !buds.count || !!cave);
  ui.skill('skUlt', 1 - ult.energy); $('skUlt').classList.toggle('ready', ult.ready);
  bag();
  $('budCount').textContent = buds.count ? `${buds.count}` : '';
  // Boss bar: another boss's call wins, then the Blight Core, then the Thorn Husk.
  const core = enemies.core;
  const lord = cave?.bosses?.find((q) => q.engaged);
  if (lord) ui.boss(lord.name, lord.hpFrac, dt);
  else if (cave) ui.boss(null);
  else if (bossOverride) ui.boss(bossOverride.name, bossOverride.frac, dt);
  else if (core) ui.boss('Blight Core', core.hp / core.maxHp, dt);
  else ui.boss(null);
  // Minimap: baked once per world, turns with the camera.
  const marks: MapMarker[] = [];
  if (cave) {
    const [x0, z0, size] = cave.bounds;
    if (cave instanceof CityZone && cave.chart) ui.useMap(`chart-${cave.id}`, cave.chart, x0, z0, size); else ui.bakeMap(cave.id, (x, z) => cave!.walkable(x, z), x0, z0, size);
    marks.push(...cave.markers());
  } else {
    if (worldMap.ready) ui.useMap('painted', worldMap.base, ...MAP_AREA);
    else ui.bakeMap('shrine', (x, z) => map.walkable(x, z), -44 * S, -44 * S, 104 * S);
    overworldMarks(marks);
  }
  ui.drawMap(knight.pos.x, knight.pos.z, knight.facing, cam.yaw, marks);
}

/** Overworld markers shared by the minimap and the world map. */
function overworldMarks(marks: MapMarker[]) {
  {
    for (const s of world.stones) marks.push({ x: s.x, z: s.z, kind: s.awake ? 'stoneOn' : 'stone' });
    for (const v of world.views) marks.push({ x: v.x, z: v.z, kind: 'view' });
    for (const b of shrine.beacons) marks.push({ x: b.x, z: b.z, kind: b.awake ? 'beaconOn' : 'beacon' });
    marks.push({ x: CAVE_MOUTH.x, z: CAVE_MOUTH.z, kind: 'cave' }, ...DOORS.map((d) => ({ x: d.x, z: d.z, kind: d.to === 'village' ? ('village' as const) : ('city' as const), to: d.to })));
    for (const c of wild.camps) if (c.state !== 'cleared') marks.push({ x: c.x, z: c.z, kind: 'camp' });
    for (const e of enemies.list) marks.push({ x: e.obj.position.x, z: e.obj.position.z, kind: e.kind === 'core' ? 'boss' : 'enemy' });
    for (const b of bosses) if (b.alive) marks.push({ x: b.pos.x, z: b.pos.z, kind: 'boss' });
  }
  return marks;
}

function hurtBy(list: Enemies, sp: Sparkles, x: number, z: number, e?: Enemy, boss: Boss | null = null) {
  const r = knight.hurt(x, z);
  if (r === 'hit') { hurtless = false; visuals.hurt(); sfx.hurt(); shake = 0.35; ui.number(knight.pos.x, 2.2, knight.pos.z, `-${HP_PER_HEART}`, 'hurt'); }
  else if (r === 'block') { ui.number(knight.pos.x, 2.2, knight.pos.z, 'Block', 'note'); sfx.block(); shake = 0.12; sp.emit(knight.pos.x + knight.dirX * 0.8, knight.pos.z + knight.dirZ * 0.8, 6, 0.6, 1.5); }
  else if (r === 'parry') {
    prog.earn('parry1'); prog.add('parries'); sfx.parry(); shake = 0.25; hitStop = COMBAT.parryStop; visuals.kick(0.5); blast(knight.pos.x + knight.dirX * 0.8, 1.2, knight.pos.z + knight.dirZ * 0.8, 0.9, true);
    fx.hit(knight.pos.x + knight.dirX * 0.8, 1.2, knight.pos.z + knight.dirZ * 0.8, 0xbfe8ff, true, knight.dirX, knight.dirZ);
    ui.number(knight.pos.x, 2.4, knight.pos.z, 'Parry!', 'crit');
    sp.emit(knight.pos.x + knight.dirX * 0.9, knight.pos.z + knight.dirZ * 0.9, 18, 1.2, 2.5);
    if (e && list.parried(e, knight.pos.x, knight.pos.z)) { sfx.kill(); if (list === enemies) onKill(e); else sp.emit(e.obj.position.x, e.obj.position.z, 20, 1, 3); }
    boss?.stagger(2.2);
    banner(boss ? `Parry! ${boss.name} reels!` : 'Parry!');
  }
}

function update(dt: number) {
  time += dt;
  if (fading) return;
  if ((saveT += dt) > 15 && !knight.wpose?.alert) autosave();
  if (!cave) prog.land(Math.floor(map.percent * 100));
  tickDoors();
  if (cave) { updateZone(dt, cave); return; }
  const [dx, dz] = readMove();
  knight.running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  knight.move(dx, dz, dt, map);
  if (knight.moving) { tutorial.did('move', dt * 3.4); if (knight.running) tutorial.did('run', dt); }
  if (knight.blocking) tutorial.did('guard', dt);
  if (shrine.blockGate(knight.pos)) banner('The blight smoke is too thick to pass... Awaken the Ancient Beacons first.');
  if (shrine.pushBlock(knight.pos, map)) {
    roll(bridgeScene((GAP.x0 + GAP.x1) / 2 * S, () => { map.openBridge(); sfx.rumble(); shake = 0.5; for (let i = -2; i <= 2; i++) fx.impact.billow((GAP.x0 + GAP.x1) / 2 * S + i * 1.8, 0, 3, 1.2, 0xbfd6d8, 2.4, 0.4); }, () => banner('A bridge rises across the river!')));
  }
  if (time > 2) tickWorld();
  if (knight.takeQueued()) doSlash();
  { const st = knight.takeStrike(dt); if (st) doStrike(st); }
  if (knight.landed) { const lp = knight.pos; fx.impact.billow(lp.x, lp.z, 7, 0.6, 0x9b8d7a, 0.4, 0.4); }
  if (knight.slam) doSlam();
  if (knight.update(dt, map) === 'fell') { sfx.hurt(); shake = 0.4; }
  tickWave(dt);
  if (knight.dashTime > 0) sparkles.emit(knight.pos.x, knight.pos.z, 2, 0.6, 1.2);

  const onHurt = (x: number, z: number, e?: Enemy, boss: Boss | null = null) => hurtBy(enemies, sparkles, x, z, e, boss);
  enemies.update(dt, knight, map, onHurt);
  for (const b of bosses) {
    if (b.alive && !seen.has(b) && (b.engaged || (b.dormant && Math.hypot(knight.pos.x - b.pos.x, knight.pos.z - b.pos.z) < 13))) { startBossIntro(b); return; }
    b.update(dt, knight, map, (x, z) => onHurt(x, z, undefined, b));
  }
  growBuds();
  buds.update(dt, performance.now() / 1000, knight.pos.x, knight.pos.z, knight.facing, budTarget, budHit);
  colossus.update(dt, knight);
  if (colossus.state === 'beaten' && (coupT -= dt) <= 0) { // the last blow is Verdant Judgment, whatever she has left
    if (!coup && !knight.airborne && knight.dashTime <= 0) { coup = true; ult.energy = 1; knight.facing = Math.atan2(-knight.pos.x, -knight.pos.z); aim.reset(); doUlt(); return; }
    if (coup) { coup = false; startFall(); return; }
  }
  if (colossus.active) bossBar(colossus.name, colossus.hp / colossus.maxHp);
  else { const b = bosses.find((q) => q.engaged); bossBar(b ? b.name : null, b?.hpFrac); }
  tryAwaken(false);

  roamTimer -= dt;
  if (roamTimer <= 0 && enemies.list.length < 14 && !enemies.core && !colossus.active) {
    roamTimer = 9;
    const t = map.randomBlightedTile(knight.pos, 16);
    if (t && !(t.x > GAP.x0 && Math.abs(t.z) < 3 && !map.bridgeOpen)) enemies.spawn('slime', t.x * S, t.z * S, 'roam');
  }

  tickWild(dt);
  const healed = life.update(dt, knight.pos, map);
  if (healed) { knight.hearts = Math.min(knight.maxHearts, knight.hearts + healed); sfx.heart(); ui.number(knight.pos.x, 2.2, knight.pos.z, `+${healed * HP_PER_HEART}`, 'heal'); }

  $('beacons').textContent = tr(`Beacons ${shrine.awakeCount}/3`);
  objEl.textContent = colossus.active ? colossus.objective() : shrine.awakeCount < 3 ? 'Follow the purple beams to the beacons' : 'Destroy the Blight Core at the Ancient Tree';
  $('restorePct').textContent = `${Math.floor(map.percent * 100)}%`;
  hud(colossus.active ? '' : prompt(), dt);

  if (knight.hearts <= 0) endGame(false);
}

// ---- camera: free third-person, over the right shoulder, mouse orbits ----
camera.fov = 60;
camera.updateProjectionMatrix();
const camPos = new THREE.Vector3();
const look = new THREE.Vector3();
const focus = new THREE.Vector3();
/** 0..1: how far the camera has eased into its locked stance; `lead` is how it leans toward the foe. */
let hold = 0;
const lead = new THREE.Vector3(), leanAt = new THREE.Vector3();
function updateCamera(dt: number) {
  if (state === 'menu') {
    // Low, slow drift past Wren toward the shrine, like a living painting.
    menuAngle += dt;
    const sway = Math.sin(menuAngle * 0.12);
    camera.position.set(AT.start.x - 3.5 + sway * 0.5, 2.3 + Math.sin(menuAngle * 0.2) * 0.12, AT.start.z + 6.5);
    camera.lookAt(AT.start.x + 2.5 + sway * 0.6, 2.4, AT.start.z - 10);
    return;
  }
  if (state === 'intro') {
    shake = Math.max(0, shake - dt);
    const j = shake * 0.3 * settings.shake;
    camera.position.lerp(merge.camPos, 1 - Math.exp(-dt * 4));
    look.copy(merge.camLook); look.x += (Math.random() - 0.5) * j; look.y += (Math.random() - 0.5) * j;
    camera.lookAt(look);
    return;
  }
  if (state === 'ult' || state === 'boss' || state === 'cine') {
    const S = state === 'ult' ? ult : state === 'boss' ? bossIntro : cine;
    shake = Math.max(0, shake - dt);
    if (S.cut) camera.position.copy(S.camPos); else camera.position.lerp(S.camPos, 1 - Math.exp(-dt * 16));
    if (!cave) camera.position.y = Math.max(camera.position.y, groundY(camera.position.x, camera.position.z) + 0.35);
    const j = shake * 0.3 * settings.shake;
    look.copy(S.camLook); look.x += (Math.random() - 0.5) * j; look.y += (Math.random() - 0.5) * j;
    camera.lookAt(look);
    if (camera.fov !== S.fov) { camera.fov = S.fov; camera.updateProjectionMatrix(); }
    return;
  }
  if (state === 'vista' && vista) {
    // Rise above the viewpoint and pan across the land it overlooks.
    const k = Math.min(1, vistaT / (WORLD.sweep * 0.68)), e = k * k * (3 - 2 * k), v = vista;
    const a = v.yaw0 + (v.yaw1 - v.yaw0) * e, gy = groundY(v.x, v.z);
    camPos.set(v.x - Math.sin(a) * (4 + 8 * e), gy + 3 + 21 * e, v.z - Math.cos(a) * (4 + 8 * e));
    look.set(v.x + Math.sin(a) * 54, gy + 4 + 14 * e, v.z + Math.cos(a) * 54);
    camera.position.lerp(camPos, 1 - Math.exp(-dt * 3));
    camera.lookAt(look);
    return;
  }
  if (state === 'shop' && cave instanceof VillageZone) {
    cave.merchant.view(camPos, look, camera.aspect);
    const k = 1 - Math.exp(-dt * 6); camera.position.lerp(camPos, k); camera.lookAt(look);
    if (Math.abs(camera.fov - 38) > 0.05) { camera.fov += (38 - camera.fov) * k; camera.updateProjectionMatrix(); }
    return;
  }
  const finale = state === 'finale';
  if (finale) { cam.yaw += dt * 0.35; cam.pitch += (0.45 - cam.pitch) * dt; }
  else if (aim.locked && aim.target && state === 'play') {
    // Locked: the camera stays behind Wren with the foe ahead. Close in it turns gently, so circling doesn't whip it round.
    const dx = aim.target.x - knight.pos.x, dz = aim.target.z - knight.pos.z, to = Math.atan2(dx, dz) + Math.PI - cam.yaw;
    cam.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-dt * TARGET.camTurn * Math.min(1, Math.hypot(dx, dz) / 4)));
  }
  else if (knight.moving && cam.fwdHeld && performance.now() - cam.lastMouse > 1500) {
    // No mouse input lately and walking forward: drift behind the knight (strafing never spins the view).
    const behind = knight.facing + Math.PI;
    cam.yaw += Math.atan2(Math.sin(behind - cam.yaw), Math.cos(behind - cam.yaw)) * Math.min(1, dt * 1.2);
  }
  const giant = !finale && colossus.active;
  if (giant && !aim.locked && performance.now() - cam.lastMouse > 1400) { // stays outside her, looking in at it
    const to = Math.atan2(knight.pos.x, knight.pos.z) - cam.yaw; cam.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * Math.min(1, dt * 1.8); cam.pitch += (0.12 - cam.pitch) * Math.min(1, dt);
  }
  const held = !finale && state === 'play' && aim.locked ? aim.target : null;
  hold += ((held ? 1 : 0) - hold) * (1 - Math.exp(-dt * 5));
  let dist = finale ? 46 : 6.5 + (TARGET.camDist - 6.5) * hold + (giant ? 3 : 0);
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const shoulder = finale ? 0 : 0.7 + 0.55 * hold; // offset to the camera's right
  if (finale) focus.set(0, 19, 0);
  else focus.set(knight.pos.x + c * shoulder, knight.pos.y + 1.6, knight.pos.z - s * shoulder);
  lead.set(0, 0, 0);
  if (held) { lead.set(held.x - knight.pos.x, 0, held.z - knight.pos.z); const l = lead.length(); if (l > 0.01) lead.multiplyScalar(Math.min(TARGET.lean, l * TARGET.camLook) / l); }
  leanAt.lerp(lead, 1 - Math.exp(-dt * 5));
  if (!finale) focus.add(leanAt);
  // Pull the camera in when a tree trunk stands between it and the knight (horizontal distance).
  if (!finale) dist = (cave ? cave.cameraLimit(focus.x, focus.z, s, c, dist * cp) : visuals.cameraLimit(focus.x, focus.z, s, c, dist * cp)) / Math.max(0.2, cp);
  camPos.set(focus.x + s * cp * dist, focus.y + sp * dist, focus.z + c * cp * dist);
  camPos.y = cave ? Math.min(cave.ceiling, Math.max(0.6, camPos.y)) : Math.max(groundY(camPos.x, camPos.z) + 0.6, camPos.y);
  camera.position.lerp(camPos, 1 - Math.exp(-dt * (finale ? 2 : 14)));
  shake = Math.max(0, shake - dt);
  const j = shake * 0.25 * settings.shake;
  look.set(focus.x - s * 2 + (Math.random() - 0.5) * j, focus.y - 0.2 + (giant ? 0.62 : 0) + (Math.random() - 0.5) * j, focus.z - c * 2);
  camera.lookAt(finale ? focus : look);
  // Sprinting and rolling open the lens a little.
  const fov = !finale && (knight.dashTime > 0 || (knight.running && knight.moving)) ? (giant ? 74 : 66) : giant ? 70 : 60;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
}

guessQuality(renderer.getContext());
batch(land, stoneMaterial(), 34, [shrine.block, ...map.arch] as THREE.Mesh[]); // pillars, ruins and pedestals of the hub
visuals.cull.add(land, 150); for (const d of doors) visuals.cull.add(d.obj, 40);
window.setTimeout(loadLightmaps, 2500); // after the title is up
setScreen.init();
requestAnimationFrame(() => requestAnimationFrame(() => { $('boot').classList.add('gone'); window.setTimeout(() => $('boot').remove(), 1000); }));
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (hitStop > 0) { hitStop -= dt; dt *= 0.06; }
  else if (slowT > 0) { slowT -= dt; dt *= COMBAT.killSlow + (1 - COMBAT.killSlow) * Math.max(0, 1 - slowT * 5); }

  if (state === 'play') { pickTarget(dt); update(dt); watchFoes(); tutorial.tick(dt); } else aim.hide();
  if (state === 'story') story.tick(dt);
  countFrames(now);
  const fighting = state !== 'menu' && state !== 'story' && state !== 'end', bossFight = fighting && !cave && (state === 'boss' || !!enemies.core || (colossus.active && state !== 'finale' && colossus.state !== 'beaten') || bossNear(40));
  sfx.scene(state === 'end' ? null : fighting ? 'play' : 'title', bossFight, state === 'play' && !!knight.wpose?.alert);
  if (state === 'intro') { time += dt; merge.update(dt); if (enemies.core) enemies.poseCore(dt); knight.update(dt, map); }
  if (state === 'boss') { time += dt; bossIntro.update(dt); (cave ? cave.enemies.haz : enemies.haz).update(dt, null); knight.update(dt, cave ?? map); }
  if (state === 'cine') {
    time += dt; cine.update(dt);
    if (!cave) { knight.update(dt, map); life.update(dt, knight.pos, map); }
    if (colossus.state === 'beaten') { colossus.shine(dt, shineTo); if (scatter) { colossus.gone.value = Math.min(1, colossus.gone.value + dt * 0.36); colossus.closeGround(dt); } }
  }
  if (state === 'vista') { time += dt; vistaT += dt; knight.update(dt, map); if (vistaT >= WORLD.sweep + 0.4) endVista(); }
  if (state === 'ult') { time += dt; knight.invuln = 1; knight.update(dt, cave ?? map); ult.update(dt, knight, camera); }
  if (knight.wpose?.footfall && state === 'play' && !knight.airborne) sfx.step(knight.running);
  if (knight.wpose?.footfall && knight.running && !cave && state === 'play') fx.impact.billow(knight.pos.x - knight.dirX * 0.3, knight.pos.z - knight.dirZ * 0.3, 1, 0.28, 0x9b8d7a, 0.35, 0.3);
  if (state === 'finale') {
    finaleT -= dt;
    knight.update(dt, map);
    life.update(dt, knight.pos, map);
    $('restorePct').textContent = `${Math.floor(map.percent * 100)}%`;
    if (finaleT <= 0) { state = 'story'; $('hud').style.opacity = '0'; if (locked()) document.exitPointerLock(); story.play(ENDING, () => { $('hud').style.opacity = ''; endGame(true); }); }
  }
  if (cave) {
    cave.update(dt, now / 1000, knight.pos);
    fx.impact.face(camera);
    fx.update(dt);
    updateTrail(dt);
    { const gloom = cave instanceof CityZone ? cave.dread : 0; sfx.dread = state === 'play' ? gloom : 0; visuals.tick(dt, cave.grade, gloom, now / 1000); }
    updateCamera(dt);
    ui.updateNumbers(dt, camera);
    visuals.render();
    return;
  }
  if (state === 'end' || state === 'menu') life.update(dt, knight.pos, map);
  if (state === 'menu') knight.update(dt, map); // idle pose on the title screen
  map.update(dt);
  shrine.update(dt, now / 1000);
  colossus.look(dt);
  { const up = !colossus.active || state === 'finale'; for (const o of map.arch) o.visible = up; }
  world.update(now / 1000);
  for (const d of doors) d.update(now / 1000);
  fx.update(dt);
  sparkles.update(dt);
  puffs.update(dt);
  updateTrail(dt);

  fx.impact.face(camera);
  visuals.vista = colossus.active ? Math.max(cine.clear, 1.5) : cine.clear;
  {
    // Wonder, not dread, on the title screen and in the finale; a cinematic keeps whatever it began with.
    const p = knight.pos;
    if (state === 'menu' || state === 'finale' || state === 'end') { dread.reset(); visuals.dread = 0; } else { dread.update(dt, p.x, p.z, world.current ?? 'dawn', map.percent, lairDist(p.x, p.z), cam.yaw); visuals.dread = dread.k; }
    visuals.air.flash = dread.flash; sfx.dread = state === 'play' ? dread.k : 0;
  }
  visuals.update(dt, now / 1000, map.percent, knight.pos.x, knight.pos.z); far.update(dt, now / 1000, map.percent, dread.k);

  menuRays.update(dt, state === 'menu');
  updateCamera(dt);
  ui.updateNumbers(dt, camera);
  visuals.render();
});

// Dev-only handles for play-testing from the console.
if (import.meta.env.DEV) Object.assign(window, { colossus, startHollow, startFall, prog, autosave, continueGame, sfx, aim, dread, knight, map, enemies, shrine, renderer, scene, visuals, husk, heart, warden, bosses, bossIntro, startBossIntro, cine, buds, ult, doUlt, story, tutorial, settings, purse, shop, openShop, closeShop, doSlash, swordTrail, wave, waveKey, tickWave, cam, ui, bossBar, merge, wild, far, cities, toPlace, DOORS, groundY, fx, sparkles, puffs, world, worldMap, openMap, closeMap, startVista, startIntro: () => startIntro(), zones: { enterCave, enterVillage, enterCity, leaveZone, interact, get cave() { return cave; } } });
/** Bakes a place's light and hands it to the local saver (tools/save-bake.mjs), which writes public/bake. */
if (import.meta.env.DEV) Object.assign(window, { bakeLight: async (id: Place) => {
  BAKING.on = true; leaveZone(); if (id === 'village') enterVillage(); else enterCity(id);
  const z = cave as CityZone | VillageZone, job = z.bakeJob(); job.hide.push(knight.obj, swordTrail.mesh, aim.sprite);
  const blob = await (await import('./lightbake')).bake(renderer, job); BAKING.on = false; leaveZone();
  await fetch(`http://127.0.0.1:5199/${id}`, { method: 'POST', body: new Blob([blob], { type: 'text/plain' }) });
  return Math.round(blob.size / 1024);
} });
