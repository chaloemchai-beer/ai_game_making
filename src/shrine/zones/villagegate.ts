import * as THREE from 'three';

/** Wooden village gate on the hub rim, between the south and west trails. Walking up and
 *  pressing E loads the Mossbrook village zone. Behind the gate, a lantern-lit road fades into fog. */
export const VILLAGE_GATE = { x: -8.1, z: 8.1 };

export function buildVillageGate(scene: THREE.Scene) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e4c30, roughness: 0.9 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  for (const sx of [-1.9, 1.9]) add(new THREE.CylinderGeometry(0.22, 0.28, 4, 7), wood, sx, 2, 0);
  add(new THREE.BoxGeometry(4.8, 0.36, 0.42), wood, 0, 3.75, 0);
  const roof = add(new THREE.ConeGeometry(0.9, 5.6, 4, 1), new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 1, flatShading: true }), 0, 4.25, 0);
  roof.rotation.set(0, Math.PI / 4, Math.PI / 2);
  roof.scale.set(0.55, 1, 0.55);
  add(new THREE.BoxGeometry(1.9, 0.6, 0.1), new THREE.MeshStandardMaterial({ color: 0xd2ae70 }), 0, 3.15, 0.25);
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa040, emissiveIntensity: 1.6 });
  for (const sx of [-1.9, 1.9]) add(new THREE.BoxGeometry(0.3, 0.38, 0.3), lamp, sx, 3.2, 0.42);
  // Warm glow in the opening hints at the village beyond.
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.set(0, 1.7, -0.3);
  g.add(glow);
  g.position.set(VILLAGE_GATE.x, 0, VILLAGE_GATE.z);
  g.rotation.y = Math.atan2(-VILLAGE_GATE.x, -VILLAGE_GATE.z); // front (+Z) faces the hub
  scene.add(g);
  return g;
}
