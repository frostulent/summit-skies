/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Original Low-Poly Aircraft & Wingtip Trails
   Builds the red-and-white high-wing propeller plane from Three.js
   primitives (fuselage, high wing with red tips, struts, animated ailerons,
   tail fin/stabilizer/elevator/rudder, glass canopy, spinning propeller +
   translucent blur disc, tricycle landing gear, nav lights, cockpit frame,
   and continuous luminous wingtip vapor ribbons).
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var GEAR_HEIGHT = 1.62;
  var TRAIL_POINTS = 48;

  // ------------------------------------------------------------------------
  // Procedural Translucent Propeller Blur Disc Texture
  // ------------------------------------------------------------------------
  function createPropDiscTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var cx = 128;
    var cy = 128;

    ctx.clearRect(0, 0, 256, 256);

    // Subtle concentric translucent disc
    var rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 122);
    rad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    rad.addColorStop(0.2, 'rgba(215, 224, 236, 0.14)');
    rad.addColorStop(0.84, 'rgba(220, 230, 244, 0.24)');
    rad.addColorStop(0.94, 'rgba(255, 214, 96, 0.44)');
    rad.addColorStop(1.0, 'rgba(255, 214, 96, 0.0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    // Swept motion-blur blade arcs
    for (var b = 0; b < 2; b++) {
      var startAng = b * Math.PI - 0.36;
      var endAng = b * Math.PI + 0.36;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 118, startAng, endAng);
      ctx.closePath();
      ctx.fillStyle = 'rgba(240, 245, 255, 0.22)';
      ctx.fill();
      ctx.restore();
    }

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ------------------------------------------------------------------------
  // Continuous Ribbon Wingtip Trail Helper
  // ------------------------------------------------------------------------
  function createTrailRibbon(scene, halfWidth) {
    var numPts = TRAIL_POINTS;
    var vertCount = numPts * 2;
    var positions = new Float32Array(vertCount * 3);
    var colors = new Float32Array(vertCount * 3);
    var indices = [];

    for (var i = 0; i < numPts - 1; i++) {
      var a = i * 2;
      indices.push(a, a + 1, a + 2);
      indices.push(a + 1, a + 3, a + 2);
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    var mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    var history = [];
    for (var k = 0; k < numPts; k++) {
      history.push({
        pos: new THREE.Vector3(),
        side: new THREE.Vector3(1, 0, 0),
        strength: 0
      });
    }

    var headColor = new THREE.Color(0xfff4df);
    var midColor = new THREE.Color(0x9beeff);
    var tmpColor = new THREE.Color();

    function reset(worldPos) {
      for (var i = 0; i < numPts; i++) {
        history[i].pos.copy(worldPos);
        history[i].side.set(1, 0, 0);
        history[i].strength = 0;
      }
      rebuildGeometry();
    }

    function pushPoint(worldPos, sideVec, strength) {
      // Shift history backward
      for (var i = numPts - 1; i > 0; i--) {
        history[i].pos.copy(history[i - 1].pos);
        history[i].side.copy(history[i - 1].side);
        history[i].strength = history[i - 1].strength * 0.965;
      }
      history[0].pos.copy(worldPos);
      history[0].side.copy(sideVec).normalize();
      history[0].strength = strength;
      rebuildGeometry();
    }

    function seedCurve(tipPos, backDir, rightDir, bankAngle, strength) {
      var stepLen = 2.4;
      for (var i = 0; i < numPts; i++) {
        var frac = i / (numPts - 1);
        var curveSide = Math.sin(bankAngle) * frac * frac * 22.0;
        var curveDrop = -frac * frac * 3.8;
        history[i].pos
          .copy(tipPos)
          .addScaledVector(backDir, i * stepLen)
          .addScaledVector(rightDir, curveSide);
        history[i].pos.y += curveDrop;
        history[i].side.copy(rightDir);
        history[i].strength = strength * Math.pow(1 - frac, 1.15);
      }
      rebuildGeometry();
    }

    function rebuildGeometry() {
      var posArr = geo.attributes.position.array;
      var colArr = geo.attributes.color.array;

      for (var i = 0; i < numPts; i++) {
        var h = history[i];
        var ageFade = 1 - i / (numPts - 1);
        var w = halfWidth * (0.25 + 0.75 * ageFade) * (0.5 + 0.5 * h.strength);
        var intensity = ageFade * ageFade * h.strength;

        var idx = i * 6;
        posArr[idx] = h.pos.x - h.side.x * w;
        posArr[idx + 1] = h.pos.y - h.side.y * w;
        posArr[idx + 2] = h.pos.z - h.side.z * w;

        posArr[idx + 3] = h.pos.x + h.side.x * w;
        posArr[idx + 4] = h.pos.y + h.side.y * w;
        posArr[idx + 5] = h.pos.z + h.side.z * w;

        tmpColor.copy(headColor).lerp(midColor, 1 - ageFade);
        colArr[idx] = tmpColor.r * intensity;
        colArr[idx + 1] = tmpColor.g * intensity;
        colArr[idx + 2] = tmpColor.b * intensity;

        colArr[idx + 3] = tmpColor.r * intensity;
        colArr[idx + 4] = tmpColor.g * intensity;
        colArr[idx + 5] = tmpColor.b * intensity;
      }

      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }

    return {
      mesh: mesh,
      reset: reset,
      pushPoint: pushPoint,
      seedCurve: seedCurve
    };
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createAircraft(scene)
  // ------------------------------------------------------------------------
  SS.createAircraft = function (scene) {
    var root = new THREE.Group();
    scene.add(root);

    // Sub-group for aerodynamic buffet / stall shake without disturbing physics transform
    var visual = new THREE.Group();
    root.add(visual);

    // Material Palette — Crisp Crimson Red & Warm Aviation White
    var matWhite = new THREE.MeshStandardMaterial({
      color: 0xf7f4ee,
      roughness: 0.34,
      metalness: 0.14
    });

    var matRed = new THREE.MeshStandardMaterial({
      color: 0xd92938,
      emissive: 0x35070c,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.18
    });

    var matGoldTrim = new THREE.MeshStandardMaterial({
      color: 0xf5be4f,
      roughness: 0.32,
      metalness: 0.45
    });

    var matDarkMetal = new THREE.MeshStandardMaterial({
      color: 0x2a3140,
      roughness: 0.45,
      metalness: 0.65
    });

    var matTire = new THREE.MeshStandardMaterial({
      color: 0x191c22,
      roughness: 0.92,
      metalness: 0.05
    });

    var matCanopy = new THREE.MeshStandardMaterial({
      color: 0x203854,
      emissive: 0x0f2438,
      emissiveIntensity: 0.4,
      roughness: 0.1,
      metalness: 0.55,
      transparent: true,
      opacity: 0.72
    });

    // ---- Fuselage ----
    // Main cabin body
    var cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.32, 2.75), matWhite);
    cabin.position.set(0, 0.05, -0.35);
    visual.add(cabin);

    // Side crimson racing stripes along cabin
    for (var s = -1; s <= 1; s += 2) {
      var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 2.8), matRed);
      stripe.position.set(s * 0.71, -0.08, -0.35);
      visual.add(stripe);

      var goldLine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 2.78), matGoldTrim);
      goldLine.position.set(s * 0.712, 0.1, -0.35);
      visual.add(goldLine);
    }

    // Engine nose cowling (tapered white + red front cowling)
    var noseBack = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.76, 1.35, 8), matWhite);
    noseBack.rotation.x = Math.PI / 2;
    noseBack.position.set(0, -0.02, -2.35);
    visual.add(noseBack);

    var noseFront = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.63, 0.65, 8), matRed);
    noseFront.rotation.x = Math.PI / 2;
    noseFront.position.set(0, -0.02, -3.32);
    visual.add(noseFront);

    // Top cowling glare strip (visible from cockpit!)
    var glareStrip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 1.85), matRed);
    glareStrip.position.set(0, 0.54, -2.42);
    visual.add(glareStrip);

    // Chin air intake & twin exhaust stubs
    var chinScoop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.65), matDarkMetal);
    chinScoop.position.set(0, -0.56, -2.85);
    visual.add(chinScoop);

    // Tapered tailcone
    var tailCone = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.74, 3.65, 8), matWhite);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, 0.12, 2.82);
    visual.add(tailCone);

    // Tailcone red stripe
    var tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 3.3), matRed);
    tailStripe.position.set(0, 0.06, 2.65);
    visual.add(tailStripe);

    // ---- Exterior Glass Canopy (hidden in cockpit camera mode) ----
    var exteriorCanopyGroup = new THREE.Group();
    visual.add(exteriorCanopyGroup);

    var windshield = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.72, 1.05), matCanopy);
    windshield.position.set(0, 0.68, -1.25);
    windshield.rotation.x = 0.42;
    exteriorCanopyGroup.add(windshield);

    var sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.56, 1.55), matCanopy);
    sideGlass.position.set(0, 0.55, -0.25);
    exteriorCanopyGroup.add(sideGlass);

    // ---- Interior Cockpit Frame (visible ONLY in cockpit camera mode) ----
    var cockpitFrameGroup = new THREE.Group();
    cockpitFrameGroup.visible = false;
    visual.add(cockpitFrameGroup);

    var pillarMat = new THREE.MeshStandardMaterial({ color: 0x151d2b, roughness: 0.55, metalness: 0.45 });
    for (var pSide = -1; pSide <= 1; pSide += 2) {
      var aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 1.35, 6), pillarMat);
      aPillar.position.set(pSide * 0.86, 0.98, -1.68);
      aPillar.rotation.x = 0.34;
      aPillar.rotation.z = pSide * 0.2;
      cockpitFrameGroup.add(aPillar);
    }

    var topArch = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.12), pillarMat);
    topArch.position.set(0, 1.56, -1.32);
    cockpitFrameGroup.add(topArch);

    // ---- High Wing with Red Wingtips, Struts & Animated Ailerons ----
    var wingGroup = new THREE.Group();
    wingGroup.position.set(0, 0.96, -0.45);
    visual.add(wingGroup);

    // Center wing fairing above cabin
    var wingCenter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 1.85), matWhite);
    wingGroup.add(wingCenter);

    var aileronLeft = null;
    var aileronRight = null;

    for (var wSide = -1; wSide <= 1; wSide += 2) {
      var halfWing = new THREE.Group();
      halfWing.rotation.z = wSide * 0.045; // Slight upward dihedral
      wingGroup.add(halfWing);

      // Inner white wing panel
      var innerPanel = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.18, 1.72), matWhite);
      innerPanel.position.set(wSide * 2.55, 0, 0.03);
      halfWing.add(innerPanel);

      // Decorative red chord stripe
      var chordStripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.195, 1.73), matRed);
      chordStripe.position.set(wSide * 3.85, 0, 0.03);
      halfWing.add(chordStripe);

      // Crimson red outer wingtip
      var redTip = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.16, 1.46), matRed);
      redTip.position.set(wSide * 4.92, 0, 0.1);
      halfWing.add(redTip);

      // Rounded wingtip cap
      var tipCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.42, 6), matRed);
      tipCap.rotation.x = Math.PI / 2;
      tipCap.position.set(wSide * 5.62, 0, 0.1);
      halfWing.add(tipCap);

      // Animated aileron
      var ailPivot = new THREE.Group();
      ailPivot.position.set(wSide * 3.65, -0.01, 0.88);
      var ailMesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 0.34), matWhite);
      ailMesh.position.z = 0.15;
      ailPivot.add(ailMesh);
      halfWing.add(ailPivot);

      if (wSide < 0) aileronLeft = ailPivot;
      else aileronRight = ailPivot;

      // Diagonal wing support strut
      var strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.75, 5), matDarkMetal);
      strut.position.set(wSide * 1.85, -0.68, -0.05);
      strut.rotation.z = wSide * -1.04;
      wingGroup.add(strut);

      // Glowing wingtip navigation light (port = red, starboard = green)
      var navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 8, 6),
        new THREE.MeshBasicMaterial({ color: wSide < 0 ? 0xff3b4d : 0x3dff8b })
      );
      navLight.position.set(wSide * 5.68, 0.02, -0.32);
      halfWing.add(navLight);
    }

    // ---- Tail Fin, Rudder, Horizontal Stabilizer & Elevator ----
    // Vertical fin
    var vFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.85, 1.45), matRed);
    vFin.position.set(0, 1.15, 4.18);
    vFin.rotation.x = -0.28;
    visual.add(vFin);

    var finTrim = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.24, 1.25), matWhite);
    finTrim.position.set(0, 1.48, 4.24);
    finTrim.rotation.x = -0.28;
    visual.add(finTrim);

    // Animated Rudder
    var rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 1.18, 4.78);
    var rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.72, 0.56), matRed);
    rudderMesh.position.z = 0.26;
    rudderPivot.add(rudderMesh);
    visual.add(rudderPivot);

    // Tail white strobe beacon
    var tailStrobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    tailStrobe.position.set(0, 2.1, 4.55);
    visual.add(tailStrobe);

    // Horizontal stabilizer
    var hStab = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 1.05), matWhite);
    hStab.position.set(0, 0.38, 4.15);
    visual.add(hStab);

    for (var ts = -1; ts <= 1; ts += 2) {
      var stabTip = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.15, 0.98), matRed);
      stabTip.position.set(ts * 1.95, 0.38, 4.18);
      visual.add(stabTip);
    }

    // Animated Elevator
    var elevatorPivot = new THREE.Group();
    elevatorPivot.position.set(0, 0.38, 4.66);
    var elevatorMesh = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.1, 0.42), matRed);
    elevatorMesh.position.z = 0.2;
    elevatorPivot.add(elevatorMesh);
    visual.add(elevatorPivot);

    // ---- Spinning Propeller & Blur Disc ----
    var propGroup = new THREE.Group();
    propGroup.position.set(0, -0.02, -3.7);
    visual.add(propGroup);

    var spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 10), matRed);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.22;
    propGroup.add(spinner);

    // 2 Propeller blades with bright yellow tips
    for (var b = 0; b < 2; b++) {
      var bladeHolder = new THREE.Group();
      bladeHolder.rotation.z = b * Math.PI;
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.28, 0.05), matDarkMetal);
      blade.position.y = 0.72;
      blade.rotation.y = 0.24;
      bladeHolder.add(blade);

      var bladeTip = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.22, 0.055), matGoldTrim);
      bladeTip.position.y = 1.32;
      bladeTip.rotation.y = 0.24;
      bladeHolder.add(bladeTip);
      propGroup.add(bladeHolder);
    }

    // Translucent spinning propeller blur disc
    var propDiscMat = new THREE.MeshBasicMaterial({
      map: createPropDiscTexture(),
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var propDisc = new THREE.Mesh(new THREE.CircleGeometry(1.48, 24), propDiscMat);
    propDisc.position.z = -0.04;
    propGroup.add(propDisc);

    // ---- Tricycle Landing Gear with Red Wheel Fairings ----
    var gearGroup = new THREE.Group();
    visual.add(gearGroup);

    // Main left & right gear
    for (var gSide = -1; gSide <= 1; gSide += 2) {
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.22), matWhite);
      leg.position.set(gSide * 0.92, -0.92, -0.35);
      leg.rotation.z = gSide * 0.44;
      gearGroup.add(leg);

      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12), matTire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(gSide * 1.24, -1.28, -0.35);
      gearGroup.add(wheel);

      var fairing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.88), matRed);
      fairing.position.set(gSide * 1.24, -1.16, -0.32);
      gearGroup.add(fairing);
    }

    // Nose gear
    var noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 6), matDarkMetal);
    noseStrut.position.set(0, -0.88, -2.55);
    noseStrut.rotation.x = -0.18;
    gearGroup.add(noseStrut);

    var noseWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10), matTire);
    noseWheel.rotation.z = Math.PI / 2;
    noseWheel.position.set(0, -1.34, -2.62);
    gearGroup.add(noseWheel);

    var noseFairing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.68), matRed);
    noseFairing.position.set(0, -1.22, -2.6);
    gearGroup.add(noseFairing);

    // ---- Wingtip Vapor Trails ----
    var leftTrail = createTrailRibbon(scene, 0.14);
    var rightTrail = createTrailRibbon(scene, 0.14);
    var leftTipLocal = new THREE.Vector3(-5.65, 1.16, 0.18);
    var rightTipLocal = new THREE.Vector3(5.65, 1.16, 0.18);
    var tmpLeft = new THREE.Vector3();
    var tmpRight = new THREE.Vector3();
    var tmpRightAxis = new THREE.Vector3();
    var tmpBackAxis = new THREE.Vector3();
    var trailAccum = 0;

    function setCockpitView(isCockpit) {
      exteriorCanopyGroup.visible = !isCockpit;
      cockpitFrameGroup.visible = isCockpit;
      cabin.visible = !isCockpit;
      wingGroup.visible = !isCockpit;
    }

    function resetTrails() {
      root.updateMatrixWorld(true);
      tmpLeft.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
      tmpRight.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
      leftTrail.reset(tmpLeft);
      rightTrail.reset(tmpRight);
      trailAccum = 0;
    }

    function seedTrailsForShot(bankAngle, strength) {
      root.updateMatrixWorld(true);
      tmpLeft.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
      tmpRight.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
      tmpRightAxis.set(1, 0, 0).applyQuaternion(root.quaternion).normalize();
      tmpBackAxis.set(0, 0, 1).applyQuaternion(root.quaternion).normalize();
      leftTrail.seedCurve(tmpLeft, tmpBackAxis, tmpRightAxis, bankAngle || 0, strength || 0.85);
      rightTrail.seedCurve(tmpRight, tmpBackAxis, tmpRightAxis, bankAngle || 0, strength || 0.85);
    }

    function updateVisuals(dt, elapsedTime, state) {
      // Spin propeller based on throttle + airspeed
      var rpmNorm = Math.min(1, 0.24 + state.throttle * 0.76 + (state.speed / 95) * 0.18);
      propGroup.rotation.z += dt * (18 + rpmNorm * 46);
      propDiscMat.opacity = Math.min(0.84, 0.22 + rpmNorm * 0.62);

      // Animate control surfaces smoothly
      var targetAil = (state.rollInput || 0) * 0.42;
      aileronLeft.rotation.x += (targetAil - aileronLeft.rotation.x) * Math.min(1, dt * 14);
      aileronRight.rotation.x += (-targetAil - aileronRight.rotation.x) * Math.min(1, dt * 14);

      var targetElev = (state.pitchInput || 0) * 0.36;
      elevatorPivot.rotation.x += (targetElev - elevatorPivot.rotation.x) * Math.min(1, dt * 14);

      var targetRud = (state.rollInput || 0) * 0.28;
      rudderPivot.rotation.y += (targetRud - rudderPivot.rotation.y) * Math.min(1, dt * 12);

      // Subtle tail strobe flash
      var strobeOn = Math.sin(elapsedTime * 7.5) > 0.76;
      tailStrobe.visible = strobeOn;

      // Aerodynamic stall buffet & gust rattle
      var shakeAmt = 0;
      if (state.isStalling) shakeAmt += 0.045;
      if (state.gustActive) shakeAmt += 0.014;
      if (shakeAmt > 0) {
        visual.rotation.z = Math.sin(elapsedTime * 43) * shakeAmt;
        visual.rotation.x = Math.cos(elapsedTime * 37) * shakeAmt * 0.65;
      } else {
        visual.rotation.z *= 0.85;
        visual.rotation.x *= 0.85;
      }

      // Emit smooth wingtip trails when airborne at speed
      trailAccum += dt;
      if (trailAccum >= 0.025) {
        trailAccum = 0;
        root.updateMatrixWorld(true);
        tmpLeft.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
        tmpRight.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
        tmpRightAxis.set(1, 0, 0).applyQuaternion(root.quaternion).normalize();

        var speedNorm = Math.max(0, Math.min(1, (state.speed - 28) / 36));
        var bankBoost = Math.min(0.45, Math.abs(state.roll) * 0.42);
        var trailStrength = state.onGround ? 0 : Math.min(1, speedNorm * (0.55 + bankBoost));

        leftTrail.pushPoint(tmpLeft, tmpRightAxis, trailStrength);
        rightTrail.pushPoint(tmpRight, tmpRightAxis, trailStrength);
      }
    }

    return {
      root: root,
      visual: visual,
      GEAR_HEIGHT: GEAR_HEIGHT,
      setCockpitView: setCockpitView,
      resetTrails: resetTrails,
      seedTrailsForShot: seedTrailsForShot,
      updateVisuals: updateVisuals
    };
  };
})();
