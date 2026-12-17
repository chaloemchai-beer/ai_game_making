import * as THREE from 'three';
import type { Move } from './boss';
import { Keeper } from './keeper';
import type { Hazards } from './hazards';
import { CALM, HURT, ROAR, UNFURL, burst, claws, hurl, plunge, smash, sweep } from './monstermoves';
import { HOP, PITCH, PLANT, at, type Pose, type Rig } from './rig';

const LEGS = at('lt'), SPINE = at('sp');
/** Seconds into the entrance when the ice round her breaks. */
const THAW = 1.25;

/** Rimeholt's guardian, who froze one good day to keep it. A duellist at range: lances of ice, spikes underfoot, a
 *  ring of frost to jump, and below half health she steps through the cold to Wren's back. */
export class RimeQueen extends Keeper {
  readonly name = 'Rime Queen';
  readonly title = 'She Who Kept the Day';
  readonly intro = { track: UNFURL, end: 5, roar: 3.1 };
  readonly tone: [number, number] = [0x6ac8ff, 0xbfe8ff];
  readonly fury = 'The Queen drops her mask of calm. Watch your back!';
  protected maxHp = 30;
  protected ember: [number, number, number] = [0.02, 0.07, 0.12];
  protected speed = 2.7; protected radius = 1; protected stride = 0.1; protected cadence = 1.2;
  protected isle = 21;
  private tomb: THREE.Mesh;

  protected moves: Record<string, Move> = {
    lances: { // a fan of ice running out along the floor
      track: hurl(0.95), end: 2.1, open: 1.2, min: 4, max: 20,
      start: () => {
        this.aim();
        const n = this.phase > 1 ? 5 : 3;
        for (let i = 0; i < n; i++) this.lance(this.facing + (i - (n - 1) / 2) * 0.36, 0.95 + Math.abs(i - (n - 1) / 2) * 0.1);
      },
    },
    bloom: { // spikes under Wren, then a ring that closes round her
      track: plunge(0.8), end: 2.2, open: 1.35, min: 2.5, max: 18,
      start: () => {
        this.aim();
        this.circle(this.kx, this.kz, 1.5, 0.95, { spikes: true });
        const a0 = Math.random() * 6.28, n = this.phase > 1 ? 7 : 5;
        for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283, x = this.kx + Math.cos(a) * 3.1, z = this.kz + Math.sin(a) * 3.1; if (this.map.walkable(x, z)) this.circle(x, z, 1.2, 1.25, { spikes: true, quiet: true }); }
      },
    },
    veil: { track: sweep(0.8), end: 1.8, open: 1, min: 0, max: 4.6, start: () => { this.aim(); this.sector(4.9, 1.5, 0.8); } },
    nova: { track: burst(1.1), end: 2.5, open: 1.35, min: 0, max: 11, start: () => this.circle(this.pos.x, this.pos.z, 3.2, 1.1, { wave: 15 }) },
    hail: { // ice falling where she points
      track: smash(1.1), end: 2.8, open: 1.6, min: 5, max: 30, phase: 2,
      start: () => {
        this.aim();
        const a0 = Math.random() * 6.28;
        for (let i = 0; i < 6; i++) {
          const a = a0 + i * 1.26, o = i ? 3 + (i % 2) * 2.4 : 0, x = this.kx + Math.cos(a) * o, z = this.kz + Math.sin(a) * o, wait = 0.6 + i * 0.15;
          if (!this.map.walkable(x, z)) continue;
          this.haz.throwRock(x, 15, z, x, z, wait, 0.7);
          this.circle(x, z, 1.55, wait + 0.7, { spikes: true, quiet: i > 0 });
        }
      },
    },
    step: { // gone, and behind her
      track: claws(1.05, 0.42), end: 2.4, open: 1.7, min: 3, max: 24, phase: 2,
      start: () => { this.hold(); this.gone = false; this.haz.erupt(this.pos.x, this.pos.z, 1, 5, 0.7); },
      tick: (t) => {
        this.obj.scale.setScalar(Math.max(0.001, t < 0.4 ? 1 - Math.max(0, t - 0.2) / 0.2 : Math.min(1, (t - 0.45) / 0.18)));
        if (t < 0.42 || this.gone) return;
        this.gone = true;
        const a = this.behind, x = this.kx - Math.sin(a) * 2.6, z = this.kz - Math.cos(a) * 2.6;
        if (this.map.walkable(x, z)) { this.pos.x = x; this.pos.z = z; }
        this.aim(); this.haz.erupt(this.pos.x, this.pos.z, 1, 5, 0.7); this.onWarn();
        this.sector(4.2, 1.1, 0.63); this.sector(4.2, 1.1, 1.05);
      },
    },
    roar: { track: ROAR, end: 2, open: 9, min: 99, max: 99, start: () => this.circle(this.pos.x, this.pos.z, 3.8, 0.8, { wave: 14, spikes: true }) },
  };
  private gone = false; private behind = 0;

  constructor(scene: THREE.Scene, haz: Hazards) {
    super(scene, haz);
    this.tall = 3.3;
    haz.frost();
    this.load('ice_queen.glb', 3.4);
    // The block she sleeps in: rough-cut ice, clear at the middle and white at its edges.
    const g = new THREE.CylinderGeometry(1.15, 1.75, 4.5, 7, 4).translate(0, 2.1, 0).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.12 * Math.sin(x * 5.1 + y * 2.3) * Math.cos(z * 4.7 - y * 1.9); p.setXYZ(i, x * k, y + (y > 4 ? Math.sin(x * 4) * 0.3 : 0), z * k); }
    g.computeVertexNormals();
    this.tomb = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vN, vV; varying float vY; void main(){ vec4 q = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -q.xyz; vY = position.y; gl_Position = projectionMatrix * q; }',
      fragmentShader: `varying vec3 vN, vV; varying float vY;
        void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.7), l = 0.5 + 0.5 * normalize(vN).y;
          gl_FragColor = vec4(mix(vec3(0.16, 0.42, 0.68), vec3(0.86, 0.96, 1.0), f * 0.8 + l * 0.25), 0.3 + f * 0.6 + smoothstep(0.9, 0.0, vY) * 0.35); }`,
    }));
    this.tomb.renderOrder = 2;
    this.obj.add(this.tomb);
  }

  /** A line of spikes along `yaw`. */
  private lance(yaw: number, delay: number) {
    const { x, z } = this.pos, dx = Math.sin(yaw), dz = Math.cos(yaw);
    this.haz.add({ shape: 'line', x, z, yaw, r: 13, w: 1.5, delay, owner: this, hit: this.strike, boom: () => { for (let k = 2; k < 13; k += 1.5) this.haz.erupt(x + dx * k, z + dz * k, 0.35, 2, 0.55 + k * 0.05); this.onImpact(x + dx * 6, z + dz * 6, false); } });
  }
  /** Her gown hides no knees: whatever the pose library asks, she stands straight and drifts. */
  protected adopt(rig: Rig) {
    const solve = rig.update.bind(rig);
    rig.update = (dt: number, rate?: number) => {
      const w: Pose = rig.want, s = this.state;
      if (s === 'dormant' || (s === 'intro' && this.st < THAW)) w.set(CALM); else if (s === 'dying') w.set(HURT);
      for (let i = 0; i < 12; i++) w[LEGS + i] = CALM[LEGS + i];
      w[SPINE + 2] = Math.max(-0.4, Math.min(0.42, w[SPINE + 2])); w[SPINE + 1] = 1;
      w[PITCH] = 0; w[PLANT] = 1;
      w[HOP] = s === 'dormant' || s === 'dying' ? 0 : 0.1 + Math.sin(this.t * 1.9) * 0.035;
      solve(dt, rate);
    };
    super.adopt(rig);
  }
  update(...a: Parameters<Keeper['update']>) {
    const k = a[1];
    this.behind = k.facing;
    super.update(...a);
    if (this.state !== 'move' && this.state !== 'dying') this.obj.scale.setScalar(1);
    if (this.state === 'dying') { // she does not fall: she breaks
      this.pos.y = 0;
      if (this.st > 1.9 && this.obj.visible) { for (let i = 0; i < 3; i++) this.haz.erupt(this.pos.x, this.pos.z, 0.5 + i * 0.6, 6, 1.5 - i * 0.35); this.obj.visible = false; }
    }
  }
  protected look(dt: number) {
    super.look(dt);
    const shut = this.state === 'dormant' || (this.state === 'intro' && this.st < THAW);
    if (this.tomb.visible && !shut && this.state !== 'dead') { for (let i = 0; i < 8; i++) { const a = i * 0.785; this.haz.erupt(this.pos.x + Math.sin(a) * 1.9, this.pos.z + Math.cos(a) * 1.9, 0.3, 2, 0.8); } this.onImpact(this.pos.x, this.pos.z, true); }
    this.tomb.visible = shut;
    this.tomb.position.y = this.haz.top(this.pos.x, this.pos.z, 0);
  }
  protected armor(_rel: number, open: boolean) { return open ? 1.5 : 0.9; }
}
