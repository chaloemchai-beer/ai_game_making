import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface } from './forest';
import { groundHeight, noise2, CAMPS, CHESTS, PROPS, S as LAND } from './map';

/** The open country round the old trails: Blight camps that wake as Wren nears, chests, and one far landmark
 *  per region. Camps guard a chest that opens once they are cleared. */
export interface Camp { x: number; z: number; n: number; spitters: number; state: 'asleep' | 'awake' | 'cleared' }
export interface Chest { x: number; z: number; shards: number; tonic: boolean; camp: Camp | null; open: boolean; lidT: number; obj: THREE.Group; lid: THREE.Object3D }

const E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
const M = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz));
let seed = 91;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const part = (g: THREE.BufferGeometry, m: THREE.Matrix4, color: number, rough = 0) => {
  const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position;
  q.deleteAttribute('uv');
  if (rough) for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (noise2(x * 1.7 + y * 2.3, z * 1.9 - y) - 0.5) * rough; p.setXYZ(i, x * k, y, z * k); }
  q.applyMatrix4(m); q.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { C.setHex(color).multiplyScalar(0.82 + 0.34 * noise2(p.getX(i) * 0.8 + p.getY(i) * 0.5, p.getZ(i) * 0.8)); col.set([C.r, C.g, C.b], i * 3); }
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return q;
};

export class Wild {
  readonly camps: Camp[] = CAMPS.map(([x, z, n, spitters]) => ({ x, z, n, spitters, state: 'asleep' }));
  readonly chests: Chest[] = [];
  private near: { o: THREE.Object3D; x: number; z: number; r: number }[] = [];
  private sails!: THREE.Object3D;
  private fires: THREE.Mesh[] = [];
  private fireMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Group) {
    const stone = surface('rock'), wood = surface('bark'), plaster = surface('plaster');
    const put = (parts: THREE.BufferGeometry[], mat: THREE.Material, x: number, z: number, r = 130) => {
      const g = mergeGeometries(parts, false)!; parts.forEach((p) => p.dispose());
      const m = new THREE.Mesh(g, mat); m.position.set(x, groundHeight(x, z), z); m.castShadow = m.receiveShadow = true;
      scene.add(m); this.near.push({ o: m, x, z, r }); return m;
    };

    // Greywatch Weald: a ring of leaning menhirs round an altar.
    { const p: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283, h = 5 + rnd() * 3.4, x = Math.cos(a) * 8.5, z = Math.sin(a) * 8.5, fallen = i === 4 || i === 8; p.push(part(new THREE.BoxGeometry(1.7, h, 1, 3, 8, 2), fallen ? M(x * 1.15, 0.5, z * 1.15, 1, 1, 1, 1.45, a, 0) : M(x, h / 2 - 0.6, z, 1, 1, 1, (rnd() - 0.5) * 0.16, -a, (rnd() - 0.5) * 0.16), 0x8d8f88, 0.35)); if (!fallen) PROPS.push({ x: WEALD.x + x, z: WEALD.z + z, r: 1.1 }); }
      for (const i of [0, 1, 6]) { const a = ((i + 0.5) / 11) * 6.283; p.push(part(new THREE.BoxGeometry(5.6, 0.9, 1.1, 8, 2, 2), M(Math.cos(a) * 8.3, 5.5, Math.sin(a) * 8.3, 1, 1, 1, 0, -a + Math.PI / 2, 0.04), 0x84867f, 0.3)); }
      p.push(part(new THREE.CylinderGeometry(1.6, 1.9, 0.9, 12, 2), M(0, 0.3, 0), 0x9a9b93, 0.2)); PROPS.push({ x: WEALD.x, z: WEALD.z, r: 1.9 });
      put(p, stone, WEALD.x, WEALD.z); }

    // Sunfall Downs: a ruined windmill, sails still turning.
    { const p: THREE.BufferGeometry[] = [part(new THREE.CylinderGeometry(2.3, 3.6, 13, 16, 8), M(0, 6, 0), 0xcfc3a6, 0.08), part(new THREE.CylinderGeometry(2.55, 2.55, 0.4, 16), M(0, 12.5, 0), 0x8a6f4c)];
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; p.push(part(new THREE.BoxGeometry(0.9, 1.5, 0.5), M(Math.sin(a) * (3.1 - i * 0.12), 2 + i * 1.7, Math.cos(a) * (3.1 - i * 0.12), 1, 1, 1, 0, a), 0x3a332b)); }
      put(p, plaster, DOWNS.x, DOWNS.z); PROPS.push({ x: DOWNS.x, z: DOWNS.z, r: 3.7 });
      put([part(new THREE.ConeGeometry(2.9, 3.4, 16, 4), M(0, 14.3, 0), 0x6e5238, 0.1), part(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 8), M(0, 12.8, -2.6, 1, 1, 1, Math.PI / 2), 0x5a4330)], wood, DOWNS.x, DOWNS.z);
      const s: THREE.BufferGeometry[] = [part(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 10), M(0, 0, 0, 1, 1, 1, Math.PI / 2), 0x5a4330)];
      for (let k = 0; k < 4; k++) { const r = M(0, 0, 0, 1, 1, 1, 0, 0, k * Math.PI / 2), add = (g: THREE.BufferGeometry, m: THREE.Matrix4, c: number) => s.push(part(g, r.clone().multiply(m), c)); add(new THREE.BoxGeometry(0.22, 8, 0.16), M(0, 4, 0), 0x5a4330); for (let i = 0; i < 8; i++) if (k !== 2 || i < 3) add(new THREE.BoxGeometry(1.7, 0.1, 0.08), M(0.85, 1.6 + i * 0.85, 0), 0x6b5138); if (k !== 2) add(new THREE.PlaneGeometry(1.5, k === 1 ? 3.2 : 6), M(0.85, k === 1 ? 3 : 4.5, 0.06), 0xb9ad90); }
      const sm = wood.clone(); sm.side = THREE.DoubleSide; sm.onBeforeCompile = wood.onBeforeCompile; sm.customProgramCacheKey = wood.customProgramCacheKey;
      this.sails = put(s, sm, DOWNS.x, DOWNS.z); this.sails.position.y += 12.8; this.sails.position.z -= 3.8; }

    // Amberfell March: a war-blade the height of a tower, driven into the hill.
    { const blade = new THREE.Shape(); blade.moveTo(-1.5, 0); blade.lineTo(-1.25, 17); blade.lineTo(1.25, 17); blade.lineTo(1.5, 0); blade.closePath();
      put([part(new THREE.ExtrudeGeometry(blade, { depth: 0.25, bevelEnabled: true, bevelSize: 0.45, bevelThickness: 0.4, bevelSegments: 1, steps: 1 }), M(0, -2, -0.12), 0x8e979c),
        part(new THREE.BoxGeometry(8.2, 1, 1.5, 10, 1, 1), M(0, 15.5, 0), 0x75624a, 0.1), part(new THREE.CylinderGeometry(0.55, 0.65, 5.4, 10, 5), M(0, 18.6, 0), 0x4a3a2e, 0.08), part(new THREE.DodecahedronGeometry(1.15), M(0, 21.9, 0), 0x86714f),
        ...Array.from({ length: 9 }, (_, i) => part(new THREE.DodecahedronGeometry(1, 0), M(Math.cos(i * 0.7) * (2.4 + rnd()), 0.2, Math.sin(i * 0.7) * (2.4 + rnd()), 0.6 + rnd(), 0.5 + rnd() * 0.5, 0.8, rnd(), i), 0x7b7468, 0.3))], stone, MARCH.x, MARCH.z).rotation.set(0.1, 0.7, 0.14);
      PROPS.push({ x: MARCH.x, z: MARCH.z, r: 2.6 }); }

    // Frostveil Ridge: spars of old ice.
    { const p: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 17; i++) { const a = i * 2.4, d = Math.sqrt(i) * 1.9, h = (11 - d * 0.9) * (0.6 + rnd() * 0.6), r = 0.5 + h * 0.09; p.push(part(new THREE.CylinderGeometry(r * 0.55, r, h, 6).translate(0, h / 2 - 0.6, 0), M(Math.cos(a) * d, 0, Math.sin(a) * d, 1, 1, 1, Math.sin(a) * d * 0.055, a, -Math.cos(a) * d * 0.055), 0x8fc4dc)); p.push(part(new THREE.ConeGeometry(r * 0.55, r * 1.8, 6).translate(0, h - 0.6 + r * 0.9, 0), M(Math.cos(a) * d, 0, Math.sin(a) * d, 1, 1, 1, Math.sin(a) * d * 0.055, a, -Math.cos(a) * d * 0.055), 0xc4e8f5)); }
      put(p, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1, flatShading: true, emissive: 0x16414f, emissiveIntensity: 0.7 }), FROST.x, FROST.z); PROPS.push({ x: FROST.x, z: FROST.z, r: 6.4 }); }

    // Camps: a palisade of blackened stakes round a cold fire.
    this.fireMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0); mv.x += position.x * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uT; varying vec2 vUv; float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){ vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y); float q = n(vec2(p.x * 2.5, p.y * 3.0 - uT * 2.6)) * 0.6 + n(vec2(p.x * 6.0, p.y * 7.0 - uT * 4.4)) * 0.4;
          float f = smoothstep(0.0, 0.5, (1.0 - abs(p.x) * (1.2 + p.y * 1.6)) * (1.15 - p.y) - q * 0.75 + 0.12);
          vec3 c = mix(vec3(0.28, 0.04, 0.5), vec3(0.9, 0.5, 1.0), smoothstep(0.3, 1.0, f)) ; gl_FragColor = vec4(c * f * 0.9 * smoothstep(0.0, 0.06, p.y), 1.0); }`,
    });
    const fg = new THREE.PlaneGeometry(1.4, 1.9).translate(0, 0.95, 0);
    for (const c of this.camps) {
      const p: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; if (Math.abs(Math.sin(a / 2 + 0.2)) < 0.2) continue; const d = 7.6 + rnd() * 0.7, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 2 + rnd() * 1.4, y = groundHeight(c.x + x, c.z + z) - groundHeight(c.x, c.z); p.push(part(new THREE.ConeGeometry(0.2, h, 5, 3).translate(0, h / 2 - 0.3, 0), M(x, y, z, 1, 1, 1, Math.sin(a) * -0.25, 0, Math.cos(a) * 0.25), 0x3a3138, 0.3)); PROPS.push({ x: c.x + x, z: c.z + z, r: 0.45 }); }
      for (let i = 0; i < 8; i++) { const a = i * 0.785; p.push(part(new THREE.DodecahedronGeometry(0.28, 0), M(Math.cos(a) * 0.85, 0.08, Math.sin(a) * 0.85, 1, 0.7, 1, i), 0x6f6a66)); }
      for (let i = 0; i < 4; i++) p.push(part(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 6), M(0, 0.25, 0, 1, 1, 1, 1.35, i * 0.8), 0x2c2420));
      put(p, wood, c.x, c.z, 75);
      const f = new THREE.Mesh(fg, this.fireMat); f.position.set(c.x, groundHeight(c.x, c.z) + 0.1, c.z); scene.add(f); this.fires.push(f); this.near.push({ o: f, x: c.x, z: c.z, r: 75 });
    }

    // Chests: oak and iron; a thorn lock while their camp stands.
    const iron = new THREE.MeshStandardMaterial({ color: 0x9a8350, roughness: 0.45, metalness: 0.7 });
    const body = mergeGeometries([part(new THREE.BoxGeometry(1.15, 0.55, 0.75), M(0, 0.28, 0), 0x6a4a2c)], false)!;
    const top = part(new THREE.CylinderGeometry(0.375, 0.375, 1.15, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), M(0, 0, 0.375, 1, 0.75, 1), 0x74522f);
    const bands = mergeGeometries([-0.42, 0.42].map((x) => new THREE.BoxGeometry(0.09, 0.58, 0.79).translate(x, 0.28, 0)).concat(new THREE.BoxGeometry(0.2, 0.24, 0.06).translate(0, 0.5, 0.4)), false)!;
    const tb = mergeGeometries([-0.42, 0.42].map((x) => new THREE.TorusGeometry(0.385, 0.035, 4, 12, Math.PI).rotateY(Math.PI / 2).scale(1, 0.75, 1).translate(x, 0, 0.375)), false)!;
    for (const [x, z, shards, tonic, camp] of CHESTS) {
      const obj = new THREE.Group(), lid = new THREE.Group();
      const mk = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.castShadow = true; to.add(o); };
      mk(body, wood, obj); mk(bands, iron, obj); mk(top, wood, lid); mk(tb, iron, lid);
      lid.position.set(0, 0.55, -0.375); obj.add(lid);
      const c = camp >= 0 ? this.camps[camp] : null;
      obj.position.set(x, groundHeight(x, z) - 0.03, z); obj.rotation.y = c ? Math.atan2(c.x - x, c.z - z) : rnd() * 6.28;
      obj.scale.setScalar(1.2 / LAND);
      scene.add(obj); PROPS.push({ x, z, r: 0.56 });
      this.chests.push({ x, z, shards, tonic: !!tonic, camp: c, open: false, lidT: 0, obj, lid });
      this.near.push({ o: obj, x, z, r: 60 });
    }
    this.toWorld();
  }

  /** Everything above was laid out in plan units; from here on the world is in metres. */
  private toWorld() { for (const l of [this.camps, this.chests, this.near]) for (const o of l) { o.x *= LAND; o.z *= LAND; } for (const n of this.near) n.r *= 1.35; }

  reset() { for (const c of this.camps) c.state = 'asleep'; for (const c of this.chests) { c.open = false; c.lidT = 0; c.lid.rotation.x = 0; } }
  restore(camps: boolean[], chests: boolean[]) { this.camps.forEach((c, i) => { if (camps[i]) c.state = 'cleared'; }); this.chests.forEach((c, i) => { if (chests[i]) c.open = true; }); }
  nearChest(x: number, z: number) { return this.chests.find((c) => !c.open && Math.hypot(x - c.x, z - c.z) < 2.6) ?? null; }
  locked(c: Chest) { return !!c.camp && c.camp.state !== 'cleared'; }

  /** Wakes a camp as Wren nears; returns it once so the caller can spawn its monsters. */
  tick(x: number, z: number): Camp | null {
    for (const c of this.camps) if (c.state === 'asleep' && Math.hypot(x - c.x, z - c.z) < 36) { c.state = 'awake'; return c; }
    return null;
  }

  update(dt: number, t: number, x: number, z: number) {
    for (const n of this.near) n.o.visible = Math.hypot(x - n.x, z - n.z) < n.r;
    this.sails.rotation.z = t * 0.22;
    this.fireMat.uniforms.uT.value = t;
    this.camps.forEach((c, i) => { if (c.state === 'cleared') this.fires[i].visible = false; });
    for (const c of this.chests) if (c.open && c.lidT < 1) { c.lidT = Math.min(1, c.lidT + dt * 2.2); c.lid.rotation.x = -1.9 * (1 - (1 - c.lidT) ** 3); }
  }
}
/** Landmarks of the outer regions. */
export const WEALD = { x: -78, z: -14 }, DOWNS = { x: -34, z: 82 }, MARCH = { x: 66, z: -52 }, FROST = { x: -34, z: -78 };
