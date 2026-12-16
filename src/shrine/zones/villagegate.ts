import * as THREE from 'three';
import { stoneGeometry } from '../forest';
import { W } from '../map';

/** The ruined gate of Mossbrook at the head of the northwest trail (north of the west beacon).
 *  Walking up and pressing E loads the village zone. One post snapped, the crossbeam hanging,
 *  ivy over everything, and only fog and tree trunks beyond. */
const AT = { x: -26, z: -25.2 };
export const VILLAGE_GATE = W(AT);

export function buildVillageGate(scene: THREE.Object3D) {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x5a4632 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x46382a });
  const leaf = new THREE.MeshLambertMaterial({ color: 0x2e4a24, flatShading: true });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  // Two stone gateposts (the right one broken off), the timber crossbeam hanging from the left.
  const stone = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x8a8478 });
  const pillar = (h: number) => stoneGeometry(new THREE.BoxGeometry(0.9, h, 0.9, 2, 5, 2), 0.06, 2.4, 0.32);
  add(pillar(4.6), stone, -2.1, 2.3, 0);
  add(new THREE.BoxGeometry(1.15, 0.25, 1.15), dark, -2.1, 4.7, 0);
  add(pillar(2.1), stone, 2.1, 1.05, 0, 0, 0.1, -0.04);
  for (const [x, z, s] of [[2.9, 1.1, 0.55], [3.6, 0.3, 0.4], [1.6, 1.4, 0.35]]) add(stoneGeometry(new THREE.DodecahedronGeometry(s, 1), 0.08, 2.5, 0.3), stone, x, s * 0.6, z, x, z, 0);
  add(new THREE.BoxGeometry(5.2, 0.34, 0.4), dark, 0.2, 3.3, 0.1, 0, 0, -0.42); // crossbeam hanging off the left post
  add(new THREE.BoxGeometry(1.9, 0.6, 0.1), new THREE.MeshLambertMaterial({ color: 0x8a7650 }), -1.0, 0.35, 0.9, -1.25, 0.2, 0); // MOSSBROOK sign face-up in the grass
  // Ivy climbing the standing post and smothering the stump.
  const blob = new THREE.IcosahedronGeometry(0.35, 0);
  for (let i = 0; i < 9; i++) add(blob, leaf, -2.1 + Math.sin(i * 2.4) * 0.5, 0.3 + i * 0.48, Math.cos(i * 2.4) * 0.5, 0, i, 0).scale.set(0.9, 1.5, 0.9);
  for (let i = 0; i < 4; i++) add(blob, leaf, 2.1 + Math.sin(i * 1.7) * 0.5, 0.4 + i * 0.4, Math.cos(i * 1.7) * 0.5, 0, i, 0).scale.set(1.1, 1.1, 1.1);
  // Fallen stakes of the old fence either side.
  for (const [x, z, r] of [[-3.4, 0.2, 0.3], [-4.6, -0.3, -0.5], [3.5, 0.1, 0.2], [4.8, -0.4, 1.4]]) add(new THREE.CylinderGeometry(0.1, 0.13, 1.4, 5), wood, x, 0.55, z, 0.25 * Math.sign(r), 0, r * 0.5);
  g.position.set(AT.x, 0, AT.z);
  // Front (+Z) faces south, down the trail.
  scene.add(g);
  return g;
}
