/* VOLLEY — paddle duel against a CPU that gets sharper as you score. First to 7. */
ARC.add({
  id: 'volley', name: 'VOLLEY', color: '#5ee6b5', help: 'Up/down or drag · first to 7',
  icon: ['x.......', 'x.......', 'x...w...', 'x.......', '.......x', '.......x', '.......x', '........'],
  create(E) {
    const TOP = 18, BOT = E.H - 2, PH = 32, PW = 5, PL = 10, PR = E.W - 10 - PW;
    const p = { y: 168, vy: 0 }, c = { y: 168, err: 0 };
    let ball, ps = 0, cs = 0, trail = [], wait = 0, rally = 0, flash = 0;
    function serve(dir) {
      const a = E.rnd(-0.5, 0.5);
      ball = { x: E.W / 2, y: E.rnd(80, 260), sp: 2.6 + Math.min(ps, cs) * 0.08, a: dir > 0 ? a : Math.PI - a };
      wait = 55; trail = []; rally = 0;
    }
    serve(Math.random() < 0.5 ? 1 : -1);
    function bounceOff(padY, side) {
      const rel = E.clamp((ball.y - padY) / (PH / 2 + 3), -1, 1);
      ball.sp = Math.min(6.2, ball.sp + 0.22);
      const ang = rel * 1.05;
      ball.a = side < 0 ? ang : Math.PI - ang;
      rally++; E.sfx('hit'); E.burst(ball.x, ball.y, side < 0 ? '#5ee6b5' : '#ff7a8a', 8, 2, 16);
      if (side < 0) { E.add(10); c.err = E.rnd(-16, 16) * Math.max(0.35, 1 - cs * 0.08); }
    }
    return {
      update() {
        const prev = p.y;
        if (E.held('up')) p.y -= 4.2;
        if (E.held('down')) p.y += 4.2;
        if (E.ptr.down) p.y += (E.ptr.y - p.y) * 0.35;
        p.y = E.clamp(p.y, TOP + PH / 2, BOT - PH / 2); p.vy = p.y - prev;
        /* CPU: reads the ball when it's coming, drifts home when it isn't */
        const vx = Math.cos(ball.a);
        const target = vx > 0 ? ball.y + c.err : 168;
        const max = 2.3 + ps * 0.22;
        c.y += E.clamp(target - c.y, -max, max);
        c.y = E.clamp(c.y, TOP + PH / 2, BOT - PH / 2);
        if (flash) flash--;
        if (wait) { wait--; return; }
        const steps = 3;
        for (let i = 0; i < steps; i++) {
          ball.x += Math.cos(ball.a) * ball.sp / steps; ball.y += Math.sin(ball.a) * ball.sp / steps;
          if (ball.y < TOP + 2) { ball.y = TOP + 2; ball.a = -ball.a; E.sfx('wall'); }
          if (ball.y > BOT - 2) { ball.y = BOT - 2; ball.a = -ball.a; E.sfx('wall'); }
          const cx = Math.cos(ball.a);
          if (cx < 0 && ball.x - 2 <= PL + PW && ball.x > PL - 4 && Math.abs(ball.y - p.y) < PH / 2 + 3) { ball.x = PL + PW + 2; bounceOff(p.y, -1); ball.a += p.vy * 0.04; }
          if (cx > 0 && ball.x + 2 >= PR && ball.x < PR + PW + 4 && Math.abs(ball.y - c.y) < PH / 2 + 3) { ball.x = PR - 2; bounceOff(c.y, 1); }
        }
        if (E.frame % 2 === 0) trail.push({ x: ball.x, y: ball.y });
        if (trail.length > 8) trail.shift();
        if (ball.x < -8) {
          cs++; E.sfx('die'); E.shake(5); flash = 20;
          if (cs >= 7) E.over('CPU WINS'); else serve(-1);
        } else if (ball.x > E.W + 8) {
          ps++; E.add(100 + rally * 5); E.sfx('coin'); flash = 20; E.level = ps + 1;
          if (ps >= 7) { E.add(1000 - cs * 100); E.over('YOU WIN!'); } else serve(1);
        }
      },
      draw(g) {
        g.fillStyle = flash ? '#0b1f18' : '#04080a'; g.fillRect(0, TOP - 2, E.W, E.H);
        g.fillStyle = '#1c3a30';
        for (let y = TOP + 2; y < BOT; y += 14) g.fillRect(E.W / 2 - 1, y, 2, 8);
        g.fillRect(0, TOP - 2, E.W, 2); g.fillRect(0, BOT, E.W, 2);
        E.big(ps, E.W / 2 - 30, TOP + 14, 7, '#1f5a46', 'right');
        E.big(cs, E.W / 2 + 30, TOP + 14, 7, '#5a1f2c', 'left');
        trail.forEach((t, i) => { g.globalAlpha = i / trail.length * 0.5; g.fillStyle = '#5ee6b5'; g.fillRect(t.x - 2, t.y - 2, 4, 4); });
        g.globalAlpha = 1;
        g.shadowColor = '#5ee6b5'; g.shadowBlur = 8;
        g.fillStyle = '#5ee6b5'; g.fillRect(PL, p.y - PH / 2, PW, PH);
        g.shadowColor = '#ff7a8a'; g.fillStyle = '#ff7a8a'; g.fillRect(PR, c.y - PH / 2, PW, PH);
        g.shadowColor = '#fff'; g.fillStyle = (wait && (wait >> 2) & 1) ? '#555' : '#fff';
        g.fillRect(Math.round(ball.x) - 3, Math.round(ball.y) - 3, 6, 6);
        g.shadowBlur = 0;
        E.text('YOU', 40, E.H - 14, '#1f5a46'); E.text('CPU', E.W - 40, E.H - 14, '#5a1f2c', 'right');
      }
    };
  }
});
