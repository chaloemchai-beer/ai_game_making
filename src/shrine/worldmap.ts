import { noise2, inRavine, groundHeight, pathAmount, shapeDist, trailDist, OPEN, CAMPS, LANDMARK_CLEAR, DEAD_GROVE, S } from './map';
import type { MapMarker } from './hud';
import { tr } from './i18n';
import { CITIES, CITY_LIST } from './cities';
import { DOORS, type Place } from './zones/portal';
import { REGIONS, type Region, type RegionId, type Seedstone, type Viewpoint } from './world';

/** Full-screen world map (M): a painted relief of Verdant Reach you can drag and zoom, round badge icons,
 *  cloud over unexplored regions, a card for whatever is selected and a legend.
 *  The painting is baked once in small slices while the title screen is up; opening only composites it. */
const X0 = -OPEN - 8, Z0 = -OPEN - 8, SIZE = (OPEN + 8) * 2, PX = 3, N = SIZE * PX, FN = 160, FS = SIZE / FN;
const $ = (id: string) => document.getElementById(id)!;

/** World area the painting covers: x0, z0, size (metres). The map itself works in plan units; `open` converts. */
export const MAP_AREA = [X0 * S, Z0 * S, SIZE * S] as const;

export interface MapView {
  px: number; pz: number; facing: number;
  markers: MapMarker[];
  stones: Seedstone[]; views: Viewpoint[];
  revealed: Set<RegionId>;
  /** Current objective: text, and the spots it points at. */
  goal: { text: string; at: { x: number; z: number }[] };
  /** Why travel is not possible right now, or null. */
  blocked: string | null;
  /** Steps straight into the village or a city; null until Wren has been there. */
  enter: (to: Place) => (() => void) | null;
  saved: (to: Place) => boolean;
  travel: (s: Seedstone) => void;
}

type Icon = 'stone' | 'stoneOn' | 'beacon' | 'beaconOn' | 'cave' | 'village' | 'city' | 'view' | 'relic' | 'nest' | 'memory' | 'boss' | 'bell' | 'camp';
interface Pin { x: number; z: number; icon: Icon; title: string; text: string; stone?: Seedstone; to?: Place }
/** Name, description and the zoom from which the icon shows (small finds stay hidden on the overview). */
const INFO: Record<Icon, [string, string, number]> = {
  stone: ['Dormant Seedstone', 'Reach it on foot to awaken it.', 0],
  stoneOn: ['Seedstone', 'Awakened. You can travel here.', 0],
  beacon: ['Ancient Beacon', 'Still smothered by the Blight. Awaken all three to open the way to the Ancient Tree.', 0],
  beaconOn: ['Ancient Beacon', 'Awakened. Its light holds the Blight back.', 0],
  cave: ['Rootbound Hollow', 'A cave under the roots. Something glows deep inside.', 0],
  village: ['Mossbrook', 'A portal to a hidden village where nothing hunts. Oren trades here, and the well heals.', 0],
  city: ['City portal', 'A portal to one of the four cities round the Ancient Tree.', 0],
  view: ['Viewpoint', 'Take in the view to reveal the lands around it.', 0],
  relic: ['Sunstone', 'Sealed behind black thorns until every Blight Nest is gone.', 1.5],
  nest: ['Blight Nest', 'Breeds slimes. Destroy it.', 1.5],
  memory: ['Lost Memory', 'A keepsake of the world before.', 1.5],
  bell: ['Tide Bell', 'Ring all three to wake the Heart of the Mere.', 0],
  camp: ['Blight Camp', 'Clear it out to unlock its chest.', 0],
  boss: ['Blight Core', 'The heart of the Blight.', 0],
};
/** Painted ground per region: open land, then forest. */
const PAINT: Record<RegionId, [number, number, number, number, number, number]> = {
  hollow: [214, 205, 178, 98, 112, 104], dawn: [232, 214, 160, 132, 146, 88], ashen: [196, 188, 186, 118, 112, 118],
  thorn: [206, 214, 214, 92, 118, 122], river: [204, 220, 188, 92, 136, 112], rusted: [222, 190, 152, 136, 126, 90], moss: [190, 208, 160, 84, 120, 84], frost: [232, 238, 244, 172, 190, 204], weald: [190, 198, 178, 98, 120, 100], downs: [226, 214, 150, 148, 152, 84], march: [228, 198, 148, 164, 128, 78], mere: [226, 226, 212, 84, 130, 134],
};
const LABEL: Record<RegionId, [number, number]> = {
  hollow: [-2.5, -9], dawn: [4, 37], ashen: [-30, 6.5], thorn: [0, -41], river: [29, 12.5], rusted: [-25, 38], moss: [-27, -29], mere: [39.5, 43.5], frost: [-30, -88], weald: [-76, 14], downs: [-26, 92], march: [58, -62],
};

export class WorldMap {
  private canvas = $('wmCanvas') as HTMLCanvasElement;
  private g = this.canvas.getContext('2d')!;
  readonly base = document.createElement('canvas');
  private fog = document.createElement('canvas');
  private img: ImageData;
  private row = 0;
  private h0 = new Float32Array(N); // heights of the row above, for the relief shading
  private fogKey = '';
  private view: MapView | null = null;
  private pins: Pin[] = [];
  private sel: Pin | null = null;
  private hover: Pin | null = null;
  private zoom = 1; private cx = 6; private cz = 6; private s = 1;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private raf = 0;

  constructor() {
    this.base.width = this.base.height = N;
    this.fog.width = this.fog.height = FN;
    this.img = this.base.getContext('2d')!.createImageData(N, N);
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY, moved: false }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (d) {
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true; d.x = e.clientX; d.y = e.clientY;
        this.cx -= dx / this.s; this.cz -= dy / this.s;
        this.fit();
      }
      this.hover = this.pick(e.offsetX, e.offsetY);
      c.style.cursor = d?.moved ? 'grabbing' : this.hover ? 'pointer' : 'grab';
    });
    c.addEventListener('pointerup', (e) => { if (this.drag && !this.drag.moved) this.select(this.pick(e.offsetX, e.offsetY)); this.drag = null; });
    c.addEventListener('pointercancel', () => { this.drag = null; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0012), e.offsetX, e.offsetY); }, { passive: false });
    $('wmIn').addEventListener('click', () => this.zoomBy(1.4));
    $('wmOut').addEventListener('click', () => this.zoomBy(1 / 1.4));
    $('wmGo').addEventListener('click', () => this.go());
    $('wmPlacesBtn').addEventListener('click', () => $('wmPlaceList').classList.toggle('shut'));
    for (const el of document.querySelectorAll<HTMLCanvasElement>('#wmLegend canvas')) {
      const g = el.getContext('2d')!;
      el.width = el.height = 48; g.translate(24, 24); g.scale(1.5, 1.5);
      badge(g, el.dataset.icon as Icon, 12);
    }
    const slice = () => { const end = performance.now() + 7; while (this.row < N && performance.now() < end) this.paintRow(); if (this.row < N) window.setTimeout(slice, 8); };
    window.setTimeout(slice, 1500);
  }

  get ready() { return this.row >= N; }
  get isOpen() { return !!this.view; }

  open(v: MapView) {
    v = { ...v, px: v.px / S, pz: v.pz / S, goal: { text: v.goal.text, at: v.goal.at.map((q) => ({ x: q.x / S, z: q.z / S })) } };
    while (this.row < N) this.paintRow();
    this.view = v;
    this.zoom = 1.7; this.cx = v.px; this.cz = v.pz;
    this.pins = [];
    for (const m of v.markers) {
      if (!(m.kind in INFO) || m.kind === 'stone' || m.kind === 'stoneOn' || m.kind === 'view' || m.kind === 'boss') continue;
      const icon = m.kind as Icon;
      if (m.to && m.to !== 'village') { const c = CITIES[m.to]; this.pins.push({ x: m.x / S, z: m.z / S, icon, to: m.to, title: c.name, text: v.saved(m.to) ? 'The city is at peace. The portal leads back out' : c.sub }); continue; }
      this.pins.push({ x: m.x / S, z: m.z / S, icon, to: m.to, title: INFO[icon][0], text: INFO[icon][1] });
    }
    for (const w of v.views) this.pins.push({ x: w.x / S, z: w.z / S, icon: 'view', title: w.name, text: w.used ? 'You have taken in this view.' : INFO.view[1] });
    for (const st of v.stones) {
      const icon = st.awake ? 'stoneOn' : 'stone', name = REGIONS.find((r) => r.id === st.region)!.name;
      this.pins.push({ x: st.x / S, z: st.z / S, icon, title: name, text: INFO[icon][1], stone: st });
    }
    $('wmGoal').textContent = tr(v.goal.text);
    this.listPlaces();
    $('wmPlaceList').classList.toggle('shut', innerWidth < innerHeight * 1.25);
    $('worldmap').classList.remove('hidden');
    this.resize();
    this.select(null);
    const loop = () => { if (!this.view) return; this.draw(performance.now() / 1000); this.raf = requestAnimationFrame(loop); };
    cancelAnimationFrame(this.raf);
    loop();
  }

  close() { this.view = null; this.sel = this.hover = null; this.drag = null; cancelAnimationFrame(this.raf); $('worldmap').classList.add('hidden'); }

  /** Travel to the selected Seedstone, if allowed. */
  go() {
    const v = this.view, st = this.sel?.stone;
    const to = this.sel?.to, enter = to && v && !v.blocked ? v.enter(to) : null;
    if (enter) { enter(); return; }
    if (v && st?.awake && !v.blocked) v.travel(st);
  }

  resize() {
    if (!this.view) return;
    const dpr = Math.min(2, devicePixelRatio), w = innerWidth, h = innerHeight;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fit();
  }

  private zoomBy(k: number, mx = innerWidth / 2, my = innerHeight / 2) {
    const wx = this.cx + (mx - innerWidth / 2) / this.s, wz = this.cz + (my - innerHeight / 2) / this.s;
    this.zoom = Math.min(6, Math.max(1, this.zoom * k));
    this.fit();
    this.cx = wx - (mx - innerWidth / 2) / this.s; this.cz = wz - (my - innerHeight / 2) / this.s; // keep the point under the cursor
    this.fit();
  }

  /** Scale from zoom, and keep the map on screen. */
  private fit() {
    this.s = (Math.min(innerWidth, innerHeight) / SIZE) * this.zoom;
    const keep = (c: number, lo: number, px: number) => { const half = Math.min(SIZE / 2, px / 2 / this.s); return Math.min(lo + SIZE - half, Math.max(lo + half, c)); };
    this.cx = keep(this.cx, X0, innerWidth); this.cz = keep(this.cz, Z0, innerHeight);
  }

  private sx(x: number) { return innerWidth / 2 + (x - this.cx) * this.s; }
  private sy(z: number) { return innerHeight / 2 + (z - this.cz) * this.s; }
  /** Every place Wren can walk into, in travel order, with what is known of it. */
  private listPlaces() {
    const v = this.view!, ol = $('wmPlaceList');
    ol.innerHTML = '';
    const row = (name: string, note: string, seen: boolean, pick: () => void) => {
      const li = document.createElement('li'), i = document.createElement('i');
      li.textContent = tr(name); i.textContent = tr(note); li.append(i); li.classList.toggle('seen', seen);
      li.addEventListener('click', pick); ol.append(li);
    };
    const go = (p: Pin) => () => { this.zoom = Math.max(this.zoom, 2.6); this.cx = p.x; this.cz = p.z; this.fit(); this.select(p); };
    for (const p of this.pins.filter((q) => q.stone)) { const on = v.revealed.has(p.stone!.region); row(p.title, p.stone!.awake ? 'Travel' : on ? 'Visited' : 'Not visited', on, go(p)); }
    for (const p of this.pins.filter((q) => q.icon === 'cave' || q.to)) row(p.title, p.icon === 'village' ? 'Trader' : p.icon === 'city' ? (v.saved(p.to!) ? 'Saved' : v.enter(p.to!) ? 'Travel' : 'City') : 'Cave', true, go(p));
    for (const p of this.pins.filter((q) => q.icon === 'view')) row(p.title, 'Viewpoint', v.views.some((w) => w.used && w.name === p.title), go(p));
  }

  private open_(x: number, z: number) { return this.view!.revealed.has(REGIONS.find((r) => r.inside(x, z))!.id); }
  private shown(p: Pin) { return INFO[p.icon][2] ? this.zoom >= INFO[p.icon][2] && this.open_(p.x, p.z) : true; }

  private pick(mx: number, my: number) {
    let best: Pin | null = null, bd = 20;
    for (const p of this.pins) {
      if (!this.shown(p)) continue;
      const d = Math.hypot(mx - this.sx(p.x), my - this.sy(p.z)) - (p.stone ? 5 : 0); // a stone wins a near tie
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  private select(p: Pin | null) {
    const v = this.view;
    if (!v) return;
    this.sel = p;
    $('wmPanel').classList.toggle('hidden', !p);
    if (!p) return;
    const st = p.stone;
    $('wmKind').textContent = p.title === INFO[p.icon][0] ? '' : tr(INFO[p.icon][0]);
    $('wmName').textContent = tr(p.title);
    const can = !!st?.awake || (!!p.to && !!v.enter(p.to));
    $('wmText').textContent = tr(can && v.blocked ? v.blocked : p.text);
    $('wmGo').classList.toggle('hidden', !can || !!v.blocked);
  }

  /** One pixel row of the painting. */
  private paintRow() {
    const j = this.row++, d = this.img.data, z = Z0 + (j + 0.5) / PX;
    let left = 0;
    for (let i = 0; i < N; i++) {
      const x = X0 + (i + 0.5) / PX, o = (j * N + i) * 4;
      // Region tint, sampled a little off the pixel so neighbouring colours melt instead of meeting in a line.
      const jx = (noise2(x * 0.2, z * 0.2) - 0.5) * 7, jz = (noise2(x * 0.2 + 31, z * 0.2) - 0.5) * 7;
      const P = PAINT[REGIONS.find((r) => r.inside(x + jx, z + jz))!.id];
      const n = noise2(x * 0.5, z * 0.5), fine = noise2(x * 2.2 + 9, z * 2.2), h = groundHeight(x, z), wd = trailDist(x, z, false);
      const up = j ? this.h0[i] : h, relief = Math.max(-0.28, Math.min(0.28, ((h - (i ? left : h)) + (h - up)) * -0.55));
      left = h; this.h0[i] = h;
      let r: number, g: number, b: number;
      if (inRavine(x, z) && wd > 0) {
        const bank = Math.min(1, Math.max(0, 2.6 - Math.abs(x - 15.1)) / 0.9), w = 0.94 + 0.1 * noise2(x * 1.2, z * 0.4);
        r = (206 - 108 * bank) * w; g = (226 - 46 * bank) * w; b = (222 - 18 * bank) * w;
      } else if (wd < 0 || shapeDist(x, z) < 0) {
        const path = pathAmount(x, z) * 0.16, k = 0.95 + n * 0.06 + fine * 0.03 + path;
        r = P[0] * k; g = P[1] * k; b = P[2] * k;
        if (wd > -0.3 && wd < 0) { r *= 0.74; g *= 0.7; b *= 0.66; } // inked shoreline
      } else {
        const k = (0.9 + n * 0.16 + fine * 0.08 + relief) * (1 - 0.3 * Math.exp(-wd * 0.8)); // shaded foot of the woods
        r = P[3] * k; g = P[4] * k; b = P[5] * k;
      }
      // The sheet dissolves into cloud at its rim.
      const rim = Math.min(x - X0, X0 + SIZE - x, z - Z0, Z0 + SIZE - z) - noise2(x * 0.25 + 3, z * 0.25) * 5;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255 * Math.min(1, Math.max(0, rim / 3));
    }
    if (this.row === N) this.finish();
  }

  /** Trees, roofs and landmark sketches over the finished ground. */
  private finish() {
    const g = this.base.getContext('2d')!;
    g.putImageData(this.img, 0, 0);
    this.img = new ImageData(1, 1);
    g.scale(PX, PX); g.translate(-X0, -Z0);
    g.globalCompositeOperation = 'source-atop';
    let seed = 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let z = Z0; z < Z0 + SIZE; z += 2.5)
      for (let x = X0; x < X0 + SIZE; x += 2.5) {
        const tx = x + rnd() * 2, tz = z + rnd() * 2, r = 0.8 + rnd() * 0.5;
        if (shapeDist(tx, tz) < 2.6 || Math.abs(tx - 15.1) < 4 || rnd() < 0.25) continue;
        if (LANDMARK_CLEAR.some(([lx, lz, lr]) => Math.hypot(tx - lx, tz - lz) < lr)) continue;
        const P = PAINT[REGIONS.find((q) => q.inside(tx, tz))!.id], dead = Math.hypot(tx - DEAD_GROVE.x, tz - DEAD_GROVE.z) < DEAD_GROVE.r;
        const dot = (ox: number, oz: number, rr: number, k: number) => { g.fillStyle = `rgba(${P[3] * k | 0},${P[4] * k | 0},${P[5] * k | 0},.9)`; g.beginPath(); g.arc(tx + ox, tz + oz, rr, 0, 7); g.fill(); };
        dot(0.25, 0.3, r, 0.58); dot(0, 0, dead ? r * 0.6 : r, 0.86); dot(-r * 0.25, -r * 0.3, r * 0.5, 1.12);
      }
    this.cityArt(g);
    // The Ancient Tree's crown, seen from above.
    for (const [k, c] of [[1, 'rgba(40,30,58,.45)'], [0.92, '#4b3f66'], [0.62, '#5f5180'], [0.3, '#7767a0']] as const) {
      g.fillStyle = c; g.beginPath();
      for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, r = 6.6 * k * (1 + 0.1 * Math.sin(a * 7) + 0.05 * Math.sin(a * 13)), q = k === 1 ? 0.7 : 0; g.lineTo(Math.cos(a) * r + q, Math.sin(a) * r + q); }
      g.fill();
    }
    for (const [x, z] of CAMPS) { g.strokeStyle = 'rgba(70,40,60,.8)'; g.lineWidth = 0.6; g.setLineDash([1.2, 0.8]); g.beginPath(); g.arc(x, z, 7.6, 0, 7); g.stroke(); g.setLineDash([]); }
    // Riverbend's stone ring and Thornspire's horns.
    g.strokeStyle = '#6d7670'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(41, -8); g.lineTo(41, 8); g.stroke();
    g.fillStyle = '#3b3550';
    for (const [x, z, , ] of LANDMARK_CLEAR.slice(0, 5)) { g.beginPath(); g.moveTo(x - 1.3, z + 1.4); g.quadraticCurveTo(x - 0.9, z - 2, x + 0.8, z - 3.6); g.quadraticCurveTo(x + 0.4, z - 0.8, x + 1.5, z + 1.4); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The four cities, sketched at the corners of the sheet where their skylines stand, a dotted way from each door. */
  private cityArt(g: CanvasRenderingContext2D) {
    g.lineJoin = 'round';
    for (const c of CITY_LIST) {
      const x = Math.sign(c.far.x) * 78, z = Math.sign(c.far.z) * 74, [deep, mid, pale] = c.light.map((v) => `#${v.toString(16).padStart(6, '0')}`), d = DOORS.find((q) => q.to === c.id)!, dx = d.x / S, dz = d.z / S;
      g.strokeStyle = pale; g.globalAlpha = 0.75; g.lineWidth = 0.8; g.setLineDash([1.6, 1.8]); g.beginPath(); g.moveTo(dx, dz); g.quadraticCurveTo((dx + x) / 2 + 8, (dz + z) / 2 - 6, x, z); g.stroke(); g.setLineDash([]);
      const halo = g.createRadialGradient(x, z, 2, x, z, 19); halo.addColorStop(0, pale); halo.addColorStop(0.5, mid); halo.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.5; g.fillStyle = halo; g.beginPath(); g.arc(x, z, 19, 0, 7); g.fill(); g.globalAlpha = 1;
      g.strokeStyle = deep; g.lineWidth = 0.55;
      const block = (bx: number, w: number, h: number, kind: number) => {
        const u = x + bx, b = z + 8; g.fillStyle = kind % 2 ? pale : mid; g.beginPath();
        if (c.id === 'old') { g.rect(u - w / 2, b - h, w, h); } else if (c.id === 'mere') { g.moveTo(u - w / 2, b); g.lineTo(u - w / 2, b - h * 0.7); g.arc(u, b - h * 0.7, w / 2, Math.PI, 0); g.lineTo(u + w / 2, b); g.closePath(); }
        else if (c.id === 'fire') { g.moveTo(u - w * 0.7, b); g.lineTo(u - w * 0.35, b - h * 0.8); g.lineTo(u, b - h); g.lineTo(u + w * 0.35, b - h * 0.8); g.lineTo(u + w * 0.7, b); g.closePath(); } else { g.moveTo(u - w / 2, b); g.lineTo(u - w * 0.4, b - h * 0.6); g.lineTo(u, b - h * 1.15); g.lineTo(u + w * 0.4, b - h * 0.6); g.lineTo(u + w / 2, b); g.closePath(); }
        g.fill(); g.stroke();
      };
      [[-11, 4, 7], [9.5, 4.4, 8], [-7, 4.4, 12], [5.6, 4, 13], [-2.6, 4.6, 16], [1.6, 4.4, 19], [-9, 3.4, 5], [7.4, 3.6, 6]].forEach(([bx, w, h], i) => block(bx, w, h, i));
    }
  }

  /** Cloud over every region not yet revealed, softened by two box-blur passes and by upscaling. */
  private bakeFog(revealed: Set<RegionId>) {
    const key = [...revealed].sort().join();
    if (key === this.fogKey) return;
    this.fogKey = key;
    let a = new Float32Array(FN * FN), b = new Float32Array(FN * FN);
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
      const x = X0 + (i + 0.5) * FS, z = Z0 + (j + 0.5) * FS, jx = (noise2(x * 0.16, z * 0.16) - 0.5) * 8, jz = (noise2(x * 0.16 + 31, z * 0.16) - 0.5) * 8;
      a[j * FN + i] = revealed.has(REGIONS.find((r) => r.inside(x + jx, z + jz))!.id) ? 0 : 1;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
        let s = 0, c = 0;
        for (let v = Math.max(0, j - 1); v <= Math.min(FN - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(FN - 1, i + 1); u++) { s += a[v * FN + u]; c++; }
        b[j * FN + i] = s / c;
      }
      [a, b] = [b, a];
    }
    const g = this.fog.getContext('2d')!, img = g.createImageData(FN, FN), d = img.data;
    for (let k = 0; k < a.length; k++) {
      const x = k % FN, z = (k / FN) | 0, v = 150 + (noise2(x * 0.1, z * 0.1) * 0.65 + noise2(x * 0.3 + 5, z * 0.3) * 0.35) * 70;
      const rim = Math.min(x, FN - 1 - x, z, FN - 1 - z) * FS - noise2(x * 0.25 + 3, z * 0.25) * 5;
      d[k * 4] = v; d[k * 4 + 1] = v + 10; d[k * 4 + 2] = v + 22; d[k * 4 + 3] = a[k] * 118 * Math.min(1, Math.max(0, rim / 3));
    }
    g.putImageData(img, 0, 0);
  }

  private draw(t: number) {
    const v = this.view, g = this.g;
    if (!v) return;
    const W = innerWidth, H = innerHeight, k = SIZE * this.s, ox = this.sx(X0), oy = this.sy(Z0);
    const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
    bg.addColorStop(0, '#5b6d7c'); bg.addColorStop(1, '#27313d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this.base, ox, oy, k, k);
    this.bakeFog(v.revealed);
    g.drawImage(this.fog, ox, oy, k, k);

    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of REGIONS) this.label(r, v.revealed.has(r.id));
    for (const c of CITY_LIST) this.name(tr(c.name), Math.sign(c.far.x) * 78, Math.sign(c.far.z) * 74 + 12, true);
    // Where to go next: a slow golden pulse under the icon.
    for (const q of v.goal.at) {
      const x = this.sx(q.x), y = this.sy(q.z), p = (t * 0.6) % 1;
      g.strokeStyle = `rgba(255,214,110,${1 - p})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 15 + p * 17, 0, 7); g.stroke();
      g.fillStyle = 'rgba(255,214,110,.28)'; g.beginPath(); g.arc(x, y, 21, 0, 7); g.fill();
    }
    for (const p of this.pins) {
      if (!this.shown(p)) continue;
      const hot = p === this.sel || p === this.hover, x = this.sx(p.x), y = this.sy(p.z);
      g.save(); g.translate(x, y);
      if (p === this.sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([7, 5]); g.lineDashOffset = -t * 10; g.beginPath(); g.arc(0, 0, 21, 0, 7); g.stroke(); g.setLineDash([]); }
      if (hot) g.scale(1.18, 1.18);
      badge(g, p.icon, p.stone ? 13 : INFO[p.icon][2] > 1 ? 10 : 12);
      g.restore();
    }
    if (this.hover && this.hover !== this.sel) this.tip(this.hover);

    // Wren: arrow with a view cone.
    g.save();
    g.translate(this.sx(v.px), this.sy(v.pz)); g.rotate(Math.PI - v.facing);
    const cone = g.createRadialGradient(0, 0, 4, 0, 0, 46);
    cone.addColorStop(0, 'rgba(120,220,255,.65)'); cone.addColorStop(1, 'rgba(120,220,255,0)');
    g.fillStyle = cone; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 46, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.fill();
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6;
    g.fillStyle = '#37b8ff'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  private label(r: Region, on: boolean) {
    const [lx, lz] = LABEL[r.id];
    this.name(tr(r.name), lx, lz, on);
  }
  private name(text: string, lx: number, lz: number, on: boolean) {
    const g = this.g, x = this.sx(lx), y = this.sy(lz), fs = Math.max(11, Math.min(24, this.s * 3));
    g.font = `500 ${on ? fs : fs * 0.8}px Trirong, Georgia, serif`;
    g.lineJoin = 'round'; g.lineWidth = 4;
    g.strokeStyle = on ? 'rgba(52,44,34,.72)' : 'rgba(60,74,88,.55)'; g.fillStyle = on ? '#fffaf0' : 'rgba(240,246,250,.9)';
    g.strokeText(text, x, y); g.fillText(text, x, y);
  }

  private tip(p: Pin) {
    const g = this.g, x = this.sx(p.x), y = this.sy(p.z) - 30;
    g.font = "600 13px Sarabun, sans-serif";
    const name = tr(p.title), w = g.measureText(name).width + 20;
    g.fillStyle = 'rgba(32,38,50,.92)'; g.beginPath(); g.roundRect(x - w / 2, y - 13, w, 25, 6); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, x, y);
  }
}

const RING: Partial<Record<Icon, string>> = { stoneOn: '#63e6da', stone: '#9aa3b2', beacon: '#d3a2ff', beaconOn: '#8dffc8', view: '#ffd77a', bell: '#7fe6ff', camp: '#e0526e', nest: '#e0526e', relic: '#ffd36a', memory: '#e9dcc0' };
/** Round map badge, centred on the origin: dark disc, coloured rim, white glyph. */
function badge(g: CanvasRenderingContext2D, icon: Icon, r: number) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 5; g.shadowOffsetY = 1;
  g.fillStyle = icon === 'stoneOn' ? '#14666c' : icon === 'nest' ? '#5a1f36' : '#333d52';
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = RING[icon] ?? '#f2ead6'; g.lineWidth = 2.2; g.stroke();
  g.scale(r / 12, r / 12);
  g.fillStyle = g.strokeStyle = icon === 'stone' ? '#b9c1cd' : '#fff'; g.lineWidth = 1.8; g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  switch (icon) {
    case 'stone': case 'stoneOn': for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? 2.3 : i % 4 ? 5 : 8; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); break;
    case 'beacon': case 'beaconOn': g.moveTo(0, -7); g.bezierCurveTo(6, -1, 5, 5.5, 0, 6); g.bezierCurveTo(-5, 5.5, -5, 1, -2.4, -1.6); g.bezierCurveTo(-1.6, 0, -0.6, -2.5, 0, -7); g.fill(); break;
    case 'bell': g.moveTo(-6, 4); g.quadraticCurveTo(-4.2, -6.5, 0, -7); g.quadraticCurveTo(4.2, -6.5, 6, 4); g.closePath(); g.fill(); g.beginPath(); g.arc(0, 5.6, 1.7, 0, 7); g.fill(); break;
    case 'cave': g.moveTo(-6, 5); g.bezierCurveTo(-6, -8, 6, -8, 6, 5); g.lineTo(2.6, 5); g.bezierCurveTo(2.6, -1.5, -2.6, -1.5, -2.6, 5); g.closePath(); g.fill(); break;
    case 'city': g.rect(-6, -1, 3.4, 6.5); g.rect(-1.7, -7, 3.4, 12.5); g.rect(2.6, -3.5, 3.4, 9); g.fill(); break;
    case 'village': g.moveTo(0, -6.5); g.lineTo(6.5, -0.5); g.lineTo(4.6, -0.5); g.lineTo(4.6, 5.5); g.lineTo(-4.6, 5.5); g.lineTo(-4.6, -0.5); g.lineTo(-6.5, -0.5); g.closePath(); g.fill(); break;
    case 'view': g.moveTo(-7, 0); g.quadraticCurveTo(0, -7.5, 7, 0); g.quadraticCurveTo(0, 7.5, -7, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 2.2, 0, 7); g.fill(); break;
    case 'relic': g.arc(0, 0, 3, 0, 7); g.fill(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * 4.8, Math.sin(a) * 4.8); g.lineTo(Math.cos(a) * 7, Math.sin(a) * 7); g.stroke(); } break;
    case 'memory': g.rect(-4, -5, 8, 10); g.stroke(); g.beginPath(); g.moveTo(-1.8, -1.5); g.lineTo(1.8, -1.5); g.moveTo(-1.8, 1.5); g.lineTo(1.8, 1.5); g.stroke(); break;
    default: for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, q = i % 2 ? 3.2 : 7; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill();
  }
  g.restore();
}
