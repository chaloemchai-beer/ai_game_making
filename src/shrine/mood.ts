import * as THREE from 'three';
import type { RegionId } from './world';

/** Light, haze and air of each region. `dead`/`live` are the horizon colours before and after restoring. */
interface Mood { dead: number; live: number; near: number; far: number; sun: number; power: number; sky: number; air: number; drift: [number, number, number]; size: number }
const MOODS: Record<RegionId, Mood> = {
  hollow: { dead: 0x64588a, live: 0xa5dcf2, near: 18, far: 88, sun: 0xeadcff, power: 2.3, sky: 0xdcdcff, air: 0xb98aff, drift: [0.1, 0.28, 0], size: 0.05 },
  dawn: { dead: 0xb58e62, live: 0xffe3b4, near: 18, far: 95, sun: 0xffd28c, power: 3.1, sky: 0xffeed2, air: 0xffdf90, drift: [0.15, 0.1, 0.1], size: 0.045 },
  ashen: { dead: 0x716878, live: 0xc5d0d4, near: 8, far: 62, sun: 0xd4c8dc, power: 1.7, sky: 0xccc6d6, air: 0xd8ccd0, drift: [0.35, -0.55, 0.15], size: 0.06 },
  thorn: { dead: 0x546f98, live: 0x9fd0ff, near: 18, far: 105, sun: 0xdce8ff, power: 2.6, sky: 0xd2e4ff, air: 0xe6f2ff, drift: [-0.7, -0.3, 0.3], size: 0.04 },
  river: { dead: 0x558a92, live: 0xa8ecec, near: 18, far: 95, sun: 0xfff0d0, power: 2.8, sky: 0xd8fbf6, air: 0x9ffcf0, drift: [0, 0.22, 0.2], size: 0.045 },
  rusted: { dead: 0x9c7257, live: 0xf0d4a8, near: 14, far: 85, sun: 0xffbe80, power: 3, sky: 0xffe2c4, air: 0xe8bc8a, drift: [0.9, 0.02, 0.25], size: 0.035 },
  mere: { dead: 0x7dbbd6, live: 0xb4e8ff, near: 26, far: 125, sun: 0xfff0d2, power: 2.7, sky: 0xc8e8fb, air: 0xcdf8ff, drift: [0.15, 0.3, 0.1], size: 0.05 },
  frost: { dead: 0x8fa6bd, live: 0xcfe6f7, near: 20, far: 120, sun: 0xe6f0ff, power: 2.7, sky: 0xdceaff, air: 0xffffff, drift: [0.7, -1.1, 0.3], size: 0.05 },
  weald: { dead: 0x77847f, live: 0xbdd6cf, near: 14, far: 105, sun: 0xe2ead6, power: 2.3, sky: 0xd6e4dc, air: 0xd8e8c8, drift: [0.2, 0.05, 0.2], size: 0.035 },
  downs: { dead: 0xc2a36c, live: 0xffe2a8, near: 26, far: 135, sun: 0xffd590, power: 3.1, sky: 0xffeccb, air: 0xffe6a0, drift: [0.6, 0.12, 0.2], size: 0.035 },
  march: { dead: 0xb08a6a, live: 0xf2d0a0, near: 22, far: 125, sun: 0xffc78a, power: 2.9, sky: 0xffe4c8, air: 0xe89a50, drift: [0.7, -0.35, 0.3], size: 0.05 },
  moss: { dead: 0x50705a, live: 0xa8d8a8, near: 8, far: 58, sun: 0xcdeabb, power: 1.9, sky: 0xd2eacb, air: 0xc8ff70, drift: [0.12, 0.08, 0.12], size: 0.07 },
};

/** The haze stands back a little further than the figures above, to suit the size of the land. */
const AIR = 1.3;
/** What the Blight does to any region's light at full dread: a bruised sky, thin cold sun, close haze, falling ash. */
const GLOOM = { dead: new THREE.Color(0x49343f), live: new THREE.Color(0x4a3a50), near: 0.3, far: 0.66, sun: new THREE.Color(0xb58fc0), power: 0.46, sky: new THREE.Color(0x9c86b4), hemi: 0.86, air: new THREE.Color(0xc04a68), drift: new THREE.Vector3(0.25, -0.5, 0.12) };

/** Blends the sun, sky light, fog and drifting motes toward the region Wren stands in. One extra draw call. */
export class Atmosphere {
  readonly dead = new THREE.Color(MOODS.dawn.dead);
  readonly live = new THREE.Color(MOODS.dawn.live);
  near = MOODS.dawn.near * AIR; far = MOODS.dawn.far * AIR;
  private to: Mood = MOODS.dawn;
  private c = new THREE.Color();
  private sun?: THREE.DirectionalLight;
  private hemi?: THREE.HemisphereLight;
  private mat: THREE.ShaderMaterial;
  private off = new THREE.Vector3();
  private drift = new THREE.Vector3(...MOODS.dawn.drift);
  private right = new THREE.Vector3(); private up = new THREE.Vector3(); private dir = new THREE.Vector3(18, 34, 14).normalize();
  private v = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    for (const o of scene.children) {
      if ((o as THREE.DirectionalLight).isDirectionalLight) this.sun = o as THREE.DirectionalLight;
      if ((o as THREE.HemisphereLight).isHemisphereLight) this.hemi = o as THREE.HemisphereLight;
    }
    if (this.hemi) this.hemi.intensity = 1.85;
    if (this.sun) { this.sun.shadow.camera.far = 130; scene.add(this.sun.target); }
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), this.dir).normalize();
    this.up.crossVectors(this.dir, this.right);

    const N = 420, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N * 3; i++) pos[i] = Math.random();
    for (let i = 0; i < N; i++) seed[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uOff: { value: this.off }, uTime: { value: 0 }, uScale: { value: 1 }, uSize: { value: MOODS.dawn.size }, uColor: { value: new THREE.Color(MOODS.dawn.air) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      // The motes fill a box that wraps around the camera, so a few hundred cover the whole map.
      vertexShader: `attribute float aSeed; uniform vec3 uOff; uniform float uTime; uniform float uScale; uniform float uSize; varying float vA;
        void main() {
          vec3 box = vec3(34.0, 11.0, 34.0);
          vec3 p = position * box + uOff * (0.6 + aSeed * 0.8);
          p.x += sin(uTime * 0.5 + aSeed * 40.0) * 0.8; p.z += cos(uTime * 0.4 + aSeed * 23.0) * 0.8;
          p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
          vec4 mv = viewMatrix * vec4(p + cameraPosition, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(uScale * uSize * (0.6 + aSeed * 0.9) / max(0.5, -mv.z), 26.0);
          vA = (0.45 + 0.55 * sin(uTime * 1.6 + aSeed * 60.0)) * smoothstep(17.0, 11.0, length(p.xz)) * smoothstep(0.8, 2.5, -mv.z);
        }`,
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uColor, smoothstep(0.5, 0.0, d) * max(0.0, vA) * 0.85); }`,
    });
    const motes = new THREE.Points(geo, this.mat);
    motes.frustumCulled = false;
    scene.add(motes);
  }

  shadows(on: boolean, size: number) {
    const s = this.sun; if (!s) return;
    s.castShadow = on;
    if (s.shadow.mapSize.x !== size) { s.shadow.mapSize.set(size, size); s.shadow.map?.dispose(); s.shadow.map = null; }
  }
  get sunColor() { return this.sun!.color; }
  set region(id: RegionId) { this.to = MOODS[id]; }
  /** 0..1 from dread.ts, and this frame's far lightning. */
  dread = 0; flash = 0;
  private bolt = new THREE.Color(0xb9a4ff);

  /** (x, z): where the shadow map should be centred. */
  update(dt: number, t: number, x: number, z: number, restore: number) {
    const m = this.to, k = 1 - Math.exp(-dt * 1.3), c = this.c, g = this.dread, mix = (a: number) => 1 + (a - 1) * g;
    this.dead.lerp(c.setHex(m.dead).lerp(GLOOM.dead, g * 0.88), k); this.live.lerp(c.setHex(m.live).lerp(GLOOM.live, g * 0.8), k);
    if (this.flash > 0.01) { this.dead.lerp(this.bolt, this.flash * 0.16); this.live.lerp(this.bolt, this.flash * 0.16); }
    this.near += (m.near * AIR * mix(GLOOM.near) - this.near) * k; this.far += (m.far * AIR * mix(GLOOM.far) - this.far) * k;
    const u = this.mat.uniforms;
    u.uColor.value.lerp(c.setHex(m.air).lerp(GLOOM.air, g), k);
    u.uSize.value += (m.size * (1 + g * 0.25) - u.uSize.value) * k;
    u.uTime.value = t; u.uScale.value = innerHeight;
    this.drift.lerp(this.v.set(...m.drift).lerp(GLOOM.drift, g), k);
    this.off.addScaledVector(this.drift, dt);
    if (this.hemi) { this.hemi.color.lerp(c.setHex(m.sky).lerp(GLOOM.sky, g * 0.8), k); this.hemi.intensity += (1.85 * mix(GLOOM.hemi) - this.hemi.intensity) * k + this.flash * 0.35; }
    const sun = this.sun;
    if (!sun) return;
    sun.color.lerp(c.setHex(m.sun).lerp(GLOOM.sun, g * 0.75), k);
    sun.intensity += (m.power * (1 + restore * 0.12) * mix(GLOOM.power) - sun.intensity) * k;
    // Follow the player in whole shadow texels so edges don't crawl.
    const texel = 60 / 2048, p = this.v.set(x, 0, z);
    const a = Math.round(p.dot(this.right) / texel) * texel, b = Math.round(p.dot(this.up) / texel) * texel, d = p.dot(this.dir);
    sun.target.position.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(this.dir, d);
    sun.position.copy(sun.target.position).addScaledVector(this.dir, 68);
  }
}
