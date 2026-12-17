import * as THREE from 'three';
import { CITIES } from '../cities';
import { MERE_SOLIDS, Mirrormere, shapeDist } from '../mirrormere';
import { S } from '../map';
import { chart } from '../lightmap';
import { loreStone, type CityPlan, type Site } from './citykit';

const LORE = [{ x: -31, z: 30.6 }, { x: 31, z: 30.6 }, { x: 31, z: -30.6 }];

/** Mirrormere in its own sky: the lake, its causeways and falls come from mirrormere.ts; light, air and play from here. */
export function buildMirrorCity(site: Site): CityPlan {
  const { scene, state } = site;
  scene.fog = new THREE.Fog(0xa6dcee, 26, 165);
  const shade = site.light(0xd2ecff, 0x3f6a70, 1.7, 0xfff0d0, 2.8, [26, 34, 20]);
  site.sky([26, 34, 20], `
    c = mix(vec3(0.46, 0.74, 0.84), vec3(0.06, 0.26, 0.55), pow(h, 0.55)) + vec3(1.0, 0.85, 0.6) * (pow(s, 6.0) * 0.22 + pow(s, 60.0) * 0.6);
    float a = cl(p * 0.8 + uT * 0.004), b = cl((p + L.xz * 0.2) * 0.8 + uT * 0.004); c = mix(c, mix(vec3(0.52, 0.68, 0.80), vec3(1.05, 1.02, 0.96), clamp(0.6 + (a - b) * 5.0, 0.0, 1.0)), smoothstep(0.48, 0.7, a) * smoothstep(0.0, 0.18, d.y) * 0.85);`);
  const mere = new Mirrormere(site.land);
  site.statics.push(...mere.statics); const sheet = new THREE.Mesh(new THREE.PlaneGeometry(116, 116).rotateX(-Math.PI / 2)); sheet.position.y = 0.05; site.flats.push(sheet, mere.pave); // the sheet is never drawn: it only gives the baker level ground
  for (const [x, z, r] of mere.towers) site.charts.push(chart(x, z, r * 2, r * 2));
  state.seals.forEach((on, i) => { if (on) mere.ring(mere.bells[i]); });
  if (state.saved) mere.woken = 1;
  for (const l of LORE) loreStone(site, l, 0xb9b7ab);
  site.motes(160, 0.05, [0.7, 0.95, 1], [0.1, 0.3, 0.1], true);
  return {
    title: CITIES.mere.name, R: 48, gate: { x: 0, z: 43.4 }, spawn: { x: 0, z: 37.6 }, pillar: { x: 3.2, z: 7.9 }, heart: { x: 0, z: 0, y: 5.5 }, lore: LORE, solids: [...MERE_SOLIDS, ...site.solids], bar: shapeDist, fog: [0xa6dcee, 26, 165],
    seals: mere.bells.map((b) => ({ x: b.x / S, z: b.z / S, y: 2.4, obj: b.obj, hp: 0, set: (on: boolean) => { if (on && !b.rung) mere.ring(b); } })),
    roam: [{ x: 0, z: 24 }, { x: -29, z: 16 }, { x: 29, z: 16 }, { x: 14, z: -29 }, { x: -14, z: 0 }],
    update(dt, t, _awake, kp) { shade(kp); mere.update(dt, t); },
  };
}
