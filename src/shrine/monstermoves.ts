import { pose, type PoseDef, type Track, type V3 } from './rig';

/** Choreography shared by slimes and bosses: key poses and the moves built from them (times in seconds). */
const mir = (v: V3): V3 => [-v[0], v[1], v[2]];
const both = (a: V3, f: V3): PoseDef => ({ la: a, lf: f, ra: mir(a), rf: mir(f) });
const body = (sp: number, ch: number, nk: number): PoseDef => ({ sp: [0, 1, sp], ch: [0, 1, ch], nk: [0, 1, nk] });
const CROUCH: PoseDef = { lt: [0.5, -0.4, 1], ls: [0.1, -1, -0.6], rt: [-0.5, -0.5, 0.8], rs: [-0.1, -1, -0.7] };
const BRACE: PoseDef = { lt: [0.35, -0.9, 0.45], ls: [0.12, -1, -0.15], rt: [-0.35, -0.95, -0.1], rs: [-0.12, -0.9, -0.5] };
const STRIDE: PoseDef = { lt: [0.15, -0.75, 0.75], ls: [0.08, -1, -0.08], rt: [-0.2, -0.85, -0.5], rs: [-0.08, -0.7, -0.8] };
const FLY: PoseDef = { lt: [0.2, -0.5, 0.6], ls: [0.08, -0.7, -0.8], rt: [-0.2, -0.8, -0.3], rs: [-0.08, -0.5, -1], plant: 0 };
const KNEEL: PoseDef = { lt: [0.3, -0.15, 1], ls: [0.1, -1, -0.15], rt: [-0.3, -0.9, 0.15], rs: [-0.1, -0.2, -1] };
const STAND: PoseDef = { lt: [0.22, -1, 0.1], ls: [0.1, -1, -0.08], rt: [-0.22, -1, 0.02], rs: [-0.1, -1, -0.1] };

export const IDLE = pose();
export const READY = pose(body(0.35, 0.35, -0.25), both([0.6, -0.8, 0.45], [0.2, -0.1, 1]), BRACE); // circling, claws up
export const RUN = pose(body(0.5, 0.4, -0.45), both([0.5, -0.8, 0.3], [0.2, -0.4, 0.9]));
export const HURT = pose(body(-0.45, -0.4, -0.5), both([0.8, 0.1, 0.3], [0.5, 0.5, 0.6]), BRACE);
export const TIRED = pose(body(0.75, 0.6, 0.4), both([0.28, -1, 0.35], [0.08, -1, 0.15]), BRACE);
export const CALM = pose(body(0.04, 0.04, -0.02), both([0.28, -1, 0.06], [0.08, -0.9, 0.45]), STAND);
/** A shopkeeper's welcome: one hand out, palm up. */
export const OFFER = pose(body(0.12, 0.1, -0.02), { la: [0.28, -1, 0.1], lf: [-0.2, -0.4, 0.8], ra: [-0.45, -0.75, 0.6], rf: [-0.35, 0.1, 1] }, STAND);
const SLUMP = pose(body(1.1, 0.9, 0.9), both([0.3, -1, 0.4], [0, -0.9, 0.6]), KNEEL);
const RAISED = pose(body(-0.3, -0.35, -0.2), both([0.35, 1, -0.2], [0.05, 1, -0.5]), BRACE);
const SMASHED = pose(body(1.1, 0.8, 0.1), both([0.15, -0.45, 1], [0.03, -1, 0.5]), CROUCH);
const FLUNG = pose(body(-0.25, -0.45, -0.75), both([1, 0.35, -0.15], [0.8, 0.8, 0.15]), BRACE);
const COIL = pose(body(0.8, 0.6, -0.5), both([0.7, -0.5, -0.8], [0.5, -0.5, -0.4]), CROUCH);

// ---- slimes ----
/** Pounce: coils until 0.52 s, flies until 0.72 s, then sprawls. */
export const LUNGE: Track = [[0, READY, 'out'], [0.4, COIL, 'out'], [0.52, COIL, 'io'],
  [0.6, pose(body(1.1, 0.5, -0.5), both([0.22, 0.2, 1], [0.05, -0.1, 1]), FLY, { hop: 0.35 }), 'out'],
  [0.74, pose(body(1.2, 0.8, 0), both([0.1, -0.5, 1], [-0.1, -0.8, 0.8]), STRIDE), 'in'], [1.0, SLUMP, 'out'], [1.45, TIRED, 'io']];
const clawR = (tw: number): PoseDef => ({ ra: [-0.85, 0.55, -0.5], rf: [-0.5, 1, -0.1], la: [0.4, -0.4, 0.8], lf: [-0.2, 0.2, 1], tw });
const cutR = (tw: number): PoseDef => ({ ra: [0.35, -0.15, 1], rf: [0.8, -0.4, 0.5], la: [0.8, -0.4, -0.5], lf: [0.5, 0.2, 0.1], tw });
const clawL = (tw: number): PoseDef => ({ la: [0.85, 0.55, -0.5], lf: [0.5, 1, -0.1], ra: [-0.1, -0.4, 0.8], rf: [0.2, -0.2, 1], tw });
const cutL = (tw: number): PoseDef => ({ la: [-0.35, -0.15, 1], lf: [-0.8, -0.4, 0.5], ra: [-0.8, -0.4, -0.5], rf: [-0.5, 0.2, 0.1], tw });
/** Two raking claws, right then left; `w` first hit, `g` gap to the second. */
export const claws = (w: number, g: number): Track => [[0, READY, 'out'], [w * 0.75, pose(body(0.1, 0, -0.2), clawR(-0.9), BRACE), 'out'],
  [w, pose(body(0.6, 0.6, -0.2), cutR(0.75), STRIDE), 'in'], [w + g * 0.55, pose(body(0.2, 0.1, -0.2), clawL(0.95), BRACE), 'out'],
  [w + g, pose(body(0.7, 0.6, -0.2), cutL(-0.8), STRIDE), 'in'], [w + g + 0.35, pose(body(0.8, 0.6, 0.2), cutL(-0.95), STRIDE), 'out'], [w + g + 0.8, TIRED, 'io']];
/** Crouch, leap (the caller carries the body between `w` and `w + air`), two-handed slam on landing. */
export const leap = (w: number, air: number): Track => [[0, READY, 'out'], [w * 0.8, COIL, 'out'], [w, pose(body(0.1, -0.1, -0.4), both([0.5, 0.2, -0.6], [0.4, 0.4, -0.2]), STRIDE), 'in'],
  [w + air * 0.45, pose(body(-0.4, -0.4, -0.1), both([0.35, 1, -0.2], [0, 1, -0.6]), FLY), 'out'], [w + air * 0.8, pose(body(-0.3, -0.35, 0), both([0.35, 1, -0.3], [0, 0.9, -0.9]), FLY), 'io'],
  [w + air, SMASHED, 'in'], [w + air + 0.5, SMASHED, 'io'], [w + air + 1, TIRED, 'io']];
export const CRAWL_OUT: Track = [[0, pose(body(0.2, 0, -0.5), both([0.3, 1, 0.4], [0.1, 1, 0.3]), STAND), 'out'], [0.45, pose(body(0.9, 0.7, -0.4), both([0.6, 0.1, 0.9], [0.1, -0.8, 0.6]), CROUCH), 'io'], [0.9, READY, 'io']];
export const FALL_BACK: Track = [[0, HURT, 'out'], [0.25, pose(body(-0.6, -0.5, -0.4), both([0.9, 0.7, 0.2], [0.6, 1, 0.3]), FLY, { pitch: -0.8, hop: 0.1 }), 'out'], [0.55, pose(body(-0.1, 0, 0.2), both([1, 0.1, -0.2], [1, 0.2, 0]), STAND, { pitch: -1.5, plant: 0, hop: -0.8 }), 'in'], [1, pose(body(0, 0, 0.1), both([1, -0.1, -0.1], [1, 0, -0.1]), STAND, { pitch: -1.5, plant: 0, hop: -0.82 }), 'out']];

// ---- bosses ----
/** Both fists (or a club) over the head and down, landing at `w`. */
export const smash = (w: number): Track => [[0, READY, 'out'], [w * 0.65, RAISED, 'out'], [w * 0.86, pose(body(-0.42, -0.45, -0.25), both([0.4, 1, -0.4], [0.05, 0.9, -0.9]), BRACE), 'io'], [w, SMASHED, 'in'], [w + 0.55, SMASHED, 'io'], [w + 1.2, TIRED, 'io']];
/** One great swing, right to left, landing at `w`. */
export const sweep = (w: number): Track => [[0, READY, 'out'], [w * 0.75, pose(body(0.25, 0.1, -0.2), { ra: [-1, 0.15, -0.8], rf: [-0.9, 0.35, -0.6], la: [-0.2, -0.2, 1], lf: [-0.6, 0.1, 0.8], tw: -1.2 }, BRACE), 'out'],
  [w, pose(body(0.55, 0.45, -0.2), { ra: [0, 0, 1], rf: [0.3, 0, 1], la: [0.9, -0.2, -0.2], lf: [0.6, 0.2, 0.2], tw: 0.4 }, STRIDE), 'in'], [w + 0.18, pose(body(0.55, 0.4, 0), { ra: [0.75, -0.1, 0.7], rf: [1, -0.1, 0.1], la: [0.9, -0.2, -0.5], lf: [0.6, 0.1, -0.3], tw: 1.1 }, STRIDE), 'out'], [w + 0.9, TIRED, 'io']];
const OPEN = pose(body(0.3, 0.2, -0.2), both([1, 0.1, 0], [1, 0.05, 0.1]), BRACE);
const OPEN_SPUN = (turns: number) => pose(body(0.3, 0.2, -0.2), both([1, 0.1, 0], [1, 0.05, 0.1]), BRACE, { spin: Math.PI * 2 * turns });
/** Arms out, `turns` full spins between `w` and `end`. */
export const whirl = (w: number, end: number, turns: number): Track => [[0, READY, 'out'], [w * 0.9, pose(body(0.3, 0.2, 0), both([0.9, -0.1, -0.6], [0.4, 0, -0.9]), CROUCH, { tw: -0.9 }), 'out'],
  [end, OPEN_SPUN(turns), 'io'], [end + 0.001, OPEN, 'io'], [end + 0.4, TIRED, 'out'], [end + 1, TIRED, 'io']];
/** Arm driven into the ground at `w`; what it sends out travels from there. */
export const plunge = (w: number): Track => [[0, READY, 'out'], [w * 0.7, pose(body(-0.2, -0.2, -0.1), { ra: [-0.4, 1, 0], rf: [-0.1, 1, -0.5], la: [0.6, -0.2, 0.7], lf: [0.1, 0.1, 1], tw: -0.5 }, BRACE), 'out'],
  [w, pose(body(1.2, 0.9, -0.3), { ra: [-0.05, -0.8, 0.8], rf: [0, -1, 0.2], la: [0.9, -0.1, -0.4], lf: [0.8, 0.3, -0.2], tw: 0.3 }, KNEEL), 'in'], [w + 0.7, pose(body(1.2, 0.9, -0.4), { ra: [-0.05, -0.8, 0.8], rf: [0, -1, 0.2], la: [0.9, 0, -0.3], lf: [0.8, 0.4, -0.1], tw: 0.35 }, KNEEL), 'io'], [w + 1.2, TIRED, 'io']];
/** A boulder wrenched up and hurled at `w`. */
export const hurl = (w: number): Track => [[0, READY, 'out'], [w * 0.4, SMASHED, 'io'], [w * 0.8, pose(body(-0.4, -0.4, -0.2), both([0.3, 1, -0.3], [-0.05, 1, -0.5]), BRACE), 'out'], [w, pose(body(0.6, 0.6, 0), both([0.2, 0.35, 1], [0, 0.1, 1]), STRIDE), 'in'], [w + 0.4, pose(body(0.8, 0.6, 0.1), both([0.15, -0.4, 1], [0, -0.6, 0.8]), STRIDE), 'out'], [w + 1, TIRED, 'io']];
/** Curls in on itself, then bursts open at `w`. */
export const burst = (w: number): Track => [[0, READY, 'out'], [w * 0.6, pose(body(0.8, 0.9, 0.9), both([0.2, -0.5, 0.8], [-0.9, 0.1, 0.4]), CROUCH), 'out'], [w * 0.92, pose(body(0.95, 1, 1), both([0.15, -0.5, 0.85], [-1, 0.1, 0.3]), CROUCH), 'io'], [w, FLUNG, 'in'], [w + 0.5, FLUNG, 'io'], [w + 1, TIRED, 'io']];
export const ROAR: Track = [[0, READY, 'out'], [0.45, pose(body(0.7, 0.7, 0.7), both([0.4, -0.7, 0.5], [-0.3, -0.2, 0.9]), CROUCH), 'out'], [0.8, FLUNG, 'in'], [1.6, pose(body(-0.32, -0.5, -0.85), both([1, 0.45, -0.2], [0.75, 1, 0.1]), BRACE), 'io'], [2, READY, 'io']];
const DASH = pose(body(1, 0.6, -0.7), both([0.55, -0.2, 0.7], [0.1, 0.3, 1]), STRIDE);
export const CHARGE: Track = [[0, READY, 'out'], [0.3, pose(body(0.9, 0.5, -0.6), both([0.5, -0.6, -0.8], [0.3, -0.4, -0.8]), CROUCH), 'out'], [0.75, pose(body(1, 0.5, -0.7), both([0.6, -0.5, -0.9], [0.4, -0.2, -0.9]), CROUCH), 'io'], [0.9, DASH, 'in'], [1.7, DASH, 'io'], [2, SLUMP, 'out'], [2.7, TIRED, 'io']];
export const DEATH: Track = [[0, HURT, 'out'], [0.5, pose(body(-0.5, -0.5, -0.7), both([0.9, 0.5, 0], [0.5, 1, 0.2]), BRACE), 'out'], [1.1, SLUMP, 'in'], [1.6, pose(body(1.2, 1, 1), both([0.4, -1, 0.5], [0.1, -1, 0.5]), KNEEL), 'io'], [2.1, pose(body(0.2, 0.2, 0.1), both([0.8, 0.7, 0.5], [0.4, 1, 0.2]), STAND, { pitch: 1.45, plant: 0, hop: -0.75 }), 'in']];

// ---- entrances ----
const ASLEEP = pose(body(1.3, 1.1, 1.2), both([0.25, -0.9, 0.6], [-0.5, -0.6, 0.7]), KNEEL);
const STIR = pose(body(1.1, 0.9, 0.3), both([0.35, -0.9, 0.5], [0.05, -1, 0.3]), KNEEL);
export const SLEEP: Track = [[0, ASLEEP, 'io'], [1, ASLEEP, 'io']];
/** Wakes from a kneel, rises to full height, roars at 2.95 s. */
export const WAKE: Track = [[0, ASLEEP, 'io'], [1.1, ASLEEP, 'io'], [1.5, STIR, 'out'], [2.3, pose(body(0.1, 0, 0.2), both([0.4, -1, 0.1], [0.2, -1, 0.3]), STAND), 'io'], [2.65, pose(body(0.55, 0.6, 0.5), both([0.5, -0.6, 0.5], [0, -0.2, 1]), BRACE), 'io'], [2.95, FLUNG, 'in'], [4.1, pose(body(-0.32, -0.5, -0.9), both([1, 0.5, -0.2], [0.7, 1, 0.1]), BRACE), 'io'], [4.7, READY, 'io']];
/** Curled round its heart, unfolding limb by limb; roars at 3.1 s. */
export const UNFURL: Track = [[0, pose(body(1.2, 1.2, 1.2), both([0.15, -0.6, 0.8], [-0.9, 0.2, 0.4]), CROUCH), 'io'], [1.3, pose(body(1.1, 1.1, 1.1), both([0.2, -0.6, 0.8], [-0.9, 0.2, 0.4]), CROUCH), 'io'], [1.9, pose(body(0.6, 0.5, 0.6), { la: [1, 0.1, 0.2], lf: [0.8, 0.6, 0.5], ra: [-0.2, -0.6, 0.8], rf: [0.8, 0.1, 0.5] }, CROUCH), 'out'],
  [2.5, pose(body(0.1, 0, 0.1), both([1, 0.1, 0.1], [0.8, 0.6, 0.4]), BRACE), 'out'], [2.85, pose(body(0.7, 0.7, 0.6), both([0.4, -0.5, 0.7], [-0.3, 0, 1]), CROUCH), 'io'], [3.1, FLUNG, 'in'], [4.2, pose(body(-0.35, -0.5, -0.9), both([1, 0.6, -0.1], [0.6, 1, 0.1]), BRACE), 'io'], [4.8, READY, 'io']];
/** Falls from the sky (the caller drops it until 1.05 s), rises from the crater, beats the ground at 3.05 s, roars at 3.6 s. */
export const DROP_IN: Track = [[0, pose(body(-0.3, -0.3, 0.2), both([0.5, 1, -0.2], [0.1, 1, -0.5]), FLY), 'io'], [0.9, pose(body(-0.2, -0.3, 0.1), both([0.4, 1, -0.3], [0.05, 1, -0.7]), FLY), 'io'], [1.05, SMASHED, 'in'], [1.9, SMASHED, 'io'], [2.5, pose(body(0.1, 0, 0.1), both([0.5, -1, 0.1], [0.2, -0.9, 0.5]), STAND), 'io'],
  [2.85, RAISED, 'out'], [3.05, SMASHED, 'in'], [3.35, pose(body(0.5, 0.5, 0.5), both([0.4, -0.6, 0.6], [0, -0.2, 1]), BRACE), 'out'], [3.6, FLUNG, 'in'], [4.5, pose(body(-0.32, -0.5, -0.9), both([1, 0.45, -0.2], [0.7, 1, 0.1]), BRACE), 'io'], [5, READY, 'io']];
