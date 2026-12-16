import type { Ground } from './map';

/**
 * Shared movement: walls are a signed distance field (negative = open ground), so a blocked step keeps
 * only the part that runs along the surface. Actors glide round corners, trunks and wrecks instead of stopping.
 * Returns the fraction of the step that was actually covered (0 = head-on into a wall).
 */
export function slide(g: Ground, p: { x: number; z: number }, dx: number, dz: number): number {
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return 1;
  const n = Math.min(8, Math.ceil(len / 0.25)), E = 0.04, sx = p.x, sz = p.z;
  for (let i = 0; i < n; i++) {
    let x = p.x + dx / n, z = p.z + dz / n;
    for (let k = 0; k < 4; k++) {
      const d = g.dist(x, z);
      if (d < 0) break;
      const gx = g.dist(x + E, z) - g.dist(x - E, z), gz = g.dist(x, z + E) - g.dist(x, z - E), l = Math.hypot(gx, gz);
      if (l < 1e-6) break;
      x -= (gx / l) * (d + 0.004); z -= (gz / l) * (d + 0.004);
    }
    if (g.dist(x, z) >= 0) break; // wedged: stay on the last good spot
    p.x = x; p.z = z;
  }
  return Math.hypot(p.x - sx, p.z - sz) / len;
}
