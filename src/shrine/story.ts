import { getLang, tr } from './i18n';

/** Illustrated story: full-screen plates (painted from the game's own scenes) with a line of text each. */
interface Plate { img: string; en: string; th: string }
export const OPENING: Plate[] = [
  { img: 'tree', en: 'Before there were cities, there was the Tree. Its roots held the ground together, and three beacons kept its light.', th: 'ก่อนจะมีเมือง มีต้นไม้อยู่ต้นหนึ่ง รากของมันยึดแผ่นดินเอาไว้ และประภาคารทั้งสามคอยรักษาแสงของมัน' },
  { img: 'town', en: 'People came. They built in stone and iron, and buried whatever they had no more use for.', th: 'แล้วผู้คนก็มาถึง พวกเขาสร้างด้วยหินและเหล็ก และฝังกลบทุกสิ่งที่หมดประโยชน์' },
  { img: 'blight', en: 'What they buried did not stay buried. It was hungry, and it learned to walk.', th: 'แต่สิ่งที่ถูกฝังไม่ยอมอยู่ใต้ดิน มันหิวโหย และมันเรียนรู้ที่จะเดิน' },
  { img: 'guardian', en: 'The beacons went dark, one after another. Their keepers are still there. They no longer remember what they were keeping.', th: 'ประภาคารดับลงทีละแห่ง ผู้เฝ้าประภาคารยังคงอยู่ที่นั่น แต่พวกเขาจำไม่ได้แล้วว่าเฝ้าอะไรอยู่' },
  { img: 'mere', en: 'Some ran. One city opened its gates to the lake, and let the water have it first.', th: 'บางคนหนีไป มีเมืองหนึ่งเปิดประตูรับทะเลสาบ ยอมให้น้ำกลืนเมืองไปเสียก่อน' },
  { img: 'seed', en: 'The Tree had one seed left. It did not plant it. It gave the seed to a child, and told the child to sleep.', th: 'ต้นไม้เหลือเมล็ดสุดท้ายเพียงเมล็ดเดียว มันไม่ได้หว่านลงดิน มันมอบเมล็ดนั้นให้เด็กคนหนึ่ง แล้วบอกให้หลับไป' },
  { img: 'wake', en: 'Three hundred years later, Wren wakes.', th: 'สามร้อยปีต่อมา เร็นตื่นขึ้น' },
];
export const ENDING: Plate[] = [
  { img: 'bloom', en: 'The Core came apart like wet ash. Under it, the wood was still green.', th: 'แก่นมลทินแตกสลายราวกับเถ้าเปียก และใต้มันลงไป เนื้อไม้ยังคงเขียวอยู่' },
  { img: 'mere', en: 'The water ran clean again. In Mossbrook, someone lit a stove.', th: 'สายน้ำกลับมาใสสะอาด ที่มอสบรูค มีใครบางคนจุดเตาไฟ' },
  { img: 'tree', en: 'Wren stayed to keep the beacons. This time, no one will let them go out.', th: 'เร็นอยู่ต่อเพื่อเฝ้าประภาคาร ครั้งนี้จะไม่มีใครปล่อยให้มันดับอีก' },
];
const HOLD = 7.5; // s before a plate turns by itself

export class Story {
  active = false;
  private el = document.getElementById('story')!;
  private plates = [...this.el.querySelectorAll<HTMLElement>('.plate')];
  private p = this.el.querySelector('p')!; private go = this.el.querySelector<HTMLElement>('.go')!;
  private list: Plate[] = []; private i = 0; private t = 0; private done: () => void = () => {};
  private timer = 0;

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
    on.style.backgroundImage = `url("${this.url(q.img)}")`; on.style.setProperty('--dx', this.i % 2 ? '-1.5%' : '1.5%'); on.classList.add('on');
    this.p.classList.remove('on');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.p.textContent = q[getLang()]; this.p.classList.add('on'); }, this.i ? 500 : 900);
    this.t = 0;
  }
  key(code: string) { if (code === 'Escape') this.finish(); else if (code === 'Space' || code === 'Enter' || code === 'KeyE') this.next(); }
  tick(dt: number) { if (this.active && (this.t += dt) > HOLD) this.next(); }
  private finish() { if (!this.active) return; this.active = false; clearTimeout(this.timer); this.p.classList.remove('on'); this.el.classList.add('hidden'); const d = this.done; this.done = () => {}; d(); }
}
