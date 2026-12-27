#!/usr/bin/env node
/**
 * Screenshots of the store scene: every camera view of every store format in
 * every light mood, written as PNGs.
 *
 * It drives an already running headless Chromium over the DevTools protocol
 * (Node's built-in WebSocket and fetch, no dependency) and clicks the app's own
 * buttons by their labels. Start the two processes yourself:
 *
 *   pnpm --filter @vm-planner/web exec vite --port 5183 --strictPort
 *   chromium --headless=new --remote-debugging-port=9343 \
 *     --remote-allow-origins='*' --user-data-dir=/tmp/vm-planner-b-chrome \
 *     --use-angle=swiftshader --enable-unsafe-swiftshader about:blank
 *
 *   node apps/web/scripts/shots.js --sub baseline
 *   node apps/web/scripts/shots.js --sub b2 --formats Flagship --moods Daylight
 *
 * Options (all optional; filters are comma-separated button labels):
 *   --url      app address              (default http://127.0.0.1:5183/)
 *   --cdp      DevTools address         (default http://127.0.0.1:9343)
 *   --out      output directory         (default /tmp/vm-planner-b-shots)
 *   --sub      sub-folder of --out      (default none)
 *   --formats  e.g. "Flagship,Store"    (default all three)
 *   --moods    e.g. "Daylight"          (default all three)
 *   --views    e.g. "Overview,Centre"   (default Overview and every zone)
 *   --width / --height  viewport in CSS pixels (default 1440 x 900)
 *   --crop     "canvas" (default) or "page"
 *   --settle   ms to wait after a camera move (default 2200)
 *   --dolly    mouse-wheel notches to dolly in after each view, for close-ups
 *              of one zone (default 0)
 *   --drag     mouse drags after the dolly, "left:dx,dy;right:dx,dy" in CSS
 *              pixels: left orbits, right pans (default none)
 *
 * A file is named `<format>__<view>__<mood>.png`. The console messages of the
 * page are summarised at the end.
 */
/* global Buffer, console, fetch, process, setTimeout, WebSocket */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

const FORMAT_LABELS = ["Flagship", "Shop-in-Shop", "Store"];
const MOOD_LABELS = ["Boutique warm", "Daylight", "Evening"];
const MOOD_SETTLE_MS = 900;
const CANVAS_TIMEOUT_MS = 60_000;
const BLANK_PNG_BYTES = 15_000;
const WHEEL_NOTCH = 100;
const WHEEL_GAP_MS = 60;
const DRAG_STEPS = 12;

const { values: options } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:5183/" },
    cdp: { type: "string", default: "http://127.0.0.1:9343" },
    out: { type: "string", default: "/tmp/vm-planner-b-shots" },
    sub: { type: "string", default: "" },
    formats: { type: "string", default: "" },
    moods: { type: "string", default: "" },
    views: { type: "string", default: "" },
    width: { type: "string", default: "1440" },
    height: { type: "string", default: "900" },
    crop: { type: "string", default: "canvas" },
    settle: { type: "string", default: "2200" },
    dolly: { type: "string", default: "0" },
    drag: { type: "string", default: "" },
  },
});

const list = (text, all) =>
  text === "" ? all : text.split(",").map((part) => part.trim());
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const slug = (label) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A minimal DevTools protocol client over one page's WebSocket. */
async function connect(cdpAddress) {
  const response = await fetch(`${cdpAddress}/json/new?about:blank`, {
    method: "PUT",
  });
  const target = await response.json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const listeners = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id !== undefined) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry?.reject(new Error(message.error.message));
      else entry?.resolve(message.result);
    } else {
      for (const listener of listeners) listener(message);
    }
  });
  return {
    targetId: target.id,
    send: (method, params = {}) =>
      new Promise((resolve, reject) => {
        nextId += 1;
        pending.set(nextId, { resolve, reject });
        socket.send(JSON.stringify({ id: nextId, method, params }));
      }),
    onEvent: (listener) => listeners.push(listener),
    close: () => socket.close(),
  };
}

async function main() {
  const outDir = join(options.out, options.sub);
  await mkdir(outDir, { recursive: true });
  const page = await connect(options.cdp);
  const consoleSeen = new Map();
  const note = (kind, text) => {
    const key = `${kind}: ${text}`;
    consoleSeen.set(key, (consoleSeen.get(key) ?? 0) + 1);
  };
  page.onEvent((message) => {
    if (message.method === "Runtime.consoleAPICalled") {
      const { type, args } = message.params;
      if (type === "error" || type === "warning") {
        note(
          type,
          args
            .map((arg) => arg.value ?? arg.description ?? "")
            .join(" ")
            .slice(0, 300),
        );
      }
    } else if (message.method === "Runtime.exceptionThrown") {
      const { text, exception } = message.params.exceptionDetails;
      note(
        "exception",
        `${text} ${exception?.description ?? ""}`.trim().slice(0, 300),
      );
    } else if (message.method === "Log.entryAdded") {
      const { level, text, url } = message.params.entry;
      if (level === "error" || level === "warning")
        note(level, `${text} ${url ?? ""}`.trim());
    }
  });

  const evaluate = async (expression) => {
    const result = await page.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  /** Clicks the button with this exact label inside the group with this aria-label. */
  const clickButton = async (group, label) => {
    const found = await evaluate(`(() => {
      const root = document.querySelector('[aria-label=${JSON.stringify(group)}]');
      const button = [...(root?.querySelectorAll('button') ?? [])]
        .find((b) => b.textContent.trim() === ${JSON.stringify(label)});
      button?.click();
      return Boolean(button);
    })()`);
    if (!found) throw new Error(`No button "${label}" in group "${group}"`);
  };
  const buttonLabels = (group) =>
    evaluate(`[...document.querySelectorAll('[aria-label=${JSON.stringify(group)}] button')]
      .map((b) => b.textContent.trim())`);

  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: Number(options.width),
    height: Number(options.height),
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.send("Page.navigate", { url: options.url });

  const deadline = Date.now() + CANVAS_TIMEOUT_MS;
  while (!(await evaluate("Boolean(document.querySelector('canvas'))"))) {
    if (Date.now() > deadline) throw new Error("The canvas never appeared.");
    await sleep(500);
  }
  await sleep(Number(options.settle) + 3000); // models, HDRI, first frames

  const shoot = async (name) => {
    const params = { format: "png" };
    if (options.crop === "canvas") {
      const box = await evaluate(`(() => {
        const r = document.querySelector('canvas').getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      })()`);
      params.clip = { ...box, scale: 1 };
    }
    const { data } = await page.send("Page.captureScreenshot", params);
    const bytes = Buffer.from(data, "base64");
    await writeFile(join(outDir, name), bytes);
    const blank =
      bytes.length < BLANK_PNG_BYTES ? "  (SMALL: probably blank)" : "";
    console.log(`${name}  ${String(bytes.length)} bytes${blank}`);
  };

  /** Wheel notches over the canvas centre, which dolly the camera towards its target. */
  const dollyIn = async (notches) => {
    const box = await evaluate(`(() => {
      const r = document.querySelector('canvas').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    for (let i = 0; i < notches; i += 1) {
      await page.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        ...box,
        deltaX: 0,
        deltaY: -WHEEL_NOTCH,
      });
      await sleep(WHEEL_GAP_MS);
    }
  };

  /** One drag from the canvas centre; "left" orbits and "right" pans. */
  const dragBy = async (button, dx, dy) => {
    const box = await evaluate(`(() => {
      const r = document.querySelector('canvas').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    const buttons = button === "right" ? 2 : 1;
    const mouse = (type, x, y) =>
      page.send("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button,
        buttons: type === "mouseReleased" ? 0 : buttons,
        clickCount: 1,
      });
    await mouse("mousePressed", box.x, box.y);
    for (let step = 1; step <= DRAG_STEPS; step += 1) {
      await mouse(
        "mouseMoved",
        box.x + (dx * step) / DRAG_STEPS,
        box.y + (dy * step) / DRAG_STEPS,
      );
      await sleep(WHEEL_GAP_MS);
    }
    await mouse("mouseReleased", box.x + dx, box.y + dy);
  };

  let written = 0;
  for (const format of list(options.formats, FORMAT_LABELS)) {
    await clickButton("Store format", format);
    await sleep(Number(options.settle));
    const available = await buttonLabels("Camera");
    for (const view of list(options.views, available)) {
      if (!available.includes(view)) {
        console.log(`skip ${format} / ${view}: not a view of this format`);
        continue;
      }
      await clickButton("Camera", view);
      await sleep(Number(options.settle));
      if (Number(options.dolly) > 0) {
        await dollyIn(Number(options.dolly));
        await sleep(Number(options.settle));
      }
      for (const step of options.drag === "" ? [] : options.drag.split(";")) {
        const [button, delta] = step.trim().split(":");
        const [dx, dy] = delta.split(",").map(Number);
        await dragBy(button, dx, dy);
        await sleep(Number(options.settle));
      }
      for (const mood of list(options.moods, MOOD_LABELS)) {
        await clickButton("Light mood", mood);
        await sleep(MOOD_SETTLE_MS);
        await shoot(`${slug(format)}__${slug(view)}__${slug(mood)}.png`);
        written += 1;
      }
    }
  }

  console.log(`\n${String(written)} shots in ${outDir}`);
  if (consoleSeen.size === 0) console.log("Console: no warnings or errors.");
  for (const [message, count] of consoleSeen)
    console.log(`Console x${String(count)}  ${message}`);
  await fetch(`${options.cdp}/json/close/${page.targetId}`).catch(
    () => undefined,
  );
  page.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
