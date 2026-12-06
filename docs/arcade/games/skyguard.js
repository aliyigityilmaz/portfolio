/* SKYGUARD — defend six towns from falling meteors. Interceptors burst where you aim;
   a burst catches anything that flies into it, so lead your shots. */
ARC.add({
  id: 'skyguard', name: 'SKYGUARD', color: '#ff6ad5', help: 'Aim with arrows or tap · A fire',
  icon: ['x.......', '.x....x.', '..x..x..', '...ww...', '...ww...', '........', '.y.y.y..', 'gggggggg'],
  create(E) {
    const GROUND = 296;
    const TOWNS = [44, 76, 108, 212, 244, 276].map(x => ({ x, alive: true }));
    const BASES = [16, 160, 304].map(x => ({ x, ammo: 10, alive: true }));
    let cross = { x: 160, y: 150 }, shots, booms, foes, toSpawn, spawnT, waveEnd, msgT;
    function wave() {
      shots = []; booms = []; foes = []; toSpawn = 10 + E.level * 4; spawnT = 60; waveEnd = 0; msgT = 120;
      BASES.forEach(b => { b.ammo = 10; b.alive = true; });
    }
    wave();
    function targets() { return TOWNS.filter(t => t.alive).map(t => t.x).concat(BASES.filter(b => b.alive).map(b => b.x)); }
    function launch(x, y, tx) {
      const sp = 0.32 + E.level * 0.06 + Math.random() * 0.12, d = Math.hypot(tx - x, GROUND - y);
      foes.push({ x0: x, y0: y, x, y, tx, vx: (tx - x) / d * sp, vy: (GROUND - y) / d * sp, split: E.level > 1 && Math.random() < 0.18 });
    }
    function fire(tx, ty) {
      ty = Math.min(ty, GROUND - 24);
      const ok = BASES.filter(b => b.alive && b.ammo > 0).sort((a, b) => Math.abs(a.x - tx) - Math.abs(b.x - tx));
      if (!ok.length) { E.tone(110, 0.08, 'square', 0.04); return; }
      const b = ok[0]; b.ammo--;
      const d = Math.hypot(tx - b.x, ty - (GROUND - 8));
      shots.push({ x: b.x, y: GROUND - 8, x0: b.x, y0: GROUND - 8, tx, ty, vx: (tx - b.x) / d * 5, vy: (ty - GROUND + 8) / d * 5 });
      E.sfx('shoot');
    }
    function boom(x, y, big) { booms.push({ x, y, r: 0, t: 0, max: big ? 26 : 20 }); E.sfx(big ? 'boom' : 'small'); }
    return {
      update() {
        if (E.held('left')) cross.x -= 3.6; if (E.held('right')) cross.x += 3.6;
        if (E.held('up')) cross.y -= 3.6; if (E.held('down')) cross.y += 3.6;
        if (E.ptr.over || E.ptr.down) { cross.x = E.ptr.x; cross.y = E.ptr.y; }
        cross.x = E.clamp(cross.x, 4, E.W - 4); cross.y = E.clamp(cross.y, 24, GROUND - 24);
        if (E.ptr.tap) fire(E.ptr.x, E.ptr.y);
        else if (E.hit('a')) fire(cross.x, cross.y);
        if (msgT) msgT--;

        if (toSpawn > 0 && --spawnT <= 0) {
          const n = Math.min(toSpawn, E.ri(1, 2 + (E.level >> 1))), tg = targets();
          for (let i = 0; i < n; i++) launch(E.rnd(10, E.W - 10), 18, tg[E.ri(0, tg.length - 1)]);
          toSpawn -= n; spawnT = Math.max(40, 140 - E.level * 10) + E.ri(0, 60);
        }
        shots = shots.filter(s => {
          s.x += s.vx; s.y += s.vy;
          if ((s.vy < 0 && s.y <= s.ty) || Math.hypot(s.x - s.tx, s.y - s.ty) < 4) { boom(s.tx, s.ty, false); return false; }
          return true;
        });
        booms.forEach(b => { b.t++; b.r = b.t < 30 ? b.max * Math.sin(b.t / 30 * Math.PI / 2) : b.max * (1 - (b.t - 30) / 30); });
        booms = booms.filter(b => b.t < 60);
        foes = foes.filter(f => {
          f.x += f.vx; f.y += f.vy;
          for (const b of booms) if (Math.hypot(f.x - b.x, f.y - b.y) < b.r) { E.add(25); boom(f.x, f.y, false); E.burst(f.x, f.y, '#ffcf5a', 6, 1.4, 16); return false; }
          if (f.split && f.y > 110 && f.y < 120) {
            f.split = false; const tg = targets();
            for (let k = 0; k < 2; k++) launch(f.x, f.y, tg[E.ri(0, tg.length - 1)]);
            foes[foes.length - 1].x0 = foes[foes.length - 2].x0 = f.x0; foes[foes.length - 1].y0 = foes[foes.length - 2].y0 = f.y0;
          }
          if (f.y >= GROUND - 4) {
            boom(f.x, GROUND - 4, true); E.shake(5);
            const t = TOWNS.find(t => t.alive && Math.abs(t.x - f.tx) < 2); if (t) { t.alive = false; E.burst(t.x, GROUND - 6, '#ff9a3c', 24, 2.4, 40); }
            const b = BASES.find(b => b.alive && Math.abs(b.x - f.tx) < 2); if (b) { b.alive = false; b.ammo = 0; }
            return false;
          }
          return true;
        });
        E.lives = TOWNS.filter(t => t.alive).length;
        if (!E.lives && !booms.length) return E.over('THE END');
        if (toSpawn <= 0 && !foes.length && !booms.length) {
          if (++waveEnd === 1) {
            const ammo = BASES.reduce((a, b) => a + b.ammo, 0), towns = TOWNS.filter(t => t.alive).length;
            E.add(ammo * 5 * E.level + towns * 100 * E.level); E.sfx('coin');
            E.pop(160, 130, 'BONUS ' + (ammo * 5 * E.level + towns * 100 * E.level), '#ffcf5a');
          }
          if (waveEnd > 120) { E.level++; wave(); }
        }
      },
      draw(g) {
        const sky = g.createLinearGradient(0, 16, 0, GROUND); sky.addColorStop(0, '#070320'); sky.addColorStop(1, '#3a1550'); g.fillStyle = sky; g.fillRect(0, 16, E.W, GROUND);
        for (let i = 0; i < 40; i++) { g.fillStyle = '#ffffff' + (i % 3 ? '44' : '99'); g.fillRect((i * 89) % E.W, 20 + (i * 53) % 200, 1, 1); }
        g.fillStyle = '#ffe9b0'; g.beginPath(); g.arc(270, 54, 14, 0, 7); g.fill(); g.fillStyle = '#070320'; g.beginPath(); g.arc(264, 50, 13, 0, 7); g.fill();
        g.fillStyle = '#5a3418'; g.fillRect(0, GROUND, E.W, E.H); g.fillStyle = '#8a5a2b'; g.fillRect(0, GROUND, E.W, 3);
        TOWNS.forEach(t => {
          if (!t.alive) { g.fillStyle = '#2a1a10'; g.fillRect(t.x - 10, GROUND - 3, 20, 3); return; }
          [[-10, 8, 10], [-3, 6, 15], [3, 7, 9]].forEach(([dx, w, h], k) => {
            g.fillStyle = ['#34d6ff', '#6fc9ff', '#8b7bff'][k]; g.fillRect(t.x + dx, GROUND - h, w, h);
            g.fillStyle = '#ffcf5a'; for (let y = GROUND - h + 2; y < GROUND - 2; y += 3) g.fillRect(t.x + dx + 2, y, 1, 1);
          });
        });
        BASES.forEach(b => {
          g.fillStyle = b.alive ? '#9a6232' : '#3a2412'; g.beginPath(); g.moveTo(b.x - 14, GROUND); g.lineTo(b.x - 6, GROUND - 10); g.lineTo(b.x + 6, GROUND - 10); g.lineTo(b.x + 14, GROUND); g.fill();
          g.fillStyle = '#5ee6b5'; for (let i = 0; i < b.ammo; i++) g.fillRect(b.x - 9 + (i % 5) * 4, GROUND + 6 + (i / 5 | 0) * 5, 2, 3);
        });
        g.lineWidth = 1;
        foes.forEach(f => {
          const grd = g.createLinearGradient(f.x0, f.y0, f.x, f.y); grd.addColorStop(0, 'rgba(255,90,60,0)'); grd.addColorStop(1, 'rgba(255,140,80,.9)');
          g.strokeStyle = grd; g.beginPath(); g.moveTo(f.x0, f.y0); g.lineTo(f.x, f.y); g.stroke();
          g.fillStyle = (E.frame >> 2) & 1 ? '#fff' : '#ffcf5a'; g.fillRect(f.x - 1, f.y - 1, 3, 3);
        });
        shots.forEach(s => {
          g.strokeStyle = '#5ee6b5'; g.beginPath(); g.moveTo(s.x0, s.y0); g.lineTo(s.x, s.y); g.stroke();
          g.fillStyle = '#fff'; g.fillRect(s.x - 1, s.y - 1, 2, 2);
          g.strokeStyle = '#ff6ad5'; g.beginPath(); g.moveTo(s.tx - 3, s.ty - 3); g.lineTo(s.tx + 3, s.ty + 3); g.moveTo(s.tx + 3, s.ty - 3); g.lineTo(s.tx - 3, s.ty + 3); g.stroke();
        });
        booms.forEach(b => {
          const cols = ['#ffffff', '#ffcf5a', '#ff6ad5', '#6fc9ff'];
          g.fillStyle = cols[(E.frame >> 1) % 4]; g.beginPath(); g.arc(b.x, b.y, Math.max(0, b.r), 0, 7); g.fill();
        });
        g.strokeStyle = '#fff'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(cross.x - 6, cross.y); g.lineTo(cross.x - 2, cross.y); g.moveTo(cross.x + 2, cross.y); g.lineTo(cross.x + 6, cross.y);
        g.moveTo(cross.x, cross.y - 6); g.lineTo(cross.x, cross.y - 2); g.moveTo(cross.x, cross.y + 2); g.lineTo(cross.x, cross.y + 6); g.stroke();
        if (msgT) E.text('WAVE ' + E.level, E.W / 2, 120, '#ff6ad5', 'center', 16);
      }
    };
  }
});
