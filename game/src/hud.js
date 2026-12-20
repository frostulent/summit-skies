/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Glass Aviation HUD & Lit Cockpit Instruments
   Updates all glowing cyan/amber DOM panels, scrolling compass tape,
   screen-space next-ring tracker, landing approach checklist, floating
   score popups, victory/defeat reports, and the 5-gauge Canvas cockpit
   instrument cluster shown in cockpit view.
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

  SS.createHUD = function (totalStars) {
    // Cache DOM nodes
    var els = {
      hud: document.getElementById('hud'),
      muteBadge: document.getElementById('hud-mute-badge'),
      alt: document.getElementById('hud-alt'),
      agl: document.getElementById('hud-agl'),
      vsiArrow: document.getElementById('hud-vsi-arrow'),
      vsi: document.getElementById('hud-vsi'),
      thermalPill: document.getElementById('hud-thermal-pill'),
      skimPill: document.getElementById('hud-skim-pill'),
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
      comboBadge: document.getElementById('hud-combo-badge'),
      comboMult: document.getElementById('hud-combo-mult'),

      warningBanner: document.getElementById('hud-warning-banner'),
      warningIcon: document.getElementById('hud-warning-icon'),
      warningText: document.getElementById('hud-warning-text'),
      approachBar: document.getElementById('hud-approach-bar'),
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
    if (els.starsMax) els.starsMax.textContent = String(totalStars || 32);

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

    // ---- Build 12-Ring Course Progress Ribbon Dots ----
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

    // ---- Floating Toast Notification ----
    function pushToast(text, kind) {
      var node = document.createElement('div');
      node.className = 'hud-toast' + (kind ? ' ' + kind : '');
      node.textContent = text;
      els.toastLayer.appendChild(node);
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 1300);
    }

    function clearToasts() {
      els.toastLayer.innerHTML = '';
    }

    // ---- Screen Visibility Controllers ----
    function setModeScreen(mode) {
      els.titleScreen.classList.toggle('hidden', mode !== 'title');
      els.pauseScreen.classList.toggle('hidden', mode !== 'pause');
      els.victoryScreen.classList.toggle('hidden', mode !== 'victory');
      els.defeatScreen.classList.toggle('hidden', mode !== 'defeat');
      var showHud = mode === 'playing' || mode === 'pause';
      els.hud.classList.toggle('hidden', !showHud);
    }

    function setCockpitMode(isCockpit) {
      document.body.classList.toggle('mode-cockpit', !!isCockpit);
      els.cockpitOverlay.classList.toggle('hidden', !isCockpit);
    }

    function setMuted(isMuted) {
      els.muteBadge.classList.toggle('hidden', !isMuted);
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
    // Lit 5-Gauge Cockpit Instrument Coaming Canvas Renderer
    // ======================================================================
    function drawDialBezel(ctx, cx, cy, r, accentColor) {
      // Recessed metallic bezel
      var grad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.15, cx, cy, r);
      grad.addColorStop(0, '#142034');
      grad.addColorStop(0.86, '#0a101e');
      grad.addColorStop(1, '#1c2b44');

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.lineWidth = 2.2;
      ctx.strokeStyle = accentColor || 'rgba(72, 240, 255, 0.55)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.stroke();
    }

    function drawCockpitInstruments(state, waypoint, course, terrain, ringsCleared) {
      var ctx = cockpitCtx;
      var W = els.cockpitCanvas.width;
      var H = els.cockpitCanvas.height;
      ctx.clearRect(0, 0, W, H);

      // ---- Sculpted Dark Aviation Dashboard Coaming ----
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(16, H);
      ctx.lineTo(44, 58);
      ctx.quadraticCurveTo(130, 14, 300, 10);
      ctx.lineTo(W - 300, 10);
      ctx.quadraticCurveTo(W - 130, 14, W - 44, 58);
      ctx.lineTo(W - 16, H);
      ctx.closePath();

      var dashGrad = ctx.createLinearGradient(0, 10, 0, H);
      dashGrad.addColorStop(0, 'rgba(18, 26, 44, 0.94)');
      dashGrad.addColorStop(0.22, 'rgba(10, 16, 29, 0.96)');
      dashGrad.addColorStop(1, 'rgba(6, 10, 19, 0.98)');
      ctx.fillStyle = dashGrad;
      ctx.fill();

      // Luminous glare-shield rim highlight
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(84, 224, 255, 0.42)';
      ctx.stroke();

      // Subtle amber instrument trim line along top edge
      ctx.beginPath();
      ctx.moveTo(180, 16);
      ctx.lineTo(W - 180, 16);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 190, 79, 0.45)';
      ctx.stroke();
      ctx.restore();

      var cy = 122;
      var rSmall = 74;
      var rCenter = 86;

      // ====================================================================
      // GAUGE 1 (Far Left): AIRSPEED INDICATOR (km/h)
      // ====================================================================
      var x1 = 148;
      drawDialBezel(ctx, x1, cy, rSmall, 'rgba(255, 190, 79, 0.6)');
      var spdKmh = Math.round(state.speed * 3.6);
      var startA = Math.PI * 0.86;
      var sweepA = Math.PI * 1.28;

      // Color-coded airspeed arcs (stall red, normal cyan, high amber)
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x1, cy, rSmall - 11, startA, startA + sweepA * (100 / 320));
      ctx.strokeStyle = 'rgba(255, 79, 94, 0.85)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x1, cy, rSmall - 11, startA + sweepA * (100 / 320), startA + sweepA * (240 / 320));
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.72)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x1, cy, rSmall - 11, startA + sweepA * (240 / 320), startA + sweepA);
      ctx.strokeStyle = 'rgba(255, 190, 79, 0.82)';
      ctx.stroke();

      // Ticks & numerals
      ctx.fillStyle = '#d8ebff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var s = 0; s <= 320; s += 40) {
        var ang = startA + sweepA * (s / 320);
        var tx = x1 + Math.cos(ang) * (rSmall - 24);
        var ty = cy + Math.sin(ang) * (rSmall - 24);
        ctx.fillText(String(s), tx, ty);
      }

      ctx.fillStyle = 'rgba(206, 224, 246, 0.65)';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('AIRSPEED', x1, cy - 18);
      ctx.fillStyle = '#ffbe4f';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(String(spdKmh) + ' KM/H', x1, cy + 38);

      // Needle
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

      // ====================================================================
      // GAUGE 2 (Mid-Left): ENGINE RPM & THROTTLE / VSI
      // ====================================================================
      var x2 = 312;
      drawDialBezel(ctx, x2, cy, rSmall, 'rgba(72, 240, 255, 0.55)');

      // Top arc: Throttle %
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

      // Bottom arc: Vertical Speed (-15..+15 m/s)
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

      // Dusk sky half
      var skyG = ctx.createLinearGradient(0, -140, 0, 0);
      skyG.addColorStop(0, '#16274a');
      skyG.addColorStop(0.65, '#3b3768');
      skyG.addColorStop(1, '#c96f4a');
      ctx.fillStyle = skyG;
      ctx.fillRect(-140, -160, 280, 160);

      // Mountain earth half
      var gndG = ctx.createLinearGradient(0, 0, 0, 140);
      gndG.addColorStop(0, '#3a4938');
      gndG.addColorStop(1, '#121b22');
      ctx.fillStyle = gndG;
      ctx.fillRect(-140, 0, 280, 160);

      // Horizon line & pitch ladder
      ctx.strokeStyle = '#fff3d2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-120, 0);
      ctx.lineTo(120, 0);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(72, 240, 255, 0.72)';
      ctx.lineWidth = 1.4;
      for (var p = -20; p <= 20; p += 10) {
        if (p === 0) continue;
        var py = -p * 2.2;
        var halfLen = p % 20 === 0 ? 28 : 18;
        ctx.beginPath();
        ctx.moveTo(-halfLen, py);
        ctx.lineTo(halfLen, py);
        ctx.stroke();
      }
      ctx.restore();

      // Bank tick arc at top of ADI
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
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

      // Fixed glowing amber aircraft reference wings in center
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

      // Outer ADI bezel ring
      ctx.beginPath();
      ctx.arc(x3, cy, rCenter, 0, Math.PI * 2);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.72)';
      ctx.stroke();

      // ====================================================================
      // GAUGE 4 (Mid-Right): ALTIMETER (m MSL)
      // ====================================================================
      var x4 = W - 312;
      drawDialBezel(ctx, x4, cy, rSmall, 'rgba(72, 240, 255, 0.6)');

      ctx.fillStyle = '#d8ebff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var a = 0; a < 10; a++) {
        var aAng = -Math.PI / 2 + (a / 10) * Math.PI * 2;
        var lx = x4 + Math.cos(aAng) * (rSmall - 20);
        var ly = cy + Math.sin(aAng) * (rSmall - 20);
        ctx.fillText(String(a), lx, ly);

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

      // Digital MSL window
      ctx.fillStyle = 'rgba(6, 12, 24, 0.9)';
      ctx.fillRect(x4 - 30, cy + 16, 60, 20);
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x4 - 30, cy + 16, 60, 20);
      ctx.fillStyle = '#48f0ff';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(Math.round(state.altitudeMSL) + 'm', x4, cy + 26);

      // 100m & 1000m needles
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

      // ====================================================================
      // GAUGE 5 (Far Right): CANYON HSI / MINI COURSE RADAR
      // ====================================================================
      var x5 = W - 148;
      drawDialBezel(ctx, x5, cy, rSmall, 'rgba(255, 190, 79, 0.55)');

      ctx.save();
      ctx.beginPath();
      ctx.arc(x5, cy, rSmall - 6, 0, Math.PI * 2);
      ctx.clip();

      // Subtle radar range rings
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x5, cy, 24, 0, Math.PI * 2);
      ctx.arc(x5, cy, 48, 0, Math.PI * 2);
      ctx.stroke();

      // Plot upcoming canyon rings relative to player heading-up
      var radarScale = 0.036; // ~1800m range
      var hdgRad = (state.headingDeg * Math.PI) / 180;
      var cosH = Math.cos(hdgRad);
      var sinH = Math.sin(hdgRad);

      function worldToRadar(wx, wz) {
        var dx = wx - state.position.x;
        var dz = wz - state.position.z;
        // North is -Z, East is +X; rotate by -heading so forward is up (-Y)
        var rx = dx * cosH + dz * sinH;
        var ry = -dx * sinH + dz * cosH;
        return {
          x: x5 + rx * radarScale,
          y: cy + ry * radarScale
        };
      }

      // Draw course path line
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

      // Draw ring blips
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

      // Summit runway marker
      ctx.fillStyle = '#48f0ff';
      ctx.fillRect(smtPt.x - 3, smtPt.y - 7, 6, 14);

      // Player triangle at center
      ctx.beginPath();
      ctx.moveTo(x5, cy - 8);
      ctx.lineTo(x5 - 6, cy + 6);
      ctx.lineTo(x5 + 6, cy + 6);
      ctx.closePath();
      ctx.fillStyle = '#48f0ff';
      ctx.fill();

      ctx.restore();

      ctx.fillStyle = 'rgba(206, 224, 246, 0.72)';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('COURSE HSI', x5, cy + rSmall - 17);
    }

    // ======================================================================
    // Main Per-Frame HUD Update
    // ======================================================================
    function update(opts) {
      var state = opts.state;
      var camera = opts.camera;
      var course = opts.course;
      var terrain = opts.terrain;
      var score = opts.score;
      var timeRemaining = opts.timeRemaining;
      var isCockpit = opts.isCockpit;
      var viewW = opts.width;
      var viewH = opts.height;

      var ringsCleared = course.getRingsCleared();
      var starsCollected = course.getStarsCollected();
      var waypoint = course.getActiveWaypoint();

      // ---- 1. Altitude, Vertical Speed, Thermal & Skim Status Pills ----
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

      // ---- 2. Scrolling Heading Compass, Always-Live Wind & Leg Banner ----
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

      // Always-live Wind Direction & Strength Readout
      var windDir = String(Math.round(state.windDirDeg || 270) % 360).padStart(3, '0') + '°';
      var windArrow = state.windX >= 0 ? '→' : '←';
      els.windVal.textContent = windDir + ' ' + windArrow + ' ' + (state.windKnots || 0) + ' kt';
      els.windChip.classList.toggle('gust', !!(state.gustActive || state.inStorm || state.windKnots >= 12));

      // Named Sortie Leg Objective Banner
      var leg = course.getLegForProgress ? course.getLegForProgress(ringsCleared, state.position.z) : null;
      if (leg && els.legBanner) {
        els.legCode.textContent = leg.code;
        els.legName.textContent = leg.name;
        els.legObj.textContent = ringsCleared >= 12 ? 'All rings cleared · Touch down on Summit Strip' : leg.objective;
        els.legBanner.classList.toggle('storm', !!leg.storm || !!state.inStorm);
      }

      // ---- 3. Airspeed, Throttle & Fuel Gauge ----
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

      // ---- 4. Priority Warnings & Summit Landing Checklist ----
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

      // Summit final approach checklist after Ring 12
      var onFinal = ringsCleared >= 12 && !state.landingRollout;
      els.approachBar.classList.toggle('hidden', !onFinal);
      if (onFinal) {
        var spdOk = spdKmh <= 185;
        var sinkOk = Math.max(0, -vsi) <= 7.0;
        var alignOk = Math.abs(shortestAngleDiffDeg(hdg, 0)) <= 20 && Math.abs(state.roll) < 0.28;
        els.chkSpd.classList.toggle('ok', spdOk);
        els.chkSink.classList.toggle('ok', sinkOk);
        els.chkAlign.classList.toggle('ok', alignOk);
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
        els.phaseLine.textContent = 'LEG 3 SUMMIT FINAL · LAND ON SUMMIT STRIP';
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
        // Nudge label slightly above target center when close so the glowing ring center stays clear
        var closeLift = distM < 135 ? -18 : 0;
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
        var clampedX = clamp(sx, padX, viewW - padX);
        var clampedY = clamp(sy, padTop, viewH - padBot);
        els.targetMarker.style.left = clampedX.toFixed(1) + 'px';
        els.targetMarker.style.top = clampedY.toFixed(1) + 'px';
        els.targetArrow.style.transform = 'rotate(' + ((angle * 180) / Math.PI + 90).toFixed(1) + 'deg)';
      }

      // ---- 7. Render Cockpit Instrument Dashboard When Active ----
      if (isCockpit) {
        drawCockpitInstruments(state, waypoint, course, terrain, ringsCleared);
      }
    }

    return {
      setModeScreen: setModeScreen,
      setCockpitMode: setCockpitMode,
      setMuted: setMuted,
      pushToast: pushToast,
      clearToasts: clearToasts,
      populateVictory: populateVictory,
      populateDefeat: populateDefeat,
      update: update
    };
  };
})();
