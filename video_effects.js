/*!
 * video_effects.js — BananaV WebGL 2.0 video effects + compositor (v2.0)
 * ---------------------------------------------------------------------
 *  window.BananaVideoFX  – alphabetical effect catalogue (params, shaders)
 *  window.BananaRenderer – GPU compositor: fit → FX chain (ping-pong FBOs)
 *                          → transform (pos / zoom / rotate / opacity) → frame
 *  Works in Chrome and Firefox (WebGL 2.0 / GLSL ES 3.00).
 */
(function (g) {
  'use strict';

  /* ---------------- parameter helpers ---------------- */
  var R = function (key, label, min, max, step, def, unit) { return { type: 'range', key: key, label: label, min: min, max: max, step: step, def: def, unit: unit || '' }; };
  var C = function (key, label, def) { return { type: 'color', key: key, label: label, def: def }; };
  var B = function (key, label, def) { return { type: 'bool', key: key, label: label, def: def ? 1 : 0 }; };
  var S = function (key, label, options, def) { return { type: 'select', key: key, label: label, options: options, def: def || 0 }; };
  var CX = R('cx', 'Center X', 0, 1, 0.001, 0.5), CY = R('cy', 'Center Y', 0, 1, 0.001, 0.5);
  /** grouped parameter list: [['Group', [params…]], …] → flat list with q.group set (shown as sections in the inspector) */
  var TG3 = function (groups) { var out = []; groups.forEach(function (gp) { gp[1].forEach(function (q) { q.group = gp[0]; out.push(q); }); }); return out; };

  /* ---------------- GLSL shared header ---------------- */
  var HEADER = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 v_uv;',
    'out vec4 o;',
    'uniform sampler2D u_tex;',
    'uniform vec2 u_res;',
    'uniform float u_time;',
    'uniform float u_px;',
    'const float PI = 3.14159265359;',
    'vec4 T(vec2 uv){ return texture(u_tex, uv); }',
    'vec4 TC(vec2 uv){ if(uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return vec4(0.0); return texture(u_tex, uv); }',
    'float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }',
    'float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }',
    'float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); float a=hash12(i); float b=hash12(i+vec2(1.0,0.0)); float c=hash12(i+vec2(0.0,1.0)); float d=hash12(i+vec2(1.0,1.0)); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }',
    'float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<5;i++){ v+=a*vnoise(p); p*=2.03; a*=0.5; } return v; }',
    'vec3 rgb2hsv(vec3 c){ vec4 K=vec4(0.0,-1.0/3.0,2.0/3.0,-1.0); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); float e=1.0e-10; return vec3(abs(q.z+(q.w-q.y)/(6.0*d+e)),d/(q.x+e),q.x); }',
    'vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.0,2.0/3.0,1.0/3.0))*6.0-3.0); return c.z*mix(vec3(1.0),clamp(p-1.0,0.0,1.0),c.y); }',
    'vec3 rgb2hsl(vec3 c){ float mx=max(max(c.r,c.g),c.b); float mn=min(min(c.r,c.g),c.b); float l=(mx+mn)*0.5; float h=0.0; float s=0.0; float d=mx-mn; if(d>1e-6){ s=l>0.5? d/(2.0-mx-mn) : d/(mx+mn); if(mx==c.r) h=(c.g-c.b)/d+(c.g<c.b?6.0:0.0); else if(mx==c.g) h=(c.b-c.r)/d+2.0; else h=(c.r-c.g)/d+4.0; h/=6.0; } return vec3(h,s,l); }',
    'float hue2rgb(float p,float q,float t){ t=fract(t); if(t<1.0/6.0) return p+(q-p)*6.0*t; if(t<0.5) return q; if(t<2.0/3.0) return p+(q-p)*(2.0/3.0-t)*6.0; return p; }',
    'vec3 hsl2rgb(vec3 c){ if(c.y<=0.0) return vec3(c.z); float q=c.z<0.5? c.z*(1.0+c.y) : c.z+c.y-c.z*c.y; float p=2.0*c.z-q; return vec3(hue2rgb(p,q,c.x+1.0/3.0),hue2rgb(p,q,c.x),hue2rgb(p,q,c.x-1.0/3.0)); }',
    'vec2 rot2(vec2 p,float a){ float s=sin(a); float c=cos(a); return vec2(c*p.x-s*p.y, s*p.x+c*p.y); }',
    'float aspect(){ return u_res.x/u_res.y; }',
    'vec2 toP(vec2 uv){ return (uv-0.5)*vec2(aspect(),1.0); }',
    'vec2 toUV(vec2 p){ return p/vec2(aspect(),1.0)+0.5; }',
    'vec2 mirrorUV(vec2 uv){ return 1.0-abs(1.0-mod(uv,2.0)); }',
    // TV line-sync displacement map: one value per scanline (y 0 = top). Matched to a reference render of TV Simulator
    // "Line Sync 0.75": mean 0.475, std 0.17, peaks clip at 0.85, ~3 waves per frame height, changes every ~2 frames.
    // zoom > 1 = bigger bands (zoomed in, about the frame centre), < 1 = finer; detail scales the small jitter (1 = reference)
    'float lineSyncMapZ(float y, float t, float zoom, float detail){ float yy=(y-0.5)/max(zoom,0.01)+0.5; float n=vnoise(vec2(yy*11.0, t*14.0+0.37)); float d=vnoise(vec2(yy*70.0+11.0, t*23.8+5.0)); return clamp(0.475+(n-0.5)*0.86+(d-0.5)*0.15*detail, 0.0, 0.85); }',
    'float lineSyncMap(float y, float t){ return lineSyncMapZ(y, t, 1.0, 1.0); }',
    ''
  ].join('\n');

  /* ---------------- effect catalogue ---------------- */
  var L = [];
  function fx(o) { L.push(o); }

  fx({ id: 'bw', name: 'Black & White', cat: 'Color', params: [R('amount', 'Amount', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); o=vec4(mix(c.rgb,vec3(luma(c.rgb)),u_amount),c.a); }' });

  fx({ id: 'blur', name: 'Blur (Gaussian)', cat: 'Blur', params: [R('radius', 'Radius', 0, 120, 0.5, 8, 'px')],
    passes: [{ dir: [1, 0] }, { dir: [0, 1] }],
    frag: 'uniform vec2 u_dir; void main(){ float r=u_radius*u_px; if(r<0.5){ o=T(v_uv); return; } float sig=max(r*0.5,0.001); vec4 acc=vec4(0.0); float ws=0.0; for(int i=-20;i<=20;i++){ float x=float(i)/20.0*r; float w=exp(-x*x/(2.0*sig*sig)); acc+=T(v_uv+u_dir*x/u_res)*w; ws+=w; } o=acc/ws; }' });

  fx({ id: 'brightness', name: 'Brightness', cat: 'Color', params: [R('amount', 'Brightness', -1, 1, 0.01, 0.15)],
    frag: 'void main(){ vec4 c=T(v_uv); o=vec4(clamp(c.rgb+u_amount,0.0,1.0),c.a); }' });

  fx({ id: 'chromakey', name: 'Chroma Key', cat: 'Keying', params: [C('key', 'Key Color', '#00ff00'), R('tol', 'Tolerance', 0, 0.6, 0.005, 0.12), R('soft', 'Softness', 0, 0.5, 0.005, 0.08), R('spill', 'Spill Suppression', 0, 1, 0.01, 0.6)],
    frag: 'vec2 cc(vec3 c){ return vec2(-0.1687*c.r-0.3313*c.g+0.5*c.b, 0.5*c.r-0.4187*c.g-0.0813*c.b); } void main(){ vec4 c=T(v_uv); float d=distance(cc(c.rgb),cc(u_key)); float a=smoothstep(u_tol,u_tol+u_soft+1e-4,d); vec3 col=mix(c.rgb, vec3(luma(c.rgb)), (1.0-smoothstep(u_tol, u_tol+u_soft*3.0+0.1, d))*u_spill); o=vec4(col,c.a*a); }' });

  fx({ id: 'chromab', name: 'Chromatic Aberration', cat: 'Stylize', params: [R('amount', 'Amount', 0, 60, 0.1, 6, 'px'), R('angle', 'Angle', 0, 360, 1, 0, '°')],
    frag: 'void main(){ vec2 d=vec2(cos(radians(u_angle)),sin(radians(u_angle)))*u_amount*u_px/u_res; vec4 c=T(v_uv); o=vec4(T(v_uv+d).r,c.g,T(v_uv-d).b,c.a); }' });

  fx({ id: 'colorbal', name: 'Color Balance', cat: 'Color', params: [R('r', 'Red', -1, 1, 0.01, 0), R('g', 'Green', -1, 1, 0.01, 0), R('b', 'Blue', -1, 1, 0.01, 0)],
    frag: 'void main(){ vec4 c=T(v_uv); o=vec4(clamp(c.rgb*(1.0+vec3(u_r,u_g,u_b)),0.0,1.0),c.a); }' });

  fx({ id: 'contrast', name: 'Contrast', cat: 'Color', params: [R('amount', 'Contrast', 0, 4, 0.01, 1.3), R('center', 'Center', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ vec4 c=T(v_uv); o=vec4(clamp((c.rgb-u_center)*u_amount+u_center,0.0,1.0),c.a); }' });

  fx({ id: 'dirblur', name: 'Directional Blur', cat: 'Blur', params: [R('angle', 'Angle', 0, 360, 1, 0, '°'), R('length', 'Length', 0, 300, 1, 30, 'px')],
    frag: 'void main(){ vec2 d=vec2(cos(radians(u_angle)),sin(radians(u_angle)))*u_length*u_px/u_res; vec4 acc=vec4(0.0); for(int i=0;i<32;i++){ float t=float(i)/31.0-0.5; acc+=T(v_uv+d*t); } o=acc/32.0; }' });

  fx({ id: 'emboss', name: 'Emboss', cat: 'Stylize', params: [R('strength', 'Strength', 0, 10, 0.1, 3), R('angle', 'Angle', 0, 360, 1, 135, '°'), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec2 d=vec2(cos(radians(u_angle)),sin(radians(u_angle)))*max(u_px,0.5)/u_res; vec4 c=T(v_uv); float e=luma(T(v_uv+d).rgb)-luma(T(v_uv-d).rgb); vec3 em=vec3(0.5+e*u_strength); o=vec4(mix(c.rgb,clamp(em,0.0,1.0),u_mix),c.a); }' });

  fx({ id: 'edges', name: 'Find Edges', cat: 'Stylize', params: [R('strength', 'Strength', 0, 10, 0.1, 2), B('invert', 'Invert', true), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'float L(vec2 o2){ return luma(T(v_uv+o2/u_res).rgb); } void main(){ vec4 c=T(v_uv); float gx=-L(vec2(-1,1))-2.0*L(vec2(-1,0))-L(vec2(-1,-1))+L(vec2(1,1))+2.0*L(vec2(1,0))+L(vec2(1,-1)); float gy=-L(vec2(-1,-1))-2.0*L(vec2(0,-1))-L(vec2(1,-1))+L(vec2(-1,1))+2.0*L(vec2(0,1))+L(vec2(1,1)); float e=clamp(length(vec2(gx,gy))*u_strength,0.0,1.0); if(u_invert>0.5) e=1.0-e; o=vec4(mix(c.rgb,vec3(e),u_mix),c.a); }' });

  fx({ id: 'flip', name: 'Flip', cat: 'Transform', params: [B('h', 'Horizontal', true), B('v', 'Vertical', false)],
    frag: 'void main(){ vec2 uv=v_uv; if(u_h>0.5) uv.x=1.0-uv.x; if(u_v>0.5) uv.y=1.0-uv.y; o=T(uv); }' });

  fx({ id: 'glow', name: 'Glow', cat: 'Stylize', params: [R('threshold', 'Threshold', 0, 0.99, 0.01, 0.6), R('radius', 'Radius', 0, 100, 0.5, 20, 'px'), R('intensity', 'Intensity', 0, 4, 0.01, 1.2)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 acc=vec3(0.0); float n=0.0; for(int i=0;i<16;i++){ float a=float(i)/16.0*2.0*PI; for(int j=1;j<=3;j++){ vec2 off=vec2(cos(a),sin(a))*float(j)/3.0*u_radius*u_px/u_res; vec3 s=T(v_uv+off).rgb; acc+=max(s-u_threshold,0.0)/(1.0-u_threshold+1e-3); n+=1.0; } } o=vec4(clamp(c.rgb+acc/n*u_intensity,0.0,1.0),c.a); }' });

  /* ------- Gradient Map: 2–16 colour stops with "+ Add color" (editor in app.js, ui: 'gradstops') -------
   * Each stop = a colour + a position on the brightness scale (0 = black … 1 = white). Stops can be in any order: the
   * shader finds the two stops around each pixel's brightness. This replaces both the old 3-colour Gradient Map and the
   * removed Advanced Gradient Map; old projects are converted when loaded (app.js → migrateVfx). */
  var GM_MAX = 16;
  var gmPalette = ['#120036', '#d6246e', '#ffe66d', '#0b6e99', '#3ad1a3', '#f2f2f2', '#ff7a00', '#7b2ff7', '#00c2ff', '#ff3d7f', '#b6ff3b', '#ffd000', '#2b2b2b', '#8a5a44', '#5ce1e6', '#ffffff'];
  var gmParams = [R('stops', 'Colors', 2, GM_MAX, 1, 3), S('interp', 'Interpolation', ['Linear', 'Smooth', 'Hard']), S('space', 'Blend Colours In', ['RGB', 'HSV (hue wheel)']), B('reverse', 'Reverse Gradient', false), R('mix', 'Mix', 0, 1, 0.01, 1)];
  gmParams[0].hidden = true;
  for (var gi = 1; gi <= GM_MAX; gi++) {
    var gc = C('c' + gi, 'Color ' + gi, gmPalette[gi - 1]), gp = R('p' + gi, 'Color ' + gi + ' Position', 0, 1, 0.001, gi <= 3 ? (gi - 1) / 2 : 1);
    gc.hidden = gp.hidden = true; gc.stop = gp.stop = gi; gmParams.push(gc, gp);
  }
  var gmCs = [], gmPs = [];
  for (var gj = 1; gj <= GM_MAX; gj++) { gmCs.push('u_c' + gj); gmPs.push('u_p' + gj); }
  var gmFrag = [
    'vec3 gmBlend(vec3 a,vec3 b,float t){',
    '  if(u_interp>1.5) t=step(0.5,t); else if(u_interp>0.5) t=t*t*(3.0-2.0*t);',
    '  if(u_space<0.5) return mix(a,b,t);',
    '  vec3 ah=rgb2hsv(a), bh=rgb2hsv(b); float dh=mod(bh.x-ah.x+1.5,1.0)-0.5;',
    '  return hsv2rgb(vec3(fract(ah.x+dh*t),mix(ah.y,bh.y,t),mix(ah.z,bh.z,t))); }',
    'void main(){ vec4 c=T(v_uv);',
    '  vec3 C[' + GM_MAX + ']=vec3[' + GM_MAX + '](' + gmCs.join(',') + '); float P[' + GM_MAX + ']=float[' + GM_MAX + '](' + gmPs.join(',') + ');',
    '  float l=clamp(luma(c.rgb)+(hash12(v_uv*u_res)-0.5)/255.0,0.0,1.0); if(u_reverse>0.5) l=1.0-l;',
    '  int n=int(clamp(u_stops,2.0,' + GM_MAX + '.0)+0.5); float lo=-1.0, hi=2.0, pmin=2.0, pmax=-1.0; int il=-1, ih=-1, imin=0, imax=0;',
    '  for(int i=0;i<' + GM_MAX + ';i++){ if(i>=n) break; float q=P[i];',
    '    if(q<=l && q>=lo){ lo=q; il=i; } if(q>=l && q<hi){ hi=q; ih=i; } if(q<pmin){ pmin=q; imin=i; } if(q>pmax){ pmax=q; imax=i; } }',
    '  vec3 g; if(il<0) g=C[imin]; else if(ih<0) g=C[imax]; else if(hi-lo<1e-5) g=C[il]; else g=gmBlend(C[il],C[ih],(l-lo)/(hi-lo));',
    '  o=vec4(mix(c.rgb,g,u_mix),c.a); }'];
  fx({ id: 'gradmap', name: 'Gradient Map', cat: 'Color', ui: 'gradstops', params: gmParams, frag: gmFrag.join('\n') });

  fx({ id: 'halftone', name: 'Halftone', cat: 'Stylize', params: [R('size', 'Dot Size', 2, 60, 0.5, 8, 'px'), R('angle', 'Angle', 0, 90, 1, 45, '°'), S('mode', 'Mode', ['Color (CMY)', 'Mono']), R('soft', 'Softness', 0, 1, 0.01, 0.3)],
    frag: 'float dotCov(vec2 px,float ang,float s,int ch){ vec2 r=rot2(px,ang); vec2 cell=(floor(r/s)+0.5)*s; vec2 cp=rot2(cell,-ang); vec3 c=T(cp/u_res).rgb; float ink = ch==0?1.0-c.r: ch==1?1.0-c.g: ch==2?1.0-c.b: 1.0-luma(c); float rad=sqrt(clamp(ink,0.0,1.0))*s*0.7071; float d=length(r-cell); float sf=u_soft*s*0.15+0.5; return 1.0-smoothstep(rad-sf,rad+sf,d); } void main(){ float s=max(2.0,u_size*u_px); vec2 px=v_uv*u_res; float a=radians(u_angle); vec4 c=T(v_uv); if(u_mode>0.5){ float m=dotCov(px,a,s,3); o=vec4(vec3(1.0-m),c.a); } else { float cy=dotCov(px,a+radians(15.0),s,0); float mg=dotCov(px,a+radians(75.0),s,1); float yl=dotCov(px,a,s,2); o=vec4(1.0-cy,1.0-mg,1.0-yl,c.a); } }' });

  fx({ id: 'huehsl', name: 'Hue HSL', cat: 'Color', params: [R('hue', 'Hue', -180, 180, 1, 30, '°'), R('saturation', 'Saturation', -1, 1, 0.01, 0), R('lightness', 'Lightness', -1, 1, 0.01, 0)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 h=rgb2hsl(c.rgb); h.x=fract(h.x+u_hue/360.0); h.y=clamp(h.y*(1.0+u_saturation),0.0,1.0); h.z=clamp(h.z+u_lightness*0.5,0.0,1.0); o=vec4(hsl2rgb(h),c.a); }' });

  fx({ id: 'huehsv', name: 'Hue HSV', cat: 'Color', params: [R('hue', 'Hue', -180, 180, 1, 30, '°'), R('saturation', 'Saturation', 0, 3, 0.01, 1), R('value', 'Value', 0, 3, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 h=rgb2hsv(c.rgb); h.x=fract(h.x+u_hue/360.0); h.y=clamp(h.y*u_saturation,0.0,1.0); h.z=clamp(h.z*u_value,0.0,1.0); o=vec4(hsv2rgb(h),c.a); }' });

  fx({ id: 'hueyuv', name: 'Hue YUV', cat: 'Color', params: [R('hue', 'Hue Rotate', -180, 180, 1, 45, '°'), R('saturation', 'Saturation', 0, 3, 0.01, 1), R('luma', 'Luma', -1, 1, 0.01, 0)],
    frag: 'void main(){ vec4 c=T(v_uv); float y=0.299*c.r+0.587*c.g+0.114*c.b; float u=-0.14713*c.r-0.28886*c.g+0.436*c.b; float v=0.615*c.r-0.51499*c.g-0.10001*c.b; vec2 uv2=rot2(vec2(u,v),radians(u_hue))*u_saturation; y+=u_luma*0.5; vec3 rgb=vec3(y+1.13983*uv2.y, y-0.39465*uv2.x-0.58060*uv2.y, y+2.03211*uv2.x); o=vec4(clamp(rgb,0.0,1.0),c.a); }' });

  fx({ id: 'invert', name: 'Invert', cat: 'Color', params: [R('amount', 'Amount', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); o=vec4(mix(c.rgb,1.0-c.rgb,u_amount),c.a); }' });

  fx({ id: 'kaleido', name: 'Kaleidoscope', cat: 'Distort', params: [R('segments', 'Segments', 2, 24, 1, 6), R('rotation', 'Rotation', 0, 360, 1, 0, '°'), R('zoom', 'Zoom', 0.2, 4, 0.01, 1)],
    frag: 'void main(){ vec2 p=toP(v_uv)/u_zoom; float r=length(p); float a=atan(p.y,p.x)+radians(u_rotation); float seg=2.0*PI/u_segments; a=mod(a,seg); a=abs(a-seg*0.5); p=vec2(cos(a),sin(a))*r; o=T(mirrorUV(toUV(p))); }' });

  fx({ id: 'levels', name: 'Levels', cat: 'Color', params: [R('inb', 'Input Black', 0, 1, 0.005, 0), R('inw', 'Input White', 0, 1, 0.005, 1), R('gamma', 'Gamma', 0.1, 5, 0.01, 1), R('outb', 'Output Black', 0, 1, 0.005, 0), R('outw', 'Output White', 0, 1, 0.005, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 x=clamp((c.rgb-u_inb)/max(u_inw-u_inb,1e-4),0.0,1.0); x=pow(x,vec3(1.0/u_gamma)); o=vec4(mix(vec3(u_outb),vec3(u_outw),x),c.a); }' });

  fx({ id: 'mirror', name: 'Mirror', cat: 'Transform', params: [S('mode', 'Mode', ['Left → Right', 'Right → Left', 'Top → Bottom', 'Bottom → Top', 'Quad']), R('pos', 'Position', 0, 1, 0.001, 0.5)],
    frag: 'void main(){ vec2 uv=v_uv; float m=u_mode; if(m<0.5){ if(uv.x>u_pos) uv.x=2.0*u_pos-uv.x; } else if(m<1.5){ if(uv.x<u_pos) uv.x=2.0*u_pos-uv.x; } else if(m<2.5){ if(uv.y<1.0-u_pos) uv.y=2.0*(1.0-u_pos)-uv.y; } else if(m<3.5){ if(uv.y>1.0-u_pos) uv.y=2.0*(1.0-u_pos)-uv.y; } else { if(uv.x>u_pos) uv.x=2.0*u_pos-uv.x; if(uv.y<1.0-u_pos) uv.y=2.0*(1.0-u_pos)-uv.y; } o=T(clamp(uv,0.0,1.0)); }' });

  fx({ id: 'noise', name: 'Noise', cat: 'Stylize', params: [R('amount', 'Amount', 0, 1, 0.01, 0.2), B('mono', 'Monochrome', true), B('animated', 'Animated', true), R('size', 'Grain Size', 1, 16, 0.5, 1, 'px')],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 cell=floor(v_uv*u_res/max(u_size*u_px,1.0)); float t=u_animated>0.5? floor(u_time*30.0) : 0.0; vec2 k=cell+t*vec2(17.13,9.71); vec3 n=u_mono>0.5? vec3(hash12(k)) : vec3(hash12(k),hash12(k+31.7),hash12(k+71.3)); o=vec4(clamp(c.rgb+(n-0.5)*u_amount*1.5,0.0,1.0),c.a); }' });

  // Pinch/Punch — user-supplied fragment shader (falloff = (cos(pct·π)+1)/2), ported to GLSL ES 3.00
  fx({ id: 'pinch', name: 'Pinch/Punch', cat: 'Distort', params: [R('amount', 'Amount (+ punch / − pinch)', -100, 100, 1, 50), R('centerX', 'Center X', 0, 1, 0.001, 0.5), R('centerY', 'Center Y', 0, 1, 0.001, 0.5), R('radius', 'Radius', 0.001, 1.5, 0.001, 0.5)],
    frag: [
      'void main(){',
      '  vec2 center = vec2(u_centerX, u_centerY);',
      '  vec2 uv = v_uv - center;',
      '  float dist = length(uv);',
      '  float radius = max(u_radius, 0.001);',
      '  if(dist > 0.0 && dist < radius){',
      '    float pct = dist / radius;',
      '    float falloff = (cos(pct * 3.14159265) + 1.0) * 0.5;',
      '    uv -= normalize(uv) * (u_amount / 100.0) * falloff * dist;',
      '  }',
      '  o = T(clamp(uv + center, 0.0, 1.0));',
      '}'].join('\n') });

  fx({ id: 'pixelate', name: 'Pixelate', cat: 'Stylize', params: [R('size', 'Cell Size', 1, 200, 1, 16, 'px')],
    frag: 'void main(){ float s=max(1.0,u_size*u_px); vec2 uv=(floor(v_uv*u_res/s)+0.5)*s/u_res; o=T(uv); }' });

  fx({ id: 'posterize', name: 'Posterize', cat: 'Color', params: [R('levels', 'Levels', 2, 32, 1, 5)],
    frag: 'void main(){ vec4 c=T(v_uv); float L=max(u_levels,2.0); o=vec4(floor(c.rgb*L)/(L-1.0),c.a); o.rgb=clamp(o.rgb,0.0,1.0); }' });

  fx({ id: 'ripple', name: 'Ripple', cat: 'Distort', params: [R('amplitude', 'Amplitude', 0, 80, 0.5, 10, 'px'), R('wavelength', 'Wavelength', 4, 400, 1, 60, 'px'), R('speed', 'Speed', -10, 10, 0.1, 2), R('decay', 'Decay', 0, 10, 0.1, 1), CX, CY],
    frag: 'void main(){ vec2 p=(v_uv-vec2(u_cx,u_cy))*u_res; float r=length(p); float w=max(u_wavelength*u_px,1.0); float off=sin(r/w*2.0*PI-u_time*u_speed*2.0*PI)*u_amplitude*u_px*exp(-r/u_res.x*u_decay); vec2 dir=r>0.0? p/r : vec2(0.0); o=T(v_uv+dir*off/u_res); }' });

  /* ------- Sapphire-category style effects ------- */
  fx({ id: 's_zebrafycolor', name: 'S_ZebrafyColor', cat: 'Sapphire Stylize', mip: function (v, h) { return (v.sourceBlur || 0) * 0.02 * 0.95 * h >= 1.5; }, params: [
    S('mochaProject', 'Mocha Project', ['None (full frame)', 'Built-in matte']),
    R('blurMocha', 'Blur Mocha', 0, 100, 0.1, 0, 'px'), R('mochaOpacity', 'Mocha Opacity', 0, 1, 0.01, 1), B('invertMocha', 'Invert Mocha', false),
    R('resizeMocha', 'Resize Mocha', 0, 2, 0.01, 1), R('resizeRelX', 'Resize Rel X', 0, 2, 0.01, 1), R('resizeRelY', 'Resize Rel Y', 0, 2, 0.01, 1),
    R('shiftMochaX', 'Shift Mocha X', -1000, 1000, 1, 0, 'px'), R('shiftMochaY', 'Shift Mocha Y', -1000, 1000, 1, 0, 'px'),
    R('dilateMocha', 'Dilate Mocha', -100, 100, 0.5, 0, 'px'), S('dilationQuality', 'Dilation Quality', ['Fast', 'High']),
    B('bypassMocha', 'Bypass Mocha', false), B('showMochaOnly', 'Show Mocha Only', false), S('combineMasks', 'Combine Masks', ['Union', 'Intersect', 'Mocha Only']),
    R('sourceBlur', 'Source Blur', 0, 1, 0.001, 0.088), R('frequency', 'Frequency', 0.01, 50, 0.01, 3),
    R('freqRed', 'Freq Red', 0, 20, 0.01, 1), R('freqGreen', 'Freq Green', 0, 20, 0.01, 1.1), R('freqBlue', 'Freq Blue', 0, 20, 0.01, 1.2),
    R('phaseStart', 'Phase Start', -100, 100, 0.01, 0), R('phaseRed', 'Phase Red', -100, 100, 0.01, 0), R('phaseGreen', 'Phase Green', -100, 100, 0.01, 0), R('phaseBlue', 'Phase Blue', -100, 100, 0.01, 0), R('phaseSpeed', 'Phase Speed', -20, 20, 0.01, 0),
    R('brightness', 'Brightness', 0, 4, 0.01, 1), C('color', 'Color', '#ffffff'), R('offset', 'Offset', -8, 2, 0.01, 0), R('saturation', 'Saturation', 0, 10, 0.01, 1),
    R('scaleBySource', 'Scale By Source', 0, 1, 0.01, 0), R('scaleBySrcAmp', 'Scale By Src Amp', 0, 5, 0.01, 1), R('mixWithSource', 'Mix With Source', 0, 1, 0.01, 0), S('opacityMode', 'Opacity', ['Normal', 'All Opaque'])
  ],
    frag: [
      // Source Blur: Gaussian (σ = Source Blur × 2% of frame height, round, resolution independent). Taps are spaced ~0.95σ
      // apart and read the mip level that matches the spacing, so each tap is an area average (smooth, no ghost steps).
      // Cost is kept low so renders never stall: 3×3 taps for small blurs (σ < 3 px, incl. the default), 5×5 for larger ones.
      'vec4 srcBlur(vec2 uv){ float sig=max(u_sourceBlur,0.0)*0.02; float spx=sig*u_res.y; if(spx<0.35) return T(uv);',
      '  vec2 st=vec2(sig/aspect(),sig)*0.95; float lod=max(0.0,log2(st.y*u_res.y)); vec4 acc=vec4(0.0); float ws=0.0;',
      '  if(spx<3.0){ vec2 s3=st*(1.3/0.95); float l3=max(0.0,log2(s3.y*u_res.y)); for(int j=-1;j<=1;j++){ for(int i=-1;i<=1;i++){ float w=exp(-0.845*float(i*i+j*j)); acc+=textureLod(u_tex,uv+vec2(float(i),float(j))*s3,l3)*w; ws+=w; } } return acc/ws; }',
      '  for(int j=-2;j<=2;j++){ for(int i=-2;i<=2;i++){ float w=exp(-0.45125*float(i*i+j*j)); acc+=textureLod(u_tex,uv+vec2(float(i),float(j))*st,lod)*w; ws+=w; } }',
      '  return acc/ws; }',
      'void main(){',
      '  vec4 orig=T(v_uv); vec4 src=srcBlur(v_uv); float lum=luma(src.rgb);  // blurred source drives the stripes only',
      '  float field=(lum+(v_uv.y-0.5)*0.35)*u_frequency;',
      '  float timePhase=u_phaseStart+u_time*u_phaseSpeed;',
      '  vec3 stripe=0.5+0.5*cos(2.0*PI*(field*vec3(u_freqRed,u_freqGreen,u_freqBlue)+vec3(timePhase+u_phaseRed,timePhase+u_phaseGreen,timePhase+u_phaseBlue)));',
      '  vec3 col=stripe*u_color*u_brightness;',
      '  float stripeLum=luma(col); col=mix(vec3(stripeLum),col,u_saturation);',
      '  float srcScale=mix(1.0,1.0-lum,clamp(u_scaleBySource,0.0,1.0));',
      '  col=col*srcScale*u_scaleBySrcAmp+vec3(u_offset);',
      '  vec2 maskUV=(v_uv-0.5-vec2(u_shiftMochaX,-u_shiftMochaY)*u_px/u_res)/max(vec2(u_resizeMocha*u_resizeRelX,u_resizeMocha*u_resizeRelY),vec2(0.001))+0.5;',
      '  float ellipse=1.0-length((maskUV-0.5)*vec2(aspect(),1.0))*2.0;',
      '  float edge=max(u_blurMocha*u_px/max(u_res.y,1.0),0.001)+max(u_sourceBlur*0.005,0.0);',
      '  float matte=smoothstep(-edge,edge,ellipse+u_dilateMocha*u_px/max(u_res.y,1.0));',
      '  if(u_invertMocha>0.5) matte=1.0-matte;',
      '  if(u_mochaProject<0.5) matte=1.0;',
      '  if(u_showMochaOnly>0.5){ float m=u_bypassMocha>0.5?1.0:matte*u_mochaOpacity; o=vec4(vec3(m),orig.a); return; }',
      '  float m=u_bypassMocha>0.5?1.0:matte*u_mochaOpacity;',
      '  if(u_mochaProject>0.5&&u_bypassMocha<0.5){ if(u_combineMasks<0.5) m=max(m,orig.a); else if(u_combineMasks<1.5) m=min(m,orig.a); }',
      '  vec3 result=mix(col,orig.rgb,u_mixWithSource);',
      '  float alpha=u_opacityMode>0.5?1.0:orig.a;',
      '  o=vec4(clamp(mix(orig.rgb,result,m),0.0,1.0),alpha);',
      '}'].join('\n') });

  fx({ id: 's_shake', name: 'S_Shake', cat: 'Sapphire Distort', params: [
    R('xRandAmp', 'X Rand Amp', 0, 500, 0.1, 0.2, 'px'), R('xRandFreq', 'X Rand Freq', 0, 100, 0.01, 1), R('xWaveAmp', 'X Wave Amp', 0, 500, 0.1, 0, 'px'), R('xWaveFreq', 'X Wave Freq', 0, 100, 0.01, 0.5), R('xPhase', 'X Phase', -1000, 1000, 0.01, 0),
    R('yRandAmp', 'Y Rand Amp', 0, 500, 0.1, 0.1, 'px'), R('yRandFreq', 'Y Rand Freq', 0, 100, 0.01, 1), R('yWaveAmp', 'Y Wave Amp', 0, 500, 0.1, 0, 'px'), R('yWaveFreq', 'Y Wave Freq', 0, 100, 0.01, 0.5), R('yPhase', 'Y Phase', -1000, 1000, 0.01, 0),
    R('zRandAmp', 'Z Rand Amp', 0, 100, 0.01, 0, '%'), R('zRandFreq', 'Z Rand Freq', 0, 100, 0.01, 1), R('zWaveAmp', 'Z Wave Amp', 0, 100, 0.01, 0, '%'), R('zWaveFreq', 'Z Wave Freq', 0, 100, 0.01, 0.5), R('zPhase', 'Z Phase', -1000, 1000, 0.01, 0),
    R('tiltRandAmp', 'Tilt Rand Amp', 0, 360, 0.1, 0, '°'), R('tiltRandFreq', 'Tilt Rand Freq', 0, 100, 0.01, 1), R('tiltWaveAmp', 'Tilt Wave Amp', 0, 360, 0.1, 0, '°'), R('tiltWaveFreq', 'Tilt Wave Freq', 0, 100, 0.01, 0.5), R('tiltPhase', 'Tilt Phase', -1000, 1000, 0.01, 0),
    R('redAmp', 'Red Amplitude', 0, 10, 0.01, 1), R('greenAmp', 'Green Amplitude', 0, 10, 0.01, 1), R('blueAmp', 'Blue Amplitude', 0, 10, 0.01, 1),
    R('redPhase', 'Red Phase', -1000, 1000, 0.01, 0), R('greenPhase', 'Green Phase', -1000, 1000, 0.01, 0), R('bluePhase', 'Blue Phase', -1000, 1000, 0.01, 0),
    R('rgbRandomness', 'RGB Randomness', 0, 10, 0.01, 0), R('rgbFrequency', 'RGB Frequency', 0, 100, 0.01, 2)
  ], frag: [
    'float shakeRand(float t,float seed){ float i=floor(t); float f=fract(t); f=f*f*(3.0-2.0*f); return mix(hash12(vec2(i,seed)),hash12(vec2(i+1.0,seed)),f)*2.0-1.0; }',
    'float wave(float t,float f){ return sin(t*f*2.0*PI); }',
    'vec2 shakeAt(float ch,float cp){',
    '  float tx=u_time+u_xPhase+cp, ty=u_time+u_yPhase+cp, tz=u_time+u_zPhase+cp, tt=u_time+u_tiltPhase+cp;',
    '  float rx=shakeRand(tx*u_xRandFreq,17.0+ch)*u_xRandAmp + wave(tx,u_xWaveFreq)*u_xWaveAmp;',
    '  float ry=shakeRand(ty*u_yRandFreq,29.0+ch)*u_yRandAmp + wave(ty,u_yWaveFreq)*u_yWaveAmp;',
    '  float rz=shakeRand(tz*u_zRandFreq,43.0+ch)*u_zRandAmp + wave(tz,u_zWaveFreq)*u_zWaveAmp;',
    '  float rt=shakeRand(tt*u_tiltRandFreq,61.0+ch)*u_tiltRandAmp + wave(tt,u_tiltWaveFreq)*u_tiltWaveAmp;',
    '  float extra=shakeRand((u_time+cp)*u_rgbFrequency,83.0+ch)*u_rgbRandomness;',
    '  rx+=extra*u_xRandAmp; ry+=shakeRand((u_time+cp)*u_rgbFrequency,97.0+ch)*u_rgbRandomness*u_yRandAmp;',
    '  rz+=shakeRand((u_time+cp)*u_rgbFrequency,109.0+ch)*u_rgbRandomness*u_zRandAmp; rt+=shakeRand((u_time+cp)*u_rgbFrequency,127.0+ch)*u_rgbRandomness*u_tiltRandAmp;',
    '  return vec2(rx,ry);',
    '}',
    'vec2 shakenUV(vec2 uv,vec2 shift,float zoom,float angle){ vec2 asp=vec2(aspect(),1.0); vec2 p=(uv-0.5)*asp; p=rot2(p,radians(-angle)); p/=max(0.01,1.0+zoom*0.01); return p/asp+0.5-shift*vec2(u_px/u_res.x,-u_px/u_res.y); }',
    'void main(){',
    '  vec2 sr=shakeAt(0.0,u_redPhase), sg=shakeAt(1.0,u_greenPhase), sb=shakeAt(2.0,u_bluePhase);',
    '  float tr=u_time+u_tiltPhase+u_redPhase, tg=u_time+u_tiltPhase+u_greenPhase, tb=u_time+u_tiltPhase+u_bluePhase;',
    '  float zr=shakeRand((u_time+u_zPhase+u_redPhase)*u_zRandFreq,43.0)*u_zRandAmp+wave(u_time+u_zPhase+u_redPhase,u_zWaveFreq)*u_zWaveAmp+shakeRand((u_time+u_redPhase)*u_rgbFrequency,109.0)*u_rgbRandomness*u_zRandAmp;',
    '  float zg=shakeRand((u_time+u_zPhase+u_greenPhase)*u_zRandFreq,44.0)*u_zRandAmp+wave(u_time+u_zPhase+u_greenPhase,u_zWaveFreq)*u_zWaveAmp+shakeRand((u_time+u_greenPhase)*u_rgbFrequency,110.0)*u_rgbRandomness*u_zRandAmp;',
    '  float zb=shakeRand((u_time+u_zPhase+u_bluePhase)*u_zRandFreq,45.0)*u_zRandAmp+wave(u_time+u_zPhase+u_bluePhase,u_zWaveFreq)*u_zWaveAmp+shakeRand((u_time+u_bluePhase)*u_rgbFrequency,111.0)*u_rgbRandomness*u_zRandAmp;',
    '  float ar=shakeRand(tr*u_tiltRandFreq,61.0)*u_tiltRandAmp+wave(tr,u_tiltWaveFreq)*u_tiltWaveAmp+shakeRand((u_time+u_redPhase)*u_rgbFrequency,127.0)*u_rgbRandomness*u_tiltRandAmp;',
    '  float ag=shakeRand(tg*u_tiltRandFreq,62.0)*u_tiltRandAmp+wave(tg,u_tiltWaveFreq)*u_tiltWaveAmp+shakeRand((u_time+u_greenPhase)*u_rgbFrequency,128.0)*u_rgbRandomness*u_tiltRandAmp;',
    '  float ab=shakeRand(tb*u_tiltRandFreq,63.0)*u_tiltRandAmp+wave(tb,u_tiltWaveFreq)*u_tiltWaveAmp+shakeRand((u_time+u_bluePhase)*u_rgbFrequency,129.0)*u_rgbRandomness*u_tiltRandAmp;',
    '  vec2 ur=shakenUV(v_uv,sr*u_redAmp,zr*u_redAmp,ar*u_redAmp); vec2 ug=shakenUV(v_uv,sg*u_greenAmp,zg*u_greenAmp,ag*u_greenAmp); vec2 ub=shakenUV(v_uv,sb*u_blueAmp,zb*u_blueAmp,ab*u_blueAmp);',
    '  vec4 cr=TC(ur), cg=TC(ug), cb=TC(ub), base=T(v_uv);',
    '  o=vec4(cr.r,cg.g,cb.b,base.a);',
    '}'].join('\n') });

  var zebraGroups = { mochaProject: 'Mocha Matte', blurMocha: 'Mocha Matte', mochaOpacity: 'Mocha Matte', invertMocha: 'Mocha Matte', resizeMocha: 'Mocha Matte', resizeRelX: 'Mocha Matte', resizeRelY: 'Mocha Matte', shiftMochaX: 'Mocha Matte', shiftMochaY: 'Mocha Matte', dilateMocha: 'Mocha Matte', dilationQuality: 'Mocha Matte', bypassMocha: 'Mocha Matte', showMochaOnly: 'Mocha Matte', combineMasks: 'Mocha Matte', sourceBlur: 'Stripe Pattern', frequency: 'Stripe Pattern', freqRed: 'Stripe Pattern', freqGreen: 'Stripe Pattern', freqBlue: 'Stripe Pattern', phaseStart: 'Stripe Pattern', phaseRed: 'Stripe Pattern', phaseGreen: 'Stripe Pattern', phaseBlue: 'Stripe Pattern', phaseSpeed: 'Stripe Pattern', brightness: 'Color & Output', color: 'Color & Output', offset: 'Color & Output', saturation: 'Color & Output', scaleBySource: 'Color & Output', scaleBySrcAmp: 'Color & Output', mixWithSource: 'Color & Output', opacityMode: 'Color & Output' };
  L.filter(function (d) { return d.id === 's_zebrafycolor'; })[0].params.forEach(function (q) { q.group = zebraGroups[q.key]; });

  fx({ id: 's_tilescramble', name: 'S_TileScramble', cat: 'Sapphire Distort', params: [
    B('invertMocha', 'Invert Mocha', false), R('resizeMocha', 'Resize Mocha', 0, 2, 0.01, 1), R('resizeRelX', 'Resize Rel X', 0, 2, 0.01, 1), R('resizeRelY', 'Resize Rel Y', 0, 2, 0.01, 1),
    R('shiftMochaX', 'Shift Mocha X', -1000, 1000, 1, 0, 'px'), R('shiftMochaY', 'Shift Mocha Y', -1000, 1000, 1, 0, 'px'), R('dilateMocha', 'Dilate Mocha', -100, 100, 0.5, 0, 'px'), S('dilationQuality', 'Dilation Quality', ['Fast', 'High']),
    B('bypassMocha', 'Bypass Mocha', false), B('showMochaOnly', 'Show Mocha Only', false), S('combineMasks', 'Combine Masks', ['Union', 'Intersect', 'Mocha Only']),
    R('scrambleSpeed', 'Scramble Speed', -10, 10, 0.01, 0.1), R('scrambleRelX', 'Scramble Rel X', 0, 10, 0.01, 1), R('scrambleRelY', 'Scramble Rel Y', 0, 10, 0.01, 1),
    R('tiles', 'Tiles', 1, 100, 1, 10), R('tileRelWidth', 'Tile Rel Width', 0.01, 10, 0.01, 1), R('tileRelHeight', 'Tile Rel Height', 0.01, 10, 0.01, 1),
    R('tileShiftX', 'Tile Shift X', -1000, 1000, 1, 0, 'px'), R('tileShiftY', 'Tile Shift Y', -1000, 1000, 1, 0, 'px'), R('rotateWarpDir', 'Rotate Warp Dir', -360, 360, 1, 0, '°'),
    R('zDist', 'Z Dist', 0.01, 10, 0.01, 1), R('seed', 'Seed', 0, 1000, 0.001, 0.123), S('wrap', 'Wrap', ['No', 'Tile', 'Reflect']), B('filter', 'Filter', false),
    R('blurMatte', 'Blur Matte', 0, 100, 0.1, 0, 'px'), B('invertMatte', 'Invert Matte', false), S('matteUse', 'Matte Use', ['Luma', 'Alpha']), S('opacityMode', 'Opacity', ['Normal', 'All Opaque'])
  ], frag: [
    'vec2 tileRand(vec2 p){ return vec2(hash12(p+vec2(u_seed*19.19, u_seed*7.31)),hash12(p+vec2(u_seed*5.17+31.7,u_seed*13.13+91.9))); }',
    'float rawMatte(vec2 uv){ vec4 c=T(uv); return u_matteUse<0.5?luma(c.rgb):c.a; }',
    'float matteAt(vec2 uv){ float r=u_blurMatte*u_px/max(u_res.y,1.0); if(r<0.001) return rawMatte(uv); return (rawMatte(uv)*4.0+rawMatte(uv+vec2(r,0.0))+rawMatte(uv-vec2(r,0.0))+rawMatte(uv+vec2(0.0,r))+rawMatte(uv-vec2(0.0,r)))/8.0; }',
    'vec4 wrappedSample(vec2 uv,float filterOn){',
    '  if(u_wrap>0.5&&u_wrap<1.5) uv=fract(uv); else if(u_wrap>1.5) uv=mirrorUV(uv); else if(uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return vec4(0.0,0.0,0.0,1.0);',
    '  if(filterOn<0.5&&u_zDist>1.0) uv=(floor(uv*u_res)+0.5)/u_res;',
    '  return T(clamp(uv,0.0,1.0));',
    '}',
    'void main(){',
    '  vec2 maskUV=(v_uv-0.5-vec2(u_shiftMochaX,-u_shiftMochaY)*u_px/u_res)/max(vec2(u_resizeMocha*u_resizeRelX,u_resizeMocha*u_resizeRelY),vec2(0.001))+0.5;',
    '  float shape=1.0-length((maskUV-0.5)*vec2(aspect(),1.0))*2.0;',
    '  float soft=max(u_blurMatte*u_px/max(u_res.y,1.0),0.001); float mocha=smoothstep(-soft,soft,shape+u_dilateMocha*u_px/max(u_res.y,1.0));',
    '  if(u_invertMocha>0.5) mocha=1.0-mocha;',
    '  float inputMatte=matteAt(v_uv);',
    '  if(u_invertMatte>0.5) inputMatte=1.0-inputMatte;',
    '  float mask=mocha; if(u_bypassMocha>0.5) mask=1.0; else if(u_combineMasks<0.5) mask=max(mocha,inputMatte); else if(u_combineMasks<1.5) mask=min(mocha,inputMatte);',
    '  if(u_showMochaOnly>0.5){ o=vec4(vec3(u_bypassMocha>0.5?1.0:mocha),1.0); return; }',
    '  float tiles=max(1.0,u_tiles); vec2 grid=vec2(tiles,max(1.0,floor(tiles/max(aspect(),0.01)+0.5)));',
    '  vec2 boundaryShift=vec2(u_tileShiftX,-u_tileShiftY)*u_px/u_res; vec2 tc=(v_uv+boundaryShift)*grid; vec2 cell=floor(tc); vec2 local=fract(tc);',
    '  vec2 rnd=tileRand(cell); vec2 disp=(rnd-0.5)*u_scrambleSpeed*vec2(u_scrambleRelX,u_scrambleRelY); disp=rot2(disp,radians(u_rotateWarpDir));',
    '  vec2 warped=(local-0.5)/vec2(max(u_tileRelWidth,0.01),max(u_tileRelHeight,0.01)); warped=warped/max(u_zDist,0.01)+0.5+disp;',
    '  vec2 sampleUV=(cell+warped)/grid;',
    '  vec4 c=wrappedSample(sampleUV,u_filter); float alpha=u_opacityMode>0.5?1.0:c.a;',
    '  o=vec4(mix(T(v_uv).rgb,c.rgb,clamp(mask,0.0,1.0)),alpha);',
    '}'].join('\n') });

  var tileScrambleGroups = { invertMocha:'Mocha Mask', resizeMocha:'Mocha Mask', resizeRelX:'Mocha Mask', resizeRelY:'Mocha Mask', shiftMochaX:'Mocha Mask', shiftMochaY:'Mocha Mask', dilateMocha:'Mocha Mask', dilationQuality:'Mocha Mask', bypassMocha:'Mocha Mask', showMochaOnly:'Mocha Mask', combineMasks:'Mocha Mask', scrambleSpeed:'Scrambling', scrambleRelX:'Scrambling', scrambleRelY:'Scrambling', tiles:'Tile Layout', tileRelWidth:'Tile Layout', tileRelHeight:'Tile Layout', tileShiftX:'Tile Layout', tileShiftY:'Tile Layout', rotateWarpDir:'Tile Layout', zDist:'Tile Layout', seed:'Tile Layout', wrap:'Sampling & Matte', filter:'Sampling & Matte', blurMatte:'Sampling & Matte', invertMatte:'Sampling & Matte', matteUse:'Sampling & Matte', opacityMode:'Sampling & Matte' };
  L.filter(function (d) { return d.id === 's_tilescramble'; })[0].params.forEach(function (q) { q.group = tileScrambleGroups[q.key]; });

  fx({ id: 'v_focusblur', name: 'Focus Blur', cat: 'Blur', params: [R('radius', 'Blur Radius', 0, 200, 0.5, 24, 'px'), R('focusX', 'Focus X', 0, 1, 0.001, 0.5), R('focusY', 'Focus Y', 0, 1, 0.001, 0.5), R('focusSize', 'Focus Size', 0, 1, 0.005, 0.22), R('falloff', 'Falloff', 0.001, 1, 0.005, 0.18), S('shape', 'Shape', ['Circle', 'Horizontal Band', 'Vertical Band']), R('mix', 'Mix', 0, 1, 0.01, 1)], frag: [
    'vec2 focusP(vec2 uv){ vec2 d=uv-vec2(u_focusX,u_focusY); if(u_shape<0.5) return d*vec2(aspect(),1.0); if(u_shape<1.5) return vec2(0.0,d.y); return vec2(d.x,0.0); }',
    'void main(){ vec4 src=T(v_uv); float dist=length(focusP(v_uv)); float blurMask=smoothstep(u_focusSize,u_focusSize+u_falloff,dist); float rad=u_radius*u_px*blurMask; if(rad<0.5){ o=src; return; } vec4 acc=src; float ws=1.0; for(int i=0;i<32;i++){ float fi=float(i); float a=fi*2.39996323; float r=sqrt((fi+0.5)/32.0)*rad; float w=1.0-(fi/32.0)*0.25; acc+=T(v_uv+vec2(cos(a),sin(a))*r/u_res)*w; ws+=w; } vec4 blurred=acc/ws; o=mix(src,blurred,u_mix); }'
  ].join('\n') });

  fx({ id: 'v_broadcastcolors', name: 'Broadcast Colors', cat: 'Color', params: [S('standard', 'Standard', ['NTSC 601', 'PAL 601', 'HD 709', 'UHD 2020'], 2), S('method', 'Legalize', ['Clip', 'Compress']), R('strength', 'Strength', 0, 1, 0.01, 1), R('blackLevel', 'Black Level', 0, 20, 0.01, 6.27, '%'), R('whiteLevel', 'White Level', 70, 100, 0.01, 92.16, '%'), R('chromaLimit', 'Chroma Limit', 0, 60, 0.01, 43.92, '%'), R('mix', 'Mix', 0, 1, 0.01, 1)], frag: [
    'void main(){ vec4 c=T(v_uv); float kr=u_standard<1.5?0.299:(u_standard<2.5?0.2126:0.2627); float kb=u_standard<1.5?0.114:(u_standard<2.5?0.0722:0.0593); float kg=1.0-kr-kb;',
    '  float y=dot(c.rgb,vec3(kr,kg,kb)); float cb=(c.b-y)/(2.0*(1.0-kb)); float cr=(c.r-y)/(2.0*(1.0-kr));',
    '  float lo=u_blackLevel*0.01, hi=max(lo+0.001,u_whiteLevel*0.01), lim=u_chromaLimit*0.01;',
    '  float legalY=u_method<0.5?clamp(y,lo,hi):lo+clamp(y,0.0,1.0)*(hi-lo);',
    '  vec2 chroma=vec2(cb,cr); if(u_method<0.5) chroma=clamp(chroma,vec2(-lim),vec2(lim)); else { float peak=max(abs(chroma.x),abs(chroma.y)); chroma*=min(1.0,lim/max(peak,0.0001)); }',
    '  vec3 legal=vec3(legalY+2.0*(1.0-kr)*chroma.y, legalY-2.0*kb*(1.0-kb)/kg*chroma.x-2.0*kr*(1.0-kr)/kg*chroma.y, legalY+2.0*(1.0-kb)*chroma.x);',
    '  o=vec4(clamp(mix(c.rgb,legal,u_strength*u_mix),0.0,1.0),c.a);',
    '}'].join('\n') });

  fx({ id: 's_aurora', name: 'S_Aurora', cat: 'Sapphire Lighting', params: [R('intensity', 'Intensity', 0, 3, 0.01, 1.1), R('speed', 'Speed', 0, 3, 0.01, 0.4), R('scale', 'Scale', 0.2, 4, 0.01, 1), R('hue', 'Hue', 0, 360, 1, 135, '°'), R('height', 'Height', 0.05, 1, 0.01, 0.6), S('blend', 'Blend', ['Screen', 'Add', 'Over'])],
    frag: 'void main(){ vec4 c=T(v_uv); float t=u_time*u_speed; float x=v_uv.x*aspect()*u_scale; vec3 col=vec3(0.0); for(int i=0;i<3;i++){ float fi=float(i); float y0=1.0-u_height+0.2*(fbm(vec2(x*0.8+fi*7.3,t*0.25+fi*1.7))-0.5)+fi*0.05; float dy=v_uv.y-y0; float streak=0.3+0.7*pow(vnoise(vec2(x*9.0+fi*13.0+t*0.8,fi+t*0.1)),1.5); float gl = dy>0.0 ? exp(-dy*3.5/max(u_height,0.05)) : exp(dy*35.0); float k=gl*streak*(0.9-fi*0.2); vec3 cc=hsv2rgb(vec3(fract(u_hue/360.0+clamp(dy,0.0,1.0)*0.3+fi*0.04),0.8,1.0)); col+=cc*k; } col*=u_intensity; vec3 r; if(u_blend<0.5) r=1.0-(1.0-c.rgb)*(1.0-clamp(col,0.0,1.0)); else if(u_blend<1.5) r=c.rgb+col; else r=mix(c.rgb,col,clamp(luma(col),0.0,1.0)); o=vec4(clamp(r,0.0,1.0),max(c.a,clamp(luma(col),0.0,1.0))); }' });

  fx({ id: 's_filmdamage', name: 'S_FilmDamage', cat: 'Sapphire Stylize', params: [R('grain', 'Grain', 0, 1, 0.01, 0.3), R('scratches', 'Scratches', 0, 1, 0.01, 0.5), R('dust', 'Dust', 0, 1, 0.01, 0.4), R('flicker', 'Flicker', 0, 1, 0.01, 0.3), R('tint', 'Sepia Tint', 0, 1, 0.01, 0.6), R('vignette', 'Vignette', 0, 1, 0.01, 0.45), R('jitter', 'Gate Weave', 0, 1, 0.01, 0.25)],
    frag: 'void main(){ float fr=floor(u_time*24.0); vec2 uv=v_uv; uv.y+=(hash12(vec2(fr,1.0))-0.5)*0.012*u_jitter; uv.x+=(hash12(vec2(fr,2.0))-0.5)*0.005*u_jitter; vec4 c=T(uv); vec3 col=c.rgb; float l=luma(col); col=mix(col,vec3(l)*vec3(1.07,0.95,0.78),u_tint); col*=1.0+(hash12(vec2(fr,3.0))-0.5)*u_flicker*0.45; col+=(hash12(v_uv*u_res+fr*13.1)-0.5)*u_grain*0.35; for(int i=0;i<4;i++){ float fi=float(i); float on=step(1.0-u_scratches*0.7,hash12(vec2(fr*0.37,fi*7.1))); float xp=hash12(vec2(floor(fr/(3.0+fi)),fi*3.3)); float w=0.0007+0.0015*hash12(vec2(fi,fr)); float ln=1.0-smoothstep(0.0,w,abs(v_uv.x-xp)); col=mix(col,fi<2.0?col*0.3:vec3(0.95),ln*on*0.8); } for(int i=0;i<7;i++){ float fi=float(i); vec2 pos=vec2(hash12(vec2(fr,fi*5.0)),hash12(vec2(fi*9.0,fr))); float r=0.002+0.007*hash12(vec2(fr+fi,3.0)); float on=step(1.0-u_dust*0.8,hash12(vec2(fr*1.3,fi))); float d=length((v_uv-pos)*vec2(aspect(),1.0)); col=mix(col,vec3(0.04),(1.0-smoothstep(r*0.4,r,d))*on); } vec2 q=v_uv-0.5; col*=1.0-u_vignette*dot(q,q)*2.4; o=vec4(clamp(col,0.0,1.0),c.a); }' });

  fx({ id: 's_digitaldamage', name: 'S_DigitalDamage', cat: 'Sapphire Stylize', params: [
      S('mode', 'Damage Style', ['Block Glitch', 'Datamosh Smear', 'Pixel Sort', 'Line Tear', 'Compression Artifacts', 'Signal Corruption', 'Everything']),
      R('amount', 'Damage Amount', 0, 1, 0.01, 0.6), R('seed', 'Random Seed', 0, 999, 1, 0), R('rate', 'Change Rate', 0, 60, 0.1, 10, '/s'), R('bursts', 'Burst Gaps', 0, 1, 0.01, 0.25),
      R('blocksize', 'Block Size', 4, 400, 1, 48, 'px'), R('blockvar', 'Block Size Variation', 0, 1, 0.01, 0.6), R('baspect', 'Block Aspect (W:H)', 0.2, 8, 0.01, 2),
      R('density', 'Block Density', 0, 1, 0.01, 0.35), R('shift', 'Max Block Shift', 0, 1500, 1, 140, 'px'), S('shiftdir', 'Shift Direction', ['Horizontal', 'Vertical', 'Both', 'Random Angle']),
      R('stretch', 'Block Stretch', 0, 1, 0.01, 0.4), R('pixelate', 'Block Pixelate', 1, 64, 1, 1, 'px'),
      R('smear', 'Datamosh Smear', 0, 1, 0.01, 0.15), R('smearlen', 'Smear Length', 0, 1500, 1, 220, 'px'), R('flow', 'Motion Flow Scale', 0.2, 10, 0.01, 2),
      R('sort', 'Pixel Sort', 0, 1, 0.01, 0), R('sortthr', 'Sort Threshold', 0, 1, 0.01, 0.4), R('sortlen', 'Sort Length', 4, 800, 1, 260, 'px'), S('sortdir', 'Sort Direction', ['Down', 'Up', 'Right', 'Left']),
      R('lines', 'Line Tears', 0, 1, 0.01, 0.25), R('lineh', 'Tear Height', 1, 200, 1, 12, 'px'), R('scan', 'Interlace Offset', 0, 40, 0.5, 0, 'px'),
      R('rgbsplit', 'RGB Split', 0, 200, 0.5, 8, 'px'), R('colorshift', 'Color Damage', 0, 1, 0.01, 0.4), S('colorm', 'Color Damage Type', ['Channel Swap', 'Hue Rotate', 'Invert', 'Posterize', 'False Color', 'Random (all)'], 5),
      R('compress', 'Compression Blocks', 0, 1, 0.01, 0.2), R('chroma', 'Chroma Subsampling', 0, 1, 0.01, 0.3), R('posterize', 'Posterize', 0, 1, 0.01, 0),
      R('noise', 'Digital Noise', 0, 1, 0.01, 0.15), R('macro', 'Decoder Macroblocks', 0, 1, 0.01, 0.1), R('opacity', 'Mix With Original', 0, 1, 0.01, 1)],
    frag: [
      'vec3 colDamage(vec3 c,float h,float m){ float md=m; if(m>4.5) md=floor(h*4.999);',
      '  if(md<0.5){ float k=floor(fract(h*7.3)*5.0); return k<1.0?c.brg:k<2.0?c.gbr:k<3.0?c.bgr:k<4.0?c.rbg:c.grb; }',
      '  if(md<1.5){ vec3 hs=rgb2hsv(c); hs.x=fract(hs.x+0.2+h*0.6); hs.y=min(1.0,hs.y*1.4+0.15); return hsv2rgb(hs); }',
      '  if(md<2.5) return 1.0-c;',
      '  if(md<3.5) return floor(c*2.0+0.5)/2.0;',
      '  float l=luma(c); return hsv2rgb(vec3(fract(l*1.7+h),0.9,0.35+0.65*l)); }',
      'void main(){',
      '  float m=u_mode, kB=1.0,kS=0.4,kP=0.0,kL=0.6,kC=0.5,kN=0.6,kCol=1.0, bB=0.0,bS=0.0,bP=0.0,bL=0.0,bC=0.0,bN=0.0;',
      '  if(m<0.5){ bB=0.15; }',
      '  else if(m<1.5){ kB=0.5; kS=1.0; bS=0.55; kL=0.2; }',
      '  else if(m<2.5){ kB=0.1; kS=0.0; kP=1.0; bP=0.7; kL=0.1; kC=0.0; kN=0.1; kCol=0.4; }',
      '  else if(m<3.5){ kB=0.15; kS=0.0; kL=1.0; bL=0.5; kC=0.1; }',
      '  else if(m<4.5){ kB=0.25; kS=0.2; kL=0.0; kC=1.0; bC=0.55; kCol=0.4; }',
      '  else if(m<5.5){ kB=0.5; kS=0.0; kL=0.7; kN=1.0; bN=0.45; }',
      '  else { kB=1.0;kS=1.0;kP=1.0;kL=1.0;kC=1.0;kN=1.0; bB=0.1;bS=0.25;bP=0.35;bL=0.2;bC=0.2;bN=0.2; }',
      '  float ts=floor(u_time*u_rate)+u_seed*17.0;',
      '  float on=1.0-step(hash12(vec2(ts,41.3)),u_bursts*0.8)*0.92; float A=u_amount*on;',
      '  vec2 px=v_uv*u_res, uv=v_uv; vec4 orig=T(v_uv);',
      '  if(A<=0.0005){ o=orig; return; }',
      // interlace + line tears
      '  if(u_scan>0.0){ float ln=floor(px.y/max(u_px,0.5)); uv.x+=mod(ln,2.0)*u_scan*u_px/u_res.x*A; }',
      '  float eL=clamp(u_lines*kL+bL,0.0,1.0)*A, lh=max(u_lineh*u_px,1.0), row=floor(px.y/lh);',
      '  float tearOn=step(hash12(vec2(row,ts*1.37+u_seed)),eL*0.35);',
      '  uv.x+=tearOn*(hash12(vec2(row*1.7,ts+3.0))-0.5)*2.0*(u_shift*0.6+40.0)*u_px/u_res.x;',
      // variable-size blocks
      '  float eB=clamp(u_density*kB+bB,0.0,1.0)*A, asq=sqrt(max(u_baspect,0.05));',
      '  vec2 bs=max(vec2(u_blocksize*u_px*asq,u_blocksize*u_px/asq),vec2(2.0)), cell=floor(px/bs);',
      '  if(hash12(cell+vec2(ts*0.73,u_seed+5.0))<u_blockvar*0.75){ bs*=0.5; cell=floor(px/bs); if(hash12(cell+vec2(ts*1.1,u_seed+9.0))<u_blockvar*0.5){ bs*=0.5; cell=floor(px/bs); } }',
      '  vec2 cid=cell+bs*0.0137; float hit=step(hash12(cid+vec2(ts*2.31,u_seed)),eB*0.6);',
      '  if(hit>0.5){ float h2=hash12(cid*1.31+ts), h3=hash12(cid*2.17+ts*0.5); vec2 dir, bf=fract(px/bs), sbf=bf; float sd=u_shiftdir;',
      '    if(sd<0.5) dir=vec2(1.0,0.0); else if(sd<1.5) dir=vec2(0.0,1.0); else if(sd<2.5) dir=h3<0.5?vec2(1.0,0.0):vec2(0.0,1.0); else { float an=h3*6.2831; dir=vec2(cos(an),sin(an)); }',
      '    float st=u_stretch*step(hash12(cid+7.7),0.7); if(h3<0.5) sbf.y=mix(bf.y,hash12(cid+3.3),st); else sbf.x=mix(bf.x,hash12(cid+4.4),st);',
      '    vec2 bpx=(cell+sbf)*bs+dir*(h2-0.5)*2.0*u_shift*u_px;',
      '    if(u_pixelate>1.5){ float pq=u_pixelate*u_px; bpx=(floor(bpx/pq)+0.5)*pq; }',
      '    uv=bpx/u_res+(uv-v_uv); }',
      // base sample with RGB split
      '  float rs=u_rgbsplit*u_px/u_res.x*A*(1.0+hit*1.5+tearOn*2.0);',
      '  vec4 base=T(uv); vec3 col=vec3(T(uv+vec2(rs,0.0)).r,base.g,T(uv-vec2(rs,0.0)).b);',
      // datamosh smear along a noise motion field, per macroblock
      '  float eS=clamp(u_smear*kS+bS,0.0,1.0)*A;',
      '  if(eS>0.0){ float tq=floor(u_time*u_rate*0.5)+u_seed; vec2 q=v_uv*vec2(aspect(),1.0)*u_flow;',
      '    vec2 mv=normalize(vec2(vnoise(q+vec2(tq*1.3,0.0))-0.5,vnoise(q+vec2(5.2,tq*0.7))-0.5)+1e-4);',
      '    vec2 mcell=floor(px/max(u_blocksize*u_px*0.5,4.0)); float mh=hash12(mcell+vec2(tq,u_seed+2.0));',
      '    if(mh<eS*0.8){ vec2 ss=mv*u_smearlen*u_px/u_res*(0.35+0.65*fract(mh*17.3)); vec3 acc=vec3(0.0);',
      '      for(int k=0;k<8;k++){ float f=float(k)/7.0; acc+=T(uv-ss*f*f).rgb; } col=mix(col,acc/8.0,0.9); } }',
      // pixel sort streaks
      '  float eP=clamp(u_sort*kP+bP,0.0,1.0)*A;',
      '  if(eP>0.0&&luma(col)>u_sortthr){ vec2 sd2=u_sortdir<0.5?vec2(0.0,1.0):u_sortdir<1.5?vec2(0.0,-1.0):u_sortdir<2.5?vec2(-1.0,0.0):vec2(1.0,0.0);',
      '    float lane=abs(sd2.y)>0.5?floor(px.x/max(u_px,0.5)):floor(px.y/max(u_px,0.5)); float lr=hash12(vec2(lane,floor(ts*0.25)+u_seed));',
      '    float stp=u_sortlen*u_px*(0.25+0.75*lr)/32.0; vec3 best=col, first=col; float bl=luma(col);',
      '    for(int k=1;k<=32;k++){ vec3 s=T(uv+sd2*stp*float(k)/u_res).rgb; float l=luma(s); if(l<u_sortthr) break; first=s; if(l>bl){ bl=l; best=s; } }',
      '    col=mix(col,mix(first,best,0.45),eP); }',
      // compression: 8x8 DCT-like blocks + ringing, chroma subsampling, posterize
      '  float eC=clamp(u_compress*kC+bC,0.0,1.0)*A;',
      '  if(eC>0.0){ float g8=max(8.0*u_px,2.0); vec2 b8=floor(px/g8), c8=(b8+0.5)*g8;',
      '    vec3 av=(T((c8+vec2(-0.25,-0.25)*g8)/u_res).rgb+T((c8+vec2(0.25,-0.25)*g8)/u_res).rgb+T((c8+vec2(-0.25,0.25)*g8)/u_res).rgb+T((c8+vec2(0.25,0.25)*g8)/u_res).rgb)*0.25;',
      '    float hb=hash12(b8+vec2(ts*0.3,u_seed)); vec2 f8=fract(px/g8); float fr=1.0+floor(hb*3.0);',
      '    float ring=cos(f8.x*PI*fr)*cos(f8.y*PI*(4.0-fr))*0.1;',
      '    col=mix(col,av+ring,eC*0.85*step(hb,0.35+0.65*eC)); }',
      '  float eCh=u_chroma*A*max(kC,0.4); if(eCh>0.0){ float g16=max(16.0*u_px,4.0); vec3 cc=T((floor(px/g16)+0.5)*g16/u_res).rgb; col=mix(col,luma(col)+(cc-luma(cc)),eCh); }',
      '  if(u_posterize>0.0){ float lv=mix(48.0,3.0,u_posterize*A); col=floor(col*lv+0.5)/lv; }',
      // per-block colour damage
      '  float eCol=clamp(u_colorshift*kCol,0.0,1.0)*A;',
      '  if((hit>0.5||tearOn>0.5)&&eCol>0.0){ float hc=hash12(cid*3.7+vec2(ts*1.9,tearOn*row)); if(hc<eCol) col=colDamage(col,fract(hc*13.7),u_colorm); }',
      // signal corruption: noise sparkle + green/magenta macroblocks
      '  float nz=clamp(u_noise*kN+bN*0.6,0.0,1.0)*A; if(nz>0.0){ float h=hash12(floor(px/max(u_px,0.5))+fract(ts*0.618)*1000.0);',
      '    col+=(h-0.5)*nz*0.3; if(h>1.0-nz*0.012) col=vec3(step(0.5,fract(h*91.0)),step(0.5,fract(h*57.0)),step(0.5,fract(h*33.0))); }',
      '  float mc=clamp(u_macro*kN+bN*0.5,0.0,1.0)*A; if(mc>0.0){ float gs=max(u_blocksize*u_px*0.4,6.0); vec2 g=floor(px/gs); float cols=ceil(u_res.x/gs);',
      '    float rh=hash12(vec2(g.y,ts*0.37+u_seed+11.0)), sx=floor(hash12(vec2(g.y*1.3,ts+u_seed))*cols), rl=2.0+hash12(vec2(g.y*2.1,ts))*cols;',
      '    if(rh<mc*0.3&&g.x>=sx&&g.x<sx+rl){ vec3 sm=T(vec2(px.x,(g.y+1.0)*gs+1.0)/u_res).rgb; float l=luma(sm); float tint=fract(rh*977.0);',
      '      col=tint<0.55?vec3(0.04,0.35+0.55*l,0.08):tint<0.8?vec3(0.5+0.4*l,0.08,0.5):sm*vec3(0.6,1.1,0.6); } }',
      '  o=vec4(mix(orig.rgb,clamp(col,0.0,1.0),u_opacity),max(base.a,orig.a*(1.0-u_opacity)));',
      '}'].join('\n') });
  fx({ id: 's_jpegdamage', name: 'S_JPEGDamage', cat: 'Sapphire Stylize', params: [R('blocksize', 'Block Size', 4, 64, 1, 16, 'px'), R('damage', 'Damage', 0, 1, 0.01, 0.55), R('chroma', 'Chroma Bleed', 0, 1, 0.01, 0.6), R('glitch', 'Glitch Blocks', 0, 1, 0.01, 0.35), R('speed', 'Change Rate', 0, 5, 0.01, 1)],
    frag: 'void main(){ float bs=max(2.0,u_blocksize*u_px); vec2 px=v_uv*u_res; vec2 blk=floor(px/bs); float fr=floor(u_time*u_speed*10.0); float rnd=hash12(blk+fr*0.123); vec2 uv=v_uv; if(rnd<u_glitch*0.25){ uv.x+=(hash12(blk*1.7+fr)-0.5)*0.15; uv.y+=(hash12(blk*2.3+fr)-0.5)*0.05; } vec2 bc=(floor(uv*u_res/bs)+0.5)*bs/u_res; vec2 q=vec2(bs*0.25)/u_res; vec4 c=T(uv); vec4 avg=(T(bc)+T(bc+q)+T(bc-q)+T(bc+vec2(q.x,-q.y)))*0.25; float dm=u_damage; vec3 detail=c.rgb-avg.rgb; float lev=mix(16.0,2.0,dm); detail=floor(detail*lev+0.5)/lev; vec3 col=avg.rgb+detail*(1.0-dm*0.7); vec2 cbc=(floor(uv*u_res/(bs*2.0))+0.5)*(bs*2.0)/u_res; vec3 cc=T(cbc).rgb; float Lm=luma(col); col=mix(col,Lm+(cc-luma(cc)),u_chroma); vec2 f=fract(px/bs); float ring=cos(f.x*PI*floor(rnd*4.0+1.0))*cos(f.y*PI*floor(hash12(blk+3.1)*4.0+1.0)); col+=ring*0.07*dm*step(0.55,rnd); if(rnd>1.0-u_glitch*0.08) col=col.brg; o=vec4(clamp(col,0.0,1.0),c.a); }' });

  fx({ id: 's_tvdamage', name: 'S_TVDamage', cat: 'Sapphire Stylize', params: [
      S('mode', 'Damage Style', ['Analog Broadcast', 'Old CRT', 'Bad Reception', 'VHS Ghosting', 'Signal Loss', 'Surveillance Cam']),
      R('scanlines', 'Scan Lines', 0, 1, 0.01, 0.5), R('linesize', 'Line Size', 1, 12, 0.5, 2, 'px'),
      R('roll', 'Roll Bar', 0, 1, 0.01, 0.3), R('rollspeed', 'Roll Speed', -3, 3, 0.01, 0.8),
      R('noise', 'Snow', 0, 1, 0.01, 0.25), R('snowsize', 'Snow Size', 1, 8, 0.5, 1, 'px'),
      R('distortion', 'Wobble', 0, 1, 0.01, 0.35), R('wobfreq', 'Wobble Frequency', 1, 200, 1, 40),
      R('tear', 'Tear Rate', 0, 1, 0.01, 0.3), R('tearsize', 'Tear Size', 0, 1, 0.01, 0.4),
      R('vhold', 'Vertical Hold Slip', 0, 1, 0.01, 0),
      R('bleed', 'Color Bleed', 0, 1, 0.01, 0.4), R('ghost', 'Ghosting', 0, 1, 0.01, 0.2), R('ghostoff', 'Ghost Offset', 0, 60, 0.5, 12, 'px'),
      R('curve', 'Screen Curvature', 0, 1, 0.01, 0), S('mask', 'Phosphor Mask', ['Auto (by style)', 'None', 'Aperture Grille', 'Shadow Mask', 'Slot Mask']), R('maskamt', 'Mask Strength', 0, 1, 0.01, 0.35),
      R('flicker', 'Flicker', 0, 1, 0.01, 0.15), R('sat', 'Saturation', 0, 2, 0.01, 1), R('bright', 'Brightness', 0, 2, 0.01, 1), R('contrast', 'Contrast', 0, 2, 0.01, 1),
      R('vignette', 'Vignette', 0, 1, 0.01, 0.5), C('tint', 'Tint', '#ffffff'), R('speed', 'Animation Speed', 0, 4, 0.01, 1)],
    frag: [
      'void main(){',
      '  float m=u_mode, t=u_time*u_speed;',
      '  float kScan=1.0,kNoise=1.0,kDist=1.0,kTear=1.0,kBleed=1.0,kGhost=1.0,kCurve=0.0,kSat=1.0,kRoll=1.0,autoMask=0.0;',
      '  if(m>0.5&&m<1.5){ kCurve=0.45; autoMask=1.0; kNoise=0.5; kDist=0.5; kTear=0.3; }',
      '  else if(m>1.5&&m<2.5){ kNoise=2.0; kDist=1.6; kTear=2.0; kGhost=1.5; kRoll=1.5; }',
      '  else if(m>2.5&&m<3.5){ kGhost=3.0; kBleed=1.8; kDist=0.7; kNoise=0.6; }',
      '  else if(m>3.5&&m<4.5){ kNoise=1.5; kTear=2.5; }',
      '  else if(m>4.5){ kSat=0.0; kNoise=1.2; kScan=1.3; kDist=0.4; autoMask=0.0; }',
      '  vec2 uv=v_uv;',
      '  float cv=clamp(u_curve+kCurve,0.0,1.0); vec2 q=uv*2.0-1.0; q*=1.0+cv*0.25*vec2(q.y*q.y,q.x*q.x); uv=q*0.5+0.5;',
      '  if(cv>0.001&&(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0)){ o=vec4(0.0,0.0,0.0,1.0); return; }',
      '  uv.y=fract(uv.y+t*u_vhold*0.5);',
      '  float D=u_distortion*kDist; uv.x+=(sin(uv.y*u_wobfreq+t*5.0)*0.002+(vnoise(vec2(uv.y*u_wobfreq*2.0,t*20.0))-0.5)*0.01)*D*3.0;',
      '  float tf=floor(t*12.0), tr=u_tear*kTear; float tearOn=step(1.0-tr*0.3,hash12(vec2(tf,7.0))); float ty=hash12(vec2(tf,3.0)); float th=0.02+u_tearsize*0.12;',
      '  uv.x+=tearOn*(hash12(vec2(tf,9.0))-0.5)*0.3*(0.2+u_tearsize)*smoothstep(th,0.0,abs(uv.y-ty));',
      '  vec2 off=vec2(u_bleed*kBleed*6.0*u_px/u_res.x,0.0);',
      '  vec3 col=vec3(T(uv+off).r,T(uv).g,T(uv-off).b); float a=T(uv).a;',
      '  float G=u_ghost*kGhost; if(G>0.0){ vec3 gh=T(uv-vec2(u_ghostoff*u_px/u_res.x,0.0)).rgb; col=mix(col,max(col,gh),clamp(G*0.5,0.0,1.0)); col+=gh*G*0.12; }',
      '  if(m>3.5&&m<4.5){ float band=floor(uv.y*18.0); float drop=step(0.86,hash12(vec2(band,floor(t*8.0)))); col=mix(col,vec3(hash12(v_uv*u_res+t*61.0)),drop*0.9); float frz=step(0.97,hash12(vec2(floor(t*3.0),2.0))); col=mix(col,vec3(0.05,0.08,0.4),frz*0.8); }',
      '  float L=dot(col,vec3(0.299,0.587,0.114)); col=mix(vec3(L),col,u_sat*kSat); col=(col-0.5)*u_contrast+0.5; col*=u_bright*u_tint;',
      '  if(m>4.5){ col*=vec3(0.85,1.0,0.88); }',
      '  float rb=fract(uv.y*0.7-t*u_rollspeed*0.8); float bar=smoothstep(0.0,0.15,rb)*smoothstep(0.35,0.15,rb); col*=1.0-bar*0.6*clamp(u_roll*kRoll,0.0,1.0);',
      '  float ls=max(u_linesize*u_px,0.75); float sl=0.5+0.5*sin(v_uv.y*u_res.y*PI/ls); col*=1.0-clamp(u_scanlines*kScan,0.0,1.0)*0.55*(1.0-sl);',
      '  float mm = u_mask<0.5 ? (autoMask>0.5?2.0:1.0) : u_mask;',
      '  if(mm>1.5 && u_maskamt>0.0){ vec2 px=v_uv*u_res/max(u_px*1.5,1.0); vec3 mk; float c;',
      '    if(mm<2.5){ c=mod(floor(px.x),3.0); }',
      '    else if(mm<3.5){ c=mod(floor(px.x)+mod(floor(px.y),2.0)*1.5,3.0); c=floor(c); }',
      '    else { c=mod(floor(px.x),3.0); if(mod(floor(px.y)+floor(px.x/3.0)*2.0,4.0)<1.0) c=3.0; }',
      '    mk = c<0.5?vec3(1.0,0.35,0.35) : c<1.5?vec3(0.35,1.0,0.35) : c<2.5?vec3(0.35,0.35,1.0) : vec3(0.2);',
      '    col*=mix(vec3(1.0),mk*1.5,u_maskamt); }',
      '  float N=clamp(u_noise*kNoise,0.0,1.0); vec2 sc=floor(v_uv*u_res/max(u_snowsize*u_px,1.0)); float n=hash12(sc+floor(t*60.0)*vec2(13.1,7.7)); col=mix(col,vec3(n),N*0.5);',
      '  col*=1.0+(hash12(vec2(floor(t*30.0),5.0))-0.5)*u_flicker*0.5;',
      '  vec2 vq=v_uv-0.5; col*=1.0-u_vignette*dot(vq,vq)*2.5;',
      '  o=vec4(clamp(col,0.0,1.0),a);',
      '}'].join('\n') });

  fx({ id: 's_vhs', name: 'S_VHS', cat: 'Sapphire Stylize', params: [R('tracking', 'Tracking Error', 0, 1, 0.01, 0.35), R('shift', 'Chroma Shift', -20, 20, 0.1, 4, 'px'), R('noise', 'Tape Noise', 0, 1, 0.01, 0.3), R('jitter', 'Line Jitter', 0, 1, 0.01, 0.3), R('saturation', 'Saturation', 0, 2, 0.01, 0.85), R('blur', 'Softness', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ float t=u_time; vec2 uv=v_uv; uv.x+=(hash12(vec2(floor(uv.y*240.0),floor(t*30.0)))-0.5)*0.004*u_jitter; float bp=fract(t*0.13); float band=smoothstep(0.04,0.0,abs(uv.y-(1.0-bp)))*u_tracking; uv.x+=band*(hash12(vec2(floor(uv.y*300.0),floor(t*40.0)))-0.5)*0.06; float bottom=smoothstep(0.035,0.0,uv.y)*u_tracking; uv.x+=bottom*0.03*sin(uv.y*200.0+t*20.0); vec3 yc=vec3(0.0); vec3 cc=vec3(0.0); for(int i=-3;i<=3;i++){ float fi=float(i); yc+=T(uv+vec2(fi*u_blur*1.5*u_px/u_res.x,0.0)).rgb; cc+=T(uv+vec2((fi*u_blur*4.0+u_shift)*u_px/u_res.x,0.0)).rgb; } yc/=7.0; cc/=7.0; vec3 col=luma(yc)+(cc-luma(cc))*u_saturation; col+=band*hash12(v_uv*u_res+t)*0.6; col+=(hash12(v_uv*u_res*0.5+floor(t*30.0))-0.5)*u_noise*0.25; col=mix(col,col*vec3(1.05,0.98,1.08),0.5); o=vec4(clamp(col,0.0,1.0),T(v_uv).a); }' });

  fx({ id: 's_warppolar', name: 'S_WarpPolar', cat: 'Sapphire Distort', params: [S('mode', 'Mode', ['Rect → Polar', 'Polar → Rect']), R('amount', 'Amount', 0, 1, 0.01, 1), R('rotate', 'Rotate', -360, 360, 1, 0, '°'), R('zoom', 'Zoom', 0.2, 4, 0.01, 1)],
    frag: 'void main(){ vec2 uv; if(u_mode<0.5){ vec2 p=toP(v_uv)/u_zoom; float r=length(p)/0.5; float a=atan(p.y,p.x)+radians(u_rotate); uv=vec2(fract(a/(2.0*PI)+0.5),1.0-r); } else { float a=v_uv.x*2.0*PI+radians(u_rotate); float r=(1.0-v_uv.y)*0.5*u_zoom; uv=toUV(vec2(cos(a),sin(a))*r); } vec2 fin=mix(v_uv,uv,u_amount); o=TC(fin); }' });

  fx({ id: 's_warppuff', name: 'S_WarpPuff', cat: 'Sapphire Distort', params: [
      S('mode', 'Mode', ['Puff (billow)', 'Bulge Cells', 'Turbulent', 'Ridged', 'Swirl Puffs', 'Radial Puff']),
      R('amount', 'Amount', 0, 300, 0.5, 35, 'px'), R('frequency', 'Frequency', 0.2, 30, 0.1, 3),
      R('octaves', 'Detail (Octaves)', 1, 6, 1, 4), R('rough', 'Roughness', 0.1, 0.9, 0.01, 0.5),
      R('speed', 'Speed', 0, 5, 0.01, 0.5), R('evolve', 'Evolution', 0, 100, 0.01, 0),
      R('puff', 'Puff', 0, 2, 0.01, 1),
      R('drift', 'Drift Speed', 0, 2, 0.01, 0), R('driftang', 'Drift Angle', 0, 360, 1, 0, '°'),
      R('cx', 'Center X', 0, 1, 0.001, 0.5), R('cy', 'Center Y', 0, 1, 0.001, 0.5),
      R('chroma', 'Chromatic Split', 0, 1, 0.01, 0),
      S('edge', 'Edges', ['Transparent', 'Clamp', 'Repeat', 'Mirror'], 1), R('seed', 'Seed', 0, 100, 1, 0)],
    frag: [
      'float fbmN(vec2 p){ float v=0.0,a=0.5,s=0.0; for(int i=0;i<6;i++){ if(float(i)>=u_octaves) break; float n=vnoise(p); if(u_mode>1.5&&u_mode<2.5) n=abs(n*2.0-1.0); else if(u_mode>2.5&&u_mode<3.5){ n=1.0-abs(n*2.0-1.0); n*=n; } v+=a*n; s+=a; p=p*2.03+vec2(17.1,9.3); a*=u_rough; } return v/max(s,1e-4); }',
      'vec4 SMP(vec2 uv){ if(u_edge<0.5) return TC(uv); if(u_edge<1.5) return T(clamp(uv,0.0,1.0)); if(u_edge<2.5) return T(fract(uv)); return T(mirrorUV(uv)); }',
      'void main(){',
      '  vec2 asp=vec2(aspect(),1.0); float t=u_time*u_speed+u_evolve;',
      '  vec2 base=v_uv*asp*u_frequency+vec2(u_seed*7.31,u_seed*3.17)+vec2(cos(radians(u_driftang)),sin(radians(u_driftang)))*u_drift*u_time;',
      '  vec2 d=vec2(0.0);',
      '  if(u_mode<0.5||(u_mode>1.5&&u_mode<3.5)){',
      '    float n=fbmN(base+vec2(t,0.0));',
      '    d=vec2(fbmN(base+vec2(t*0.7,3.1)+n),fbmN(base+vec2(5.2,1.3)-vec2(0.0,t)+n))-0.5;',
      '    float e=0.08; vec2 gr=vec2(fbmN(base+vec2(e,0.0)+vec2(t,0.0))-n, fbmN(base+vec2(0.0,e)+vec2(t,0.0))-n)/e;',
      '    d+=gr*0.08*u_puff;',
      '  } else if(u_mode<1.5){',
      '    vec2 cell=floor(base), f=fract(base); vec2 best=vec2(0.0); float bd=9.0;',
      '    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 c=g+vec2(hash12(cell+g),hash12(cell+g+19.7)); float dd=length(f-c); if(dd<bd){ bd=dd; best=f-c; } }',
      '    float ph=hash12(cell+floor(best+0.5)+3.3)*6.2831; float pulse=0.6+0.4*sin(t*2.0+ph);',
      '    d=-best*smoothstep(0.75,0.0,bd)*pulse*u_puff*2.4;',
      '  } else if(u_mode<4.5){',
      '    float ang=(fbmN(base+vec2(t*0.5,t*0.3))-0.5)*6.2831*(0.5+u_puff); d=vec2(cos(ang),sin(ang))*fbmN(base*0.5-vec2(t*0.2))*0.5;',
      '  } else {',
      '    vec2 pc=(v_uv-vec2(u_cx,u_cy))*asp; float r=length(pc); vec2 dir=r>1e-4?pc/r:vec2(0.0); float a2=atan(pc.y,pc.x);',
      '    float n=fbmN(vec2(a2*u_frequency*0.6,r*u_frequency)+vec2(t,0.0)+vec2(u_seed));',
      '    d=dir*(n-0.5)*u_puff*1.4;',
      '  }',
      '  vec2 off=d*u_amount*u_px/u_res*2.0;',
      '  if(u_chroma>0.0){ vec4 cr=SMP(v_uv+off*(1.0+u_chroma*0.6)), cg=SMP(v_uv+off), cb=SMP(v_uv+off*(1.0-u_chroma*0.6)); o=vec4(cr.r,cg.g,cb.b,max(max(cr.a,cg.a),cb.a)); }',
      '  else o=SMP(v_uv+off);',
      '}'].join('\n') });

  fx({ id: 's_warptransform', name: 'S_WarpTransform', cat: 'Sapphire Distort', params: [
      S('mode', 'Mode', ['2D Transform', '3D Tilt', 'Corner Pin']),
      R('scale', 'Scale', 1, 800, 0.5, 100, '%'), R('scalex', 'Scale X', 1, 400, 0.5, 100, '%'), R('scaley', 'Scale Y', 1, 400, 0.5, 100, '%'),
      R('shiftx', 'Shift X', -4000, 4000, 1, 0, 'px'), R('shifty', 'Shift Y', -4000, 4000, 1, 0, 'px'),
      R('rotate', 'Rotate', -720, 720, 0.1, 0, '°'), R('pivx', 'Pivot X', 0, 1, 0.001, 0.5), R('pivy', 'Pivot Y', 0, 1, 0.001, 0.5),
      R('shearx', 'Shear X', -2, 2, 0.01, 0), R('sheary', 'Shear Y', -2, 2, 0.01, 0),
      R('perspx', 'Perspective X', -1.5, 1.5, 0.01, 0), R('perspy', 'Perspective Y', -1.5, 1.5, 0.01, 0),
      R('tiltx', 'Tilt X (3D)', -180, 180, 0.1, 0, '°'), R('tilty', 'Tilt Y (3D)', -180, 180, 0.1, 0, '°'), R('fov', 'Field of View (3D)', 10, 150, 1, 50, '°'), S('backface', 'Back Face (3D)', ['Show', 'Hide', 'Mirror']),
      R('tlx', 'Corner TL X', -1, 2, 0.001, 0), R('tly', 'Corner TL Y', -1, 2, 0.001, 0), R('trx', 'Corner TR X', -1, 2, 0.001, 1), R('try_', 'Corner TR Y', -1, 2, 0.001, 0),
      R('brx', 'Corner BR X', -1, 2, 0.001, 1), R('bry', 'Corner BR Y', -1, 2, 0.001, 1), R('blx', 'Corner BL X', -1, 2, 0.001, 0), R('bly', 'Corner BL Y', -1, 2, 0.001, 1),
      S('wrap', 'Edges', ['Transparent', 'Repeat', 'Mirror', 'Clamp', 'Edge Color']), C('bg', 'Edge Color', '#000000'), R('soft', 'Edge Softness', 0, 60, 0.5, 0, 'px')],
    frag: [
      'vec4 SMP(vec2 uv){ vec2 u2=uv; if(u_wrap>0.5&&u_wrap<1.5) u2=fract(uv); else if(u_wrap>1.5&&u_wrap<2.5) u2=mirrorUV(uv); vec4 c=T(clamp(u2,0.0,1.0));',
      '  if(u_wrap<0.5||u_wrap>3.5){ vec2 dd=min(uv,1.0-uv)*u_res; float dm=min(dd.x,dd.y); float s=u_soft*u_px; float a= s>0.01 ? smoothstep(0.0,s,dm) : step(0.0,dm); if(u_wrap>3.5) return mix(vec4(u_bg,1.0),c,a); return vec4(c.rgb,c.a*a); }',
      '  return c; }',
      'void main(){',
      '  vec2 asp=vec2(aspect(),1.0); vec2 uv; float sc=u_scale/100.0;',
      '  if(u_mode<0.5){',
      '    vec2 piv=vec2(u_pivx,1.0-u_pivy); vec2 p=(v_uv-piv)*asp;',
      '    p-=vec2(u_shiftx,-u_shifty)*u_px/u_res.y; p=rot2(p,radians(u_rotate));',
      '    p=vec2(p.x-p.y*u_shearx,p.y-p.x*u_sheary);',
      '    p/=vec2(u_scalex,u_scaley)/100.0*sc;',
      '    float w=1.0+p.x*u_perspx+p.y*u_perspy; if(w<0.05){ o=vec4(0.0); return; } p/=w;',
      '    uv=p/asp+piv;',
      '  } else if(u_mode<1.5){',
      '    vec2 p=(v_uv-0.5)*asp-vec2(u_shiftx,-u_shifty)*u_px/u_res.y;',
      '    float f=0.5/tan(radians(u_fov)*0.5); vec3 ro=vec3(0.0,0.0,f); vec3 rd=normalize(vec3(p,-f));',
      '    float ax=radians(u_tiltx), ay=radians(u_tilty), az=radians(u_rotate);',
      '    mat3 rx=mat3(1.0,0.0,0.0, 0.0,cos(ax),sin(ax), 0.0,-sin(ax),cos(ax));',
      '    mat3 ry=mat3(cos(ay),0.0,-sin(ay), 0.0,1.0,0.0, sin(ay),0.0,cos(ay));',
      '    mat3 rz=mat3(cos(az),sin(az),0.0, -sin(az),cos(az),0.0, 0.0,0.0,1.0);',
      '    mat3 Rm=rz*ry*rx; vec3 n=Rm*vec3(0.0,0.0,1.0);',
      '    float den=dot(rd,n); if(abs(den)<1e-5){ o=vec4(0.0); return; }',
      '    float tt=-dot(ro,n)/den; if(tt<0.0){ o=vec4(0.0); return; }',
      '    vec3 hit=ro+rd*tt; vec3 lc=transpose(Rm)*hit;',
      '    bool back=dot(n,ro-hit)<0.0;',
      '    if(back&&u_backface>0.5&&u_backface<1.5){ o=vec4(0.0); return; }',
      '    if(back&&u_backface>1.5) lc.x=-lc.x;',
      '    vec2 lp=lc.xy/(vec2(u_scalex,u_scaley)/100.0*sc);',
      '    uv=lp/asp+0.5;',
      '  } else {',
      '    vec2 P0=vec2(u_blx,1.0-u_bly), P1=vec2(u_brx,1.0-u_bry), P2=vec2(u_trx,1.0-u_try_), P3=vec2(u_tlx,1.0-u_tly);',
      '    float dx1=P1.x-P2.x, dx2=P3.x-P2.x, dx3=P0.x-P1.x+P2.x-P3.x, dy1=P1.y-P2.y, dy2=P3.y-P2.y, dy3=P0.y-P1.y+P2.y-P3.y;',
      '    float a,b,c,d,e,ff,gg,hh;',
      '    if(abs(dx3)<1e-6&&abs(dy3)<1e-6){ a=P1.x-P0.x; b=P2.x-P1.x; c=P0.x; d=P1.y-P0.y; e=P2.y-P1.y; ff=P0.y; gg=0.0; hh=0.0; }',
      '    else { float den=dx1*dy2-dx2*dy1; gg=(dx3*dy2-dx2*dy3)/den; hh=(dx1*dy3-dx3*dy1)/den; a=P1.x-P0.x+gg*P1.x; b=P3.x-P0.x+hh*P3.x; c=P0.x; d=P1.y-P0.y+gg*P1.y; e=P3.y-P0.y+hh*P3.y; ff=P0.y; }',
      '    mat3 M=mat3(a,d,gg, b,e,hh, c,ff,1.0); vec3 r=inverse(M)*vec3(v_uv,1.0);',
      '    if(r.z<=0.0){ o=vec4(0.0); return; } uv=r.xy/r.z;',
      '  }',
      '  o=SMP(uv);',
      '}'].join('\n') });

  fx({ id: 's_warpwaves2', name: 'S_WarpWaves2', cat: 'Sapphire Distort', params: [R('amp1', 'Amplitude 1', 0, 150, 0.5, 15, 'px'), R('freq1', 'Frequency 1', 0, 40, 0.1, 5), R('amp2', 'Amplitude 2', 0, 150, 0.5, 8, 'px'), R('freq2', 'Frequency 2', 0, 40, 0.1, 13), R('speed', 'Speed', -10, 10, 0.1, 1), R('angle', 'Angle', 0, 360, 1, 0, '°')],
    frag: 'void main(){ vec2 p=toP(v_uv); vec2 dir=vec2(cos(radians(u_angle)),sin(radians(u_angle))); vec2 perp=vec2(-dir.y,dir.x); float t=u_time*u_speed; float w=sin(dot(p,dir)*u_freq1*2.0*PI+t*2.0*PI)*u_amp1+sin(dot(p,perp)*u_freq2*2.0*PI-t*3.1)*u_amp2; vec2 off=perp*w*u_px/u_res.y; o=T(mirrorUV(toUV(p+off))); }' });

  fx({ id: 'sepia', name: 'Sepia', cat: 'Color', params: [R('amount', 'Amount', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 s=vec3(dot(c.rgb,vec3(0.393,0.769,0.189)),dot(c.rgb,vec3(0.349,0.686,0.168)),dot(c.rgb,vec3(0.272,0.534,0.131))); o=vec4(mix(c.rgb,clamp(s,0.0,1.0),u_amount),c.a); }' });

  fx({ id: 'sharpen', name: 'Sharpen', cat: 'Blur', params: [R('amount', 'Amount', 0, 5, 0.01, 1), R('radius', 'Radius', 0.5, 6, 0.1, 1, 'px')],
    frag: 'void main(){ vec2 d=u_radius*max(u_px,0.5)/u_res; vec4 c=T(v_uv); vec4 b=(T(v_uv+vec2(d.x,0.0))+T(v_uv-vec2(d.x,0.0))+T(v_uv+vec2(0.0,d.y))+T(v_uv-vec2(0.0,d.y)))*0.25; o=vec4(clamp(c.rgb+(c.rgb-b.rgb)*u_amount,0.0,1.0),c.a); }' });

  fx({ id: 'skew', name: 'Skew', cat: 'Transform', params: [R('x', 'Skew X', -70, 70, 0.5, 15, '°'), R('y', 'Skew Y', -70, 70, 0.5, 0, '°')],
    frag: 'void main(){ vec2 p=toP(v_uv); p.x-=p.y*tan(radians(u_x)); p.y-=p.x*tan(radians(u_y)); o=TC(toUV(p)); }' });

  fx({ id: 'spinblur', name: 'Spin Blur', cat: 'Blur', params: [R('angle', 'Angle', 0, 90, 0.1, 10, '°'), CX, CY],
    frag: 'void main(){ vec2 c0=vec2(u_cx,u_cy); vec2 p=(v_uv-c0)*vec2(aspect(),1.0); vec4 acc=vec4(0.0); for(int i=0;i<32;i++){ float a=(float(i)/31.0-0.5)*radians(u_angle); vec2 q=rot2(p,a); acc+=T(q/vec2(aspect(),1.0)+c0); } o=acc/32.0; }' });

  // Swirl — user-supplied fragment shader (angle = strength/100 · pct² · 2π), ported to GLSL ES 3.00
  fx({ id: 'swirl', name: 'Swirl', cat: 'Distort', params: [R('strength', 'Strength', -1000, 1000, 1, 100), R('centerX', 'Center X', 0, 1, 0.001, 0.5), R('centerY', 'Center Y', 0, 1, 0.001, 0.5), R('radius', 'Radius', 0.001, 1.5, 0.001, 0.5)],
    frag: [
      'void main(){',
      '  vec2 center = vec2(u_centerX, u_centerY);',
      '  vec2 uv = v_uv - center;',
      '  float dist = length(uv);',
      '  float radius = max(u_radius, 0.001);',
      '  if(dist < radius){',
      '    float pct = 1.0 - (dist / radius);',
      '    float angle = (u_strength / 100.0) * pct * pct * 6.28318;',
      '    float s = sin(angle), c = cos(angle);',
      '    uv = mat2(c, -s, s, c) * uv;',
      '  }',
      '  o = T(clamp(uv + center, 0.0, 1.0));',
      '}'].join('\n') });

  fx({ id: 'threshold', name: 'Threshold', cat: 'Color', params: [R('level', 'Level', 0, 1, 0.005, 0.5), R('smooth', 'Smoothness', 0, 0.5, 0.005, 0.02)],
    frag: 'void main(){ vec4 c=T(v_uv); float l=luma(c.rgb); float v=smoothstep(u_level-u_smooth,u_level+u_smooth+1e-4,l); o=vec4(vec3(v),c.a); }' });

  fx({ id: 'vignette', name: 'Vignette', cat: 'Stylize', params: [R('amount', 'Amount', 0, 1, 0.01, 0.6), R('size', 'Size', 0, 1.5, 0.01, 0.8), R('softness', 'Softness', 0.01, 1, 0.01, 0.5), R('roundness', 'Roundness', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 q=(v_uv-0.5)*mix(vec2(1.0),vec2(aspect(),1.0),u_roundness); float d=length(q)/0.7071; float v=1.0-u_amount*smoothstep(u_size-u_softness,u_size+1e-3,d); o=vec4(c.rgb*v,c.a); }' });

  var waveWarpParams = [
    R('amplitude', 'Legacy Amplitude', 0, 300, 0.5, 12, 'px'), R('wavelength', 'Legacy Wavelength', 4, 1200, 1, 90, 'px'), R('speed', 'Legacy Speed', -10, 10, 0.1, 1), S('direction', 'Legacy Direction', ['Horizontal', 'Vertical', 'Both']), S('type', 'Wave Type', ['Sine', 'Square', 'Triangle', 'Sawtooth']), R('phase', 'Legacy Phase', 0, 360, 1, 0, '°'),
    R('horizontalAmplitude', 'Horizontal Amplitude', 0, 300, 0.5, 12, 'px'), R('horizontalSpacing', 'Horizontal Spacing', 4, 1200, 1, 90, 'px'), R('horizontalPhase', 'Horizontal Phase', -360, 360, 1, 0, '°'), R('horizontalSpeed', 'Horizontal Speed', -10, 10, 0.1, 1),
    R('verticalAmplitude', 'Vertical Amplitude', 0, 300, 0.5, 0, 'px'), R('verticalSpacing', 'Vertical Spacing', 4, 1200, 1, 90, 'px'), R('verticalPhase', 'Vertical Phase', -360, 360, 1, 0, '°'), R('verticalSpeed', 'Vertical Speed', -10, 10, 0.1, 1), S('waveType', 'Wave Type', ['Sine', 'Square', 'Triangle', 'Sawtooth']),
    R('angle', 'Angle', -360, 360, 1, 0, '°'), R('secondaryAmplitude', 'Secondary Amplitude', 0, 200, 0.5, 0, 'px'), R('secondaryWavelength', 'Secondary Spacing', 4, 1200, 1, 45, 'px'), R('secondarySpeed', 'Secondary Speed', -10, 10, 0.1, 1.7), R('secondaryPhase', 'Secondary Phase', 0, 360, 1, 90, '°'),
    R('centerX', 'Falloff Center X', 0, 1, 0.001, 0.5), R('centerY', 'Falloff Center Y', 0, 1, 0.001, 0.5), R('falloff', 'Falloff', 0, 1, 0.005, 0), S('edges', 'Edges', ['Clamp', 'Transparent', 'Repeat', 'Mirror']), R('mix', 'Mix', 0, 1, 0.01, 1)
  ];
  waveWarpParams.slice(0, 4).forEach(function (q) { q.hidden = true; });
  waveWarpParams[4].hidden = true;
  waveWarpParams[5].hidden = true;
  fx({ id: 'wavewarp', name: 'Wave Warp', cat: 'Distort', params: waveWarpParams, frag: [
    'float wave(float x){ float f=fract(x); if(u_waveType<0.5) return sin(x*2.0*PI); if(u_waveType<1.5) return f<0.5?1.0:-1.0; if(u_waveType<2.5) return 1.0-4.0*abs(f-0.5); return f*2.0-1.0; }',
    'vec4 waveSample(vec2 uv){ if(u_edges>0.5&&u_edges<1.5) return TC(uv); if(u_edges>1.5&&u_edges<2.5) uv=fract(uv); else if(u_edges>2.5) uv=mirrorUV(uv); return T(clamp(uv,0.0,1.0)); }',
    'void main(){ vec2 px=v_uv*u_res; float hx=max(u_horizontalSpacing*u_px,1.0), vy=max(u_verticalSpacing*u_px,1.0), sh=max(u_secondaryWavelength*u_px,1.0);',
    '  float fall=1.0; if(u_falloff>0.0){ float d=length((v_uv-vec2(u_centerX,u_centerY))*vec2(aspect(),1.0)); fall=1.0-smoothstep(0.0,u_falloff,d); }',
    '  vec2 dir=vec2(cos(radians(u_angle)),sin(radians(u_angle))), perp=vec2(-dir.y,dir.x);',
    '  float hxPhase=u_time*u_horizontalSpeed+u_horizontalPhase/360.0, vyPhase=u_time*u_verticalSpeed+u_verticalPhase/360.0, sp=u_time*u_secondarySpeed+u_secondaryPhase/360.0;',
    '  float dx=(wave(dot(px,perp)/hx+hxPhase)*u_horizontalAmplitude+wave(dot(px,perp)/sh+sp)*u_secondaryAmplitude)*u_px*fall;',
    '  float dy=(wave(dot(px,dir)/vy+vyPhase)*u_verticalAmplitude+wave(dot(px,dir)/sh+sp)*u_secondaryAmplitude)*u_px*fall;',
    '  vec2 uv=v_uv+(dir*dx+perp*dy)/u_res; vec4 warped=waveSample(uv); o=mix(T(v_uv),warped,u_mix);',
    '}'].join('\n') });

  var waveWarpGroups = { horizontalAmplitude:'Horizontal', horizontalSpacing:'Horizontal', horizontalPhase:'Horizontal', horizontalSpeed:'Horizontal', verticalAmplitude:'Vertical', verticalSpacing:'Vertical', verticalPhase:'Vertical', verticalSpeed:'Vertical', waveType:'Wave Shape', angle:'Wave Shape', secondaryAmplitude:'Wave Detail', secondaryWavelength:'Wave Detail', secondarySpeed:'Wave Detail', secondaryPhase:'Wave Detail', centerX:'Falloff & Edges', centerY:'Falloff & Edges', falloff:'Falloff & Edges', edges:'Falloff & Edges', mix:'Falloff & Edges' };
  waveWarpParams.forEach(function (q) { q.group = waveWarpGroups[q.key] || null; });

  fx({ id: 'zoomblur', name: 'Zoom Blur', cat: 'Blur', params: [R('amount', 'Amount', 0, 1, 0.005, 0.25), CX, CY],
    frag: 'void main(){ vec2 c0=vec2(u_cx,u_cy); vec2 d=v_uv-c0; vec4 acc=vec4(0.0); for(int i=0;i<32;i++){ float s=1.0-u_amount*float(i)/31.0; acc+=T(c0+d*s); } o=acc/32.0; }' });


  /* ------- Vegas Pro-style effects (VEGAS FX category) ------- */
  var VG = 'Vegas FX';
  fx({ id: 'v_blackrestore', name: 'Black Restore', cat: VG, params: [R('threshold', 'Threshold', 0, 0.5, 0.005, 0.1), R('amount', 'Amount', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); float l=luma(c.rgb); vec3 r=c.rgb*smoothstep(0.0,max(u_threshold,1e-4),l); o=vec4(mix(c.rgb,r,u_amount),c.a); }' });

  fx({ id: 'v_border', name: 'Border', cat: VG, params: [R('size', 'Size', 0, 400, 1, 40, 'px'), C('color', 'Color', '#000000'), R('soft', 'Softness', 0, 200, 1, 0, 'px'), S('style', 'Style', ['Solid', 'Fade'])],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 px=v_uv*u_res; float d=min(min(px.x,u_res.x-px.x),min(px.y,u_res.y-px.y)); float s=u_size*u_px, sf=max(u_soft*u_px,0.5); float m = u_style<0.5 ? 1.0-smoothstep(s-sf,s,d) : 1.0-smoothstep(0.0,s+sf,d); o=mix(c,vec4(u_color,1.0),m); }' });

  fx({ id: 'v_bricon', name: 'Brightness and Contrast', cat: VG, params: [R('brightness', 'Brightness', -1, 1, 0.01, 0), R('contrast', 'Contrast', -1, 1, 0.01, 0.2), R('center', 'Contrast Center', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ vec4 c=T(v_uv); float k=u_contrast>=0.0? 1.0/(1.0-u_contrast*0.99) : 1.0+u_contrast; o=vec4(clamp((c.rgb+u_brightness-u_center)*k+u_center,0.0,1.0),c.a); }' });

  fx({ id: 'v_bumpmap', name: 'Bump Map', cat: VG, params: [R('angle', 'Light Angle', 0, 360, 1, 135, '°'), R('elev', 'Light Elevation', 5, 90, 1, 45, '°'), R('height', 'Bump Height', 0, 30, 0.1, 12), R('intensity', 'Intensity', 0, 1, 0.01, 0.8), C('light', 'Light Color', '#ffffff')],
    frag: 'float L(vec2 o2){ return luma(T(v_uv+o2*max(u_px,0.5)/u_res).rgb); } void main(){ vec4 c=T(v_uv); float dx=L(vec2(1.0,0.0))-L(vec2(-1.0,0.0)); float dy=L(vec2(0.0,1.0))-L(vec2(0.0,-1.0)); vec3 n=normalize(vec3(-dx*u_height,-dy*u_height,1.0)); float a=radians(u_angle), e=radians(u_elev); vec3 ld=normalize(vec3(cos(a)*cos(e),sin(a)*cos(e),sin(e))); float sh=max(dot(n,ld),0.0); float spec=pow(max(dot(reflect(-ld,n),vec3(0.0,0.0,1.0)),0.0),24.0); vec3 lit=c.rgb*u_light*(sh/max(sin(e),0.1))+spec*0.35*u_light; o=vec4(clamp(mix(c.rgb,lit,u_intensity),0.0,1.0),c.a); }' });

  fx({ id: 'v_chblend', name: 'Channel Blend', cat: VG, params: [R('rr', 'Red ← Red', -2, 2, 0.01, 1), R('rg', 'Red ← Green', -2, 2, 0.01, 0), R('rb', 'Red ← Blue', -2, 2, 0.01, 0), R('gr', 'Green ← Red', -2, 2, 0.01, 0), R('gg', 'Green ← Green', -2, 2, 0.01, 1), R('gb', 'Green ← Blue', -2, 2, 0.01, 0), R('br', 'Blue ← Red', -2, 2, 0.01, 0), R('bg', 'Blue ← Green', -2, 2, 0.01, 0), R('bb', 'Blue ← Blue', -2, 2, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 r=vec3(dot(c.rgb,vec3(u_rr,u_rg,u_rb)),dot(c.rgb,vec3(u_gr,u_gg,u_gb)),dot(c.rgb,vec3(u_br,u_bg,u_bb))); o=vec4(clamp(r,0.0,1.0),c.a); }' });

  fx({ id: 'v_chromablur', name: 'Chroma Blur', cat: VG, params: [R('radius', 'Radius', 0, 60, 0.5, 8, 'px')],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 acc=vec3(0.0); for(int i=0;i<24;i++){ float fi=float(i); float a=fi*2.39996; float r=sqrt((fi+0.5)/24.0)*u_radius*u_px; acc+=T(v_uv+vec2(cos(a),sin(a))*r/u_res).rgb; } acc/=24.0; o=vec4(clamp(luma(c.rgb)+(acc-luma(acc)),0.0,1.0),c.a); }' });

  fx({ id: 'v_colorcorr', name: 'Color Corrector', cat: VG, params: [C('shadows', 'Low (Shadows)', '#808080'), C('mids', 'Mid (Midtones)', '#808080'), C('highs', 'High (Highlights)', '#808080'), R('sat', 'Saturation', 0, 3, 0.01, 1), R('gamma', 'Gamma', 0.2, 3, 0.01, 1), R('gain', 'Gain', 0, 3, 0.01, 1), R('offset', 'Offset', -1, 1, 0.01, 0)],
    frag: 'void main(){ vec4 c=T(v_uv); float l=luma(c.rgb); float ws=1.0-smoothstep(0.0,0.5,l), wh=smoothstep(0.5,1.0,l), wm=1.0-ws-wh; vec3 r=c.rgb+(u_shadows-0.5)*0.6*ws+(u_mids-0.5)*0.6*wm+(u_highs-0.5)*0.6*wh; r=r*u_gain+u_offset; r=pow(max(r,0.0),vec3(1.0/u_gamma)); float l2=luma(r); r=mix(vec3(l2),r,u_sat); o=vec4(clamp(r,0.0,1.0),c.a); }' });

  fx({ id: 'v_colorgrad', name: 'Color Gradient', cat: VG, params: [C('c1', 'Color 1', '#ff7a00'), C('c2', 'Color 2', '#3a00ff'), S('type', 'Type', ['Linear', 'Radial']), R('angle', 'Angle', 0, 360, 1, 90, '°'), S('blend', 'Blend', ['Normal', 'Multiply', 'Screen', 'Overlay', 'Soft Light']), R('opacity', 'Opacity', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=toP(v_uv); float t; if(u_type<0.5){ vec2 d=vec2(cos(radians(u_angle)),sin(radians(u_angle))); t=clamp(dot(p,d)/(0.5*(abs(d.x)*aspect()+abs(d.y)))*0.5+0.5,0.0,1.0); } else t=clamp(length(p)/(0.5*length(vec2(aspect(),1.0))),0.0,1.0); vec3 g=mix(u_c1,u_c2,t); vec3 b=c.rgb; vec3 r; if(u_blend<0.5) r=g; else if(u_blend<1.5) r=b*g; else if(u_blend<2.5) r=1.0-(1.0-b)*(1.0-g); else if(u_blend<3.5) r=mix(2.0*b*g,1.0-2.0*(1.0-b)*(1.0-g),step(0.5,b)); else r=mix(2.0*b*g+b*b*(1.0-2.0*g),sqrt(b)*(2.0*g-1.0)+2.0*b*(1.0-g),step(0.5,g)); o=vec4(mix(b,clamp(r,0.0,1.0),u_opacity),c.a); }' });

  fx({ id: 'v_convkernel', name: 'Convolution Kernel', cat: VG, params: [S('kernel', 'Kernel', ['Sharpen', 'Blur', 'Edge Detect', 'Emboss', 'Outline', 'Laplacian']), R('strength', 'Strength', 0, 2, 0.01, 1), R('bias', 'Bias', -1, 1, 0.01, 0), R('size', 'Sample Size', 0.5, 4, 0.1, 1, 'px')],
    frag: 'void main(){ vec4 c=T(v_uv); float k[9]; float sum=1.0; float b=0.0; if(u_kernel<0.5){ k=float[9](0.,-1.,0.,-1.,5.,-1.,0.,-1.,0.); } else if(u_kernel<1.5){ k=float[9](1.,2.,1.,2.,4.,2.,1.,2.,1.); sum=16.0; } else if(u_kernel<2.5){ k=float[9](-1.,-1.,-1.,-1.,8.,-1.,-1.,-1.,-1.); } else if(u_kernel<3.5){ k=float[9](-2.,-1.,0.,-1.,1.,1.,0.,1.,2.); b=0.0; } else if(u_kernel<4.5){ k=float[9](-1.,-1.,-1.,-1.,9.,-1.,-1.,-1.,-1.); } else { k=float[9](0.,1.,0.,1.,-4.,1.,0.,1.,0.); b=0.5; } vec3 acc=vec3(0.0); int n=0; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ acc+=T(v_uv+vec2(float(x),float(-y))*u_size*max(u_px,0.5)/u_res).rgb*k[n]; n++; } acc=acc/sum+b+u_bias; o=vec4(clamp(mix(c.rgb,acc,u_strength),0.0,1.0),c.a); }' });

  fx({ id: 'v_cookie', name: 'Cookie Cutter', cat: VG, params: [S('shape', 'Shape', ['Circle', 'Square', 'Diamond', 'Star', 'Heart']), R('size', 'Size', 0, 1.5, 0.005, 0.4), R('cx', 'Center X', 0, 1, 0.001, 0.5), R('cy', 'Center Y', 0, 1, 0.001, 0.5), R('feather', 'Feather', 0, 0.3, 0.001, 0.01), B('invert', 'Invert', false)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=toP(v_uv)-toP(vec2(u_cx,u_cy)); float r=max(u_size,1e-3)*0.5; float d; if(u_shape<0.5) d=length(p)-r; else if(u_shape<1.5) d=max(abs(p.x),abs(p.y))-r; else if(u_shape<2.5) d=(abs(p.x)+abs(p.y))*0.7071-r*0.7071; else if(u_shape<3.5){ float a=atan(p.y,p.x)+PI*0.5; float k=0.55+0.45*pow(abs(cos(a*2.5)),3.0); d=length(p)-r*k; } else { vec2 q=p/r*vec2(1.0,1.0); q.y=q.y+0.25; float x2=q.x*q.x, y=q.y; float v=pow(x2+y*y-1.0,3.0)-x2*y*y*y; d=v*r*0.25; } float m=1.0-smoothstep(-u_feather,u_feather+1e-4,d); if(u_invert>0.5) m=1.0-m; o=vec4(c.rgb,c.a*m); }' });

  fx({ id: 'v_crop', name: 'Crop', cat: VG, params: [R('left', 'Left', 0, 0.5, 0.001, 0.1), R('right', 'Right', 0, 0.5, 0.001, 0.1), R('top', 'Top', 0, 0.5, 0.001, 0), R('bottom', 'Bottom', 0, 0.5, 0.001, 0), R('feather', 'Feather', 0, 100, 1, 0, 'px')],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 px=v_uv*u_res; float f=max(u_feather*u_px,0.5); float m=smoothstep(u_left*u_res.x,u_left*u_res.x+f,px.x)*smoothstep(u_right*u_res.x,u_right*u_res.x+f,u_res.x-px.x)*smoothstep(u_bottom*u_res.y,u_bottom*u_res.y+f,px.y)*smoothstep(u_top*u_res.y,u_top*u_res.y+f,u_res.y-px.y); o=vec4(c.rgb,c.a*m); }' });

  fx({ id: 'v_defocus', name: 'Defocus', cat: VG, params: [R('radius', 'Radius', 0, 60, 0.5, 10, 'px'), R('bokeh', 'Bokeh Brightness', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ vec4 acc=vec4(0.0); float ws=0.0; for(int i=0;i<48;i++){ float fi=float(i); float a=fi*2.39996; float r=sqrt((fi+0.5)/48.0)*u_radius*u_px; vec4 s=T(v_uv+vec2(cos(a),sin(a))*r/u_res); float w=1.0+pow(luma(s.rgb),4.0)*u_bokeh*12.0; acc+=s*w; ws+=w; } o=acc/ws; }' });

  /* ------- Deform (VEGAS Pro-style): stretch, compress, bend or shear the picture -------
   * Amount scales everything (negative = the opposite direction). Squeeze: positive compresses that edge, negative
   * expands it. Shear: Horizontal / Vertical. Curve: bows that edge (positive = towards that side). Center Image moves
   * the deformed picture back to the middle of the frame. The picture is mapped exactly (the shader inverts the
   * deformation per pixel with Newton steps), so edges stay sharp and antialiased; outside = Background colour. */
  var DF_GROUPS = { sqL: 'Squeeze', sqR: 'Squeeze', sqT: 'Squeeze', sqB: 'Squeeze', shH: 'Shear', shV: 'Shear', cuL: 'Curve', cuR: 'Curve', cuT: 'Curve', cuB: 'Curve', bg: 'Background', bgAlpha: 'Background' };
  var dfParams = [R('amount', 'Amount', -1, 1, 0.001, 1), B('center', 'Center Image', true), C('bg', 'Background Colour', '#000000'), R('bgAlpha', 'Background Opacity', 0, 1, 0.01, 0),
    R('sqL', 'Left', -1, 1, 0.001, 0), R('sqR', 'Right', -1, 1, 0.001, 0), R('sqT', 'Top', -1, 1, 0.001, 0.5), R('sqB', 'Bottom', -1, 1, 0.001, 0),
    R('shH', 'Horizontal', -1, 1, 0.001, 0), R('shV', 'Vertical', -1, 1, 0.001, 0),
    R('cuL', 'Left', -1, 1, 0.001, 0), R('cuR', 'Right', -1, 1, 0.001, 0), R('cuT', 'Top', -1, 1, 0.001, 0), R('cuB', 'Bottom', -1, 1, 0.001, 0)];
  dfParams.forEach(function (q) { if (DF_GROUPS[q.key]) q.group = DF_GROUPS[q.key]; });
  fx({ id: 'v_deform', name: 'Deform', cat: VG, ui: 'deform', params: dfParams,
    frag: [
      // forward map: source position x (−0.5…0.5, y up) → deformed position
      'vec2 DF(vec2 x){ float A=u_amount; float tY=x.y+0.5, tX=x.x+0.5;',
      '  float sx=1.0-0.5*A*(u_sqT*tY+u_sqB*(1.0-tY)), sy=1.0-0.5*A*(u_sqR*tX+u_sqL*(1.0-tX));',
      '  vec2 y=vec2(x.x*sx, x.y*sy);',
      '  y.y+=0.25*A*(u_cuT*tY-u_cuB*(1.0-tY))*(1.0-4.0*x.x*x.x);',
      '  y.x+=0.25*A*(u_cuR*tX-u_cuL*(1.0-tX))*(1.0-4.0*x.y*x.y);',
      '  y.x-=A*u_shH*x.y; y.y-=A*u_shV*x.x; return y; }',
      'void main(){',
      '  vec2 off=vec2(0.0);',
      '  if(u_center>0.5){ vec2 mn=vec2(1e9), mx=vec2(-1e9); for(int i=0;i<=16;i++){ float t=float(i)/16.0-0.5; vec2 a=DF(vec2(t,-0.5)), b=DF(vec2(t,0.5)), c=DF(vec2(-0.5,t)), d=DF(vec2(0.5,t));',
      '    mn=min(mn,min(min(a,b),min(c,d))); mx=max(mx,max(max(a,b),max(c,d))); } off=-(mn+mx)*0.5; }',
      '  vec2 q=v_uv-0.5-off, p=q; float e=1.0;',
      '  for(int k=0;k<14;k++){ vec2 f=DF(p)-q; e=length(f); if(e<1e-6) break; float h=1e-3; vec2 jx=(DF(p+vec2(h,0.0))-DF(p-vec2(h,0.0)))/(2.0*h), jy=(DF(p+vec2(0.0,h))-DF(p-vec2(0.0,h)))/(2.0*h);',
      '    float det=jx.x*jy.y-jy.x*jx.y; if(abs(det)<1e-6) break; vec2 st=vec2(jy.y*f.x-jy.x*f.y, -jx.y*f.x+jx.x*f.y)/det; float sl=length(st); if(sl>0.25) st*=0.25/sl; p-=st; }',
      '  vec4 bgc=vec4(u_bg,u_bgAlpha);',
      '  vec2 fw=max(fwidth(p),vec2(1e-6)); vec2 dd=(0.5-abs(p))/fw; float aa=clamp(min(dd.x,dd.y)+0.5,0.0,1.0); if(e>2e-3) aa=0.0;',
      '  vec4 src=T(clamp(p+0.5,0.0,1.0)); o=mix(bgc,src,aa); }'].join('\n') });

  fx({ id: 'v_filmgrain', name: 'Film Grain', cat: VG, params: [R('intensity', 'Intensity', 0, 1, 0.01, 0.35), R('size', 'Grain Size', 0.5, 6, 0.1, 1.5, 'px'), B('color', 'Color Grain', false), R('lumaw', 'Midtone Weighting', 0, 1, 0.01, 0.7)],
    frag: 'void main(){ vec4 c=T(v_uv); float fr=floor(u_time*24.0); vec2 g=floor(v_uv*u_res/max(u_size*u_px,0.5))+fr*vec2(31.7,17.3); float n1=hash12(g), n2=hash12(g+13.1); float gn=sqrt(-2.0*log(max(n1,1e-4)))*cos(6.2831*n2)*0.25; vec3 n=u_color>0.5? vec3(gn,hash12(g+5.3)-0.5,hash12(g+9.7)-0.5)*vec3(1.0,0.5,0.5)+gn*0.5 : vec3(gn); float l=luma(c.rgb); float w=mix(1.0,1.0-pow(abs(l-0.5)*2.0,2.0),u_lumaw); o=vec4(clamp(c.rgb+n*u_intensity*w,0.0,1.0),c.a); }' });

  fx({ id: 'v_glint', name: 'Glint', cat: VG, params: [R('threshold', 'Threshold', 0, 0.99, 0.01, 0.75), R('length', 'Ray Length', 2, 200, 1, 40, 'px'), R('intensity', 'Intensity', 0, 4, 0.01, 1.2), S('rays', 'Rays', ['4', '6', '8'], 0), R('angle', 'Angle', 0, 180, 1, 45, '°')],
    frag: 'void main(){ vec4 c=T(v_uv); int nr = u_rays<0.5?4:(u_rays<1.5?6:8); vec3 acc=vec3(0.0); for(int d=0; d<8; d++){ if(d>=nr) break; float a=radians(u_angle)+float(d)*PI*2.0/float(nr); vec2 dir=vec2(cos(a),sin(a))*u_length*u_px/u_res; for(int i=1;i<=12;i++){ float t=float(i)/12.0; vec3 s=T(v_uv-dir*t).rgb; acc+=max(s-u_threshold,0.0)/(1.0-u_threshold+1e-3)*(1.0-t)*(1.0-t); } } o=vec4(clamp(c.rgb+acc*u_intensity*0.25,0.0,1.0),c.a); }' });

  fx({ id: 'v_lensflare', name: 'Lens Flare', cat: VG, params: [R('x', 'Light X', 0, 1, 0.001, 0.25), R('y', 'Light Y', 0, 1, 0.001, 0.75), R('intensity', 'Intensity', 0, 3, 0.01, 1), R('size', 'Size', 0.1, 3, 0.01, 1), C('tint', 'Tint', '#ffd9a0'), R('streak', 'Streak', 0, 2, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 asp=vec2(aspect(),1.0); vec2 s=vec2(u_x,u_y); vec2 p=(v_uv-s)*asp; float d=length(p); vec3 col=u_tint*(exp(-d*14.0/u_size)*1.4+0.04/(d*8.0/u_size+0.05)*0.15); col+=u_tint*exp(-abs(p.y)*180.0/u_size)*exp(-abs(p.x)*2.5)*u_streak*0.8; vec2 axis=(vec2(0.5)-s); for(int i=0;i<5;i++){ float k=0.4+float(i)*0.45; vec2 gp=s+axis*2.0*k; float gd=length((v_uv-gp)*asp); float r=(0.02+0.03*float(i%3))*u_size; float ring=smoothstep(r,r*0.7,gd)*0.35+exp(-abs(gd-r*1.6)*120.0)*0.25; vec3 gc=hsv2rgb(vec3(fract(0.08+float(i)*0.17),0.5,1.0)); col+=gc*ring*0.5; } o=vec4(clamp(c.rgb+col*u_intensity,0.0,1.0),c.a); }' });

  fx({ id: 'v_lightrays', name: 'Light Rays', cat: VG, params: [R('cx', 'Source X', 0, 1, 0.001, 0.5), R('cy', 'Source Y', 0, 1, 0.001, 0.7), R('length', 'Length', 0, 1, 0.01, 0.4), R('intensity', 'Intensity', 0, 3, 0.01, 1), R('threshold', 'Threshold', 0, 0.99, 0.01, 0.55)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 src=vec2(u_cx,u_cy); vec2 d=(v_uv-src)*u_length/48.0; vec2 uv=v_uv; float decay=1.0; vec3 acc=vec3(0.0); for(int i=0;i<48;i++){ uv-=d; vec3 s=T(uv).rgb; acc+=max(s-u_threshold,0.0)/(1.0-u_threshold+1e-3)*decay; decay*=0.96; } o=vec4(clamp(c.rgb+acc/48.0*u_intensity*3.0,0.0,1.0),c.a); }' });

  fx({ id: 'v_pip', name: 'Picture in Picture', cat: VG, params: [R('scale', 'Scale', 1, 100, 0.5, 35, '%'), R('x', 'Position X', -1, 1, 0.001, 0.55), R('y', 'Position Y', -1, 1, 0.001, 0.55), R('rotate', 'Rotation', -180, 180, 0.5, 0, '°'), R('border', 'Border Width', 0, 60, 0.5, 6, 'px'), C('bcolor', 'Border Color', '#ffffff'), R('shadow', 'Shadow', 0, 1, 0.01, 0.5), R('radius', 'Corner Radius', 0, 0.5, 0.005, 0.04)],
    frag: 'float box(vec2 q, vec2 hs, float r){ vec2 d=abs(q)-hs+r; return length(max(d,0.0))+min(max(d.x,d.y),0.0)-r; } void main(){ vec2 asp=vec2(aspect(),1.0); float s=u_scale/100.0; vec2 ctr=vec2(0.5)+vec2(u_x,u_y)*(1.0-s)*0.5; vec2 q=rot2((v_uv-ctr)*asp,-radians(u_rotate)); vec2 hs=0.5*s*asp; float rr=u_radius*s; float d=box(q,hs,rr); float bw=u_border*u_px/u_res.y; vec2 iuv=q/asp/s+0.5; vec4 img=T(clamp(iuv,0.0,1.0)); float inside=1.0-smoothstep(-0.0015,0.0,d); float inB=1.0-smoothstep(bw-0.0015,bw,d); float sd=box(q-vec2(0.012,-0.012)*s*4.0,hs,rr); float sh=(1.0-smoothstep(bw,bw+0.04*s+0.01,sd))*u_shadow*0.7; vec4 col=vec4(0.0,0.0,0.0,sh); col=mix(col,vec4(u_bcolor,1.0),inB*step(0.0001,bw)); col=mix(col,img,inside); o=col; }' });

  /* Displacement Map — moves every pixel by a map: horizontal / vertical amounts from chosen map channels, neutral
   * grey = no movement. Map sources: the TV line-sync generator, any image / video / generator in Project Media
   * (second texture, kept in time with the event, loops), or this event's own picture. */
  var MAPCH = ['Luma', 'Red', 'Green', 'Blue', 'Alpha', 'None'];
  fx({ id: 'v_dispmap', name: 'Displacement Map', cat: VG, usesMap: true, params: [
      S('source', 'Map Source', ['TV Line Sync (generated)', 'Media from Project', 'This Event']),
      { type: 'media', key: 'mapMedia', label: 'Map Media', def: '' },
      S('channelX', 'Horizontal From', MAPCH, 0), R('amountX', 'Horizontal Amount', -500, 500, 0.5, 80, 'px'),
      S('channelY', 'Vertical From', MAPCH, 5), R('amountY', 'Vertical Amount', -500, 500, 0.5, 40, 'px'),
      R('neutral', 'Neutral Grey', 0, 1, 0.001, 0.5), R('lineSync', 'Line Sync (generated map)', 0, 1, 0.0001, 0.75), R('speed', 'Map Speed (generated)', 0, 4, 0.01, 1), R('seed', 'Seed (generated)', 0, 100, 1, 0),
      R('detailZoom', 'Detail Zoom', 0.1, 10, 0.01, 1, '×'), R('detail', 'Fine Detail (generated)', 0, 4, 0.01, 1),
      S('edges', 'Edges', ['Mirror', 'Stretch', 'Black', 'Wrap']), B('showMap', 'Show Map Only', false), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'uniform sampler2D u_map; uniform float u_hasMap;' +
      ' float chan(vec4 m, float c){ return c<0.5 ? luma(m.rgb) : c<1.5 ? m.r : c<2.5 ? m.g : c<3.5 ? m.b : m.a; }' +
      ' vec4 EDGE4(vec2 uv){ if(u_edges<0.5) return T(mirrorUV(uv)); if(u_edges<1.5) return T(clamp(uv,0.0,1.0)); if(u_edges<2.5) return TC(uv); return T(fract(uv)); }' +
      ' void main(){ vec4 mp; float neu=u_neutral;' +
      '  vec2 muv = abs(u_detailZoom-1.0)<1e-4 ? v_uv : mirrorUV((v_uv-0.5)/max(u_detailZoom,0.01)+0.5);' +
      '  if(u_source<0.5){ float v=lineSyncMapZ(1.0-v_uv.y, u_time*u_speed+u_seed*13.1, u_detailZoom, u_detail); v=0.475+(v-0.475)*u_lineSync/0.75; mp=vec4(vec3(v),1.0); neu=0.475; }' +
      '  else if(u_source<1.5){ mp = u_hasMap>0.5 ? texture(u_map,muv) : vec4(vec3(u_neutral),1.0); }' +
      '  else mp=T(muv);' +
      '  if(u_showMap>0.5){ o=vec4(mp.rgb,1.0); return; }' +
      '  vec2 d=vec2(u_channelX>4.5 ? 0.0 : (chan(mp,u_channelX)-neu)/0.5, u_channelY>4.5 ? 0.0 : (chan(mp,u_channelY)-neu)/0.5);' +
      '  vec4 c=EDGE4(v_uv-d*vec2(u_amountX,u_amountY)*u_px/u_res); o=mix(T(v_uv),c,u_mix); }' });

  fx({ id: 'v_softcontrast', name: 'Soft Contrast', cat: VG, params: [R('contrast', 'Contrast', 0, 1, 0.01, 0.5), R('saturation', 'Saturation', -1, 1, 0.01, 0.1), R('vignette', 'Vignette', 0, 1, 0.01, 0.3), R('glow', 'Soft Glow', 0, 1, 0.01, 0.2)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 r=mix(c.rgb,smoothstep(0.0,1.0,c.rgb),u_contrast); vec3 bl=vec3(0.0); for(int i=0;i<12;i++){ float a=float(i)*0.5236; bl+=T(v_uv+vec2(cos(a),sin(a))*6.0*u_px/u_res).rgb; } bl/=12.0; r=1.0-(1.0-r)*(1.0-bl*u_glow*0.6); float l=luma(r); r=mix(vec3(l),r,1.0+u_saturation); vec2 q=v_uv-0.5; r*=1.0-u_vignette*dot(q,q)*2.0; o=vec4(clamp(r,0.0,1.0),c.a); }' });

  fx({ id: 'v_spherize', name: 'Spherize', cat: VG, params: [R('amount', 'Amount', -1, 1, 0.01, 0.6), R('radius', 'Radius', 0.05, 1, 0.005, 0.45), R('cx', 'Center X', 0, 1, 0.001, 0.5), R('cy', 'Center Y', 0, 1, 0.001, 0.5)],
    frag: 'void main(){ vec2 c0=toP(vec2(u_cx,u_cy)); vec2 p=toP(v_uv)-c0; float r=length(p), R2=u_radius; if(r<R2 && r>0.0){ float nr=r/R2; float sph=asin(clamp(nr,0.0,1.0))/(PI*0.5); float tgt = u_amount>=0.0 ? mix(nr, nr*nr*0.0+ (1.0-sqrt(1.0-nr*nr)), u_amount) : mix(nr, sph, -u_amount); p=p/r*tgt*R2; } o=TC(toUV(p+c0)); }' });

  fx({ id: 'v_tvsim', name: 'TV Simulator', cat: VG, params: [R('curvature', 'Screen Curvature', 0, 1, 0.01, 0.35), R('scanlines', 'Scan Lines', 0, 1, 0.01, 0.5), R('bleed', 'Color Bleed', 0, 1, 0.01, 0.35), R('roll', 'Vertical Roll', 0, 1, 0.01, 0), R('static', 'Static', 0, 1, 0.01, 0.15), R('brightness', 'Brightness', 0.5, 1.5, 0.01, 1.1), R('lineSync', 'Line Sync', 0, 1, 0.0001, 0), R('syncSpeed', 'Line Sync Speed', 0, 4, 0.01, 1), R('detailZoom', 'Line Sync Detail Zoom', 0.1, 10, 0.01, 1, '×'), R('detail', 'Line Sync Fine Detail', 0, 4, 0.01, 1)],
    frag: 'void main(){ vec2 q=v_uv*2.0-1.0; q*=1.0+u_curvature*0.25*vec2(q.y*q.y,q.x*q.x); vec2 uv=q*0.5+0.5; uv.y=fract(uv.y+u_time*u_roll*0.5); if(u_lineSync>0.0) uv.x-=(lineSyncMapZ(1.0-v_uv.y,u_time*u_syncSpeed,u_detailZoom,u_detail)-0.475)*u_lineSync*0.12; if(uv.x<0.0||uv.x>1.0||q.y<-1.0||q.y>1.0){ o=vec4(0.0,0.0,0.0,1.0); return; } vec2 off=vec2(u_bleed*5.0*u_px/u_res.x,0.0); vec3 col=vec3(T(uv-off).r,T(uv).g,T(uv+off).b); float sl=0.5+0.5*cos(uv.y*u_res.y*PI/max(u_px*1.5,0.75)); col*=1.0-u_scanlines*0.55*(1.0-sl); col=mix(col,vec3(hash12(v_uv*u_res+floor(u_time*50.0)*7.3)),u_static*0.45); float vg=smoothstep(1.25,0.6,length(q*vec2(0.85,1.0))); o=vec4(clamp(col*u_brightness*vg,0.0,1.0),1.0); }' });

  fx({ id: 'v_unsharp', name: 'Unsharp Mask', cat: VG, params: [R('amount', 'Amount', 0, 5, 0.01, 1.2), R('radius', 'Radius', 0.5, 12, 0.1, 2.5, 'px'), R('threshold', 'Threshold', 0, 0.5, 0.005, 0.02)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 bl=vec3(0.0); for(int i=0;i<16;i++){ float fi=float(i); float a=fi*2.39996; float r=sqrt((fi+0.5)/16.0)*u_radius*max(u_px,0.5); bl+=T(v_uv+vec2(cos(a),sin(a))*r/u_res).rgb; } bl/=16.0; vec3 d=c.rgb-bl; float m=smoothstep(u_threshold,u_threshold*1.5+1e-4,abs(luma(d))); o=vec4(clamp(c.rgb+d*u_amount*m,0.0,1.0),c.a); }' });

  /* ------- Color Curves: Bézier / smooth RGB curves (Master + Red + Green + Blue, 5 points each) -------
   * Default = straight diagonal on every channel, i.e. no contrast or colour change until you edit it.
   * Curve types: Smooth = monotone cubic (never overshoots), Bézier = cardinal/Catmull-Rom handles with tension,
   * Linear = straight segments. Channel curves run first, then the Master curve. The editor lives in app.js. */
  var CURVE_CH = [['m', 'Master'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']];
  var curveParams = [S('interp', 'Curve Type', ['Smooth (monotone)', 'Bézier', 'Linear']), R('tension', 'Bézier Tension', 0, 1, 0.01, 0), R('mix', 'Mix', 0, 1, 0.01, 1)];
  CURVE_CH.forEach(function (ch) {
    for (var i = 0; i < 5; i++) {
      var q1 = R(ch[0] + i + 'x', ch[1] + ' P' + (i + 1) + ' In', 0, 1, 0.001, i / 4), q2 = R(ch[0] + i + 'y', ch[1] + ' P' + (i + 1) + ' Out', 0, 1, 0.001, i / 4);
      q1.hidden = q2.hidden = true; q1.curve = q2.curve = ch[0]; curveParams.push(q1, q2);
    }
  });
  var curveFrag = [
    'float CV(float x, float px[5], float py[5]){',
    '  if(x<=px[0]) return py[0]; if(x>=px[4]) return py[4];',
    '  if(u_interp>1.5){ for(int i=0;i<4;i++){ if(x<=px[i+1]) return mix(py[i],py[i+1],(x-px[i])/max(px[i+1]-px[i],1e-4)); } return py[4]; }',
    '  float d[4]; for(int i=0;i<4;i++) d[i]=(py[i+1]-py[i])/max(px[i+1]-px[i],1e-4);',
    '  float m[5]; m[0]=d[0]; m[4]=d[3];',
    '  for(int i=1;i<4;i++){ if(u_interp<0.5) m[i]= d[i-1]*d[i]<=0.0 ? 0.0 : (d[i-1]+d[i])*0.5; else m[i]=(1.0-u_tension)*(py[i+1]-py[i-1])/max(px[i+1]-px[i-1],1e-4); }',
    '  if(u_interp>0.5){ m[0]*=1.0-u_tension; m[4]*=1.0-u_tension; }',
    '  if(u_interp<0.5){ for(int i=0;i<4;i++){ if(abs(d[i])<1e-6){ m[i]=0.0; m[i+1]=0.0; } else { float a=m[i]/d[i], b=m[i+1]/d[i]; float q=a*a+b*b; if(q>9.0){ float t=3.0/sqrt(q); m[i]=t*a*d[i]; m[i+1]=t*b*d[i]; } } } }',
    '  for(int i=0;i<4;i++){ if(x<=px[i+1]){ float h=max(px[i+1]-px[i],1e-4); float t=(x-px[i])/h; float t2=t*t, t3=t2*t;',
    '    return (2.0*t3-3.0*t2+1.0)*py[i]+(t3-2.0*t2+t)*h*m[i]+(-2.0*t3+3.0*t2)*py[i+1]+(t3-t2)*h*m[i+1]; } }',
    '  return py[4]; }',
    'void main(){ vec4 c=T(v_uv);'
  ];
  CURVE_CH.forEach(function (ch) {
    var k = ch[0], xs = [], ys = [];
    for (var i = 0; i < 5; i++) { xs.push('u_' + k + i + 'x'); ys.push('u_' + k + i + 'y'); }
    curveFrag.push('  float ' + k + 'X[5]=float[5](' + xs.join(',') + '); float ' + k + 'Y[5]=float[5](' + ys.join(',') + ');');
  });
  curveFrag.push('  vec3 r=clamp(c.rgb,0.0,1.0); r=clamp(vec3(CV(r.r,rX,rY),CV(r.g,gX,gY),CV(r.b,bX,bY)),0.0,1.0);',
    '  r=clamp(vec3(CV(r.r,mX,mY),CV(r.g,mX,mY),CV(r.b,mX,mY)),0.0,1.0); o=vec4(mix(c.rgb,r,u_mix),c.a); }');
  fx({ id: 'colorcurves', name: 'Color Curves', cat: 'Color', ui: 'curves', params: curveParams, frag: curveFrag.join('\n') });

  /* ------- NewBlue FX-style effects (NEWBLUE FX category) -------
   * Original BananaV shaders recreating these effect types; not NewBlue's plug-in code. */
  var NB = 'NewBlue FX';
  var EDGE3 = function (def) { return S('edges', 'Edges', ['Mirror', 'Stretch', 'Black'], def); };
  var EDGE_GLSL = 'vec4 EDGE(vec2 uv){ return u_edges<0.5 ? T(mirrorUV(uv)) : u_edges<1.5 ? T(clamp(uv,0.0,1.0)) : TC(uv); }';

  fx({ id: 'nb_autopaint', name: 'AutoPaint', cat: NB, params: TG3([
      ['Brush', [R('brush', 'Brush Size', 1, 16, 0.5, 5, 'px'), R('stroke', 'Stroke Length', 0, 40, 0.5, 12, 'px')]],
      ['Color', [R('levels', 'Color Levels', 2, 64, 1, 24), R('saturation', 'Saturation', 0, 2, 0.01, 1.15)]],
      ['Surface', [R('texture', 'Canvas Texture', 0, 1, 0.01, 0.35), R('ink', 'Edge Ink', 0, 1, 0.01, 0.2)]]]),
    passes: [
      // pass 1 — Kuwahara: flat, brushed colour regions that keep edges
      // one 7×7 grid (49 reads) shared by the four overlapping quadrants — same brush reach as before, half the texture reads
      { frag: 'void main(){ vec2 st=vec2(max(u_brush*u_px,0.5)/3.0)/u_res; vec3 m[4]; vec3 s2[4]; for(int k=0;k<4;k++){ m[k]=vec3(0.0); s2[k]=vec3(0.0); }' +
          ' for(int j=-3;j<=3;j++){ for(int i=-3;i<=3;i++){ vec3 a=T(v_uv+vec2(float(i),float(j))*st).rgb; vec3 a2=a*a;' +
          ' if(i<=0&&j<=0){ m[0]+=a; s2[0]+=a2; } if(i>=0&&j<=0){ m[1]+=a; s2[1]+=a2; } if(i<=0&&j>=0){ m[2]+=a; s2[2]+=a2; } if(i>=0&&j>=0){ m[3]+=a; s2[3]+=a2; } } }' +
          ' float best=1e9; vec3 col=vec3(0.0); for(int k=0;k<4;k++){ vec3 mu=m[k]/16.0; vec3 v=abs(s2[k]/16.0-mu*mu); float sv=v.r+v.g+v.b; if(sv<best){ best=sv; col=mu; } }' +
          ' o=vec4(col,T(v_uv).a); }' },
      // pass 2 — strokes along the image flow, colour levels, canvas weave and edge ink
      { frag: 'float L2(vec2 uv){ return luma(T(uv).rgb); } void main(){ vec2 px=1.0/u_res; float e=max(u_px,0.5);' +
          ' vec2 g=vec2(L2(v_uv+vec2(e,0.0)*px)-L2(v_uv-vec2(e,0.0)*px), L2(v_uv+vec2(0.0,e)*px)-L2(v_uv-vec2(0.0,e)*px));' +
          ' vec2 nz=vec2(vnoise(v_uv*9.0),vnoise(v_uv*9.0+7.3))-0.5; vec2 td=length(g)>2e-3 ? normalize(vec2(-g.y,g.x)) : normalize(vec2(0.8,0.45)+nz);' +
          ' float len=u_stroke*u_px; vec4 acc=vec4(0.0); float ws=0.0; for(int i=-4;i<=4;i++){ float f=float(i)/4.0; float w=1.0-abs(f)*0.6; acc+=T(v_uv+td*f*len*0.5*px)*w; ws+=w; }' +
          ' vec4 c=acc/ws; vec3 col=c.rgb; float lv=max(u_levels,2.0)-1.0; col=floor(col*lv+0.5)/lv;' +
          ' float l=luma(col); col=mix(vec3(l),col,u_saturation);' +
          ' vec2 pp=v_uv*u_res/e; float weave=sin(pp.x*1.3)*sin(pp.y*1.3)*0.5+(vnoise(pp*0.35)-0.5); col*=1.0+weave*u_texture*0.18;' +
          ' float ed=clamp(length(g)*6.0,0.0,1.0); col*=1.0-ed*u_ink*0.8; o=vec4(clamp(col,0.0,1.0),c.a); }' }
    ] });

  fx({ id: 'nb_earthquake', name: 'EarthQuake', cat: NB, params: [
      R('strength', 'Strength', 0, 200, 0.5, 24, 'px'), R('horizontal', 'Horizontal', 0, 1, 0.01, 1), R('vertical', 'Vertical', 0, 1, 0.01, 0.7),
      R('rotation', 'Rotation', 0, 20, 0.1, 1.5, '°'), R('speed', 'Speed', 0.1, 30, 0.1, 9, 'Hz'), R('blur', 'Motion Blur', 0, 1, 0.01, 0.5),
      S('edges', 'Edges', ['Auto Zoom', 'Mirror', 'Black']), R('seed', 'Seed', 0, 100, 1, 7)],
    frag: 'vec3 shake(float t){ float s=u_seed*13.17; float tt=t*u_speed;' +
      ' vec3 n=vec3(vnoise(vec2(tt,s))+0.5*vnoise(vec2(tt*2.13,s+5.1)), vnoise(vec2(tt+17.3,s+2.7))+0.5*vnoise(vec2(tt*2.31+3.1,s+9.4)), vnoise(vec2(tt*0.83+41.0,s+6.6)));' +
      ' return vec3((n.xy/1.5-0.5)*2.0,(n.z-0.5)*2.0); }' +
      ' void main(){ vec2 amp=vec2(u_horizontal,u_vertical)*u_strength*u_px/u_res.y; float ra=radians(u_rotation);' +
      ' float zoom=u_edges<0.5 ? 1.0+2.0*max(amp.x/aspect(),amp.y)+1.3*sin(ra) : 1.0;' +
      ' vec4 acc=vec4(0.0); for(int i=0;i<8;i++){ float t=u_time-u_blur*0.045*float(i)/7.0; vec3 n=shake(t);' +
      ' vec2 p=rot2(toP(v_uv),-n.z*ra)/zoom-n.xy*amp; vec2 uv=toUV(p); acc+= u_edges>1.5 ? TC(uv) : T(mirrorUV(uv)); }' +
      ' o=acc/8.0; }' });

  fx({ id: 'nb_fisheye', name: 'Fisheye', cat: NB, params: [
      R('amount', 'Amount', -1, 1, 0.01, 0.6), R('zoom', 'Zoom', 50, 300, 1, 100, '%'), CX, CY,
      R('vignette', 'Lens Vignette', 0, 1, 0.01, 0.25), EDGE3(2)],
    frag: EDGE_GLSL + ' void main(){ vec2 c0=toP(vec2(u_cx,u_cy)); vec2 p=toP(v_uv)-c0; float R0=0.5*length(vec2(aspect(),1.0)); float r=length(p)/R0;' +
      ' float a=abs(u_amount)*1.45; float sr=r; if(a>1e-3){ sr = u_amount>0.0 ? tan(min(r*a,1.55))/tan(a) : atan(r*tan(a))/a; }' +
      ' vec2 q=(r>1e-6 ? p/r*sr : p)/max(u_zoom/100.0,0.01); vec4 c=EDGE(toUV(q+c0));' +
      ' c.rgb*=1.0-u_vignette*smoothstep(0.35,1.1,r); o=c; }' });

  fx({ id: 'nb_funhousewave', name: 'Funhouse Wave', cat: NB, params: [
      R('ampx', 'Horizontal Amount', 0, 0.3, 0.001, 0.025), R('freqx', 'Horizontal Waves', 0, 20, 0.1, 2),
      R('ampy', 'Vertical Amount', 0, 0.3, 0.001, 0.012), R('freqy', 'Vertical Waves', 0, 20, 0.1, 1.5),
      R('speed', 'Speed', -5, 5, 0.01, 0.5), R('phase', 'Phase', 0, 360, 1, 0, '°'),
      S('shape', 'Wave Shape', ['Sine', 'Bulge (Funhouse Mirror)', 'Triangle'], 1), EDGE3(0)],
    frag: EDGE_GLSL + ' float wv(float t){ if(u_shape>1.5) return 2.0*abs(2.0*fract(t/(2.0*PI))-1.0)-1.0; return sin(t); }' +
      ' void main(){ float ph=radians(u_phase)+u_time*u_speed*2.0*PI; vec2 uv=v_uv;' +
      ' float wx=wv(v_uv.y*u_freqx*2.0*PI+ph), wy=wv(v_uv.x*u_freqy*2.0*PI+ph*1.3);' +
      ' if(u_shape>0.5&&u_shape<1.5){ uv.x=0.5+(v_uv.x-0.5)/max(1.0+u_ampx*4.0*wx,0.1); uv.y=0.5+(v_uv.y-0.5)/max(1.0+u_ampy*4.0*wy,0.1); }' +
      ' else { uv.x+=u_ampx*wx; uv.y+=u_ampy*wy; } o=EDGE(uv); }' });

  fx({ id: 'nb_pip', name: 'Picture in Picture', cat: NB, params: TG3([
      ['Position', [R('scale', 'Scale', 1, 100, 0.5, 40, '%'), R('x', 'Center X', 0, 1, 0.001, 0.72), R('y', 'Center Y', 0, 1, 0.001, 0.72), R('rotate', 'Rotation', -180, 180, 0.5, 0, '°')]],
      ['Crop', [R('cleft', 'Crop Left', 0, 0.45, 0.001, 0), R('cright', 'Crop Right', 0, 0.45, 0.001, 0), R('ctop', 'Crop Top', 0, 0.45, 0.001, 0), R('cbottom', 'Crop Bottom', 0, 0.45, 0.001, 0)]],
      ['Border', [R('border', 'Border Width', 0, 60, 0.5, 5, 'px'), C('bcolor', 'Border Color', '#ffffff'), R('radius', 'Corner Roundness', 0, 0.5, 0.005, 0.04)]],
      ['Shadow', [R('sopacity', 'Shadow Opacity', 0, 1, 0.01, 0.55), R('sdist', 'Shadow Distance', 0, 120, 0.5, 14, 'px'), R('sangle', 'Shadow Angle', 0, 360, 1, 315, '°'), R('ssoft', 'Shadow Softness', 0, 120, 0.5, 18, 'px')]],
      ['Background', [S('bg', 'Background', ['Transparent', 'Solid Color', 'Blurred Source', 'Original Source']), C('bgcolor', 'Background Color', '#1e1e24')]]]),
    frag: 'float box(vec2 q, vec2 hs, float r){ vec2 d=abs(q)-hs+r; return length(max(d,0.0))+min(max(d.x,d.y),0.0)-r; }' +
      ' void main(){ vec2 asp=vec2(aspect(),1.0); float s=max(u_scale/100.0,0.001);' +
      ' vec2 lo=vec2(u_cleft,u_cbottom); vec2 hi=max(vec2(1.0-u_cright,1.0-u_ctop),lo+0.01); vec2 csz=hi-lo;' +
      ' vec2 hs=0.5*csz*s*asp; float rot=radians(u_rotate); vec2 q=rot2(toP(v_uv)-toP(vec2(u_x,u_y)),-rot);' +
      ' float rr=min(u_radius*2.0,1.0)*min(hs.x,hs.y); float d=box(q,hs,rr); float bw=u_border*u_px/u_res.y; float aa=1.5/u_res.y;' +
      ' vec4 img=T(clamp(lo+(q/(2.0*hs)+0.5)*csz,0.0,1.0));' +
      ' vec4 bg=vec4(0.0); if(u_bg>0.5&&u_bg<1.5) bg=vec4(u_bgcolor,1.0);' +
      ' else if(u_bg>1.5&&u_bg<2.5){ vec3 a=vec3(0.0); for(int i=0;i<32;i++){ float fi=float(i); float an=fi*2.39996; float r=sqrt((fi+0.5)/32.0)*28.0*max(u_px,0.5); a+=T(v_uv+vec2(cos(an),sin(an))*r/u_res).rgb; } bg=vec4(a/32.0*0.75,1.0); }' +
      ' else if(u_bg>2.5) bg=T(v_uv);' +
      ' vec2 so=rot2(vec2(cos(radians(u_sangle)),sin(radians(u_sangle)))*u_sdist*u_px/u_res.y,-rot); float sd=box(q-so,hs+bw,rr+bw);' +
      ' float soft=max(u_ssoft*u_px/u_res.y,aa); float sh=(1.0-smoothstep(-soft,soft,sd))*u_sopacity;' +
      ' vec4 col = bg.a>0.0 ? vec4(bg.rgb*(1.0-sh),1.0) : vec4(0.0,0.0,0.0,sh);' +
      ' if(bw>0.0) col=mix(col,vec4(u_bcolor,1.0),1.0-smoothstep(bw-aa,bw,d));' +
      ' col=mix(col,img,1.0-smoothstep(-aa,0.0,d)); o=col; }' });

  fx({ id: 'nb_ripple', name: 'Ripple', cat: NB, params: [
      R('amplitude', 'Amplitude', 0, 60, 0.5, 12, 'px'), R('wavelength', 'Wavelength', 4, 400, 1, 48, 'px'), R('speed', 'Speed', -10, 10, 0.01, 2),
      R('decay', 'Decay', 0, 1, 0.01, 0.4), CX, CY, R('shading', 'Light & Shading', 0, 1, 0.01, 0.35)],
    frag: 'void main(){ vec2 c0=toP(vec2(u_cx,u_cy)); vec2 p=toP(v_uv)-c0; float r=length(p); float wl=max(u_wavelength*u_px/u_res.y,1e-4); float k=2.0*PI/wl;' +
      ' float ph=r*k-u_time*u_speed*2.0*PI; float amp=u_amplitude*u_px/u_res.y*exp(-u_decay*r*4.0); vec2 dir=r>1e-6 ? p/r : vec2(0.0);' +
      ' vec4 c=T(mirrorUV(toUV(p+dir*sin(ph)*amp+c0))); c.rgb=clamp(c.rgb+cos(ph)*amp*k*u_shading*0.35,0.0,1.0); o=c; }' });

  fx({ id: 'nb_tuneup', name: 'Video TuneUp', cat: NB, params: [
      R('brightness', 'Brightness', -1, 1, 0.01, 0.02), R('contrast', 'Contrast', -1, 1, 0.01, 0.15), R('gamma', 'Gamma', 0.2, 3, 0.01, 1),
      R('saturation', 'Saturation', -1, 1, 0.01, 0.2), R('temperature', 'Temperature', -1, 1, 0.01, 0.05), R('tint', 'Tint', -1, 1, 0.01, 0),
      R('sharpen', 'Sharpen', 0, 2, 0.01, 0.4), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec3 r=c.rgb;' +
      ' if(u_sharpen>0.0){ vec2 d=max(u_px,0.5)/u_res; vec3 b=(T(v_uv+vec2(d.x,0.0)).rgb+T(v_uv-vec2(d.x,0.0)).rgb+T(v_uv+vec2(0.0,d.y)).rgb+T(v_uv-vec2(0.0,d.y)).rgb)*0.25; r+=(r-b)*u_sharpen*1.5; }' +
      ' r+=u_brightness*0.5; float k=u_contrast>=0.0 ? 1.0/(1.0-u_contrast*0.95) : 1.0+u_contrast; r=(r-0.5)*k+0.5;' +
      ' r=pow(clamp(r,0.0,1.0),vec3(1.0/max(u_gamma,0.01)));' +
      ' r*=vec3(1.0+u_temperature*0.15+u_tint*0.06, 1.0-u_tint*0.12, 1.0-u_temperature*0.15+u_tint*0.06);' +
      ' float l=luma(r); r=mix(vec3(l),r,1.0+u_saturation); o=vec4(mix(c.rgb,clamp(r,0.0,1.0),u_mix),c.a); }' });

  fx({ id: 'nb_tuneupplus', name: 'Video TuneUp Plus', cat: NB, params: TG3([
      ['Exposure', [R('exposure', 'Exposure', -3, 3, 0.01, 0, 'EV'), R('black', 'Black Level', -0.5, 0.5, 0.005, 0), R('white', 'White Level', 0.5, 1.5, 0.005, 1), R('autolevels', 'Auto Levels', 0, 1, 0.01, 0)]],
      ['Tone', [R('contrast', 'Contrast', -1, 1, 0.01, 0.12), R('shadows', 'Shadows', -1, 1, 0.01, 0.15), R('highlights', 'Highlights', -1, 1, 0.01, 0), R('gamma', 'Gamma', 0.2, 3, 0.01, 1)]],
      ['Color', [R('saturation', 'Saturation', -1, 1, 0.01, 0), R('vibrance', 'Vibrance', -1, 1, 0.01, 0.3), R('temperature', 'Temperature', -1, 1, 0.01, 0), R('tint', 'Tint', -1, 1, 0.01, 0),
        C('lift', 'Shadow Color', '#808080'), C('gain', 'Highlight Color', '#808080')]],
      ['Detail', [R('denoise', 'Denoise', 0, 1, 0.01, 0), R('sharpen', 'Sharpen', 0, 2, 0.01, 0.3)]],
      // Spice: creative colour looks layered over the correction (Off = no change)
      ['Spice', [S('spice', 'Spice Mode', ['Off', 'Split Toning', 'Teal & Orange', 'Bleach Bypass', 'Cross Process', 'Sepia', 'Duotone', 'Vintage Fade', 'Golden Hour', 'Moonlight', 'Cyberpunk']),
        R('spiceAmt', 'Spice Amount', 0, 1, 0.01, 0.6), C('spShadow', 'Shadow Tint', '#1f5d8a'), C('spHigh', 'Highlight Tint', '#e8a35a'), R('spBalance', 'Tint Balance', 0, 1, 0.01, 0.5)]],
      ['Finish', [R('vignette', 'Vignette', -1, 1, 0.01, 0.15), R('mix', 'Mix', 0, 1, 0.01, 1)]]]),
    frag: 'vec3 softL(vec3 a, vec3 b){ return mix(2.0*a*b+a*a*(1.0-2.0*b), 2.0*a*(1.0-b)+sqrt(max(a,0.0))*(2.0*b-1.0), step(0.5,b)); }' +
      ' vec3 ovl(vec3 a, vec3 b){ return mix(2.0*a*b, 1.0-2.0*(1.0-a)*(1.0-b), step(0.5,a)); }' +
      ' vec3 splitTone(vec3 r, vec3 sh, vec3 hi, float bal){ float l=luma(r); float w=smoothstep(bal-0.3,bal+0.3,l); vec3 t=mix(sh,hi,w); vec3 s=softL(softL(r,t),t); return mix(s, s+(t-0.5)*0.25, 0.5); }' +
      ' vec3 spiceLook(vec3 r){ float m=u_spice, l=luma(r);' +
      '  if(m<1.5) return splitTone(r,u_spShadow,u_spHigh,u_spBalance);' +
      '  if(m<2.5){ vec3 s=splitTone(r,vec3(0.09,0.49,0.50),vec3(0.95,0.64,0.36),0.45); return mix(vec3(luma(s)),s,1.15); }' +
      '  if(m<3.5){ vec3 s=mix(vec3(l),r,0.4); return ovl(s,vec3(l)); }' +
      '  if(m<4.5) return clamp(vec3(smoothstep(0.0,1.0,r.r), mix(r.g,smoothstep(0.0,1.0,r.g),0.5), r.b*0.72+0.14)*vec3(1.02,1.04,0.96),0.0,1.0);' +
      '  if(m<5.5) return clamp(vec3(dot(r,vec3(0.393,0.769,0.189)),dot(r,vec3(0.349,0.686,0.168)),dot(r,vec3(0.272,0.534,0.131))),0.0,1.0);' +
      '  if(m<6.5) return mix(u_spShadow,u_spHigh,smoothstep(0.0,1.0,l));' +
      '  if(m<7.5){ vec3 s=mix(vec3(l),r,0.7); return (s*0.82+0.09)*vec3(1.06,1.0,0.86); }' +
      '  if(m<8.5){ vec3 s=softL(r*vec3(1.1,1.0,0.82),vec3(1.0,0.70,0.28)); return s+vec3(0.03,0.015,0.0)*(1.0-l); }' +
      '  if(m<9.5){ vec3 s=mix(vec3(l),r,0.35)*vec3(0.78,0.9,1.18); return s*0.85; }' +
      '  vec3 s=splitTone(r,vec3(0.55,0.17,0.89),vec3(0.0,0.9,1.0),0.5); return mix(vec3(luma(s)),s,1.3); }' +
      ' void main(){ vec4 c0=T(v_uv); vec3 r=c0.rgb; vec2 d=max(u_px,0.5)/u_res;' +
      ' if(u_denoise>0.0){ vec3 acc=vec3(0.0); float ws=0.0; float sig=0.02+u_denoise*0.18; for(int j=-2;j<=2;j++){ for(int i=-2;i<=2;i++){ vec3 s=T(v_uv+vec2(float(i),float(j))*d).rgb; vec3 df=s-c0.rgb; float w=exp(-dot(df,df)/(2.0*sig*sig))*exp(-float(i*i+j*j)/8.0); acc+=s*w; ws+=w; } } r=mix(r,acc/ws,min(1.0,u_denoise*1.5)); }' +
      ' if(u_sharpen>0.0){ vec3 b=vec3(0.0); for(int i=0;i<8;i++){ float a=float(i)*0.7854; b+=T(v_uv+vec2(cos(a),sin(a))*1.5*d).rgb; } r+=(c0.rgb-b/8.0)*u_sharpen*1.5; }' +
      ' if(u_autolevels>0.0){ float lo=1.0, hi=0.0; for(int j=0;j<8;j++){ for(int i=0;i<8;i++){ float l=luma(T((vec2(float(i),float(j))+0.5)/8.0).rgb); lo=min(lo,l); hi=max(hi,l); } } lo=mix(0.0,lo,u_autolevels); hi=mix(1.0,hi,u_autolevels); r=(r-lo)/max(hi-lo,0.05); }' +
      ' r*=exp2(u_exposure); r=(r-u_black)/max(u_white-u_black,0.01);' +
      ' float l=luma(r); float wsh=1.0-smoothstep(0.0,0.5,l), whi=smoothstep(0.5,1.0,l);' +
      ' r+=vec3(u_shadows*0.3*wsh+u_highlights*0.3*whi); r+=(u_lift-0.502)*0.5*wsh; r*=1.0+(u_gain-0.502)*0.8*whi;' +
      ' float k=u_contrast>=0.0 ? 1.0/(1.0-u_contrast*0.95) : 1.0+u_contrast; r=(r-0.5)*k+0.5; r=pow(clamp(r,0.0,1.0),vec3(1.0/max(u_gamma,0.01)));' +
      ' r*=vec3(1.0+u_temperature*0.15+u_tint*0.06, 1.0-u_tint*0.12, 1.0-u_temperature*0.15+u_tint*0.06);' +
      ' l=luma(r); float sat=max(max(r.r,r.g),r.b)-min(min(r.r,r.g),r.b); r=mix(vec3(l),r,1.0+u_vibrance*(1.0-sat)); r=mix(vec3(luma(r)),r,1.0+u_saturation);' +
      ' if(u_spice>0.5) r=mix(r,clamp(spiceLook(clamp(r,0.0,1.0)),0.0,1.0),u_spiceAmt);' +
      ' float vg=smoothstep(0.25,0.95,length((v_uv-0.5)*1.6)); r*= u_vignette>=0.0 ? 1.0-u_vignette*vg : 1.0-u_vignette*vg*0.6;' +
      ' o=vec4(mix(c0.rgb,clamp(r,0.0,1.0),u_mix),c0.a); }' });

  fx({ id: 'nb_wiggle', name: 'Wiggle', cat: NB, params: [
      R('amount', 'Amount', 0, 100, 0.5, 14, 'px'), R('size', 'Wiggle Size', 0.02, 1, 0.005, 0.2), R('speed', 'Speed', 0, 10, 0.01, 1.5),
      R('detail', 'Detail', 0, 1, 0.01, 0.4), R('seed', 'Seed', 0, 100, 1, 3), EDGE3(0)],
    frag: EDGE_GLSL + ' vec2 flow(vec2 p,float t){ float s=u_seed*5.37; vec2 q=p/max(u_size,0.01);' +
      ' float n1=vnoise(q+vec2(t,s))+u_detail*0.5*vnoise(q*2.7+vec2(s,-t*1.3)); float n2=vnoise(q+vec2(s+19.1,t*0.9+4.2))+u_detail*0.5*vnoise(q*2.9+vec2(-t*1.1,s+8.8));' +
      ' return (vec2(n1,n2)/(1.0+u_detail*0.5)-0.5)*2.0; }' +
      ' void main(){ vec2 p=toP(v_uv); vec2 dd=flow(p,u_time*u_speed)*u_amount*u_px/u_res.y; o=EDGE(toUV(p+dd)); }' });

  fx({ id: 'nb_zoomblur', name: 'Zoom Blur', cat: NB, params: [
      R('amount', 'Amount', 0, 1, 0.005, 0.3), CX, CY, S('mode', 'Direction', ['Zoom In', 'Zoom Out', 'Both Ways']),
      R('twist', 'Twist', -45, 45, 0.5, 0, '°'), R('glow', 'Streak Brightness', 0, 2, 0.01, 0.3), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 c0=toP(vec2(u_cx,u_cy)); vec2 p=toP(v_uv)-c0; vec4 acc=vec4(0.0); vec3 hi=vec3(0.0); float tw=radians(u_twist);' +
      ' for(int i=0;i<48;i++){ float f=float(i)/47.0; float k = u_mode<0.5 ? f : u_mode<1.5 ? -f : f*2.0-1.0; float s=1.0-u_amount*k*0.9;' +
      ' vec4 sm=T(mirrorUV(toUV(rot2(p*s,tw*k)+c0))); acc+=sm; hi+=max(sm.rgb-0.6,0.0); }' +
      ' acc/=48.0; hi/=48.0; o=mix(c,vec4(clamp(acc.rgb+hi*u_glow*2.0,0.0,1.0),acc.a),u_mix); }' });

  var PR = 'Proderucal';

  fx({ id: 'pr_plasma', name: 'Plasma', cat: PR, params: [R('scale', 'Scale', 1, 20, 0.1, 6), R('speed', 'Speed', 0, 4, 0.01, 1), R('mix', 'Mix', 0, 1, 0.01, 0.6), R('sat', 'Saturation', 0, 2, 0.01, 1.3)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=v_uv*u_scale; float t=u_time*u_speed;' +
      ' float v=sin(p.x+t)+sin(p.y+t*1.3)+sin(p.x+p.y+t*0.7)+fbm(p*0.8+t*0.4)*3.0;' +
      ' vec3 col=0.5+0.5*cos(vec3(0.0,2.1,4.2)+v*1.2); col=clamp(col*u_sat,0.0,1.0); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_cells', name: 'Cellular', cat: PR, params: [R('scale', 'Cells', 2, 40, 0.5, 10), R('width', 'Edge Width', 0, 1, 0.01, 0.12), C('tint', 'Tint', '#00c2a8'), R('mix', 'Mix', 0, 1, 0.01, 0.5), R('speed', 'Drift Speed', 0, 2, 0.01, 0.3)],
    frag: 'vec2 hv2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }' +
      'vec3 vor(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=8.0,d2=8.0; vec2 id1=vec2(0.0);' +
      ' for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o2=hv2(i+g); vec2 r=g+o2-f; float d=dot(r,r);' +
      ' if(d<d1){ d2=d1; d1=d; id1=i+g; } else if(d<d2){ d2=d; } } return vec3(sqrt(d1),sqrt(d2),hash12(id1)); }' +
      'void main(){ vec4 c=T(v_uv); vec3 v=vor(v_uv*u_scale+u_time*u_speed*vec2(0.3,0.2));' +
      ' float e=smoothstep(u_width,0.0,v.y-v.x); vec3 col=mix(c.rgb,u_tint*v.z,e); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_circuit', name: 'Circuit Board', cat: PR, params: [R('scale', 'Scale', 4, 60, 1, 20), R('glow', 'Trace Glow', 0, 2, 0.01, 0.8), C('color', 'Trace Color', '#39ff88'), R('mix', 'Mix', 0, 1, 0.01, 0.45), R('speed', 'Pulse Speed', 0, 3, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=v_uv*u_scale; vec2 g=fract(p)-0.5; vec2 id=floor(p);' +
      ' float trace=smoothstep(0.06,0.02,abs(g.x))*step(0.5,hash12(id+floor(u_time*u_speed)))+smoothstep(0.06,0.02,abs(g.y))*step(0.5,hash12(id*1.7-floor(u_time*u_speed)));' +
      ' float node=smoothstep(0.16,0.08,length(g)); float m=clamp(trace+node,0.0,1.0);' +
      ' vec3 col=c.rgb+u_color*m*u_glow; col=mix(c.rgb,col,u_mix); o=vec4(col,c.a); }' });

  fx({ id: 'pr_halftone', name: 'Halftone Dots', cat: PR, params: [R('scale', 'Dot Density', 20, 240, 1, 90), R('angle', 'Angle', 0, 360, 1, 30, '°'), R('gain', 'Contrast', 0.5, 3, 0.01, 1.4), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=rot2(v_uv-0.5,radians(u_angle))*u_scale+0.5;' +
      ' float l=luma(c.rgb)*u_gain; float d=length(fract(p)-0.5)*1.9; float m=smoothstep(d-0.12,d+0.12,l);' +
      ' vec3 col=mix(vec3(0.0),vec3(1.0),m); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_crosshatch', name: 'Crosshatch', cat: PR, params: [R('scale', 'Hatch Density', 20, 200, 1, 70), R('width', 'Line Width', 0.2, 1.5, 0.01, 0.6), B('color', 'Keep Color', false), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'void main(){ vec4 c=T(v_uv); float l=luma(c.rgb); float s=u_scale;' +
      ' float h=0.0; float th[4]=float[4](0.85,0.6,0.35,0.15); float an[4]=float[4](0.0,0.785,1.571,2.356);' +
      ' for(int i=0;i<4;i++){ if(l<th[i]){ vec2 p=rot2(v_uv-0.5,an[i])*s+0.5; float f=abs(fract(p.x+p.y)-0.5); h=max(h,smoothstep(u_width*0.5+0.03,u_width*0.5,f)); } }' +
      ' vec3 base=u_color>0.5?c.rgb:vec3(1.0); vec3 col=base*(1.0-h); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_glyphrain', name: 'Glyph Rain', cat: PR, params: [R('scale', 'Columns', 10, 120, 1, 48), R('speed', 'Speed', 0.2, 8, 0.1, 2.4), R('tail', 'Tail Length', 0.05, 1, 0.01, 0.45), C('color', 'Color', '#4dff88'), R('mix', 'Mix', 0, 1, 0.01, 0.65)],
    frag: 'void main(){ vec4 c=T(v_uv); float col=floor(v_uv.x*u_scale); float f=fract(v_uv.x*u_scale);' +
      ' float y=fract(v_uv.y+u_time*u_speed*(0.3+hash12(vec2(col,7.0)))); float h=hash12(vec2(col,3.0));' +
      ' float head=smoothstep(u_tail,0.0,y); float glyph=step(0.3+0.6*h,hash12(vec2(floor(v_uv.x*u_scale*2.0),floor((v_uv.y+u_time*u_speed)*30.0))));' +
      ' float m=head*glyph*(1.0-f*0.4); vec3 colr=c.rgb+u_color*m; o=vec4(mix(c.rgb,colr,u_mix),c.a); }' });

  fx({ id: 'pr_kaleido', name: 'Kaleido Pattern', cat: PR, params: [R('seg', 'Segments', 3, 24, 1, 8), R('scale', 'Detail', 1, 12, 0.1, 4), R('speed', 'Speed', 0, 3, 0.01, 0.6), R('mix', 'Mix', 0, 1, 0.01, 0.7)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=toP(v_uv); float a=atan(p.y,p.x); float r=length(p);' +
      ' float seg=2.0*PI/u_seg; a=mod(a+u_time*u_speed*0.2,seg); a=abs(a-seg*0.5);' +
      ' vec2 q=vec2(cos(a),sin(a))*r*u_scale; float v=fbm(q+u_time*u_speed*0.3);' +
      ' vec3 col=0.5+0.5*cos(vec3(0.0,2.1,4.2)+v*6.0+r*4.0); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_crystal', name: 'Crystal Facets', cat: PR, params: [R('scale', 'Facets', 2, 30, 0.5, 8), R('bevel', 'Bevel', 0, 1, 0.01, 0.3), R('sat', 'Color', 0, 2, 0.01, 0.8), R('mix', 'Mix', 0, 1, 0.01, 0.6), R('speed', 'Shimmer Speed', 0, 2, 0.01, 0.2)],
    frag: 'vec2 hv2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }' +
      'vec3 vor(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=8.0,d2=8.0; vec2 id1=vec2(0.0);' +
      ' for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o2=hv2(i+g); vec2 r=g+o2-f; float d=dot(r,r);' +
      ' if(d<d1){ d2=d1; d1=d; id1=i+g; } else if(d<d2){ d2=d; } } return vec3(sqrt(d1),sqrt(d2),hash12(id1)); }' +
      'void main(){ vec4 c=T(v_uv); vec3 v=vor(v_uv*u_scale+u_time*u_speed*0.15);' +
      ' float b=1.0-smoothstep(0.0,u_bevel,v.y-v.x); vec3 fc=0.5+0.5*cos(vec3(0.0,2.1,4.2)+v.z*6.28);' +
      ' fc=mix(vec3(1.0),fc,u_sat)*(0.6+0.4*b)*(0.85+0.3*sin(v.z*40.0+u_time*u_speed*4.0));' +
      ' o=vec4(mix(c.rgb,c.rgb*fc,u_mix),c.a); }' });

  fx({ id: 'pr_interference', name: 'Wave Interference', cat: PR, params: [R('scale', 'Frequency', 2, 40, 0.5, 12), R('speed', 'Speed', 0, 4, 0.01, 1), R('cx', 'Source 1 X', 0, 1, 0.001, 0.35), R('cy', 'Source 1 Y', 0, 1, 0.001, 0.5), R('cx2', 'Source 2 X', 0, 1, 0.001, 0.65), R('cy2', 'Source 2 Y', 0, 1, 0.001, 0.5), R('mix', 'Mix', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=(v_uv-0.5)*vec2(aspect(),1.0);' +
      ' float d1=length(p-(vec2(u_cx,u_cy)-0.5)*vec2(aspect(),1.0)), d2=length(p-(vec2(u_cx2,u_cy2)-0.5)*vec2(aspect(),1.0));' +
      ' float w=sin(d1*u_scale*6.28-u_time*u_speed*4.0)+sin(d2*u_scale*6.28-u_time*u_speed*4.0);' +
      ' float m=w*0.25+0.5; vec3 col=vec3(m); o=vec4(mix(c.rgb,c.rgb*col*1.4,u_mix),c.a); }' });

  fx({ id: 'pr_starfield', name: 'Starfield', cat: PR, params: [R('density', 'Stars', 20, 400, 1, 140), R('speed', 'Warp Speed', 0, 4, 0.01, 0.6), R('size', 'Star Size', 0.2, 3, 0.01, 1), R('twinkle', 'Twinkle', 0, 1, 0.01, 0.5), R('mix', 'Mix', 0, 1, 0.01, 1)],
    frag: 'vec2 hv2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }' +
      'void main(){ vec4 c=T(v_uv); vec2 p=(v_uv-0.5)*vec2(aspect(),1.0); float t=u_time*u_speed;' +
      ' float star=0.0; float n=u_density; for(int i=0;i<3;i++){ float zi=fract(t*0.3+float(i)/3.0);' +
      ' vec2 sp=p/(0.001+zi*0.35)*n; vec2 g=floor(sp)/n; vec2 gv=fract(sp);' +
      ' vec2 o2=hv2(g)-0.5; float d=length(gv-0.5-o2*0.8); float tw=mix(1.0,0.4+0.6*hash12(g+floor(t*8.0)),u_twinkle);' +
      ' star=max(star,smoothstep(u_size*0.02*zi+0.004,0.0,d)*tw*zi); }' +
      ' vec3 col=c.rgb*(1.0-u_mix)+vec3(star); o=vec4(clamp(col,0.0,1.0),c.a); }' });

  fx({ id: 'pr_tunnel', name: 'Fractal Tunnel', cat: PR, params: [R('speed', 'Speed', 0, 4, 0.01, 1), R('twist', 'Twist', -3, 3, 0.01, 1), R('zoom', 'Zoom', 0.2, 5, 0.01, 1), R('mix', 'Mix', 0, 1, 0.01, 0.6)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=toP(v_uv); float r=length(p)+1e-3; float a=atan(p.y,p.x);' +
      ' float z=1.0/r*0.5*u_zoom+u_time*u_speed; a+=u_twist*log(r+1.0);' +
      ' float v=fbm(vec2(a*2.0, z)*2.0); vec3 col=0.5+0.5*cos(vec3(0.0,2.1,4.2)+v*5.0+z*2.0);' +
      ' col*=smoothstep(0.0,0.5,r); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_liquidmetal', name: 'Liquid Metal', cat: PR, params: [R('scale', 'Scale', 1, 12, 0.1, 3.5), R('speed', 'Flow Speed', 0, 3, 0.01, 0.5), R('shine', 'Shine', 0.5, 4, 0.01, 1.8), R('mix', 'Mix', 0, 1, 0.01, 0.75)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=v_uv*u_scale; float t=u_time*u_speed;' +
      ' float n=fbm(p+t*0.3); float h=fbm(p+n*2.0+vec2(t*0.2,-t*0.15));' +
      ' float band=fract(h*4.0); float spec=pow(1.0-abs(band-0.5)*2.0,u_shine);' +
      ' vec3 col=vec3(0.35,0.38,0.42)*(h*1.4)+vec3(spec); o=vec4(mix(c.rgb,clamp(col,0.0,1.0),u_mix),c.a); }' });

  fx({ id: 'pr_static', name: 'TV Static', cat: PR, params: [R('amount', 'Amount', 0, 1, 0.01, 0.5), R('scale', 'Grain Size', 0.2, 4, 0.05, 1), B('color', 'Color Noise', false), R('roll', 'Roll Speed', 0, 2, 0.01, 0)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 uv=v_uv; uv.y=fract(uv.y+u_time*u_roll);' +
      ' vec2 g=floor(uv*u_res*u_scale)/u_res/u_scale; float n=hash12(g+floor(u_time*60.0));' +
      ' vec3 noise=u_color>0.5? vec3(n,hash12(g+1.7+floor(u_time*60.0)),hash12(g+3.1+floor(u_time*60.0))) : vec3(n);' +
      ' o=vec4(mix(c.rgb,noise,u_amount),c.a); }' });

  fx({ id: 'pr_lava', name: 'Lava Lamp', cat: PR, params: [R('blobs', 'Blobs', 2, 20, 1, 7), R('scale', 'Size', 0.5, 4, 0.05, 1.4), R('speed', 'Speed', 0, 3, 0.01, 0.5), C('color', 'Lava Color', '#ff4a2a'), R('mix', 'Mix', 0, 1, 0.01, 0.7)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=(v_uv-0.5)*vec2(aspect(),1.0)*u_scale; float t=u_time*u_speed;' +
      ' float f=0.0; for(int i=1;i<=8;i++){ if(float(i)>u_blobs) break;' +
      ' vec2 cen=vec2(sin(t*0.7*float(i)+float(i)*2.1)*0.6, cos(t*0.5*float(i)+float(i)*1.3)*0.45);' +
      ' f+=0.14/(0.02+dot(p-cen,p-cen)); }' +
      ' float m=smoothstep(1.6,2.4,f); vec3 col=mix(c.rgb,u_color,m);' +
      ' col+=u_color*smoothstep(2.4,3.4,f)*0.5; o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_neongrid', name: 'Neon Grid', cat: PR, params: [R('scale', 'Grid Size', 4, 60, 1, 18), R('width', 'Line Width', 0.01, 0.2, 0.005, 0.05), C('color', 'Grid Color', '#00c2ff'), R('glow', 'Glow', 0, 3, 0.01, 1.2), R('speed', 'Scroll Speed', 0, 3, 0.01, 0.6), R('mix', 'Mix', 0, 1, 0.01, 0.6)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=v_uv*vec2(u_scale*aspect(),u_scale); p.y+=u_time*u_speed;' +
      ' vec2 g=abs(fract(p)-0.5); float l=smoothstep(0.5-u_width,0.5-u_width+0.02,min(g.x,g.y));' +
      ' vec3 col=c.rgb+u_color*l*u_glow; o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_hexmaze', name: 'Hex Maze', cat: PR, params: [R('scale', 'Hex Size', 4, 50, 1, 16), R('width', 'Wall Width', 0.02, 0.3, 0.005, 0.08), C('color', 'Wall Color', '#f5c518'), R('mix', 'Mix', 0, 1, 0.01, 0.55), R('speed', 'Glimmer Speed', 0, 2, 0.01, 0)],
    frag: 'void main(){ vec4 c=T(v_uv); float s=u_scale; vec2 p=v_uv*vec2(s*1.1547,s);' +
      ' p.x+=mod(floor(p.y),2.0)*0.5; vec2 g=fract(p)-0.5;' +
      ' float d=abs(max(abs(g.x)*0.866+abs(g.y)*0.5,abs(g.y))-0.5);' +
      ' float wall=smoothstep(u_width,u_width+0.03,d); float gl=u_speed>0.0?0.5+0.5*sin(hash12(floor(p))*30.0+u_time*u_speed*5.0):1.0;' +
      ' vec3 col=mix(u_color*gl,c.rgb,wall); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });

  fx({ id: 'pr_ripplemesh', name: 'Wireframe Ripple', cat: PR, params: [R('scale', 'Mesh Size', 4, 60, 1, 16), R('amp', 'Wave Height', 0, 0.2, 0.005, 0.06), R('speed', 'Speed', 0, 4, 0.01, 1.2), C('color', 'Wire Color', '#ff6b3d'), R('mix', 'Mix', 0, 1, 0.01, 0.6)],
    frag: 'void main(){ vec4 c=T(v_uv); vec2 p=(v_uv-0.5)*vec2(aspect(),1.0);' +
      ' float w=sin(length(p)*20.0-u_time*u_speed*4.0)*u_amp; vec2 uv=v_uv+p*w*2.0;' +
      ' vec2 g=fract(uv*u_scale)-0.5; float l=smoothstep(0.08,0.02,min(abs(g.x),abs(g.y)));' +
      ' vec3 col=c.rgb+u_color*l*(0.6+0.4*w*8.0); o=vec4(mix(c.rgb,col,u_mix),c.a); }' });
  L.sort(function (a, b) { var x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
  var byId = {}; L.forEach(function (d) { byId[d.id] = d; });
  // Deform as it was before v46 — not listed in the FX browser; only projects saved with the old Deform use it, so they look the same
  byId.v_deform_legacy = { id: 'v_deform_legacy', name: 'Deform (classic, from older projects)', cat: 'Vegas', legacy: true,
    params: [S('mode', 'Mode', ['Squeeze Horizontal', 'Squeeze Vertical', 'Bend', 'Twist', 'Bulge']), R('amount', 'Amount', -1, 1, 0.01, 0.4)],
    frag: 'void main(){ vec2 p=toP(v_uv); float a=u_amount; if(u_mode<0.5) p.x*=1.0+a*(1.0-abs(p.y)*2.0); else if(u_mode<1.5) p.y*=1.0+a*(1.0-abs(p.x)/aspect()*2.0); else if(u_mode<2.5) p.y+=a*p.x*p.x; else if(u_mode<3.5) p=rot2(p,a*PI*(0.5-length(p))); else { float r=length(p); p*=pow(max(r*1.4142,1e-3),a)/max(pow(1.4142,a),1e-3); } o=TC(toUV(p)); }' };

  function hexToRgb(h) {
    h = String(h || '#000000').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(h, 16) || 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  g.BananaVideoFX = {
    list: L, byId: byId, HEADER: HEADER, hexToRgb: hexToRgb,
    defaults: function (id) { var d = byId[id], p = {}; if (d) d.params.forEach(function (q) { p[q.key] = q.def; }); return p; }
  };


  /* ===================== TRANSITIONS (A → B) ===================== */
  var TR_HEADER = [
    '#version 300 es', 'precision highp float;', 'in vec2 v_uv;', 'out vec4 o;',
    'uniform sampler2D u_a;', 'uniform sampler2D u_b;', 'uniform float u_p;', 'uniform vec2 u_res;', 'uniform float u_time;', 'uniform float u_px;',
    'const float PI = 3.14159265359;',
    'bool inside(vec2 uv){ return uv.x>=0.0&&uv.y>=0.0&&uv.x<=1.0&&uv.y<=1.0; }',
    'vec4 A(vec2 uv){ return inside(uv) ? texture(u_a, uv) : vec4(0.0); }',
    'vec4 B(vec2 uv){ return inside(uv) ? texture(u_b, uv) : vec4(0.0); }',
    'float aspect(){ return u_res.x/u_res.y; }',
    'float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }',
    'float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }',
    'float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),f.x),mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),f.x),f.y); }',
    'float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<5;i++){ v+=a*vnoise(p); p*=2.03; a*=0.5; } return v; }',
    'vec2 rot2(vec2 p,float a){ float s=sin(a); float c=cos(a); return vec2(c*p.x-s*p.y, s*p.x+c*p.y); }',
    'vec2 toP(vec2 uv){ return (uv-0.5)*vec2(aspect(),1.0); }',
    'vec2 toUV(vec2 p){ return p/vec2(aspect(),1.0)+0.5; }',
    'float wipe(float v, float pr, float f, float mx){ float e=mix(-f, mx+f, pr); return 1.0-smoothstep(e-f, e+f+1e-5, v); }',
    'vec2 dirv(float d){ return d<0.5? vec2(-1.0,0.0) : d<1.5? vec2(1.0,0.0) : d<2.5? vec2(0.0,1.0) : vec2(0.0,-1.0); }',
    ''
  ].join('\n');
  var TL = [];
  function tr(o) { TL.push(o); }
  var F = R('feather', 'Feather', 0, 0.3, 0.005, 0.02), DIR4 = S('dir', 'Direction', ['Left', 'Right', 'Up', 'Down']);

  tr({ id: 'barndoor', name: 'Barn Door', cat: 'Wipe', params: [S('orient', 'Orientation', ['Vertical', 'Horizontal']), S('mode', 'Mode', ['Open', 'Close']), F],
    frag: 'void main(){ float d = u_orient<0.5 ? abs(v_uv.x-0.5) : abs(v_uv.y-0.5); float v = u_mode<0.5 ? d : 0.5-d; float m = wipe(v, u_p, u_feather, 0.5); o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'blinds', name: 'Blinds', cat: 'Wipe', params: [R('count', 'Slats', 2, 40, 1, 10), S('orient', 'Orientation', ['Horizontal', 'Vertical']), F],
    frag: 'void main(){ float c = u_orient<0.5 ? 1.0-v_uv.y : v_uv.x; float v = fract(c*u_count); o = mix(A(v_uv), B(v_uv), wipe(v, u_p, u_feather, 1.0)); }' });
  tr({ id: 'burn', name: 'Burn', cat: 'Stylized', params: [C('color', 'Burn Color', '#ff7a1a'), R('scale', 'Noise Scale', 1, 20, 0.1, 5), R('width', 'Edge Glow', 0.005, 0.2, 0.005, 0.05)],
    frag: 'void main(){ float n = fbm(v_uv*vec2(aspect(),1.0)*u_scale)*0.8 + v_uv.x*0.2; float e = mix(-0.15, 1.15, u_p); float m = 1.0 - smoothstep(e-0.01, e+0.01, n); float g = (1.0 - smoothstep(0.0, u_width, abs(n-e))) * step(0.001,u_p) * step(u_p,0.999); vec4 c = mix(A(v_uv), B(v_uv), m); c.rgb += u_color*g*1.6; c.a = max(c.a, g); o = clamp(c,0.0,1.0); }' });
  tr({ id: 'checker', name: 'Checkerboard', cat: 'Pattern', params: [R('size', 'Squares', 2, 30, 1, 8)],
    frag: 'void main(){ vec2 g = v_uv*vec2(u_size*aspect(), u_size); vec2 cell = floor(g); float delay = mod(cell.x+cell.y, 2.0); float lp = clamp(u_p*2.0 - delay, 0.0, 1.0); float m = step(fract(g.x), lp - 1e-4) ; if(lp>=1.0) m=1.0; o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'circle', name: 'Circle Wipe (Iris)', cat: 'Wipe', params: [S('mode', 'Mode', ['Iris Open', 'Iris Close']), R('cx', 'Center X', 0, 1, 0.001, 0.5), R('cy', 'Center Y', 0, 1, 0.001, 0.5), F],
    frag: 'void main(){ float r = length((v_uv-vec2(u_cx,u_cy))*vec2(aspect(),1.0)); vec2 cc = vec2(u_cx,u_cy); float mx = length(max(cc, 1.0-cc)*vec2(aspect(),1.0)); float m = u_mode<0.5 ? wipe(r, u_p, u_feather, mx) : 1.0 - wipe(r, 1.0-u_p, u_feather, mx); o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'clock', name: 'Clock Wipe', cat: 'Wipe', params: [R('start', 'Start Angle', 0, 360, 1, 0, '°'), S('dir', 'Direction', ['Clockwise', 'Counter-clockwise']), F],
    frag: 'void main(){ vec2 q = toP(v_uv); float a = atan(q.x, q.y); if(u_dir>0.5) a = -a; float v = fract(a/(2.0*PI) - u_start/360.0 + 1.0); o = mix(A(v_uv), B(v_uv), wipe(v, u_p, u_feather*0.3, 1.0)); }' });
  tr({ id: 'colorfade', name: 'Color Fade (Dip to Color)', cat: 'Dissolve', params: [C('color', 'Color', '#f5c518'), R('hold', 'Hold', 0, 0.8, 0.01, 0.1)],
    frag: 'void main(){ float h = u_hold*0.5; vec4 col = vec4(u_color, 1.0); float e = max(0.5-h, 1e-3); if(u_p < 0.5-h) o = mix(A(v_uv), col, u_p/e); else if(u_p > 0.5+h) o = mix(col, B(v_uv), (u_p-0.5-h)/e); else o = col; }' });
  tr({ id: 'comb', name: 'Comb (Interleave)', cat: 'Slide', params: [R('count', 'Teeth', 2, 40, 1, 12), S('orient', 'Orientation', ['Horizontal', 'Vertical'])],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); if(u_orient<0.5){ float s = mod(floor(v_uv.y*u_count),2.0)<0.5 ? 1.0 : -1.0; vec2 bu = v_uv + vec2(s*(1.0-pp), 0.0); vec2 au = v_uv - vec2(s*pp, 0.0); o = inside(bu) ? B(bu) : A(au); } else { float s = mod(floor(v_uv.x*u_count),2.0)<0.5 ? 1.0 : -1.0; vec2 bu = v_uv + vec2(0.0, s*(1.0-pp)); vec2 au = v_uv - vec2(0.0, s*pp); o = inside(bu) ? B(bu) : A(au); } }' });
  tr({ id: 'crosszoom', name: 'Cross Zoom', cat: 'Zoom', params: [R('strength', 'Strength', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ float s = sin(u_p*PI)*u_strength; vec2 c = vec2(0.5); vec4 acc = vec4(0.0); float m = smoothstep(0.35, 0.65, u_p); for(int i=0;i<24;i++){ float k = float(i)/23.0; vec2 uv = c + (v_uv-c)*(1.0 - s*k*0.6); acc += mix(A(uv), B(uv), m); } o = acc/24.0; }' });
  tr({ id: 'crossfade', name: 'Crossfade (Dissolve)', cat: 'Dissolve', params: [S('curve', 'Curve', ['Linear', 'Smooth', 'Fast-Slow', 'Additive'], 1)],
    frag: 'void main(){ vec4 a = A(v_uv), b = B(v_uv); float p = u_p; if(u_curve<0.5) o = mix(a,b,p); else if(u_curve<1.5) o = mix(a,b,smoothstep(0.0,1.0,p)); else if(u_curve<2.5) o = mix(a,b,1.0-(1.0-p)*(1.0-p)); else o = clamp(a*min(1.0,2.0*(1.0-p)) + b*min(1.0,2.0*p), 0.0, 1.0); }' });
  tr({ id: 'cube', name: 'Cube Rotate', cat: '3D', params: [DIR4, R('persp', 'Perspective', 0, 1, 0.01, 0.6)],
    frag: 'vec2 back(float q, float r){ return u_dir<0.5? vec2(q,r) : u_dir<1.5? vec2(1.0-q,r) : u_dir<2.5? vec2(r,1.0-q) : vec2(r,q); } void main(){ float q = u_dir<0.5? v_uv.x : u_dir<1.5? 1.0-v_uv.x : u_dir<2.5? 1.0-v_uv.y : v_uv.y; float r = u_dir<1.5? v_uv.y : v_uv.x; float pp = smoothstep(0.0,1.0,u_p), bw = pp; if(q < 1.0-bw){ float u = q/max(1.0-bw,1e-4); float s = mix(1.0-u_persp*pp*0.45, 1.0, u); float rr=(r-0.5)/s+0.5; vec4 c = (rr>=0.0&&rr<=1.0)? A(back(u,rr)) : vec4(0.0); c.rgb *= mix(1.0-pp*0.5,1.0,u); o=c; } else { float u = (q-(1.0-bw))/max(bw,1e-4); float s = mix(1.0, 1.0-u_persp*(1.0-pp)*0.45, u); float rr=(r-0.5)/s+0.5; vec4 c = (rr>=0.0&&rr<=1.0)? B(back(u,rr)) : vec4(0.0); c.rgb *= mix(1.0, 0.5+0.5*pp, u); o=c; } }' });
  tr({ id: 'diamond', name: 'Diamond Wipe', cat: 'Wipe', params: [F],
    frag: 'void main(){ float d = abs(v_uv.x-0.5)*aspect() + abs(v_uv.y-0.5); o = mix(A(v_uv), B(v_uv), wipe(d, u_p, u_feather, 0.5*aspect()+0.5)); }' });
  tr({ id: 'dipblack', name: 'Dip to Black', cat: 'Dissolve', params: [R('hold', 'Hold', 0, 0.8, 0.01, 0.1)],
    frag: 'void main(){ float h = u_hold*0.5, e = max(0.5-h,1e-3); vec4 col = vec4(0.0,0.0,0.0,1.0); if(u_p < 0.5-h) o = mix(A(v_uv), col, u_p/e); else if(u_p > 0.5+h) o = mix(col, B(v_uv), (u_p-0.5-h)/e); else o = col; }' });
  tr({ id: 'dirwarp', name: 'Directional Warp', cat: 'Distort', params: [R('angle', 'Angle', 0, 360, 1, 0, '°'), R('strength', 'Warp', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ vec2 d = vec2(cos(radians(u_angle)), sin(radians(u_angle))); float v = dot(v_uv-0.5, d)/(0.5*(abs(d.x)+abs(d.y)))*0.5+0.5; float m = smoothstep(v*0.5, v*0.5+0.5, u_p); vec2 ua = v_uv - d*m*0.25*u_strength; vec2 ub = v_uv + d*(1.0-m)*0.25*u_strength; o = mix(A(ua), B(ub), m); }' });
  tr({ id: 'dissolve', name: 'Dissolve (Noise)', cat: 'Dissolve', params: [R('grain', 'Grain Size', 1, 60, 0.5, 4, 'px'), R('soft', 'Softness', 0, 0.5, 0.01, 0.08)],
    frag: 'void main(){ float n = hash12(floor(v_uv*u_res/max(u_grain*u_px,1.0))); float m = smoothstep(n-u_soft, n+u_soft+1e-4, u_p*(1.0+2.0*u_soft)-u_soft); o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'doom', name: 'Doom Melt', cat: 'Stylized', params: [R('cols', 'Columns', 4, 200, 1, 60), R('vary', 'Drip Variation', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ float col = floor(v_uv.x*u_cols); float off = hash12(vec2(col, 3.7))*u_vary; float sh = max(0.0, u_p*(1.0+u_vary)*1.2 - off); vec2 ua = v_uv + vec2(0.0, sh); o = (ua.y<=1.0 && u_p<1.0) ? A(ua) : B(v_uv); }' });
  tr({ id: 'door', name: 'Door Swing', cat: '3D', params: [S('mode', 'Doors', ['Single (hinge left)', 'Double (center)'])],
    frag: 'void main(){ float th = smoothstep(0.0,1.0,u_p)*PI*0.5, w = cos(th); vec2 uv = v_uv; float u, side=0.0; if(u_mode<0.5){ u = uv.x/max(w,1e-4); } else { if(uv.x<0.5){ u = uv.x/max(w*0.5,1e-4)*0.5; } else { u = 1.0-(1.0-uv.x)/max(w*0.5,1e-4)*0.5; side=1.0; } } float far = u_mode<0.5 ? u : (side<0.5 ? u*2.0 : (1.0-u)*2.0); float s = 1.0 - sin(th)*0.25*far; float vy=(uv.y-0.5)/s+0.5; bool inA = u>=0.0 && u<=1.0 && vy>=0.0 && vy<=1.0 && (u_mode<0.5 ? uv.x<=w : (side<0.5 ? uv.x<=w*0.5 : uv.x>=1.0-w*0.5)); if(inA){ vec4 c=A(vec2(u,vy)); c.rgb*=1.0-0.45*sin(th); o=c; } else o = B(v_uv); }' });
  tr({ id: 'flash', name: 'Flash (Dip to White)', cat: 'Dissolve', params: [R('intensity', 'Flash Intensity', 0, 2, 0.01, 1.2), R('width', 'Flash Width', 0.05, 1, 0.01, 0.35)],
    frag: 'void main(){ vec4 c = mix(A(v_uv), B(v_uv), smoothstep(0.4, 0.6, u_p)); float f = exp(-pow((u_p-0.5)/u_width*2.0, 2.0)*2.0)*u_intensity; o = vec4(clamp(c.rgb + f, 0.0, 1.0), max(c.a, min(f,1.0))); }' });
  tr({ id: 'flip', name: 'Flip (Card)', cat: '3D', params: [S('orient', 'Axis', ['Horizontal', 'Vertical'])],
    frag: 'void main(){ float th = smoothstep(0.0,1.0,u_p)*PI; float w = abs(cos(th)); vec2 q = v_uv-0.5; float persp = 1.0 + sin(th)*0.25; vec2 uv; if(u_orient<0.5){ uv = vec2(q.x/max(w,1e-4), q.y*persp)+0.5; } else { uv = vec2(q.x*persp, q.y/max(w,1e-4))+0.5; } if(!inside(uv)){ o=vec4(0.0); return; } vec4 c = th < PI*0.5 ? A(uv) : B(u_orient<0.5 ? vec2(1.0-uv.x, uv.y) : vec2(uv.x, 1.0-uv.y)); if(th >= PI*0.5) c = B(uv); c.rgb *= 0.6+0.4*w; o = c; }' });
  tr({ id: 'glitch', name: 'Glitch', cat: 'Stylized', params: [R('intensity', 'Intensity', 0, 1, 0.01, 0.6), R('size', 'Block Size', 4, 100, 1, 24, 'px')],
    frag: 'void main(){ float g = sin(u_p*PI)*u_intensity; float bs = max(2.0, u_size*u_px); vec2 blk = floor(v_uv*u_res/bs); float fr = floor(u_time*24.0); float row = floor(v_uv.y*u_res.y/bs); vec2 uv = v_uv + vec2((hash12(vec2(row, fr))-0.5)*g*0.25, 0.0); float pick = step(hash12(blk+fr*0.37), u_p); vec2 off = vec2(g*0.02, 0.0); vec4 a = vec4(A(uv+off).r, A(uv).g, A(uv-off).b, A(uv).a); vec4 b = vec4(B(uv+off).r, B(uv).g, B(uv-off).b, B(uv).a); o = mix(a, b, u_p<0.02 ? 0.0 : u_p>0.98 ? 1.0 : pick); }' });
  tr({ id: 'heart', name: 'Heart Wipe', cat: 'Shape', params: [F],
    frag: 'void main(){ vec2 q = toP(v_uv)/(u_p*1.9+1e-4); q.y = -q.y + 0.18; q.y = -q.y; float x2=q.x*q.x, y=q.y+0.1; float v = pow(x2+y*y-0.25, 3.0) - x2*y*y*y*0.5; float m = 1.0 - smoothstep(-u_feather*0.02, u_feather*0.02+1e-5, v); if(u_p>=0.999) m=1.0; o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'hexagon', name: 'Hexagonalize', cat: 'Pattern', params: [R('size', 'Max Hex Size', 4, 120, 1, 40, 'px')],
    frag: 'vec2 hexC(vec2 px, float s){ vec2 r = vec2(1.0, 1.7320508); vec2 hh = r*0.5; vec2 a = mod(px, r*s) - hh*s; vec2 b = mod(px - hh*s, r*s) - hh*s; return dot(a,a) < dot(b,b) ? px - a : px - b; } void main(){ float s = mix(0.0, u_size*u_px, sin(u_p*PI)); vec2 uv = v_uv; if(s > 1.0) uv = hexC(v_uv*u_res, s)/u_res; o = mix(A(uv), B(uv), smoothstep(0.4, 0.6, u_p)); }' });
  tr({ id: 'kaleido', name: 'Kaleidoscope', cat: 'Distort', params: [R('count', 'Segments', 3, 16, 1, 6), R('strength', 'Strength', 0, 1, 0.01, 1)],
    frag: 'void main(){ float k = sin(u_p*PI)*u_strength; vec2 p = toP(v_uv); float r = length(p), a = atan(p.y,p.x) + u_p*PI; float seg = 2.0*PI/u_count; float ka = abs(mod(a, seg) - seg*0.5); vec2 kp = vec2(cos(ka), sin(ka))*r; vec2 uv = toUV(mix(p, kp, k)); uv = 1.0-abs(1.0-mod(uv,2.0)); o = mix(A(uv), B(uv), smoothstep(0.35,0.65,u_p)); }' });
  tr({ id: 'lightleak', name: 'Light Leak', cat: 'Stylized', params: [C('color', 'Leak Color', '#ffb04a'), R('intensity', 'Intensity', 0, 3, 0.01, 1.4)],
    frag: 'void main(){ vec4 c = mix(A(v_uv), B(v_uv), smoothstep(0.3, 0.7, u_p)); vec2 ctr = vec2(mix(-0.2, 1.2, u_p), 0.6); float d = length((v_uv-ctr)*vec2(aspect()*0.6,1.0)); float leak = exp(-d*d*4.0)*(0.6+0.4*fbm(v_uv*4.0+u_p*2.0)); float k = sin(u_p*PI)*u_intensity*leak; o = vec4(clamp(c.rgb + u_color*k, 0.0, 1.0), max(c.a, min(k,1.0))); }' });
  tr({ id: 'linear', name: 'Linear Wipe', cat: 'Wipe', params: [R('angle', 'Angle', 0, 360, 1, 0, '°'), F],
    frag: 'void main(){ vec2 d = vec2(cos(radians(u_angle)), sin(radians(u_angle))); vec2 q = (v_uv-0.5)*vec2(aspect(),1.0); float ext = 0.5*(abs(d.x)*aspect()+abs(d.y)); float v = dot(q,d)/ext*0.5+0.5; o = mix(A(v_uv), B(v_uv), wipe(v, u_p, u_feather, 1.0)); }' });
  tr({ id: 'luma', name: 'Luma Fade', cat: 'Dissolve', params: [B('invert', 'Invert', false), R('soft', 'Softness', 0, 0.5, 0.01, 0.1)],
    frag: 'void main(){ vec4 a = A(v_uv); float l = luma(a.rgb); if(u_invert>0.5) l = 1.0-l; float m = smoothstep(l-u_soft, l+u_soft+1e-4, u_p*(1.0+2.0*u_soft)-u_soft); o = mix(a, B(v_uv), m); }' });
  tr({ id: 'mosaic', name: 'Mosaic (Pixelate)', cat: 'Pattern', params: [R('size', 'Max Block Size', 4, 200, 1, 60, 'px')],
    frag: 'void main(){ float s = max(1.0, sin(u_p*PI)*u_size*u_px); vec2 uv = (floor(v_uv*u_res/s)+0.5)*s/u_res; if(s<=1.0) uv = v_uv; o = mix(A(uv), B(uv), smoothstep(0.45, 0.55, u_p)); }' });
  tr({ id: 'morph', name: 'Morph', cat: 'Distort', params: [R('strength', 'Strength', 0, 1, 0.01, 0.3)],
    frag: 'void main(){ vec2 ua = v_uv + (B(v_uv).rg-0.5)*u_p*u_strength; vec2 ub = v_uv - (A(v_uv).rg-0.5)*(1.0-u_p)*u_strength; o = mix(A(ua), B(ub), u_p); }' });
  tr({ id: 'pagepeel', name: 'Page Peel', cat: '3D', params: [S('corner', 'Corner', ['Bottom Right', 'Bottom Left', 'Top Right', 'Top Left']), R('radius', 'Curl Size', 0.02, 0.4, 0.005, 0.12)],
    frag: 'void main(){ vec2 cp = u_corner<0.5? vec2(1.0,0.0) : u_corner<1.5? vec2(0.0,0.0) : u_corner<2.5? vec2(1.0,1.0) : vec2(0.0,1.0); vec2 asp = vec2(aspect(),1.0); vec2 dir = normalize((vec2(1.0)-cp*2.0)*asp*vec2(1.0,1.0)); dir = normalize((vec2(0.5)-cp)*asp); float len = length(asp); float s = dot((v_uv-cp)*asp, dir)/len; float e = u_p*(1.0+u_radius*2.0) - u_radius; if(s < e - u_radius){ o = B(v_uv); } else if(s < e){ float dd = e - s; vec2 refl = v_uv + dir/asp*(2.0*dd)*len; vec4 back = A(refl); if(inside(refl)&&back.a>0.0){ back.rgb = mix(back.rgb, vec3(0.95), 0.6)*(0.75+0.25*(dd/u_radius)); o = back; } else o = B(v_uv); } else { vec4 a = A(v_uv); float sh = exp(-(s-e)*40.0)*0.45*step(0.001,u_p); a.rgb *= 1.0-sh; o = a; } }' });
  tr({ id: 'polka', name: 'Polka Dots', cat: 'Pattern', params: [R('dots', 'Dots Across', 3, 40, 1, 14)],
    frag: 'void main(){ vec2 g = v_uv*vec2(u_dots*aspect(), u_dots); float r = length(fract(g)-0.5); float m = 1.0 - smoothstep(u_p*0.75-0.02, u_p*0.75+0.02, r); if(u_p>=0.999) m=1.0; o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'push', name: 'Push', cat: 'Slide', params: [DIR4],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); vec2 d = dirv(u_dir); vec2 ua = v_uv - d*pp; vec2 ub = v_uv - d*(pp-1.0); o = inside(ub) ? B(ub) : A(ua); }' });
  tr({ id: 'randsq', name: 'Random Squares', cat: 'Pattern', params: [R('size', 'Squares Across', 4, 60, 1, 16), R('soft', 'Softness', 0, 0.3, 0.01, 0.04)],
    frag: 'void main(){ vec2 cell = floor(v_uv*vec2(u_size*aspect(), u_size)); float n = hash12(cell+7.3); float m = smoothstep(n-u_soft, n+u_soft+1e-4, u_p*(1.0+2.0*u_soft)-u_soft); o = mix(A(v_uv), B(v_uv), m); }' });
  tr({ id: 'ripple', name: 'Ripple', cat: 'Distort', params: [R('amp', 'Amplitude', 0, 0.1, 0.001, 0.03), R('freq', 'Frequency', 5, 120, 1, 40)],
    frag: 'void main(){ vec2 q = toP(v_uv); float d = length(q); vec2 n = d>0.0 ? q/d : vec2(0.0); float off = sin(d*u_freq - u_p*20.0)*u_amp*sin(u_p*PI); vec2 uv = toUV(q + n*off); o = mix(A(uv), B(uv), smoothstep(0.2, 0.8, u_p)); }' });
  tr({ id: 'rotzoom', name: 'Rotate & Zoom', cat: 'Zoom', params: [R('turns', 'Turns', -3, 3, 0.25, 1)],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); vec2 q = toP(v_uv); vec2 qa = rot2(q, pp*u_turns*2.0*PI)/max(1.0-pp, 1e-3); vec2 qb = rot2(q, (pp-1.0)*u_turns*2.0*PI)/max(pp, 1e-3); vec4 a = A(toUV(qa)), b = B(toUV(qb)); o = mix(a, b, smoothstep(0.3, 0.7, pp)); }' });
  tr({ id: 'slide', name: 'Slide', cat: 'Slide', params: [DIR4, R('shadow', 'Shadow', 0, 1, 0.01, 0.5)],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); vec2 d = dirv(u_dir); vec2 ub = v_uv - d*(pp-1.0); if(inside(ub)) o = B(ub); else { vec4 a = A(v_uv); vec2 ed = v_uv - d*(pp-1.0) ; float dist = max(max(-ed.x, ed.x-1.0), max(-ed.y, ed.y-1.0)); a.rgb *= 1.0 - u_shadow*exp(-dist*30.0)*step(0.001,pp); o = a; } }' });
  tr({ id: 'spiral', name: 'Spiral Wipe', cat: 'Wipe', params: [R('arms', 'Arms', 1, 8, 1, 2), R('twist', 'Twist', 0, 6, 0.1, 2), F],
    frag: 'void main(){ vec2 q = toP(v_uv); float r = length(q); float a = atan(q.y,q.x)/(2.0*PI)+0.5; float v = fract(a*u_arms + r*u_twist); float v2 = (v + r*0.9)/1.9; o = mix(A(v_uv), B(v_uv), wipe(v2, u_p, u_feather, 1.0)); }' });
  tr({ id: 'split', name: 'Split', cat: 'Slide', params: [S('orient', 'Split', ['Vertical (left / right)', 'Horizontal (top / bottom)'])],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p)*0.5; vec2 ua = v_uv; if(u_orient<0.5){ if(v_uv.x<0.5){ ua.x = v_uv.x + pp; if(ua.x>0.5){ o=B(v_uv); return; } } else { ua.x = v_uv.x - pp; if(ua.x<0.5){ o=B(v_uv); return; } } } else { if(v_uv.y<0.5){ ua.y = v_uv.y + pp; if(ua.y>0.5){ o=B(v_uv); return; } } else { ua.y = v_uv.y - pp; if(ua.y<0.5){ o=B(v_uv); return; } } } o = A(ua); }' });
  tr({ id: 'squeeze', name: 'Squeeze', cat: 'Slide', params: [DIR4],
    frag: 'vec2 back(float q, float r){ return u_dir<0.5? vec2(q,r) : u_dir<1.5? vec2(1.0-q,r) : u_dir<2.5? vec2(r,1.0-q) : vec2(r,q); } void main(){ float q = u_dir<0.5? v_uv.x : u_dir<1.5? 1.0-v_uv.x : u_dir<2.5? 1.0-v_uv.y : v_uv.y; float r = u_dir<1.5? v_uv.y : v_uv.x; float pp = smoothstep(0.0,1.0,u_p); if(q < 1.0-pp) o = A(back(q/max(1.0-pp,1e-4), r)); else o = B(back((q-(1.0-pp))/max(pp,1e-4), r)); }' });
  tr({ id: 'star', name: 'Star Wipe', cat: 'Shape', params: [R('points', 'Points', 3, 12, 1, 5), R('rot', 'Rotation', 0, 360, 1, 0, '°'), F],
    frag: 'void main(){ vec2 q = toP(v_uv); float a = atan(q.y,q.x) + radians(u_rot) + PI*0.5; float k = pow(0.5 + 0.5*cos(a*u_points), 3.0); float rr = length(q)/mix(0.4, 1.0, k); float mx = length(vec2(aspect(),1.0))*0.5/0.4; o = mix(A(v_uv), B(v_uv), wipe(rr, u_p, u_feather, mx)); }' });
  tr({ id: 'swirl', name: 'Swirl', cat: 'Distort', params: [R('strength', 'Strength', -20, 20, 0.1, 8)],
    frag: 'void main(){ vec2 q = toP(v_uv); float r = length(q); float ang = sin(u_p*PI)*u_strength*max(0.0, 1.0-r*1.2); vec2 uv = toUV(rot2(q, ang)); uv = 1.0-abs(1.0-mod(uv,2.0)); o = mix(A(uv), B(uv), smoothstep(0.3, 0.7, u_p)); }' });
  tr({ id: 'wave', name: 'Wave', cat: 'Distort', params: [R('amp', 'Amplitude', 0, 0.2, 0.001, 0.05), R('freq', 'Frequency', 1, 40, 0.5, 10)],
    frag: 'void main(){ float k = sin(u_p*PI); vec2 uv = v_uv + vec2(sin(v_uv.y*u_freq + u_p*12.0)*u_amp*k, 0.0); o = mix(A(uv), B(uv), smoothstep(0.25, 0.75, u_p)); }' });
  tr({ id: 'whip', name: 'Whip Pan', cat: 'Slide', params: [DIR4, R('blur', 'Motion Blur', 0, 1, 0.01, 0.7)],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); vec2 d = dirv(u_dir); float bl = sin(u_p*PI)*u_blur*0.15; vec4 acc = vec4(0.0); for(int i=0;i<20;i++){ float k = (float(i)/19.0-0.5)*bl; vec2 uv = v_uv + d*k; vec2 ua = uv - d*pp, ub = uv - d*(pp-1.0); acc += inside(ub) ? B(ub) : A(ua); } o = acc/20.0; }' });
  tr({ id: 'zoomin', name: 'Zoom In', cat: 'Zoom', params: [],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); vec2 ub = (v_uv-0.5)/max(pp,1e-3)+0.5; vec4 a = A(v_uv); o = inside(ub) ? mix(a, B(ub), smoothstep(0.0, 0.3, pp)) : a; }' });
  tr({ id: 'zoomout', name: 'Zoom Out', cat: 'Zoom', params: [],
    frag: 'void main(){ float pp = smoothstep(0.0,1.0,u_p); vec2 ua = (v_uv-0.5)/max(1.0-pp,1e-3)+0.5; vec4 b = B(v_uv); o = inside(ua) ? mix(b, A(ua), 1.0-smoothstep(0.7, 1.0, pp)) : b; }' });

  TL.sort(function (a, b) { var x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
  var trById = {}; TL.forEach(function (d) { trById[d.id] = d; });
  g.BananaTransitions = { list: TL, byId: trById, HEADER: TR_HEADER, defaults: function (id) { var d = trById[id], p = {}; if (d) d.params.forEach(function (q) { p[q.key] = q.def; }); return p; } };

  /* ===================== Renderer ===================== */
  var VS_FULL = '#version 300 es\nin vec2 a; out vec2 v_uv; void main(){ v_uv=a; gl_Position=vec4(a*2.0-1.0,0.0,1.0); }';
  var VS_XF = '#version 300 es\nin vec2 a; out vec2 v_uv; uniform mat3 u_m; void main(){ v_uv=a; vec3 p=u_m*vec3(a,1.0); gl_Position=vec4(p.xy,0.0,1.0); }';
  var FS_COPY = '#version 300 es\nprecision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform float u_opacity; void main(){ vec4 c=texture(u_tex,v_uv); o=vec4(c.rgb,c.a*u_opacity); }';
  var FS_YUV = '#version 300 es\nprecision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_y; uniform sampler2D u_u; uniform sampler2D u_v; uniform int u_nv12; uniform mat3 u_cm; uniform vec3 u_off; void main(){ vec2 uv=vec2(v_uv.x,1.0-v_uv.y); float Y=texture(u_y,uv).r; vec2 C = u_nv12==1 ? texture(u_u,uv).rg : vec2(texture(u_u,uv).r, texture(u_v,uv).r); vec3 c=u_cm*(vec3(Y,C)-u_off); o=vec4(clamp(c,0.0,1.0),1.0); }';
  var FS_MIX = '#version 300 es\nprecision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform sampler2D u_tex2; uniform float u_mix; void main(){ o=mix(texture(u_tex2,v_uv),texture(u_tex,v_uv),u_mix); }';

  function m3mul(a, b) {
    var o = new Float32Array(9);
    for (var c = 0; c < 3; c++) for (var r = 0; r < 3; r++) {
      var s = 0; for (var k = 0; k < 3; k++) s += a[k * 3 + r] * b[c * 3 + k];
      o[c * 3 + r] = s;
    }
    return o;
  }
  function m3T(x, y) { return [1, 0, 0, 0, 1, 0, x, y, 1]; }
  function m3S(x, y) { return [x, 0, 0, 0, y, 0, 0, 0, 1]; }
  function m3R(a) { var c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; }
  function chain() { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = m3mul(m, arguments[i]); return m; }

  function BananaRenderer(canvas) {
    var gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2.0 is not available in this browser.');
    this.gl = gl; this.canvas = canvas;
    this.progs = new Map(); this.texCache = new WeakMap();
    this.fxScale = 1; this.ref = { w: canvas.width, h: canvas.height };
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;
    this.pCopy = this.program(VS_FULL, FS_COPY);
    this.pXf = this.program(VS_XF, FS_COPY);
    this.pMix = this.program(VS_FULL, FS_MIX);
    this.pYuv = this.program(VS_XF, FS_YUV);
    this.targets = {};
    this.errors = {};
    this.resize(canvas.width, canvas.height);
  }
  var RP = BananaRenderer.prototype;

  RP.program = function (vs, fs) {
    var key = vs + '\u0000' + fs;
    if (this.progs.has(key)) return this.progs.get(key);
    var gl = this.gl;
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { var e = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(e); }
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var prog = { p: p, loc: {} };
    prog.u = function (name) { if (!(name in prog.loc)) prog.loc[name] = gl.getUniformLocation(p, name); return prog.loc[name]; };
    this.progs.set(key, prog);
    return prog;
  };

  RP.fxProgram = function (def, passIdx) {
    var decl = def.params.filter(function (q) { return q.type !== 'media'; }).map(function (q) { return (q.type === 'color' ? 'uniform vec3 u_' : 'uniform float u_') + q.key + ';'; }).join('\n');
    var pass = (def.passes || [{}])[passIdx] || {};
    var fs = HEADER + decl + '\n' + (pass.frag || def.frag);
    return this.program(VS_FULL, fs);
  };

  RP.target = function (name, w, h) {
    var gl = this.gl, t = this.targets[name];
    if (t && t.w === w && t.h === h) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    t = this.targets[name] = { tex: tex, fb: fb, w: w, h: h };
    return t;
  };

  RP.resize = function (w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.w = w; this.h = h;
  };
  RP.setReference = function (w, h) { this.ref = { w: w, h: h }; };

  RP.upload = function (src, isStatic, key) {
    var gl = this.gl, ck = key || src, rec = this.texCache.get(ck);
    if (!rec) { rec = { ver: -1 }; this.texCache.set(ck, rec); }
    if (!rec.tex) {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      rec.tex = tex; rec.ver = -1;
    }
    gl.bindTexture(gl.TEXTURE_2D, rec.tex);
    var ver = src.__bvVer || 0;
    if (!isStatic || rec.ver !== ver) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); } catch (e) { /* frame not ready */ }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      rec.ver = ver;
    }
    return rec.tex;
  };

  /** planar YUV upload (I420 / NV12 copied from a WebCodecs VideoFrame) — converted to RGB in a shader */
  RP.uploadYUV = function (d, key) {
    var gl = this.gl, rec = this.texCache.get(key);
    if (!rec) { rec = { ver: -1 }; this.texCache.set(key, rec); }
    if (!rec.yuv) {
      rec.yuv = [0, 1, 2].map(function () { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; });
    }
    var w = d.w, h = d.h, cw = Math.ceil(w / 2), ch = Math.ceil(h / 2), L = d.layout, nv = d.format === 'NV12';
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    var planes = nv ? [[0, w, h, gl.R8, gl.RED, 1], [1, cw, ch, gl.RG8, gl.RG, 2]] : [[0, w, h, gl.R8, gl.RED, 1], [1, cw, ch, gl.R8, gl.RED, 1], [2, cw, ch, gl.R8, gl.RED, 1]];
    for (var i = 0; i < planes.length; i++) {
      var pl = planes[i]; gl.bindTexture(gl.TEXTURE_2D, rec.yuv[pl[0]]);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, L[pl[0]].stride / pl[5]);
      gl.texImage2D(gl.TEXTURE_2D, 0, pl[3], pl[1], pl[2], 0, pl[4], gl.UNSIGNED_BYTE, d.buf, L[pl[0]].offset);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    var cs = d.colorSpace || {}, full = !!cs.fullRange, m709 = cs.matrix !== 'smpte170m' && cs.matrix !== 'bt470bg' && !(cs.matrix == null && h < 700);
    var ky = full ? 1 : 255 / 219, kc = full ? 1 : 255 / 224;
    var rcr = m709 ? 1.5748 : 1.402, gcb = m709 ? 0.1873 : 0.344136, gcr = m709 ? 0.4681 : 0.714136, bcb = m709 ? 1.8556 : 1.772;
    rec.cm = new Float32Array([ky, ky, ky, 0, -gcb * kc, bcb * kc, rcr * kc, -gcr * kc, 0]);
    rec.off = full ? [0, 0.5, 0.5] : [16 / 255, 128 / 255, 128 / 255]; rec.nv = nv;
    return rec;
  };
  RP.draw = function () { this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); };

  /* ---- Output colour matrix: canvas RGB → I420 (8-bit, limited/TV range) on the GPU ----
   * kr/kb = luma coefficients (BT.709: 0.2126 / 0.0722, BT.601: 0.299 / 0.114). Y = 16 + 219·Y', Cb/Cr = 128 + 224·C.
   * The three planes are packed into one RGBA8 texture (4 samples per texel) and read back in a single readPixels:
   * Y rows of `sy` bytes, then U and V with stride sy/2 (two chroma rows per texel row). Chroma = average of each 2×2 block. */
  var FS_PACK = '#version 300 es\nprecision highp float; precision highp int; out vec4 o; uniform sampler2D u_tex; uniform ivec2 u_size; uniform int u_sy; uniform vec2 u_k;' +
    ' vec3 px(int x, int y){ x=clamp(x,0,u_size.x-1); y=clamp(y,0,u_size.y-1); return texelFetch(u_tex, ivec2(x, u_size.y-1-y), 0).rgb; }' +
    ' float lumaK(vec3 c){ return u_k.x*c.r+(1.0-u_k.x-u_k.y)*c.g+u_k.y*c.b; }' +
    ' void main(){ ivec2 f=ivec2(gl_FragCoord.xy); int W=u_size.x, H=u_size.y, hs=u_sy/2, cw=W/2, chh=H/2, cr=(chh+1)/2; vec4 r=vec4(0.0);' +
    '  for(int k=0;k<4;k++){ int bx=f.x*4+k; float v;' +
    '   if(f.y<H){ v = bx<W ? 16.0+219.0*lumaK(px(bx,f.y)) : 16.0; }' +
    '   else { int ry=f.y-H; bool isV=ry>=cr; if(isV) ry-=cr; int ur=ry*2+(bx>=hs?1:0), uc=bx>=hs?bx-hs:bx;' +
    '    if(uc>=cw||ur>=chh) v=128.0; else { vec3 c=(px(2*uc,2*ur)+px(2*uc+1,2*ur)+px(2*uc,2*ur+1)+px(2*uc+1,2*ur+1))*0.25; float y=lumaK(c);' +
    '     v = isV ? 128.0+224.0*(c.r-y)/(2.0*(1.0-u_k.x)) : 128.0+224.0*(c.b-y)/(2.0*(1.0-u_k.y)); } }' +
    '   r[k]=clamp(v,0.0,255.0)/255.0; }' +
    '  o=r; }';
  RP.toI420 = function (kr, kb) {
    var gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    if ((W & 1) || (H & 1)) throw new Error('I420 needs even frame sizes');
    var src = this.target('yuvsrc', W, H);
    this.drawFinal(src.fb, W, H, this.lastBlend); // the finished frame, drawn exactly as on screen (a canvas copy isn't allowed: no alpha)
    gl.activeTexture(gl.TEXTURE0);
    var sy = Math.ceil(W / 4) * 4, tw = sy / 4, cr = Math.ceil(H / 4), th = H + 2 * cr;
    var dst = this.target('yuvpack', tw, th);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, tw, th); gl.disable(gl.BLEND);
    var p = this.pPack || (this.pPack = this.program(VS_FULL, FS_PACK));
    gl.bindVertexArray(this.vao); gl.useProgram(p.p);
    gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(p.u('u_tex'), 0);
    gl.uniform2i(p.u('u_size'), W, H); gl.uniform1i(p.u('u_sy'), sy); gl.uniform2f(p.u('u_k'), kr, kb);
    this.draw();
    var n = tw * th * 4; if (!this.packBuf || this.packBuf.length !== n) this.packBuf = new Uint8Array(n);
    gl.readPixels(0, 0, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, this.packBuf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    return { buf: this.packBuf, w: W, h: H, layout: [{ offset: 0, stride: sy }, { offset: sy * H, stride: sy / 2 }, { offset: sy * H + sy * cr, stride: sy / 2 }] };
  };

  RP.beginFrame = function (bg) {
    var gl = this.gl, acc = this.target('accum', this.w, this.h);
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
    gl.viewport(0, 0, acc.w, acc.h);
    var c = hexToRgb(bg || '#000000');
    gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
  };

  /** Draw one layer: source → fit → FX → transform → accum */
  RP.drawLayer = function (src, srcW, srcH, fxList, tf, time, isStatic, key, target) {
    var gl = this.gl;
    var W = this.w, H = this.h;
    var fw = Math.max(2, Math.round(W * this.fxScale)), fh = Math.max(2, Math.round(H * this.fxScale));
    var ping = this.target('ping', fw, fh), pong = this.target('pong', fw, fh);
    var yuv = src && src.__yuv ? this.uploadYUV(src, key) : null;
    var tex = yuv ? null : this.upload(src, isStatic, key);
    // 1) fit (letterbox, keep aspect)
    gl.bindFramebuffer(gl.FRAMEBUFFER, ping.fb);
    gl.viewport(0, 0, fw, fh);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    var sa = (srcW || W) / (srcH || H), fa = W / H, rw, rh;
    if (sa > fa) { rw = 1; rh = fa / sa; } else { rh = 1; rw = sa / fa; }
    var fitM = new Float32Array([2 * rw, 0, 0, 0, 2 * rh, 0, -rw, -rh, 1]);
    if (yuv) {
      var py = this.pYuv; gl.useProgram(py.p);
      gl.uniformMatrix3fv(py.u('u_m'), false, fitM); gl.uniformMatrix3fv(py.u('u_cm'), false, yuv.cm); gl.uniform3fv(py.u('u_off'), yuv.off); gl.uniform1i(py.u('u_nv12'), yuv.nv ? 1 : 0);
      for (var ti = 0; ti < 3; ti++) { gl.activeTexture(gl.TEXTURE0 + ti); gl.bindTexture(gl.TEXTURE_2D, yuv.yuv[ti]); }
      gl.uniform1i(py.u('u_y'), 0); gl.uniform1i(py.u('u_u'), 1); gl.uniform1i(py.u('u_v'), 2);
      this.draw(); gl.activeTexture(gl.TEXTURE0);
    } else {
      gl.useProgram(this.pXf.p);
      gl.uniformMatrix3fv(this.pXf.u('u_m'), false, fitM);
      gl.uniform1f(this.pXf.u('u_opacity'), 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.pXf.u('u_tex'), 0);
      this.draw();
    }
    // 2) FX chain
    var cur = ping, other = pong;
    var pxScale = fw / (this.ref.w || W);
    for (var i = 0; i < fxList.length; i++) {
      var e = fxList[i], def = e.def, passes = def.passes || [{}];
      for (var pi = 0; pi < passes.length; pi++) {
        var prog;
        try { prog = this.fxProgram(def, pi); }
        catch (err) { if (!this.errors[def.id]) { this.errors[def.id] = 1; console.error('BananaV FX shader error (' + def.name + '):', err.message); } continue; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, other.fb);
        gl.viewport(0, 0, fw, fh);
        gl.useProgram(prog.p);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cur.tex);
        gl.uniform1i(prog.u('u_tex'), 0);
        gl.uniform2f(prog.u('u_res'), fw, fh);
        gl.uniform1f(prog.u('u_time'), time || 0);
        gl.uniform1f(prog.u('u_px'), pxScale);
        if (passes[pi].dir) gl.uniform2f(prog.u('u_dir'), passes[pi].dir[0], passes[pi].dir[1]);
        // def.usesMap: a second picture (e.map = {el, w, h, st, key}) on texture unit 1 as u_map
        if (def.usesMap) {
          var mp = e.map && e.map.el ? e.map : null, mt = null;
          gl.activeTexture(gl.TEXTURE1);
          if (mp) mt = this.upload(mp.el, mp.st, mp.key); else gl.bindTexture(gl.TEXTURE_2D, cur.tex);
          gl.uniform1i(prog.u('u_map'), 1); gl.uniform1f(prog.u('u_hasMap'), mt ? 1 : 0);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cur.tex);
        }
        // def.mip: the effect reads pre-averaged copies of its input (textureLod) — e.g. S_ZebrafyColor's Gaussian Source Blur
        var useMip = typeof def.mip === 'function' ? def.mip(e.values, fh) : !!def.mip;
        if (useMip) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
        for (var k = 0; k < def.params.length; k++) {
          var q = def.params[k]; if (q.type === 'media') continue; var v = e.values[q.key]; if (v == null) v = q.def; var loc = prog.u('u_' + q.key);
          if (loc == null) continue;
          if (q.type === 'color') { var rgb = hexToRgb(v); gl.uniform3f(loc, rgb[0], rgb[1], rgb[2]); }
          else gl.uniform1f(loc, +v || 0);
        }
        this.draw();
        if (useMip) { gl.bindTexture(gl.TEXTURE_2D, cur.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); }
        var t = cur; cur = other; other = t;
      }
    }
    // 3) composite with transform
    var acc = this.target(target || 'accum', W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
    gl.viewport(0, 0, W, H);
    if (target) gl.disable(gl.BLEND);
    else { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    var sx = W / (this.ref.w || W), sy = H / (this.ref.h || H);
    var z = tf.zoom == null ? 1 : tf.zoom;
    var m = chain(m3T(-1, -1), m3S(2 / W, 2 / H), m3T(W / 2 + (tf.x || 0) * sx, H / 2 - (tf.y || 0) * sy),
      m3R(-(tf.rotate || 0) * Math.PI / 180), m3S(z, z), m3T(-W / 2, -H / 2), m3S(W, H));
    gl.useProgram(this.pXf.p);
    gl.uniformMatrix3fv(this.pXf.u('u_m'), false, m);
    gl.uniform1f(this.pXf.u('u_opacity'), Math.max(0, Math.min(1, tf.opacity == null ? 1 : tf.opacity)));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cur.tex);
    gl.uniform1i(this.pXf.u('u_tex'), 0);
    this.draw();
    gl.disable(gl.BLEND);
  };

  RP.clearTarget = function (name) {
    var gl = this.gl, t = this.target(name, this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  };
  RP.trProgram = function (def) {
    var decl = def.params.filter(function (q) { return q.type !== 'media'; }).map(function (q) { return (q.type === 'color' ? 'uniform vec3 u_' : 'uniform float u_') + q.key + ';'; }).join('\n');
    return this.program(VS_FULL, TR_HEADER + decl + '\n' + def.frag);
  };
  /** blend layerA (outgoing) and layerB (incoming) through a transition onto the frame */
  RP.drawTransition = function (def, values, p, time) {
    var gl = this.gl, W = this.w, H = this.h, la = this.target('layerA', W, H), lb = this.target('layerB', W, H), acc = this.target('accum', W, H), prog;
    try { prog = this.trProgram(def); } catch (err) { if (!this.errors['tr_' + def.id]) { this.errors['tr_' + def.id] = 1; console.error('BananaV transition shader error (' + def.name + '):', err.message); } prog = null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb); gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (!prog) { gl.useProgram(this.pCopy.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p < 0.5 ? la.tex : lb.tex); gl.uniform1i(this.pCopy.u('u_tex'), 0); gl.uniform1f(this.pCopy.u('u_opacity'), 1); this.draw(); gl.disable(gl.BLEND); return; }
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, la.tex); gl.uniform1i(prog.u('u_a'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lb.tex); gl.uniform1i(prog.u('u_b'), 1);
    gl.uniform1f(prog.u('u_p'), Math.max(0, Math.min(1, p))); gl.uniform2f(prog.u('u_res'), W, H); gl.uniform1f(prog.u('u_time'), time || 0); gl.uniform1f(prog.u('u_px'), W / (this.ref.w || W));
    for (var k = 0; k < def.params.length; k++) {
      var q = def.params[k], v = values[q.key], loc = prog.u('u_' + q.key); if (loc == null) continue;
      if (q.type === 'color') { var rgb = hexToRgb(v); gl.uniform3f(loc, rgb[0], rgb[1], rgb[2]); } else gl.uniform1f(loc, +v || 0);
    }
    this.draw(); gl.activeTexture(gl.TEXTURE0); gl.disable(gl.BLEND);
  };
  RP.selfTestTransitions = function () { var bad = []; for (var i = 0; i < TL.length; i++) { try { this.trProgram(TL[i]); } catch (e) { bad.push(TL[i].name + ': ' + e.message); } } return bad; };
  /** keep a copy of the current accumulated frame (for Smooth frame blending) */
  RP.storeHistory = function () {
    var gl = this.gl, acc = this.target('accum', this.w, this.h), hist = this.target('hist', this.w, this.h);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, acc.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, hist.fb);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  RP.endFrame = function (blendHistory) {
    this.lastBlend = !!blendHistory;
    this.drawFinal(null, this.canvas.width, this.canvas.height, blendHistory);
  };
  /** the finished frame (accum, optionally blended with the motion-blur history) into fb (null = the canvas) */
  RP.drawFinal = function (fb, vw, vh, blendHistory) {
    var gl = this.gl, acc = this.target('accum', this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, vw, vh);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);
    if (blendHistory && this.targets.hist) {
      gl.useProgram(this.pMix.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, acc.tex); gl.uniform1i(this.pMix.u('u_tex'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.targets.hist.tex); gl.uniform1i(this.pMix.u('u_tex2'), 1);
      gl.uniform1f(this.pMix.u('u_mix'), 0.5);
      this.draw();
      gl.activeTexture(gl.TEXTURE0);
    } else {
      gl.useProgram(this.pCopy.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, acc.tex);
      gl.uniform1i(this.pCopy.u('u_tex'), 0);
      gl.uniform1f(this.pCopy.u('u_opacity'), 1);
      this.draw();
    }
  };

  /** compile every effect once — returns list of failures */
  RP.selfTest = function () {
    var bad = [];
    for (var i = 0; i < L.length; i++) {
      var passes = L[i].passes || [{}];
      for (var p = 0; p < passes.length; p++) {
        try { this.fxProgram(L[i], p); } catch (e) { bad.push(L[i].name + ': ' + e.message); }
      }
    }
    return bad;
  };

  g.BananaRenderer = BananaRenderer;
})(window);
