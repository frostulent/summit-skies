/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — 12 Flight Feats & LocalStorage Career Records
   Reads the 12-feat catalog from SS.MANIFEST.FEATS and tracks unlocks live:
     1. Golden Trio (PERFECT ×3 streak)      7. PAPI Glideslope (on-slope)
     2. River Skimmer (Canyon Skim run)      8. Airshow Ace (smoke ring pass)
     3. Cliff Razor (Cliff Near-Miss)        9. Starlight Collector (12+ stars)
     4. Thermal Rider (2+ thermal updrafts) 10. Speed Demon (265+ km/h speed)
     5. Kestrel Hunter (beat/pass rival)    11. Low-Fuel Finish (<=35% fuel)
     6. Eye of the Storm (clean Storm Leg)  12. Summit Legend (S-Grade flight)
   Persists lifetime feat collection and per-tier best time/score records in
   localStorage with safe fallback when storage is unavailable.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var MANIFEST = SS.MANIFEST || {};
  var FEATS_CATALOG = MANIFEST.FEATS || [];
  var STORAGE_KEYS = MANIFEST.STORAGE_KEYS || { records: 'summit_skies_records_v1', feats: 'summit_skies_feats_v1' };
  var FEAT_BY_ID = {};
  for (var i = 0; i < FEATS_CATALOG.length; i++) FEAT_BY_ID[FEATS_CATALOG[i].id] = FEATS_CATALOG[i];
  SS.FEATS_CATALOG = FEATS_CATALOG;

  function readStorage(key, fallback) {
    try {
      var raw = window.localStorage && window.localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (e) { return fallback; }
  }

  function writeStorage(key, value) {
    try {
      if (!window.localStorage) return false;
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) { return false; }
  }

  // ---- Per-Tier Best Records Store (localStorage) ----
  SS.createRecordsStore = function () {
    var tiers = MANIFEST.TIERS || [{ id: 'rookie' }, { id: 'ace' }, { id: 'legend' }];

    function normalize(raw) {
      var base = {};
      for (var t = 0; t < tiers.length; t++) {
        var id = tiers[t].id, r = raw && raw[id];
        base[id] = {
          bestScore: r && typeof r.bestScore === 'number' && r.bestScore > 0 ? Math.round(r.bestScore) : 0,
          bestTime: r && typeof r.bestTime === 'number' && r.bestTime > 0 ? Number(r.bestTime.toFixed(1)) : null,
          bestGrade: r && typeof r.bestGrade === 'string' ? r.bestGrade : null,
          runs: r && typeof r.runs === 'number' && r.runs > 0 ? Math.floor(r.runs) : 0
        };
      }
      return base;
    }

    var records = normalize(readStorage(STORAGE_KEYS.records, null));

    function recordVictory(tierId, score, elapsedSeconds, grade, isPractice) {
      var cur = records[tierId] || { bestScore: 0, bestTime: null, bestGrade: null, runs: 0 };
      if (isPractice) return { isNewRecord: false, isNewBestScore: false, isNewBestTime: false, tierRecord: cur };
      var cleanScore = Math.round(score || 0), cleanTime = Number((elapsedSeconds || 0).toFixed(1));
      var isNewBestScore = cleanScore > cur.bestScore;
      var isNewBestTime = cur.bestTime === null || cleanTime < cur.bestTime;
      cur.runs = (cur.runs || 0) + 1;
      if (isNewBestScore) { cur.bestScore = cleanScore; cur.bestGrade = grade || cur.bestGrade; }
      if (isNewBestTime) cur.bestTime = cleanTime;
      records[tierId] = cur;
      writeStorage(STORAGE_KEYS.records, records);
      return { isNewRecord: isNewBestScore || isNewBestTime, isNewBestScore: isNewBestScore, isNewBestTime: isNewBestTime, tierRecord: cur };
    }

    return {
      getAll: function () { return records; },
      getForTier: function (id) { return records[id] || { bestScore: 0, bestTime: null, bestGrade: null, runs: 0 }; },
      recordVictory: recordVictory,
      setPreviewRecords: function (previewMap) { records = normalize(previewMap); }
    };
  };

  // ---- Live Sortie Feats Tracker + Lifetime Collection (localStorage) ----
  SS.createFeatsTracker = function () {
    var unlocked = {}, unlockOrder = [], lifetime = {};
    var thermalTicks = 0, thermalIndices = {}, distinctThermals = 0;
    var stalledInStorm = false, enteredStorm = false, maxSpeedKmh = 0, bestStreak = 0, bonusTotal = 0;

    (function loadLifetime() {
      var stored = readStorage(STORAGE_KEYS.feats, {});
      for (var k = 0; k < FEATS_CATALOG.length; k++) {
        if (stored && stored[FEATS_CATALOG[k].id]) lifetime[FEATS_CATALOG[k].id] = true;
      }
    })();

    function reset() {
      unlocked = {}; unlockOrder = []; thermalTicks = 0; thermalIndices = {};
      distinctThermals = 0; stalledInStorm = enteredStorm = false; maxSpeedKmh = bestStreak = bonusTotal = 0;
    }

    function unlock(id, skipPersist) {
      if (unlocked[id] || !FEAT_BY_ID[id]) return null;
      var feat = FEAT_BY_ID[id];
      unlocked[id] = true; unlockOrder.push(id); bonusTotal += feat.bonus;
      if (!skipPersist && !lifetime[id]) { lifetime[id] = true; writeStorage(STORAGE_KEYS.feats, lifetime); }
      return feat;
    }

    function pushIf(arr, id) { var f = unlock(id); if (f) arr.push(f); }

    function onFlightStep(state) {
      var newly = [];
      if (!state) return newly;
      var spd = (state.speed || 0) * 3.6;
      if (spd > maxSpeedKmh) maxSpeedKmh = spd;
      if (!state.onGround && spd >= 265) pushIf(newly, 'SPEED_DEMON');
      if (state.inStorm) { enteredStorm = true; if (state.isStalling) stalledInStorm = true; }
      return newly;
    }

    function onRingPassed(ringEv, smokeMode) {
      var newly = [];
      if (!ringEv) return newly;
      if (ringEv.combo && ringEv.combo > bestStreak) bestStreak = ringEv.combo;
      if (smokeMode && smokeMode.id > 0) pushIf(newly, 'SMOKE_SHOW');
      if (ringEv.combo >= 3) pushIf(newly, 'PERFECT_TRIO');
      if (ringEv.ringNumber >= 8 && !stalledInStorm) pushIf(newly, 'STORM_CLEAN');
      return newly;
    }

    function onStarCollected(stars) { var n = []; if (stars >= 12) pushIf(n, 'STARLIGHT_12'); return n; }

    function onThermalTick(idx) {
      var newly = []; thermalTicks++;
      if (idx !== undefined && idx >= 0 && !thermalIndices[idx]) { thermalIndices[idx] = true; distinctThermals++; }
      if (thermalTicks >= 2 || distinctThermals >= 2) pushIf(newly, 'THERMAL_CHAIN');
      return newly;
    }

    function onVictoryPreGrade(opts) {
      var newly = [];
      if (!opts) return newly;
      if (opts.rivalDelta !== undefined && opts.rivalDelta <= 0) pushIf(newly, 'RIVAL_SPLIT');
      if (opts.ringsCleared >= 8 && !stalledInStorm) pushIf(newly, 'STORM_CLEAN');
      var papiOk = opts.papiWhites === 2 || opts.landingRating === 'BUTTER TOUCHDOWN' || (opts.touchdownKmh <= 185 && opts.touchdownSink <= 7.0 && opts.headingErr <= 18);
      if (papiOk) pushIf(newly, 'PAPI_ON_SLOPE');
      if (opts.fuelPct !== undefined && opts.fuelPct <= 35) pushIf(newly, 'RESERVE_FINISH');
      return newly;
    }

    function setUnlocked(ids, persist) {
      reset();
      if (!ids) return;
      for (var k = 0; k < ids.length; k++) unlock(ids[k], !persist);
    }

    function setLifetimePreview(ids) {
      lifetime = {};
      if (!ids) return;
      for (var k = 0; k < ids.length; k++) if (FEAT_BY_ID[ids[k]]) lifetime[ids[k]] = true;
    }

    function getListWithStatus(useLifetime) {
      var out = [], src = useLifetime ? lifetime : unlocked;
      for (var j = 0; j < FEATS_CATALOG.length; j++) {
        var c = FEATS_CATALOG[j];
        out.push({ id: c.id, code: c.code, icon: c.icon, name: c.name, shortName: c.shortName, desc: c.desc, bonus: c.bonus, unlocked: !!src[c.id] });
      }
      return out;
    }

    function getLifetimeCount() {
      var n = 0;
      for (var j = 0; j < FEATS_CATALOG.length; j++) if (lifetime[FEATS_CATALOG[j].id]) n++;
      return n;
    }

    return {
      CATALOG: FEATS_CATALOG, TOTAL_FEATS: FEATS_CATALOG.length,
      reset: reset, unlock: unlock, onFlightStep: onFlightStep, onRingPassed: onRingPassed,
      onStarCollected: onStarCollected, onThermalTick: onThermalTick,
      onSkimTick: function () { var f = unlock('CANYON_SKIM'); return f ? [f] : []; },
      onNearMiss: function () { var f = unlock('CLIFF_SHAVE'); return f ? [f] : []; },
      onRivalPass: function () { var f = unlock('RIVAL_SPLIT'); return f ? [f] : []; },
      onVictoryPreGrade: onVictoryPreGrade,
      onVictoryGrade: function (g) { var f = g === 'S' ? unlock('S_GRADE_ACE') : null; return f ? [f] : []; },
      setUnlocked: setUnlocked, setLifetimePreview: setLifetimePreview,
      getListWithStatus: getListWithStatus, getLifetimeCount: getLifetimeCount,
      getUnlockedCount: function () { return unlockOrder.length; },
      getTotalCount: function () { return FEATS_CATALOG.length; },
      getBonusTotal: function () { return bonusTotal; },
      isUnlocked: function (id) { return !!unlocked[id]; },
      hadStormEntry: function () { return enteredStorm; }
    };
  };
})();
