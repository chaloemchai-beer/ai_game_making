# CLAUDE.md
- Combat rewards timing.
- Inspect before you modify.
- Run tests, report real results.
- Ask before destructive actions.

## Competition rules (AI Game Making, deadline 17 Dec 15:00)
- Game code is JavaScript/TypeScript running in the browser only. No game engines or their editors (Unity, Unreal, Godot, PlayCanvas Editor, Construct, GameMaker), never use their MCP tools. No other language compiled to web.
- Any JS/TS open-source lib is allowed (three.js, Babylon.js, Rapier, Howler.js, Vite) but must be listed in package.json or the Dev Log.
- 3D models come from Tripo (limited credits, keep one consistent art style).
- Every AI coding session is logged to ai-logs/ via /export (name: <tool>-<account>-<MMDD>-<NN>.txt). Check logs for "ABSK" tokens before commit. Remind the user to export before /clear or ending a session.
- Must ship as a playable web build on itch.io; test in other browsers.
- Minimum viable game: start menu, clear goal, at least one core loop, meaningful interaction, visual/audio feedback, progress or ending, restart, at least one playable 3D scene, working audio, no critical errors.
- Judging: fun & controls 30%, AI workflow & token efficiency 25%, theme 20%, visual/audio cohesion 15%, technical polish 10%. Keep prompts and work token-efficient; small, clear commits.

## Three.js performance rules
- Repeated objects (tiles, trees, grass, rocks) use InstancedMesh, not one Mesh each.
- Never create geometry, materials or vectors inside the frame loop; create once and reuse (pool short-lived effects).
- Call dispose() on geometry/material/texture whenever an object is removed for good.
- Keep pixel ratio capped at 2, PCFShadowMap with one shadow-casting light, and a tight shadow camera.
