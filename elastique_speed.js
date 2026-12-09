/*!
 * élastique_speed.js — BananaV time-stretch engine (v2.0)
 * ---------------------------------------------------------------
 * Changes speed / duration of audio WITHOUT changing pitch.
 * Original implementation written for BananaV. It is inspired by the
 * élastique-style modes found in pro editors but is not zplane's SDK.
 *
 *   Modes
 *     normal  → "élastique Efficient"  (WSOLA, waveform-similarity overlap-add)
 *     hq      → "élastique Pro (High Quality)" (phase vocoder, identity
 *               phase-locking + transient phase reset)
 *     soloist → "élastique Soloist"   (short-window WSOLA for voice / mono)
 *     classic → "Classic"             (plain overlap-add, fastest)
 *
 *   API (window.ElastiqueSpeed)
 *     stretch(channels:Float32Array[], sampleRate, ratio, mode) → Float32Array[]
 *        ratio = outputLength / inputLength   (speed 2x → ratio 0.5)
 *     MODES  – mode labels
 *   Shared DSP helpers are published on window.BananaDSP (FFT, resample…).
 *
 * The factory is self-contained so BananaV can also run it inside a Web Worker.
 */
(function (root) {
  'use strict';

  function factory(g) {
    var DSP = g.BananaDSP || (g.BananaDSP = {});

    /* ---------------- FFT (radix-2, in place) ---------------- */
    function FFT(n) {
      this.n = n;
      var bits = Math.round(Math.log(n) / Math.LN2);
      this.cos = new Float64Array(n >> 1);
      this.sin = new Float64Array(n >> 1);
      for (var i = 0; i < (n >> 1); i++) {
        this.cos[i] = Math.cos(2 * Math.PI * i / n);
        this.sin[i] = -Math.sin(2 * Math.PI * i / n);
      }
      this.rev = new Uint32Array(n);
      for (var j = 0; j < n; j++) {
        var r = 0, v = j;
        for (var b = 0; b < bits; b++) { r = (r << 1) | (v & 1); v >>= 1; }
        this.rev[j] = r;
      }
    }
    FFT.prototype.run = function (re, im, inverse) {
      var n = this.n, rev = this.rev, i, t;
      for (i = 0; i < n; i++) {
        var j = rev[i];
        if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
      }
      for (var size = 2; size <= n; size <<= 1) {
        var half = size >> 1, step = n / size;
        for (i = 0; i < n; i += size) {
          for (var k = 0, w = 0; k < half; k++, w += step) {
            var c = this.cos[w], s = inverse ? -this.sin[w] : this.sin[w];
            var a = i + k, l = a + half;
            var tre = re[l] * c - im[l] * s;
            var tim = re[l] * s + im[l] * c;
            re[l] = re[a] - tre; im[l] = im[a] - tim;
            re[a] += tre; im[a] += tim;
          }
        }
      }
      if (inverse) { var inv = 1 / n; for (i = 0; i < n; i++) { re[i] *= inv; im[i] *= inv; } }
    };
    var fftCache = {};
    function getFFT(n) { return fftCache[n] || (fftCache[n] = new FFT(n)); }

    function hann(n) {
      var w = new Float64Array(n);
      for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
      return w;
    }
    function pow2Near(x) { return Math.pow(2, Math.round(Math.log(Math.max(64, x)) / Math.LN2)); }
    function copyChans(ch) { return ch.map(function (c) { return new Float32Array(c); }); }
    var TWO_PI = Math.PI * 2;
    function wrap(p) { return p - TWO_PI * Math.round(p / TWO_PI); }

    /* ------------- Phase vocoder with identity phase locking ------------- */
    function pvStretch(chans, ratio, N, lock) {
      var Hs = N >> 2, Ha = Hs / ratio;
      var inLen = chans[0].length;
      var outLen = Math.max(1, Math.round(inLen * ratio));
      var win = hann(N), fft = getFFT(N), half = (N >> 1) + 1;
      var nFrames = Math.ceil(outLen / Hs) + 3;
      var C = chans.length, ci, f, k, n;
      var outs = [], norm = new Float32Array(outLen + N * 2);
      for (ci = 0; ci < C; ci++) outs.push(new Float32Array(outLen + N * 2));
      var re = new Float64Array(N), im = new Float64Array(N);
      var mag = new Float64Array(half), ph = new Float64Array(half);
      var newSyn = new Float64Array(half);
      var omega = new Float64Array(half);
      for (k = 0; k < half; k++) omega[k] = TWO_PI * k / N;
      var prevPh = [], synPh = [], prevE = [];
      for (ci = 0; ci < C; ci++) { prevPh.push(new Float64Array(half)); synPh.push(new Float64Array(half)); prevE.push(0); }
      var peaks = new Int32Array(half);
      var Nh = N >> 1;

      for (f = 0; f < nFrames; f++) {
        var centerA = Math.round(f * Ha);
        var ia = centerA - Nh;
        var os = f * Hs - Nh + Nh; // synthesis frame start (offset by Nh, removed at the end)
        var dA = f === 0 ? Ha : (centerA - Math.round((f - 1) * Ha));
        if (dA <= 0) dA = Math.max(1e-3, Ha);
        for (ci = 0; ci < C; ci++) {
          var x = chans[ci];
          for (n = 0; n < N; n++) {
            var idx = ia + n;
            re[n] = (idx >= 0 && idx < inLen) ? x[idx] * win[n] : 0;
            im[n] = 0;
          }
          fft.run(re, im, false);
          var E = 0;
          for (k = 0; k < half; k++) {
            var r = re[k], i2 = im[k];
            mag[k] = Math.sqrt(r * r + i2 * i2);
            ph[k] = Math.atan2(i2, r);
            E += mag[k] * mag[k];
          }
          var pP = prevPh[ci], sP = synPh[ci];
          var transient = f > 0 && E > 2.8 * prevE[ci] && E > 1e-3;
          if (f === 0 || transient) {
            for (k = 0; k < half; k++) newSyn[k] = ph[k];
          } else if (lock) {
            var np = 0;
            for (k = 2; k < half - 2; k++) {
              var m = mag[k];
              if (m > mag[k - 1] && m >= mag[k + 1] && m > mag[k - 2] && m >= mag[k + 2]) peaks[np++] = k;
            }
            if (np === 0) {
              for (k = 0; k < half; k++) {
                var dp0 = wrap(ph[k] - pP[k] - omega[k] * dA);
                newSyn[k] = sP[k] + (omega[k] + dp0 / dA) * Hs;
              }
            } else {
              for (var q = 0; q < np; q++) {
                var p = peaks[q];
                var dp = wrap(ph[p] - pP[p] - omega[p] * dA);
                newSyn[p] = sP[p] + (omega[p] + dp / dA) * Hs;
              }
              var start = 0;
              for (q = 0; q < np; q++) {
                var pk = peaks[q];
                var end = q < np - 1 ? ((pk + peaks[q + 1]) >> 1) : half - 1;
                var base = newSyn[pk] - ph[pk];
                for (k = start; k <= end; k++) if (k !== pk) newSyn[k] = base + ph[k];
                start = end + 1;
              }
            }
          } else {
            for (k = 0; k < half; k++) {
              var dp1 = wrap(ph[k] - pP[k] - omega[k] * dA);
              newSyn[k] = sP[k] + (omega[k] + dp1 / dA) * Hs;
            }
          }
          prevE[ci] = E;
          for (k = 0; k < half; k++) {
            pP[k] = ph[k];
            sP[k] = wrap(newSyn[k]);
            re[k] = mag[k] * Math.cos(sP[k]);
            im[k] = mag[k] * Math.sin(sP[k]);
          }
          for (k = 1; k < Nh; k++) { re[N - k] = re[k]; im[N - k] = -im[k]; }
          fft.run(re, im, true);
          var out = outs[ci];
          for (n = 0; n < N; n++) {
            var o = os + n;
            if (o >= 0 && o < out.length) out[o] += re[n] * win[n];
          }
        }
        for (n = 0; n < N; n++) { var o2 = os + n; if (o2 >= 0 && o2 < norm.length) norm[o2] += win[n] * win[n]; }
      }
      var res = [];
      for (ci = 0; ci < C; ci++) {
        var y = new Float32Array(outLen), src = outs[ci];
        for (n = 0; n < outLen; n++) { var nv = norm[n + Nh]; y[n] = src[n + Nh] / (nv > 1e-3 ? nv : 1e-3); }
        res.push(y);
      }
      return res;
    }

    /* ---------------- WSOLA ---------------- */
    function wsola(chans, ratio, sr, winMs, tolMs) {
      var N = Math.max(64, Math.round(sr * winMs / 1000)); if (N & 1) N++;
      var Hs = N >> 1, Ha = Hs / ratio;
      var tol = Math.max(0, Math.round(sr * tolMs / 1000));
      var inLen = chans[0].length, C = chans.length;
      var outLen = Math.max(1, Math.round(inLen * ratio));
      var win = hann(N), n, ci;
      var outs = [], norm = new Float32Array(outLen + N);
      for (ci = 0; ci < C; ci++) outs.push(new Float32Array(outLen + N));
      var prevPos = 0, L = Hs;
      var nFrames = Math.ceil((outLen + N) / Hs);
      // normalized cross-correlation summed over every channel — a plain mono
      // mix cancels on anti-phase stereo and derails the similarity search
      function corr(a, b, len, dec) {
        var s = 0, eA = 1e-9, eB = 1e-9;
        for (var c = 0; c < C; c++) {
          var ch = chans[c];
          for (var i = 0; i < len; i += dec) {
            var ia = a + i, ib = b + i;
            var va = (ia >= 0 && ia < inLen) ? ch[ia] : 0;
            var vb = (ib >= 0 && ib < inLen) ? ch[ib] : 0;
            s += va * vb; eA += va * va; eB += vb * vb;
          }
        }
        return s / Math.sqrt(eA * eB);
      }
      for (var f = 0; f < nFrames; f++) {
        var os = f * Hs;
        var pos;
        if (f === 0 || tol === 0) pos = Math.round(f * Ha);
        else {
          var natural = prevPos + Hs;
          var nom = Math.round(f * Ha);
          var best = 0, bestV = -Infinity, d;
          var cs = Math.max(1, tol >> 6) * 2;
          for (d = -tol; d <= tol; d += cs) {
            var v = corr(natural, nom + d, L, 8);
            if (v > bestV) { bestV = v; best = d; }
          }
          var lo = best - cs, hi = best + cs;
          for (d = lo; d <= hi; d++) {
            var v2 = corr(natural, nom + d, L, 2);
            if (v2 > bestV) { bestV = v2; best = d; }
          }
          pos = nom + best;
        }
        if (pos < 0) pos = 0;
        for (ci = 0; ci < C; ci++) {
          var x = chans[ci], out = outs[ci];
          for (n = 0; n < N; n++) {
            var si = pos + n, oi = os + n;
            if (oi >= out.length) break;
            if (si < inLen) {
              out[oi] += x[si] * win[n];
              if (ci === 0 && oi < norm.length) norm[oi] += win[n]; // normalization only where a sample was really added
            }
          }
        }
        prevPos = pos;
      }
      var res = [];
      for (ci = 0; ci < C; ci++) {
        var y = new Float32Array(outLen), src = outs[ci];
        for (n = 0; n < outLen; n++) { var w = norm[n]; y[n] = src[n] / (w > 0.05 ? w : 0.05); }
        res.push(y);
      }
      return res;
    }

    /* ---------------- Resampler (used by pitch shifting) ---------------- */
    // Reads input with a step of `factor`; output length = floor(len / factor)
    function resample(x, factor, quality) {
      var inLen = x.length;
      var outLen = Math.max(1, Math.floor(inLen / factor));
      var y = new Float32Array(outLen), i, j;
      if (Math.abs(factor - 1) < 1e-9) { y.set(x.subarray(0, outLen)); return y; }
      if (quality === 'hq') {
        var fc = Math.min(1, 1 / factor);
        var H = 12, W = H / fc;
        // pre-computed Blackman-windowed sinc table (symmetric, |u| in [0,1])
        var M = 4096, tbl = new Float64Array(M + 2);
        for (var ti = 0; ti <= M + 1; ti++) {
          var uu = Math.min(1, ti / M), dd = uu * W;
          var bw = 0.42 + 0.5 * Math.cos(Math.PI * uu) + 0.08 * Math.cos(2 * Math.PI * uu);
          var aa = fc * dd * Math.PI;
          tbl[ti] = fc * (Math.abs(aa) < 1e-9 ? 1 : Math.sin(aa) / aa) * bw;
        }
        var scale = M / W;
        for (i = 0; i < outLen; i++) {
          var t = i * factor;
          var j0 = Math.ceil(t - W), j1 = Math.floor(t + W);
          var s = 0, ws = 0;
          for (j = j0; j <= j1; j++) {
            var pf = Math.abs(t - j) * scale;
            if (pf >= M) continue;
            var ip0 = pf | 0, fr0 = pf - ip0;
            var k = tbl[ip0] + (tbl[ip0 + 1] - tbl[ip0]) * fr0;
            ws += k;
            if (j >= 0 && j < inLen) s += x[j] * k;
          }
          y[i] = ws > 1e-9 ? s / ws : 0;
        }
        return y;
      }
      var src = x;
      if (factor > 1.01) { // cheap anti-alias: running mean
        var w = Math.max(1, Math.round(factor));
        src = new Float32Array(inLen);
        var acc = 0;
        for (i = 0; i < inLen; i++) {
          acc += x[i];
          if (i >= w) acc -= x[i - w];
          src[i] = acc / Math.min(i + 1, w);
        }
      }
      for (i = 0; i < outLen; i++) {
        var p = i * factor, ip = Math.floor(p), fr = p - ip;
        var xm1 = src[ip - 1] || 0, x0 = src[ip] || 0, x1 = src[ip + 1] || 0, x2 = src[ip + 2] || 0;
        var c1 = 0.5 * (x1 - xm1);
        var c2 = xm1 - 2.5 * x0 + 2 * x1 - 0.5 * x2;
        var c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
        y[i] = ((c3 * fr + c2) * fr + c1) * fr + x0;
      }
      return y;
    }

    var MODES = {
      normal: 'élastique Efficient (Normal)',
      hq: 'élastique Pro (High Quality)',
      soloist: 'élastique Soloist (Monophonic)',
      classic: 'Classic',
      soundtouch: 'SoundTouch'
    };

    function stretch(chans, sr, ratio, mode) {
      if (!chans || !chans.length || !chans[0].length) return chans || [];
      ratio = Math.max(1 / 32, Math.min(32, ratio));
      if (Math.abs(ratio - 1) < 1e-5) return copyChans(chans);
      switch (mode) {
        case 'hq': return pvStretch(chans, ratio, pow2Near(sr * 0.085), true);
        case 'soloist': return wsola(chans, ratio, sr, 22, 8);
        case 'classic': return wsola(chans, ratio, sr, 60, 0);
        case 'soundtouch': return wsola(chans, ratio, sr, 32, 16);
        default: return wsola(chans, ratio, sr, 42, 12);
      }
    }

    DSP.FFT = FFT; DSP.getFFT = getFFT; DSP.hann = hann; DSP.resample = resample;
    DSP.wsola = wsola; DSP.pvStretch = pvStretch;
    g.ElastiqueSpeed = { version: '2.0', MODES: MODES, stretch: stretch };
  }

  (root.__bananaDSPFactories = root.__bananaDSPFactories || []).push(factory);
  factory(root);
})(typeof self !== 'undefined' ? self : this);
