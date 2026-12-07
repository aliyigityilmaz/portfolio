/* ═══════════════════════════════════════════════════════════
   ALI YİĞİT YILMAZ — main.js
   content · reveal · node wires · phone orbit · mobile menu
═══════════════════════════════════════════════════════════ */
(function () {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PLAY = id => `https://play.google.com/store/apps/details?id=com.triarchinteractive.${id}`;
  const SHOT = u => `https://play-lh.googleusercontent.com/${u}=w480-rw`;

  /* ── content ─────────────────────────────────────────── */
  const STEAM = [
    { title: 'Keep It Contained', year: 2025, img: 'assets/games/keepitcontained.webp', status: 'Out now',
      role: 'Game developer', stack: ['Unity', 'Gameplay', 'VFX & shaders', 'Level design', 'UI'],
      blurb: 'My first shipped title, where I owned the whole pipeline: core loop and systems, gameplay code, lighting, shaders, level design, UI and the Steam page.',
      links: [['View on Steam', 'https://store.steampowered.com/app/4251090/Keep_It_Contained/'], ['Game website', 'https://keepitcontained.net']] },
    { title: 'Keep It Checked', year: 2026, img: 'assets/games/keepitchecked.webp', status: 'Out now',
      role: 'Game developer', stack: ['Unity', 'HDRP', 'Procedural gen', 'Lighting'],
      blurb: 'The sequel, built on a procedural-generation pipeline with HDRP lighting. Gameplay systems, levels, lighting, VFX and UI were all mine again.',
      links: [['View on Steam', 'https://store.steampowered.com/app/4870720/Keep_It_Checked/']] },
    { title: 'Take That Shot', year: 2026, img: 'assets/games/takethatshot.webp', status: 'Free demo',
      role: 'Developer & systems designer', stack: ['Unity', 'Mirror', 'Steamworks', 'Netcode'],
      blurb: 'A multiplayer game on Mirror with Steamworks lobbies and matchmaking. I own the netcode architecture, session flow and core gameplay design.',
      links: [['Play the free demo', 'https://store.steampowered.com/app/5443510/Take_That_Shot_Demo/'], ['Wishlist', 'https://store.steampowered.com/app/5191330/Take_That_Shot/']] }
  ];
  const SYSTEMS = [
    { name: 'Netcode', game: 'Take That Shot', lines: ['Steam lobby', 'Mirror host', 'Session flow', 'State sync'] },
    { name: 'Procedural levels', game: 'Keep It Checked', lines: ['Seed', 'Layout generation', 'Placement', 'HDRP lighting'] },
    { name: 'Dialogue & quests', game: 'Sylvara', lines: ['Dialogue tree', 'Conditions', 'Quest log', 'UI'] },
    { name: 'Enemy AI', game: 'Lightyears', lines: ['Behaviour trees', 'Attack patterns', 'Boss phases', 'Upgrades'] }
  ];
  const MOBILE = [
    { t: 'Wordbound', g: 'Puzzle', d: true, url: PLAY('wordbound'), shot: SHOT('N91Gv6Mm0qlQrCfmFakM3JGR4c41aDgdXM-MHlcsIkS2Im6G23N55DoX8i5RxURDI3cqIBVhuD9-nMqHk2aPjUo') },
    { t: 'Idle Kingdom Island', g: 'Idle sim', d: true, url: PLAY('idlekingdomisland'), shot: SHOT('pcsb/AEecphYPr2OZ0tbWK5zFns4brWKSDgr0tgvi8T63-D2oDDGOebp7eW5jr1Hz2pKt-ZexIE9bGJsJwue3HMy3nik6KzSmFRYNgA') },
    { t: 'Tiny Island Rescue', g: 'Arcade', d: true, url: PLAY('tinyislandrescue'), shot: SHOT('ehLyEMM5_e4-FN82qTa-IQvOpI-RsNcLAsQXUt0SWW-FskeJsSGXXvrOp8xE0e5m_h2arEBYXqWmZ_5tCtnt4g') },
    { t: 'Tiny Train', g: 'Puzzle', d: true, url: PLAY('tinytrain'), shot: SHOT('s5A8baiYfXQ1TUcdOph3kSIEJzbpcwp7CP3BNfo1qf01r3yKGMtmf9Xw1QhBzcts7ZztPBqrBH43pvQ9LKiZ5wg') },
    { t: 'Wild West Rails', g: 'Simulation', d: true, url: PLAY('wildwestrails'), shot: 'https://play-lh.googleusercontent.com/CPYJqwoRMFyAKbcANigWlftcl5bvO5ZERlfDXD6Zv7CwJVaLrGcDqMxNtLRuL3aClx3oOEJWengEMul2ceI9xg=w900-rw' },
    { t: 'Dig Blast', g: 'Arcade', d: false, url: PLAY('digblast'), shot: SHOT('vR_SPKC1sOteMHKq95MBGBotV9Z1i1Kia439Chnkg86N4QSFYon5QjBDarMAd_79Qhx4wCfgENulJt0DMdiDEg') },
    { t: 'Merge & Rebuild', g: 'Casual', d: false, url: PLAY('mergeandrebuild'), shot: SHOT('YmLuLZmoZ5P_dN91FhK_QHspMKMqo-aVdbPHptKE0pc-X8mkx_cpklcZsERyIjo6bufLeaOw2XsjRbe7i8s') },
    { t: 'Cozy Island Farm', g: 'Simulation', d: false, url: PLAY('cozyislandfarm'), shot: SHOT('yZqpX1__71mBasWCkbw14BMBrTlb7sa6tEhSLRft5c9PW_66KgZQqMgz49AHBXO__a8cfvnofdmXBgfuj-q9QTo') },
    { t: 'Game Shop Keeper', g: 'Simulation', d: false, url: PLAY('gameshopkeeper'), shot: SHOT('vRFweteSEVa4RdYGXUa7uLirra7EWs2nPokdAM4vjPa1WGYsx_dNRNhKWhVCzzQCQfYTM4VU2N_uJlDMfQck') },
    { t: 'Idle Paludarium', g: 'Idle sim', d: false, url: PLAY('idlepaludarium'), shot: SHOT('PuGC6onM0Erv7E2tluNZywszSDynIwJ1vP38qbCnHl9Ldd48EXLSaXdIhMSeCHJoD9FPxcnVvPZqVhadbGka') }
  ];
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  /* ── reveal on scroll ────────────────────────────────── */
  function reveal() {
    const els = document.querySelectorAll('[data-reveal]');
    if (reduce || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { threshold: 0.12 });
    els.forEach(e => io.observe(e));
  }

  /* ── bezier wires between [data-n] nodes ─────────────── */
  function wire(box, pairs) {
    const svg = box.querySelector('svg');
    const draw = () => {
      if (getComputedStyle(svg).display === 'none') return;
      const r = box.getBoundingClientRect();
      svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
      const g = n => box.querySelector(`[data-n="${n}"]`).getBoundingClientRect();
      svg.innerHTML = pairs.map(([a, b, color, dash]) => {
        const A = g(a), B = g(b);
        const x1 = A.right - r.left - 2, y1 = A.top + A.height / 2 - r.top, x2 = B.left - r.left, y2 = B.top + B.height / 2 - r.top;
        const k = Math.max(40, Math.abs(x2 - x1) / 2);
        return `<path d="M${x1} ${y1} C ${x1 + k} ${y1}, ${x2 - k} ${y2}, ${x2} ${y2}" stroke="${color}"${dash ? ' stroke-dasharray="4 8"' : ''}/>`;
      }).join('');
    };
    addEventListener('load', draw); addEventListener('resize', draw);
    setTimeout(draw, 950); draw();
  }

  /* ── three phones on a half-circle; each swings round from behind
        the others and brings a new game with it ─────────── */
  function orbit(root, games, caption) {
    const stage = root.parentElement; root.classList.add('orbit');
    const phones = [0, 1, 2].map(i => {
      const el = document.createElement('a');
      el.className = 'orbit-phone'; el.target = '_blank'; el.rel = 'noopener';
      el.innerHTML = '<span class="orbit-frame"><span class="orbit-screen"><img alt=""><img alt=""></span></span>';
      root.appendChild(el);
      return { el, imgs: el.querySelectorAll('img'), front: 0, game: 0, swapped: true, offset: i * 120 };
    });
    let next = 0;
    const put = p => {
      const gi = next++ % games.length, g = games[gi];
      p.game = gi; p.el.href = g.url; p.el.setAttribute('aria-label', g.t + ' on Google Play');
      const back = p.imgs[1 - p.front];
      back.src = g.shot; p.imgs[p.front].classList.remove('on'); back.classList.add('on'); p.front = 1 - p.front;
    };
    phones.forEach(put);

    let angle = 0, target = 0, paused = false, last = performance.now(), acc = 0, shown = -1, visible = true;
    root.addEventListener('mouseenter', () => paused = true);
    root.addEventListener('mouseleave', () => paused = false);
    if ('IntersectionObserver' in window) new IntersectionObserver(e => visible = e[0].isIntersecting).observe(stage);

    function frame(now) {
      const dt = Math.min(64, now - last); last = now;
      if (!paused && !reduce && visible) { acc += dt; if (acc > 2800) { acc = 0; target -= 120; } }
      angle += (target - angle) * Math.min(1, dt / 160);
      const W = stage.clientWidth, R = Math.min(250, W * 0.3), lift = R * 0.4;
      let best = -2, bi = 0;
      phones.forEach((p, i) => {
        const a = (angle + p.offset) * Math.PI / 180, zN = Math.cos(a), depth = (zN + 1) / 2;
        p.el.style.transform = `translate(-50%, 0) translate(${Math.sin(a) * R}px, ${-(1 - depth) * lift}px) scale(${0.58 + 0.42 * depth}) rotateY(${-Math.sin(a) * 22}deg)`;
        p.el.style.zIndex = Math.round(depth * 100);
        p.el.style.filter = `brightness(${0.45 + 0.55 * depth}) saturate(${0.6 + 0.4 * depth})`;
        if (zN < -0.6 && !p.swapped) { put(p); p.swapped = true; }
        if (zN > 0) p.swapped = false;
        if (zN > best) { best = zN; bi = i; }
      });
      const key = bi * 100 + phones[bi].game;
      if (key !== shown) {
        shown = key;
        phones.forEach((p, i) => { p.el.classList.toggle('is-front', i === bi); p.el.tabIndex = i === bi ? 0 : -1; });
        const g = games[phones[bi].game];
        caption.innerHTML = `<b>${esc(g.t)}</b><span>${esc(g.g)}${g.d ? ' · designed + built' : ' · built'}</span>`;
        caption.classList.remove('pop'); void caption.offsetWidth; caption.classList.add('pop');
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ── build the page ──────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('games').innerHTML = STEAM.map(g => `
      <article class="node gnode" data-reveal>
        <div class="ins">${g.stack.map(s => `<span class="pin">${esc(s)}</span>`).join('')}</div>
        <div class="mid"><img src="${g.img}" width="748" height="896" alt="${esc(g.title)} cover art" loading="lazy">
          <div><h3>${esc(g.title)}</h3><small>${esc(g.role)} · ${g.year}</small><p>${esc(g.blurb)}</p></div></div>
        <div class="outp"><span class="state ${g.status === 'Free demo' ? 'demo' : ''}">${g.status}</span>
          ${g.links.map(([label, url], i) => `<a class="exec${i ? ' alt' : ' pri'}" href="${url}" target="_blank" rel="noopener">${esc(label)}</a>`).join('')}</div>
      </article>`).join('');

    document.getElementById('sys').innerHTML = SYSTEMS.map(s => `
      <div class="node" data-reveal><div class="hd">${esc(s.game)}</div><b>${esc(s.name)}</b>
      <ol>${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ol></div>`).join('');

    document.getElementById('jelly').innerHTML = MOBILE.map(m =>
      `<a class="${m.d ? 'd' : ''}" href="${m.url}" target="_blank" rel="noopener">${esc(m.t)}</a>`).join('');
    orbit(document.getElementById('orbit'), MOBILE, document.getElementById('cap'));

    const hero = document.getElementById('herograph');
    wire(hero, [['o1', 'r1', '#5ee6b5'], ['o2', 'r2', '#8b7bff'], ['o3', 'r3', '#ffcf5a'], ['o4', 'r4', '#ff7a8a']]);
    wire(document.querySelector('.lane.main'), [['tn', 'craft', '#5ee6b5'], ['tn', 'shop', '#5ee6b5'], ['craft', 'prog', '#8b7bff'],
      ['shop', 'prog', '#8b7bff'], ['shop', 'ui', '#ffcf5a']]);
    reveal();

    /* highlight the nav link of the section in view */
    const links = [...document.querySelectorAll('#site-nav a')];
    const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const spy = () => {
      const y = innerHeight * 0.35; let cur = null;
      secs.forEach(s => { if (s.getBoundingClientRect().top <= y) cur = s; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = secs[secs.length - 1];
      links.forEach(a => a.classList.toggle('on', !!cur && a.getAttribute('href') === '#' + cur.id));
    };
    addEventListener('scroll', spy, { passive: true }); spy();

    /* mobile menu */
    const btn = document.getElementById('menu-btn'), nav = document.getElementById('site-nav');
    const setMenu = open => { nav.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); };
    btn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
    nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  });
})();
