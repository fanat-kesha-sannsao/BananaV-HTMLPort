/*!
 * text_studio.js -- BananaV "Text Studio" media generator (v1.0)
 * Animated text generator: 50+ animations, 20+ fonts, custom font import
 * (.ttf / .otf / .woff / .woff2), border, shadow, skew, rotate, deform,
 * letter spacing and free positioning -- Sony Vegas Media Generators style.
 *
 * Exposes window.BananaTextStudio = { FONTS, ANIMS, animNames(), draw(g, p, t, W, H, clipLen), importFont(file) }
 */
(function (g) {
  'use strict';

  /* ---------------------------------------------------------- fonts -- */
  const FONTS = [
    'Arial', 'Arial Black', 'Helvetica', 'Verdana', 'Tahoma', 'Trebuchet MS',
    'Segoe UI', 'Impact', 'Comic Sans MS', 'Times New Roman', 'Georgia',
    'Garamond', 'Palatino Linotype', 'Book Antiqua', 'Bookman Old Style',
    'Courier New', 'Consolas', 'Lucida Console', 'Lucida Sans Unicode',
    'Franklin Gothic Medium', 'Century Gothic', 'Copperplate Gothic Bold'
  ];

  async function importFont(file) {
    const buf = await file.arrayBuffer();
    const fam = 'TS Import ' + file.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim();
    const ff = new FontFace(fam, buf);
    await ff.load();
    document.fonts.add(ff);
    if (FONTS.indexOf(fam) < 0) FONTS.push(fam);
    return fam;
  }

  /* ------------------------------------------------------- helpers -- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const frac = v => v - Math.floor(v);
  const rnd = i => frac(Math.sin((i + 1) * 127.1) * 43758.5453);
  const outCubic = u => 1 - Math.pow(1 - u, 3);
  const outBack = u => { const c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  const outBounce = u => {
    const n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u -= 1.5 / d) * u + .75;
    if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + .9375;
    return n * (u -= 2.625 / d) * u + .984375;
  };
  const outElastic = u => u === 0 || u === 1 ? u : Math.pow(2, -10 * u) * Math.sin((u * 10 - .75) * 2.0944) + 1;

  /* ------------------------------------------------------ animations --
   Each anim f(u, t, dur) -> state { a, dx, dy, s, rot, blur, ls, ch, clip,
   rainbow, glitch }. Entrance anims get u = 0..1 progress; loop anims get
   u = phase and raw t. */
  const A = (name, f, loop) => ({ name, f, loop });
  const E = [];
  // entrances
  E.push(A('Fade', u => ({ a: u })));
  E.push(A('Fade + Rise', u => ({ a: u, dy: (1 - outCubic(u)) * .18 })));
  E.push(A('Fade + Fall', u => ({ a: u, dy: -(1 - outCubic(u)) * .18 })));
  E.push(A('Slide Up', u => ({ dy: (1 - outCubic(u)) * .5 })));
  E.push(A('Slide Down', u => ({ dy: -(1 - outCubic(u)) * .5 })));
  E.push(A('Slide Left', u => ({ dx: (1 - outCubic(u)) * .8 })));
  E.push(A('Slide Right', u => ({ dx: -(1 - outCubic(u)) * .8 })));
  E.push(A('Slide Up Far', u => ({ a: Math.min(1, u * 1.5), dy: (1 - outCubic(u)) * 1.2 })));
  E.push(A('Slide Down Far', u => ({ a: Math.min(1, u * 1.5), dy: -(1 - outCubic(u)) * 1.2 })));
  E.push(A('Zoom In', u => ({ a: u, s: .2 + .8 * outCubic(u) })));
  E.push(A('Zoom Out', u => ({ a: u, s: 3 - 2 * outCubic(u) })));
  E.push(A('Zoom + Rotate', u => ({ a: u, s: .1 + .9 * outCubic(u), rot: (1 - u) * 180 })));
  E.push(A('Pop (Overshoot)', u => ({ a: Math.min(1, u * 3), s: .3 + .7 * outBack(u) })));
  E.push(A('Bounce Drop', u => ({ dy: -(1 - outBounce(u)) * .6 })));
  E.push(A('Elastic In', u => ({ a: Math.min(1, u * 2.5), s: .2 + .8 * outElastic(u) })));
  E.push(A('Flip X', u => ({ a: Math.min(1, u * 2), skx: (1 - outCubic(u)) * 75 })));
  E.push(A('Flip Y', u => ({ a: Math.min(1, u * 2), sky: (1 - outCubic(u)) * 75 })));
  E.push(A('Spin CW', u => ({ a: Math.min(1, u * 2), rot: (1 - outCubic(u)) * 360 })));
  E.push(A('Spin CCW', u => ({ a: Math.min(1, u * 2), rot: -(1 - outCubic(u)) * 360 })));
  E.push(A('Wobble Rotate', u => ({ a: u, rot: Math.sin((1 - u) * 12) * 25 * (1 - u) })));
  E.push(A('Typewriter', u => ({ ch: { type: 'type', u: outCubic(u) } })));
  E.push(A('Wipe Right', u => ({ clip: { dir: 0, u } })));
  E.push(A('Wipe Left', u => ({ clip: { dir: 1, u } })));
  E.push(A('Wipe Up', u => ({ clip: { dir: 2, u } })));
  E.push(A('Wipe Down', u => ({ clip: { dir: 3, u } })));
  E.push(A('Blur In', u => ({ a: u, blur: (1 - outCubic(u)) * 40 })));
  E.push(A('Blur + Zoom', u => ({ a: u, blur: (1 - outCubic(u)) * 30, s: 1.6 - .6 * outCubic(u) })));
  E.push(A('Tracking In', u => ({ a: Math.min(1, u * 1.6), ls: (1 - outCubic(u)) * 220 })));
  E.push(A('Tracking Out', u => ({ a: Math.min(1, u * 1.6), ls: -(1 - outCubic(u)) * 90 })));
  E.push(A('Scatter Chars', u => ({ ch: { type: 'scatter', u: outCubic(u) } })));
  E.push(A('Drop Chars', u => ({ ch: { type: 'drop', u: outBounce(u) } })));
  E.push(A('Rise Chars', u => ({ ch: { type: 'rise', u: outCubic(u) } })));
  E.push(A('Stretch In', u => ({ a: Math.min(1, u * 2), ch: { type: 'stretch', u: outCubic(u) } })));
  E.push(A('Squeeze In', u => ({ a: Math.min(1, u * 2), ch: { type: 'squeeze', u: outCubic(u) } })));
  E.push(A('Glitch In', u => ({ a: Math.min(1, u * 2.5), glitch: 1 - u, dx: rnd(Math.floor(u * 30)) * .04 - .02 })));
  E.push(A('Roll Up (Credits)', u => ({ a: u, dy: (1 - outCubic(u)) * .35, rot: (1 - outCubic(u)) * 8 })));
  E.push(A('Pendulum', u => ({ a: u, rot: Math.sin((1 - u) * 9) * 18 * (1 - u) })));
  E.push(A('Skew Slide In', u => ({ a: u, skx: (1 - outCubic(u)) * -40, dx: (1 - outCubic(u)) * .4 })));
  E.push(A('Shadow Grow', u => ({ a: u, s: .6 + .4 * outCubic(u) })));
  E.push(A('Outline Flash', u => ({ a: u })));
  // loops
  E.push(A('Pulse', (u, t) => ({ s: 1 + .12 * Math.sin(t * 5) }), true));
  E.push(A('Heartbeat', (u, t) => { const ph = t % 1; const b = ph < .12 ? 1 + .2 * Math.sin(ph / .12 * 3.14) : ph < .3 ? 1 + .14 * Math.sin((ph - .18) / .12 * 3.14) : 1; return { s: b }; }, true));
  E.push(A('Shake', (u, t) => ({ dx: (rnd(Math.floor(t * 30)) - .5) * .03, dy: (rnd(Math.floor(t * 30) + 99) - .5) * .03, rot: (rnd(Math.floor(t * 30) + 7) - .5) * 4 }), true));
  E.push(A('Wave Chars', (u, t) => ({ ch: { type: 'wave', t: t } }), true));
  E.push(A('Jelly', (u, t) => ({ skx: Math.sin(t * 6) * 12, s: 1 + .05 * Math.sin(t * 6 + 1) }), true));
  E.push(A('Swing', (u, t) => ({ rot: Math.sin(t * 2.2) * 10 }), true));
  E.push(A('Neon Flicker', (u, t) => { const r = rnd(Math.floor(t * 18)); return { a: r > .88 ? .25 : 1 }; }, true));
  E.push(A('Rainbow Chars', (u, t) => ({ rainbow: t * 90 }), true));
  E.push(A('Marquee Left', (u, t, d) => ({ dx: -frac(t / (d * 4)) * 1.6 }), true));
  E.push(A('Marquee Right', (u, t, d) => ({ dx: frac(t / (d * 4)) * 1.6 - .6 }), true));
  E.push(A('Bounce Loop', (u, t) => ({ dy: -Math.abs(Math.sin(t * 3.5)) * .08 }), true));
  E.push(A('Float', (u, t) => ({ dy: Math.sin(t * 1.4) * .03, rot: Math.sin(t * .9) * 2 }), true));
  E.push(A('Glitch Loop', (u, t) => { const r = rnd(Math.floor(t * 14)); return { glitch: r > .7 ? .6 : 0, dx: (rnd(Math.floor(t * 14) + 3) - .5) * .05 }; }, true));
  E.push(A('Spin Slow', (u, t) => ({ rot: t * 40 }), true));
  E.push(A('Wobble', (u, t) => ({ rot: Math.sin(t * 4) * 5, s: 1 + .04 * Math.cos(t * 4) }), true));
  E.push(A('Breathe', (u, t) => ({ s: 1 + .07 * Math.sin(t * 2) }), true));
  E.push(A('Flash', (u, t) => { const ph = (t * 2) % 1; return { a: ph < .5 ? 1 : .3 }; }, true));
  E.push(A('Tilt Loop', (u, t) => ({ rot: Math.sin(t * 1.6) * 6, skx: Math.sin(t * 1.6) * 8 }), true));
  E.push(A('Sway Skew', (u, t) => ({ skx: Math.sin(t * 2.4) * 16 }), true));
  E.push(A('Pop Chars', (u, t) => ({ ch: { type: 'pop', t: t } }), true));
  E.push(A('Wave Fade', (u, t) => ({ ch: { type: 'wavefade', t: t } }), true));
  E.push(A('Bob', (u, t) => ({ dy: Math.sin(t * 5) * .02 }), true));
  E.push(A('Seesaw', (u, t) => ({ rot: Math.sin(t * 3) * 12, dy: Math.abs(Math.sin(t * 3)) * -.02 }), true));
  // extra entrances
  E.push(A('Spiral In', u => ({ ch: { type: 'spiral', u: outCubic(u) } })));
  E.push(A('Flip Chars 3D', u => ({ ch: { type: 'flip3d', u: outCubic(u) } })));
  E.push(A('Matrix Decode', u => ({ ch: { type: 'decode', u } })));
  E.push(A('Curtain Reveal', u => ({ clip: { dir: 4, u: outCubic(u) } })));
  E.push(A('Kinetic Slam', u => ({ a: Math.min(1, u * 4), s: 2.8 - 1.8 * outCubic(u), dx: u > .72 && u < .95 ? (rnd(Math.floor(u * 80)) - .5) * .03 : 0, dy: u > .72 && u < .95 ? (rnd(Math.floor(u * 80) + 19) - .5) * .03 : 0 })));
  E.push(A('Elastic Bounce Chars', u => ({ ch: { type: 'elastic', u } })));
  // extra loops
  E.push(A('Chromatic Pulse', (u, t) => ({ glitch: .35 + .35 * Math.sin(t * 4), s: 1 + .05 * Math.sin(t * 4) }), true));
  E.push(A('Typewriter Loop', (u, t, d) => { const cy = (t / Math.max(.4, d * 2)) % 1; const tu = cy < .55 ? outCubic(cy / .55) : cy < .8 ? 1 : 1 - (cy - .8) / .2; return { ch: { type: 'type', u: clamp(tu, 0, 1) } }; }, true));
  E.push(A('Orbit Chars', (u, t) => ({ ch: { type: 'orbit', t } }), true));
  E.push(A('Neon Rainbow', (u, t) => { const r = rnd(Math.floor(t * 16)); return { rainbow: t * 180, a: r > .9 ? .45 : 1 }; }, true));

  const ANIMS = E;
  const animNames = () => ANIMS.map(a => a.name);

  /* ------------------------------------------------------------- draw -- */
  function base() { return { a: 1, dx: 0, dy: 0, s: 1, rot: 0, blur: 0, ls: 0, ch: null, clip: null, rainbow: -1, glitch: 0, skx: 0, sky: 0 }; }
  function merge(a, b) {
    return {
      a: Math.min(a.a, b.a), dx: a.dx + b.dx, dy: a.dy + b.dy, s: a.s * b.s,
      rot: a.rot + b.rot, blur: Math.max(a.blur, b.blur), ls: a.ls + b.ls,
      ch: a.ch || b.ch, clip: a.clip || b.clip,
      rainbow: a.rainbow >= 0 ? a.rainbow : b.rainbow, glitch: Math.max(a.glitch, b.glitch),
      skx: (a.skx || 0) + (b.skx || 0), sky: (a.sky || 0) + (b.sky || 0)
    };
  }

  function draw(g, p, t, W, H, clipLen) {
    t = Math.max(0, t || 0);
    const sc = H / 720;
    const fontPx = Math.max(1, p.size) * 10 * sc;
    const fam = typeof p.font === 'string' ? p.font : (FONTS[p.font | 0] || 'Arial'); // string = an uploaded font (BananaV Fonts)
    g.font = (p.italic ? 'italic ' : '') + ((p.weight | 0) ? '700 ' : '400 ') + fontPx + 'px "' + fam + '", sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1; g.filter = 'none';

    const txt = String(p.text == null ? '' : p.text);
    if (!txt.trim()) return;
    const chars = Array.from(txt);
    const lsp = (p.ls || 0) * sc;
    const widths = chars.map(c => g.measureText(c).width);
    const tw = widths.reduce((s, w) => s + w, 0) + lsp * Math.max(0, chars.length - 1);
    const n = chars.length;

    // animation state
    const dur = Math.max(.05, +p.animDur || 1);
    const an = ANIMS[p.animIn | 0] || ANIMS[0];
    let st;
    if (an.loop) st = an.f((t / dur) % 1, t, dur);
    else {
      st = an.f(clamp(t / dur, 0, 1), t);
      const oi = p.animOut | 0;
      const oan = oi > 0 ? ANIMS[oi - 1] : null;
      if (clipLen != null && oan && !oan.loop) {
        const uo = clamp((clipLen - t) / dur, 0, 1);
        if (uo < 1) st = merge(st, oan.f(uo, t));
      }
    }
    st = Object.assign(base(), st);

    g.save();
    g.globalAlpha = clamp(st.a, 0, 1);
    if (st.blur > .4) g.filter = 'blur(' + (st.blur * sc) + 'px)';
    g.translate(W * (p.posX / 100) + st.dx * H, H * (p.posY / 100) + st.dy * H);
    const rad = Math.PI / 180;
    g.rotate((p.rot + st.rot) * rad);
    const kx = Math.tan((p.skX + st.skx) * rad), ky = Math.tan((p.skY + st.sky) * rad);
    if (kx || ky) g.transform(1, ky, kx, 1, 0, 0);
    g.scale(st.s, st.s);

    // wipe clip
    if (st.clip) {
      const c = st.clip, bw = tw + fontPx, bh = fontPx * 1.6;
      let x0 = -bw / 2, y0 = -fontPx * .9, ww = bw * c.u, wh = bh;
      if (c.dir === 1) { x0 = bw / 2 - ww; }
      else if (c.dir === 2) { ww = bw; wh = bh * c.u; }
      else if (c.dir === 3) { ww = bw; wh = bh; y0 = fontPx * .7 - wh; }
      else if (c.dir === 4) { ww = bw * c.u; x0 = -ww / 2; }
      g.beginPath(); g.rect(x0, y0, Math.max(0, ww), Math.max(0, wh)); g.clip();
    }

    const strokeW = (p.borderW || 0) * sc;
    const doStroke = strokeW > 0;
    const extraLS = st.ls * sc;
    const passes = st.glitch > .02
      ? [[st.glitch * 6 * sc, '#ff2040', .5], [-st.glitch * 6 * sc, '#20c0ff', .5], [0, null, 1]]
      : [[0, null, 1]];

    for (const pi of passes) {
      const baseAlpha = clamp(st.a, 0, 1);
      for (let i = 0; i < n; i++) {
        g.globalAlpha = baseAlpha;
        let ch = chars[i];
        if (st.ch && st.ch.type === 'decode' && ch !== ' ') {
          const lockAt = (i + 1) / Math.max(1, n);
          if (st.ch.u < lockAt) {
            const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*';
            ch = glyphs[Math.floor(rnd(i * 13 + Math.floor(st.ch.u * 24)) * glyphs.length)];
          }
        }
        let ui = st.ch ? (st.ch.u != null ? clamp(st.ch.u * 1.5 - (i / Math.max(1, n)) * .5, 0, 1) : 1) : 1;
        if (st.ch && st.ch.type === 'type') {
          if (i > Math.floor(st.ch.u * n)) continue;
        }
        let x = -tw / 2 + widths.slice(0, i).reduce((s, w) => s + w, 0) + i * lsp + extraLS;
        let y = 0, rot = 0, sx = 1, sy = 1, cdx = 0, cdy = 0;
        const r = rnd(i);
        if (st.ch) {
          if (st.ch.type === 'scatter') { cdx = (r - .5) * H * 1.1 * (1 - ui); cdy = (rnd(i + 31) - .5) * H * .8 * (1 - ui); rot = (r - .5) * 180 * (1 - ui); sx = sy = .4 + .6 * ui; g.globalAlpha = clamp(st.a * ui, 0, 1); }
          else if (st.ch.type === 'drop') { cdy = -(1 - ui) * H * .7; g.globalAlpha = clamp(st.a * Math.min(1, ui * 3), 0, 1); }
          else if (st.ch.type === 'rise') { cdy = (1 - ui) * H * .5; g.globalAlpha = clamp(st.a * ui, 0, 1); }
          else if (st.ch.type === 'wave') { cdy = Math.sin(st.ch.t * 4 + i * .55) * fontPx * .16; }
          else if (st.ch.type === 'pop') { const k = 1 + .18 * Math.sin(st.ch.t * 5 + i * .55); sx = k; sy = k; }
          else if (st.ch.type === 'wavefade') { cdy = Math.sin(st.ch.t * 3 + i * .5) * fontPx * .12; g.globalAlpha = clamp(st.a * (.65 + .35 * Math.sin(st.ch.t * 3 + i * .5 + 1.2)), 0, 1); }
          else if (st.ch.type === 'stretch') { sx = .2 + .8 * ui + .2 * (x / (tw || 1)); }
          else if (st.ch.type === 'squeeze') { sx = Math.max(.05, .2 + .8 * ui - .25 * Math.abs(x) / (tw || 1) * ui); }
          else if (st.ch.type === 'spiral') { const ang = (1 - ui) * 6.2832 + i * .4, radS = (1 - ui) * H * .35; cdx = Math.cos(ang) * radS; cdy = Math.sin(ang) * radS; rot = (1 - ui) * 360; sx = sy = .3 + .7 * ui; g.globalAlpha = clamp(st.a * ui, 0, 1); }
          else if (st.ch.type === 'flip3d') { sx = Math.max(.02, Math.abs(Math.cos((1 - ui) * Math.PI * .5))); g.globalAlpha = clamp(st.a * Math.min(1, ui * 2), 0, 1); }
          else if (st.ch.type === 'elastic') { const eu = outElastic(ui); cdy = -(1 - eu) * H * .25; sx = sy = .4 + .6 * eu; g.globalAlpha = clamp(st.a * Math.min(1, ui * 2.5), 0, 1); }
          else if (st.ch.type === 'orbit') { const ph = st.ch.t * 3.5 + i * .6; cdx = Math.cos(ph) * fontPx * .14; cdy = Math.sin(ph) * fontPx * .14; }
        }
        // deform
        const df = p.deform | 0, tt = t, cxr = x / (tw || 1);
        if (df === 1) { cdy += Math.sin(x * .02 + tt * 3) * fontPx * .14; rot += Math.cos(x * .02 + tt * 3) * 6; }
        else if (df === 2) { const a2 = cxr * .7; rot += a2 * 57.3; cdy -= (1 - Math.cos(a2)) * (tw * .7); }
        else if (df === 3) { const a2 = cxr * .7; rot -= a2 * 57.3; cdy += (1 - Math.cos(a2)) * (tw * .7); }
        else if (df === 4) { const a2 = cxr * 6.2832 - 3.1416; cdy = -Math.cos(a2) * tw * .12 + tw * .12; rot = -a2 * 28; }
        else if (df === 5) { sx *= Math.max(.05, 1 - .35 * Math.abs(cxr)); }
        else if (df === 6) { sx *= 1 + .5 * Math.abs(cxr); }
        else if (df === 7) { cdy += Math.sin(x * .012 + tt * 2.2) * fontPx * .22; rot += Math.cos(x * .012 + tt * 2.2) * 10; }
        else if (df === 8) { cdy += cxr * fontPx * .5; rot += cxr * 12; }

        g.save();
        g.translate(x + cdx + pi[0], y + cdy);
        g.rotate(rot * rad);
        g.scale(sx, sy);
        if (doStroke) {
          g.shadowColor = 'transparent';
          g.lineJoin = 'round'; g.miterLimit = 2;
          g.lineWidth = strokeW * 2; g.strokeStyle = p.borderColor || '#000';
          g.strokeText(ch, 0, 0);
        }
        g.shadowColor = (p.shBlur || p.shX || p.shY) ? (p.shColor || '#000') : 'transparent';
        g.shadowBlur = (p.shBlur || 0) * sc;
        g.shadowOffsetX = (p.shX || 0) * sc;
        g.shadowOffsetY = (p.shY || 0) * sc;
        if (st.rainbow >= 0) g.fillStyle = 'hsl(' + ((st.rainbow + i * 24) % 360) + ',95%,60%)';
        else if (pi[1]) g.fillStyle = pi[1];
        else g.fillStyle = p.color || '#fff';
        g.globalAlpha = clamp(g.globalAlpha * pi[2], 0, 1);
        g.fillText(ch, 0, 0);
        g.restore();
      }
      if (st.ch && st.ch.type === 'type' && st.ch.u * n < n && st.ch.u * n > 0) {
        const i = Math.floor(st.ch.u * n);
        const x = -tw / 2 + widths.slice(0, i).reduce((s, w) => s + w, 0) + i * lsp + extraLS;
        g.fillStyle = p.color || '#fff';
        g.fillRect(x + lsp * .5, -fontPx * .75, Math.max(1.5, fontPx * .06), fontPx);
      }
      if (st.glitch <= .02) break;
    }
    g.restore();
    g.filter = 'none'; g.globalAlpha = 1; g.shadowColor = 'transparent';
  }

  g.BananaTextStudio = { FONTS, ANIMS, animNames, draw, importFont };
})(window);
