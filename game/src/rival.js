/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Holographic Ghost Rival Racer ("KESTREL-02")
   Flies a smooth Catmull-Rom 3D racing spline from Valley Strip through all
   12 golden rings to the Summit Ridge threshold at a competitive par pace
   (~128 s). Renders a translucent cyan-hologram aircraft with luminous wing
   contrails and beacon halo, tracks live player-vs-rival split delta (+/- s),
   detects mid-flight overtakes, and exposes course progress for HUD minimap.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var PAR_SORTIE_SECONDS = 128.0;
  var TRAIL_LEN = 42;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function createCyanHaloTex() {
    var canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(48, 48, 2, 48, 48, 48);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.28, 'rgba(72, 240, 255, 0.90)');
    g.addColorStop(0.66, 'rgba(32, 180, 255, 0.24)');
    g.addColorStop(1.0, 'rgba(20, 140, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createGhostTrail(scene) {
    var positions = new Float32Array(TRAIL_LEN * 2 * 3);
    var colors = new Float32Array(TRAIL_LEN * 2 * 3);
    var indices = [];
    for (var i = 0; i < TRAIL_LEN - 1; i++) {
      var a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    var mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    var history = [];
    for (var k = 0; k < TRAIL_LEN; k++) {
      history.push({ pos: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0), s: 0 });
    }

    function rebuild() {
      var pArr = geo.attributes.position.array;
      var cArr = geo.attributes.color.array;
      for (var i = 0; i < TRAIL_LEN; i++) {
        var h = history[i];
        var fade = 1 - i / (TRAIL_LEN - 1);
        var w = 0.26 * (0.25 + 0.75 * fade) * h.s;
        var inten = fade * fade * h.s;
        var idx = i * 6;
        pArr[idx] = h.pos.x - h.side.x * w;
        pArr[idx + 1] = h.pos.y - h.side.y * w;
        pArr[idx + 2] = h.pos.z - h.side.z * w;
        pArr[idx + 3] = h.pos.x + h.side.x * w;
        pArr[idx + 4] = h.pos.y + h.side.y * w;
        pArr[idx + 5] = h.pos.z + h.side.z * w;

        cArr[idx] = 0.34 * inten;
        cArr[idx + 1] = 0.96 * inten;
        cArr[idx + 2] = 1.0 * inten;
        cArr[idx + 3] = 0.34 * inten;
        cArr[idx + 4] = 0.96 * inten;
        cArr[idx + 5] = 1.0 * inten;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }

    function reset(pos) {
      for (var i = 0; i < TRAIL_LEN; i++) {
        history[i].pos.copy(pos);
        history[i].side.set(1, 0, 0);
        history[i].s = 0;
      }
      rebuild();
    }

    function push(pos, side, strength) {
      for (var i = TRAIL_LEN - 1; i > 0; i--) {
        history[i].pos.copy(history[i - 1].pos);
        history[i].side.copy(history[i - 1].side);
        history[i].s = history[i - 1].s * 0.955;
      }
      history[0].pos.copy(pos);
      history[0].side.copy(side).normalize();
      history[0].s = strength;
      rebuild();
    }

    function seedFromSpline(curve, uHead, tipLocal, rootObj) {
      var stepU = 0.00055;
      var ptA = new THREE.Vector3();
      var ptB = new THREE.Vector3();
      var tan = new THREE.Vector3();
      var right = new THREE.Vector3();
      var up = new THREE.Vector3(0, 1, 0);

      for (var i = 0; i < TRAIL_LEN; i++) {
        var u = clamp(uHead - i * stepU, 0.001, 0.999);
        curve.getPointAt(u, ptA);
        curve.getTangentAt(u, tan).normalize();
        right.crossVectors(tan, up).normalize();
        if (right.lengthSq() < 0.01) right.set(1, 0, 0);
        ptB.copy(ptA).addScaledVector(right, tipLocal.x).addScaledVector(up, tipLocal.y);
        history[i].pos.copy(ptB);
        history[i].side.copy(right);
        history[i].s = Math.pow(1 - i / (TRAIL_LEN - 1), 0.9) * 0.92;
      }
      if (rootObj) {
        rootObj.updateMatrixWorld(true);
        history[0].pos.copy(tipLocal).applyMatrix4(rootObj.matrixWorld);
      }
      rebuild();
    }

    return { reset: reset, push: push, seedFromSpline: seedFromSpline, mesh: mesh };
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createGhostRival(scene, terrain, course)
  // ------------------------------------------------------------------------
  SS.createGhostRival = function (scene, terrain, course) {
    // Build smooth Catmull-Rom spline from Valley Strip -> all 12 Rings -> Summit Strip
    var waypoints = [
      new THREE.Vector3(terrain.VALLEY_RUNWAY.x, terrain.VALLEY_RUNWAY.y + 4, terrain.VALLEY_RUNWAY.zStart - 30),
      new THREE.Vector3(terrain.VALLEY_RUNWAY.x, terrain.VALLEY_RUNWAY.y + 38, terrain.VALLEY_RUNWAY.zEnd - 75)
    ];
    for (var i = 0; i < course.rings.length; i++) {
      // Slight lateral offset inside ring so ghost feels alive & rarely occludes center dot
      var rp = course.rings[i].position;
      waypoints.push(new THREE.Vector3(rp.x + (i % 2 === 0 ? 4.5 : -4.5), rp.y + 1.5, rp.z));
    }
    waypoints.push(
      new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 46, terrain.SUMMIT_RUNWAY.zStart + 140),
      new THREE.Vector3(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.y + 3.2, terrain.SUMMIT_RUNWAY.zStart - 95)
    );

    var curve = new THREE.CatmullRomCurve3(waypoints, false, 'catmullrom', 0.42);
    var totalLen = curve.getLength();

    // Pre-sample spline z-positions for fast player-vs-rival split delta computation
    var SAMPLES = 120;
    var sampleZ = [];
    for (var s = 0; s <= SAMPLES; s++) {
      sampleZ.push(curve.getPointAt(s / SAMPLES).z);
    }

    function estimateProgressFromZ(z) {
      var startZ = sampleZ[0];
      var endZ = sampleZ[SAMPLES];
      if (z >= startZ) return 0;
      if (z <= endZ) return 1;
      for (var k = 0; k < SAMPLES; k++) {
        if (z <= sampleZ[k] && z >= sampleZ[k + 1]) {
          var span = sampleZ[k] - sampleZ[k + 1];
          var frac = span > 0.001 ? (sampleZ[k] - z) / span : 0;
          return (k + frac) / SAMPLES;
        }
      }
      return clamp((startZ - z) / (startZ - endZ), 0, 1);
    }

    // ---- Build Sleek Translucent Holographic Rival Aircraft Mesh ----
    var root = new THREE.Group();
    scene.add(root);

    var holoBodyMat = new THREE.MeshBasicMaterial({
      color: 0x48f0ff,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var holoWireMat = new THREE.MeshBasicMaterial({
      color: 0xb8fbff,
      wireframe: true,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var holoCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    // Sculpted holographic fuselage
    var fus = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.76, 6.8, 8), holoBodyMat);
    fus.rotation.x = Math.PI / 2;
    root.add(fus);

    var fusWire = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.78, 6.85, 8), holoWireMat);
    fusWire.rotation.x = Math.PI / 2;
    root.add(fusWire);

    // Slept high wing
    var wing = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.18, 1.56), holoBodyMat);
    wing.position.set(0, 0.76, -0.35);
    root.add(wing);

    var wingWire = new THREE.Mesh(new THREE.BoxGeometry(11.45, 0.20, 1.6), holoWireMat);
    wingWire.position.copy(wing.position);
    root.add(wingWire);

    // Tail fin + stabilizer
    var fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 1.35), holoBodyMat);
    fin.position.set(0, 1.05, 3.25);
    fin.rotation.x = -0.28;
    root.add(fin);

    var hStab = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.92), holoBodyMat);
    hStab.position.set(0, 0.35, 3.2);
    root.add(hStab);

    // Holographic glowing prop halo ring
    var propRing = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.08, 6, 20), holoCoreMat);
    propRing.position.set(0, 0, -3.55);
    root.add(propRing);

    // Beacon glow sprite so Ghost Rival reads crisply at medium & far distance
    var haloTex = createCyanHaloTex();
    var beaconHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0x62f4ff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    beaconHalo.scale.set(9.5, 9.5, 1);
    root.add(beaconHalo);

    var leftTrail = createGhostTrail(scene);
    var rightTrail = createGhostTrail(scene);
    var leftTipLocal = new THREE.Vector3(-5.65, 0.76, -0.2);
    var rightTipLocal = new THREE.Vector3(5.65, 0.76, -0.2);

    var state = {
      name: 'KESTREL-02',
      position: new THREE.Vector3(),
      progress: 0,
      playerProgress: 0,
      deltaSeconds: 0, // Negative = player ahead of rival, Positive = player behind
      distanceToPlayer: 0,
      wasBehind: true,
      visible: true
    };

    var tmpPos = new THREE.Vector3();
    var tmpTan = new THREE.Vector3();
    var tmpTanAhead = new THREE.Vector3();
    var tmpRight = new THREE.Vector3();
    var tmpUp = new THREE.Vector3(0, 1, 0);
    var tmpLeftW = new THREE.Vector3();
    var tmpRightW = new THREE.Vector3();
    var lookTarget = new THREE.Vector3();
    var trailAccum = 0;

    function positionAtProgress(u, bankOverride) {
      var uClamped = clamp(u, 0.001, 0.999);
      curve.getPointAt(uClamped, tmpPos);
      curve.getTangentAt(uClamped, tmpTan).normalize();
      curve.getTangentAt(clamp(uClamped + 0.015, 0.002, 1.0), tmpTanAhead).normalize();

      // Bank proportional to horizontal curvature
      var crossY = tmpTan.x * tmpTanAhead.z - tmpTan.z * tmpTanAhead.x;
      var bank = bankOverride !== undefined ? bankOverride : clamp(crossY * 14.0, -0.72, 0.72);

      root.position.copy(tmpPos);
      lookTarget.copy(tmpPos).add(tmpTan);
      root.up.set(0, 1, 0);
      root.lookAt(lookTarget);
      // Since mesh nose points -Z, rotate Y by PI after lookAt (Three.js lookAt aligns +Z to target for Object3D)
      root.rotateY(Math.PI);
      root.rotateZ(bank);

      state.position.copy(tmpPos);
      state.progress = uClamped;
    }

    function reset() {
      state.progress = 0.002;
      state.playerProgress = 0;
      state.deltaSeconds = 0;
      state.wasBehind = true;
      trailAccum = 0;
      root.visible = true;
      leftTrail.mesh.visible = true;
      rightTrail.mesh.visible = true;
      positionAtProgress(0.002, 0);
      leftTrail.reset(state.position);
      rightTrail.reset(state.position);
    }

    function setVisible(vis) {
      state.visible = !!vis;
      root.visible = state.visible;
      leftTrail.mesh.visible = state.visible;
      rightTrail.mesh.visible = state.visible;
    }

    // Deterministic pose staging for screenshots (cover, cockpit, valley)
    function setPoseForShot(uProgress, deltaSeconds, bankOverride) {
      setVisible(true);
      positionAtProgress(uProgress, bankOverride);
      state.deltaSeconds = deltaSeconds !== undefined ? deltaSeconds : -1.2;
      state.playerProgress = clamp(uProgress - state.deltaSeconds / PAR_SORTIE_SECONDS, 0, 1);
      leftTrail.seedFromSpline(curve, uProgress, leftTipLocal, root);
      rightTrail.seedFromSpline(curve, uProgress, rightTipLocal, root);
    }

    function update(dt, elapsedFlight, playerPos, isPlaying) {
      var passedRival = false;
      if (!isPlaying) return { passedRival: false };

      // Slight smooth takeoff acceleration curve then brisk steady race cruise
      var tNorm = clamp(elapsedFlight / PAR_SORTIE_SECONDS, 0, 1);
      var easeStart = tNorm < 0.08 ? (tNorm * tNorm) / 0.08 : tNorm;
      var u = clamp(easeStart, 0.002, 0.998);

      positionAtProgress(u);
      propRing.rotation.z += dt * 18;
      var pulse = 0.65 + 0.25 * Math.sin(elapsedFlight * 5.2);
      beaconHalo.material.opacity = pulse;

      if (playerPos) {
        state.playerProgress = estimateProgressFromZ(playerPos.z);
        state.distanceToPlayer = state.position.distanceTo(playerPos);
        // Delta in seconds: negative = player ahead of rival, positive = behind
        var progDiff = state.progress - state.playerProgress;
        state.deltaSeconds = progDiff * PAR_SORTIE_SECONDS;

        var currentlyAhead = state.deltaSeconds < -0.4;
        if (currentlyAhead && state.wasBehind && elapsedFlight > 10) {
          passedRival = true;
          state.wasBehind = false;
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
        var trailStr = u > 0.02 && u < 0.99 ? 0.86 : 0;
        leftTrail.push(tmpLeftW, tmpRight, trailStr);
        rightTrail.push(tmpRightW, tmpRight, trailStr);
      }

      return { passedRival: passedRival };
    }

    return {
      state: state,
      curve: curve,
      PAR_SORTIE_SECONDS: PAR_SORTIE_SECONDS,
      totalLength: totalLen,
      estimateProgressFromZ: estimateProgressFromZ,
      reset: reset,
      setVisible: setVisible,
      setPoseForShot: setPoseForShot,
      update: update
    };
  };
})();
