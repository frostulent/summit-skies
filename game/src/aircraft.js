/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Sculpted Bush-Aerobatic Aircraft, Trails & Shadow
   Reads liveries from SS.MANIFEST.LIVERIES and builds a sculpted high-wing
   aerobatic aircraft with LatheGeometry engine cowling and parabolic spinner,
   tapered swept airfoil-beveled wings and upturned winglets, beveled swept
   empennage, wrap-around canopy, lowered matte-dark cockpit cowling,
   teardrop wheel spats, curved length-clipped wingtip vapor ribbons, and a
   projected ground blob shadow.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util ? SS.util.clamp : function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  var AIRCRAFT_LIVERIES = (SS.MANIFEST && SS.MANIFEST.LIVERIES) || [];

  var LIVERY_BY_ID = {};
  for (var li = 0; li < AIRCRAFT_LIVERIES.length; li++) {
    LIVERY_BY_ID[AIRCRAFT_LIVERIES[li].id] = AIRCRAFT_LIVERIES[li];
  }
  SS.AIRCRAFT_LIVERIES = AIRCRAFT_LIVERIES;

  var GEAR_HEIGHT = 1.62;
  var TRAIL_POINTS = 36;

  // ------------------------------------------------------------------------
  // Procedural Textures (Prop Blur, Nav Glows, Feathered Vapor, Blob Shadow)
  // ------------------------------------------------------------------------
  function createPropDiscTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var cx = 128, cy = 128;
    ctx.clearRect(0, 0, 256, 256);

    var rad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 124);
    rad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    rad.addColorStop(0.18, 'rgba(230, 238, 248, 0.14)');
    rad.addColorStop(0.80, 'rgba(235, 242, 255, 0.24)');
    rad.addColorStop(0.92, 'rgba(255, 212, 88, 0.56)');
    rad.addColorStop(1.0, 'rgba(255, 212, 88, 0.0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    for (var b = 0; b < 3; b++) {
      var baseAng = (b * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 120, baseAng - 0.26, baseAng + 0.26);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 248, 235, 0.22)';
      ctx.fill();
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

  function createVaporTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    var ctx = canvas.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    g.addColorStop(0.32, 'rgba(255, 255, 255, 0.52)');
    g.addColorStop(0.50, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.68, 'rgba(255, 255, 255, 0.52)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 32);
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
  // Sculpted Lofted Wing / Stabilizer Geometry Builder (Tapered Airfoil)
  // ------------------------------------------------------------------------
  function createTaperedAirfoilGeo(xStart, xEnd, rootLeadZ, rootTrailZ, tipLeadZ, tipTrailZ, rootThick, tipThick) {
    // 8-point rounded-nose airfoil cross-section normalized [0..1] along chord
    var profile = [
      [0.00,  0.00],  // Leading edge nose
      [0.10,  0.42],  // Upper front curve
      [0.32,  0.56],  // Upper max camber
      [0.68,  0.34],  // Upper aft slope
      [1.00,  0.00],  // Trailing edge
      [0.66, -0.22],  // Lower aft slope
      [0.28, -0.34],  // Lower camber
      [0.08, -0.28]   // Lower front curve
    ];
    var ringN = profile.length;
    var positions = [];
    var indices = [];

    function pushStation(xPos, leadZ, trailZ, thick) {
      var chord = trailZ - leadZ;
      for (var p = 0; p < ringN; p++) {
        var z = leadZ + profile[p][0] * chord;
        var y = profile[p][1] * thick;
        positions.push(xPos, y, z);
      }
    }

    pushStation(xStart, rootLeadZ, rootTrailZ, rootThick);
    pushStation(xEnd, tipLeadZ, tipTrailZ, tipThick);

    // Connect airfoil skin quads between root and tip
    var flip = xEnd < xStart;
    for (var i = 0; i < ringN; i++) {
      var ni = (i + 1) % ringN;
      var a = i, b = ni, c = ringN + i, d = ringN + ni;
      if (flip) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }

    // End caps (root & tip)
    var rootCenterIdx = ringN * 2;
    positions.push(xStart, 0, (rootLeadZ + rootTrailZ) * 0.5);
    var tipCenterIdx = rootCenterIdx + 1;
    positions.push(xEnd, 0, (tipLeadZ + tipTrailZ) * 0.5);

    for (var k = 0; k < ringN; k++) {
      var nk = (k + 1) % ringN;
      if (flip) {
        indices.push(rootCenterIdx, k, nk);
        indices.push(tipCenterIdx, ringN + nk, ringN + k);
      } else {
        indices.push(rootCenterIdx, nk, k);
        indices.push(tipCenterIdx, ringN + k, ringN + nk);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // ------------------------------------------------------------------------
  // Feathered, Curved, Length-Clipped Wingtip Vapor Ribbon Helper
  // ------------------------------------------------------------------------
  function createTrailRibbon(scene, halfWidth, vaporTex) {
    var numPts = TRAIL_POINTS;
    var positions = new Float32Array(numPts * 2 * 3);
    var uvs = new Float32Array(numPts * 2 * 2);
    var colors = new Float32Array(numPts * 2 * 3);
    var indices = [];

    for (var i = 0; i < numPts; i++) {
      var v = i / (numPts - 1);
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;
      if (i < numPts - 1) {
        var a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    var mat = new THREE.MeshBasicMaterial({
      map: vaporTex,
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
      history.push({ pos: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0), strength: 0 });
    }

    var headColor = new THREE.Color(0xfff4df);
    var midColor = new THREE.Color(0xa6f0ff);
    var tmpColor = new THREE.Color();

    function rebuildGeometry() {
      var posArr = geo.attributes.position.array;
      var colArr = geo.attributes.color.array;

      for (var i = 0; i < numPts; i++) {
        var h = history[i];
        var frac = i / (numPts - 1);
        var ageFade = 1 - frac;
        var headEase = i < 2 ? (i + 0.35) / 2.35 : 1.0;
        var w = halfWidth * (0.35 + 0.65 * ageFade) * (0.45 + 0.55 * h.strength) * headEase;
        var intensity = Math.pow(ageFade, 2.5) * h.strength;

        var idx = i * 6;
        posArr[idx] = h.pos.x - h.side.x * w;
        posArr[idx + 1] = h.pos.y - h.side.y * w;
        posArr[idx + 2] = h.pos.z - h.side.z * w;
        posArr[idx + 3] = h.pos.x + h.side.x * w;
        posArr[idx + 4] = h.pos.y + h.side.y * w;
        posArr[idx + 5] = h.pos.z + h.side.z * w;

        tmpColor.copy(headColor).lerp(midColor, frac);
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
        history[i].strength = history[i - 1].strength * 0.92;
      }
      history[0].pos.copy(worldPos);
      history[0].side.copy(sideVec).normalize();
      history[0].strength = strength;
      rebuildGeometry();
    }

    // Seed a short, genuinely curved wingtip arc clipped well ahead of camera near-plane
    function seedCurve(tipPos, backDir, rightDir, bankAngle, strength, maxLength) {
      var totalLen = clamp(maxLength || 14.5, 6.0, 24.0);
      var ds = totalLen / (numPts - 1);
      var turnRate = clamp(bankAngle || 0, -0.8, 0.8) * 0.082;
      var curPos = tipPos.clone();
      var curBack = backDir.clone().normalize();
      var curRight = rightDir.clone().normalize();
      var upAxis = new THREE.Vector3(0, 1, 0);

      for (var i = 0; i < numPts; i++) {
        var frac = i / (numPts - 1);
        history[i].pos.copy(curPos);
        history[i].side.copy(curRight);
        history[i].strength = (strength || 0.72) * Math.pow(1 - frac, 1.85);
        curBack.applyAxisAngle(upAxis, turnRate * ds).normalize();
        curRight.applyAxisAngle(upAxis, turnRate * ds).normalize();
        curPos.addScaledVector(curBack, ds);
        curPos.y -= ds * (0.03 + frac * 0.05);
      }
      history[numPts - 1].strength = 0;
      rebuildGeometry();
    }

    return { mesh: mesh, reset: reset, pushPoint: pushPoint, seedCurve: seedCurve };
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createAircraft(scene)
  // ------------------------------------------------------------------------
  SS.createAircraft = function (scene) {
    var root = new THREE.Group();
    scene.add(root);

    var visual = new THREE.Group();
    root.add(visual);

    var heroRimLight = new THREE.PointLight(0xffb656, 1.55, 28, 1.35);
    heroRimLight.position.set(-4.8, 4.6, -5.2);
    visual.add(heroRimLight);

    var heroTopFill = new THREE.PointLight(0xffdca0, 0.58, 22, 1.5);
    heroTopFill.position.set(3.2, 5.5, 4.0);
    visual.add(heroTopFill);

    var matWhite = new THREE.MeshStandardMaterial({ color: 0xfdf8ef, roughness: 0.22, metalness: 0.16 });
    var matRed = new THREE.MeshStandardMaterial({ color: 0xdc1e30, emissive: 0x45060c, emissiveIntensity: 0.40, roughness: 0.18, metalness: 0.28 });
    var matNavy = new THREE.MeshStandardMaterial({ color: 0x162542, roughness: 0.28, metalness: 0.32 });
    var matGoldTrim = new THREE.MeshStandardMaterial({ color: 0xf7c24b, emissive: 0x543406, emissiveIntensity: 0.25, roughness: 0.22, metalness: 0.72 });
    var matChrome = new THREE.MeshStandardMaterial({ color: 0xdce4f0, roughness: 0.16, metalness: 0.88 });
    var matDarkMetal = new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.42, metalness: 0.70 });
    var matAntiGlare = new THREE.MeshStandardMaterial({ color: 0x181f2c, roughness: 0.90, metalness: 0.14 });
    var matTire = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.92, metalness: 0.05 });
    var matCanopy = new THREE.MeshStandardMaterial({
      color: 0x142c46, emissive: 0x143554, emissiveIntensity: 0.42,
      roughness: 0.06, metalness: 0.84, transparent: true, opacity: 0.84
    });

    // ---- 1. Sculpted Lathe Fuselage + Smooth Cowling (Exterior Group) ----
    var exteriorFuselageGroup = new THREE.Group();
    visual.add(exteriorFuselageGroup);

    // Continuous smooth fuselage hull from nose firewall (z = -1.9) to tapered tailcone (z = +4.8)
    var fusProfile = [
      new THREE.Vector2(0.01,  4.86), // Tail tip
      new THREE.Vector2(0.18,  4.75),
      new THREE.Vector2(0.32,  3.80),
      new THREE.Vector2(0.52,  2.45),
      new THREE.Vector2(0.74,  1.05),
      new THREE.Vector2(0.84, -0.35), // Cabin widest section
      new THREE.Vector2(0.80, -1.65), // Firewall
      new THREE.Vector2(0.76, -1.92)
    ];
    var fusLatheGeo = new THREE.LatheGeometry(fusProfile, 18);
    fusLatheGeo.rotateX(Math.PI / 2); // Align Lathe +Y along +Z (tail)
    fusLatheGeo.scale(0.92, 0.86, 1.0);
    var fusHull = new THREE.Mesh(fusLatheGeo, matWhite);
    fusHull.position.set(0, 0.04, 0);
    exteriorFuselageGroup.add(fusHull);

    // Curved crimson belly pan & sleek fuselage racing cheatline
    var bellyGeo = new THREE.CylinderGeometry(0.42, 0.56, 3.2, 12);
    bellyGeo.rotateX(Math.PI / 2);
    bellyGeo.scale(1.18, 0.42, 1.0);
    var bellyPan = new THREE.Mesh(bellyGeo, matRed);
    bellyPan.position.set(0, -0.52, -0.45);
    exteriorFuselageGroup.add(bellyPan);

    // Sleek tapered fuselage livery stripe bands along both flanks
    for (var s = -1; s <= 1; s += 2) {
      var cheatRed = new THREE.Mesh(
        createTaperedAirfoilGeo(s * 0.72, s * 0.76, -1.78, 3.95, -1.78, 3.95, 0.22, 0.16),
        matRed
      );
      cheatRed.position.set(0, -0.02, 0);
      exteriorFuselageGroup.add(cheatRed);

      var cheatGold = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 5.5, 8), matGoldTrim);
      cheatGold.rotation.x = Math.PI / 2;
      cheatGold.position.set(s * 0.72, 0.11, 0.95);
      exteriorFuselageGroup.add(cheatGold);
    }

    // Smooth Lathe Engine Cowling (firewall z=-1.88 to intake nose z=-3.76)
    var cowlBackPts = [
      new THREE.Vector2(0.76, -1.86),
      new THREE.Vector2(0.74, -2.25),
      new THREE.Vector2(0.66, -2.75),
      new THREE.Vector2(0.58, -3.02)
    ];
    var cowlBackGeo = new THREE.LatheGeometry(cowlBackPts, 18);
    cowlBackGeo.rotateX(Math.PI / 2);
    cowlBackGeo.scale(0.94, 0.88, 1.0);
    var noseBack = new THREE.Mesh(cowlBackGeo, matWhite);
    noseBack.position.set(0, 0.02, 0);
    exteriorFuselageGroup.add(noseBack);

    var cowlFrontPts = [
      new THREE.Vector2(0.59, -3.00),
      new THREE.Vector2(0.52, -3.38),
      new THREE.Vector2(0.41, -3.68),
      new THREE.Vector2(0.34, -3.76)
    ];
    var cowlFrontGeo = new THREE.LatheGeometry(cowlFrontPts, 18);
    cowlFrontGeo.rotateX(Math.PI / 2);
    cowlFrontGeo.scale(0.94, 0.88, 1.0);
    var noseFront = new THREE.Mesh(cowlFrontGeo, matRed);
    noseFront.position.set(0, 0.02, 0);
    exteriorFuselageGroup.add(noseFront);

    var cowlRing = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.042, 10, 20), matChrome);
    cowlRing.position.set(0, 0.02, -3.72);
    exteriorFuselageGroup.add(cowlRing);

    // Subtle contoured matte-dark anti-glare strip along top of exterior cowling
    var glareStrip = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.78, 10), matAntiGlare);
    glareStrip.rotation.x = Math.PI / 2;
    glareStrip.scale.set(1.3, 0.34, 1.0);
    glareStrip.position.set(0, 0.56, -2.62);
    exteriorFuselageGroup.add(glareStrip);

    // Chin scoop, landing headlight & twin exhaust pipes
    var chinScoop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.72, 10), matDarkMetal);
    chinScoop.rotation.x = Math.PI / 2;
    chinScoop.scale.set(1.2, 0.7, 1.0);
    chinScoop.position.set(0, -0.50, -2.96);
    exteriorFuselageGroup.add(chinScoop);

    var warmGlowTex = createGlowTexture('#fffbe8', 'rgba(255, 214, 120, 0.88)', 'rgba(255, 152, 64, 0.22)');
    var redGlowTex = createGlowTexture('#ffd8de', 'rgba(255, 58, 76, 0.92)', 'rgba(255, 36, 56, 0.24)');
    var greenGlowTex = createGlowTexture('#d8ffe8', 'rgba(64, 255, 148, 0.92)', 'rgba(42, 230, 124, 0.24)');
    var whiteGlowTex = createGlowTexture('#ffffff', 'rgba(220, 245, 255, 0.92)', 'rgba(160, 220, 255, 0.22)');
    var exhaustTex = createGlowTexture('#ffe2b4', 'rgba(255, 156, 82, 0.40)', 'rgba(180, 140, 130, 0.08)');

    var landingLamp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: warmGlowTex, transparent: true, opacity: 0.76, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    landingLamp.position.set(0, -0.46, -3.40);
    landingLamp.scale.set(1.35, 1.35, 1);
    exteriorFuselageGroup.add(landingLamp);

    var exhaustSprites = [];
    for (var ex = -1; ex <= 1; ex += 2) {
      var pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.55, 8), matChrome);
      pipe.rotation.x = Math.PI / 2 - 0.18;
      pipe.position.set(ex * 0.44, -0.44, -2.42);
      exteriorFuselageGroup.add(pipe);

      var exSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: exhaustTex, transparent: true, opacity: 0.40, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      exSprite.position.set(ex * 0.46, -0.48, -1.85);
      exSprite.scale.set(0.80, 0.80, 1);
      exteriorFuselageGroup.add(exSprite);
      exhaustSprites.push(exSprite);
    }

    // ---- 2. Sculpted Teardrop Glass Canopy (Exterior) ----
    var exteriorCanopyGroup = new THREE.Group();
    visual.add(exteriorCanopyGroup);

    var canopyDomeGeo = new THREE.SphereGeometry(0.74, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    canopyDomeGeo.scale(0.92, 0.86, 2.35);
    var canopyDome = new THREE.Mesh(canopyDomeGeo, matCanopy);
    canopyDome.position.set(0, 0.34, -0.58);
    exteriorCanopyGroup.add(canopyDome);

    var centerMullion = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.92, 6), matDarkMetal);
    centerMullion.position.set(0, 0.68, -1.68);
    centerMullion.rotation.x = 0.66;
    exteriorCanopyGroup.add(centerMullion);

    // ---- 3. Interior Cockpit Frame + Lowered Matte-Dark Anti-Glare Cowling ----
    var cockpitFrameGroup = new THREE.Group();
    cockpitFrameGroup.visible = false;
    visual.add(cockpitFrameGroup);

    var pillarMat = new THREE.MeshStandardMaterial({ color: 0x0e1420, roughness: 0.88, metalness: 0.18 });
    var trimMetalMat = new THREE.MeshStandardMaterial({ color: 0x26344a, roughness: 0.54, metalness: 0.45 });

    // Lowered matte-charcoal anti-glare cowling lip (wide & flat above riveted dashboard)
    var lowCowlPts = [
      new THREE.Vector2(0.76, -1.65),
      new THREE.Vector2(0.70, -2.35),
      new THREE.Vector2(0.56, -3.15),
      new THREE.Vector2(0.38, -3.72)
    ];
    var lowCowlGeo = new THREE.LatheGeometry(lowCowlPts, 16);
    lowCowlGeo.rotateX(Math.PI / 2);
    lowCowlGeo.scale(1.42, 0.34, 1.0);
    var lowCowlMesh = new THREE.Mesh(lowCowlGeo, matAntiGlare);
    lowCowlMesh.position.set(0, 0.14, 0);
    cockpitFrameGroup.add(lowCowlMesh);

    var cowlCrease = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.85), trimMetalMat);
    cowlCrease.position.set(0, 0.38, -2.62);
    cowlCrease.rotation.x = 0.07;
    cockpitFrameGroup.add(cowlCrease);

    for (var pSide = -1; pSide <= 1; pSide += 2) {
      var aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.068, 1.98, 0.085), pillarMat);
      aPillar.position.set(pSide * 1.02, 0.92, -1.64);
      aPillar.rotation.x = 0.36;
      aPillar.rotation.z = pSide * 0.18;
      cockpitFrameGroup.add(aPillar);

      var pTrim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.90, 0.03), trimMetalMat);
      pTrim.position.set(pSide * 0.98, 0.92, -1.60);
      pTrim.rotation.x = 0.36;
      pTrim.rotation.z = pSide * 0.18;
      cockpitFrameGroup.add(pTrim);

      var sideSill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.65), pillarMat);
      sideSill.position.set(pSide * 1.16, 0.28, -1.30);
      cockpitFrameGroup.add(sideSill);
    }

    var topArch = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.075, 0.14), pillarMat);
    topArch.position.set(0, 1.68, -1.28);
    cockpitFrameGroup.add(topArch);

    // ---- 4. Tapered Swept High Wings with Airfoil Profile & Beveled Winglets ----
    var wingGroup = new THREE.Group();
    wingGroup.position.set(0, 0.92, -0.45);
    visual.add(wingGroup);

    var wingCenter = new THREE.Mesh(
      createTaperedAirfoilGeo(-1.05, 1.05, -0.96, 0.94, -0.96, 0.94, 0.25, 0.25),
      matWhite
    );
    wingGroup.add(wingCenter);

    var centerAccent = new THREE.Mesh(
      createTaperedAirfoilGeo(-0.18, 0.18, -0.97, 0.95, -0.97, 0.95, 0.262, 0.262),
      matRed
    );
    wingGroup.add(centerAccent);

    // Swept beveled winglet shape (reused port & starboard)
    var wingletShape = new THREE.Shape();
    wingletShape.moveTo(-0.46, 0.0);
    wingletShape.lineTo(0.48, 0.0);
    wingletShape.lineTo(0.56, 0.62);
    wingletShape.lineTo(0.06, 0.66);
    wingletShape.closePath();
    var wingletGeo = new THREE.ExtrudeGeometry(wingletShape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2
    });
    wingletGeo.center();
    wingletGeo.rotateY(Math.PI / 2);

    var aileronLeft = null, aileronRight = null, flapLeft = null, flapRight = null;

    for (var wSide = -1; wSide <= 1; wSide += 2) {
      var halfWing = new THREE.Group();
      halfWing.rotation.z = wSide * 0.048; // Dihedral
      wingGroup.add(halfWing);

      // Main tapered swept airfoil inner panel: x = 1.02 -> 4.15, chord tapers 1.90m -> 1.26m
      var innerWing = new THREE.Mesh(
        createTaperedAirfoilGeo(wSide * 1.02, wSide * 4.15, -0.96, 0.94, -0.58, 0.68, 0.24, 0.155),
        matWhite
      );
      halfWing.add(innerWing);

      // Contoured racing bands hugging the tapered wing surface
      var navyBand = new THREE.Mesh(
        createTaperedAirfoilGeo(wSide * 3.38, wSide * 3.64, -0.68, 0.75, -0.64, 0.72, 0.188, 0.178),
        matNavy
      );
      halfWing.add(navyBand);

      var goldBand = new THREE.Mesh(
        createTaperedAirfoilGeo(wSide * 3.64, wSide * 3.80, -0.64, 0.72, -0.62, 0.70, 0.180, 0.174),
        matGoldTrim
      );
      halfWing.add(goldBand);

      // Tapered swept crimson outer wingtip: x = 4.15 -> 5.74, chord tapers 1.26m -> 0.88m
      var outerTip = new THREE.Mesh(
        createTaperedAirfoilGeo(wSide * 4.15, wSide * 5.74, -0.58, 0.68, -0.34, 0.54, 0.156, 0.105),
        matRed
      );
      halfWing.add(outerTip);

      // Sculpted beveled upturned winglet
      var winglet = new THREE.Mesh(wingletGeo, matRed);
      winglet.position.set(wSide * 5.78, 0.28, 0.12);
      winglet.rotation.z = -wSide * 0.24;
      halfWing.add(winglet);

      var wingletTip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.56), matGoldTrim);
      wingletTip.position.set(wSide * 5.84, 0.54, 0.22);
      wingletTip.rotation.z = -wSide * 0.24;
      halfWing.add(wingletTip);

      // Tapered aileron aligned with trailing edge
      var ailPivot = new THREE.Group();
      ailPivot.position.set(wSide * 3.85, -0.01, 0.72);
      ailPivot.rotation.y = wSide * 0.08;
      var ailMesh = new THREE.Mesh(
        createTaperedAirfoilGeo(-0.98, 0.98, 0.0, 0.30, 0.0, 0.26, 0.075, 0.065),
        matWhite
      );
      ailPivot.add(ailMesh);
      halfWing.add(ailPivot);
      if (wSide < 0) aileronLeft = ailPivot; else aileronRight = ailPivot;

      // Inboard landing / airbrake flaps
      var flapPivot = new THREE.Group();
      flapPivot.position.set(wSide * 1.92, -0.02, 0.86);
      flapPivot.rotation.y = wSide * 0.08;
      var flapMesh = new THREE.Mesh(
        createTaperedAirfoilGeo(-0.78, 0.78, 0.0, 0.34, 0.0, 0.32, 0.08, 0.075),
        matRed
      );
      flapPivot.add(flapMesh);
      halfWing.add(flapPivot);
      if (wSide < 0) flapLeft = flapPivot; else flapRight = flapPivot;

      // Streamlined wing support strut
      var strut = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 2.76, 8), matDarkMetal);
      strut.position.set(wSide * 1.85, -0.66, -0.05);
      strut.rotation.z = wSide * -1.04;
      wingGroup.add(strut);

      // Wingtip nav light + additive glow halo
      var navPos = new THREE.Vector3(wSide * 5.82, 0.05, -0.26);
      var navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 8, 6),
        new THREE.MeshBasicMaterial({ color: wSide < 0 ? 0xff4254 : 0x3eff96 })
      );
      navLight.position.copy(navPos);
      halfWing.add(navLight);

      var navHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: wSide < 0 ? redGlowTex : greenGlowTex,
          transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      navHalo.position.copy(navPos);
      navHalo.scale.set(1.35, 1.35, 1);
      halfWing.add(navHalo);
    }

    // ---- 5. Swept Beveled Vertical Tail Fin, Rudder & Tapered Stabilizer ----
    var finShape = new THREE.Shape();
    finShape.moveTo(0.0, 0.0);    // Root leading fillet
    finShape.lineTo(2.05, 0.0);   // Root trailing hinge
    finShape.lineTo(1.92, 1.98);  // Top trailing corner
    finShape.lineTo(1.24, 2.04);  // Rounded swept top leading
    finShape.lineTo(0.68, 0.72);  // Leading edge curve
    finShape.closePath();

    var finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.038,
      bevelSize: 0.035,
      bevelSegments: 2
    });
    finGeo.translate(0, 0, -0.055);
    finGeo.rotateY(-Math.PI / 2); // Shape +X maps to +Z (aft)

    var vFin = new THREE.Mesh(finGeo, matRed);
    vFin.position.set(0, 0.16, 2.74);
    visual.add(vFin);

    // Fin white + gold swept livery stripes
    var finWhiteBand = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.22, 0.86), matWhite);
    finWhiteBand.position.set(0, 1.56, 4.18);
    visual.add(finWhiteBand);

    var finGoldBand = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.075, 0.90), matGoldTrim);
    finGoldBand.position.set(0, 1.40, 4.16);
    visual.add(finGoldBand);

    // Tapered beveled animated rudder
    var rudShape = new THREE.Shape();
    rudShape.moveTo(0.0, 0.0);
    rudShape.lineTo(0.56, 0.12);
    rudShape.lineTo(0.46, 1.82);
    rudShape.lineTo(0.0, 1.90);
    rudShape.closePath();
    var rudGeo = new THREE.ExtrudeGeometry(rudShape, {
      depth: 0.08, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 2
    });
    rudGeo.translate(0, 0, -0.04);
    rudGeo.rotateY(-Math.PI / 2);
    var rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 0.24, 4.74);
    rudderPivot.add(new THREE.Mesh(rudGeo, matRed));
    visual.add(rudderPivot);

    // Tail strobe
    var tailStrobeGroup = new THREE.Group();
    tailStrobeGroup.position.set(0, 2.24, 4.46);
    tailStrobeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })));
    var tailStrobeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: whiteGlowTex, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    tailStrobeHalo.scale.set(0.82, 0.82, 1);
    tailStrobeGroup.add(tailStrobeHalo);
    visual.add(tailStrobeGroup);

    // Tapered swept horizontal stabilizer (both halves)
    for (var ts = -1; ts <= 1; ts += 2) {
      var hStabHalf = new THREE.Mesh(
        createTaperedAirfoilGeo(0, ts * 1.62, 3.66, 4.66, 3.92, 4.62, 0.14, 0.09),
        matWhite
      );
      hStabHalf.position.y = 0.36;
      visual.add(hStabHalf);

      var stabGold = new THREE.Mesh(
        createTaperedAirfoilGeo(ts * 1.54, ts * 1.64, 3.90, 4.62, 3.93, 4.61, 0.105, 0.10),
        matGoldTrim
      );
      stabGold.position.y = 0.36;
      visual.add(stabGold);

      var stabTip = new THREE.Mesh(
        createTaperedAirfoilGeo(ts * 1.62, ts * 2.24, 3.92, 4.62, 4.08, 4.58, 0.095, 0.068),
        matRed
      );
      stabTip.position.y = 0.36;
      visual.add(stabTip);
    }

    // Tapered animated elevator
    var elevatorPivot = new THREE.Group();
    elevatorPivot.position.set(0, 0.36, 4.63);
    elevatorPivot.add(new THREE.Mesh(
      createTaperedAirfoilGeo(-1.95, 1.95, 0.0, 0.36, 0.0, 0.36, 0.085, 0.085),
      matRed
    ));
    visual.add(elevatorPivot);

    // ---- 6. Sculpted Parabolic Chrome Spinner, 3-Blade Prop & Blur Disc ----
    var propGroup = new THREE.Group();
    propGroup.position.set(0, 0.02, -3.76);
    visual.add(propGroup);

    var spinPts = [
      new THREE.Vector2(0.35, 0.0),
      new THREE.Vector2(0.32, -0.18),
      new THREE.Vector2(0.24, -0.38),
      new THREE.Vector2(0.12, -0.56),
      new THREE.Vector2(0.01, -0.66)
    ];
    var spinGeo = new THREE.LatheGeometry(spinPts, 16);
    spinGeo.rotateX(Math.PI / 2);
    propGroup.add(new THREE.Mesh(spinGeo, matChrome));

    var propBladeMat = new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.35, metalness: 0.72, transparent: true, opacity: 0.85 });
    var propTipMat = new THREE.MeshStandardMaterial({ color: 0xf7c24b, emissive: 0x543406, emissiveIntensity: 0.25, roughness: 0.24, metalness: 0.68, transparent: true, opacity: 0.85 });

    for (var b = 0; b < 3; b++) {
      var bladeHolder = new THREE.Group();
      bladeHolder.rotation.z = (b * Math.PI * 2) / 3;
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.18, 0.03), propBladeMat);
      blade.position.y = 0.66;
      blade.rotation.y = 0.24;
      bladeHolder.add(blade);
      var bladeTip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.18, 0.036), propTipMat);
      bladeTip.position.y = 1.24;
      bladeTip.rotation.y = 0.24;
      bladeHolder.add(bladeTip);
      propGroup.add(bladeHolder);
    }

    var propDiscMat = new THREE.MeshBasicMaterial({
      map: createPropDiscTexture(), transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false
    });
    var propDisc = new THREE.Mesh(new THREE.CircleGeometry(1.52, 32), propDiscMat);
    propDisc.position.z = -0.05;
    propGroup.add(propDisc);

    // Tailcone smoke emitter nozzle
    var smokeNozzleLocal = new THREE.Vector3(0, -0.14, 4.78);
    var smokeNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.44, 8), matChrome);
    smokeNozzle.rotation.x = Math.PI / 2;
    smokeNozzle.position.copy(smokeNozzleLocal);
    visual.add(smokeNozzle);

    // ---- 7. Tricycle Landing Gear with Sculpted Teardrop Wheel Spats ----
    var gearGroup = new THREE.Group();
    visual.add(gearGroup);

    var spatPts = [
      new THREE.Vector2(0.01, -0.52),
      new THREE.Vector2(0.16, -0.34),
      new THREE.Vector2(0.20, -0.06),
      new THREE.Vector2(0.16,  0.26),
      new THREE.Vector2(0.08,  0.50),
      new THREE.Vector2(0.01,  0.60)
    ];
    var spatGeo = new THREE.LatheGeometry(spatPts, 12);
    spatGeo.rotateX(Math.PI / 2);
    spatGeo.scale(0.82, 1.05, 1.0);

    for (var gSide = -1; gSide <= 1; gSide += 2) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.18, 8), matWhite);
      leg.position.set(gSide * 0.90, -0.92, -0.35);
      leg.rotation.z = gSide * 0.44;
      gearGroup.add(leg);

      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.20, 12), matTire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(gSide * 1.22, -1.30, -0.35);
      gearGroup.add(wheel);

      var spat = new THREE.Mesh(spatGeo, matRed);
      spat.position.set(gSide * 1.22, -1.16, -0.34);
      gearGroup.add(spat);
    }

    var noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.94, 8), matChrome);
    noseStrut.position.set(0, -0.88, -2.55);
    noseStrut.rotation.x = -0.18;
    gearGroup.add(noseStrut);

    var noseWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 10), matTire);
    noseWheel.rotation.z = Math.PI / 2;
    noseWheel.position.set(0, -1.34, -2.62);
    gearGroup.add(noseWheel);

    var noseSpat = new THREE.Mesh(spatGeo, matRed);
    noseSpat.scale.setScalar(0.82);
    noseSpat.position.set(0, -1.22, -2.60);
    gearGroup.add(noseSpat);

    // ---- 8. Projected Soft Ground Blob Shadow ----
    var shadowGeo = new THREE.PlaneGeometry(13.5, 11.5);
    shadowGeo.rotateX(-Math.PI / 2);
    var shadowMat = new THREE.MeshBasicMaterial({ map: createBlobShadowTexture(), transparent: true, opacity: 0.55, depthWrite: false });
    var groundShadow = new THREE.Mesh(shadowGeo, shadowMat);
    groundShadow.renderOrder = 2;
    scene.add(groundShadow);

    // ---- 9. Wingtip Vapor Trails (Feathered & Length-Clipped) ----
    var vaporTex = createVaporTexture();
    var leftTrail = createTrailRibbon(scene, 0.085, vaporTex);
    var rightTrail = createTrailRibbon(scene, 0.085, vaporTex);
    var leftTipLocal = new THREE.Vector3(-5.80, 1.28, 0.34);
    var rightTipLocal = new THREE.Vector3(5.80, 1.28, 0.34);
    var tmpLeft = new THREE.Vector3();
    var tmpRight = new THREE.Vector3();
    var tmpRightAxis = new THREE.Vector3();
    var tmpBackAxis = new THREE.Vector3();
    var trailAccum = 0;

    function setCockpitView(isCockpit) {
      exteriorCanopyGroup.visible = !isCockpit;
      exteriorFuselageGroup.visible = !isCockpit;
      cockpitFrameGroup.visible = isCockpit;
      wingGroup.visible = !isCockpit;
      gearGroup.visible = !isCockpit;
    }

    function resetTrails() {
      root.updateMatrixWorld(true);
      tmpLeft.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
      tmpRight.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
      leftTrail.reset(tmpLeft);
      rightTrail.reset(tmpRight);
      trailAccum = 0;
    }

    function seedTrails(bankAngle, strength, maxLength) {
      root.updateMatrixWorld(true);
      tmpLeft.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
      tmpRight.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
      tmpRightAxis.set(1, 0, 0).applyQuaternion(root.quaternion).normalize();
      tmpBackAxis.set(0, 0, 1).applyQuaternion(root.quaternion).normalize();
      leftTrail.seedCurve(tmpLeft, tmpBackAxis, tmpRightAxis, bankAngle || 0, strength || 0.72, maxLength);
      rightTrail.seedCurve(tmpRight, tmpBackAxis, tmpRightAxis, bankAngle || 0, strength || 0.72, maxLength);
    }

    function updateGroundShadow(state, terrain) {
      if (!terrain) return;
      var x = state.position.x, z = state.position.z, groundY;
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
      if (agl > 180) { groundShadow.visible = false; return; }
      groundShadow.visible = true;
      groundShadow.position.set(x, groundY, z);
      groundShadow.rotation.y = state.yaw;
      var spread = 1.0 + agl * 0.024;
      groundShadow.scale.set(spread, 1, spread);
      shadowMat.opacity = clamp(0.68 * Math.exp(-agl * 0.017), 0.05, 0.72);
    }

    function updateVisuals(dt, elapsedTime, state, terrain) {
      var rpmNorm = Math.min(1, 0.20 + (state.fuelOut ? 0 : state.throttle * 0.78) + (state.speed / 95) * 0.20);
      propGroup.rotation.z += dt * (16 + rpmNorm * 52);
      propDiscMat.opacity = Math.min(0.76, 0.14 + rpmNorm * 0.62);
      var solidBladeAlpha = clamp(1.05 - rpmNorm * 0.94, 0.08, 0.92);
      propBladeMat.opacity = solidBladeAlpha;
      propTipMat.opacity = solidBladeAlpha;

      var targetAil = (state.rollInput || 0) * 0.42;
      aileronLeft.rotation.x += (targetAil - aileronLeft.rotation.x) * Math.min(1, dt * 14);
      aileronRight.rotation.x += (-targetAil - aileronRight.rotation.x) * Math.min(1, dt * 14);

      var targetFlap = state.flapsDeployed ? -0.48 : 0.0;
      if (flapLeft && flapRight) {
        flapLeft.rotation.x += (targetFlap - flapLeft.rotation.x) * Math.min(1, dt * 7);
        flapRight.rotation.x += (targetFlap - flapRight.rotation.x) * Math.min(1, dt * 7);
      }

      elevatorPivot.rotation.x += ((state.pitchInput || 0) * 0.36 - elevatorPivot.rotation.x) * Math.min(1, dt * 14);
      rudderPivot.rotation.y += ((state.rollInput || 0) * 0.28 - rudderPivot.rotation.y) * Math.min(1, dt * 12);
      tailStrobeGroup.visible = Math.sin(elapsedTime * 7.5) > 0.45;

      var exOp = state.fuelOut ? 0.0 : clamp(0.18 + state.throttle * 0.40, 0.12, 0.56);
      var exScale = 0.68 + state.throttle * 0.44 + Math.sin(elapsedTime * 28) * 0.08;
      for (var e = 0; e < exhaustSprites.length; e++) {
        exhaustSprites[e].material.opacity = exOp;
        exhaustSprites[e].scale.set(exScale, exScale, 1);
      }

      var shakeAmt = (state.isStalling ? 0.045 : 0) + (state.gustActive ? 0.016 : 0) + (state.inStorm ? 0.010 : 0);
      if (shakeAmt > 0) {
        visual.rotation.z = Math.sin(elapsedTime * 43) * shakeAmt;
        visual.rotation.x = Math.cos(elapsedTime * 37) * shakeAmt * 0.65;
      } else {
        visual.rotation.z *= 0.85;
        visual.rotation.x *= 0.85;
      }

      updateGroundShadow(state, terrain);

      trailAccum += dt;
      if (trailAccum >= 0.025) {
        trailAccum = 0;
        root.updateMatrixWorld(true);
        tmpLeft.copy(leftTipLocal).applyMatrix4(root.matrixWorld);
        tmpRight.copy(rightTipLocal).applyMatrix4(root.matrixWorld);
        tmpRightAxis.set(1, 0, 0).applyQuaternion(root.quaternion).normalize();
        var speedNorm = clamp((state.speed - 28) / 36, 0, 1);
        var bankBoost = Math.min(0.45, Math.abs(state.roll) * 0.42);
        var trailStrength = state.onGround ? 0 : Math.min(1, speedNorm * (0.55 + bankBoost));
        leftTrail.pushPoint(tmpLeft, tmpRightAxis, trailStrength);
        rightTrail.pushPoint(tmpRight, tmpRightAxis, trailStrength);
      }
    }

    var activeLivery = LIVERY_BY_ID.scarlet || AIRCRAFT_LIVERIES[0];

    function setLivery(liveryId) {
      var liv = LIVERY_BY_ID[liveryId] || LIVERY_BY_ID.scarlet || AIRCRAFT_LIVERIES[0];
      activeLivery = liv;
      matWhite.color.setHex(liv.bodyHex);
      matRed.color.setHex(liv.accentHex);
      matRed.emissive.setHex(liv.accentEmissive);
      matNavy.color.setHex(liv.secondaryHex);
      matGoldTrim.color.setHex(liv.trimHex);
      matGoldTrim.emissive.setHex(liv.trimEmissive);
      propTipMat.color.setHex(liv.trimHex);
      propTipMat.emissive.setHex(liv.trimEmissive);
      return activeLivery;
    }

    function cycleLivery(delta) {
      var idx = 0;
      for (var i = 0; i < AIRCRAFT_LIVERIES.length; i++) {
        if (AIRCRAFT_LIVERIES[i].id === activeLivery.id) { idx = i; break; }
      }
      return setLivery(AIRCRAFT_LIVERIES[(idx + (delta || 1) + AIRCRAFT_LIVERIES.length) % AIRCRAFT_LIVERIES.length].id);
    }

    function getSmokeNozzleWorldPos(outVec) {
      root.updateMatrixWorld(true);
      return outVec.copy(smokeNozzleLocal).applyMatrix4(root.matrixWorld);
    }

    return {
      root: root,
      visual: visual,
      GEAR_HEIGHT: GEAR_HEIGHT,
      LIVERIES: AIRCRAFT_LIVERIES,
      setLivery: setLivery,
      cycleLivery: cycleLivery,
      getLivery: function () { return activeLivery; },
      setCockpitView: setCockpitView,
      resetTrails: resetTrails,
      seedTrails: seedTrails,
      getSmokeNozzleWorldPos: getSmokeNozzleWorldPos,
      updateGroundShadow: updateGroundShadow,
      updateVisuals: updateVisuals
    };
  };
})();
