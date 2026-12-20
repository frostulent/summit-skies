/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Glass Aviation HUD, Minimap & Riveted Cockpit
   Updates glowing cyan/amber DOM panels, scrolling compass tape, live wind,
   tactical course minimap + terrain elevation profile canvas, Ghost Rival
   split chip, 4-light PAPI glide-slope bar, airshow smoke/flaps status,
   floating callout banners, victory/defeat reports, storm canopy raindrop
   glass overlay, and the riveted 5-gauge cockpit dashboard with annunciators.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  var COMPASS_PX_PER_DEG = 3.2;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function formatTime(seconds) {
    var s = Math.max(0, Math.ceil(seconds));
    var m = Math.floor(s / 60);
    var rem = s % 60;
    return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
  }

  function formatScore(n) {
    return Math.round(n || 0).toLocaleString('en-US');
  }

  function shortestAngleDiffDeg(a, b) {
    return ((a - b + 540) % 360) - 180;
  }

  // Deterministic pseudo-random helper for canopy raindrop layout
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

  SS.createHUD = function (totalStars) {
    var els = {
      hud: document.getElementById('hud'),
      muteBadge: document.getElementById('hud-mute-badge'),
      alt: document.getElementById('hud-alt'),
      agl: document.getElementById('hud-agl'),
      vsiArrow: document.getElementById('hud-vsi-arrow'),
      vsi: document.getElementById('hud-vsi'),
      thermalPill: document.getElementById('hud-thermal-pill'),
      skimPill: document.getElementById('hud-skim-pill'),
      nearMissPill: document.getElementById('hud-nearmiss-pill'),

      minimapPanel: document.getElementById('hud-minimap-panel'),
      minimapCanvas: document.getElementById('minimap-canvas'),
      rivalChip: document.getElementById('hud-rival-chip'),

      compassTape: document.getElementById('compass-tape'),
      compassTargetBug: document.getElementById('compass-target-bug'),
      hdg: document.getElementById('hud-hdg'),
      windChip: document.getElementById('hud-wind-chip'),
      windVal: document.getElementById('hud-wind-val'),
      legBanner: document.getElementById('hud-leg-banner'),
      legCode: document.getElementById('hud-leg-code'),
      legName: document.getElementById('hud-leg-name'),
      legObj: document.getElementById('hud-leg-obj'),

      spd: document.getElementById('hud-spd'),
      brakeTag: document.getElementById('hud-brake-tag'),
      thrPct: document.getElementById('hud-thr-pct'),
      thrFill: document.getElementById('hud-thr-fill'),
      fuelPct: document.getElementById('hud-fuel-pct'),
      fuelFill: document.getElementById('hud-fuel-fill'),
      smokePill: document.getElementById('hud-smoke-pill'),
      flapsPill: document.getElementById('hud-flaps-pill'),
      comboBadge: document.getElementById('hud-combo-badge'),
      comboMult: document.getElementById('hud-combo-mult'),

      warningBanner: document.getElementById('hud-warning-banner'),
      warningIcon: document.getElementById('hud-warning-icon'),
      warningText: document.getElementById('hud-warning-text'),
      approachBar: document.getElementById('hud-approach-bar'),
      papiStrip: document.getElementById('hud-papi-strip'),
      papiGs: document.getElementById('hud-papi-gs'),
      chkSpd: document.getElementById('chk-spd'),
      chkSink: document.getElementById('chk-sink'),
      chkAlign: document.getElementById('chk-align'),

      reticle: document.getElementById('hud-reticle'),
      targetMarker: document.getElementById('hud-target-marker'),
      targetArrow: document.getElementById('target-arrow'),
      targetLabel: document.getElementById('target-label'),
      targetDist: document.getElementById('target-dist'),
      toastLayer: document.getElementById('hud-toast-layer'),

      cockpitOverlay: document.getElementById('cockpit-overlay'),
      cockpitCanvas: document.getElementById('cockpit-canvas'),
      cockpitRainCanvas: document.getElementById('cockpit-rain-canvas'),

      score: document.getElementById('hud-score'),
      stars: document.getElementById('hud-stars'),
      starsMax: document.getElementById('hud-stars-max'),
      courseDots: document.getElementById('course-dots'),
      rings: document.getElementById('hud-rings'),
      timer: document.getElementById('hud-timer'),
      phaseLine: document.getElementById('hud-phase-line'),

      titleScreen: document.getElementById('title-screen'),
      pauseScreen: document.getElementById('pause-screen'),
      victoryScreen: document.getElementById('victory-screen'),
      defeatScreen: document.getElementById('defeat-screen'),

      vicGrade: document.getElementById('vic-grade'),
      vicLandingTag: document.getElementById('vic-landing-tag'),
      vicTime: document.getElementById('vic-time'),
      vicRings: document.getElementById('vic-rings'),
      vicRival: document.getElementById('vic-rival'),
      vicStars: document.getElementById('vic-stars'),
      vicTouchdown: document.getElementById('vic-touchdown'),
      vicScore: document.getElementById('vic-score'),

      defCause: document.getElementById('def-cause'),
      defDetail: document.getElementById('def-detail'),
      defRings: document.getElementById('def-rings'),
      defStars: document.getElementById('def-stars'),
      defTime: document.getElementById('def-time'),
      defScore: document.getElementById('def-score')
    };

    var cockpitCtx = els.cockpitCanvas.getContext('2d');
    var minimapCtx = els.minimapCanvas ? els.minimapCanvas.getContext('2d') : null;
    var rainCtx = els.cockpitRainCanvas ? els.cockpitRainCanvas.getContext('2d') : null;
    var papiBulbs = els.papiStrip ? els.papiStrip.querySelectorAll('.papi-bulb') : [];

    if (els.starsMax) els.starsMax.textContent = String(totalStars || 32);

    // Pre-generate deterministic canopy raindrop descriptors (perimeter-biased so center stays readable)
    var canopyDrops = [];
    (function initCanopyDrops() {
      var rng = mulberry32(90210);
      for (var i = 0; i < 68; i++) {
        // Place most droplets along upper/left/right canopy glass periphery
        var edge = rng();
        var nx, ny;
        if (edge < 0.36) {
          nx = rng() * 0.28;
          ny = 0.08 + rng() * 0.68;
        } else if (edge < 0.72) {
          nx = 0.72 + rng() * 0.28;
          ny = 0.08 + rng() * 0.68;
        } else {
          nx = 0.16 + rng() * 0.68;
          ny = 0.02 + rng() * 0.24;
        }
        canopyDrops.push({
          nx: nx,
          ny: ny,
          r: 2.2 + rng() * 4.4,
          tail: 14 + rng() * 34,
          speed: 0.12 + rng() * 0.26,
          phase: rng()
        });
      }
    })();

    // ---- Build Scrolling Heading Compass Tape (-180° .. 540°) ----
    var cardinalMap = {
      0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
      180: 'S', 225: 'SW', 270: 'W', 315: 'NW'
    };

    function buildCompassTape() {
      var frag = document.createDocumentFragment();
      for (var deg = -180; deg <= 540; deg += 5) {
        var norm = ((deg % 360) + 360) % 360;
        var tick = document.createElement('div');
        tick.className = 'compass-tick';
        var isCardinal = cardinalMap[norm] !== undefined && norm % 90 === 0;
        var isIntercardinal = cardinalMap[norm] !== undefined && !isCardinal;
        var isMajor = norm % 15 === 0;

        if (isCardinal) tick.classList.add('cardinal');
        else if (isMajor || isIntercardinal) tick.classList.add('major');

        tick.style.left = (deg + 180) * COMPASS_PX_PER_DEG + 'px';

        if (isCardinal || isIntercardinal) {
          var lbl = document.createElement('span');
          lbl.className = 'compass-tick-label';
          lbl.textContent = cardinalMap[norm];
          tick.appendChild(lbl);
        } else if (norm % 30 === 0) {
          var numLbl = document.createElement('span');
          numLbl.className = 'compass-tick-label';
          numLbl.textContent = String(norm / 10).padStart(2, '0');
          tick.appendChild(numLbl);
        }

        var mark = document.createElement('span');
        mark.className = 'compass-tick-mark';
        tick.appendChild(mark);
        frag.appendChild(tick);
      }
      els.compassTape.innerHTML = '';
      els.compassTape.appendChild(frag);
    }

    var ribbonDots = [];
    function buildCourseRibbon() {
      els.courseDots.innerHTML = '';
      ribbonDots = [];
      for (var i = 0; i < 12; i++) {
        var dot = document.createElement('span');
        dot.className = 'ribbon-dot';
        els.courseDots.appendChild(dot);
        ribbonDots.push(dot);
      }
    }

    buildCompassTape();
    buildCourseRibbon();

    var projVec = new THREE.Vector3();

    function pushToast(text, kind) {
      var node = document.createElement('div');
      node.className = 'hud-toast' + (kind ? ' ' + kind : '');
      node.textContent = text;
      els.toastLayer.appendChild(node);
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 1350);
    }

    function clearToasts() {
      els.toastLayer.innerHTML = '';
    }

    function setModeScreen(mode) {
      els.titleScreen.classList.toggle('hidden', mode !== 'title');
      els.pauseScreen.classList.toggle('hidden', mode !== 'pause');
      els.victoryScreen.classList.toggle('hidden', mode !== 'victory');
      els.defeatScreen.classList.toggle('hidden', mode !== 'defeat');
      var showHud = mode === 'playing' || mode === 'pause';
      els.hud.classList.toggle('hidden', !showHud);
      if (!showHud && els.cockpitRainCanvas) {
        els.cockpitRainCanvas.classList.add('hidden');
      }
    }

    function setCockpitMode(isCockpit) {
      document.body.classList.toggle('mode-cockpit', !!isCockpit);
      els.cockpitOverlay.classList.toggle('hidden', !isCockpit);
      if (!isCockpit && els.cockpitRainCanvas) {
        els.cockpitRainCanvas.classList.add('hidden');
      }
    }

    function setMuted(isMuted) {
      els.muteBadge.classList.toggle('hidden', !isMuted);
    }

    function setSmokeMode(smokeMode) {
      if (!els.smokePill || !smokeMode) return;
      if (smokeMode.id === 1) {
        els.smokePill.textContent = 'SMOKE · CRIMSON';
        els.smokePill.className = 'sys-pill smoke-on';
      } else if (smokeMode.id === 2) {
        els.smokePill.textContent = 'SMOKE · WHITE';
        els.smokePill.className = 'sys-pill smoke-white';
      } else {
        els.smokePill.textContent = 'SMOKE · OFF (X)';
        els.smokePill.className = 'sys-pill';
      }
    }

    function populateVictory(report) {
      els.vicGrade.textContent = report.grade;
      els.vicLandingTag.textContent = report.landingRating;
      els.vicTime.textContent = formatTime(report.elapsedSeconds);
      var comboNote = report.maxCombo && report.maxCombo >= 2 ? ' · ×' + report.maxCombo : '';
      els.vicRings.textContent = report.ringsCleared + ' / 12' + comboNote;
      els.vicStars.textContent = report.starsCollected + ' / ' + report.totalStars;
      els.vicTouchdown.textContent =
        report.touchdownKmh + ' km/h · -' + report.touchdownSink.toFixed(1) + ' m/s';
      els.vicScore.textContent = formatScore(report.score);

      if (els.vicRival) {
        var rDelta = report.rivalDelta !== undefined ? report.rivalDelta : (report.elapsedSeconds - 128);
        if (rDelta <= 0) {
          els.vicRival.textContent = 'BEAT ' + rDelta.toFixed(1) + 's';
          els.vicRival.className = 'stat-v emerald';
        } else {
          els.vicRival.textContent = '+' + rDelta.toFixed(1) + 's BEHIND';
          els.vicRival.className = 'stat-v amber';
        }
      }
    }

    function populateDefeat(report) {
      els.defCause.textContent = report.cause;
      els.defDetail.textContent = report.detail;
      els.defRings.textContent = report.ringsCleared + ' / 12';
      els.defStars.textContent = String(report.starsCollected);
      els.defTime.textContent = formatTime(report.elapsedSeconds);
      els.defScore.textContent = formatScore(report.score);
    }

    // ======================================================================
    // Tactical Course Minimap & Terrain Elevation Profile Renderer
    // ======================================================================
    function drawMinimapProfile(state, course, terrain, rival, ringsCleared) {
      if (!minimapCtx) return;
      var ctx = minimapCtx;
      var W = els.minimapCanvas.width;
      var H = els.minimapCanvas.height;
      ctx.clearRect(0, 0, W, H);

      var zMin = terrain.SUMMIT_RUNWAY.zEnd;
      var zMax = terrain.VALLEY_RUNWAY.zStart;
      var zSpan = zMax - zMin;

      function zToX(z) {
        return 10 + clamp((zMax - z) / zSpan, 0, 1) * (W - 20);
      }
      function xToTopY(x) {
        return 21 + clamp(x / 460, -1, 1) * 14;
      }
      function altToBotY(y) {
        return 68 - clamp((y - 10) / 480, 0, 1) * 24;
      }

      // Subtle divider between top-down course map and bottom elevation strip
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(4, 40);
      ctx.lineTo(W - 4, 40);
      ctx.stroke();

      // Storm Gorge zone shading
      var stX0 = zToX(terrain.STORM_ZONE.zEnter);
      var stX1 = zToX(terrain.STORM_ZONE.zExit);
      ctx.fillStyle = 'rgba(134, 114, 255, 0.14)';
      ctx.fillRect(stX0, 2, stX1 - stX0, 36);

      // Top-down winding canyon spine corridor
      ctx.beginPath();
      for (var s = 0; s <= 32; s++) {
        var sz = zMax - (s / 32) * zSpan;
        var sx = zToX(sz);
        var sy = xToTopY(terrain.getCanyonCenterX(sz));
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.28)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Ring blips on top-down map
      for (var r = 0; r < course.rings.length; r++) {
        var rg = course.rings[r];
        var rx = zToX(rg.position.z);
        var ry = xToTopY(rg.position.x);
        ctx.beginPath();
        ctx.arc(rx, ry, r === ringsCleared ? 3.2 : 2.0, 0, Math.PI * 2);
        ctx.fillStyle = rg.passed
          ? '#44f2a6'
          : r === ringsCleared
            ? '#ffe074'
            : 'rgba(255, 190, 79, 0.45)';
        ctx.fill();
      }

      // Summit strip bar on top-down map
      ctx.fillStyle = '#48f0ff';
      ctx.fillRect(W - 14, xToTopY(terrain.SUMMIT_RUNWAY.x) - 3, 6, 6);

      // Bottom elevation profile curve (Valley floor -> Summit plateau)
      ctx.beginPath();
      ctx.moveTo(10, 69);
      for (var e = 0; e <= 32; e++) {
        var ez = zMax - (e / 32) * zSpan;
        var ex = zToX(ez);
        var ey = altToBotY(terrain.getCanyonFloorElevation(ez));
        ctx.lineTo(ex, ey);
      }
      ctx.lineTo(W - 10, 69);
      ctx.closePath();
      var elevG = ctx.createLinearGradient(0, 42, 0, 70);
      elevG.addColorStop(0, 'rgba(68, 242, 166, 0.34)');
      elevG.addColorStop(1, 'rgba(20, 60, 56, 0.08)');
      ctx.fillStyle = elevG;
      ctx.fill();

      ctx.strokeStyle = 'rgba(68, 242, 166, 0.62)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Plot Rival Ghost on both top-down & elevation profile (cyan diamond)
      if (rival && rival.state && rival.state.visible) {
        var rPos = rival.state.position;
        var rvx = zToX(rPos.z);
        var rvy = xToTopY(rPos.x);
        var rva = altToBotY(rPos.y);

        ctx.fillStyle = '#48f0ff';
        ctx.save();
        ctx.translate(rvx, rvy);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
        ctx.restore();

        ctx.beginPath();
        ctx.arc(rvx, rva, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Plot Player aircraft on both top-down & elevation profile (bright amber)
      var px = zToX(state.position.z);
      var py = xToTopY(state.position.x);
      var pa = altToBotY(state.position.y);

      ctx.fillStyle = '#ffd56a';
      ctx.beginPath();
      ctx.moveTo(px + 4.5, py);
      ctx.lineTo(px - 3.2, py - 3.2);
      ctx.lineTo(px - 3.2, py + 3.2);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, pa, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ======================================================================
    // Storm Canopy Glass Raindrops Overlay (Cockpit View)
    // ======================================================================
    function drawCockpitRain(viewW, viewH, stormIntensity, windX, elapsedTime) {
      if (!els.cockpitRainCanvas || !rainCtx) return;
      var active = stormIntensity > 0.08;
      els.cockpitRainCanvas.classList.toggle('hidden', !active);
      if (!active) return;

      if (els.cockpitRainCanvas.width !== viewW || els.cockpitRainCanvas.height !== viewH) {
        els.cockpitRainCanvas.width = viewW;
        els.cockpitRainCanvas.height = viewH;
      }

      var ctx = rainCtx;
      ctx.clearRect(0, 0, viewW, viewH);

      var alpha = clamp(stormIntensity * 0.85, 0.15, 0.82);
      var slant = clamp((windX || 0) * 1.4, -18, 18);

      // Subtle misty wet vignette along outer cockpit glass rim
      var vig = ctx.createRadialGradient(
        viewW * 0.5, viewH * 0.45, Math.min(viewW, viewH) * 0.34,
        viewW * 0.5, viewH * 0.48, Math.max(viewW, viewH) * 0.65
      );
      vig.addColorStop(0, 'rgba(130, 175, 220, 0.0)');
      vig.addColorStop(1, 'rgba(110, 156, 205, ' + (alpha * 0.18).toFixed(3) + ')');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);

      // Glistening canopy droplets & wind-driven water trails
      for (var i = 0; i < canopyDrops.length; i++) {
        var d = canopyDrops[i];
        var slide = ((d.phase + elapsedTime * d.speed) % 1 + 1) % 1;
        var dx = d.nx * viewW + Math.sin(slide * 4 + i) * 3;
        var dy = d.ny * viewH + slide * 36;
        if (dy > viewH - 220) continue; // Keep off dashboard

        // Water streak tail blown outward/upward by slipstream
        var tailX = dx - slant * 0.65;
        var tailY = dy - d.tail;
        var sGrad = ctx.createLinearGradient(dx, dy, tailX, tailY);
        sGrad.addColorStop(0, 'rgba(204, 236, 255, ' + (alpha * 0.44).toFixed(2) + ')');
        sGrad.addColorStop(1, 'rgba(180, 220, 255, 0.0)');
        ctx.strokeStyle = sGrad;
        ctx.lineWidth = d.r * 0.72;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        // Refractive droplet bead with crisp bright specular highlight dot
        ctx.beginPath();
        ctx.ellipse(dx, dy, d.r * 0.85, d.r * 1.15, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(192, 232, 255, ' + (alpha * 0.32).toFixed(2) + ')';
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = 'rgba(235, 248, 255, ' + (alpha * 0.52).toFixed(2) + ')';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(dx - d.r * 0.25, dy - d.r * 0.3, d.r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (alpha * 0.78).toFixed(2) + ')';
        ctx.fill();
      }
    }

    // ======================================================================
    // Riveted Metallic 5-Gauge Cockpit Dashboard + Annunciator Warning Strip
    // ======================================================================
    function drawRivet(ctx, x, y) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#25334a';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgba(160, 214, 255, 0.34)';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 1.8, y);
      ctx.lineTo(x + 1.8, y);
      ctx.strokeStyle = 'rgba(6, 10, 18, 0.7)';
      ctx.stroke();
    }

    function drawDialBezel(ctx, cx, cy, r, accentColor) {
      // Corner mounting screws on panel plate
      var sc = r * 0.86;
      drawRivet(ctx, cx - sc, cy - sc * 0.82);
      drawRivet(ctx, cx + sc, cy - sc * 0.82);
      drawRivet(ctx, cx - sc, cy + sc * 0.82);
      drawRivet(ctx, cx + sc, cy + sc * 0.82);

      var grad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.15, cx, cy, r);
      grad.addColorStop(0, '#142034');
      grad.addColorStop(0.86, '#090f1d');
      grad.addColorStop(1, '#1d2d48');

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.lineWidth = 2.4;
      ctx.strokeStyle = accentColor || 'rgba(72, 240, 255, 0.55)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.stroke();
    }

    function drawGlassGlint(ctx, cx, cy, r) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
      ctx.clip();
      var glint = ctx.createLinearGradient(cx - r, cy - r, cx + r * 0.3, cy + r * 0.2);
      glint.addColorStop(0, 'rgba(210, 240, 255, 0.11)');
      glint.addColorStop(0.45, 'rgba(210, 240, 255, 0.03)');
      glint.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = glint;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    }

    function drawCockpitInstruments(state, waypoint, course, terrain, rival, smokeMode, ringsCleared) {
      var ctx = cockpitCtx;
      var W = els.cockpitCanvas.width;
      var H = els.cockpitCanvas.height;
      ctx.clearRect(0, 0, W, H);

      // ---- Sculpted Riveted Gunmetal Aviation Coaming ----
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(14, H);
      ctx.lineTo(42, 54);
      ctx.quadraticCurveTo(130, 12, 296, 8);
      ctx.lineTo(W - 296, 8);
      ctx.quadraticCurveTo(W - 130, 12, W - 42, 54);
      ctx.lineTo(W - 14, H);
      ctx.closePath();

      var dashGrad = ctx.createLinearGradient(0, 8, 0, H);
      dashGrad.addColorStop(0, 'rgba(24, 34, 54, 0.96)');
      dashGrad.addColorStop(0.18, 'rgba(13, 20, 35, 0.97)');
      dashGrad.addColorStop(1, 'rgba(7, 11, 20, 0.99)');
      ctx.fillStyle = dashGrad;
      ctx.fill();

      // Subtle brushed metallic horizontal sheen texture inside panel
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(180, 220, 255, 0.035)';
      ctx.lineWidth = 1;
      for (var ly = 16; ly < H; ly += 4) {
        ctx.beginPath();
        ctx.moveTo(14, ly);
        ctx.lineTo(W - 14, ly);
        ctx.stroke();
      }
      ctx.restore();

      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(84, 224, 255, 0.48)';
      ctx.stroke();

      // Glare-shield perimeter rivets
      var rivetPts = [
        [72, 62], [140, 32], [220, 20], [W - 220, 20], [W - 140, 32], [W - 72, 62],
        [44, 152], [W - 44, 152]
      ];
      for (var rv = 0; rv < rivetPts.length; rv++) {
        drawRivet(ctx, rivetPts[rv][0], rivetPts[rv][1]);
      }

      // ---- Backlit 7-Lamp Master Annunciator Warning Strip ----
      var annItems = [
        { label: 'MASTER', on: !!(state.isStalling || state.lowFuel || state.fuelOut), col: '#ff4f5e', bg: 'rgba(255,79,94,0.28)' },
        { label: 'STALL',  on: !!(state.isStalling || state.stallWarning), col: '#ff5c6c', bg: 'rgba(255,79,94,0.26)' },
        { label: 'FUEL',   on: !!(state.lowFuel || state.fuelOut), col: '#ffbe4f', bg: 'rgba(255,190,79,0.24)' },
        { label: 'STORM',  on: !!state.inStorm, col: '#b8a8ff', bg: 'rgba(146,128,255,0.28)' },
        { label: 'FLAPS',  on: !!state.flapsDeployed, col: '#48f0ff', bg: 'rgba(72,240,255,0.24)' },
        { label: 'SMOKE',  on: !!(smokeMode && smokeMode.id > 0), col: '#ff9678', bg: 'rgba(240,86,92,0.24)' },
        { label: 'RIVAL',  on: !!(rival && rival.state && rival.state.deltaSeconds < 0), col: '#44f2a6', bg: 'rgba(68,242,166,0.24)' }
      ];
      var pillW = 52;
      var gap = 6;
      var stripW = annItems.length * pillW + (annItems.length - 1) * gap;
      var sx0 = (W - stripW) * 0.5;
      var sy0 = 15;

      ctx.fillStyle = 'rgba(4, 8, 16, 0.86)';
      ctx.fillRect(sx0 - 6, sy0 - 3, stripW + 12, 20);
      ctx.strokeStyle = 'rgba(120, 198, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx0 - 6, sy0 - 3, stripW + 12, 20);

      ctx.font = 'bold 8.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var ai = 0; ai < annItems.length; ai++) {
        var it = annItems[ai];
        var ax = sx0 + ai * (pillW + gap);
        ctx.fillStyle = it.on ? it.bg : 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(ax, sy0, pillW, 14);
        ctx.strokeStyle = it.on ? it.col : 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ax, sy0, pillW, 14);
        ctx.fillStyle = it.on ? it.col : 'rgba(180, 205, 230, 0.34)';
        ctx.fillText(it.label, ax + pillW * 0.5, sy0 + 7.5);
      }
      ctx.restore();

      var cy = 128;
      var rSmall = 73;
      var rCenter = 84;

      // ====================================================================
      // GAUGE 1 (Far Left): AIRSPEED INDICATOR (km/h)
      // ====================================================================
      var x1 = 148;
      drawDialBezel(ctx, x1, cy, rSmall, 'rgba(255, 190, 79, 0.65)');
      var spdKmh = Math.round(state.speed * 3.6);
      var startA = Math.PI * 0.86;
      var sweepA = Math.PI * 1.28;

      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x1, cy, rSmall - 11, startA, startA + sweepA * (100 / 320));
      ctx.strokeStyle = 'rgba(255, 79, 94, 0.88)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x1, cy, rSmall - 11, startA + sweepA * (100 / 320), startA + sweepA * (240 / 320));
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.76)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x1, cy, rSmall - 11, startA + sweepA * (240 / 320), startA + sweepA);
      ctx.strokeStyle = 'rgba(255, 190, 79, 0.85)';
      ctx.stroke();

      ctx.fillStyle = '#d8ebff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var s = 0; s <= 320; s += 40) {
        var ang = startA + sweepA * (s / 320);
        ctx.fillText(String(s), x1 + Math.cos(ang) * (rSmall - 24), cy + Math.sin(ang) * (rSmall - 24));
      }

      ctx.fillStyle = 'rgba(206, 224, 246, 0.68)';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('AIRSPEED', x1, cy - 18);
      ctx.fillStyle = '#ffbe4f';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(String(spdKmh) + ' KM/H', x1, cy + 37);

      var spdAng = startA + sweepA * clamp(spdKmh / 320, 0, 1);
      ctx.save();
      ctx.translate(x1, cy);
      ctx.rotate(spdAng);
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(rSmall - 16, 0);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffcf6e';
      ctx.shadowColor = '#ffbe4f';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(x1, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe5a3';
      ctx.fill();
      drawGlassGlint(ctx, x1, cy, rSmall);

      // ====================================================================
      // GAUGE 2 (Mid-Left): ENGINE THR / FUEL & VSI
      // ====================================================================
      var x2 = 312;
      drawDialBezel(ctx, x2, cy, rSmall, 'rgba(72, 240, 255, 0.6)');

      var thrFrac = clamp(state.throttle, 0, 1);
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(x2, cy, rSmall - 14, Math.PI * 1.1, Math.PI * 1.9);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x2, cy, rSmall - 14, Math.PI * 1.1, Math.PI * (1.1 + 0.8 * thrFrac));
      ctx.strokeStyle = '#ffbe4f';
      ctx.stroke();

      var vsiNorm = clamp(state.verticalSpeed / 15, -1, 1);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x2, cy, rSmall - 14, Math.PI * 0.15, Math.PI * 0.85);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.stroke();

      var vsiMid = Math.PI * 0.5;
      var vsiEnd = vsiMid - vsiNorm * Math.PI * 0.35;
      ctx.beginPath();
      ctx.arc(x2, cy, rSmall - 14, Math.min(vsiMid, vsiEnd), Math.max(vsiMid, vsiEnd));
      ctx.strokeStyle = vsiNorm >= 0 ? '#44f2a6' : '#ff8c42';
      ctx.stroke();

      ctx.fillStyle = 'rgba(206, 224, 246, 0.72)';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('THR / FUEL', x2, cy - 28);
      ctx.fillStyle = '#ffd778';
      ctx.font = 'bold 17px monospace';
      ctx.fillText(Math.round(thrFrac * 100) + '%', x2 - 20, cy - 6);
      var fuelPctDial = Math.round(clamp(state.fuel !== undefined ? state.fuel : 100, 0, 100));
      ctx.fillStyle = fuelPctDial <= 22 ? '#ff4f5e' : '#44f2a6';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('F' + fuelPctDial + '%', x2 + 22, cy - 6);

      ctx.fillStyle = 'rgba(206, 224, 246, 0.65)';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('VSI m/s', x2, cy + 16);
      ctx.fillStyle = vsiNorm >= 0 ? '#44f2a6' : '#ffbe4f';
      ctx.font = 'bold 14px monospace';
      var vsiSign = state.verticalSpeed >= 0 ? '+' : '';
      ctx.fillText(vsiSign + state.verticalSpeed.toFixed(1), x2, cy + 33);
      drawGlassGlint(ctx, x2, cy, rSmall);

      // ====================================================================
      // GAUGE 3 (CENTER): ARTIFICIAL HORIZON / ATTITUDE INDICATOR (ADI)
      // ====================================================================
      var x3 = W * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x3, cy, rCenter - 4, 0, Math.PI * 2);
      ctx.clip();

      ctx.save();
      ctx.translate(x3, cy);
      ctx.rotate(state.roll);
      var pitchPx = clamp((state.pitch * 180) / Math.PI, -35, 35) * 2.2;
      ctx.translate(0, pitchPx);

      var skyG = ctx.createLinearGradient(0, -140, 0, 0);
      skyG.addColorStop(0, '#122246');
      skyG.addColorStop(0.65, '#3d346b');
      skyG.addColorStop(1, '#d67448');
      ctx.fillStyle = skyG;
      ctx.fillRect(-140, -160, 280, 160);

      var gndG = ctx.createLinearGradient(0, 0, 0, 140);
      gndG.addColorStop(0, '#3a4c38');
      gndG.addColorStop(1, '#101920');
      ctx.fillStyle = gndG;
      ctx.fillRect(-140, 0, 280, 160);

      ctx.strokeStyle = '#fff3d2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-120, 0);
      ctx.lineTo(120, 0);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(72, 240, 255, 0.78)';
      ctx.fillStyle = 'rgba(180, 244, 255, 0.85)';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 1.4;
      for (var p = -20; p <= 20; p += 10) {
        if (p === 0) continue;
        var py = -p * 2.2;
        var halfLen = p % 20 === 0 ? 28 : 18;
        ctx.beginPath();
        ctx.moveTo(-halfLen, py);
        ctx.lineTo(halfLen, py);
        ctx.stroke();
        ctx.fillText(String(Math.abs(p)), -halfLen - 10, py + 3);
        ctx.fillText(String(Math.abs(p)), halfLen + 10, py + 3);
      }
      ctx.restore();

      // Bank scale ticks & live roll pointer triangle
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 1.5;
      var bankTicks = [-45, -30, -15, 0, 15, 30, 45];
      for (var b = 0; b < bankTicks.length; b++) {
        var ba = -Math.PI / 2 + (bankTicks[b] * Math.PI) / 180;
        var rIn = rCenter - (bankTicks[b] === 0 ? 15 : 12);
        ctx.beginPath();
        ctx.moveTo(x3 + Math.cos(ba) * rIn, cy + Math.sin(ba) * rIn);
        ctx.lineTo(x3 + Math.cos(ba) * (rCenter - 5), cy + Math.sin(ba) * (rCenter - 5));
        ctx.stroke();
      }

      // Live rotating roll caret
      ctx.save();
      ctx.translate(x3, cy);
      ctx.rotate(clamp(state.roll, -0.85, 0.85));
      ctx.fillStyle = '#ffbe4f';
      ctx.beginPath();
      ctx.moveTo(0, -(rCenter - 15));
      ctx.lineTo(-5, -(rCenter - 23));
      ctx.lineTo(5, -(rCenter - 23));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Slip/skid inclinometer tube at bottom of ADI
      ctx.fillStyle = 'rgba(8, 12, 22, 0.72)';
      ctx.fillRect(x3 - 26, cy + rCenter - 21, 52, 9);
      ctx.strokeStyle = 'rgba(180, 224, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x3 - 26, cy + rCenter - 21, 52, 9);
      var slipX = clamp((state.rollInput || 0) * 12 + (state.windX || 0) * 0.5, -18, 18);
      ctx.beginPath();
      ctx.arc(x3 + slipX, cy + rCenter - 16.5, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#48f0ff';
      ctx.fill();

      // Fixed glowing amber aircraft reference wings
      ctx.strokeStyle = '#ffd466';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffbe4f';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(x3 - 34, cy);
      ctx.lineTo(x3 - 11, cy);
      ctx.lineTo(x3 - 11, cy + 7);
      ctx.moveTo(x3 + 34, cy);
      ctx.lineTo(x3 + 11, cy);
      ctx.lineTo(x3 + 11, cy + 7);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x3, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#48f0ff';
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(x3, cy, rCenter, 0, Math.PI * 2);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.75)';
      ctx.stroke();
      drawGlassGlint(ctx, x3, cy, rCenter);

      // ====================================================================
      // GAUGE 4 (Mid-Right): ALTIMETER (m MSL)
      // ====================================================================
      var x4 = W - 312;
      drawDialBezel(ctx, x4, cy, rSmall, 'rgba(72, 240, 255, 0.62)');

      ctx.fillStyle = '#d8ebff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var a = 0; a < 10; a++) {
        var aAng = -Math.PI / 2 + (a / 10) * Math.PI * 2;
        ctx.fillText(String(a), x4 + Math.cos(aAng) * (rSmall - 20), cy + Math.sin(aAng) * (rSmall - 20));
        ctx.beginPath();
        ctx.moveTo(x4 + Math.cos(aAng) * (rSmall - 11), cy + Math.sin(aAng) * (rSmall - 11));
        ctx.lineTo(x4 + Math.cos(aAng) * (rSmall - 5), cy + Math.sin(aAng) * (rSmall - 5));
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(72, 240, 255, 0.6)';
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(206, 224, 246, 0.65)';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('ALTITUDE', x4, cy - 22);

      ctx.fillStyle = 'rgba(6, 12, 24, 0.9)';
      ctx.fillRect(x4 - 30, cy + 16, 60, 20);
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x4 - 30, cy + 16, 60, 20);
      ctx.fillStyle = '#48f0ff';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(Math.round(state.altitudeMSL) + 'm', x4, cy + 26);

      var alt100Ang = -Math.PI / 2 + ((state.altitudeMSL % 100) / 100) * Math.PI * 2;
      var alt1000Ang = -Math.PI / 2 + ((state.altitudeMSL % 1000) / 1000) * Math.PI * 2;

      ctx.save();
      ctx.translate(x4, cy);
      ctx.rotate(alt1000Ang);
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(rSmall - 34, 0);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffbe4f';
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(x4, cy);
      ctx.rotate(alt100Ang);
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(rSmall - 16, 0);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#48f0ff';
      ctx.shadowColor = '#48f0ff';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(x4, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e6fbff';
      ctx.fill();
      drawGlassGlint(ctx, x4, cy, rSmall);

      // ====================================================================
      // GAUGE 5 (Far Right): CANYON HSI / TACTICAL COURSE & RIVAL RADAR
      // ====================================================================
      var x5 = W - 148;
      drawDialBezel(ctx, x5, cy, rSmall, 'rgba(255, 190, 79, 0.58)');

      ctx.save();
      ctx.beginPath();
      ctx.arc(x5, cy, rSmall - 6, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = 'rgba(72, 240, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x5, cy, 24, 0, Math.PI * 2);
      ctx.arc(x5, cy, 48, 0, Math.PI * 2);
      ctx.stroke();

      var radarScale = 0.036;
      var hdgRad = (state.headingDeg * Math.PI) / 180;
      var cosH = Math.cos(hdgRad);
      var sinH = Math.sin(hdgRad);

      function worldToRadar(wx, wz) {
        var dx = wx - state.position.x;
        var dz = wz - state.position.z;
        var rx = dx * cosH + dz * sinH;
        var ry = -dx * sinH + dz * cosH;
        return { x: x5 + rx * radarScale, y: cy + ry * radarScale };
      }

      ctx.beginPath();
      for (var rIdx = 0; rIdx < course.rings.length; rIdx++) {
        var rp = worldToRadar(course.rings[rIdx].position.x, course.rings[rIdx].position.z);
        if (rIdx === 0) ctx.moveTo(rp.x, rp.y);
        else ctx.lineTo(rp.x, rp.y);
      }
      var smtPt = worldToRadar(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.zStart - 150);
      ctx.lineTo(smtPt.x, smtPt.y);
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      for (var k = 0; k < course.rings.length; k++) {
        var ringObj = course.rings[k];
        if (ringObj.passed) continue;
        var pt = worldToRadar(ringObj.position.x, ringObj.position.z);
        var isNext = k === ringsCleared;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isNext ? 4.8 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = isNext ? '#ffd86e' : 'rgba(255, 190, 79, 0.55)';
        ctx.fill();
      }

      // Plot Ghost Rival blip in bright cyan diamond on HSI
      if (rival && rival.state && rival.state.visible) {
        var rvPt = worldToRadar(rival.state.position.x, rival.state.position.z);
        ctx.save();
        ctx.translate(rvPt.x, rvPt.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#48f0ff';
        ctx.shadowColor = '#48f0ff';
        ctx.shadowBlur = 8;
        ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
        ctx.restore();
      }

      ctx.fillStyle = '#48f0ff';
      ctx.fillRect(smtPt.x - 3, smtPt.y - 7, 6, 14);

      ctx.beginPath();
      ctx.moveTo(x5, cy - 8);
      ctx.lineTo(x5 - 6, cy + 6);
      ctx.lineTo(x5 + 6, cy + 6);
      ctx.closePath();
      ctx.fillStyle = '#ffcf6e';
      ctx.fill();

      ctx.restore();

      ctx.fillStyle = 'rgba(206, 224, 246, 0.72)';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('COURSE HSI', x5, cy + rSmall - 17);
      drawGlassGlint(ctx, x5, cy, rSmall);
    }

    // ======================================================================
    // Main Per-Frame HUD Update
    // ======================================================================
    function update(opts) {
      var state = opts.state;
      var camera = opts.camera;
      var course = opts.course;
      var terrain = opts.terrain;
      var rival = opts.rival;
      var papiInfo = opts.papiInfo;
      var smokeMode = opts.smokeMode;
      var score = opts.score;
      var timeRemaining = opts.timeRemaining;
      var elapsedTime = opts.worldTime || 0;
      var isCockpit = opts.isCockpit;
      var viewW = opts.width;
      var viewH = opts.height;

      var ringsCleared = course.getRingsCleared();
      var starsCollected = course.getStarsCollected();
      var waypoint = course.getActiveWaypoint();

      // ---- 1. Altitude, Vertical Speed & Flight Event Pills ----
      els.alt.textContent = String(Math.max(0, Math.round(state.altitudeMSL))).padStart(3, '0');
      els.agl.textContent = String(Math.max(0, Math.round(state.altitudeAGL))).padStart(3, '0') + 'm';

      var vsi = state.verticalSpeed || 0;
      var vsiSign = vsi >= 0 ? '+' : '';
      els.vsi.textContent = vsiSign + vsi.toFixed(1);
      if (vsi > 1.2) {
        els.vsiArrow.textContent = '▲';
        els.vsiArrow.className = 'vsi-arrow up';
      } else if (vsi < -1.2) {
        els.vsiArrow.textContent = '▼';
        els.vsiArrow.className = 'vsi-arrow down';
      } else {
        els.vsiArrow.textContent = '▸';
        els.vsiArrow.className = 'vsi-arrow';
      }

      if (els.thermalPill) els.thermalPill.classList.toggle('hidden', !state.inThermal);
      if (els.skimPill) els.skimPill.classList.toggle('hidden', !state.isSkimming);
      if (els.nearMissPill) els.nearMissPill.classList.toggle('hidden', !state.isNearMiss);

      // ---- 1b. Tactical Course Minimap & Ghost Rival Split Delta ----
      if (els.rivalChip && rival && rival.state) {
        var delta = rival.state.deltaSeconds || 0;
        var ahead = delta <= 0;
        var sign = delta > 0 ? '+' : '';
        els.rivalChip.textContent = 'RIVAL ' + sign + delta.toFixed(1) + 's';
        els.rivalChip.className = 'rival-chip ' + (ahead ? 'ahead' : 'behind');
      }
      drawMinimapProfile(state, course, terrain, rival, ringsCleared);

      // ---- 2. Scrolling Heading Compass, Live Wind & Leg Banner ----
      var hdg = state.headingDeg;
      var frameCenter = els.compassTape.parentElement.clientWidth * 0.5 || 184;
      var tapeOffset = frameCenter - (hdg + 180) * COMPASS_PX_PER_DEG;
      els.compassTape.style.transform = 'translateX(' + tapeOffset.toFixed(1) + 'px)';
      els.hdg.textContent = String(Math.round(hdg) % 360).padStart(3, '0') + '°';

      var dxW = waypoint.position.x - state.position.x;
      var dzW = waypoint.position.z - state.position.z;
      var targetBearing = ((Math.atan2(dxW, -dzW) * 180) / Math.PI + 360) % 360;
      var relBearing = shortestAngleDiffDeg(targetBearing, hdg);
      var bugPx = clamp(frameCenter + relBearing * COMPASS_PX_PER_DEG, 14, frameCenter * 2 - 14);
      els.compassTargetBug.style.left = bugPx.toFixed(1) + 'px';

      var windDir = String(Math.round(state.windDirDeg || 270) % 360).padStart(3, '0') + '°';
      var windArrow = state.windX >= 0 ? '→' : '←';
      els.windVal.textContent = windDir + ' ' + windArrow + ' ' + (state.windKnots || 0) + ' kt';
      els.windChip.classList.toggle('gust', !!(state.gustActive || state.inStorm || state.windKnots >= 12));

      var leg = course.getLegForProgress ? course.getLegForProgress(ringsCleared, state.position.z) : null;
      if (leg && els.legBanner) {
        els.legCode.textContent = leg.code;
        els.legName.textContent = leg.name;
        els.legObj.textContent = ringsCleared >= 12 ? 'All rings cleared · Follow PAPI onto Summit Strip' : leg.objective;
        els.legBanner.classList.toggle('storm', !!leg.storm || !!state.inStorm);
      }

      // ---- 3. Airspeed, Throttle, Fuel & Airshow Smoke / Flaps Status ----
      var spdKmh = Math.round(state.speed * 3.6);
      els.spd.textContent = String(spdKmh).padStart(3, '0');
      els.spd.classList.toggle('danger', !state.onGround && state.stallWarning);
      els.spd.classList.toggle('amber', state.onGround || !state.stallWarning);
      els.brakeTag.classList.toggle('hidden', !state.isBraking);

      var thrPct = Math.round(clamp(state.throttle, 0, 1) * 100);
      els.thrPct.textContent = thrPct + '%';
      els.thrFill.style.width = thrPct + '%';

      var fuelPct = Math.round(clamp(state.fuel !== undefined ? state.fuel : 100, 0, 100));
      if (els.fuelPct && els.fuelFill) {
        els.fuelPct.textContent = fuelPct + '%';
        els.fuelFill.style.width = fuelPct + '%';
        var isLowFuel = fuelPct <= 22;
        els.fuelPct.classList.toggle('low', isLowFuel);
        els.fuelFill.classList.toggle('low', isLowFuel);
      }

      setSmokeMode(smokeMode);
      if (els.flapsPill) {
        els.flapsPill.classList.toggle('hidden', !state.flapsDeployed);
      }

      // ---- 4. Priority Warnings & PAPI Summit Final Approach Checklist ----
      if (!state.onGround && state.isStalling) {
        els.warningBanner.className = 'warning-banner pulse';
        els.warningIcon.textContent = '⚠';
        els.warningText.textContent = 'STALL — NOSE DOWN · ADD THROTTLE';
      } else if (!state.onGround && state.fuelOut) {
        els.warningBanner.className = 'warning-banner pulse';
        els.warningIcon.textContent = '⚠';
        els.warningText.textContent = 'FUEL EXHAUSTED — ENGINE OUT';
      } else if (!state.onGround && state.lowFuel) {
        els.warningBanner.className = 'warning-banner amber pulse';
        els.warningIcon.textContent = '⛽';
        els.warningText.textContent = 'LOW FUEL (' + fuelPct + '%) — GATHER STARLIGHT';
      } else if (!state.onGround && state.inStorm) {
        els.warningBanner.className = 'warning-banner storm';
        els.warningIcon.textContent = '⛈';
        els.warningText.textContent =
          'STORM FRONT — RAIN & CROSSWINDS ' + windArrow + ' ' + state.windKnots + ' KT';
      } else if (!state.onGround && state.stallWarning) {
        els.warningBanner.className = 'warning-banner amber';
        els.warningIcon.textContent = '▲';
        els.warningText.textContent = 'LOW AIRSPEED — PUSH THROTTLE (SHIFT)';
      } else if (!state.onGround && state.gustActive) {
        els.warningBanner.className = 'warning-banner amber';
        els.warningIcon.textContent = '⚡';
        els.warningText.textContent =
          'CROSSWIND GUST ' + windArrow + ' ' + state.windKnots + ' KT';
      } else {
        els.warningBanner.className = 'warning-banner hidden';
      }

      var onFinal = ringsCleared >= 12 && !state.landingRollout;
      els.approachBar.classList.toggle('hidden', !onFinal);
      if (onFinal) {
        var spdOk = spdKmh <= 185;
        var sinkOk = Math.max(0, -vsi) <= 7.0;
        var alignOk = Math.abs(shortestAngleDiffDeg(hdg, 0)) <= 20 && Math.abs(state.roll) < 0.28;
        els.chkSpd.classList.toggle('ok', spdOk);
        els.chkSink.classList.toggle('ok', sinkOk);
        els.chkAlign.classList.toggle('ok', alignOk);

        if (papiInfo && papiBulbs.length === 4) {
          for (var pb = 0; pb < 4; pb++) {
            papiBulbs[pb].className = 'papi-bulb ' + (papiInfo.lights[pb] ? 'white' : 'red');
          }
          if (els.papiGs) {
            els.papiGs.textContent = papiInfo.angleDeg.toFixed(1) + '°';
          }
        }
      }

      // ---- 5. Score, PERFECT Combo Multiplier, Starlight, Dots, Rings & Timer ----
      els.score.textContent = formatScore(score);
      els.stars.textContent = String(starsCollected);
      els.rings.textContent = String(ringsCleared).padStart(2, '0');
      els.timer.textContent = formatTime(timeRemaining);
      els.timer.classList.toggle('danger', timeRemaining <= 25);
      els.timer.classList.toggle('amber', timeRemaining > 25);

      var combo = course.getCombo ? course.getCombo() : 0;
      if (els.comboBadge && els.comboMult) {
        els.comboBadge.classList.toggle('hidden', combo < 2);
        if (combo >= 2) {
          els.comboMult.textContent = '×' + combo;
        }
      }

      for (var d = 0; d < ribbonDots.length; d++) {
        ribbonDots[d].classList.toggle('passed', d < ringsCleared);
        ribbonDots[d].classList.toggle('active', d === ringsCleared);
      }

      if (state.landingRollout) {
        els.phaseLine.textContent = 'SUMMIT TOUCHDOWN · BRAKING ROLLOUT';
      } else if (state.onGround && !state.hasTakenOff) {
        els.phaseLine.textContent = 'VALLEY STRIP · HOLD SHIFT & PULL S TO LIFT OFF';
      } else if (ringsCleared >= 12) {
        els.phaseLine.textContent = 'LEG 3 SUMMIT FINAL · FOLLOW PAPI GLIDE-SLOPE';
      } else if (leg) {
        els.phaseLine.textContent =
          leg.code + ' · NEXT RING ' + String(ringsCleared + 1).padStart(2, '0') + '/12';
      }

      // ---- 6. Screen-Space Projected Next-Ring / Summit Waypoint Marker ----
      var distM = Math.round(state.position.distanceTo(waypoint.position));
      els.targetLabel.textContent = waypoint.label;
      els.targetDist.textContent = distM + ' m';
      els.targetMarker.classList.remove('hidden');
      els.targetMarker.classList.toggle('summit', waypoint.type === 'summit');

      projVec.copy(waypoint.position).project(camera);
      var inFront = projVec.z < 1.0;
      var sx = (projVec.x * 0.5 + 0.5) * viewW;
      var sy = (-projVec.y * 0.5 + 0.5) * viewH;

      var padX = 86;
      var padTop = 108;
      var padBot = isCockpit ? 245 : 112;
      var isOnScreen =
        inFront && sx >= padX && sx <= viewW - padX && sy >= padTop && sy <= viewH - padBot;

      if (isOnScreen) {
        els.targetMarker.classList.remove('offscreen');
        els.targetMarker.style.left = sx.toFixed(1) + 'px';
        var closeLift = distM < 110 ? -112 : distM < 180 ? -52 : -18;
        els.targetMarker.style.top = (sy + closeLift).toFixed(1) + 'px';
      } else {
        els.targetMarker.classList.add('offscreen');
        if (!inFront) {
          sx = viewW - sx;
          sy = viewH - sy;
        }
        var cx = viewW * 0.5;
        var cyS = viewH * 0.48;
        var vx = sx - cx;
        var vy = sy - cyS;
        var angle = Math.atan2(vy, vx);
        els.targetMarker.style.left = clamp(sx, padX, viewW - padX).toFixed(1) + 'px';
        els.targetMarker.style.top = clamp(sy, padTop, viewH - padBot).toFixed(1) + 'px';
        els.targetArrow.style.transform = 'rotate(' + ((angle * 180) / Math.PI + 90).toFixed(1) + 'deg)';
      }

      // ---- 7. Render Riveted Cockpit Dashboard & Storm Canopy Rain ----
      if (isCockpit) {
        drawCockpitInstruments(state, waypoint, course, terrain, rival, smokeMode, ringsCleared);
        drawCockpitRain(viewW, viewH, state.stormIntensity || (state.inStorm ? 0.6 : 0), state.windX, elapsedTime);
      } else if (els.cockpitRainCanvas) {
        els.cockpitRainCanvas.classList.add('hidden');
      }
    }

    return {
      setModeScreen: setModeScreen,
      setCockpitMode: setCockpitMode,
      setMuted: setMuted,
      setSmokeMode: setSmokeMode,
      pushToast: pushToast,
      clearToasts: clearToasts,
      populateVictory: populateVictory,
      populateDefeat: populateDefeat,
      update: update
    };
  };
})();
