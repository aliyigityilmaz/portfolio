/* MUNCH — a maze-chase. Every level is a freshly generated, symmetric maze.
   Four fuzzballs hunt you, each with its own idea of where you're going.
   Grab a power orb and the hunters become the hunted. */
ARC.add({
  id: 'munch', name: 'MUNCH MAZE', color: '#ffe033', help: 'Arrows or swipe · eat every dot',
  icon: ['..xxxx..', '.xxxxxx.', 'xxwkxwkx', 'xxxxxxxx', 'xxxxxxxx', 'xx.xx.xx', '.xxxxxx.', '........'],
  create(E) {
    const C = 16, N = 19, OX = 8, OY = 16;
    const DIRS = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];
    const KEY = { up: DIRS[0], left: DIRS[1], down: DIRS[2], right: DIRS[3] };
    const FOES = [
      { c: '#ff4d5e', corner: { x: 18, y: -2 } }, { c: '#ff6ad5', corner: { x: 0, y: -2 } },
      { c: '#34d6ff', corner: { x: 18, y: 20 } }, { c: '#ff9a3c', corner: { x: 0, y: 20 } }
    ];
    let M, dots, P, foes, fright = 0, phase = 0, phaseT = 0, deathT = 0, clearT = 0, combo = 0, dotTone = 0, want = null;

    /* ── maze generation: backtracker on the left half, mirrored, loops added, dead ends removed ── */
    function gen() {
      const m = Array.from({ length: N }, () => Array(N).fill(1));
      const seen = new Set(['9,1']), st = [[9, 1]]; m[1][9] = 0;
      while (st.length) {
        const [x, y] = st[st.length - 1];
        const nb = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dy]) => [x + dx, y + dy, dx, dy])
          .filter(([nx, ny]) => nx >= 1 && nx <= 9 && ny >= 1 && ny <= N - 2 && !seen.has(nx + ',' + ny));
        if (!nb.length) { st.pop(); continue; }
        const [nx, ny, dx, dy] = nb[Math.random() * nb.length | 0];
        m[y + dy / 2][x + dx / 2] = 0; m[ny][nx] = 0; seen.add(nx + ',' + ny); st.push([nx, ny]);
      }
      for (let y = 1; y < N - 1; y++) for (let x = 1; x <= 9; x++)
        if (m[y][x] === 1 && (x + y) % 2 === 1 && Math.random() < 0.3) m[y][x] = 0;
      for (let y = 0; y < N; y++) for (let x = 10; x < N; x++) m[y][x] = m[y][18 - x];
      /* ring + pen in the middle, tunnel on row 9 */
      for (let x = 5; x <= 13; x++) { m[6][x] = 0; m[12][x] = 0; }
      for (let y = 6; y <= 12; y++) { m[y][5] = 0; m[y][13] = 0; }
      for (let y = 7; y <= 11; y++) for (let x = 6; x <= 12; x++) m[y][x] = (y === 7 || y === 11 || x === 6 || x === 12) ? 1 : 2;
      m[7][9] = 3;
      for (let x = 0; x <= 4; x++) { m[9][x] = 0; m[9][18 - x] = 0; }
      const inPen = (x, y) => y >= 7 && y <= 11 && x >= 6 && x <= 12;
      for (let pass = 0; pass < 3; pass++) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        if (m[y][x] !== 0 || inPen(x, y)) continue;
        const open = DIRS.filter(d => m[y + d.y][x + d.x] !== 1).length;
        if (open >= 2) continue;
        const cand = DIRS.filter(d => { const nx = x + d.x, ny = y + d.y; return m[ny][nx] === 1 && nx > 0 && nx < N - 1 && ny > 0 && ny < N - 1 && !inPen(nx, ny); });
        if (cand.length) { const d = cand[Math.random() * cand.length | 0]; m[y + d.y][x + d.x] = 0; m[y + d.y][18 - x - d.x] = 0; }
      }
      m[13][9] = 0;
      /* anything the player can't reach becomes wall */
      const reach = new Set(['9,13']), qq = [[9, 13]];
      while (qq.length) {
        const [x, y] = qq.shift();
        DIRS.forEach(d => { const nx = (x + d.x + N) % N, ny = y + d.y; if (ny >= 0 && ny < N && m[ny][nx] === 0 && !reach.has(nx + ',' + ny)) { reach.add(nx + ',' + ny); qq.push([nx, ny]); } });
      }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y][x] === 0 && !reach.has(x + ',' + y)) m[y][x] = 1;
      return m;
    }
    function newLevel() {
      M = gen(); dots = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (M[y][x] !== 0) continue;
        if (y === 9 && (x < 4 || x > 14)) continue;
        if (y >= 6 && y <= 12 && x >= 5 && x <= 13 && !(y === 6 || y === 12)) continue;
        if (x === 9 && y === 13) continue;
        M[y][x] = 4; dots++;
      }
      [[1, 1], [17, 1], [1, 17], [17, 17]].forEach(([x, y]) => { if (M[y][x] === 4) M[y][x] = 5; });
      resetActors();
    }
    function resetActors() {
      P = { tx: 9, ty: 13, dir: { x: 0, y: 0 }, prog: 0, face: KEY.left, mouth: 0 };
      want = null;
      foes = FOES.map((f, i) => ({ ...f, i, tx: i === 0 ? 9 : 7 + i, ty: i === 0 ? 6 : 9, dir: DIRS[1], prog: 0,
        state: i === 0 ? 'roam' : 'pen', wait: [0, 80, 260, 440][i] + Math.max(0, 120 - E.level * 20), fr: false }));
      fright = 0; phase = 0; phaseT = 0;
    }
    newLevel();

    const cell = (x, y) => (y < 0 || y >= N) ? 1 : M[y][(x + N) % N];
    const walkable = (x, y, foe) => { const v = cell(x, y); return v === 0 || v === 4 || v === 5 || (foe && (foe.state === 'leave' || foe.state === 'eyes') && (v === 2 || v === 3)); };
    const pos = e => ({ x: OX + e.tx * C + 8 + e.dir.x * e.prog * C, y: OY + e.ty * C + 8 + e.dir.y * e.prog * C });

    /* step an actor along the grid; `decide` runs at every tile centre */
    function advance(e, speed, decide) {
      e.prog += speed / C;
      let guard = 0;
      while (e.prog >= 1 && guard++ < 3) {
        e.tx = (e.tx + e.dir.x + N) % N; e.ty += e.dir.y; e.prog -= 1;
        decide(e);
        if (!e.dir.x && !e.dir.y) { e.prog = 0; break; }
      }
    }
    function decidePlayer(e) {
      if (want && walkable(e.tx + want.x, e.ty + want.y)) e.dir = want;
      if (!walkable(e.tx + e.dir.x, e.ty + e.dir.y)) e.dir = { x: 0, y: 0 };
      if (e.dir.x || e.dir.y) e.face = e.dir;
      const v = cell(e.tx, e.ty);
      if (v === 4 || v === 5) {
        M[e.ty][e.tx] = 0; dots--;
        if (v === 4) { E.add(10); E.tone(dotTone ? 740 : 620, 0.04, 'triangle', 0.05); dotTone ^= 1; }
        else { E.add(50); E.sfx('power'); fright = Math.max(160, 420 - E.level * 40); combo = 0; foes.forEach(f => { if (f.state === 'roam') { f.fr = true; reverse(f); } }); }
        if (dots === 0) { clearT = 150; E.sfx('coin'); }
      }
    }
    function reverse(f) {
      if (f.prog > 0) { f.tx = (f.tx + f.dir.x + N) % N; f.ty += f.dir.y; f.prog = 1 - f.prog; }
      f.dir = { x: -f.dir.x, y: -f.dir.y };
      if (!walkable(f.tx + f.dir.x, f.ty + f.dir.y, f) && f.prog === 0) f.dir = { x: -f.dir.x, y: -f.dir.y };
    }
    function target(f) {
      const p = { x: P.tx, y: P.ty }, d = P.face;
      if (f.state === 'eyes') return { x: 9, y: 6 };
      if (phase % 2 === 0) return f.corner;
      if (f.i === 0) return p;
      if (f.i === 1) return { x: p.x + d.x * 4, y: p.y + d.y * 4 };
      if (f.i === 2) { const a = foes[0], ax = p.x + d.x * 2, ay = p.y + d.y * 2; return { x: 2 * ax - a.tx, y: 2 * ay - a.ty }; }
      return Math.hypot(f.tx - p.x, f.ty - p.y) > 7 ? p : f.corner;
    }
    function decideFoe(f) {
      if (f.state === 'eyes' && f.tx === 9 && f.ty === 6) { f.state = 'pen'; f.tx = 9; f.ty = 9; f.wait = 50; f.fr = false; f.dir = DIRS[0]; return; }
      if (f.state === 'leave') { if (f.ty <= 6) { f.state = 'roam'; f.dir = Math.random() < 0.5 ? DIRS[1] : DIRS[3]; } else { f.dir = DIRS[0]; return; } }
      const opts = DIRS.filter(d => !(d.x === -f.dir.x && d.y === -f.dir.y) && walkable(f.tx + d.x, f.ty + d.y, f));
      if (!opts.length) { f.dir = { x: -f.dir.x, y: -f.dir.y }; return; }
      if (f.fr) { f.dir = opts[Math.random() * opts.length | 0]; return; }
      const t = target(f);
      f.dir = opts.reduce((b, d) => { const da = (f.tx + d.x - t.x) ** 2 + (f.ty + d.y - t.y) ** 2, db = (f.tx + b.x - t.x) ** 2 + (f.ty + b.y - t.y) ** 2; return da < db ? d : b; });
    }

    const WALL = '#3b5bff';
    return {
      update() {
        if (clearT) { if (--clearT === 0) { E.level++; E.add(500); newLevel(); } return; }
        if (deathT) {
          if (--deathT === 0) { E.lives--; if (E.lives <= 0) E.over(); else resetActors(); }
          return;
        }
        for (const k in KEY) if (E.held(k) || E.hit(k)) want = KEY[k];
        /* allow instant reversal and starting from rest */
        if (want && want.x === -P.dir.x && want.y === -P.dir.y && (P.dir.x || P.dir.y)) {
          P.tx = (P.tx + P.dir.x + N) % N; P.ty += P.dir.y; P.dir = want; P.prog = 1 - P.prog; P.face = want;
        }
        if (!P.dir.x && !P.dir.y) { P.prog = 1; decidePlayer(P); P.prog = 0; if (!P.dir.x && !P.dir.y) P.prog = 0; }
        else advance(P, 1.45 + E.level * 0.05, decidePlayer);
        P.mouth += 0.25;
        if (clearT) return;

        if (fright) { fright--; if (!fright) foes.forEach(f => f.fr = false); }
        else if (++phaseT > (phase % 2 === 0 ? 420 : 1200)) { phase++; phaseT = 0; foes.forEach(f => { if (f.state === 'roam') reverse(f); }); }
        if (E.frame % 24 === 0 && !fright) E.tone(E.frame % 48 ? 330 : 294, 0.12, 'triangle', 0.03);

        const pp = pos(P);
        foes.forEach(f => {
          if (f.state === 'pen') { if (--f.wait <= 0) { f.state = 'leave'; f.tx = 9; f.ty = 9; f.prog = 0; f.dir = DIRS[0]; } return; }
          const tunnel = f.ty === 9 && (f.tx < 4 || f.tx > 14);
          const sp = f.state === 'eyes' ? 3.2 : f.state === 'leave' ? 1 : f.fr ? 0.85 : tunnel ? 0.8 : 1.3 + E.level * 0.07;
          advance(f, sp, decideFoe);
          const fp = pos(f);
          if (Math.abs(fp.x - pp.x) < 10 && Math.abs(fp.y - pp.y) < 10 && f.state === 'roam') {
            if (f.fr) {
              combo++; const pts = 100 * 2 ** combo; E.add(pts); E.pop(fp.x, fp.y - 10, pts, '#7ff3ff');
              E.sfx('eat'); E.burst(fp.x, fp.y, f.c, 14, 2.4, 24); f.state = 'eyes'; f.fr = false;
            } else { deathT = 100; E.sfx('die'); E.shake(4); E.burst(pp.x, pp.y, '#ffe033', 20, 2, 40); }
          }
        });
      },
      draw(g) {
        const flashWalls = clearT && (clearT >> 3) & 1;
        g.fillStyle = '#05060d'; g.fillRect(0, OY - 2, E.W, E.H);
        /* walls: neon outline on every edge that faces a corridor */
        g.strokeStyle = flashWalls ? '#fff' : WALL; g.lineWidth = 2;
        g.shadowColor = WALL; g.shadowBlur = 6;
        g.beginPath();
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          if (M[y][x] !== 1) continue;
          const X = OX + x * C, Y = OY + y * C, open = (dx, dy) => { const yy = y + dy, xx = x + dx; return yy >= 0 && yy < N && xx >= 0 && xx < N && M[yy][xx] !== 1; };
          if (open(0, -1)) { g.moveTo(X + 3, Y + 3); g.lineTo(X + C - 3, Y + 3); }
          if (open(0, 1)) { g.moveTo(X + 3, Y + C - 3); g.lineTo(X + C - 3, Y + C - 3); }
          if (open(-1, 0)) { g.moveTo(X + 3, Y + 3); g.lineTo(X + 3, Y + C - 3); }
          if (open(1, 0)) { g.moveTo(X + C - 3, Y + 3); g.lineTo(X + C - 3, Y + C - 3); }
          /* join neighbouring wall tiles so corridors read as solid blocks */
          if (!open(1, 0) && x < N - 1) { if (open(0, -1) && open(1, -1)) { g.moveTo(X + C - 3, Y + 3); g.lineTo(X + C + 3, Y + 3); } if (open(0, 1) && open(1, 1)) { g.moveTo(X + C - 3, Y + C - 3); g.lineTo(X + C + 3, Y + C - 3); } }
          if (!open(0, 1) && y < N - 1) { if (open(-1, 0) && open(-1, 1)) { g.moveTo(X + 3, Y + C - 3); g.lineTo(X + 3, Y + C + 3); } if (open(1, 0) && open(1, 1)) { g.moveTo(X + C - 3, Y + C - 3); g.lineTo(X + C - 3, Y + C + 3); } }
        }
        g.stroke(); g.shadowBlur = 0;
        g.fillStyle = '#ff9ad5'; g.fillRect(OX + 9 * C, OY + 7 * C + 6, C, 3);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const v = M[y][x], X = OX + x * C + 8, Y = OY + y * C + 8;
          if (v === 4) { g.fillStyle = '#ffd9b3'; g.fillRect(X - 1, Y - 1, 3, 3); }
          if (v === 5 && (E.frame >> 4) & 1) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X, Y, 5, 0, 7); g.fill(); }
        }
        g.save(); g.beginPath(); g.rect(OX, OY, N * C, N * C); g.clip();
        /* fuzzball hunters */
        foes.forEach(f => {
          const p = f.state === 'pen' ? { x: OX + f.tx * C + 8, y: OY + f.ty * C + 8 + Math.sin(E.frame / 6 + f.i) * 3 } : pos(f);
          if (deathT && deathT < 70) return;
          const scared = f.fr, blink = scared && fright < 100 && (fright >> 3) & 1;
          if (f.state !== 'eyes') {
            const body = scared ? (blink ? '#fff' : '#2338c9') : f.c;
            g.fillStyle = body;
            for (let k = 0; k < 10; k++) {
              const a = k / 10 * Math.PI * 2 + E.frame * 0.06 * (f.i % 2 ? 1 : -1), r = k % 2 ? 7.5 : 6;
              g.fillRect(Math.round(p.x + Math.cos(a) * r) - 1, Math.round(p.y + Math.sin(a) * r) - 1, 3, 3);
            }
            g.beginPath(); g.arc(p.x, p.y, 6, 0, 7); g.fill();
          }
          if (scared && f.state !== 'eyes') {
            g.fillStyle = blink ? '#f00' : '#ffd9b3';
            g.fillRect(p.x - 3, p.y - 2, 2, 2); g.fillRect(p.x + 1, p.y - 2, 2, 2);
            for (let k = -4; k < 4; k += 2) g.fillRect(p.x + k, p.y + 2 + (k & 2 ? 1 : 0), 2, 1);
          } else {
            g.fillStyle = '#fff'; g.fillRect(p.x - 4, p.y - 3, 3, 4); g.fillRect(p.x + 1, p.y - 3, 3, 4);
            g.fillStyle = '#1531ff'; g.fillRect(p.x - 4 + (f.dir.x > 0 ? 1 : 0), p.y - 2 + (f.dir.y > 0 ? 1 : 0) - (f.dir.y < 0 ? 1 : 0), 2, 2);
            g.fillRect(p.x + 1 + (f.dir.x > 0 ? 1 : 0), p.y - 2 + (f.dir.y > 0 ? 1 : 0) - (f.dir.y < 0 ? 1 : 0), 2, 2);
          }
        });
        /* the muncher: a round yellow critter with ears and big eyes */
        const p = pos(P);
        if (deathT) {
          const k = Math.max(0, (deathT - 20) / 80);
          g.fillStyle = '#ffe033'; g.beginPath(); g.arc(p.x, p.y, 7 * k, 0, 7); g.fill();
        } else {
          const f = P.face, sq = Math.abs(Math.sin(P.mouth)) * ((P.dir.x || P.dir.y) ? 1 : 0);
          g.fillStyle = '#ffe033';
          g.fillRect(p.x - 6, p.y - 9, 3, 4); g.fillRect(p.x + 3, p.y - 9, 3, 4);
          g.beginPath(); g.ellipse(p.x, p.y, 7 + sq, 7 - sq, 0, 0, 7); g.fill();
          g.fillStyle = '#fff'; g.fillRect(p.x - 4 + f.x * 2, p.y - 3 + f.y * 2, 3, 3); g.fillRect(p.x + 1 + f.x * 2, p.y - 3 + f.y * 2, 3, 3);
          g.fillStyle = '#111'; g.fillRect(p.x - 3 + f.x * 3, p.y - 2 + f.y * 3, 1, 2); g.fillRect(p.x + 2 + f.x * 3, p.y - 2 + f.y * 3, 1, 2);
          g.fillStyle = '#c7520f'; g.fillRect(p.x - 2 + f.x * 3, p.y + 2 + f.y * 2, 4, 1 + Math.round(sq * 2));
        }
        g.restore();
        if (clearT) E.text('MAZE CLEAR!', E.W / 2, OY + 9 * C + 4, '#fff', 'center');
      }
    };
  }
});
