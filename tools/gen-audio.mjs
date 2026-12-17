// Generates the game's audio with ElevenLabs. Dev tool only: the key stays in .env and never reaches the build.
// Usage: node tools/gen-audio.mjs <path to .env> [name ...]   (no names = every file that is still missing)
import fs from 'node:fs';

const MUSIC = {
  explore: [90, 'Instrumental fantasy adventure exploration theme for an ancient overgrown forest. Gentle solo wooden flute and harp melody over warm strings, soft hand percussion, light kalimba. Hopeful, curious, a little melancholic. D minor, 80 bpm. Even dynamics throughout, no big intro, no final ending, suitable for looping.'],
  boss: [80, 'Instrumental epic boss battle music for a dark fantasy action game. Driving taiko drums and low string ostinato, bold brass stabs, wordless choir swells, urgent wooden flute motif. D minor, 140 bpm. Full energy from the first second, constant intensity, no slow intro, no final ending, suitable for looping.'],
  battle: [45, 'Instrumental light combat music for a forest fantasy action game. Quick frame drums and shakers, plucked strings ostinato, short staccato violins, nimble flute phrases. Tense but adventurous. D minor, 120 bpm. Immediate start, constant energy, no ending, suitable for looping.'],
  title: [45, 'Instrumental title screen music for a fantasy game about healing a dying ancient tree. Slow solo harp and soft piano, distant wordless female choir, airy strings. Tender, mysterious, hopeful. D minor, 66 bpm. Soft start, no big ending, suitable for looping.'],
};

// name: [seconds, prompt, loop, prompt influence]
const SFX = {
  amb_forest: [20, 'Calm deep forest ambience, soft wind in leaves, occasional distant songbirds, faint insects, no music', true],
  amb_blight: [20, 'Ominous cursed dead forest ambience, low unsettling drone, slow airy breath, distant creaking wood, no music', true],
  slash1: [0.6, 'Single fast sword swing whoosh through air, sharp, clean, dry, game sound effect'],
  slash2: [0.6, 'Single quick light blade swipe, airy whoosh with faint steel ring, dry, game sound effect'],
  heavy: [0.9, 'Single heavy powerful greatsword swing, deep whoosh with weight, dry, game sound effect'],
  hit1: [0.5, 'Loud punchy sword slash impact, sharp slice with a thick juicy thud, immediate attack, dry, close-up, game sound effect'],
  hit2: [0.5, 'Single blade strike impact on thick bark and flesh, crunchy thud, dry, game sound effect'],
  kill: [1.0, 'Slimy monster bursts and dissolves into smoke, wet pop then airy hiss, game sound effect'],
  block: [0.6, 'Single heavy blow blocked by a wooden and metal shield, solid thud, dry, game sound effect'],
  parry: [1.0, 'Perfect parry, bright ringing metal clang with a magical shimmer tail, game sound effect'],
  hurt: [0.6, 'Player takes damage, dull body impact with cloth and leather, no voice, dry, game sound effect'],
  roar: [2.5, 'Giant corrupted tree monster roar, deep guttural growl with creaking wood, menacing'],
  wave: [1.2, 'Magical sword energy wave released, bright whoosh of light flying away, fantasy game sound effect'],
  beacon: [3.0, 'Ancient stone beacon awakens, deep resonant hum rising into warm magical chimes and light burst'],
  impact: [2.0, 'Massive magical ground slam explosion, deep boom, rock debris and shimmering energy tail'],
  heal: [1.2, 'Gentle healing magic, soft sparkling chimes rising, warm, fantasy game sound effect'],
  rumble: [2.0, 'Earth rumbling and stone cracking, deep low earthquake, short'],
  win: [5.0, 'Short triumphant fantasy victory fanfare, harp, flute, warm strings and choir'],
  lose: [4.0, 'Short sad fantasy defeat sting, low strings and a lonely fading flute'],
};

const [envPath, ...only] = process.argv.slice(2);
const key = fs.readFileSync(envPath, 'utf8').match(/ELEVENLAB_SDK_API\s*=\s*["']?([^"'\r\n]+)/)[1].trim();
const headers = { 'xi-api-key': key, 'content-type': 'application/json' };
const credits = async () => (await (await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers })).json()).character_count;

let used = await credits();
for (const name of [...Object.keys(MUSIC), ...Object.keys(SFX)]) {
  const out = `public/audio/${name}.mp3`;
  if (only.length ? !only.includes(name) : fs.existsSync(out)) continue;
  const m = MUSIC[name], s = SFX[name];
  const r = m
    ? await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_96', { method: 'POST', headers, body: JSON.stringify({ prompt: m[1], music_length_ms: m[0] * 1000, force_instrumental: true, model_id: 'music_v2' }) })
    : await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_96', { method: 'POST', headers, body: JSON.stringify({ text: s[1], duration_seconds: s[0], loop: !!s[2], prompt_influence: 0.5 }) });
  if (!r.ok) { console.log(name, 'FAILED', r.status, (await r.text()).slice(0, 300)); if (r.status === 401 || r.status === 402) break; continue; }
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  const now = await credits();
  console.log(name, `${Math.round(fs.statSync(out).size / 1024)} KB`, `${now - used} credits`, `total ${now}`);
  used = now;
}
