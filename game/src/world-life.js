/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Living Dusk World (Birds, Balloons, Village, Falls)
   Populates the alpine canyon with animated flapping V-formation bird flocks,
   drifting dusk hot-air balloons with glowing internal burners, two lit
   alpine hamlets ("Jinyun Hamlet" & "Upper Bend") with warm twinkling chalet
   windows, chimney smoke wisps, and an arched stone lantern river bridge,
   twin cascading cliffside waterfalls with rising mist plumes, and twilight
   shooting stars streaking across the indigo zenith. Fully deterministic.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createSoftGlowTex(coreHex, midRgba, outerRgba) {
    var canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(48, 48, 2, 48, 48, 48);
    g.addColorStop(0.0, coreHex || '#fff9e4');
    g.addColorStop(0.32, midRgba || 'rgba(255, 198, 92, 0.85)');
    g.addColorStop(0.68, outerRgba || 'rgba(255, 140, 48, 0.22)');
    g.addColorStop(1.0, 'rgba(255, 120, 32, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createMistPuffTex() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(235, 248, 255, 0.62)');
    g.addColorStop(0.48, 'rgba(205, 232, 248, 0.28)');
    g.addColorStop(1.0, 'rgba(180, 212, 238, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createBalloonStripeTex(colA, colB, colAccent) {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var stripes = 12;
    var sw = 256 / stripes;

    for (var i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colA : colB;
      ctx.fillRect(i * sw, 0, sw + 1, 128);
    }

    // Equatorial decorative zigzag / chevron trim band
    ctx.fillStyle = colAccent;
    ctx.fillRect(0, 50, 256, 18);
    ctx.fillStyle = '#fff5dc';
    ctx.fillRect(0, 47, 256, 4);
    ctx.fillRect(0, 67, 256, 4);

    // Warm internal lantern glow shading near throat
    var throat = ctx.createLinearGradient(0, 72, 0, 128);
    throat.addColorStop(0, 'rgba(255, 210, 110, 0.0)');
    throat.addColorStop(1, 'rgba(255, 198, 92, 0.55)');
    ctx.fillStyle = throat;
    ctx.fillRect(0, 72, 256, 56);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createWaterfallTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 256);

    // Translucent turquoise-white core stream fading softly on sides
    var hGrad = ctx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(180, 232, 255, 0.0)');
    hGrad.addColorStop(0.18, 'rgba(195, 238, 255, 0.55)');
    hGrad.addColorStop(0.50, 'rgba(242, 252, 255, 0.90)');
    hGrad.addColorStop(0.82, 'rgba(195, 238, 255, 0.55)');
    hGrad.addColorStop(1.0, 'rgba(180, 232, 255, 0.0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 128, 256);

    // Vertical cascading whitewater foam ribbons
    var rng = mulberry32(9411);
    for (var i = 0; i < 64; i++) {
      var sx = 16 + rng() * 96;
      var sy = rng() * 256;
      var sw = 2 + rng() * 6;
      var sh = 24 + rng() * 68;
      ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.28 + rng() * 0.48).toFixed(2) + ')';
      ctx.fillRect(sx, sy, sw, sh);
      if (sy + sh > 256) {
        ctx.fillRect(sx, sy - 256, sw, sh);
      }
    }

    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 2.5);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ------------------------------------------------------------------------
  // 1. Animated Flapping V-Formation Bird Flocks
  // ------------------------------------------------------------------------
  function createBirdFlocks(root, terrain) {
    var flocks = [];
    var bodyMat = new THREE.MeshStandardMaterial({
      color: 0x262230,
      emissive: 0x3b2218,
      emissiveIntensity: 0.32,
      roughness: 0.65
    });
    var wingMat = new THREE.MeshStandardMaterial({
      color: 0x3a2f3d,
      emissive: 0x4c2918,
      emissiveIntensity: 0.28,
      roughness: 0.55,
      side: THREE.DoubleSide
    });

    var bodyGeo = new THREE.ConeGeometry(0.32, 2.2, 5);
    bodyGeo.rotateX(-Math.PI / 2);
    var wingGeo = new THREE.BoxGeometry(2.3, 0.08, 0.82);
    wingGeo.translate(1.15, 0, 0);

    // Carefully staged deterministic canyon flocks (including hero cover & valley flocks!)
    var flockSpecs = [
      // Hero Cover flock gliding cleanly across upper-left golden sunset sky ahead of Ring 4
      { cx: -72,  yOff: 158, z: -1960, rx: 34, rz: 28, count: 9, speed: 0.22, phase: 0.4, scale: 2.15 },
      // Hero Valley flock soaring visibly over the golden river bend near Ring 3
      { cx: 18,   yOff: 144, z: -1310, rx: 46, rz: 36, count: 9, speed: 0.20, phase: 1.8, scale: 2.1 },
      // Early Valley Run greeting flock
      { cx: -75,  yOff: 108, z: -720,  rx: 75, rz: 62, count: 7, speed: 0.25, phase: 2.6, scale: 1.55 },
      // Mid-canyon flock near Alpine Hamlet
      { cx: -115, yOff: 118, z: -1580, rx: 58, rz: 48, count: 7, speed: 0.24, phase: 4.1, scale: 1.65 },
      // Leg 3 Summit Approach golden cloud-break flock
      { cx: 45,   yOff: 165, z: -4250, rx: 85, rz: 70, count: 9, speed: 0.21, phase: 0.9, scale: 1.6 },
      // High Summit overlook flock
      { cx: -40,  yOff: 145, z: -5350, rx: 90, rz: 74, count: 7, speed: 0.19, phase: 3.3, scale: 1.55 }
    ];

    for (var f = 0; f < flockSpecs.length; f++) {
      var sp = flockSpecs[f];
      var baseX = terrain.getCanyonCenterX(sp.z) + sp.cx;
      var baseY = terrain.getCanyonFloorElevation(sp.z) + sp.yOff;

      var flockGroup = new THREE.Group();
      flockGroup.position.set(baseX, baseY, sp.z);
      root.add(flockGroup);

      var birds = [];
      for (var b = 0; b < sp.count; b++) {
        var bird = new THREE.Group();
        var rank = Math.ceil(b / 2);
        var side = b === 0 ? 0 : b % 2 === 1 ? -1 : 1;

        bird.position.set(
          side * rank * 5.2,
          (rank % 2 === 0 ? 0.8 : -0.6) * rank * 0.5,
          rank * 4.4
        );
        bird.scale.setScalar(sp.scale * (b === 0 ? 1.12 : 0.92 + (b % 3) * 0.08));

        var body = new THREE.Mesh(bodyGeo, bodyMat);
        bird.add(body);

        var leftWing = new THREE.Group();
        var lwMesh = new THREE.Mesh(wingGeo, wingMat);
        lwMesh.scale.x = -1;
        leftWing.add(lwMesh);
        bird.add(leftWing);

        var rightWing = new THREE.Group();
        var rwMesh = new THREE.Mesh(wingGeo, wingMat);
        rightWing.add(rwMesh);
        bird.add(rightWing);

        flockGroup.add(bird);
        birds.push({
          root: bird,
          leftWing: leftWing,
          rightWing: rightWing,
          flapPhase: b * 0.55 + f * 1.1
        });
      }

      flocks.push({
        group: flockGroup,
        centerX: baseX,
        centerY: baseY,
        centerZ: sp.z,
        rx: sp.rx,
        rz: sp.rz,
        speed: sp.speed,
        phase: sp.phase,
        birds: birds
      });
    }

    return flocks;
  }

  // ------------------------------------------------------------------------
  // 2. Drifting Dusk Hot-Air Balloons with Warm Glowing Burners
  // ------------------------------------------------------------------------
  function createHotAirBalloons(root, terrain, warmGlowTex) {
    var balloons = [];

    // Sculpted lathe profile for a realistic teardrop hot-air balloon envelope
    var lathePts = [
      new THREE.Vector2(0.0, 14.5),
      new THREE.Vector2(4.2, 13.8),
      new THREE.Vector2(7.6, 11.4),
      new THREE.Vector2(9.2, 7.6),
      new THREE.Vector2(8.6, 3.6),
      new THREE.Vector2(6.1, -0.5),
      new THREE.Vector2(3.6, -4.0),
      new THREE.Vector2(2.3, -5.8)
    ];
    var envGeo = new THREE.LatheGeometry(lathePts, 18);
    var basketGeo = new THREE.BoxGeometry(2.8, 2.3, 2.8);
    var basketMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.9 });
    var ropeMat = new THREE.MeshBasicMaterial({ color: 0x3b2c24 });

    var palettes = [
      ['#d62839', '#fff1d0', '#f7b801'], // Crimson, cream & gold
      ['#26547c', '#ffd166', '#ef476f'], // Indigo, amber & coral
      ['#ef6c35', '#fff4e0', '#2ec4b6'], // Sunset tangerine, ivory & turquoise
      ['#8338ec', '#ffbe0b', '#ff5d8f'], // Twilight violet, marigold & rose
      ['#1b8a6b', '#ffe8b6', '#e63946']  // Alpine emerald, cream & scarlet
    ];

    // Strategically placed so 2-3 balloons frame Valley Panorama & 2 glow in Cover dusk vista!
    var specs = [
      // Valley panorama foreground/midground heroes
      { z: -1240, xOff: -125, altOff: 122, scale: 1.18, pal: 0, phase: 0.2 },
      { z: -1520, xOff: 145,  altOff: 148, scale: 1.24, pal: 1, phase: 1.6 },
      { z: -1760, xOff: -165, altOff: 138, scale: 1.08, pal: 2, phase: 2.9 },
      // Cover shot scenic dusk framing (flanking left & right beyond Ring 4, clear of center)
      { z: -2060, xOff: -185, altOff: 162, scale: 1.25, pal: 0, phase: 0.7 },
      { z: -2220, xOff: 195,  altOff: 158, scale: 1.22, pal: 2, phase: 2.1 },
      // Early valley climb & high summit approach
      { z: -720,  xOff: 155,  altOff: 126, scale: 1.12, pal: 4, phase: 3.8 },
      { z: -4120, xOff: -150, altOff: 185, scale: 1.22, pal: 1, phase: 1.1 },
      { z: -4780, xOff: 158,  altOff: 192, scale: 1.26, pal: 3, phase: 4.5 },
      { z: -5380, xOff: -165, altOff: 178, scale: 1.20, pal: 0, phase: 5.2 }
    ];

    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i];
      var pal = palettes[sp.pal % palettes.length];
      var tex = createBalloonStripeTex(pal[0], pal[1], pal[2]);

      var bx = terrain.getCanyonCenterX(sp.z) + sp.xOff;
      var by = terrain.getCanyonFloorElevation(sp.z) + sp.altOff;

      var bGroup = new THREE.Group();
      bGroup.position.set(bx, by, sp.z);
      bGroup.scale.setScalar(sp.scale);

      var envMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0x4f2408,
        emissiveIntensity: 0.42,
        roughness: 0.56,
        metalness: 0.05
      });
      var envelope = new THREE.Mesh(envGeo, envMat);
      bGroup.add(envelope);

      var basket = new THREE.Mesh(basketGeo, basketMat);
      basket.position.y = -9.6;
      bGroup.add(basket);

      // Four corner suspension ropes
      for (var c = 0; c < 4; c++) {
        var sx = c < 2 ? -1.1 : 1.1;
        var sz = c % 2 === 0 ? -1.1 : 1.1;
        var rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.8, 4), ropeMat);
        rope.position.set(sx * 0.85, -7.2, sz * 0.85);
        bGroup.add(rope);
      }

      // Warm glowing internal burner lantern sprite
      var burnerMat = new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffc864,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var burner = new THREE.Sprite(burnerMat);
      burner.position.y = -5.6;
      burner.scale.set(14.5, 14.5, 1);
      bGroup.add(burner);

      root.add(bGroup);
      balloons.push({
        group: bGroup,
        baseX: bx,
        baseY: by,
        baseZ: sp.z,
        phase: sp.phase,
        burner: burner,
        envMat: envMat
      });
    }

    return balloons;
  }

  // ------------------------------------------------------------------------
  // 3. Lit Alpine Hamlets ("Jinyun Hamlet" + "Upper Bend") & River Bridge
  // ------------------------------------------------------------------------
  function createAlpineVillage(root, terrain, warmGlowTex, mistTex) {
    var villageGroup = new THREE.Group();
    root.add(villageGroup);

    var wallMats = [
      new THREE.MeshStandardMaterial({ color: 0xdfd3bf, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0xc9b498, roughness: 0.90 }),
      new THREE.MeshStandardMaterial({ color: 0x8f6042, roughness: 0.86 })
    ];
    var roofMats = [
      new THREE.MeshStandardMaterial({ color: 0x5c2c28, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0x2e3b4c, roughness: 0.84 }),
      new THREE.MeshStandardMaterial({ color: 0x733a28, roughness: 0.80 })
    ];
    var winMat = new THREE.MeshBasicMaterial({ color: 0xffd778 });
    var woodMat = new THREE.MeshStandardMaterial({ color: 0x5b3b24, roughness: 0.92 });
    var stoneMat = new THREE.MeshStandardMaterial({ color: 0x67636e, roughness: 0.94 });

    var windowHalos = [];
    var smokeWisps = [];

    function placeChalet(x, z, rotY, scale, styleIdx, hasChimney) {
      var groundY = terrain.getHeightAt(x, z);
      var chalet = new THREE.Group();
      chalet.position.set(x, groundY - 0.5, z);
      chalet.rotation.y = rotY;
      chalet.scale.setScalar(scale);

      var w = 10.5;
      var h = 5.4;
      var d = 13.5;

      // Stone foundation plinth so chalets sit firmly even on sloped benches
      var plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 4.5, d + 1.2), stoneMat);
      plinth.position.y = -1.2;
      chalet.add(plinth);

      var body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[styleIdx % wallMats.length]);
      body.position.y = h * 0.5 + 0.5;
      chalet.add(body);

      // Pitched gable roof
      var roof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 5.2, 4), roofMats[styleIdx % roofMats.length]);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(0.95, 1.0, 1.22);
      roof.position.y = h + 2.8;
      chalet.add(roof);

      // Glowing amber windows on all 4 facades so lights twinkle from every flight angle
      var winFront = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.8), winMat);
      winFront.position.set(0, 3.4, d * 0.5 + 0.08);
      chalet.add(winFront);

      var winBack = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.8), winMat);
      winBack.rotation.y = Math.PI;
      winBack.position.set(0, 3.4, -d * 0.5 - 0.08);
      chalet.add(winBack);

      for (var s = -1; s <= 1; s += 2) {
        var winSide = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), winMat);
        winSide.rotation.y = s * (Math.PI / 2);
        winSide.position.set(s * (w * 0.5 + 0.08), 3.4, 0);
        chalet.add(winSide);
      }

      // Warm golden window glow halo sprite (makes hamlet lights sparkle vividly from the sky!)
      var hMat = new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffc862,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var halo = new THREE.Sprite(hMat);
      halo.position.set(0, 4.2, 0);
      halo.scale.set(22, 22, 1);
      chalet.add(halo);
      windowHalos.push({ mat: hMat, phase: x * 0.13 + z * 0.07 });

      if (hasChimney) {
        var chim = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.6, 1.4), stoneMat);
        chim.position.set(2.4, h + 3.6, -2.2);
        chalet.add(chim);

        for (var p = 0; p < 3; p++) {
          var sMat = new THREE.SpriteMaterial({
            map: mistTex,
            color: 0xf4dfd4,
            transparent: true,
            opacity: 0.28,
            depthWrite: false
          });
          var puff = new THREE.Sprite(sMat);
          puff.position.set(2.4, h + 6.5 + p * 4.5, -2.2);
          puff.scale.set(5 + p * 3, 5 + p * 3, 1);
          chalet.add(puff);
          smokeWisps.push({ sprite: puff, baseY: h + 5.8, idx: p, phase: x * 0.2 + p * 2.1 });
        }
      }

      villageGroup.add(chalet);
    }

    // Hamlet 1: "Jinyun Hamlet" on the sunlit river bench at z = -1500..-1680 (visible in Valley & Cover!)
    var rng = mulberry32(314159);
    var benchZ = -1600;
    var riverAtBench = terrain.getRiverCenterX(benchZ);

    var hamletOffsets = [
      { dx: -68, dz: -52, sc: 1.15 }, { dx: -95, dz: -32, sc: 1.05 },
      { dx: -124, dz: -12, sc: 0.98 }, { dx: -76, dz: -6, sc: 1.25 },
      { dx: -108, dz: 22, sc: 1.02 }, { dx: -64, dz: 34, sc: 1.12 },
      { dx: -92, dz: 58, sc: 0.96 }, { dx: -128, dz: 48, sc: 0.92 },
      { dx: -72, dz: 78, sc: 1.08 }, { dx: -112, dz: -66, sc: 1.00 },
      // East bank companion lodge & dock cottages
      { dx: 66, dz: -18, sc: 1.12 }, { dx: 88, dz: 14, sc: 1.00 },
      { dx: 72, dz: 48, sc: 1.06 }
    ];

    for (var i = 0; i < hamletOffsets.length; i++) {
      var o = hamletOffsets[i];
      var hz = benchZ + o.dz;
      var hx = terrain.getRiverCenterX(hz) + o.dx;
      placeChalet(hx, hz, (rng() - 0.5) * 0.9, o.sc, i, i % 3 === 0);
    }

    // Hamlet 2: "Upper Bend Lantern Village" around z = -2050..-2200 (twinkles warmly ahead in Cover shot!)
    var upperOffsets = [
      { dx: -66, dz: -45, sc: 1.08 }, { dx: -94, dz: -12, sc: 1.02 },
      { dx: -70, dz: 24, sc: 1.15 }, { dx: 64, dz: -24, sc: 1.10 },
      { dx: 84, dz: 18, sc: 1.00 }, { dx: 68, dz: 56, sc: 1.04 }
    ];
    for (var u = 0; u < upperOffsets.length; u++) {
      var uo = upperOffsets[u];
      var uz = -2090 + uo.dz;
      var ux = terrain.getRiverCenterX(uz) + uo.dx;
      placeChalet(ux, uz, (rng() - 0.5) * 0.8, uo.sc, u + 2, u % 2 === 0);
    }

    // Arched Stone & Timber Lantern Bridge spanning the river at Jinyun Hamlet (z = -1590)
    var bridgeZ = -1590;
    var bridgeX = terrain.getRiverCenterX(bridgeZ);
    var bridgeY = terrain.getRiverElevation(bridgeZ) + 7.2;
    var bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(bridgeX, bridgeY, bridgeZ);

    var spanW = 104;
    var deck = new THREE.Mesh(new THREE.BoxGeometry(spanW, 2.2, 11.5), woodMat);
    bridgeGroup.add(deck);

    // Three stone masonry piers descending into river
    for (var p = -1; p <= 1; p++) {
      var pier = new THREE.Mesh(new THREE.BoxGeometry(6.5, 16, 13), stoneMat);
      pier.position.set(p * 34, -8.5, 0);
      bridgeGroup.add(pier);
    }

    // Side parapet rails & 8 glowing warm amber bridge lanterns
    for (var side = -1; side <= 1; side += 2) {
      var rail = new THREE.Mesh(new THREE.BoxGeometry(spanW, 1.4, 1.0), stoneMat);
      rail.position.set(0, 1.6, side * 5.2);
      bridgeGroup.add(rail);

      for (var l = -3; l <= 3; l += 2) {
        var lx = l * 13;
        var post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 4.4, 6), woodMat);
        post.position.set(lx, 3.6, side * 5.2);
        bridgeGroup.add(post);

        var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 6), winMat);
        bulb.position.set(lx, 5.9, side * 5.2);
        bridgeGroup.add(bulb);

        var lHaloMat = new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xffcf70,
          transparent: true,
          opacity: 0.90,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        var lHalo = new THREE.Sprite(lHaloMat);
        lHalo.position.set(lx, 6.0, side * 5.2);
        lHalo.scale.set(13, 13, 1);
        bridgeGroup.add(lHalo);
        windowHalos.push({ mat: lHaloMat, phase: lx * 0.25 + side });
      }
    }

    // Wooden lakeside pier & moored lantern boat downstream of bridge
    var pierZ = -1535;
    var pierX = riverAtBench - 40;
    var pierY = terrain.getRiverElevation(pierZ) + 2.6;
    var pierDeck = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 5.5), woodMat);
    pierDeck.position.set(pierX, pierY, pierZ);
    villageGroup.add(pierDeck);

    var boatHull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 8.2), woodMat);
    boatHull.position.set(pierX + 14, pierY - 0.8, pierZ + 2);
    boatHull.rotation.y = 0.25;
    villageGroup.add(boatHull);

    var boatLantern = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffd878,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    boatLantern.position.set(pierX + 14.5, pierY + 1.4, pierZ - 1);
    boatLantern.scale.set(11, 11, 1);
    villageGroup.add(boatLantern);

    villageGroup.add(bridgeGroup);

    return { windowHalos: windowHalos, smokeWisps: smokeWisps };
  }

  // ------------------------------------------------------------------------
  // 4. Cascading Cliffside Waterfalls & Rising Mist Plumes
  // ------------------------------------------------------------------------
  function createWaterfalls(root, terrain, mistTex) {
    var falls = [];
    var fallTex = createWaterfallTexture();

    // Two dramatic canyon cliff waterfalls grounded directly along the actual rock slope!
    var specs = [
      { z: -1460, side: 1, dist: 195, width: 28 },
      { z: -2060, side: 1, dist: 190, width: 26 }
    ];

    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i];
      var riverX = terrain.getRiverCenterX(sp.z);
      var riverY = terrain.getRiverElevation(sp.z) + 1.5;
      var topX = riverX + sp.side * sp.dist;
      var botX = riverX + sp.side * 34;

      var fGroup = new THREE.Group();
      root.add(fGroup);

      // Terrain-hugging cascade ribbon tumbling down the steep rocky canyon face into the river
      var segs = 18;
      var positions = [];
      var uvs = [];
      var indices = [];

      for (var s = 0; s <= segs; s++) {
        var t = s / segs;
        var xPos = lerp(topX, botX, t);
        var surfY = terrain.getHeightAt(xPos, sp.z);
        var yPos = Math.max(riverY + 0.3, surfY + 1.6);
        var halfW = sp.width * (0.28 + t * 0.36);

        positions.push(xPos, yPos, sp.z - halfW);
        positions.push(xPos, yPos, sp.z + halfW);
        uvs.push(0, t * 3.0);
        uvs.push(1, t * 3.0);

        if (s < segs) {
          var r = s * 2;
          indices.push(r, r + 1, r + 2, r + 1, r + 3, r + 2);
        }
      }

      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      var texClone = fallTex.clone();
      texClone.needsUpdate = true;
      var mat = new THREE.MeshBasicMaterial({
        map: texClone,
        color: 0xdff6ff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false
      });

      var mesh = new THREE.Mesh(geo, mat);
      fGroup.add(mesh);

      // Soft feathered plunge-pool frothy splash pad (organic mist tex, zero hard ring edge)
      var foamRing = new THREE.Mesh(
        new THREE.PlaneGeometry(34, 34),
        new THREE.MeshBasicMaterial({
          map: mistTex,
          color: 0xe6f8ff,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      foamRing.rotation.x = -Math.PI / 2;
      foamRing.position.set(botX, riverY + 0.45, sp.z);
      fGroup.add(foamRing);

      // Billowing mist sprites rising from plunge base
      var mistSprites = [];
      for (var m = 0; m < 6; m++) {
        var mMat = new THREE.SpriteMaterial({
          map: mistTex,
          color: 0xe6f4ff,
          transparent: true,
          opacity: 0.40,
          depthWrite: false
        });
        var mSp = new THREE.Sprite(mMat);
        var mx = botX + (m - 2.5) * 5;
        var my = riverY + 8 + (m % 3) * 11;
        var mz = sp.z + Math.sin(m * 1.9) * 11;
        mSp.position.set(mx, my, mz);
        var sc = 24 + (m % 3) * 10;
        mSp.scale.set(sc, sc * 0.8, 1);
        fGroup.add(mSp);
        mistSprites.push({
          sprite: mSp,
          baseX: mx,
          baseY: riverY + 5,
          baseZ: mz,
          phase: m * 0.9 + i * 2.1,
          scale: sc
        });
      }

      falls.push({
        tex: texClone,
        foamRing: foamRing,
        mistSprites: mistSprites
      });
    }

    return falls;
  }

  // ------------------------------------------------------------------------
  // 5. Twilight Shooting Stars in Upper Sky
  // ------------------------------------------------------------------------
  function createShootingStars(root) {
    var stars = [];
    for (var i = 0; i < 2; i++) {
      var pts = new Float32Array(6);
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      var mat = new THREE.LineBasicMaterial({
        color: i === 0 ? 0xfff5d6 : 0xb8f4ff,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      });
      var line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      root.add(line);

      stars.push({
        line: line,
        geo: geo,
        mat: mat,
        period: i === 0 ? 11.0 : 17.0,
        offset: i === 0 ? 3.2 : 8.5,
        azim: i === 0 ? -0.34 : 0.28,
        elev: i === 0 ? 0.36 : 0.44
      });
    }
    return stars;
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createWorldLife(scene, terrain)
  // ------------------------------------------------------------------------
  SS.createWorldLife = function (scene, terrain) {
    var root = new THREE.Group();
    scene.add(root);

    var warmGlowTex = createSoftGlowTex(
      '#fffbe6',
      'rgba(255, 206, 98, 0.88)',
      'rgba(255, 138, 42, 0.24)'
    );
    var mistTex = createMistPuffTex();

    var flocks = createBirdFlocks(root, terrain);
    var balloons = createHotAirBalloons(root, terrain, warmGlowTex);
    var village = createAlpineVillage(root, terrain, warmGlowTex, mistTex);
    var waterfalls = createWaterfalls(root, terrain, mistTex);
    var shootingStars = createShootingStars(root);

    function update(dt, elapsedTime, cameraPos, stormMix) {
      var stormFade = 1 - clamp(stormMix || 0, 0, 0.85);

      // 1. Animate V-Formation Bird Flocks
      for (var f = 0; f < flocks.length; f++) {
        var fl = flocks[f];
        var ang = elapsedTime * fl.speed + fl.phase;
        var nextAng = ang + 0.06;
        var x = fl.centerX + Math.cos(ang) * fl.rx;
        var z = fl.centerZ + Math.sin(ang) * fl.rz;
        var y = fl.centerY + Math.sin(ang * 2.0) * 6.5;

        var nx = fl.centerX + Math.cos(nextAng) * fl.rx;
        var nz = fl.centerZ + Math.sin(nextAng) * fl.rz;
        fl.group.position.set(x, y, z);
        fl.group.rotation.y = Math.atan2(-(nx - x), -(nz - z));

        for (var b = 0; b < fl.birds.length; b++) {
          var bird = fl.birds[b];
          var flap = Math.sin(elapsedTime * 7.8 + bird.flapPhase) * 0.56;
          bird.leftWing.rotation.z = -flap;
          bird.rightWing.rotation.z = flap;
        }
      }

      // 2. Animate Hot-Air Balloons (gentle bob, yaw sway & burner flame pulse)
      for (var i = 0; i < balloons.length; i++) {
        var bl = balloons[i];
        bl.group.position.y = bl.baseY + Math.sin(elapsedTime * 0.55 + bl.phase) * 5.8;
        bl.group.position.x = bl.baseX + Math.cos(elapsedTime * 0.25 + bl.phase) * 9.0;
        bl.group.rotation.y = Math.sin(elapsedTime * 0.2 + bl.phase) * 0.5;
        var flame = 0.72 + 0.28 * Math.pow(Math.sin(elapsedTime * 2.3 + bl.phase) * 0.5 + 0.5, 2);
        bl.burner.material.opacity = flame * 0.92;
        bl.burner.scale.setScalar(12.5 + flame * 4.5);
        bl.envMat.emissiveIntensity = 0.30 + flame * 0.32;
      }

      // 3. Twinkle Alpine Village Windows & Rise Chimney Smoke
      for (var w = 0; w < village.windowHalos.length; w++) {
        var wh = village.windowHalos[w];
        wh.mat.opacity = 0.68 + Math.sin(elapsedTime * 2.6 + wh.phase) * 0.16;
      }
      for (var sw = 0; sw < village.smokeWisps.length; sw++) {
        var wisp = village.smokeWisps[sw];
        var cycle = ((elapsedTime * 0.22 + wisp.idx * 0.33 + wisp.phase * 0.1) % 1 + 1) % 1;
        wisp.sprite.position.y = wisp.baseY + cycle * 15;
        wisp.sprite.position.x = 2.4 + Math.sin(cycle * 3.0 + wisp.phase) * 2.4;
        var sSc = 4.2 + cycle * 7.5;
        wisp.sprite.scale.set(sSc, sSc, 1);
        wisp.sprite.material.opacity = Math.sin(cycle * Math.PI) * 0.28;
      }

      // 4. Cascade Waterfalls & Rising Mist Plumes
      for (var wf = 0; wf < waterfalls.length; wf++) {
        var fall = waterfalls[wf];
        fall.tex.offset.y += dt * 1.45;
        var ringPulse = 0.94 + Math.sin(elapsedTime * 3.8 + wf) * 0.12;
        fall.foamRing.scale.set(ringPulse, ringPulse, 1);

        for (var m = 0; m < fall.mistSprites.length; m++) {
          var ms = fall.mistSprites[m];
          var mf = ((elapsedTime * 0.26 + ms.phase * 0.18) % 1 + 1) % 1;
          ms.sprite.position.y = ms.baseY + mf * 34;
          ms.sprite.position.x = ms.baseX + Math.sin(elapsedTime * 0.9 + ms.phase) * 4;
          var mSc = ms.scale * (0.75 + mf * 0.65);
          ms.sprite.scale.set(mSc, mSc * 0.8, 1);
          ms.sprite.material.opacity = Math.sin(mf * Math.PI) * 0.44;
        }
      }

      // 5. Twilight Shooting Stars (arcing gracefully across the indigo zenith)
      if (cameraPos) {
        for (var ss = 0; ss < shootingStars.length; ss++) {
          var st = shootingStars[ss];
          var cyc = ((elapsedTime + st.offset) % st.period) / st.period;
          if (cyc < 0.14 && stormFade > 0.25) {
            var prog = cyc / 0.14;
            var dist = 5400;
            var a0 = st.azim + prog * 0.22;
            var e0 = st.elev - prog * 0.10;
            var a1 = a0 - 0.055;
            var e1 = e0 + 0.025;

            var pos = st.geo.attributes.position.array;
            pos[0] = cameraPos.x + Math.sin(a0) * Math.cos(e0) * dist;
            pos[1] = cameraPos.y + Math.sin(e0) * dist;
            pos[2] = cameraPos.z - Math.cos(a0) * Math.cos(e0) * dist;

            pos[3] = cameraPos.x + Math.sin(a1) * Math.cos(e1) * dist;
            pos[4] = cameraPos.y + Math.sin(e1) * dist;
            pos[5] = cameraPos.z - Math.cos(a1) * Math.cos(e1) * dist;

            st.geo.attributes.position.needsUpdate = true;
            st.mat.opacity = Math.sin(prog * Math.PI) * 0.85 * stormFade;
            st.line.visible = true;
          } else {
            st.line.visible = false;
          }
        }
      }
    }

    return {
      root: root,
      flocks: flocks,
      balloons: balloons,
      waterfalls: waterfalls,
      update: update
    };
  };
})();
