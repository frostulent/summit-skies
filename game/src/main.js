/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Main Game Loop, Camera Rig & Shot Staging
   Initializes the Three.js r128 WebGLRenderer (sRGBEncoding + ACES filmic
   tone mapping), binds keyboard & mouse controls, manages game states,
   three named sortie legs (Valley Run, Storm Gorge, Summit Approach),
   thermal lift, fuel consumption, PERFECT ring combos, canyon skimming,
   smooth chase & cockpit cameras, and deterministic ?shot= staging.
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

    // ---- WebGL Renderer (Three.js r128) ----
    var renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!shotMode
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    viewport.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.4,
      14000
    );

    // ---- Instantiate Game Subsystems ----
    var audio = SS.createAudio();
    var terrain = SS.createTerrain(scene);
    var aircraft = SS.createAircraft(scene);
    var physics = SS.createFlightPhysics(terrain, aircraft.GEAR_HEIGHT);
    var course = SS.createCourse(scene, terrain);
    var hud = SS.createHUD(course.TOTAL_STARS);

    // ---- Core Game State ----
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

    // ---- Input State (Keyboard + Mouse) ----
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

    // ---- Smooth Camera Rig Vectors ----
    var camPosSmooth = new THREE.Vector3();
    var camLookSmooth = new THREE.Vector3();
    var camUpSmooth = new THREE.Vector3(0, 1, 0);
    var camInitialized = false;

    var tmpOffset = new THREE.Vector3();
    var tmpTarget = new THREE.Vector3();
    var tmpUp = new THREE.Vector3();
    var tmpForward = new THREE.Vector3();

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

      // Smooth Banking Chase Camera
      var speedStretch = clamp((st.speed - 35) / 50, 0, 1) * 2.6;
      tmpOffset.set(0, 4.65, 16.2 + speedStretch).applyQuaternion(st.quaternion);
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
      var sweepZ = -120 - Math.sin(elapsedTime * 0.14) * 100;
      var cx = terrain.getCanyonCenterX(sweepZ);
      var camX = cx + Math.sin(elapsedTime * 0.22) * 85 + 65;
      var camY = terrain.getCanyonFloorElevation(sweepZ) + 135 + Math.sin(elapsedTime * 0.3) * 10;

      camera.position.set(camX, camY, sweepZ + 220);
      camera.up.set(0, 1, 0);
      camera.lookAt(
        terrain.getCanyonCenterX(sweepZ - 760),
        terrain.getCanyonFloorElevation(sweepZ - 760) + 95,
        sweepZ - 760
      );
    }

    function updateVictoryCamera(elapsedTime) {
      var st = physics.state;
      var sway = Math.sin(elapsedTime * 0.28) * 1.1;
      camera.position.set(
        st.position.x + 12.6 + sway,
        st.position.y + 3.6,
        st.position.z + 15.2
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(st.position.x + 3.4, st.position.y + 2.8, st.position.z - 32.0);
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
      applyCameraMode('chase');
      camInitialized = false;
      updateFlightCamera(0.016, true);

      hud.clearToasts();
      hud.setModeScreen('playing');
      hud.pushToast('LEG 1 · VALLEY RUN — FULL THROTTLE TO TAKE OFF');
      if (wasFrozen) {
        lastTimestamp = performance.now();
        requestAnimationFrame(frame);
      }
    }

    function triggerVictory(landingReport) {
      gameState.mode = 'victory';
      var timeBonus = Math.round(gameState.timeRemaining * 15);
      var totalScore = gameState.score + landingReport.bonus + timeBonus;
      gameState.score = totalScore;

      var grade = computeGrade(
        totalScore,
        gameState.elapsedFlight,
        course.getStarsCollected(),
        course.TOTAL_STARS,
        landingReport.rating
      );

      hud.populateVictory({
        grade: grade,
        landingRating: landingReport.rating,
        elapsedSeconds: gameState.elapsedFlight,
        ringsCleared: course.getRingsCleared(),
        maxCombo: course.getMaxCombo(),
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
        // Heroic Golden-Hour Canyon Chase Cover:
        // Banked scarlet/cream/gold aircraft in lower-right foreground, large glowing
        // molten-gold Ring 4 ahead slightly left-of-center, sunset-sparkling river winding
        // below, dark pine slopes, stratified mountain walls, rising thermal column,
        // soft warm dusk sprite clouds & glowing orange sunset horizon!
        course.setProgressForShot(3, 9, 3);
        var ring = course.rings[3]; // Ring 4 (z = -1810, crisp golden Valley Run finale)
        var backDir = ring.normal.clone().negate();
        var rightDir = new THREE.Vector3().crossVectors(ring.normal, new THREE.Vector3(0, 1, 0)).normalize();

        var planePos = ring.position
          .clone()
          .addScaledVector(backDir, 84)
          .addScaledVector(rightDir, 2.4);
        planePos.y -= 5.2;

        physics.setPose({
          x: planePos.x,
          y: planePos.y,
          z: planePos.z,
          yaw: ring.yaw + 0.06,
          pitch: 0.065,
          roll: -0.34, // Dynamic crisp right bank showing top wing livery & glossy canopy
          speed: 61.5, // ~221 km/h
          throttle: 0.86,
          fuel: 86,
          verticalSpeed: 3.6,
          windX: 3.2,
          windZ: 0.9,
          windDirDeg: 268,
          windKnots: 6,
          gustsEnabled: false,
          inStorm: false
        });

        gameState.mode = 'playing';
        gameState.score = 5450;
        gameState.timeRemaining = 178; // 02:58
        gameState.elapsedFlight = 62;
        forcedStorm = 0.0;

        syncAircraftMesh();
        aircraft.seedTrailsForShot(-0.34, 0.86);
        applyCameraMode('chase');

        camera.fov = 58;
        camera.updateProjectionMatrix();
        var camBack = new THREE.Vector3(0, 0, 1).applyQuaternion(physics.state.quaternion);
        var camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.state.quaternion);
        camera.position
          .copy(planePos)
          .addScaledVector(camBack, 18.2)
          .addScaledVector(camRight, -1.6);
        camera.position.y += 5.4;

        var lookPt = ring.position.clone().addScaledVector(rightDir, -6.2);
        lookPt.y += 1.4;
        camera.up.set(-Math.sin(-0.11), Math.cos(-0.11), 0);
        camera.lookAt(lookPt);

        hud.setModeScreen('playing');
      } else if (mode === 'cockpit') {
        // Leg 2 Storm Gorge Cockpit View:
        // Lit 5-gauge dashboard + 3D windshield pillars + crimson/gold nose & prop blur,
        // storm clouds & slanted rain streaks around the cockpit, glowing molten-gold
        // Ring 6 dead ahead, LEG 2 STORM GORGE banner, live storm crosswind & fuel!
        course.setProgressForShot(5, 14, 4);
        var cRing = course.rings[5]; // Ring 6 (z = -2680, heart of Storm Gorge)
        var cBack = cRing.normal.clone().negate();
        var cPos = cRing.position.clone().addScaledVector(cBack, 98);
        cPos.y -= 9.5;

        physics.setPose({
          x: cPos.x,
          y: cPos.y,
          z: cPos.z,
          yaw: cRing.yaw + 0.018,
          pitch: 0.09,
          roll: 0.16,
          speed: 57.8, // ~208 km/h
          throttle: 0.82,
          fuel: 74,
          verticalSpeed: 2.6,
          windX: 8.2,
          windZ: 2.0,
          windDirDeg: 278,
          windKnots: 16,
          gustsEnabled: true,
          gustActive: true,
          inStorm: true,
          stormIntensity: 0.56
        });

        gameState.mode = 'playing';
        gameState.score = 7850;
        gameState.timeRemaining = 148; // 02:28
        gameState.elapsedFlight = 92;
        forcedStorm = 0.56;

        syncAircraftMesh();
        applyCameraMode('cockpit');
        updateFlightCamera(0.016, true);
        hud.setModeScreen('playing');
      } else if (mode === 'valley') {
        // High Sweeping Dusk Valley Panorama:
        // Winding sunset-sparkling river with rocky/sandy banks, patchwork emerald/olive
        // meadows, dense dark pines, shaded stratified mountain ridges & snow peaks,
        // rising spiral thermal updraft column on sunlit slope, soft dusk clouds & hero plane!
        course.setProgressForShot(2, 5, 2);
        var vRing = course.rings[2]; // Ring 3 (z = -1380)
        var vZ = -960;
        var vX = terrain.getCanyonCenterX(vZ) - 56;
        var vY = terrain.getCanyonFloorElevation(vZ) + 168;

        physics.setPose({
          x: vX,
          y: vY,
          z: vZ,
          yaw: -0.10,
          pitch: -0.02,
          roll: -0.24,
          speed: 62.5, // ~225 km/h
          throttle: 0.86,
          fuel: 91,
          verticalSpeed: -1.6,
          windX: 2.8,
          windZ: 0.8,
          windDirDeg: 262,
          windKnots: 6,
          inThermal: false,
          inStorm: false
        });

        gameState.mode = 'playing';
        gameState.score = 2450;
        gameState.timeRemaining = 206; // 03:26
        gameState.elapsedFlight = 34;
        forcedStorm = 0.0;

        syncAircraftMesh();
        aircraft.seedTrailsForShot(-0.24, 0.82);
        applyCameraMode('chase');

        camera.fov = 64;
        camera.updateProjectionMatrix();
        camera.position.set(vX - 18, vY + 14, vZ + 38);
        camera.up.set(0, 1, 0);
        camera.lookAt(vRing.position.x + 18, vRing.position.y + 4, vRing.position.z - 250);

        hud.setModeScreen('playing');
      } else if (mode === 'victory') {
        // Heroic Summit Runway Victory Shot:
        // Hero-lit aircraft resting cleanly on the wet-sheen dark summit strip with glowing
        // cyan & amber edge lights, ground blob shadow, open western alpine vista of layered
        // snow peaks, blazing orange sunset & soft rosy clouds behind — zero blank wall!
        course.setProgressForShot(12, 26, 4);
        var smt = terrain.SUMMIT_RUNWAY;

        physics.setPose({
          x: smt.x - 1.5,
          y: smt.y + aircraft.GEAR_HEIGHT,
          z: smt.zStart - 190,
          yaw: 0.08,
          pitch: 0.01,
          roll: 0.0,
          speed: 0,
          throttle: 0.20,
          fuel: 58,
          onGround: true,
          verticalSpeed: 0,
          inStorm: false
        });

        gameState.mode = 'victory';
        gameState.score = 14850;
        gameState.elapsedFlight = 118; // 01:58
        gameState.timeRemaining = TIME_LIMIT_SECONDS - 118;
        forcedStorm = 0.0;

        syncAircraftMesh();
        aircraft.resetTrails();
        applyCameraMode('chase');

        camera.fov = 56;
        camera.updateProjectionMatrix();
        var p = physics.state.position;
        camera.position.set(p.x + 12.8, p.y + 3.4, p.z + 15.0);
        camera.up.set(0, 1, 0);
        camera.lookAt(p.x + 3.6, p.y + 3.1, p.z - 34.0);

        hud.populateVictory({
          grade: 'S',
          landingRating: 'BUTTER TOUCHDOWN',
          elapsedSeconds: 118,
          ringsCleared: 12,
          maxCombo: 4,
          starsCollected: 26,
          totalStars: course.TOTAL_STARS,
          touchdownKmh: 138,
          touchdownSink: 2.4,
          score: 14850
        });
        hud.setModeScreen('victory');
      }

      // Deterministic visual settle pass so sky, river, storm rain, rings, thermals, shadow & HUD align
      terrain.update(0.016, gameState.worldTime, camera.position, physics.state.windX, physics.state.position, forcedStorm);
      course.update(0.016, gameState.worldTime, physics.state.position, physics.state.position, false);
      aircraft.updateVisuals(0.016, gameState.worldTime, physics.state, terrain);

      if (gameState.mode === 'playing') {
        hud.update({
          state: physics.state,
          camera: camera,
          course: course,
          terrain: terrain,
          score: gameState.score,
          timeRemaining: gameState.timeRemaining,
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
      hud.setModeScreen('title');
      updateTitleCamera(0);
    }

    // ======================================================================
    // Animation Loop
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
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        audio.update(dt, physics.state, false);
        renderer.render(scene, camera);
        return;
      }

      if (gameState.mode === 'pause') {
        audio.update(dt, physics.state, false);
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

        // Check thermal updraft column beneath/around aircraft
        var thermalInfo = course.checkThermalLift(physics.state.position);

        // Step Flight Physics (with thermals, wind/storm, fuel, and terrain skim)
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

        if (physRes.event === 'touchdown') {
          audio.playTouchdown();
          hud.pushToast(physRes.landingReport.rating + ' +' + physRes.landingReport.bonus);
        } else if (physRes.event === 'victory') {
          triggerVictory(physRes.landingReport);
          renderer.render(scene, camera);
          return;
        } else if (physRes.event === 'defeat') {
          triggerDefeat(physRes.cause, physRes.detail);
          renderer.render(scene, camera);
          return;
        }

        // Step Course Rings, Starlight Fuel Pickups & Thermals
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
          var qualityTag = rp.perfect
            ? (rp.combo >= 2 ? ' PERFECT ×' + rp.combo + ' +' : ' PERFECT +')
            : ' GOOD +';
          hud.pushToast('RING ' + String(rp.ringNumber).padStart(2, '0') + qualityTag + rp.points);
          if (courseEv.allRingsComplete) {
            hud.pushToast('ALL 12 RINGS CLEARED · LAND ON SUMMIT!', 'star');
          }
        }

        // Announce Named Leg Transitions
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

        // Update Camera, World, Storm Front, Aircraft FX, Audio & HUD
        updateFlightCamera(dt, false);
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
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        audio.update(dt, physics.state, true);

        hud.update({
          state: physics.state,
          camera: camera,
          course: course,
          terrain: terrain,
          score: gameState.score,
          timeRemaining: gameState.timeRemaining,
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
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state, terrain);
        audio.update(dt, physics.state, false);
        renderer.render(scene, camera);
        return;
      }

      gameState.worldTime += dt;
      terrain.update(dt, gameState.worldTime, camera.position, 0, physics.state.position, 0);
      audio.update(dt, physics.state, false);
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
