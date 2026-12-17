import { Boss, type BossHit } from './boss';

/** Guardian of a city: asleep and beyond harm until the last seal is undone. */
export abstract class Keeper extends Boss {
  /** The seals are undone: it can wake, and be hurt. */
  lit = false;
  /** Colours of its blows: light, then broken ground. */
  abstract readonly tone: [number, number];
  /** Said when it changes phase. */
  abstract readonly fury: string;
  /** Metres from the city's centre it keeps to. */
  protected isle = 23;

  get dormant() { return this.lit && this.state === 'dormant'; }
  slash(...a: Parameters<Boss['slash']>): BossHit { return this.lit ? super.slash(...a) : null; }
  protected hurt() { if (this.phase === 1 && this.hp < this.maxHp / 2) { this.phase = 2; this.haz.cancel(this); this.pos.y = 0; this.begin('roar'); this.onPhase(2); } }
  protected look(dt: number) {
    super.look(dt);
    if (this.rig) this.rig.model.position.y += this.haz.top(this.pos.x, this.pos.z, 0); // the rig stands it at zero; the floor is higher
  }
  /** Keeps its leaps on home ground when Wren has stepped off it. */
  protected hold() { const d = Math.hypot(this.kx, this.kz); if (d > this.isle) { this.kx *= this.isle / d; this.kz *= this.isle / d; } }
  dispose() { for (const m of this.mats) for (const t of [m.normalMap, m.roughnessMap, m.metalnessMap]) t?.dispose(); }
}
