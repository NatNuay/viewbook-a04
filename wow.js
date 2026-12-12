/* ViewBook "wow" layer: music-synced pulses, sparkles and bursts.
   Reads the precomputed energy curve in beat.js against music.currentTime,
   so it never touches the audio pipeline (autoplay behaviour is unchanged). */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const body = document.body;
  const music = document.querySelector('#music');
  const sound = document.querySelector('#sound');
  const screen = document.querySelector('#screen');
  const hero = document.querySelector('.hero');
  const deck = document.querySelector('.deck');
  const aboutNext = document.querySelector('.about-next');
  const back = document.querySelector('#fx-back');
  const front = document.querySelector('#fx-front');
  const isSmall = () => innerWidth < 700;

  /* ---------- extra notes in every scene ---------- */
  const glyphs = ['♪', '♫', '♩', '♬'];
  document.querySelectorAll('.music-air').forEach((air, a) => {
    for (let i = 0; i < 5; i++) {
      const s = document.createElement('span');
      s.className = 'extra';
      s.textContent = glyphs[(i + a) % 4];
      s.style.setProperty('--lane', (14 + i * 17 + a * 3) % 92 + '%');
      s.style.setProperty('--period', 38 + ((i * 7 + a * 5) % 22) + 's');
      s.style.setProperty('--phase', -((i * 11 + a * 9) % 40) + 's');
      air.append(s);
    }
  });

  /* ---------- music energy ---------- */
  let beat = null, frames = 0, fps = 20;
  if (window.VB_BEAT) {
    const bin = atob(VB_BEAT.data);
    beat = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) beat[i] = bin.charCodeAt(i);
    frames = VB_BEAT.frames; fps = VB_BEAT.fps;
  }
  const lv = [0, 0, 0, 0]; // bass, mid, high, kick
  window.VB_LEVELS = lv;
  function sampleMusic() {
    const on = !music.paused && sound.getAttribute('aria-pressed') === 'true';
    const target = [0, 0, 0, 0];
    if (on && beat && frames) {
      const f = (music.currentTime * fps) % frames;
      const i = Math.floor(f), j = (i + 1) % frames, k = f - i;
      for (let b = 0; b < 4; b++) target[b] = (beat[i * 4 + b] * (1 - k) + beat[j * 4 + b] * k) / 255;
    }
    for (let b = 0; b < 4; b++) {
      const v = lv[b], t = target[b];
      lv[b] = t > v ? v + (t - v) * .55 : v + (t - v) * (b === 3 ? .18 : .1);
    }
    return on;
  }
  const beatTargets = ['.fx-aurora', '#sound', '.turntable', '.spot', '.rays', '.screen-glow']
    .map(q => document.querySelector(q)).filter(Boolean);
  const eqBars = [...document.querySelectorAll('.eq')].map(eq => [...eq.children]);

  /* ---------- canvases ---------- */
  const palette = ['#fff5ba', '#ffe242', '#b9f3ff', '#ffc3ec', '#c7b6ff', '#ffffff'];
  function fit(c) {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr);
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }
  let bctx = fit(back), fctx = fit(front);
  addEventListener('resize', () => { bctx = fit(back); fctx = fit(front); seed(); });

  function star(ctx, x, y, r, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? r * .32 : r, a = i * Math.PI / 4;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // Ambient twinkles (behind content)
  let motes = [];
  function seed() {
    const n = isSmall() ? 20 : 38;
    motes = Array.from({ length: n }, () => ({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      r: 1.2 + Math.random() * 2.6, ph: Math.random() * 6.3, sp: .6 + Math.random() * 1.6,
      vy: -(.05 + Math.random() * .18), c: palette[(Math.random() * palette.length) | 0]
    }));
  }
  seed();
  function drawBack(t) {
    bctx.clearRect(0, 0, innerWidth, innerHeight);
    bctx.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      m.y += m.vy * (1 + lv[0] * 2);
      if (m.y < -10) { m.y = innerHeight + 10; m.x = Math.random() * innerWidth; }
      const tw = .5 + .5 * Math.sin(t * .001 * m.sp + m.ph);
      const a = (.12 + .55 * tw) * (.7 + lv[2] * .6);
      bctx.globalAlpha = a * .35; bctx.fillStyle = m.c;
      bctx.beginPath(); bctx.arc(m.x, m.y, m.r * 3.2, 0, 6.29); bctx.fill();
      bctx.globalAlpha = Math.min(1, a + lv[3] * .3);
      star(bctx, m.x, m.y, m.r * (1.4 + tw + lv[3]), t * .0004 + m.ph);
    }
    bctx.globalAlpha = 1; bctx.globalCompositeOperation = 'source-over';
  }

  // Bursts (in front)
  const parts = [];
  function burst(x, y, { n = 24, speed = 5, notes = .3, spread = Math.PI * 2, dir = -Math.PI / 2, size = 1 } = {}) {
    if (reduce.matches) return;
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - .5) * spread, v = speed * (.35 + Math.random() * .9);
      const note = Math.random() < notes;
      parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0,
        max: 30 + Math.random() * 28, r: (note ? 14 + Math.random() * 10 : 2.5 + Math.random() * 4) * size,
        rot: Math.random() * 6.3, vr: (Math.random() - .5) * .2,
        c: palette[(Math.random() * palette.length) | 0], g: note ? glyphs[(Math.random() * 4) | 0] : null
      });
    }
    if (parts.length > 400) parts.splice(0, parts.length - 400);
  }
  function drawFront() {
    fctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!parts.length) return;
    fctx.globalCompositeOperation = 'lighter';
    fctx.textAlign = 'center'; fctx.textBaseline = 'middle';
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life++; p.x += p.vx; p.y += p.vy; p.vx *= .965; p.vy = p.vy * .965 + .07; p.rot += p.vr;
      const k = p.life / p.max;
      if (k >= 1) { parts.splice(i, 1); continue; }
      const a = k < .15 ? k / .15 : 1 - (k - .15) / .85;
      fctx.fillStyle = p.c;
      if (p.g) {
        fctx.globalAlpha = a * .3; fctx.beginPath(); fctx.arc(p.x, p.y, p.r * .9, 0, 6.29); fctx.fill();
        fctx.globalAlpha = a; fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rot * .3);
        fctx.font = `italic ${p.r * 1.4 | 0}px Georgia, serif`; fctx.fillText(p.g, 0, 0); fctx.restore();
      } else {
        fctx.globalAlpha = a * .35; fctx.beginPath(); fctx.arc(p.x, p.y, p.r * 2.6, 0, 6.29); fctx.fill();
        fctx.globalAlpha = a; star(fctx, p.x, p.y, p.r * (1.2 - k * .5), p.rot);
      }
    }
    fctx.globalAlpha = 1; fctx.globalCompositeOperation = 'source-over';
  }

  function shock(x, y) {
    if (reduce.matches) return;
    for (const cls of ['shock', 'shock alt']) {
      const el = document.createElement('i');
      el.className = cls; el.style.left = x + 'px'; el.style.top = y + 'px';
      (screen.open ? screen : body).append(el);
      el.addEventListener('animationend', () => el.remove());
      setTimeout(() => el.remove(), 1500);
    }
  }
  const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  window.VB_FX = { burst, shock };

  /* ---------- main loop ---------- */
  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (document.hidden || t - last < 30) return; // ~30 fps is plenty
    last = t;
    const on = sampleMusic();
    const vars = [['--bass', lv[0]], ['--mid', lv[1]], ['--high', lv[2]], ['--kick', lv[3]]];
    for (const el of beatTargets) for (const [n, v] of vars) el.style.setProperty(n, v.toFixed(3));
    for (const bars of eqBars) {
      if (!bars[0] || !bars[0].offsetParent) continue;
      const n = bars.length;
      bars.forEach((bar, i) => {
        const p = i / (n - 1);
        const base = p < .5 ? lv[0] + (lv[1] - lv[0]) * p * 2 : lv[1] + (lv[2] - lv[1]) * (p - .5) * 2;
        const wob = Math.sin(t * .011 + i * 1.9) * .5 + Math.sin(t * .017 + i * 3.1) * .5;
        const h = on ? .14 + base * .7 + wob * .18 * (.4 + lv[1]) : .12 + .05 * Math.sin(t * .002 + i);
        bar.style.transform = `scaleY(${Math.max(.08, Math.min(1, h)).toFixed(3)})`;
      });
    }
    drawFront();
  }
  if (!reduce.matches) requestAnimationFrame(frame);

  /* ---------- hooks into the experience ---------- */
  // Tap / click sparkles

  // Cover intro: burst as the case lands
  if (body.classList.contains('opening')) {
    setTimeout(() => {
      if (!body.classList.contains('opening')) return;
      const jewel = hero.querySelector('.jewel');
      const [x, y] = centre(jewel);
      burst(x, y, { n: isSmall() ? 16 : 24, speed: 7, notes: .5 });
      shock(x, y);
    }, 900);
    // The cover-to-course switch: a burst at the flash
    new MutationObserver((_, obs) => {
      if (!body.classList.contains('intro-out')) return;
      obs.disconnect();
      
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
  }

  // Course page -> CD player: staged entrance
  let enterTimer;
  aboutNext.addEventListener('click', () => {
    if (reduce.matches) return;
    body.classList.remove('studio-enter'); void body.offsetWidth;
    body.classList.add('studio-enter');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => body.classList.remove('studio-enter'), 2200);
  });

  // Disc lands in the player
  // (no sparkles when the disc lands: removed on request)

  // Reader opens: front canvas + track dots
  const dots = document.querySelector('.track-dots');
  const order = [...document.querySelectorAll('.cd-rack .disc')].map(d => d.dataset.key).sort((a, b) => {
    const w = k => (k === 'reflection' ? 101 : k === 'members' ? 100 : Number(k.slice(5)));
    return w(a) - w(b);
  });
  dots.innerHTML = order.map(() => '<i></i>').join('') + '<span class="track-count"></span>';
  document.addEventListener('vb:screen-open', e => {
    screen.append(front);
    const at = order.indexOf(e.detail.key);
    [...dots.children].forEach((d, i) => {
      if (d.tagName !== 'I') return;
      d.classList.toggle('now', i === at);
      d.classList.toggle('done', i < at);
    });
    dots.querySelector('.track-count').textContent = (at + 1) + ' / ' + order.length;
  });
  screen.addEventListener('close', () => body.append(front));

  // Disc back in its sleeve
  document.addEventListener('vb:returned', e => {
    const art = e.detail.card && e.detail.card.querySelector('.case-art');
    if (!art && e.detail.x == null) return;
    void art;
  });
})();
