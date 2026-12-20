/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Main Game Loop, Camera Rig, Leg Select & Refits
   Initializes Three.js r128 WebGLRenderer (sRGB + ACES filmic tone mapping),
   hydrates the title loadout from SS.MANIFEST, wires keyboard/mouse controls,
   orchestrates all flight subsystems (physics, 12-ring course, 3 named legs
   & 3 weather fronts, 9 airframe refits via 7/8/9 or click, Leg Select on
   4/5/6, 3-tier Ghost Rival KESTREL, 12 flight feats + localStorage records,
   living alpine world, VFX, 4-light PAPI, cockpit HUD, and WebAudio synth).
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util.clamp;
  var TIME_LIMIT_SECONDS = SS.MANIFEST.TITLE.timeLimitSec;

  function getShotModeFromURL() {
    try {
      var shot = (new URLSearchParams(window.location.search).get('shot') || '').toLowerCase();
      if (shot === 'cover' || shot === 'cockpit' || shot === 'title' || shot === 'valley' || shot === 'victory') return shot;
    } catch (err) { /* ignore unusual file:// wrappers */ }
    return null;
  }

  function computeGrade(score, elapsedSeconds, starsCollected, totalStars, landingRating) {
    var pts = score >= 12000 ? 4 : score >= 9500 ? 3 : score >= 7200 ? 2 : 1;
    pts += elapsedSeconds <= 145 ? 2 : elapsedSeconds <= 190 ? 1 : 0;
    pts += landingRating === 'BUTTER TOUCHDOWN' ? 2 : landingRating === 'SMOOTH LANDING' ? 1 : 0;
    if (starsCollected >= Math.floor(totalStars * 0.50)) pts += 1;
    return pts >= 8 ? 'S' : pts >= 6 ? 'A' : pts >= 4 ? 'B' : 'C';
  }

  function init() {
    var viewport = document.getElementById('viewport');
    var shotMode = getShotModeFromURL();

    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!shotMode });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    viewport.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.4, 15000);

    var audio = SS.createAudio();
    var terrain = SS.createTerrain(scene);
    var aircraft = SS.createAircraft(scene);
    var physics = SS.createFlightPhysics(terrain, aircraft.GEAR_HEIGHT);
    var course = SS.createCourse(scene, terrain);
    var worldLife = SS.createWorldLife(scene, terrain);
    var effects = SS.createEffects(scene, terrain);
    var rival = SS.createGhostRival(scene, terrain, course);
    var feats = SS.createFeatsTracker();
    var records = SS.createRecordsStore();
    var hud = SS.createHUD(course.TOTAL_STARS);

    var gameState = {
      mode: 'title', cameraMode: 'chase', selectedTier: 'ace', selectedLivery: 'scarlet',
      selectedTitleRefit: 'light_frame', activeRefits: [], pendingRefitLeg: 0, offeredRefitLegs: {},
      refitMods: {}, startLegId: 1, isPractice: false, score: 0, timeRemaining: TIME_LIMIT_SECONDS,
      elapsedFlight: 0, worldTime: 0, currentLegId: 1,
      lastPapiInfo: { lights: [true, true, false, false], angleDeg: 4.8, whites: 2 },
      shotFrozen: !!shotMode
    };

    hud.initFromManifest(SS.MANIFEST, records.getAll(), feats.getListWithStatus(true), feats.getLifetimeCount());

    function getRefitsForLeg(legId) {
      return (SS.MANIFEST.REFITS || []).filter(function (r) { return r.leg === legId; });
    }
    function getRefitById(refitId) {
      var list = SS.MANIFEST.REFITS || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === refitId) return list[i];
      return list[0] || null;
    }
    function applyCombinedRefitMods() {
      var c = { accelMult: 1, maxSpeedBonus: 0, fuelBurnMult: 1, gustResist: 0, stallDelta: 0, rollAuthBonus: 0, thermalLiftMult: 1, brakeMult: 1, landingForgive: 1, starFuelBonus: 0, ringScoreBonus: 0 };
      var multK = ['accelMult', 'fuelBurnMult', 'thermalLiftMult', 'brakeMult', 'landingForgive'];
      var addK = ['maxSpeedBonus', 'stallDelta', 'rollAuthBonus', 'starFuelBonus', 'ringScoreBonus'];
      for (var i = 0; i < gameState.activeRefits.length; i++) {
        var m = gameState.activeRefits[i].mods || {};
        for (var j = 0; j < multK.length; j++) if (m[multK[j]]) c[multK[j]] *= m[multK[j]];
        for (var k = 0; k < addK.length; k++) if (m[addK[k]]) c[addK[k]] += m[addK[k]];
        if (m.gustResist) c.gustResist = 1 - (1 - c.gustResist) * (1 - m.gustResist);
      }
      gameState.refitMods = c;
      physics.setRefitModifiers(c);
    }
    function selectTitleRefit(refitId) {
      var rf = getRefitById(refitId);
      if (!rf || rf.leg !== 1) rf = getRefitsForLeg(1)[0];
      if (!rf) return null;
      gameState.selectedTitleRefit = rf.id;
      hud.setTitleRefitDisplay(rf);
      return rf;
    }
    function equipRefit(refitId, silent) {
      var rf = getRefitById(refitId);
      if (!rf) return null;
      gameState.activeRefits = gameState.activeRefits.filter(function (r) { return r.leg !== rf.leg; });
      gameState.activeRefits.push(rf);
      gameState.activeRefits.sort(function (a, b) { return a.leg - b.leg; });
      applyCombinedRefitMods();
      if (!silent && rf.mods && rf.mods.instantFuel) physics.addFuel(rf.mods.instantFuel);
      if (gameState.pendingRefitLeg === rf.leg) { gameState.pendingRefitLeg = 0; hud.setRefitOffer(0, null); }
      hud.setActiveRefits(gameState.activeRefits);
      if (!silent) { audio.playRefitSelect(); hud.pushToast('⚙ REFIT · ' + rf.name + ' (' + rf.stat + ')', 'star'); }
      return rf;
    }
    function openRefitOffer(legId) {
      if (legId < 2 || gameState.offeredRefitLegs[legId]) return;
      var choices = getRefitsForLeg(legId);
      if (!choices.length) return;
      gameState.offeredRefitLegs[legId] = true; gameState.pendingRefitLeg = legId;
      hud.setRefitOffer(legId, choices); audio.playRefitPrompt();
    }

    function selectRivalTier(tierId) {
      var tier = rival.setTier(tierId);
      gameState.selectedTier = tier.id;
      hud.setTierDisplay(tier);
      return tier;
    }

    function selectAircraftLivery(liveryId) {
      var liv = aircraft.setLivery(liveryId);
      gameState.selectedLivery = liv.id;
      hud.setLiveryDisplay(liv);
      return liv;
    }

    function handleNewFeats(list, silent) {
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        gameState.score += list[i].bonus;
        if (!silent) { audio.playFeatUnlock(); hud.pushFeatToast(list[i]); }
      }
      hud.renderTitleFeats(feats.getListWithStatus(true), feats.getLifetimeCount());
    }

    function scaledPoints(basePts) { return Math.round(basePts * rival.getScoreMultiplier()); }

    selectRivalTier(gameState.selectedTier);
    selectAircraftLivery(gameState.selectedLivery);
    selectTitleRefit(gameState.selectedTitleRefit);

    var input = { pitchUp: false, pitchDown: false, rollLeft: false, rollRight: false, throttleUp: false, brake: false, mouseX: 0, mouseY: 0, mouseActive: false };
    var camPosSmooth = new THREE.Vector3(), camLookSmooth = new THREE.Vector3(), camUpSmooth = new THREE.Vector3(0, 1, 0), camInitialized = false;
    var tmpOffset = new THREE.Vector3(), tmpTarget = new THREE.Vector3(), tmpUp = new THREE.Vector3();
    var tmpForward = new THREE.Vector3(), tmpNozzle = new THREE.Vector3(), tmpSide = new THREE.Vector3();

    function applyCameraMode(mode) {
      gameState.cameraMode = mode;
      var isCockpit = mode === 'cockpit';
      aircraft.setCockpitView(isCockpit);
      hud.setCockpitMode(isCockpit);
      camera.fov = isCockpit ? 66 : 60;
      camera.updateProjectionMatrix();
    }

    function updateFlightCamera(dt, snap) {
      var st = physics.state;
      if (gameState.cameraMode === 'cockpit') {
        tmpOffset.set(0, 1.04, -0.82).applyQuaternion(st.quaternion);
        camera.position.copy(st.position).add(tmpOffset);
        tmpForward.set(0, -0.025, -1).applyQuaternion(st.quaternion);
        tmpTarget.copy(camera.position).addScaledVector(tmpForward, 140);
        tmpUp.set(0, 1, 0).applyQuaternion(st.quaternion);
        if ((st.isStalling || st.inStorm) && !gameState.shotFrozen) {
          var j = st.isStalling ? 0.04 : 0.012;
          camera.position.x += Math.sin(gameState.worldTime * 47) * j;
          camera.position.y += Math.cos(gameState.worldTime * 41) * j;
        }
        camera.up.copy(tmpUp);
        camera.lookAt(tmpTarget);
        return;
      }

      tmpOffset.set(0, 4.35, 15.2 + clamp((st.speed - 35) / 50, 0, 1) * 2.5).applyQuaternion(st.quaternion);
      var desiredPos = tmpTarget.copy(st.position).add(tmpOffset);
      var camGroundY = terrain.getHeightAt(desiredPos.x, desiredPos.z);
      if (desiredPos.y < camGroundY + 3.2) desiredPos.y = camGroundY + 3.2;

      tmpForward.set(0, 0.06, -1).applyQuaternion(st.quaternion);
      var desiredLook = new THREE.Vector3().copy(st.position).addScaledVector(tmpForward, 42);
      var bankTilt = st.roll * 0.52;
      var desiredUp = new THREE.Vector3(-Math.sin(bankTilt), Math.cos(bankTilt), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw);

      if (snap || !camInitialized) {
        camPosSmooth.copy(desiredPos); camLookSmooth.copy(desiredLook); camUpSmooth.copy(desiredUp); camInitialized = true;
      } else {
        camPosSmooth.lerp(desiredPos, 1 - Math.exp(-dt * 7.8));
        camLookSmooth.lerp(desiredLook, 1 - Math.exp(-dt * 11.5));
        camUpSmooth.lerp(desiredUp, 1 - Math.exp(-dt * 6.5)).normalize();
      }
      camera.position.copy(camPosSmooth);
      if (st.isStalling && !gameState.shotFrozen) {
        camera.position.x += Math.sin(gameState.worldTime * 39) * 0.14;
        camera.position.y += Math.cos(gameState.worldTime * 33) * 0.14;
      }
      camera.up.copy(camUpSmooth);
      camera.lookAt(camLookSmooth);
    }

    function updateTitleCamera(t) {
      var sweepZ = -1040 - Math.sin(t * 0.12) * 120;
      camera.position.set(terrain.getCanyonCenterX(sweepZ) + Math.sin(t * 0.18) * 65 - 35, terrain.getCanyonFloorElevation(sweepZ) + 178 + Math.sin(t * 0.28) * 8, sweepZ + 170);
      camera.up.set(0, 1, 0);
      camera.lookAt(terrain.getCanyonCenterX(sweepZ - 760), terrain.getCanyonFloorElevation(sweepZ - 760) + 138, sweepZ - 760);
    }

    function updateVictoryCamera(t) {
      var p = physics.state.position;
      camera.position.set(p.x + 21.0 + Math.sin(t * 0.26) * 0.8, p.y + 4.9, p.z + 23.8);
      camera.up.set(0, 1, 0);
      camera.lookAt(p.x + 10.6, p.y + 4.6, p.z - 28.0);
    }

    function syncAircraftMesh() {
      aircraft.root.position.copy(physics.state.position);
      aircraft.root.quaternion.copy(physics.state.quaternion);
    }

    function getLegConfig(legId) {
      var legs = SS.MANIFEST.LEGS;
      for (var i = 0; i < legs.length; i++) if (legs[i].id === legId) return legs[i];
      return legs[0];
    }

    // ---- Full Sortie & Leg Select Practice Start (Keys 4 / 5 / 6) ----
    function startSortie(legId) {
      var targetLeg = getLegConfig(legId || 1);
      var wasFrozen = gameState.shotFrozen;
      audio.unlock();
      hud.setTitleDocked(false);
      gameState.shotFrozen = false;
      gameState.mode = 'playing';
      gameState.startLegId = targetLeg.id;
      gameState.isPractice = !!targetLeg.airStart;
      gameState.score = 0;
      gameState.timeRemaining = TIME_LIMIT_SECONDS;
      gameState.elapsedFlight = 0;
      gameState.currentLegId = targetLeg.id;
      gameState.activeRefits = [];
      gameState.pendingRefitLeg = 0;
      gameState.offeredRefitLegs = { 1: true };

      feats.reset();
      selectRivalTier(gameState.selectedTier);
      selectAircraftLivery(gameState.selectedLivery);
      hud.setRefitOffer(0, null);
      equipRefit(gameState.selectedTitleRefit, true);

      if (targetLeg.airStart) {
        var entryRing = course.rings[targetLeg.startRingIndex];
        var startPos = entryRing.position.clone().addScaledVector(entryRing.normal.clone().negate(), targetLeg.approachDist || 175);
        startPos.y = Math.max(startPos.y + 4, terrain.getHeightAt(startPos.x, startPos.z) + 46);
        course.setProgress(targetLeg.startRingIndex, targetLeg.startStars || 0, 0);
        physics.setPose({
          x: startPos.x, y: startPos.y, z: startPos.z, yaw: entryRing.yaw, pitch: 0.02, roll: 0,
          speed: targetLeg.startSpeed || 60, throttle: targetLeg.startThrottle || 0.84, fuel: targetLeg.startFuel || 78,
          inStorm: !!targetLeg.storm, stormIntensity: targetLeg.storm ? 0.65 : 0, gustsEnabled: true
        });
        syncAircraftMesh();
        aircraft.seedTrails(0, 0.55, 11.0);
        effects.resetAll(aircraft.getSmokeNozzleWorldPos(tmpNozzle));
        rival.setCourseState(targetLeg.rivalProgress || 0.35, -0.5, 0, null, physics.state.position);
      } else {
        course.reset();
        physics.resetToValleyStrip(0.78);
        syncAircraftMesh();
        aircraft.resetTrails();
        effects.resetAll(aircraft.getSmokeNozzleWorldPos(tmpNozzle));
        rival.reset(0);
      }

      applyCameraMode('chase');
      camInitialized = false;
      updateFlightCamera(0.016, true);
      camera.updateMatrixWorld(true);
      var curTier = rival.getTier();
      hud.clearToasts();
      hud.setModeScreen('playing');
      hud.update({
        state: physics.state, camera: camera, course: course, terrain: terrain, rival: rival, feats: feats,
        papiInfo: terrain.updatePapiLights(physics.state.position), smokeMode: effects.airshowSmoke.getMode(),
        score: gameState.score, timeRemaining: gameState.timeRemaining, worldTime: gameState.worldTime,
        isCockpit: false, width: window.innerWidth, height: window.innerHeight
      });
      hud.pushToast(
        targetLeg.airStart
          ? targetLeg.code + ' PRACTICE · ' + targetLeg.name + ' · ' + targetLeg.frontIcon + ' ' + targetLeg.frontName
          : 'LEG 1 · VALLEY RUN · ' + targetLeg.frontIcon + ' ' + targetLeg.frontName + ' — RACE ' + curTier.callsign,
        targetLeg.airStart ? 'star' : ''
      );
      if (targetLeg.id >= 2) openRefitOffer(targetLeg.id);
      if (wasFrozen) { lastTimestamp = performance.now(); requestAnimationFrame(frame); }
    }

    function returnToTitle() {
      var wasFrozen = gameState.shotFrozen;
      gameState.shotFrozen = false;
      gameState.mode = 'title';
      hud.setTitleDocked(false);
      hud.clearToasts();
      gameState.pendingRefitLeg = 0;
      hud.setRefitOffer(0, null);
      hud.updateTierRecords(records.getAll());
      hud.renderTitleFeats(feats.getListWithStatus(true), feats.getLifetimeCount());
      applyCameraMode('chase');
      physics.resetToValleyStrip(0.22);
      syncAircraftMesh();
      course.reset();
      rival.setCourseState(0.24, 0, -0.22);
      hud.setModeScreen('title');
      updateTitleCamera(gameState.worldTime);
      if (wasFrozen) { lastTimestamp = performance.now(); requestAnimationFrame(frame); }
    }

    function triggerVictory(landingReport) {
      gameState.mode = 'victory';
      var tier = rival.getTier(), liv = aircraft.getLivery();
      var rivalDelta = gameState.elapsedFlight - rival.getParSeconds();
      gameState.score += scaledPoints(landingReport.bonus) + scaledPoints(gameState.timeRemaining * 15) + (rivalDelta <= 0 ? scaledPoints(800) : 0);

      handleNewFeats(feats.onVictoryPreGrade({
        rivalDelta: rivalDelta, ringsCleared: course.getRingsCleared(),
        papiWhites: gameState.lastPapiInfo ? gameState.lastPapiInfo.whites : 2,
        landingRating: landingReport.rating, touchdownKmh: landingReport.speedKmh,
        touchdownSink: landingReport.sinkRate, headingErr: landingReport.headingErr || 0, fuelPct: physics.state.fuel
      }), true);

      var grade = computeGrade(gameState.score, gameState.elapsedFlight, course.getStarsCollected(), course.TOTAL_STARS, landingReport.rating);
      handleNewFeats(feats.onVictoryGrade(grade), true);

      var recRes = records.recordVictory(tier.id, gameState.score, gameState.elapsedFlight, grade, gameState.isPractice);
      hud.updateTierRecords(records.getAll());
      hud.renderTitleFeats(feats.getListWithStatus(true), feats.getLifetimeCount());

      rival.setVisible(false);
      gameState.pendingRefitLeg = 0;
      hud.setRefitOffer(0, null);
      hud.populateVictory({
        grade: grade, landingRating: landingReport.rating, elapsedSeconds: gameState.elapsedFlight,
        ringsCleared: course.getRingsCleared(), maxCombo: course.getMaxCombo(), rivalDelta: rivalDelta,
        tierLabel: tier.label, tierMult: tier.scoreMult, liveryName: liv.name,
        starsCollected: course.getStarsCollected(), totalStars: course.TOTAL_STARS,
        touchdownKmh: landingReport.speedKmh, touchdownSink: landingReport.sinkRate,
        score: gameState.score, isPractice: gameState.isPractice,
        isNewRecord: recRes.isNewRecord, tierRecord: recRes.tierRecord,
        featsList: feats.getListWithStatus(false), refitsTaken: gameState.activeRefits.slice()
      });
      hud.setModeScreen('victory');
      audio.playVictoryFanfare();
    }

    function triggerDefeat(cause, detail) {
      gameState.mode = 'defeat';
      gameState.pendingRefitLeg = 0;
      hud.setRefitOffer(0, null);
      hud.populateDefeat({
        cause: cause, detail: detail, ringsCleared: course.getRingsCleared(),
        featsUnlocked: feats.getUnlockedCount(), starsCollected: course.getStarsCollected(),
        elapsedSeconds: gameState.elapsedFlight, score: gameState.score
      });
      hud.setModeScreen('defeat');
      audio.playCrash();
    }

    function togglePause() {
      if (gameState.mode === 'playing') { gameState.mode = 'pause'; hud.setModeScreen('pause'); }
      else if (gameState.mode === 'pause') { gameState.mode = 'playing'; hud.setModeScreen('playing'); }
    }

    // ---- Keyboard, Mouse & Loadout Listeners ----
    var KEY_MAP = { KeyW: 'pitchDown', ArrowUp: 'pitchDown', KeyS: 'pitchUp', ArrowDown: 'pitchUp', KeyA: 'rollLeft', ArrowLeft: 'rollLeft', KeyD: 'rollRight', ArrowRight: 'rollRight', ShiftLeft: 'throttleUp', ShiftRight: 'throttleUp', Space: 'brake' };
    var TIER_KEYS = { Digit1: 'rookie', Numpad1: 'rookie', Digit2: 'ace', Numpad2: 'ace', Digit3: 'legend', Numpad3: 'legend' };
    var LEG_KEYS = { Digit4: 1, Numpad4: 1, Digit5: 2, Numpad5: 2, Digit6: 3, Numpad6: 3 };
    var REFIT_KEYS = { Digit7: 0, Numpad7: 0, Digit8: 1, Numpad8: 1, Digit9: 2, Numpad9: 2 };

    window.addEventListener('keydown', function (e) {
      var code = e.code;
      if (code === 'Space' || code.indexOf('Arrow') === 0) e.preventDefault();
      if (KEY_MAP[code]) input[KEY_MAP[code]] = true;
      if (e.repeat) return;

      if (code === 'Enter' && (gameState.mode === 'title' || gameState.mode === 'victory' || gameState.mode === 'defeat')) {
        e.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        startSortie(gameState.mode === 'title' ? 1 : gameState.startLegId);
      } else if (gameState.mode === 'title' && TIER_KEYS[code]) {
        selectRivalTier(TIER_KEYS[code]);
      } else if (gameState.mode === 'title' && LEG_KEYS[code]) {
        startSortie(LEG_KEYS[code]);
      } else if (gameState.mode === 'title' && REFIT_KEYS[code] !== undefined) {
        var tChoices = getRefitsForLeg(1);
        if (tChoices[REFIT_KEYS[code]]) selectTitleRefit(tChoices[REFIT_KEYS[code]].id);
      } else if (gameState.mode === 'playing' && gameState.pendingRefitLeg > 0 && REFIT_KEYS[code] !== undefined) {
        var fChoices = getRefitsForLeg(gameState.pendingRefitLeg);
        if (fChoices[REFIT_KEYS[code]]) { audio.unlock(); equipRefit(fChoices[REFIT_KEYS[code]].id, false); }
      } else if (gameState.mode === 'title' && (code === 'KeyQ' || code === 'KeyE')) {
        selectAircraftLivery(aircraft.cycleLivery(code === 'KeyQ' ? -1 : 1).id);
      } else if (code === 'KeyC' && gameState.mode === 'playing') {
        applyCameraMode(gameState.cameraMode === 'chase' ? 'cockpit' : 'chase');
      } else if (code === 'KeyX' && gameState.mode === 'playing') {
        audio.unlock();
        var sm = effects.airshowSmoke.cycleMode();
        audio.playSmokeToggle(sm.id > 0);
        hud.setSmokeMode(sm);
        hud.pushToast('AIRSHOW SMOKE · ' + sm.name, sm.id > 0 ? 'star' : '');
      } else if ((code === 'KeyP' || code === 'Escape') && (gameState.mode === 'playing' || gameState.mode === 'pause')) {
        togglePause();
      } else if (code === 'KeyR' && gameState.mode !== 'title') {
        startSortie(gameState.startLegId);
      } else if (code === 'KeyM') {
        audio.unlock(); hud.setMuted(audio.toggleMute());
      }
    });

    window.addEventListener('keyup', function (e) { if (KEY_MAP[e.code]) input[KEY_MAP[e.code]] = false; });
    window.addEventListener('mousemove', function (e) {
      if (gameState.mode !== 'playing' || gameState.shotFrozen) return;
      input.mouseX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
      input.mouseY = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1);
      input.mouseActive = true;
    });
    window.addEventListener('mouseleave', function () { input.mouseActive = false; input.mouseX = input.mouseY = 0; });
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (gameState.shotFrozen) renderer.render(scene, camera);
    });

    function bindClick(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); }
    bindClick('btn-start', function () { startSortie(1); });
    bindClick('btn-resume', togglePause);
    bindClick('btn-pause-restart', function () { startSortie(gameState.startLegId); });
    bindClick('btn-pause-title', returnToTitle);
    bindClick('btn-fly-again', function () { startSortie(gameState.startLegId); });
    bindClick('btn-vic-title', returnToTitle);
    bindClick('btn-retry', function () { startSortie(gameState.startLegId); });
    bindClick('btn-def-title', returnToTitle);

    document.querySelectorAll('#title-leg-cards .leg-card').forEach(function (el) {
      el.addEventListener('click', function () { startSortie(parseInt(this.getAttribute('data-leg'), 10) || 1); this.blur(); });
    });
    document.querySelectorAll('#tier-selector .tier-btn').forEach(function (el) {
      el.addEventListener('click', function () { selectRivalTier(this.getAttribute('data-tier')); this.blur(); });
    });
    document.querySelectorAll('#livery-selector .livery-btn').forEach(function (el) {
      el.addEventListener('click', function () { selectAircraftLivery(this.getAttribute('data-livery')); this.blur(); });
    });
    document.querySelectorAll('#refit-selector .refit-btn').forEach(function (el) {
      el.addEventListener('click', function () { selectTitleRefit(this.getAttribute('data-refit')); this.blur(); });
    });
    var hudRefitPicker = document.getElementById('hud-refit-picker');
    if (hudRefitPicker) {
      hudRefitPicker.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('.refit-choice-btn') : null;
        if (btn && gameState.mode === 'playing') {
          audio.unlock();
          equipRefit(btn.getAttribute('data-refit'), false);
          btn.blur();
        }
      });
    }

    // ---- Initial Mode Setup ----
    if (shotMode && SS.stageShot) {
      SS.stageShot(shotMode, {
        scene: scene, camera: camera, renderer: renderer, terrain: terrain, aircraft: aircraft,
        physics: physics, course: course, worldLife: worldLife, effects: effects, rival: rival,
        feats: feats, records: records, hud: hud, gameState: gameState,
        selectRivalTier: selectRivalTier, selectAircraftLivery: selectAircraftLivery,
        selectTitleRefit: selectTitleRefit, equipRefit: equipRefit, openRefitOffer: openRefitOffer,
        syncAircraftMesh: syncAircraftMesh, applyCameraMode: applyCameraMode,
        updateFlightCamera: updateFlightCamera, TIME_LIMIT_SECONDS: TIME_LIMIT_SECONDS
      });
      renderer.render(scene, camera);
    } else {
      physics.resetToValleyStrip(0.22);
      syncAircraftMesh();
      course.reset();
      rival.setCourseState(0.24, 0, -0.22);
      hud.setModeScreen('title');
      updateTitleCamera(0);
    }

    // ---- Main Animation Loop ----
    var lastTimestamp = performance.now();

    function frame(now) {
      if (gameState.shotFrozen) return;
      requestAnimationFrame(frame);
      var dt = clamp((now - lastTimestamp) / 1000, 0.001, 0.05);
      lastTimestamp = now;

      if (gameState.mode === 'pause') { audio.update(dt, physics.state, false, false); renderer.render(scene, camera); return; }

      gameState.worldTime += dt;

      if (gameState.mode === 'playing') {
        gameState.elapsedFlight += dt;
        gameState.timeRemaining = Math.max(0, TIME_LIMIT_SECONDS - gameState.elapsedFlight);
        if (gameState.timeRemaining <= 0) {
          triggerDefeat('TIME EXPIRED', 'Twilight faded before the aircraft reached the summit runway. Keep airspeed high through the canyon.');
          renderer.render(scene, camera); return;
        }

        var thermalInfo = course.checkThermalLift(physics.state.position);
        var physRes = physics.step(dt, input, course.getRingsCleared(), gameState.worldTime, thermalInfo);
        syncAircraftMesh();
        handleNewFeats(feats.onFlightStep(physics.state));

        if (physRes.thermalBonusTick) { var thPts = scaledPoints(120); gameState.score += thPts; audio.playThermalChime(); hud.pushToast('▲ THERMAL LIFT +' + thPts, 'star'); handleNewFeats(feats.onThermalTick(thermalInfo.thermalIndex)); }
        if (physRes.skimBonusTick) { var skPts = scaledPoints(75); gameState.score += skPts; audio.playSkimTick(); hud.pushToast('⚡ CANYON SKIM +' + skPts); handleNewFeats(feats.onSkimTick()); }
        if (physRes.nearMissTick) { var nmPts = scaledPoints(100); gameState.score += nmPts; audio.playNearMiss(); hud.pushToast('✦ CLIFF NEAR MISS +' + nmPts, 'nearmiss'); handleNewFeats(feats.onNearMiss()); }

        if (physRes.event === 'touchdown') { audio.playTouchdown(); hud.pushToast(physRes.landingReport.rating + ' +' + scaledPoints(physRes.landingReport.bonus), 'perfect'); }
        else if (physRes.event === 'victory') { triggerVictory(physRes.landingReport); renderer.render(scene, camera); return; }
        else if (physRes.event === 'defeat') { triggerDefeat(physRes.cause, physRes.detail); renderer.render(scene, camera); return; }

        var courseEv = course.update(dt, gameState.worldTime, physics.state.prevPosition, physics.state.position, true);
        if (courseEv.ringPassed) {
          var rp = courseEv.ringPassed, ringPts = scaledPoints(Math.round(rp.points * (1 + (gameState.refitMods.ringScoreBonus || 0))));
          gameState.score += ringPts;
          audio.playRingPass(rp.ringNumber, rp.perfect, rp.combo);
          effects.spawnShockwave(rp.position, rp.yaw, rp.radius, rp.perfect);
          hud.pushToast('RING ' + String(rp.ringNumber).padStart(2, '0') + (rp.perfect ? (rp.combo >= 2 ? ' PERFECT ×' + rp.combo + ' +' : ' PERFECT +') : ' GOOD +') + ringPts, rp.perfect ? 'perfect' : '');
          handleNewFeats(feats.onRingPassed(rp, effects.airshowSmoke.getMode()));
          if (courseEv.allRingsComplete) hud.pushToast('ALL 12 RINGS CLEARED · FOLLOW PAPI TO SUMMIT', 'star');
        }

        var activeLeg = course.getLegForProgress(course.getRingsCleared(), physics.state.position.z);
        if (activeLeg && activeLeg.id !== gameState.currentLegId) {
          gameState.currentLegId = activeLeg.id;
          hud.pushToast(activeLeg.code + ' · ' + activeLeg.name + ' · ' + activeLeg.frontIcon + ' ' + activeLeg.frontName, 'star');
          if (activeLeg.id >= 2) openRefitOffer(activeLeg.id);
        }

        if (courseEv.starCollected) {
          var starPts = scaledPoints(150), starFuel = 4.5 + (gameState.refitMods.starFuelBonus || 0);
          gameState.score += starPts; physics.addFuel(starFuel); audio.playStarlight();
          hud.pushToast('✦ STARLIGHT +' + starPts + ' · +' + Math.round(starFuel) + '% FUEL', 'star');
          handleNewFeats(feats.onStarCollected(course.getStarsCollected()));
        }

        var rivalEv = rival.update(dt, gameState.elapsedFlight, physics.state.position, true);
        if (rivalEv.passedRival) {
          var passPts = scaledPoints(250); gameState.score += passPts; audio.playRivalPass();
          hud.pushToast('🏁 PASSED ' + rival.state.name + ' +' + passPts, 'perfect');
          handleNewFeats(feats.onRivalPass());
        }

        updateFlightCamera(dt, false);
        var papiInfo = terrain.updatePapiLights(physics.state.position);
        gameState.lastPapiInfo = papiInfo;
        var stormState = terrain.update(dt, gameState.worldTime, camera.position, physics.state.windX, physics.state.position);
        if (stormState && stormState.lightningFlash) audio.playThunder();
        worldLife.update(dt, gameState.worldTime, camera.position, stormState ? stormState.stormIntensity : 0);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);

        tmpSide.set(1, 0, 0).applyQuaternion(physics.state.quaternion).normalize();
        effects.update(dt, { camera: camera, stormMix: stormState ? stormState.stormIntensity : 0, isVictory: false, tailPos: aircraft.getSmokeNozzleWorldPos(tmpNozzle), sideVec: tmpSide, isAirborne: !physics.state.onGround, speed: physics.state.speed });
        audio.update(dt, physics.state, true, gameState.cameraMode === 'cockpit');

        hud.update({
          state: physics.state, camera: camera, course: course, terrain: terrain, rival: rival, feats: feats,
          papiInfo: papiInfo, smokeMode: effects.airshowSmoke.getMode(), score: gameState.score,
          timeRemaining: gameState.timeRemaining, worldTime: gameState.worldTime,
          isCockpit: gameState.cameraMode === 'cockpit', width: window.innerWidth, height: window.innerHeight
        });
        renderer.render(scene, camera);
        return;
      }

      if (gameState.mode === 'title') {
        updateTitleCamera(gameState.worldTime);
        terrain.update(dt, gameState.worldTime, camera.position, 0, camera.position, 0);
        worldLife.update(dt, gameState.worldTime, camera.position, 0);
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        effects.update(dt, { camera: camera, stormMix: 0, isVictory: false });
      } else if (gameState.mode === 'victory') {
        updateVictoryCamera(gameState.worldTime);
        terrain.update(dt, gameState.worldTime, camera.position, 0, physics.state.position, 0);
        worldLife.update(dt, gameState.worldTime, camera.position, 0);
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        effects.update(dt, { camera: camera, stormMix: 0, isVictory: true, onFireworkPop: audio.playFireworkPop });
      } else {
        terrain.update(dt, gameState.worldTime, camera.position, 0, physics.state.position, 0);
        worldLife.update(dt, gameState.worldTime, camera.position, 0);
      }
      audio.update(dt, physics.state, false, false);
      renderer.render(scene, camera);
    }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
