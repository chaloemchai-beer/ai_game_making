import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, leafMaterial, shrubGeometry, stoneGeometry, stoneMaterial, useNoise } from '../forest';
import { groundY, W } from '../map';
import { CITY_LIST, type CityId } from '../cities';
import { onLang, tr } from '../i18n';

/** The doors between places: a ring of old stone with light turning inside it, a sign floating above and a thin column
 *  of light that shows over the trees. Two lead to Mossbrook (the glade where Wren wakes, the end of the trail) and one
 *  to each city; their sisters inside lead back out. Step through, or press E. */
export const PORTAL = {
  /** Metres: how near to press E, and how near the light pulls Wren through by itself. */
  reach: 4.6, step: 1.05,
};
export type Place = 'village' | CityId;
/** Deep colour, bright colour, glow. */
type Light = [number, number, number];
const WARM: Light = [0x24604a, 0xdc9a38, 0xffc25e];
/** Every door of the open world, in metres. */
export const DOORS: { x: number; z: number; face: number; to: Place; name: string; light: Light }[] = [
  ...[{ x: 6.4, z: 21.2, face: -0.95 }, { x: -26, z: -25, face: 0 }].map((d) => ({ ...W(d), face: d.face, to: 'village' as Place, name: 'Mossbrook', light: WARM })),
  ...CITY_LIST.map((c) => ({ ...W(c.door), face: c.door.face, to: c.id as Place, name: c.name, light: c.light })),
];

const R = 1.75, MID = 2.15; // ring radius and height of its centre, metres
const time = { value: 0 };

function swirl(light: Light) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: time, uNoiseTex: { value: null }, uA: { value: new THREE.Color(light[0]) }, uB: { value: new THREE.Color(light[1]) }, uC: { value: new THREE.Color(light[2]) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uT; uniform vec3 uA, uB, uC; ${NOISE_GLSL}
      void main(){
        float r = length(vP) / ${R.toFixed(2)}, a = atan(vP.y, vP.x), tw = a + (1.0 - r) * 3.4 - uT * 0.55;
        vec2 q = vec2(cos(tw), sin(tw)) * r * 2.2; // twisting the plane keeps the seam out of the noise
        float n = dFbm(q + uT * 0.07) * 0.65 + dNoise(q * 2.6 - uT * 0.11) * 0.35, arm = 0.5 + 0.5 * sin(tw * 3.0 + n * 5.0);
        vec3 c = mix(uA, uB, smoothstep(0.3, 0.85, n * 0.75 + arm * 0.35));
        c += mix(uC, vec3(1.0), 0.25) * (pow(smoothstep(0.6, 0.0, r), 2.0) * 0.75 + pow(smoothstep(0.7, 1.0, r), 2.0) * 0.9 * (0.5 + 0.5 * arm));
        c += uC * smoothstep(0.66, 0.8, n) * 0.35;
        gl_FragColor = vec4(c, smoothstep(1.02, 0.97, r) * 0.94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  useNoise(m);
  return m;
}

/** The sign above the ring: a roundel with the place's emblem cut into it, and its name. */
function sign(to: Place, name: string, light: Light) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 256;
  const g = c.getContext('2d')!, hex = `#${new THREE.Color(light[2]).getHexString()}`;
  g.translate(320, 0);
  g.shadowColor = hex; g.shadowBlur = 22;
  g.fillStyle = hex; g.beginPath(); g.moveTo(0, 14); g.lineTo(74, 88); g.lineTo(0, 162); g.lineTo(-74, 88); g.closePath(); g.fill();
  g.shadowBlur = 0; g.fillStyle = g.strokeStyle = '#201a12'; g.lineJoin = g.lineCap = 'round';
  const poly = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  if (to === 'village') poly(0, 46, 42, 86, 30, 86, 30, 122, 8, 122, 8, 98, -8, 98, -8, 122, -30, 122, -30, 86, -42, 86);
  else if (to === 'old') { poly(-34, 122, -34, 74, -14, 74, -14, 122); poly(-9, 122, -9, 48, 11, 42, 11, 122); poly(16, 122, 16, 84, 36, 84, 36, 122); }
  else if (to === 'mere') { g.beginPath(); g.moveTo(0, 44); g.bezierCurveTo(44, 96, 30, 126, 0, 126); g.bezierCurveTo(-30, 126, -44, 96, 0, 44); g.fill(); }
  else if (to === 'fire') { g.beginPath(); g.moveTo(4, 40); g.bezierCurveTo(40, 78, 36, 122, 0, 126); g.bezierCurveTo(-36, 122, -36, 92, -14, 76); g.bezierCurveTo(-8, 88, -2, 70, 4, 40); g.fill(); }
  else { g.lineWidth = 7; for (let i = 0; i < 6; i++) { g.save(); g.translate(0, 88); g.rotate((i * Math.PI) / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -40); g.moveTo(-11, -34); g.lineTo(0, -22); g.lineTo(11, -34); g.stroke(); g.restore(); } }
  g.font = '500 50px "Noto Serif Thai", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 12; g.fillStyle = '#fff8e8'; g.fillText(tr(name), 0, 212, 620); g.fillText(tr(name), 0, 212, 620);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Stone ring, dais and shrubs, built once and shared by every door. */
let stone: THREE.BufferGeometry | null = null;
function stones() {
  if (stone) return stone;
  const parts: THREE.BufferGeometry[] = [], N = 17;
  for (let i = 0; i < N; i++) { // voussoirs, the topmost a tall keystone
    const a = (i / N) * Math.PI * 2 + Math.PI / 2, key = i === 0, g = stoneGeometry(new THREE.BoxGeometry(key ? 0.82 : 0.71, key ? 1 : 0.56 + (i % 3) * 0.05, key ? 0.95 : 0.72 + (i % 2) * 0.08, 3, 3, 3), 0.035, 2.6, 0.3);
    g.rotateZ(a - Math.PI / 2); g.translate(Math.cos(a) * (R + 0.26), MID + Math.sin(a) * (R + 0.26), 0); parts.push(g);
  }
  parts.push(stoneGeometry(new THREE.CylinderGeometry(2.75, 2.95, 0.16, 26, 1), 0.03, 1.6, 0.26).translate(0, 0.05, 0));
  for (const x of [-2.35, 2.35]) { // a lantern stone either side
    parts.push(stoneGeometry(new THREE.BoxGeometry(0.5, 1.15, 0.5, 2, 4, 2), 0.04, 2.6, 0.3).translate(x, 0.55, 1));
    parts.push(stoneGeometry(new THREE.BoxGeometry(0.74, 0.16, 0.74, 2, 1, 2), 0.03, 2.6, 0.3).translate(x, 1.72, 1));
    for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) parts.push(stoneGeometry(new THREE.BoxGeometry(0.09, 0.5, 0.09), 0, 1, 0.22).translate(x + dx, 1.4, 1 + dz));
  }
  return (stone = mergeGeometries(parts)!);
}

export class Portal {
  readonly obj = new THREE.Group();
  private sign: THREE.Sprite;
  private motes: THREE.Points;
  private beam: THREE.Mesh | null = null;

  /** (x, y, z) in metres; `beam` adds the column of light that shows from afar. */
  constructor(scene: THREE.Object3D, x: number, y: number, z: number, face: number, beam: boolean, private to: Place, private name: string, private tone: Light = WARM) {
    const g = this.obj, glowC = new THREE.Color(tone[2]), tint = `vec3(${glowC.toArray().map((v) => v.toFixed(3)).join(', ')})`;
    const ring = new THREE.Mesh(stones(), stoneMaterial()); ring.castShadow = ring.receiveShadow = true;
    const light = new THREE.Mesh(new THREE.CircleGeometry(R + 0.04, 48), swirl(tone)); light.position.set(0, MID, 0);
    // Lantern flames and gold runes set into the ring: one bright, unlit mesh.
    const glow: THREE.BufferGeometry[] = [];
    for (const sx of [-2.35, 2.35]) glow.push(new THREE.OctahedronGeometry(0.17, 1).translate(sx, 1.4, 1));
    for (let i = 1; i < 17; i += 2) { const a = (i / 17) * Math.PI * 2 + Math.PI / 2; for (const s of [-1, 1]) glow.push(new THREE.OctahedronGeometry(0.1, 0).scale(1, 1.7, 0.5).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * (R + 0.28), MID + Math.sin(a) * (R + 0.28), s * 0.39)); }
    const lit = new THREE.Mesh(mergeGeometries(glow)!, new THREE.MeshBasicMaterial({ color: glowC.clone().multiplyScalar(1.5) }));
    // Greenery at the foot.
    const leaf = leafMaterial(0.02, 0.2); leaf.mat.color.set(0x9fcf6a);
    const bush = new THREE.InstancedMesh(shrubGeometry([[0.35, 0.6, 34]]), leaf.mat, 5), m = new THREE.Matrix4();
    ([[-2.7, 0.1, 1], [2.75, 0, 0.9], [-1.9, -0.9, 0.8], [2, -0.8, 1.05], [-3, 1.2, 0.6]] as const).forEach(([bx, bz, k], i) => bush.setMatrixAt(i, m.makeRotationY(i * 1.7).scale(new THREE.Vector3(k, k * 0.9, k)).setPosition(bx, 0, bz)));
    bush.customDepthMaterial = leaf.depth; bush.castShadow = true;
    // Warm light pooled on the ground in front.
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz / 4.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; void main(){ float k = smoothstep(1.0, 0.0, length(vP)); gl_FragColor = vec4(${tint} * 0.45 * k * k, 1.0); }`,
    }));
    pool.position.set(0, 0.16, 0.6);
    // Sparks that rise through the ring.
    const n = 46, pos = new Float32Array(n * 3), sd = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * 2.3; pos.set([Math.cos(a) * r, 0, Math.sin(a) * r * 0.5], i * 3); sd[i] = Math.random(); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aS', new THREE.BufferAttribute(sd, 1));
    this.motes = new THREE.Points(pg, new THREE.ShaderMaterial({
      uniforms: { uT: time, uH: { value: 700 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aS; uniform float uT, uH; varying float vA; void main(){ float k = fract(uT * (0.11 + aS * 0.1) + aS * 7.0); vec3 p = position; p.y = k * 4.6; p.x += sin(uT + aS * 40.0) * 0.3;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(uH * (0.05 + aS * 0.06) / max(0.5, -mv.z), 20.0); vA = smoothstep(0.0, 0.15, k) * smoothstep(1.0, 0.6, k); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(${tint} * smoothstep(0.5, 0.0, d) * vA, 1.0); }`,
    }));
    this.motes.frustumCulled = false;
    this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: sign(to, name, tone), transparent: true, depthWrite: false, fog: false })); this.sign.scale.set(4.25, 1.7, 1); this.sign.position.set(0, 5.5, 0);
    g.add(ring, light, lit, bush, pool, this.motes, this.sign);
    if (beam) {
      const H = 60;
      this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, H, 16, 1, true).translate(0, H / 2 + 4.6, 0), new THREE.ShaderMaterial({
        uniforms: { uT: time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
        fragmentShader: `varying float vY; varying vec3 vN, vV; uniform float uT; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(${tint} * e * smoothstep(0.0, 0.05, vY) * pow(clamp(1.0 - vY, 0.0, 1.0), 1.3) * (0.42 + 0.06 * sin(uT * 1.7 - vY * 30.0)), 1.0); }`,
      }));
      g.add(this.beam);
    }
    g.position.set(x, y, z); g.rotation.y = face;
    scene.add(g);
  }

  update(t: number) {
    time.value = t;
    this.sign.position.y = 5.45 + Math.sin(t * 1.3) * 0.1;
    (this.motes.material as THREE.ShaderMaterial).uniforms.uH.value = innerHeight;
  }
  /** Redraws the name after a change of language. */
  relabel() { const m = this.sign.material; m.map?.dispose(); m.map = sign(this.to, this.name, this.tone); }
}

/** The doors of the open world. `scene` is in metres. */
export function buildDoors(scene: THREE.Scene) {
  const doors = DOORS.map((d) => new Portal(scene, d.x, groundY(d.x, d.z), d.z, d.face, true, d.to, d.name, d.light));
  onLang(() => doors.forEach((d) => d.relabel()));
  return doors;
}
