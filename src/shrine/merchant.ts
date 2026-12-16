import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { toStandard } from './pbr';
import { Rig } from './rig';
import { tr } from './i18n';
import { CALM, OFFER } from './monstermoves';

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
  get power() { return this.owned.has('whet') ? 1.5 : 1; }
  get stride() { return this.owned.has('boots') ? 1.15 : 1; }
  reset() { this.shards = 0; this.tonics = 0; this.owned.clear(); }
  /** Why this can't be bought right now, or null. */
  refuse(w: Ware): string | null {
    if (this.owned.has(w.id)) return 'Yours';
    if (w.id === 'tonic' && this.tonics >= MAX_TONICS) return 'Bag full';
    return this.shards < w.cost ? `Need ${w.cost - this.shards} more` : null;
  }
}

const $ = (id: string) => document.getElementById(id)!;
/** Trade window: click, or W/S and E. */
export class Shop {
  open = false;
  private sel = 0;
  constructor(private purse: Purse, private bought: (w: Ware) => void, private denied: () => void) {
    $('shopClose').addEventListener('click', () => this.onClose());
    $('shopList').addEventListener('click', (e) => { const li = (e.target as HTMLElement).closest<HTMLElement>('li'); if (li) { this.sel = +li.dataset.i!; this.buy(); } });
    $('shopList').addEventListener('pointermove', (e) => { const li = (e.target as HTMLElement).closest<HTMLElement>('li'); if (li && +li.dataset.i! !== this.sel) { this.sel = +li.dataset.i!; this.mark(); } });
  }
  onClose: () => void = () => {};
  show() { this.open = true; this.sel = 0; $('shop').classList.remove('hidden'); this.draw(); }
  hide() { this.open = false; $('shop').classList.add('hidden'); }
  key(code: string) {
    if (code === 'KeyW' || code === 'ArrowUp') { this.sel = (this.sel + WARES.length - 1) % WARES.length; this.mark(); }
    else if (code === 'KeyS' || code === 'ArrowDown') { this.sel = (this.sel + 1) % WARES.length; this.mark(); }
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
  private mark() { [...$('shopList').children].forEach((li, i) => li.classList.toggle('on', i === this.sel)); }
  private draw() {
    $('shopPurse').textContent = `${this.purse.shards}`;
    $('shopList').innerHTML = WARES.map((w, i) => {
      const no = this.purse.refuse(w);
      return `<li data-i="${i}" class="${no ? 'no' : ''}"><div><b>${tr(w.name)}</b><span>${tr(w.text)}</span></div><em>${no ? tr(no) : ''}</em><strong>${w.cost}</strong></li>`;
    }).join('');
    this.mark();
  }
}

let proto: Promise<THREE.Object3D> | null = null;
/** Loads once, then every visit clones it. */
const loadDruid = () => (proto ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/druid.glb`).then((g) => {
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = toStandard(m.material as THREE.Material); m.castShadow = true; m.frustumCulled = false; } });
  return g.scene;
}));

export class Merchant {
  readonly obj = new THREE.Group();
  private rig: Rig | null = null;
  private lamp = new THREE.PointLight(0xffc070, 14, 9, 1.7);
  private flame: THREE.Mesh;
  private near = 0;
  private gone = false;

  /** `face`: the way the stall looks out. */
  constructor(scene: THREE.Scene, x: number, z: number, private face: number) {
    const stall = new THREE.Group();
    stall.position.set(x, 0, z); stall.rotation.y = face;
    const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    const wood = mat(0x6b4c30), cloth = mat(0x7c4a3a), trim = mat(0xc9a45c), leaf = mat(0x5f8a48), glass = new THREE.MeshBasicMaterial({ color: 0xffd48a });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(px, py, pz); o.rotation.set(0, ry, rz); o.castShadow = o.receiveShadow = true; stall.add(o); return o; };
    // A rug with their wares, two crates, a leaf-thatched lean-to and a lantern.
    add(new THREE.BoxGeometry(2.6, 0.04, 1.3), cloth, 0, 0.03, 1.25); add(new THREE.BoxGeometry(2.8, 0.03, 0.12), trim, 0, 0.04, 0.66); add(new THREE.BoxGeometry(2.8, 0.03, 0.12), trim, 0, 0.04, 1.84);
    add(new THREE.BoxGeometry(0.8, 0.6, 0.7), wood, 1.55, 0.3, -0.1, 0.2); add(new THREE.BoxGeometry(0.6, 0.45, 0.55), wood, 1.5, 0.82, -0.1, -0.25);
    for (const sx of [-1.8, 1.9]) add(new THREE.CylinderGeometry(0.06, 0.08, 2.9, 6), wood, sx, 1.45, -0.6);
    const roof = add(new THREE.BoxGeometry(4.3, 0.12, 2), leaf, 0.05, 2.85, -0.35); roof.rotation.x = 0.22;
    for (let i = 0; i < 9; i++) add(new THREE.ConeGeometry(0.2, 0.5, 4), leaf, -1.9 + i * 0.48, 2.5, 0.62, i, Math.PI);
    const pots = [0x9c5a3c, 0x4d7f86, 0x8a7a3a, 0x7a4d7a, 0x5f8a48];
    pots.forEach((c, i) => { add(new THREE.SphereGeometry(0.13, 8, 6), mat(c), -1 + i * 0.5, 0.18, 1.1 + (i % 2) * 0.35); add(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 6), trim, -1 + i * 0.5, 0.33, 1.1 + (i % 2) * 0.35); });
    add(new THREE.BoxGeometry(0.04, 0.5, 0.04), wood, -1.8, 2.35, 0.1);
    this.flame = add(new THREE.OctahedronGeometry(0.16, 0), glass, -1.8, 2, 0.1);
    this.flame.castShadow = false;
    this.lamp.position.set(-1.6, 2, 0.5);
    stall.add(this.lamp);
    this.obj.position.set(x, 0, z); this.obj.rotation.y = face;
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
    this.lamp.intensity = 13 + Math.sin(t * 9) * 1.2 + Math.sin(t * 23) * 0.8;
    this.flame.rotation.y = t;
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
  dispose() { this.gone = true; }
}
