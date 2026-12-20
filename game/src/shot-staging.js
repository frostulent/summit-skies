/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Deterministic Render Staging (?shot=...)
   Reuses the game's neutral state-setting APIs (course.setProgress,
   rival.setCourseState, feats.setUnlocked, aircraft.seedTrails,
   effects.airshowSmoke.seedTrail, terrain.triggerLightningBolt,
   effects.fireworks.stageCelebration) to reproduce the four reference views:
     ?shot=cover | ?shot=cockpit | ?shot=title (or valley) | ?shot=victory
   Loaded last in index.html so core systems appear first in the source bundle.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  SS.stageShot = function (mode, ctx) {
    var camera = ctx.camera;
    var terrain = ctx.terrain;
    var aircraft = ctx.aircraft;
    var physics = ctx.physics;
    var course = ctx.course;
    var worldLife = ctx.worldLife;
    var effects = ctx.effects;
    var rival = ctx.rival;
    var feats = ctx.feats;
    var records = ctx.records;
    var hud = ctx.hud;
    var gameState = ctx.gameState;

    var tmpNozzle = new THREE.Vector3();
    gameState.shotFrozen = true;
    gameState.worldTime = 14.5;
    var forcedStorm = 0.0;
    hud.setTitleDocked(false);

    if (mode === 'cover') {
      ctx.selectRivalTier('ace');
      ctx.selectAircraftLivery('scarlet');
      if (ctx.equipRefit) ctx.equipRefit('light_frame', true);
      feats.setUnlocked(['SMOKE_SHOW', 'PERFECT_TRIO', 'CANYON_SKIM', 'RIVAL_SPLIT'], false);
      course.setProgress(3, 9, 3);

      var ring = course.rings[3]; // Ring 4 (z = -1810)
      var backDir = ring.normal.clone().negate();
      var rightDir = new THREE.Vector3().crossVectors(ring.normal, new THREE.Vector3(0, 1, 0)).normalize();

      var planePos = ring.position.clone().addScaledVector(backDir, 90).addScaledVector(rightDir, -1.8);
      planePos.y -= 6.0;

      physics.setPose({
        x: planePos.x,
        y: planePos.y,
        z: planePos.z,
        yaw: ring.yaw + 0.032,
        pitch: 0.064,
        roll: -0.32,
        speed: 63.5,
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
      gameState.score = 6780;
      gameState.timeRemaining = 178;
      gameState.elapsedFlight = 62;
      forcedStorm = 0.0;

      ctx.syncAircraftMesh();
      // Short curved trails clipped well ahead of chase camera (19.2m behind aircraft)
      aircraft.seedTrails(-0.34, 0.72, 13.0);
      var camBack = new THREE.Vector3(0, 0, 1).applyQuaternion(physics.state.quaternion);
      var camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.state.quaternion);
      effects.airshowSmoke.seedTrail(
        aircraft.getSmokeNozzleWorldPos(tmpNozzle),
        camBack,
        camRight,
        -0.52,
        1,
        0.78,
        14.8
      );

      // Position cyan Ghost Rival ~142m ahead, banking cleanly outside upper-right of Ring 4 against dark ridge
      rival.setCourseState(0.334, -1.4, -0.36, new THREE.Vector3(46.0, 17.5, 22.0), physics.state.position);

      ctx.applyCameraMode('chase');
      camera.fov = 55;
      camera.updateProjectionMatrix();

      // Pulled-back hero framing: full sculpted plane clear of HUD while Ring 4, rival & valley breathe
      camera.position
        .copy(planePos)
        .addScaledVector(camBack, 19.2)
        .addScaledVector(camRight, -1.5);
      camera.position.y += 5.1;

      var lookPt = ring.position.clone().addScaledVector(rightDir, 3.2);
      lookPt.y += 1.4;
      camera.up.set(-Math.sin(-0.045), Math.cos(-0.045), 0);
      camera.lookAt(lookPt);
      camera.updateMatrixWorld(true);

      hud.setModeScreen('playing');
    } else if (mode === 'cockpit') {
      ctx.selectRivalTier('ace');
      ctx.selectAircraftLivery('scarlet');
      if (ctx.equipRefit) {
        ctx.equipRefit('light_frame', true);
        ctx.equipRefit('gust_dampers', true);
      }
      feats.setUnlocked([
        'SMOKE_SHOW', 'PERFECT_TRIO', 'CANYON_SKIM',
        'THERMAL_CHAIN', 'RIVAL_SPLIT', 'STARLIGHT_12', 'SPEED_DEMON'
      ], false);
      course.setProgress(5, 14, 4);

      var cRing = course.rings[5]; // Ring 6 (z = -2680)
      var cBack = cRing.normal.clone().negate();
      var cPos = cRing.position.clone().addScaledVector(cBack, 94);
      cPos.y -= 7.2;

      physics.setPose({
        x: cPos.x,
        y: cPos.y,
        z: cPos.z,
        yaw: cRing.yaw + 0.014,
        pitch: 0.068,
        roll: 0.14,
        speed: 58.2,
        throttle: 0.84,
        fuel: 74,
        verticalSpeed: 2.8,
        windX: 9.2,
        windZ: 2.2,
        windDirDeg: 278,
        windKnots: 18,
        gustsEnabled: true,
        gustActive: true,
        inStorm: true,
        stormIntensity: 0.86
      });

      gameState.mode = 'playing';
      gameState.score = 10420;
      gameState.timeRemaining = 148;
      gameState.elapsedFlight = 92;
      forcedStorm = 0.86;

      ctx.syncAircraftMesh();
      effects.airshowSmoke.setMode(1);

      // Position cyan Ghost Rival cleanly outside right rim of Ring 6 against dark storm canyon wall
      rival.setCourseState(0.496, -0.8, 0.28, new THREE.Vector3(72.0, 14.0, 12.0), physics.state.position);

      // Forked lightning bolt framing the left storm canyon ridge cleanly clear of HUD banners
      var boltZ = cRing.position.z - 315;
      var boltX = cRing.position.x - 228;
      var boltY = cRing.position.y - 122;
      terrain.triggerLightningBolt(new THREE.Vector3(boltX, boltY, boltZ), 0.94, 0.25);

      ctx.applyCameraMode('cockpit');
      ctx.updateFlightCamera(0.016, true);
      camera.updateMatrixWorld(true);
      hud.setModeScreen('playing');
    } else if (mode === 'title' || mode === 'valley') {
      // Docked Title & Loadout card on left over living valley scene (hamlet, bridge, balloons, teal plane)
      ctx.selectRivalTier('ace');
      ctx.selectAircraftLivery('teal');
      if (ctx.selectTitleRefit) ctx.selectTitleRefit('light_frame');

      // Populate career records & lifetime feats preview on title card without modifying user localStorage
      records.setPreviewRecords({
        rookie: { bestScore: 14200, bestTime: 144.0, bestGrade: 'A', runs: 2 },
        ace:    { bestScore: 19450, bestTime: 118.0, bestGrade: 'S', runs: 4 },
        legend: { bestScore: 23800, bestTime: 106.0, bestGrade: 'S', runs: 1 }
      });
      hud.updateTierRecords(records.getAll());

      feats.setLifetimePreview([
        'PERFECT_TRIO', 'CANYON_SKIM', 'CLIFF_SHAVE', 'THERMAL_CHAIN',
        'RIVAL_SPLIT', 'STORM_CLEAN', 'PAPI_ON_SLOPE', 'SMOKE_SHOW', 'STARLIGHT_12'
      ]);
      hud.renderTitleFeats(feats.getListWithStatus(true), feats.getLifetimeCount());

      course.setProgress(2, 6, 2);
      var vRing = course.rings[2]; // Ring 3 (z = -1380)
      var vZ = -1178;
      var vX = terrain.getCanyonCenterX(vZ) - 4;
      var vY = terrain.getCanyonFloorElevation(vZ) + 126;

      physics.setPose({
        x: vX,
        y: vY,
        z: vZ,
        yaw: -0.22,
        pitch: -0.02,
        roll: -0.34,
        speed: 62.5,
        throttle: 0.86,
        fuel: 91,
        verticalSpeed: -1.1,
        windX: 2.8,
        windZ: 0.8,
        windDirDeg: 262,
        windKnots: 6,
        inThermal: false,
        inStorm: false
      });

      gameState.mode = 'title';
      forcedStorm = 0.0;

      ctx.syncAircraftMesh();
      // Short curved trails kept completely in front of the panoramic camera
      aircraft.seedTrails(-0.34, 0.65, 11.5);
      var vBack = new THREE.Vector3(0, 0, 1).applyQuaternion(physics.state.quaternion);
      var vRight = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.state.quaternion);
      effects.airshowSmoke.seedTrail(
        aircraft.getSmokeNozzleWorldPos(tmpNozzle),
        vBack,
        vRight,
        -0.46,
        1,
        0.74,
        13.5
      );
      rival.setCourseState(0.240, -1.2, -0.26, null, physics.state.position);
      ctx.applyCameraMode('chase');

      // Frame ENTIRE ALPINE TEAL plane cleanly in center-right foreground (~27m away) with Jinyun Hamlet,
      // arched lantern bridge, glowing hot-air balloons, V-birds & Ring 3 filling the open right vista
      camera.fov = 56;
      camera.updateProjectionMatrix();
      camera.position.set(vX - 9.0, vY + 8.0, vZ + 27.0);
      camera.up.set(0, 1, 0);
      camera.lookAt(vX - 24.0, vY - 12.0, vZ - 88.0);
      camera.updateMatrixWorld(true);

      hud.setTitleDocked(true);
      hud.setModeScreen('title');
    } else if (mode === 'victory') {
      ctx.selectRivalTier('ace');
      ctx.selectAircraftLivery('violet');
      feats.setUnlocked([
        'PERFECT_TRIO', 'CANYON_SKIM', 'CLIFF_SHAVE', 'THERMAL_CHAIN',
        'RIVAL_SPLIT', 'STORM_CLEAN', 'PAPI_ON_SLOPE', 'SMOKE_SHOW',
        'STARLIGHT_12', 'SPEED_DEMON', 'S_GRADE_ACE'
      ], false);
      course.setProgress(12, 26, 4);
      var smt = terrain.SUMMIT_RUNWAY;

      physics.setPose({
        x: smt.x - 2.0,
        y: smt.y + aircraft.GEAR_HEIGHT,
        z: smt.zStart - 190,
        yaw: 0.14,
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
      gameState.score = 19450;
      gameState.elapsedFlight = 118;
      gameState.timeRemaining = ctx.TIME_LIMIT_SECONDS - 118;
      forcedStorm = 0.0;

      ctx.syncAircraftMesh();
      aircraft.resetTrails();
      rival.setVisible(false);
      effects.airshowSmoke.reset(aircraft.getSmokeNozzleWorldPos(tmpNozzle));
      effects.fireworks.stageCelebration(smt);
      ctx.applyCameraMode('chase');

      // Pull back & aim right so the entire aircraft (both wingtips + tail) sits cleanly on the left
      // with fireworks and snow-capped ridges behind it and zero obstructions on the right margin
      camera.fov = 54;
      camera.updateProjectionMatrix();
      var p = physics.state.position;
      camera.position.set(p.x + 21.0, p.y + 4.9, p.z + 23.8);
      camera.up.set(0, 1, 0);
      camera.lookAt(p.x + 10.6, p.y + 4.6, p.z - 28.0);

      var allRefits = SS.MANIFEST.REFITS || [];
      var stagedRefits = allRefits.filter(function (rf) {
        return rf.id === 'light_frame' || rf.id === 'gust_dampers' || rf.id === 'papi_flaps';
      });
      hud.populateVictory({
        grade: 'S',
        landingRating: 'BUTTER TOUCHDOWN',
        elapsedSeconds: 118,
        ringsCleared: 12,
        maxCombo: 4,
        rivalDelta: -10.0,
        tierLabel: 'ACE',
        tierMult: 1.15,
        liveryName: 'TWILIGHT VIOLET',
        starsCollected: 26,
        totalStars: course.TOTAL_STARS,
        touchdownKmh: 138,
        touchdownSink: 2.4,
        score: 19450,
        isPractice: false,
        isNewRecord: true,
        tierRecord: { bestScore: 19450, bestTime: 118.0, bestGrade: 'S', runs: 4 },
        featsList: feats.getListWithStatus(false),
        refitsTaken: stagedRefits
      });
      hud.setModeScreen('victory');
    }

    // Settle pass so terrain, storm, lightning, clouds, world-life, VFX, PAPI & HUD align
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
      camera.updateMatrixWorld(true);
      hud.update({
        state: physics.state,
        camera: camera,
        course: course,
        terrain: terrain,
        rival: rival,
        feats: feats,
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
  };
})();
