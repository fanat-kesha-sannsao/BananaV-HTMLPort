/* A17Pitch.js — Vegas 7-inspired drum pitch preset for BananaV.
 * Uses the bundled SoundTouch-style WSOLA path, with a ±24 semitone limit.
 * This is an original implementation, not Sony Vegas code.
 */
(function (root) {
  'use strict';
  function factory(g) {
    var EP = g.ElastiquePitch;
    if (!EP) throw new Error('A17Pitch.js needs elastique_pitch.js loaded first');
    var baseProcess = EP.process;
    var modes = Object.assign({}, EP.MODES, { a17: 'A17 Drums (unpitched · ±24 st)' });
    EP.MODES = modes;
    EP.process = function (channels, sampleRate, options) {
      if (options && options.mode === 'a17') {
        var opts = Object.assign({}, options);
        opts.mode = 'soundtouch';
        opts.semitones = Math.max(-24, Math.min(24, Number(opts.semitones) || 0));
        return baseProcess(channels, sampleRate, opts);
      }
      return baseProcess(channels, sampleRate, options);
    };
    g.A17Pitch = { mode: 'a17', range: { min: -24, max: 24, step: 0.01 }, engine: 'soundtouch' };
  }
  (root.__bananaDSPFactories = root.__bananaDSPFactories || []).push(factory);
  factory(root);
})(typeof self !== 'undefined' ? self : this);
