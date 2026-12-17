// Receives baked light from the running dev server's page and writes public/bake/<place>.webp.
// Use: node tools/save-bake.mjs, then in the game's console: await bakeLight('old') (or mere, fire, ice, village).
import http from 'node:http';
import fs from 'node:fs';
fs.mkdirSync('public/bake', { recursive: true });
http.createServer((q, r) => {
  r.setHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
  const name = q.url.slice(1);
  if (q.method !== 'POST' || !['old', 'mere', 'fire', 'ice', 'village'].includes(name)) return r.end();
  const parts = [];
  q.on('data', (c) => parts.push(c));
  q.on('end', () => { fs.writeFileSync(`public/bake/${name}.webp`, Buffer.concat(parts)); r.end('ok'); });
}).listen(5199, '127.0.0.1');
