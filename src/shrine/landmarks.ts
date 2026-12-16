import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tube } from './blighted';
import { stoneGeometry } from './forest';
import { groundHeight, noise2, OLD_TOWN, S } from './map';

/** One oversized silhouette per region, tall enough to read above the canopy. Each is one or two draw calls.
 *  Ground they stand on is kept free of trees by LANDMARK_CLEAR in map.ts. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Landmarks {
  private veil: THREE.MeshBasicMaterial;
  private ember: THREE.MeshBasicMaterial;
  private shard: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, shadow = true) => {
      const g = parts.length > 1 ? mergeGeometries(parts, false)! : parts[0];
      if (parts.length > 1) parts.forEach((p) => p.dispose());
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadow; m.receiveShadow = shadow;
      scene.add(m);
      return m;
    };

    // Thornspire Heights: giant black thorns clawing up around the north arena.
    const horns: THREE.BufferGeometry[] = [];
    for (const [x, z, h, r] of [[-15, -33, 25, 2], [-11.5, -40, 18, 1.4], [-18, -26, 15, 1.2], [7.5, -40.5, 22, 1.7], [10.5, -37.5, 13, 1]] as const) {
      const y = groundHeight(x, z) - 1.5, l = Math.hypot(x, z + 26), ix = -x / l, iz = (-26 - z) / l; // curl in over the arena
      horns.push(tube([V(x, y, z), V(x - ix * h * 0.12, y + h * 0.4, z - iz * h * 0.12), V(x - ix * h * 0.06, y + h * 0.75, z - iz * h * 0.06), V(x + ix * h * 0.2, y + h, z + iz * h * 0.2)], r, 0.05, 22, 9));
      for (let i = 0; i < 4; i++) { // side barbs
        const t = 0.25 + i * 0.16, a = i * 2.4 + x, w = r * (1 - t);
        const b = V(x - ix * h * 0.1, y + h * t, z - iz * h * 0.1);
        horns.push(tube([b, V(b.x + Math.cos(a) * (w + 0.8), b.y + 0.5, b.z + Math.sin(a) * (w + 0.8)), V(b.x + Math.cos(a) * (w + 1.6), b.y + 1.8, b.z + Math.sin(a) * (w + 1.6))], w * 0.5, 0.03, 8, 5));
      }
    }
    add(horns, new THREE.MeshStandardMaterial({ color: 0x2a2532, roughness: 0.6, emissive: 0x2a0a3a, emissiveIntensity: 0.35 }));

    // Riverbend Isle: a broken stone ring standing over the isle, a thin veil of light still caught inside it.
    const RX = 41, RY = groundHeight(41, 0) + 6.6, R = 8.2;
    const stone = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xc0bcb4 });
    const ring = stoneGeometry(new THREE.TorusGeometry(R, 1.05, 8, 60, 5.1), 0.14, 1.1, 0.4).rotateZ(-0.35).rotateY(Math.PI / 2).translate(RX, RY, 0);
    add([ring], stone);
    const shard = stoneGeometry(new THREE.TorusGeometry(R, 0.95, 8, 9, 0.5), 0.14, 1.1, 0.4).rotateZ(4.98).rotateY(Math.PI / 2).translate(0, 0, 0);
    this.shard = add([shard], stone);
    this.shard.position.set(RX, RY + 0.6, 0.4);
    this.veil = new THREE.MeshBasicMaterial({ color: 0x6ff0e0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const veil = add([new THREE.CircleGeometry(R - 0.8, 40).rotateY(Math.PI / 2)], this.veil, false);
    veil.position.set(RX, RY, 0);

    // Ashen Grove: the shattered trunk of a tree as old as the hub's, still smouldering in its cracks.
    const H = 21, CX = -42, CZ = -8, trunk = new THREE.CylinderGeometry(2.1, 3.3, H, 18, 14, true), p = trunk.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), t = p.getY(i) / H + 0.5, r = Math.hypot(p.getX(i), p.getZ(i)) * (1 + 0.14 * Math.sin(a * 5 + t * 3) + 0.9 * Math.pow(1 - t, 5));
      const jag = t > 0.99 ? (noise2(Math.cos(a) * 3 + 5, Math.sin(a) * 3) - 0.75) * 8 : 0;
      p.setXYZ(i, Math.cos(a + t * 0.8) * r + t * t * 2.6, t * H + jag, Math.sin(a + t * 0.8) * r);
    }
    trunk.deleteAttribute('uv'); trunk.computeVertexNormals();
    const gy = groundHeight(CX, CZ) - 0.6;
    const bole: THREE.BufferGeometry[] = [trunk.translate(CX, gy, CZ)], cracks: THREE.BufferGeometry[] = [];
    for (const [a, y, l] of [[0.4, 13, 8], [2.3, 15, 6], [-1.1, 10, 7]] as const)
      bole.push(tube([V(CX + Math.cos(a) * 2, gy + y, CZ + Math.sin(a) * 2), V(CX + Math.cos(a) * l * 0.6, gy + y + 2.5, CZ + Math.sin(a) * l * 0.6), V(CX + Math.cos(a) * l, gy + y + 1.8, CZ + Math.sin(a) * l)], 0.75, 0.12, 12, 7));
    for (let k = 0; k < 4; k++) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8 * 0.75 + 0.04, a = -0.5 + k * 0.55 + t * 0.8 + Math.sin(i * 2.1 + k) * 0.06, r = (3.3 - 1.2 * t) * (1.1 + 0.9 * Math.pow(1 - t, 5)); pts.push(V(CX + Math.cos(a) * r + t * t * 2.6, gy + t * H, CZ + Math.sin(a) * r)); }
      cracks.push(tube(pts, 0.22, 0.06, 24, 4));
    }
    add(bole, new THREE.MeshStandardMaterial({ color: 0x3c363a, roughness: 1, flatShading: true, side: THREE.DoubleSide }));
    this.ember = new THREE.MeshBasicMaterial({ color: 0xff6a2a });
    add(cracks, this.ember, false);

    // Rusted Quarter: roots as thick as Wren hauled over the dead bus.
    const [bx, bz, , , yaw] = OLD_TOWN.wrecks[0], roots: THREE.BufferGeometry[] = [];
    const at = (u: number, y: number, v: number) => V(bx + (u * Math.cos(yaw) + v * Math.sin(yaw)) / S, y / S, bz + (-u * Math.sin(yaw) + v * Math.cos(yaw)) / S); // real metres, like the bus
    for (const [u, w, r] of [[-3, 1.4, 0.42], [-0.6, -1.8, 0.55], [2.6, 0.8, 0.36]] as const) {
      roots.push(tube([at(u - w, -0.4, -2.2), at(u - w * 0.6, 1.9, -1.75), at(u, 3.05 + r * 0.6, -0.2), at(u + w * 0.5, 2.2, 1.7), at(u + w, -0.4, 2.1)], r / S, (r * 0.55) / S, 26, 8));
      roots.push(tube([at(u, 3 + r * 0.6, -0.2), at(u + 1.2, 3.1, 0.5), at(u + 2, 1.6, 1.75)], (r * 0.45) / S, 0.04, 12, 6));
    }
    add(roots, new THREE.MeshStandardMaterial({ color: 0x55472f, roughness: 1, flatShading: true }));
  }

  update(t: number) {
    this.veil.opacity = 0.1 + 0.06 * Math.sin(t * 0.9);
    this.shard.position.y += Math.cos(t * 0.8) * 0.0022;
    this.ember.color.setRGB(1, 0.32 + 0.16 * Math.sin(t * 1.7), 0.1);
  }
}
