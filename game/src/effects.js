/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Atmospheric VFX, Airshow Smoke, Lens Flare & Fireworks
   Provides cinematic sun lens flare & volumetric god-rays aligned to the dusk
   sun, toggleable aerobatic airshow smoke ribbon & billowing puffs (key X),
   expanding golden/emerald ring-pass shockwave tori, and Summit Ridge
   celebration twilight fireworks. Zero external textures; deterministic seeds.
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

  // ------------------------------------------------------------------------
  // Procedural VFX Textures (God-Rays, Lens Bokeh, Smoke Puff, Spark)
  // ------------------------------------------------------------------------
  function createGodRayTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    var cx = 128;
    var cy = 128;
    // Soft radiant starburst god-rays radiating from sunset disc
    var rays = 14;
    for (var i = 0; i < rays; i++) {
      var ang = (i / rays) * Math.PI * 2 + 0.14;
      var len = i % 2 === 0 ? 124 : 94;
      var spread = i % 2 === 0 ? 0.085 : 0.055;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      var g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0.0, 'rgba(255, 236, 176, 0.42)');
      g.addColorStop(0.38, 'rgba(255, 184, 92, 0.18)');
      g.addColorStop(1.0, 'rgba(255, 142, 62, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -len * spread);
      ctx.lineTo(len, len * spread);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Warm anamorphic horizontal sunset streak
    var streak = ctx.createLinearGradient(0, cy, 256, cy);
    streak.addColorStop(0.0, 'rgba(255, 172, 82, 0.0)');
    streak.addColorStop(0.32, 'rgba(255, 204, 120, 0.22)');
    streak.addColorStop(0.50, 'rgba(255, 244, 210, 0.56)');
    streak.addColorStop(0.68, 'rgba(255, 204, 120, 0.22)');
    streak.addColorStop(1.0, 'rgba(255, 172, 82, 0.0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, cy - 5, 256, 10);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createFlareRingTexture(innerRgba, rimRgba) {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0.0, innerRgba || 'rgba(255, 224, 152, 0.10)');
    g.addColorStop(0.72, innerRgba || 'rgba(255, 186, 98, 0.16)');
    g.addColorStop(0.88, rimRgba || 'rgba(255, 212, 134, 0.52)');
    g.addColorStop(1.0, 'rgba(255, 180, 96, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSmokePuffTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.78)');
    g.addColorStop(0.42, 'rgba(255, 246, 240, 0.44)');
    g.addColorStop(0.78, 'rgba(255, 234, 228, 0.12)');
    g.addColorStop(1.0, 'rgba(255, 230, 220, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSparkTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.28, 'rgba(255, 236, 175, 0.88)');
    g.addColorStop(0.64, 'rgba(255, 168, 86, 0.24)');
    g.addColorStop(1.0, 'rgba(255, 120, 48, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ------------------------------------------------------------------------
  // 1. Sun Lens Flare & Volumetric God-Rays
  // ------------------------------------------------------------------------
  function createSunFlare(root, sunDir) {
    var godRayTex = createGodRayTexture();
    var ringAmberTex = createFlareRingTexture('rgba(255, 188, 92, 0.08)', 'rgba(255, 214, 128, 0.42)');
    var ringCyanTex = createFlareRingTexture('rgba(92, 224, 255, 0.06)', 'rgba(130, 232, 255, 0.34)');

    var raySprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: godRayTex,
        color: 0xffd584,
        transparent: true,
        opacity: 0.76,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        fog: false
      })
    );
    raySprite.scale.set(2700, 2700, 1);
    raySprite.renderOrder = 1;
    root.add(raySprite);

    // Subtle secondary optical lens-flare bokeh rings kept softly near upper sun halo
    var ghosts = [];
    var ghostConfigs = [
      { t: 0.16, scale: 52, tex: ringAmberTex, col: 0xffcb78, op: 0.28 },
      { t: 0.30, scale: 34, tex: ringCyanTex,  col: 0x92eaff, op: 0.22 }
    ];
    for (var i = 0; i < ghostConfigs.length; i++) {
      var gc = ghostConfigs[i];
      var sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: gc.tex,
          color: gc.col,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          fog: false
        })
      );
      sp.renderOrder = 21;
      root.add(sp);
      ghosts.push({ sprite: sp, cfg: gc });
    }

    var camForward = new THREE.Vector3();
    var sunWorldPos = new THREE.Vector3();
    var axisCenter = new THREE.Vector3();

    function update(camera, stormMix) {
      if (!camera) return;
      camera.getWorldDirection(camForward);
      var facing = clamp((camForward.dot(sunDir) - 0.35) / 0.65, 0, 1);
      var stormVis = 1 - clamp(stormMix || 0, 0, 0.92);
      var vis = facing * stormVis;

      sunWorldPos.copy(camera.position).addScaledVector(sunDir, 6800);
      raySprite.position.copy(sunWorldPos);
      raySprite.material.opacity = vis * 0.78;
      raySprite.visible = vis > 0.03;

      // Optical ghost bokeh rings placed softly along optical centerline
      axisCenter.copy(camera.position).addScaledVector(camForward, 600);
      var nearSun = camera.position.clone().addScaledVector(sunDir, 600);
      for (var i = 0; i < ghosts.length; i++) {
        var g = ghosts[i];
        g.sprite.visible = vis > 0.12;
        if (!g.sprite.visible) continue;
        g.sprite.position.lerpVectors(nearSun, axisCenter, g.cfg.t * 1.45);
        g.sprite.scale.set(g.cfg.scale, g.cfg.scale, 1);
        g.sprite.material.opacity = vis * g.cfg.op;
      }
    }

    return { update: update };
  }

  // ------------------------------------------------------------------------
  // 2. Toggleable Airshow Smoke Ribbon & Billowing Puffs (Key X)
  // ------------------------------------------------------------------------
  function createAirshowSmoke(root) {
    var NUM_PTS = 64;
    var smokeModes = [
      { id: 0, name: 'OFF',          head: 0xffffff, tail: 0xffffff },
      { id: 1, name: 'CRIMSON-GOLD', head: 0xff4c58, tail: 0xffd584 },
      { id: 2, name: 'ALPINE WHITE', head: 0xfff8f0, tail: 0x8ef2ff }
    ];
    var currentMode = 1; // Enabled cleanly for heroic airshow visuals (toggle with X)

    var positions = new Float32Array(NUM_PTS * 2 * 3);
    var colors = new Float32Array(NUM_PTS * 2 * 3);
    var indices = [];
    for (var i = 0; i < NUM_PTS - 1; i++) {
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
      opacity: 0.76,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var ribbonMesh = new THREE.Mesh(geo, mat);
    ribbonMesh.frustumCulled = false;
    root.add(ribbonMesh);

    // Secondary billowing smoke puffs spaced along the ribbon for fluffy aerobatic volume
    var puffTex = createSmokePuffTexture();
    var PUFF_COUNT = 20;
    var puffs = [];
    for (var p = 0; p < PUFF_COUNT; p++) {
      var pMat = new THREE.SpriteMaterial({
        map: puffTex,
        color: 0xff8a7a,
        transparent: true,
        opacity: 0.0,
        depthWrite: false
      });
      var pSp = new THREE.Sprite(pMat);
      pSp.visible = false;
      root.add(pSp);
      puffs.push(pSp);
    }

    var history = [];
    for (var k = 0; k < NUM_PTS; k++) {
      history.push({
        pos: new THREE.Vector3(),
        side: new THREE.Vector3(1, 0, 0),
        strength: 0
      });
    }

    var headCol = new THREE.Color();
    var tailCol = new THREE.Color();
    var tmpCol = new THREE.Color();
    var accum = 0;

    function rebuild() {
      var posArr = geo.attributes.position.array;
      var colArr = geo.attributes.color.array;
      var modeObj = smokeModes[currentMode];
      headCol.setHex(modeObj.head);
      tailCol.setHex(modeObj.tail);

      for (var i = 0; i < NUM_PTS; i++) {
        var h = history[i];
        var ageFrac = i / (NUM_PTS - 1);
        var fade = 1 - ageFrac;
        var halfW = (0.42 + ageFrac * 2.45) * (0.45 + 0.55 * h.strength);
        var intensity = Math.pow(fade, 1.35) * h.strength;

        var idx = i * 6;
        posArr[idx] = h.pos.x - h.side.x * halfW;
        posArr[idx + 1] = h.pos.y - h.side.y * halfW;
        posArr[idx + 2] = h.pos.z - h.side.z * halfW;

        posArr[idx + 3] = h.pos.x + h.side.x * halfW;
        posArr[idx + 4] = h.pos.y + h.side.y * halfW;
        posArr[idx + 5] = h.pos.z + h.side.z * halfW;

        tmpCol.copy(headCol).lerp(tailCol, ageFrac * 0.85);
        colArr[idx] = tmpCol.r * intensity;
        colArr[idx + 1] = tmpCol.g * intensity;
        colArr[idx + 2] = tmpCol.b * intensity;
        colArr[idx + 3] = tmpCol.r * intensity;
        colArr[idx + 4] = tmpCol.g * intensity;
        colArr[idx + 5] = tmpCol.b * intensity;
      }

      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;

      // Sync fluffy billowing smoke puffs along ribbon history
      for (var p = 0; p < PUFF_COUNT; p++) {
        var hIdx = Math.min(NUM_PTS - 1, Math.floor((p / PUFF_COUNT) * (NUM_PTS - 4)) + 2);
        var pt = history[hIdx];
        var sp = puffs[p];
        if (pt.strength < 0.04) {
          sp.visible = false;
        } else {
          var pf = hIdx / (NUM_PTS - 1);
          sp.visible = true;
          sp.position.copy(pt.pos);
          var sz = (2.2 + pf * 7.8) * (0.5 + 0.5 * pt.strength);
          sp.scale.set(sz, sz, 1);
          sp.material.color.copy(headCol).lerp(tailCol, pf * 0.7);
          sp.material.opacity = Math.pow(1 - pf, 1.25) * 0.34 * pt.strength;
        }
      }
    }

    function reset(worldPos) {
      for (var i = 0; i < NUM_PTS; i++) {
        history[i].pos.copy(worldPos);
        history[i].side.set(1, 0, 0);
        history[i].strength = 0;
      }
      accum = 0;
      rebuild();
    }

    function seedForShot(tailPos, backDir, rightDir, bankAngle, modeId, strength) {
      if (modeId !== undefined) currentMode = modeId;
      var stepLen = 2.45;
      for (var i = 0; i < NUM_PTS; i++) {
        var frac = i / (NUM_PTS - 1);
        var curveSide = Math.sin(bankAngle) * frac * frac * 28.0;
        var curveDrop = -frac * frac * 5.2 + Math.sin(frac * 5.0) * 0.5;
        history[i].pos
          .copy(tailPos)
          .addScaledVector(backDir, i * stepLen)
          .addScaledVector(rightDir, curveSide);
        history[i].pos.y += curveDrop;
        history[i].side.copy(rightDir);
        history[i].strength = (strength || 0.88) * Math.pow(1 - frac, 0.92);
      }
      rebuild();
    }

    function update(dt, tailPos, sideVec, isAirborne, speed) {
      accum += dt;
      if (accum < 0.024) return;
      accum = 0;

      for (var i = NUM_PTS - 1; i > 0; i--) {
        history[i].pos.copy(history[i - 1].pos);
        history[i].pos.y += 0.05; // Gentle smoke buoyancy rise
        history[i].side.copy(history[i - 1].side);
        history[i].strength = history[i - 1].strength * 0.968;
      }

      history[0].pos.copy(tailPos);
      history[0].side.copy(sideVec).normalize();
      var active = currentMode > 0 && isAirborne && speed > 28;
      history[0].strength = active ? clamp((speed - 24) / 36, 0.25, 1.0) : 0;
      rebuild();
    }

    function cycleMode() {
      currentMode = (currentMode + 1) % smokeModes.length;
      return smokeModes[currentMode];
    }

    function getMode() {
      return smokeModes[currentMode];
    }

    function setMode(id) {
      currentMode = clamp(id, 0, smokeModes.length - 1);
      return smokeModes[currentMode];
    }

    return {
      reset: reset,
      seedForShot: seedForShot,
      update: update,
      cycleMode: cycleMode,
      getMode: getMode,
      setMode: setMode
    };
  }

  // ------------------------------------------------------------------------
  // 3. Expanding Ring-Pass Shockwave Torus Pool
  // ------------------------------------------------------------------------
  function createShockwaves(root) {
    var active = [];
    var baseGeo = new THREE.TorusGeometry(1.0, 0.085, 8, 36);

    function spawn(pos, yaw, radius, isPerfect) {
      var mat = new THREE.MeshBasicMaterial({
        color: isPerfect ? 0xffdf72 : 0x56ffc0,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var mesh = new THREE.Mesh(baseGeo, mat);
      mesh.position.copy(pos);
      mesh.rotation.y = yaw || 0;
      mesh.scale.setScalar(radius);
      root.add(mesh);
      active.push({ mesh: mesh, mat: mat, baseR: radius, age: 0, life: 0.65 });
    }

    function update(dt) {
      for (var i = active.length - 1; i >= 0; i--) {
        var s = active[i];
        s.age += dt;
        var f = s.age / s.life;
        if (f >= 1) {
          root.remove(s.mesh);
          s.mat.dispose();
          active.splice(i, 1);
          continue;
        }
        var ease = 1 - Math.pow(1 - f, 2.5);
        s.mesh.scale.setScalar(s.baseR * (1 + ease * 1.45));
        s.mat.opacity = (1 - f) * 0.90;
      }
    }

    function clear() {
      for (var i = 0; i < active.length; i++) {
        root.remove(active[i].mesh);
        active[i].mat.dispose();
      }
      active.length = 0;
    }

    return { spawn: spawn, update: update, clear: clear };
  }

  // ------------------------------------------------------------------------
  // 4. Summit Victory Celebration Twilight Fireworks
  // ------------------------------------------------------------------------
  function createFireworks(root) {
    var sparkTex = createSparkTexture();
    var bursts = [];
    var launchCooldown = 0;
    var launchIdx = 0;

    var palettes = [0xffd86b, 0x52f2ff, 0xff6b88, 0xffa84c, 0x8dffb6];

    function spawnBurst(center, colorHex, seed, preAge) {
      var rng = mulberry32(seed || 1001);
      var count = 78;
      var positions = new Float32Array(count * 3);
      var velocities = [];

      for (var i = 0; i < count; i++) {
        var u = rng() * 2 - 1;
        var theta = rng() * Math.PI * 2;
        var rHor = Math.sqrt(Math.max(0, 1 - u * u));
        // Crisp chrysanthemum shell + inner spark ring for realistic firework bouquet
        var spd = i < 52 ? (34 + rng() * 14) : (16 + rng() * 12);
        velocities.push(
          new THREE.Vector3(
            rHor * Math.cos(theta) * spd,
            u * spd + 5,
            rHor * Math.sin(theta) * spd
          )
        );
        positions[i * 3] = center.x;
        positions[i * 3 + 1] = center.y;
        positions[i * 3 + 2] = center.z;
      }

      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      var mat = new THREE.PointsMaterial({
        map: sparkTex,
        color: colorHex,
        size: 6.8,
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      });
      var points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      root.add(points);

      var coreHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sparkTex,
          color: colorHex,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false
        })
      );
      coreHalo.position.copy(center);
      coreHalo.scale.set(28, 28, 1);
      root.add(coreHalo);

      var b = {
        points: points,
        geo: geo,
        mat: mat,
        coreHalo: coreHalo,
        origin: center.clone(),
        velocities: velocities,
        age: 0,
        life: 2.3
      };
      bursts.push(b);

      if (preAge && preAge > 0) {
        advanceBurst(b, preAge);
      }
    }

    function advanceBurst(b, dt) {
      b.age += dt;
      var t = b.age;
      var pos = b.geo.attributes.position.array;
      var drag = Math.exp(-t * 0.92);
      for (var i = 0; i < b.velocities.length; i++) {
        var v = b.velocities[i];
        var disp = (1 - drag) / 0.92;
        pos[i * 3] = b.origin.x + v.x * disp;
        pos[i * 3 + 1] = b.origin.y + v.y * disp - 4.8 * t * t;
        pos[i * 3 + 2] = b.origin.z + v.z * disp;
      }
      b.geo.attributes.position.needsUpdate = true;

      var frac = clamp(b.age / b.life, 0, 1);
      b.mat.opacity = clamp((1 - frac) * 1.25, 0, 1);
      b.mat.size = lerp(7.8, 4.2, frac);
      b.coreHalo.material.opacity = clamp((1 - frac * 2.2) * 0.75, 0, 0.75);
      var hs = 26 + frac * 38;
      b.coreHalo.scale.set(hs, hs, 1);
    }

    function clear() {
      for (var i = 0; i < bursts.length; i++) {
        root.remove(bursts[i].points);
        root.remove(bursts[i].coreHalo);
        bursts[i].geo.dispose();
        bursts[i].mat.dispose();
        bursts[i].coreHalo.material.dispose();
      }
      bursts.length = 0;
      launchCooldown = 0;
      launchIdx = 0;
    }

    // Deterministically stage 3 celebratory bursts over the open twilight Summit sky for ?shot=victory
    function stageVictoryShot(summitRunway) {
      clear();
      var baseX = summitRunway.x;
      var baseY = summitRunway.y;
      var baseZ = summitRunway.zStart - 190;
      spawnBurst(new THREE.Vector3(baseX - 96, baseY + 76, baseZ - 210), 0xffdc70, 4101, 0.52);
      spawnBurst(new THREE.Vector3(baseX - 34, baseY + 94, baseZ - 255), 0x56f5ff, 4202, 0.44);
      spawnBurst(new THREE.Vector3(baseX - 152, baseY + 58, baseZ - 230), 0xff6e8c, 4303, 0.62);
    }

    function update(dt, isVictory, summitRunway, onPop) {
      if (isVictory && summitRunway) {
        launchCooldown -= dt;
        if (launchCooldown <= 0) {
          launchIdx++;
          var bx = summitRunway.x - 130 + ((launchIdx * 57) % 190);
          var by = summitRunway.y + 52 + ((launchIdx * 29) % 48);
          var bz = summitRunway.zStart - 340 - ((launchIdx * 43) % 140);
          var col = palettes[launchIdx % palettes.length];
          spawnBurst(new THREE.Vector3(bx, by, bz), col, 5000 + launchIdx * 97, 0);
          launchCooldown = 0.85;
          if (onPop) onPop();
        }
      }

      for (var i = bursts.length - 1; i >= 0; i--) {
        var b = bursts[i];
        advanceBurst(b, dt);
        if (b.age >= b.life) {
          root.remove(b.points);
          root.remove(b.coreHalo);
          b.geo.dispose();
          b.mat.dispose();
          b.coreHalo.material.dispose();
          bursts.splice(i, 1);
        }
      }
    }

    return {
      spawnBurst: spawnBurst,
      stageVictoryShot: stageVictoryShot,
      update: update,
      clear: clear
    };
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createEffects(scene, terrain)
  // ------------------------------------------------------------------------
  SS.createEffects = function (scene, terrain) {
    var root = new THREE.Group();
    scene.add(root);

    var sunFlare = createSunFlare(root, terrain.SUN_DIRECTION);
    var airshowSmoke = createAirshowSmoke(root);
    var shockwaves = createShockwaves(root);
    var fireworks = createFireworks(root);

    function resetAll(tailPos) {
      airshowSmoke.reset(tailPos);
      shockwaves.clear();
      fireworks.clear();
    }

    function update(dt, opts) {
      sunFlare.update(opts.camera, opts.stormMix);
      shockwaves.update(dt);
      fireworks.update(dt, opts.isVictory, terrain.SUMMIT_RUNWAY, opts.onFireworkPop);
      if (opts.tailPos && opts.sideVec) {
        airshowSmoke.update(dt, opts.tailPos, opts.sideVec, opts.isAirborne, opts.speed);
      }
    }

    return {
      airshowSmoke: airshowSmoke,
      shockwaves: shockwaves,
      fireworks: fireworks,
      spawnShockwave: shockwaves.spawn,
      resetAll: resetAll,
      update: update
    };
  };
})();
