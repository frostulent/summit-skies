/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — 12 Golden Rings Course & Starlight Pickups
   Places the 12 progressive canyon rings (shrinking radius as the canyon
   narrows), active ring guiding beam and orbiting particles, green fade-out
   on pass, 32 bobbing starlight octahedra between rings, and burst FX.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var RING_COUNT = 12;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function createGlowSpriteTexture(innerHex, outerRgba) {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0.0, innerHex || '#ffffff');
    grad.addColorStop(0.32, outerRgba || 'rgba(255, 210, 96, 0.72)');
    grad.addColorStop(0.68, 'rgba(255, 168, 52, 0.18)');
    grad.addColorStop(1.0, 'rgba(255, 168, 52, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Shortest distance from point P to line segment A-B
  function pointToSegmentDistance(p, a, b) {
    var abx = b.x - a.x;
    var aby = b.y - a.y;
    var abz = b.z - a.z;
    var lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-6) return p.distanceTo(a);
    var t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq, 0, 1);
    var cx = a.x + abx * t;
    var cy = a.y + aby * t;
    var cz = a.z + abz * t;
    var dx = p.x - cx;
    var dy = p.y - cy;
    var dz = p.z - cz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createCourse(scene, terrain)
  // ------------------------------------------------------------------------
  SS.createCourse = function (scene, terrain) {
    var courseGroup = new THREE.Group();
    scene.add(courseGroup);

    var goldHaloTex = createGlowSpriteTexture('#fff7d6', 'rgba(255, 206, 86, 0.85)');
    var cyanHaloTex = createGlowSpriteTexture('#e6ffff', 'rgba(84, 240, 255, 0.85)');

    // ---- 1. Define the 12 Ring Waypoints Along the Winding Canyon ----
    var ringSpecs = [
      { z: -560,  xOff: 0,   altAboveFloor: 64,  radius: 23.0 },
      { z: -960,  xOff: 14,  altAboveFloor: 78,  radius: 22.0 },
      { z: -1380, xOff: 18,  altAboveFloor: 92,  radius: 21.0 },
      { z: -1810, xOff: -12, altAboveFloor: 84,  radius: 20.0 },
      { z: -2240, xOff: -20, altAboveFloor: 98,  radius: 19.0 },
      { z: -2680, xOff: -10, altAboveFloor: 108, radius: 18.2 },
      { z: -3110, xOff: -18, altAboveFloor: 118, radius: 17.5 },
      { z: -3540, xOff: 10,  altAboveFloor: 126, radius: 16.8 }, // Crosswinds start after Ring 7
      { z: -3960, xOff: 16,  altAboveFloor: 138, radius: 16.0 },
      { z: -4370, xOff: -8,  altAboveFloor: 148, radius: 15.2 },
      { z: -4760, xOff: 6,   altAboveFloor: 158, radius: 14.6 },
      { z: -5140, xOff: 0,   altAboveFloor: 156, radius: 14.0 }  // High summit gateway
    ];

    var rings = [];
    var chevronGeo = new THREE.ConeGeometry(2.1, 4.2, 4);

    for (var i = 0; i < RING_COUNT; i++) {
      var spec = ringSpecs[i];
      var rx = terrain.getCanyonCenterX(spec.z) + spec.xOff;
      var floorY = terrain.getCanyonFloorElevation(spec.z);
      var terrainY = terrain.getHeightAt(rx, spec.z);
      var ry = Math.max(floorY + spec.altAboveFloor, terrainY + spec.radius + 20);

      // Compute tangent yaw pointing along canyon travel (-Z)
      var aheadX = terrain.getCanyonCenterX(spec.z - 140);
      var behindX = terrain.getCanyonCenterX(spec.z + 140);
      var yaw = Math.atan2(-(aheadX - behindX), 280);

      var group = new THREE.Group();
      group.position.set(rx, ry, spec.z);
      group.rotation.y = yaw;

      // Primary gold torus ring
      var outerMat = new THREE.MeshStandardMaterial({
        color: 0xffd25a,
        emissive: 0xff941a,
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.68,
        transparent: true,
        opacity: 1.0
      });
      var outerMesh = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius, 1.38, 12, 36),
        outerMat
      );
      group.add(outerMesh);

      // Inner bright energy filament ring
      var innerMat = new THREE.MeshBasicMaterial({
        color: 0xfff0b0,
        transparent: true,
        opacity: 0.92
      });
      var innerMesh = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius - 1.65, 0.38, 8, 36),
        innerMat
      );
      group.add(innerMesh);

      // 4 cardinal glowing chevron markers around the torus rim
      var chevMat = new THREE.MeshStandardMaterial({
        color: 0xffe48f,
        emissive: 0xffa62e,
        emissiveIntensity: 0.65,
        roughness: 0.3,
        metalness: 0.5,
        transparent: true,
        opacity: 1.0
      });
      for (var c = 0; c < 4; c++) {
        var ang = (c * Math.PI) / 2;
        var chev = new THREE.Mesh(chevronGeo, chevMat);
        var dist = spec.radius + 2.4;
        chev.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 0);
        chev.rotation.z = ang + Math.PI / 2;
        group.add(chev);
      }

      courseGroup.add(group);

      // Normal vector pointing forward along the ring's axis (-Z in ring space)
      var normal = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();

      rings.push({
        index: i,
        position: new THREE.Vector3(rx, ry, spec.z),
        radius: spec.radius,
        yaw: yaw,
        normal: normal,
        group: group,
        outerMat: outerMat,
        innerMat: innerMat,
        chevMat: chevMat,
        passed: false,
        fadeProgress: 0
      });
    }

    // ---- 2. Active Next-Ring Guiding Beam & Orbiting Sparkle Particles ----
    var activeFxGroup = new THREE.Group();
    courseGroup.add(activeFxGroup);

    var beamMat = new THREE.MeshBasicMaterial({
      color: 0xffc852,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var activeBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 11.5, 420, 12, 1, true),
      beamMat
    );
    activeBeam.position.y = 140;
    activeFxGroup.add(activeBeam);

    // Subtle soft glow halo centered on the active ring
    var activeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: goldHaloTex,
        color: 0xffcf64,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    activeHalo.scale.set(60, 60, 1);
    activeFxGroup.add(activeHalo);

    // Orbiting sparkle points around active ring
    var orbitCount = 28;
    var orbitPositions = new Float32Array(orbitCount * 3);
    var orbitGeo = new THREE.BufferGeometry();
    orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPositions, 3));
    var orbitMat = new THREE.PointsMaterial({
      map: goldHaloTex,
      color: 0xffe48c,
      size: 4.8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var orbitPoints = new THREE.Points(orbitGeo, orbitMat);
    activeFxGroup.add(orbitPoints);

    // ---- 3. Starlight Pickups Between Rings (32 Glowing Octahedra) ----
    var starlights = [];
    var starCoreGeo = new THREE.OctahedronGeometry(2.6, 0);
    var starShellGeo = new THREE.OctahedronGeometry(4.0, 0);

    var starCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfff5c2,
      emissive: 0x52ecff,
      emissiveIntensity: 0.95,
      roughness: 0.15,
      metalness: 0.4,
      flatShading: true
    });
    var starShellMat = new THREE.MeshBasicMaterial({
      color: 0xffd268,
      wireframe: true,
      transparent: true,
      opacity: 0.65
    });

    // Build smooth waypoint arc list: start climb + between rings + final approach
    var anchorPts = [
      new THREE.Vector3(terrain.VALLEY_RUNWAY.x, terrain.VALLEY_RUNWAY.y + 42, -310)
    ];
    for (var rIdx = 0; rIdx < RING_COUNT; rIdx++) {
      anchorPts.push(rings[rIdx].position.clone());
    }
    anchorPts.push(
      new THREE.Vector3(
        terrain.SUMMIT_RUNWAY.x,
        terrain.SUMMIT_RUNWAY.y + 62,
        terrain.SUMMIT_RUNWAY.zStart + 130
      )
    );

    for (var seg = 0; seg < anchorPts.length - 1; seg++) {
      var pA = anchorPts[seg];
      var pB = anchorPts[seg + 1];
      // 2-3 starlight pickups per leg (total 32)
      var countInSeg = seg === 0 || seg === anchorPts.length - 2 ? 2 : seg % 2 === 1 ? 3 : 2;
      for (var k = 1; k <= countInSeg; k++) {
        var frac = k / (countInSeg + 1);
        var sz = lerp(pA.z, pB.z, frac);
        var canyonX = terrain.getCanyonCenterX(sz);
        var sx = lerp(lerp(pA.x, pB.x, frac), canyonX, 0.55) + Math.sin(seg * 1.9 + k) * 14;
        var sy = lerp(pA.y, pB.y, frac) + Math.sin(frac * Math.PI) * 14;
        var groundAtStar = terrain.getHeightAt(sx, sz);
        sy = Math.max(sy, groundAtStar + 24);

        var starGroup = new THREE.Group();
        starGroup.position.set(sx, sy, sz);

        var core = new THREE.Mesh(starCoreGeo, starCoreMat);
        var shell = new THREE.Mesh(starShellGeo, starShellMat);
        var halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: cyanHaloTex,
            color: 0x8ef7ff,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        halo.scale.set(16, 16, 1);

        starGroup.add(core);
        starGroup.add(shell);
        starGroup.add(halo);
        courseGroup.add(starGroup);

        starlights.push({
          index: starlights.length,
          basePos: new THREE.Vector3(sx, sy, sz),
          group: starGroup,
          core: core,
          shell: shell,
          phase: starlights.length * 0.72,
          collected: false
        });
      }
    }

    // ---- 4. Burst Particle Pool (Ring Pass & Starlight Collection) ----
    var bursts = [];
    var burstGeo = new THREE.OctahedronGeometry(0.9, 0);

    function spawnBurst(pos, hexColor, count) {
      var mat = new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var items = [];
      for (var i = 0; i < count; i++) {
        var m = new THREE.Mesh(burstGeo, mat);
        m.position.copy(pos);
        var theta = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        var elev = (Math.random() - 0.5) * 1.4;
        var spd = 22 + Math.random() * 34;
        var vel = new THREE.Vector3(
          Math.cos(theta) * Math.cos(elev) * spd,
          Math.sin(elev) * spd,
          Math.sin(theta) * Math.cos(elev) * spd
        );
        courseGroup.add(m);
        items.push({ mesh: m, vel: vel });
      }
      bursts.push({ items: items, mat: mat, age: 0, life: 0.75 });
    }

    // ---- 5. Course Progress State ----
    var nextRingIndex = 0;
    var starsCollected = 0;

    function reset() {
      nextRingIndex = 0;
      starsCollected = 0;

      for (var i = 0; i < RING_COUNT; i++) {
        var r = rings[i];
        r.passed = false;
        r.fadeProgress = 0;
        r.group.visible = true;
        r.group.scale.setScalar(1);
        r.outerMat.color.setHex(0xffd25a);
        r.outerMat.emissive.setHex(0xff941a);
        r.outerMat.emissiveIntensity = 0.72;
        r.outerMat.opacity = 1.0;
        r.innerMat.color.setHex(0xfff0b0);
        r.innerMat.opacity = 0.92;
        r.chevMat.color.setHex(0xffe48f);
        r.chevMat.emissive.setHex(0xffa62e);
        r.chevMat.opacity = 1.0;
      }

      for (var s = 0; s < starlights.length; s++) {
        starlights[s].collected = false;
        starlights[s].group.visible = true;
      }

      // Clear any leftover burst meshes
      for (var b = 0; b < bursts.length; b++) {
        for (var j = 0; j < bursts[b].items.length; j++) {
          courseGroup.remove(bursts[b].items[j].mesh);
        }
        bursts[b].mat.dispose();
      }
      bursts.length = 0;

      terrain.setSummitBeaconActive(false);
    }

    // Deterministic course state setup for screenshot modes
    function setProgressForShot(clearedRings, collectedStars) {
      reset();
      nextRingIndex = clamp(clearedRings, 0, RING_COUNT);
      for (var i = 0; i < nextRingIndex; i++) {
        rings[i].passed = true;
        rings[i].fadeProgress = 1;
        rings[i].group.visible = false;
      }

      var targetStars = clamp(collectedStars || 0, 0, starlights.length);
      for (var s = 0; s < targetStars; s++) {
        starlights[s].collected = true;
        starlights[s].group.visible = false;
      }
      starsCollected = targetStars;
      terrain.setSummitBeaconActive(nextRingIndex >= RING_COUNT);
    }

    function getActiveWaypoint() {
      if (nextRingIndex < RING_COUNT) {
        return {
          type: 'ring',
          index: nextRingIndex,
          label: 'RING ' + String(nextRingIndex + 1).padStart(2, '0'),
          position: rings[nextRingIndex].position
        };
      }
      return {
        type: 'summit',
        index: RING_COUNT,
        label: 'SUMMIT RWY',
        position: new THREE.Vector3(
          terrain.SUMMIT_RUNWAY.x,
          terrain.SUMMIT_RUNWAY.y + 8,
          terrain.SUMMIT_RUNWAY.zStart - 40
        )
      };
    }

    function update(dt, elapsedTime, prevPos, currPos, allowCollect) {
      var events = {
        ringPassed: null,
        starCollected: false,
        allRingsComplete: false
      };

      // ---- Check Active Ring Pass (Segment-Plane + Proximity) ----
      if (allowCollect && nextRingIndex < RING_COUNT) {
        var ring = rings[nextRingIndex];
        var distSeg = pointToSegmentDistance(ring.position, prevPos, currPos);
        var passRadius = ring.radius + 4.2; // Generous wingtip tolerance

        // Also check crossing the ring plane along its forward normal
        var prevDot =
          (prevPos.x - ring.position.x) * ring.normal.x +
          (prevPos.z - ring.position.z) * ring.normal.z;
        var currDot =
          (currPos.x - ring.position.x) * ring.normal.x +
          (currPos.z - ring.position.z) * ring.normal.z;
        var crossedPlane = prevDot <= 2.5 && currDot >= -2.5;

        if (distSeg <= passRadius && (crossedPlane || distSeg <= ring.radius * 0.85)) {
          ring.passed = true;
          ring.fadeProgress = 0.001;
          ring.outerMat.color.setHex(0x46ffa8);
          ring.outerMat.emissive.setHex(0x16d984);
          ring.outerMat.emissiveIntensity = 1.45;
          ring.innerMat.color.setHex(0xc8ffee);
          ring.chevMat.color.setHex(0x46ffa8);
          ring.chevMat.emissive.setHex(0x18e088);

          var accuracy = clamp(1 - distSeg / passRadius, 0, 1);
          var isBullseye = accuracy > 0.62;
          var points = 500 + Math.round(accuracy * 250);

          spawnBurst(ring.position, 0x52ffc0, 14);

          nextRingIndex++;
          events.ringPassed = {
            ringNumber: nextRingIndex,
            points: points,
            bullseye: isBullseye
          };

          if (nextRingIndex >= RING_COUNT) {
            events.allRingsComplete = true;
            terrain.setSummitBeaconActive(true);
          }
        }
      }

      // ---- Check Starlight Pickups ----
      for (var s = 0; s < starlights.length; s++) {
        var st = starlights[s];
        if (st.collected) continue;

        var bobY = Math.sin(elapsedTime * 2.7 + st.phase) * 2.2;
        st.group.position.set(st.basePos.x, st.basePos.y + bobY, st.basePos.z);
        st.core.rotation.y = elapsedTime * 2.2 + st.phase;
        st.core.rotation.x = Math.sin(elapsedTime * 1.4 + st.phase) * 0.45;
        st.shell.rotation.y = -elapsedTime * 1.4 + st.phase;
        st.shell.rotation.z = elapsedTime * 1.1;

        if (allowCollect) {
          var sDist = pointToSegmentDistance(st.group.position, prevPos, currPos);
          if (sDist <= 22.5) {
            st.collected = true;
            st.group.visible = false;
            starsCollected++;
            events.starCollected = true;
            spawnBurst(st.group.position, 0x6cf4ff, 10);
          }
        }
      }

      // ---- Animate Rings (Active Pulse, Upcoming Visibility, Passed Green Fade) ----
      for (var i = 0; i < RING_COUNT; i++) {
        var r = rings[i];
        if (r.passed) {
          if (r.fadeProgress < 1) {
            r.fadeProgress = Math.min(1, r.fadeProgress + dt * 1.15);
            var alpha = 1 - r.fadeProgress;
            r.group.scale.setScalar(1 + r.fadeProgress * 0.34);
            r.outerMat.opacity = alpha;
            r.innerMat.opacity = alpha;
            r.chevMat.opacity = alpha;
            if (r.fadeProgress >= 1) {
              r.group.visible = false;
            }
          }
        } else if (i === nextRingIndex) {
          // Active ring pulses brightly
          var pulse = 1 + Math.sin(elapsedTime * 4.2) * 0.045;
          r.group.scale.setScalar(pulse);
          r.outerMat.emissiveIntensity = 1.15 + Math.sin(elapsedTime * 5.0) * 0.35;
          r.outerMat.opacity = 1.0;
          r.innerMat.opacity = 1.0;
          r.chevMat.opacity = 1.0;
        } else {
          // Upcoming rings ahead are warmly visible so player can read the canyon line
          var aheadOffset = i - nextRingIndex;
          var dim = aheadOffset <= 2 ? 0.84 : 0.52;
          r.group.scale.setScalar(1.0);
          r.outerMat.emissiveIntensity = aheadOffset <= 2 ? 0.65 : 0.38;
          r.outerMat.opacity = dim;
          r.innerMat.opacity = dim * 0.8;
          r.chevMat.opacity = dim;
        }
      }

      // ---- Update Active Ring Beam & Orbiting Sparkles ----
      if (nextRingIndex < RING_COUNT) {
        var act = rings[nextRingIndex];
        activeFxGroup.visible = true;
        activeFxGroup.position.copy(act.position);
        activeFxGroup.rotation.y = act.yaw;

        beamMat.opacity = 0.085 + Math.sin(elapsedTime * 4.2) * 0.025;
        var haloScale = act.radius * 2.65 + Math.sin(elapsedTime * 3.6) * 3;
        activeHalo.scale.set(haloScale, haloScale, 1);

        var posArr = orbitGeo.attributes.position.array;
        for (var p = 0; p < orbitCount; p++) {
          var a = (p / orbitCount) * Math.PI * 2 + elapsedTime * 1.45;
          var rad = act.radius + 1.8 + Math.sin(elapsedTime * 3 + p) * 1.4;
          posArr[p * 3] = Math.cos(a) * rad;
          posArr[p * 3 + 1] = Math.sin(a) * rad;
          posArr[p * 3 + 2] = Math.sin(a * 2 + elapsedTime * 2) * 2.2;
        }
        orbitGeo.attributes.position.needsUpdate = true;
      } else {
        activeFxGroup.visible = false;
      }

      // ---- Update Burst Particles ----
      for (var b = bursts.length - 1; b >= 0; b--) {
        var burst = bursts[b];
        burst.age += dt;
        var fracB = burst.age / burst.life;
        if (fracB >= 1) {
          for (var j = 0; j < burst.items.length; j++) {
            courseGroup.remove(burst.items[j].mesh);
          }
          burst.mat.dispose();
          bursts.splice(b, 1);
          continue;
        }
        burst.mat.opacity = 1 - fracB;
        for (var j2 = 0; j2 < burst.items.length; j2++) {
          var item = burst.items[j2];
          item.mesh.position.addScaledVector(item.vel, dt);
          item.vel.multiplyScalar(0.95);
          item.mesh.scale.setScalar(1 - fracB * 0.65);
        }
      }

      return events;
    }

    return {
      rings: rings,
      starlights: starlights,
      RING_COUNT: RING_COUNT,
      TOTAL_STARS: starlights.length,
      getRingsCleared: function () { return nextRingIndex; },
      getStarsCollected: function () { return starsCollected; },
      getActiveWaypoint: getActiveWaypoint,
      reset: reset,
      setProgressForShot: setProgressForShot,
      update: update
    };
  };
})();
