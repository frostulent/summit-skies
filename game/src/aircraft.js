/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Hero Bush-Aerobatic Aircraft, Trails & Shadow
   Builds the sculpted scarlet-and-cream high-wing propeller plane with
   navy/gold racing stripes, glossy tinted glass canopy, upturned winglets,
   animated control surfaces, spinning propeller blur disc, glowing nav &
   strobe light halos, twin exhaust shimmer plumes, continuous wingtip vapor
   ribbons, warm hero rim highlight, and a projected soft ground blob shadow.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var GEAR_HEIGHT = 1.62;
  var TRAIL_POINTS = 52;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // ------------------------------------------------------------------------
  // Procedural Aircraft Textures (Prop Blur, Nav Glows, Soft Blob Shadow)
  // ------------------------------------------------------------------------
  function createPropDiscTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var cx = 128;
    var cy = 128;

    ctx.clearRect(0, 0, 256, 256);

    var rad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 124);
    rad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    rad.addColorStop(0.18, 'rgba(230, 238, 248, 0.16)');
    rad.addColorStop(0.80, 'rgba(235, 242, 255, 0.28)');
    rad.addColorStop(0.92, 'rgba(255, 212, 88, 0.62)');
    rad.addColorStop(1.0, 'rgba(255, 212, 88, 0.0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    // Crisp radial motion-blur blade wedges
    for (var b = 0; b < 3; b++) {
      var baseAng = (b * Math.PI * 2) / 3;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 120, baseAng - 0.28, baseAng + 0.28);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 248, 235, 0.26)';
      ctx.fill();
      ctx.restore();
    }

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createGlowTexture(coreHex, midRgba, edgeRgba) {
    var canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(48, 48, 2, 48, 48, 48);
    g.addColorStop(0.0, coreHex || '#ffffff');
    g.addColorStop(0.26, midRgba || 'rgba(255, 220, 140, 0.85)');
    g.addColorStop(0.62, edgeRgba || 'rgba(255, 160, 80, 0.20)');
    g.addColorStop(1.0, 'rgba(255, 160, 80, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createBlobShadowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    // Subtle cruciform aircraft silhouette shadow softened with radial blur
    var gFus = ctx.createRadialGradient(64, 64, 4, 64, 64, 52);
    gFus.addColorStop(0.0, 'rgba(8, 10, 18, 0.72)');
    gFus.addColorStop(0.55, 'rgba(8, 10, 18, 0.30)');
    gFus.addColorStop(1.0, 'rgba(8, 10, 18, 0.0)');
    ctx.fillStyle = gFus;
    ctx.beginPath();
    ctx.ellipse(64, 64, 24, 52, 0, 0, Math.PI * 2);
    ctx.fill();

    var gWing = ctx.createRadialGradient(64, 56, 6, 64, 56, 58);
    gWing.addColorStop(0.0, 'rgba(8, 10, 18, 0.65)');
    gWing.addColorStop(0.55, 'rgba(8, 10, 18, 0.25)');
    gWing.addColorStop(1.0, 'rgba(8, 10, 18, 0.0)');
    ctx.fillStyle = gWing;
    ctx.beginPath();
    ctx.ellipse(64, 56, 58, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ------------------------------------------------------------------------
  // Continuous Ribbon Wingtip Vapor Trail Helper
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
      opacity: 0.42,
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

    var headColor = new THREE.Color(0xfff1d6);
    var midColor = new THREE.Color(0x9ceeff);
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
      for (var i = numPts - 1; i > 0; i--) {
        history[i].pos.copy(history[i - 1].pos);
        history[i].side.copy(history[i - 1].side);
        history[i].strength = history[i - 1].strength * 0.964;
      }
      history[0].pos.copy(worldPos);
      history[0].side.copy(sideVec).normalize();
      history[0].strength = strength;
      rebuildGeometry();
    }

    function seedCurve(tipPos, backDir, rightDir, bankAngle, strength) {
      var stepLen = 2.35;
      for (var i = 0; i < numPts; i++) {
        var frac = i / (numPts - 1);
        var curveSide = Math.sin(bankAngle) * frac * frac * 24.0;
        var curveDrop = -frac * frac * 4.0;
        history[i].pos
          .copy(tipPos)
          .addScaledVector(backDir, i * stepLen)
          .addScaledVector(rightDir, curveSide);
        history[i].pos.y += curveDrop;
        history[i].side.copy(rightDir);
        history[i].strength = strength * Math.pow(1 - frac, 1.12);
      }
      rebuildGeometry();
    }

    function rebuildGeometry() {
      var posArr = geo.attributes.position.array;
      var colArr = geo.attributes.color.array;

      for (var i = 0; i < numPts; i++) {
        var h = history[i];
        var ageFade = 1 - i / (numPts - 1);
        var w = halfWidth * (0.28 + 0.72 * ageFade) * (0.45 + 0.55 * h.strength);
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

    var visual = new THREE.Group();
    root.add(visual);

    // Hero Rim Accent PointLight — gives the aircraft warm sunset sculptural sheen
    var heroRimLight = new THREE.PointLight(0xffb45c, 1.15, 24, 1.4);
    heroRimLight.position.set(-4.5, 4.2, -5.0);
    visual.add(heroRimLight);

    // Rich Glossy Livery Palette — Scarlet Crimson, Cream White, Midnight Navy & Gold
    var matWhite = new THREE.MeshStandardMaterial({
      color: 0xfbf6ec,
      roughness: 0.24,
      metalness: 0.16
    });

    var matRed = new THREE.MeshStandardMaterial({
      color: 0xd61e2e,
      emissive: 0x3b050a,
      emissiveIntensity: 0.36,
      roughness: 0.22,
      metalness: 0.24
    });

    var matNavy = new THREE.MeshStandardMaterial({
      color: 0x162542,
      roughness: 0.28,
      metalness: 0.32
    });

    var matGoldTrim = new THREE.MeshStandardMaterial({
      color: 0xf7c24b,
      emissive: 0x543406,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.72
    });

    var matChrome = new THREE.MeshStandardMaterial({
      color: 0xdce4f0,
      roughness: 0.16,
      metalness: 0.88
    });

    var matDarkMetal = new THREE.MeshStandardMaterial({
      color: 0x222938,
      roughness: 0.4,
      metalness: 0.72
    });

    var matTire = new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 0.92,
      metalness: 0.05
    });

    // Glossy reflective tinted glass canopy
    var matCanopy = new THREE.MeshStandardMaterial({
      color: 0x152d48,
      emissive: 0x163856,
      emissiveIntensity: 0.45,
      roughness: 0.06,
      metalness: 0.82,
      transparent: true,
      opacity: 0.82
    });

    // ---- Sculpted Tapered Fuselage ----
    // Lower sleek octagonal cabin hull
    var cabinCore = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.88, 2.75, 8), matWhite);
    cabinCore.rotation.x = Math.PI / 2;
    cabinCore.rotation.z = Math.PI / 8;
    cabinCore.scale.set(0.95, 1.0, 0.84);
    cabinCore.position.set(0, 0.0, -0.35);
    visual.add(cabinCore);

    // Lower belly fairing in deep crimson
    var bellyPan = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.28, 2.65), matRed);
    bellyPan.position.set(0, -0.58, -0.32);
    visual.add(bellyPan);

    // Dynamic side livery stripes (scarlet + gold pinstripe + navy underline)
    for (var s = -1; s <= 1; s += 2) {
      var stripeRed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 2.86), matRed);
      stripeRed.position.set(s * 0.73, -0.06, -0.35);
      visual.add(stripeRed);

      var stripeGold = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.065, 2.88), matGoldTrim);
      stripeGold.position.set(s * 0.735, 0.09, -0.35);
      visual.add(stripeGold);

      var stripeNavy = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.08, 2.82), matNavy);
      stripeNavy.position.set(s * 0.732, -0.22, -0.35);
      visual.add(stripeNavy);
    }

    // Streamlined engine cowling (tapered white rear + crimson front + chrome ring)
    var noseBack = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.80, 1.38, 12), matWhite);
    noseBack.rotation.x = Math.PI / 2;
    noseBack.position.set(0, -0.02, -2.36);
    visual.add(noseBack);

    var noseFront = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.65, 0.72, 12), matRed);
    noseFront.rotation.x = Math.PI / 2;
    noseFront.position.set(0, -0.02, -3.36);
    visual.add(noseFront);

    var cowlRing = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.045, 8, 18), matChrome);
    cowlRing.position.set(0, -0.02, -3.70);
    visual.add(cowlRing);

    // Top cowling glare shield with gold center accent (visible in cockpit view!)
    var glareStrip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.13, 1.92), matRed);
    glareStrip.position.set(0, 0.56, -2.44);
    visual.add(glareStrip);

    var glareGold = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.145, 1.88), matGoldTrim);
    glareGold.position.set(0, 0.565, -2.44);
    visual.add(glareGold);

    // Chin air intake + warm landing headlight + twin exhaust pipes & shimmer sprites
    var chinScoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.72), matDarkMetal);
    chinScoop.position.set(0, -0.56, -2.92);
    visual.add(chinScoop);

    var warmGlowTex = createGlowTexture('#fffbe8', 'rgba(255, 214, 120, 0.88)', 'rgba(255, 152, 64, 0.22)');
    var redGlowTex = createGlowTexture('#ffd8de', 'rgba(255, 58, 76, 0.92)', 'rgba(255, 36, 56, 0.24)');
    var greenGlowTex = createGlowTexture('#d8ffe8', 'rgba(64, 255, 148, 0.92)', 'rgba(42, 230, 124, 0.24)');
    var whiteGlowTex = createGlowTexture('#ffffff', 'rgba(220, 245, 255, 0.92)', 'rgba(160, 220, 255, 0.22)');
    var exhaustTex = createGlowTexture('#ffe2b4', 'rgba(255, 156, 82, 0.42)', 'rgba(180, 140, 130, 0.08)');

    var landingLamp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    landingLamp.position.set(0, -0.52, -3.38);
    landingLamp.scale.set(1.4, 1.4, 1);
    visual.add(landingLamp);

    var exhaustSprites = [];
    for (var ex = -1; ex <= 1; ex += 2) {
      var pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.55, 8), matChrome);
      pipe.rotation.x = Math.PI / 2 - 0.18;
      pipe.position.set(ex * 0.46, -0.46, -2.42);
      visual.add(pipe);

      var exSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: exhaustTex,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      exSprite.position.set(ex * 0.48, -0.52, -1.85);
      exSprite.scale.set(0.85, 0.85, 1);
      visual.add(exSprite);
      exhaustSprites.push(exSprite);
    }

    // Tapered sleek tailcone with dorsal spine fairing & crimson/gold racing tailband
    var tailCone = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.76, 3.85, 10), matWhite);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, 0.12, 2.86);
    visual.add(tailCone);

    var tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.20, 3.45), matRed);
    tailStripe.position.set(0, 0.08, 2.68);
    visual.add(tailStripe);

    var tailGold = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 3.35), matGoldTrim);
    tailGold.position.set(0, 0.20, 2.66);
    visual.add(tailGold);

    // ---- Glossy Sculpted Exterior Glass Canopy (hidden in cockpit camera mode) ----
    var exteriorCanopyGroup = new THREE.Group();
    visual.add(exteriorCanopyGroup);

    var windshield = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.72, 1.12), matCanopy);
    windshield.position.set(0, 0.66, -1.24);
    windshield.rotation.x = 0.46;
    exteriorCanopyGroup.add(windshield);

    var sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.56, 1.62), matCanopy);
    sideGlass.position.set(0, 0.56, -0.22);
    exteriorCanopyGroup.add(sideGlass);

    // Metallic windshield center mullion & side frames
    var centerMullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.74, 0.07), matDarkMetal);
    centerMullion.position.set(0, 0.67, -1.72);
    centerMullion.rotation.x = 0.46;
    exteriorCanopyGroup.add(centerMullion);

    // ---- Interior Cockpit Frame (visible ONLY in cockpit camera mode) ----
    var cockpitFrameGroup = new THREE.Group();
    cockpitFrameGroup.visible = false;
    visual.add(cockpitFrameGroup);

    var pillarMat = new THREE.MeshStandardMaterial({ color: 0x151d2b, roughness: 0.45, metalness: 0.55 });
    for (var pSide = -1; pSide <= 1; pSide += 2) {
      var aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 1.38, 6), pillarMat);
      aPillar.position.set(pSide * 0.88, 0.98, -1.68);
      aPillar.rotation.x = 0.34;
      aPillar.rotation.z = pSide * 0.20;
      cockpitFrameGroup.add(aPillar);
    }

    var topArch = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.06, 0.12), pillarMat);
    topArch.position.set(0, 1.56, -1.32);
    cockpitFrameGroup.add(topArch);

    // ---- High Tapered Wings with Racing Stripes, Upturned Winglets & Nav Halos ----
    var wingGroup = new THREE.Group();
    wingGroup.position.set(0, 0.96, -0.45);
    visual.add(wingGroup);

    var wingCenter = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.24, 1.88), matWhite);
    wingGroup.add(wingCenter);

    // Center gold dorsal wing accent
    var centerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.255, 1.86), matRed);
    wingGroup.add(centerStripe);

    var aileronLeft = null;
    var aileronRight = null;

    for (var wSide = -1; wSide <= 1; wSide += 2) {
      var halfWing = new THREE.Group();
      halfWing.rotation.z = wSide * 0.05; // Clean upward dihedral
      wingGroup.add(halfWing);

      // Inner cream-white main wing panel
      var innerPanel = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.18, 1.72), matWhite);
      innerPanel.position.set(wSide * 2.52, 0, 0.03);
      halfWing.add(innerPanel);

      // Bold navy + gold + crimson chord stripes on upper & lower surfaces
      var navyBand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.196, 1.74), matNavy);
      navyBand.position.set(wSide * 3.46, 0, 0.03);
      halfWing.add(navyBand);

      var goldBand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.198, 1.74), matGoldTrim);
      goldBand.position.set(wSide * 3.68, 0, 0.03);
      halfWing.add(goldBand);

      var redChordStripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.196, 1.73), matRed);
      redChordStripe.position.set(wSide * 4.02, 0, 0.03);
      halfWing.add(redChordStripe);

      // Tapered scarlet outer wingtip
      var redTip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.155, 1.44), matRed);
      redTip.position.set(wSide * 4.96, 0, 0.10);
      halfWing.add(redTip);

      // Sculpted upturned aerodynamic winglet
      var winglet = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 1.12), matRed);
      winglet.position.set(wSide * 5.72, 0.24, 0.14);
      winglet.rotation.z = -wSide * 0.24;
      halfWing.add(winglet);

      var wingletGold = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 1.06), matGoldTrim);
      wingletGold.position.set(wSide * 5.72, 0.46, 0.16);
      wingletGold.rotation.z = -wSide * 0.24;
      halfWing.add(wingletGold);

      // Animated aileron
      var ailPivot = new THREE.Group();
      ailPivot.position.set(wSide * 3.65, -0.01, 0.88);
      var ailMesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 0.34), matWhite);
      ailMesh.position.z = 0.15;
      ailPivot.add(ailMesh);
      halfWing.add(ailPivot);

      if (wSide < 0) aileronLeft = ailPivot;
      else aileronRight = ailPivot;

      // Diagonal aerodynamic wing support strut
      var strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.78, 6), matDarkMetal);
      strut.position.set(wSide * 1.85, -0.68, -0.05);
      strut.rotation.z = wSide * -1.04;
      wingGroup.add(strut);

      // Bright wingtip navigation light + glowing additive sprite halo (port=red, stbd=green)
      var navPos = new THREE.Vector3(wSide * 5.78, 0.06, -0.34);
      var navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 8, 6),
        new THREE.MeshBasicMaterial({ color: wSide < 0 ? 0xff4254 : 0x3eff96 })
      );
      navLight.position.copy(navPos);
      halfWing.add(navLight);

      var navHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: wSide < 0 ? redGlowTex : greenGlowTex,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      navHalo.position.copy(navPos);
      navHalo.scale.set(1.45, 1.45, 1);
      halfWing.add(navHalo);
    }

    // ---- Swept Tail Fin, Rudder, Horizontal Stabilizer & Elevator ----
    var vFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.94, 1.48), matRed);
    vFin.position.set(0, 1.18, 4.18);
    vFin.rotation.x = -0.30;
    visual.add(vFin);

    // Fin forward dorsal fillet
    var finFillet = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.56, 1.25), matRed);
    finFillet.position.set(0, 0.52, 3.42);
    finFillet.rotation.x = -0.45;
    visual.add(finFillet);

    var finWhiteBand = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.24, 1.28), matWhite);
    finWhiteBand.position.set(0, 1.54, 4.24);
    finWhiteBand.rotation.x = -0.30;
    visual.add(finWhiteBand);

    var finGoldBand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 1.26), matGoldTrim);
    finGoldBand.position.set(0, 1.38, 4.20);
    finGoldBand.rotation.x = -0.30;
    visual.add(finGoldBand);

    // Animated Rudder
    var rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 1.20, 4.80);
    var rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.76, 0.56), matRed);
    rudderMesh.position.z = 0.26;
    rudderPivot.add(rudderMesh);
    visual.add(rudderPivot);

    // White flashing tail strobe + glowing sprite halo
    var tailStrobeGroup = new THREE.Group();
    tailStrobeGroup.position.set(0, 2.18, 4.56);
    var tailStrobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    var tailStrobeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: whiteGlowTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    tailStrobeHalo.scale.set(1.55, 1.55, 1);
    tailStrobeGroup.add(tailStrobe);
    tailStrobeGroup.add(tailStrobeHalo);
    visual.add(tailStrobeGroup);

    // Horizontal stabilizer with crimson tips & gold stripes
    var hStab = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.14, 1.05), matWhite);
    hStab.position.set(0, 0.38, 4.15);
    visual.add(hStab);

    for (var ts = -1; ts <= 1; ts += 2) {
      var stabTip = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.15, 0.98), matRed);
      stabTip.position.set(ts * 1.98, 0.38, 4.18);
      visual.add(stabTip);

      var stabGold = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.158, 1.0), matGoldTrim);
      stabGold.position.set(ts * 1.62, 0.38, 4.16);
      visual.add(stabGold);
    }

    // Animated Elevator
    var elevatorPivot = new THREE.Group();
    elevatorPivot.position.set(0, 0.38, 4.66);
    var elevatorMesh = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.1, 0.42), matRed);
    elevatorMesh.position.z = 0.2;
    elevatorPivot.add(elevatorMesh);
    visual.add(elevatorPivot);

    // ---- Spinning 3-Blade Propeller, Chrome Spinner & Blur Disc ----
    var propGroup = new THREE.Group();
    propGroup.position.set(0, -0.02, -3.76);
    visual.add(propGroup);

    var spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.66, 14), matChrome);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.24;
    propGroup.add(spinner);

    for (var b = 0; b < 3; b++) {
      var bladeHolder = new THREE.Group();
      bladeHolder.rotation.z = (b * Math.PI * 2) / 3;
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.26, 0.045), matDarkMetal);
      blade.position.y = 0.72;
      blade.rotation.y = 0.24;
      bladeHolder.add(blade);

      var bladeTip = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.22, 0.052), matGoldTrim);
      bladeTip.position.y = 1.32;
      bladeTip.rotation.y = 0.24;
      bladeHolder.add(bladeTip);
      propGroup.add(bladeHolder);
    }

    var propDiscMat = new THREE.MeshBasicMaterial({
      map: createPropDiscTexture(),
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var propDisc = new THREE.Mesh(new THREE.CircleGeometry(1.52, 28), propDiscMat);
    propDisc.position.z = -0.05;
    propGroup.add(propDisc);

    // ---- Tricycle Landing Gear with Sculpted Wheel Spats ----
    var gearGroup = new THREE.Group();
    visual.add(gearGroup);

    for (var gSide = -1; gSide <= 1; gSide += 2) {
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.22), matWhite);
      leg.position.set(gSide * 0.92, -0.92, -0.35);
      leg.rotation.z = gSide * 0.44;
      gearGroup.add(leg);

      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12), matTire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(gSide * 1.24, -1.28, -0.35);
      gearGroup.add(wheel);

      var fairing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.92), matRed);
      fairing.position.set(gSide * 1.24, -1.16, -0.32);
      gearGroup.add(fairing);

      var fairingTrim = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.07, 0.88), matGoldTrim);
      fairingTrim.position.set(gSide * 1.24, -1.12, -0.32);
      gearGroup.add(fairingTrim);
    }

    var noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 6), matChrome);
    noseStrut.position.set(0, -0.88, -2.55);
    noseStrut.rotation.x = -0.18;
    gearGroup.add(noseStrut);

    var noseWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10), matTire);
    noseWheel.rotation.z = Math.PI / 2;
    noseWheel.position.set(0, -1.34, -2.62);
    gearGroup.add(noseWheel);

    var noseFairing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.70), matRed);
    noseFairing.position.set(0, -1.22, -2.60);
    gearGroup.add(noseFairing);

    // ---- Soft Ground Blob Shadow (Projected onto Terrain / Runway / Water) ----
    var shadowGeo = new THREE.PlaneGeometry(13.5, 11.5);
    shadowGeo.rotateX(-Math.PI / 2);
    var shadowMat = new THREE.MeshBasicMaterial({
      map: createBlobShadowTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    var groundShadow = new THREE.Mesh(shadowGeo, shadowMat);
    groundShadow.renderOrder = 2;
    scene.add(groundShadow);

    // ---- Wingtip Vapor Trails ----
    var leftTrail = createTrailRibbon(scene, 0.16);
    var rightTrail = createTrailRibbon(scene, 0.16);
    var leftTipLocal = new THREE.Vector3(-5.76, 1.38, 0.22);
    var rightTipLocal = new THREE.Vector3(5.76, 1.38, 0.22);
    var tmpLeft = new THREE.Vector3();
    var tmpRight = new THREE.Vector3();
    var tmpRightAxis = new THREE.Vector3();
    var tmpBackAxis = new THREE.Vector3();
    var trailAccum = 0;

    function setCockpitView(isCockpit) {
      exteriorCanopyGroup.visible = !isCockpit;
      cockpitFrameGroup.visible = isCockpit;
      cabinCore.visible = !isCockpit;
      bellyPan.visible = !isCockpit;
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
      leftTrail.seedCurve(tmpLeft, tmpBackAxis, tmpRightAxis, bankAngle || 0, strength || 0.88);
      rightTrail.seedCurve(tmpRight, tmpBackAxis, tmpRightAxis, bankAngle || 0, strength || 0.88);
    }

    function updateGroundShadow(state, terrain) {
      if (!terrain) return;
      var x = state.position.x;
      var z = state.position.z;
      var groundY;
      if (terrain.isOnRunway(x, z, terrain.VALLEY_RUNWAY, 6, 12)) {
        groundY = terrain.VALLEY_RUNWAY.y + 0.22;
      } else if (terrain.isOnRunway(x, z, terrain.SUMMIT_RUNWAY, 8, 16)) {
        groundY = terrain.SUMMIT_RUNWAY.y + 0.22;
      } else {
        var hT = terrain.getHeightAt(x, z);
        var hR = z > -5260 ? terrain.getRiverElevation(z) + 1.48 : -999;
        groundY = Math.max(hT, hR) + 0.25;
      }

      var agl = Math.max(0, state.position.y - groundY - GEAR_HEIGHT);
      if (agl > 180) {
        groundShadow.visible = false;
        return;
      }

      groundShadow.visible = true;
      groundShadow.position.set(x, groundY, z);
      groundShadow.rotation.y = state.yaw;
      var spread = 1.0 + agl * 0.024;
      groundShadow.scale.set(spread, 1, spread);
      shadowMat.opacity = clamp(0.68 * Math.exp(-agl * 0.017), 0.05, 0.72);
    }

    function updateVisuals(dt, elapsedTime, state, terrain) {
      // Spin propeller based on throttle + airspeed
      var rpmNorm = Math.min(1, 0.24 + state.throttle * 0.76 + (state.speed / 95) * 0.18);
      propGroup.rotation.z += dt * (18 + rpmNorm * 48);
      propDiscMat.opacity = Math.min(0.86, 0.22 + rpmNorm * 0.64);

      // Animate control surfaces smoothly
      var targetAil = (state.rollInput || 0) * 0.42;
      aileronLeft.rotation.x += (targetAil - aileronLeft.rotation.x) * Math.min(1, dt * 14);
      aileronRight.rotation.x += (-targetAil - aileronRight.rotation.x) * Math.min(1, dt * 14);

      var targetElev = (state.pitchInput || 0) * 0.36;
      elevatorPivot.rotation.x += (targetElev - elevatorPivot.rotation.x) * Math.min(1, dt * 14);

      var targetRud = (state.rollInput || 0) * 0.28;
      rudderPivot.rotation.y += (targetRud - rudderPivot.rotation.y) * Math.min(1, dt * 12);

      // Crisp tail strobe flash (stays visible in deterministic shot pose too)
      var strobeOn = Math.sin(elapsedTime * 7.5) > 0.45;
      tailStrobeGroup.visible = strobeOn;

      // Subtle exhaust heat shimmer driven by throttle
      var exOp = state.fuelOut ? 0.0 : clamp(0.18 + state.throttle * 0.42, 0.12, 0.60);
      var exScale = 0.68 + state.throttle * 0.46 + Math.sin(elapsedTime * 28) * 0.08;
      for (var e = 0; e < exhaustSprites.length; e++) {
        exhaustSprites[e].material.opacity = exOp;
        exhaustSprites[e].scale.set(exScale, exScale, 1);
      }

      // Aerodynamic stall buffet & storm turbulence rattle
      var shakeAmt = 0;
      if (state.isStalling) shakeAmt += 0.045;
      if (state.gustActive) shakeAmt += 0.016;
      if (state.inStorm) shakeAmt += 0.010;
      if (shakeAmt > 0) {
        visual.rotation.z = Math.sin(elapsedTime * 43) * shakeAmt;
        visual.rotation.x = Math.cos(elapsedTime * 37) * shakeAmt * 0.65;
      } else {
        visual.rotation.z *= 0.85;
        visual.rotation.x *= 0.85;
      }

      // Project soft ground blob shadow underneath the plane
      updateGroundShadow(state, terrain);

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
        var trailStrength = state.onGround ? 0 : Math.min(1, speedNorm * (0.58 + bankBoost));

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
      updateGroundShadow: updateGroundShadow,
      updateVisuals: updateVisuals
    };
  };
})();
