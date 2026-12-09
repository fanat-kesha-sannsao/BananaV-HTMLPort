/*!
 * app.js — BananaV Linear Video & Audio Editor (v2.0)
 * ---------------------------------------------------------------
 * Project / media / timeline / inspector / keyframes / playback /
 * élastique audio processing / generators / export (real-time
 * MediaRecorder + frame-by-frame WebCodecs with built-in WebM muxer,
 * WAV, PNG). Chrome & Firefox.
 */
(function () {
  'use strict';
  const VFX = window.BananaVideoFX, AFX = window.BananaAudioFX, EP = window.ElastiquePitch, TRANS = window.BananaTransitions;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let _id = Math.floor(Math.random() * 1e6);
  const uid = p => (p || '') + (++_id).toString(36);
  const deep = o => JSON.parse(JSON.stringify(o));
  const p2 = n => String(n).padStart(2, '0');
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) { if (c == null || c === false) continue; e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); }
    return e;
  }

  /* ============================== ICONS ============================== */
  const ICONS = {
    new: 'M6 2h8l4 4v16H6z M14 2v4h4', open: 'M3 6h6l2 2h10v12H3z', save: 'M5 3h12l3 3v15H5z M8 3v5h8V3 M8 14h8v7H8z',
    undo: 'M9 7 4 12l5 5 M4 12h11a5 5 0 0 1 0 10h-3', redo: 'M15 7l5 5-5 5 M20 12H9a5 5 0 0 0 0 10h3',
    cut: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M8.5 7.5 20 19 M8.5 16.5 20 5', copy: 'M8 8h12v12H8z M4 16V4h12',
    paste: 'M8 3h8v4H8z M6 5H4v17h16V5h-2 M8 12h8 M8 16h6', dup: 'M4 4h10v10H4z M10 10h10v10H10z', del: 'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14',
    split: 'M12 2v20 M6 8l-3 4 3 4 M18 8l3 4-3 4', snap: 'M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z',
    group: 'M10 14a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 6l-2 2 M14 10a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-6l2-2',
    render: 'M12 3v12 M7 10l5 5 5-5 M4 19h16', play: 'M7 4l13 8-13 8z', pause: 'M6 4h4v16H6z M14 4h4v16h-4z', stop: 'M5 5h14v14H5z',
    start: 'M5 4v16 M19 4 8 12l11 8z', end: 'M19 4v16 M5 4l11 8-11 8z', prev: 'M17 5l-8 7 8 7z M6 5v14', next: 'M7 5l8 7-8 7z M18 5v14',
    loop: 'M4 12a6 6 0 0 1 6-6h8 M15 3l3 3-3 3 M20 12a6 6 0 0 1-6 6H6 M9 21l-3-3 3-3', plus: 'M12 5v14 M5 12h14', key: 'M12 3l9 9-9 9-9-9z',
    camera: 'M3 7h4l2-3h6l2 3h4v13H3z M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7', zin: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12 M15 15l6 6 M7 10h6 M10 7v6',
    zout: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12 M15 15l6 6 M7 10h6', import: 'M12 15V3 M7 8l5-5 5 5 M4 15v6h16v-6',
    film: 'M3 4h18v16H3z M7 4v16 M17 4v16 M3 8h4 M3 12h4 M3 16h4 M17 8h4 M17 12h4 M17 16h4', wave: 'M2 12h3l2-6 3 12 3-14 3 16 2-8h4',
    image: 'M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6', gen: 'M12 2l2.5 6.5L21 9l-5 4.5L17.5 21 12 17l-5.5 4L8 13.5 3 9l6.5-.5z',
    fx: 'M5 19 19 5 M14 4h6v6 M4 8h4 M6 6v4 M15 18h4', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', x: 'M6 6l12 12 M18 6 6 18',
    reset: 'M4 12a8 8 0 1 0 3-6.3 M4 4v5h5', track: 'M3 6h18 M3 12h18 M3 18h18', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
    speaker: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6', tone: 'M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0 2 3 2 3',
    more: 'M5 11v2 M12 11v2 M19 11v2', extract: 'M2 10h2l2-5 3 10 3-12 2 7 M18 13v8 M15 18l3 3 3-3', layers: 'M12 3l9 5-9 5-9-5z M3 13l9 5 9-5 M3 17l9 5 9-5', phone: 'M7 2h10v20H7z M11 18h2', monitor: 'M3 4h18v12H3z M8 20h8 M12 16v4', sliders: 'M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M14 4v4 M8 10v4 M16 16v4',
    freeze: 'M12 2v20 M2 12h20 M4.9 4.9l14.2 14.2 M19.1 4.9L4.9 19.1'
  };
  const FILLED = { play: 1, pause: 1, stop: 1, start: 1, end: 1, prev: 1, next: 1, key: 1 };
  function ic(n, s) { s = s || 16; const f = FILLED[n] ? 'currentColor' : 'none'; return `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="${f}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[n] || ''}"/></svg>`; }
  function iconBtn(n, title, fn, cls) { return h('button', { class: 'ibtn ' + (cls || ''), title: title, html: ic(n, 14), onclick: fn }); }

  /* ============================== STATE ============================== */
  const FPS_LIST = [23.976, 24, 25, 29.97, 30, 37.3, 48, 50, 51.9, 59.94, 60, 120];
  const S = {
    proj: null, media: [], tracks: [], sel: new Set(), primary: null, activeTrack: null,
    time: 0, playing: false, playFrom: 0, pps: 60, scrollX: 0,
    snap: true, ignoreGroup: false, loop: false, clipboard: null,
    undo: [], redo: [], lastSnap: null, masterVol: 1, quality: 'best'
  };
  const RT = {
    renderer: null, vids: new Map(), procCache: new Map(), procPending: new Map(), live: null,
    actx: null, master: null, anL: null, anR: null, insp: [], secState: {}, raf: 0, ctxStart: 0,
    exporting: false, cancel: false, meterL: 0, meterR: 0
  };
  const QUALITY = { best: { scale: 1, fx: 1, label: 'Best (Full)' }, good: { scale: 1, fx: 0.75, label: 'Good (Full)' }, preview: { scale: 0.5, fx: 1, label: 'Preview (Half)' }, draft: { scale: 0.25, fx: 1, label: 'Draft (Quarter)' } };
  const RENDER_STYLES = { normal: { fx: 1, blend: false, label: 'Normal' }, fast: { fx: 0.75, blend: false, label: 'Fast' }, smooth: { fx: 1, blend: true, label: 'Smooth (frame blending)' }, faster: { fx: 0.5, blend: false, label: 'Faster' } };

  const kv = v => ({ v: v, k: [] });
  const defaultTF = () => ({ x: kv(0), y: kv(0), zoom: kv(100), rotate: kv(0), opacity: kv(100) });
  const mediaById = id => S.media.find(m => m.id === id);
  const trackById = id => S.tracks.find(t => t.id === id);
  function allClips() { const a = []; S.tracks.forEach(t => t.clips.forEach(c => a.push(c))); return a; }
  function clipById(id) { for (const t of S.tracks) for (const c of t.clips) if (c.id === id) return c; return null; }
  function trackOf(c) { return S.tracks.find(t => t.clips.includes(c)); }
  function projectEnd() { let e = 0; allClips().forEach(c => { e = Math.max(e, c.start + c.dur); }); return e; }
  function fps() { return S.proj ? S.proj.fps : 30; }
  function frameSnap(t) { const f = fps(); return Math.round(t * f) / f; }
  function tc(t) {
    const f = fps(), fr = Math.round(f);
    t = Math.max(0, t) + 1e-6;
    const s = Math.floor(t), ff = Math.min(fr - 1, Math.floor((t - s) * f + 1e-3));
    return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)};${p2(ff)}`;
  }
  function fmtDur(t) { if (!isFinite(t)) return '∞'; const s = Math.floor(t); return `${Math.floor(s / 60)}:${p2(s % 60)}.${String(Math.floor((t - s) * 10))}`; }

  /* ============================== KEYFRAMES ============================== */
  /* 15 keyframe interpolation curves (the curve belongs to the keyframe that starts a segment).
   * Anticipate / Overshoot / Elastic / Bounce intentionally go past the target values. */
  const KEY_CURVES = [
    ['smooth', 'Smooth'], ['linear', 'Linear'], ['hold', 'Hold'], ['fast', 'Fast'], ['slow', 'Slow'], ['sharp', 'Sharp'],
    ['easeIn', 'Ease In (Cubic)'], ['easeOut', 'Ease Out (Cubic)'], ['easeInOut', 'Ease In-Out (Cubic)'], ['sine', 'Sine In-Out'], ['expo', 'Exponential In-Out'],
    ['anticipate', 'Anticipate (Back In)'], ['overshoot', 'Overshoot (Back Out)'], ['elastic', 'Elastic'], ['bounce', 'Bounce']];
  const BACK = 1.70158;
  const bounceOut = u => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) { u -= 1.5 / d; return n * u * u + 0.75; } if (u < 2.5 / d) { u -= 2.25 / d; return n * u * u + 0.9375; } u -= 2.625 / d; return n * u * u + 0.984375; };
  const EASE = {
    hold: () => 0, linear: u => u, fast: u => 1 - (1 - u) * (1 - u), slow: u => u * u, smooth: u => u * u * (3 - 2 * u),
    sharp: u => u < 0.5 ? 0.5 * (1 - (1 - 2 * u) ** 2) : 0.5 + 0.5 * (2 * u - 1) ** 2,
    easeIn: u => u * u * u, easeOut: u => 1 - (1 - u) ** 3, easeInOut: u => u < 0.5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2,
    sine: u => (1 - Math.cos(Math.PI * u)) / 2,
    expo: u => u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 2 ** (20 * u - 10) / 2 : (2 - 2 ** (10 - 20 * u)) / 2,
    anticipate: u => (BACK + 1) * u * u * u - BACK * u * u,
    overshoot: u => 1 + (BACK + 1) * (u - 1) ** 3 + BACK * (u - 1) ** 2,
    elastic: u => u <= 0 ? 0 : u >= 1 ? 1 : 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    bounce: bounceOut
  };
  function ease(u, e) { return (EASE[e] || EASE.smooth)(u); }
  let newKeyCurve = 'smooth';
  try { const k = localStorage.getItem('bv.keyCurve'); if (k && EASE[k]) newKeyCurve = k; } catch (e) { }
  function evalKV(p, t) {
    if (!p) return 0;
    const k = p.k;
    if (!k || !k.length) return p.v;
    if (t <= k[0].t) return k[0].v;
    if (t >= k[k.length - 1].t) return k[k.length - 1].v;
    for (let i = 0; i < k.length - 1; i++) {
      const a = k[i], b = k[i + 1];
      if (t >= a.t && t < b.t) { const u = ease((t - a.t) / Math.max(1e-9, b.t - a.t), a.e); return typeof a.v === 'number' ? a.v + (b.v - a.v) * u : (u < 1 ? a.v : b.v); }
    }
    return k[k.length - 1].v;
  }
  const kEps = () => 0.5 / fps();
  function hasKeyAt(p, t) { return !!(p && p.k && p.k.some(x => Math.abs(x.t - t) < kEps())); }
  function setKV(p, t, v) {
    if (p.k && p.k.length) {
      const f = p.k.find(x => Math.abs(x.t - t) < kEps());
      if (f) f.v = v; else { p.k.push({ t: t, v: v, e: newKeyCurve }); p.k.sort((a, b) => a.t - b.t); }
    } else p.v = v;
  }
  function toggleKey(p, t) {
    if (!p.k) p.k = [];
    const i = p.k.findIndex(x => Math.abs(x.t - t) < kEps());
    if (i >= 0) { const val = evalKV(p, t); p.k.splice(i, 1); if (!p.k.length) p.v = val; }
    else { p.k.push({ t: t, v: evalKV(p, t), e: newKeyCurve }); p.k.sort((a, b) => a.t - b.t); }
  }
  function clipKeyTimes(c) {
    const ts = new Set();
    const add = p => p && p.k && p.k.forEach(x => ts.add(+x.t.toFixed(4)));
    if (c.tf) Object.values(c.tf).forEach(add);
    if (c.vfx) c.vfx.forEach(e => Object.values(e.p).forEach(add));
    return Array.from(ts).sort((a, b) => a - b);
  }

  /* ============================== REVERSE ==============================
   * c.reverse (event property, video + audio): the event plays its source span backwards, from its out point to its
   * in point. Video frames are mapped here; audio is reversed in reversedBuffer(). The "Reverse" audio FX in
   * "Whole Event" mode reverses an audio event the same way (with Dry/Wet blending forward + backward). */
  function srcLocal(c, lt) { return c.reverse ? Math.max(0, c.dur - lt - 1 / fps()) : lt; }
  function srcTime(c, t) { return c.in + srcLocal(c, t - c.start) * c.speed; }
  function reverseSpec(c) {
    if (c.type !== 'audio') return null;
    const fxr = c.afx && c.afx.find(e => e.on && e.id === 'reverse' && (e.p.mode | 0) === 0);
    if (!c.reverse && !fxr) return null;
    return { mix: c.reverse ? 1 : clamp((fxr.p.mix == null ? 100 : fxr.p.mix) / 100, 0, 1) };
  }
  function toggleReverse(list) {
    const cs = []; (list || selClips()).forEach(c => groupMembers(c).forEach(x => { if (!cs.includes(x)) cs.push(x); }));
    if (!cs.length) return toast('Select an event to reverse', 'warn');
    const on = !cs.every(c => c.reverse);
    cs.forEach(c => { c.reverse = on; });
    commit(); renderInspector(); renderAll(); if (S.playing) restartAudio();
    toast(on ? `Reversed ${cs.length} event${cs.length > 1 ? 's' : ''} — plays backwards` : 'Reverse off — events play forwards');
  }

  /** reverse only the audio: selected audio events, or the audio linked to selected video events (video stays forwards) */
  function reverseAudioOnly(list) {
    const cs = [];
    (list || selClips()).forEach(c => (c.type === 'audio' ? [c] : groupMembers(c).filter(x => x.type === 'audio')).forEach(x => { if (!cs.includes(x)) cs.push(x); }));
    if (!cs.length) return toast('Select an audio event (or a video event with linked audio)', 'warn');
    const on = !cs.every(c => c.reverse);
    cs.forEach(c => { c.reverse = on; });
    commit(); renderInspector(); renderAll(); if (S.playing) restartAudio();
    toast(on ? `Audio reversed on ${cs.length} event${cs.length > 1 ? 's' : ''} — video unchanged` : 'Audio plays forwards again');
  }

  /* ============================== CLIPS ============================== */
  function makeClip(m, type, start, dur) {
    const c = { id: uid('c'), mediaId: m.id, type: type, name: m.name, start: start, in: 0, dur: dur, speed: 1, group: null, fadeIn: 0, fadeOut: 0 };
    if (type === 'video') { c.tf = defaultTF(); c.vfx = []; }
    else { c.volume = 1; c.pan = 0; c.pitch = 0; c.mode = 'hq'; c.keepPitch = true; c.afx = []; }
    return c;
  }
  function groupMembers(c) {
    if (!c) return [];
    if (S.ignoreGroup || !c.group) return [c];
    return allClips().filter(x => x.group === c.group);
  }
  function mediaMaxDur(m) { return (!m || m.kind === 'image' || m.kind === 'gen-video') ? Infinity : m.duration; }
  function newVfx(id) { const d = VFX.byId[id], p = {}; d.params.forEach(q => { p[q.key] = kv(q.def); }); return { uid: uid('f'), id: id, on: true, p: p }; }
  function newAfx(id) { return { uid: uid('a'), id: id, on: true, p: AFX.defaults(id) }; }
  /** Bring effects saved by older versions up to date (in place, safe to call often):
   *  · Advanced Gradient Map (removed in v46) → Gradient Map with the same colours; black/white point and gamma are
   *    folded into the stop positions (contrast and dither are dropped).
   *  · Gradient Map with Shadows / Midtones / Highlights → 3 colour stops at 0, 0.5 and 1.
   *  · Deform with the old Mode list → 'Deform (classic)', the unchanged old shader, so old projects look the same. */
  function migrateVfx(e) {
    if (!e || !e.p) return e;
    const K = x => (x && typeof x === 'object' && ('v' in x || 'k' in x)) ? x : kv(x);
    const at0 = (k, d) => e.p[k] == null ? d : evalKV(K(e.p[k]), 0);
    if (e.id === 'advancedgradmap') {
      const n = clamp(Math.round(at0('colors', 15)), 1, 15), m = Math.max(2, n), np = newVfx('gradmap').p;
      const bp = clamp(at0('blackPoint', 0), 0, 1), wp = clamp(at0('whitePoint', 1), 0, 1), gm = Math.max(0.001, at0('gamma', 1));
      np.stops = kv(m);
      for (let i = 0; i < m; i++) {
        const src = e.p['c' + (Math.min(i, n - 1) + 1)], u = n > 1 ? i / (m - 1) : i;
        np['c' + (i + 1)] = kv(src ? K(src).v : np['c' + (i + 1)].v);
        np['p' + (i + 1)] = kv(+clamp(bp + (wp - bp) * Math.pow(u, gm), 0, 1).toFixed(4));
      }
      if (e.p.interpolation != null) np.interp = deep(K(e.p.interpolation)); if (e.p.colorSpace != null) np.space = deep(K(e.p.colorSpace));
      if (e.p.reverse != null) np.reverse = deep(K(e.p.reverse)); if (e.p.mix != null) np.mix = deep(K(e.p.mix));
      e.id = 'gradmap'; e.p = np;
    } else if (e.id === 'gradmap' && e.p.shadow != null && e.p.c1 == null) {
      const np = newVfx('gradmap').p;
      [['shadow', 0], ['mid', 0.5], ['high', 1]].forEach(([k, pos], i) => { np['c' + (i + 1)] = kv(K(e.p[k]).v); np['p' + (i + 1)] = kv(pos); });
      if (e.p.mix != null) np.mix = deep(K(e.p.mix)); np.stops = kv(3); e.p = np;
    } else if (e.id === 'v_deform' && e.p.mode != null && e.p.sqT == null) {
      e.id = 'v_deform_legacy'; // the old Mode-based Deform keeps its exact look (classic shader, not in the FX list)
    }
    return e;
  }
  function migrateAllVfx() { S.tracks.forEach(t => t.clips.forEach(c => { if (c.vfx) c.vfx.forEach(migrateVfx); })); }
  function fadeFactor(c, lt) {
    let f = 1;
    if (c.fadeIn > 0) f *= clamp(lt / c.fadeIn, 0, 1);
    if (c.fadeOut > 0) f *= clamp((c.dur - lt) / c.fadeOut, 0, 1);
    return f;
  }

  /* ============================== UNDO ============================== */
  function snapshot() { return JSON.stringify({ proj: S.proj, tracks: S.tracks }); }
  function commit() {
    if (S.lastSnap != null) { S.undo.push(S.lastSnap); if (S.undo.length > 150) S.undo.shift(); }
    S.lastSnap = snapshot(); S.redo = [];
    afterStructure();
  }
  function restore(snap) {
    const o = JSON.parse(snap); S.proj = o.proj; S.tracks = o.tracks; S.lastSnap = snap;
    const ids = new Set(allClips().map(c => c.id));
    S.sel = new Set([...S.sel].filter(id => ids.has(id)));
    if (S.primary && !ids.has(S.primary)) S.primary = null;
    applyProjectSettings(false);
    renderTrackHeaders(); renderInspector(); afterStructure(); renderAll();
  }
  function undo() { if (!S.undo.length) return toast('Nothing to undo'); S.redo.push(snapshot()); restore(S.undo.pop()); }
  function redo() { if (!S.redo.length) return toast('Nothing to redo'); S.undo.push(snapshot()); restore(S.redo.pop()); }
  function afterStructure() {
    const ids = new Set(allClips().map(c => c.id));
    closeReversePlayers(id => ids.has(id));
    for (const [id, el] of RT.vids) if (!ids.has(id.split('#map#')[0])) { el.pause(); el.removeAttribute('src'); el.load(); el.remove(); RT.vids.delete(id); MAPCLIPS.delete(id); }
    scheduleProcess();
    updateStatus();
    if (S.playing) restartAudio();
  }

  /* ============================== UI HELPERS ============================== */
  let toastT = 0;
  function toast(msg, kind) {
    const t = $('#toast'); t.textContent = msg; t.className = 'show ' + (kind || '');
    clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 3200);
    if (window.BVLogs) window.BVLogs.fromToast(msg, kind);
  }
  function busy(text, prog, cancellable, keepRender) {
    const b = $('#busy'); b.classList.add('show'); if (!keepRender) b.classList.remove('render');
    $('#busy-text').textContent = text;
    $('#busy-bar').style.width = prog == null ? '100%' : (clamp(prog, 0, 1) * 100).toFixed(1) + '%';
    $('#busy-bar').classList.toggle('indet', prog == null);
    $('#busy-cancel').style.display = cancellable ? '' : 'none';
  }
  function unbusy() { const b = $('#busy'); b.classList.remove('show', 'render', 'nolive'); }
  function download(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  function once(el, ev) { return new Promise(res => el.addEventListener(ev, res, { once: true })); }
  function seekEl(el, t) {
    return new Promise(res => {
      let done = false;
      const fin = () => { if (done) return; done = true; el.removeEventListener('seeked', fin); clearTimeout(to); res(); };
      const to = setTimeout(fin, 5000);
      el.addEventListener('seeked', fin);
      el.currentTime = t;
    });
  }

  /* ============================== AUDIO CONTEXT ============================== */
  async function ensureAudio() {
    if (!RT.actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      RT.actx = new AC({ latencyHint: 'interactive' });
      RT.master = RT.actx.createGain(); RT.master.gain.value = S.masterVol;
      const sp = RT.actx.createChannelSplitter(2);
      RT.anL = RT.actx.createAnalyser(); RT.anR = RT.actx.createAnalyser(); RT.anL.fftSize = RT.anR.fftSize = 1024;
      RT.master.connect(RT.actx.destination); RT.master.connect(sp); sp.connect(RT.anL, 0); sp.connect(RT.anR, 1);
      RT.workletReady = AFX.ensureWorklet(RT.actx);
    }
    await RT.workletReady;
    if (RT.actx.state === 'suspended') { try { await RT.actx.resume(); } catch (e) { /* needs gesture */ } }
    return RT.actx;
  }

  /* ============================== ÉLASTIQUE WORKER ============================== */
  const DSPWorker = (() => {
    let w = null, ok = true, seq = 0; const pend = new Map();
    function make() {
      try {
        const facs = window.__bananaDSPFactories || [];
        const src = facs.map(f => '(' + f.toString() + ')(self);').join('\n') +
          '\nself.onmessage=function(e){var d=e.data;try{var out=self.ElastiquePitch.process(d.chans,d.sr,d.opts);self.postMessage({id:d.id,out:out},out.map(function(a){return a.buffer;}));}catch(err){self.postMessage({id:d.id,error:String(err&&err.message||err)});}};';
        w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        w.onmessage = e => { const p = pend.get(e.data.id); if (!p) return; pend.delete(e.data.id); if (e.data.error) p.rej(new Error(e.data.error)); else p.res(e.data.out); };
        w.onerror = e => { ok = false; e.preventDefault && e.preventDefault(); for (const [, p] of pend) p.rej(new Error('worker failed')); pend.clear(); };
      } catch (e) { ok = false; w = null; }
    }
    return {
      run(chans, sr, opts) {
        if (!w && ok) make();
        const sync = () => EP.process(chans, sr, opts);
        if (!ok || !w) return new Promise(r => setTimeout(() => r(sync()), 10));
        return new Promise((res, rej) => { const id = ++seq; pend.set(id, { res, rej }); w.postMessage({ id, chans, sr, opts }); })
          .catch(err => { console.warn('élastique worker fallback:', err.message); return sync(); });
      }
    };
  })();

  function needsProc(c) { return c.type === 'audio' && (Math.abs(c.pitch || 0) > 1e-4 || (c.keepPitch && Math.abs(c.speed - 1) > 1e-4)); }
  function procKey(c) { const m = mediaById(c.mediaId); return [c.mediaId, m ? (m.assetRevision || 0) : 0, c.in.toFixed(4), c.dur.toFixed(4), c.speed.toFixed(4), c.keepPitch ? 1 : 0, (c.pitch || 0).toFixed(3), c.mode].join('|'); }
  function ensureProcessed(c) {
    if (!needsProc(c)) return Promise.resolve();
    const m = mediaById(c.mediaId); if (!m || !m.audioBuffer) return Promise.resolve();
    const key = procKey(c);
    if (RT.procCache.has(key)) return Promise.resolve();
    if (RT.procPending.has(key)) return RT.procPending.get(key);
    const b = m.audioBuffer, sr = b.sampleRate;
    const s0 = Math.max(0, Math.floor(c.in * sr));
    const len = Math.max(1, Math.min(b.length - s0, Math.ceil(c.dur * c.speed * sr)));
    const chans = [];
    for (let ch = 0; ch < Math.min(2, b.numberOfChannels); ch++) chans.push(b.getChannelData(ch).slice(s0, s0 + len));
    const p = DSPWorker.run(chans, sr, { speed: c.speed, keepPitch: c.keepPitch, semitones: c.pitch || 0, mode: c.mode }).then(out => {
      const ab = new AudioBuffer({ length: Math.max(1, out[0].length), numberOfChannels: out.length, sampleRate: sr });
      out.forEach((d, i) => ab.copyToChannel(d, i));
      RT.procCache.set(key, ab); RT.procPending.delete(key);
      while (RT.procCache.size > 48) RT.procCache.delete(RT.procCache.keys().next().value);
      updateStatus();
    }).catch(e => { RT.procPending.delete(key); console.error(e); });
    RT.procPending.set(key, p);
    updateStatus();
    return p;
  }
  let procTimer = 0;
  function scheduleProcess() {
    clearTimeout(procTimer);
    procTimer = setTimeout(() => {
      const list = allClips().filter(c => needsProc(c) && !RT.procCache.has(procKey(c)));
      if (!list.length) return;
      Promise.all(list.map(ensureProcessed)).then(() => { updateStatus(); if (S.playing) restartAudio(); });
    }, 300);
  }
  async function prepareAudio(from, to) {
    const list = allClips().filter(c => needsProc(c) && c.start < to && c.start + c.dur > from && !RT.procCache.has(procKey(c)));
    if (!list.length) return;
    busy(`élastique: processing ${list.length} audio clip${list.length > 1 ? 's' : ''}…`);
    try { await Promise.all(list.map(ensureProcessed)); } finally { unbusy(); }
  }
  function audioSourceInfo(c, m) {
    let si;
    if (!needsProc(c)) si = { buffer: m.audioBuffer, offset: c.in, rate: c.speed, scale: c.speed };
    else {
      const b = RT.procCache.get(procKey(c));
      if (!b) return null;
      const sc = c.keepPitch ? 1 : c.speed;
      si = { buffer: b, offset: 0, rate: sc, scale: sc };
    }
    const rv = reverseSpec(c); if (!rv) return si;
    return { buffer: reversedBuffer(c, m, si, rv.mix), offset: 0, rate: si.rate, scale: si.scale };
  }
  /** the event's source span played backwards (mix < 1 blends in the forward audio: Reverse FX Dry/Wet). Cached. */
  function reversedBuffer(c, m, si, mix) {
    RT.revCache = RT.revCache || new Map();
    const key = [m.id, m.assetRevision || 0, si.buffer === m.audioBuffer ? 'src' : procKey(c), si.offset.toFixed(5), (c.dur * si.scale).toFixed(5), mix.toFixed(3)].join('|');
    let b = RT.revCache.get(key); if (b) { RT.revCache.delete(key); RT.revCache.set(key, b); return b; }
    const B = si.buffer, sr = B.sampleRate, s0 = Math.min(B.length - 1, Math.max(0, Math.round(si.offset * sr)));
    const len = Math.max(1, Math.min(B.length - s0, Math.round(c.dur * si.scale * sr)));
    b = new AudioBuffer({ length: len, numberOfChannels: B.numberOfChannels, sampleRate: sr });
    for (let ch = 0; ch < B.numberOfChannels; ch++) {
      const src = B.getChannelData(ch).subarray(s0, s0 + len), out = b.getChannelData(ch);
      if (mix >= 0.9999) { out.set(src); out.reverse(); }
      else for (let i = 0; i < len; i++) out[i] = src[len - 1 - i] * mix + src[i] * (1 - mix);
    }
    RT.revCache.set(key, b); while (RT.revCache.size > 24) RT.revCache.delete(RT.revCache.keys().next().value);
    return b;
  }

  /* ============================== AUDIO GRAPH ============================== */
  function scheduleClipGain(param, c, local, when) {
    const env = lt => c.volume * fadeFactor(c, lt);
    try { param.cancelScheduledValues(0); } catch (e) { /* */ }
    param.setValueAtTime(env(local), when);
    const pts = [c.fadeIn, c.dur - c.fadeOut, c.dur].filter(x => x > local + 1e-4 && x <= c.dur + 1e-6).sort((a, b) => a - b);
    for (const pt of pts) param.linearRampToValueAtTime(env(Math.min(pt, c.dur - 1e-6)), when + (pt - local));
  }
  function buildAudioGraph(ctx, dest, from, when0, to, live) {
    const srcs = [], insts = [], tnodes = [], map = new Map();
    const ats = S.tracks.filter(t => t.type === 'audio');
    const solo = ats.some(t => t.solo);
    for (const tr of ats) {
      if (tr.mute || (solo && !tr.solo)) continue;
      const tg = ctx.createGain(); tg.gain.value = tr.level; const tp = ctx.createStereoPanner(); tp.pan.value = tr.pan || 0;
      tg.connect(tp); tp.connect(dest); tnodes.push(tg, tp);
      if (live) map.set(tr.id, { tg, tp });
      for (const c of tr.clips) {
        const cEnd = c.start + c.dur;
        if (cEnd <= from + 1e-6 || c.start >= to) continue;
        const m = mediaById(c.mediaId); if (!m || !m.audioBuffer || m.offline) continue;
        const si = audioSourceInfo(c, m); if (!si) continue;
        const local = Math.max(0, from - c.start);
        const when = when0 + Math.max(0, c.start - from);
        const src = ctx.createBufferSource(); src.buffer = si.buffer; src.playbackRate.value = clamp(si.rate, 0.01, 64);
        const g = ctx.createGain(), pan = ctx.createStereoPanner(); pan.pan.value = c.pan || 0;
        let node = src; const fxl = [];
        for (const e of c.afx) {
          if (!e.on) continue; const d = AFX.byId[e.id]; if (!d) continue;
          const inst = AFX.create(ctx, d, e.p); node.connect(inst.input); node = inst.output; fxl.push({ uid: e.uid, inst }); insts.push(inst);
        }
        node.connect(g); g.connect(pan); pan.connect(tg);
        scheduleClipGain(g.gain, c, local, when);
        const off = si.offset + local * si.scale, len = (c.dur - local) * si.scale;
        if (off < si.buffer.duration) src.start(when, Math.max(0, off), Math.max(0.001, len));
        srcs.push(src);
        if (live) map.set(c.id, { g, pan, fx: fxl, local, when });
      }
    }
    return {
      map,
      stop() {
        srcs.forEach(s => { try { s.stop(); } catch (e) { } try { s.disconnect(); } catch (e) { } });
        insts.forEach(i => i.dispose());
        tnodes.forEach(n => { try { n.disconnect(); } catch (e) { } });
      }
    };
  }
  function liveClip(c) { return RT.live && RT.live.map.get(c.id); }
  function liveGain(c) {
    const l = liveClip(c); if (!l || !RT.actx) return;
    const local = clamp(S.time - c.start, 0, c.dur);
    scheduleClipGain(l.g.gain, c, local, RT.actx.currentTime + 0.01);
    l.pan.pan.value = c.pan || 0;
  }
  function liveFx(c, e) {
    if (e.id === 'reverse') {
      // whole-event Reverse lives in the clip's buffer, so a Mode or Dry/Wet change rebuilds the playing audio
      requestTimeline(); RT.revState = RT.revState || new WeakMap();
      const st = (e.p.mode | 0) + '|' + e.p.mix;
      if (RT.revState.get(e) !== st) { RT.revState.set(e, st); if (S.playing) { restartAudio(); return; } }
    }
    if (RT.pgDraw && RT.pgDraw.get(e)) RT.pgDraw.get(e)(); // Vibrato: Smooth / Stepped changes the drawn curve
    const l = liveClip(c); if (!l) return; const f = l.fx.find(x => x.uid === e.uid); if (f) f.inst.set(e.p);
  }
  function liveTrack(t) { const l = RT.live && RT.live.map.get(t.id); if (l) { l.tg.gain.value = t.level; l.tp.pan.value = t.pan || 0; } }
  function restartAudio() {
    if (!S.playing || !RT.actx) return;
    if (RT.live) RT.live.stop();
    S.playFrom = S.time; RT.ctxStart = RT.actx.currentTime + 0.04;
    RT.live = buildAudioGraph(RT.actx, RT.master, S.time, RT.ctxStart, projectEnd(), true);
  }

  /* ============================== VIDEO SOURCES ============================== */
  function clipVideo(c, m) {
    let el = RT.vids.get(c.id);
    if (el && el.__src !== m.url) { el.src = m.url; el.__src = m.url; }
    if (!el) {
      el = document.createElement('video');
      el.muted = true; el.playsInline = true; el.preload = 'auto';
      el.src = m.url; el.__src = m.url;
      el.addEventListener('seeked', () => { if (!S.playing && !RT.exporting) requestRender(); });
      el.addEventListener('loadeddata', () => { if (!RT.exporting) requestRender(); });
      $('#vpool').appendChild(el);
      RT.vids.set(c.id, el);
    }
    return el;
  }
  function videoSourceFor(c, m, t, o) {
    if (m.kind === 'gen-video' && GEN_VIDEO[m.gen.type] && GEN_VIDEO[m.gen.type].anim) {
      const st = Math.max(0, srcTime(c, t));
      m.__clipLen = c.dur;
      if (m.__t !== st || (m.gen.type === 'spectrum' && m.__timelineT !== t)) { renderGenVideo(m, st, t); m.__t = st; if (m.gen.type === 'spectrum') m.__timelineT = t; }
    }
    if (m.kind === 'image' || m.kind === 'gen-video') return m.canvas ? { el: m.canvas, w: m.canvas.width, h: m.canvas.height, st: true } : null;
    if (m.kind !== 'video' || m.offline) return null;
    if (o && o.exact) { const ff = FAST.frame.get(c.id); if (ff) return { el: ff.yuv || ff.f, w: ff.f.displayWidth, h: ff.f.displayHeight, st: false, key: ff.key }; }
    const el = clipVideo(c, m);
    el.__used = true;
    const target = clamp(srcTime(c, t) + 1e-3, 0, Math.max(0, m.duration - 0.001)); // +1 ms: land inside the frame, like the renderer
    if (S.playing && c.reverse && !(o && o.exact) && m.file) {
      let rp = RPLAY.get(c.id); if (!rp || rp.m !== m) { if (rp) rp.close(); rp = new ReversePlayer(m); RPLAY.set(c.id, rp); }
      if (!rp.dead) {
        if (!el.paused) el.pause();
        const fr = rp.frameAt(target);
        if (fr) return { el: fr.bm, w: fr.bm.width, h: fr.bm.height, st: false, key: rp.key };
      }
    }
    if (o && o.exact) { /* already seeked by exporter */ }
    else if (S.playing) {
      const rate = c.speed;
      if (!c.reverse && rate >= 0.0625 && rate <= 16) {
        if (Math.abs(el.playbackRate - rate) > 1e-3) el.playbackRate = rate;
        if (el.paused) { el.currentTime = target; const pr = el.play(); if (pr) pr.catch(() => { }); }
        else if (Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
      } else {
        if (!el.paused) el.pause();
        if (!el.seeking && Math.abs(el.currentTime - target) > 0.04) el.currentTime = target;
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.5 / fps() && !el.seeking) el.currentTime = target;
    }
    if (el.readyState < 2) return el.__bvShown ? { el: el, w: el.__bvW, h: el.__bvH, st: true } : null; // seeking: keep the last picture (no black flash)
    el.__bvShown = true; el.__bvW = el.videoWidth; el.__bvH = el.videoHeight;
    return { el: el, w: el.videoWidth, h: el.videoHeight, st: false };
  }
  /* ---- Displacement Map "Media from Project": the map media plays from the event's start, looping, on its own
   * video element / fast decoder (a stand-in clip id "<clip>#map#<effect>"), so preview and render stay in sync. */
  const MAPCLIPS = new Map();
  function mapPseudo(c, e) { const id = c.id + '#map#' + e.uid; let p = MAPCLIPS.get(id); if (!p) { p = { id, start: 0, in: 0, dur: 1e9, speed: 1, reverse: false, key: {} }; MAPCLIPS.set(id, p); } return p; }
  function mapTime(c, m, t) { const lt = Math.max(0, t - c.start); return isFinite(m.duration) && m.duration > 0 ? lt % m.duration : 0; }
  function mapJobs(c, t) { // [{ p, m, tt }] video maps needed by event c at time t
    const out = []; if (!c.vfx) return out;
    for (const e of c.vfx) {
      if (!e.on) continue; const d = VFX.byId[e.id]; if (!d || !d.usesMap) continue;
      const lt = t - c.start, src = e.p.source ? evalKV(e.p.source, lt) : 0, mid = e.p.mapMedia && e.p.mapMedia.v;
      if ((src | 0) !== 1 || !mid) continue; const m = mediaById(mid); if (!m || m.kind !== 'video' || m.offline) continue;
      out.push({ p: mapPseudo(c, e), m, tt: mapTime(c, m, t) });
    }
    return out;
  }
  function mapSourceFor(c, e, vals, t, o) {
    if ((vals.source | 0) !== 1 || !vals.mapMedia) return null;
    const m = mediaById(vals.mapMedia); if (!m || m.offline) return null;
    if (m.kind === 'image' || m.kind === 'gen-video') return m.canvas ? { el: m.canvas, w: m.canvas.width, h: m.canvas.height, st: true, key: m.canvas } : null;
    if (m.kind !== 'video') return null;
    const p = mapPseudo(c, e), r = videoSourceFor(p, m, mapTime(c, m, t), o);
    if (!r) return null;
    const fe = FAST.frame.get(p.id); // render: prefer the pre-converted bitmap, then the raw frame; preview: the <video> element
    const el = fe && fe.bm ? fe.bm : r.el && r.el.__yuv ? (fe || {}).f : r.el;
    return el ? { el, w: r.w, h: r.h, st: false, key: p.key } : null;
  }
  function activeVideoClips(t) {
    const out = [];
    const vts = S.tracks.filter(tr => tr.type === 'video');
    const solo = vts.some(tr => tr.solo);
    for (let i = vts.length - 1; i >= 0; i--) {
      const tr = vts[i]; if (tr.mute || (solo && !tr.solo)) continue;
      tr.clips.filter(c => t >= c.start - 1e-6 && t < c.start + c.dur - 1e-6).sort((a, b) => a.start - b.start).forEach(c => out.push({ c, tr }));
    }
    return out;
  }

  /* ============================== RENDER ============================== */
  function renderFrame(t, o) {
    const R = RT.renderer; if (!R || !S.proj || RT.glLost) return;
    o = o || {};
    R.beginFrame(S.proj.bg);
    drawTrackLayers(t, o);
    R.endFrame(false);
    if (!S.playing && !RT.exporting) for (const [, el] of RT.vids) { if (!el.__used && !el.paused) el.pause(); el.__used = false; }
  }
  /** transition window of clip c (its "transition in"): crossfade with the overlapping previous event, or from the tracks below */
  function trWindow(c, tr) {
    if (!c.tr || !tr) return null;
    let prev = null;
    const minOv = 0.99 / fps();
    for (const x of tr.clips) { if (x === c) continue; if (x.start < c.start - 1e-6 && x.start + x.dur > c.start + minOv && (!prev || x.start + x.dur > prev.start + prev.dur)) prev = x; }
    if (prev) return { a: prev, s: c.start, e: Math.min(prev.start + prev.dur, c.start + c.dur) };
    return { a: null, s: c.start, e: c.start + Math.max(1 / fps(), Math.min(c.tr.dur || 1, c.dur)) };
  }
  function drawTrackLayers(t, o) {
    const list = activeVideoClips(t), skip = new Set(), trans = new Map();
    for (const { c, tr } of list) { const w = c.tr && trWindow(c, tr); if (w && t >= w.s - 1e-9 && t < w.e) { trans.set(c.id, { b: c, a: w.a, w, tr }); if (w.a) skip.add(w.a.id); } }
    for (const { c, tr } of list) {
      if (skip.has(c.id) && !trans.has(c.id)) continue;
      const T = trans.get(c.id);
      if (T) drawTransitionLayer(T, t, o); else drawClipLayer(c, tr, t, o);
    }
  }
  function drawTransitionLayer(T, t, o) {
    const R = RT.renderer, d = TRANS.byId[T.b.tr.id];
    if (!d) { if (T.a) drawClipLayer(T.a, T.tr, t, o); drawClipLayer(T.b, T.tr, t, o); return; }
    const p = ease(clamp((t - T.w.s) / Math.max(1e-6, T.w.e - T.w.s), 0, 1), T.b.tr.curve || 'linear');
    R.clearTarget('layerA'); if (T.a) drawClipLayer(T.a, T.tr, t, Object.assign({}, o, { target: 'layerA', noFade: true }));
    R.clearTarget('layerB'); drawClipLayer(T.b, T.tr, t, Object.assign({}, o, { target: 'layerB', noFade: true }));
    R.drawTransition(d, Object.assign(TRANS.defaults(d.id), T.b.tr.p || {}), p, t - T.w.s);
  }
  function drawClipLayer(c, tr, t, o) {
    const m = mediaById(c.mediaId); if (!m || m.offline) return;
    const src = videoSourceFor(c, m, t, o); if (!src) return;
    const lt = t - c.start;
    const tf = { x: evalKV(c.tf.x, lt), y: evalKV(c.tf.y, lt), zoom: evalKV(c.tf.zoom, lt) / 100, rotate: evalKV(c.tf.rotate, lt), opacity: evalKV(c.tf.opacity, lt) / 100 * (o && o.noFade ? 1 : fadeFactor(c, lt)) * tr.level };
    if (tf.opacity <= 0.001) return;
    const fx = [];
    for (const e of c.vfx) {
      if (!e.on) continue; if (!VFX.byId[e.id] || e.p.shadow != null || (e.id === 'v_deform' && e.p.mode != null)) migrateVfx(e); const d = VFX.byId[e.id]; if (!d) continue;
      const vals = {}, legacyWave = d.id === 'wavewarp' && !Object.prototype.hasOwnProperty.call(e.p, 'horizontalAmplitude');
      const oldWaveAmp = legacyWave && e.p.amplitude ? evalKV(e.p.amplitude, lt) : 0, oldWaveDir = legacyWave && e.p.direction ? evalKV(e.p.direction, lt) : 0;
      d.params.forEach(q => {
        if (Object.prototype.hasOwnProperty.call(e.p, q.key)) {
          const saved = e.p[q.key];
          // Preserve legacy scalar parameters (including 0) as well as keyframed values.
          vals[q.key] = saved && typeof saved === 'object' && ('v' in saved || 'k' in saved) ? evalKV(saved, lt) : saved;
        } else if (legacyWave && q.key === 'horizontalAmplitude') vals[q.key] = oldWaveDir < 0.5 || oldWaveDir > 1.5 ? oldWaveAmp : 0;
        else if (legacyWave && q.key === 'verticalAmplitude') vals[q.key] = oldWaveDir > 0.5 ? oldWaveAmp : 0;
        else if (legacyWave && q.key === 'waveType') vals[q.key] = e.p.type ? evalKV(e.p.type, lt) : q.def;
        else if (legacyWave && q.key === 'horizontalSpacing' || legacyWave && q.key === 'verticalSpacing') vals[q.key] = e.p.wavelength ? evalKV(e.p.wavelength, lt) : q.def;
        else if (legacyWave && q.key === 'horizontalPhase' || legacyWave && q.key === 'verticalPhase') vals[q.key] = e.p.phase ? evalKV(e.p.phase, lt) : q.def;
        else if (legacyWave && q.key === 'horizontalSpeed' || legacyWave && q.key === 'verticalSpeed') vals[q.key] = e.p.speed ? evalKV(e.p.speed, lt) : q.def;
        else vals[q.key] = q.def;
      });
      const ent = { def: d, values: vals }; if (d.usesMap) ent.map = mapSourceFor(c, e, vals, t, o);
      fx.push(ent);
    }
    RT.renderer.drawLayer(src.el, src.w, src.h, fx, tf, lt, src.st, src.key || (src.st ? null : clipVideo(c, m)), o && o.target);
  }
  let rrPend = false;
  function requestRender() { if (rrPend) return; rrPend = true; requestAnimationFrame(() => { rrPend = false; if (!S.playing && !RT.exporting) renderFrame(S.time); }); }
  let tlPend = false;
  function requestTimeline() { if (tlPend) return; tlPend = true; requestAnimationFrame(() => { tlPend = false; drawTimeline(); }); }
  function renderAll() { requestRender(); drawTimeline(); drawRuler(); updateTC(); refreshInspector(); }
  function setPreviewQuality(q) {
    S.quality = q; const Q = QUALITY[q] || QUALITY.best;
    if (!RT.renderer || RT.exporting) return;
    RT.renderer.resize(S.proj.width * Q.scale, S.proj.height * Q.scale);
    RT.renderer.fxScale = Q.fx;
    RT.renderer.setReference(S.proj.width, S.proj.height);
    fitPreview(); requestRender();
  }
  function fitPreview() {
    const wrap = $('#pv-wrap'), cv = $('#gl'); if (!S.proj) return;
    const W = wrap.clientWidth - 8, H = wrap.clientHeight - 8, a = S.proj.width / S.proj.height;
    let w = W, hh = W / a; if (hh > H) { hh = H; w = H * a; }
    cv.style.width = Math.max(10, w) + 'px'; cv.style.height = Math.max(10, hh) + 'px';
    const Q = QUALITY[S.quality];
    $('#pv-info').textContent = `Project: ${S.proj.width}x${S.proj.height}x32, ${S.proj.fps}p   Preview: ${Math.round(S.proj.width * Q.scale)}x${Math.round(S.proj.height * Q.scale)}   Display: ${Math.round(w)}x${Math.round(hh)}   Frame: ${Math.round(S.time * fps())}`;
  }

  /* ============================== PLAYBACK ============================== */
  async function play() {
    if (S.playing || !S.proj || RT.exporting) return;
    if (window.BVLogs) window.BVLogs.info('Playback started');
    const end = projectEnd();
    if (end <= 0) return toast('Add media to the timeline first');
    if (S.time >= end - 1e-3) S.time = 0;
    const ctx = await ensureAudio();
    await prepareAudio(S.time, end);
    S.playing = true; S.playFrom = S.time;
    RT.ctxStart = ctx.currentTime + 0.08;
    RT.live = buildAudioGraph(ctx, RT.master, S.time, RT.ctxStart, end, true);
    updatePlayBtn();
    const step = () => {
      if (!S.playing) return;
      const endNow = projectEnd();
      let t = S.playFrom + (ctx.currentTime - RT.ctxStart);
      if (t >= endNow) {
        if (S.loop) { stopPlayback(); S.time = 0; play(); return; }
        stopPlayback(); S.time = endNow; renderAll(); return;
      }
      S.time = Math.max(S.playFrom, t);
      renderFrame(S.time);
      for (const [, el] of RT.vids) { if (!el.__used && !el.paused) el.pause(); el.__used = false; }
      autoScroll(); drawTimeline(); drawRuler(); updateTC(); drawMeters();
      RT.raf = requestAnimationFrame(step);
    };
    RT.raf = requestAnimationFrame(step);
  }
  function stopPlayback() {
    S.playing = false; cancelAnimationFrame(RT.raf); closeReversePlayers();
    if (RT.live) { RT.live.stop(); RT.live = null; }
    for (const [, el] of RT.vids) el.pause();
    updatePlayBtn(); refreshInspector(); requestRender();
  }
  function togglePlay() { if (S.playing) stopPlayback(); else play(); }
  function stopReturn() { const back = S.playing; stopPlayback(); if (back) S.time = S.playFrom; renderAll(); }
  function seek(t) { S.time = clamp(frameSnap(t), 0, Math.max(projectEnd(), 0) + 3600); if (S.playing) restartAudio(); renderAll(); }
  function stepFrame(n) { if (S.playing) stopPlayback(); seek(S.time + n / fps()); }
  function autoScroll() {
    const W = $('#tl').clientWidth, x = (S.time - S.scrollX) * S.pps;
    if (x > W - 40 || x < 0) { S.scrollX = Math.max(0, S.time - 40 / S.pps); syncHScroll(); }
  }
  function updatePlayBtn() { $$('[data-act="play"]').forEach(b => { b.innerHTML = ic(S.playing ? 'pause' : 'play', +b.dataset.size || 16); b.classList.toggle('on', S.playing); }); }
  function updateTC() { $('#tc').textContent = tc(S.time); const mt = $('#mtc'); if (mt) mt.textContent = tc(S.time); $('#tc-end').textContent = 'End ' + tc(projectEnd()); fitPreviewInfo(); }
  function fitPreviewInfo() { const i = $('#pv-info'); if (i && S.proj) i.textContent = i.textContent.replace(/Frame: \d+/, 'Frame: ' + Math.round(S.time * fps())); }
  function drawMeters() {
    const cv = $('#meter'); if (!cv) return; const g = cv.getContext('2d');
    const W = cv.width = cv.clientWidth * devicePixelRatio, H = cv.height = cv.clientHeight * devicePixelRatio;
    const peak = an => { if (!an) return 0; const a = new Float32Array(an.fftSize); an.getFloatTimeDomainData(a); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i])); return m; };
    const l = S.playing ? peak(RT.anL) : 0, r = S.playing ? peak(RT.anR) : 0;
    RT.meterL = Math.max(l, RT.meterL * 0.9); RT.meterR = Math.max(r, RT.meterR * 0.9);
    g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    const bw = W / 2 - 3;
    [[RT.meterL, 1], [RT.meterR, W / 2 + 2]].forEach(([v, x]) => {
      const db = 20 * Math.log10(Math.max(v, 1e-5)), f = clamp((db + 60) / 66, 0, 1), hh = f * H;
      const grd = g.createLinearGradient(0, H, 0, 0); grd.addColorStop(0, '#1fbf5a'); grd.addColorStop(0.75, '#d8d23a'); grd.addColorStop(0.92, '#e8452c');
      g.fillStyle = grd; g.fillRect(x, H - hh, bw, hh);
    });
    g.fillStyle = 'rgba(255,255,255,.25)';
    for (let d = 0; d >= -60; d -= 6) { const y = H - clamp((d + 60) / 66, 0, 1) * H; g.fillRect(0, y, W, 1); }
    if (!S.playing && (RT.meterL > 0.001 || RT.meterR > 0.001)) requestAnimationFrame(drawMeters);
  }

  /* ============================== MEDIA IMPORT ============================== */
  function kindOf(f) {
    const t = f.type || '', n = f.name.toLowerCase();
    if (t.startsWith('video') || /\.(mp4|webm|mov|mkv|m4v|ogv|avi|wmv|mpe?g|ts|mts|m2ts|3gp|3g2|flv|f4v)$/.test(n)) return 'video';
    if (t.startsWith('audio') || /\.(mp3|wav|ogg|oga|flac|m4a|aac|opus|weba|aiff?|aifc|caf|amr|wma|mka|m4b)$/.test(n)) return 'audio';
    if (t.startsWith('image') || /\.(png|jpe?g|jfif|pjpeg|gif|webp|bmp|svg|avif|ico)$/.test(n)) return 'image';
    return null;
  }
  /** unknown type / extension (common on phones): let the browser try it before giving up */
  async function probeKind(f) {
    const url = URL.createObjectURL(f);
    try {
      const k = await new Promise(res => {
        const el = document.createElement('video'); let done = false;
        const fin = v => { if (done) return; done = true; el.removeAttribute('src'); el.load(); res(v); };
        el.muted = true; el.preload = 'metadata';
        el.onloadedmetadata = () => fin(el.videoWidth > 0 ? 'video' : 'audio'); el.onerror = () => fin(null); setTimeout(() => fin(null), 6000);
        el.src = url;
      });
      if (k) return k;
      try { const bm = await createImageBitmap(f); bm.close(); return 'image'; } catch (e) { return null; }
    } finally { URL.revokeObjectURL(url); }
  }
  /** Import Media: one click straight to the file dialog on desktop; on phones / touch screens a short choice, because
   * the gallery picker can't see audio files and filtered pickers grey out files the phone doesn't recognise. */
  function openMediaPicker(ev) {
    const touch = document.documentElement.dataset.ui === 'mobile' || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    if (!touch) return $('#file-media').click();
    const x = ev && ev.clientX != null ? ev.clientX : innerWidth / 2, y = ev && ev.clientY != null ? ev.clientY : innerHeight / 2;
    showMenu(x, y, [['🖼  Photos & videos', () => $('#file-media-pv').click()], ['♪  Audio & music files', () => $('#file-media-au').click()], ['📁  Browse all files', () => $('#file-media-any').click()]]);
  }
  function computePeaks(m) {
    const b = m.audioBuffer, rate = 200, n = Math.ceil(b.duration * rate), spb = b.sampleRate / rate;
    const pk = new Float32Array(n), chs = [];
    for (let c = 0; c < b.numberOfChannels; c++) chs.push(b.getChannelData(c));
    for (let i = 0; i < n; i++) {
      const s0 = Math.floor(i * spb), s1 = Math.min(b.length, Math.floor((i + 1) * spb));
      let mx = 0;
      for (const d of chs) for (let s = s0; s < s1; s++) { const v = d[s] < 0 ? -d[s] : d[s]; if (v > mx) mx = v; }
      pk[i] = mx;
    }
    m.peaks = pk; m.peakRate = rate;
  }
  async function makeThumbs(m) {
    try {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = m.url;
      await Promise.race([once(v, 'loadeddata'), sleep(8000)]);
      const n = clamp(Math.ceil(m.duration / 2), 1, 40), th = 54, tw = Math.max(24, Math.round(th * (m.width || 16) / (m.height || 9)));
      m.thumbs = [];
      for (let i = 0; i < n; i++) {
        const t = Math.min(m.duration - 0.05, (i + 0.5) * m.duration / n);
        await seekEl(v, Math.max(0, t));
        const c = document.createElement('canvas'); c.width = tw; c.height = th;
        c.getContext('2d').drawImage(v, 0, 0, tw, th);
        m.thumbs.push({ t: t, c: c });
        if (i % 3 === 0) { requestTimeline(); if (i === 0) renderMediaList(); }
      }
      v.removeAttribute('src'); v.load();
    } catch (e) { console.warn('thumbs', e); }
    renderMediaList(); requestTimeline();
  }
  async function importFiles(files, place, forceNew) {
    files = Array.from(files || []);
    if (!files.length) return [];
    if (!S.proj) newProject(defaultProject(), true);
    const imported = [];
    let placeT = place ? place.time : null;
    const fontFiles = files.filter(f => FONT_EXT.test(f.name));
    if (fontFiles.length) { await uploadFonts(fontFiles); files = files.filter(f => !FONT_EXT.test(f.name)); if (!files.length) return []; }
    for (const f of files) {
      let kind = kindOf(f);
      if (!kind) { busy(`Checking ${f.name}…`); kind = await probeKind(f); }
      if (!kind) { toast(`“${f.name}” can't be opened — this browser can't play or display that file type`, 'warn'); continue; }
      busy(`Importing ${f.name}…`);
      if (window.BVLogs) window.BVLogs.info('Importing ' + f.name + '…');
      const off = forceNew ? null : S.media.find(x => x.offline && x.name === f.name && x.kind === kind);
      const m = off || { id: uid('m'), name: f.name, kind: kind };
      Object.assign(m, { file: f, url: URL.createObjectURL(f), size: f.size, offline: false, duration: m.duration || 0 });
      try {
        if (kind === 'video') {
          const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = m.url;
          await Promise.race([once(v, 'loadedmetadata'), sleep(15000)]);
          m.duration = isFinite(v.duration) ? v.duration : 0; m.width = v.videoWidth; m.height = v.videoHeight;
          v.removeAttribute('src'); v.load();
        }
        if (kind === 'image') {
          const img = new Image(); img.src = m.url; await img.decode();
          const c = document.createElement('canvas'); c.width = img.naturalWidth || 1920; c.height = img.naturalHeight || 1080;
          c.getContext('2d').drawImage(img, 0, 0); c.__bvVer = 1;
          m.canvas = c; m.width = c.width; m.height = c.height; m.duration = Infinity;
        }
        if (kind === 'video' || kind === 'audio') {
          try {
            const ctx = await ensureAudio();
            const ab = await f.arrayBuffer();
            m.audioBuffer = await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
            m.hasAudio = true; computePeaks(m);
            if (kind === 'audio') m.duration = m.audioBuffer.duration;
          } catch (e) { m.hasAudio = false; if (kind === 'audio') throw new Error('could not decode audio'); }
        }
        if (kind === 'video' && !m.duration && m.audioBuffer) m.duration = m.audioBuffer.duration;
      } catch (e) { unbusy(); toast(`Import failed: ${f.name} (${e.message})`, 'err'); continue; }
      if (!off) { if (!forceNew) S.media.push(m); } else { RT.vids.forEach((el, id) => { const c = clipById(id); if (c && c.mediaId === m.id) { el.src = m.url; el.__src = m.url; } }); toast('Relinked ' + m.name); }
      imported.push(m);
      if (window.BVLogs) window.BVLogs.completed('Imported ' + f.name);
      S.media.filter(x => x.extractedFrom === m.id && x.offline && m.audioBuffer).forEach(x => Object.assign(x, { audioBuffer: m.audioBuffer, peaks: m.peaks, peakRate: m.peakRate, duration: m.audioBuffer.duration, offline: false }));
      renderMediaList();
      if (kind === 'video') makeThumbs(m);
      if (place && !off) { const added = addMediaToTimeline(m, placeT, place.trackId, true); if (added) placeT = added.end; }
    }
    unbusy();
    if (place) commit();
    renderAll();
    return imported;
  }
  function firstTrack(type, preferId) {
    const pt = preferId && trackById(preferId);
    if (pt && pt.type === type) return pt;
    let t = S.tracks.find(x => x.type === type);
    if (!t) t = addTrack(type, true);
    return t;
  }
  function addMediaToTimeline(m, time, trackId, noCommit) {
    if (!m || m.offline) return null;
    const start = Math.max(0, time == null ? S.time : time);
    const isVid = m.kind === 'video' || m.kind === 'image' || m.kind === 'gen-video';
    const dur = isFinite(mediaMaxDur(m)) ? m.duration : (m.defaultDur || 5);
    if (!(dur > 0)) { toast('Media has no duration'); return null; }
    const made = [];
    if (isVid) { const vt = firstTrack('video', trackId); const vc = makeClip(m, 'video', start, dur); vt.clips.push(vc); made.push(vc); }
    if ((m.kind === 'video' && m.hasAudio) || m.kind === 'audio' || m.kind === 'gen-audio') {
      const at = firstTrack('audio', trackId); const ac = makeClip(m, 'audio', start, dur); at.clips.push(ac); made.push(ac);
    }
    if (made.length > 1) { const g = uid('g'); made.forEach(c => { c.group = g; }); }
    S.sel = new Set(made.map(c => c.id)); S.primary = made[0] ? made[0].id : null;
    renderTrackHeaders();
    if (!noCommit) commit();
    renderInspector(); renderAll();
    return { end: start + dur, clips: made };
  }

  /* ============================== GENERATORS ============================== */
  /* ============================== FONTS (uploaded) ==============================
   * Upload .ttf / .otf / .woff / .woff2 (/ .ttc) fonts for the text generators (Text Studio, Text / Title).
   * · Installed with FontFace under the font's own full name (read from its 'name' table), e.g. "Bebas Neue Regular".
   * · Kept in this browser (IndexedDB 'bananav-fonts'), so uploaded fonts are there next time, like installed fonts.
   * · Saving a project embeds the uploaded fonts it uses, so it opens with the right fonts on another device.
   * · Text generators store the font by NAME (p.font = 'Family'), so the choice survives reloads and re-ordering. */
  const UFONTS = []; // { family, file, size, buf, face }
  const FONT_EXT = /\.(ttf|otf|woff2?|ttc)$/i;
  function fontSig(buf) {
    if (!buf || buf.byteLength < 12) return null;
    const b = new Uint8Array(buf, 0, 4), t = String.fromCharCode(b[0], b[1], b[2], b[3]);
    if (t === 'wOFF') return 'woff'; if (t === 'wOF2') return 'woff2'; if (t === 'OTTO') return 'otf'; if (t === 'ttcf') return 'ttc';
    if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || t === 'true') return 'ttf'; return null;
  }
  /** full font name (nameID 4, else family nameID 1) from an SFNT (TTF / OTF / first face of a TTC) */
  function sfntName(buf) {
    try {
      const dv = new DataView(buf); let off = 0;
      if (fontSig(buf) === 'ttc') off = dv.getUint32(12);
      const n = dv.getUint16(off + 4); let nt = -1;
      for (let i = 0; i < n; i++) { const r = off + 12 + i * 16; if (String.fromCharCode(dv.getUint8(r), dv.getUint8(r + 1), dv.getUint8(r + 2), dv.getUint8(r + 3)) === 'name') { nt = dv.getUint32(r + 8); break; } }
      if (nt < 0) return null;
      const cnt = dv.getUint16(nt + 2), so = nt + dv.getUint16(nt + 4); let best = null, bs = -1;
      for (let j = 0; j < cnt; j++) {
        const r = nt + 6 + j * 12, pid = dv.getUint16(r), lid = dv.getUint16(r + 4), nid = dv.getUint16(r + 6), len = dv.getUint16(r + 8), o = dv.getUint16(r + 10);
        if (nid !== 4 && nid !== 1) continue;
        let txt = '';
        if (pid === 0 || pid === 3) for (let k = 0; k + 1 < len; k += 2) txt += String.fromCharCode(dv.getUint16(so + o + k));
        else if (pid === 1) for (let k = 0; k < len; k++) txt += String.fromCharCode(dv.getUint8(so + o + k));
        else continue;
        const sc = (nid === 4 ? 10 : 0) + (pid === 3 ? 4 : pid === 0 ? 3 : 1) + (lid === 0x409 || lid === 0 ? 2 : 0);
        if (txt.trim() && sc > bs) { bs = sc; best = txt.trim(); }
      }
      return best;
    } catch (e) { return null; }
  }
  const FDB = {
    db: null,
    open() { if (this.db) return Promise.resolve(this.db); return new Promise((res, rej) => { try { const r = indexedDB.open('bananav-fonts', 1); r.onupgradeneeded = () => r.result.createObjectStore('fonts', { keyPath: 'family' }); r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); },
    async tx(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('fonts', mode), st = t.objectStore('fonts'), q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); },
    put(rec) { return this.tx('readwrite', st => st.put(rec)).catch(() => null); },
    del(fam) { return this.tx('readwrite', st => st.delete(fam)).catch(() => null); },
    all() { return this.tx('readonly', st => st.getAll()).catch(() => []); }
  };
  async function installFont(buf, fileName, persist) {
    const kind = fontSig(buf); if (!kind) throw new Error('not a font file');
    let fam = (kind === 'ttf' || kind === 'otf' || kind === 'ttc' ? sfntName(buf) : null) || baseName(fileName).replace(/[-_]+/g, ' ');
    fam = fam.replace(/["'\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Uploaded Font';
    const same = UFONTS.find(f => f.family === fam);
    if (same) { if (same.size === buf.byteLength) return same; let k = 2; while (UFONTS.some(f => f.family === `${fam} (${k})`)) k++; fam = `${fam} (${k})`; }
    const face = new FontFace(fam, buf); await face.load(); document.fonts.add(face);
    const ent = { family: fam, file: fileName, size: buf.byteLength, buf, face }; UFONTS.push(ent);
    UFONTS.sort((a, b) => a.family.localeCompare(b.family));
    if (persist !== false) FDB.put({ family: fam, file: fileName, buf, added: Date.now() });
    return ent;
  }
  function fontsChanged() {
    S.media.forEach(m => { if (m.gen && (m.gen.type === 'text' || m.gen.type === 'textStudio')) regenMedia(m); });
    if (S.proj) { renderInspector(); renderMediaList(); requestRender(); }
  }
  async function uploadFonts(files) {
    const added = [], bad = [];
    for (const f of Array.from(files || [])) {
      try { added.push(await installFont(await f.arrayBuffer(), f.name, true)); } catch (e) { bad.push(f.name); }
    }
    if (added.length) { fontsChanged(); toast(added.length === 1 ? `Font added: ${added[0].family}` : `${added.length} fonts added: ${added.map(f => f.family).join(', ')}`); }
    if (bad.length) toast(`Not a font file (TTF, OTF, WOFF, WOFF2): ${bad.join(', ')}`, 'warn');
    return added;
  }
  async function removeFont(fam) {
    const i = UFONTS.findIndex(f => f.family === fam); if (i < 0) return;
    try { document.fonts.delete(UFONTS[i].face); } catch (e) { }
    UFONTS.splice(i, 1); await FDB.del(fam); fontsChanged(); toast(`Removed font "${fam}" from this browser`);
  }
  async function loadSavedFonts() {
    const recs = await FDB.all(); let n = 0;
    for (const r of recs || []) { try { if (!UFONTS.some(f => f.family === r.family)) { const face = new FontFace(r.family, r.buf); await face.load(); document.fonts.add(face); UFONTS.push({ family: r.family, file: r.file, size: r.buf.byteLength, buf: r.buf, face }); n++; } } catch (e) { } }
    UFONTS.sort((a, b) => a.family.localeCompare(b.family));
    if (n) fontsChanged();
  }
  /** pick font files. Desktop: filtered to fonts; phones: no filter (pickers grey out font files they don't recognise) */
  let fontPickCb = null;
  function openFontPicker(cb) {
    const fi = $('#file-font'); fontPickCb = cb || null;
    const touch = document.documentElement.dataset.ui === 'mobile' || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    if (touch) fi.removeAttribute('accept'); else fi.setAttribute('accept', '.ttf,.otf,.woff,.woff2,.ttc,font/*');
    fi.value = ''; fi.click();
  }
  function fontOptions(builtIn) { return builtIn.map((l, i) => ({ v: i, l })).concat(UFONTS.map(f => ({ v: f.family, l: '⬆ ' + f.family }))); }
  const fontB64 = buf => { const u = new Uint8Array(buf); let s2 = ''; for (let i = 0; i < u.length; i += 0x8000) s2 += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s2); };
  const b64Buf = str => { const bin = atob(str), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
  function usedUploadedFonts() { const used = new Set(); S.media.forEach(m => { if (m.gen && typeof m.gen.p.font === 'string') used.add(m.gen.p.font); }); return UFONTS.filter(f => used.has(f.family)); }

  const GP = {
    R: (key, label, min, max, step, def, unit) => ({ type: 'range', key, label, min, max, step, def, unit }),
    C: (key, label, def) => ({ type: 'color', key, label, def }),
    B: (key, label, def) => ({ type: 'bool', key, label, def: !!def }),
    T: (key, label, def) => ({ type: 'text', key, label, def }),
    S: (key, label, options, def) => ({ type: 'select', key, label, options, def: def || 0 })
  };
  const TG = (label, ps) => ps.map(q => (q.group = label, q));
  const GenMediaImages = new Map(); // url -> HTMLImageElement (session-persisted generator images)
  function getGenImage(url) {
    if (!url) return null;
    const img = GenMediaImages.get(url);
    return img && img.complete && img.naturalWidth ? img : null;
  }
  const DEFAULT_TESTCARD = 'media/firstchannel-testcard-1280x720.png'; // First Channel test card, pre-resized to 1280×720
  const testCardURL = () => window.BV_TESTCARD_DATA || DEFAULT_TESTCARD;
  function refreshTestCards(url) {
    S.media.filter(x => x.kind === 'gen-video' && x.gen && x.gen.type === 'testBroadcast' && (x.gen.p.mode | 0) === 1 && (x.gen.p.imgFile || testCardURL()) === url)
      .forEach(x => { x.__t = null; renderGenVideo(x, 0); });
    renderMediaList(); requestRender(); requestTimeline();
  }
  const loadImgEl = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
  const GEN_VIDEO = {
    solid: { name: 'Solid Color', params: [GP.C('color', 'Color', '#2a6df4')] },
    linear: { name: 'Linear Gradient', params: [GP.C('c1', 'Color 1', '#ff4e50'), GP.C('c2', 'Color 2', '#f9d423'), GP.R('angle', 'Angle', 0, 360, 1, 45, '°')] },
    radial: { name: 'Radial Gradient', params: [GP.C('c1', 'Inner', '#ffffff'), GP.C('c2', 'Outer', '#1a1a40'), GP.R('size', 'Size', 10, 200, 1, 80, '%')] },
    checker: { name: 'Checkerboard', params: [GP.C('c1', 'Color 1', '#f2f2f2'), GP.C('c2', 'Color 2', '#2b2b2b'), GP.R('size', 'Cell Size', 4, 400, 1, 80, 'px')] },
    bars: { name: 'Color Bars (Test Pattern)', params: [] },
    ebuBars: { name: 'EBU Color Bars (NTSC)', params: [GP.S('style', 'Style', ['Full Field (7 bars)', 'SMPTE Composite (PLUGE)'])] },
    testBroadcast: { name: 'Test Broadcast', params: [
      GP.S('mode', 'Mode', ['Classic Card', 'Test Card Image'], 1),
      { type: 'file', key: 'imgFile', label: 'Image (.jpg/.png/.webp)', itype: 'image' },
      GP.S('fit', 'Resize Mode (1280\u00d7720)', ['Stretch', 'Fit (letterbox)', 'Fill (crop)'])
    ] },
    shapes: { name: 'Shapes', params: [
      GP.S('shape', 'Shape', ['Circle', 'Square', 'Rounded Square', 'Arc', 'Ring', 'Triangle', 'Diamond', 'Hexagon', 'Heart', 'Star (5-point)', 'Star Burst (8-point)', 'Sparkle (Gemini)', 'Water Drop', 'Keyboard Key', 'Toast Notification', 'Window Pop-up', 'Windows 10 Logo']),
      GP.R('size', 'Size', 5, 100, 1, 60, '%'),
      GP.C('color', 'Color', '#2a6df4'),
      GP.B('transparent', 'Transparent Background', true),
      GP.C('bg', 'Background', '#000000')
    ] },
    textStudio: { name: 'Text Studio', anim: true, params: [
      GP.T('text', 'Text', 'Your Text'),
      GP.S('font', 'Font', () => fontOptions(window.BananaTextStudio ? window.BananaTextStudio.FONTS.slice(0, 22) : ['Arial'])),
      { type: 'fontupload', key: 'fontUpload', label: 'Your fonts' },
      GP.R('size', 'Size', 1, 76, 0.5, 12, 'px'),
      GP.S('weight', 'Weight', ['Normal', 'Bold']),
      GP.B('italic', 'Italic', false),
      GP.R('ls', 'Letter Spacing', -10, 100, 1, 0, 'px'),
      GP.C('color', 'Fill Color', '#ffffff'),
      ...TG('Border', [GP.R('borderW', 'Border Width', 0, 40, 0.5, 0, 'px'), GP.C('borderColor', 'Border Color', '#000000')]),
      ...TG('Shadow', [GP.R('shBlur', 'Shadow Blur', 0, 100, 1, 0, 'px'), GP.R('shX', 'Shadow Offset X', -200, 200, 1, 0, 'px'), GP.R('shY', 'Shadow Offset Y', -200, 200, 1, 0, 'px'), GP.C('shColor', 'Shadow Color', '#000000')]),
      ...TG('Placement', [GP.R('posX', 'Position X', 0, 100, 0.5, 50, '%'), GP.R('posY', 'Position Y', 0, 100, 0.5, 50, '%'), GP.R('rot', 'Rotate', -180, 180, 0.5, 0, '\u00b0'), GP.R('skX', 'Skew X', -60, 60, 0.5, 0, '\u00b0'), GP.R('skY', 'Skew Y', -60, 60, 0.5, 0, '\u00b0')]),
      ...TG('Animation', [GP.S('animIn', 'Animation', () => (window.BananaTextStudio ? window.BananaTextStudio.animNames() : ['Fade'])), GP.S('animOut', 'Exit Animation', () => ['None'].concat(window.BananaTextStudio ? window.BananaTextStudio.animNames() : [])), GP.R('animDur', 'Anim Duration', 0.2, 10, 0.1, 1, 's')]),
      ...TG('Deform', [GP.S('deform', 'Deform', ['None', 'Wave', 'Arc Up', 'Arc Down', 'Arc Circle', 'Squeeze', 'Stretch', 'Flag', 'Diagonal Rise'])])
    ] },
    grid: { name: 'Grid', params: [GP.C('bg', 'Background', '#000000'), GP.C('line', 'Lines', '#00ff88'), GP.R('size', 'Spacing', 8, 400, 1, 96, 'px'), GP.R('width', 'Line Width', 1, 20, 1, 2, 'px')] },
    noise: { name: 'Noise Texture', params: [GP.R('scale', 'Grain', 1, 64, 1, 3, 'px'), GP.B('color', 'Color Noise', false)] },
    leader: { name: 'Countdown Leader', anim: true, params: [GP.R('from', 'Count From', 1, 20, 1, 5), GP.S('style', 'Style', ['Classic Film', 'Modern Flat', 'Neon']), GP.C('tint', 'Accent Color', '#ffcc33'), GP.B('beepFrame', 'Blank frame at end', true)] },
    timer: { name: 'Timer / Counter', anim: true, params: [GP.S('mode', 'Mode', ['Count Up', 'Count Down']), GP.R('start', 'Start Time', 0, 3600, 1, 0, 's'), GP.S('format', 'Format', ['HH:MM:SS', 'MM:SS', 'MM:SS.ff (frames)', 'Seconds.tenths']), GP.R('size', 'Font Size', 12, 600, 1, 140, 'px'), GP.C('color', 'Text Color', '#ffffff'), GP.C('outline', 'Outline', '#000000'), GP.R('outlineW', 'Outline Width', 0, 30, 1, 6, 'px'), GP.S('pos', 'Position', ['Center', 'Top Left', 'Top Right', 'Bottom Left', 'Bottom Right']), GP.B('transparent', 'Transparent Background', true), GP.C('bg', 'Background', '#000000')] },
    starfield: { name: 'Starfield', anim: true, params: [GP.S('mode', 'Motion', ['Warp (fly through)', 'Drift', 'Twinkle']), GP.R('count', 'Stars', 50, 3000, 10, 700), GP.R('speed', 'Speed', 0, 10, 0.05, 1.5), GP.R('size', 'Star Size', 0.5, 8, 0.1, 2, 'px'), GP.C('color', 'Star Color', '#ffffff'), GP.C('bg', 'Space Color', '#02030a'), GP.B('transparent', 'Transparent Background', false)] },
    plasma: { name: 'Plasma (Animated Background)', anim: true, params: [GP.C('c1', 'Color 1', '#ff2e88'), GP.C('c2', 'Color 2', '#2e7bff'), GP.C('c3', 'Color 3', '#ffd23f'), GP.R('scale', 'Scale', 0.2, 6, 0.05, 1.5), GP.R('speed', 'Speed', 0, 6, 0.05, 1), GP.R('quality', 'Detail', 2, 16, 1, 6, '÷')] },
    spectrum: { name: 'Audio Spectrum', anim: true, params: [GP.R('bands', 'Bands', 8, 128, 1, 48), GP.R('sensitivity', 'Sensitivity', 0.1, 30, 0.1, 8), GP.R('floor', 'Noise Floor', 0, 0.95, 0.01, 0.025), GP.R('smoothing', 'Smoothing', 0, 0.95, 0.01, 0.42), GP.R('minFreq', 'Low Frequency', 20, 500, 1, 40, 'Hz'), GP.R('maxFreq', 'High Frequency', 1000, 20000, 10, 12000, 'Hz'), GP.R('height', 'Height', 10, 100, 1, 78, '%'), GP.R('gap', 'Bar Gap', 0, 20, 0.5, 4, 'px'), GP.S('mode', 'Display', ['Bars', 'Mirrored', 'Waveform']), GP.C('low', 'Low Color', '#42d7ff'), GP.C('high', 'High Color', '#ff4f9a'), GP.C('background', 'Background', '#070a16'), GP.B('transparent', 'Transparent Background', true)] },
    text: { name: 'Text / Title', params: [GP.T('text', 'Text', 'BananaV'), GP.R('size', 'Font Size', 8, 600, 1, 150, 'px'), GP.C('color', 'Text Color', '#ffffff'), GP.S('font', 'Font', () => fontOptions(['Sans-serif', 'Serif', 'Monospace', 'Impact', 'Cursive'])), { type: 'fontupload', key: 'fontUpload', label: 'Your fonts' }, GP.B('bold', 'Bold', true), GP.C('outline', 'Outline', '#000000'), GP.R('outlineW', 'Outline Width', 0, 40, 1, 6, 'px'), GP.B('shadow', 'Drop Shadow', true), GP.S('align', 'Align', ['Center', 'Left', 'Right']), GP.S('valign', 'Vertical', ['Middle', 'Top', 'Bottom']), GP.B('transparent', 'Transparent Background', true), GP.C('bg', 'Background', '#000000')] }
  };
  const TONE_P = () => [GP.R('freq', 'Frequency', 20, 20000, 1, 440, 'Hz'), GP.R('amp', 'Level', -60, 0, 0.1, -12, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 10, 's')];
  const GEN_AUDIO = {
    sine: { name: 'Sine Tone', params: TONE_P() },
    square: { name: 'Square Tone', params: TONE_P() },
    sawtooth: { name: 'Sawtooth Tone', params: TONE_P() },
    triangle: { name: 'Triangle Tone', params: TONE_P() },
    white: { name: 'White Noise', params: [GP.R('amp', 'Level', -60, 0, 0.1, -18, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 10, 's')] },
    pink: { name: 'Pink Noise', params: [GP.R('amp', 'Level', -60, 0, 0.1, -15, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 10, 's')] },
    brown: { name: 'Brown Noise', params: [GP.R('amp', 'Level', -60, 0, 0.1, -12, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 10, 's')] },
    sweep: { name: 'Frequency Sweep', params: [GP.R('f0', 'Start Freq', 20, 20000, 1, 20, 'Hz'), GP.R('f1', 'End Freq', 20, 20000, 1, 20000, 'Hz'), GP.B('log', 'Logarithmic', true), GP.R('amp', 'Level', -60, 0, 0.1, -12, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 10, 's')] },
    dtmf: { name: 'DTMF Tones', params: [GP.T('digits', 'Digits', '5551234'), GP.R('tone', 'Tone Length', 40, 1000, 10, 200, 'ms'), GP.R('gap', 'Gap', 20, 1000, 10, 100, 'ms'), GP.R('amp', 'Level', -60, 0, 0.1, -10, 'dB')] },
    binaural: { name: 'Binaural Beat', params: [GP.R('base', 'Carrier', 40, 1000, 1, 200, 'Hz'), GP.R('beat', 'Beat', 0.5, 40, 0.1, 10, 'Hz'), GP.R('amp', 'Level', -60, 0, 0.1, -14, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 30, 's')] },
    click: { name: 'Click Track (Metronome)', params: [GP.R('bpm', 'Tempo', 30, 300, 1, 120, 'BPM'), GP.R('beats', 'Beats per Bar', 1, 12, 1, 4), GP.R('amp', 'Level', -60, 0, 0.1, -6, 'dB'), GP.R('dur', 'Length', 0.5, 600, 0.5, 16, 's')] },
    chord: { name: 'Chord Tone', params: [GP.S('root', 'Root Note', ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']), GP.R('octave', 'Octave', 1, 7, 1, 4), GP.S('type', 'Chord', ['Major', 'Minor', 'Dominant 7', 'Major 7', 'Minor 7', 'Sus4', 'Power (5th)', 'Diminished', 'Augmented']), GP.S('wave', 'Waveform', ['Sine', 'Triangle', 'Sawtooth', 'Square']), GP.R('strum', 'Strum', 0, 300, 1, 0, 'ms'), GP.R('amp', 'Level', -60, 0, 0.1, -12, 'dB'), GP.R('dur', 'Length', 0.1, 600, 0.1, 6, 's')] },
    ocean: { name: 'Ocean Waves', params: [GP.R('period', 'Wave Period', 3, 20, 0.1, 8, 's'), GP.R('intensity', 'Intensity', 0, 100, 1, 70, '%'), GP.R('bright', 'Brightness', 0, 100, 1, 50, '%'), GP.R('amp', 'Level', -60, 0, 0.1, -10, 'dB'), GP.R('dur', 'Length', 1, 600, 0.5, 30, 's')] },
    silence: { name: 'Silence', params: [GP.R('dur', 'Length', 0.1, 600, 0.1, 5, 's')] }
  };
  const genDefaults = defs => { const p = {}; defs.params.forEach(q => { p[q.key] = q.def; }); return p; };

  function rngSeed(seed) { let st = seed >>> 0 || 1; return () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; }; }
  function hexRGB(hx) { const n = parseInt(String(hx).replace('#', ''), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function audioSpectrumAt(time, params, owner) {
    const n = 1024, bands = Math.max(8, Math.min(128, Math.round(params.bands || 48))), sr = S.proj.sampleRate || 48000;
    const samples = owner.__specSamples || (owner.__specSamples = new Float32Array(n)); samples.fill(0);
    const span = n / sr, start = time - span * 0.5, active = [], anySolo = S.tracks.some(tr => tr.solo && !tr.mute);
    S.tracks.forEach(tr => {
      if (tr.mute || (anySolo && !tr.solo)) return;
      tr.clips.forEach(c => {
        if (time + span * 0.5 < c.start || time - span * 0.5 > c.start + c.dur) return;
        const media = mediaById(c.mediaId), buf = media && media.audioBuffer;
        if (buf && buf.length) active.push({ track: tr, clip: c, buffer: buf, left: buf.getChannelData(0), right: buf.numberOfChannels > 1 ? buf.getChannelData(1) : null });
      });
    });
    if (active.length) for (let i = 0; i < n; i++) {
      const at = start + i / sr;
      for (const src of active) {
        const c = src.clip; if (at < c.start || at >= c.start + c.dur) continue;
        const local = c.in + (at - c.start) * (c.speed || 1), ix = Math.floor(local * src.buffer.sampleRate);
        if (ix < 0 || ix >= src.buffer.length) continue;
        const f = fadeFactor(c, at - c.start), level = (src.track.level == null ? 1 : src.track.level) * (c.type === 'audio' ? (c.volume == null ? 1 : c.volume) : 1) * f;
        samples[i] += (src.left[ix] + (src.right ? src.right[ix] : src.left[ix])) * 0.5 * level;
      }
    }
    const target = owner.__specValues || (owner.__specValues = new Float32Array(bands));
    if (target.length !== bands) owner.__specValues = new Float32Array(bands);
    const values = owner.__specValues, low = Math.max(20, params.minFreq || 40), high = Math.max(low + 1, Math.min(sr * 0.48, params.maxFreq || 12000)), floor = clamp(params.floor || 0, 0, 0.99);
    for (let b = 0; b < bands; b++) {
      const freq = low * Math.pow(high / low, (b + 0.5) / bands), coeff = 2 * Math.cos(2 * Math.PI * freq / sr);
      let q1 = 0, q2 = 0;
      for (let i = 0; i < n; i++) { const q0 = samples[i] + coeff * q1 - q2; q2 = q1; q1 = q0; }
      const power = Math.max(0, q1 * q1 + q2 * q2 - coeff * q1 * q2), raw = clamp(Math.sqrt(power) * 2 / n * params.sensitivity, 0, 1);
      const level = raw <= floor ? 0 : (raw - floor) / (1 - floor);
      values[b] = level;
    }
    const prev = owner.__specSmooth || (owner.__specSmooth = new Float32Array(bands));
    if (prev.length !== bands) owner.__specSmooth = new Float32Array(bands);
    const smooth = owner.__specSmooth, dt = owner.__specTime == null ? 1 : time - owner.__specTime;
    const k = dt < 0 || dt > 0.5 ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 120) / (0.012 + params.smoothing * 0.32));
    for (let b = 0; b < bands; b++) smooth[b] += (values[b] - smooth[b]) * k;
    owner.__specTime = time;
    return smooth;
  }
  function spectrumColor(a, b, t) { return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')'; }
  function renderGenVideo(m, t, timelineTime) {
    t = Math.max(0, t || 0);
    const W = S.proj.width, H = S.proj.height, p = m.gen.p, sc = W / 1920;
    const c = m.canvas || document.createElement('canvas'); if (c.width !== W) c.width = W; if (c.height !== H) c.height = H;
    const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.shadowColor = 'transparent'; g.globalAlpha = 1;
    switch (m.gen.type) {
      case 'leader': {
        const n = p.from - Math.floor(t), frac = t - Math.floor(t), cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.36;
        if (n < 1) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); if (!p.beepFrame) { g.fillStyle = '#fff'; g.font = `700 ${R * 0.3}px Segoe UI, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('●', cx, cy); } break; }
        const st = p.style | 0;
        const bg = st === 0 ? ['#8a8a8a', '#5c5c5c'] : st === 1 ? ['#1d2230', '#11141c'] : ['#05060d', '#05060d'];
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) / 2); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H);
        // sweep wedge
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, Math.hypot(W, H), -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); g.closePath();
        g.fillStyle = st === 0 ? 'rgba(40,40,40,.55)' : st === 1 ? 'rgba(255,255,255,.07)' : p.tint + '33'; g.fill();
        const line = st === 0 ? '#e8e8e8' : st === 1 ? '#c9d2e6' : p.tint;
        g.strokeStyle = line; g.lineWidth = Math.max(2, 5 * sc);
        if (st === 2) { g.shadowColor = p.tint; g.shadowBlur = 25 * sc; }
        g.beginPath(); g.moveTo(0, cy); g.lineTo(W, cy); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke();
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(cx, cy, R * 0.82, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = p.tint; g.lineWidth = Math.max(3, 9 * sc); g.beginPath(); g.arc(cx, cy, R * 1.08, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); g.stroke();
        g.shadowColor = 'transparent';
        g.fillStyle = st === 0 ? '#111' : '#ffffff'; g.font = `700 ${R * 1.25}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (st === 2) { g.shadowColor = p.tint; g.shadowBlur = 40 * sc; g.fillStyle = p.tint; }
        g.fillText(String(n), cx, cy + R * 0.05);
        g.shadowColor = 'transparent';
        if (st === 0) { // film grain specks
          const r = rngSeed(Math.floor(t * 24) + 7); g.fillStyle = 'rgba(0,0,0,.5)';
          for (let i = 0; i < 40; i++) g.fillRect(r() * W, r() * H, (1 + r() * 3) * sc, (1 + r() * 3) * sc);
        }
        break;
      }
      case 'timer': {
        if (!p.transparent) { g.fillStyle = p.bg; g.fillRect(0, 0, W, H); }
        const v = p.mode === 1 ? Math.max(0, p.start - t) : p.start + t, f = fps();
        const hh = Math.floor(v / 3600), mm = Math.floor(v / 60) % 60, ss = Math.floor(v) % 60;
        const txt = [`${p2(hh)}:${p2(mm)}:${p2(ss)}`, `${p2(Math.floor(v / 60))}:${p2(ss)}`, `${p2(Math.floor(v / 60))}:${p2(ss)}.${p2(Math.min(Math.round(f) - 1, Math.floor((v - Math.floor(v)) * f)))}`, v.toFixed(1)][p.format | 0];
        const size = p.size * sc; g.font = `700 ${size}px "Consolas","DejaVu Sans Mono","Menlo",monospace`; g.textBaseline = 'middle';
        const pos = p.pos | 0, mx = W * 0.05, my = H * 0.08;
        g.textAlign = pos === 0 ? 'center' : (pos === 1 || pos === 3) ? 'left' : 'right';
        const x = pos === 0 ? W / 2 : (pos === 1 || pos === 3) ? mx : W - mx, y = pos === 0 ? H / 2 : pos <= 2 ? my + size / 2 : H - my - size / 2;
        if (p.outlineW > 0) { g.lineJoin = 'round'; g.strokeStyle = p.outline; g.lineWidth = p.outlineW * sc * 2; g.strokeText(txt, x, y); }
        g.fillStyle = p.color; g.fillText(txt, x, y);
        break;
      }
      case 'starfield': {
        if (!p.transparent) { g.fillStyle = p.bg; g.fillRect(0, 0, W, H); }
        const r = rngSeed(4242), n = Math.round(p.count), cx = W / 2, cy = H / 2, col = hexRGB(p.color), mode = p.mode | 0;
        for (let i = 0; i < n; i++) {
          const x0 = r() * 2 - 1, y0 = r() * 2 - 1, z0 = r(), tw = r() * 6.28;
          let x, y, sz, a;
          if (mode === 0) {
            const z = 1 - ((z0 + t * p.speed * 0.12) % 1);  // 1 = far, 0 = near
            const zz = Math.max(z, 0.02);
            x = cx + x0 * W * 0.5 / zz * 0.35; y = cy + y0 * H * 0.5 / zz * 0.35;
            sz = p.size * sc * (1.4 - z) * 1.6; a = Math.min(1, (1 - z) * 1.6);
            if (p.speed > 0.2 && z < 0.9) { const z2 = Math.min(1, zz + 0.02 * p.speed); const px = cx + x0 * W * 0.5 / z2 * 0.35, py = cy + y0 * H * 0.5 / z2 * 0.35; g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${a * 0.6})`; g.lineWidth = Math.max(0.5, sz * 0.6); g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); }
          } else if (mode === 1) {
            const depth = 0.25 + z0 * 0.75; x = ((x0 * 0.5 + 0.5 + t * p.speed * 0.03 * depth) % 1) * W; y = (y0 * 0.5 + 0.5) * H; sz = p.size * sc * depth; a = 0.3 + depth * 0.7;
          } else {
            x = (x0 * 0.5 + 0.5) * W; y = (y0 * 0.5 + 0.5) * H; sz = p.size * sc * (0.4 + z0); a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (1 + p.speed * 2) * (0.5 + z0) + tw));
          }
          if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue;
          g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${clamp(a, 0, 1)})`; g.beginPath(); g.arc(x, y, Math.max(0.4, sz / 2), 0, Math.PI * 2); g.fill();
        }
        break;
      }
      case 'plasma': {
        const d = Math.max(2, Math.round(p.quality)), w = Math.ceil(W / d), hh2 = Math.ceil(H / d);
        const tmp = m.__tmp && m.__tmp.width === w && m.__tmp.height === hh2 ? m.__tmp : (m.__tmp = Object.assign(document.createElement('canvas'), { width: w, height: hh2 }));
        const tg = tmp.getContext('2d'), id = tg.createImageData(w, hh2), D = id.data;
        const A = hexRGB(p.c1), B = hexRGB(p.c2), C3 = hexRGB(p.c3), k = p.scale * 6 / w, tt = t * p.speed;
        for (let yy = 0; yy < hh2; yy++) for (let xx = 0; xx < w; xx++) {
          const X = (xx - w / 2) * k, Y = (yy - hh2 / 2) * k;
          let v = Math.sin(X + tt) + Math.sin(Y * 0.8 - tt * 1.3) + Math.sin((X + Y) * 0.6 + tt * 0.7) + Math.sin(Math.sqrt(X * X + Y * Y) * 1.2 - tt * 1.1);
          v = v * 0.125 + 0.5; // 0..1
          const u = (v * 3) % 3, i0 = Math.floor(u), f2 = u - i0, sm = f2 * f2 * (3 - 2 * f2);
          const P0 = i0 === 0 ? A : i0 === 1 ? B : C3, P1 = i0 === 0 ? B : i0 === 1 ? C3 : A, o = (yy * w + xx) * 4;
          D[o] = P0[0] + (P1[0] - P0[0]) * sm; D[o + 1] = P0[1] + (P1[1] - P0[1]) * sm; D[o + 2] = P0[2] + (P1[2] - P0[2]) * sm; D[o + 3] = 255;
        }
        tg.putImageData(id, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(tmp, 0, 0, W, H);
        break;
      }
      case 'solid': g.fillStyle = p.color; g.fillRect(0, 0, W, H); break;
      case 'linear': {
        const a = p.angle * Math.PI / 180, r = Math.hypot(W, H) / 2, cx = W / 2, cy = H / 2;
        const gr = g.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        gr.addColorStop(0, p.c1); gr.addColorStop(1, p.c2); g.fillStyle = gr; g.fillRect(0, 0, W, H); break;
      }
      case 'radial': {
        const gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2 * p.size / 100);
        gr.addColorStop(0, p.c1); gr.addColorStop(1, p.c2); g.fillStyle = gr; g.fillRect(0, 0, W, H); break;
      }
      case 'checker': {
        const s = Math.max(2, p.size * W / 1920);
        for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) { g.fillStyle = ((Math.floor(x / s) + Math.floor(y / s)) % 2) ? p.c2 : p.c1; g.fillRect(x, y, s + 1, s + 1); }
        break;
      }
      case 'bars': {
        const cols = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
        const bw = W / 7;
        cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * bw, 0, bw + 1, H * 0.67); });
        const cols2 = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
        cols2.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * bw, H * 0.67, bw + 1, H * 0.08); });
        const cols3 = ['#00214c', '#ffffff', '#32006a', '#131313', '#090909', '#131313', '#1d1d1d', '#131313'];
        const w3 = [1.25, 1.25, 1.25, 1.25, 1 / 3, 1 / 3, 1 / 3, 1].map(v => v * bw);
        let x = 0; cols3.forEach((col, i) => { g.fillStyle = col; g.fillRect(x, H * 0.75, w3[i] + 1, H * 0.25); x += w3[i]; });
        break;
      }
      case 'ebuBars': {
        const cols = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
        if ((p.style | 0) === 0) { // Full Field: 7 equal vertical bars, full height
          const bw = W / 7;
          cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(Math.round(i * bw), 0, Math.ceil(bw) + 1, H); });
        } else { // SMPTE composite: bars 67%, reverse strip 8%, PLUGE strip 25%
          const bw = W / 7;
          cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(Math.round(i * bw), 0, Math.ceil(bw) + 1, H * 0.67); });
          const cols2 = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
          cols2.forEach((col, i) => { g.fillStyle = col; g.fillRect(Math.round(i * bw), Math.round(H * 0.67), Math.ceil(bw) + 1, Math.round(H * 0.08)); });
          const cols3 = ['#00214c', '#ffffff', '#32006a', '#131313', '#090909', '#131313', '#1d1d1d', '#131313'];
          const w3 = [1.25, 1.25, 1.25, 1.25, 1 / 3, 1 / 3, 1 / 3, 1].map(v => v * bw);
          let x = 0; cols3.forEach((col, i) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(H * 0.75), Math.ceil(w3[i]) + 1, Math.ceil(H * 0.25)); x += w3[i]; });
        }
        break;
      }
      case 'testBroadcast': {
        if ((p.mode | 0) === 1) { // Custom Image mode
          const iurl = p.imgFile || testCardURL();
          let img = GenMediaImages.get(iurl);
          if (!img) {
            img = new Image();
            // Test Broadcast is a still generator (rendered once), so redraw every card that uses this image once it
            // arrives; before, the Classic Card fallback stayed on screen until a setting was changed
            img.onload = () => refreshTestCards(iurl); // (helper lives outside: this block shadows S with a scale fn)
            img.onerror = () => { toast('Could not load test card image'); };
            img.src = iurl;
            GenMediaImages.set(iurl, img);
          }
          if (img.complete && img.naturalWidth) {
            g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
            const iw = img.naturalWidth, ih = img.naturalHeight, ar = iw / ih, far = W / H;
            if ((p.fit | 0) === 0) g.drawImage(img, 0, 0, W, H); // Stretch
            else if ((p.fit | 0) === 1) { const k = Math.min(W / iw, H / ih), dw = iw * k, dh = ih * k; g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh); }
            else { const k = Math.max(W / iw, H / ih), dw = iw * k, dh = ih * k; g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh); }
            break;
          }
        }
        // PM5544-style test card, designed on a 1000x750 canvas, pillarboxed into W x H
        const s = H / 750, ox = (W - 1000 * s) / 2;
        const X = (v) => ox + v * s, Y = (v) => v * s, S = (v) => v * s;
        const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(X(x), Y(y), S(w) + 1, S(h) + 1); };
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        rect(0, 0, 1000, 750, '#b4b4b4');
        // grid lines
        g.strokeStyle = '#909090'; g.lineWidth = Math.max(1, S(1.2));
        g.beginPath();
        for (let x = 40; x <= 960; x += 40) { g.moveTo(X(x), Y(30)); g.lineTo(X(x), Y(720)); }
        for (let y = 70; y <= 710; y += 40) { g.moveTo(X(40), Y(y)); g.lineTo(X(960), Y(y)); }
        g.stroke();
        // checker strips top / bottom
        for (let i = 0; i < 40; i++) { rect(i * 25, 0, 25, 30, i % 2 ? '#000' : '#e8e8e8'); rect(i * 25, 720, 25, 30, i % 2 ? '#e8e8e8' : '#000'); }
        // central circle
        g.fillStyle = '#b4b4b4'; g.beginPath(); g.arc(X(500), Y(375), S(298), 0, 6.2832); g.fill();
        g.strokeStyle = '#7a7a7a'; g.beginPath(); g.arc(X(500), Y(375), S(298), 0, 6.2832); g.stroke();
        // top center block grid
        for (let r = 0; r < 2; r++) for (let c2 = 0; c2 < 5; c2++) rect(375 + c2 * 52, 62 + r * 30, 46, 26, (r + c2) % 2 ? '#a2a2a2' : '#c6c6c6');
        const barCols = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
        // color bars row 1 (75%)
        barCols.forEach((col, i) => rect(150 + i * 100, 178, 100, 70, col));
        rect(40, 178, 110, 70, '#b4b4b4'); rect(850, 178, 110, 70, '#b4b4b4');
        // grayscale staircase
        for (let i = 0; i < 10; i++) rect(60 + i * 88, 252, 88, 42, `rgb(${Math.round(i * 28.3)},${Math.round(i * 28.3)},${Math.round(i * 28.3)})`);
        // thin color tick strip
        const ticks = ['#c0c000', '#c000c0', '#00c0c0', '#00c000', '#c00000', '#0000c0', '#c0c0c0', '#00c000', '#c000c0', '#c0c000', '#0000c0', '#00c0c0'];
        for (let i = 0; i < 26; i++) rect(200 + i * 24, 300, 24, 26, ticks[i % 12]);
        // black test rectangles with white diagonals
        rect(230, 338, 170, 72, '#0a0a0a'); rect(600, 338, 210, 72, '#0a0a0a');
        g.strokeStyle = '#e8e8e8'; g.lineWidth = Math.max(1, S(1.5));
        g.beginPath(); g.moveTo(X(240), Y(405)); g.lineTo(X(392), Y(342)); g.moveTo(X(610), Y(342)); g.lineTo(X(800), Y(404)); g.stroke();
        // center crosshair squares
        rect(408, 340, 68, 68, '#8a8a8a'); rect(524, 340, 68, 68, '#8a8a8a');
        g.strokeStyle = '#3c3c3c'; g.beginPath(); g.moveTo(X(442), Y(348)); g.lineTo(X(442), Y(400)); g.moveTo(X(416), Y(374)); g.lineTo(X(468), Y(374)); g.moveTo(X(558), Y(348)); g.lineTo(X(558), Y(400)); g.moveTo(X(532), Y(374)); g.lineTo(X(584), Y(374)); g.stroke();
        // green -> magenta gradient bar
        const gr = g.createLinearGradient(X(200), 0, X(810), 0); gr.addColorStop(0, '#00d800'); gr.addColorStop(0.55, '#808040'); gr.addColorStop(1, '#d800d8');
        g.fillStyle = gr; g.beginPath(); g.moveTo(X(205), Y(415)); g.lineTo(X(805), Y(415)); g.lineTo(X(800), Y(455)); g.lineTo(X(210), Y(455)); g.closePath(); g.fill();
        // frequency gratings + numbers row
        const nums = ['2', '3', '4', '5', '4', '3', '2'];
        rect(40, 458, 920, 34, '#a8a8a8');
        g.fillStyle = '#3a3a3a'; g.font = `700 ${S(26)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const nx = [70, 218, 330, 458, 585, 712, 930];
        nums.forEach((n, i) => g.fillText(n, X(nx[i]), Y(476)));
        for (let i = 0; i < 46; i++) { const gx = 105 + i * 18; rect(gx, 460, 5, 30, i % 2 ? '#5c5c5c' : '#c8c8c8'); }
        // color bars row 2 (100%)
        const bars2 = ['#d0d000', '#00d0d0', '#00d000', '#d000d0', '#d00000', '#0000d0'];
        bars2.forEach((col, i) => rect(160 + i * 115, 496, 115, 68, col));
        rect(40, 496, 120, 68, '#b4b4b4'); rect(845, 496, 115, 68, '#b4b4b4');
        // small checker row
        for (let i = 0; i < 12; i++) rect(290 + i * 37, 585, 34, 28, i % 2 ? '#000' : '#e0e0e0');
        // corner castles on side edges
        [[0, 60], [0, 620], [960, 60], [960, 620]].forEach(([cx, cy], k) => { for (let i = 0; i < 3; i++) rect(cx, cy + i * 40, 40, 40, (i + k) % 2 ? '#e8e8e8' : '#000'); });
        // corner resolution circles
        [[150, 95, '3', '4'], [850, 95, '3', '4'], [150, 655, '4', '3'], [850, 655, '4', '3']].forEach(([cx, cy, t1, t2]) => {
          g.fillStyle = '#b4b4b4'; g.beginPath(); g.arc(X(cx), Y(cy), S(72), 0, 6.2832); g.fill();
          g.strokeStyle = '#6c6c6c'; g.lineWidth = Math.max(1, S(2)); g.beginPath(); g.arc(X(cx), Y(cy), S(72), 0, 6.2832); g.stroke();
          for (let r2 = 0; r2 < 2; r2++) for (let i = 0; i < 14; i++) rect(cx - 48 + i * 7, cy - 34 + r2 * 36, 3.5, 26, '#3c3c3c');
          g.fillStyle = '#2c2c2c'; g.font = `700 ${S(24)}px Arial, sans-serif`;
          g.fillText(t1, X(cx - 58), Y(cy - 18)); g.fillText(t2, X(cx - 58), Y(cy + 18));
        });
        break;
      }
      case 'textStudio': {
        const TS = window.BananaTextStudio;
        if (TS) { g.save(); TS.draw(g, p, t, W, H, m.__clipLen != null ? m.__clipLen : undefined); g.restore(); }
        break;
      }
      case 'shapes': {
        if (!p.transparent) { g.fillStyle = p.bg; g.fillRect(0, 0, W, H); }
        const cx = W / 2, cy = H / 2, R = Math.min(W, H) * (p.size / 100) / 2;
        const rr = (x, y, w2, h2, r2) => { g.beginPath(); g.moveTo(x + r2, y); g.arcTo(x + w2, y, x + w2, y + h2, r2); g.arcTo(x + w2, y + h2, x, y + h2, r2); g.arcTo(x, y + h2, x, y, r2); g.arcTo(x, y, x + w2, y, r2); g.closePath(); };
        const poly = (pts) => { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); };
        const sh = p.shape | 0, col = p.color;
        g.fillStyle = col; g.strokeStyle = col;
        if (sh === 0) { g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.fill(); }
        else if (sh === 1) g.fillRect(cx - R, cy - R, R * 2, R * 2);
        else if (sh === 2) { rr(cx - R, cy - R, R * 2, R * 2, R * 0.22); g.fill(); }
        else if (sh === 3) { g.lineWidth = R * 0.35; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy + R * 0.4, R * 0.85, Math.PI, 0); g.stroke(); }
        else if (sh === 4) { g.lineWidth = R * 0.4; g.beginPath(); g.arc(cx, cy, R * 0.8, 0, 6.2832); g.stroke(); }
        else if (sh === 5) { poly([[cx, cy - R], [cx + R, cy + R], [cx - R, cy + R]]); g.fill(); }
        else if (sh === 6) { poly([[cx, cy - R], [cx + R * 0.5, cy], [cx, cy + R], [cx - R * 0.5, cy]]); g.fill(); }
        else if (sh === 7) { g.beginPath(); for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * Math.PI / 3; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * R, cy + Math.sin(a) * R); } g.closePath(); g.fill(); }
        else if (sh === 8) { g.beginPath(); g.moveTo(cx, cy + R); g.bezierCurveTo(cx - R * 1.3, cy - R * 0.3, cx - R * 0.55, cy - R * 1.1, cx, cy - R * 0.35); g.bezierCurveTo(cx + R * 0.55, cy - R * 1.1, cx + R * 1.3, cy - R * 0.3, cx, cy + R); g.fill(); }
        else if (sh === 9 || sh === 10) {
          const pts = sh === 9 ? 5 : 8, inner = sh === 9 ? 0.4 : 0.45;
          g.beginPath();
          for (let i = 0; i < pts * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / pts, rr2 = i % 2 ? R * inner : R; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); }
          g.closePath(); g.fill();
        }
        else if (sh === 11) { // Gemini sparkle
          const gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
          gr.addColorStop(0, '#1c64f2'); gr.addColorStop(0.55, '#7b5cf0'); gr.addColorStop(1, '#c58af9');
          g.fillStyle = gr; g.beginPath(); g.moveTo(cx, cy - R);
          g.quadraticCurveTo(cx + R * 0.18, cy - R * 0.18, cx + R, cy); g.quadraticCurveTo(cx + R * 0.18, cy + R * 0.18, cx, cy + R);
          g.quadraticCurveTo(cx - R * 0.18, cy + R * 0.18, cx - R, cy); g.quadraticCurveTo(cx - R * 0.18, cy - R * 0.18, cx, cy - R);
          g.fill();
        }
        else if (sh === 12) { // water drop
          g.beginPath(); g.moveTo(cx, cy - R);
          g.bezierCurveTo(cx + R * 0.9, cy + R * 0.15, cx + R * 0.62, cy + R, cx, cy + R);
          g.bezierCurveTo(cx - R * 0.62, cy + R, cx - R * 0.9, cy + R * 0.15, cx, cy - R);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(cx - R * 0.3, cy + R * 0.35, R * 0.16, R * 0.28, -0.5, 0, 6.2832); g.fill();
        }
        else if (sh === 13) { // keyboard key
          rr(cx - R, cy - R, R * 2, R * 2, R * 0.28); g.fill();
          g.fillStyle = 'rgba(255,255,255,.22)'; rr(cx - R * 0.82, cy - R * 0.9, R * 1.64, R * 0.7, R * 0.18); g.fill();
          g.fillStyle = col === '#ffffff' || col === '#fff' ? '#111' : '#fff';
          g.font = '700 ' + R + 'px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('A', cx, cy + R * 0.42);
        }
        else if (sh === 14) { // toast notification
          const w2 = R * 2.6, h2 = R * 0.9;
          g.fillStyle = '#1f2430'; rr(cx - w2 / 2, cy - h2 / 2, w2, h2, h2 * 0.25); g.fill();
          g.fillStyle = col; rr(cx - w2 / 2 + h2 * 0.18, cy - h2 * 0.28, h2 * 0.56, h2 * 0.56, h2 * 0.14); g.fill();
          g.fillStyle = 'rgba(255,255,255,.85)'; rr(cx - w2 / 2 + h2 * 0.95, cy - h2 * 0.26, w2 * 0.5, h2 * 0.16, h2 * 0.08); g.fill();
          g.fillStyle = 'rgba(255,255,255,.4)'; rr(cx - w2 / 2 + h2 * 0.95, cy + h2 * 0.02, w2 * 0.34, h2 * 0.14, h2 * 0.07); g.fill();
        }
        else if (sh === 15) { // window pop-up dialog
          const w2 = R * 2.4, h2 = R * 1.6;
          g.fillStyle = '#f2f3f5'; rr(cx - w2 / 2, cy - h2 / 2, w2, h2, R * 0.1); g.fill();
          g.fillStyle = '#ffffff'; g.strokeStyle = '#c9ccd4'; g.lineWidth = Math.max(1, R * 0.02);
          rr(cx - w2 / 2, cy - h2 / 2, w2, h2 * 0.28, R * 0.1); g.fill(); g.stroke();
          g.strokeStyle = '#5a5f6b'; g.lineWidth = Math.max(1.5, R * 0.05);
          const xb = cx + w2 / 2 - h2 * 0.34, yb = cy - h2 / 2 + h2 * 0.14;
          g.beginPath(); g.moveTo(xb, yb); g.lineTo(xb + h2 * 0.12, yb + h2 * 0.12); g.moveTo(xb + h2 * 0.12, yb); g.lineTo(xb, yb + h2 * 0.12); g.stroke();
          g.fillStyle = col; g.fillRect(cx - w2 / 2 + w2 * 0.08, cy - h2 * 0.05, w2 * 0.84, h2 * 0.12);
          g.fillStyle = col; g.globalAlpha = 0.55; g.fillRect(cx - w2 / 2 + w2 * 0.08, cy + h2 * 0.18, w2 * 0.6, h2 * 0.1); g.globalAlpha = 1;
          g.fillStyle = '#2a6df4'; rr(cx + w2 * 0.12, cy + h2 * 0.34, w2 * 0.26, h2 * 0.16, R * 0.05); g.fill();
          g.strokeStyle = '#b9bdc7'; rr(cx - w2 * 0.4, cy + h2 * 0.34, w2 * 0.26, h2 * 0.16, R * 0.05); g.stroke();
        }
        else if (sh === 16) { // Windows 10 logo
          const t = R * 0.16, gp = R * 0.07;
          const quad = (pts) => { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
          g.fillStyle = '#00adef';
          quad([[cx - R, cy - R], [cx - gp, cy - R + t], [cx - gp, cy - gp], [cx - R, cy - gp]]);
          quad([[cx - R, cy + gp], [cx - gp, cy + gp], [cx - gp, cy + R - t], [cx - R, cy + R]]);
          quad([[cx + gp, cy - R + t], [cx + R, cy - R + t * 2], [cx + R, cy - gp], [cx + gp, cy - gp]]);
          quad([[cx + gp, cy + gp], [cx + R, cy + gp], [cx + R, cy + R - t * 2], [cx + gp, cy + R - t]]);
        }
        break;
      }
      case 'grid': {
        g.fillStyle = p.bg; g.fillRect(0, 0, W, H); g.fillStyle = p.line;
        const s = Math.max(4, p.size * W / 1920), lw = Math.max(1, p.width * W / 1920);
        for (let x = (W / 2) % s; x < W; x += s) g.fillRect(x - lw / 2, 0, lw, H);
        for (let y = (H / 2) % s; y < H; y += s) g.fillRect(0, y - lw / 2, W, lw);
        break;
      }
      case 'noise': {
        const s = Math.max(1, Math.round(p.scale)), w = Math.ceil(W / s), hh = Math.ceil(H / s);
        const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = hh;
        const tg = tmp.getContext('2d'), id = tg.createImageData(w, hh);
        for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = p.color ? Math.random() * 255 : v; id.data[i + 1] = p.color ? Math.random() * 255 : v; id.data[i + 2] = p.color ? Math.random() * 255 : v; id.data[i + 3] = 255; }
        tg.putImageData(id, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(tmp, 0, 0, W, H); break;
      }
      case 'spectrum': {
        const values = audioSpectrumAt(timelineTime == null ? t : timelineTime, p, m), count = values.length, top = H * 0.08, bottom = H * 0.92, maxH = (bottom - top) * clamp(p.height / 100, 0.1, 1), gap = Math.min(W / count * 0.8, p.gap * sc);
        if (!p.transparent) { g.fillStyle = p.background; g.fillRect(0, 0, W, H); }
        const grad = g.createLinearGradient(0, bottom - maxH, 0, bottom); grad.addColorStop(0, p.high); grad.addColorStop(1, p.low); g.fillStyle = grad;
        if ((p.mode | 0) === 0) {
          const bw = W / count;
          for (let i = 0; i < count; i++) { const bh = Math.max(0, values[i]) * maxH; g.fillRect(i * bw + gap * 0.5, bottom - bh, Math.max(1, bw - gap), bh); }
        } else if ((p.mode | 0) === 1) {
          const bw = W / count, mid = H * 0.5, mh = Math.min(maxH, H * 0.42);
          for (let i = 0; i < count; i++) { const bh = values[i] * mh; g.fillRect(i * bw + gap * 0.5, mid - bh, Math.max(1, bw - gap), bh * 2); }
        } else {
          g.beginPath();
          for (let i = 0; i < count; i++) { const x = i / (count - 1) * W, y = bottom - values[i] * maxH; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.lineTo(W, bottom); g.lineTo(0, bottom); g.closePath(); g.globalAlpha = 0.22; g.fill(); g.globalAlpha = 1;
          g.beginPath(); for (let i = 0; i < count; i++) { const x = i / (count - 1) * W, y = bottom - values[i] * maxH; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.lineWidth = Math.max(2, 3 * sc); g.strokeStyle = grad; g.stroke();
        }
        break;
      }
      case 'text': {
        if (!p.transparent) { g.fillStyle = p.bg; g.fillRect(0, 0, W, H); }
        const fam = typeof p.font === 'string' ? `"${p.font}", Segoe UI, Arial, sans-serif` : ['Segoe UI, Roboto, Helvetica, Arial, sans-serif', 'Georgia, Times New Roman, serif', 'Consolas, Menlo, monospace', 'Impact, Haettenschweiler, Arial Black, sans-serif', 'Comic Sans MS, cursive'][p.font] || 'sans-serif';
        const size = p.size * W / 1920;
        g.font = `${p.bold ? '700' : '400'} ${size}px ${fam}`;
        g.textAlign = ['center', 'left', 'right'][p.align] || 'center';
        g.textBaseline = 'middle';
        const lines = String(p.text).split('\n'), lh = size * 1.18;
        const x = p.align === 1 ? W * 0.06 : p.align === 2 ? W * 0.94 : W / 2;
        const total = lh * lines.length;
        let y0 = p.valign === 1 ? H * 0.08 + lh / 2 : p.valign === 2 ? H * 0.92 - total + lh / 2 : H / 2 - total / 2 + lh / 2;
        lines.forEach((ln, i) => {
          const y = y0 + i * lh;
          if (p.shadow) { g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = size * 0.12; g.shadowOffsetX = g.shadowOffsetY = size * 0.04; }
          if (p.outlineW > 0) { g.lineJoin = 'round'; g.strokeStyle = p.outline; g.lineWidth = p.outlineW * W / 1920 * 2; g.strokeText(ln, x, y); }
          g.shadowColor = 'transparent'; g.fillStyle = p.color; g.fillText(ln, x, y);
        });
        break;
      }
    }
    c.__bvVer = (c.__bvVer || 0) + 1;
    m.canvas = c; m.width = W; m.height = H; m.duration = Infinity;
    m.defaultDur = m.gen.type === 'leader' ? p.from + (p.beepFrame ? 1 / fps() : 0) : m.gen.type === 'timer' && p.mode === 1 ? Math.max(1, p.start) : 5;
  }
  function renderGenAudio(m) {
    const p = m.gen.p, sr = 48000, type = m.gen.type;
    let dur = p.dur || 5;
    if (type === 'dtmf') dur = Math.max(0.1, String(p.digits).length * (p.tone + p.gap) / 1000);
    const len = Math.max(1, Math.round(dur * sr)), stereo = type === 'binaural' || type === 'ocean';
    const L = new Float32Array(len), R = stereo ? new Float32Array(len) : null;
    const A = Math.pow(10, (p.amp == null ? -12 : p.amp) / 20);
    const fade = i => Math.min(1, i / (sr * 0.005), (len - i) / (sr * 0.005));
    let ph = 0, b0 = 0, b1 = 0, b2 = 0, br = 0;
    // chord setup
    const CH = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 10], [0, 4, 7, 11], [0, 3, 7, 10], [0, 5, 7], [0, 7, 12], [0, 3, 6], [0, 4, 8]];
    const chordF = type === 'chord' ? CH[p.type | 0].map(s2 => 440 * Math.pow(2, ((p.root | 0) - 9 + ((p.octave | 0) - 4) * 12 + s2) / 12)) : [];
    const oscW = (w, x) => { const f = x % 1; return w === 1 ? 1 - 4 * Math.abs(f - 0.5) : w === 2 ? 2 * f - 1 : w === 3 ? (f < 0.5 ? 0.8 : -0.8) : Math.sin(2 * Math.PI * x); };
    // ocean setup: two decorrelated pink-noise beds with breaking-wave envelopes
    const oc = { s: [[0, 0, 0, 0], [0, 0, 0, 0]], r: rngSeed(99) };
    const waveEnv = (tt, off) => { const per = p.period || 8, u = ((tt + off) / per) % 1, k = Math.floor((tt + off) / per); const jit = 0.75 + 0.5 * (Math.sin(k * 12.9898) * 43758.5453 % 1 + 1) % 1; const rise = u < 0.35 ? Math.pow(u / 0.35, 2.2) : Math.exp(-(u - 0.35) * 4.2); return rise * jit; };
    for (let i = 0; i < len; i++) {
      const t = i / sr; let v = 0;
      switch (type) {
        case 'sine': v = Math.sin(2 * Math.PI * p.freq * t); break;
        case 'square': v = (Math.sin(2 * Math.PI * p.freq * t) >= 0 ? 1 : -1) * 0.8; break;
        case 'sawtooth': v = 2 * ((p.freq * t) % 1) - 1; break;
        case 'triangle': v = 1 - 4 * Math.abs(((p.freq * t + 0.25) % 1) - 0.5); break;
        case 'white': v = Math.random() * 2 - 1; break;
        case 'pink': { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913; v = (b0 + b1 + b2 + w * 0.1848) * 0.22; break; }
        case 'brown': { br = (br + 0.02 * (Math.random() * 2 - 1)) / 1.02; v = br * 3.5; break; }
        case 'sweep': { const u = t / dur; const f = p.log ? p.f0 * Math.pow(p.f1 / p.f0, u) : p.f0 + (p.f1 - p.f0) * u; ph += 2 * Math.PI * f / sr; v = Math.sin(ph); break; }
        case 'dtmf': {
          const per = (p.tone + p.gap) / 1000, idx = Math.floor(t / per), within = t - idx * per, ch = String(p.digits)[idx];
          const map = { '1': [697, 1209], '2': [697, 1336], '3': [697, 1477], 'A': [697, 1633], '4': [770, 1209], '5': [770, 1336], '6': [770, 1477], 'B': [770, 1633], '7': [852, 1209], '8': [852, 1336], '9': [852, 1477], 'C': [852, 1633], '*': [941, 1209], '0': [941, 1336], '#': [941, 1477], 'D': [941, 1633] };
          const fr = map[(ch || '').toUpperCase()];
          if (fr && within < p.tone / 1000) { const e = Math.min(1, within / 0.004, (p.tone / 1000 - within) / 0.004); v = (Math.sin(2 * Math.PI * fr[0] * t) + Math.sin(2 * Math.PI * fr[1] * t)) * 0.5 * e; }
          break;
        }
        case 'binaural': v = Math.sin(2 * Math.PI * (p.base - p.beat / 2) * t); R[i] = Math.sin(2 * Math.PI * (p.base + p.beat / 2) * t) * A * fade(i); break;
        case 'chord': {
          let acc = 0;
          chordF.forEach((f, ni) => { const t0 = ni * (p.strum || 0) / 1000; if (t >= t0) { const tl = t - t0, env = Math.min(1, tl / 0.01) * Math.min(1, (dur - t) / 0.08); acc += oscW(p.wave | 0, f * tl) * env; } });
          v = acc / Math.max(1, chordF.length) * 1.6; break;
        }
        case 'ocean': {
          const out = [0, 0];
          for (let chn = 0; chn < 2; chn++) {
            const st = oc.s[chn], w = oc.r() * 2 - 1;
            st[0] = 0.99765 * st[0] + w * 0.0990460; st[1] = 0.96300 * st[1] + w * 0.2965164; st[2] = 0.57000 * st[2] + w * 1.0526913;
            const pink = (st[0] + st[1] + st[2] + w * 0.1848) * 0.2;
            const e = waveEnv(t, chn * 0.9), inten = (p.intensity == null ? 70 : p.intensity) / 100;
            const cut = 300 + (p.bright / 100) * 5000 * (0.3 + e), a = Math.exp(-2 * Math.PI * cut / sr);
            st[3] = st[3] * a + pink * (1 - a);
            out[chn] = st[3] * (0.25 + e * inten * 2.2) * 2.2;
          }
          v = out[0]; R[i] = out[1] * A * fade(i); break;
        }
        case 'click': { const beat = 60 / p.bpm, bi = Math.floor(t / beat), wt = t - bi * beat; if (wt < 0.03) { const f = bi % Math.max(1, p.beats) === 0 ? 1760 : 1100; v = Math.sin(2 * Math.PI * f * wt) * Math.exp(-wt * 120); } break; }
        default: v = 0;
      }
      L[i] = v * A * fade(i);
    }
    const ab = new AudioBuffer({ length: len, numberOfChannels: stereo ? 2 : 1, sampleRate: sr });
    ab.copyToChannel(L, 0); if (stereo) ab.copyToChannel(R, 1);
    m.audioBuffer = ab; m.duration = dur; m.hasAudio = true; computePeaks(m);
  }
  function createGenMedia(kind, type, p) {
    const defs = kind === 'video' ? GEN_VIDEO : GEN_AUDIO;
    const m = { id: uid('m'), name: defs[type].name, kind: kind === 'video' ? 'gen-video' : 'gen-audio', gen: { type: type, p: deep(p) } };
    if (kind === 'video') renderGenVideo(m); else renderGenAudio(m);
    S.media.push(m); renderMediaList();
    return m;
  }
  function regenMedia(m) {
    if (m.kind === 'gen-video') { renderGenVideo(m, 0); m.__t = null; }
    else if (m.kind === 'gen-audio') {
      renderGenAudio(m);
      RT.procCache.forEach((v, k) => { if (k.startsWith(m.id + '|')) RT.procCache.delete(k); });
      allClips().filter(c => c.mediaId === m.id).forEach(c => { c.dur = Math.min(c.dur, (m.duration - c.in) / c.speed); });
    }
    renderMediaList(); requestRender(); requestTimeline(); scheduleProcess();
  }

  /* ============================== TRACKS ============================== */
  function addTrack(type, silent) {
    const n = S.tracks.filter(t => t.type === type).length + 1;
    const t = { id: uid('t'), type: type, name: (type === 'video' ? 'Video ' : 'Audio ') + n, mute: false, solo: false, level: 1, pan: 0, clips: [] };
    if (type === 'video') { const lastV = S.tracks.map(x => x.type).lastIndexOf('video'); S.tracks.splice(lastV + 1, 0, t); }
    else S.tracks.push(t);
    if (!silent) { renderTrackHeaders(); commit(); drawTimeline(); }
    return t;
  }
  /* ---------- track-level operations: copy / paste / duplicate / layers ---------- */
  function curTrack() { const p = primaryClip(); return trackById(S.activeTrack) || (p && trackOf(p)) || null; }
  function cloneTrack(t, suffix) {
    const n = deep(t); n.id = uid('t'); if (suffix) n.name = t.name.replace(/\s*\((copy|layer)( \d+)?\)$/, '') + suffix;
    n.clips.forEach(c => { c.id = uid('c'); c.group = null; if (c.vfx) c.vfx.forEach(e => { e.uid = uid('f'); }); if (c.afx) c.afx.forEach(e => { e.uid = uid('a'); }); });
    return n;
  }
  function insertTrackAt(t, after) {
    // keep video tracks above audio tracks
    let idx;
    if (after && after.type === t.type) idx = S.tracks.indexOf(after) + 1;
    else idx = t.type === 'video' ? S.tracks.map(x => x.type).lastIndexOf('video') + 1 : S.tracks.length;
    S.tracks.splice(idx, 0, t);
    return t;
  }
  function insertTrackLayer(type, after, silent) {
    const n = S.tracks.filter(t => t.type === type).length + 1;
    const t = { id: uid('t'), type, name: (type === 'video' ? 'Video ' : 'Audio ') + n, mute: false, solo: false, level: 1, pan: 0, clips: [] };
    insertTrackAt(t, after && after.type === type ? after : null);
    if (!silent) { S.activeTrack = t.id; renderTrackHeaders(); commit(); renderAll(); toast(`Inserted ${type} track layer "${t.name}"`); }
    return t;
  }
  function copyTrack(t) {
    t = t || curTrack(); if (!t) return toast('Click a track header first', 'warn');
    S.trackClipboard = deep(t);
    toast(`Copied track "${t.name}" (${t.clips.length} event${t.clips.length === 1 ? '' : 's'})`);
  }
  function pasteTrack(after) {
    if (!S.trackClipboard) return toast('Track clipboard is empty — copy a track first', 'warn');
    const src = S.trackClipboard, cur = after || curTrack();
    const n = cloneTrack(src, ' (copy)');
    insertTrackAt(n, cur && cur.type === n.type ? cur : null);
    S.activeTrack = n.id; S.sel = new Set(n.clips.map(c => c.id)); S.primary = n.clips[0] ? n.clips[0].id : null;
    renderTrackHeaders(); commit(); renderInspector(); renderAll();
    toast(`Pasted track "${n.name}"`);
  }
  function duplicateTrack(t) {
    t = t || curTrack(); if (!t) return toast('Click a track header first', 'warn');
    const n = cloneTrack(t, ' (copy)');
    insertTrackAt(n, t);
    S.activeTrack = n.id;
    renderTrackHeaders(); commit(); renderAll();
    toast(`Duplicated "${t.name}" → "${n.name}"`);
  }
  function moveTrack(t, dir) {
    const i = S.tracks.indexOf(t), j = i + dir, o = S.tracks[j];
    if (!o || o.type !== t.type) return;
    S.tracks[i] = o; S.tracks[j] = t; renderTrackHeaders(); commit(); renderAll();
  }
  function askConfirm(msg, onOk) {
    const ov = h('div', { class: 'modal show', style: 'z-index:400' },
      h('div', { class: 'dlg', style: 'width:min(400px,92vw)' },
        h('div', { class: 'dlg-h' }, 'Confirm', h('button', { class: 'x', onclick: () => ov.remove() }, '×')),
        h('div', { class: 'dlg-b', style: 'display:block;padding:14px 16px' }, msg),
        h('div', { class: 'dlg-f' },
          h('button', { class: 'btn', onclick: () => ov.remove() }, 'Cancel'),
          h('button', { class: 'btn primary', onclick: () => { ov.remove(); onOk(); } }, 'Delete'))));
    document.body.appendChild(ov);
  }
  function deleteTrack(t) {
    const go = () => { S.tracks.splice(S.tracks.indexOf(t), 1); renderTrackHeaders(); commit(); renderInspector(); renderAll(); };
    if (t.clips.length) return askConfirm(`Delete "${t.name}" and its ${t.clips.length} event(s)?`, go);
    go();
  }
  function showTrackMenu(x, y, t) {
    S.activeTrack = t.id; $$('.th').forEach((el, i) => el.classList.toggle('active', S.tracks[i] && S.tracks[i].id === t.id));
    const sameUp = S.tracks[S.tracks.indexOf(t) - 1], sameDn = S.tracks[S.tracks.indexOf(t) + 1];
    showMenu(x, y, [
      ['Copy Track  (Ctrl+Shift+C)', () => copyTrack(t)],
      ['Paste Track  (Ctrl+Shift+V)', () => pasteTrack(t), !S.trackClipboard],
      ['Duplicate Track  (Ctrl+Shift+D)', () => duplicateTrack(t)], '-',
      [`Insert ${t.type === 'video' ? 'Video' : 'Audio'} Track Layer Below`, () => insertTrackLayer(t.type, t)],
      t.type === 'video' ? ['Insert Audio Track Layer', () => insertTrackLayer('audio', null)] : null, '-',
      ['Move Track Up', () => moveTrack(t, -1), !(sameUp && sameUp.type === t.type)],
      ['Move Track Down', () => moveTrack(t, 1), !(sameDn && sameDn.type === t.type)],
      ['Select All Events on Track', () => { S.sel = new Set(t.clips.map(c => c.id)); S.primary = t.clips[0] ? t.clips[0].id : null; renderInspector(); drawTimeline(); }, !t.clips.length], '-',
      ['Delete Track', () => deleteTrack(t)]
    ]);
  }
  function trackH(t) { return t.type === 'video' ? 78 : 62; }
  function renderTrackHeaders() {
    const box = $('#track-headers'); box.innerHTML = '';
    S.tracks.forEach((t, i) => {
      const nm = h('input', { class: 'th-name', value: t.name, spellcheck: 'false' });
      nm.onchange = () => { t.name = nm.value || t.name; commit(); };
      const bm = h('button', { class: 'tbtn' + (t.mute ? ' on mute' : ''), title: t.type === 'video' ? 'Mute (hide) track' : 'Mute track' }, 'M');
      bm.onclick = () => { t.mute = !t.mute; renderTrackHeaders(); commit(); requestRender(); };
      const bs = h('button', { class: 'tbtn' + (t.solo ? ' on solo' : ''), title: 'Solo track' }, 'S');
      bs.onclick = () => { t.solo = !t.solo; renderTrackHeaders(); commit(); requestRender(); };
      const bd = iconBtn('x', 'Delete track', () => deleteTrack(t));
      const bmore = iconBtn('more', 'Track menu: copy, paste, duplicate, insert layer…', e => { const r = e.currentTarget.getBoundingClientRect(); showTrackMenu(r.left, r.bottom + 2, t); });
      const lvMax = t.type === 'video' ? 100 : 200;
      const lv = h('input', { type: 'range', min: 0, max: lvMax, step: 1, value: Math.round(t.level * 100), class: 'th-slider' });
      const lvT = h('span', { class: 'th-val' }, Math.round(t.level * 100) + '%');
      lv.oninput = () => { t.level = lv.value / 100; lvT.textContent = lv.value + '%'; if (t.type === 'video') requestRender(); else liveTrack(t); };
      lv.onchange = () => commit();
      lv.ondblclick = () => { t.level = 1; lv.value = 100; lvT.textContent = '100%'; liveTrack(t); requestRender(); commit(); };
      const rows = [h('div', { class: 'th-row' }, h('span', { class: 'th-lab' }, t.type === 'video' ? 'Level' : 'Vol'), lv, lvT)];
      if (t.type === 'audio') {
        const pn = h('input', { type: 'range', min: -100, max: 100, step: 1, value: Math.round((t.pan || 0) * 100), class: 'th-slider' });
        const pT = h('span', { class: 'th-val' }, panTxt(t.pan));
        pn.oninput = () => { t.pan = pn.value / 100; pT.textContent = panTxt(t.pan); liveTrack(t); };
        pn.onchange = () => commit();
        pn.ondblclick = () => { t.pan = 0; pn.value = 0; pT.textContent = 'C'; liveTrack(t); commit(); };
        rows.push(h('div', { class: 'th-row' }, h('span', { class: 'th-lab' }, 'Pan'), pn, pT));
      }
      const row = h('div', { class: 'th ' + t.type + (S.activeTrack === t.id ? ' active' : ''), style: `height:${trackH(t)}px` },
        h('div', { class: 'th-strip' }, h('span', { html: ic(t.type === 'video' ? 'film' : 'speaker', 12) }), h('b', null, String(i + 1))),
        h('div', { class: 'th-main' }, h('div', { class: 'th-top' }, nm, bm, bs, bmore, bd), ...rows));
      row.addEventListener('contextmenu', e => { if (e.target.closest('input')) return; e.preventDefault(); showTrackMenu(e.clientX, e.clientY, t); });
      row.addEventListener('pointerdown', e => { if (e.target.closest('input,button')) return; S.activeTrack = t.id; $$('.th').forEach(x => x.classList.remove('active')); row.classList.add('active'); });
      box.appendChild(row);
    });
    drawTimeline();
  }
  const panTxt = p => { p = Math.round((p || 0) * 100); return p === 0 ? 'C' : p < 0 ? `L${-p}` : `R${p}`; };

  /* ============================== TIMELINE ============================== */
  const TL = { colors: {}, drag: null, hover: null };
  function readColors() {
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    TL.colors = { bg: v('--tl-bg'), row: v('--tl-row'), row2: v('--tl-row2'), line: v('--border'), text: v('--text'), dim: v('--text-dim'), accent: v('--accent'), cv: v('--clip-v'), cvh: v('--clip-v-head'), ca: v('--clip-a'), cah: v('--clip-a-head'), sel: v('--sel'), ph: v('--playhead'), ruler: v('--ruler'), wave: v('--wave') };
  }
  function rows() { let y = 0; return S.tracks.map(t => { const r = { t, y, h: trackH(t) }; y += r.h; return r; }); }
  const tx = t => (t - S.scrollX) * S.pps;
  const xt = x => x / S.pps + S.scrollX;
  function drawTimeline() {
    const cv = $('#tl'), wrap = $('#tl-wrap'), body = $('#tl-body'); if (!cv) return;
    const rs = rows(), total = rs.length ? rs[rs.length - 1].y + rs[rs.length - 1].h : 0;
    const W = wrap.clientWidth, H = Math.max(total + 40, body.clientHeight - 2), dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const g = cv.getContext('2d'), C = TL.colors;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    rs.forEach((r, i) => { g.fillStyle = (S.activeTrack === r.t.id) ? C.row2 : (i % 2 ? C.row : C.bg); g.fillRect(0, r.y, W, r.h); g.fillStyle = C.line; g.fillRect(0, r.y + r.h - 1, W, 1); });
    // grid
    const tk = tickStep();
    g.fillStyle = 'rgba(128,128,128,.10)';
    for (let t = Math.floor(S.scrollX / tk.major) * tk.major; t < xt(W); t += tk.major) { const x = Math.round(tx(t)) + 0.5; g.fillRect(x, 0, 1, total); }
    const end = projectEnd(); if (end > 0) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(tx(end), 0, W, total); }
    // clips
    rs.forEach(r => {
      if (r.t.mute) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, r.y, W, r.h - 1); }
      r.t.clips.forEach(c => drawClip(g, c, r, W));
    });
    // playhead
    const px = Math.round(tx(S.time)) + 0.5;
    g.fillStyle = C.ph; g.fillRect(px - 0.5, 0, 1.5, H);
    if (TL.snapX != null) { g.fillStyle = C.accent; g.fillRect(TL.snapX, 0, 1, H); }
  }
  function drawClip(g, c, r, W) {
    const C = TL.colors, x0 = tx(c.start), x1 = tx(c.start + c.dur);
    if (x1 < -2 || x0 > W + 2) return;
    const y = r.y + 1, hh = r.h - 3, sel = S.sel.has(c.id), m = mediaById(c.mediaId);
    const isV = c.type === 'video', headH = 14;
    const cx0 = Math.max(x0, -5), cx1 = Math.min(x1, W + 5), w = cx1 - cx0;
    g.save();
    g.beginPath(); g.rect(cx0, y, w, hh); g.clip();
    g.fillStyle = isV ? C.cv : C.ca; g.fillRect(cx0, y, w, hh);
    g.fillStyle = isV ? C.cvh : C.cah; g.fillRect(cx0, y, w, headH);
    const by = y + headH, bh = hh - headH;
    if (m && !m.offline) {
      if (isV && m.kind === 'video' && m.thumbs && m.thumbs.length) {
        const th = m.thumbs[0].c, tw = th.width * bh / th.height;
        for (let x = Math.floor((cx0 - x0) / tw) * tw + x0; x < cx1; x += tw) {
          const st = srcTime(c, xt(x + tw / 2));
          let best = m.thumbs[0]; for (const t of m.thumbs) if (Math.abs(t.t - st) < Math.abs(best.t - st)) best = t;
          g.drawImage(best.c, x, by, tw, bh);
        }
      } else if (isV && m.canvas) {
        const tw = bh * m.canvas.width / m.canvas.height;
        for (let x = Math.max(x0, cx0 - ((cx0 - x0) % tw)); x < cx1; x += tw) g.drawImage(m.canvas, x, by, tw, bh);
      } else if (!isV && m.peaks) {
        g.fillStyle = C.wave; const mid = by + bh / 2, amp = bh / 2 - 2, srcPerPx = c.speed / S.pps * m.peakRate, revW = !!reverseSpec(c);
        for (let x = Math.floor(cx0); x < cx1; x++) {
          const lt = xt(x) - c.start; if (lt < 0 || lt > c.dur) continue;
          const s = (c.in + (revW ? c.dur - lt : lt) * c.speed) * m.peakRate; let mx = 0;
          for (let k = Math.floor(s), e = Math.max(Math.floor(s) + 1, Math.floor(s + srcPerPx)); k < e && k < m.peaks.length; k++) if (m.peaks[k] > mx) mx = m.peaks[k];
          const v = Math.min(1, mx * c.volume * fadeFactor(c, lt)) * amp;
          g.fillRect(x, mid - v, 1, Math.max(1, v * 2));
        }
        g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(cx0, mid, w, 1);
      }
    } else {
      g.fillStyle = 'rgba(200,40,40,.45)'; g.fillRect(cx0, by, w, bh);
      g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText('Media offline — import file to relink', Math.max(x0, 0) + 6, by + bh / 2 + 4);
    }
    // fades
    g.fillStyle = 'rgba(0,0,0,.42)'; g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1;
    if (c.fadeIn > 0) { const fx = x0 + c.fadeIn * S.pps; g.beginPath(); g.moveTo(x0, y); g.lineTo(fx, y); g.lineTo(x0, y + hh); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x0, y + hh); g.lineTo(fx, y); g.stroke(); }
    if (c.fadeOut > 0) { const fx = x1 - c.fadeOut * S.pps; g.beginPath(); g.moveTo(x1, y); g.lineTo(fx, y); g.lineTo(x1, y + hh); g.closePath(); g.fill(); g.beginPath(); g.moveTo(fx, y); g.lineTo(x1, y + hh); g.stroke(); }
    // header text
    g.fillStyle = '#fff'; g.font = '11px "Segoe UI", system-ui, sans-serif'; g.textBaseline = 'middle';
    let label = c.name; const tags = [];
    if (c.reverse) tags.push('◀ REV'); else if (!isV && reverseSpec(c)) tags.push('◀ fx');
    if (Math.abs(c.speed - 1) > 1e-3) tags.push('×' + c.speed.toFixed(2));
    if (!isV && Math.abs(c.pitch || 0) > 1e-3) tags.push('♪' + (c.pitch > 0 ? '+' : '') + c.pitch.toFixed(2));
    if (isV && c.vfx.length) tags.push('fx' + c.vfx.length);
    if (isV && c.tr && TRANS.byId[c.tr.id]) tags.push('⧉ ' + TRANS.byId[c.tr.id].name);
    if (!isV && c.afx.length) tags.push('fx' + c.afx.length);
    if (c.group) tags.push('🔗');
    if (tags.length) label += '  ' + tags.join(' ');
    if (!isV && needsProc(c) && !RT.procCache.has(procKey(c))) label += '  ⏳';
    g.fillText(label, Math.max(x0, 0) + 5, y + headH / 2 + 0.5);
    // transition region (Vegas-style crossing curves)
    if (isV && c.tr) {
      const w = trWindow(c, r.t);
      if (w) {
        const wx0 = tx(w.s), wx1 = tx(w.e);
        g.fillStyle = C.accent; g.globalAlpha = 0.22; g.fillRect(wx0, y, wx1 - wx0, hh); g.globalAlpha = 1;
        g.strokeStyle = C.accent; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(wx0, y + hh); g.lineTo(wx1, y + headH); g.stroke();
        if (w.a) { g.setLineDash([4, 3]); g.beginPath(); g.moveTo(wx0, y + headH); g.lineTo(wx1, y + hh); g.stroke(); g.setLineDash([]); }
        g.fillStyle = C.accent; g.fillRect(wx0, y, Math.max(2, wx1 - wx0), 3);
      }
    }
    // keyframes
    if (isV) { const ks = clipKeyTimes(c); g.fillStyle = '#ffd34d'; ks.forEach(k => { const kx = x0 + k * S.pps; g.beginPath(); g.moveTo(kx, y + hh - 9); g.lineTo(kx + 4, y + hh - 5); g.lineTo(kx, y + hh - 1); g.lineTo(kx - 4, y + hh - 5); g.closePath(); g.fill(); }); }
    g.restore();
    // border + handles
    g.strokeStyle = sel ? C.sel : 'rgba(0,0,0,.6)'; g.lineWidth = sel ? 2 : 1;
    g.strokeRect(x0 + 0.5, y + 0.5, x1 - x0 - 1, hh - 1);
    if (sel) { g.fillStyle = C.sel; g.fillRect(x0 + c.fadeIn * S.pps - 3, y, 6, 4); g.fillRect(x1 - c.fadeOut * S.pps - 3, y, 6, 4); }
  }
  function tickStep() {
    const f = fps(), cands = [1 / f, 2 / f, 5 / f, 10 / f, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200];
    let major = cands[cands.length - 1];
    for (const c of cands) if (c * S.pps >= 90) { major = c; break; }
    return { major, minor: major / 5 };
  }
  function drawRuler() {
    const cv = $('#ruler'); if (!cv) return;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'), C = TL.colors; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.ruler; g.fillRect(0, 0, W, H);
    const { major, minor } = tickStep();
    g.fillStyle = C.dim; g.font = '10px "Segoe UI", system-ui, sans-serif'; g.textBaseline = 'top';
    for (let t = Math.floor(S.scrollX / minor) * minor; t < xt(W); t += minor) {
      const x = Math.round(tx(t)) + 0.5, isM = Math.abs(t / major - Math.round(t / major)) < 1e-6;
      g.fillRect(x, isM ? H - 12 : H - 5, 1, isM ? 12 : 5);
      if (isM && t >= -1e-9) g.fillText(tc(t), x + 3, 3);
    }
    const px = tx(S.time);
    g.fillStyle = C.ph; g.beginPath(); g.moveTo(px - 6, H - 10); g.lineTo(px + 6, H - 10); g.lineTo(px, H); g.closePath(); g.fill();
  }
  function syncHScroll() {
    const hs = $('#hscroll'), end = Math.max(projectEnd() + 30, xt($('#tl').clientWidth));
    hs.max = Math.max(1, end * 100); hs.value = S.scrollX * 100;
  }
  function setZoom(pps, anchorX) {
    const ax = anchorX == null ? tx(S.time) : anchorX, at = xt(ax);
    S.pps = clamp(pps, 2, 2400);
    S.scrollX = Math.max(0, at - ax / S.pps);
    syncHScroll(); drawTimeline(); drawRuler();
  }
  function hitTest(x, y, tol) {
    const T = tol || 7;
    const rs = rows();
    for (const r of rs) {
      if (y < r.y || y >= r.y + r.h) continue;
      for (let i = r.t.clips.length - 1; i >= 0; i--) {
        const c = r.t.clips[i], x0 = tx(c.start), x1 = tx(c.start + c.dur);
        if (x < x0 - 1 || x > x1 + 1) continue;
        const top = y - r.y < (T > 7 ? 18 : 13), fiX = x0 + c.fadeIn * S.pps, foX = x1 - c.fadeOut * S.pps;
        let zone = 'move';
        if (top && Math.abs(x - fiX) < T && x < (x0 + x1) / 2 + T) zone = 'fadein';
        else if (top && Math.abs(x - foX) < T) zone = 'fadeout';
        else if (x - x0 < T && x1 - x0 > T * 2.3) zone = 'trimL';
        else if (x1 - x < T && x1 - x0 > T * 2.3) zone = 'trimR';
        return { c, r, zone };
      }
      return { r };
    }
    return null;
  }
  function snapPoints(exclude) {
    const pts = [0, S.time];
    allClips().forEach(c => { if (!exclude.has(c.id)) { pts.push(c.start, c.start + c.dur); } });
    return pts;
  }
  function snapDelta(times, exclude) {
    if (!S.snap) return { d: 0, x: null };
    const pts = snapPoints(exclude), thr = 8 / S.pps;
    let best = null;
    for (const t of times) for (const p of pts) { const d = p - t; if (Math.abs(d) < thr && (best == null || Math.abs(d) < Math.abs(best.d))) best = { d, x: Math.round(tx(p)) + 0.5 }; }
    return best || { d: 0, x: null };
  }
  function flagProps() { const b = $('#mnav [data-mpanel="props"]'); if (b) b.classList.toggle('dot', S.sel.size > 0); }
  function selectClip(c, additive) {
    const members = groupMembers(c);
    if (additive) {
      const on = S.sel.has(c.id);
      members.forEach(m => on ? S.sel.delete(m.id) : S.sel.add(m.id));
    } else { S.sel = new Set(members.map(m => m.id)); }
    S.primary = S.sel.has(c.id) ? c.id : ([...S.sel][0] || null);
    renderInspector(); flagProps();
  }
  function setupTimeline() {
    const cv = $('#tl');
    const touches = new Map(); let pinch = null, longT = 0;
    const body = $('#tl-body');
    cv.addEventListener('pointerdown', e => {
      if (e.button === 1) return;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      if (isTouch) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {           // two fingers → pinch-zoom the timeline
          clearTimeout(longT);
          if (TL.drag && TL.drag.moved && TL.drag.orig) { TL.drag.orig.forEach(o => { o.c.start = o.start; o.c.in = o.in; o.c.dur = o.dur; o.c.fadeIn = o.fi; o.c.fadeOut = o.fo; }); }
          TL.drag = null;
          const [a, b] = [...touches.values()];
          pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), pps: S.pps, cx: (a.x + b.x) / 2 - r.left };
          return;
        }
        if (touches.size > 2) return;
      }
      const hit = hitTest(x, y, isTouch ? 16 : 7);
      closeMenus();
      if (isTouch && (!hit || !hit.c)) {    // finger on empty area → pan (tap = move cursor)
        if (hit && hit.r) { S.activeTrack = hit.r.t.id; }
        TL.drag = { mode: 'pan', x0: x, y0: y, sx: S.scrollX, sy: body.scrollTop, moved: false, tapT: xt(x), touch: true };
        return;
      }
      if (isTouch && hit && hit.c) {        // long-press on an event → context menu
        clearTimeout(longT);
        longT = setTimeout(() => { if (TL.drag && !TL.drag.moved) { TL.drag = null; RT.menuGuard = true; if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) { } showClipMenu(e.clientX, e.clientY, hit.c); drawTimeline(); } }, 550);
      }
      if (hit && hit.r) { S.activeTrack = hit.r.t.id; $$('.th').forEach((el, i) => el.classList.toggle('active', S.tracks[i] && S.tracks[i].id === S.activeTrack)); }
      if (e.button === 2) { if (hit && hit.c && !S.sel.has(hit.c.id)) selectClip(hit.c, false); showClipMenu(e.clientX, e.clientY, hit && hit.c); drawTimeline(); return; }
      if (!hit || !hit.c) {
        if (!e.ctrlKey && !e.metaKey) { S.sel.clear(); S.primary = null; renderInspector(); }
        if (S.playing) stopPlayback();
        seek(xt(x));
        TL.drag = { mode: 'scrub' };
      } else {
        const c = hit.c;
        if (e.ctrlKey || e.metaKey) selectClip(c, true);
        else if (!S.sel.has(c.id)) selectClip(c, false);
        else { S.primary = c.id; renderInspector(); }
        const targets = hit.zone === 'move' ? allClips().filter(x2 => S.sel.has(x2.id)) : groupMembers(c);
        TL.drag = { mode: hit.zone, x0: x, y0: y, c, track: hit.r.t, moved: false, touch: isTouch, orig: targets.map(t => ({ c: t, start: t.start, in: t.in, dur: t.dur, fi: t.fadeIn, fo: t.fadeOut, tr: trackOf(t) })) };
      }
      drawTimeline();
    });
    window.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()], dd = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
        setZoom(pinch.pps * dd / pinch.d, pinch.cx); return;
      }
      const d = TL.drag;
      if (d && d.mode === 'pan') {
        const dx = x - d.x0, dy = y - d.y0;
        if (!d.moved && Math.hypot(dx, dy) < 8) return;
        d.moved = true;
        S.scrollX = Math.max(0, d.sx - dx / S.pps); body.scrollTop = d.sy - dy;
        syncHScroll(); drawTimeline(); drawRuler(); return;
      }
      if (d && d.touch && !d.moved && Math.abs(x - d.x0) < 8 && Math.abs(y - d.y0) < 8) return;
      if (d && d.touch) clearTimeout(longT);
      if (!d) {
        if (e.target === cv) { const hit = hitTest(x, y); cv.style.cursor = !hit || !hit.c ? 'default' : (hit.zone === 'trimL' || hit.zone === 'trimR') ? 'ew-resize' : hit.zone.startsWith('fade') ? 'col-resize' : 'grab'; }
        return;
      }
      if (d.mode === 'scrub') { seek(xt(clamp(x, 0, cv.clientWidth))); return; }
      if (!d.moved && Math.abs(x - d.x0) < 3 && Math.abs(y - d.y0) < 3) return;
      d.moved = true;
      let dt = (x - d.x0) / S.pps;
      const ex = new Set(d.orig.map(o => o.c.id));
      TL.snapX = null;
      if (d.mode === 'move') {
        const minStart = Math.min(...d.orig.map(o => o.start));
        dt = Math.max(dt, -minStart);
        const pr = d.orig.find(o => o.c === d.c);
        const sn = snapDelta([pr.start + dt, pr.start + pr.dur + dt], ex); dt += sn.d; TL.snapX = sn.x;
        dt = Math.max(dt, -minStart);
        d.orig.forEach(o => { o.c.start = frameSnap(o.start + dt); });
        // vertical track move (primary's track only)
        const hit = hitTest(x, y);
        if (hit && hit.r && hit.r.t.type === d.track.type && hit.r.t !== trackOf(d.c)) {
          const from = trackOf(d.c), to = hit.r.t;
          d.orig.filter(o => trackOf(o.c) === from).forEach(o => { from.clips.splice(from.clips.indexOf(o.c), 1); to.clips.push(o.c); });
        }
      } else if (d.mode === 'trimL') {
        let lo = -Infinity, hi = Infinity;
        d.orig.forEach(o => { const m = mediaById(o.c.mediaId), mx = mediaMaxDur(m); hi = Math.min(hi, o.dur - 1 / fps()); lo = Math.max(lo, -o.start); if (isFinite(mx)) lo = Math.max(lo, o.c.reverse ? o.dur - (mx - o.in) / o.c.speed : -o.in / o.c.speed); });
        const sn = snapDelta([d.orig[0].start + dt], ex); dt += sn.d; TL.snapX = sn.x;
        dt = clamp(dt, lo, hi);
        d.orig.forEach(o => { o.c.start = o.start + dt; o.c.in = o.c.reverse ? o.in : o.in + dt * o.c.speed; o.c.dur = o.dur - dt; o.c.fadeIn = Math.min(o.fi, o.c.dur); });
      } else if (d.mode === 'trimR') {
        let lo = -Infinity, hi = Infinity;
        d.orig.forEach(o => { const m = mediaById(o.c.mediaId); lo = Math.max(lo, -(o.dur - 1 / fps())); const mx = mediaMaxDur(m); if (o.c.reverse) { if (isFinite(mx)) hi = Math.min(hi, o.in / o.c.speed); } else if (isFinite(mx)) hi = Math.min(hi, (mx - o.in) / o.c.speed - o.dur); });
        const sn = snapDelta([d.orig[0].start + d.orig[0].dur + dt], ex); dt += sn.d; TL.snapX = sn.x;
        dt = clamp(dt, lo, hi);
        d.orig.forEach(o => { o.c.dur = o.dur + dt; if (o.c.reverse) o.c.in = Math.max(0, o.in - dt * o.c.speed); o.c.fadeOut = Math.min(o.fo, o.c.dur); });
      } else if (d.mode === 'fadein') {
        d.orig.forEach(o => { o.c.fadeIn = clamp(o.fi + dt, 0, o.c.dur - o.c.fadeOut); });
      } else if (d.mode === 'fadeout') {
        d.orig.forEach(o => { o.c.fadeOut = clamp(o.fo - dt, 0, o.c.dur - o.c.fadeIn); });
      }
      drawTimeline(); requestRender(); refreshInspector();
    });
    const endPointer = e => {
      if (touches.has(e.pointerId)) touches.delete(e.pointerId);
      if (RT.menuGuard) { RT.menuGuard = false; RT.menuGuardUntil = performance.now() + 450; }
      clearTimeout(longT);
      if (pinch) { if (touches.size < 2) pinch = null; return; }
      const d = TL.drag; TL.drag = null; TL.snapX = null;
      if (d && d.mode === 'pan') {
        if (!d.moved) { S.sel.clear(); S.primary = null; renderInspector(); if (S.playing) stopPlayback(); seek(d.tapT); renderTrackHeaders(); }
        return;
      }
      if (d && d.moved) { commit(); renderInspector(); renderAll(); }
      else if (d) drawTimeline();
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('dblclick', e => {
      const r = cv.getBoundingClientRect(); const hit = hitTest(e.clientX - r.left, e.clientY - r.top);
      if (hit && hit.c) { seek(hit.c.start); }
    });
    const onWheel = e => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); const r = cv.getBoundingClientRect(); setZoom(S.pps * Math.pow(1.0018, -e.deltaY), e.clientX - r.left); }
      else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); S.scrollX = Math.max(0, S.scrollX + (e.deltaX || e.deltaY) / S.pps); syncHScroll(); drawTimeline(); drawRuler(); }
    };
    cv.addEventListener('wheel', onWheel, { passive: false });
    $('#ruler').addEventListener('wheel', onWheel, { passive: false });
    $('#ruler').addEventListener('pointerdown', e => { const r = $('#ruler').getBoundingClientRect(); if (S.playing) stopPlayback(); seek(xt(e.clientX - r.left)); TL.drag = { mode: 'scrub' }; });
    $('#hscroll').addEventListener('input', e => { S.scrollX = e.target.value / 100; drawTimeline(); drawRuler(); });
    // drag & drop from panels / OS
    cv.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    cv.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation();
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = hitTest(x, y);
      const t = Math.max(0, frameSnap(xt(x)));
      if (e.dataTransfer.files && e.dataTransfer.files.length) { importFiles(e.dataTransfer.files, { time: t, trackId: hit && hit.r ? hit.r.t.id : null }); return; }
      const data = e.dataTransfer.getData('text/plain') || '';
      if (data.startsWith('bvmedia:')) addMediaToTimeline(mediaById(data.slice(8)), t, hit && hit.r ? hit.r.t.id : null);
      else if (data.startsWith('bvtr:')) { if (hit && hit.c) { if (applyTransitionTo(hit.c, data.slice(5))) toast(`${TRANS.byId[data.slice(5)].name} applied`); } else toast('Drop the transition onto a video event', 'warn'); }
      else if (data.startsWith('bvfx:')) {
        const [, kind, id] = data.split(':');
        if (hit && hit.c) { if (hit.c.type !== kind) { const partner = groupMembers(hit.c).find(x2 => x2.type === kind); if (!partner) return toast(`Drop ${kind} effects on ${kind} events`, 'warn'); addFx(partner, kind, id); } else addFx(hit.c, kind, id); }
      }
    });
  }

  /* ============================== EDIT OPERATIONS ============================== */
  function selClips() { return allClips().filter(c => S.sel.has(c.id)); }
  function primaryClip() { const c = S.primary && clipById(S.primary); return c || selClips()[0] || null; }
  function splitClipAt(c, t, gmap) {
    if (t <= c.start + 1e-4 || t >= c.start + c.dur - 1e-4) return null;
    const tr = trackOf(c), lt = t - c.start;
    const r = deep(c); r.id = uid('c'); r.start = t; r.in = c.reverse ? c.in : c.in + lt * c.speed; r.dur = c.dur - lt; r.fadeIn = 0; if (r.tr) delete r.tr;
    if (c.reverse) c.in = c.in + (c.dur - lt) * c.speed; // the left part of a reversed event shows the END of the source span
    c.dur = lt; c.fadeOut = 0; if (c.fadeIn > c.dur) c.fadeIn = c.dur;
    if (c.group) { if (!gmap[c.group]) gmap[c.group] = uid('g'); r.group = gmap[c.group]; }
    const shiftKV = (pl, pr) => {
      if (!pl || !pl.k || !pl.k.length) return;
      const vAt = evalKV(pl, lt);
      pr.k = pl.k.filter(k => k.t > lt + 1e-6).map(k => ({ t: k.t - lt, v: k.v, e: k.e }));
      if (pl.k.some(k => k.t < lt) && pl.k.some(k => k.t > lt)) pr.k.unshift({ t: 0, v: vAt, e: 'smooth' });
      pl.k = pl.k.filter(k => k.t <= lt + 1e-6);
      if (!pr.k.length) pr.v = vAt;
    };
    if (c.tf) Object.keys(c.tf).forEach(k => shiftKV(c.tf[k], r.tf[k]));
    if (c.vfx) c.vfx.forEach((e, i) => Object.keys(e.p).forEach(k => shiftKV(e.p[k], r.vfx[i].p[k])));
    tr.clips.push(r);
    return r;
  }
  function splitAtCursor() {
    let targets = selClips();
    if (!targets.length) targets = allClips();
    targets = targets.filter(c => S.time > c.start + 1e-4 && S.time < c.start + c.dur - 1e-4);
    if (!targets.length) return toast('Place the cursor over an event to split');
    const gmap = {}; const news = [];
    targets.forEach(c => { const r = splitClipAt(c, S.time, gmap); if (r) news.push(r); });
    commit(); renderAll(); toast(`Split ${news.length} event(s)`);
  }
  function deleteSel() {
    const ids = new Set(S.sel); if (!ids.size) return;
    S.tracks.forEach(t => { t.clips = t.clips.filter(c => !ids.has(c.id)); });
    S.sel.clear(); S.primary = null; commit(); renderInspector(); renderAll();
  }
  function copySel() {
    const cs = selClips(); if (!cs.length) return toast('Select events to copy');
    const min = Math.min(...cs.map(c => c.start));
    S.clipboard = cs.map(c => ({ data: deep(c), rel: c.start - min, ti: S.tracks.indexOf(trackOf(c)), type: c.type }));
    toast(`Copied ${cs.length} event(s)`);
  }
  function cutSel() { copySel(); deleteSel(); }
  function pasteAt(t) {
    if (!S.clipboard) return toast('Clipboard is empty');
    const made = pasteClips(t, {});
    S.sel = new Set(made.map(c => c.id)); S.primary = made[0].id;
    renderTrackHeaders(); commit(); renderInspector(); renderAll();
  }
  /** put one copy of the clipboard at time t (no undo step / redraw). layerOf maps a clipboard layer to its target
   *  track, so Paste Repeat can drop every copy on the same tracks. */
  function pasteClips(t, layerOf) {
    const gmap = {}; const made = [];
    // paste into the active track when its type matches; keep relative track layering; create layers if needed
    const act = trackById(S.activeTrack), srcIds = {}, base = {};
    S.clipboard.forEach(it => { const st = S.tracks[it.ti]; if (st) srcIds[it.ti] = st.id; base[it.type] = Math.min(base[it.type] == null ? Infinity : base[it.type], it.ti); });
    const typeTracks = ty => S.tracks.filter(x => x.type === ty);
    S.clipboard.forEach(it => {
      const c = deep(it.data); c.id = uid('c'); c.start = t + it.rel;
      if (c.vfx) c.vfx.forEach(e => { e.uid = uid('f'); }); if (c.afx) c.afx.forEach(e => { e.uid = uid('a'); });
      if (c.group) { if (!gmap[c.group]) gmap[c.group] = uid('g'); c.group = gmap[c.group]; }
      let tr;
      if (act && act.type === it.type) {
        const list = typeTracks(it.type), srcTr = S.tracks[it.ti], baseTr = S.tracks[base[it.type]];
        const off = srcTr && baseTr ? Math.max(0, typeTracks(it.type).indexOf(srcTr) - typeTracks(it.type).indexOf(baseTr)) : 0;
        const key = it.type + off;
        if (layerOf[key]) tr = layerOf[key];
        else { tr = list[list.indexOf(act) + off]; if (!tr) tr = insertTrackLayer(it.type, list[list.length - 1], true); layerOf[key] = tr; }
      } else { tr = S.tracks[it.ti]; if (!tr || tr.type !== it.type) tr = firstTrack(it.type); }
      tr.clips.push(c); made.push(c);
    });
    return made;
  }
  /* ---------- Paste Repeat (Vegas Pro: Edit → Paste Repeat, Ctrl+B) ----------
   * Pastes the clipboard several times from the cursor: End to end (each copy starts where the previous one ends) or
   * Even spacing (a copy every N seconds / frames — closer than the clipboard length makes the copies overlap).
   * All copies are one undo step; the cursor moves to the end of the last copy, as in Vegas. */
  function clipboardSpan() { return S.clipboard ? Math.max(1 / fps(), ...S.clipboard.map(it => it.rel + it.data.dur)) : 0; }
  function pasteRepeat(n, endToEnd, every, at) {
    if (!S.clipboard) return toast('Copy events first (Ctrl+C), then use Paste Repeat', 'warn');
    n = clamp(Math.round(+n) || 1, 1, 500);
    const span = clipboardSpan(), step = endToEnd ? span : Math.max(1 / fps(), +every || span), t0 = at == null ? S.time : at;
    const layerOf = {}, made = [];
    for (let i = 0; i < n; i++) made.push(...pasteClips(endToEnd ? t0 + i * step : frameSnap(t0 + i * step), layerOf));
    S.sel = new Set(made.map(c => c.id)); S.primary = made[0].id;
    renderTrackHeaders(); commit(); renderInspector();
    seek((endToEnd ? t0 + (n - 1) * step : frameSnap(t0 + (n - 1) * step)) + span); autoScroll(); renderAll();
    toast(`Pasted ${n} time${n > 1 ? 's' : ''} · ${made.length} event${made.length > 1 ? 's' : ''}`);
    return made;
  }
  function openPasteRepeat() {
    if (!S.clipboard) return toast('Copy events first (Ctrl+C), then use Paste Repeat', 'warn');
    const d = $('#dlg-pasterep'), cnt = $('#pr-count'), every = $('#pr-every'), unit = $('#pr-unit'), info = $('#pr-info');
    const span = clipboardSpan(), f = fps();
    const mode = () => (d.querySelector('input[name=pr-mode]:checked') || {}).value || 'end';
    const evSec = () => { const v = Math.max(0, +every.value || 0); return unit.value === 'frames' ? v / f : v; };
    if (!RT.prInit) { RT.prInit = true; every.value = +span.toFixed(3); unit.value = 'sec'; }
    RT.prUnit = RT.prUnit || unit.value;
    const upd = () => {
      if (unit.value !== RT.prUnit) { every.value = unit.value === 'frames' ? Math.round((+every.value || 0) * f) : +((+every.value || 0) / f).toFixed(3); RT.prUnit = unit.value; }
      const e2e = mode() === 'end'; every.disabled = unit.disabled = e2e;
      const n = clamp(Math.round(+cnt.value) || 1, 1, 500), step = e2e ? span : Math.max(1 / f, evSec()), end = S.time + (n - 1) * step + span;
      info.replaceChildren(...[
        h('div', null, `Clipboard: ${S.clipboard.length} event${S.clipboard.length > 1 ? 's' : ''}, ${tc(span)} long`),
        h('div', null, `Pastes ${n}× from ${tc(S.time)} to ${tc(end)}`),
        !e2e && step < span - 1e-6 ? h('div', { class: 'warn' }, 'The spacing is shorter than the clipboard, so the copies overlap (crossfades).') : !e2e && step > span + 1e-6 ? h('div', null, `Gap between copies: ${tc(step - span)}`) : null].filter(Boolean));
    };
    [cnt, every, unit].forEach(x => { x.oninput = upd; x.onchange = upd; });
    d.querySelectorAll('input[name=pr-mode]').forEach(r => { r.onchange = upd; });
    $('#pr-fill').onclick = () => { unit.value = 'sec'; RT.prUnit = 'sec'; every.value = +span.toFixed(3); d.querySelector('input[value=even]').checked = true; upd(); };
    $('#pr-ok').onclick = () => { d.classList.remove('show'); pasteRepeat(cnt.value, mode() === 'end', evSec()); };
    cnt.onkeydown = every.onkeydown = ev => { if (ev.key === 'Enter') $('#pr-ok').click(); };
    upd(); d.classList.add('show'); setTimeout(() => { cnt.focus(); cnt.select(); }, 30);
  }
  function baseName(n) { return String(n).replace(/\.[^.]+$/, ''); }
  function extractedMediaFor(m) {
    let am = S.media.find(x => x.extractedFrom === m.id);
    if (am) { if (am.offline && m.audioBuffer) Object.assign(am, { audioBuffer: m.audioBuffer, peaks: m.peaks, peakRate: m.peakRate, duration: m.audioBuffer.duration, offline: false }); return am; }
    am = { id: uid('m'), name: baseName(m.name) + ' (audio).wav', kind: 'audio', extractedFrom: m.id, audioBuffer: m.audioBuffer, duration: m.audioBuffer.duration, hasAudio: true, peaks: m.peaks, peakRate: m.peakRate };
    S.media.splice(S.media.indexOf(m) + 1, 0, am); renderMediaList();
    return am;
  }
  function extractMediaAudio(m) {
    if (!m || m.kind !== 'video') return toast('Extract Audio works on video media', 'warn');
    if (!m.audioBuffer) return toast(`"${m.name}" has no audio stream`, 'warn');
    const am = extractedMediaFor(m); toast(`Extracted "${am.name}" to Project Media`); return am;
  }
  /** Extract Audio (CapCut / Vegas style): separate the audio of a video event into its own
   *  audio event on a new audio track layer; the video event no longer carries the linked audio. */
  function extractAudio(c) {
    c = c || primaryClip();
    if (!c) return toast('Select a video event to extract its audio', 'warn');
    const vcs = [...new Set(selClips().concat([c]).map(x => x.type === 'video' ? x : groupMembers(x).find(y => y.type === 'video')).filter(Boolean))];
    if (!vcs.length) return toast('Select a video event to extract its audio', 'warn');
    const made = []; let layer = null, skipped = 0;
    for (const vc of vcs) {
      const m = mediaById(vc.mediaId);
      if (!m || m.kind !== 'video' || !m.audioBuffer) { skipped++; continue; }
      const am = extractedMediaFor(m);
      const linked = (vc.group ? allClips().filter(x => x.group === vc.group && x.type === 'audio' && x.mediaId === m.id) : []);
      const tmpl = linked[0];
      if (!layer) {
        const after = tmpl ? trackOf(tmpl) : S.tracks.filter(t => t.type === 'audio').pop();
        layer = insertTrackLayer('audio', after || null, true);
        layer.name = 'Extracted Audio' + (S.tracks.filter(t => /^Extracted Audio/.test(t.name)).length > 1 ? ' ' + S.tracks.filter(t => /^Extracted Audio/.test(t.name)).length : '');
      }
      const ac = makeClip(am, 'audio', vc.start, vc.dur);
      Object.assign(ac, { in: vc.in, speed: vc.speed, fadeIn: vc.fadeIn, fadeOut: vc.fadeOut, name: am.name, reverse: !!vc.reverse });
      if (tmpl) Object.assign(ac, { volume: tmpl.volume, pan: tmpl.pan, pitch: tmpl.pitch, mode: tmpl.mode, keepPitch: tmpl.keepPitch, afx: deep(tmpl.afx).map(e => Object.assign(e, { uid: uid('a') })) });
      linked.forEach(x => { const tr = trackOf(x); tr.clips.splice(tr.clips.indexOf(x), 1); });
      if (vc.group && allClips().filter(x => x.group === vc.group).length < 2) vc.group = null;
      layer.clips.push(ac); made.push(ac);
    }
    if (!made.length) return toast(skipped ? 'The selected video has no audio stream' : 'Nothing to extract', 'warn');
    S.sel = new Set(made.map(x => x.id)); S.primary = made[0].id; S.activeTrack = layer.id;
    renderTrackHeaders(); commit(); renderInspector(); renderAll();
    toast(`Extracted audio of ${made.length} event${made.length > 1 ? 's' : ''} to "${layer.name}"`);
  }
  function saveMediaWAV(m) { if (!m || !m.audioBuffer) return toast('No audio to save', 'warn'); download(encodeWAV(m.audioBuffer, 'pcm24'), baseName(m.name).replace(/[()]/g, '').replace(/[^\w\- ]+/g, '_').trim() + (m.extractedFrom ? '' : ' audio') + '.wav'); }
  function duplicateSel() { const cs = selClips(); if (!cs.length) return toast('Select events to duplicate'); const end = Math.max(...cs.map(c => c.start + c.dur)); const keep = S.clipboard; copySel(); pasteAt(end); S.clipboard = keep; }
  function groupSel() { const cs = selClips(); if (cs.length < 2) return toast('Select 2+ events to group'); const g = uid('g'); cs.forEach(c => { c.group = g; }); commit(); renderAll(); toast('Grouped'); }
  function ungroupSel() { const cs = selClips(); if (!cs.length) return; cs.forEach(c => { c.group = null; }); commit(); renderAll(); toast('Ungrouped'); }
  function setSpeed(c, v) {
    v = clamp(v, 0.05, 16);
    groupMembers(c).forEach(x => { const src = x.dur * x.speed; x.speed = v; x.dur = Math.max(1 / fps(), src / v); x.fadeIn = Math.min(x.fadeIn, x.dur); x.fadeOut = Math.min(x.fadeOut, x.dur - x.fadeIn); });
  }
  function addFx(c, kind, id) {
    if (!c) return;
    if (kind === 'video') { if (c.type !== 'video') return toast('Select a video event for video FX', 'warn'); c.vfx.push(newVfx(id)); requestRender(); }
    else { if (c.type !== 'audio') return toast('Select an audio event for audio FX', 'warn'); c.afx.push(newAfx(id)); if (S.playing) restartAudio(); }
    commit(); renderInspector(); drawTimeline();
    toast(`Added ${(kind === 'video' ? VFX : AFX).byId[id].name}`);
  }
  /* ---------- transitions ---------- */
  function videoOf(c) { return !c ? null : c.type === 'video' ? c : groupMembers(c).find(x => x.type === 'video') || null; }
  function autoAudioXfade(c) {
    const w = trWindow(c, trackOf(c)); if (!w || !w.a) return;
    const ov = w.e - w.s;
    groupMembers(c).filter(x => x.type === 'audio').forEach(x => { x.fadeIn = Math.max(x.fadeIn, Math.min(ov, x.dur)); });
    groupMembers(w.a).filter(x => x.type === 'audio').forEach(x => { x.fadeOut = Math.max(x.fadeOut, Math.min(ov, x.dur)); });
  }
  function applyTransitionTo(c, id, noCommit) {
    const vc = videoOf(c); if (!vc) { toast('Transitions go on video events', 'warn'); return false; }
    const keep = vc.tr && vc.tr.id === id ? vc.tr.p : null;
    vc.tr = { id, p: keep || TRANS.defaults(id), dur: vc.tr ? vc.tr.dur : 1, curve: vc.tr ? vc.tr.curve : 'smooth' };
    autoAudioXfade(vc);
    if (!noCommit) { commit(); renderInspector(); renderAll(); }
    return true;
  }
  function addTransitionToSelection(id) {
    let cs = [...new Set(selClips().map(videoOf).filter(Boolean))];
    if (!cs.length) { const p = videoOf(primaryClip()); if (p) cs = [p]; }
    if (!cs.length) return toast('Select a video event first (the transition plays at its start)', 'warn');
    cs.forEach(c => applyTransitionTo(c, id, true));
    commit(); renderInspector(); renderAll();
    const c0 = cs[0], w = trWindow(c0, trackOf(c0));
    toast(`${TRANS.byId[id].name} on ${cs.length} event(s)` + (cs.length === 1 ? (w.a ? ` · crossfade ${tc(w.e - w.s)}` : ' · from tracks below — overlap the previous event for a crossfade') : ''));
  }
  function makeOverlap(c) {
    const tr = trackOf(c); let prev = null;
    for (const x of tr.clips) if (x !== c && x.start < c.start && x.start + x.dur <= c.start + 0.99 / fps() && (!prev || x.start + x.dur > prev.start + prev.dur)) prev = x;
    if (!prev) return toast('No earlier event on this track to overlap with', 'warn');
    const want = (c.tr && c.tr.dur) || 1, gap = Math.max(0, c.start - (prev.start + prev.dur));
    const shift = Math.min(gap + want, c.start, gap + prev.dur - 1 / fps());
    if (shift <= 0) return;
    groupMembers(c).forEach(x => { x.start = Math.max(0, x.start - shift); });
    autoAudioXfade(c); commit(); renderInspector(); renderAll();
    toast(`Moved event left ${tc(shift)} → crossfade with "${prev.name}"`);
  }
  function addFxToSelection(kind, id) {
    let cs = selClips().filter(c => c.type === kind);
    if (!cs.length) { const p = primaryClip(); const partner = p && groupMembers(p).find(x => x.type === kind); if (partner) cs = [partner]; }
    if (!cs.length) return toast(`Select a ${kind} event first`, 'warn');
    cs.forEach(c => { if (kind === 'video') c.vfx.push(newVfx(id)); else c.afx.push(newAfx(id)); });
    commit(); renderInspector(); drawTimeline(); requestRender(); if (S.playing && kind === 'audio') restartAudio();
    toast(`Added ${(kind === 'video' ? VFX : AFX).byId[id].name} to ${cs.length} event(s)`);
  }

  /* ============================== TRANSFORM PRESETS ============================== */
  const PRESETS = {
    'Ken Burns — Zoom In': (c, P) => ({ zoom: [[0, 100], [c.dur, 120]] }),
    'Ken Burns — Zoom Out': (c, P) => ({ zoom: [[0, 120], [c.dur, 100]] }),
    'Pan Left → Right': (c, P) => ({ zoom: [[0, 120], [c.dur, 120]], x: [[0, -P.width * 0.08], [c.dur, P.width * 0.08]] }),
    'Slide In from Left': (c, P) => ({ x: [[0, -P.width, 'fast'], [Math.min(0.6, c.dur), 0]] }),
    'Slide In from Right': (c, P) => ({ x: [[0, P.width, 'fast'], [Math.min(0.6, c.dur), 0]] }),
    'Slide Out to Left': (c, P) => ({ x: [[Math.max(0, c.dur - 0.6), 0, 'slow'], [c.dur, -P.width]] }),
    'Drop In from Top': (c, P) => ({ y: [[0, -P.height, 'fast'], [Math.min(0.7, c.dur), 0]] }),
    'Fade In': c => ({ opacity: [[0, 0, 'linear'], [Math.min(1, c.dur), 100]] }),
    'Fade Out': c => ({ opacity: [[Math.max(0, c.dur - 1), 100, 'linear'], [c.dur, 0]] }),
    'Fade In & Out': c => ({ opacity: [[0, 0, 'linear'], [Math.min(1, c.dur / 3), 100, 'linear'], [Math.max(c.dur * 2 / 3, c.dur - 1), 100, 'linear'], [c.dur, 0]] }),
    'Spin In': c => ({ rotate: [[0, -360, 'fast'], [Math.min(0.8, c.dur), 0]], zoom: [[0, 0, 'fast'], [Math.min(0.8, c.dur), 100]] }),
    'Zoom Pop': c => ({ zoom: [[0, 0, 'fast'], [Math.min(0.3, c.dur), 112], [Math.min(0.5, c.dur), 100]] }),
    'Pulse (Beat 120 BPM)': c => { const k = []; for (let t = 0; t <= c.dur + 1e-6; t += 0.25) k.push([t, (Math.round(t / 0.25) % 2) ? 100 : 108]); return { zoom: k }; },
    'Camera Shake': (c, P) => { const x = [], y = [], n = Math.min(c.dur, 1.2); for (let t = 0; t <= n; t += 1 / 15) { const a = (1 - t / n) * P.width * 0.012; x.push([t, (Math.random() * 2 - 1) * a, 'linear']); y.push([t, (Math.random() * 2 - 1) * a, 'linear']); } x.push([n + 0.05, 0]); y.push([n + 0.05, 0]); return { x, y, zoom: [[0, 104], [n + 0.05, 104]] }; },
    'Rotate 360°': c => ({ rotate: [[0, 0, 'linear'], [c.dur, 360]] })
  };
  function applyPreset(c, name) {
    const spec = PRESETS[name] && PRESETS[name](c, S.proj); if (!spec) return;
    Object.keys(spec).forEach(k => { c.tf[k].k = spec[k].map(([t, v, e]) => ({ t: +t.toFixed(4), v, e: e || 'smooth' })); });
    commit(); renderInspector(); renderAll(); toast(`Preset: ${name}`);
  }

  /* ============================== INSPECTOR ============================== */
  function refreshInspector() { RT.insp.forEach(f => { try { f(); } catch (e) { } }); }
  function section(parent, title, open, extra) {
    if (RT.secState[title] != null) open = RT.secState[title];
    const sec = h('div', { class: 'sec' + (open !== false ? ' open' : '') });
    const hd = h('div', { class: 'sec-h' }, h('span', { class: 'caret' }), h('span', { class: 'sec-t' }, title));
    if (extra) hd.appendChild(extra);
    hd.addEventListener('click', e => { if (e.target.closest('button,select,input')) return; sec.classList.toggle('open'); RT.secState[title] = sec.classList.contains('open'); });
    const body = h('div', { class: 'sec-b' }); sec.append(hd, body); parent.appendChild(sec);
    return body;
  }
  /* ---------- Color Curves editor (Bézier / smooth RGB curves) ---------- */
  /** same maths as the Color Curves shader: 0 = smooth monotone cubic, 1 = Bézier (cardinal, tension), 2 = linear */
  function curveEval(x, px, py, interp, tension) {
    if (x <= px[0]) return py[0]; if (x >= px[4]) return py[4];
    if (interp > 1.5) { for (let i = 0; i < 4; i++) if (x <= px[i + 1]) return py[i] + (py[i + 1] - py[i]) * (x - px[i]) / Math.max(px[i + 1] - px[i], 1e-4); return py[4]; }
    const d = [], m = [];
    for (let i = 0; i < 4; i++) d[i] = (py[i + 1] - py[i]) / Math.max(px[i + 1] - px[i], 1e-4);
    m[0] = d[0]; m[4] = d[3];
    for (let i = 1; i < 4; i++) m[i] = interp < 0.5 ? (d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2) : (1 - tension) * (py[i + 1] - py[i - 1]) / Math.max(px[i + 1] - px[i - 1], 1e-4);
    if (interp > 0.5) { m[0] *= 1 - tension; m[4] *= 1 - tension; }
    if (interp < 0.5) for (let i = 0; i < 4; i++) {
      if (Math.abs(d[i]) < 1e-6) { m[i] = 0; m[i + 1] = 0; }
      else { const a = m[i] / d[i], b = m[i + 1] / d[i], q = a * a + b * b; if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
    }
    for (let i = 0; i < 4; i++) if (x <= px[i + 1]) {
      const hh = Math.max(px[i + 1] - px[i], 1e-4), t = (x - px[i]) / hh, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * py[i] + (t3 - 2 * t2 + t) * hh * m[i] + (-2 * t3 + 3 * t2) * py[i + 1] + (t3 - t2) * hh * m[i + 1];
    }
    return py[4];
  }
  const CURVE_ID = [['m', 'RGB', '#e8e8e8'], ['r', 'Red', '#ff5a5a'], ['g', 'Green', '#4fd16a'], ['b', 'Blue', '#5a8cff']];
  const CURVE_PRESETS = {
    'Straight (no change)': {},
    'S-Curve (contrast)': { m: [[0, 0], [.25, .18], [.5, .5], [.75, .82], [1, 1]] },
    'Strong Contrast': { m: [[0, 0], [.25, .12], [.5, .5], [.75, .88], [1, 1]] },
    'Low Contrast': { m: [[0, .06], [.25, .29], [.5, .5], [.75, .71], [1, .94]] },
    'Brighten': { m: [[0, 0], [.25, .34], [.5, .62], [.75, .85], [1, 1]] },
    'Darken': { m: [[0, 0], [.25, .16], [.5, .38], [.75, .66], [1, 1]] },
    'Faded Film (Matte)': { m: [[0, .1], [.25, .3], [.5, .52], [.75, .75], [1, .94]] },
    'Invert': { m: [[0, 1], [.25, .75], [.5, .5], [.75, .25], [1, 0]] },
    'Warm': { r: [[0, 0], [.25, .29], [.5, .56], [.75, .8], [1, 1]], b: [[0, 0], [.25, .21], [.5, .44], [.75, .7], [1, 1]] },
    'Cool': { r: [[0, 0], [.25, .21], [.5, .44], [.75, .7], [1, 1]], b: [[0, 0], [.25, .29], [.5, .56], [.75, .8], [1, 1]] },
    'Teal & Orange': { r: [[0, 0], [.25, .2], [.5, .52], [.75, .82], [1, 1]], b: [[0, .08], [.25, .32], [.5, .5], [.75, .68], [1, .92]] },
    'Cross Process': { r: [[0, 0], [.25, .15], [.5, .5], [.75, .88], [1, 1]], g: [[0, 0], [.25, .2], [.5, .52], [.75, .82], [1, 1]], b: [[0, .18], [.25, .32], [.5, .5], [.75, .66], [1, .82]] }
  };
  /* Shared finger-friendly pointer helpers for the small graph editors (Color Curves, Vibrato pitch graph):
   * a bigger grab radius for touch, a grab offset so a point moves WITH the finger instead of jumping under it,
   * and double-tap detection (phones don't reliably send dblclick). */
  const grabR = ev => (ev.pointerType === 'mouse' ? 20 : 40);
  const coarse = () => (window.matchMedia && matchMedia('(pointer:coarse)').matches) || document.documentElement.dataset.ui === 'mobile';
  function doubleTap() {
    let t0 = 0, x0 = 0, y0 = 0, k0 = null;
    return (ev, key) => { const t = performance.now(), d = t - t0 < 420 && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 44 && key === k0; t0 = d ? 0 : t; x0 = ev.clientX; y0 = ev.clientY; k0 = key; return d; };
  }
  function curvesEditor(parent, e, def, lt) {
    RT.curveCh = RT.curveCh || 'm'; if (RT.curveSel == null) RT.curveSel = -1;
    const P = key => e.p[key] || (e.p[key] = kv(def.params.find(q => q.key === key).def));
    const pts = ch => { const px = [], py = []; for (let i = 0; i < 5; i++) { px.push(evalKV(P(ch + i + 'x'), lt())); py.push(evalKV(P(ch + i + 'y'), lt())); } return { px, py }; };
    const allKV = () => { const a = []; CURVE_ID.forEach(([ch]) => { for (let i = 0; i < 5; i++) a.push(P(ch + i + 'x'), P(ch + i + 'y')); }); return a; };
    const wrap = h('div', { class: 'curves' });
    const tabs = h('div', { class: 'curves-tabs' }, CURVE_ID.map(([ch, name, col]) => {
      const b = h('button', { class: 'chip' + (RT.curveCh === ch ? ' on' : ''), style: `--cc:${col}` }, name);
      b.onclick = () => { RT.curveCh = ch; tabs.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); draw(); };
      return b;
    }));
    const cv = h('canvas', { class: 'curves-cv' });
    const preset = h('select', { class: 'mini', title: 'Curve presets' }, h('option', { value: '' }, 'Presets…'), Object.keys(CURVE_PRESETS).map(n => h('option', { value: n }, n)));
    const kb = h('button', { class: 'kbtn', title: 'Add / remove a keyframe of the whole curve set at the cursor', html: ic('key', 11) });
    const resetCh = h('button', { class: 'chip' }, 'Reset channel'), resetAll = h('button', { class: 'chip' }, 'Reset all');
    const resetPt = h('button', { class: 'chip', title: 'Put the selected point back on the straight line' }, 'Reset point');
    const read = h('div', { class: 'curves-read' }, '');
    wrap.append(tabs, cv, read, h('div', { class: 'curves-bar' }, preset, resetPt, resetCh, resetAll, kb), h('div', { class: 'hint' }, 'Drag a point — it moves with your finger or mouse, it does not jump · double-tap / double-click a point to put it back on the line'));
    parent.appendChild(wrap);
    const setPts = (ch, list) => { list.forEach(([x, y], i) => { setKV(P(ch + i + 'x'), lt(), x); setKV(P(ch + i + 'y'), lt(), y); }); };
    const ident = () => [0, 1, 2, 3, 4].map(i => [i / 4, i / 4]);
    preset.onchange = () => { const pr = CURVE_PRESETS[preset.value]; if (!pr) return; CURVE_ID.forEach(([ch]) => setPts(ch, pr[ch] || ident())); preset.value = ''; commit(); draw(); requestRender(); };
    resetCh.onclick = () => { setPts(RT.curveCh, ident()); commit(); draw(); requestRender(); };
    resetAll.onclick = () => { CURVE_ID.forEach(([ch]) => setPts(ch, ident())); commit(); draw(); requestRender(); };
    kb.onclick = () => {
      const a = allKV(), t = lt(), any = a.some(p => hasKeyAt(p, t));
      a.forEach(p => { if (any === hasKeyAt(p, t)) toggleKey(p, t); });
      commit(); draw(); requestTimeline(); requestRender();
    };
    const PAD = 18; RT.curvePad = PAD;
    const geo = () => { const W = cv.clientWidth || cv.getBoundingClientRect().width || 240; return { W, S: Math.max(40, W - PAD * 2) }; };
    const chName = () => (CURVE_ID.find(c => c[0] === RT.curveCh) || [, ''])[1];
    const toXY = (x, y, g) => [PAD + x * g.S, PAD + (1 - y) * g.S];
    function draw() {
      const g0 = geo(), dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(g0.W * dpr)) { cv.width = Math.round(g0.W * dpr); cv.height = Math.round(g0.W * dpr); }
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, g0.W, g0.W);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(PAD, PAD, g0.S, g0.S);
      const grd = g.createLinearGradient(PAD, 0, PAD + g0.S, 0); grd.addColorStop(0, '#000'); grd.addColorStop(1, '#fff'); g.fillStyle = grd; g.fillRect(PAD, PAD + g0.S + 2, g0.S, 4);
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; g.beginPath();
      for (let i = 1; i < 4; i++) { const v = PAD + g0.S * i / 4; g.moveTo(v, PAD); g.lineTo(v, PAD + g0.S); g.moveTo(PAD, v); g.lineTo(PAD + g0.S, v); }
      g.stroke(); g.strokeStyle = 'rgba(255,255,255,.18)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(PAD, PAD + g0.S); g.lineTo(PAD + g0.S, PAD); g.stroke(); g.setLineDash([]);
      const interp = evalKV(P('interp'), lt()), ten = evalKV(P('tension'), lt());
      const order = CURVE_ID.filter(c => c[0] !== RT.curveCh).concat(CURVE_ID.filter(c => c[0] === RT.curveCh));
      order.forEach(([ch, , col]) => {
        const { px, py } = pts(ch), act = ch === RT.curveCh;
        g.strokeStyle = col; g.globalAlpha = act ? 1 : 0.35; g.lineWidth = act ? 2 : 1.2; g.beginPath();
        for (let i = 0; i <= 128; i++) { const x = i / 128, y = clamp(curveEval(x, px, py, interp, ten), 0, 1), [cx, cy] = toXY(x, y, g0); if (i) g.lineTo(cx, cy); else g.moveTo(cx, cy); }
        g.stroke(); g.globalAlpha = 1;
        if (act) {
          const r = coarse() ? 6.5 : 4.5;
          px.forEach((x, i) => { const [cx, cy] = toXY(x, py[i], g0); g.fillStyle = RT.curveDrag === i ? '#ffd34d' : '#111'; g.strokeStyle = i === RT.curveSel ? '#ffd34d' : col; g.lineWidth = i === RT.curveSel ? 2.4 : 1.6; g.beginPath(); if (i === 0 || i === 4) g.rect(cx - r, cy - r, r * 2, r * 2); else g.arc(cx, cy, r, 0, 7); g.fill(); g.stroke(); });
          const i = RT.curveDrag;
          if (i != null && i >= 0) { // value bubble above the point, so it stays readable under a finger
            const [cx, cy] = toXY(px[i], py[i], g0), txt = `${Math.round(px[i] * 255)} → ${Math.round(py[i] * 255)}`;
            g.font = '11px system-ui, sans-serif'; const tw = g.measureText(txt).width + 10, bx = clamp(cx - tw / 2, 2, g0.W - tw - 2), by = cy - 34 < 2 ? cy + 16 : cy - 34;
            g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(bx, by, tw, 18); g.fillStyle = '#ffd34d'; g.textBaseline = 'middle'; g.fillText(txt, bx + 5, by + 9);
          }
        }
      });
      const sp = RT.curveSel, cur = pts(RT.curveCh);
      read.textContent = sp >= 0 ? `${chName()} · point ${sp + 1}: in ${Math.round(cur.px[sp] * 255)} → out ${Math.round(cur.py[sp] * 255)}  (0–255)` : 'Tap or click a point to select it';
      resetPt.disabled = !(sp >= 0);
      const t = lt(), a = allKV(); kb.classList.toggle('has', a.some(p => p.k && p.k.length)); kb.classList.toggle('on', a.some(p => hasKeyAt(p, t)));
    }
    // x / y in curve units, NOT clamped, so the grab offset survives dragging into a corner
    const hit = ev => { const r = cv.getBoundingClientRect(), g0 = geo(), sx = g0.W / Math.max(1, r.width), sy = g0.W / Math.max(1, r.height), mx = (ev.clientX - r.left) * sx, my = (ev.clientY - r.top) * sy; return { x: (mx - PAD) / g0.S, y: 1 - (my - PAD) / g0.S, g0, mx, my }; };
    const nearest = (p, rad) => { const { px, py } = pts(RT.curveCh); let best = -1, bd = rad; px.forEach((x, i) => { const [cx, cy] = toXY(x, py[i], p.g0); const dd = Math.hypot(cx - p.mx, cy - p.my); if (dd < bd) { bd = dd; best = i; } }); return best; };
    const resetPoint = i => { const { px } = pts(RT.curveCh); setKV(P(RT.curveCh + i + 'y'), lt(), px[i]); commit(); draw(); requestRender(); };
    resetPt.onclick = () => { if (RT.curveSel >= 0) resetPoint(RT.curveSel); };
    const dtap = doubleTap(); let lastPT = 'mouse';
    cv.addEventListener('pointerdown', ev => {
      lastPT = ev.pointerType;
      const p = hit(ev), i = nearest(p, grabR(ev));
      ev.preventDefault();
      if (ev.pointerType !== 'mouse' && dtap(ev, i) && i >= 0) { RT.curveSel = i; resetPoint(i); return; }
      RT.curveSel = i; draw(); if (i < 0) return;
      cv.setPointerCapture(ev.pointerId); RT.curveDrag = i;
      const ch = RT.curveCh, st = pts(ch), ox = st.px[i] - p.x, oy = st.py[i] - p.y; let moved = false;
      const move = mv => {
        const q = hit(mv), { px } = pts(ch);
        if (!moved && Math.hypot(q.mx - p.mx, q.my - p.my) < 2) return; moved = true;
        const lo = i === 0 ? 0 : px[i - 1] + 0.01, hi = i === 4 ? 1 : px[i + 1] - 0.01;
        setKV(P(ch + i + 'x'), lt(), +clamp(q.x + ox, lo, Math.max(lo, hi)).toFixed(4)); setKV(P(ch + i + 'y'), lt(), +clamp(q.y + oy, 0, 1).toFixed(4));
        draw(); requestRender();
      };
      const up = () => { cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); RT.curveDrag = null; if (moved) commit(); draw(); };
      cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    });
    cv.addEventListener('dblclick', ev => {
      if (lastPT !== 'mouse') return; // touch double-taps are handled in pointerdown
      const i = nearest(hit(ev), 20); if (i < 0) return; RT.curveSel = i; resetPoint(i);
    });
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => draw()); ro.observe(cv); }
    RT.insp.push(draw); requestAnimationFrame(draw);
  }
  /* ---------- Gradient Map colour stops (ui: 'gradstops') ----------
   * A preview bar with draggable stop markers, one row per stop (colour · position · remove) and "+ Add color"
   * (up to 16). A new colour goes into the widest gap and takes the colour the gradient already has there, so adding a
   * stop never changes the picture until you edit it. Double-tap / double-click the bar to add a stop at that spot,
   * a marker to remove it. Same maths as the shader (video_effects.js, gradmap). */
  const GM_MAX = 16;
  const hex2rgb = x => { const v = parseInt(String(x).slice(1), 16) || 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
  const rgb2hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
  function rgb2hsvJS([r, g, b]) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0; if (d) hh = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [hh / 6, mx ? d / mx : 0, mx]; }
  function hsv2rgbJS([hh, s2, v]) { const f = n => { const k = (n + hh * 6) % 6; return v - v * s2 * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; }
  function gmRamp(stops, l, interp, space) {
    let lo = -1, hi = 2, il = null, ih = null, mn = null, mx = null;
    stops.forEach(s2 => { if (s2.p <= l && s2.p >= lo) { lo = s2.p; il = s2; } if (s2.p >= l && s2.p < hi) { hi = s2.p; ih = s2; } if (!mn || s2.p < mn.p) mn = s2; if (!mx || s2.p > mx.p) mx = s2; });
    if (!il) return hex2rgb(mn.c); if (!ih) return hex2rgb(mx.c); if (hi - lo < 1e-5) return hex2rgb(il.c);
    let t = (l - lo) / (hi - lo); if (interp > 1.5) t = t < 0.5 ? 0 : 1; else if (interp > 0.5) t = t * t * (3 - 2 * t);
    const a = hex2rgb(il.c), b = hex2rgb(ih.c);
    if (space < 0.5) return a.map((v, k) => v + (b[k] - v) * t);
    const ah = rgb2hsvJS(a), bh = rgb2hsvJS(b), dh = ((bh[0] - ah[0] + 1.5) % 1) - 0.5;
    return hsv2rgbJS([((ah[0] + dh * t) % 1 + 1) % 1, ah[1] + (bh[1] - ah[1]) * t, ah[2] + (bh[2] - ah[2]) * t]);
  }
  function gradStopsEditor(parent, e, def, lt) {
    const P = key => e.p[key] || (e.p[key] = kv(def.params.find(q => q.key === key).def));
    const n = () => clamp(Math.round(evalKV(P('stops'), lt())), 2, GM_MAX);
    const stops = () => { const a = []; for (let i = 1; i <= n(); i++) a.push({ i, c: P('c' + i).v, p: clamp(evalKV(P('p' + i), lt()), 0, 1) }); return a; };
    const opt = k => evalKV(P(k), lt());
    if (RT.gmSel == null) RT.gmSel = -1;
    const wrap = h('div', { class: 'gstops' });
    const cv = h('canvas', { class: 'gstops-cv', title: 'Drag a marker to move a colour · double-tap / double-click the bar to add a colour there, a marker to remove it' });
    const rows = h('div', { class: 'gstops-rows' });
    const addBtn = h('button', { class: 'btn primary gs-add' }, '+ Add color');
    const evenBtn = h('button', { class: 'chip', title: 'Spread the colours evenly from black to white, in their current order' }, 'Even spacing');
    const flipBtn = h('button', { class: 'chip', title: 'Mirror the colour order (first ↔ last)' }, 'Flip order');
    const cnt = h('span', { class: 'hint' });
    wrap.append(h('div', { class: 'gstops-head' }, h('b', null, 'Colors'), cnt), cv, rows, h('div', { class: 'curves-bar' }, addBtn, evenBtn, flipBtn),
      h('div', { class: 'hint' }, 'Left of the bar = dark parts of the picture, right = bright parts. Each colour sits at a position on that scale.'));
    parent.appendChild(wrap);
    const changed = () => { draw(); requestRender(); };
    const rebuild = () => { commit(); renderInspector(); requestRender(); };
    function addStop(at) {
      const N = n(); if (N >= GM_MAX) return toast(`Gradient Map holds up to ${GM_MAX} colours`, 'warn');
      const st = stops(), sorted = st.slice().sort((a, b) => a.p - b.p); let pos = at;
      if (pos == null) { let best = -1, gap = -1; const pts = [0, ...sorted.map(x => x.p), 1]; for (let k = 0; k < pts.length - 1; k++) if (pts[k + 1] - pts[k] > gap) { gap = pts[k + 1] - pts[k]; best = (pts[k] + pts[k + 1]) / 2; } pos = best; }
      const col = rgb2hex(gmRamp(st, pos, opt('interp'), opt('space')));
      e.p['c' + (N + 1)] = kv(col); e.p['p' + (N + 1)] = kv(+pos.toFixed(4)); setKV(P('stops'), lt(), N + 1); RT.gmSel = N + 1; rebuild();
    }
    function removeStop(i) {
      const N = n(); if (N <= 2) return toast('A gradient needs at least 2 colours', 'warn');
      for (let k = i; k < N; k++) { e.p['c' + k] = deep(P('c' + (k + 1))); e.p['p' + k] = deep(P('p' + (k + 1))); }
      setKV(P('stops'), lt(), N - 1); RT.gmSel = -1; rebuild();
    }
    addBtn.onclick = () => addStop(); addBtn.disabled = n() >= GM_MAX;
    evenBtn.onclick = () => { const s2 = stops().sort((a, b) => a.p - b.p); s2.forEach((x, k) => setKV(P('p' + x.i), lt(), +(k / (s2.length - 1)).toFixed(4))); rebuild(); };
    flipBtn.onclick = () => { stops().forEach(x => setKV(P('p' + x.i), lt(), +(1 - x.p).toFixed(4))); rebuild(); };
    cnt.textContent = `${n()} of ${GM_MAX}`;
    const syncRow = [];
    stops().forEach(st => {
      const pv = P('p' + st.i);
      const ci = h('input', { type: 'color', value: st.c, title: 'Colour ' + st.i });
      ci.oninput = () => { P('c' + st.i).v = ci.value; changed(); }; ci.onchange = () => commit();
      const rg = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: st.p, title: 'Position on the brightness scale (0 = black, 1 = white)' });
      const num = h('input', { type: 'number', class: 'num', min: 0, max: 100, step: 0.1, value: (st.p * 100).toFixed(1) });
      const set = v => { setKV(pv, lt(), +clamp(v, 0, 1).toFixed(4)); RT.gmSel = st.i; changed(); sync(); };
      rg.oninput = () => set(+rg.value); rg.onchange = () => commit();
      num.onchange = () => { set((+num.value || 0) / 100); commit(); };
      const x = h('button', { class: 'gs-x', title: 'Remove this colour', disabled: n() <= 2 ? '' : null }, '×'); if (n() <= 2) x.disabled = true;
      x.onclick = () => removeStop(st.i);
      const row = h('div', { class: 'gstop' + (RT.gmSel === st.i ? ' sel' : '') }, ci, h('span', { class: 'gs-n' }, String(st.i)), rg, num, h('span', { class: 'unit' }, '%'), x);
      row.onpointerdown = () => { if (RT.gmSel !== st.i) { RT.gmSel = st.i; rows.querySelectorAll('.gstop').forEach(r => r.classList.toggle('sel', r === row)); draw(); } };
      rows.appendChild(row);
      const sync = () => { const v = clamp(evalKV(pv, lt()), 0, 1); rg.value = v; if (document.activeElement !== num) num.value = (v * 100).toFixed(1); };
      syncRow[st.i] = sync;
    });
    const PADX = 12, BAR = 26;
    const geo = () => { const W = cv.clientWidth || 260; return { W, H: BAR + 24, w: W - PADX * 2 }; };
    function draw() {
      const g0 = geo(), dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(g0.W * dpr)) { cv.width = Math.round(g0.W * dpr); cv.height = Math.round(g0.H * dpr); cv.style.height = g0.H + 'px'; }
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, g0.W, g0.H);
      const st = stops(), it = opt('interp'), sp = opt('space'), rev = opt('reverse') > 0.5;
      for (let x = 0; x < g0.w; x++) { const l = x / Math.max(1, g0.w - 1); g.fillStyle = rgb2hex(gmRamp(st, rev ? 1 - l : l, it, sp)); g.fillRect(PADX + x, 4, 1.5, BAR); }
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.strokeRect(PADX - 0.5, 3.5, g0.w + 1, BAR + 1);
      const big = coarse() ? 1.35 : 1;
      st.forEach(s2 => {
        const x = PADX + (rev ? 1 - s2.p : s2.p) * g0.w, y = BAR + 6, sel = s2.i === RT.gmSel;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - 7 * big, y + 12 * big); g.lineTo(x + 7 * big, y + 12 * big); g.closePath();
        g.fillStyle = s2.c; g.fill(); g.lineWidth = sel ? 2.4 : 1.4; g.strokeStyle = sel ? '#ffd34d' : 'rgba(255,255,255,.85)'; g.stroke();
      });
    }
    const posOf = ev => { const r = cv.getBoundingClientRect(), g0 = geo(), u = (ev.clientX - r.left - PADX) / g0.w; return { u: opt('reverse') > 0.5 ? 1 - u : u, mx: ev.clientX - r.left, my: ev.clientY - r.top, g0 }; };
    const nearestStop = (p, rad) => { let best = -1, bd = rad; const rev = opt('reverse') > 0.5; stops().forEach(s2 => { const x = PADX + (rev ? 1 - s2.p : s2.p) * p.g0.w, d = Math.hypot(x - p.mx, (BAR + 12) - p.my) * 0.6 + Math.abs(x - p.mx) * 0.4; if (d < bd) { bd = d; best = s2.i; } }); return best; };
    const dtap = doubleTap(); let lastPT = 'mouse';
    cv.addEventListener('pointerdown', ev => {
      lastPT = ev.pointerType; ev.preventDefault();
      const p = posOf(ev), i = nearestStop(p, grabR(ev));
      if (ev.pointerType !== 'mouse' && dtap(ev, i)) { if (i > 0) removeStop(i); else addStop(clamp(p.u, 0, 1)); return; }
      RT.gmSel = i; rows.querySelectorAll('.gstop').forEach((r, k) => r.classList.toggle('sel', k + 1 === i)); draw(); if (i < 0) return;
      cv.setPointerCapture(ev.pointerId); const off = evalKV(P('p' + i), lt()) - p.u; let moved = false;
      const move = mv => { const q = posOf(mv); if (!moved && Math.abs(q.mx - p.mx) < 2) return; moved = true; setKV(P('p' + i), lt(), +clamp(q.u + off, 0, 1).toFixed(4)); if (syncRow[i]) syncRow[i](); changed(); };
      const up = () => { cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); if (moved) commit(); draw(); };
      cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    });
    cv.addEventListener('dblclick', ev => { if (lastPT !== 'mouse') return; const p = posOf(ev), i = nearestStop(p, 20); if (i > 0) removeStop(i); else addStop(clamp(p.u, 0, 1)); });
    RT.insp.push(() => { draw(); syncRow.forEach(f => f && f()); }); requestAnimationFrame(draw);
  }
  /* ---------- Deform presets (ui: 'deform'), named like the VEGAS Pro Deform presets ---------- */
  const DEFORM_KEYS = ['sqL', 'sqR', 'sqT', 'sqB', 'shH', 'shV', 'cuL', 'cuR', 'cuT', 'cuB'];
  const DEFORM_PRESETS = {
    'No deformation': {}, 'Squeeze Top': { sqT: 1 }, 'Squeeze Bottom': { sqB: 1 }, 'Squeeze Left': { sqL: 1 }, 'Squeeze Right': { sqR: 1 },
    'Stretch Top': { sqT: -1 }, 'Stretch Bottom': { sqB: -1 }, 'Perspective (keystone)': { sqT: 0.5 }, 'Shear Left': { shH: 0.4 }, 'Shear Right': { shH: -0.4 },
    'Shear Up': { shV: -0.4 }, 'Shear Down': { shV: 0.4 }, 'Curve Top': { cuT: 1 }, 'Curve Bottom': { cuB: 1 }, 'Curve Left': { cuL: 1 }, 'Curve Right': { cuR: 1 },
    'Arch (bend up)': { cuT: 1, cuB: -1 }, 'Bulge': { cuT: 0.8, cuB: 0.8, cuL: 0.8, cuR: 0.8 }, 'Pinch': { cuT: -0.8, cuB: -0.8, cuL: -0.8, cuR: -0.8 },
    'Flag': { cuT: 0.6, cuB: -0.6, shV: 0.15 }, 'Squeeze All Sides': { sqT: 1, sqB: 1, sqL: 1, sqR: 1 }
  };
  function deformPresets(parent, e, def, lt) {
    const P = key => e.p[key] || (e.p[key] = kv(def.params.find(q => q.key === key).def));
    const sel = h('select', { class: 'mini', title: 'Deform presets' }, h('option', { value: '' }, 'Presets…'), Object.keys(DEFORM_PRESETS).map(n => h('option', { value: n }, n)));
    sel.onchange = () => { const pr = DEFORM_PRESETS[sel.value]; if (!pr) return; DEFORM_KEYS.forEach(k => { const pv = P(k); pv.k = []; pv.v = pr[k] || 0; }); const a = P('amount'); a.k = []; a.v = 1; sel.value = ''; commit(); renderInspector(); requestRender(); };
    parent.appendChild(h('div', { class: 'curves-bar' }, sel, h('span', { class: 'hint' }, 'Amount scales all of it · negative = opposite direction')));
  }
  /* ---------- Vibrato pitch graph editor (audio FX, ui: 'pitchgraph') ----------
   * One cycle of pitch movement: x = position in the cycle (0…1), y = semitones (−24…+24). Drag points (Shift = whole
   * semitones), double-click empty space to add a point, double-click a point to remove it. First and last points stay at
   * the cycle start / end and share their height, so the cycle loops seamlessly. Drawn with the same maths as the DSP. */
  const VIB_PRESETS = {
    'Sine ±1 st (classic)': [[0, 0], [0.25, 1], [0.5, 0], [0.75, -1], [1, 0]],
    'Sine ±0.5 st (subtle)': [[0, 0], [0.25, 0.5], [0.5, 0], [0.75, -0.5], [1, 0]],
    'Sine ±3 st (wide)': [[0, 0], [0.25, 3], [0.5, 0], [0.75, -3], [1, 0]],
    'Triangle ±2 st': [[0, 0], [0.25, 2], [0.75, -2], [1, 0]],
    'Trill (whole tone — use Stepped)': [[0, -1], [0.5, 1], [1, -1]],
    'Octave jump ±12 st (use Stepped)': [[0, -12], [0.5, 12], [1, -12]],
    'Extreme ±24 st': [[0, 0], [0.25, 24], [0.5, 0], [0.75, -24], [1, 0]],
    'Rise and fall': [[0, -1], [0.7, 1.5], [1, -1]],
    'Flat (no vibrato)': [[0, 0], [1, 0]]
  };
  function vibCurve(pts, stepped) { // semitones at 256 points across the cycle — same interpolation as the worklet
    let P = pts.map(q => [clamp(+q[0] || 0, 0, 1), clamp(+q[1] || 0, -24, 24)]).sort((a, b) => a[0] - b[0]);
    if (P.length > 1 && P[P.length - 1][0] >= 1 - 1e-6) P = P.slice(0, -1);
    const m = P.length, out = [];
    for (let i = 0; i <= 256; i++) {
      const u = (i % 256) / 256; let a = m - 1; for (let q = 0; q < m; q++) if (P[q][0] <= u) a = q;
      const b = (a + 1) % m, xa = P[a][0], xb = P[b][0] + (b <= a ? 1 : 0), uu = u < xa ? u + 1 : u, w = xb > xa ? (uu - xa) / (xb - xa) : 0;
      if (stepped) { out.push(P[a][1]); continue; }
      const ym = P[(a - 1 + m) % m][1], y0 = P[a][1], y1 = P[b][1], y2 = P[(b + 1) % m][1], w2 = w * w, w3 = w2 * w;
      out.push(clamp(0.5 * (2 * y0 + (-ym + y1) * w + (2 * ym - 5 * y0 + 4 * y1 - y2) * w2 + (-ym + 3 * y0 - 3 * y1 + y2) * w3), -24, 24));
    }
    return out;
  }

  /* ---------- VST Plugin Editors: Buffer Overdrive (DFX) & Octaver12B ---------- */
  function vstBufferOverdriveEditor(pb, c, e, def) {
    const g = key => e.p[key] == null ? (e.p[key] = key === 'mix' ? (def.mixDef == null ? 100 : def.mixDef) : def.params.find(q => q.key === key).def) : e.p[key];
    const set = (key, val, fin) => { e.p[key] = val; liveFx(c, e); if (fin) commit(); };
    const WAVES = ['∿', '△', '⊓', '◿', '◺', '⋀', '⊓⊔'];
    const wrap = h('div', { class: 'vst-bo' });
    const top = h('div', { class: 'vst-bo-top' },
      h('span', null, 'BUFFER OVERRIDE · destroy fx'),
      h('span', { class: 'vst-bo-led' }, h('i', null), 'DC 5V'));
    const lcdSize = h('div', { class: 'vst-bo-lcd' }, '');
    const lcdDiv = h('div', { class: 'vst-bo-lcd' }, '');
    const lcdTempo = h('div', { class: 'vst-bo-lcd' }, '');
    const lcdSmooth = h('div', { class: 'vst-bo-lcd' }, '');
    const lcdMix = h('div', { class: 'vst-bo-lcd' }, '');

    const pad = h('div', { class: 'vst-bo-pad', title: 'Drag X = Divisor · Y = Buffer Size' });
    const cross = h('div', { class: 'vst-bo-cross' });
    pad.appendChild(cross);

    const btnInt = h('button', { class: 'vst-bo-btn' }, 'BUFFER INTERRUPT');
    const btnSync = h('button', { class: 'vst-bo-btn' }, 'BUFFER TEMPO SYNC');
    const syncBtns = () => {
      btnInt.classList.toggle('on', !!g('interrupt'));
      btnSync.classList.toggle('on', !!g('tempoSync'));
    };
    btnInt.onclick = () => { set('interrupt', g('interrupt') ? 0 : 1, true); syncBtns(); };
    btnSync.onclick = () => { set('tempoSync', g('tempoSync') ? 0 : 1, true); syncBtns(); };

    const updReadout = () => {
      const sz = +g('sizeMs'), dv = +g('divisor');
      lcdSize.textContent = sz.toFixed(1) + ' ms / BUF';
      lcdDiv.textContent = dv.toFixed(2) + ' DIV';
      lcdTempo.textContent = (+g('tempo')).toFixed(2) + ' BPM';
      lcdSmooth.textContent = (+g('smooth')).toFixed(1) + '%';
      lcdMix.textContent = Math.round(+g('mix')) + '%';
      const nx = clamp((dv - 1) / 63, 0, 1), ny = clamp((sz - 1) / 999, 0, 1);
      cross.style.left = (nx * 100) + '%';
      cross.style.top = ((1 - ny) * 100) + '%';
      syncBtns();
    };
    pad.addEventListener('pointerdown', ev => {
      ev.preventDefault(); pad.setPointerCapture(ev.pointerId);
      const mv = e2 => {
        const r = pad.getBoundingClientRect();
        const nx = clamp((e2.clientX - r.left) / Math.max(1, r.width), 0, 1);
        const ny = clamp(1 - (e2.clientY - r.top) / Math.max(1, r.height), 0, 1);
        set('divisor', +(1 + nx * 63).toFixed(2), false);
        set('sizeMs', +(1 + ny * 999).toFixed(1), false);
        updReadout();
      };
      const up = () => { pad.removeEventListener('pointermove', mv); pad.removeEventListener('pointerup', up); commit(); };
      pad.addEventListener('pointermove', mv); pad.addEventListener('pointerup', up);
      mv(ev);
    });

    const mkSlider = (lbl, key, min, max, step, lcd) => {
      const inp = h('input', { type: 'range', min, max, step, value: g(key) });
      inp.oninput = () => { set(key, +inp.value, false); updReadout(); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-bo-sl' }, h('span', null, lbl), inp, lcd);
    };

    const mkLfo = (title, shapeKey, rateKey, depthKey, syncKey) => {
      const mod = h('div', { class: 'vst-bo-mod' }, h('h5', null, title));
      const wrow = h('div', { class: 'vst-bo-waves' });
      const wbs = WAVES.map((sym, idx) => {
        const b = h('button', { class: 'vst-bo-w' + ((g(shapeKey) | 0) === idx ? ' on' : '') }, sym);
        b.onclick = () => { set(shapeKey, idx, true); wbs.forEach((x, j) => x.classList.toggle('on', j === idx)); };
        wrow.appendChild(b); return b;
      });
      const sb = h('button', { class: 'vst-bo-btn' + (g(syncKey) ? ' on' : '') }, 'TEMPO SYNC LFO');
      sb.onclick = () => { set(syncKey, g(syncKey) ? 0 : 1, true); sb.classList.toggle('on', !!g(syncKey)); };
      const rLcd = h('div', { class: 'vst-bo-lcd' }, (+g(rateKey)).toFixed(2) + ' Hz');
      const dLcd = h('div', { class: 'vst-bo-lcd' }, Math.round(+g(depthKey)) + '%');
      const rIn = h('input', { type: 'range', min: 0.05, max: 30, step: 0.01, value: g(rateKey) });
      rIn.oninput = () => { set(rateKey, +rIn.value, false); rLcd.textContent = (+rIn.value).toFixed(2) + ' Hz'; };
      rIn.onchange = () => commit();
      const dIn = h('input', { type: 'range', min: 0, max: 100, step: 1, value: g(depthKey) });
      dIn.oninput = () => { set(depthKey, +dIn.value, false); dLcd.textContent = Math.round(+dIn.value) + '%'; };
      dIn.onchange = () => commit();
      mod.append(wrow, sb,
        h('div', { class: 'vst-bo-sl' }, h('span', null, 'RATE'), rIn, rLcd),
        h('div', { class: 'vst-bo-sl' }, h('span', null, 'DEPTH'), dIn, dLcd));
      return mod;
    };

    const leftCol = h('div', { class: 'vst-bo-mod' },
      h('h5', null, 'BUFFER'), btnInt,
      mkSlider('TEMPO', 'tempo', 40, 300, 0.1, lcdTempo),
      mkLfo('DIVISOR LFO', 'divLfoShape', 'divLfoRate', 'divLfoDepth', 'divLfoSync'));
    const midCol = h('div', { class: 'vst-bo-pad-wrap' },
      h('div', { class: 'vst-bo-tape' }, 'SIZE ↕ · DIVISOR ↔'),
      pad,
      h('div', { style: 'display:flex;gap:4px;width:100%;justify-content:space-between' }, lcdDiv, lcdSize));
    const rightCol = h('div', { class: 'vst-bo-mod' },
      h('h5', null, 'OUTPUT'), btnSync,
      mkSlider('SMOOTH', 'smooth', 0, 100, 0.1, lcdSmooth),
      mkSlider('WET', 'mix', 0, 100, 1, lcdMix),
      mkLfo('BUFFER SIZE LFO', 'sizeLfoShape', 'sizeLfoRate', 'sizeLfoDepth', 'sizeLfoSync'));

    wrap.append(top, h('div', { class: 'vst-bo-grid' }, leftCol, midCol, rightCol));
    pb.appendChild(wrap);
    updReadout();
  }

  function vstOctaver12bEditor(pb, c, e, def) {
    const g = key => e.p[key] == null ? (e.p[key] = def.params.find(q => q.key === key).def) : e.p[key];
    const set = (key, val, fin) => { e.p[key] = val; liveFx(c, e); if (fin) commit(); };
    const PRESETS = {
      'Crazy': { inLvl: 80, octDown: 55, octUp: 30, mode: 0 },
      'Sub Bass (-12)': { inLvl: 65, octDown: 95, octUp: 0, mode: 0 },
      '12-String (+12)': { inLvl: 85, octDown: 0, octUp: 65, mode: 0 },
      'Full Octave Stack': { inLvl: 75, octDown: 75, octUp: 60, mode: 2 },
      'Synth Ring (X)': { inLvl: 50, octDown: 80, octUp: 70, mode: 1 }
    };
    const wrap = h('div', { class: 'vst-oct' });
    const preSel = h('select', { class: 'mini', style: 'flex:1' },
      Object.keys(PRESETS).map(k => h('option', { value: k }, k)));
    const bar = h('div', { class: 'vst-oct-bar' },
      h('span', { style: 'font-weight:700;color:#8ad8f0' }, 'VST'),
      preSel);

    const dnBar = h('i', { style: 'background:#ff453a;width:55%' });
    const upBar = h('i', { style: 'background:#3de066;width:30%' });
    const mNames = [['∿', 0], ['✕', 1], ['⊓', 2]];
    const mBtns = mNames.map(([sym, idx]) => {
      const b = h('button', { class: 'vst-oct-mbtn' + ((g('mode') | 0) === idx ? ' on' : '') },
        h('span', null, sym), h('span', null, idx === 0 ? 'SINE' : idx === 1 ? 'MULT' : 'SQ'));
      b.onclick = () => { set('mode', idx, true); mBtns.forEach((x, j) => x.classList.toggle('on', j === idx)); };
      return b;
    });
    const modesBox = h('div', { class: 'vst-oct-modes' },
      ...mBtns,
      h('div', { class: 'vst-oct-ind' },
        h('div', null, h('span', null, '-12'), dnBar),
        h('div', null, h('span', null, '+12'), upBar)));

    const faders = {};
    const mkFader = (lbl, key) => {
      const inp = h('input', { type: 'range', min: 0, max: 100, step: 1, value: g(key) });
      const valEl = h('span', { style: 'text-align:right' }, Math.round(g(key)) + '%');
      const sync = () => {
        inp.value = g(key);
        valEl.textContent = Math.round(g(key)) + '%';
        dnBar.style.width = Math.round(g('octDown')) + '%';
        upBar.style.width = Math.round(g('octUp')) + '%';
      };
      inp.oninput = () => { set(key, +inp.value, false); sync(); };
      inp.onchange = () => commit();
      faders[key] = sync;
      return h('div', { class: 'vst-oct-fader' }, h('span', null, lbl), h('span', null, '−'), inp, h('span', null, '+'), valEl);
    };

    preSel.onchange = () => {
      const pr = PRESETS[preSel.value]; if (!pr) return;
      Object.keys(pr).forEach(k => set(k, pr[k], false));
      mBtns.forEach((x, j) => x.classList.toggle('on', j === (pr.mode | 0)));
      Object.values(faders).forEach(fn => fn());
      commit();
    };

    const face = h('div', { class: 'vst-oct-face' },
      h('div', { class: 'vst-oct-ttl' }, h('span', null, 'OCTAVER-12B'), h('span', { style: 'font-size:10px;opacity:.65' }, 'TB')),
      mkFader('IN', 'inLvl'),
      mkFader('-12', 'octDown'),
      mkFader('+12', 'octUp'));

    const mtrIn = h('div', { class: 'vst-oct-mtr' }, h('span', null, 'IN'), h('div', { class: 'vst-oct-led' }), h('span', null, '0.0'));
    const mtrOut = h('div', { class: 'vst-oct-mtr' }, h('span', null, 'OUT'), h('div', { class: 'vst-oct-led' }), h('span', null, '0.0'));

    wrap.append(bar, h('div', { class: 'vst-oct-body' }, mtrIn, modesBox, face, mtrOut));
    pb.appendChild(wrap);
  }


  function vstMonstaChorusEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const wrap = h('div', { class: 'vst-mc' },
      h('div', { class: 'vst-mc-hd' }, h('b', null, 'MONSTACHORUS'), h('small', null, 'BETABUGSAUDIO.COM')));
    const mk = (lbl, k, max) => {
      const dial = h('div', { class: 'vst-mc-dial' }, (+g(k)).toFixed(1));
      const inp = h('input', { type: 'range', min: 0, max, step: 0.1, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); dial.textContent = (+inp.value).toFixed(1); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-mc-k' }, h('span', null, lbl), dial, inp);
    };
    wrap.appendChild(h('div', { class: 'vst-mc-row' }, mk('DEPTH', 'depth', 13), mk('SPEED', 'speed', 13), mk('MIXTURE', 'mixture', 10)));
    pb.appendChild(wrap);
  }

  function vstCannabisVocoderEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const lcd = h('div', { class: 'vst-cv-lcd' }, '');
    const upd = () => {
      lcd.innerHTML = `<span>${g('mode') ? 'GROOVE' : 'VOICE'}</span><span>Oct ${g('octave') >= 0 ? '+' : ''}${g('octave')} · Semi ${g('semitone')}</span><span>Atk ${g('attack')}ms</span>`;
    };
    const mk = (lbl, k, min, max, step, suf) => {
      const val = h('b', null, g(k) + (suf || ''));
      const inp = h('input', { type: 'range', min, max, step, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); val.textContent = inp.value + (suf || ''); upd(); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-cv-box' }, h('div', { style: 'display:flex;justify-content:space-between' }, h('span', null, lbl), val), inp);
    };
    const mBtn = h('button', { class: 'vst-bo-btn', style: 'background:#84b85c;color:#0e1f06;border-color:#1e330f' }, g('mode') ? 'Mode: Groove' : 'Mode: Voice');
    mBtn.onclick = () => { const nv = g('mode') ? 0 : 1; set('mode', nv, true); mBtn.textContent = nv ? 'Mode: Groove' : 'Mode: Voice'; upd(); };
    const wrap = h('div', { class: 'vst-cv' },
      h('div', { class: 'vst-cv-hd' }, h('span', null, 'CANNABIS VOCODER'), mBtn),
      lcd,
      h('div', { class: 'vst-cv-grid' },
        mk('Octave', 'octave', -2, 2, 1, ' oct'),
        mk('Semitone', 'semitone', -12, 12, 1, ' st'),
        mk('Attack', 'attack', 1, 200, 1, ' ms'),
        mk('Original', 'original', 0, 100, 1, '%')));
    upd();
    pb.appendChild(wrap);
  }

  function vstRoboVoiceEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = k === 'mix' ? (def.mixDef == null ? 100 : def.mixDef) : def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const lcd = h('div', { class: 'vst-rv-lcd' }, '');
    const upd = () => { lcd.innerHTML = `<span>${(+g('bw')).toFixed(1)}</span><span>${(+g('dec')).toFixed(1)}</span><span>${(+g('noise')).toFixed(1)}</span>`; };
    const mLabels = ['Saw', 'Pulse', 'Noise'];
    const mBtns = mLabels.map((lbl, idx) => {
      const b = h('div', { class: 'vst-rv-m' + ((g('mode') | 0) === idx ? ' on' : '') }, h('i', null), h('span', null, lbl));
      b.onclick = () => { set('mode', idx, true); mBtns.forEach((x, j) => x.classList.toggle('on', j === idx)); };
      return b;
    });
    const mk = (lbl, k, min, max, step) => {
      const inp = h('input', { type: 'range', min, max, step, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); upd(); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-rv-k' }, h('div', null, lbl), inp);
    };
    const wrap = h('div', { class: 'vst-rv' },
      h('div', { class: 'vst-rv-top' }, lcd, h('div', { class: 'vst-rv-modes' }, h('span', { style: 'font-size:9px;color:#0e1e2b' }, 'Robo voice'), ...mBtns)),
      h('div', { class: 'vst-rv-knobs' },
        mk('BW', 'bw', 0.5, 10, 0.1),
        mk('DEC', 'dec', 0.1, 10, 0.1),
        mk('NOISE', 'noise', 0, 10, 0.1),
        mk('D/W', 'mix', 0, 100, 1)));
    upd();
    pb.appendChild(wrap);
  }

  function vstIlFlangusEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const cols = [
      ['ORD', 'ord', 1, 8, 1], ['DEPTH', 'depth', 0, 100, 1], ['SPD', 'spd', 0, 100, 1], ['DEL', 'del', 0, 100, 1],
      ['SPRD', 'sprd', 0, 100, 1], ['CROSS', 'cross', -100, 100, 1], ['DRY', 'dry', -100, 100, 1], ['WET', 'wet', -100, 100, 1]
    ];
    const row = h('div', { class: 'vst-fl-row' }, cols.map(([lbl, k, mn, mx, st]) => {
      const val = h('span', null, String(Math.round(g(k))));
      const inp = h('input', { type: 'range', min: mn, max: mx, step: st, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); val.textContent = String(Math.round(+inp.value)); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-fl-ch' }, val, inp, h('span', null, lbl));
    }));
    pb.appendChild(h('div', { class: 'vst-fl' }, h('div', { class: 'vst-fl-hd' }, h('span', null, 'IL FLANGUS'), h('span', null, '8-VOICE STEREO FLANGER')), row));
  }


  function vstCmtBitcrusherEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const dryInp = h('input', { type: 'range', min: 0, max: 100, step: 1, value: g('dry'), style: 'width:64px' });
    const dryNum = h('span', { class: 'vst-cmt-num', style: 'min-width:28px' }, String(Math.round(g('dry'))));
    dryInp.oninput = () => { set('dry', +dryInp.value, false); dryNum.textContent = String(Math.round(+dryInp.value)); };
    dryInp.onchange = () => commit();
    const types = ['Fold', 'Clip', 'Tanh', 'Asym'];
    const tBtns = types.map((lbl, idx) => {
      const b = h('button', { class: 'vst-cmt-t' + ((g('dtype') | 0) === idx ? ' on' : ''), title: lbl }, String(idx + 1));
      b.onclick = () => { set('dtype', idx, true); tBtns.forEach((x, j) => x.classList.toggle('on', j === idx)); };
      return b;
    });
    const sl = (lbl, k, mn, mx, st, suf) => {
      const num = h('span', { class: 'vst-cmt-num' }, (+g(k)).toFixed(st < 1 ? 1 : 0) + suf);
      const inp = h('input', { type: 'range', min: mn, max: mx, step: st, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); num.textContent = (+inp.value).toFixed(st < 1 ? 1 : 0) + suf; };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-cmt-row' }, h('span', null, lbl), inp, num);
    };
    const wrap = h('div', { class: 'vst-cmt' },
      h('div', { class: 'vst-cmt-top' }, h('span', null, 'CMT BITCRUSHER juce'), h('div', { style: 'display:flex;align-items:center;gap:5px' }, h('span', null, 'dry (%)'), dryInp, dryNum)),
      h('div', { class: 'vst-cmt-body' },
        h('div', { class: 'vst-cmt-types' }, h('span', { style: 'font:700 10px monospace;margin-right:4px' }, 'DISTORTION TYPE'), ...tBtns),
        sl('DRIVE', 'drive', 0, 36, 0.1, ' dB'),
        sl('BIT-DEPTH', 'bits', 1, 16, 0.1, ' bits'),
        sl('DOWNSAMPLING', 'down', 1, 64, 1, ' x'),
        sl('TRIM', 'trim', -24, 12, 0.1, ' dB')));
    pb.appendChild(wrap);
  }

  function vstCesiumEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const mk = (lbl, k, mn, mx, st, suf) => {
      const led = h('span', { class: 'vst-ces-led' }, (+g(k)).toFixed(st < 1 ? 2 : 0) + (suf || ''));
      const inp = h('input', { type: 'range', min: mn, max: mx, step: st, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); led.textContent = (+inp.value).toFixed(st < 1 ? 2 : 0) + (suf || ''); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-ces-box' }, h('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, h('span', null, lbl), led), inp);
    };
    const mkTgl = (lbl, k) => {
      const b = h('button', { class: 'vst-bo-btn' + (g(k) ? ' on' : '') }, lbl + (g(k) ? ': ON' : ': OFF'));
      b.onclick = () => { const nv = g(k) ? 0 : 1; set(k, nv, true); b.classList.toggle('on', !!nv); b.textContent = lbl + (nv ? ': ON' : ': OFF'); };
      return b;
    };
    const shps = ['Sine', 'Tri', 'Organic'];
    const shpBtn = h('button', { class: 'vst-bo-btn' }, 'Wave: ' + (shps[g('shape') | 0] || 'Sine'));
    shpBtn.onclick = () => { const nv = ((g('shape') | 0) + 1) % 3; set('shape', nv, true); shpBtn.textContent = 'Wave: ' + shps[nv]; };
    const wrap = h('div', { class: 'vst-ces' },
      h('div', { class: 'vst-ces-hd' }, mkTgl('THICK', 'thick'), h('div', { class: 'vst-ces-vu' }, 'CESIUM'), mkTgl('INVERT', 'invert')),
      h('div', { class: 'vst-ces-grid' },
        mk('Delay', 'delay', 1, 35, 0.1, 'ms'),
        mk('Rate', 'rate', 0.05, 8, 0.05, 'Hz'),
        mk('Depth', 'depth', 0, 100, 1, '%'),
        mk('Mix', 'mix', 0, 100, 1, '%'),
        mk('Fdbk', 'fdbk', 0, 90, 1, '%'),
        mk('Tone', 'tone', 0, 100, 1, '%'),
        mk('Width', 'width', 0, 100, 1, '%'),
        mk('Out', 'out', -12, 12, 0.1, 'dB'),
        h('div', { class: 'vst-ces-box', style: 'justify-content:center' }, shpBtn)));
    pb.appendChild(wrap);
  }

  function vstPuppySnugglesEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const shps = ['Sine', 'Triangle', 'Square', 'Vintage Bias'];
    const shpBtn = h('button', { class: 'vst-bo-btn', style: 'background:#9c6244;color:#fff;border-color:#59301b' }, shps[g('shape') | 0] || 'Vintage Bias');
    shpBtn.onclick = () => { const nv = ((g('shape') | 0) + 1) % 4; set('shape', nv, true); shpBtn.textContent = shps[nv]; };
    const mk = (lbl, k, mn, mx, st, suf) => {
      const val = h('span', null, (+g(k)).toFixed(st < 1 ? 1 : 0) + suf);
      const inp = h('input', { type: 'range', min: mn, max: mx, step: st, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); val.textContent = (+inp.value).toFixed(st < 1 ? 1 : 0) + suf; };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-pup-card' }, h('div', { style: 'display:flex;justify-content:space-between' }, h('span', null, lbl), val), inp);
    };
    pb.appendChild(h('div', { class: 'vst-pup' },
      h('div', { class: 'vst-pup-hd' }, h('span', null, '🐾 PUPPY SNUGGLES · Tremolo'), shpBtn),
      h('div', { class: 'vst-pup-grid' },
        mk('Speed', 'speed', 0.2, 16, 0.1, ' Hz'),
        mk('Depth', 'depth', 0, 100, 1, '%'),
        mk('Swamp (Drive+Tone)', 'swamp', 0, 100, 1, '%'),
        mk('Output', 'out', 0, 150, 1, '%'))));
  }

  function vstCowDelayEditor(pb, c, e, def) {
    const g = k => e.p[k] == null ? (e.p[k] = def.params.find(q => q.key === k).def) : e.p[k];
    const set = (k, v, fin) => { e.p[k] = v; liveFx(c, e); if (fin) commit(); };
    const modes = ['LP', 'HP', 'BP'];
    const orb = h('button', { class: 'vst-cd-orb', title: 'Filter Mode (LP/HP/BP)' }, modes[g('fmode') | 0] || 'LP');
    orb.onclick = () => { const nv = ((g('fmode') | 0) + 1) % 3; set('fmode', nv, true); orb.textContent = modes[nv]; };
    const cols = [
      ['Vol', 'volume', 0, 150, 1, 1], ['Cut', 'cutoff', 80, 14000, 10, 1], ['Reso', 'reso', 0, 100, 1, 1],
      ['Delay', 'delay', 10, 2000, 1, 0], ['FB', 'fb', 0, 96, 1, 0], ['Thr', 'thresh', 1, 100, 1, 0],
      ['Len', 'length', 10, 1000, 1, 0], ['Pan', 'pan', -100, 100, 1, 0], ['Wet', 'wet', 0, 100, 1, 0]
    ];
    const row = h('div', { class: 'vst-cd-row' }, cols.map(([lbl, k, mn, mx, st, pk]) => {
      const val = h('span', null, String(Math.round(g(k))));
      const inp = h('input', { type: 'range', min: mn, max: mx, step: st, value: g(k) });
      inp.oninput = () => { set(k, +inp.value, false); val.textContent = String(Math.round(+inp.value)); };
      inp.onchange = () => commit();
      return h('div', { class: 'vst-cd-ch' + (pk ? ' pk' : '') }, val, inp, h('span', null, lbl));
    }));
    pb.appendChild(h('div', { class: 'vst-cd' },
      h('div', { class: 'vst-cd-hd' }, h('b', null, 'CowDelay'), orb, h('small', { style: 'background:rgba(255,255,255,.85);padding:1px 5px;border-radius:3px' }, 'a Tobybear Production')),
      row));
  }

  function pitchGraphEditor(parent, c, e, def) {
    if (!Array.isArray(e.p.graph) || e.p.graph.length < 2) e.p.graph = JSON.parse(JSON.stringify(def.params.find(q => q.key === 'graph').def));
    const G = () => e.p.graph;
    const wrap = h('div', { class: 'pgraph' });
    const cv = h('canvas', { class: 'pgraph-cv' });
    const read = h('div', { class: 'pgraph-read' }, '');
    const preset = h('select', { class: 'mini', title: 'Pitch graph presets' }, h('option', { value: '' }, 'Presets…'), Object.keys(VIB_PRESETS).map(n => h('option', { value: n }, n)));
    const scaleSel = h('select', { class: 'mini', title: 'Vertical zoom of the graph' }, [2, 6, 12, 24].map(v => h('option', { value: v }, `±${v} st view`)));
    const fitScale = () => { const mx = Math.max(0, ...G().map(q => Math.abs(q[1]))); return String([2, 6, 12, 24].find(r => r >= mx) || 24); };
    RT.pgZoom = RT.pgZoom || new WeakMap(); RT.pgDraw = RT.pgDraw || new WeakMap();
    scaleSel.value = RT.pgZoom.get(e) || fitScale();
    wrap.append(h('div', { class: 'pgraph-head' }, h('b', null, 'Pitch graph'), h('span', { class: 'hint' }, 'one cycle · semitones')), cv, read,
      h('div', { class: 'curves-bar' }, preset, scaleSel),
      h('div', { class: 'hint' }, 'Drag points (Shift = whole semitones) · double-click or double-tap to add or remove a point. The pitch swings around the original note.'));
    parent.appendChild(wrap);
    const PADL = 34, PADR = 12, PADT = 14, PADB = 18;
    const range = () => +scaleSel.value || 24;
    const geo = () => { const W = cv.clientWidth || 280, H = coarse() ? 210 : 170; return { W, H, gw: W - PADL - PADR, gh: H - PADT - PADB }; };
    const X = (x, g) => PADL + x * g.gw, Y = (y, g) => PADT + (1 - (y + range()) / (2 * range())) * g.gh;
    let sel = -1, drag = -1;
    const send = () => { liveFx(c, e); };
    function draw() {
      const g = geo(), dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(g.W * dpr)) { cv.width = Math.round(g.W * dpr); cv.height = Math.round(g.H * dpr); cv.style.height = g.H + 'px'; }
      const x2 = cv.getContext('2d'); x2.setTransform(dpr, 0, 0, dpr, 0, 0); x2.clearRect(0, 0, g.W, g.H);
      x2.fillStyle = 'rgba(0,0,0,.25)'; x2.fillRect(PADL, PADT, g.gw, g.gh);
      const R = range(), step = R <= 2 ? 1 : R <= 6 ? 2 : R <= 12 ? 6 : 12;
      x2.font = '10px system-ui, sans-serif'; x2.textAlign = 'right'; x2.textBaseline = 'middle';
      for (let v = -R; v <= R + 1e-9; v += step) {
        const yy = Y(v, g); x2.strokeStyle = v === 0 ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.08)'; x2.beginPath(); x2.moveTo(PADL, yy); x2.lineTo(PADL + g.gw, yy); x2.stroke();
        x2.fillStyle = 'rgba(255,255,255,.55)'; x2.fillText((v > 0 ? '+' : '') + v, PADL - 4, yy);
      }
      x2.textAlign = 'center'; x2.textBaseline = 'alphabetic';
      for (let q = 0; q <= 4; q++) { const xx = X(q / 4, g); x2.strokeStyle = 'rgba(255,255,255,.08)'; x2.beginPath(); x2.moveTo(xx, PADT); x2.lineTo(xx, PADT + g.gh); x2.stroke(); x2.textAlign = q === 4 ? 'right' : q === 0 ? 'left' : 'center'; x2.fillText(q === 0 ? '0' : q === 4 ? '1 cycle' : (q / 4).toString(), xx, g.H - 3); }
      const vals = vibCurve(G(), (e.p.style | 0) === 1);
      x2.save(); x2.beginPath(); x2.rect(PADL, PADT, g.gw, g.gh); x2.clip();
      x2.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#22c3a6'; x2.lineWidth = 2; x2.beginPath();
      vals.forEach((v, i) => { const xx = X(i / 256, g), yy = Y(v, g); if (i) x2.lineTo(xx, yy); else x2.moveTo(xx, yy); }); x2.stroke(); x2.restore();
      const pr = coarse() ? 6.5 : 4.5;
      G().forEach((q, i) => { const xx = X(q[0], g), yy = Y(clamp(q[1], -R, R), g), end = i === 0 || i === G().length - 1;
        x2.fillStyle = i === sel ? '#ffd34d' : '#111'; x2.strokeStyle = '#ffd34d'; x2.lineWidth = 1.6; x2.beginPath();
        if (end) x2.rect(xx - pr, yy - pr, pr * 2, pr * 2); else x2.arc(xx, yy, pr, 0, 7); x2.fill(); x2.stroke(); });
      const q = G()[sel]; read.textContent = q ? `Point ${sel + 1}: ${(q[0] * 100).toFixed(0)}% of the cycle · ${(q[1] > 0 ? '+' : '') + q[1].toFixed(2)} st` : `Range of the graph: ${Math.min(...vals).toFixed(2)} … +${Math.max(...vals).toFixed(2)} st`;
    }
    // x / y NOT clamped here, so the grab offset survives dragging past the edges
    const hit = ev => { const r = cv.getBoundingClientRect(), g = geo(); const mx = ev.clientX - r.left, my = ev.clientY - r.top; return { g, mx, my, x: (mx - PADL) / g.gw, y: ((1 - (my - PADT) / g.gh) * 2 - 1) * range() }; };
    const nearest = (p, rad) => { let best = -1, bd = rad; G().forEach((q, i) => { const d = Math.hypot(X(q[0], p.g) - p.mx, Y(clamp(q[1], -range(), range()), p.g) - p.my); if (d < bd) { bd = d; best = i; } }); return best; };
    const addOrRemove = (p, i) => {
      const pts = G();
      if (i > 0 && i < pts.length - 1) { pts.splice(i, 1); sel = -1; }
      else if (i < 0 && p.x > 0.005 && p.x < 0.995) { const y = clamp(Math.round(p.y * 20) / 20, -24, 24); let k = pts.findIndex(q => q[0] > p.x); if (k < 0) k = pts.length - 1; pts.splice(k, 0, [p.x, y]); sel = k; }
      else return;
      commit(); draw(); send();
    };
    const dtap = doubleTap(); let lastPT = 'mouse';
    cv.addEventListener('pointerdown', ev => {
      lastPT = ev.pointerType;
      const p = hit(ev), i = nearest(p, ev.pointerType === 'mouse' ? 16 : 36);
      ev.preventDefault();
      if (ev.pointerType !== 'mouse' && dtap(ev, i)) { addOrRemove(p, i); return; }
      sel = i; draw(); if (i < 0) return;
      cv.setPointerCapture(ev.pointerId); drag = i;
      const q0 = G()[i], ox = q0[0] - p.x, oy = q0[1] - p.y; let moved = false;
      const move = mv => {
        const q = hit(mv), pts = G(), last = pts.length - 1;
        if (!moved && Math.hypot(q.mx - p.mx, q.my - p.my) < 2) return; moved = true;
        const yr = clamp(q.y + oy, -24, 24), y = mv.shiftKey ? Math.round(yr) : Math.round(yr * 20) / 20;
        if (drag === 0 || drag === last) { pts[0][1] = y; pts[last][1] = y; }
        else { pts[drag][0] = clamp(q.x + ox, pts[drag - 1][0] + 0.01, pts[drag + 1][0] - 0.01); pts[drag][1] = y; }
        draw(); send();
      };
      const up = () => { cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); drag = -1; if (moved) commit(); draw(); };
      cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    });
    cv.addEventListener('dblclick', ev => { if (lastPT !== 'mouse') return; const p = hit(ev); addOrRemove(p, nearest(p, 16)); });
    preset.onchange = () => { const v = VIB_PRESETS[preset.value]; if (!v) return; e.p.graph = JSON.parse(JSON.stringify(v)); preset.value = ''; sel = -1;
      scaleSel.value = fitScale(); RT.pgZoom.set(e, scaleSel.value); commit(); draw(); send(); };
    scaleSel.onchange = () => { RT.pgZoom.set(e, scaleSel.value); draw(); };
    RT.pgDraw.set(e, draw); RT.insp.push(draw); requestAnimationFrame(draw);
  }
  /** every keyframable value of a video event: transform + all video FX parameters */
  function clipKVs(c) {
    const a = []; if (c.tf) Object.values(c.tf).forEach(p => a.push(p));
    if (c.vfx) c.vfx.forEach(e => Object.values(e.p).forEach(p => { if (p && typeof p === 'object' && Array.isArray(p.k)) a.push(p); }));
    return a;
  }
  function keysAt(c, t) { const out = []; clipKVs(c).forEach(p => p.k.forEach(k => { if (Math.abs(k.t - t) < kEps()) out.push(k); })); return out; }
  function drawEaseGraph(cv, e) {
    const dpr = Math.min(2, devicePixelRatio || 1), W = 96, H = 48;
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const px = 6, top = 10, bot = H - 10, X = u => px + u * (W - 2 * px), Y = v => bot - v * (bot - top);
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(px, Y(0)); g.lineTo(W - px, Y(0)); g.moveTo(px, Y(1)); g.lineTo(W - px, Y(1)); g.stroke(); g.setLineDash([]);
    g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#22c3a6'; g.lineWidth = 1.8; g.beginPath();
    for (let i = 0; i <= 64; i++) { const u = i / 64, v = e === 'hold' ? (i < 64 ? 0 : 1) : ease(u, e); if (i) g.lineTo(X(u), Y(v)); else g.moveTo(X(u), Y(v)); }
    if (e === 'hold') g.lineTo(X(1), Y(0)), g.lineTo(X(1), Y(1));
    g.stroke(); g.fillStyle = '#ffd34d'; [[0, 0], [1, 1]].forEach(([u, v]) => { g.beginPath(); g.arc(X(u), Y(v), 2.5, 0, 7); g.fill(); });
  }
  /** "Keyframe Curve": sets the curve of every keyframe at the cursor (transform + video FX) and of new keyframes */
  function keyCurveRow(parent, c, lt) {
    const cur = () => { const ks = keysAt(c, lt()); return ks.length ? (EASE[ks[0].e] ? ks[0].e : 'smooth') : newKeyCurve; };
    const sel = selectRow(parent, 'Keyframe Curve', KEY_CURVES.map(([v, l]) => ({ v, l })), cur, v => {
      const ks = keysAt(c, lt()); ks.forEach(k => { k.e = v; });
      newKeyCurve = v; try { localStorage.setItem('bv.keyCurve', v); } catch (e) { }
      upd(); requestRender(); requestTimeline();
      if (ks.length) toast(`${KEY_CURVES.find(x => x[0] === v)[1]} curve on ${ks.length} keyframe${ks.length > 1 ? 's' : ''}`);
    });
    sel.title = 'Curve from the keyframe(s) at the cursor to the next keyframe. Also used for new keyframes.';
    const cv = h('canvas', { class: 'ease-graph', title: 'Curve shape' }), hint = h('div', { class: 'hint ease-hint' });
    parent.appendChild(h('div', { class: 'ease-row' }, cv, hint));
    const upd = () => {
      const e = cur(), n = keysAt(c, lt()).length; drawEaseGraph(cv, e);
      hint.textContent = n ? `${n} keyframe${n > 1 ? 's' : ''} at the cursor use this curve (to the next keyframe).` : 'No keyframe at the cursor: this curve is used for new keyframes.';
      if (document.activeElement !== sel) sel.value = e;
    };
    RT.insp.push(upd); upd();
  }
  function decimals(step) { if (!step || step >= 1) return 0; return Math.min(3, (String(step).split('.')[1] || '').length); }
  function rangeRow(parent, o) {
    const row = h('div', { class: 'prow' });
    const lab = h('label', { title: o.def != null ? 'Double-click to reset' : '' }, o.label);
    const lg = !!o.log, rmin = lg ? 0 : o.min, rmax = lg ? 1000 : o.max;
    const toS = v => lg ? Math.log(v / o.min) / Math.log(o.max / o.min) * 1000 : v;
    const fromS = s => lg ? o.min * Math.pow(o.max / o.min, s / 1000) : s;
    const rg = h('input', { type: 'range', min: rmin, max: rmax, step: lg ? 1 : (o.step || 'any') });
    const num = h('input', { type: 'number', class: 'num', min: o.min, max: o.max, step: o.step || 'any' });
    row.append(lab, rg, num, h('span', { class: 'unit' }, o.unit || ''));
    let kb = null;
    const lt = () => o.lt ? o.lt() : 0;
    const fmt = v => (+v).toFixed(decimals(o.step));
    const upd = () => {
      const v = o.get();
      if (document.activeElement !== rg) rg.value = toS(v);
      if (document.activeElement !== num) num.value = fmt(v);
      if (kb) { kb.classList.toggle('has', !!(o.kv.k && o.kv.k.length)); kb.classList.toggle('on', hasKeyAt(o.kv, lt())); }
    };
    if (o.kv) {
      kb = h('button', { class: 'kbtn', title: 'Add / remove keyframe at cursor', html: ic('key', 11) });
      kb.onclick = () => { toggleKey(o.kv, lt()); commit(); upd(); if (o.after) o.after(); requestTimeline(); };
      row.appendChild(kb);
    }
    rg.addEventListener('input', () => { const v = fromS(+rg.value); o.set(v); num.value = fmt(v); if (kb) upd(); if (o.after) o.after(); });
    rg.addEventListener('change', () => { if (o.commit) o.commit(); else commit(); });
    num.addEventListener('change', () => { const v = clamp(+num.value || 0, o.min, o.max); o.set(v); upd(); if (o.after) o.after(); if (o.commit) o.commit(); else commit(); });
    lab.addEventListener('dblclick', () => { if (o.def == null) return; o.set(o.def); upd(); if (o.after) o.after(); commit(); });
    RT.insp.push(upd); upd(); parent.appendChild(row); return row;
  }
  function selectRow(parent, label, options, get, set) {
    const optSrc = typeof options === 'function' ? options : () => options;
    const sel = h('select', null, []);
    sel.__rebuild = () => { sel.innerHTML = ''; optSrc().forEach((op, i) => sel.appendChild(h('option', { value: typeof op === 'object' ? op.v : i }, typeof op === 'object' ? op.l : op))); };
    sel.__rebuild();
    sel.value = get(); sel.onchange = () => { set(isNaN(+sel.value) ? sel.value : +sel.value); commit(); };
    RT.insp.push(() => { if (document.activeElement !== sel) sel.value = get(); });
    parent.appendChild(h('div', { class: 'prow sel' }, h('label', null, label), sel)); return sel;
  }
  function checkRow(parent, label, get, set) {
    const cb = h('input', { type: 'checkbox' }); cb.checked = !!get(); cb.onchange = () => { set(cb.checked); commit(); };
    RT.insp.push(() => { cb.checked = !!get(); });
    parent.appendChild(h('div', { class: 'prow chk' }, h('label', null, cb, ' ' + label))); return cb;
  }
  function colorRow(parent, label, get, set) {
    const ci = h('input', { type: 'color', value: get() }); ci.oninput = () => set(ci.value); ci.onchange = () => commit();
    parent.appendChild(h('div', { class: 'prow col' }, h('label', null, label), ci)); return ci;
  }
  function textRow(parent, label, get, set) {
    const ti = h('textarea', { rows: 2, spellcheck: 'false' }); ti.value = get(); ti.oninput = () => set(ti.value); ti.onchange = () => commit();
    parent.appendChild(h('div', { class: 'prow txt' }, h('label', null, label), ti)); return ti;
  }
  function paramForm(parent, defs, p, onChange) {
    let lastGroup = null, TSfontSel = null;
    defs.forEach(q => {
      if (q.hidden) return;
      if (q.group && q.group !== lastGroup) { parent.appendChild(h('div', { class: 'ofx-group' }, q.group)); lastGroup = q.group; }
      if (q.type === 'range') rangeRow(parent, { label: q.label, min: q.min, max: q.max, step: q.step, unit: q.unit, def: q.def, get: () => p[q.key], set: v => { p[q.key] = v; onChange(q.key); }, commit: () => onChange(q.key, true) });
      else if (q.type === 'color') colorRow(parent, q.label, () => p[q.key], v => { p[q.key] = v; onChange(q.key); });
      else if (q.type === 'bool') checkRow(parent, q.label, () => p[q.key], v => { p[q.key] = v; onChange(q.key, true); });
      else if (q.type === 'select') {
        let opts = q.options;
        if (typeof q.options === 'function' && q.key === 'font') opts = () => { const l = q.options(); if (typeof p.font === 'string' && !l.some(o => o.v === p.font)) l.push({ v: p.font, l: `${p.font} — missing, upload it` }); return l; };
        const sel = selectRow(parent, q.label, opts, () => p[q.key], v => { p[q.key] = v; onChange(q.key, true); }); if (typeof q.options === 'function' && q.key === 'font') TSfontSel = sel;
      }
      else if (q.type === 'fontupload') {
        const up = h('button', { class: 'chip font-up', title: 'Add .ttf / .otf / .woff / .woff2 fonts. They stay in this browser and are saved inside your project file.' }, '⬆ Upload font…');
        up.onclick = () => openFontPicker(added => { if (!added.length) return; p.font = added[0].family; onChange('font', true); commit(); renderInspector(); });
        const miss = typeof p.font === 'string' && !UFONTS.some(f => f.family === p.font);
        parent.appendChild(h('div', { class: 'prow sel' }, h('label', null, q.label), h('div', { class: 'font-up-row' }, up, h('span', { class: 'hint' }, miss ? `“${p.font}” isn’t in this browser — upload it to see it` : UFONTS.length ? `${UFONTS.length} uploaded · shown with ⬆ in the list` : 'TTF · OTF · WOFF · WOFF2'))));
      }
      else if (q.type === 'file') {
        const fi = h('input', { type: 'file', accept: q.itype === 'image' ? 'image/*' : '.ttf,.otf,.woff,.woff2,font/*' });
        fi.onchange = async () => {
          const file = fi.files && fi.files[0]; if (!file) return;
          if (q.itype === 'image') {
            const url = URL.createObjectURL(file);
            GenMediaImages.set(url, await loadImgEl(url));
            p[q.key] = url; onChange(q.key); commit(); toast('Image loaded: ' + file.name);
            return;
          }
          const added = await uploadFonts([file]);
          if (added.length) { p.font = added[0].family; if (TSfontSel) { TSfontSel.__rebuild(); TSfontSel.value = p.font; } onChange('font'); commit(); }
        };
        parent.appendChild(h('div', { class: 'prow' }, h('label', null, q.label), fi));
      }
      else if (q.type === 'text') textRow(parent, q.label, () => p[q.key], v => { p[q.key] = v; onChange(q.key); });
    });
  }

  function renderInspector() {
    const el = $('#inspector'); if (!el) return;
    const st = el.scrollTop; el.innerHTML = ''; RT.insp = [];
    const c = primaryClip();
    $('#insp-title').textContent = c ? `Event Properties — ${c.type === 'video' ? 'Video' : 'Audio'}` : 'Project Properties';
    if (!c) { projectPanel(el); el.scrollTop = st; return; }
    const m = mediaById(c.mediaId);
    const vc = c.type === 'video' ? c : groupMembers(c).find(x => x.type === 'video');
    const ac = c.type === 'audio' ? c : groupMembers(c).find(x => x.type === 'audio');
    const ltOf = cc => () => clamp(S.time - cc.start, 0, cc.dur);

    // Event info
    const info = section(el, 'Event', true);
    const nm = h('input', { class: 'wide', value: c.name }); nm.onchange = () => { c.name = nm.value; commit(); drawTimeline(); };
    info.append(h('div', { class: 'prow' }, h('label', null, 'Name'), nm));
    const meta = h('div', { class: 'meta' });
    const updMeta = () => { meta.innerHTML = `<span>Start <b>${tc(c.start)}</b></span><span>Length <b>${tc(c.dur)}</b></span><span>Source in <b>${tc(c.in)}</b></span><span>${m ? (m.kind.replace('gen-', 'generated ') + (m.width ? ` · ${m.width}×${m.height}` : '') + (isFinite(m.duration) ? ` · ${fmtDur(m.duration)}` : '')) : 'missing media'}</span>`; };
    updMeta(); RT.insp.push(updMeta); info.appendChild(meta);
    const vmed = vc && mediaById(vc.mediaId);
    if (vmed && vmed.kind === 'video' && vmed.audioBuffer) info.appendChild(h('div', { class: 'chips' }, h('button', { class: 'chip', title: 'Move this video\'s audio to its own audio event on a new audio track layer', onclick: () => extractAudio(vc), html: ic('extract', 12).replace('class="ic"', 'class="ic" style="display:inline;vertical-align:-2px"') + ' Extract Audio' })));
    rangeRow(info, { label: 'Fade In', min: 0, max: 30, step: 0.01, unit: 's', def: 0, get: () => c.fadeIn, set: v => { groupMembers(c).forEach(x => { x.fadeIn = clamp(v, 0, x.dur - x.fadeOut); }); }, after: () => { requestRender(); requestTimeline(); if (ac) liveGain(ac); } });
    rangeRow(info, { label: 'Fade Out', min: 0, max: 30, step: 0.01, unit: 's', def: 0, get: () => c.fadeOut, set: v => { groupMembers(c).forEach(x => { x.fadeOut = clamp(v, 0, x.dur - x.fadeIn); }); }, after: () => { requestRender(); requestTimeline(); if (ac) liveGain(ac); } });

    // Speed
    const sp = section(el, 'Playback Speed', true);
    rangeRow(sp, { label: 'Speed', min: 0.05, max: 16, step: 0.01, unit: '×', def: 1, log: true, get: () => c.speed, set: v => setSpeed(c, v), after: () => { requestTimeline(); requestRender(); } });
    checkRow(sp, 'Reverse (play backwards)', () => !!c.reverse, v => { groupMembers(c).forEach(x => { x.reverse = !!v; }); requestRender(); requestTimeline(); if (S.playing) restartAudio(); });
    const qs = h('div', { class: 'chips' }, [0.25, 0.5, 0.75, 1, 1.5, 2, 4].map(v => h('button', { class: 'chip', onclick: () => { setSpeed(c, v); commit(); renderInspector(); renderAll(); } }, v + '×')));
    sp.appendChild(qs);
    if (ac) {
      checkRow(sp, 'Keep pitch when changing speed (élastique_speed)', () => ac.keepPitch, v => { groupMembers(c).filter(x => x.type === 'audio').forEach(x => { x.keepPitch = v; }); requestTimeline(); });
    }

    // Transform
    if (vc) {
      const lt = ltOf(vc);
      const presetSel = h('select', { class: 'mini', title: 'Auto keyframe presets' }, h('option', { value: '' }, 'Presets…'), Object.keys(PRESETS).map(n => h('option', { value: n }, n)));
      presetSel.onchange = () => { if (presetSel.value) applyPreset(vc, presetSel.value); };
      const tb = section(el, 'Transform (Pan/Crop)', true, presetSel);
      const P = S.proj;
      const T = (label, key, min, max, step, unit, def) => rangeRow(tb, { label, min, max, step, unit, def, kv: vc.tf[key], lt, get: () => evalKV(vc.tf[key], lt()), set: v => setKV(vc.tf[key], lt(), v), after: requestRender });
      T('Position X', 'x', -P.width * 2, P.width * 2, 1, 'px', 0);
      T('Position Y', 'y', -P.height * 2, P.height * 2, 1, 'px', 0);
      T('Zoom', 'zoom', 0, 1000, 0.1, '%', 100);
      T('Rotate', 'rotate', -720, 720, 0.1, '°', 0);
      T('Opacity', 'opacity', 0, 100, 0.1, '%', 100);
      keyCurveRow(tb, vc, lt);
      const nav = h('div', { class: 'chips' },
        h('button', { class: 'chip', onclick: () => { const ks = clipKeyTimes(vc).filter(k => k < lt() - 1e-4); if (ks.length) seek(vc.start + ks[ks.length - 1]); } }, '◀ Prev key'),
        h('button', { class: 'chip', onclick: () => { const ks = clipKeyTimes(vc).filter(k => k > lt() + 1e-4); if (ks.length) seek(vc.start + ks[0]); } }, 'Next key ▶'),
        h('button', { class: 'chip', onclick: () => { Object.values(vc.tf).forEach(p => { p.v = evalKV(p, lt()); p.k = []; }); commit(); renderInspector(); renderAll(); } }, 'Clear keys'),
        h('button', { class: 'chip', onclick: () => { vc.tf = defaultTF(); commit(); renderInspector(); renderAll(); } }, 'Reset'));
      tb.appendChild(nav);
      trSection(el, vc);
      fxStack(el, vc, 'video');
    }

    // Audio
    if (ac) {
      const ab = section(el, 'Audio', true);
      rangeRow(ab, { label: 'Volume', min: 0, max: 500, step: 1, unit: '%', def: 100, get: () => ac.volume * 100, set: v => { ac.volume = v / 100; }, after: () => { liveGain(ac); requestTimeline(); } });
      rangeRow(ab, { label: 'Pan', min: -100, max: 100, step: 1, unit: '', def: 0, get: () => (ac.pan || 0) * 100, set: v => { ac.pan = v / 100; }, after: () => liveGain(ac) });
      // Reverse, easy to find: audio-only toggle (linked video keeps playing forwards) + the real-time Reverse effect
      const revBtn = h('button', { class: 'chip rev-chip' + (ac.reverse ? ' on' : ''), title: 'Play this audio backwards (Shift+R). Linked video is not changed.' }, (ac.reverse ? '✓ ' : '') + '◀ Reverse audio');
      revBtn.onclick = () => reverseAudioOnly([ac]);
      const fxBtn = h('button', { class: 'chip', title: 'Add the Reverse audio effect in Backwards Chunks mode (reverse echo)' }, '+ Backwards Chunks effect');
      fxBtn.onclick = () => { ac.afx.push(newAfx('reverse')); const e = ac.afx[ac.afx.length - 1]; e.p.mode = 1; commit(); renderInspector(); requestTimeline(); if (S.playing) restartAudio(); toast('Reverse effect added (Backwards Chunks) — see Audio FX below'); };
      ab.appendChild(h('div', { class: 'chips rev-row' }, revBtn, fxBtn));
      const pitchSpec = { label: 'Pitch Shift', min: ac.mode === 'a17' ? -24 : -48, max: ac.mode === 'a17' ? 24 : 48, step: 0.01, unit: 'st', def: 0, get: () => ac.pitch || 0, set: v => { ac.pitch = Math.round(v * 100) / 100; }, after: () => requestTimeline() };
      const pitchRow = rangeRow(ab, pitchSpec);
      const applyPitchLimits = mode => {
        const limit = mode === 'a17' ? 24 : 48;
        pitchSpec.min = -limit; pitchSpec.max = limit;
        ac.pitch = clamp(ac.pitch || 0, -limit, limit);
        const slider = pitchRow.querySelector('input[type="range"]'), number = pitchRow.querySelector('input[type="number"]');
        slider.min = -limit; slider.max = limit; slider.value = ac.pitch;
        number.min = -limit; number.max = limit; number.value = ac.pitch.toFixed(2);
        pitchRow.title = mode === 'a17' ? 'A17 Drums · SoundTouch-based transient-aware pitch shift · ±24 semitones' : 'élastique_pitch: -48.00 … +48.00 semitones (keeps duration)';
      };
      applyPitchLimits(ac.mode);
      ab.appendChild(h('div', { class: 'chips' }, [-12, -1, -0.1, 0, 0.1, 1, 12].map(v => h('button', { class: 'chip', onclick: () => { const limit = ac.mode === 'a17' ? 24 : 48; ac.pitch = v === 0 ? 0 : clamp(Math.round(((ac.pitch || 0) + v) * 100) / 100, -limit, limit); commit(); refreshInspector(); requestTimeline(); } }, v === 0 ? '0' : (v > 0 ? '+' : '') + v))));
      selectRow(ab, 'Algorithm', Object.keys(EP.MODES).map(k => ({ v: k, l: EP.MODES[k] })), () => ac.mode, v => { ac.mode = v; applyPitchLimits(v); requestTimeline(); });
      const stEl = h('div', { class: 'hint' });
      const updSt = () => { stEl.textContent = !needsProc(ac) ? 'élastique: bypass (no pitch / speed change)' : RT.procCache.has(procKey(ac)) ? `élastique: ready · ${EP.MODES[ac.mode]}` : 'élastique: processing…'; };
      updSt(); RT.insp.push(updSt); ab.appendChild(stEl);
      fxStack(el, ac, 'audio');
    }

    // Generator
    if (m && m.gen) {
      const defs = (m.kind === 'gen-video' ? GEN_VIDEO : GEN_AUDIO)[m.gen.type];
      const gb = section(el, 'Generator — ' + defs.name, true);
      let tmr = 0;
      paramForm(gb, defs.params, m.gen.p, (k, fin) => { clearTimeout(tmr); tmr = setTimeout(() => regenMedia(m), m.kind === 'gen-audio' ? 250 : 30); if (fin) commit(); });
    }
    el.scrollTop = st;
  }


  /* ---------- FX Presets Chain (Save / Load) ---------- */
  const CHAIN_KEY = 'bv-fx-chains-v1';
  const BUILTIN_CHAINS = [
    { id: 'bi_vhs', name: 'VHS Retro (Video)', kind: 'video', builtin: true, fx: [
      { id: 'vhs', on: true, p: { noise: 35, jitter: 28, chroma: 45, scan: 30 } },
      { id: 'vignette', on: true, p: { amount: 42, softness: 55 } }
    ] },
    { id: 'bi_cine', name: 'Cinematic Warm (Video)', kind: 'video', builtin: true, fx: [
      { id: 'colorbalance', on: true, p: { r: 12, g: 2, b: -10, sat: 112 } },
      { id: 'vignette', on: true, p: { amount: 30, softness: 65 } }
    ] },
    { id: 'bi_radio', name: 'Radio Voice (Audio)', kind: 'audio', builtin: true, fx: [
      { id: 'eq3', on: true, p: { low: -12, mid: 6, high: -10 } },
      { id: 'overdrive', on: true, p: { drive: 25, tone: 55, mix: 45 } }
    ] },
    { id: 'bi_space', name: 'Space Chorus (Audio)', kind: 'audio', builtin: true, fx: [
      { id: 'monstachorus', on: true, p: { depth: 7.5, speed: 1.4, mixture: 6.5 } },
      { id: 'reverb', on: true, p: { type: 0, time: 2.2, damp: 4500, mix: 35 } }
    ] }
  ];
  function getUserChains() {
    try { const raw = localStorage.getItem(CHAIN_KEY); const arr = raw ? JSON.parse(raw) : []; return Array.isArray(arr) ? arr : []; }
    catch (_) { return []; }
  }
  function setUserChains(arr) {
    try { localStorage.setItem(CHAIN_KEY, JSON.stringify(arr)); } catch (_) {}
  }
  function allChains(kind) {
    return [...getUserChains(), ...BUILTIN_CHAINS].filter(ch => !kind || ch.kind === kind);
  }
  function applyFxChain(c, kind, fxList, append) {
    if (!c) return;
    const CAT = kind === 'video' ? VFX : AFX;
    const target = kind === 'video' ? c.vfx : c.afx;
    const cloned = [];
    for (const item of (fxList || [])) {
      if (!item || !CAT.byId[item.id]) continue;
      const e = { uid: uid('fx'), id: item.id, on: item.on !== false, p: Object.assign(CAT.defaults(item.id), deep(item.p || {})) };
      if (kind === 'video') migrateVfx(e);
      cloned.push(e);
    }
    if (!append) target.length = 0;
    target.push(...cloned);
    commit(); structureChanged(kind); renderInspector(); renderAll();
  }
  function openSaveChainModal(c, kind) {
    if (!c) { const pc = primaryClip(); if (!pc) return toast('Select an event first', 'warn'); c = pc; }
    kind = kind || c.type;
    const list = kind === 'video' ? c.vfx : c.afx;
    if (!list.length) return toast(`No ${kind} effects on this event to save`, 'warn');
    const CAT = kind === 'video' ? VFX : AFX;
    const names = list.map(e => (CAT.byId[e.id] ? CAT.byId[e.id].name : e.id)).join(' → ');
    const inp = h('input', { value: `${kind === 'video' ? 'Video' : 'Audio'} Chain ${getUserChains().length + 1}`, style: 'width:100%' });
    const cleanFx = list.map(e => ({ id: e.id, on: e.on !== false, p: deep(e.p || {}) }));
    const ov = h('div', { class: 'modal show', style: 'z-index:400' },
      h('div', { class: 'dlg', style: 'width:min(440px,92vw)' },
        h('div', { class: 'dlg-h' }, `Save ${kind === 'video' ? 'Video' : 'Audio'} Presets Chain`, h('button', { class: 'x', onclick: () => ov.remove() }, '×')),
        h('div', { class: 'dlg-b', style: 'display:flex;flex-direction:column;gap:8px;padding:14px 16px' },
          h('label', { style: 'font-weight:600' }, 'Preset Chain Name'),
          inp,
          h('div', { class: 'hint' }, `Effects (${cleanFx.length}): ${names}`)),
        h('div', { class: 'dlg-f' },
          h('button', { class: 'btn', onclick: () => {
            const nm = (inp.value || '').trim() || 'FX Chain';
            const payload = { version: 1, name: nm, kind, fx: cleanFx };
            download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), nm.replace(/[^\w\- ]+/g, '_') + '.bvchain.json');
            toast('Preset chain exported');
          } }, 'Export .bvchain.json'),
          h('button', { class: 'btn', onclick: () => ov.remove() }, 'Cancel'),
          h('button', { class: 'btn primary', onclick: () => {
            const nm = (inp.value || '').trim() || 'FX Chain';
            const arr = getUserChains();
            arr.unshift({ id: uid('ch'), name: nm, kind, fx: cleanFx });
            setUserChains(arr);
            ov.remove();
            toast(`Saved preset chain "${nm}"`);
          } }, 'Save Preset'))));
    document.body.appendChild(ov);
    setTimeout(() => { inp.focus(); inp.select(); }, 20);
  }
  function openLoadChainModal(c, kind) {
    if (!c) { const pc = primaryClip(); if (!pc) return toast('Select an event first', 'warn'); c = pc; }
    kind = kind || c.type;
    const CAT = kind === 'video' ? VFX : AFX;
    let appendMode = false;
    const listBox = h('div', { style: 'display:flex;flex-direction:column;gap:6px;max-height:50vh;overflow:auto' });
    const appChk = h('input', { type: 'checkbox' });
    appChk.onchange = () => { appendMode = appChk.checked; };
    const renderList = () => {
      listBox.innerHTML = '';
      const chains = allChains(kind);
      if (!chains.length) { listBox.appendChild(h('div', { class: 'hint' }, `No saved ${kind} preset chains yet.`)); return; }
      chains.forEach(ch => {
        const fxDesc = (ch.fx || []).map(x => CAT.byId[x.id] ? CAT.byId[x.id].name : x.id).join(' → ');
        const row = h('div', { style: 'display:flex;align-items:center;gap:8px;padding:7px 9px;background:var(--panel2);border:1px solid var(--border2);border-radius:5px' },
          h('div', { style: 'flex:1;min-width:0' },
            h('div', { style: 'font-weight:700;display:flex;align-items:center;gap:6px' }, ch.name, ch.builtin ? h('span', { class: 'hint', style: 'margin:0' }, '(built-in)') : null),
            h('div', { class: 'hint', style: 'margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, `${(ch.fx || []).length} FX: ${fxDesc}`)),
          h('button', { class: 'btn primary', onclick: () => { applyFxChain(c, kind, ch.fx, appendMode); ov.remove(); toast(`Loaded "${ch.name}"`); } }, 'Load'),
          !ch.builtin ? h('button', { class: 'btn', title: 'Delete preset chain', onclick: () => {
            setUserChains(getUserChains().filter(x => x.id !== ch.id));
            renderList();
          } }, '×') : null);
        listBox.appendChild(row);
      });
    };
    const fileInp = h('input', { type: 'file', accept: '.json,.bvchain.json', style: 'display:none' });
    fileInp.onchange = async () => {
      const f = fileInp.files && fileInp.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data || !Array.isArray(data.fx)) throw new Error('Invalid .bvchain.json file');
        const k = data.kind === 'video' || data.kind === 'audio' ? data.kind : kind;
        if (k !== kind) return toast(`This file is a ${k} chain; select a ${k} event to load it.`, 'warn');
        const arr = getUserChains();
        arr.unshift({ id: uid('ch'), name: data.name || f.name.replace(/\.bvchain\.json$|\.json$/i, ''), kind: k, fx: data.fx });
        setUserChains(arr);
        applyFxChain(c, kind, data.fx, appendMode);
        ov.remove();
        toast(`Imported & loaded "${data.name || f.name}"`);
      } catch (err) { toast('Could not load preset chain: ' + err.message, 'err'); }
    };
    const ov = h('div', { class: 'modal show', style: 'z-index:400' },
      h('div', { class: 'dlg', style: 'width:min(500px,94vw)' },
        h('div', { class: 'dlg-h' }, `Load ${kind === 'video' ? 'Video' : 'Audio'} Presets Chain`, h('button', { class: 'x', onclick: () => ov.remove() }, '×')),
        h('div', { class: 'dlg-b', style: 'display:flex;flex-direction:column;gap:8px;padding:14px 16px' },
          h('label', { style: 'display:flex;align-items:center;gap:6px;cursor:pointer' }, appChk, 'Append to existing effects (instead of replacing)'),
          listBox,
          fileInp),
        h('div', { class: 'dlg-f' },
          h('button', { class: 'btn', onclick: () => fileInp.click() }, 'Import .bvchain.json…'),
          h('button', { class: 'btn', onclick: () => ov.remove() }, 'Close'))));
    renderList();
    document.body.appendChild(ov);
  }

  function fxStack(el, c, kind) {
    const list = kind === 'video' ? c.vfx : c.afx, CAT = kind === 'video' ? VFX : AFX;
    const add = h('button', { class: 'addfx', html: ic('plus', 12) + ' Add' });
    add.onclick = e => { e.stopPropagation(); openFxPicker(add, kind, id => addFx(c, kind, id)); };
    const saveCh = h('button', { class: 'chainbtn', title: 'Save FX Presets Chain' }, 'Save Chain');
    saveCh.onclick = e => { e.stopPropagation(); openSaveChainModal(c, kind); };
    const loadCh = h('button', { class: 'chainbtn', title: 'Load FX Presets Chain' }, 'Load Chain');
    loadCh.onclick = e => { e.stopPropagation(); openLoadChainModal(c, kind); };
    const hdrBtns = h('div', { style: 'display:flex;align-items:center;gap:4px' }, loadCh, saveCh, add);
    const body = section(el, (kind === 'video' ? 'Video FX' : 'Audio FX') + ` (${list.length})`, true, hdrBtns);
    if (!list.length) body.appendChild(h('div', { class: 'hint' }, `No ${kind} effects. Click “+ Add” or drag one from the ${kind === 'video' ? 'Video' : 'Audio'} FX panel.`));
    list.forEach((e, idx) => {
      if (kind === 'video') migrateVfx(e);
      const def = CAT.byId[e.id]; if (!def) return;
      const card = h('div', { class: 'fx-card' + (e.on ? '' : ' off') + (e.collapsed ? ' collapsed' : '') });
      const chk = h('input', { type: 'checkbox', title: 'Enable / bypass' }); chk.checked = e.on;
      chk.onchange = () => { e.on = chk.checked; card.classList.toggle('off', !e.on); commit(); structureChanged(kind); drawTimeline(); };
      const nm = h('span', { class: 'fx-name' }, h('span', { class: 'fx-idx' }, String(idx + 1)), def.name);
      nm.onclick = () => { e.collapsed = !e.collapsed; card.classList.toggle('collapsed', e.collapsed); };
      const move = d => () => { const j = idx + d; if (j < 0 || j >= list.length) return; const t = list[j]; list[j] = list[idx]; list[idx] = t; commit(); structureChanged(kind); renderInspector(); };
      const head = h('div', { class: 'fx-head' }, chk, nm,
        iconBtn('up', 'Move up', move(-1)), iconBtn('down', 'Move down', move(1)),
        iconBtn('reset', 'Reset parameters', () => { if (kind === 'video') list[idx] = Object.assign(newVfx(e.id), { uid: e.uid }); else e.p = AFX.defaults(e.id); commit(); structureChanged(kind); if (kind === 'audio') liveFx(c, e); renderInspector(); }),
        iconBtn('x', 'Remove effect', () => { list.splice(idx, 1); commit(); structureChanged(kind); renderInspector(); drawTimeline(); }));
      const pb = h('div', { class: 'fx-body' });
      card.append(head, pb);
      if (kind === 'video') {
        const lt = () => clamp(S.time - c.start, 0, c.dur);
        let lastGroup = null;
        if (def.ui === 'curves') curvesEditor(pb, e, def, lt);
        if (def.ui === 'gradstops') gradStopsEditor(pb, e, def, lt);
        if (def.ui === 'deform') deformPresets(pb, e, def, lt);
        def.params.forEach(q => {
          if (q.hidden) { if (!e.p[q.key]) e.p[q.key] = kv(q.def); return; }
          if (q.group && q.group !== lastGroup) { pb.appendChild(h('div', { class: 'ofx-group' }, q.group)); lastGroup = q.group; }
          const pv = e.p[q.key] || (e.p[q.key] = kv(q.def));
          const afterFn = def.ui === 'curves' ? () => { requestRender(); refreshInspector(); } : requestRender;
          if (q.type === 'range') rangeRow(pb, { label: q.label, min: q.min, max: q.max, step: q.step, unit: q.unit, def: q.def, kv: pv, lt, get: () => evalKV(pv, lt()), set: v => setKV(pv, lt(), v), after: afterFn });
          else if (q.type === 'color') colorRow(pb, q.label, () => pv.v, v => { pv.v = v; afterFn(); });
          else if (q.type === 'bool') checkRow(pb, q.label, () => pv.v, v => { pv.v = v ? 1 : 0; afterFn(); });
          else if (q.type === 'select') selectRow(pb, q.label, q.options, () => pv.v, v => { pv.v = v; afterFn(); });
          else if (q.type === 'media') selectRow(pb, q.label, () => [{ v: '', l: '— choose image / video —' }].concat(S.media.filter(m => m.kind === 'video' || m.kind === 'image' || m.kind === 'gen-video').map(m => ({ v: m.id, l: m.name }))),
            () => pv.v || '', v => { pv.v = v ? String(v) : ''; requestRender(); });
        });
      } else {
        if (def.ui === 'pitchgraph') pitchGraphEditor(pb, c, e, def);
        if (def.ui === 'vst_bufferoverride') vstBufferOverdriveEditor(pb, c, e, def);
        if (def.ui === 'vst_octaver12b') vstOctaver12bEditor(pb, c, e, def);
        if (def.ui === 'vst_monstachorus') vstMonstaChorusEditor(pb, c, e, def);
        if (def.ui === 'vst_cannabisvocoder') vstCannabisVocoderEditor(pb, c, e, def);
        if (def.ui === 'vst_robovoice') vstRoboVoiceEditor(pb, c, e, def);
        if (def.ui === 'vst_ilflangus') vstIlFlangusEditor(pb, c, e, def);
        if (def.ui === 'vst_cowdelay') vstCowDelayEditor(pb, c, e, def);
        if (def.ui === 'vst_cmtbitcrusher') vstCmtBitcrusherEditor(pb, c, e, def);
        if (def.ui === 'vst_cesium') vstCesiumEditor(pb, c, e, def);
        if (def.ui === 'vst_puppysnuggles') vstPuppySnugglesEditor(pb, c, e, def);
        const isVstUi = String(def.ui || '').startsWith('vst_');
        if (!isVstUi) def.params.forEach(q => {
          if (q.hidden) { if (e.p[q.key] == null) e.p[q.key] = JSON.parse(JSON.stringify(q.def)); return; }
          if (q.type === 'range') rangeRow(pb, { label: q.label, min: q.min, max: q.max, step: q.step, unit: q.unit, def: q.def, get: () => e.p[q.key], set: v => { e.p[q.key] = v; }, after: () => liveFx(c, e) });
          else if (q.type === 'select') selectRow(pb, q.label, q.options, () => e.p[q.key], v => { e.p[q.key] = v; liveFx(c, e); });
        });
        if (!def.params.length) pb.appendChild(h('div', { class: 'hint' }, 'No parameters.'));
      }
      body.appendChild(card);
    });
  }
  function trSection(el, c) {
    const add = h('button', { class: 'addfx', html: ic('plus', 12) + (c.tr ? ' Change' : ' Add') });
    add.onclick = e => { e.stopPropagation(); openFxPicker(add, 'transition', id => applyTransitionTo(c, id)); };
    const body = section(el, 'Transition In', true, add);
    if (!c.tr || !TRANS.byId[c.tr.id]) { body.appendChild(h('div', { class: 'hint' }, 'No transition. Overlap this event with the previous one on the track (drag it left) for a crossfade, then add a transition — without overlap it transitions in from the tracks below.')); return; }
    const d = TRANS.byId[c.tr.id], w = trWindow(c, trackOf(c));
    let th = null;
    if (PV.tthumb.get(d.id)) { th = h('canvas', { class: 'tr-mini', width: 96, height: 54 }); th.getContext('2d').drawImage(PV.tthumb.get(d.id), 0, 0, 96, 54); }
    body.appendChild(h('div', { class: 'tr-head' }, th, h('div', null, h('b', null, d.name), h('div', { class: 'hint' }, w && w.a ? `Crossfade with “${w.a.name}” · ${tc(w.e - w.s)}` : `From the tracks below · ${tc(w ? w.e - w.s : 1)}`))));
    selectRow(body, 'Type', TRANS.list.map(t => ({ v: t.id, l: t.name })), () => c.tr.id, v => { c.tr.id = v; c.tr.p = TRANS.defaults(v); renderInspector(); requestRender(); drawTimeline(); });
    selectRow(body, 'Curve', [{ v: 'linear', l: 'Linear' }, { v: 'smooth', l: 'Smooth' }, { v: 'slow', l: 'Slow start' }, { v: 'fast', l: 'Fast start' }], () => c.tr.curve || 'linear', v => { c.tr.curve = v; requestRender(); });
    if (!w || !w.a) rangeRow(body, { label: 'Duration', min: 0.05, max: 10, step: 0.01, unit: 's', def: 1, get: () => c.tr.dur || 1, set: v => { c.tr.dur = v; }, after: () => { requestRender(); requestTimeline(); } });
    const P = c.tr.p || (c.tr.p = TRANS.defaults(d.id));
    d.params.forEach(q => {
      if (P[q.key] == null) P[q.key] = q.def;
      if (q.type === 'range') rangeRow(body, { label: q.label, min: q.min, max: q.max, step: q.step, unit: q.unit, def: q.def, get: () => P[q.key], set: v => { P[q.key] = v; }, after: requestRender });
      else if (q.type === 'color') colorRow(body, q.label, () => P[q.key], v => { P[q.key] = v; requestRender(); });
      else if (q.type === 'bool') checkRow(body, q.label, () => P[q.key], v => { P[q.key] = v ? 1 : 0; requestRender(); });
      else if (q.type === 'select') selectRow(body, q.label, q.options, () => P[q.key], v => { P[q.key] = v; requestRender(); });
    });
    body.appendChild(h('div', { class: 'chips' },
      (!w || !w.a) ? h('button', { class: 'chip', title: 'Slide this event left so it overlaps the previous event', onclick: () => makeOverlap(c) }, 'Make overlap (crossfade)') : null,
      h('button', { class: 'chip', onclick: () => { if (w) { seek(Math.max(0, w.s - 0.5)); play(); } } }, '▶ Play transition'),
      h('button', { class: 'chip', onclick: () => { delete c.tr; commit(); renderInspector(); renderAll(); } }, 'Remove')));
  }
  function structureChanged(kind) { if (kind === 'video') requestRender(); else if (S.playing) restartAudio(); }

  function projectPanel(el) {
    const P = S.proj; if (!P) return;
    const b = section(el, 'Project', true);
    const nm = h('input', { class: 'wide', value: P.name }); nm.onchange = () => { P.name = nm.value || 'Untitled'; $('#proj-title').textContent = P.name; commit(); };
    b.appendChild(h('div', { class: 'prow' }, h('label', null, 'Name'), nm));
    const w = h('input', { type: 'number', min: 16, max: 7680, step: 2, value: P.width, class: 'num' });
    const hh = h('input', { type: 'number', min: 16, max: 4320, step: 2, value: P.height, class: 'num' });
    const ap = h('button', { class: 'chip' }, 'Apply');
    ap.onclick = () => { P.width = clamp(Math.round(+w.value / 2) * 2, 16, 7680); P.height = clamp(Math.round(+hh.value / 2) * 2, 16, 4320); applyProjectSettings(true); commit(); };
    b.appendChild(h('div', { class: 'prow sel' }, h('label', null, 'Frame Size'), h('div', { class: 'fsize' }, w, h('span', { class: 'unit' }, '×'), hh, ap)));
    selectRow(b, 'Frame Rate', FPS_LIST.map(f => ({ v: f, l: f + ' fps' })), () => P.fps, v => { P.fps = +v; applyProjectSettings(false); });
    selectRow(b, 'Sample Rate', [22050, 32000, 44100, 48000, 96000].map(f => ({ v: f, l: f + ' Hz' })), () => P.sampleRate, v => { P.sampleRate = +v; });
    colorRow(b, 'Background', () => P.bg, v => { P.bg = v; requestRender(); });
    const fb = section(el, `Fonts (${UFONTS.length})`, true);
    fontManager(fb);
    const st = section(el, 'Statistics', true);
    const cs = allClips();
    st.appendChild(h('div', { class: 'meta' }, h('span', null, `Tracks `, h('b', null, String(S.tracks.length))), h('span', null, 'Events ', h('b', null, String(cs.length))), h('span', null, 'Media ', h('b', null, String(S.media.length))), h('span', null, 'Length ', h('b', null, tc(projectEnd())))));
    const tip = section(el, 'Quick Help', true);
    tip.innerHTML = `<div class="hint">• Import media (Ctrl+O) or drag files onto the timeline.<br>• <b>S</b> split · <b>R</b> reverse · <b>Del</b> delete · <b>Ctrl+C/X/V</b> · <b>Ctrl+D</b> duplicate · <b>Ctrl+Z/Y</b> undo/redo<br>• <b>Space</b> play/pause · <b>←/→</b> frame step · <b>Home/End</b> · <b>Ctrl+wheel</b> zoom · <b>Shift+wheel</b> scroll<br>• <b>G</b> group · <b>U</b> ungroup · <b>Ctrl+Shift+U</b> ignore grouping<br>• <b>Ctrl+Shift+E</b> extract audio · <b>Ctrl+Shift+C/V/D</b> copy / paste / duplicate track · <b>Ctrl+Shift+L</b> insert audio track layer · right-click a track header for more<br>• Drag event edges to trim, top corners to fade. ◆ buttons add keyframes at the cursor.<br>• Select an event to edit Transform, Speed, Pitch and its FX stacks here.</div>`;
  }

  function fontManager(box) {
    const used = new Set(usedUploadedFonts().map(f => f.family));
    if (!UFONTS.length) box.appendChild(h('div', { class: 'hint' }, 'No uploaded fonts yet. Upload .ttf, .otf, .woff or .woff2 files to use them in Text Studio and Text / Title.'));
    UFONTS.forEach(f => {
      const rm = h('button', { class: 'gs-x', title: 'Remove this font from the browser' }, '×'); rm.onclick = () => removeFont(f.family);
      box.appendChild(h('div', { class: 'font-item' },
        h('div', { class: 'font-sample', style: `font-family:"${f.family}",sans-serif` }, 'Aa Bb 123 — ' + f.family),
        h('div', { class: 'hint' }, `${f.file} · ${(f.size / 1024).toFixed(0)} KB${used.has(f.family) ? ' · used in this project' : ''}`), rm));
    });
    const up = h('button', { class: 'btn primary' }, '⬆ Upload font…'); up.onclick = () => openFontPicker();
    box.appendChild(h('div', { class: 'curves-bar' }, up, h('span', { class: 'hint' }, 'Kept in this browser, and saved inside project files that use them')));
  }

  /* ============================== FX PICKER / LISTS ============================== */
  function closeMenus() { $('#popover').classList.remove('show'); $('#ctxmenu').classList.remove('show'); $$('.menu.open').forEach(m => m.classList.remove('open')); }
  function placePop(pop, x, y) {
    pop.classList.add('show');
    const mob = document.documentElement.dataset.ui === 'mobile';
    pop.classList.toggle('sheet', mob);
    if (mob) { pop.style.left = ''; pop.style.top = ''; return; }
    const r = pop.getBoundingClientRect();
    pop.style.left = Math.min(x, innerWidth - r.width - 6) + 'px';
    pop.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
  }
  function openFxPicker(anchor, kind, onPick) {
    closeMenus();
    const pop = $('#popover'), CAT = kind === 'video' ? VFX : kind === 'transition' ? TRANS : AFX;
    pop.innerHTML = '';
    const q = h('input', { placeholder: kind === 'transition' ? `Search ${CAT.list.length} transitions…` : `Search ${CAT.list.length} ${kind} effects…`, class: 'pop-search' });
    const list = h('div', { class: 'pop-list' });
    const fill = () => {
      list.innerHTML = ''; let letter = '';
      CAT.list.filter(d => d.name.toLowerCase().includes(q.value.toLowerCase())).forEach(d => {
        const L = d.name[0].toUpperCase(); if (L !== letter) { letter = L; list.appendChild(h('div', { class: 'pop-letter' }, L)); }
        const tcache = kind === 'video' ? PV.vthumb : kind === 'transition' ? PV.tthumb : null; let th = null; if (tcache && tcache.get(d.id)) { th = h('canvas', { class: 'pop-thumb', width: 48, height: 27 }); th.getContext('2d').drawImage(tcache.get(d.id), 0, 0, 48, 27); }
        list.appendChild(h('button', { class: 'pop-item', onclick: () => { closeMenus(); onPick(d.id); } }, h('span', { class: 'pop-n' }, th, d.name), h('small', null, d.cat)));
      });
    };
    q.oninput = fill; fill();
    pop.append(q, list);
    const r = anchor.getBoundingClientRect();
    placePop(pop, r.left - 160, r.bottom + 4);
    setTimeout(() => q.focus(), 0);
  }
  /* ============================== EFFECT PREVIEWS ==============================
   * preview_image.png → source picture every video effect is shown on (thumbnails + live preview)
   * audio_image.png   → backdrop of audio-effect previews (before/after waveform + ▶ audition)
   * Both are optional: if missing (or blocked for WebGL on file:// pages) BananaV draws the same
   * artwork itself. Replace preview_image.png with your own picture to preview effects on it. */
  const PV = { tthumb: new Map(), tq: [], tbusy: false, srcB: null, src: null, aimg: null, R: null, vthumb: new Map(), vq: [], vbusy: false, athumb: new Map(), aq: [], abusy: false, demo: null, live: null, cur: { video: null, audio: null }, anim: 0, ab: false, aStarted: false, imgFromFile: false };
  function drawPreviewScene(c) {
    const W = c.width, H = c.height, g = c.getContext('2d'), sx = W / 480, sy = H / 270;
    g.save(); g.scale(sx, sy);
    let gr = g.createLinearGradient(0, 0, 0, 165); gr.addColorStop(0, '#1b2a6b'); gr.addColorStop(0.55, '#c85a7a'); gr.addColorStop(0.85, '#f68e51'); gr.addColorStop(1, '#fbd786'); g.fillStyle = gr; g.fillRect(0, 0, 480, 170);
    gr = g.createRadialGradient(335, 132, 4, 335, 132, 70); gr.addColorStop(0, 'rgba(255,248,200,1)'); gr.addColorStop(0.45, 'rgba(255,190,90,.9)'); gr.addColorStop(1, 'rgba(255,150,80,0)'); g.fillStyle = gr; g.beginPath(); g.arc(335, 132, 70, 0, 7); g.fill();
    g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(335, 132, 26, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)'; [[70, 40, 34, 9], [96, 34, 22, 8], [400, 52, 30, 7], [425, 46, 18, 6], [210, 28, 26, 6]].forEach(([x, y, rx, ry]) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); });
    g.fillStyle = '#6a3f8f'; g.beginPath(); g.moveTo(0, 165); [[40, 120], [85, 140], [140, 98], [200, 150], [250, 118], [300, 158], [360, 108], [420, 140], [480, 112], [480, 170], [0, 170]].forEach(([x, y]) => g.lineTo(x, y)); g.fill();
    g.fillStyle = '#3a2259'; g.beginPath(); g.moveTo(0, 175); [[60, 142], [120, 168], [175, 138], [235, 172], [300, 146], [370, 176], [430, 150], [480, 170], [480, 190], [0, 190]].forEach(([x, y]) => g.lineTo(x, y)); g.fill();
    gr = g.createLinearGradient(0, 168, 0, 205); gr.addColorStop(0, '#2fa84f'); gr.addColorStop(1, '#14692e'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 186); g.quadraticCurveTo(120, 160, 250, 182); g.quadraticCurveTo(360, 198, 480, 178); g.lineTo(480, 205); g.lineTo(0, 205); g.fill();
    g.fillStyle = '#00d24a'; g.fillRect(392, 168, 54, 30);
    gr = g.createLinearGradient(0, 200, 0, 270); gr.addColorStop(0, '#2a78b8'); gr.addColorStop(1, '#0a2744'); g.fillStyle = gr; g.fillRect(0, 200, 480, 70);
    g.strokeStyle = 'rgba(255,214,140,.85)'; g.lineWidth = 2; for (let i = 0; i < 9; i++) { const y = 206 + i * 7, w = 44 - i * 3.5; g.beginPath(); g.moveTo(335 - w, y); g.lineTo(335 + w, y); g.stroke(); }
    // banana hot-air balloon
    g.save(); g.translate(112, 78);
    gr = g.createRadialGradient(-10, -12, 4, 0, 0, 40); gr.addColorStop(0, '#fff3a0'); gr.addColorStop(1, '#f2b400'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 30, 36, 0, 0, 7); g.fill();
    g.strokeStyle = '#c47f00'; g.lineWidth = 1.5; [-14, 0, 14].forEach(x => { g.beginPath(); g.ellipse(0, 0, Math.abs(x) + 1, 36, 0, -1.4, 1.4); g.stroke(); });
    g.strokeStyle = '#5a3a10'; g.beginPath(); g.moveTo(-12, 32); g.lineTo(-6, 50); g.moveTo(12, 32); g.lineTo(6, 50); g.stroke();
    g.fillStyle = '#7a4a1a'; g.fillRect(-8, 49, 16, 10); g.restore();
    // title + colour strip + fine lines (show blur / sharpen / colour effects)
    g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.fillStyle = 'rgba(0,0,0,.45)'; g.fillText('BananaV', 17, 255); g.fillStyle = '#fff'; g.fillText('BananaV', 15, 253);
    ['#ff2a2a', '#ffb800', '#ffff3a', '#2adf4a', '#2a9cff', '#9a3aff', '#ffffff', '#000000'].forEach((col, i) => { g.fillStyle = col; g.fillRect(300 + i * 21, 248, 21, 14); });
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(200 + i * 6, 226); g.lineTo(200 + i * 6, 262); g.stroke(); }
    g.restore();
  }
  function drawAudioArt(c) {
    const W = c.width, H = c.height, g = c.getContext('2d');
    let gr = g.createRadialGradient(W * 0.3, H * 0.4, 10, W * 0.5, H * 0.5, W * 0.8); gr.addColorStop(0, '#232838'); gr.addColorStop(1, '#0b0d14'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1; for (let x = 0; x < W; x += W / 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += H / 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    const cx = W * 0.18, cy = H * 0.5;
    for (let i = 5; i >= 1; i--) { g.strokeStyle = `rgba(245,197,24,${0.08 + i * 0.03})`; g.lineWidth = W / 160; g.beginPath(); g.arc(cx, cy, H * 0.08 * i, 0, 7); g.stroke(); }
    g.fillStyle = 'rgba(245,197,24,.35)'; g.beginPath(); g.arc(cx, cy, H * 0.06, 0, 7); g.fill();
    gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(245,197,24,.0)'); gr.addColorStop(0.3, 'rgba(245,197,24,.35)'); gr.addColorStop(1, 'rgba(58,142,230,.35)');
    g.strokeStyle = gr; g.lineWidth = W / 200;
    for (let k = 0; k < 3; k++) { g.beginPath(); for (let x = 0; x <= W; x += 2) { const u = x / W, y = cy + Math.sin(u * 22 + k * 1.3) * H * 0.18 * Math.sin(u * Math.PI) * (1 - k * 0.25); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.28)'; g.font = `600 ${Math.round(H * 0.07)}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'right'; g.fillText('♪ BananaV Audio FX', W - W * 0.03, H - H * 0.06);
  }
  function smooth01(x) { return x * x * (3 - 2 * x); }
  function loadImg(src) { return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
  async function initPreviews() {
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 108;
    try { PV.R = new window.BananaRenderer(cv); PV.R.setReference(1920, 1080); } catch (e) { PV.R = null; }
    const [img, aimg] = await Promise.all([loadImg('preview_image.png'), loadImg('audio_image.png')]);
    let src = null;
    if (img && PV.R) { try { const gl = PV.R.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.deleteTexture(t); src = img; PV.imgFromFile = true; } catch (e) { /* file:// pages can't feed local images to WebGL */ } }
    if (!src) { const c = document.createElement('canvas'); c.width = 480; c.height = 270; drawPreviewScene(c); src = c; }
    PV.src = src;
    { const cb = document.createElement('canvas'); cb.width = 480; cb.height = 270; const gb = cb.getContext('2d'); gb.translate(480, 0); gb.scale(-1, 1); try { gb.filter = 'hue-rotate(150deg) saturate(1.3)'; } catch (e) { } gb.drawImage(src, 0, 0, 480, 270); gb.filter = 'none'; PV.srcB = cb; }
    if (aimg) PV.aimg = aimg; else { const c = document.createElement('canvas'); c.width = 480; c.height = 270; drawAudioArt(c); PV.aimg = c; }
    pumpVThumbs(); renderFxList('video'); renderFxList('audio'); renderTrList();
    showFxPreview('video', PV.cur.video || 'swirl'); showFxPreview('audio', PV.cur.audio || 'revhall'); showFxPreview('transition', PV.cur.transition || 'crossfade');
  }
  function renderVideoFx(id, W, H, time, values) {
    const R = PV.R, d = VFX.byId[id]; if (!R || !d || !PV.src) return null;
    R.resize(W, H); R.setReference(1920, 1080); R.fxScale = 1;
    R.beginFrame('#262626');
    R.drawLayer(PV.src, PV.src.naturalWidth || PV.src.width, PV.src.naturalHeight || PV.src.height, [{ def: d, values: values || VFX.defaults(id) }], { x: 0, y: 0, zoom: 1, rotate: 0, opacity: 1 }, time, true, PV.src);
    R.endFrame(false);
    return R.canvas;
  }
  function renderTransition(id, W, H, p, time) {
    const R = PV.R, d = TRANS.byId[id]; if (!R || !d || !PV.src || !PV.srcB) return null;
    const idt = { x: 0, y: 0, zoom: 1, rotate: 0, opacity: 1 };
    R.resize(W, H); R.setReference(1920, 1080); R.fxScale = 1;
    R.beginFrame('#262626');
    R.clearTarget('layerA'); R.drawLayer(PV.src, PV.src.naturalWidth || PV.src.width, PV.src.naturalHeight || PV.src.height, [], idt, 0, true, PV.src, 'layerA');
    R.clearTarget('layerB'); R.drawLayer(PV.srcB, 480, 270, [], idt, 0, true, PV.srcB, 'layerB');
    R.drawTransition(d, TRANS.defaults(id), p, time);
    R.endFrame(false);
    return R.canvas;
  }
  function tThumb(id) {
    if (PV.tthumb.has(id)) return PV.tthumb.get(id);
    const src = renderTransition(id, 160, 90, 0.5, 0.5); if (!src) return null;
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; c.getContext('2d').drawImage(src, 0, 0);
    PV.tthumb.set(id, c); return c;
  }
  function pumpTThumbs() {
    if (PV.tbusy || !PV.R || !PV.srcB) return; PV.tbusy = true;
    const step = () => { let n = 0; while (PV.tq.length && n < 6) { const { id, cv } = PV.tq.shift(); const t = tThumb(id); if (t && cv.isConnected) cv.getContext('2d').drawImage(t, 0, 0, cv.width, cv.height); n++; } if (PV.tq.length) setTimeout(step, 8); else PV.tbusy = false; };
    setTimeout(step, 0);
  }
  function renderTrList() {
    const box = $('#tr-list'); if (!box) return;
    const q = ($('#tr-search').value || '').toLowerCase(); box.innerHTML = ''; let letter = '';
    TRANS.list.filter(d => d.name.toLowerCase().includes(q) || d.cat.toLowerCase().includes(q)).forEach(d => {
      const L = d.name[0].toUpperCase(); if (L !== letter) { letter = L; box.appendChild(h('div', { class: 'list-letter' }, L)); }
      const th = h('canvas', { class: 'fx-thumb', width: 80, height: 45 });
      const c = PV.tthumb.get(d.id); if (c) th.getContext('2d').drawImage(c, 0, 0, 80, 45); else PV.tq.push({ id: d.id, cv: th });
      const it = h('div', { class: 'fx-item' + (PV.cur.transition === d.id ? ' sel' : ''), draggable: 'true', 'data-id': d.id, title: 'Click to preview · double-click or + to add to the selected event · drag onto an event' },
        th, h('span', { class: 'fx-iname' }, d.name), h('small', null, d.cat),
        h('button', { class: 'plus', title: 'Add to selected event(s)', html: ic('plus', 12), onclick: () => addTransitionToSelection(d.id) }));
      it.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', 'bvtr:' + d.id); e.dataTransfer.effectAllowed = 'copy'; });
      it.addEventListener('dblclick', () => addTransitionToSelection(d.id));
      it.addEventListener('click', e => { if (!e.target.closest('.plus')) showFxPreview('transition', d.id); });
      it.addEventListener('mouseenter', () => { if (document.documentElement.dataset.ui !== 'mobile') showFxPreview('transition', d.id); });
      box.appendChild(it);
    });
    $('#tr-count').textContent = TRANS.list.length;
    pumpTThumbs();
  }
  function vThumb(id) {
    if (PV.vthumb.has(id)) return PV.vthumb.get(id);
    const src = renderVideoFx(id, 160, 90, 1.25); if (!src) return null;
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; c.getContext('2d').drawImage(src, 0, 0);
    PV.vthumb.set(id, c); return c;
  }
  function pumpVThumbs() {
    if (PV.vbusy || !PV.R || !PV.src) return; PV.vbusy = true;
    const step = () => {
      let n = 0;
      while (PV.vq.length && n < 6) { const { id, cv } = PV.vq.shift(); const t = vThumb(id); if (t && cv.isConnected) cv.getContext('2d').drawImage(t, 0, 0, cv.width, cv.height); n++; }
      if (PV.vq.length) setTimeout(step, 8); else PV.vbusy = false;
    };
    setTimeout(step, 0);
  }
  /* ----- audio demo + offline renders ----- */
  function makeDemo(sr, secs) {
    const n = Math.round(sr * secs), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr }), L = b.getChannelData(0), Rr = b.getChannelData(1);
    const r = rngSeed(7), beat = 0.5, chord = [220, 261.63, 329.63], chord2 = [196, 246.94, 293.66];
    let lpL = 0, lpR = 0, hp = 0, prevN = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, bt = t % beat, bi = Math.floor(t / beat);
      let k = 0; if (bt < 0.35) { const f = 50 + 90 * Math.exp(-bt * 30); k = Math.sin(2 * Math.PI * f * bt) * Math.exp(-bt * 9) * 0.9; }
      const w = r() * 2 - 1, hpN = w - prevN; prevN = w;
      let sn = 0; if (bi % 2 === 1 && bt < 0.2) sn = (w * 0.6 + Math.sin(2 * Math.PI * 190 * bt) * 0.4) * Math.exp(-bt * 22) * 0.7;
      const ht = t % 0.25; const hat = ht < 0.05 ? hpN * Math.exp(-ht * 90) * 0.25 : 0;
      const ch = (Math.floor(t / 2) % 2) ? chord2 : chord;
      let pad = 0; ch.forEach((f, j) => { pad += 2 * ((f * t * (1 + j * 0.001)) % 1) - 1; }); pad /= 3;
      const env = Math.min(1, (t % 2) / 0.08) * (0.55 + 0.45 * Math.exp(-(t % 2) * 1.2));
      lpL += (pad - lpL) * (0.06 + 0.05 * Math.exp(-(t % 2) * 3)); lpR += (pad - lpR) * 0.07;
      const lead = (t % 1 < 0.4) ? Math.sin(2 * Math.PI * [440, 523.25, 659.25, 587.33][Math.floor(t) % 4] * t) * 0.18 * Math.exp(-(t % 1) * 3) : 0;
      L[i] = k + sn + hat * 0.6 + lpL * env * 0.35 + lead * 0.8;
      Rr[i] = k + sn * 0.9 + hat + lpR * env * 0.35 + lead;
    }
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(Rr[i]));
    const s = 0.8 / (pk || 1); for (let i = 0; i < n; i++) { L[i] *= s; Rr[i] *= s; }
    return b;
  }
  async function renderAudioFxOffline(id, sr) {
    sr = sr || 22050;
    if (!PV.demo || PV.demo.sampleRate !== sr) PV.demo = makeDemo(sr, 2);
    const oc = new OfflineAudioContext(2, PV.demo.length + Math.round(sr * 0.6), sr);
    await AFX.ensureWorklet(oc);
    const s = oc.createBufferSource(); s.buffer = PV.demo;
    const inst = AFX.create(oc, AFX.byId[id], {}); s.connect(inst.input); inst.output.connect(oc.destination); s.start();
    return oc.startRendering();
  }
  function drawWave(g, buf, x, y, w, h, color, len) {
    const d0 = buf.getChannelData(0), d1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : d0, N = Math.min(len || buf.length, buf.length), mid = y + h / 2;
    g.fillStyle = color;
    for (let px = 0; px < w; px++) {
      const a = Math.floor(px / w * N), e = Math.max(a + 1, Math.floor((px + 1) / w * N)); let mn = 0, mx = 0;
      for (let i = a; i < e; i++) { const v = (d0[i] + d1[i]) * 0.5; if (v < mn) mn = v; if (v > mx) mx = v; }
      g.fillRect(x + px, mid - mx * h * 0.5, 1, Math.max(1, (mx - mn) * h * 0.5));
    }
  }
  function drawAudioPreview(cv, wet) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.drawImage(PV.aimg, 0, 0, W, H);
    g.fillStyle = 'rgba(8,10,16,.35)'; g.fillRect(0, 0, W, H);
    const len = wet ? wet.length : PV.demo ? PV.demo.length : 0;
    if (PV.demo) drawWave(g, PV.demo, 0, 0, W, H, 'rgba(255,255,255,.22)', len);
    if (wet) drawWave(g, wet, 0, 0, W, H, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f5c518', len);
  }
  function aThumb(id) {
    if (PV.athumb.has(id)) return Promise.resolve(PV.athumb.get(id));
    return renderAudioFxOffline(id, 16000).then(buf => { PV.athumb.set(id, buf); return buf; }, () => null);
  }
  function pumpAThumbs() {
    if (PV.abusy) return; PV.abusy = true;
    const step = async () => {
      while (PV.aq.length) {
        const { id, cv } = PV.aq.shift();
        if (!cv.isConnected) continue;
        const buf = await aThumb(id);
        if (cv.isConnected) drawAudioPreview(cv, buf);
        await sleep(4);
      }
      PV.abusy = false;
    };
    step();
  }
  /* ----- big preview panels ----- */
  function showFxPreview(kind, id) {
    const CAT = kind === 'video' ? VFX : kind === 'transition' ? TRANS : AFX, d = CAT.byId[id]; if (!d) return;
    PV.cur[kind] = id;
    if (kind === 'transition') {
      $('#tr-prev-name').textContent = d.name; $('#tr-prev-cat').textContent = d.cat + ' · A → B';
      $$('#tr-list .fx-item').forEach(el => el.classList.toggle('sel', el.dataset.id === id));
      if (!PV.anim) PV.anim = requestAnimationFrame(animPreview);
      return;
    }
    const pre = kind === 'video' ? 'vfx' : 'afx';
    $(`#${pre}-prev-name`).textContent = d.name;
    $(`#${pre}-prev-cat`).textContent = d.cat + (kind === 'video' ? (PV.imgFromFile ? ' · on preview_image.png' : ' · on built-in preview image') : ' · grey = dry, colour = with effect');
    $$(`#${pre}-list .fx-item`).forEach(el => el.classList.toggle('sel', el.dataset.id === id));
    if (kind === 'video') { if (!PV.anim) PV.anim = requestAnimationFrame(animPreview); }
    else {
      const cv = $('#afx-prev-cv'); drawAudioPreview(cv, null);
      renderAudioFxOffline(id, 22050).then(buf => { if (PV.cur.audio === id) drawAudioPreview(cv, buf); }).catch(() => { });
      if (PV.live) { const playing = PV.live.id; stopAudition(); if (playing) auditionAFX(id); }
    }
  }
  function animPreview(ts) {
    PV.anim = 0;
    if (!PV.R) return;
    const cv = $('#vfx-prev-cv'), pane = $('#pane-vfx');
    if (cv && PV.cur.video && pane.classList.contains('on') && cv.offsetParent) {
      const src = renderVideoFx(PV.cur.video, cv.width, cv.height, (ts || 0) / 1000);
      if (src) cv.getContext('2d').drawImage(src, 0, 0);
    }
    const tcv = $('#tr-prev-cv'), tpane = $('#pane-tr');
    if (tcv && PV.cur.transition && tpane && tpane.classList.contains('on') && tcv.offsetParent) {
      const cyc = ((ts || 0) / 1000) % 3.2, p = cyc < 0.4 ? 0 : cyc < 1.6 ? (cyc - 0.4) / 1.2 : cyc < 2.0 ? 1 : cyc < 3.2 ? 1 - (cyc - 2.0) / 1.2 : 0;
      const src = renderTransition(PV.cur.transition, tcv.width, tcv.height, smooth01(p), cyc);
      if (src) tcv.getContext('2d').drawImage(src, 0, 0);
    }
    PV.anim = requestAnimationFrame(animPreview);
  }
  async function auditionAFX(id) {
    const ctx = await ensureAudio(); stopAudition();
    if (!PV.demoRT || PV.demoRT.sampleRate !== ctx.sampleRate) PV.demoRT = makeDemo(ctx.sampleRate, 4);
    const s = ctx.createBufferSource(); s.buffer = PV.demoRT; s.loop = true;
    const inst = AFX.create(ctx, AFX.byId[id], {}), dry = ctx.createGain(), wet = ctx.createGain(), out = ctx.createGain();
    s.connect(dry); s.connect(inst.input); inst.output.connect(wet); dry.connect(out); wet.connect(out); out.connect(RT.master);
    dry.gain.value = PV.ab ? 0.8 : 0; wet.gain.value = PV.ab ? 0 : 0.8;
    s.start();
    PV.live = { id, s, inst, dry, wet, out };
    $('#afx-play').innerHTML = ic('stop', 12) + ' Stop';
    PV.meterRaf = requestAnimationFrame(function m() { if (!PV.live) return; RT.meterL *= 0.9; drawMetersAud(); PV.meterRaf = requestAnimationFrame(m); });
  }
  function drawMetersAud() { const was = S.playing; S.playing = true; try { drawMeters(); } finally { S.playing = was; } }
  function stopAudition() {
    if (!PV.live) return;
    try { PV.live.s.stop(); } catch (e) { } PV.live.inst.dispose(); try { PV.live.out.disconnect(); } catch (e) { }
    PV.live = null; cancelAnimationFrame(PV.meterRaf);
    const b = $('#afx-play'); if (b) b.innerHTML = ic('play', 12) + ' Preview';
  }
  function setAB(on) {
    PV.ab = on; $('#afx-ab').classList.toggle('on', on); $('#afx-ab').textContent = on ? 'B: bypass (dry)' : 'A: with effect';
    if (PV.live) { PV.live.dry.gain.value = on ? 0.8 : 0; PV.live.wet.gain.value = on ? 0 : 0.8; }
  }

  function renderFxList(kind) {
    const CAT = kind === 'video' ? VFX : AFX, box = $(kind === 'video' ? '#vfx-list' : '#afx-list'), q = $(kind === 'video' ? '#vfx-search' : '#afx-search').value.toLowerCase();
    box.innerHTML = ''; let letter = '';
    CAT.list.filter(d => d.name.toLowerCase().includes(q) || (d.cat || '').toLowerCase().includes(q)).forEach(d => {
      const L = d.name[0].toUpperCase(); if (L !== letter) { letter = L; box.appendChild(h('div', { class: 'list-letter' }, L)); }
      const th = h('canvas', { class: 'fx-thumb', width: kind === 'video' ? 80 : 80, height: 45 });
      if (kind === 'video') { const c = PV.vthumb.get(d.id); if (c) th.getContext('2d').drawImage(c, 0, 0, 80, 45); else PV.vq.push({ id: d.id, cv: th }); }
      else { const b = PV.athumb.get(d.id); if (b && PV.aimg) drawAudioPreview(th, b); else { if (PV.aimg) drawAudioPreview(th, null); PV.aq.push({ id: d.id, cv: th }); } }
      const it = h('div', { class: 'fx-item' + (PV.cur[kind] === d.id ? ' sel' : ''), draggable: 'true', 'data-id': d.id, title: 'Click to add to selected event · hover to preview · drag onto an event' },
        th, h('span', { class: 'fx-iname' }, d.name), h('small', null, d.cat),
        h('button', { class: 'plus', title: 'Add to selected event(s)', html: ic('plus', 12), onclick: () => addFxToSelection(kind, d.id) }));
      it.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', `bvfx:${kind}:${d.id}`); e.dataTransfer.effectAllowed = 'copy'; });
      it.addEventListener('click', e => {
        if (e.target.closest('.plus')) return;
        const hasTarget = selClips().some(c => c.type === kind) || (primaryClip() && primaryClip().type === kind);
        if (hasTarget) addFxToSelection(kind, d.id); else showFxPreview(kind, d.id);
      });
      if (kind === 'video') it.addEventListener('mouseenter', () => { if (document.documentElement.dataset.ui !== 'mobile') showFxPreview('video', d.id); });
      box.appendChild(it);
    });
    $(kind === 'video' ? '#vfx-count' : '#afx-count').textContent = CAT.list.length;
    if (kind === 'video') pumpVThumbs(); else if (PV.aStarted) pumpAThumbs();
  }
  function renderMediaList() {
    const box = $('#media-list'); if (!box) return; box.innerHTML = '';
    if (!S.media.length) { box.appendChild(h('div', { class: 'empty' }, h('div', { html: ic('import', 28) }), 'Drop video, audio or image files here', h('br'), h('button', { class: 'btn', onclick: e => openMediaPicker(e) }, 'Import Media…'))); return; }
    S.media.forEach(m => {
      let thumb;
      if (m.thumbs && m.thumbs.length) { thumb = h('canvas', { class: 'mthumb' }); thumb.width = 96; thumb.height = 54; thumb.getContext('2d').drawImage(m.thumbs[0].c, 0, 0, 96, 54); }
      else if (m.canvas) { thumb = h('canvas', { class: 'mthumb' }); thumb.width = 96; thumb.height = 54; thumb.getContext('2d').drawImage(m.canvas, 0, 0, 96, 54); }
      else if (m.peaks) { thumb = h('canvas', { class: 'mthumb' }); thumb.width = 96; thumb.height = 54; const g = thumb.getContext('2d'); g.fillStyle = '#123'; g.fillRect(0, 0, 96, 54); g.fillStyle = '#4fd1b0'; for (let x = 0; x < 96; x++) { const i = Math.floor(x / 96 * m.peaks.length); let mx = 0; for (let k = i; k < Math.min(m.peaks.length, i + Math.ceil(m.peaks.length / 96)); k++) mx = Math.max(mx, m.peaks[k]); g.fillRect(x, 27 - mx * 25, 1, Math.max(1, mx * 50)); } }
      else thumb = h('div', { class: 'mthumb icon', html: ic(m.kind.includes('audio') ? 'wave' : m.kind === 'image' ? 'image' : 'film', 22) });
      const kindTxt = { video: 'Video', audio: 'Audio', image: 'Image', 'gen-video': 'Generated video', 'gen-audio': 'Generated audio' }[m.kind];
      const it = h('div', { class: 'media-item' + (m.offline ? ' offline' : ''), draggable: 'true', title: 'Double-click or drag to add to the timeline' }, thumb,
        h('div', { class: 'mi-text' }, h('div', { class: 'mi-name' }, m.name), h('div', { class: 'mi-sub' }, `${kindTxt}${m.width ? ` · ${m.width}×${m.height}` : ''} · ${fmtDur(m.duration)}${m.kind === 'video' ? (m.hasAudio ? ' · A/V' : ' · no audio') : ''}${m.offline ? ' · OFFLINE' : ''}`)),
        h('button', { class: 'plus', title: 'Add at cursor', html: ic('plus', 12), onclick: e => { e.stopPropagation(); addMediaToTimeline(m, S.time, S.activeTrack); } }));
      it.addEventListener('dblclick', () => addMediaToTimeline(m, S.time, S.activeTrack));
      it.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', 'bvmedia:' + m.id); e.dataTransfer.effectAllowed = 'copy'; });
      const mediaMenu = (x, y) => showMenu(x, y, [['Add to Timeline at Cursor', () => addMediaToTimeline(m, S.time, S.activeTrack)], ['Replace Media…', () => chooseReplacement(m), !!m.gen], '-', ['Extract Audio (to Project Media)', () => extractMediaAudio(m), !(m.kind === 'video' && m.audioBuffer)], ['Save Audio as WAV…', () => saveMediaWAV(m), !m.audioBuffer], '-', ['Remove from Project', () => removeMedia(m)]]);
      it.insertBefore(h('button', { class: 'plus more', title: 'More…', html: ic('more', 12), onclick: e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); mediaMenu(r.left - 150, r.bottom + 2); } }), it.lastChild);
      it.addEventListener('contextmenu', e => { e.preventDefault(); mediaMenu(e.clientX, e.clientY); });
      box.appendChild(it);
    });
  }
  function chooseReplacement(target) {
    if (!target || target.gen) return;
    const input = h('input', { type: 'file', accept: 'video/*,audio/*,image/*,.mkv,.mov,.flac,.opus' });
    input.style.display = 'none';
    input.onchange = async () => {
      const file = input.files && input.files[0]; input.remove();
      if (file) await replaceMedia(target, file);
    };
    document.body.appendChild(input); input.click();
  }
  async function replaceMedia(target, file) {
    const kind = kindOf(file);
    if (!kind || kind !== target.kind) { toast('Choose a replacement with the same media type', 'warn'); return; }
    const oldName = target.name, oldUrl = target.url, oldId = target.id, oldRev = target.assetRevision || 0;
    stopPlayback();
    const loaded = await importFiles([file], null, true);
    const fresh = loaded && loaded[0];
    if (!fresh) return;
    const clips = allClips().filter(c => c.mediaId === oldId);
    Object.assign(target, fresh, { id: oldId, assetRevision: oldRev + 1 });
    for (let i = S.media.length - 1; i >= 0; i--) if (S.media[i] === fresh) S.media.splice(i, 1);
    for (const c of clips) {
      if (isFinite(target.duration)) {
        if (c.in >= target.duration) c.in = 0;
        const available = Math.max(0.001, (target.duration - c.in) / Math.max(0.01, c.speed || 1));
        c.dur = Math.max(0.001, Math.min(c.dur, available));
        c.fadeIn = Math.min(c.fadeIn || 0, c.dur); c.fadeOut = Math.min(c.fadeOut || 0, c.dur);
      }
    }
    for (const key of RT.procCache.keys()) if (key.startsWith(oldId + '|')) RT.procCache.delete(key);
    RT.vids.forEach((el, id) => { const c = clipById(id); if (c && c.mediaId === oldId) { el.pause(); el.src = target.url; el.__src = target.url; el.load(); } });
    if (oldUrl && oldUrl !== target.url && oldUrl.indexOf('blob:') === 0) URL.revokeObjectURL(oldUrl);
    if (kind === 'video') makeThumbs(target);
    commit(); renderMediaList(); renderInspector(); renderAll();
    toast('Replaced ' + oldName + ' with ' + target.name);
  }
  function removeMedia(m) {
    const used = allClips().filter(c => c.mediaId === m.id);
    const go = () => {
    S.tracks.forEach(t => { t.clips = t.clips.filter(c => c.mediaId !== m.id); });
    S.media.splice(S.media.indexOf(m), 1);
    commit(); renderMediaList(); renderInspector(); renderAll();
    };
    if (used.length) return askConfirm(`"${m.name}" is used by ${used.length} event(s). Remove media and those events?`, go);
    go();
  }
  function renderGenPanel() {
    const box = $('#gen-list'); box.innerHTML = '';
    const mk = (kind, defs, title) => {
      box.appendChild(h('div', { class: 'list-letter' }, title));
      Object.keys(defs).forEach(k => {
        const it = h('div', { class: 'fx-item' }, h('span', { class: 'fx-ico', html: ic(kind === 'video' ? 'gen' : 'tone', 13) }), h('span', { class: 'fx-iname' }, defs[k].name), defs[k].anim ? h('small', null, 'animated') : null,
          h('button', { class: 'plus', title: 'Add to timeline at cursor', html: ic('plus', 12), onclick: e => { e.stopPropagation(); const m = createGenMedia(kind, k, genDefaults(defs[k])); addMediaToTimeline(m, S.time, S.activeTrack); } }));
        it.onclick = () => showGenForm(kind, k);
        box.appendChild(it);
      });
    };
    mk('video', GEN_VIDEO, 'Video Generators');
    mk('audio', GEN_AUDIO, 'Audio Tones');
  }
  function showGenForm(kind, type) {
    const defs = (kind === 'video' ? GEN_VIDEO : GEN_AUDIO)[type], p = genDefaults(defs), f = $('#gen-form');
    f.innerHTML = ''; const old = RT.insp; RT.insp = [];
    f.appendChild(h('div', { class: 'gen-title' }, defs.name));
    paramForm(f, defs.params, p, () => { });
    f.appendChild(h('div', { class: 'chips' },
      h('button', { class: 'btn primary', onclick: () => { const m = createGenMedia(kind, type, p); addMediaToTimeline(m, S.time, S.activeTrack); } }, 'Add to Timeline'),
      h('button', { class: 'btn', onclick: () => { createGenMedia(kind, type, p); toast('Added to Project Media'); } }, 'Add to Media')));
    RT.insp = old;
  }

  /* ============================== MENUS ============================== */
  function showMenu(x, y, items) {
    closeMenus();
    const m = $('#ctxmenu'); m.innerHTML = '';
    items.filter(Boolean).forEach(it => { if (it === '-') m.appendChild(h('div', { class: 'sep' })); else m.appendChild(h('button', { class: 'ctx-item' + (it[2] ? ' dis' : ''), onclick: () => { if (RT.menuGuard || performance.now() < (RT.menuGuardUntil || 0)) return; closeMenus(); if (!it[2]) it[1](); } }, it[0])); });
    placePop(m, x, y);
  }
  function showClipMenu(x, y, c) {
    if (!c) { const at = trackById(S.activeTrack); showMenu(x, y, [['Paste at Cursor', () => pasteAt(S.time), !S.clipboard], ['Paste Repeat…  (Ctrl+B)', openPasteRepeat, !S.clipboard], ['Paste Track', () => pasteTrack(at), !S.trackClipboard], '-', ['Add Video Track', () => addTrack('video')], ['Add Audio Track', () => addTrack('audio')], ['Insert Audio Track Layer', () => insertTrackLayer('audio', at && at.type === 'audio' ? at : null)]]); return; }
    showMenu(x, y, [
      ['Split at Cursor  (S)', splitAtCursor], ['Freeze Frame at Cursor  (F)', freezeFrame], ['Cut  (Ctrl+X)', cutSel], ['Copy  (Ctrl+C)', copySel], ['Paste  (Ctrl+V)', () => pasteAt(S.time), !S.clipboard], ['Paste Repeat…  (Ctrl+B)', openPasteRepeat, !S.clipboard], ['Duplicate  (Ctrl+D)', duplicateSel], ['Delete  (Del)', deleteSel], '-',
      ['Group  (G)', groupSel], ['Ungroup  (U)', ungroupSel], '-',
      ['Add / Change Transition…', () => openFxPicker($('#inspector'), 'transition', id => applyTransitionTo(c, id)), !videoOf(c)],
      ['Remove Transition', () => { const v = videoOf(c); delete v.tr; commit(); renderInspector(); renderAll(); }, !(videoOf(c) && videoOf(c).tr)], '-',
      ['Extract Audio  (Ctrl+Shift+E)', () => extractAudio(c), !groupMembers(c).concat([c]).some(x => { const mm = x.type === 'video' && mediaById(x.mediaId); return mm && mm.audioBuffer; })],
      ['Copy Track', () => copyTrack(trackOf(c))], ['Duplicate Track', () => duplicateTrack(trackOf(c))], ['Insert Audio Track Layer', () => insertTrackLayer('audio', c.type === 'audio' ? trackOf(c) : null)], '-',
      ['Reset Speed', () => { setSpeed(c, 1); commit(); renderInspector(); renderAll(); }],
      [(groupMembers(c).every(x => x.reverse) ? '✓ ' : '') + '◀ Reverse Event  (R)', () => toggleReverse(S.sel.has(c.id) ? null : [c])],
      [(groupMembers(c).filter(x => x.type === 'audio').some(x => x.reverse) ? '✓ ' : '') + '◀ Reverse Audio Only  (Shift+R)', () => reverseAudioOnly(S.sel.has(c.id) ? null : [c]), !groupMembers(c).concat([c]).some(x => x.type === 'audio')],
      ['Add Video FX…', () => openFxPicker($('#inspector'), 'video', id => addFxToSelection('video', id))],
      ['Add Audio FX…', () => openFxPicker($('#inspector'), 'audio', id => addFxToSelection('audio', id))]
    ]);
  }

  /* ============================== PROJECT ============================== */
  function defaultProject(o) { return Object.assign({ name: 'Untitled', width: 1920, height: 1080, fps: 29.97, sampleRate: 48000, bg: '#000000' }, o || {}); }
  function newProject(P, keepMedia) {
    stopPlayback();
    S.proj = P;
    if (!keepMedia) { S.media = []; RT.procCache.clear(); }
    S.tracks = []; addTrack('video', true); addTrack('audio', true);
    S.sel.clear(); S.primary = null; S.time = 0; S.scrollX = 0; S.undo = []; S.redo = []; S.lastSnap = snapshot();
    S.activeTrack = S.tracks[0].id;
    applyProjectSettings(true);
    $('#start').classList.remove('show');
    renderTrackHeaders(); renderMediaList(); renderInspector(); renderAll(); syncHScroll();
  }
  function applyProjectSettings(regen) {
    if (!S.proj) return;
    $('#proj-title').textContent = S.proj.name;
    if (regen) S.media.filter(m => m.kind === 'gen-video').forEach(m => { renderGenVideo(m, 0); m.__t = null; });
    setPreviewQuality(S.quality);
    renderAll();
  }
  function saveProject() {
    if (!S.proj) return;
    const fonts = usedUploadedFonts().map(f => ({ family: f.family, file: f.file, data: fontB64(f.buf) }));
    const data = { app: 'BananaV', version: 2, fonts, proj: S.proj, tracks: S.tracks, media: S.media.map(m => ({ id: m.id, name: m.name, kind: m.kind, duration: isFinite(m.duration) ? m.duration : null, width: m.width, height: m.height, hasAudio: !!m.hasAudio, gen: m.gen || null, extractedFrom: m.extractedFrom || null })) };
    download(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), (S.proj.name || 'project').replace(/[^\w\- ]+/g, '_') + '.bvproj');
    toast('Project saved (.bvproj). Media files are referenced by name' + (fonts.length ? `; ${fonts.length} uploaded font${fonts.length > 1 ? 's are' : ' is'} saved inside it.` : '.'));
  }
  async function openProject(file) {
    try {
      const d = JSON.parse(await file.text());
      if (d.app !== 'BananaV') throw new Error('not a BananaV project');
      stopPlayback();
      for (const f of d.fonts || []) { try { if (!UFONTS.some(x => x.family === f.family)) { const buf = b64Buf(f.data), face = new FontFace(f.family, buf); await face.load(); document.fonts.add(face); UFONTS.push({ family: f.family, file: f.file, size: buf.byteLength, buf, face }); FDB.put({ family: f.family, file: f.file, buf, added: Date.now() }); } } catch (e) { } }
      UFONTS.sort((a, b) => a.family.localeCompare(b.family));
      S.proj = defaultProject(d.proj); S.tracks = d.tracks || []; migrateAllVfx();
      S.media = (d.media || []).map(m => {
        const mm = Object.assign({}, m, { duration: m.duration == null ? Infinity : m.duration });
        if (m.gen) { if (m.kind === 'gen-video') renderGenVideo(mm); else renderGenAudio(mm); }
        else mm.offline = true;
        return mm;
      });
      S.sel.clear(); S.primary = null; S.time = 0; S.undo = []; S.redo = []; S.lastSnap = snapshot();
      $('#start').classList.remove('show');
      applyProjectSettings(false); renderTrackHeaders(); renderMediaList(); renderInspector(); renderAll();
      const off = S.media.filter(m => m.offline);
      if (off.length) toast(`Project opened. Import ${off.length} media file(s) to relink: ${off.map(m => m.name).join(', ')}`, 'warn');
      else toast('Project opened');
    } catch (e) { toast('Could not open project: ' + e.message, 'err'); }
  }

  /* ============================== EXPORT ============================== */
  const RT_TYPES = [
    { fmt: 'webm', vc: 'vp9', ac: 'opus', mime: 'video/webm;codecs=vp9,opus' },
    { fmt: 'webm', vc: 'vp8', ac: 'opus', mime: 'video/webm;codecs=vp8,opus' },
    { fmt: 'webm', vc: 'av1', ac: 'opus', mime: 'video/webm;codecs=av01,opus' },
    { fmt: 'webm', vc: 'h264', ac: 'opus', mime: 'video/webm;codecs=h264,opus' },
    { fmt: 'mp4', vc: 'h264', ac: 'aac', mime: 'video/mp4;codecs=avc1.640028,mp4a.40.2' },
    { fmt: 'mp4', vc: 'h264', ac: 'aac', mime: 'video/mp4;codecs=avc1,mp4a.40.2' },
    { fmt: 'mp4', vc: 'h264', ac: 'opus', mime: 'video/mp4;codecs=avc1,opus' },
    { fmt: 'mp4', vc: 'h265', ac: 'aac', mime: 'video/mp4;codecs=hvc1.1.6.L120.90,mp4a.40.2' },
    { fmt: 'mp4', vc: 'vp9', ac: 'opus', mime: 'video/mp4;codecs=vp09.00.10.08,opus' },
    { fmt: 'mp4', vc: 'av1', ac: 'opus', mime: 'video/mp4;codecs=av01.0.08M.08,opus' },
    { fmt: 'mkv', vc: 'h264', ac: 'opus', mime: 'video/x-matroska;codecs=avc1,opus' },
    { fmt: 'mkv', vc: 'vp9', ac: 'opus', mime: 'video/x-matroska;codecs=vp9,opus' }
  ];
  const VC_NAMES = {
    vp8: 'VP8', vp9: 'VP9', av1: 'AV1', h264: 'H.264 / AVC', h265: 'H.265 / HEVC',
    'ff-prores_proxy': 'Apple ProRes 422 Proxy', 'ff-prores_lt': 'Apple ProRes 422 LT', 'ff-prores': 'Apple ProRes 422',
    'ff-prores_hq': 'Apple ProRes 422 HQ', 'ff-prores4444': 'Apple ProRes 4444', 'ff-x264': 'H.264 (x264)', 'ff-mjpeg': 'Motion JPEG',
    'ff-wmv2': 'WMV2 (Windows Media Video 8)', 'ff-wmv1': 'WMV1 (Windows Media Video 7)'
  };
  const AC_NAMES = { opus: 'Opus', aac: 'AAC', wmav2: 'WMA v2 (Windows Media Audio)', wmav1: 'WMA v1', pcm16: 'PCM 16-bit', pcm24: 'PCM 24-bit', f32: 'PCM 32-bit float', none: 'No audio' };
  const FMT_NAMES = { webm: 'WebM (.webm)', mp4: 'MP4 (.mp4)', mov: 'QuickTime MOV (.mov)', mkv: 'Matroska (.mkv)', wmv: 'WMV — Windows Media Video (.wmv)', wav: 'WAV — audio only (.wav)', png: 'PNG — current frame (.png)', jpg: 'JPG — current frame (.jpg)', webp: 'WebP — current frame (.webp)' };
  const ENGINE_NAMES = { builtin: 'BananaV WebM muxer (WebCodecs)', mediabunny: 'MediaBunny (WebCodecs)', ffmpeg: 'FFmpeg.wasm', mediarecorder: 'MediaRecorder' };
  const FF_CODECS = ['ff-prores_hq', 'ff-prores', 'ff-prores_lt', 'ff-prores_proxy', 'ff-prores4444', 'ff-x264', 'ff-mjpeg'];
  const FF_WMV_CODECS = ['ff-wmv2', 'ff-wmv1'];
  const EX_TEMPLATES = [
    { name: 'Internet HD 1080p — WebM VP9', fmt: 'webm', vc: 'vp9', w: 1920, h: 1080, vbr: 12, abr: 192 },
    { name: 'Internet HD 720p — WebM VP9', fmt: 'webm', vc: 'vp9', w: 1280, h: 720, vbr: 6, abr: 160 },
    { name: 'Internet 4K UHD — WebM VP9', fmt: 'webm', vc: 'vp9', w: 3840, h: 2160, vbr: 40, abr: 256 },
    { name: 'MP4 1080p — H.264 + AAC (MediaBunny)', fmt: 'mp4', vc: 'h264', ac: 'aac', w: 1920, h: 1080, vbr: 16, abr: 192, method: 'frame' },
    { name: 'MOV 1080p — H.264 + AAC (MediaBunny)', fmt: 'mov', vc: 'h264', ac: 'aac', w: 1920, h: 1080, vbr: 20, abr: 256, method: 'frame' },
    { name: 'MOV 1080p — Apple ProRes 422 HQ + PCM 24-bit (FFmpeg)', fmt: 'mov', vc: 'ff-prores_hq', ac: 'pcm24', w: 1920, h: 1080, vbr: 40, abr: 320, method: 'frame' },
    { name: 'MOV 1080p — Apple ProRes 422 + PCM 16-bit (FFmpeg)', fmt: 'mov', vc: 'ff-prores', ac: 'pcm16', w: 1920, h: 1080, vbr: 30, abr: 320, method: 'frame' },
    { name: 'MOV — H.264 x264 + AAC (FFmpeg)', fmt: 'mov', vc: 'ff-x264', ac: 'aac', w: 0, h: 0, vbr: 12, abr: 192, method: 'frame' },
    { name: 'MP4 1080p — H.264 + AAC (real-time)', fmt: 'mp4', vc: 'h264', w: 1920, h: 1080, vbr: 16, abr: 192, method: 'realtime' },
    { name: 'Vertical 1080×1920 — Shorts / Reels / TikTok', fmt: 'webm', vc: 'vp9', w: 1080, h: 1920, vbr: 10, abr: 192 },
    { name: 'Square 1080×1080 — Social', fmt: 'webm', vc: 'vp9', w: 1080, h: 1080, vbr: 8, abr: 192 },
    { name: 'Archive — WebM VP8 high bitrate', fmt: 'webm', vc: 'vp8', w: 0, h: 0, vbr: 50, abr: 320 },
    { name: 'WMV 1080p — WMV2 + WMA (FFmpeg)', fmt: 'wmv', vc: 'ff-wmv2', ac: 'wmav2', w: 1920, h: 1080, vbr: 12, abr: 192, method: 'frame' },
    { name: 'Audio — WAV 48 kHz 24-bit', fmt: 'wav', sr: 48000, bits: 'pcm24' },
    { name: 'Still — PNG current frame', fmt: 'png' },
    { name: 'Still — JPG current frame', fmt: 'jpg' },
    { name: 'Still — WebP current frame', fmt: 'webp' },
    { name: 'Custom', custom: true }
  ];
  const RES_LIST = [[0, 0, 'Match project'], [3840, 2160, '3840×2160 (4K UHD)'], [2560, 1440, '2560×1440 (QHD)'], [1920, 1080, '1920×1080 (Full HD)'], [1280, 720, '1280×720 (HD)'], [854, 480, '854×480 (SD)'], [640, 360, '640×360'], [1080, 1920, '1080×1920 (Vertical)'], [1080, 1080, '1080×1080 (Square)'], [-1, -1, 'Custom…']];
  function rtSupported() { return typeof MediaRecorder !== 'undefined' ? RT_TYPES.filter(t => { try { return MediaRecorder.isTypeSupported(t.mime); } catch (e) { return false; } }) : []; }
  let FBF = null;
  async function fbfSupport() {
    if (FBF) return FBF;
    FBF = { vp8: false, vp9: false, h264: false, h265: false, av1: false, opus: false, aac: false };
    if (typeof VideoEncoder !== 'undefined') {
      for (const [k, codec] of [['vp8', 'vp8'], ['vp9', 'vp09.00.41.08'], ['h264', 'avc1.640028'], ['h265', 'hvc1.1.6.L120.B0'], ['av1', 'av01.0.08M.08']]) {
        try { const s = await VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 4e6, framerate: 30 }); FBF[k] = !!s.supported; } catch (e) { }
      }
    }
    if (typeof AudioEncoder !== 'undefined') {
      for (const [k, codec] of [['opus', 'opus'], ['aac', 'mp4a.40.2']]) {
        try { const s = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }); FBF[k] = !!s.supported; } catch (e) { }
      }
    }
    return FBF;
  }
  /** which encoder engine handles a given format/method/codec */
  function engineOf(fmt, method, vc) {
    if (fmt === 'wmv' || String(vc).startsWith('ff-')) return 'ffmpeg';
    if (method === 'frame') return fmt === 'webm' ? 'builtin' : 'mediabunny';
    return 'mediarecorder';
  }
  function codecChoices(fb, rts, method, f) {
    let v = [], a = [];
    const mbV = ['h264', 'h265', 'vp9', 'av1', 'vp8'].filter(k => fb[k]);
    if (f === 'wmv') { v = FF_WMV_CODECS.slice(); a = null; }
    else if (method === 'frame') {
      if (f === 'webm') { v = ['vp9', 'vp8'].filter(k => fb[k]); a = fb.opus ? ['opus'] : []; }
      else if (f === 'mp4') { v = mbV.filter(k => k !== 'vp8'); a = [fb.aac && 'aac', fb.opus && 'opus', 'pcm16', 'pcm24'].filter(Boolean); }
      else if (f === 'mkv') { v = mbV; a = [fb.opus && 'opus', fb.aac && 'aac', 'pcm16', 'pcm24'].filter(Boolean); }
      else if (f === 'mov') { v = mbV.filter(k => k === 'h264' || k === 'h265').concat(FF_CODECS); a = null; }
    } else {
      if (f === 'mov') { v = FF_CODECS.slice(); a = null; }
      else { v = [...new Set(rts.filter(t => t.fmt === f).map(t => t.vc))]; a = null; }
    }
    return { v, a };
  }
  function audioChoicesFor(fb, rts, method, f, vc) {
    const eng = engineOf(f, method, vc);
    if (f === 'wmv') return ['wmav2', 'wmav1', 'pcm16', 'none'];
    if (eng === 'ffmpeg') return ['pcm24', 'pcm16', 'aac', 'none'];
    if (eng === 'mediabunny') {
      if (f === 'mov') return [fb.aac && 'aac', 'pcm24', 'pcm16', 'none'].filter(Boolean);
      return codecChoices(fb, rts, method, f).a.concat(['none']);
    }
    if (eng === 'builtin') return (fb.opus ? ['opus'] : []).concat(['none']);
    return [...new Set(rts.filter(t => t.fmt === f && t.vc === vc).map(t => t.ac))].concat(['none']);
  }
  async function openExport() {
    if (!S.proj) return;
    stopPlayback();
    const d = $('#dlg-export'); d.classList.add('show');
    const fb = await fbfSupport(), rts = rtSupported();
    const tpl = $('#ex-template'); tpl.innerHTML = ''; EX_TEMPLATES.forEach((t, i) => tpl.appendChild(h('option', { value: i }, t.name)));
    const res = $('#ex-res'); res.innerHTML = ''; RES_LIST.forEach((r, i) => res.appendChild(h('option', { value: i }, r[2] + (i === 0 ? ` (${S.proj.width}×${S.proj.height})` : ''))));
    const fpsSel = $('#ex-fps'); fpsSel.innerHTML = ''; fpsSel.appendChild(h('option', { value: 0 }, `Match project (${S.proj.fps})`)); FPS_LIST.forEach(f => fpsSel.appendChild(h('option', { value: f }, f + ' fps'))); fpsSel.appendChild(h('option', { value: -1 }, 'Custom…'));
    const srSel = $('#ex-sr'); srSel.innerHTML = ''; [22050, 32000, 44100, 48000, 88200, 96000].forEach(r => srSel.appendChild(h('option', { value: r }, r + ' Hz'))); srSel.value = S.proj.sampleRate || 48000;
    $('#ex-name').value = (S.proj.name || 'BananaV export').replace(/[^\w\- ]+/g, '_');
    const q = $('#ex-quality'); q.innerHTML = ''; Object.keys(RENDER_STYLES).forEach(k => q.appendChild(h('option', { value: k }, RENDER_STYLES[k].label)));
    const fmt = $('#ex-format');
    const hasWC = fb.vp8 || fb.vp9 || fb.h264;
    const refresh = () => {
      const method = $('#ex-method').value;
      let fmts;
      if (method === 'frame') fmts = [(fb.vp8 || fb.vp9) && 'webm', (fb.h264 || fb.h265 || fb.vp9 || fb.av1) && 'mp4', 'mov', (fb.h264 || fb.vp9 || fb.vp8) && 'mkv', (fb.vp8 || fb.vp9 || rts.some(t => t.fmt === 'webm')) && 'wmv'].filter(Boolean);
      else fmts = [...new Set(rts.map(t => t.fmt))].concat(rts.some(t => t.fmt === 'webm') ? ['mov', 'wmv'] : []);
      const all = fmts.concat(['wav', 'png', 'jpg', 'webp']);
      const cur = fmt.value; fmt.innerHTML = ''; all.forEach(f => fmt.appendChild(h('option', { value: f }, FMT_NAMES[f]))); fmt.value = all.includes(cur) ? cur : all[0];
      const f = fmt.value, isStill = f === 'png' || f === 'jpg' || f === 'webp', isAV = f !== 'wav' && !isStill;
      $$('.ex-video').forEach(e => { e.style.display = isAV ? '' : 'none'; });
      $$('.ex-audio').forEach(e => { e.style.display = isStill ? 'none' : ''; });
      $$('.ex-wav').forEach(e => { e.style.display = f === 'wav' ? '' : 'none'; });
      $$('.ex-imgq').forEach(e => { e.style.display = (f === 'jpg' || f === 'webp') ? '' : 'none'; });
      if ($('#ex-fps-custom')) $('#ex-fps-custom').style.display = isAV && +fpsSel.value === -1 ? '' : 'none';
      if ($('#ex-imgq-n')) $('#ex-imgq-n').textContent = ($('#ex-imgq') ? $('#ex-imgq').value : 92) + '%';
      const vcs = isAV ? codecChoices(fb, rts, method, f).v : [];
      const vcSel = $('#ex-vcodec'), cv = vcSel.value; vcSel.innerHTML = '';
      vcs.forEach(v => vcSel.appendChild(h('option', { value: v }, VC_NAMES[v] + ' — ' + ENGINE_NAMES[engineOf(f, method, v)])));
      if (vcs.includes(cv)) vcSel.value = cv;
      const acs = isAV ? audioChoicesFor(fb, rts, method, f, vcSel.value) : [];
      const acSel = $('#ex-acodec'), ca = acSel.value; acSel.innerHTML = ''; acs.forEach(a => acSel.appendChild(h('option', { value: a }, AC_NAMES[a]))); if (acs.includes(ca)) acSel.value = ca;
      const eng = isAV ? engineOf(f, method, vcSel.value) : null, lossyA = isAV && (acSel.value === 'aac' || acSel.value === 'opus');
      $$('.ex-lossy').forEach(e => { e.style.display = lossyA ? '' : 'none'; });
      const prores = /prores|mjpeg/.test(vcSel.value);
      $$('.ex-brate').forEach(e => { e.style.display = isAV && !prores ? '' : 'none'; });
      $('#ex-custom').style.display = +res.value === RES_LIST.length - 1 ? '' : 'none';
      const dur = rangeOf($('#ex-range').value); const len = Math.max(0, dur.end - dur.start);
      const vbr = +$('#ex-vbr').value, abr = +$('#ex-abr').value;
      let info = `Duration ${tc(len)}`;
      if (isAV && !prores) info += ` · est. size ${((vbr * 1e6 + (lossyA ? abr * 1e3 : +srSel.value * 16 * +$('#ex-ch').value)) * len / 8 / 1048576).toFixed(1)} MB`;
      if (prores) info += ' · ProRes size depends on resolution (~120–250 Mbps at 1080p)';
      if (f === 'wav') { const by = { pcm16: 2, pcm24: 3, f32: 4 }[$('#ex-bits').value]; info += ` · ${(len * +srSel.value * by * (+$('#ex-ch').value) / 1048576).toFixed(1)} MB`; }
      if (eng) info += ` · Encoder: ${ENGINE_NAMES[eng]}`;
      if (eng === 'ffmpeg') info += ' (downloads ~31 MB FFmpeg core on first use; renders a VP9 intermediate, then transcodes)';
      if (eng === 'mediabunny') info += ' (loaded from CDN on first use)';
      if (eng === 'builtin' && acSel.value === 'opus') info += ' · Opus at 48 kHz';
      const cmSel = $('#ex-cm');
      if (cmSel) {
        cmSel.disabled = method === 'realtime';
        if (isAV && method !== 'realtime') { const r = RES_LIST[+res.value] || [0, 0]; const ww = r[0] > 0 ? r[0] : r[0] === -1 ? +$('#ex-w').value : S.proj.width, hh = r[1] > 0 ? r[1] : r[0] === -1 ? +$('#ex-h').value : S.proj.height; info += ` · Colour: ${CMATRIX[resolveCM(cmSel.value, ww, hh, +$('#ex-fps').value || S.proj.fps)].label}, TV range (tagged in the file)`; }
        else if (isAV) info += ' · Colour matrix: browser default (real-time recording)';
      }
      if (method === 'realtime' && isAV) info += ' · records while playing in real time';
      if (!hasWC && method === 'frame') info += ' · WebCodecs unavailable in this browser — use Real-time';
      $('#ex-info').textContent = info;
      $('#ex-vbr-n').textContent = vbr + ' Mbps';
    };
    tpl.onchange = () => {
      const t = EX_TEMPLATES[+tpl.value]; if (t.custom) return;
      if (t.method) $('#ex-method').value = t.method === 'frame' && !hasWC ? 'realtime' : t.method; else if (t.fmt === 'webm' && (fb.vp8 || fb.vp9)) $('#ex-method').value = 'frame';
      refresh();
      if ([...fmt.options].some(o => o.value === t.fmt)) fmt.value = t.fmt;
      refresh();
      if (t.vc && [...$('#ex-vcodec').options].some(o => o.value === t.vc)) $('#ex-vcodec').value = t.vc;
      refresh();
      if (t.ac && [...$('#ex-acodec').options].some(o => o.value === t.ac)) $('#ex-acodec').value = t.ac;
      if (t.w != null) { const i = RES_LIST.findIndex(r => r[0] === t.w && r[1] === t.h); res.value = i >= 0 ? i : 0; }
      if (t.vbr) $('#ex-vbr').value = t.vbr; if (t.abr) $('#ex-abr').value = t.abr;
      if (t.sr) srSel.value = t.sr; if (t.bits) $('#ex-bits').value = t.bits;
      refresh();
    };
    ['#ex-method', '#ex-format', '#ex-vcodec', '#ex-acodec', '#ex-res', '#ex-vbr', '#ex-abr', '#ex-range', '#ex-bits', '#ex-ch', '#ex-sr', '#ex-cm', '#ex-fps', '#ex-fps-custom', '#ex-imgq', '#ex-w', '#ex-h'].forEach(s => { const e = $(s); if (!e) return; const prev = e.onchange; e.oninput = e.onchange = ev => { if (prev && prev !== refresh) prev(ev); refresh(ev); }; });
    $('#ex-method').value = hasWC ? 'frame' : 'realtime';
    tpl.value = 0; tpl.onchange();
  }

  /* ---------------- external libraries (loaded on demand from CDN) ---------------- */
  const LIB = {
    mediabunny: ['https://cdn.jsdelivr.net/npm/mediabunny@1.66.4/+esm', 'https://esm.sh/mediabunny@1.66.4'],
    ffmpeg: ['https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/umd/', 'https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/umd/'],
    ffcore: ['https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/', 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/']
  };
  let MBLIB = null, FFLIB = null;
  async function loadMediaBunny() {
    if (MBLIB) return MBLIB;
    if (window.Mediabunny && window.Mediabunny.Output) return (MBLIB = window.Mediabunny);
    let err;
    for (const u of LIB.mediabunny) { try { const m = await import(u); if (m && m.Output) return (MBLIB = m); } catch (e) { err = e; } }
    throw new Error('Could not load MediaBunny from the CDN (' + (err && err.message) + '). An internet connection is needed the first time.');
  }
  function loadScriptOnce(urls) {
    return new Promise((res, rej) => {
      let i = 0;
      const next = () => { if (i >= urls.length) return rej(new Error('could not load ' + urls[0])); const s = document.createElement('script'); s.src = urls[i++]; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = () => { s.remove(); next(); }; document.head.appendChild(s); };
      next();
    });
  }
  async function fetchBlobURL(urls, type, label) {
    let err;
    for (const u of urls) {
      try {
        const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status);
        const total = +r.headers.get('content-length') || 0;
        let blob;
        if (r.body && r.body.getReader && total) {
          const rd = r.body.getReader(), parts = []; let got = 0;
          for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; busy(`Downloading ${label}… ${(got / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`, got / total, false); }
          blob = new Blob(parts, { type });
        } else blob = new Blob([await r.arrayBuffer()], { type });
        return URL.createObjectURL(blob);
      } catch (e) { err = e; }
    }
    throw new Error(`Could not download ${label} (${err && err.message})`);
  }
  async function loadFFmpeg() {
    if (FFLIB) return FFLIB;
    busy('Loading FFmpeg.wasm…');
    if (!window.FFmpegWASM) await loadScriptOnce(LIB.ffmpeg.map(b => b + 'ffmpeg.js'));
    // workers can't start from a CDN origin → serve worker, core and wasm from blob: URLs
    const classWorkerURL = await fetchBlobURL(LIB.ffmpeg.map(b => b + '814.ffmpeg.js'), 'text/javascript', 'FFmpeg worker');
    const coreURL = await fetchBlobURL(LIB.ffcore.map(b => b + 'ffmpeg-core.js'), 'text/javascript', 'FFmpeg core');
    const wasmURL = await fetchBlobURL(LIB.ffcore.map(b => b + 'ffmpeg-core.wasm'), 'application/wasm', 'FFmpeg core (WASM)');
    busy('Starting FFmpeg…');
    const ff = new window.FFmpegWASM.FFmpeg();
    try { await ff.load({ coreURL, wasmURL, classWorkerURL }); }
    catch (e) { throw new Error('FFmpeg.wasm failed to start (' + (e.message || e) + ').' + (location.protocol === 'file:' ? ' Browsers may block its worker on file:// pages — serve the BananaV folder over http (e.g. "python -m http.server") and try again, or use the MediaBunny H.264 MOV option.' : '')); }
    return (FFLIB = ff);
  }
  const FPS_EXACT = { 23.976: 24000 / 1001, 29.97: 30000 / 1001, 59.94: 60000 / 1001 };
  const FPS_STR = { 23.976: '24000/1001', 29.97: '30000/1001', 59.94: '60000/1001' };
  function mbQuality(MB, bitrate, cbr) {
    try { return new MB.Quality(cbr ? { bitrate: Math.round(bitrate), bitrateMode: 'constant' } : { bitrate: Math.round(bitrate) }); }
    catch (e) { return new MB.Quality({ bitrate: Math.round(bitrate) }); }
  }
  function sliceAudioBuffer(ab, s0, s1) {
    const n = Math.max(1, s1 - s0), out = new AudioBuffer({ length: n, numberOfChannels: ab.numberOfChannels, sampleRate: ab.sampleRate });
    for (let c = 0; c < ab.numberOfChannels; c++) out.copyToChannel(ab.getChannelData(c).subarray(s0, s1), c);
    return out;
  }
  const MB_VC = { h264: 'avc', h265: 'hevc', vp9: 'vp9', av1: 'av1', vp8: 'vp8' };
  const MB_AC = { aac: 'aac', opus: 'opus', pcm16: 'pcm-s16', pcm24: 'pcm-s24' };
  const MIME = { mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm' };

  /** Frame-by-frame render through MediaBunny → MP4 / MOV / MKV */
  async function exportMediaBunny(o) {
    if (typeof VideoEncoder === 'undefined') throw new Error('WebCodecs not available — choose Real-time + an FFmpeg MOV codec');
    busy('Loading MediaBunny…');
    const MB = await loadMediaBunny();
    const Fmt = { mp4: MB.Mp4OutputFormat, mov: MB.MovOutputFormat, mkv: MB.MkvOutputFormat, webm: MB.WebMOutputFormat }[o.fmt];
    if (!Fmt) throw new Error('MediaBunny does not provide ' + o.fmt.toUpperCase() + ' output in this version');
    const vcodec = MB_VC[o.vc];
    if (MB.canEncodeVideo) { let ok = true; try { ok = await MB.canEncodeVideo(vcodec, { width: o.w, height: o.h }); } catch (e) { } if (!ok) throw new Error(`${VC_NAMES[o.vc]} ${o.w}×${o.h} can't be encoded by this browser`); }
    const st = beginExportMode(o);
    const output = new MB.Output({ format: new Fmt(), target: new MB.BufferTarget() });
    const useSamples = !!(CMATRIX[o.cm] && MB.VideoSampleSource && MB.VideoSample && !RT.noI420);
    const vsrc = useSamples ? new MB.VideoSampleSource({ codec: vcodec, bitrate: mbQuality(MB, o.vbr, o.cbr), keyFrameInterval: 2, latencyMode: 'quality' })
      : new MB.CanvasSource(RT.renderer.canvas, { codec: vcodec, quality: mbQuality(MB, o.vbr, o.cbr), keyFrameInterval: 2, latencyMode: 'quality' });
    output.addVideoTrack(vsrc, { frameRate: FPS_EXACT[o.fps] || o.fps });
    let asrc = null, ab = null;
    if (o.ac && o.ac !== 'none') {
      const acodec = MB_AC[o.ac];
      const sr = o.ac === 'opus' ? 48000 : o.ac === 'aac' ? (o.sr === 44100 ? 44100 : 48000) : o.sr;
      busy('Rendering audio mix…', 0, true);
      ab = await renderAudioOffline(o.range, sr, o.ch);
      asrc = new MB.AudioBufferSource(acodec.startsWith('pcm') ? { codec: acodec } : { codec: acodec, quality: mbQuality(MB, o.abr) });
      output.addAudioTrack(asrc);
    }
    await output.start();
    const { start, end } = o.range, n = Math.max(1, Math.round((end - start) * o.fps));
    let aPos = 0; const aStep = ab ? ab.sampleRate : 0;
    fastReset(); FAST.on = o.decoder !== 'compat';
    exportBegin(o, `Rendering ${o.fmt.toUpperCase()} · ${VC_NAMES[o.vc] || o.vc} · ${o.w}×${o.h}`);
    try {
      for (let i = 0; i < n; i++) {
        if (RT.cancel) { await output.cancel(); return; }
        const t = start + i / o.fps;
        fastBeginFrame(i);
        await renderExactFrame(t, st, o.fps);
        if (useSamples) { const vf = exportVideoFrame(o, i), smp = new MB.VideoSample(vf); try { await vsrc.add(smp); } finally { smp.close(); vf.close(); } }
        else await vsrc.add(i / o.fps, 1 / o.fps);
        fastEndFrame();
        // interleave audio in 1-second chunks so the muxer never buffers too much
        while (ab && aPos < ab.length && aPos / ab.sampleRate <= (i + 1) / o.fps + 1) { const e = Math.min(ab.length, aPos + aStep); await asrc.add(sliceAudioBuffer(ab, aPos, e)); aPos = e; }
        exportProgress(i, n, t, FAST.stats.fast ? 'fast decode' : '', i === 0 || i === n - 1);
        await exportYield();
      }
      while (ab && aPos < ab.length) { const e = Math.min(ab.length, aPos + aStep); await asrc.add(sliceAudioBuffer(ab, aPos, e)); aPos = e; }
      busy(`Finalizing ${o.fmt.toUpperCase()}…`); await exportYield(true);
      vsrc.close(); if (asrc) asrc.close();
      await output.finalize();
    } catch (e) { try { await output.cancel(); } catch (e2) { } throw e; }
    fastReset();
    const buf = output.target.buffer;
    download(new Blob([buf], { type: MIME[o.fmt] }), o.name + '.' + o.fmt);
  }

  /** MOV via FFmpeg.wasm: render a high-bitrate VP9 intermediate + WAV, then transcode (ProRes / x264 / MJPEG) */
  async function exportFFmpeg(o) {
    const ff = await loadFFmpeg();
    const fb = await fbfSupport();
    // 1) intermediate video (no audio)
    const hi = Math.max(o.vbr, Math.min(120e6, o.w * o.h * o.fps * 0.6));
    let vblob;
    if (o.method === 'frame' && (fb.vp9 || fb.vp8)) vblob = await exportFrames(Object.assign({}, o, { fmt: 'webm', vc: fb.vp9 ? 'vp9' : 'vp8', ac: 'none', vbr: hi, cbr: false }), true);
    else {
      const rt = rtSupported().find(t => t.fmt === 'webm');
      if (!rt) throw new Error('No WebM recorder available for the FFmpeg intermediate');
      vblob = await exportRealtime(Object.assign({}, o, { fmt: 'webm', vc: rt.vc, ac: 'none', vbr: hi }), true);
    }
    if (RT.cancel || !vblob) return;
    // 2) audio as WAV (lossless into FFmpeg)
    let wav = null;
    const audioSr = (o.ac === 'wmav2' || o.ac === 'wmav1') ? Math.min(48000, o.sr) : o.sr;
    if (o.ac !== 'none') { busy('Rendering audio mix…'); await exportYield(true); const ab = await renderAudioOffline(o.range, audioSr, o.ch); busy('Encoding WAV for FFmpeg…'); await exportYield(true); wav = encodeWAV(ab, o.ac === 'pcm16' ? 'pcm16' : 'pcm24'); }
    // 3) transcode
    busy('FFmpeg: preparing files…'); await exportYield(true);
    await ff.writeFile('bv_in.webm', new Uint8Array(await vblob.arrayBuffer()));
    if (wav) await ff.writeFile('bv_in.wav', new Uint8Array(await wav.arrayBuffer()));
    const isWMV = o.fmt === 'wmv';
    const V = {
      'ff-prores_proxy': ['-c:v', 'prores_ks', '-profile:v', '0', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0'],
      'ff-prores_lt': ['-c:v', 'prores_ks', '-profile:v', '1', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0'],
      'ff-prores': ['-c:v', 'prores_ks', '-profile:v', '2', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0'],
      'ff-prores_hq': ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0'],
      'ff-prores4444': ['-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuv444p10le', '-vendor', 'apl0'],
      'ff-x264': ['-c:v', 'libx264', '-preset', 'medium', '-b:v', Math.round(o.vbr / 1000) + 'k', '-maxrate', Math.round(o.vbr * 1.5 / 1000) + 'k', '-bufsize', Math.round(o.vbr * 2 / 1000) + 'k', '-pix_fmt', 'yuv420p'],
      'ff-mjpeg': ['-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj422p'],
      'ff-wmv2': ['-c:v', 'wmv2', '-b:v', Math.round(o.vbr / 1000) + 'k', '-pix_fmt', 'yuv420p'],
      'ff-wmv1': ['-c:v', 'wmv1', '-b:v', Math.round(o.vbr / 1000) + 'k', '-pix_fmt', 'yuv420p']
    }[o.vc || (isWMV ? 'ff-wmv2' : 'ff-x264')];
    const A = o.ac === 'aac' ? ['-c:a', 'aac', '-b:a', Math.round(o.abr / 1000) + 'k'] : o.ac === 'wmav2' ? ['-c:a', 'wmav2', '-b:a', Math.round(o.abr / 1000) + 'k'] : o.ac === 'wmav1' ? ['-c:a', 'wmav1', '-b:a', Math.round(o.abr / 1000) + 'k'] : o.ac === 'pcm16' ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'pcm_s24le'];
    const cmf = CMATRIX[o.cm], CMF = (!isWMV && cmf) ? ['-colorspace', cmf.ff[0], '-color_primaries', cmf.ff[1], '-color_trc', cmf.ff[2], '-color_range', /mjpeg/.test(o.vc) ? 'pc' : 'tv'] : [];
    const outFile = isWMV ? 'bv_out.wmv' : 'bv_out.mov';
    const outArgs = isWMV ? ['-f', 'asf', outFile] : ['-movflags', '+faststart', '-f', 'mov', outFile];
    const args = ['-y', '-i', 'bv_in.webm'].concat(wav ? ['-i', 'bv_in.wav', '-map', '0:v:0', '-map', '1:a:0'] : ['-map', '0:v:0'], V, CMF, ['-r', FPS_STR[o.fps] || String(o.fps)], wav ? A : [], wav ? ['-shortest'] : [], outArgs);
    const logs = [];
    const onLog = e => { logs.push(e.message); if (logs.length > 40) logs.shift(); };
    const onProg = e => { const p = clamp(e.progress || 0, 0, 1); busy(`FFmpeg: encoding ${VC_NAMES[o.vc] || o.vc} ${isWMV ? 'WMV' : 'MOV'}… ${(p * 100).toFixed(0)}%`, p, true); if (RT.cancel) { try { ff.terminate(); } catch (x) { } FFLIB = null; } };
    ff.on('log', onLog); ff.on('progress', onProg);
    let code;
    try { code = await ff.exec(args); }
    catch (e) { if (RT.cancel) return; throw new Error('FFmpeg error: ' + (e.message || e)); }
    finally { try { ff.off('log', onLog); ff.off('progress', onProg); } catch (e) { } }
    if (RT.cancel) return;
    if (code) throw new Error('FFmpeg exited with code ' + code + ': ' + logs.slice(-3).join(' | '));
    const data = await ff.readFile(outFile);
    for (const f of ['bv_in.webm', 'bv_in.wav', outFile]) { try { await ff.deleteFile(f); } catch (e) { } }
    download(new Blob([data], { type: isWMV ? 'video/x-ms-wmv' : 'video/quicktime' }), o.name + (isWMV ? '.wmv' : '.mov'));
  }
  function rangeOf(v) {
    const end = projectEnd();
    if (v === 'cursor') return { start: Math.min(S.time, end), end };
    if (v === 'selection') { const cs = selClips(); if (cs.length) return { start: Math.min(...cs.map(c => c.start)), end: Math.max(...cs.map(c => c.start + c.dur)) }; }
    return { start: 0, end };
  }
  function exportOptions() {
    const ri = +$('#ex-res').value, r = RES_LIST[ri];
    let w = r[0], hh = r[1];
    if (w === 0) { w = S.proj.width; hh = S.proj.height; }
    if (w === -1) { w = +$('#ex-w').value || S.proj.width; hh = +$('#ex-h').value || S.proj.height; }
    w = Math.max(16, Math.round(w / 2) * 2); hh = Math.max(16, Math.round(hh / 2) * 2);
    const fpsRaw = +$('#ex-fps').value;
    const f = fpsRaw === -1 ? clamp(+(($('#ex-fps-custom') || {}).value || S.proj.fps), 1, 240) : (fpsRaw || S.proj.fps);
    return {
      fmt: $('#ex-format').value, method: $('#ex-method').value, vc: $('#ex-vcodec').value, ac: $('#ex-acodec').value,
      w, h: hh, fps: f, vbr: +$('#ex-vbr').value * 1e6, abr: +$('#ex-abr').value * 1e3, cbr: $('#ex-brmode').value === 'constant',
      sr: +$('#ex-sr').value, ch: +$('#ex-ch').value, bits: $('#ex-bits').value, style: $('#ex-quality').value,
      imgQuality: clamp(+((($('#ex-imgq') || {}).value) || 92) / 100, 0.1, 1),
      decoder: ($('#ex-decoder') || {}).value || 'fast', range: rangeOf($('#ex-range').value), cm: resolveCM(($('#ex-cm') || {}).value || 'auto', w, hh, f), name: ($('#ex-name').value || 'export').replace(/[^\w\- .]+/g, '_')
    };
  }
  async function runExport() {
    const o = exportOptions();
    $('#dlg-export').classList.remove('show');
    if (window.BVLogs) window.BVLogs.info('Render started: ' + o.fmt.toUpperCase() + ', ' + o.w + '×' + o.h + ' @ ' + o.fps + ' fps');
    const isStill = o.fmt === 'png' || o.fmt === 'jpg' || o.fmt === 'webp';
    if (!isStill && o.range.end - o.range.start <= 0) return toast('Nothing to render — the timeline is empty', 'warn');
    RT.cancel = false; RT.noI420 = false;
    const t0 = performance.now();
    if (!isStill) exportSessionStart();
    try {
      if (isStill) await exportStill(o);
      else if (o.fmt === 'wav') await exportWAV(o);
      else {
        const eng = engineOf(o.fmt, o.method, o.vc);
        if (eng === 'ffmpeg') await exportFFmpeg(o);
        else if (eng === 'mediabunny') await exportMediaBunny(o);
        else if (o.method === 'frame') await exportFrames(o);
        else await exportRealtime(o);
      }
      if (RT.glLost) { toast('Render stopped: the GPU was reset (video memory ran out or the app went to the background). Render again with BananaV in front, or at a lower resolution.', 'err'); if (window.BVLogs) window.BVLogs.error('Render stopped: the GPU was reset'); }
      else if (!RT.cancel) { toast(`Render complete in ${((performance.now() - t0) / 1000).toFixed(1)} s`); if (window.BVLogs) window.BVLogs.completed('Render complete: ' + o.name + '.' + o.fmt + ' (' + ((performance.now() - t0) / 1000).toFixed(1) + ' s)'); }
      else { toast('Render cancelled', 'warn'); if (window.BVLogs) window.BVLogs.warning('Render cancelled'); }
    } catch (e) { console.error(e); toast('Render failed: ' + e.message, 'err'); if (window.BVLogs) window.BVLogs.failed('Render failed: ' + e.message); }
    finally { exportSessionEnd(); endExportMode(); unbusy(); }
  }
  function beginExportMode(o) {
    RT.exporting = true;
    const st = RENDER_STYLES[o.style] || RENDER_STYLES.normal;
    RT.renderer.resize(o.w, o.h); RT.renderer.fxScale = st.fx; RT.renderer.setReference(S.proj.width, S.proj.height);
    return st;
  }
  function endExportMode() { fastReset(); RT.exporting = false; S.playing = false; for (const [, el] of RT.vids) el.pause(); setPreviewQuality(S.quality); updatePlayBtn(); renderAll(); }
  async function renderAudioOffline(range, sr, ch) {
    await prepareAudio(range.start, range.end);
    const len = Math.max(1, Math.ceil((range.end - range.start) * sr));
    const oc = new OfflineAudioContext(ch, len, sr);
    await AFX.ensureWorklet(oc);
    const mg = oc.createGain(); mg.gain.value = S.masterVol; mg.connect(oc.destination);
    buildAudioGraph(oc, mg, range.start, 0, range.end, false);
    return await oc.startRendering();
  }
  function encodeWAV(ab, bits) {
    const ch = ab.numberOfChannels, sr = ab.sampleRate, n = ab.length, by = bits === 'pcm16' ? 2 : bits === 'pcm24' ? 3 : 4, fmt = bits === 'f32' ? 3 : 1;
    const buf = new ArrayBuffer(44 + n * ch * by), v = new DataView(buf);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, 36 + n * ch * by, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, fmt, true); v.setUint16(22, ch, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * ch * by, true); v.setUint16(32, ch * by, true); v.setUint16(34, by * 8, true); ws(36, 'data'); v.setUint32(40, n * ch * by, true);
    const chs = []; for (let c = 0; c < ch; c++) chs.push(ab.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
      const s = clamp(chs[c][i], -1, 1);
      if (by === 2) { v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
      else if (by === 3) { const x = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff); v.setUint8(o, x & 255); v.setUint8(o + 1, (x >> 8) & 255); v.setUint8(o + 2, (x >> 16) & 255); }
      else v.setFloat32(o, s, true);
      o += by;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }
  async function exportWAV(o) {
    busy('Rendering audio…');
    const ab = await renderAudioOffline(o.range, o.sr, o.ch);
    busy('Encoding WAV…'); await sleep(20);
    download(encodeWAV(ab, o.bits), o.name + '.wav');
  }
  async function exportStill(o) {
    beginExportMode(o);
    await seekAllExact(S.time);
    renderFrame(S.time, { exact: true });
    const fmt = o.fmt === 'jpg' || o.fmt === 'webp' ? o.fmt : 'png';
    const mime = fmt === 'jpg' ? 'image/jpeg' : fmt === 'webp' ? 'image/webp' : 'image/png';
    const q = o.imgQuality != null ? o.imgQuality : 0.92;
    const blob = await new Promise(r => RT.renderer.canvas.toBlob(r, mime, q));
    if (!blob) throw new Error('Could not encode ' + fmt.toUpperCase() + ' frame');
    download(blob, o.name + '_' + tc(S.time).replace(/[:;]/g, '-') + '.' + fmt);
  }

  async function snapToProject() {
    if (!S.proj) return;
    stopPlayback();
    const t = S.time;
    beginExportMode({ w: S.proj.width, h: S.proj.height, style: 'normal' });
    let blob = null;
    try {
      await seekAllExact(t);
      renderFrame(t, { exact: true });
      blob = await new Promise(r => RT.renderer.canvas.toBlob(r, 'image/png'));
    } finally { endExportMode(); }
    if (!blob) return toast('Could not capture frame', 'err');
    const name = ((S.proj.name || 'frame').replace(/[^\w\- ]+/g, '_') + '_' + tc(t).replace(/[:;]/g, '-') + '.png');
    await importFiles([new File([blob], name, { type: 'image/png', lastModified: Date.now() })]);
    toast('Frame added to Project Media');
  }
  async function openExampleImage() {
    if (RT.exporting) return;
    if (!S.proj) newProject(defaultProject(), true);
    const exName = 'First Channel Test Card (1280x720).png';
    const have = S.media.find(m => m.name === exName && m.kind === 'image' && !m.offline);
    const vt = S.tracks.find(t => t.id === S.activeTrack && t.type === 'video') || S.tracks.find(t => t.type === 'video');
    if (have) { addMediaToTimeline(have, S.time, vt && vt.id); renderAll(); toast('Example image added at the cursor'); return; }
    busy('Loading example image…');
    try {
      let blob = null;
      if (!window.BV_TESTCARD_DATA && location.protocol !== 'file:') {
        try { const r = await fetch(DEFAULT_TESTCARD); if (r.ok) blob = await r.blob(); } catch (e) { }
      }
      if (!blob) {
        if (!window.BV_TESTCARD_DATA) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'media/firstchannel-testcard-1280x720.js'; sc.onload = res; sc.onerror = () => { sc.remove(); rej(new Error('Test card image not found')); }; document.body.appendChild(sc); });
        const d = window.BV_TESTCARD_DATA, bin = atob(d.slice(d.indexOf(',') + 1)), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        blob = new Blob([u], { type: 'image/png' });
      }
      const f = new File([blob], exName, { type: 'image/png', lastModified: Date.now() });
      await importFiles([f], { time: S.time, trackId: vt && vt.id });
      toast('Example image added at the cursor');
    } catch (e) { toast('Could not load example image: ' + e.message, 'err'); }
    finally { busy(false); }
  }

  async function freezeFrame() {
    if (!S.proj) return;
    stopPlayback();
    const t = S.time, dur = 2;
    beginExportMode({ w: S.proj.width, h: S.proj.height, style: 'normal' });
    let blob = null;
    try {
      await seekAllExact(t);
      renderFrame(t, { exact: true });
      blob = await new Promise(r => RT.renderer.canvas.toBlob(r, 'image/png'));
    } finally { endExportMode(); }
    if (!blob) return toast('Could not capture frame', 'err');
    const url = URL.createObjectURL(blob);
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
    const label = 'Freeze ' + tc(t);
    const m = { id: uid('m'), name: label, kind: 'image', url, img, w: img.naturalWidth || S.proj.width, h: img.naturalHeight || S.proj.height, duration: dur, defaultDur: dur, hasVideo: true, hasAudio: false };
    S.media.push(m);
    const hit = activeVideoClips(t);
    const selV = selClips().find(c => c.type === 'video' && t >= c.start && t <= c.start + c.dur);
    const target = selV ? { c: selV, tr: trackOf(selV) } : (hit.length ? hit[hit.length - 1] : null);
    const eps = 1 / fps();
    if (target && t > target.c.start + eps && t < target.c.start + target.c.dur - eps) {
      const c = target.c, tr = target.tr, lt = t - c.start;
      const right = cloneClip(c); right.id = uid('c'); right.start = t + dur; right.dur = c.dur - lt; right.in = c.in + lt * c.speed;
      c.dur = lt;
      const fc = newClip(m, t, dur); fc.trackId = tr.id;
      tr.clips.push(fc, right); tr.clips.sort((a, b) => a.start - b.start);
      S.sel = new Set([fc.id]); S.primary = fc.id;
    } else {
      let tr = curTrack(); if (!tr || tr.type !== 'video') tr = S.tracks.find(x => x.type === 'video');
      if (!tr) tr = addTrack('video', true);
      const fc = newClip(m, t, dur); fc.trackId = tr.id;
      tr.clips.push(fc); tr.clips.sort((a, b) => a.start - b.start);
      S.sel = new Set([fc.id]); S.primary = fc.id;
    }
    commit(); renderMediaList(); renderInspector(); renderAll();
    toast('Freeze frame inserted (' + dur + ' s)');
  }
  /* ============================== FAST DECODE (render accelerator) ==============================
   * Frame-by-frame render used to seek an <video> element per frame — every seek re-decodes from the
   * previous keyframe (O(GOP) per frame). This demuxes MP4/MOV and WebM/MKV in-house and decodes each
   * clip ONCE, sequentially, with WebCodecs VideoDecoder. Any failure falls back to seeking. */
  const Demux = (() => {
    const td = new TextDecoder('latin1');
    const hex2 = n => n.toString(16).padStart(2, '0');
    function avcCodec(d) { return 'avc1.' + hex2(d[1]) + hex2(d[2]) + hex2(d[3]); }
    function hevcCodec(d) {
      const sp = d[1] >> 6, tier = (d[1] >> 5) & 1, prof = d[1] & 31;
      let compat = ((d[2] << 24) | (d[3] << 16) | (d[4] << 8) | d[5]) >>> 0, rev = 0;
      for (let i = 0; i < 32; i++) { rev = (rev << 1) | (compat & 1); compat >>>= 1; }
      const cons = []; for (let i = 6; i < 12; i++) cons.push(d[i]);
      while (cons.length && cons[cons.length - 1] === 0) cons.pop();
      return 'hvc1.' + (sp ? String.fromCharCode(64 + sp) : '') + prof + '.' + (rev >>> 0).toString(16) + '.' + (tier ? 'H' : 'L') + d[12] + (cons.length ? '.' + cons.map(c => c.toString(16)).join('.') : '');
    }
    function av1Codec(d) { const prof = d[1] >> 5, lvl = d[1] & 31, tier = d[2] >> 7, hb = (d[2] >> 6) & 1, tw = (d[2] >> 5) & 1; return 'av01.' + prof + '.' + p2(lvl) + (tier ? 'H' : 'M') + '.' + p2(hb ? (tw ? 12 : 10) : 8); }

    function mp4(buf) {
      const dv = new DataView(buf), u = new Uint8Array(buf), N = buf.byteLength;
      const str = (p, n) => td.decode(u.subarray(p, p + n));
      const boxes = (s, e) => { const out = []; let p = s; while (p + 8 <= e) { let size = dv.getUint32(p), hdr = 8; const type = str(p + 4, 4); if (size === 1) { size = Number(dv.getBigUint64(p + 8)); hdr = 16; } else if (size === 0) size = e - p; if (size < hdr || p + size > e) break; out.push({ type, s: p, b: p + hdr, e: p + size }); p += size; } return out; };
      const kid = (box, t) => box && boxes(box.b, box.e).find(x => x.type === t);
      const top = boxes(0, N), moov = top.find(b => b.type === 'moov');
      if (!moov) throw new Error('no moov box');
      const mvhd = kid(moov, 'mvhd'), mvTs = mvhd ? (u[mvhd.b] === 1 ? dv.getUint32(mvhd.b + 20) : dv.getUint32(mvhd.b + 12)) : 1000;
      for (const trak of boxes(moov.b, moov.e).filter(b => b.type === 'trak')) {
        const mdia = kid(trak, 'mdia'), hdlr = kid(mdia, 'hdlr');
        if (!hdlr || str(hdlr.b + 8, 4) !== 'vide') continue;
        const mdhd = kid(mdia, 'mdhd'), ts = u[mdhd.b] === 1 ? dv.getUint32(mdhd.b + 20) : dv.getUint32(mdhd.b + 12);
        const tkhd = kid(trak, 'tkhd'), mo = tkhd.b + (u[tkhd.b] === 1 ? 52 : 40);
        const ma = dv.getInt32(mo), mb = dv.getInt32(mo + 4);
        const rotated = mb !== 0 || ma < 0;
        // edit list → presentation offset
        let shift = 0, delay = 0; const elst = kid(kid(trak, 'edts'), 'elst');
        if (elst) { const v = u[elst.b], n = dv.getUint32(elst.b + 4); let p = elst.b + 8; for (let i = 0; i < n; i++) { const seg = v ? Number(dv.getBigUint64(p)) : dv.getUint32(p), mt = v ? Number(dv.getBigInt64(p + 8)) : dv.getInt32(p + 4); p += v ? 20 : 12; if (mt === -1) delay += seg; else { shift = mt; break; } } }
        const offTicks = -shift + delay * ts / mvTs;
        const stbl = kid(kid(mdia, 'minf'), 'stbl'), get = t => kid(stbl, t);
        const stsd = get('stsd'), ent = stsd.b + 8, fmt = str(ent + 4, 4), w = dv.getUint16(ent + 32), h = dv.getUint16(ent + 34);
        const subs = boxes(ent + 86, dv.getUint32(ent) + ent);
        let codec, description = null; const sub = t => subs.find(x => x.type === t);
        if (fmt === 'avc1' || fmt === 'avc3') { const c = sub('avcC'); description = u.slice(c.b, c.e); codec = avcCodec(description); }
        else if (fmt === 'hvc1' || fmt === 'hev1') { const c = sub('hvcC'); description = u.slice(c.b, c.e); codec = hevcCodec(description); }
        else if (fmt === 'av01') { const c = sub('av1C'); description = u.slice(c.b, c.e); codec = av1Codec(description); }
        else if (fmt === 'vp09') { const c = sub('vpcC'); codec = 'vp09.' + p2(u[c.b + 4]) + '.' + p2(u[c.b + 5]) + '.' + p2(u[c.b + 6] >> 4); }
        else if (fmt === 'vp08') codec = 'vp8';
        else throw new Error('unsupported MP4 video codec ' + fmt);
        const stsz = get('stsz'); if (!stsz) throw new Error('fragmented MP4 (no stsz)');
        const cs = dv.getUint32(stsz.b + 4), n = dv.getUint32(stsz.b + 8); if (!n) throw new Error('fragmented MP4 (no samples)');
        const sizes = new Uint32Array(n); for (let i = 0; i < n; i++) sizes[i] = cs || dv.getUint32(stsz.b + 12 + i * 4);
        const dts = new Float64Array(n), dur = new Float64Array(n); { const st = get('stts'), c = dv.getUint32(st.b + 4); let k = 0, t = 0; for (let e = 0; e < c; e++) { const cnt = dv.getUint32(st.b + 8 + e * 8), d = dv.getUint32(st.b + 12 + e * 8); for (let j = 0; j < cnt && k < n; j++, k++) { dts[k] = t; dur[k] = d; t += d; } } }
        const cto = new Float64Array(n); { const ct = get('ctts'); if (ct) { const c = dv.getUint32(ct.b + 4); let k = 0; for (let e = 0; e < c; e++) { const cnt = dv.getUint32(ct.b + 8 + e * 8), o = dv.getInt32(ct.b + 12 + e * 8); for (let j = 0; j < cnt && k < n; j++, k++) cto[k] = o; } } }
        let keys = null; { const ss = get('stss'); if (ss) { keys = new Uint8Array(n); const c = dv.getUint32(ss.b + 4); for (let e = 0; e < c; e++) keys[dv.getUint32(ss.b + 8 + e * 4) - 1] = 1; } }
        const co = get('stco') || get('co64'), big = co.type === 'co64', nch = dv.getUint32(co.b + 4), chunkOff = new Float64Array(nch);
        for (let i = 0; i < nch; i++) chunkOff[i] = big ? Number(dv.getBigUint64(co.b + 8 + i * 8)) : dv.getUint32(co.b + 8 + i * 4);
        const sc = get('stsc'), ne = dv.getUint32(sc.b + 4), offs = new Float64Array(n);
        { let k = 0; for (let e = 0; e < ne; e++) { const first = dv.getUint32(sc.b + 8 + e * 12) - 1, spc = dv.getUint32(sc.b + 12 + e * 12), last = e + 1 < ne ? dv.getUint32(sc.b + 8 + (e + 1) * 12) - 1 : nch; for (let ch = first; ch < last && k < n; ch++) { let o = chunkOff[ch]; for (let j = 0; j < spc && k < n; j++, k++) { offs[k] = o; o += sizes[k]; } } } }
        const samples = new Array(n);
        for (let i = 0; i < n; i++) samples[i] = { pts: Math.round((dts[i] + cto[i] + offTicks) * 1e6 / ts), dur: Math.round(dur[i] * 1e6 / ts), key: keys ? !!keys[i] : true, off: offs[i], size: sizes[i] };
        return { codec, description, width: w, height: h, samples, rotated };
      }
      throw new Error('no video track');
    }

    function mkv(buf) {
      const b = new Uint8Array(buf), N = b.length;
      const vlen = p => { const f = b[p]; let l = 1; while (l <= 8 && !(f & (0x80 >> (l - 1)))) l++; return l; };
      const rid = p => { const l = vlen(p); let v = 0; for (let i = 0; i < l; i++) v = v * 256 + b[p + i]; return { v, l }; };
      const rsz = p => { const l = vlen(p); let v = b[p] & (0xff >> l), ones = v === (0xff >> l); for (let i = 1; i < l; i++) { v = v * 256 + b[p + i]; if (b[p + i] !== 0xff) ones = false; } return { v: ones ? -1 : v, l }; };
      const el = p => { const i = rid(p), s = rsz(p + i.l), d = p + i.l + s.l; return { id: i.v, size: s.v, d, e: s.v < 0 ? -1 : d + s.v }; };
      const uint = (p, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[p + i]; return v; };
      const kids = (s, e, fn) => { let p = s; while (p < e) { const c = el(p); if (c.e < 0) break; fn(c); p = c.e; } };
      let p = 0, h = el(p); if (h.id !== 0x1A45DFA3) throw new Error('not EBML'); p = h.e;
      const seg = el(p); if (seg.id !== 0x18538067) throw new Error('no Segment');
      const segEnd = seg.e < 0 ? N : Math.min(N, seg.e);
      const TOP = new Set([0x1F43B675, 0x1C53BB6B, 0x1654AE6B, 0x1549A966, 0x114D9B74, 0x1043A770, 0x1254C367, 0x1941A469]);
      let scale = 1e6, vt = null; const samples = [];
      const block = (s, e, key, ctc) => {
        const tn = rsz(s); const q = s + tn.l; const rel = (b[q] << 24 >> 16) | b[q + 1], fl = b[q + 2];
        if (!vt || tn.v !== vt.num) return;
        if ((fl >> 1) & 3) throw new Error('laced video blocks not supported');
        samples.push({ pts: Math.round((ctc + rel) * scale / 1000), key: key == null ? !!(fl & 0x80) : key, off: q + 3, size: e - (q + 3), dur: 0 });
      };
      p = seg.d;
      while (p < segEnd) {
        const t = el(p);
        if (t.id === 0x1549A966) kids(t.d, t.e, c => { if (c.id === 0x2AD7B1) scale = uint(c.d, c.size); });
        else if (t.id === 0x1654AE6B) kids(t.d, t.e, te => {
          if (te.id !== 0xAE || vt) return;
          const o = { num: 0, type: 0, codec: '', priv: null, w: 0, h: 0 };
          kids(te.d, te.e, c => { if (c.id === 0xD7) o.num = uint(c.d, c.size); else if (c.id === 0x83) o.type = uint(c.d, c.size); else if (c.id === 0x86) o.codec = td.decode(b.subarray(c.d, c.e)); else if (c.id === 0x63A2) o.priv = b.slice(c.d, c.e); else if (c.id === 0xE0) kids(c.d, c.e, v => { if (v.id === 0xB0) o.w = uint(v.d, v.size); else if (v.id === 0xBA) o.h = uint(v.d, v.size); }); });
          if (o.type === 1) vt = o;
        });
        else if (t.id === 0x1F43B675) {
          let q = t.d, ce = t.e < 0 ? segEnd : t.e, ctc = 0;
          while (q < ce) {
            const c = el(q);
            if (t.e < 0 && TOP.has(c.id)) { ce = q; break; }
            if (c.e < 0) throw new Error('bad cluster child');
            if (c.id === 0xE7) ctc = uint(c.d, c.size);
            else if (c.id === 0xA3) block(c.d, c.e, null, ctc);
            else if (c.id === 0xA0) { let bs = -1, be = -1, ref = false; kids(c.d, c.e, g => { if (g.id === 0xA1) { bs = g.d; be = g.e; } else if (g.id === 0xFB) ref = true; }); if (bs >= 0) block(bs, be, !ref, ctc); }
            q = c.e;
          }
          p = ce; continue;
        }
        if (t.e < 0) break;
        p = t.e;
      }
      if (!vt) throw new Error('no video track');
      let codec, description = null;
      if (vt.codec === 'V_VP8') codec = 'vp8';
      else if (vt.codec === 'V_VP9') codec = 'vp09.00.10.08';
      else if (vt.codec === 'V_AV1') { description = vt.priv; codec = vt.priv ? av1Codec(vt.priv) : 'av01.0.08M.08'; }
      else if (vt.codec === 'V_MPEG4/ISO/AVC') { description = vt.priv; codec = avcCodec(vt.priv); }
      else if (vt.codec === 'V_MPEGH/ISO/HEVC') { description = vt.priv; codec = hevcCodec(vt.priv); }
      else throw new Error('unsupported Matroska codec ' + vt.codec);
      const sorted = samples.map(s => s.pts).sort((a, c) => a - c);
      const step = sorted.length > 1 ? Math.max(1, sorted[1] - sorted[0]) : 33333;
      samples.forEach(s => { s.dur = step; });
      return { codec, description, width: vt.w, height: vt.h, samples, rotated: false };
    }

    async function open(m) {
      if (!m.file) throw new Error('no file handle');
      if (m.file.size > 1.5e9) throw new Error('file too large for in-memory decode');
      const buf = await m.file.arrayBuffer(), u = new Uint8Array(buf, 0, Math.min(16, buf.byteLength));
      const tag = td.decode(u.subarray(4, 8));
      let info;
      if (u[0] === 0x1A && u[1] === 0x45 && u[2] === 0xDF && u[3] === 0xA3) info = mkv(buf);
      else if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(tag)) info = mp4(buf);
      else throw new Error('container not supported by fast decoder');
      if (info.rotated) throw new Error('rotated video (using compatible path)');
      if (!info.samples.length) throw new Error('no samples');
      info.keyIdx = []; info.samples.forEach((s, i) => { if (s.key) info.keyIdx.push(i); });
      if (!info.keyIdx.length || info.keyIdx[0] !== 0) { info.samples[0].key = true; info.keyIdx.unshift(0); }
      return { info, buf };
    }
    return { open, mp4, mkv };
  })();

  class FastSource {
    constructor(d) { this.info = d.info; this.buf = d.buf; this.frames = []; this.next = 0; this.pos = -Infinity; this.waiters = []; this.err = null; this.ended = false; this.flushing = null; this.decoded = 0; }
    async init() {
      if (typeof VideoDecoder === 'undefined') throw new Error('WebCodecs VideoDecoder unavailable');
      const i = this.info, cfg = { codec: i.codec, codedWidth: i.width, codedHeight: i.height, optimizeForLatency: true };
      if (i.description) cfg.description = i.description;
      const s = await VideoDecoder.isConfigSupported(cfg);
      if (!s.supported) throw new Error('decoder does not support ' + i.codec);
      this.cfg = cfg; this.make();
      return this;
    }
    make() {
      if (this.dec && this.dec.state !== 'closed') { try { this.dec.close(); } catch (e) { } }
      const gen = this.gen = (this.gen || 0) + 1; // results from an older (reset) decoder are ignored
      this.dec = new VideoDecoder({ output: f => { if (gen !== this.gen) { f.close(); return; } this.decoded++; let k = this.frames.length; while (k > 0 && this.frames[k - 1].timestamp > f.timestamp) k--; this.frames.splice(k, 0, f); this.wake(); }, error: e => { if (gen !== this.gen) return; this.err = e; this.wake(); } });
      this.dec.configure(this.cfg); this.ended = false; this.flushing = null;
    }
    wake() { const w = this.waiters; this.waiters = []; w.forEach(r => r()); }
    wait(ms) { return new Promise(r => { this.waiters.push(r); setTimeout(r, ms); }); }
    keyFor(t) { const s = this.info.samples, k = this.info.keyIdx; let best = 0; for (let j = 0; j < k.length; j++) { if (s[k[j]].pts <= t + 1000) best = k[j]; else break; } return best; }
    reset(t) { this.frames.forEach(f => f.close()); this.frames = []; this.make(); this.next = this.keyFor(t); this.pos = -Infinity; }
    feed() { const s = this.info.samples[this.next++]; this.dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.pts, duration: s.dur, data: new Uint8Array(this.buf, s.off, s.size) })); }
    async frameAt(t) {
      if (this.err) throw this.err;
      const eps = 500, n = this.info.samples.length;
      if (t < this.pos - eps || this.keyFor(t) > this.next) this.reset(t);
      let lastDec = this.decoded, stalls = 0;
      for (let guard = 0; guard < 200000; guard++) {
        if (RT.cancel) throw new Error('Render cancelled');
        if (this.err) throw this.err;
        if (this.ended || (this.frames.length && this.frames[this.frames.length - 1].timestamp > t + eps)) break;
        if (this.decoded !== lastDec) { lastDec = this.decoded; stalls = 0; } else if (++stalls > 150) throw new Error('decoder stalled on frame');
        if (this.next < n) { if (this.dec.decodeQueueSize < 16) { this.feed(); continue; } await this.wait(40); }
        else { if (!this.flushing) { const gen = this.gen; this.flushing = this.dec.flush().then(() => { if (gen === this.gen) { this.ended = true; this.wake(); } }, e => { if (gen === this.gen) { this.err = e; this.wake(); } }); } await this.wait(60); }
      }
      if (!this.frames.length) throw new Error('decoder produced no frame');
      let idx = 0; for (let j = 0; j < this.frames.length; j++) if (this.frames[j].timestamp <= t + eps) idx = j;
      for (let j = 0; j < idx; j++) this.frames[j].close();
      this.frames.splice(0, idx);
      const f = this.frames[0]; this.pos = f.timestamp;
      return f;
    }
    close() { this.frames.forEach(f => { try { f.close(); } catch (e) { } }); this.frames = []; try { if (this.dec && this.dec.state !== 'closed') this.dec.close(); } catch (e) { } this.buf = null; }
  }
  /* ---- Smooth reverse playback ----
   * A reversed event can't use the <video> element (it only plays forwards, and seeking backwards every frame leaves it
   * without a picture most of the time → black preview). While playing, a ReversePlayer decodes one keyframe group (GOP)
   * at a time with WebCodecs, keeps its frames as ImageBitmaps (≤1280 px wide) and serves them newest-first, while the
   * previous GOP is decoded ahead. Only a few GOPs are kept; everything is released when playback stops. */
  const RPLAY = new Map();
  class ReversePlayer {
    constructor(m) {
      this.m = m; this.key = {}; this.wins = []; this.busy = null; this.busyEnd = null; this.next = null; this.dead = typeof VideoDecoder === 'undefined'; this.info = null;
      if (!this.dead) Demux.open(m).then(d => {
        this.info = d.info; this.buf = d.buf; const sm = d.info.samples;
        const ds = sm.map(x => x.dur).filter(x => x > 0).sort((a, b) => a - b); this.fd = ds.length ? ds[ds.length >> 1] : 33333;
        this.lastPts = Math.max(...sm.map(x => x.pts));
      }, () => { this.dead = true; });
    }
    static get K() { return 40; } // frames kept per window
    gopOf(tUs) { const k = this.info.keyIdx, sm = this.info.samples; let g = 0; for (let j = 0; j < k.length; j++) { if (sm[k[j]].pts <= tUs + 1000) g = j; else break; } return g; }
    /** decode GOP g from its keyframe up to endTs, keeping the K frames that end at endTs (decode cost O(GOP), memory O(K)) */
    async decode(endTs) {
      const inf = this.info, sm = inf.samples, g = this.gopOf(endTs), a = inf.keyIdx[g], b = g + 1 < inf.keyIdx.length ? inf.keyIdx[g + 1] : sm.length;
      const lo = Math.max(sm[a].pts, endTs - (ReversePlayer.K - 1) * this.fd) - 1000, hi = endTs + 1000;
      const W = Math.min(inf.width, 960), H = Math.max(2, Math.round(W * inf.height / inf.width)), frames = [], pend = [];
      let err = null;
      const dec = new VideoDecoder({ output: f => { if (f.timestamp < lo || f.timestamp > hi) { f.close(); return; } pend.push(createImageBitmap(f, { resizeWidth: W, resizeHeight: H, imageOrientation: 'flipY' }).then(bm => { frames.push({ ts: f.timestamp, bm }); }, () => { }).finally(() => f.close())); }, error: e => { err = e; } });
      const cfg = { codec: inf.codec, codedWidth: inf.width, codedHeight: inf.height }; if (inf.description) cfg.description = inf.description;
      dec.configure(cfg);
      let past = 0; // stop feeding a few samples after the window end (enough for B-frame reordering)
      for (let i = a; i < b && past < 8; i++) {
        if (dec.decodeQueueSize >= 32) { // feed in bursts: wait until the decoder has drained, then refill
          while (dec.decodeQueueSize > 6 && !err) await new Promise(r => { let done = false; const fin = () => { if (done) return; done = true; dec.removeEventListener('dequeue', fin); r(); }; dec.addEventListener('dequeue', fin); setTimeout(fin, 50); });
        }
        dec.decode(new EncodedVideoChunk({ type: sm[i].key ? 'key' : 'delta', timestamp: sm[i].pts, duration: sm[i].dur, data: new Uint8Array(this.buf, sm[i].off, sm[i].size) }));
        if (sm[i].pts > hi) past++;
      }
      await dec.flush(); try { dec.close(); } catch (e) { }
      await Promise.all(pend);
      if (err) throw err;
      if (this.closed) { frames.forEach(x => x.bm.close()); return; }
      frames.sort((x, y) => x.ts - y.ts);
      if (frames.length) this.wins.push({ lo: frames[0].ts, hi: frames[frames.length - 1].ts, g, frames });
    }
    queue(endTs) {
      if (this.dead || endTs < 0) return;
      if (this.wins.some(w => endTs >= w.lo - 1000 && endTs <= w.hi + 1000) || (this.busyEnd != null && Math.abs(this.busyEnd - endTs) < this.fd)) return;
      if (this.busy) { this.next = endTs; return; }
      this.busyEnd = endTs;
      this.busy = this.decode(endTs).catch(e => { console.warn('BananaV reverse playback: decoder fallback', e && e.message); this.dead = true; })
        .finally(() => { this.busy = null; this.busyEnd = null; const n = this.next; this.next = null; if (n != null) this.queue(n); });
    }
    frameAt(t) {
      if (this.dead || !this.info) return null;
      const tUs = Math.min(Math.round(t * 1e6), this.lastPts);
      const w = this.wins.find(x => tUs >= x.lo - 1000 && tUs <= x.hi + 1000);
      // drop windows we have played past (later than the playhead) or far ahead of it
      for (let k = this.wins.length - 1; k >= 0; k--) { const x = this.wins[k]; if (x !== w && (x.lo > tUs + this.fd * 2 || x.hi < tUs - this.fd * ReversePlayer.K * 3)) { x.frames.forEach(f => f.bm.close()); this.wins.splice(k, 1); } }
      if (w) {
        if (tUs - w.lo < this.fd * ReversePlayer.K * 0.6) this.queue(w.lo - this.fd); // prefetch the next (earlier) window
        let best = w.frames[0]; for (const x of w.frames) if (x.ts <= tUs + 1000) best = x; return best;
      }
      this.queue(tUs);
      let best = null, bd = Infinity; for (const x of this.wins) for (const f of x.frames) { const d = Math.abs(f.ts - tUs); if (d < bd) { bd = d; best = f; } }
      return best; // still decoding: hold the nearest frame we have
    }
    close() { this.closed = true; this.wins.forEach(w => w.frames.forEach(x => x.bm.close())); this.wins = []; }
  }
  function closeReversePlayers(keep) { for (const [id, p] of RPLAY) if (!keep || !keep(id)) { p.close(); RPLAY.delete(id); } }
  const FAST = { on: true, sources: new Map(), frame: new Map(), demux: new Map(), stats: { fast: 0, seek: 0 }, useYuv: true, choice: null, cal: { yuv: [], direct: [] }, anyYuv: false, cur: 'yuv', t: 0 };
  /* GPU upload auto-tune: frames 2–7 use planar-YUV upload, 8–13 the browser's VideoFrame upload; keep the faster */
  function fastBeginFrame(i) {
    if (FAST.choice) FAST.useYuv = FAST.choice === 'yuv';
    else FAST.useYuv = i < 8;
    FAST.cur = FAST.useYuv ? 'yuv' : 'direct'; FAST.t = performance.now(); FAST.i = i;
  }
  function fastEndFrame() {
    if (FAST.choice || FAST.i < 2) return;
    if (!FAST.stats.fast) { if (FAST.i > 3) FAST.choice = 'direct'; return; }
    if (!FAST.anyYuv) { FAST.choice = 'direct'; return; }
    FAST.cal[FAST.cur].push(performance.now() - FAST.t);
    if (FAST.cal.yuv.length >= 6 && FAST.cal.direct.length >= 6) {
      const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], y = med(FAST.cal.yuv), d = med(FAST.cal.direct);
      FAST.choice = y <= d ? 'yuv' : 'direct';
      console.info(`BananaV render: frame upload auto-tune → ${FAST.choice === 'yuv' ? 'planar YUV shader' : 'browser VideoFrame'} (${y.toFixed(1)} ms vs ${d.toFixed(1)} ms per frame)`);
    }
  }
  async function fastSourceFor(c, m) {
    if (FAST.sources.has(c.id)) return FAST.sources.get(c.id);
    let fs = null;
    try {
      let d = FAST.demux.get(m.id);
      if (!d) { d = Demux.open(m); FAST.demux.set(m.id, d); }
      fs = await new FastSource(await d).init();
    } catch (e) { console.info('BananaV fast decode off for "' + m.name + '": ' + e.message); fs = null; }
    FAST.sources.set(c.id, fs);
    return fs;
  }
  function fastReset() { FAST.sources.forEach(fs => fs && fs.close()); FAST.sources.clear(); FAST.frame.clear(); FAST.demux.clear(); FAST.stats = { fast: 0, seek: 0 }; FAST.choice = null; FAST.cal = { yuv: [], direct: [] }; FAST.anyYuv = false; FAST.useYuv = true; }
  async function seekClipExact(c, m, t) {
    const el = clipVideo(c, m); if (!el.paused) el.pause();
    const target = clamp(srcTime(c, t) + 1e-3, 0, Math.max(0, m.duration - 0.001));
    if (Math.abs(el.currentTime - target) > 1e-4 || el.readyState < 2) await (el.readyState < 1 ? Promise.race([once(el, 'loadedmetadata'), sleep(4000)]).then(() => seekEl(el, target)) : seekEl(el, target));
  }
  /** make every active video clip's exact frame for time t available (fast decoder or seek fallback) */
  async function prepareExactFrames(t) {
    for (const v of FAST.frame.values()) if (v && v.bm) { try { v.bm.close(); } catch (e) { } }
    FAST.frame.clear();
    const jobs = [], list = [];
    for (const { c: cc } of activeVideoClips(t)) {
      const mm = mediaById(cc.mediaId); if (mm && mm.kind === 'video' && !mm.offline) list.push([cc, mm, t]);
      for (const j of mapJobs(cc, t)) list.push([j.p, j.m, j.tt]); // Displacement Map videos get their exact frame too
    }
    for (const [c, m, t] of list) {
      jobs.push((async () => {
        const fs = FAST.on ? await fastSourceFor(c, m) : null;
        if (fs) {
          try {
            const target = clamp(srcTime(c, t) + 1e-3, 0, Math.max(0, m.duration - 0.001));
            const f = await fs.frameAt(Math.round(target * 1e6));
            let yuv = null;
            if ((f.format === 'I420' || f.format === 'NV12') && FAST.useYuv !== false) {
              FAST.anyYuv = true;
              if (FAST.useYuv) {
                const size = f.allocationSize();
                if (!fs.yuvBuf || fs.yuvBuf.byteLength < size) fs.yuvBuf = new Uint8Array(size);
                const layout = await f.copyTo(fs.yuvBuf);
                yuv = { __yuv: true, buf: fs.yuvBuf, layout, format: f.format, w: f.visibleRect ? f.visibleRect.width : f.codedWidth, h: f.visibleRect ? f.visibleRect.height : f.codedHeight, colorSpace: f.colorSpace };
              }
            }
            // Displacement Map video maps: convert to an ImageBitmap off the main thread (a raw VideoFrame upload blocks the page)
            let bm = null; if (MAPCLIPS.has(c.id)) { try { bm = await createImageBitmap(f, { imageOrientation: 'flipY' }); } catch (e) { bm = null; } } // flipY: WebGL ignores UNPACK_FLIP_Y for ImageBitmaps
            FAST.frame.set(c.id, { f, key: fs, yuv, bm }); FAST.stats.fast++; return;
          } catch (e) { console.warn('BananaV fast decode failed for "' + m.name + '", using compatible path:', e.message); fs.close(); FAST.sources.set(c.id, null); }
        }
        FAST.stats.seek++;
        await seekClipExact(c, m, t);
      })());
    }
    await Promise.all(jobs);
  }
  const yieldUI = () => new Promise(r => setTimeout(r, 0));
  /* ---------- non-freezing render scheduler + live export preview ----------
   * Frame-by-frame renders used to hold the main thread for ~250 ms at a time, so the preview, progress bar and
   * Cancel button only repainted a few times a second and the app looked frozen. exportYield() hands the thread
   * back to the browser every ~16 ms (a real task boundary, so clicks/keys run) and waits for an actual paint at the
   * live-preview rate. In a background tab it never waits on requestAnimationFrame, so renders keep full speed there. */
  const XP = { last: 0, paint: 0, seen: 0, watch: false, ui: 0, ch: null, q: [], live: true, t0: 0, label: '', title: '', active: false, wake: null };
  function paintWatch(on) {
    if (on === XP.watch) return; XP.watch = on;
    if (on) { const f = () => { if (!XP.watch) return; XP.seen = performance.now(); requestAnimationFrame(f); }; requestAnimationFrame(f); }
  }
  try { XP.live = localStorage.getItem('bv.exportLive') !== '0'; } catch (e) { }
  function macrotask() {
    if (!XP.ch) { XP.ch = new MessageChannel(); XP.ch.port1.onmessage = () => { const r = XP.q.shift(); if (r) r(); }; }
    return new Promise(r => { XP.q.push(r); XP.ch.port2.postMessage(0); });
  }
  function nextPaint(max) {
    return new Promise(r => { let done = false; const fin = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(fin, 0)); setTimeout(fin, max); });
  }
  async function exportYield(force) {
    const now = performance.now();
    if (!force && now - XP.last < 16) return;
    // the browser normally paints on its own between our tasks; only wait for a frame when it hasn't for a while
    if (document.visibilityState === 'visible' && (force || now - Math.max(XP.paint, XP.seen) >= (XP.live ? 200 : 600))) { await nextPaint(40); XP.paint = performance.now(); }
    else await macrotask();
    XP.last = performance.now();
  }
  function fmtClock(s) { s = Math.max(0, Math.round(s)); const hh = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); }
  /** whole render session (dialog → file): keeps the screen awake, shows % in the tab title, blocks editing shortcuts */
  function exportSessionStart() {
    XP.active = true; XP.title = document.title;
    try {
      if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(w => { if (XP.active) XP.wake = w; else w.release(); }).catch(() => { });
    } catch (e) { }
  }
  function exportSessionEnd() {
    paintWatch(false);
    if (!XP.active) return;
    XP.active = false; document.title = XP.title;
    if (XP.wake) { try { XP.wake.release(); } catch (e) { } XP.wake = null; }
  }
  /** start a frame loop: sets the label, sizes and clears the live thumbnail to the output aspect */
  function exportBegin(o, label) {
    XP.t0 = performance.now(); XP.ui = 0; XP.last = XP.t0; XP.paint = XP.t0; XP.seen = XP.t0; XP.label = label; paintWatch(true);
    const c = $('#busy-thumb'), mob = document.documentElement.dataset.ui === 'mobile';
    const bw = mob ? 128 : 176, bh = mob ? 72 : 99, a = o.w / o.h;
    let w = bw, hh = Math.round(bw / a); if (hh > bh) { hh = bh; w = Math.round(bh * a); }
    c.style.width = w + 'px'; c.style.height = hh + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1); c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr);
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    $('#busy-live').checked = XP.live;
    busy(label, 0, true, true); $('#busy').classList.add('render'); $('#busy').classList.toggle('nolive', !XP.live);
    $('#busy-stats').replaceChildren(h('span', null, 'Frame'), h('b', null, 'starting…'));
  }
  /** progress + live preview; throttled, so call it every frame */
  function exportProgress(i, n, t, extra, force) {
    const now = performance.now();
    if (!force && now - XP.ui < (XP.live ? 120 : 400)) return;
    XP.ui = now;
    const done = Math.min(n, i + 1), el = (now - XP.t0) / 1000, pct = done / n, rate = done / Math.max(el, 1e-3);
    busy(XP.label, pct, true, true); $('#busy').classList.add('render');
    const rows = [['Frame', `${done} / ${n}   (${(pct * 100).toFixed(1)}%)`], ['Speed', `${rate.toFixed(1)} fps${extra ? '  ·  ' + extra : ''}`], ['Elapsed', fmtClock(el)], ['Remaining', done < 3 && n > 3 ? 'estimating…' : fmtClock(el / done * (n - done))]];
    $('#busy-stats').replaceChildren(...rows.flatMap(([k, v]) => [h('span', null, k), h('b', null, v)]));
    if (XP.active) document.title = `${Math.floor(pct * 100)}% · Rendering · ${XP.title}`;
    S.time = t;
    if (XP.live) {
      const c = $('#busy-thumb');
      try { c.getContext('2d').drawImage(RT.renderer.canvas, 0, 0, c.width, c.height); } catch (e) { }
      updateTC(); autoScroll(); drawTimeline(); drawRuler();
    } else updateTC();
  }
  function encoderRoom(enc, max) {
    if (enc.encodeQueueSize <= max) return null;
    return new Promise(r => { let done = false; const fin = () => { if (done) return; done = true; try { enc.removeEventListener('dequeue', fin); } catch (e) { } r(); }; try { enc.addEventListener('dequeue', fin); } catch (e) { } setTimeout(fin, 15); }).then(() => enc.encodeQueueSize > max ? encoderRoom(enc, max) : null);
  }
  async function renderExactFrame(t, st, fpsOut) {
    if (RT.glLost || (RT.renderer && RT.renderer.gl.isContextLost())) throw new Error('the GPU was reset during the render (video memory ran out or the app went to the background). Keep BananaV in front while rendering, or choose a lower resolution, then render again');
    if (st.blend) {
      await prepareExactFrames(t); renderFrame(t, { exact: true }); RT.renderer.storeHistory();
      const t2 = t + 0.5 / fpsOut; await prepareExactFrames(t2);
      RT.renderer.beginFrame(S.proj.bg); drawTrackLayers(t2, { exact: true }); RT.renderer.endFrame(true);
    } else { await prepareExactFrames(t); renderFrame(t, { exact: true }); }
  }

  async function seekAllExact(t) {
    const ps = [], list = [];
    for (const { c: cc } of activeVideoClips(t)) {
      const mm = mediaById(cc.mediaId); if (mm && mm.kind === 'video' && !mm.offline) list.push([cc, mm, t]);
      for (const j of mapJobs(cc, t)) list.push([j.p, j.m, j.tt]);
    }
    for (const [c, m, t] of list) {
      const el = clipVideo(c, m); if (!el.paused) el.pause();
      const target = clamp(srcTime(c, t) + 1e-3, 0, Math.max(0, m.duration - 0.001));
      if (Math.abs(el.currentTime - target) > 1e-4 || el.readyState < 2) ps.push(el.readyState < 1 ? once(el, 'loadedmetadata').then(() => seekEl(el, target)) : seekEl(el, target));
    }
    await Promise.all(ps);
  }
  async function encodeOpus(ab, bitrate) {
    const ch = ab.numberOfChannels, sr = ab.sampleRate, out = []; let head = null, err = null;
    const enc = new AudioEncoder({
      output: (chunk, meta) => { if (meta && meta.decoderConfig && meta.decoderConfig.description && !head) head = new Uint8Array(meta.decoderConfig.description); const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); out.push({ t: chunk.timestamp, data: d, key: true }); },
      error: e => { err = e; }
    });
    enc.configure({ codec: 'opus', sampleRate: sr, numberOfChannels: ch, bitrate: clamp(bitrate, 32000, 510000) });
    const frame = 4800;
    for (let i = 0; i < ab.length; i += frame) {
      if (RT.cancel) break;
      const n = Math.min(frame, ab.length - i), data = new Float32Array(n * ch);
      for (let c = 0; c < ch; c++) data.set(ab.getChannelData(c).subarray(i, i + n), c * n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(i * 1e6 / sr), data });
      enc.encode(ad); ad.close();
      if (enc.encodeQueueSize > 32) await sleep(0);
    }
    await enc.flush(); enc.close();
    if (err) throw err;
    return { chunks: out, head: head || WebM.opusHead(ch, sr) };
  }
  /* ---- Output colour matrix ----
   * BananaV converts each rendered frame to YUV itself (GPU, exact coefficients, limited/TV range) instead of leaving the
   * choice to the browser's encoder, and tags the file so players decode it with the same matrix.
   * mkv = [MatrixCoefficients, TransferCharacteristics, Primaries] (ITU-T H.273 codes); ff = FFmpeg names [matrix, primaries, trc]. */
  const CMATRIX = {
    bt709: { kr: 0.2126, kb: 0.0722, label: 'BT.709', cs: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }, mkv: [1, 1, 1], ff: ['bt709', 'bt709', 'bt709'] },
    bt601p: { kr: 0.299, kb: 0.114, label: 'BT.601 (625-line / PAL)', cs: { primaries: 'bt470bg', transfer: 'smpte170m', matrix: 'bt470bg', fullRange: false }, mkv: [5, 6, 5], ff: ['bt470bg', 'bt470bg', 'smpte170m'] },
    bt601n: { kr: 0.299, kb: 0.114, label: 'BT.601 (525-line / NTSC)', cs: { primaries: 'smpte170m', transfer: 'smpte170m', matrix: 'smpte170m', fullRange: false }, mkv: [6, 6, 6], ff: ['smpte170m', 'smpte170m', 'smpte170m'] }
  };
  /** 'auto' → HD (≥720 lines or ≥1280 wide) = BT.709; SD = BT.601, 625-line variant at 25/50 fps, 525-line otherwise */
  function resolveCM(v, w, hh, fps) {
    if (CMATRIX[v]) return v;
    if (hh >= 720 || w >= 1280) return 'bt709';
    return Math.abs(fps - 25) < 0.01 || Math.abs(fps - 50) < 0.01 ? 'bt601p' : 'bt601n';
  }
  /** the current canvas as a VideoFrame for the encoder: I420 in the chosen matrix (tagged), or the browser's own conversion */
  function exportVideoFrame(o, i) {
    const timestamp = Math.round(i * 1e6 / o.fps), duration = Math.round(1e6 / o.fps), cm = CMATRIX[o.cm];
    if (cm && !RT.noI420 && RT.renderer.toI420) {
      try {
        const p = RT.renderer.toI420(cm.kr, cm.kb);
        return new VideoFrame(p.buf, { format: 'I420', codedWidth: p.w, codedHeight: p.h, timestamp, duration, layout: p.layout, colorSpace: cm.cs });
      } catch (e) { console.warn('BananaV colour matrix: using the browser conversion instead —', e.message); RT.noI420 = true; }
    }
    return new VideoFrame(RT.renderer.canvas, { timestamp, duration });
  }
  async function exportFrames(o, returnBlob) {
    if (typeof VideoEncoder === 'undefined') throw new Error('WebCodecs not available — choose Real-time');
    const st = beginExportMode(o);
    const { start, end } = o.range, n = Math.max(1, Math.round((end - start) * o.fps));
    const codec = o.vc === 'vp9' ? (o.w * o.h > 2048 * 1152 ? 'vp09.00.51.08' : 'vp09.00.41.08') : 'vp8';
    const cfg = { codec, width: o.w, height: o.h, bitrate: o.vbr, framerate: o.fps, bitrateMode: o.cbr ? 'constant' : 'variable', latencyMode: (o.style === 'fast' || o.style === 'faster') ? 'realtime' : 'quality' };
    const sup = await VideoEncoder.isConfigSupported(cfg);
    if (!sup.supported) { delete cfg.bitrateMode; delete cfg.latencyMode; const s2 = await VideoEncoder.isConfigSupported(cfg); if (!s2.supported) throw new Error(`${VC_NAMES[o.vc]} ${o.w}×${o.h} not supported by this browser`); }
    let audio = null;
    if (o.ac === 'opus') {
      busy('Rendering audio mix…', 0, true);
      const ab = await renderAudioOffline(o.range, 48000, o.ch);
      busy('Encoding Opus audio…', 0, true);
      const enc = await encodeOpus(ab, o.abr);
      audio = { chunks: enc.chunks, codecPrivate: enc.head, sampleRate: 48000, channels: o.ch };
    }
    const vchunks = []; let verr = null;
    const venc = new VideoEncoder({ output: chunk => { const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); vchunks.push({ t: chunk.timestamp, key: chunk.type === 'key', data: d }); }, error: e => { verr = e; } });
    venc.configure(cfg);
    const kfi = Math.max(1, Math.round(o.fps * 2));
    fastReset(); FAST.on = o.decoder !== 'compat';
    exportBegin(o, returnBlob ? `Pass 1 · rendering ${VC_NAMES[o.vc] || o.vc} intermediate ${o.w}×${o.h}` : `Rendering WebM · ${VC_NAMES[o.vc] || o.vc} · ${o.w}×${o.h}`);
    for (let i = 0; i < n; i++) {
      if (RT.cancel || verr) break;
      const t = start + i / o.fps;
      fastBeginFrame(i);
      await renderExactFrame(t, st, o.fps);
      const vf = exportVideoFrame(o, i);
      venc.encode(vf, { keyFrame: i % kfi === 0 }); vf.close();
      fastEndFrame();
      const room = encoderRoom(venc, 12); if (room) await room;
      exportProgress(i, n, t, FAST.stats.fast ? 'fast decode' : '', i === 0 || i === n - 1);
      await exportYield();
    }
    busy('Finishing encode…'); await exportYield(true);
    await venc.flush(); venc.close(); fastReset();
    if (verr) throw verr;
    if (RT.cancel) return;
    busy('Muxing WebM…'); await exportYield(true);
    const cmx = CMATRIX[o.cm] && !RT.noI420 ? CMATRIX[o.cm] : null;
    const blob = WebM.mux({ width: o.w, height: o.h, vcodec: o.vc === 'vp9' ? 'V_VP9' : 'V_VP8', video: vchunks, audio, durationMs: n * 1000 / o.fps, colour: cmx ? cmx.mkv : null });
    if (returnBlob) return blob;
    download(blob, o.name + '.webm');
  }
  async function exportRealtime(o, returnBlob) {
    const t = RT_TYPES.find(x => x.fmt === o.fmt && x.vc === o.vc && (o.ac === 'none' || x.ac === o.ac) && MediaRecorder.isTypeSupported(x.mime));
    if (!t) throw new Error('This format/codec is not supported for recording in this browser');
    const ctx = await ensureAudio();
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) { } }
    await prepareAudio(o.range.start, o.range.end);
    beginExportMode(o);
    const dest = ctx.createMediaStreamDestination();
    const tap = ctx.createGain(); tap.gain.value = S.masterVol; tap.connect(dest); tap.connect(RT.master);
    const vstream = RT.renderer.canvas.captureStream(o.fps);
    const stream = new MediaStream([...vstream.getVideoTracks(), ...(o.ac === 'none' ? [] : dest.stream.getAudioTracks())]);
    const rec = new MediaRecorder(stream, { mimeType: t.mime, videoBitsPerSecond: o.vbr, audioBitsPerSecond: o.abr });
    const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(r => { rec.onstop = r; });
    S.time = o.range.start; renderFrame(S.time);
    const nTot = Math.max(1, Math.round((o.range.end - o.range.start) * o.fps));
    exportBegin(o, `Recording ${o.fmt.toUpperCase()} in real time · ${VC_NAMES[o.vc] || o.vc} · ${o.w}×${o.h}`);
    rec.start(250);
    const t0 = ctx.currentTime + 0.15, wall0 = performance.now() + 150;
    S.playing = true;
    const graph = buildAudioGraph(ctx, tap, o.range.start, t0, o.range.end, false);
    const dur = o.range.end - o.range.start;
    exportProgress(0, nTot, o.range.start, `00:00:00;00 / ${tc(dur)}`, true);
    await new Promise(resolve => {
      let done = false;
      const fin = () => { if (done) return; done = true; resolve(); };
      const step = () => {
        if (done || RT.cancel) return fin();
        const elapsed = ctx.state === 'running' ? Math.max(0, ctx.currentTime - t0) : Math.max(0, (performance.now() - wall0) / 1000);
        const tt = o.range.start + elapsed;
        if (tt >= o.range.end) return fin();
        S.time = tt; renderFrame(tt);
        for (const [, el] of RT.vids) { if (!el.__used && !el.paused) el.pause(); el.__used = false; }
        exportProgress(Math.round((tt - o.range.start) * o.fps), nTot, tt, `${tc(tt - o.range.start)} / ${tc(dur)}`);
        if (document.visibilityState === 'visible') requestAnimationFrame(step); else setTimeout(step, 33);
      };
      requestAnimationFrame(step);
    });
    S.playing = false;
    graph.stop(); rec.stop(); await stopped;
    try { tap.disconnect(); } catch (e) { }
    vstream.getTracks().forEach(tr => tr.stop());
    if (RT.cancel) return;
    const out = new Blob(chunks, { type: t.mime.split(';')[0] });
    if (returnBlob) return out;
    download(out, o.name + '.' + o.fmt);
  }

  /* ---------------- minimal WebM (Matroska) muxer ---------------- */
  const WebM = (() => {
    const te = new TextEncoder();
    function vint(n) { let len = 1; while (len < 8 && n >= Math.pow(2, 7 * len) - 1) len++; const b = new Uint8Array(len); let v = n; for (let i = len - 1; i >= 0; i--) { b[i] = v % 256; v = Math.floor(v / 256); } b[0] |= (0x80 >> (len - 1)); return b; }
    function idb(id) { const a = []; while (id > 0) { a.unshift(id % 256); id = Math.floor(id / 256); } return new Uint8Array(a); }
    function uint(n, size) { const a = []; if (size) { for (let i = 0; i < size; i++) { a.unshift(n % 256); n = Math.floor(n / 256); } } else { if (n === 0) a.push(0); while (n > 0) { a.unshift(n % 256); n = Math.floor(n / 256); } } return new Uint8Array(a); }
    function f64(x) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, x); return b; }
    function cat(arr) { let len = 0; arr.forEach(a => { len += a.length; }); const o = new Uint8Array(len); let p = 0; arr.forEach(a => { o.set(a, p); p += a.length; }); return o; }
    function el(id, data) { if (Array.isArray(data)) data = cat(data); return cat([idb(id), vint(data.length), data]); }
    const str = s => te.encode(s);
    function opusHead(ch, sr) { const b = new Uint8Array(19); b.set(te.encode('OpusHead'), 0); b[8] = 1; b[9] = ch; const dv = new DataView(b.buffer); dv.setUint16(10, 312, true); dv.setUint32(12, sr, true); dv.setInt16(16, 0, true); b[18] = 0; return b; }
    function mux(o) {
      const header = el(0x1A45DFA3, [el(0x4286, uint(1)), el(0x42F7, uint(1)), el(0x42F2, uint(4)), el(0x42F3, uint(8)), el(0x4282, str('webm')), el(0x4287, uint(4)), el(0x4285, uint(2))]);
      const info = el(0x1549A966, [el(0x2AD7B1, uint(1000000)), el(0x4D80, str('BananaV')), el(0x5741, str('BananaV Linear Video Editor')), el(0x4489, f64(o.durationMs))]);
      const te2 = [];
      const hasV = !!(o.video && o.video.length);
      if (hasV) te2.push(el(0xAE, [el(0xD7, uint(1)), el(0x73C5, uint(1)), el(0x9C, uint(0)), el(0x83, uint(1)), el(0x86, str(o.vcodec)), el(0xE0, [el(0xB0, uint(o.width)), el(0xBA, uint(o.height))].concat(o.colour ? [el(0x55B0, [el(0x55B1, uint(o.colour[0])), el(0x55B9, uint(1)), el(0x55BA, uint(o.colour[1])), el(0x55BB, uint(o.colour[2]))])] : []))]));
      if (o.audio) te2.push(el(0xAE, [el(0xD7, uint(2)), el(0x73C5, uint(2)), el(0x9C, uint(0)), el(0x83, uint(2)), el(0x86, str('A_OPUS')), el(0x63A2, o.audio.codecPrivate), el(0x56AA, uint(6500000)), el(0x56BB, uint(80000000)), el(0xE1, [el(0xB5, f64(o.audio.sampleRate)), el(0x9F, uint(o.audio.channels))])]));
      const tracks = el(0x1654AE6B, te2);
      const blocks = [];
      (o.video || []).forEach(c => blocks.push({ tr: 1, ms: Math.round(c.t / 1000), key: c.key, data: c.data }));
      if (o.audio) o.audio.chunks.forEach(c => blocks.push({ tr: 2, ms: Math.max(0, Math.round(c.t / 1000)), key: true, data: c.data }));
      blocks.sort((a, b) => a.ms - b.ms || a.tr - b.tr);
      const clusters = []; let cur = null;
      const flush = () => { if (cur) { clusters.push({ ms: cur.ms, bytes: el(0x1F43B675, [el(0xE7, uint(cur.ms))].concat(cur.parts)) }); cur = null; } };
      for (const b of blocks) {
        if (!cur || (hasV && b.tr === 1 && b.key && cur.parts.length) || (!hasV && b.ms - cur.ms >= 2000) || b.ms - cur.ms > 30000) { flush(); cur = { ms: b.ms, parts: [] }; }
        const rel = b.ms - cur.ms, hd = new Uint8Array(4);
        hd[0] = 0x80 | b.tr; hd[1] = (rel >> 8) & 0xff; hd[2] = rel & 0xff; hd[3] = b.key ? 0x80 : 0;
        cur.parts.push(el(0xA3, cat([hd, b.data])));
      }
      flush();
      const seekHead = (pi, pt, pc) => el(0x114D9B74, [
        el(0x4DBB, [el(0x53AB, idb(0x1549A966)), el(0x53AC, uint(pi, 8))]),
        el(0x4DBB, [el(0x53AB, idb(0x1654AE6B)), el(0x53AC, uint(pt, 8))]),
        el(0x4DBB, [el(0x53AB, idb(0x1C53BB6B)), el(0x53AC, uint(pc, 8))])]);
      let pos = seekHead(0, 0, 0).length;
      const pInfo = pos; pos += info.length; const pTracks = pos; pos += tracks.length;
      const cpos = clusters.map(c => { const p = pos; pos += c.bytes.length; return p; });
      const pCues = pos;
      const cues = el(0x1C53BB6B, clusters.map((c, i) => el(0xBB, [el(0xB3, uint(c.ms)), el(0xB7, [el(0xF7, uint(hasV ? 1 : 2)), el(0xF1, uint(cpos[i]))])])));
      const parts = [seekHead(pInfo, pTracks, pCues), info, tracks].concat(clusters.map(c => c.bytes), [cues]);
      let segLen = 0; parts.forEach(p => { segLen += p.length; });
      return new Blob([header, idb(0x18538067), vint(segLen)].concat(parts), { type: 'video/webm' });
    }
    return { mux, opusHead };
  })();

  /* ============================== EXAMPLE VIDEO ==============================
   * media/example-klasky-csupo-widescreen.mp4 ships with BananaV. Over http it is fetched directly; on file:// pages the
   * browser blocks that, so the same bytes are read from media/example-klasky-csupo-widescreen.js instead. It is imported
   * like any user file, so fast decode, audio, effects and export all work on it. */
  const EXAMPLE = { mp4: 'media/example-klasky-csupo-widescreen.mp4', js: 'media/example-klasky-csupo-widescreen.js', name: 'Klasky Csupo (Widescreen).mp4', project: 'Example — Klasky Csupo (Widescreen)' };
  async function exampleFile() {
    let blob = null;
    if (!window.BV_EXAMPLE_VIDEO_DATA && location.protocol !== 'file:') { try { const r = await fetch(EXAMPLE.mp4); if (r.ok) blob = await r.blob(); } catch (e) { } }
    if (!blob) {
      if (!window.BV_EXAMPLE_VIDEO_DATA) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = EXAMPLE.js; sc.onload = res; sc.onerror = () => { sc.remove(); rej(new Error('media/example-klasky-csupo-widescreen files are missing')); }; document.body.appendChild(sc); });
      const d = window.BV_EXAMPLE_VIDEO_DATA, bin = atob(d.slice(d.indexOf(',') + 1)), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      blob = new Blob([u], { type: 'video/mp4' });
    }
    return new File([blob], EXAMPLE.name, { type: 'video/mp4', lastModified: Date.now() });
  }
  /** fresh = new example project (1920×1080 · 29.97 fps, the video's own rate); otherwise add it at the cursor */
  async function openExample(fresh) {
    if (RT.exporting) return;
    const have = !fresh && S.proj && S.media.find(m => m.name === EXAMPLE.name && m.kind === 'video' && !m.offline);
    if (have) { // already in Project Media: just place another copy
      const vt = S.tracks.find(t => t.id === S.activeTrack && t.type === 'video') || S.tracks.find(t => t.type === 'video');
      addMediaToTimeline(have, S.time, vt && vt.id); renderAll(); toast('Example video added at the cursor'); return;
    }
    busy('Loading example video…');
    try {
      const f = await exampleFile();
      if (fresh) { if (S.playing) stopPlayback(); newProject(defaultProject({ name: EXAMPLE.project }), false); }
      else if (!S.proj) newProject(defaultProject(), true);
      const vt = S.tracks.find(t => t.id === S.activeTrack && t.type === 'video') || S.tracks.find(t => t.type === 'video');
      const got = await importFiles([f], { time: fresh ? 0 : S.time, trackId: vt && vt.id });
      if (!got.length) throw new Error('import failed');
      if (fresh) { S.time = 0; S.scrollX = 0; if (ACTIONS.zfit) ACTIONS.zfit(); }
      renderAll(); toast(fresh ? 'Example project ready — press Space to play' : 'Example video added at the cursor');
    } catch (e) { console.error(e); toast('Could not load the example video: ' + e.message, 'err'); }
    finally { unbusy(); }
  }

  /* ============================== HELP: WHAT'S NEW + SHORTCUTS ==============================
   * Newest first. "go" buttons jump straight to the feature (FX lists are opened and filtered). A dot on the Help
   * menu marks an update the user hasn't looked at yet (remembered per browser). */
  const BUILD = 'v47';
  const WHATS_NEW = [
    { v: 'v47', title: 'Upload your own fonts for text', items: [
      ['<b>Upload fonts</b> (.ttf, .otf, .woff, .woff2) and use them in <b>Text Studio</b> and <b>Text / Title</b>. Use the <b>⬆ Upload font…</b> button under Font, <b>Insert → Font…</b>, or just pick font files with Import Media. Several files at once are fine.', 'Text Studio / Text / Title → Font'],
      ['Uploaded fonts show with ⬆ in the Font list under their real name (read from the font file), they <b>stay in this browser</b> for next time, and <b>saving a project puts the fonts it uses inside the project file</b>, so it opens with the right fonts on another phone or computer.', ''],
      ['Manage them under <b>Project Properties → Fonts</b> (click an empty spot of the timeline): see a sample of each font and remove ones you don’t need.', '']],
      go: [['Upload font…', () => openFontPicker()]] },
    { v: 'v46', title: 'Deform (VEGAS-style) · Gradient Map with “+ Add color”', items: [
      ['<b>Deform</b> now has the VEGAS Pro controls: <b>Amount</b> (negative = opposite direction), <b>Center Image</b>, <b>Background Colour</b> and opacity (transparent by default), <b>Squeeze</b> Left / Right / Top / Bottom (positive compresses that edge, negative expands it), <b>Shear</b> Horizontal / Vertical and <b>Curve</b> Left / Right / Top / Bottom. Presets include Squeeze Top, Curve Bottom, Shear Left, Arch, Bulge, Pinch and Flag. The edges stay sharp and smooth, and everything can be keyframed.', 'Video FX → Vegas → Deform'],
      ['<b>Gradient Map</b> now takes <b>2 to 16 colours</b>: <b>+ Add color</b> puts a new colour into the widest gap, matching the gradient there so the picture doesn’t jump. Each colour has its own position and a remove (×) button; drag the markers on the preview bar, double-tap or double-click the bar to add a colour at that spot, and use Even spacing, Flip order, Linear / Smooth / Hard, RGB or HSV blending, Reverse and Mix.', 'Video FX → Color → Gradient Map'],
      ['<b>Advanced Gradient Map</b> has been removed, since Gradient Map now does the same job. Projects that used it open as a Gradient Map with the same colours, with black point, white point and gamma folded into the colour positions; contrast and dither are dropped. Older 3-colour Gradient Maps are converted automatically, and Deform effects in older projects keep their old look (shown as “Deform (classic)”).', '']],
      go: [['Show Deform', () => showFx('video', 'Deform')], ['Show Gradient Map', () => showFx('video', 'Gradient Map')]] },
    { v: 'v45', title: 'Paste Repeat · Color Curves fixed for phones', items: [
      ['<b>Paste Repeat</b> (as in Vegas Pro): copy events, then choose how many times to paste them, either <b>end to end</b> or with <b>even spacing</b> (a copy every N seconds or frames). The dialog shows where the copies will end and warns when they would overlap. All copies are one undo step, and the cursor moves to the end.', 'Edit → Paste Repeat · Ctrl+B · right-click'],
      ['<b>Color Curves</b> works properly on phones: a point now moves with your finger instead of jumping under it, fingers get a bigger grab area, the corner points are no longer at the very edge, <b>double-tap</b> puts a point back on the line, and the curve fits on the screen. A value bubble shows in → out while you drag, and there is a <b>Reset point</b> button.', 'Video FX → Color Curves'],
      ['The phone layout no longer runs off the right edge of the screen; before, the right side of the Properties panel (including the <b>+ Add</b> button and part of the curves) was cut off.', ''],
      ['The Vibrato pitch graph gets the same finger-friendly dragging and double-tap to add or remove a point.', '']],
      go: [['Paste Repeat…', () => openPasteRepeat()], ['Show Color Curves', () => showFx('video', 'Color Curves')]] },
    { v: 'v44', title: 'Vibrato (Vegas-style) with a pitch graph', items: [
      ['New audio effect <b>Vibrato</b> in the Vegas category: draw one cycle of pitch movement on a <b>pitch graph in semitones (±24)</b>, set the <b>Rate</b> (0.1–20 Hz) and <b>Dry/Wet</b> mix, and pick a <b>Style</b>: <b>Smooth</b> (gliding vibrato), <b>Stepped</b> (jumps between the points — trills, octave jumps) or <b>Tape Wow & Flutter</b> (smooth, with drifting rate and depth).', 'Audio FX → Vegas → Vibrato'],
      ['Graph editing: drag points (Shift = whole semitones), double-click to add or remove a point, presets (Sine ±1 / ±0.5 / ±3 st, Triangle, Trill, Octave jump, Extreme ±24 st…), and a ±2 / ±6 / ±12 / ±24 st view. The pitch swings around the original note.', ''],
      ['The older simple Vibrato (Modulation) is unchanged, so existing projects sound the same.', '']],
      go: [['Show Vibrato', () => showFx('audio', 'Vibrato')]] },
    { v: 'v43', title: 'Import Media file picker fixes', items: [
      ['On phones and tablets, <b>Import Media</b> now asks what to pick: <b>Photos & videos</b> (your gallery), <b>Audio & music files</b>, or <b>Browse all files</b> — the last one has no filter, so no file is ever greyed out or hidden.', 'Import Media… (toolbar, Project Media, File / Insert menu)'],
      ['New <b>Import Media…</b> button on the start screen.', 'Start screen'],
      ['Files with unusual or missing extensions (e.g. from phones or messengers) are test-opened instead of being rejected; more types are recognised (3GP, MPG, TS/MTS, WMV, FLV, AIFF, CAF, AMR, WMA, M4B, JFIF…).', ''],
      ['The picker opens reliably on mobile browsers that refuse to open a fully hidden file input.', '']] },
    { v: 'v42', title: 'Color Matrix for rendering: BT.601 / BT.709', items: [
      ['New <b>Color matrix</b> setting in Render As…: <b>Auto</b> (HD → BT.709, SD → BT.601), <b>BT.709</b>, <b>BT.601 625-line / PAL</b> or <b>BT.601 525-line / NTSC</b>.', 'Render As… → Video → Color matrix'],
      ['BananaV now converts every frame from RGB to YUV itself with the exact coefficients (TV range 16–235) instead of leaving it to the browser, and writes matching colour tags into the file, so players show the same colours you saw in the preview.', 'Frame-by-frame renders: WebM, MP4 / MOV / MKV, ProRes / x264 / MJPEG'],
      ['Real-time recording keeps the browser’s own conversion (shown in the render info).', '']] },
    { v: 'v41', title: 'Export freeze fixes', items: [
      ['<b>S_ZebrafyColor</b> renders up to 7× faster: its Gaussian Source Blur now needs 9–25 reads per pixel instead of 81 (same smooth, round blur). With several effects stacked, a 1080p render no longer stalls the browser for seconds at a time.', 'Video FX → Sapphire Stylize → S_ZebrafyColor'],
      ['<b>AutoPaint</b> renders about 40% faster with the same look.', 'Video FX → NewBlue FX → AutoPaint'],
      ['Rendering a <b>reversed</b> event no longer crashes the fast video decoder (it used to fall back to a slow path); output is frame-exact.', ''],
      ['<b>Displacement Map</b> with a video map renders about 20% faster and pauses the page much less.', ''],
      ['Fixed: reversed video looked <b>upside down</b> while playing in the preview (since v38).', '']] },
    { v: 'v40', title: 'Spice looks in Video TuneUp Plus · Reverse audio only', items: [
      ['Video TuneUp Plus has a new <b>Spice</b> section: creative colour looks layered over the correction — Split Toning, Teal & Orange, Bleach Bypass, Cross Process, Sepia, Duotone, Vintage Fade, Golden Hour, Moonlight, Cyberpunk — with Spice Amount, Shadow / Highlight Tint and Tint Balance. Off by default.', 'Video FX → NewBlue FX → Video TuneUp Plus → Spice'],
      ['<b>Reverse Audio Only</b>: plays the audio backwards while its linked video keeps playing forwards. Press <kbd>Shift+R</kbd>, use Edit → Reverse Audio Only, or the <b>◀ Reverse audio</b> button in the event\'s Audio section.', 'Select an audio event, or a video event with linked audio'],
      ['Reverse is now in the timeline <b>right-click menu</b> (Reverse Event / Reverse Audio Only, with ✓ when on), and the Audio section has a one-click <b>+ Backwards Chunks effect</b> button.', 'Right-click an event on the timeline']],
      go: [['Show Video TuneUp Plus', () => showFx('video', 'Video TuneUp Plus')], ['Show Reverse audio effect', () => showFx('audio', 'Reverse')]] },
    { v: 'v39', title: "Help: What's New · Keyboard Shortcuts", items: [
      ["<b>What's New</b> (this page) lists every update with where to find it, and buttons that jump straight to each feature. A dot on the Help menu means there's an update you haven't looked at.", "Help → What's New · start screen → “What's new in this update”"],
      ['<b>Keyboard Shortcuts</b> lists every key in one place.', 'Help → Keyboard Shortcuts']],
      go: [['Show Keyboard Shortcuts', () => openShortcuts()]] },
    { v: 'v38', title: 'Smooth reverse playback · Detail Zoom', items: [
      ['Reversed events no longer go black while playing. BananaV decodes reversed video itself and plays it backwards smoothly; if a frame is not ready yet, the last picture stays on screen (also when scrubbing).', 'Any event with Reverse on (press R)'],
      ['TV Simulator: <b>Line Sync Detail Zoom</b> (bigger or finer bands) and <b>Line Sync Fine Detail</b> (small jitter).', 'Video FX → Vegas FX → TV Simulator'],
      ['Displacement Map: <b>Detail Zoom</b> for the generated map and for image / video maps, plus <b>Fine Detail</b>.', 'Video FX → Vegas FX → Displacement Map']],
      go: [['Show TV Simulator', () => showFx('video', 'TV Simulator')], ['Show Displacement Map', () => showFx('video', 'Displacement Map')]] },
    { v: 'v37', title: 'TV Line Sync · Displacement Map', items: [
      ['TV Simulator: <b>Line Sync</b> shifts every scanline sideways like a TV losing horizontal sync, with <b>Line Sync Speed</b>. The pattern is matched to a Line Sync 0.75 reference render.', 'Video FX → Vegas FX → TV Simulator'],
      ['New <b>Displacement Map</b> effect: moves pixels using a map — the generated TV Line Sync, <b>any image or video in Project Media</b> (plays from the event start, loops, frame-synced in preview and render) or the event itself. Horizontal / vertical amounts, map channels, neutral grey, edges, Show Map Only.', 'Video FX → Vegas FX → Displacement Map · choose the map under “Map Media”']],
      go: [['Show Displacement Map', () => showFx('video', 'Displacement Map')]] },
    { v: 'v36', title: 'Gaussian Source Blur in S_ZebrafyColor', items: [
      ['<b>Source Blur</b> is now a true, round Gaussian blur (it was a fixed 3×3 kernel that made stepped ghost copies). Size = Source Blur × 2% of the frame height, the same at every resolution.', 'Video FX → Sapphire Stylize → S_ZebrafyColor'],
      ['Mix With Source and the area outside the mask now use the sharp original picture.', '']],
      go: [['Show S_ZebrafyColor', () => showFx('video', 'S_ZebrafyColor')]] },
    { v: 'v35', title: 'Reverse', items: [
      ['<b>Reverse Event</b>: video and audio play backwards. Press <kbd>R</kbd>, use Edit → Reverse Event, or tick “Reverse (play backwards)” in Event Properties. Linked video + audio reverse together; split and trim work correctly; reversed events show ◀ REV.', 'Select an event, then R'],
      ['New audio effect <b>Reverse</b>: “Whole Event” plays the audio backwards (Dry/Wet blends forward + backward); “Backwards Chunks” plays each slice backwards in real time.', 'Audio FX → Creative → Reverse']],
      go: [['Show Reverse audio effect', () => showFx('audio', 'Reverse')]] },
    { v: 'v34', title: 'Example project', items: [
      ['<b>Open Example Project</b> starts a ready-to-edit project with the Klasky Csupo (Widescreen) clip and its audio.', 'Start screen · File → Open Example Project'],
      ['<b>Example Video</b> adds the clip at the cursor in any project.', 'Project Media → Example Video · Insert → Example Video']],
      go: [['Open Example Project', () => { closeWhatsNew(); openExample(true); }]] },
    { v: 'v33', title: 'Keyframe curves · Color Curves', items: [
      ['<b>15 keyframe curve types</b>: Smooth, Linear, Hold, Fast, Slow, Sharp, Ease In / Out / In-Out, Sine, Exponential, Anticipate, Overshoot, Elastic, Bounce — with a live graph of the curve.', 'Event Properties → Transform → Keyframe Curve (applies to keyframes at the cursor, and to new ones)'],
      ['New <b>Color Curves</b> effect: Bézier / smooth RGB curves for Master, Red, Green and Blue with a drag-the-points editor, presets and keyframing. Starts as a straight line, so it changes nothing until you edit it.', 'Video FX → Color → Color Curves']],
      go: [['Show Color Curves', () => showFx('video', 'Color Curves')]] },
    { v: 'v32', title: 'NewBlue FX-style effects', items: [
      ['10 new video effects: <b>AutoPaint, EarthQuake, Fisheye, Funhouse Wave, Picture in Picture, Ripple, Video TuneUp, Video TuneUp Plus, Wiggle, Zoom Blur</b>.', 'Video FX → search “newblue”'],
      ['Effects with many settings (TuneUp Plus, Picture in Picture, Wave Warp…) now show section headings.', '']],
      go: [['Show NewBlue FX', () => showFx('video', 'newblue')]] },
    { v: 'v31', title: 'First Channel test card', items: [
      ['<b>Test Broadcast</b> now shows the First Channel test card at 1280×720 by default (the drawn Classic Card is still in the Mode menu).', 'Media Generators → Test Broadcast'],
      ['Fixed: the test card image now appears straight away, also when index.html is opened directly from disk.', '']] },
    { v: 'v30', title: 'Start-up and black-screen fixes', items: [
      ['The élastique pitch / speed engines now have plain file names, so no unzip tool can mangle them (that stopped BananaV from starting and left a black screen).', ''],
      ['The Video Preview now recovers by itself after a GPU reset (common on phones and tablets) instead of staying black.', '']] },
    { v: 'v29', title: 'Export without freezing', items: [
      ['The preview, progress bar and Cancel button keep updating while rendering.', ''],
      ['New live render panel: current frame thumbnail, frame count, speed, elapsed and remaining time, plus a “Live preview while rendering” switch for maximum speed.', 'Render As… → Render'],
      ['<kbd>Esc</kbd> cancels a render, the tab title shows the progress %, and the screen is kept awake while rendering.', '']] }
  ];
  function showFx(kind, query) {
    closeWhatsNew();
    if ($('#start').classList.contains('show')) { if (!S.proj) newProject(defaultProject(), false); else $('#start').classList.remove('show'); }
    if (document.documentElement.dataset.ui === 'mobile' && typeof setMPanel === 'function') setMPanel('fx');
    const tab = $(`.tab[data-tab="${kind === 'video' ? 'vfx' : 'afx'}"]`); if (tab) tab.click();
    const inp = $(kind === 'video' ? '#vfx-search' : '#afx-search'); if (inp) { inp.value = query; renderFxList(kind); }
    toast(`${kind === 'video' ? 'Video' : 'Audio'} FX filtered: “${query}”`);
  }
  function closeWhatsNew() { $('#dlg-whatsnew').classList.remove('show'); }
  function openWhatsNew() {
    const box = $('#wn-body'); box.innerHTML = '';
    box.appendChild(h('p', { class: 'wn-where' }, 'Newest first. Buttons take you straight to the feature.'));
    WHATS_NEW.forEach((u, i) => {
      const card = h('div', { class: 'wn-ver' + (i === 0 ? ' latest' : '') },
        h('div', { class: 'wn-head' }, h('span', { class: 'wn-badge' }, u.v), h('span', { class: 'wn-title' }, u.title), i === 0 ? h('span', { class: 'wn-tag' }, 'Latest') : null));
      const ul = h('ul');
      u.items.forEach(([txt, where]) => { const li = h('li', { html: txt }); if (where) li.appendChild(h('div', { class: 'wn-where' }, '↳ ' + where)); ul.appendChild(li); });
      card.appendChild(ul);
      if (u.go && u.go.length) card.appendChild(h('div', { class: 'wn-acts' }, u.go.map(([l, f]) => h('button', { class: 'chip', onclick: f }, l))));
      box.appendChild(card);
    });
    $('#dlg-whatsnew').classList.add('show'); box.scrollTop = 0;
    try { localStorage.setItem('bv.whatsNewSeen', BUILD); } catch (e) { }
    document.documentElement.classList.remove('wn-unseen');
  }
  const SHORTCUTS = [
    ['Playback', [['Space', 'Play / pause'], ['← / →', 'Previous / next frame (Shift = 10 frames)'], ['Home / End', 'Go to start / end'], ['L', 'Loop on / off'], ['+ / −', 'Zoom timeline in / out']]],
    ['Editing', [['S', 'Split at cursor'], ['R', 'Reverse event (play backwards)'], ['Shift+R', 'Reverse audio only (video stays forwards)'], ['Delete', 'Delete selected events'], ['G / U', 'Group / ungroup'], ['Ctrl+C / X / V', 'Copy / cut / paste at cursor'], ['Ctrl+B', 'Paste Repeat — paste several times, end to end or evenly spaced'], ['Ctrl+D', 'Duplicate'], ['Ctrl+A', 'Select all'], ['Ctrl+Z / Ctrl+Y', 'Undo / redo'], ['Esc', 'Clear selection · cancel a render']]],
    ['Tracks', [['Ctrl+Shift+C / V', 'Copy / paste track'], ['Ctrl+Shift+D', 'Duplicate track'], ['Ctrl+Shift+L', 'Audio track layer below'], ['Ctrl+Shift+E', 'Extract audio from video'], ['Ctrl+Shift+U', 'Ignore event grouping']]],
    ['Project', [['Ctrl+O', 'Import media'], ['Ctrl+S', 'Save project'], ['Ctrl+M', 'Render As…']]]
  ];
  function openShortcuts() {
    const box = $('#keys-body'); box.innerHTML = '';
    const g = h('div', { class: 'keys-grid' });
    SHORTCUTS.forEach(([grp, list]) => { g.appendChild(h('h4', null, grp)); list.forEach(([k, d]) => { g.append(h('div', { html: k.split(' / ').map(x => `<kbd>${x}</kbd>`).join(' / ') }), h('div', null, d)); }); });
    box.appendChild(g); box.appendChild(h('p', { class: 'wn-where' }, 'On a Mac use ⌘ instead of Ctrl.'));
    closeWhatsNew(); $('#dlg-keys').classList.add('show');
  }

  /* ============================== STATUS ============================== */
  function updateStatus() {
    const s = $('#status'); if (!s || !S.proj) return;
    const pend = RT.procPending.size;
    s.innerHTML = '';
    s.append(h('span', null, `${S.tracks.length} tracks · ${allClips().length} events · ${S.media.length} media`),
      h('span', { class: pend ? 'proc on' : 'proc' }, pend ? `élastique processing ${pend}…` : 'élastique ready'),
      h('span', null, `${S.proj.width}×${S.proj.height} · ${S.proj.fps} fps · ${S.proj.sampleRate} Hz`));
    requestTimeline();
    if (pend === 0) refreshInspector();
  }

  /* ============================== ACTIONS ============================== */
  const ACTIONS = {
    newproj: () => openNewProject(), empty: () => newProject(defaultProject(), false),
    import: e => openMediaPicker(e), openproj: () => $('#file-proj').click(), saveproj: saveProject,
    undo, redo, cut: cutSel, copy: copySel, paste: () => pasteAt(S.time), pasterep: () => openPasteRepeat(), dup: duplicateSel, del: deleteSel, split: splitAtCursor,
    group: groupSel, ungroup: ungroupSel, selall: () => { S.sel = new Set(allClips().map(c => c.id)); renderInspector(); drawTimeline(); },
    snap: () => { S.snap = !S.snap; syncToggles(); toast('Snapping ' + (S.snap ? 'on' : 'off')); },
    ignoregroup: () => { S.ignoreGroup = !S.ignoreGroup; syncToggles(); toast('Ignore event grouping ' + (S.ignoreGroup ? 'on' : 'off')); },
    loop: () => { S.loop = !S.loop; syncToggles(); },
    render: openExport,
    snapshot: () => exportStill({ fmt: 'png', w: S.proj.width, h: S.proj.height, style: 'normal', name: (S.proj.name || 'frame').replace(/[^\w\- ]+/g, '_') }).finally(endExportMode),
    snapshotjpg: () => exportStill({ fmt: 'jpg', imgQuality: 0.92, w: S.proj.width, h: S.proj.height, style: 'normal', name: (S.proj.name || 'frame').replace(/[^\w\- ]+/g, '_') }).finally(endExportMode),
    snapshotwebp: () => exportStill({ fmt: 'webp', imgQuality: 0.92, w: S.proj.width, h: S.proj.height, style: 'normal', name: (S.proj.name || 'frame').replace(/[^\w\- ]+/g, '_') }).finally(endExportMode),
    freeze: () => freezeFrame(),
    play: togglePlay, stop: stopReturn, start: () => { stopPlayback(); seek(0); S.scrollX = 0; syncHScroll(); renderAll(); }, end: () => { stopPlayback(); seek(projectEnd()); autoScroll(); renderAll(); },
    prev: () => stepFrame(-1), next: () => stepFrame(1),
    addv: () => addTrack('video'), adda: () => addTrack('audio'),
    zin: () => setZoom(S.pps * 1.5), zout: () => setZoom(S.pps / 1.5), zfit: () => { const W = $('#tl').clientWidth - 30, e = Math.max(1, projectEnd()); S.scrollX = 0; setZoom(W / e, 0); },
    about: () => $('#dlg-about').classList.add('show'),
    uitoggle: () => setUI(document.documentElement.dataset.ui === 'mobile' ? 'desktop' : 'mobile'),
    exampleproj: () => openExample(true), examplevid: () => openExample(false), exampleimg: () => openExampleImage(), snap2proj: () => snapToProject(), savechain: () => openSaveChainModal(), loadchain: () => openLoadChainModal(), reverse: () => toggleReverse(), reverseaudio: () => reverseAudioOnly(),
    whatsnew: () => openWhatsNew(), shortcuts: () => openShortcuts(), fontupload: () => openFontPicker(),
    extract: () => extractAudio(), copytrack: () => copyTrack(), pastetrack: () => pasteTrack(), duptrack: () => duplicateTrack(),
    layera: () => { const t = curTrack(); insertTrackLayer('audio', t && t.type === 'audio' ? t : null); }, layerv: () => { const t = curTrack(); insertTrackLayer('video', t && t.type === 'video' ? t : null); }
  };
  function syncToggles() {
    $$('[data-act="snap"]').forEach(b => b.classList.toggle('on', S.snap));
    $$('[data-act="ignoregroup"]').forEach(b => b.classList.toggle('on', S.ignoreGroup));
    $$('[data-act="loop"]').forEach(b => b.classList.toggle('on', S.loop));
  }
  function openNewProject() {
    const d = $('#dlg-new'); d.classList.add('show');
    const pre = $('#np-preset');
    const apply = () => { const v = pre.value; if (v !== 'custom') { const [w, hh, f] = v.split('x'); $('#np-w').value = w; $('#np-h').value = hh; $('#np-fps').value = f; } };
    pre.onchange = apply; apply();
    $('#np-name').focus();
  }
  function confirmNewProject() {
    const P = defaultProject({ name: $('#np-name').value || 'Untitled', width: clamp(Math.round(+$('#np-w').value / 2) * 2, 16, 7680), height: clamp(Math.round(+$('#np-h').value / 2) * 2, 16, 4320), fps: +$('#np-fps').value, sampleRate: +$('#np-sr').value, bg: $('#np-bg').value });
    $('#dlg-new').classList.remove('show');
    newProject(P, false);
    toast(`New project: ${P.width}×${P.height} @ ${P.fps} fps`);
  }

  /* ============================== KEYBOARD ============================== */
  function onKey(e) {
    if (XP.active || RT.exporting) { if (e.key === 'Escape') { e.preventDefault(); RT.cancel = true; busy('Cancelling…', null, false, $('#busy').classList.contains('render')); } return; }
    if (e.target.closest('input,textarea,select')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (!S.proj) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    const map = () => {
      if (ctrl && e.shiftKey && (k === 'U' || k === 'u')) return ACTIONS.ignoregroup();
      if (ctrl && e.shiftKey && (k === 'E' || k === 'e')) return extractAudio();
      if (ctrl && e.shiftKey && (k === 'C' || k === 'c')) return copyTrack();
      if (ctrl && e.shiftKey && (k === 'V' || k === 'v')) return pasteTrack();
      if (ctrl && e.shiftKey && (k === 'D' || k === 'd')) return duplicateTrack();
      if (ctrl && e.shiftKey && (k === 'L' || k === 'l')) return ACTIONS.layera();
      if (ctrl && (k === 'z' || k === 'Z')) return e.shiftKey ? redo() : undo();
      if (ctrl && (k === 'y' || k === 'Y')) return redo();
      if (ctrl && (k === 'c' || k === 'C')) return copySel();
      if (ctrl && (k === 'x' || k === 'X')) return cutSel();
      if (ctrl && (k === 'v' || k === 'V')) return pasteAt(S.time);
      if (ctrl && (k === 'b' || k === 'B')) return openPasteRepeat();
      if (ctrl && (k === 'd' || k === 'D')) return duplicateSel();
      if (ctrl && (k === 'a' || k === 'A')) return ACTIONS.selall();
      if (ctrl && (k === 's' || k === 'S')) return saveProject();
      if (ctrl && (k === 'o' || k === 'O')) return $('#file-media').click();
      if (ctrl && (k === 'm' || k === 'M')) return openExport();
      if (ctrl) return 'pass';
      switch (k) {
        case ' ': return togglePlay();
        case 's': case 'S': return splitAtCursor();
        case 'f': case 'F': return freezeFrame();
        case 'r': case 'R': return e.shiftKey ? reverseAudioOnly() : ACTIONS.reverse();
        case 'Delete': case 'Backspace': return deleteSel();
        case 'ArrowLeft': return stepFrame(e.shiftKey ? -10 : -1);
        case 'ArrowRight': return stepFrame(e.shiftKey ? 10 : 1);
        case 'Home': return ACTIONS.start();
        case 'End': return ACTIONS.end();
        case 'g': case 'G': return groupSel();
        case 'u': case 'U': return ungroupSel();
        case '+': case '=': return ACTIONS.zin();
        case '-': case '_': return ACTIONS.zout();
        case 'l': case 'L': return ACTIONS.loop();
        case 'Escape': closeMenus(); S.sel.clear(); S.primary = null; renderInspector(); drawTimeline(); return;
        default: return 'pass';
      }
    };
    if (map() !== 'pass') e.preventDefault();
  }

  /* ============================== THEMES / LAYOUT ============================== */
  function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('bv-theme', t); } catch (e) { } readColors(); renderAll(); $$('[data-theme-set]').forEach(b => b.classList.toggle('on', b.dataset.themeSet === t)); }
  function setLayout(l) { const rs = document.documentElement.style; rs.removeProperty('--w-left'); rs.removeProperty('--w-mid'); rs.removeProperty('--h-left'); document.documentElement.dataset.layout = l; try { localStorage.setItem('bv-layout', l); } catch (e) { } setTimeout(() => { fitPreview(); drawTimeline(); drawRuler(); }, 30); $$('[data-layout-set]').forEach(b => b.classList.toggle('on', b.dataset.layoutSet === l)); }
  /* ---------- Interface mode: Auto / Desktop / Mobile ---------- */
  const MQ_MOBILE = window.matchMedia('(max-width: 820px), (pointer: coarse) and (max-width: 1180px) and (max-height: 900px)');
  function uiPref() { try { return localStorage.getItem('bv-ui') || 'auto'; } catch (e) { return 'auto'; } }
  function applyUI() {
    const pref = uiPref(), mode = pref === 'auto' ? (MQ_MOBILE.matches ? 'mobile' : 'desktop') : pref;
    const root = document.documentElement, changed = root.dataset.ui !== mode;
    root.dataset.ui = mode;
    $$('[data-ui-set]').forEach(b => b.classList.toggle('on', b.dataset.uiSet === pref));
    $$('[data-act="uitoggle"]').forEach(b => { b.innerHTML = ic(mode === 'mobile' ? 'monitor' : 'phone', 16); b.title = mode === 'mobile' ? 'Switch to Desktop interface' : 'Switch to Mobile interface'; });
    if (mode === 'mobile' && !$('#workspace').dataset.mpanel) setMPanel('timeline');
    if (changed) { closeMenus(); setTimeout(() => { fitPreview(); drawTimeline(); drawRuler(); syncHScroll(); }, 60); }
  }
  function setUI(pref) { try { localStorage.setItem('bv-ui', pref); } catch (e) { } applyUI(); toast('Interface: ' + ({ auto: 'Auto (' + document.documentElement.dataset.ui + ')', desktop: 'Desktop', mobile: 'Mobile' }[pref])); }
  function setMPanel(p) {
    const ws = $('#workspace'); ws.dataset.mpanel = p;
    if (p === 'media') { const t = $('.tab[data-tab="media"]'); if (t && !['media', 'gen'].includes($('.tab.on').dataset.tab)) t.click(); }
    if (p === 'fx') { const t = $('.tab[data-tab="vfx"]'); if (t && !['vfx', 'afx', 'tr'].includes($('.tab.on').dataset.tab)) t.click(); }
    $$('#mnav [data-mpanel]').forEach(b => b.classList.toggle('on', b.dataset.mpanel === p));
    setTimeout(() => { drawTimeline(); drawRuler(); syncHScroll(); }, 30);
  }
  function setupSplitters() {
    const root = document.documentElement;
    $$('.splitter').forEach(sp => {
      sp.addEventListener('pointerdown', e => {
        e.preventDefault();
        const kind = sp.dataset.split, startX = e.clientX, startY = e.clientY;
        const ws = $('#workspace').getBoundingClientRect(), up = $('#upper').getBoundingClientRect();
        const dl = $('#dock-left').getBoundingClientRect(), dm = $('#dock-mid').getBoundingClientRect();
        const l0 = up.width > 0 ? (dl.width / up.width * 100) : 31;
        const m0 = up.width > 0 ? (dm.width / up.width * 100) : 29;
        const hl0 = dl.height;
        sp.classList.add('dragging');
        try { sp.setPointerCapture(e.pointerId); } catch (_) {}
        const move = ev => {
          if (kind === 'h' && ws.height > 0) {
            const hh = clamp(up.height + ev.clientY - startY, 150, Math.max(160, ws.height - 160));
            root.style.setProperty('--h-upper', clamp(hh / ws.height * 100, 18, 80) + '%');
          } else if (kind === 's_stack' && up.height > 0) {
            const hl = clamp(hl0 + ev.clientY - startY, 90, Math.max(100, up.height - 95));
            root.style.setProperty('--h-left', clamp(hl / up.height * 100, 18, 82) + '%');
          } else if (kind === 'v1' && up.width > 0) {
            root.style.setProperty('--w-left', clamp(l0 + (ev.clientX - startX) / up.width * 100, 14, 58) + '%');
          } else if (kind === 'v2' && up.width > 0) {
            root.style.setProperty('--w-mid', clamp(m0 + (ev.clientX - startX) / up.width * 100, 14, 55) + '%');
          }
          fitPreview(); drawTimeline(); drawRuler();
        };
        const upF = () => {
          sp.classList.remove('dragging');
          try { sp.releasePointerCapture(e.pointerId); } catch (_) {}
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', upF);
          window.removeEventListener('pointercancel', upF);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', upF);
        window.addEventListener('pointercancel', upF);
      });
    });
    const tabs = $('#dock-left .tabs');
    if (tabs) {
      tabs.addEventListener('wheel', e => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tabs.scrollLeft += e.deltaY; e.preventDefault(); }
      }, { passive: false });
    }
  }

  /* ============================== INIT ============================== */
  function init() {
    try { RT.renderer = new window.BananaRenderer($('#gl')); }
    catch (e) { $('#pv-wrap').innerHTML = `<div class="err">WebGL 2.0 is required for BananaV video rendering.<br>${e.message}</div>`; }
    /* black-preview fix: phones/tablets (and desktop GPUs after a driver reset) drop the WebGL context when the app is
     * backgrounded or memory runs low. Without this the Video Preview stayed black until a reload. Now the context is
     * recovered automatically, the renderer is rebuilt and the current frame is drawn again. */
    if (RT.renderer) {
      const cv = $('#gl');
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); RT.glLost = true; if (RT.exporting) RT.cancel = true; toast('GPU reset — restoring the Video Preview…', 'warn'); }, false);
      cv.addEventListener('webglcontextrestored', () => {
        try {
          RT.renderer = new window.BananaRenderer(cv); RT.glLost = false;
          setPreviewQuality(S.quality); renderAll(); toast('Video Preview restored');
        } catch (e) { console.error(e); toast('Could not restore the Video Preview — reload the page (your project is kept if saved)', 'err'); }
      }, false);
      // a lost context that is never restored (some mobile browsers) → ask the GPU for it again when the tab comes back
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const gl = RT.renderer && RT.renderer.gl;
        if (gl && gl.isContextLost() && !RT.glRetry) {
          RT.glRetry = true;
          setTimeout(() => { RT.glRetry = false; try { const ext = gl.getExtension('WEBGL_lose_context'); if (ext && gl.isContextLost()) ext.restoreContext(); } catch (e) { } }, 300);
        } else if (S.proj && !S.playing && !RT.exporting) requestRender();
      });
    }
    if (RT.renderer) { const bad = RT.renderer.selfTest().concat(RT.renderer.selfTestTransitions()); if (bad.length) console.warn('BananaV FX compile issues:', bad); window.__bvFxErrors = bad; }
    try {
      let theme = localStorage.getItem('bv-theme'), layout = localStorage.getItem('bv-layout');
      if (!localStorage.getItem('bv-ui-revamp-2026')) {
        if (!theme || theme === 'pro20') theme = 'pro2026';
        if (!layout || layout === 'classic') layout = 'stacked';
        localStorage.setItem('bv-ui-revamp-2026', '1');
      }
      setTheme(theme || 'pro2026'); setLayout(layout || 'stacked');
    } catch (e) { setTheme('pro2026'); setLayout('stacked'); }

    // toolbar / menu icons
    $$('[data-icon]').forEach(b => { b.innerHTML = ic(b.dataset.icon, +b.dataset.size || 16) + (b.dataset.label ? `<span>${b.dataset.label}</span>` : ''); });
    $$('[data-act]').forEach(b => b.addEventListener('click', e => { const a = ACTIONS[b.dataset.act]; if (a) { closeMenus(); a(e); } }));
    $$('.menu > .menu-t').forEach(t => t.addEventListener('click', e => { e.stopPropagation(); const m = t.parentElement, open = m.classList.contains('open'); closeMenus(); if (!open) m.classList.add('open'); }));
    $$('.menu > .menu-t').forEach(t => t.addEventListener('mouseenter', () => { if ($('.menu.open') && !t.parentElement.classList.contains('open')) { closeMenus(); t.parentElement.classList.add('open'); } }));
    $$('[data-theme-set]').forEach(b => b.addEventListener('click', () => { setTheme(b.dataset.themeSet); closeMenus(); }));
    $$('[data-layout-set]').forEach(b => b.addEventListener('click', () => { setLayout(b.dataset.layoutSet); closeMenus(); }));
    $$('[data-ui-set]').forEach(b => b.addEventListener('click', () => { setUI(b.dataset.uiSet); closeMenus(); }));
    $$('#mnav [data-mpanel]').forEach(b => b.addEventListener('click', () => setMPanel(b.dataset.mpanel)));
    (MQ_MOBILE.addEventListener ? MQ_MOBILE.addEventListener('change', applyUI) : MQ_MOBILE.addListener(applyUI));
    applyUI();
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#popover,#ctxmenu,.menu,#tl')) closeMenus(); });

    // tabs
    $$('.tab').forEach(t => t.addEventListener('click', () => { $$('.tab').forEach(x => x.classList.remove('on')); t.classList.add('on'); $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + t.dataset.tab)); }));
    $('#vfx-search').oninput = () => renderFxList('video');
    $('#afx-search').oninput = () => renderFxList('audio');
    renderFxList('video'); renderFxList('audio'); renderGenPanel();
    initPreviews();
    $('#tr-search').oninput = () => renderTrList();
    $('#tr-prev-add').onclick = () => PV.cur.transition && addTransitionToSelection(PV.cur.transition);
    $('#vfx-prev-add').onclick = () => PV.cur.video && addFxToSelection('video', PV.cur.video);
    $('#afx-prev-add').onclick = () => PV.cur.audio && addFxToSelection('audio', PV.cur.audio);
    $('#afx-play').onclick = () => { if (PV.live) stopAudition(); else if (PV.cur.audio) auditionAFX(PV.cur.audio); };
    $('#afx-ab').onclick = () => setAB(!PV.ab);
    $$('.fx-prev-toggle').forEach(b => b.addEventListener('click', () => { const pn = $('#' + b.dataset.target); pn.classList.toggle('hidden'); b.classList.toggle('on', !pn.classList.contains('hidden')); }));
    $$('.tab').forEach(t => t.addEventListener('click', () => { if (t.dataset.tab === 'afx' && !PV.aStarted) { PV.aStarted = true; pumpAThumbs(); } if (t.dataset.tab !== 'afx') stopAudition(); }));

    // files
    ['#file-media', '#file-media-pv', '#file-media-au', '#file-media-any'].forEach(id => { $(id).onchange = e => { importFiles(e.target.files, null); e.target.value = ''; }; });
    $('#file-font').onchange = async e => { const cb = fontPickCb; fontPickCb = null; const added = await uploadFonts(e.target.files); e.target.value = ''; if (cb) cb(added); };
    loadSavedFonts();
    $('#st-import').onclick = e => { newProject(defaultProject(), false); openMediaPicker(e); };
    $('#file-proj').onchange = e => { if (e.target.files[0]) openProject(e.target.files[0]); e.target.value = ''; };
    const lp = $('#pane-media');
    lp.addEventListener('dragover', e => { e.preventDefault(); lp.classList.add('drop'); });
    lp.addEventListener('dragleave', () => lp.classList.remove('drop'));
    lp.addEventListener('drop', e => { e.preventDefault(); lp.classList.remove('drop'); if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files, null); });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length && !e.target.closest('#tl,#pane-media')) importFiles(e.dataTransfer.files, null); });

    // start screen + dialogs
    $('#st-new').onclick = openNewProject;
    $('#st-empty').onclick = () => newProject(defaultProject(), false);
    $('#st-open').onclick = () => $('#file-proj').click();
    $('#st-example').onclick = () => openExample(true);
    try { if (localStorage.getItem('bv.whatsNewSeen') !== BUILD) document.documentElement.classList.add('wn-unseen'); } catch (e) { }
    $('#np-ok').onclick = confirmNewProject;
    $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('.modal').classList.remove('show')));
    $('#ex-go').onclick = runExport;
    $('#busy-cancel').onclick = () => { RT.cancel = true; };
    $('#busy-live').onchange = e => { XP.live = e.target.checked; try { localStorage.setItem('bv.exportLive', XP.live ? '1' : '0'); } catch (x) { } $('#busy').classList.toggle('nolive', !XP.live); XP.ui = 0; };

    // preview
    const qs = $('#pv-quality'); Object.keys(QUALITY).forEach(k => qs.appendChild(h('option', { value: k }, QUALITY[k].label)));
    qs.value = S.quality; qs.onchange = () => setPreviewQuality(qs.value);
    new ResizeObserver(() => fitPreview()).observe($('#pv-wrap'));
    new ResizeObserver(() => { drawTimeline(); drawRuler(); syncHScroll(); }).observe($('#tl-wrap'));
    $('#master-vol').oninput = e => { S.masterVol = e.target.value / 100; if (RT.master) RT.master.gain.value = S.masterVol; const db = 20 * Math.log10(Math.max(S.masterVol, 1e-4)); $('#master-db').textContent = S.masterVol <= 0 ? '-∞ dB' : (db >= 0 ? '+' : '') + db.toFixed(1) + ' dB'; };
    $('#master-vol').ondblclick = e => { e.target.value = 100; e.target.oninput({ target: e.target }); };

    setupTimeline(); setupSplitters(); syncToggles();
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', e => { if (S.undo.length || XP.active) { e.preventDefault(); e.returnValue = ''; } });
    $('#fx-total').textContent = `${VFX.list.length} video FX · ${AFX.list.length} audio FX · ${TRANS.list.length} transitions`;
    $('#start').classList.add('show');
    drawMeters();
    // public hook (debug / automation)
    window.BananaV = { renderExactFrame, FAST_: () => FAST, fastSourceFor, RPLAY, ReversePlayer, S, RT, importFiles, addMediaToTimeline, newProject, defaultProject, createGenMedia, addFx, play, stopPlayback, seek, renderFrame, exportOptions, runExport, splitAtCursor, setSpeed, commit, WebM, GEN_VIDEO, GEN_AUDIO, renderInspector, openExport, ensureProcessed, procKey, renderVideoFx, applyTransitionTo, trWindow, renderTransition, makeOverlap, TRANS, PV, drawPreviewScene, drawAudioArt, showFxPreview, auditionAFX, stopAudition, FAST, Demux, prepareExactFrames, renderExactFrame, fastReset, setUI, setMPanel, engineOf, loadMediaBunny, _setLibs: (mb, ff) => { if (mb) MBLIB = mb; if (ff) FFLIB = ff; }, extractAudio, extractMediaAudio, copyTrack, pasteTrack, duplicateTrack, insertTrackLayer, pasteAt, copySel, pasteRepeat, openPasteRepeat, uploadFonts, removeFont, UFONTS, openFontPicker, fontSig, sfntName, saveProject, openProject };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
