import * as THREE from 'three';
import { CITIES, CITY_LIST, type CityId, type CityState } from './cities';
import { haloTexture, Kit } from './kit';
import { noise2 } from './map';

/** The four cities as the open world sees them: skylines far past the forest, one to each corner, drawn in haze. They are
 *  never reached on foot. Each is a single mesh, plus one draw for all their lights; a saved city burns brighter. */
const makeRnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
type K = Kit;
const up = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.translate(0, -g.boundingBox!.min.y, 0); };

const DRAW: Record<CityId, (k: K, r: () => number, light: (x: number, y: number, z: number, s: number) => void) => void> = {
  // Broken towers, one leaning on its neighbour.
  old(k, r, light) {
    for (let i = 0; i < 46; i++) {
      const x = (r() - 0.5) * 96, z = (r() - 0.5) * 34, mid = 1 - Math.abs(x) / 62, h = (14 + r() * 40) * (0.45 + mid * 0.95), w = 5 + r() * 5, lean = r() < 0.16 ? (r() - 0.5) * 0.2 : 0;
      k.add(up(new THREE.BoxGeometry(w, h, w * 0.9)), 0x8a7d78, x, -4, z, 0, r() * 0.5, lean); k.add(up(new THREE.BoxGeometry(w * 0.55, h * 0.14, w * 0.5)), 0x7a6f6c, x + lean * -h + (r() - 0.5) * 2, h * 0.97 - 4, z, 0.1, r());
      for (let f = 6; f < h - 5; f += 4.4) k.box(0x4a4348, w * 1.01, 1.3, w * 0.91, x - lean * f, f - 4, z, 0, 0, lean);
      if (i % 5 === 0) light(x, h * (0.3 + r() * 0.5), z + 5, 5);
    }
    k.pole(0x8a7d78, [-8, 0, 0], [-8, 78, 0], 2.2, 0.5, 6); k.box(0x7a6f6c, 12, 1.2, 1.2, -8, 56, 0); light(-8, 78, 0, 9);
  },
  // Domes and spires behind a wall of falling water.
  mere(k, r, light) {
    for (let i = 0; i < 40; i++) {
      const x = (r() - 0.5) * 92, z = (r() - 0.5) * 32, h = (10 + r() * 24) * (1.5 - Math.abs(x) / 60), w = 2.4 + r() * 3;
      k.add(up(new THREE.CylinderGeometry(w * 0.9, w, h, 10)), 0xc4c6bc, x, -4, z); k.add(new THREE.SphereGeometry(w * 1.12, 12, 7, 0, 6.2832, 0, 1.5708), r() < 0.65 ? 0x3f9c9a : 0xcf7a62, x, h - 4, z, 0, 0, 0, 1, 1.3, 1); k.add(new THREE.ConeGeometry(w * 0.16, w * 2, 5), 0xe0d4a8, x, h + w * 2 - 4, z);
      if (i % 4 === 0) light(x, h * 0.7, z + 4, 5);
    }
    k.add(up(new THREE.CylinderGeometry(6, 8, 46, 14)), 0xd0d2c6, 0, -4, -4); k.add(new THREE.SphereGeometry(9, 16, 9, 0, 6.2832, 0, 1.5708), 0x3f9c9a, 0, 42, -4, 0, 0, 0, 1, 1.2, 1); k.add(new THREE.ConeGeometry(1.3, 18, 6), 0xe0d4a8, 0, 61, -4); light(0, 70, -4, 14);
    for (let i = 0; i < 9; i++) k.add(up(new THREE.BoxGeometry(5 + r() * 3, 26 + r() * 10, 1.5)), 0xe8fbff, (i - 4) * 13, -6, -22);
    for (let i = 0; i < 12; i++) k.add(up(new THREE.ConeGeometry(10 + r() * 7, 30 + r() * 26, 7)), 0x7d929c, (i - 5.5) * 11, -6, -32 - r() * 8, 0, r() * 6);
  },
  // A mountain with a burning throat, black towers at its foot.
  fire(k, r, light) {
    const g = new THREE.CylinderGeometry(7, 54, 84, 30, 16, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 84 + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + (noise2(a * 5 + 20, y * 4) - 0.5) * 0.4; p.setXYZ(i, p.getX(i) * f, y ** 1.35 * 84 - 6, p.getZ(i) * f); }
    g.computeVertexNormals(); k.add(g, 0x4a3a3c, 0, 0, -26);
    for (let i = 0; i < 34; i++) {
      const x = (r() - 0.5) * 98, z = 8 + r() * 24, h = 10 + r() * 24, w = 3.5 + r() * 4;
      k.add(up(new THREE.CylinderGeometry(w * 0.62, w, h, 4)), 0x4a3c3e, x, -4, z, 0, 0.78); k.add(up(new THREE.CylinderGeometry(w * 0.4, w * 0.6, h * 0.5, 4)), 0x54423f, x, h - 4, z, 0, 0.78); k.add(new THREE.ConeGeometry(w * 0.62, w * 1.1, 4), 0xa85a34, x, h * 1.5 + w * 0.5 - 4, z, 0, 0.78);
      if (i % 2) light(x, h * (0.35 + r() * 0.8), z + w, 5.5);
    }
    light(0, 80, -26, 52); for (let i = 0; i < 9; i++) light(Math.sin(i * 1.7) * (8 + i * 2.6), 72 - i * 7.4, -14 + i * 2.2, 9);
  },
  // Spires of ice, the tallest of anything.
  ice(k, r, light) {
    for (let i = 0; i < 44; i++) {
      const x = (r() - 0.5) * 94, z = (r() - 0.5) * 34, h = (14 + r() * 34) * (1.5 - Math.abs(x) / 54), w = 2 + r() * 3.4, tower = i % 3 === 0;
      if (tower) { k.add(up(new THREE.CylinderGeometry(w * 0.9, w * 1.1, h * 0.7, 10)), 0xe4edf6, x, -4, z); k.add(up(new THREE.ConeGeometry(w * 1.35, h * 0.34, 10)), 0x5f8fc4, x, h * 0.7 - 4, z); light(x, h * 0.5, z + w, 5); }
      else { k.add(up(new THREE.CylinderGeometry(w * 0.8, w, h * 0.78, 6)), 0xa8d4f2, x, -4, z, 0, r() * 6, (r() - 0.5) * 0.16); k.add(up(new THREE.ConeGeometry(w * 0.8, h * 0.24, 6)), 0xd6eefc, x, h * 0.775 - 4, z); }
    }
    for (const [x, h, t] of [[-5, 78, 0.1], [6, 70, -0.13], [0, 88, 0], [12, 48, -0.22], [-13, 52, 0.2]]) k.add(up(new THREE.ConeGeometry(4.6, h, 6)), 0xb8e0fa, x, -4, -6, 0, x, t);
    light(0, 46, 2, 26); for (let i = 0; i < 13; i++) k.add(up(new THREE.ConeGeometry(12 + r() * 8, 28 + r() * 24, 7)), 0xc6d4e6, (i - 6) * 11, -8, -34 - r() * 8, 0, r() * 6);
  },
};

export class FarCities {
  private amt = { value: 0.6 }; private k = new THREE.Vector4(); private goal = new THREE.Vector4();
  private lights: THREE.ShaderMaterial;

  /** `land` is the scaled land group; `fog` gives the colour the distance fades to. */
  constructor(land: THREE.Group, fog: THREE.Fog, private states: Record<CityId, CityState>) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uHaze = { value: fog.color }; sh.uniforms.uAmt = this.amt;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform vec3 uHaze; uniform float uAmt;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, mix(0.97, uAmt, smoothstep(4.0, 20.0, vH)));'); // sinks into the haze at its foot
    };
    const pos: number[] = [], col: number[] = [], who: number[] = [];
    CITY_LIST.forEach((c, i) => {
      const kit = new Kit(mat, 0.06), yaw = Math.atan2(-c.far.x, -c.far.z), M = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(1, 0.62, 1)).setPosition(c.far.x, 5, c.far.z), v = new THREE.Vector3(), q = new THREE.Color(c.light[2]).lerp(new THREE.Color(c.light[1]), 0.5);
      kit.at.copy(M);
      DRAW[c.id](kit, makeRnd(71 + i * 13), (x, y, z, s) => { v.set(x, y, z).applyMatrix4(M); pos.push(v.x, v.y, v.z, s); col.push(q.r, q.g, q.b); who.push(i); });
      const m = kit.build(land, false)!; m.receiveShadow = false;
    });
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1);
    g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(col), 3)); g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(who), 1));
    this.lights = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: haloTexture() }, uT: { value: 0 }, uK: { value: this.k } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 aP; attribute vec3 aC; attribute float aI; uniform float uT; uniform vec4 uK; varying vec2 vU; varying vec3 vC; void main(){ vU = uv; float k = aI < 0.5 ? uK.x : aI < 1.5 ? uK.y : aI < 2.5 ? uK.z : uK.w; vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0); mv.xy += position.xy * aP.w * 1.6 * (1.0 + 0.35 * k); mv.z += 6.0; vC = aC * (0.34 + 0.66 * k) * (0.92 + 0.08 * sin(uT * 1.3 + aP.x)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * texture2D(uMap, vU).a, 1.0); }',
    });
    const l = new THREE.Mesh(g, this.lights); l.frustumCulled = false; land.add(l);
  }

  /** `clear`: 0..1, how healed the land is; `gloom`: 0..1, how near the Blight is. */
  update(dt: number, t: number, clear: number, gloom: number) {
    this.lights.uniforms.uT.value = t;
    this.goal.fromArray(CITY_LIST.map((c) => (this.states[c.id].saved ? 1 : 0))); this.k.lerp(this.goal, Math.min(1, dt));
    this.amt.value = 0.42 - 0.12 * clear + 0.12 * gloom;
  }
}
export const farOf = (id: CityId) => CITIES[id].far;
