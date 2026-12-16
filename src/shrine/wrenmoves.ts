/** Wren's attack choreography: key poses on a 0..1 timeline, blended in wrenpose.ts.
 *  Directions are [toward her right, up, forward]; twist/spin > 0 turn her to her right. */
export type V3 = [number, number, number];
export interface Pose {
  arm: V3; fore: V3; sword: V3;          // sword arm and blade
  larm: V3; lfore: V3;                   // shield arm
  lth: V3; lsh: V3; rth: V3; rsh: V3;    // thighs and shins
  twist: number; lean: number;           // chest turn, spine bend (rad-ish)
  spin: number; pitch: number;           // whole body: about the vertical, and forward somersault (rad)
  hop: number; plant: number;            // height (m); 1 = feet pinned to the ground, 0 = free
}
type Legs = Pick<Pose, 'lth' | 'lsh' | 'rth' | 'rsh'>;
const LUNGE: Legs = { lth: [-0.18, -0.72, 0.72], lsh: [-0.08, -1, -0.05], rth: [0.18, -0.82, -0.52], rsh: [0.06, -0.72, -0.7] };
const BACK: Legs = { lth: [-0.2, -0.95, 0.28], lsh: [-0.08, -1, 0.1], rth: [0.24, -0.8, 0.15], rsh: [0.1, -0.85, -0.5] };
const TUCK: Legs = { lth: [-0.14, -0.2, 1], lsh: [-0.05, -0.95, -0.35], rth: [0.14, -0.6, 0.6], rsh: [0.05, -0.55, -0.85] };
const REACH: Legs = { lth: [-0.14, -0.8, 0.5], lsh: [-0.06, -1, 0], rth: [0.14, -0.85, -0.45], rsh: [0.05, -0.6, -0.8] };
const KNEEL: Legs = { lth: [-0.3, -0.12, 1], lsh: [-0.1, -1, -0.1], rth: [0.26, -0.85, 0.12], rsh: [0.1, -0.2, -1] };
const STAND: Legs = { lth: [-0.1, -1, 0.06], lsh: [-0.05, -1, -0.02], rth: [0.12, -1, -0.06], rsh: [0.06, -1, -0.1] };
const GUARD = { larm: [-0.45, -0.6, 0.65] as V3, lfore: [0.35, 0.1, 0.9] as V3 };
const WIDE = { larm: [-1, -0.1, -0.25] as V3, lfore: [-0.9, 0.25, 0.2] as V3 };
const FLUNG = { larm: [-0.7, -0.5, -0.6] as V3, lfore: [-0.6, -0.4, -0.3] as V3 };
const zero = { twist: 0, lean: 0, spin: 0, pitch: 0, hop: 0, plant: 1 };
const pose = (legs: Legs, off: typeof GUARD, arm: V3, fore: V3, sword: V3, rest: Partial<typeof zero> = {}): Pose => ({ ...legs, ...off, arm, fore, sword, ...zero, ...rest });

/** 'in' accelerates (the strike), 'out' decelerates (recoil and settling), 'io' does both. */
export type Ease = 'in' | 'out' | 'io';
export interface Move { wind: number; hit: number; track: [number, Pose, Ease][] }
const TAU = Math.PI * 2;

export const MOVES: Record<number, Move> = {
  // 1: coiled draw into a wide right-to-left cut off a deep lunge.
  1: { wind: 0.26, hit: 0.46, track: [
    [0, pose(BACK, GUARD, [0.8, -0.2, 0.1], [0.75, 0.1, 0], [0.6, 0.4, -0.5], { twist: 0.4 }), 'out'],
    [0.26, pose(BACK, { larm: [-0.1, -0.1, 1], lfore: [0.2, 0.1, 1] }, [0.85, 0.35, -0.55], [0.65, 0.45, -0.7], [0.2, 0.3, -1], { twist: 0.95, lean: 0.02, spin: 0.25 }), 'out'],
    [0.46, pose(LUNGE, WIDE, [-0.35, 0, 1], [-0.65, 0, 0.8], [-0.9, -0.02, 0.45], { twist: -0.6, lean: 0.26, spin: -0.15 }), 'in'],
    [0.64, pose(LUNGE, FLUNG, [-0.85, -0.1, 0.45], [-1, -0.1, 0.1], [-0.75, -0.1, -0.65], { twist: -0.95, lean: 0.2, spin: -0.3 }), 'out'],
    [1, pose(LUNGE, GUARD, [-0.7, -0.35, 0.55], [-0.85, -0.3, 0.4], [-0.9, -0.3, -0.1], { twist: -0.55, lean: 0.12 }), 'io'],
  ] },
  // 2: a full whirl to her right, the blade rising through it.
  2: { wind: 0.22, hit: 0.46, track: [
    [0, pose(LUNGE, GUARD, [-0.7, -0.3, 0.5], [-0.9, -0.3, 0.2], [-0.8, -0.5, -0.3], { twist: -0.6, lean: 0.16 }), 'out'],
    [0.22, pose(BACK, GUARD, [-0.6, -0.5, 0.5], [-0.9, -0.5, 0.1], [-0.6, -0.7, -0.5], { twist: -0.85, lean: 0.24, spin: 0.9 }), 'in'],
    [0.46, pose(REACH, WIDE, [0.75, 0.15, 0.75], [0.9, 0.2, 0.5], [0.95, 0.25, 0.35], { twist: 0.45, lean: 0.06, spin: TAU - 0.3, hop: 0.14, plant: 0.5 }), 'io'],
    [0.64, pose(LUNGE, FLUNG, [0.85, 0.55, 0.05], [0.8, 0.7, -0.2], [0.4, 0.85, -0.55], { twist: 0.85, lean: -0.02, spin: TAU + 0.15 }), 'out'],
    [1, pose(BACK, GUARD, [0.8, 0.2, 0.2], [0.8, 0.4, 0], [0.6, 0.6, -0.4], { twist: 0.4, spin: TAU }), 'io'],
  ] },
  // 3: leaping spin, blade overhead, crashing down into a kneel.
  3: { wind: 0.36, hit: 0.54, track: [
    [0, pose(KNEEL, GUARD, [0.7, -0.5, -0.3], [0.6, -0.4, -0.5], [0.3, -0.3, -0.9], { twist: 0.5, lean: 0.3 }), 'out'],
    [0.2, pose(TUCK, WIDE, [0.9, 0.5, 0], [0.8, 0.7, -0.1], [0.6, 0.8, -0.4], { twist: 0.3, lean: 0.05, spin: 2.6, hop: 0.75, plant: 0 }), 'out'],
    [0.38, pose(TUCK, { larm: [-0.2, 0.9, 0.3], lfore: [0.2, 1, 0.1] }, [0.2, 1, -0.3], [0.1, 1, -0.6], [0, 0.35, -1], { twist: 0.1, lean: -0.28, spin: TAU, hop: 1.05, plant: 0 }), 'out'],
    [0.54, pose(KNEEL, FLUNG, [0.1, -0.35, 1], [0.05, -0.55, 0.9], [0, -0.55, 0.9], { twist: -0.12, lean: 0.6, spin: TAU }), 'in'],
    [0.78, pose(KNEEL, FLUNG, [0.14, -0.55, 0.85], [0.1, -0.7, 0.7], [0.04, -0.6, 0.85], { twist: -0.1, lean: 0.55, spin: TAU }), 'out'],
    [1, pose(LUNGE, GUARD, [0.4, -0.7, 0.4], [0.3, -0.6, 0.6], [0.2, -0.5, 0.8], { lean: 0.2, spin: TAU }), 'io'],
  ] },
  // 4 (airborne): forward somersault into a downward cleave.
  4: { wind: 0.36, hit: 0.54, track: [
    [0, pose(TUCK, GUARD, [0.5, 0.6, 0.2], [0.3, 0.9, -0.1], [0.1, 0.8, -0.6], { plant: 0 }), 'out'],
    [0.36, pose(TUCK, { larm: [-0.2, 0.8, 0.4], lfore: [0.2, 0.9, 0.3] }, [0.2, 1, -0.3], [0.1, 1, -0.6], [0, 0.4, -1], { lean: 0.15, pitch: TAU - 0.5, plant: 0 }), 'io'],
    [0.54, pose(REACH, FLUNG, [0.1, -0.3, 1], [0.05, -0.55, 0.9], [0, -0.75, 0.75], { lean: 0.5, pitch: TAU, plant: 0 }), 'in'],
    [1, pose(REACH, FLUNG, [0.1, -0.75, 0.6], [0.05, -0.9, 0.4], [0, -1, 0.25], { lean: 0.45, pitch: TAU, plant: 0 }), 'out'],
  ] },
};

/** The ultimate, in seconds (ultimate.ts cuts its camera to the same beats). */
export const ULT = { vow: 1.15, whirl: 2.05, leap: 2.2, apex: 2.75, dive: 3.1, hit: 3.28, end: 4.7, height: 5.2 };
const u = (t: number) => t / ULT.end;
MOVES[5] = { wind: u(ULT.dive), hit: u(ULT.hit), track: [
  // Vow: blade upright before her face, then eyes over the edge.
  [0, pose(STAND, { larm: [-0.3, -0.8, 0.3], lfore: [0.2, -0.3, 0.9] }, [0.3, -0.7, 0.5], [-0.1, 0.1, 1], [0, 0.5, 0.8]), 'out'],
  [u(0.45), pose(STAND, { larm: [-0.6, -0.75, 0.1], lfore: [-0.5, -0.6, 0.5] }, [0.35, -0.75, 0.6], [-0.45, 0.65, 0.55], [0.02, 1, 0.06], { lean: 0.02 }), 'out'],
  [u(0.95), pose(STAND, { larm: [-0.6, -0.75, 0.1], lfore: [-0.5, -0.6, 0.5] }, [0.35, -0.7, 0.62], [-0.45, 0.7, 0.55], [0.02, 1, 0.04], { lean: -0.03 }), 'io'],
  // Whirl: two low turns, sweeping light off the ground.
  [u(ULT.vow), pose(LUNGE, { larm: [-0.1, -0.1, 1], lfore: [0.2, 0.1, 1] }, [0.85, -0.3, -0.5], [0.7, -0.35, -0.65], [0.3, -0.35, -0.9], { twist: 0.95, lean: 0.25 }), 'in'],
  [u(1.95), pose(LUNGE, WIDE, [0.95, 0.1, 0.3], [1, 0.12, 0.15], [1, 0.12, 0.05], { twist: 0.3, lean: 0.12, spin: TAU * 2 }), 'io'],
  [u(ULT.leap), pose(KNEEL, FLUNG, [0.7, -0.6, -0.4], [0.6, -0.6, -0.5], [0.2, -0.4, -0.9], { twist: 0.4, lean: 0.5, spin: TAU * 2 }), 'out'],
  // Leap: arching back at the top with the blade raised in both hands.
  [u(ULT.apex), pose(TUCK, { larm: [0.1, 1, 0.1], lfore: [0.35, 1, -0.1] }, [0.2, 1, 0], [-0.1, 1, -0.15], [0, 1, -0.2], { lean: -0.2, spin: TAU * 3, hop: ULT.height, plant: 0 }), 'out'],
  [u(ULT.dive), pose(REACH, { larm: [0.1, 1, -0.1], lfore: [0.35, 1, -0.4] }, [0.2, 1, -0.25], [-0.1, 1, -0.5], [0, 0.6, -0.8], { lean: -0.38, spin: TAU * 3, hop: ULT.height + 0.35, plant: 0 }), 'io'],
  [u(ULT.hit), pose(KNEEL, FLUNG, [0.08, -0.4, 1], [0.03, -0.6, 0.9], [0, -0.42, 0.95], { twist: -0.1, lean: 0.62, spin: TAU * 3 }), 'in'],
  [u(3.95), pose(KNEEL, FLUNG, [0.14, -0.5, 0.9], [0.08, -0.65, 0.8], [0, -0.45, 0.95], { lean: 0.55, spin: TAU * 3 }), 'out'],
  [1, pose(STAND, GUARD, [0.5, -0.85, 0.1], [0.4, -0.8, 0.4], [0.35, -0.6, 0.7], { lean: 0.02, spin: TAU * 3 }), 'io'],
] };
