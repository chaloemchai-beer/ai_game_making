import * as THREE from 'three';
import { getSlime, slimeMaterial, slimeBody, CORE_ORBIT } from './enemies';
import { gait, sample, type Rig } from './rig';
import { onLang, tr } from './i18n';
import { CRAWL_OUT, IDLE, LUNGE } from './monstermoves';

/**
 * Boss intro: misshapen slimes claw out of the ground around the Ancient Tree, shamble in, climb
 * onto each other and fuse into the Blight Core. Drives its own camera; skippable.
 */
const T = { rise: 0.6, walk: 3.8, climb: 5.6, fuse: 6.5, end: 8.6 };
const N = 14;

interface Spawnling { rig: Rig | null; mesh: THREE.Group; mat: THREE.MeshStandardMaterial; a: number; r: number; delay: number; base: THREE.Vector3; tilt: number }

export interface MergeHooks {
  puff(x: number, z: number, n: number): void;
  rumble(): void;
  /** Spawns the real boss; returns its object so the intro can grow it in. */
  merge(): THREE.Object3D;
  caption(text: string): void;
  done(): void;
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class SlimeMerge {
  active = false;
  readonly camPos = new THREE.Vector3();
  readonly camLook = new THREE.Vector3();
  private t = 0;
  private items: Spawnling[] = [];
  private hooks!: MergeHooks;
  private boss: THREE.Object3D | null = null;
  private merged = false;
  private said = 0;
  private bars: HTMLDivElement;
  private cap: HTMLDivElement;
  private yaw0 = 0;
  /** Where they fuse: on the Core's orbit, on the camera's side of the tree trunk. */
  private c = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.bars = document.createElement('div');
    this.bars.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;opacity:0;transition:opacity .5s';
    this.bars.innerHTML = '<div style="position:absolute;left:0;right:0;top:0;height:11vh;background:#000"></div><div style="position:absolute;left:0;right:0;bottom:0;height:11vh;background:#000"></div>';
    this.cap = document.createElement('div');
    this.cap.style.cssText = 'position:absolute;left:0;right:0;bottom:3.5vh;text-align:center;color:#ece6d8;font:400 24px Trirong,serif;text-shadow:0 1px 12px #000;transition:opacity .4s;opacity:0';
    const skip = document.createElement('div');
    skip.style.cssText = 'position:absolute;right:2.5vw;top:4vh;color:#a9a698;font:14px Sarabun,sans-serif';
    skip.textContent = tr('SPACE  skip'); onLang(() => { skip.textContent = tr('SPACE  skip'); });
    this.bars.append(this.cap, skip);
    document.body.appendChild(this.bars);
  }

  /** Starts the scene; `yaw` is the angle the camera looks in from (usually the player's side). */
  start(hooks: MergeHooks, yaw: number) {
    const a = getSlime();
    this.hooks = hooks;
    this.t = 0; this.merged = false; this.said = 0; this.boss = null;
    this.yaw0 = yaw;
    this.c.set(Math.sin(yaw) * CORE_ORBIT, 0, Math.cos(yaw) * CORE_ORBIT); // in front of the Ancient Tree
    this.active = true;
    this.bars.style.opacity = '1';
    let seed = 5;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    if (a) for (let i = 0; i < N; i++) {
      // Each one malformed: lopsided, stretched or squat, twisted, some with a second body half-absorbed.
      const mat = slimeMaterial(a, 0x5a2a7a, 0xb8a0c8);
      mat.transparent = true;
      const mesh = new THREE.Group(), rig = slimeBody(mat), body = rig ? new THREE.Group().add(rig.model) : new THREE.Mesh(a.geo, mat);
      body.scale.set(0.7 + rnd() * 0.8, 0.55 + rnd() * 0.75, 0.7 + rnd() * 0.7);
      body.rotation.z = (rnd() - 0.5) * 0.7;
      body.castShadow = true;
      mesh.add(body);
      if (rnd() < 0.6) {
        const lump = new THREE.Mesh(a.geo, mat);
        lump.scale.setScalar(0.35 + rnd() * 0.25);
        lump.position.set((rnd() < 0.5 ? -1 : 1) * 0.35, 0.7 + rnd() * 0.5, -0.1);
        lump.rotation.set(rnd() * 2, rnd() * 6, rnd() * 2);
        mesh.add(lump);
      }
      mesh.rotation.order = 'YXZ';
      const ang = (i / N) * Math.PI * 2 + rnd() * 0.3, r = 8.5 + rnd() * 3;
      const base = new THREE.Vector3(this.c.x + Math.sin(ang) * r, 0, this.c.z + Math.cos(ang) * r);
      mesh.position.set(base.x, -2, base.z);
      this.scene.add(mesh);
      this.items.push({ rig, mesh, mat, a: ang, r, delay: rnd() * 1.2, base, tilt: (rnd() - 0.5) * 0.5 });
    }
    hooks.rumble();
    this.update(0);
  }

  skip() { if (this.active) this.t = Math.max(this.t, T.end - 0.01); }

  update(dt: number) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t, h = this.hooks;
    if (this.said === 0 && t > 0.5) { this.said = 1; this.say('The Blight calls its children home...'); }
    if (this.said === 1 && t > T.walk) { this.said = 2; this.say('...and they become one.'); }
    if (this.said === 2 && t > T.fuse + 0.4) { this.said = 3; this.say('THE BLIGHT CORE'); }

    for (const s of this.items) {
      const m = s.mesh, local = t - s.delay;
      if (s.rig) { // clawing out of the soil, shambling in, then climbing over each other
        if (local < T.rise) sample(CRAWL_OUT, Math.max(0, local / T.rise) * 0.9, s.rig.want);
        else if (t < T.walk + 0.6) { s.rig.want.set(IDLE); gait(s.rig.want, local * 5 + s.a, 1, 0.42, 0.5); }
        else sample(LUNGE, 0.55 + ((t * 0.5 + s.a) % 0.2), s.rig.want);
        s.rig.update(dt, 12);
      }
      // Rise out of the ground with a puff of soil.
      if (local < T.rise) {
        const k = ease(local / T.rise);
        m.position.set(s.base.x, -2 + 2 * k, s.base.z);
        if (local > 0 && local - dt <= 0) h.puff(s.base.x, s.base.z, 8);
      } else if (t < T.walk + 0.6) {
        // Shamble toward the tree in lurching steps.
        const k = ease((local - T.rise) / (T.walk + 0.6 - T.rise - s.delay * 0.3));
        const r = s.r + (2.4 - s.r) * k, step = Math.abs(Math.sin(local * 5 + s.a));
        m.position.set(this.c.x + Math.sin(s.a) * r, step * 0.12, this.c.z + Math.cos(s.a) * r);
        m.rotation.set(0.3 + step * 0.15, s.a + Math.PI, s.tilt);
      } else if (t < T.fuse) {
        // Climb onto each other in a writhing spiral heap up to where the Core will hang.
        const k = ease((t - T.walk - 0.6) / (T.fuse - T.walk - 0.6));
        const a = s.a + k * 2.4, r = 2.4 * (1 - k * 0.75), y = k * (1 + (s.a % 1.3) * 1.6);
        m.position.set(this.c.x + Math.sin(a) * r, y, this.c.z + Math.cos(a) * r);
        m.rotation.set(0.6 * k + 0.3, a + Math.PI, s.tilt + Math.sin(t * 9 + s.a) * 0.2);
      } else {
        // Sucked into the Core.
        const k = ease((t - T.fuse) / 0.7);
        m.position.lerp(this.c, Math.min(1, dt * 7)); m.position.y += (2.8 - m.position.y) * Math.min(1, dt * 7);
        m.scale.setScalar(Math.max(0.01, 1 - k));
        s.mat.opacity = 1 - k;
      }
    }
    if (t > T.climb && t - dt <= T.climb) h.rumble();
    if (!this.merged && t >= T.fuse) {
      this.merged = true;
      this.boss = h.merge();
      this.boss.position.set(this.c.x, 0, this.c.z);
      this.boss.scale.setScalar(0.01);
    }
    if (this.boss) {
      const k = ease((t - T.fuse) / 0.9);
      this.boss.scale.setScalar(Math.max(0.01, k * (1 + Math.sin(t * 7) * 0.05 * (1 - k))));
    }

    // Camera: wide establishing orbit, push in as they pile up, then a low shot up at the Core.
    const yaw = this.yaw0 + t * 0.09;
    const p1 = ease(t / T.walk), p2 = ease((t - T.walk) / (T.fuse - T.walk)), p3 = ease((t - T.fuse) / (T.end - T.fuse));
    const dist = 9.5 - 0.8 * p1 - 0.9 * p2 - 0.6 * p3, height = 5.6 - 1.4 * p1 - 1.2 * p2 - 1.4 * p3;
    this.camPos.set(this.c.x + Math.sin(yaw) * dist, height, this.c.z + Math.cos(yaw) * dist);
    this.camLook.set(this.c.x, 1.1 + 1.5 * p2 + 0.6 * p3, this.c.z);

    if (t >= T.end) this.finish();
  }

  private say(text: string) {
    this.cap.style.opacity = '0';
    window.setTimeout(() => { this.cap.textContent = tr(text); this.cap.style.opacity = '1'; }, 250);
    this.hooks.caption(text);
  }

  private finish() {
    if (!this.merged) { this.merged = true; this.boss = this.hooks.merge(); }
    if (this.boss) this.boss.scale.setScalar(1);
    this.clear();
    this.hooks.done();
  }

  /** Removes the cast (also used when a new game starts mid-scene). */
  clear() {
    for (const s of this.items) { this.scene.remove(s.mesh); s.mat.dispose(); }
    this.items = [];
    this.active = false;
    this.bars.style.opacity = '0';
    this.cap.style.opacity = '0';
  }
}
