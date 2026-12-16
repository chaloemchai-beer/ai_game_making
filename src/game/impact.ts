import * as THREE from 'three';

/**
 * Physical side of a blow, all pooled and instanced (five draw calls at most, none while idle):
 *  - sparks: hot metal streaks stretched along their velocity, falling and bouncing;
 *  - debris: chips of rock thrown up, tumbling and settling;
 *  - dust: noise-eroded billows rolling out along the ground;
 *  - cracks: the ground splitting, glowing, then going cold;
 *  - cuts: the bright line a blade leaves through a target.
 */
const N_SPARK = 220, N_ROCK = 70, N_DUST = 80, N_CRACK = 8, N_CUT = 10;
const HASH = `float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fb(vec2 p){ return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 1.7) * 0.15; }`;
const r1 = () => Math.random() * 2 - 1;

interface Bit { p: THREE.Vector3; v: THREE.Vector3; t: number; life: number; s: number; spin: number; floor: number }
const bits = (n: number): Bit[] => Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 1, life: 0, s: 1, spin: 0, floor: 0 }));

export class Impact {
  readonly root = new THREE.Group();
  private sparks = bits(N_SPARK); private rocks = bits(N_ROCK); private dust = bits(N_DUST);
  private iSpark = 0; private iRock = 0; private iDust = 0; private iCrack = 0; private iCut = 0;
  private sparkM: THREE.InstancedMesh; private rockM: THREE.InstancedMesh; private dustM: THREE.InstancedMesh;
  private dustA: THREE.InstancedBufferAttribute; private dustC: THREE.InstancedBufferAttribute;
  private cracks: { m: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; life: number }[] = [];
  private cuts: { m: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; life: number }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3();
  private c = new THREE.Color(); private on = { spark: false, rock: false, dust: false };
  private cam = new THREE.Vector3();
  /** Ground height (flat zones leave it at 0). */
  ground: (x: number, z: number) => number = () => 0;

  constructor() {
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
    this.sparkM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), new THREE.ShaderMaterial({
      ...add, vertexShader: 'varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; varying vec3 vC; void main(){ float w = 1.0 - abs(vUv.x - 0.5) * 2.0; float i = w * w * smoothstep(0.0, 0.85, vUv.y); gl_FragColor = vec4(vC * i + vec3(1.0, 0.95, 0.8) * pow(w, 5.0) * smoothstep(0.6, 1.0, vUv.y) * max(vC.r, vC.g), 1.0); }',
    }), N_SPARK);
    this.sparkM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N_SPARK * 3), 3);

    const rg = new THREE.IcosahedronGeometry(0.5, 0).scale(1, 0.7, 0.85);
    this.rockM = new THREE.InstancedMesh(rg, new THREE.MeshLambertMaterial({ color: 0x6f6459, flatShading: true }), N_ROCK);
    this.rockM.castShadow = true;

    const dg = new THREE.PlaneGeometry(1, 1);
    this.dustA = new THREE.InstancedBufferAttribute(new Float32Array(N_DUST * 3), 3); // age 0..1, seed, opacity
    this.dustC = new THREE.InstancedBufferAttribute(new Float32Array(N_DUST * 3), 3);
    dg.setAttribute('aD', this.dustA); dg.setAttribute('aC', this.dustC);
    this.dustM = new THREE.InstancedMesh(dg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aD; attribute vec3 aC; varying vec2 vUv; varying vec3 vD; varying vec3 vC;
        void main(){ vUv = uv; vD = aD; vC = aC; vec4 mv = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0); float s = length(instanceMatrix[0].xyz); mv.xy += position.xy * s; mv.z += s * 0.25; gl_Position = projectionMatrix * mv; }`,
      // Lit from above, eaten away by noise as it thins.
      fragmentShader: `varying vec2 vUv; varying vec3 vD; varying vec3 vC; ${HASH}
        void main(){ vec2 p = vUv * 2.0 - 1.0; float a = vD.y * 6.28 + vD.x * 0.7, r = length(p); p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
          float n = fb(p * 2.3 + vD.y * 31.0 + vD.x * 0.6), body = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.9);
          float al = body * smoothstep(vD.x * 1.05 - 0.2, vD.x * 1.05 + 0.25, n + 0.28) * smoothstep(0.0, 0.08, vD.x) * vD.z;
          if (al < 0.01) discard;
          gl_FragColor = vec4(vC * (0.6 + 0.55 * n + 0.28 * (vUv.y - 0.5)), al); }`,
    }), N_DUST);
    for (const m of [this.sparkM, this.rockM, this.dustM]) { m.frustumCulled = false; m.visible = false; this.root.add(m); }
    this.sparkM.renderOrder = 7; this.dustM.renderOrder = 4;

    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < N_CRACK; i++) {
      const u = { uK: { value: 1 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() } };
      const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // Radial fissures with side branches: dark gaps whose edges glow, scorched soil around them.
        fragmentShader: `uniform float uK, uSeed; uniform vec3 uCol; varying vec2 vUv; ${HASH}
          void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
            float open = smoothstep(0.0, 0.06, uK), cold = smoothstep(0.1, 0.6, uK), gone = smoothstep(0.65, 1.0, uK);
            float a = atan(p.y, p.x) + (fb(p * 3.5 + uSeed) - 0.5) * 1.3, k = a / 6.2832 * 9.0, id = floor(k), f = abs(fract(k) - 0.5);
            float len = 0.45 + 0.55 * h21(vec2(mod(id, 9.0), uSeed)), w = 0.055 * (1.0 - r / len) / max(r, 0.12) * 0.32;
            float crack = r < len * open ? smoothstep(w, w * 0.35, f) : 0.0;
            float branch = smoothstep(0.035, 0.0, abs(fb(p * 5.0 + uSeed * 3.0) - 0.5)) * smoothstep(0.75, 0.2, r) * open; crack = max(crack, branch * 0.8);
            float soot = smoothstep(0.85, 0.0, r + (fb(p * 4.0 + uSeed) - 0.5) * 0.7) * 0.5;
            float glow = crack * (1.0 - cold) ;
            gl_FragColor = vec4(uCol * glow * 2.2, max(soot, crack * 0.92) * (1.0 - gone)); }`,
      }));
      m.visible = false; m.renderOrder = 2; this.root.add(m);
      this.cracks.push({ m, u, t: 1, life: 1 });
    }
    const card = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < N_CUT; i++) {
      const u = { uK: { value: 0 }, uCol: { value: new THREE.Color() } };
      const m = new THREE.Mesh(card, new THREE.ShaderMaterial({
        ...add, depthTest: false, uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK; uniform vec3 uCol; varying vec2 vUv;
          void main(){ float x = vUv.x * 2.0 - 1.0, y = abs(vUv.y * 2.0 - 1.0), head = smoothstep(0.0, 0.35, uK) * 2.4 - 1.2, tail = smoothstep(0.25, 1.0, uK) * 2.4 - 1.2;
            float w = (1.0 - x * x) * (1.0 - uK * 0.7), core = smoothstep(w * 0.16, 0.0, y), halo = exp(-y / max(w, 0.02) * 4.0) * 0.4;
            float on = smoothstep(head, head - 0.15, x) * smoothstep(tail - 0.15, tail + 0.1, x);
            gl_FragColor = vec4((vec3(1.0) * core + uCol * halo) * on * w, 1.0); }`,
      }));
      m.visible = false; m.renderOrder = 8; m.frustumCulled = false; this.root.add(m);
      this.cuts.push({ m, u, t: 1, life: 1 });
    }
  }

  /** Sparks off a struck target, sprayed mostly along (dx, dz). */
  spray(x: number, y: number, z: number, dx: number, dz: number, n: number, speed: number, color: number) {
    this.c.setHex(color);
    const floor = this.ground(x, z);
    y += floor;
    for (let i = 0; i < n; i++) {
      this.sparks[this.iSpark % N_SPARK].floor = floor;
      const j = this.iSpark++ % N_SPARK, b = this.sparks[j], v = speed * (0.35 + Math.random() * 0.9), k = 0.75 + Math.random() * 0.5;
      b.p.set(x + r1() * 0.15, y + r1() * 0.2, z + r1() * 0.15);
      b.v.set(dx * 0.75 + r1() * 0.7, 0.15 + Math.random() * 0.75, dz * 0.75 + r1() * 0.7).normalize().multiplyScalar(v);
      b.t = 0; b.life = 0.25 + Math.random() * 0.45; b.s = 0.035 + Math.random() * 0.04;
      this.sparkM.instanceColor!.setXYZ(j, this.c.r * k, this.c.g * k, this.c.b * k);
    }
    this.sparkM.instanceColor!.needsUpdate = true;
    this.on.spark = this.sparkM.visible = true;
  }

  /** Dust rolling outward; `lift` for a taller plume. */
  billow(x: number, z: number, n: number, r: number, color = 0x8f8272, lift = 0.6, opacity = 0.5) {
    this.c.setHex(color);
    for (let i = 0; i < n; i++) {
      const j = this.iDust++ % N_DUST, b = this.dust[j], a = (i / n) * 6.283 + Math.random() * 0.8, v = r * (1.2 + Math.random() * 1.4);
      b.p.set(x + Math.cos(a) * r * 0.2, this.ground(x, z) + 0.2 + Math.random() * 0.2, z + Math.sin(a) * r * 0.2);
      b.v.set(Math.cos(a) * v, lift * (0.4 + Math.random()), Math.sin(a) * v);
      b.t = 0; b.life = 0.6 + Math.random() * 0.55; b.s = (0.5 + Math.random() * 0.45) * (0.45 + r * 0.34); b.spin = Math.random();
      this.dustA.setXYZ(j, 0, b.spin, opacity); this.dustC.setXYZ(j, this.c.r, this.c.g, this.c.b);
    }
    this.dustC.needsUpdate = true;
    this.on.dust = this.dustM.visible = true;
  }

  /** The ground gives way: fissures, flying stone and a skirt of dust. */
  shatter(x: number, z: number, r: number, color = 0xff8a3a, dust = 0x8f8272) {
    const k = this.cracks[this.iCrack++ % N_CRACK];
    k.t = 0; k.life = 2.6 + r * 0.25; k.u.uK.value = 0; k.u.uSeed.value = Math.random() * 40; (k.u.uCol.value as THREE.Color).setHex(color);
    const floor = this.ground(x, z);
    k.m.position.set(x, floor + 0.065 + (this.iCrack % N_CRACK) * 0.001, z); k.m.rotation.y = Math.random() * 6; k.m.scale.setScalar(r); k.m.visible = true;
    const n = Math.min(26, Math.round(5 + r * 4));
    for (let i = 0; i < n; i++) {
      const b = this.rocks[this.iRock++ % N_ROCK], a = Math.random() * 6.283, d = Math.random() * r * 0.5;
      b.floor = floor; b.p.set(x + Math.cos(a) * d, floor + 0.1, z + Math.sin(a) * d);
      b.v.set(Math.cos(a) * (1 + Math.random() * r * 1.1), 3 + Math.random() * (2.5 + r), Math.sin(a) * (1 + Math.random() * r * 1.1));
      b.t = 0; b.life = 1.3 + Math.random() * 0.9; b.s = (0.09 + Math.random() ** 2 * 0.3) * (0.6 + r * 0.14); b.spin = r1() * 14;
    }
    this.on.rock = this.rockM.visible = true;
    this.billow(x, z, Math.min(20, Math.round(6 + r * 3)), r * 0.8, dust, 0.45, 0.36);
  }

  /** The line of a cut through (x, y, z), tilted by `tilt` on screen. */
  cut(x: number, y: number, z: number, size: number, tilt: number, color: number) {
    const k = this.cuts[this.iCut++ % N_CUT];
    k.t = 0; k.life = 0.2; k.u.uK.value = 0; (k.u.uCol.value as THREE.Color).setHex(color);
    k.m.position.set(x, y + this.ground(x, z), z); k.m.scale.set(size, size * 0.16, 1); k.m.userData.tilt = tilt; k.m.visible = true;
    k.m.lookAt(this.cam); k.m.rotateZ(tilt);
  }

  update(dt: number) {
    if (this.on.spark) {
      let any = false;
      for (let i = 0; i < N_SPARK; i++) {
        const b = this.sparks[i];
        if (b.t >= b.life) { this.sparkM.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
        any = true; b.t += dt;
        b.v.y -= 15 * dt; b.v.multiplyScalar(Math.exp(-dt * 1.4)); b.p.addScaledVector(b.v, dt);
        if (b.p.y < b.floor + 0.04 && b.v.y < 0) { b.p.y = b.floor + 0.04; b.v.y *= -0.4; b.v.x *= 0.65; b.v.z *= 0.65; }
        const k = 1 - b.t / b.life, sp = b.v.length() || 1;
        this.y.copy(b.v).divideScalar(sp); this.z.copy(this.cam).sub(b.p); this.x.crossVectors(this.y, this.z).normalize(); this.z.crossVectors(this.x, this.y);
        this.m.makeBasis(this.x.multiplyScalar(b.s * (0.4 + k)), this.y.multiplyScalar(Math.min(0.9, 0.05 + sp * 0.055) * (0.3 + 0.7 * k)), this.z).setPosition(b.p);
        this.sparkM.setMatrixAt(i, this.m);
      }
      this.sparkM.instanceMatrix.needsUpdate = true; this.on.spark = this.sparkM.visible = any;
    }
    if (this.on.rock) {
      let any = false;
      for (let i = 0; i < N_ROCK; i++) {
        const b = this.rocks[i];
        if (b.t >= b.life) { this.rockM.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
        any = true; b.t += dt; b.v.y -= 20 * dt; b.p.addScaledVector(b.v, dt);
        const rest = b.floor + b.s * 0.3;
        if (b.p.y < rest && b.v.y < 0) { b.p.y = rest; b.v.y *= -0.32; b.v.x *= 0.5; b.v.z *= 0.5; b.spin *= 0.4; if (Math.abs(b.v.y) < 0.6) b.v.y = 0; }
        const k = Math.min(1, (b.life - b.t) / 0.35), a = b.t * b.spin;
        this.rockM.setMatrixAt(i, this.m.compose(b.p, this.q.setFromEuler(this.e.set(a, i, a * 0.7)), this.s.setScalar(b.s * k)));
      }
      this.rockM.instanceMatrix.needsUpdate = true; this.on.rock = this.rockM.visible = any;
    }
    if (this.on.dust) {
      let any = false;
      for (let i = 0; i < N_DUST; i++) {
        const b = this.dust[i];
        if (b.t >= b.life) { this.dustM.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
        any = true; b.t += dt;
        const d = Math.exp(-dt * 3.4); b.v.x *= d; b.v.z *= d; b.v.y *= Math.exp(-dt * 1.6); b.p.addScaledVector(b.v, dt);
        const k = b.t / b.life, sc = b.s * (0.55 + 1.6 * Math.sqrt(k));
        this.dustA.setX(i, k);
        this.dustM.setMatrixAt(i, this.m.makeScale(sc, sc, sc).setPosition(b.p.x, b.p.y + sc * 0.22, b.p.z));
      }
      this.dustM.instanceMatrix.needsUpdate = this.dustA.needsUpdate = true; this.on.dust = this.dustM.visible = any;
    }
    for (const l of [this.cracks, this.cuts]) for (const k of l) if (k.m.visible) { k.t += dt; k.u.uK.value = Math.min(1, k.t / k.life); if (k.t >= k.life) k.m.visible = false; }
  }

  /** Where the camera is, so streaks and cuts can face it. */
  face(camera: THREE.Camera) { this.cam.copy(camera.position); }

  clear() {
    for (const l of [this.sparks, this.rocks, this.dust]) for (const b of l) b.t = b.life;
    for (const l of [this.cracks, this.cuts]) for (const k of l) k.m.visible = false;
  }
}
