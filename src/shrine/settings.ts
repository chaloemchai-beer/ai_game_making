import { onLang, setLang, tr, type Lang } from './i18n';

/** Player settings: stored in the browser, edited in the settings screen, pushed to whoever applies them. */
export interface Settings {
  lang: Lang; quality: 0 | 1 | 2; scale: number; auto: boolean; grass: number; shadows: boolean; bloom: boolean;
  master: number; music: number; effects: number;
  sens: number; invert: boolean; shake: number; assist: boolean; tutorial: boolean;
  fps: boolean; numbers: boolean; fullscreen: boolean;
}
const KEY = 'seed-of-ancient-light.settings';
const DEFAULTS: Settings = {
  lang: navigator.language.startsWith('th') ? 'th' : 'en', quality: 1, scale: 1, auto: true, grass: 0.7, shadows: true, bloom: true,
  master: 0.8, music: 0.6, effects: 0.9, sens: 1, invert: false, shake: 1, assist: true, tutorial: true, fps: false, numbers: true, fullscreen: false,
};
/** A fair first guess from the graphics card: integrated chips start low, discrete ones higher. */
export function guessQuality(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  if (stored) return;
  const ext = gl.getExtension('WEBGL_debug_renderer_info'), name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '');
  const q = /Intel|UHD|Iris|Mali|Adreno|PowerVR|SwiftShader|Basic Render|Vega \d\b/i.test(name) ? 0 : /RTX|RX \d{4}|Apple M\d/i.test(name) ? 2 : 1;
  settings.quality = q as 0 | 1 | 2;
  Object.assign(settings, PRESET[q]);
}
/** What each quality step sets along with itself. */
const PRESET: Partial<Settings>[] = [{ scale: 0.85, grass: 0.3, bloom: false }, { scale: 1, grass: 0.7, bloom: true }, { scale: 1, grass: 1, bloom: true }];

const stored = (() => { try { return localStorage.getItem(KEY) !== null; } catch { return false; } })();
export const settings: Settings = { ...DEFAULTS, ...(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>; } catch { return {}; } })(), fullscreen: false };

type K = keyof Settings;
type Row = { k: K; label: string } & ({ kind: 'pick'; opts: [unknown, string][] } | { kind: 'range'; min: number; max: number; step: number; show: (v: number) => string });
const toggle = (k: K, label: string): Row => ({ k, label, kind: 'pick', opts: [[true, 'On'], [false, 'Off']] });
const pct = (v: number) => `${Math.round(v * 100)}%`;
const TABS: [string, Row[]][] = [
  ['Graphics', [
    { k: 'quality', label: 'Quality', kind: 'pick', opts: [[0, 'Low'], [1, 'Medium'], [2, 'High']] },
    { k: 'scale', label: 'Render scale', kind: 'range', min: 0.5, max: 1.5, step: 0.05, show: pct },
    toggle('auto', 'Adaptive resolution'), { k: 'grass', label: 'Grass density', kind: 'range', min: 0, max: 1, step: 0.1, show: pct }, toggle('shadows', 'Shadows'), toggle('bloom', 'Bloom'),
  ]],
  ['Sound', [
    { k: 'master', label: 'Master volume', kind: 'range', min: 0, max: 1, step: 0.05, show: pct }, { k: 'music', label: 'Music', kind: 'range', min: 0, max: 1, step: 0.05, show: pct }, { k: 'effects', label: 'Effects', kind: 'range', min: 0, max: 1, step: 0.05, show: pct },
  ]],
  ['Gameplay', [
    { k: 'sens', label: 'Mouse sensitivity', kind: 'range', min: 0.3, max: 2.5, step: 0.1, show: (v) => v.toFixed(1) }, toggle('invert', 'Invert vertical look'),
    { k: 'shake', label: 'Camera shake', kind: 'range', min: 0, max: 1, step: 0.1, show: pct }, toggle('assist', 'Auto target'), toggle('tutorial', 'Tutorial'),
  ]],
  ['Language and display', [
    { k: 'lang', label: 'Language', kind: 'pick', opts: [['en', 'English'], ['th', 'ไทย']] }, toggle('fullscreen', 'Fullscreen'), toggle('fps', 'Frame rate counter'), toggle('numbers', 'Damage numbers'),
  ]],
];

export class SettingsScreen {
  private tab = 0; private row = 0;
  private el = document.getElementById('settings')!;
  onClose: () => void = () => {};
  constructor(private apply: (s: Settings) => void) {
    onLang(() => this.draw());
    document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; if (settings.fullscreen !== on) { settings.fullscreen = on; this.draw(); } });
  }
  /** Applies what was loaded. */
  init() { setLang(settings.lang); this.apply(settings); }
  get isOpen() { return !this.el.classList.contains('hidden'); }
  open() { this.row = 0; this.draw(); this.el.classList.remove('hidden'); }
  close() { this.el.classList.add('hidden'); this.onClose(); }

  key(code: string) {
    const rows = TABS[this.tab][1], r = rows[this.row];
    if (code === 'Escape') this.close();
    else if (code === 'ArrowDown' || code === 'KeyS') { this.row = (this.row + 1) % rows.length; this.draw(); }
    else if (code === 'ArrowUp' || code === 'KeyW') { this.row = (this.row + rows.length - 1) % rows.length; this.draw(); }
    else if (code === 'KeyQ' || code === 'KeyE') { this.tab = (this.tab + (code === 'KeyE' ? 1 : TABS.length - 1)) % TABS.length; this.row = 0; this.draw(); }
    else if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') {
      const d = code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1, v = settings[r.k];
      if (r.kind === 'range') this.set(r.k, Math.min(r.max, Math.max(r.min, +((v as number) + d * r.step).toFixed(3))));
      else { const i = r.opts.findIndex((o) => o[0] === v); this.set(r.k, r.opts[(i + d + r.opts.length) % r.opts.length][0]); }
    }
  }

  private set(k: K, v: unknown) {
    (settings as unknown as Record<string, unknown>)[k] = v;
    if (k === 'quality') Object.assign(settings, PRESET[v as number]);
    if (k === 'fullscreen') { if (v) void document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) void document.exitFullscreen(); }
    localStorage.setItem(KEY, JSON.stringify(settings));
    this.apply(settings);
    if (k === 'lang') setLang(settings.lang); else this.draw();
  }

  private draw() {
    const rows = TABS[this.tab][1], h = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const nav = h('nav');
    TABS.forEach(([n], i) => { const b = h('button', i === this.tab ? 'on' : '', tr(n)); b.addEventListener('click', () => { this.tab = i; this.row = 0; this.draw(); }); nav.append(b); });
    const list = h('div', 'rows');
    rows.forEach((r, i) => {
      const row = h('div', i === this.row ? 'row on' : 'row'), val = h('div', 'val');
      row.append(h('label', '', tr(r.label)), val);
      row.addEventListener('pointerenter', () => { if (this.row !== i) { this.row = i; for (const [n, e] of [...list.children].entries()) e.classList.toggle('on', n === i); } });
      if (r.kind === 'pick') for (const [v, l] of r.opts) { const b = h('button', settings[r.k] === v ? 'on' : '', tr(l)); b.addEventListener('click', () => this.set(r.k, v)); val.append(b); }
      else {
        const inp = h('input') as HTMLInputElement, out = h('output', '', r.show(settings[r.k] as number));
        Object.assign(inp, { type: 'range', min: `${r.min}`, max: `${r.max}`, step: `${r.step}`, value: `${settings[r.k]}` });
        inp.setAttribute('aria-label', tr(r.label));
        const fill = () => inp.style.setProperty('--f', `${((+inp.value - r.min) / (r.max - r.min)) * 100}%`);
        fill();
        inp.addEventListener('input', () => { (settings as unknown as Record<string, unknown>)[r.k] = +inp.value; out.textContent = r.show(+inp.value); fill(); localStorage.setItem(KEY, JSON.stringify(settings)); this.apply(settings); });
        val.append(inp, out);
      }
      list.append(row);
    });
    const foot = h('footer'), reset = h('button', '', tr('Reset to defaults')), back = h('button', 'main', tr('Back'));
    reset.addEventListener('click', () => { Object.assign(settings, DEFAULTS); localStorage.setItem(KEY, JSON.stringify(settings)); this.apply(settings); setLang(settings.lang); });
    back.addEventListener('click', () => this.close());
    foot.append(reset, back);
    this.el.replaceChildren(h('h2', '', tr('Settings')), nav, list, foot);
  }
}
