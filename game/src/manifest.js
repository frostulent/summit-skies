/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Game Manifest & Shared Utilities
   Single source of truth for world counts, 3 legs (with Leg Select practice
   starts), 3 named weather fronts, 9 airframe refits (3 choices x 3 legs),
   3 rival pace tiers, 3 aircraft liveries, 12 flight feats, and localStorage
   keys. Read at runtime by main, feats, rival, physics, rings, hud, aircraft.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var WORLD = {
    legs: 3, rings: 12, feats: 12, refits: 9, weatherFronts: 3, rivalTiers: 3, liveries: 3,
    starlights: 32, thermals: 8, balloons: 9, birdFlocks: 6,
    hamlets: 2, chalets: 19, bridges: 1, waterfalls: 2,
    pineTrees: 5800, boulders: 240, papiLights: 4, runways: 2,
    courseLengthM: 6000, elevationGainM: 292
  };

  var WEATHER_FRONTS = [
    { id: 'valley_breeze', legId: 1, name: 'VALLEY BREEZE', icon: '☀', windRange: '4–8 kt', cssClass: 'front-valley', desc: 'Warm dusk tailwind & steady canyon breeze' },
    { id: 'storm_front',   legId: 2, name: 'STORM FRONT',   icon: '⛈', windRange: '14–26 kt', cssClass: 'front-storm',  desc: 'Slanted rain squalls, forked lightning & gust shears' },
    { id: 'summit_clear',  legId: 3, name: 'SUMMIT CLEAR',  icon: '✦', windRange: '6–12 kt', cssClass: 'front-summit', desc: 'Crisp alpine air above clouds with ridge crosswinds' }
  ];

  var LEGS = [
    { id: 1, code: 'LEG 1', name: 'VALLEY RUN', ringRange: 'RINGS 01–04', cardClass: '', blurb: 'Sunlit river, Jinyun Hamlet, balloons & falls', objective: 'Thread Rings 01–04 down the sunlit river canyon', storm: false, practiceKey: '4', startRingIndex: 0, startStars: 0, airStart: false, rivalProgress: 0.002, startFuel: 100 },
    { id: 2, code: 'LEG 2', name: 'STORM GORGE', ringRange: 'RINGS 05–08', cardClass: 'storm-card', blurb: 'Rain squalls, forked lightning & shifting crosswinds', objective: 'Navigate Rings 05–08 through rain & crosswinds', storm: true, practiceKey: '5', startRingIndex: 4, startStars: 9, airStart: true, approachDist: 175, startSpeed: 60, startThrottle: 0.84, rivalProgress: 0.355, startFuel: 80 },
    { id: 3, code: 'LEG 3', name: 'SUMMIT APPROACH', ringRange: 'RINGS 09–12', cardClass: 'summit-card', blurb: 'Above the clouds · PAPI glide-slope landing', objective: 'Clear Rings 09–12 & touch down on Summit Strip', storm: false, practiceKey: '6', startRingIndex: 8, startStars: 18, airStart: true, approachDist: 175, startSpeed: 62, startThrottle: 0.86, rivalProgress: 0.675, startFuel: 68 }
  ];
  for (var li = 0; li < LEGS.length; li++) {
    var wf = WEATHER_FRONTS[li];
    LEGS[li].frontId = wf.id; LEGS[li].frontName = wf.name; LEGS[li].frontIcon = wf.icon; LEGS[li].windRange = wf.windRange; LEGS[li].frontClass = wf.cssClass;
  }

  // 9 Playable Airframe Refits (3 choices per leg x 3 legs, selectable via keys 7 / 8 / 9 or click)
  var REFITS = [
    { id: 'light_frame',  leg: 1, key: '7', icon: '⚡', name: 'LIGHTWEIGHT FRAME',   shortName: 'LIGHT FRAME',  stat: '+12% ACCEL',  desc: '+12% thrust accel & +14 km/h top speed',       mods: { accelMult: 1.12, maxSpeedBonus: 4.0 } },
    { id: 'long_tank',    leg: 1, key: '8', icon: '⛽', name: 'LONG-RANGE TANK',     shortName: 'LONG TANK',    stat: '-25% FUEL',   desc: '-25% fuel burn & +2% starlight refuel',        mods: { fuelBurnMult: 0.75, starFuelBonus: 2.0 } },
    { id: 'storm_vanes',  leg: 1, key: '9', icon: '⚐', name: 'STORM VANES',         shortName: 'STORM VANES',  stat: '-45% GUSTS',  desc: '-45% crosswind drift & storm roll buffet',     mods: { gustResist: 0.45 } },
    { id: 'deice_wings',  leg: 2, key: '7', icon: '❄', name: 'HEATED LEADING EDGE', shortName: 'DE-ICE EDGE',  stat: '-14% STALL',  desc: '-13 km/h stall threshold in wet climbs',       mods: { stallDelta: -3.5 } },
    { id: 'gust_dampers', leg: 2, key: '8', icon: '◈', name: 'YAW GUST DAMPERS',    shortName: 'GUST DAMPERS', stat: '-55% SHEAR',  desc: '-55% storm shear drift & +12% roll rate',      mods: { gustResist: 0.55, rollAuthBonus: 0.12 } },
    { id: 'storm_turbo',  leg: 2, key: '9', icon: '▲', name: 'STORM TURBOCHARGER',  shortName: 'STORM TURBO',  stat: '+15% THRUST', desc: '+15% thrust power & +18 km/h top speed',       mods: { accelMult: 1.15, maxSpeedBonus: 5.0 } },
    { id: 'thermal_fins', leg: 3, key: '7', icon: '♨', name: 'THERMAL WINGFINS',    shortName: 'THERMAL FINS', stat: '+35% LIFT',   desc: '+35% thermal updraft lift & +10% ring score',  mods: { thermalLiftMult: 1.35, ringScoreBonus: 0.10 } },
    { id: 'papi_flaps',   leg: 3, key: '8', icon: '◉', name: 'SLOTTED PAPI FLAPS',  shortName: 'PAPI FLAPS',   stat: '+30% BRAKE',  desc: '+30% airbrake drag & softer summit touchdown', mods: { brakeMult: 1.30, landingForgive: 1.18 } },
    { id: 'aux_reserve',  leg: 3, key: '9', icon: '✦', name: 'AUX RESERVE CELL',    shortName: 'AUX RESERVE',  stat: '+22% FUEL',   desc: 'Instant +22% reserve fuel & -18% burn rate',   mods: { instantFuel: 22, fuelBurnMult: 0.82 } }
  ];

  var TIERS = [
    { id: 'rookie', key: '1', label: 'ROOKIE', callsign: 'KESTREL-01', parSeconds: 152, scoreMult: 1.00, bodyHex: 0x2df5b0, wireHex: 0xc8ffea, coreHex: 0x073b32, trailRgb: [0.18, 0.96, 0.72], cssColor: '#44f2a6', desc: '152s · ×1.00' },
    { id: 'ace', key: '2', label: 'ACE', callsign: 'KESTREL-02', parSeconds: 128, scoreMult: 1.15, bodyHex: 0x1cecff, wireHex: 0xd8fcff, coreHex: 0x062f4a, trailRgb: [0.16, 0.94, 1.00], cssColor: '#48f0ff', desc: '128s · ×1.15' },
    { id: 'legend', key: '3', label: 'LEGEND', callsign: 'KESTREL-03', parSeconds: 108, scoreMult: 1.35, bodyHex: 0xffa638, wireHex: 0xffeab2, coreHex: 0x522106, trailRgb: [1.00, 0.72, 0.24], cssColor: '#ffbe4f', desc: '108s · ×1.35' }
  ];

  var LIVERIES = [
    { id: 'scarlet', name: 'SCARLET CREST', paletteLabel: 'Scarlet / Cream', bodyHex: 0xfdf8ef, accentHex: 0xdc1e30, accentEmissive: 0x45060c, secondaryHex: 0x162542, trimHex: 0xf7c24b, trimEmissive: 0x543406, swatches: ['#dc1e30', '#fdf8ef', '#f7c24b'], badgeCss: '#ff6e7c' },
    { id: 'teal', name: 'ALPINE TEAL', paletteLabel: 'Teal / Gold', bodyHex: 0xf1f9f8, accentHex: 0x0b96a6, accentEmissive: 0x053a44, secondaryHex: 0x0c293c, trimHex: 0xffce54, trimEmissive: 0x5c3e08, swatches: ['#0b96a6', '#f1f9f8', '#ffce54'], badgeCss: '#48f0ff' },
    { id: 'violet', name: 'TWILIGHT VIOLET', paletteLabel: 'Violet / Silver', bodyHex: 0xe4ebf6, accentHex: 0x7b3ee6, accentEmissive: 0x2b0e62, secondaryHex: 0x1c173d, trimHex: 0x56f0ff, trimEmissive: 0x0c4a58, swatches: ['#7b3ee6', '#e4ebf6', '#56f0ff'], badgeCss: '#c5a6ff' }
  ];

  var FEATS = [
    { id: 'PERFECT_TRIO', code: 'F01', icon: '◎', name: 'Golden Trio', shortName: 'PERFECT ×3', desc: 'Thread 3 PERFECT rings in a single streak', bonus: 300 },
    { id: 'CANYON_SKIM', code: 'F02', icon: '⚡', name: 'River Skimmer', shortName: 'CANYON SKIM', desc: 'Trigger a low-altitude canyon skim over the river', bonus: 200 },
    { id: 'CLIFF_SHAVE', code: 'F03', icon: '✦', name: 'Cliff Razor', shortName: 'NEAR MISS', desc: 'Shave a steep canyon wall at speed for a near-miss', bonus: 250 },
    { id: 'THERMAL_CHAIN', code: 'F04', icon: '▲', name: 'Thermal Rider', shortName: 'THERMAL ×2', desc: 'Chain rising thermal updraft lift twice in one sortie', bonus: 250 },
    { id: 'RIVAL_SPLIT', code: 'F05', icon: '🏁', name: 'Kestrel Hunter', shortName: 'BEAT RIVAL', desc: 'Overtake Ghost Rival mid-flight or finish ahead of split', bonus: 300 },
    { id: 'STORM_CLEAN', code: 'F06', icon: '⛈', name: 'Eye of the Storm', shortName: 'STORM CLEAN', desc: 'Clear Leg 2 Storm Gorge (Rings 5–8) with zero stalls', bonus: 350 },
    { id: 'PAPI_ON_SLOPE', code: 'F07', icon: '◉', name: 'PAPI Glideslope', shortName: 'PAPI LOCK', desc: 'Touch down on Summit Strip on-glideslope with green checks', bonus: 300 },
    { id: 'SMOKE_SHOW', code: 'F08', icon: '〰', name: 'Airshow Ace', shortName: 'SMOKE RING', desc: 'Thread a molten-gold ring with aerobatic smoke active', bonus: 150 },
    { id: 'STARLIGHT_12', code: 'F09', icon: '★', name: 'Starlight Collector', shortName: '12+ STARS', desc: 'Gather at least 12 starlight fuel pickups in one flight', bonus: 300 },
    { id: 'SPEED_DEMON', code: 'F10', icon: '»', name: 'Speed Demon', shortName: '265+ KM/H', desc: 'Exceed 265 km/h airborne inside the alpine canyon', bonus: 200 },
    { id: 'RESERVE_FINISH', code: 'F11', icon: '⛽', name: 'Low-Fuel Finish', shortName: 'FUEL ≤35%', desc: 'Touch down on Summit Strip with 35% fuel or less', bonus: 300 },
    { id: 'S_GRADE_ACE', code: 'F12', icon: '♛', name: 'Summit Legend', shortName: 'S-GRADE', desc: 'Earn an S Flight Grade on the Summit Ridge landing report', bonus: 500 }
  ];

  var DEPTH_STRIP = [
    WORLD.legs + ' LEGS', WORLD.rings + ' RINGS', WORLD.feats + ' FEATS',
    WORLD.refits + ' REFITS', WORLD.weatherFronts + ' WEATHER FRONTS',
    WORLD.rivalTiers + ' RIVAL TIERS', WORLD.liveries + ' LIVERIES',
    WORLD.starlights + ' STARLIGHT', WORLD.thermals + ' THERMALS',
    WORLD.papiLights + '-LIGHT PAPI'
  ].join(' · ');

  SS.MANIFEST = {
    TITLE: { en: 'SUMMIT SKIES', zh: '缙云航线', eyebrow: 'DUSK ALPINE AIR RACE · 缙 云 航 线', timeLimitSec: 240 },
    WORLD: WORLD, DEPTH_STRIP: DEPTH_STRIP, LEGS: LEGS, WEATHER_FRONTS: WEATHER_FRONTS,
    REFITS: REFITS, TIERS: TIERS, LIVERIES: LIVERIES, FEATS: FEATS,
    STORAGE_KEYS: { records: 'summit_skies_records_v1', feats: 'summit_skies_feats_v1' }
  };

  SS.util = {
    clamp: function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    smoothstep: function (e0, e1, x) { var t = x <= e0 ? 0 : x >= e1 ? 1 : (x - e0) / (e1 - e0); return t * t * (3 - 2 * t); },
    mulberry32: function (seed) {
      var a = seed >>> 0;
      return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    },
    radialTex: function (size, r0, stops) {
      var c = document.createElement('canvas'); c.width = c.height = size;
      var ctx = c.getContext('2d'), h = size * 0.5, g = ctx.createRadialGradient(h, h, r0, h, h, h);
      for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
      var tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; return tex;
    }
  };
})();
