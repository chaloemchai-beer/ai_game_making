import type * as THREE from 'three';
import type { Ground } from '../map';
import type { Enemies } from '../enemies';
import type { Boss } from '../boss';
import type { Sparkles } from '../../game/effects';
import type { MapMarker } from '../hud';

/** What pressing E inside a zone did, for main.ts to apply (it owns the knight, sound and UI). */
export interface ZoneAction {
  exit?: boolean;
  /** A city's seal (0-2) to be undone. */
  seal?: number;
  heal?: boolean;
  maxHeart?: boolean;
  /** Open the trade window. */
  shop?: boolean;
  banner?: string;
  /** Dialogue line to show: speaker and text. */
  talk?: { who: string; text: string };
  sound?: 'beacon' | 'heart' | 'chime';
}

/** A self-contained area with its own scene, built on entry and disposed on exit. */
export interface Zone extends Ground {
  readonly id: string;
  readonly title: string;
  scene: THREE.Scene;
  enemies: Enemies;
  /** Guardians of this place, if any. */
  bosses?: Boss[];
  sparkles: Sparkles;
  puffs: Sparkles;
  /** Where Wren appears on entering, facing the zone. */
  spawn: { x: number; z: number; facing: number };
  /** Highest the camera may go (Infinity outdoors). */
  ceiling: number;
  /** Minimap bake area: x0, z0, size. */
  bounds: [number, number, number];
  /** Colour-grade restore amount while here (1 = full colour). */
  grade: number;
  cameraLimit(fx: number, fz: number, dx: number, dz: number, dist: number): number;
  update(dt: number, t: number, knightPos: THREE.Vector3): void;
  prompt(p: THREE.Vector3): string;
  interact(p: THREE.Vector3): ZoneAction | null;
  objective(): string;
  markers(): MapMarker[];
  dispose(): void;
}

/** Frees every GPU resource under a scene (shared objects must be moved out first). */
export function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) { (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); }
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
  scene.clear();
}
