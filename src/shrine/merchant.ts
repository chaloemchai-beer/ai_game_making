import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { toStandard } from './pbr';
import { Rig } from './rig';
import { tr } from './i18n';
import { CALM, OFFER } from './monstermoves';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface } from './forest';
import { haloTexture, Kit } from './kit';
import { buildWare } from './wares';

/** Height of the stands on the counter, metres. */
const SHELF = 1.115;

/** Oren, a druid who trades what they gather for the shards left by slain Blight. They keep a stall in Mossbrook,
 *  the one place nothing hunts. This file holds their stock, the purse, the trade window and their body. */
export interface Ware { id: string; name: string; text: string; cost: number; /** How many can be bought (default once). */ stock?: number }
export const WARES: Ware[] = [
  { id: 'tonic', name: 'Honeyroot Tonic', text: 'Restores 2 hearts. Carry up to 3 and drink with T.', cost: 4, stock: 99 },
  { id: 'ember', name: 'Bloom Ember', text: 'Fills Verdant Judgment at once.', cost: 6, stock: 99 },
  { id: 'sketch', name: "Wanderer's Sketch", text: 'Wakes every Seedstone, so you can travel anywhere.', cost: 8 },
  { id: 'boots', name: 'Windleaf Boots', text: 'Walk and run 15% faster.', cost: 12 },
  { id: 'charm', name: 'Heartwood Charm', text: 'One more heart, for good.', cost: 16 },
  { id: 'whet', name: 'Sunlit Whetstone', text: 'Every blow lands half again as hard.', cost: 20 },
];
export const MAX_TONICS = 3;

/** What Wren carries between places. */
export class Purse {
  shards = 0; tonics = 0;
  readonly owned = new Set<string>();
  /** Multiplies her blows once Cinderhold's heart is hers. */
  ember = 1;
  /** Grows with Wren's level (progress.ts). */
  might = 1;
  get power() { return (this.owned.has('whet') ? 1.5 : 1) * this.ember * this.might; }
  get stride() { return this.owned.has('boots') ? 1.15 : 1; }
  reset() { this.shards = 0; this.tonics = 0; this.ember = 1; this.owned.clear(); }
  /** Why this can't be bought right now, or null. */
  refuse(w: Ware): string | null {
    if (this.owned.has(w.id)) return 'Yours';
    if (w.id === 'tonic' && this.tonics >= MAX_TONICS) return 'Bag full';
    return this.shards < w.cost ? `Need ${w.cost - this.shards} more` : null;
  }
}

const $ = (id: string) => document.getElementById(id)!;
/** Trade window: click, or WASD and E. */
export class Shop {
  open = false;
  private sel = 0;
    /** Called with the ware under the cursor, so the stall can hold it up. */
  onPick: (i: number) => void = () => {};
  /** Picture of a ware. */
  picture: (id: string) => string = () => '';
  constructor(private purse: Purse, private bought: (w: Ware) => void, private denied: () => void) {
    $('shopClose').addEventListener('click', () => this.onClose()); $('shopBuy').addEventListener('click', () => this.buy());
    $('shopList').addEventListener('click', (e) => { const li = (e.target as HTMLElement).closest<HTMLElement>('li'); if (li) { this.sel = +li.dataset.i!; this.mark(); this.buy(); } });
    $('shopList').addEventListener('pointermove', (e) => { const li = (e.target as HTMLElement).closest<HTMLElement>('li'); if (li && +li.dataset.i! !== this.sel) { this.sel = +li.dataset.i!; this.mark(); } });
  }
  onClose: () => void = () => {};
  show() { this.open = true; this.sel = 0; $('shop').classList.remove('hidden'); this.draw(); }
  hide() { this.open = false; $('shop').classList.add('hidden'); }
  key(code: string) {
    const step = { KeyW: -3, ArrowUp: -3, KeyS: 3, ArrowDown: 3, KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 }[code]; // the list is three across
    if (step) { this.sel = (this.sel + step + WARES.length) % WARES.length; this.mark(); }
    else if (code === 'KeyE' || code === 'Enter' || code === 'Space') this.buy();
    else if (code === 'Escape') this.onClose();
  }
  private buy() {
    const w = WARES[this.sel];
    if (this.purse.refuse(w)) { this.denied(); this.mark(); return; }
    this.purse.shards -= w.cost;
    if (w.id === 'tonic') this.purse.tonics++; else if (!w.stock) this.purse.owned.add(w.id);
    this.bought(w);
    this.draw();
  }
  private mark() {
    const w = WARES[this.sel], no = this.purse.refuse(w);
    [...$('shopList').children].forEach((li, i) => li.classList.toggle('on', i === this.sel));
    $('shopName').textContent = tr(w.name); $('shopText').textContent = tr(w.text);
    $('shopNo').textContent = no ? tr(no) : ''; $('shopBuy').classList.toggle('no', !!no);
    this.onPick(this.sel);
  }
  private draw() {
    $('shopPurse').textContent = `${this.purse.shards}`;
    $('shopList').innerHTML = WARES.map((w, i) => `<li data-i="${i}" class="${this.purse.refuse(w) ? 'no' : ''}"><img src="${this.picture(w.id)}" alt=""><b>${tr(w.name)}</b>${this.purse.owned.has(w.id) ? `<em>${tr('Yours')}</em>` : `<strong><svg><use href="#i-shard"/></svg>${w.cost}</strong>`}</li>`).join('');
    this.mark();
  }
}

let proto: Promise<THREE.Object3D> | null = null;
/** Loads once, then every visit clones it. */
const loadDruid = () => (proto ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/druid.glb`).then((g) => {
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = toStandard(m.material as THREE.Material); m.castShadow = true; m.frustumCulled = false; } });
  return g.scene;
}));

/** Oren and their stall: a timber booth with a striped awning, shelves of jars, and every ware set out on the counter.
 *  Metres; local +Z is the front. */
export class Merchant {
  readonly obj = new THREE.Group();
  private stall = new THREE.Group();
  private rig: Rig | null = null;
  private lamp = new THREE.PointLight(0xffc070, 16, 9, 1.7);
  private goods: { id: string; m: THREE.Group; x: number; k: number; spin: number }[] = [];
  private halo: THREE.Sprite;
  private sel = -1;
  private near = 0;
  private gone = false;

  /** `face`: the way the stall looks out. `owned`: wares already sold. */
  constructor(scene: THREE.Scene, x: number, z: number, private face: number, private owned: ReadonlySet<string>) {
    const stall = this.stall;
    stall.position.set(x, 0, z); stall.rotation.y = face;
    this.build();
    // The wares, each on its own turned stand.
    WARES.forEach((w, i) => {
      const m = buildWare(w.id), gx = -1.55 + i * 0.62;
      m.position.set(gx, SHELF, 1.2); m.scale.setScalar(1.25);
      stall.add(m); this.goods.push({ id: w.id, m, x: gx, k: 0, spin: -0.2 });
    });
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffc870, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.halo.scale.setScalar(2.6); stall.add(this.halo);
    this.lamp.position.set(0, 2.35, 1.9); stall.add(this.lamp);
    this.obj.position.set(x + Math.cos(face) * 0.45, 0.1, z - Math.sin(face) * 0.45); this.obj.rotation.y = face; // a step to the right, so a ware held up never hides them
    scene.add(stall, this.obj);
    void loadDruid().then((p) => {
      if (this.gone) return;
      const m = clone(p);
      m.updateMatrixWorld(true);
      let top = 0, low = 0;
      m.traverse((o) => { if (o.name.endsWith('HeadTop_End')) top = o.getWorldPosition(new THREE.Vector3()).y; if (o.name.endsWith('LeftToeBase')) low = o.getWorldPosition(new THREE.Vector3()).y; });
      m.scale.multiplyScalar(1.85 / Math.max(0.01, top - low));
      this.obj.add(m);
      this.rig = new Rig(m);
      this.rig.want.set(CALM); this.rig.update(0, Infinity);
    });
  }

  /** Breathes, watches Wren, and holds out a hand when they come close. */
  update(dt: number, t: number, kp: { x: number; z: number }) {
    const dx = kp.x - this.obj.position.x, dz = kp.z - this.obj.position.z, d = Math.hypot(dx, dz);
    this.lamp.intensity = 15 + Math.sin(t * 2.3) * 0.5 + Math.sin(t * 3.7) * 0.3;
    this.show(dt, t);
    this.near += ((d < 4.5 ? 1 : 0) - this.near) * Math.min(1, dt * 4);
    const to = d < 9 ? Math.atan2(dx, dz) : this.face, off = Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(to - this.face), Math.cos(to - this.face))));
    const want = this.face + off;
    this.obj.rotation.y += Math.atan2(Math.sin(want - this.obj.rotation.y), Math.cos(want - this.obj.rotation.y)) * Math.min(1, dt * 3);
    const R = this.rig;
    if (!R) return;
    for (let i = 0; i < R.want.length; i++) R.want[i] = CALM[i] + (OFFER[i] - CALM[i]) * this.near;
    R.want[2] += Math.sin(t * 1.5) * 0.03; R.want[5] += Math.sin(t * 1.5 + 0.4) * 0.03; R.want[6] += Math.sin(t * 0.6) * 0.12 * (1 - this.near); R.want[36] += Math.sin(t * 0.7) * 0.025;
    R.want[16] += Math.sin(t * 2.2) * 0.12 * this.near; // the open hand beckons
    R.update(dt, 8);
  }
  /** The booth's own shadow is in the baked light already. */
  still() { this.stall.traverse((o) => { o.castShadow = false; }); }
  /** Holds up a ware (or none, with -1). */
  pick(i: number) { this.sel = i; }
  private show(dt: number, t: number) {
    let lit = 0;
    this.goods.forEach((g, i) => {
      const on = i === this.sel;
      g.k += ((on ? 1 : 0) - g.k) * (1 - Math.exp(-dt * 9));
      g.m.visible = on || !this.owned.has(g.id);
      g.spin = on ? g.spin + dt * 1.1 : g.spin + (Math.round(g.spin / 6.2832) * 6.2832 - 0.2 - g.spin) * Math.min(1, dt * 5);
      const k = g.k, e = k * k * (3 - 2 * k);
      g.m.position.set(g.x + (-0.55 - g.x) * e, SHELF + e * (0.36 + Math.sin(t * 1.8) * 0.025), 1.2 + e * 0.75);
      g.m.rotation.y = g.spin; g.m.scale.setScalar(1.25 + e * 0.85);
      if (k > lit) { lit = k; this.halo.position.set(g.m.position.x, g.m.position.y + 0.42, g.m.position.z - 0.55); }
    });
    (this.halo.material as THREE.SpriteMaterial).opacity = lit * 0.42;
  }
  /** Where the camera stands to look over the counter, leaving room for the trade window on the right. */
  view(pos: THREE.Vector3, look: THREE.Vector3, aspect: number) {
    const off = aspect > 1.15 ? 1.45 * Math.min(1.25, aspect / 1.78) : 0, far = aspect > 1.15 ? 7 : 8;
    this.stall.localToWorld(pos.set(off + 0.35, 1.95, far)); this.stall.localToWorld(look.set(off, aspect > 1.15 ? 1.42 : 0.35, 0.6)); // tall windows put the trade below
  }
  dispose() { this.gone = true; }

  private build() {
    const wood = new Kit(surface('bark'), 0.12), kit = new Kit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.05);
    const OAK = 0x9a6a3e, DARK = 0x6a4628, PALE = 0xb98a56;
    for (let i = 0; i < 9; i++) wood.box(i % 2 ? OAK : PALE, 0.52, 0.1, 3, -2.1 + i * 0.525, 0.06, 0.35); // floor
    for (const sx of [-1, 1]) { wood.box(DARK, 0.17, 2.75, 0.17, sx * 2.2, 1.4, 1.62); wood.box(DARK, 0.17, 3.45, 0.17, sx * 2.2, 1.72, -1.02); wood.pole(DARK, [sx * 2.2, 2.2, 1.62], [sx * 1.7, 2.72, 1.62], 0.05); wood.box(DARK, 0.13, 0.13, 2.9, sx * 2.2, 3.03, 0.3, 0.24); }
    wood.box(DARK, 4.7, 0.16, 0.16, 0, 2.74, 1.62); wood.box(DARK, 4.7, 0.16, 0.16, 0, 3.38, -1.02);
    // Counter: planked front, thick worn top, a green runner with a gold hem.
    for (let i = 0; i < 12; i++) wood.box(i % 3 ? OAK : PALE, 0.335, 0.86, 0.07, -1.87 + i * 0.34, 0.53, 1.5);
    wood.box(DARK, 4.16, 0.1, 0.1, 0, 0.2, 1.54); wood.box(DARK, 4.16, 0.1, 0.1, 0, 0.82, 1.54);
    for (const sx of [-1, 1]) wood.box(OAK, 0.07, 0.86, 0.62, sx * 2, 0.53, 1.2);
    wood.box(PALE, 4.4, 0.09, 0.86, 0, 1, 1.2);
    kit.box(0x2f6b4c, 3.9, 0.02, 0.5, 0, 1.055, 1.2); kit.box(0xd9b25c, 3.94, 0.015, 0.05, 0, 1.06, 0.97); kit.box(0xd9b25c, 3.94, 0.015, 0.05, 0, 1.06, 1.43);
    WARES.forEach((_, i) => kit.add(new THREE.CylinderGeometry(0.19, 0.23, 0.05, 20), 0x5c3a22, -1.55 + i * 0.62, 1.09, 1.2));
    // Awning: cream and green stripes, sagging between its beams, with a scalloped hem.
    const N = 14;
    for (let i = 0; i < N; i++) {
      const x0 = -2.55 + (i / N) * 5.1, w = 5.1 / N, c = i % 2 ? 0x3f8a5c : 0xf2e6c8, pos: number[] = [], idx: number[] = [], M = 8;
      for (let j = 0; j <= M; j++) { const t = j / M, y = 3.5 - t * 0.78 - Math.sin(t * Math.PI) * 0.13, z = -1.2 + t * 3.35; pos.push(x0, y, z, x0 + w, y, z); if (j < M) { const k = j * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
      const b = pos.length / 3; // the hem: a straight drop, then a half round
      for (let j = 0; j <= 6; j++) { const a = (j / 6) * Math.PI; pos.push(x0 + w / 2 - Math.cos(a) * w / 2, 2.72 - 0.16 - Math.sin(a) * 0.13, 2.16); }
      pos.push(x0, 2.72, 2.15, x0 + w, 2.72, 2.15);
      idx.push(b + 7, b, b + 8, b + 8, b, b + 6); for (let j = 1; j < 6; j++) idx.push(b, b + j, b + j + 1);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      kit.add(g, c);
    }
    // Back wall: boards, two shelves, jars and books.
    for (let i = 0; i < 12; i++) wood.box(i % 2 ? 0x7c5232 : 0x8a5e3a, 0.36, 2.3, 0.06, -1.98 + i * 0.36, 1.25, -1.0);
    for (const y of [1.25, 1.95]) wood.box(PALE, 4.2, 0.06, 0.36, 0, y, -0.8);
    const JAR = [0xd8862c, 0x4f9a8a, 0xb8423a, 0x7a5aa8, 0xe0c25a, 0x5f8f46, 0x3f6fa0];
    let k = 0;
    for (const y of [1.28, 1.98]) for (let i = 0; i < 11; i++) {
      const jx = -1.9 + i * 0.38; k++;
      if (Math.abs(jx) < 0.42 && y < 1.5) continue; // Oren stands here
      if (k % 5 === 0) { for (let b = 0; b < 4; b++) kit.box(JAR[(k + b) % 7], 0.06, 0.25 + (b % 3) * 0.03, 0.2, jx - 0.11 + b * 0.068, y + 0.14, -0.8, 0, 0, b === 3 ? -0.18 : 0); continue; }
      const h = 0.15 + (k % 3) * 0.05, r = 0.085 + (k % 2) * 0.02;
      kit.add(new THREE.LatheGeometry([[0.001, 0], [r, 0.01], [r * 1.12, h * 0.5], [r * 0.95, h], [r * 0.55, h + 0.04], [r * 0.55, h + 0.07], [0.001, h + 0.07]].map(([a, b]) => new THREE.Vector2(a, b)), 12), JAR[k % 7], jx, y, -0.78);
      kit.add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.05, 10), 0xc9a774, jx, y + h + 0.085, -0.78);
    }
    // Herbs drying from the beam, and the shop's sign.
    for (let i = 0; i < 9; i++) { const hx = -1.95 + i * 0.49, c = [0x6f9a48, 0x9a86c8, 0xd8a84a, 0x5f8a52][i % 4]; kit.pole(0xc9a774, [hx, 2.74, 1.45], [hx, 2.55, 1.45], 0.008, 0.008, 4); for (let q = 0; q < 6; q++) kit.add(new THREE.ConeGeometry(0.035, 0.32, 5), c, hx + Math.sin(q * 1.05) * 0.05, 2.4, 1.45 + Math.cos(q * 1.05) * 0.05, Math.PI + Math.cos(q * 1.05) * 0.22, 0, Math.sin(q * 1.05) * 0.22); }
    wood.box(DARK, 1.7, 0.62, 0.09, 0, 3.18, 2.06); wood.box(PALE, 1.52, 0.46, 0.05, 0, 3.18, 2.1);
    for (const sx of [-0.7, 0.7]) kit.pole(0x3a3026, [sx, 3.48, 2.06], [sx, 3.2, 1.2], 0.015);
    kit.add(new THREE.OctahedronGeometry(0.13, 0), 0x52d8c4, 0, 3.18, 2.13, 0, 0, 0, 0.9, 1.4, 0.4);
    for (const sx of [-1, 1]) for (let q = 0; q < 3; q++) kit.add(new THREE.SphereGeometry(0.075, 8, 6), 0x5f9a48, sx * (0.3 + q * 0.13), 3.18 + (q % 2) * 0.07, 2.12, 0, 0, sx * 0.9, 1, 0.5, 0.3);
    // Around the booth: crates of fruit, a barrel of staves, sacks, pots of flowers.
    for (const [cx, cz, r, cols] of [[-2.95, 1.1, 0.2, [0xd8452c, 0xe86a34]], [2.95, 0.7, -0.25, [0xe8b13a, 0xf0c85a]], [-3.0, 0.25, 0.05, [0x7aa83e, 0x94c04e]]] as [number, number, number, number[]][]) {
      for (const [dx, dz, w, d] of [[0, 0.27, 0.72, 0.05], [0, -0.27, 0.72, 0.05], [0.34, 0, 0.05, 0.5], [-0.34, 0, 0.05, 0.5]]) for (const y of [0.12, 0.3]) wood.box(PALE, w, 0.14, d, cx + dx * Math.cos(r) + dz * Math.sin(r), y, cz - dx * Math.sin(r) + dz * Math.cos(r), 0, r);
      for (let q = 0; q < 12; q++) kit.add(new THREE.SphereGeometry(0.095, 9, 7), cols[q % 2], cx + ((q % 4) - 1.5) * 0.16, 0.37 + (q % 3) * 0.03, cz + (Math.floor(q / 4) - 1) * 0.15);
    }
    wood.add(new THREE.LatheGeometry([[0.24, 0], [0.31, 0.25], [0.31, 0.5], [0.25, 0.78]].map(([a, b]) => new THREE.Vector2(a, b)), 14), OAK, 2.95, 0.02, 1.6);
    for (const y of [0.2, 0.6]) kit.add(new THREE.TorusGeometry(0.305, 0.02, 5, 18), 0x4a4038, 2.95, y, 1.6, Math.PI / 2);
    for (let q = 0; q < 5; q++) wood.pole([DARK, PALE, OAK][q % 3], [2.95 + Math.sin(q) * 0.1, 0.5, 1.6 + Math.cos(q) * 0.1], [2.95 + Math.sin(q * 1.3) * 0.3, 1.65 + (q % 3) * 0.16, 1.6 + Math.cos(q * 1.3) * 0.22], 0.022, 0.03);
    for (const [px, pz, c] of [[-2.55, 1.95, 0xf08aa8], [2.5, 2.1, 0xf0c04a], [-3.1, 1.85, 0xa88ae0]] as const) {
      kit.add(new THREE.LatheGeometry([[0.001, 0], [0.13, 0], [0.19, 0.24], [0.21, 0.26], [0.17, 0.26], [0.001, 0.22]].map(([a, b]) => new THREE.Vector2(a, b)), 14), 0xb5653a, px, 0, pz);
      for (let q = 0; q < 16; q++) { const a = q * 2.4, r = 0.05 + (q % 4) * 0.05; kit.add(new THREE.ConeGeometry(0.035, 0.26, 4), 0x5c9440, px + Math.cos(a) * r, 0.36, pz + Math.sin(a) * r, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); if (q % 2) kit.add(new THREE.IcosahedronGeometry(0.055, 0), c, px + Math.cos(a) * r * 1.7, 0.47 + (q % 3) * 0.05, pz + Math.sin(a) * r * 1.7, 0, a, 0, 1, 0.6, 1); }
    }
    // Two lanterns at the front posts.
    const fire: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) {
      kit.pole(0x3a3026, [sx * 2.2, 2.5, 1.7], [sx * 2.2, 2.5, 2.1], 0.02); kit.add(new THREE.ConeGeometry(0.17, 0.13, 6), 0x3a3026, sx * 2.2, 2.4, 2.1); kit.add(new THREE.CylinderGeometry(0.12, 0.13, 0.04, 6), 0x3a3026, sx * 2.2, 2.02, 2.1);
      for (let q = 0; q < 6; q++) { const a = (q / 6) * 6.283; kit.pole(0x3a3026, [sx * 2.2 + Math.cos(a) * 0.12, 2.02, 2.1 + Math.sin(a) * 0.12], [sx * 2.2 + Math.cos(a) * 0.13, 2.36, 2.1 + Math.sin(a) * 0.13], 0.009, 0.009, 4); }
      fire.push(new THREE.CapsuleGeometry(0.075, 0.12, 4, 10).translate(sx * 2.2, 2.19, 2.1));
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffb050, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); h.position.set(sx * 2.2, 2.2, 2.2); h.scale.setScalar(1.1); this.stall.add(h);
    }
    this.stall.add(new THREE.Mesh(mergeGeometries(fire)!, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc870).multiplyScalar(1.8) })));
    wood.build(this.stall); kit.build(this.stall);
  }
}
