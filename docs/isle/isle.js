/* ═══════════════════════════════════════════════════════════
   TINY ISLE — a pocket open world in raw WebGL2.
   Procedural island · flat-shaded low poly · shadow mapping · shaded water
   third-person platforming · collectibles · slimes · touch + keyboard
═══════════════════════════════════════════════════════════ */
(() => {
  'use strict';
  const cv = document.getElementById('gl');
  const gl = cv.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) { document.getElementById('nogl').hidden = false; document.getElementById('intro').hidden = true; return; }
  const $ = id => document.getElementById(id);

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
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  /* seeded randomness and value noise */
  const rng = (s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(20261206);
  const R = (a, b) => a + rng() * (b - a);
  function hash(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };

  /* ── the island's shape ────────────────────────────── */
  const HALF = 100, N = 140, CELL = 2 * HALF / N;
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
    if (h > 2.5) h += (Math.round(h / 2.4) * 2.4 - h) * 0.15;
    return h;
  }
  const HV = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) HV[j * (N + 1) + i] = shape(-HALF + i * CELL, -HALF + j * CELL);
  const hv = (i, j) => HV[clamp(j, 0, N) * (N + 1) + clamp(i, 0, N)];
  /* exact height of the rendered (flat-shaded) triangle under a point */
  function groundH(x, z) {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -7;
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const h00 = hv(i, j), h10 = hv(i + 1, j), h01 = hv(i, j + 1), h11 = hv(i + 1, j + 1);
    return fx > fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h01 - h00) * fz + (h11 - h01) * fx;
  }
  const slopeY = (x, z) => norm([groundH(x - 0.7, z) - groundH(x + 0.7, z), 1.4, groundH(x, z - 0.7) - groundH(x, z + 0.7)])[1];

  /* ── mesh builder: flat-shaded triangles, normals always face away from a reference point ── */
  class Geo {
    constructor() { this.d = []; this.m = null; }
    tri(a, b, c, col, ref) {
      if (this.m) { a = ap(this.m, a); b = ap(this.m, b); c = ap(this.m, c); if (ref) ref = ap(this.m, ref); }
      let n = norm(cross(sub(b, a), sub(c, a)));
      if (ref) { const cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]; if (dot(n, sub(cen, ref)) < 0) n = [-n[0], -n[1], -n[2]]; }
      for (const p of [a, b, c]) this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2]);
    }
    quad(a, b, c, d, col, ref) { this.tri(a, b, c, col, ref); this.tri(a, c, d, col, ref); }
    box(x, y, z, sx, sy, sz, col, top) {
      const X0 = x - sx / 2, X1 = x + sx / 2, Y0 = y, Y1 = y + sy, Z0 = z - sz / 2, Z1 = z + sz / 2, ref = [x, y + sy / 2, z];
      this.quad([X0, Y1, Z0], [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], top || col, ref);
      this.quad([X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1], shade(col, 0.8), ref);
      this.quad([X0, Y0, Z1], [X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1], col, ref);
      this.quad([X1, Y0, Z0], [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], col, ref);
      this.quad([X1, Y0, Z1], [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], col, ref);
      this.quad([X0, Y0, Z0], [X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0], col, ref);
    }
    cyl(x, y, z, r0, r1, h, n, col, top, caps = true) {
      const ref = [x, y + h / 2, z];
      for (let i = 0; i < n; i++) {
        const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
        const p0 = [x + Math.cos(a0) * r0, y, z + Math.sin(a0) * r0], p1 = [x + Math.cos(a1) * r0, y, z + Math.sin(a1) * r0];
        const q0 = [x + Math.cos(a0) * r1, y + h, z + Math.sin(a0) * r1], q1 = [x + Math.cos(a1) * r1, y + h, z + Math.sin(a1) * r1];
        if (r1 > 0.001) this.quad(p0, p1, q1, q0, col, ref); else this.tri(p0, p1, [x, y + h, z], col, ref);
        if (caps && r1 > 0.001) this.tri([x, y + h, z], q0, q1, top || col, [x, y, z]);
        if (caps && r0 > 0.001) this.tri([x, y, z], p1, p0, shade(col, 0.75), [x, y + h, z]);
      }
    }
    ico(x, y, z, r, col, o = {}) {
      const t = (1 + Math.sqrt(5)) / 2;
      let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
      let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      for (let s = 0; s < (o.sub ?? 1); s++) {
        const cache = {}, mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (cache[k] == null) { V.push(norm([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2])); cache[k] = V.length - 1; } return cache[k]; };
        F = F.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
      }
      const sc = o.s || [1, 1, 1], j = o.jitter || 0;
      const P = V.map(v => { const k = r * (1 + (rng() - 0.5) * j); return [x + v[0] * k * sc[0], y + v[1] * k * sc[1], z + v[2] * k * sc[2]]; });
      F.forEach(([a, b, c]) => {
        const cy = (V[a][1] + V[b][1] + V[c][1]) / 3;
        this.tri(P[a], P[b], P[c], o.fn ? o.fn(cy, V[a]) : col, [x, y, z]);
      });
    }
  }

  /* ── GL plumbing ───────────────────────────────────── */
  function upload(g) {
    const data = new Float32Array(g.d), vao = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
    gl.bindVertexArray(null);
    return { vao, n: data.length / 9 };
  }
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
  const SHADOW_FS = `
    uniform sampler2DShadow uShadow;
    float shadowAt(vec4 lp) {
      vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
      if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
      vec2 t = 1.0 / vec2(textureSize(uShadow, 0));
      float s = 0.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uShadow, vec3(p.xy + vec2(x, y) * t * 1.2, p.z - 0.0012));
      return s / 9.0;
    }`;
  const LIT = program(`
    layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol;
    uniform mat4 uVP, uM, uLVP;
    out vec3 vN, vC, vW; out vec4 vL;
    void main() {
      vec4 w = uM * vec4(aPos, 1.0);
      vN = mat3(uM) * aNor; vC = aCol; vW = w.xyz;
      vL = uLVP * vec4(w.xyz + normalize(vN) * 0.08, 1.0);
      gl_Position = uVP * w;
    }`, SHADOW_FS + `
    in vec3 vN, vC, vW; in vec4 vL;
    uniform vec3 uSun, uSunCol, uCam, uFog, uTint; uniform float uEmit, uFogD;
    out vec4 o;
    void main() {
      vec3 n = normalize(vN), col = vC * uTint;
      float nd = max(dot(n, uSun), 0.0), sh = shadowAt(vL);
      vec3 amb = mix(vec3(0.42, 0.36, 0.38), vec3(0.62, 0.74, 0.92), n.y * 0.5 + 0.5);
      vec3 c = col * (amb * 0.62 + uSunCol * nd * mix(0.28, 1.0, sh));
      vec3 v = normalize(uCam - vW);
      c += pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.18 * vec3(1.0, 0.95, 0.85) * sh;
      c = mix(c, col * 1.15, uEmit);
      float d = length(vW - uCam);
      c = mix(c, uFog, clamp(1.0 - exp(-d * d * uFogD), 0.0, 1.0));
      o = vec4(c, 1.0);
    }`);
  const DEPTH = program(`
    layout(location=0) in vec3 aPos; uniform mat4 uLVP, uM;
    void main() { gl_Position = uLVP * uM * vec4(aPos, 1.0); }`, `out vec4 o; void main() { o = vec4(1.0); }`);
  const SKYP = program(`
    out vec2 vP; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; vP = p; gl_Position = vec4(p, 0.9999, 1.0); }`, `
    in vec2 vP; uniform vec3 uF, uR, uU, uSun, uFog; uniform float uTan, uAsp; out vec4 o;
    void main() {
      vec3 d = normalize(uF + vP.x * uR * uTan * uAsp + vP.y * uU * uTan);
      vec3 zen = vec3(0.24, 0.52, 0.88);
      vec3 c = mix(uFog, zen, pow(clamp(d.y, 0.0, 1.0), 0.55));
      float s = max(dot(d, uSun), 0.0);
      c += vec3(1.0, 0.85, 0.55) * (pow(s, 8.0) * 0.25 + pow(s, 120.0) * 0.6) + vec3(1.0, 0.97, 0.85) * smoothstep(0.9993, 0.9996, s);
      o = vec4(c, 1.0);
    }`);
  const WATER = program(`
    layout(location=0) in vec3 aPos;
    uniform mat4 uVP, uLVP; uniform float uTime; out vec3 vW, vN; out vec4 vL;
    float wv(vec2 p) { return 0.13 * sin(p.x * 0.33 + uTime * 1.2) + 0.09 * sin(p.y * 0.47 + uTime * 1.6) + 0.05 * sin((p.x + p.y) * 0.9 + uTime * 2.2); }
    void main() {
      vec2 p = aPos.xz; float h = wv(p);
      float dx = wv(p + vec2(0.2, 0.0)) - h, dz = wv(p + vec2(0.0, 0.2)) - h;
      vN = normalize(vec3(-dx, 0.2, -dz)); vW = vec3(p.x, h, p.y); vL = uLVP * vec4(vW, 1.0);
      gl_Position = uVP * vec4(vW, 1.0);
    }`, SHADOW_FS + `
    in vec3 vW, vN; in vec4 vL; uniform sampler2D uDepth; uniform vec3 uSun, uCam, uFog; uniform float uTime, uHalf, uFogD; out vec4 o;
    void main() {
      vec2 uv = (vW.xz + uHalf) / (2.0 * uHalf);
      float d = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 1.0 : texture(uDepth, uv).r;
      vec3 n = normalize(vN), v = normalize(uCam - vW);
      vec3 col = mix(vec3(0.38, 0.92, 0.84), vec3(0.09, 0.42, 0.74), smoothstep(0.0, 0.55, d));
      col = mix(col, vec3(0.04, 0.24, 0.52), smoothstep(0.55, 1.0, d));
      float sh = shadowAt(vL);
      col *= mix(0.7, 1.0, sh) * (0.75 + 0.35 * max(dot(n, uSun), 0.0));
      float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      col = mix(col, uFog * 1.05, fres * 0.55);
      col += vec3(1.0, 0.95, 0.8) * pow(max(dot(reflect(-uSun, n), v), 0.0), 90.0) * 1.4 * sh;
      float foamN = sin(vW.x * 1.7 + uTime * 1.1) * sin(vW.z * 1.9 - uTime * 0.9);
      float foam = smoothstep(0.07, 0.0, d - 0.02 * foamN) + smoothstep(0.16, 0.12, d) * smoothstep(0.6, 0.9, sin(d * 60.0 - uTime * 2.5)) * 0.5;
      col = mix(col, vec3(1.0), clamp(foam, 0.0, 1.0) * 0.85);
      float dist = length(vW - uCam);
      col = mix(col, uFog, clamp(1.0 - exp(-dist * dist * uFogD), 0.0, 1.0));
      o = vec4(col, mix(0.62, 0.94, smoothstep(0.0, 0.45, d)));
    }`);
  const BEAM = program(`
    layout(location=0) in vec3 aPos; layout(location=2) in vec3 aCol; uniform mat4 uVP, uM; out float vH;
    void main() { vH = aCol.r; gl_Position = uVP * uM * vec4(aPos, 1.0); }`, `
    in float vH; uniform vec3 uColor; uniform float uA; out vec4 o;
    void main() { o = vec4(uColor * (1.0 - vH) * (1.0 - vH) * uA, 1.0); }`);

  /* shadow map */
  const SM = 2048, smTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, smTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const smFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, smFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, smTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  /* water depth texture (how far below sea level the ground is) */
  const DT = 256, depthData = new Uint8Array(DT * DT);
  for (let j = 0; j < DT; j++) for (let i = 0; i < DT; i++) depthData[j * DT + i] = clamp(-groundH(-HALF + (i + 0.5) / DT * 2 * HALF, -HALF + (j + 0.5) / DT * 2 * HALF) / 6.5, 0, 1) * 255;
  const depthTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, DT, DT, 0, gl.RED, gl.UNSIGNED_BYTE, depthData);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  /* ── building the world ────────────────────────────── */
  const COL = {
    sand: hex('#f2dca0'), wetSand: hex('#d9c08a'), grass1: hex('#82c95a'), grass2: hex('#52a346'), grassHi: hex('#5e9448'),
    rock: hex('#9a948a'), rock2: hex('#7d8290'), snow: hex('#f6f8ff'), trunk: hex('#8a5a33'), pine: hex('#2f8a55'), pine2: hex('#3fa463'),
    leaf: hex('#78c850'), leaf2: hex('#a2dc5c'), bloom: hex('#ffb3d1'), stone: hex('#d8d2c4'), stone2: hex('#b9b1a2'),
    red: hex('#e84a4a'), white: hex('#f8f4ea'), wood: hex('#b07a45'), gold: hex('#ffc93c'), roof: hex('#d9573f')
  };
  const world = new Geo();
  /* terrain */
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = -HALF + i * CELL, z0 = -HALF + j * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
    const p00 = [x0, hv(i, j), z0], p10 = [x1, hv(i + 1, j), z0], p01 = [x0, hv(i, j + 1), z1], p11 = [x1, hv(i + 1, j + 1), z1];
    [[p00, p10, p11], [p00, p11, p01]].forEach(([a, b, c]) => {
      const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3, h = (a[1] + b[1] + c[1]) / 3;
      const ny = Math.abs(norm(cross(sub(b, a), sub(c, a)))[1]);
      let col;
      if (h < 0.15) col = mix3(COL.wetSand, hex('#b8a678'), clamp(-h / 5, 0, 1));
      else if (h < 1.35) col = COL.sand;
      else if (h > 27) col = COL.snow;
      else if (ny < 0.66) col = h > 13 ? COL.rock2 : COL.rock;
      else col = mix3(mix3(COL.grass1, COL.grass2, smooth(0.35, 0.7, fbm(cx * 0.06, cz * 0.06))), COL.grassHi, smooth(12, 20, h));
      if (h >= 1.35 && h < 1.9 && ny >= 0.66) col = mix3(COL.sand, col, (h - 1.35) / 0.55);
      world.tri(a, b, c, shade(col, 0.95 + hash(i * 2 + (a === p00 && c === p01 ? 1 : 0), j) * 0.1), [cx, -1000, cz]);
    });
  }

  /* landmarks first, so trees keep out of the way */
  const colliders = [], platforms = [], keepOut = [];
  const keep = (x, z, r) => keepOut.push([x, z, r]);
  const clear = (x, z, r) => keepOut.every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr + r);

  keep(SPAWN[0], SPAWN[2], 9); keep(TEMPLE[0], TEMPLE[2], 12);
  /* temple: a ring of pillars on the plateau */
  world.cyl(TEMPLE[0], TEMPLE[1] - 0.6, TEMPLE[2], 7.6, 7.2, 0.9, 16, COL.stone2, COL.stone);
  world.cyl(TEMPLE[0], TEMPLE[1] + 0.3, TEMPLE[2], 2.2, 2.0, 0.6, 10, COL.stone, COL.stone);
  platforms.push({ x: TEMPLE[0], y: TEMPLE[1] + 0.9, z: TEMPLE[2], hx: 1.45, hz: 1.45, th: 0.6, fixed: true });
  platforms.push({ x: TEMPLE[0], y: TEMPLE[1] + 0.3, z: TEMPLE[2], hx: 5.2, hz: 5.2, th: 0.9, fixed: true });
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2, px = TEMPLE[0] + Math.cos(a) * 6, pz = TEMPLE[2] + Math.sin(a) * 6, h = k % 3 === 2 ? 1.6 : 4.4;
    world.cyl(px, TEMPLE[1] + 0.3, pz, 0.55, 0.48, h, 8, COL.stone, COL.stone);
    world.cyl(px, TEMPLE[1] + 0.3, pz, 0.75, 0.75, 0.35, 8, COL.stone2);
    if (h > 2) world.box(px, TEMPLE[1] + 0.3 + h, pz, 1.4, 0.35, 1.4, COL.stone2, COL.stone);
    colliders.push({ x: px, z: pz, r: 0.6, top: TEMPLE[1] + 0.3 + h + 0.35 });
    if (h > 2) platforms.push({ x: px, y: TEMPLE[1] + 0.65 + h, z: pz, hx: 0.7, hz: 0.7, th: 0.4, fixed: true });
  }

  /* lighthouse on the western shore */
  let LH = null;
  for (let r = 90; r > 20; r -= 0.5) { const a = 3.55, x = Math.cos(a) * r, z = Math.sin(a) * r; if (groundH(x, z) > 1.6) { LH = [x, groundH(x, z) - 0.2, z]; break; } }
  keep(LH[0], LH[2], 5);
  const lhH = 11;
  for (let k = 0; k < 5; k++) world.cyl(LH[0], LH[1] + k * lhH / 5, LH[2], 1.7 - k * 0.12, 1.7 - (k + 1) * 0.12, lhH / 5, 14, k % 2 ? COL.white : COL.red, COL.white, false);
  world.cyl(LH[0], LH[1] + lhH, LH[2], 2.1, 2.1, 0.35, 14, COL.stone2, COL.stone);
  world.cyl(LH[0], LH[1] + lhH + 0.35, LH[2], 0.9, 0.9, 1.3, 10, hex('#fff2a8'));
  world.cyl(LH[0], LH[1] + lhH + 1.65, LH[2], 1.2, 0, 1.1, 10, COL.red);
  colliders.push({ x: LH[0], z: LH[2], r: 1.75, top: LH[1] + lhH }, { x: LH[0], z: LH[2], r: 0.95, top: LH[1] + lhH + 3, bottom: LH[1] + lhH + 0.3 });
  platforms.push({ x: LH[0], y: LH[1] + lhH + 0.35, z: LH[2], hx: 1.9, hz: 1.9, th: 0.4, fixed: true });
  /* spiral of floating stones up the lighthouse */
  for (let k = 0; k < 6; k++) {
    const a = 3.55 + Math.PI - 0.7 + k * 0.95, r = 3.6;
    platforms.push({ x: LH[0] + Math.cos(a) * r, y: LH[1] + 1.6 + k * 1.6, z: LH[2] + Math.sin(a) * r, hx: 0.9, hz: 0.9, th: 0.5, kind: 'stone' });
  }

  /* sky island, reached by a staircase of floating platforms (some move) */
  const SKYBASE = [-8, 0, -34]; SKYBASE[1] = groundH(SKYBASE[0], SKYBASE[2]);
  const SKY = [-4, SKYBASE[1] + 16.4, -52];
  keep(SKYBASE[0], SKYBASE[2], 4);
  for (let k = 0; k < 7; k++) {
    const t = (k + 1) / 8, x = lerp(SKYBASE[0], SKY[0], t) + Math.sin(k * 1.9) * 3.5, z = lerp(SKYBASE[2], SKY[2], t);
    platforms.push({ x, y: SKYBASE[1] + 1.5 + k * 2.05, z, hx: 1.3, hz: 1.3, th: 0.7, kind: 'grass',
      move: k % 3 === 1 ? { ax: 2.6, az: 0, ay: 0, sp: 0.9 + k * 0.05 } : k % 3 === 2 ? { ax: 0, az: 0, ay: 1.1, sp: 1.2 } : null });
  }
  platforms.push({ x: SKY[0], y: SKY[1], z: SKY[2], hx: 5, hz: 5, th: 1.2, kind: 'island' });

  /* stepping stones out to the islet */
  let shoreP = null;
  for (let t = 0; t < 1; t += 0.01) { const x = lerp(40, ISLET[0], t), z = lerp(26, ISLET[1], t); if (groundH(x, z) < 0.6) { shoreP = [x, z]; break; } shoreP = [x, z]; }
  {
    const len = Math.hypot(ISLET[0] - shoreP[0], ISLET[1] - shoreP[1]), steps = Math.floor((len - 5) / 2.8);
    for (let k = 1; k <= steps; k++) {
      const t = k * 2.8 / len, x = lerp(shoreP[0], ISLET[0], t) + Math.sin(k * 2.1) * 0.7, z = lerp(shoreP[1], ISLET[1], t) + Math.cos(k * 1.7) * 0.7;
      platforms.push({ x, y: 0.45, z, hx: 0.85, hz: 0.85, th: 3, kind: 'stone', move: k % 3 === 0 ? { ax: 0, az: 0, ay: 0.35, sp: 1.6 } : null, bob: true });
    }
  }
  keep(ISLET[0], ISLET[1], 3);

  /* sun shards */
  const shards = [];
  const peak = (() => { let best = [PEAKC[0], 0, PEAKC[1]]; for (let z = PEAKC[1] - 10; z < PEAKC[1] + 10; z += 0.5) for (let x = PEAKC[0] - 10; x < PEAKC[0] + 10; x += 0.5) { const h = groundH(x, z); if (h > best[1]) best = [x, h, z]; } return best; })();
  const addShard = (x, y, z) => { shards.push({ x, y, z, got: false }); keep(x, z, 3); };
  addShard(peak[0], peak[1] + 1.3, peak[2]);
  addShard(TEMPLE[0], TEMPLE[1] + 2.3, TEMPLE[2]);
  addShard(LH[0] + Math.cos(0.4) * 1.45, LH[1] + lhH + 1.4, LH[2] + Math.sin(0.4) * 1.45);
  addShard(SKY[0], SKY[1] + 1.4, SKY[2]);
  addShard(ISLET[0], groundH(ISLET[0], ISLET[1]) + 1.3, ISLET[1]);
  [[-52, 14], [46, 22], [8, 6], [-16, 30], [50, -34], [-36, -44], [30, 48]].forEach(([x, z]) => {
    for (let k = 0; k < 40 && groundH(x, z) < 1.8; k++) { x *= 0.96; z *= 0.96; }
    addShard(x, groundH(x, z) + 1.3, z);
  });

  /* trees, rocks, flowers, grass */
  function pine(g, x, y, z, s) {
    g.cyl(x, y - 0.2, z, 0.22 * s, 0.16 * s, 1.2 * s, 6, COL.trunk);
    [[1.5, 1.8, 0.9], [1.15, 1.5, 1.9], [0.75, 1.3, 2.8]].forEach(([r, h, yy], k) => g.cyl(x, y + yy * s, z, r * s, 0, h * s, 7, k % 2 ? COL.pine2 : COL.pine));
  }
  function roundTree(g, x, y, z, s, bloom) {
    g.cyl(x, y - 0.2, z, 0.25 * s, 0.18 * s, 2.0 * s, 6, COL.trunk);
    const c = bloom ? COL.bloom : rng() < 0.5 ? COL.leaf : COL.leaf2;
    g.ico(x, y + 2.5 * s, z, 1.4 * s, c, { jitter: 0.3, fn: cy => shade(c, 0.86 + cy * 0.16) });
    g.ico(x + 0.7 * s, y + 2.0 * s, z + 0.3 * s, 0.9 * s, shade(c, 0.92), { sub: 0, jitter: 0.2 });
  }
  function palm(g, x, y, z) {
    let px = x, py = y, pz = z;
    for (let k = 0; k < 6; k++) { const nx = x + k * k * 0.04, ny = py + 0.7; g.cyl(px, py, pz, 0.24 - k * 0.02, 0.22 - k * 0.02, 0.75, 6, k % 2 ? COL.trunk : shade(COL.trunk, 1.15)); px = nx; py = ny; }
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2, ex = px + Math.cos(a) * 2.4, ez = pz + Math.sin(a) * 2.4;
      g.tri([px, py + 0.2, pz], [ex + Math.sin(a) * 0.5, py - 0.9, ez - Math.cos(a) * 0.5], [ex - Math.sin(a) * 0.5, py - 0.9, ez + Math.cos(a) * 0.5], COL.pine2, [px, py - 3, pz]);
    }
  }
  let trees = 0;
  for (let k = 0; k < 900 && trees < 240; k++) {
    const x = R(-75, 75), z = R(-75, 75), h = groundH(x, z);
    if (h < 1.9 || h > 20 || slopeY(x, z) < 0.86 || !clear(x, z, 1.4)) continue;
    const dense = fbm(x * 0.05 + 40, z * 0.05);
    if (dense < 0.46 && rng() > 0.18) continue;
    const s = R(0.75, 1.35);
    if (h > 9 || rng() < 0.35) pine(world, x, h, z, s); else roundTree(world, x, h, z, s, rng() < 0.1);
    colliders.push({ x, z, r: 0.38 * s, top: h + 4 * s }); keep(x, z, 1.2); trees++;
  }
  palm(world, ISLET[0] + 1.8, groundH(ISLET[0] + 1.8, ISLET[1] - 1) - 0.1, ISLET[1] - 1);
  colliders.push({ x: ISLET[0] + 1.8, z: ISLET[1] - 1, r: 0.35, top: 6 });
  for (let k = 0; k < 12; k++) {
    const a = rng() * 6.28, r = R(56, 70), x = Math.cos(a) * r, z = Math.sin(a) * r, h = groundH(x, z);
    if (h > 1.3 && h < 2.6 && clear(x, z, 1.5)) { palm(world, x, h - 0.1, z); colliders.push({ x, z, r: 0.35, top: h + 5 }); keep(x, z, 1.5); }
  }
  for (let k = 0; k < 70; k++) {
    const x = R(-80, 80), z = R(-80, 80), h = groundH(x, z), s = R(0.5, 1.7);
    if (h < -1.5 || !clear(x, z, s)) continue;
    world.ico(x, h - 0.3 * s, z, s, h > 12 ? COL.rock2 : COL.rock, { sub: 0, jitter: 0.5, s: [1, 0.7, 1.1] });
    if (s > 0.9) colliders.push({ x, z, r: s * 0.85, top: h + s * 0.55 });
    keep(x, z, s);
  }
  const FLOWERS = ['#ffffff', '#ffe066', '#ff8fb1', '#b28dff', '#ff7a59'].map(hex);
  for (let k = 0; k < 1400; k++) {
    const x = R(-70, 70), z = R(-70, 70), h = groundH(x, z);
    if (h < 1.8 || h > 16 || slopeY(x, z) < 0.8) continue;
    if (k % 3 === 0) {
      const c = FLOWERS[k % 5], s = 0.16;
      world.tri([x - s, h + 0.18, z], [x + s, h + 0.18, z + s * 0.4], [x, h + 0.18, z - s], c, [x, h - 1, z]);
      world.tri([x, h, z], [x + 0.02, h + 0.18, z], [x - 0.02, h + 0.18, z + 0.02], COL.grass2, [x + 1, h, z]);
    } else {
      const a = rng() * 6.28, c = shade(COL.grass2, 0.85 + rng() * 0.3), w = 0.12, hh = R(0.3, 0.55);
      for (let b = 0; b < 3; b++) { const aa = a + b * 2.1; world.tri([x + Math.cos(aa) * w, h, z + Math.sin(aa) * w], [x - Math.cos(aa) * w, h, z - Math.sin(aa) * w], [x + Math.cos(aa + 1) * 0.12, h + hh, z + Math.sin(aa + 1) * 0.12], c, [x - Math.sin(aa), h, z + Math.cos(aa)]); }
    }
  }
  /* welcome sign + an old turtle who explains things */
  const SIGN = [SPAWN[0] + 4, groundH(SPAWN[0] + 4, SPAWN[2] - 3), SPAWN[2] - 3];
  world.box(SIGN[0], SIGN[1] - 0.2, SIGN[2], 0.18, 1.5, 0.18, COL.trunk);
  world.box(SIGN[0], SIGN[1] + 0.9, SIGN[2], 1.6, 0.8, 0.12, COL.wood, shade(COL.wood, 1.1));
  const TUR = [SIGN[0] + 1.8, groundH(SIGN[0] + 1.8, SIGN[2] + 0.5), SIGN[2] + 0.5];
  world.ico(TUR[0], TUR[1] + 0.35, TUR[2], 0.85, hex('#5a9a4a'), { s: [1, 0.62, 1.1], fn: cy => cy > 0.55 ? hex('#a5d66a') : cy > 0 ? hex('#4e8a3e') : hex('#3f6f33') });
  world.ico(TUR[0] - 0.95, TUR[1] + 0.55, TUR[2] + 0.2, 0.36, hex('#a6d87a'), { sub: 1 });
  world.box(TUR[0] - 1.18, TUR[1] + 0.62, TUR[2] + 0.05, 0.08, 0.1, 0.08, hex('#1d2433'));
  world.box(TUR[0] - 1.18, TUR[1] + 0.62, TUR[2] + 0.35, 0.08, 0.1, 0.08, hex('#1d2433'));
  world.cyl(TUR[0] - 0.9, TUR[1] + 0.85, TUR[2] + 0.2, 0.3, 0.3, 0.06, 8, hex('#6b4a2b'));
  colliders.push({ x: SIGN[0], z: SIGN[2], r: 0.4, top: SIGN[1] + 1.7 }, { x: TUR[0], z: TUR[2], r: 0.9, top: TUR[1] + 0.9 });
  /* a few cottages near spawn */
  [[-12, 40, 0.4], [14, 36, -0.5], [-6, 60, 0.2]].forEach(([x, z, a]) => {
    const h = groundH(x, z); if (h < 1.6) return;
    world.m = chain(T4(x, h - 0.2, z), RY(a));
    world.box(0, 0, 0, 3.4, 2.4, 3, COL.white, COL.white);
    world.tri([-1.9, 2.4, -1.7], [1.9, 2.4, -1.7], [0, 4, -1.7], COL.white, [0, 2.6, 0]);
    world.tri([-1.9, 2.4, 1.7], [1.9, 2.4, 1.7], [0, 4, 1.7], COL.white, [0, 2.6, 0]);
    world.quad([-2.1, 2.2, -1.8], [-2.1, 2.2, 1.8], [0, 4.1, 1.8], [0, 4.1, -1.8], COL.roof, [0, 0, 0]);
    world.quad([2.1, 2.2, -1.8], [2.1, 2.2, 1.8], [0, 4.1, 1.8], [0, 4.1, -1.8], shade(COL.roof, 0.9), [0, 0, 0]);
    world.box(0, 0, 1.52, 0.8, 1.4, 0.06, COL.wood); world.box(-1.0, 1.1, 1.52, 0.6, 0.6, 0.06, hex('#8fd3ff')); world.box(1.0, 1.1, 1.52, 0.6, 0.6, 0.06, hex('#8fd3ff'));
    world.m = null;
    colliders.push({ x, z, r: 2.1, top: h + 3.8 });
    platforms.push({ x, y: h + 2.2, z, hx: 1.6, hz: 1.6, th: 2.4, fixed: true, roof: true });
  });
  const WORLD = upload(world);

  /* ── dynamic meshes ────────────────────────────────── */
  function meshOf(fn) { const g = new Geo(); fn(g); return upload(g); }
  const PIP = {
    body: meshOf(g => g.ico(0, 0, 0, 0.42, hex('#ff7a45'), { s: [1, 1.08, 0.95], fn: cy => cy < -0.45 ? hex('#5a3a8a') : hex('#ff7a45') })),
    head: meshOf(g => { g.ico(0, 0, 0, 0.4, hex('#ffd9b3'), { sub: 1 }); g.box(-0.13, 0.02, 0.36, 0.08, 0.14, 0.06, hex('#1d2433')); g.box(0.13, 0.02, 0.36, 0.08, 0.14, 0.06, hex('#1d2433')); g.box(-0.13, 0.1, 0.37, 0.04, 0.04, 0.04, hex('#ffffff')); g.box(0.13, 0.1, 0.37, 0.04, 0.04, 0.04, hex('#ffffff')); g.ico(0.22, -0.09, 0.3, 0.06, hex('#ff9a9a'), { sub: 0 }); g.ico(-0.22, -0.09, 0.3, 0.06, hex('#ff9a9a'), { sub: 0 }); }),
    hat: meshOf(g => { g.cyl(0, 0, 0, 0.5, 0, 0.55, 8, hex('#3fbf5a')); g.cyl(0, -0.02, 0, 0.56, 0.5, 0.08, 8, hex('#2f9e4a')); g.box(0, 0.5, 0, 0.05, 0.25, 0.05, hex('#8a5a33')); g.tri([0, 0.68, 0], [0.32, 0.8, 0.05], [0.12, 0.62, 0.1], hex('#7fd05a'), [0, 0.5, -0.2]); }),
    foot: meshOf(g => g.box(0, 0, 0.05, 0.2, 0.16, 0.3, hex('#6b3f1f'), hex('#8a5a33'))),
    hand: meshOf(g => g.ico(0, 0, 0, 0.12, hex('#ffd9b3'), { sub: 0 })),
    scarf: meshOf(g => { g.cyl(0, 0, 0, 0.36, 0.34, 0.12, 10, hex('#3b8bff')); g.box(0.12, -0.25, -0.32, 0.14, 0.32, 0.06, hex('#3b8bff')); })
  };
  const SLIME = ['#5ee6b5', '#ff6ad5', '#6fc9ff'].map(c => meshOf(g => {
    g.ico(0, 0.45, 0, 0.55, hex(c), { sub: 1, s: [1, 0.85, 1], fn: cy => shade(hex(c), cy > 0.6 ? 1.15 : cy < -0.4 ? 0.7 : 1) });
    g.box(-0.17, 0.55, 0.47, 0.1, 0.2, 0.06, hex('#1d2433')); g.box(0.17, 0.55, 0.47, 0.1, 0.2, 0.06, hex('#1d2433'));
    g.box(-0.15, 0.62, 0.5, 0.04, 0.05, 0.04, hex('#ffffff')); g.box(0.19, 0.62, 0.5, 0.04, 0.05, 0.04, hex('#ffffff'));
  }));
  const COIN = meshOf(g => { g.m = RX(Math.PI / 2); g.cyl(0, -0.06, 0, 0.42, 0.42, 0.12, 12, COL.gold, hex('#ffe27a')); g.m = null; g.box(0, -0.18, 0.07, 0.1, 0.36, 0.02, hex('#fff3b0')); });
  const SHARD = meshOf(g => {
    const p = [[0, 0.9, 0], [0, -0.9, 0], [0.55, 0, 0], [-0.55, 0, 0], [0, 0, 0.55], [0, 0, -0.55]];
    [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5]].forEach(([a, b, c], k) => g.tri(p[a], p[b], p[c], k % 2 ? hex('#ffe27a') : hex('#ffb31a'), [0, 0, 0]));
  });
  const BEAMG = new Geo();
  for (let i = 0; i < 12; i++) {
    const a0 = i / 12 * 6.283, a1 = (i + 1) / 12 * 6.283, r = 0.5;
    for (let k = 0; k < 6; k++) {
      const y0 = k * 10, y1 = (k + 1) * 10, c0 = [y0 / 60, 0, 0], c1 = [y1 / 60, 0, 0];
      BEAMG.d.push(Math.cos(a0) * r, y0, Math.sin(a0) * r, 0, 1, 0, ...c0, Math.cos(a1) * r, y0, Math.sin(a1) * r, 0, 1, 0, ...c0, Math.cos(a1) * r, y1, Math.sin(a1) * r, 0, 1, 0, ...c1);
      BEAMG.d.push(Math.cos(a0) * r, y0, Math.sin(a0) * r, 0, 1, 0, ...c0, Math.cos(a1) * r, y1, Math.sin(a1) * r, 0, 1, 0, ...c1, Math.cos(a0) * r, y1, Math.sin(a0) * r, 0, 1, 0, ...c1);
    }
  }
  const BEAMM = upload(BEAMG);
  const CUBE = meshOf(g => g.box(0, -0.5, 0, 1, 1, 1, [1, 1, 1]));
  platforms.forEach(p => {
    if (p.fixed) return;
    p.mesh = meshOf(g => {
      if (p.kind === 'island') {
        g.cyl(0, -p.th, 0, p.hx * 1.12, p.hx * 1.18, p.th, 12, hex('#9a6a3f'), COL.grass1);
        g.cyl(0, -p.th - 4.2, 0, 0.6, p.hx * 1.12, 4.2, 12, COL.rock, null, false);
        roundTree(g, 2.6, 0, -1.8, 1, true);
        for (let k = 0; k < 14; k++) { const a = rng() * 6.28, r = R(1, 4.4), x = Math.cos(a) * r, z = Math.sin(a) * r; g.tri([x - 0.15, 0.18, z], [x + 0.15, 0.18, z + 0.06], [x, 0.18, z - 0.15], FLOWERS[k % 5], [x, -1, z]); }
      } else if (p.kind === 'grass') {
        g.cyl(0, -p.th, 0, p.hx * 1.08, p.hx * 1.15, p.th, 8, hex('#9a6a3f'), COL.grass1);
        g.cyl(0, -p.th - 1.4, 0, 0.3, p.hx * 1.08, 1.4, 8, COL.rock, null, false);
      } else {
        g.cyl(0, -p.th, 0, p.hx * 1.12, p.hx * 1.05, p.th, 9, COL.stone2, COL.stone);
      }
    });
    p.bx = p.x; p.by = p.y; p.bz = p.z; p.dx = p.dy = p.dz = 0;
  });
  if (platforms.find(p => p.kind === 'island')) colliders.push({ x: SKY[0] + 2.6, z: SKY[2] - 1.8, r: 0.3, top: SKY[1] + 4, bottom: SKY[1] - 0.5 });
  /* clouds */
  const clouds = Array.from({ length: 16 }, (_, k) => {
    const m = meshOf(g => { const n = 3 + (k % 3); for (let i = 0; i < n; i++) g.ico(i * 2.4 - n * 1.2, R(-0.3, 0.6), R(-1, 1), R(1.6, 2.6), hex('#ffffff'), { sub: 1, jitter: 0.15, s: [1.2, 0.75, 1], fn: cy => cy < -0.2 ? hex('#dfe8f5') : hex('#ffffff') }); });
    return { m, x: R(-140, 140), y: R(34, 46), z: R(-140, 140), v: R(0.6, 1.4) };
  });

  /* ── gameplay state ────────────────────────────────── */
  const coins = [];
  const trail = (a, b, step = 2.6) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = step; s < d - step / 2; s += step) { const x = lerp(a[0], b[0], s / d), z = lerp(a[1], b[1], s / d), h = groundH(x, z); if (h > 0.4) coins.push({ x, y: h + 1, z }); } };
  trail([SPAWN[0], SPAWN[2] - 4], [TEMPLE[0] + 6, TEMPLE[2] + 6]);
  trail([SPAWN[0] + 3, SPAWN[2] - 6], [PEAKC[0] - 6, PEAKC[1] + 14], 3.2);
  trail([SPAWN[0] + 6, SPAWN[2]], [shoreP[0], shoreP[1]], 3);
  trail([SPAWN[0] - 4, SPAWN[2] - 2], [LH[0] + 6, LH[2] + 2], 3.4);
  shards.forEach(s => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, x = s.x + Math.cos(a) * 3, z = s.z + Math.sin(a) * 3; const h = Math.max(groundH(x, z), s.y - 1.3); if (h > 0.4) coins.push({ x, y: h + 0.9, z }); } });
  platforms.forEach(p => { if (!p.fixed && p.kind !== 'island') coins.push({ x: p.x, y: p.y + 1.1, z: p.z, plat: p }); });
  coins.forEach(c => { c.got = false; c.ox = c.plat ? c.x - c.plat.x : 0; c.oy = c.plat ? c.y - c.plat.y : 0; c.oz = c.plat ? c.z - c.plat.z : 0; });

  const slimes = [];
  const addSlime = (x, z) => { const h = groundH(x, z); if (h > 1.2) slimes.push({ x, z, y: h, hx: x, hz: z, vy: 0, t: R(0.2, 1.5), dir: rng() * 6.28, sq: 0, kind: slimes.length % 3, dead: 0, ground: true }); };
  shards.slice(5).forEach(s => { addSlime(s.x + 3.5, s.z + 1); addSlime(s.x - 2.5, s.z - 3); });
  for (let k = 0; k < 10; k++) { const a = rng() * 6.28, r = R(15, 55); addSlime(Math.cos(a) * r, Math.sin(a) * r); }

  const P = { x: SPAWN[0], y: groundH(SPAWN[0], SPAWN[2]), z: SPAWN[2], vx: 0, vy: 0, vz: 0, yaw: Math.PI, ground: true, jumps: 0, on: null,
    hearts: 3, inv: 0, safe: [SPAWN[0], 3, SPAWN[2]], walk: 0, spin: 0, squash: 0, hurtT: 0 };
  let nShards = 0, nCoins = 0, started = false, won = false, startTime = 0, time = 0;
  const cam = { yaw: 0, pitch: 0.36, dist: 9.5, x: 0, y: 30, z: 90 };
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
  cv.addEventListener('wheel', e => { e.preventDefault(); cam.dist = clamp(cam.dist + e.deltaY * 0.01, 4.5, 18); }, { passive: false });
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
    for (let i = 0; i < n; i++) parts.push({ x, y, z, vx: R(-1, 1) * sp, vy: R(0.3, 1.4) * sp, vz: R(-1, 1) * sp, l: R(0.5, 0.9), col: hex(col), s: size * R(0.7, 1.3) });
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
  function movePlatforms(t, dt) {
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
    if (Math.hypot(wx, wz) > 0.5) { const ty = Math.atan2(wx, wz); let d = ty - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, 12 * dt); P.walk += Math.hypot(P.vx, P.vz) * dt * 2.2; }
    if (jumpQ) {
      if (P.ground || P.coyote > 0) { P.vy = 9.2; P.ground = false; P.jumps = 1; P.coyote = 0; SFX.jump(); P.squash = -0.25; burst(P.x, P.y + 0.1, P.z, '#ffffff', 5, 1.5, 0.1); }
      else if (P.jumps < 2) { P.vy = 8.4; P.jumps = 2; P.spin = 1; SFX.jump2(); burst(P.x, P.y + 0.4, P.z, '#ffe27a', 8, 2, 0.1); }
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
      if (!wasGround && P.vy < -8) { P.squash = 0.35; SFX.land(); burst(P.x, support + 0.05, P.z, '#ffffff', 6, 1.6, 0.1); }
      P.y = support; P.vy = 0; P.ground = true; P.jumps = 0; P.on = on; P.coyote = 0.12; P.hurtT = 0;
      if (support > 0.6 && !on) P.safe = [P.x, support, P.z];
      if (on && !on.move && !on.bob) P.safe = [P.x, support, P.z];
    } else {
      if (P.ground) P.coyote = 0.12;
      P.ground = false; P.on = null; P.coyote = Math.max(0, (P.coyote || 0) - dt);
    }
    /* deep water or the void: splash back to the last safe spot */
    if ((P.y < -0.9 && groundH(P.x, P.z) < -1.0) || P.y < -12) {
      SFX.splash(); burst(P.x, 0.2, P.z, '#bff3ff', 18, 3, 0.16);
      P.hearts--; drawHearts();
      if (P.hearts <= 0) respawn(true); else { respawn(false); say('Splash!<small>Deep water is too deep. Use the stepping stones.</small>', 1800); }
    }
    if (P.inv > 0) P.inv -= dt;
    P.spin = Math.max(0, P.spin - dt * 2.2);
    P.squash *= Math.pow(0.0005, dt);
  }
  function slimesUpdate(dt) {
    slimes.forEach(s => {
      if (s.dead) { s.dead -= dt; return; }
      const gh = groundH(s.x, s.z);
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
          s.dead = 6; P.vy = 10; P.jumps = 1; SFX.stomp(); burst(s.x, s.y + 0.5, s.z, ['#5ee6b5', '#ff6ad5', '#6fc9ff'][s.kind], 16, 4, 0.16);
          for (let k = 0; k < 3; k++) coins.push({ x: s.x + Math.cos(k * 2.1) * 1.2, y: s.y + 1, z: s.z + Math.sin(k * 2.1) * 1.2, got: false, ox: 0, oy: 0, oz: 0 });
        } else hurt(s.x, s.z);
      }
    });
    slimes.forEach(s => { if (s.dead < 0) { s.dead = 0; s.x = s.hx; s.z = s.hz; s.y = groundH(s.hx, s.hz); } });
  }
  function collect(t) {
    coins.forEach(c => {
      if (c.got) return;
      if (c.plat) { c.x = c.plat.x + c.ox; c.y = c.plat.y + c.oy; c.z = c.plat.z + c.oz; }
      if (Math.hypot(P.x - c.x, P.y + 0.7 - c.y, P.z - c.z) < 1.15) {
        c.got = true; nCoins++; hudCoins.textContent = nCoins; bump(hudCoins); SFX.coin(); burst(c.x, c.y, c.z, '#ffe27a', 6, 2.5, 0.09);
        if (nCoins % 50 === 0 && P.hearts < 3) { P.hearts++; drawHearts(); say('+1 heart!'); }
      }
    });
    shards.forEach(s => {
      if (s.got || Math.hypot(P.x - s.x, P.y + 0.7 - s.y, P.z - s.z) > 1.5) return;
      s.got = true; nShards++; hudShards.textContent = nShards; bump(hudShards); SFX.shard(); burst(s.x, s.y, s.z, '#ffc93c', 30, 6, 0.18);
      if (P.hearts < 3) { P.hearts = 3; drawHearts(); }
      if (nShards === 12) win(); else say(`Sun shard ${nShards}/12!`);
    });
  }
  function win() {
    won = true; const s = Math.round((performance.now() - startTime) / 1000);
    $('winstats').innerHTML = `All 12 shards in <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b> with <b>${nCoins}</b> coins.`;
    $('win').hidden = false;
    for (let k = 0; k < 6; k++) setTimeout(() => burst(P.x + R(-4, 4), P.y + R(5, 9), P.z + R(-4, 4), ['#ffc93c', '#ff6ad5', '#6fc9ff', '#5ee6b5'][k % 4], 40, 7, 0.2), k * 350);
  }
  $('again').addEventListener('click', () => { $('win').hidden = true; });

  /* ── render ────────────────────────────────────────── */
  const SUN = norm([-0.62, 0.62, 0.36]), SUNCOL = [1.0, 0.94, 0.82], FOG = [0.74, 0.86, 0.96];
  const LVP = mul(ortho(-95, 95, -95, 95, 1, 320), look([SUN[0] * 150, SUN[1] * 150, SUN[2] * 150], [0, 0, 0], [0, 1, 0]));
  const waterG = new Geo();
  { const n = 110, s = 640 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -320 + i * s, z = -320 + j * s; waterG.d.push(x, 0, z, 0, 1, 0, 0, 0, 0, x + s, 0, z, 0, 1, 0, 0, 0, 0, x + s, 0, z + s, 0, 1, 0, 0, 0, 0, x, 0, z, 0, 1, 0, 0, 0, 0, x + s, 0, z + s, 0, 1, 0, 0, 0, 0, x, 0, z + s, 0, 1, 0, 0, 0, 0); } }
  const WATERM = upload(waterG);

  let VP = I4(), camPos = [0, 30, 90];
  function drawList(t) {
    const L = [{ mesh: WORLD, m: I4() }];
    platforms.forEach(p => { if (p.mesh) L.push({ mesh: p.mesh, m: T4(p.x, p.y, p.z) }); });
    /* Pip: a little explorer in a leaf hat */
    if (!(P.inv > 0 && Math.floor(t * 12) % 2)) {
      const moving = Math.hypot(P.vx, P.vz) > 0.6 && P.ground, sw = moving ? Math.sin(P.walk * 3) : 0;
      const sq = P.squash, bob = moving ? Math.abs(Math.sin(P.walk * 3)) * 0.08 : Math.sin(t * 2) * 0.02;
      const base = chain(T4(P.x, P.y, P.z), RY(P.yaw + P.spin * Math.PI * 4), S4(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5));
      const air = P.ground ? 0 : 0.5;
      L.push({ mesh: PIP.foot, m: chain(base, T4(-0.17, 0.0, sw * 0.22), RX(sw * 0.5 - air)) });
      L.push({ mesh: PIP.foot, m: chain(base, T4(0.17, 0.0, -sw * 0.22), RX(-sw * 0.5 - air)) });
      L.push({ mesh: PIP.body, m: chain(base, T4(0, 0.52 + bob, 0)) });
      L.push({ mesh: PIP.scarf, m: chain(base, T4(0, 0.86 + bob, 0)) });
      L.push({ mesh: PIP.head, m: chain(base, T4(0, 1.22 + bob, 0.02), RX(moving ? 0.08 : 0)) });
      L.push({ mesh: PIP.hat, m: chain(base, T4(0, 1.5 + bob, -0.02), RZ(0.12), RX(-0.12 - (P.ground ? 0 : P.vy * 0.02))) });
      const arm = P.ground ? sw * 0.25 : 0.35;
      L.push({ mesh: PIP.hand, m: chain(base, T4(-0.46, 0.6 + bob + (P.ground ? 0 : 0.3), -arm)) });
      L.push({ mesh: PIP.hand, m: chain(base, T4(0.46, 0.6 + bob + (P.ground ? 0 : 0.3), arm)) });
    }
    slimes.forEach(s => {
      if (s.dead) return;
      const st = s.ground ? s.sq : -0.25 + s.sq;
      L.push({ mesh: SLIME[s.kind], m: chain(T4(s.x, s.y, s.z), RY(Math.PI / 2 - s.dir), S4(1 + st * 0.4, 1 - st, 1 + st * 0.4)) });
    });
    coins.forEach(c => { if (!c.got && Math.hypot(c.x - camPos[0], c.z - camPos[2]) < 90) L.push({ mesh: COIN, m: chain(T4(c.x, c.y + Math.sin(t * 3 + c.x) * 0.08, c.z), RY(t * 3 + c.z)), emit: 0.25 }); });
    shards.forEach(s => { if (!s.got) L.push({ mesh: SHARD, m: chain(T4(s.x, s.y + Math.sin(t * 2 + s.x) * 0.2, s.z), RY(t * 1.5)), emit: 0.55 }); });
    parts.forEach(p => L.push({ mesh: CUBE, m: chain(T4(p.x, p.y, p.z), S4(p.s * Math.min(1, p.l * 3))), tint: p.col, emit: 0.7, noShadow: true }));
    clouds.forEach(c => L.push({ mesh: c.m, m: T4(c.x, c.y, c.z), emit: 0.35, noShadow: true }));
    return L;
  }
  function render(t) {
    const w = cv.width, h = cv.height, L = drawList(t);
    /* 1. shadows */
    gl.bindFramebuffer(gl.FRAMEBUFFER, smFb); gl.viewport(0, 0, SM, SM);
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    gl.useProgram(DEPTH.p); gl.uniformMatrix4fv(DEPTH.u.uLVP, false, LVP);
    L.forEach(d => { if (d.noShadow) return; gl.uniformMatrix4fv(DEPTH.u.uM, false, d.m); gl.bindVertexArray(d.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, d.mesh.n); });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    /* 2. sky */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.clearColor(...FOG, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const asp = w / h, fov = asp < 1 ? 1.15 : 0.95, tgt = [P.x, P.y + 1.3, P.z];
    const view = look(camPos, started ? tgt : [0, 6, 0], [0, 1, 0]);
    VP = mul(persp(fov, asp, 0.2, 600), view);
    const F = norm(sub(started ? tgt : [0, 6, 0], camPos)), Rr = norm(cross(F, [0, 1, 0])), U = cross(Rr, F);
    gl.depthMask(false); gl.useProgram(SKYP.p);
    gl.uniform3fv(SKYP.u.uF, F); gl.uniform3fv(SKYP.u.uR, Rr); gl.uniform3fv(SKYP.u.uU, U); gl.uniform3fv(SKYP.u.uSun, SUN); gl.uniform3fv(SKYP.u.uFog, FOG);
    gl.uniform1f(SKYP.u.uTan, Math.tan(fov / 2)); gl.uniform1f(SKYP.u.uAsp, asp);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    /* 3. lit geometry */
    const fogD = 0.000018;
    gl.useProgram(LIT.p);
    gl.uniformMatrix4fv(LIT.u.uVP, false, VP); gl.uniformMatrix4fv(LIT.u.uLVP, false, LVP);
    gl.uniform3fv(LIT.u.uSun, SUN); gl.uniform3fv(LIT.u.uSunCol, SUNCOL); gl.uniform3fv(LIT.u.uCam, camPos); gl.uniform3fv(LIT.u.uFog, FOG);
    gl.uniform1f(LIT.u.uTime, t); gl.uniform1f(LIT.u.uFogD, fogD);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, smTex); gl.uniform1i(LIT.u.uShadow, 0);
    L.forEach(d => {
      gl.uniformMatrix4fv(LIT.u.uM, false, d.m); gl.uniform3fv(LIT.u.uTint, d.tint || [1, 1, 1]);
      gl.uniform1f(LIT.u.uEmit, d.emit || 0);
      gl.bindVertexArray(d.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, d.mesh.n);
    });
    /* 4. water */
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(WATER.p);
    gl.uniformMatrix4fv(WATER.u.uVP, false, VP); gl.uniformMatrix4fv(WATER.u.uLVP, false, LVP);
    gl.uniform1f(WATER.u.uTime, t); gl.uniform1f(WATER.u.uHalf, HALF); gl.uniform1f(WATER.u.uFogD, fogD);
    gl.uniform3fv(WATER.u.uSun, SUN); gl.uniform3fv(WATER.u.uCam, camPos); gl.uniform3fv(WATER.u.uFog, FOG);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, smTex); gl.uniform1i(WATER.u.uShadow, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.uniform1i(WATER.u.uDepth, 1);
    gl.bindVertexArray(WATERM.vao); gl.drawArrays(gl.TRIANGLES, 0, WATERM.n);
    /* 5. light beams over the shards */
    gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(BEAM.p);
    gl.uniformMatrix4fv(BEAM.u.uVP, false, VP); gl.uniform3fv(BEAM.u.uColor, [1, 0.78, 0.3]);
    gl.uniform1f(BEAM.u.uA, 0.16 + Math.sin(t * 2) * 0.03);
    shards.forEach(s => { if (s.got) return; gl.uniformMatrix4fv(BEAM.u.uM, false, chain(T4(s.x, s.y - 1, s.z), S4(1, 1, 1))); gl.bindVertexArray(BEAMM.vao); gl.drawArrays(gl.TRIANGLES, 0, BEAMM.n); });
    gl.disable(gl.BLEND); gl.depthMask(true);
  }

  /* ── camera ────────────────────────────────────────── */
  function updateCam(dt, t) {
    if (!started) {
      const a = t * 0.07;
      camPos = [Math.sin(a) * 95, 34, Math.cos(a) * 95];
      return;
    }
    if (keys.q) cam.yaw += 1.8 * dt; if (keys.e) cam.yaw -= 1.8 * dt;
    const tgt = [P.x, P.y + 1.3, P.z];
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
    const dpr = Math.min(devicePixelRatio || 1, innerWidth < 900 ? 1.6 : 2);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  }
  addEventListener('resize', resize); resize();
  let last = performance.now(), nearSign = false;
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now; time += dt;
    movePlatforms(time, dt);
    if (started) {
      physics(dt); slimesUpdate(dt); collect(time);
      const near = Math.hypot(P.x - TUR[0], P.z - TUR[2]) < 4;
      if (near !== nearSign) {
        nearSign = near; bubble.hidden = !near;
        bubble.innerHTML = `<b>Old Shellby</b>${nShards >= 12 ? 'You did it! The sun is whole again. Feel free to keep wandering.' : `The sun broke into twelve shards. Follow the golden beams! Some are high up: the floating steps behind the hill lead to a sky island, and the old lighthouse has stones to climb. ${12 - nShards} still out there.`}`;
      }
      /* compass to the nearest shard */
      let best = null, bd = 1e9;
      shards.forEach(s => { if (!s.got) { const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < bd) { bd = d; best = s; } } });
      if (best) {
        const a = Math.atan2(best.x - P.x, best.z - P.z), rel = a - (cam.yaw + Math.PI);
        arrow.style.transform = `rotate(${-rel}rad)`; distEl.textContent = Math.round(bd) + ' m';
      } else distEl.textContent = 'all found!';
    }
    clouds.forEach(c => { c.x += c.v * dt; if (c.x > 160) c.x = -160; });
    parts.forEach(p => { p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.l -= dt; });
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].l <= 0) parts.splice(i, 1);
    updateCam(dt, time);
    render(time);
    requestAnimationFrame(frame);
  }
  function start() {
    if (started) return;
    started = true; startTime = performance.now(); audioOn();
    if (innerWidth < innerHeight) cam.dist = 11.5;
    $('intro').hidden = true; $('hud').hidden = false;
    if (matchMedia('(pointer: coarse)').matches) $('touch').hidden = false;
    cam.yaw = Math.atan2(P.x - 0, P.z - 0) * 0 + 0.15; camPos = [P.x + 4, P.y + 6, P.z + 12];
    say('Find the 12 sun shards!<small>Talk to the old turtle for a hint.</small>', 3200);
  }
  $('start').addEventListener('click', start);
  window.__isle = { P, shards, platforms, groundH, LH, SKY, ISLET, cam };
  requestAnimationFrame(t => { last = t; frame(t); });
})();
