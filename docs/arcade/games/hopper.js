/* HOPPER — get the bunny across the road and the river into all five burrows. */
ARC.add({
  id: 'hopper', name: 'HOPPER', color: '#7ff3ff', help: 'Arrows or swipe · fill all 5 burrows',
  icon: ['.w..w...', '.w..w...', '.wwww...', 'wwrwwr..', 'wwwwww..', '.wwww...', '.w..w...', '........'],
  create(E) {
    const C = 20, TOP = 20, ROWS = 14, HOME = 0, BANK = 6, START = 13;
    const yOf = r => TOP + r * C;
    const SLOTS = [32, 96, 160, 224, 288];
    const CARS = ['#ff4d5e', '#ffcf5a', '#c77dff', '#34d6ff', '#ff9a3c'];
    const BUN = [E.spr(['..w...w..', '..wp..wp.', '..wp..wp.', '..wwwwww.', '.wwkwwkww', '.wwwwrwww', '..wwwwww.', '.wwwwwww.', 'wwwwwwwww', '.ww...ww.'], { p: '#ffb3c8' }),
      E.spr(['.w.....w.', '.wp...wp.', '..wp.wp..', '..wwwww..', '.wwkwkww.', '.wwwrwww.', '.wwwwwww.', 'wwwwwwwww', 'w.w...w.w', '.........'], { p: '#ffb3c8' })];
    let lanes, bun, filled, best, timer, dying, hopT;
    function build() {
      const L = E.level, s = 1 + (L - 1) * 0.18;
      const spec = [
        null,
        { kind: 'log', v: 0.7 * s, len: 84, gap: 80 }, { kind: 'pad', v: -0.9 * s, len: 3, gap: 70 },
        { kind: 'log', v: 1.2 * s, len: 120, gap: 90 }, { kind: 'log', v: 0.5 * s, len: 64, gap: 70 },
        { kind: 'pad', v: -0.8 * s, len: 2, gap: 70 }, null,
        { kind: 'car', v: -1.0 * s, len: 26, gap: 90 }, { kind: 'truck', v: 0.7 * s, len: 50, gap: 110 },
        { kind: 'car', v: -1.6 * s, len: 26, gap: 120 }, { kind: 'car', v: 1.1 * s, len: 26, gap: 80 },
        { kind: 'truck', v: -0.6 * s, len: 50, gap: 100 }, { kind: 'car', v: 2.0 * s, len: 24, gap: 150 }, null
      ];
      lanes = spec.map((sp, r) => {
        if (!sp) return null;
        const items = [], w = sp.kind === 'pad' ? sp.len * 20 : sp.len, span = E.W + 120;
        for (let x = E.rnd(0, 40); x < span; x += w + sp.gap + E.rnd(0, 30)) items.push({ x: x - 60, w, sink: sp.kind === 'pad' && Math.random() < 0.35, c: CARS[E.ri(0, 4)] });
        return { ...sp, r, items, span };
      });
    }
    function placeBun() { bun = { x: 160, r: START, dir: 0, hop: 0 }; best = START; timer = 1800; }
    filled = [false, false, false, false, false]; dying = 0; hopT = 0; build(); placeBun();
    const sunk = it => it.sink && ((E.frame + it.x * 3) % 260) > 180;
    function die() { dying = 70; E.sfx('die'); E.shake(4); E.burst(bun.x, yOf(bun.r) + 10, '#fff', 16, 2, 30); }
    return {
      update() {
        lanes.forEach(l => { if (l) l.items.forEach(it => { it.x += l.v; if (l.v > 0 && it.x > E.W + 60) it.x -= l.span; if (l.v < 0 && it.x + it.w < -60) it.x += l.span; }); });
        if (dying) { if (--dying === 0) { E.lives--; if (E.lives <= 0) return E.over(); placeBun(); } return; }
        if (--timer <= 0) return die();
        if (bun.hop) bun.hop--;
        if (!bun.hop) {
          const mv = E.hit('up') ? [0, -1] : E.hit('down') ? [0, 1] : E.hit('left') ? [-1, 0] : E.hit('right') ? [1, 0] : null;
          if (mv) {
            const nr = bun.r + mv[1], nx = bun.x + mv[0] * C;
            if (nr <= START && nx > 8 && nx < E.W - 8) {
              bun.r = nr; bun.x = nx; bun.hop = 6; bun.dir = mv[0]; E.sfx('hop');
              if (nr < best) { best = nr; E.add(10); }
            }
          }
        }
        const lane = lanes[bun.r];
        if (bun.r === HOME) {
          const i = SLOTS.findIndex(s => Math.abs(s - bun.x) < 12);
          if (i < 0 || filled[i]) return die();
          filled[i] = true; E.add(50 + Math.floor(timer / 6)); E.sfx('coin'); E.burst(SLOTS[i], yOf(0) + 10, '#7ff3ff', 20, 2, 30);
          if (filled.every(Boolean)) { E.level++; E.add(1000); E.sfx('power'); filled = filled.map(() => false); build(); }
          placeBun(); return;
        }
        if (!lane) return;
        if (lane.kind === 'log' || lane.kind === 'pad') {
          const on = lane.items.find(it => bun.x > it.x - 2 && bun.x < it.x + it.w + 2 && !sunk(it));
          if (!on) { if (!bun.hop) return die(); }
          else { bun.x += lane.v; if (bun.x < 4 || bun.x > E.W - 4) return die(); }
        } else if (lane.items.some(it => bun.x + 7 > it.x + 2 && bun.x - 7 < it.x + it.w - 2)) return die();
      },
      draw(g) {
        /* home hedge with burrows */
        g.fillStyle = '#1f6b3a'; g.fillRect(0, yOf(0), E.W, C);
        for (let x = 0; x < E.W; x += 8) { g.fillStyle = '#2f9e6a'; g.fillRect(x, yOf(0) + ((x >> 3) % 2) * 2, 6, 4); }
        SLOTS.forEach((s, i) => {
          g.fillStyle = '#0a2a5a'; g.fillRect(s - 13, yOf(0) + 2, 26, C - 2);
          if (filled[i]) g.drawImage(BUN[0], s - 9, yOf(0) + 4, 18, 20);
        });
        /* river */
        g.fillStyle = '#123a7a'; g.fillRect(0, yOf(1), E.W, C * 5);
        for (let i = 0; i < 30; i++) { g.fillStyle = '#2353a8'; g.fillRect((i * 53 + E.frame * 0.3) % E.W, yOf(1) + (i * 37) % (C * 5), 6, 1); }
        /* banks and road */
        [BANK, START].forEach(r => {
          g.fillStyle = '#3c2d5c'; g.fillRect(0, yOf(r), E.W, C);
          g.fillStyle = '#4e3c78'; for (let x = 0; x < E.W; x += 16) g.fillRect(x + (r % 2) * 8, yOf(r) + 4, 8, 2);
        });
        g.fillStyle = '#16161e'; g.fillRect(0, yOf(7), E.W, C * 6);
        g.fillStyle = '#ffcf5a55'; for (let r = 8; r < 13; r++) for (let x = 0; x < E.W; x += 24) g.fillRect(x, yOf(r) - 1, 12, 2);
        lanes.forEach(l => {
          if (!l) return;
          const y = yOf(l.r);
          l.items.forEach(it => {
            const x = Math.round(it.x);
            if (l.kind === 'log') {
              g.fillStyle = '#7a4a24'; g.fillRect(x, y + 3, it.w, C - 6);
              g.fillStyle = '#a8693a'; g.fillRect(x, y + 4, it.w, 3);
              g.fillStyle = '#5a3418'; for (let k = 10; k < it.w; k += 18) g.fillRect(x + k, y + 9, 6, 2);
              g.fillStyle = '#d9a066'; g.fillRect(x, y + 4, 3, C - 8); g.fillRect(x + it.w - 3, y + 4, 3, C - 8);
            } else if (l.kind === 'pad') {
              const down = sunk(it), mid = down && ((E.frame + it.x * 3) % 260) < 196;
              if (down && !mid) return;
              for (let k = 0; k < it.w; k += 20) {
                g.fillStyle = mid ? '#1f6b3a' : '#2f9e6a'; g.beginPath(); g.arc(x + k + 10, y + 10, 8, 0.4, 6.0); g.lineTo(x + k + 10, y + 10); g.fill();
                if (!mid) { g.fillStyle = '#ff9ad5'; g.fillRect(x + k + 6, y + 6, 3, 3); }
              }
            } else {
              const w = it.w;
              g.fillStyle = it.c; g.fillRect(x, y + 4, w, C - 8);
              g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x + 2, y + 4, w - 4, 2);
              g.fillStyle = '#9ff0ff'; const front = l.v > 0 ? x + w - 9 : x + 3; g.fillRect(front, y + 6, 6, C - 12);
              if (l.kind === 'truck') { g.fillStyle = '#e8e8f0'; g.fillRect(l.v > 0 ? x : x + 14, y + 3, w - 14, C - 6); }
              g.fillStyle = '#111'; g.fillRect(x + 3, y + 2, 6, 2); g.fillRect(x + w - 9, y + 2, 6, 2); g.fillRect(x + 3, y + C - 4, 6, 2); g.fillRect(x + w - 9, y + C - 4, 6, 2);
            }
          });
        });
        if (!dying || (dying >> 2) & 1) {
          const lift = bun.hop ? Math.sin(bun.hop / 6 * Math.PI) * 5 : 0, fr = bun.hop ? 1 : 0;
          g.drawImage(BUN[fr], Math.round(bun.x) - 9, Math.round(yOf(bun.r) + 1 - lift), 18, 20);
        }
        /* time bar */
        g.fillStyle = '#222'; g.fillRect(60, E.H - 12, 200, 6);
        g.fillStyle = timer < 400 ? '#ff4d5e' : '#5ee6b5'; g.fillRect(60, E.H - 12, 200 * timer / 1800, 6);
        E.text('TIME', 54, E.H - 13, '#8b93a7', 'right');
      }
    };
  }
});
