import './style.css';
import * as THREE from 'three';
import { createScene } from './game/scene';
import { World, type Tile } from './game/world';
import { Player } from './game/player';
import { Enemies, type Enemy } from './game/enemies';
import { Seeds } from './game/seeds';
import { Effects, Sparkles } from './game/effects';
import { BloomNodes } from './game/nodes';
import { rollCards } from './game/upgrades';
import { Sfx } from './game/audio';
import { ui } from './ui/ui';

const GOAL = 0.8;
const DURATION = 90;
const SURGE_AT = 25; // seconds left when the final Smog Surge starts
const NODE_BURST_R = 7;
const SMOG_SKY = new THREE.Color(0x6d6576);
const CLEAR_SKY = new THREE.Color(0x9fd8f0);
const SURGE_SKY = new THREE.Color(0x5a3848);

type State = 'menu' | 'play' | 'cards' | 'end';

const { renderer, scene, camera } = createScene(document.getElementById('app')!);
const world = new World(scene);
const player = new Player(scene);
const enemies = new Enemies(scene);
const seeds = new Seeds(scene);
const nodes = new BloomNodes(scene);
const fx = new Effects(scene);
const sparkles = new Sparkles(scene, 0xb6ff6a);
const smogPuffs = new Sparkles(scene, 0x8a5aa8, 300, 0.45);
const sfx = new Sfx();

let state: State = 'menu';
let time = 0, kills = 0, pendingLevels = 0, shake = 0, menuAngle = 0, chainCount = 0;
let surge = false;
let taken: Record<string, number> = {};
let chainQueue: { x: number; z: number; delay: number; depth: number }[] = [];

// ---- input ----
const keys = new Set<string>();
const pointer = { down: false, ndc: new THREE.Vector2() };
const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();

addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyM') sfx.toggleMute();
  if (state === 'menu' && e.code === 'Enter') startGame();
  else if (state === 'end' && (e.code === 'KeyR' || e.code === 'Enter')) startGame();
  else if (state === 'cards' && /^Digit[1-3]$/.test(e.code)) ui.pickCard(Number(e.code.slice(5)) - 1);
  else if (state === 'play' && (e.code === 'Space' || e.code.startsWith('Shift'))) tryDash();
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); pointer.down = false; });
const canvas = renderer.domElement;
const setPointer = (e: PointerEvent) => pointer.ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
canvas.addEventListener('pointerdown', (e) => { pointer.down = true; setPointer(e); if (e.button === 2) tryDash(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointermove', setPointer);
addEventListener('pointerup', () => { pointer.down = false; });

ui.onStart(startGame);
ui.onRestart(startGame);

// ---- game flow ----
function startGame() {
  sfx.init();
  sfx.tempo = 0.25;
  sfx.startMusic();
  world.reset();
  player.reset();
  enemies.clear();
  seeds.clear();
  nodes.clear();
  fx.clear();
  sparkles.clear();
  smogPuffs.clear();
  time = 0; kills = 0; pendingLevels = 0; chainCount = 0; taken = {}; chainQueue = []; surge = false;
  state = 'play';
  ui.play();
  ui.banner('Restore the island!');
}

function endGame(win: boolean) {
  state = 'end';
  sfx.stopMusic();
  if (win) sfx.win(); else sfx.lose();
  const pct = Math.floor(world.percent * 100);
  const score = pct * 10 + kills * 5 + chainCount * 50 + (win ? Math.ceil(DURATION - time) * 20 : 0);
  const text = win
    ? `You restored ${pct}% of the island in ${time.toFixed(1)} seconds.`
    : player.hp <= 0 ? 'Your guardian was overwhelmed by smog.' : `Time ran out at ${pct}% restored.`;
  ui.end(win, text, [`Score: <b>${score}</b>`, `Restored: ${pct}%`, `Smog cleared: ${kills}`, `Bloom Nodes burst: ${chainCount}`, `Level: ${player.level}`]);
}

const onRestoredTile = (t: Tile) => {
  if (Math.random() < 0.06) seeds.spawn(t.x, t.z);
  if (Math.random() < 0.5) sparkles.emit(t.x, t.z);
};

function onKill(e: Enemy) {
  kills++;
  const p = e.obj.position;
  seeds.spawn(p.x, p.z, e.boss ? 20 : 1);
  smogPuffs.emit(p.x, p.z, e.boss ? 60 : 8, e.radius * 1.5, 3);
  sfx.kill();
  if (e.boss) {
    world.restoreCircle(p.x, p.z, 7, onRestoredTile);
    fx.ring(p.x, p.z, 9, 0xffffff, 0.8);
    ui.banner('Smog Titan cleansed!');
    shake = 0.5;
  }
}

/** Any restore source that touches a Bloom Node queues a chain burst. */
function touchNodes(x: number, z: number, r: number, depth: number) {
  for (const n of nodes.take(x, z, r)) chainQueue.push({ x: n.x, z: n.z, delay: depth === 0 ? 0.05 : 0.3, depth });
}

function burst(x: number, z: number, depth: number) {
  chainCount++;
  world.restoreCircle(x, z, NODE_BURST_R, onRestoredTile);
  enemies.damageCircle(x, z, NODE_BURST_R, 3, onKill);
  fx.ring(x, z, NODE_BURST_R, 0xff9be6, 0.7);
  fx.ring(x, z, NODE_BURST_R * 0.6, 0xffffff, 0.5);
  sparkles.emit(x, z, 60, 3, 5);
  sfx.chain(depth);
  shake = Math.max(shake, 0.3);
  ui.banner(depth > 0 ? `Chain Bloom x${depth + 1}!` : 'Bloom Burst!');
  touchNodes(x, z, NODE_BURST_R + 5, depth + 1);
}

function pulse() {
  const p = player.obj.position;
  world.restoreCircle(p.x, p.z, player.waveRadius, onRestoredTile);
  enemies.damageCircle(p.x, p.z, player.waveRadius, player.waveDamage, onKill);
  touchNodes(p.x, p.z, player.waveRadius, 0);
  fx.ring(p.x, p.z, player.waveRadius, 0x9dff7a);
  sfx.pulse();
}

function rain() {
  const t = world.randomPollutedTile();
  if (!t) return;
  world.restoreCircle(t.x, t.z, player.rainRadius, onRestoredTile);
  enemies.damageCircle(t.x, t.z, player.rainRadius, 2, onKill);
  touchNodes(t.x, t.z, player.rainRadius, 0);
  fx.ring(t.x, t.z, player.rainRadius, 0x7fd6ff, 0.7);
  sfx.rain();
}

function tryDash() {
  if (state !== 'play' || !player.dash()) return;
  sfx.dash();
  shake = Math.max(shake, 0.12);
}

function openCards() {
  const cards = rollCards(taken);
  if (!cards.length) { pendingLevels = 0; return; }
  state = 'cards';
  sfx.levelUp();
  ui.cards(cards, taken, (u) => {
    u.apply(player);
    taken[u.id] = (taken[u.id] ?? 0) + 1;
    pendingLevels--;
    ui.hideCards();
    if (pendingLevels > 0) openCards(); else state = 'play';
  });
}

enemies.onBoss = () => { ui.banner('A Smog Titan rises!'); sfx.boss(); shake = 0.7; };

function readMove() {
  let dx = 0, dz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dz += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  if (pointer.down && dx === 0 && dz === 0) {
    ray.setFromCamera(pointer.ndc, camera);
    if (ray.ray.intersectPlane(ground, hit)) {
      const p = player.obj.position;
      if (Math.hypot(hit.x - p.x, hit.z - p.z) > 0.5) { dx = hit.x - p.x; dz = hit.z - p.z; }
    }
  }
  return [dx, dz];
}

function update(dt: number) {
  time += dt;

  const [dx, dz] = readMove();
  player.move(dx, dz, dt);
  player.update(dt);
  if (player.dashTime > 0) {
    const p = player.obj.position;
    world.restoreCircle(p.x, p.z, 1.6, onRestoredTile);
    sparkles.emit(p.x, p.z, 3, 1, 1.5);
  }

  player.waveTimer -= dt;
  if (player.waveTimer <= 0) { pulse(); player.waveTimer += player.waveInterval; }
  if (player.rainInterval > 0) {
    player.rainTimer -= dt;
    if (player.rainTimer <= 0) { rain(); player.rainTimer += player.rainInterval; }
  }
  for (const pos of player.petalPositions()) enemies.damageCircle(pos.x, pos.z, 0.4, 5 * dt, onKill);

  for (const c of chainQueue) c.delay -= dt;
  const ready = chainQueue.filter((c) => c.delay <= 0);
  chainQueue = chainQueue.filter((c) => c.delay > 0);
  for (const c of ready) burst(c.x, c.z, c.depth);

  if (!surge && DURATION - time <= SURGE_AT) {
    surge = enemies.surge = true;
    sfx.tempo = 0.19;
    sfx.boss();
    ui.banner('Smog Surge! Final push!');
    shake = 0.5;
  }

  const dmg = enemies.update(dt, time, player, world);
  if (dmg > 0 && player.invuln <= 0) {
    player.hp -= dmg;
    player.invuln = 0.9;
    player.hurtTime = 0.9;
    shake = 0.35;
    sfx.hurt();
  }
  nodes.update(dt, world);

  const got = seeds.update(dt, player);
  if (got > 0) {
    sfx.pickup();
    player.xp += got;
    while (player.xp >= player.xpNeed) { player.xp -= player.xpNeed; player.level++; pendingLevels++; }
  }

  ui.hud({
    hp: player.hp, maxHp: player.maxHp, xp: player.xp, xpNeed: player.xpNeed, level: player.level,
    pct: world.percent, goal: GOAL, timeLeft: DURATION - time, dash: 1 - player.dashCd / 1.6,
  });

  if (world.percent >= GOAL) return endGame(true);
  if (player.hp <= 0 || time >= DURATION) return endGame(false);
  if (pendingLevels > 0) openCards();
}

// ---- elevated third-person camera: behind and above, no manual rotation ----
const camPos = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const lead = new THREE.Vector3();
let lean = 0;
function updateCamera(dt: number) {
  const p = player.obj.position;
  if (state === 'menu') {
    menuAngle += dt * 0.12;
    camera.position.set(Math.sin(menuAngle) * 40, 26, Math.cos(menuAngle) * 40);
    camera.lookAt(0, 0, 0);
    return;
  }
  // Look a bit ahead of where the player is heading.
  const ahead = player.moving ? 3 : 0;
  lead.lerp(new THREE.Vector3(player.dirX * ahead, 0, player.dirZ * ahead), 1 - Math.exp(-dt * 2.5));
  camPos.set(p.x + lead.x, 18, p.z + lead.z + 12);
  camera.position.lerp(camPos, 1 - Math.exp(-dt * 4));
  shake = Math.max(0, shake - dt);
  const s = shake * 0.5;
  lookAt.set(p.x + lead.x + (Math.random() - 0.5) * s, 0.5, p.z + lead.z - 2 + (Math.random() - 0.5) * s);
  camera.lookAt(lookAt);
  // Small roll when strafing for a sense of motion.
  lean += ((player.moving ? -player.dirX * 0.035 : 0) - lean) * Math.min(1, dt * 4);
  camera.rotateZ(lean);
}

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state === 'play') update(dt);
  else player.update(state === 'cards' ? 0 : dt);
  world.update(dt);
  fx.update(dt);
  sparkles.update(dt);
  smogPuffs.update(dt);

  const sky = scene.background as THREE.Color;
  sky.copy(SMOG_SKY).lerp(CLEAR_SKY, Math.min(1, world.percent / GOAL));
  if (surge && state === 'play') sky.lerp(SURGE_SKY, 0.35 + Math.sin(now / 300) * 0.08);
  (scene.fog as THREE.Fog).color.copy(sky);

  updateCamera(dt);
  renderer.render(scene, camera);
});
