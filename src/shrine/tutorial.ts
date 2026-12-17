import { tr } from './i18n';

/** First steps: one action at a time, each ticked off by doing it. X leaves at any point. */
export type Deed = 'look' | 'move' | 'run' | 'jump' | 'roll' | 'combo' | 'lock' | 'wave' | 'guard' | 'map';
const STEPS: { deed: Deed; keys: string[]; text: string }[] = [
  { deed: 'look', keys: ['Mouse'], text: 'Look around' }, { deed: 'move', keys: ['W', 'A', 'S', 'D'], text: 'Move with W A S D' }, { deed: 'run', keys: ['Shift'], text: 'Hold Shift to run' },
  { deed: 'jump', keys: ['Space'], text: 'Jump (Space)' }, { deed: 'roll', keys: ['C'], text: 'Roll clear of danger' }, { deed: 'combo', keys: ['Left click'], text: 'Strike three times in a row' }, { deed: 'lock', keys: ['Tab'], text: 'Lock onto a foe' },
  { deed: 'wave', keys: ['F'], text: 'Throw a Crescent Wave' }, { deed: 'guard', keys: ['Right click'], text: 'Raise your shield' }, { deed: 'map', keys: ['M'], text: 'Open the map' },
];
/** How much of each deed counts as done (metres walked, seconds run, radians turned, else times). */
const NEED: Record<Deed, number> = { look: 1.2, move: 5, run: 0.8, jump: 1, roll: 1, combo: 1, lock: 1, wave: 1, guard: 0.3, map: 1 };

export class Tutorial {
  active = false;
  private i = 0; private sum = 0; private rest = 0; private note = 0;
  private el = document.getElementById('tutorial')!;

  start() { this.active = true; this.i = 0; this.sum = 0; this.rest = 2.6; this.note = 0; this.el.classList.add('hidden'); }
  stop() { this.active = false; this.el.classList.add('hidden'); }

  /** Report that Wren did something; deeds ahead of the current step are not banked. */
  did(d: Deed, amount = 1) {
    if (!this.active || this.rest > 0 || this.note > 0 || STEPS[this.i].deed !== d) return;
    this.sum += amount;
    if (this.sum >= NEED[d]) { this.el.classList.add('done'); this.rest = 0.75; this.sum = -1; }
  }
  tick(dt: number) {
    if (!this.active) return;
    if (this.note > 0) { if ((this.note -= dt) <= 0) this.stop(); return; }
    if (this.rest <= 0 || (this.rest -= dt) > 0) return;
    if (this.sum < 0) { this.i++; this.sum = 0; }
    if (this.i >= STEPS.length) { this.draw([], 'Red ground is about to be struck. Leave it.', ''); this.note = 6; return; }
    const s = STEPS[this.i];
    this.draw(s.keys, s.text, `${this.i + 1} / ${STEPS.length}`);
  }
  private draw(keys: string[], text: string, count: string) {
    this.el.classList.remove('hidden', 'done');
    this.el.querySelector('.keys')!.replaceChildren(...keys.map((k) => Object.assign(document.createElement('kbd'), { textContent: tr(k) })));
    this.el.querySelector('p')!.textContent = tr(text);
    this.el.querySelector('.count')!.textContent = count;
    this.el.querySelector('.skip')!.textContent = count ? `X: ${tr('Skip tutorial')}` : '';
  }
}
