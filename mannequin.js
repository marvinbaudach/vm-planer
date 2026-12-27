// The shop-window mannequin beside the project text. Its head follows the pointer with some weight; left alone it slowly nods off,
// and a click turns it once round on its stand: the head stays with the visitor
// as long as it can and comes round first, as a dancer does it.
// All pictures are rendered in advance (tools/mannequin). Neighbouring heads are moved over each other and blended, so the movement has no steps.
// Without this script, with reduced motion or in data saving mode the still picture stands there and the button stays disabled.
const figure = document.querySelector('[data-mannequin]');
const canvas = figure?.querySelector('canvas');
const ctx = canvas?.getContext('2d');
if (ctx) {
  // measures of the pictures, printed by tools/mannequin/pack.py
  const CELL = [210, 269];                 // width, height of a head's cell
  const BOXES = '238,54,208,221 238,53,201,223 238,53,194,224 239,53,186,224 240,53,178,225 241,53,172,225 240,53,168,225 236,53,168,226 232,53,168,225 228,53,171,225 222,53,178,225 216,53,185,224 208,53,194,223 201,53,201,223 194,53,208,221 229,47,203,234 229,47,198,235 231,46,190,236 233,46,183,237 235,46,176,237 238,46,171,238 238,46,169,238 236,46,169,238 233,46,169,238 231,46,171,238 229,46,176,238 224,46,183,237 219,46,190,237 213,47,197,235 208,47,203,234 220,43,198,245 221,42,193,246 223,42,187,247 226,42,181,247 230,42,175,247 233,42,172,247 236,41,169,249 235,41,170,248 235,41,169,249 235,41,171,248 235,42,175,247 233,42,181,247 230,42,187,247 226,42,193,246 223,43,197,245 206,41,197,254 209,41,192,254 212,40,187,255 217,40,181,255 223,40,177,256 229,40,173,255 233,39,171,256 235,39,170,257 236,39,171,257 238,40,173,256 240,40,177,256 242,40,181,255 241,40,187,255 239,41,192,254 237,41,197,254 194,42,195,261 197,42,191,261 203,42,186,261 210,41,181,262 217,41,178,261 225,41,174,262 231,41,171,262 235,41,170,261 238,41,171,261 241,41,174,262 245,41,177,262 249,41,182,262 251,41,186,262 252,42,190,261 251,42,195,261 238,40,170,254 241,40,170,258 243,41,171,262 245,44,172,265 247,49,173,267 249,55,173,266'.split(' ').map((box) => box.split(',').map(Number));   // x, y, width, height of every head on the canvas
  const NECK = [200, 150, 240, 265];   // the same for all necks
  const FADE = [330, 415];             // between these rows the neck gives way to the still body
  const TURN = [384, 720];             // width, height of a picture of the turn
  const [ACROSS, DOWN, SINKS, NECKS, TURNS] = [15, 5, 6, [5, 3, 3], 40];   // directions across, up and down, steps of falling asleep
  const PACE = [[0, 0], [.20, 7], [.66, 31], [1, 39]];   // time and picture of the turn
  const TURN_MS = 2150;
  const NEAR = 420;                    // px: how far in front of the screen the thing it looks at seems to be
  const TIRED = 7500;                  // ms without a sign of life until it nods off
  const PULL = 62;                     // a weight on a spring: starts softly, swings a touch too far
  const DRAG = 10.5;

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (n, low, high) => Math.min(Math.max(n, low), high);
  const now = () => performance.now();

  let pictures = null;
  let body = null;                     // the still picture without head and neck
  const layer = () => Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d');
  const mix = layer();                 // the head is blended here, then laid over the neck
  let near = false;
  let raf = 0;
  let last = 0;
  let moved = 0;                       // time of the last sign of life
  let target = null;                   // the point on the screen it looks at
  let glance = { yaw: 0, pitch: 0, until: 0 };   // where it looks by itself while there is none
  let head = { yaw: 0, pitch: 0, sag: 0 };
  let speed = { yaw: 0, pitch: 0, sag: 0 };
  let turn = null;                     // the turn on the stand; from is null while the head still comes to the middle

  const put = (to, weight, picture, ...where) => {
    if (weight < .004) return;
    to.globalAlpha = weight;
    to.drawImage(picture, ...where);
  };
  const clear = (to) => {
    to.clearRect(0, 0, canvas.width, canvas.height);
    to.globalCompositeOperation = 'lighter';     // weights that add up to 1 give the exact mean, also at the edges
  };
  // The pictures around a direction, as [number, weight]; the steps of falling asleep follow after the directions, the first one starts from the middle.
  const around = (across, down, sinks) => {
    if (head.sag > .012) {
      const step = head.sag * sinks;
      const low = Math.min(Math.floor(step), sinks - 1);
      return [[low ? across * down + low - 1 : (across * down - 1) / 2, 1 - step + low], [across * down + low, step - low]];
    }
    const [column, row] = [(head.yaw + 1) / 2 * (across - 1), (1 - head.pitch) / 2 * (down - 1)];
    const [c, r] = [Math.min(Math.floor(column), across - 2), Math.min(Math.floor(row), down - 2)];
    const [u, v, n] = [column - c, row - r, r * across + c];
    return [[n, (1 - u) * (1 - v)], [n + 1, u * (1 - v)], [n + across, (1 - u) * v], [n + across + 1, u * v]];
  };
  const paintHead = () => {
    const close = around(ACROSS, DOWN, SINKS);
    const box = [0, 1, 2, 3].map((k) => close.reduce((sum, [n, weight]) => sum + BOXES[n][k] * weight, 0));   // where the head is between the pictures
    clear(mix);
    close.forEach(([n, weight]) => put(mix, weight, pictures.heads, n % ACROSS * CELL[0], Math.floor(n / ACROSS) * CELL[1], BOXES[n][2], BOXES[n][3], ...box));
  };
  const paint = (time) => {
    clear(ctx);
    const at = turn?.from ? (time - turn.from) / TURN_MS : 0;
    const share = turn?.from ? clamp(Math.min(at / .04, (1 - at) / .06), 0, 1) : 0;    // the turn is softer than the still picture: it fades in and out
    if (share < 1) {
      put(ctx, 1, body, 0, 0);
      const [x, y, w, h] = NECK;
      around(...NECKS).forEach(([n, weight]) => put(ctx, weight, pictures.necks, n % NECKS[0] * w, Math.floor(n / NECKS[0]) * h, w, h, x, y, w, h));
      paintHead();
      ctx.globalCompositeOperation = 'source-over';
      put(ctx, 1, mix.canvas, 0, 0);
    }
    if (share > 0) {
      const i = PACE.findIndex(([t]) => t > at);
      const [[t0, p0], [t1, p1]] = [PACE[i - 1], PACE[i]];
      const picture = p0 + (p1 - p0) * (at - t0) / (t1 - t0);
      const [w, h] = TURN;
      clear(mix);
      [[Math.floor(picture), 1 - picture % 1], [Math.min(Math.floor(picture) + 1, TURNS - 1), picture % 1]]
        .forEach(([n, weight]) => put(mix, weight, pictures.turn, n % 10 * w, Math.floor(n / 10) * h, w, h, 0, 0, canvas.width, canvas.height));
      // the figure on the canvas gives way by the same share: the mean of both, no hole and no double edge
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = share;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'lighter';
      put(ctx, share, mix.canvas, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  const direction = (time) => {
    if (target) {
      const box = figure.getBoundingClientRect();
      const [dx, dy] = [target.x - box.left - box.width / 2, box.top + box.height * .13 - target.y];
      return { yaw: clamp(1.15 * dx / Math.hypot(dx, NEAR), -1, 1), pitch: clamp(1.15 * dy / Math.hypot(dy, NEAR), -1, 1) };
    }
    if (time > glance.until) glance = { yaw: Math.random() * 1.7 - .85, pitch: Math.random() * 1.2 - .8, until: time + 1300 + Math.random() * 2400 };
    return glance;
  };
  // Where the head wants to go. Nodding off: it sinks, catches itself once, then sinks for good.
  const wish = (time) => {
    const idle = time - moved - TIRED;
    if (turn) return { yaw: 0, pitch: 0, sag: 0 };
    if (idle <= 0 && head.sag > .012) return { yaw: 0, pitch: 0, sag: 0 };   // first it wakes up
    if (idle > 0) {
      const centred = Math.abs(head.yaw) < .02 && Math.abs(head.pitch) < .02;
      return { yaw: 0, pitch: 0, sag: !centred ? 0 : idle < 1900 ? .5 * clamp((idle - 500) / 1200, 0, 1) : idle < 2700 ? .1 : clamp(.1 + (idle - 2700) / 2600, 0, 1) };
    }
    return { ...direction(time), sag: 0 };
  };

  const tick = (time) => {
    raf = 0;
    if (!near || !pictures || still.matches) { last = 0; return; }
    const elapsed = last ? Math.min(time - last, 64) : 16;
    last = time;
    const goal = wish(time);
    const sleepy = time - moved > TIRED;
    const [pull, drag] = turn ? [PULL * 4, DRAG * 3] : sleepy ? [PULL / 3, DRAG * .8] : [PULL, DRAG];
    const dt = elapsed / 4000;
    for (let i = 0; i < 4; i++) {
      for (const k of ['yaw', 'pitch', 'sag']) {
        const v = speed[k] + ((goal[k] - head[k]) * pull - speed[k] * drag) * dt;
        const to = head[k] + v * dt;
        const kept = clamp(to, k === 'sag' ? 0 : -1, 1);
        speed = { ...speed, [k]: kept === to ? v : 0 };
        head = { ...head, [k]: kept };
      }
    }
    if (turn && !turn.from && Math.abs(head.yaw) + Math.abs(head.pitch) + head.sag < .03) turn = { from: time };
    if (turn?.from && time - turn.from >= TURN_MS) { turn = null; moved = time; }
    paint(time);
    // the body gives way a little to the weight of the head; the foot stays where it is
    canvas.style.transform = `skewX(${(-head.yaw * .5 - speed.yaw * .16).toFixed(3)}deg)`;
    figure.classList.add('is-live');
    if (head.sag > .999 && Math.abs(speed.sag) < .001) last = 0; else wake();     // asleep: only the breath goes on (mannequin.css)
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  // a sign of life, with the point it came from if there is one
  const stir = (point) => {
    if (point) target = point;
    if (!near || !pictures) return;
    moved = now();
    wake();
  };
  const at = (event) => ({ x: event.clientX, y: event.clientY });

  const load = async () => {
    const source = (name) => new URL(`${name}.avif`, figure.querySelector('img').src).href;
    const [rest, heads, necks, turning] = await Promise.all(['still', 'heads', 'necks', 'turn'].map(async (name) => {
      const img = new Image();
      img.src = source(name);
      await img.decode();
      return img;
    }));
    const cut = layer();
    cut.drawImage(rest, 0, 0);
    const fade = cut.createLinearGradient(0, FADE[0], 0, FADE[1]);
    fade.addColorStop(0, '#000'); fade.addColorStop(1, 'transparent');
    cut.globalCompositeOperation = 'destination-out';
    cut.fillStyle = fade;
    cut.fillRect(NECK[0], 0, NECK[2], FADE[1]);
    body = cut.canvas;
    pictures = { heads, necks, turn: turning };
    put(mix, 1, turning, 0, 0, 1, 1, 0, 0, 1, 1);     // hands the big picture to the graphics now, so the first turn does not stall
    start();
  };

  let coming = false;                  // less than about a screen away: time to load
  let asked = false;
  const start = () => {
    const live = !still.matches && !navigator.connection?.saveData;
    if (live && coming && !asked) { asked = true; load().catch(() => {}); }   // without its pictures it stays the still figure
    figure.disabled = !live || !pictures;
    if (!live) { figure.classList.remove('is-live'); return; }
    figure.classList.toggle('is-near', near);
    if (near) stir();
  };
  new IntersectionObserver((entries) => { coming = entries.at(-1).isIntersecting; start(); }, { rootMargin: '800px 0px' }).observe(figure);
  new IntersectionObserver((entries) => { near = entries.at(-1).isIntersecting; start(); }).observe(figure);
  still.addEventListener('change', start);

  addEventListener('pointermove', (event) => stir(at(event)), { passive: true });
  addEventListener('pointerdown', (event) => stir(at(event)), { passive: true });
  // a finger that has left the screen points nowhere: it looks there a moment longer, then around by itself
  ['pointerup', 'pointercancel'].forEach((type) => addEventListener(type, (event) => {
    if (event.pointerType === 'mouse' || !target) return;
    glance = { ...direction(now()), until: now() + 1500 };
    target = null;
  }));
  addEventListener('scroll', () => stir(), { passive: true });
  figure.addEventListener('click', () => {
    if (!pictures || still.matches || turn) return;
    turn = { from: null };
    stir();
  });
}
