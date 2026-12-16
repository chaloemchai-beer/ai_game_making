import type { Upgrade } from '../game/upgrades';

const $ = (id: string) => document.getElementById(id)!;
const show = (...ids: string[]) => ids.forEach((id) => $(id).classList.remove('hidden'));
const hide = (...ids: string[]) => ids.forEach((id) => $(id).classList.add('hidden'));

let pick: ((i: number) => void) | null = null;
let bannerTimer = 0;

export interface HudData { hp: number; maxHp: number; xp: number; xpNeed: number; level: number; pct: number; goal: number; timeLeft: number; dash: number }

export const ui = {
  onStart(fn: () => void) { $('startBtn').addEventListener('click', fn); },
  onRestart(fn: () => void) { $('restartBtn').addEventListener('click', fn); },

  play() { hide('menu', 'end', 'cards'); show('hud'); },

  hud(d: HudData) {
    $('hpFill').style.width = `${(Math.max(0, d.hp) / d.maxHp) * 100}%`;
    $('hpText').textContent = `${Math.ceil(Math.max(0, d.hp))} / ${d.maxHp}`;
    $('xpFill').style.width = `${(d.xp / d.xpNeed) * 100}%`;
    $('lvl').textContent = `Lv ${d.level}`;
    $('restorePct').textContent = `${Math.floor(d.pct * 100)}%`;
    $('restoreFill').style.width = `${Math.min(100, d.pct * 100)}%`;
    $('goalMark').style.left = `${d.goal * 100}%`;
    const dash = $('dash');
    dash.style.setProperty('--k', `${Math.min(1, d.dash)}`);
    dash.classList.toggle('ready', d.dash >= 1);
    const t = $('timer');
    t.textContent = `${Math.ceil(Math.max(0, d.timeLeft))}`;
    t.classList.toggle('low', d.timeLeft <= 15);
  },

  cards(cards: Upgrade[], taken: Record<string, number>, onPick: (u: Upgrade) => void) {
    const list = $('cardList');
    list.innerHTML = '';
    pick = (i) => { if (cards[i]) { pick = null; onPick(cards[i]); } };
    cards.forEach((u, i) => {
      const b = document.createElement('button');
      b.className = 'card';
      const lvl = (taken[u.id] ?? 0) + 1;
      b.innerHTML = `<div class="icon">${u.icon}</div><div class="name">${u.name}</div><div class="desc">${u.desc}</div><div class="key">[${i + 1}] &middot; Lv ${lvl}</div>`;
      b.addEventListener('click', () => pick?.(i));
      list.appendChild(b);
    });
    show('cards');
  },

  pickCard(i: number) { pick?.(i); },
  hideCards() { hide('cards'); },

  end(win: boolean, text: string, stats: string[]) {
    hide('hud', 'cards');
    const el = $('end');
    el.className = `panel ${win ? 'win' : 'lose'}`;
    $('endTitle').textContent = win ? 'The island blooms!' : 'The smog wins...';
    $('endText').textContent = text;
    $('endStats').innerHTML = stats.join('<br>');
  },

  banner(text: string) {
    const b = $('banner');
    b.textContent = text;
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => b.classList.remove('show'), 2200);
  },
};
