/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — 12 Golden Rings, Named Legs, Combo & Thermals
   Places the 12 progressive molten-gold canyon rings across three named legs
   (Valley Run, Storm Gorge, Summit Approach), evaluates PERFECT vs GOOD ring
   accuracy with a combo multiplier, animates active light beams & sparkle
   particles, builds 32 starlight fuel-and-score pickups, and creates visible
   rising spiral thermal updraft columns over sunlit slopes.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var RING_COUNT = 12;
  var MAX_COMBO = 5;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function createGlowSpriteTexture(innerHex, outerRgba, tailRgba) {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0.0, innerHex || '#fff8d4');
    grad.addColorStop(0.28, outerRgba || 'rgba(255, 194, 52, 0.88)');
    grad.addColorStop(0.64, tailRgba || 'rgba(255, 128, 24, 0.24)');
    grad.addColorStop(1.0, 'rgba(255, 120, 20, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createLightShaftTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 256);

    // Soft elliptical volumetric golden beam fading smoothly on ALL four sides (zero hard edges!)
    ctx.save();
    ctx.translate(64, 152);
    ctx.scale(0.46, 1.0);
    var rad = ctx.createRadialGradient(0, 0, 4, 0, 0, 118);
    rad.addColorStop(0.0, 'rgba(255, 236, 168, 0.85)');
    rad.addColorStop(0.32, 'rgba(255, 204, 88, 0.45)');
    rad.addColorStop(0.68, 'rgba(255, 168, 48, 0.14)');
    rad.addColorStop(1.0, 'rgba(255, 150, 32, 0.0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createThermalRibbonTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // Diagonal upward swirling air streams
    for (var s = 0; s < 4; s++) {
      var startY = s * 64;
      var grad = ctx.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0.0, 'rgba(104, 244, 255, 0.0)');
      grad.addColorStop(0.25, 'rgba(130, 248, 255, 0.55)');
      grad.addColorStop(0.55, 'rgba(255, 224, 132, 0.72)');
      grad.addColorStop(0.85, 'rgba(130, 248, 255, 0.35)');
      grad.addColorStop(1.0, 'rgba(104, 244, 255, 0.0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 10 + (s % 2) * 5;
      ctx.beginPath();
      ctx.moveTo(0, startY + 54);
      ctx.bezierCurveTo(85, startY + 34, 170, startY + 18, 256, startY - 10);
      ctx.stroke();
    }

    // Soft vertical fade at very top and bottom edges
    ctx.globalCompositeOperation = 'destination-in';
    var vMask = ctx.createLinearGradient(0, 0, 0, 256);
    vMask.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    vMask.addColorStop(0.16, 'rgba(255,255,255,0.92)');
    vMask.addColorStop(0.82, 'rgba(255,255,255,0.92)');
    vMask.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = vMask;
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalCompositeOperation = 'source-over';

    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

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
  // Three Named Sortie Legs (Visible on HUD & Source Outline)
  // ------------------------------------------------------------------------
  var COURSE_LEGS = [
    {
      id: 1,
      code: 'LEG 1',
      name: 'VALLEY RUN',
      objective: 'Thread Rings 01–04 down the sunlit river canyon',
      storm: false
    },
    {
      id: 2,
      code: 'LEG 2',
      name: 'STORM GORGE',
      objective: 'Navigate Rings 05–08 through rain & shifting crosswinds',
      storm: true
    },
    {
      id: 3,
      code: 'LEG 3',
      name: 'SUMMIT APPROACH',
      objective: 'Clear Rings 09–12 and touch down on Summit Strip',
      storm: false
    }
  ];

  function getLegForProgress(ringsCleared, planeZ) {
    if (ringsCleared >= 8 || (planeZ !== undefined && planeZ < -3780)) {
      return COURSE_LEGS[2];
    }
    if (ringsCleared >= 4 || (planeZ !== undefined && planeZ < -2020)) {
      return COURSE_LEGS[1];
    }
    return COURSE_LEGS[0];
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createCourse(scene, terrain)
  // ------------------------------------------------------------------------
  SS.createCourse = function (scene, terrain) {
    var courseGroup = new THREE.Group();
    scene.add(courseGroup);

    var goldHaloTex = createGlowSpriteTexture(
      '#fff4c2',
      'rgba(255, 184, 38, 0.90)',
      'rgba(255, 118, 16, 0.26)'
    );
    var cyanHaloTex = createGlowSpriteTexture(
      '#e6ffff',
      'rgba(84, 240, 255, 0.88)',
      'rgba(40, 180, 255, 0.22)'
    );
    var thermalTex = createThermalRibbonTexture();

    // ---- 1. Define the 12 Molten-Gold Ring Waypoints ----
    var ringSpecs = [
      { z: -560,  xOff: 0,   altAboveFloor: 64,  radius: 23.0 }, // Leg 1: Valley Run
      { z: -960,  xOff: 14,  altAboveFloor: 78,  radius: 22.0 },
      { z: -1380, xOff: 18,  altAboveFloor: 92,  radius: 21.0 },
      { z: -1810, xOff: -12, altAboveFloor: 84,  radius: 20.0 },
      { z: -2240, xOff: -20, altAboveFloor: 98,  radius: 19.0 }, // Leg 2: Storm Gorge
      { z: -2680, xOff: -10, altAboveFloor: 108, radius: 18.2 },
      { z: -3110, xOff: -18, altAboveFloor: 118, radius: 17.5 },
      { z: -3540, xOff: 10,  altAboveFloor: 126, radius: 16.8 },
      { z: -3960, xOff: 16,  altAboveFloor: 138, radius: 16.0 }, // Leg 3: Summit Approach
      { z: -4370, xOff: -8,  altAboveFloor: 148, radius: 15.2 },
      { z: -4760, xOff: 6,   altAboveFloor: 158, radius: 14.6 },
      { z: -5140, xOff: 0,   altAboveFloor: 156, radius: 14.0 }
    ];

    var rings = [];
    var chevronGeo = new THREE.ConeGeometry(2.2, 4.6, 4);

    for (var i = 0; i < RING_COUNT; i++) {
      var spec = ringSpecs[i];
      var rx = terrain.getCanyonCenterX(spec.z) + spec.xOff;
      var floorY = terrain.getCanyonFloorElevation(spec.z);
      var terrainY = terrain.getHeightAt(rx, spec.z);
      var ry = Math.max(floorY + spec.altAboveFloor, terrainY + spec.radius + 20);

      var aheadX = terrain.getCanyonCenterX(spec.z - 140);
      var behindX = terrain.getCanyonCenterX(spec.z + 140);
      var yaw = Math.atan2(-(aheadX - behindX), 280);

      var group = new THREE.Group();
      group.position.set(rx, ry, spec.z);
      group.rotation.y = yaw;

      // Deep molten-gold primary torus
      var outerMat = new THREE.MeshStandardMaterial({
        color: 0xffba24,
        emissive: 0xff7708,
        emissiveIntensity: 0.95,
        roughness: 0.16,
        metalness: 0.80,
        transparent: true,
        opacity: 1.0
      });
      var outerMesh = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius, 1.52, 14, 40),
        outerMat
      );
      group.add(outerMesh);

      // Warm incandescent inner core filament
      var innerMat = new THREE.MeshBasicMaterial({
        color: 0xffe992,
        transparent: true,
        opacity: 0.95
      });
      var innerMesh = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius - 1.82, 0.42, 8, 40),
        innerMat
      );
      group.add(innerMesh);

      // Outer decorative filigree rim
      var rimMat = new THREE.MeshBasicMaterial({
        color: 0xff9d2e,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var rimMesh = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius + 2.0, 0.28, 6, 40),
        rimMat
      );
      group.add(rimMesh);

      // 4 cardinal glowing gold chevron markers
      var chevMat = new THREE.MeshStandardMaterial({
        color: 0xffd559,
        emissive: 0xff8c14,
        emissiveIntensity: 0.88,
        roughness: 0.22,
        metalness: 0.65,
        transparent: true,
        opacity: 1.0
      });
      for (var c = 0; c < 4; c++) {
        var ang = (c * Math.PI) / 2;
        var chev = new THREE.Mesh(chevronGeo, chevMat);
        var dist = spec.radius + 2.7;
        chev.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 0);
        chev.rotation.z = ang + Math.PI / 2;
        group.add(chev);
      }

      courseGroup.add(group);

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
        rimMat: rimMat,
        chevMat: chevMat,
        passed: false,
        fadeProgress: 0
      });
    }

    // ---- 2. Active Next-Ring Volumetric Light Beam & Orbiting Sparkles ----
    var activeFxGroup = new THREE.Group();
    courseGroup.add(activeFxGroup);

    var shaftTex = createLightShaftTexture();
    var beamMat = new THREE.SpriteMaterial({
      map: shaftTex,
      color: 0xffc64d,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var activeBeam = new THREE.Sprite(beamMat);
    activeBeam.position.set(0, 96, 0);
    activeBeam.scale.set(52, 260, 1);
    activeFxGroup.add(activeBeam);

    var beamInnerMat = new THREE.SpriteMaterial({
      map: shaftTex,
      color: 0xffeba0,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var activeBeamInner = new THREE.Sprite(beamInnerMat);
    activeBeamInner.position.set(0, 76, 0);
    activeBeamInner.scale.set(24, 185, 1);
    activeFxGroup.add(activeBeamInner);

    // Warm golden glow halo centered on active ring
    var activeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: goldHaloTex,
        color: 0xffc042,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    activeHalo.scale.set(74, 74, 1);
    activeFxGroup.add(activeHalo);

    // Dense sparkling gold particle corona orbiting the active ring
    var orbitCount = 42;
    var orbitPositions = new Float32Array(orbitCount * 3);
    var orbitGeo = new THREE.BufferGeometry();
    orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPositions, 3));
    var orbitMat = new THREE.PointsMaterial({
      map: goldHaloTex,
      color: 0xffdc72,
      size: 6.0,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var orbitPoints = new THREE.Points(orbitGeo, orbitMat);
    activeFxGroup.add(orbitPoints);

    // ---- 3. Visible Rising Spiral Thermal Updraft Columns ----
    function buildThermalColumns() {
      var specs = [
        { z: -760,  xOff: -72, radius: 34, height: 175 },
        { z: -1240, xOff: 84,  radius: 34, height: 185 },
        { z: -1680, xOff: -68, radius: 34, height: 180 },
        { z: -2110, xOff: 78,  radius: 35, height: 190 },
        { z: -2880, xOff: -66, radius: 35, height: 195 },
        { z: -3410, xOff: 72,  radius: 34, height: 200 },
        { z: -4180, xOff: -58, radius: 34, height: 210 },
        { z: -4940, xOff: 62,  radius: 36, height: 215 }
      ];

      var list = [];
      for (var t = 0; t < specs.length; t++) {
        var sp = specs[t];
        var tx = terrain.getCanyonCenterX(sp.z) + sp.xOff;
        var baseY = Math.max(
          terrain.getHeightAt(tx, sp.z),
          terrain.getRiverElevation(sp.z) + 4
        );

        var tGroup = new THREE.Group();
        tGroup.position.set(tx, baseY, sp.z);

        // Outer translucent rising spiral air funnel
        var funnelTex = thermalTex.clone();
        funnelTex.needsUpdate = true;
        funnelTex.repeat.set(2, 2.5);

        var funnelMat = new THREE.MeshBasicMaterial({
          map: funnelTex,
          color: 0x9cf7ff,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        var funnel = new THREE.Mesh(
          new THREE.CylinderGeometry(sp.radius * 0.92, sp.radius * 0.56, sp.height, 20, 1, true),
          funnelMat
        );
        funnel.position.y = sp.height * 0.5;
        tGroup.add(funnel);

        // Inner warm golden updraft core spiral
        var coreTex = thermalTex.clone();
        coreTex.needsUpdate = true;
        coreTex.repeat.set(2, 3.0);
        var coreMat = new THREE.MeshBasicMaterial({
          map: coreTex,
          color: 0xffd578,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        var core = new THREE.Mesh(
          new THREE.CylinderGeometry(sp.radius * 0.44, sp.radius * 0.28, sp.height * 0.94, 14, 1, true),
          coreMat
        );
        core.position.y = sp.height * 0.48;
        tGroup.add(core);

        // Rising swirling updraft air motes
        var moteCount = 18;
        var motePos = new Float32Array(moteCount * 3);
        var moteGeo = new THREE.BufferGeometry();
        moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
        var moteMat = new THREE.PointsMaterial({
          map: cyanHaloTex,
          color: 0xd8fcff,
          size: 4.5,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        var motes = new THREE.Points(moteGeo, moteMat);
        tGroup.add(motes);

        courseGroup.add(tGroup);
        list.push({
          index: t,
          x: tx,
          baseY: baseY,
          z: sp.z,
          radius: sp.radius,
          height: sp.height,
          group: tGroup,
          funnel: funnel,
          core: core,
          funnelTex: funnelTex,
          coreTex: coreTex,
          moteGeo: moteGeo,
          moteCount: moteCount,
          phase: t * 1.37
        });
      }
      return list;
    }

    var thermals = buildThermalColumns();

    // ---- 4. Starlight Pickups Between Rings (32 Fuel + Score Octahedra) ----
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
      opacity: 0.68
    });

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
            opacity: 0.76,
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

    // ---- 5. Burst Particle Pool ----
    var bursts = [];
    var burstGeo = new THREE.OctahedronGeometry(0.95, 0);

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
        var spd = 22 + Math.random() * 36;
        var vel = new THREE.Vector3(
          Math.cos(theta) * Math.cos(elev) * spd,
          Math.sin(elev) * spd,
          Math.sin(theta) * Math.cos(elev) * spd
        );
        courseGroup.add(m);
        items.push({ mesh: m, vel: vel });
      }
      bursts.push({ items: items, mat: mat, age: 0, life: 0.78 });
    }

    // ---- 6. Course Progress & Combo State ----
    var nextRingIndex = 0;
    var starsCollected = 0;
    var comboCount = 0;
    var maxCombo = 0;
    var perfectRings = 0;

    function reset() {
      nextRingIndex = 0;
      starsCollected = 0;
      comboCount = 0;
      maxCombo = 0;
      perfectRings = 0;

      for (var i = 0; i < RING_COUNT; i++) {
        var r = rings[i];
        r.passed = false;
        r.fadeProgress = 0;
        r.group.visible = true;
        r.group.scale.setScalar(1);
        r.outerMat.color.setHex(0xffba24);
        r.outerMat.emissive.setHex(0xff7708);
        r.outerMat.emissiveIntensity = 0.95;
        r.outerMat.opacity = 1.0;
        r.innerMat.color.setHex(0xffe992);
        r.innerMat.opacity = 0.95;
        r.rimMat.opacity = 0.52;
        r.chevMat.color.setHex(0xffd559);
        r.chevMat.emissive.setHex(0xff8c14);
        r.chevMat.opacity = 1.0;
      }

      for (var s = 0; s < starlights.length; s++) {
        starlights[s].collected = false;
        starlights[s].group.visible = true;
      }

      for (var b = 0; b < bursts.length; b++) {
        for (var j = 0; j < bursts[b].items.length; j++) {
          courseGroup.remove(bursts[b].items[j].mesh);
        }
        bursts[b].mat.dispose();
      }
      bursts.length = 0;

      terrain.setSummitBeaconActive(false);
    }

    function setProgressForShot(clearedRings, collectedStars, shotCombo) {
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
      comboCount = clamp(shotCombo || 0, 0, MAX_COMBO);
      maxCombo = comboCount;
      perfectRings = Math.min(nextRingIndex, Math.max(comboCount, Math.floor(nextRingIndex * 0.7)));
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

    function checkThermalLift(pos) {
      for (var t = 0; t < thermals.length; t++) {
        var th = thermals[t];
        var dx = pos.x - th.x;
        var dz = pos.z - th.z;
        var horizSq = dx * dx + dz * dz;
        if (horizSq <= th.radius * th.radius) {
          var relY = pos.y - th.baseY;
          if (relY >= -10 && relY <= th.height + 24) {
            var radialFactor = 1 - Math.sqrt(horizSq) / th.radius;
            return {
              active: true,
              strength: clamp(0.45 + radialFactor * 0.55, 0.35, 1.0),
              thermalIndex: t
            };
          }
        }
      }
      return { active: false, strength: 0, thermalIndex: -1 };
    }

    function updateThermalColumns(dt, elapsedTime) {
      for (var t = 0; t < thermals.length; t++) {
        var th = thermals[t];
        th.funnel.rotation.y += dt * 0.72;
        th.core.rotation.y -= dt * 1.18;
        th.funnelTex.offset.y -= dt * 0.42;
        th.coreTex.offset.y -= dt * 0.65;

        var posArr = th.moteGeo.attributes.position.array;
        for (var m = 0; m < th.moteCount; m++) {
          var frac = ((elapsedTime * 0.24 + m / th.moteCount + th.phase * 0.1) % 1 + 1) % 1;
          var ang = frac * Math.PI * 5.0 + m * 1.7 + elapsedTime * 1.2;
          var rad = lerp(th.radius * 0.42, th.radius * 0.78, frac);
          posArr[m * 3] = Math.cos(ang) * rad;
          posArr[m * 3 + 1] = frac * th.height;
          posArr[m * 3 + 2] = Math.sin(ang) * rad;
        }
        th.moteGeo.attributes.position.needsUpdate = true;
      }
    }

    function evaluateRingPass(ring, distSeg, passRadius) {
      var accuracy = clamp(1 - distSeg / passRadius, 0, 1);
      var isPerfect = accuracy >= 0.54;
      if (isPerfect) {
        comboCount = Math.min(MAX_COMBO, comboCount + 1);
        maxCombo = Math.max(maxCombo, comboCount);
        perfectRings++;
      } else {
        comboCount = 0;
      }

      var multiplier = Math.max(1, comboCount);
      var basePoints = isPerfect ? 600 : 450;
      var totalPoints = basePoints * multiplier;

      return {
        ringNumber: nextRingIndex + 1,
        points: totalPoints,
        quality: isPerfect ? 'PERFECT' : 'GOOD',
        perfect: isPerfect,
        combo: comboCount,
        multiplier: multiplier,
        position: ring.position.clone(),
        yaw: ring.yaw,
        radius: ring.radius
      };
    }

    function update(dt, elapsedTime, prevPos, currPos, allowCollect) {
      var events = {
        ringPassed: null,
        starCollected: false,
        allRingsComplete: false
      };

      // ---- 1. Animate Rising Thermal Columns ----
      updateThermalColumns(dt, elapsedTime);

      // ---- 2. Check Active Ring Pass & Evaluate PERFECT / Combo ----
      if (allowCollect && nextRingIndex < RING_COUNT) {
        var ring = rings[nextRingIndex];
        var distSeg = pointToSegmentDistance(ring.position, prevPos, currPos);
        var passRadius = ring.radius + 4.4;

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
          ring.outerMat.emissiveIntensity = 1.5;
          ring.innerMat.color.setHex(0xc8ffee);
          ring.chevMat.color.setHex(0x46ffa8);
          ring.chevMat.emissive.setHex(0x18e088);

          var passEval = evaluateRingPass(ring, distSeg, passRadius);
          spawnBurst(ring.position, passEval.perfect ? 0xffdd55 : 0x52ffc0, passEval.perfect ? 20 : 12);

          nextRingIndex++;
          events.ringPassed = passEval;

          if (nextRingIndex >= RING_COUNT) {
            events.allRingsComplete = true;
            terrain.setSummitBeaconActive(true);
          }
        }
      }

      // ---- 3. Check Starlight Fuel & Score Pickups ----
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
            spawnBurst(st.group.position, 0x6cf4ff, 12);
          }
        }
      }

      // ---- 4. Animate Rings (Molten Gold Pulse, Upcoming Line, Green Fade) ----
      for (var i = 0; i < RING_COUNT; i++) {
        var r = rings[i];
        if (r.passed) {
          if (r.fadeProgress < 1) {
            r.fadeProgress = Math.min(1, r.fadeProgress + dt * 1.15);
            var alpha = 1 - r.fadeProgress;
            r.group.scale.setScalar(1 + r.fadeProgress * 0.34);
            r.outerMat.opacity = alpha;
            r.innerMat.opacity = alpha;
            r.rimMat.opacity = alpha * 0.45;
            r.chevMat.opacity = alpha;
            if (r.fadeProgress >= 1) {
              r.group.visible = false;
            }
          }
        } else if (i === nextRingIndex) {
          var pulse = 1 + Math.sin(elapsedTime * 4.2) * 0.04;
          r.group.scale.setScalar(pulse);
          r.outerMat.emissiveIntensity = 1.25 + Math.sin(elapsedTime * 5.0) * 0.32;
          r.outerMat.opacity = 1.0;
          r.innerMat.opacity = 1.0;
          r.rimMat.opacity = 0.62;
          r.chevMat.opacity = 1.0;
        } else {
          var aheadOffset = i - nextRingIndex;
          var dim = aheadOffset <= 2 ? 0.88 : 0.56;
          r.group.scale.setScalar(1.0);
          r.outerMat.emissiveIntensity = aheadOffset <= 2 ? 0.72 : 0.44;
          r.outerMat.opacity = dim;
          r.innerMat.opacity = dim * 0.82;
          r.rimMat.opacity = dim * 0.35;
          r.chevMat.opacity = dim;
        }
      }

      // ---- 5. Update Active Ring Beam & Sparkle Corona ----
      if (nextRingIndex < RING_COUNT) {
        var act = rings[nextRingIndex];
        activeFxGroup.visible = true;
        activeFxGroup.position.copy(act.position);
        activeFxGroup.rotation.y = act.yaw;

        beamMat.opacity = 0.56 + Math.sin(elapsedTime * 4.2) * 0.10;
        beamInnerMat.opacity = 0.42 + Math.sin(elapsedTime * 5.0) * 0.08;
        var haloScale = act.radius * 2.85 + Math.sin(elapsedTime * 3.6) * 3.2;
        activeHalo.scale.set(haloScale, haloScale, 1);

        var posArr = orbitGeo.attributes.position.array;
        for (var p = 0; p < orbitCount; p++) {
          var a = (p / orbitCount) * Math.PI * 2 + elapsedTime * 1.45;
          var rad = act.radius + 1.9 + Math.sin(elapsedTime * 3.2 + p * 0.9) * 1.7;
          posArr[p * 3] = Math.cos(a) * rad;
          posArr[p * 3 + 1] = Math.sin(a) * rad;
          posArr[p * 3 + 2] = Math.sin(a * 2 + elapsedTime * 2) * 2.4;
        }
        orbitGeo.attributes.position.needsUpdate = true;
      } else {
        activeFxGroup.visible = false;
      }

      // ---- 6. Update Burst Particles ----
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
      thermals: thermals,
      starlights: starlights,
      COURSE_LEGS: COURSE_LEGS,
      RING_COUNT: RING_COUNT,
      TOTAL_STARS: starlights.length,
      getRingsCleared: function () { return nextRingIndex; },
      getStarsCollected: function () { return starsCollected; },
      getCombo: function () { return comboCount; },
      getMaxCombo: function () { return maxCombo; },
      getPerfectRings: function () { return perfectRings; },
      getLegForProgress: getLegForProgress,
      getActiveWaypoint: getActiveWaypoint,
      checkThermalLift: checkThermalLift,
      reset: reset,
      setProgressForShot: setProgressForShot,
      update: update
    };
  };
})();
