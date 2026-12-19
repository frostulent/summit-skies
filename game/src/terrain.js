/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Procedural Dusk Terrain, Sky & Runways
   Builds the winding alpine canyon heightfield, vertex-colored mountain
   slopes and snow caps, distant peak silhouette ring, reflective river
   ribbon, instanced pine forest, drifting dusk clouds, custom shader sky
   dome with low sun glow, and both Valley & Summit runways.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  // ------------------------------------------------------------------------
  // Math & Deterministic Noise Utilities
  // ------------------------------------------------------------------------
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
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

  function hash2(ix, iz) {
    var n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function valueNoise2D(x, z) {
    var ix = Math.floor(x);
    var iz = Math.floor(z);
    var fx = x - ix;
    var fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx);
    var uz = fz * fz * (3 - 2 * fz);

    var a = hash2(ix, iz);
    var b = hash2(ix + 1, iz);
    var c = hash2(ix, iz + 1);
    var d = hash2(ix + 1, iz + 1);

    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  function fbm2D(x, z, octaves) {
    var sum = 0;
    var amp = 0.5;
    var freq = 1;
    var norm = 0;
    for (var i = 0; i < octaves; i++) {
      sum += amp * valueNoise2D(x * freq, z * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.04;
    }
    return sum / norm;
  }

  function ridged2D(x, z, octaves) {
    var sum = 0;
    var amp = 0.52;
    var freq = 1;
    var norm = 0;
    for (var i = 0; i < octaves; i++) {
      var n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.48;
      freq *= 2.1;
    }
    return sum / norm;
  }

  // ------------------------------------------------------------------------
  // Course & Runway Layout Constants
  // ------------------------------------------------------------------------
  var VALLEY_RUNWAY = {
    name: 'Valley Strip',
    x: 0,
    y: 26,
    zStart: 120,
    zEnd: -240,
    width: 38,
    length: 360
  };

  var SUMMIT_RUNWAY = {
    name: 'Summit Ridge Strip',
    x: 110,
    y: 318,
    zStart: -5620,
    zEnd: -6120,
    width: 44,
    length: 500
  };

  var SUN_DIRECTION = new THREE.Vector3(-0.24, 0.175, -0.955).normalize();

  // ------------------------------------------------------------------------
  // Analytical Canyon Spine Functions
  // ------------------------------------------------------------------------
  function getCanyonProgress(z) {
    return clamp((-260 - z) / (5420 - 260), 0, 1);
  }

  function getCanyonCenterX(z) {
    if (z >= -260) return VALLEY_RUNWAY.x;
    if (z <= -5420) return SUMMIT_RUNWAY.x;

    var t = getCanyonProgress(z);
    var env = Math.sin(t * Math.PI);
    var envSoft = env * env;
    var drift = lerp(VALLEY_RUNWAY.x, SUMMIT_RUNWAY.x, smoothstep(0, 1, t));
    var meander =
      env * 285 * Math.sin(t * Math.PI * 2.25) +
      envSoft * 82 * Math.sin(t * Math.PI * 4.4 + 0.4);
    return drift + meander;
  }

  function getCanyonHalfWidth(z) {
    var t = getCanyonProgress(z);
    // Open scenic U-shaped alpine valley early, tightening into an exciting gorge near rings 8-12
    var baseWidth = lerp(420, 215, smoothstep(0.08, 0.92, t));
    var breath = Math.sin(t * Math.PI * 5.0) * 28;
    // Open out panoramically at the summit plateau
    var summitOpen = smoothstep(-5280, -5620, z) * 140;
    return baseWidth + breath + summitOpen;
  }

  function getRiverCenterX(z) {
    var cx = getCanyonCenterX(z);
    // River flows beside the valley strip at start, then sweeps gracefully along the canyon floor
    var startOffset = (1 - smoothstep(-200, -760, z)) * -98;
    var wiggle = Math.sin(z * 0.0042) * 34 * smoothstep(-260, -800, z);
    return cx + startOffset + wiggle;
  }

  function getRiverElevation(z) {
    if (z > 100) return 15;
    var t = clamp((100 - z) / 5350, 0, 1);
    // Smooth alpine climb up the valley floor
    return 15 + 195 * Math.pow(t, 1.24);
  }

  function getCanyonFloorElevation(z) {
    return getRiverElevation(z) + 9;
  }

  // ------------------------------------------------------------------------
  // Master Heightfield Query: getHeightAt(x, z)
  // ------------------------------------------------------------------------
  function getHeightAt(x, z) {
    var cx = getCanyonCenterX(z);
    var rx = getRiverCenterX(z);
    var halfW = getCanyonHalfWidth(z);
    var riverY = getRiverElevation(z);
    var floorY = riverY + 9;

    var distCanyon = Math.abs(x - cx);
    var distRiver = Math.abs(x - rx);

    // Normalized distance across wide U-shaped alpine valley profile
    var wallNorm = clamp((distCanyon - 72) / Math.max(halfW, 130), 0, 2.8);
    var wallCurve = Math.pow(smoothstep(0, 1, wallNorm), 1.35);
    var outerRidge = smoothstep(0.55, 2.25, wallNorm);

    // Multi-scale alpine relief: rolling forested foothills + towering snow peaks further out
    var coarse = ridged2D(x * 0.00072 + 7.3, z * 0.00072 - 3.1, 4);
    var detail = fbm2D(x * 0.0028 - 4.2, z * 0.0028 + 9.4, 3);
    var foothill = (detail - 0.5) * 34;

    var northScale = lerp(0.84, 1.18, smoothstep(0, -5800, z));
    var mountainH =
      wallCurve * (92 + coarse * 195) * northScale +
      outerRidge * (185 + coarse * 330) * northScale +
      wallCurve * foothill;

    var h = floorY + mountainH;

    // Carve broad, deep riverbed so the reflective blue river ribbon gleams cleanly everywhere
    if (z > -5360) {
      var riverEndFade = 1 - smoothstep(-5050, -5360, z);
      var channelMask = (1 - smoothstep(26, 84, distRiver)) * riverEndFade;
      h = lerp(h, riverY - 12.5, channelMask);
    }

    // Flatten Valley Start Strip pad and smooth approach/departure apron
    var vdx = Math.abs(x - VALLEY_RUNWAY.x);
    var vdz = 0;
    if (z > VALLEY_RUNWAY.zStart) vdz = z - VALLEY_RUNWAY.zStart;
    else if (z < VALLEY_RUNWAY.zEnd) vdz = VALLEY_RUNWAY.zEnd - z;

    if (vdx < 120 && vdz < 150) {
      var vMaskX = 1 - smoothstep(VALLEY_RUNWAY.width * 0.65, 102, vdx);
      var vMaskZ = 1 - smoothstep(26, 135, vdz);
      var vMask = vMaskX * vMaskZ;
      h = lerp(h, VALLEY_RUNWAY.y, vMask);
    }

    // Build dramatic elevated Summit Plateau & Runway mesa with open sunset vista ahead
    var sdx = Math.abs(x - SUMMIT_RUNWAY.x);
    var sdz = 0;
    if (z > SUMMIT_RUNWAY.zStart) sdz = z - SUMMIT_RUNWAY.zStart;
    else if (z < SUMMIT_RUNWAY.zEnd) sdz = SUMMIT_RUNWAY.zEnd - z;

    if (z < -5150 && sdx < 420 && sdz < 440) {
      var plateauX = 1 - smoothstep(65, 340, sdx);
      var plateauZ = 1 - smoothstep(45, 380, sdz);
      var plateauMask = plateauX * plateauZ;
      var plateauTarget = SUMMIT_RUNWAY.y - 8 + (detail - 0.5) * 16;
      h = lerp(h, Math.max(h, plateauTarget), plateauMask * 0.85);

      var padX = 1 - smoothstep(SUMMIT_RUNWAY.width * 0.72, 128, sdx);
      var padZ = 1 - smoothstep(30, 160, sdz);
      var padMask = padX * padZ;
      h = lerp(h, SUMMIT_RUNWAY.y, padMask);
    }

    // Keep northern horizon beyond summit open in the center while flanking peaks frame the sunset
    if (z < -6220) {
      var backFade = smoothstep(-6220, -6720, z);
      var flankMask = smoothstep(140, 620, Math.abs(x - SUMMIT_RUNWAY.x));
      h = lerp(h, SUMMIT_RUNWAY.y - 120, backFade * (1 - flankMask) * 0.65);
      h += backFade * flankMask * (190 + coarse * 290);
    }

    return h;
  }

  function getNormalAt(x, z) {
    var e = 8.0;
    var hL = getHeightAt(x - e, z);
    var hR = getHeightAt(x + e, z);
    var hD = getHeightAt(x, z - e);
    var hU = getHeightAt(x, z + e);
    return new THREE.Vector3(hL - hR, 2 * e, hD - hU).normalize();
  }

  function isOnRunway(x, z, runway, marginX, marginZ) {
    var mx = marginX || 0;
    var mz = marginZ || 0;
    return (
      Math.abs(x - runway.x) <= runway.width * 0.5 + mx &&
      z <= runway.zStart + mz &&
      z >= runway.zEnd - mz
    );
  }

  // ------------------------------------------------------------------------
  // Procedural Textures (CanvasTexture — zero external images)
  // ------------------------------------------------------------------------
  function createSunGlowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
    grad.addColorStop(0.0, 'rgba(255, 252, 232, 1.0)');
    grad.addColorStop(0.14, 'rgba(255, 224, 152, 0.92)');
    grad.addColorStop(0.36, 'rgba(255, 154, 74, 0.44)');
    grad.addColorStop(0.68, 'rgba(232, 92, 74, 0.14)');
    grad.addColorStop(1.0, 'rgba(180, 60, 80, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createRunwayTexture(labelNum, accentHex) {
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 2048;
    var ctx = canvas.getContext('2d');

    // Asphalt base
    ctx.fillStyle = '#252a36';
    ctx.fillRect(0, 0, 512, 2048);

    // Subtle aggregate grain & tire rubber marks
    var rng = mulberry32(4207);
    for (var i = 0; i < 4200; i++) {
      var gx = rng() * 512;
      var gy = rng() * 2048;
      var shade = 30 + Math.floor(rng() * 28);
      ctx.fillStyle = 'rgb(' + shade + ',' + (shade + 3) + ',' + (shade + 10) + ')';
      ctx.fillRect(gx, gy, 3, 5);
    }

    // Touchdown rubber streaks
    var rubberGrad = ctx.createLinearGradient(0, 1450, 0, 1850);
    rubberGrad.addColorStop(0, 'rgba(12, 14, 20, 0)');
    rubberGrad.addColorStop(0.5, 'rgba(12, 14, 20, 0.42)');
    rubberGrad.addColorStop(1, 'rgba(12, 14, 20, 0)');
    ctx.fillStyle = rubberGrad;
    ctx.fillRect(156, 1450, 54, 400);
    ctx.fillRect(302, 1450, 54, 400);

    // Edge stripes
    ctx.fillStyle = 'rgba(238, 244, 252, 0.85)';
    ctx.fillRect(22, 18, 10, 2012);
    ctx.fillRect(480, 18, 10, 2012);

    // Piano-key threshold markings at both ends
    ctx.fillStyle = '#eef4fc';
    for (var k = 0; k < 8; k++) {
      var kx = 54 + k * 52;
      if (k === 3 || k === 4) {
        kx += k === 3 ? -8 : 8;
      }
      ctx.fillRect(kx, 34, 26, 108);
      ctx.fillRect(kx, 1906, 26, 108);
    }

    // Center dashed line
    ctx.fillStyle = '#f5f8fc';
    for (var y = 270; y < 1760; y += 112) {
      ctx.fillRect(249, y, 14, 62);
    }

    // Aiming point blocks
    ctx.fillRect(110, 1520, 52, 130);
    ctx.fillRect(350, 1520, 52, 130);
    ctx.fillRect(110, 398, 52, 130);
    ctx.fillRect(350, 398, 52, 130);

    // Runway heading designation
    ctx.save();
    ctx.fillStyle = accentHex || '#ffd778';
    ctx.font = 'bold 92px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelNum || '36', 256, 1805);
    ctx.restore();

    var tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ------------------------------------------------------------------------
  // Dusk Sky Dome Shader
  // ------------------------------------------------------------------------
  function createSkyDome() {
    var skyGeo = new THREE.SphereGeometry(9400, 40, 28);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: SUN_DIRECTION.clone() },
        uZenith: { value: new THREE.Color(0x131636) },
        uMidSky: { value: new THREE.Color(0x4b2c5c) },
        uHorizon: { value: new THREE.Color(0xd86b4a) },
        uSunGlow: { value: new THREE.Color(0xffbd63) },
        uGround: { value: new THREE.Color(0x1f192d) }
      },
      vertexShader: [
        'varying vec3 vWorldDir;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldDir = normalize(position);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uSunDir;',
        'uniform vec3 uZenith;',
        'uniform vec3 uMidSky;',
        'uniform vec3 uHorizon;',
        'uniform vec3 uSunGlow;',
        'uniform vec3 uGround;',
        'varying vec3 vWorldDir;',
        'float starHash(vec2 p) {',
        '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
        '}',
        'void main() {',
        '  vec3 d = normalize(vWorldDir);',
        '  float h = clamp(d.y, -0.25, 1.0);',
        '  vec3 col;',
        '  if (h >= 0.0) {',
        '    float lowBand = smoothstep(0.0, 0.24, h);',
        '    float highBand = smoothstep(0.18, 0.78, h);',
        '    col = mix(uHorizon, uMidSky, lowBand);',
        '    col = mix(col, uZenith, highBand);',
        '  } else {',
        '    col = mix(uHorizon, uGround, smoothstep(0.0, -0.22, h));',
        '  }',
        '  float sunDot = max(dot(d, normalize(uSunDir)), 0.0);',
        '  float mieWide = pow(sunDot, 5.0) * 0.45;',
        '  float mieTight = pow(sunDot, 42.0) * 0.72;',
        '  float sunDisc = smoothstep(0.9983, 0.9994, sunDot);',
        '  col += uSunGlow * (mieWide + mieTight);',
        '  col = mix(col, vec3(1.0, 0.97, 0.86), sunDisc);',
        '  // Subtle twilight stars high in the dusk zenith',
        '  if (d.y > 0.28) {',
        '    vec2 grid = floor(d.xz / (d.y + 0.15) * 145.0);',
        '    float s = starHash(grid);',
        '    if (s > 0.9945) {',
        '      float twinkle = (s - 0.9945) / 0.0055;',
        '      col += vec3(0.85, 0.92, 1.0) * twinkle * smoothstep(0.28, 0.65, d.y) * 0.55;',
        '    }',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });

    var mesh = new THREE.Mesh(skyGeo, skyMat);
    mesh.renderOrder = -10;
    return mesh;
  }

  // ------------------------------------------------------------------------
  // Main Heightfield Mountain Valley Mesh
  // ------------------------------------------------------------------------
  function createValleyMesh() {
    var width = 4400;
    var depth = 7600;
    var segX = 148;
    var segZ = 210;

    var geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    var pos = geo.attributes.position;
    var count = pos.count;
    var zOffset = -3050; // Covers z from +750 to -6850

    for (var i = 0; i < count; i++) {
      var vx = pos.getX(i);
      var vz = pos.getZ(i) + zOffset;
      var vy = getHeightAt(vx, vz);
      pos.setXYZ(i, vx, vy, vz);
    }

    geo.computeVertexNormals();
    var norm = geo.attributes.normal;
    var colors = new Float32Array(count * 3);

    // Rich dusk alpine vertex color palette (saturated greens, dark pine slopes, slate rock, snow caps)
    var cBank = new THREE.Color(0x3f6142);
    var cValley = new THREE.Color(0x2d6b3b);
    var cPine = new THREE.Color(0x183c2b);
    var cAlpine = new THREE.Color(0x464e44);
    var cRock = new THREE.Color(0x63616c);
    var cCliff = new THREE.Color(0x4c4857);
    var cSnow = new THREE.Color(0xf2f4ff);
    var cSnowWarm = new THREE.Color(0xffdfd2);
    var tmp = new THREE.Color();

    for (var j = 0; j < count; j++) {
      var x = pos.getX(j);
      var y = pos.getY(j);
      var z = pos.getZ(j);
      var ny = norm.getY(j);
      var nx = norm.getX(j);
      var slope = 1 - clamp(ny, 0, 1);

      var riverY = getRiverElevation(z);
      var aboveRiver = y - riverY;
      var n = valueNoise2D(x * 0.0085, z * 0.0085);
      var nFine = valueNoise2D(x * 0.025 + 11.2, z * 0.025 - 7.1);

      // Base vegetation gradient by elevation above canyon floor
      if (aboveRiver < 22) {
        tmp.copy(cBank).lerp(cValley, smoothstep(-2, 22, aboveRiver));
      } else if (aboveRiver < 155) {
        tmp.copy(cValley).lerp(cPine, smoothstep(22, 130, aboveRiver));
      } else {
        tmp.copy(cPine).lerp(cAlpine, smoothstep(155, 250, aboveRiver));
      }

      // Steep rocky slopes expose granite & warm slate
      var rockMask = smoothstep(0.22, 0.48, slope + (n - 0.5) * 0.14);
      tmp.lerp(slope > 0.52 ? cCliff : cRock, rockMask);

      // High altitude snow caps (visible across upper ridges & flanking alpine summits)
      var snowLine = 285 + (n - 0.5) * 65 - smoothstep(-2200, -5600, z) * 20;
      var snowMask = smoothstep(snowLine, snowLine + 72, y) * (1 - smoothstep(0.36, 0.58, slope));
      if (snowMask > 0.01) {
        var sunFace = clamp(-nx * 0.4 + 0.5, 0, 1);
        var snowTint = tmp.clone().copy(cSnow).lerp(cSnowWarm, sunFace * 0.48);
        tmp.lerp(snowTint, snowMask);
      }

      // Subtle micro-variation so low-poly facets feel organic
      var micro = 0.92 + nFine * 0.16;
      colors[j * 3] = clamp(tmp.r * micro, 0, 1);
      colors[j * 3 + 1] = clamp(tmp.g * micro, 0, 1);
      colors[j * 3 + 2] = clamp(tmp.b * micro, 0, 1);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true
    });

    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  // ------------------------------------------------------------------------
  // Distant Monumental Snow Peaks Ring (Horizon Majesty)
  // ------------------------------------------------------------------------
  function createDistantPeaks() {
    var group = new THREE.Group();
    var rng = mulberry32(99173);

    var peakMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.05,
      flatShading: true
    });

    // Place 42 towering jagged peaks around the outer horizon, concentrated north (-Z)
    var numPeaks = 42;
    for (var i = 0; i < numPeaks; i++) {
      var angle = (i / numPeaks) * Math.PI * 2 + (rng() - 0.5) * 0.12;
      var dist = 3400 + rng() * 2400;
      var px = Math.sin(angle) * dist * 1.1;
      var pz = -2900 + Math.cos(angle) * (dist * 1.38);

      // Keep clear of the valley corridor itself
      if (Math.abs(px - getCanyonCenterX(clamp(pz, -6200, 300))) < 1400 && pz > -6500 && pz < 700) {
        continue;
      }

      var radius = 580 + rng() * 640;
      var height = 780 + rng() * 980;
      var sides = 5 + Math.floor(rng() * 3);

      var cone = new THREE.ConeGeometry(radius, height, sides, 3);
      var pAttr = cone.attributes.position;
      var cArr = new Float32Array(pAttr.count * 3);
      var baseCol = new THREE.Color(0x2e2e44);
      var midCol = new THREE.Color(0x5d566d);
      var snowCol = new THREE.Color(0xf6e6e4);
      var col = new THREE.Color();

      for (var v = 0; v < pAttr.count; v++) {
        var vx = pAttr.getX(v);
        var vy = pAttr.getY(v);
        var vz = pAttr.getZ(v);
        var hNorm = (vy + height * 0.5) / height;

        // Craggy asymmetry
        if (hNorm > 0.1 && hNorm < 0.98) {
          var jag = 1 + (hash2(vx * 0.01 + i, vz * 0.01) - 0.5) * 0.28;
          pAttr.setXYZ(v, vx * jag, vy, vz * jag);
        }

        if (hNorm < 0.45) {
          col.copy(baseCol).lerp(midCol, hNorm / 0.45);
        } else {
          col.copy(midCol).lerp(snowCol, smoothstep(0.45, 0.72, hNorm));
        }
        cArr[v * 3] = col.r;
        cArr[v * 3 + 1] = col.g;
        cArr[v * 3 + 2] = col.b;
      }

      cone.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
      cone.computeVertexNormals();

      var peak = new THREE.Mesh(cone, peakMat);
      peak.position.set(px, height * 0.42 - 30, pz);
      peak.rotation.y = rng() * Math.PI * 2;
      group.add(peak);
    }

    return group;
  }

  // ------------------------------------------------------------------------
  // Reflective Blue River Ribbon Along Canyon Floor
  // ------------------------------------------------------------------------
  function createRiverRibbon() {
    var segs = 220;
    var zStart = 650;
    var zEnd = -5260;

    var positions = [];
    var uvs = [];
    var indices = [];

    for (var i = 0; i <= segs; i++) {
      var t = i / segs;
      var z = lerp(zStart, zEnd, t);
      var cx = getRiverCenterX(z);
      var y = getRiverElevation(z) + 1.2;
      var halfW = lerp(42, 26, t) + Math.sin(t * Math.PI * 10) * 5;

      positions.push(cx - halfW, y, z);
      positions.push(cx + halfW, y, z);

      uvs.push(0, t * 48);
      uvs.push(1, t * 48);

      if (i < segs) {
        var row = i * 2;
        // Counter-clockwise winding facing +Y so the river surface is visible from above
        indices.push(row, row + 1, row + 2);
        indices.push(row + 1, row + 3, row + 2);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // Subtle procedural water ripple texture
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0.0, '#1c4f7a');
    grad.addColorStop(0.22, '#2d78b2');
    grad.addColorStop(0.5, '#58a8da');
    grad.addColorStop(0.78, '#2d78b2');
    grad.addColorStop(1.0, '#1c4f7a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = 'rgba(255, 224, 178, 0.22)';
    var rng = mulberry32(8123);
    for (var r = 0; r < 140; r++) {
      var rx = 28 + rng() * 200;
      var ry = rng() * 256;
      ctx.fillRect(rx, ry, 10 + rng() * 26, 2);
    }

    var waterTex = new THREE.CanvasTexture(canvas);
    waterTex.wrapS = THREE.RepeatWrapping;
    waterTex.wrapT = THREE.RepeatWrapping;
    waterTex.encoding = THREE.sRGBEncoding;

    var mat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0x45b8f5,
      emissive: 0x1a5686,
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.72,
      transparent: true,
      opacity: 0.96
    });

    var mesh = new THREE.Mesh(geo, mat);
    return { mesh: mesh, texture: waterTex };
  }

  // ------------------------------------------------------------------------
  // Instanced Pine Forest (3-Tier Cones + Trunks)
  // ------------------------------------------------------------------------
  function buildMergedPineFoliageGeo() {
    // Merge 3 stacked low-poly cones into a single BufferGeometry
    var tiers = [
      { r: 4.1, h: 7.4, y: 5.8 },
      { r: 3.1, h: 6.4, y: 9.6 },
      { r: 1.9, h: 5.0, y: 13.0 }
    ];

    var posList = [];
    var normList = [];

    for (var t = 0; t < tiers.length; t++) {
      var g = new THREE.ConeGeometry(tiers[t].r, tiers[t].h, 6, 1);
      g.translate(0, tiers[t].y, 0);
      var nonIdx = g.toNonIndexed();
      nonIdx.computeVertexNormals();
      var p = nonIdx.attributes.position.array;
      var n = nonIdx.attributes.normal.array;
      for (var k = 0; k < p.length; k++) {
        posList.push(p[k]);
        normList.push(n[k]);
      }
      g.dispose();
      nonIdx.dispose();
    }

    var merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normList, 3));
    return merged;
  }

  function createPineForest() {
    var rng = mulberry32(20261219);
    var placements = [];
    var maxTrees = 4600;
    var attempts = 0;

    while (placements.length < maxTrees && attempts < 28000) {
      attempts++;
      var z = lerp(420, -6260, rng());
      var cx = getCanyonCenterX(z);
      var halfW = getCanyonHalfWidth(z);

      // Cluster pines richly along the riverbanks, valley benches & foothills
      var side = rng() < 0.5 ? -1 : 1;
      var spread = 28 + Math.pow(rng(), 0.72) * (halfW + 620);
      var x = cx + side * spread;

      // Keep clear of river channel
      if (z > -5300 && Math.abs(x - getRiverCenterX(z)) < 50) continue;

      // Keep generous clearance around both runways
      if (isOnRunway(x, z, VALLEY_RUNWAY, 36, 95)) continue;
      if (isOnRunway(x, z, SUMMIT_RUNWAY, 42, 110)) continue;

      var y = getHeightAt(x, z);
      var riverY = getRiverElevation(z);

      // Timberline limits: above river, below snowline
      if (y < riverY + 3.0 || y > 336) continue;

      var normal = getNormalAt(x, z);
      if (normal.y < 0.64) continue; // Too steep for pines

      var scale = 0.85 + rng() * 1.15;
      // Slightly smaller krummholz pines near high timberline
      if (y > 295) scale *= 0.78;

      placements.push({
        x: x,
        y: y - 0.7,
        z: z,
        scale: scale,
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.08,
        tiltZ: (rng() - 0.5) * 0.08,
        hueShift: rng()
      });
    }

    var count = placements.length;
    var trunkGeo = new THREE.CylinderGeometry(0.45, 0.78, 4.2, 5);
    trunkGeo.translate(0, 2.0, 0);
    var trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4b3428,
      roughness: 0.95,
      flatShading: true
    });

    var foliageGeo = buildMergedPineFoliageGeo();
    var foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true
    });

    var trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    var foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, count);

    var dummy = new THREE.Object3D();
    var cA = new THREE.Color(0x163829);
    var cB = new THREE.Color(0x234f36);
    var cC = new THREE.Color(0x1d4039);
    var col = new THREE.Color();

    for (var i = 0; i < count; i++) {
      var p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
      dummy.scale.set(p.scale, p.scale * (0.95 + p.hueShift * 0.25), p.scale);
      dummy.updateMatrix();

      trunkMesh.setMatrixAt(i, dummy.matrix);
      foliageMesh.setMatrixAt(i, dummy.matrix);

      if (p.hueShift < 0.5) {
        col.copy(cA).lerp(cB, p.hueShift * 2);
      } else {
        col.copy(cB).lerp(cC, (p.hueShift - 0.5) * 2);
      }
      foliageMesh.setColorAt(i, col);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;

    var group = new THREE.Group();
    group.add(trunkMesh);
    group.add(foliageMesh);
    return group;
  }

  // ------------------------------------------------------------------------
  // Drifting Dusk Cloud Puffs
  // ------------------------------------------------------------------------
  function createCloudBank() {
    var group = new THREE.Group();
    var rng = mulberry32(55109);
    var clouds = [];

    // Shared vertex-colored puff geometry: warm apricot belly, soft lavender top
    var puffGeo = new THREE.IcosahedronGeometry(1, 1);
    var pAttr = puffGeo.attributes.position;
    var cArr = new Float32Array(pAttr.count * 3);
    var colTop = new THREE.Color(0xf6dce8);
    var colMid = new THREE.Color(0xf8b98a);
    var colBot = new THREE.Color(0x9a637c);
    var tmp = new THREE.Color();

    for (var v = 0; v < pAttr.count; v++) {
      var vy = pAttr.getY(v);
      if (vy >= 0) {
        tmp.copy(colMid).lerp(colTop, clamp(vy, 0, 1));
      } else {
        tmp.copy(colMid).lerp(colBot, clamp(-vy, 0, 1));
      }
      cArr[v * 3] = tmp.r;
      cArr[v * 3 + 1] = tmp.g;
      cArr[v * 3 + 2] = tmp.b;
    }
    puffGeo.setAttribute('color', new THREE.BufferAttribute(cArr, 3));

    var cloudMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.78,
      flatShading: true
    });

    for (var i = 0; i < 54; i++) {
      var cluster = new THREE.Group();
      var lobes = 4 + Math.floor(rng() * 4);
      for (var l = 0; l < lobes; l++) {
        var puff = new THREE.Mesh(puffGeo, cloudMat);
        var sx = 32 + rng() * 48;
        var sy = 12 + rng() * 18;
        var sz = 24 + rng() * 38;
        puff.scale.set(sx, sy, sz);
        puff.position.set(
          (rng() - 0.5) * 95,
          (rng() - 0.4) * 16,
          (rng() - 0.5) * 62
        );
        cluster.add(puff);
      }

      var cz = lerp(250, -6450, rng());
      var cx = getCanyonCenterX(cz) + (rng() - 0.5) * 2200;
      var baseAlt = getCanyonFloorElevation(cz) + 235 + rng() * 260;

      cluster.position.set(cx, baseAlt, cz);
      group.add(cluster);
      clouds.push({
        mesh: cluster,
        baseX: cx,
        speed: 4.5 + rng() * 6.5,
        bobPhase: rng() * Math.PI * 2
      });
    }

    return { group: group, clouds: clouds };
  }

  // ------------------------------------------------------------------------
  // Runways, Edge Lights, Windsocks, Hangar & Summit Guiding Pillar
  // ------------------------------------------------------------------------
  function createWindsock() {
    var root = new THREE.Group();
    var poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe8, roughness: 0.6 });
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8.5, 6), poleMat);
    pole.position.y = 4.25;
    root.add(pole);

    var pivot = new THREE.Group();
    pivot.position.set(0, 8.2, 0);
    root.add(pivot);

    // Alternating orange & white sock cones
    var orangeMat = new THREE.MeshStandardMaterial({
      color: 0xff5a22,
      emissive: 0x551806,
      roughness: 0.7
    });
    var whiteMat = new THREE.MeshStandardMaterial({
      color: 0xf6f8fc,
      roughness: 0.7
    });

    for (var s = 0; s < 4; s++) {
      var r0 = 0.72 - s * 0.11;
      var r1 = 0.61 - s * 0.11;
      var seg = new THREE.Mesh(
        new THREE.CylinderGeometry(r1, r0, 1.15, 8, 1, true),
        s % 2 === 0 ? orangeMat : whiteMat
      );
      seg.rotation.z = -Math.PI / 2;
      seg.position.x = 0.7 + s * 1.1;
      pivot.add(seg);
    }

    return { root: root, pivot: pivot };
  }

  function createRunwayStructure(cfg, isSummit) {
    var group = new THREE.Group();
    var midZ = (cfg.zStart + cfg.zEnd) * 0.5;

    // Slight gravel apron beneath asphalt
    var apronGeo = new THREE.BoxGeometry(cfg.width + 14, 1.4, cfg.length + 24);
    var apronMat = new THREE.MeshStandardMaterial({ color: 0x3b3e47, roughness: 0.96 });
    var apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(cfg.x, cfg.y - 0.65, midZ);
    group.add(apron);

    // Asphalt runway surface with procedural markings
    var tex = createRunwayTexture('36', isSummit ? '#52f0ff' : '#ffd87a');
    var deckGeo = new THREE.PlaneGeometry(cfg.width, cfg.length);
    deckGeo.rotateX(-Math.PI / 2);
    var deckMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.84,
      metalness: 0.06
    });
    var deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(cfg.x, cfg.y + 0.14, midZ);
    group.add(deck);

    // Runway edge lights along both sides
    var lightCountPerSide = Math.floor(cfg.length / 32) + 1;
    var postGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.9, 5);
    var postMat = new THREE.MeshStandardMaterial({ color: 0x303848, roughness: 0.7 });
    var bulbGeo = new THREE.SphereGeometry(0.46, 8, 6);
    var bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    var totalLights = lightCountPerSide * 2 + 12;
    var posts = new THREE.InstancedMesh(postGeo, postMat, totalLights);
    var bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, totalLights);

    var dummy = new THREE.Object3D();
    var cEdge = new THREE.Color(isSummit ? 0x52f2ff : 0xffca63);
    var cThresh = new THREE.Color(0x46ff9e);
    var cEnd = new THREE.Color(0xff4c5e);
    var idx = 0;

    for (var i = 0; i < lightCountPerSide; i++) {
      var lz = lerp(cfg.zStart - 4, cfg.zEnd + 4, i / (lightCountPerSide - 1));
      for (var side = -1; side <= 1; side += 2) {
        var lx = cfg.x + side * (cfg.width * 0.5 + 1.8);
        dummy.position.set(lx, cfg.y + 0.45, lz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(lx, cfg.y + 1.05, lz);
        dummy.updateMatrix();
        bulbs.setMatrixAt(idx, dummy.matrix);
        bulbs.setColorAt(idx, cEdge);
        idx++;
      }
    }

    // Green approach threshold bar (south end, zStart) and red end bar (north end, zEnd)
    for (var b = 0; b < 6; b++) {
      var bx = cfg.x + lerp(-cfg.width * 0.42, cfg.width * 0.42, b / 5);

      dummy.position.set(bx, cfg.y + 0.45, cfg.zStart + 2.2);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(bx, cfg.y + 1.05, cfg.zStart + 2.2);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
      bulbs.setColorAt(idx, cThresh);
      idx++;

      dummy.position.set(bx, cfg.y + 0.45, cfg.zEnd - 2.2);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(bx, cfg.y + 1.05, cfg.zEnd - 2.2);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
      bulbs.setColorAt(idx, cEnd);
      idx++;
    }

    posts.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    group.add(posts);
    group.add(bulbs);

    // Windsock beside runway
    var sock = createWindsock();
    sock.root.position.set(cfg.x + cfg.width * 0.5 + 11, cfg.y, cfg.zStart - 34);
    group.add(sock.root);

    // Small scenic timber hangar / alpine station beside the strip
    var hutGroup = new THREE.Group();
    var hutBody = new THREE.Mesh(
      new THREE.BoxGeometry(16, 6.2, 22),
      new THREE.MeshStandardMaterial({ color: isSummit ? 0xd9dee8 : 0x8d5738, roughness: 0.85 })
    );
    hutBody.position.y = 3.1;
    hutGroup.add(hutBody);

    var roof = new THREE.Mesh(
      new THREE.ConeGeometry(14.5, 4.2, 4),
      new THREE.MeshStandardMaterial({ color: isSummit ? 0xc2353d : 0x3b4858, roughness: 0.78 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.0, 1.0, 1.32);
    roof.position.y = 8.1;
    hutGroup.add(roof);

    // Warm lit hangar windows
    var winMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    var win = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), winMat);
    win.rotation.y = -Math.PI / 2;
    win.position.set(-8.08, 3.6, 0);
    hutGroup.add(win);

    hutGroup.position.set(cfg.x + cfg.width * 0.5 + 24, cfg.y, midZ + 45);
    group.add(hutGroup);

    // Beacon tower with glowing rotating top light
    var towerMat = new THREE.MeshStandardMaterial({ color: 0xcfd7e6, roughness: 0.6 });
    var tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.1, 16, 6), towerMat);
    tower.position.set(cfg.x - cfg.width * 0.5 - 12, cfg.y + 8, cfg.zStart - 22);
    group.add(tower);

    var beaconOrb = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 10, 8),
      new THREE.MeshBasicMaterial({ color: isSummit ? 0x52f2ff : 0xffc85a })
    );
    beaconOrb.position.set(cfg.x - cfg.width * 0.5 - 12, cfg.y + 16.5, cfg.zStart - 22);
    group.add(beaconOrb);

    // Summit Runway Guiding Light Pillar (activates brilliantly after Ring 12)
    var summitPillar = null;
    if (isSummit) {
      summitPillar = new THREE.Group();
      summitPillar.position.set(cfg.x, cfg.y, cfg.zStart - 60);

      var beamOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(16, 26, 900, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x4af0ff,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      beamOuter.position.y = 450;
      summitPillar.add(beamOuter);

      var beamCore = new THREE.Mesh(
        new THREE.CylinderGeometry(4.5, 9, 900, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd778,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      beamCore.position.y = 450;
      summitPillar.add(beamCore);

      // Pulsing ground approach halo rings
      var haloMat = new THREE.MeshBasicMaterial({
        color: 0x56f5ff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var halo = new THREE.Mesh(new THREE.RingGeometry(24, 30, 32), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 1.6;
      summitPillar.add(halo);

      // Subtle visibility from afar even before all rings done; blooms when active
      summitPillar.userData = {
        beamOuter: beamOuter,
        beamCore: beamCore,
        halo: halo,
        active: false
      };
      beamOuter.material.opacity = 0.045;
      beamCore.material.opacity = 0.075;
      halo.material.opacity = 0.22;

      group.add(summitPillar);
    }

    return {
      group: group,
      windsock: sock,
      beaconOrb: beaconOrb,
      summitPillar: summitPillar
    };
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createTerrain(scene)
  // ------------------------------------------------------------------------
  SS.createTerrain = function (scene) {
    // Warm dusk atmospheric fog — calibrated for rich color depth without washing out the valley
    scene.fog = new THREE.FogExp2(0x5c3c56, 0.000118);

    // Dusk Lighting Rig
    var hemiLight = new THREE.HemisphereLight(0xc286b8, 0x1c3234, 0.78);
    scene.add(hemiLight);

    // Primary low golden sun directional light
    var sunLight = new THREE.DirectionalLight(0xffb15e, 1.75);
    sunLight.position.copy(SUN_DIRECTION).multiplyScalar(3200);
    scene.add(sunLight);

    // Warm twilight rose-amber bounce fill from rear-right so the aircraft & pine slopes pop
    var fillLight = new THREE.DirectionalLight(0xf69c9e, 0.58);
    fillLight.position.set(1400, 1200, 1800);
    scene.add(fillLight);

    // Sky Dome + Additive Sun Glow Sprite
    var skyDome = createSkyDome();
    scene.add(skyDome);

    var sunSpriteMat = new THREE.SpriteMaterial({
      map: createSunGlowTexture(),
      color: 0xffd28c,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(2200, 2200, 1);
    scene.add(sunSprite);

    // Mountain Valley & Horizon Peaks
    var valleyMesh = createValleyMesh();
    scene.add(valleyMesh);

    var distantPeaks = createDistantPeaks();
    scene.add(distantPeaks);

    // Winding Reflective River
    var river = createRiverRibbon();
    scene.add(river.mesh);

    // Instanced Pine Forest
    var forest = createPineForest();
    scene.add(forest);

    // Drifting Dusk Cloud Puffs
    var cloudBank = createCloudBank();
    scene.add(cloudBank.group);

    // Valley & Summit Runways
    var valleyStrip = createRunwayStructure(VALLEY_RUNWAY, false);
    scene.add(valleyStrip.group);

    var summitStrip = createRunwayStructure(SUMMIT_RUNWAY, true);
    scene.add(summitStrip.group);

    var summitActive = false;

    function setSummitBeaconActive(active) {
      summitActive = !!active;
    }

    function update(dt, elapsedTime, cameraPos, windStrength) {
      // Keep sky dome & sun sprite anchored around camera for infinite horizon
      if (cameraPos) {
        skyDome.position.copy(cameraPos);
        sunSprite.position
          .copy(cameraPos)
          .addScaledVector(SUN_DIRECTION, 8200);
      }

      // River flow shimmer
      river.texture.offset.y -= dt * 0.28;

      // Drift clouds slowly eastward across the canyon
      var clouds = cloudBank.clouds;
      for (var i = 0; i < clouds.length; i++) {
        var c = clouds[i];
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > c.baseX + 1600) {
          c.mesh.position.x -= 3200;
        }
        c.mesh.position.y += Math.sin(elapsedTime * 0.4 + c.bobPhase) * dt * 0.6;
      }

      // Animate windsocks with breeze + gusts
      var gust = windStrength || 0;
      var sockSwing = Math.sin(elapsedTime * 3.4) * 0.14 + gust * 0.04;
      valleyStrip.windsock.pivot.rotation.y = 0.55 + sockSwing;
      summitStrip.windsock.pivot.rotation.y = 1.15 + sockSwing * 1.4;

      // Pulse runway beacons
      var pulse = 0.8 + 0.35 * Math.sin(elapsedTime * 5.2);
      valleyStrip.beaconOrb.scale.setScalar(pulse);
      summitStrip.beaconOrb.scale.setScalar(summitActive ? 1.1 + 0.45 * Math.sin(elapsedTime * 7.5) : pulse);

      // Animate summit guiding light pillar
      if (summitStrip.summitPillar) {
        var ud = summitStrip.summitPillar.userData;
        var targetOuter = summitActive ? 0.18 + 0.05 * Math.sin(elapsedTime * 3.2) : 0.045;
        var targetCore = summitActive ? 0.32 + 0.09 * Math.sin(elapsedTime * 4.6) : 0.075;
        var targetHalo = summitActive ? 0.62 + 0.2 * Math.sin(elapsedTime * 4.0) : 0.20;
        ud.beamOuter.material.opacity = lerp(ud.beamOuter.material.opacity, targetOuter, clamp(dt * 4, 0, 1));
        ud.beamCore.material.opacity = lerp(ud.beamCore.material.opacity, targetCore, clamp(dt * 4, 0, 1));
        ud.halo.material.opacity = lerp(ud.halo.material.opacity, targetHalo, clamp(dt * 4, 0, 1));
        var hScale = summitActive ? 1.0 + 0.16 * Math.sin(elapsedTime * 3.5) : 1.0;
        ud.halo.scale.set(hScale, hScale, 1);
      }
    }

    return {
      VALLEY_RUNWAY: VALLEY_RUNWAY,
      SUMMIT_RUNWAY: SUMMIT_RUNWAY,
      SUN_DIRECTION: SUN_DIRECTION,
      getCanyonCenterX: getCanyonCenterX,
      getCanyonHalfWidth: getCanyonHalfWidth,
      getRiverCenterX: getRiverCenterX,
      getRiverElevation: getRiverElevation,
      getCanyonFloorElevation: getCanyonFloorElevation,
      getHeightAt: getHeightAt,
      getNormalAt: getNormalAt,
      isOnRunway: isOnRunway,
      setSummitBeaconActive: setSummitBeaconActive,
      update: update
    };
  };
})();
