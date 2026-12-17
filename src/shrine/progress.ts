import './progress.css';
import { addText, getLang, onLang, tr } from './i18n';

/*
 * Wren's level, the achievement badges, and the save file.
 *  - Level belongs to a journey: it starts over with New Game and travels in the save.
 *  - Badges (and the lifetime counters behind them) belong to the player and survive New Game.
 */

export const LEVEL = { max: 15, might: 0.06, heartEvery: 4, first: 30, step: 20 };
export const XP = { slime: 6, wisp: 8, zone: 7, boss: 60, core: 100, beacon: 50, seal: 25, city: 60, chest: 12, camp: 20, region: 8 };
const need = (level: number) => LEVEL.first + LEVEL.step * (level - 1);

/** Everything a journey needs to be picked up again. */
export interface Save {
  v: 1; at: number; time: number; kills: number; level: number; xp: number;
  x: number; z: number; facing: number; maxHearts: number; ult: number;
  shards: number; tonics: number; ember: number; owned: string[];
  beacons: string[]; vines: number; plate: boolean; bosses: boolean[]; land: string;
  stones: boolean[]; views: boolean[]; visited: string[]; revealed: string[];
  camps: boolean[]; chests: boolean[]; cities: Record<string, { seals: boolean[]; read: boolean[]; seen: boolean; mapped: boolean; guarded?: boolean }>;
  caveSeed: boolean; knowsVillage: boolean;
  /** The Core is slain: only Hollowroot is left. */
  coreDown?: boolean;
}

const SAVE_KEY = 'seed-journey', BADGE_KEY = 'seed-badges';
const read = <T>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; } };
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };

type Stat = 'kills' | 'parries' | 'chests' | 'camps' | 'regions' | 'cities' | 'land' | 'level' | 'guardians';
interface Badge { id: string; name: string; text: string; tier: 1 | 2 | 3; icon: string; stat?: Stat; goal?: number }

const I = {
  beacon: 'M12 3l3 5-3 5-3-5zM8 21l1.500-6h5L16 21zM6 21h12M4 7l2 1M20 7l-2 1M3.500 12H6M18 12h2.500',
  tree: 'M12 21v-8M12 16l3-2.500M12 3.500c4.500 0 7 2.700 7 5.500s-2.500 4.500-7 4.500S5 11.800 5 9s2.500-5.500 7-5.500zM8.500 21h7',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 7.500V12l3 2M9.500 2h5',
  skull: 'M6 13.500A7 7 0 1 1 18 13.500V16h-3v3H9v-3H6zM9.300 10.500v1.500M14.700 10.500v1.500M12 13v1.500',
  crown: 'M4 18h16M4.500 15 3.500 7l5 3.500L12 4.500l3.500 6 5-3.500-1 8z',
  sword: 'M20 4 9.300 14.700M20 4l-4.400.7L6.900 13.400M20 4l-.7 4.400-8.700 8.700M5.300 12.300l6.400 6.400M8 15.900 4.200 19.800',
  shield: 'M12 3.300 5.300 5.900v5.500c0 4.400 2.800 7.500 6.700 9.300 3.900-1.800 6.700-4.900 6.700-9.300V5.900zM9 11.500l2.200 2.200L15.200 9.500',
  burst: 'M12 2.300 14.300 7v8.200H9.700V7zM7.300 15.200h9.400M12 15.200v6M4 5.500l2.600 2.200M20 5.500l-2.600 2.200M3 11h3.300M17.700 11H21',
  leaf: 'M5 19C5 10 10 5 20 4c0 10-5 15-13 14M5 20c2-5 5-8 9-10',
  chest: 'M4 11V8.500A3.500 3.500 0 0 1 7.500 5h9A3.500 3.500 0 0 1 20 8.500V11M4 11h16v8H4zM10.500 11v3h3v-3',
  camp: 'M12 4 3.500 19.500h17zM12 4l-1.500-1.500M12 4l1.500-1.500M12 12l-3.500 7.500M12 12l3.500 7.500',
  compass: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM15.500 8.500l-2 5-5 2 2-5z',
  city: 'M4 20V10l4-3v13M8 20V4.500L13 3v17M13 9l7 2.500V20M3 20h18M10.500 8v1M10.500 12v1M16.500 14v1',
  trade: 'M12 2.800 17.500 10 12 21.200 6.500 10zM6.500 10h11M12 2.800 9.700 10 12 21.200M12 2.800l2.300 7.200L12 21.200',
  heart: 'M12 20C5 15 3.500 11.500 3.500 8.800A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8.500 1.800C20.500 11.500 19 15 12 20z',
  star: 'M12 3l2.600 5.800 6.400.7-4.800 4.200 1.400 6.300-5.600-3.300L6.400 20l1.400-6.300L3 9.500l6.400-.7z',
};

const BADGES: Badge[] = [
  { id: 'light1', name: 'First Light', text: 'Awaken an Ancient Beacon', tier: 1, icon: I.beacon },
  { id: 'light3', name: 'Three Lights', text: 'Awaken all 3 Ancient Beacons', tier: 2, icon: I.beacon },
  { id: 'dawn', name: 'A New Dawn', text: 'Destroy the Blight Core and heal the Ancient Tree', tier: 3, icon: I.tree },
  { id: 'swift', name: 'Swift as Spring', text: 'Finish a journey within 25 minutes', tier: 3, icon: I.clock },
  { id: 'giant', name: 'Giantfall', text: 'Defeat a guardian', tier: 1, icon: I.skull },
  { id: 'giants', name: 'Guardianbreaker', text: 'Defeat all 3 guardians in one journey', tier: 2, icon: I.crown, stat: 'guardians', goal: 3 },
  { id: 'clean', name: 'Untouched', text: 'Defeat a guardian without being hit', tier: 3, icon: I.crown },
  { id: 'kill25', name: 'Blightcutter', text: 'Defeat 25 enemies', tier: 1, icon: I.sword, stat: 'kills', goal: 25 },
  { id: 'kill150', name: 'Bane of the Blight', text: 'Defeat 150 enemies', tier: 3, icon: I.sword, stat: 'kills', goal: 150 },
  { id: 'parry1', name: 'Perfect Timing', text: 'Parry an attack', tier: 1, icon: I.shield },
  { id: 'parry15', name: 'Unshaken', text: 'Parry 15 attacks', tier: 2, icon: I.shield, stat: 'parries', goal: 15 },
  { id: 'ult', name: 'Judgment', text: 'Unleash Verdant Judgment', tier: 1, icon: I.burst },
  { id: 'land20', name: 'Green Again', text: 'Restore 20% of the land', tier: 1, icon: I.leaf, stat: 'land', goal: 20 },
  { id: 'land50', name: 'Gardener of the Reach', text: 'Restore 50% of the land', tier: 3, icon: I.leaf, stat: 'land', goal: 50 },
  { id: 'chest5', name: 'Treasure Seeker', text: 'Open 5 chests', tier: 2, icon: I.chest, stat: 'chests', goal: 5 },
  { id: 'camp3', name: 'Campbreaker', text: 'Clear 3 Blight camps', tier: 2, icon: I.camp, stat: 'camps', goal: 3 },
  { id: 'roam', name: 'Wanderer', text: 'Visit 8 regions in one journey', tier: 2, icon: I.compass, stat: 'regions', goal: 8 },
  { id: 'city1', name: 'Hope Returns', text: 'Save a fallen city', tier: 2, icon: I.city },
  { id: 'city4', name: 'Four Hearts', text: 'Save all 4 cities in one journey', tier: 3, icon: I.city, stat: 'cities', goal: 4 },
  { id: 'forge', name: 'Forgebreaker', text: 'Defeat the Cinder Colossus', tier: 3, icon: I.skull },
  { id: 'rime', name: 'Winter\'s End', text: 'Defeat the Rime Queen', tier: 3, icon: I.crown },
  { id: 'scrap', name: 'Old Debts', text: 'Defeat the Scrap Titan', tier: 3, icon: I.skull },
  { id: 'trade', name: 'Fair Trade', text: 'Buy something from Oren', tier: 1, icon: I.trade },
  { id: 'seed', name: 'Heart of the Cave', text: 'Find the heart seed in the cave', tier: 2, icon: I.heart },
  { id: 'lv5', name: 'Seasoned', text: 'Reach level 5', tier: 1, icon: I.star, stat: 'level', goal: 5 },
  { id: 'lv10', name: 'Guardian of the Grove', text: 'Reach level 10', tier: 3, icon: I.star, stat: 'level', goal: 10 },
];

addText({
  Continue: ['Continue', 'เล่นต่อ'], Badges: ['Badges', 'เหรียญตรา'], 'New journey': ['New journey', 'เริ่มใหม่'],
  'Erase this journey? Press again': ['Erase this journey? Press again', 'ลบความคืบหน้าเดิม? กดอีกครั้ง'],
  'Level #': ['Level #', 'เลเวล #'], 'Badge earned': ['Badge earned', 'ได้รับเหรียญตรา'], 'Highest level': ['Highest level', 'เลเวลสูงสุด'],
  'Attack up': ['Attack +6%', 'พลังโจมตี +6%'], 'Attack and heart up': ['Attack +6%, one more heart', 'พลังโจมตี +6% และหัวใจเพิ่ม 1 ดวง'],
  'Progress saved': ['Progress saved', 'บันทึกแล้ว'], 'The Reach remembers you': ['The Reach remembers you', 'ดินแดนนี้ยังจำเจ้าได้'],
  'Badges stay with you, even in a new journey.': ['Badges stay with you, even in a new journey.', 'เหรียญตราจะอยู่กับคุณตลอด แม้เริ่มเกมใหม่'],
  'First Light': ['First Light', 'แสงแรก'], 'Awaken an Ancient Beacon': ['Awaken an Ancient Beacon', 'ปลุกประภาคารโบราณ 1 แห่ง'],
  'Three Lights': ['Three Lights', 'สามแสง'], 'Awaken all 3 Ancient Beacons': ['Awaken all 3 Ancient Beacons', 'ปลุกประภาคารโบราณครบ 3 แห่ง'],
  'A New Dawn': ['A New Dawn', 'รุ่งอรุณใหม่'], 'Destroy the Blight Core and heal the Ancient Tree': ['Destroy the Blight Core and heal the Ancient Tree', 'ทำลายแกนคำสาปและเยียวยาต้นไม้โบราณ'],
  'Swift as Spring': ['Swift as Spring', 'ไวดั่งฤดูใบไม้ผลิ'], 'Finish a journey within # minutes': ['Finish a journey within # minutes', 'จบการเดินทางภายใน # นาที'],
  Giantfall: ['Giantfall', 'ล้มยักษ์'], 'Defeat a guardian': ['Defeat a guardian', 'ปราบผู้พิทักษ์ 1 ตน'],
  Guardianbreaker: ['Guardianbreaker', 'ผู้พิชิตผู้พิทักษ์'], 'Defeat all # guardians in one journey': ['Defeat all # guardians in one journey', 'ปราบผู้พิทักษ์ครบ # ตนในการเดินทางเดียว'],
  Untouched: ['Untouched', 'ไร้รอยแผล'], 'Defeat a guardian without being hit': ['Defeat a guardian without being hit', 'ปราบผู้พิทักษ์โดยไม่โดนโจมตีเลย'],
  Blightcutter: ['Blightcutter', 'ผู้ฟันคำสาป'], 'Bane of the Blight': ['Bane of the Blight', 'หายนะแห่งคำสาป'], 'Defeat # enemies': ['Defeat # enemies', 'ปราบศัตรู # ตัว'],
  'Perfect Timing': ['Perfect Timing', 'จังหวะสมบูรณ์'], 'Parry an attack': ['Parry an attack', 'ปัดป้องการโจมตีสำเร็จ'],
  Unshaken: ['Unshaken', 'ไม่หวั่นไหว'], 'Parry # attacks': ['Parry # attacks', 'ปัดป้องสำเร็จ # ครั้ง'],
  Judgment: ['Judgment', 'คำพิพากษา'], 'Unleash Verdant Judgment': ['Unleash Verdant Judgment', 'ใช้ท่าไม้ตาย Verdant Judgment'],
  'Green Again': ['Green Again', 'เขียวอีกครั้ง'], 'Gardener of the Reach': ['Gardener of the Reach', 'คนสวนแห่งดินแดน'], 'Restore #% of the land': ['Restore #% of the land', 'ฟื้นคืนแผ่นดิน #%'],
  'Treasure Seeker': ['Treasure Seeker', 'นักล่าสมบัติ'], 'Open # chests': ['Open # chests', 'เปิดหีบ # ใบ'],
  Campbreaker: ['Campbreaker', 'ผู้ทลายค่าย'], 'Clear # Blight camps': ['Clear # Blight camps', 'กวาดล้างค่ายคำสาป # แห่ง'],
  Wanderer: ['Wanderer', 'นักพเนจร'], 'Visit # regions in one journey': ['Visit # regions in one journey', 'เยือน # ดินแดนในการเดินทางเดียว'],
  'Hope Returns': ['Hope Returns', 'ความหวังคืนมา'], 'Save a fallen city': ['Save a fallen city', 'กอบกู้เมืองที่ล่มสลาย 1 แห่ง'],
  'Four Hearts': ['Four Hearts', 'สี่ดวงใจ'], 'Save all # cities in one journey': ['Save all # cities in one journey', 'กอบกู้ครบ # เมืองในการเดินทางเดียว'],
  Forgebreaker: ['Forgebreaker', 'ผู้พิชิตเตาหลอม'], 'Defeat the Cinder Colossus': ['Defeat the Cinder Colossus', 'ปราบยักษ์ศิลาเพลิง'],
  'Cinder Colossus': ['Cinder Colossus', 'ยักษ์ศิลาเพลิง'], 'Keeper of the Great Forge': ['Keeper of the great forge', 'ผู้เฝ้าเตาหลอมใหญ่'],
  'Cinder Colossus falls!': ['Cinder Colossus defeated', 'ปราบยักษ์ศิลาเพลิงแล้ว'], 'Parry! Cinder Colossus reels!': ['', ''],
  'Defeat the Cinder Colossus at the great forge': ['The Cinder Colossus has woken. Defeat it at the great forge', 'ยักษ์ศิลาเพลิงตื่นแล้ว ไปปราบมันที่เตาหลอมใหญ่'],
  'All three furnaces burn. Something stirs at the great forge...': ['All three furnaces burn. Something stirs at the great forge...', 'เตาหลอมทั้งสามลุกโชน มีบางสิ่งขยับที่เตาหลอมใหญ่...'],
  'The Colossus splits open! Fire falls from the crater!': ['The Colossus splits open! Fire falls from the crater!', 'ร่างยักษ์ปริแตก! ไฟร่วงลงมาจากปล่องภูเขาไฟ!'],
  "Winter's End": ["Winter's End", 'สิ้นเหมันต์'], 'Defeat the Rime Queen': ['Defeat the Rime Queen', 'ปราบราชินีน้ำแข็ง'],
  'Rime Queen': ['Rime Queen', 'ราชินีน้ำแข็ง'], 'She Who Kept the Day': ['She who kept the day', 'ผู้แช่แข็งวันสุดท้ายไว้'],
  'Rime Queen falls!': ['Rime Queen defeated', 'ปราบราชินีน้ำแข็งแล้ว'], 'Parry! Rime Queen reels!': ['', ''],
  'Defeat the Rime Queen in the crystal hall': ['The Rime Queen has woken. Defeat her in the crystal hall', 'ราชินีน้ำแข็งตื่นแล้ว ไปปราบนางที่โถงผลึก'],
  'All three hearths burn. In the crystal hall, the ice begins to crack...': ['All three hearths burn. In the crystal hall, the ice begins to crack...', 'เตาไฟทั้งสามลุกโชน น้ำแข็งในโถงผลึกเริ่มปริแตก...'],
  'The Queen drops her mask of calm. Watch your back!': ['The Queen drops her mask of calm. Watch your back!', 'ราชินีเผยความเกรี้ยวกราด ระวังข้างหลัง!'],
  'Old Debts': ['Old Debts', 'หนี้เก่าของเมือง'], 'Defeat the Scrap Titan': ['Defeat the Scrap Titan', 'ปราบยักษ์เศษเหล็ก'],
  'Scrap Titan': ['Scrap Titan', 'ยักษ์เศษเหล็ก'], 'All They Left Behind': ['All they left behind', 'ทุกสิ่งที่ผู้คนทิ้งไว้'],
  'Scrap Titan falls!': ['Scrap Titan defeated', 'ปราบยักษ์เศษเหล็กแล้ว'], 'Parry! Scrap Titan reels!': ['', ''],
  'Defeat the Scrap Titan in the plaza': ['The Scrap Titan has woken. Defeat it in the plaza', 'ยักษ์เศษเหล็กตื่นแล้ว ไปปราบมันที่ลานกลางเมือง'],
  'The last nest bursts. In the plaza, the wreckage starts to move...': ['The last nest bursts. In the plaza, the wreckage starts to move...', 'รังสุดท้ายแตกแล้ว ซากเหล็กที่ลานกลางเมืองเริ่มขยับ...'],
  'Its chest tears open. Strike the heart!': ['Its chest tears open. Strike the heart!', 'อกของมันฉีกออก โจมตีที่หัวใจ!'],
  Hollowroot: ['Hollowroot', 'ฮอลโลว์รูท'], 'The Tree That Forgot the Sun': ['The tree that forgot the sun', 'ต้นไม้ที่ลืมแสงตะวัน'],
  'The Core does not die. It runs home.': ['The Core does not die. It runs home.', 'แกนมลทินยังไม่ตาย มันไหลกลับรัง'],
  'The oldest thing in the Reach wakes wrong.': ['The oldest thing in the Reach wakes wrong.', 'สิ่งเก่าแก่ที่สุดในแดนนี้ ตื่นขึ้นมาอย่างผิดเพี้ยน'],
  'Under the rot, the wood was still listening.': ['Under the rot, the wood was still listening.', 'ใต้ความเน่าเปื่อย เนื้อไม้ยังคงรับฟัง'], 'It remembers the sun.': ['It remembers the sun.', 'มันจำแสงตะวันได้แล้ว'],
  'Cut the roots that hold it up (# left)': ['Cut the roots that hold it up (# left)', 'ตัดรากที่ค้ำร่างมันไว้ (เหลือ #)'], 'Its heart is bare. Strike!': ['Its heart is bare. Strike!', 'หัวใจเผยออกมาแล้ว โจมตี!'], 'Survive Hollowroot': ['Survive Hollowroot', 'เอาตัวรอดจากฮอลโลว์รูท'],
  'Jump the arm!': ['Jump the arm!', 'กระโดดข้ามแขน!'], 'It falls! Strike the heart!': ['It falls! Strike the heart!', 'มันล้มแล้ว! โจมตีที่หัวใจ!'],
  'Hollowroot wakes in a rage!': ['Hollowroot wakes in a rage!', 'ฮอลโลว์รูทตื่นขึ้นด้วยความเกรี้ยวกราด!'], 'Hollowroot wakes. Cut the roots again!': ['Hollowroot wakes. Cut the roots again!', 'ฮอลโลว์รูทตื่นแล้ว ตัดรากอีกครั้ง!'],
  'Cut the roots. Bring it down!': ['Cut the roots. Bring it down!', 'ตัดรากให้หมด แล้วโค่นมันลง!'],
  'Fair Trade': ['Fair Trade', 'ค้าขายเป็นธรรม'], 'Buy something from Oren': ['Buy something from Oren', 'ซื้อของจากโอเรน'],
  'Heart of the Cave': ['Heart of the Cave', 'หัวใจแห่งถ้ำ'], 'Find the heart seed in the cave': ['Find the heart seed in the cave', 'ค้นพบเมล็ดหัวใจในถ้ำ'],
  Seasoned: ['Seasoned', 'ช่ำชอง'], 'Guardian of the Grove': ['Guardian of the Grove', 'ผู้พิทักษ์พงไพร'], 'Reach level #': ['Reach level #', 'ไปถึงเลเวล #'],
});
// Lines whose number is spelled in the badge text are looked up with '#'.
addText({ 'Awaken all # Ancient Beacons': ['Awaken all # Ancient Beacons', 'ปลุกประภาคารโบราณครบ # แห่ง'] });

const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
function medal(b: Badge) {
  const m = el('div', `medal t${b.tier}`);
  m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${b.icon}"/></svg>`; // icon paths are the constants above
  return m;
}

export class Progress {
  level = 1; xp = 0;
  /** Lifetime record: when each badge was earned, and the best value of each counter. */
  private book: { got: Record<string, number>; stats: Partial<Record<Stat, number>> } = { got: {}, stats: {}, ...read<object>(BADGE_KEY) };
  private queue: (() => void)[] = []; private showing = false; private landAt = 0;
  /** Called when a level is gained; `heart` when it also brings a heart. */
  onLevel: (level: number, heart: boolean) => void = () => {};
  onBadge: () => void = () => {};

  constructor() { onLang(() => { if (this.isOpen) this.open(); }); this.draw(); $('bdClose').addEventListener('click', () => this.close()); }

  // ---- level ----
  get might() { return 1 + LEVEL.might * (this.level - 1); }
  start(level = 1, xp = 0) { this.level = level; this.xp = xp; this.draw(); }
  gain(n: number) {
    if (this.level >= LEVEL.max) return;
    this.xp += n;
    while (this.level < LEVEL.max && this.xp >= need(this.level)) {
      this.xp -= need(this.level); this.level++;
      const heart = this.level % LEVEL.heartEvery === 0, lv = this.level;
      this.onLevel(lv, heart);
      this.toast(() => { const s = el('div', 'medal t2 lv', `${lv}`); return [s, tr(`Level ${lv}`), tr(heart ? 'Attack and heart up' : 'Attack up')]; });
      this.best('level', lv);
    }
    if (this.level >= LEVEL.max) this.xp = 0;
    this.draw();
  }
  private draw() {
    $('lvNum').textContent = `${this.level}`;
    $('lvl').style.setProperty('--xp', this.level >= LEVEL.max ? '1' : (this.xp / need(this.level)).toFixed(3));
  }

  // ---- badges ----
  has(id: string) { return !!this.book.got[id]; }
  earn(id: string) {
    const b = BADGES.find((q) => q.id === id);
    if (!b || this.has(id)) return;
    this.book.got[id] = Date.now(); this.keep();
    this.toast(() => { this.onBadge(); return [medal(b), tr('Badge earned'), tr(b.name)]; });
  }
  /** Adds to a lifetime counter. */
  add(s: Stat, n = 1) { this.mark(s, (this.book.stats[s] ?? 0) + n); }
  /** Raises a counter that records the best journey so far. */
  best(s: Stat, v: number) { if (v > (this.book.stats[s] ?? 0)) this.mark(s, v); }
  private mark(s: Stat, v: number) {
    this.book.stats[s] = v; this.keep();
    for (const b of BADGES) if (b.stat === s && v >= b.goal!) this.earn(b.id);
  }
  /** Land restored, in whole percent; cheap enough to call every frame. */
  land(pct: number) { if (pct > this.landAt) { this.landAt = pct; this.best('land', pct); } }
  private keep() { write(BADGE_KEY, this.book); }

  /** One card at a time, top right; the next waits its turn. */
  private toast(make: () => [HTMLElement, string, string]) {
    this.queue.push(() => {
      const [pic, small, big] = make(), box = $('toast'), words = el('div');
      words.append(el('small', '', small), el('b', '', big));
      box.replaceChildren(pic, words); box.classList.add('show');
      window.setTimeout(() => box.classList.remove('show'), 2900);
      window.setTimeout(() => { this.showing = false; this.next(); }, 3300);
    });
    this.next();
  }
  private next() { if (this.showing) return; const f = this.queue.shift(); if (f) { this.showing = true; f(); } }

  // ---- badge screen ----
  get isOpen() { return !$('badges').classList.contains('hidden'); }
  close() { $('badges').classList.add('hidden'); }
  key(code: string) {
    if (['Escape', 'Enter', 'Space', 'KeyB'].includes(code)) this.close();
    else if (code === 'ArrowDown' || code === 'KeyS') $('bdList').scrollBy({ top: 160, behavior: 'smooth' });
    else if (code === 'ArrowUp' || code === 'KeyW') $('bdList').scrollBy({ top: -160, behavior: 'smooth' });
  }
  open() {
    const got = BADGES.filter((b) => this.has(b.id)).length;
    $('bdCount').textContent = `${got} / ${BADGES.length}`;
    $('bdBar').style.width = `${(got / BADGES.length) * 100}%`;
    $('bdLevel').textContent = `${tr('Highest level')} ${Math.max(this.level, this.book.stats.level ?? 1)}`;
    $('bdList').replaceChildren(...[...BADGES].sort((a, b) => +this.has(b.id) - +this.has(a.id)).map((b) => {
      const on = this.has(b.id), li = el('li', on ? 'got' : ''), words = el('div');
      words.append(el('b', '', tr(b.name)), el('p', '', tr(b.text)));
      if (on) words.append(el('small', '', new Date(this.book.got[b.id]).toLocaleDateString(getLang() === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })));
      else if (b.goal) {
        const v = Math.min(b.goal, this.book.stats[b.stat!] ?? 0), bar = el('i'), fill = el('u');
        fill.style.width = `${(v / b.goal) * 100}%`; bar.append(fill);
        const row = el('small', 'goal'); row.append(bar, `${v} / ${b.goal}`); words.append(row);
      }
      li.append(medal(b), words);
      return li;
    }));
    $('badges').classList.remove('hidden');
  }

  // ---- save file ----
  load(): Save | null { const s = read<Save>(SAVE_KEY); return s && s.v === 1 && Array.isArray(s.beacons) ? s : null; }
  store(s: Save) { return write(SAVE_KEY, s); }
  wipe() { try { localStorage.removeItem(SAVE_KEY); } catch { /* storage is off: nothing was kept */ } }
}

/** Booleans as a short string, for the tens of thousands of land tiles. */
export function packBits(n: number, at: (i: number) => boolean) {
  let out = '';
  for (let i = 0; i < n; i += 8) { let b = 0; for (let k = 0; k < 8 && i + k < n; k++) if (at(i + k)) b |= 1 << k; out += String.fromCharCode(b); }
  return btoa(out);
}
export function unpackBits(s: string, each: (i: number) => void) {
  let raw = ''; try { raw = atob(s); } catch { return; }
  for (let i = 0; i < raw.length; i++) { const b = raw.charCodeAt(i); if (b) for (let k = 0; k < 8; k++) if (b & (1 << k)) each(i * 8 + k); }
}
