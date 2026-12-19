/* ==========================================================================
   SUMMIT SKIES · 缙云航线 — WebAudio Synthesised Sound Engine
   Zero audio files. Synthesises continuous engine propeller hum, airspeed
   and crosswind rush, ascending ring-pass arpeggios, starlight sparkles,
   cockpit stall warnings, landing/crash impacts, and victory fanfare.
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

    var noiseBuffer = null;
    var initialized = false;
    var muted = false;
    var stallBeepCooldown = 0;

    function buildNoiseBuffer(audioCtx) {
      var sr = audioCtx.sampleRate;
      var len = sr * 2;
      var buffer = audioCtx.createBuffer(1, len, sr);
      var data = buffer.getChannelData(0);
      var b0 = 0;
      var b1 = 0;
      var b2 = 0;
      // Soft pink-ish wind noise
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

      // Subtle propeller thrum modulation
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

    // Ring pass ascending chime arpeggio
    function playRingPass(ringNumber, isBullseye) {
      if (!ctx || muted) return;
      var base = 440 * Math.pow(1.032, Math.min(ringNumber || 1, 12));
      var ratios = isBullseye ? [1, 1.25, 1.5, 2.0] : [1, 1.25, 1.5];
      for (var i = 0; i < ratios.length; i++) {
        playTone(base * ratios[i], i * 0.055, 0.36, 'triangle', 0.24);
        playTone(base * ratios[i] * 2, i * 0.055, 0.22, 'sine', 0.09);
      }
    }

    // Starlight crystalline sparkle
    function playStarlight() {
      if (!ctx || muted) return;
      playTone(987.77, 0.0, 0.22, 'sine', 0.18, 1174.66);
      playTone(1479.98, 0.05, 0.28, 'triangle', 0.14);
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
    function update(dt, state, isPlaying) {
      if (!ctx || !initialized) return;
      var now = ctx.currentTime;

      if (!isPlaying || muted) {
        engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        windGain.gain.setTargetAtTime(0.0001, now, 0.08);
        return;
      }

      var thr = state.throttle || 0;
      var spdNorm = Math.max(0, Math.min(1, (state.speed || 0) / 80));
      var gustBoost = state.gustActive ? Math.min(0.4, Math.abs(state.windX || 0) / 30) : 0;

      // Engine RPM mapping
      var baseFreq = 46 + thr * 68 + spdNorm * 22;
      engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.06);
      engineOscB.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.06);
      engineFilter.frequency.setTargetAtTime(140 + thr * 340 + spdNorm * 140, now, 0.08);
      propLfo.frequency.setTargetAtTime(12 + thr * 24, now, 0.08);
      engineGain.gain.setTargetAtTime(0.11 + thr * 0.14, now, 0.08);

      // Wind rush mapping
      windFilter.frequency.setTargetAtTime(240 + spdNorm * 880 + gustBoost * 420, now, 0.1);
      windGain.gain.setTargetAtTime(0.015 + spdNorm * spdNorm * 0.24 + gustBoost * 0.14, now, 0.1);

      // Subtle cockpit stall warning tone
      stallBeepCooldown = Math.max(0, stallBeepCooldown - dt);
      if (state.isStalling && stallBeepCooldown <= 0) {
        playTone(880, 0, 0.12, 'square', 0.09);
        stallBeepCooldown = 0.48;
      }
    }

    return {
      unlock: unlock,
      isMuted: function () { return muted; },
      setMuted: setMuted,
      toggleMute: toggleMute,
      playRingPass: playRingPass,
      playStarlight: playStarlight,
      playTouchdown: playTouchdown,
      playCrash: playCrash,
      playVictoryFanfare: playVictoryFanfare,
      update: update
    };
  };
})();
