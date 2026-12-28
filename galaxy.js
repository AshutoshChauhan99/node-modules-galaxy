'use strict';
const REEL = new URLSearchParams(location.search).has('reel');
const LOOP = 20; // seconds
const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const { files, mine, packages } = window.GALAXY;

/* ---------- lay the packages out as a two-armed spiral ---------- */
let seed = 7;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.28318 * rnd());
const HOME = [1.42, 0.16, 0.62]; // my own code, alone outside the galaxy

const verts = []; // x y z  rnd size kind
const places = [];
let seen = 0;
packages.forEach(([name, js, ts, other], i) => {
  const n = js + ts + other;
  const u = (seen + n * 0.5) / files; seen += n;
  const r = 0.05 + 0.95 * Math.pow(u, 0.8);
  const arm = (i % 2) * Math.PI;
  const a = arm + 3.9 * Math.log(r + 0.12) + gauss() * 0.16;
  const thick = 0.02 + 0.075 * Math.exp(-r * 5);
  const c = [Math.cos(a) * r, gauss() * thick * 0.5, Math.sin(a) * r];
  places.push({ name, n, p: c });
  const tight = 0.006 + 0.0011 * Math.sqrt(n);
  for (let k = 0; k < n; k++) {
    const kind = k < js ? 0 : k < js + ts ? 1 : 2;
    let x, y, z;
    if (rnd() < 0.3) { // the package itself: a compact cluster
      const s = tight * (0.4 + rnd());
      x = c[0] + gauss() * s; y = c[1] + gauss() * s * 0.7; z = c[2] + gauss() * s;
    } else { // the rest is sheared along the arm
      const rr = Math.max(0.004, r + gauss() * (0.035 + 0.07 * r));
      const aa = arm + 3.9 * Math.log(rr + 0.12) + gauss() * (0.24 + 0.1 / (r + 0.2));
      x = Math.cos(aa) * rr; z = Math.sin(aa) * rr; y = gauss() * thick * (rnd() < 0.1 ? 2.4 : 0.8);
    }
    verts.push(x, y, z, rnd(), Math.pow(rnd(), 7), kind);
  }
});
const nPack = verts.length / 6;
for (let k = 0; k < mine; k++) {
  const s = 0.0075;
  verts.push(HOME[0] + gauss() * s, HOME[1] + gauss() * s, HOME[2] + gauss() * s, rnd(), Math.pow(rnd(), 5), 3);
}
const nAll = verts.length / 6;
const dust = [];
for (const { p, n } of places) dust.push(p[0], p[1], p[2], rnd(), Math.sqrt(n / 900), 4);

/* ---------- WebGL ---------- */
const canvas = $('c');
const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: REEL, powerPreference: 'high-performance' });
if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
  document.body.textContent = 'This page needs WebGL2 with float buffers.';
  throw new Error('WebGL2 unavailable');
}

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a'); gl.bindAttribLocation(p, 1, 'b');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}

const stars = program(`
in vec3 a; in vec3 b;
uniform mat4 vp; uniform float rot, collapse, expand, H, gain, time, mineGain, expo;
out vec4 col; out float soft;
void main(){
  vec3 p=a; float kind=b.z, bright=1.0;
  if(kind!=3.0){
    float r=length(p.xz), ang=atan(p.z,p.x)+rot, y=p.y;
    float k=clamp(collapse*1.75-r*0.62-b.x*0.13,0.0,1.0); k*=k;
    r*=1.0-k; y*=1.0-k; ang+=k*k*8.0;
    if(collapse>0.0) bright*=smoothstep(0.02,0.13,r+(1.0-k)*0.13)*(1.0+2.5*k);
    if(expand<1.0){
      float e=clamp(expand*(1.25+0.6*b.x),0.0,1.0);
      float x=(1.0-exp(-5.5*e))/(1.0-exp(-5.5));
      r*=x; ang-=(1.0-x)*2.6; y=mix((b.x-0.5)*0.9*x*(1.0-e),y,smoothstep(0.1,1.0,e));
      bright*=1.0+2.2*exp(-7.0*expand);
      bright*=step(0.0001,expand);
    }
    p=vec3(cos(ang)*r,y,sin(ang)*r);
  }
  gl_Position=vp*vec4(p,1.0);
  float w=max(gl_Position.w,0.001);
  vec3 c = kind<0.5?vec3(1.0,0.50,0.10): kind<1.5?vec3(0.12,0.38,1.0): kind<2.5?vec3(0.62,0.16,0.20): vec3(0.42,1.0,0.62);
  if(kind>3.5){
    c=mix(vec3(1.0,0.46,0.16),vec3(0.10,0.28,1.0),smoothstep(0.08,0.62,length(a.xz)));
    float s=0.16*b.y+0.05;
    gl_PointSize=min(s*H/w,H*0.4);
    col=vec4(c*0.019*bright*gain*expo*smoothstep(0.12,0.6,w),1.0); soft=1.0; return;
  }
  c=mix(c,vec3(1.0,0.95,0.88),0.03+0.45*b.y);
  float s=(0.0015+0.0062*b.y)*H/w;
  if(kind==3.0){ s=max(s*0.42,H*0.0021); bright*=mineGain; }
  // near stars go out of focus instead of turning into big squares
  float blur=smoothstep(0.30,0.04,w)*H*0.013; if(kind==3.0) blur=0.0;
  float d=max(s+blur,1.6);
  float energy=(s*s)/(d*d);
  float tw=0.82+0.18*sin(time*(2.0+5.0*b.x)*1.2566+b.x*90.0);
  gl_PointSize=d*2.0;
  col=vec4(c*bright*gain*tw*min(energy,1.0)*(0.62+3.0*b.y)*(kind==3.0?0.55:expo)*smoothstep(0.015,0.05,w),1.0);
  soft=blur>1.0?0.5:0.0;
}`, `
in vec4 col; in float soft; out vec4 o;
void main(){
  float d=length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard;
  float f = soft>0.75 ? pow(1.0-d,2.0) : soft>0.25 ? (1.0-smoothstep(0.75,1.0,d))*0.8 : exp(-d*d*4.5)*(1.0-d*d);
  o=vec4(col.rgb*f,0.0);
}`);

const QUAD = 'out vec2 uv; void main(){ vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=q; gl_Position=vec4(q*2.0-1.0,0.0,1.0);} ';

// Light rays are bent step by step around the mass, so the far side of the disk arches over the top.
const hole = program(QUAD, `
in vec2 uv; out vec4 o;
uniform vec3 eye, X, Y, Z; uniform float tanF, aspect, rs, time, glow;
float h(vec3 p){ p=fract(p*0.3183+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.0-2.0*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec2 s=(uv*2.0-1.0)*vec2(tanF*aspect,tanF);
  vec3 v=normalize(X*s.x+Y*s.y-Z), p=eye/rs;
  float b=dot(p,v), c=dot(p,p)-196.0, D=b*b-c;
  if(D<0.0){ o=vec4(0); return; }
  if(c>0.0) p+=v*max(0.0,-b-sqrt(D));
  vec3 L=cross(p,v); float h2=dot(L,L);
  vec3 acc=vec3(0); float T=1.0;
  bool fell=false;
  for(int i=0;i<220;i++){
    float r2=dot(p,p), r=sqrt(r2);
    if(r<1.0){ fell=true; break; }
    if(r>14.2 && dot(p,v)>0.0) break;
    float dt=clamp(r*0.07,0.03,0.5);
    vec3 q=p; v+=-1.5*h2*p/(r2*r2*r)*dt; p+=v*dt;
    if(q.y*p.y<0.0){
      vec3 m=mix(q,p,q.y/(q.y-p.y)); float R=length(m.xz);
      if(R>2.4 && R<9.5){
        float a=atan(m.z,m.x)-time*10.0/pow(R,1.5);
        vec3 nq=vec3(cos(a)*2.2,sin(a)*2.2,R*2.6);
        float t=n(nq)*0.55+n(nq*vec3(2,2,2.7)+9.0)*0.3+n(nq*vec3(4,4,6)+3.0)*0.15;
        float edge=smoothstep(2.4,3.0,R)*(1.0-smoothstep(4.2,9.5,R));
        float dens=edge*smoothstep(0.18,0.78,t);
        float heat=pow(3.0/R,1.7);
        vec3 tang=normalize(vec3(-m.z,0,m.x));
        float dop=pow(1.0/(1.0+0.42*dot(tang,normalize(v))),3.0);
        vec3 col=mix(vec3(1.0,0.27,0.06),vec3(1.0,0.80,0.52),clamp(heat*1.1,0.0,1.0));
        acc+=T*col*dens*heat*dop*3.6; T*=1.0-dens*0.72;
      }
    }
  }
  float a=fell?1.0:1.0-T;
  o=vec4(acc*glow,a*min(1.0,glow*2.0));
}`);

const down = program(QUAD, `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px;
void main(){ vec3 c=texture(t,uv).rgb*4.0; for(int x=-1;x<=1;x+=2) for(int y=-1;y<=1;y+=2){ c+=texture(t,uv+px*vec2(x,y)).rgb*2.0; }
 c+=texture(t,uv+px*vec2(2,0)).rgb+texture(t,uv-px*vec2(2,0)).rgb+texture(t,uv+px*vec2(0,2)).rgb+texture(t,uv-px*vec2(0,2)).rgb;
 o=vec4(min(c/16.0,vec3(60.0)),1); }`);
const up = program(QUAD, `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px;
void main(){ vec3 c=vec3(0); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c+=texture(t,uv+px*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.0,1); }`);
const post = program(QUAD, `in vec2 uv; out vec4 o; uniform sampler2D t,bl; uniform float flash,time,aspect,shade; uniform vec2 at;
void main(){
  vec3 c=texture(t,uv).rgb+texture(bl,uv).rgb*0.16;
  vec2 d=(uv-at)*vec2(aspect,1.0); float r=length(d);
  c+=flash*(vec3(1.0,0.82,0.6)*exp(-r*r*14.0)*3.0+vec3(1.0,0.62,0.35)*0.25*exp(-r*3.0)+vec3(0.6,0.75,1.0)*exp(-abs(d.y)*160.0)*exp(-abs(d.x)*3.5)*2.0);
  c*=mix(1.0,1.0-0.72*smoothstep(0.52,0.92,uv.y),shade);
  c*=1.0-0.38*dot(uv-0.5,uv-0.5)*2.0;
  c=c*(2.51*c+0.03)/(c*(2.43*c+0.59)+0.14);
  c=pow(clamp(c,0.0,1.0),vec3(1.0/2.2));
  float g=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.0,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(c+(g-0.5)*0.018,1);
}`);

const vao = (data) => {
  const v = gl.createVertexArray(); gl.bindVertexArray(v);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
  return v;
};
const starVao = vao(verts), dustVao = vao(dust), empty = gl.createVertexArray();

let W = 0, H = 0, scene, mips = [];
function target(w, h) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fbo, w, h };
}
function resize() {
  const st = $('stage');
  if (REEL) {
    const s = Math.min(innerWidth / 1080, innerHeight / 1920), w = 1080 * s, h = 1920 * s;
    Object.assign(st.style, { inset: 'auto', width: w + 'px', height: h + 'px', left: (innerWidth - w) / 2 + 'px', top: (innerHeight - h) / 2 + 'px' });
    st.style.setProperty('--u', s + 'px');
  }
  const dpr = REEL ? Math.max(1, devicePixelRatio) : Math.min(devicePixelRatio, 1.75);
  const w = Math.round(st.clientWidth * dpr), h = Math.round(st.clientHeight * dpr);
  if (w === W && h === H) return;
  W = canvas.width = w; H = canvas.height = h;
  for (const m of scene ? [scene, ...mips] : []) { gl.deleteTexture(m.tex); gl.deleteFramebuffer(m.fbo); }
  scene = target(W, H); mips = [];
  for (let i = 1; i <= 7; i++) mips.push(target(Math.max(2, W >> i), Math.max(2, H >> i)));
}

/* ---------- camera ---------- */
const TAN = Math.tan((50 * Math.PI) / 360);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
function view({ tx, ty, tz, dist, az, el, roll }) {
  const Z = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  const eye = [tx + Z[0] * dist, ty + Z[1] * dist, tz + Z[2] * dist];
  let X = norm(cross([0, 1, 0], Z)), Y = cross(Z, X);
  const c = Math.cos(roll), s = Math.sin(roll);
  [X, Y] = [X.map((x, i) => x * c + Y[i] * s), Y.map((y, i) => y * c - X[i] * s)];
  const fx = 1 / (TAN * (W / H)), fy = 1 / TAN, n = 0.004, f = 40, A = (f + n) / (n - f), B = (2 * f * n) / (n - f);
  const tr = [-dot(X, eye), -dot(Y, eye), -dot(Z, eye)];
  const vp = [];
  for (let i = 0; i < 3; i++) vp.push(X[i] * fx, Y[i] * fy, Z[i] * A, -Z[i]);
  vp.push(tr[0] * fx, tr[1] * fy, tr[2] * A + B, -tr[2]);
  // a real camera stops down as it flies into the bright core
  const expo = 0.95 * Math.pow(clamp(Math.hypot(...eye) / 2.4, 0.12, 1), 1.15);
  return { eye, X, Y, Z, vp, expo };
}
const project = (v, p) => {
  const q = [0, 1, 2, 3].map((i) => v.vp[i] * p[0] + v.vp[4 + i] * p[1] + v.vp[8 + i] * p[2] + v.vp[12 + i]);
  return { x: (q[0] / q[3]) * 0.5 + 0.5, y: 0.5 - (q[1] / q[3]) * 0.5, w: q[3] };
};
const spin = (p, r) => { const c = Math.cos(r), s = Math.sin(r); return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c]; };

/* ---------- what happens when: 11s delete, 16s install ---------- */
function events(t) {
  const grown = smooth(11.2, 12.7, t), gone = clamp((t - 13.6) / 0.3), empty = t >= 13.6 && t < 16;
  return {
    collapse: t >= 16 ? 0 : clamp((t - 11) / 2.1),
    expand: t >= 16 ? clamp((t - 16) / 3.4) : 1,
    rs: 0.066 * grown * (1 - gone * gone * gone), holeOn: t > 11.2 && t < 13.9,
    gain: empty ? 0 : 1,
    flash: (t > 2 && t < 4 ? 0.22 * Math.exp(-(t - 2) * 5) : 0) + (t > 13.72 && t < 15 ? 0.6 * Math.exp(-Math.abs(t - 13.88) * 11) : 0) + (t >= 16 ? 1.0 * Math.exp(-(t - 16) * 3.8) : 0),
  };
}

function draw(frames, fx, time, shade) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo); gl.viewport(0, 0, W, H);
  gl.clearColor(0.0012, 0.0014, 0.0026, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(stars.p);
  for (const { v, rot, fx: f } of frames) {
    gl.uniformMatrix4fv(stars.u.vp, false, v.vp);
    for (const [k, x] of Object.entries({ rot, collapse: f.collapse, expand: f.expand, H, time, mineGain: f.mineGain ?? 1, expo: v.expo })) gl.uniform1f(stars.u[k], x);
    if (f.gain) {
      gl.uniform1f(stars.u.gain, f.gain / frames.length);
      gl.bindVertexArray(dustVao); gl.drawArrays(gl.POINTS, 0, places.length);
      gl.bindVertexArray(starVao); gl.drawArrays(gl.POINTS, 0, nPack);
    }
    gl.uniform1f(stars.u.gain, 1 / frames.length);
    gl.bindVertexArray(starVao); gl.drawArrays(gl.POINTS, nPack, nAll - nPack);
  }
  gl.bindVertexArray(empty);
  const v = frames[frames.length - 1].v;
  if (fx.holeOn && fx.rs > 0.0005) {
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(hole.p);
    for (const k of ['X', 'Y', 'Z', 'eye']) gl.uniform3fv(hole.u[k], v[k]);
    for (const [k, x] of Object.entries({ tanF: TAN, aspect: W / H, rs: fx.rs, time, glow: smooth(0, 0.03, fx.rs) })) gl.uniform1f(hole.u[k], x);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.disable(gl.BLEND);
  const pass = (prog, src, dst) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo); gl.viewport(0, 0, dst.w, dst.h); gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(prog.u.t, 0);
    gl.uniform2f(prog.u.px, 1 / src.w, 1 / src.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  mips.forEach((m, i) => pass(down, i ? mips[i - 1] : scene, m));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = mips.length - 1; i > 0; i--) pass(up, mips[i], mips[i - 1]);
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(post.p);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mips[0].tex); gl.uniform1i(post.u.bl, 1);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.tex); gl.uniform1i(post.u.t, 0);
  const o = project(v, [0, 0, 0]);
  gl.uniform2f(post.u.at, o.x, 1 - o.y);
  for (const [k, x] of Object.entries({ flash: fx.flash, time, aspect: W / H, shade })) gl.uniform1f(post.u[k], x);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/* ---------- labels ---------- */
const labels = places.slice(0, 70).map((pl) => {
  const el = document.createElement('div'); el.className = 'lab mono';
  const b = document.createElement('b'), n = document.createElement('span');
  b.textContent = pl.name; n.textContent = pl.n.toLocaleString('en-US'); b.append(n);
  el.append(document.createElement('i'), b); $('labels').append(el);
  return { ...pl, el, b };
});
function placeLabels(v, rot, alpha, box) {
  const w = canvas.clientWidth, h = canvas.clientHeight, taken = [];
  for (const l of labels) {
    const q = project(v, spin(l.p, rot));
    const x = q.x * w, y = q.y * h, width = l.b.offsetWidth + l.b.offsetLeft;
    let a = q.w > 0.06 ? alpha * (1 - smooth(box.far * 0.6, box.far, q.w)) * smooth(0.06, 0.14, q.w) : 0;
    // fade at the edges so nothing pops in or out
    a *= smooth(box.x0, box.x0 + 0.06, q.x) * (1 - smooth(box.x1 - 0.06, box.x1, q.x + width / w)) * smooth(box.y0, box.y0 + 0.04, q.y) * (1 - smooth(box.y1 - 0.04, box.y1, q.y));
    if (a > 0.02) for (const b of taken) if (x < b.x + b.width && b.x < x + width) a *= smooth(h * 0.034, h * 0.046, Math.abs(b.y - y));
    if (a > 0.02) taken.push({ x, y, width });
    l.el.style.opacity = a; l.el.style.transform = `translate(${x}px,${y}px)`;
  }
}

/* ---------- the reel ---------- */
const TAU = Math.PI * 2;
const KEYS = [
  // t   target            dist   az    el    roll
  [0,    0, 0.16, 0,       2.60,  0.00, 0.62, -0.62],
  [1.9,  0, 0.15, 0,       2.35,  0.22, 0.58, -0.58],
  [2.7,  0, 0.10, 0,       1.65,  0.42, 0.44, -0.46],
  [4.2,  0.05, 0, 0.05,    0.80,  0.85, 0.30, -0.30],
  [6.2,  0.22, 0, 0.10,    0.52,  1.55, 0.24, -0.16],
  [7.2,  0.85, 0.15, 0.36, 3.10,  2.10, 0.50, -0.20],
  [8.1,  1.28, 0.18, 0.55, 2.80,  2.22, 0.46, -0.16],
  [9.2,  ...HOME,          0.32, 2.60, 0.24, -0.05],
  [10.2, ...HOME,          0.25, 3.05, 0.18, 0.00],
  [11.0, 0, -0.05, 0,      2.45,  3.55, 0.42, -0.22],
  [12.5, 0, 0.05, 0,       1.75,  4.05, 0.13, -0.24],
  [13.5, 0, 0.04, 0,       1.45,  4.35, 0.09, -0.20],
  [13.95, 0, 0.04, 0,      1.38,  4.46, 0.09, -0.18],
  [14.5, ...HOME,          0.75,  4.62, 0.16, -0.10],
  [15.2, ...HOME,          0.80,  4.80, 0.20, -0.15],
  [15.9, 0, 0, 0,          1.70,  4.95, 0.34, -0.35],
  [17.0, 0, 0.16, 0,       2.85,  5.40, 0.58, -0.58],
  [20,   0, 0.16, 0,       2.60,  TAU,  0.62, -0.62],
];
KEYS.forEach((k) => (k[4] = Math.log(k[4])));
const wrap = (k, dt, da) => k.map((x, i) => (i === 0 ? x + dt : i === 5 ? x + da : x));
const PATH = [wrap(KEYS[KEYS.length - 2], -LOOP, -TAU), ...KEYS, wrap(KEYS[1], LOOP, TAU)];
function camera(t) {
  let i = 1; while (i < PATH.length - 3 && PATH[i + 1][0] <= t) i++;
  const [a, b, c, d] = [PATH[i - 1], PATH[i], PATH[i + 1], PATH[i + 2]];
  const h = c[0] - b[0], u = clamp((t - b[0]) / h);
  const v = b.map((_, k) => {
    // monotone tangents: no overshoot when the dive stops
    const s0 = (b[k] - a[k]) / (b[0] - a[0]), s1 = (c[k] - b[k]) / h, s2 = (d[k] - c[k]) / (d[0] - c[0]);
    const m = (p, q, hp, hq) => (p * q <= 0 ? 0 : (3 * (hp + hq)) / ((2 * hq + hp) / p + (hq + 2 * hp) / q));
    const m0 = m(s0, s1, b[0] - a[0], h), m1 = m(s1, s2, h, d[0] - c[0]);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * h * m1;
  });
  const cam = { tx: v[1], ty: v[2], tz: v[3], dist: Math.exp(v[4]), az: v[5], el: v[6], roll: v[7] };
  // hits shake the camera, the hole makes it tremble
  const hit = (t0, amp, k) => (t > t0 ? amp * Math.exp(-(t - t0) * k) : 0);
  const sh = hit(2, 0.02, 7) + hit(8.2, 0.006, 7) + hit(16, 0.05, 4) + 0.006 * smooth(11.3, 13.4, t) * (t < 13.7 ? 1 : 0);
  cam.tx += Math.sin(t * 61) * sh; cam.ty += Math.sin(t * 73 + 1) * sh; cam.roll += Math.sin(t * 47) * sh * 0.5;
  return cam;
}
const reelRot = (t) => 0.075 * (t < 13.6 ? t : t - LOOP); // hidden jump while the sky is empty

const show = (id, t, a, b, out = 0.14) => {
  const el = $(id), first = a === 0, i = first ? 1 : clamp((t - a) / 0.22);
  el.style.opacity = t < a || t >= b ? 0 : Math.min(first ? 1 : clamp((t - a) / 0.09), clamp((b - t) / out));
  const pop = 1 - Math.pow(1 - i, 3);
  el.style.transform = `translateY(calc(${(1 - pop) * 46}*var(--u))) scale(${mix(1.06, 1, pop)})`;
  el.style.transformOrigin = '0 50%';
};
const typed = (s, t, a, d) => s.slice(0, Math.floor(clamp((t - a) / d) * s.length + 1e-6));

function reel(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  resize();
  const SUB = 24, shutter = 0.55 / 30, frames = [];
  for (let i = 0; i < SUB; i++) {
    const s = t - shutter * (1 - (i + 1) / SUB);
    const st = t >= 16 ? Math.max(16, s) : Math.max(0, s);
    const f = events(st);
    f.mineGain = mix(1, 2, smooth(6.6, 7.2, st) * (1 - smooth(8.3, 8.9, st))) * (1 - smooth(11.8, 12.4, st) * (1 - smooth(14.05, 14.3, st)));
    frames.push({ v: view(camera(st)), rot: reelRot(st), fx: f });
  }
  const last = frames[SUB - 1];
  const shade = 1 - smooth(11.1, 11.5, t) * (1 - smooth(13.9, 14.1, t));
  draw(frames, last.fx, t, shade);
  placeLabels(last.v, last.rot, smooth(4.3, 4.6, t) * (1 - smooth(6.3, 6.55, t)), { x0: 0.02, x1: 0.98, y0: 0.33, y1: 0.82, far: 1.6 });

  show('h1', t, 0, 1.98, 0.05);
  show('h2', t, 2, 4.1);
  show('h3', t, 4.2, 6.6);
  show('h4', t, 6.75, 8.1);
  show('h5', t, 8.2, 10.15);
  show('h6', t, 14.15, 15.08);
  show('h7', t, 16.7, 20.01, 0.01);
  $('cnt').textContent = Math.round(files * (1 - Math.pow(1 - clamp((t - 4.2) / 1.3), 3))).toLocaleString('en-US');

  const dot = project(last.v, HOME), ring = 1 - Math.pow(1 - clamp((t - 7.15) / 0.35), 3);
  $('ring').style.opacity = ring * (1 - smooth(8.5, 8.85, t));
  $('ring').style.transform = `translate(${dot.x * canvas.clientWidth}px,${dot.y * canvas.clientHeight}px) translate(-50%,-50%) scale(${mix(3, 1, ring) * clamp(2.6 / dot.w, 1, 3)})`;

  const term = $('term'), del = t >= 10.2 && t < 11.35, ins = t >= 15.1 && t < 16.5;
  const [on, off] = del ? [10.2, 11.35] : [15.1, 16.5];
  term.style.opacity = del || ins ? Math.min(clamp((t - on) / 0.1), clamp((off - t) / 0.2)) : 0;
  const cmd = del ? typed($('rm').textContent, t, 10.3, 0.55) : typed($('in').textContent, t, 15.2, 0.45);
  const cursor = (del && t < 11) || (ins && t < 15.95) ? '<span class="cur"></span>' : '';
  term.innerHTML = `<span class="gr">$</span> ${cmd}${cursor}${ins && t >= 16.02 ? `\n<span class="am">added ${packages.length} packages</span>` : ins ? '\n ' : ''}`;
}

/* ---------- start ---------- */
$('pk').textContent = packages.length.toLocaleString('en-US');
$('minet').textContent = `${mine} files. That’s ${((100 * mine) / (files + mine)).toFixed(1)}% of the project.`;

if (REEL) {
  document.body.classList.add('reel');
  window.seek = (t) => { reel(t); gl.finish(); };
  if (!new URLSearchParams(location.search).has('still')) {
    const t0 = performance.now();
    (function tick() { reel((performance.now() - t0) / 1000); requestAnimationFrame(tick); })();
  }
} else {
  $('stats').textContent = `${files.toLocaleString('en-US')} files in ${packages.length} packages. Every star is one of them. Drag to look around, scroll to fly.`;
  for (const p of places) $('names').append(new Option(p.name));
  const fit = () => (innerWidth < innerHeight ? 2.7 : 2.0);
  const cam = { tx: 0, ty: 0, tz: 0, dist: 4, az: 0, el: 0.6, roll: -0.35 };
  const goal = { ...cam, dist: fit() };
  let follow = null, clock = 20, end = 20, rot = 0, idle = 0;

  const pts = new Map(); let pinch = 0;
  const zoom = (k) => { goal.dist = clamp(goal.dist * k, 0.06, 6); if (goal.dist > 1.6) { follow = null; Object.assign(goal, { tx: 0, ty: 0, tz: 0 }); } };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) { goal.az -= (e.clientX - p[0]) * 0.005; goal.el = clamp(goal.el + (e.clientY - p[1]) * 0.005, -1.45, 1.45); idle = 0; }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; }
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { pts.delete(e.pointerId); pinch = 0; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -80, 80) * 0.002)); }, { passive: false });

  const home = () => { follow = null; Object.assign(goal, { tx: 0, ty: 0, tz: 0, dist: fit() }); };
  const installed = (yes) => { $('rm').disabled = $('q').disabled = !yes; $('in').disabled = yes; };
  $('rm').onclick = () => { home(); goal.dist = fit() * 0.85; goal.el = 0.14; clock = 11; end = 15; installed(false); };
  $('in').onclick = () => { home(); goal.el = 0.6; clock = 16; end = 20; installed(true); };
  $('me').onclick = () => { follow = null; Object.assign(goal, { tx: HOME[0], ty: HOME[1], tz: HOME[2], dist: 0.14 }); };
  $('q').onchange = () => { const p = places.find((x) => x.name === $('q').value.trim()); if (p) { follow = p; goal.dist = 0.28; } };

  let prev = performance.now();
  (function tick(now) {
    const dt = clamp((now - prev) / 1000, 0, 0.1); prev = now; idle += dt;
    resize();
    clock = Math.min(end, clock + dt); rot += dt * 0.03;
    if (!pts.size && idle > 2) goal.az += dt * 0.03;
    if (follow) [goal.tx, goal.ty, goal.tz] = spin(follow.p, rot);
    const k = 1 - Math.exp(-dt * 4);
    for (const n in cam) cam[n] = n === 'dist' ? cam[n] * Math.pow(goal[n] / cam[n], k) : mix(cam[n], goal[n], k);
    const v = view(cam), fx = events(clock);
    draw([{ v, rot, fx }], fx, now / 1000, 0);
    placeLabels(v, rot, clock >= 19 ? 1 : 0, { x0: 0, x1: 1, y0: 0.2, y1: 0.9, far: 2.2 });
    requestAnimationFrame(tick);
  })(prev);
}
