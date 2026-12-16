import * as THREE from 'three';

/** Soft sky light baked once by Visuals; only the textured models sample it (scenery is Lambert and skips it). */
export const SKY_ENV: { tex: THREE.Texture | null } = { tex: null };

/**
 * Tripo exports load as MeshPhysicalMaterial; a MeshStandardMaterial with the same maps looks the same here and shades
 * cheaper. Also turns on anisotropic filtering so the textures stay sharp at grazing angles.
 */
export function toStandard(src: THREE.Material, extra: THREE.MeshStandardMaterialParameters = {}) {
  const s = src as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, normalScale: s.normalScale, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap,
    roughness: s.roughness, metalness: s.metalness, color: s.color, envMap: SKY_ENV.tex, envMapIntensity: 0.45, ...extra,
  });
  for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) t.anisotropy = 8;
  if (mat !== src) src.dispose();
  return mat;
}
