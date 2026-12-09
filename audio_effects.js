/*!
 * audio_effects.js — BananaV audio effects rack (v2.0)
 * ---------------------------------------------------------------
 * 100 stackable Web Audio effects (incl. 4 vocoders and Glitch) in alphabetical order, each with live
 * parameters. Works for real-time playback (AudioContext) and for
 * rendering (OfflineAudioContext). Dynamics effects that need per-sample
 * DSP run in an AudioWorklet created from a Blob (Chrome + Firefox), with
 * safe fallbacks when worklets are unavailable.
 *
 *  window.BananaAudioFX = { list, byId, create(ctx, def, params), defaults(id), ensureWorklet(ctx) }
 */
(function (g) {
  'use strict';

  var P = function (key, label, min, max, step, def, unit) { return { type: 'range', key: key, label: label, min: min, max: max, step: step, def: def, unit: unit || '' }; };
  var SEL = function (key, label, options, def) { return { type: 'select', key: key, label: label, options: options, def: def || 0 }; };
  var dB = function (x) { return Math.pow(10, x / 20); };
  var L = [];
  function fx(o) {
    if (o.mix !== false) o.params = o.params.concat([P('mix', 'Dry/Wet', 0, 100, 1, o.mixDef != null ? o.mixDef : 100, '%')]);
    L.push(o);
  }

  /* ---------------- node helpers ---------------- */
  function gain(ctx, v) { var n = ctx.createGain(); n.gain.value = v == null ? 1 : v; return n; }
  function bq(ctx, type, f, q, gdb) { var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; if (gdb != null) b.gain.value = gdb; return b; }
  function osc(ctx, type, f) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; }
  function delay(ctx, max, t) { var d = ctx.createDelay(max || 2); d.delayTime.value = t || 0; return d; }
  function curve(fn, n) { n = n || 4096; var c = new Float32Array(n); for (var i = 0; i < n; i++) { var x = i / (n - 1) * 2 - 1; c[i] = fn(x); } return c; }
  function shaper(ctx, fn, os) { var w = ctx.createWaveShaper(); if (fn) w.curve = curve(fn); w.oversample = os || '4x'; return w; }
  function chainN(nodes) { for (var i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes; }
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function shapeName(i) { return ['sine', 'triangle', 'square', 'sawtooth'][i | 0] || 'sine'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sv(param, v) { try { param.value = v; } catch (e) { /* ignore */ } }

  function noiseBuffer(ctx, secs, kind, seed) {
    var sr = ctx.sampleRate, len = Math.floor(sr * secs), b = ctx.createBuffer(2, len, sr), r = rng(seed || 3);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c), b0 = 0, b1 = 0, b2 = 0, last = 0, env = 0, amp = 0;
      for (var i = 0; i < len; i++) {
        var w = r() * 2 - 1;
        if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
        else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else if (kind === 'crackle') {
          if (r() < 0.00035) { amp = (r() * 0.9 + 0.1) * (r() < 0.5 ? -1 : 1); env = 1; }
          d[i] = amp * env * (r() * 0.6 + 0.4); env *= 0.82;
        }
        else d[i] = w;
      }
    }
    return b;
  }
  function loopSrc(ctx, buf) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; }

  var irCache = new WeakMap();
  function makeIR(ctx, type, secs, damp) {
    var cache = irCache.get(ctx); if (!cache) { cache = {}; irCache.set(ctx, cache); }
    var key = type + '|' + secs.toFixed(2) + '|' + Math.round(damp);
    if (cache[key]) return cache[key];
    var sr = ctx.sampleRate, len = Math.max(64, Math.floor(sr * secs)), buf = ctx.createBuffer(2, len, sr);
    var r = rng(1234 + len);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), lp = 0;
      for (var i = 0; i < len; i++) {
        var t = i / len, env;
        switch (type) {
          case 'gated': env = t < 0.8 ? 1 - t * 0.3 : Math.max(0, (1 - t) / 0.2) * 0.76; break;
          case 'plate': env = Math.pow(1 - t, 2.2); break;
          case 'room': env = Math.pow(1 - t, 3.6); break;
          case 'cathedral': env = Math.pow(1 - t, 1.5); break;
          default: env = Math.pow(1 - t, 2.6);
        }
        var fc = type === 'plate' ? damp * (1 - 0.5 * t) + 600 : damp * (1 - 0.85 * t) + 150;
        var a = Math.exp(-2 * Math.PI * fc / sr);
        var n = r() * 2 - 1;
        lp = lp * a + n * (1 - a);
        d[i] = (type === 'plate' ? n * 0.3 + lp * 0.7 : lp * 2.2) * env;
      }
      if (type === 'room' || type === 'hall' || type === 'reverse') {
        for (var k = 0; k < 10; k++) { var pos = Math.floor((0.003 + r() * 0.06) * sr); if (pos < len) d[pos] += (r() * 2 - 1) * 0.5 * (1 - k / 10); }
      }
      if (type === 'reverse') Array.prototype.reverse.call(d);
    }
    cache[key] = buf;
    return buf;
  }

  /* ---------------- AudioWorklet (dynamics / lo-fi DSP) ---------------- */
  var WORKLET_SRC = [
    'function clamp(v,a,b){ return v<a?a:v>b?b:v; }',
    'class BVDsp extends AudioWorkletProcessor {',
    '  constructor(o){ super(); var po=(o&&o.processorOptions)||{}; this.kind=po.kind||"pass"; this.p=Object.assign({},po.params||{}); this.port.onmessage=(e)=>{ Object.assign(this.p,e.data); }; this.s=[this.ns(),this.ns()]; }',
    '  ns(){ return {env:0,g:1,holdT:0,cnt:0,ph:1e9,held:0,fast:0,slow:0,ic1:0,ic2:0}; }',
    '  process(inputs,outputs){ var inp=inputs[0], out=outputs[0]; if(!inp||!inp.length){ for(var k=0;k<out.length;k++) out[k].fill(0); return true; }',
    '    if(this.kind==="vocoder"||this.kind==="glitch"||this.kind==="bufferoverride"||this.kind==="octaver12b"||this.kind==="cannabisvocoder"||this.kind==="robovoice"||this.kind==="ilflangus"||this.kind==="cowdelay"||this.kind==="cmtbitcrusher"||this.kind==="cesium"||this.kind==="puppysnuggles"){ this[this.kind](inp,out); return true; }',
    '    for(var c=0;c<out.length;c++){ var x=inp[c]||inp[0], y=out[c], s=this.s[c]||(this.s[c]=this.ns()); var f=this[this.kind]; if(f) f.call(this,x,y,s); else y.set(x); } return true; }',
    '  bitcrush(x,y,s){ var bits=Math.max(1,this.p.bits||8), down=Math.max(1,Math.round(this.p.down||1)), q=Math.pow(2,bits-1); for(var i=0;i<x.length;i++){ if(s.cnt<=0){ s.held=Math.round(x[i]*q)/q; s.cnt=down; } s.cnt--; y[i]=s.held; } }',
    '  srr(x,y,s){ var step=Math.max(1,sampleRate/Math.max(50,this.p.rate||8000)); for(var i=0;i<x.length;i++){ s.ph+=1; if(s.ph>=step){ s.ph=s.ph>1e8?0:s.ph-step; s.held=x[i]; } y[i]=s.held; } }',
    '  gate(x,y,s){ var p=this.p, thr=Math.pow(10,(p.threshold||-40)/20), att=Math.exp(-1/(sampleRate*Math.max(0.05,p.attack||1)/1000)), rel=Math.exp(-1/(sampleRate*Math.max(1,p.release||100)/1000)), hold=(p.hold||20)/1000*sampleRate, fl=Math.pow(10,(p.range==null?-80:p.range)/20);',
    '    for(var i=0;i<x.length;i++){ var a=Math.abs(x[i]); s.env=a>s.env?a:s.env*0.9993; var thc=thr*Math.pow(10,-(p.hyst||0)/20); if(!s.op&&s.env>thr) s.op=true; else if(s.op&&s.env<thc) s.op=false; var open=s.op; if(open) s.holdT=hold; else s.holdT--; var tg=(open||s.holdT>0)?1:fl; s.g = tg>s.g ? tg+(s.g-tg)*att : tg+(s.g-tg)*rel; y[i]=x[i]*s.g; } }',
    '  transient(x,y,s){ var at=(this.p.attack||0)/100, su=(this.p.sustain||0)/100, cf=Math.exp(-1/(sampleRate*0.001)), rf=Math.exp(-1/(sampleRate*0.03)), cs=Math.exp(-1/(sampleRate*0.03)), rs=Math.exp(-1/(sampleRate*0.25));',
    '    for(var i=0;i<x.length;i++){ var a=Math.abs(x[i]); s.fast = a>s.fast ? a+(s.fast-a)*cf : a+(s.fast-a)*rf; s.slow = a>s.slow ? a+(s.slow-a)*cs : a+(s.slow-a)*rs; var d=(s.fast-s.slow)/(s.slow+1e-4); var gg=1+(d>0? at*Math.min(d,3) : su*Math.min(-d,1)*1.5); gg=Math.max(0,Math.min(gg,6)); y[i]=x[i]*gg; } }',
    '  autowah(x,y,s){ var p=this.p, sens=p.sens==null?5:p.sens, base=p.base||300, range=p.range||2500, k=1/Math.max(0.3,p.q||4), lpMode=(p.mode||0)>0.5;',
    '    for(var i=0;i<x.length;i++){ var a=Math.abs(x[i])*sens; s.env = a>s.env ? s.env+(a-s.env)*0.01 : s.env+(a-s.env)*0.0006; var fc=Math.min(base+range*Math.min(s.env,1), sampleRate*0.45); var gg=Math.tan(Math.PI*fc/sampleRate); var a1=1/(1+gg*(gg+k)), a2=gg*a1, a3=gg*a2; var v3=x[i]-s.ic2; var v1=a1*s.ic1+a2*v3; var v2=s.ic2+a2*s.ic1+a3*v3; s.ic1=2*v1-s.ic1; s.ic2=2*v2-s.ic2; y[i]= lpMode ? v2 : v1*k*2.0; } }',
    "  declick(x,y,s){ var sens=this.p.sens==null?50:this.p.sens, thr=30-sens*0.27; if(s.p1==null){s.p1=0;s.p2=0;s.ev=1e-3;}",
    "    for(var i=0;i<x.length;i++){ var c=x[i], p1=s.p1, p2=s.p2; var mid=(p2+c)*0.5, d=Math.abs(p1-mid), spike=d>thr*(s.ev+1e-4)&&Math.abs(c-p2)<d*0.6&&(p1-p2)*(p1-c)>0; y[i]= spike ? mid : p1; if(!spike) s.ev=s.ev*0.998+Math.abs(p1-p2)*0.002; s.p2=p1; s.p1=c; } }",
    "  declip(x,y,s){ var t=Math.pow(10,(this.p.thr==null?-0.3:this.p.thr)/20)*0.999, g=Math.pow(10,(this.p.out==null?-6:this.p.out)/20); if(s.o1==null){s.o1=0;s.o2=0;}",
    "    for(var i=0;i<x.length;i++){ var v=x[i]; if(Math.abs(v)>=t){ var est=s.o1+(s.o1-s.o2)*0.9; if(v>0) v=Math.max(v,Math.min(est,2)); else v=Math.min(v,Math.max(est,-2)); } s.o2=s.o1; s.o1=v; y[i]=v*g; } }",
    "  shimmer(x,y,s){ var W=Math.max(64,Math.round(sampleRate*0.08)); if(!s.shbuf||s.shbuf.length!==W*2){ s.shbuf=new Float32Array(W*2); s.shw=0; s.shp=0; } var B=s.shbuf,N=B.length,ph=s.shp; function rd(delay){ var pos=s.shw-delay; while(pos<0) pos+=N; var ix=Math.floor(pos), fr=pos-ix, a=B[ix%N], b=B[(ix+1)%N]; return a+(b-a)*fr; } for(var i=0;i<x.length;i++){ B[s.shw]=x[i]; var p1=ph,p2=(ph+0.5)%1,d1=2+(1-p1)*(W-4),d2=2+(1-p2)*(W-4),w1=Math.pow(Math.sin(Math.PI*p1),2),w2=Math.pow(Math.sin(Math.PI*p2),2); y[i]=rd(d1)*w1+rd(d2)*w2; s.shw=(s.shw+1)%N; ph+=1/W; if(ph>=1) ph-=1; } s.shp=ph; }",
    "  dither(x,y,s){ var b=Math.max(4,this.p.bits||16), q=Math.pow(2,b-1), sh=this.p.shape|0; if(s.pn==null) s.pn=0;",
    "    for(var i=0;i<x.length;i++){ var n=0; if(sh>0){ n=(Math.random()-Math.random())/q; if(sh===2){ var t=n; n=n-s.pn; s.pn=t; } } y[i]=Math.round((x[i]+n)*q)/q; } }",
    "  gapper(x,y,s){ var p=this.p, per=Math.max(2,(p.interval||250)*sampleRate/1000), gl=Math.min(per-1,(p.gap||60)*sampleRate/1000), fd=sampleRate*0.002, snip=(p.mode|0)===1;",
    "    if(!s.buf){ s.buf=new Float32Array(sampleRate*3); s.w=0; s.ph=0; }",
    "    for(var i=0;i<x.length;i++){ var v=x[i]; s.buf[s.w]=v; var out=v;",
    "      if(s.ph<gl){ var e=Math.min(1,s.ph/fd,(gl-s.ph)/fd); if(snip){ var r=s.w-Math.round(gl); if(r<0) r+=s.buf.length; out=v*(1-e)+s.buf[r]*e; } else out=v*(1-e); }",
    "      y[i]=out; s.w=(s.w+1)%s.buf.length; s.ph+=1; if(s.ph>=per) s.ph-=per; } }",
    "  dyn(x,y,s){ var p=this.p, at=Math.exp(-1/(sampleRate*Math.max(0.05,p.attack||5)/1000)), rl=Math.exp(-1/(sampleRate*Math.max(1,p.release||120)/1000)), thr=p.threshold==null?-18:p.threshold, ra=Math.max(1,p.ratio||3), et=p.ethreshold==null?-60:p.ethreshold, er=Math.max(1,p.eratio||1), mk=p.makeup||0; if(s.lv==null) s.lv=-120;",
    "    for(var i=0;i<x.length;i++){ var L=20*Math.log10(Math.abs(x[i])+1e-9); s.lv = L>s.lv ? L+(s.lv-L)*at : L+(s.lv-L)*rl; var lv=s.lv, gdb=0; if(lv>thr) gdb=(thr+(lv-thr)/ra)-lv; else if(lv<et) gdb=Math.max(-90,(et+(lv-et)*er)-lv); y[i]=x[i]*Math.pow(10,(gdb+mk)/20); } }",
    "  pitch(x,y,s){ var p=this.p, r=Math.pow(2,((p.semis||0)+(p.cents||0)/100)/12), W=Math.max(64,Math.round((p.window||60)*sampleRate/1000));",
    "    if(!s.pb||s.pb.length<W+8){ s.pb=new Float32Array(W*2+16); s.pw=0; s.d=0; }",
    "    var B=s.pb, N=B.length;",
    "    for(var i=0;i<x.length;i++){ B[s.pw]=x[i]; var acc=0;",
    "      for(var k=0;k<2;k++){ var d=s.d+k*W*0.5; d=d-Math.floor(d/W)*W; var w=Math.sin(Math.PI*d/W); w*=w; var pos=s.pw-d-1; while(pos<0) pos+=N; var ip=Math.floor(pos), fr=pos-ip, a=B[ip%N], b=B[(ip+1)%N]; acc+=(a+(b-a)*fr)*w; }",
    "      y[i]=acc; s.pw=(s.pw+1)%N; s.d+=1-r; if(s.d>=W) s.d-=W; else if(s.d<0) s.d+=W; } }",
    "  revchunk(x,y,s){ if((this.p.mode|0)===0){ y.set(x); return; } var N=Math.max(64,Math.round((this.p.chunk||250)*sampleRate/1000)), xf=Math.max(1,Math.round(N*(this.p.xfade==null?10:this.p.xfade)/100));",
    "    if(!s.rb||s.rN!==N){ s.rb=[new Float32Array(N),new Float32Array(N)]; s.rN=N; s.ri=0; s.rp=0; }",
    "    for(var i=0;i<x.length;i++){ var rec=s.rb[s.ri], play=s.rb[1-s.ri]; rec[s.rp]=x[i]; var e=Math.min(1,(s.rp+1)/xf,(N-s.rp)/xf); y[i]=play[N-1-s.rp]*e; s.rp++; if(s.rp>=N){ s.rp=0; s.ri=1-s.ri; } } }",
    // vibg — Vegas-style Vibrato: one cycle of pitch (semitones, from the graph) → read speed r=2^(st/12), normalised so
    // its average is 1 (bounded delay, pitch swings around the original) → delay table = ∫(1−r). Cubic-interpolated reads.
    '  vibTable(g,st){ var N=2048, P=(g&&g.length?g:[[0,0],[1,0]]).map(function(q){ return [Math.min(1,Math.max(0,+q[0]||0)), Math.max(-24,Math.min(24,+q[1]||0))]; }).sort(function(a,b){ return a[0]-b[0]; });',
    '    if(P.length>1&&P[P.length-1][0]>=1-1e-6) P.pop(); var m=P.length, S=new Float64Array(N), i, q;',
    '    for(i=0;i<N;i++){ var u=i/N, a=m-1; for(q=0;q<m;q++){ if(P[q][0]<=u) a=q; } var b=(a+1)%m, xa=P[a][0], xb=P[b][0]+(b<=a?1:0), uu=u<xa?u+1:u, w=xb>xa?(uu-xa)/(xb-xa):0;',
    '      if(st===1) S[i]=P[a][1]; else { var ym=P[(a-1+m)%m][1], y0=P[a][1], y1=P[b][1], y2=P[(b+1)%m][1], w2=w*w, w3=w2*w; S[i]=Math.max(-24,Math.min(24,0.5*(2*y0+(-ym+y1)*w+(2*ym-5*y0+4*y1-y2)*w2+(-ym+3*y0-3*y1+y2)*w3))); } }',
    // Keep the drawn semitones exact: the delay must return to its start each cycle, so the time spent sharp (r>1) and
    // flat (r<1) is re-balanced (weights a / b) instead of scaling the pitch. The cycle length is unchanged.
    '    var r=new Float64Array(N), A=0, Bn=0, Tp=0, Tm=0, mean=0; for(i=0;i<N;i++){ r[i]=Math.pow(2,S[i]/12); mean+=r[i]/N; if(r[i]>1){ A+=(r[i]-1)/N; Tp+=1/N; } else { Bn+=(1-r[i])/N; Tm+=1/N; } }',
    '    var wa=1, wb=1; if(A>1e-9&&Bn>1e-9){ wa=1/(Tp+A*Tm/Bn); wb=wa*A/Bn; } else { for(i=0;i<N;i++) r[i]/=mean; }',
    '    var M=4096, D=new Float64Array(M+1), t=0, d=0, ti=0, mn=0, mx=0;',
    '    for(i=0;i<N;i++){ var w=(r[i]>1?wa:wb)/N, sl=1-r[i], te=t+w; while(ti<M&&(ti+1)/M<=te+1e-12){ ti++; D[ti]=d+sl*(ti/M-t); } d+=sl*w; t=te; }',
    '    while(ti<M){ ti++; D[ti]=d; } for(i=0;i<=M;i++){ if(D[i]<mn) mn=D[i]; if(D[i]>mx) mx=D[i]; }',
    '    for(i=0;i<=M;i++) D[i]-=mn; return { N:M, D:D, span:mx-mn }; }',
    '  vnz(c){ var h=Math.sin(c*127.1+311.7)*43758.5453; return h-Math.floor(h); }',
    '  vibg(x,y,s){ var p=this.p, sr=sampleRate, st=p.style|0, key=st+"|"+JSON.stringify(p.graph||[]);',
    '    if(this.vkey!==key){ this.vkey=key; this.vtab=this.vibTable(p.graph,st); }',
    '    var T=this.vtab, N=T.N, D=T.D, f0=Math.max(0.05,p.rate||5), d0=0.003, tape=st===2;',
    '    var need=Math.ceil((d0+T.span/(f0*0.85)*1.6+0.02)*sr)+8; if(!s.vb||s.vb.length<need){ s.vb=new Float32Array(Math.max(need,2048)); s.vw=0; }',
    '    if(s.vph===undefined){ s.vph=0; s.vcy=0; } var B=s.vb, L=B.length;',
    '    for(var i=0;i<x.length;i++){ B[s.vw]=x[i]; var f=f0, sc=1;',
    '      if(tape){ var cy=s.vcy, u=s.vph, n1=this.vnz(cy)*(1-u)+this.vnz(cy+1)*u, n2=this.vnz(cy+77)*(1-u)+this.vnz(cy+78)*u; f=f0*(1+0.24*(n1-0.5)); sc=1+0.6*(n2-0.5); }',
    '      var pos=s.vph*N, k=pos|0, fr=pos-k, dd=D[k]+(D[k+1]-D[k])*fr, rp=s.vw-(d0+dd*sc/f)*sr; while(rp<0) rp+=L;',
    '      var j=rp|0, t=rp-j, xm1=B[(j-1+L)%L], x0=B[j%L], x1=B[(j+1)%L], x2=B[(j+2)%L], c1=0.5*(x1-xm1), c2=xm1-2.5*x0+2*x1-0.5*x2, c3=0.5*(x2-xm1)+1.5*(x0-x1);',
    '      y[i]=((c3*t+c2)*t+c1)*t+x0; s.vw=(s.vw+1)%L; s.vph+=f/sr; if(s.vph>=1){ s.vph-=1; s.vcy++; } } }',
    "  stutter(x,y,s){ var p=this.p, seg=Math.max(64,Math.round(60/Math.max(20,p.bpm||120)*4/Math.max(1,p.div||16)*sampleRate)), rep=Math.max(2,p.repeats||4), sl=Math.max(32,Math.floor(seg/rep)), prob=(p.amount==null?50:p.amount)/100;",
    "    if(!s.sb){ s.sb=new Float32Array(sampleRate*2); s.sp=0; s.on=false; s.seed=12345; }",
    "    for(var i=0;i<x.length;i++){ if(s.sp===0){ s.seed=(s.seed*1103515245+12345)&0x7fffffff; s.on=(s.seed/0x7fffffff)<prob; } var v=x[i];",
    "      if(s.sp<sl){ s.sb[s.sp]=v; y[i]=v; } else if(s.on){ var j=s.sp%sl, e=Math.min(1,j/64,(sl-j)/64); y[i]=s.sb[j]*e+v*0; } else y[i]=v;",
    "      s.sp+=1; if(s.sp>=seg) s.sp=0; } }",
    '}',
    'BVDsp.prototype.vocoder=' + vocoderProc.toString() + ';',
    'BVDsp.prototype.glitch=' + glitchProc.toString() + ';',
    'BVDsp.prototype.bufferoverride=' + bufferOverrideProc.toString() + ';',
    'BVDsp.prototype.octaver12b=' + octaver12bProc.toString() + ';',
    'BVDsp.prototype.cannabisvocoder=' + cannabisVocoderProc.toString() + ';',
    'BVDsp.prototype.robovoice=' + roboVoiceProc.toString() + ';',
    'BVDsp.prototype.ilflangus=' + ilFlangusProc.toString() + ';',
    'BVDsp.prototype.cowdelay=' + cowDelayProc.toString() + ';',
    'BVDsp.prototype.cmtbitcrusher=' + cmtBitcrusherProc.toString() + ';',
    'BVDsp.prototype.cesium=' + cesiumProc.toString() + ';',
    'BVDsp.prototype.puppysnuggles=' + puppySnugglesProc.toString() + ';',
    'registerProcessor("bv-dsp", BVDsp);'
  ].join('\n');

  var wlPromises = new WeakMap();
  function ensureWorklet(ctx) {
    if (wlPromises.has(ctx)) return wlPromises.get(ctx);
    var p;
    try {
      if (!ctx.audioWorklet) throw new Error('AudioWorklet not supported');
      var dataUrl = 'data:application/javascript;charset=utf-8,' + encodeURIComponent(WORKLET_SRC);
      var blobUrl = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      // file:// pages can't load blob: worklets in Chrome → fall back to a data: URL (and vice-versa)
      var first = location.protocol === 'file:' ? dataUrl : blobUrl, second = first === dataUrl ? blobUrl : dataUrl;
      p = ctx.audioWorklet.addModule(first).catch(function () { return ctx.audioWorklet.addModule(second); });
    } catch (e) { p = Promise.reject(e); }
    p = p.then(function () { ctx.__bvWorklet = true; return true; },
      function (e) { ctx.__bvWorklet = false; console.warn('BananaV: AudioWorklet unavailable, using fallbacks.', e && e.message); return false; });
    wlPromises.set(ctx, p);
    return p;
  }
  function wnode(ctx, kind, p) {
    if (!ctx.__bvWorklet) return null;
    try { return new AudioWorkletNode(ctx, 'bv-dsp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { kind: kind, params: p } }); }
    catch (e) { return null; }
  }
  function worklet(kind, keys, fallback) {
    return function (ctx, p) {
      var n = wnode(ctx, kind, p);
      if (!n) return fallback ? fallback(ctx, p) : (function () { var gg = gain(ctx); return { input: gg, output: gg }; })();
      return { input: n, output: n, set: function (q) { var m = {}; keys.forEach(function (k) { m[k] = q[k]; }); n.port.postMessage(m); }, stop: function () { try { n.disconnect(); } catch (e) { } } };
    };
  }

  /* ---------------- Vocoder engine ----------------
   * Runs inside the AudioWorklet as BVDsp.prototype.vocoder (its source is copied in).
   * Modulator = the clip's audio (summed to mono). Carrier = built-in synth (anti-aliased
   * saw / supersaw / pulse / buzz / noise, chords, sub osc) at a fixed note or following the
   * voice's pitch (YIN tracker, optional scale snapping). N band-pass pairs (order 1-4),
   * envelope followers, formant shift (+LFO), unvoiced/sibilance detection, gate, freeze,
   * stereo band panning, drive, bit-crush, ring-mod and automatic make-up gain. */
  function vocoderProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2, i, k, b, j;
    var V = this.voc;
    if (!V) V = this.voc = { key: '', skey: '', N: 0, ord: 0, ph: new Float64Array(64), sph: 0, seed: 22222, dts: new Float64Array(64),
      dl: new Float32Array(1024), dw: 0, dcnt: 0, lp1: 0, lp2: 0, hop: 0, lin: new Float32Array(512), dif: new Float32Array(300),
      f0: 0, voiced: 0, curF: 0, hpY: 0, hpX: 0, hfE: 0, fuE: 0, gE: 0, gate: 0, rIn: 0, rOut: 0, ag: 1, blocks: 0, lfo: 0, vph: 0, rph: 0 };
    function bp(f, Q, B, A1, A2, ix) { var w = PI2 * f / sr, al = Math.sin(w) / (2 * Q), a0 = 1 + al; B[ix] = al / a0; A1[ix] = -2 * Math.cos(w) / a0; A2[ix] = (1 - al) / a0; }
    function blep(t, dt) { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; }
    var x0 = inp[0], x1 = inp[1] || inp[0], N, ord;
    /* ---- analysis filter bank (rebuilt only when its settings change) ---- */
    var key = [p.bands, p.order, p.fmin, p.fmax, p.width, p.dist, p.emph, p.panmode, p.stwidth].join('|');
    if (key !== V.key) {
      V.key = key; V.skey = '';
      N = Math.max(2, Math.min(100, Math.round(p.bands || 32))); ord = Math.max(1, Math.min(4, Math.round(p.order || 2)));
      if (N !== V.N || ord !== V.ord) {
        V.N = N; V.ord = ord; V.ms = new Float64Array(N * ord * 2); V.cs = new Float64Array(N * ord * 2); V.env = new Float64Array(N);
        V.fq = new Float64Array(N); V.qq = new Float64Array(N); V.ab = new Float64Array(N); V.a1 = new Float64Array(N); V.a2 = new Float64Array(N);
        V.sb = new Float64Array(N); V.s1 = new Float64Array(N); V.s2 = new Float64Array(N); V.bg = new Float64Array(N); V.pl = new Float64Array(N); V.pr = new Float64Array(N);
      }
      var fmin = Math.max(20, p.fmin || 100), fmax = Math.min(sr * 0.45, Math.max(fmin * 2, p.fmax || 8000)), dist = p.dist | 0;
      var m0 = 2595 * Math.log10(1 + fmin / 700), m1 = 2595 * Math.log10(1 + fmax / 700);
      for (i = 0; i < N; i++) { var u = i / (N - 1);
        V.fq[i] = dist === 1 ? fmin + (fmax - fmin) * u : dist === 2 ? 700 * (Math.pow(10, (m0 + (m1 - m0) * u) / 2595) - 1) : fmin * Math.pow(fmax / fmin, u); }
      var comp = ord > 1 ? 1 / Math.sqrt(Math.pow(2, 1 / ord) - 1) : 1, wid = Math.max(0.1, p.width || 1), emph = (p.emph == null ? 0.5 : p.emph) * 0.8, pm = p.panmode | 0, sw = p.stwidth == null ? 0.5 : p.stwidth;
      for (i = 0; i < N; i++) {
        var lo = i > 0 ? V.fq[i - 1] : V.fq[0] * V.fq[0] / V.fq[1], hi = i < N - 1 ? V.fq[i + 1] : V.fq[i] * V.fq[i] / V.fq[i - 1];
        var bw = Math.max(0.02, Math.log2(hi / lo) * 0.5 * wid * comp);
        V.qq[i] = Math.min(120, Math.max(0.4, 1 / (2 * Math.sinh(Math.LN2 / 2 * bw))));
        bp(V.fq[i], V.qq[i], V.ab, V.a1, V.a2, i);
        V.bg[i] = Math.pow(V.fq[i] / 500, emph);
        var uu = i / (N - 1), rnd = Math.sin(i * 12.9898 + 4.1) * 43758.5453; rnd -= Math.floor(rnd);
        var pan = (pm === 1 ? (i % 2 ? 1 : -1) : pm === 2 ? uu * 2 - 1 : pm === 3 ? rnd * 2 - 1 : 0) * sw, ang = (pan + 1) * Math.PI / 4;
        V.pl[i] = Math.cos(ang) * Math.SQRT2; V.pr[i] = Math.sin(ang) * Math.SQRT2;
      }
    }
    N = V.N; ord = V.ord;
    /* ---- synthesis bank = analysis bank moved by the formant shift (+ wobble LFO) ---- */
    var shift = (p.formant || 0);
    if (p.fwob) { V.lfo = (V.lfo + PI2 * (p.fwobrate || 2) * n / sr) % PI2; shift += p.fwob * Math.sin(V.lfo); }
    var skey = V.key + '|' + shift.toFixed(3);
    if (skey !== V.skey) { V.skey = skey; var rr = Math.pow(2, shift / 12);
      for (i = 0; i < N; i++) { var fs = V.fq[i] * rr; if (fs > sr * 0.46 || fs < 15) { V.sb[i] = 0; V.s1[i] = 0; V.s2[i] = 0; } else bp(fs, V.qq[i], V.sb, V.s1, V.s2, i); } }
    /* ---- carrier pitch ---- */
    var pmode = p.pmode | 0, root = p.root | 0, tgt, mi;
    var CH = [[0], [0, 12], [0, 7], [0, 7, 12], [0, 4, 7], [0, 3, 7], [0, 5, 7], [0, 4, 7, 11], [0, 3, 7, 10], [0, 4, 7, 14], [0, 3, 6]];
    var SC = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 7, 9], [0, 3, 5, 6, 7, 10], [0, 2, 3, 5, 7, 9, 10]];
    if (pmode === 0 || V.f0 <= 0) mi = root + 12 * ((p.oct == null ? 3 : p.oct) + 1) + (p.transpose || 0);
    else { mi = 69 + 12 * Math.log2(V.f0 / 440) + (p.transpose || 0);
      if (pmode === 2) { var sc = SC[p.scale | 0] || SC[0], rel = mi - root, oc = Math.floor(rel / 12), pc = rel - oc * 12, best = 0, bd = 99;
        for (k = 0; k <= sc.length; k++) { var dd = k < sc.length ? sc[k] : 12; if (Math.abs(pc - dd) < bd) { bd = Math.abs(pc - dd); best = dd; } }
        mi = root + oc * 12 + best; } }
    tgt = Math.max(20, Math.min(4000, 440 * Math.pow(2, (mi - 69) / 12)));
    var gl = p.glide == null ? 30 : p.glide; if (V.curF <= 0) V.curF = tgt;
    V.curF = gl > 0.5 ? Math.exp(Math.log(V.curF) + (Math.log(tgt) - Math.log(V.curF)) * (1 - Math.exp(-n / (sr * gl / 1000)))) : tgt;
    var vibf = 1; if (p.vib) { V.vph = (V.vph + PI2 * (p.vibrate || 5) * n / sr) % PI2; vibf = Math.pow(2, p.vib / 1200 * Math.sin(V.vph)); }
    var baseF = V.curF * vibf;
    var car = p.carrier | 0, chord = CH[p.chord | 0] || CH[0], U = car === 1 ? 7 : 1, det = (p.detune == null ? 25 : p.detune), dts = V.dts, nv = 0;
    for (k = 0; k < chord.length; k++) for (j = 0; j < U; j++) { var off = U > 1 ? (j / (U - 1) * 2 - 1) * det : 0; dts[nv++] = Math.min(sr * 0.45, baseF * Math.pow(2, (chord[k] * 100 + off) / 1200)) / sr; }
    var vn = 1 / Math.sqrt(nv), pw = Math.min(0.95, Math.max(0.05, p.pw == null ? 0.5 : p.pw)); if (car === 3) pw = 0.08;
    var sub = p.sub || 0, sdt = baseF * 0.5 / sr, drive = p.drive || 0, noiseMix = car === 4 ? 1 : car === 5 ? 0.35 : 0;
    /* ---- coefficients ---- */
    var att = Math.exp(-1 / (sr * Math.max(0.05, p.attack == null ? 4 : p.attack) / 1000)), rel2 = Math.exp(-1 / (sr * Math.max(1, p.release == null ? 60 : p.release) / 1000));
    var uvk = p.unvoiced == null ? 0.4 : p.unvoiced, gthr = Math.pow(10, (p.gate == null ? -60 : p.gate) / 20), frozen = (p.freeze || 0) > 0.5;
    var hpc = Math.exp(-PI2 * 3500 / sr), e10 = Math.exp(-1 / (sr * 0.01)), gRel = Math.exp(-1 / (sr * 0.06)), gSm = 1 - Math.exp(-1 / (sr * 0.004)), rms = 1 - Math.exp(-1 / (sr * 0.3));
    var crush = p.crush || 0, qz = crush > 0 ? Math.pow(2, 15 - crush * 12) : 0, ring = p.ring || 0, rdt = (p.ringf || 30) / sr;
    var D = sr > 64000 ? 8 : 4, cLP = 1 - Math.exp(-PI2 * 1000 / sr), track = pmode > 0;
    var ms = V.ms, cs = V.cs, env = V.env, ab = V.ab, a1 = V.a1, a2 = V.a2, sb = V.sb, s1 = V.s1, s2 = V.s2, bg = V.bg, pl = V.pl, pr = V.pr, ph = V.ph;
    var o0 = out[0], o1 = out.length > 1 ? out[1] : null, ag = V.ag * Math.pow(10, (p.outgain || 0) / 20);
    function yin(srD, uvd) { // YIN pitch detector on the decimated history
      var W = 512, maxL = Math.min(250, Math.ceil(srD / 60)), minL = Math.max(2, Math.floor(srD / 1000)), W2 = W - maxL, lin = V.lin, dif = V.dif, q2, tau;
      for (q2 = 0; q2 < W; q2++) lin[q2] = V.dl[(V.dw - W + q2 + 1024) & 1023];
      var en = 0; for (q2 = 0; q2 < W2; q2++) en += lin[q2] * lin[q2];
      if (en / W2 < gthr * gthr * 0.1 || uvd > 0.6) { V.voiced = 0; return; }
      var run = 0; dif[0] = 1;
      for (tau = 1; tau <= maxL; tau++) { var s = 0; for (q2 = 0; q2 < W2; q2++) { var d = lin[q2] - lin[q2 + tau]; s += d * d; } run += s; dif[tau] = run > 0 ? s * tau / run : 1; }
      for (tau = minL; tau < maxL; tau++) {
        if (dif[tau] < 0.15 && dif[tau] <= dif[tau + 1]) {
          var a = dif[tau - 1], c2 = dif[tau + 1], den = a - 2 * dif[tau] + c2, sh = den > 1e-9 ? 0.5 * (a - c2) / den : 0;
          V.f0 = srD / (tau + sh); V.voiced = 1; return; } }
      V.voiced = 0;
    }
    /* ---- per-sample loop ---- */
    for (var t = 0; t < n; t++) {
      var m = (x0[t] + x1[t]) * 0.5;
      V.rIn += (m * m - V.rIn) * rms;
      var am = m < 0 ? -m : m; V.gE = am > V.gE ? am : V.gE * gRel; V.gate += ((V.gE > gthr ? 1 : 0) - V.gate) * gSm; var mg = m * V.gate;
      V.hpY = hpc * (V.hpY + mg - V.hpX); V.hpX = mg; var ah = V.hpY < 0 ? -V.hpY : V.hpY, amg = mg < 0 ? -mg : mg;
      V.hfE = ah + (V.hfE - ah) * e10; V.fuE = amg + (V.fuE - amg) * e10;
      var uvd = V.fuE > 1e-5 ? Math.min(1, Math.max(0, (V.hfE / V.fuE - 0.3) * 2.5)) : 0;
      if (track) { V.lp1 += (m - V.lp1) * cLP; V.lp2 += (V.lp1 - V.lp2) * cLP;
        if (++V.dcnt >= D) { V.dcnt = 0; V.dl[V.dw] = V.lp2; V.dw = (V.dw + 1) & 1023; if (++V.hop >= 96) { V.hop = 0; yin(sr / D, uvd); } } }
      // carrier synth
      var c = 0;
      if (noiseMix < 1) { for (k = 0; k < nv; k++) { var dt = dts[k], tt = ph[k], v;
          if (car === 2 || car === 3) { var t2 = tt + 1 - pw; if (t2 >= 1) t2 -= 1; v = (tt < pw ? 1 : -1) + blep(tt, dt) - blep(t2, dt); }
          else v = 2 * tt - 1 - blep(tt, dt);
          c += v; tt += dt; if (tt >= 1) tt -= 1; ph[k] = tt; }
        c *= vn * (1 - noiseMix); }
      if (sub > 0) { var t3 = V.sph + 0.5; if (t3 >= 1) t3 -= 1; c += ((V.sph < 0.5 ? 1 : -1) + blep(V.sph, sdt) - blep(t3, sdt)) * sub * 0.8; V.sph += sdt; if (V.sph >= 1) V.sph -= 1; }
      V.seed = (Math.imul(V.seed, 1664525) + 1013904223) >>> 0; var wn = V.seed / 2147483648 - 1;
      if (noiseMix > 0) c += wn * noiseMix * 1.2;
      if (uvk > 0) c = c * (1 - uvk * uvd) + wn * uvk * uvd * 1.4;
      if (drive > 0) c = Math.tanh(c * (1 + drive * 7)) * (1 + drive * 0.5);
      // filter bank: analyse modulator, follow envelopes, shape carrier
      var L = 0, R = 0;
      for (b = 0; b < N; b++) {
        var x = mg, y, bi = b * ord * 2, B0 = ab[b], A1 = a1[b], A2 = a2[b], si;
        for (k = 0; k < ord; k++) { si = bi + k * 2; y = B0 * x + ms[si]; ms[si] = ms[si + 1] - A1 * y; ms[si + 1] = -B0 * x - A2 * y; x = y; }
        var e = env[b];
        var ax = x < 0 ? -x : x; if (!frozen) e = ax > e ? ax + (e - ax) * att : ax + (e - ax) * rel2; else if (ax > e) e = ax + (e - ax) * att; env[b] = e; // freeze = spectral peak-hold
        var xc = c; B0 = sb[b]; A1 = s1[b]; A2 = s2[b];
        for (k = 0; k < ord; k++) { si = bi + k * 2; y = B0 * xc + cs[si]; cs[si] = cs[si + 1] - A1 * y; cs[si + 1] = -B0 * xc - A2 * y; xc = y; }
        var ov = xc * e * bg[b]; L += ov * pl[b]; R += ov * pr[b];
      }
      V.rOut += ((L * L + R * R) * 0.5 - V.rOut) * rms;
      L *= ag; R *= ag;
      if (uvk > 0) { var sib = V.hpY * uvk * 0.45; L += sib; R += sib; }
      if (ring > 0) { var rm = 1 - ring + ring * Math.sin(PI2 * V.rph); L *= rm; R *= rm; V.rph += rdt; if (V.rph >= 1) V.rph -= 1; }
      if (qz > 0) { L = Math.round(L * qz) / qz; R = Math.round(R * qz) / qz; }
      if (L > 0.8) L = 0.8 + 0.18 * Math.tanh((L - 0.8) / 0.18); else if (L < -0.8) L = -0.8 - 0.18 * Math.tanh((-L - 0.8) / 0.18); // soft limiter, ceiling 0.98
      if (R > 0.8) R = 0.8 + 0.18 * Math.tanh((R - 0.8) / 0.18); else if (R < -0.8) R = -0.8 - 0.18 * Math.tanh((-R - 0.8) / 0.18);
      if (o1) { o0[t] = L; o1[t] = R; } else o0[t] = (L + R) * 0.5;
    }
    /* ---- automatic make-up gain: vocoded level follows the input level ---- */
    V.blocks++;
    if (V.gate > 0.5 && V.rIn > gthr * gthr * 0.05 && V.rOut > 1e-16) {
      var tg = Math.min(400, Math.max(0.01, Math.sqrt(V.rIn / V.rOut))), tau2 = tg > V.ag ? (V.blocks < 200 ? 0.04 : 0.35) : 0.05;
      V.ag += (tg - V.ag) * (1 - Math.exp(-n / (sr * tau2)));
    }
  }

  /* ---------------- Glitch engine ----------------
   * Runs inside the AudioWorklet as BVDsp.prototype.glitch (its source is copied in).
   * Tempo-synced: on every step a seeded random roll decides whether to fire a glitch event
   * (stutter/ratchet, reverse, tape stop/spin-up, pitch jump, scramble, bitcrush burst,
   * gate chop, dropout, grain freeze). Works from a 6 s stereo history buffer; every event
   * is cross-faded in and out so nothing clicks. */
  function glitchProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, G = this.gl, c, k;
    if (!G) { var BLn = Math.ceil(sr * 6); G = this.gl = { BL: BLn, b: [new Float32Array(BLn), new Float32Array(BLn)], w: 0, pos: 1e15, len: 1, step: 64, start: 0, seed: 1, seedP: null, ev: [{ type: 0 }, { type: 0 }] }; }
    if (G.seedP !== p.seed) { G.seedP = p.seed; G.seed = (Math.imul((p.seed | 0) + 1, 2654435761) >>> 0) || 1; }
    function rnd() { var s = G.seed; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; G.seed = s || 1; return s / 4294967296; }
    var DIV = [2, 4, 8, 16, 32, 12, 24], BL = G.BL;
    function pick() {
      var mode = p.mode | 0; if (mode > 0) return mode;
      var W = [0, p.w1, p.w2, p.w3, p.w4, p.w5, p.w6, p.w7, p.w8, p.w9], tot = 0, j;
      for (j = 1; j <= 9; j++) tot += Math.max(0, W[j] || 0);
      if (tot <= 0) return 0;
      var r = rnd() * tot; for (j = 1; j <= 9; j++) { r -= Math.max(0, W[j] || 0); if (r < 0) return j; } return 9;
    }
    function decide(ev) {
      ev.type = rnd() < (p.amount == null ? 50 : p.amount) / 100 ? pick() : 0;
      ev.sp = 0; ev.cur = Math.max(64, Math.floor(G.step / Math.max(1, p.repeats || 4))); ev.rp = 0; ev.cnt = 0; ev.held = 0; ev.g = 1;
      var pr = p.pitch == null ? 12 : p.pitch, pq = p.pitchq | 0, s;
      if (pq === 1) s = rnd() < 0.5 ? -12 : 12; else if (pq === 2) s = [-12, -5, 7, 12][Math.floor(rnd() * 4)]; else if (pq === 3) s = -Math.max(1, Math.round(rnd() * pr)); else s = Math.round((rnd() * 2 - 1) * pr);
      if (!s) s = 12; ev.rate = Math.pow(2, s / 12);
      var kmin = Math.ceil(G.len / G.step), kmax = Math.max(kmin, Math.min(kmin + 7, Math.floor((BL - G.len - 64) / G.step)));
      ev.k = kmin + Math.floor(rnd() * (kmax - kmin + 1));
      var tm = p.tapemode | 0; ev.spin = tm === 1 ? 1 : tm === 2 ? (rnd() < 0.5 ? 1 : 0) : 0;
      ev.chops = [4, 8, 16][p.gates | 0] || 8; ev.pat = 0; for (var j = 0; j < ev.chops; j++) if (rnd() < 0.55) ev.pat |= (1 << j); if (!ev.pat) ev.pat = 0x5555;
    }
    function boundary() {
      var bpm = Math.max(20, Math.min(400, p.bpm || 120)), dv = DIV[p.div == null ? 3 : p.div | 0] || 16, el = p.evlen | 0;
      G.step = Math.max(64, Math.round(60 / bpm * 4 / dv * sr));
      var ns = el === 3 ? 1 + Math.floor(rnd() * 4) : [1, 2, 4][el] || 1;
      G.len = Math.min(G.step * ns, Math.floor(BL / 4)); G.pos = 0; G.start = G.w;
      decide(G.ev[0]);
      if ((p.stereo | 0) === 1) decide(G.ev[1]); else { var a = G.ev[0], b = G.ev[1]; for (var key in a) b[key] = a[key]; }
    }
    function rd(B, idx) { idx = idx % BL; if (idx < 0) idx += BL; var i0 = Math.floor(idx), fr = idx - i0, a = B[i0], b = B[i0 + 1 === BL ? 0 : i0 + 1]; return a + (b - a) * fr; }
    var x0 = inp[0], x1 = inp[1] || inp[0], F = Math.max(16, (p.smooth == null ? 4 : p.smooth) * sr / 1000);
    var q = Math.pow(2, Math.max(1, p.bits || 6) - 1), down = Math.max(1, Math.round(p.down || 6)), gs = Math.max(64, Math.round((p.grain || 40) * sr / 1000));
    var rat = (p.ratchet || 0) / 100, gsm = 1 - Math.exp(-1 / (sr * 0.002));
    for (var t = 0; t < n; t++) {
      if (G.pos >= G.len) boundary();
      var w = G.w, i = G.pos, st = G.start, len = G.len;
      G.b[0][w] = x0[t]; G.b[1][w] = x1[t];
      for (c = 0; c < 2; c++) {
        var B = G.b[c], x = c ? x1[t] : x0[t], ev = G.ev[c], y = x, win = 1, fl;
        switch (ev.type) {
          case 1: // stutter / ratchet: repeat the first slice of the step
            y = rd(B, st + ev.sp); fl = Math.min(F, ev.cur / 4); win = Math.min(1, ev.sp / fl, (ev.cur - ev.sp) / fl);
            if (++ev.sp >= ev.cur) { ev.sp = 0; if (rat > 0) ev.cur = Math.max(64, Math.floor(ev.cur * (1 - rat * 0.3))); }
            break;
          case 2: y = rd(B, st - 1 - i); break; // reverse the previous stretch
          case 3: { var u = i / len, rate = ev.spin ? Math.pow(u, 1.5) : Math.pow(1 - u, 1.5); ev.rp += rate; // tape stop / spin-up
            y = rd(B, st + ev.rp) * Math.min(1, (ev.spin ? u : 1 - u) * 5); break; }
          case 4: { var ph = (i * ev.rate) % len; y = rd(B, st - len + ph); fl = Math.min(F, len / 8); win = Math.min(1, ph / fl, (len - ph) / fl); break; } // pitch jump
          case 5: y = rd(B, st - ev.k * G.step + i); break; // scramble: replay an earlier step
          case 6: if (ev.cnt <= 0) { ev.held = Math.round(x * q) / q; ev.cnt = down; } ev.cnt--; y = ev.held; break; // bitcrush burst
          case 7: { var sub = len / ev.chops, si = Math.min(ev.chops - 1, Math.floor(i / sub)); ev.g += (((ev.pat >> si) & 1) - ev.g) * gsm; y = x * ev.g; break; } // gate chop
          case 8: y = 0; break; // dropout
          case 9: { var gp = i % gs; y = rd(B, st + gp); fl = Math.min(F, gs / 4); win = Math.min(1, gp / fl, (gs - gp) / fl); break; } // grain freeze
        }
        if (ev.type) { y *= win; var e = Math.min(1, i / F, (len - i) / F); y = x * (1 - e) + y * e; }
        if (out[c]) out[c][t] = y;
      }
      G.w = w + 1 === BL ? 0 : w + 1; G.pos++;
    }
  }

  /* ---------------- reusable builders ---------------- */
  function driveBuilder(fnFactory, opts) {
    opts = opts || {};
    return function (ctx, p) {
      var pre = gain(ctx), hp = bq(ctx, 'highpass', opts.hp || 20, 0.7), sh = shaper(ctx), lp = bq(ctx, 'lowpass', 8000, 0.7), out = gain(ctx);
      chainN([pre, hp, sh, lp, out]);
      var last = null;
      return { input: pre, output: out, set: function (q) {
        var key = JSON.stringify([q.drive, q.bias, q.sym, q.thr, q.mode]);
        if (key !== last) { sh.curve = curve(fnFactory(q)); last = key; }
        sv(lp.frequency, q.tone || 8000);
        sv(out.gain, dB(q.output || 0));
      } };
    };
  }
  function filterBuilder(type, withGain, slope) {
    return function (ctx, p) {
      var a = bq(ctx, type, 1000, 0.707), b = bq(ctx, type, 1000, 0.707), inp = gain(ctx), out = gain(ctx), routed = -1;
      return { input: inp, output: out, stop: function () { try { lfoL.stop(); lfoR.stop(); } catch (er) { } }, set: function (q) {
        [a, b].forEach(function (f) { sv(f.frequency, q.freq); if (q.q != null) sv(f.Q, q.q); if (withGain) sv(f.gain, q.gain); });
        var two = slope && q.slope === 1 ? 1 : 0;
        if (two !== routed) {
          try { inp.disconnect(); a.disconnect(); b.disconnect(); } catch (e) { }
          if (two) chainN([inp, a, b, out]); else chainN([inp, a, out]);
          routed = two;
        }
      } };
    };
  }
  function reverbBuilder(type) {
    return function (ctx, p) {
      var pre = delay(ctx, 1, 0), conv = ctx.createConvolver(), hp = bq(ctx, 'highpass', 80, 0.7), last = '';
      chainN([pre, conv, hp]);
      return { input: pre, output: hp, set: function (q) {
        sv(pre.delayTime, (q.predelay || 0) / 1000);
        var k = (q.decay || 2).toFixed(2) + '|' + Math.round(q.damp || 6000);
        if (k !== last) { conv.buffer = makeIR(ctx, type, q.decay || 2, q.damp || 6000); last = k; }
      } };
    };
  }
  var REVERB_PARAMS = function (decay, damp, pre) { return [P('decay', 'Decay', 0.1, 12, 0.05, decay, 's'), P('predelay', 'Pre-Delay', 0, 500, 1, pre, 'ms'), P('damp', 'Damping', 500, 16000, 10, damp, 'Hz')]; };
  function shimmerReverbBuilder() {
    return function (ctx) {
      var pre = delay(ctx, 1, 0), conv = ctx.createConvolver(), base = gain(ctx), shifted = gain(ctx), sum = gain(ctx), hp = bq(ctx, 'highpass', 80, 0.7), shifter = wnode(ctx, 'shimmer', {}), last = '';
      pre.connect(conv); conv.connect(base); base.connect(sum);
      if (shifter) { conv.connect(shifter); shifter.connect(shifted); shifted.connect(sum); }
      sum.connect(hp);
      return { input: pre, output: hp, stop: function () { if (shifter) { try { shifter.disconnect(); } catch (e) { } } }, set: function (q) {
        sv(pre.delayTime, (q.predelay || 0) / 1000);
        var key = (q.decay || 4).toFixed(2) + '|' + Math.round(q.damp || 6000);
        if (key !== last) { conv.buffer = makeIR(ctx, 'hall', q.decay || 4, q.damp || 6000); last = key; }
        sv(base.gain, 1); sv(shifted.gain, shifter ? (q.shimmer || 0) / 100 * 0.75 : 0);
      } };
    };
  }
  function lfoBuilder(ctx, type, target, base) { var o = osc(ctx, type, 1), gg = gain(ctx, 0); o.connect(gg); gg.connect(target); return { o: o, g: gg }; }

  /* =================== EFFECTS (alphabetical) =================== */
  fx({ id: 'allpass', name: 'Allpass Filter', cat: 'Filter', mixDef: 50, params: [P('freq', 'Frequency', 20, 20000, 1, 1000, 'Hz'), P('q', 'Q', 0.1, 20, 0.01, 0.707)],
    build: filterBuilder('allpass') });

  fx({ id: 'amplify', name: 'Amplify', cat: 'Utility', mix: false, params: [P('gain', 'Gain', -48, 24, 0.1, 6, 'dB')],
    build: function (ctx) { var gg = gain(ctx); return { input: gg, output: gg, set: function (q) { sv(gg.gain, dB(q.gain)); } }; } });

  fx({ id: 'amradio', name: 'AM Radio', cat: 'Character', params: [P('tone', 'Tone', 1500, 6000, 10, 3200, 'Hz'), P('drive', 'Drive', 0, 100, 1, 30, '%'), P('hiss', 'Static', 0, 100, 1, 15, '%')],
    build: function (ctx) {
      var hp = bq(ctx, 'highpass', 320, 0.8), pk = bq(ctx, 'peaking', 1800, 1, 5), sh = shaper(ctx), lp = bq(ctx, 'lowpass', 3200, 1), out = gain(ctx);
      chainN([hp, pk, sh, lp, out]);
      var ns = loopSrc(ctx, noiseBuffer(ctx, 3, 'white', 9)), nb = bq(ctx, 'bandpass', 2500, 0.6), ng = gain(ctx, 0); chainN([ns, nb, ng, out]);
      var last = -1;
      return { input: hp, output: out, stop: function () { try { ns.stop(); } catch (e) { } }, set: function (q) {
        sv(lp.frequency, q.tone); sv(ng.gain, q.hiss / 100 * 0.08);
        if (q.drive !== last) { var k = 1 + q.drive / 10; sh.curve = curve(function (x) { return Math.tanh(x * k) / Math.tanh(k); }); last = q.drive; }
      } };
    } });

  fx({ id: 'autopan', name: 'Auto Pan', cat: 'Modulation', params: [P('rate', 'Rate', 0.05, 20, 0.01, 1, 'Hz'), P('depth', 'Depth', 0, 100, 1, 80, '%'), SEL('shape', 'Shape', ['Sine', 'Triangle', 'Square'])],
    build: function (ctx) { var pan = ctx.createStereoPanner(), l = lfoBuilder(ctx, 'sine', pan.pan); return { input: pan, output: pan, stop: function () { l.o.stop(); }, set: function (q) { sv(l.o.frequency, q.rate); sv(l.g.gain, q.depth / 100); l.o.type = shapeName(q.shape); } }; } });

  fx({ id: 'autowah', name: 'Auto Wah', cat: 'Filter', params: [P('sens', 'Sensitivity', 0.5, 30, 0.1, 6), P('base', 'Base Freq', 80, 2000, 1, 300, 'Hz'), P('range', 'Sweep Range', 100, 8000, 10, 2500, 'Hz'), P('q', 'Resonance', 0.5, 15, 0.1, 4), SEL('mode', 'Filter', ['Band-pass', 'Low-pass'])],
    build: worklet('autowah', ['sens', 'base', 'range', 'q', 'mode'], function (ctx) {
      var f = bq(ctx, 'bandpass', 600, 4), l = lfoBuilder(ctx, 'sine', f.frequency);
      return { input: f, output: f, stop: function () { l.o.stop(); }, set: function (q) { sv(f.frequency, q.base + q.range / 2); sv(f.Q, q.q); sv(l.o.frequency, 1.5); sv(l.g.gain, q.range / 2); } };
    }) });

  fx({ id: 'bandpass', name: 'Band Pass Filter', cat: 'Filter', params: [P('freq', 'Center', 20, 20000, 1, 1000, 'Hz'), P('q', 'Q', 0.1, 30, 0.01, 1)],
    build: filterBuilder('bandpass') });

  fx({ id: 'notch', name: 'Band Reject (Notch)', cat: 'Filter', params: [P('freq', 'Center', 20, 20000, 1, 1000, 'Hz'), P('q', 'Q', 0.1, 30, 0.01, 2)],
    build: filterBuilder('notch') });

  fx({ id: 'bassboost', name: 'Bass Boost', cat: 'EQ', mix: false, params: [P('freq', 'Frequency', 30, 300, 1, 100, 'Hz'), P('gain', 'Boost', 0, 24, 0.1, 9, 'dB'), P('warmth', 'Warmth', 0, 100, 1, 25, '%')],
    build: function (ctx) {
      var ls = bq(ctx, 'lowshelf', 100, null, 9), sh = shaper(ctx), last = -1;
      ls.connect(sh);
      return { input: ls, output: sh, set: function (q) { sv(ls.frequency, q.freq); sv(ls.gain, q.gain); if (q.warmth !== last) { var k = 1 + q.warmth / 25; sh.curve = curve(function (x) { return Math.tanh(x * k) / Math.tanh(k) * (q.warmth > 0 ? 1 : 1); }); if (q.warmth === 0) sh.curve = null; last = q.warmth; } } };
    } });

  fx({ id: 'bitcrusher', name: 'Bitcrusher', cat: 'Distortion', params: [P('bits', 'Bit Depth', 1, 16, 1, 6, 'bit'), P('down', 'Downsample', 1, 64, 1, 4, '×')],
    build: worklet('bitcrush', ['bits', 'down'], function (ctx) {
      var sh = shaper(ctx, null, 'none'), last = -1;
      return { input: sh, output: sh, set: function (q) { if (q.bits !== last) { var s = Math.pow(2, q.bits - 1); sh.curve = curve(function (x) { return Math.round(x * s) / s; }, 65536); last = q.bits; } } };
    }) });

  fx({ id: 'chswap', name: 'Channel Swap', cat: 'Stereo', mix: false, params: [],
    build: function (ctx) { var sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2); sp.connect(mg, 0, 1); sp.connect(mg, 1, 0); return { input: sp, output: mg }; } });

  fx({ id: 'chorus', name: 'Chorus', cat: 'Modulation', mixDef: 50, params: [P('rate', 'Rate', 0.05, 8, 0.01, 0.8, 'Hz'), P('depth', 'Depth', 0, 15, 0.1, 3, 'ms'), P('delay', 'Delay', 5, 40, 0.1, 18, 'ms'), P('spread', 'Stereo Spread', 0, 100, 1, 70, '%')],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx), voices = [];
      for (var i = 0; i < 3; i++) {
        var d = delay(ctx, 0.1, 0.02), pan = ctx.createStereoPanner(), vg = gain(ctx, 0.6), l = lfoBuilder(ctx, 'sine', d.delayTime);
        chainN([inp, d, vg, pan, out]); voices.push({ d: d, pan: pan, l: l, i: i });
      }
      return { input: inp, output: out, stop: function () { voices.forEach(function (v) { v.l.o.stop(); }); }, set: function (q) {
        voices.forEach(function (v) { sv(v.d.delayTime, (q.delay + v.i * 2.3) / 1000); sv(v.l.o.frequency, q.rate * (1 + v.i * 0.17)); sv(v.l.g.gain, q.depth / 1000); sv(v.pan.pan, (v.i - 1) * q.spread / 100); });
      } };
    } });

  fx({ id: 'comb', name: 'Comb Filter', cat: 'Filter', mixDef: 60, params: [P('freq', 'Frequency', 20, 5000, 1, 220, 'Hz'), P('feedback', 'Feedback', 0, 98, 1, 75, '%')],
    build: function (ctx) { var inp = gain(ctx), d = delay(ctx, 0.1), fb = gain(ctx); inp.connect(d); d.connect(fb); fb.connect(d); return { input: inp, output: d, set: function (q) { sv(d.delayTime, 1 / q.freq); sv(fb.gain, q.feedback / 100); } }; } });

  fx({ id: 'compressor', name: 'Compressor', cat: 'Dynamics', params: [P('threshold', 'Threshold', -60, 0, 0.5, -20, 'dB'), P('ratio', 'Ratio', 1, 20, 0.1, 4, ':1'), P('knee', 'Knee', 0, 40, 0.5, 6, 'dB'), P('attack', 'Attack', 0.1, 1000, 0.1, 10, 'ms'), P('release', 'Release', 10, 1000, 1, 150, 'ms'), P('makeup', 'Makeup Gain', 0, 24, 0.1, 4, 'dB')],
    build: function (ctx) { var c = ctx.createDynamicsCompressor(), mk = gain(ctx); c.connect(mk); return { input: c, output: mk, set: function (q) { sv(c.threshold, q.threshold); sv(c.ratio, q.ratio); sv(c.knee, q.knee); sv(c.attack, q.attack / 1000); sv(c.release, q.release / 1000); sv(mk.gain, dB(q.makeup)); } }; } });

  fx({ id: 'dcremove', name: 'DC Offset Remover', cat: 'Utility', mix: false, params: [P('freq', 'Cutoff', 3, 60, 1, 15, 'Hz')],
    build: function (ctx) { var a = bq(ctx, 'highpass', 15, 0.707), b = bq(ctx, 'highpass', 15, 0.707); a.connect(b); return { input: a, output: b, set: function (q) { sv(a.frequency, q.freq); sv(b.frequency, q.freq); } }; } });

  fx({ id: 'deesser', name: 'De-Esser', cat: 'Dynamics', mix: false, params: [P('freq', 'Frequency', 2500, 12000, 10, 6000, 'Hz'), P('threshold', 'Threshold', -60, 0, 0.5, -28, 'dB'), P('ratio', 'Ratio', 1, 20, 0.1, 6, ':1')],
    build: function (ctx) {
      var inp = gain(ctx), lp = bq(ctx, 'lowpass', 6000, 0.5), hp = bq(ctx, 'highpass', 6000, 0.5), c = ctx.createDynamicsCompressor(), out = gain(ctx);
      inp.connect(lp); lp.connect(out); inp.connect(hp); hp.connect(c); c.connect(out); sv(c.attack, 0.002); sv(c.release, 0.08); sv(c.knee, 3);
      return { input: inp, output: out, set: function (q) { sv(lp.frequency, q.freq); sv(hp.frequency, q.freq); sv(c.threshold, q.threshold); sv(c.ratio, q.ratio); } };
    } });

  fx({ id: 'delay', name: 'Delay', cat: 'Delay', mixDef: 35, params: [P('time', 'Time', 1, 2000, 1, 300, 'ms'), P('feedback', 'Feedback', 0, 95, 1, 35, '%'), P('tone', 'Tone (High Cut)', 500, 20000, 10, 9000, 'Hz')],
    build: function (ctx) { var inp = gain(ctx), d = delay(ctx, 2.5), lp = bq(ctx, 'lowpass', 9000, 0.7), fb = gain(ctx); inp.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); return { input: inp, output: lp, set: function (q) { sv(d.delayTime, q.time / 1000); sv(fb.gain, q.feedback / 100); sv(lp.frequency, q.tone); } }; } });

  fx({ id: 'distortion', name: 'Distortion', cat: 'Distortion', params: [P('drive', 'Drive', 0, 100, 1, 50, '%'), P('tone', 'Tone', 500, 16000, 10, 6000, 'Hz'), P('output', 'Output', -36, 12, 0.1, -8, 'dB')],
    build: driveBuilder(function (q) { var k = q.drive * 4 + 1; return function (x) { return (3 + k) * x * 20 * Math.PI / 180 / (Math.PI + k * Math.abs(x)); }; }) });

  fx({ id: 'doubler', name: 'Doubler', cat: 'Modulation', mixDef: 50, params: [P('delay', 'Delay', 5, 60, 0.5, 18, 'ms'), P('detune', 'Detune', 0, 5, 0.05, 1, 'ms'), P('width', 'Width', 0, 100, 1, 90, '%')],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx), vs = [];
      [-1, 1].forEach(function (side, i) { var d = delay(ctx, 0.2), pan = ctx.createStereoPanner(), l = lfoBuilder(ctx, 'sine', d.delayTime); chainN([inp, d, pan, out]); vs.push({ d: d, pan: pan, l: l, side: side, i: i }); });
      return { input: inp, output: out, stop: function () { vs.forEach(function (v) { v.l.o.stop(); }); }, set: function (q) { vs.forEach(function (v) { sv(v.d.delayTime, q.delay * (1 + v.i * 0.6) / 1000); sv(v.l.o.frequency, 0.31 + v.i * 0.23); sv(v.l.g.gain, q.detune / 1000); sv(v.pan.pan, v.side * q.width / 100); }); } };
    } });

  fx({ id: 'echo', name: 'Echo', cat: 'Delay', mixDef: 40, params: [P('time', 'Time', 50, 2000, 1, 420, 'ms'), P('decay', 'Decay', 0, 95, 1, 55, '%'), P('damp', 'Damping', 500, 16000, 10, 4500, 'Hz'), P('spread', 'Stereo Offset', 0, 100, 1, 30, '%')],
    build: function (ctx) {
      var inp = gain(ctx), sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2), dl = delay(ctx, 2.5), dr = delay(ctx, 2.5), lpl = bq(ctx, 'lowpass', 4500, 0.7), lpr = bq(ctx, 'lowpass', 4500, 0.7), fl = gain(ctx), fr = gain(ctx);
      inp.connect(sp); sp.connect(dl, 0); sp.connect(dr, 1); dl.connect(lpl); lpl.connect(fl); fl.connect(dl); dr.connect(lpr); lpr.connect(fr); fr.connect(dr); lpl.connect(mg, 0, 0); lpr.connect(mg, 0, 1);
      return { input: inp, output: mg, set: function (q) { sv(dl.delayTime, q.time / 1000); sv(dr.delayTime, q.time * (1 + q.spread / 400) / 1000); sv(fl.gain, q.decay / 100); sv(fr.gain, q.decay / 100); sv(lpl.frequency, q.damp); sv(lpr.frequency, q.damp); } };
    } });

  fx({ id: 'exciter', name: 'Exciter', cat: 'EQ', mix: false, params: [P('freq', 'Frequency', 1000, 12000, 10, 4000, 'Hz'), P('drive', 'Harmonics', 0, 100, 1, 50, '%'), P('amount', 'Amount', 0, 100, 1, 35, '%')],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx), hp = bq(ctx, 'highpass', 4000, 0.7), sh = shaper(ctx), amt = gain(ctx), last = -1;
      inp.connect(out); chainN([inp, hp, sh, amt, out]);
      return { input: inp, output: out, set: function (q) { sv(hp.frequency, q.freq); sv(amt.gain, q.amount / 100); if (q.drive !== last) { var k = 1 + q.drive / 8; sh.curve = curve(function (x) { return Math.tanh(x * k); }); last = q.drive; } } };
    } });

  fx({ id: 'flanger', name: 'Flanger', cat: 'Modulation', mixDef: 50, params: [P('rate', 'Rate', 0.02, 10, 0.01, 0.25, 'Hz'), P('depth', 'Depth', 0, 10, 0.05, 2.5, 'ms'), P('delay', 'Delay', 0.1, 10, 0.05, 2.5, 'ms'), P('feedback', 'Feedback', -95, 95, 1, 60, '%')],
    build: function (ctx) { var inp = gain(ctx), d = delay(ctx, 0.05), fb = gain(ctx), l = lfoBuilder(ctx, 'sine', d.delayTime); inp.connect(d); d.connect(fb); fb.connect(d); return { input: inp, output: d, stop: function () { l.o.stop(); }, set: function (q) { sv(d.delayTime, Math.max(q.delay, q.depth / 2 + 0.1) / 1000); sv(l.o.frequency, q.rate); sv(l.g.gain, q.depth / 2000); sv(fb.gain, q.feedback / 100); } }; } });

  fx({ id: 'fuzz', name: 'Fuzz', cat: 'Distortion', params: [P('drive', 'Fuzz', 0, 100, 1, 70, '%'), P('tone', 'Tone', 500, 12000, 10, 4000, 'Hz'), P('output', 'Output', -36, 12, 0.1, -12, 'dB')],
    build: driveBuilder(function (q) { var k = 2 + q.drive / 2; return function (x) { var y = x * k; return y > 0 ? Math.min(1, y) * 0.9 : Math.max(-0.6, y * 1.4); }; }, { hp: 120 }) });

  fx({ id: 'gatedreverb', name: 'Gated Reverb', cat: 'Reverb', mixDef: 35, params: REVERB_PARAMS(0.45, 7000, 0),
    build: reverbBuilder('gated') });

  fx({ id: 'revshimmer', name: 'Shimmer Reverb', cat: 'Reverb', mixDef: 32, params: REVERB_PARAMS(4.5, 5500, 25).concat([P('shimmer', 'Shimmer', 0, 100, 1, 55, '%')]),
    build: shimmerReverbBuilder() });

  var GEQ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  fx({ id: 'geq10', name: 'Graphic EQ (10-Band)', cat: 'EQ', mix: false, params: GEQ.map(function (f) { return P('b' + f, (f >= 1000 ? (f / 1000) + 'k' : f) + ' Hz', -15, 15, 0.1, 0, 'dB'); }),
    build: function (ctx) { var fs = GEQ.map(function (f, i) { return bq(ctx, i === 0 ? 'lowshelf' : i === GEQ.length - 1 ? 'highshelf' : 'peaking', f, 1.41, 0); }); chainN(fs); return { input: fs[0], output: fs[fs.length - 1], set: function (q) { fs.forEach(function (f, i) { sv(f.gain, q['b' + GEQ[i]]); }); } }; } });

  fx({ id: 'hardclip', name: 'Hard Clip', cat: 'Distortion', params: [P('drive', 'Input Gain', 0, 100, 1, 30, '%'), P('thr', 'Threshold', 0.05, 1, 0.01, 0.5), P('output', 'Output', -36, 12, 0.1, 0, 'dB')],
    build: driveBuilder(function (q) { var k = 1 + q.drive / 10, t = q.thr; return function (x) { return clamp(x * k, -t, t) / t * 0.9; }; }) });

  fx({ id: 'highpass', name: 'High Pass Filter', cat: 'Filter', params: [P('freq', 'Cutoff', 20, 20000, 1, 200, 'Hz'), P('q', 'Resonance', 0.1, 20, 0.01, 0.707), SEL('slope', 'Slope', ['12 dB/oct', '24 dB/oct'])],
    build: filterBuilder('highpass', false, true) });

  fx({ id: 'highshelf', name: 'High Shelf', cat: 'EQ', mix: false, params: [P('freq', 'Frequency', 1000, 20000, 10, 6000, 'Hz'), P('gain', 'Gain', -24, 24, 0.1, 4, 'dB')],
    build: filterBuilder('highshelf', true) });

  fx({ id: 'humremove', name: 'Hum Remover', cat: 'Restoration', mix: false, params: [SEL('base', 'Mains Frequency', ['50 Hz', '60 Hz']), P('harm', 'Harmonics', 1, 8, 1, 4), P('q', 'Notch Q', 5, 80, 1, 30)],
    build: function (ctx) { var fs = []; for (var i = 0; i < 8; i++) fs.push(bq(ctx, 'notch', 50 * (i + 1), 30)); chainN(fs); return { input: fs[0], output: fs[7], set: function (q) { var b = q.base ? 60 : 50; fs.forEach(function (f, i) { sv(f.frequency, i < q.harm ? b * (i + 1) : 22000 - i); sv(f.Q, i < q.harm ? q.q : 0.0001); }); } }; } });

  fx({ id: 'invertphase', name: 'Invert Phase', cat: 'Utility', mix: false, params: [SEL('ch', 'Channels', ['Both', 'Left', 'Right'])],
    build: function (ctx) { var sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2), gl = gain(ctx, -1), gr = gain(ctx, -1); sp.connect(gl, 0); sp.connect(gr, 1); gl.connect(mg, 0, 0); gr.connect(mg, 0, 1); return { input: sp, output: mg, set: function (q) { sv(gl.gain, q.ch === 2 ? 1 : -1); sv(gr.gain, q.ch === 1 ? 1 : -1); } }; } });

  fx({ id: 'karaoke', name: 'Karaoke (Vocal Remover)', cat: 'Stereo', mix: false, params: [P('strength', 'Strength', 0, 100, 1, 100, '%'), P('bass', 'Keep Bass Below', 40, 400, 1, 150, 'Hz')],
    build: function (ctx) {
      var inp = gain(ctx), sp = ctx.createChannelSplitter(2), side = gain(ctx), rInv = gain(ctx, -1), mono = gain(ctx, 0.5), lp = bq(ctx, 'lowpass', 150, 0.7), out = gain(ctx), dry = gain(ctx);
      inp.channelCount = 2; inp.channelCountMode = 'explicit';
      inp.connect(sp); sp.connect(side, 0); sp.connect(rInv, 1); rInv.connect(side);
      side.channelCount = 1; side.channelCountMode = 'explicit';
      mono.channelCount = 1; mono.channelCountMode = 'explicit'; inp.connect(mono); mono.connect(lp);
      var wet = gain(ctx); side.connect(wet); lp.connect(wet); wet.connect(out); inp.connect(dry); dry.connect(out);
      return { input: inp, output: out, set: function (q) { sv(lp.frequency, q.bass); sv(wet.gain, q.strength / 100); sv(dry.gain, 1 - q.strength / 100); } };
    } });

  fx({ id: 'limiter', name: 'Limiter', cat: 'Dynamics', mix: false, params: [P('input', 'Input Gain', 0, 24, 0.1, 3, 'dB'), P('ceiling', 'Ceiling', -24, 0, 0.1, -1, 'dB'), P('release', 'Release', 5, 1000, 1, 60, 'ms')],
    build: function (ctx) {
      var pre = gain(ctx), c = ctx.createDynamicsCompressor(), clip = shaper(ctx, null, '4x'); chainN([pre, c, clip]); sv(c.ratio, 20); sv(c.knee, 0); sv(c.attack, 0.001); var last = null;
      return { input: pre, output: clip, set: function (q) { sv(pre.gain, dB(q.input)); sv(c.threshold, q.ceiling); sv(c.release, q.release / 1000); if (q.ceiling !== last) { var t = dB(q.ceiling); clip.curve = curve(function (x) { return clamp(x, -t, t); }); last = q.ceiling; } } };
    } });

  fx({ id: 'lofi', name: 'Lo-Fi', cat: 'Character', params: [P('tone', 'Tone', 800, 10000, 10, 3500, 'Hz'), P('bits', 'Bit Depth', 2, 16, 1, 8, 'bit'), P('wow', 'Wow', 0, 100, 1, 30, '%'), P('noise', 'Noise', 0, 100, 1, 20, '%')],
    build: function (ctx) {
      var inp = gain(ctx), d = delay(ctx, 0.1, 0.01), l = lfoBuilder(ctx, 'sine', d.delayTime), lp = bq(ctx, 'lowpass', 3500, 0.9), sh = shaper(ctx, null, 'none'), out = gain(ctx);
      chainN([inp, d, lp, sh, out]); sv(l.o.frequency, 0.6);
      var ns = loopSrc(ctx, noiseBuffer(ctx, 3, 'pink', 21)), ng = gain(ctx, 0); ns.connect(ng); ng.connect(out); var last = -1;
      return { input: inp, output: out, stop: function () { l.o.stop(); try { ns.stop(); } catch (e) { } }, set: function (q) { sv(lp.frequency, q.tone); sv(l.g.gain, q.wow / 100 * 0.003); sv(ng.gain, q.noise / 100 * 0.06); if (q.bits !== last) { var s = Math.pow(2, q.bits - 1); sh.curve = curve(function (x) { return Math.round(x * s) / s; }, 65536); last = q.bits; } } };
    } });

  fx({ id: 'lowpass', name: 'Low Pass Filter', cat: 'Filter', params: [P('freq', 'Cutoff', 20, 20000, 1, 2000, 'Hz'), P('q', 'Resonance', 0.1, 20, 0.01, 0.707), SEL('slope', 'Slope', ['12 dB/oct', '24 dB/oct'])],
    build: filterBuilder('lowpass', false, true) });

  fx({ id: 'lowshelf', name: 'Low Shelf', cat: 'EQ', mix: false, params: [P('freq', 'Frequency', 20, 1000, 1, 150, 'Hz'), P('gain', 'Gain', -24, 24, 0.1, 4, 'dB')],
    build: filterBuilder('lowshelf', true) });

  fx({ id: 'megaphone', name: 'Megaphone', cat: 'Character', params: [P('drive', 'Drive', 0, 100, 1, 60, '%'), P('freq', 'Horn Freq', 800, 3500, 10, 1800, 'Hz'), P('output', 'Output', -24, 12, 0.1, -6, 'dB')],
    build: function (ctx) { var hp = bq(ctx, 'highpass', 500, 1), pk = bq(ctx, 'peaking', 1800, 2, 10), sh = shaper(ctx), lp = bq(ctx, 'lowpass', 4000, 1), out = gain(ctx); chainN([hp, pk, sh, lp, out]); var last = -1; return { input: hp, output: out, set: function (q) { sv(pk.frequency, q.freq); sv(out.gain, dB(q.output)); if (q.drive !== last) { var k = 1 + q.drive / 6; sh.curve = curve(function (x) { return clamp(x * k, -0.8, 0.8); }); last = q.drive; } } }; } });

  fx({ id: 'mono', name: 'Mono', cat: 'Stereo', params: [],
    build: function (ctx) { var m = gain(ctx); m.channelCount = 1; m.channelCountMode = 'explicit'; m.channelInterpretation = 'speakers'; return { input: m, output: m }; } });

  fx({ id: 'multitap', name: 'Multi-Tap Delay', cat: 'Delay', mixDef: 40, params: [P('time', 'Tap Spacing', 20, 1000, 1, 180, 'ms'), P('taps', 'Taps', 1, 8, 1, 4), P('decay', 'Decay', 0, 100, 1, 60, '%'), P('spread', 'Stereo Spread', 0, 100, 1, 70, '%')],
    build: function (ctx) { var inp = gain(ctx), out = gain(ctx), ts = []; for (var i = 0; i < 8; i++) { var d = delay(ctx, 8.5), gg = gain(ctx, 0), pan = ctx.createStereoPanner(); chainN([inp, d, gg, pan, out]); ts.push({ d: d, g: gg, pan: pan }); } return { input: inp, output: out, set: function (q) { ts.forEach(function (t, i) { sv(t.d.delayTime, q.time * (i + 1) / 1000); sv(t.g.gain, i < q.taps ? Math.pow(q.decay / 100, i) : 0); sv(t.pan.pan, (i % 2 ? 1 : -1) * q.spread / 100); }); } }; } });

  fx({ id: 'mbcomp', name: 'Multiband Compressor', cat: 'Dynamics', mix: false, params: [P('f1', 'Low/Mid Split', 60, 1000, 1, 250, 'Hz'), P('f2', 'Mid/High Split', 1000, 12000, 10, 4000, 'Hz'), P('tl', 'Low Threshold', -60, 0, 0.5, -24, 'dB'), P('tm', 'Mid Threshold', -60, 0, 0.5, -20, 'dB'), P('th', 'High Threshold', -60, 0, 0.5, -18, 'dB'), P('ratio', 'Ratio', 1, 20, 0.1, 3, ':1'), P('makeup', 'Makeup', 0, 24, 0.1, 5, 'dB')],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx);
      var lo1 = bq(ctx, 'lowpass', 250, 0.5), mh = bq(ctx, 'highpass', 250, 0.5), ml = bq(ctx, 'lowpass', 4000, 0.5), hi = bq(ctx, 'highpass', 4000, 0.5);
      var cl = ctx.createDynamicsCompressor(), cm = ctx.createDynamicsCompressor(), ch = ctx.createDynamicsCompressor();
      inp.connect(lo1); lo1.connect(cl); cl.connect(out); inp.connect(mh); mh.connect(ml); ml.connect(cm); cm.connect(out); inp.connect(hi); hi.connect(ch); ch.connect(out);
      return { input: inp, output: out, set: function (q) { sv(lo1.frequency, q.f1); sv(mh.frequency, q.f1); sv(ml.frequency, q.f2); sv(hi.frequency, q.f2); sv(cl.threshold, q.tl); sv(cm.threshold, q.tm); sv(ch.threshold, q.th); [cl, cm, ch].forEach(function (c) { sv(c.ratio, q.ratio); }); sv(out.gain, dB(q.makeup)); } };
    } });

  fx({ id: 'gate', name: 'Noise Gate', cat: 'Dynamics', mix: false, params: [P('threshold', 'Threshold', -90, 0, 0.5, -45, 'dB'), P('attack', 'Attack', 0.1, 100, 0.1, 2, 'ms'), P('hold', 'Hold', 0, 500, 1, 40, 'ms'), P('release', 'Release', 5, 2000, 1, 150, 'ms'), P('range', 'Range', -90, 0, 0.5, -70, 'dB')],
    build: worklet('gate', ['threshold', 'attack', 'hold', 'release', 'range']) });

  fx({ id: 'overdrive', name: 'Overdrive', cat: 'Distortion', params: [P('drive', 'Drive', 0, 100, 1, 45, '%'), P('tone', 'Tone', 500, 16000, 10, 5000, 'Hz'), P('output', 'Output', -36, 12, 0.1, -6, 'dB')],
    build: driveBuilder(function (q) { var k = 1 + q.drive / 8; return function (x) { return Math.tanh(k * x + 0.1 * x * x) / Math.tanh(k); }; }, { hp: 60 }) });

  fx({ id: 'pan', name: 'Pan', cat: 'Stereo', mix: false, params: [P('pan', 'Pan', -100, 100, 1, 0, '%')],
    build: function (ctx) { var p = ctx.createStereoPanner(); return { input: p, output: p, set: function (q) { sv(p.pan, q.pan / 100); } }; } });

  fx({ id: 'peq3', name: 'Parametric EQ (3-Band)', cat: 'EQ', mix: false, params: [P('lf', 'Low Freq', 20, 1000, 1, 120, 'Hz'), P('lg', 'Low Gain', -24, 24, 0.1, 0, 'dB'), P('mf', 'Mid Freq', 100, 10000, 1, 1200, 'Hz'), P('mg', 'Mid Gain', -24, 24, 0.1, 0, 'dB'), P('mq', 'Mid Q', 0.1, 10, 0.01, 1), P('hf', 'High Freq', 1000, 20000, 10, 8000, 'Hz'), P('hg', 'High Gain', -24, 24, 0.1, 0, 'dB')],
    build: function (ctx) { var l = bq(ctx, 'lowshelf', 120, null, 0), m = bq(ctx, 'peaking', 1200, 1, 0), h = bq(ctx, 'highshelf', 8000, null, 0); chainN([l, m, h]); return { input: l, output: h, set: function (q) { sv(l.frequency, q.lf); sv(l.gain, q.lg); sv(m.frequency, q.mf); sv(m.gain, q.mg); sv(m.Q, q.mq); sv(h.frequency, q.hf); sv(h.gain, q.hg); } }; } });

  fx({ id: 'phaser', name: 'Phaser', cat: 'Modulation', mixDef: 50, params: [P('rate', 'Rate', 0.02, 10, 0.01, 0.4, 'Hz'), P('depth', 'Depth', 0, 4000, 10, 900, 'Hz'), P('base', 'Base Freq', 100, 4000, 1, 1000, 'Hz'), P('feedback', 'Feedback', 0, 90, 1, 45, '%'), SEL('stages', 'Stages', ['4', '6', '8', '12'], 1)],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx), fb = gain(ctx), aps = [], o = osc(ctx, 'sine', 0.4), dep = gain(ctx, 900), routed = -1;
      o.connect(dep);
      for (var i = 0; i < 12; i++) { var a = bq(ctx, 'allpass', 1000, 0.6); dep.connect(a.frequency); aps.push(a); }
      return { input: inp, output: out, stop: function () { o.stop(); }, set: function (q) {
        var n = [4, 6, 8, 12][q.stages | 0] || 6;
        sv(o.frequency, q.rate); sv(dep.gain, q.depth); sv(fb.gain, q.feedback / 100);
        aps.forEach(function (a, i) { sv(a.frequency, q.base * (1 + i * 0.15)); });
        if (n !== routed) {
          try { inp.disconnect(); fb.disconnect(); aps.forEach(function (a) { a.disconnect(); }); } catch (e) { }
          var used = aps.slice(0, n); inp.connect(used[0]); chainN(used); used[n - 1].connect(out); used[n - 1].connect(fb); fb.connect(used[0]);
          routed = n;
        }
      } };
    } });

  fx({ id: 'pingpong', name: 'Ping-Pong Delay', cat: 'Delay', mixDef: 40, params: [P('time', 'Time', 20, 2000, 1, 320, 'ms'), P('feedback', 'Feedback', 0, 95, 1, 50, '%'), P('tone', 'Tone (High Cut)', 500, 20000, 10, 8000, 'Hz')],
    build: function (ctx) {
      var inp = gain(ctx), mono = gain(ctx, 0.5), dl = delay(ctx, 2.5), dr = delay(ctx, 2.5), fb = gain(ctx), lp = bq(ctx, 'lowpass', 8000, 0.7), mg = ctx.createChannelMerger(2);
      mono.channelCount = 1; mono.channelCountMode = 'explicit';
      inp.connect(mono); mono.connect(dl); dl.connect(dr); dr.connect(lp); lp.connect(fb); fb.connect(dl); dl.connect(mg, 0, 0); dr.connect(mg, 0, 1);
      return { input: inp, output: mg, set: function (q) { sv(dl.delayTime, q.time / 1000); sv(dr.delayTime, q.time / 1000); sv(fb.gain, q.feedback / 100); sv(lp.frequency, q.tone); } };
    } });

  fx({ id: 'rectifier', name: 'Rectifier', cat: 'Distortion', params: [SEL('mode', 'Mode', ['Half-wave', 'Full-wave']), P('output', 'Output', -24, 12, 0.1, 0, 'dB')],
    build: function (ctx) { var sh = shaper(ctx), hp = bq(ctx, 'highpass', 20, 0.7), out = gain(ctx); chainN([sh, hp, out]); var last = -1; return { input: sh, output: out, set: function (q) { sv(out.gain, dB(q.output)); if (q.mode !== last) { var full = q.mode === 1; sh.curve = curve(function (x) { return full ? Math.abs(x) : Math.max(0, x); }); last = q.mode; } } }; } });

  fx({ id: 'resonator', name: 'Resonator', cat: 'Filter', mixDef: 50, params: [P('freq', 'Pitch', 40, 2000, 0.5, 220, 'Hz'), P('q', 'Resonance', 5, 200, 1, 60), P('bright', 'Brightness', 0, 100, 1, 50, '%')],
    build: function (ctx) { var inp = gain(ctx), out = gain(ctx), fs = [1, 2, 3, 4].map(function (h) { var b = bq(ctx, 'bandpass', 220 * h, 60), gg = gain(ctx); chainN([inp, b, gg, out]); return { b: b, g: gg, h: h }; }); return { input: inp, output: out, set: function (q) { fs.forEach(function (f) { sv(f.b.frequency, Math.min(20000, q.freq * f.h)); sv(f.b.Q, q.q); sv(f.g.gain, (f.h === 1 ? 1 : Math.pow(q.bright / 100, f.h - 1)) * Math.sqrt(q.q) * 0.6); }); } }; } });

  fx({ id: 'revcath', name: 'Reverb (Cathedral)', cat: 'Reverb', mixDef: 30, params: REVERB_PARAMS(6.5, 4000, 40), build: reverbBuilder('cathedral') });
  fx({ id: 'revhall', name: 'Reverb (Hall)', cat: 'Reverb', mixDef: 28, params: REVERB_PARAMS(2.8, 6000, 20), build: reverbBuilder('hall') });
  fx({ id: 'revplate', name: 'Reverb (Plate)', cat: 'Reverb', mixDef: 25, params: REVERB_PARAMS(1.8, 9000, 5), build: reverbBuilder('plate') });
  fx({ id: 'revroom', name: 'Reverb (Room)', cat: 'Reverb', mixDef: 25, params: REVERB_PARAMS(0.8, 7000, 5), build: reverbBuilder('room') });
  fx({ id: 'revreverse', name: 'Reverse Reverb', cat: 'Reverb', mixDef: 40, params: REVERB_PARAMS(1.6, 8000, 0), build: reverbBuilder('reverse') });

  fx({ id: 'ringmod', name: 'Ring Modulator', cat: 'Modulation', params: [P('freq', 'Carrier', 1, 5000, 0.5, 440, 'Hz'), SEL('wave', 'Waveform', ['Sine', 'Triangle', 'Square', 'Sawtooth'])],
    build: function (ctx) { var gg = gain(ctx, 0), o = osc(ctx, 'sine', 440); o.connect(gg.gain); return { input: gg, output: gg, stop: function () { o.stop(); }, set: function (q) { sv(o.frequency, q.freq); o.type = shapeName(q.wave); } }; } });

  fx({ id: 'rotary', name: 'Rotary Speaker', cat: 'Modulation', params: [P('speed', 'Rotor Speed', 0.3, 10, 0.01, 6.2, 'Hz'), P('depth', 'Depth', 0, 100, 1, 60, '%')],
    build: function (ctx) {
      var inp = gain(ctx), d = delay(ctx, 0.05, 0.004), trem = gain(ctx, 1), pan = ctx.createStereoPanner(), o = osc(ctx, 'sine', 6), gd = gain(ctx), gt = gain(ctx), gp = gain(ctx);
      chainN([inp, d, trem, pan]); o.connect(gd); gd.connect(d.delayTime); o.connect(gt); gt.connect(trem.gain); o.connect(gp); gp.connect(pan.pan);
      return { input: inp, output: pan, stop: function () { o.stop(); }, set: function (q) { var k = q.depth / 100; sv(o.frequency, q.speed); sv(gd.gain, 0.0012 * k); sv(gt.gain, 0.3 * k); sv(trem.gain, 1 - 0.3 * k); sv(gp.gain, 0.6 * k); } };
    } });

  fx({ id: 'srr', name: 'Sample Rate Reducer', cat: 'Distortion', params: [P('rate', 'Sample Rate', 200, 44100, 10, 6000, 'Hz')],
    build: worklet('srr', ['rate'], function (ctx) { var f = bq(ctx, 'lowpass', 3000, 2); return { input: f, output: f, set: function (q) { sv(f.frequency, q.rate / 2); } }; }) });

  fx({ id: 'slapback', name: 'Slapback Delay', cat: 'Delay', mixDef: 40, params: [P('time', 'Time', 40, 250, 1, 110, 'ms'), P('tone', 'Tone (High Cut)', 1000, 16000, 10, 5000, 'Hz')],
    build: function (ctx) { var d = delay(ctx, 0.5), lp = bq(ctx, 'lowpass', 5000, 0.7); d.connect(lp); return { input: d, output: lp, set: function (q) { sv(d.delayTime, q.time / 1000); sv(lp.frequency, q.tone); } }; } });

  fx({ id: 'softclip', name: 'Soft Clip', cat: 'Distortion', params: [P('drive', 'Drive', 0, 100, 1, 30, '%'), P('output', 'Output', -36, 12, 0.1, -2, 'dB')],
    build: driveBuilder(function (q) { var k = 1 + q.drive / 10; return function (x) { var y = x * k; return y / (1 + Math.abs(y)) * (1 + 1 / k); }; }) });

  fx({ id: 'widener', name: 'Stereo Widener', cat: 'Stereo', mix: false, params: [P('width', 'Width', 0, 300, 1, 160, '%')],
    build: function (ctx) {
      var inp = gain(ctx), sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2), ll = gain(ctx), lr = gain(ctx), rl = gain(ctx), rr = gain(ctx);
      inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.connect(sp);
      sp.connect(ll, 0); sp.connect(rl, 0); sp.connect(rr, 1); sp.connect(lr, 1);
      ll.connect(mg, 0, 0); lr.connect(mg, 0, 0); rr.connect(mg, 0, 1); rl.connect(mg, 0, 1);
      return { input: inp, output: mg, set: function (q) { var w = q.width / 100, a = (1 + w) / 2, b = (1 - w) / 2; sv(ll.gain, a); sv(rr.gain, a); sv(lr.gain, b); sv(rl.gain, b); } };
    } });

  fx({ id: 'telephone', name: 'Telephone', cat: 'Character', params: [P('low', 'Low Cut', 200, 800, 1, 400, 'Hz'), P('high', 'High Cut', 1500, 5000, 10, 3000, 'Hz'), P('drive', 'Crunch', 0, 100, 1, 25, '%')],
    build: function (ctx) { var hp = bq(ctx, 'highpass', 400, 1.2), hp2 = bq(ctx, 'highpass', 400, 1.2), pk = bq(ctx, 'peaking', 1400, 1.2, 6), sh = shaper(ctx), lp = bq(ctx, 'lowpass', 3000, 1.2), lp2 = bq(ctx, 'lowpass', 3000, 1.2); chainN([hp, hp2, pk, sh, lp, lp2]); var last = -1; return { input: hp, output: lp2, set: function (q) { sv(hp.frequency, q.low); sv(hp2.frequency, q.low); sv(lp.frequency, q.high); sv(lp2.frequency, q.high); if (q.drive !== last) { var k = 1 + q.drive / 8; sh.curve = curve(function (x) { return Math.tanh(x * k) / Math.tanh(k); }); last = q.drive; } } }; } });

  fx({ id: 'trancegate', name: 'Trance Gate', cat: 'Modulation', params: [P('bpm', 'Tempo', 40, 240, 1, 128, 'BPM'), SEL('div', 'Division', ['1/4', '1/8', '1/16', '1/32'], 2), P('depth', 'Depth', 0, 100, 1, 100, '%'), P('smooth', 'Smoothing', 1, 30, 0.5, 4, 'ms')],
    build: function (ctx) { var gg = gain(ctx), o = osc(ctx, 'square', 4), dg = gain(ctx), sm = bq(ctx, 'lowpass', 200, 0.5); o.connect(dg); dg.connect(sm); sm.connect(gg.gain); return { input: gg, output: gg, stop: function () { o.stop(); }, set: function (q) { var per = [1, 2, 4, 8][q.div | 0] || 4; sv(o.frequency, q.bpm / 60 * per); var d = q.depth / 100; sv(dg.gain, d / 2); sv(gg.gain, 1 - d / 2); sv(sm.frequency, 1000 / q.smooth / (2 * Math.PI) * 6); } }; } });

  fx({ id: 'transient', name: 'Transient Shaper', cat: 'Dynamics', mix: false, params: [P('attack', 'Attack', -100, 100, 1, 50, '%'), P('sustain', 'Sustain', -100, 100, 1, 0, '%')],
    build: worklet('transient', ['attack', 'sustain']) });

  fx({ id: 'tremolo', name: 'Tremolo', cat: 'Modulation', params: [P('rate', 'Rate', 0.1, 30, 0.01, 5, 'Hz'), P('depth', 'Depth', 0, 100, 1, 60, '%'), SEL('shape', 'Shape', ['Sine', 'Triangle', 'Square', 'Sawtooth'])],
    build: function (ctx) { var gg = gain(ctx), l = lfoBuilder(ctx, 'sine', gg.gain); return { input: gg, output: gg, stop: function () { l.o.stop(); }, set: function (q) { var d = q.depth / 100; sv(gg.gain, 1 - d / 2); sv(l.g.gain, d / 2); sv(l.o.frequency, q.rate); l.o.type = shapeName(q.shape); } }; } });

  fx({ id: 'tube', name: 'Tube Saturation', cat: 'Distortion', params: [P('drive', 'Drive', 0, 100, 1, 40, '%'), P('bias', 'Bias (Even Harmonics)', 0, 100, 1, 30, '%'), P('tone', 'Tone', 1000, 18000, 10, 9000, 'Hz'), P('output', 'Output', -24, 12, 0.1, -3, 'dB')],
    build: driveBuilder(function (q) { var k = 1 + q.drive / 12, b = q.bias / 200; var off = Math.tanh(b * k); return function (x) { return (Math.tanh((x + b) * k) - off) / Math.tanh(k); }; }, { hp: 25 }) });

  fx({ id: 'underwater', name: 'Underwater', cat: 'Character', params: [P('depth', 'Depth', 0, 100, 1, 60, '%'), P('rate', 'Wobble Rate', 0.05, 4, 0.01, 0.35, 'Hz')],
    build: function (ctx) { var lp = bq(ctx, 'lowpass', 600, 4), lp2 = bq(ctx, 'lowpass', 900, 1), d = delay(ctx, 0.1, 0.015), l = lfoBuilder(ctx, 'sine', lp.frequency), l2 = lfoBuilder(ctx, 'sine', d.delayTime); chainN([lp, lp2, d]); return { input: lp, output: d, stop: function () { l.o.stop(); l2.o.stop(); }, set: function (q) { var k = q.depth / 100; sv(lp.frequency, 1600 - 1100 * k); sv(lp2.frequency, 2400 - 1800 * k); sv(l.o.frequency, q.rate); sv(l.g.gain, 250 * k); sv(l2.o.frequency, q.rate * 1.3); sv(l2.g.gain, 0.003 * k); } }; } });

  fx({ id: 'vibrato', name: 'Vibrato', cat: 'Modulation', mix: false, params: [P('rate', 'Rate', 0.1, 15, 0.01, 5.5, 'Hz'), P('depth', 'Depth', 0, 10, 0.05, 2, 'ms')],
    build: function (ctx) { var d = delay(ctx, 0.05, 0.006), l = lfoBuilder(ctx, 'sine', d.delayTime); return { input: d, output: d, stop: function () { l.o.stop(); }, set: function (q) { sv(d.delayTime, (q.depth / 2 + 0.5) / 1000); sv(l.o.frequency, q.rate); sv(l.g.gain, q.depth / 2000); } }; } });

  fx({ id: 'vinyl', name: 'Vinyl', cat: 'Character', mix: false, params: [P('crackle', 'Crackle', 0, 100, 1, 45, '%'), P('hiss', 'Hiss', 0, 100, 1, 20, '%'), P('wow', 'Wow & Flutter', 0, 100, 1, 25, '%'), P('tone', 'Tone', 2000, 16000, 10, 7500, 'Hz')],
    build: function (ctx) {
      var inp = gain(ctx), d = delay(ctx, 0.1, 0.01), lp = bq(ctx, 'lowpass', 7500, 0.7), hp = bq(ctx, 'highpass', 40, 0.7), out = gain(ctx), l = lfoBuilder(ctx, 'sine', d.delayTime);
      chainN([inp, d, lp, hp, out]); sv(l.o.frequency, 0.55);
      var cr = loopSrc(ctx, noiseBuffer(ctx, 4.3, 'crackle', 77)), cg = gain(ctx, 0), crf = bq(ctx, 'highpass', 900, 0.7); chainN([cr, crf, cg, out]);
      var hs = loopSrc(ctx, noiseBuffer(ctx, 3.1, 'pink', 5)), hg = gain(ctx, 0), hsf = bq(ctx, 'highpass', 3000, 0.7); chainN([hs, hsf, hg, out]);
      return { input: inp, output: out, stop: function () { l.o.stop(); try { cr.stop(); hs.stop(); } catch (e) { } }, set: function (q) { sv(cg.gain, q.crackle / 100 * 0.5); sv(hg.gain, q.hiss / 100 * 0.04); sv(l.g.gain, q.wow / 100 * 0.0025); sv(lp.frequency, q.tone); } };
    } });

  fx({ id: 'wavefolder', name: 'Wavefolder', cat: 'Distortion', params: [P('drive', 'Folds', 0, 100, 1, 40, '%'), P('sym', 'Symmetry', -100, 100, 1, 0, '%'), P('output', 'Output', -24, 12, 0.1, -3, 'dB')],
    build: driveBuilder(function (q) { var k = 1 + q.drive / 10, s = q.sym / 200; return function (x) { return Math.sin((x + s) * k * Math.PI / 2); }; }) });


  /* =================== Vegas Pro-style audio plug-ins (+19) =================== */
  var VG = 'Vegas', XF = 'ExpressFX';
  /* Vibrato (Vegas-style): the pitch graph is one cycle of pitch movement in semitones (±24), drawn in the inspector.
   * Styles: Smooth (curve through the points), Stepped (holds each point → trill-like jumps), Tape Wow & Flutter
   * (smooth, with slowly drifting rate and depth). Pitch moves around the original note (a constant offset averages out). */
  fx({ id: 'vg_vibrato', name: 'Vibrato', cat: VG, ui: 'pitchgraph', params: [
      SEL('style', 'Style', ['Smooth', 'Stepped', 'Tape Wow & Flutter']), P('rate', 'Rate', 0.1, 20, 0.01, 5, 'Hz'),
      { type: 'graph', key: 'graph', label: 'Pitch Graph', hidden: true, def: [[0, 0], [0.25, 1], [0.5, 0], [0.75, -1], [1, 0]] }],
    build: function (ctx, p) { var w = wl(ctx, 'vibg', p, ['style', 'rate', 'graph']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: w.set }; } });
  function wl(ctx, kind, p, keys) { var n = wnode(ctx, kind, p); return n ? { node: n, set: function (q) { var m = {}; keys.forEach(function (k) { if (q[k] !== undefined) m[k] = q[k]; }); n.port.postMessage(m); } } : null; }
  function passNode(ctx) { var g = gain(ctx); return { input: g, output: g }; }
  function bandSplit(ctx, inp, freqs) { // returns array of band output nodes (LR-ish 2x biquad)
    var outs = [], prev = null;
    for (var i = 0; i <= freqs.length; i++) {
      var chain = [];
      if (i > 0) { chain.push(bq(ctx, 'highpass', freqs[i - 1], 0.5)); }
      if (i < freqs.length) { chain.push(bq(ctx, 'lowpass', freqs[i], 0.5)); }
      var head = chain[0]; inp.connect(head); chainN(chain);
      outs.push({ out: chain[chain.length - 1], filters: chain });
    }
    return outs;
  }

  fx({ id: 'vg_ampmod', name: 'Amplitude Modulation', cat: VG, params: [P('freq', 'Modulation Freq', 0.1, 500, 0.1, 8, 'Hz'), P('depth', 'Amplitude Depth', 0, 100, 1, 60, '%'), SEL('shape', 'Waveform', ['Sine', 'Triangle', 'Square', 'Sawtooth']), P('pan', 'Stereo Pan Modulation', 0, 100, 1, 0, '%')],
    build: function (ctx) { var g = gain(ctx), pan = ctx.createStereoPanner(), o = osc(ctx, 'sine', 8), dg = gain(ctx), pg = gain(ctx); g.connect(pan); o.connect(dg); dg.connect(g.gain); o.connect(pg); pg.connect(pan.pan); return { input: g, output: pan, stop: function () { o.stop(); }, set: function (q) { var d = q.depth / 100; sv(o.frequency, q.freq); o.type = shapeName(q.shape); sv(g.gain, 1 - d / 2); sv(dg.gain, d / 2); sv(pg.gain, q.pan / 100); } }; } });

  var CC_PRESETS = [null, [1, 0, 0, 1], [0.5, 0.5, 0.5, 0.5], [0, 1, 1, 0], [1, 0, 1, 0], [0, 1, 0, 1], [0.5, 0.5, 0.5, -0.5], [1, 1, 1, -1]];
  fx({ id: 'vg_chconv', name: 'Channel Converter', cat: VG, mix: false, params: [SEL('preset', 'Preset', ['Custom (sliders)', 'Stereo (pass-through)', 'Mono (L+R)', 'Swap Left/Right', 'Left to Both', 'Right to Both', 'Mid/Side Encode', 'Mid/Side Decode'], 0), P('ll', 'Left ← Left', -100, 100, 1, 100, '%'), P('lr', 'Left ← Right', -100, 100, 1, 0, '%'), P('rl', 'Right ← Left', -100, 100, 1, 0, '%'), P('rr', 'Right ← Right', -100, 100, 1, 100, '%')],
    build: function (ctx) {
      var inp = gain(ctx), sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2), ll = gain(ctx), lr = gain(ctx), rl = gain(ctx), rr = gain(ctx);
      inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.connect(sp);
      sp.connect(ll, 0); sp.connect(lr, 1); sp.connect(rl, 0); sp.connect(rr, 1); ll.connect(mg, 0, 0); lr.connect(mg, 0, 0); rl.connect(mg, 0, 1); rr.connect(mg, 0, 1);
      return { input: inp, output: mg, set: function (q) { var m = CC_PRESETS[q.preset | 0] || [q.ll / 100, q.lr / 100, q.rl / 100, q.rr / 100]; sv(ll.gain, m[0]); sv(lr.gain, m[1]); sv(rl.gain, m[2]); sv(rr.gain, m[3]); } };
    } });

  fx({ id: 'vg_declick', name: 'Click and Crackle Removal', cat: VG, mix: false, params: [P('sens', 'Sensitivity', 0, 100, 1, 55, '%')],
    build: function (ctx, p) { var w = wl(ctx, 'declick', p, ['sens']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: w.set }; } });

  fx({ id: 'vg_declip', name: 'Clipping Restoration', cat: VG, mix: false, params: [P('thr', 'Clip Threshold', -6, 0, 0.1, -0.3, 'dB'), P('out', 'Output Gain', -24, 0, 0.1, -6, 'dB')],
    build: function (ctx, p) { var w = wl(ctx, 'declip', p, ['thr', 'out']); if (!w) { var g = gain(ctx); return { input: g, output: g, set: function (q) { sv(g.gain, dB(q.out)); } }; } return { input: w.node, output: w.node, set: w.set }; } });

  fx({ id: 'vg_dither', name: 'Dither', cat: VG, mix: false, params: [P('bits', 'Bit Depth', 4, 24, 1, 16, 'bit'), SEL('shape', 'Dither / Noise Shape', ['None (truncate)', 'TPDF', 'TPDF + High-pass shaping'], 1)],
    build: function (ctx, p) { var w = wl(ctx, 'dither', p, ['bits', 'shape']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: w.set }; } });

  function flangeWah(ctx) {
    var inp = gain(ctx), out = gain(ctx), fl = gain(ctx), wa = gain(ctx);
    var d = delay(ctx, 0.05, 0.003), fb = gain(ctx), lf1 = lfoBuilder(ctx, 'sine', d.delayTime);
    inp.connect(d); d.connect(fb); fb.connect(d); d.connect(fl); fl.connect(out);
    var bp = bq(ctx, 'bandpass', 800, 5), lf2 = lfoBuilder(ctx, 'sine', bp.frequency), wg = gain(ctx, 2.2);
    inp.connect(bp); bp.connect(wg); wg.connect(wa); wa.connect(out);
    return { inp: inp, out: out, fl: fl, wa: wa, d: d, fb: fb, lf1: lf1, bp: bp, lf2: lf2, stop: function () { lf1.o.stop(); lf2.o.stop(); } };
  }
  fx({ id: 'vg_flangewah', name: 'Flange/Wah-wah', cat: VG, mixDef: 60, params: [SEL('mode', 'Effect', ['Flange', 'Wah-wah']), P('rate', 'Rate', 0.02, 10, 0.01, 0.5, 'Hz'), P('depth', 'Depth', 0, 100, 1, 60, '%'), P('feedback', 'Feedback (Flange)', -95, 95, 1, 50, '%'), P('freq', 'Center Freq (Wah)', 200, 3000, 1, 900, 'Hz'), P('q', 'Resonance (Wah)', 0.5, 20, 0.1, 5)],
    build: function (ctx) { var F = flangeWah(ctx); return { input: F.inp, output: F.out, stop: F.stop, set: function (q) { var w = (q.mode | 0) === 1, k = q.depth / 100; sv(F.fl.gain, w ? 0 : 1); sv(F.wa.gain, w ? 1 : 0); sv(F.d.delayTime, 0.0005 + 0.003 * k); sv(F.lf1.o.frequency, q.rate); sv(F.lf1.g.gain, 0.0025 * k); sv(F.fb.gain, q.feedback / 100); sv(F.bp.frequency, q.freq); sv(F.bp.Q, q.q); sv(F.lf2.o.frequency, q.rate); sv(F.lf2.g.gain, q.freq * 0.85 * k); } }; } });

  fx({ id: 'vg_gapper', name: 'Gapper/Snipper', cat: VG, mix: false, params: [SEL('mode', 'Mode', ['Gapper (insert gaps)', 'Snipper (repeat snips)']), P('interval', 'Interval', 20, 2000, 1, 250, 'ms'), P('gap', 'Gap / Snip Length', 2, 1000, 1, 60, 'ms')],
    build: function (ctx, p) { var w = wl(ctx, 'gapper', p, ['mode', 'interval', 'gap']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: w.set }; } });

  fx({ id: 'vg_graphdyn', name: 'Graphic Dynamics', cat: VG, mix: false, params: [P('threshold', 'Compress Threshold', -60, 0, 0.5, -18, 'dB'), P('ratio', 'Compress Ratio', 1, 30, 0.1, 4, ':1'), P('ethreshold', 'Expand Threshold', -96, -20, 0.5, -55, 'dB'), P('eratio', 'Expand Ratio', 1, 10, 0.1, 2, '1:'), P('attack', 'Attack', 0.1, 200, 0.1, 5, 'ms'), P('release', 'Release', 5, 2000, 1, 150, 'ms'), P('makeup', 'Output Gain', -24, 24, 0.1, 4, 'dB')],
    build: function (ctx, p) { var w = wl(ctx, 'dyn', p, ['threshold', 'ratio', 'ethreshold', 'eratio', 'attack', 'release', 'makeup']); if (!w) { var c = ctx.createDynamicsCompressor(), mk = gain(ctx); c.connect(mk); return { input: c, output: mk, set: function (q) { sv(c.threshold, q.threshold); sv(c.ratio, Math.min(20, q.ratio)); sv(c.attack, q.attack / 1000); sv(c.release, q.release / 1000); sv(mk.gain, dB(q.makeup)); } }; } return { input: w.node, output: w.node, set: w.set }; } });

  fx({ id: 'vg_mbdyn', name: 'Multi-Band Dynamics', cat: VG, mix: false, params: [P('f1', 'Low / Low-Mid', 40, 600, 1, 150, 'Hz'), P('f2', 'Low-Mid / High-Mid', 300, 4000, 1, 1200, 'Hz'), P('f3', 'High-Mid / High', 2000, 16000, 10, 6000, 'Hz'), P('t1', 'Band 1 Threshold', -60, 0, 0.5, -24, 'dB'), P('t2', 'Band 2 Threshold', -60, 0, 0.5, -22, 'dB'), P('t3', 'Band 3 Threshold', -60, 0, 0.5, -20, 'dB'), P('t4', 'Band 4 Threshold', -60, 0, 0.5, -18, 'dB'), P('g1', 'Band 1 Gain', -18, 18, 0.1, 0, 'dB'), P('g2', 'Band 2 Gain', -18, 18, 0.1, 0, 'dB'), P('g3', 'Band 3 Gain', -18, 18, 0.1, 0, 'dB'), P('g4', 'Band 4 Gain', -18, 18, 0.1, 0, 'dB'), P('ratio', 'Ratio', 1, 20, 0.1, 3, ':1'), P('attack', 'Attack', 0.1, 200, 0.1, 8, 'ms'), P('release', 'Release', 10, 1000, 1, 160, 'ms')],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx), bands = bandSplit(ctx, inp, [150, 1200, 6000]);
      var cs = bands.map(function (b) { var c = ctx.createDynamicsCompressor(), g = gain(ctx); b.out.connect(c); c.connect(g); g.connect(out); return { c: c, g: g, b: b }; });
      return { input: inp, output: out, set: function (q) {
        var f = [q.f1, q.f2, q.f3];
        cs.forEach(function (x, i) { x.b.filters.forEach(function (flt) { sv(flt.frequency, flt.type === 'highpass' ? f[i - 1] : f[i]); }); sv(x.c.threshold, q['t' + (i + 1)]); sv(x.c.ratio, q.ratio); sv(x.c.attack, q.attack / 1000); sv(x.c.release, q.release / 1000); sv(x.g.gain, dB(q['g' + (i + 1)])); });
      } };
    } });

  fx({ id: 'vg_noisered', name: 'Noise Reduction', cat: VG, mix: false, params: [P('floor', 'Noise Floor', -96, -20, 0.5, -55, 'dB'), P('reduction', 'Reduce Noise By', 0, 40, 0.5, 14, 'dB'), P('attack', 'Attack', 0.1, 50, 0.1, 3, 'ms'), P('release', 'Release', 10, 1000, 1, 140, 'ms'), P('hf', 'High-Band Emphasis', 0, 12, 0.5, 4, 'dB')],
    build: function (ctx, p) {
      var inp = gain(ctx), out = gain(ctx), bands = bandSplit(ctx, inp, [300, 2000, 6000]), ws = [];
      bands.forEach(function (b, i) { var w = wl(ctx, 'gate', { threshold: p.floor, range: -p.reduction, attack: p.attack, release: p.release, hold: 15 }, ['threshold', 'range', 'attack', 'release', 'hold']); if (w) { b.out.connect(w.node); w.node.connect(out); ws.push({ w: w, i: i }); } else b.out.connect(out); });
      return { input: inp, output: out, set: function (q) { ws.forEach(function (x) { x.w.set({ threshold: q.floor + (x.i >= 2 ? q.hf : 0) - x.i * 2, range: -q.reduction, attack: q.attack, release: q.release, hold: 15 }); }); } };
    } });

  var PEQ4 = [[1, 120, 0, 1], [2, 600, 0, 1], [3, 2500, 0, 1], [4, 8000, 0, 1]];
  fx({ id: 'vg_paraeq', name: 'Paragraphic EQ', cat: VG, mix: false, params: PEQ4.reduce(function (a, b) { var n = b[0]; return a.concat([P('f' + n, 'Band ' + n + ' Freq', 20, 20000, 1, b[1], 'Hz'), P('g' + n, 'Band ' + n + ' Gain', -24, 24, 0.1, 0, 'dB'), P('w' + n, 'Band ' + n + ' Width', 0.1, 4, 0.01, 1, 'oct')]); }, []).concat([P('out', 'Output Gain', -24, 24, 0.1, 0, 'dB')]),
    build: function (ctx) { var fs = PEQ4.map(function (b) { return bq(ctx, 'peaking', b[1], 1.4, 0); }), og = gain(ctx); chainN(fs.concat([og])); return { input: fs[0], output: og, set: function (q) { fs.forEach(function (f, i) { var n = i + 1, bw = Math.pow(2, q['w' + n]); sv(f.frequency, q['f' + n]); sv(f.gain, q['g' + n]); sv(f.Q, Math.sqrt(bw) / (bw - 1)); }); sv(og.gain, dB(q.out)); } }; } });

  fx({ id: 'vg_resfilter', name: 'Resonant Filter', cat: VG, params: [SEL('type', 'Filter Type', ['Low-pass', 'High-pass', 'Band-pass']), P('freq', 'Cutoff', 20, 20000, 1, 1200, 'Hz'), P('q', 'Resonance', 0.5, 40, 0.1, 12), P('drive', 'Drive', 0, 100, 1, 10, '%'), P('rate', 'Sweep Rate', 0, 10, 0.01, 0, 'Hz'), P('depth', 'Sweep Depth', 0, 100, 1, 50, '%')],
    build: function (ctx) { var pre = shaper(ctx), f = bq(ctx, 'lowpass', 1200, 12), out = gain(ctx, 0.6), l = lfoBuilder(ctx, 'sine', f.frequency), last = -1; chainN([pre, f, out]); return { input: pre, output: out, stop: function () { l.o.stop(); }, set: function (q) { f.type = ['lowpass', 'highpass', 'bandpass'][q.type | 0]; sv(f.frequency, q.freq); sv(f.Q, q.q); sv(l.o.frequency, Math.max(0.001, q.rate)); sv(l.g.gain, q.rate > 0 ? q.freq * 0.9 * q.depth / 100 : 0); if (q.drive !== last) { var k = 1 + q.drive / 15; pre.curve = curve(function (x) { return Math.tanh(x * k) / Math.tanh(k); }); last = q.drive; } } }; } });

  fx({ id: 'vg_simpledelay', name: 'Simple Delay', cat: VG, mixDef: 40, params: [P('time', 'Delay Time', 1, 5000, 1, 250, 'ms'), P('feedback', 'Feedback', 0, 99, 1, 30, '%'), P('wet', 'Wet Out', -60, 6, 0.5, 0, 'dB')],
    build: function (ctx) { var inp = gain(ctx), d = delay(ctx, 5.5), fb = gain(ctx), wg = gain(ctx); inp.connect(d); d.connect(fb); fb.connect(d); d.connect(wg); return { input: inp, output: wg, set: function (q) { sv(d.delayTime, q.time / 1000); sv(fb.gain, q.feedback / 100); sv(wg.gain, dB(q.wet)); } }; } });

  fx({ id: 'vg_smooth', name: 'Smooth/Enhance', cat: VG, mix: false, params: [P('amount', 'Smooth ← → Enhance', -100, 100, 1, 30, '%')],
    build: function (ctx) { var inp = gain(ctx), hs = bq(ctx, 'highshelf', 4500, null, 0), lp = bq(ctx, 'lowpass', 20000, 0.6), out = gain(ctx), hp = bq(ctx, 'highpass', 3500, 0.7), sh = shaper(ctx, function (x) { return Math.tanh(3 * x); }), eg = gain(ctx, 0); chainN([inp, hs, lp, out]); chainN([inp, hp, sh, eg, out]); return { input: inp, output: out, set: function (q) { var a = q.amount / 100; sv(hs.gain, a * 9); sv(lp.frequency, a < 0 ? 20000 - (-a) * 15000 : 20000); sv(eg.gain, a > 0 ? a * 0.25 : 0); } }; } });

  fx({ id: 'vg_trackcomp', name: 'Track Compressor', cat: VG, mix: false, params: [P('threshold', 'Threshold', -60, 0, 0.5, -20, 'dB'), P('ratio', 'Ratio', 1, 20, 0.1, 3, ':1'), P('attack', 'Attack', 0.1, 500, 0.1, 15, 'ms'), P('release', 'Release', 10, 2000, 1, 200, 'ms'), P('out', 'Output Gain', -24, 24, 0.1, 0, 'dB'), SEL('auto', 'Auto Gain Compensate', ['Off', 'On'], 1)],
    build: function (ctx) { var c = ctx.createDynamicsCompressor(), g = gain(ctx); c.connect(g); sv(c.knee, 4); return { input: c, output: g, set: function (q) { sv(c.threshold, q.threshold); sv(c.ratio, q.ratio); sv(c.attack, q.attack / 1000); sv(c.release, q.release / 1000); var auto = q.auto ? -q.threshold * (1 - 1 / q.ratio) * 0.5 : 0; sv(g.gain, dB(q.out + auto)); } }; } });

  fx({ id: 'vg_trackeq', name: 'Track EQ', cat: VG, mix: false, params: [P('lc', 'Low Cut (10 = off)', 10, 500, 1, 10, 'Hz'), P('lsf', 'Low Shelf Freq', 30, 500, 1, 100, 'Hz'), P('lsg', 'Low Shelf Gain', -18, 18, 0.1, 0, 'dB'), P('p1f', 'Peak 1 Freq', 80, 4000, 1, 400, 'Hz'), P('p1g', 'Peak 1 Gain', -18, 18, 0.1, 0, 'dB'), P('p1q', 'Peak 1 Q', 0.2, 10, 0.01, 1), P('p2f', 'Peak 2 Freq', 500, 16000, 10, 3000, 'Hz'), P('p2g', 'Peak 2 Gain', -18, 18, 0.1, 0, 'dB'), P('p2q', 'Peak 2 Q', 0.2, 10, 0.01, 1), P('hsf', 'High Shelf Freq', 2000, 18000, 10, 9000, 'Hz'), P('hsg', 'High Shelf Gain', -18, 18, 0.1, 0, 'dB'), P('hc', 'High Cut (22000 = off)', 1000, 22000, 10, 22000, 'Hz')],
    build: function (ctx) { var lc = bq(ctx, 'highpass', 10, 0.707), ls = bq(ctx, 'lowshelf', 100, null, 0), p1 = bq(ctx, 'peaking', 400, 1, 0), p2 = bq(ctx, 'peaking', 3000, 1, 0), hs = bq(ctx, 'highshelf', 9000, null, 0), hc = bq(ctx, 'lowpass', 22000, 0.707); chainN([lc, ls, p1, p2, hs, hc]); return { input: lc, output: hc, set: function (q) { sv(lc.frequency, q.lc); sv(ls.frequency, q.lsf); sv(ls.gain, q.lsg); sv(p1.frequency, q.p1f); sv(p1.gain, q.p1g); sv(p1.Q, q.p1q); sv(p2.frequency, q.p2f); sv(p2.gain, q.p2g); sv(p2.Q, q.p2q); sv(hs.frequency, q.hsf); sv(hs.gain, q.hsg); sv(hc.frequency, Math.min(q.hc, ctx.sampleRate * 0.49)); } }; } });

  fx({ id: 'vg_trackgate', name: 'Track Noise Gate', cat: VG, mix: false, params: [P('threshold', 'Threshold', -90, 0, 0.5, -40, 'dB'), P('hyst', 'Hysteresis', 0, 20, 0.5, 4, 'dB'), P('attack', 'Attack', 0.1, 100, 0.1, 1, 'ms'), P('hold', 'Hold', 0, 1000, 1, 60, 'ms'), P('release', 'Release', 5, 3000, 1, 200, 'ms'), P('range', 'Gate Floor', -90, 0, 0.5, -60, 'dB')],
    build: worklet('gate', ['threshold', 'hyst', 'attack', 'hold', 'release', 'range']) });

  fx({ id: 'vg_wavehammer', name: 'Wave Hammer', cat: VG, mix: false, params: [P('input', 'Input Gain', -12, 24, 0.1, 0, 'dB'), P('threshold', 'Compressor Threshold', -60, 0, 0.5, -16, 'dB'), P('ratio', 'Compressor Ratio', 1, 20, 0.1, 3, ':1'), P('attack', 'Attack', 0.1, 200, 0.1, 5, 'ms'), P('release', 'Release', 10, 2000, 1, 120, 'ms'), P('boost', 'Volume Maximizer Boost', 0, 24, 0.1, 6, 'dB'), P('ceiling', 'Output Ceiling', -12, 0, 0.1, -0.3, 'dB')],
    build: function (ctx) { var pre = gain(ctx), c = ctx.createDynamicsCompressor(), boost = gain(ctx), lim = ctx.createDynamicsCompressor(), clip = shaper(ctx, null, '4x'), last = null; chainN([pre, c, boost, lim, clip]); sv(lim.ratio, 20); sv(lim.knee, 0); sv(lim.attack, 0.001); sv(lim.release, 0.05); return { input: pre, output: clip, set: function (q) { sv(pre.gain, dB(q.input)); sv(c.threshold, q.threshold); sv(c.ratio, q.ratio); sv(c.attack, q.attack / 1000); sv(c.release, q.release / 1000); sv(boost.gain, dB(q.boost)); sv(lim.threshold, q.ceiling - 1); if (q.ceiling !== last) { var t = dB(q.ceiling); clip.curve = curve(function (x) { return clamp(x, -t, t); }); last = q.ceiling; } } }; } });

  fx({ id: 'vg_pitchrt', name: 'Pitch Shift (Real-time)', cat: VG, params: [P('semis', 'Semitones', -24, 24, 0.01, 5, 'st'), P('cents', 'Fine Tune', -100, 100, 1, 0, 'ct'), P('window', 'Window Size', 20, 150, 1, 60, 'ms')],
    build: function (ctx, p) { var w = wl(ctx, 'pitch', p, ['semis', 'cents', 'window']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: w.set }; } });

  /* =================== ExpressFX-style quick effects (+10) =================== */
  fx({ id: 'xf_restore', name: 'ExpressFX Audio Restoration', cat: XF, mix: false, params: [SEL('preset', 'Preset', ['Light Clean-up', 'Medium Clean-up', 'Heavy Clean-up', 'Clicks Only', 'Hiss Only']), P('amount', 'Amount', 0, 100, 1, 60, '%')],
    build: function (ctx) {
      var inp = gain(ctx), out = gain(ctx), dc = wl(ctx, 'declick', { sens: 50 }, ['sens']), lp = bq(ctx, 'lowpass', 4000, 0.5), hp = bq(ctx, 'highpass', 4000, 0.5), gt = wl(ctx, 'gate', { threshold: -55, range: -12, attack: 2, release: 160, hold: 20 }, ['threshold', 'range', 'attack', 'release', 'hold']);
      var mid = dc ? dc.node : gain(ctx); inp.connect(mid); mid.connect(lp); lp.connect(out); mid.connect(hp); if (gt) { hp.connect(gt.node); gt.node.connect(out); } else hp.connect(out);
      return { input: inp, output: out, set: function (q) { var a = q.amount / 100, P2 = [[45, -58, 8], [60, -52, 14], [80, -46, 24], [75, -120, 0], [0, -50, 18]][q.preset | 0]; if (dc) dc.set({ sens: P2[0] * a + (q.preset === 4 ? 0 : 10) }); if (gt) gt.set({ threshold: P2[1], range: -P2[2] * a, attack: 2, release: 160, hold: 20 }); } };
    } });

  var XCH = [[0.6, 2.5, 18], [0.35, 4, 24], [0.9, 7, 14], [0.25, 2, 30]];
  fx({ id: 'xf_chorus', name: 'ExpressFX Chorus', cat: XF, params: [SEL('preset', 'Preset', ['Subtle', 'Wide Stereo', 'Deep', 'Vintage Slow']), P('amount', 'Amount', 0, 200, 1, 100, '%')], mixDef: 55,
    build: function (ctx) { var inp = gain(ctx), out = gain(ctx), vs = []; [-0.8, 0.8].forEach(function (pn, i) { var d = delay(ctx, 0.1, 0.02), pan = ctx.createStereoPanner(), l = lfoBuilder(ctx, 'sine', d.delayTime); pan.pan.value = pn; chainN([inp, d, pan, out]); vs.push({ d: d, l: l, i: i }); }); return { input: inp, output: out, stop: function () { vs.forEach(function (v) { v.l.o.stop(); }); }, set: function (q) { var P2 = XCH[q.preset | 0], a = q.amount / 100; vs.forEach(function (v) { sv(v.d.delayTime, (P2[2] + v.i * 3) / 1000); sv(v.l.o.frequency, P2[0] * (1 + v.i * 0.2)); sv(v.l.g.gain, P2[1] * a / 1000); }); } }; } });

  fx({ id: 'xf_delay', name: 'ExpressFX Delay', cat: XF, mixDef: 35, params: [SEL('preset', 'Preset', ['Slapback', '1/8 Note', '1/4 Note', 'Dotted 1/8', 'Long Echo', 'Ping-Pong 1/4']), P('bpm', 'Tempo', 40, 240, 1, 120, 'BPM'), P('feedback', 'Repeats', 0, 95, 1, 40, '%')],
    build: function (ctx) { var inp = gain(ctx), mono = gain(ctx), dl = delay(ctx, 3), dr = delay(ctx, 3), fbl = gain(ctx), fbr = gain(ctx), x1 = gain(ctx), x2 = gain(ctx), mg = ctx.createChannelMerger(2), lp = bq(ctx, 'lowpass', 7000, 0.7); mono.channelCount = 1; mono.channelCountMode = 'explicit'; inp.connect(lp); lp.connect(mono); mono.connect(dl); mono.connect(dr); dl.connect(fbl); fbl.connect(dl); dr.connect(fbr); fbr.connect(dr); dl.connect(x1); x1.connect(dr); dl.connect(mg, 0, 0); dr.connect(mg, 0, 1); return { input: inp, output: mg, set: function (q) { var beat = 60 / q.bpm, pr = q.preset | 0, t = [0.11, beat / 2, beat, beat * 0.75, 0.6, beat][pr], f = q.feedback / 100, pp = pr === 5; sv(dl.delayTime, t); sv(dr.delayTime, pp ? t : t * 1.01); sv(fbl.gain, pr === 0 ? 0 : pp ? 0 : f); sv(fbr.gain, pr === 0 ? 0 : pp ? f : f); sv(x1.gain, pp ? 1 : 0); } }; } });

  var XDIST = [[1.5, 6000, -2, 0], [4, 4500, -6, 0], [12, 3800, -10, 0], [30, 3000, -14, 1], [8, 1800, -6, 2]];
  fx({ id: 'xf_distortion', name: 'ExpressFX Distortion', cat: XF, params: [SEL('preset', 'Preset', ['Warm Saturation', 'Crunch', 'Heavy', 'Fuzz Box', 'Broken Speaker']), P('amount', 'Drive', 0, 200, 1, 100, '%'), P('level', 'Output Level', -24, 12, 0.1, 0, 'dB')],
    build: function (ctx) { var hp = bq(ctx, 'highpass', 70, 0.7), sh = shaper(ctx), lp = bq(ctx, 'lowpass', 5000, 0.8), pk = bq(ctx, 'peaking', 1200, 1.2, 0), out = gain(ctx), last = ''; chainN([hp, sh, lp, pk, out]); return { input: hp, output: out, set: function (q) { var P2 = XDIST[q.preset | 0], k = 1 + P2[0] * q.amount / 100, ty = P2[3], key = q.preset + '|' + q.amount; if (key !== last) { sh.curve = curve(ty === 1 ? function (x) { var y = x * k; return y > 0 ? Math.min(1, y) : Math.max(-0.5, y); } : ty === 2 ? function (x) { return clamp(Math.sin(x * k) * 1.2, -0.7, 0.9); } : function (x) { return Math.tanh(x * k) / Math.tanh(k); }); last = key; } sv(lp.frequency, P2[1]); sv(pk.gain, ty === 2 ? 9 : 0); sv(out.gain, dB(P2[2] + q.level)); } }; } });

  var XDYN = [[-18, 2, 30, 300, 2], [-22, 3.5, 6, 140, 4], [-16, 4, 2, 80, 3], [-24, 6, 3, 200, 7], [-6, 20, 0.5, 60, 4]];
  fx({ id: 'xf_dynamics', name: 'ExpressFX Dynamics', cat: XF, mix: false, params: [SEL('preset', 'Preset', ['Gentle Leveling', 'Vocal Compressor', 'Punchy Drums', 'Broadcast', 'Limiter']), P('amount', 'Amount', 0, 200, 1, 100, '%')],
    build: function (ctx) { var c = ctx.createDynamicsCompressor(), g = gain(ctx); c.connect(g); return { input: c, output: g, set: function (q) { var P2 = XDYN[q.preset | 0], a = q.amount / 100; sv(c.threshold, Math.max(-60, P2[0] * a)); sv(c.ratio, 1 + (P2[1] - 1) * Math.min(a, 1.5)); sv(c.attack, P2[2] / 1000); sv(c.release, P2[3] / 1000); sv(c.knee, 6); sv(g.gain, dB(P2[4] * a)); } }; } });

  var XEQ = [[0, 0, 0], [7, 0, -1], [-1, 0, 6], [-2, 4, 2], [3, -1, -3], [-6, 1, 3], [6, -3, 5]];
  fx({ id: 'xf_eq', name: 'ExpressFX Equalization', cat: XF, mix: false, params: [SEL('preset', 'Preset', ['Flat', 'Bass Boost', 'Treble Boost', 'Voice Presence', 'Warm', 'Thin / Small Speaker', 'Loudness (Smile)']), P('low', 'Low (100 Hz)', -15, 15, 0.1, 0, 'dB'), P('mid', 'Mid (1 kHz)', -15, 15, 0.1, 0, 'dB'), P('high', 'High (10 kHz)', -15, 15, 0.1, 0, 'dB')],
    build: function (ctx) { var l = bq(ctx, 'lowshelf', 100, null, 0), m = bq(ctx, 'peaking', 1000, 0.8, 0), hh = bq(ctx, 'highshelf', 10000, null, 0); chainN([l, m, hh]); return { input: l, output: hh, set: function (q) { var P2 = XEQ[q.preset | 0]; sv(l.gain, P2[0] + q.low); sv(m.gain, P2[1] + q.mid); sv(hh.gain, P2[2] + q.high); } }; } });

  var XFW = [[0, 0.25, 70, 60], [0, 0.08, 95, 85], [1, 0.6, 80, 0], [1, 3.5, 70, 0], [0, 0.15, 100, -70]];
  fx({ id: 'xf_flangewah', name: 'ExpressFX Flange/Wah-wah', cat: XF, mixDef: 60, params: [SEL('preset', 'Preset', ['Classic Flange', 'Jet Flange', 'Slow Wah', 'Fast Wah', 'Through-Zero Flange']), P('speed', 'Speed', 10, 400, 1, 100, '%')],
    build: function (ctx) { var F = flangeWah(ctx); return { input: F.inp, output: F.out, stop: F.stop, set: function (q) { var P2 = XFW[q.preset | 0], w = P2[0] === 1, r = P2[1] * q.speed / 100, k = P2[2] / 100; sv(F.fl.gain, w ? 0 : 1); sv(F.wa.gain, w ? 1 : 0); sv(F.d.delayTime, 0.0005 + 0.003 * k); sv(F.lf1.o.frequency, r); sv(F.lf1.g.gain, 0.0025 * k); sv(F.fb.gain, P2[3] / 100); sv(F.bp.frequency, 900); sv(F.bp.Q, 6); sv(F.lf2.o.frequency, r); sv(F.lf2.g.gain, 800 * k); } }; } });

  var XGT = [[0, 8, 60, 300, -24], [0, 0.5, 20, 60, -80], [0, 2, 80, 220, -40], [0, 0.2, 10, 90, -70]];
  fx({ id: 'xf_gate', name: 'ExpressFX Noise Gate', cat: XF, mix: false, params: [SEL('preset', 'Preset', ['Soft Gate', 'Tight Gate', 'Vocal Gate', 'Drum Gate']), P('threshold', 'Threshold', -90, 0, 0.5, -45, 'dB')],
    build: function (ctx, p) { var w = wl(ctx, 'gate', { threshold: p.threshold }, ['threshold', 'attack', 'hold', 'release', 'range']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: function (q) { var P2 = XGT[q.preset | 0]; w.set({ threshold: q.threshold, attack: P2[1], hold: P2[2], release: P2[3], range: P2[4] }); } }; } });

  var XRV = [['room', 0.5, 5], ['room', 0.9, 8], ['hall', 1.8, 15], ['hall', 3.2, 25], ['hall', 4.5, 45], ['cathedral', 7, 60]];
  fx({ id: 'xf_reverb', name: 'ExpressFX Reverb', cat: XF, mixDef: 30, params: [SEL('room', 'Room', ['Small Room', 'Studio', 'Medium Hall', 'Large Hall', 'Arena', 'Cathedral'], 2), P('bright', 'Brightness', 0, 100, 1, 60, '%')],
    build: function (ctx) { var pre = delay(ctx, 1, 0), conv = ctx.createConvolver(), hp = bq(ctx, 'highpass', 90, 0.7), last = ''; chainN([pre, conv, hp]); return { input: pre, output: hp, set: function (q) { var R = XRV[q.room | 0], damp = 1500 + q.bright / 100 * 12000, key = (q.room | 0) + '|' + Math.round(damp); sv(pre.delayTime, R[2] / 1000); if (key !== last) { conv.buffer = makeIR(ctx, R[0], R[1], damp); last = key; } } }; } });

  fx({ id: 'xf_stutter', name: 'ExpressFX Stutter', cat: XF, mix: false, params: [P('bpm', 'Tempo', 40, 240, 1, 120, 'BPM'), SEL('divsel', 'Segment', ['1/4', '1/8', '1/16', '1/32'], 1), P('repeats', 'Repeats per Segment', 2, 16, 1, 4), P('amount', 'Stutter Probability', 0, 100, 1, 50, '%')],
    build: function (ctx, p) { var conv = function (q) { return { bpm: q.bpm, div: [4, 8, 16, 32][q.divsel | 0], repeats: q.repeats, amount: q.amount }; }; var n = wnode(ctx, 'stutter', conv(p)); if (!n) return passNode(ctx); return { input: n, output: n, set: function (q) { n.port.postMessage(conv(q)); } }; } });

  /* =================== Vocoders (+4) =================== */
  var VC = 'Vocoder';
  var NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var CHORDS = ['Single Note', 'Octaves', 'Fifth', 'Power (1-5-8)', 'Major', 'Minor', 'Sus4', 'Major 7', 'Minor 7', 'Add 9', 'Diminished'];
  var PSRC = ['Fixed Note / Chord', 'Follow Voice Pitch', 'Follow Voice + Scale (Robot Tune)'];
  var SCALES = ['Chromatic', 'Major', 'Minor', 'Pentatonic', 'Blues', 'Dorian'];
  var ENG = { bands: 32, order: 2, fmin: 100, fmax: 8000, width: 1, dist: 0, attack: 4, release: 60, formant: 0, emph: 0.5, unvoiced: 0.4, gate: -60, panmode: 0, stwidth: 0.5,
    carrier: 0, pw: 0.5, detune: 25, root: 0, oct: 3, chord: 0, pmode: 0, transpose: 0, scale: 0, glide: 30, sub: 0, drive: 0, crush: 0, ring: 0, ringf: 30, fwob: 0, fwobrate: 2,
    freeze: 0, vib: 0, vibrate: 5, outgain: 0 };
  function vocoderFallback(ctx, conv, p) { // 16-band native Web Audio vocoder when AudioWorklet is unavailable
    var inp = gain(ctx), out = gain(ctx, 6), o = osc(ctx, 'sawtooth', 130), NB = 16, cbs = [];
    for (var i = 0; i < NB; i++) {
      var f = 120 * Math.pow(60, i / (NB - 1)), mb = bq(ctx, 'bandpass', f, 5), rect = shaper(ctx, function (x) { return Math.abs(x); }, 'none'), lp = bq(ctx, 'lowpass', 25, 0.5), cb = bq(ctx, 'bandpass', f, 5), vca = gain(ctx, 0);
      inp.connect(mb); mb.connect(rect); rect.connect(lp); o.connect(cb); cb.connect(vca); lp.connect(vca.gain); vca.connect(out); cbs.push({ cb: cb, f: f });
    }
    function apply(e) { sv(o.frequency, 440 * Math.pow(2, ((e.root | 0) + 12 * (e.oct + 1) + (e.transpose || 0) - 69) / 12)); var r = Math.pow(2, (e.formant || 0) / 12); cbs.forEach(function (c) { sv(c.cb.frequency, Math.min(c.f * r, ctx.sampleRate * 0.45)); }); sv(out.gain, 6 * dB(e.outgain || 0)); }
    apply(Object.assign({}, ENG, conv(p)));
    return { input: inp, output: out, stop: function () { try { o.stop(); } catch (er) { } }, set: function (q) { apply(Object.assign({}, ENG, conv(q))); } };
  }
  function vocoderBuild(conv) {
    return function (ctx, p) {
      var n = wnode(ctx, 'vocoder', Object.assign({}, ENG, conv(p)));
      if (!n) return vocoderFallback(ctx, conv, p);
      return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, ENG, conv(q))); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
    };
  }

  // 1) BananaV Vocoder — every engine control exposed
  fx({ id: 'vocoder', name: 'Vocoder', cat: VC, params: [
    SEL('carrier', 'Carrier Synth', ['Saw', 'Supersaw (7 voices)', 'Pulse / PWM', 'Buzz (pulse train)', 'Noise (whisper)', 'Saw + Noise']),
    SEL('pmode', 'Carrier Pitch', PSRC), SEL('root', 'Note / Key', NOTES), P('oct', 'Octave', 1, 6, 1, 3), SEL('chord', 'Chord', CHORDS),
    P('transpose', 'Transpose', -24, 24, 1, 0, 'st'), SEL('scale', 'Scale (Robot Tune)', SCALES), P('glide', 'Glide', 0, 500, 1, 30, 'ms'),
    P('bands', 'Bands', 4, 100, 1, 32), P('order', 'Filter Order (Sharpness)', 1, 4, 1, 2), SEL('dist', 'Band Spacing', ['Logarithmic', 'Linear', 'Mel (speech)']),
    P('fmin', 'Lowest Band', 40, 1000, 1, 100, 'Hz'), P('fmax', 'Highest Band', 2000, 16000, 10, 8000, 'Hz'), P('width', 'Band Width', 0.25, 4, 0.01, 1, '×'),
    P('attack', 'Envelope Attack', 0.1, 100, 0.1, 4, 'ms'), P('release', 'Envelope Release', 5, 1000, 1, 60, 'ms'),
    P('formant', 'Formant Shift', -24, 24, 0.1, 0, 'st'), P('emph', 'HF Emphasis', 0, 100, 1, 50, '%'), P('unvoiced', 'Unvoiced / Sibilance', 0, 100, 1, 40, '%'),
    P('gate', 'Gate Threshold', -90, -10, 1, -60, 'dB'), SEL('panmode', 'Band Panning', ['Mono', 'Alternate L/R', 'Low → High Spread', 'Random']), P('stwidth', 'Stereo Width', 0, 100, 1, 50, '%'),
    P('detune', 'Supersaw Detune', 0, 100, 1, 25, 'cents'), P('pw', 'Pulse Width', 5, 95, 1, 50, '%'), P('sub', 'Sub Oscillator', 0, 100, 1, 0, '%'), P('drive', 'Carrier Drive', 0, 100, 1, 0, '%'),
    P('vib', 'Vibrato Depth', 0, 100, 1, 0, 'cents'), P('vibrate', 'Vibrato Rate', 0.1, 12, 0.1, 5, 'Hz'), SEL('freeze', 'Freeze Spectrum', ['Off', 'On']), P('outgain', 'Output Gain', -24, 24, 0.1, 0, 'dB')],
    build: vocoderBuild(function (q) { return { carrier: q.carrier, pmode: q.pmode, root: q.root, oct: q.oct, chord: q.chord, transpose: q.transpose, scale: q.scale, glide: q.glide,
      bands: q.bands, order: q.order, dist: q.dist, fmin: q.fmin, fmax: q.fmax, width: q.width, attack: q.attack, release: q.release, formant: q.formant, emph: q.emph / 100, unvoiced: q.unvoiced / 100,
      gate: q.gate, panmode: q.panmode, stwidth: q.stwidth / 100, detune: q.detune, pw: q.pw / 100, sub: q.sub / 100, drive: q.drive / 100, vib: q.vib, vibrate: q.vibrate, freeze: q.freeze, outgain: q.outgain }; }) });

  // 2) IL Vocodex-style — up to 100 bands, filter order, band distribution, pan distribution
  fx({ id: 'il_vocodex', name: 'IL Vocodex (VST-style)', cat: VC, params: [
    P('bands', 'Bands', 4, 100, 1, 50), P('order', 'Order', 1, 4, 1, 2), SEL('dist', 'Band Distribution', ['Logarithmic', 'Linear', 'Mel']),
    P('fmin', 'Freq Min', 40, 1000, 1, 80, 'Hz'), P('fmax', 'Freq Max', 2000, 16000, 10, 12000, 'Hz'), P('width', 'Band Width', 0.25, 4, 0.01, 1.2, '×'),
    P('attack', 'Env Attack', 0.1, 100, 0.1, 2, 'ms'), P('release', 'Env Release', 5, 1000, 1, 45, 'ms'), P('formant', 'Formant', -24, 24, 0.1, 0, 'st'),
    P('unvoiced', 'Unvoiced', 0, 100, 1, 50, '%'), P('gate', 'Gate', -90, -10, 1, -55, 'dB'),
    SEL('panmode', 'Pan Distribution', ['Center', 'Alternating', 'Spread', 'Random'], 1), P('stwidth', 'Stereo Width', 0, 100, 1, 70, '%'),
    SEL('carrier', 'Synth Carrier', ['Saw', 'Supersaw', 'Square', 'Buzz', 'Noise', 'Saw + Noise'], 1), SEL('pmode', 'Carrier Pitch', PSRC), SEL('root', 'Note', NOTES), P('oct', 'Octave', 1, 6, 1, 3), SEL('chord', 'Chord', CHORDS, 4),
    P('transpose', 'Transpose', -24, 24, 1, 0, 'st'), P('emph', 'Carrier HF Boost', 0, 100, 1, 60, '%'), P('outgain', 'Main Level', -24, 24, 0.1, 0, 'dB')],
    build: vocoderBuild(function (q) { return { bands: q.bands, order: q.order, dist: q.dist, fmin: q.fmin, fmax: q.fmax, width: q.width, attack: q.attack, release: q.release, formant: q.formant,
      unvoiced: q.unvoiced / 100, gate: q.gate, panmode: q.panmode, stwidth: q.stwidth / 100, carrier: q.carrier, pmode: q.pmode, root: q.root, oct: q.oct, chord: q.chord, transpose: q.transpose,
      emph: q.emph / 100, outgain: q.outgain, detune: 22, glide: 20 }; }) });

  // 3) Orange Vocoder-style — algorithm presets around a warm built-in synth
  var ORANGE = [
    { bands: 24, order: 2, width: 1, attack: 3, release: 50 },                                                   // Classic
    { bands: 12, order: 2, width: 1.05, attack: 6, release: 70, drive: 0.25, fmin: 140, fmax: 6000, emphK: 0.6 },              // Vintage analog
    { bands: 48, order: 3, width: 0.9, attack: 1, release: 25, fmin: 80, fmax: 7000, emphK: 1.5 },                 // Talkbox
    { bands: 40, order: 2, width: 0.8, attack: 2, release: 35 },                                                   // Formant filter
    { bands: 20, order: 2, width: 1, attack: 2, release: 30, carrier: 3, pmode: 0, chord: 0 },                     // Robot
    { bands: 32, order: 2, width: 1, attack: 3, release: 60, carrier: 4 },                                         // Whisper
    { bands: 28, order: 2, width: 1.1, attack: 4, release: 120, carrier: 1, panmode: 2, vib: 14, detuneK: 1.6 },    // Choir
    { bands: 64, order: 3, width: 1, attack: 2, release: 40, fmax: 12000 }];                                       // Hi-Fi
  fx({ id: 'orange_vocoder', name: 'Orange Vocoder (VST-style)', cat: VC, params: [
    SEL('algo', 'Algorithm', ['Classic (24 bands)', 'Vintage Analog (12 bands)', 'Talkbox', 'Formant Filter (40 bands)', 'Robot (monotone)', 'Whisper', 'Choir Ensemble', 'Hi-Fi (64 bands)']),
    SEL('synth', 'Synth Waveform', ['Saw', 'Supersaw', 'Square', 'Buzz', 'Noise']), SEL('pmode', 'Pitch Source', PSRC), SEL('root', 'Note / Key', NOTES), P('oct', 'Octave', 1, 6, 1, 3),
    SEL('chord', 'Chord', CHORDS), SEL('scale', 'Scale', SCALES), P('glide', 'Glide', 0, 500, 1, 40, 'ms'), P('formant', 'Formant', -24, 24, 0.1, 0, 'st'),
    P('bright', 'Brightness', 0, 100, 1, 50, '%'), P('speed', 'Envelope Speed', 25, 400, 1, 100, '%'), P('ensemble', 'Ensemble', 0, 100, 1, 20, '%'),
    P('noise', 'Noise (Unvoiced)', 0, 100, 1, 35, '%'), SEL('freeze', 'Freeze', ['Off', 'On']), P('outgain', 'Output', -24, 24, 0.1, 0, 'dB')],
    build: vocoderBuild(function (q) { var A = ORANGE[q.algo | 0] || ORANGE[0], sp = 100 / Math.max(25, q.speed), ens = q.ensemble / 100;
      return { bands: A.bands, order: A.order, width: A.width, fmin: A.fmin || 100, fmax: A.fmax || 9000, attack: A.attack * sp, release: A.release * sp,
        carrier: A.carrier != null ? A.carrier : (q.synth | 0), pmode: A.pmode != null ? A.pmode : q.pmode, chord: A.chord != null ? A.chord : q.chord, root: q.root, oct: q.oct, scale: q.scale, glide: q.glide,
        formant: q.formant, emph: Math.min(1, q.bright / 100 * (A.emphK || 1)), drive: A.drive || 0, detune: 8 + ens * 40 * (A.detuneK || 1),
        panmode: A.panmode != null ? A.panmode : (ens > 0 ? 2 : 0), stwidth: A.panmode != null ? 0.9 : ens, vib: (A.vib || 0) + ens * 6, vibrate: 5,
        unvoiced: q.noise / 100, freeze: q.freeze, outgain: q.outgain, gate: -58 }; }) });

  // 4) tb_gruhbelum-style — growling / gritty character vocoder
  var GRUH = [
    { carrier: 0, bands: 20, order: 2, attack: 2, release: 40 },                                                        // Gruh (growl)
    { carrier: 3, bands: 24, order: 2, attack: 2, release: 35, formant: -5 },                                           // Belum (deep robot)
    { carrier: 2, pw: 0.2, bands: 16, order: 2, attack: 1, release: 30, crush: 0.45, ring: 0.3, ringf: 55 },            // Grind
    { carrier: 4, bands: 40, order: 2, attack: 5, release: 110, formant: 4, panmode: 3, stwidth: 1, unvoiced: 0.6 },     // Ghost
    { carrier: 0, bands: 32, order: 3, attack: 2, release: 45, formant: 3, ring: 0.75, ringf: 140 }];                    // Metal throat
  fx({ id: 'tb_gruhbelum', name: 'tb_gruhbelum (VST-style)', cat: VC, params: [
    SEL('mode', 'Character', ['Gruh (Growl)', 'Belum (Deep Robot)', 'Grind', 'Ghost', 'Metal Throat']),
    P('growl', 'Growl (Drive)', 0, 100, 1, 55, '%'), P('sub', 'Sub Rumble', 0, 100, 1, 40, '%'), P('crush', 'Crush', 0, 100, 1, 0, '%'),
    P('wobble', 'Wobble Depth', 0, 12, 0.1, 2.5, 'st'), P('wobrate', 'Wobble Rate', 0.1, 20, 0.1, 5, 'Hz'), P('formant', 'Throat (Formant)', -24, 24, 0.1, -3, 'st'),
    SEL('pmode', 'Pitch Source', PSRC, 1), SEL('root', 'Note / Key', NOTES), P('oct', 'Octave', 1, 6, 1, 3), P('transpose', 'Transpose', -24, 24, 1, -12, 'st'),
    P('bite', 'Bite (Envelope Speed)', 25, 400, 1, 100, '%'), P('gate', 'Gate', -90, -10, 1, -50, 'dB'), P('outgain', 'Output', -24, 24, 0.1, 0, 'dB')],
    build: vocoderBuild(function (q) { var G = GRUH[q.mode | 0] || GRUH[0], sp = 100 / Math.max(25, q.bite);
      return { carrier: G.carrier, pw: G.pw || 0.5, bands: G.bands, order: G.order, attack: G.attack * sp, release: G.release * sp, fmin: 70, fmax: 7500, width: 1.1, emph: 0.55,
        drive: q.growl / 100, sub: q.sub / 100, crush: Math.min(1, q.crush / 100 + (G.crush || 0)), ring: G.ring || 0, ringf: G.ringf || 30,
        fwob: q.wobble, fwobrate: q.wobrate, formant: q.formant + (G.formant || 0), panmode: G.panmode || 0, stwidth: G.stwidth || 0.3, unvoiced: G.unvoiced != null ? G.unvoiced : 0.3,
        pmode: q.pmode, root: q.root, oct: q.oct, transpose: q.transpose, scale: 0, glide: 25, gate: q.gate, outgain: q.outgain }; }) });



  /* ---------------- VST Plug-ins: Buffer Overdrive (DFX Buffer Override) & Octaver12B ---------------- */
  function bufferOverrideProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var B = this.bo;
    if (!B) {
      var cap = Math.max(4096, Math.ceil(sr * 2));
      B = this.bo = {
        cap: cap,
        b0: new Float32Array(cap), b1: new Float32Array(cap),
        wp: 0, segPos: 0, segLen: 1024, subLen: 256,
        divPh: 0, sizePh: 0, divSh: 0, sizeSh: 0, seed: 13579
      };
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    function lfoVal(shape, ph, sh) {
      var u = ph - Math.floor(ph);
      switch (shape | 0) {
        case 0: return Math.sin(u * PI2);
        case 1: return u < 0.25 ? u * 4 : u < 0.75 ? 2 - u * 4 : u * 4 - 4;
        case 2: return u < 0.5 ? 1 : -1;
        case 3: return u * 2 - 1;
        case 4: return 1 - u * 2;
        case 5: return Math.pow(u, 3) * 2 - 1;
        default: return sh;
      }
    }
    var tempo = Math.max(40, Math.min(300, p.tempo || 120));
    var baseMs = p.tempoSync ? (60000 / tempo) * Math.max(0.0625, Math.min(2, (p.sizeMs || 333.3) / 500)) : Math.max(1, Math.min(1000, p.sizeMs || 333.3));
    var baseDiv = Math.max(1, Math.min(64, p.divisor || 7));
    var dRate = p.divLfoSync ? (tempo / 60) * Math.max(0.125, (p.divLfoRate || 3.33) / 4) : Math.max(0.05, p.divLfoRate || 3.33);
    var sRate = p.sizeLfoSync ? (tempo / 60) * Math.max(0.125, (p.sizeLfoRate || 7) / 4) : Math.max(0.05, p.sizeLfoRate || 7);
    var dDep = Math.max(0, Math.min(1, (p.divLfoDepth || 0) / 100));
    var sDep = Math.max(0, Math.min(1, (p.sizeLfoDepth || 0) / 100));
    var smFrac = Math.max(0, Math.min(0.48, ((p.smooth == null ? 7 : p.smooth) / 100) * 0.48));
    var interrupt = !!p.interrupt;
    var cap = B.cap;
    for (var i = 0; i < n; i++) {
      var prevDp = B.divPh, prevSp = B.sizePh;
      B.divPh = (B.divPh + dRate / sr) % 1;
      B.sizePh = (B.sizePh + sRate / sr) % 1;
      if (B.divPh < prevDp) { B.seed = (B.seed * 1103515245 + 12345) & 0x7fffffff; B.divSh = (B.seed / 0x3fffffff) - 1; }
      if (B.sizePh < prevSp) { B.seed = (B.seed * 1103515245 + 12345) & 0x7fffffff; B.sizeSh = (B.seed / 0x3fffffff) - 1; }
      var in0 = x0[i], in1 = x1[i];
      B.b0[B.wp] = in0; B.b1[B.wp] = in1;
      if (B.segPos === 0) {
        var modSize = baseMs * (1 + sDep * 0.75 * lfoVal(p.sizeLfoShape, B.sizePh, B.sizeSh));
        var modDiv = baseDiv * (1 + dDep * 0.85 * lfoVal(p.divLfoShape, B.divPh, B.divSh));
        modSize = Math.max(1, Math.min(1000, modSize));
        modDiv = Math.max(1, Math.min(64, modDiv));
        B.segLen = Math.max(32, Math.min(cap - 1, Math.round(modSize * sr / 1000)));
        B.subLen = Math.max(8, Math.floor(B.segLen / modDiv));
        B.startWp = B.wp;
      }
      var posInSub = B.segPos % B.subLen;
      if (interrupt && B.segPos < B.subLen) {
        y0[i] = in0; y1[i] = in1;
      } else {
        var rp = (B.startWp - B.subLen + posInSub + cap) % cap;
        var env = 1;
        var fadeN = Math.max(1, Math.floor(B.subLen * smFrac));
        if (fadeN > 1) {
          if (posInSub < fadeN) env = 0.5 - 0.5 * Math.cos(Math.PI * posInSub / fadeN);
          else if (posInSub > B.subLen - fadeN) env = 0.5 - 0.5 * Math.cos(Math.PI * (B.subLen - posInSub) / fadeN);
        }
        y0[i] = B.b0[rp] * env;
        y1[i] = B.b1[rp] * env;
      }
      B.wp = (B.wp + 1) % cap;
      B.segPos++;
      if (B.segPos >= B.segLen) B.segPos = 0;
    }
  }

  function octaver12bProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length;
    var O = this.oct;
    if (!O) {
      var cap = Math.max(8192, Math.ceil(sr * 0.2));
      O = this.oct = {
        cap: cap, b0: new Float32Array(cap), b1: new Float32Array(cap), wp: 0,
        dPh: 0, uPh: 0, win: Math.max(512, Math.round(sr * 0.045))
      };
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var inG = Math.max(0, Math.min(1.5, (p.inLvl == null ? 80 : p.inLvl) / 100));
    var dnG = Math.max(0, Math.min(1.5, (p.octDown == null ? 55 : p.octDown) / 100));
    var upG = Math.max(0, Math.min(1.5, (p.octUp == null ? 30 : p.octUp) / 100));
    var mode = p.mode | 0;
    var cap = O.cap, W = O.win;
    function readLin(buf, pos) {
      var p0 = ((pos % cap) + cap) % cap;
      var j = p0 | 0, f = p0 - j, j1 = (j + 1) % cap;
      return buf[j] + (buf[j1] - buf[j]) * f;
    }
    function winFn(ph) {
      if (mode === 2) return ph < 0.08 ? ph / 0.08 : ph > 0.92 ? (1 - ph) / 0.08 : 1;
      return 0.5 - 0.5 * Math.cos(Math.PI * 2 * ph);
    }
    for (var i = 0; i < n; i++) {
      var s0 = x0[i], s1 = x1[i];
      O.b0[O.wp] = s0; O.b1[O.wp] = s1;
      // -12 semitones (0.5x speed => phase advances by +0.5/W)
      var dP1 = O.dPh, dP2 = (O.dPh + 0.5) % 1;
      var dw1 = winFn(dP1), dw2 = winFn(dP2);
      var dr1 = O.wp - dP1 * W, dr2 = O.wp - dP2 * W;
      var dn0 = readLin(O.b0, dr1) * dw1 + readLin(O.b0, dr2) * dw2;
      var dn1 = readLin(O.b1, dr1) * dw1 + readLin(O.b1, dr2) * dw2;
      // +12 semitones (2.0x speed => phase advances by 1.0/W backwards)
      var uP1 = O.uPh, uP2 = (O.uPh + 0.5) % 1;
      var uw1 = winFn(uP1), uw2 = winFn(uP2);
      var ur1 = O.wp - (1 - uP1) * W, ur2 = O.wp - (1 - uP2) * W;
      var up0 = readLin(O.b0, ur1) * uw1 + readLin(O.b0, ur2) * uw2;
      var up1 = readLin(O.b1, ur1) * uw1 + readLin(O.b1, ur2) * uw2;
      if (mode === 1) {
        dn0 = dn0 * (0.65 + 0.35 * Math.abs(s0) * 2);
        dn1 = dn1 * (0.65 + 0.35 * Math.abs(s1) * 2);
        up0 = up0 * 0.7 + (s0 * s0 * 2 - 0.15) * 0.3;
        up1 = up1 * 0.7 + (s1 * s1 * 2 - 0.15) * 0.3;
      }
      y0[i] = Math.max(-1, Math.min(1, s0 * inG + dn0 * dnG + up0 * upG));
      y1[i] = Math.max(-1, Math.min(1, s1 * inG + dn1 * dnG + up1 * upG));
      O.wp = (O.wp + 1) % cap;
      O.dPh = (O.dPh + 0.5 / W) % 1;
      O.uPh = (O.uPh + 1.0 / W) % 1;
    }
  }

  var VST = 'VST Plug-ins';
  fx({ id: 'bufferoverdrive', name: 'Buffer Overdrive (VST)', cat: VST, ui: 'vst_bufferoverride', mixDef: 100, params: [
    P('sizeMs', 'Buffer Size', 1, 1000, 0.1, 333.3, 'ms'),
    P('divisor', 'Divisor', 1, 64, 0.01, 7.0, '×'),
    P('smooth', 'Smoothing', 0, 100, 0.1, 7.0, '%'),
    P('tempo', 'Tempo', 40, 300, 0.1, 120.0, 'BPM'),
    SEL('tempoSync', 'Buffer Tempo Sync', ['Off', 'On'], 0),
    SEL('interrupt', 'Buffer Interrupt', ['Off', 'On'], 0),
    SEL('divLfoShape', 'Divisor LFO Shape', ['Sine', 'Triangle', 'Square', 'Saw', 'Rev Saw', 'Thorn', 'S&H'], 0),
    P('divLfoRate', 'Divisor LFO Rate', 0.05, 30, 0.01, 3.33, 'Hz'),
    P('divLfoDepth', 'Divisor LFO Depth', 0, 100, 1, 3, '%'),
    SEL('divLfoSync', 'Divisor LFO Sync', ['Off', 'On'], 0),
    SEL('sizeLfoShape', 'Size LFO Shape', ['Sine', 'Triangle', 'Square', 'Saw', 'Rev Saw', 'Thorn', 'S&H'], 0),
    P('sizeLfoRate', 'Size LFO Rate', 0.05, 30, 0.01, 7.0, 'Hz'),
    P('sizeLfoDepth', 'Size LFO Depth', 0, 100, 1, 33, '%'),
    SEL('sizeLfoSync', 'Size LFO Sync', ['Off', 'On'], 0)
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'bufferoverride', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  fx({ id: 'octaver12b', name: 'Octaver12B (VST)', cat: VST, ui: 'vst_octaver12b', mix: false, params: [
    P('inLvl', 'IN (Dry)', 0, 100, 1, 80, '%'),
    P('octDown', '-12 (Octave Down)', 0, 100, 1, 55, '%'),
    P('octUp', '+12 (Octave Up)', 0, 100, 1, 30, '%'),
    SEL('mode', 'Mode', ['Smooth (Triangle)', 'Multiply (X)', 'Crisp (Square)'], 0)
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'octaver12b', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });


  function cannabisVocoderProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var C = this.cvoc;
    if (!C) {
      var N = 16;
      C = this.cvoc = {
        N: N, fqs: new Float32Array(N),
        ab: new Float32Array(N), a1: new Float32Array(N), a2: new Float32Array(N),
        ms: new Float64Array(N * 4), cs: new Float64Array(N * 4), env: new Float32Array(N),
        ph: 0, zcPrev: 0, zcCnt: 0, periodEst: sr / 140, sampCnt: 0
      };
      for (var b = 0; b < N; b++) {
        var fq = 110 * Math.pow(5500 / 110, b / (N - 1));
        C.fqs[b] = fq;
        var w = PI2 * fq / sr, al = Math.sin(w) / (2 * 5.0), a0 = 1 + al;
        C.ab[b] = al / a0; C.a1[b] = -2 * Math.cos(w) / a0; C.a2[b] = (1 - al) / a0;
      }
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var oct = Math.round(p.octave || 0), semi = Math.round(p.semitone || 0);
    var atk = Math.exp(-1 / (Math.max(1, p.attack || 25) * 0.001 * sr));
    var rel = Math.exp(-1 / (0.065 * sr));
    var orig = clamp((p.original == null ? 15 : p.original) / 100, 0, 1);
    var groove = (p.mode | 0) === 1;
    var pitchMul = Math.pow(2, oct + semi / 12);
    var N = C.N;
    for (var i = 0; i < n; i++) {
      var m = 0.5 * (x0[i] + x1[i]);
      C.sampCnt++;
      if (C.zcPrev <= 0 && m > 0) {
        if (C.sampCnt > 40 && C.sampCnt < sr / 55) C.periodEst = C.periodEst * 0.85 + C.sampCnt * 0.15;
        C.sampCnt = 0;
      }
      C.zcPrev = m;
      var f0 = clamp((sr / Math.max(40, C.periodEst)) * pitchMul, 45, 2200);
      C.ph = (C.ph + f0 / sr) % 1;
      var car = groove ? (C.ph < 0.5 ? 0.8 : -0.8) : (2 * C.ph - 1);
      var sum = 0;
      for (var b = 0; b < N; b++) {
        var b0 = C.ab[b], a1 = C.a1[b], a2 = C.a2[b], st = b * 4;
        var ym = b0 * (m - C.ms[st + 1]) - a1 * C.ms[st + 2] - a2 * C.ms[st + 3];
        C.ms[st + 1] = C.ms[st]; C.ms[st] = m; C.ms[st + 3] = C.ms[st + 2]; C.ms[st + 2] = ym;
        var am = Math.abs(ym);
        C.env[b] = am > C.env[b] ? C.env[b] * atk + am * (1 - atk) : C.env[b] * rel + am * (1 - rel);
        var yc = b0 * (car - C.cs[st + 1]) - a1 * C.cs[st + 2] - a2 * C.cs[st + 3];
        C.cs[st + 1] = C.cs[st]; C.cs[st] = car; C.cs[st + 3] = C.cs[st + 2]; C.cs[st + 2] = yc;
        sum += yc * C.env[b] * 6.5;
      }
      var wet = clamp(sum, -1, 1);
      y0[i] = clamp(x0[i] * orig + wet * (1 - orig * 0.4), -1, 1);
      y1[i] = clamp(x1[i] * orig + wet * (1 - orig * 0.4), -1, 1);
    }
  }

  function roboVoiceProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var R = this.rv;
    if (!R) {
      var N = 12;
      R = this.rv = {
        N: N, fqs: new Float32Array(N),
        ms: new Float64Array(N * 4), cs: new Float64Array(N * 4), env: new Float32Array(N),
        ph: 0, seed: 98765, lastQ: -1, ab: new Float32Array(N), a1: new Float32Array(N), a2: new Float32Array(N)
      };
      for (var b = 0; b < N; b++) R.fqs[b] = 140 * Math.pow(4800 / 140, b / (N - 1));
    }
    var bw = clamp(p.bw == null ? 3.4 : p.bw, 0.5, 10);
    if (Math.abs(bw - R.lastQ) > 0.05) {
      R.lastQ = bw;
      var Q = 1.5 + bw * 1.4;
      for (var b = 0; b < R.N; b++) {
        var w = PI2 * R.fqs[b] / sr, al = Math.sin(w) / (2 * Q), a0 = 1 + al;
        R.ab[b] = al / a0; R.a1[b] = -2 * Math.cos(w) / a0; R.a2[b] = (1 - al) / a0;
      }
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var dec = clamp(p.dec == null ? 1.4 : p.dec, 0.1, 10);
    var rel = Math.exp(-1 / (dec * 0.03 * sr)), atk = Math.exp(-1 / (0.005 * sr));
    var nzAmt = clamp((p.noise == null ? 0 : p.noise) / 10, 0, 1);
    var mode = p.mode | 0;
    var N = R.N;
    for (var i = 0; i < n; i++) {
      var m = 0.5 * (x0[i] + x1[i]);
      R.ph = (R.ph + 110 / sr) % 1;
      R.seed = (R.seed * 1103515245 + 12345) & 0x7fffffff;
      var nz = (R.seed / 0x3fffffff) - 1;
      var car = mode === 2 ? nz : mode === 1 ? (R.ph < 0.25 ? 0.9 : -0.9) : (2 * R.ph - 1);
      car = car * (1 - nzAmt) + nz * nzAmt;
      var sum = 0;
      for (var b = 0; b < N; b++) {
        var b0 = R.ab[b], a1 = R.a1[b], a2 = R.a2[b], st = b * 4;
        var ym = b0 * (m - R.ms[st + 1]) - a1 * R.ms[st + 2] - a2 * R.ms[st + 3];
        R.ms[st + 1] = R.ms[st]; R.ms[st] = m; R.ms[st + 3] = R.ms[st + 2]; R.ms[st + 2] = ym;
        var am = Math.abs(ym);
        R.env[b] = am > R.env[b] ? R.env[b] * atk + am * (1 - atk) : R.env[b] * rel + am * (1 - rel);
        var yc = b0 * (car - R.cs[st + 1]) - a1 * R.cs[st + 2] - a2 * R.cs[st + 3];
        R.cs[st + 1] = R.cs[st]; R.cs[st] = car; R.cs[st + 3] = R.cs[st + 2]; R.cs[st + 2] = yc;
        sum += yc * R.env[b] * 7.5;
      }
      var wet = clamp(sum, -1, 1);
      y0[i] = wet; y1[i] = wet;
    }
  }

  function ilFlangusProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var F = this.flg;
    if (!F) {
      var cap = Math.max(8192, Math.ceil(sr * 0.1));
      F = this.flg = { cap: cap, b0: new Float32Array(cap), b1: new Float32Array(cap), wp: 0, ph: new Float64Array(8) };
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var ord = Math.max(1, Math.min(8, Math.round(p.ord || 4)));
    var dep = clamp((p.depth == null ? 55 : p.depth) / 100, 0, 1);
    var spd = 0.08 + clamp((p.spd == null ? 35 : p.spd) / 100, 0, 1) * 4.5;
    var baseDel = 0.0005 + clamp((p.del == null ? 25 : p.del) / 100, 0, 1) * 0.015;
    var sprd = clamp((p.sprd == null ? 70 : p.sprd) / 100, 0, 1);
    var cross = clamp((p.cross == null ? 0 : p.cross) / 100, -1, 1);
    var dry = clamp((p.dry == null ? 70 : p.dry) / 100, -1, 1);
    var wet = clamp((p.wet == null ? 70 : p.wet) / 100, -1, 1);
    var cap = F.cap;
    for (var i = 0; i < n; i++) {
      var in0 = x0[i], in1 = x1[i];
      F.b0[F.wp] = in0; F.b1[F.wp] = in1;
      var sL = 0, sR = 0;
      for (var k = 0; k < ord; k++) {
        var frac = ord > 1 ? (k / (ord - 1) - 0.5) * sprd : 0;
        var rate = spd * (1 + frac * 0.8);
        F.ph[k] = (F.ph[k] + rate / sr) % 1;
        var lfoL = 0.5 + 0.5 * Math.sin(F.ph[k] * PI2);
        var lfoR = 0.5 + 0.5 * Math.sin((F.ph[k] + 0.25 * sprd) * PI2);
        var dL = (baseDel + dep * 0.008 * lfoL * (1 + frac * 0.3)) * sr;
        var dR = (baseDel + dep * 0.008 * lfoR * (1 - frac * 0.3)) * sr;
        var rpL = (F.wp - dL + cap) % cap, jL = rpL | 0, fL = rpL - jL;
        var rpR = (F.wp - dR + cap) % cap, jR = rpR | 0, fR = rpR - jR;
        sL += F.b0[jL] + (F.b0[(jL + 1) % cap] - F.b0[jL]) * fL;
        sR += F.b1[jR] + (F.b1[(jR + 1) % cap] - F.b1[jR]) * fR;
      }
      sL /= ord; sR /= ord;
      var cL = sL + sR * cross, cR = sR + sL * cross;
      y0[i] = clamp(in0 * dry + cL * wet, -1, 1);
      y1[i] = clamp(in1 * dry + cR * wet, -1, 1);
      F.wp = (F.wp + 1) % cap;
    }
  }

  function cowDelayProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var D = this.cow;
    if (!D) {
      var cap = Math.max(8192, Math.ceil(sr * 2.5));
      D = this.cow = { cap: cap, b0: new Float32Array(cap), b1: new Float32Array(cap), wp: 0, lp0: 0, bp0: 0, lp1: 0, bp1: 0, env: 0, duck: 1 };
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var vol = clamp((p.volume == null ? 100 : p.volume) / 100, 0, 1.5);
    var delSamp = Math.max(16, Math.min(D.cap - 2, Math.round(clamp(p.delay == null ? 320 : p.delay, 10, 2000) * 0.001 * sr)));
    var fb = clamp((p.fb == null ? 45 : p.fb) / 100, 0, 0.96);
    var fc = clamp(p.cutoff == null ? 3500 : p.cutoff, 80, sr * 0.42);
    var q = 1 / clamp(0.7 + (p.reso == null ? 20 : p.reso) / 100 * 8, 0.7, 9);
    var f = Math.min(0.85, 2 * Math.sin(Math.PI * fc / (sr * 2)));
    var fmode = p.fmode | 0; // 0=LP, 1=HP, 2=BP
    var thr = clamp((p.thresh == null ? 100 : p.thresh) / 100, 0.01, 1);
    var dLen = Math.exp(-1 / (Math.max(10, p.length == null ? 250 : p.length) * 0.001 * sr));
    var pan = clamp((p.pan == null ? 0 : p.pan) / 100, -1, 1);
    var wet = clamp((p.wet == null ? 65 : p.wet) / 100, 0, 1);
    var pL = Math.cos((pan + 1) * Math.PI * 0.25) * 1.2, pR = Math.sin((pan + 1) * Math.PI * 0.25) * 1.2;
    var cap = D.cap;
    for (var i = 0; i < n; i++) {
      var in0 = x0[i], in1 = x1[i];
      var lvl = Math.max(Math.abs(in0), Math.abs(in1));
      D.env = lvl > D.env ? lvl : D.env * dLen + lvl * (1 - dLen);
      var targetDuck = (thr < 0.99 && D.env > thr) ? clamp(thr / (D.env + 1e-5), 0.05, 1) : 1;
      D.duck = D.duck * 0.995 + targetDuck * 0.005;
      var rp = (D.wp - delSamp + cap) % cap;
      var d0 = D.b0[rp], d1 = D.b1[rp];
      // 2x oversampled State-variable filter in feedback/output
      var hp0 = d0 - D.lp0 - q * D.bp0; D.bp0 += f * hp0; D.lp0 += f * D.bp0;
      hp0 = d0 - D.lp0 - q * D.bp0; D.bp0 = clamp(D.bp0 + f * hp0, -4, 4); D.lp0 = clamp(D.lp0 + f * D.bp0, -4, 4);
      var hp1 = d1 - D.lp1 - q * D.bp1; D.bp1 += f * hp1; D.lp1 += f * D.bp1;
      hp1 = d1 - D.lp1 - q * D.bp1; D.bp1 = clamp(D.bp1 + f * hp1, -4, 4); D.lp1 = clamp(D.lp1 + f * D.bp1, -4, 4);
      var f0 = fmode === 1 ? hp0 : fmode === 2 ? D.bp0 : D.lp0;
      var f1 = fmode === 1 ? hp1 : fmode === 2 ? D.bp1 : D.lp1;
      D.b0[D.wp] = clamp(in0 + f0 * fb, -2, 2);
      D.b1[D.wp] = clamp(in1 + f1 * fb, -2, 2);
      y0[i] = clamp((in0 + f0 * wet * D.duck * pL) * vol, -1, 1);
      y1[i] = clamp((in1 + f1 * wet * D.duck * pR) * vol, -1, 1);
      D.wp = (D.wp + 1) % cap;
    }
  }

  fx({ id: 'monstachorus', name: 'MonstaChorus (VST)', cat: VST, ui: 'vst_monstachorus', mix: false, params: [
    P('depth', 'Depth', 0, 13, 0.1, 5.0),
    P('speed', 'Speed', 0, 13, 0.1, 1.8),
    P('mixture', 'Mixture', 0, 10, 0.1, 6.0)
  ], build: function (ctx) {
    var inp = gain(ctx), out = gain(ctx), dry = gain(ctx, 0.5), wet = gain(ctx, 0.5);
    var sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2);
    var dL = delay(ctx, 0.1, 0.015), dR = delay(ctx, 0.1, 0.018);
    var lfoL = osc(ctx, 'sine', 0.8), lfoR = osc(ctx, 'sine', 0.83), gL = gain(ctx, 0.004), gR = gain(ctx, 0.004);
    var lp = bq(ctx, 'lowpass', 7500, 0.7);
    inp.connect(dry); dry.connect(out);
    inp.connect(sp); sp.connect(dL, 0); sp.connect(dR, 1); dL.connect(mg, 0, 0); dR.connect(mg, 0, 1); mg.connect(lp); lp.connect(wet); wet.connect(out);
    lfoL.connect(gL); gL.connect(dL.delayTime); lfoR.connect(gR); gR.connect(dR.delayTime);
    return { input: inp, output: out, set: function (q) {
      var hz = 0.08 + (q.speed / 13) * 5.5, dp = (q.depth / 13) * 0.012, mx = clamp(q.mixture / 10, 0, 1);
      sv(lfoL.frequency, hz); sv(lfoR.frequency, hz * 1.07); sv(gL.gain, dp); sv(gR.gain, dp);
      sv(dry.gain, 1 - mx * 0.5); sv(wet.gain, mx * 0.85);
    } };
  } });

  fx({ id: 'cannabisvocoder', name: 'Cannabis Vocoder (VST)', cat: VST, ui: 'vst_cannabisvocoder', mix: false, params: [
    P('octave', 'Octave', -2, 2, 1, 1),
    P('semitone', 'Semitone', -12, 12, 1, 0),
    P('attack', 'Attack', 1, 200, 1, 25, 'ms'),
    P('original', 'Original', 0, 100, 1, 15, '%'),
    SEL('mode', 'Mode', ['Voice', 'Groove'], 0)
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'cannabisvocoder', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  fx({ id: 'robovoice', name: 'Robo Voice (VST)', cat: VST, ui: 'vst_robovoice', mixDef: 100, params: [
    P('bw', 'BW', 0.5, 10, 0.1, 3.4),
    P('dec', 'DEC', 0.1, 10, 0.1, 1.4),
    P('noise', 'NOISE', 0, 10, 0.1, 0.0),
    SEL('mode', 'Carrier', ['Saw', 'Pulse', 'Noise'], 0)
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'robovoice', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  fx({ id: 'ilflangus', name: 'IL Flangus (VST)', cat: VST, ui: 'vst_ilflangus', mix: false, params: [
    P('ord', 'Order', 1, 8, 1, 4),
    P('depth', 'Depth', 0, 100, 1, 55, '%'),
    P('spd', 'Speed', 0, 100, 1, 35, '%'),
    P('del', 'Delay', 0, 100, 1, 25, '%'),
    P('sprd', 'Spread', 0, 100, 1, 70, '%'),
    P('cross', 'Cross', -100, 100, 1, 0, '%'),
    P('dry', 'Dry', -100, 100, 1, 70, '%'),
    P('wet', 'Wet', -100, 100, 1, 70, '%')
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'ilflangus', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  fx({ id: 'cowdelay', name: 'CowDelay (VST)', cat: VST, ui: 'vst_cowdelay', mix: false, params: [
    P('volume', 'Volume', 0, 150, 1, 100, '%'),
    SEL('fmode', 'Filter', ['LP', 'HP', 'BP'], 0),
    P('cutoff', 'Cutoff', 80, 14000, 10, 3500, 'Hz'),
    P('reso', 'Reso', 0, 100, 1, 20, '%'),
    P('delay', 'Delay', 10, 2000, 1, 320, 'ms'),
    P('fb', 'FB', 0, 96, 1, 45, '%'),
    P('thresh', 'Thresh', 1, 100, 1, 100, '%'),
    P('length', 'Length', 10, 1000, 1, 250, 'ms'),
    P('pan', 'Pan', -100, 100, 1, 0, '%'),
    P('wet', 'Wet', 0, 100, 1, 65, '%')
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'cowdelay', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });


  function cmtBitcrusherProc(inp, out) {
    var p = this.p, n = out[0].length;
    var C = this.cmt;
    if (!C) C = this.cmt = { cnt: 0, h0: 0, h1: 0 };
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var dtype = p.dtype | 0;
    var drv = Math.pow(10, clamp(p.drive == null ? 16 : p.drive, 0, 36) / 20);
    var bits = clamp(p.bits == null ? 8.2 : p.bits, 1, 16);
    var q = Math.pow(2, bits - 1);
    var down = Math.max(1, Math.min(64, Math.round(p.down == null ? 6 : p.down)));
    var dry = clamp((p.dry == null ? 0 : p.dry) / 100, 0, 1);
    var trim = Math.pow(10, clamp(p.trim == null ? 0 : p.trim, -24, 12) / 20);
    function shape(v) {
      var d = v * drv;
      if (dtype === 0) { // Foldback
        while (d > 1 || d < -1) d = d > 1 ? 2 - d : -2 - d;
        return d;
      } else if (dtype === 1) { // Hard clip
        return clamp(d, -1, 1);
      } else if (dtype === 2) { // Soft tanh
        return Math.tanh(d);
      } else { // Asymmetric rectify/crush
        return clamp(d > 0 ? d : d * 0.45, -1, 1);
      }
    }
    for (var i = 0; i < n; i++) {
      if (C.cnt <= 0) {
        C.h0 = Math.round(shape(x0[i]) * q) / q;
        C.h1 = Math.round(shape(x1[i]) * q) / q;
        C.cnt = down;
      }
      C.cnt--;
      y0[i] = clamp((x0[i] * dry + C.h0 * (1 - dry)) * trim, -1, 1);
      y1[i] = clamp((x1[i] * dry + C.h1 * (1 - dry)) * trim, -1, 1);
    }
  }

  function cesiumProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var Z = this.ces;
    if (!Z) {
      var cap = Math.max(8192, Math.ceil(sr * 0.25));
      Z = this.ces = { cap: cap, b0: new Float32Array(cap), b1: new Float32Array(cap), wp: 0, ph: 0, ph2: 0.37, lp0: 0, lp1: 0, hp0: 0, hp1: 0, px0: 0, px1: 0 };
    }
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var delMs = clamp(p.delay == null ? 14 : p.delay, 1, 35);
    var dep = clamp((p.depth == null ? 55 : p.depth) / 100, 0, 1);
    var rate = clamp(p.rate == null ? 1.1 : p.rate, 0.05, 8);
    var fdbk = clamp((p.fdbk == null ? 35 : p.fdbk) / 100, 0, 0.9);
    var mix = clamp((p.mix == null ? 50 : p.mix) / 100, 0, 1);
    var tone = clamp((p.tone == null ? 50 : p.tone) / 100, 0, 1);
    var width = clamp((p.width == null ? 65 : p.width) / 100, 0, 1);
    var outG = Math.pow(10, clamp(p.out == null ? 0 : p.out, -12, 12) / 20);
    var thick = !!p.thick, inv = p.invert ? -1 : 1, shape = p.shape | 0;
    var lpA = Math.exp(-PI2 * (800 + tone * 14000) / sr);
    var hpA = Math.exp(-PI2 * (20 + Math.max(0, tone - 0.5) * 1400) / sr);
    var cap = Z.cap;
    function rd(buf, dSamp) {
      var rp = (Z.wp - dSamp + cap) % cap, j = rp | 0, f = rp - j;
      return buf[j] + (buf[(j + 1) % cap] - buf[j]) * f;
    }
    function lfo(ph) {
      var u = ph - Math.floor(ph);
      if (shape === 1) return u < 0.5 ? u * 4 - 1 : 3 - u * 4;
      if (shape === 2) return Math.sin(u * PI2) * 0.7 + Math.sin(u * PI2 * 2.3) * 0.3;
      return Math.sin(u * PI2);
    }
    for (var i = 0; i < n; i++) {
      var in0 = x0[i], in1 = x1[i];
      Z.ph = (Z.ph + rate / sr) % 1;
      Z.ph2 = (Z.ph2 + rate * 0.53 / sr) % 1;
      var lL = lfo(Z.ph), lR = lfo((Z.ph + 0.25 * width) % 1);
      var dL = (delMs + dep * 7 * (0.5 + 0.5 * lL)) * 0.001 * sr;
      var dR = (delMs + dep * 7 * (0.5 + 0.5 * lR)) * 0.001 * sr;
      var w0 = rd(Z.b0, dL), w1 = rd(Z.b1, dR);
      if (thick) {
        var dT = (delMs * 1.45 + dep * 4 * (0.5 + 0.5 * lfo(Z.ph2))) * 0.001 * sr;
        w0 = (w0 + rd(Z.b0, dT) * 0.65) * 0.75;
        w1 = (w1 + rd(Z.b1, dT) * 0.65) * 0.75;
      }
      // Tone filter
      Z.lp0 = Z.lp0 * lpA + w0 * (1 - lpA); Z.lp1 = Z.lp1 * lpA + w1 * (1 - lpA);
      var t0 = Z.lp0, t1 = Z.lp1;
      if (tone > 0.52) {
        Z.hp0 = hpA * (Z.hp0 + t0 - Z.px0); Z.px0 = t0; t0 = Z.hp0;
        Z.hp1 = hpA * (Z.hp1 + t1 - Z.px1); Z.px1 = t1; t1 = Z.hp1;
      }
      Z.b0[Z.wp] = clamp(in0 + t0 * fdbk, -2, 2);
      Z.b1[Z.wp] = clamp(in1 + t1 * fdbk, -2, 2);
      var mid = 0.5 * (t0 + t1), side = 0.5 * (t0 - t1) * (0.2 + width * 1.3);
      var s0 = (mid + side) * inv, s1 = (mid - side) * inv;
      y0[i] = clamp((in0 * (1 - mix) + s0 * mix) * outG, -1, 1);
      y1[i] = clamp((in1 * (1 - mix) + s1 * mix) * outG, -1, 1);
      Z.wp = (Z.wp + 1) % cap;
    }
  }

  function puppySnugglesProc(inp, out) {
    var p = this.p, sr = sampleRate, n = out[0].length, PI2 = Math.PI * 2;
    var P = this.pup;
    if (!P) P = this.pup = { ph: 0, lp0: 0, lp1: 0 };
    var x0 = inp[0], x1 = inp[1] || inp[0], y0 = out[0], y1 = out[1] || out[0];
    var spd = clamp(p.speed == null ? 4.2 : p.speed, 0.2, 16);
    var dep = clamp((p.depth == null ? 65 : p.depth) / 100, 0, 1);
    var swp = clamp((p.swamp == null ? 40 : p.swamp) / 100, 0, 1);
    var outG = clamp((p.out == null ? 100 : p.out) / 100, 0, 1.5);
    var shp = p.shape | 0;
    for (var i = 0; i < n; i++) {
      P.ph = (P.ph + spd / sr) % 1;
      var u = P.ph, lfo;
      if (shp === 1) lfo = u < 0.5 ? u * 2 : 2 - u * 2; // Triangle
      else if (shp === 2) lfo = u < 0.5 ? 1 : 0; // Square
      else if (shp === 3) lfo = Math.pow(0.5 + 0.5 * Math.sin(u * PI2), 1.8); // Vintage Bias
      else lfo = 0.5 + 0.5 * Math.sin(u * PI2); // Sine
      var dip = 1 - lfo; // 0 at peak, 1 at trough
      var gainMod = 1 - dep * dip;
      var s0 = x0[i], s1 = x1[i];
      if (swp > 0.01) {
        // Brownface swamp: warm drive + high-frequency rolloff when tremolo ducks volume
        var drv = 1 + swp * (1.2 + dip * 2.5);
        s0 = Math.tanh(s0 * drv) / Math.tanh(drv);
        s1 = Math.tanh(s1 * drv) / Math.tanh(drv);
        var fc = Math.max(450, 14000 * (1 - swp * dip * 0.92));
        var a = Math.exp(-PI2 * fc / sr);
        P.lp0 = P.lp0 * a + s0 * (1 - a);
        P.lp1 = P.lp1 * a + s1 * (1 - a);
        s0 = P.lp0; s1 = P.lp1;
      }
      y0[i] = clamp(s0 * gainMod * outG, -1, 1);
      y1[i] = clamp(s1 * gainMod * outG, -1, 1);
    }
  }

  fx({ id: 'cmtbitcrusher', name: 'CMT Bitcrusher (VST)', cat: VST, ui: 'vst_cmtbitcrusher', mix: false, params: [
    SEL('dtype', 'Distortion Type', ['Foldback', 'Hard Clip', 'Soft Tanh', 'Asymmetric'], 2),
    P('drive', 'Drive', 0, 36, 0.1, 16.0, 'dB'),
    P('bits', 'Bit-Depth', 1, 16, 0.1, 8.2, 'bits'),
    P('down', 'Downsampling', 1, 64, 1, 6, '×'),
    P('dry', 'Dry', 0, 100, 1, 0, '%'),
    P('trim', 'Output Trim', -24, 12, 0.1, 0.0, 'dB')
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'cmtbitcrusher', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  fx({ id: 'cesium', name: 'Cesium (VST)', cat: VST, ui: 'vst_cesium', mix: false, params: [
    P('delay', 'Delay', 1, 35, 0.1, 14.0, 'ms'),
    P('depth', 'Depth', 0, 100, 1, 55, '%'),
    P('rate', 'Rate', 0.05, 8, 0.05, 1.1, 'Hz'),
    SEL('shape', 'Shape', ['Sine', 'Triangle', 'Organic'], 0),
    SEL('thick', 'Thick', ['Off', 'On'], 1),
    SEL('invert', 'Invert', ['Off', 'On'], 0),
    P('mix', 'Mix', 0, 100, 1, 50, '%'),
    P('fdbk', 'Feedback', 0, 90, 1, 35, '%'),
    P('tone', 'Tone', 0, 100, 1, 50, '%'),
    P('width', 'Width', 0, 100, 1, 65, '%'),
    P('out', 'Out', -12, 12, 0.1, 0.0, 'dB')
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'cesium', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  fx({ id: 'puppysnuggles', name: 'PuppySnuggles (VST)', cat: VST, ui: 'vst_puppysnuggles', mix: false, params: [
    P('speed', 'Speed', 0.2, 16, 0.1, 4.2, 'Hz'),
    P('depth', 'Depth', 0, 100, 1, 65, '%'),
    SEL('shape', 'Shape', ['Sine', 'Triangle', 'Square', 'Vintage Bias'], 3),
    P('swamp', 'Swamp', 0, 100, 1, 40, '%'),
    P('out', 'Output', 0, 150, 1, 100, '%')
  ], build: function (ctx, p) {
    var n = wnode(ctx, 'puppysnuggles', Object.assign({}, p));
    if (!n) { var g = gain(ctx); return { input: g, output: g }; }
    return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
  } });

  /* =================== Glitch =================== */
  /* Reverse — "Whole Event" plays the event's audio backwards (BananaV reverses the clip buffer before playback,
   * so it works in preview, export and WAV render; Dry/Wet blends forward + backward). "Backwards Chunks" is a
   * real-time effect: every chunk is played backwards one chunk later (classic reverse-delay sound). */
  fx({ id: 'reverse', name: 'Reverse', cat: 'Creative', params: [
      SEL('mode', 'Mode', ['Whole Event (play backwards)', 'Backwards Chunks (real time)']),
      P('chunk', 'Chunk Length', 20, 2000, 1, 250, 'ms'), P('xfade', 'Chunk Crossfade', 1, 50, 1, 10, '%')],
    build: function (ctx, p) { var w = wl(ctx, 'revchunk', p, ['mode', 'chunk', 'xfade']); if (!w) return passNode(ctx); return { input: w.node, output: w.node, set: w.set }; } });

  fx({ id: 'glitch', name: 'Glitch', cat: 'Creative', params: [
    SEL('mode', 'Glitch Type', ['Random Mix (weights below)', 'Stutter / Ratchet', 'Reverse', 'Tape Stop / Spin-up', 'Pitch Jump', 'Scramble', 'Bitcrush Burst', 'Gate Chop', 'Dropout', 'Grain Freeze']),
    P('bpm', 'Tempo', 40, 300, 1, 120, 'BPM'), SEL('div', 'Step Size', ['1/2', '1/4', '1/8', '1/16', '1/32', '1/8 triplet', '1/16 triplet'], 3),
    P('amount', 'Glitch Probability', 0, 100, 1, 45, '%'), SEL('evlen', 'Event Length', ['1 step', '2 steps', '4 steps', 'Random 1–4 steps']),
    P('repeats', 'Stutter Repeats per Step', 2, 32, 1, 4), P('ratchet', 'Ratchet (speed-up)', 0, 100, 1, 0, '%'),
    P('pitch', 'Pitch Jump Range', 1, 24, 1, 12, 'st'), SEL('pitchq', 'Pitch Choices', ['Random within range', 'Octaves only', 'Octaves & fifths', 'Down only']),
    SEL('tapemode', 'Tape Direction', ['Stop (slow down)', 'Spin-up (speed up)', 'Random']),
    P('bits', 'Crush Bits', 2, 12, 1, 6), P('down', 'Crush Downsample', 1, 32, 1, 6, '×'), SEL('gates', 'Gate Chops per Event', ['4', '8', '16'], 1),
    P('grain', 'Freeze Grain Size', 5, 250, 1, 40, 'ms'), P('smooth', 'Crossfade (anti-click)', 0, 30, 0.5, 4, 'ms'),
    SEL('stereo', 'Stereo', ['Linked', 'Independent L/R (wide)']), P('seed', 'Random Seed', 0, 999, 1, 7),
    P('w1', 'Weight: Stutter', 0, 100, 1, 70, '%'), P('w2', 'Weight: Reverse', 0, 100, 1, 40, '%'), P('w3', 'Weight: Tape Stop', 0, 100, 1, 30, '%'),
    P('w4', 'Weight: Pitch Jump', 0, 100, 1, 35, '%'), P('w5', 'Weight: Scramble', 0, 100, 1, 45, '%'), P('w6', 'Weight: Bitcrush', 0, 100, 1, 25, '%'),
    P('w7', 'Weight: Gate Chop', 0, 100, 1, 40, '%'), P('w8', 'Weight: Dropout', 0, 100, 1, 15, '%'), P('w9', 'Weight: Grain Freeze', 0, 100, 1, 25, '%')],
    build: function (ctx, p) {
      var n = wnode(ctx, 'glitch', Object.assign({}, p));
      if (!n) { var g = gain(ctx); return { input: g, output: g }; }
      return { input: n, output: n, set: function (q) { n.port.postMessage(Object.assign({}, q)); }, stop: function () { try { n.disconnect(); } catch (er) { } } };
    } });

  L.sort(function (a, b) { var x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
  var byId = {}; L.forEach(function (d) { byId[d.id] = d; });

  function defaults(id) { var d = byId[id], p = {}; if (d) d.params.forEach(function (q) { p[q.key] = Array.isArray(q.def) ? JSON.parse(JSON.stringify(q.def)) : q.def; }); return p; }

  function create(ctx, def, params) {
    var p = Object.assign(defaults(def.id), params || {});
    var input = gain(ctx), output = gain(ctx);
    input.channelCount = 2; input.channelCountMode = 'explicit'; input.channelInterpretation = 'speakers';
    var core;
    try { core = def.build(ctx, p); }
    catch (e) { console.warn('BananaV audio FX failed:', def.name, e); var pass = gain(ctx); core = { input: pass, output: pass }; }
    var dry = null, wet = null;
    if (def.mix !== false) {
      dry = gain(ctx, 0); wet = gain(ctx, 1);
      input.connect(dry); dry.connect(output);
      input.connect(core.input); core.output.connect(wet); wet.connect(output);
    } else { input.connect(core.input); core.output.connect(output); }
    var inst = {
      input: input, output: output, def: def,
      set: function (np) {
        if (np) Object.assign(p, np);
        try { if (core.set) core.set(p); } catch (e) { console.warn(e); }
        if (dry) { var m = (p.mix == null ? 100 : p.mix) / 100; sv(dry.gain, 1 - m); sv(wet.gain, m); }
      },
      dispose: function () { try { if (core.stop) core.stop(); } catch (e) { } try { input.disconnect(); output.disconnect(); } catch (e) { } }
    };
    inst.set();
    return inst;
  }

  g.BananaAudioFX = { list: L, byId: byId, create: create, defaults: defaults, ensureWorklet: ensureWorklet };
})(window);
