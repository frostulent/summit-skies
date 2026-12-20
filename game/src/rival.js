/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Holographic Ghost Rival Racer (3 Pace Tiers)
   Flies a smooth Catmull-Rom 3D racing spline from Valley Strip through all
   12 golden rings to the Summit Ridge threshold across 3 selectable tiers
   from SS.MANIFEST.TIERS:
     1 · ROOKIE (KESTREL-01 · 152s par · ×1.00 score)
     2 · ACE    (KESTREL-02 · 128s par · ×1.15 score)
     3 · LEGEND (KESTREL-03 · 108s par · ×1.35 score)
   Renders a high-contrast hologram aircraft with tapered wingtip contrails,
   exposes world position for the HUD tracking bracket, tracks live split
   delta (+/- s), and supports mid-course Leg Select practice starts.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util.clamp;
  var RIVAL_TIERS = SS.MANIFEST.TIERS;
  var TIER_BY_ID = {};
  for (var ti = 0; ti < RIVAL_TIERS.length; ti++) TIER_BY_ID[RIVAL_TIERS[ti].id] = RIVAL_TIERS[ti];
  SS.RIVAL_TIERS = RIVAL_TIERS;

  var TRAIL_LEN = 34;

  function createGhostTrail(scene) {
    var positions = new Float32Array(TRAIL_LEN * 6);
    var colors = new Float32Array(TRAIL_LEN * 6);
    var indices = [];
    for (var i = 0; i < TRAIL_LEN - 1; i++) {
      var a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.74,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    mesh.frustumCulled = false;
    scene.add(mesh);

    var history = [];
    for (var k = 0; k < TRAIL_LEN; k++) history.push({ pos: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0), s: 0 });
    var trailColor = [0.16, 0.94, 1.0];

    function rebuild() {
      var pArr = geo.attributes.position.array;
      var cArr = geo.attributes.color.array;
      for (var i = 0; i < TRAIL_LEN; i++) {
        var h = history[i], fade = 1 - i / (TRAIL_LEN - 1);
        var w = 0.44 * (0.18 + 0.82 * fade) * h.s;
        var inten = Math.pow(fade, 2.1) * h.s;
        var idx = i * 6;
        pArr[idx] = h.pos.x - h.side.x * w; pArr[idx + 1] = h.pos.y - h.side.y * w; pArr[idx + 2] = h.pos.z - h.side.z * w;
        pArr[idx + 3] = h.pos.x + h.side.x * w; pArr[idx + 4] = h.pos.y + h.side.y * w; pArr[idx + 5] = h.pos.z + h.side.z * w;
        cArr[idx] = cArr[idx + 3] = trailColor[0] * inten;
        cArr[idx + 1] = cArr[idx + 4] = trailColor[1] * inten;
        cArr[idx + 2] = cArr[idx + 5] = trailColor[2] * inten;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }

    function reset(pos) {
      for (var i = 0; i < TRAIL_LEN; i++) { history[i].pos.copy(pos); history[i].side.set(1, 0, 0); history[i].s = 0; }
      rebuild();
    }

    function push(pos, side, strength) {
      for (var i = TRAIL_LEN - 1; i > 0; i--) {
        history[i].pos.copy(history[i - 1].pos);
        history[i].side.copy(history[i - 1].side);
        history[i].s = history[i - 1].s * 0.94;
      }
      history[0].pos.copy(pos);
      history[0].side.copy(side).normalize();
      history[0].s = strength;
      rebuild();
    }

    function seedFromSpline(curve, uHead, tipLocal, rootObj, offsetVec) {
      var stepU = 0.00024, ptA = new THREE.Vector3(), tan = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      rootObj.updateMatrixWorld(true);
      var tipWorld = tipLocal.clone().applyMatrix4(rootObj.matrixWorld);
      var baseWorld = curve.getPointAt(clamp(uHead, 0.001, 0.999), new THREE.Vector3());
      if (offsetVec) baseWorld.add(offsetVec);
      var tipDelta = tipWorld.clone().sub(baseWorld);
      for (var i = 0; i < TRAIL_LEN; i++) {
        var frac = i / (TRAIL_LEN - 1);
        var u = clamp(uHead - i * stepU, 0.001, 0.999);
        curve.getPointAt(u, ptA);
        if (offsetVec) ptA.add(offsetVec);
        curve.getTangentAt(u, tan).normalize();
        right.crossVectors(tan, up).normalize();
        if (right.lengthSq() < 0.01) right.set(1, 0, 0);
        history[i].pos.copy(ptA).add(tipDelta);
        history[i].side.copy(right);
        history[i].s = Math.pow(1 - frac, 1.35) * 0.95;
      }
      history[0].pos.copy(tipWorld);
      rebuild();
    }

    return { reset: reset, push: push, seedFromSpline: seedFromSpline, setColor: function (rgb) { trailColor = rgb || [0.16, 0.94, 1.0]; rebuild(); }, mesh: mesh };
  }

  SS.createGhostRival = function (scene, terrain, course) {
    var waypoints = [
      new THREE.Vector3(terrain.VALLEY_RUNWAY.x, terrain.VALLEY_RUNWAY.y + 4, terrain.VALLEY_RUNWAY.zStart - 30),
      new THREE.Vector3(terrain.VALLEY_RUNWAY.x, terrain.VALLEY_RUNWAY.y + 38, terrain.VALLEY_RUNWAY.zEnd - 75)
    ];
    for (var i = 0; i < course.rings.length; i++) {
      var rp = course.rings[i].position;
      waypoints.push(new THREE.Vector3(rp.x + (i % 2 === 0 ? 4.5 : -4.5), rp.y + 1.5, rp.z));
    }
    waypoints.push(
      new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 46, terrain.SUMMIT_RUNWAY.zStart + 140),
      new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 3.2, terrain.SUMMIT_RUNWAY.zStart - 95)
    );

    var curve = new THREE.CatmullRomCurve3(waypoints, false, 'catmullrom', 0.42);
    var totalLen = curve.getLength();
    var SAMPLES = 120, sampleZ = [];
    for (var s = 0; s <= SAMPLES; s++) sampleZ.push(curve.getPointAt(s / SAMPLES).z);

    function estimateProgressFromZ(z) {
      var startZ = sampleZ[0], endZ = sampleZ[SAMPLES];
      if (z >= startZ) return 0;
      if (z <= endZ) return 1;
      for (var k = 0; k < SAMPLES; k++) {
        if (z <= sampleZ[k] && z >= sampleZ[k + 1]) {
          var span = sampleZ[k] - sampleZ[k + 1];
          return (k + (span > 0.001 ? (sampleZ[k] - z) / span : 0)) / SAMPLES;
        }
      }
      return clamp((startZ - z) / (startZ - endZ), 0, 1);
    }

    // High-contrast 1.42x hologram aircraft mesh (dark core + luminous cyan shell + wireframe)
    var root = new THREE.Group();
    root.scale.setScalar(1.68);
    scene.add(root);

    var holoSolidMat = new THREE.MeshBasicMaterial({ color: 0x053d5c, transparent: true, opacity: 0.92 });
    var holoBodyMat = new THREE.MeshBasicMaterial({ color: 0x16f0ff, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
    var holoWireMat = new THREE.MeshBasicMaterial({ color: 0xe2ffff, wireframe: true, transparent: true, opacity: 0.80, blending: THREE.AdditiveBlending, depthWrite: false });
    var holoCoreMat = new THREE.MeshBasicMaterial({ color: 0xb8fbff, transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false });

    function addLayered(geo, pos, rotX, includeWire) {
      var m1 = new THREE.Mesh(geo, holoSolidMat);
      var m2 = new THREE.Mesh(geo, holoBodyMat);
      m2.scale.setScalar(1.06);
      if (pos) { m1.position.set(pos[0], pos[1], pos[2]); m2.position.copy(m1.position); }
      if (rotX) { m1.rotation.x = rotX; m2.rotation.x = rotX; }
      root.add(m1); root.add(m2);
      if (includeWire) {
        var m3 = new THREE.Mesh(geo, holoWireMat);
        m3.scale.setScalar(1.09);
        m3.position.copy(m1.position);
        m3.rotation.x = m1.rotation.x;
        root.add(m3);
      }
    }

    addLayered(new THREE.CylinderGeometry(0.46, 0.78, 7.0, 10), null, Math.PI / 2, true);
    addLayered(new THREE.BoxGeometry(12.0, 0.22, 1.68), [0, 0.78, -0.35], 0, true);
    addLayered(new THREE.BoxGeometry(0.18, 2.08, 1.48), [0, 1.12, 3.35], -0.28, false);
    addLayered(new THREE.BoxGeometry(4.2, 0.18, 1.02), [0, 0.36, 3.30], 0, false);

    var propRing = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.10, 6, 20), holoCoreMat);
    propRing.position.set(0, 0, -3.72);
    root.add(propRing);

    var haloTex = SS.util.radialTex(96, 2, [
      [0.0, 'rgba(210, 252, 255, 0.92)'], [0.32, 'rgba(32, 232, 255, 0.62)'],
      [0.70, 'rgba(18, 175, 255, 0.16)'], [1.0, 'rgba(16, 130, 255, 0.0)']
    ]);
    var beaconHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex, color: 0x1cecff, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    beaconHalo.scale.set(5.4, 5.4, 1);
    root.add(beaconHalo);

    var leftTrail = createGhostTrail(scene), rightTrail = createGhostTrail(scene);
    var leftTipLocal = new THREE.Vector3(-6.05, 0.78, -0.2), rightTipLocal = new THREE.Vector3(6.05, 0.78, -0.2);
    var activeTier = TIER_BY_ID.ace || RIVAL_TIERS[0];
    var startProgressOffset = 0;

    var state = {
      name: activeTier.callsign, tierId: activeTier.id, tierLabel: activeTier.label,
      cssColor: activeTier.cssColor || '#48f0ff', parSeconds: activeTier.parSeconds, scoreMult: activeTier.scoreMult,
      position: new THREE.Vector3(), progress: 0, playerProgress: 0, deltaSeconds: 0, distanceToPlayer: 0, wasBehind: true, visible: true
    };

    function setTier(tierId) {
      var tier = TIER_BY_ID[tierId] || TIER_BY_ID.ace || RIVAL_TIERS[0];
      activeTier = tier;
      state.name = tier.callsign; state.tierId = tier.id; state.tierLabel = tier.label;
      state.cssColor = tier.cssColor || '#48f0ff'; state.parSeconds = tier.parSeconds; state.scoreMult = tier.scoreMult;
      holoBodyMat.color.setHex(tier.bodyHex);
      holoWireMat.color.setHex(tier.wireHex);
      holoSolidMat.color.setHex(tier.coreHex);
      beaconHalo.material.color.setHex(tier.bodyHex);
      leftTrail.setColor(tier.trailRgb);
      rightTrail.setColor(tier.trailRgb);
      return activeTier;
    }

    var tmpPos = new THREE.Vector3(), tmpTan = new THREE.Vector3(), tmpTanAhead = new THREE.Vector3();
    var tmpRight = new THREE.Vector3(), tmpLeftW = new THREE.Vector3(), tmpRightW = new THREE.Vector3(), lookTarget = new THREE.Vector3();
    var trailAccum = 0;

    function positionAtProgress(u, bankOverride) {
      var uClamped = clamp(u, 0.001, 0.999);
      curve.getPointAt(uClamped, tmpPos);
      curve.getTangentAt(uClamped, tmpTan).normalize();
      curve.getTangentAt(clamp(uClamped + 0.015, 0.002, 1.0), tmpTanAhead).normalize();
      var bank = bankOverride !== undefined ? bankOverride : clamp((tmpTan.x * tmpTanAhead.z - tmpTan.z * tmpTanAhead.x) * 14.0, -0.72, 0.72);
      root.position.copy(tmpPos);
      lookTarget.copy(tmpPos).add(tmpTan);
      root.up.set(0, 1, 0);
      root.lookAt(lookTarget);
      root.rotateY(Math.PI);
      root.rotateZ(bank);
      state.position.copy(tmpPos);
      state.progress = uClamped;
    }

    function setVisible(vis) {
      state.visible = !!vis;
      root.visible = leftTrail.mesh.visible = rightTrail.mesh.visible = state.visible;
    }

    function reset(startU) {
      startProgressOffset = clamp(startU || 0, 0, 0.95);
      var uInit = Math.max(0.002, startProgressOffset);
      state.progress = uInit; state.playerProgress = startProgressOffset; state.deltaSeconds = 0; state.distanceToPlayer = 0; state.wasBehind = true;
      trailAccum = 0;
      setVisible(true);
      positionAtProgress(uInit, 0);
      leftTrail.reset(state.position);
      rightTrail.reset(state.position);
    }

    function setCourseState(uProgress, deltaSeconds, bankOverride, offsetVec, playerPos) {
      startProgressOffset = clamp(uProgress || 0, 0, 0.95);
      setVisible(true);
      positionAtProgress(uProgress, bankOverride);
      if (offsetVec) { root.position.add(offsetVec); state.position.copy(root.position); }
      state.deltaSeconds = deltaSeconds !== undefined ? deltaSeconds : 0;
      state.playerProgress = clamp(uProgress - state.deltaSeconds / activeTier.parSeconds, 0, 1);
      state.distanceToPlayer = playerPos ? state.position.distanceTo(playerPos) : 0;
      leftTrail.seedFromSpline(curve, uProgress, leftTipLocal, root, offsetVec);
      rightTrail.seedFromSpline(curve, uProgress, rightTipLocal, root, offsetVec);
    }

    function update(dt, elapsedFlight, playerPos, isPlaying) {
      var passedRival = false;
      if (!isPlaying) return { passedRival: false };
      var parSec = activeTier.parSeconds;
      var tNorm = clamp(startProgressOffset + elapsedFlight / parSec, 0, 1);
      var u = clamp(startProgressOffset === 0 && tNorm < 0.08 ? (tNorm * tNorm) / 0.08 : tNorm, 0.002, 0.998);
      positionAtProgress(u);
      propRing.rotation.z += dt * 18;
      beaconHalo.material.opacity = 0.24 + 0.12 * Math.sin(elapsedFlight * 5.2);

      if (playerPos) {
        state.playerProgress = estimateProgressFromZ(playerPos.z);
        state.distanceToPlayer = state.position.distanceTo(playerPos);
        state.deltaSeconds = (state.progress - state.playerProgress) * parSec;
        if (state.deltaSeconds < -0.4 && state.wasBehind && elapsedFlight > 8) {
          passedRival = true; state.wasBehind = false;
        } else if (state.deltaSeconds > 1.2) {
          state.wasBehind = true;
        }
      }

      trailAccum += dt;
      if (trailAccum >= 0.028) {
        trailAccum = 0;
        root.updateMatrixWorld(true);
        tmpLeftW.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
        tmpRightW.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
        tmpRight.set(1, 0, 0).applyQuaternion(root.quaternion).normalize();
        var trailStr = u > 0.02 && u < 0.99 ? 0.92 : 0;
        leftTrail.push(tmpLeftW, tmpRight, trailStr);
        rightTrail.push(tmpRightW, tmpRight, trailStr);
      }
      return { passedRival: passedRival };
    }

    return {
      state: state, curve: curve, TIERS: RIVAL_TIERS, totalLength: totalLen,
      getParSeconds: function () { return activeTier.parSeconds; },
      getScoreMultiplier: function () { return activeTier.scoreMult; },
      getWorldPosition: function (out) { return out ? out.copy(state.position) : state.position.clone(); },
      setTier: setTier, getTier: function () { return activeTier; },
      estimateProgressFromZ: estimateProgressFromZ,
      reset: reset, setVisible: setVisible, setCourseState: setCourseState, update: update
    };
  };
})();
