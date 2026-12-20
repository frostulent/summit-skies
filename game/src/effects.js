/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Atmospheric VFX, Airshow Smoke, Sun Rays & Fireworks
   Provides sunset volumetric god-rays aligned to the dusk sun, feathered
   aerobatic airshow smoke ribbon + billowing puffs (key X) with curved arc
   seeding and age-fade clipping, expanding ring-pass shockwave tori, and
   multi-colour Summit Ridge celebration fireworks. Zero external textures.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util ? SS.util.clamp : function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  var lerp = SS.util ? SS.util.lerp : function (a, b, t) { return a + (b - a) * t; };
  var mulberry32 = SS.util ? SS.util.mulberry32 : function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function createGodRayTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    var cx = 128;
    var cy = 128;
    var rays = 14;
    for (var i = 0; i < rays; i++) {
      var ang = (i / rays) * Math.PI * 2 + 0.14;
      var len = i % 2 === 0 ? 124 : 94;
      var spread = i % 2 === 0 ? 0.085 : 0.055;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      var g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0.0, 'rgba(255, 236, 176, 0.40)');
      g.addColorStop(0.38, 'rgba(255, 184, 92, 0.16)');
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

    var streak = ctx.createLinearGradient(0, cy, 256, cy);
    streak.addColorStop(0.0, 'rgba(255, 172, 82, 0.0)');
    streak.addColorStop(0.32, 'rgba(255, 204, 120, 0.20)');
    streak.addColorStop(0.50, 'rgba(255, 244, 210, 0.50)');
    streak.addColorStop(0.68, 'rgba(255, 204, 120, 0.20)');
    streak.addColorStop(1.0, 'rgba(255, 172, 82, 0.0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, cy - 5, 256, 10);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSmokeRibbonTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    var ctx = canvas.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    g.addColorStop(0.24, 'rgba(255, 255, 255, 0.55)');
    g.addColorStop(0.50, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.76, 'rgba(255, 255, 255, 0.55)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSmokePuffTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
    g.addColorStop(0.42, 'rgba(255, 246, 240, 0.38)');
    g.addColorStop(0.78, 'rgba(255, 234, 228, 0.10)');
    g.addColorStop(1.0, 'rgba(255, 230, 220, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createFireworkStarTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 96, 96);
    var g = ctx.createRadialGradient(48, 48, 2, 48, 48, 46);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.26, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.58, 'rgba(255, 255, 255, 0.45)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(48, 48, 46, 0, Math.PI * 2);
    ctx.fill();
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ------------------------------------------------------------------------
  // 1. Sun Volumetric God-Rays (depth-tested at sun disc; no floating discs)
  // ------------------------------------------------------------------------
  function createSunFlare(root, sunDir) {
    var godRayTex = createGodRayTexture();
    var raySprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: godRayTex,
        color: 0xffcc74,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        fog: false
      })
    );
    raySprite.scale.set(2200, 2200, 1);
    raySprite.renderOrder = 1;
    root.add(raySprite);

    var camForward = new THREE.Vector3();
    var sunWorldPos = new THREE.Vector3();

    function update(camera, stormMix) {
      if (!camera) return;
      camera.getWorldDirection(camForward);
      var facing = clamp((camForward.dot(sunDir) - 0.38) / 0.62, 0, 1);
      var stormVis = Math.max(0, 1 - clamp((stormMix || 0) * 1.45, 0, 1));
      var vis = facing * stormVis;

      sunWorldPos.copy(camera.position).addScaledVector(sunDir, 6800);
      raySprite.position.copy(sunWorldPos);
      raySprite.material.opacity = vis * 0.50;
      raySprite.visible = vis > 0.03;
    }

    return { update: update };
  }

  // ------------------------------------------------------------------------
  // 2. Feathered Aerobatic Airshow Smoke Ribbon & Billowing Puffs (Key X)
  // ------------------------------------------------------------------------
  function createAirshowSmoke(root) {
    var NUM_PTS = 48;
    var smokeModes = [
      { id: 0, name: 'OFF',          head: 0xffffff, tail: 0xffffff },
      { id: 1, name: 'CRIMSON-GOLD', head: 0xff5a66, tail: 0xffd896 },
      { id: 2, name: 'ALPINE WHITE', head: 0xfff8f0, tail: 0x9cf2ff }
    ];
    var currentMode = 1;

    var positions = new Float32Array(NUM_PTS * 2 * 3);
    var uvs = new Float32Array(NUM_PTS * 2 * 2);
    var colors = new Float32Array(NUM_PTS * 2 * 3);
    var indices = [];
    for (var i = 0; i < NUM_PTS; i++) {
      var v = i / (NUM_PTS - 1);
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;
      if (i < NUM_PTS - 1) {
        var a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    var ribbonTex = createSmokeRibbonTexture();
    var mat = new THREE.MeshBasicMaterial({
      map: ribbonTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var ribbonMesh = new THREE.Mesh(geo, mat);
    ribbonMesh.frustumCulled = false;
    root.add(ribbonMesh);

    var puffTex = createSmokePuffTexture();
    var PUFF_COUNT = 22;
    var puffs = [];
    for (var p = 0; p < PUFF_COUNT; p++) {
      var pMat = new THREE.SpriteMaterial({
        map: puffTex,
        color: 0xff9484,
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
      history.push({ pos: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0), strength: 0 });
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
        var headEase = i < 3 ? (i + 0.4) / 3.4 : 1.0;
        var halfW = (0.28 + Math.pow(ageFrac, 0.85) * 1.45) * (0.35 + 0.65 * h.strength) * headEase;
        var intensity = Math.pow(fade, 2.2) * h.strength;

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

      for (var p = 0; p < PUFF_COUNT; p++) {
        var hIdx = Math.min(NUM_PTS - 2, Math.floor((p / PUFF_COUNT) * (NUM_PTS - 4)) + 1);
        var pt = history[hIdx];
        var sp = puffs[p];
        var pf = hIdx / (NUM_PTS - 1);
        var puffOp = Math.pow(1 - pf, 1.85) * 0.36 * pt.strength;
        if (puffOp < 0.015) {
          sp.visible = false;
        } else {
          sp.visible = true;
          sp.position.copy(pt.pos);
          var sz = (1.35 + pf * 4.4) * (0.45 + 0.55 * pt.strength);
          sp.scale.set(sz, sz, 1);
          sp.material.color.copy(headCol).lerp(tailCol, pf * 0.78);
          sp.material.opacity = puffOp;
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

    // Seed a genuinely curved, length-clipped smoke trail that fades to zero before the camera
    function seedTrail(tailPos, backDir, rightDir, bankAngle, modeId, strength, maxLength) {
      if (modeId !== undefined) currentMode = modeId;
      var totalLen = clamp(maxLength || 22.0, 8.0, 42.0);
      var ds = totalLen / (NUM_PTS - 1);
      var turnRate = clamp(bankAngle || 0, -0.8, 0.8) * 0.072;

      var curPos = tailPos.clone();
      var curBack = backDir.clone().normalize();
      var curRight = rightDir.clone().normalize();
      var upAxis = new THREE.Vector3(0, 1, 0);

      for (var i = 0; i < NUM_PTS; i++) {
        var frac = i / (NUM_PTS - 1);
        history[i].pos.copy(curPos);
        history[i].side.copy(curRight);
        history[i].strength = (strength || 0.78) * Math.pow(1 - frac, 1.55);

        // Integrate smooth horizontal curve & slight upward curl from slipstream
        curBack.applyAxisAngle(upAxis, turnRate * ds).normalize();
        curRight.applyAxisAngle(upAxis, turnRate * ds).normalize();
        curPos.addScaledVector(curBack, ds);
        curPos.y -= ds * (0.04 + frac * 0.06);
      }
      history[NUM_PTS - 1].strength = 0;
      rebuild();
    }

    function update(dt, tailPos, sideVec, isAirborne, speed) {
      accum += dt;
      if (accum < 0.024) return;
      accum = 0;

      for (var i = NUM_PTS - 1; i > 0; i--) {
        history[i].pos.copy(history[i - 1].pos);
        history[i].pos.y += 0.04;
        history[i].side.copy(history[i - 1].side);
        history[i].strength = history[i - 1].strength * 0.945;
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
      seedTrail: seedTrail,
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
  // 4. Summit Victory Multi-Colour Chrysanthemum Fireworks (Long-Lasting)
  // ------------------------------------------------------------------------
  function createFireworks(root) {
    var sparkTex = createFireworkStarTexture();
    var bursts = [];
    var launchCooldown = 0;
    var launchIdx = 0;

    // Saturated dual-tone chrysanthemum palettes (outer tip + inner ring)
    var palettes = [
      { outer: 0xffd038, inner: 0xff5438 }, // Molten gold & crimson
      { outer: 0x1eeaff, inner: 0x8a6bff }, // Electric cyan & twilight violet
      { outer: 0xff468c, inner: 0xffd462 }, // Hot magenta & gold
      { outer: 0x38ff9e, inner: 0x2ce4ff }, // Alpine emerald & aqua
      { outer: 0xff8a30, inner: 0xffe46b }  // Sunset amber & warm gold
    ];

    function spawnBurst(center, palIdx, seed, preAge, scaleMul) {
      var rng = mulberry32(seed || 1001);
      var pal = palettes[(palIdx || 0) % palettes.length];
      var cOuter = new THREE.Color(pal.outer);
      var cInner = new THREE.Color(pal.inner);
      var cCore = new THREE.Color(0xfff6dc);
      var sc = scaleMul || 1.0;

      var count = 110;
      var positions = new Float32Array(count * 3);
      var colors = new Float32Array(count * 3);
      var linePositions = new Float32Array(count * 2 * 3);
      var lineColors = new Float32Array(count * 2 * 3);
      var velocities = [];

      for (var i = 0; i < count; i++) {
        var u = rng() * 2 - 1;
        var theta = rng() * Math.PI * 2;
        var rHor = Math.sqrt(Math.max(0, 1 - u * u));
        var isOuter = i < 74;
        var spd = (isOuter ? (52 + rng() * 18) : (26 + rng() * 14)) * sc;
        velocities.push(
          new THREE.Vector3(
            rHor * Math.cos(theta) * spd,
            u * spd + 8 * sc,
            rHor * Math.sin(theta) * spd
          )
        );
        positions[i * 3] = center.x;
        positions[i * 3 + 1] = center.y;
        positions[i * 3 + 2] = center.z;

        var c = isOuter ? cOuter : cInner;
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;

        var lIdx = i * 6;
        lineColors[lIdx] = cCore.r * 0.45 + c.r * 0.55;
        lineColors[lIdx + 1] = cCore.g * 0.45 + c.g * 0.55;
        lineColors[lIdx + 2] = cCore.b * 0.45 + c.b * 0.55;
        lineColors[lIdx + 3] = c.r;
        lineColors[lIdx + 4] = c.g;
        lineColors[lIdx + 5] = c.b;
      }

      // 1. Saturated chrysanthemum star heads (NormalBlending keeps vivid chroma against bright sky)
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      var mat = new THREE.PointsMaterial({
        map: sparkTex,
        vertexColors: true,
        size: 9.2 * sc,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        fog: false
      });
      var points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      root.add(points);

      // 2. Luminous chrysanthemum streak trails radiating outward
      var lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
      lineGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
      var lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        fog: false
      });
      var lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.frustumCulled = false;
      root.add(lines);

      // 3. Soft coloured core flash bloom
      var coreHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sparkTex,
          color: pal.outer,
          transparent: true,
          opacity: 0.58,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false
        })
      );
      coreHalo.position.copy(center);
      coreHalo.scale.set(42 * sc, 42 * sc, 1);
      root.add(coreHalo);

      var b = {
        points: points,
        geo: geo,
        mat: mat,
        lines: lines,
        lineGeo: lineGeo,
        lineMat: lineMat,
        coreHalo: coreHalo,
        origin: center.clone(),
        velocities: velocities,
        scaleMul: sc,
        age: 0,
        life: 3.4
      };
      bursts.push(b);

      if (preAge && preAge > 0) {
        advanceBurst(b, preAge);
      }
    }

    function advanceBurst(b, dt) {
      b.age += dt;
      var t = b.age;
      var tTail = Math.max(0, t - 0.24);
      var pos = b.geo.attributes.position.array;
      var lPos = b.lineGeo.attributes.position.array;
      var dragHead = (1 - Math.exp(-t * 0.78)) / 0.78;
      var dragTail = (1 - Math.exp(-tTail * 0.78)) / 0.78;

      for (var i = 0; i < b.velocities.length; i++) {
        var v = b.velocities[i];
        var hx = b.origin.x + v.x * dragHead;
        var hy = b.origin.y + v.y * dragHead - 4.2 * t * t;
        var hz = b.origin.z + v.z * dragHead;

        var tx = b.origin.x + v.x * dragTail;
        var ty = b.origin.y + v.y * dragTail - 4.2 * tTail * tTail;
        var tz = b.origin.z + v.z * dragTail;

        pos[i * 3] = hx;
        pos[i * 3 + 1] = hy;
        pos[i * 3 + 2] = hz;

        var li = i * 6;
        lPos[li] = tx;
        lPos[li + 1] = ty;
        lPos[li + 2] = tz;
        lPos[li + 3] = hx;
        lPos[li + 4] = hy;
        lPos[li + 5] = hz;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.lineGeo.attributes.position.needsUpdate = true;

      var frac = clamp(b.age / b.life, 0, 1);
      var vis = clamp((1 - frac) * 1.35, 0, 1);
      b.mat.opacity = vis * 0.96;
      b.mat.size = lerp(9.8, 5.2, frac) * b.scaleMul;
      b.lineMat.opacity = vis * 0.92;
      b.coreHalo.material.opacity = clamp((1 - frac * 2.2) * 0.42, 0, 0.42);
      var hs = (24 + frac * 34) * b.scaleMul;
      b.coreHalo.scale.set(hs, hs, 1);
    }

    function disposeBurst(b) {
      root.remove(b.points);
      root.remove(b.lines);
      root.remove(b.coreHalo);
      b.geo.dispose();
      b.mat.dispose();
      b.lineGeo.dispose();
      b.lineMat.dispose();
      b.coreHalo.material.dispose();
    }

    function clear() {
      for (var i = 0; i < bursts.length; i++) disposeBurst(bursts[i]);
      bursts.length = 0;
      launchCooldown = 0;
      launchIdx = 0;
    }

    function stageCelebration(summitRunway) {
      clear();
      var bx = summitRunway.x;
      var by = summitRunway.y;
      var bz = summitRunway.zStart - 190;
      // 5 vibrant multi-colour bursts arcing across the left & upper twilight sky
      spawnBurst(new THREE.Vector3(bx - 120, by + 92, bz - 220), 2, 4101, 0.72, 1.18); // Magenta-gold
      spawnBurst(new THREE.Vector3(bx - 52,  by + 114, bz - 250), 1, 4202, 0.60, 1.24); // Electric cyan-violet
      spawnBurst(new THREE.Vector3(bx - 185, by + 70, bz - 210), 0, 4303, 0.80, 1.12); // Molten gold-crimson
      spawnBurst(new THREE.Vector3(bx - 88,  by + 58, bz - 275), 3, 4404, 0.52, 1.05); // Emerald-aqua
      spawnBurst(new THREE.Vector3(bx - 12,  by + 84, bz - 240), 4, 4505, 0.66, 1.08); // Sunset amber-gold
    }

    function update(dt, isVictory, summitRunway, onPop) {
      if (isVictory && summitRunway) {
        launchCooldown -= dt;
        if (launchCooldown <= 0) {
          launchIdx++;
          var bx = summitRunway.x - 160 + ((launchIdx * 57) % 210);
          var by = summitRunway.y + 58 + ((launchIdx * 29) % 58);
          var bz = summitRunway.zStart - 340 - ((launchIdx * 43) % 140);
          spawnBurst(new THREE.Vector3(bx, by, bz), launchIdx, 5000 + launchIdx * 97, 0, 1.12);
          launchCooldown = 0.78;
          if (onPop) onPop();
        }
      }

      for (var i = bursts.length - 1; i >= 0; i--) {
        var b = bursts[i];
        advanceBurst(b, dt);
        if (b.age >= b.life) {
          disposeBurst(b);
          bursts.splice(i, 1);
        }
      }
    }

    return {
      spawnBurst: spawnBurst,
      stageCelebration: stageCelebration,
      update: update,
      clear: clear
    };
  }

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
