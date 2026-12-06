/* SWARM — hold the line against a marching formation. Bunkers crumble pixel by pixel. */
ARC.add({
  id: 'swarm', name: 'SWARM', color: '#ff5b45', help: 'Left/right move · A fire',
  icon: ['..x..x..', '.xxxxxx.', 'xxwxxwxx', 'xxxxxxxx', '.x.xx.x.', 'x......x', '...ww...', '..wwww..'],
  create(E) {
    const COLS = 8, ROWS = 5, SX = 26, SY = 20, GROUND = 302;
    /* three original critters, two animation frames each */
    const SHAPES = [
      { c: '#ff6ad5', pts: 30, f: [
        ['....####....', '..########..', '.##..##..##.', '.##########.', '...##..##...', '..##.##.##..', '.##......##.', '..#......#..'],
        ['....####....', '..########..', '.##..##..##.', '.##########.', '...##..##...', '..##.##.##..', '..##....##..', '.#........#.']] },
      { c: '#34d6ff', pts: 20, f: [
        ['..#......#..', '...#....#...', '..########..', '.#.##..##.#.', '############', '#.########.#', '..#.#..#.#..', '.#........#.'],
        ['..#......#..', '#..#....#..#', '#.########.#', '##.##..##.##', '############', '..########..', '..#.#..#.#..', '...#....#...']] },
      { c: '#5ee6b5', pts: 10, f: [
        ['...######...', '.##########.', '##..####..##', '############', '.##.####.##.', '..##....##..', '.##..##..##.', '##........##'],
        ['...######...', '.##########.', '##..####..##', '############', '.##.####.##.', '..##....##..', '..##.##.##..', '...#....#...']] }
    ].map(s => ({ ...s, img: s.f.map(r => E.spr(r.map(l => l.replace(/#/g, 'x')), { x: s.c })) }));
    const SHIP = E.spr(['......w......', '.....www.....', '.....www.....', '.ggggggggggg.', 'ggggggggggggg', 'ggggggggggggg', 'gg.ggggggg.gg', 'g...........g']);
    const UFO = E.spr(['.....rrrrrr.....', '...rrrrrrrrrr...', '..rrwrrwwrrwrr..', '.rrrrrrrrrrrrrr.', '..rr..rrrr..rr..', '...r...rr...r...']);
    const BUNK = ['..############..', '.##############.', '################', '################', '################', '#####......#####', '####........####', '####........####'];
    let inv, dirX, stepT, stepI, frame, ship, shot, ebs, bunkers, ufo, ufoT, hitT, beat;

    function wave() {
      inv = [];
      const top = 34 + Math.min(E.level - 1, 5) * 8;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
        inv.push({ x: 40 + c * SX, y: top + r * SY, t: r === 0 ? 0 : r < 3 ? 1 : 2, alive: true });
      dirX = 4; stepT = 0; frame = 0; ebs = []; shot = null; ufo = null; ufoT = 900; beat = 0;
      bunkers = [0, 1, 2, 3].map(i => ({ x: 34 + i * 72, y: 258, px: BUNK.map(r => [...r].map(ch => ch === '#')) }));
    }
    ship = { x: E.W / 2, dead: 0 }; hitT = 0; wave();

    function bunkerHit(x, y) {
      for (const b of bunkers) {
        const lx = Math.floor((x - b.x) / 2), ly = Math.floor((y - b.y) / 2);
        if (lx < 0 || ly < 0 || lx >= 16 || ly >= 8 || !b.px[ly][lx]) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const yy = ly + dy, xx = lx + dx;
          if (yy >= 0 && yy < 8 && xx >= 0 && xx < 16 && Math.random() < (Math.abs(dx) + Math.abs(dy) < 3 ? 0.9 : 0.35)) b.px[yy][xx] = false;
        }
        return true;
      }
      return false;
    }
    return {
      update() {
        if (hitT) { if (--hitT === 0) { if (E.lives <= 0) return E.over(); ship.x = E.W / 2; ebs = []; } return; }
        const alive = inv.filter(i => i.alive);
        if (!alive.length) { E.level++; E.add(500); E.sfx('power'); wave(); return; }
        /* march: fewer critters → faster steps, with the classic four-note heartbeat */
        const every = Math.max(2, Math.round(alive.length * 0.75) - E.level);
        if (++stepT >= every) {
          stepT = 0; frame ^= 1; E.sfx('beat', beat++ % 2);
          let edge = false;
          alive.forEach(i => { i.x += dirX; if (i.x < 8 || i.x + 12 > E.W - 8) edge = true; });
          if (edge) { dirX = -dirX; alive.forEach(i => { i.x += dirX; i.y += 8; }); }
        }
        if (alive.some(i => i.y + 8 >= GROUND - 10)) { E.lives = 0; hitT = 80; E.sfx('boom'); E.shake(8); return; }
        alive.forEach(i => bunkers.forEach(b => { if (i.y + 8 > b.y) bunkerHit(i.x + 6, i.y + 7); }));

        if (E.held('left')) ship.x -= 2.2;
        if (E.held('right')) ship.x += 2.2;
        if (E.ptr.down) ship.x += E.clamp(E.ptr.x - ship.x, -2.6, 2.6);
        ship.x = E.clamp(ship.x, 12, E.W - 12);
        if ((E.hit('a') || E.ptr.tap) && !shot) { shot = { x: ship.x, y: GROUND - 10 }; E.sfx('laser'); }

        if (shot) {
          shot.y -= 6;
          if (shot.y < 16) shot = null;
          else if (bunkerHit(shot.x, shot.y)) shot = null;
          else {
            for (const i of alive) if (shot.x >= i.x && shot.x <= i.x + 12 && shot.y >= i.y && shot.y <= i.y + 8) {
              i.alive = false; const pts = SHAPES[i.t].pts; E.add(pts); E.sfx('small');
              E.burst(i.x + 6, i.y + 4, SHAPES[i.t].c, 12, 2, 20); shot = null; break;
            }
            if (shot && ufo && Math.abs(shot.x - ufo.x - 8) < 9 && Math.abs(shot.y - 29) < 5) {
              const pts = [50, 100, 150, 300][E.ri(0, 3)]; E.add(pts); E.pop(ufo.x + 8, 22, pts, '#ff4d5e');
              E.burst(ufo.x + 8, 28, '#ff4d5e', 24, 3, 30); E.sfx('boom'); ufo = null; shot = null;
            }
          }
        }
        /* enemy fire comes from the lowest critter in a random column */
        if (Math.random() < 0.012 + E.level * 0.004 && ebs.length < 3 + E.level) {
          const cols = {}; alive.forEach(i => { const k = Math.round(i.x / SX); if (!cols[k] || cols[k].y < i.y) cols[k] = i; });
          const ks = Object.keys(cols), s = cols[ks[Math.random() * ks.length | 0]];
          ebs.push({ x: s.x + 6, y: s.y + 10, k: Math.random() < 0.5 });
        }
        ebs.forEach(b => { b.y += 1.6 + E.level * 0.1; if (bunkerHit(b.x, b.y)) b.y = 999; });
        ebs = ebs.filter(b => {
          if (b.y > GROUND) return false;
          if (Math.abs(b.x - ship.x) < 7 && b.y > GROUND - 10) {
            E.lives--; hitT = 90; E.sfx('boom'); E.shake(6); E.burst(ship.x, GROUND - 5, '#5ee6b5', 30, 3, 40); return false;
          }
          return true;
        });
        if (--ufoT <= 0 && !ufo) { ufo = { x: Math.random() < 0.5 ? -16 : E.W, v: 0 }; ufo.v = ufo.x < 0 ? 1 : -1; ufoT = E.ri(800, 1300); }
        if (ufo) { ufo.x += ufo.v; if (E.frame % 8 === 0) E.tone(ufo.x % 2 ? 900 : 700, 0.08, 'sine', 0.03); if (ufo.x < -20 || ufo.x > E.W + 4) ufo = null; }
      },
      draw(g) {
        for (let i = 0; i < 40; i++) { g.fillStyle = '#1d2140'; g.fillRect((i * 97) % E.W, 18 + (i * 61) % 280, 1, 1); }
        inv.forEach(i => { if (i.alive) g.drawImage(SHAPES[i.t].img[frame], i.x, i.y); });
        if (ufo) g.drawImage(UFO, ufo.x, 24);
        bunkers.forEach(b => {
          g.fillStyle = '#5ee6b5';
          b.px.forEach((r, y) => r.forEach((on, x) => { if (on) g.fillRect(b.x + x * 2, b.y + y * 2, 2, 2); }));
        });
        g.fillStyle = '#fff'; if (shot) g.fillRect(shot.x - 1, shot.y, 2, 7);
        ebs.forEach(b => { g.fillStyle = '#ffcf5a'; const z = (E.frame >> 2) & 1; for (let k = 0; k < 4; k++) g.fillRect(b.x - 1 + ((k + z) % 2 ? 1 : -1), b.y + k * 2, 2, 2); });
        if (!hitT || (hitT >> 2) & 1) g.drawImage(SHIP, Math.round(ship.x) - 6, GROUND - 8);
        g.fillStyle = '#5ee6b5'; g.fillRect(0, GROUND + 2, E.W, 1);
        for (let i = 0; i < E.lives - 1 && i < 6; i++) g.drawImage(SHIP, 8 + i * 18, GROUND + 6);
      }
    };
  }
});
