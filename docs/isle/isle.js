/* ═══════════════════════════════════════════════════════════
   TINY ISLE — a pocket open world in raw WebGL2.
   Soft models sculpted in Blender (tools/isle/build_models.py) · painterly soft-toon lighting
   wind-swept instanced grass · camera-following shadow map · shaded water · third-person platforming
═══════════════════════════════════════════════════════════ */
(async () => {
  'use strict';
  const cv = document.getElementById('gl');
  const gl = cv.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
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
    const dv = new DataView(buf), td = new TextDecoder(), out = {};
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
      const v = new Float32Array(nv * 10);
      for (let i = 0; i < nv; i++) {
        for (let a = 0; a < 3; a++) { v[i * 10 + a] = f[3 + a] + (P[i * 3 + a] + 32768) * f[6 + a]; v[i * 10 + 3 + a] = Nn[i * 4 + a] / 127; }
        for (let a = 0; a < 4; a++) v[i * 10 + 6 + a] = C[i * 4 + a] / 255;
      }
      out[name] = { pivot: [f[0], f[1], f[2]], v, idx, nv };
    }
    return out;
  }
  let MD;
  try { MD = parseModels(await (await fetch('isle.bin')).arrayBuffer()); }
  catch (e) { startBtn.textContent = 'Could not load the island'; console.error(e); return; }

  /* mesh builder: interleaved pos3 nor3 rgba (alpha = how much the vertex sways in the wind) */
  class MB {
    constructor() { this.v = []; this.i = []; }
    vert(p, n, c, s = 0) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], s); return this.v.length / 10 - 1; }
    add(md, m = null, tint = null, sway = 1) {
      const base = this.v.length / 10, v = md.v;
      for (let k = 0; k < md.nv; k++) {
        const o = k * 10; let p = [v[o], v[o + 1], v[o + 2]], n = [v[o + 3], v[o + 4], v[o + 5]];
        if (m) { p = ap(m, p); n = norm([m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]]); }
        const c = tint ? [v[o + 6] * tint[0], v[o + 7] * tint[1], v[o + 8] * tint[2]] : [v[o + 6], v[o + 7], v[o + 8]];
        this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], v[o + 9] * sway);
      }
      for (let k = 0; k < md.idx.length; k++) this.i.push(base + md.idx[k]);
      return this;
    }
  }

  /* ── GL plumbing ───────────────────────────────────── */
  function upload(vData, iData) {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    const verts = vData instanceof Float32Array ? vData : new Float32Array(vData);
    const n = verts.length / 10, idx = n > 65535 ? new Uint32Array(iData) : new Uint16Array(iData);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: idx.length, type: n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  }
  const uploadMB = b => upload(b.v, b.i);
  const uploadMD = md => upload(md.v, md.idx);
  const M = {}; for (const k in MD) M[k] = uploadMD(MD[k]);
  function program(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => {
      const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\n' + src); gl.compileShader(s);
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
  /* soft-toon lighting: a wide, gentle terminator, cool blue shade, warm sun and a sunny rim */
  const LIT = program(`
    layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol;
    uniform mat4 uVP, uM, uLVP; uniform float uTime, uWind;
    out vec3 vN, vW; out vec4 vC, vL;
    void main() {
      vec4 w = uM * vec4(aPos, 1.0);
      float s = aCol.a * uWind;
      if (s > 0.0) { float ph = uTime * 1.6 + w.x * 0.33 + w.z * 0.27; w.xyz += vec3(sin(ph), 0.35 * sin(ph * 1.3 + 1.7), cos(ph * 0.8 + w.y * 0.6)) * 0.07 * s; }
      vN = normalize(mat3(uM) * aNor); vC = aCol; vW = w.xyz;
      vL = uLVP * vec4(w.xyz + vN * 0.05, 1.0);
      gl_Position = uVP * w;
    }`, COMMON_FS + `
    in vec3 vN, vW; in vec4 vC, vL;
    uniform vec3 uSunCol, uCam, uTint; uniform float uEmit, uDetail;
    out vec4 o;
    void main() {
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      vec3 col = vC.rgb * uTint;
      if (uDetail > 0.0) { float d = vn(vW.xz * 0.7) * 0.55 + vn(vW.xz * 2.9) * 0.3 + vn(vW.xz * 9.0) * 0.15; col *= mix(1.0 - uDetail, 1.0 + uDetail, d); }
      vec3 v = normalize(uCam - vW);
      float sh = shadowAt(vL);
      float lit = smoothstep(-0.12, 0.42, dot(n, uSun)) * sh;
      vec3 shade = mix(vec3(0.46, 0.52, 0.76), vec3(0.62, 0.7, 0.92), n.y * 0.5 + 0.5);
      vec3 c = col * mix(shade, uSunCol * 1.2, lit);
      float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      c += rim * (0.1 + 0.45 * max(dot(-v, uSun), 0.0)) * vec3(1.0, 0.95, 0.8) * (0.35 + 0.65 * sh);
      c = mix(c, col * 1.25, uEmit);
      o = vec4(aerial(c, vW, uCam), 1.0);
    }`);
  const DEPTH = program(`
    layout(location=0) in vec3 aPos; uniform mat4 uLVP, uM;
    void main() { gl_Position = uLVP * uM * vec4(aPos, 1.0); }`, `out vec4 o; void main() { o = vec4(1.0); }`);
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

  /* ── the island's shape ────────────────────────────── */
  const HALF = 100, N = 200, CELL = 2 * HALF / N;
  const gauss = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (s * s));
  const SPAWN = [2, 0, 48], TEMPLE = [-32, 9, 18], PEAKC = [24, -22], ISLET = [82, 36];
  function shape(x, z) {
    const r = Math.hypot(x * 1.04, z * 0.96);
    const coast = 64 + (fbm(x * 0.022 + 11, z * 0.022 + 3) - 0.5) * 28;
    const land = (coast - r) / 16;
    let h = land > 0 ? 1.1 + Math.min(land, 1.7) * 2.4 : Math.max(land * 9, -7);
    const inland = smooth(0, 1.3, land);
    h += (fbm(x * 0.045, z * 0.045) - 0.38) * 11 * inland;
    h += 27 * gauss(x, z, PEAKC[0], PEAKC[1], 17) * inland + 7 * gauss(x, z, 36, -6, 9) * inland + 5 * gauss(x, z, -44, -12, 13) * inland;
    const pw = smooth(15, 9.5, Math.hypot(x - TEMPLE[0], z - TEMPLE[2])); h = lerp(h, TEMPLE[1], pw);
    const sw = smooth(13, 5, Math.hypot(x - SPAWN[0], z - SPAWN[2])); h = lerp(h, 2.3, sw);
    h = Math.max(h, -7 + 10.8 * gauss(x, z, ISLET[0], ISLET[1], 8.5));
    if (h > 2.5) h += (Math.round(h / 2.4) * 2.4 - h) * 0.12;
    return h;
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
    [[SPAWN[0] + 6, SPAWN[2]], [shoreP[0], shoreP[1]]],
    [[SPAWN[0] - 4, SPAWN[2] - 2], [LH[0] + 6, LH[2] + 2]]
  ];
  function pathAmt(x, z) {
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
    g1: hex('#9fcf58'), g2: hex('#68b046'), g3: hex('#428e3d'), dry: hex('#c2c463'), high: hex('#7aa65d'),
    sand: hex('#f0dba2'), wet: hex('#cdb985'), rock: hex('#a29b8e'), rock2: hex('#878b98'), snow: hex('#f4f7ff'), dirt: hex('#c8b287')
  };
  function groundCol(x, z, h, ny) {
    if (h < 0.15) return mix3(C.wet, hex('#a89870'), clamp(-h / 5, 0, 1));
    let c = mix3(C.g2, C.g1, smooth(0.38, 0.66, fbm(x * 0.03, z * 0.03)));
    c = mix3(c, C.g3, smooth(0.55, 0.75, fbm(x * 0.08 + 7, z * 0.08)) * 0.55);
    c = mix3(c, C.dry, smooth(0.6, 0.78, fbm(x * 0.05 + 3, z * 0.05 + 9)) * 0.45);
    c = mix3(c, C.high, smooth(11, 21, h));
    c = mix3(c, C.dirt, pathAmt(x, z) * 0.75 * smooth(1.4, 2.0, h));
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

  /* temple: a ring of pillars on the plateau */
  place('temple_base', TEMPLE[0], TEMPLE[1] + 0.3, TEMPLE[2]);
  platforms.push({ x: TEMPLE[0], y: TEMPLE[1] + 0.9, z: TEMPLE[2], hx: 1.45, hz: 1.45, th: 0.6, fixed: true });
  platforms.push({ x: TEMPLE[0], y: TEMPLE[1] + 0.3, z: TEMPLE[2], hx: 5.2, hz: 5.2, th: 0.9, fixed: true });
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2, px = TEMPLE[0] + Math.cos(a) * 6, pz = TEMPLE[2] + Math.sin(a) * 6, tall = k % 3 !== 2, h = tall ? 4.4 : 1.6;
    place(tall ? 'pillar_tall' : 'pillar_broken', px, TEMPLE[1] + 0.3, pz, 1, a + k);
    colliders.push({ x: px, z: pz, r: 0.6, top: TEMPLE[1] + 0.3 + h + (tall ? 0.35 : 0) });
    if (tall) platforms.push({ x: px, y: TEMPLE[1] + 0.65 + h, z: pz, hx: 0.7, hz: 0.7, th: 0.4, fixed: true });
  }

  /* lighthouse on the western shore, door facing inland */
  place('lighthouse', LH[0], LH[1], LH[2], 1, Math.atan2(-LH[0], -LH[2]));
  colliders.push({ x: LH[0], z: LH[2], r: 1.75, top: LH[1] + lhH }, { x: LH[0], z: LH[2], r: 0.95, top: LH[1] + lhH + 3, bottom: LH[1] + lhH + 0.3 });
  platforms.push({ x: LH[0], y: LH[1] + lhH + 0.35, z: LH[2], hx: 1.9, hz: 1.9, th: 0.4, fixed: true });
  for (let k = 0; k < 6; k++) {
    const a = 3.55 + Math.PI - 0.7 + k * 0.95, r = 3.6;
    platforms.push({ x: LH[0] + Math.cos(a) * r, y: LH[1] + 1.6 + k * 1.6, z: LH[2] + Math.sin(a) * r, hx: 0.9, hz: 0.9, th: 0.5, kind: 'stone' });
  }

  /* sky island, reached by a staircase of floating platforms (some move) */
  for (let k = 0; k < 7; k++) {
    const t = (k + 1) / 8, x = lerp(SKYBASE[0], SKY[0], t) + Math.sin(k * 1.9) * 3.5, z = lerp(SKYBASE[2], SKY[2], t);
    platforms.push({ x, y: SKYBASE[1] + 1.5 + k * 2.05, z, hx: 1.3, hz: 1.3, th: 0.7, kind: 'grass',
      move: k % 3 === 1 ? { ax: 2.6, az: 0, ay: 0, sp: 0.9 + k * 0.05 } : k % 3 === 2 ? { ax: 0, az: 0, ay: 1.1, sp: 1.2 } : null });
  }
  platforms.push({ x: SKY[0], y: SKY[1], z: SKY[2], hx: 5, hz: 5, th: 1.2, kind: 'island' });

  /* stepping stones out to the islet */
  {
    const len = Math.hypot(ISLET[0] - shoreP[0], ISLET[1] - shoreP[1]), steps = Math.floor((len - 5) / 2.8);
    for (let k = 1; k <= steps; k++) {
      const t = k * 2.8 / len, x = lerp(shoreP[0], ISLET[0], t) + Math.sin(k * 2.1) * 0.7, z = lerp(shoreP[1], ISLET[1], t) + Math.cos(k * 1.7) * 0.7;
      platforms.push({ x, y: 0.45, z, hx: 0.85, hz: 0.85, th: 3, kind: 'pillar', move: k % 3 === 0 ? { ax: 0, az: 0, ay: 0.35, sp: 1.6 } : null, bob: true });
    }
  }

  /* sun shards */
  const shards = [];
  const peak = (() => { let best = [PEAKC[0], 0, PEAKC[1]]; for (let z = PEAKC[1] - 10; z < PEAKC[1] + 10; z += 0.5) for (let x = PEAKC[0] - 10; x < PEAKC[0] + 10; x += 0.5) { const h = groundH(x, z); if (h > best[1]) best = [x, h, z]; } return best; })();
  const addShard = (x, y, z) => { shards.push({ x, y, z, got: false }); keep(x, z, 2.5); };
  addShard(peak[0], peak[1] + 1.3, peak[2]);
  addShard(TEMPLE[0], TEMPLE[1] + 2.3, TEMPLE[2]);
  addShard(LH[0] + Math.cos(0.4) * 1.45, LH[1] + lhH + 1.4, LH[2] + Math.sin(0.4) * 1.45);
  addShard(SKY[0], SKY[1] + 1.4, SKY[2]);
  addShard(ISLET[0], groundH(ISLET[0], ISLET[1]) + 1.3, ISLET[1]);
  [[-52, 14], [46, 22], [8, 6], [-16, 30], [50, -34], [-36, -44], [30, 48]].forEach(([x, z]) => {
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

  /* nature: lush round trees in the lowlands, pines up the hills, palms on the beach */
  let trees = 0;
  for (let k = 0; k < 1100 && trees < 170; k++) {
    const x = R(-75, 75), z = R(-75, 75), h = groundH(x, z);
    if (h < 1.9 || h > 21 || slopeY(x, z) < 0.86 || !clear(x, z, 1.8) || pathAmt(x, z) > 0.05) continue;
    const dense = fbm(x * 0.05 + 40, z * 0.05);
    if (dense < 0.47 && rng() > 0.15) continue;
    const s = R(0.78, 1.18), pine = h > 9 || rng() < 0.22;
    place(pine ? (rng() < 0.5 ? 'pine_0' : 'pine_1') : (rng() < 0.55 ? 'tree_0' : 'tree_1'), x, h - 0.1, z, s, rng() * 6.28, mix3([1, 1, 1], [1.08, 1.05, 0.9], rng()));
    colliders.push({ x, z, r: 0.42 * s, top: h + (pine ? 5 : 5.6) * s }); keep(x, z, pine ? 1.6 : 2.4); trees++;
  }
  place('palm', ISLET[0] + 1.8, groundH(ISLET[0] + 1.8, ISLET[1] - 1) - 0.1, ISLET[1] - 1, 1, 2.2);
  colliders.push({ x: ISLET[0] + 1.8, z: ISLET[1] - 1, r: 0.35, top: 6 });
  for (let k = 0; k < 14; k++) {
    const a = rng() * 6.28, r = R(56, 70), x = Math.cos(a) * r, z = Math.sin(a) * r, h = groundH(x, z);
    if (h > 1.3 && h < 2.6 && clear(x, z, 1.5)) { place('palm', x, h - 0.1, z, R(0.85, 1.1), a + Math.PI); colliders.push({ x, z, r: 0.35, top: h + 5 }); keep(x, z, 1.5); }
  }
  for (let k = 0; k < 90; k++) {
    const x = R(-80, 80), z = R(-80, 80), h = groundH(x, z), s = R(0.5, 1.6);
    if (h < -1.5 || !clear(x, z, s) || pathAmt(x, z) > 0.2) continue;
    place('rock_' + (k % 3), x, h - 0.15 * s, z, s, rng() * 6.28, null, 0);
    if (s > 0.9) colliders.push({ x, z, r: s * 0.85, top: h + s * 0.6 });
    keep(x, z, s);
  }
  for (let k = 0; k < 300; k++) {
    const x = R(-72, 72), z = R(-72, 72), h = groundH(x, z);
    if (h < 1.9 || h > 18 || slopeY(x, z) < 0.85 || !clear(x, z, 0.8) || pathAmt(x, z) > 0.1) continue;
    if (k % 5 === 0) place('mushroom', x, h - 0.02, z, R(0.8, 1.5), rng() * 6.28, null, 0);
    else if (k % 2) place('bush_' + (k % 4 === 1 ? 1 : 0), x, h - 0.1, z, R(0.8, 1.4), rng() * 6.28);
    else { for (let f = 0; f < 6; f++) { const fx = x + R(-1.2, 1.2), fz = z + R(-1.2, 1.2); place('flower_' + (k + f) % 4, fx, groundH(fx, fz) - 0.03, fz, R(0.9, 1.3), rng() * 6.28); } }
    keep(x, z, 0.6);
  }
  const PROPS = propChunks.map((b, k) => b.v.length ? Object.assign(uploadMB(b), { cx: -HALF + (k % PC + 0.5) * PCS, cz: -HALF + (Math.floor(k / PC) + 0.5) * PCS }) : null).filter(Boolean);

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
  platforms.forEach(p => {
    if (p.fixed) return;
    if (p.kind === 'island') {
      const b = new MB().add(MD.sky_island).add(MD.tree_2, chain(T4(2.6, -0.1, -1.8), S4(0.95)));
      for (let k = 0; k < 16; k++) { const a = rng() * 6.28, r = R(1.2, 4.6); b.add(MD['flower_' + k % 4], chain(T4(Math.cos(a) * r, -0.03, Math.sin(a) * r), RY(a))); }
      b.add(MD.bush_1, T4(-2.8, -0.1, 2.2)); b.add(MD.rock_0, chain(T4(-3.2, -0.2, -1.8), S4(0.7)), null, 0);
      p.mesh = uploadMB(b);
    } else p.mesh = M[p.kind === 'grass' ? 'plat_grass' : p.kind === 'pillar' ? 'plat_pillar' : 'plat_stone'];
    p.bx = p.x; p.by = p.y; p.bz = p.z; p.dx = p.dy = p.dz = 0; p.rot = rng() * 6.28;
  });
  if (platforms.find(p => p.kind === 'island')) colliders.push({ x: SKY[0] + 2.6, z: SKY[2] - 1.8, r: 0.35, top: SKY[1] + 5, bottom: SKY[1] - 0.5 });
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
  shards.forEach(s => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, x = s.x + Math.cos(a) * 3, z = s.z + Math.sin(a) * 3; const h = Math.max(groundH(x, z), s.y - 1.3); if (h > 0.4) coins.push({ x, y: h + 0.9, z }); } });
  platforms.forEach(p => { if (!p.fixed && p.kind !== 'island') coins.push({ x: p.x, y: p.y + 1.1, z: p.z, plat: p }); });
  coins.forEach(c => { c.got = false; c.ox = c.plat ? c.x - c.plat.x : 0; c.oy = c.plat ? c.y - c.plat.y : 0; c.oz = c.plat ? c.z - c.plat.z : 0; });

  const slimes = [];
  const addSlime = (x, z) => { const h = groundH(x, z); if (h > 1.2) slimes.push({ x, z, y: h, hx: x, hz: z, vy: 0, t: R(0.2, 1.5), dir: rng() * 6.28, sq: 0, kind: slimes.length % 3, dead: 0, ground: true }); };
  shards.slice(5).forEach(s => { addSlime(s.x + 3.5, s.z + 1); addSlime(s.x - 2.5, s.z - 3); });
  for (let k = 0; k < 10; k++) { const a = rng() * 6.28, r = R(15, 55); addSlime(Math.cos(a) * r, Math.sin(a) * r); }

  const P = { x: SPAWN[0], y: groundH(SPAWN[0], SPAWN[2]), z: SPAWN[2], vx: 0, vy: 0, vz: 0, yaw: Math.PI, ground: true, jumps: 0, on: null,
    hearts: 3, inv: 0, safe: [SPAWN[0], 3, SPAWN[2]], walk: 0, spin: 0, squash: 0, hurtT: 0, run: 0, air: 0 };
  let nShards = 0, nCoins = 0, started = false, won = false, startTime = 0, time = 0;
  const cam = { yaw: 0, pitch: 0.36, dist: 8.5, x: 0, y: 30, z: 90 };
  const parts = [];

  /* ── audio ─────────────────────────────────────────── */
  let ac = null, muted = localStorage.getItem('isle-mute') === '1', musicT = null, step = 0;
  function tone(f, d, type = 'triangle', vol = 0.08, slide = 0, delay = 0) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), v = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(v).connect(ac.destination); o.start(t); o.stop(t + d + 0.05);
  }
  const SFX = {
    jump: () => tone(330, 0.18, 'square', 0.04, 1.9), jump2: () => tone(440, 0.22, 'square', 0.04, 2.1),
    coin: () => { tone(1318, 0.08, 'square', 0.035); tone(1760, 0.2, 'square', 0.035, 0, 0.07); },
    shard: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.09, 0, i * 0.08)),
    stomp: () => { tone(200, 0.15, 'square', 0.07, 0.5); tone(600, 0.1, 'triangle', 0.06, 1.5, 0.05); },
    hurt: () => tone(300, 0.35, 'sawtooth', 0.05, 0.4), splash: () => tone(200, 0.4, 'sine', 0.08, 0.3), land: () => tone(120, 0.06, 'sine', 0.06)
  };
  /* a gentle pentatonic loop */
  const MEL = [0, 2, 4, 7, 4, 2, 9, 7, 0, 4, 7, 9, 12, 9, 7, 4, 2, 4, 7, 4, 9, 7, 4, 2, 0, 2, 4, 2, -3, 0, 2, -1];
  const BASS = [0, 0, -5, -5, -3, -3, -7, -7];
  function music() {
    if (!ac || muted) return;
    const n = MEL[step % 32];
    if (step % 2 === 0 || rng() < 0.4) tone(523.25 * Math.pow(2, n / 12), 0.32, 'triangle', 0.035);
    if (step % 4 === 0) tone(130.8 * Math.pow(2, BASS[(step >> 2) % 8] / 12), 0.9, 'sine', 0.06);
    step++;
  }
  function audioOn() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } }
    if (ac.state === 'suspended') ac.resume();
    if (!musicT) musicT = setInterval(music, 240);
  }
  const sndBtn = $('snd');
  const showSnd = () => sndBtn.setAttribute('aria-pressed', muted);
  sndBtn.addEventListener('click', () => { muted = !muted; localStorage.setItem('isle-mute', muted ? '1' : '0'); showSnd(); audioOn(); });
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
    P.hearts--; P.inv = 1.6; SFX.hurt(); drawHearts();
    const dx = P.x - fromX, dz = P.z - fromZ, l = Math.hypot(dx, dz) || 1;
    P.vx = dx / l * 9; P.vz = dz / l * 9; P.vy = 6; P.ground = false;
    if (P.hearts <= 0) setTimeout(respawn, 600, true);
  }
  function respawn(full) {
    const s = full ? [SPAWN[0], 0, SPAWN[2]] : P.safe;
    P.x = s[0]; P.z = s[2]; P.y = Math.max(groundH(s[0], s[2]), s[1]) + 0.5; P.vx = P.vy = P.vz = 0; P.on = null;
    if (full) { P.hearts = 3; say('Ouch!<small>Back to the meadow. Your shards are safe.</small>'); }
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
    const speed = wet ? 4.2 : 7.2, wx = (rx * ix + fx * iz) * speed, wz = (rz * ix + fz * iz) * speed;
    const acc = P.ground ? 14 : 4.5;
    if (P.hurtT <= 0 || P.ground) { P.vx = lerp(P.vx, wx, Math.min(1, acc * dt)); P.vz = lerp(P.vz, wz, Math.min(1, acc * dt)); }
    if (Math.hypot(wx, wz) > 0.5) { const ty = Math.atan2(wx, wz); let d = ty - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, 12 * dt); }
    P.walk += Math.hypot(P.vx, P.vz) * dt * 1.55;
    if (jumpQ) {
      if (P.ground || P.coyote > 0) { P.vy = 9.2; P.ground = false; P.jumps = 1; P.coyote = 0; SFX.jump(); P.squash = -0.2; burst(P.x, P.y + 0.1, P.z, '#ffffff', 5, 1.5, 0.08); }
      else if (P.jumps < 2) { P.vy = 8.4; P.jumps = 2; P.spin = 1; SFX.jump2(); burst(P.x, P.y + 0.4, P.z, '#ffe27a', 8, 2, 0.08); }
    }
    jumpQ = false;
    P.vy -= (keys.j && P.vy > 0 ? 19 : 30) * dt;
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
      const ex = p.hx + PR * 0.6, ez = p.hz + PR * 0.6;
      if (Math.abs(P.x - p.x) > ex || Math.abs(P.z - p.z) > ez) return;
      if (prevY >= p.y - 0.35 - Math.max(0, -(p.dy || 0)) && P.y <= p.y + 0.05 && P.vy <= 0.5) { if (p.y > support) { support = p.y; on = p; } }
      else if (P.y < p.y - 0.35 && P.y + 1.4 > p.y - p.th) {
        const px = ex - Math.abs(P.x - p.x), pz = ez - Math.abs(P.z - p.z);
        if (px < pz) P.x += Math.sign(P.x - p.x) * px; else P.z += Math.sign(P.z - p.z) * pz;
        if (P.vy > 0 && P.y + 1.4 > p.y - p.th && prevY + 1.4 <= p.y - p.th + 0.05) { P.vy = 0; }
      }
    });
    const wasGround = P.ground;
    if (P.y <= support || (wasGround && P.vy <= 0 && P.y - support < 0.35 && !on === !P.on)) {
      if (!wasGround && P.vy < -8) { P.squash = 0.3; SFX.land(); burst(P.x, support + 0.05, P.z, '#ffffff', 6, 1.6, 0.08); }
      P.y = support; P.vy = 0; P.ground = true; P.jumps = 0; P.on = on; P.coyote = 0.12; P.hurtT = 0;
      if (support > 0.6 && !on) P.safe = [P.x, support, P.z];
      if (on && !on.move && !on.bob) P.safe = [P.x, support, P.z];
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
  }
  function slimesUpdate(dt) {
    slimes.forEach(s => {
      if (s.dead) { s.dead -= dt; return; }
      const dx = P.x - s.x, dz = P.z - s.z, dist = Math.hypot(dx, dz);
      if (s.ground) {
        s.t -= dt;
        if (s.t <= 0) {
          const chase = dist < 9 && Math.abs(P.y - s.y) < 3;
          s.dir = chase ? Math.atan2(dz, dx) + R(-0.3, 0.3) : Math.hypot(s.x - s.hx, s.z - s.hz) > 7 ? Math.atan2(s.hz - s.z, s.hx - s.x) : rng() * 6.28;
          s.spd = chase ? 3.6 : 2.2; s.vy = chase ? 6 : 5; s.ground = false; s.t = R(0.5, 1.3); s.sq = -0.3;
        }
      } else {
        const nx = s.x + Math.cos(s.dir) * s.spd * dt, nz = s.z + Math.sin(s.dir) * s.spd * dt;
        if (groundH(nx, nz) > 0.8) { s.x = nx; s.z = nz; }
        s.vy -= 20 * dt; s.y += s.vy * dt;
        if (s.y <= groundH(s.x, s.z)) { s.y = groundH(s.x, s.z); s.vy = 0; s.ground = true; s.sq = 0.4; }
      }
      s.sq *= Math.pow(0.002, dt);
      if (dist < 1.25 && Math.abs(P.y - s.y - 0.5) < 1.2) {
        if (P.vy < -1 && P.y > s.y + 0.45) {
          s.dead = 6; P.vy = 10; P.jumps = 1; SFX.stomp(); burst(s.x, s.y + 0.5, s.z, ['#5ee6b5', '#ff7ad9', '#6fc9ff'][s.kind], 16, 4, 0.12);
          for (let k = 0; k < 3; k++) coins.push({ x: s.x + Math.cos(k * 2.1) * 1.2, y: s.y + 1, z: s.z + Math.sin(k * 2.1) * 1.2, got: false, ox: 0, oy: 0, oz: 0 });
        } else hurt(s.x, s.z);
      }
    });
    slimes.forEach(s => { if (s.dead < 0) { s.dead = 0; s.x = s.hx; s.z = s.hz; s.y = groundH(s.hx, s.hz); } });
  }
  function collect() {
    coins.forEach(c => {
      if (c.got) return;
      if (c.plat) { c.x = c.plat.x + c.ox; c.y = c.plat.y + c.oy; c.z = c.plat.z + c.oz; }
      if (Math.hypot(P.x - c.x, P.y + 0.8 - c.y, P.z - c.z) < 1.15) {
        c.got = true; nCoins++; hudCoins.textContent = nCoins; bump(hudCoins); SFX.coin(); burst(c.x, c.y, c.z, '#ffe27a', 6, 2.5, 0.07);
        if (nCoins % 50 === 0 && P.hearts < 3) { P.hearts++; drawHearts(); say('+1 heart!'); }
      }
    });
    shards.forEach(s => {
      if (s.got || Math.hypot(P.x - s.x, P.y + 0.8 - s.y, P.z - s.z) > 1.5) return;
      s.got = true; nShards++; hudShards.textContent = nShards; bump(hudShards); SFX.shard(); burst(s.x, s.y, s.z, '#ffc93c', 30, 6, 0.13);
      if (P.hearts < 3) { P.hearts = 3; drawHearts(); }
      if (nShards === 12) win(); else say(`Sun shard ${nShards}/12!`);
    });
  }
  function win() {
    won = true; const s = Math.round((performance.now() - startTime) / 1000);
    $('winstats').innerHTML = `All 12 shards in <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b> with <b>${nCoins}</b> coins.`;
    $('win').hidden = false;
    for (let k = 0; k < 6; k++) setTimeout(() => burst(P.x + R(-4, 4), P.y + R(5, 9), P.z + R(-4, 4), ['#ffc93c', '#ff6ad5', '#6fc9ff', '#5ee6b5'][k % 4], 40, 7, 0.15), k * 350);
  }
  $('again').addEventListener('click', () => { $('win').hidden = true; });

  /* ── the student: six soft parts, animated around their joints ── */
  const HP = n => MD['hero_' + n].pivot;
  const HIP = HP('torso'), NECK = HP('head'), SH_L = HP('arm_l'), SH_R = HP('arm_r'), LEG_L = HP('leg_l'), LEG_R = HP('leg_r');
  const rel = (a, b) => T4(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  function heroParts(t, L) {
    const run = P.run, air = P.air, ph = P.walk * 2.2, sw = Math.sin(ph), cw = Math.cos(ph);
    const idle = (1 - run) * (1 - air), breath = Math.sin(t * 2.2) * 0.012 * idle;
    const bob = Math.abs(cw) * 0.07 * run - 0.04 * run, sq = P.squash;
    const base = chain(T4(P.x, P.y, P.z), RY(P.yaw + P.spin * Math.PI * 4), S4(1 + sq * 0.35, 1 - sq * 0.6, 1 + sq * 0.35));
    const legA = sw * 0.75 * run, rise = air * (P.vy > 0 ? 1 : 0.6);
    L.push({ mesh: M.hero_leg_l, m: chain(base, T4(...LEG_L), T4(0, bob * 0.3, 0), RX(-legA + rise * 0.55), RZ(-0.04 * air)) });
    L.push({ mesh: M.hero_leg_r, m: chain(base, T4(...LEG_R), T4(0, bob * 0.3, 0), RX(legA - rise * 0.35), RZ(0.04 * air)) });
    const torso = chain(base, T4(HIP[0], HIP[1] + bob + breath, HIP[2]), RY(sw * 0.13 * run), RX(0.16 * run - 0.08 * air * Math.sign(P.vy)));
    L.push({ mesh: M.hero_torso, m: torso });
    L.push({ mesh: M.hero_head, m: chain(torso, rel(NECK, HIP), RY(-sw * 0.1 * run + Math.sin(t * 0.7) * 0.12 * idle), RX(-0.1 * run + 0.05 * Math.sin(t * 1.1) * idle), RZ(Math.sin(t * 0.9) * 0.04 * idle)) });
    const armSw = sw * 0.85 * run, up = air * 1.05;
    L.push({ mesh: M.hero_arm_l, m: chain(torso, rel(SH_L, HIP), RX(armSw - 0.25 * air), RZ(-0.12 - up - 0.06 * idle * Math.sin(t * 2.2))) });
    L.push({ mesh: M.hero_arm_r, m: chain(torso, rel(SH_R, HIP), RX(-armSw - 0.25 * air), RZ(0.12 + up + 0.06 * idle * Math.sin(t * 2.2))) });
  }

  /* ── render ────────────────────────────────────────── */
  const SUN = norm([-0.55, 0.6, 0.42]), SUNCOL = [1.0, 0.93, 0.8], FOG = [0.76, 0.86, 0.95];
  let VP = I4(), LVP = I4(), camPos = [0, 30, 90], shadowC = [0, 0, 0], shadowExt = 100;
  function shadowCam() {
    const ext = started ? 42 : 100, c = started ? [P.x, P.y, P.z] : [0, 0, 0]; shadowC = c; shadowExt = ext;
    const view = look([c[0] + SUN[0] * 150, c[1] + SUN[1] * 150, c[2] + SUN[2] * 150], c, [0, 1, 0]);
    const tex = 2 * ext / SM, o = ap(view, c);
    const sx = Math.round(o[0] / tex) * tex - o[0], sy = Math.round(o[1] / tex) * tex - o[1];
    LVP = mul(ortho(-ext - sx, ext - sx, -ext - sy, ext - sy, 1, 320), view);
  }
  function drawList(t) {
    const L = [{ mesh: TERRAIN, m: I4(), detail: 0.1, cast: true }];
    PROPS.forEach(p => L.push({ mesh: p, m: I4(), cast: true, cx: p.cx, cz: p.cz, r: PCS * 0.75 }));
    platforms.forEach(p => { if (p.mesh) L.push({ mesh: p.mesh, m: chain(T4(p.x, p.y, p.z), RY(p.rot || 0)), cast: true }); });
    L.push({ mesh: M.lh_lamp, m: chain(T4(LH[0], LH[1], LH[2])), emit: 0.55 + 0.25 * Math.sin(t * 2) });
    if (started && !(P.inv > 0 && Math.floor(t * 12) % 2)) { const n = L.length; heroParts(t, L); for (let k = n; k < L.length; k++) L[k].cast = true; }
    slimes.forEach(s => {
      if (s.dead) return;
      const st = s.ground ? s.sq : -0.25 + s.sq;
      L.push({ mesh: M['slime_' + s.kind], m: chain(T4(s.x, s.y, s.z), RY(Math.PI / 2 - s.dir), S4(1 + st * 0.4, 1 - st, 1 + st * 0.4)), cast: true });
    });
    coins.forEach(c => { if (!c.got && Math.hypot(c.x - camPos[0], c.z - camPos[2]) < 90) L.push({ mesh: M.coin, m: chain(T4(c.x, c.y + Math.sin(t * 3 + c.x) * 0.08, c.z), RY(t * 3 + c.z)), emit: 0.3 }); });
    shards.forEach(s => { if (!s.got) L.push({ mesh: M.shard, m: chain(T4(s.x, s.y + Math.sin(t * 2 + s.x) * 0.2, s.z), RY(t * 1.5), RX(Math.sin(t * 1.3 + s.z) * 0.15)), emit: 0.6 }); });
    parts.forEach(p => L.push({ mesh: M.ball, m: chain(T4(p.x, p.y, p.z), S4(p.s * Math.min(1, p.l * 3))), tint: p.col, emit: 0.75 }));
    clouds.forEach(c => L.push({ mesh: c.m, m: chain(T4(c.x, c.y, c.z), RY(c.a), S4(c.s)), emit: 0.45 }));
    return L;
  }
  const drawMesh = m => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0); };
  function render(t) {
    const w = cv.width, h = cv.height, L = drawList(t);
    shadowCam();
    /* 1. shadows */
    gl.bindFramebuffer(gl.FRAMEBUFFER, smFb); gl.viewport(0, 0, SM, SM);
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    gl.useProgram(DEPTH.p); gl.uniformMatrix4fv(DEPTH.u.uLVP, false, LVP);
    L.forEach(d => {
      if (!d.cast || (d.r && Math.hypot(d.cx - shadowC[0], d.cz - shadowC[2]) > shadowExt * 1.45 + d.r)) return;
      gl.uniformMatrix4fv(DEPTH.u.uM, false, d.m); drawMesh(d.mesh);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    /* 2. sky */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.clearColor(...FOG, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const asp = w / h, fov = asp < 1 ? 1.15 : 0.95, tgt = started ? [P.x, P.y + 1.25, P.z] : [0, 6, 0];
    VP = mul(persp(fov, asp, 0.15, 700), look(camPos, tgt, [0, 1, 0]));
    const F = norm(sub(tgt, camPos)), Rr = norm(cross(F, [0, 1, 0])), U = cross(Rr, F);
    gl.depthMask(false); gl.useProgram(SKYP.p);
    gl.uniform3fv(SKYP.u.uF, F); gl.uniform3fv(SKYP.u.uR, Rr); gl.uniform3fv(SKYP.u.uU, U); gl.uniform3fv(SKYP.u.uSun, SUN); gl.uniform3fv(SKYP.u.uFog, FOG);
    gl.uniform1f(SKYP.u.uTan, Math.tan(fov / 2)); gl.uniform1f(SKYP.u.uAsp, asp); gl.uniform1f(SKYP.u.uTime, t);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    /* 3. lit geometry */
    const fogD = 0.000016;
    const common = pr => {
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u.uVP, false, VP); gl.uniformMatrix4fv(pr.u.uLVP, false, LVP);
      gl.uniform3fv(pr.u.uSun, SUN); gl.uniform3fv(pr.u.uCam, camPos); gl.uniform3fv(pr.u.uFog, FOG);
      if (pr.u.uSunCol) gl.uniform3fv(pr.u.uSunCol, SUNCOL);
      gl.uniform1f(pr.u.uFogD, fogD); if (pr.u.uTime) gl.uniform1f(pr.u.uTime, t);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, smTex); gl.uniform1i(pr.u.uShadow, 0);
    };
    common(LIT); gl.uniform1f(LIT.u.uWind, 1);
    const fx = F[0], fz = F[2], fl = Math.hypot(fx, fz) || 1;
    L.forEach(d => {
      if (d.r) { const dx = d.cx - camPos[0], dz = d.cz - camPos[2], dd = Math.hypot(dx, dz); if (dd > d.r * 1.3 && (dx * fx + dz * fz) / (dd * fl) < -0.25) return; }
      gl.uniformMatrix4fv(LIT.u.uM, false, d.m); gl.uniform3fv(LIT.u.uTint, d.tint || [1, 1, 1]);
      gl.uniform1f(LIT.u.uEmit, d.emit || 0); gl.uniform1f(LIT.u.uDetail, d.detail || 0);
      drawMesh(d.mesh);
    });
    /* 4. grass near the camera */
    common(GRASS);
    gl.uniform1f(GRASS.u.uFar, GRASS_FAR); gl.uniform3fv(GRASS.u.uPlayer, started ? [P.x, P.y, P.z] : [0, -99, 0]);
    grass.forEach(g => {
      const dx = g.cx - camPos[0], dz = g.cz - camPos[2], d = Math.hypot(dx, dz);
      if (d > GRASS_FAR + CS * 0.75) return;
      if (d > CS && (dx * fx + dz * fz) / (d * fl) < -0.35) return;
      gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, g.n);
    });
    /* 5. water */
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    common(WATER); gl.uniform1f(WATER.u.uHalf, HALF);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.uniform1i(WATER.u.uDepth, 1);
    drawMesh(WATERM);
    /* 6. light beams over the shards */
    gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(BEAM.p);
    gl.uniformMatrix4fv(BEAM.u.uVP, false, VP); gl.uniform3fv(BEAM.u.uColor, [1, 0.8, 0.35]);
    gl.uniform1f(BEAM.u.uA, 0.16 + Math.sin(t * 2) * 0.03);
    shards.forEach(s => { if (s.got) return; gl.uniformMatrix4fv(BEAM.u.uM, false, T4(s.x, s.y - 1, s.z)); drawMesh(BEAMM); });
    gl.disable(gl.BLEND); gl.depthMask(true);
  }

  /* ── camera ────────────────────────────────────────── */
  function updateCam(dt, t) {
    if (!started) {
      const a = t * 0.06;
      camPos = [Math.sin(a) * 92, 30, Math.cos(a) * 92];
      return;
    }
    if (keys.q) cam.yaw += 1.8 * dt; if (keys.e) cam.yaw -= 1.8 * dt;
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
    const dpr = Math.min(devicePixelRatio || 1, COARSE ? 1.5 : 2);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  }
  addEventListener('resize', resize); resize();
  let last = performance.now(), nearSign = false;
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now; time += dt;
    movePlatforms(time);
    if (started) {
      physics(dt); slimesUpdate(dt); collect();
      const near = Math.hypot(P.x - TUR[0], P.z - TUR[2]) < 4;
      if (near !== nearSign) {
        nearSign = near; bubble.hidden = !near;
        bubble.innerHTML = `<b>Old Shellby</b>${nShards >= 12 ? 'You did it! The sun is whole again. Feel free to keep wandering.' : `Ah, a student! The sun broke into twelve shards. Follow the golden beams! Some are high up: the floating steps behind the hill lead to a sky island, and the old lighthouse has stones to climb. ${12 - nShards} still out there.`}`;
      }
      /* compass to the nearest shard */
      let best = null, bd = 1e9;
      shards.forEach(s => { if (!s.got) { const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < bd) { bd = d; best = s; } } });
      if (best) {
        const a = Math.atan2(best.x - P.x, best.z - P.z), relA = a - (cam.yaw + Math.PI);
        arrow.style.transform = `rotate(${-relA}rad)`; distEl.textContent = Math.round(bd) + ' m';
      } else distEl.textContent = 'all found!';
    }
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
  window.__isle = { grassN: grass.reduce((a, g) => a + g.n, 0), tris: { terrain: TERRAIN.n / 3, props: PROPS.reduce((a, p) => a + p.n / 3, 0) }, P, shards, platforms, groundH, LH, SKY, ISLET, cam, get started() { return started; } };
  requestAnimationFrame(t => { last = t; frame(t); });
})();
