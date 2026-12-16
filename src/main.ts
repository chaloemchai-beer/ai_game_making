import './style.css';
import * as THREE from 'three';
import { createScene } from './game/scene';
import { World, type Tile } from './game/world';
import { Player } from './game/player';
import { Enemies, type Enemy } from './game/enemies';
import { Seeds } from './game/seeds';
import { Effects } from './game/effects';
import { rollCards } from './game/upgrades';
import { Sfx } from './game/audio';
import { ui } from './ui/ui';

const GOAL = 0.8;
const DURATION = 90;
const SMOG_SKY = new THREE.Color(0x6d6576);
const CLEAR_SKY = new THREE.Color(0x9fd8f0);

type State = 'menu' | 'play' | 'cards' | 'end';

const { renderer, scene, camera } = createScene(document.getElementById('app')!);
const world = new World(scene);
const player = new Player(scene);
const enemies = new Enemies(scene);
const seeds = new Seeds(scene);
const fx = new Effects(scene);
const sfx = new Sfx();

let state: State = 'menu';
let time = 0, kills = 0, pendingLevels = 0, shake = 0, menuAngle = 0;
let taken: Record<string, number> = {};

// ---- input ----
const keys = new Set<string>();
const pointer = { down: false, ndc: new THREE.Vector2() };
const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();

addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyM') sfx.toggleMute();
  if (state === 'menu' && (e.code === 'Enter' || e.code === 'Space')) startGame();
  if (state === 'end' && (e.code === 'KeyR' || e.code === 'Enter')) startGame();
  if (state === 'cards' && /^Digit[1-3]$/.test(e.code)) ui.pickCard(Number(e.code.slice(5)) - 1);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); pointer.down = false; });
const canvas = renderer.domElement;
const setPointer = (e: PointerEvent) => pointer.ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
canvas.addEventListener('pointerdown', (e) => { pointer.down = true; setPointer(e); });
addEventListener('pointermove', setPointer);
addEventListener('pointerup', () => { pointer.down = false; });

ui.onStart(startGame);
ui.onRestart(startGame);

// ---- game flow ----
function startGame() {
  sfx.init();
  sfx.startMusic();
  world.reset();
  player.reset();
  enemies.clear();
  seeds.clear();
  fx.clear();
  time = 0; kills = 0; pendingLevels = 0; taken = {};
  state = 'play';
  ui.play();
  ui.banner('Restore the island!');
}

function endGame(win: boolean) {
  state = 'end';
  sfx.stopMusic();
  if (win) sfx.win(); else sfx.lose();
  const pct = Math.floor(world.percent * 100);
  const score = pct * 10 + kills * 5 + (win ? Math.ceil(DURATION - time) * 20 : 0);
  const text = win
    ? `You restored ${pct}% of the island in ${time.toFixed(1)} seconds.`
    : player.hp <= 0 ? 'Your guardian was overwhelmed by smog.' : `Time ran out at ${pct}% restored.`;
  ui.end(win, text, [`Score: <b>${score}</b>`, `Restored: ${pct}%`, `Smog cleared: ${kills}`, `Level: ${player.level}`]);
}

const onRestoredTile = (t: Tile) => { if (Math.random() < 0.06) seeds.spawn(t.x, t.z); };

function onKill(e: Enemy) {
  kills++;
  const p = e.obj.position;
  seeds.spawn(p.x, p.z, e.boss ? 20 : 1);
  sfx.kill();
  if (e.boss) {
    world.restoreCircle(p.x, p.z, 7, onRestoredTile);
    fx.ring(p.x, p.z, 9, 0xffffff, 0.8);
    ui.banner('Smog Titan cleansed!');
    shake = 0.5;
  }
}

function pulse() {
  const p = player.obj.position;
  world.restoreCircle(p.x, p.z, player.waveRadius, onRestoredTile);
  enemies.damageCircle(p.x, p.z, player.waveRadius, player.waveDamage, onKill);
  fx.ring(p.x, p.z, player.waveRadius, 0x9dff7a);
  sfx.pulse();
}

function rain() {
  const t = world.randomPollutedTile();
  if (!t) return;
  world.restoreCircle(t.x, t.z, player.rainRadius, onRestoredTile);
  enemies.damageCircle(t.x, t.z, player.rainRadius, 2, onKill);
  fx.ring(t.x, t.z, player.rainRadius, 0x7fd6ff, 0.7);
  sfx.rain();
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

function update(dt: number) {
  time += dt;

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
  player.move(dx, dz, dt);
  player.update(dt);

  player.waveTimer -= dt;
  if (player.waveTimer <= 0) { pulse(); player.waveTimer += player.waveInterval; }
  if (player.rainInterval > 0) {
    player.rainTimer -= dt;
    if (player.rainTimer <= 0) { rain(); player.rainTimer += player.rainInterval; }
  }
  for (const pos of player.petalPositions()) enemies.damageCircle(pos.x, pos.z, 0.4, 5 * dt, onKill);

  const dmg = enemies.update(dt, time, player, world);
  if (dmg > 0 && player.invuln <= 0) {
    player.hp -= dmg;
    player.invuln = 0.9;
    shake = 0.35;
    sfx.hurt();
  }

  const got = seeds.update(dt, player);
  if (got > 0) {
    sfx.pickup();
    player.xp += got;
    while (player.xp >= player.xpNeed) { player.xp -= player.xpNeed; player.level++; pendingLevels++; }
  }

  ui.hud({ hp: player.hp, maxHp: player.maxHp, xp: player.xp, xpNeed: player.xpNeed, level: player.level, pct: world.percent, goal: GOAL, timeLeft: DURATION - time });

  if (world.percent >= GOAL) return endGame(true);
  if (player.hp <= 0 || time >= DURATION) return endGame(false);
  if (pendingLevels > 0) openCards();
}

// ---- camera + loop ----
const camTarget = new THREE.Vector3();
function updateCamera(dt: number) {
  const p = player.obj.position;
  if (state === 'menu') {
    menuAngle += dt * 0.12;
    camera.position.set(Math.sin(menuAngle) * 40, 26, Math.cos(menuAngle) * 40);
    camera.lookAt(0, 0, 0);
    return;
  }
  camTarget.set(p.x, 27, p.z + 20);
  camera.position.lerp(camTarget, 1 - Math.exp(-dt * 5));
  shake = Math.max(0, shake - dt);
  const s = shake * 0.6;
  camera.lookAt(p.x + (Math.random() - 0.5) * s, 0, p.z + (Math.random() - 0.5) * s);
}

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state === 'play') update(dt);
  world.update(dt);
  fx.update(dt);
  if (state !== 'play') player.update(state === 'cards' ? 0 : dt);

  const sky = scene.background as THREE.Color;
  sky.copy(SMOG_SKY).lerp(CLEAR_SKY, Math.min(1, world.percent / GOAL));
  (scene.fog as THREE.Fog).color.copy(sky);

  updateCamera(dt);
  renderer.render(scene, camera);
});
