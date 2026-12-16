import * as THREE from 'three';
import { NOISE_GLSL, useNoise } from './forest';
import { OPEN, fbm, noise2, RAVINE, FALL, DEAD_GROVE, S } from './map';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Soft round puff, used for clouds, mist and spray. */
export function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const x = 64 + rand(-26, 26), y = 64 + rand(-14, 14), r = rand(26, 44);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Camera-facing cards drawn in one call. Each instance matrix gives center and size;
 * cards drift sideways over time and fade with distance and the uAlpha uniform.
 */
export function cards(count: number, place: (i: number) => [number, number, number, number, number], tex: THREE.Texture, color: THREE.Color, additive = false) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uColor: { value: color }, uAlpha: { value: 0 }, uTime: { value: 0 }, uDrift: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uDrift; varying vec2 vUv; varying float vFade;
      void main() {
        vec3 c = instanceMatrix[3].xyz;
        float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
        c.x += sin(uTime * 0.07 + c.z * 0.13) * 2.0 * uDrift;
        c.y += sin(uTime * 0.5 + c.x) * 0.15 * uDrift;
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        mv.xy += position.xy * vec2(sx, sy) * length(modelMatrix[0].xyz);
        vUv = uv;
        vFade = smoothstep(2.0, 8.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying float vFade;
      void main() {
        float a = texture2D(uMap, vUv).a * uAlpha * vFade;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, count);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const [x, y, z, w, h] = place(i);
    im.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(w, h, 1)));
  }
  im.frustumCulled = false;
  return { mesh: im, u: mat.uniforms };
}

/** Distant scenery that the blight's fog hides and restoring reveals, plus the dead grove mist and the waterfall. */
export class Scenery {
  private sky: THREE.ShaderMaterial;
  private clouds; private mist; private spray;
  private fall: THREE.ShaderMaterial;
  private haze = { value: 1 };
  private deadSky = new THREE.Color(0x3d3550); private liveSky = new THREE.Color(0x3f86cf);
  private fallDead = new THREE.Color(0x6a5a78); private fallLive = new THREE.Color(0xcff4ff);

  constructor(scene: THREE.Group) {
    const fog = (scene.parent as THREE.Scene).fog as THREE.Fog;
    // Sky dome: horizon matches the fog, zenith deepens to blue as the world heals.
    this.sky = new THREE.ShaderMaterial({
      uniforms: { uHorizon: { value: fog.color }, uZenith: { value: new THREE.Color() }, uSun: { value: new THREE.Color(0xffe0b0) }, uT: { value: 0 }, uK: { value: 0 }, uG: { value: 0 }, uNoiseTex: { value: null } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uHorizon, uZenith, uSun; uniform float uT, uK, uG; varying vec3 vP; ${NOISE_GLSL}
        float cl(vec2 p){ return dFbm(p) * 0.6 + dFbm(p * 2.7 + 3.1) * 0.28 + dNoise(p * 9.0) * 0.12; }
        void main(){
          vec3 d = normalize(vP), L = normalize(vec3(18.0, 34.0, 14.0)); float h = clamp(d.y, 0.0, 1.0), s = max(0.0, dot(d, L));
          vec3 c = mix(uHorizon, uZenith, pow(h, 0.55));
          c += uSun * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.35 + smoothstep(0.9988, 0.9994, s) * 6.0);
          if (d.y > 0.015) { // two decks of cloud on a flat ceiling, lit from the sun's side
            vec2 p = d.xz / (d.y + 0.12); float far = smoothstep(0.015, 0.16, d.y);
            float a = cl(p * 1.15 + uT * vec2(0.006, 0.004)), b = cl((p + L.xz * 0.16) * 1.15 + uT * vec2(0.006, 0.004)), cover = mix(0.43, 0.5, uK);
            float m = smoothstep(cover, cover + 0.2, a), lit = clamp(0.62 + (a - b) * 5.0, 0.0, 1.0);
            vec3 cc = mix(mix(uHorizon, uZenith, 0.35) * 0.82, mix(uHorizon, vec3(1.0), 0.6) + uSun * 0.16, lit) + uSun * pow(s, 10.0) * 0.4;
            cc = mix(cc, uHorizon * mix(0.45, 1.25, lit), uG * 0.9);
            c = mix(c, cc, m * far * 0.92);
            float wisp = smoothstep(0.5, 0.85, dFbm(p * vec2(0.5, 2.2) + uT * 0.004 + 20.0)); c = mix(c, mix(uHorizon, vec3(1.0), 0.5), wisp * far * 0.28 * (1.0 - m) * (1.0 - uG * 0.8));
          }
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    useNoise(this.sky);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), this.sky);
    dome.renderOrder = -1;
    dome.frustumCulled = false;
    dome.onBeforeRender = (_r, _s, cam) => dome.position.copy(cam.position).divideScalar(S);
    scene.add(dome);

    // Mountain ring far beyond the forest: one mesh, snow on the peaks.
    const A = 180, R = 7, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const ridge = 0.35 + 0.65 * fbm(ca * 2.2 + 7, sa * 2.2 + 3);
      for (let j = 0; j < R; j++) {
        const t = j / (R - 1), r = 185 + t * 60;
        const lump = Math.sin(t * Math.PI) * (0.75 + 0.5 * noise2(a * 9, t * 3));
        const h = -2 + lump * ridge * 62 * (0.65 + 0.35 * noise2(a * 23, t * 5)); // stays inside the play camera's view
        pos.push(ca * r, h, sa * r);
        const snow = THREE.MathUtils.smoothstep(h, 30, 42), rock = THREE.MathUtils.smoothstep(h, 5, 12);
        const g = 0.6 + 0.4 * noise2(a * 30, h * 0.2);
        col.push(THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.03, 0.12, rock), 0.85, snow) * g,
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.07, 0.12, rock), 0.88, snow) * g,
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.03, 0.13, rock), 0.92, snow) * g);
        if (i < A && j < R - 1) { const k = i * R + j; idx.push(k, k + 1, k + R + 1, k, k + R + 1, k + R); }
      }
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    mg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    mg.setIndex(idx);
    mg.computeVertexNormals();
    // Own haze instead of scene fog (they sit past the fog's far plane): hidden in the blight, hazy blue when healed.
    const mmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
    mmat.onBeforeCompile = (sh) => {
      sh.uniforms.uHaze = { value: fog.color }; sh.uniforms.uAmt = this.haze;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHaze; uniform float uAmt;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, uAmt);');
    };
    const mountains = new THREE.Mesh(mg, mmat);
    scene.add(mountains);

    // Far forest floor and low-poly treetops between the play forest and the mountains.
    const ground = new THREE.Mesh(new THREE.RingGeometry(OPEN + 26, 260, 48, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x0c1a08 }));
    ground.position.y = -0.8;
    scene.add(ground);
    const N = 650, cones = new THREE.InstancedMesh(new THREE.ConeGeometry(2.4, 9, 6).translate(0, 4.2, 0), new THREE.MeshLambertMaterial(), N);
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = rand(148, 190), k = rand(0.45, 0.85);
      cones.setMatrixAt(i, m.compose(p.set(Math.cos(a) * r, -1, Math.sin(a) * r), q, s.set(k, k * rand(0.8, 1.3), k)));
      cones.setColorAt(i, c.setRGB(rand(0.02, 0.05), rand(0.07, 0.13), rand(0.02, 0.04)));
    }
    scene.add(cones);

    const puff = puffTexture();
    this.clouds = cards(28, (i) => { const a = (i / 28) * Math.PI * 2 + rand(-0.1, 0.1), r = rand(150, 210); return [Math.cos(a) * r, rand(14, 30), Math.sin(a) * r, rand(30, 48), rand(8, 13)]; }, puff, new THREE.Color(0xffffff));
    this.mist = cards(26, () => { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * DEAD_GROVE.r; return [DEAD_GROVE.x + Math.cos(a) * r, rand(0.6, 2.2), DEAD_GROVE.z + Math.sin(a) * r, rand(8, 13), rand(3, 4.5)]; }, puff, new THREE.Color(0x6f9e9a));
    this.spray = cards(14, () => [RAVINE.cx + rand(-2.2, 2.2), rand(-3, 0.5), FALL.z + rand(0.3, 2.5), rand(2.5, 4.5), rand(2, 3.5)], puff, new THREE.Color(0xe8f6ff));
    scene.add(this.clouds.mesh, this.mist.mesh, this.spray.mesh);

    // Waterfall: a curtain of scrolling streaks from the plateau down into the river.
    this.fall = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color() }, ...THREE.UniformsLib.fog },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position; p.z += (1.0 - uv.y) * (1.0 - uv.y) * 0.9; // arcs out from the lip
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main() {
          float y = vUv.y + uTime * 0.9;
          float streak = n(vec2(vUv.x * 26.0, y * 3.0)) * 0.6 + n(vec2(vUv.x * 60.0, y * 7.0)) * 0.4;
          float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          float foam = smoothstep(0.25, 0.0, vUv.y);
          vec3 col = mix(uColor * 0.5, uColor * 1.05, smoothstep(0.35, 0.8, streak) + foam);
          gl_FragColor = vec4(col, (0.55 + 0.4 * streak + foam * 0.3) * edge);
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    });
    const H = FALL.upperWater + 3.4;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(RAVINE.half * 2 - 0.3, H, 1, 8), this.fall);
    sheet.position.set(RAVINE.cx, -3.4 + H / 2, FALL.z - 0.15);
    scene.add(sheet);
  }

  /** 0..1 from dread.ts: turns the clouds to smoke. */
  set gloom(g: number) { this.sky.uniforms.uG.value = g; }
  update(t: number, k: number, westK: number, horizon: THREE.Color, sun: THREE.Color) {
    this.sky.uniforms.uT.value = t; this.sky.uniforms.uK.value = k; this.sky.uniforms.uSun.value.copy(sun);
    this.deadSky.copy(horizon).multiplyScalar(0.55);
    this.sky.uniforms.uZenith.value.copy(this.deadSky).lerp(this.liveSky, k);
    this.clouds.u.uTime.value = t; this.clouds.u.uAlpha.value = 0; this.clouds.mesh.visible = false; // the sky shader draws the clouds now
    this.mist.u.uTime.value = t; this.mist.u.uAlpha.value = 0.3 * (1 - THREE.MathUtils.smoothstep(westK, 0.2, 0.8));
    this.spray.u.uTime.value = t * 3; this.spray.u.uAlpha.value = 0.15 + 0.2 * k;
    this.haze.value = THREE.MathUtils.lerp(1, 0.42, THREE.MathUtils.smoothstep(k, 0.2, 0.9));
    this.fall.uniforms.uTime.value = t;
    this.fall.uniforms.uColor.value.copy(this.fallDead).lerp(this.fallLive, k);
  }
}
