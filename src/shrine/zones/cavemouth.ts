import * as THREE from 'three';
import { groundHeight } from '../map';

/** The overworld entrance to Rootbound Hollow: a mossy rock arch with a dark, faintly glowing mouth.
 *  Sits at the rim of the start clearing, behind where Wren wakes up. */
export const CAVE_MOUTH = { x: 3, z: 30.6 };

export function buildCaveMouth(scene: THREE.Scene) {
  const g = new THREE.Group();
  const y0 = groundHeight(CAVE_MOUTH.x, CAVE_MOUTH.z);
  g.position.set(CAVE_MOUTH.x, Math.min(0, y0), CAVE_MOUTH.z);
  g.rotation.y = Math.atan2(CAVE_MOUTH.x, CAVE_MOUTH.z - 25); // local -Z (the open side) faces the clearing
  const rock = new THREE.MeshStandardMaterial({ color: 0x77727c, roughness: 0.95, flatShading: true });
  const moss = new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 1, flatShading: true });
  const geo = new THREE.DodecahedronGeometry(1, 0);
  // Boulders stacked along an arch, larger at the base.
  const n = 11;
  const rocks = new THREE.InstancedMesh(geo, rock, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (i / (n - 1));
    const base = 1 - Math.sin(a) * 0.45;
    p.set(Math.cos(a) * 2.6, Math.sin(a) * 3.1 + 0.2, -(i % 2) * 0.35);
    q.setFromEuler(new THREE.Euler(i * 1.3, i * 0.7, i * 0.4));
    s.set(1.05 * base, 1.1 * base, 1.2 * base);
    rocks.setMatrixAt(i, m.compose(p, q, s));
  }
  rocks.castShadow = rocks.receiveShadow = true;
  g.add(rocks);
  // Back mass so the mouth reads as a hillside, and a mossy cap.
  const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(3.6, 1), rock);
  hill.position.set(0, 1.4, 3.6);
  hill.scale.set(1.25, 0.95, 0.9);
  hill.castShadow = hill.receiveShadow = true;
  g.add(hill);
  const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 1), moss);
  cap.position.set(0.2, 4.1, 2.2);
  cap.scale.set(1.5, 0.45, 1.1);
  g.add(cap);
  // Dark mouth with a faint cyan glow from the mushrooms below.
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.9, 18), new THREE.MeshBasicMaterial({ color: 0x050a0d }));
  mouth.scale.y = 1.25;
  mouth.position.set(0, 1.7, 0);
  mouth.rotation.y = Math.PI;
  g.add(mouth);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 18), new THREE.MeshBasicMaterial({ color: 0x1f9aa8, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.set(0, 0.9, -0.08);
  glow.rotation.y = Math.PI;
  glow.scale.y = 0.6;
  g.add(glow);
  scene.add(g);
  return g;
}
