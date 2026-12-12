const music = document.querySelector('#music');
const sound = document.querySelector('#sound');
music.volume = 0.35;
let musicEnabled = true;

function updateSound() {
  sound.setAttribute('aria-pressed', String(musicEnabled));
  sound.setAttribute('aria-label', 'Background music');
  sound.title = musicEnabled ? 'Turn music off' : 'Turn music on';
}

function startMusic() {
  if (musicEnabled && music.paused) music.play().catch(() => {});
}

function startOnInteraction(event) {
  if (!sound.contains(event.target)) startMusic();
}

// One button, one meaning: on <-> off. If the browser is still holding the
// music back, any other tap or click starts it.
sound.addEventListener('click', () => {
  musicEnabled = !musicEnabled;
  updateSound();
  if (musicEnabled) startMusic();
  else music.pause();
});
['pointerup', 'touchend', 'click', 'keydown'].forEach(type =>
  document.addEventListener(type, startOnInteraction, { capture: true, passive: true }));
updateSound();
startMusic();

const hero = document.querySelector('.hero');
const studio = document.querySelector('.studio');
const deck = document.querySelector('.deck');
const status = document.querySelector('#player-status');
const cards = [...studio.querySelectorAll('.disc')];
const stationTopic = document.querySelector('.station-topic');
const rack = studio.querySelector('.cd-rack');
function previewTopic(event) {
  const card = event.target.closest('.disc');
  stationTopic.textContent = card?.getAttribute('aria-label') || '';
}
let touchPreview;
let touchPointer = false;
let touchDrag;
let suppressTouchClick = false;

function raiseTouchDisc(card) {
  if (touchPreview === card) return;
  clearTouchPreview();
  touchPreview = card;
  card.classList.add('is-touch-preview');
  stationTopic.textContent = card.getAttribute('aria-label');
}

function clearTouchPreview() {
  touchPreview?.classList.remove('is-touch-preview');
  touchPreview = undefined;
  stationTopic.textContent = '';
}

document.addEventListener('pointerdown', event => {
  touchPointer = event.pointerType === 'touch' || event.pointerType === 'pen';
  suppressTouchClick = false;
  rack.classList.toggle('touch-input', touchPointer);
  if (!touchPointer || !rack.contains(event.target)) clearTouchPreview();
});

rack.addEventListener('pointerdown', event => {
  if (!event.isPrimary || !event.target.closest('.disc')) return;
  if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
  touchDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
});

rack.addEventListener('pointermove', event => {
  if (touchDrag?.id !== event.pointerId || changingDisc || screen.open) return;
  const { clientX: x, clientY: y } = event;
  if (!touchDrag.moved && Math.hypot(x - touchDrag.x, y - touchDrag.y) < 8) return;
  touchDrag.moved = true;
  const face = document.elementsFromPoint(x, y)
    .find(element => element.matches('.case-art') && rack.contains(element));
  const card = face?.closest('.disc');
  if (card) raiseTouchDisc(card);
});

function finishTouchDrag(event) {
  if (touchDrag?.id !== event.pointerId) return;
  suppressTouchClick = touchDrag.moved;
  touchDrag = undefined;
}
document.addEventListener('pointerup', finishTouchDrag);
document.addEventListener('pointercancel', finishTouchDrag);

rack.addEventListener('pointerover', event => {
  if (event.pointerType === 'mouse') previewTopic(event);
});
rack.addEventListener('focusin', event => {
  if (!touchDrag && !suppressTouchClick) previewTopic(event);
});
rack.addEventListener('pointerleave', () => { if (!touchPreview) stationTopic.textContent = ''; });
rack.addEventListener('focusout', event => {
  if (!rack.contains(event.relatedTarget)) stationTopic.textContent = '';
});
const screen = document.querySelector('#screen');
const screenTitle = document.querySelector('#screen-title');
const screenImage = document.querySelector('#screen-image');
const eject = document.querySelector('#eject');
const previousDisc = document.querySelector('#previous-disc');
const nextDisc = document.querySelector('#next-disc');
let queuedDisc;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let changingDisc = false;
let selectedCard;
let draggedCard;

const ICONS = {
  previous: '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M19 5.6v12.8L9.4 12z" fill="currentColor"/></svg>',
  next: '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M5 5.6v12.8L14.6 12z" fill="currentColor"/></svg>'
};
const use3D = () => !!(window.VB3D && window.VB3D.active);
const signal = (name, detail) => document.dispatchEvent(new CustomEvent('vb:' + name, { detail }));
let closeTimer;
function setMonitorRect() {
  const r = VB3D.screenRect();
  screen.style.setProperty('--it', Math.max(0, r.top) + 'px');
  screen.style.setProperty('--ir', Math.max(0, innerWidth - r.right) + 'px');
  screen.style.setProperty('--ib', Math.max(0, innerHeight - r.bottom) + 'px');
  screen.style.setProperty('--il', Math.max(0, r.left) + 'px');
}
// Morph the slide between the 3D monitor screen and its full-screen place.
function flipFromMonitor(opening) {
  const r = VB3D.screenRect();
  const box = screenImage.getBoundingClientRect();
  const nw = screenImage.naturalWidth || 16, nh = screenImage.naturalHeight || 9;
  const fit = Math.min(box.width / nw, box.height / nh);
  const iw = nw * fit, ih = nh * fit, ox = (box.width - iw) / 2, oy = (box.height - ih) / 2;
  const sx = (r.right - r.left) / iw, sy = (r.bottom - r.top) / ih;
  const tx = r.left - box.left - sx * ox, ty = r.top - box.top - sy * oy;
  const frames = [{ transform: `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})` }, { transform: 'none' }];
  return screenImage.animate(opening ? frames : frames.reverse(), {
    duration: opening ? 480 : 380, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'both'
  });
}
function closeScreen() {
  if (!screen.open || screen.classList.contains('closing')) return;
  if (reducedMotion.matches) { screen.close(); return; }
  screen.classList.add('closing');
  signal('screen-closing');
  resetZoom();
  if (use3D() && screen.classList.contains('rect-mode')) {
    screen.classList.remove('bg-on');
    flipFromMonitor(false);
    closeTimer = setTimeout(() => screen.close(), 390);
  } else closeTimer = setTimeout(() => screen.close(), 430);
}

function renderDisc(card) {
  const title = card.getAttribute('aria-label');
  screenTitle.textContent = title;
  resetZoom();
  screenImage.alt = title + ' — ViewBook page';
  screenImage.src = card.dataset.image;
  const key = card.dataset.key;
  const isFinal = key === 'reflection';
  previousDisc.hidden = key === 'week-1';
  previousDisc.innerHTML = ICONS.previous + '<span>' + (isFinal ? 'Back to Members' : 'Previous Week') + '</span>';
  nextDisc.hidden = isFinal;
  const nextLabels = { 'week-16': 'View Members', members: 'Final Reflection' };
  nextDisc.innerHTML = '<span>' + (nextLabels[key] || 'Next Week') + '</span>' + ICONS.next;
}

async function flyDisc(card, { returning = false } = {}) {
  const sleeveDisc = card.querySelector('.sleeved-cd');
  card.classList.add('handling');
  const face = card.querySelector('.case-art');
  const restingPose = 'rotateX(-73deg)';
  const raisedPose = 'translateZ(min(10svh, 78px)) rotateX(-76deg)';
  const sleeveTiming = { duration: 245, easing: 'ease-in-out', fill: 'both' };
  const raise = face.animate([
    { transform: getComputedStyle(face).transform },
    { transform: raisedPose }
  ], sleeveTiming);
  await raise.finished;
  async function shelve() {
    const lower = face.animate([{ transform: raisedPose }, { transform: restingPose }], sleeveTiming);
    await lower.finished;
    raise.cancel();
    lower.cancel();
  }
  const lift = sleeveDisc.animate([
    { transform: 'translate(-50%, 0)' },
    { transform: 'translate(-50%, -102%)' }
  ], { duration: 285, easing: 'ease-in-out', fill: 'both' });
  if (returning) {
    lift.pause();
    lift.currentTime = 285;
  } else {
    await lift.finished;
  }
  const source = sleeveDisc.getBoundingClientRect();
  const tray = deck.querySelector('.tray-disc');
  const destination = tray.getBoundingClientRect();
  const trayAngle = returning ? getComputedStyle(tray).rotate : '210deg';
  const landingAngle = trayAngle === 'none' ? '0deg' : trayAngle;
  const size = destination.width;
  const tilt = destination.height / size;
  const startX = source.left + (source.width - size) / 2;
  const startY = source.top + (source.height - size) / 2;
  const deltaX = destination.left + (destination.width - size) / 2 - startX;
  const deltaY = destination.top + (destination.height - size) / 2 - startY;
  const disc = document.createElement('div');
  disc.className = 'record flying-disc';
  disc.setAttribute('aria-hidden', 'true');
  Object.assign(disc.style, {
    left: startX + 'px', top: startY + 'px', width: size + 'px', animation: 'none'
  });
  document.body.append(disc);
  card.classList.add('disc-away');
  const flight = disc.animate([
    { transform: 'scale(' + source.width / size + ',' + source.height / size + ')', opacity: 1 },
    { transform: 'translate(' + deltaX * .32 + 'px,' + (deltaY * .32 - 46) + 'px) rotate(70deg)', opacity: 1, offset: .43 },
    { transform: 'translate(' + deltaX + 'px,' + deltaY + 'px) scaleY(' + tilt + ') rotate(' + landingAngle + ')', opacity: 1 }
  ], {
    duration: returning ? 505 : 565,
    direction: returning ? 'reverse' : 'normal',
    easing: returning ? 'ease-in-out' : 'cubic-bezier(.25,.65,.22,1)',
    fill: 'both'
  });
  try {
    if (returning) {
      deck.classList.remove('is-playing');
    } else {
      flight.pause();
      flight.currentTime = 0;
      await shelve();
      flight.play();
    }
    await flight.finished;
    if (returning) {
      card.classList.remove('disc-away');
      disc.remove();
      lift.reverse();
      await lift.finished;
      await shelve();
      return;
    }
    deck.classList.add('is-playing');
    signal('landed', { card });
    const handoff = disc.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 110, easing: 'ease-out', fill: 'forwards'
    });
    await handoff.finished;
  } finally {
    lift.cancel();
    card.classList.remove('handling');
    disc.remove();
  }
}

async function insert(index) {
  if (changingDisc || screen.open) return;
  changingDisc = true;
  rack.classList.add('swapping');
  selectedCard = cards[index];
  status.textContent = 'Inserting ' + selectedCard.getAttribute('aria-label');
  const preload = new Image();
  preload.src = selectedCard.dataset.image;
  try {
    if (use3D()) {
      selectedCard.classList.add('disc-away');
      await VB3D.insert(selectedCard.dataset.key, { instant: reducedMotion.matches });
    } else if (reducedMotion.matches) {
      selectedCard.classList.add('disc-away');
      deck.classList.add('is-playing');
    } else {
      await flyDisc(selectedCard);
      await new Promise(resolve => setTimeout(resolve, 125));
    }
    await preload.decode().catch(() => {});
    renderDisc(selectedCard);
    status.textContent = screenTitle.textContent;
    const trayBox = deck.querySelector('.tray').getBoundingClientRect();
    const origin = { x: trayBox.left + trayBox.width / 2, y: trayBox.top + trayBox.height / 2 };
    screen.style.setProperty('--ox', origin.x + 'px');
    screen.style.setProperty('--oy', origin.y + 'px');
    screen.classList.toggle('rect-mode', use3D() && !reducedMotion.matches);
    screen.classList.remove('bg-on');
    screen.append(sound);
    screen.showModal();
    if (screen.classList.contains('rect-mode')) {
      flipFromMonitor(true).finished.then(a => a.cancel()).catch(() => {});
      void screen.offsetWidth;
      screen.classList.add('bg-on');
    }
    signal('screen-open', { key: selectedCard.dataset.key });
  } finally {
    changingDisc = false;
    rack.classList.remove('swapping');
  }
}

window.VBPlayer = {
  get busy() { return changingDisc || screen.open; },
  insertKey(key) {
    const index = cards.findIndex(card => card.dataset.key === key);
    if (index !== -1 && !changingDisc && !screen.open) insert(index);
  }
};

async function returnDisc() {
  if (!selectedCard) return;
  changingDisc = true;
  rack.classList.add('swapping');
  const card = selectedCard;
  const following = queuedDisc;
  queuedDisc = undefined;
  const animate = !reducedMotion.matches;
  status.textContent = 'Ejecting ' + card.getAttribute('aria-label');
  try {
    if (use3D()) {
      await VB3D.eject(card.dataset.key, { instant: !animate });
    } else if (animate) {
      deck.classList.add('is-ejecting');
      await new Promise(resolve => setTimeout(resolve, 115));
      await flyDisc(card, { returning: true });
      signal('returned', { card });
    }
  } finally {
    card.classList.remove('disc-away');
    deck.classList.remove('is-playing', 'is-ejecting');
    status.textContent = '';
    selectedCard = undefined;
    changingDisc = false;
    rack.classList.remove('swapping');
    if (following === undefined) card.focus({ preventScroll: true });
  }
  if (following !== undefined) await insert(following);
}

if (typeof screen.showModal === 'function') {
  cards.forEach((card, index) => {
    card.draggable = true;
    card.addEventListener('click', event => {
      if (changingDisc || screen.open) return;
      const isTouch = event.detail !== 0 && touchPointer;
      if (isTouch && suppressTouchClick) return;
      if (isTouch && touchPreview !== card) {
        raiseTouchDisc(card);
        return;
      }
      insert(index);
      if (touchPreview) clearTouchPreview();
    });
    card.addEventListener('dragstart', event => {
      if (touchPointer) {
        event.preventDefault();
        return;
      }
      draggedCard = card;
      event.dataTransfer.setData('text/plain', card.dataset.key);
      event.dataTransfer.effectAllowed = 'move';
      deck.classList.add('is-target');
    });
    card.addEventListener('dragend', () => {
      draggedCard = undefined;
      deck.classList.remove('is-target');
    });
  });
  deck.addEventListener('dragover', event => {
    if (draggedCard) event.preventDefault();
  });
  deck.addEventListener('drop', event => {
    if (!draggedCard) return;
    event.preventDefault();
    insert(cards.indexOf(draggedCard));
  });
  eject.addEventListener('click', closeScreen);
  screen.addEventListener('cancel', event => {
    event.preventDefault();
    closeScreen();
  });
  const readingOrder = [...cards].sort((first, second) => {
    const week = card => {
      if (card.dataset.key === 'reflection') return 101;
      if (card.dataset.key === 'members') return 100;
      return Number(card.dataset.key.slice(5));
    };
    return week(first) - week(second);
  });
  function changeWeek(offset) {
    if (!screen.open || changingDisc || screen.classList.contains('closing')) return;
    const target = readingOrder[readingOrder.indexOf(selectedCard) + offset];
    if (!target) return;
    queuedDisc = cards.indexOf(target);
    closeScreen();
  }
  previousDisc.addEventListener('click', () => changeWeek(-1));
  nextDisc.addEventListener('click', () => changeWeek(1));
  screen.addEventListener('close', () => {
    clearTimeout(closeTimer);
    screen.classList.remove('closing', 'bg-on');
    screenImage.getAnimations().forEach(a => a.cancel());
    music.after(sound);
    returnDisc();
  });
  const linkedDisc = cards.findIndex(card => '#' + card.dataset.key === location.hash);
  if (linkedDisc !== -1) {
    // wait for the 3D room (if it is loading) so the link plays the full sequence
    let started = false;
    const go = () => { if (!started) { started = true; insert(linkedDisc); } };
    if (document.body.classList.contains('boot3d')) {
      document.addEventListener('vb:3d-ready', go, { once: true });
      setTimeout(go, 12500);
    } else go();
  }
}

// Shortcut: put the Members disc straight in, from anywhere in the studio
document.querySelector('.members-shortcut').addEventListener('click', () => {
  window.VBPlayer.insertKey('members');
});

const aboutNext = document.querySelector('.about-next');
const courseInfo = studio.querySelector('.course-info');
function placeMembersShortcut() {
  if (courseInfo.offsetWidth) document.documentElement.style.setProperty('--about-w', courseInfo.offsetWidth + 'px');
}
placeMembersShortcut();
addEventListener('resize', placeMembersShortcut);
addEventListener('load', placeMembersShortcut);
document.fonts && document.fonts.ready.then(placeMembersShortcut);
let returnToInfoButton = false;
courseInfo.addEventListener('click', () => {
  if (changingDisc || screen.open) return;
  returnToInfoButton = true;
  clearTouchPreview();
  document.body.classList.add('show-about');
  aboutNext.focus({ preventScroll: true });
});
aboutNext.addEventListener('click', () => {
  document.body.classList.remove('show-about');
  if (!reducedMotion.matches) {
    document.body.classList.add('about-out');
    setTimeout(() => document.body.classList.remove('about-out'), 560);
  }
  const target = returnToInfoButton ? courseInfo : studio.querySelector('[data-key="week-1"]');
  target.focus({ preventScroll: true });
  returnToInfoButton = false;
});

if (document.body.classList.contains('opening')) {
  // The cover stays at least 2.95 s, and in 3D mode also until the room is ready (max 12 s)
  let coverTimeUp = false, roomReady = !document.body.classList.contains('boot3d');
  const maybeReveal = () => { if (coverTimeUp && roomReady) revealAbout(); };
  const intro = setTimeout(() => { coverTimeUp = true; maybeReveal(); }, 2950);
  const roomWait = setTimeout(() => { roomReady = true; maybeReveal(); }, 12000);
  document.addEventListener('vb:3d-ready', () => { roomReady = true; maybeReveal(); }, { once: true });
  function revealAbout() {
    if (!document.body.classList.contains('opening')) return;
    clearTimeout(intro); clearTimeout(roomWait);
    hero.removeEventListener('click', revealAbout);
    window.removeEventListener('keydown', onIntroKey);
    // with the 3D room the cover leads straight into the room; otherwise to the course page
    const toRoom = document.body.classList.contains('boot3d') || document.body.classList.contains('has-3d');
    document.body.classList.add('intro-out');
    if (!toRoom) document.body.classList.add('show-about');
    document.body.classList.remove('opening');
    document.dispatchEvent(new CustomEvent('vb:cover-done'));
    setTimeout(() => document.body.classList.remove('intro-out'), 870);
  }
  function onIntroKey(event) {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === 'Tab') revealAbout();
  }
  hero.addEventListener('click', revealAbout);
  window.addEventListener('keydown', onIntroKey);
}

/* ---------- Zoom inside the reader (pinch, drag, double-tap, wheel) ----------
   Only the slide zooms, never the whole page: zooming the page on a phone could
   trigger pull-to-refresh or run the 3D page out of memory and reload it. */
const zoomArea = document.querySelector('.screen-art');
const zoom = { s: 1, x: 0, y: 0 };
const touches = new Map();
let pinch = null, drag = null, lastTap = { t: 0, x: 0, y: 0 };
function zoomBox() {
  const r = zoomArea.getBoundingClientRect();
  return { left: r.left + screenImage.offsetLeft, top: r.top + screenImage.offsetTop, w: screenImage.offsetWidth, h: screenImage.offsetHeight };
}
function drawZoom(smooth) {
  const b = zoomBox();
  zoom.x = Math.min(0, Math.max(b.w - b.w * zoom.s, zoom.x));
  zoom.y = Math.min(0, Math.max(b.h - b.h * zoom.s, zoom.y));
  screenImage.style.transition = smooth ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none';
  screenImage.style.transformOrigin = '0 0';
  screenImage.style.transform = zoom.s > 1.001 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` : '';
  zoomArea.classList.toggle('is-zoomed', zoom.s > 1.001);
}
function zoomAt(scale, clientX, clientY, smooth) {
  const b = zoomBox();
  const px = (clientX - b.left - zoom.x) / zoom.s, py = (clientY - b.top - zoom.y) / zoom.s; // content point under the finger
  zoom.s = Math.min(4, Math.max(1, scale));
  zoom.x = clientX - b.left - zoom.s * px;
  zoom.y = clientY - b.top - zoom.s * py;
  if (zoom.s === 1) { zoom.x = 0; zoom.y = 0; }
  drawZoom(smooth);
}
function resetZoom() {
  zoom.s = 1; zoom.x = 0; zoom.y = 0; touches.clear(); pinch = drag = null;
  screenImage.style.transform = ''; screenImage.style.transition = '';
  zoomArea.classList.remove('is-zoomed');
}
const mid = () => { const p = [...touches.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; };
zoomArea.addEventListener('pointerdown', event => {
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
  zoomArea.setPointerCapture?.(event.pointerId);
  if (touches.size === 2) {
    const m = mid(), b = zoomBox();
    pinch = { d: m.d || 1, s: zoom.s, px: (m.x - b.left - zoom.x) / zoom.s, py: (m.y - b.top - zoom.y) / zoom.s };
    drag = null;
  } else if (touches.size === 1) {
    drag = { x: event.clientX, y: event.clientY, zx: zoom.x, zy: zoom.y, moved: false };
  }
});
zoomArea.addEventListener('pointermove', event => {
  if (!touches.has(event.pointerId)) return;
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pinch && touches.size >= 2) {
    const m = mid(), b = zoomBox();
    zoom.s = Math.min(4, Math.max(1, pinch.s * m.d / pinch.d));
    zoom.x = m.x - b.left - zoom.s * pinch.px;
    zoom.y = m.y - b.top - zoom.s * pinch.py;
    drawZoom(false);
  } else if (drag) {
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (zoom.s > 1) { zoom.x = drag.zx + dx; zoom.y = drag.zy + dy; drawZoom(false); }
  }
});
function liftPointer(event) {
  if (!touches.has(event.pointerId)) return;
  touches.delete(event.pointerId);
  if (touches.size < 2 && pinch) {
    pinch = null;
    if (zoom.s < 1.05) { zoom.s = 1; drawZoom(true); }
    const rest = [...touches.values()][0];
    drag = rest ? { x: rest.x, y: rest.y, zx: zoom.x, zy: zoom.y, moved: true } : null;
    return;
  }
  if (event.type === 'pointerup' && drag && !drag.moved) { // double-tap toggles zoom
    const now = performance.now();
    if (now - lastTap.t < 320 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 30) {
      zoom.s > 1 ? zoomAt(1, event.clientX, event.clientY, true) : zoomAt(2.5, event.clientX, event.clientY, true);
      lastTap.t = 0;
    } else lastTap = { t: now, x: event.clientX, y: event.clientY };
  }
  drag = null;
}
zoomArea.addEventListener('pointerup', liftPointer);
zoomArea.addEventListener('pointercancel', liftPointer);
zoomArea.addEventListener('wheel', event => {
  event.preventDefault();
  zoomAt(zoom.s * Math.exp(-event.deltaY * (event.ctrlKey ? .01 : .0018)), event.clientX, event.clientY, false);
}, { passive: false });
// Safari's own pinch gesture would zoom the whole page: keep it on the slide
['gesturestart', 'gesturechange'].forEach(type => zoomArea.addEventListener(type, event => event.preventDefault()));
addEventListener('resize', () => { if (zoom.s > 1) drawZoom(false); });
