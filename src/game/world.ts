import * as THREE from 'three';

export const ISLAND_R = 24;
const TILE = 1.2;
const POLLUTED = new THREE.Color(0x5e5864);
const GREEN = new THREE.Color(0x5fbf45);

export interface Tile { x: number; z: number; health: number; shown: number; jitter: number; tree: Tree | null }
interface Tree { obj: THREE.Group; age: number; size: number; dying: boolean; tile: Tile }

function makeTreeParts() {
  return {
    trunk: new THREE.CylinderGeometry(0.12, 0.18, 0.8, 6),
    pine: new THREE.ConeGeometry(0.7, 1.6, 7),
    round: new THREE.IcosahedronGeometry(0.75, 0),
    trunkMat: new THREE.MeshStandardMaterial({ color: 0x7a5534, flatShading: true }),
    leafMats: [0x3fa34d, 0x56b84a, 0x2f8f5b].map((c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true })),
  };
}

const easeOutBack = (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);

/** Island ground as a tile grid. Each tile has health 0 (polluted) .. 1 (restored). */
export class World {
  tiles: Tile[] = [];
  restored = 0;
  private gridN = Math.ceil((ISLAND_R * 2) / TILE) + 1;
  private grid = new Int32Array(this.gridN * this.gridN).fill(-1);
  private mesh: THREE.InstancedMesh;
  private trees: Tree[] = [];
  private parts = makeTreeParts();
  private color = new THREE.Color();

  constructor(private scene: THREE.Scene) {
    const half = (this.gridN - 1) / 2;
    for (let ix = 0; ix < this.gridN; ix++)
      for (let iz = 0; iz < this.gridN; iz++) {
        const x = (ix - half) * TILE, z = (iz - half) * TILE;
        if (Math.hypot(x, z) > ISLAND_R) continue;
        this.grid[ix * this.gridN + iz] = this.tiles.length;
        this.tiles.push({ x, z, health: 0, shown: 0, jitter: Math.random(), tree: null });
      }

    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(TILE * 0.97, 0.5, TILE * 0.97),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      this.tiles.length,
    );
    this.mesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    this.tiles.forEach((t, i) => {
      m.makeTranslation(t.x, -0.25 + t.jitter * 0.08, t.z);
      this.mesh.setMatrixAt(i, m);
      this.paint(i);
    });
    scene.add(this.mesh);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_R + 0.6, 5, 12, 40, 3),
      new THREE.MeshStandardMaterial({ color: 0x6b5442, roughness: 1, flatShading: true }),
    );
    base.position.y = -6.5;
    scene.add(base);

    const rockGeo = new THREE.DodecahedronGeometry(0.8, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8590, flatShading: true });
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * (ISLAND_R - 6);
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r);
      rock.scale.set(0.6 + Math.random(), 0.4 + Math.random() * 0.6, 0.6 + Math.random());
      rock.rotation.y = Math.random() * 6;
      rock.castShadow = true;
      scene.add(rock);
    }
  }

  get percent() { return this.restored / this.tiles.length; }

  private paint(i: number) {
    const t = this.tiles[i];
    this.color.copy(POLLUTED).lerp(GREEN, t.shown).offsetHSL(0, 0, (t.jitter - 0.5) * 0.06);
    this.mesh.setColorAt(i, this.color);
  }

  private forCircle(x: number, z: number, r: number, fn: (t: Tile) => void) {
    const half = (this.gridN - 1) / 2, r2 = r * r, n = this.gridN;
    const ix0 = Math.max(0, Math.floor((x - r) / TILE + half)), ix1 = Math.min(n - 1, Math.ceil((x + r) / TILE + half));
    const iz0 = Math.max(0, Math.floor((z - r) / TILE + half)), iz1 = Math.min(n - 1, Math.ceil((z + r) / TILE + half));
    for (let ix = ix0; ix <= ix1; ix++)
      for (let iz = iz0; iz <= iz1; iz++) {
        const idx = this.grid[ix * n + iz];
        if (idx < 0) continue;
        const t = this.tiles[idx];
        if ((t.x - x) ** 2 + (t.z - z) ** 2 <= r2) fn(t);
      }
  }

  restoreCircle(x: number, z: number, r: number, onRestored: (t: Tile) => void) {
    this.forCircle(x, z, r, (t) => {
      if (t.health < 0.5) {
        onRestored(t);
        if (!t.tree && Math.random() < 0.12 && this.trees.length < 260) this.spawnTree(t);
      }
      t.health = 1;
    });
  }

  polluteCircle(x: number, z: number, r: number, amount: number) {
    this.forCircle(x, z, r, (t) => { t.health = Math.max(0, t.health - amount); });
  }

  randomPollutedTile(): Tile | null {
    for (let i = 0; i < 30; i++) {
      const t = this.tiles[(Math.random() * this.tiles.length) | 0];
      if (t.health < 0.5) return t;
    }
    return null;
  }

  private spawnTree(t: Tile) {
    const p = this.parts, g = new THREE.Group();
    const trunk = new THREE.Mesh(p.trunk, p.trunkMat);
    trunk.position.y = 0.4;
    const pine = Math.random() < 0.5;
    const leaf = new THREE.Mesh(pine ? p.pine : p.round, p.leafMats[(Math.random() * 3) | 0]);
    leaf.position.y = pine ? 1.4 : 1.25;
    trunk.castShadow = leaf.castShadow = true;
    g.add(trunk, leaf);
    g.position.set(t.x + (Math.random() - 0.5) * 0.5, 0, t.z + (Math.random() - 0.5) * 0.5);
    g.rotation.y = Math.random() * Math.PI * 2;
    g.scale.setScalar(0.001);
    this.scene.add(g);
    const tree: Tree = { obj: g, age: 0, size: 0.8 + Math.random() * 0.6, dying: false, tile: t };
    t.tree = tree;
    this.trees.push(tree);
  }

  update(dt: number) {
    let restored = 0, dirty = false;
    const k = Math.min(1, dt * 6);
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t.health >= 0.5) restored++;
      if (Math.abs(t.shown - t.health) > 0.01) {
        t.shown += (t.health - t.shown) * k;
        this.paint(i);
        dirty = true;
      }
      if (t.tree && t.health < 0.3) t.tree.dying = true;
    }
    this.restored = restored;
    if (dirty && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    for (let i = this.trees.length - 1; i >= 0; i--) {
      const tr = this.trees[i];
      if (tr.dying) {
        const s = tr.obj.scale.x - dt * 3;
        if (s <= 0.01) { this.removeTree(i); continue; }
        tr.obj.scale.setScalar(s);
      } else if (tr.age < 1) {
        tr.age = Math.min(1, tr.age + dt * 2.5);
        tr.obj.scale.setScalar(Math.max(0.001, easeOutBack(tr.age) * tr.size));
      }
    }
  }

  private removeTree(i: number) {
    const tr = this.trees[i];
    this.scene.remove(tr.obj);
    tr.tile.tree = null;
    this.trees.splice(i, 1);
  }

  reset() {
    for (const t of this.tiles) t.health = 0;
    for (let i = this.trees.length - 1; i >= 0; i--) this.removeTree(i);
  }
}
