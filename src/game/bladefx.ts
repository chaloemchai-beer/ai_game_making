import * as THREE from 'three';

/**
 * The showy half of a blow, pooled and idle-free:
 *  - arcs: a crescent of cut air that sweeps out with the swing, tears into filaments and burns away;
 *  - glows: light thrown on the ground by a blast (stands in for a real light, which would cost every material);
 *  - shards: crystals that burst out of the slain, hang a moment and fly home to Wren.
 */
const N_ARC = 14, N_GLOW = 8, N_SHARD = 36;
const NOISE = `float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }`;
/** Colour laid over what is behind it and light added on top, in one pass: shows on bright sky and dark ground alike. */
export const INKED = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

interface Arc { m: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; life: number; r: number; wait: number }
interface Glow { m: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; life: number; r: number }
interface Shard { p: THREE.Vector3; v: THREE.Vector3; t: number; on: boolean; spin: number }

export class BladeFx {
  readonly root = new THREE.Group();
  /** Whom the shards fly to. */
  hero: THREE.Vector3 | null = null;
  onPickup: () => void = () => {};
  private arcs: Arc[] = []; private glows: Glow[] = []; private shards: Shard[] = [];
  private iArc = 0; private iGlow = 0; private iShard = 0;
  private shardM: THREE.InstancedMesh; private anyShard = false;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3(); private d = new THREE.Vector3();

  constructor() {
    // A fan of 2.9 rad lying flat, its middle pointing along +x; uv.x runs along the sweep, uv.y from the inside out.
    const A = 72, R = 5, HALF = 1.45, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= A; i++) for (let j = 0; j <= R; j++) {
      const a = (i / A - 0.5) * 2 * HALF, r = 0.3 + 0.7 * (j / R);
      pos.push(Math.cos(a) * r, 0.1 * (1 - r) , Math.sin(a) * r); uv.push(i / A, j / R);
      if (i < A && j < R) { const k = i * (R + 1) + j; idx.push(k, k + 1, k + R + 1, k + 1, k + R + 2, k + R + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    for (let i = 0; i < N_ARC; i++) {
      const u = { uK: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uA: { value: 1 } };
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        ...INKED, uniforms: u, vertexShader: vs,
        fragmentShader: `uniform float uK, uSeed, uA; uniform vec3 uCol, uHot; varying vec2 vUv; ${NOISE}
          void main(){
            float x = vUv.x, mid = x * 2.0 - 1.0, head = 1.0 - pow(1.0 - min(1.0, uK / 0.3), 3.0);
            float thin = mix(0.08, 0.93, pow(abs(mid), 1.8)), y = (vUv.y - thin) / (1.0 - thin); // crescent: fat in the middle, needle ends
            if (y < 0.0 || x > head * 1.02) discard;
            float fil = n(vec2(x * 7.0 + uSeed, y * 16.0 - uK * 3.0)) * 0.55 + n(vec2(x * 19.0 - uSeed, y * 38.0)) * 0.45;
            float burn = smoothstep(0.18, 1.0, uK) * 1.35 - x * 0.35, live = smoothstep(burn - 0.28, burn + 0.04, fil * 0.75 + y * 0.32);
            float edge = smoothstep(0.88, 0.95, y) * smoothstep(1.0, 0.98, y), lead = smoothstep(0.09, 0.0, head - x) * (1.0 - smoothstep(0.3, 0.45, uK));
            float body = pow(y, 0.75) * (0.3 + 0.95 * smoothstep(0.3, 0.72, fil)) * live;
            vec3 c = mix(uCol, uHot, pow(y, 9.0) * 0.45) * body * (0.8 + 0.7 * y) + mix(uHot, vec3(1.0), 0.5) * (edge * live * 0.95 + lead * y * 0.5);
            gl_FragColor = vec4(c, clamp(body * 0.8 + edge * live * 0.5, 0.0, 1.0)) * uA;
          }`,
      }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 6; m.rotation.order = 'YXZ'; this.root.add(m);
      this.arcs.push({ m, u, t: 1, life: 1, r: 1, wait: 0 });
    }
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < N_GLOW; i++) {
      const u = { uCol: { value: new THREE.Color() }, uA: { value: 0 } };
      const m = new THREE.Mesh(disc, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: vs,
        fragmentShader: 'uniform vec3 uCol; uniform float uA; varying vec2 vUv; void main(){ float r = length(vUv * 2.0 - 1.0); gl_FragColor = vec4(uCol * (exp(-r * r * 5.0) - 0.0067) * uA, 1.0); }' }));
      m.visible = false; m.renderOrder = 3; this.root.add(m);
      this.glows.push({ m, u, t: 1, life: 1, r: 1 });
    }
    const sg = new THREE.OctahedronGeometry(0.11, 0).scale(0.62, 1.35, 0.62);
    this.shardM = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0xb9a0ff, emissive: 0x7a4dff, emissiveIntensity: 1.5, roughness: 0.15, flatShading: true }), N_SHARD);
    this.shardM.frustumCulled = false; this.shardM.visible = false; this.root.add(this.shardM);
    for (let i = 0; i < N_SHARD; i++) this.shards.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, on: false, spin: 0 });
  }

  /** A cut through the air in front of (x, y, z), facing `f`. `tilt` rolls it about the facing (0 flat, PI/2 upright);
   *  `dir` is which way it sweeps. */
  arc(x: number, y: number, z: number, f: number, r: number, tilt: number, dir: 1 | -1, color: number, hot = 0xfff2c8, life = 0.42, wait = 0) {
    const a = this.arcs[this.iArc++ % N_ARC];
    a.t = 0; a.life = life; a.r = r; a.wait = wait;
    (a.u.uCol.value as THREE.Color).setHex(color); (a.u.uHot.value as THREE.Color).setHex(hot); a.u.uSeed.value = Math.random() * 30; a.u.uK.value = 0;
    a.m.position.set(x, y, z); a.m.rotation.set(tilt, f - Math.PI / 2, 0); a.m.scale.set(r, r, r * dir); a.m.visible = wait <= 0;
  }

  glow(x: number, y: number, z: number, r: number, color: number, life = 0.5) {
    const g = this.glows[this.iGlow++ % N_GLOW];
    g.t = 0; g.life = life; g.r = r; (g.u.uCol.value as THREE.Color).setHex(color);
    g.m.position.set(x, y + 0.1, z); g.m.scale.setScalar(r); g.m.visible = true;
  }

  drop(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < Math.min(14, n * 3); i++) {
      const b = this.shards[this.iShard++ % N_SHARD], a = Math.random() * 6.283, v = 1.5 + Math.random() * 2.6;
      b.p.set(x, y + 0.7, z); b.v.set(Math.cos(a) * v, 3.4 + Math.random() * 2.4, Math.sin(a) * v); b.t = -Math.random() * 0.18; b.on = true; b.spin = Math.random() * 6;
    }
    this.anyShard = this.shardM.visible = true;
  }

  update(dt: number) {
    for (const a of this.arcs) {
      if (a.wait > 0) { if ((a.wait -= dt) > 0) continue; a.m.visible = true; }
      if (!a.m.visible) continue;
      a.t += dt; const k = Math.min(1, a.t / a.life);
      a.u.uK.value = k; a.u.uA.value = 1 - Math.max(0, k - 0.8) * 5;
      const s = a.r * (0.86 + 0.2 * Math.sqrt(k)); a.m.scale.set(s, s, s * Math.sign(a.m.scale.z));
      if (k >= 1) a.m.visible = false;
    }
    for (const g of this.glows) {
      if (!g.m.visible) continue;
      g.t += dt; const k = g.t / g.life;
      g.u.uA.value = Math.min(1, k * 12) * (1 - k) ** 2; g.m.scale.setScalar(g.r * (0.8 + 0.35 * k));
      if (k >= 1) g.m.visible = false;
    }
    if (!this.anyShard) return;
    let any = false;
    for (let i = 0; i < N_SHARD; i++) {
      const b = this.shards[i];
      if (!b.on) { this.shardM.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
      any = true; b.t += dt; b.spin += dt * 9;
      if (b.t > 0.42 && this.hero) { // drawn home, faster and faster
        this.d.copy(this.hero).sub(b.p); this.d.y += 1; const l = this.d.length();
        b.v.lerp(this.d.multiplyScalar((7 + (b.t - 0.42) * 26) / (l || 1)), Math.min(1, dt * 9));
        if (l < 0.5 || b.t > 3) { b.on = false; this.onPickup(); }
      } else { b.v.y -= 9 * dt; b.v.multiplyScalar(Math.exp(-dt * 2.2)); }
      b.p.addScaledVector(b.v, dt);
      this.shardM.setMatrixAt(i, this.m.compose(b.p, this.q.setFromEuler(this.e.set(b.spin, b.spin * 0.7, 0)), this.s.setScalar(Math.min(1, (b.t + 0.2) * 6))));
    }
    this.shardM.instanceMatrix.needsUpdate = true;
    this.anyShard = this.shardM.visible = any;
  }

  clear() { for (const a of this.arcs) { a.m.visible = false; a.wait = 0; } for (const g of this.glows) g.m.visible = false; for (const s of this.shards) s.on = false; }
}
