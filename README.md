# summit-skies

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Summit Skies （缙云航线） is an original 3D flight game: at dusk you take off from a valley strip, thread twelve glowing golden rings down a pine-forested canyon, gather starlight along the way, and put the little red-and-white plane down on a summit runway before the light — and the clock — run out.

**Why it flies deep**

- **A full sortie, not a tech demo:** runway takeoff, a 12-ring course that tightens as the canyon narrows, starlight pickups between rings, crosswind gusts on the later legs, and a judged summit landing (touchdown speed, sink rate and runway alignment) with an S/A/B/C grade.
- **Real flight feel:** lift that grows with airspeed, stall buffet and nose-drop when you fly too slow, coordinated banked turns, throttle and brake, and a chase camera that rolls with the wings — plus a cockpit view (C) with a lit instrument panel.
- **Instruments that read at a glance:** altitude and vertical speed, airspeed with a throttle bar, a scrolling heading compass, ring progress, timer, score and a next-ring direction arrow, all in glowing cyan and amber over dark glass.
- **A living dusk valley:** procedural heightfield mountains with snow caps, a reflective river winding the canyon floor, instanced pine forest, drifting cloud banks, a low sun with lens glow, particle wingtip trails and WebAudio-synthesised engine, wind and ring chimes — no external assets at all.
- **Win and lose screens** with a full flight report: time, rings, starlight, score and grade on success; the cause (terrain strike, stall, timeout) and a retry on failure. Four-minute limit.

Source layout: `game/index.html` (page + HUD markup), `game/styles.css`, `game/src/terrain.js` (procedural valley), `game/src/aircraft.js` (the plane), `game/src/physics.js` (flight model), `game/src/hud.js` (instruments), `game/src/rings.js` (course + pickups), `game/src/audio.js` (synthesised sound), `game/src/main.js` (game loop and states). Three.js is vendored locally at `game/vendor/three.min.js`; the game makes no network request.

## Play it

Open `game/index.html` in a desktop browser. No build step, no server, no network.

- **Enter** take off · **W/S** pitch · **A/D** roll and turn · **Shift** throttle up · **Space** brake
- **C** cockpit/chase camera · **P** pause · **R** restart · **M** mute

## Hand it in (make.fun program)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts`.

## Screenshots

Real renders of the game: chase view threading a golden ring at dusk (cover), cockpit instruments over the canyon, a high valley panorama, and the summit-landing victory report — see `screenshots/`. They are reproducible with `game/index.html?shot=cover|cockpit|valley|victory`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
