import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/** The winged spitter: the flying shooter's body. Wings beat on their own bones, the hanging pods swing, and it
 *  swells before it fires. The caller moves it; this only poses it. */
let proto: THREE.Object3D | null = null;
let tex: THREE.MeshStandardMaterialParameters = {};
const waiting: (() => void)[] = [];
export const onSpitter = (f: () => void) => { if (proto) f(); else waiting.push(f); };
new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}models/spitter.glb`, (g) => {
  const m = g.scene;
  m.scale.multiplyScalar(2.1); // wingspan about 2 m
  m.updateMatrixWorld(true);
  m.traverse((o) => {
    const k = o as THREE.SkinnedMesh;
    if (!k.isSkinnedMesh) return;
    k.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.75, 0), 1.6).applyMatrix4(k.matrixWorld.clone().invert());
    const s = k.material as THREE.MeshStandardMaterial;
    tex = { map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, emissiveMap: s.map, roughness: 0.55, metalness: 0 };
  });
  proto = m;
  for (const f of waiting.splice(0)) f();
});
export const spitterMaterial = (emissive: number) => new THREE.MeshStandardMaterial({ ...tex, color: new THREE.Color(1.7, 1.7, 1.7), emissive, emissiveIntensity: 0.9, side: THREE.DoubleSide });

interface Joint { b: THREE.Object3D; rest: THREE.Quaternion; ax: THREE.Vector3; az: THREE.Vector3 }
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

export class Spitter {
  readonly model: THREE.Object3D;
  private j: Record<string, Joint> = {};
  private beat = Math.random() * 6; private spread = 0; private swell = 0; private kick = 0; private limp = 0;

  constructor(mat: THREE.Material) {
    this.model = clone(proto!);
    this.model.updateMatrixWorld(true);
    const inv = this.model.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.model.traverse((o) => {
      const k = o as THREE.Mesh;
      if (k.isMesh) { k.material = mat; k.castShadow = true; }
      if ((o as THREE.Bone).isBone && o.parent) {
        // The model's x and z axes as seen from this bone's parent, so a joint can be turned in model space.
        const p = o.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv).invert();
        this.j[o.name] = { b: o, rest: o.quaternion.clone(), ax: new THREE.Vector3(1, 0, 0).applyQuaternion(p), az: new THREE.Vector3(0, 0, 1).applyQuaternion(p) };
      }
    });
  }
  private turn(n: string, z: number, x = 0) {
    const j = this.j[n];
    if (j) j.b.quaternion.copy(q1.setFromAxisAngle(j.az, z)).multiply(q2.setFromAxisAngle(j.ax, x)).multiply(j.rest);
  }

  /** Recoil from its own shot or from a blow. */
  jolt(k = 1) { this.kick = Math.max(this.kick, k); }

  /** `wind` 0..1 while it gathers a shot; `effort` how hard it is flying; `dead` lets it fall limp. */
  update(dt: number, t: number, wind: number, effort: number, dead = false) {
    const k = Math.min(1, dt * 9);
    this.spread += ((wind > 0 ? 1 : 0) - this.spread) * k; this.swell += (wind - this.swell) * Math.min(1, dt * 14);
    this.limp += ((dead ? 1 : 0) - this.limp) * Math.min(1, dt * 6); this.kick *= Math.exp(-dt * 7);
    this.beat += dt * (8 + effort * 5) * (1 - this.spread * 0.55) * (1 - this.limp);
    const s = Math.sin(this.beat), lag = Math.sin(this.beat - 0.9), live = 1 - this.limp, flap = (0.1 + s * 0.62) * live - this.limp * 1.1 + this.spread * 0.35, tip = (lag * 0.5 - 0.05) * live - this.limp * 0.6;
    this.turn('bone_9', -flap, this.kick * 0.3); this.turn('bone_11', -tip); // its right wing (-x)
    this.turn('bone_16', flap, this.kick * 0.3); this.turn('bone_17', tip);
    const sw = Math.sin(t * 2.3) * 0.16, swx = Math.cos(t * 1.9) * 0.14 - effort * 0.25 + this.kick * 0.6;
    this.turn('bone_1', sw, swx); this.turn('bone_4', sw * 0.8 + 0.05, swx * 0.9); this.turn('bone_21', Math.sin(t * 3.1) * 0.08);
    const b = 1 + this.swell * 0.16 - this.kick * 0.1 + Math.sin(t * 2.7) * 0.018;
    this.model.scale.setScalar(2.1).multiply(V.set(b * (1 + this.kick * 0.12), b * (1 - this.kick * 0.14), b));
    this.model.position.y = -0.75 - s * 0.07 * live; // centred on the body; each downbeat lifts it
    this.model.position.z = -this.kick * 0.3;
    this.model.rotation.x = 0.1 + effort * 0.22 - this.swell * 0.3 + this.limp * 1.2;
  }
}
const V = new THREE.Vector3();

/** Blight bolt: a boiling ball with a hot core, dragging a tail. One shared material, one mesh per bolt. */
export const boltTime = { value: 0 };
const boltGeo = new THREE.PlaneGeometry(1, 1);
const boltMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: boltTime },
  // A card along the flight line that always faces the camera; local +z is the direction of travel.
  vertexShader: `varying vec2 vP; varying float vS; void main(){
      vec3 c = modelMatrix[3].xyz, f = normalize(modelMatrix[2].xyz), v = normalize(cameraPosition - c), s = normalize(cross(f, v) + 1e-4);
      vP = vec2(position.x * 2.0, position.y * 2.0); vS = c.x;
      vec3 up = normalize(cross(s, v)); float al = abs(dot(f, v));
      vec3 w = c + s * position.x * 1.5 + mix(f, up, al) * (position.y * 1.5 + min(0.0, position.y) * 2.6 * (1.0 - al));
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
  fragmentShader: `uniform float uT; varying vec2 vP; varying float vS;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){ vec2 p = vP; float r = length(p) * 1.7, q = n(p * 4.0 + vec2(vS, uT * 6.0)) * 0.6 + n(p * 9.0 + uT * 9.0) * 0.4;
      float ball = smoothstep(1.0, 0.25, r + (q - 0.5) * 0.6), core = exp(-r * r * 7.0), rim = smoothstep(0.35, 0.0, abs(r - 0.62 + (q - 0.5) * 0.3));
      float w = 0.42 * smoothstep(-1.0, -0.05, p.y), tail = step(p.y, 0.05) * smoothstep(w, 0.0, abs(p.x) + (q - 0.5) * 0.25) * smoothstep(-1.0, 0.0, p.y);
      vec3 c = vec3(0.35, 0.02, 0.7) * ball + vec3(0.85, 0.2, 1.0) * rim * ball * 1.3 + vec3(1.0, 0.8, 1.0) * core * 1.6 + vec3(0.5, 0.06, 0.85) * tail * (0.4 + q);
      gl_FragColor = vec4(c, 1.0); }`,
});
export const makeBolt = () => { const m = new THREE.Mesh(boltGeo, boltMat); m.frustumCulled = false; m.renderOrder = 6; return m; };
