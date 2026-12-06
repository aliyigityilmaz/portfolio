/* ═══════════════════════════════════════════════════════════
   POCKET ARCADE — engine
   input (keys, joystick, buttons, touch) · chiptune sfx · particles
   pixel text · high scores · menu · fixed 60 Hz game loop
   Games register themselves with ARC.add({ id, name, color, icon, help, create(E) }).
═══════════════════════════════════════════════════════════ */
(() => {
  const W = 320, H = 320, FONT = '"Press Start 2P", monospace';
  const cv = document.getElementById('screen'), g = cv.getContext('2d');
  const info = document.getElementById('info');
  const DEFAULT_INFO = info.textContent;
  const GAMES = [];
  const EXTRA = [{ id: 'isle', name: 'TINY ISLE 3D', color: '#ffcf5a', link: '../isle/', help: '',
    icon: ['...yy...', '..yyyy..', '...gg...', '..gggg..', '.gggggg.', 'bbbnnbbb', 'bbbbbbbb', '.bbbbbb.'] }];

  /* ── input ─────────────────────────────────────────── */
  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right', Space: 'a', KeyZ: 'a', KeyJ: 'a', Enter: 'a', KeyX: 'b', KeyK: 'b',
    ShiftLeft: 'b', ShiftRight: 'b', Escape: 'esc', KeyP: 'pause', KeyM: 'mute' };
  const held = {}, ptr = { x: 160, y: 160, down: false, tap: false, over: false };
  let queued = {}, hits = {};
  const press = k => { if (!held[k]) queued[k] = true; held[k] = true; wake(); };
  const release = k => { held[k] = false; };
  addEventListener('keydown', e => {
    const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); press(k);
  });
  addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) release(k); });
  addEventListener('blur', () => { for (const k in held) held[k] = false; });

  const local = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  let swipe = null;
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    [ptr.x, ptr.y] = local(e); ptr.down = ptr.tap = ptr.over = true; wake();
    swipe = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  cv.addEventListener('pointermove', e => { [ptr.x, ptr.y] = local(e); ptr.over = true; });
  cv.addEventListener('pointerup', e => {
    ptr.down = false;
    if (swipe) {
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      if (Math.hypot(dx, dy) > 22 && performance.now() - swipe.t < 450)
        queued[Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')] = true;
    }
    swipe = null;
  });
  cv.addEventListener('pointercancel', () => { ptr.down = false; swipe = null; });
  cv.addEventListener('pointerleave', () => { ptr.over = false; });

  /* joystick: drag a finger (or the mouse) around the base, 8-way */
  const pad = document.getElementById('pad'), knob = pad.querySelector('.knob');
  let padDirs = [];
  const setPad = dirs => {
    ['up', 'down', 'left', 'right'].forEach(d => {
      if (dirs.includes(d) && !padDirs.includes(d)) press(d);
      if (!dirs.includes(d) && padDirs.includes(d)) release(d);
    });
    padDirs = dirs;
  };
  const padAt = e => {
    const r = pad.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    if (Math.hypot(dx, dy) < r.width * 0.13) return setPad([]);
    const d = [];
    if (Math.abs(dx) > Math.abs(dy) * 0.45) d.push(dx > 0 ? 'right' : 'left');
    if (Math.abs(dy) > Math.abs(dx) * 0.45) d.push(dy > 0 ? 'down' : 'up');
    setPad(d);
  };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); padAt(e); });
  pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) padAt(e); });
  ['pointerup', 'pointercancel'].forEach(t => pad.addEventListener(t, () => setPad([])));

  document.querySelectorAll('[data-k]').forEach(b => {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('on'); press(k); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => { b.classList.remove('on'); release(k); }));
  });

  /* ── sound: tiny square-wave synth ─────────────────── */
  let ac = null, muted = localStorage.getItem('arc-mute') === '1';
  const muteBtn = document.getElementById('mute');
  const showMute = () => { muteBtn.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON'; muteBtn.setAttribute('aria-pressed', muted); };
  function wake() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ } }
    else if (ac.state === 'suspended') ac.resume();
  }
  function toggleMute() { muted = !muted; localStorage.setItem('arc-mute', muted ? '1' : '0'); showMute(); }
  muteBtn.addEventListener('click', toggleMute); showMute();
  function tone(f, d, type = 'square', vol = 0.07, slide = 0, delay = 0) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), v = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + d);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(v).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
  }
  let noiseBuf = null;
  function noise(d, vol = 0.12, f = 900) {
    if (!ac || muted) return;
    if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const c = noiseBuf.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1; }
    const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), v = ac.createGain(), t = ac.currentTime;
    s.buffer = noiseBuf; fl.type = 'lowpass'; fl.frequency.value = f;
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl).connect(v).connect(ac.destination); s.start(t); s.stop(t + d);
  }
  const SFX = {
    blip: () => tone(660, 0.05, 'square', 0.05),
    hit: () => tone(470, 0.07),
    wall: () => tone(235, 0.06),
    eat: () => tone(520, 0.05, 'triangle', 0.12, 1.7),
    dot: () => tone(880, 0.025, 'triangle', 0.06),
    coin: () => { tone(988, 0.07); tone(1319, 0.16, 'square', 0.07, 0, 0.07); },
    shoot: () => tone(1100, 0.12, 'square', 0.04, 0.2),
    laser: () => tone(1600, 0.09, 'sawtooth', 0.03, 0.3),
    boom: () => { noise(0.5, 0.22, 700); tone(90, 0.4, 'triangle', 0.15, 0.4); },
    small: () => noise(0.16, 0.12, 2200),
    die: () => { tone(520, 0.8, 'square', 0.07, 0.15); noise(0.3, 0.08, 1200); },
    jump: () => tone(280, 0.16, 'square', 0.05, 2.4),
    hop: () => tone(520, 0.06, 'triangle', 0.09, 1.5),
    power: () => [0, 1, 2, 3, 4].forEach(i => tone(392 * Math.pow(1.26, i), 0.09, 'square', 0.05, 0, i * 0.06)),
    start: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.1, 'square', 0.06, 0, i * 0.09)),
    select: () => { tone(784, 0.06); tone(1175, 0.1, 'square', 0.06, 0, 0.06); },
    thrust: () => noise(0.09, 0.05, 380),
    beat: n => tone(n ? 55 : 49, 0.12, 'triangle', 0.22)
  };

  /* ── drawing helpers ───────────────────────────────── */
  const PAL = { w: '#ffffff', r: '#ff4d5e', y: '#ffcf5a', g: '#5ee6b5', G: '#2f9e6a', b: '#6fc9ff', B: '#3b5bff', p: '#c77dff',
    o: '#ff9a3c', k: '#15161c', n: '#9a6232', s: '#9aa3b8', S: '#5c6478', c: '#7ff3ff', m: '#ff6ad5', e: '#ffd9b3' };
  function spr(rows, pal = {}, s = 1) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), P = Object.assign({}, PAL, pal);
    c.width = rows[0].length * s; c.height = rows.length * s;
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.' && P[ch]) { x.fillStyle = P[ch]; x.fillRect(i * s, j * s, s, s); } }));
    return c;
  }
  function text(s, x, y, c = '#fff', al = 'left', sz = 8, shadow = true) {
    g.font = sz + 'px ' + FONT; g.textAlign = al; g.textBaseline = 'top';
    if (shadow) { g.fillStyle = 'rgba(0,0,0,.75)'; g.fillText(s, x + 1, y + 1); }
    g.fillStyle = c; g.fillText(s, x, y);
  }
  const DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
    '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111'];
  function big(str, x, y, s, c, al = 'left') {
    str = String(str); const w = str.length * 4 * s - s;
    if (al === 'center') x -= w / 2; else if (al === 'right') x -= w;
    g.fillStyle = c;
    [...str].forEach((ch, k) => { const d = DIG[+ch]; if (d) for (let i = 0; i < 15; i++) if (d[i] === '1') g.fillRect(x + k * 4 * s + (i % 3) * s, y + (i / 3 | 0) * s, s, s); });
  }
  const pad6 = n => String(Math.min(999999, n | 0)).padStart(6, '0');
  const HEART = spr(['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...']);

  /* ── particles, score pop-ups, shake ───────────────── */
  let parts = [], pops = [], shakeA = 0;
  function burst(x, y, c, n = 12, sp = 2, life = 30) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = sp * (0.3 + Math.random() * 0.7);
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: life * (0.5 + Math.random() * 0.5), m: life, c });
    }
  }
  const pop = (x, y, s, c = '#fff') => pops.push({ x, y, s: String(s), c, l: 50 });

  /* ── the object every game gets ────────────────────── */
  const E = {
    W, H, g, ptr, PAL,
    held: k => !!held[k], hit: k => !!hits[k],
    sfx: (n, a) => SFX[n] && SFX[n](a), tone, noise, burst, pop, text, big, spr,
    shake: a => { shakeA = Math.max(shakeA, a); },
    rnd: (a, b) => a + Math.random() * (b - a), ri: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    score: 0, lives: 3, level: 1, frame: 0, extraAt: 0,
    add(n) {
      E.score += n;
      if (E.extraAt && E.score >= E.extraAt) { E.lives++; E.extraAt += E.extraAt; E.sfx('power'); }
    },
    over(msg) { if (mode === 'play') { mode = 'over'; overMsg = msg || 'GAME OVER'; overT = 0; saveHi(); } }
  };

  /* ── modes: menu → ready → play ⇄ pause → over ─────── */
  let mode = 'menu', cur = null, game = null, sel = 0, overMsg = '', overT = 0, readyT = 0, newHi = false, items = [], icons = {};
  const hiOf = id => +(localStorage.getItem('arc-hi-' + id) || 0);
  function saveHi() {
    newHi = E.score > 0 && E.score > hiOf(cur.id);
    if (newHi) localStorage.setItem('arc-hi-' + cur.id, E.score);
    E.sfx(/WIN|CLEAR/.test(overMsg) ? 'power' : 'die');
  }
  function start(def) {
    cur = def; Object.assign(E, { score: 0, lives: 3, level: 1, extraAt: 0 }); parts = []; pops = [];
    game = def.create(E); mode = 'ready'; readyT = 100; E.sfx('start');
    info.textContent = def.help; history.replaceState(null, '', '#' + def.id);
  }
  function toMenu() { mode = 'menu'; game = null; info.textContent = DEFAULT_INFO; history.replaceState(null, '', location.pathname); }
  function choose(it) { if (it.link) { E.sfx('select'); location.href = it.link; } else start(it); }

  const LIST_Y = 66, ROW = 23;
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, z: 0.2 + Math.random() * 1.2 }));
  function menuUpdate() {
    const n = items.length;
    if (hits.up) { sel = (sel + n - 1) % n; E.sfx('blip'); }
    if (hits.down) { sel = (sel + 1) % n; E.sfx('blip'); }
    if (hits.left) { sel = Math.max(0, sel - 5); E.sfx('blip'); }
    if (hits.right) { sel = Math.min(n - 1, sel + 5); E.sfx('blip'); }
    if (ptr.tap) { const i = Math.floor((ptr.y - LIST_Y + 3) / ROW); if (i >= 0 && i < n) { sel = i; return choose(items[i]); } }
    if (hits.a) choose(items[sel]);
  }
  function drawMenu() {
    stars.forEach(s => { s.y += s.z * 0.5; if (s.y > H) { s.y = 0; s.x = Math.random() * W; } g.fillStyle = `rgba(200,210,255,${s.z / 1.6})`; g.fillRect(s.x | 0, s.y | 0, s.z > 1 ? 2 : 1, s.z > 1 ? 2 : 1); });
    const f = E.frame;
    text('POCKET', W / 2, 12, '#8b93a7', 'center');
    const title = 'ARCADE';
    [...title].forEach((ch, i) => {
      const hue = (f * 2 + i * 40) % 360, y = 26 + Math.sin(f / 12 + i * 0.7) * 2;
      text(ch, W / 2 - 66 + i * 24 + 6, y, `hsl(${hue},95%,65%)`, 'center', 16);
    });
    items.forEach((it, i) => {
      const y = LIST_Y + i * ROW, on = i === sel;
      if (on) {
        g.fillStyle = it.color + '2e'; g.fillRect(10, y - 4, W - 20, ROW - 3);
        g.fillStyle = it.color; g.fillRect(10, y - 4, 3, ROW - 3);
        if ((f >> 4) & 1) text('>', 18, y + 1, it.color);
      }
      g.drawImage(icons[it.id], 30, y - 2);
      text(it.name, 54, y + 1, on ? '#fff' : '#b8bfd2');
      if (!it.link) text(pad6(hiOf(it.id)), W - 16, y + 1, on ? it.color : '#555d72', 'right');
      else text('PLAY', W - 16, y + 1, on ? it.color : '#555d72', 'right');
    });
    if ((f >> 5) & 1) text('PRESS A OR TAP A GAME', W / 2, H - 14, '#ffcf5a', 'center');
  }
  function drawHud() {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, 15);
    text(pad6(E.score), 4, 4, '#fff');
    text('HI ' + pad6(Math.max(hiOf(cur.id), E.score)), 104, 4, cur.color);
    text('L' + E.level, 218, 4, '#8b93a7');
    for (let i = 0; i < Math.min(E.lives, 4); i++) g.drawImage(HEART, W - 12 - i * 10, 4);
  }
  function panel(h) {
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 15, W, H - 15);
    const y = (H - h) / 2;
    g.fillStyle = '#0b0c12'; g.fillRect(40, y, W - 80, h);
    g.strokeStyle = cur.color; g.lineWidth = 2; g.strokeRect(41, y + 1, W - 82, h - 2);
    return y;
  }
  function drawOverlay() {
    const f = E.frame;
    if (mode === 'ready') {
      const y = panel(84);
      text(cur.name, W / 2, y + 16, cur.color, 'center', 16);
      text(cur.help.toUpperCase().slice(0, 28), W / 2, y + 44, '#b8bfd2', 'center');
      if ((f >> 3) & 1) text('READY!', W / 2, y + 62, '#fff', 'center');
    } else if (mode === 'pause') {
      const y = panel(60); text('PAUSED', W / 2, y + 16, '#fff', 'center', 16); text('A TO RESUME', W / 2, y + 40, '#8b93a7', 'center');
    } else if (mode === 'over') {
      const y = panel(124);
      text(overMsg, W / 2, y + 16, /WIN|CLEAR/.test(overMsg) ? '#5ee6b5' : '#ff4d5e', 'center', 16);
      text('SCORE ' + pad6(E.score), W / 2, y + 46, '#fff', 'center');
      if (newHi) { if ((f >> 3) & 1) text('NEW HIGH SCORE!', W / 2, y + 62, '#ffcf5a', 'center'); }
      else text('HI ' + pad6(hiOf(cur.id)), W / 2, y + 62, '#8b93a7', 'center');
      if (overT > 40) { text('A / TAP  RETRY', W / 2, y + 86, '#fff', 'center'); text('B  MENU', W / 2, y + 102, '#8b93a7', 'center'); }
    }
  }

  /* ── loop ─────────────────────────────────────────── */
  function step() {
    hits = queued; queued = {}; E.frame++;
    if (hits.mute) toggleMute();
    if (hits.esc) { if (mode !== 'menu') { toMenu(); E.sfx('select'); } }
    else if (mode === 'menu') menuUpdate();
    else if (mode === 'ready') { if (--readyT <= 0 || (readyT < 70 && (hits.a || ptr.tap))) mode = 'play'; }
    else if (mode === 'play') { if (hits.pause) mode = 'pause'; else game.update(); }
    else if (mode === 'pause') { if (hits.pause || hits.a || ptr.tap) mode = 'play'; }
    else if (mode === 'over') { overT++; if (overT > 40) { if (hits.a || ptr.tap) start(cur); else if (hits.b) toMenu(); } }
    ptr.tap = false;
    parts = parts.filter(p => { p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; return --p.l > 0; });
    pops = pops.filter(p => { p.y -= 0.4; return --p.l > 0; });
    shakeA *= 0.86;
  }
  function render() {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0; g.imageSmoothingEnabled = false;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (shakeA > 0.4) g.translate(Math.round((Math.random() - 0.5) * shakeA * 2), Math.round((Math.random() - 0.5) * shakeA * 2));
    if (mode === 'menu') drawMenu();
    else {
      g.save(); game.draw(g); g.restore();
      parts.forEach(p => { g.globalAlpha = Math.min(1, p.l / p.m * 1.6); g.fillStyle = p.c; g.fillRect(p.x | 0, p.y | 0, 2, 2); });
      g.globalAlpha = 1;
      pops.forEach(p => text(p.s, p.x, p.y, p.c, 'center'));
      g.setTransform(1, 0, 0, 1, 0, 0);
      drawHud(); drawOverlay();
    }
    const kx = (held.right ? 1 : 0) - (held.left ? 1 : 0), ky = (held.down ? 1 : 0) - (held.up ? 1 : 0);
    knob.style.transform = `translate(${kx * 28}%, ${ky * 28}%)`;
  }
  let last = performance.now(), acc = 0;
  function tick(now) {
    acc += Math.min(100, now - last); last = now;
    while (acc >= 1000 / 60) { step(); acc -= 1000 / 60; }
    render(); requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') mode = 'pause'; });

  document.getElementById('full').addEventListener('click', () => {
    const el = document.querySelector('.cab');
    if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  });

  window.ARC = {
    add: def => GAMES.push(def),
    boot() {
      items = GAMES.concat(EXTRA);
      items.forEach(it => { icons[it.id] = spr(it.icon, { x: it.color }, 2); });
      const deep = items.find(it => '#' + it.id === location.hash && !it.link);
      const go = () => { if (deep) start(deep); requestAnimationFrame(t => { last = t; tick(t); }); };
      (document.fonts ? document.fonts.load('8px "Press Start 2P"').catch(() => {}) : Promise.resolve()).then(go);
    }
  };
})();
