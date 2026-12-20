/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — Aviation HUD, Rival Bracket, Minimap & Cockpit
   Hydrates the Title Loadout from SS.MANIFEST (3 legs with practice keys,
   3 rival tiers with localStorage best records, 3 liveries, 12 lifetime
   feats), drives the live glass HUD, projects next-ring and Ghost Rival
   tracking brackets, renders PAPI approach status, tactical course minimap,
   wind-sheared canopy rain streaks, and the 5-gauge riveted cockpit panel.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});
  var clamp = SS.util.clamp, mulberry32 = SS.util.mulberry32;
  var COMPASS_PX_PER_DEG = 3.2;

  function formatTime(s) {
    var sec = Math.max(0, Math.ceil(s));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }
  function formatScore(n) { return Math.round(n || 0).toLocaleString('en-US'); }
  function shortestAngleDiffDeg(a, b) { return ((a - b + 540) % 360) - 180; }

  SS.createHUD = function (totalStars) {
    var els = {};
    // Bind HUD and overlay DOM nodes by camelCase key -> element id
    ('hud:hud,liveryChip:hud-livery-chip,liveryDot:hud-livery-dot,liveryName:hud-livery-name,muteBadge:hud-mute-badge,' +
     'alt:hud-alt,agl:hud-agl,vsiArrow:hud-vsi-arrow,vsi:hud-vsi,thermalPill:hud-thermal-pill,skimPill:hud-skim-pill,nearMissPill:hud-nearmiss-pill,' +
     'minimapPanel:hud-minimap-panel,minimapCanvas:minimap-canvas,rivalChip:hud-rival-chip,' +
     'compassTape:compass-tape,compassTargetBug:compass-target-bug,hdg:hud-hdg,windChip:hud-wind-chip,windVal:hud-wind-val,' +
     'legBanner:hud-leg-banner,legCode:hud-leg-code,legName:hud-leg-name,legFront:hud-leg-front,legTier:hud-leg-tier,legObj:hud-leg-obj,' +
     'refitPanel:hud-refit-panel,refitCount:hud-refit-count,refitList:hud-refit-list,refitPicker:hud-refit-picker,refitPickerTitle:hud-refit-picker-title,refitChoices:hud-refit-choices,' +
     'spd:hud-spd,brakeTag:hud-brake-tag,thrPct:hud-thr-pct,thrFill:hud-thr-fill,fuelPct:hud-fuel-pct,fuelFill:hud-fuel-fill,' +
     'smokePill:hud-smoke-pill,flapsPill:hud-flaps-pill,comboBadge:hud-combo-badge,comboMult:hud-combo-mult,featsCount:hud-feats-count,' +
     'warningBanner:hud-warning-banner,warningIcon:hud-warning-icon,warningText:hud-warning-text,approachBar:hud-approach-bar,' +
     'papiStrip:hud-papi-strip,papiGs:hud-papi-gs,chkSpd:chk-spd,chkSink:chk-sink,chkAlign:chk-align,' +
     'reticle:hud-reticle,targetMarker:hud-target-marker,targetArrow:target-arrow,targetLabel:target-label,targetDist:target-dist,' +
     'rivalMarker:hud-rival-marker,rivalCaption:rival-caption,rivalCallsign:rival-callsign,rivalTelemetry:rival-telemetry,' +
     'toastLayer:hud-toast-layer,cockpitOverlay:cockpit-overlay,cockpitCanvas:cockpit-canvas,cockpitRainCanvas:cockpit-rain-canvas,' +
     'score:hud-score,stars:hud-stars,starsMax:hud-stars-max,courseDots:course-dots,rings:hud-rings,timer:hud-timer,phaseLine:hud-phase-line,' +
     'titleScreen:title-screen,titleEyebrow:title-eyebrow,titleDepthStrip:title-depth-strip,titleLegCards:title-leg-cards,' +
     'titleFeatsGrid:title-feats-grid,titleFeatsCount:title-feats-count,tierSelector:tier-selector,liverySelector:livery-selector,refitSelector:refit-selector,' +
     'pauseScreen:pause-screen,victoryScreen:victory-screen,defeatScreen:defeat-screen,vicRecordStamp:vic-record-stamp,vicLoadout:vic-loadout,' +
     'vicGrade:vic-grade,vicLandingTag:vic-landing-tag,vicTime:vic-time,vicRings:vic-rings,vicRivalLabel:vic-rival-label,vicRival:vic-rival,' +
     'vicStars:vic-stars,vicTouchdown:vic-touchdown,vicBestLine:vic-best-line,vicScore:vic-score,vicRefitsList:vic-refits-list,vicFeatsSummary:vic-feats-summary,vicFeatsGrid:vic-feats-grid,' +
     'defCause:def-cause,defDetail:def-detail,defRings:def-rings,defStars:def-stars,defTime:def-time,defScore:def-score'
    ).split(',').forEach(function (pair) {
      var kv = pair.split(':');
      els[kv[0]] = document.getElementById(kv[1]);
    });

    var cockpitCtx = els.cockpitCanvas.getContext('2d');
    var minimapCtx = els.minimapCanvas ? els.minimapCanvas.getContext('2d') : null;
    var rainCtx = els.cockpitRainCanvas ? els.cockpitRainCanvas.getContext('2d') : null;
    var papiBulbs = els.papiStrip ? els.papiStrip.querySelectorAll('.papi-bulb') : [];

    if (els.starsMax) els.starsMax.textContent = String(totalStars || 32);

    var ribbonDots = [];
    els.courseDots.innerHTML = '';
    for (var rd = 0; rd < 12; rd++) { var dot = document.createElement('span'); dot.className = 'ribbon-dot'; els.courseDots.appendChild(dot); ribbonDots.push(dot); }

    var projVec = new THREE.Vector3(), rivalProjVec = new THREE.Vector3(), rivalWorldTmp = new THREE.Vector3();

    // ---- Title Loadout Hydration from SS.MANIFEST + Records + Lifetime Feats ----
    function formatRecordSummary(rec) {
      return (!rec || !rec.bestScore || rec.bestTime === null) ? 'NO RECORD' : 'BEST ' + formatTime(rec.bestTime) + ' · ' + formatScore(rec.bestScore);
    }

    function updateTierRecords(recordsMap) {
      if (!els.tierSelector || !recordsMap) return;
      var btns = els.tierSelector.querySelectorAll('.tier-btn');
      for (var i = 0; i < btns.length; i++) {
        var recEl = btns[i].querySelector('.tier-rec'), rec = recordsMap[btns[i].getAttribute('data-tier')];
        if (!recEl) continue;
        var hasRec = !!(rec && rec.bestScore > 0 && rec.bestTime !== null);
        recEl.textContent = formatRecordSummary(rec);
        recEl.classList.toggle('has-rec', hasRec);
      }
    }

    function initFromManifest(manifest, recordsMap, lifetimeFeats, lifetimeCount) {
      if (!manifest) return;
      if (els.titleEyebrow && manifest.TITLE) els.titleEyebrow.textContent = manifest.TITLE.eyebrow;
      if (els.titleDepthStrip && manifest.DEPTH_STRIP) els.titleDepthStrip.textContent = manifest.DEPTH_STRIP;
      if (els.titleLegCards && manifest.LEGS) {
        els.titleLegCards.innerHTML = manifest.LEGS.map(function (leg) {
          var fCls = leg.frontId === 'storm_front' ? 'front-storm' : leg.frontId === 'summit_clear' ? 'front-summit' : 'front-valley';
          return '<button type="button" class="leg-card' + (leg.cardClass ? ' ' + leg.cardClass : '') + '" data-leg="' + leg.id + '">' +
            '<div class="leg-card-top"><span class="leg-card-tag">' + leg.code + ' · ' + leg.ringRange + '</span><kbd class="leg-key">' + leg.practiceKey + '</kbd></div>' +
            '<strong>' + leg.name + '</strong>' +
            '<span class="leg-front-tag ' + fCls + '">' + (leg.frontIcon || '☀') + ' ' + (leg.frontName || 'VALLEY BREEZE') + ' · ' + (leg.windRange || '4–8 kt') + '</span>' +
            '<span class="leg-card-blurb">' + leg.blurb + '</span></button>';
        }).join('');
      }
      if (els.tierSelector && manifest.TIERS) {
        els.tierSelector.innerHTML = manifest.TIERS.map(function (tr) {
          var rec = recordsMap ? recordsMap[tr.id] : null, hasRec = !!(rec && rec.bestScore > 0 && rec.bestTime !== null);
          return '<button type="button" class="tier-btn' + (tr.id === 'ace' ? ' active' : '') + '" data-tier="' + tr.id + '">' +
            '<strong>' + tr.key + ' · ' + tr.label + '</strong><span class="tier-par">' + tr.desc + '</span>' +
            '<span class="tier-rec' + (hasRec ? ' has-rec' : '') + '">' + formatRecordSummary(rec) + '</span></button>';
        }).join('');
      }
      if (els.liverySelector && manifest.LIVERIES) {
        els.liverySelector.innerHTML = manifest.LIVERIES.map(function (liv) {
          return '<button type="button" class="livery-btn' + (liv.id === 'scarlet' ? ' active' : '') + '" data-livery="' + liv.id + '">' +
            '<span class="swatch-bar"><i style="background:' + liv.swatches[0] + '"></i><i style="background:' + liv.swatches[1] + '"></i><i style="background:' + liv.swatches[2] + '"></i></span>' +
            '<strong>' + liv.name + '</strong></button>';
        }).join('');
      }
      if (els.refitSelector && manifest.REFITS) {
        els.refitSelector.innerHTML = manifest.REFITS.filter(function (rf) { return rf.leg === 1; }).map(function (rf, idx) {
          return '<button type="button" class="refit-btn' + (idx === 0 ? ' active' : '') + '" data-refit="' + rf.id + '" title="' + rf.desc + '">' +
            '<span class="refit-btn-top"><kbd>' + rf.key + '</kbd><strong>' + rf.icon + ' ' + rf.name + '</strong></span>' +
            '<span class="refit-stat">' + rf.stat + '</span></button>';
        }).join('');
      }
      renderTitleFeats(lifetimeFeats, lifetimeCount);
    }

    function setTitleRefitDisplay(refit) {
      if (!refit || !els.refitSelector) return;
      els.refitSelector.querySelectorAll('.refit-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-refit') === refit.id); });
    }
    function setActiveRefits(list) {
      var arr = list || [];
      if (els.refitCount) els.refitCount.textContent = arr.length + '/3';
      if (els.refitList) {
        els.refitList.innerHTML = arr.map(function (rf) {
          return '<div class="hud-refit-item"><span class="hud-refit-name">L' + rf.leg + ' ' + rf.icon + ' ' + rf.shortName + '</span><span class="hud-refit-stat">' + rf.stat + '</span></div>';
        }).join('');
      }
    }
    function setRefitOffer(legId, choices) {
      if (!els.refitPicker || !els.refitChoices) return;
      if (!legId || !choices || !choices.length) { els.refitPicker.classList.add('hidden'); return; }
      if (els.refitPickerTitle) els.refitPickerTitle.textContent = '⚙ LEG ' + legId + ' REFIT · CHOOSE 1 OF 3';
      els.refitChoices.innerHTML = choices.map(function (rf) {
        return '<button type="button" class="refit-choice-btn" data-refit="' + rf.id + '">' +
          '<span class="refit-choice-top"><kbd>' + rf.key + '</kbd><strong>' + rf.icon + ' ' + rf.name + '</strong></span>' +
          '<span class="refit-choice-stat">' + rf.stat + '</span></button>';
      }).join('');
      els.refitPicker.classList.remove('hidden');
    }

    function populateVictory(report) {
      els.vicGrade.textContent = report.grade;
      els.vicLandingTag.textContent = report.landingRating;
      els.vicTime.textContent = formatTime(report.elapsedSeconds);
      els.vicRings.textContent = report.ringsCleared + ' / 12' + (report.maxCombo >= 2 ? ' · ×' + report.maxCombo : '');
      els.vicStars.textContent = report.starsCollected + ' / ' + report.totalStars;
      els.vicTouchdown.textContent = report.touchdownKmh + ' km/h · -' + report.touchdownSink.toFixed(1) + ' m/s';
      els.vicScore.textContent = formatScore(report.score);
      if (els.vicRefitsList) {
        var rList = report.refitsTaken || [];
        els.vicRefitsList.innerHTML = rList.length
          ? rList.map(function (rf) { return '<span class="vic-refit-pill"><span>L' + rf.leg + ' ' + rf.icon + ' ' + rf.shortName + '</span><em>' + rf.stat + '</em></span>'; }).join('')
          : '<span class="vic-refit-pill"><span>STANDARD AIRFRAME</span></span>';
      }
      var tierLabel = report.tierLabel || 'ACE', tierMult = report.tierMult ? '×' + report.tierMult.toFixed(2) : '×1.15';
      if (els.vicLoadout) els.vicLoadout.textContent = (report.isPractice ? 'PRACTICE · ' : '') + (report.liveryName || 'SCARLET CREST') + ' · ' + tierLabel + ' ' + tierMult;
      if (els.vicRecordStamp) els.vicRecordStamp.classList.toggle('hidden', !report.isNewRecord);
      if (els.vicBestLine) {
        els.vicBestLine.textContent = report.isPractice
          ? 'LEG PRACTICE · FULL SORTIES SET RECORDS'
          : (report.tierRecord && report.tierRecord.bestScore > 0
            ? tierLabel + ' BEST · ' + (report.tierRecord.bestTime !== null ? formatTime(report.tierRecord.bestTime) + ' · ' : '') + formatScore(report.tierRecord.bestScore)
            : tierLabel + ' BEST · ' + formatScore(report.score));
      }
      if (els.vicRivalLabel) els.vicRivalLabel.textContent = tierLabel + ' GHOST RIVAL';
      if (els.vicRival) {
        var rDelta = report.rivalDelta !== undefined ? report.rivalDelta : (report.elapsedSeconds - 128);
        els.vicRival.textContent = rDelta <= 0 ? 'BEAT ' + rDelta.toFixed(1) + 's' : '+' + rDelta.toFixed(1) + 's BEHIND';
        els.vicRival.className = 'stat-v ' + (rDelta <= 0 ? 'emerald' : 'amber');
      }
      if (els.vicFeatsGrid && report.featsList) {
        els.vicFeatsGrid.innerHTML = '';
        var unlockedCnt = 0;
        for (var fi = 0; fi < report.featsList.length; fi++) {
          var ft = report.featsList[fi]; if (ft.unlocked) unlockedCnt++;
          var row = document.createElement('div'); row.className = 'vic-feat-item' + (ft.unlocked ? ' unlocked' : '');
          row.title = ft.desc + ' (+' + ft.bonus + ')';
          row.innerHTML = '<span class="vic-feat-check">' + (ft.unlocked ? '✓' : '○') + '</span><span class="vic-feat-name">' + ft.icon + ' ' + ft.name + '</span>';
          els.vicFeatsGrid.appendChild(row);
        }
        if (els.vicFeatsSummary) els.vicFeatsSummary.textContent = unlockedCnt + ' / ' + report.featsList.length + ' UNLOCKED';
      }
    }

    function renderTitleFeats(featsList, lifetimeCount) {
      if (!els.titleFeatsGrid || !featsList) return;
      els.titleFeatsGrid.innerHTML = '';
      var totalBonus = 0;
      for (var i = 0; i < featsList.length; i++) {
        var f = featsList[i]; totalBonus += f.bonus;
        var chip = document.createElement('div');
        chip.className = 'feat-preview-chip' + (f.unlocked ? ' unlocked' : '');
        chip.title = f.name + ': ' + f.desc + ' (+' + f.bonus + ')';
        chip.innerHTML = '<span class="feat-ic">' + f.icon + '</span><span>' + f.shortName + '</span>';
        els.titleFeatsGrid.appendChild(chip);
      }
      if (els.titleFeatsCount) els.titleFeatsCount.textContent = 'LIFETIME ' + (lifetimeCount || 0) + '/' + featsList.length + ' · +' + formatScore(totalBonus) + ' BONUS';
    }

    function setTitleDocked(docked) { if (els.titleScreen) els.titleScreen.classList.toggle('docked-left', !!docked); }
    function pushToast(text, kind) {
      var node = document.createElement('div'); node.className = 'hud-toast' + (kind ? ' ' + kind : ''); node.textContent = text;
      els.toastLayer.appendChild(node);
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1550);
    }
    function pushFeatToast(feat) { if (feat) pushToast('♛ FEAT UNLOCKED · ' + feat.name.toUpperCase() + ' +' + feat.bonus, 'feat'); }
    function clearToasts() { els.toastLayer.innerHTML = ''; }

    function setLiveryDisplay(livery) {
      if (!livery) return;
      if (els.liveryName) els.liveryName.textContent = livery.name;
      if (els.liveryDot && livery.swatches) els.liveryDot.style.background = livery.swatches[0];
      if (els.liverySelector) els.liverySelector.querySelectorAll('.livery-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-livery') === livery.id); });
    }
    function setTierDisplay(tier) {
      if (!tier) return;
      if (els.legTier) { els.legTier.textContent = tier.label + ' ×' + tier.scoreMult.toFixed(2); els.legTier.className = 'leg-tier-pill tier-' + tier.id; }
      if (els.tierSelector) els.tierSelector.querySelectorAll('.tier-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tier') === tier.id); });
    }
    function setModeScreen(mode) {
      els.titleScreen.classList.toggle('hidden', mode !== 'title');
      els.pauseScreen.classList.toggle('hidden', mode !== 'pause');
      els.victoryScreen.classList.toggle('hidden', mode !== 'victory');
      els.defeatScreen.classList.toggle('hidden', mode !== 'defeat');
      var showHud = mode === 'playing' || mode === 'pause';
      els.hud.classList.toggle('hidden', !showHud);
      if (!showHud && els.cockpitRainCanvas) els.cockpitRainCanvas.classList.add('hidden');
    }
    function setCockpitMode(isCockpit) {
      document.body.classList.toggle('mode-cockpit', !!isCockpit);
      els.cockpitOverlay.classList.toggle('hidden', !isCockpit);
      if (!isCockpit && els.cockpitRainCanvas) els.cockpitRainCanvas.classList.add('hidden');
    }
    function setMuted(isMuted) { els.muteBadge.classList.toggle('hidden', !isMuted); }
    function setSmokeMode(smokeMode) {
      if (!els.smokePill || !smokeMode) return;
      els.smokePill.textContent = smokeMode.id === 1 ? 'SMOKE · CRIMSON' : smokeMode.id === 2 ? 'SMOKE · WHITE' : 'SMOKE · OFF (X)';
      els.smokePill.className = 'sys-pill' + (smokeMode.id === 1 ? ' smoke-on' : smokeMode.id === 2 ? ' smoke-white' : '');
    }

    // ---- Per-Frame HUD Update (Telemetry, Waypoint, Rival Bracket & PAPI) ----
    function update(opts) {
      var state = opts.state, camera = opts.camera, course = opts.course, terrain = opts.terrain;
      var rival = opts.rival, papiInfo = opts.papiInfo, smokeMode = opts.smokeMode;
      var ringsCleared = course.getRingsCleared(), starsCollected = course.getStarsCollected(), waypoint = course.getActiveWaypoint();
      var viewW = opts.width, viewH = opts.height, isCockpit = opts.isCockpit;

      // 1. Altitude, VSI & status pills
      els.alt.textContent = String(Math.max(0, Math.round(state.altitudeMSL))).padStart(3, '0');
      els.agl.textContent = String(Math.max(0, Math.round(state.altitudeAGL))).padStart(3, '0') + 'm';
      var vsi = state.verticalSpeed || 0;
      els.vsi.textContent = (vsi >= 0 ? '+' : '') + vsi.toFixed(1);
      els.vsiArrow.textContent = vsi > 1.2 ? '▲' : vsi < -1.2 ? '▼' : '▸';
      els.vsiArrow.className = 'vsi-arrow' + (vsi > 1.2 ? ' up' : vsi < -1.2 ? ' down' : '');
      els.thermalPill.classList.toggle('hidden', !state.inThermal);
      els.skimPill.classList.toggle('hidden', !state.isSkimming);
      els.nearMissPill.classList.toggle('hidden', !state.isNearMiss);

      // 2. Minimap & Ghost Rival split chip
      if (els.rivalChip && rival && rival.state) {
        var delta = rival.state.deltaSeconds || 0;
        els.rivalChip.textContent = (rival.state.tierLabel || 'ACE') + ' ' + (delta > 0 ? '+' : '') + delta.toFixed(1) + 's';
        els.rivalChip.className = 'rival-chip ' + (delta <= 0 ? 'ahead' : 'behind');
      }
      drawMinimapProfile(state, course, terrain, rival, ringsCleared);

      // 3. Compass tape, target bearing bug, wind & leg banner
      var hdg = state.headingDeg, frameCenter = els.compassTape.parentElement.clientWidth * 0.5 || 184;
      els.compassTape.style.transform = 'translateX(' + (frameCenter - (hdg + 180) * COMPASS_PX_PER_DEG).toFixed(1) + 'px)';
      els.hdg.textContent = String(Math.round(hdg) % 360).padStart(3, '0') + '°';
      var targetBearing = ((Math.atan2(waypoint.position.x - state.position.x, -(waypoint.position.z - state.position.z)) * 180) / Math.PI + 360) % 360;
      els.compassTargetBug.style.left = clamp(frameCenter + shortestAngleDiffDeg(targetBearing, hdg) * COMPASS_PX_PER_DEG, 14, frameCenter * 2 - 14).toFixed(1) + 'px';

      var windArrow = state.windX >= 0 ? '→' : '←';
      els.windVal.textContent = String(Math.round(state.windDirDeg || 270) % 360).padStart(3, '0') + '° ' + windArrow + ' ' + (state.windKnots || 0) + ' kt';
      els.windChip.classList.toggle('gust', !!(state.gustActive || state.inStorm || state.windKnots >= 12));

      var leg = course.getLegForProgress ? course.getLegForProgress(ringsCleared, state.position.z) : null;
      if (leg && els.legBanner) {
        els.legCode.textContent = leg.code; els.legName.textContent = leg.name;
        els.legObj.textContent = ringsCleared >= 12 ? 'All rings cleared · Follow PAPI onto Summit Strip' : leg.objective;
        els.legBanner.classList.toggle('storm', !!leg.storm || !!state.inStorm);
        if (els.legFront) {
          var fName = state.frontName || leg.frontName || 'VALLEY BREEZE';
          var fIcon = state.frontIcon || leg.frontIcon || '☀';
          var fCls = state.frontClass || (leg.storm ? 'front-storm' : leg.id === 3 ? 'front-summit' : 'front-valley');
          els.legFront.textContent = fIcon + ' ' + fName + ' · ' + windArrow + ' ' + (state.windKnots || 0) + ' kt';
          els.legFront.className = 'leg-front-pill ' + fCls;
        }
      }

      // 4. Airspeed, throttle, fuel & systems
      var spdKmh = Math.round(state.speed * 3.6);
      els.spd.textContent = String(spdKmh).padStart(3, '0');
      els.spd.classList.toggle('danger', !state.onGround && state.stallWarning);
      els.spd.classList.toggle('amber', state.onGround || !state.stallWarning);
      els.brakeTag.classList.toggle('hidden', !state.isBraking);
      var thrPct = Math.round(clamp(state.throttle, 0, 1) * 100);
      els.thrPct.textContent = thrPct + '%'; els.thrFill.style.width = thrPct + '%';
      var fuelPct = Math.round(clamp(state.fuel !== undefined ? state.fuel : 100, 0, 100));
      els.fuelPct.textContent = fuelPct + '%'; els.fuelFill.style.width = fuelPct + '%';
      els.fuelPct.classList.toggle('low', fuelPct <= 22); els.fuelFill.classList.toggle('low', fuelPct <= 22);
      setSmokeMode(smokeMode);
      els.flapsPill.classList.toggle('hidden', !state.flapsDeployed);

      // 5. Priority warnings & 4-Light PAPI final approach checklist
      var wCls = 'warning-banner hidden', wIcon = '▲', wTxt = '';
      if (!state.onGround) {
        if (state.isStalling) { wCls = 'warning-banner pulse'; wIcon = '⚠'; wTxt = 'STALL — NOSE DOWN · ADD THROTTLE'; }
        else if (state.fuelOut) { wCls = 'warning-banner pulse'; wIcon = '⚠'; wTxt = 'FUEL EXHAUSTED — ENGINE OUT'; }
        else if (state.lowFuel) { wCls = 'warning-banner amber pulse'; wIcon = '⛽'; wTxt = 'LOW FUEL (' + fuelPct + '%) — GATHER STARLIGHT'; }
        else if (state.inStorm) { wCls = 'warning-banner storm'; wIcon = '⛈'; wTxt = 'STORM FRONT — RAIN & CROSSWINDS ' + windArrow + ' ' + state.windKnots + ' KT'; }
        else if (state.stallWarning) { wCls = 'warning-banner amber'; wTxt = 'LOW AIRSPEED — PUSH THROTTLE (SHIFT)'; }
        else if (state.gustActive) { wCls = 'warning-banner amber'; wIcon = '⚡'; wTxt = 'CROSSWIND GUST ' + windArrow + ' ' + state.windKnots + ' KT'; }
      }
      els.warningBanner.className = wCls;
      if (wTxt) { els.warningIcon.textContent = wIcon; els.warningText.textContent = wTxt; }

      var onFinal = ringsCleared >= 12 && !state.landingRollout;
      els.approachBar.classList.toggle('hidden', !onFinal);
      if (onFinal) {
        els.chkSpd.classList.toggle('ok', spdKmh <= 185);
        els.chkSink.classList.toggle('ok', Math.max(0, -vsi) <= 7.0);
        els.chkAlign.classList.toggle('ok', Math.abs(shortestAngleDiffDeg(hdg, 0)) <= 20 && Math.abs(state.roll) < 0.28);
        if (papiInfo && papiBulbs.length === 4) {
          for (var pb = 0; pb < 4; pb++) papiBulbs[pb].className = 'papi-bulb ' + (papiInfo.lights[pb] ? 'white' : 'red');
          if (els.papiGs) els.papiGs.textContent = papiInfo.angleDeg.toFixed(1) + '°';
        }
      }

      // 6. Score, combo, feats counter, starlight, course dots, rings & timer
      els.score.textContent = formatScore(opts.score);
      els.stars.textContent = String(starsCollected);
      els.rings.textContent = String(ringsCleared).padStart(2, '0');
      els.timer.textContent = formatTime(opts.timeRemaining);
      els.timer.classList.toggle('danger', opts.timeRemaining <= 25);
      els.timer.classList.toggle('amber', opts.timeRemaining > 25);
      var combo = course.getCombo ? course.getCombo() : 0;
      els.comboBadge.classList.toggle('hidden', combo < 2);
      if (combo >= 2) els.comboMult.textContent = '×' + combo;
      if (els.featsCount && opts.feats) els.featsCount.textContent = String(opts.feats.getUnlockedCount()).padStart(2, '0') + '/' + opts.feats.getTotalCount();
      for (var d = 0; d < ribbonDots.length; d++) { ribbonDots[d].classList.toggle('passed', d < ringsCleared); ribbonDots[d].classList.toggle('active', d === ringsCleared); }
      els.phaseLine.textContent = state.landingRollout ? 'SUMMIT TOUCHDOWN · BRAKING ROLLOUT'
        : (state.onGround && !state.hasTakenOff) ? 'VALLEY STRIP · HOLD SHIFT & PULL S TO LIFT OFF'
        : ringsCleared >= 12 ? 'LEG 3 SUMMIT FINAL · FOLLOW PAPI GLIDE-SLOPE'
        : leg ? leg.code + ' · NEXT RING ' + String(ringsCleared + 1).padStart(2, '0') + '/12' : '';

      // 7. Projected On-Screen Ghost Rival Tracking Bracket (KESTREL-02 · ACE · -1.4s · 140m)
      var distM = Math.round(state.position.distanceTo(waypoint.position));
      els.targetLabel.textContent = waypoint.label; els.targetDist.textContent = distM + ' m';
      els.targetMarker.classList.remove('hidden'); els.targetMarker.classList.toggle('summit', waypoint.type === 'summit');
      projVec.copy(waypoint.position).project(camera);
      var inFront = projVec.z < 1.0, sx = (projVec.x * 0.5 + 0.5) * viewW, sy = (-projVec.y * 0.5 + 0.5) * viewH;
      var padX = 86, padTop = 108, padBot = isCockpit ? 245 : 112, targetScreenX = sx, targetScreenY = sy;
      if (inFront && sx >= padX && sx <= viewW - padX && sy >= padTop && sy <= viewH - padBot) {
        els.targetMarker.classList.remove('offscreen');
        targetScreenY = sy + (distM < 110 ? -112 : distM < 180 ? -52 : -18);
        els.targetMarker.style.left = sx.toFixed(1) + 'px'; els.targetMarker.style.top = targetScreenY.toFixed(1) + 'px';
      } else {
        els.targetMarker.classList.add('offscreen');
        if (!inFront) { sx = viewW - sx; sy = viewH - sy; }
        targetScreenX = clamp(sx, padX, viewW - padX); targetScreenY = clamp(sy, padTop, viewH - padBot);
        els.targetMarker.style.left = targetScreenX.toFixed(1) + 'px'; els.targetMarker.style.top = targetScreenY.toFixed(1) + 'px';
        els.targetArrow.style.transform = 'rotate(' + ((Math.atan2(sy - viewH * 0.48, sx - viewW * 0.5) * 180) / Math.PI + 90).toFixed(1) + 'deg)';
      }

      if (els.rivalMarker && rival && rival.state && rival.state.visible) {
        var rPos = rival.getWorldPosition ? rival.getWorldPosition(rivalWorldTmp) : rival.state.position;
        var rDist = Math.round(state.position.distanceTo(rPos));
        rivalProjVec.copy(rPos).project(camera);
        var rx = (rivalProjVec.x * 0.5 + 0.5) * viewW, ry = (-rivalProjVec.y * 0.5 + 0.5) * viewH;
        var rOn = rivalProjVec.z > -1.0 && rivalProjVec.z < 1.0 && rx >= 64 && rx <= viewW - 64 && ry >= 82 && ry <= viewH - (isCockpit ? 236 : 96) && rDist <= 1400;
        if (rOn) {
          var rDelta = rival.state.deltaSeconds || 0;
          els.rivalMarker.className = 'rival-marker tier-' + (rival.state.tierId || 'ace');
          els.rivalMarker.style.left = rx.toFixed(1) + 'px'; els.rivalMarker.style.top = ry.toFixed(1) + 'px';
          els.rivalCallsign.textContent = (rival.state.name || 'KESTREL-02') + ' · ' + (rival.state.tierLabel || 'ACE') + ' ·';
          els.rivalTelemetry.textContent = (rDelta > 0 ? '+' : '') + rDelta.toFixed(1) + 's · ' + rDist + ' m';
          var overlapRingLabel = Math.abs(rx - targetScreenX) < 195 && (ry - targetScreenY) > 22 && (ry - targetScreenY) < 96;
          els.rivalMarker.classList.toggle('caption-below', overlapRingLabel);
        } else els.rivalMarker.classList.add('hidden');
      } else if (els.rivalMarker) els.rivalMarker.classList.add('hidden');

      if (isCockpit) {
        drawCockpitInstruments(state, waypoint, course, terrain, rival, smokeMode, ringsCleared);
        drawCockpitRain(viewW, viewH, state.stormIntensity || (state.inStorm ? 0.85 : 0), state.windX, opts.worldTime || 0);
      } else if (els.cockpitRainCanvas) els.cockpitRainCanvas.classList.add('hidden');
    }

    function populateDefeat(report) {
      els.defCause.textContent = report.cause; els.defDetail.textContent = report.detail;
      els.defRings.textContent = report.ringsCleared + ' / 12';
      els.defStars.textContent = (report.featsUnlocked !== undefined ? report.featsUnlocked + '/12 · ' : '') + report.starsCollected + '✦';
      els.defTime.textContent = formatTime(report.elapsedSeconds); els.defScore.textContent = formatScore(report.score);
    }

    // ----------------------------------------------------------------------
    // Compass Tape & Canopy Rain Streak Setup + Tactical Minimap Renderer
    // ----------------------------------------------------------------------
    var cardinalMap = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    var cFrag = document.createDocumentFragment();
    for (var deg = -180; deg <= 540; deg += 5) {
      var norm = ((deg % 360) + 360) % 360, tick = document.createElement('div');
      var isCard = cardinalMap[norm] !== undefined && norm % 90 === 0, isInter = cardinalMap[norm] !== undefined && !isCard;
      tick.className = 'compass-tick' + (isCard ? ' cardinal' : (norm % 15 === 0 || isInter) ? ' major' : '');
      tick.style.left = (deg + 180) * COMPASS_PX_PER_DEG + 'px';
      if (isCard || isInter || norm % 30 === 0) {
        var lbl = document.createElement('span'); lbl.className = 'compass-tick-label';
        lbl.textContent = isCard || isInter ? cardinalMap[norm] : String(norm / 10).padStart(2, '0');
        tick.appendChild(lbl);
      }
      var mark = document.createElement('span'); mark.className = 'compass-tick-mark'; tick.appendChild(mark);
      cFrag.appendChild(tick);
    }
    els.compassTape.innerHTML = ''; els.compassTape.appendChild(cFrag);

    var canopyStreaks = [], rRng = mulberry32(90210);
    for (var cs = 0; cs < 84; cs++) {
      canopyStreaks.push({ nx: rRng(), ny: rRng() * 0.72, len: 18 + rRng() * 44, w: 0.7 + rRng() * 0.9, speed: 0.55 + rRng() * 0.95, phase: rRng(), alpha: 0.24 + rRng() * 0.36 });
    }

    function drawMinimapProfile(state, course, terrain, rival, ringsCleared) {
      if (!minimapCtx) return;
      var ctx = minimapCtx;
      var W = els.minimapCanvas.width;
      var H = els.minimapCanvas.height;
      ctx.clearRect(0, 0, W, H);

      var zMin = terrain.SUMMIT_RUNWAY.zEnd;
      var zMax = terrain.VALLEY_RUNWAY.zStart;
      var zSpan = zMax - zMin;
      var zToX = function (z) { return 10 + clamp((zMax - z) / zSpan, 0, 1) * (W - 20); };
      var xToTopY = function (x) { return 21 + clamp(x / 460, -1, 1) * 14; };
      var altToBotY = function (y) { return 68 - clamp((y - 10) / 480, 0, 1) * 24; };

      ctx.strokeStyle = 'rgba(72, 240, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(4, 40);
      ctx.lineTo(W - 4, 40);
      ctx.stroke();

      var stX0 = zToX(terrain.STORM_ZONE.zEnter);
      var stX1 = zToX(terrain.STORM_ZONE.zExit);
      ctx.fillStyle = 'rgba(134, 114, 255, 0.16)';
      ctx.fillRect(stX0, 2, stX1 - stX0, 36);

      ctx.beginPath();
      for (var s = 0; s <= 32; s++) {
        var sz = zMax - (s / 32) * zSpan;
        if (s === 0) ctx.moveTo(zToX(sz), xToTopY(terrain.getCanyonCenterX(sz)));
        else ctx.lineTo(zToX(sz), xToTopY(terrain.getCanyonCenterX(sz)));
      }
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.28)';
      ctx.lineWidth = 4;
      ctx.stroke();

      for (var r = 0; r < course.rings.length; r++) {
        var rg = course.rings[r];
        ctx.beginPath();
        ctx.arc(zToX(rg.position.z), xToTopY(rg.position.x), r === ringsCleared ? 3.2 : 2.0, 0, Math.PI * 2);
        ctx.fillStyle = rg.passed ? '#44f2a6' : r === ringsCleared ? '#ffe074' : 'rgba(255, 190, 79, 0.45)';
        ctx.fill();
      }
      ctx.fillStyle = '#48f0ff';
      ctx.fillRect(W - 14, xToTopY(terrain.SUMMIT_RUNWAY.x) - 3, 6, 6);

      ctx.beginPath();
      ctx.moveTo(10, 69);
      for (var e = 0; e <= 32; e++) {
        var ez = zMax - (e / 32) * zSpan;
        ctx.lineTo(zToX(ez), altToBotY(terrain.getCanyonFloorElevation(ez)));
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

      if (rival && rival.state && rival.state.visible) {
        var rPos = rival.state.position;
        ctx.fillStyle = '#48f0ff';
        ctx.save();
        ctx.translate(zToX(rPos.z), xToTopY(rPos.x));
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(zToX(rPos.z), altToBotY(rPos.y), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      var px = zToX(state.position.z);
      var py = xToTopY(state.position.x);
      ctx.fillStyle = '#ffd56a';
      ctx.beginPath();
      ctx.moveTo(px + 4.5, py);
      ctx.lineTo(px - 3.2, py - 3.2);
      ctx.lineTo(px - 3.2, py + 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, altToBotY(state.position.y), 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ----------------------------------------------------------------------
    // Wind-Sheared Storm Canopy Rain Streaks (Crisp Streaks, Zero Blobs)
    // ----------------------------------------------------------------------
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

      var alpha = clamp(stormIntensity * 0.78, 0.16, 0.80);
      var slantX = clamp((windX || 8) * 1.9, -28, 28);

      // Subtle cool storm moisture rim around windshield border
      var vig = ctx.createRadialGradient(
        viewW * 0.5, viewH * 0.44, Math.min(viewW, viewH) * 0.36,
        viewW * 0.5, viewH * 0.48, Math.max(viewW, viewH) * 0.66
      );
      vig.addColorStop(0, 'rgba(92, 118, 152, 0.0)');
      vig.addColorStop(1, 'rgba(72, 98, 134, ' + (alpha * 0.22).toFixed(3) + ')');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);

      ctx.lineCap = 'round';
      for (var i = 0; i < canopyStreaks.length; i++) {
        var d = canopyStreaks[i];
        var slide = ((d.phase + elapsedTime * d.speed) % 1 + 1) % 1;
        var x0 = d.nx * viewW;
        var y0 = ((d.ny + slide * 0.78) % 0.76) * viewH;
        if (y0 > viewH - 224) continue;

        var x1 = x0 + slantX * (d.len / 34);
        var y1 = y0 + d.len;
        var grad = ctx.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, 'rgba(186, 214, 240, 0.0)');
        grad.addColorStop(0.6, 'rgba(205, 228, 248, ' + (alpha * d.alpha * 0.7).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(232, 245, 255, ' + (alpha * d.alpha).toFixed(3) + ')');
        ctx.strokeStyle = grad;
        ctx.lineWidth = d.w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    // ----------------------------------------------------------------------
    // Riveted Metallic 5-Gauge Cockpit Dashboard + 7-Lamp Annunciators
    // ----------------------------------------------------------------------
    function drawRivet(ctx, x, y) {
      ctx.beginPath();
      ctx.arc(x, y, 3.0, 0, Math.PI * 2);
      ctx.fillStyle = '#25334a';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgba(160, 214, 255, 0.34)';
      ctx.stroke();
    }

    function drawDialBezel(ctx, cx, cy, r, accentColor) {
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
      glint.addColorStop(0, 'rgba(210, 240, 255, 0.10)');
      glint.addColorStop(0.45, 'rgba(210, 240, 255, 0.02)');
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
      dashGrad.addColorStop(0, 'rgba(22, 31, 48, 0.96)');
      dashGrad.addColorStop(0.18, 'rgba(12, 19, 32, 0.97)');
      dashGrad.addColorStop(1, 'rgba(7, 11, 20, 0.99)');
      ctx.fillStyle = dashGrad;
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(84, 224, 255, 0.48)';
      ctx.stroke();

      var rivetPts = [[72, 62], [140, 32], [220, 20], [W - 220, 20], [W - 140, 32], [W - 72, 62], [44, 152], [W - 44, 152]];
      for (var rv = 0; rv < rivetPts.length; rv++) drawRivet(ctx, rivetPts[rv][0], rivetPts[rv][1]);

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
        ctx.strokeRect(ax, sy0, pillW, 14);
        ctx.fillStyle = it.on ? it.col : 'rgba(180, 205, 230, 0.34)';
        ctx.fillText(it.label, ax + pillW * 0.5, sy0 + 7.5);
      }
      ctx.restore();

      var cy = 128;
      var rSmall = 73;
      var rCenter = 84;

      // Gauge 1: Airspeed
      var x1 = 148;
      drawDialBezel(ctx, x1, cy, rSmall, 'rgba(255, 190, 79, 0.65)');
      var spdKmh = Math.round(state.speed * 3.6);
      var startA = Math.PI * 0.86;
      var sweepA = Math.PI * 1.28;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(x1, cy, rSmall - 11, startA, startA + sweepA * (100 / 320)); ctx.strokeStyle = 'rgba(255, 79, 94, 0.88)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x1, cy, rSmall - 11, startA + sweepA * (100 / 320), startA + sweepA * (240 / 320)); ctx.strokeStyle = 'rgba(72, 240, 255, 0.76)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x1, cy, rSmall - 11, startA + sweepA * (240 / 320), startA + sweepA); ctx.strokeStyle = 'rgba(255, 190, 79, 0.85)'; ctx.stroke();
      ctx.fillStyle = '#d8ebff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var s = 0; s <= 320; s += 40) {
        var ang = startA + sweepA * (s / 320);
        ctx.fillText(String(s), x1 + Math.cos(ang) * (rSmall - 24), cy + Math.sin(ang) * (rSmall - 24));
      }
      ctx.fillStyle = 'rgba(206, 224, 246, 0.68)'; ctx.font = 'bold 9px monospace'; ctx.fillText('AIRSPEED', x1, cy - 18);
      ctx.fillStyle = '#ffbe4f'; ctx.font = 'bold 14px monospace'; ctx.fillText(spdKmh + ' KM/H', x1, cy + 37);
      ctx.save(); ctx.translate(x1, cy); ctx.rotate(startA + sweepA * clamp(spdKmh / 320, 0, 1));
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(rSmall - 16, 0); ctx.lineWidth = 3; ctx.strokeStyle = '#ffcf6e'; ctx.stroke(); ctx.restore();
      ctx.beginPath(); ctx.arc(x1, cy, 5, 0, Math.PI * 2); ctx.fillStyle = '#ffe5a3'; ctx.fill();
      drawGlassGlint(ctx, x1, cy, rSmall);

      // Gauge 2: Throttle / Fuel & VSI
      var x2 = 312;
      drawDialBezel(ctx, x2, cy, rSmall, 'rgba(72, 240, 255, 0.6)');
      var thrFrac = clamp(state.throttle, 0, 1);
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(x2, cy, rSmall - 14, Math.PI * 1.1, Math.PI * 1.9); ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x2, cy, rSmall - 14, Math.PI * 1.1, Math.PI * (1.1 + 0.8 * thrFrac)); ctx.strokeStyle = '#ffbe4f'; ctx.stroke();
      var vsiNorm = clamp(state.verticalSpeed / 15, -1, 1);
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(x2, cy, rSmall - 14, Math.PI * 0.15, Math.PI * 0.85); ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'; ctx.stroke();
      var vsiMid = Math.PI * 0.5;
      var vsiEnd = vsiMid - vsiNorm * Math.PI * 0.35;
      ctx.beginPath(); ctx.arc(x2, cy, rSmall - 14, Math.min(vsiMid, vsiEnd), Math.max(vsiMid, vsiEnd)); ctx.strokeStyle = vsiNorm >= 0 ? '#44f2a6' : '#ff8c42'; ctx.stroke();
      ctx.fillStyle = 'rgba(206, 224, 246, 0.72)'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('THR / FUEL', x2, cy - 28);
      ctx.fillStyle = '#ffd778'; ctx.font = 'bold 17px monospace'; ctx.fillText(Math.round(thrFrac * 100) + '%', x2 - 20, cy - 6);
      var fuelPctDial = Math.round(clamp(state.fuel !== undefined ? state.fuel : 100, 0, 100));
      ctx.fillStyle = fuelPctDial <= 22 ? '#ff4f5e' : '#44f2a6'; ctx.font = 'bold 13px monospace'; ctx.fillText('F' + fuelPctDial + '%', x2 + 22, cy - 6);
      ctx.fillStyle = 'rgba(206, 224, 246, 0.65)'; ctx.font = 'bold 9px monospace'; ctx.fillText('VSI m/s', x2, cy + 16);
      ctx.fillStyle = vsiNorm >= 0 ? '#44f2a6' : '#ffbe4f'; ctx.font = 'bold 14px monospace';
      ctx.fillText((state.verticalSpeed >= 0 ? '+' : '') + state.verticalSpeed.toFixed(1), x2, cy + 33);
      drawGlassGlint(ctx, x2, cy, rSmall);

      // Gauge 3: Attitude Indicator (ADI)
      var x3 = W * 0.5;
      ctx.save();
      ctx.beginPath(); ctx.arc(x3, cy, rCenter - 4, 0, Math.PI * 2); ctx.clip();
      ctx.save();
      ctx.translate(x3, cy); ctx.rotate(state.roll);
      ctx.translate(0, clamp((state.pitch * 180) / Math.PI, -35, 35) * 2.2);
      var skyG = ctx.createLinearGradient(0, -140, 0, 0);
      skyG.addColorStop(0, '#122246'); skyG.addColorStop(0.65, '#33405c'); skyG.addColorStop(1, '#9a684e');
      ctx.fillStyle = skyG; ctx.fillRect(-140, -160, 280, 160);
      var gndG = ctx.createLinearGradient(0, 0, 0, 140);
      gndG.addColorStop(0, '#3a4c38'); gndG.addColorStop(1, '#101920');
      ctx.fillStyle = gndG; ctx.fillRect(-140, 0, 280, 160);
      ctx.strokeStyle = '#fff3d2'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-120, 0); ctx.lineTo(120, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.78)'; ctx.fillStyle = 'rgba(180, 244, 255, 0.85)'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.lineWidth = 1.4;
      for (var p = -20; p <= 20; p += 10) {
        if (p === 0) continue;
        var py = -p * 2.2;
        var halfLen = p % 20 === 0 ? 28 : 18;
        ctx.beginPath(); ctx.moveTo(-halfLen, py); ctx.lineTo(halfLen, py); ctx.stroke();
        ctx.fillText(String(Math.abs(p)), -halfLen - 10, py + 3);
        ctx.fillText(String(Math.abs(p)), halfLen + 10, py + 3);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)'; ctx.lineWidth = 1.5;
      var bankTicks = [-45, -30, -15, 0, 15, 30, 45];
      for (var b = 0; b < bankTicks.length; b++) {
        var ba = -Math.PI / 2 + (bankTicks[b] * Math.PI) / 180;
        var rIn = rCenter - (bankTicks[b] === 0 ? 15 : 12);
        ctx.beginPath(); ctx.moveTo(x3 + Math.cos(ba) * rIn, cy + Math.sin(ba) * rIn); ctx.lineTo(x3 + Math.cos(ba) * (rCenter - 5), cy + Math.sin(ba) * (rCenter - 5)); ctx.stroke();
      }
      ctx.save(); ctx.translate(x3, cy); ctx.rotate(clamp(state.roll, -0.85, 0.85));
      ctx.fillStyle = '#ffbe4f'; ctx.beginPath(); ctx.moveTo(0, -(rCenter - 15)); ctx.lineTo(-5, -(rCenter - 23)); ctx.lineTo(5, -(rCenter - 23)); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = 'rgba(8, 12, 22, 0.72)'; ctx.fillRect(x3 - 26, cy + rCenter - 21, 52, 9);
      ctx.strokeStyle = 'rgba(180, 224, 255, 0.45)'; ctx.lineWidth = 1; ctx.strokeRect(x3 - 26, cy + rCenter - 21, 52, 9);
      ctx.beginPath(); ctx.arc(x3 + clamp((state.rollInput || 0) * 12 + (state.windX || 0) * 0.5, -18, 18), cy + rCenter - 16.5, 3.6, 0, Math.PI * 2); ctx.fillStyle = '#48f0ff'; ctx.fill();
      ctx.strokeStyle = '#ffd466'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x3 - 34, cy); ctx.lineTo(x3 - 11, cy); ctx.lineTo(x3 - 11, cy + 7); ctx.moveTo(x3 + 34, cy); ctx.lineTo(x3 + 11, cy); ctx.lineTo(x3 + 11, cy + 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(x3, cy, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#48f0ff'; ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.arc(x3, cy, rCenter, 0, Math.PI * 2); ctx.lineWidth = 2.8; ctx.strokeStyle = 'rgba(72, 240, 255, 0.75)'; ctx.stroke();
      drawGlassGlint(ctx, x3, cy, rCenter);

      // Gauge 4: Altimeter
      var x4 = W - 312;
      drawDialBezel(ctx, x4, cy, rSmall, 'rgba(72, 240, 255, 0.62)');
      ctx.fillStyle = '#d8ebff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var a = 0; a < 10; a++) {
        var aAng = -Math.PI / 2 + (a / 10) * Math.PI * 2;
        ctx.fillText(String(a), x4 + Math.cos(aAng) * (rSmall - 20), cy + Math.sin(aAng) * (rSmall - 20));
      }
      ctx.fillStyle = 'rgba(206, 224, 246, 0.65)'; ctx.font = 'bold 9px monospace'; ctx.fillText('ALTITUDE', x4, cy - 22);
      ctx.fillStyle = 'rgba(6, 12, 24, 0.9)'; ctx.fillRect(x4 - 30, cy + 16, 60, 20);
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.5)'; ctx.lineWidth = 1; ctx.strokeRect(x4 - 30, cy + 16, 60, 20);
      ctx.fillStyle = '#48f0ff'; ctx.font = 'bold 13px monospace'; ctx.fillText(Math.round(state.altitudeMSL) + 'm', x4, cy + 26);
      ctx.save(); ctx.translate(x4, cy); ctx.rotate(-Math.PI / 2 + ((state.altitudeMSL % 1000) / 1000) * Math.PI * 2);
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(rSmall - 34, 0); ctx.lineWidth = 4; ctx.strokeStyle = '#ffbe4f'; ctx.stroke(); ctx.restore();
      ctx.save(); ctx.translate(x4, cy); ctx.rotate(-Math.PI / 2 + ((state.altitudeMSL % 100) / 100) * Math.PI * 2);
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(rSmall - 16, 0); ctx.lineWidth = 2.4; ctx.strokeStyle = '#48f0ff'; ctx.stroke(); ctx.restore();
      ctx.beginPath(); ctx.arc(x4, cy, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#e6fbff'; ctx.fill();
      drawGlassGlint(ctx, x4, cy, rSmall);

      // Gauge 5: Canyon HSI / Tactical Radar
      var x5 = W - 148;
      drawDialBezel(ctx, x5, cy, rSmall, 'rgba(255, 190, 79, 0.58)');
      ctx.save();
      ctx.beginPath(); ctx.arc(x5, cy, rSmall - 6, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = 'rgba(72, 240, 255, 0.16)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x5, cy, 24, 0, Math.PI * 2); ctx.arc(x5, cy, 48, 0, Math.PI * 2); ctx.stroke();
      var radarScale = 0.036;
      var hdgRad = (state.headingDeg * Math.PI) / 180;
      var cosH = Math.cos(hdgRad), sinH = Math.sin(hdgRad);
      var worldToRadar = function (wx, wz) {
        var dx = wx - state.position.x, dz = wz - state.position.z;
        return { x: x5 + (dx * cosH + dz * sinH) * radarScale, y: cy + (-dx * sinH + dz * cosH) * radarScale };
      };
      ctx.beginPath();
      for (var rIdx = 0; rIdx < course.rings.length; rIdx++) {
        var rp = worldToRadar(course.rings[rIdx].position.x, course.rings[rIdx].position.z);
        if (rIdx === 0) ctx.moveTo(rp.x, rp.y); else ctx.lineTo(rp.x, rp.y);
      }
      var smtPt = worldToRadar(terrain.SUMMIT_RUNWAY.x, terrain.SUMMIT_RUNWAY.zStart - 150);
      ctx.lineTo(smtPt.x, smtPt.y); ctx.strokeStyle = 'rgba(72, 240, 255, 0.34)'; ctx.lineWidth = 1.6; ctx.stroke();
      for (var k = 0; k < course.rings.length; k++) {
        if (course.rings[k].passed) continue;
        var pt = worldToRadar(course.rings[k].position.x, course.rings[k].position.z);
        ctx.beginPath(); ctx.arc(pt.x, pt.y, k === ringsCleared ? 4.8 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = k === ringsCleared ? '#ffd86e' : 'rgba(255, 190, 79, 0.55)'; ctx.fill();
      }
      if (rival && rival.state && rival.state.visible) {
        var rvPt = worldToRadar(rival.state.position.x, rival.state.position.z);
        ctx.save(); ctx.translate(rvPt.x, rvPt.y); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#48f0ff'; ctx.fillRect(-3.6, -3.6, 7.2, 7.2); ctx.restore();
      }
      ctx.fillStyle = '#48f0ff'; ctx.fillRect(smtPt.x - 3, smtPt.y - 7, 6, 14);
      ctx.beginPath(); ctx.moveTo(x5, cy - 8); ctx.lineTo(x5 - 6, cy + 6); ctx.lineTo(x5 + 6, cy + 6); ctx.closePath(); ctx.fillStyle = '#ffcf6e'; ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(206, 224, 246, 0.72)'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText('COURSE HSI', x5, cy + rSmall - 17);
      drawGlassGlint(ctx, x5, cy, rSmall);
    }

    return {
      initFromManifest: initFromManifest,
      updateTierRecords: updateTierRecords,
      setTitleDocked: setTitleDocked,
      setModeScreen: setModeScreen,
      setCockpitMode: setCockpitMode,
      setMuted: setMuted,
      setSmokeMode: setSmokeMode,
      setLiveryDisplay: setLiveryDisplay,
      setTierDisplay: setTierDisplay,
      setTitleRefitDisplay: setTitleRefitDisplay,
      setActiveRefits: setActiveRefits,
      setRefitOffer: setRefitOffer,
      renderTitleFeats: renderTitleFeats,
      pushToast: pushToast,
      pushFeatToast: pushFeatToast,
      clearToasts: clearToasts,
      populateVictory: populateVictory,
      populateDefeat: populateDefeat,
      update: update
    };
  };
})();
