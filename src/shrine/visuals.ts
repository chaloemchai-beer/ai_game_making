import * as THREE from 'three';
import { SKY_ENV } from './pbr';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { TILE, pathAmount, S, type ShrineMap } from './map';
import { Forest, NOISE_GLSL, useNoise } from './forest';
import { Scenery } from './scenery';
import { WildGrass } from './wildgrass';
import { Landmarks } from './landmarks';
import { Atmosphere } from './mood';
import { Culler } from './culler';

/** Colour the haze takes when lightning shows far behind it. */
const BOLT = new THREE.Color(0x8f7fc4);
const CLUMPS_PER_TILE = 8;
/** Tile grass is cut into blocks this wide (plan units), so only what is near gets drawn and updated. */
const BLOCK = 22;
const BLADES = 6;

/** One grass clump: a few tapered blades. aH = 0 at the root, 1 at the tip. */
function clumpGeometry() {
  const pos: number[] = [], h: number[] = [], nrm: number[] = [];
  for (let i = 0; i < BLADES; i++) {
    const a = (i / BLADES) * Math.PI + Math.random() * 0.5;
    const r = Math.random() * 0.22, ox = Math.cos(a * 2.3) * r, oz = Math.sin(a * 2.3) * r;
    const w = 0.026 + Math.random() * 0.016, ht = 0.32 + Math.random() * 0.26;
    const cx = Math.cos(a) * w, cz = Math.sin(a) * w, lean = (Math.random() - 0.5) * 0.15;
    pos.push(ox - cx, 0, oz - cz, ox + cx, 0, oz + cz, ox + lean, ht, oz + lean);
    h.push(0, 0, 1);
    nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  return g;
}

/** Wind-swept grass: grey and stunted on blighted tiles, tall and green once restored. */
class Grass {
  private blocks: { mesh: THREE.InstancedMesh; restore: THREE.InstancedBufferAttribute; owner: number[]; x: number; z: number }[] = [];
  readonly time = { value: 0 };

  constructor(scene: THREE.Object3D, private map: ShrineMap) {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      useNoise(sh);
      sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aH; attribute float aRestore; attribute float aSeed;
          uniform float uTime; varying float vH; varying float vR; varying vec3 vG;
          ${NOISE_GLSL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vH = aH; vR = aRestore;
          transformed.y *= mix(0.4, 1.0, aRestore);
          vec3 ip = instanceMatrix[3].xyz;
          // Meadow patch and dry-straw values are per clump, so work them out here, not per pixel.
          vG = vec3(dFbm(ip.xz * 0.3), smoothstep(0.58, 0.8, dFbm(ip.xz * 0.13 + 9.0)), aSeed);
          float w = sin(uTime * 1.7 + ip.x * 0.33 + ip.z * 0.21 + aSeed * 6.28) * 0.6
                  + sin(uTime * 3.3 + ip.x * 0.8 - ip.z * 0.5) * 0.25;
          float bend = aH * aH * mix(0.06, 0.22, aRestore);
          transformed.x += w * bend;
          transformed.z += w * bend * 0.6;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vH; varying float vR; varying vec3 vG;`)
        // Blades are thin cards: light both faces as if facing up, so backfaces are not black.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
          vec3 dead = mix(vec3(0.07, 0.055, 0.08), vec3(0.22, 0.17, 0.24), vH);
          // Meadow variation: darker lush patches, dry straw-colored patches, per-clump tint.
          float gp = vG.x, dry = vG.y;
          vec3 live = mix(vec3(0.04, 0.15, 0.025), vec3(0.24, 0.52, 0.09), vH) * mix(0.72, 1.15, gp);
          live = mix(live, mix(vec3(0.09, 0.09, 0.03), vec3(0.45, 0.42, 0.17), vH), dry * 0.75);
          live *= 0.85 + 0.3 * vG.z;
          live = mix(live, live * vec3(1.15, 1.05, 0.7), vH * vH * 0.5); // sun-bleached tips
          vec4 diffuseColor = vec4(mix(dead, live, vR), opacity);`);
    };

    const groups = new Map<string, number[]>();
    map.tiles.forEach((t, i) => { const k = `${Math.floor(t.x / BLOCK)},${Math.floor(t.z / BLOCK)}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(i); });
    const base = clumpGeometry(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [key, ids] of groups) {
      const n = ids.length * CLUMPS_PER_TILE, geo = new THREE.BufferGeometry(), restore = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage), seed = new Float32Array(n), owner: number[] = [];
      for (const a of ['position', 'normal', 'aH']) geo.setAttribute(a, base.attributes[a]);
      geo.setAttribute('aRestore', restore); geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.receiveShadow = true;
      let i = 0;
      for (const ti of ids) for (let k = 0; k < CLUMPS_PER_TILE; k++, i++) {
        const t = map.tiles[ti];
        p.set(t.x + (Math.random() - 0.5) * TILE, 0, t.z + (Math.random() - 0.5) * TILE);
        const worn = pathAmount(p.x, p.z);
        m.compose(p, q.setFromAxisAngle(up, Math.random() * 6.28), s.setScalar(worn > 0.5 ? 0 : ((0.85 + Math.random() * 0.55) * (1 - worn)) / S));
        mesh.setMatrixAt(i, m);
        seed[i] = Math.random();
        owner.push(ti);
      }
      mesh.computeBoundingSphere();
      scene.add(mesh);
      const [bx, bz] = key.split(',').map(Number);
      this.blocks.push({ mesh, restore, owner, x: (bx + 0.5) * BLOCK, z: (bz + 0.5) * BLOCK });
    }
  }

  /** (x, z) and `far` in plan units: blocks past it are neither drawn nor updated. */
  update(t: number, x: number, z: number, far: number) {
    this.time.value = t;
    const tiles = this.map.tiles;
    for (const b of this.blocks) {
      if (!(b.mesh.visible = Math.hypot(b.x - x, b.z - z) < far + BLOCK * 0.7)) continue;
      const a = b.restore.array as Float32Array;
      let dirty = false;
      for (let i = 0; i < a.length; i++) { const v = tiles[b.owner[i]].shown; if (a[i] !== v) { a[i] = v; dirty = true; } }
      if (dirty) b.restore.needsUpdate = true;
    }
  }
}

/** Soft light shafts and drifting motes over the hub; they fade in as the world heals. */
class Ambience {
  private rays: THREE.Mesh[] = [];
  private rayMat: THREE.MeshBasicMaterial;
  private motes: THREE.Points;
  private moteMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Object3D) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,240,190,1)');
    grad.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const side = g.createLinearGradient(0, 0, 64, 0); // soft sides, so a shaft has no edge
    side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.5, 'rgba(0,0,0,1)'); side.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = side; g.fillRect(0, 0, 64, 64);
    this.rayMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    const rayGeo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
    for (let i = 0; i < 7; i++) {
      const r = new THREE.Mesh(rayGeo, this.rayMat);
      const a = i * 0.9 + Math.random() * 0.4, d = 3 + Math.random() * 7;
      r.position.set(Math.cos(a) * d * 1.3, 16, Math.sin(a) * d * 1.3);
      r.scale.set(1.2 + Math.random() * 1.8, 17, 1);
      r.rotation.z = 0.35; // slanted like late sun
      this.rays.push(r);
      scene.add(r);
    }

    const N = 260, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * 30;
      pos.set([Math.cos(a) * d, 0.4 + Math.random() * 4, Math.sin(a) * d], i * 3);
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.moteMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uScale: { value: innerHeight } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.6 + aSeed * 30.0) * 0.6;
          p.x += sin(uTime * 0.3 + aSeed * 17.0) * 0.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uScale * 0.045 / -mv.z;
          vA = 0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 40.0);
        }`,
      fragmentShader: `uniform float uAlpha; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(1.0, 0.9, 0.55, smoothstep(0.5, 0.0, d) * vA * uAlpha);
        }`,
    });
    this.motes = new THREE.Points(geo, this.moteMat);
    this.motes.frustumCulled = false;
    scene.add(this.motes);
  }

  update(t: number, restore: number, camera: THREE.Camera) {
    const k = THREE.MathUtils.smoothstep(restore, 0.15, 0.8);
    this.rayMat.opacity = k * 0.1;
    for (const r of this.rays) {
      r.visible = k > 0.01;
      r.rotation.y = Math.atan2(camera.position.x / S - r.position.x, camera.position.z / S - r.position.z);
    }
    this.moteMat.uniforms.uTime.value = t;
    this.moteMat.uniforms.uAlpha.value = k;
    this.moteMat.uniforms.uScale.value = innerHeight;
    this.motes.visible = k > 0.01;
  }
}

/** Grade + vignette: desaturated violet while blighted, warm and rich once restored. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uRestore: { value: 0 }, uKick: { value: 0 }, uShock: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uAsp: { value: 1.6 }, uInk: { value: 0 }, uSeed: { value: 0 }, uHurt: { value: 0 }, uDread: { value: 0 }, uT: { value: 0 }, uNoiseTex: { value: null } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uRestore, uKick, uAsp, uInk, uSeed, uHurt, uDread, uT; ${NOISE_GLSL} uniform vec4 uShock; varying vec2 vUv;
    float h1(float n) { return fract(sin(n * 91.345 + uSeed) * 47453.5453); }
    void main() {
      vec3 c;
      vec2 uv = vUv;
      if (uShock.w > 0.002) { // a pressure wave bends the picture as it passes
        vec2 d = (vUv - uShock.xy) * vec2(uAsp, 1.0); float l = length(d), w = (l - uShock.z) / (0.05 + uShock.z * 0.12);
        uv -= d / max(l, 0.001) * w * exp(-w * w) * uShock.w * 0.075 / vec2(uAsp, 1.0);
      }
      if (uKick > 0.004) { // radial smear and colour split, strongest at the rim
        vec2 o = (uv - 0.5) * uKick * 0.07; c = vec3(0.0);
        for (int i = 0; i < 6; i++) { float k = float(i) / 5.0; c.r += texture2D(tDiffuse, uv - o * (k + 0.16)).r; c.g += texture2D(tDiffuse, uv - o * k).g; c.b += texture2D(tDiffuse, uv - o * (k - 0.16)).b; }
        c /= 6.0;
      } else c = texture2D(tDiffuse, uv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 blight = mix(vec3(l), c, 0.92) * vec3(1.02, 0.97, 1.04);
      vec3 warm = mix(vec3(l), c, 1.15) * vec3(1.04, 1.01, 0.94);
      c = mix(blight, warm, uRestore);
      float d = distance(vUv, vec2(0.5));
      c *= mix(1.0, smoothstep(0.9, 0.3, d), mix(0.38, 0.3, uRestore));
      if (uDread > 0.01) { // colour drains toward bruise and ash; black veins creep in from the rim and breathe
        float lu = dot(c, vec3(0.299, 0.587, 0.114)), hot = smoothstep(0.1, 0.4, max(c.r, max(c.g, c.b)) - lu);
        vec3 sick = mix(vec3(lu) * vec3(1.0, 0.9, 1.06), c, 0.42 + 0.5 * hot); sick = mix(sick * sick * (3.0 - 2.0 * sick), sick, 0.75);
        c = mix(c, sick, uDread * 0.9);
        vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0); float rim = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0, beat = 0.5 + 0.5 * sin(uT * 1.15);
        float vein = 1.0 - smoothstep(0.0, 0.045 + 0.05 * rim, abs(dFbm(q * 2.3 + dNoise(q * 3.0 + uT * 0.02) * 0.35) - 0.5));
        float creep = smoothstep(0.98 - 0.2 * uDread - 0.035 * beat, 1.04, rim + (dNoise(q * 3.4) - 0.5) * 0.3);
        c *= 1.0 - uDread * (0.34 * smoothstep(0.32, 0.85, d) + creep * (0.35 + 0.6 * vein));
      }
      c = mix(c, vec3(0.42, 0.02, 0.03), uHurt * smoothstep(0.32, 0.85, d) * 0.75);
      if (uInk != 0.0) { // impact frame: two tones and radial ink strokes
        vec2 q = (vUv - uShock.xy) * vec2(uAsp, 1.0); float a = atan(q.y, q.x) * 34.0, r = length(q), id = floor(a), f = abs(fract(a) - 0.5);
        float stroke = step(0.45, h1(id)) * smoothstep(0.5, 0.2, f + (1.0 - smoothstep(0.18 + 0.4 * h1(id + 7.0), 1.0, r)) * 0.5);
        float tone = smoothstep(0.2, 0.27, l + (h1(floor(vUv.y * 260.0)) - 0.5) * 0.03), v = max(tone, stroke);
        if (uInk < 0.0) v = 1.0 - v;
        c = mix(vec3(0.015, 0.03, 0.028), vec3(0.95, 1.0, 0.9), v);
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Restore-driven look for the shrine: grass, fog, sky, light shafts and post-processing. */
export class Visuals {
  private grass: Grass;
  private forest: Forest;
  private ambience: Ambience;
  readonly wild: WildGrass;
  private scenery: Scenery;
  private landmarks: Landmarks;
  readonly air: Atmosphere;
  private composer: EffectComposer;
  private target: THREE.WebGLRenderTarget;
  private bloom!: UnrealBloomPass;
  private renderPass: RenderPass;
  private grade: ShaderPass;
  private shown = 0;
  private slow = 0;
  private warmup = 4;
  private fast = 0;
  /** Highest pixel ratio we allow: device ratio, at most 2, and no more than ~2.4 MP rendered (≈1080p x1.15). */
  private auto = true; private view = 1;
  private cap = Visuals.ratioCap();
  private ratio = this.cap;

  private static skyEnv(renderer: THREE.WebGLRenderer) {
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD;
        void main(){
          float y = vD.y;
          vec3 sky = mix(vec3(0.85, 0.84, 0.78), vec3(0.42, 0.6, 0.82), smoothstep(0.0, 0.7, y));
          vec3 ground = mix(vec3(0.3, 0.32, 0.2), vec3(0.12, 0.1, 0.07), smoothstep(0.0, -0.5, y));
          vec3 c = y > 0.0 ? sky : ground;
          c += vec3(2.4, 2.1, 1.6) * pow(max(dot(vD, normalize(vec3(0.5, 0.75, 0.35))), 0.0), 64.0);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    env.add(new THREE.Mesh(geo, mat));
    const pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(env, 0.02);
    pm.dispose(); geo.dispose(); mat.dispose();
    return rt.texture;
  }

  /** Pixels rendered at most, and resolution scale, from the quality setting. */
  private static budget = 2.4e6; private static scale = 1;
  private static ratioCap() {
    return Math.max(0.6, Math.min(devicePixelRatio, 2, Math.sqrt(Visuals.budget / Math.max(1, innerWidth * innerHeight)))) * Visuals.scale;
  }

  /** Applies a graphics preset. `auto` lets the resolution drop when frames run slow. */
  setQuality(q: { level: 0 | 1 | 2; scale: number; auto: boolean; bloom: boolean; grass: number; shadows: boolean }) {
    Visuals.budget = [1.3e6, 2.4e6, 4.2e6][q.level]; Visuals.scale = q.scale;
    this.auto = q.auto; this.view = [0.62, 1, 1.25][q.level];
    this.everyFrame = q.level === 2;
    const samples = [0, 2, 4][q.level];
    if (this.target.samples !== samples) { for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = samples; t.dispose(); } this.target.samples = samples; }
    this.bloom.enabled = q.bloom;
    this.wild.density = q.grass;
    this.air.shadows(q.shadows, [1024, 2048, 3072][q.level]);
    this.cap = Visuals.ratioCap(); this.applyRatio(this.cap);
  }

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, land: THREE.Group, private camera: THREE.PerspectiveCamera, map: ShrineMap) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    // Image-based light for the textured models (Wren, bosses): a soft sky/ground gradient baked once into a PMREM and
    // set on their materials only (see pbr.ts), so the many small flat-colored props don't pay for the lookup.
    SKY_ENV.tex = Visuals.skyEnv(renderer);
    this.forest = new Forest(land as unknown as THREE.Scene, map);
    this.grass = new Grass(land, map);
    this.wild = new WildGrass(scene, this.forest.time, this.forest.global);
    this.ambience = new Ambience(land);
    this.scenery = new Scenery(land);
    this.landmarks = new Landmarks(land as unknown as THREE.Scene);
    this.air = new Atmosphere(scene);
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); // smooth edges: the post chain bypasses the canvas's own antialiasing
    this.composer = new EffectComposer(renderer, this.target);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    // Bloom is a soft glow, so it runs at a third of the render size.
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.34, 0.62, 0.98);
    const bloomSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w: number, h: number) => bloomSize(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 3)));
    this.composer.addPass(bloom); this.bloom = bloom;
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); useNoise(this.grade);
    this.composer.addPass(this.grade);
    addEventListener('resize', () => {
      this.cap = Visuals.ratioCap();
      if (this.ratio > this.cap) this.applyRatio(this.cap); else this.composer.setSize(innerWidth, innerHeight);
    });
    this.applyRatio(this.ratio);
  }

  /** Punches the lens (0..1); it settles in about a quarter second. */
  kick(k: number) { const u = this.grade.uniforms.uKick; u.value = Math.max(u.value, k); }
  private shockT = -1; private shockK = 0; private inkT = -1; private pt = new THREE.Vector3(); private lensAt = performance.now();
  /** Sends a ripple through the picture from a point in the world. */
  shock(x: number, y: number, z: number, k = 1) {
    if (!this.strobe && k > 0.6) k = 0.6;
    const p = this.pt.set(x, y, z).project(this.camera), u = this.grade.uniforms.uShock.value as THREE.Vector4, behind = p.z > 1;
    u.x = behind ? 0.5 : THREE.MathUtils.clamp(p.x * 0.5 + 0.5, -0.2, 1.2); u.y = behind ? 0.5 : THREE.MathUtils.clamp(p.y * 0.5 + 0.5, -0.2, 1.2);
    this.shockT = 0; this.shockK = k;
  }
  /** Flashing ink frames on the heaviest blows; off when screen shake is turned down. */
  strobe = true;
  /** A few frames of stark ink, centred on the last shock. */
  ink() { if (this.strobe) { this.inkT = 0; this.grade.uniforms.uSeed.value = Math.random() * 10; } }
  hurt() { this.grade.uniforms.uHurt.value = 1; }
  /** Runs on real time, so a frozen moment still ripples. */
  private lens() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.lensAt) / 1000), u = this.grade.uniforms, s = u.uShock.value as THREE.Vector4;
    this.lensAt = now; u.uAsp.value = innerWidth / innerHeight;
    if (this.shockT >= 0) { this.shockT += dt; const k = this.shockT / 0.6; s.z = 0.02 + 1.25 * (1 - (1 - Math.min(1, k)) ** 2); s.w = this.shockK * Math.max(0, 1 - k); if (k >= 1) { this.shockT = -1; s.w = 0; } }
    if (this.inkT >= 0) { this.inkT += dt; u.uInk.value = this.inkT < 0.05 ? 1 : this.inkT < 0.1 ? -1 : 0; if (this.inkT >= 0.1) this.inkT = -1; }
    u.uHurt.value = u.uHurt.value < 0.01 ? 0 : u.uHurt.value * Math.exp(-dt * 3.2);
  }

  /** Render another scene (a zone such as the cave), or null for the shrine world. */
  setScene(s: THREE.Scene | null) { this.renderPass.scene = s ?? this.scene; }

  /** Per-frame upkeep while a zone is shown: resolution scaling and the colour grade only. */
  tick(dt: number, grade: number, dread = 0, t = 0) {
    this.adaptResolution(dt);
    this.grade.uniforms.uDread.value = dread; this.grade.uniforms.uT.value = t % 1000;
    this.grade.uniforms.uRestore.value = grade;
  }

  /** 0..1 from dread.ts: how near the Blight is. */
  set dread(k: number) { this.air.dread = k; this.scenery.gloom = k; this.dreadTo = k; }
  private dreadTo = 0;
  /** Skips whatever the haze hides. */
  readonly cull = new Culler();
  /** Above 1, the haze draws back (wide shots). */
  vista = 1;

  /** (x, z): the player, whom the sun's shadow map follows. */
  update(dt: number, t: number, restore: number, x: number, z: number) {
    this.adaptResolution(dt);
    this.shown += (restore - this.shown) * Math.min(1, dt * 2);
    const k = this.shown;
    this.air.update(dt, t, x, z, k);
    (this.scene.background as THREE.Color).copy(this.air.dead).lerp(this.air.live, k);
    const fog = this.scene.fog as THREE.Fog;
    if (this.air.flash > 0.01) (this.scene.background as THREE.Color).lerp(BOLT, this.air.flash * 0.14);
    fog.color.copy(this.scene.background as THREE.Color);
    fog.near = THREE.MathUtils.lerp(this.air.near, this.air.near + 30, k) * (this.vista > 1 ? 1.5 : 1);
    fog.far = THREE.MathUtils.lerp(this.air.far, this.air.far + 50, k) * this.view * this.vista;
    this.grade.uniforms.uRestore.value = k; { const u = this.grade.uniforms.uDread; u.value += ((this.vista > 1 ? this.dreadTo * 0.5 : this.dreadTo) - u.value) * Math.min(1, dt * 3); } this.grade.uniforms.uT.value = t % 1000;
    this.grass.update(t, x / S, z / S, (Math.min(fog.far, 78) * this.view) / S);
    this.forest.update(t, k, x, z, (fog.far + 12) * Math.min(1, this.view));
    this.wild.update(x, z);
    if (this.vista > 1) this.cull.showAll(); else this.cull.update(x, z, fog.far * 1.02);
    this.scenery.update(t, k, this.forest.westK, this.air.dead, this.air.sunColor);
    this.landmarks.update(t);
    this.ambience.update(t, k, this.camera);
  }

  /** Drops the render resolution quickly when frames run slow, and raises it again slowly when there is headroom. */
  private adaptResolution(dt: number) {
    this.lens();
    const k = this.grade.uniforms.uKick; k.value = k.value < 0.004 ? 0 : k.value * Math.exp(-dt * 9);
    if ((this.warmup -= dt) > 0 || dt > 0.25 || !this.auto) return; // ignore tab switches and load hitches
    this.slow = dt > 1 / 50 ? this.slow + dt : Math.max(0, this.slow - dt);
    this.fast = dt < 1 / 70 ? this.fast + dt : 0;
    if (this.slow > 0.8 && this.ratio > 0.6 * Visuals.scale) { this.slow = 0; this.fast = 0; this.applyRatio(Math.max(0.6 * Visuals.scale, this.ratio - 0.15)); }
    else if (this.fast > 6 && this.ratio < this.cap) { this.fast = 0; this.applyRatio(Math.min(this.cap, this.ratio + 0.1)); }
  }

  private applyRatio(r: number) {
    this.ratio = r;
    this.renderer.setPixelRatio(r);
    this.composer.setPixelRatio(r);
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
  }

  cameraLimit(fx: number, fz: number, dx: number, dz: number, dist: number) { return this.forest.cameraLimit(fx, fz, dx, dz, dist); }

  /** The shadow map is redrawn every frame on High, every other frame below it. */
  private everyFrame = false; private odd = false;
  render() {
    this.odd = !this.odd; this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.needsUpdate = this.everyFrame || this.odd;
    this.composer.render();
  }
}
