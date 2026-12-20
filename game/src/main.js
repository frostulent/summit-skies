/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Main Game Loop, Camera Rig & Shot Staging
   Initializes the Three.js r128 WebGLRenderer (sRGBEncoding + ACES filmic
   tone mapping), binds keyboard & mouse controls, orchestrates all flight
   subsystems (physics, 12-ring course, 3 named legs, holographic Ghost Rival
   KESTREL-02, living alpine world, airshow smoke/lens-flare/fireworks VFX,
   PAPI glide-slope, riveted cockpit + tactical minimap HUD, WebAudio synth),
   and stages deterministic ?shot=cover|cockpit|valley|victory renders.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var TIME_LIMIT_SECONDS = 240; // 4-minute sortie limit

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function getShotModeFromURL() {
    try {
      var params = new URLSearchParams(window.location.search);
      var shot = (params.get('shot') || '').toLowerCase();
      if (shot === 'cover' || shot === 'cockpit' || shot === 'valley' || shot === 'victory') {
        return shot;
      }
    } catch (err) {
      // Ignore query parsing failure on unusual file:// wrappers
    }
    return null;
  }

  function computeGrade(score, elapsedSeconds, starsCollected, totalStars, landingRating) {
    var gradePts = 0;
    if (score >= 12000) gradePts += 4;
    else if (score >= 9500) gradePts += 3;
    else if (score >= 7200) gradePts += 2;
    else gradePts += 1;

    if (elapsedSeconds <= 145) gradePts += 2;
    else if (elapsedSeconds <= 190) gradePts += 1;

    if (landingRating === 'BUTTER TOUCHDOWN') gradePts += 2;
    else if (landingRating === 'SMOOTH LANDING') gradePts += 1;

    if (starsCollected >= Math.floor(totalStars * 0.50)) gradePts += 1;

    if (gradePts >= 8) return 'S';
    if (gradePts >= 6) return 'A';
    if (gradePts >= 4) return 'B';
    return 'C';
  }

  // ------------------------------------------------------------------------
  // Bootstrap Application
  // ------------------------------------------------------------------------
  function init() {
    var viewport = document.getElementById('viewport');
    var shotMode = getShotModeFromURL();

    var renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!shotMode
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    viewport.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.4,
      15000
    );

    // ---- Instantiate Game Subsystems ----
    var audio = SS.createAudio();
    var terrain = SS.createTerrain(scene);
    var aircraft = SS.createAircraft(scene);
    var physics = SS.createFlightPhysics(terrain, aircraft.GEAR_HEIGHT);
    var course = SS.createCourse(scene, terrain);
    var worldLife = SS.createWorldLife(scene, terrain);
    var effects = SS.createEffects(scene, terrain);
    var rival = SS.createGhostRival(scene, terrain, course);
    var hud = SS.createHUD(course.TOTAL_STARS);

    var gameState = {
      mode: 'title',       // 'title' | 'playing' | 'pause' | 'victory' | 'defeat'
      cameraMode: 'chase', // 'chase' | 'cockpit'
      score: 0,
      timeRemaining: TIME_LIMIT_SECONDS,
      elapsedFlight: 0,
      worldTime: 0,
      currentLegId: 1,
      shotFrozen: !!shotMode
    };

    var input = {
      pitchUp: false,
      pitchDown: false,
      rollLeft: false,
      rollRight: false,
      throttleUp: false,
      brake: false,
      mouseX: 0,
      mouseY: 0,
      mouseActive: false
    };

    var camPosSmooth = new THREE.Vector3();
    var camLookSmooth = new THREE.Vector3();
    var camUpSmooth = new THREE.Vector3(0, 1, 0);
    var camInitialized = false;

    var tmpOffset = new THREE.Vector3();
    var tmpTarget = new THREE.Vector3();
    var tmpUp = new THREE.Vector3();
    var tmpForward = new THREE.Vector3();
    var tmpNozzle = new THREE.Vector3();
    var tmpSide = new THREE.Vector3();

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
      var isCockpit = gameState.cameraMode === 'cockpit';

      if (isCockpit) {
        tmpOffset.set(0, 0.90, -0.78).applyQuaternion(st.quaternion);
        camera.position.copy(st.position).add(tmpOffset);

        tmpForward.set(0, -0.02, -1).applyQuaternion(st.quaternion);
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

      var speedStretch = clamp((st.speed - 35) / 50, 0, 1) * 2.5;
      tmpOffset.set(0, 4.35, 15.2 + speedStretch).applyQuaternion(st.quaternion);
      var desiredPos = tmpTarget.copy(st.position).add(tmpOffset);

      var camGroundY = terrain.getHeightAt(desiredPos.x, desiredPos.z);
      if (desiredPos.y < camGroundY + 3.2) {
        desiredPos.y = camGroundY + 3.2;
      }

      tmpForward.set(0, 0.06, -1).applyQuaternion(st.quaternion);
      var desiredLook = new THREE.Vector3().copy(st.position).addScaledVector(tmpForward, 42);

      var bankTilt = st.roll * 0.52;
      var desiredUp = new THREE.Vector3(-Math.sin(bankTilt), Math.cos(bankTilt), 0);
      desiredUp.applyAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw);

      if (snap || !camInitialized) {
        camPosSmooth.copy(desiredPos);
        camLookSmooth.copy(desiredLook);
        camUpSmooth.copy(desiredUp);
        camInitialized = true;
      } else {
        var posAlpha = 1 - Math.exp(-dt * 7.8);
        var lookAlpha = 1 - Math.exp(-dt * 11.5);
        camPosSmooth.lerp(desiredPos, posAlpha);
        camLookSmooth.lerp(desiredLook, lookAlpha);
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

    function updateTitleCamera(elapsedTime) {
      // Sweeping golden-hour canyon flyover overlooking river, balloons, Jinyun Hamlet & sunset peaks
      var sweepZ = -1040 - Math.sin(elapsedTime * 0.12) * 120;
      var cx = terrain.getCanyonCenterX(sweepZ);
      var camX = cx + Math.sin(elapsedTime * 0.18) * 65 - 35;
      var camY = terrain.getCanyonFloorElevation(sweepZ) + 178 + Math.sin(elapsedTime * 0.28) * 8;

      camera.position.set(camX, camY, sweepZ + 170);
      camera.up.set(0, 1, 0);
      camera.lookAt(
        terrain.getCanyonCenterX(sweepZ - 760),
        terrain.getCanyonFloorElevation(sweepZ - 760) + 138,
        sweepZ - 760
      );
    }

    function updateVictoryCamera(elapsedTime) {
      var st = physics.state;
      var sway = Math.sin(elapsedTime * 0.26) * 1.0;
      camera.position.set(
        st.position.x + 15.6 + sway,
        st.position.y + 3.9,
        st.position.z + 17.6
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(st.position.x + 5.8, st.position.y + 3.6, st.position.z - 34.0);
    }

    function syncAircraftMesh() {
      aircraft.root.position.copy(physics.state.position);
      aircraft.root.quaternion.copy(physics.state.quaternion);
    }

    // ---- Sortie Start / Restart / Victory / Defeat ----
    function startSortie() {
      var wasFrozen = gameState.shotFrozen;
      audio.unlock();
      gameState.shotFrozen = false;
      gameState.mode = 'playing';
      gameState.score = 0;
      gameState.timeRemaining = TIME_LIMIT_SECONDS;
      gameState.elapsedFlight = 0;
      gameState.currentLegId = 1;

      course.reset();
      physics.resetToValleyStrip(0.78);
      syncAircraftMesh();
      aircraft.resetTrails();
      effects.resetAll(aircraft.getSmokeNozzleWorldPos(tmpNozzle));
      rival.reset();
      applyCameraMode('chase');
      camInitialized = false;
      updateFlightCamera(0.016, true);

      hud.clearToasts();
      hud.setModeScreen('playing');
      hud.pushToast('LEG 1 · VALLEY RUN — RACE KESTREL-02 TO THE SUMMIT!');
      if (wasFrozen) {
        lastTimestamp = performance.now();
        requestAnimationFrame(frame);
      }
    }

    function triggerVictory(landingReport) {
      gameState.mode = 'victory';
      var timeBonus = Math.round(gameState.timeRemaining * 15);
      var rivalDelta = gameState.elapsedFlight - rival.PAR_SORTIE_SECONDS;
      var rivalBonus = rivalDelta <= 0 ? 800 : 0;
      var totalScore = gameState.score + landingReport.bonus + timeBonus + rivalBonus;
      gameState.score = totalScore;

      var grade = computeGrade(
        totalScore,
        gameState.elapsedFlight,
        course.getStarsCollected(),
        course.TOTAL_STARS,
        landingReport.rating
      );

      rival.setVisible(false);
      hud.populateVictory({
        grade: grade,
        landingRating: landingReport.rating,
        elapsedSeconds: gameState.elapsedFlight,
        ringsCleared: course.getRingsCleared(),
        maxCombo: course.getMaxCombo(),
        rivalDelta: rivalDelta,
        starsCollected: course.getStarsCollected(),
        totalStars: course.TOTAL_STARS,
        touchdownKmh: landingReport.speedKmh,
        touchdownSink: landingReport.sinkRate,
        score: totalScore
      });
      hud.setModeScreen('victory');
      audio.playVictoryFanfare();
    }

    function triggerDefeat(cause, detail) {
      gameState.mode = 'defeat';
      hud.populateDefeat({
        cause: cause,
        detail: detail,
        ringsCleared: course.getRingsCleared(),
        starsCollected: course.getStarsCollected(),
        elapsedSeconds: gameState.elapsedFlight,
        score: gameState.score
      });
      hud.setModeScreen('defeat');
      audio.playCrash();
    }

    function togglePause() {
      if (gameState.mode === 'playing') {
        gameState.mode = 'pause';
        hud.setModeScreen('pause');
      } else if (gameState.mode === 'pause') {
        gameState.mode = 'playing';
        hud.setModeScreen('playing');
      }
    }

    // ======================================================================
    // Deterministic Screenshot Staging (?shot=cover|cockpit|valley|victory)
    // ======================================================================
    function setupScreenshotPose(mode) {
      gameState.shotFrozen = true;
      gameState.worldTime = 14.5;
      var forcedStorm = 0.0;

      if (mode === 'cover') {
        // POSTER-GRADE HERO COVER:
        // Large, bold crimson/cream/gold hero aircraft banking dynamically in lower-center,
        // sweeping crimson-gold airshow smoke + wingtip vapor, glowing molten-gold Ring 4
        // dead ahead, cyan holographic Ghost Rival banking out the far side of the ring,
        // volumetric sunset god-rays + lens flare, twinkling Upper Bend village lights,
        // glowing hot-air balloons, cliff waterfall, V-bird flock, crisp pine slopes,
        // and clean golden dusk sky with ZERO dark cloud smudge!
        course.setProgressForShot(3, 9, 3);
        var ring = course.rings[3]; // Ring 4 (z = -1810)
        var backDir = ring.normal.clone().negate();
        var rightDir = new THREE.Vector3().crossVectors(ring.normal, new THREE.Vector3(0, 1, 0)).normalize();

        var planePos = ring.position
          .clone()
          .addScaledVector(backDir, 84)
          .addScaledVector(rightDir, 0.2);
        planePos.y -= 5.8;

        physics.setPose({
          x: planePos.x,
          y: planePos.y,
          z: planePos.z,
          yaw: ring.yaw + 0.055,
          pitch: 0.075,
          roll: -0.35,
          speed: 62.5, // ~225 km/h
          throttle: 0.88,
          fuel: 86,
          verticalSpeed: 3.8,
          windX: 3.2,
          windZ: 0.9,
          windDirDeg: 268,
          windKnots: 6,
          gustsEnabled: false,
          inStorm: false
        });

        gameState.mode = 'playing';
        gameState.score = 5850;
        gameState.timeRemaining = 178; // 02:58
        gameState.elapsedFlight = 62;
        forcedStorm = 0.0;

        syncAircraftMesh();
        aircraft.seedTrailsForShot(-0.35, 0.88);
        var camBack = new THREE.Vector3(0, 0, 1).applyQuaternion(physics.state.quaternion);
        var camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.state.quaternion);
        effects.airshowSmoke.seedForShot(
          aircraft.getSmokeNozzleWorldPos(tmpNozzle),
          camBack,
          camRight,
          -0.46,
          1,
          0.95
        );

        // Stage Ghost Rival visibly banking right through/beyond Ring 4 with cyan twin trails!
        rival.setPoseForShot(0.326, -1.4, -0.36);

        applyCameraMode('chase');
        camera.fov = 55;
        camera.updateProjectionMatrix();

        // Poster-grade 3/4 hero chase framing: entire plane clear of bottom/right HUD panels,
        // golden ring dead ahead, sweeping crimson-gold smoke & wingtip vapor trailing lower-left!
        camera.position
          .copy(planePos)
          .addScaledVector(camBack, 16.4)
          .addScaledVector(camRight, -3.2);
        camera.position.y += 4.3;

        var lookPt = ring.position.clone().addScaledVector(rightDir, -1.8);
        lookPt.y += 3.2;
        camera.up.set(-Math.sin(-0.08), Math.cos(-0.08), 0);
        camera.lookAt(lookPt);

        hud.setModeScreen('playing');
      } else if (mode === 'cockpit') {
        // LEG 2 STORM GORGE RIVETED COCKPIT:
        // Riveted gunmetal 5-gauge dashboard + backlit annunciators + anchored 3D pillars
        // + clean translucent prop blur disc + storm canopy raindrops on windshield glass,
        // slanted rain streaks, brooding gorge, glowing Ring 6 & cyan Ghost Rival ahead!
        course.setProgressForShot(5, 14, 4);
        var cRing = course.rings[5]; // Ring 6 (z = -2680)
        var cBack = cRing.normal.clone().negate();
        var cPos = cRing.position.clone().addScaledVector(cBack, 94);
        cPos.y -= 8.8;

        physics.setPose({
          x: cPos.x,
          y: cPos.y,
          z: cPos.z,
          yaw: cRing.yaw + 0.015,
          pitch: 0.085,
          roll: 0.16,
          speed: 58.2, // ~210 km/h
          throttle: 0.84,
          fuel: 74,
          verticalSpeed: 2.8,
          windX: 8.4,
          windZ: 2.0,
          windDirDeg: 278,
          windKnots: 16,
          gustsEnabled: true,
          gustActive: true,
          inStorm: true,
          stormIntensity: 0.62
        });

        gameState.mode = 'playing';
        gameState.score = 8150;
        gameState.timeRemaining = 148; // 02:28
        gameState.elapsedFlight = 92;
        forcedStorm = 0.62;

        syncAircraftMesh();
        effects.airshowSmoke.setMode(1);
        rival.setPoseForShot(0.492, -0.8, 0.24);
        applyCameraMode('cockpit');
        updateFlightCamera(0.016, true);
        hud.setModeScreen('playing');
      } else if (mode === 'valley') {
        // EPIC LIVING ALPINE VALLEY PANORAMA:
        // Large, bold hero aircraft banking high above the river in foreground with sweeping
        // crimson-gold smoke + vapor, overlooking Jinyun Hamlet's glowing chalet lights &
        // stone lantern bridge, cascading cliffside waterfall + mist, 3 colorful glowing
        // hot-air balloons, V-bird flock, spiral thermal column, starlight trail,
        // Ghost Rival racing ahead, golden Ring 3 & warm sunset peaks!
        course.setProgressForShot(2, 5, 2);
        var vRing = course.rings[2]; // Ring 3 (z = -1380)
        var vZ = -1110;
        var vX = terrain.getCanyonCenterX(vZ) - 48;
        var vY = terrain.getCanyonFloorElevation(vZ) + 146;

        physics.setPose({
          x: vX,
          y: vY,
          z: vZ,
          yaw: -0.13,
          pitch: -0.03,
          roll: -0.34,
          speed: 63.0, // ~227 km/h
          throttle: 0.86,
          fuel: 91,
          verticalSpeed: -1.4,
          windX: 2.8,
          windZ: 0.8,
          windDirDeg: 262,
          windKnots: 6,
          inThermal: false,
          inStorm: false
        });

        gameState.mode = 'playing';
        gameState.score = 2650;
        gameState.timeRemaining = 206; // 03:26
        gameState.elapsedFlight = 34;
        forcedStorm = 0.0;

        syncAircraftMesh();
        aircraft.seedTrailsForShot(-0.34, 0.86);
        var vBack = new THREE.Vector3(0, 0, 1).applyQuaternion(physics.state.quaternion);
        var vRight = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.state.quaternion);
        effects.airshowSmoke.seedForShot(
          aircraft.getSmokeNozzleWorldPos(tmpNozzle),
          vBack,
          vRight,
          -0.34,
          1,
          0.92
        );
        rival.setPoseForShot(0.240, +1.6, -0.26);
        applyCameraMode('chase');

        camera.fov = 58;
        camera.updateProjectionMatrix();
        // Hero close-mid panoramic offset framing plane + smoke, Jinyun Hamlet, bridge, balloons, waterfall & Ring 3!
        camera.position.set(vX - 11.8, vY + 8.4, vZ + 22.8);
        camera.up.set(0, 1, 0);
        camera.lookAt(vRing.position.x + 6, vRing.position.y - 12, vRing.position.z - 220);

        hud.setModeScreen('playing');
      } else if (mode === 'victory') {
        // TRIUMPHANT SUMMIT LANDING FINALE:
        // Complete hero aircraft resting cleanly on dark textured Summit Strip (nose-to-tail
        // fully framed on left), glowing cyan/amber edge lights & 4-bulb PAPI lights,
        // sculpted snow-capped layered alpine sunset ridges, twilight stars + shooting star,
        // 3 celebratory fireworks bursts blossoming overhead, and crisp S-grade report card!
        course.setProgressForShot(12, 26, 4);
        var smt = terrain.SUMMIT_RUNWAY;

        physics.setPose({
          x: smt.x - 1.2,
          y: smt.y + aircraft.GEAR_HEIGHT,
          z: smt.zStart - 190,
          yaw: 0.10,
          pitch: 0.01,
          roll: 0.0,
          speed: 0,
          throttle: 0.22,
          fuel: 58,
          onGround: true,
          verticalSpeed: 0,
          inStorm: false
        });

        gameState.mode = 'victory';
        gameState.score = 16450;
        gameState.elapsedFlight = 118; // 01:58 (10s faster than 128s Rival par!)
        gameState.timeRemaining = TIME_LIMIT_SECONDS - 118;
        forcedStorm = 0.0;

        syncAircraftMesh();
        aircraft.resetTrails();
        rival.setVisible(false);
        effects.airshowSmoke.reset(aircraft.getSmokeNozzleWorldPos(tmpNozzle));
        effects.fireworks.stageVictoryShot(smt);
        applyCameraMode('chase');

        camera.fov = 54;
        camera.updateProjectionMatrix();
        var p = physics.state.position;
        camera.position.set(p.x + 16.0, p.y + 4.0, p.z + 17.8);
        camera.up.set(0, 1, 0);
        camera.lookAt(p.x + 5.8, p.y + 3.9, p.z - 34.0);

        hud.populateVictory({
          grade: 'S',
          landingRating: 'BUTTER TOUCHDOWN',
          elapsedSeconds: 118,
          ringsCleared: 12,
          maxCombo: 4,
          rivalDelta: -10.0,
          starsCollected: 26,
          totalStars: course.TOTAL_STARS,
          touchdownKmh: 138,
          touchdownSink: 2.4,
          score: 16450
        });
        hud.setModeScreen('victory');
      }

      // Deterministic settle pass so sky, river, world-life, flare, smoke, PAPI & HUD align perfectly
      var papiInfo = terrain.updatePapiLights(
        mode === 'victory'
          ? new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 34, terrain.SUMMIT_RUNWAY.zStart + 320)
          : physics.state.position
      );
      terrain.update(0.016, gameState.worldTime, camera.position, physics.state.windX, physics.state.position, forcedStorm);
      worldLife.update(0.016, gameState.worldTime, camera.position, forcedStorm);
      course.update(0.016, gameState.worldTime, physics.state.position, physics.state.position, false);
      aircraft.updateVisuals(0.016, gameState.worldTime, physics.state, terrain);
      effects.update(0.0, {
        camera: camera,
        stormMix: forcedStorm,
        isVictory: false
      });

      if (gameState.mode === 'playing') {
        hud.update({
          state: physics.state,
          camera: camera,
          course: course,
          terrain: terrain,
          rival: rival,
          papiInfo: papiInfo,
          smokeMode: effects.airshowSmoke.getMode(),
          score: gameState.score,
          timeRemaining: gameState.timeRemaining,
          worldTime: gameState.worldTime,
          isCockpit: gameState.cameraMode === 'cockpit',
          width: window.innerWidth,
          height: window.innerHeight
        });
      }
    }

    // ======================================================================
    // Event Listeners (Keyboard, Mouse Steering, UI Buttons, Resize)
    // ======================================================================
    function onKeyDown(e) {
      var code = e.code;
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      if (code === 'KeyW' || code === 'ArrowUp') input.pitchDown = true;
      if (code === 'KeyS' || code === 'ArrowDown') input.pitchUp = true;
      if (code === 'KeyA' || code === 'ArrowLeft') input.rollLeft = true;
      if (code === 'KeyD' || code === 'ArrowRight') input.rollRight = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') input.throttleUp = true;
      if (code === 'Space') input.brake = true;

      if (e.repeat) return;

      if (code === 'Enter') {
        if (gameState.mode === 'title' || gameState.mode === 'victory' || gameState.mode === 'defeat') {
          startSortie();
        }
      } else if (code === 'KeyC' && gameState.mode === 'playing') {
        applyCameraMode(gameState.cameraMode === 'chase' ? 'cockpit' : 'chase');
      } else if (code === 'KeyX' && gameState.mode === 'playing') {
        audio.unlock();
        var sm = effects.airshowSmoke.cycleMode();
        audio.playSmokeToggle(sm.id > 0);
        hud.setSmokeMode(sm);
        hud.pushToast('AIRSHOW SMOKE · ' + sm.name, sm.id > 0 ? 'star' : '');
      } else if (code === 'KeyP' || code === 'Escape') {
        if (gameState.mode === 'playing' || gameState.mode === 'pause') {
          togglePause();
        }
      } else if (code === 'KeyR') {
        if (gameState.mode !== 'title') {
          startSortie();
        }
      } else if (code === 'KeyM') {
        audio.unlock();
        var isMuted = audio.toggleMute();
        hud.setMuted(isMuted);
      }
    }

    function onKeyUp(e) {
      var code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') input.pitchDown = false;
      if (code === 'KeyS' || code === 'ArrowDown') input.pitchUp = false;
      if (code === 'KeyA' || code === 'ArrowLeft') input.rollLeft = false;
      if (code === 'KeyD' || code === 'ArrowRight') input.rollRight = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') input.throttleUp = false;
      if (code === 'Space') input.brake = false;
    }

    function onMouseMove(e) {
      if (gameState.mode !== 'playing' || gameState.shotFrozen) return;
      var nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      var ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      input.mouseX = clamp(nx, -1, 1);
      input.mouseY = clamp(ny, -1, 1);
      input.mouseActive = true;
    }

    function onMouseLeave() {
      input.mouseActive = false;
      input.mouseX = 0;
      input.mouseY = 0;
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseleave', onMouseLeave);

    window.addEventListener('resize', function () {
      var w = window.innerWidth;
      var h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (gameState.shotFrozen) {
        renderer.render(scene, camera);
      }
    });

    document.getElementById('btn-start').addEventListener('click', startSortie);
    document.getElementById('btn-resume').addEventListener('click', togglePause);
    document.getElementById('btn-pause-restart').addEventListener('click', startSortie);
    document.getElementById('btn-fly-again').addEventListener('click', startSortie);
    document.getElementById('btn-retry').addEventListener('click', startSortie);

    // ---- Initial Mode Setup ----
    if (shotMode) {
      setupScreenshotPose(shotMode);
      renderer.render(scene, camera);
    } else {
      physics.resetToValleyStrip(0.22);
      syncAircraftMesh();
      course.reset();
      rival.setPoseForShot(0.24, 0, -0.22);
      hud.setModeScreen('title');
      updateTitleCamera(0);
    }

    // ======================================================================
    // Main Animation Loop
    // ======================================================================
    var lastTimestamp = performance.now();

    function frame(now) {
      if (gameState.shotFrozen) {
        return;
      }
      requestAnimationFrame(frame);

      var dt = clamp((now - lastTimestamp) / 1000, 0.001, 0.05);
      lastTimestamp = now;

      if (gameState.mode === 'title') {
        gameState.worldTime += dt;
        updateTitleCamera(gameState.worldTime);
        terrain.update(dt, gameState.worldTime, camera.position, 0, camera.position, 0);
        worldLife.update(dt, gameState.worldTime, camera.position, 0);
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        effects.update(dt, { camera: camera, stormMix: 0, isVictory: false });
        audio.update(dt, physics.state, false, false);
        renderer.render(scene, camera);
        return;
      }

      if (gameState.mode === 'pause') {
        audio.update(dt, physics.state, false, false);
        renderer.render(scene, camera);
        return;
      }

      if (gameState.mode === 'playing') {
        gameState.worldTime += dt;
        gameState.elapsedFlight += dt;
        gameState.timeRemaining = Math.max(0, TIME_LIMIT_SECONDS - gameState.elapsedFlight);

        if (gameState.timeRemaining <= 0) {
          triggerDefeat(
            'TIME EXPIRED',
            'Twilight faded before the aircraft reached the summit runway. Keep airspeed high through the canyon.'
          );
          renderer.render(scene, camera);
          return;
        }

        var thermalInfo = course.checkThermalLift(physics.state.position);
        var physRes = physics.step(
          dt,
          input,
          course.getRingsCleared(),
          gameState.worldTime,
          thermalInfo
        );
        syncAircraftMesh();

        if (physRes.thermalBonusTick) {
          gameState.score += 120;
          audio.playThermalChime();
          hud.pushToast('▲ THERMAL LIFT +120', 'star');
        }
        if (physRes.skimBonusTick) {
          gameState.score += 75;
          audio.playSkimTick();
          hud.pushToast('⚡ CANYON SKIM +75');
        }
        if (physRes.nearMissTick) {
          gameState.score += 100;
          audio.playNearMiss();
          hud.pushToast('✦ CLIFF NEAR MISS +100', 'nearmiss');
        }

        if (physRes.event === 'touchdown') {
          audio.playTouchdown();
          hud.pushToast(physRes.landingReport.rating + ' +' + physRes.landingReport.bonus, 'perfect');
        } else if (physRes.event === 'victory') {
          triggerVictory(physRes.landingReport);
          renderer.render(scene, camera);
          return;
        } else if (physRes.event === 'defeat') {
          triggerDefeat(physRes.cause, physRes.detail);
          renderer.render(scene, camera);
          return;
        }

        var courseEv = course.update(
          dt,
          gameState.worldTime,
          physics.state.prevPosition,
          physics.state.position,
          true
        );

        if (courseEv.ringPassed) {
          var rp = courseEv.ringPassed;
          gameState.score += rp.points;
          audio.playRingPass(rp.ringNumber, rp.perfect, rp.combo);
          effects.spawnShockwave(rp.position, rp.yaw, rp.radius, rp.perfect);
          var qualityTag = rp.perfect
            ? (rp.combo >= 2 ? ' PERFECT ×' + rp.combo + ' +' : ' PERFECT +')
            : ' GOOD +';
          hud.pushToast(
            'RING ' + String(rp.ringNumber).padStart(2, '0') + qualityTag + rp.points,
            rp.perfect ? 'perfect' : ''
          );
          if (courseEv.allRingsComplete) {
            hud.pushToast('ALL 12 RINGS CLEARED · FOLLOW PAPI TO SUMMIT!', 'star');
          }
        }

        var activeLeg = course.getLegForProgress(course.getRingsCleared(), physics.state.position.z);
        if (activeLeg && activeLeg.id !== gameState.currentLegId) {
          gameState.currentLegId = activeLeg.id;
          hud.pushToast(activeLeg.code + ' · ' + activeLeg.name, 'star');
        }

        if (courseEv.starCollected) {
          gameState.score += 150;
          physics.addFuel(4.5);
          audio.playStarlight();
          hud.pushToast('✦ STARLIGHT +150 · +5% FUEL', 'star');
        }

        // Update Holographic Ghost Rival
        var rivalEv = rival.update(dt, gameState.elapsedFlight, physics.state.position, true);
        if (rivalEv.passedRival) {
          gameState.score += 250;
          audio.playRivalPass();
          hud.pushToast('🏁 PASSED KESTREL-02! +250', 'perfect');
        }

        // Update Camera, Terrain, PAPI Lights, World Life, Aircraft, VFX, Audio & HUD
        updateFlightCamera(dt, false);
        var papiInfo = terrain.updatePapiLights(physics.state.position);
        var stormState = terrain.update(
          dt,
          gameState.worldTime,
          camera.position,
          physics.state.windX,
          physics.state.position
        );
        if (stormState && stormState.lightningFlash) {
          audio.playThunder();
        }
        worldLife.update(dt, gameState.worldTime, camera.position, stormState ? stormState.stormIntensity : 0);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);

        tmpSide.set(1, 0, 0).applyQuaternion(physics.state.quaternion).normalize();
        effects.update(dt, {
          camera: camera,
          stormMix: stormState ? stormState.stormIntensity : 0,
          isVictory: false,
          tailPos: aircraft.getSmokeNozzleWorldPos(tmpNozzle),
          sideVec: tmpSide,
          isAirborne: !physics.state.onGround,
          speed: physics.state.speed
        });

        audio.update(dt, physics.state, true, gameState.cameraMode === 'cockpit');

        hud.update({
          state: physics.state,
          camera: camera,
          course: course,
          terrain: terrain,
          rival: rival,
          papiInfo: papiInfo,
          smokeMode: effects.airshowSmoke.getMode(),
          score: gameState.score,
          timeRemaining: gameState.timeRemaining,
          worldTime: gameState.worldTime,
          isCockpit: gameState.cameraMode === 'cockpit',
          width: window.innerWidth,
          height: window.innerHeight
        });

        renderer.render(scene, camera);
        return;
      }

      if (gameState.mode === 'victory') {
        gameState.worldTime += dt;
        updateVictoryCamera(gameState.worldTime);
        terrain.update(dt, gameState.worldTime, camera.position, 0, physics.state.position, 0);
        worldLife.update(dt, gameState.worldTime, camera.position, 0);
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        effects.update(dt, {
          camera: camera,
          stormMix: 0,
          isVictory: true,
          onFireworkPop: audio.playFireworkPop
        });
        audio.update(dt, physics.state, false, false);
        renderer.render(scene, camera);
        return;
      }

      gameState.worldTime += dt;
      terrain.update(dt, gameState.worldTime, camera.position, 0, physics.state.position, 0);
      worldLife.update(dt, gameState.worldTime, camera.position, 0);
      audio.update(dt, physics.state, false, false);
      renderer.render(scene, camera);
    }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
