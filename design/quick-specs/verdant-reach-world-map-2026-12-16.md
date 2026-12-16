# Quick Design Spec: Verdant Reach, the first continent (world map, waypoints, regions, viewpoints)

**Type**: New Small System
**Scope**: Turns the existing overworld into one named continent split into regions, with a full-screen world map, unlockable fast-travel waypoints, region-name banners and scenic viewpoints. It does not add new land, quests or enemies; zones (cave, village) keep their own minimap.
**Date**: 2026-12-16
**GDD Reference**: none (no `design/` docs before this spec); the game's design lives in code and commit history.
**Estimated Implementation**: 3 to 4 hours

## Overview

Open-world games teach their map through landmarks you can see from far away, names that appear as you cross into a new area, and fast-travel points you unlock by reaching them. Verdant Reach applies those conventions to our forest. The world is split into seven regions, each with one landmark that reads from the hub. A waypoint stone (a **Seedstone**) sits in each region. Walking up to one wakes it, and it then shows a pillar of light. Pressing **M** opens the world map: regions you have not visited are under cloud, woken Seedstones can be clicked to travel there, and quest markers show as on the minimap. Three **Viewpoints** on high or open ground play a short camera sweep across the landscape and reveal nearby regions on the map.

## Regions

| Region | Area (world x, z) | Landmark (visible from afar) | Seedstone |
|---|---|---|---|
| Heartwood Hollow | hub, r 15 around (-2.5, 0) | Ancient Tree (exists) | (-6, 9) |
| Dawnroot Glade | start clearing and cave, around (0, 25) | Cave mouth arch (exists) + new tall sun-stone | (3.5, 21) |
| Ashen Grove | west beacon and dead grove, around (-26, 0) | West beacon pillar + dead giant tree silhouette | (-21, 4) |
| Thornspire Heights | north arena and waterfall, around (0, -26) | Waterfall (exists) + north beacon | (4, -21) |
| Riverbend Isle | east island past the bridge, around (27, 0) | East beacon + river ravine | (23, 4) |
| Rusted Quarter | Old Town ruins, x -42..-3, z 11..58 | Highway overpass and bus wreck (exist) | (-22, 47) |
| Mossbrook Trail | northwest trail to the village gate | Stone gateposts (exist) + watchtower ruin | (-23.5, -15) |

## Core Rules

1. **Regions.** Each region is a polygon or circle in world space. The current region is whichever area contains the player (first match in table order, so the hub wins at its edges).
2. **Region banner.** The first time the player enters a region, a large title card fades in for 3 s: the region name, plus a subtitle ("Verdant Reach"). Re-entry later shows a small name in the corner for 2 s. The cave and village zones are unchanged.
3. **Fog.** Unvisited regions are drawn under cloud on the world map. Entering a region, or using a Viewpoint that covers it, reveals it permanently for this run.
4. **Seedstones.** A Seedstone is dormant until the player comes within 3 m. Then it wakes: sound, light pillar, "Seedstone awakened" banner. The Heartwood Hollow Seedstone starts awake. Woken Seedstones show a light pillar visible over the trees.
5. **World map (M).** Opens a full-screen overlay and pauses gameplay. It shows the baked terrain, region names, fog, woken and dormant Seedstones, landmarks, quest markers, and the player's arrow. Clicking a woken Seedstone asks "Travel to [region]?" and confirming fades out, moves Wren in front of the stone, and fades back in. Esc or M closes the map. Mute moves from M to **N**.
6. **Travel limits.** Travel is blocked inside zones, during the boss intro, and during the finale; the map shows why.
7. **Viewpoints.** There are three: Thornspire cliff edge, Riverbend bridgehead, and Rusted Quarter plaza fountain. Pressing E at one plays a 4 s camera sweep (input locked, skippable with Space) toward the region's landmark and reveals the regions listed for it.

## Tuning Knobs

| Knob | Default | Range | Category | Rationale |
|------|---------|-------|----------|-----------|
| Seedstone wake radius | 3 m | 2 to 5 | feel | Close enough that it reads as "reaching" it |
| Light pillar height | 30 m | 15 to 60 | feel | Clears the tree canopy from the hub |
| Banner time (first visit) | 3 s | 2 to 5 | feel | Readable, without blocking play |
| Travel fade | 0.45 s each way | 0.2 to 1 | feel | Hides the snap |
| Viewpoint sweep | 4 s | 3 to 6 | feel | Long enough to see the vista |

The values live as constants at the top of `src/shrine/world.ts`. There is no `assets/data/` in this project.

## Acceptance Criteria

- [ ] Crossing into each of the 7 regions shows its name once, large, then small on re-entry
- [ ] M opens the map, gameplay pauses, Esc or M closes it; N toggles sound
- [ ] Unvisited regions are fogged; visiting or a Viewpoint clears them
- [ ] Each Seedstone wakes at 3 m with a pillar visible from the hub; the hub stone starts awake
- [ ] Clicking a woken stone travels there; dormant stones and zones refuse with a reason
- [ ] Each Viewpoint plays its sweep, can be skipped, and reveals its regions
- [ ] Playtest: from the hub, at least 4 landmarks or pillars are visible on screen while turning the camera
- [ ] No regression: the minimap, quest markers, zone entry and exit, the boss intro, and restart all still work; New Game resets fog and stones

## Systems Index

There is no systems index in this project. This system is below the tracking threshold, so this quick spec is sufficient.
