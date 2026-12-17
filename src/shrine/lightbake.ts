import * as THREE from 'three';
import { ATLAS, RANGE, unwrapFlat, wallUv, type Chart } from './lightmap';

/** Development tool: bakes the light of a place into its atlas. It is run from the console (`bakeLight('old')`) after a
 *  place has been changed, and is left out of the released game. Everything is done with the game's own renderer. */
export interface BakeJob {
  scene: THREE.Scene; land: THREE.Group; charts: Chart[]; /** Half the ground covered, in the land's units. */ E: number; ground: THREE.BufferGeometry[];
  sun: { dir: THREE.Vector3; color: THREE.Color; power: number }; sky: THREE.Color; below: THREE.Color; hemi: number;
  /** x, y, z (land units), size, r, g, b. */
  lamps: number[][];
  /** Moving things, left out of it. */
  hide: THREE.Object3D[];
}

export async function bake(renderer: THREE.WebGLRenderer, job: BakeJob): Promise<Blob> {
  const { scene, land, charts, E } = job, size = land.scale.x;
  const seen: [THREE.Object3D, boolean][] = []; const put = (o: THREE.Object3D, v: boolean) => { seen.push([o, o.visible]); o.visible = v; };
  for (const o of job.hide) put(o, false);
  scene.traverse((o) => { if ((o as THREE.Light).isLight) put(o, false); });
  // The atlas laid out as geometry: the ground as it is, and one quad a hand's breadth off every wall and roof.
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], q: [number, number] = [0, 0];
  charts.forEach((c, i) => {
    const k = Math.cos(c.yaw), n = Math.sin(c.yaw), OFF = 0.14, H = c.h;
    const P = (a: number, y: number, b: number) => [c.x + a * k + b * n, y, c.z - a * n + b * k];
    for (let s = 0; s < 5; s++) {
      const g = 6; // cut up, so nothing is lost to a long thin triangle
      for (let u = 0; u < g; u++) for (let v = 0; v < g; v++) for (const [a, b] of [[u, v], [u + 1, v], [u, v + 1], [u + 1, v], [u + 1, v + 1], [u, v + 1]]) {
        const fa = a / g, fb = b / g, x = (fa - 0.5) * c.w, z = (s === 4 ? fb - 0.5 : fa - 0.5) * c.d, y = s === 4 ? H + 0.1 : fb * H;
        const p = s === 0 ? P(x, y, c.d / 2 + OFF) : s === 1 ? P(c.w / 2 + OFF, y, z) : s === 2 ? P(x, y, -c.d / 2 - OFF) : s === 3 ? P(-c.w / 2 - OFF, y, z) : P(x, y, z);
        const w = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 1, 0]][s];
        pos.push(...p); nor.push(w[0] * k + w[2] * n, w[1], -w[0] * n + w[2] * k); wallUv(i, s, fa, fb, q); uv.push(q[0], q[1]);
      }
    }
  });
  const walls = new THREE.BufferGeometry(); walls.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); walls.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); walls.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, transparent: true, forceSinglePass: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1;').replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_Position = vec4(uv1 * 2.0 - 1.0, 0.0, 1.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;');
  };
  const LAYER = 7, sheet = new THREE.Group();
  for (const g of [...job.ground, walls]) { if (g !== walls) unwrapFlat(g, E); const m = new THREE.Mesh(g, mat); m.layers.set(LAYER); m.frustumCulled = false; m.receiveShadow = true; sheet.add(m); }
  sheet.position.y = 0.02; land.add(sheet);
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 2000); cam.position.set(0, 300, 0.1); cam.lookAt(0, 0, 0); cam.layers.set(LAYER);
  const rt = new THREE.WebGLRenderTarget(ATLAS, ATLAS, { type: THREE.FloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false }), fog = scene.fog, bg = scene.background; scene.fog = null; scene.background = null;
  const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear, sAuto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = true;
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.autoClear = false;

  const L = new THREE.DirectionalLight(0xffffff, 1), W = E * size * 1.15; L.castShadow = true; L.layers.enable(LAYER); L.shadow.camera.layers.enable(1); L.shadow.mapSize.set(4096, 4096); L.shadow.bias = -0.0004; L.shadow.normalBias = 0.08; L.shadow.radius = 1;
  Object.assign(L.shadow.camera, { left: -W, right: W, top: W, bottom: -W, near: 1, far: 900 }); scene.add(L, L.target);
  const shine = async (d: THREE.Vector3, c: THREE.Color, p: number) => { L.position.copy(d).multiplyScalar(420); L.color.copy(c); L.intensity = p; renderer.render(scene, cam); };
  const v = new THREE.Vector3(), SUN = 24, SKY = 110, golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < SUN; i++) { const r = Math.sqrt((i + 0.5) / SUN) * 0.045, a = i * golden; v.copy(job.sun.dir).normalize().add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a * 1.3) * r, Math.sin(a) * r)).normalize(); await shine(v, job.sun.color, job.sun.power / SUN); }
  for (let i = 0; i < SKY; i++) { const y = (i + 0.5) / SKY, r = Math.sqrt(1 - y * y), a = i * golden; v.set(Math.cos(a) * r, Math.max(0.06, y), Math.sin(a) * r).normalize(); await shine(v, job.sky, (2 * job.hemi) / SKY); if (i % 16 === 15) await new Promise((f) => setTimeout(f, 0)); }
  scene.remove(L, L.target); L.dispose();
  const H = new THREE.HemisphereLight(job.sky.clone().multiplyScalar(0.16), job.below.clone().multiplyScalar(0.75), job.hemi); H.layers.enable(LAYER); scene.add(H); renderer.render(scene, cam); scene.remove(H); // what comes back off the ground
  const P = new THREE.PointLight(0xffffff, 1, 1, 2); P.layers.enable(LAYER); scene.add(P);
  for (const [x, y, z, s, r, g, b] of job.lamps) { P.position.set(x * size, Math.max(0.6, y * size), z * size); P.color.setRGB(r, g, b); P.intensity = s * s * 2.2; P.distance = 5 + s * 2.4; renderer.render(scene, cam); }
  scene.remove(P);

  const F = new Float32Array(ATLAS * ATLAS * 4); renderer.readRenderTargetPixels(rt, 0, 0, ATLAS, ATLAS, F);
  renderer.setRenderTarget(null); renderer.setClearColor(clear, alpha); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = sAuto; rt.dispose(); land.remove(sheet); walls.dispose(); mat.dispose(); scene.fog = fog; scene.background = bg;
  for (const [o, was] of seen.reverse()) o.visible = was;
  // Grow every island a few pixels into the gaps, so filtering never reaches the dark between them.
  let full = new Uint8Array(ATLAS * ATLAS); for (let i = 0; i < full.length; i++) full[i] = F[i * 4 + 3] > 0 ? 1 : 0;
  for (let pass = 0; pass < 6; pass++) { const next = full.slice(); for (let y = 0; y < ATLAS; y++) for (let x = 0; x < ATLAS; x++) { const i = y * ATLAS + x; if (full[i]) continue; let n = 0, r = 0, g = 0, b = 0; for (const j of [x ? i - 1 : -1, x < ATLAS - 1 ? i + 1 : -1, i - ATLAS, i + ATLAS]) if (j >= 0 && j < full.length && full[j]) { r += F[j * 4]; g += F[j * 4 + 1]; b += F[j * 4 + 2]; n++; } if (n) { F[i * 4] = r / n; F[i * 4 + 1] = g / n; F[i * 4 + 2] = b / n; next[i] = 1; } } full = next; }
  const c = document.createElement('canvas'); c.width = c.height = ATLAS; const ctx = c.getContext('2d')!, img = ctx.createImageData(ATLAS, ATLAS);
  for (let i = 0; i < ATLAS * ATLAS; i++) { for (let k = 0; k < 3; k++) { const t = Math.min(1, Math.max(0, F[i * 4 + k] / RANGE)); img.data[i * 4 + k] = 255 * (t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055); } img.data[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return new Promise((f) => c.toBlob((b) => f(b!), 'image/webp', 0.9));
}
