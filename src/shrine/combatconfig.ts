/** Tunable combat-feel values (metres, seconds, radians). Kept apart from the code that uses them. */
export const COMBAT = {
  /** She takes her ready stance, and watches the nearest foe, inside this range. */
  alertRange: 9,
  /** Speed of the step behind each cut: combo hits 1-2, then the finisher. */
  stepDrive: 2.6, finisherDrive: 4,
  /** How long the action hangs when a blow lands. */
  hitStop: 0.045, heavyStop: 0.09, parryStop: 0.1,
  /** A guardian's death plays at `killSlow` speed for `killSlowTime` real seconds. */
  killSlow: 0.24, killSlowTime: 1.1,
};

/** Who a blow is aimed at, and how Wren closes on them (metres, radians, seconds). See targeting.ts. */
export const TARGET = {
  /** Without a lock: how far, and how far off her heading, she picks someone out by herself; anyone `beside` her always counts. */
  softRange: 8.5, softArc: 1.9, beside: 1.8,
  /** Choosing: what a radian off the heading costs next to distance, and how strongly she keeps to the one she has. */
  turnCost: 0.7, sticky: 0.7,
  /** Locked: how far one can be taken, the arc it is sought in, where the hold breaks, and how near the next must be to inherit it. */
  lockRange: 24, lockArc: 1.1, lockBreak: 30, passRange: 14,
  /** Mouse travel (pixels) that moves a lock to the next foe. */
  flick: 260,
  /** A cut springs at a foe up to `lunge` away, stopping `reach` short of its body, at no more than `lungeSpeed`. */
  lunge: 6, reach: 1.35, lungeSpeed: 24,
  /** Camera while locked: how fast it swings round, its distance, and how far (0..1, at most `lean` metres) it looks toward the foe. */
  camTurn: 6, camDist: 7.4, camLook: 0.3, lean: 2.6,
};
