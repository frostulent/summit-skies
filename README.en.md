[简体中文](README.md) | **[English](README.en.md)**

# summit-skies

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Summit Skies （缙云航线）** — **3 sortie legs · 12 molten-gold rings · 12 live feats · 9 airframe refits · 3 weather fronts · 3 ghost rival pace tiers · 3 aircraft liveries · 32 starlight fuel pickups · 8 rising thermal columns · 4-light PAPI summit landing · riveted 5-gauge cockpit · zero external assets.**

An original offline 3D dusk alpine air-race and bush-flight game: select your aircraft livery, pre-flight airframe refit, and ghost-rival pace tier, launch from a sunlit valley airstrip (or jump directly into any leg via Leg Select), race holographic ace rival **KESTREL** across three named canyon legs & weather fronts (*Valley Breeze*, *Storm Front*, *Summit Clear*), install mid-air leg-transition refits (9 total: 3 choices × 3 legs), thread twelve molten-gold rings past lit alpine hamlets, waterfalls, hot-air balloons, and V-formation bird flocks, unlock twelve live flight feats, top up fuel from starlight pickups, and fly a 4-light PAPI glideslope onto a lit summit runway before twilight — and the 4-minute clock — run out.

### By the numbers

| System | Count / Scope |
| --- | --- |
| **Named Sortie Legs** | **3** (*Valley Run* Rings 01–04 · *Storm Gorge* Rings 05–08 · *Summit Approach* Rings 09–12, plus `4/5/6` Leg Select) |
| **Named Weather Fronts** | **3** (`☀ Valley Breeze` 4–8 kt · `⛈ Storm Front` 14–26 kt · `✦ Summit Clear` 6–12 kt, live in HUD & title cards) |
| **Airframe Refits** | **9** playable refits (**3 choices × 3 legs** via `7/8/9` or click: real accel/fuel/gust/stall/lift/airbrake/reserve mods) |
| **Molten-Gold Rings & Combos** | **12** progressive canyon rings with `PERFECT` center-thread shockwaves & up to **×5** streak multiplier |
| **Live Sortie Feats (Medals)** | **12** real-time tracked feats (`game/src/feats.js`, +3,400 max bonus, HUD toasts, live counter & victory checklist) |
| **Ghost Rival Pace Tiers** | **3** selectable Catmull-Rom spline tiers (`ROOKIE` 152s ×1.00 · `ACE` 128s ×1.15 · `LEGEND` 108s ×1.35) + career records |
| **Aircraft Liveries** | **3** selectable airframe paint schemes (`SCARLET CREST` · `ALPINE TEAL` · `TWILIGHT VIOLET`) |
| **Energy, Weather & World** | **32** starlight fuel pickups · **8** spiral thermal updrafts · **6** V-bird flocks · **9** burner-lit balloons · **2** lit hamlets & stone lantern bridge · **2** cliffside waterfalls · **5,800** grounded pines |
| **Cockpit & Approach Avionics** | **5** live cockpit gauges + **7** backlit annunciator lamps + **4**-light PAPI glideslope + tactical course/elevation minimap |
| **Offline Footprint** | **13** plain-JS source modules · **0** external assets · **0** network requests |

### 9 Airframe Refits (`3 choices × 3 legs` · `game/src/manifest.js`)

Choose 1 of 3 refits on the title screen before launch and 1 of 3 at each leg transition via keys **`7` / `8` / `9`** or click. Active refits stack in `physics.js`, appear live in the HUD **Airframe Refits** banner, and are recorded on the Summit Landing victory report:

- **Leg 1 · Valley Run (`☀ Valley Breeze` 4–8 kt):** `7` **Lightweight Frame** (`+12% ACCEL` & top speed) · `8` **Long-Range Tank** (`-25% FUEL` burn & extra starlight refuel) · `9` **Storm Vanes** (`-45% GUSTS` crosswind & roll resistance)
- **Leg 2 · Storm Gorge (`⛈ Storm Front` 14–26 kt):** `7` **Heated Leading Edge** (`-14% STALL` threshold) · `8` **Yaw Gust Dampers** (`-55% SHEAR` drift & +12% roll authority) · `9` **Storm Turbocharger** (`+15% THRUST` & top speed)
- **Leg 3 · Summit Approach (`✦ Summit Clear` 6–12 kt):** `7` **Thermal Wingfins** (`+35% LIFT` in thermals & +10% ring score) · `8` **Slotted PAPI Flaps** (`+30% BRAKE` & softer touchdown) · `9` **Aux Reserve Cell** (`+22% FUEL` instant injection & -18% burn)

### 12 Live Sortie Feats (`game/src/feats.js`)

Every feat is evaluated live during flight with a celebratory medal chime, golden HUD toast, live `FEATS XX/12` HUD counter, title preview strip, and full 12-item victory checklist:

1. **Golden Trio** (`+300`) — Thread 3 `PERFECT` rings in a single streak (`×3`)
2. **River Skimmer** (`+200`) — Trigger a low-altitude `CANYON SKIM` run over the river
3. **Cliff Razor** (`+250`) — Shave a steep canyon wall at speed for a `CLIFF NEAR MISS`
4. **Thermal Rider** (`+250`) — Chain rising thermal updraft lift twice in one sortie
5. **Kestrel Hunter** (`+300`) — Overtake the Ghost Rival mid-flight or finish ahead of rival split
6. **Eye of the Storm** (`+350`) — Clear Leg 2 *Storm Gorge* (Rings 5–8) with zero stalls
7. **PAPI Glideslope** (`+300`) — Touch down on Summit Strip on-glideslope with green approach checks
8. **Airshow Ace** (`+150`) — Thread a molten-gold ring with aerobatic smoke trailing
9. **Starlight Collector** (`+300`) — Gather at least 12 of the 32 starlight fuel pickups
10. **Speed Demon** (`+200`) — Exceed 265 km/h airborne inside the alpine canyon
11. **Low-Fuel Finish** (`+300`) — Touch down on Summit Strip with 35% fuel or less remaining
12. **Summit Legend** (`+500`) — Earn an `S` Flight Grade on the Summit Ridge landing report

### 3 Ghost Rival Pace Tiers (`game/src/rival.js`)

Selectable on the title screen via keys **`1` / `2` / `3`** or click; adjusts spline cruise speed, rival callsign/hologram hue, score multiplier, HUD leg banner, minimap split chip, and victory telemetry:

- **`1` · ROOKIE (`KESTREL-01`)** — `152s` par spline pace · `×1.00` score multiplier
- **`2` · ACE (`KESTREL-02`)** — `128s` par spline pace · `×1.15` score multiplier
- **`3` · LEGEND (`KESTREL-03`)** — `108s` par spline pace · `×1.35` score multiplier

### 3 Aircraft Liveries (`game/src/aircraft.js`)

Selectable on the title screen via keys **`Q` / `E`** or click; dynamically repaints fuselage, wing stripes, winglets, flaps, tail fin, wheel spats, and prop tips, and surfaces on title, HUD, and victory report:

- **SCARLET CREST** — Scarlet crimson, warm cream, midnight navy & molten gold
- **ALPINE TEAL** — Alpine teal, glacier ivory, deep fjord & sunburst gold
- **TWILIGHT VIOLET** — Twilight violet, aero silver, dusk indigo & aurora cyan

### Flight Systems & Living World

- **Arcade-real flight physics & fuel:** speed-dependent lift, stall buffet and nose-drop, coordinated banked turns, throttle & airbrake with animated wing flaps, throttle-linked fuel burn (refueled by 32 starlight pickups, low-fuel caution & `FUEL EXHAUSTED` engine-out failure), canyon skim & cliff near-miss scoring, and judged Summit touchdown telemetry (speed, sink rate, alignment, S/A/B/C grade).
- **Dynamic Storm Gorge & PAPI Summit Strip:** Leg 2 plunges into brooding thunderheads with 3D slanted rain streaks, cockpit canopy raindrop streaks, lightning flashes with thunder, and crosswind gusts; Leg 3 breaks out above the clouds onto a 4-light PAPI-guided summit strip with twilight victory fireworks.
- **Handcrafted procedural dusk world & WebAudio soundscape:** organic bump-mapped valley, sculpted snow-capped alpine ridge ranges, dappled reflective sunset river, 5,800 grounded multi-tone pines & riverbank boulders, layered cumulus/cirrus/river-mist clouds, volumetric sunset god-rays, twinkling stars & shooting stars, 6 V-bird flocks, 9 hot-air balloons, two lit alpine hamlets (*Jinyun Hamlet* & *Upper Bend* with stone lantern river bridge & chimney smoke), twin cliffside waterfalls, and 100% WebAudio-synthesised flight/storm/medal audio.

### Source layout

- `game/index.html` — Page markup, quantified title screen (depth strip, 3 leg & weather front cards, rival tier, livery & refit selectors, 12-feats preview), glass HUD (active refits panel, leg-transition refit picker, front/wind pill) & victory report checklist
- `game/src/manifest.js` — Single source of truth for world counts, 3 legs, **3 weather fronts**, **9 airframe refits**, 3 rival tiers, 3 liveries, 12 feats & storage keys
- `game/src/main.js` — Game loop, title loadout controls, Leg Select (`4/5/6`), refit progression (`7/8/9`), cameras & feat/tier/livery wiring
- `game/src/feats.js` — **12 Feats medal system** & localStorage career records (live event hooks, bonus scoring, HUD toasts/counter, title & victory checklists)
- `game/src/rival.js` — **3 Ghost Rival pace tiers** (`ROOKIE` / `ACE` / `LEGEND`), Catmull-Rom 3D racer spline, twin contrails, live time splits & overtake scoring
- `game/src/physics.js` — Flight dynamics, refit modifier stacking, stall buffet, 3 weather fronts & storm gusts, rising thermals, throttle-linked fuel, canyon skim, cliff near-miss, flaps & judged Summit landing
- `game/src/rings.js` — 12 molten-gold rings with hollow rim halo, 3 named legs, `PERFECT` combo streaks, 32 starlight pickups & 8 rising spiral thermal columns
- `game/src/world-life.js` — 6 V-formation bird flocks, 9 burner-lit hot-air balloons, 2 lit alpine hamlets & arched lantern river bridge, 2 cliffside waterfalls & shooting stars
- `game/src/hud.js` — Aviation glass HUD, weather front & active refit banners, leg-transition refit picker, course minimap + elevation strip, PAPI glideslope bar, storm canopy raindrop canvas & riveted 5-gauge cockpit
- `game/src/terrain.js` — Procedural alpine heightfield, isotropic bump maps, sculpted distant peaks, sunset river, 5,800 pines, layered clouds, Storm Gorge front & PAPI-lit runways
- `game/src/aircraft.js` — Sculpted high-wing bush-aerobatic plane with **3 selectable liveries**, RPM prop blur, flaps, nav halos, wingtip vapor ribbons & ground shadow
- `game/src/effects.js` — Sun lens flare & god-rays, toggleable aerobatic airshow smoke (`X`), ring shockwaves & Summit celebration fireworks
- `game/src/audio.js` — WebAudio-synthesised engine hum, wind/rain, thunder, ring arpeggios, refit chimes, feat unlock chime, near-miss whoosh, smoke valve & victory fanfare
- `game/src/shot-staging.js` — Deterministic `?shot=cover|cockpit|title|victory` staging helper
- `game/styles.css` — Aviation glass HUD, refit & weather front panels, feats checklist & responsive modal styling

Three.js is vendored locally at `game/vendor/three.min.js`; the game makes zero network requests.

## Play it

Open `game/index.html` in a desktop browser. No build step, no server, no network.

- **Title screen:** **1 / 2 / 3** select Rival Pace Tier (`ROOKIE` / `ACE` / `LEGEND`) · **4 / 5 / 6** launch any leg directly (`Leg Select`) · **7 / 8 / 9** choose Leg 1 Pre-Flight Refit · **Q / E** cycle Aircraft Livery · **Enter** or click to take off
- **In flight:** **W/S** pitch · **A/D** bank & turn · **Shift** throttle up · **Space** airbrake & flaps · **7 / 8 / 9** (or click) select mid-air Leg 2 / Leg 3 Refit · **Mouse** gentle flight steer · **X** cycle airshow smoke · **C** chase / riveted cockpit view · **P** pause · **R** restart · **M** mute

## Hand it in (make.fun program)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts`.

## Screenshots

Real renders of the game reproducible via `game/index.html?shot=cover|cockpit|title|victory`:

1. `screenshots/1-cover.jpg` — Hero 3/4 chase view in **SCARLET CREST** banking into crystal-clear molten-gold Ring 4 under **☀ Valley Breeze** with **ACE** Ghost Rival `KESTREL-02` cleanly clear above-right, `AIRFRAME REFITS 1/3` (`LIGHT FRAME`), balloons, V-birds, lit hamlet, thermal column, crimson-gold smoke, and full HUD (`FEATS 04/12`, `PERFECT ×3`).
2. `screenshots/2-cockpit.jpg` — Leg 2 **Storm Gorge** (`⛈ Storm Front · 18 kt`) riveted 5-gauge cockpit with backlit annunciators (`STORM | SMOKE | RIVAL`), canopy raindrops, slanted 3D rain streaks, forked canyon lightning clear of HUD text, clear Ring 6 ahead, `KESTREL-02` outside the right rim, and `AIRFRAME REFITS 2/3`.
3. `screenshots/3-valley.jpg` — Quantified Title & Loadout card docked left over the **ALPINE TEAL** valley panorama showing all 3 legs with explicit weather fronts & winds, 3 rival tiers with records, 3 liveries, Leg 1 Refit selector (`7/8/9`, 9 total refits), and 12-Feats lifetime tracker.
4. `screenshots/4-victory.jpg` — Summit Strip finale in **TWILIGHT VIOLET** livery beneath sculpted snow-capped alpine peaks and twilight fireworks alongside the S-grade report card, 3-column **Refits Taken** summary, and 12-Feats checklist (`11 / 12 UNLOCKED`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
