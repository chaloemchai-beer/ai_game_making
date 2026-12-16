import { getLang, tr } from './i18n';

/** Illustrated story: full-screen plates (painted from the game's own scenes) with a line of text each. */
type Air = 'motes' | 'ash' | 'petals' | 'spray';
/** `pan`: where the camera drifts, from [x %, y %, zoom] to the same. `air`: what hangs in it. */
interface Plate { img: string; en: string; th: string; air: Air; pan: [number, number, number, number, number, number] }
export const OPENING: Plate[] = [
  { img: 'tree', air: 'motes', pan: [0, 4, 1.22, 0, -3, 1.04], en: 'Before there were cities, there was the Tree. Its roots held the ground together, and three beacons kept its light.', th: 'ก่อนจะมีเมือง มีต้นไม้อยู่ต้นหนึ่ง รากของมันยึดแผ่นดินเอาไว้ และประภาคารทั้งสามคอยรักษาแสงของมัน' },
  { img: 'town', air: 'motes', pan: [4, 0, 1.06, -3, 1, 1.2], en: 'People came. They built in stone and iron, and buried whatever they had no more use for.', th: 'แล้วผู้คนก็มาถึง พวกเขาสร้างด้วยหินและเหล็ก และฝังกลบทุกสิ่งที่หมดประโยชน์' },
  { img: 'blight', air: 'ash', pan: [-4, 1, 1.08, 4, 0, 1.16], en: 'What they buried did not stay buried. It was hungry, and it learned to walk.', th: 'แต่สิ่งที่ถูกฝังไม่ยอมอยู่ใต้ดิน มันหิวโหย และมันเรียนรู้ที่จะเดิน' },
  { img: 'guardian', air: 'ash', pan: [0, -5, 1.3, 0, 2, 1.08], en: 'The beacons went dark, one after another. Their keepers are still there. They no longer remember what they were keeping.', th: 'ประภาคารดับลงทีละแห่ง ผู้เฝ้าประภาคารยังคงอยู่ที่นั่น แต่พวกเขาจำไม่ได้แล้วว่าเฝ้าอะไรอยู่' },
  { img: 'mere', air: 'spray', pan: [3, -3, 1.2, -3, 2, 1.06], en: 'Some ran. One city opened its gates to the lake, and let the water have it first.', th: 'บางคนหนีไป มีเมืองหนึ่งเปิดประตูรับทะเลสาบ ยอมให้น้ำกลืนเมืองไปเสียก่อน' },
  { img: 'seed', air: 'motes', pan: [0, 0, 1.18, 0, 0, 1.04], en: 'The Tree had one seed left. It did not plant it. It gave the seed to a child, and told the child to sleep.', th: 'ต้นไม้เหลือเมล็ดสุดท้ายเพียงเมล็ดเดียว มันไม่ได้หว่านลงดิน มันมอบเมล็ดนั้นให้เด็กคนหนึ่ง แล้วบอกให้หลับไป' },
  { img: 'wake', air: 'petals', pan: [-2, 2, 1.04, 2, -1, 1.2], en: 'Three hundred years later, Wren wakes.', th: 'สามร้อยปีต่อมา เร็นตื่นขึ้น' },
];
export const ENDING: Plate[] = [
  { img: 'bloom', air: 'petals', pan: [0, -5, 1.18, 0, 4, 1.1], en: 'The Core came apart like wet ash. Under it, the wood was still green.', th: 'แก่นมลทินแตกสลายราวกับเถ้าเปียก และใต้มันลงไป เนื้อไม้ยังคงเขียวอยู่' },
  { img: 'mere', air: 'spray', pan: [3, -3, 1.2, -3, 2, 1.06], en: 'The water ran clean again. In Mossbrook, someone lit a stove.', th: 'สายน้ำกลับมาใสสะอาด ที่มอสบรูค มีใครบางคนจุดเตาไฟ' },
  { img: 'tree', air: 'petals', pan: [0, -2, 1.04, 0, 2, 1.24], en: 'Wren stayed to keep the beacons. This time, no one will let them go out.', th: 'เร็นอยู่ต่อเพื่อเฝ้าประภาคาร ครั้งนี้จะไม่มีใครปล่อยให้มันดับอีก' },
];
const HOLD = 7.5; // s before a plate turns by itself

export class Story {
  active = false;
  private el = document.getElementById('story')!;
  private plates = [...this.el.querySelectorAll<HTMLElement>('.plate')];
  private p = this.el.querySelector('p')!; private go = this.el.querySelector<HTMLElement>('.go')!;
  private list: Plate[] = []; private i = 0; private t = 0; private done: () => void = () => {};
  private timer = 0;
  private cv = this.el.querySelector('canvas')!; private g = this.cv.getContext('2d')!;
  private bits = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), z: 0.25 + Math.random() ** 2 * 0.75, p: Math.random() * 6.28 }));

  constructor() {
    this.el.addEventListener('click', () => this.next());
    // Fetch the plates while the title is up, so the first one doesn't pop in.
    window.setTimeout(() => { for (const n of new Set([...OPENING, ...ENDING].map((q) => q.img))) new Image().src = this.url(n); }, 2500);
  }
  private url(n: string) { return `${import.meta.env.BASE_URL}story/${n}.webp`; }

  play(list: Plate[], done: () => void) {
    this.list = list; this.done = done; this.i = -1; this.active = true;
    for (const q of this.plates) q.classList.remove('on');
    this.go.textContent = `Space: ${tr('Continue')}   Esc: ${tr('Skip')}`;
    this.el.classList.remove('hidden');
    this.next();
  }
  next() {
    if (!this.active) return;
    if (++this.i >= this.list.length) { this.finish(); return; }
    const q = this.list[this.i], on = this.plates[this.i % 2], off = this.plates[(this.i + 1) % 2];
    off.classList.remove('on'); on.classList.remove('on'); void on.offsetWidth;
    on.style.backgroundImage = `url("${this.url(q.img)}")`; on.classList.add('on');
    { const [x0, y0, s0, x1, y1, s1] = q.pan, still = matchMedia('(prefers-reduced-motion: reduce)').matches; for (const a of on.getAnimations()) if (!(a instanceof CSSTransition)) a.cancel(); on.style.zIndex = '1'; off.style.zIndex = '0';
      on.animate([{ transform: `scale(${s0}) translate(${x0}%, ${y0}%)` }, { transform: `scale(${s1}) translate(${x1}%, ${y1}%)` }], { duration: still ? 1 : (HOLD + 4) * 1000, easing: 'cubic-bezier(.25,.1,.4,1)', fill: 'both' }); }
    this.p.classList.remove('on');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.p.textContent = q[getLang()]; this.p.classList.add('on'); }, this.i ? 500 : 900);
    this.t = 0;
  }
  key(code: string) { if (code === 'Escape') this.finish(); else if (code === 'Space' || code === 'Enter' || code === 'KeyE') this.next(); }
  tick(dt: number) { if (!this.active) return; this.drawAir(dt); if ((this.t += dt) > HOLD) this.next(); }

  /** Ash, pollen, petals or spray between the viewer and the picture; nearer specks are larger, softer and faster. */
  private drawAir(dt: number) {
    const c = this.cv, g = this.g, w = innerWidth, h = innerHeight, air = this.list[Math.max(0, this.i)]?.air ?? 'motes';
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.clearRect(0, 0, w, h);
    const [vx, vy, col, size] = ({ motes: [0.012, -0.018, '255,226,160', 2.6], ash: [0.05, 0.035, '196,184,206', 3], petals: [0.06, 0.05, '236,206,150', 5], spray: [-0.05, 0.02, '224,246,255', 4] } as const)[air];
    for (const b of this.bits) {
      b.p += dt * (0.8 + b.z);
      b.x = (b.x + (vx * b.z + Math.sin(b.p) * 0.012) * dt + 1) % 1; b.y = (b.y + (vy * b.z + Math.cos(b.p * 0.7) * 0.008) * dt + 1) % 1;
      const r = size * (0.5 + b.z * b.z * 2.2), a = (0.16 + 0.5 * (1 - b.z)) * (0.55 + 0.45 * Math.sin(b.p * 1.7));
      g.fillStyle = `rgba(${col},${a})`; g.beginPath();
      if (air === 'petals') g.ellipse(b.x * w, b.y * h, r * 1.7, r * Math.abs(Math.cos(b.p)) * 0.8 + 0.4, b.p * 0.6, 0, 7); else g.arc(b.x * w, b.y * h, r, 0, 7);
      g.fill();
    }
  }
  private finish() { if (!this.active) return; this.active = false; clearTimeout(this.timer); this.p.classList.remove('on'); this.el.classList.add('hidden'); const d = this.done; this.done = () => {}; d(); }
}
