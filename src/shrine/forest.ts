import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type ShrineMap, shapeDist, arenaDist, groundHeight, pathAmount, fbm, noise2, RAVINE } from './map';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const WORLD = 128, SEGS = 200;

// ---------- canvas textures (generated once) ----------
function leafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 92;
    const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, len = rand(16, 28);
    g.save();
    g.translate(x, y);
    g.rotate(a + rand(-0.8, 0.8));
    g.fillStyle = `hsl(${rand(88, 118)}, ${rand(38, 58)}%, ${rand(24, 44)}%)`;
    g.beginPath();
    g.ellipse(0, 0, len, len * 0.42, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(220,255,170,0.35)';
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-len * 0.9, 0); g.lineTo(len * 0.9, 0); g.stroke();
    g.restore();
  }
  return finish(c);
}

function fernTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#3d5a22';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(32, 256); g.lineTo(32, 6); g.stroke();
  for (let y = 246; y > 10; y -= 9) {
    const t = (256 - y) / 256, len = 27 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.95) + 3;
    g.fillStyle = `hsl(${rand(92, 112)}, 50%, ${30 + t * 14}%)`;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(32 + s * len * 0.5, y - 3, len * 0.5, 4, s * -0.35, 0, Math.PI * 2);
      g.fill();
    }
  }
  return finish(c);
}

function finish(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- shader helpers ----------
/** Adds wind sway above height y0, and optionally lights thin cards on both faces with the same normal. */
function windify(mat: THREE.Material, time: { value: number }, amp: number, y0: number, twoSidedLight = true) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xyz;
        #endif
        float sway = (sin(uTime * 1.1 + ip.x * 0.17 + ip.z * 0.23 + position.y * 0.35) * 0.7
                    + sin(uTime * 2.3 + ip.x * 0.5) * 0.3) * ${amp.toFixed(4)} * max(0.0, position.y - ${y0.toFixed(2)});
        transformed.x += sway; transformed.z += sway * 0.6;`);
    if (twoSidedLight)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
}

// ---------- geometry builders ----------
interface Builder { pos: number[]; nrm: number[]; col: number[]; uv: number[]; idx: number[] }
const builder = (): Builder => ({ pos: [], nrm: [], col: [], uv: [], idx: [] });
function build(b: Builder) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx);
  return g;
}

/** Leaf-card cluster on an ellipsoid. Normals point out from the center for soft, rounded shading. */
function foliage(center: THREE.Vector3, radii: THREE.Vector3, cards: number, size: [number, number], b = builder()) {
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  for (let i = 0; i < cards; i++) {
    n.randomDirection();
    n.y = Math.abs(n.y) * 0.8 + n.y * 0.2; // more cards on top
    const r = rand(0.55, 1);
    const p = new THREE.Vector3(center.x + n.x * radii.x * r, center.y + n.y * radii.y * r, center.z + n.z * radii.z * r);
    q.setFromEuler(e.set(rand(0, Math.PI), rand(0, Math.PI * 2), rand(0, Math.PI)));
    const s = rand(size[0], size[1]), base = b.pos.length / 3;
    for (const [cx, cy] of corners) {
      v.set(cx * s, cy * s, 0).applyQuaternion(q).add(p);
      b.pos.push(v.x, v.y, v.z);
      const on = v.clone().sub(center).divide(radii).normalize();
      b.nrm.push(on.x, on.y, on.z);
      const shade = 0.5 + 0.5 * (on.y * 0.5 + 0.5) * r; // darker underneath and inside
      b.col.push(shade, shade, shade);
      b.uv.push(cx + 0.5, cy + 0.5);
    }
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return b;
}

/** Tall broadleaf trunk with a flared, rooty base and bark streaks. */
function trunkGeometry(height: number) {
  const g = new THREE.CylinderGeometry(0.26, 0.42, height, 10, 14, true).translate(0, height / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = y / height, a = Math.atan2(z, x);
    const flare = 1 + 1.6 * Math.pow(Math.max(0, 1 - t * 6), 2) * (0.7 + 0.6 * Math.abs(Math.sin(a * 2.5)));
    const k = flare * (1 + 0.12 * (noise2(a * 3, y * 1.5) - 0.5));
    const bend = Math.sin(t * 2.4) * 0.35 * t;
    p.setXYZ(i, x * k + bend, y - (t < 0.02 ? 0.2 : 0), z * k);
    const streak = 0.75 + 0.35 * noise2(a * 6, y * 0.6);
    const moss = Math.max(0, 1 - t * 5) * noise2(a * 4, y * 3);
    col.push((0.13 - moss * 0.08) * streak, (0.08 + moss * 0.03) * streak, (0.05 - moss * 0.03) * streak);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Lumpy boulder with moss on top. */
function rockGeometry() {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + 0.4 * noise2(x * 1.7 + z * 0.9 + 5, y * 1.7 - z * 0.6);
    p.setXYZ(i, x * k, Math.max(-0.3, y * k * 0.62), z * k);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute, col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const moss = THREE.MathUtils.smoothstep(n.getY(i) + (noise2(p.getX(i) * 3, p.getZ(i) * 3) - 0.5) * 0.6, 0.35, 0.7);
    const g0 = 0.1 + 0.07 * noise2(p.getX(i) * 4, p.getY(i) * 4);
    col.push(g0 + (0.04 - g0) * moss, g0 + (0.1 - g0) * moss, g0 * 0.95 + (0.02 - g0) * moss);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Fern: 7 arching fronds around a center. */
function fernGeometry() {
  const b = builder(), segs = 5;
  for (let f = 0; f < 7; f++) {
    const yaw = (f / 7) * Math.PI * 2 + rand(-0.2, 0.2), len = rand(0.8, 1.2), lift = rand(0.6, 1), w = 0.32;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), base = b.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, along = t * len, up = (t * lift - t * t * 0.95) * len;
      for (const s of [-1, 1]) {
        const lx = s * w * 0.5;
        b.pos.push(sy * along + cy * lx, up + 0.02, cy * along - sy * lx);
        b.nrm.push(0, 1, 0);
        const sh = 0.7 + 0.3 * t;
        b.col.push(sh, sh, sh);
        b.uv.push(s < 0 ? 0 : 1, t);
      }
      if (i < segs) { const a = base + i * 2; b.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
  }
  return build(b);
}

// ---------- the forest ----------
export class Forest {
  readonly time = { value: 0 };
  private terrain: THREE.Mesh;
  private terrainR: THREE.BufferAttribute;
  private vtxTile: Int32Array;
  private global = { value: 0 };
  private leafMats: THREE.MeshLambertMaterial[] = [];
  private water: THREE.MeshStandardMaterial;
  private blightLeaf = new THREE.Color(0x8d8495);
  private white = new THREE.Color(0xffffff);
  /** Trunk positions and radii (x, z, r) for camera collision. */
  private trunks: Float32Array = new Float32Array(0);
  private waterDead = new THREE.Color(0x4a3a5a);
  private waterLive = new THREE.Color(0x2c6f78);

  constructor(scene: THREE.Scene, private map: ShrineMap) {
    // Terrain: one continuous mesh; vertices on the play area take their tile's restore value.
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEGS, SEGS).rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    this.vtxTile = new Int32Array(p.count);
    const tileIdx = new Map(map.tiles.map((t, i) => [t, i]));
    const path = new Float32Array(p.count), nz = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundHeight(x, z) - 0.02);
      const t = shapeDist(x, z) < 0.8 ? map.tileAt(x, z) : null;
      this.vtxTile[i] = t ? tileIdx.get(t)! : -1;
      path[i] = pathAmount(x, z);
      nz[i] = fbm(x * 0.35, z * 0.35);
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute, slope = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) slope[i] = 1 - nrm.getY(i);
    this.terrainR = new THREE.BufferAttribute(new Float32Array(p.count), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aR', this.terrainR);
    geo.setAttribute('aPath', new THREE.BufferAttribute(path, 1));
    geo.setAttribute('aN', new THREE.BufferAttribute(nz, 1));
    geo.setAttribute('aSlope', new THREE.BufferAttribute(slope, 1));
    const tmat = new THREE.MeshLambertMaterial();
    tmat.onBeforeCompile = (sh) => {
      sh.uniforms.uGlobal = this.global;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aR; attribute float aPath; attribute float aN; attribute float aSlope;
          uniform float uGlobal; varying float vR; varying float vPath; varying float vN; varying float vSlope;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vR = aR < 0.0 ? uGlobal : aR; vPath = aPath; vN = aN; vSlope = aSlope;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vR; varying float vPath; varying float vN; varying float vSlope;`)
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
          vec3 deadGround = mix(vec3(0.06, 0.05, 0.07), vec3(0.13, 0.11, 0.14), vN);
          vec3 deadPath = vec3(0.16, 0.13, 0.15);
          vec3 grass = mix(vec3(0.035, 0.09, 0.02), vec3(0.12, 0.25, 0.05), vN);
          vec3 dirt = mix(vec3(0.16, 0.09, 0.045), vec3(0.26, 0.17, 0.09), vN);
          vec3 rock = mix(vec3(0.11, 0.1, 0.09), vec3(0.2, 0.19, 0.17), vN);
          vec3 live = mix(grass, dirt, vPath);
          vec3 dead = mix(deadGround, deadPath, vPath);
          vec3 c = mix(dead, live, vR);
          c = mix(c, rock * mix(0.8, 1.0, vR), smoothstep(0.35, 0.6, vSlope));
          vec4 diffuseColor = vec4(c, opacity);`);
    };
    this.terrain = new THREE.Mesh(geo, tmat);
    this.terrain.receiveShadow = true;
    scene.add(this.terrain);

    // River at the bottom of the ravine.
    this.water = new THREE.MeshStandardMaterial({ color: 0x2c6f78, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(RAVINE.half * 2, WORLD).rotateX(-Math.PI / 2), this.water);
    water.position.set(RAVINE.cx, -3.4, 0);
    scene.add(water);

    // Shared materials.
    const leafTex = leafTexture();
    const leafMat = () => {
      const m = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
      this.leafMats.push(m);
      return m;
    };
    const canopyMat = leafMat(); windify(canopyMat, this.time, 0.02, 4);
    const bushMat = leafMat(); windify(bushMat, this.time, 0.04, 0.3);
    const fernMat = new THREE.MeshLambertMaterial({ map: fernTexture(), alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
    this.leafMats.push(fernMat);
    windify(fernMat, this.time, 0.07, 0.1);
    const barkMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });

    // Placement on a jittered grid, never on the trails or in the river.
    const trees: THREE.Matrix4[] = [], bushes: THREE.Matrix4[] = [], ferns: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const put = (list: THREE.Matrix4[], x: number, z: number, s: number, sy = s, sink = 0) => {
      q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
      list.push(m.compose(pos.set(x, groundHeight(x, z) - sink, z), q, scl.set(s, sy, s)).clone());
    };
    const riverClear = (x: number, pad: number) => Math.abs(x - RAVINE.cx) > RAVINE.half + pad;
    const half = WORLD / 2 - 4;
    for (let x = -half; x < half; x += 3.4)
      for (let z = -half; z < half; z += 3.4) {
        const tx = x + rand(-1.3, 1.3), tz = z + rand(-1.3, 1.3), d = shapeDist(tx, tz);
        if (d > 2.4 && arenaDist(tx, tz) > 4 && riverClear(tx, 1) && Math.random() < 0.9) { const s = rand(0.8, 1.25); put(trees, tx, tz, s, s * rand(0.9, 1.3), 0.1); }
      }
    for (let i = 0; i < 2600; i++) {
      const x = rand(-half, half), z = rand(-half, half), d = shapeDist(x, z), ad = arenaDist(x, z);
      if (ad < 1.2) continue;
      if (!riverClear(x, 0.3)) continue;
      if (d > 0.4 && d < 9 && bushes.length < 700 && Math.random() < 0.45) put(bushes, x, z, rand(0.7, 1.4), rand(0.6, 1.1));
      else if (d > -0.2 && ferns.length < 1300) put(ferns, x, z, rand(0.6, 1.3));
      if (d > 0 && d < 6 && rocks.length < 110 && Math.random() < 0.06) { const s = rand(0.4, 1.6); put(rocks, x, z, s, s, 0.15); }
    }
    // A few boulders on the riverbanks.
    for (let i = 0; i < 18; i++) { const z = rand(-half, half), x = RAVINE.cx + (Math.random() < 0.5 ? -1 : 1) * rand(RAVINE.half - 0.6, RAVINE.half + 0.8); if (Math.abs(z) > 3 && arenaDist(x, z) > 1.5) put(rocks, x, z, rand(0.6, 1.5)); }

    const inst = (g: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean) => {
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = cast;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      scene.add(im);
      return im;
    };
    const trunkH = 9;
    this.trunks = new Float32Array(trees.length * 3);
    trees.forEach((mm, i) => this.trunks.set([mm.elements[12], mm.elements[14], 1.1 * Math.hypot(mm.elements[0], mm.elements[2])], i * 3));
    const trunkGeo = trunkGeometry(trunkH);
    inst(trunkGeo, barkMat, trees, false);
    const canopy = foliage(new THREE.Vector3(0.3, trunkH * 0.95, 0), new THREE.Vector3(3.4, 2.4, 3.4), 46, [2, 3]);
    foliage(new THREE.Vector3(-0.8, trunkH * 0.72, 0.6), new THREE.Vector3(1.8, 1.2, 1.8), 14, [1.4, 2.1], canopy);
    inst(build(canopy), canopyMat, trees, false);

    // Shadows: only trees near the play area cast them, through a light proxy (few big leaf cards)
    // on layer 1, which only the sun's shadow camera renders. Full canopies in the shadow pass cost ~6x fps.
    const sun = scene.children.find((o): o is THREE.DirectionalLight => (o as THREE.DirectionalLight).isDirectionalLight);
    if (sun) {
      sun.shadow.camera.layers.enable(1);
      const near = trees.filter((mm) => {
        const x = mm.elements[12], z = mm.elements[14];
        return Math.abs(x) < 34 && Math.abs(z) < 34 && shapeDist(x, z) < 9;
      });
      const proxyCanopy = build(foliage(new THREE.Vector3(0.3, trunkH * 0.92, 0), new THREE.Vector3(3.2, 2.2, 3.2), 12, [3, 4]));
      for (const [g, mat] of [[trunkGeo, barkMat], [proxyCanopy, canopyMat]] as const) inst(g, mat, near, true).layers.set(1);
    }
    inst(build(foliage(new THREE.Vector3(0, 0.75, 0), new THREE.Vector3(1.1, 0.8, 1.1), 20, [0.9, 1.3])), bushMat, bushes, false);
    inst(fernGeometry(), fernMat, ferns, false);
    inst(rockGeometry(), rockMat, rocks, true);
  }

  /** Shortest camera distance along (dx, dz) from the focus before a trunk blocks the view. */
  cameraLimit(fx: number, fz: number, dx: number, dz: number, dist: number) {
    const tr = this.trunks;
    for (let i = 0; i < tr.length; i += 3) {
      const ox = tr[i] - fx, oz = tr[i + 1] - fz;
      const along = ox * dx + oz * dz;
      if (along <= 0 || along > dist + tr[i + 2]) continue;
      const side = Math.abs(ox * dz - oz * dx);
      if (side < tr[i + 2] + 0.35) dist = Math.min(dist, along - tr[i + 2] - 0.35);
    }
    return Math.max(1.4, dist);
  }

  update(t: number, k: number) {
    this.time.value = t;
    this.global.value = k;
    const a = this.terrainR.array as Float32Array, tiles = this.map.tiles, vt = this.vtxTile;
    let dirty = false;
    for (let i = 0; i < a.length; i++) {
      const v = vt[i] < 0 ? -1 : tiles[vt[i]].shown;
      if (a[i] !== v) { a[i] = v; dirty = true; }
    }
    if (dirty) this.terrainR.needsUpdate = true;
    for (const m of this.leafMats) m.color.copy(this.blightLeaf).lerp(this.white, k);
    this.water.color.copy(this.waterDead).lerp(this.waterLive, k);
  }
}
