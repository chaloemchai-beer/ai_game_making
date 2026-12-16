import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SKY_ENV } from './pbr';

/** Oren's wares as little models: on the counter, held up when chosen, and drawn once as pictures for the list.
 *  Each is about 0.4 m tall and stands on y = 0. */

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, envMap: SKY_ENV.tex, envMapIntensity: 0.6, ...o });
const glowing = (color: number, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
const lathe = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const tubeOf = (pts: [number, number, number][], r: number, closed = false, seg = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), seg, r, 7, closed);
const leather = () => std(0x7a4a28, { roughness: 0.62 });
const gold = () => std(0xd9a441, { metalness: 0.85, roughness: 0.32, envMapIntensity: 1.3 });

function group(...parts: [THREE.BufferGeometry, THREE.Material, number?, number?, number?, number?, number?, number?][]) {
  const g = new THREE.Group();
  for (const [geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = !mat.transparent; g.add(m); }
  return g;
}

/** A pointed leaf, folded a little along its rib. */
function leafGeo(len: number, w: number) {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(w, len * 0.4, 0, len); s.quadraticCurveTo(-w, len * 0.4, 0, 0);
  const g = new THREE.ShapeGeometry(s, 8), p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.5 + Math.sin((p.getY(i) / len) * 2) * len * 0.16);
  g.computeVertexNormals();
  return g;
}

/** A round flask of honey-coloured draught, corked and tied, with a honeycomb charm. */
function tonic() {
  const glass = std(0x2c3a34, { transparent: true, opacity: 0.2, roughness: 0.05, envMapIntensity: 1.5, depthWrite: false });
  const outer: [number, number][] = [[0.001, 0], [0.08, 0.002], [0.125, 0.03], [0.142, 0.09], [0.128, 0.15], [0.085, 0.2], [0.046, 0.235], [0.042, 0.3], [0.058, 0.308], [0.058, 0.326], [0.04, 0.328]];
  const honey = outer.slice(0, 6).map(([x, y]) => [Math.max(0.001, x * 0.91), 0.008 + y * 0.93] as [number, number]);
  const twine = std(0xc9a774, { roughness: 1 }), leaf = std(0x5f9440, { side: THREE.DoubleSide });
  return group([lathe([...honey, [0.001, honey[5][1] + 0.004]]), std(0xd08a10, { emissive: 0x8a4c00, emissiveIntensity: 0.5, roughness: 0.25, envMapIntensity: 0.3 })], [lathe(outer), glass],
    [new THREE.CylinderGeometry(0.036, 0.04, 0.085, 14), std(0xa8764a, { roughness: 1 }), 0, 0.352, 0], [tubeOf([[0.05, 0.24, 0], [0, 0.245, 0.05], [-0.05, 0.24, 0], [0, 0.236, -0.05]], 0.008, true), twine],
    [tubeOf([[0.02, 0.24, 0.048], [0.05, 0.2, 0.1], [0.045, 0.15, 0.14]], 0.005), twine], [new THREE.CylinderGeometry(0.03, 0.03, 0.012, 6), gold(), 0.045, 0.13, 0.142, Math.PI / 2 - 0.2, 0, 0],
    [leafGeo(0.13, 0.05), leaf, -0.02, 0.245, 0.045, 0.9, -0.6, 0.5], [leafGeo(0.1, 0.045), leaf, 0.02, 0.245, 0.045, 1, 0.5, -0.7]);
}

/** A bud that never went out, burning in a little bronze dish. */
function ember() {
  const petal = (w: number, h: number) => { const g = new THREE.SphereGeometry(1, 12, 10, 0, Math.PI * 2, 0, Math.PI); g.scale(w, h, w * 0.32); g.translate(0, h * 0.9, 0); return g; };
  const red = std(0xe2482a, { emissive: 0xc22a08, emissiveIntensity: 0.6, roughness: 0.5 }), rose = std(0xffa060, { emissive: 0xff6a18, emissiveIntensity: 0.75, roughness: 0.5 });
  const ring = (n: number, w: number, h: number, r: number, tilt: number, off: number) => mergeGeometries(Array.from({ length: n }, (_, i) => petal(w, h).rotateX(tilt).translate(0, 0, r).rotateY((i / n) * Math.PI * 2 + off)))!;
  return group([lathe([[0.001, 0], [0.09, 0], [0.085, 0.02], [0.05, 0.035], [0.15, 0.075], [0.165, 0.1], [0.155, 0.1], [0.12, 0.085], [0.001, 0.07]]), std(0x9a6a38, { metalness: 0.8, roughness: 0.38, envMapIntensity: 1.1 })],
    [ring(7, 0.062, 0.1, 0.05, 0.75, 0), red, 0, 0.075, 0], [ring(6, 0.052, 0.105, 0.035, 0.35, 0.4), rose, 0, 0.085, 0], [new THREE.IcosahedronGeometry(0.052, 2), glowing(0xffd680, 2.2), 0, 0.2, 0],
    [mergeGeometries([0, 1, 2].map((i) => new THREE.OctahedronGeometry(0.014, 0).translate(Math.sin(i * 2.1) * 0.08, 0.36 + i * 0.045, Math.cos(i * 2.1) * 0.08)))!, glowing(0xffb050, 2)]);
}

function chart() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8d6ab'; g.fillRect(0, 0, 384, 256);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(120,84,36,${Math.random() * 0.09})`; g.beginPath(); g.arc(Math.random() * 384, Math.random() * 256, Math.random() * 14, 0, 7); g.fill(); }
  g.strokeStyle = '#6b4a24'; g.lineWidth = 3; g.strokeRect(14, 14, 356, 228);
  g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.283, r = 78 + Math.sin(a * 3) * 13 + Math.sin(a * 7) * 7; g.lineTo(192 + Math.cos(a) * r * 1.55, 128 + Math.sin(a) * r); } g.closePath(); g.stroke();
  g.strokeStyle = '#4f8794'; g.lineWidth = 6; g.beginPath(); g.moveTo(238, 44); g.bezierCurveTo(220, 100, 262, 150, 240, 206); g.stroke();
  g.strokeStyle = '#6b4a24'; g.lineWidth = 2; for (const [x, y] of [[110, 92], [128, 84], [146, 94], [92, 148], [110, 156], [286, 170], [300, 160]]) { g.beginPath(); g.moveTo(x - 9, y + 12); g.lineTo(x, y - 8); g.lineTo(x + 9, y + 12); g.stroke(); }
  g.fillStyle = '#3f7c38'; g.beginPath(); g.arc(182, 120, 17, 0, 7); g.fill(); g.fillStyle = '#6b4a24'; g.fillRect(179, 132, 6, 18);
  g.setLineDash([9, 7]); g.strokeStyle = '#a8321f'; g.lineWidth = 4; g.beginPath(); g.moveTo(80, 196); g.quadraticCurveTo(140, 210, 160, 160); g.quadraticCurveTo(190, 70, 300, 96); g.stroke();
  g.setLineDash([]); g.beginPath(); g.moveTo(292, 88); g.lineTo(310, 106); g.moveTo(310, 88); g.lineTo(292, 106); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** An open chart standing on its rollers, the way ahead inked in red. */
function sketch() {
  const sheet = new THREE.PlaneGeometry(0.44, 0.29, 24, 1), p = sheet.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos((p.getX(i) / 0.22) * 1.35) * -0.045);
  sheet.computeVertexNormals();
  const paper = std(0xe0caa0, { roughness: 0.95 }), wood = std(0x5c3a20, { roughness: 0.5 }), parts: Parameters<typeof group> = [[sheet, std(0xffffff, { map: chart(), side: THREE.DoubleSide, roughness: 0.95 }), 0, 0.19, 0, -0.12]];
  for (const s of [-1, 1]) {
    parts.push([new THREE.CylinderGeometry(0.03, 0.03, 0.29, 14), paper, s * 0.235, 0.19, 0.0, -0.12], [new THREE.CylinderGeometry(0.013, 0.013, 0.37, 10), wood, s * 0.235, 0.19, 0, -0.12]);
    for (const e of [-1, 1]) parts.push([new THREE.SphereGeometry(0.024, 12, 8), gold(), s * 0.235, 0.19 + e * 0.185, e * -0.022]);
  }
  parts.push([tubeOf([[0.235, 0.22, 0.034], [0.27, 0.17, 0.04], [0.25, 0.1, 0.05], [0.285, 0.03, 0.045]], 0.008), std(0xa8321f)]);
  return group(...parts);
}

/** One boot from its side outline, rounded by a generous bevel. */
function bootGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.06, 0.03); s.lineTo(0.14, 0.03); s.bezierCurveTo(0.2, 0.035, 0.2, 0.09, 0.15, 0.105); s.bezierCurveTo(0.1, 0.12, 0.062, 0.14, 0.058, 0.2); s.lineTo(0.066, 0.31); s.lineTo(-0.066, 0.31); s.lineTo(-0.056, 0.18); s.bezierCurveTo(-0.056, 0.13, -0.085, 0.08, -0.06, 0.03);
  return new THREE.ExtrudeGeometry(s, { depth: 0.028, bevelEnabled: true, bevelThickness: 0.034, bevelSize: 0.022, bevelSegments: 5, curveSegments: 10 }).translate(0, 0, -0.014);
}
/** A pair of soft boots with a leaf for a wing at each ankle. */
function boots() {
  const g = new THREE.Group(), hide = leather(), sole = std(0x3a2716), cuff = std(0xd8c49a, { roughness: 1 }), leaf = std(0x6fae48, { side: THREE.DoubleSide, emissive: 0x1e4a10, emissiveIntensity: 0.4 });
  for (const s of [-1, 1]) {
    const soleG = new THREE.CylinderGeometry(1, 1, 0.024, 22).scale(0.142, 1, 0.056);
    const b = group([bootGeo(), hide], [soleG, sole, 0.056, 0.012, 0], [new THREE.TorusGeometry(0.068, 0.024, 8, 20).scale(1.1, 0.72, 1), cuff, 0, 0.325, 0, Math.PI / 2], [new THREE.TorusGeometry(0.068, 0.009, 6, 20).scale(1, 0.75, 1), gold(), 0.002, 0.2, 0, Math.PI / 2],
      [leafGeo(0.19, 0.075), leaf, -0.02, 0.19, s * 0.055, s * 0.3, 0, 1.0], [leafGeo(0.15, 0.06), leaf, -0.02, 0.175, s * 0.06, s * 0.3, 0, 1.55], [leafGeo(0.12, 0.05), leaf, -0.02, 0.215, s * 0.055, s * 0.3, 0, 0.55]);
    b.position.set(s * 0.02, 0, s * 0.085); b.rotation.y = s * -0.12; g.add(b);
  }
  g.rotation.y = -0.5;
  const o = new THREE.Group(); o.add(g);
  return o;
}

/** A heart carved from a fallen bough, a living green stone set in it. */
function charm() {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(-0.05, 0.06, -0.15, 0.11, -0.15, 0.2); s.bezierCurveTo(-0.15, 0.28, -0.04, 0.3, 0, 0.22); s.bezierCurveTo(0.04, 0.3, 0.15, 0.28, 0.15, 0.2); s.bezierCurveTo(0.15, 0.11, 0.05, 0.06, 0, 0);
  const heart = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.026, bevelSize: 0.018, bevelSegments: 6, curveSegments: 18 }).translate(0, 0.02, -0.015);
  const leaf = std(0x6fae48, { side: THREE.DoubleSide });
  return group([heart, std(0x8a5228, { roughness: 0.45, envMapIntensity: 0.9 })], [new THREE.OctahedronGeometry(0.055, 1).scale(0.85, 1.15, 0.5), std(0x58e07a, { emissive: 0x1fae48, emissiveIntensity: 1.2, roughness: 0.12, envMapIntensity: 1.6 }), 0, 0.185, 0.038],
    [new THREE.TorusGeometry(0.064, 0.009, 8, 26).scale(0.9, 1.15, 1), gold(), 0, 0.185, 0.042], [tubeOf([[0, 0.25, 0], [-0.1, 0.34, -0.02], [0, 0.43, -0.03], [0.1, 0.34, -0.02]], 0.007, true), leather()],
    [leafGeo(0.11, 0.045), leaf, -0.012, 0.255, 0.02, 0.35, 0, 0.9], [leafGeo(0.11, 0.045), leaf, 0.012, 0.255, 0.02, 0.35, 0, -0.9]);
}

/** A whetstone split by a seam of sunlight, bound in leather. */
function whet() {
  const block = new THREE.BoxGeometry(0.15, 0.36, 0.085, 5, 10, 3), p = block.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 61 + y * 37) * Math.sin(y * 53 + z * 71) * 0.006, k = 1 - Math.max(0, Math.abs(y) - 0.13) * 1.4; p.setXYZ(i, x * k + n, y + n, z * k + n); }
  const g = block.toNonIndexed(); g.computeVertexNormals();
  const hot = glowing(0xffc24a, 1.9), seam = [[-0.05, 0.31], [-0.012, 0.27], [-0.03, 0.235], [0.028, 0.19]] as const;
  const bits = seam.slice(1).flatMap(([x, y], i) => { const [a, b] = seam[i], l = Math.hypot(x - a, y - b); return [1, -1].map((s) => new THREE.BoxGeometry(0.013, l + 0.012, 0.004).rotateZ(Math.atan2(a - x, y - b) + Math.PI).translate((x + a) / 2, (y + b) / 2, s * 0.0465)); });
  const rays = Array.from({ length: 8 }, (_, i) => new THREE.BoxGeometry(0.008, 0.03, 0.006).translate(0, 0.052, 0).rotateZ((i / 8) * Math.PI * 2));
  const o = group([g, std(0x8d98a2, { roughness: 0.55, flatShading: true }), 0, 0.19, 0], [mergeGeometries(bits)!, hot], [new THREE.BoxGeometry(0.166, 0.085, 0.1), leather(), 0, 0.09, 0], [tubeOf([[-0.08, 0.12, 0.052], [0, 0.085, 0.056], [0.08, 0.055, 0.052]], 0.007), std(0xc9a774)],
    [mergeGeometries([...rays, new THREE.TorusGeometry(0.032, 0.006, 6, 20)])!, gold(), 0, 0.09, 0.056]);
  o.children.forEach((c) => { c.position.y += 0; });
  const r = new THREE.Group(); o.rotation.z = -0.1; r.add(o);
  return r;
}

const MAKE: Record<string, () => THREE.Group> = { tonic, ember, sketch, boots, charm, whet };
/** A fresh model of a ware; the caller owns its geometry and materials. */
export const buildWare = (id: string) => MAKE[id]();

const pictures = new Map<string, string>();
/** A picture of a ware for the list, rendered once with the game's own renderer. */
export function warePicture(renderer: THREE.WebGLRenderer, id: string, N = 176) {
  const had = pictures.get(id);
  if (had) return had;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 10), m = buildWare(id);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.4), rim = new THREE.DirectionalLight(0x9fd0ff, 1.6); sun.position.set(1.5, 2.4, 3); rim.position.set(-2, 1.5, -2);
  m.rotation.y = -0.35;
  scene.add(m, sun, rim, new THREE.HemisphereLight(0xfff4e0, 0x6a5a48, 1.5));
  const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), d = (Math.max(s.x, s.y) * 0.58) / Math.tan(0.227);
  cam.position.set(c.x, c.y + d * 0.2, c.z + d); cam.lookAt(c);
  const rt = new THREE.WebGLRenderTarget(N, N, { samples: 4 }), keep = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha();
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam);
  const px = new Uint8Array(N * N * 4); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
  renderer.setRenderTarget(keep); renderer.setClearColor(col, al);
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!, img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = ((N - 1 - y) * N + x) * 4, b = (y * N + x) * 4, al8 = px[a + 3]; for (let k = 0; k < 3; k++) img.data[b + k] = 255 * Math.min(1, px[a + k] / Math.max(1, al8)) ** (1 / 2.2); img.data[b + 3] = al8; }
  g.putImageData(img, 0, 0);
  rt.dispose();
  m.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh) { q.geometry.dispose(); const mt = q.material as THREE.MeshStandardMaterial; mt.map?.dispose(); mt.dispose(); } });
  const url = cv.toDataURL(); pictures.set(id, url);
  return url;
}
