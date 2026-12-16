import { noise2, inRavine } from './map';
import { drawMarker, type MapMarker } from './hud';
import { REGIONS, type Region, type RegionId, type Seedstone, type Viewpoint } from './world';

/** Full-screen world map (M): a parchment bake of Verdant Reach, clouds over unexplored regions,
 *  quest markers, Seedstones to travel to and viewpoints. Baked once; fog redrawn only when it changes. */
const X0 = -48, Z0 = -48, SIZE = 108, N = 216;
const $ = (id: string) => document.getElementById(id)!;

export interface MapView {
  px: number; pz: number; facing: number;
  markers: MapMarker[];
  stones: Seedstone[]; views: Viewpoint[];
  revealed: Set<RegionId>;
  /** Why travel is not possible right now, or null. */
  blocked: string | null;
  travel: (s: Seedstone) => void;
}

export class WorldMap {
  private canvas = $('wmCanvas') as HTMLCanvasElement;
  private g = this.canvas.getContext('2d')!;
  private base: HTMLCanvasElement | null = null;
  private fog = document.createElement('canvas');
  private region = new Uint8Array(N * N);
  private fogKey = '';
  private view: MapView | null = null;
  private sel: Seedstone | null = null;
  private hover: Seedstone | null = null;
  private s = 1; private ox = 0; private oy = 0;

  constructor(private walkable: (x: number, z: number) => boolean) {
    this.canvas.addEventListener('pointermove', (e) => {
      const h = this.pick(e.offsetX, e.offsetY);
      if (h !== this.hover) { this.hover = h; this.canvas.style.cursor = h ? 'pointer' : ''; this.draw(); }
    });
    this.canvas.addEventListener('click', (e) => { this.select(this.pick(e.offsetX, e.offsetY)); });
    $('wmGo').addEventListener('click', () => this.go());
  }

  get isOpen() { return !!this.view; }

  open(v: MapView) {
    this.view = v;
    this.sel = null;
    if (!this.base) this.bake();
    $('worldmap').classList.remove('hidden');
    this.resize();
    this.select(null);
  }

  close() { this.view = null; $('worldmap').classList.add('hidden'); }

  /** Enter or E travels to the selected stone. */
  go() {
    const v = this.view, s = this.sel;
    if (!v || !s || !s.awake || v.blocked) return;
    v.travel(s);
  }

  resize() {
    if (!this.view) return;
    const dpr = Math.min(2, devicePixelRatio), w = innerWidth, h = innerHeight;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.s = Math.min(w, h - 120) / SIZE;
    this.ox = (w - SIZE * this.s) / 2; this.oy = (h - SIZE * this.s) / 2 + 10;
    this.draw();
  }

  private sx(x: number) { return this.ox + (x - X0) * this.s; }
  private sy(z: number) { return this.oy + (z - Z0) * this.s; }

  private pick(mx: number, my: number) {
    let best: Seedstone | null = null, bd = 16;
    for (const st of this.view?.stones ?? []) {
      const d = Math.hypot(mx - this.sx(st.x), my - this.sy(st.z));
      if (d < bd) { bd = d; best = st; }
    }
    return best;
  }

  private select(st: Seedstone | null) {
    const v = this.view;
    if (!v) return;
    this.sel = st;
    const info = $('wmInfo'), go = $('wmGo') as HTMLButtonElement;
    if (!st) {
      info.textContent = 'Click a Seedstone to travel';
      go.classList.add('hidden');
    } else {
      const r = REGIONS.find((q) => q.id === st.region)!;
      info.innerHTML = `<b>Seedstone · ${r.name}</b><span>${!st.awake ? 'Dormant. Reach it on foot to awaken it.' : v.blocked ?? 'Awakened. Travel here in a breath of light.'}</span>`;
      go.classList.toggle('hidden', !st.awake || !!v.blocked);
    }
    this.draw();
  }

  /** Terrain, water, forest and region borders, once. */
  private bake() {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!, img = g.createImageData(N, N), d = img.data;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = X0 + ((i + 0.5) / N) * SIZE, z = Z0 + ((j + 0.5) / N) * SIZE, o = (j * N + i) * 4;
        this.region[j * N + i] = REGIONS.findIndex((r) => r.inside(x, z));
        const n = noise2(x * 0.35, z * 0.35), n2 = noise2(x * 1.3 + 9, z * 1.3);
        let r: number, gg: number, b: number;
        if (this.walkable(x, z)) { const k = 0.92 + n2 * 0.1; r = 226 * k; gg = 212 * k; b = 168 * k; }
        else if (inRavine(x, z)) { r = 70 + n2 * 20; gg = 128 + n2 * 24; b = 150 + n2 * 20; }
        else { const k = 0.7 + n * 0.45 + n2 * 0.15; r = 46 * k; gg = 82 * k; b = 52 * k; }
        d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
      }
    // Region borders: darken a pixel whose right or lower neighbour belongs to another region.
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const k = j * N + i, a = this.region[k];
        if (a !== this.region[k + 1] || a !== this.region[k + N]) { const o = k * 4; d[o] *= 0.55; d[o + 1] *= 0.5; d[o + 2] *= 0.45; }
      }
    g.putImageData(img, 0, 0);
    this.base = c;
    this.fog.width = this.fog.height = N;
  }

  /** Clouds over every region not yet revealed. */
  private bakeFog(revealed: Set<RegionId>) {
    const key = [...revealed].sort().join();
    if (key === this.fogKey) return;
    this.fogKey = key;
    const g = this.fog.getContext('2d')!, img = g.createImageData(N, N), d = img.data;
    const open = REGIONS.map((r) => revealed.has(r.id));
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = X0 + (i / N) * SIZE, z = Z0 + (j / N) * SIZE, o = (j * N + i) * 4;
        // Sample the region a little off the pixel so the cloud edge billows instead of following straight borders.
        const jx = (noise2(x * 0.16, z * 0.16) - 0.5) * 9, jz = (noise2(x * 0.16 + 31, z * 0.16) - 0.5) * 9;
        const ri = this.walkable(x, z) ? this.region[j * N + i] : REGIONS.findIndex((r) => r.inside(x + jx, z + jz));
        if (open[ri]) continue;
        const n = noise2(x * 0.12, z * 0.12) * 0.6 + noise2(x * 0.4 + 5, z * 0.4) * 0.4;
        const v = 196 + n * 50;
        d[o] = v; d[o + 1] = v + 4; d[o + 2] = v + 12; d[o + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  }

  draw() {
    const v = this.view, g = this.g;
    if (!v || !this.base) return;
    const W = innerWidth, H = innerHeight, k = SIZE * this.s;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(14,20,16,.88)'; g.fillRect(0, 0, W, H);
    // Map sheet with a soft shadow and a gilded frame.
    g.save();
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 30;
    g.fillStyle = '#1c2a1e'; g.fillRect(this.ox - 6, this.oy - 6, k + 12, k + 12);
    g.restore();
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, this.ox, this.oy, k, k);
    this.bakeFog(v.revealed);
    g.save(); g.beginPath(); g.rect(this.ox, this.oy, k, k); g.clip(); g.filter = `blur(${this.s * 0.9}px)`; // soft cloud edges instead of blocky region borders
    g.drawImage(this.fog, this.ox, this.oy, k, k);
    g.restore();
    g.strokeStyle = '#d8c08a'; g.lineWidth = 2; g.strokeRect(this.ox - 4, this.oy - 4, k + 8, k + 8);

    const open = (x: number, z: number) => v.revealed.has(REGIONS.find((r) => r.inside(x, z))!.id);
    // Region names.
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of REGIONS) this.label(r, v.revealed.has(r.id));
    // Quest markers in explored land.
    for (const m of v.markers) {
      if (m.kind === 'enemy' || !open(m.x, m.z)) continue;
      g.save(); g.translate(this.sx(m.x), this.sy(m.z)); g.scale(1.35, 1.35); drawMarker(g, m.kind); g.restore();
    }
    for (const vp of v.views) if (open(vp.x, vp.z)) this.eye(this.sx(vp.x), this.sy(vp.z), vp.used);
    for (const st of v.stones) this.stone(st, st === this.sel || st === this.hover);
    // Wren.
    g.save();
    g.translate(this.sx(v.px), this.sy(v.pz));
    g.rotate(Math.PI - v.facing);
    g.shadowColor = '#000'; g.shadowBlur = 6;
    g.fillStyle = '#fff6d8'; g.strokeStyle = '#1b2a1f'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  private label(r: Region, on: boolean) {
    const g = this.g, x = this.sx(r.label[0]), y = this.sy(r.label[1]);
    const fs = Math.max(12, Math.min(20, this.s * 2.6));
    g.font = `italic 700 ${fs}px 'Palatino Linotype', Palatino, Georgia, serif`;
    g.lineWidth = 4; g.strokeStyle = on ? 'rgba(20,28,20,.85)' : 'rgba(80,88,96,.5)';
    g.fillStyle = on ? '#fff3cf' : 'rgba(120,128,138,.9)';
    const t = on ? r.name : '? ? ?';
    g.strokeText(t, x, y); g.fillText(t, x, y);
  }

  private stone(st: Seedstone, hot: boolean) {
    const g = this.g, x = this.sx(st.x), y = this.sy(st.z), r = hot ? 10 : 8;
    g.save();
    g.translate(x, y);
    if (st.awake) { g.shadowColor = '#7ff6e6'; g.shadowBlur = 14; }
    g.fillStyle = st.awake ? '#9ffcf0' : '#6c6878'; g.strokeStyle = st.awake ? '#0f3a3a' : '#25222c'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -r * 1.3); g.lineTo(r * 0.75, 0); g.lineTo(0, r * 1.3); g.lineTo(-r * 0.75, 0); g.closePath(); g.fill(); g.stroke();
    g.shadowBlur = 0;
    if (st === this.sel) { g.strokeStyle = '#fff3cf'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * 1.9, 0, Math.PI * 2); g.stroke(); }
    g.restore();
  }

  private eye(x: number, y: number, used: boolean) {
    const g = this.g;
    g.save(); g.translate(x, y);
    g.fillStyle = used ? '#ffd77a' : 'rgba(255,215,122,.35)'; g.strokeStyle = '#3a2a10'; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(0, 0, 9, 5.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#3a2a10'; g.beginPath(); g.arc(0, 0, 2.4, 0, Math.PI * 2); g.fill();
    g.restore();
  }
}

