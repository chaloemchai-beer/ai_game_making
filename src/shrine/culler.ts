import * as THREE from 'three';

/** Stops drawing things the haze hides. Whatever is wholly past `far` moves to a layer no camera looks at, so neither
 *  the picture nor the shadow map spends a draw call on it. `visible` is left alone: game code owns that. */
const OFF = 30;
/** Small things go sooner: a thing is dropped `NEAR` metres off, plus `PER` for each metre of its own radius. */
const NEAR = 38, PER = 24;
export class Culler {
  private items: { o: THREE.Object3D; mask: number; r: number; out: boolean }[] = [];
  private next = 0;
  private p = new THREE.Vector3(); private s = new THREE.Sphere();

  /** Takes in every mesh, sprite and set of points under `root` no bigger than `max` metres across. */
  add(root: THREE.Object3D, max = 60) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh, fog = (m.material as THREE.Material & { fog?: boolean })?.fog;
      if (!(m.isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints) || (o as THREE.InstancedMesh).isInstancedMesh || !o.frustumCulled || fog === false) return;
      let r = 2;
      if (m.isMesh) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); r = this.s.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld).radius; }
      if (r < max / 2) this.items.push({ o, mask: o.layers.mask, r, out: false });
    });
  }
  /** A share of the list each frame, so it costs next to nothing. */
  update(x: number, z: number, far: number) {
    const n = this.items.length, step = Math.ceil(n / 8);
    for (let k = 0; k < step && n; k++) {
      const i = this.items[this.next = (this.next + 1) % n], c = (i.o as THREE.Mesh).isMesh ? this.p.copy((i.o as THREE.Mesh).geometry.boundingSphere!.center).applyMatrix4(i.o.matrixWorld) : this.p.setFromMatrixPosition(i.o.matrixWorld);
      const out = Math.hypot(c.x - x, c.z - z) - i.r > Math.min(far, NEAR + i.r * PER);
      if (out !== i.out) { i.out = out; if (out) i.o.layers.set(OFF); else i.o.layers.mask = i.mask; }
    }
  }
  /** Brings everything back (wide shots look past the haze). */
  showAll() { for (const i of this.items) if (i.out) { i.out = false; i.o.layers.mask = i.mask; } }
}
