import * as THREE from 'three';
import { NOISE_GLSL, useNoise } from './forest';
import { ULT } from './wrenmoves';
import type { Knight } from './knight';

/** Wren's ultimate, "Verdant Judgment": a short cutscene (vow, whirl, leap, plunge) that ends in a blade of light
 *  the size of a tree splitting the ground. Everything is built once and re-used; the world is hidden behind the
 *  backdrop until the impact, so the close-ups are the cheapest frames in the game. */
export interface UltHooks {
  cue(c: 'draw' | 'whirl' | 'leap' | 'dive' | 'impact'): void;
  /** One of the five damage ticks after the impact, centred on (x, z). */
  blow(x: number, z: number, i: number): void;
  done(): void;
}
export const ULT_RANGE = 9;
/** Until the impact the camera renders only this layer: Wren, her blade and the effects, nothing in the way. */
const STAGE = 2;
const N_LEAF = 260, N_SPIKE = 22, BLOWS = 5;
const ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

export class Ultimate {
  active = false;
  t = 0;
  /** 0..1, filled by landing hits. */
  energy = 0;
  readonly camPos = new THREE.Vector3();
  readonly camLook = new THREE.Vector3();
  fov = 60;
  /** True on frames where the camera cuts instead of gliding. */
  cut = false;
  private shot = -1; private said = 0; private blows = 0;
  private root = new THREE.Group();
  private backdrop: THREE.Mesh; private bu; private circle: THREE.Mesh; private cu; private blade: THREE.Mesh; private lu;
  private leaves: THREE.InstancedMesh; private fu; private spikes: THREE.InstancedMesh; private spikeMat: THREE.MeshBasicMaterial;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  private spikeAt: { x: number; z: number; h: number; tilt: THREE.Quaternion; delay: number }[] = [];
  private hilt = new THREE.Vector3(); private tip = new THREE.Vector3(); private side = new THREE.Vector3(); private toCam = new THREE.Vector3();
  private hooks: UltHooks | null = null;
  private camera: THREE.Camera | null = null;
  private ui = document.getElementById('ultCut')!;
  private x = 0; private z = 0; private gy = 0; private yaw = 0; private cap = 99;

  constructor(scene: THREE.Scene) {
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
    const pass = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    // Backdrop: a deep green void with light streaming upward.
    const bm = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, transparent: true,
      uniforms: { uT: { value: 0 }, uOp: { value: 0 }, uRush: { value: 0 }, uNoiseTex: { value: null } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT, uOp, uRush; varying vec3 vP; ${NOISE_GLSL}
        void main(){
          vec3 d = normalize(vP); float a = atan(d.z, d.x), h = d.y;
          vec3 c = mix(vec3(0.02, 0.10, 0.09), vec3(0.004, 0.022, 0.035), smoothstep(-0.2, 0.9, h));
          c += vec3(0.95, 0.72, 0.28) * pow(max(0.0, 1.0 - abs(h + 0.05) * 1.7), 5.0) * 0.5;
          float s = dNoise(vec2(a * 14.0, h * 1.4 - uT * (0.5 + uRush * 5.0)));
          c += vec3(0.45, 1.0, 0.55) * smoothstep(0.72, 0.95, s) * (0.16 + uRush * 0.7);
          c += vec3(0.1, 0.35, 0.25) * dFbm(vec2(a * 2.0, h * 3.0 - uT * 0.25)) * 0.4;
          gl_FragColor = vec4(c, uOp);
        }`,
    });
    useNoise(bm);
    this.bu = bm.uniforms;
    this.backdrop = new THREE.Mesh(new THREE.SphereGeometry(26, 32, 18), bm);
    this.backdrop.renderOrder = -0.5;

    // Rune circle under her feet.
    const cm = new THREE.ShaderMaterial({
      ...add, vertexShader: pass, uniforms: { uT: { value: 0 }, uOp: { value: 0 }, uK: { value: 0 } },
      fragmentShader: `uniform float uT, uOp, uK; varying vec2 vUv;
        float band(float r, float c, float w){ return smoothstep(w, 0.0, abs(r - c)); }
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p) / max(uK, 0.001), a = atan(p.y, p.x);
          if (r > 1.0) discard;
          float g = band(r, 0.96, 0.012) + band(r, 0.9, 0.006) + band(r, 0.52, 0.01) + band(r, 0.2, 0.012);
          float a1 = a + uT * 0.5, a2 = a - uT * 0.8;
          g += band(r, 0.6 + 0.26 * abs(cos(a1 * 4.0)), 0.016);            // eight petals
          g += band(r, 0.22 + 0.26 * abs(sin(a2 * 3.0)), 0.014);           // six leaves
          g += step(0.905, r) * step(r, 0.95) * step(0.45, sin(a1 * 36.0)); // runes
          g += exp(-r * 4.0) * 0.5;
          gl_FragColor = vec4(mix(vec3(1.0, 0.5, 0.1), vec3(0.12, 0.8, 0.22), r) * g, g * uOp);
        }`,
    });
    this.cu = cm.uniforms;
    this.circle = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), cm);
    this.circle.scale.setScalar(ULT_RANGE * 0.75);
    this.circle.position.y = 0.09;

    // Blade of light: a card that always turns its face to the camera around the sword's axis.
    const lm = new THREE.ShaderMaterial({
      ...add, vertexShader: pass, uniforms: { uT: { value: 0 }, uOp: { value: 0 } },
      fragmentShader: `uniform float uT, uOp; varying vec2 vUv;
        void main(){
          float y = vUv.y, x = abs(vUv.x - 0.5) * 2.0;
          float w = 0.34 * smoothstep(1.0, 0.74, y) * (0.82 + 0.18 * smoothstep(0.0, 0.3, y)); // leaf-shaped blade
          float body = smoothstep(w, w * 0.55, x), core = smoothstep(w * 0.4, 0.0, x), halo = exp(-max(0.0, x - w) * 6.0) * smoothstep(1.0, 0.8, y) * smoothstep(0.0, 0.05, y);
          float vein = 0.75 + 0.25 * sin((y * 46.0 - x * 16.0) - uT * 22.0);
          vec3 c = vec3(0.06, 0.6, 0.12) * body * vein + vec3(0.8, 0.85, 0.45) * core * 0.7 + vec3(0.7, 0.4, 0.08) * halo * 0.22;
          gl_FragColor = vec4(c, clamp(body + halo * 0.6, 0.0, 1.0) * uOp);
        }`,
    });
    this.lu = lm.uniforms;
    this.blade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), lm);
    this.blade.matrixAutoUpdate = false;

    // Leaves: spiral inward and up while she gathers light, burst outward on the impact. Animated on the GPU.
    const fm = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uBurst: { value: -1 }, uOp: { value: 0 } },
      vertexShader: `uniform float uT, uBurst; varying vec2 vUv; varying float vS;
        void main(){
          vec3 s = instanceMatrix[3].xyz; vUv = uv; vS = s.y;
          float a = s.x * 6.2832, life = fract(s.z + uT * (0.28 + s.y * 0.25));
          vec3 c;
          if (uBurst < 0.0) { float r = mix(4.6, 0.7, life) + s.y * 0.8; a += uT * (1.4 + s.y) + life * 5.0; c = vec3(cos(a) * r, life * 4.2, sin(a) * r); }
          else { float k = 1.0 - exp(-uBurst * (1.6 + s.y * 1.6)); float r = k * (4.0 + 9.0 * s.z); c = vec3(cos(a) * r, 0.4 + k * (1.5 + 6.0 * s.y) - uBurst * uBurst * 1.1, sin(a) * r); }
          float b = uT * (3.0 + s.y * 4.0) + s.x * 40.0, cb = cos(b), sb = sin(b), z = 0.11 + s.y * 0.13;
          vec3 p = vec3(position.x * cb, position.y * sin(b * 0.7) + position.x * sb * 0.6, position.x * sb + position.y * cos(b * 0.7)) * z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(c + p, 1.0);
        }`,
      fragmentShader: `uniform float uOp; varying vec2 vUv; varying float vS;
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float e = abs(p.x) - 0.62 * (1.0 - p.y * p.y);
          if (e > 0.0) discard;
          vec3 c = mix(vec3(0.05, 0.42, 0.06), vec3(0.85, 0.42, 0.05), step(0.6, vS)) * (0.75 + 0.5 * smoothstep(0.1, 0.0, abs(p.x)));
          gl_FragColor = vec4(c, uOp);
        }`,
    });
    this.fu = fm.uniforms;
    this.leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), fm, N_LEAF);
    for (let i = 0; i < N_LEAF; i++) this.leaves.setMatrixAt(i, this.m4.makeTranslation(Math.random(), Math.random(), Math.random()));
    this.leaves.frustumCulled = false;

    // Crystal leaves erupting where the blade lands.
    const g = new THREE.OctahedronGeometry(1, 0).scale(0.34, 1, 0.2).translate(0, 0.75, 0);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i), k = 0.45 + 0.4 * Math.abs(g.attributes.normal.getX(i)); col.set([(0.05 + 0.6 * Math.max(0, y) / 1.75) * k, (0.35 + 0.45 * Math.max(0, y) / 1.75) * k, 0.12 * k], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.spikeMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
    this.spikes = new THREE.InstancedMesh(g, this.spikeMat, N_SPIKE);
    this.spikes.frustumCulled = false;
    const e = new THREE.Euler();
    for (let i = 0; i < N_SPIKE; i++) {
      // Two rows along the cut, then a ring round its end.
      const line = i < 12, k = line ? 1.6 + Math.floor(i / 2) * 1.15 : 0, sd = i % 2 ? 1 : -1, a = ((i - 12) / 10) * Math.PI * 2;
      const x = line ? sd * (0.8 + k * 0.1) : Math.cos(a) * 3.4, z = line ? k : 5 + Math.sin(a) * 3.4;
      this.spikeAt.push({ x, z, h: line ? 1.1 + k * 0.22 : 1.9 + (i % 3) * 0.5, tilt: new THREE.Quaternion().setFromEuler(e.set(line ? 0.1 : Math.sin(a) * 0.4, i * 2.1, line ? -sd * 0.42 : -Math.cos(a) * 0.4)), delay: line ? k * 0.025 : 0.2 + (i % 4) * 0.03 });
    }
    this.root.add(this.backdrop, this.circle, this.blade, this.leaves, this.spikes);
    this.root.visible = false;
    scene.add(this.root);
  }

  get ready() { return this.energy >= 1; }
  gain(a: number) { if (!this.active) this.energy = Math.min(1, this.energy + a); }

  /** `ceiling`: how high she and the camera may go. */
  start(scene: THREE.Scene, k: Knight, camera: THREE.Camera, extras: THREE.Object3D[], ceiling: number, hooks: UltHooks) {
    this.hooks = hooks; this.active = true; this.energy = 0;
    this.t = 0; this.shot = -1; this.said = 0; this.blows = 0;
    this.x = k.pos.x; this.z = k.pos.z; this.yaw = k.facing; this.cap = ceiling;
    scene.add(this.root);
    this.gy = k.gy; this.root.position.set(this.x, this.gy, this.z); this.root.rotation.y = 0;
    this.spikes.rotation.y = this.yaw;
    const stage = (o: THREE.Object3D) => o.layers.enable(STAGE);
    k.obj.traverse(stage); this.root.traverse(stage); extras.forEach((o) => o.traverse(stage));
    scene.traverse((o) => { if ((o as THREE.Light).isLight) stage(o); });
    this.camera = camera; camera.layers.set(STAGE);
    this.root.visible = true;
    this.spikes.visible = false;
    this.fu.uBurst.value = -1;
    this.ui.classList.add('on');
  }

  skip() { if (this.active) this.t = Math.max(this.t, ULT.hit - 0.02); }

  /** Call after knight.update, so the blade of light sits on this frame's sword. */
  update(dt: number, k: Knight, camera: THREE.Camera) {
    if (!this.active) return;
    const before = this.t, h = this.hooks!;
    this.t += dt;
    const t = this.t, post = t - ULT.hit;
    k.ultT = t;
    const beats = [[0.05, 'draw'], [ULT.vow, 'whirl'], [ULT.leap, 'leap'], [ULT.dive, 'dive'], [ULT.hit, 'impact']] as const;
    while (this.said < beats.length && t >= beats[this.said][0]) h.cue(beats[this.said++][1]);
    this.ui.classList.toggle('name', t > ULT.vow - 0.35 && t < ULT.leap);
    if (post >= 0) while (this.blows < BLOWS && post >= this.blows * 0.11) {
      const i = this.blows++, f = 3;
      h.blow(this.x + Math.sin(this.yaw) * f, this.z + Math.cos(this.yaw) * f, i);
      if (!this.active) return; // a kill can end the game
    }

    if (post >= 0) camera.layers.set(0);
    // --- pieces ---
    this.bu.uT.value = this.cu.uT.value = this.lu.uT.value = this.fu.uT.value = t;
    this.bu.uRush.value = t > ULT.leap ? 1 : t > ULT.vow ? 0.4 : 0.08;
    this.bu.uOp.value = post >= 0 ? 0 : Math.min(1, t * 7);
    this.backdrop.visible = post < 0;
    this.cu.uK.value = post >= 0 ? 1 : ease((t - 0.2) / 1.2);
    this.cu.uOp.value = post >= 0 ? Math.max(0, 1 - post / 1.1) * 0.6 : 0.9;
    this.circle.scale.setScalar(ULT_RANGE * (post >= 0 ? 1.1 + post * 0.25 : 0.42));
    this.fu.uBurst.value = post >= 0 ? post : -1;
    this.fu.uOp.value = post >= 0 ? Math.max(0, 1 - post / 1.4) : Math.min(1, t * 2);
    const grow = t < ULT.leap ? 1.4 * ease((t - 0.95) / 0.7) : 1.4 + 8.6 * ease((t - ULT.leap) / 0.6);
    this.lu.uOp.value = t < 0.95 ? 0 : post > 0 ? Math.max(0, 1 - post / 0.5) : 1;
    this.blade.visible = this.lu.uOp.value > 0.01 && !!k.wpose?.bladePoint(this.hilt, 0.1) && !!k.wpose.bladePoint(this.tip, 1);
    if (this.blade.visible) {
      const dir = this.tip.sub(this.hilt).normalize();
      this.toCam.copy(camera.position).sub(this.hilt);
      this.side.crossVectors(dir, this.toCam).normalize();
      this.toCam.crossVectors(this.side, dir);
      const w = grow * 0.42 + 0.25;
      this.blade.matrix.makeBasis(this.side.multiplyScalar(w), this.up.copy(dir).multiplyScalar(grow + 0.9), this.toCam).setPosition(this.hilt.sub(this.root.position));
      this.up.set(0, 1, 0);
      this.blade.matrixWorldNeedsUpdate = true;
    }
    this.spikes.visible = post >= 0 && post < 1.35;
    if (this.spikes.visible) {
      this.spikeAt.forEach((p, i) => {
        const q = Math.max(0.001, 1 - Math.pow(1 - Math.min(1, Math.max(0, post - p.delay) / 0.16), 3)), fade = 1 - ease((post - 0.95) / 0.4);
        this.spikes.setMatrixAt(i, this.m4.compose(this.v.set(p.x, -0.3, p.z), this.q.copy(p.tilt), this.s.set(p.h * 0.8, p.h * q * fade + 0.001, p.h * 0.8)));
      });
      this.spikes.instanceMatrix.needsUpdate = true;
    }
    this.shoot(t, before, Math.min(ULT.height, this.cap - 2.2));
    if (t >= ULT.end) this.finish();
  }

  /** Camera: four shots cut to the beats. */
  private shoot(t: number, _before: number, top: number) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx, P = this.camPos, L = this.camLook;
    const shot = t < ULT.vow ? 0 : t < ULT.leap ? 1 : t < ULT.hit ? 2 : 3;
    this.cut = shot !== this.shot; this.shot = shot;
    const put = (v: THREE.Vector3, f: number, r: number, y: number) => v.set(this.x + fx * f + rx * r, this.gy + y, this.z + fz * f + rz * r);
    if (shot === 0) { // slow push in on her face behind the raised blade
      const k = ease(t / ULT.vow);
      put(P, 2.5 - 1.15 * k, 0.75 - 0.35 * k, 1.35 + 0.15 * k); put(L, 0, 0.04, 1.28 + 0.14 * k); this.fov = 40 - 6 * k;
    } else if (shot === 1) { // low orbit against the whirl
      const k = (t - ULT.vow) / (ULT.leap - ULT.vow), a = 0.5 - 3.3 * ease(k), d = 3.7 - 0.5 * k;
      put(P, Math.cos(a) * d, Math.sin(a) * d, 0.55 + 0.5 * k); put(L, 0, 0, 1.0); this.fov = 58;
    } else if (shot === 2) { // from the ground, looking up as she hangs over the lens
      const k = ease((t - ULT.leap) / (ULT.apex - ULT.leap)), dv = ease((t - ULT.dive) / (ULT.hit - ULT.dive));
      put(P, 3.6, 1.2, 0.4 + top * 0.5 * k * (1 - dv)); put(L, 0, 0, 1.2 + (top + 0.7) * k * (1 - dv)); this.fov = 60;
    } else { // wide, behind her shoulder: the cut runs away from us
      const k = ease((t - ULT.hit) / (ULT.end - ULT.hit));
      put(P, -7.5 + 1.5 * k, 2.6 - 1.4 * k, Math.min(this.cap, 4.6 - 1.4 * k)); put(L, 3.2 - 1.5 * k, 0, 1.1); this.fov = 66 - 6 * k;
    }
  }

  private finish() { const h = this.hooks; this.stop(); h?.done(); }

  /** Ends it at once and clears the stage. */
  stop() {
    this.active = false; this.hooks = null;
    this.camera?.layers.set(0);
    this.root.visible = false;
    this.root.removeFromParent();
    this.ui.classList.remove('on', 'name');
  }
}
