/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — 12 Golden Rings, Named Legs, Combo & Thermals
   Places 12 molten-gold canyon rings across SS.MANIFEST.LEGS (Valley Run,
   Storm Gorge, Summit Approach), evaluates PERFECT vs GOOD pass accuracy
   with combo multiplier, animates light beams & sparkles, builds 32
   starlight fuel/score pickups, and drives 8 rising spiral thermal columns.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util.clamp, lerp = SS.util.lerp, radialTex = SS.util.radialTex;
  var RING_COUNT = SS.MANIFEST.WORLD.rings;
  var MAX_COMBO = 5;
  var COURSE_LEGS = SS.MANIFEST.LEGS;

  function createLightShaftTexture() {
    var c = document.createElement('canvas'); c.width = 128; c.height = 256;
    var ctx = c.getContext('2d');
    ctx.save(); ctx.translate(64, 152); ctx.scale(0.46, 1.0);
    var g = ctx.createRadialGradient(0, 0, 4, 0, 0, 118);
    g.addColorStop(0.0, 'rgba(255, 236, 168, 0.85)'); g.addColorStop(0.32, 'rgba(255, 204, 88, 0.45)');
    g.addColorStop(0.68, 'rgba(255, 168, 48, 0.14)'); g.addColorStop(1.0, 'rgba(255, 150, 32, 0.0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 118, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    var tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; return tex;
  }

  function createThermalRibbonTexture() {
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var ctx = c.getContext('2d');
    for (var s = 0; s < 4; s++) {
      var sy = s * 64, g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0.0, 'rgba(104, 244, 255, 0.0)'); g.addColorStop(0.25, 'rgba(130, 248, 255, 0.55)');
      g.addColorStop(0.55, 'rgba(255, 224, 132, 0.72)'); g.addColorStop(0.85, 'rgba(130, 248, 255, 0.35)');
      g.addColorStop(1.0, 'rgba(104, 244, 255, 0.0)');
      ctx.strokeStyle = g; ctx.lineWidth = 10 + (s % 2) * 5;
      ctx.beginPath(); ctx.moveTo(0, sy + 54); ctx.bezierCurveTo(85, sy + 34, 170, sy + 18, 256, sy - 10); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'destination-in';
    var m = ctx.createLinearGradient(0, 0, 0, 256);
    m.addColorStop(0.0, 'rgba(255,255,255,0)'); m.addColorStop(0.16, 'rgba(255,255,255,0.92)');
    m.addColorStop(0.82, 'rgba(255,255,255,0.92)'); m.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = m; ctx.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.encoding = THREE.sRGBEncoding; return tex;
  }

  function pointToSegmentDistance(p, a, b) {
    var abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    var lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-6) return p.distanceTo(a);
    var t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq, 0, 1);
    var dx = p.x - (a.x + abx * t), dy = p.y - (a.y + aby * t), dz = p.z - (a.z + abz * t);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function getLegForProgress(ringsCleared, planeZ) {
    if (ringsCleared >= 8 || (planeZ !== undefined && planeZ < -3780)) return COURSE_LEGS[2];
    if (ringsCleared >= 4 || (planeZ !== undefined && planeZ < -2020)) return COURSE_LEGS[1];
    return COURSE_LEGS[0];
  }

  SS.createCourse = function (scene, terrain) {
    var courseGroup = new THREE.Group();
    scene.add(courseGroup);

    var goldHaloTex = radialTex(128, 2, [[0, '#fff4c2'], [0.28, 'rgba(255,184,38,0.90)'], [0.64, 'rgba(255,118,16,0.26)'], [1, 'rgba(255,118,16,0)']]);
    var ringRimHaloTex = radialTex(256, 18, [[0, 'rgba(255,186,52,0)'], [0.46, 'rgba(255,186,52,0)'], [0.62, 'rgba(255,198,68,0.34)'], [0.73, 'rgba(255,174,42,0.44)'], [0.86, 'rgba(255,132,24,0.16)'], [1, 'rgba(255,110,18,0)']]);
    var cyanHaloTex = radialTex(128, 2, [[0, '#e6ffff'], [0.28, 'rgba(84,240,255,0.88)'], [0.64, 'rgba(40,180,255,0.22)'], [1, 'rgba(40,180,255,0)']]);
    var thermalTex = createThermalRibbonTexture();

    // 1. 12 Progressive Molten-Gold Ring Waypoints
    var ringSpecs = [
      { z: -560,  xOff: 0,   alt: 64,  r: 23.0 }, { z: -960,  xOff: 14,  alt: 78,  r: 22.0 },
      { z: -1380, xOff: 18,  alt: 92,  r: 21.0 }, { z: -1810, xOff: -12, alt: 84,  r: 20.0 },
      { z: -2240, xOff: -20, alt: 98,  r: 19.0 }, { z: -2680, xOff: -10, alt: 108, r: 18.2 },
      { z: -3110, xOff: -18, alt: 118, r: 17.5 }, { z: -3540, xOff: 10,  alt: 126, r: 16.8 },
      { z: -3960, xOff: 16,  alt: 138, r: 16.0 }, { z: -4370, xOff: -8,  alt: 148, r: 15.2 },
      { z: -4760, xOff: 6,   alt: 158, r: 14.6 }, { z: -5140, xOff: 0,   alt: 156, r: 14.0 }
    ];

    var rings = [], chevronGeo = new THREE.ConeGeometry(2.2, 4.6, 4);
    for (var i = 0; i < RING_COUNT; i++) {
      var sp = ringSpecs[i];
      var rx = terrain.getCanyonCenterX(sp.z) + sp.xOff;
      var ry = Math.max(terrain.getCanyonFloorElevation(sp.z) + sp.alt, terrain.getHeightAt(rx, sp.z) + sp.r + 20);
      var yaw = Math.atan2(-(terrain.getCanyonCenterX(sp.z - 140) - terrain.getCanyonCenterX(sp.z + 140)), 280);

      var group = new THREE.Group();
      group.position.set(rx, ry, sp.z);
      group.rotation.y = yaw;

      var outerMat = new THREE.MeshStandardMaterial({ color: 0xffba24, emissive: 0xff7708, emissiveIntensity: 0.95, roughness: 0.16, metalness: 0.80, transparent: true, opacity: 1.0 });
      var innerMat = new THREE.MeshBasicMaterial({ color: 0xffe992, transparent: true, opacity: 0.95 });
      var rimMat = new THREE.MeshBasicMaterial({ color: 0xff9d2e, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false });
      var chevMat = new THREE.MeshStandardMaterial({ color: 0xffd559, emissive: 0xff8c14, emissiveIntensity: 0.88, roughness: 0.22, metalness: 0.65, transparent: true, opacity: 1.0 });

      group.add(new THREE.Mesh(new THREE.TorusGeometry(sp.r, 1.52, 14, 40), outerMat));
      group.add(new THREE.Mesh(new THREE.TorusGeometry(sp.r - 1.82, 0.42, 8, 40), innerMat));
      group.add(new THREE.Mesh(new THREE.TorusGeometry(sp.r + 2.0, 0.28, 6, 40), rimMat));

      for (var c = 0; c < 4; c++) {
        var ang = (c * Math.PI) / 2, chev = new THREE.Mesh(chevronGeo, chevMat);
        chev.position.set(Math.cos(ang) * (sp.r + 2.7), Math.sin(ang) * (sp.r + 2.7), 0);
        chev.rotation.z = ang + Math.PI / 2;
        group.add(chev);
      }
      courseGroup.add(group);
      rings.push({
        index: i, position: new THREE.Vector3(rx, ry, sp.z), radius: sp.r, yaw: yaw,
        normal: new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize(),
        group: group, outerMat: outerMat, innerMat: innerMat, rimMat: rimMat, chevMat: chevMat, passed: false, fadeProgress: 0
      });
    }

    // 2. Active Next-Ring Volumetric Light Beam, Hollow Rim Halo & Orbiting Sparkles
    var activeFxGroup = new THREE.Group();
    courseGroup.add(activeFxGroup);
    var shaftTex = createLightShaftTexture();
    var beamMat = new THREE.SpriteMaterial({ map: shaftTex, color: 0xffb840, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
    var activeBeam = new THREE.Sprite(beamMat); activeBeam.position.set(0, 126, 0); activeBeam.scale.set(44, 210, 1); activeFxGroup.add(activeBeam);
    var beamInnerMat = new THREE.SpriteMaterial({ map: shaftTex, color: 0xffe08a, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false });
    var activeBeamInner = new THREE.Sprite(beamInnerMat); activeBeamInner.position.set(0, 108, 0); activeBeamInner.scale.set(20, 155, 1); activeFxGroup.add(activeBeamInner);
    var activeHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringRimHaloTex, color: 0xffbe3b, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false }));
    activeHalo.scale.set(62, 62, 1); activeFxGroup.add(activeHalo);

    var orbitCount = 38, orbitGeo = new THREE.BufferGeometry();
    orbitGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(orbitCount * 3), 3));
    activeFxGroup.add(new THREE.Points(orbitGeo, new THREE.PointsMaterial({ map: goldHaloTex, color: 0xffd462, size: 4.8, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })));

    // 3. 8 Rising Spiral Thermal Updraft Columns
    var thermalSpecs = [
      { z: -760, xOff: -72, r: 34, h: 175 }, { z: -1240, xOff: 84,  r: 34, h: 185 },
      { z: -1680, xOff: -68, r: 34, h: 180 }, { z: -2110, xOff: 78,  r: 35, h: 190 },
      { z: -2880, xOff: -66, r: 35, h: 195 }, { z: -3410, xOff: 72,  r: 34, h: 200 },
      { z: -4180, xOff: -58, r: 34, h: 210 }, { z: -4940, xOff: 62,  r: 36, h: 215 }
    ];
    var thermals = [];
    for (var t = 0; t < thermalSpecs.length; t++) {
      var ts = thermalSpecs[t];
      var tx = terrain.getCanyonCenterX(ts.z) + ts.xOff;
      var baseY = Math.max(terrain.getHeightAt(tx, ts.z), terrain.getRiverElevation(ts.z) + 4);
      var tGroup = new THREE.Group(); tGroup.position.set(tx, baseY, ts.z);
      var funnelTex = thermalTex.clone(); funnelTex.needsUpdate = true; funnelTex.repeat.set(2, 2.5);
      var coreTex = thermalTex.clone(); coreTex.needsUpdate = true; coreTex.repeat.set(2, 3.0);
      var funnel = new THREE.Mesh(new THREE.CylinderGeometry(ts.r * 0.92, ts.r * 0.56, ts.h, 20, 1, true), new THREE.MeshBasicMaterial({ map: funnelTex, color: 0x9cf7ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      funnel.position.y = ts.h * 0.5; tGroup.add(funnel);
      var core = new THREE.Mesh(new THREE.CylinderGeometry(ts.r * 0.44, ts.r * 0.28, ts.h * 0.94, 14, 1, true), new THREE.MeshBasicMaterial({ map: coreTex, color: 0xffd578, transparent: true, opacity: 0.34, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.position.y = ts.h * 0.48; tGroup.add(core);
      var moteCount = 18, moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(moteCount * 3), 3));
      tGroup.add(new THREE.Points(moteGeo, new THREE.PointsMaterial({ map: cyanHaloTex, color: 0xd8fcff, size: 4.5, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })));
      courseGroup.add(tGroup);
      thermals.push({ index: t, x: tx, baseY: baseY, z: ts.z, radius: ts.r, height: ts.h, funnel: funnel, core: core, funnelTex: funnelTex, coreTex: coreTex, moteGeo: moteGeo, moteCount: moteCount, phase: t * 1.37 });
    }

    // 4. 32 Starlight Fuel & Score Pickups
    var starlights = [];
    var starCoreGeo = new THREE.OctahedronGeometry(2.6, 0), starShellGeo = new THREE.OctahedronGeometry(4.0, 0);
    var starCoreMat = new THREE.MeshStandardMaterial({ color: 0xfff5c2, emissive: 0x52ecff, emissiveIntensity: 0.95, roughness: 0.15, metalness: 0.4, flatShading: true });
    var starShellMat = new THREE.MeshBasicMaterial({ color: 0xffd268, wireframe: true, transparent: true, opacity: 0.68 });
    var starHaloMat = new THREE.SpriteMaterial({ map: cyanHaloTex, color: 0x8ef7ff, transparent: true, opacity: 0.76, blending: THREE.AdditiveBlending, depthWrite: false });

    var anchorPts = [new THREE.Vector3(terrain.VALLEY_RUNWAY.x, terrain.VALLEY_RUNWAY.y + 42, -310)];
    for (var rIdx = 0; rIdx < RING_COUNT; rIdx++) anchorPts.push(rings[rIdx].position.clone());
    anchorPts.push(new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 62, terrain.SUMMIT_RUNWAY.zStart + 130));

    for (var seg = 0; seg < anchorPts.length - 1; seg++) {
      var pA = anchorPts[seg], pB = anchorPts[seg + 1];
      var countInSeg = seg === 0 || seg === anchorPts.length - 2 ? 2 : seg % 2 === 1 ? 3 : 2;
      for (var k = 1; k <= countInSeg; k++) {
        var frac = k / (countInSeg + 1);
        var sz = lerp(pA.z, pB.z, frac);
        var sx = lerp(lerp(pA.x, pB.x, frac), terrain.getCanyonCenterX(sz), 0.55) + Math.sin(seg * 1.9 + k) * 14;
        var sy = Math.max(lerp(pA.y, pB.y, frac) + Math.sin(frac * Math.PI) * 14, terrain.getHeightAt(sx, sz) + 24);
        var sg = new THREE.Group(); sg.position.set(sx, sy, sz);
        var sCore = new THREE.Mesh(starCoreGeo, starCoreMat), sShell = new THREE.Mesh(starShellGeo, starShellMat);
        var sHalo = new THREE.Sprite(starHaloMat); sHalo.scale.set(16, 16, 1);
        sg.add(sCore); sg.add(sShell); sg.add(sHalo); courseGroup.add(sg);
        starlights.push({ index: starlights.length, basePos: new THREE.Vector3(sx, sy, sz), group: sg, core: sCore, shell: sShell, phase: starlights.length * 0.72, collected: false });
      }
    }

    // 5. Burst Particles & Course Progress State
    var bursts = [], burstGeo = new THREE.OctahedronGeometry(0.95, 0);
    function spawnBurst(pos, hexColor, count) {
      var mat = new THREE.MeshBasicMaterial({ color: hexColor, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false });
      var items = [];
      for (var i = 0; i < count; i++) {
        var m = new THREE.Mesh(burstGeo, mat); m.position.copy(pos);
        var theta = (i / count) * Math.PI * 2 + Math.random() * 0.4, elev = (Math.random() - 0.5) * 1.4, spd = 22 + Math.random() * 36;
        courseGroup.add(m);
        items.push({ mesh: m, vel: new THREE.Vector3(Math.cos(theta) * Math.cos(elev) * spd, Math.sin(elev) * spd, Math.sin(theta) * Math.cos(elev) * spd) });
      }
      bursts.push({ items: items, mat: mat, age: 0, life: 0.78 });
    }

    var nextRingIndex = 0, starsCollected = 0, comboCount = 0, maxCombo = 0, perfectRings = 0;

    function reset() {
      nextRingIndex = starsCollected = comboCount = maxCombo = perfectRings = 0;
      for (var i = 0; i < RING_COUNT; i++) {
        var r = rings[i];
        r.passed = false; r.fadeProgress = 0; r.group.visible = true; r.group.scale.setScalar(1);
        r.outerMat.color.setHex(0xffba24); r.outerMat.emissive.setHex(0xff7708); r.outerMat.emissiveIntensity = 0.95; r.outerMat.opacity = 1.0;
        r.innerMat.color.setHex(0xffe992); r.innerMat.opacity = 0.95; r.rimMat.opacity = 0.52;
        r.chevMat.color.setHex(0xffd559); r.chevMat.emissive.setHex(0xff8c14); r.chevMat.opacity = 1.0;
      }
      for (var s = 0; s < starlights.length; s++) { starlights[s].collected = false; starlights[s].group.visible = true; }
      for (var b = 0; b < bursts.length; b++) {
        for (var j = 0; j < bursts[b].items.length; j++) courseGroup.remove(bursts[b].items[j].mesh);
        bursts[b].mat.dispose();
      }
      bursts.length = 0;
      terrain.setSummitBeaconActive(false);
    }

    function setProgress(clearedRings, collectedStars, initialCombo) {
      reset();
      nextRingIndex = clamp(clearedRings, 0, RING_COUNT);
      for (var i = 0; i < nextRingIndex; i++) { rings[i].passed = true; rings[i].fadeProgress = 1; rings[i].group.visible = false; }
      var targetStars = clamp(collectedStars || 0, 0, starlights.length);
      for (var s = 0; s < targetStars; s++) { starlights[s].collected = true; starlights[s].group.visible = false; }
      starsCollected = targetStars;
      comboCount = maxCombo = clamp(initialCombo || 0, 0, MAX_COMBO);
      perfectRings = Math.min(nextRingIndex, Math.max(comboCount, Math.floor(nextRingIndex * 0.7)));
      terrain.setSummitBeaconActive(nextRingIndex >= RING_COUNT);
    }

    function getActiveWaypoint() {
      if (nextRingIndex < RING_COUNT) {
        return { type: 'ring', index: nextRingIndex, label: 'RING ' + String(nextRingIndex + 1).padStart(2, '0'), position: rings[nextRingIndex].position };
      }
      return { type: 'summit', index: RING_COUNT, label: 'SUMMIT RWY', position: new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 8, terrain.SUMMIT_RUNWAY.zStart - 40) };
    }

    function checkThermalLift(pos) {
      for (var t = 0; t < thermals.length; t++) {
        var th = thermals[t], dx = pos.x - th.x, dz = pos.z - th.z, hSq = dx * dx + dz * dz;
        if (hSq <= th.radius * th.radius && pos.y - th.baseY >= -10 && pos.y - th.baseY <= th.height + 24) {
          return { active: true, strength: clamp(0.45 + (1 - Math.sqrt(hSq) / th.radius) * 0.55, 0.35, 1.0), thermalIndex: t };
        }
      }
      return { active: false, strength: 0, thermalIndex: -1 };
    }

    function update(dt, elapsedTime, prevPos, currPos, allowCollect) {
      var events = { ringPassed: null, starCollected: false, allRingsComplete: false };

      for (var t = 0; t < thermals.length; t++) {
        var th = thermals[t];
        th.funnel.rotation.y += dt * 0.72; th.core.rotation.y -= dt * 1.18;
        th.funnelTex.offset.y -= dt * 0.42; th.coreTex.offset.y -= dt * 0.65;
        var posArr = th.moteGeo.attributes.position.array;
        for (var m = 0; m < th.moteCount; m++) {
          var mf = ((elapsedTime * 0.24 + m / th.moteCount + th.phase * 0.1) % 1 + 1) % 1;
          var ang = mf * Math.PI * 5.0 + m * 1.7 + elapsedTime * 1.2;
          var rad = lerp(th.radius * 0.42, th.radius * 0.78, mf);
          posArr[m * 3] = Math.cos(ang) * rad; posArr[m * 3 + 1] = mf * th.height; posArr[m * 3 + 2] = Math.sin(ang) * rad;
        }
        th.moteGeo.attributes.position.needsUpdate = true;
      }

      if (allowCollect && nextRingIndex < RING_COUNT) {
        var ring = rings[nextRingIndex];
        var distSeg = pointToSegmentDistance(ring.position, prevPos, currPos);
        var passRadius = ring.radius + 4.4;
        var prevDot = (prevPos.x - ring.position.x) * ring.normal.x + (prevPos.z - ring.position.z) * ring.normal.z;
        var currDot = (currPos.x - ring.position.x) * ring.normal.x + (currPos.z - ring.position.z) * ring.normal.z;
        if (distSeg <= passRadius && ((prevDot <= 2.5 && currDot >= -2.5) || distSeg <= ring.radius * 0.85)) {
          ring.passed = true; ring.fadeProgress = 0.001;
          ring.outerMat.color.setHex(0x46ffa8); ring.outerMat.emissive.setHex(0x16d984); ring.outerMat.emissiveIntensity = 1.5;
          ring.innerMat.color.setHex(0xc8ffee); ring.chevMat.color.setHex(0x46ffa8); ring.chevMat.emissive.setHex(0x18e088);
          var isPerfect = clamp(1 - distSeg / passRadius, 0, 1) >= 0.54;
          if (isPerfect) { comboCount = Math.min(MAX_COMBO, comboCount + 1); maxCombo = Math.max(maxCombo, comboCount); perfectRings++; }
          else comboCount = 0;
          var mult = Math.max(1, comboCount);
          spawnBurst(ring.position, isPerfect ? 0xffdd55 : 0x52ffc0, isPerfect ? 20 : 12);
          events.ringPassed = {
            ringNumber: nextRingIndex + 1, points: (isPerfect ? 600 : 450) * mult,
            quality: isPerfect ? 'PERFECT' : 'GOOD', perfect: isPerfect, combo: comboCount, multiplier: mult,
            position: ring.position.clone(), yaw: ring.yaw, radius: ring.radius
          };
          nextRingIndex++;
          if (nextRingIndex >= RING_COUNT) { events.allRingsComplete = true; terrain.setSummitBeaconActive(true); }
        }
      }

      for (var s = 0; s < starlights.length; s++) {
        var st = starlights[s];
        if (st.collected) continue;
        st.group.position.set(st.basePos.x, st.basePos.y + Math.sin(elapsedTime * 2.7 + st.phase) * 2.2, st.basePos.z);
        st.core.rotation.y = elapsedTime * 2.2 + st.phase;
        st.core.rotation.x = Math.sin(elapsedTime * 1.4 + st.phase) * 0.45;
        st.shell.rotation.y = -elapsedTime * 1.4 + st.phase; st.shell.rotation.z = elapsedTime * 1.1;
        if (allowCollect && pointToSegmentDistance(st.group.position, prevPos, currPos) <= 22.5) {
          st.collected = true; st.group.visible = false; starsCollected++; events.starCollected = true;
          spawnBurst(st.group.position, 0x6cf4ff, 12);
        }
      }

      for (var i = 0; i < RING_COUNT; i++) {
        var r = rings[i];
        if (r.passed) {
          if (r.fadeProgress < 1) {
            r.fadeProgress = Math.min(1, r.fadeProgress + dt * 1.15);
            var alpha = 1 - r.fadeProgress;
            r.group.scale.setScalar(1 + r.fadeProgress * 0.34);
            r.outerMat.opacity = r.innerMat.opacity = r.chevMat.opacity = alpha;
            r.rimMat.opacity = alpha * 0.45;
            if (r.fadeProgress >= 1) r.group.visible = false;
          }
        } else if (i === nextRingIndex) {
          r.group.scale.setScalar(1 + Math.sin(elapsedTime * 4.2) * 0.04);
          r.outerMat.emissiveIntensity = 1.25 + Math.sin(elapsedTime * 5.0) * 0.32;
          r.outerMat.opacity = r.innerMat.opacity = r.chevMat.opacity = 1.0; r.rimMat.opacity = 0.62;
        } else {
          var dim = (i - nextRingIndex) <= 2 ? 0.88 : 0.56;
          r.group.scale.setScalar(1.0);
          r.outerMat.emissiveIntensity = (i - nextRingIndex) <= 2 ? 0.72 : 0.44;
          r.outerMat.opacity = r.chevMat.opacity = dim; r.innerMat.opacity = dim * 0.82; r.rimMat.opacity = dim * 0.35;
        }
      }

      if (nextRingIndex < RING_COUNT) {
        var act = rings[nextRingIndex];
        activeFxGroup.visible = true;
        activeFxGroup.position.copy(act.position); activeFxGroup.rotation.y = act.yaw;
        beamMat.opacity = 0.30 + Math.sin(elapsedTime * 4.2) * 0.06;
        beamInnerMat.opacity = 0.22 + Math.sin(elapsedTime * 5.0) * 0.05;
        var haloScale = act.radius * 2.86 + Math.sin(elapsedTime * 3.6) * 2.2;
        activeHalo.scale.set(haloScale, haloScale, 1);
        var oArr = orbitGeo.attributes.position.array;
        for (var p = 0; p < orbitCount; p++) {
          var a = (p / orbitCount) * Math.PI * 2 + elapsedTime * 1.45;
          var rad = act.radius + 1.9 + Math.sin(elapsedTime * 3.2 + p * 0.9) * 1.7;
          oArr[p * 3] = Math.cos(a) * rad; oArr[p * 3 + 1] = Math.sin(a) * rad; oArr[p * 3 + 2] = Math.sin(a * 2 + elapsedTime * 2) * 2.4;
        }
        orbitGeo.attributes.position.needsUpdate = true;
      } else activeFxGroup.visible = false;

      for (var b = bursts.length - 1; b >= 0; b--) {
        var burst = bursts[b]; burst.age += dt;
        var fracB = burst.age / burst.life;
        if (fracB >= 1) {
          for (var j = 0; j < burst.items.length; j++) courseGroup.remove(burst.items[j].mesh);
          burst.mat.dispose(); bursts.splice(b, 1); continue;
        }
        burst.mat.opacity = 1 - fracB;
        for (var j2 = 0; j2 < burst.items.length; j2++) {
          burst.items[j2].mesh.position.addScaledVector(burst.items[j2].vel, dt);
          burst.items[j2].vel.multiplyScalar(0.95);
          burst.items[j2].mesh.scale.setScalar(1 - fracB * 0.65);
        }
      }
      return events;
    }

    return {
      rings: rings, thermals: thermals, starlights: starlights, COURSE_LEGS: COURSE_LEGS,
      RING_COUNT: RING_COUNT, TOTAL_STARS: starlights.length,
      getRingsCleared: function () { return nextRingIndex; },
      getStarsCollected: function () { return starsCollected; },
      getCombo: function () { return comboCount; },
      getMaxCombo: function () { return maxCombo; },
      getPerfectRings: function () { return perfectRings; },
      getLegForProgress: getLegForProgress, getActiveWaypoint: getActiveWaypoint,
      checkThermalLift: checkThermalLift, reset: reset, setProgress: setProgress, update: update
    };
  };
})();
