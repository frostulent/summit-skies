/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Living Dusk World (Birds, Balloons, Village, Falls)
   Populates the canyon with 6 flapping V-formation bird flocks, 9 hot-air
   balloons with glowing burners, 2 lit alpine hamlets (19 chalets with warm
   windows & chimney smoke) and an arched stone lantern river bridge, 2
   cascading cliffside waterfalls with mist plumes, and zenith shooting stars.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util.clamp, lerp = SS.util.lerp, mulberry32 = SS.util.mulberry32, radialTex = SS.util.radialTex;

  function createBalloonStripeTex(colA, colB, colAccent) {
    var c = document.createElement('canvas'); c.width = 256; c.height = 128;
    var ctx = c.getContext('2d'), sw = 256 / 12;
    for (var i = 0; i < 12; i++) { ctx.fillStyle = i % 2 === 0 ? colA : colB; ctx.fillRect(i * sw, 0, sw + 1, 128); }
    ctx.fillStyle = colAccent; ctx.fillRect(0, 50, 256, 18);
    ctx.fillStyle = '#fff5dc'; ctx.fillRect(0, 47, 256, 4); ctx.fillRect(0, 67, 256, 4);
    var throat = ctx.createLinearGradient(0, 72, 0, 128);
    throat.addColorStop(0, 'rgba(255,210,110,0)'); throat.addColorStop(1, 'rgba(255,198,92,0.55)');
    ctx.fillStyle = throat; ctx.fillRect(0, 72, 256, 56);
    var tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; return tex;
  }

  function createWaterfallTexture() {
    var c = document.createElement('canvas'); c.width = 128; c.height = 256;
    var ctx = c.getContext('2d'), hGrad = ctx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(180,232,255,0)'); hGrad.addColorStop(0.18, 'rgba(195,238,255,0.55)');
    hGrad.addColorStop(0.50, 'rgba(242,252,255,0.90)'); hGrad.addColorStop(0.82, 'rgba(195,238,255,0.55)');
    hGrad.addColorStop(1.0, 'rgba(180,232,255,0)');
    ctx.fillStyle = hGrad; ctx.fillRect(0, 0, 128, 256);
    var rng = mulberry32(9411);
    for (var i = 0; i < 64; i++) {
      var sx = 16 + rng() * 96, sy = rng() * 256, sw = 2 + rng() * 6, sh = 24 + rng() * 68;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.28 + rng() * 0.48).toFixed(2) + ')';
      ctx.fillRect(sx, sy, sw, sh);
      if (sy + sh > 256) ctx.fillRect(sx, sy - 256, sw, sh);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 2.5); tex.encoding = THREE.sRGBEncoding; return tex;
  }

  // 1. Animated Flapping V-Formation Bird Flocks
  function createBirdFlocks(root, terrain) {
    var flocks = [];
    var bodyMat = new THREE.MeshStandardMaterial({ color: 0x262230, emissive: 0x3b2218, emissiveIntensity: 0.32, roughness: 0.65 });
    var wingMat = new THREE.MeshStandardMaterial({ color: 0x3a2f3d, emissive: 0x4c2918, emissiveIntensity: 0.28, roughness: 0.55, side: THREE.DoubleSide });
    var bodyGeo = new THREE.ConeGeometry(0.32, 2.2, 5); bodyGeo.rotateX(-Math.PI / 2);
    var wingGeo = new THREE.BoxGeometry(2.3, 0.08, 0.82); wingGeo.translate(1.15, 0, 0);

    var specs = [
      { cx: -72,  yOff: 158, z: -1960, rx: 34, rz: 28, count: 9, speed: 0.22, phase: 0.4, scale: 2.15 },
      { cx: 18,   yOff: 144, z: -1310, rx: 46, rz: 36, count: 9, speed: 0.20, phase: 1.8, scale: 2.10 },
      { cx: -75,  yOff: 108, z: -720,  rx: 75, rz: 62, count: 7, speed: 0.25, phase: 2.6, scale: 1.55 },
      { cx: -115, yOff: 118, z: -1580, rx: 58, rz: 48, count: 7, speed: 0.24, phase: 4.1, scale: 1.65 },
      { cx: 45,   yOff: 165, z: -4250, rx: 85, rz: 70, count: 9, speed: 0.21, phase: 0.9, scale: 1.60 },
      { cx: -40,  yOff: 145, z: -5350, rx: 90, rz: 74, count: 7, speed: 0.19, phase: 3.3, scale: 1.55 }
    ];

    for (var f = 0; f < specs.length; f++) {
      var sp = specs[f], bx = terrain.getCanyonCenterX(sp.z) + sp.cx, by = terrain.getCanyonFloorElevation(sp.z) + sp.yOff;
      var fg = new THREE.Group(); fg.position.set(bx, by, sp.z); root.add(fg);
      var birds = [];
      for (var b = 0; b < sp.count; b++) {
        var bird = new THREE.Group(), rank = Math.ceil(b / 2), side = b === 0 ? 0 : b % 2 === 1 ? -1 : 1;
        bird.position.set(side * rank * 5.2, (rank % 2 === 0 ? 0.8 : -0.6) * rank * 0.5, rank * 4.4);
        bird.scale.setScalar(sp.scale * (b === 0 ? 1.12 : 0.92 + (b % 3) * 0.08));
        bird.add(new THREE.Mesh(bodyGeo, bodyMat));
        var lw = new THREE.Group(), lwm = new THREE.Mesh(wingGeo, wingMat); lwm.scale.x = -1; lw.add(lwm); bird.add(lw);
        var rw = new THREE.Group(); rw.add(new THREE.Mesh(wingGeo, wingMat)); bird.add(rw);
        fg.add(bird);
        birds.push({ leftWing: lw, rightWing: rw, flapPhase: b * 0.55 + f * 1.1 });
      }
      flocks.push({ group: fg, centerX: bx, centerY: by, centerZ: sp.z, rx: sp.rx, rz: sp.rz, speed: sp.speed, phase: sp.phase, birds: birds });
    }
    return flocks;
  }

  // 2. Drifting Dusk Hot-Air Balloons with Glowing Burners
  function createHotAirBalloons(root, terrain, warmGlowTex) {
    var balloons = [];
    var lathePts = [
      new THREE.Vector2(0, 14.5), new THREE.Vector2(4.2, 13.8), new THREE.Vector2(7.6, 11.4), new THREE.Vector2(9.2, 7.6),
      new THREE.Vector2(8.6, 3.6), new THREE.Vector2(6.1, -0.5), new THREE.Vector2(3.6, -4.0), new THREE.Vector2(2.3, -5.8)
    ];
    var envGeo = new THREE.LatheGeometry(lathePts, 18), basketGeo = new THREE.BoxGeometry(2.8, 2.3, 2.8);
    var basketMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.9 }), ropeMat = new THREE.MeshBasicMaterial({ color: 0x3b2c24 });
    var ropeGeo = new THREE.CylinderGeometry(0.05, 0.05, 3.8, 4);
    var palettes = [
      ['#d62839', '#fff1d0', '#f7b801'], ['#26547c', '#ffd166', '#ef476f'],
      ['#ef6c35', '#fff4e0', '#2ec4b6'], ['#8338ec', '#ffbe0b', '#ff5d8f'], ['#1b8a6b', '#ffe8b6', '#e63946']
    ];
    var specs = [
      { z: -1240, xOff: -125, alt: 122, sc: 1.18, pal: 0, ph: 0.2 }, { z: -1520, xOff: 145,  alt: 148, sc: 1.24, pal: 1, ph: 1.6 },
      { z: -1760, xOff: -165, alt: 138, sc: 1.08, pal: 2, ph: 2.9 }, { z: -2060, xOff: -185, alt: 162, sc: 1.25, pal: 0, ph: 0.7 },
      { z: -2220, xOff: 195,  alt: 158, sc: 1.22, pal: 2, ph: 2.1 }, { z: -720,  xOff: 155,  alt: 126, sc: 1.12, pal: 4, ph: 3.8 },
      { z: -4120, xOff: -150, alt: 185, sc: 1.22, pal: 1, ph: 1.1 }, { z: -4780, xOff: 158,  alt: 192, sc: 1.26, pal: 3, ph: 4.5 },
      { z: -5380, xOff: -165, alt: 178, sc: 1.20, pal: 0, ph: 5.2 }
    ];

    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i], pal = palettes[sp.pal % palettes.length];
      var bx = terrain.getCanyonCenterX(sp.z) + sp.xOff, by = terrain.getCanyonFloorElevation(sp.z) + sp.alt;
      var bg = new THREE.Group(); bg.position.set(bx, by, sp.z); bg.scale.setScalar(sp.sc);
      var envMat = new THREE.MeshStandardMaterial({ map: createBalloonStripeTex(pal[0], pal[1], pal[2]), emissive: 0x4f2408, emissiveIntensity: 0.42, roughness: 0.56, metalness: 0.05 });
      bg.add(new THREE.Mesh(envGeo, envMat));
      var basket = new THREE.Mesh(basketGeo, basketMat); basket.position.y = -9.6; bg.add(basket);
      for (var c = 0; c < 4; c++) {
        var rope = new THREE.Mesh(ropeGeo, ropeMat);
        rope.position.set((c < 2 ? -1 : 1) * 0.94, -7.2, (c % 2 === 0 ? -1 : 1) * 0.94); bg.add(rope);
      }
      var burner = new THREE.Sprite(new THREE.SpriteMaterial({ map: warmGlowTex, color: 0xffc864, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      burner.position.y = -5.6; burner.scale.set(14.5, 14.5, 1); bg.add(burner);
      root.add(bg);
      balloons.push({ group: bg, baseX: bx, baseY: by, baseZ: sp.z, phase: sp.ph, burner: burner, envMat: envMat });
    }
    return balloons;
  }

  // 3. Lit Alpine Hamlets (Jinyun Hamlet + Upper Bend) & Arched Lantern Bridge
  function createAlpineVillage(root, terrain, warmGlowTex, mistTex) {
    var vg = new THREE.Group(); root.add(vg);
    var wallMats = [0xdfd3bf, 0xc9b498, 0x8f6042].map(function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }); });
    var roofMats = [0x5c2c28, 0x2e3b4c, 0x733a28].map(function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }); });
    var winMat = new THREE.MeshBasicMaterial({ color: 0xffd778 });
    var woodMat = new THREE.MeshStandardMaterial({ color: 0x5b3b24, roughness: 0.92 });
    var stoneMat = new THREE.MeshStandardMaterial({ color: 0x67636e, roughness: 0.94 });
    var plinthGeo = new THREE.BoxGeometry(11.7, 4.5, 14.7), bodyGeo = new THREE.BoxGeometry(10.5, 5.4, 13.5), roofGeo = new THREE.ConeGeometry(9.6, 5.2, 4);
    var winFBGeo = new THREE.PlaneGeometry(5.6, 1.8), winSideGeo = new THREE.PlaneGeometry(7.2, 1.8), chimGeo = new THREE.BoxGeometry(1.4, 3.6, 1.4);
    var windowHalos = [], smokeWisps = [];

    function placeChalet(x, z, rotY, scale, styleIdx, hasChimney) {
      var ch = new THREE.Group();
      ch.position.set(x, terrain.getHeightAt(x, z) - 0.5, z); ch.rotation.y = rotY; ch.scale.setScalar(scale);
      var plinth = new THREE.Mesh(plinthGeo, stoneMat); plinth.position.y = -1.2; ch.add(plinth);
      var body = new THREE.Mesh(bodyGeo, wallMats[styleIdx % wallMats.length]); body.position.y = 3.2; ch.add(body);
      var roof = new THREE.Mesh(roofGeo, roofMats[styleIdx % roofMats.length]); roof.rotation.y = Math.PI / 4; roof.scale.set(0.95, 1.0, 1.22); roof.position.y = 8.2; ch.add(roof);
      var wf = new THREE.Mesh(winFBGeo, winMat); wf.position.set(0, 3.4, 6.83); ch.add(wf);
      var wb = new THREE.Mesh(winFBGeo, winMat); wb.rotation.y = Math.PI; wb.position.set(0, 3.4, -6.83); ch.add(wb);
      for (var s = -1; s <= 1; s += 2) {
        var ws = new THREE.Mesh(winSideGeo, winMat); ws.rotation.y = s * Math.PI / 2; ws.position.set(s * 5.33, 3.4, 0); ch.add(ws);
      }
      var hMat = new THREE.SpriteMaterial({ map: warmGlowTex, color: 0xffc862, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
      var halo = new THREE.Sprite(hMat); halo.position.set(0, 4.2, 0); halo.scale.set(22, 22, 1); ch.add(halo);
      windowHalos.push({ mat: hMat, phase: x * 0.13 + z * 0.07 });
      if (hasChimney) {
        var chim = new THREE.Mesh(chimGeo, stoneMat); chim.position.set(2.4, 9.0, -2.2); ch.add(chim);
        for (var p = 0; p < 3; p++) {
          var puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, color: 0xf4dfd4, transparent: true, opacity: 0.28, depthWrite: false }));
          puff.position.set(2.4, 11.9 + p * 4.5, -2.2); puff.scale.set(5 + p * 3, 5 + p * 3, 1); ch.add(puff);
          smokeWisps.push({ sprite: puff, baseY: 11.2, idx: p, phase: x * 0.2 + p * 2.1 });
        }
      }
      vg.add(ch);
    }

    var rng = mulberry32(314159), benchZ = -1600, riverAtBench = terrain.getRiverCenterX(benchZ);
    var hamletOffsets = [
      [-68, -52, 1.15], [-95, -32, 1.05], [-124, -12, 0.98], [-76, -6, 1.25], [-108, 22, 1.02], [-64, 34, 1.12],
      [-92, 58, 0.96], [-128, 48, 0.92], [-72, 78, 1.08], [-112, -66, 1.00], [66, -18, 1.12], [88, 14, 1.00], [72, 48, 1.06]
    ];
    for (var i = 0; i < hamletOffsets.length; i++) {
      var o = hamletOffsets[i], hz = benchZ + o[1];
      placeChalet(terrain.getRiverCenterX(hz) + o[0], hz, (rng() - 0.5) * 0.9, o[2], i, i % 3 === 0);
    }
    var upperOffsets = [[-66, -45, 1.08], [-94, -12, 1.02], [-70, 24, 1.15], [64, -24, 1.10], [84, 18, 1.00], [68, 56, 1.04]];
    for (var u = 0; u < upperOffsets.length; u++) {
      var uo = upperOffsets[u], uz = -2090 + uo[1];
      placeChalet(terrain.getRiverCenterX(uz) + uo[0], uz, (rng() - 0.5) * 0.8, uo[2], u + 2, u % 2 === 0);
    }

    // Arched stone & timber lantern bridge spanning the river at z = -1590
    var bridgeZ = -1590, bg = new THREE.Group();
    bg.position.set(terrain.getRiverCenterX(bridgeZ), terrain.getRiverElevation(bridgeZ) + 7.2, bridgeZ);
    bg.add(new THREE.Mesh(new THREE.BoxGeometry(104, 2.2, 11.5), woodMat));
    for (var p = -1; p <= 1; p++) { var pier = new THREE.Mesh(new THREE.BoxGeometry(6.5, 16, 13), stoneMat); pier.position.set(p * 34, -8.5, 0); bg.add(pier); }
    for (var side = -1; side <= 1; side += 2) {
      var rail = new THREE.Mesh(new THREE.BoxGeometry(104, 1.4, 1.0), stoneMat); rail.position.set(0, 1.6, side * 5.2); bg.add(rail);
      for (var l = -3; l <= 3; l += 2) {
        var lx = l * 13;
        var post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 4.4, 6), woodMat); post.position.set(lx, 3.6, side * 5.2); bg.add(post);
        var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 6), winMat); bulb.position.set(lx, 5.9, side * 5.2); bg.add(bulb);
        var lMat = new THREE.SpriteMaterial({ map: warmGlowTex, color: 0xffcf70, transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false });
        var lh = new THREE.Sprite(lMat); lh.position.set(lx, 6.0, side * 5.2); lh.scale.set(13, 13, 1); bg.add(lh);
        windowHalos.push({ mat: lMat, phase: lx * 0.25 + side });
      }
    }
    vg.add(bg);

    var pierZ = -1535, pierX = riverAtBench - 40, pierY = terrain.getRiverElevation(pierZ) + 2.6;
    var pierDeck = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 5.5), woodMat); pierDeck.position.set(pierX, pierY, pierZ); vg.add(pierDeck);
    var boat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 8.2), woodMat); boat.position.set(pierX + 14, pierY - 0.8, pierZ + 2); boat.rotation.y = 0.25; vg.add(boat);
    var boatLantern = new THREE.Sprite(new THREE.SpriteMaterial({ map: warmGlowTex, color: 0xffd878, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
    boatLantern.position.set(pierX + 14.5, pierY + 1.4, pierZ - 1); boatLantern.scale.set(11, 11, 1); vg.add(boatLantern);

    return { windowHalos: windowHalos, smokeWisps: smokeWisps };
  }

  // 4. Cascading Cliffside Waterfalls & Rising Mist Plumes
  function createWaterfalls(root, terrain, mistTex) {
    var falls = [], fallTex = createWaterfallTexture();
    var specs = [{ z: -1460, side: 1, dist: 195, width: 28 }, { z: -2060, side: 1, dist: 190, width: 26 }];
    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i], rx = terrain.getRiverCenterX(sp.z), ry = terrain.getRiverElevation(sp.z) + 1.5;
      var topX = rx + sp.side * sp.dist, botX = rx + sp.side * 34, fg = new THREE.Group(); root.add(fg);
      var segs = 18, pos = [], uvs = [], idx = [];
      for (var s = 0; s <= segs; s++) {
        var t = s / segs, xp = lerp(topX, botX, t), yp = Math.max(ry + 0.3, terrain.getHeightAt(xp, sp.z) + 1.6), hw = sp.width * (0.28 + t * 0.36);
        pos.push(xp, yp, sp.z - hw, xp, yp, sp.z + hw); uvs.push(0, t * 3, 1, t * 3);
        if (s < segs) { var r = s * 2; idx.push(r, r + 1, r + 2, r + 1, r + 3, r + 2); }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      var tc = fallTex.clone(); tc.needsUpdate = true;
      fg.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tc, color: 0xdff6ff, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })));
      var foam = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ map: mistTex, color: 0xe6f8ff, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false }));
      foam.rotation.x = -Math.PI / 2; foam.position.set(botX, ry + 0.45, sp.z); fg.add(foam);
      var mistSprites = [];
      for (var m = 0; m < 6; m++) {
        var spM = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, color: 0xe6f4ff, transparent: true, opacity: 0.40, depthWrite: false }));
        var mx = botX + (m - 2.5) * 5, mz = sp.z + Math.sin(m * 1.9) * 11, sc = 24 + (m % 3) * 10;
        spM.position.set(mx, ry + 8 + (m % 3) * 11, mz); spM.scale.set(sc, sc * 0.8, 1); fg.add(spM);
        mistSprites.push({ sprite: spM, baseX: mx, baseY: ry + 5, baseZ: mz, phase: m * 0.9 + i * 2.1, scale: sc });
      }
      falls.push({ tex: tc, foamRing: foam, mistSprites: mistSprites });
    }
    return falls;
  }

  // 5. Twilight Shooting Stars
  function createShootingStars(root) {
    var stars = [];
    for (var i = 0; i < 2; i++) {
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      var mat = new THREE.LineBasicMaterial({ color: i === 0 ? 0xfff5d6 : 0xb8f4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var line = new THREE.Line(geo, mat); line.frustumCulled = false; root.add(line);
      stars.push({ line: line, geo: geo, mat: mat, period: i === 0 ? 11.0 : 17.0, offset: i === 0 ? 3.2 : 8.5, azim: i === 0 ? -0.34 : 0.28, elev: i === 0 ? 0.36 : 0.44 });
    }
    return stars;
  }

  SS.createWorldLife = function (scene, terrain) {
    var root = new THREE.Group(); scene.add(root);
    var warmGlowTex = radialTex(96, 2, [[0, '#fffbe6'], [0.32, 'rgba(255,206,98,0.88)'], [0.68, 'rgba(255,138,42,0.24)'], [1, 'rgba(255,120,32,0)']]);
    var mistTex = radialTex(128, 6, [[0, 'rgba(235,248,255,0.62)'], [0.48, 'rgba(205,232,248,0.28)'], [1, 'rgba(180,212,238,0)']]);

    var flocks = createBirdFlocks(root, terrain);
    var balloons = createHotAirBalloons(root, terrain, warmGlowTex);
    var village = createAlpineVillage(root, terrain, warmGlowTex, mistTex);
    var waterfalls = createWaterfalls(root, terrain, mistTex);
    var shootingStars = createShootingStars(root);

    function update(dt, elapsedTime, cameraPos, stormMix) {
      var stormFade = 1 - clamp(stormMix || 0, 0, 0.85);
      for (var f = 0; f < flocks.length; f++) {
        var fl = flocks[f], ang = elapsedTime * fl.speed + fl.phase, nextAng = ang + 0.06;
        var x = fl.centerX + Math.cos(ang) * fl.rx, z = fl.centerZ + Math.sin(ang) * fl.rz, y = fl.centerY + Math.sin(ang * 2) * 6.5;
        fl.group.position.set(x, y, z);
        fl.group.rotation.y = Math.atan2(-(fl.centerX + Math.cos(nextAng) * fl.rx - x), -(fl.centerZ + Math.sin(nextAng) * fl.rz - z));
        for (var b = 0; b < fl.birds.length; b++) {
          var flap = Math.sin(elapsedTime * 7.8 + fl.birds[b].flapPhase) * 0.56;
          fl.birds[b].leftWing.rotation.z = -flap; fl.birds[b].rightWing.rotation.z = flap;
        }
      }
      for (var i = 0; i < balloons.length; i++) {
        var bl = balloons[i];
        bl.group.position.y = bl.baseY + Math.sin(elapsedTime * 0.55 + bl.phase) * 5.8;
        bl.group.position.x = bl.baseX + Math.cos(elapsedTime * 0.25 + bl.phase) * 9.0;
        bl.group.rotation.y = Math.sin(elapsedTime * 0.2 + bl.phase) * 0.5;
        var flame = 0.72 + 0.28 * Math.pow(Math.sin(elapsedTime * 2.3 + bl.phase) * 0.5 + 0.5, 2);
        bl.burner.material.opacity = flame * 0.92; bl.burner.scale.setScalar(12.5 + flame * 4.5);
        bl.envMat.emissiveIntensity = 0.30 + flame * 0.32;
      }
      for (var w = 0; w < village.windowHalos.length; w++) {
        village.windowHalos[w].mat.opacity = 0.68 + Math.sin(elapsedTime * 2.6 + village.windowHalos[w].phase) * 0.16;
      }
      for (var sw = 0; sw < village.smokeWisps.length; sw++) {
        var wp = village.smokeWisps[sw], cyc = ((elapsedTime * 0.22 + wp.idx * 0.33 + wp.phase * 0.1) % 1 + 1) % 1;
        wp.sprite.position.y = wp.baseY + cyc * 15; wp.sprite.position.x = 2.4 + Math.sin(cyc * 3 + wp.phase) * 2.4;
        var sc = 4.2 + cyc * 7.5; wp.sprite.scale.set(sc, sc, 1); wp.sprite.material.opacity = Math.sin(cyc * Math.PI) * 0.28;
      }
      for (var wf = 0; wf < waterfalls.length; wf++) {
        var fall = waterfalls[wf]; fall.tex.offset.y += dt * 1.45;
        fall.foamRing.scale.setScalar(0.94 + Math.sin(elapsedTime * 3.8 + wf) * 0.12);
        for (var m = 0; m < fall.mistSprites.length; m++) {
          var ms = fall.mistSprites[m], mf = ((elapsedTime * 0.26 + ms.phase * 0.18) % 1 + 1) % 1, mSc = ms.scale * (0.75 + mf * 0.65);
          ms.sprite.position.y = ms.baseY + mf * 34; ms.sprite.position.x = ms.baseX + Math.sin(elapsedTime * 0.9 + ms.phase) * 4;
          ms.sprite.scale.set(mSc, mSc * 0.8, 1); ms.sprite.material.opacity = Math.sin(mf * Math.PI) * 0.44;
        }
      }
      if (cameraPos) {
        for (var ss = 0; ss < shootingStars.length; ss++) {
          var st = shootingStars[ss], sCyc = ((elapsedTime + st.offset) % st.period) / st.period;
          if (sCyc < 0.14 && stormFade > 0.25) {
            var pr = sCyc / 0.14, dist = 5400, a0 = st.azim + pr * 0.22, e0 = st.elev - pr * 0.10, a1 = a0 - 0.055, e1 = e0 + 0.025;
            var p = st.geo.attributes.position.array;
            p[0] = cameraPos.x + Math.sin(a0) * Math.cos(e0) * dist; p[1] = cameraPos.y + Math.sin(e0) * dist; p[2] = cameraPos.z - Math.cos(a0) * Math.cos(e0) * dist;
            p[3] = cameraPos.x + Math.sin(a1) * Math.cos(e1) * dist; p[4] = cameraPos.y + Math.sin(e1) * dist; p[5] = cameraPos.z - Math.cos(a1) * Math.cos(e1) * dist;
            st.geo.attributes.position.needsUpdate = true; st.mat.opacity = Math.sin(pr * Math.PI) * 0.85 * stormFade; st.line.visible = true;
          } else st.line.visible = false;
        }
      }
    }

    return { root: root, flocks: flocks, balloons: balloons, waterfalls: waterfalls, update: update };
  };
})();
