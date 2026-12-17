import type { Place } from './zones/portal';
import * as THREE from 'three';
import { tr } from './i18n';

/** Action-RPG HUD: HP bar with a trailing damage bar, skill buttons with cooldown sweeps,
 *  a boss bar, a camera-aligned round minimap and pooled floating damage numbers.
 *  All DOM/2D canvas; per frame it only writes a few style properties and redraws a 150 px canvas. */

const $ = (id: string) => document.getElementById(id)!;
export const HP_PER_HEART = 100;

export interface MapMarker { x: number; z: number; kind: 'beacon' | 'beaconOn' | 'cave' | 'exit' | 'seed' | 'enemy' | 'boss' | 'village' | 'city' | 'npc' | 'trader' | 'camp' | 'bell' | 'well' | 'relic' | 'nest' | 'memory' | 'stone' | 'stoneOn' | 'view'; /** Where a door leads. */ to?: Place }

export class Hud {
  private lag = 1;
  private bossLag = 1;
  private mini = ($('minimap') as HTMLCanvasElement).getContext('2d')!;
  private base: HTMLCanvasElement | null = null;
  private baseKey = '';
  private extent = { x0: 0, z0: 0, size: 1 };

  // ---- player ----
  hp(hearts: number, maxHearts: number, dt: number) {
    const k = Math.max(0, hearts / maxHearts);
    this.lag = this.lag > k ? Math.max(k, this.lag - dt * 0.6) : k;
    $('hpFill').style.width = `${k * 100}%`;
    $('hpLag').style.width = `${this.lag * 100}%`;
    $('hpbar').classList.toggle('low', k <= 0.34);
    $('hpTicks').style.setProperty('--w', `${100 / maxHearts}%`);
    $('hpText').textContent = `${hearts * HP_PER_HEART} / ${maxHearts * HP_PER_HEART}`;
  }

  /** cd: 0 = ready, 1 = just used. */
  skill(id: string, cd: number, seconds = 0, active = false) {
    const el = $(id);
    el.style.setProperty('--cd', `${cd}`);
    el.classList.toggle('cooling', cd > 0.001);
    el.classList.toggle('active', active);
    const t = el.querySelector('.cd');
    if (t) t.textContent = cd > 0.001 && seconds > 0.05 ? seconds.toFixed(1) : '';
  }

  combo(step: number) { $('skSlash').dataset.combo = step ? `${step}` : ''; }

  // ---- boss ----
  boss(name: string | null, frac = 1, dt = 0.016) {
    const bar = $('bossBar');
    bar.classList.toggle('hidden', !name);
    if (!name) { this.bossLag = 1; return; }
    $('bossName').textContent = tr(name);
    this.bossLag = this.bossLag > frac ? Math.max(frac, this.bossLag - dt * 0.5) : frac;
    bar.style.setProperty('--k', `${frac}`);
    bar.style.setProperty('--lag', `${this.bossLag}`);
  }

  // ---- minimap ----
  /** Bakes the walkable area of the current world into a small image (once per world). */
  bakeMap(key: string, walkable: (x: number, z: number) => boolean, x0: number, z0: number, size: number) {
    if (this.baseKey === key) return;
    this.baseKey = key;
    const N = 128, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!, img = g.createImageData(N, N);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = x0 + ((i + 0.5) / N) * size, z = z0 + ((j + 0.5) / N) * size, o = (j * N + i) * 4;
        if (walkable(x, z)) { img.data[o] = 214; img.data[o + 1] = 205; img.data[o + 2] = 170; img.data[o + 3] = 235; }
        else { img.data[o] = 20; img.data[o + 1] = 32; img.data[o + 2] = 28; img.data[o + 3] = 170; }
      }
    g.putImageData(img, 0, 0);
    this.base = c;
    this.extent = { x0, z0, size };
  }

  /** Shows a ready-made picture of a world instead (the overworld's painted map). */
  useMap(key: string, c: HTMLCanvasElement, x0: number, z0: number, size: number) {
    if (this.baseKey === key) return;
    this.baseKey = key; this.base = c; this.extent = { x0, z0, size };
  }

  /** Map turns with the camera (up = where the camera looks). */
  drawMap(px: number, pz: number, facing: number, camYaw: number, markers: MapMarker[]) {
    const g = this.mini, W = g.canvas.width, R = W / 2, range = 46, s = R / range, u = W / 156;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2); g.clip();
    g.fillStyle = 'rgba(12,20,16,.75)'; g.fillRect(0, 0, W, W);
    g.translate(R, R);
    g.rotate(camYaw); // world -> camera-up
    if (this.base) {
      const e = this.extent, k = e.size * s;
      g.imageSmoothingEnabled = true;
      g.drawImage(this.base, (e.x0 - px) * s, (e.z0 - pz) * s, k, k);
    }
    for (const m of markers) {
      const x = (m.x - px) * s, y = (m.z - pz) * s;
      const d = Math.hypot(x, y);
      if (d > R - 6 && m.kind !== 'beacon' && m.kind !== 'boss' && m.kind !== 'exit') continue; // only the main goals pin to the rim
      const k = d > R - 10 * u ? (R - 10 * u) / d : 1, cx = x * k, cy = y * k; // off-map markers pin to the rim
      g.save(); g.translate(cx, cy); g.rotate(-camYaw); g.scale(u * 0.95, u * 0.95);
      drawMarker(g, m.kind);
      g.restore();
    }
    g.restore();
    // Player arrow (facing relative to the camera) and ring.
    g.save();
    g.translate(R, R);
    g.rotate(camYaw - facing + Math.PI); g.scale(u, u);
    g.fillStyle = '#fff6d8'; g.strokeStyle = '#1b2a1f'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(236,230,216,.75)'; g.lineWidth = 1.2 * u;
    g.beginPath(); g.arc(R, R, R - 2 * u, 0, Math.PI * 2); g.stroke();
  }

  // ---- damage numbers ----
  private pool: { el: HTMLDivElement; p: THREE.Vector3; t: number; vx: number }[] = [];
  private v = new THREE.Vector3();
  ground: (x: number, z: number) => number = () => 0;
  /** Show damage figures (notes and heals always show). */
  numbers = true;
  number(x: number, y: number, z: number, text: string, cls = '') {
    const plain = /^\d+$/.test(text), shown = plain ? text : tr(text);
    if (!shown || (plain && !this.numbers)) return;
    let n = this.pool.find((q) => q.t <= 0);
    if (!n) {
      if (this.pool.length >= 24) n = this.pool.reduce((a, b) => (a.t < b.t ? a : b));
      else { const el = document.createElement('div'); $('dmg').appendChild(el); n = { el, p: new THREE.Vector3(), t: 0, vx: 0 }; this.pool.push(n); }
    }
    n.p.set(x, y + this.ground(x, z), z);
    n.t = 0.9;
    n.vx = (Math.random() - 0.5) * 0.9;
    n.el.className = `dn ${cls}`;
    n.el.textContent = shown;
  }
  updateNumbers(dt: number, camera: THREE.Camera) {
    for (const n of this.pool) {
      if (n.t <= 0) continue;
      n.t -= dt;
      n.p.y += dt * 1.6;
      n.p.x += n.vx * dt;
      this.v.copy(n.p).project(camera);
      const vis = n.t > 0 && this.v.z < 1;
      n.el.style.opacity = vis ? `${Math.min(1, n.t * 3)}` : '0';
      if (vis) n.el.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * innerWidth}px, ${(-this.v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -50%) scale(${n.t > 0.75 ? 1 + (n.t - 0.75) * 3 : 1})`;
    }
  }
}

export function drawMarker(g: CanvasRenderingContext2D, kind: MapMarker['kind']) {
  switch (kind) {
    case 'enemy': g.fillStyle = '#ff5a6a'; g.beginPath(); g.arc(0, 0, 3, 0, 7); g.fill(); break;
    case 'boss': g.fillStyle = '#ff3050'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 6, 0, 7); g.fill(); g.stroke(); break;
    case 'beacon': case 'beaconOn':
      g.fillStyle = kind === 'beacon' ? '#c58bff' : '#7fffd4'; g.strokeStyle = '#1b1426'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 0); g.lineTo(0, 7); g.lineTo(-5, 0); g.closePath(); g.fill(); g.stroke(); break;
    case 'cave': case 'exit':
      g.fillStyle = '#2a2f36'; g.strokeStyle = '#7fe6ff'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 2, 6, Math.PI, 0); g.lineTo(6, 4); g.lineTo(-6, 4); g.closePath(); g.fill(); g.stroke(); break;
    case 'city': case 'village':
      g.fillStyle = '#e8b86a'; g.strokeStyle = '#3a2614'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -7); g.lineTo(6, -1); g.lineTo(6, 6); g.lineTo(-6, 6); g.lineTo(-6, -1); g.closePath(); g.fill(); g.stroke(); break;
    case 'npc': g.fillStyle = '#ffe28a'; g.strokeStyle = '#3a2614'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, 3.5, 0, 7); g.fill(); g.stroke(); break;
    case 'camp': g.strokeStyle = '#e0526e'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-5, 5); g.lineTo(0, -5); g.lineTo(5, 5); g.moveTo(-3, 5); g.lineTo(3, 5); g.stroke(); break;
    case 'bell': g.fillStyle = '#7fe6ff'; g.strokeStyle = '#123a48'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-5, 4); g.quadraticCurveTo(-3.6, -6, 0, -6.5); g.quadraticCurveTo(3.6, -6, 5, 4); g.closePath(); g.fill(); g.stroke(); break;
    case 'trader':
      g.fillStyle = '#ffd36a'; g.strokeStyle = '#3a2614'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-3, -3); g.quadraticCurveTo(-8, 6, 0, 6); g.quadraticCurveTo(8, 6, 3, -3); g.lineTo(4, -6); g.lineTo(-4, -6); g.closePath(); g.fill(); g.stroke(); break;
    case 'well': g.fillStyle = '#6ac8ff'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 4.5, 0, 7); g.fill(); g.stroke(); break;
    case 'relic': g.fillStyle = '#ffd36a'; g.strokeStyle = '#3a2614'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 0); g.lineTo(0, 6); g.lineTo(-4, 0); g.closePath(); g.fill(); g.stroke(); break;
    case 'nest': g.fillStyle = '#9a30ff'; g.strokeStyle = '#0c0a10'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 3 : 6.5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); break;
    case 'memory': g.fillStyle = '#fff1c8'; g.strokeStyle = '#6a5a3a'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, 3, 0, 7); g.fill(); g.stroke(); break;
    case 'stone': case 'stoneOn':
      g.fillStyle = kind === 'stoneOn' ? '#9ffcf0' : '#6c6878'; g.strokeStyle = '#10282a'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -7); g.lineTo(4, 0); g.lineTo(0, 7); g.lineTo(-4, 0); g.closePath(); g.fill(); g.stroke(); break;
    case 'view': g.fillStyle = '#ffd77a'; g.strokeStyle = '#3a2a10'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(0, 0, 6, 3.6, 0, 0, 7); g.fill(); g.stroke(); break;
    case 'seed': g.fillStyle = '#ff7fae'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.stroke(); break;
  }
}
