/* NOODLE — grow the noodle, don't bite yourself. Golden fruit is worth five. */
ARC.add({
  id: 'noodle', name: 'NOODLE', color: '#34d6ff', help: 'Arrows or swipe to steer',
  icon: ['........', '.xxxx...', '.x..x...', '.x..xxw.', '.x......', '.xxxx.r.', '....x...', '........'],
  create(E) {
    const C = 10, NX = 32, NY = 30, OY = 18;
    const D = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
    let s = [{ x: 9, y: 15 }, { x: 8, y: 15 }, { x: 7, y: 15 }, { x: 6, y: 15 }], dir = D.right, q = [];
    let t = 0, spd = 7, grow = 0, dead = 0, eaten = 0, food, gold = null;
    const taken = p => s.some(c => c.x === p.x && c.y === p.y) || (food && food.x === p.x && food.y === p.y);
    const free = () => { let p; do p = { x: E.ri(1, NX - 2), y: E.ri(1, NY - 2) }; while (taken(p)); return p; };
    food = free();
    const APPLE = E.spr(['...G..', '..G...', '.rrrr.', 'rrwrrr', 'rrrrrr', 'rrrrrr', '.rrrr.', '..rr..'], { G: '#5ee6b5' });
    const GOLD = E.spr(['..y...', '.yyy..', 'yywyy.', '.yyy..', '..y...'], {}, 2);
    return {
      update() {
        if (dead) { if (--dead === 0) E.over(); return; }
        for (const k in D) if (E.hit(k)) {
          const last = q.length ? q[q.length - 1] : dir, d = D[k];
          if (q.length < 3 && !(d.x === -last.x && d.y === -last.y) && d !== last) q.push(d);
        }
        if (gold && --gold.t <= 0) gold = null;
        if (++t < spd) return; t = 0;
        if (q.length) dir = q.shift();
        const h = { x: s[0].x + dir.x, y: s[0].y + dir.y };
        const body = grow ? s : s.slice(0, -1);
        if (h.x < 0 || h.y < 0 || h.x >= NX || h.y >= NY || body.some(c => c.x === h.x && c.y === h.y)) {
          dead = 70; E.sfx('die'); E.shake(6);
          s.forEach((c, i) => E.burst(c.x * C + 5, OY + c.y * C + 5, i % 2 ? '#34d6ff' : '#1d8fb8', 3, 1.6, 40));
          return;
        }
        s.unshift(h); if (grow) grow--; else s.pop();
        if (h.x === food.x && h.y === food.y) {
          grow += 2; eaten++; E.add(10 * E.level); E.sfx('eat');
          E.burst(h.x * C + 5, OY + h.y * C + 5, '#ff4d5e', 10, 2, 22);
          food = free();
          if (eaten % 5 === 0) { spd = Math.max(3, spd - 1); E.level++; E.sfx('power'); }
          if (!gold && Math.random() < 0.28) gold = Object.assign(free(), { t: 330 });
        }
        if (gold && h.x === gold.x && h.y === gold.y) {
          grow += 4; E.add(50 * E.level); E.sfx('coin'); E.pop(h.x * C + 5, OY + h.y * C - 6, 50 * E.level, '#ffcf5a');
          E.burst(h.x * C + 5, OY + h.y * C + 5, '#ffcf5a', 16, 2.5, 26); gold = null;
        }
      },
      draw(g) {
        for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
          g.fillStyle = (x + y) & 1 ? '#06141b' : '#081a23'; g.fillRect(x * C, OY + y * C, C, C);
        }
        g.strokeStyle = '#1d8fb8'; g.lineWidth = 2; g.strokeRect(1, OY + 1, NX * C - 2, NY * C - 2);
        const bob = Math.sin(E.frame / 8) > 0 ? 0 : 1;
        g.drawImage(APPLE, food.x * C + 2, OY + food.y * C + 1 - bob);
        if (gold && (gold.t > 90 || (gold.t >> 2) & 1)) g.drawImage(GOLD, gold.x * C, OY + gold.y * C);
        const vis = dead && (dead >> 2) & 1;
        if (!vis) for (let i = s.length - 1; i >= 0; i--) {
          const c = s[i], x = c.x * C, y = OY + c.y * C;
          g.fillStyle = i === 0 ? '#9ff0ff' : i % 2 ? '#34d6ff' : '#22b5e0';
          g.fillRect(x + 1, y + 1, C - 2, C - 2);
          g.fillStyle = '#0d5f7c'; g.fillRect(x + 1, y + C - 3, C - 2, 2);
          if (i === 0) {
            const ex = dir.x, ey = dir.y;
            g.fillStyle = '#fff';
            const e1 = { x: x + 5 + ex * 2 - ey * 2.5, y: y + 5 + ey * 2 - ex * 2.5 }, e2 = { x: x + 5 + ex * 2 + ey * 2.5, y: y + 5 + ey * 2 + ex * 2.5 };
            g.fillRect(e1.x - 1, e1.y - 1, 3, 3); g.fillRect(e2.x - 1, e2.y - 1, 3, 3);
            g.fillStyle = '#000'; g.fillRect(e1.x + ex * 0.5, e1.y + ey * 0.5, 1, 1); g.fillRect(e2.x + ex * 0.5, e2.y + ey * 0.5, 1, 1);
          }
        }
        E.text('LEN ' + s.length, E.W - 6, E.H - 12, '#1d8fb8', 'right');
      }
    };
  }
});
