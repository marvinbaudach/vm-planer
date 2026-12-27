// The hero shows what the product does: the empty wall, the plan drawn on it in fine gold lines, then piece by piece the real goods. After that the wall rests.
// A mouse (or a finger on the picture) then opens a soft lens that shows the plan behind the goods.
// The two stills carry the picture (page.css); this script draws only the goods, their shadows and the lines on the canvas between them and is off as soon as nothing moves.
// img/hero-items.json holds one entry per piece, front ones first, in pixels of the master picture (tools/hero-stills.py).
// The head script sets html.hero-wait, which keeps the stocked wall hidden; if this script cannot run, the class goes away and the stocked wall stands there.
const root = document.documentElement;
const hero = document.querySelector('.hero--zoom');
const canvas = hero?.querySelector('.hero__goods');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const MASTER_WIDTH = 4992;
const MAX_DPR = 2;
const GOLD = '#98702a';             // the site's accent, deep enough for a fine line on the cream wall
const MARGIN = 5;                   // master pixels a piece is cut wider than its outline: its soft edge and the dark gap to the next one
const LINE_WIDTH = 1.3;             // CSS pixels

// seconds: when the first piece of a group arrives and how far apart the others follow
const ARRIVAL = {
  left: [1.35, 0], right: [1.5, 0],
  railLeft: [1.65, .085], railRight: [1.7, .08],
  shelf: [2.15, .075], table: [3.1, .1],
};
const LINE_LEAD = .1;               // the first line starts here; the lines run ahead of the goods and faster
const LINE_PACE = .45;
const LINE_TIME = .85;
const LINE_FADE = .45;
const FADE_IN = .16;
const FALL_TIME = .24;
const SETTLE_TIME = .9;             // until a hanging piece has stopped swinging
const FALL = 85;                    // master pixels
const SLIDE = 110;
// a group's shadow fills one upright strip of the picture; neighbouring strips melt into each other
const STRIPS = [['left', 0, 960], ['railLeft', 960, 1960], ['middle', 1960, 3200], ['railRight', 3200, 4130], ['right', 4130, MASTER_WIDTH]];
const STRIP_BLEND = 90;            // master pixels to either side of the border

const MAX_STEP = .1;                // s, the most one frame may advance the scene
const HANDOVER = 600;               // ms
const CANVAS_FADE = 300;

const LENS_RADIUS = 150;            // CSS pixels, at most
const LENS_SHARE = .27;             // of the window's width: a phone gets a smaller one
const LENS_EASE = 7;                // per second
const SIDEWAYS = 8;                 // CSS pixels
const TOUCH_HOLD = 1800;            // ms the lens stays after the finger has left

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);

if (hero && canvas && canvas.getContext && root.classList.contains('hero-wait') && !reduced.matches) {
  const empty = hero.querySelector('.hero__empty');
  const full = hero.querySelector('.hero__full');
  const ctx = canvas.getContext('2d');
  const shadow = new Image();
  let items = [];
  let strips = [];
  let view = null;                  // which part of the master the stills show, and the canvas scale
  let lost = !ctx;
  let inView = true;

  const surface = (width, height) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(width));
    c.height = Math.max(1, Math.ceil(height));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    return [c, g];
  };

  const measure = () => {
    const unit = MASTER_WIDTH / full.offsetParent.offsetWidth;       // master pixels per CSS pixel
    const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(full.offsetWidth * dpr);
    canvas.height = Math.round(full.offsetHeight * dpr);
    view = { x: full.offsetLeft * unit, y: full.offsetTop * unit, width: full.offsetWidth * unit, unit, dpr, scale: dpr / unit };
  };

  // master pixels to canvas pixels on any surface; (x, y) is the master point at its corner
  const place = (g, x, y) => g.setTransform(view.scale, 0, 0, view.scale, -x * view.scale, -y * view.scale);

  // a still at the canvas' size, so everything taken from it lands pixel on pixel
  const copy = (img) => {
    const [c, g] = surface(canvas.width, canvas.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return [c, g];
  };

  const fillWide = (g, path) => { g.fill(path); g.stroke(path); };
  const touching = ([x, y, w, h], [u, v, p, q]) => x < u + p + MARGIN && u < x + w + MARGIN && y < v + q + MARGIN && v < y + h + MARGIN;

  // every piece cut out of the stocked still along its outline, once; the margin leaves out what belongs to a piece that is still to come
  const cut = (stocked) => (item, _, all) => {
    const [x, y, w, h] = item.box;
    const left = Math.floor((x - view.x) * view.scale) - 3, top = Math.floor((y - view.y) * view.scale) - 3;
    const [sprite, g] = surface(w * view.scale + 8, h * view.scale + 8);
    g.setTransform(view.scale, 0, 0, view.scale, -view.x * view.scale - left, -view.y * view.scale - top);
    g.lineWidth = 2 * MARGIN;
    g.lineJoin = 'round';
    fillWide(g, item.path);
    g.globalCompositeOperation = 'destination-out';
    all.filter((other) => other.start > item.start && touching(item.box, other.box)).forEach((other) => fillWide(g, other.path));
    g.globalCompositeOperation = 'source-over';
    g.fill(item.path);
    g.globalCompositeOperation = 'source-in';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(stocked, -left, -top);
    return { ...item, sprite, left, top };
  };

  const schedule = (list) => {
    const count = {};
    return list.map((item) => {
      const key = item.group.replace(/\d+$/, '');
      const [first, step] = ARRIVAL[key];
      const nth = count[key] = (count[key] ?? -1) + 1;
      const start = first + nth * step;
      return { ...item, start, lineStart: LINE_LEAD + (start - ARRIVAL.left[0]) * LINE_PACE };
    });
  };

  const strokeItem = (g, item) => {
    g.strokeStyle = GOLD;
    g.lineWidth = LINE_WIDTH * view.unit;
    g.stroke(item.path);
    if (item.inner) g.stroke(item.inner);
  };

  const drawLines = (item, t) => {
    const drawn = easeInOut(clamp01((t - item.lineStart) / LINE_TIME));
    const alpha = 1 - clamp01((t - item.start - FADE_IN) / LINE_FADE);
    if (drawn <= 0 || alpha <= 0) return;
    place(ctx, view.x, view.y);
    ctx.globalAlpha = alpha;
    ctx.setLineDash([item.length * drawn + 1, item.length + 2]);
    strokeItem(ctx, item);
    ctx.setLineDash([]);
  };

  // where a piece is on its way: folded goods fall and give a little, hangers slide along the rail and swing, a mannequin is set down
  const drawGoods = (item, t) => {
    const s = t - item.start;
    if (s <= 0) return;
    const [x, y, w, h] = item.box;
    const fall = clamp01(s / FALL_TIME);
    const after = Math.max(0, s - FALL_TIME);
    let dx = 0, dy = 0, turn = 0, squash = 1;
    let px = x + w / 2, py = y + h;
    if (item.move === 'hang') {
      const side = item.group === 'railLeft' ? -1 : 1;
      py = y;
      dx = side * SLIDE * (1 - easeOut(clamp01(s / (FALL_TIME * 1.6))));
      const calm = 1 - clamp01(s / SETTLE_TIME);
      turn = side * .045 * calm * calm * Math.sin(s * 11);
    } else {
      dy = -FALL * (item.move === 'stand' ? .7 : 1) * (1 - fall * fall);
      if (item.move === 'drop') squash = 1 - .06 * Math.sin(Math.PI * clamp01(after / .16));
      else turn = .006 * (1 - clamp01(after / .6)) * Math.sin(after * 16);
    }
    const k = view.scale;
    ctx.globalAlpha = clamp01(s / FADE_IN);
    px = (px - view.x) * k;
    py = (py - view.y) * k;
    ctx.setTransform(1, 0, 0, 1, px + dx * k, py + dy * k);
    ctx.rotate(turn);
    ctx.scale(1, squash);
    ctx.drawImage(item.sprite, item.left - px, item.top - py);
  };

  const shadowStrips = () => STRIPS.map(([name, x0, x1]) => {
    const f = shadow.naturalWidth / MASTER_WIDTH;
    const left = x0 - STRIP_BLEND, right = x1 + STRIP_BLEND;
    const [layer, g] = surface((right - left) * f, shadow.naturalHeight);
    g.drawImage(shadow, -left * f, 0);
    const edge = 2 * STRIP_BLEND / (right - left);
    const blend = g.createLinearGradient(0, 0, layer.width, 0);
    [[0, 0], [edge, 1], [1 - edge, 1], [1, 0]].forEach(([at, a]) => blend.addColorStop(at, `rgb(0 0 0 / ${a})`));
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = blend;
    g.fillRect(0, 0, layer.width, layer.height);
    const group = items.filter((i) => (name === 'middle' ? i.move === 'drop' : i.group === name));
    return { layer, left, f, group };
  }).filter((s) => s.group.length);

  const drawShadows = (t, strength) => {
    place(ctx, view.x, view.y);
    strips.forEach(({ layer, left, f, group }) => {
      ctx.globalAlpha = strength * easeInOut(group.reduce((sum, i) => sum + clamp01((t - i.start) / (FALL_TIME * 2)), 0) / group.length);
      ctx.drawImage(layer, left, 0, layer.width / f, layer.height / f);
    });
  };

  const draw = (t, shade = 1) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawShadows(t, shade);
    for (let i = items.length - 1; i >= 0; i -= 1) drawGoods(items[i], t);   // front ones last
    items.forEach((item) => drawLines(item, t));
    ctx.globalAlpha = 1;
  };

  const clear = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  // the stocked still comes up under the finished goods while their drawn shadows go in the same measure, so the light stays even; then the canvas itself fades
  const handOver = (t) => {
    let from = 0;
    full.decoding = 'sync';
    full.style.transition = 'none';
    full.style.opacity = 0;
    root.classList.remove('hero-wait');
    const tick = (now) => {
      if (lost) { full.style.cssText = ''; return; }
      from ||= now;
      const k = clamp01((now - from) / HANDOVER);
      const fade = clamp01((now - from - HANDOVER) / CANVAS_FADE);
      full.style.opacity = k;
      canvas.style.opacity = 1 - fade;
      if (k < 1) draw(t, 1 - k);
      if (fade < 1) { requestAnimationFrame(tick); return; }
      clear();
      canvas.style.opacity = '';
      full.style.cssText = '';
      lens();
    };
    requestAnimationFrame(tick);
  };

  let resume = null;                // the scene's next picture, kept while the hero is out of view
  const play = () => {
    const end = Math.max(...items.map((i) => i.start)) + SETTLE_TIME;
    const width = full.offsetWidth;
    let t = 0, last = 0, done = false;
    // a new window size (not a phone's address bar) ends the scene: the pieces were cut for the old one
    const resized = () => { if (full.offsetWidth !== width) { finish(); clear(); root.classList.remove('hero-wait'); lens(); } };
    const finish = () => { done = true; removeEventListener('resize', resized); };
    const tick = (now) => {
      if (done || lost) return;
      if (!inView) { last = 0; resume = tick; return; }
      t += Math.min(MAX_STEP, last ? (now - last) / 1000 : 0);      // a slow frame or a hidden tab stretches the scene, it never skips
      last = now;
      draw(t);
      if (t >= end) { finish(); handOver(t); } else requestAnimationFrame(tick);
    };
    addEventListener('resize', resized);
    root.classList.add('hero-run');
    hero.classList.add('is-running');
    requestAnimationFrame(tick);
  };

  /* ---- the lens */
  let planned = [];                 // every piece, also those outside this crop: a turned phone shows them
  const lens = () => {
    const text = hero.querySelector('.hero__text');
    const now = { x: 0, y: 0, open: 0 };
    const goal = { x: 0, y: 0, open: 0 };
    let plan = null;                // empty wall plus lines, canvas size; built when first needed
    let frame = 0, last = 0, holdTimer = 0;

    const buildPlan = () => {
      measure();
      const [c, g] = copy(empty);
      place(g, view.x, view.y);
      planned.forEach((item) => strokeItem(g, item));
      return c;
    };

    const tick = (time) => {
      const dt = last ? Math.min(.05, (time - last) / 1000) : 1 / 60;
      const ease = 1 - Math.exp(-LENS_EASE * dt);
      last = time;
      for (const k of ['x', 'y', 'open']) now[k] += (goal[k] - now[k]) * ease;
      clear();
      if (!inView) { now.open = goal.open = 0; frame = last = 0; return; }   // out of sight it closes at once
      const resting = Math.abs(goal.open - now.open) < .004 && Math.hypot(goal.x - now.x, goal.y - now.y) < .2;
      if (lost || (resting && !goal.open)) { frame = 0; last = 0; return; }
      const r = Math.min(LENS_RADIUS, innerWidth * LENS_SHARE) * view.dpr * (.7 + .3 * now.open);
      const x = now.x * view.dpr, y = now.y * view.dpr;
      const left = Math.max(0, Math.floor(x - r)), top = Math.max(0, Math.floor(y - r));
      const w = Math.min(canvas.width, Math.ceil(x + r)) - left, h = Math.min(canvas.height, Math.ceil(y + r)) - top;
      if (w > 0 && h > 0) {
        const soft = ctx.createRadialGradient(x, y, 0, x, y, r);
        [[0, 1], [.62, 1], [.76, .8], [.88, .34], [1, 0]].forEach(([at, a]) => soft.addColorStop(at, `rgb(0 0 0 / ${a * now.open})`));
        ctx.fillStyle = soft;
        ctx.fillRect(left, top, w, h);
        ctx.globalCompositeOperation = 'source-in';
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, w, h);
        ctx.clip();
        ctx.drawImage(plan, left, top, w, h, left, top, w, h);
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
      }
      if (resting) { frame = 0; last = 0; } else frame = requestAnimationFrame(tick);
    };
    const wake = () => { if (!frame && !lost) frame = requestAnimationFrame(tick); };

    const aim = (e) => {
      if (reduced.matches || lost) return;
      plan ??= buildPlan();
      const box = canvas.getBoundingClientRect();
      goal.x = (e.clientX - box.left) * canvas.offsetWidth / box.width;
      goal.y = (e.clientY - box.top) * canvas.offsetHeight / box.height;
      const onText = e.target instanceof Element && (e.target.closest('a, button') || text.contains(e.target));
      if (goal.open === 0 && now.open < .02) { now.x = goal.x; now.y = goal.y; }
      goal.open = onText ? 0 : 1;
      wake();
    };
    const close = () => { goal.open = 0; wake(); };

    // a finger's first movement may still become a scroll: only a clearly sideways one opens the lens
    let down = null;
    const sideways = (e) => !down || e.pointerType === 'mouse' || (Math.abs(e.clientX - down.x) > SIDEWAYS && Math.abs(e.clientX - down.x) > Math.abs(e.clientY - down.y));
    hero.addEventListener('pointerdown', (e) => { down = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; });
    hero.addEventListener('pointermove', (e) => {
      if (!goal.open && !sideways(e)) return;
      clearTimeout(holdTimer);
      aim(e);
    });
    hero.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') close(); });
    // a finger: a tap or a sideways drag opens the lens and it stays a moment; when the browser takes the touch for scrolling it closes
    hero.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') { clearTimeout(holdTimer); aim(e); holdTimer = setTimeout(close, TOUCH_HOLD); } });
    hero.addEventListener('pointercancel', close);
    let width = full.offsetWidth;
    addEventListener('resize', () => {
      if (full.offsetWidth === width) return;
      width = full.offsetWidth;
      plan = null;
      now.open = goal.open = 0;
      cancelAnimationFrame(frame);
      frame = last = 0;
      clear();
    });
  };

  canvas.addEventListener('contextlost', () => { lost = true; canvas.hidden = true; root.classList.remove('hero-wait'); });
  new IntersectionObserver((entries) => {
    inView = entries.at(-1).isIntersecting;
    if (inView && resume) { requestAnimationFrame(resume); resume = null; }
  }).observe(hero);

  const visible = () => new Promise((resolve) => {
    if (!document.hidden) { resolve(); return; }
    document.addEventListener('visibilitychange', () => resolve(), { once: true });
  });
  const loaded = new Promise((resolve) => { if (document.readyState === 'complete') resolve(); else addEventListener('load', resolve, { once: true }); });
  shadow.src = new URL('img/hero-shadow.webp', import.meta.url).href;

  Promise.all([
    fetch(new URL('img/hero-items.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    empty.decode(), full.decode(), shadow.decode(), loaded,
  ])
    .then(([list]) => visible().then(() => list))
    .then((list) => {
      if (lost) throw new Error('no canvas');
      measure();
      const shown = (i) => i.box[0] < view.x + view.width && i.box[0] + i.box[2] > view.x;
      items = schedule(list.map((i) => ({ ...i, path: new Path2D(i.edge), inner: i.lines && new Path2D(i.lines) })));
      planned = items;
      if (!root.classList.contains('hero-wait')) { lens(); return; }   // too late for the scene: the stocked wall already shows
      items = items.filter(shown).map(cut(copy(full)[0]));
      strips = shadowStrips();
      play();
    })
    .catch((error) => { console.warn('hero: the stocked wall stays still', error); root.classList.remove('hero-wait'); });
}
