import type { Player } from './player';

export interface Upgrade { id: string; icon: string; name: string; desc: string; max: number; apply: (p: Player) => void }

export const UPGRADES: Upgrade[] = [
  { id: 'wide', icon: '🌀', name: 'Wide Wave', desc: 'BloomWave radius +25%', max: 5, apply: (p) => { p.waveRadius *= 1.25; } },
  { id: 'rapid', icon: '⚡', name: 'Rapid Pulse', desc: 'BloomWave pulses 20% faster', max: 5, apply: (p) => { p.waveInterval = Math.max(0.4, p.waveInterval * 0.8); } },
  {
    id: 'rain', icon: '🌧️', name: 'Dew Rain', desc: 'Rain heals a random polluted spot', max: 4,
    apply: (p) => {
      if (p.rainInterval === 0) { p.rainInterval = 3.5; p.rainTimer = 0.5; } else p.rainInterval *= 0.75;
      p.rainRadius += 0.5;
    },
  },
  { id: 'petal', icon: '🌸', name: 'Petal Shield', desc: 'An orbiting petal that shreds smog', max: 6, apply: (p) => p.setPetals(p.petals + 1) },
  { id: 'swift', icon: '👟', name: 'Swift Step', desc: 'Move speed +15%', max: 4, apply: (p) => { p.speed *= 1.15; } },
  { id: 'heart', icon: '💚', name: 'Bloom Heart', desc: '+25 max HP and full heal', max: 4, apply: (p) => { p.maxHp += 25; p.hp = p.maxHp; } },
  { id: 'magnet', icon: '🧲', name: 'Seed Magnet', desc: 'Seed pickup range +60%', max: 3, apply: (p) => { p.magnet *= 1.6; } },
  { id: 'potent', icon: '🌱', name: 'Potent Pollen', desc: 'BloomWave damage +1', max: 3, apply: (p) => { p.waveDamage += 1; } },
];

export function rollCards(taken: Record<string, number>, n = 3): Upgrade[] {
  const pool = UPGRADES.filter((u) => (taken[u.id] ?? 0) < u.max);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}
