import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _v = new THREE.Vector3();

/** Many small painted parts, merged into one mesh. Colours live on the vertices, with a little shade toward the foot. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  /** Where parts are put, in the space of the finished mesh. */
  readonly at = new THREE.Matrix4();
  constructor(private mat: THREE.Material, private jitter = 0.08) {}
  add(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, had = g.attributes.color as THREE.BufferAttribute | undefined;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    _c.set(color).multiplyScalar(1 + (Math.random() - 0.5) * this.jitter * 2);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r * (had ? had.getX(i) : 1); col[i * 3 + 1] = _c.g * (had ? had.getY(i) : 1); col[i * 3 + 2] = _c.b * (had ? had.getZ(i) : 1); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).premultiply(this.at));
    this.parts.push(g);
    if (g !== geo) geo.dispose();
    return this;
  }
  box(color: number, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  /** A round beam from one point to another. */
  pole(color: number, a: [number, number, number], b: [number, number, number], r: number, r2 = r, seg = 7) {
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _v.length(), g = new THREE.CylinderGeometry(r2, r, len, seg);
    g.applyQuaternion(_q.setFromUnitVectors(_p.set(0, 1, 0), _v.normalize()));
    return this.add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  build(parent: THREE.Object3D, shadow = true) {
    if (!this.parts.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.parts)!, this.mat);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
}

/** Soft round glow, for halos around flames. */
let halo: THREE.Texture | null = null;
export function haloTexture() {
  if (halo) return halo;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.42)'); r.addColorStop(0.6, 'rgba(255,255,255,.1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return (halo = new THREE.CanvasTexture(c));
}
