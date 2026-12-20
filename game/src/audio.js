/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — WebAudio Synthesised Sound Engine
   Zero audio files. Synthesises continuous engine propeller hum (cuts out on
   fuel exhaustion), airspeed/storm wind rush, ascending ring-pass combo
   arpeggios, starlight sparkles, rising thermal updraft chimes, distant
   storm thunder rumbles, low-fuel & stall cockpit warnings, touchdown/crash
   impacts, and golden victory fanfare.
   ========================================================================== */

(function () {
  'use strict';

  var SS = (window.SS = window.SS || {});

  SS.createAudio = function () {
    var ctx = null;
    var masterGain = null;
    var engineGain = null;
    var engineOscA = null;
    var engineOscB = null;
    var engineFilter = null;
    var propLfo = null;
    var propLfoGain = null;

    var windGain = null;
    var windFilter = null;
    var rainGain = null;
    var rainFilter = null;

    var noiseBuffer = null;
    var initialized = false;
    var muted = false;
    var stallBeepCooldown = 0;
    var fuelBeepCooldown = 0;

    function buildNoiseBuffer(audioCtx) {
      var sr = audioCtx.sampleRate;
      var len = sr * 2;
      var buffer = audioCtx.createBuffer(1, len, sr);
      var data = buffer.getChannelData(0);
      var b0 = 0;
      var b1 = 0;
      var b2 = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.14) * 0.55;
      }
      return buffer;
    }

    function unlock() {
      if (initialized) {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(function () {});
        }
        return;
      }

      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        ctx = new AudioCtx();
      } catch (err) {
        return;
      }

      initialized = true;
      noiseBuffer = buildNoiseBuffer(ctx);

      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.42;
      masterGain.connect(ctx.destination);

      // ---- Engine & Propeller Hum Bus ----
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 180;
      engineFilter.Q.value = 1.6;

      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0001;

      engineOscA = ctx.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscA.frequency.value = 54;

      engineOscB = ctx.createOscillator();
      engineOscB.type = 'triangle';
      engineOscB.frequency.value = 108;

      propLfo = ctx.createOscillator();
      propLfo.type = 'sine';
      propLfo.frequency.value = 16;
      propLfoGain = ctx.createGain();
      propLfoGain.gain.value = 18;
      propLfo.connect(propLfoGain);
      propLfoGain.connect(engineFilter.frequency);

      engineOscA.connect(engineFilter);
      engineOscB.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);

      engineOscA.start();
      engineOscB.start();
      propLfo.start();

      // ---- Continuous Airflow / Wind Noise Bus ----
      var windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 0.85;

      windGain = ctx.createGain();
      windGain.gain.value = 0.0001;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);
      windSource.start();

      // ---- Storm Canopy Rain Hiss Bus ----
      var rainSource = ctx.createBufferSource();
      rainSource.buffer = noiseBuffer;
      rainSource.loop = true;

      rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1850;
      rainFilter.Q.value = 0.7;

      rainGain = ctx.createGain();
      rainGain.gain.value = 0.0001;

      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(masterGain);
      rainSource.start();
    }

    function setMuted(isMuted) {
      muted = !!isMuted;
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.04);
      }
    }

    function toggleMute() {
      setMuted(!muted);
      return muted;
    }

    function playTone(freq, startOffset, duration, type, peakGain, endFreq) {
      if (!ctx || muted) return;
      var t0 = ctx.currentTime + startOffset;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();

      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
      }

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peakGain, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + duration + 0.03);
    }

    // Ring pass ascending chime arpeggio (scaled with PERFECT combo)
    function playRingPass(ringNumber, isPerfect, combo) {
      if (!ctx || muted) return;
      var base = 440 * Math.pow(1.032, Math.min(ringNumber || 1, 12)) * (1 + Math.min(combo || 0, 5) * 0.025);
      var ratios = isPerfect ? [1, 1.25, 1.5, 2.0] : [1, 1.25, 1.5];
      for (var i = 0; i < ratios.length; i++) {
        playTone(base * ratios[i], i * 0.052, 0.36, 'triangle', 0.24);
        playTone(base * ratios[i] * 2, i * 0.052, 0.22, 'sine', 0.09);
      }
    }

    // Starlight crystalline fuel-and-score sparkle
    function playStarlight() {
      if (!ctx || muted) return;
      playTone(987.77, 0.0, 0.22, 'sine', 0.18, 1174.66);
      playTone(1479.98, 0.05, 0.28, 'triangle', 0.14);
    }

    // Rising airy thermal updraft chime
    function playThermalChime() {
      if (!ctx || muted) return;
      playTone(392, 0.0, 0.34, 'sine', 0.14, 587.33);
      playTone(587.33, 0.08, 0.32, 'triangle', 0.10, 880);
    }

    // Low-altitude canyon skim sparkle tick
    function playSkimTick() {
      if (!ctx || muted) return;
      playTone(698.46, 0.0, 0.16, 'triangle', 0.12, 880);
    }

    // Cliffside near-miss air whoosh + high ping
    function playNearMiss() {
      if (!ctx || muted) return;
      playTone(784, 0.0, 0.18, 'triangle', 0.16, 1174.66);
      if (noiseBuffer) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        var flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(1100, ctx.currentTime);
        flt.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.34);
        var g = ctx.createGain();
        var t0 = ctx.currentTime;
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.24, t0 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
        src.connect(flt);
        flt.connect(g);
        g.connect(masterGain);
        src.start(t0);
        src.stop(t0 + 0.38);
      }
    }

    // Airshow smoke valve hiss toggle
    function playSmokeToggle(isOn) {
      if (!ctx || muted) return;
      playTone(isOn ? 520 : 340, 0, 0.12, 'sine', 0.09, isOn ? 740 : 220);
      if (noiseBuffer) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        var flt = ctx.createBiquadFilter();
        flt.type = 'highpass';
        flt.frequency.value = 1400;
        var g = ctx.createGain();
        var t0 = ctx.currentTime;
        g.gain.setValueAtTime(0.14, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
        src.connect(flt);
        flt.connect(g);
        g.connect(masterGain);
        src.start(t0);
        src.stop(t0 + 0.24);
      }
    }

    // Ghost Rival overtake electronic twin chime
    function playRivalPass() {
      if (!ctx || muted) return;
      playTone(659.25, 0.0, 0.20, 'triangle', 0.18);
      playTone(987.77, 0.08, 0.28, 'triangle', 0.20);
      playTone(1318.51, 0.16, 0.34, 'sine', 0.14);
    }

    // Summit celebration distant twilight firework burst
    function playFireworkPop() {
      if (!ctx || muted || !noiseBuffer) return;
      playTone(135, 0, 0.18, 'sine', 0.18, 48);
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1600, ctx.currentTime);
      flt.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.52);
      var g = ctx.createGain();
      var t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
      src.connect(flt);
      flt.connect(g);
      g.connect(masterGain);
      src.start(t0);
      src.stop(t0 + 0.58);
    }

    // Storm Gorge distant thunder roll
    function playThunder() {
      if (!ctx || muted || !noiseBuffer) return;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(190, ctx.currentTime);
      flt.frequency.exponentialRampToValueAtTime(62, ctx.currentTime + 1.45);
      var g = ctx.createGain();
      var t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.38, t0 + 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.55);
      src.connect(flt);
      flt.connect(g);
      g.connect(masterGain);
      src.start(t0);
      src.stop(t0 + 1.6);
    }

    // Wheel touchdown thud
    function playTouchdown() {
      if (!ctx || muted) return;
      playTone(105, 0, 0.24, 'sine', 0.35, 38);
      if (noiseBuffer) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        var flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = 420;
        var g = ctx.createGain();
        var t0 = ctx.currentTime;
        g.gain.setValueAtTime(0.28, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
        src.connect(flt);
        flt.connect(g);
        g.connect(masterGain);
        src.start(t0);
        src.stop(t0 + 0.32);
      }
    }

    // Crash / Terrain Strike impact
    function playCrash() {
      if (!ctx || muted) return;
      playTone(92, 0, 0.55, 'sawtooth', 0.38, 26);
      playTone(62, 0.03, 0.65, 'sine', 0.42, 22);
      if (noiseBuffer) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        var flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(980, ctx.currentTime);
        flt.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.72);
        var g = ctx.createGain();
        var t0 = ctx.currentTime;
        g.gain.setValueAtTime(0.46, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.75);
        src.connect(flt);
        flt.connect(g);
        g.connect(masterGain);
        src.start(t0);
        src.stop(t0 + 0.8);
      }
    }

    // Airframe refit prompt & latch installation chimes
    function playRefitPrompt() {
      if (!ctx || muted) return;
      playTone(523.25, 0.0, 0.16, 'sine', 0.12);
      playTone(659.25, 0.07, 0.22, 'triangle', 0.12);
    }

    function playRefitSelect() {
      if (!ctx || muted) return;
      playTone(440.0, 0.0, 0.14, 'triangle', 0.16);
      playTone(659.25, 0.05, 0.18, 'triangle', 0.18);
      playTone(987.77, 0.10, 0.28, 'sine', 0.15);
    }

    // Feat medal unlock shimmering triad chime
    function playFeatUnlock() {
      if (!ctx || muted) return;
      playTone(587.33, 0.0, 0.22, 'triangle', 0.20);
      playTone(880.0, 0.06, 0.28, 'triangle', 0.22);
      playTone(1174.66, 0.13, 0.42, 'sine', 0.18);
    }

    // Golden Victory Fanfare
    function playVictoryFanfare() {
      if (!ctx || muted) return;
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      for (var i = 0; i < notes.length; i++) {
        var dur = i === notes.length - 1 ? 0.95 : 0.38;
        playTone(notes[i], i * 0.11, dur, 'triangle', 0.22);
        playTone(notes[i] * 0.5, i * 0.11, dur, 'sine', 0.12);
      }
    }

    // Continuous flight audio update
    function update(dt, state, isPlaying, isCockpit) {
      if (!ctx || !initialized) return;
      var now = ctx.currentTime;

      if (!isPlaying || muted) {
        engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        windGain.gain.setTargetAtTime(0.0001, now, 0.08);
        if (rainGain) rainGain.gain.setTargetAtTime(0.0001, now, 0.08);
        return;
      }

      var thr = state.fuelOut ? 0 : (state.throttle || 0);
      var spdNorm = Math.max(0, Math.min(1, (state.speed || 0) / 80));
      var climbLoad = Math.max(-0.2, Math.min(0.4, (state.pitch || 0) * 0.5));
      var gustBoost = state.gustActive ? Math.min(0.4, Math.abs(state.windX || 0) / 28) : 0;
      var stormLevel = state.stormIntensity || (state.inStorm ? 0.65 : 0);

      // Engine RPM + climb-load mapping (fades silent when fuel runs dry)
      var baseFreq = 46 + thr * 68 + spdNorm * 20 - climbLoad * 12;
      engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.06);
      engineOscB.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.06);
      engineFilter.frequency.setTargetAtTime(145 + thr * 350 + spdNorm * 140 + Math.max(0, climbLoad) * 90, now, 0.08);
      propLfo.frequency.setTargetAtTime(12 + thr * 25, now, 0.08);
      engineGain.gain.setTargetAtTime(state.fuelOut ? 0.0001 : (0.11 + thr * 0.145), now, 0.08);

      // Airflow, storm gusts & thermal wind rush
      windFilter.frequency.setTargetAtTime(
        240 + spdNorm * 880 + gustBoost * 420 + (state.inThermal ? 320 : 0),
        now,
        0.1
      );
      windGain.gain.setTargetAtTime(
        0.015 + spdNorm * spdNorm * 0.24 + gustBoost * 0.14 + stormLevel * 0.14,
        now,
        0.1
      );

      // Canopy rain hiss during Storm Gorge (crisper in cockpit view)
      if (rainGain && rainFilter) {
        rainFilter.frequency.setTargetAtTime(isCockpit ? 2100 : 1450, now, 0.12);
        rainGain.gain.setTargetAtTime(stormLevel * (isCockpit ? 0.14 : 0.075), now, 0.12);
      }

      // Cockpit stall warning tone
      stallBeepCooldown = Math.max(0, stallBeepCooldown - dt);
      if (state.isStalling && stallBeepCooldown <= 0) {
        playTone(880, 0, 0.12, 'square', 0.09);
        stallBeepCooldown = 0.48;
      }

      // Subtle low-fuel caution chime
      fuelBeepCooldown = Math.max(0, fuelBeepCooldown - dt);
      if (state.lowFuel && fuelBeepCooldown <= 0) {
        playTone(620, 0, 0.14, 'sine', 0.07);
        fuelBeepCooldown = 3.2;
      }
    }

    return {
      unlock: unlock,
      isMuted: function () { return muted; },
      setMuted: setMuted,
      toggleMute: toggleMute,
      playRingPass: playRingPass,
      playStarlight: playStarlight,
      playThermalChime: playThermalChime,
      playSkimTick: playSkimTick,
      playNearMiss: playNearMiss,
      playSmokeToggle: playSmokeToggle,
      playRivalPass: playRivalPass,
      playRefitPrompt: playRefitPrompt,
      playRefitSelect: playRefitSelect,
      playFeatUnlock: playFeatUnlock,
      playFireworkPop: playFireworkPop,
      playThunder: playThunder,
      playTouchdown: playTouchdown,
      playCrash: playCrash,
      playVictoryFanfare: playVictoryFanfare,
      update: update
    };
  };
})();
