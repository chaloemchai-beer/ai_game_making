import * as THREE from 'three';

/** Charged sword wave: hold to gather light into the blade, release to fling a crescent that cuts along its path. */
export const WAVE_CD = 3.5;
const CHARGE_T = 1.1;   // seconds to full charge
const MIN_CHARGE = 0.35; // releasing earlier fizzles
const SPEED = 19, MAX_D = 15, SEG = 2.2; // a hit sector every SEG units of flight
const IN_R = 0.85, OUT_R = 2.3, HALF = 1.1; // crescent radii and half arc (radians)
const MID = (IN_R + OUT_R) / 2;
const N = 56; // aura motes

const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(220,255,190,.8)'); r.addColorStop(1, 'rgba(120,255,120,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

interface Wave { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; x: number; z: number; f: number; d: number; next: number; power: number; on: boolean }

export class SwordWave {
  /** 0..1 while the key is held. */
  charge = 0;
  held = false;
  cd = 0;
  /** True for one update when the charge tops out. */
  justFull = false;
  private pendT = 0; private pendPower = 0;
  private aura: THREE.Points; private apos: Float32Array; private aseed: Float32Array;
  private glow: THREE.Sprite;
  private waves: Wave[] = [];
  private t = 0;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    this.apos = new Float32Array(N * 3);
    this.aseed = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.aseed[i * 3] = Math.random(); this.aseed[i * 3 + 1] = Math.random() * Math.PI * 2; this.aseed[i * 3 + 2] = Math.random() * 2 - 1; }
    g.setAttribute('position', new THREE.BufferAttribute(this.apos, 3));
    this.aura = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color: 0xb8ff8a, size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.aura.frustumCulled = false; this.aura.visible = false;
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xc8ff9a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.visible = false;
    scene.add(this.aura, this.glow);

    // Standing ")" crescent facing the flight direction (+z), its tips swept back. Built once, shared by the pool.
    const geo = new THREE.RingGeometry(IN_R, OUT_R, 32, 2, -HALF, HALF * 2);
    geo.translate(-MID, 0, 0);
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) gp.setZ(i, -0.35 * gp.getY(i) ** 2);
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uFade: { value: 1 }, uTime: { value: 0 } },
        vertexShader: 'varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uFade; uniform float uTime; varying vec3 vL;
          void main(){
            float r = length(vL.xy + vec2(${MID.toFixed(2)}, 0.0)), t = clamp((r - ${IN_R.toFixed(2)}) / ${(OUT_R - IN_R).toFixed(2)}, 0.0, 1.0);
            float a = atan(vL.y, vL.x + ${MID.toFixed(2)}) / ${HALF.toFixed(2)};
            float ends = pow(max(0.0, 1.0 - a * a), 1.4);
            float core = exp(-pow((t - 0.8) * 5.0, 2.0));
            float streak = 0.65 + 0.35 * sin(t * 34.0 + a * 4.0 - uTime * 18.0);
            float alpha = (0.75 * smoothstep(0.0, 0.8, t) * streak * smoothstep(1.0, 0.88, t) + 1.2 * core) * ends * uFade;
            vec3 col = mix(vec3(0.25, 1.0, 0.3), vec3(0.85, 1.0, 0.6), core);
            gl_FragColor = vec4(col * alpha, alpha);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.frustumCulled = false;
      scene.add(mesh);
      this.waves.push({ mesh, mat, x: 0, z: 0, f: 0, d: 0, next: 0, power: 0, on: false });
    }
  }

  get ready() { return this.cd <= 0 && !this.held && this.pendT <= 0; }
  /** Charged enough to throw a wave on release. */
  get armed() { return this.held && this.charge >= MIN_CHARGE; }

  start() { if (!this.ready) return false; this.held = true; this.charge = 0; return true; }
  cancel() { this.held = false; this.charge = 0; }

  /** Ends the charge. Returns the wave power (0 if it fizzled); the wave leaves after `delay` (the cut's strike frame). */
  release(delay: number) {
    if (!this.held) return 0;
    const p = this.charge;
    this.cancel();
    if (p < MIN_CHARGE) return 0;
    this.pendT = Math.max(0.01, delay); this.pendPower = p; this.cd = WAVE_CD;
    return p;
  }

  /** `tip` is the blade point the aura gathers into; x/y/z/f is Wren's current position and facing.
   *  `onSeg` fires once per stretch of flight with a sector to hit: origin, facing, reach, half angle, power. */
  update(dt: number, tip: THREE.Vector3, x: number, y: number, z: number, f: number,
    onSeg: (x: number, z: number, f: number, range: number, half: number, power: number) => void) {
    this.t += dt;
    this.cd = Math.max(0, this.cd - dt);
    this.justFull = false;
    if (this.held) {
      const was = this.charge;
      this.charge = Math.min(1, this.charge + dt / CHARGE_T);
      this.justFull = was < 1 && this.charge >= 1;
    }
    // Aura: motes spiral in toward the blade, faster and denser as the charge builds.
    const c = this.held ? this.charge : 0;
    this.aura.visible = this.glow.visible = c > 0;
    if (c > 0) {
      const n = Math.floor(N * (0.3 + 0.7 * c));
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        if (i >= n) { this.apos[o] = tip.x; this.apos[o + 1] = -99; this.apos[o + 2] = tip.z; continue; }
        const life = (this.aseed[o] + this.t * (0.9 + 1.2 * c)) % 1; // 0 = far, 1 = arrived
        const rad = (1 - life) * (1.1 + 0.5 * c), ang = this.aseed[o + 1] + life * 5;
        this.apos[o] = tip.x + Math.cos(ang) * rad;
        this.apos[o + 1] = tip.y + this.aseed[o + 2] * rad * 0.7 + (1 - life) * 0.3;
        this.apos[o + 2] = tip.z + Math.sin(ang) * rad;
      }
      this.aura.geometry.attributes.position.needsUpdate = true;
      const full = c >= 1, pulse = 1 + 0.15 * Math.sin(this.t * (full ? 26 : 12));
      this.glow.position.copy(tip);
      this.glow.scale.setScalar((0.3 + 0.6 * c) * pulse * (full ? 1.2 : 1));
      (this.glow.material as THREE.SpriteMaterial).opacity = 0.5 + 0.5 * c;
    }
    // Launch on the strike frame of the cut.
    if (this.pendT > 0) {
      this.pendT -= dt;
      if (this.pendT <= 0) {
        const w = this.waves.find((v) => !v.on) ?? this.waves[0];
        Object.assign(w, { x, z, f, d: 0.6, next: 0.6, power: this.pendPower, on: true });
        w.mesh.position.set(x, y + 1.3, z);
        w.mesh.rotation.set(0, f, 0.45); // a slight diagonal, like the cut that threw it
        w.mesh.visible = true;
      }
    }
    for (const w of this.waves) {
      if (!w.on) continue;
      w.d += SPEED * dt;
      const sx = Math.sin(w.f), sz = Math.cos(w.f);
      w.mesh.position.x = w.x + sx * w.d; w.mesh.position.z = w.z + sz * w.d;
      w.mesh.scale.setScalar((0.9 + 0.4 * w.power) * (1 + w.d / MAX_D * 0.6));
      w.mat.uniforms.uTime.value = this.t;
      w.mat.uniforms.uFade.value = Math.min(1, (MAX_D - w.d) / 3) * (0.7 + 0.3 * w.power);
      while (w.next < w.d && w.next < MAX_D) {
        onSeg(w.x + sx * w.next, w.z + sz * w.next, w.f, SEG, Math.PI * 0.45, w.power);
        w.next += SEG;
      }
      if (w.d >= MAX_D) { w.on = false; w.mesh.visible = false; }
    }
  }

  clear() {
    this.cancel(); this.cd = 0; this.pendT = 0;
    for (const w of this.waves) { w.on = false; w.mesh.visible = false; }
    this.aura.visible = this.glow.visible = false;
  }
}
