import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, leafMaterial, shrubGeometry, stoneGeometry, stoneMaterial, useNoise } from '../forest';
import { groundHeight, S } from '../map';
import { onLang, tr } from '../i18n';

/** The doors to Mossbrook: a ring of old stone with warm light turning inside it, a house sign floating above and a
 *  thin column of light that shows over the trees. One stands in the glade where Wren wakes, one at the end of the
 *  Mossbrook trail, and their sister inside the village leads back out. Step through, or press E. */
export const PORTAL = {
  /** Plan positions and the way each faces. */
  doors: [{ x: 6.4, z: 21.2, face: -0.95 }, { x: -26, z: -25, face: 0 }],
  /** Metres: how near to press E, and how near the light pulls Wren through by itself. */
  reach: 4.6, step: 1.05,
};
/** World places of the overworld doors. */
export const VILLAGE_DOORS = PORTAL.doors.map((d) => ({ x: d.x * S, z: d.z * S, face: d.face }));

const R = 1.75, MID = 2.15; // ring radius and height of its centre, metres
const time = { value: 0 };

function swirl() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: time, uNoiseTex: { value: null } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uT; ${NOISE_GLSL}
      void main(){
        float r = length(vP) / ${R.toFixed(2)}, a = atan(vP.y, vP.x), tw = a + (1.0 - r) * 3.4 - uT * 0.55;
        vec2 q = vec2(cos(tw), sin(tw)) * r * 2.2; // twisting the plane keeps the seam out of the noise
        float n = dFbm(q + uT * 0.07) * 0.65 + dNoise(q * 2.6 - uT * 0.11) * 0.35, arm = 0.5 + 0.5 * sin(tw * 3.0 + n * 5.0);
        vec3 c = mix(vec3(0.02, 0.15, 0.11), vec3(0.72, 0.30, 0.04), smoothstep(0.3, 0.85, n * 0.75 + arm * 0.35));
        c += vec3(1.0, 0.86, 0.5) * (pow(smoothstep(0.6, 0.0, r), 2.0) * 0.75 + pow(smoothstep(0.7, 1.0, r), 2.0) * 0.9 * (0.5 + 0.5 * arm));
        c += vec3(1.0, 0.95, 0.75) * smoothstep(0.66, 0.8, n) * 0.35;
        gl_FragColor = vec4(c, smoothstep(1.02, 0.97, r) * 0.94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  useNoise(m);
  return m;
}

/** The sign above the ring: a gold roundel with a house cut into it. */
function sign() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  g.shadowColor = 'rgba(255,196,96,.9)'; g.shadowBlur = 22;
  g.fillStyle = '#ffd98a'; g.beginPath(); g.moveTo(256, 14); g.lineTo(330, 88); g.lineTo(256, 162); g.lineTo(182, 88); g.closePath(); g.fill();
  g.shadowBlur = 0; g.fillStyle = '#2c2413';
  g.beginPath(); g.moveTo(256, 46); g.lineTo(298, 86); g.lineTo(286, 86); g.lineTo(286, 122); g.lineTo(264, 122); g.lineTo(264, 98); g.lineTo(248, 98); g.lineTo(248, 122); g.lineTo(226, 122); g.lineTo(226, 86); g.lineTo(214, 86); g.closePath(); g.fill();
  g.font = '500 50px "Noto Serif Thai", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 12; g.fillStyle = '#fff4da'; g.fillText(tr('Mossbrook'), 256, 212); g.fillText(tr('Mossbrook'), 256, 212);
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
  constructor(scene: THREE.Object3D, x: number, y: number, z: number, face: number, beam: boolean) {
    const g = this.obj;
    const ring = new THREE.Mesh(stones(), stoneMaterial()); ring.castShadow = ring.receiveShadow = true;
    const light = new THREE.Mesh(new THREE.CircleGeometry(R + 0.04, 48), swirl()); light.position.set(0, MID, 0);
    // Lantern flames and gold runes set into the ring: one bright, unlit mesh.
    const glow: THREE.BufferGeometry[] = [];
    for (const sx of [-2.35, 2.35]) glow.push(new THREE.OctahedronGeometry(0.17, 1).translate(sx, 1.4, 1));
    for (let i = 1; i < 17; i += 2) { const a = (i / 17) * Math.PI * 2 + Math.PI / 2; for (const s of [-1, 1]) glow.push(new THREE.OctahedronGeometry(0.1, 0).scale(1, 1.7, 0.5).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * (R + 0.28), MID + Math.sin(a) * (R + 0.28), s * 0.39)); }
    const lit = new THREE.Mesh(mergeGeometries(glow)!, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc25e).multiplyScalar(1.5) }));
    // Greenery at the foot.
    const leaf = leafMaterial(0.02, 0.2); leaf.mat.color.set(0x9fcf6a);
    const bush = new THREE.InstancedMesh(shrubGeometry([[0.35, 0.6, 34]]), leaf.mat, 5), m = new THREE.Matrix4();
    ([[-2.7, 0.1, 1], [2.75, 0, 0.9], [-1.9, -0.9, 0.8], [2, -0.8, 1.05], [-3, 1.2, 0.6]] as const).forEach(([bx, bz, k], i) => bush.setMatrixAt(i, m.makeRotationY(i * 1.7).scale(new THREE.Vector3(k, k * 0.9, k)).setPosition(bx, 0, bz)));
    bush.customDepthMaterial = leaf.depth; bush.castShadow = true;
    // Warm light pooled on the ground in front.
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz / 4.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; void main(){ float k = smoothstep(1.0, 0.0, length(vP)); gl_FragColor = vec4(vec3(0.5, 0.3, 0.1) * k * k, 1.0); }',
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
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.76, 0.36) * smoothstep(0.5, 0.0, d) * vA, 1.0); }',
    }));
    this.motes.frustumCulled = false;
    this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: sign(), transparent: true, depthWrite: false, fog: false })); this.sign.scale.set(3.4, 1.7, 1); this.sign.position.set(0, 5.5, 0);
    g.add(ring, light, lit, bush, pool, this.motes, this.sign);
    if (beam) {
      const H = 60;
      this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, H, 16, 1, true).translate(0, H / 2 + 4.6, 0), new THREE.ShaderMaterial({
        uniforms: { uT: time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying float vY; varying vec3 vN, vV; uniform float uT; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(vec3(1.0, 0.68, 0.26) * e * smoothstep(0.0, 0.05, vY) * pow(clamp(1.0 - vY, 0.0, 1.0), 1.3) * (0.42 + 0.06 * sin(uT * 1.7 - vY * 30.0)), 1.0); }',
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
  relabel() { const m = this.sign.material; m.map?.dispose(); m.map = sign(); }
}

/** The two doors of the open world. `scene` is in metres. */
export function buildVillageDoors(scene: THREE.Scene) {
  const doors = VILLAGE_DOORS.map((d, i) => new Portal(scene, d.x, groundHeight(PORTAL.doors[i].x, PORTAL.doors[i].z) * S, d.z, d.face, true));
  onLang(() => doors.forEach((d) => d.relabel()));
  return doors;
}
