import * as THREE from 'three';
import { tr } from './i18n';
import { drawMarker, type MapMarker } from './hud';
import type { City } from './cities';

const $ = (id: string) => document.getElementById(id)!;
const N = 1024;
const NAMES: Partial<Record<MapMarker['kind'], string>> = { exit: 'Portal', nest: 'Blight Nest', bell: 'Tide Bell', beacon: 'Fire to light', memory: 'Keepsake', stoneOn: 'City pillar', stone: 'City pillar', enemy: 'Foe' };

/** Photographs a city from straight above and inks it like a chart. `size` is the width covered, in metres; `roofs` (metres)
 *  are drawn over as blocks, for a city whose roofs have gone to weeds. */
export function drawCity(renderer: THREE.WebGLRenderer, scene: THREE.Scene, size: number, tone: number, roofs: { x: number; z: number; w: number; d: number }[] = []) {
  const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 1, 400), fog = scene.fog, hidden: THREE.Object3D[] = [];
  cam.position.set(0, 200, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  // Sky, sparks and glows have no place on a chart.
  scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (o.visible && ((o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (m && !Array.isArray(m) && (m.side === THREE.BackSide || m.blending === THREE.AdditiveBlending)))) { o.visible = false; hidden.push(o); } });
  scene.fog = null;
  const suns: [THREE.DirectionalLight, number][] = []; // its shadow only covers the ground round Wren
  scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight) { suns.push([l, l.shadow.intensity]); l.shadow.intensity = 0; } });
  const rt = new THREE.WebGLRenderTarget(N, N, { samples: 4 }), keep = renderer.getRenderTarget(), px = new Uint8Array(N * N * 4);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px); renderer.setRenderTarget(keep); rt.dispose();
  for (const [l, v] of suns) l.shadow.intensity = v;
  scene.fog = fog; for (const o of hidden) o.visible = true;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!, img = g.createImageData(N, N), d = img.data, T = new THREE.Color(tone).convertLinearToSRGB(), L = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) L[i] = Math.min(1, (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255) ** 0.4545;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = (N - 1 - y) * N + x, o = (y * N + x) * 4, l = L[a], edge = Math.min(1, (Math.abs(l - L[Math.min(N * N - 1, a + 1)]) + Math.abs(l - L[Math.max(0, a - N)])) * 3.2), r = Math.hypot(x - N / 2, y - N / 2) / (N / 2), fade = Math.min(1, Math.max(0, (1 - r) / 0.1));
    for (let k = 0; k < 3; k++) { const v = Math.min(1, px[a * 4 + k] / 255) ** 0.4545, paper = [0.93, 0.87, 0.75][k], ink = [T.r, T.g, T.b][k]; d[o + k] = 255 * (v * 0.62 + paper * (0.14 + 0.3 * l) + ink * 0.05) * (1 - edge * 0.5); }
    d[o + 3] = 255 * fade;
  }
  g.putImageData(img, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  for (const b of roofs) {
    const k = N / size, w = b.w * k, h = b.d * k, x = N / 2 + b.x * k - w / 2, y = N / 2 + b.z * k - h / 2;
    g.fillStyle = 'rgba(40,30,24,.4)'; g.fillRect(x + 4, y + 4, w, h); g.fillStyle = '#b9a68c'; g.fillRect(x, y, w, h); g.fillStyle = '#cfbd9f'; g.fillRect(x + 4, y + 4, w - 8, h - 8); g.strokeStyle = '#4c3c30'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
  }
  return c;
}

/** The map of the city Wren is in (M). Until she has touched the city's pillar it is only mist, with the way to it. */
export class CityMap {
  open = false;
  private canvas = $('cmCanvas') as HTMLCanvasElement;
  onClose: () => void = () => {}; onWorld: () => void = () => {};
  constructor() { $('cmClose').addEventListener('click', () => this.onClose()); $('cmWorld').addEventListener('click', () => this.onWorld()); }

  show(v: { city: City; chart: HTMLCanvasElement | null; size: number; marks: MapMarker[]; px: number; pz: number; facing: number; goal: string }) {
    this.open = true; $('citymap').classList.remove('hidden');
    $('cmName').textContent = tr(v.city.name); $('cmGoal').textContent = tr(v.chart ? v.goal : 'Reach the pillar at the heart of the city to reveal its map');
    const css = Math.min(innerHeight * 0.86, innerWidth * 0.94), R = Math.min(2, devicePixelRatio) * css, g = this.canvas.getContext('2d')!, k = R / v.size, at = (x: number, z: number): [number, number] => [(x + v.size / 2) * k, (z + v.size / 2) * k], u = R / 820;
    this.canvas.width = this.canvas.height = R; this.canvas.style.width = this.canvas.style.height = `${css}px`;
    const bg = g.createRadialGradient(R / 2, R / 2, 0, R / 2, R / 2, R / 2); bg.addColorStop(0, '#59626c'); bg.addColorStop(0.92, '#39424c'); bg.addColorStop(1, 'rgba(40,48,56,0)');
    g.fillStyle = bg; g.fillRect(0, 0, R, R);
    if (v.chart) { g.imageSmoothingQuality = 'high'; g.drawImage(v.chart, 0, 0, R, R); }
    else for (let i = 0; i < 60; i++) { const a = i * 2.4, q = Math.sqrt(i / 60) * R * 0.44, x = R / 2 + Math.cos(a) * q, y = R / 2 + Math.sin(a) * q, h = g.createRadialGradient(x, y, 0, x, y, R * 0.11); h.addColorStop(0, 'rgba(176,186,194,.2)'); h.addColorStop(1, 'rgba(176,186,194,0)'); g.fillStyle = h; g.fillRect(x - R * 0.11, y - R * 0.11, R * 0.22, R * 0.22); }
    g.textAlign = 'center'; g.font = `500 ${15 * u}px Sarabun, "Noto Sans Thai", sans-serif`; g.lineJoin = 'round';
    const named = new Set(['exit', 'nest', 'bell', 'beacon', 'stone', 'stoneOn']);
    for (const m of v.marks) {
      if (!v.chart && m.kind !== 'exit' && m.kind !== 'stone') continue;
      const [x, y] = at(m.x, m.z); g.save(); g.translate(x, y); g.scale(u * 1.9, u * 1.9); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 4; drawMarker(g, m.kind); g.restore();
      if (named.has(m.kind)) { const t = tr(NAMES[m.kind] ?? ''); g.lineWidth = 4 * u; g.strokeStyle = 'rgba(20,18,14,.85)'; g.fillStyle = '#fff8e8'; g.strokeText(t, x, y + 27 * u); g.fillText(t, x, y + 27 * u); }
    }
    const [x, y] = at(v.px, v.pz);
    g.save(); g.translate(x, y); g.rotate(Math.PI - v.facing); g.scale(u * 1.1, u * 1.1); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6; g.fillStyle = '#37b8ff'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  hide() { this.open = false; $('citymap').classList.add('hidden'); }
}
