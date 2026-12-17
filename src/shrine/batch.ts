import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Static batching: meshes under `root` that share `mat`, stand still and are shown get merged, one mesh per `cell`
 *  units of ground. Leaves out anything in `keep` (and what hangs under it), hidden things and instanced ones. */
export function batch(root: THREE.Object3D, mat: THREE.Material, cell: number, keep: THREE.Object3D[] = []) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), cells = new Map<string, THREE.Mesh[]>(), m = new THREE.Matrix4(), p = new THREE.Vector3();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || keep.includes(o)) return;
    const q = o as THREE.Mesh;
    if (q.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && q.material === mat && !o.children.length) { p.setFromMatrixPosition(m.multiplyMatrices(inv, q.matrixWorld)); const k = `${Math.floor(p.x / cell)}:${Math.floor(p.z / cell)}`, l = cells.get(k); if (l) l.push(q); else cells.set(k, [q]); }
    for (const c of o.children) walk(c);
  };
  walk(root);
  let saved = 0;
  for (const l of cells.values()) {
    if (l.length < 2) continue;
    const names = Object.keys(l[0].geometry.attributes).filter((n) => l.every((q) => q.geometry.attributes[n]));
    const g = mergeGeometries(l.map((q) => { const s = q.geometry.index ? q.geometry.toNonIndexed() : q.geometry.clone(); for (const n of Object.keys(s.attributes)) if (!names.includes(n)) s.deleteAttribute(n); return s.applyMatrix4(m.multiplyMatrices(inv, q.matrixWorld)); }));
    if (!g) continue;
    const b = new THREE.Mesh(g, mat); b.castShadow = l.some((q) => q.castShadow); b.receiveShadow = true; root.add(b);
    for (const q of l) q.removeFromParent();
    saved += l.length - 1;
  }
  return saved;
}
