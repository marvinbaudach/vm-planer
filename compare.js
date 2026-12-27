// Before / after: four aligned stages of one wall, one divider.
// One position (0 to 3) runs through the stages: stage floor(p) + 1 is revealed over stage floor(p) from the left (clip-path).
// Where page.css holds the stage in place while the section scrolls past (SCENE, the same query as there), the scroll position is the only source:
// buttons, keys and slider just scroll the page to the matching point. Elsewhere (reduced motion, a very low window) they set the position themselves.
// Without this script only the last stage (the render) shows, and the controls stay hidden.
const SCENE = '(scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-height: 560px)';
const REST = .04;     // part of the way at either end where nothing moves yet
const DWELL = .2;     // part of each step before and after the divider crosses, so every stage is seen whole
const EPS = 0.02;

const root = document.querySelector('[data-compare]');
if (root) {
  const frame = root.querySelector('.cmp__frame');
  const images = [...root.querySelectorAll('.cmp__img')];
  const scrub = root.querySelector('.cmp__scrub');
  const range = root.querySelector('input[type="range"]');
  const grid = root.closest('.grid');
  const buttons = [...root.querySelectorAll('[data-stage]')];
  const group = root.querySelector('.cmp__btns');
  const labels = root.dataset.labels.split('|');
  const between = root.dataset.between;
  const scene = matchMedia(SCENE);
  const LAST = images.length - 1;
  let p = 0;
  let dragging = false;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  const draw = (value) => {
    p = clamp(value, 0, LAST);
    const base = Math.min(Math.floor(p), LAST);
    const t = clamp((p - base - DWELL) / (1 - 2 * DWELL), 0, 1);
    const f = t * t * (3 - 2 * t);
    images.forEach((img, k) => {
      const shown = k === base || (k === base + 1 && f > 0);
      img.style.visibility = shown ? 'visible' : 'hidden';
      img.style.zIndex = k === base + 1 ? '2' : '1';
      img.style.clipPath = k === base + 1 ? `inset(0 ${(100 - f * 100).toFixed(2)}% 0 0)` : 'none';
    });
    frame.style.setProperty('--f', f.toFixed(4));
    root.toggleAttribute('data-rest', f < 0.004 || f > 0.996);
    if (!dragging) range.value = String(p);
    const near = base + Math.round(f);
    const atStage = f < EPS || f > 1 - EPS;
    range.setAttribute('aria-valuetext', atStage ? labels[near] : between.replace('{a}', labels[base]).replace('{b}', labels[Math.min(base + 1, LAST)]));
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(atStage && k === near)));
  };

  // the way the page scrolls while the stage stands still, and how much of it is left
  const way = () => {
    const travel = parseFloat(getComputedStyle(grid).gridTemplateRows.split(' ').pop()) - root.offsetHeight;
    const left = grid.getBoundingClientRect().bottom - root.offsetHeight - parseFloat(getComputedStyle(root).top);
    return { travel, left };
  };
  const follow = () => {
    if (!scene.matches) return;
    const { travel, left } = way();
    draw(clamp((1 - left / travel - REST) / (1 - 2 * REST), 0, 1) * LAST);
  };
  const go = (target, behavior) => {
    if (!scene.matches) { draw(target); return; }
    const { travel, left } = way();
    scrollBy({ top: left - travel * (1 - REST - target / LAST * (1 - 2 * REST)), behavior });
  };

  // the browser's own picture drag would put a ghost image under the pointer: switched off on the frame and every stage
  frame.addEventListener('dragstart', (e) => e.preventDefault());
  images.forEach((img) => { img.draggable = false; });

  range.addEventListener('input', () => { dragging = true; go(Number(range.value), 'instant'); });
  // no change event comes when the thumb is let go where it was taken
  ['change', 'pointerup', 'pointercancel', 'blur'].forEach((type) => range.addEventListener(type, () => { dragging = false; }));
  // the keys jump from station to station (the range's own step of 0.01 would crawl): arrows and Page keys go to the previous or next, Home and End to the ends
  range.addEventListener('keydown', (e) => {
    const next = Math.min(LAST, Math.floor(p + EPS) + 1);
    const prev = Math.max(0, Math.ceil(p - EPS) - 1);
    const target = { ArrowRight: next, ArrowUp: next, PageUp: next, ArrowLeft: prev, ArrowDown: prev, PageDown: prev, Home: 0, End: LAST }[e.key];
    if (target === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    go(target, 'smooth');
  });
  buttons.forEach((b, k) => b.addEventListener('click', () => go(k, 'smooth')));

  const start = () => { if (scene.matches) follow(); else draw(Number(root.dataset.start) || 0); };
  root.classList.add('is-live');
  scrub.hidden = false;
  if (group) group.hidden = false;
  start();
  scene.addEventListener('change', start);
  addEventListener('load', follow, { once: true });   // Safari may run this before the style sheet applies
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', follow);
}
