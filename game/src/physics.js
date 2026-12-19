/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Arcade-Real Flight Physics Model
   Simulates airspeed, throttle/thrust, aerodynamic drag & airbrake, gravity
   energy exchange in climbs/dives, speed-dependent lift, stall buffet and
   nose drop, coordinated banked turns, upper-canyon crosswind gusts,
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
    var d = ((deg % 360) + 360) % 360;
    return d;
  }

  function shortestAngleDiffDeg(a, b) {
    var d = ((a - b + 540) % 360) - 180;
    return d;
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

      // Flight regimes & warnings
      onGround: true,
      hasTakenOff: false,
      isStalling: false,
      stallWarning: false,
      gustsEnabled: false,
      gustActive: false,
      windX: 0,           // m/s lateral wind
      windKnots: 0,

      // Landing evaluation
      landingRollout: false,
      rolloutTimer: 0,
      landingReport: null,

      // Internal timers
      gustPhase: 0
    };

    var forwardVec = new THREE.Vector3();

    function syncTransform() {
      state.euler.set(state.pitch, state.yaw, state.roll, 'YXZ');
      state.quaternion.setFromEuler(state.euler);
      state.headingDeg = normalizeAngleDeg((-state.yaw * 180) / Math.PI);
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

      state.onGround = true;
      state.hasTakenOff = false;
      state.isStalling = false;
      state.stallWarning = false;
      state.gustsEnabled = false;
      state.gustActive = false;
      state.windX = 0;
      state.windKnots = 0;

      state.landingRollout = false;
      state.rolloutTimer = 0;
      state.landingReport = null;
      state.gustPhase = 0;

      syncTransform();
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
      state.windX = opts.windX || 0;
      state.windKnots = Math.round(Math.abs(state.windX) * 1.94384);
      state.landingRollout = false;
      state.rolloutTimer = 0;
      state.pitchInput = opts.pitchInput || 0;
      state.rollInput = opts.rollInput || 0;
      state.isBraking = !!opts.isBraking;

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

      // Fail conditions for an unsafe / hard landing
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

      // Compute landing quality & bonus points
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

    function step(dt, input, ringsCleared, elapsedTime) {
      var h = Math.min(dt, 0.05);
      state.prevPosition.copy(state.position);

      // Activate canyon crosswind gusts after Ring 7
      state.gustsEnabled = ringsCleared >= 7;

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

      // ---- 2. Landing Rollout Mode (after clean summit touchdown) ----
      if (state.landingRollout) {
        state.rolloutTimer += h;
        state.throttle = Math.max(0, state.throttle - h * 0.9);
        state.speed = Math.max(0, state.speed - h * 26.0);
        state.pitch = lerp(state.pitch, 0.0, clamp(h * 7, 0, 1));
        state.roll = lerp(state.roll, 0.0, clamp(h * 8, 0, 1));
        state.yaw = lerp(state.yaw, 0.0, clamp(h * 2.5, 0, 1));
        state.verticalSpeed = 0;

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.position.addScaledVector(state.velocity, h);
        state.position.y = terrain.SUMMIT_RUNWAY.y + GEAR_H;
        // Keep safely within summit asphalt width on rollout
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

      // ---- 3. Throttle & Braking ----
      if (input.throttleUp) {
        state.throttle = clamp(state.throttle + h * 0.62, 0, 1);
      }
      if (input.brake) {
        state.throttle = clamp(state.throttle - h * 0.72, 0, 1);
      }

      // ---- 4. Crosswind Gust Model (Upper Gorge) ----
      if (state.gustsEnabled && !state.onGround) {
        state.gustPhase += h;
        var waveA = Math.sin(elapsedTime * 0.62) * 0.65;
        var waveB = Math.sin(elapsedTime * 1.48 + 1.7) * 0.55;
        var burst = Math.pow(Math.max(0, Math.sin(elapsedTime * 0.37 - 0.5)), 3);
        var rawWind = (waveA + waveB) * 7.5 + burst * 11.5;
        // Fade gusts gently when right over the summit threshold so landing stays fair
        var summitCalm = 1 - clamp((-5450 - state.position.z) / 380, 0, 0.65);
        state.windX = rawWind * summitCalm;
        state.windKnots = Math.round(Math.abs(state.windX) * 1.94384);
        state.gustActive = Math.abs(state.windX) > 6.8;
      } else {
        state.windX = lerp(state.windX, 0, clamp(h * 3, 0, 1));
        state.windKnots = Math.round(Math.abs(state.windX) * 1.94384);
        state.gustActive = false;
      }

      // ---- 5. Ground Handling vs Airborne Flight Dynamics ----
      var onValley = terrain.isOnRunway(state.position.x, state.position.z, terrain.VALLEY_RUNWAY, 6, 12);
      var onSummit = terrain.isOnRunway(state.position.x, state.position.z, terrain.SUMMIT_RUNWAY, 8, 16);

      if (state.onGround) {
        // Ground acceleration & braking
        var groundThrust = state.throttle * 27.5;
        var rollingDrag = 1.15 + state.speed * 0.055 + (input.brake ? 16.0 : 0);
        state.speed = clamp(state.speed + (groundThrust - rollingDrag) * h, 0, 56);

        // Ground nosewheel steering
        var steerRate = rollCmd * -0.78 * clamp(state.speed / 16, 0.15, 1);
        state.yaw += steerRate * h;
        state.roll = lerp(state.roll, 0, clamp(h * 8, 0, 1));

        // Rotation & Liftoff
        if (state.speed >= TAKEOFF_SPEED && pitchCmd > 0.15) {
          state.pitch = clamp(state.pitch + pitchCmd * 0.82 * h, 0, 0.34);
          if (state.pitch > 0.08) {
            state.onGround = false;
            state.hasTakenOff = true;
          }
        } else if (state.speed >= 43.5 && state.throttle > 0.65) {
          // Gentle natural liftoff if running fast down the valley strip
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

        // If plane rolled off the end of the valley strip at decent speed, become airborne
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
      } else {
        // ---- AIRBORNE FLIGHT MODEL ----
        var speedAuthority = clamp((state.speed - 14) / 34, 0.28, 1.12);

        // Roll control with gentle natural stability
        var rollRate = -rollCmd * 1.95 * speedAuthority;
        if (Math.abs(rollCmd) < 0.04) {
          // Subtle dihedral self-leveling when stick released
          state.roll = lerp(state.roll, 0, clamp(h * 0.85, 0, 1));
        } else {
          state.roll = clamp(state.roll + rollRate * h, -MAX_ROLL, MAX_ROLL);
        }

        // Crosswind gust induces slight bank perturbation
        if (state.gustActive) {
          var gustRollTorque = (state.windX / 16) * 0.22 * Math.sin(elapsedTime * 2.4);
          state.roll = clamp(state.roll + gustRollTorque * h, -MAX_ROLL, MAX_ROLL);
        }

        // Coordinated turn yaw rate from wing bank angle
        var turnFactor = 0.94 * clamp(52 / Math.max(state.speed, 26), 0.72, 1.25);
        state.yaw += Math.sin(state.roll) * turnFactor * h;

        // Pitch control
        var pitchRate = pitchCmd * 1.26 * speedAuthority;
        state.pitch = clamp(state.pitch + pitchRate * h, -MAX_PITCH, MAX_PITCH);
        if (Math.abs(pitchCmd) < 0.04) {
          // Slight pitch trim damping toward gentle level flight
          state.pitch = lerp(state.pitch, 0.0, clamp(h * 0.28, 0, 1));
        }

        // Airspeed: thrust, parasitic drag, induced bank drag, airbrake, and gravity
        var thrustAccel = 4.2 + state.throttle * 26.8;
        var baseDrag = 0.00425 * state.speed * state.speed;
        var bankDrag = Math.abs(Math.sin(state.roll)) * 3.8;
        var brakeDrag = input.brake ? 13.5 + state.speed * 0.14 : 0;
        var gravityAlongPath = -GRAVITY * Math.sin(state.pitch) * 1.18;

        var netAccel = thrustAccel - baseDrag - bankDrag - brakeDrag + gravityAlongPath;
        state.speed = clamp(state.speed + netAccel * h, 14, MAX_SPEED);

        // Lift & Stall Mechanics
        var liftRatio = clamp(Math.pow(state.speed / STALL_SPEED, 2), 0, 1.4);
        state.stallWarning = state.speed < STALL_WARN_SPEED;
        state.isStalling = state.speed < STALL_SPEED;

        var stallSink = 0;
        if (state.isStalling) {
          // Aerodynamic stall: nose drops to regain speed & sink rate rises
          state.pitch = lerp(state.pitch, -0.44, clamp(h * 1.9, 0, 1));
          stallSink = -(1 - clamp(liftRatio, 0, 1)) * 17.5;
        } else {
          // Gentle gravity sag during steep banks without back-stick
          var bankLiftLoss = Math.max(0, 1 - Math.cos(state.roll)) * 3.4;
          stallSink = -bankLiftLoss;
        }

        syncTransform();
        forwardVec.set(0, 0, -1).applyQuaternion(state.quaternion);
        state.velocity.copy(forwardVec).multiplyScalar(state.speed);
        state.velocity.y += stallSink;
        state.velocity.x += state.windX * 0.72;

        state.position.addScaledVector(state.velocity, h);
        state.verticalSpeed = state.velocity.y;

        // Soft ceiling & outer valley boundary guardrails
        if (state.position.y > 1050) {
          state.position.y = 1050;
          state.pitch = Math.min(state.pitch, -0.05);
        }
        state.position.x = clamp(state.position.x, -2000, 2000);
        state.position.z = clamp(state.position.z, -6650, 580);
      }

      // ---- 6. Ground Contact, Touchdown & Terrain Collision Checks ----
      var terrainY = terrain.getHeightAt(state.position.x, state.position.z);
      var riverY = terrain.getRiverElevation(state.position.z);
      var surfaceY = state.position.z > -5260 ? Math.max(terrainY, riverY) : terrainY;

      state.altitudeMSL = state.position.y;
      state.altitudeAGL = Math.max(0, state.position.y - (surfaceY + GEAR_H));

      if (!state.onGround) {
        // Check Summit Runway Touchdown first
        var overSummit = terrain.isOnRunway(state.position.x, state.position.z, terrain.SUMMIT_RUNWAY, 6, 12);
        // A touchdown must be descending: without this, the frame the wheels
        // leave a runway at rotation is read back as a landing on it.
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

        // Check Valley Runway touch-and-go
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

        // Check Terrain or River Strike
        if (state.position.y <= surfaceY + GEAR_H * 0.85) {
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

      return { event: 'none' };
    }

    return {
      state: state,
      STALL_SPEED: STALL_SPEED,
      STALL_WARN_SPEED: STALL_WARN_SPEED,
      resetToValleyStrip: resetToValleyStrip,
      setPose: setPose,
      step: step
    };
  };
})();
