import * as THREE from 'three';

/** Warm god rays through the canopy, drifting dust and a sunlit patch on the ground for the title shot.
 *  All additive, unlit, no shadows: a handful of quads and one Points cloud. Fades out when the game starts. */
export class MenuRays {
  private group = new THREE.Group();
  private rays: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: number; phase: number }[] = [];
  private dust: THREE.Points;
  private dustMat: THREE.PointsMaterial;
  private glowMat: THREE.MeshBasicMaterial;
  private seeds: Float32Array;
  private t = 0;
  private fade = 1;

  constructor(scene: THREE.Scene, x: number, z: number) {
    this.group.position.set(x, 0, z);
    scene.add(this.group);

    // Shaft texture: bright at the top, fading to the ground, soft sides.
    const c = document.createElement('canvas'); c.width = 64; c.height = 256;
    const g = c.getContext('2d')!;
    const v = g.createLinearGradient(0, 0, 0, 256);
    v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(0.6, 'rgba(255,255,255,.55)'); v.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = v; g.fillRect(0, 0, 64, 256);
    g.globalCompositeOperation = 'destination-in';
    const h = g.createLinearGradient(0, 0, 64, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = h; g.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, -0.5, 0); // pivot at the top, where the light enters the canopy
    // [x offset, z offset, width, length, opacity]: shafts slant down-left from the upper right.
    const spec: [number, number, number, number, number][] = [
      [5.5, -9, 2.6, 24, 0.22], [8.5, -12, 1.4, 26, 0.16], [2.5, -6, 1.8, 20, 0.18],
      [11, -15, 3.2, 28, 0.14], [0.5, -13, 1.1, 24, 0.12], [6.5, -3, 0.9, 18, 0.13],
    ];
    spec.forEach(([ox, oz, w, len, op], i) => {
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xff9a3c, transparent: true, opacity: op * 1.5, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, fog: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ox, 16, oz);
      mesh.scale.set(w, len, 1);
      mesh.rotation.z = -0.5; // lean so the top sits up-right of the bottom
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.rays.push({ mesh, mat, base: op * 1.5, phase: i * 1.7 });
    });

    // Sunlit patch on the ground where the shafts land.
    const gc = document.createElement('canvas'); gc.width = gc.height = 128;
    const gg = gc.getContext('2d')!;
    const r = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = r; gg.fillRect(0, 0, 128, 128);
    const gtex = new THREE.CanvasTexture(gc);
    this.glowMat = new THREE.MeshBasicMaterial({ map: gtex, color: 0xff9440, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), this.glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(-1.5, 0.06, -1.5);
    this.group.add(glow);

    // Dust motes drifting in the light.
    const N = 160;
    const pos = new Float32Array(N * 3);
    this.seeds = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -6 + Math.random() * 14;
      pos[i * 3 + 1] = 0.3 + Math.random() * 6;
      pos[i * 3 + 2] = -12 + Math.random() * 14;
      this.seeds[i] = Math.random() * 100;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dustMat = new THREE.PointsMaterial({ map: gtex, color: 0xffc070, size: 0.1, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.dust = new THREE.Points(dg, this.dustMat);
    this.group.add(this.dust);
  }

  /** on: true while the title menu is showing. */
  update(dt: number, on: boolean) {
    this.fade = THREE.MathUtils.clamp(this.fade + (on ? dt : -dt) * 1.2, 0, 1);
    this.group.visible = this.fade > 0;
    if (!this.group.visible) return;
    this.t += dt;
    for (const r of this.rays) r.mat.opacity = r.base * this.fade * (0.75 + 0.25 * Math.sin(this.t * 0.6 + r.phase));
    this.glowMat.opacity = 0.6 * this.fade;
    this.dustMat.opacity = 0.8 * this.fade;
    const p = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    const a = p.array as Float32Array;
    for (let i = 0; i < this.seeds.length; i++) {
      const s = this.seeds[i];
      a[i * 3] += Math.sin(this.t * 0.3 + s) * dt * 0.15;
      a[i * 3 + 1] += (Math.sin(this.t * 0.5 + s * 1.3) * 0.1 - 0.04) * dt;
      if (a[i * 3 + 1] < 0.2) a[i * 3 + 1] = 6;
    }
    p.needsUpdate = true;
  }
}
