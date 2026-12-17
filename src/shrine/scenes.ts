import type { CineScene, P } from './cine';

/** The world's set pieces: shot lists in metres. What happens in them (sounds, waves of green) is passed in. */
type At = { x: number; z: number };

/** Wren lights a beacon: over her shoulder, up the beam, then high over the land as it heals. */
export function beaconScene(b: At, hero: At, line: string, on: { draw(): void; light(): void; heal(): void }, done: () => void): CineScene {
  const l = Math.hypot(hero.x - b.x, hero.z - b.z) || 1, kx = (hero.x - b.x) / l, kz = (hero.z - b.z) / l;
  const at = (out: number, side: number, y: number): P => [b.x + kx * out + kz * side, y, b.z + kz * out - kx * side];
  return {
    shots: [
      { dur: 1.5, from: at(l + 4.6, 1.7, 1.1), to: at(l + 3.4, 1.3, 0.8), look: at(0, 0, 2.8), lookTo: at(0, 0, 4), fov: [66, 62] },
      { dur: 1.5, from: at(3.4, -2.6, 0.6), to: at(4, -2.9, 0.5), look: at(0, 0, 9), lookTo: at(0, 0, 22), fov: [84, 74] },
      { dur: 3.8, from: at(13, 5, 15), to: at(34, 13, 38), look: at(0, 0, 4), lookTo: at(-4, 0, 1), fov: [54, 58], clear: 1.4 },
    ],
    cues: [[0.1, on.draw], [1.4, on.light], [3, on.heal]],
    lines: [[3.3, line]], done,
  };
}

/** The bridge comes up out of the river. (cx: the middle of the gorge.) */
export function bridgeScene(cx: number, rise: () => void, done: () => void): CineScene {
  return {
    shots: [
      { dur: 1.9, from: [cx + 0.6, -2.6, 9.5], to: [cx - 0.4, -1.6, 7.4], look: [cx, -2, 0], lookTo: [cx, 0.4, 0], fov: [62, 56] },
      { dur: 1.7, from: [cx - 9, 1.9, 4], to: [cx - 10.5, 2.6, 4.6], look: [cx + 2, 0, 0], lookTo: [cx + 8, 1.5, 0], fov: [52, 56] },
    ],
    cues: [[0.25, rise]], done,
  };
}

/** First sight of the Reach: down out of the haze toward the Tree, then to Wren's face as she looks up at it. */
export function arrivalScene(start: At, done: () => void): CineScene {
  return {
    shots: [
      { dur: 4, from: [start.x - 24, 44, start.z + 44], to: [start.x - 5, 33, start.z + 20], look: [0, 22, 0], lookTo: [0, 20, 0], fov: [58, 50], clear: 2 },
      { dur: 3, from: [start.x + 2.2, 0.7, start.z - 6.5], to: [start.x + 0.75, 1.5, start.z - 2.3], look: [start.x, 1.1, start.z], lookTo: [start.x, 1.36, start.z], fov: [44, 36] },
      { dur: 2, from: [start.x + 1.4, 1.5, start.z + 3.4], to: [start.x + 0.8, 1.9, start.z + 5.2], look: [0, 9, 0], lookTo: [0, 7, 0], fov: [52, 60], clear: 1.4 },
    ],
    lines: [[0.5, 'The Verdant Reach, three hundred years on.'], [4.4, 'Three dark beacons. One seed.']], done,
  };
}

/** The heart of a city wakes: up at it from below, then back over the roofs as its light climbs. (y: its height.) */
export function heartScene(c: At, y: number, line: string, on: { stir(): void; wake(): void }, done: () => void): CineScene {
  return {
    shots: [
      { dur: 2.1, from: [c.x - 2.6, 1.5, c.z + 12.5], to: [c.x - 2, 1.2, c.z + 10], look: [c.x, y, c.z], lookTo: [c.x, y + 5, c.z], fov: [62, 70] },
      { dur: 3.8, from: [c.x - 3, 12, c.z + 23], to: [c.x - 6, 27, c.z + 42], look: [c.x, y + 3, c.z], lookTo: [c.x, y, c.z], fov: [54, 60] },
    ],
    cues: [[0.2, on.stir], [2.15, on.wake]],
    lines: [[2.6, line]], done,
  };
}

/** The Ancient Tree comes back: the trunk, the crown filling out, then the whole country turning green. */
export function bloomScene(on: { stir(): void; bloom(): void; heal(): void }, done: () => void): CineScene {
  return {
    shots: [
      { dur: 2.4, from: [10, 1, 13], to: [8.4, 1.7, 11], look: [0, 4, 0], lookTo: [0, 20, 0], fov: [66, 74] },
      { dur: 2.6, from: [30, 25, 27], to: [20, 33, 36], look: [0, 34, 0], lookTo: [0, 36, 0], fov: [62, 56], clear: 1.6 },
      { dur: 5, from: [4, 34, 62], to: [18, 70, 104], look: [0, 22, 0], lookTo: [0, 8, 0], fov: [52, 56], clear: 1.8 },
    ],
    cues: [[0.15, on.stir], [0.9, on.bloom], [4.6, on.heal]],
    lines: [[1, 'The Blight lets go.'], [5.6, 'And the Reach draws breath.']], done,
  };
}

/** The slain Core melts and runs into the tree; the land splits, the tree goes under, and what comes up is both. */
export function fuseScene(c: At, on: { melt(): void; climb(): void; split(): void; sink(): void; rise(): void; roar(): void }, done: () => void): CineScene {
  const l = Math.hypot(c.x, c.z) || 1, ux = l > 1 ? c.x / l : 0, uz = l > 1 ? c.z / l : 1;
  const by = (out: number, side: number, y: number): P => [c.x + ux * out + uz * side, y, c.z + uz * out - ux * side];
  return {
    shots: [
      { dur: 2.2, from: by(9.5, 3.4, 3.6), to: by(8, 2.6, 2.3), look: by(0, 0, 1.2), lookTo: by(-1, 0, 0.5), fov: [52, 46] },
      { dur: 2, from: [7, 1.5, 17], to: [5, 1.2, 13.5], look: [0, 2, 0], lookTo: [0, 15, 0], fov: [64, 74] },
      { dur: 2.8, from: [10, 2.6, 17], to: [7, 6.5, 19.5], look: [0, 1, 4], lookTo: [0, 0, 5], fov: [66, 76], clear: 1.4 },
      { dur: 3.2, from: [5, 1.5, 24], to: [2, 1.3, 27], look: [0, 1.5, 0], lookTo: [0, 10, 0], fov: [72, 80] },
      { dur: 2.8, from: [5, 8.5, 18], to: [3, 10, 14], look: [0, 10.5, 2], lookTo: [0, 11, 2], fov: [56, 48] },
    ],
    cues: [[0.05, on.melt], [2.4, on.climb], [4.2, on.split], [5.1, on.sink], [7, on.rise], [10.3, on.roar]],
    lines: [[0.5, 'The Core does not die. It runs home.'], [4.4, 'The oldest thing in the Reach wakes wrong.'], [7.2, '']], done,
  };
}

/** The blow has landed: light cracks it open, it lifts its face, and goes to motes while the land closes. `a`: the way it faces. */
export function fallScene(a: number, on: { crack(): void; blaze(): void; scatter(): void }, done: () => void): CineScene {
  const fx = Math.sin(a), fz = Math.cos(a), at = (out: number, side: number, y: number): P => [fx * out + fz * side, y, fz * out - fx * side];
  return {
    shots: [
      { dur: 2.6, from: at(22, 4.5, 1.5), to: at(25, 5.5, 1.4), look: [0, 5, 0], lookTo: [0, 10, 0], fov: [66, 74] },
      { dur: 2.4, from: at(15, 4, 8.5), to: at(12, 2.6, 10), look: at(1, 0, 9.5), lookTo: at(0, 0, 12), fov: [56, 46] },
      { dur: 4, from: at(20, 5, 1.8), to: at(21, 7, 4.6), look: [0, 6, 0], lookTo: [0, 9, 0], fov: [74, 80], clear: 1.5 },
    ],
    cues: [[0.1, on.crack], [2.7, on.blaze], [5, on.scatter]],
    lines: [[0.9, 'Under the rot, the wood was still listening.'], [5.6, 'It remembers the sun.']], done,
  };
}
