/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Procedural Dusk Terrain, Layered Clouds & PAPI
   Builds the winding alpine canyon heightfield with procedural granite &
   meadow detail + bump textures, smooth-shaded high-contrast dusk lighting,
   sculpted multi-ridge distant mountain ranges, reflective dappled sunset
   river, dense grounded instanced pine forest + riverbank boulders, layered
   warm cumulus / wispy cirrus / river mist / dynamic Storm Gorge clouds,
   rain streaks & lightning flashes, dusk twilight sky dome with stars, and
   lit Valley & Summit runways featuring a live 4-unit PAPI glide-slope array.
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

  var STORM_ZONE = {
    zEnter: -2020,
    zCoreStart: -2320,
    zCoreEnd: -3480,
    zExit: -3820
  };

  // Golden-hour sun sits above the northwest saddle so sunset rays gleam without blinding ring cores
  var SUN_DIRECTION = new THREE.Vector3(-0.235, 0.215, -0.948).normalize();
  var KEY_LIGHT_DIR = new THREE.Vector3(-0.66, 0.36, -0.66).normalize();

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

    var wallNorm = clamp((distCanyon - 72) / Math.max(halfW, 130), 0, 2.8);
    var wallCurve = Math.pow(smoothstep(0, 1, wallNorm), 1.32);
    var outerRidge = smoothstep(0.52, 2.2, wallNorm);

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

    // Gentle hamlet bench terrace on the left side of the river around z = -1520..-1700
    var vxBench = getRiverCenterX(-1600) - 94;
    var bdx = (x - vxBench) / 96;
    var bdz = (z - (-1600)) / 135;
    var benchDistSq = bdx * bdx + bdz * bdz;
    if (benchDistSq < 1.6) {
      var benchMask = 1 - smoothstep(0.35, 1.55, benchDistSq);
      var benchTarget = getRiverElevation(-1600) + 12.5;
      h = lerp(h, benchTarget, benchMask * 0.85);
    }

    // Flatten Valley Start Strip pad
    var vdx = Math.abs(x - VALLEY_RUNWAY.x);
    var vdz = 0;
    if (z > VALLEY_RUNWAY.zStart) vdz = z - VALLEY_RUNWAY.zStart;
    else if (z < VALLEY_RUNWAY.zEnd) vdz = VALLEY_RUNWAY.zEnd - z;

    if (vdx < 120 && vdz < 150) {
      var vMaskX = 1 - smoothstep(VALLEY_RUNWAY.width * 0.65, 102, vdx);
      var vMaskZ = 1 - smoothstep(26, 135, vdz);
      h = lerp(h, VALLEY_RUNWAY.y, vMaskX * vMaskZ);
    }

    // Elevated Summit Plateau & Runway mesa with open western/northern alpine sunset overlook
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

      if (x < SUMMIT_RUNWAY.x - 28 && z < -5380) {
        var overlookX =
          smoothstep(SUMMIT_RUNWAY.x - 28, SUMMIT_RUNWAY.x - 135, x) *
          (1 - smoothstep(SUMMIT_RUNWAY.x - 1350, SUMMIT_RUNWAY.x - 1950, x));
        var overlookZ = smoothstep(-5380, -5580, z);
        var dropTarget = SUMMIT_RUNWAY.y - 255 + coarse * 45;
        h = lerp(h, dropTarget, overlookX * overlookZ * 0.98);
      }

      var padX = 1 - smoothstep(SUMMIT_RUNWAY.width * 0.72, 128, sdx);
      var padZ = 1 - smoothstep(30, 160, sdz);
      h = lerp(h, SUMMIT_RUNWAY.y, padX * padZ);
    }

    // Open northern & northwestern sunset vista beyond summit so sculpted distant ranges shine
    if (z < -6080) {
      var backFade = smoothstep(-6080, -6580, z);
      var flankMask = smoothstep(520, 1380, x - SUMMIT_RUNWAY.x);
      h = lerp(h, SUMMIT_RUNWAY.y - 240, backFade * (1 - flankMask) * 0.92);
      h += backFade * flankMask * (140 + coarse * 220);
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
  // Procedural Textures (Soft Isotropic Alpine Grain, Sun Glow, Runway)
  // ------------------------------------------------------------------------
  function createTerrainDetailTextures() {
    var size = 256;
    var cDiff = document.createElement('canvas');
    cDiff.width = size;
    cDiff.height = size;
    var ctxD = cDiff.getContext('2d');

    var cBump = document.createElement('canvas');
    cBump.width = size;
    cBump.height = size;
    var ctxB = cBump.getContext('2d');

    var imgD = ctxD.createImageData(size, size);
    var imgB = ctxB.createImageData(size, size);
    var dD = imgD.data;
    var dB = imgB.data;

    // Tileable isotropic organic value-noise grain (ZERO directional stripes / moire!)
    function tileNoise(px, py, period, seedOff) {
      var sx = (px / size) * period;
      var sy = (py / size) * period;
      var ix = Math.floor(sx);
      var iy = Math.floor(sy);
      var fx = sx - ix;
      var fy = sy - iy;
      var ux = fx * fx * (3 - 2 * fx);
      var uy = fy * fy * (3 - 2 * fy);
      var ix0 = ix % period;
      var iy0 = iy % period;
      var ix1 = (ix0 + 1) % period;
      var iy1 = (iy0 + 1) % period;
      var a = hash2(ix0 + seedOff, iy0 + seedOff * 1.7);
      var b = hash2(ix1 + seedOff, iy0 + seedOff * 1.7);
      var c = hash2(ix0 + seedOff, iy1 + seedOff * 1.7);
      var d = hash2(ix1 + seedOff, iy1 + seedOff * 1.7);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }

    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var n1 = tileNoise(x, y, 4, 11.3);
        var n2 = tileNoise(x, y, 8, 37.9);
        var n3 = tileNoise(x, y, 16, 73.1);
        var n4 = tileNoise(x, y, 32, 129.7);

        var organic = n1 * 0.44 + n2 * 0.30 + n3 * 0.17 + n4 * 0.09;
        var shade = clamp(0.86 + (organic - 0.5) * 0.24, 0.78, 1.0);
        var idx = (y * size + x) * 4;

        dD[idx] = Math.round(shade * 255);
        dD[idx + 1] = Math.round(shade * 253);
        dD[idx + 2] = Math.round(shade * 250);
        dD[idx + 3] = 255;

        var bumpVal = Math.round(clamp(organic, 0, 1) * 255);
        dB[idx] = bumpVal;
        dB[idx + 1] = bumpVal;
        dB[idx + 2] = bumpVal;
        dB[idx + 3] = 255;
      }
    }

    ctxD.putImageData(imgD, 0, 0);
    ctxB.putImageData(imgB, 0, 0);

    var diffTex = new THREE.CanvasTexture(cDiff);
    diffTex.wrapS = THREE.RepeatWrapping;
    diffTex.wrapT = THREE.RepeatWrapping;
    diffTex.repeat.set(16, 26);
    diffTex.anisotropy = 4;
    diffTex.encoding = THREE.sRGBEncoding;

    var bumpTex = new THREE.CanvasTexture(cBump);
    bumpTex.wrapS = THREE.RepeatWrapping;
    bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(16, 26);

    return { diffTex: diffTex, bumpTex: bumpTex };
  }

  function createSunGlowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(128, 128, 3, 128, 128, 128);
    grad.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
    grad.addColorStop(0.10, 'rgba(255, 236, 170, 0.98)');
    grad.addColorStop(0.26, 'rgba(255, 168, 72, 0.62)');
    grad.addColorStop(0.54, 'rgba(242, 98, 56, 0.24)');
    grad.addColorStop(0.82, 'rgba(180, 56, 78, 0.06)');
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

    ctx.fillStyle = '#0e131d';
    ctx.fillRect(0, 0, 512, 2048);

    var rng = mulberry32(4207);
    for (var i = 0; i < 4200; i++) {
      var gx = rng() * 512;
      var gy = rng() * 2048;
      var shade = 12 + Math.floor(rng() * 16);
      ctx.fillStyle = 'rgb(' + shade + ',' + (shade + 3) + ',' + (shade + 8) + ')';
      ctx.fillRect(gx, gy, 3, 5);
    }

    var rubberGrad = ctx.createLinearGradient(0, 1450, 0, 1850);
    rubberGrad.addColorStop(0, 'rgba(6, 8, 14, 0)');
    rubberGrad.addColorStop(0.5, 'rgba(6, 8, 14, 0.52)');
    rubberGrad.addColorStop(1, 'rgba(6, 8, 14, 0)');
    ctx.fillStyle = rubberGrad;
    ctx.fillRect(156, 1450, 54, 400);
    ctx.fillRect(302, 1450, 54, 400);

    // Crisp edge lines & subtle centerline glow strip
    ctx.fillStyle = 'rgba(242, 247, 255, 0.92)';
    ctx.fillRect(22, 18, 10, 2012);
    ctx.fillRect(480, 18, 10, 2012);

    ctx.fillStyle = '#eef4fc';
    for (var k = 0; k < 8; k++) {
      var kx = 54 + k * 52;
      if (k === 3 || k === 4) kx += k === 3 ? -8 : 8;
      ctx.fillRect(kx, 34, 26, 108);
      ctx.fillRect(kx, 1906, 26, 108);
    }

    ctx.fillStyle = '#f5f8fc';
    for (var y = 270; y < 1760; y += 112) {
      ctx.fillRect(249, y, 14, 62);
    }

    ctx.fillRect(110, 1520, 52, 130);
    ctx.fillRect(350, 1520, 52, 130);
    ctx.fillRect(110, 398, 52, 130);
    ctx.fillRect(350, 398, 52, 130);

    ctx.save();
    ctx.fillStyle = accentHex || '#ffd778';
    ctx.font = 'bold 94px monospace';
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
  // Dusk Sky Dome Shader (Deep Twilight Indigo -> Rose Plum -> Golden Horizon)
  // ------------------------------------------------------------------------
  function createSkyDome() {
    var skyGeo = new THREE.SphereGeometry(9400, 44, 30);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: SUN_DIRECTION.clone() },
        uZenith: { value: new THREE.Color(0x091030) },
        uMidSky: { value: new THREE.Color(0x4c2260) },
        uLowSky: { value: new THREE.Color(0xd9553e) },
        uHorizon: { value: new THREE.Color(0xffaa44) },
        uSunGlow: { value: new THREE.Color(0xffd26e) },
        uGround: { value: new THREE.Color(0x161224) },
        uStormMix: { value: 0.0 },
        uLightning: { value: 0.0 },
        uTime: { value: 0.0 }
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
        'uniform float uTime;',
        'varying vec3 vWorldDir;',
        'float starHash(vec2 p) {',
        '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
        '}',
        'void main() {',
        '  vec3 d = normalize(vWorldDir);',
        '  float h = clamp(d.y, -0.25, 1.0);',
        '  vec3 col;',
        '  if (h >= 0.0) {',
        '    vec3 c1 = mix(uHorizon, uLowSky, smoothstep(0.0, 0.16, h));',
        '    vec3 c2 = mix(c1, uMidSky, smoothstep(0.12, 0.38, h));',
        '    col = mix(c2, uZenith, smoothstep(0.32, 0.78, h));',
        '  } else {',
        '    col = mix(uHorizon, uGround, smoothstep(0.0, -0.22, h));',
        '  }',
        '  float sunDot = max(dot(d, normalize(uSunDir)), 0.0);',
        '  float stormKill = 1.0 - smoothstep(0.12, 0.85, uStormMix) * 0.94;',
        '  float horizonBand = exp(-abs(h - 0.05) * 8.2) * pow(sunDot, 1.8) * 0.52;',
        '  float mieWide = pow(sunDot, 4.8) * 0.50;',
        '  float mieTight = pow(sunDot, 42.0) * 0.92;',
        '  float sunDisc = smoothstep(0.9984, 0.9993, sunDot);',
        '  col += uSunGlow * (horizonBand + mieWide + mieTight) * stormKill;',
        '  col = mix(col, vec3(1.0, 0.98, 0.90), sunDisc * stormKill);',
        '  // High-altitude painted sunset cirrus veil',
        '  float cirrusWave = sin(d.x * 16.0 + d.z * 7.0) * cos(d.x * 7.0 - d.z * 13.0);',
        '  float cirrusBand = smoothstep(0.16, 0.30, h) * (1.0 - smoothstep(0.34, 0.54, h));',
        '  col += vec3(0.98, 0.58, 0.42) * max(0.0, cirrusWave) * cirrusBand * 0.14 * stormKill;',
        '  // Storm Gorge overcast slate-gray sky & lightning flash',
        '  vec3 stormHor = vec3(0.22, 0.26, 0.32);',
        '  vec3 stormMid = vec3(0.12, 0.15, 0.21);',
        '  vec3 stormZen = vec3(0.05, 0.07, 0.11);',
        '  vec3 stormSky = mix(stormHor, stormMid, smoothstep(0.0, 0.28, max(0.0, h)));',
        '  stormSky = mix(stormSky, stormZen, smoothstep(0.24, 0.72, max(0.0, h)));',
        '  float cloudBand = sin(d.x * 11.0 + d.z * 5.0 + uTime * 0.15) * cos(d.x * 6.0 - d.z * 9.0);',
        '  stormSky += vec3(0.04, 0.05, 0.065) * cloudBand * smoothstep(0.02, 0.45, h);',
        '  col = mix(col, stormSky, smoothstep(0.08, 0.88, uStormMix) * 0.92);',
        '  col += vec3(0.62, 0.78, 1.0) * uLightning * 0.72 * smoothstep(-0.05, 0.65, h);',
        '  // Crisp twinkling twilight stars in upper indigo sky',
        '  if (d.y > 0.18) {',
        '    vec2 grid = floor(d.xz / (d.y + 0.16) * 165.0);',
        '    float s = starHash(grid);',
        '    if (s > 0.9922) {',
        '      float tw = 0.65 + 0.35 * sin(uTime * 2.4 + s * 620.0);',
        '      float bright = (s - 0.9922) / 0.0078;',
        '      vec3 starCol = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.92, 0.78), fract(s * 97.3));',
        '      col += starCol * bright * tw * smoothstep(0.18, 0.52, d.y) * 0.85 * (1.0 - uStormMix * 0.8);',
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
  // Main Heightfield Mountain Valley Mesh (Smooth Normals + Bump + Rich Dusk)
  // ------------------------------------------------------------------------
  function createValleyMesh() {
    var width = 4400;
    var depth = 7600;
    var segX = 180;
    var segZ = 248;

    var geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    var pos = geo.attributes.position;
    var count = pos.count;
    var zOffset = -3050;

    for (var i = 0; i < count; i++) {
      var vx = pos.getX(i);
      var vz = pos.getZ(i) + zOffset;
      var vy = getHeightAt(vx, vz);
      pos.setXYZ(i, vx, vy, vz);
    }

    geo.computeVertexNormals();
    var norm = geo.attributes.normal;
    var colors = new Float32Array(count * 3);

    // Deep, cinematic, saturated golden-hour alpine palette (strong warm vs cool contrast)
    var cSandBank = new THREE.Color(0x886b50);
    var cWetBank = new THREE.Color(0x413d34);
    var cMeadowA = new THREE.Color(0x1f592c);
    var cMeadowB = new THREE.Color(0x406429);
    var cMeadowC = new THREE.Color(0x143e23);
    var cPineFloor = new THREE.Color(0x102b1c);
    var cTundra = new THREE.Color(0x2f332c);
    var cRockDark = new THREE.Color(0x222038);     // Deep indigo-slate shadow cliff
    var cRockMid = new THREE.Color(0x473d52);      // Weathered twilight granite
    var cRockStrata = new THREE.Color(0x8a5442);   // Sunlit warm copper-ochre rock strata
    var cSnowBright = new THREE.Color(0xfff1e2);   // Alpenglow peak snow
    var cSnowShadow = new THREE.Color(0x8ea7d8);   // Cool shadowed twilight snow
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

      var sunDot = clamp(
        nx * KEY_LIGHT_DIR.x + ny * KEY_LIGHT_DIR.y + nz * KEY_LIGHT_DIR.z,
        0,
        1
      );

      // 1. Rich valley floor meadows & shaded conifer slopes
      tmp.copy(cMeadowA).lerp(cMeadowB, smoothstep(0.30, 0.72, nPatch) * (0.45 + sunDot * 0.55));
      tmp.lerp(cMeadowC, smoothstep(0.52, 0.85, nCoarse) * 0.55);

      if (aboveFloor > 14) {
        tmp.lerp(cPineFloor, smoothstep(14, 112, aboveFloor));
      }
      if (aboveFloor > 142) {
        tmp.lerp(cTundra, smoothstep(142, 235, aboveFloor));
      }

      // 2. Riverbank gravel / warm shore pebbles
      if (z > -5300 && distRiver < 68 && aboveRiver < 18) {
        var bankMask = (1 - smoothstep(24, 62, distRiver)) * (1 - smoothstep(3, 17, aboveRiver));
        var shoreCol = nFine > 0.48 ? cSandBank : cWetBank;
        tmp.lerp(shoreCol, bankMask * 0.84);
      }

      // 3. Stratified dark slate & warm ochre granite cliffs
      var strataWave = Math.sin(y * 0.14 + nCoarse * 5.6 + x * 0.004) * 0.5 + 0.5;
      var rockMask =
        smoothstep(0.14, 0.42, slope + (nCoarse - 0.5) * 0.12) *
        smoothstep(16, 90, aboveFloor);
      rockMask = Math.max(rockMask, smoothstep(190, 285, aboveFloor) * 0.86);

      rockTmp.copy(cRockDark).lerp(cRockMid, smoothstep(0.14, 0.76, strataWave));
      var ochreBand = smoothstep(0.58, 0.90, strataWave) * (0.28 + sunDot * 0.72);
      rockTmp.lerp(cRockStrata, ochreBand * 0.68);
      // Strong golden-hour directional depth on mountain faces
      rockTmp.multiplyScalar(0.68 + sunDot * 0.48);
      tmp.lerp(rockTmp, clamp(rockMask, 0, 1));

      // 4. Crisp high-peak alpenglow snow caps
      var highLocal = smoothstep(230 + (nCoarse - 0.5) * 48, 318 + (nCoarse - 0.5) * 48, aboveFloor);
      var highAbs = smoothstep(388, 476, y);
      var snowSlopeKeep = 1 - smoothstep(0.40, 0.62, slope);
      var snowMask = clamp(highLocal * highAbs * snowSlopeKeep, 0, 1);
      if (snowMask > 0.01) {
        snowTmp.copy(cSnowShadow).lerp(cSnowBright, smoothstep(0.15, 0.72, sunDot));
        tmp.lerp(snowTmp, snowMask);
      }

      var micro = 0.90 + nFine * 0.18;
      colors[j * 3] = clamp(tmp.r * micro, 0, 1);
      colors[j * 3 + 1] = clamp(tmp.g * micro, 0, 1);
      colors[j * 3 + 2] = clamp(tmp.b * micro, 0, 1);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var detailTextures = createTerrainDetailTextures();
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailTextures.diffTex,
      bumpMap: detailTextures.bumpTex,
      bumpScale: 1.8,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: false
    });

    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  // ------------------------------------------------------------------------
  // Sculpted Layered Distant Mountain Ranges (Organic Serrated Alpine Ridges)
  // ------------------------------------------------------------------------
  function createAlpineRidgeRange(length, depth, maxH, seed, baseHex, midHex, crestHex, snowLine) {
    var segL = 88;
    var segD = 20;
    var geo = new THREE.PlaneGeometry(length, depth, segL, segD);
    geo.rotateX(-Math.PI / 2);

    var pos = geo.attributes.position;
    var count = pos.count;
    var colors = new Float32Array(count * 3);

    var cBase = new THREE.Color(baseHex);
    var cMid = new THREE.Color(midHex);
    var cCrest = new THREE.Color(crestHex);
    var cSnowLit = new THREE.Color(0xfff0dc);
    var cSnowShade = new THREE.Color(0x88a4d4);
    var col = new THREE.Color();
    var snowCol = new THREE.Color();

    for (var i = 0; i < count; i++) {
      var lx = pos.getX(i);
      var lz = pos.getZ(i);
      var u = (lx + length * 0.5) / length;
      var v = (lz + depth * 0.5) / depth;

      var envX = Math.pow(Math.sin(u * Math.PI), 0.65);
      var envZ = Math.pow(Math.sin(v * Math.PI), 1.28);

      // Multi-octave serrated alpine crags and asymmetric peaks
      var r1 = ridged2D(u * 6.4 + seed * 3.1, v * 2.6 + seed * 1.7, 4);
      var r2 = ridged2D(u * 14.5 - seed * 2.4, v * 5.8 + seed * 5.2, 3);
      var r3 = ridged2D(u * 26.0 + seed * 1.3, v * 9.5 - seed * 3.7, 2);
      var massifs = 0.46 + 0.54 * Math.pow(0.5 + 0.5 * Math.sin(u * Math.PI * 7.0 + seed), 0.85);
      var h = maxH * envX * envZ * clamp(r1 * 0.62 + r2 * 0.28 + r3 * 0.16, 0, 1.18) * massifs;

      var shiftZ = (r2 - 0.5) * depth * 0.26 * envZ;
      pos.setXYZ(i, lx, h, lz + shiftZ);
    }

    geo.computeVertexNormals();
    var norm = geo.attributes.normal;
    var effectiveSnow = Math.max(0.46, (snowLine || 0.66) - 0.16);

    for (var j = 0; j < count; j++) {
      var hVal = pos.getY(j);
      var nx = norm.getX(j);
      var ny = norm.getY(j);
      var nz = norm.getZ(j);
      var sunDot = clamp(nx * KEY_LIGHT_DIR.x + ny * KEY_LIGHT_DIR.y + nz * KEY_LIGHT_DIR.z, 0, 1);
      var slope = 1 - clamp(ny, 0, 1);
      var hNorm = clamp(hVal / Math.max(1, maxH * 0.78), 0, 1);

      if (hNorm < 0.40) {
        col.copy(cBase).lerp(cMid, hNorm / 0.40);
      } else {
        col.copy(cMid).lerp(cCrest, clamp((hNorm - 0.40) / 0.36, 0, 1));
      }
      col.multiplyScalar(0.66 + sunDot * 0.52);

      var snowMask = smoothstep(effectiveSnow, effectiveSnow + 0.18, hNorm) * (1 - smoothstep(0.54, 0.78, slope));
      if (snowMask > 0.01) {
        snowCol.copy(cSnowShade).lerp(cSnowLit, smoothstep(0.15, 0.72, sunDot));
        col.lerp(snowCol, clamp(snowMask, 0, 1));
      }

      colors[j * 3] = clamp(col.r, 0, 1);
      colors[j * 3 + 1] = clamp(col.g, 0, 1);
      colors[j * 3 + 2] = clamp(col.b, 0, 1);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.03,
      flatShading: false
    });
    return new THREE.Mesh(geo, mat);
  }

  function createDistantPeaks() {
    var group = new THREE.Group();

    // Sculpted layered mountain ranges framing the northern sunset vista & far canyon flanks
    var ranges = [
      // Foreground-distant northern vista range (visible beyond Summit Runway in Victory & Cover)
      { x: -1150, y: 120, z: -7450, rotY: 0.16,  len: 2900, dep: 980,  h: 720, seed: 11.4, base: 0x201c3a, mid: 0x4f3558, crest: 0x9b5a58, snow: 0.66 },
      { x: 1080,  y: 120, z: -7520, rotY: -0.18, len: 2800, dep: 960,  h: 760, seed: 23.7, base: 0x1e1a38, mid: 0x4b3356, crest: 0x8e5256, snow: 0.64 },
      // Far ethereal sunset silhouette massif right across the golden horizon gap
      { x: -120,  y: 110, z: -8550, rotY: 0.03,  len: 4600, dep: 1100, h: 880, seed: 47.2, base: 0x2d2044, mid: 0x6b3e5e, crest: 0xc26e58, snow: 0.72 },
      // Western & Eastern towering alpine border walls framing the valley
      { x: -3250, y: -40, z: -2200, rotY: 1.48,  len: 4800, dep: 1200, h: 1220, seed: 31.8, base: 0x1a1932, mid: 0x433352, crest: 0x825154, snow: 0.68 },
      { x: -3350, y: 40,  z: -5600, rotY: 1.62,  len: 4400, dep: 1200, h: 1300, seed: 52.1, base: 0x1a1932, mid: 0x463556, crest: 0x8d5758, snow: 0.66 },
      { x: 3300,  y: -40, z: -2100, rotY: -1.52, len: 4800, dep: 1200, h: 1260, seed: 64.5, base: 0x1a1932, mid: 0x403150, crest: 0x7b4c52, snow: 0.68 },
      { x: 3380,  y: 40,  z: -5500, rotY: -1.60, len: 4400, dep: 1200, h: 1320, seed: 79.3, base: 0x1a1932, mid: 0x453454, crest: 0x855256, snow: 0.66 },
      // Southern backdrop behind Valley Strip
      { x: 0,     y: -60, z: 2250,  rotY: 0.04,  len: 5400, dep: 1250, h: 1050, seed: 88.9, base: 0x1b1a34, mid: 0x3f304e, crest: 0x744a50, snow: 0.70 }
    ];

    for (var i = 0; i < ranges.length; i++) {
      var r = ranges[i];
      var ridge = createAlpineRidgeRange(r.len, r.dep, r.h, r.seed, r.base, r.mid, r.crest, r.snow);
      ridge.position.set(r.x, r.y, r.z);
      ridge.rotation.y = r.rotY;
      group.add(ridge);
    }

    return group;
  }

  // ------------------------------------------------------------------------
  // Reflective Sunset River (Natural Dappled Glints & Clean Shore Blending)
  // ------------------------------------------------------------------------
  function createRiverRibbon() {
    var segs = 250;
    var zStart = 650;
    var zEnd = -5260;

    var positions = [];
    var uvs = [];
    var indices = [];

    for (var i = 0; i <= segs; i++) {
      var t = i / segs;
      var z = lerp(zStart, zEnd, t);
      var cx = getRiverCenterX(z);
      var y = getRiverElevation(z) + 1.35;
      var halfW = lerp(42, 26, t) + Math.sin(t * Math.PI * 11) * 5.5;

      positions.push(cx - halfW, y, z);
      positions.push(cx + halfW, y, z);

      uvs.push(0, t * 52);
      uvs.push(1, t * 52);

      if (i < segs) {
        var row = i * 2;
        indices.push(row, row + 1, row + 2);
        indices.push(row + 1, row + 3, row + 2);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // Rich organic dusk water texture: deep twilight sapphire with scattered golden sunset ripples
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    var ctx = canvas.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0.00, 'rgba(130, 114, 92, 0.72)');
    grad.addColorStop(0.07, '#22657a');
    grad.addColorStop(0.24, '#153d6c');
    grad.addColorStop(0.50, '#0c2148');
    grad.addColorStop(0.76, '#174272');
    grad.addColorStop(0.93, '#266d82');
    grad.addColorStop(1.00, 'rgba(130, 114, 92, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Soft diffuse rose-gold dusk reflection spread naturally across channel (no hard stripe)
    var duskSheen = ctx.createLinearGradient(60, 0, 440, 0);
    duskSheen.addColorStop(0.0, 'rgba(255, 160, 82, 0.0)');
    duskSheen.addColorStop(0.32, 'rgba(240, 132, 92, 0.18)');
    duskSheen.addColorStop(0.50, 'rgba(255, 186, 112, 0.26)');
    duskSheen.addColorStop(0.68, 'rgba(232, 126, 98, 0.16)');
    duskSheen.addColorStop(1.0, 'rgba(255, 140, 72, 0.0)');
    ctx.fillStyle = duskSheen;
    ctx.fillRect(60, 0, 380, 512);

    // Organic dappled wavelets & warm golden sunset sparkles
    var rng = mulberry32(8123);
    for (var r = 0; r < 620; r++) {
      var rx = 44 + rng() * 424;
      var ry = rng() * 512;
      var rw = 10 + rng() * 38;
      var rh = 1.5 + rng() * 2.4;
      var distMid = Math.abs(rx - 246) / 200;
      var warmChance = Math.max(0.15, 0.65 - distMid * 0.55);
      if (rng() < warmChance) {
        ctx.fillStyle = 'rgba(255, 224, 158, ' + (0.14 + rng() * 0.34).toFixed(2) + ')';
      } else {
        ctx.fillStyle = 'rgba(116, 204, 245, ' + (0.10 + rng() * 0.20).toFixed(2) + ')';
      }
      ctx.fillRect(rx, ry, rw, rh);
    }

    // Gentle bank foam flecks
    for (var f = 0; f < 180; f++) {
      var fy = rng() * 512;
      var fw = 3 + rng() * 10;
      ctx.fillStyle = 'rgba(232, 242, 250, 0.28)';
      ctx.fillRect(10 + rng() * 22, fy, fw, 2);
      ctx.fillRect(476 + rng() * 22, fy, fw, 2);
    }

    var waterTex = new THREE.CanvasTexture(canvas);
    waterTex.wrapS = THREE.RepeatWrapping;
    waterTex.wrapT = THREE.RepeatWrapping;
    waterTex.anisotropy = 8;
    waterTex.encoding = THREE.sRGBEncoding;

    var mat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0xffffff,
      emissive: 0x3b2638,
      emissiveIntensity: 0.44,
      roughness: 0.16,
      metalness: 0.54,
      transparent: true,
      opacity: 0.96
    });

    var waterMesh = new THREE.Mesh(geo, mat);

    // Scattered scrolling sunset glints
    var glintCanvas = document.createElement('canvas');
    glintCanvas.width = 256;
    glintCanvas.height = 256;
    var gctx = glintCanvas.getContext('2d');
    gctx.clearRect(0, 0, 256, 256);
    var gRng = mulberry32(44901);
    for (var g = 0; g < 220; g++) {
      var gx = 32 + gRng() * 192;
      var gy = gRng() * 256;
      var gw = 5 + gRng() * 18;
      gctx.fillStyle = 'rgba(255, 224, 146, ' + (0.12 + gRng() * 0.34).toFixed(2) + ')';
      gctx.fillRect(gx, gy, gw, 1.8);
    }
    var glintTex = new THREE.CanvasTexture(glintCanvas);
    glintTex.wrapS = THREE.RepeatWrapping;
    glintTex.wrapT = THREE.RepeatWrapping;
    glintTex.encoding = THREE.sRGBEncoding;

    var glintMat = new THREE.MeshBasicMaterial({
      map: glintTex,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var glintMesh = new THREE.Mesh(geo, glintMat);
    glintMesh.position.y = 0.14;

    var group = new THREE.Group();
    group.add(waterMesh);
    group.add(glintMesh);

    return { group: group, texture: waterTex, glintTexture: glintTex };
  }

  // ------------------------------------------------------------------------
  // Dense Grounded Instanced Pine Forest + Riverbank Alpine Boulders
  // ------------------------------------------------------------------------
  function buildMergedPineFoliageGeo() {
    var tiers = [
      { r: 4.8, h: 8.2, y: 6.2 },
      { r: 3.6, h: 7.2, y: 10.4 },
      { r: 2.2, h: 5.8, y: 14.2 }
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
    var maxTrees = 5800;
    var attempts = 0;

    var villageX = getRiverCenterX(-1600) - 94;
    var villageZ = -1600;

    while (placements.length < maxTrees && attempts < 23000) {
      attempts++;
      var z = lerp(440, -6180, rng());
      var cx = getCanyonCenterX(z);
      var halfW = getCanyonHalfWidth(z);

      var side = rng() < 0.5 ? -1 : 1;
      var spread = 24 + Math.pow(rng(), 0.78) * (halfW + 520);
      var x = cx + side * spread;

      // Clear of river, alpine hamlet bench, runways & summit vista
      if (z > -5300 && Math.abs(x - getRiverCenterX(z)) < 56) continue;
      if (Math.abs(x - villageX) < 72 && Math.abs(z - villageZ) < 105) continue;
      if (isOnRunway(x, z, VALLEY_RUNWAY, 36, 95)) continue;
      if (isOnRunway(x, z, SUMMIT_RUNWAY, 46, 115)) continue;
      if (z < -5500 && x < SUMMIT_RUNWAY.x - 36 && x > SUMMIT_RUNWAY.x - 280) continue;

      var y = getHeightAt(x, z);
      var riverY = getRiverElevation(z);
      var aboveFloor = y - (riverY + 9);

      if (y < riverY + 5.0 || aboveFloor > 215 || y > 385) continue;

      var hR = getHeightAt(x + 5.5, z);
      var hU = getHeightAt(x, z + 5.5);
      var dx = hR - y;
      var dz = hU - y;
      var slopeSq = (dx * dx + dz * dz) / (5.5 * 5.5);
      if (slopeSq > 0.78) continue;

      var minY = Math.min(y, hR, hU);
      var scale = 0.88 + rng() * 1.18;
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
      roughness: 0.85,
      metalness: 0.02,
      flatShading: true
    });

    var trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    var foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, count);

    var dummy = new THREE.Object3D();
    var palette = [
      new THREE.Color(0x0b2619),
      new THREE.Color(0x133923),
      new THREE.Color(0x1c4727),
      new THREE.Color(0x0e302c),
      new THREE.Color(0x284e26)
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

    // Scattered alpine riverbank boulders for foreground terrain richness
    var boulderCount = 240;
    var bGeo = new THREE.DodecahedronGeometry(3.2, 0);
    var bMat = new THREE.MeshStandardMaterial({
      color: 0x56505e,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true
    });
    var boulders = new THREE.InstancedMesh(bGeo, bMat, boulderCount);
    for (var b = 0; b < boulderCount; b++) {
      var bz = lerp(180, -5180, rng());
      var bSide = rng() < 0.5 ? -1 : 1;
      var bx = getRiverCenterX(bz) + bSide * (36 + rng() * 24);
      var by = getHeightAt(bx, bz) - 0.8;
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(rng() * 3, rng() * 6, rng() * 3);
      var bs = 0.6 + rng() * 1.45;
      dummy.scale.set(bs * 1.25, bs * 0.75, bs);
      dummy.updateMatrix();
      boulders.setMatrixAt(b, dummy.matrix);
    }
    boulders.instanceMatrix.needsUpdate = true;

    var group = new THREE.Group();
    group.add(trunkMesh);
    group.add(foliageMesh);
    group.add(boulders);
    return group;
  }

  // ------------------------------------------------------------------------
  // Layered Soft Billboard Clouds (Warm Cumulus, High Cirrus, River Mist &
  // Dynamic Storm Gorge Deck — ZERO muddy dark sky blobs!)
  // ------------------------------------------------------------------------
  function createSoftCloudPuffTexture(seed, style) {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = style === 'cirrus' ? 96 : 192;
    var ctx = canvas.getContext('2d');
    var rng = mulberry32(seed);
    var W = canvas.width;
    var H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (style === 'cirrus') {
      // Feathery high-altitude sunset cirrus streaks
      for (var c = 0; c < 6; c++) {
        var cx = 42 + (c / 5) * 172 + (rng() - 0.5) * 24;
        var cy = H * 0.5 + (rng() - 0.5) * 16;
        var rx = 44 + rng() * 36;
        var ry = 10 + rng() * 10;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        var gC = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
        gC.addColorStop(0.0, 'rgba(255, 224, 192, 0.56)');
        gC.addColorStop(0.5, 'rgba(255, 176, 152, 0.24)');
        gC.addColorStop(1.0, 'rgba(240, 140, 150, 0.0)');
        ctx.fillStyle = gC;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (style === 'mist') {
      // Luminous low canyon golden mist wisp
      var gMist = ctx.createRadialGradient(128, 96, 8, 128, 96, 118);
      gMist.addColorStop(0.0, 'rgba(255, 226, 190, 0.42)');
      gMist.addColorStop(0.45, 'rgba(255, 192, 168, 0.22)');
      gMist.addColorStop(1.0, 'rgba(220, 160, 178, 0.0)');
      ctx.fillStyle = gMist;
      ctx.beginPath();
      ctx.ellipse(128, 96, 118, 52, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      var isStorm = style === 'storm';

      // Layer 1: Soft sunlit-rose or gentle violet underside (bright, airy — NEVER muddy black!)
      var bellyCount = 7;
      for (var b = 0; b < bellyCount; b++) {
        var bx = 66 + (b / (bellyCount - 1)) * 124 + (rng() - 0.5) * 18;
        var by = 106 + (rng() - 0.5) * 16;
        var br = 34 + rng() * 22;
        var gB = ctx.createRadialGradient(bx, by, br * 0.08, bx, by, br);
        if (isStorm) {
          gB.addColorStop(0.0, 'rgba(116, 118, 152, 0.72)');
          gB.addColorStop(0.52, 'rgba(92, 94, 128, 0.36)');
          gB.addColorStop(1.0, 'rgba(78, 82, 116, 0.0)');
        } else {
          gB.addColorStop(0.0, 'rgba(244, 168, 162, 0.56)');
          gB.addColorStop(0.52, 'rgba(222, 146, 158, 0.26)');
          gB.addColorStop(1.0, 'rgba(198, 128, 152, 0.0)');
        }
        ctx.fillStyle = gB;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layer 2: Warm apricot-coral mid puffs
      var midCount = 8;
      for (var m = 0; m < midCount; m++) {
        var mx = 58 + (m / (midCount - 1)) * 140 + (rng() - 0.5) * 18;
        var my = 86 + (rng() - 0.5) * 20;
        var mr = 32 + rng() * 22;
        var gM = ctx.createRadialGradient(mx, my - mr * 0.14, mr * 0.06, mx, my, mr);
        if (isStorm) {
          gM.addColorStop(0.0, 'rgba(148, 152, 184, 0.70)');
          gM.addColorStop(0.50, 'rgba(116, 120, 152, 0.34)');
          gM.addColorStop(1.0, 'rgba(96, 100, 134, 0.0)');
        } else {
          gM.addColorStop(0.0, 'rgba(255, 218, 192, 0.76)');
          gM.addColorStop(0.50, 'rgba(255, 186, 162, 0.36)');
          gM.addColorStop(1.0, 'rgba(246, 158, 148, 0.0)');
        }
        ctx.fillStyle = gM;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layer 3: Luminous golden-ivory sunlit tops
      var topCount = 6;
      for (var t = 0; t < topCount; t++) {
        var tx = 72 + (t / (topCount - 1)) * 112 + (rng() - 0.5) * 18;
        var ty = 64 + Math.abs(t - 2.5) * 5 + (rng() - 0.5) * 12;
        var tr = 26 + rng() * 20;
        var gT = ctx.createRadialGradient(tx, ty - tr * 0.18, tr * 0.05, tx, ty, tr);
        if (isStorm) {
          gT.addColorStop(0.0, 'rgba(204, 198, 218, 0.64)');
          gT.addColorStop(0.50, 'rgba(154, 156, 186, 0.28)');
          gT.addColorStop(1.0, 'rgba(122, 126, 158, 0.0)');
        } else {
          gT.addColorStop(0.0, 'rgba(255, 250, 238, 0.88)');
          gT.addColorStop(0.46, 'rgba(255, 230, 198, 0.44)');
          gT.addColorStop(1.0, 'rgba(255, 204, 174, 0.0)');
        }
        ctx.fillStyle = gT;
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft elliptical fade mask
    ctx.globalCompositeOperation = 'destination-in';
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.scale(1.0, H / W);
    var mask = ctx.createRadialGradient(0, 0, W * 0.18, 0, 0, W * 0.49);
    mask.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    mask.addColorStop(0.68, 'rgba(255,255,255,0.85)');
    mask.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = mask;
    ctx.beginPath();
    ctx.arc(0, 0, W * 0.49, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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

    var warmTextures = [
      createSoftCloudPuffTexture(1011, 'warm'),
      createSoftCloudPuffTexture(2027, 'warm'),
      createSoftCloudPuffTexture(3049, 'warm')
    ];
    var cirrusTex = createSoftCloudPuffTexture(4099, 'cirrus');
    var mistTex = createSoftCloudPuffTexture(6011, 'mist');
    var stormTextures = [
      createSoftCloudPuffTexture(7013, 'storm'),
      createSoftCloudPuffTexture(8053, 'storm')
    ];

    function spawnCloudCluster(cx, cy, cz, scaleMul, style) {
      var cluster = new THREE.Group();
      var isStorm = style === 'storm';
      var puffCount = style === 'cirrus' ? 2 : style === 'mist' ? 2 : isStorm ? 4 : 3 + Math.floor(rng() * 2);
      var texList = isStorm ? stormTextures : warmTextures;

      for (var p = 0; p < puffCount; p++) {
        var tex = style === 'cirrus' ? cirrusTex : style === 'mist' ? mistTex : texList[Math.floor(rng() * texList.length)];
        var tint = new THREE.Color();
        if (isStorm) {
          // Starts warm lavender-peach at distance; smoothly darkens into brooding thunderheads in Storm Gorge!
          tint.setHex(0xffd8c4);
        } else if (style === 'cirrus') {
          tint.setHex(0xffd2b8);
        } else if (style === 'mist') {
          tint.setHex(0xffdfbe);
        } else {
          tint.setHex(rng() < 0.5 ? 0xfff3e6 : rng() < 0.82 ? 0xffe2c6 : 0xffd6d8);
        }

        var baseOp =
          style === 'cirrus'
            ? 0.42 + rng() * 0.18
            : style === 'mist'
              ? 0.24 + rng() * 0.12
              : isStorm
                ? 0.56 + rng() * 0.22
                : 0.48 + rng() * 0.26;

        var mat = new THREE.SpriteMaterial({
          map: tex,
          color: tint,
          transparent: true,
          opacity: baseOp,
          depthWrite: false,
          fog: true
        });
        if (isStorm) {
          stormMaterials.push({
            mat: mat,
            fairColor: new THREE.Color(0xf4c8c0),
            stormColor: new THREE.Color(rng() < 0.5 ? 0x2a3342 : 0x384354),
            fairOpacity: 0.24,
            stormOpacity: clamp(baseOp + 0.16, 0.62, 0.86)
          });
        }

        var sprite = new THREE.Sprite(mat);
        var w =
          style === 'cirrus'
            ? (340 + rng() * 260) * scaleMul
            : style === 'mist'
              ? (150 + rng() * 110) * scaleMul
              : (165 + rng() * 155) * scaleMul;
        var h =
          style === 'cirrus'
            ? w * 0.24
            : style === 'mist'
              ? w * 0.34
              : w * (0.44 + rng() * 0.14);
        sprite.scale.set(w, h, 1);
        sprite.position.set(
          (rng() - 0.5) * 135 * scaleMul,
          (rng() - 0.4) * 20 * scaleMul,
          (rng() - 0.5) * 75 * scaleMul
        );
        cluster.add(sprite);
      }

      cluster.position.set(cx, cy, cz);
      group.add(cluster);
      clouds.push({
        mesh: cluster,
        baseX: cx,
        speed: (isStorm ? 9.0 : style === 'mist' ? 1.8 : 4.0) + rng() * 4.5,
        bobPhase: rng() * Math.PI * 2,
        isStorm: isStorm
      });
    }

    // 1. Mid-altitude warm sunset cumulus flanking the canyon walls (never blocking central horizon!)
    for (var i = 0; i < 46; i++) {
      var cz = lerp(220, -6800, rng());
      var inStormBand = cz < STORM_ZONE.zEnter && cz > STORM_ZONE.zExit;
      if (inStormBand && rng() < 0.72) continue;

      var canyonX = getCanyonCenterX(clamp(cz, -6200, 200));
      var side = rng() < 0.5 ? -1 : 1;
      var cx = canyonX + side * (280 + rng() * 1100);
      var baseAlt = getCanyonFloorElevation(clamp(cz, -6200, 200)) + 295 + rng() * 260;
      spawnCloudCluster(cx, baseAlt, cz, 0.85 + rng() * 0.75, 'warm');
    }

    // 2. High-altitude wispy sunset cirrus layers across the upper twilight sky
    for (var hc = 0; hc < 22; hc++) {
      var hcz = lerp(0, -7200, rng());
      var hcx = getCanyonCenterX(clamp(hcz, -6200, 0)) + (rng() - 0.5) * 2600;
      var hcy = getCanyonFloorElevation(clamp(hcz, -6200, 0)) + 520 + rng() * 240;
      spawnCloudCluster(hcx, hcy, hcz, 0.95 + rng() * 0.75, 'cirrus');
    }

    // 3. Soft low canyon valley mist hugging river bends
    for (var m = 0; m < 18; m++) {
      var mz = lerp(-360, -4900, m / 17);
      var mx = getRiverCenterX(mz) + (rng() - 0.5) * 90;
      var my = getRiverElevation(mz) + 26 + rng() * 24;
      spawnCloudCluster(mx, my, mz, 0.75 + rng() * 0.45, 'mist');
    }

    // 4. Leg 2 Storm Gorge overhanging thunderhead deck
    for (var s = 0; s < 28; s++) {
      var sz = lerp(-2420, STORM_ZONE.zExit + 20, rng());
      var sx = getCanyonCenterX(sz) + (rng() - 0.5) * 1120;
      var sy = getCanyonFloorElevation(sz) + 245 + rng() * 175;
      spawnCloudCluster(sx, sy, sz, 1.05 + rng() * 0.65, 'storm');
    }

    // 5. Curated hero sunset clouds framing Cover, Valley & Victory skies cleanly
    var heroClouds = [
      { x: -580, y: 500, z: -2350, s: 1.15, st: 'warm' },
      { x: 520,  y: 490, z: -2420, s: 1.10, st: 'warm' },
      { x: -220, y: 660, z: -2850, s: 1.20, st: 'cirrus' },
      { x: 240,  y: 640, z: -2920, s: 1.15, st: 'cirrus' },
      { x: -540, y: 510, z: -1760, s: 1.15, st: 'warm' },
      { x: 520,  y: 520, z: -1920, s: 1.08, st: 'warm' },
      { x: -420, y: 560, z: -7120, s: 1.35, st: 'warm' },
      { x: 380,  y: 580, z: -7250, s: 1.30, st: 'warm' },
      { x: -80,  y: 680, z: -7350, s: 1.30, st: 'cirrus' }
    ];
    for (var h = 0; h < heroClouds.length; h++) {
      var item = heroClouds[h];
      spawnCloudCluster(item.x, item.y, item.z, item.s, item.st);
    }

    return { group: group, clouds: clouds, stormMaterials: stormMaterials };
  }

  // ------------------------------------------------------------------------
  // Leg 2 Storm Gorge Front: Rain Streaks & Procedural Forked Lightning Bolt
  // ------------------------------------------------------------------------
  function createForkedLightningBolt() {
    var group = new THREE.Group();
    group.visible = false;

    // Build thick volumetric ribbon quads for main bolt + 4 branching forks so WebGL renders crisp width
    function buildBoltMesh(segments, coreMat, glowMat) {
      var corePos = [];
      var glowPos = [];
      for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var a = seg[0], b = seg[1], w = seg[2];
        var gw = w * 2.6;
        for (var axis = 0; axis < 2; axis++) {
          var ox = axis === 0 ? w : 0;
          var oz = axis === 1 ? w : 0;
          corePos.push(
            a.x - ox, a.y, a.z - oz,  a.x + ox, a.y, a.z + oz,  b.x - ox * 0.82, b.y, b.z - oz * 0.82,
            a.x + ox, a.y, a.z + oz,  b.x + ox * 0.82, b.y, b.z + oz * 0.82,  b.x - ox * 0.82, b.y, b.z - oz * 0.82
          );
          var gox = axis === 0 ? gw : 0;
          var goz = axis === 1 ? gw : 0;
          glowPos.push(
            a.x - gox, a.y, a.z - goz,  a.x + gox, a.y, a.z + goz,  b.x - gox * 0.82, b.y, b.z - goz * 0.82,
            a.x + gox, a.y, a.z + goz,  b.x + gox * 0.82, b.y, b.z + goz * 0.82,  b.x - gox * 0.82, b.y, b.z - goz * 0.82
          );
        }
      }
      var coreGeo = new THREE.BufferGeometry();
      coreGeo.setAttribute('position', new THREE.Float32BufferAttribute(corePos, 3));
      var glowGeo = new THREE.BufferGeometry();
      glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
      group.add(new THREE.Mesh(glowGeo, glowMat));
      group.add(new THREE.Mesh(coreGeo, coreMat));
    }

    var coreMat = new THREE.MeshBasicMaterial({
      color: 0xf4fbff,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var glowMat = new THREE.MeshBasicMaterial({
      color: 0x5eb8ff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });

    // Crisp multi-segment jagged main trunk descending 240m from storm clouds
    var mainPts = [
      new THREE.Vector3(0, 240, 0),
      new THREE.Vector3(-8, 218, 4),
      new THREE.Vector3(5, 198, -3),
      new THREE.Vector3(-12, 176, 6),
      new THREE.Vector3(-2, 156, -4),
      new THREE.Vector3(-18, 134, 7),
      new THREE.Vector3(-8, 114, -5),
      new THREE.Vector3(-22, 92, 5),
      new THREE.Vector3(-12, 70, -4),
      new THREE.Vector3(-26, 48, 3),
      new THREE.Vector3(-16, 24, -3),
      new THREE.Vector3(-24, 0, 2)
    ];
    var segments = [];
    for (var m = 0; m < mainPts.length - 1; m++) {
      var w = lerp(1.05, 0.34, m / (mainPts.length - 1));
      segments.push([mainPts[m], mainPts[m + 1], w]);
    }

    // Fine realistic jagged secondary forks
    var forks = [
      [mainPts[2], new THREE.Vector3(24, 176, -8), new THREE.Vector3(38, 152, -12), new THREE.Vector3(48, 132, -8)],
      [mainPts[3], new THREE.Vector3(-34, 156, 10), new THREE.Vector3(-52, 132, 14), new THREE.Vector3(-64, 110, 10)],
      [mainPts[5], new THREE.Vector3(-42, 112, 12), new THREE.Vector3(-58, 86, 16), new THREE.Vector3(-66, 66, 12)],
      [mainPts[6], new THREE.Vector3(14, 92, -10), new THREE.Vector3(28, 68, -12)],
      [mainPts[8], new THREE.Vector3(-36, 48, 8), new THREE.Vector3(-46, 26, 10)]
    ];
    for (var fk = 0; fk < forks.length; fk++) {
      var fPts = forks[fk];
      for (var fi = 0; fi < fPts.length - 1; fi++) {
        segments.push([fPts[fi], fPts[fi + 1], lerp(0.55, 0.18, fi / (fPts.length - 1))]);
      }
    }

    buildBoltMesh(segments, coreMat, glowMat);

    // Bright cloud-top origin discharge halo
    var flashHaloTex = createLightHaloTexture('#ffffff', 'rgba(138, 206, 255, 0.85)');
    var flashHaloMat = new THREE.SpriteMaterial({
      map: flashHaloTex,
      color: 0xaad8ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var topFlash = new THREE.Sprite(flashHaloMat);
    topFlash.position.set(0, 236, 0);
    topFlash.scale.set(165, 95, 1);
    group.add(topFlash);

    return {
      group: group,
      coreMat: coreMat,
      glowMat: glowMat,
      flashHaloMat: flashHaloMat
    };
  }

  function buildStormFrontVisuals() {
    var dropCount = 680;
    var positions = new Float32Array(dropCount * 2 * 3);
    var offsets = [];
    var rng = mulberry32(77319);

    for (var i = 0; i < dropCount; i++) {
      offsets.push({
        x: (rng() - 0.5) * 140,
        y: (rng() - 0.5) * 76,
        z: (rng() - 0.5) * 140,
        len: 5.5 + rng() * 5.0,
        speed: 54 + rng() * 28
      });
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    var mat = new THREE.LineBasicMaterial({
      color: 0xd4e8f8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var rainMesh = new THREE.LineSegments(geo, mat);
    rainMesh.frustumCulled = false;

    var lightningBolt = createForkedLightningBolt();

    return {
      rainMesh: rainMesh,
      rainMat: mat,
      lightningBolt: lightningBolt,
      offsets: offsets,
      dropCount: dropCount,
      lightningIntensity: 0,
      lightningCooldown: 3.2,
      justFlashed: false
    };
  }

  // ------------------------------------------------------------------------
  // Runways, Glowing Edge Lights, Live 4-Unit PAPI Array, Windsocks & Chalet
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

    var apronGeo = new THREE.BoxGeometry(cfg.width + 16, 1.5, cfg.length + 26);
    var apronMat = new THREE.MeshStandardMaterial({ color: 0x242832, roughness: 0.96 });
    var apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(cfg.x, cfg.y - 0.7, midZ);
    group.add(apron);

    // Rich dark charcoal asphalt with crisp markings (never washes out under low dusk sun!)
    var tex = createRunwayTexture('36', isSummit ? '#52f0ff' : '#ffd87a');
    var deckGeo = new THREE.PlaneGeometry(cfg.width, cfg.length);
    deckGeo.rotateX(-Math.PI / 2);
    var deckMat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xa2b2cc,
      roughness: 0.92,
      metalness: 0.02
    });
    var deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(cfg.x, cfg.y + 0.14, midZ);
    group.add(deck);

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
    var redHaloTex = createLightHaloTexture('#ffdce0', 'rgba(255, 64, 78, 0.88)');
    var whiteHaloTex = createLightHaloTexture('#ffffff', 'rgba(235, 246, 255, 0.88)');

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

        var haloSp = new THREE.Sprite(isAmberEnd ? warmHaloMat : edgeHaloMat);
        haloSp.position.set(lx, cfg.y + 1.15, lz);
        haloSp.scale.set(5.4, 5.4, 1);
        group.add(haloSp);
      }
    }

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

    // Live 4-Unit PAPI (Precision Approach Path Indicator) beside Summit Touchdown Zone
    var papiUnits = null;
    if (isSummit) {
      papiUnits = [];
      var papiZ = cfg.zStart - 86;
      var boxMat = new THREE.MeshStandardMaterial({ color: 0x202634, roughness: 0.72, metalness: 0.4 });
      for (var pu = 0; pu < 4; pu++) {
        var px = cfg.x - cfg.width * 0.5 - 6.8 - pu * 3.8;
        var housing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 1.6), boxMat);
        housing.position.set(px, cfg.y + 0.8, papiZ);
        group.add(housing);

        var lensMat = new THREE.MeshBasicMaterial({ color: pu < 2 ? 0xffffff : 0xff3b4d });
        var lens = new THREE.Mesh(new THREE.CircleGeometry(0.56, 12), lensMat);
        lens.position.set(px, cfg.y + 0.85, papiZ + 0.84);
        group.add(lens);

        var haloMat = new THREE.SpriteMaterial({
          map: pu < 2 ? whiteHaloTex : redHaloTex,
          transparent: true,
          opacity: 0.94,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        var pHalo = new THREE.Sprite(haloMat);
        pHalo.position.set(px, cfg.y + 0.95, papiZ + 1.0);
        pHalo.scale.set(6.8, 6.8, 1);
        group.add(pHalo);

        papiUnits.push({
          lensMat: lensMat,
          haloMat: haloMat,
          whiteTex: whiteHaloTex,
          redTex: redHaloTex,
          isWhite: pu < 2
        });
      }
    }

    // Windsock beside runway
    var sock = createWindsock();
    sock.root.position.set(cfg.x + cfg.width * 0.5 + 11, cfg.y, cfg.zStart - 34);
    group.add(sock.root);

    // Alpine timber station / lodge beside the strip (clear of victory camera right margin)
    var hutGroup = new THREE.Group();
    var hutBody = new THREE.Mesh(
      new THREE.BoxGeometry(16, 6.2, 22),
      new THREE.MeshStandardMaterial({ color: isSummit ? 0x624230 : 0x7d4c32, roughness: 0.88 })
    );
    hutBody.position.y = 3.1;
    hutGroup.add(hutBody);

    var roof = new THREE.Mesh(
      new THREE.ConeGeometry(14.5, 4.2, 4),
      new THREE.MeshStandardMaterial({ color: isSummit ? 0x2f3b4a : 0x354252, roughness: 0.80 })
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

    hutGroup.position.set(
      cfg.x + cfg.width * 0.5 + (isSummit ? 56 : 24),
      cfg.y,
      midZ + (isSummit ? 130 : 45)
    );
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
      summitPillar: summitPillar,
      papiUnits: papiUnits
    };
  }

  // ------------------------------------------------------------------------
  // Public Factory: SS.createTerrain(scene)
  // ------------------------------------------------------------------------
  SS.createTerrain = function (scene) {
    var fogColorBase = new THREE.Color(0x412248);
    var fogColorStorm = new THREE.Color(0x28323e);
    var sunColorFair = new THREE.Color(0xff9f40);
    var sunColorStorm = new THREE.Color(0x88a0bc);
    var hemiSkyFair = new THREE.Color(0x8864b4);
    var hemiSkyStorm = new THREE.Color(0x526276);
    scene.fog = new THREE.FogExp2(fogColorBase.getHex(), 0.000072);

    // High-contrast Golden-Hour Lighting Rig
    var hemiLight = new THREE.HemisphereLight(0x8864b4, 0x0d1c24, 0.52);
    scene.add(hemiLight);

    var sunLight = new THREE.DirectionalLight(0xff9f40, 2.38);
    sunLight.position.copy(KEY_LIGHT_DIR).multiplyScalar(3200);
    scene.add(sunLight);

    var fillLight = new THREE.DirectionalLight(0xf68a6e, 0.44);
    fillLight.position.set(1600, 950, 1900);
    scene.add(fillLight);

    var lightningLight = new THREE.DirectionalLight(0xc8e0ff, 0.0);
    lightningLight.position.set(400, 2200, -1800);
    scene.add(lightningLight);

    var sky = createSkyDome();
    scene.add(sky.mesh);

    var sunSpriteMat = new THREE.SpriteMaterial({
      map: createSunGlowTexture(),
      color: 0xffc668,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(2200, 2200, 1);
    scene.add(sunSprite);

    var valleyMesh = createValleyMesh();
    scene.add(valleyMesh);

    var distantPeaks = createDistantPeaks();
    scene.add(distantPeaks);

    var river = createRiverRibbon();
    scene.add(river.group);

    var forest = createPineForest();
    scene.add(forest);

    var cloudBank = buildSoftCloudSprites();
    scene.add(cloudBank.group);

    var stormFront = buildStormFrontVisuals();
    scene.add(stormFront.rainMesh);
    scene.add(stormFront.lightningBolt.group);

    var valleyStrip = createRunwayStructure(VALLEY_RUNWAY, false);
    scene.add(valleyStrip.group);

    var summitStrip = createRunwayStructure(SUMMIT_RUNWAY, true);
    scene.add(summitStrip.group);

    var summitActive = false;
    var currentStormMix = 0;

    function setSummitBeaconActive(active) {
      summitActive = !!active;
    }

    // Live 4-Light PAPI Glide-Slope Evaluation (ideal alpine glide path ~4.8 deg)
    var papiThresholds = [2.6, 4.0, 5.6, 7.2];
    function updatePapiLights(planePos) {
      var units = summitStrip.papiUnits;
      if (!units) return { lights: [true, true, false, false], angleDeg: 4.8, status: 'ON PATH' };

      var tdZ = SUMMIT_RUNWAY.zStart - 86;
      var distZ = planePos ? Math.max(20, planePos.z - tdZ) : 400;
      var dY = planePos ? Math.max(-20, planePos.y - SUMMIT_RUNWAY.y) : 34;
      var angleDeg = (Math.atan2(dY, distZ) * 180) / Math.PI;
      var whites = 0;
      var states = [];

      for (var i = 0; i < 4; i++) {
        var isWhite = angleDeg >= papiThresholds[i];
        if (isWhite) whites++;
        states.push(isWhite);
        if (units[i].isWhite !== isWhite) {
          units[i].isWhite = isWhite;
          units[i].lensMat.color.setHex(isWhite ? 0xffffff : 0xff3b4d);
          units[i].haloMat.map = isWhite ? units[i].whiteTex : units[i].redTex;
          units[i].haloMat.needsUpdate = true;
        }
      }

      var status = whites === 2 ? 'ON GLIDESLOPE' : whites > 2 ? 'HIGH' : 'LOW';
      return { lights: states, angleDeg: angleDeg, status: status, whites: whites };
    }

    function triggerLightningBolt(basePos, intensity, rotY) {
      var bolt = stormFront.lightningBolt;
      if (!bolt) return;
      if (basePos) bolt.group.position.copy(basePos);
      bolt.group.rotation.y = rotY || 0;
      stormFront.lightningIntensity = clamp(intensity !== undefined ? intensity : 1.0, 0, 1.2);
      bolt.group.visible = stormFront.lightningIntensity > 0.05;
      bolt.coreMat.opacity = clamp(stormFront.lightningIntensity, 0, 1);
      bolt.glowMat.opacity = clamp(stormFront.lightningIntensity * 0.48, 0, 0.55);
      bolt.flashHaloMat.opacity = clamp(stormFront.lightningIntensity * 0.85, 0, 0.90);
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

      if (currentStormMix > 0.35 && forcedStormMix === undefined) {
        stormFront.lightningCooldown -= dt;
        if (stormFront.lightningCooldown <= 0) {
          var sideSign = Math.sin(elapsedTime * 1.9) >= 0 ? 1 : -1;
          var boltZ = (focusPos ? focusPos.z : -2800) - 340;
          var boltX = getCanyonCenterX(boltZ) + sideSign * 115;
          var boltY = getHeightAt(boltX, boltZ) - 10;
          triggerLightningBolt(new THREE.Vector3(boltX, boltY, boltZ), 1.0, sideSign * 0.35);
          stormFront.lightningCooldown = 5.0 + (Math.sin(elapsedTime * 3.1) * 0.5 + 0.5) * 6.0;
          stormFront.justFlashed = true;
        }
      }
      if (forcedStormMix === undefined || forcedStormMix === null) {
        stormFront.lightningIntensity = Math.max(0, stormFront.lightningIntensity - dt * 3.2);
      }

      var bolt = stormFront.lightningBolt;
      if (bolt) {
        var bVis = stormFront.lightningIntensity > 0.05 && currentStormMix > 0.2;
        bolt.group.visible = bVis;
        if (bVis) {
          bolt.coreMat.opacity = clamp(stormFront.lightningIntensity, 0, 1);
          bolt.glowMat.opacity = clamp(stormFront.lightningIntensity * 0.46, 0, 0.52);
          bolt.flashHaloMat.opacity = clamp(stormFront.lightningIntensity * 0.82, 0, 0.88);
        }
      }

      sky.material.uniforms.uStormMix.value = currentStormMix;
      sky.material.uniforms.uLightning.value = stormFront.lightningIntensity;
      sky.material.uniforms.uTime.value = elapsedTime;
      scene.fog.color.copy(fogColorBase).lerp(fogColorStorm, smoothstep(0.05, 0.85, currentStormMix));
      scene.fog.density = lerp(0.000072, 0.000235, currentStormMix);
      sunLight.color.copy(sunColorFair).lerp(sunColorStorm, smoothstep(0.05, 0.85, currentStormMix));
      sunLight.intensity = lerp(2.38, 0.72, currentStormMix);
      hemiLight.color.copy(hemiSkyFair).lerp(hemiSkyStorm, smoothstep(0.05, 0.85, currentStormMix));
      fillLight.intensity = lerp(0.44, 0.14, currentStormMix);
      sunSpriteMat.opacity = lerp(0.76, 0.02, smoothstep(0.10, 0.80, currentStormMix));
      lightningLight.intensity = stormFront.lightningIntensity * 2.4;

      var smList = cloudBank.stormMaterials;
      var flashAdd = stormFront.lightningIntensity * 0.42;
      var stormColMix = smoothstep(0.05, 0.65, currentStormMix);
      for (var sm = 0; sm < smList.length; sm++) {
        var entry = smList[sm];
        entry.mat.color.copy(entry.fairColor).lerp(entry.stormColor, stormColMix);
        entry.mat.color.r = clamp(entry.mat.color.r + flashAdd, 0, 1);
        entry.mat.color.g = clamp(entry.mat.color.g + flashAdd * 1.05, 0, 1);
        entry.mat.color.b = clamp(entry.mat.color.b + flashAdd * 1.25, 0, 1);
        entry.mat.opacity = lerp(entry.fairOpacity, entry.stormOpacity, stormColMix);
      }

      stormFront.rainMesh.visible = currentStormMix > 0.06;
      stormFront.rainMat.opacity = clamp(currentStormMix * 0.66, 0, 0.68);

      if (stormFront.rainMesh.visible && focusPos) {
        var arr = stormFront.rainMesh.geometry.attributes.position.array;
        var offs = stormFront.offsets;
        var windSkew = (windX || 0) * 0.24;

        for (var i = 0; i < stormFront.dropCount; i++) {
          var o = offs[i];
          o.y -= o.speed * dt;
          o.x += windSkew * o.speed * dt * 0.15;
          if (o.y < -38) o.y += 76;
          if (o.x > 70) o.x -= 140;
          if (o.x < -70) o.x += 140;

          var wx = focusPos.x + o.x;
          var wy = focusPos.y + o.y;
          var wz = focusPos.z + o.z - 22;

          var idx = i * 6;
          arr[idx] = wx;
          arr[idx + 1] = wy;
          arr[idx + 2] = wz;
          arr[idx + 3] = wx - windSkew * 1.05;
          arr[idx + 4] = wy + o.len;
          arr[idx + 5] = wz - 1.8;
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
        sunSprite.position.copy(cameraPos).addScaledVector(SUN_DIRECTION, 8200);
      }

      river.texture.offset.y -= dt * 0.30;
      river.glintTexture.offset.y -= dt * 0.44;
      river.glintTexture.offset.x = Math.sin(elapsedTime * 0.5) * 0.04;

      var clouds = cloudBank.clouds;
      for (var i = 0; i < clouds.length; i++) {
        var c = clouds[i];
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > c.baseX + 1600) c.mesh.position.x -= 3200;
        c.mesh.position.y += Math.sin(elapsedTime * 0.35 + c.bobPhase) * dt * 0.45;
      }

      var stormState = updateStormFront(
        dt,
        elapsedTime,
        focusPos || cameraPos,
        windStrength,
        forcedStormMix
      );

      var gust = windStrength || 0;
      var sockSwing = Math.sin(elapsedTime * 3.4) * 0.14 + gust * 0.045;
      valleyStrip.windsock.pivot.rotation.y = 0.55 + sockSwing;
      summitStrip.windsock.pivot.rotation.y = 1.15 + sockSwing * 1.4;

      var pulse = 0.85 + 0.32 * Math.sin(elapsedTime * 5.2);
      valleyStrip.beaconOrb.scale.setScalar(pulse);
      summitStrip.beaconOrb.scale.setScalar(
        summitActive ? 1.15 + 0.42 * Math.sin(elapsedTime * 7.5) : pulse
      );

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
      triggerLightningBolt: triggerLightningBolt,
      updatePapiLights: updatePapiLights,
      updateStormFront: updateStormFront,
      update: update
    };
  };
})();
