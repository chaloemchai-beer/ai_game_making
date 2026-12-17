import * as THREE from 'three';
import { NOISE_GLSL, useNoise } from './forest';
import { groundHeight, noise2, OPEN, RAVINE, shapeDist, S } from './map';

/**
 * Meadow grass for the open country. One patch of clumps rides along with the camera and wraps on the GPU; a baked
 * height-and-cover map seats every clump on the ground, so the whole map is grassed for a single draw call.
 */
/** Full clumps only near the camera; beyond `NEAR` metres a lighter clump of broad blades stands in for them. */
const NEAR = 14, PATCH = 58, CLUMPS = 26000, HALF = OPEN + 12, TEX = 560;

export class WildGrass {
  readonly mesh = new THREE.Group();
  private u: Record<string, THREE.IUniform>;

  constructor(scene: THREE.Scene, time: { value: number }, restore: { value: number }) {
    const data = new Uint16Array(TEX * TEX * 4), half = THREE.DataUtils.toHalfFloat, one = half(1);
    for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) {
      const x = -HALF + ((i + 0.5) / TEX) * HALF * 2, z = -HALF + ((j + 0.5) / TEX) * HALF * 2, d = shapeDist(x, z), o = (j * TEX + i) * 4;
      const dry = noise2(x * 0.05 + 4, z * 0.05), snow = Math.min(1, Math.max(0, (-z - 50 + (noise2(x * 0.1, z * 0.1) - 0.5) * 10) / 12));
      let cover = Math.min(1, Math.max(0, (d - 0.1) / 0.8)) * Math.min(1, 0.35 + noise2(x * 0.16, z * 0.16) * 1.2);
      if (Math.abs(x - RAVINE.cx) < RAVINE.half + 1.4) cover = 0;
      data[o] = half(groundHeight(x, z) * S); data[o + 1] = half(cover * (1 - snow * 0.85)); data[o + 2] = half(dry); data[o + 3] = one;
    }
    const tex = new THREE.DataTexture(data, TEX, TEX, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;

    const clump = (blades: number, wide: number) => {
      const pos: number[] = [], h: number[] = [], idx: number[] = [];
      for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.5, r = 0.1 + (i % 3) * 0.12, ox = Math.cos(a * 2.1) * r, oz = Math.sin(a * 2.1) * r, ht = 0.4 + (i % 3) * 0.13, cx = Math.cos(a) * wide, cz = Math.sin(a) * wide, lx = Math.cos(a * 1.7) * 0.16, lz = Math.sin(a * 1.7) * 0.16, b = pos.length / 3;
        pos.push(ox - cx, 0, oz - cz, ox + cx, 0, oz + cz);
        if (blades > 3) { // a bent blade: base, waist and tip
          pos.push(ox - cx * 0.75 + lx * 0.35, ht * 0.55, oz - cz * 0.75 + lz * 0.35, ox + cx * 0.75 + lx * 0.35, ht * 0.55, oz + cz * 0.75 + lz * 0.35); h.push(0, 0, 0.55, 0.55, 1); idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
        } else { h.push(0, 0, 1); idx.push(b, b + 1, b + 2); }
        pos.push(ox + lx, ht, oz + lz);
      }
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
      return g;
    };
    this.u = { uTex: { value: tex }, uTime: time, uK: restore, uCam: { value: new THREE.Vector2() } };
    const layer = (g: THREE.InstancedBufferGeometry, PATCH: number, near: boolean) => {
    const N = Math.round(CLUMPS * (PATCH / 58) ** 2), off = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) off[i] = Math.random();
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 3));
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => `wild-${near}`;
    mat.onBeforeCompile = (sh) => {
      useNoise(sh); Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute float aH; attribute vec3 aO; uniform sampler2D uTex; uniform vec2 uCam; uniform float uTime; varying float vH; varying vec3 vG; ${NOISE_GLSL}`)
        .replace('#include <begin_vertex>', `
          vec2 base = aO.xy * ${PATCH.toFixed(1)}, wp = base + ${PATCH.toFixed(1)} * floor((uCam - base) / ${PATCH.toFixed(1)} + 0.5);
          vec4 gd = texture2D(uTex, wp / ${(HALF * 2 * S).toFixed(1)} + 0.5);
          float far = length(wp - uCam), edge = ${near ? `1.0 - smoothstep(${(NEAR - 2).toFixed(1)}, ${NEAR.toFixed(1)}, far)` : `(1.0 - smoothstep(${(PATCH * 0.36).toFixed(1)}, ${(PATCH * 0.49).toFixed(1)}, far)) * smoothstep(${(NEAR - 3).toFixed(1)}, ${(NEAR - 1).toFixed(1)}, far)`}, nearCam = smoothstep(0.9, 2.6, length(wp - cameraPosition.xz)), tall = step(aO.z * 0.95, gd.g) * edge * nearCam * (0.65 + aO.z * 0.7) * (0.7 + 0.6 * dNoise(wp * 0.21));
          float ca = cos(aO.z * 50.0), sa = sin(aO.z * 50.0);
          vec3 transformed = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca) * max(tall, 0.0);
          float gust = dNoise(wp * 0.055 - uTime * vec2(0.11, 0.07)), w = (sin(uTime * 2.1 + wp.x * 0.5 + wp.y * 0.3) * 0.35 + gust * 1.6 - 0.45) * aH * aH * tall * 0.34;
          transformed.xz += vec2(w, w * 0.6);
          vec2 away = wp + transformed.xz - uCam; float press = smoothstep(0.9, 0.2, length(away)) * aH; transformed.xz += normalize(away + 0.001) * press * 0.45; transformed.y *= 1.0 - press * 0.6; // parts round her legs
          transformed += vec3(wp.x, gd.r - 0.03, wp.y);
          vH = aH; vG = vec3(gd.b, aO.z, gust);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec3 vG; uniform float uK;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
          vec3 live = mix(vec3(0.03, 0.10, 0.018), mix(vec3(0.17, 0.40, 0.05), vec3(0.50, 0.42, 0.12), smoothstep(0.45, 0.75, vG.x)), vH) * (0.75 + 0.4 * vG.y);
          live += vec3(0.07, 0.09, 0.03) * vH * vG.z;
          float l = dot(live, vec3(0.3, 0.6, 0.1)); vec3 sick = mix(vec3(l), live, 0.45) * vec3(1.0, 0.94, 0.98);
          vec4 diffuseColor = vec4(mix(sick, live, 0.7 + 0.3 * uK), opacity);`);
    };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.userData.full = N;
    this.mesh.add(m);
    };
    layer(clump(5, 0.028), NEAR * 2 + 1, true);
    layer(clump(3, 0.06), PATCH, false);
    scene.add(this.mesh);
  }

  /** 0..1 share of the clumps to draw. */
  set density(k: number) { for (const m of this.mesh.children as THREE.Mesh[]) (m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(m.userData.full * k); this.mesh.visible = k > 0; }
  update(x: number, z: number) { (this.u.uCam.value as THREE.Vector2).set(x, z); }
}
