/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Main Game Loop, Camera Rig & Shot Staging
   Initializes the Three.js r128 WebGLRenderer (sRGBEncoding + ACES filmic
   tone mapping), binds keyboard & mouse controls, manages game states
   (title, playing, pause, victory, defeat), smooth chase & cockpit cameras,
   scoring/grading, and deterministic ?shot=cover|cockpit|valley|victory.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var TIME_LIMIT_SECONDS = 240; // 4-minute sortie limit

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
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
    if (score >= 10500) gradePts += 4;
    else if (score >= 8800) gradePts += 3;
    else if (score >= 7000) gradePts += 2;
    else gradePts += 1;

    if (elapsedSeconds <= 145) gradePts += 2;
    else if (elapsedSeconds <= 190) gradePts += 1;

    if (landingRating === 'BUTTER TOUCHDOWN') gradePts += 2;
    else if (landingRating === 'SMOOTH LANDING') gradePts += 1;

    if (starsCollected >= Math.floor(totalStars * 0.55)) gradePts += 1;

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
    renderer.toneMappingExposure = 1.12;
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
      mode: 'title', // 'title' | 'playing' | 'pause' | 'victory' | 'defeat'
      cameraMode: 'chase', // 'chase' | 'cockpit'
      score: 0,
      timeRemaining: TIME_LIMIT_SECONDS,
      elapsedFlight: 0,
      worldTime: 0,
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
        // Seated inside the cockpit with unobstructed view over red-and-white nose cowling & prop
        tmpOffset.set(0, 0.90, -0.78).applyQuaternion(st.quaternion);
        camera.position.copy(st.position).add(tmpOffset);

        tmpForward.set(0, -0.02, -1).applyQuaternion(st.quaternion);
        tmpTarget.copy(camera.position).addScaledVector(tmpForward, 140);
        tmpUp.set(0, 1, 0).applyQuaternion(st.quaternion);

        // Subtle stall / gust cockpit rattle
        if (st.isStalling && !gameState.shotFrozen) {
          camera.position.x += Math.sin(gameState.worldTime * 47) * 0.04;
          camera.position.y += Math.cos(gameState.worldTime * 41) * 0.04;
        }

        camera.up.copy(tmpUp);
        camera.lookAt(tmpTarget);
        return;
      }

      // Smooth Banking Chase Camera
      var speedStretch = clamp((st.speed - 35) / 50, 0, 1) * 2.6;
      tmpOffset.set(0, 4.65, 16.2 + speedStretch).applyQuaternion(st.quaternion);
      var desiredPos = tmpTarget.copy(st.position).add(tmpOffset);

      // Keep chase cam safely above canyon ground
      var camGroundY = terrain.getHeightAt(desiredPos.x, desiredPos.z);
      if (desiredPos.y < camGroundY + 3.2) {
        desiredPos.y = camGroundY + 3.2;
      }

      tmpForward.set(0, 0.06, -1).applyQuaternion(st.quaternion);
      var desiredLook = new THREE.Vector3().copy(st.position).addScaledVector(tmpForward, 42);

      // Bank camera gently (55% of aircraft roll) so turns feel dynamic & grounded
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
      // Sweeping dusk valley showcase camera overlooking valley strip, sapphire river, rings & sunset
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
      // Heroic 3/4 sunset showcase framing plane on the left half of summit runway, looking north into twilight
      var st = physics.state;
      var sway = Math.sin(elapsedTime * 0.28) * 1.4;
      camera.position.set(
        st.position.x + 11.4 + sway,
        st.position.y + 4.2,
        st.position.z + 14.8
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(st.position.x + 3.0, st.position.y + 2.2, st.position.z - 24.0);
    }

    // ---- Sync Aircraft Mesh to Physics Transform ----
    function syncAircraftMesh() {
      aircraft.root.position.copy(physics.state.position);
      aircraft.root.quaternion.copy(physics.state.quaternion);
    }

    // ---- Sortie Start / Restart / Victory / Defeat ----
    function startSortie() {
      audio.unlock();
      gameState.shotFrozen = false;
      gameState.mode = 'playing';
      gameState.score = 0;
      gameState.timeRemaining = TIME_LIMIT_SECONDS;
      gameState.elapsedFlight = 0;

      course.reset();
      physics.resetToValleyStrip(0.78);
      syncAircraftMesh();
      aircraft.resetTrails();
      applyCameraMode('chase');
      camInitialized = false;
      updateFlightCamera(0.016, true);

      hud.clearToasts();
      hud.setModeScreen('playing');
      hud.pushToast('VALLEY STRIP · FULL THROTTLE TO TAKE OFF');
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

      if (mode === 'cover') {
        // Mid-canyon chase view: plane banked gracefully, huge glowing Ring 6 dead ahead,
        // winding sapphire river, pine slopes, snow peaks, peach dusk clouds & glowing sunset sky!
        course.setProgressForShot(5, 11);
        var ring = course.rings[5]; // Ring 6
        var backDir = ring.normal.clone().negate();
        var rightDir = new THREE.Vector3().crossVectors(ring.normal, new THREE.Vector3(0, 1, 0)).normalize();

        var planePos = ring.position
          .clone()
          .addScaledVector(backDir, 84)
          .addScaledVector(rightDir, -4);
        planePos.y -= 7.0;

        physics.setPose({
          x: planePos.x,
          y: planePos.y,
          z: planePos.z,
          yaw: ring.yaw - 0.03,
          pitch: 0.075,
          roll: -0.26, // Graceful right bank
          speed: 59.5, // ~214 km/h
          throttle: 0.84,
          verticalSpeed: 3.4,
          gustsEnabled: false
        });

        gameState.mode = 'playing';
        gameState.score = 4650;
        gameState.timeRemaining = 158; // 02:38
        gameState.elapsedFlight = 82;

        syncAircraftMesh();
        aircraft.seedTrailsForShot(-0.26, 0.78);
        applyCameraMode('chase');

        // Heroic chase framing: plane cleanly lower-center-right, huge golden ring & sunset sky ahead!
        camera.fov = 60;
        camera.updateProjectionMatrix();
        var camBack = new THREE.Vector3(0, 0, 1).applyQuaternion(physics.state.quaternion);
        var camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.state.quaternion);
        camera.position
          .copy(planePos)
          .addScaledVector(camBack, 16.0)
          .addScaledVector(camRight, -2.2);
        camera.position.y += 4.2;

        var lookPt = ring.position.clone();
        lookPt.y += 6.5;
        camera.up.set(-Math.sin(-0.12), Math.cos(-0.12), 0);
        camera.lookAt(lookPt);

        hud.setModeScreen('playing');
      } else if (mode === 'cockpit') {
        // Cockpit view with lit 5-gauge dashboard, 3D windshield frame, red-white nose & prop blur,
        // sunlit pine valley, snow peaks, dusk sky & glowing golden Ring 7 right ahead!
        course.setProgressForShot(6, 15);
        var cRing = course.rings[6]; // Ring 7
        var cBack = cRing.normal.clone().negate();
        var cPos = cRing.position.clone().addScaledVector(cBack, 102);
        cPos.y -= 10.0;

        physics.setPose({
          x: cPos.x,
          y: cPos.y,
          z: cPos.z,
          yaw: cRing.yaw + 0.015,
          pitch: 0.095,
          roll: 0.14, // Gentle left bank shows live artificial horizon tilt
          speed: 57.2, // ~206 km/h
          throttle: 0.80,
          verticalSpeed: 2.3,
          gustsEnabled: false
        });

        gameState.mode = 'playing';
        gameState.score = 5950;
        gameState.timeRemaining = 142; // 02:22
        gameState.elapsedFlight = 98;

        syncAircraftMesh();
        applyCameraMode('cockpit');
        updateFlightCamera(0.016, true);
        hud.setModeScreen('playing');
      } else if (mode === 'valley') {
        // High sweeping panoramic chase view revealing winding reflective sapphire river, lush pine forest,
        // snow-capped mountain ridges, drifting warm dusk clouds, golden rings & starlight!
        course.setProgressForShot(2, 5);
        var vRing = course.rings[2]; // Ring 3
        var vZ = -980;
        var vX = terrain.getCanyonCenterX(vZ) - 52;
        var vY = terrain.getCanyonFloorElevation(vZ) + 172;

        physics.setPose({
          x: vX,
          y: vY,
          z: vZ,
          yaw: -0.11,
          pitch: -0.02,
          roll: -0.22,
          speed: 62.5, // ~225 km/h
          throttle: 0.86,
          verticalSpeed: -1.8
        });

        gameState.mode = 'playing';
        gameState.score = 2150;
        gameState.timeRemaining = 204; // 03:24
        gameState.elapsedFlight = 36;

        syncAircraftMesh();
        aircraft.seedTrailsForShot(-0.22, 0.72);
        applyCameraMode('chase');

        camera.fov = 66;
        camera.updateProjectionMatrix();
        camera.position.set(vX - 18, vY + 15, vZ + 40);
        camera.up.set(0, 1, 0);
        camera.lookAt(vRing.position.x + 12, vRing.position.y + 8, vRing.position.z - 260);

        hud.setModeScreen('playing');
      } else if (mode === 'victory') {
        // Plane settled cleanly on the lit Summit Runway with snow peaks & golden-cyan beacon,
        // framed clearly on the LEFT half while the glowing golden S-grade Victory Report shines on the RIGHT!
        course.setProgressForShot(12, 26);
        var smt = terrain.SUMMIT_RUNWAY;

        physics.setPose({
          x: smt.x,
          y: smt.y + aircraft.GEAR_HEIGHT,
          z: smt.zStart - 195,
          yaw: 0.0,
          pitch: 0.01,
          roll: 0.0,
          speed: 0,
          throttle: 0.18,
          onGround: true,
          verticalSpeed: 0
        });

        gameState.mode = 'victory';
        gameState.score = 12450;
        gameState.elapsedFlight = 118; // 01:58
        gameState.timeRemaining = TIME_LIMIT_SECONDS - 118;

        syncAircraftMesh();
        aircraft.resetTrails();
        applyCameraMode('chase');

        // Heroic 3/4 rear-right sunset view: plane on the LEFT, open dusk sunset + beacon + snow peaks behind,
        // golden Victory Flight Report completely clear on the RIGHT!
        camera.fov = 54;
        camera.updateProjectionMatrix();
        var p = physics.state.position;
        camera.position.set(p.x + 11.8, p.y + 4.1, p.z + 15.6);
        camera.up.set(0, 1, 0);
        camera.lookAt(p.x + 2.6, p.y + 2.3, p.z - 24.0);

        hud.populateVictory({
          grade: 'S',
          landingRating: 'BUTTER TOUCHDOWN',
          elapsedSeconds: 118,
          ringsCleared: 12,
          starsCollected: 26,
          totalStars: course.TOTAL_STARS,
          touchdownKmh: 138,
          touchdownSink: 2.4,
          score: 12450
        });
        hud.setModeScreen('victory');
      }

      // Run a deterministic visual update pass so sky, river, rings, stars, prop & HUD settle cleanly
      terrain.update(0.016, gameState.worldTime, camera.position, 0);
      course.update(0.016, gameState.worldTime, physics.state.position, physics.state.position, false);
      aircraft.updateVisuals(0.016, gameState.worldTime, physics.state);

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
    });

    document.getElementById('btn-start').addEventListener('click', startSortie);
    document.getElementById('btn-resume').addEventListener('click', togglePause);
    document.getElementById('btn-pause-restart').addEventListener('click', startSortie);
    document.getElementById('btn-fly-again').addEventListener('click', startSortie);
    document.getElementById('btn-retry').addEventListener('click', startSortie);

    // ---- Initial Mode Setup ----
    if (shotMode) {
      setupScreenshotPose(shotMode);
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
      requestAnimationFrame(frame);

      var dt = clamp((now - lastTimestamp) / 1000, 0.001, 0.05);
      lastTimestamp = now;

      if (gameState.shotFrozen) {
        // Keep screenshot pose crisp and deterministic
        renderer.render(scene, camera);
        return;
      }

      if (gameState.mode === 'title') {
        gameState.worldTime += dt;
        updateTitleCamera(gameState.worldTime);
        terrain.update(dt, gameState.worldTime, camera.position, 0);
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state);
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

        // Timeout check
        if (gameState.timeRemaining <= 0) {
          triggerDefeat(
            'TIME EXPIRED',
            'Twilight faded before the aircraft reached the summit runway. Keep airspeed high through the canyon.'
          );
          renderer.render(scene, camera);
          return;
        }

        // Step Flight Physics
        var physRes = physics.step(dt, input, course.getRingsCleared(), gameState.worldTime);
        syncAircraftMesh();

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

        // Step Course Rings & Starlight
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
          audio.playRingPass(rp.ringNumber, rp.bullseye);
          hud.pushToast(
            'RING ' + String(rp.ringNumber).padStart(2, '0') +
              (rp.bullseye ? ' BULLSEYE +' : ' +') +
              rp.points
          );
          if (rp.ringNumber === 7) {
            hud.pushToast('UPPER GORGE · CROSSWIND GUSTS AHEAD', 'star');
          }
          if (courseEv.allRingsComplete) {
            hud.pushToast('ALL 12 RINGS CLEARED · LAND ON SUMMIT!', 'star');
          }
        }

        if (courseEv.starCollected) {
          gameState.score += 150;
          audio.playStarlight();
          hud.pushToast('✦ STARLIGHT +150', 'star');
        }

        // Update Camera, World, Aircraft FX, Audio & HUD
        updateFlightCamera(dt, false);
        terrain.update(dt, gameState.worldTime, camera.position, physics.state.windX);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state);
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
        terrain.update(dt, gameState.worldTime, camera.position, 0);
        course.update(dt, gameState.worldTime, physics.state.position, physics.state.position, false);
        aircraft.updateVisuals(dt, gameState.worldTime, physics.state);
        audio.update(dt, physics.state, false);
        renderer.render(scene, camera);
        return;
      }

      // Defeat gentle hold
      gameState.worldTime += dt;
      terrain.update(dt, gameState.worldTime, camera.position, 0);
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
