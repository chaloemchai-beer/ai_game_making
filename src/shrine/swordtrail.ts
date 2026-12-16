import * as THREE from 'three';

/** Max samples kept; each sample is a blade base + tip pair. */
const N = 72;

const vert = /* glsl */ `
attribute float aFade;
attribute float aEdge;
attribute float aTail;
varying float vFade;
varying float vEdge;
varying float vTail;
void main() {
  vFade = aFade; vEdge = aEdge; vTail = aTail;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const frag = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uGlow;
uniform float uPeak;
uniform vec3 uTailCol;
uniform float uT;
float sh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + vec2(1, 1)), f.x), f.y); }
varying float vFade;
varying float vEdge;
varying float vTail;
void main() {
  // White-hot cutting edge over a colored body that shifts toward gold down the tail, with fine speed streaks.
  float e = smoothstep(0.0, 1.0, vEdge);
  float edge = pow(e, 10.0);
  float n = sn(vec2(vTail * 5.0 - uT * 3.0, vEdge * 13.0)) * 0.6 + sn(vec2(vTail * 13.0 - uT * 5.0, vEdge * 34.0)) * 0.4;
  float tear = smoothstep(vTail * 1.05 - 0.6, vTail * 1.05 - 0.2, n * 0.75 + e * 0.35);
  float streak = (0.45 + 0.75 * smoothstep(0.35, 0.75, n)) * tear;
  vec3 body = mix(uGlow, uTailCol, smoothstep(0.25, 1.0, vTail));
  vec3 c = mix(body, uCore, e * e * 0.7) + vec3(1.0) * edge * 0.9;
  gl_FragColor = vec4(c, uPeak * vFade * (0.12 + 0.88 * e) * streak + edge * vFade * tear * 0.55);
}`;

/**
 * A ribbon that follows the sword through the swing: it samples the blade base and tip every
 * frame, so the arc lies in whatever plane the blade actually moves (side cut, rising cut, cleave).
 * One mesh, fixed buffers, nothing allocated per frame.
 */
export class SwordTrail {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(N * 2 * 3);
  private fade = new Float32Array(N * 2);
  private tail = new Float32Array(N * 2);
  private base: THREE.Vector3[] = [];
  private tip: THREE.Vector3[] = [];
  private age = new Float32Array(N);
  private n = 0;
  private mat: THREE.ShaderMaterial;
  private geo = new THREE.BufferGeometry();
  private d = new THREE.Vector3();
  private lb = new THREE.Vector3(); private lt = new THREE.Vector3();
  /** Seconds a sample stays visible. */
  life = 0.42;

  constructor() {
    for (let i = 0; i < N; i++) { this.base.push(new THREE.Vector3()); this.tip.push(new THREE.Vector3()); }
    const edge = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { edge[i * 2] = 0; edge[i * 2 + 1] = 1; }
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aFade', new THREE.BufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
    this.geo.setAttribute('aTail', new THREE.BufferAttribute(this.tail, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uCore: { value: new THREE.Color(0xf4ffe0) }, uGlow: { value: new THREE.Color(0x7ee06a) }, uTailCol: { value: new THREE.Color(0xffc860) }, uPeak: { value: 0.9 }, uT: { value: 0 } },
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  /** Brightness for the next swing (heavier hits glow more). */
  set peak(v: number) { this.mat.uniforms.uPeak.value = v; }

  /** Drops the current trail (e.g. on a zone change). */
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }

  /**
   * Ages the trail and, while `emit` is true, adds the blade's current base/tip.
   * Large jumps between frames are filled with in-between samples so the arc stays smooth at low fps.
   */
  update(dt: number, emit: boolean, base: THREE.Vector3, tip: THREE.Vector3) {
    this.mat.uniforms.uT.value += dt;
    for (let i = 0; i < this.n; i++) this.age[i] += dt;
    while (this.n > 0 && this.age[this.n - 1] > this.life) this.n--;
    if (emit) {
      const had = this.n > 0 && this.age[0] < 0.1;
      const steps = had ? Math.min(14, Math.max(1, Math.ceil(this.lt.distanceTo(tip) / 0.16))) : 1;
      for (let s = 1; s <= steps; s++) {
        const k = s / steps;
        this.push(base, tip, k, had, dt * (1 - k));
      }
      this.lb.copy(base); this.lt.copy(tip);
    }
    if (this.n < 2) { this.geo.setDrawRange(0, 0); return; }
    for (let i = 0; i < this.n; i++) {
      const b = this.base[i], t = this.tip[i], o = i * 6;
      this.pos[o] = b.x; this.pos[o + 1] = b.y; this.pos[o + 2] = b.z;
      this.pos[o + 3] = t.x; this.pos[o + 4] = t.y; this.pos[o + 5] = t.z;
      const f = Math.max(0, 1 - this.age[i] / this.life), tail = 1 - i / (this.n - 1);
      this.fade[i * 2] = this.fade[i * 2 + 1] = f * f * (0.35 + 0.65 * tail);
      this.tail[i * 2] = this.tail[i * 2 + 1] = 1 - tail;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aFade as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aTail as THREE.BufferAttribute).needsUpdate = true;
    this.geo.setDrawRange(0, (this.n - 1) * 6);
  }

  /** Inserts a sample at the head; `k` blends from the previous sample when filling gaps. */
  private push(base: THREE.Vector3, tip: THREE.Vector3, k: number, blend: boolean, age: number) {
    // Shift everything one slot back (the oldest falls off), reusing the vectors.
    const top = Math.min(this.n, N - 1), lastB = this.base[top], lastT = this.tip[top];
    for (let i = top; i > 0; i--) { this.base[i] = this.base[i - 1]; this.tip[i] = this.tip[i - 1]; this.age[i] = this.age[i - 1]; }
    this.base[0] = lastB; this.tip[0] = lastT;
    if (blend) {
      // Turn the blade about the hilt between frames, so gaps fill with an arc and not a straight chord.
      const la = this.lt.distanceTo(this.lb), lb = tip.distanceTo(base);
      lastB.copy(this.lb).lerp(base, k);
      lastT.copy(this.lt).sub(this.lb).divideScalar(la || 1).multiplyScalar(1 - k).addScaledVector(this.d.copy(tip).sub(base).divideScalar(lb || 1), k);
      lastT.normalize().multiplyScalar(la + (lb - la) * k).add(lastB);
    }
    else { lastB.copy(base); lastT.copy(tip); }
    this.age[0] = age;
    this.n = Math.min(N, this.n + 1);
  }

  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
