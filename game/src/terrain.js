/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Procedural Dusk Terrain, Soft Clouds & Storm Front
   Builds the winding alpine canyon heightfield with stratified rock & meadow
   patchwork, crisp high-altitude snow caps, distant horizon peaks, reflective
   sunset river with rocky/sandy banks, dense grounded instanced pine forest,
   soft billboard sprite clouds (zero geometry clouds), Leg 2 Storm Gorge
   rain streaks & lightning flash system, dusk shader sky dome, and lit
   Valley & Summit runways.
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
  // Course, Runway & Storm Gorge Constants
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

  // Leg 2 Storm Gorge spatial bounds (Rings 5-8)
  var STORM_ZONE = {
    zEnter: -2020,
    zCoreStart: -2320,
    zCoreEnd: -3480,
    zExit: -3820
  };

  // Visual sun sits low in the northwest sky down the canyon; key light rakes at a cross angle
  var SUN_DIRECTION = new THREE.Vector3(-0.24, 0.155, -0.958).normalize();
  var KEY_LIGHT_DIR = new THREE.Vector3(-0.62, 0.34, -0.71).normalize();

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
    var baseWidth = lerp(420, 215, smoothstep(0.08, 0.92, t));
    var breath = Math.sin(t * Math.PI * 5.0) * 28;
    var summitOpen = smoothstep(-5220, -5620, z) * 185;
    return baseWidth + breath + summitOpen;
  }

  function getRiverCenterX(z) {
    var cx = getCanyonCenterX(z);
    var startOffset = (1 - smoothstep(-180, -740, z)) * -96;
    var wiggle =
      (Math.sin(z * 0.0046) * 42 + Math.sin(z * 0.011 + 1.2) * 14) *
      smoothstep(-220, -760, z);
    return cx + startOffset + wiggle;
  }

  function getRiverElevation(z) {
    if (z > 100) return 15;
    var t = clamp((100 - z) / 5350, 0, 1);
    return 15 + 195 * Math.pow(t, 1.24);
  }

  function getCanyonFloorElevation(z) {
    return getRiverElevation(z) + 9;
  }

  function getStormIntensityAt(z) {
    if (z > STORM_ZONE.zEnter || z < STORM_ZONE.zExit) return 0;
    var enterFade = smoothstep(STORM_ZONE.zEnter, STORM_ZONE.zCoreStart, z);
    var exitFade = 1 - smoothstep(STORM_ZONE.zCoreEnd, STORM_ZONE.zExit, z);
    return clamp(enterFade * exitFade, 0, 1);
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

    var wallNorm = clamp((distCanyon - 70) / Math.max(halfW, 130), 0, 2.8);
    var wallCurve = Math.pow(smoothstep(0, 1, wallNorm), 1.32);
    var outerRidge = smoothstep(0.52, 2.2, wallNorm);

    // Multi-scale alpine relief with pronounced craggy ridges
    var coarse = ridged2D(x * 0.00074 + 7.3, z * 0.00074 - 3.1, 4);
    var medRidge = ridged2D(x * 0.0018 - 2.4, z * 0.0018 + 5.7, 3);
    var detail = fbm2D(x * 0.0031 - 4.2, z * 0.0031 + 9.4, 3);
    var foothill = (detail - 0.5) * 38 + (medRidge - 0.5) * 26;

    var northScale = lerp(0.86, 1.22, smoothstep(0, -5800, z));
    var mountainH =
      wallCurve * (108 + coarse * 225) * northScale +
      outerRidge * (210 + coarse * 365) * northScale +
      wallCurve * foothill;

    var h = floorY + mountainH;

    // Carve smooth riverbed with gentle sloping banks
    if (z > -5360) {
      var riverEndFade = 1 - smoothstep(-5050, -5360, z);
      var channelMask = (1 - smoothstep(24, 88, distRiver)) * riverEndFade;
      h = lerp(h, riverY - 12.5, channelMask);
    }

    // Flatten Valley Start Strip pad and smooth departure apron
    var vdx = Math.abs(x - VALLEY_RUNWAY.x);
    var vdz = 0;
    if (z > VALLEY_RUNWAY.zStart) vdz = z - VALLEY_RUNWAY.zStart;
    else if (z < VALLEY_RUNWAY.zEnd) vdz = VALLEY_RUNWAY.zEnd - z;

    if (vdx < 120 && vdz < 150) {
      var vMaskX = 1 - smoothstep(VALLEY_RUNWAY.width * 0.65, 102, vdx);
      var vMaskZ = 1 - smoothstep(26, 135, vdz);
      h = lerp(h, VALLEY_RUNWAY.y, vMaskX * vMaskZ);
    }

    // Elevated Summit Plateau & Runway mesa — open dramatic panoramic cliff drop on the west & north
    // so the summit runway looks out over sunset peaks and soft clouds rather than a blank wall!
    var sdx = Math.abs(x - SUMMIT_RUNWAY.x);
    var sdz = 0;
    if (z > SUMMIT_RUNWAY.zStart) sdz = z - SUMMIT_RUNWAY.zStart;
    else if (z < SUMMIT_RUNWAY.zEnd) sdz = SUMMIT_RUNWAY.zEnd - z;

    if (z < -5150 && sdx < 680 && sdz < 560) {
      var plateauX = 1 - smoothstep(65, 360, sdx);
      var plateauZ = 1 - smoothstep(45, 420, sdz);
      var plateauMask = plateauX * plateauZ;
      var plateauTarget = SUMMIT_RUNWAY.y - 10 + (detail - 0.5) * 14;
      h = lerp(h, Math.max(h, plateauTarget), plateauMask * 0.85);

      // Carve an open alpine overlook valley west & northwest of the summit strip
      if (x < SUMMIT_RUNWAY.x - 42 && z < -5450) {
        var overlookX = smoothstep(SUMMIT_RUNWAY.x - 42, SUMMIT_RUNWAY.x - 240, x) *
          (1 - smoothstep(SUMMIT_RUNWAY.x - 620, SUMMIT_RUNWAY.x - 1150, x));
        var overlookZ = smoothstep(-5450, -5680, z);
        var dropTarget = SUMMIT_RUNWAY.y - 145 + coarse * 75;
        h = lerp(h, dropTarget, overlookX * overlookZ * 0.92);
      }

      var padX = 1 - smoothstep(SUMMIT_RUNWAY.width * 0.72, 128, sdx);
      var padZ = 1 - smoothstep(30, 160, sdz);
      h = lerp(h, SUMMIT_RUNWAY.y, padX * padZ);
    }

    // Open northern sunset horizon beyond summit with dramatic flanking alpine peaks
    if (z < -6150) {
      var backFade = smoothstep(-6150, -6680, z);
      var flankMask = smoothstep(260, 780, Math.abs(x - SUMMIT_RUNWAY.x));
      h = lerp(h, SUMMIT_RUNWAY.y - 165, backFade * (1 - flankMask) * 0.78);
      h += backFade * flankMask * (180 + coarse * 310);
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
    var grad = ctx.createRadialGradient(128, 128, 3, 128, 128, 128);
    grad.addColorStop(0.0, 'rgba(255, 254, 240, 1.0)');
    grad.addColorStop(0.11, 'rgba(255, 232, 160, 0.96)');
    grad.addColorStop(0.28, 'rgba(255, 162, 68, 0.56)');
    grad.addColorStop(0.56, 'rgba(235, 92, 54, 0.20)');
    grad.addColorStop(0.82, 'rgba(170, 52, 74, 0.05)');
    grad.addColorStop(1.0, 'rgba(140, 40, 68, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createLightHaloTexture(innerHex, midRgba) {
    var canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    grad.addColorStop(0.0, innerHex || '#ffffff');
    grad.addColorStop(0.28, midRgba || 'rgba(255, 215, 120, 0.72)');
    grad.addColorStop(0.65, 'rgba(255, 190, 90, 0.14)');
    grad.addColorStop(1.0, 'rgba(255, 190, 90, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createRunwayTexture(labelNum, accentHex) {
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 2048;
    var ctx = canvas.getContext('2d');

    // Deep dark wet-sheen asphalt base
    ctx.fillStyle = '#1c212c';
    ctx.fillRect(0, 0, 512, 2048);

    // Subtle aggregate grain & tire rubber marks
    var rng = mulberry32(4207);
    for (var i = 0; i < 4600; i++) {
      var gx = rng() * 512;
      var gy = rng() * 2048;
      var shade = 22 + Math.floor(rng() * 24);
      ctx.fillStyle = 'rgb(' + shade + ',' + (shade + 3) + ',' + (shade + 10) + ')';
      ctx.fillRect(gx, gy, 3, 5);
    }

    // Touchdown rubber streaks
    var rubberGrad = ctx.createLinearGradient(0, 1450, 0, 1850);
    rubberGrad.addColorStop(0, 'rgba(8, 10, 16, 0)');
    rubberGrad.addColorStop(0.5, 'rgba(8, 10, 16, 0.48)');
    rubberGrad.addColorStop(1, 'rgba(8, 10, 16, 0)');
    ctx.fillStyle = rubberGrad;
    ctx.fillRect(156, 1450, 54, 400);
    ctx.fillRect(302, 1450, 54, 400);

    // Crisp edge stripes
    ctx.fillStyle = 'rgba(242, 247, 255, 0.88)';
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
  // Dusk Sky Dome Shader (Deep Indigo Zenith -> Plum -> Fiery Orange Horizon)
  // ------------------------------------------------------------------------
  function createSkyDome() {
    var skyGeo = new THREE.SphereGeometry(9400, 44, 30);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: SUN_DIRECTION.clone() },
        uZenith: { value: new THREE.Color(0x0a0f2e) },
        uMidSky: { value: new THREE.Color(0x46205a) },
        uLowSky: { value: new THREE.Color(0xc94b3b) },
        uHorizon: { value: new THREE.Color(0xff9b3d) },
        uSunGlow: { value: new THREE.Color(0xffc966) },
        uGround: { value: new THREE.Color(0x161224) },
        uStormMix: { value: 0.0 },
        uLightning: { value: 0.0 }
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
        'uniform vec3 uLowSky;',
        'uniform vec3 uHorizon;',
        'uniform vec3 uSunGlow;',
        'uniform vec3 uGround;',
        'uniform float uStormMix;',
        'uniform float uLightning;',
        'varying vec3 vWorldDir;',
        'float starHash(vec2 p) {',
        '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
        '}',
        'void main() {',
        '  vec3 d = normalize(vWorldDir);',
        '  float h = clamp(d.y, -0.25, 1.0);',
        '  vec3 col;',
        '  if (h >= 0.0) {',
        '    vec3 c1 = mix(uHorizon, uLowSky, smoothstep(0.0, 0.14, h));',
        '    vec3 c2 = mix(c1, uMidSky, smoothstep(0.11, 0.36, h));',
        '    col = mix(c2, uZenith, smoothstep(0.30, 0.80, h));',
        '  } else {',
        '    col = mix(uHorizon, uGround, smoothstep(0.0, -0.22, h));',
        '  }',
        '  float sunDot = max(dot(d, normalize(uSunDir)), 0.0);',
        '  float horizonBand = exp(-abs(h - 0.04) * 9.5) * pow(sunDot, 2.0) * 0.42;',
        '  float mieWide = pow(sunDot, 5.5) * 0.46;',
        '  float mieTight = pow(sunDot, 48.0) * 0.85;',
        '  float sunDisc = smoothstep(0.9985, 0.9994, sunDot);',
        '  col += uSunGlow * (horizonBand + mieWide + mieTight) * (1.0 - uStormMix * 0.45);',
        '  col = mix(col, vec3(1.0, 0.97, 0.88), sunDisc * (1.0 - uStormMix * 0.55));',
        '  // Storm Gorge atmospheric brooding + lightning flash illumination',
        '  vec3 stormTint = vec3(0.11, 0.14, 0.24);',
        '  col = mix(col, mix(col * 0.55, stormTint, 0.45), uStormMix * 0.72);',
        '  col += vec3(0.55, 0.68, 0.95) * uLightning * smoothstep(-0.05, 0.55, h);',
        '  // Crisp twilight stars high in the indigo zenith',
        '  if (d.y > 0.26) {',
        '    vec2 grid = floor(d.xz / (d.y + 0.15) * 155.0);',
        '    float s = starHash(grid);',
        '    if (s > 0.9942) {',
        '      float twinkle = (s - 0.9942) / 0.0058;',
        '      col += vec3(0.86, 0.93, 1.0) * twinkle * smoothstep(0.26, 0.62, d.y) * 0.68 * (1.0 - uStormMix * 0.75);',
        '    }',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });

    var mesh = new THREE.Mesh(skyGeo, skyMat);
    mesh.renderOrder = -10;
    return { mesh: mesh, material: skyMat };
  }

  // ------------------------------------------------------------------------
  // Main Heightfield Mountain Valley Mesh (Rich Dusk Palette & Rock Strata)
  // ------------------------------------------------------------------------
  function createValleyMesh() {
    var width = 4400;
    var depth = 7600;
    var segX = 164;
    var segZ = 228;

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

    // Rich, deep, saturated dusk alpine palette — zero washed-out lavender!
    var cSandBank = new THREE.Color(0x8e7256);    // Warm river pebble / sandy shore
    var cWetBank = new THREE.Color(0x4c483d);     // Damp dark riverbank rock
    var cMeadowA = new THREE.Color(0x286333);     // Lush emerald alpine meadow
    var cMeadowB = new THREE.Color(0x4c6e30);     // Warm sunlit olive-gold meadow patch
    var cMeadowC = new THREE.Color(0x1b4c2d);     // Deep shaded valley grass
    var cPineFloor = new THREE.Color(0x133322);   // Deep conifer slope needles
    var cTundra = new THREE.Color(0x3a3b34);      // High heather & alpine moss
    var cRockDark = new THREE.Color(0x2d293b);    // Deep twilight slate shadow rock
    var cRockMid = new THREE.Color(0x4f4556);     // Weathered alpine granite
    var cRockStrata = new THREE.Color(0x7a5146);  // Warm iron-ochre strata band
    var cSnowBright = new THREE.Color(0xfff7ee);  // Crisp sunlit high-peak snow cap
    var cSnowShadow = new THREE.Color(0xa6b9df);  // Cool twilight shadowed snow
    var tmp = new THREE.Color();
    var rockTmp = new THREE.Color();
    var snowTmp = new THREE.Color();

    for (var j = 0; j < count; j++) {
      var x = pos.getX(j);
      var y = pos.getY(j);
      var z = pos.getZ(j);
      var nx = norm.getX(j);
      var ny = norm.getY(j);
      var nz = norm.getZ(j);
      var slope = 1 - clamp(ny, 0, 1);

      var riverY = getRiverElevation(z);
      var floorY = riverY + 9;
      var aboveRiver = y - riverY;
      var aboveFloor = y - floorY;
      var distRiver = Math.abs(x - getRiverCenterX(z));

      var nCoarse = valueNoise2D(x * 0.0052 + 3.1, z * 0.0052 - 2.7);
      var nPatch = valueNoise2D(x * 0.0135 - 8.4, z * 0.0135 + 4.9);
      var nFine = valueNoise2D(x * 0.032 + 11.2, z * 0.032 - 7.1);

      // Sun-facing directional dot for subtle warm vs cool vertex color richness
      var sunDot = clamp(
        nx * KEY_LIGHT_DIR.x + ny * KEY_LIGHT_DIR.y + nz * KEY_LIGHT_DIR.z,
        0,
        1
      );

      // 1. Valley floor patchwork meadows & pine slopes
      tmp.copy(cMeadowA).lerp(cMeadowB, smoothstep(0.32, 0.72, nPatch));
      tmp.lerp(cMeadowC, smoothstep(0.55, 0.85, nCoarse) * 0.55);

      if (aboveFloor > 14) {
        tmp.lerp(cPineFloor, smoothstep(14, 115, aboveFloor));
      }
      if (aboveFloor > 145) {
        tmp.lerp(cTundra, smoothstep(145, 240, aboveFloor));
      }

      // 2. Sandy / pebble riverbanks along canyon floor
      if (z > -5300 && distRiver < 74 && aboveRiver < 22) {
        var bankMask = (1 - smoothstep(26, 68, distRiver)) * (1 - smoothstep(4, 21, aboveRiver));
        var shoreCol = nFine > 0.48 ? cSandBank : cWetBank;
        tmp.lerp(shoreCol, bankMask * 0.86);
      }

      // 3. Stratified granite & slate rock on cliffs and high ridges
      var strataWave = Math.sin(y * 0.13 + nCoarse * 5.4 + x * 0.004) * 0.5 + 0.5;
      var rockMask = smoothstep(0.16, 0.44, slope + (nCoarse - 0.5) * 0.12) *
        smoothstep(18, 95, aboveFloor);
      // Also expose alpine rock above timberline even on moderate slopes
      rockMask = Math.max(rockMask, smoothstep(195, 290, aboveFloor) * 0.85);

      rockTmp.copy(cRockDark).lerp(cRockMid, smoothstep(0.15, 0.78, strataWave));
      // Warm sunset-ochre geological strata bands on sunlit rock faces
      var ochreBand = smoothstep(0.62, 0.92, strataWave) * (0.35 + sunDot * 0.65);
      rockTmp.lerp(cRockStrata, ochreBand * 0.62);
      // Deepen shadowed crevices for crisp faceted 3D form
      rockTmp.multiplyScalar(0.76 + sunDot * 0.40);
      tmp.lerp(rockTmp, clamp(rockMask, 0, 1));

      // 4. Snow ONLY on genuinely high alpine peaks (never washing out lower canyon walls!)
      var highLocal = smoothstep(235 + (nCoarse - 0.5) * 52, 325 + (nCoarse - 0.5) * 52, aboveFloor);
      var highAbs = smoothstep(395, 485, y);
      var snowSlopeKeep = 1 - smoothstep(0.38, 0.60, slope);
      var snowMask = clamp(highLocal * highAbs * snowSlopeKeep, 0, 1);
      if (snowMask > 0.01) {
        snowTmp.copy(cSnowShadow).lerp(cSnowBright, smoothstep(0.15, 0.75, sunDot));
        // Subtle crisp sparkle lift on snow-covered ridges
        var sparkle = nFine > 0.78 && sunDot > 0.45 ? 1.12 : 1.0;
        snowTmp.multiplyScalar(sparkle);
        tmp.lerp(snowTmp, snowMask);
      }

      // Micro-grain so terrain facets read richly textured
      var micro = 0.90 + nFine * 0.19;
      colors[j * 3] = clamp(tmp.r * micro, 0, 1);
      colors[j * 3 + 1] = clamp(tmp.g * micro, 0, 1);
      colors[j * 3 + 2] = clamp(tmp.b * micro, 0, 1);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: true
    });

    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  // ------------------------------------------------------------------------
  // Distant Monumental Mountain Silhouettes & High Snow Peaks
  // ------------------------------------------------------------------------
  function createDistantPeaks() {
    var group = new THREE.Group();
    var rng = mulberry32(99173);

    var peakMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true
    });

    var numPeaks = 48;
    for (var i = 0; i < numPeaks; i++) {
      var angle = (i / numPeaks) * Math.PI * 2 + (rng() - 0.5) * 0.1;
      var dist = 3300 + rng() * 2500;
      var px = Math.sin(angle) * dist * 1.15;
      var pz = -3100 + Math.cos(angle) * (dist * 1.42);

      if (Math.abs(px - getCanyonCenterX(clamp(pz, -6200, 300))) < 1450 && pz > -6500 && pz < 700) {
        continue;
      }

      var radius = 580 + rng() * 680;
      var height = 840 + rng() * 1050;
      var sides = 5 + Math.floor(rng() * 3);

      var cone = new THREE.ConeGeometry(radius, height, sides, 4);
      var pAttr = cone.attributes.position;
      var cArr = new Float32Array(pAttr.count * 3);
      var baseCol = new THREE.Color(0x1f1e36);
      var midCol = new THREE.Color(0x4b3b56);
      var warmCol = new THREE.Color(0x7c4f54);
      var snowCol = new THREE.Color(0xfff1e4);
      var col = new THREE.Color();

      for (var v = 0; v < pAttr.count; v++) {
        var vx = pAttr.getX(v);
        var vy = pAttr.getY(v);
        var vz = pAttr.getZ(v);
        var hNorm = (vy + height * 0.5) / height;

        if (hNorm > 0.1 && hNorm < 0.98) {
          var jag = 1 + (hash2(vx * 0.01 + i, vz * 0.01) - 0.5) * 0.30;
          pAttr.setXYZ(v, vx * jag, vy, vz * jag);
        }

        if (hNorm < 0.52) {
          col.copy(baseCol).lerp(midCol, hNorm / 0.52);
        } else if (hNorm < 0.72) {
          col.copy(midCol).lerp(warmCol, (hNorm - 0.52) / 0.20);
        } else {
          col.copy(warmCol).lerp(snowCol, smoothstep(0.70, 0.88, hNorm));
        }
        cArr[v * 3] = col.r;
        cArr[v * 3 + 1] = col.g;
        cArr[v * 3 + 2] = col.b;
      }

      cone.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
      cone.computeVertexNormals();

      var peak = new THREE.Mesh(cone, peakMat);
      peak.position.set(px, height * 0.42 - 40, pz);
      peak.rotation.y = rng() * Math.PI * 2;
      group.add(peak);
    }

    // Add scenic layered sunset ridge peaks north-northwest of the summit runway for victory backdrop
    var vistaSpecs = [
      { x: -720, z: -7250, r: 620, h: 740 },
      { x: -240, z: -7680, r: 580, h: 680 },
      { x: 340,  z: -7720, r: 640, h: 720 },
      { x: 890,  z: -7320, r: 660, h: 820 }
    ];
    for (var vi = 0; vi < vistaSpecs.length; vi++) {
      var vs = vistaSpecs[vi];
      var vCone = new THREE.ConeGeometry(vs.r, vs.h, 6, 4);
      var vpAttr = vCone.attributes.position;
      var vcArr = new Float32Array(vpAttr.count * 3);
      var vcBase = new THREE.Color(0x221f3b);
      var vcWarm = new THREE.Color(0x6e4756);
      var vcSnow = new THREE.Color(0xffe8d6);
      var vCol = new THREE.Color();
      for (var vv = 0; vv < vpAttr.count; vv++) {
        var vvy = vpAttr.getY(vv);
        var vh = (vvy + vs.h * 0.5) / vs.h;
        if (vh < 0.58) vCol.copy(vcBase).lerp(vcWarm, vh / 0.58);
        else vCol.copy(vcWarm).lerp(vcSnow, smoothstep(0.62, 0.88, vh));
        vcArr[vv * 3] = vCol.r;
        vcArr[vv * 3 + 1] = vCol.g;
        vcArr[vv * 3 + 2] = vCol.b;
      }
      vCone.setAttribute('color', new THREE.BufferAttribute(vcArr, 3));
      vCone.computeVertexNormals();
      var vPeak = new THREE.Mesh(vCone, peakMat);
      vPeak.position.set(vs.x, vs.h * 0.36 + 60, vs.z);
      vPeak.rotation.y = vi * 1.1;
      group.add(vPeak);
    }

    return group;
  }

  // ------------------------------------------------------------------------
  // Reflective Sunset River with Deep Center, Sparkle Streaks & Rocky Banks
  // ------------------------------------------------------------------------
  function createRiverRibbon() {
    var segs = 250;
    var zStart = 650;
    var zEnd = -5260;

    var positions = [];
    var uvs = [];
    var indices = [];

    // River water strip + subtle raised rocky/sandy bank skirts on both sides
    var bankPos = [];
    var bankCols = [];
    var bankIdx = [];
    var cInnerBank = new THREE.Color(0x6c5947);
    var cOuterBank = new THREE.Color(0x3a4834);

    for (var i = 0; i <= segs; i++) {
      var t = i / segs;
      var z = lerp(zStart, zEnd, t);
      var cx = getRiverCenterX(z);
      var y = getRiverElevation(z) + 1.35;
      var halfW = lerp(42, 26, t) + Math.sin(t * Math.PI * 11) * 6;

      positions.push(cx - halfW, y, z);
      positions.push(cx + halfW, y, z);

      uvs.push(0, t * 56);
      uvs.push(1, t * 56);

      if (i < segs) {
        var row = i * 2;
        indices.push(row, row + 1, row + 2);
        indices.push(row + 1, row + 3, row + 2);
      }

      // Bank skirts (left & right pebble/sand shoals)
      var bankW = 14 + Math.sin(t * Math.PI * 17) * 3;
      var lxIn = cx - halfW + 2.5;
      var lxOut = cx - halfW - bankW;
      var rxIn = cx + halfW - 2.5;
      var rxOut = cx + halfW + bankW;

      var lyOut = Math.max(getHeightAt(lxOut, z) + 0.35, y - 0.5);
      var ryOut = Math.max(getHeightAt(rxOut, z) + 0.35, y - 0.5);

      bankPos.push(lxOut, lyOut, z, lxIn, y - 0.15, z, rxIn, y - 0.15, z, rxOut, ryOut, z);
      bankCols.push(
        cOuterBank.r, cOuterBank.g, cOuterBank.b,
        cInnerBank.r, cInnerBank.g, cInnerBank.b,
        cInnerBank.r, cInnerBank.g, cInnerBank.b,
        cOuterBank.r, cOuterBank.g, cOuterBank.b
      );

      if (i < segs) {
        var bRow = i * 4;
        // Left bank quad
        bankIdx.push(bRow, bRow + 1, bRow + 4);
        bankIdx.push(bRow + 1, bRow + 5, bRow + 4);
        // Right bank quad
        bankIdx.push(bRow + 2, bRow + 3, bRow + 6);
        bankIdx.push(bRow + 3, bRow + 7, bRow + 6);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // High-detail procedural dusk water texture:
    // Bright amber-teal edges, deep sapphire-indigo center, sunset reflection streaks!
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    var ctx = canvas.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0.00, '#8d7f6b'); // Sandy shallow rim
    grad.addColorStop(0.08, '#2d7a8a'); // Bright shallow turquoise
    grad.addColorStop(0.24, '#184b7a'); // Mid channel blue
    grad.addColorStop(0.50, '#0d264c'); // Deep midnight-indigo center
    grad.addColorStop(0.76, '#1b5080'); // Mid channel
    grad.addColorStop(0.92, '#348394'); // Bright shallow edge
    grad.addColorStop(1.00, '#8d7f6b'); // Sandy shallow rim
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Warm sunset reflection shimmer band biased slightly left-of-center toward the low sun
    var sunRefl = ctx.createLinearGradient(110, 0, 350, 0);
    sunRefl.addColorStop(0.0, 'rgba(255, 168, 76, 0.0)');
    sunRefl.addColorStop(0.38, 'rgba(255, 174, 86, 0.34)');
    sunRefl.addColorStop(0.54, 'rgba(255, 224, 152, 0.52)');
    sunRefl.addColorStop(0.72, 'rgba(255, 154, 78, 0.26)');
    sunRefl.addColorStop(1.0, 'rgba(255, 140, 72, 0.0)');
    ctx.fillStyle = sunRefl;
    ctx.fillRect(110, 0, 240, 512);

    // Flowing current ripples & crisp sunlit specular glints
    var rng = mulberry32(8123);
    for (var r = 0; r < 420; r++) {
      var rx = 38 + rng() * 436;
      var ry = rng() * 512;
      var rw = 8 + rng() * 34;
      var rh = 1.5 + rng() * 2.5;
      var nearSunPath = Math.abs(rx - 230) < 95;
      if (nearSunPath && rng() < 0.62) {
        ctx.fillStyle = 'rgba(255, 238, 188, ' + (0.28 + rng() * 0.45).toFixed(2) + ')';
      } else {
        ctx.fillStyle = 'rgba(148, 226, 255, ' + (0.14 + rng() * 0.22).toFixed(2) + ')';
      }
      ctx.fillRect(rx, ry, rw, rh);
    }

    // Subtle edge foam ripples along both banks
    for (var f = 0; f < 160; f++) {
      var fy = rng() * 512;
      var fw = 3 + rng() * 9;
      ctx.fillStyle = 'rgba(235, 245, 252, 0.34)';
      ctx.fillRect(14 + rng() * 22, fy, fw, 2);
      ctx.fillRect(472 + rng() * 22, fy, fw, 2);
    }

    var waterTex = new THREE.CanvasTexture(canvas);
    waterTex.wrapS = THREE.RepeatWrapping;
    waterTex.wrapT = THREE.RepeatWrapping;
    waterTex.anisotropy = 8;
    waterTex.encoding = THREE.sRGBEncoding;

    var mat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0xffffff,
      emissive: 0x3b2c38,
      emissiveIntensity: 0.48,
      roughness: 0.14,
      metalness: 0.58,
      transparent: true,
      opacity: 0.96
    });

    var waterMesh = new THREE.Mesh(geo, mat);

    // Second subtle scrolling additive sparkle overlay for moving sunset glints
    var glintCanvas = document.createElement('canvas');
    glintCanvas.width = 256;
    glintCanvas.height = 256;
    var gctx = glintCanvas.getContext('2d');
    gctx.clearRect(0, 0, 256, 256);
    var gRng = mulberry32(44901);
    for (var g = 0; g < 180; g++) {
      var gx = 58 + gRng() * 135;
      var gy = gRng() * 256;
      var gw = 4 + gRng() * 22;
      gctx.fillStyle = 'rgba(255, 226, 150, ' + (0.20 + gRng() * 0.45).toFixed(2) + ')';
      gctx.fillRect(gx, gy, gw, 2);
    }
    var glintTex = new THREE.CanvasTexture(glintCanvas);
    glintTex.wrapS = THREE.RepeatWrapping;
    glintTex.wrapT = THREE.RepeatWrapping;
    glintTex.encoding = THREE.sRGBEncoding;

    var glintMat = new THREE.MeshBasicMaterial({
      map: glintTex,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var glintMesh = new THREE.Mesh(geo, glintMat);
    glintMesh.position.y = 0.12;

    // Sandy/rocky bank skirt mesh
    var bankGeo = new THREE.BufferGeometry();
    bankGeo.setAttribute('position', new THREE.Float32BufferAttribute(bankPos, 3));
    bankGeo.setAttribute('color', new THREE.Float32BufferAttribute(bankCols, 3));
    bankGeo.setIndex(bankIdx);
    bankGeo.computeVertexNormals();
    var bankMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true
    });
    var bankMesh = new THREE.Mesh(bankGeo, bankMat);

    var group = new THREE.Group();
    group.add(bankMesh);
    group.add(waterMesh);
    group.add(glintMesh);

    return { group: group, texture: waterTex, glintTexture: glintTex };
  }

  // ------------------------------------------------------------------------
  // Dense Grounded Instanced Pine Forest (Rich Darker Multi-Tone Spruces)
  // ------------------------------------------------------------------------
  function buildMergedPineFoliageGeo() {
    var tiers = [
      { r: 4.5, h: 7.8, y: 6.2 },
      { r: 3.4, h: 6.8, y: 10.2 },
      { r: 2.1, h: 5.4, y: 13.8 }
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
    var rng = mulberry32(20261220);
    var placements = [];
    var maxTrees = 5600;
    var attempts = 0;

    while (placements.length < maxTrees && attempts < 22000) {
      attempts++;
      var z = lerp(440, -6180, rng());
      var cx = getCanyonCenterX(z);
      var halfW = getCanyonHalfWidth(z);

      // Rich groves clustering along meadows, benches, and mid-canyon slopes
      var side = rng() < 0.5 ? -1 : 1;
      var spread = 24 + Math.pow(rng(), 0.78) * (halfW + 520);
      var x = cx + side * spread;

      // Keep clear of river channel & wet banks
      if (z > -5300 && Math.abs(x - getRiverCenterX(z)) < 56) continue;

      // Generous clearance around both runways and summit victory sightline
      if (isOnRunway(x, z, VALLEY_RUNWAY, 36, 95)) continue;
      if (isOnRunway(x, z, SUMMIT_RUNWAY, 46, 115)) continue;
      if (z < -5500 && x < SUMMIT_RUNWAY.x - 36 && x > SUMMIT_RUNWAY.x - 280) continue;

      var y = getHeightAt(x, z);
      var riverY = getRiverElevation(z);
      var aboveFloor = y - (riverY + 9);

      // Strict timberline bounds so ZERO pines sit on high rocky cliffs
      if (y < riverY + 5.0 || aboveFloor > 215 || y > 385) continue;

      // Fast 2-sample slope check (reuses center y to keep init snappy while preventing floating pines)
      var hR = getHeightAt(x + 5.5, z);
      var hU = getHeightAt(x, z + 5.5);
      var dx = hR - y;
      var dz = hU - y;
      var slopeSq = (dx * dx + dz * dz) / (5.5 * 5.5);
      if (slopeSq > 0.78) continue;

      var minY = Math.min(y, hR, hU);
      var scale = 0.84 + rng() * 1.16;
      if (aboveFloor > 165) scale *= 0.78;

      placements.push({
        x: x,
        y: minY - 1.35,
        z: z,
        scale: scale,
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.06,
        tiltZ: (rng() - 0.5) * 0.06,
        hueShift: rng()
      });
    }

    var count = placements.length;
    var trunkGeo = new THREE.CylinderGeometry(0.46, 0.85, 5.8, 5);
    trunkGeo.translate(0, 2.2, 0);
    var trunkMat = new THREE.MeshStandardMaterial({
      color: 0x3b261b,
      roughness: 0.96,
      flatShading: true
    });

    var foliageGeo = buildMergedPineFoliageGeo();
    var foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true
    });

    var trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    var foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, count);

    var dummy = new THREE.Object3D();
    // Rich dark varied conifer palette (deep spruce, dark emerald, blue-spruce, warm olive cedar)
    var palette = [
      new THREE.Color(0x0d291b),
      new THREE.Color(0x143b24),
      new THREE.Color(0x1d4727),
      new THREE.Color(0x10312d),
      new THREE.Color(0x274c28)
    ];
    var col = new THREE.Color();

    for (var i = 0; i < count; i++) {
      var p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
      dummy.scale.set(p.scale, p.scale * (0.94 + p.hueShift * 0.28), p.scale);
      dummy.updateMatrix();

      trunkMesh.setMatrixAt(i, dummy.matrix);
      foliageMesh.setMatrixAt(i, dummy.matrix);

      var idxF = p.hueShift * (palette.length - 1);
      var i0 = Math.floor(idxF);
      var i1 = Math.min(palette.length - 1, i0 + 1);
      col.copy(palette[i0]).lerp(palette[i1], idxF - i0);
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
  // Soft Billboard Sprite Clouds (Canvas Radial-Gradient Puffs — Zero Geometry)
  // ------------------------------------------------------------------------
  function createSoftCloudPuffTexture(seed, isStorm) {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    var ctx = canvas.getContext('2d');
    var rng = mulberry32(seed);

    ctx.clearRect(0, 0, 256, 192);

    // Layer 1: Soft shaded cloud belly (muted dusk rose-violet or storm slate-indigo)
    var bellyCount = 7;
    for (var b = 0; b < bellyCount; b++) {
      var bx = 66 + (b / (bellyCount - 1)) * 124 + (rng() - 0.5) * 18;
      var by = 108 + (rng() - 0.5) * 18;
      var br = 36 + rng() * 24;
      var gB = ctx.createRadialGradient(bx, by, br * 0.08, bx, by, br);
      if (isStorm) {
        gB.addColorStop(0.0, 'rgba(54, 58, 86, 0.78)');
        gB.addColorStop(0.48, 'rgba(46, 48, 76, 0.44)');
        gB.addColorStop(1.0, 'rgba(38, 40, 68, 0.0)');
      } else {
        gB.addColorStop(0.0, 'rgba(182, 118, 138, 0.62)');
        gB.addColorStop(0.52, 'rgba(156, 102, 132, 0.30)');
        gB.addColorStop(1.0, 'rgba(140, 92, 126, 0.0)');
      }
      ctx.fillStyle = gB;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layer 2: Mid-body warm peach-pink or moody silver-slate puffs
    var midCount = 8;
    for (var m = 0; m < midCount; m++) {
      var mx = 58 + (m / (midCount - 1)) * 140 + (rng() - 0.5) * 20;
      var my = 86 + (rng() - 0.5) * 22;
      var mr = 34 + rng() * 24;
      var gM = ctx.createRadialGradient(mx, my - mr * 0.14, mr * 0.06, mx, my, mr);
      if (isStorm) {
        gM.addColorStop(0.0, 'rgba(96, 102, 134, 0.72)');
        gM.addColorStop(0.5, 'rgba(72, 76, 108, 0.36)');
        gM.addColorStop(1.0, 'rgba(58, 62, 92, 0.0)');
      } else {
        gM.addColorStop(0.0, 'rgba(255, 206, 186, 0.78)');
        gM.addColorStop(0.5, 'rgba(246, 174, 158, 0.38)');
        gM.addColorStop(1.0, 'rgba(232, 148, 146, 0.0)');
      }
      ctx.fillStyle = gM;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layer 3: Sunlit warm white-pink / apricot-gold billowing tops
    var topCount = 6;
    for (var t = 0; t < topCount; t++) {
      var tx = 72 + (t / (topCount - 1)) * 112 + (rng() - 0.5) * 20;
      var ty = 64 + Math.abs(t - 2.5) * 6 + (rng() - 0.5) * 14;
      var tr = 28 + rng() * 22;
      var gT = ctx.createRadialGradient(tx, ty - tr * 0.18, tr * 0.05, tx, ty, tr);
      if (isStorm) {
        gT.addColorStop(0.0, 'rgba(176, 162, 178, 0.62)');
        gT.addColorStop(0.5, 'rgba(116, 118, 148, 0.28)');
        gT.addColorStop(1.0, 'rgba(92, 96, 126, 0.0)');
      } else {
        gT.addColorStop(0.0, 'rgba(255, 246, 236, 0.88)');
        gT.addColorStop(0.46, 'rgba(255, 222, 198, 0.46)');
        gT.addColorStop(1.0, 'rgba(255, 196, 172, 0.0)');
      }
      ctx.fillStyle = gT;
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Smooth radial vignette mask so edges always fade cleanly to zero alpha
    ctx.globalCompositeOperation = 'destination-in';
    var mask = ctx.createRadialGradient(128, 96, 46, 128, 96, 126);
    mask.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    mask.addColorStop(0.68, 'rgba(255,255,255,0.88)');
    mask.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 256, 192);
    ctx.globalCompositeOperation = 'source-over';

    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildSoftCloudSprites() {
    var group = new THREE.Group();
    var rng = mulberry32(55109);
    var clouds = [];
    var stormMaterials = [];

    // 3 warm dusk cloud puff textures + 2 moody storm-front puff textures
    var warmTextures = [
      createSoftCloudPuffTexture(1011, false),
      createSoftCloudPuffTexture(2027, false),
      createSoftCloudPuffTexture(3049, false)
    ];
    var stormTextures = [
      createSoftCloudPuffTexture(7013, true),
      createSoftCloudPuffTexture(8053, true)
    ];

    function spawnCloudCluster(cx, cy, cz, scaleMul, isStorm) {
      var cluster = new THREE.Group();
      var puffCount = isStorm ? 4 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 3);
      var texList = isStorm ? stormTextures : warmTextures;

      for (var p = 0; p < puffCount; p++) {
        var tex = texList[Math.floor(rng() * texList.length)];
        var tint = new THREE.Color();
        if (isStorm) {
          tint.setHex(rng() < 0.5 ? 0x8b92b5 : 0xa59cb8);
        } else {
          tint.setHex(rng() < 0.45 ? 0xfff0e6 : rng() < 0.78 ? 0xffdfc8 : 0xfad2d8);
        }

        var mat = new THREE.SpriteMaterial({
          map: tex,
          color: tint,
          transparent: true,
          opacity: isStorm ? 0.68 + rng() * 0.22 : 0.54 + rng() * 0.30,
          depthWrite: false,
          fog: true
        });
        if (isStorm) stormMaterials.push({ mat: mat, baseColor: tint.clone() });

        var sprite = new THREE.Sprite(mat);
        var w = (180 + rng() * 195) * scaleMul;
        var h = w * (0.48 + rng() * 0.16);
        sprite.scale.set(w, h, 1);
        sprite.position.set(
          (rng() - 0.5) * 145 * scaleMul,
          (rng() - 0.4) * 26 * scaleMul,
          (rng() - 0.5) * 85 * scaleMul
        );
        cluster.add(sprite);
      }

      cluster.position.set(cx, cy, cz);
      group.add(cluster);
      clouds.push({
        mesh: cluster,
        baseX: cx,
        speed: (isStorm ? 9.5 : 4.2) + rng() * 5.5,
        bobPhase: rng() * Math.PI * 2,
        isStorm: isStorm
      });
    }

    // 1. Fair-weather dusk cloud clusters across the valley & high horizon
    for (var i = 0; i < 58; i++) {
      var cz = lerp(220, -6800, rng());
      // Keep the core Storm Gorge ceiling reserved for darker storm clouds
      var inStormBand = cz < STORM_ZONE.zEnter && cz > STORM_ZONE.zExit;
      if (inStormBand && rng() < 0.72) continue;

      var cx = getCanyonCenterX(clamp(cz, -6200, 200)) + (rng() - 0.5) * 2400;
      var baseAlt = getCanyonFloorElevation(clamp(cz, -6200, 200)) + 245 + rng() * 290;
      var sMul = 0.85 + rng() * 0.85;
      spawnCloudCluster(cx, baseAlt, cz, sMul, false);
    }

    // 2. Dramatic Leg 2 Storm Gorge dark cloud deck (centered over Rings 6-8)
    for (var s = 0; s < 22; s++) {
      var sz = lerp(-2580, STORM_ZONE.zExit + 40, rng());
      var sx = getCanyonCenterX(sz) + (rng() - 0.5) * 1150;
      var sy = getCanyonFloorElevation(sz) + 275 + rng() * 150;
      spawnCloudCluster(sx, sy, sz, 1.05 + rng() * 0.65, true);
    }

    // 3. Curated hero sunset clouds framing the valley & summit victory sky
    var heroClouds = [
      { x: -240, y: 405, z: -2160, s: 1.25 },
      { x: 250,  y: 425, z: -2280, s: 1.15 },
      { x: -460, y: 455, z: -2360, s: 1.20 },
      { x: -260, y: 465, z: -1580, s: 1.22 },
      { x: 210,  y: 455, z: -1750, s: 1.10 },
      { x: -340, y: 515, z: -7020, s: 1.40 },
      { x: 180,  y: 530, z: -7120, s: 1.35 },
      { x: -60,  y: 590, z: -6780, s: 1.18 },
      { x: 520,  y: 500, z: -6860, s: 1.28 }
    ];
    for (var h = 0; h < heroClouds.length; h++) {
      var hc = heroClouds[h];
      spawnCloudCluster(hc.x, hc.y, hc.z, hc.s, false);
    }

    return { group: group, clouds: clouds, stormMaterials: stormMaterials };
  }

  // ------------------------------------------------------------------------
  // Leg 2 Storm Gorge Front: Rain Streak Particles & Lightning Flashes
  // ------------------------------------------------------------------------
  function buildStormFrontVisuals() {
    var dropCount = 340;
    var positions = new Float32Array(dropCount * 2 * 3);
    var offsets = [];
    var rng = mulberry32(77319);

    for (var i = 0; i < dropCount; i++) {
      offsets.push({
        x: (rng() - 0.5) * 140,
        y: (rng() - 0.5) * 76,
        z: (rng() - 0.5) * 140,
        len: 3.4 + rng() * 3.8,
        speed: 44 + rng() * 26
      });
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    var mat = new THREE.LineBasicMaterial({
      color: 0xcbe8ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var rainMesh = new THREE.LineSegments(geo, mat);
    rainMesh.frustumCulled = false;

    return {
      rainMesh: rainMesh,
      rainMat: mat,
      offsets: offsets,
      dropCount: dropCount,
      lightningIntensity: 0,
      lightningCooldown: 3.2,
      justFlashed: false
    };
  }

  // ------------------------------------------------------------------------
  // Runways, Glowing Edge Lights, PAPI Lights, Windsocks & Summit Pillar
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

    // Gravel shoulder apron beneath asphalt
    var apronGeo = new THREE.BoxGeometry(cfg.width + 16, 1.5, cfg.length + 26);
    var apronMat = new THREE.MeshStandardMaterial({ color: 0x2c303a, roughness: 0.96 });
    var apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(cfg.x, cfg.y - 0.7, midZ);
    group.add(apron);

    // Dark wet-sheen asphalt runway deck catching sunset reflections
    var tex = createRunwayTexture('36', isSummit ? '#52f0ff' : '#ffd87a');
    var deckGeo = new THREE.PlaneGeometry(cfg.width, cfg.length);
    deckGeo.rotateX(-Math.PI / 2);
    var deckMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.46,
      metalness: 0.22
    });
    var deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(cfg.x, cfg.y + 0.14, midZ);
    group.add(deck);

    // Runway edge lights + glowing additive halo sprites
    var lightCountPerSide = Math.floor(cfg.length / 28) + 1;
    var postGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.95, 5);
    var postMat = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.7 });
    var bulbGeo = new THREE.SphereGeometry(0.44, 8, 6);
    var bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    var totalLights = lightCountPerSide * 2 + 12;
    var posts = new THREE.InstancedMesh(postGeo, postMat, totalLights);
    var bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, totalLights);

    var edgeHaloTex = createLightHaloTexture(
      '#ffffff',
      isSummit ? 'rgba(84, 242, 255, 0.82)' : 'rgba(255, 206, 102, 0.82)'
    );
    var warmHaloTex = createLightHaloTexture('#fff7e0', 'rgba(255, 186, 78, 0.85)');
    var greenHaloTex = createLightHaloTexture('#e8fff2', 'rgba(72, 255, 160, 0.85)');

    var edgeHaloMat = new THREE.SpriteMaterial({
      map: edgeHaloTex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var warmHaloMat = new THREE.SpriteMaterial({
      map: warmHaloTex,
      transparent: true,
      opacity: 0.90,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var greenHaloMat = new THREE.SpriteMaterial({
      map: greenHaloTex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var dummy = new THREE.Object3D();
    var cEdge = new THREE.Color(isSummit ? 0x62f4ff : 0xffcf6a);
    var cWarmEdge = new THREE.Color(0xffbe52);
    var cThresh = new THREE.Color(0x46ff9e);
    var cEnd = new THREE.Color(0xff4c5e);
    var idx = 0;

    for (var i = 0; i < lightCountPerSide; i++) {
      var frac = i / (lightCountPerSide - 1);
      var lz = lerp(cfg.zStart - 4, cfg.zEnd + 4, frac);
      var isAmberEnd = frac > 0.72;
      for (var side = -1; side <= 1; side += 2) {
        var lx = cfg.x + side * (cfg.width * 0.5 + 1.9);
        dummy.position.set(lx, cfg.y + 0.45, lz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(lx, cfg.y + 1.08, lz);
        dummy.updateMatrix();
        bulbs.setMatrixAt(idx, dummy.matrix);
        bulbs.setColorAt(idx, isAmberEnd ? cWarmEdge : cEdge);
        idx++;

        // Add soft glowing light halos on every edge lamp so dusk strips pop vividly
        var haloSp = new THREE.Sprite(isAmberEnd ? warmHaloMat : edgeHaloMat);
        haloSp.position.set(lx, cfg.y + 1.15, lz);
        haloSp.scale.set(5.4, 5.4, 1);
        group.add(haloSp);
      }
    }

    // Green approach threshold bar (south end) and red end bar (north end)
    for (var b = 0; b < 6; b++) {
      var bx = cfg.x + lerp(-cfg.width * 0.42, cfg.width * 0.42, b / 5);

      dummy.position.set(bx, cfg.y + 0.45, cfg.zStart + 2.2);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(bx, cfg.y + 1.08, cfg.zStart + 2.2);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
      bulbs.setColorAt(idx, cThresh);
      idx++;

      var tHalo = new THREE.Sprite(greenHaloMat);
      tHalo.position.set(bx, cfg.y + 1.15, cfg.zStart + 2.2);
      tHalo.scale.set(4.8, 4.8, 1);
      group.add(tHalo);

      dummy.position.set(bx, cfg.y + 0.45, cfg.zEnd - 2.2);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(bx, cfg.y + 1.08, cfg.zEnd - 2.2);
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

    // Alpine timber station / hangar beside the strip
    var hutGroup = new THREE.Group();
    var hutBody = new THREE.Mesh(
      new THREE.BoxGeometry(16, 6.2, 22),
      new THREE.MeshStandardMaterial({ color: isSummit ? 0xd9dee8 : 0x7d4c32, roughness: 0.85 })
    );
    hutBody.position.y = 3.1;
    hutGroup.add(hutBody);

    var roof = new THREE.Mesh(
      new THREE.ConeGeometry(14.5, 4.2, 4),
      new THREE.MeshStandardMaterial({ color: isSummit ? 0xb82b34 : 0x354252, roughness: 0.78 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.0, 1.0, 1.32);
    roof.position.y = 8.1;
    hutGroup.add(roof);

    var winMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    var win = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), winMat);
    win.rotation.y = -Math.PI / 2;
    win.position.set(-8.08, 3.6, 0);
    hutGroup.add(win);

    hutGroup.position.set(cfg.x + cfg.width * 0.5 + 24, cfg.y, midZ + 45);
    group.add(hutGroup);

    // Beacon tower with glowing halo orb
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

    var beaconHalo = new THREE.Sprite(isSummit ? edgeHaloMat : warmHaloMat);
    beaconHalo.position.copy(beaconOrb.position);
    beaconHalo.scale.set(12, 12, 1);
    group.add(beaconHalo);

    // Summit Runway Guiding Light Pillar
    var summitPillar = null;
    if (isSummit) {
      summitPillar = new THREE.Group();
      summitPillar.position.set(cfg.x, cfg.y, cfg.zStart - 60);

      var beamOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(14, 24, 900, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x4af0ff,
          transparent: true,
          opacity: 0.045,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      beamOuter.position.y = 450;
      summitPillar.add(beamOuter);

      var beamCore = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 8.5, 900, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd778,
          transparent: true,
          opacity: 0.075,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      beamCore.position.y = 450;
      summitPillar.add(beamCore);

      var halo = new THREE.Mesh(
        new THREE.RingGeometry(24, 30, 32),
        new THREE.MeshBasicMaterial({
          color: 0x56f5ff,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 1.6;
      summitPillar.add(halo);

      summitPillar.userData = {
        beamOuter: beamOuter,
        beamCore: beamCore,
        halo: halo
      };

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
    // Rich warm-plum twilight atmospheric fog — preserves foreground depth & contrast
    var fogColorBase = new THREE.Color(0x3b2144);
    var fogColorStorm = new THREE.Color(0x1f2238);
    scene.fog = new THREE.FogExp2(fogColorBase.getHex(), 0.000084);

    // Dusk Lighting Rig: stronger warm directional sun + cooler indigo shadow fill
    var hemiLight = new THREE.HemisphereLight(0x7c5ca6, 0x101f26, 0.54);
    scene.add(hemiLight);

    var sunLight = new THREE.DirectionalLight(0xff9d42, 2.25);
    sunLight.position.copy(KEY_LIGHT_DIR).multiplyScalar(3200);
    scene.add(sunLight);

    // Subtle warm rose-amber rim fill so aircraft & pine crowns catch sunset highlights
    var fillLight = new THREE.DirectionalLight(0xf28c74, 0.42);
    fillLight.position.set(1600, 950, 1900);
    scene.add(fillLight);

    // Lightning flash directional light (active only during Storm Gorge lightning pulses)
    var lightningLight = new THREE.DirectionalLight(0xc8dcff, 0.0);
    lightningLight.position.set(400, 2200, -1800);
    scene.add(lightningLight);

    // Sky Dome + Layered Sun Glow Corona Sprite
    var sky = createSkyDome();
    scene.add(sky.mesh);

    var sunSpriteMat = new THREE.SpriteMaterial({
      map: createSunGlowTexture(),
      color: 0xffc870,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(2400, 2400, 1);
    scene.add(sunSprite);

    // Mountain Valley & Horizon Peaks
    var valleyMesh = createValleyMesh();
    scene.add(valleyMesh);

    var distantPeaks = createDistantPeaks();
    scene.add(distantPeaks);

    // Winding Reflective Sunset River & Banks
    var river = createRiverRibbon();
    scene.add(river.group);

    // Dense Grounded Instanced Pine Forest
    var forest = createPineForest();
    scene.add(forest);

    // Soft Billboard Sprite Clouds (Fair Dusk + Storm Gorge Deck)
    var cloudBank = buildSoftCloudSprites();
    scene.add(cloudBank.group);

    // Leg 2 Storm Front Rain & Lightning Visuals
    var stormFront = buildStormFrontVisuals();
    scene.add(stormFront.rainMesh);

    // Valley & Summit Runways
    var valleyStrip = createRunwayStructure(VALLEY_RUNWAY, false);
    scene.add(valleyStrip.group);

    var summitStrip = createRunwayStructure(SUMMIT_RUNWAY, true);
    scene.add(summitStrip.group);

    var summitActive = false;
    var currentStormMix = 0;

    function setSummitBeaconActive(active) {
      summitActive = !!active;
    }

    function updateStormFront(dt, elapsedTime, focusPos, windX, forcedStormMix) {
      var targetStorm =
        forcedStormMix !== undefined && forcedStormMix !== null
          ? forcedStormMix
          : focusPos
            ? getStormIntensityAt(focusPos.z)
            : 0;

      currentStormMix =
        forcedStormMix !== undefined && forcedStormMix !== null
          ? targetStorm
          : lerp(currentStormMix, targetStorm, clamp(dt * 2.2, 0, 1));

      stormFront.justFlashed = false;

      // Occasional dramatic lightning flash in Storm Gorge
      if (currentStormMix > 0.35 && forcedStormMix === undefined) {
        stormFront.lightningCooldown -= dt;
        if (stormFront.lightningCooldown <= 0) {
          stormFront.lightningIntensity = 1.0;
          stormFront.lightningCooldown = 5.5 + (Math.sin(elapsedTime * 3.1) * 0.5 + 0.5) * 6.5;
          stormFront.justFlashed = true;
        }
      }
      stormFront.lightningIntensity = Math.max(0, stormFront.lightningIntensity - dt * 3.8);

      // Modulate sky, fog, sun & lightning light
      sky.material.uniforms.uStormMix.value = currentStormMix;
      sky.material.uniforms.uLightning.value = stormFront.lightningIntensity;
      scene.fog.color.copy(fogColorBase).lerp(fogColorStorm, currentStormMix * 0.85);
      scene.fog.density = lerp(0.000084, 0.000118, currentStormMix);
      sunLight.intensity = lerp(2.25, 1.38, currentStormMix);
      sunSpriteMat.opacity = lerp(0.96, 0.48, currentStormMix);
      lightningLight.intensity = stormFront.lightningIntensity * 2.2;

      // Brighten storm cloud sprites briefly during lightning
      var smList = cloudBank.stormMaterials;
      var flashAdd = stormFront.lightningIntensity * 0.45;
      for (var sm = 0; sm < smList.length; sm++) {
        var entry = smList[sm];
        entry.mat.color.setRGB(
          clamp(entry.baseColor.r + flashAdd, 0, 1),
          clamp(entry.baseColor.g + flashAdd * 1.05, 0, 1),
          clamp(entry.baseColor.b + flashAdd * 1.25, 0, 1)
        );
      }

      // Rain streak particles rushing past aircraft/camera
      stormFront.rainMesh.visible = currentStormMix > 0.06;
      stormFront.rainMat.opacity = clamp(currentStormMix * 0.42, 0, 0.44);

      if (stormFront.rainMesh.visible && focusPos) {
        var arr = stormFront.rainMesh.geometry.attributes.position.array;
        var offs = stormFront.offsets;
        var windSkew = (windX || 0) * 0.16;

        for (var i = 0; i < stormFront.dropCount; i++) {
          var o = offs[i];
          o.y -= o.speed * dt;
          o.x += windSkew * o.speed * dt * 0.15;
          if (o.y < -38) {
            o.y += 76;
          }
          if (o.x > 70) o.x -= 140;
          if (o.x < -70) o.x += 140;

          var wx = focusPos.x + o.x;
          var wy = focusPos.y + o.y;
          var wz = focusPos.z + o.z - 22;

          var idx = i * 6;
          arr[idx] = wx;
          arr[idx + 1] = wy;
          arr[idx + 2] = wz;
          arr[idx + 3] = wx - windSkew * 0.8;
          arr[idx + 4] = wy + o.len;
          arr[idx + 5] = wz - 1.6;
        }
        stormFront.rainMesh.geometry.attributes.position.needsUpdate = true;
      }

      return {
        stormIntensity: currentStormMix,
        lightningFlash: stormFront.justFlashed
      };
    }

    function update(dt, elapsedTime, cameraPos, windStrength, focusPos, forcedStormMix) {
      if (cameraPos) {
        sky.mesh.position.copy(cameraPos);
        sunSprite.position
          .copy(cameraPos)
          .addScaledVector(SUN_DIRECTION, 8200);
      }

      // River flow & sunset specular shimmer
      river.texture.offset.y -= dt * 0.30;
      river.glintTexture.offset.y -= dt * 0.44;
      river.glintTexture.offset.x = Math.sin(elapsedTime * 0.5) * 0.04;

      // Gentle billboard cloud drift
      var clouds = cloudBank.clouds;
      for (var i = 0; i < clouds.length; i++) {
        var c = clouds[i];
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > c.baseX + 1600) {
          c.mesh.position.x -= 3200;
        }
        c.mesh.position.y += Math.sin(elapsedTime * 0.35 + c.bobPhase) * dt * 0.45;
      }

      // Storm front rain, lighting & lightning
      var stormState = updateStormFront(
        dt,
        elapsedTime,
        focusPos || cameraPos,
        windStrength,
        forcedStormMix
      );

      // Animate windsocks with breeze + gusts
      var gust = windStrength || 0;
      var sockSwing = Math.sin(elapsedTime * 3.4) * 0.14 + gust * 0.045;
      valleyStrip.windsock.pivot.rotation.y = 0.55 + sockSwing;
      summitStrip.windsock.pivot.rotation.y = 1.15 + sockSwing * 1.4;

      // Pulse runway beacons
      var pulse = 0.85 + 0.32 * Math.sin(elapsedTime * 5.2);
      valleyStrip.beaconOrb.scale.setScalar(pulse);
      summitStrip.beaconOrb.scale.setScalar(
        summitActive ? 1.15 + 0.42 * Math.sin(elapsedTime * 7.5) : pulse
      );

      // Animate summit guiding light pillar
      if (summitStrip.summitPillar) {
        var ud = summitStrip.summitPillar.userData;
        var targetOuter = summitActive ? 0.16 + 0.04 * Math.sin(elapsedTime * 3.2) : 0.045;
        var targetCore = summitActive ? 0.30 + 0.08 * Math.sin(elapsedTime * 4.6) : 0.075;
        var targetHalo = summitActive ? 0.58 + 0.18 * Math.sin(elapsedTime * 4.0) : 0.20;
        ud.beamOuter.material.opacity = lerp(ud.beamOuter.material.opacity, targetOuter, clamp(dt * 4, 0, 1));
        ud.beamCore.material.opacity = lerp(ud.beamCore.material.opacity, targetCore, clamp(dt * 4, 0, 1));
        ud.halo.material.opacity = lerp(ud.halo.material.opacity, targetHalo, clamp(dt * 4, 0, 1));
        var hScale = summitActive ? 1.0 + 0.16 * Math.sin(elapsedTime * 3.5) : 1.0;
        ud.halo.scale.set(hScale, hScale, 1);
      }

      return stormState;
    }

    return {
      VALLEY_RUNWAY: VALLEY_RUNWAY,
      SUMMIT_RUNWAY: SUMMIT_RUNWAY,
      STORM_ZONE: STORM_ZONE,
      SUN_DIRECTION: SUN_DIRECTION,
      getCanyonCenterX: getCanyonCenterX,
      getCanyonHalfWidth: getCanyonHalfWidth,
      getRiverCenterX: getRiverCenterX,
      getRiverElevation: getRiverElevation,
      getCanyonFloorElevation: getCanyonFloorElevation,
      getStormIntensityAt: getStormIntensityAt,
      getHeightAt: getHeightAt,
      getNormalAt: getNormalAt,
      isOnRunway: isOnRunway,
      setSummitBeaconActive: setSummitBeaconActive,
      updateStormFront: updateStormFront,
      update: update
    };
  };
})();
