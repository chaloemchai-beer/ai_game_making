# Seed of Ancient Light

A third-person 3D action-adventure for the browser, built with three.js and TypeScript. You play Wren, a young guardian who wakes in a forest swallowed by the Blight and sets out to bring back its light.

**Goal:** awaken the 3 Ancient Beacons, free the cities round the Ancient Tree, then destroy the Blight Core and defeat Hollowroot, the colossus it becomes.

- Engine: none. three.js r187 + TypeScript + Vite, running in the browser only.
- Language: English and Thai (switch in Settings).
- Best in Chrome or Edge on desktop, with sound on. Keyboard and mouse.

## How to play

1. **Start:** choose New Game on the title screen. A short illustrated opening plays, then the tutorial shows the basic moves (you can turn it off in Settings).
2. **Explore the open world:** roam Verdant Reach, Mossbrook and Mirrormere. Purple blight smoke marks corrupted ground; the map (M) shows regions, beacons and portals.
3. **Awaken the 3 Ancient Beacons:** reach each beacon, solve its small puzzle and defeat the foes that guard it. Each beacon clears part of the Blight.
4. **Free the cities:** four cities stand round the Ancient Tree (the Old City, Mirrormere, Cinderhold, Rimeholt). Walk into a portal's light to enter. Undo a city's seals and its guardian wakes: the Cinder Colossus, the Rime Queen or the Scrap Titan. Beat it to save the city.
5. **Bosses on the way:** the Thorn Husk (only its back can be hurt), the Mirestone Warden at the bridge, and the Blight Heart.
6. **The Blight Core:** at the Ancient Tree the slimes fuse into the Core. Beat it and it melts into the tree, which rises as **Hollowroot**.
7. **Final boss, Hollowroot:** dodge its fists, sweeps (jump them), spikes, falling debris and gaze beam. Cut 3 to 4 glowing roots to make it collapse and bare its heart, then strike the heart before it wakes again. Three rounds, then a finishing scene heals the land and the game ends.

After the ending you can start again from the end screen, or keep collecting badges.

## Controls

| Action | Input |
|---|---|
| Capture the mouse | Click the game |
| Move / run | WASD or arrows, hold Shift |
| Look | Mouse |
| Slash (3-hit combo) | Left click |
| Shield / parry | Hold right click (block just as a blow lands to parry) |
| Jump | Space |
| Roll | C (hold S to roll back) |
| Sword wave | Hold F to charge, release to fire |
| Glimmerbud friends attack | Q when the Bloom meter is full |
| Lock onto a foe | Tab or middle click (flick the mouse to switch target) |
| Interact, or step through a portal | E (or just walk into its light) |
| Map (world, or the city you are in) | M |
| Pause | Esc (also releases the mouse) |
| Skip a cutscene or story page | Esc (Space moves the story on) |

## Features

- **Combat:** combo slashes, roll, block and parry, a charged sword wave, lock-on, and Glimmerbud companions that join the fight.
- **Bosses:** 3 bosses, 3 city guardians and a final boss, each with its own intro shot, attack set and second phase.
- **Open world:** dense forest, rivers, ruins, a village, caves and four cities that load through portals.
- **Progress:** XP and levels (up to 15, more power and hearts as you level), 26 achievement badges with a badge screen, autosave and Continue / New Game.
- **Story:** illustrated story pages, cinematics for key moments and a full ending scene.
- **Audio:** music for the title, exploring, battles and bosses, ambient beds and sound effects that change with the area.
- **Settings:** language, music and sound volume, mouse sensitivity and invert, screen shake, graphics quality, tutorial on or off.

## Tips

- Progress saves automatically. Use **Continue** on the title screen to pick up where you stopped.
- Parry (block right as a hit lands) opens foes up for big damage.
- Roll through big attacks; boss ground markers show where a blow will land.
- Level up by fighting: each level adds power, and every 4 levels adds a heart.
- Badges and your level are under **Badges** in the title and pause menus.

## Run locally

```
npm install
npm run dev
```

`npm run build` writes the itch.io build to `dist/` (relative paths, so it can be zipped and uploaded as is).

## Project layout

- `src/shrine/main.ts`: game loop, states, input and wiring.
- `src/shrine/knight.ts`, `wrenmoves.ts`, `swordwave.ts`, `targeting.ts`: Wren and the player moves.
- `src/shrine/boss.ts`, `keeper.ts`, `golem.ts`, `queen.ts`, `titan.ts`, `colossus.ts`, `chasm.ts`: bosses and guardians.
- `src/shrine/enemies.ts`, `hazards.ts`, `rig.ts`: foes, attack hazards and the procedural animation rig.
- `src/shrine/world.ts`, `forest.ts`, `map.ts`, `zones/`: the open world and the city, cave and village zones.
- `src/shrine/progress.ts`, `story.ts`, `cine.ts`, `scenes.ts`, `tutorial.ts`, `settings.ts`, `i18n.ts`: progress, story, cutscenes and UI.
- `src/game/`: shared audio, effects and rendering helpers.
- `public/`: models, audio, baked lightmaps and story images.
- `tools/`: dev tools (audio generation, lightmap saver).
- `ai-logs/`: exported AI coding sessions.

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
