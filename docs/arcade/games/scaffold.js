/* SCAFFOLD — climb the construction site to the trophy while a grumpy robot rolls tyres down at you.
   Jump over tyres for points; a fall of more than one floor is fatal. */
ARC.add({
  id: 'scaffold', name: 'SCAFFOLD', color: '#b98bff', help: 'Arrows move/climb · A jump',
  icon: ['xxxxxxx.', '......x.', '..yy..x.', '..yy..x.', 'xxxxxxx.', '.x......', '.x..w...', 'xxxxxxxx'],
  create(E) {
    const FY = [304, 256, 208, 160, 112, 64];
    const SPAN = FY.map((y, i) => i === 0 ? [4, 316] : i % 2 ? [4, 286] : [34, 316]);
    const DIR = i => (i % 2 ? 1 : -1);
    const LAD = [[200, 0], [90, 0], [60, 1], [170, 1], [250, 2], [130, 2], [70, 3], [200, 3], [240, 4], [140, 4]].map(([x, lo]) => ({ x, lo, hi: lo + 1 }));
    const GOAL = 268, R = 6;
    const pal = { h: '#ffcf5a', s: '#ffd9b3', o: '#ff9a3c', j: '#3b5bff', k: '#15161c' };
    const GUY = [
      E.spr(['..hhhh..', '.hhhhhh.', '..ssss..', '..sksk..', '..ssss..', '.oooooo.', 'sooooooS', 's.oooo.s', '..jjjj..', '..j..j..', '..j..j..', '.kk..kk.'], { ...pal, S: '#ffd9b3' }),
      E.spr(['..hhhh..', '.hhhhhh.', '..ssss..', '..sksk..', '..ssss..', '.oooooo.', 'sooooooS', 's.oooo.s', '..jjjj..', '.jj..j..', '.j....j.', 'kk....kk'], { ...pal, S: '#ffd9b3' }),
      E.spr(['..hhhh..', '.hhhhhh.', '..hhhh..', 's.hhhh.s', 's.oooo.s', '.oooooo.', '..oooo..', '..oooo..', '..jjjj..', '..j..j..', '.jj..jj.', '.k....k.'], pal)
    ];
    const BOT = [
      E.spr(['....ssssssss....', '...ssssssssss...', '...sSrrSSrrSs...', '...ssssssssss...', '...sskkkkkkss...', '....ssssssss....', '.ss..pppppp..ss.', 'sss.pppppppp.sss', 'ss..pppppppp..ss', 'ss..ppyppypp..ss', '....pppppppp....', '....pp....pp....', '...sss....sss...'], { p: '#8b7bff' }),
      E.spr(['ss..ssssssss..ss', 'ss.ssssssssss.ss', '.s.sSrrSSrrSs.s.', '.s.ssssssssss.s.', '.ss.skkkkkks.ss..', '..ssssssssssss..', '....pppppppp....', '....pppppppp....', '....pppppppp....', '....ppyppypp....', '....pppppppp....', '....pp....pp....', '...sss....sss...'], { p: '#8b7bff' })
    ];
    const CUP = E.spr(['yyyyyyyy', 'yywyyyyy', 'yyyyyyyy', '.yyyyyy.', '..yyyy..', '...yy...', '..yyyy..', '.oooooo.']);
    let p, tyres, spawnT, bonus, dying, won, throwT;
    function reset() {
      p = { x: 20, y: FY[0], vx: 0, vy: 0, lad: null, ground: true, face: 1, walk: 0, fallFrom: FY[0] };
      tyres = []; spawnT = 70; bonus = 5000; dying = 0; won = 0; throwT = 0;
    }
    reset();
    const floorAt = (x, y) => FY.findIndex((fy, i) => Math.abs(y - fy) < 0.6 && x >= SPAN[i][0] - 3 && x <= SPAN[i][1] + 3);
    function die() { if (dying) return; dying = 110; E.sfx('die'); E.shake(5); E.burst(p.x, p.y - 7, '#ffcf5a', 16, 2, 30); }
    return {
      update() {
        if (won) { if (--won === 0) { E.level++; reset(); } return; }
        if (dying) { if (--dying === 0) { E.lives--; if (E.lives <= 0) return E.over(); reset(); } return; }
        if (E.frame % 120 === 0 && bonus > 0) bonus -= 100;
        const L = E.held('left'), Rt = E.held('right'), U = E.held('up'), D = E.held('down');
        if (p.lad) {
          const top = FY[p.lad.hi], bottom = FY[p.lad.lo];
          if (U) p.y -= 1.2; if (D) p.y += 1.2;
          p.y = E.clamp(p.y, top, bottom); if (U || D) p.walk += 0.2;
          if ((p.y === top || p.y === bottom) && (L || Rt)) { p.lad = null; p.ground = true; }
        } else {
          const fi = p.ground ? floorAt(p.x, p.y) : -1;
          if (p.ground && fi < 0) { p.ground = false; p.fallFrom = p.y; }
          if (p.ground) {
            p.vx = (Rt ? 1.3 : 0) - (L ? 1.3 : 0); if (p.vx) { p.face = Math.sign(p.vx); p.walk += 0.2; if (E.frame % 10 === 0) E.tone(140, 0.03, 'triangle', 0.05); }
            if (E.hit('a') || E.ptr.tap) { p.vy = -3.25; p.ground = false; p.fallFrom = p.y; E.sfx('jump'); }
            else if (U || D) {
              const lad = LAD.find(l => Math.abs(l.x - p.x) < 5 && (U ? l.lo === fi : l.hi === fi));
              if (lad) { p.lad = lad; p.x = lad.x; p.vx = 0; }
            }
          }
          if (!p.lad) {
            if (!p.ground) {
              const prev = p.y; p.vy = Math.min(5, p.vy + 0.2); p.y += p.vy;
              for (let i = 0; i < FY.length; i++) if (p.vy >= 0 && prev <= FY[i] && p.y >= FY[i] && p.x >= SPAN[i][0] - 3 && p.x <= SPAN[i][1] + 3) {
                p.y = FY[i]; p.vy = 0; p.ground = true; if (FY[i] - p.fallFrom > 38) die(); break;
              }
              if (p.y > E.H + 10) die();
            }
            p.x = E.clamp(p.x + p.vx, 6, E.W - 6);
          }
        }
        if (p.ground && floorAt(p.x, p.y) === 5 && p.x > GOAL - 8) { won = 120; E.add(bonus + 500); E.sfx('power'); E.pop(GOAL, 40, bonus + 500, '#ffcf5a'); return; }
        /* robot rolls tyres */
        if (throwT) throwT--;
        if (--spawnT <= 0) {
          spawnT = Math.max(70, 170 - E.level * 16) + E.ri(0, 60); throwT = 24;
          tyres.push({ x: 46, y: FY[5] - R, f: 5, vx: DIR(5) * (1.1 + E.level * 0.14), vy: 0, st: 'roll', rot: 0, seen: new Set() });
        }
        const sp = 1.1 + E.level * 0.14;
        tyres.forEach(t => {
          if (t.st === 'roll') {
            const px = t.x; t.x += t.vx; t.y = FY[t.f] - R; t.rot += t.vx / R;
            const lad = LAD.find(l => l.hi === t.f && (px - l.x) * (t.x - l.x) <= 0 && !t.seen.has(l));
            if (lad) { t.seen.add(lad); if (Math.random() < 0.25 + E.level * 0.04) { t.st = 'lad'; t.x = lad.x; t.lad = lad; } }
            if (t.f > 0 && (t.x < SPAN[t.f][0] - 2 || t.x > SPAN[t.f][1] + 2)) { t.st = 'fall'; t.vy = 0; }
          } else if (t.st === 'fall') {
            t.vy += 0.2; t.y += t.vy; t.x += t.vx * 0.5;
            if (t.y + R >= FY[t.f - 1]) { t.f--; t.st = 'roll'; t.vx = DIR(t.f) * sp; E.tone(110, 0.08, 'triangle', 0.1); }
          } else {
            t.y += 1.3;
            if (t.y + R >= FY[t.lad.lo]) { t.f = t.lad.lo; t.st = 'roll'; t.vx = DIR(t.f) * sp; }
          }
          if (Math.abs(t.x - p.x) < 8 && Math.abs(t.y - (p.y - 7)) < 11) die();
          if (!p.ground && !p.lad && !t.sc && Math.abs(t.x - p.x) < 7 && t.y > p.y && t.y - p.y < 30) { t.sc = true; E.add(100); E.pop(p.x, p.y - 26, 100, '#ffcf5a'); E.sfx('coin'); }
        });
        tyres = tyres.filter(t => t.x > -12 && t.x < E.W + 12);
      },
      draw(g) {
        const sky = g.createLinearGradient(0, 16, 0, E.H); sky.addColorStop(0, '#120a2a'); sky.addColorStop(1, '#2a1640'); g.fillStyle = sky; g.fillRect(0, 16, E.W, E.H);
        for (let i = 0; i < 14; i++) { const h = 30 + (i * 37) % 70; g.fillStyle = '#1a1033'; g.fillRect(i * 24, E.H - h, 22, h); g.fillStyle = '#ffcf5a22'; for (let k = 6; k < h - 6; k += 10) g.fillRect(i * 24 + 6 + (k % 20 ? 8 : 0), E.H - h + k, 3, 3); }
        LAD.forEach(l => {
          const top = FY[l.hi], bot = FY[l.lo];
          g.fillStyle = '#34d6ff'; g.fillRect(l.x - 6, top, 2, bot - top); g.fillRect(l.x + 4, top, 2, bot - top);
          for (let y = top + 4; y < bot; y += 6) g.fillRect(l.x - 6, y, 12, 1);
        });
        FY.forEach((y, i) => {
          const [a, b] = SPAN[i];
          g.fillStyle = '#c0283d'; g.fillRect(a, y, b - a, 7);
          g.fillStyle = '#ff4d5e'; g.fillRect(a, y, b - a, 2);
          g.fillStyle = '#7a1424'; for (let x = a; x < b - 6; x += 8) { g.fillRect(x + 1, y + 3, 1, 3); g.fillRect(x + 5, y + 3, 1, 3); g.fillRect(x + 2, y + 4, 3, 1); }
        });
        g.drawImage(CUP, GOAL - 4, FY[5] - 8 - (Math.sin(E.frame / 10) > 0 ? 1 : 0));
        g.drawImage(BOT[throwT ? 1 : 0], 14, FY[5] - 26, 32, 26);
        tyres.forEach(t => {
          g.fillStyle = '#1b1b22'; g.beginPath(); g.arc(t.x, t.y, R, 0, 7); g.fill();
          g.strokeStyle = '#8b93a7'; g.lineWidth = 1.5; g.beginPath(); g.arc(t.x, t.y, R - 2.5, 0, 7); g.stroke();
          g.strokeStyle = '#ffcf5a'; g.beginPath();
          for (let k = 0; k < 3; k++) { const a = t.rot + k * 2.094; g.moveTo(t.x, t.y); g.lineTo(t.x + Math.cos(a) * (R - 2), t.y + Math.sin(a) * (R - 2)); }
          g.stroke();
        });
        if (!dying || (dying >> 2) & 1) {
          const img = p.lad ? GUY[2] : GUY[(p.vx && p.ground) ? (Math.floor(p.walk) % 2) : 0];
          g.save(); g.translate(Math.round(p.x), Math.round(p.y) - 12);
          if (p.face < 0 && !p.lad) g.scale(-1, 1);
          if (p.lad && Math.floor(p.walk) % 2) g.scale(-1, 1);
          g.drawImage(img, -4, 0); g.restore();
        }
        E.text('BONUS ' + bonus, E.W - 6, 22, '#ffcf5a', 'right');
        if (won) E.text('SITE CLEARED!', E.W / 2, 140, '#fff', 'center');
      }
    };
  }
});
