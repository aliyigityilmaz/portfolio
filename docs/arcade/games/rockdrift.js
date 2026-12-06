/* ROCKDRIFT — vector-style space rocks. Inertia, screen wrap, rocks split in two. */
ARC.add({
  id: 'rockdrift', name: 'ROCKDRIFT', color: '#6fc9ff', help: 'L/R turn · up thrust · A fire · B warp',
  icon: ['...x....', '..x.x...', '..x.x...', '.x...x..', '.xx.xx..', '.....ww.', '....w..w', '.....ww.'],
  create(E) {
    const TOP = 16, FW = E.W, FH = E.H - TOP, SIZES = [0, 7, 14, 25], PTS = [0, 100, 50, 20];
    let ship, bullets, rocks, debris, respawn, beatT, beatN, waveT;
    const wrap = o => { o.x = (o.x + FW) % FW; o.y = TOP + ((o.y - TOP + FH) % FH); };
    function rock(x, y, size) {
      const n = 10 + size, a = Math.random() * 6.28, sp = E.rnd(0.35, 0.9) * (4 - size) * 0.55 + E.level * 0.05;
      return { x, y, size, r: SIZES[size], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: 0, vr: E.rnd(-0.02, 0.02),
        shape: Array.from({ length: n }, (_, i) => ({ a: i / n * 6.283, r: SIZES[size] * E.rnd(0.7, 1.08) })) };
    }
    function wave() {
      rocks = [];
      for (let i = 0; i < 3 + E.level; i++) {
        let x, y; do { x = E.rnd(0, FW); y = E.rnd(TOP, E.H); } while (Math.hypot(x - ship.x, y - ship.y) < 90);
        rocks.push(rock(x, y, 3));
      }
    }
    ship = { x: FW / 2, y: TOP + FH / 2, a: -Math.PI / 2, vx: 0, vy: 0, inv: 120, thrust: false };
    bullets = []; debris = []; respawn = 0; beatT = 0; beatN = 0; waveT = 0; E.extraAt = 10000;
    wave();
    function kill() {
      E.lives--; E.sfx('boom'); E.shake(8); respawn = 120;
      for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; debris.push({ x: ship.x, y: ship.y, vx: Math.cos(a) * 0.8, vy: Math.sin(a) * 0.8, a: Math.random() * 6, va: E.rnd(-0.1, 0.1), l: 90 }); }
    }
    function split(r, i) {
      rocks.splice(i, 1); E.add(PTS[r.size]); E.sfx(r.size === 3 ? 'boom' : 'small');
      E.burst(r.x, r.y, '#cfe8ff', 6 + r.size * 4, 1.6, 30);
      if (r.size > 1) for (let k = 0; k < 2; k++) { const n = rock(r.x, r.y, r.size - 1); n.vx += r.vx * 0.5; n.vy += r.vy * 0.5; rocks.push(n); }
    }
    return {
      update() {
        if (respawn) {
          if (--respawn === 0) {
            if (E.lives <= 0) return E.over();
            Object.assign(ship, { x: FW / 2, y: TOP + FH / 2, vx: 0, vy: 0, a: -Math.PI / 2, inv: 150 });
          }
        } else {
          if (E.held('left')) ship.a -= 0.075;
          if (E.held('right')) ship.a += 0.075;
          ship.thrust = E.held('up');
          if (ship.thrust) {
            ship.vx += Math.cos(ship.a) * 0.085; ship.vy += Math.sin(ship.a) * 0.085;
            if (E.frame % 6 === 0) E.sfx('thrust');
          }
          const sp = Math.hypot(ship.vx, ship.vy); if (sp > 4.5) { ship.vx *= 4.5 / sp; ship.vy *= 4.5 / sp; }
          ship.vx *= 0.992; ship.vy *= 0.992; ship.x += ship.vx; ship.y += ship.vy; wrap(ship);
          if (ship.inv) ship.inv--;
          if ((E.hit('a') || E.ptr.tap) && bullets.length < 5) {
            bullets.push({ x: ship.x + Math.cos(ship.a) * 8, y: ship.y + Math.sin(ship.a) * 8, vx: Math.cos(ship.a) * 5.5 + ship.vx, vy: Math.sin(ship.a) * 5.5 + ship.vy, l: 52 });
            E.sfx('shoot');
          }
          if (E.hit('b')) { ship.x = E.rnd(20, FW - 20); ship.y = E.rnd(TOP + 20, E.H - 20); ship.vx = ship.vy = 0; ship.inv = 40; E.sfx('power'); }
        }
        bullets.forEach(b => { b.x += b.vx; b.y += b.vy; b.l--; wrap(b); });
        bullets = bullets.filter(b => {
          if (b.l <= 0) return false;
          for (let i = 0; i < rocks.length; i++) if (Math.hypot(b.x - rocks[i].x, b.y - rocks[i].y) < rocks[i].r) { split(rocks[i], i); return false; }
          return true;
        });
        rocks.forEach(r => { r.x += r.vx; r.y += r.vy; r.rot += r.vr; wrap(r); });
        if (!respawn && !ship.inv) for (let i = 0; i < rocks.length; i++) if (Math.hypot(ship.x - rocks[i].x, ship.y - rocks[i].y) < rocks[i].r + 5) { split(rocks[i], i); kill(); break; }
        debris.forEach(d => { d.x += d.vx; d.y += d.vy; d.a += d.va; d.l--; }); debris = debris.filter(d => d.l > 0);
        /* the low heartbeat speeds up as the field empties */
        if (++beatT > Math.max(14, 50 - (E.level * 3) - (24 - Math.min(24, rocks.length)) * 1.2)) { beatT = 0; E.sfx('beat', beatN++ % 2); }
        if (!rocks.length) { if (++waveT > 90) { waveT = 0; E.level++; wave(); } }
      },
      draw(g) {
        g.fillStyle = '#02030a'; g.fillRect(0, TOP, E.W, E.H);
        for (let i = 0; i < 50; i++) { g.fillStyle = i % 7 ? '#141a33' : '#2a3566'; g.fillRect((i * 131) % E.W, TOP + (i * 71) % FH, 1, 1); }
        g.lineWidth = 1.5; g.lineJoin = 'round'; g.shadowBlur = 6;
        g.strokeStyle = '#cfe8ff'; g.shadowColor = '#6fc9ff';
        const drawWrapped = (x, y, r, fn) => {
          fn(x, y);
          if (x < r) fn(x + FW, y); if (x > FW - r) fn(x - FW, y);
          if (y < TOP + r) fn(x, y + FH); if (y > E.H - r) fn(x, y - FH);
        };
        rocks.forEach(r => drawWrapped(r.x, r.y, r.r, (x, y) => {
          g.beginPath(); r.shape.forEach((p, i) => { const px = x + Math.cos(p.a + r.rot) * p.r, py = y + Math.sin(p.a + r.rot) * p.r; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); g.stroke();
        }));
        g.fillStyle = '#fff'; bullets.forEach(b => g.fillRect(b.x - 1, b.y - 1, 2, 2));
        if (!respawn && (!ship.inv || (ship.inv >> 2) & 1)) {
          const c = Math.cos(ship.a), s = Math.sin(ship.a), P = (fx, fy) => [ship.x + c * fx - s * fy, ship.y + s * fx + c * fy];
          g.strokeStyle = '#6fc9ff'; g.beginPath();
          [[9, 0], [-7, -6], [-4, 0], [-7, 6]].forEach((p, i) => { const [x, y] = P(...p); i ? g.lineTo(x, y) : g.moveTo(x, y); });
          g.closePath(); g.stroke();
          if (ship.thrust && (E.frame >> 1) & 1) {
            g.strokeStyle = '#ffcf5a'; g.shadowColor = '#ff9a3c'; g.beginPath();
            const a = P(-5, -3), b = P(-12 - Math.random() * 4, 0), d = P(-5, 3); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.stroke();
          }
        }
        g.strokeStyle = '#6fc9ff';
        debris.forEach(d => { g.globalAlpha = d.l / 90; g.beginPath(); g.moveTo(d.x - Math.cos(d.a) * 5, d.y - Math.sin(d.a) * 5); g.lineTo(d.x + Math.cos(d.a) * 5, d.y + Math.sin(d.a) * 5); g.stroke(); });
        g.globalAlpha = 1; g.shadowBlur = 0;
        if (waveT) E.text('WAVE ' + (E.level + 1), E.W / 2, 160, '#6fc9ff', 'center');
      }
    };
  }
});
