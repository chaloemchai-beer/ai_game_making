import * as THREE from 'three';
import { NOISE_GLSL, useNoise } from './forest';
import { groundY } from './map';

/**
 * Holes in the land, without touching the terrain: a sheet lies over the ground, and each pixel of it looks down its own
 * ray until it meets a wall or the dark. A pit in the middle, and seven cracks running out from it, widening past the ring.
 */
export function chasm() {
  const W = 92, g = new THREE.PlaneGeometry(W, W, 80, 80).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundY(p.getX(i), p.getZ(i)) + 0.09);
  const u = { uOpen: { value: 0 }, uT: { value: 0 }, uNoiseTex: { value: null } };
  const m = new THREE.ShaderMaterial({
    uniforms: u, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vW; uniform float uOpen, uT; ${NOISE_GLSL}
      float hole(vec2 p){ // below zero is open
        float r = length(p), a = atan(p.y, p.x), n = dNoise(p * 0.55) - 0.5, d = r - uOpen * 11.6 + n * 1.5;
        float reach = smoothstep(r - 4.0, r + 2.0, uOpen * 46.0) * smoothstep(44.0, 30.0, r) * uOpen, w = (r < 21.5 ? 0.16 : 0.16 + (r - 21.5) * 0.24) * reach;
        // the nearest of the seven cracks, each wandering as it runs
        float s = a - 0.35 - sin(r * 0.42) * 0.07, q = abs(mod(s + 0.4488, 0.8976) - 0.4488 + sin(r * 1.3 + floor(s / 0.8976 + 0.5) * 2.1) * 0.02) * r;
        return min(d, q - w + n * 0.2 + (1.0 - step(0.001, reach))); }
      void main(){
        float d = hole(vW.xz);
        if (d > 0.0) { if (d > 0.3 || uOpen < 0.02) discard; gl_FragColor = vec4(0.05, 0.035, 0.05, 1.0); return; }
        vec3 v = normalize(vW - cameraPosition); vec2 q = v.xz / max(0.12, -v.y); float y = 0.0, hit = -1.0;
        for (int i = 0; i < 14; i++) { y += 0.35 + float(i) * 0.16; if (hole(vW.xz + q * y) > 0.0) { hit = y; break; } }
        float vein = 1.0 - smoothstep(0.0, 0.12, abs(dFbm(vW.xz * 0.3 + q * y * 0.3 + vec2(0.0, y * 0.4)) - 0.5));
        vec3 c = vec3(0.10, 0.01, 0.16) + vec3(0.25, 0.04, 0.42) * (0.45 + 0.35 * sin(uT * 1.4 + dNoise(vW.xz * 0.2) * 6.0));
        if (hit > 0.0) {
          float s = dNoise(vec2(hit * 2.2, atan(vW.z, vW.x) * 9.0));
          c = mix(vec3(0.13, 0.085, 0.08) * (0.6 + s * 0.8), vec3(0.03, 0.01, 0.05), smoothstep(0.0, 9.0, hit)) + vec3(0.6, 0.11, 0.9) * vein * smoothstep(0.5, 6.0, hit);
        }
        gl_FragColor = vec4(c, 1.0); }`,
  });
  useNoise(m);
  const mesh = new THREE.Mesh(g, m); mesh.visible = false; mesh.frustumCulled = false;
  return { mesh, u };
}

/** A root thrown up out of the ground: thick at the foot, hooked at the tip. `h` metres tall, `r` thick. */
export function rootGeometry(h: number, r: number, hook: number, seed: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(new THREE.Vector3(Math.sin(t * 5 + seed) * 0.07 * t * h, -1 + t * (h + 1) * (1 - 0.18 * t * t * hook), Math.sin(t * t * 2.2) * hook * h * 0.34)); }
  const c = new THREE.CatmullRomCurve3(pts), N = 26, M = 9, g = new THREE.TubeGeometry(c, N, 1, M), p = g.attributes.position, col = new Float32Array(p.count * 3), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / (M + 1)) / N, a = ((i % (M + 1)) / M) * Math.PI * 2, wave = Math.sin(a * 3 + t * 16 + seed), k = r * (1 - t) ** 0.8 * (1 + 0.16 * wave) + 0.03;
    c.getPointAt(t, o);
    p.setXYZ(i, o.x + (p.getX(i) - o.x) * k, o.y + (p.getY(i) - o.y) * k, o.z + (p.getZ(i) - o.z) * k);
    const v = 0.17 + 0.1 * wave + 0.05 * t; col.set([v * 1.1, v * 0.86, v * 1.05], i * 3);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv');
  return g;
}
