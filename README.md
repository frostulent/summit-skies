# summit-skies

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Summit Skies （缙云航线） is an original offline 3D dusk alpine air-race and bush-flight game: launch from a sunlit valley airstrip, race holographic ace rival **KESTREL-02** through three distinct mountain legs — *Valley Run*, *Storm Gorge*, and *Summit Approach* — thread twelve molten-gold rings past lit alpine hamlets, waterfalls, hot-air balloons, and V-formation bird flocks, ride rising thermal columns, gather starlight to top up fuel, and fly a PAPI-guided final approach onto a lit summit runway before twilight — and the 4-minute clock — run out.

**Why it flies deep**

- **Holographic Ghost Rival air race (`KESTREL-02`):** a translucent cyan rival plane flies a smooth 3D Catmull-Rom spline through all twelve rings at a 128-second par pace with banking turns and twin contrails; the HUD tracks live time split (`RIVAL -1.4s` / `+1.6s`), plots the rival on both the tactical minimap and cockpit HSI, awards overtake bonuses, and scores your finish gap on victory.
- **Three named sortie legs with dynamic Storm Gorge weather:** Leg 1 *Valley Run* (Rings 1–4) sweeps through golden-hour peaks and valley life; Leg 2 *Storm Gorge* (Rings 5–8) plunges into brooding thunderheads with 3D rain streaks, cockpit canopy raindrops, lightning flashes with thunder, and shifting crosswind gusts; Leg 3 *Summit Approach* (Rings 9–12) breaks out above the clouds onto a PAPI-guided summit strip with a live 4-lamp glide-slope indicator, judged landing metrics (speed, sink rate, alignment), twilight celebration fireworks, and an S/A/B/C flight grade.
- **Layered skill scoring & flight events:** center-threading rings earns `PERFECT` with expanding shockwaves and a `×5` streak multiplier; visible rising spiral thermal columns grant lift and `THERMAL LIFT` bonuses; low-altitude river runs award `CANYON SKIM`; shaving steep cliffs at speed triggers `CLIFF NEAR MISS`.
- **Arcade-real flight model, fuel & hero aircraft polish:** speed-dependent lift, stall buffet and nose-drop, coordinated banked turns, throttle and airbrake with animated wing flaps, throttle-linked fuel burn (refueled by 32 starlight pickups, with low-fuel warning and `FUEL EXHAUSTED` engine-out failure), RPM-fading propeller blur disc, glowing nav/strobe halos, projected ground blob shadow, wingtip vapor ribbons, and toggleable aerobatic airshow smoke (`X`: Crimson-Gold / Alpine White / Off).
- **Aviation glass HUD, tactical minimap & riveted cockpit (`C`):** altitude/AGL/VSI, scrolling heading compass with live wind direction/knots, named leg banner, **Course Profile minimap + terrain elevation strip** with player & rival blips, airspeed/throttle/fuel/smoke/flaps indicators, PAPI final-approach checklist, and a riveted gunmetal 5-gauge cockpit dashboard (Airspeed, Thr/Fuel/VSI, Artificial Horizon with pitch ladder & slip ball, Altimeter, Course HSI) topped by a 7-lamp backlit annunciator strip (`MASTER`, `STALL`, `FUEL`, `STORM`, `FLAPS`, `SMOKE`, `RIVAL`) plus canopy raindrop glass streaks in Storm Gorge.
- **A handcrafted living dusk world — zero external assets:** organic bump-mapped mountain valley with snow-capped sculpted distant alpine ridge ranges, dappled reflective sunset river, 5,800 grounded multi-tone pines & riverbank boulders, layered cumulus/cirrus/river-mist clouds, volumetric sunset god-rays & lens flare, twinkling twilight stars & shooting stars, 6 flapping V-formation bird flocks, 9 burner-lit hot-air balloons, two warm-lit alpine hamlets (*Jinyun Hamlet* with chimney smoke, wooden pier & arched stone lantern river bridge), twin terrain-hugging cliffside waterfalls with rising mist, Summit celebration fireworks, and a WebAudio-synthesised soundscape (load-reactive engine & prop hum, airflow wind, cockpit canopy rain hiss, thunder, thermal chimes, near-miss whoosh, smoke valve hiss, rival overtake, ring arpeggios, and firework pops).
- **Complete game loop:** live-backdrop title screen with 3 leg briefing cards, pause/restart/mute controls, full victory report with landing & rival telemetry, and specific failure diagnosis (terrain strike, stall crash, hard landing, fuel exhausted, timeout) with instant retry.

Source layout: `game/index.html` (page, title briefing cards & glass HUD markup), `game/styles.css`, `game/src/physics.js` (flight dynamics, wind/gusts, thermals, fuel, canyon skim, cliff near-miss, flaps, landing grading), `game/src/rings.js` (12 molten-gold rings, 3 named legs, PERFECT combos, 32 starlight pickups, 8 rising thermal columns), `game/src/rival.js` (holographic Ghost Rival KESTREL-02 Catmull-Rom racer & split telemetry), `game/src/world-life.js` (V-formation bird flocks, glowing hot-air balloons, lit alpine hamlets & stone lantern bridge, cliffside waterfalls & mist, shooting stars), `game/src/effects.js` (sun lens flare & god-rays, toggleable airshow smoke ribbons, ring shockwaves, Summit victory fireworks), `game/src/hud.js` (aviation HUD, course minimap + elevation profile, PAPI glide-slope, storm canopy raindrops, riveted 5-gauge cockpit & annunciator strip), `game/src/aircraft.js` (sculpted scarlet/cream/gold aircraft, RPM prop blur, flaps, nav halos, vapor trails, ground shadow), `game/src/audio.js` (synthesised WebAudio flight & storm soundscape), `game/src/terrain.js` (procedural valley heightfield, organic detail/bump maps, sculpted distant alpine ridges, sunset river, pine forest, layered clouds, storm front, Valley & PAPI-lit Summit runways), `game/src/main.js` (game loop, cameras, deterministic `?shot=` staging). Three.js is vendored locally at `game/vendor/three.min.js`; the game makes zero network requests.

## Play it

Open `game/index.html` in a desktop browser. No build step, no server, no network.

- **Enter** take off · **W/S** pitch · **A/D** roll and turn · **Shift** throttle up · **Space** airbrake & flaps · **Mouse** gentle flight steer
- **X** cycle airshow smoke · **C** chase / riveted cockpit view · **P** pause · **R** restart · **M** mute

## Hand it in (make.fun program)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts`.

## Screenshots

Real renders of the game: golden-hour chase view banking into Ring 4 with balloons, birds, lit hamlet, thermal column, and course profile HUD (cover); riveted Storm Gorge cockpit with backlit annunciators, canopy raindrops, and Ring 6 ahead; living valley panorama over Jinyun Hamlet, arched lantern bridge, waterfall, balloons, and crimson-gold airshow smoke; and the Summit Strip victory report beneath twilight fireworks and sculpted alpine peaks — see `screenshots/`. Reproducible via `game/index.html?shot=cover|cockpit|valley|victory`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
