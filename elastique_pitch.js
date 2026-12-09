/*!
 * élastique_pitch.js — BananaV pitch-shifting engine (v2.0)
 * ---------------------------------------------------------------
 * Pitch shift from -48.00 to +48.00 semitones (4 octaves each way) while
 * keeping the duration, plus combined speed + pitch processing for clips.
 * Requires élastique_speed.js (loaded first). Original BananaV code,
 * not zplane's élastique SDK.
 *
 *   Modes (shared with élastique_speed.js)
 *     normal  → élastique Efficient   – WSOLA stretch + cubic resample
 *     hq      → élastique Pro (HQ)     – phase-locked vocoder + windowed-sinc resample
 *     soloist → élastique Soloist      – short-window WSOLA, best for voice / solo
 *     classic → Classic                – dual-tap delay-line shifter (fast, "old school")
 *
 *   API (window.ElastiquePitch)
 *     shift(channels, sampleRate, semitones, mode)            → Float32Array[]
 *     process(channels, sampleRate, {speed, keepPitch, semitones, mode})
 *         speed      playback speed (0.05 … 16)
 *         keepPitch  true → speed change keeps the pitch (time-stretch)
 *                    false → caller plays the result at `speed` (pitch follows)
 *         semitones  extra pitch shift (-48 … +48, 0.01 resolution)
 *     semitonesToRatio(st), ratioToSemitones(r)
 */
(function (root) {
  'use strict';

  function factory(g) {
    var DSP = g.BananaDSP, ES = g.ElastiqueSpeed;
    if (!DSP || !ES) throw new Error('élastique_pitch.js needs elastique_speed.js loaded first');

    function semitonesToRatio(st) { return Math.pow(2, st / 12); }
    function ratioToSemitones(r) { return 12 * Math.log(r) / Math.LN2; }
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

    /* Classic: two crossfading read taps on a delay line (Vegas "Classic" flavour) */
    function classicShift(chans, sr, factor) {
      var W = Math.max(256, Math.round(sr * 0.05));
      return chans.map(function (x) {
        var len = x.length, y = new Float32Array(len);
        var phase = 0, step = 1 - factor;
        for (var n = 0; n < len; n++) {
          var acc = 0;
          for (var tap = 0; tap < 2; tap++) {
            var d = phase + tap * W * 0.5;
            d = d - Math.floor(d / W) * W;               // 0 … W
            var w = Math.sin(Math.PI * d / W); w *= w;     // Hann, taps sum to 1
            var pos = n - d, ip = Math.floor(pos), fr = pos - ip;
            var a = (ip >= 0 && ip < len) ? x[ip] : 0;
            var b = (ip + 1 >= 0 && ip + 1 < len) ? x[ip + 1] : 0;
            acc += (a + (b - a) * fr) * w;
          }
          y[n] = acc;
          phase += step;
          if (phase >= W) phase -= W; else if (phase < 0) phase += W;
        }
        return y;
      });
    }

    function fitLength(chans, len) {
      return chans.map(function (c) {
        if (c.length === len) return c;
        var y = new Float32Array(len);
        y.set(c.subarray(0, Math.min(len, c.length)));
        return y;
      });
    }

    function process(chans, sr, o) {
      o = o || {};
      if (!chans || !chans.length) return [];
      var mode = o.mode || 'hq';
      var semis = clamp(+o.semitones || 0, -48, 48);
      var pf = semitonesToRatio(semis);
      var speed = clamp(+o.speed || 1, 0.02, 32);
      var keep = o.keepPitch !== false;
      var tr = keep ? 1 / speed : 1;                     // time ratio (output / input)
      var inLen = chans[0].length;
      var outLen = Math.max(1, Math.round(inLen * tr));
      var y;
      if (Math.abs(pf - 1) < 1e-6) {
        y = Math.abs(tr - 1) < 1e-6 ? chans.map(function (c) { return new Float32Array(c); })
                                    : ES.stretch(chans, sr, tr, mode);
      } else if (mode === 'classic') {
        y = Math.abs(tr - 1) < 1e-6 ? chans : ES.stretch(chans, sr, tr, 'classic');
        y = classicShift(y, sr, pf);
      } else {
        // stretch by tr*pf then resample by pf → pitch × pf, length × tr
        y = ES.stretch(chans, sr, tr * pf, mode);
        // windowed-sinc resampler for every mode: the old cubic + running-mean
        // path low-passed the signal (muffled pitch-ups) and aliased pitch-downs
        y = y.map(function (c) { return DSP.resample(c, pf, 'hq'); });
      }
      return fitLength(y, outLen);
    }

    function shift(chans, sr, semitones, mode) {
      return process(chans, sr, { semitones: semitones, speed: 1, keepPitch: true, mode: mode });
    }

    g.ElastiquePitch = {
      version: '2.0',
      MODES: ES.MODES,
      RANGE: { min: -48, max: 48, step: 0.01 },
      process: process,
      shift: shift,
      classicShift: classicShift,
      semitonesToRatio: semitonesToRatio,
      ratioToSemitones: ratioToSemitones
    };
  }

  (root.__bananaDSPFactories = root.__bananaDSPFactories || []).push(factory);
  factory(root);
})(typeof self !== 'undefined' ? self : this);
