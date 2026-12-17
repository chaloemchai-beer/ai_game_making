# Seed of Ancient Light

A third-person 3D action-adventure for the browser. You play Wren, a young guardian who purifies a forest swallowed by the Blight.

**Goal:** awaken the 3 Ancient Beacons, then destroy the Blight Core at the Ancient Tree.

## Controls

| Action | Input |
|---|---|
| Move / run | WASD or arrows, hold Shift |
| Look | Mouse (click to capture, Esc releases) |
| Slash (3-hit combo) | Left click |
| Jump | Space |
| Roll | C (hold S to roll back) |
| Shield / parry | Hold right click |
| Sword wave | Hold F to charge, release to fire |
| Glimmerbud friends attack | Q when Bloom is full |
| Lock onto a foe | Tab or middle click (flick the mouse to switch) |
| Interact, or step through a portal | E (or just walk into its light) |
| Map (world, or the city you are in) | M |

## Run locally

```
npm install
npm run dev
```

`npm run build` writes the itch.io build to `dist/` (relative paths, so it can be zipped and uploaded as is).

## Dev Log

### Tech
- Game code: TypeScript, running in the browser.
- Libraries (all in `package.json`): three.js r187 for rendering, Vite for the build, TypeScript, and @gltf-transform/cli for compressing the GLB models. No game engine.
- Music, ambience and most sound effects: generated with ElevenLabs (paid plan). Every prompt is in `tools/gen-audio.mjs`; the files are in `public/audio/`.
- 3D models: generated with Tripo. The models are Wren, Thorn Husk, Blight Heart, Glimmerbud, the slime, the Cinder Colossus (lava golem), the Rime Queen, the Scrap Titan and Hollowroot (the final boss).
- Everything else is generated in code:
  - Terrain, trees, rocks and leaf textures are procedural canvas or noise textures.
  - Baked light for the cities and the village: our own unwrapper writes a second UV set (`src/shrine/lightmap.ts`) and our own baker (`src/shrine/lightbake.ts`, run in the browser during development) renders soft sun, sky occlusion and lamps into `public/bake/`.
  - Shaders: wind, moss and bark detail, blight smoke, sword trail and particle effects.
  - A few sounds (bells, thunder, the Blight drone) are synthesized live with the Web Audio API, which also covers for recorded files until they load.
  - The story illustrations in `public/story/` are painted by our own code in the browser and saved as images. No outside images are used.
- Visual references from other games were used for mood and style only. No assets, art or code from any other game are included.

### How AI was used
All code was written by Claude Code (personal account, several sessions) and directed by prompts from the team. Every session is exported to `ai-logs/`. We reviewed each change in the running game (screenshots and the console), then committed it in small steps.

Main AI-built pieces:
- **Core loop:** movement, the slash combo, roll, shield and parry, the sword wave, and the Glimmerbud companions.
- **World:** an open world of named regions (Verdant Reach, Mossbrook, Mirrormere), the dense forest map, Ancient Beacons and puzzles, the cave and village zones, and open arenas for fights. Four cities stand round the Ancient Tree (the Old City, Mirrormere, Cinderhold, Rimeholt); each loads as its own scene through a portal, so the open world only draws their far skylines.
- **Bosses:** the Thorn Husk miniboss (a back-only weak spot) and the Blight Heart boss (phased attacks). The Tripo models were wired up with procedural animation.
- **Final boss:** the slain slime Core fuses with the Ancient Tree into Hollowroot, a colossus rising from the split ground. Dodge its blows, cut 3 to 4 roots, strike the bared heart, three rounds, then a finishing scene heals the land.
- **City guardians:** the Cinder Colossus (lava pools, fire rain), the Rime Queen (ice lances, a step behind your back) and the Scrap Titan (charges, a magnetic pull, an exposed heart) wake when a city's last seal is undone.
- **Progress:** levels, 26 achievement badges with a badge screen, autosave, and Continue / New Game.
- **Story and UI:** illustrated story scenes and cinematics, a tutorial, settings and pause menus, English and Thai text.
- **Visuals:**
  - More realistic materials: sky environment lighting and weathered stone.
  - Anime-fantasy effects: star-flare hits, shockwave rings, light pillars and a gradient sword trail.
  - The blight smoke barrier.
- **Performance:**
  - InstancedMesh for vegetation, and pooled effects (nothing allocated per frame).
  - Shader program caching.
  - GPU timing measurements before and after each visual change.

### Token efficiency
- One task per prompt, with clear acceptance conditions (for example, "no lag").
- Large files are read by section, and mechanical work went to subagents.
- Shared helpers are reused (noise, stone and leaf materials) instead of rewriting them.
