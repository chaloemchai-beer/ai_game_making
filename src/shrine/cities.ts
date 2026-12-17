/** The four cities that stand round the Ancient Tree, one to each corner of the land. Each lives in a scene of its own,
 *  reached through a portal in the open world; from the open world only its skyline shows, far beyond the forest. */
export type CityId = 'old' | 'mere' | 'fire' | 'ice';
export type Seal = 'nest' | 'bell' | 'furnace' | 'hearth';

export interface City {
  id: CityId; name: string; sub: string;
  /** Portal in the open world (plan units) and the way it faces; `far`: where the skyline stands. */
  door: { x: number; z: number; face: number }; far: { x: number; z: number };
  /** Portal light: deep, bright, and the rim's glow. */
  light: [number, number, number];
  /** A guardian that wakes with the last seal: what the goal line says, and the moment it stirs. */
  keeper?: { goal: string; wakes: string };
  /** What must be done three times, and how the game speaks of it. */
  seal: Seal; goal: string; prompt: string; guarded: string; step: string;
  /** What waits at the heart: scene line, banner, then who speaks and what they say. */
  line: string; won: string; voice: string; says: string;
  /** 0..1 gloom while the Blight still holds it. */
  dread: number;
  /** Keepsakes of the people who lived here. */
  lore: { name: string; text: string }[];
}

export const CITIES: Record<CityId, City> = {
  old: {
    id: 'old', name: 'The Old City', sub: 'What the world built before', door: { x: -20, z: 25, face: 1.5 }, far: { x: -118, z: 118 },
    keeper: { goal: 'Defeat the Scrap Titan in the plaza', wakes: 'The last nest bursts. In the plaza, the wreckage starts to move...' },
    light: [0x241a3a, 0xd08a3a, 0xffc98a], seal: 'nest', dread: 0.85,
    goal: 'Old City: burn out the nests #/3', prompt: '', guarded: '', step: 'Nest destroyed (#/3)',
    line: 'The towers remember the sun.', won: 'Sunstone found! Max HP up', voice: 'Sunstone',
    says: 'A warm stone from the old world. The people here built towers of grey stone and iron carts... and the Blight grew from what they left behind.',
    lore: [
      { name: 'Old Radio', text: 'A cracked radio. A voice still loops, thin and far: "...the green belt is failing... stay indoors..."' },
      { name: 'Tin Robot', text: 'A child\'s wind-up robot. Someone scratched a name on its back and a little tree beside it.' },
      { name: 'Faded Photo', text: 'A photo of a crowded street lined with young trees. On the back: "Planting day. Every street, every year."' },
    ],
  },
  mere: {
    id: 'mere', name: 'Mirrormere', sub: 'The city that learned to breathe water', door: { x: 34.8, z: 21, face: Math.PI }, far: { x: 118, z: 118 },
    light: [0x06303c, 0x3fc4d8, 0xc8fbff], seal: 'bell', dread: 0.3,
    goal: 'Mirrormere: ring the Tide Bells #/3', prompt: 'Press E to ring the Tide Bell', guarded: 'The Blight has silenced this bell. Clear its guards first', step: 'Tide Bell rung (#/3)',
    line: 'The water remembers.', won: 'The Heart of the Mere awakens! Max HP up', voice: 'Voice in the water',
    says: 'You woke us gently. Take our pearl, and go with the tide. The water will remember your name long after the Blight forgets its own.',
    lore: [
      { name: 'Ferry ledger', text: 'Every family is listed with the day they came down the steps. The last line reads: "Gates open. Let it in."' },
      { name: 'Glass diver', text: 'A child\'s toy: a glass diver in a bottle. Press the cork and he sinks. Let go and he always comes back.' },
      { name: 'Bell-keeper\'s note', text: '"Three bells, one breath. Ring them when the world above is green again, and we will hear."' },
    ],
  },
  fire: {
    id: 'fire', name: 'Cinderhold', sub: 'The forge that would not go cold', door: { x: 34, z: -27, face: -0.7 }, far: { x: 118, z: -118 },
    keeper: { goal: 'Defeat the Cinder Colossus at the great forge', wakes: 'All three furnaces burn. Something stirs at the great forge...' },
    light: [0x3a0a04, 0xff6a1a, 0xffd27a], seal: 'furnace', dread: 0.5,
    goal: 'Cinderhold: relight the furnaces #/3', prompt: 'Press E to relight the furnace', guarded: 'The Blight is feeding on this furnace. Clear its guards first', step: 'Furnace relit (#/3)',
    line: 'The mountain draws breath.', won: 'The Emberheart is yours! Your blade hits 25% harder', voice: 'The Emberheart',
    says: 'They hammered the beacons here, all three. They banked my fire when they left and told it to wait. Your blade is cold, little one. Hold it here.',
    lore: [
      { name: 'Smith\'s tally', text: 'Scratched in the wall: "Beacon the first, forty days. Beacon the second, sixty. Beacon the third, as long as it takes."' },
      { name: 'Broken hammer', text: 'The head is worn to the shape of a hand. Someone went on using it after the handle broke.' },
      { name: 'Apprentice\'s letter', text: '"Mother, the mountain is warm even in snow. They say the ice city trades us frost for fire. I have never seen snow."' },
    ],
  },
  ice: {
    id: 'ice', name: 'Rimeholt', sub: 'Where the last winter is kept', door: { x: -38, z: -34, face: 0.7 }, far: { x: -118, z: -118 },
    keeper: { goal: 'Defeat the Rime Queen in the crystal hall', wakes: 'All three hearths burn. In the crystal hall, the ice begins to crack...' },
    light: [0x0a2048, 0x7cc6ff, 0xf0fbff], seal: 'hearth', dread: 0.4,
    goal: 'Rimeholt: kindle the hearths #/3', prompt: 'Press E to kindle the hearth', guarded: 'The Blight has smothered this hearth. Clear its guards first', step: 'Hearth kindled (#/3)',
    line: 'Under the ice, a light turns over in its sleep.', won: 'The Frostheart is yours! Verdant Judgment charges 60% faster', voice: 'The Frostheart',
    says: 'We froze one day so it could not be taken: the last good one. You have let it run on. Keep the stillness. It will sharpen you.',
    lore: [
      { name: 'Frozen music box', text: 'The cylinder is locked in ice. Three notes have been played. The fourth has been waiting three hundred years.' },
      { name: 'Warden\'s log', text: '"Day 1 of the long winter. Nobody is afraid. Day 2 of the long winter." The rest of the pages are blank.' },
      { name: 'Red scarf', text: 'Knitted too long, for someone who was still growing. It is stiff with frost and as bright as the day it was made.' },
    ],
  },
};
export const CITY_LIST = Object.values(CITIES);

/** What Wren has done in each city; it outlives the scene. */
export class CityState {
  /** `keeper`: the city has a guardian, which must fall after the last seal. */
  constructor(private keeper = false) { this.guarded = keeper; }
  /** The guardian still stands. */
  guarded: boolean;
  seals = [false, false, false]; read = [false, false, false]; seen = false;
  /** She has touched the city's pillar, so its map is open to her. */
  mapped = false;
  get done() { return this.seals.filter(Boolean).length; }
  get saved() { return this.done === 3 && !this.guarded; }
  reset() { this.guarded = this.keeper; this.seals.fill(false); this.read.fill(false); this.seen = this.mapped = false; }
}
