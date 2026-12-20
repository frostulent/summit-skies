/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Arcade-Real Flight Physics, Wind, Thermals & Fuel
   Simulates airspeed, thrust/drag/airbrake, gravity energy exchange, speed-
   dependent lift, stall buffet & nose drop, banked coordinated turns, canyon
   and Storm Gorge crosswind gusts, rising thermal lift, fuel burn/exhaustion,
   canyon skim & cliff near-miss detection, valley takeoff, and judged landing.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util.clamp, lerp = SS.util.lerp;

  var GRAVITY = 9.81;
  var STALL_SPEED = 26.5;       // m/s (~95 km/h)
  var STALL_WARN_SPEED = 31.5;  // m/s (~113 km/h)
  var TAKEOFF_SPEED = 30.5;     // m/s (~110 km/h)
  var MAX_SPEED = 84.0;         // m/s (~302 km/h)
  var MAX_PITCH = 0.92;         // ~53 deg
  var MAX_ROLL = 1.24;          // ~71 deg

  function normalizeAngleDeg(deg) { return ((deg % 360) + 360) % 360; }
  function shortestAngleDiffDeg(a, b) { return ((a - b + 540) % 360) - 180; }

  var WEATHER_FRONTS = SS.MANIFEST.WEATHER_FRONTS;

  SS.createFlightPhysics = function (terrain, gearHeight) {
    var GEAR_H = gearHeight || 1.62;
    var refitMods = { accelMult: 1, maxSpeedBonus: 0, fuelBurnMult: 1, gustResist: 0, stallDelta: 0, rollAuthBonus: 0, thermalLiftMult: 1, brakeMult: 1, landingForgive: 1 };
    var state = {
      position: new THREE.Vector3(), prevPosition: new THREE.Vector3(), velocity: new THREE.Vector3(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'), quaternion: new THREE.Quaternion(),
      yaw: 0, pitch: 0, roll: 0, speed: 0, throttle: 0.78, verticalSpeed: 0,
      altitudeMSL: 26, altitudeAGL: 0, headingDeg: 0,
      pitchInput: 0, rollInput: 0, isBraking: false, flapsDeployed: false,
      fuel: 100.0, lowFuel: false, fuelOut: false,
      onGround: true, hasTakenOff: false, isStalling: false, stallWarning: false,
      gustsEnabled: false, gustActive: false, inStorm: false, stormIntensity: 0,
      windX: 0, windZ: 0, windKnots: 5, windDirDeg: 270,
      frontId: WEATHER_FRONTS[0].id, frontName: WEATHER_FRONTS[0].name, frontIcon: WEATHER_FRONTS[0].icon, frontClass: WEATHER_FRONTS[0].cssClass,
      inThermal: false, thermalStrength: 0, isSkimming: false, isNearMiss: false,
      landingRollout: false, rolloutTimer: 0, landingReport: null,
      gustPhase: 0, thermalScoreAccum: 0, skimScoreAccum: 0, nearMissCooldown: 0, dryGlideTimer: 0
    };
    var forwardVec = new THREE.Vector3();

    function applyWeatherFront(front) {
      var f = front || WEATHER_FRONTS[0];
      state.frontId = f.id; state.frontName = f.name; state.frontIcon = f.icon; state.frontClass = f.cssClass;
    }

    function setRefitModifiers(m) {
      m = m || {};
      refitMods.accelMult = m.accelMult || 1; refitMods.maxSpeedBonus = m.maxSpeedBonus || 0;
      refitMods.fuelBurnMult = m.fuelBurnMult || 1; refitMods.gustResist = clamp(m.gustResist || 0, 0, 0.78);
      refitMods.stallDelta = m.stallDelta || 0; refitMods.rollAuthBonus = m.rollAuthBonus || 0;
      refitMods.thermalLiftMult = m.thermalLiftMult || 1; refitMods.brakeMult = m.brakeMult || 1;
      refitMods.landingForgive = m.landingForgive || 1;
    }

    function syncTransform() {
      state.euler.set(state.pitch, state.yaw, state.roll, 'YXZ');
      state.quaternion.setFromEuler(state.euler);
      state.headingDeg = normalizeAngleDeg((-state.yaw * 180) / Math.PI);
    }

    function computeWindTelemetry() {
      var spd = Math.sqrt(state.windX * state.windX + state.windZ * state.windZ);
      state.windKnots = Math.round(spd * 1.94384);
      if (spd > 0.2) state.windDirDeg = Math.round(normalizeAngleDeg((Math.atan2(-state.windX, state.windZ) * 180) / Math.PI));
    }

    function resetToValleyStrip(autoThrottle) {
      var rwy = terrain.VALLEY_RUNWAY;
      state.position.set(rwy.x, rwy.y + GEAR_H, rwy.zStart - 36);
      state.prevPosition.copy(state.position);
      state.velocity.set(0, 0, 0);
      state.yaw = 0; state.pitch = 0.01; state.roll = 0; state.speed = 0;
      state.throttle = autoThrottle !== undefined ? autoThrottle : 0.78;
      state.verticalSpeed = 0; state.altitudeMSL = rwy.y; state.altitudeAGL = 0;
      state.pitchInput = state.rollInput = 0; state.isBraking = state.flapsDeployed = false;
      state.fuel = 100.0; state.lowFuel = state.fuelOut = false;
      state.onGround = true; state.hasTakenOff = state.isStalling = state.stallWarning = false;
      state.gustsEnabled = state.gustActive = state.inStorm = false; state.stormIntensity = 0;
      state.windX = 2.4; state.windZ = 0.8; computeWindTelemetry(); applyWeatherFront(WEATHER_FRONTS[0]);
      state.inThermal = state.isSkimming = state.isNearMiss = false; state.thermalStrength = 0;
      state.landingRollout = false; state.rolloutTimer = 0; state.landingReport = null;
      state.gustPhase = state.thermalScoreAccum = state.skimScoreAccum = state.nearMissCooldown = state.dryGlideTimer = 0;
      syncTransform();
    }

    function addFuel(amount) {
      if (state.fuelOut) return;
      state.fuel = clamp(state.fuel + amount, 0, 100);
      state.lowFuel = state.fuel <= 22 && state.fuel > 0;
    }

    // Pose aircraft directly in mid-air or on a runway (for Leg Select air starts and render views)
    function setPose(opts) {
      state.position.set(opts.x, opts.y, opts.z);
      state.prevPosition.copy(state.position);
      state.yaw = opts.yaw || 0; state.pitch = opts.pitch || 0; state.roll = opts.roll || 0;
      state.speed = opts.speed !== undefined ? opts.speed : 58;
      state.throttle = opts.throttle !== undefined ? opts.throttle : 0.82;
      state.onGround = !!opts.onGround; state.hasTakenOff = !state.onGround;
      state.isStalling = !!opts.isStalling; state.stallWarning = !!opts.stallWarning;
      state.gustsEnabled = !!opts.gustsEnabled; state.gustActive = !!opts.gustActive;
      state.inStorm = !!opts.inStorm;
      state.stormIntensity = opts.stormIntensity !== undefined ? opts.stormIntensity : (state.inStorm ? 0.85 : 0);
      state.windX = opts.windX !== undefined ? opts.windX : 3.2;
      state.windZ = opts.windZ !== undefined ? opts.windZ : 1.1;
      computeWindTelemetry();
      applyWeatherFront(state.inStorm ? WEATHER_FRONTS[1] : opts.z < -3780 ? WEATHER_FRONTS[2] : WEATHER_FRONTS[0]);
      if (opts.windDirDeg !== undefined) state.windDirDeg = opts.windDirDeg;
      if (opts.windKnots !== undefined) state.windKnots = opts.windKnots;
      state.fuel = opts.fuel !== undefined ? opts.fuel : 84;
      state.lowFuel = state.fuel <= 22 && state.fuel > 0; state.fuelOut = state.fuel <= 0;
      state.inThermal = !!opts.inThermal; state.thermalStrength = opts.inThermal ? 0.8 : 0;
      state.isSkimming = !!opts.isSkimming; state.isNearMiss = !!opts.isNearMiss;
      state.landingRollout = false; state.rolloutTimer = 0;
      state.pitchInput = opts.pitchInput || 0; state.rollInput = opts.rollInput || 0;
      state.isBraking = !!opts.isBraking; state.flapsDeployed = !!opts.flapsDeployed;

      syncTransform();
      forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
      state.velocity.copy(forwardVec).multiplyScalar(state.speed);
      state.verticalSpeed = opts.verticalSpeed !== undefined ? opts.verticalSpeed : state.velocity.y;
      state.altitudeMSL = state.position.y;
      state.altitudeAGL = Math.max(0, state.position.y - (terrain.getHeightAt(state.position.x, state.position.z) + GEAR_H));
    }

    function evaluateSummitTouchdown() {
      var speedKmh = state.speed * 3.6;
      var sinkRate = Math.max(0, -state.verticalSpeed);
      var headingErr = Math.abs(shortestAngleDiffDeg(state.headingDeg, 0));
      var bankDeg = Math.abs((state.roll * 180) / Math.PI);
      var centerOffset = Math.abs(state.position.x - terrain.SUMMIT_RUNWAY.x);

      var forg = refitMods.landingForgive || 1;
      if (sinkRate > 10.8 * forg) return { ok: false, cause: 'HARD LANDING', detail: 'Touchdown sink rate was too steep (' + sinkRate.toFixed(1) + ' m/s). Flare gently before wheels meet the summit asphalt.' };
      if (speedKmh > 225 * (1 + (forg - 1) * 0.45)) return { ok: false, cause: 'HARD LANDING', detail: 'Approach speed was too hot (' + Math.round(speedKmh) + ' km/h). Use Space airbrake before the summit threshold.' };
      if (headingErr > 32 || bankDeg > 26) return { ok: false, cause: 'HARD LANDING', detail: 'Misaligned touchdown (' + Math.round(headingErr) + '° off centerline, ' + Math.round(bankDeg) + '° bank). Level wings on final approach.' };

      var q = (speedKmh <= 155 * (1 + (forg - 1) * 0.3) ? 40 : speedKmh <= 185 ? 28 : 14) +
              (sinkRate <= 3.5 * forg ? 40 : sinkRate <= 6.2 * forg ? 28 : 14) +
              (headingErr <= 8 && centerOffset <= 10 ? 20 : headingErr <= 18 ? 12 : 5);
      var rating = q >= 85 ? 'BUTTER TOUCHDOWN' : q >= 65 ? 'SMOOTH LANDING' : 'FIRM LANDING';
      var bonus = q >= 85 ? 1500 : q >= 65 ? 1050 : 650;
      return { ok: true, rating: rating, bonus: bonus, speedKmh: Math.round(speedKmh), sinkRate: Number(sinkRate.toFixed(1)), headingErr: Math.round(headingErr), centerOffset: Number(centerOffset.toFixed(1)) };
    }

    function updateWindAndStorm(h, elapsedTime, ringsCleared) {
      var stormMix = terrain.getStormIntensityAt ? terrain.getStormIntensityAt(state.position.z) : 0;
      state.stormIntensity = stormMix;
      state.inStorm = stormMix > 0.22 && !state.onGround;
      state.gustsEnabled = state.inStorm || ringsCleared >= 4;

      if (state.onGround) {
        state.windX = 2.2 + Math.sin(elapsedTime * 0.4) * 0.8; state.windZ = 0.9; state.gustActive = false;
        applyWeatherFront(state.position.z < -3780 ? WEATHER_FRONTS[2] : WEATHER_FRONTS[0]);
        computeWindTelemetry(); return;
      }

      state.gustPhase += h;
      var summitCalm = 1 - clamp((-5450 - state.position.z) / 380, 0, 0.72);
      var inLeg3 = ringsCleared >= 8 || state.position.z < -3780;
      var inLeg2Front = !inLeg3 && (stormMix > 0.15 || ringsCleared >= 4 || state.position.z < -2020);
      if (inLeg2Front) {
        applyWeatherFront(WEATHER_FRONTS[1]);
        var frontPow = Math.max(stormMix, 0.38);
        var burst = Math.pow(Math.max(0, Math.sin(elapsedTime * 0.42 - 0.3)), 3);
        var stormWindX = ((Math.sin(elapsedTime * 0.68) * 0.68 + Math.sin(elapsedTime * 1.62 + 1.4) * 0.56) * 7.8 + burst * 9.5) * (0.55 + frontPow * 0.45);
        state.windX = lerp(state.windX, stormWindX, clamp(h * 2.5, 0, 1));
        state.windZ = lerp(state.windZ, 2.4 + Math.cos(elapsedTime * 0.52) * 2.2, clamp(h * 2.5, 0, 1));
        state.gustActive = Math.abs(state.windX) > 6.2;
      } else if (inLeg3) {
        applyWeatherFront(WEATHER_FRONTS[2]);
        var ridgeX = (Math.sin(elapsedTime * 0.54) * 5.2 + Math.sin(elapsedTime * 1.18) * 2.4) * summitCalm;
        state.windX = lerp(state.windX, ridgeX, clamp(h * 2.2, 0, 1));
        state.windZ = lerp(state.windZ, 1.5 * summitCalm, clamp(h * 2.2, 0, 1));
        state.gustActive = Math.abs(state.windX) > 6.6;
      } else {
        applyWeatherFront(WEATHER_FRONTS[0]);
        state.windX = lerp(state.windX, 2.6 + Math.sin(elapsedTime * 0.45) * 1.4, clamp(h * 2.0, 0, 1));
        state.windZ = lerp(state.windZ, 1.0 + Math.cos(elapsedTime * 0.35) * 0.6, clamp(h * 2.0, 0, 1));
        state.gustActive = false;
      }
      computeWindTelemetry();
    }

    function updateFuelSystem(h) {
      if (state.landingRollout) return;
      var burnRate = (state.onGround ? 0.05 + state.throttle * 0.14 : 0.14 + state.throttle * 0.44) * refitMods.fuelBurnMult;
      state.fuel = clamp(state.fuel - burnRate * h, 0, 100);
      state.lowFuel = state.fuel <= 22 && state.fuel > 0;
      state.fuelOut = state.fuel <= 0;
      if (state.fuelOut) { state.throttle = 0; if (!state.onGround) state.dryGlideTimer += h; }
      else state.dryGlideTimer = 0;
    }

    function step(dt, input, ringsCleared, elapsedTime, thermalInfo) {
      var h = Math.min(dt, 0.05);
      state.prevPosition.copy(state.position);
      var thermalBonusTick = false, skimBonusTick = false, nearMissTick = false;

      var keyPitch = (input.pitchUp ? 1 : 0) - (input.pitchDown ? 1 : 0);
      var keyRoll = (input.rollRight ? 1 : 0) - (input.rollLeft ? 1 : 0);
      var pitchCmd = keyPitch, rollCmd = keyRoll;
      if (input.mouseActive) {
        if (keyPitch === 0 && Math.abs(input.mouseY) > 0.06) pitchCmd = clamp(-input.mouseY * 1.15, -1, 1);
        if (keyRoll === 0 && Math.abs(input.mouseX) > 0.06) rollCmd = clamp(input.mouseX * 1.2, -1, 1);
      }

      state.pitchInput = pitchCmd; state.rollInput = rollCmd;
      state.isBraking = !!input.brake;
      state.flapsDeployed = !!input.brake || (!state.onGround && ringsCleared >= 12 && state.speed < 52);

      // Landing rollout deceleration on Summit Strip
      if (state.landingRollout) {
        state.rolloutTimer += h;
        state.throttle = Math.max(0, state.throttle - h * 0.9);
        state.speed = Math.max(0, state.speed - h * 26.0);
        state.pitch = lerp(state.pitch, 0.0, clamp(h * 7, 0, 1));
        state.roll = lerp(state.roll, 0.0, clamp(h * 8, 0, 1));
        state.yaw = lerp(state.yaw, 0.0, clamp(h * 2.5, 0, 1));
        state.verticalSpeed = 0; state.inThermal = state.isSkimming = false;
        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.position.addScaledVector(state.velocity, h);
        state.position.y = terrain.SUMMIT_RUNWAY.y + GEAR_H;
        state.position.x = clamp(state.position.x, terrain.SUMMIT_RUNWAY.x - terrain.SUMMIT_RUNWAY.width * 0.44, terrain.SUMMIT_RUNWAY.x + terrain.SUMMIT_RUNWAY.width * 0.44);
        state.altitudeMSL = state.position.y; state.altitudeAGL = 0;
        return (state.speed < 10 || state.rolloutTimer > 1.75) ? { event: 'victory', landingReport: state.landingReport } : { event: 'none' };
      }

      if (!state.fuelOut) {
        if (input.throttleUp) state.throttle = clamp(state.throttle + h * 0.62, 0, 1);
        if (input.brake) state.throttle = clamp(state.throttle - h * 0.72, 0, 1);
      }
      updateFuelSystem(h);
      updateWindAndStorm(h, elapsedTime, ringsCleared);

      var onValley = terrain.isOnRunway(state.position.x, state.position.z, terrain.VALLEY_RUNWAY, 6, 12);
      var onSummit = terrain.isOnRunway(state.position.x, state.position.z, terrain.SUMMIT_RUNWAY, 8, 16);

      if (state.onGround) {
        var groundThrust = state.fuelOut ? 0 : state.throttle * 27.5 * refitMods.accelMult;
        state.speed = clamp(state.speed + (groundThrust - (1.15 + state.speed * 0.055 + (input.brake ? 16.0 : 0))) * h, 0, 56);
        state.yaw += rollCmd * -0.78 * clamp(state.speed / 16, 0.15, 1) * h;
        state.roll = lerp(state.roll, 0, clamp(h * 8, 0, 1));
        if (state.speed >= TAKEOFF_SPEED && pitchCmd > 0.15) {
          state.pitch = clamp(state.pitch + pitchCmd * 0.82 * h, 0, 0.34);
          if (state.pitch > 0.08) { state.onGround = false; state.hasTakenOff = true; }
        } else if (state.speed >= 43.5 && state.throttle > 0.65) {
          state.pitch = 0.12; state.onGround = false; state.hasTakenOff = true;
        } else {
          state.pitch = lerp(state.pitch, 0.01, clamp(h * 6, 0, 1));
        }

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.position.addScaledVector(state.velocity, h);

        var groundH = onValley ? terrain.VALLEY_RUNWAY.y : onSummit ? terrain.SUMMIT_RUNWAY.y : terrain.getHeightAt(state.position.x, state.position.z);
        if (state.onGround && !onValley && !onSummit) {
          if (state.speed >= TAKEOFF_SPEED * 0.9) { state.onGround = false; state.hasTakenOff = true; }
          else state.position.y = groundH + GEAR_H;
        } else if (state.onGround) state.position.y = groundH + GEAR_H;

        state.verticalSpeed = 0; state.isStalling = state.stallWarning = state.inThermal = state.isSkimming = false; state.thermalStrength = 0;
      } else {
        // Airborne flight dynamics (with equipped refit modifiers)
        var speedAuth = clamp((state.speed - 14) / 34, 0.28, 1.12);
        var gustScale = 1 - refitMods.gustResist;
        state.roll = Math.abs(rollCmd) < 0.04 ? lerp(state.roll, 0, clamp(h * 0.85, 0, 1)) : clamp(state.roll - rollCmd * 1.95 * (1 + refitMods.rollAuthBonus) * speedAuth * h, -MAX_ROLL, MAX_ROLL);
        if (state.gustActive || state.inStorm) {
          state.roll = clamp(state.roll + (state.windX / 15) * (state.inStorm ? 0.26 : 0.18) * gustScale * Math.sin(elapsedTime * 2.5) * h, -MAX_ROLL, MAX_ROLL);
        }
        state.yaw += Math.sin(state.roll) * 0.94 * clamp(52 / Math.max(state.speed, 26), 0.72, 1.25) * h;
        state.pitch = clamp(state.pitch + pitchCmd * 1.26 * speedAuth * h, -MAX_PITCH, MAX_PITCH);
        if (Math.abs(pitchCmd) < 0.04) state.pitch = lerp(state.pitch, 0.0, clamp(h * 0.28, 0, 1));

        var effMaxSpd = MAX_SPEED + refitMods.maxSpeedBonus;
        var thrustAccel = state.fuelOut ? 0.0 : (4.2 + state.throttle * 26.8) * refitMods.accelMult;
        var netAccel = thrustAccel - 0.00425 * state.speed * state.speed - Math.abs(Math.sin(state.roll)) * 3.8 - (input.brake ? (13.5 + state.speed * 0.14) * refitMods.brakeMult : 0) - GRAVITY * Math.sin(state.pitch) * 1.18;
        state.speed = clamp(state.speed + netAccel * h, 14, effMaxSpd);

        var effStall = Math.max(19, STALL_SPEED + refitMods.stallDelta);
        var effStallWarn = Math.max(23.5, STALL_WARN_SPEED + refitMods.stallDelta);
        var liftRatio = clamp(Math.pow(state.speed / effStall, 2), 0, 1.4);
        state.stallWarning = state.speed < effStallWarn;
        state.isStalling = state.speed < effStall;
        var stallSink = state.isStalling ? (state.pitch = lerp(state.pitch, -0.44, clamp(h * 1.9, 0, 1)), -(1 - clamp(liftRatio, 0, 1)) * 17.5) : -Math.max(0, 1 - Math.cos(state.roll)) * 3.4;

        var thermalLiftY = 0;
        if (thermalInfo && thermalInfo.active) {
          state.inThermal = true; state.thermalStrength = thermalInfo.strength;
          thermalLiftY = 9.8 * thermalInfo.strength * refitMods.thermalLiftMult;
          state.speed = clamp(state.speed + 2.4 * thermalInfo.strength * h, 14, effMaxSpd);
          state.thermalScoreAccum += h;
          if (state.thermalScoreAccum >= 0.72) { state.thermalScoreAccum = 0; thermalBonusTick = true; }
        } else { state.inThermal = false; state.thermalStrength = 0; state.thermalScoreAccum = 0; }

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.velocity.y += stallSink + thermalLiftY;
        state.velocity.x += state.windX * 0.65 * gustScale;
        state.position.addScaledVector(state.velocity, h);
        state.verticalSpeed = state.velocity.y;

        if (state.position.y > 1050) { state.position.y = 1050; state.pitch = Math.min(state.pitch, -0.05); }
        state.position.x = clamp(state.position.x, -2000, 2000);
        state.position.z = clamp(state.position.z, -6650, 580);
      }

      // Ground contact, canyon skim, cliff near-miss, touchdown & defeat checks
      var terrainY = terrain.getHeightAt(state.position.x, state.position.z);
      var riverY = terrain.getRiverElevation(state.position.z);
      var surfaceY = state.position.z > -5260 ? Math.max(terrainY, riverY) : terrainY;
      state.altitudeMSL = state.position.y;
      state.altitudeAGL = Math.max(0, state.position.y - (surfaceY + GEAR_H));

      state.nearMissCooldown = Math.max(0, state.nearMissCooldown - h);
      state.isNearMiss = false;
      if (!state.onGround && !onValley && !onSummit && state.altitudeAGL < 24 && state.speed > 40) {
        state.isSkimming = true; state.skimScoreAccum += h;
        if (state.skimScoreAccum >= 0.85) { state.skimScoreAccum = 0; skimBonusTick = true; }
      } else { state.isSkimming = false; state.skimScoreAccum = 0; }

      if (!state.onGround && !onValley && !onSummit && state.speed > 45 && state.altitudeAGL >= 10) {
        var sideClear = Math.min(state.position.y - terrain.getHeightAt(state.position.x - 24, state.position.z - 12), state.position.y - terrain.getHeightAt(state.position.x + 24, state.position.z - 12));
        if (sideClear < 14 && sideClear > 1.2) {
          state.isNearMiss = true;
          if (state.nearMissCooldown <= 0) { state.nearMissCooldown = 2.4; nearMissTick = true; }
        }
      }

      if (!state.onGround) {
        if (state.fuelOut && (state.isStalling || state.dryGlideTimer > 6.5)) {
          return { event: 'defeat', cause: 'FUEL EXHAUSTED', detail: 'Fuel tanks ran dry before reaching the summit strip. Gather starlight pickups to replenish fuel.' };
        }
        if (terrain.isOnRunway(state.position.x, state.position.z, terrain.SUMMIT_RUNWAY, 6, 12) && state.verticalSpeed < -0.5 && state.position.y <= terrain.SUMMIT_RUNWAY.y + GEAR_H + 0.65) {
          var evalRes = evaluateSummitTouchdown();
          if (evalRes.ok) {
            state.position.y = terrain.SUMMIT_RUNWAY.y + GEAR_H; state.onGround = true; state.landingRollout = true; state.rolloutTimer = 0; state.landingReport = evalRes;
            return { event: 'touchdown', landingReport: evalRes };
          }
          return { event: 'defeat', cause: evalRes.cause, detail: evalRes.detail };
        }
        if (terrain.isOnRunway(state.position.x, state.position.z, terrain.VALLEY_RUNWAY, 5, 10) && state.verticalSpeed < -0.5 && state.position.y <= terrain.VALLEY_RUNWAY.y + GEAR_H + 0.35) {
          if (-state.verticalSpeed < 9.5 && Math.abs(state.roll) < 0.35) {
            state.position.y = terrain.VALLEY_RUNWAY.y + GEAR_H; state.onGround = true; state.pitch = 0.01; state.roll = 0; return { event: 'none' };
          }
          return { event: 'defeat', cause: 'HARD LANDING', detail: 'Aircraft struck the valley strip at an unsafe sink rate.' };
        }
        if (state.position.y <= surfaceY + GEAR_H * 0.85) {
          if (state.fuelOut) return { event: 'defeat', cause: 'FUEL EXHAUSTED', detail: 'Engine flamed out with empty fuel tanks over the canyon. Collect starlight to top up fuel.' };
          if (state.isStalling) return { event: 'defeat', cause: 'STALL CRASH', detail: 'Airspeed dropped below stall threshold over the canyon. Keep throttle up during climbs.' };
          var hitWater = state.position.z > -5260 && riverY >= terrainY - 0.5;
          return { event: 'defeat', cause: 'TERRAIN STRIKE', detail: hitWater ? 'Aircraft clipped the canyon river below the flight corridor.' : 'Aircraft impacted the pine-covered canyon ridge.' };
        }
      }

      return { event: 'none', thermalBonusTick: thermalBonusTick, skimBonusTick: skimBonusTick, nearMissTick: nearMissTick };
    }

    return { state: state, STALL_SPEED: STALL_SPEED, STALL_WARN_SPEED: STALL_WARN_SPEED, resetToValleyStrip: resetToValleyStrip, addFuel: addFuel, setPose: setPose, setRefitModifiers: setRefitModifiers, getRefitModifiers: function () { return refitMods; }, step: step };
  };
})();
