/** Tunable combat-feel values (metres, seconds, radians). Kept apart from the code that uses them. */
export const COMBAT = {
  /** A cut turns toward a foe this near, if it is within `assistArc` of her facing, by `assistTurn` of the gap. */
  assistRange: 4.6, assistArc: 1.15, assistTurn: 0.85,
  /** She takes her ready stance, and watches the nearest foe, inside this range. */
  alertRange: 9,
  /** Speed of the step behind each cut: combo hits 1-2, then the finisher. */
  stepDrive: 2.6, finisherDrive: 4,
  /** How long the action hangs when a blow lands. */
  hitStop: 0.045, heavyStop: 0.09, parryStop: 0.1,
  /** A guardian's death plays at `killSlow` speed for `killSlowTime` real seconds. */
  killSlow: 0.24, killSlowTime: 1.1,
};
