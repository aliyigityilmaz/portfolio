/* ═══════════════════════════════════════════════════════════
   TINY ISLE — a pocket open world in raw WebGL2.
   Soft models sculpted in Blender (tools/isle/build_models.py) · painterly soft-toon lighting
   wind-swept instanced grass · camera-following shadow map · shaded water · third-person platforming
═══════════════════════════════════════════════════════════ */
(async () => {
  'use strict';
  const cv = document.getElementById('gl');
  const gl = cv.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) { document.getElementById('nogl').hidden = false; document.getElementById('intro').hidden = true; return; }
  const $ = id => document.getElementById(id);
  const startBtn = $('start');
  startBtn.disabled = true; startBtn.textContent = 'Loading…';
  const COARSE = matchMedia('(pointer: coarse)').matches || innerWidth < 700;

  /* ── tiny math ─────────────────────────────────────── */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  const I4 = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const T4 = (x, y, z) => { const o = I4(); o[12] = x; o[13] = y; o[14] = z; return o; };
  const S4 = (x, y = x, z = x) => { const o = I4(); o[0] = x; o[5] = y; o[10] = z; return o; };
  const RX = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; };
  const RY = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; };
  const RZ = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; };
  const chain = (...m) => m.reduce((a, b) => mul(a, b));
  const ap = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  function persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
  function ortho(l, r, b, t, n, f) { const o = I4(); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); return o; }
  function look(e, c, up) {
    const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  }
  const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  /* seeded randomness and value noise */
  const rng = (s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(20261207);
  const R = (a, b) => a + rng() * (b - a);
  function hash(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };

  /* ── models: sculpted in Blender, shipped as a compact binary ── */
  function parseModels(buf) {
    const dv = new DataView(buf), td = new TextDecoder(), out = {}, v2 = td.decode(new Uint8Array(buf, 0, 4)) === 'ISL2';
    let o = 4; const count = dv.getUint32(o, true); o += 4;
    for (let k = 0; k < count; k++) {
      const len = dv.getUint8(o); o += 1;
      const name = td.decode(new Uint8Array(buf, o, len)); o += len; o = (o + 3) & ~3;
      const f = new Float32Array(buf.slice(o, o + 36)); o += 36;
      const nv = dv.getUint32(o, true), ni = dv.getUint32(o + 4, true); o += 8;
      const P = new Int16Array(buf, o, nv * 3); o += nv * 6; o = (o + 3) & ~3;
      const Nn = new Int8Array(buf, o, nv * 4); o += nv * 4;
      const C = new Uint8Array(buf, o, nv * 4); o += nv * 4;
      const isz = dv.getUint8(o); o += 4;
      const idx = isz === 2 ? new Uint16Array(buf.slice(o, o + ni * 2)) : new Uint32Array(buf.slice(o, o + ni * 4)); o += ni * isz; o = (o + 3) & ~3;
      let UV = null; if (v2) { UV = new Int16Array(buf, o, nv * 2); o += nv * 4; o = (o + 3) & ~3; }
      const v = new Float32Array(nv * 13);
      for (let i = 0; i < nv; i++) {
        const q = i * 13;
        for (let a = 0; a < 3; a++) { v[q + a] = f[3 + a] + (P[i * 3 + a] + 32768) * f[6 + a]; v[q + 3 + a] = Nn[i * 4 + a] / 127; }
        for (let a = 0; a < 4; a++) v[q + 6 + a] = C[i * 4 + a] / 255;
        v[q + 10] = UV ? UV[i * 2] / 1024 : 0; v[q + 11] = UV ? UV[i * 2 + 1] / 1024 : 0; v[q + 12] = Nn[i * 4 + 3] - 1;
      }
      out[name] = { pivot: [f[0], f[1], f[2]], v, idx, nv };
    }
    return out;
  }
  /* skinned characters: interleaved pos3 nor3 rgba joints4 weights4, plus baked skinning matrices per frame */
  function parseSkinned(buf) {
    const dv = new DataView(buf), td = new TextDecoder(), out = {}, pad = () => { o = (o + 3) & ~3; };
    let o = 4; const count = dv.getUint32(o, true); o += 4;
    for (let k = 0; k < count; k++) {
      const len = dv.getUint8(o); o += 1; const name = td.decode(new Uint8Array(buf, o, len)); o += len; pad();
      const nv = dv.getUint32(o, true), ni = dv.getUint32(o + 4, true), nj = dv.getUint32(o + 8, true), na = dv.getUint32(o + 12, true); o += 16;
      const P = new Float32Array(buf.slice(o, o + nv * 12)); o += nv * 12;
      const Nn = new Int8Array(buf, o, nv * 4); o += nv * 4;
      const C = new Uint8Array(buf, o, nv * 4); o += nv * 4;
      const J = new Uint8Array(buf, o, nv * 4); o += nv * 4;
      const W = new Uint8Array(buf, o, nv * 4); o += nv * 4;
      const isz = dv.getUint8(o); o += 4;
      const idx = isz === 2 ? new Uint16Array(buf.slice(o, o + ni * 2)) : new Uint32Array(buf.slice(o, o + ni * 4)); o += ni * isz; pad();
      const anims = {};
      for (let a = 0; a < na; a++) {
        const l2 = dv.getUint8(o); o += 1; const an = td.decode(new Uint8Array(buf, o, l2)); o += l2; pad();
        const nf = dv.getUint32(o, true), T = dv.getFloat32(o + 4, true); o += 8;
        const raw = new Int16Array(buf.slice(o, o + nf * nj * 24)), data = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i++) data[i] = raw[i] / 4096;
        anims[an] = { nf, T, data }; o += nf * nj * 24; pad();
      }
      const v = new Float32Array(nv * 18); let top = 0;
      for (let i = 0; i < nv; i++) {
        const q = i * 18;
        for (let a = 0; a < 3; a++) { v[q + a] = P[i * 3 + a]; v[q + 3 + a] = Nn[i * 4 + a] / 127; }
        for (let a = 0; a < 4; a++) { v[q + 6 + a] = C[i * 4 + a] / 255; v[q + 10 + a] = J[i * 4 + a]; v[q + 14 + a] = W[i * 4 + a] / 255; }
        v[q + 9] = 0; top = Math.max(top, P[i * 3 + 1]);
      }
      out[name] = { v, idx, nj, anims, top };
    }
    return out;
  }
  let MD, GAME, TEXIMG, CHR;
  try {
    const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); });
    const [a, b, c, d, img] = await Promise.all([get('isle.bin'), get('nature.bin'), get('level.bin'), get('chars.bin'), new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = 'nature.webp'; })]);
    GAME = Object.assign(parseModels(a), parseModels(c)); MD = Object.assign({}, GAME, parseModels(b)); CHR = parseSkinned(d); TEXIMG = img;
  } catch (e) { startBtn.textContent = 'Could not load the island'; console.error(e); return; }

  /* mesh builder: interleaved pos3 nor3 rgba uv2 layer (alpha = wind sway, layer -1 = untextured) */
  const VS = 13;
  class MB {
    constructor() { this.v = []; this.i = []; }
    vert(p, n, c, s = 0) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], s, 0, 0, -1); return this.v.length / VS - 1; }
    add(md, m = null, tint = null, sway = 1) {
      const base = this.v.length / VS, v = md.v;
      for (let k = 0; k < md.nv; k++) {
        const o = k * VS; let p = [v[o], v[o + 1], v[o + 2]], n = [v[o + 3], v[o + 4], v[o + 5]];
        if (m) { p = ap(m, p); n = norm([m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]]); }
        const c = tint ? [v[o + 6] * tint[0], v[o + 7] * tint[1], v[o + 8] * tint[2]] : [v[o + 6], v[o + 7], v[o + 8]];
        this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], v[o + 9] * sway, v[o + 10], v[o + 11], v[o + 12]);
      }
      for (let k = 0; k < md.idx.length; k++) this.i.push(base + md.idx[k]);
      return this;
    }
  }

  /* ── GL plumbing ───────────────────────────────────── */
  function upload(vData, iData, inst = null) {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    const verts = vData instanceof Float32Array ? vData : new Float32Array(vData);
    const n = verts.length / VS, idx = n > 65535 ? new Uint32Array(iData) : new Uint16Array(iData);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 2, 40], [4, 1, 48]].forEach(([l, c, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 52, o); });
    if (inst) {
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      [[5, 0], [6, 16]].forEach(([l, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(l, 1); });
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: idx.length, type: n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  }
  const uploadMB = b => upload(b.v, b.i);
  function uploadSkin(ch) {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, ch.v, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 4, 40], [4, 4, 56]].forEach(([l, c, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 72, o); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ch.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: ch.idx.length, type: ch.idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  }
  /* animation player: samples baked clips and cross-fades between them */
  function pose(ch, clip, t, loop, out) {
    const a = ch.anims[clip], f = (loop ? ((t / a.T) % 1 + 1) % 1 : Math.min(t / a.T, 1)) * (a.nf - 1);
    const i0 = Math.floor(f), i1 = Math.min(i0 + 1, a.nf - 1), w = f - i0, n = ch.nj * 12, d = a.data, o0 = i0 * n, o1 = i1 * n;
    for (let k = 0; k < n; k++) out[k] = d[o0 + k] + (d[o1 + k] - d[o0 + k]) * w;
  }
  class Anim {
    constructor(ch, clip) { this.ch = ch; this.mesh = ch.mesh; this.clip = clip; this.t = Math.random() * 3; this.loop = true; this.speed = 1; this.pc = null; this.fade = 0; this.fadeT = 0;
      this.out = new Float32Array(ch.nj * 12); this.tmp = new Float32Array(ch.nj * 12); }
    play(clip, loop = true, fade = 0.15) {
      if (clip === this.clip) return;
      this.pc = this.clip; this.pt = this.t; this.pl = this.loop; this.clip = clip; this.t = 0; this.loop = loop; this.fade = this.fadeT = fade;
    }
    update(dt) { this.t += dt * this.speed; this.pt += dt * this.speed; this.fadeT = Math.max(0, this.fadeT - dt); }
    get done() { return !this.loop && this.t >= this.ch.anims[this.clip].T; }
    bones() {
      pose(this.ch, this.clip, this.t, this.loop, this.out);
      if (this.fadeT > 0 && this.pc) {
        pose(this.ch, this.pc, this.pt, this.pl, this.tmp); const w = this.fadeT / this.fade, o = this.out, p = this.tmp;
        for (let k = 0; k < o.length; k++) o[k] += (p[k] - o[k]) * w;
      }
      return this.out;
    }
  }
  const uploadMD = md => upload(md.v, md.idx);
  const M = {}; for (const k in GAME) M[k] = uploadMD(GAME[k]);
  for (const k in CHR) CHR[k].mesh = uploadSkin(CHR[k]);
  /* the kit's painted textures, one layer each */
  const texArr = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, texArr);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TEXIMG.width, TEXIMG.width, TEXIMG.height / TEXIMG.width, 0, gl.RGBA, gl.UNSIGNED_BYTE, TEXIMG);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.activeTexture(gl.TEXTURE0);
  function program(vs, fs, defs = '') {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => {
      const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\n' + defs + 'precision highp float;\nprecision highp sampler2DShadow;\nprecision mediump sampler2DArray;\n' + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  const COMMON_FS = `
    uniform sampler2DShadow uShadow;
    float shadowAt(vec4 lp) {
      vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
      if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
      vec2 t = 1.0 / vec2(textureSize(uShadow, 0));
      float s = 0.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uShadow, vec3(p.xy + vec2(x, y) * t * 1.5, p.z - 0.0008));
      float e = max(abs(p.x - 0.5), abs(p.y - 0.5));
      return mix(s / 9.0, 1.0, smoothstep(0.42, 0.5, e));
    }
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    uniform vec3 uFog, uSun; uniform float uFogD;
    vec3 aerial(vec3 c, vec3 w, vec3 cam) {
      float d = length(w - cam);
      float f = (1.0 - exp(-d * d * uFogD)) * mix(1.0, 0.6, clamp(w.y / 45.0, 0.0, 1.0));
      vec3 dir = normalize(w - cam);
      vec3 fc = uFog + vec3(0.16, 0.1, 0.0) * pow(max(dot(dir, uSun), 0.0), 6.0);
      return mix(c, fc, clamp(f, 0.0, 1.0));
    }`;
  /* soft-toon lighting: a wide, gentle terminator, cool blue shade, warm sun and a sunny rim.
     Leaves are alpha-cut texture cards that glow when the sun is behind them. INST draws the nature kit instanced. */
  const XFORM = `
    layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol;
    #ifdef SKIN
    layout(location=3) in vec4 aJ; layout(location=4) in vec4 aW; uniform vec3 uB[128];
    mat4 bone(float j) { int i = int(j + 0.5) * 4; return mat4(vec4(uB[i], 0.0), vec4(uB[i + 1], 0.0), vec4(uB[i + 2], 0.0), vec4(uB[i + 3], 1.0)); }
    #else
    layout(location=3) in vec2 aUV; layout(location=4) in float aLayer;
    #endif
    #ifdef INST
    layout(location=5) in vec4 aI0; layout(location=6) in vec4 aI1;
    uniform float uKitFar; uniform vec3 uEye;
    #endif
    uniform mat4 uM;
    vec3 tint; float sc; vec2 gUV; float gLayer;
    vec4 place(out vec3 nrm) {
    #ifdef SKIN
      mat4 k = bone(aJ.x) * aW.x + bone(aJ.y) * aW.y + bone(aJ.z) * aW.z + bone(aJ.w) * aW.w;
      nrm = mat3(uM) * mat3(k) * aNor; tint = vec3(1.0); sc = 0.0; gUV = vec2(0.0); gLayer = -1.0;
      return uM * (k * vec4(aPos, 1.0));
    #elif defined(INST)
      float c = cos(aI0.w), s = sin(aI0.w), fade = 1.0 - smoothstep(uKitFar * 0.72, uKitFar, distance(aI0.xz, uEye.xz)); vec3 p = aPos * aI1.x * fade;
      nrm = vec3(c * aNor.x + s * aNor.z, aNor.y, -s * aNor.x + c * aNor.z); tint = aI1.yzw; sc = aI1.x; gUV = aUV; gLayer = aLayer;
      return vec4(c * p.x + s * p.z + aI0.x, p.y + aI0.y, -s * p.x + c * p.z + aI0.z, 1.0);
    #else
      nrm = mat3(uM) * aNor; tint = vec3(1.0); sc = 1.0; gUV = aUV; gLayer = aLayer;
      return uM * vec4(aPos, 1.0);
    #endif
    }`;
  const LIT_VS = XFORM + `
    uniform mat4 uVP, uLVP; uniform float uTime, uWind;
    out vec3 vN, vW, vTint; out vec4 vC, vL; out vec2 vUV; flat out float vLayer;
    void main() {
      vec3 n; vec4 w = place(n);
      float s = aCol.a * uWind * sc;
      if (s > 0.0) {
        float ph = uTime * 1.6 + w.x * 0.33 + w.z * 0.27, gust = 0.75 + 0.5 * sin(uTime * 0.45 + w.x * 0.03 - w.z * 0.02);
        w.xyz += vec3(sin(ph), 0.35 * sin(ph * 1.3 + 1.7), cos(ph * 0.8 + w.y * 0.6)) * 0.07 * s * gust;
      }
      vN = normalize(n); vC = aCol; vW = w.xyz; vTint = tint; vUV = gUV; vLayer = gLayer;
      vL = uLVP * vec4(w.xyz + vN * 0.05, 1.0);
      gl_Position = uVP * w;
    }`;
  const LIT_FS = COMMON_FS + `
    in vec3 vN, vW, vTint; in vec4 vC, vL; in vec2 vUV; flat in float vLayer;
    uniform sampler2DArray uTex; uniform vec3 uSunCol, uCam, uTint, uFocus; uniform float uEmit, uDetail, uOcc;
    out vec4 o;
    void main() {
      vec3 col = vC.rgb * uTint * (vC.a > 0.01 || vLayer < 0.0 ? vTint : vec3(1.0));
      bool leaf = false;
      if (vLayer >= 0.0) {
        vec4 t = texture(uTex, vec3(vUV, vLayer));
        if (t.a < 0.42) discard;
        col *= t.rgb * 1.22; leaf = vC.a > 0.01;
      }
      if (uOcc > 0.5) {
        /* anything between the camera and the student turns see-through (an ordered screen-door) */
        vec3 tp = uFocus - uCam; float tt = clamp(dot(vW - uCam, tp) / max(dot(tp, tp), 0.01), 0.0, 1.0), dc = distance(vW, uCam);
        float hide = smoothstep(2.2, 1.0, dc);
        if (tt < 0.92) { float r = leaf ? 1.4 + 2.6 * (1.0 - tt) : 0.9 + 1.4 * (1.0 - tt); hide = max(hide, smoothstep(r, r * 0.55, distance(vW, uCam + tp * tt)) * (leaf ? 0.88 : 0.62)); }
        if (hide > 0.0) {
          ivec2 q = ivec2(mod(gl_FragCoord.xy, 4.0));
          const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
          if ((B[q.x + q.y * 4] + 0.5) / 16.0 < hide) discard;
        }
      }
      vec3 n = normalize(vN); if (!gl_FrontFacing && !leaf) n = -n;
      if (uDetail > 0.0) { float d = vn(vW.xz * 0.7) * 0.55 + vn(vW.xz * 2.9) * 0.3 + vn(vW.xz * 9.0) * 0.15; col *= mix(1.0 - uDetail, 1.0 + uDetail, d); }
      vec3 v = normalize(uCam - vW);
      float sh = shadowAt(vL), ndl = dot(n, uSun);
      float lit = smoothstep(-0.12, 0.42, leaf ? ndl * 0.55 + 0.28 : ndl) * sh;
      vec3 shade = mix(vec3(0.46, 0.52, 0.76), vec3(0.62, 0.7, 0.92), n.y * 0.5 + 0.5);
      vec3 c = col * mix(shade, uSunCol * 1.2, lit);
      if (leaf) c += col * vec3(1.0, 0.92, 0.55) * pow(max(dot(-v, uSun), 0.0), 3.0) * 0.7 * (0.3 + 0.7 * sh);
      float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      c += rim * (0.1 + 0.45 * max(dot(-v, uSun), 0.0)) * vec3(1.0, 0.95, 0.8) * (0.35 + 0.65 * sh) * (leaf ? 0.4 : 1.0);
      c = mix(c, col * 1.25, uEmit);
      o = vec4(aerial(c, vW, uCam), 1.0);
    }`;
  const LIT = program(LIT_VS, LIT_FS), LIT_I = program(LIT_VS, LIT_FS, '#define INST\n');
  const DEPTH_VS = XFORM + `
    uniform mat4 uLVP; out vec2 vUV; flat out float vLayer;
    void main() { vec3 n; vec4 w = place(n); vUV = gUV; vLayer = gLayer; gl_Position = uLVP * w; }`;
  const DEPTH_FS = `
    uniform sampler2DArray uTex; in vec2 vUV; flat in float vLayer; out vec4 o;
    void main() { if (vLayer >= 0.0 && texture(uTex, vec3(vUV, vLayer)).a < 0.42) discard; o = vec4(1.0); }`;
  const DEPTH = program(DEPTH_VS, DEPTH_FS), DEPTH_I = program(DEPTH_VS, DEPTH_FS, '#define INST\n');
  const LIT_S = program(LIT_VS, LIT_FS, '#define SKIN\n'), DEPTH_S = program(DEPTH_VS, DEPTH_FS, '#define SKIN\n');
  [LIT, LIT_I, DEPTH, DEPTH_I, LIT_S, DEPTH_S].forEach(pr => { gl.useProgram(pr.p); gl.uniform1i(pr.u.uTex, 2); if (pr.u.uShadow) gl.uniform1i(pr.u.uShadow, 0); if (pr.u.uKitFar) gl.uniform1f(pr.u.uKitFar, 1e5); });
  /* painted sky: gradient, sun glow, drifting clouds, hazy far-off mountains */
  const SKYP = program(`
    out vec2 vP; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; vP = p; gl_Position = vec4(p, 0.9999, 1.0); }`, `
    in vec2 vP; uniform vec3 uF, uR, uU, uSun, uFog; uniform float uTan, uAsp, uTime; out vec4 o;
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    float fb(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
    void main() {
      vec3 d = normalize(uF + vP.x * uR * uTan * uAsp + vP.y * uU * uTan);
      float y = d.y, s = max(dot(d, uSun), 0.0);
      vec3 zen = vec3(0.25, 0.5, 0.9);
      vec3 c = mix(uFog, zen, pow(clamp(y, 0.0, 1.0), 0.48));
      c += vec3(1.0, 0.84, 0.55) * (pow(s, 5.0) * 0.22 + pow(s, 60.0) * 0.45) + vec3(1.0, 0.98, 0.9) * smoothstep(0.9991, 0.9995, s);
      vec2 ring = normalize(d.xz);
      float m1 = 0.028 + 0.075 * pow(fb(ring * 2.2 + 3.0), 2.2), m2 = 0.012 + 0.05 * pow(fb(ring * 3.6 + 11.0), 2.0);
      if (y < m1) c = mix(c, mix(uFog, vec3(0.56, 0.68, 0.86), 0.55), smoothstep(m1, m1 - 0.004, y) * 0.9);
      if (y < m2) c = mix(c, mix(uFog, vec3(0.42, 0.56, 0.74), 0.6 + 0.3 * (m2 - y) / m2), smoothstep(m2, m2 - 0.003, y));
      if (y > 0.0) {
        vec2 cu = mat2(0.8, 0.6, -0.6, 0.8) * (d.xz / (y + 0.15));
        float ci = smoothstep(0.56, 0.82, fb(vec2(cu.x * 0.3, cu.y * 3.5) + vec2(uTime * 0.004, 0.0))) * smoothstep(0.04, 0.35, y);
        c = mix(c, vec3(1.0, 0.99, 0.97), ci * 0.6);
        vec2 uv = d.xz / (y + 0.1) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);
        float cl = smoothstep(0.5, 0.75, fb(uv)) * smoothstep(0.02, 0.22, y);
        vec3 cc = mix(vec3(0.78, 0.83, 0.93), vec3(1.0, 0.99, 0.97), smoothstep(0.45, 0.85, fb(uv * 1.3 + 0.4)));
        cc += vec3(1.0, 0.85, 0.6) * pow(s, 3.0) * 0.35;
        c = mix(c, cc, cl * 0.88);
      }
      if (y < 0.0) c = uFog;
      o = vec4(c, 1.0);
    }`);
  const WATER = program(`
    layout(location=0) in vec3 aPos;
    uniform mat4 uVP, uLVP; uniform float uTime; out vec3 vW, vN; out vec4 vL;
    float wv(vec2 p) { return 0.12 * sin(p.x * 0.33 + uTime * 1.2) + 0.08 * sin(p.y * 0.47 + uTime * 1.6) + 0.05 * sin((p.x + p.y) * 0.9 + uTime * 2.2); }
    void main() {
      vec2 p = aPos.xz; float h = wv(p);
      float dx = wv(p + vec2(0.2, 0.0)) - h, dz = wv(p + vec2(0.0, 0.2)) - h;
      vN = normalize(vec3(-dx, 0.2, -dz)); vW = vec3(p.x, h, p.y); vL = uLVP * vec4(vW, 1.0);
      gl_Position = uVP * vec4(vW, 1.0);
    }`, COMMON_FS + `
    in vec3 vW, vN; in vec4 vL; uniform sampler2D uDepth; uniform vec3 uCam; uniform float uTime, uHalf; out vec4 o;
    void main() {
      vec2 uv = (vW.xz + uHalf) / (2.0 * uHalf);
      float d = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 1.0 : texture(uDepth, uv).r;
      vec3 n = normalize(vN + vec3(vn(vW.xz * 1.3 + uTime * 0.4) - 0.5, 0.0, vn(vW.zx * 1.1 - uTime * 0.3) - 0.5) * 0.25), v = normalize(uCam - vW);
      vec3 col = mix(vec3(0.42, 0.93, 0.82), vec3(0.1, 0.55, 0.72), smoothstep(0.0, 0.5, d));
      col = mix(col, vec3(0.05, 0.3, 0.56), smoothstep(0.5, 1.0, d));
      float sh = shadowAt(vL);
      col *= mix(0.72, 1.0, sh) * (0.8 + 0.3 * max(dot(n, uSun), 0.0));
      float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      col = mix(col, uFog * 1.04, fres * 0.6);
      col += vec3(1.0, 0.94, 0.78) * pow(max(dot(reflect(-uSun, n), v), 0.0), 120.0) * 1.6 * sh;
      float foamN = sin(vW.x * 1.7 + uTime * 1.1) * sin(vW.z * 1.9 - uTime * 0.9);
      float foam = smoothstep(0.07, 0.0, d - 0.02 * foamN) + smoothstep(0.16, 0.12, d) * smoothstep(0.6, 0.9, sin(d * 60.0 - uTime * 2.5)) * 0.5;
      col = mix(col, vec3(1.0), clamp(foam, 0.0, 1.0) * 0.85);
      o = vec4(aerial(col, vW, uCam), mix(0.6, 0.94, smoothstep(0.0, 0.45, d)));
    }`);
  const BEAM = program(`
    layout(location=0) in vec3 aPos; layout(location=2) in vec4 aCol; uniform mat4 uVP, uM; out float vH;
    void main() { vH = aCol.r; gl_Position = uVP * uM * vec4(aPos, 1.0); }`, `
    in float vH; uniform vec3 uColor; uniform float uA; out vec4 o;
    void main() { o = vec4(uColor * (1.0 - vH) * (1.0 - vH) * uA, 1.0); }`);
  /* instanced grass: every blade bends in the wind and leans away from the player */
  const GRASS = program(`
    layout(location=0) in vec2 aB; layout(location=1) in vec4 aI0; layout(location=2) in vec4 aI1; layout(location=3) in vec3 aIC;
    uniform mat4 uVP, uLVP; uniform float uTime, uFar; uniform vec3 uCam, uPlayer;
    out vec3 vC, vW; out vec4 vL; out float vT;
    void main() {
      vec3 base = aI0.xyz; float a = aI0.w, t = aB.y;
      float d = distance(base.xz, uCam.xz);
      float h = aI1.x * (1.0 - smoothstep(uFar * 0.65, uFar, d));
      vec3 side = vec3(cos(a), 0.0, sin(a));
      float g = sin(uTime * 0.9 + base.x * 0.07 - base.z * 0.05);
      float w = sin(uTime * 1.8 + base.x * 0.4 + base.z * 0.25) * 0.5 + sin(uTime * 3.1 + base.x * 1.1 - base.z * 0.8) * 0.2 + g * 0.6;
      vec2 bend = vec2(0.75, 0.42) * (w * 0.32 + 0.12) + vec2(cos(aI1.z), sin(aI1.z)) * 0.18;
      vec2 away = base.xz - uPlayer.xz; float pd = length(away);
      bend += away / max(pd, 0.001) * smoothstep(1.3, 0.25, pd) * step(abs(base.y - uPlayer.y), 1.2) * 1.1;
      float bl = min(length(bend), 1.1); bend = bl > 0.0 ? normalize(bend) * bl : bend;
      vec3 p = base + side * aB.x * aI1.y * (1.0 - t * 0.85)
             + vec3(bend.x * t * t * h, h * t * (1.0 - 0.35 * bl * t), bend.y * t * t * h);
      vT = t; vW = p; vC = aIC;
      vL = uLVP * vec4(p + vec3(0.0, 0.05, 0.0), 1.0);
      gl_Position = uVP * vec4(p, 1.0);
    }`, COMMON_FS + `
    in vec3 vC, vW; in vec4 vL; in float vT; uniform vec3 uCam, uSunCol; out vec4 o;
    void main() {
      float sh = shadowAt(vL);
      vec3 root = vC * 0.84, tip = mix(vC * 1.16, vec3(0.92, 0.95, 0.55), 0.18);
      vec3 col = mix(root, tip, vT);
      vec3 shade = vec3(0.5, 0.58, 0.8);
      vec3 c = col * mix(shade, uSunCol * 1.18, sh * mix(0.75, 1.0, vT));
      vec3 v = normalize(uCam - vW);
      c += vec3(0.75, 0.85, 0.3) * pow(max(dot(-v, uSun), 0.0), 4.0) * vT * 0.35 * sh;
      o = vec4(aerial(c, vW, uCam), 1.0);
    }`);

  /* floating motes of pollen around the camera (mode 0) and falling autumn leaves (mode 1) */
  const MOTES = program(`
    uniform mat4 uVP; uniform vec3 uCam, uCtr; uniform float uTime, uMode, uPx;
    out vec4 vC; out float vRot;
    float h1(float n) { return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }
    void main() {
      float i = float(gl_VertexID); vec3 r = vec3(h1(i), h1(i + 17.31), h1(i + 41.77)); vec3 p; float size;
      if (uMode < 0.5) {
        vec3 box = vec3(34.0, 9.0, 34.0);
        p = r * box + vec3(sin(uTime * 0.31 + i) * 1.4 + uTime * 0.35, sin(uTime * 0.53 + i * 1.3) * 0.7, cos(uTime * 0.27 + i * 0.7) * 1.4 + uTime * 0.12);
        p = mod(p - uCam + box * 0.5, box) - box * 0.5 + uCam; p.y -= 1.5;
        float tw = 0.5 + 0.5 * sin(uTime * (1.5 + r.x * 2.0) + i);
        vC = vec4(vec3(1.0, 0.93, 0.66) * (0.35 + 0.65 * tw), 1.0 - smoothstep(10.0, 16.0, distance(p, uCam))); size = 0.055 + 0.04 * r.y; vRot = 0.0;
      } else {
        float ph = fract(uTime / 11.0 + r.x), sp = 1.0 + r.y;
        p = uCtr + vec3((r.y - 0.5) * 44.0, 10.0 - ph * 10.5, (r.z - 0.5) * 44.0) + vec3(sin(ph * 11.0 * sp + i) * 1.1, 0.0, cos(ph * 8.0 + i) * 1.1);
        vec3 pal[4] = vec3[4](vec3(0.95, 0.55, 0.18), vec3(0.98, 0.76, 0.25), vec3(0.85, 0.32, 0.16), vec3(0.9, 0.62, 0.3));
        vC = vec4(pal[int(r.z * 3.99)], smoothstep(0.0, 0.06, ph) * smoothstep(1.0, 0.85, ph) * (1.0 - smoothstep(36.0, 50.0, distance(p, uCam))));
        size = 0.2; vRot = uTime * (2.0 + r.x * 3.0) + i;
      }
      vec4 c = uVP * vec4(p, 1.0); gl_Position = c;
      gl_PointSize = clamp(size * uPx / max(c.w, 0.1), 1.0, 40.0);
    }`, `
    in vec4 vC; in float vRot; uniform float uMode; out vec4 o;
    void main() {
      vec2 q = gl_PointCoord * 2.0 - 1.0;
      if (uMode < 0.5) { float a = exp(-dot(q, q) * 3.5) * vC.a; o = vec4(vC.rgb * a, 1.0); return; }
      float c = cos(vRot), s = sin(vRot); q = mat2(c, s, -s, c) * q;
      float w = abs(sin(vRot * 0.7)) * 0.7 + 0.3;
      if (q.x * q.x / (w * w) + q.y * q.y * 3.0 > 1.0 || vC.a < 0.05) discard;
      o = vec4(vC.rgb * (0.8 + 0.25 * q.y), 1.0);
    }`);
  /* butterflies: two flapping wings each, built from gl_VertexID */
  const NBF = 14;
  const FLY = program(`
    uniform mat4 uVP; uniform float uTime; uniform vec4 uB[${NBF}];
    out vec2 vQ; flat out vec3 vCol;
    vec3 path(vec4 A, float t) { return A.xyz + vec3(sin(t * 0.43) * 3.0 + sin(t * 1.7) * 0.7, 0.9 + sin(t * 1.1) * 0.5 + sin(t * 4.3) * 0.12, cos(t * 0.37) * 3.0 + cos(t * 1.9) * 0.6); }
    void main() {
      int b = gl_VertexID / 12, k = gl_VertexID % 12, c = k % 6;
      float qx = (c == 1 || c == 2 || c == 4) ? 1.0 : 0.0, qy = (c == 2 || c == 4 || c == 5) ? 1.0 : 0.0, side = k < 6 ? -1.0 : 1.0;
      vec4 A = uB[b]; float t = uTime + float(b) * 7.3;
      vec3 p = path(A, t), v = path(A, t + 0.05) - p;
      float yaw = atan(v.x, v.z), flap = 0.25 + 0.95 * abs(sin(t * 14.0 + float(b)));
      vec3 l = vec3(side * qx * 0.17 * cos(flap), qx * 0.17 * sin(flap), (qy - 0.5) * 0.2);
      float cs = cos(yaw), sn = sin(yaw);
      p += vec3(cs * l.x + sn * l.z, l.y, -sn * l.x + cs * l.z);
      vQ = vec2(qx, qy);
      vec3 pal[4] = vec3[4](vec3(1.0, 0.55, 0.12), vec3(0.35, 0.62, 1.0), vec3(1.0, 0.9, 0.35), vec3(0.98, 0.96, 0.92));
      vCol = pal[int(A.w)];
      gl_Position = uVP * vec4(p, 1.0);
    }`, `
    in vec2 vQ; flat in vec3 vCol; out vec4 o;
    void main() {
      float d = min(length((vQ - vec2(0.48, 0.66)) * vec2(1.0, 1.25)), length((vQ - vec2(0.42, 0.26)) * vec2(1.25, 1.6)));
      if (d > 0.44) discard;
      vec3 c = mix(vCol, vec3(0.12, 0.08, 0.06), smoothstep(0.34, 0.42, d) + smoothstep(0.08, 0.0, vQ.x));
      o = vec4(c, 1.0);
    }`);
  /* post: bloom, god rays toward the sun, a warm grade and a vignette */
  const FSQ = `out vec2 vU; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vU = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const PRE = program(FSQ, `
    in vec2 vU; uniform sampler2D uC, uD; uniform vec2 uSunUV; uniform float uAsp; out vec4 o;
    void main() {
      vec3 c = texture(uC, vU).rgb; float l = dot(c, vec3(0.3, 0.59, 0.11));
      float sky = step(0.99999, texture(uD, vU).r), near = max(0.0, 1.0 - length((vU - uSunUV) * vec2(uAsp, 1.0)) * 0.85);
      o = vec4(c * smoothstep(0.8, 1.06, l), sky * near * near);
    }`);
  const RAYS = program(FSQ, `
    in vec2 vU; uniform sampler2D uQ; uniform vec2 uSunUV; out vec4 o;
    void main() {
      vec2 d = (uSunUV - vU) / 40.0, p = vU + d * fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 437.5); float s = 0.0, w = 1.0;
      for (int i = 0; i < 40; i++) { s += texture(uQ, p).a * w; w *= 0.955; p += d; }
      o = vec4(s / 14.0);
    }`);
  const BLUR = program(FSQ, `
    in vec2 vU; uniform sampler2D uQ; uniform vec2 uDir; out vec4 o;
    void main() {
      vec3 c = texture(uQ, vU).rgb * 0.227;
      c += (texture(uQ, vU + uDir * 1.38).rgb + texture(uQ, vU - uDir * 1.38).rgb) * 0.316;
      c += (texture(uQ, vU + uDir * 3.23).rgb + texture(uQ, vU - uDir * 3.23).rgb) * 0.07;
      o = vec4(c, 1.0);
    }`);
  const COMP = program(FSQ, `
    in vec2 vU; uniform sampler2D uC, uB, uR; uniform float uRay; out vec4 o;
    void main() {
      vec3 c = texture(uC, vU).rgb;
      c += texture(uB, vU).rgb * 0.5;
      c += vec3(1.0, 0.86, 0.6) * min(texture(uR, vU).r, 1.6) * uRay;
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 1.1);
      c *= mix(vec3(0.93, 0.98, 1.07), vec3(1.05, 1.0, 0.92), smoothstep(0.15, 0.85, l));
      c = (c - 0.5) * 1.05 + 0.5;
      vec2 q = vU - 0.5; c *= 1.0 - dot(q, q) * 0.62;
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      o = vec4(c, 1.0);
    }`);
  /* shadow map (follows the camera so nearby shadows stay crisp) */
  const SM = 2048, smTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, smTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const smFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, smFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, smTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const FX = { ok: false, w: 0, h: 0 };
  function setupFX(w, h) {
    if (FX.w === w && FX.h === h) return;
    ['msC', 'msD'].forEach(k => FX[k] && gl.deleteRenderbuffer(FX[k]));
    ['col', 'dep', 'q0', 'q1', 'q2'].forEach(k => FX[k] && gl.deleteTexture(FX[k]));
    ['ms', 'rs', 'f0', 'f1', 'f2'].forEach(k => FX[k] && gl.deleteFramebuffer(FX[k]));
    const tex = (tw, th, fmt, filt) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, tw, th);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    const fb = (att) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); att(); return f; };
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    FX.msC = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, FX.msC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    FX.msD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, FX.msD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    FX.ms = fb(() => { gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, FX.msC); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, FX.msD); });
    let ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    FX.col = tex(w, h, gl.RGBA8, gl.LINEAR); FX.dep = tex(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST);
    FX.rs = fb(() => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, FX.col, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, FX.dep, 0); });
    ok = ok && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    FX.qw = Math.max(1, w >> 2); FX.qh = Math.max(1, h >> 2);
    ['q0', 'q1', 'q2'].forEach((k, i) => { FX[k] = tex(FX.qw, FX.qh, gl.RGBA8, gl.LINEAR); FX['f' + i] = fb(() => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, FX[k], 0)); ok = ok && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    FX.ok = ok; FX.w = w; FX.h = h;
  }

  /* ── the island's shape ────────────────────────────── */
  const HALF = 100, N = 200, CELL = 2 * HALF / N;
  const gauss = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (s * s));
  const SPAWN = [2, 0, 48], TEMPLE = [-32, 6.2, 18], PEAKC = [22, -24], ISLET = [82, 36];
  /* biomes: a golden autumn grove in the east, a deep green wood in the north-west */
  const AUT = [42, 8], FOREST = [-36, -22];
  const aut = (x, z) => smooth(25, 13, Math.hypot(x - AUT[0], z - AUT[1]) + (vnoise(x * 0.09, z * 0.09) - 0.5) * 12);
  const forest = (x, z) => smooth(32, 15, Math.hypot(x - FOREST[0], z - FOREST[1]) + (vnoise(x * 0.08 + 5, z * 0.08) - 0.5) * 14);
  /* the speedway: a smooth, gently rising road along the south-east coast (Sonic would approve) */
  const SPEED = [[8, 45], [24, 46], [38, 40], [46, 28], [46, 14]], SPEEDL = [];
  { let acc = 0; for (let i = 0; i < SPEED.length - 1; i++) { const l = Math.hypot(SPEED[i + 1][0] - SPEED[i][0], SPEED[i + 1][1] - SPEED[i][1]); SPEEDL.push([acc, l]); acc += l; } SPEEDL.total = acc; }
  function speedQ(x, z) {
    let best = 1e9, u = 0;
    for (let i = 0; i < SPEED.length - 1; i++) {
      const [a, b] = [SPEED[i], SPEED[i + 1]], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < best) { best = d; u = (SPEEDL[i][0] + SPEEDL[i][1] * t) / SPEEDL.total; }
    }
    return [best, u];
  }
  const speedAt = u => { let d = u * SPEEDL.total; for (let i = 0; i < SPEEDL.length; i++) { if (d <= SPEEDL[i][1] || i === SPEEDL.length - 1) { const t = clamp(d / SPEEDL[i][1], 0, 1), a = SPEED[i], b = SPEED[i + 1]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), Math.atan2(b[0] - a[0], b[1] - a[1])]; } d -= SPEEDL[i][1]; } };
  function shape(x, z) {
    const r = Math.hypot(x * 1.04, z * 0.96);
    const coast = 64 + (fbm(x * 0.022 + 11, z * 0.022 + 3) - 0.5) * 26;
    const land = (coast - r) / 16;
    let h = land > 0 ? 1.1 + Math.min(land, 1.5) * 1.6 : Math.max(land * 9, -7);
    const inland = smooth(0, 1.3, land);
    h += (fbm(x * 0.04, z * 0.04) - 0.4) * 3.2 * inland;
    h += 15 * gauss(x, z, PEAKC[0], PEAKC[1], 16) * inland + 4 * gauss(x, z, -44, -12, 13) * inland;
    /* Mario-ish tiers: broad, nearly flat shelves with short steep steps between them */
    if (h > 3) { const st = 1.6, q = (h - 3) / st, f = q - Math.floor(q); h = 3 + ((Math.floor(q) + smooth(0.72, 1.0, f)) * st) * 0.8 + (h - 3) * 0.2; }
    const pw = smooth(16, 10, Math.hypot(x - TEMPLE[0], z - TEMPLE[2])); h = lerp(h, TEMPLE[1] - 0.3, pw);
    const sw = smooth(14, 6, Math.hypot(x - SPAWN[0], z - SPAWN[2])); h = lerp(h, 2.3, sw);
    const [sd, su] = speedQ(x, z), road = smooth(7, 3.6, sd); if (road > 0) h = lerp(h, 2.4 + su * 1.6, road);
    return Math.max(h, -7 + 10.8 * gauss(x, z, ISLET[0], ISLET[1], 8.5));
  }
  const HV = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) HV[j * (N + 1) + i] = shape(-HALF + i * CELL, -HALF + j * CELL);
  const hv = (i, j) => HV[clamp(j, 0, N) * (N + 1) + clamp(i, 0, N)];
  /* exact height of the rendered triangle under a point */
  function groundH(x, z) {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -7;
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const h00 = hv(i, j), h10 = hv(i + 1, j), h01 = hv(i, j + 1), h11 = hv(i + 1, j + 1);
    return fx > fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h01 - h00) * fz + (h11 - h01) * fx;
  }
  const slopeY = (x, z) => norm([groundH(x - 0.7, z) - groundH(x + 0.7, z), 1.4, groundH(x, z - 0.7) - groundH(x, z + 0.7)])[1];

  /* water depth texture (how far below sea level the ground is) */
  const DT = 256, depthData = new Uint8Array(DT * DT);
  for (let j = 0; j < DT; j++) for (let i = 0; i < DT; i++) depthData[j * DT + i] = clamp(-groundH(-HALF + (i + 0.5) / DT * 2 * HALF, -HALF + (j + 0.5) / DT * 2 * HALF) / 6.5, 0, 1) * 255;
  const depthTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, DT, DT, 0, gl.RED, gl.UNSIGNED_BYTE, depthData);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  /* ── landmarks (positions first, so paths, grass and trees can keep clear) ── */
  const colliders = [], platforms = [], keepOut = [];
  const keep = (x, z, r) => keepOut.push([x, z, r]);
  const clear = (x, z, r) => keepOut.every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr + r);
  keep(SPAWN[0], SPAWN[2], 7); keep(TEMPLE[0], TEMPLE[2], 9.5);

  let LH = null;
  for (let r = 90; r > 20; r -= 0.5) { const a = 3.55, x = Math.cos(a) * r, z = Math.sin(a) * r; if (groundH(x, z) > 1.6) { LH = [x, groundH(x, z) - 0.2, z]; break; } }
  keep(LH[0], LH[2], 4);
  const lhH = 11;
  const SKYBASE = [-8, 0, -34]; SKYBASE[1] = groundH(SKYBASE[0], SKYBASE[2]);
  const SKY = [-4, SKYBASE[1] + 16.4, -52];
  keep(SKYBASE[0], SKYBASE[2], 4);
  let shoreP = null;
  for (let t = 0; t < 1; t += 0.01) { const x = lerp(40, ISLET[0], t), z = lerp(26, ISLET[1], t); if (groundH(x, z) < 0.6) { shoreP = [x, z]; break; } shoreP = [x, z]; }
  keep(ISLET[0], ISLET[1], 3);
  const SIGN = [SPAWN[0] + 4, 0, SPAWN[2] - 3]; SIGN[1] = groundH(SIGN[0], SIGN[2]);
  const TUR = [SIGN[0] + 1.8, 0, SIGN[2] + 0.5]; TUR[1] = groundH(TUR[0], TUR[2]);
  keep(SIGN[0], SIGN[2], 1.2); keep(TUR[0], TUR[2], 1.6);
  const COTTAGES = [[-12, 40, 0.4], [14, 36, -0.5], [-6, 60, 0.2]].filter(([x, z]) => groundH(x, z) >= 1.6);
  COTTAGES.forEach(([x, z]) => keep(x, z, 3));

  /* dirt paths from the meadow to each landmark (the coin trails follow them) */
  const PATHS = [
    [[SPAWN[0], SPAWN[2] - 4], [TEMPLE[0] + 6, TEMPLE[2] + 6]],
    [[SPAWN[0] + 3, SPAWN[2] - 6], [PEAKC[0] - 6, PEAKC[1] + 14]],
    [[47.5, 25], [shoreP[0], shoreP[1]]],
    [[SPAWN[0] - 4, SPAWN[2] - 2], [LH[0] + 6, LH[2] + 2]]
  ];
  const roadAmt = (x, z) => smooth(4.6, 3.6, speedQ(x, z)[0]);
  function pathAmt(x, z) { return Math.max(pathAmt0(x, z), roadAmt(x, z)); }
  function pathAmt0(x, z) {
    let best = 9;
    for (const [a, b] of PATHS) {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
      const wob = Math.sin(t * 14 + a[0]) * 0.9;
      best = Math.min(best, Math.hypot(x - a[0] - dx * t + wob * dz / Math.hypot(dx, dz), z - a[1] - dz * t - wob * dx / Math.hypot(dx, dz)));
    }
    return smooth(1.15, 0.45, best + (vnoise(x * 0.8, z * 0.8) - 0.5) * 0.7);
  }

  /* ── terrain: smooth-shaded, painterly vertex colours ── */
  const C = {
    g1: hex('#9fd255'), g2: hex('#6cb043'), g3: hex('#3f8a3a'), dry: hex('#c9c860'), gold: hex('#d9b04e'), amber: hex('#c98a3e'), moss: hex('#4f8a36'), high: hex('#7aa65d'),
    sand: hex('#f0dba2'), road: hex('#f1dfb0'), edge: hex('#d9a777'), wet: hex('#cdb985'), rock: hex('#a29b8e'), rock2: hex('#878b98'), snow: hex('#f4f7ff'), dirt: hex('#c8b287')
  };
  function groundCol(x, z, h, ny) {
    if (h < 0.15) return mix3(C.wet, hex('#a89870'), clamp(-h / 5, 0, 1));
    let c = mix3(C.g2, C.g1, smooth(0.38, 0.66, fbm(x * 0.03, z * 0.03)));
    c = mix3(c, C.g3, smooth(0.55, 0.75, fbm(x * 0.08 + 7, z * 0.08)) * 0.55);
    c = mix3(c, C.dry, smooth(0.6, 0.78, fbm(x * 0.05 + 3, z * 0.05 + 9)) * 0.45);
    const au = aut(x, z); if (au > 0) c = mix3(c, mix3(C.gold, C.amber, smooth(0.4, 0.7, fbm(x * 0.09, z * 0.09))), au * 0.85);
    c = mix3(c, C.moss, forest(x, z) * 0.6);
    c = mix3(c, C.high, smooth(11, 21, h));
    c = mix3(c, C.dirt, pathAmt(x, z) * 0.75 * smooth(1.4, 2.0, h));
    { const sd = speedQ(x, z)[0]; if (sd < 4.6) c = mix3(c, sd < 2.6 ? C.road : C.edge, smooth(4.6, 3.8, sd) * (sd < 2.6 ? 1 : 0.8)); }
    c = mix3(c, C.sand, smooth(1.95, 1.4, h));
    c = mix3(c, h > 13 ? C.rock2 : C.rock, smooth(0.8, 0.64, ny));
    return mix3(c, C.snow, smooth(24.5, 28, h) * smooth(0.55, 0.75, ny));
  }
  const world = new MB();
  {
    const ids = new Int32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = -HALF + i * CELL, z = -HALF + j * CELL, h = hv(i, j);
      const n = norm([hv(i - 1, j) - hv(i + 1, j), 2 * CELL, hv(i, j - 1) - hv(i, j + 1)]);
      ids[j * (N + 1) + i] = world.vert([x, h, z], n, groundCol(x, z, h, n[1]));
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = ids[j * (N + 1) + i], b = ids[j * (N + 1) + i + 1], c = ids[(j + 1) * (N + 1) + i], d = ids[(j + 1) * (N + 1) + i + 1];
      world.i.push(a, d, b, a, c, d);
    }
  }
  const TERRAIN = uploadMB(world);
  /* props live in a grid of chunks so each pass only draws what it can see */
  const PC = 8, PCS = 2 * HALF / PC, propChunks = Array.from({ length: PC * PC }, () => new MB());
  const place = (name, x, y, z, s = 1, a = 0, tint = null, sway = 1) =>
    propChunks[clamp(Math.floor((x + HALF) / PCS), 0, PC - 1) + clamp(Math.floor((z + HALF) / PCS), 0, PC - 1) * PC].add(MD[name], chain(T4(x, y, z), RY(a), S4(s)), tint, sway);

  /* temple: a stepped plateau with a ring of pillars. Its shard sits in a cage that opens
     only while all three pressure plates are held down at once: two by crates, one by you. */
  const TX = TEMPLE[0], TZ = TEMPLE[2], TY = TEMPLE[1] + 0.3, TBASE = T4(TX, TY, TZ);
  platforms.push({ x: TX, y: TEMPLE[1] + 0.9, z: TZ, hx: 1.45, hz: 1.45, th: 0.6, fixed: true });
  platforms.push({ x: TX, y: TY, z: TZ, hx: 6.5, hz: 6.5, th: 0.4, fixed: true, step: 0.5 });
  platforms.push({ x: TX, y: TY - 0.4, z: TZ, hx: 7.5, hz: 7.5, th: 0.5, fixed: true, step: 0.5 });
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) / 8 * Math.PI * 2, px = TX + Math.cos(a) * 6, pz = TZ + Math.sin(a) * 6, tall = k % 4 !== 3;
    place(tall ? 'pillar_tall' : 'pillar_broken', px, TY, pz, 1, (k % 4) * Math.PI / 2);
    colliders.push({ x: px, z: pz, r: 0.62, top: TY + (tall ? 3.95 : 1.35) });
    if (tall) platforms.push({ x: px, y: TY + 4.38, z: pz, hx: 0.73, hz: 0.73, th: 0.45, fixed: true });
  }
  const GH = 2.6, gates = [[0, 1.95, 0], [0, -1.95, 0], [1.95, 0, 1], [-1.95, 0, 1]].map(([dx, dz, side]) => {
    const g = { x: TX + dx, y: TY + GH, z: TZ + dz, hx: side ? 0.45 : 1.8, hz: side ? 1.8 : 0.45, th: GH, fixed: true, gate: true, mname: 'gate', sc: [1.8, GH, 1.8], rot: side ? Math.PI / 2 : 0, oy: -GH, by: TY + GH };
    platforms.push(g); return g;
  });
  const plates = [[-3.2, -3.2], [3.2, -3.2], [0, 3.3]].map(([dx, dz]) => ({ x: TX + dx, z: TZ + dz, on: false }));
  const crates = [[-1.6, 3.2], [3.2, 0.4]].map(([dx, dz]) => {
    const c = { x: TX + dx, y: TY + 1.12, z: TZ + dz, hx: 0.56, hz: 0.56, th: 1.12, fixed: true, push: true, mname: 'crate', oy: -0.56, x0: TX + dx, z0: TZ + dz };
    platforms.push(c); return c;
  });
  let solved = false, gateT = 0;
  const TSIGN = [TX + 2.6, 0, TZ + 9.6]; TSIGN[1] = groundH(TSIGN[0], TSIGN[2]);
  place('sign', TSIGN[0], TSIGN[1] - 0.05, TSIGN[2]); colliders.push({ x: TSIGN[0], z: TSIGN[2], r: 0.4, top: TSIGN[1] + 1.7 }); keep(TSIGN[0], TSIGN[2], 1.2);
  const flags = [];
  const addFlag = (x, z, a = 0) => { const y = groundH(x, z); flags.push({ x, y, z, a, on: false }); keep(x, z, 1.4); };
  addFlag(TX - 2.6, TZ + 9.6);

  /* lighthouse on the western shore, door facing inland */
  place('lighthouse', LH[0], LH[1], LH[2], 1, Math.atan2(-LH[0], -LH[2]));
  colliders.push({ x: LH[0], z: LH[2], r: 1.75, top: LH[1] + lhH }, { x: LH[0], z: LH[2], r: 0.95, top: LH[1] + lhH + 3, bottom: LH[1] + lhH + 0.3 });
  platforms.push({ x: LH[0], y: LH[1] + lhH + 0.35, z: LH[2], hx: 1.9, hz: 1.9, th: 0.4, fixed: true });
  for (let k = 0; k < 6; k++) {
    const a = 3.55 + Math.PI - 0.7 + k * 0.95, r = 3.6;
    platforms.push({ x: LH[0] + Math.cos(a) * r, y: LH[1] + 1.6 + k * 1.6, z: LH[2] + Math.sin(a) * r, hx: 0.9, hz: 0.9, th: 0.5, kind: 'stone' });
  }
  addFlag(LH[0] + 7.5, LH[2] + 4);

  /* sky island: a staircase of floating platforms (some move), with saws sweeping two of the gaps */
  const saws = [];
  {
    let prev = null;
    for (let k = 0; k < 7; k++) {
      const t = (k + 1) / 8, x = lerp(SKYBASE[0], SKY[0], t) + Math.sin(k * 1.9) * 3.5, z = lerp(SKYBASE[2], SKY[2], t), y = SKYBASE[1] + 1.5 + k * 2.05;
      platforms.push({ x, y, z, hx: 1.3, hz: 1.3, th: 0.65, kind: 'kk', mname: k % 2 ? 'platform_4x4x1_green' : 'platform_4x4x1_blue', sc: [1.3, 1.3, 1.3], oy: -0.65, rot: 0,
        move: k % 3 === 1 ? { ax: 2.6, az: 0, ay: 0, sp: 0.9 + k * 0.05 } : k % 3 === 2 ? { ax: 0, az: 0, ay: 1.1, sp: 1.2 } : null });
      if (prev && (k === 3 || k === 6)) {
        const a = Math.atan2(x - prev[0], z - prev[2]), bx = (x + prev[0]) / 2, by = (y + prev[1]) / 2 + 1.4, bz = (z + prev[2]) / 2;
        saws.push({ bx, by, bz, x: bx, y: by, z: bz, a, ax: Math.cos(a) * 2.6, az: -Math.sin(a) * 2.6, sp: 1.2 + k * 0.08 });
      }
      prev = [x, y, z];
    }
  }
  platforms.push({ x: SKY[0], y: SKY[1], z: SKY[2], hx: 5, hz: 5, th: 1.2, kind: 'island' });
  addFlag(SKYBASE[0] + 2.6, SKYBASE[2] + 3);

  /* stepping stones out to the islet */
  {
    const len = Math.hypot(ISLET[0] - shoreP[0], ISLET[1] - shoreP[1]), steps = Math.floor((len - 5) / 2.8);
    for (let k = 1; k <= steps; k++) {
      const t = k * 2.8 / len, x = lerp(shoreP[0], ISLET[0], t) + Math.sin(k * 2.1) * 0.7, z = lerp(shoreP[1], ISLET[1], t) + Math.cos(k * 1.7) * 0.7;
      platforms.push({ x, y: 0.45, z, hx: 0.85, hz: 0.85, th: 3, kind: 'pillar', move: k % 3 === 0 ? { ax: 0, az: 0, ay: 0.35, sp: 1.6 } : null, bob: true });
    }
  }

  /* the speedway: arrow pads fling you down a river of coins to a spring, and the spring into a chain
     of floating platforms and hoops (each hoop hands back your double jump) that climbs to the peak */
  const DASHROT = Math.PI;   /* the pad's arrow points down -Z */
  const pads = [0.03, 0.28, 0.53, 0.775].map(u => { const [x, z, a] = speedAt(u), y = groundH(x, z); place('dashpad', x, y - 0.86, z, 1.8, a + DASHROT); return { x, y, z, a }; });
  { const [x, z, a] = speedAt(0), sx = x - Math.cos(a) * 3.6, sz = z + Math.sin(a) * 3.6; place('arrow_sign', sx, groundH(sx, sz) - 0.05, sz, 1.9, a); colliders.push({ x: sx, z: sz, r: 0.3, top: groundH(sx, sz) + 1.9 }); }
  const SPR = (() => { const [x, z, a] = speedAt(0.975); return { x, z, a, y: groundH(x, z) }; })();
  const spring = { x: SPR.x, y: SPR.y + 0.6, z: SPR.z, hx: 0.85, hz: 0.85, th: 0.6, fixed: true, spring: true, step: 0.8, boing: 0 };
  platforms.push(spring); keep(SPR.x, SPR.z, 2);
  const hoops = [], skyChain = [];
  {
    const dx = PEAKC[0] - SPR.x, dz = PEAKC[1] - SPR.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    SPR.ux = ux; SPR.uz = uz; SPR.dir = Math.atan2(ux, uz);
    hoops.push({ x: SPR.x + ux * 3.2, y: spring.y + 5.4, z: SPR.z + uz * 3.2, a: SPR.dir, t: 0 });
    let prev = null;
    for (let k = 0; k < 7; k++) {
      const d = 6.2 + k * 4.8, last = k === 6, side = k === 0 || last ? 0 : (k % 2 ? 1.3 : -1.3), x = SPR.x + ux * d + uz * side, z = SPR.z + uz * d - ux * side;
      const y = Math.max(spring.y + 3.8 + k * 1.3, groundH(x, z) + 2.6), sc = last ? 1.8 : 1.2;
      const p = { x, y, z, hx: sc, hz: sc, th: sc * 0.5, kind: 'kk', mname: last ? 'platform_4x4x1_green' : 'platform_4x4x1_yellow', sc: [sc, sc, sc], oy: -sc * 0.5, rot: 0, fixed: last,
        move: k === 2 ? { ax: uz * 1.8, az: -ux * 1.8, ay: 0, sp: 1.1 } : k === 4 ? { ax: 0, az: 0, ay: 0.9, sp: 1.3 } : null };
      platforms.push(p); skyChain.push(p); keep(x, z, 4.5); keep((x + SPR.x + ux * (d - 2.4)) / 2, (z + SPR.z + uz * (d - 2.4)) / 2, 3.5);
      if (prev && k % 2 === 0) hoops.push({ x: (x + prev[0]) / 2, y: Math.max(y, prev[1]) + 1.1, z: (z + prev[2]) / 2, a: Math.atan2(x - prev[0], z - prev[2]), t: 0 });
      prev = [x, y, z];
    }
  }
  { const [x, z, a] = speedAt(0.9); addFlag(x + Math.cos(a) * 4, z - Math.sin(a) * 4, a); }

  /* warp pipes: stand on one for a moment to pop out of the other */
  const pipes = [[-4, 32], [FOREST[0] + 6, FOREST[1] + 4]].map(([x, z]) => {
    const h = groundH(x, z), p = { x, y: h + 1.9, z, hx: 0.96, hz: 0.96, th: 1.95, fixed: true, pipe: true, mname: 'pipe', sc: [1.6, 1.6, 1.6], oy: -1.07 };
    platforms.push(p); keep(x, z, 2.6); return p;
  });
  pipes[0].to = pipes[1]; pipes[1].to = pipes[0];

  /* floating ? blocks and bricks: bonk them from below */
  const blocks = [];
  function blockRow(cx, cz, pat, lift) {
    const h = groundH(cx, cz), out = [];
    [...pat].forEach((ch, i) => {
      const x = cx + (i - (pat.length - 1) / 2) * 1.02;
      const b = { x, y: h + lift + 1.02, z: cz, hx: 0.51, hz: 0.51, th: 1.02, fixed: true, block: ch, left: ch === 'q' ? 3 : 1, mname: ch === 'b' ? 'bricks' : 'qblock', oy: -0.51, bump: 0 };
      platforms.push(b); blocks.push(b); out.push(b);
    });
    keep(cx, cz, pat.length * 0.6 + 1.2); return out;
  }
  blockRow(0, 37, 'bqbhb', 2.6); const upper = blockRow(3.5, 37, 'bqb', 6.3);
  blockRow(FOREST[0] + 2, FOREST[1] + 9, 'qbq', 2.6); blockRow(36, 2, 'bqhb', 2.6);

  /* a spike-trap gauntlet on the lighthouse road */
  const spikes = [];
  {
    const [a, b] = PATHS[3], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    [0.5, 0.56, 0.62, 0.68].forEach((t, row) => {
      const wob = Math.sin(t * 14 + a[0]) * 0.9, cx = a[0] + dx * t - wob * dz / L, cz = a[1] + dz * t + wob * dx / L;
      for (let j = -2; j <= 2; j++) { const x = cx - dz / L * j * 1.4, z = cz + dx / L * j * 1.4; spikes.push({ x, z, y: groundH(x, z), ph: row * 0.65, up: 0 }); keep(x, z, 0.8); }
    });
  }
  const pickups = [];
  const addHeart = (x, z, y = groundH(x, z) + 1) => pickups.push({ x, y, z, got: 0 });
  {
    const [a, b] = PATHS[3], t = 0.75; addHeart(lerp(a[0], b[0], t), lerp(a[1], b[1], t));
    addHeart(TX - 4.5, TZ + 10.5); addHeart(SKY[0] + 2.2, SKY[2] - 2.4, SKY[1] + 1);
  }

  /* sun shards */
  const shards = [];
  const peak = (() => { let best = [PEAKC[0], 0, PEAKC[1]]; for (let z = PEAKC[1] - 10; z < PEAKC[1] + 10; z += 0.5) for (let x = PEAKC[0] - 10; x < PEAKC[0] + 10; x += 0.5) { const h = groundH(x, z); if (h > best[1]) best = [x, h, z]; } return best; })();
  const addShard = (x, y, z) => { const s = { x, y, z, got: false }; shards.push(s); keep(x, z, 2.5); return s; };
  addShard(peak[0], peak[1] + 1.3, peak[2]);
  const templeShard = addShard(TX, TEMPLE[1] + 2.3, TZ); templeShard.locked = true;
  addShard(LH[0] + Math.cos(0.4) * 1.45, LH[1] + lhH + 1.4, LH[2] + Math.sin(0.4) * 1.45);
  addShard(SKY[0], SKY[1] + 1.4, SKY[2]);
  addShard(ISLET[0], groundH(ISLET[0], ISLET[1]) + 1.3, ISLET[1]);
  { const c = skyChain[skyChain.length - 1]; addShard(c.x, c.y + 1.3, c.z); }
  addShard(upper[1].x, upper[1].y + 1.3, upper[1].z);
  [[-52, 14], [8, 6], [-16, 30], [50, -34], [-36, -44]].forEach(([x, z]) => {
    for (let k = 0; k < 40 && groundH(x, z) < 1.8; k++) { x *= 0.96; z *= 0.96; }
    addShard(x, groundH(x, z) + 1.3, z);
  });

  /* welcome sign, an old turtle who explains things, and a few cottages */
  place('sign', SIGN[0], SIGN[1] - 0.05, SIGN[2]);
  place('turtle', TUR[0], TUR[1] - 0.05, TUR[2], 1, 0.35);
  colliders.push({ x: SIGN[0], z: SIGN[2], r: 0.4, top: SIGN[1] + 1.7 }, { x: TUR[0], z: TUR[2], r: 0.9, top: TUR[1] + 0.9 });
  COTTAGES.forEach(([x, z, a]) => {
    const h = groundH(x, z);
    place('cottage', x, h - 0.15, z, 1, a);
    colliders.push({ x, z, r: 2.1, top: h + 3.8 });
    platforms.push({ x, y: h + 2.25, z, hx: 1.6, hz: 1.6, th: 2.4, fixed: true, roof: true });
  });

  /* ── nature: Quaternius' Stylized Nature MegaKit, drawn instanced ── */
  const KIT = {};
  const kit = (name, x, y, z, s = 1, a = rng() * 6.283, tint = null) => { (KIT[name] || (KIT[name] = [])).push(x, y, z, a, s, ...(tint || [1, 1, 1])); };
  const pick = a => a[Math.floor(rng() * a.length)];
  const GREEN = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5'], PINES = ['Pine_1', 'Pine_2', 'Pine_5'];
  const AUTUMN = ['CommonTree_2_Autumn', 'CommonTree_3_Autumn', 'CommonTree_5_Autumn'];
  const leafTint = () => mix3([1, 1, 1], [1.08, 1.04, 0.9], rng());
  const TREES = [];
  /* a few great twisted trees lean over the temple plateau */
  for (let k = 0; k < 3; k++) {
    const a = 0.9 + k * 2.1, x = TEMPLE[0] + Math.cos(a) * 12.5, z = TEMPLE[2] + Math.sin(a) * 12.5, h = groundH(x, z);
    if (h < 2) continue;
    kit('TwistedTree_1', x, h - 0.15, z, 0.6, Math.atan2(Math.cos(a), -Math.sin(a)) + 0.5, [1.05, 3.1, 1.6]);
    colliders.push({ x, z, r: 1.0, top: h + 9 }); keep(x, z, 3.4); TREES.push([x, h, z]);
  }
  {
    const TMAX = COARSE ? 130 : 200;
    for (let k = 0; k < 6000 && TREES.length < TMAX; k++) {
      const x = R(-76, 76), z = R(-76, 76), h = groundH(x, z);
      if (h < 2 || h > 24 || slopeY(x, z) < 0.84 || pathAmt(x, z) > 0.03) continue;
      const fo = forest(x, z), au = aut(x, z), dense = fbm(x * 0.05 + 40, z * 0.05);
      if (rng() > Math.max(fo * 0.9, au * 0.75, dense > 0.52 ? 0.4 : 0.04, h > 11 ? 0.3 : 0)) continue;
      const s = R(1.15, 1.6);
      let name, gap = 1.7;
      if (h > 16) name = rng() < 0.45 ? 'DeadTree_1' : 'Pine_5';
      else if (h > 10.5) name = pick(PINES);
      else if (au > 0.45) name = rng() < 0.85 ? pick(AUTUMN) : pick(GREEN);
      else if (fo > 0.45) { name = rng() < 0.35 ? pick(PINES) : pick(GREEN); gap = 1.45; }
      else name = pick(GREEN);
      if (!clear(x, z, gap * s)) continue;
      kit(name, x, h - 0.12, z, s, rng() * 6.283, name.startsWith('Dead') ? null : leafTint());
      colliders.push({ x, z, r: 0.42 * s, top: h + 6.5 * s }); keep(x, z, gap * s); TREES.push([x, h, z]);
    }
  }
  /* shelf fungus on some forest trunks, mushrooms and ferns around their feet */
  TREES.forEach(([x, h, z]) => {
    const fo = forest(x, z), au = aut(x, z);
    if (fo > 0.4 && rng() < 0.3) { const a = rng() * 6.283; kit('Mushroom_Laetiporus', x + Math.sin(a) * 0.22, h + R(0.2, 0.8), z + Math.cos(a) * 0.22, R(0.5, 0.75), a); }
    const n = fo > 0.4 ? 3 : au > 0.4 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const a = rng() * 6.283, r = R(0.9, 2.4), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, ph = groundH(px, pz);
      if (pathAmt(px, pz) > 0.1) continue;
      const q = rng();
      if (q < 0.3) kit('Mushroom_Common', px, ph - 0.02, pz, R(0.8, 1.3));
      else if (fo > 0.4 && q < 0.75) kit('Fern_1', px, ph - 0.05, pz, R(0.5, 0.8));
      else if (fo > 0.4) kit(rng() < 0.5 ? 'Plant_1_Big' : 'Plant_1', px, ph - 0.04, pz, R(0.45, 0.65));
      else kit(au > 0.4 ? 'Bush_Common_Autumn' : 'Bush_Common', px, ph - 0.1, pz, R(0.6, 0.9));
    }
  });
  /* palms on the beach */
  place('palm', ISLET[0] + 1.8, groundH(ISLET[0] + 1.8, ISLET[1] - 1) - 0.1, ISLET[1] - 1, 1, 2.2);
  colliders.push({ x: ISLET[0] + 1.8, z: ISLET[1] - 1, r: 0.35, top: 6 });
  for (let k = 0; k < 16; k++) {
    const a = rng() * 6.28, r = R(56, 70), x = Math.cos(a) * r, z = Math.sin(a) * r, h = groundH(x, z);
    if (h > 1.3 && h < 2.6 && clear(x, z, 1.5)) { place('palm', x, h - 0.1, z, R(0.85, 1.1), a + Math.PI); colliders.push({ x, z, r: 0.35, top: h + 5 }); keep(x, z, 1.5); }
  }
  /* boulders, more of them up the hills and along the shore */
  for (let k = 0; k < 300; k++) {
    const x = R(-80, 80), z = R(-80, 80), h = groundH(x, z), s = R(0.35, 1.05) * (h > 10 ? 1.25 : 1);
    if (h < -1.2 || !clear(x, z, s * 1.6) || pathAmt(x, z) > 0.15) continue;
    if (h > 2.2 && h < 10 && rng() < 0.55) continue;
    kit('Rock_Medium_' + (1 + k % 3), x, h - 0.25 * s, z, s);
    if (s > 0.55) colliders.push({ x, z, r: s * 1.3, top: h + s * 1.6 });
    keep(x, z, s * 1.6);
  }
  /* pebbles on the beaches */
  for (let k = 0; k < (COARSE ? 160 : 320); k++) {
    const a = rng() * 6.283, r = R(48, 76), x = Math.cos(a) * r, z = Math.sin(a) * r, h = groundH(x, z);
    if (h < -0.6 || h > 2.2) continue;
    kit((rng() < 0.6 ? 'Pebble_Round_' + (1 + k % 4) : 'Pebble_Square_' + (1 + k % 3)), x, h - 0.03, z, R(1, 2.2));
  }
  /* stepping-stone paths, with pebbles along the edges */
  PATHS.forEach(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    for (let d = 0.8, k = 0; d < L; d += R(1.5, 1.9), k++) {
      const t = d / L, wob = Math.sin(t * 14 + a[0]) * 0.9;
      const cx = a[0] + dx * t - wob * dz / L, cz = a[1] + dz * t + wob * dx / L, side = (k % 2 ? 1 : -1) * R(0.1, 0.38);
      const x = cx - dz / L * side, z = cz + dx / L * side, h = groundH(x, z);
      if (h < 1.6) continue;
      kit(rng() < 0.25 ? 'RockPath_Square_Small_1' : 'RockPath_Round_Small_' + (1 + k % 3), x, h - 0.02, z, R(1.05, 1.3));
      if (rng() < 0.6) { const e = (rng() < 0.5 ? -1 : 1) * R(1.0, 1.4), px = cx - dz / L * e, pz = cz + dx / L * e; kit('Pebble_Round_' + (1 + k % 4), px, groundH(px, pz) - 0.03, pz, R(0.9, 1.5)); }
    }
  });
  /* meadow and undergrowth: flowers, clover, bushes, ferns and tufts of grass */
  for (let k = 0; k < (COARSE ? 2600 : 4200); k++) {
    const x = R(-72, 72), z = R(-72, 72), h = groundH(x, z);
    if (h < 2 || h > 19 || slopeY(x, z) < 0.82 || pathAmt(x, z) > 0.25 || !clear(x, z, 0.3)) continue;
    const fo = forest(x, z), au = aut(x, z), meadow = fbm(x * 0.06 - 9, z * 0.06 + 2), q = rng();
    const gold = au > 0.3 ? mix3([1, 1, 1], [1.5, 1.05, 0.45], au) : null;
    if (q < 0.42) kit(rng() < 0.5 ? 'Grass_Wispy_Short' : rng() < 0.6 ? 'Grass_Wispy_Tall' : 'Grass_Common_Tall', x, h - 0.04, z, R(0.3, 0.45), undefined, gold);
    else if (fo > 0.4) { if (q < 0.75) kit('Fern_1', x, h - 0.05, z, R(0.5, 0.85)); else if (q < 0.9) kit('Plant_1_Big', x, h - 0.04, z, R(0.4, 0.6)); else kit('Mushroom_Common', x, h - 0.02, z, R(0.8, 1.2)); }
    else if (meadow > 0.5 && au < 0.3 && h < 9) {
      if (q < 0.72) kit(pick(['Flower_3_Group', 'Flower_4_Group', 'Flower_3_Single', 'Flower_4_Single']), x, h - 0.03, z, R(0.26, 0.36));
      else if (q < 0.86) kit(rng() < 0.5 ? 'Clover_1' : 'Clover_2', x, h - 0.02, z, R(0.3, 0.4));
      else { kit('Bush_Common_Flowers', x, h - 0.12, z, R(0.7, 1)); keep(x, z, 0.9); }
    } else if (q < 0.62) kit('Plant_7_Big', x, h - 0.02, z, R(0.7, 1.1), undefined, gold);
    else if (q < 0.74 && au > 0.3) kit('Mushroom_Common', x, h - 0.02, z, R(0.8, 1.2));
    else if (q < 0.82) { kit(au > 0.3 ? 'Bush_Common_Autumn' : 'Bush_Common', x, h - 0.12, z, R(0.7, 1.05)); keep(x, z, 0.9); }
    else if (q < 0.9 && h < 9) kit(rng() < 0.5 ? 'Clover_1' : 'Clover_2', x, h - 0.02, z, R(0.3, 0.4));
    else kit(pick(['Flower_3_Single', 'Flower_4_Single']), x, h - 0.03, z, R(0.26, 0.34));
  }
  /* flower beds around the meadow, the sign and the cottages */
  [[SPAWN[0], SPAWN[2], 9], ...COTTAGES.map(([x, z]) => [x, z, 5])].forEach(([cx, cz, rr]) => {
    for (let k = 0; k < 40; k++) {
      const a = rng() * 6.283, r = R(rr * 0.6, rr * 1.25), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = groundH(x, z);
      if (h < 1.9 || pathAmt(x, z) > 0.2 || !clear(x, z, 0.2)) continue;
      kit(pick(['Flower_3_Group', 'Flower_4_Group', 'Flower_3_Single', 'Flower_4_Single', 'Clover_2']), x, h - 0.03, z, R(0.26, 0.36));
    }
  });
  const PROPS = propChunks.map((b, k) => b.v.length ? Object.assign(uploadMB(b), { cx: -HALF + (k % PC + 0.5) * PCS, cz: -HALF + (Math.floor(k / PC) + 0.5) * PCS }) : null).filter(Boolean);
  /* one instanced mesh per kit model; each frame only the instances in view get uploaded */
  const KITS = Object.entries(KIT).map(([name, list]) => {
    const md = MD[name], data = new Float32Array(list), buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    let rad = 0; for (let i = 0; i < md.nv; i++) rad = Math.max(rad, Math.hypot(md.v[i * VS], md.v[i * VS + 2]), md.v[i * VS + 1] * 0.5);
    const big = /Tree|Pine/.test(name), far = big ? 400 : /Rock_Medium|Bush/.test(name) ? 110 : /Path|Pebble/.test(name) ? (COARSE ? 34 : 46) : (COARSE ? 38 : 54);
    return Object.assign(upload(md.v, md.idx, buf), { name, data, tmp: new Float32Array(data.length), buf, rad, far, cast: /Tree|Pine|Bush|Rock_Medium|Laetiporus|Plant_1_Big/.test(name) });
  });
  function drawKits(pr, want, shadow) {
    for (const k of KITS) {
      if (shadow && !k.cast) continue;
      const d = k.data, o = k.tmp; let n = 0;
      for (let i = 0; i < d.length; i += 8) {
        if (!want(d[i], d[i + 2], k.rad * d[i + 4], k)) continue;
        for (let j = 0; j < 8; j++) o[n + j] = d[i + j];
        n += 8;
      }
      if (!n) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, k.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, o, 0, n);
      if (pr.u.uKitFar) gl.uniform1f(pr.u.uKitFar, shadow ? 1e5 : k.far);
      gl.bindVertexArray(k.vao); gl.drawElementsInstanced(gl.TRIANGLES, k.n, k.type, 0, n / 8);
    }
  }

  /* ── grass: chunks of instanced blades, drawn near the camera ── */
  const CH = 16, CS = 2 * HALF / CH, chunks = Array.from({ length: CH * CH }, () => []);
  {
    const step = COARSE ? 0.34 : 0.24;
    for (let z = -74; z < 74; z += step) for (let x = -74; x < 92; x += step) {
      const ix = Math.round(x / step), iz = Math.round(z / step);
      const px = x + (hash(ix, iz) - 0.5) * step * 1.3, pz = z + (hash(iz + 99, ix) - 0.5) * step * 1.3;
      const h = groundH(px, pz); if (h < 1.75 || h > 23) continue;
      const patch = fbm(px * 0.07 + 5, pz * 0.07 - 3);
      if (patch < 0.3 && hash(ix * 3, iz) < 0.7) continue;
      const ny = slopeY(px, pz); if (ny < 0.8) continue;
      const pa = pathAmt(px, pz); if (pa > 0.35) continue;
      if (!keepOut.every(([kx, kz, kr], k) => k === 0 || Math.hypot(px - kx, pz - kz) > kr * 0.55)) continue;
      const tall = (0.3 + smooth(0.34, 0.7, patch) * 0.5) * (1 - pa * 0.8) * (1 - smooth(1.95, 1.75, h)) * (0.7 + hash(ix, iz * 7) * 0.6);
      if (tall < 0.12) continue;
      const col = groundCol(px, pz, h, ny), c = Math.floor((px + HALF) / CS) + Math.floor((pz + HALF) / CS) * CH;
      chunks[c].push(px, h - 0.04, pz, hash(ix * 5, iz) * 6.28, tall, 0.075 + hash(iz, ix * 3) * 0.05, hash(ix, iz + 7) * 6.28, 0, col[0], col[1], col[2]);
    }
  }
  const bladeBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bladeBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -0.8, 0.33, 0.8, 0.33, -0.5, 0.66, 0.5, 0.66, 0, 1]), gl.STATIC_DRAW);
  const grass = chunks.map((d, k) => {
    if (!d.length) return null;
    const vao = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, bladeBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    [[1, 4, 0], [2, 4, 16], [3, 3, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 44, o); gl.vertexAttribDivisor(l, 1); });
    gl.bindVertexArray(null);
    return { vao, n: d.length / 11, cx: -HALF + (k % CH + 0.5) * CS, cz: -HALF + (Math.floor(k / CH) + 0.5) * CS };
  }).filter(Boolean);
  const GRASS_FAR = COARSE ? 34 : 48;

  /* ── moving things ─────────────────────────────────── */
  platforms.forEach(p => { if (p.mname) p.mesh = M[p.mname]; });
  platforms.forEach(p => {
    if (p.fixed) return;
    if (p.kind === 'island') {
      const b = new MB().add(MD.sky_island).add(MD.CommonTree_5_Autumn, chain(T4(2.6, -0.1, -1.8), RY(0.6), S4(0.75)));
      for (let k = 0; k < 26; k++) {
        const a = rng() * 6.28, r = R(1.2, 4.4), m = chain(T4(Math.cos(a) * r, -0.04, Math.sin(a) * r), RY(rng() * 6.28));
        b.add(k % 3 ? MD[pick(['Flower_3_Single', 'Flower_4_Single', 'Flower_3_Group'])] : MD.Grass_Wispy_Short, chain(m, S4(k % 3 ? 0.3 : 0.4)));
      }
      b.add(MD.Bush_Common_Flowers, chain(T4(-2.8, -0.12, 2.2), S4(0.9))); b.add(MD.Rock_Medium_2, chain(T4(-3.2, -0.25, -1.8), S4(0.4)));
      p.mesh = uploadMB(b);
    } else if (!p.mesh) p.mesh = M[p.kind === 'pillar' ? 'plat_pillar' : 'plat_stone'];
    p.bx = p.x; p.by = p.y; p.bz = p.z; p.dx = p.dy = p.dz = 0; if (p.rot === undefined) p.rot = rng() * 6.28;
  });
  if (platforms.find(p => p.kind === 'island')) colliders.push({ x: SKY[0] + 2.6, z: SKY[2] - 1.8, r: 0.3, top: SKY[1] + 5, bottom: SKY[1] - 0.5 });
  const BEAMB = new MB();
  for (let i = 0; i < 12; i++) {
    const a0 = i / 12 * 6.283, a1 = (i + 1) / 12 * 6.283, r = 0.5;
    for (let k = 0; k < 6; k++) {
      const y0 = k * 10, y1 = (k + 1) * 10, up = [0, 1, 0];
      const q = [BEAMB.vert([Math.cos(a0) * r, y0, Math.sin(a0) * r], up, [y0 / 60, 0, 0]), BEAMB.vert([Math.cos(a1) * r, y0, Math.sin(a1) * r], up, [y0 / 60, 0, 0]),
        BEAMB.vert([Math.cos(a1) * r, y1, Math.sin(a1) * r], up, [y1 / 60, 0, 0]), BEAMB.vert([Math.cos(a0) * r, y1, Math.sin(a0) * r], up, [y1 / 60, 0, 0])];
      BEAMB.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  const BEAMM = uploadMB(BEAMB);
  const clouds = Array.from({ length: 14 }, (_, k) => ({ m: M['cloud_' + k % 3], x: R(-150, 150), y: R(36, 50), z: R(-150, 150), v: R(0.6, 1.4), s: R(1.3, 2.2), a: rng() * 6.28 }));
  const waterB = new MB();
  { const n = 110, s = 640 / n; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) waterB.vert([-320 + i * s, 0, -320 + j * s], [0, 1, 0], [0, 0, 0]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; waterB.i.push(a, d, b, a, c, d); } }
  const WATERM = uploadMB(waterB);

  /* ── gameplay state ────────────────────────────────── */
  const coins = [];
  const trail = ([a, b], step = 2.6) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = step; s < d - step / 2; s += step) { const x = lerp(a[0], b[0], s / d), z = lerp(a[1], b[1], s / d), h = groundH(x, z); if (h > 0.4) coins.push({ x, y: h + 1, z }); } };
  trail(PATHS[0]); trail(PATHS[1], 3.2); trail(PATHS[2], 3); trail(PATHS[3], 3.4);
  for (let u = 0.05; u < 0.95; u += 0.034) { const [x, z] = speedAt(u); coins.push({ x, y: groundH(x, z) + 1, z }); }
  shards.forEach(s => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, x = s.x + Math.cos(a) * 3, z = s.z + Math.sin(a) * 3; const h = Math.max(groundH(x, z), s.y - 1.3); if (h > 0.4) coins.push({ x, y: h + 0.9, z }); } });
  platforms.forEach(p => { if (!p.fixed && p.kind !== 'island') coins.push({ x: p.x, y: p.y + 1.1, z: p.z, plat: p }); });
  coins.forEach(c => { c.got = false; c.ox = c.plat ? c.x - c.plat.x : 0; c.oy = c.plat ? c.y - c.plat.y : 0; c.oz = c.plat ? c.z - c.plat.z : 0; });

  /* critters from the platformer pack: crabs on the beaches, horned blobs in the grass, skulls by the
     temple and the peak, bees buzzing around the flowers. Stomp them; touching them from the side hurts. */
  const enemies = [];
  function addEnemy(kind, x, z) {
    const h = groundH(x, z), fly = kind === 'bee' ? 1.5 : 0;
    if (kind === 'crab' ? h < 0.5 || h > 2.4 : h < 1.8) return false;
    enemies.push({ kind, x, z, y: h + fly, hx: x, hz: z, fly, dir: rng() * 6.28, yaw: rng() * 6.28, t: R(0.5, 2), spd: 0, dead: 0, bite: 0, anim: new Anim(CHR[kind], fly ? 'Flying' : 'Idle') });
    return true;
  }
  for (let k = 0, n = 0; k < 80 && n < 7; k++) { const a = rng() * 6.28, r = R(52, 68); if (addEnemy('crab', Math.cos(a) * r, Math.sin(a) * r)) n++; }
  for (let k = 0, n = 0; k < 120 && n < 9; k++) {
    const a = rng() * 6.28, r = R(14, 52), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - SPAWN[0], z - SPAWN[2]) > 14 && Math.hypot(x - TX, z - TZ) > 11 && pathAmt(x, z) < 0.3 && addEnemy('enemy', x, z)) n++;
  }
  for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4; addEnemy('skull', TX + Math.cos(a) * 11.5, TZ + Math.sin(a) * 11.5); }
  addEnemy('skull', peak[0] + 4, peak[2] - 3); addEnemy('skull', peak[0] - 5, peak[2] + 2);
  [[SKYBASE[0] + 5, SKYBASE[2] + 4], [SPAWN[0] - 12, SPAWN[2] - 5], [AUT[0] - 4, AUT[1] - 6], [-30, 36], [10, 12]].forEach(([x, z]) => addEnemy('bee', x, z));

  const P = { x: SPAWN[0], y: groundH(SPAWN[0], SPAWN[2]), z: SPAWN[2], vx: 0, vy: 0, vz: 0, yaw: Math.PI, ground: true, jumps: 0, on: null,
    hearts: 3, inv: 0, safe: [SPAWN[0], 3, SPAWN[2]], walk: 0, spin: 0, squash: 0, hurtT: 0, run: 0, air: 0,
    coyote: 0, boost: 0, bdir: 0, push: 0, pipeT: 0, pipeLock: null, hurtA: 0, landT: 0, idleT: 0, launched: false, check: null };
  let nShards = 0, nCoins = 0, started = false, won = false, startTime = 0, time = 0;
  const cam = { yaw: 0, pitch: 0.36, dist: 8.5, x: 0, y: 30, z: 90 };
  const parts = [];

  /* ── audio ─────────────────────────────────────────── */
  let ac = null, master = null, muted = localStorage.getItem('isle-mute') === '1', music = null, musicG = null;
  function tone(f, d, type = 'triangle', vol = 0.08, slide = 0, delay = 0) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), v = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(v).connect(master); o.start(t); o.stop(t + d + 0.05);
  }
  const SFX = {
    jump: () => tone(330, 0.18, 'square', 0.04, 1.9), jump2: () => tone(440, 0.22, 'square', 0.04, 2.1),
    coin: () => { tone(1318, 0.08, 'square', 0.035); tone(1760, 0.2, 'square', 0.035, 0, 0.07); },
    shard: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.09, 0, i * 0.08)),
    stomp: () => { tone(200, 0.15, 'square', 0.07, 0.5); tone(600, 0.1, 'triangle', 0.06, 1.5, 0.05); },
    hurt: () => tone(300, 0.35, 'sawtooth', 0.05, 0.4), splash: () => tone(200, 0.4, 'sine', 0.08, 0.3), land: () => tone(120, 0.06, 'sine', 0.06),
    brick: () => { tone(160, 0.14, 'square', 0.06, 0.5); tone(90, 0.22, 'sawtooth', 0.04, 0.6, 0.03); },
    spring: () => tone(200, 0.4, 'triangle', 0.08, 3.4),
    pipe: () => [0, 1, 2].forEach(i => tone(520 - i * 130, 0.12, 'square', 0.045, 0.7, i * 0.09)),
    boost: () => { tone(260, 0.3, 'sawtooth', 0.035, 3); tone(520, 0.22, 'square', 0.02, 2, 0.06); }
  };
  /* the Cozy UI sound set (Case Portman Audio), decoded on first use */
  const SND = {}, SNDN = ['confirm', 'currency', 'success', 'unlock', 'menu_open', 'menu_close', 'dialogue_blip', 'failure', 'clicked_in', 'clicked_out', 'pause', 'unpause', 'highlight', 'purchase', 'lock', 'complete', 'victory'];
  function sfx(n, vol = 0.5, fallback = null) {
    if (!ac || muted) return;
    if (!SND[n]) { if (fallback) fallback(); return; }
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = SND[n]; g.gain.value = vol; s.connect(g).connect(master); s.start();
  }
  const duck = (to, ms) => { if (!musicG) return; musicG.gain.setTargetAtTime(to, ac.currentTime, 0.2); if (ms) setTimeout(() => musicG.gain.setTargetAtTime(0.36, ac.currentTime, 0.8), ms); };
  /* ambience: a breathing wind made of filtered noise, and birds somewhere in the trees */
  function ambience() {
    const len = ac.sampleRate * 3, nb = ac.createBuffer(1, len, ac.sampleRate), d = nb.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6; }
    const src = ac.createBufferSource(); src.buffer = nb; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 520; bp.Q.value = 0.4;
    const g = ac.createGain(); g.gain.value = 0.045;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.05; lfo.connect(lg).connect(g.gain);
    const lfo2 = ac.createOscillator(), lg2 = ac.createGain(); lfo2.frequency.value = 0.045; lg2.gain.value = 260; lfo2.connect(lg2).connect(bp.frequency);
    src.connect(bp).connect(g).connect(master); src.start(); lfo.start(); lfo2.start();
    const bird = () => {
      setTimeout(bird, 1800 + Math.random() * 5200);
      if (muted || !started || ac.state !== 'running') return;
      const pan = ac.createStereoPanner ? ac.createStereoPanner() : null, out = ac.createGain();
      out.gain.value = 0.5 + Math.random() * 0.5; if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; out.connect(pan).connect(master); } else out.connect(master);
      const kind = Math.floor(Math.random() * 3), n = kind === 2 ? 2 : 2 + Math.floor(Math.random() * 4), f0 = 2300 + Math.random() * 1800;
      for (let k = 0; k < n; k++) {
        const t = ac.currentTime + k * (kind === 1 ? 0.09 : 0.16), o = ac.createOscillator(), v = ac.createGain(), dur = kind === 2 ? 0.32 : 0.07;
        o.type = 'sine'; o.frequency.setValueAtTime(f0 * (kind === 2 ? 1 : 1 + k * 0.04), t);
        o.frequency.exponentialRampToValueAtTime(f0 * (kind === 0 ? 1.45 : kind === 1 ? 0.8 : 0.7), t + dur);
        v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(0.022, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(v).connect(out); o.start(t); o.stop(t + dur + 0.05);
      }
    };
    setTimeout(bird, 1500);
  }
  function audioOn() {
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      master = ac.createGain(); master.connect(ac.destination); ambience();
      SNDN.forEach(n => fetch('audio/' + n + '.mp3').then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(buf => { SND[n] = buf; }).catch(() => {}));
      /* "Light Ambient 1" by AlkaKrab, looping under everything */
      music = new Audio('audio/music.mp3'); music.loop = true; music.preload = 'auto';
      musicG = ac.createGain(); musicG.gain.value = 0.36;
      try { ac.createMediaElementSource(music).connect(musicG).connect(master); } catch (e) { music.volume = 0.36; }
    }
    master.gain.setTargetAtTime(muted ? 0 : 1, ac.currentTime, 0.05);
    if (ac.state === 'suspended') ac.resume();
    if (started && !muted && music.paused) music.play().catch(() => {});
    if (muted && !music.paused) music.pause();
  }
  const sndBtn = $('snd');
  const showSnd = () => sndBtn.setAttribute('aria-pressed', muted);
  sndBtn.addEventListener('click', () => { muted = !muted; localStorage.setItem('isle-mute', muted ? '1' : '0'); showSnd(); audioOn(); sfx('unpause', 0.5); });
  showSnd();

  /* ── input ─────────────────────────────────────────── */
  const keys = {}; let jumpQ = false;
  const KM = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyQ: 'q', KeyE: 'e' };
  addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) jumpQ = true; keys.j = true; }
    const k = KM[e.code]; if (k) { keys[k] = true; e.preventDefault(); }
    if (!started && (e.code === 'Enter')) start();
  });
  addEventListener('keyup', e => { if (e.code === 'Space') keys.j = false; const k = KM[e.code]; if (k) keys[k] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look_ = { id: null, x: 0, y: 0 };
  const stickEl = $('stick'), nub = $('nub');
  cv.addEventListener('pointerdown', e => {
    audioOn();
    if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && stick.id === null) {
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
      stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; stickEl.classList.add('on'); nub.style.transform = '';
    } else if (look_.id === null) { look_.id = e.pointerId; look_.x = e.clientX; look_.y = e.clientY; }
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId === stick.id) {
      let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const l = Math.hypot(dx, dy), m = 50;
      if (l > m) { dx *= m / l; dy *= m / l; }
      stick.x = dx / m; stick.y = dy / m; nub.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (e.pointerId === look_.id) {
      const k = e.pointerType === 'touch' ? 0.009 : 0.006;
      cam.yaw -= (e.clientX - look_.x) * k; cam.pitch = clamp(cam.pitch + (e.clientY - look_.y) * k * 0.8, -0.15, 1.25);
      look_.x = e.clientX; look_.y = e.clientY;
    }
  });
  const endPtr = e => {
    if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; stickEl.classList.remove('on'); }
    if (e.pointerId === look_.id) look_.id = null;
  };
  cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('wheel', e => { e.preventDefault(); cam.dist = clamp(cam.dist + e.deltaY * 0.01, 4, 18); }, { passive: false });
  const jb = $('jumpbtn');
  jb.addEventListener('pointerdown', e => { e.preventDefault(); audioOn(); jumpQ = true; keys.j = true; jb.classList.add('on'); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => jb.addEventListener(t, () => { keys.j = false; jb.classList.remove('on'); }));

  /* ── HUD ───────────────────────────────────────────── */
  const hudHearts = $('hearts'), hudShards = $('shards'), hudCoins = $('coins'), toast = $('toast'), bubble = $('bubble'), arrow = $('arrow'), distEl = $('dist');
  let toastT = 0;
  function say(html, ms = 2200) { toast.innerHTML = html; toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), ms); }
  function drawHearts() { hudHearts.innerHTML = [0, 1, 2].map(i => `<span class="${i < P.hearts ? '' : 'off'}">&#9829;</span>`).join(''); }
  const bump = el => { el.parentElement.classList.remove('pop'); void el.offsetWidth; el.parentElement.classList.add('pop'); };
  drawHearts();

  function burst(x, y, z, col, n = 10, sp = 4, size = 0.14) {
    for (let i = 0; i < n; i++) parts.push({ x, y, z, vx: R(-1, 1) * sp, vy: R(0.3, 1.4) * sp, vz: R(-1, 1) * sp, l: R(0.5, 0.9), col: hex(col), s: size * R(0.7, 1.3) * 2 });
  }
  function hurt(fromX, fromZ) {
    if (P.inv > 0) return;
    P.hearts--; P.inv = 1.6; P.hurtA = 0.5; P.boost = 0; SFX.hurt(); drawHearts();
    const dx = P.x - fromX, dz = P.z - fromZ, l = Math.hypot(dx, dz) || 1;
    P.vx = dx / l * 9; P.vz = dz / l * 9; P.vy = 6; P.ground = false;
    if (P.hearts <= 0) { sfx('failure', 0.45); setTimeout(respawn, 600, true); }
  }
  function respawn(full) {
    const s = full ? (P.check || [SPAWN[0], 0, SPAWN[2]]) : P.safe;
    P.x = s[0]; P.z = s[2]; P.y = Math.max(groundH(s[0], s[2]), s[1]) + 0.5; P.vx = P.vy = P.vz = 0; P.on = null;
    P.boost = 0; P.launched = false;
    if (full) { P.hearts = 3; say(P.check ? 'Ouch!<small>Back to the last checkpoint. Your shards are safe.</small>' : 'Ouch!<small>Back to the meadow. Your shards are safe.</small>'); }
    P.inv = 1.2; drawHearts();
  }

  /* ── simulation ────────────────────────────────────── */
  const PR = 0.42;
  function movePlatforms(t) {
    platforms.forEach(p => {
      if (!p.move && !p.bob) return;
      const ox = p.x, oy = p.y, oz = p.z, m = p.move || { ax: 0, az: 0, ay: 0.06, sp: 1.3 };
      const ph = p.bx * 0.3 + p.bz * 0.2;
      p.x = p.bx + Math.sin(t * m.sp + ph) * m.ax; p.z = p.bz + Math.sin(t * m.sp + ph) * m.az; p.y = p.by + Math.sin(t * m.sp * 1.3 + ph) * m.ay;
      p.dx = p.x - ox; p.dy = p.y - oy; p.dz = p.z - oz;
    });
  }
  function physics(dt) {
    /* ride the platform we stood on */
    if (P.on && P.ground) { P.x += P.on.dx || 0; P.y += P.on.dy || 0; P.z += P.on.dz || 0; }
    let ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + stick.x, iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) - stick.y;
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    const gh = groundH(P.x, P.z), wet = P.y < 0.25 && gh < 0.2;
    const speed = wet ? 4.2 : P.push > 0 ? 2.8 : 7.2;
    let wx = (rx * ix + fx * iz) * speed, wz = (rz * ix + fz * iz) * speed;
    if (P.boost > 0) { wx = Math.sin(P.bdir) * 18 + wx * 0.45; wz = Math.cos(P.bdir) * 18 + wz * 0.45; P.boost -= dt; }
    P.push = Math.max(0, P.push - dt);
    if (P.launched && il < 0.2) { wx = SPR.ux * 5.4; wz = SPR.uz * 5.4; }
    const acc = P.ground ? (P.boost > 0 ? 22 : 14) : 4.5;
    if (P.hurtT <= 0 || P.ground) { P.vx = lerp(P.vx, wx, Math.min(1, acc * dt)); P.vz = lerp(P.vz, wz, Math.min(1, acc * dt)); }
    if (Math.hypot(wx, wz) > 0.5) { const ty = Math.atan2(wx, wz); let d = ty - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, 12 * dt); }
    P.walk += Math.hypot(P.vx, P.vz) * dt * 1.55;
    if (jumpQ) {
      if (P.ground || P.coyote > 0) { P.vy = 10.8; P.ground = false; P.jumps = 1; P.coyote = 0; SFX.jump(); P.squash = -0.2; burst(P.x, P.y + 0.1, P.z, '#ffffff', 5, 1.5, 0.08); }
      else if (P.jumps < 2) { P.vy = 10; P.jumps = 2; P.spin = 1; SFX.jump2(); burst(P.x, P.y + 0.4, P.z, '#ffe27a', 8, 2, 0.08); }
    }
    jumpQ = false;
    P.vy -= ((keys.j || P.launched) && P.vy > 0 ? 19 : 30) * dt;
    if (P.vy < -30) P.vy = -30;
    const prevY = P.y;
    P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt;
    P.x = clamp(P.x, -HALF + 2, HALF - 2); P.z = clamp(P.z, -HALF + 2, HALF - 2);
    /* solid cylinders: trees, pillars, the lighthouse */
    colliders.forEach(c => {
      if (P.y > c.top - 0.05 || (c.bottom !== undefined && P.y + 1.5 < c.bottom)) return;
      const dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz), m = c.r + PR;
      if (d < m && d > 0.0001) { P.x = c.x + dx / d * m; P.z = c.z + dz / d * m; }
    });
    /* platforms: land on top, bump against sides */
    let support = groundH(P.x, P.z), on = null;
    platforms.forEach(p => {
      if (p.gone) return;
      const ex = p.hx + PR * 0.6, ez = p.hz + PR * 0.6;
      if (Math.abs(P.x - p.x) > ex || Math.abs(P.z - p.z) > ez) return;
      if (prevY >= p.y - (p.step || 0.35) - Math.max(0, -(p.dy || 0)) && P.y <= p.y + 0.05 && P.vy <= 0.5) { if (p.y > support) { support = p.y; on = p; } }
      else if (P.y < p.y - 0.35 && P.y + 1.4 > p.y - p.th) {
        /* head-bump from below (that is how blocks get bonked) */
        if (P.vy > 0 && prevY + 1.4 <= p.y - p.th + 0.08) { P.y = p.y - p.th - 1.4; P.vy = 0; if (p.block) hitBlock(p); return; }
        const px = ex - Math.abs(P.x - p.x), pz = ez - Math.abs(P.z - p.z);
        if (p.push && P.ground && pushCrate(p, px < pz ? -Math.sign(P.x - p.x) * px : 0, px < pz ? 0 : -Math.sign(P.z - p.z) * pz)) return;
        if (px < pz) P.x += Math.sign(P.x - p.x) * px; else P.z += Math.sign(P.z - p.z) * pz;
      }
    });
    const wasGround = P.ground;
    if (P.y <= support || (wasGround && P.vy <= 0 && P.y - support < 0.35 && !on === !P.on)) {
      if (!wasGround && P.vy < -8) { P.squash = 0.3; P.landT = 0.3; SFX.land(); burst(P.x, support + 0.05, P.z, '#ffffff', 6, 1.6, 0.08); }
      P.y = support; P.vy = 0; P.ground = true; P.jumps = 0; P.on = on; P.coyote = 0.12; P.hurtT = 0; P.launched = false;
      if (support > 0.6 && !on) P.safe = [P.x, support, P.z];
      if (on && !on.move && !on.bob && !on.block && !on.push && !on.gate) P.safe = [P.x, support, P.z];
      if (on && on.spring) {
        P.vy = 15; P.ground = false; P.on = null; P.jumps = 1; P.launched = true; P.boost = 0; on.boing = 1;
        P.vx = SPR.ux * 5.4; P.vz = SPR.uz * 5.4; P.yaw = SPR.dir; SFX.spring(); burst(on.x, on.y, on.z, '#ff8a6a', 10, 3, 0.08);
      }
    } else {
      if (P.ground) P.coyote = 0.12;
      P.ground = false; P.on = null; P.coyote = Math.max(0, (P.coyote || 0) - dt);
    }
    /* deep water or the void: splash back to the last safe spot */
    if ((P.y < -0.9 && groundH(P.x, P.z) < -1.0) || P.y < -12) {
      SFX.splash(); burst(P.x, 0.2, P.z, '#bff3ff', 18, 3, 0.12);
      P.hearts--; drawHearts();
      if (P.hearts <= 0) respawn(true); else { respawn(false); say('Splash!<small>Deep water is too deep. Use the stepping stones.</small>', 1800); }
    }
    if (P.inv > 0) P.inv -= dt;
    P.spin = Math.max(0, P.spin - dt * 2.2);
    P.squash *= Math.pow(0.0005, dt);
    P.run = lerp(P.run, P.ground ? clamp(Math.hypot(P.vx, P.vz) / 7.2, 0, 1) : 0, Math.min(1, dt * 10));
    P.air = lerp(P.air, P.ground ? 0 : 1, Math.min(1, dt * 12));
    P.hurtA -= dt; P.landT -= dt;
    P.idleT = P.ground && Math.hypot(P.vx, P.vz) < 0.5 ? P.idleT + dt : 0;
  }
  const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  function enemiesUpdate(dt) {
    for (const e of enemies) {
      const ch = CHR[e.kind];
      if (e.dead > 0) {
        e.dead -= dt; if (e.dead > 8) e.anim.update(dt);
        if (e.dead <= 0) { e.dead = 0; e.x = e.hx; e.z = e.hz; e.y = groundH(e.hx, e.hz) + e.fly; e.anim.play(e.fly ? 'Flying' : 'Idle', true, 0); }
        continue;
      }
      const dx = P.x - e.x, dz = P.z - e.z, dist = Math.hypot(dx, dz);
      if (Math.hypot(e.x - camPos[0], e.z - camPos[2]) > 80 && dist > 80) continue;
      e.t -= dt; e.bite = Math.max(0, e.bite - dt);
      const chase = started && dist < 8 && Math.abs(P.y - e.y) < 3 && P.inv <= 0 && Math.hypot(e.x - e.hx, e.z - e.hz) < 14;
      if (chase) { e.dir = Math.atan2(dx, dz); e.spd = e.kind === 'skull' ? 3.4 : e.kind === 'bee' ? 3.1 : 2.6; }
      else if (e.t <= 0) {
        e.t = R(1.4, 3.4); const home = Math.hypot(e.x - e.hx, e.z - e.hz) > 6;
        e.dir = home ? Math.atan2(e.hx - e.x, e.hz - e.z) : rng() * 6.28; e.spd = !home && rng() < 0.35 ? 0 : 1.4;
      }
      if (e.spd > 0) {
        const nx = e.x + Math.sin(e.dir) * e.spd * dt, nz = e.z + Math.cos(e.dir) * e.spd * dt, ng = groundH(nx, nz);
        const ok = e.fly ? ng > 0.2 : e.kind === 'crab' ? ng > 0.25 && ng < 2.8 : ng > 1.4 && Math.abs(ng - groundH(e.x, e.z)) < 0.5;
        if (ok) { e.x = nx; e.z = nz; } else { e.t = 0; e.spd = 0; }
        for (const c of colliders) { const cx = e.x - c.x, cz = e.z - c.z, d = Math.hypot(cx, cz), m = c.r + 0.45; if (d < m && d > 1e-4 && e.y < c.top) { e.x = c.x + cx / d * m; e.z = c.z + cz / d * m; } }
      }
      const g = groundH(e.x, e.z);
      e.y = e.fly ? lerp(e.y, Math.max(g, 0) + e.fly + Math.sin(time * 2.6 + e.hx) * 0.3, Math.min(1, dt * 3)) : g;
      e.yaw = angLerp(e.yaw, e.dir, Math.min(1, dt * 8));
      e.anim.play(e.bite > 0 ? 'Bite_Front' : e.fly ? 'Flying' : e.spd > 0.1 ? 'Walk' : 'Idle', !(e.bite > 0), 0.12);
      e.anim.speed = e.spd > 2 ? 1.6 : 1; e.anim.update(dt);
      /* touching: from above it's a stomp, otherwise it bites */
      /* generous stomp zone, tight bite zone */
      if (!started || dist > 1.15 + PR || P.y > e.y + ch.top + 0.6 || P.y + 1.4 < e.y) continue;
      if (P.vy < 1.5 && P.y > e.y + ch.top * 0.3) {
        e.dead = 9; e.anim.play('Death', false, 0.05); P.vy = keys.j ? 12 : 9.5; P.jumps = 1; SFX.stomp();
        burst(e.x, e.y + ch.top * 0.6, e.z, { crab: '#ff8a5c', enemy: '#7cd66a', skull: '#e9e4d8', bee: '#ffd34a' }[e.kind], 16, 4, 0.12);
        for (let k = 0; k < 3; k++) coins.push({ x: e.x + Math.cos(k * 2.1) * 1.2, y: Math.max(groundH(e.x, e.z), 0) + 1, z: e.z + Math.sin(k * 2.1) * 1.2, got: false, ox: 0, oy: 0, oz: 0 });
      } else if (P.inv <= 0 && dist < 0.45 + PR && P.y < e.y + ch.top * 0.75) { e.bite = 0.5; hurt(e.x, e.z); }
    }
  }
  /* crates slide one push at a time; they stay on the plateau and out of the cage and each other */
  function pushCrate(c, dx, dz) {
    const nx = c.x + dx, nz = c.z + dz;
    if (Math.abs(nx - TX) > 3.4 || Math.abs(nz - TZ) > 3.4) return false;
    if (Math.abs(nx - TX) < 2.96 && Math.abs(nz - TZ) < 2.96) return false;
    if (crates.some(o => o !== c && Math.abs(o.x - nx) < 1.12 && Math.abs(o.z - nz) < 1.12)) return false;
    c.x = nx; c.z = nz; P.push = 0.15;
    if (Math.random() < 0.08) burst(c.x, TY + 0.05, c.z, '#d8c8a0', 2, 0.8, 0.06);
    return true;
  }
  const pops = [];
  function hitBlock(b) {
    b.bump = 1;
    if (b.used) { sfx('lock', 0.4); return; }
    if (b.block === 'b') { b.gone = true; SFX.brick(); burst(b.x, b.y - 0.5, b.z, '#c0703f', 20, 4.5, 0.13); return; }
    if (b.block === 'h') { b.used = true; pickups.push({ x: b.x, y: b.y + 0.95, z: b.z, got: 0, once: true }); sfx('purchase', 0.45, SFX.coin); return; }
    if (--b.left <= 0) b.used = true;
    nCoins++; hudCoins.textContent = nCoins; bump(hudCoins); sfx('currency', 0.4, SFX.coin);
    pops.push({ x: b.x, y: b.y + 0.2, z: b.z, t: 0 });
  }
  function warp(p) {
    const q = p.to; P.pipeT = 0; P.pipeLock = q; SFX.pipe();
    P.x = q.x; P.z = q.z; P.y = q.y + 0.05; P.vy = 9; P.vx = P.vz = 0; P.ground = false; P.on = null; P.jumps = 1;
    camPos = [q.x + Math.sin(cam.yaw) * cam.dist, q.y + 4, q.z + Math.cos(cam.yaw) * cam.dist];
    burst(q.x, q.y + 0.4, q.z, '#7cf07a', 16, 3, 0.09);
  }
  function levelUpdate(dt) {
    /* dash pads */
    if (P.ground) for (const p of pads) if (Math.abs(P.x - p.x) < 1.15 && Math.abs(P.z - p.z) < 1.15 && Math.abs(P.y - p.y) < 0.6) {
      if (P.boost <= 0.3) { SFX.boost(); burst(P.x, P.y + 0.2, P.z, '#ffe27a', 8, 2.5, 0.07); }
      P.boost = 0.78; P.bdir = p.a;
    }
    spring.boing = Math.max(0, spring.boing - dt * 2.5);
    /* hoops */
    hoops.forEach(h => {
      if (h.t > 0) { h.t -= dt; return; }
      const dx = P.x - h.x, dy = P.y + 0.8 - h.y, dz = P.z - h.z, sa = Math.sin(h.a), ca = Math.cos(h.a);
      if (Math.abs(dx * sa + dz * ca) < 0.8 && Math.hypot(dx * ca - dz * sa, dy) < 1.2) {
        h.t = 5; P.jumps = 1; P.vy = Math.max(P.vy, 6.5); nCoins += 3; hudCoins.textContent = nCoins; bump(hudCoins);
        sfx('highlight', 0.6, SFX.coin); burst(h.x, h.y, h.z, '#ffe27a', 18, 4, 0.08);
      }
    });
    /* the temple puzzle */
    if (!solved && Math.hypot(P.x - TX, P.z - TZ) > 32) crates.forEach(c => { c.x = c.x0; c.z = c.z0; });
    let all = true;
    plates.forEach(pl => {
      const on = (P.ground && Math.abs(P.x - pl.x) < 0.75 && Math.abs(P.z - pl.z) < 0.75 && Math.abs(P.y - TY) < 0.3) || crates.some(c => Math.abs(c.x - pl.x) < 0.7 && Math.abs(c.z - pl.z) < 0.7);
      if (on !== pl.on) { pl.on = on; sfx(on ? 'clicked_in' : 'clicked_out', 0.9, () => tone(on ? 880 : 520, 0.06, 'square', 0.04)); if (on) burst(pl.x, TY + 0.2, pl.z, '#7cf07a', 8, 1.6, 0.07); }
      all = all && on;
    });
    if (all && !solved) { solved = true; templeShard.locked = false; sfx('unlock', 0.7); setTimeout(() => sfx('complete', 0.45), 500); duck(0.1, 5200); say('Click, click, click!<small>The cage sinks into the floor.</small>', 2600); }
    if (solved && gateT < 1) { gateT = Math.min(1, gateT + dt / 1.6); gates.forEach(g => { g.y = g.by - (GH + 0.05) * smooth(0, 1, gateT); if (gateT >= 1) g.gone = true; }); }
    /* spikes pop up in waves */
    spikes.forEach(s => {
      const up = ((time + s.ph) % 2.6) / 2.6 < 0.42 ? 1 : 0;
      s.up = lerp(s.up, up, Math.min(1, dt * (up ? 16 : 5)));
      if (s.up > 0.6 && Math.abs(P.x - s.x) < 0.72 && Math.abs(P.z - s.z) < 0.72 && P.y < s.y + 0.55) hurt(s.x, s.z);
    });
    /* saws */
    saws.forEach(s => { const k = Math.sin(time * s.sp); s.x = s.bx + s.ax * k; s.y = s.by; s.z = s.bz + s.az * k; if (Math.hypot(P.x - s.x, P.y + 0.75 - s.y, P.z - s.z) < 1.05) hurt(s.x, s.z); });
    /* warp pipes */
    if (P.ground && P.on && P.on.pipe) { if (P.on !== P.pipeLock) { P.pipeT += dt; if (P.pipeT > 0.55) warp(P.on); } } else { P.pipeT = 0; if (P.ground) P.pipeLock = null; }
    /* checkpoints */
    flags.forEach(f => {
      if (f.on || Math.hypot(P.x - f.x, P.z - f.z) > 1.7 || Math.abs(P.y - f.y) > 2.5) return;
      flags.forEach(o => { o.on = false; }); f.on = true; P.check = [f.x + 1.2, f.y, f.z];
      sfx('confirm', 0.5, SFX.coin); say('Checkpoint!', 1300); burst(f.x, f.y + 1.6, f.z, '#6fc9ff', 14, 3, 0.08);
    });
    blocks.forEach(b => { b.bump = Math.max(0, b.bump - dt * 5); });
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 0.55) { burst(pops[i].x, pops[i].y + 1.4, pops[i].z, '#ffe27a', 6, 2, 0.06); pops.splice(i, 1); } }
  }
  function collect(dt) {
    coins.forEach(c => {
      if (c.got) return;
      if (c.plat) { c.x = c.plat.x + c.ox; c.y = c.plat.y + c.oy; c.z = c.plat.z + c.oz; }
      if (Math.hypot(P.x - c.x, P.y + 0.8 - c.y, P.z - c.z) < 1.15) {
        c.got = true; nCoins++; hudCoins.textContent = nCoins; bump(hudCoins); SFX.coin(); burst(c.x, c.y, c.z, '#ffe27a', 6, 2.5, 0.07);
        if (nCoins % 50 === 0 && P.hearts < 3) { P.hearts++; drawHearts(); say('+1 heart!'); }
      }
    });
    pickups.forEach(h => {
      if (h.got > 0) { h.got -= dt; return; }
      if (Math.hypot(P.x - h.x, P.y + 0.8 - h.y, P.z - h.z) > 1.1) return;
      h.got = h.once ? 1e9 : 45; sfx('purchase', 0.45, SFX.coin); burst(h.x, h.y, h.z, '#ff5f7a', 14, 3, 0.09);
      if (P.hearts < 3) { P.hearts++; drawHearts(); say('+1 heart!', 1200); } else { nCoins += 5; hudCoins.textContent = nCoins; bump(hudCoins); }
    });
    shards.forEach(s => {
      if (s.got || s.locked || Math.hypot(P.x - s.x, P.y + 0.8 - s.y, P.z - s.z) > 1.5) return;
      s.got = true; nShards++; hudShards.textContent = nShards; bump(hudShards); sfx('success', 0.5, SFX.shard); burst(s.x, s.y, s.z, '#ffc93c', 30, 6, 0.13);
      if (P.hearts < 3) { P.hearts = 3; drawHearts(); }
      if (nShards === 12) win(); else say(`Sun shard ${nShards}/12!`);
    });
  }
  function win() {
    won = true; const s = Math.round((performance.now() - startTime) / 1000);
    $('winstats').innerHTML = `All 12 shards in <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b> with <b>${nCoins}</b> coins.`;
    $('win').hidden = false; duck(0.06, 7500); sfx('victory', 0.6);
    for (let k = 0; k < 6; k++) setTimeout(() => burst(P.x + R(-4, 4), P.y + R(5, 9), P.z + R(-4, 4), ['#ffc93c', '#ff6ad5', '#6fc9ff', '#5ee6b5'][k % 4], 40, 7, 0.15), k * 350);
  }
  $('again').addEventListener('click', () => { $('win').hidden = true; });

  /* ── the student: the platformer pack's rigged character in a violet hoodie, glasses and backpack ── */
  const heroA = new Anim(CHR.hero, 'Idle');
  function heroAnim(dt) {
    const sp = Math.hypot(P.vx, P.vz), A = heroA;
    let c = 'Idle', loop = true, spd = 1;
    if (P.hurtA > 0) { c = 'HitReact'; loop = false; }
    else if (!P.ground) { c = P.vy > 1.5 ? 'Jump' : 'Jump_Idle'; loop = c === 'Jump_Idle'; }
    else if (P.landT > 0 && sp < 2) { c = 'Jump_Land'; loop = false; }
    else if (sp > 4.6) { c = 'Run'; spd = clamp(sp / 7.2, 0.85, 1.9); }
    else if (sp > 0.5) { c = 'Walk'; spd = clamp(sp / 3, 0.6, 1.5); }
    else if (P.idleT > 7) { c = 'Wave'; loop = false; if (A.clip === 'Wave' && A.done) { P.idleT = 0; c = 'Idle'; loop = true; } }
    A.play(c, loop, c === 'Jump' ? 0.08 : 0.16); A.speed = spd; A.update(dt);
  }

  /* ── render ────────────────────────────────────────── */
  const SUN = norm([-0.55, 0.6, 0.42]), SUNCOL = [1.0, 0.92, 0.78], FOG = [0.8, 0.87, 0.93];
  /* butterflies hover over the flower beds */
  const BF = new Float32Array(NBF * 4);
  {
    const fl = [].concat(...['Flower_3_Group', 'Flower_4_Group', 'Bush_Common_Flowers'].map(n => { const a = KIT[n] || [], o = []; for (let i = 0; i < a.length; i += 8) o.push([a[i], a[i + 1], a[i + 2]]); return o; }));
    for (let b = 0; b < NBF; b++) { const f = fl.length ? fl[Math.floor(rng() * fl.length)] : [SPAWN[0], 2.3, SPAWN[2]]; BF.set([f[0], f[1], f[2], b % 4], b * 4); }
    if (fl.length) BF.set([SPAWN[0] + 2, groundH(SPAWN[0] + 2, SPAWN[2] - 3), SPAWN[2] - 3, 0], 0);
  }
  const AUTC = [AUT[0], groundH(AUT[0], AUT[1]), AUT[1]];
  let VP = I4(), LVP = I4(), camPos = [0, 30, 90], shadowC = [0, 0, 0], shadowExt = 100;
  function shadowCam() {
    const ext = started ? 42 : 100, c = started ? [P.x, P.y, P.z] : [0, 0, 0]; shadowC = c; shadowExt = ext;
    const view = look([c[0] + SUN[0] * 150, c[1] + SUN[1] * 150, c[2] + SUN[2] * 150], c, [0, 1, 0]);
    const tex = 2 * ext / SM, o = ap(view, c);
    const sx = Math.round(o[0] / tex) * tex - o[0], sy = Math.round(o[1] / tex) * tex - o[1];
    LVP = mul(ortho(-ext - sx, ext - sx, -ext - sy, ext - sy, 1, 320), view);
  }
  function drawList(t) {
    const L = [{ mesh: TERRAIN, m: I4(), detail: 0.1, cast: true }, { mesh: M.temple_base, m: TBASE, cast: true }];
    PROPS.forEach(p => L.push({ mesh: p, m: I4(), cast: true, occ: true, cx: p.cx, cz: p.cz, r: PCS * 0.75 }));
    platforms.forEach(p => {
      if (!p.mesh || p.gone) return;
      const bob = p.bump ? Math.sin(p.bump * Math.PI) * 0.3 : 0;
      L.push({ mesh: p.mesh, m: chain(T4(p.x, p.y + (p.oy || 0) + bob, p.z), RY(p.rot || 0), p.sc ? S4(...p.sc) : I4()), cast: true, occ: !p.block, tint: p.used ? [0.55, 0.42, 0.36] : null });
    });
    L.push({ mesh: M.lh_lamp, m: chain(T4(LH[0], LH[1], LH[2])), emit: 0.55 + 0.25 * Math.sin(t * 2) });
    plates.forEach(pl => L.push({ mesh: M[pl.on ? 'button_green' : 'button_red'], m: chain(T4(pl.x, TY - (pl.on ? 0.09 : 0), pl.z), S4(1.35)), cast: true }));
    L.push({ mesh: M.spring, m: chain(T4(spring.x, spring.y - 0.6, spring.z), RY(SPR.a), S4(2.2, 1.2 * (1 - 0.5 * Math.sin(spring.boing * Math.PI)), 2.2)), cast: true });
    hoops.forEach(h => L.push({ mesh: M.hoop, m: chain(T4(h.x, h.y - 2.25, h.z), RY(h.a), S4(1.5)), emit: h.t > 0 ? 0.55 : 0.1, cast: true }));
    saws.forEach(s => L.push({ mesh: M.saw, m: chain(T4(s.x, s.y, s.z), RY(s.a), RZ(t * 10), S4(1.3)), cast: true }));
    spikes.forEach(s => { if (Math.hypot(s.x - camPos[0], s.z - camPos[2]) < 80) L.push({ mesh: M.spiketrap, m: chain(T4(s.x, s.y - 0.45 * (1 - s.up), s.z), S4(1.4)), cast: true }); });
    flags.forEach(f => L.push({ mesh: M[f.on ? 'flag_yellow' : 'flag_blue'], m: chain(T4(f.x, f.y - 0.05, f.z), RY(f.a + (f.on ? Math.sin(t * 3) * 0.1 : 0)), S4(1.7)), cast: true }));
    L.push({ mesh: M.goal, m: chain(T4(SKY[0] - 2.4, SKY[1], SKY[2] + 2.2), RY(0.6), S4(1.3)), cast: true });
    pickups.forEach(h => { if (h.got <= 0) L.push({ mesh: M.heart, m: chain(T4(h.x, h.y + Math.sin(t * 3 + h.x) * 0.12, h.z), RY(t * 2), S4(1.8)), emit: 0.25, cast: true }); });
    pops.forEach(p => L.push({ mesh: M.coin, m: chain(T4(p.x, p.y + p.t * 5 - p.t * p.t * 4, p.z), RY(t * 14)), emit: 0.4 }));
    if (started && !(P.inv > 0 && Math.floor(t * 12) % 2))
      L.push({ mesh: CHR.hero.mesh, skin: true, bones: heroA.bones(), cast: true, m: chain(T4(P.x, P.y, P.z), RY(P.yaw + P.spin * Math.PI * 4), S4(1 + P.squash * 0.35, 1 - P.squash * 0.6, 1 + P.squash * 0.35)) });
    enemies.forEach(e => {
      if ((e.dead > 0 && e.dead < 8.45) || Math.hypot(e.x - camPos[0], e.z - camPos[2]) > 75) return;
      const sq = e.dead > 0 ? Math.max(0.15, (e.dead - 8.45) / 0.55) : 1;
      L.push({ mesh: CHR[e.kind].mesh, skin: true, bones: e.anim.bones(), cast: true, m: chain(T4(e.x, e.y, e.z), RY(e.yaw), S4(1, sq, 1)) });
    });
    coins.forEach(c => { if (!c.got && Math.hypot(c.x - camPos[0], c.z - camPos[2]) < 90) L.push({ mesh: M.coin, m: chain(T4(c.x, c.y + Math.sin(t * 3 + c.x) * 0.08, c.z), RY(t * 3 + c.z)), emit: 0.3 }); });
    shards.forEach(s => { if (!s.got) L.push({ mesh: M.shard, m: chain(T4(s.x, s.y + Math.sin(t * 2 + s.x) * 0.2, s.z), RY(t * (s.locked ? 0.5 : 1.5)), RX(Math.sin(t * 1.3 + s.z) * 0.15)), emit: s.locked ? 0.25 : 0.6 }); });
    parts.forEach(p => L.push({ mesh: M.ball, m: chain(T4(p.x, p.y, p.z), S4(p.s * Math.min(1, p.l * 3))), tint: p.col, emit: 0.75 }));
    clouds.forEach(c => L.push({ mesh: c.m, m: chain(T4(c.x, c.y, c.z), RY(c.a), S4(c.s)), emit: 0.45 }));
    return L;
  }
  const drawMesh = m => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0); };
  const fsq = () => { gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const tex = (u, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  function render(t) {
    const w = cv.width, h = cv.height, L = drawList(t);
    shadowCam();
    /* 1. shadows */
    gl.bindFramebuffer(gl.FRAMEBUFFER, smFb); gl.viewport(0, 0, SM, SM);
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    gl.useProgram(DEPTH.p); gl.uniformMatrix4fv(DEPTH.u.uLVP, false, LVP);
    L.forEach(d => {
      if (d.skin || !d.cast || (d.r && Math.hypot(d.cx - shadowC[0], d.cz - shadowC[2]) > shadowExt * 1.45 + d.r)) return;
      gl.uniformMatrix4fv(DEPTH.u.uM, false, d.m); drawMesh(d.mesh);
    });
    gl.useProgram(DEPTH_S.p); gl.uniformMatrix4fv(DEPTH_S.u.uLVP, false, LVP);
    L.forEach(d => { if (!d.skin) return; gl.uniformMatrix4fv(DEPTH_S.u.uM, false, d.m); gl.uniform3fv(DEPTH_S.u['uB[0]'], d.bones); drawMesh(d.mesh); });
    gl.useProgram(DEPTH_I.p); gl.uniformMatrix4fv(DEPTH_I.u.uLVP, false, LVP);
    const sr = shadowExt * 1.45;
    drawKits(DEPTH_I, (x, z, r) => Math.abs(x - shadowC[0]) < sr + r && Math.abs(z - shadowC[2]) < sr + r, true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    /* 2. sky */
    if (FX.ok) setupFX(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, FX.ok ? FX.ms : null); gl.viewport(0, 0, w, h);
    gl.clearColor(...FOG, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const asp = w / h, fov = asp < 1 ? 1.15 : 0.95, tgt = started ? [P.x, P.y + 1.25, P.z] : [0, 6, 0];
    VP = mul(persp(fov, asp, 0.15, 700), look(camPos, tgt, [0, 1, 0]));
    const F = norm(sub(tgt, camPos)), Rr = norm(cross(F, [0, 1, 0])), U = cross(Rr, F);
    gl.depthMask(false); gl.useProgram(SKYP.p);
    gl.uniform3fv(SKYP.u.uF, F); gl.uniform3fv(SKYP.u.uR, Rr); gl.uniform3fv(SKYP.u.uU, U); gl.uniform3fv(SKYP.u.uSun, SUN); gl.uniform3fv(SKYP.u.uFog, FOG);
    gl.uniform1f(SKYP.u.uTan, Math.tan(fov / 2)); gl.uniform1f(SKYP.u.uAsp, asp); gl.uniform1f(SKYP.u.uTime, t);
    fsq(); gl.depthMask(true);
    /* 3. lit geometry */
    const fogD = 0.000018;
    const common = pr => {
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u.uVP, false, VP); gl.uniformMatrix4fv(pr.u.uLVP, false, LVP);
      gl.uniform3fv(pr.u.uSun, SUN); gl.uniform3fv(pr.u.uCam, camPos); gl.uniform3fv(pr.u.uFog, FOG);
      if (pr.u.uSunCol) gl.uniform3fv(pr.u.uSunCol, SUNCOL);
      if (pr.u.uEye) gl.uniform3fv(pr.u.uEye, camPos);
      if (pr.u.uFocus) gl.uniform3fv(pr.u.uFocus, started ? [P.x, P.y + 1.1, P.z] : camPos);
      gl.uniform1f(pr.u.uFogD, fogD); if (pr.u.uTime) gl.uniform1f(pr.u.uTime, t);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, smTex); gl.uniform1i(pr.u.uShadow, 0);
    };
    common(LIT); gl.uniform1f(LIT.u.uWind, 1);
    const fx = F[0], fz = F[2], fl = Math.hypot(fx, fz) || 1;
    L.forEach(d => {
      if (d.skin) return;
      if (d.r) { const dx = d.cx - camPos[0], dz = d.cz - camPos[2], dd = Math.hypot(dx, dz); if (dd > d.r * 1.3 && (dx * fx + dz * fz) / (dd * fl) < -0.25) return; }
      gl.uniformMatrix4fv(LIT.u.uM, false, d.m); gl.uniform3fv(LIT.u.uTint, d.tint || [1, 1, 1]);
      gl.uniform1f(LIT.u.uEmit, d.emit || 0); gl.uniform1f(LIT.u.uDetail, d.detail || 0); gl.uniform1f(LIT.u.uOcc, d.occ && started ? 1 : 0);
      drawMesh(d.mesh);
    });
    /* 3a. the animated characters */
    common(LIT_S); gl.uniform1f(LIT_S.u.uWind, 0); gl.uniform1f(LIT_S.u.uDetail, 0); gl.uniform1f(LIT_S.u.uOcc, 0);
    L.forEach(d => {
      if (!d.skin) return;
      gl.uniformMatrix4fv(LIT_S.u.uM, false, d.m); gl.uniform3fv(LIT_S.u.uTint, d.tint || [1, 1, 1]); gl.uniform1f(LIT_S.u.uEmit, d.emit || 0);
      gl.uniform3fv(LIT_S.u['uB[0]'], d.bones); drawMesh(d.mesh);
    });
    /* 3b. the nature kit, instanced and culled to the view */
    common(LIT_I); gl.uniform1f(LIT_I.u.uWind, 1); gl.uniform1f(LIT_I.u.uOcc, started ? 1 : 0); gl.uniform3fv(LIT_I.u.uTint, [1, 1, 1]); gl.uniform1f(LIT_I.u.uEmit, 0); gl.uniform1f(LIT_I.u.uDetail, 0);
    const cosH = Math.cos(Math.atan(Math.tan(fov / 2) * Math.max(asp, 1)) + 0.35);
    drawKits(LIT_I, (x, z, r, k) => {
      const dx = x - camPos[0], dz = z - camPos[2], dd = Math.hypot(dx, dz);
      if (dd > k.far + r) return false;
      return dd < r * 1.5 + 4 || (dx * fx + dz * fz) / (dd * fl) > cosH - r / dd;
    }, false);
    /* 4. grass near the camera */
    common(GRASS);
    gl.uniform1f(GRASS.u.uFar, GRASS_FAR); gl.uniform3fv(GRASS.u.uPlayer, started ? [P.x, P.y, P.z] : [0, -99, 0]);
    grass.forEach(g => {
      const dx = g.cx - camPos[0], dz = g.cz - camPos[2], d = Math.hypot(dx, dz);
      if (d > GRASS_FAR + CS * 0.75) return;
      if (d > CS && (dx * fx + dz * fz) / (d * fl) < -0.35) return;
      gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, g.n);
    });
    /* 5. butterflies and falling leaves */
    gl.useProgram(FLY.p); gl.uniformMatrix4fv(FLY.u.uVP, false, VP); gl.uniform1f(FLY.u.uTime, t); gl.uniform4fv(FLY.u['uB[0]'], BF);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, NBF * 12);
    const px = h / (2 * Math.tan(fov / 2));
    gl.useProgram(MOTES.p); gl.uniformMatrix4fv(MOTES.u.uVP, false, VP); gl.uniform3fv(MOTES.u.uCam, camPos); gl.uniform1f(MOTES.u.uTime, t); gl.uniform1f(MOTES.u.uPx, px);
    if (Math.hypot(camPos[0] - AUTC[0], camPos[2] - AUTC[2]) < 80) { gl.uniform1f(MOTES.u.uMode, 1); gl.uniform3fv(MOTES.u.uCtr, AUTC); gl.drawArrays(gl.POINTS, 0, COARSE ? 90 : 160); }
    /* 6. water */
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    common(WATER); gl.uniform1f(WATER.u.uHalf, HALF);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.uniform1i(WATER.u.uDepth, 1);
    drawMesh(WATERM);
    /* 7. light beams over the shards, and drifting pollen */
    gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(BEAM.p);
    gl.uniformMatrix4fv(BEAM.u.uVP, false, VP); gl.uniform3fv(BEAM.u.uColor, [1, 0.8, 0.35]);
    gl.uniform1f(BEAM.u.uA, 0.16 + Math.sin(t * 2) * 0.03);
    shards.forEach(s => { if (s.got) return; gl.uniformMatrix4fv(BEAM.u.uM, false, T4(s.x, s.y - 1, s.z)); drawMesh(BEAMM); });
    gl.useProgram(MOTES.p); gl.uniform1f(MOTES.u.uMode, 0); gl.drawArrays(gl.POINTS, 0, COARSE ? 150 : 280);
    gl.disable(gl.BLEND); gl.depthMask(true);
    if (!FX.ok) return;
    /* 8. post: resolve, bloom, god rays, grade */
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FX.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, FX.rs);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    const sc = mul(VP, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, camPos[0] + SUN[0] * 500, camPos[1] + SUN[1] * 500, camPos[2] + SUN[2] * 500, 1]);
    const sw = sc[15], sun = sw > 0 ? [sc[12] / sw * 0.5 + 0.5, sc[13] / sw * 0.5 + 0.5] : [0.5, 2];
    const edge = Math.max(Math.abs(sun[0] - 0.5), Math.abs(sun[1] - 0.5));
    const rayAmt = sw > 0 ? 0.32 * smooth(1.3, 0.55, edge) * smooth(0.05, 0.4, F[0] * SUN[0] + F[1] * SUN[1] + F[2] * SUN[2]) : 0;
    gl.viewport(0, 0, FX.qw, FX.qh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, FX.f0); gl.useProgram(PRE.p);
    tex(PRE.u.uC, 3, FX.col); tex(PRE.u.uD, 4, FX.dep); gl.uniform2fv(PRE.u.uSunUV, sun); gl.uniform1f(PRE.u.uAsp, asp); fsq();
    gl.bindFramebuffer(gl.FRAMEBUFFER, FX.f2); gl.useProgram(RAYS.p);
    tex(RAYS.u.uQ, 3, FX.q0); gl.uniform2fv(RAYS.u.uSunUV, sun); fsq();
    gl.useProgram(BLUR.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, FX.f1); tex(BLUR.u.uQ, 3, FX.q0); gl.uniform2f(BLUR.u.uDir, 1.5 / FX.qw, 0); fsq();
    gl.bindFramebuffer(gl.FRAMEBUFFER, FX.f0); tex(BLUR.u.uQ, 3, FX.q1); gl.uniform2f(BLUR.u.uDir, 0, 1.5 / FX.qh); fsq();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.useProgram(COMP.p);
    tex(COMP.u.uC, 3, FX.col); tex(COMP.u.uB, 4, FX.q0); tex(COMP.u.uR, 5, FX.q2); gl.uniform1f(COMP.u.uRay, rayAmt); fsq();
    gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST);
  }

  /* ── camera ────────────────────────────────────────── */
  function updateCam(dt, t) {
    if (!started) {
      const a = t * 0.06;
      camPos = [Math.sin(a) * 92, 30, Math.cos(a) * 92];
      return;
    }
    if (keys.q) cam.yaw += 1.8 * dt; if (keys.e) cam.yaw -= 1.8 * dt;
    if (P.boost > 0 && look_.id === null) cam.yaw = angLerp(cam.yaw, P.yaw + Math.PI, Math.min(1, dt * 3.5));
    const tgt = [P.x, P.y + 1.25, P.z];
    let want = [tgt[0] + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist, tgt[1] + Math.sin(cam.pitch) * cam.dist, tgt[2] + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist];
    /* pull in if the hillside is in the way */
    for (let k = 1; k <= 8; k++) {
      const f = k / 8, x = lerp(tgt[0], want[0], f), y = lerp(tgt[1], want[1], f), z = lerp(tgt[2], want[2], f);
      if (y < groundH(x, z) + 0.4) { want = [lerp(tgt[0], want[0], f - 0.12), Math.max(groundH(x, z) + 0.8, lerp(tgt[1], want[1], f - 0.12)), lerp(tgt[2], want[2], f - 0.12)]; break; }
    }
    const k = Math.min(1, dt * 9);
    camPos = [lerp(camPos[0], want[0], k), lerp(camPos[1], want[1], k), lerp(camPos[2], want[2], k)];
    camPos[1] = Math.max(camPos[1], groundH(camPos[0], camPos[2]) + 0.5, 0.6);
  }

  /* ── loop ──────────────────────────────────────────── */
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, COARSE ? 1.5 : 2) * qScale;
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  }
  let qScale = 1, perfMs = 0, perfN = 0;   /* drops the render resolution on devices that can't keep up */
  addEventListener('resize', resize); resize();
  try { setupFX(cv.width, cv.height); } catch (e) { FX.ok = false; }
  let last = performance.now(), talkNow = null;
  const TALK = [
    { x: TUR[0], z: TUR[2], r: 4, who: 'Old Shellby', say: () => nShards >= 12 ? 'You did it! The sun is whole again. Feel free to keep wandering.' :
      `Ah, a student! The sun broke into twelve shards. Follow the golden beams. Race the speedway to the east, climb the floating steps behind the hill, solve the temple's riddle, and bonk every ? block you see. ${12 - nShards} still out there.` },
    { x: TSIGN[0], z: TSIGN[2], r: 3.2, who: 'Temple riddle', say: () => solved ? 'The cage is open. The shard is yours.' : 'Three plates, one shard. Hold all three down at once. The crates are heavy, but they listen.' },
    { x: speedAt(0)[0], z: speedAt(0)[1], r: 4.5, who: 'Speedway', say: () => 'Run over the arrow pads to dash. The spring at the end throws you skyward: fly through the hoops, each one gives your double jump back.' },
    { x: pipes[0].x, z: pipes[0].z, r: 3.2, who: 'Warp pipe', say: () => 'Stand on top for a moment to pop out in the deep forest.' }
  ];
  function frame(now) {
    const raw = now - last, dt = Math.min(0.033, raw / 1000); last = now; time += dt;
    if (raw < 200) { perfMs += raw; if (++perfN === 90) { if (perfMs / perfN > 24 && qScale > 0.62) { qScale *= 0.85; resize(); } perfMs = perfN = 0; } }
    movePlatforms(time);
    if (started) {
      physics(dt); levelUpdate(dt); collect(dt); heroAnim(dt);
      let tk = null; for (const k of TALK) if (Math.hypot(P.x - k.x, P.z - k.z) < k.r) tk = k;
      if (tk !== talkNow) {
        if (tk) { bubble.innerHTML = `<b>${tk.who}</b>${tk.say()}`; sfx('menu_open', 0.35); } else sfx('menu_close', 0.3);
        talkNow = tk; bubble.hidden = !tk;
      }
      /* compass to the nearest shard */
      let best = null, bd = 1e9;
      shards.forEach(s => { if (!s.got) { const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < bd) { bd = d; best = s; } } });
      if (best) {
        const a = Math.atan2(best.x - P.x, best.z - P.z), relA = a - (cam.yaw + Math.PI);
        arrow.style.transform = `rotate(${-relA}rad)`; distEl.textContent = Math.round(bd) + ' m';
      } else distEl.textContent = 'all found!';
    }
    enemiesUpdate(dt);
    clouds.forEach(c => { c.x += c.v * dt; if (c.x > 170) c.x = -170; });
    parts.forEach(p => { p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.l -= dt; });
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].l <= 0) parts.splice(i, 1);
    updateCam(dt, time);
    render(time);
    requestAnimationFrame(frame);
  }
  function start() {
    if (started) return;
    started = true; startTime = performance.now(); audioOn();
    if (innerWidth < innerHeight) cam.dist = 10.5;
    $('intro').hidden = true; $('hud').hidden = false;
    if (matchMedia('(pointer: coarse)').matches) $('touch').hidden = false;
    cam.yaw = 0.15; camPos = [P.x + 4, P.y + 6, P.z + 12];
    say('Find the 12 sun shards!<small>Talk to the old turtle for a hint.</small>', 3200);
  }
  startBtn.addEventListener('click', start);
  startBtn.disabled = false; startBtn.textContent = 'Play';
  window.__isle = { step: (dt, n = 1) => { for (let i = 0; i < n; i++) { time += dt; movePlatforms(time); physics(dt); levelUpdate(dt); collect(dt); enemiesUpdate(dt); } }, keys, plates, crates, gates, enemies, blocks, pipes, hoops, pads, spring, skyChain, spikes, flags, speedAt, TEMPLE, heroA, get solved() { return solved; }, grassN: grass.reduce((a, g) => a + g.n, 0), tris: { terrain: TERRAIN.n / 3, props: PROPS.reduce((a, p) => a + p.n / 3, 0) }, kit: Object.fromEntries(KITS.map(k => [k.name, k.data.length / 8])), fx: () => FX.ok, P, shards, platforms, groundH, LH, SKY, ISLET, cam, get started() { return started; } };
  requestAnimationFrame(t => { last = t; frame(t); });
})();
