// The picture viewer: the guide's two pages open large in a native <dialog> on a dark ground.
// Without this script they stay plain links to the large file (opening in a new tab).
const links = [...document.querySelectorAll('a.m-zoom[href$="-full.webp"]')];
if (links.length && typeof HTMLDialogElement === 'function') {
  // a click or a swipe on a picture must never start the browser's own picture drag (a ghost image under the pointer)
  document.addEventListener('dragstart', (e) => { if (e.target instanceof Element && e.target.closest('a.m-zoom, .lb')) e.preventDefault(); });
  const de = document.documentElement.lang === 'de';
  const TEXT = de
    ? { dialog: 'Großansicht', close: 'Schliessen', prev: 'Vorheriges Bild', next: 'Nächstes Bild', view: 'Großansicht' }
    : { dialog: 'Large view', close: 'Close', prev: 'Previous picture', next: 'Next picture', view: 'large view' };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.2, .7, .2, 1)';
  const ICON = { close: '<path d="M5 5l10 10M15 5L5 15"/>', prev: '<path d="M12 4l-6 6 6 6"/>', next: '<path d="M8 4l6 6-6 6"/>' };
  const button = (cls, label, icon) => `<button class="lb__btn ${cls}" type="button" aria-label="${label}"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg></button>`;

  const dialog = document.createElement('dialog');
  dialog.className = 'lb';
  dialog.setAttribute('aria-label', TEXT.dialog);
  dialog.innerHTML = `<div class="lb__stage"><img class="lb__img" alt="" decoding="async"></div>${button('lb__close', TEXT.close, ICON.close)}${button('lb__prev', TEXT.prev, ICON.prev)}${button('lb__next', TEXT.next, ICON.next)}<p class="lb__count" aria-live="polite"></p>`;
  document.body.append(dialog);
  const stage = dialog.querySelector('.lb__stage');
  const img = dialog.querySelector('.lb__img');
  const count = dialog.querySelector('.lb__count');
  let current = 0, closing = false, loadId = 0;

  // the link's accessible name is "<what it shows> (<hint>)"; the picture itself has no alt
  const nameOf = (link) => link.getAttribute('aria-label').replace(/\s*\([^)]*\)$/, '');

  links.forEach((link, i) => {
    link.removeAttribute('target');
    link.setAttribute('aria-label', `${nameOf(link)} (${TEXT.view})`);
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // the browser's own ways to open a link stay
      e.preventDefault();
      open(i);
    });
  });

  const thumbOf = (i) => links[i].querySelector('img');
  // as large as the screen allows, at the ratio of its thumbnail, so the swap to the large file moves nothing
  const fit = () => {
    const t = thumbOf(current);
    const ratio = t.naturalWidth / t.naturalHeight;
    const style = getComputedStyle(stage);
    const maxW = innerWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const maxH = innerHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const w = Math.min(maxW, maxH * ratio);
    img.style.width = `${Math.round(w)}px`;
    img.style.height = `${Math.round(w / ratio)}px`;
  };
  const show = (i) => {
    current = i;
    const id = ++loadId;
    const link = links[i], thumb = thumbOf(i);
    img.alt = nameOf(link);
    img.src = thumb.currentSrc || thumb.src;            // what is already loaded, until the large file is there
    count.textContent = `${i + 1} / ${links.length}`;
    fit();
    const large = new Image();
    large.src = link.href;
    const swap = () => { if (id === loadId) img.src = large.src; };
    large.decode().then(swap, swap);
  };
  // the picture grows out of (or returns to) its place on the page; under reduced motion it just appears
  const fly = (from, to, opts) => {
    if (reduced.matches) return null;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const k = from.width / to.width;
    return img.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: opts.fade ? 0 : 1 }, { transform: 'none', opacity: 1 }], { duration: opts.ms, easing: EASE, direction: opts.reverse ? 'reverse' : 'normal', fill: 'both' });
  };
  const lock = (on) => {
    const root = document.documentElement;
    root.style.paddingRight = on ? `${innerWidth - root.clientWidth}px` : '';
    root.style.overflow = on ? 'hidden' : '';
  };
  function open(i) {
    lock(true);
    dialog.showModal();
    show(i);
    requestAnimationFrame(() => dialog.classList.add('is-in'));
    fly(thumbOf(i).getBoundingClientRect(), img.getBoundingClientRect(), { ms: 420, fade: true });
  }
  function go(step) {
    show((current + step + links.length) % links.length);
    if (!reduced.matches) img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
  }
  function close() {
    if (closing) return;
    closing = true;
    dialog.classList.remove('is-in');
    const to = thumbOf(current).getBoundingClientRect();
    const onScreen = to.bottom > 0 && to.top < innerHeight;
    const done = () => {
      dialog.close();
      lock(false);
      closing = false;
      const link = links[current];
      link.focus({ preventScroll: true });
      if (!onScreen) link.scrollIntoView({ block: 'center' });
    };
    const motion = onScreen ? fly(to, img.getBoundingClientRect(), { ms: 320, fade: false, reverse: true }) : null;
    if (motion) motion.onfinish = done;
    else if (!reduced.matches) { const fade = img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'both' }); fade.onfinish = done; }
    else done();
  }

  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target === stage) close(); });
  dialog.querySelector('.lb__close').addEventListener('click', close);
  dialog.querySelector('.lb__prev').addEventListener('click', () => go(-1));
  dialog.querySelector('.lb__next').addEventListener('click', () => go(1));
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  });
  let swipe = null;
  stage.addEventListener('pointerdown', (e) => { swipe = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; });
  stage.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 50 && Math.abs(dy) < 60) go(dx < 0 ? 1 : -1);
  });
  addEventListener('resize', () => { if (dialog.open) fit(); });
}
