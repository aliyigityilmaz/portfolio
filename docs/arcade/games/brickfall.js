/* BRICKFALL — break every brick. Capsules: W wide paddle, M multiball, S slow ball, + extra life. */
ARC.add({
  id: 'brickfall', name: 'BRICKFALL', color: '#ff9a3c', help: 'Move with arrows or drag · A launch',
  icon: ['rrrrrrrr', 'oooooooo', 'yy.yyyyy', '........', '....w...', '........', '..xxxx..', '........'],
  create(E) {
    const BW = 24, BH = 10, COLS = 12, TOPY = 40, PY = 298;
    const ROWC = ['#ff4d5e', '#ff9a3c', '#ffcf5a', '#5ee6b5', '#34d6ff', '#8b7bff', '#ff6ad5', '#c77dff'];
    const LAYOUTS = [
      r => true,
      (r, c) => Math.abs(c - 5.5) < r + 1,
      (r, c) => (r + c) % 2 === 0 || r === 0 ? (r === 3 && c % 4 === 1 ? 'S' : true) : false,
      (r, c) => (c < 4 || c > 7 || r < 2) ? true : (r === 5 ? 'S' : false),
      (r, c) => ((c % 3) !== 1) ? (r % 3 === 2 && c % 3 === 0 ? 'S' : true) : r < 3
    ];
    let bricks, balls, pad, caps, wideT, slowT, stuck, serveDelay;

    function build() {
      bricks = [];
      const lay = LAYOUTS[(E.level - 1) % LAYOUTS.length], rows = Math.min(8, 6 + Math.floor((E.level - 1) / 2));
      for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
        const v = lay(r, c); if (!v) continue;
        bricks.push({ x: 10 + c * (BW + 1), y: TOPY + r * (BH + 1), r, hp: v === 'S' ? 99 : (r < Math.floor(E.level / 2) ? 2 : 1), steel: v === 'S', hitT: 0 });
      }
      reset();
    }
    function reset() {
      pad = { x: E.W / 2, w: 46 }; caps = []; wideT = 0; slowT = 0; stuck = true; serveDelay = 20;
      balls = [{ x: E.W / 2, y: PY - 5, vx: 0, vy: 0, sp: 2.8 + E.level * 0.15 }];
    }
    build();

    function launch(b) { const a = -Math.PI / 2 + E.rnd(-0.5, 0.5); b.vx = Math.cos(a) * b.sp; b.vy = Math.sin(a) * b.sp; }
    function moveBall(b) {
      const speed = slowT ? 0.65 : 1, steps = 4;
      for (let s = 0; s < steps; s++) {
        b.x += b.vx * speed / steps; b.y += b.vy * speed / steps;
        if (b.x < 5) { b.x = 5; b.vx = Math.abs(b.vx); E.sfx('wall'); }
        if (b.x > E.W - 5) { b.x = E.W - 5; b.vx = -Math.abs(b.vx); E.sfx('wall'); }
        if (b.y < 22) { b.y = 22; b.vy = Math.abs(b.vy); E.sfx('wall'); }
        /* paddle: where you hit it decides the angle */
        if (b.vy > 0 && b.y + 3 >= PY && b.y < PY + 6 && Math.abs(b.x - pad.x) < pad.w / 2 + 3) {
          const rel = E.clamp((b.x - pad.x) / (pad.w / 2), -1, 1), a = -Math.PI / 2 + rel * 1.05;
          b.sp = Math.min(6, b.sp + 0.04); b.vx = Math.cos(a) * b.sp; b.vy = Math.sin(a) * b.sp; b.y = PY - 3;
          E.sfx('hit');
        }
        for (const k of bricks) {
          if (k.dead || b.x + 3 < k.x || b.x - 3 > k.x + BW || b.y + 3 < k.y || b.y - 3 > k.y + BH) continue;
          const ox = Math.min(b.x + 3 - k.x, k.x + BW - (b.x - 3)), oy = Math.min(b.y + 3 - k.y, k.y + BH - (b.y - 3));
          if (ox < oy) { b.vx = -b.vx; b.x += b.vx > 0 ? ox : -ox; } else { b.vy = -b.vy; b.y += b.vy > 0 ? oy : -oy; }
          k.hitT = 8;
          if (k.steel) { E.sfx('wall'); break; }
          if (--k.hp <= 0) {
            k.dead = true; E.add(10 * (8 - k.r) + 10); E.tone(300 + (8 - k.r) * 70, 0.06, 'square', 0.06);
            E.burst(k.x + BW / 2, k.y + BH / 2, ROWC[k.r], 10, 1.8, 20);
            if (Math.random() < 0.13) caps.push({ x: k.x + BW / 2, y: k.y, t: 'WWMMS+'[E.ri(0, 5)] });
          } else E.sfx('hit');
          break;
        }
      }
    }
    return {
      update() {
        if (E.held('left')) pad.x -= 4.5;
        if (E.held('right')) pad.x += 4.5;
        if (E.ptr.down || E.ptr.over) pad.x += (E.ptr.x - pad.x) * 0.4;
        pad.w += ((wideT ? 74 : 46) - pad.w) * 0.2;
        pad.x = E.clamp(pad.x, pad.w / 2 + 2, E.W - pad.w / 2 - 2);
        if (wideT) wideT--; if (slowT) slowT--;
        if (stuck) {
          balls[0].x = pad.x; balls[0].y = PY - 4;
          if (serveDelay) serveDelay--;
          else if (E.hit('a') || E.ptr.tap) { stuck = false; launch(balls[0]); E.sfx('blip'); }
          return;
        }
        balls.forEach(moveBall);
        balls = balls.filter(b => b.y < E.H + 6);
        if (!balls.length) {
          E.lives--; E.sfx('die'); E.shake(5);
          if (E.lives <= 0) return E.over(); reset(); return;
        }
        caps.forEach(c => {
          c.y += 1.3;
          if (c.y > PY - 4 && c.y < PY + 6 && Math.abs(c.x - pad.x) < pad.w / 2 + 6) {
            c.got = true; E.sfx('power'); E.add(50); E.pop(c.x, PY - 18, { W: 'WIDE', M: 'MULTI', S: 'SLOW', '+': '1UP' }[c.t], '#ffcf5a');
            if (c.t === 'W') wideT = 900;
            if (c.t === 'S') slowT = 700;
            if (c.t === '+') E.lives++;
            if (c.t === 'M') { const b = balls[0]; [-0.5, 0.5].forEach(d => { const a = Math.atan2(b.vy, b.vx) + d; balls.push({ x: b.x, y: b.y, sp: b.sp, vx: Math.cos(a) * b.sp, vy: Math.sin(a) * b.sp }); }); }
          }
        });
        caps = caps.filter(c => !c.got && c.y < E.H);
        bricks.forEach(k => { if (k.hitT) k.hitT--; });
        if (!bricks.some(k => !k.dead && !k.steel)) { E.level++; E.add(1000); E.sfx('coin'); build(); }
      },
      draw(g) {
        const grd = g.createLinearGradient(0, 16, 0, E.H); grd.addColorStop(0, '#120b26'); grd.addColorStop(1, '#05040b'); g.fillStyle = grd; g.fillRect(0, 16, E.W, E.H);
        g.fillStyle = '#2a2147'; g.fillRect(0, 18, E.W, 2); g.fillRect(0, 18, 2, E.H); g.fillRect(E.W - 2, 18, 2, E.H);
        bricks.forEach(k => {
          if (k.dead) return;
          const c = k.steel ? '#9aa3b8' : k.hp > 1 ? '#e8e8f0' : ROWC[k.r];
          g.fillStyle = k.hitT ? '#fff' : c; g.fillRect(k.x, k.y, BW, BH);
          g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(k.x, k.y, BW, 2);
          g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(k.x, k.y + BH - 2, BW, 2);
          if (k.steel) { g.fillStyle = '#5c6478'; g.fillRect(k.x + 3, k.y + 4, 2, 2); g.fillRect(k.x + BW - 5, k.y + 4, 2, 2); }
        });
        caps.forEach(c => {
          g.fillStyle = { W: '#34d6ff', M: '#ff6ad5', S: '#5ee6b5', '+': '#ff4d5e' }[c.t];
          g.fillRect(c.x - 9, c.y - 4, 18, 9); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(c.x - 9, c.y - 4, 18, 2);
          E.text(c.t, c.x, c.y - 3, '#0b0c12', 'center', 8, false);
        });
        const pw = Math.round(pad.w), px = Math.round(pad.x - pad.w / 2);
        g.fillStyle = '#ff9a3c'; g.fillRect(px, PY, pw, 6);
        g.fillStyle = '#ffcf5a'; g.fillRect(px + 3, PY, pw - 6, 2);
        g.fillStyle = '#c7520f'; g.fillRect(px, PY + 4, pw, 2);
        g.fillStyle = '#8b7bff'; g.fillRect(px, PY, 4, 6); g.fillRect(px + pw - 4, PY, 4, 6);
        g.shadowColor = '#fff'; g.shadowBlur = 6; g.fillStyle = '#fff';
        balls.forEach(b => g.fillRect(Math.round(b.x) - 3, Math.round(b.y) - 3, 6, 6));
        g.shadowBlur = 0;
        if (stuck && (E.frame >> 4) & 1) E.text('A OR TAP TO LAUNCH', E.W / 2, 240, '#ffcf5a', 'center');
      }
    };
  }
});
