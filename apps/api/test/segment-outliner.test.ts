import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { createOutliner } from "../src/segment/outlines.ts";
import {
  deferred,
  dummyModelDir,
  fakeSessions,
  type FakeSessionOptions,
} from "./support/fake-sessions.ts";
import { plainPng } from "./support/images.ts";

const FULL = { x: 0, y: 0, width: 1, height: 1 };
/** Long enough for the embedding of a tiny photo on a loaded machine, short enough not to slow the run. */
const BUDGET_MS = 250;
const BOX = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };

/** An outliner over fake sessions; `fake` records what the encoder and decoder were fed. */
function build(options: FakeSessionOptions = {}, budgetMs?: number) {
  const fake = fakeSessions(options);
  const outliner = createOutliner(dummyModelDir(), {
    load: () => Promise.resolve(fake.sessions),
    ...(budgetMs === undefined ? {} : { budgetMs }),
  });
  if (outliner === undefined) throw new Error("expected an outliner");
  return { outliner, fake };
}

/** R grows with x and G with y over the whole photo, so a crop is recognisable by its pixels. */
async function rampPhoto(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data[(y * width + x) * 3] = Math.floor((x / width) * 255);
      data[(y * width + x) * 3 + 1] = Math.floor((y / height) * 255);
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

describe("createOutliner, the coordinate mapping", () => {
  it("crops the region, keeps width and height apart, and scales an off-centre box into the encoder's space", async () => {
    const { outliner, fake } = build();
    // 800 x 400 photo; the region is the 400 x 240 crop at (200, 80).
    const photo = await rampPhoto(800, 400);
    const region = { x: 0.25, y: 0.2, width: 0.5, height: 0.6 };
    const box = { x: 0.1, y: 0.5, width: 0.3, height: 0.2 };

    const [outline] = await outliner(photo, region)([box]);

    const input = fake.encoderFeeds[0]?.["input_image"];
    // Longer side 1024, the other side in proportion (240 * 1024 / 400 = 614).
    expect(input?.dims).toEqual([614, 1024, 3]);
    const pixel = (x: number, y: number): number[] =>
      Array.from(
        input?.data.subarray((y * 1024 + x) * 3, (y * 1024 + x) * 3 + 2) ?? [],
      );
    // The crop starts at photo (200, 80) and ends at (599, 319).
    expect(pixel(0, 0)[0]).toBeCloseTo((200 / 800) * 255, -1);
    expect(pixel(0, 0)[1]).toBeCloseTo((80 / 400) * 255, -1);
    expect(pixel(1023, 613)[0]).toBeCloseTo((600 / 800) * 255, -1);
    expect(pixel(1023, 613)[1]).toBeCloseTo((320 / 400) * 255, -1);

    const feeds = fake.decoderFeeds[0];
    const corners = Array.from(feeds?.["point_coords"]?.data ?? []);
    expect(corners).toHaveLength(4);
    [0.1 * 1024, 0.5 * 614, 0.4 * 1024, 0.7 * 614].forEach((want, index) => {
      expect(corners[index]).toBeCloseTo(want, 2);
    });
    expect(feeds?.["point_coords"]?.dims).toEqual([1, 2, 2]);
    expect(Array.from(feeds?.["point_labels"]?.data ?? [])).toEqual([2, 3]);
    // The wanted mask: longer side 512, as [height, width].
    expect(Array.from(feeds?.["orig_im_size"]?.data ?? [])).toEqual([307, 512]);

    // The fake's best mask is the middle half of the mask: its ring is in fractions of the frame.
    const xs = (outline ?? []).flat().map(([x]) => x);
    const ys = (outline ?? []).flat().map(([, y]) => y);
    expect(Math.min(...xs)).toBeCloseTo(0.25, 1);
    expect(Math.max(...xs)).toBeCloseTo(0.75, 1);
    expect(Math.min(...ys)).toBeCloseTo(0.25, 1);
    expect(Math.max(...ys)).toBeCloseTo(0.75, 1);
  });

  it("decodes every box, in order, against the one embedding", async () => {
    const { outliner, fake } = build();
    const photo = await plainPng(300, 200, [10, 20, 30]);
    const boxes = [
      { x: 0.1, y: 0.1, width: 0.2, height: 0.3 },
      { x: 0.5, y: 0.4, width: 0.4, height: 0.5 },
    ];
    const outlines = await outliner(photo, FULL)(boxes);
    expect(outlines).toHaveLength(2);
    expect(fake.encoderFeeds).toHaveLength(1);
    expect(fake.decoderFeeds).toHaveLength(2);
    expect(fake.decoderFeeds[1]?.["point_coords"]?.data[0]).toBeCloseTo(
      0.5 * 1024,
      2,
    );
  });
});

describe("createOutliner, when things go wrong", () => {
  it("gives no outline for a request aborted before its boxes exist, and the next request works", async () => {
    const { outliner, fake } = build();
    const photo = await plainPng(200, 100, [0, 0, 0]);
    const request = new AbortController();
    const outline = outliner(photo, FULL, request.signal);
    request.abort();
    expect(await outline([BOX])).toEqual([undefined]);
    expect(fake.encoderFeeds).toHaveLength(0);

    const [next] = await outliner(photo, FULL)([BOX]);
    expect(next).toBeDefined();
  });

  it("gives no outline when the budget runs out, holds the queue until the run ends, then works again", async () => {
    const gate = deferred();
    const { outliner, fake } = build(
      { decoderGate: () => gate.promise },
      BUDGET_MS,
    );
    const photo = await plainPng(200, 100, [0, 0, 0]);

    expect(await outliner(photo, FULL)([BOX])).toEqual([undefined]);
    expect(fake.decoderFeeds).toHaveLength(1);

    let settled = false;
    const following = outliner(
      photo,
      FULL,
    )([BOX]).then((result) => {
      settled = true;
      return result;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // The native run is still going: nothing else may start on top of it.
    expect(fake.encoderFeeds).toHaveLength(1);
    expect(settled).toBe(false);

    gate.resolve();
    // The second request has its own budget, which the first run's
    // release may or may not leave enough of; it must settle either way.
    const result = await following;
    expect(result).toHaveLength(1);
    expect(settled).toBe(true);

    const [after] = await outliner(photo, FULL)([BOX]);
    expect(after).toBeDefined();
  });

  it("refuses an embedding step beyond the waiting cap, without outlines and without a stuck queue", async () => {
    const gates = Array.from({ length: 4 }, () => deferred());
    let started = 0;
    const { outliner, fake } = build({
      encoderGate: () => (gates[started++] ?? deferred()).promise,
    });
    const photo = await plainPng(200, 100, [0, 0, 0]);
    // Three steps are running or waiting: the fourth would wait behind more than two.
    const accepted = [1, 2, 3].map(() => outliner(photo, FULL));
    const refused = outliner(photo, FULL);
    expect(await refused([BOX])).toEqual([undefined]);

    const answers = accepted.map((outline) => outline([BOX]));
    gates.forEach((gate) => {
      gate.resolve();
    });
    for (const answer of answers) {
      expect((await answer)[0]).toBeDefined();
    }
    expect(fake.encoderFeeds).toHaveLength(3);
    const [after] = await outliner(photo, FULL)([BOX]);
    expect(after).toBeDefined();
  });

  it("still decodes a request whose embedding was paid for when the queue has filled up behind it", async () => {
    const gates = Array.from({ length: 4 }, () => deferred());
    let started = 0;
    const { outliner, fake } = build({
      encoderGate: () => (gates[started++] ?? deferred()).promise,
    });
    const photo = await plainPng(200, 100, [0, 0, 0]);
    const first = outliner(photo, FULL);
    outliner(photo, FULL);
    outliner(photo, FULL);
    gates[0]?.resolve();
    await vi.waitFor(() => {
      expect(fake.encoderFeeds).toHaveLength(2);
    });
    // The first embedding is done and two steps wait: a new request fits, and
    // the first request's decode step now meets a full queue.
    outliner(photo, FULL);
    const answer = first([BOX]);
    gates.forEach((gate) => {
      gate.resolve();
    });
    expect((await answer)[0]).toBeDefined();
  });

  it("gives no outline when the embedding fails, and the next request works", async () => {
    let failures = 1;
    const { outliner } = build({
      encoderFails: () =>
        failures-- > 0 ? new Error("encoder broke") : undefined,
    });
    const photo = await plainPng(200, 100, [0, 0, 0]);
    expect(await outliner(photo, FULL)([BOX, BOX])).toEqual([
      undefined,
      undefined,
    ]);
    const [next] = await outliner(photo, FULL)([BOX]);
    expect(next).toBeDefined();
  });

  it("gives an empty answer for no boxes", async () => {
    const { outliner, fake } = build();
    const photo = await plainPng(200, 100, [0, 0, 0]);
    expect(await outliner(photo, FULL)([])).toEqual([]);
    expect(fake.decoderFeeds).toHaveLength(0);
  });
});
