/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Arcade-Real Flight Physics, Wind, Thermals & Fuel
   Simulates airspeed, throttle/thrust, aerodynamic drag & airbrake, gravity
   energy exchange, speed-dependent lift, stall buffet & nose drop, banked
   coordinated turns, valley/storm-gorge wind & gusts, rising thermal column
   lift, throttle-linked fuel burn & exhaustion, low-altitude canyon skimming,
   valley runway takeoff, terrain collision, and judged summit landing.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var GRAVITY = 9.81;
  var STALL_SPEED = 26.5;       // m/s (~95 km/h)
  var STALL_WARN_SPEED = 31.5;  // m/s (~113 km/h)
  var TAKEOFF_SPEED = 30.5;     // m/s (~110 km/h)
  var MAX_SPEED = 84.0;         // m/s (~302 km/h)
  var MAX_PITCH = 0.92;         // ~53 deg
  var MAX_ROLL = 1.24;          // ~71 deg

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeAngleDeg(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function shortestAngleDiffDeg(a, b) {
    return ((a - b + 540) % 360) - 180;
  }

  SS.createFlightPhysics = function (terrain, gearHeight) {
    var GEAR_H = gearHeight || 1.62;

    var state = {
      position: new THREE.Vector3(),
      prevPosition: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'),
      quaternion: new THREE.Quaternion(),

      // Primary flight parameters
      yaw: 0,
      pitch: 0,
      roll: 0,
      speed: 0,           // m/s
      throttle: 0.78,     // 0..1
      verticalSpeed: 0,   // m/s
      altitudeMSL: 26,
      altitudeAGL: 0,
      headingDeg: 0,

      // Control feedback
      pitchInput: 0,
      rollInput: 0,
      isBraking: false,
      flapsDeployed: false,

      // Fuel system
      fuel: 100.0,        // 0..100 %
      lowFuel: false,
      fuelOut: false,

      // Flight regimes, wind, storm, thermals, skim & cliff near-miss
      onGround: true,
      hasTakenOff: false,
      isStalling: false,
      stallWarning: false,
      gustsEnabled: false,
      gustActive: false,
      inStorm: false,
      stormIntensity: 0,
      windX: 0,           // m/s lateral wind (+east)
      windZ: 0,           // m/s longitudinal wind (+south)
      windKnots: 5,
      windDirDeg: 270,    // Direction wind is blowing FROM (deg)

      inThermal: false,
      thermalStrength: 0,
      isSkimming: false,
      isNearMiss: false,

      // Landing evaluation
      landingRollout: false,
      rolloutTimer: 0,
      landingReport: null,

      // Internal accumulators
      gustPhase: 0,
      thermalScoreAccum: 0,
      skimScoreAccum: 0,
      nearMissCooldown: 0,
      dryGlideTimer: 0
    };

    var forwardVec = new THREE.Vector3();

    function syncTransform() {
      state.euler.set(state.pitch, state.yaw, state.roll, 'YXZ');
      state.quaternion.setFromEuler(state.euler);
      state.headingDeg = normalizeAngleDeg((-state.yaw * 180) / Math.PI);
    }

    function computeWindTelemetry() {
      var spd = Math.sqrt(state.windX * state.windX + state.windZ * state.windZ);
      state.windKnots = Math.round(spd * 1.94384);
      if (spd > 0.2) {
        // Aviation convention: direction wind is blowing FROM (North = -Z = 0 deg, East = +X = 90 deg)
        var fromX = -state.windX;
        var fromZ = -state.windZ;
        state.windDirDeg = Math.round(normalizeAngleDeg((Math.atan2(fromX, -fromZ) * 180) / Math.PI));
      }
    }

    function resetToValleyStrip(autoThrottle) {
      var rwy = terrain.VALLEY_RUNWAY;
      state.position.set(rwy.x, rwy.y + GEAR_H, rwy.zStart - 36);
      state.prevPosition.copy(state.position);
      state.velocity.set(0, 0, 0);

      state.yaw = 0;
      state.pitch = 0.01;
      state.roll = 0;
      state.speed = 0;
      state.throttle = autoThrottle !== undefined ? autoThrottle : 0.78;
      state.verticalSpeed = 0;
      state.altitudeMSL = rwy.y;
      state.altitudeAGL = 0;

      state.pitchInput = 0;
      state.rollInput = 0;
      state.isBraking = false;
      state.flapsDeployed = false;

      state.fuel = 100.0;
      state.lowFuel = false;
      state.fuelOut = false;

      state.onGround = true;
      state.hasTakenOff = false;
      state.isStalling = false;
      state.stallWarning = false;
      state.gustsEnabled = false;
      state.gustActive = false;
      state.inStorm = false;
      state.stormIntensity = 0;
      state.windX = 2.4;
      state.windZ = 0.8;
      computeWindTelemetry();

      state.inThermal = false;
      state.thermalStrength = 0;
      state.isSkimming = false;
      state.isNearMiss = false;

      state.landingRollout = false;
      state.rolloutTimer = 0;
      state.landingReport = null;
      state.gustPhase = 0;
      state.thermalScoreAccum = 0;
      state.skimScoreAccum = 0;
      state.nearMissCooldown = 0;
      state.dryGlideTimer = 0;

      syncTransform();
    }

    function addFuel(amount) {
      if (state.fuelOut) return;
      state.fuel = clamp(state.fuel + amount, 0, 100);
      state.lowFuel = state.fuel <= 22 && state.fuel > 0;
    }

    // Pose aircraft directly in mid-air or on a runway (for deterministic shot modes)
    function setPose(opts) {
      state.position.set(opts.x, opts.y, opts.z);
      state.prevPosition.copy(state.position);
      state.yaw = opts.yaw || 0;
      state.pitch = opts.pitch || 0;
      state.roll = opts.roll || 0;
      state.speed = opts.speed !== undefined ? opts.speed : 58;
      state.throttle = opts.throttle !== undefined ? opts.throttle : 0.82;
      state.onGround = !!opts.onGround;
      state.hasTakenOff = !state.onGround;
      state.isStalling = !!opts.isStalling;
      state.stallWarning = !!opts.stallWarning;
      state.gustsEnabled = !!opts.gustsEnabled;
      state.gustActive = !!opts.gustActive;
      state.inStorm = !!opts.inStorm;
      state.stormIntensity = opts.stormIntensity !== undefined ? opts.stormIntensity : (state.inStorm ? 0.85 : 0);
      state.windX = opts.windX !== undefined ? opts.windX : 3.2;
      state.windZ = opts.windZ !== undefined ? opts.windZ : 1.1;
      computeWindTelemetry();
      if (opts.windDirDeg !== undefined) state.windDirDeg = opts.windDirDeg;
      if (opts.windKnots !== undefined) state.windKnots = opts.windKnots;

      state.fuel = opts.fuel !== undefined ? opts.fuel : 84;
      state.lowFuel = state.fuel <= 22 && state.fuel > 0;
      state.fuelOut = state.fuel <= 0;

      state.inThermal = !!opts.inThermal;
      state.thermalStrength = opts.inThermal ? 0.8 : 0;
      state.isSkimming = !!opts.isSkimming;
      state.isNearMiss = !!opts.isNearMiss;

      state.landingRollout = false;
      state.rolloutTimer = 0;
      state.pitchInput = opts.pitchInput || 0;
      state.rollInput = opts.rollInput || 0;
      state.isBraking = !!opts.isBraking;
      state.flapsDeployed = !!opts.flapsDeployed;

      syncTransform();
      forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
      state.velocity.copy(forwardVec).multiplyScalar(state.speed);
      state.verticalSpeed = opts.verticalSpeed !== undefined ? opts.verticalSpeed : state.velocity.y;
      state.altitudeMSL = state.position.y;
      var groundY = terrain.getHeightAt(state.position.x, state.position.z);
      state.altitudeAGL = Math.max(0, state.position.y - (groundY + GEAR_H));
    }

    function evaluateSummitTouchdown() {
      var speedKmh = state.speed * 3.6;
      var sinkRate = Math.max(0, -state.verticalSpeed);
      var headingErr = Math.abs(shortestAngleDiffDeg(state.headingDeg, 0));
      var bankDeg = Math.abs((state.roll * 180) / Math.PI);
      var centerOffset = Math.abs(state.position.x - terrain.SUMMIT_RUNWAY.x);

      if (sinkRate > 10.8) {
        return {
          ok: false,
          cause: 'HARD LANDING',
          detail:
            'Touchdown sink rate was too steep (' +
            sinkRate.toFixed(1) +
            ' m/s). Flare gently before wheels meet the summit asphalt.'
        };
      }
      if (speedKmh > 225) {
        return {
          ok: false,
          cause: 'HARD LANDING',
          detail:
            'Approach speed was too hot (' +
            Math.round(speedKmh) +
            ' km/h). Use Space airbrake before the summit threshold.'
        };
      }
      if (headingErr > 32 || bankDeg > 26) {
        return {
          ok: false,
          cause: 'HARD LANDING',
          detail:
            'Misaligned touchdown (' +
            Math.round(headingErr) +
            '° off centerline, ' +
            Math.round(bankDeg) +
            '° bank). Level wings on final approach.'
        };
      }

      var qualityScore = 0;
      if (speedKmh <= 155) qualityScore += 40;
      else if (speedKmh <= 185) qualityScore += 28;
      else qualityScore += 14;

      if (sinkRate <= 3.5) qualityScore += 40;
      else if (sinkRate <= 6.2) qualityScore += 28;
      else qualityScore += 14;

      if (headingErr <= 8 && centerOffset <= 10) qualityScore += 20;
      else if (headingErr <= 18) qualityScore += 12;
      else qualityScore += 5;

      var rating = 'FIRM LANDING';
      var bonus = 650;
      if (qualityScore >= 85) {
        rating = 'BUTTER TOUCHDOWN';
        bonus = 1500;
      } else if (qualityScore >= 65) {
        rating = 'SMOOTH LANDING';
        bonus = 1050;
      }

      return {
        ok: true,
        rating: rating,
        bonus: bonus,
        speedKmh: Math.round(speedKmh),
        sinkRate: Number(sinkRate.toFixed(1)),
        headingErr: Math.round(headingErr),
        centerOffset: Number(centerOffset.toFixed(1))
      };
    }

    // ---- Wind & Storm Gorge Gust Model ----
    function updateWindAndStorm(h, elapsedTime, ringsCleared) {
      var stormMix = terrain.getStormIntensityAt ? terrain.getStormIntensityAt(state.position.z) : 0;
      state.stormIntensity = stormMix;
      state.inStorm = stormMix > 0.22 && !state.onGround;
      state.gustsEnabled = state.inStorm || ringsCleared >= 4;

      if (state.onGround) {
        state.windX = 2.2 + Math.sin(elapsedTime * 0.4) * 0.8;
        state.windZ = 0.9;
        state.gustActive = false;
        computeWindTelemetry();
        return;
      }

      state.gustPhase += h;
      var summitCalm = 1 - clamp((-5450 - state.position.z) / 380, 0, 0.72);

      if (stormMix > 0.15) {
        // Leg 2 Storm Gorge: stronger shifting crosswinds & gusts
        var wA = Math.sin(elapsedTime * 0.68) * 0.68;
        var wB = Math.sin(elapsedTime * 1.62 + 1.4) * 0.56;
        var burst = Math.pow(Math.max(0, Math.sin(elapsedTime * 0.42 - 0.3)), 3);
        var stormWindX = ((wA + wB) * 7.8 + burst * 9.5) * (0.55 + stormMix * 0.45);
        state.windX = lerp(state.windX, stormWindX, clamp(h * 2.5, 0, 1));
        state.windZ = lerp(state.windZ, 2.4 + Math.cos(elapsedTime * 0.52) * 2.2, clamp(h * 2.5, 0, 1));
        state.gustActive = Math.abs(state.windX) > 6.2;
      } else if (ringsCleared >= 8) {
        // Leg 3 Summit Approach: steady high-alpine ridge breeze easing on final
        var ridgeX = (Math.sin(elapsedTime * 0.54) * 5.2 + Math.sin(elapsedTime * 1.18) * 2.4) * summitCalm;
        state.windX = lerp(state.windX, ridgeX, clamp(h * 2.2, 0, 1));
        state.windZ = lerp(state.windZ, 1.5 * summitCalm, clamp(h * 2.2, 0, 1));
        state.gustActive = Math.abs(state.windX) > 6.6;
      } else {
        // Leg 1 Valley Run: light scenic canyon breeze
        var valleyX = 2.6 + Math.sin(elapsedTime * 0.45) * 1.4;
        state.windX = lerp(state.windX, valleyX, clamp(h * 2.0, 0, 1));
        state.windZ = lerp(state.windZ, 1.0 + Math.cos(elapsedTime * 0.35) * 0.6, clamp(h * 2.0, 0, 1));
        state.gustActive = false;
      }

      computeWindTelemetry();
    }

    // ---- Fuel Consumption System ----
    function updateFuelSystem(h) {
      if (state.landingRollout) return;
      var burnRate = state.onGround
        ? 0.05 + state.throttle * 0.14
        : 0.14 + state.throttle * 0.44;
      state.fuel = clamp(state.fuel - burnRate * h, 0, 100);
      state.lowFuel = state.fuel <= 22 && state.fuel > 0;
      state.fuelOut = state.fuel <= 0;
      if (state.fuelOut) {
        state.throttle = 0;
        if (!state.onGround) {
          state.dryGlideTimer += h;
        }
      } else {
        state.dryGlideTimer = 0;
      }
    }

    function step(dt, input, ringsCleared, elapsedTime, thermalInfo) {
      var h = Math.min(dt, 0.05);
      state.prevPosition.copy(state.position);

      var thermalBonusTick = false;
      var skimBonusTick = false;
      var nearMissTick = false;

      // ---- 1. Combine Keyboard & Mouse Controls ----
      var keyPitch = (input.pitchUp ? 1 : 0) - (input.pitchDown ? 1 : 0);
      var keyRoll = (input.rollRight ? 1 : 0) - (input.rollLeft ? 1 : 0);

      var pitchCmd = keyPitch;
      var rollCmd = keyRoll;

      if (input.mouseActive) {
        if (keyPitch === 0 && Math.abs(input.mouseY) > 0.06) {
          pitchCmd = clamp(-input.mouseY * 1.15, -1, 1);
        }
        if (keyRoll === 0 && Math.abs(input.mouseX) > 0.06) {
          rollCmd = clamp(input.mouseX * 1.2, -1, 1);
        }
      }

      state.pitchInput = pitchCmd;
      state.rollInput = rollCmd;
      state.isBraking = !!input.brake;
      state.flapsDeployed = !!input.brake || (!state.onGround && ringsCleared >= 12 && state.speed < 52);

      // ---- 2. Landing Rollout Mode ----
      if (state.landingRollout) {
        state.rolloutTimer += h;
        state.throttle = Math.max(0, state.throttle - h * 0.9);
        state.speed = Math.max(0, state.speed - h * 26.0);
        state.pitch = lerp(state.pitch, 0.0, clamp(h * 7, 0, 1));
        state.roll = lerp(state.roll, 0.0, clamp(h * 8, 0, 1));
        state.yaw = lerp(state.yaw, 0.0, clamp(h * 2.5, 0, 1));
        state.verticalSpeed = 0;
        state.inThermal = false;
        state.isSkimming = false;

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.position.addScaledVector(state.velocity, h);
        state.position.y = terrain.SUMMIT_RUNWAY.y + GEAR_H;
        state.position.x = clamp(
          state.position.x,
          terrain.SUMMIT_RUNWAY.x - terrain.SUMMIT_RUNWAY.width * 0.44,
          terrain.SUMMIT_RUNWAY.x + terrain.SUMMIT_RUNWAY.width * 0.44
        );
        state.altitudeMSL = state.position.y;
        state.altitudeAGL = 0;

        if (state.speed < 10 || state.rolloutTimer > 1.75) {
          return { event: 'victory', landingReport: state.landingReport };
        }
        return { event: 'none' };
      }

      // ---- 3. Throttle, Braking & Fuel Burn ----
      if (!state.fuelOut) {
        if (input.throttleUp) {
          state.throttle = clamp(state.throttle + h * 0.62, 0, 1);
        }
        if (input.brake) {
          state.throttle = clamp(state.throttle - h * 0.72, 0, 1);
        }
      }
      updateFuelSystem(h);

      // ---- 4. Wind & Storm Gorge Gust Model ----
      updateWindAndStorm(h, elapsedTime, ringsCleared);

      // ---- 5. Ground Handling vs Airborne Flight Dynamics ----
      var onValley = terrain.isOnRunway(state.position.x, state.position.z, terrain.VALLEY_RUNWAY, 6, 12);
      var onSummit = terrain.isOnRunway(state.position.x, state.position.z, terrain.SUMMIT_RUNWAY, 8, 16);

      if (state.onGround) {
        var groundThrust = state.fuelOut ? 0 : state.throttle * 27.5;
        var rollingDrag = 1.15 + state.speed * 0.055 + (input.brake ? 16.0 : 0);
        state.speed = clamp(state.speed + (groundThrust - rollingDrag) * h, 0, 56);

        var steerRate = rollCmd * -0.78 * clamp(state.speed / 16, 0.15, 1);
        state.yaw += steerRate * h;
        state.roll = lerp(state.roll, 0, clamp(h * 8, 0, 1));

        if (state.speed >= TAKEOFF_SPEED && pitchCmd > 0.15) {
          state.pitch = clamp(state.pitch + pitchCmd * 0.82 * h, 0, 0.34);
          if (state.pitch > 0.08) {
            state.onGround = false;
            state.hasTakenOff = true;
          }
        } else if (state.speed >= 43.5 && state.throttle > 0.65) {
          state.pitch = 0.12;
          state.onGround = false;
          state.hasTakenOff = true;
        } else {
          state.pitch = lerp(state.pitch, 0.01, clamp(h * 6, 0, 1));
        }

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.position.addScaledVector(state.velocity, h);

        var groundH = onValley
          ? terrain.VALLEY_RUNWAY.y
          : onSummit
            ? terrain.SUMMIT_RUNWAY.y
            : terrain.getHeightAt(state.position.x, state.position.z);

        if (state.onGround && !onValley && !onSummit) {
          if (state.speed >= TAKEOFF_SPEED * 0.9) {
            state.onGround = false;
            state.hasTakenOff = true;
          } else {
            state.position.y = groundH + GEAR_H;
          }
        } else if (state.onGround) {
          state.position.y = groundH + GEAR_H;
        }

        state.verticalSpeed = 0;
        state.isStalling = false;
        state.stallWarning = false;
        state.inThermal = false;
        state.thermalStrength = 0;
        state.isSkimming = false;
      } else {
        // ---- AIRBORNE FLIGHT MODEL ----
        var speedAuthority = clamp((state.speed - 14) / 34, 0.28, 1.12);

        var rollRate = -rollCmd * 1.95 * speedAuthority;
        if (Math.abs(rollCmd) < 0.04) {
          state.roll = lerp(state.roll, 0, clamp(h * 0.85, 0, 1));
        } else {
          state.roll = clamp(state.roll + rollRate * h, -MAX_ROLL, MAX_ROLL);
        }

        // Crosswind & storm turbulence bank perturbations
        if (state.gustActive || state.inStorm) {
          var gustRollTorque = (state.windX / 15) * (state.inStorm ? 0.26 : 0.18) * Math.sin(elapsedTime * 2.5);
          state.roll = clamp(state.roll + gustRollTorque * h, -MAX_ROLL, MAX_ROLL);
        }

        var turnFactor = 0.94 * clamp(52 / Math.max(state.speed, 26), 0.72, 1.25);
        state.yaw += Math.sin(state.roll) * turnFactor * h;

        var pitchRate = pitchCmd * 1.26 * speedAuthority;
        state.pitch = clamp(state.pitch + pitchRate * h, -MAX_PITCH, MAX_PITCH);
        if (Math.abs(pitchCmd) < 0.04) {
          state.pitch = lerp(state.pitch, 0.0, clamp(h * 0.28, 0, 1));
        }

        // Airspeed: engine thrust (0 if fuel exhausted), drag, airbrake, gravity
        var thrustAccel = state.fuelOut ? 0.0 : (4.2 + state.throttle * 26.8);
        var baseDrag = 0.00425 * state.speed * state.speed;
        var bankDrag = Math.abs(Math.sin(state.roll)) * 3.8;
        var brakeDrag = input.brake ? 13.5 + state.speed * 0.14 : 0;
        var gravityAlongPath = -GRAVITY * Math.sin(state.pitch) * 1.18;

        var netAccel = thrustAccel - baseDrag - bankDrag - brakeDrag + gravityAlongPath;
        state.speed = clamp(state.speed + netAccel * h, 14, MAX_SPEED);

        // Lift, Stall & Thermal Updraft Column Boost
        var liftRatio = clamp(Math.pow(state.speed / STALL_SPEED, 2), 0, 1.4);
        state.stallWarning = state.speed < STALL_WARN_SPEED;
        state.isStalling = state.speed < STALL_SPEED;

        var stallSink = 0;
        if (state.isStalling) {
          state.pitch = lerp(state.pitch, -0.44, clamp(h * 1.9, 0, 1));
          stallSink = -(1 - clamp(liftRatio, 0, 1)) * 17.5;
        } else {
          var bankLiftLoss = Math.max(0, 1 - Math.cos(state.roll)) * 3.4;
          stallSink = -bankLiftLoss;
        }

        // Thermal column updraft lift
        var thermalLiftY = 0;
        if (thermalInfo && thermalInfo.active) {
          state.inThermal = true;
          state.thermalStrength = thermalInfo.strength;
          thermalLiftY = 9.8 * thermalInfo.strength;
          // Small energy cushion in a thermal
          state.speed = clamp(state.speed + 2.4 * thermalInfo.strength * h, 14, MAX_SPEED);
          state.thermalScoreAccum += h;
          if (state.thermalScoreAccum >= 0.72) {
            state.thermalScoreAccum = 0;
            thermalBonusTick = true;
          }
        } else {
          state.inThermal = false;
          state.thermalStrength = 0;
          state.thermalScoreAccum = 0;
        }

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.velocity.y += stallSink + thermalLiftY;
        state.velocity.x += state.windX * 0.65;

        state.position.addScaledVector(state.velocity, h);
        state.verticalSpeed = state.velocity.y;

        if (state.position.y > 1050) {
          state.position.y = 1050;
          state.pitch = Math.min(state.pitch, -0.05);
        }
        state.position.x = clamp(state.position.x, -2000, 2000);
        state.position.z = clamp(state.position.z, -6650, 580);
      }

      // ---- 6. Ground Contact, Terrain Skim, Touchdown & Defeat Checks ----
      var terrainY = terrain.getHeightAt(state.position.x, state.position.z);
      var riverY = terrain.getRiverElevation(state.position.z);
      var surfaceY = state.position.z > -5260 ? Math.max(terrainY, riverY) : terrainY;

      state.altitudeMSL = state.position.y;
      state.altitudeAGL = Math.max(0, state.position.y - (surfaceY + GEAR_H));

      // Low-altitude canyon / river skim & cliffside near-miss bonuses
      state.nearMissCooldown = Math.max(0, state.nearMissCooldown - h);
      state.isNearMiss = false;
      if (!state.onGround && !onValley && !onSummit && state.altitudeAGL < 24 && state.speed > 40) {
        state.isSkimming = true;
        state.skimScoreAccum += h;
        if (state.skimScoreAccum >= 0.85) {
          state.skimScoreAccum = 0;
          skimBonusTick = true;
        }
      } else {
        state.isSkimming = false;
        state.skimScoreAccum = 0;
      }

      if (!state.onGround && !onValley && !onSummit && state.speed > 45 && state.altitudeAGL >= 10) {
        var hLeft = terrain.getHeightAt(state.position.x - 24, state.position.z - 12);
        var hRight = terrain.getHeightAt(state.position.x + 24, state.position.z - 12);
        var sideClear = Math.min(state.position.y - hLeft, state.position.y - hRight);
        if (sideClear < 14 && sideClear > 1.2) {
          state.isNearMiss = true;
          if (state.nearMissCooldown <= 0) {
            state.nearMissCooldown = 2.4;
            nearMissTick = true;
          }
        }
      }

      if (!state.onGround) {
        // Fuel exhaustion engine-out defeat if plane stalls out with empty tank
        if (state.fuelOut && (state.isStalling || state.dryGlideTimer > 6.5)) {
          return {
            event: 'defeat',
            cause: 'FUEL EXHAUSTED',
            detail: 'Fuel tanks ran dry before reaching the summit strip. Gather starlight pickups to replenish fuel.'
          };
        }

        // Summit Runway Touchdown
        var overSummit = terrain.isOnRunway(state.position.x, state.position.z, terrain.SUMMIT_RUNWAY, 6, 12);
        if (overSummit && state.verticalSpeed < -0.5 && state.position.y <= terrain.SUMMIT_RUNWAY.y + GEAR_H + 0.65) {
          var evalRes = evaluateSummitTouchdown();
          if (evalRes.ok) {
            state.position.y = terrain.SUMMIT_RUNWAY.y + GEAR_H;
            state.onGround = true;
            state.landingRollout = true;
            state.rolloutTimer = 0;
            state.landingReport = evalRes;
            return { event: 'touchdown', landingReport: evalRes };
          } else {
            return { event: 'defeat', cause: evalRes.cause, detail: evalRes.detail };
          }
        }

        // Valley Runway touch-and-go
        var overValley = terrain.isOnRunway(state.position.x, state.position.z, terrain.VALLEY_RUNWAY, 5, 10);
        if (overValley && state.verticalSpeed < -0.5 && state.position.y <= terrain.VALLEY_RUNWAY.y + GEAR_H + 0.35) {
          if (-state.verticalSpeed < 9.5 && Math.abs(state.roll) < 0.35) {
            state.position.y = terrain.VALLEY_RUNWAY.y + GEAR_H;
            state.onGround = true;
            state.pitch = 0.01;
            state.roll = 0;
            return { event: 'none' };
          } else {
            return {
              event: 'defeat',
              cause: 'HARD LANDING',
              detail: 'Aircraft struck the valley strip at an unsafe sink rate.'
            };
          }
        }

        // Terrain or River Strike
        if (state.position.y <= surfaceY + GEAR_H * 0.85) {
          if (state.fuelOut) {
            return {
              event: 'defeat',
              cause: 'FUEL EXHAUSTED',
              detail: 'Engine flamed out with empty fuel tanks over the canyon. Collect starlight to top up fuel.'
            };
          }
          if (state.isStalling) {
            return {
              event: 'defeat',
              cause: 'STALL CRASH',
              detail: 'Airspeed dropped below stall threshold over the canyon. Keep throttle up during climbs.'
            };
          }
          var hitWater = state.position.z > -5260 && riverY >= terrainY - 0.5;
          return {
            event: 'defeat',
            cause: 'TERRAIN STRIKE',
            detail: hitWater
              ? 'Aircraft clipped the canyon river below the flight corridor.'
              : 'Aircraft impacted the pine-covered canyon ridge.'
          };
        }
      }

      return {
        event: 'none',
        thermalBonusTick: thermalBonusTick,
        skimBonusTick: skimBonusTick,
        nearMissTick: nearMissTick
      };
    }

    return {
      state: state,
      STALL_SPEED: STALL_SPEED,
      STALL_WARN_SPEED: STALL_WARN_SPEED,
      resetToValleyStrip: resetToValleyStrip,
      addFuel: addFuel,
      setPose: setPose,
      step: step
    };
  };
})();
