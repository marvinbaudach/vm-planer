import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDepthEstimator } from "../src/depth/estimator.ts";
import {
  dummyDepthDir,
  fakeDepthSession,
  type FakeDepthOptions,
} from "./support/fake-depth.ts";
import { deferred } from "./support/fake-sessions.ts";
import { plainPng } from "./support/images.ts";

const FULL = { x: 0, y: 0, width: 1, height: 1 };
/** The fake session's near block is in the right half, in the middle of the height. */
const LEFT = { x: 0.05, y: 0.3, width: 0.3, height: 0.4 };
const RIGHT = { x: 0.65, y: 0.3, width: 0.3, height: 0.4 };

function build(options: FakeDepthOptions = {}, budgetMs?: number) {
  const fake = fakeDepthSession(options);
  const estimator = createDepthEstimator(dummyDepthDir(), {
    load: () => Promise.resolve(fake.loaded),
    ...(budgetMs === undefined ? {} : { budgetMs }),
  });
  if (estimator === undefined) throw new Error("expected an estimator");
  return { estimator, fake };
}

const photo = () => plainPng(200, 100, [90, 90, 90]);

describe("createDepthEstimator", () => {
  it("is undefined when the model file is missing", () => {
    expect(
      createDepthEstimator(mkdtempSync(join(tmpdir(), "no-depth-"))),
    ).toBeUndefined();
  });

  it("measures the boxes in order: the near block is front, the far side wall", async () => {
    const { estimator, fake } = build();
    const depths = await estimator(await photo(), FULL)([LEFT, RIGHT]);
    expect(depths).toEqual(["wall", "front"]);
    expect(fake.feeds).toHaveLength(1);
    expect(fake.feeds[0]?.["pixel_values"]?.dims).toEqual([1, 3, 518, 1036]);
  });

  it("reads the boxes as fractions of the region and the wall over the region's height", async () => {
    // The near block fills rows 30..70 % of the right half. As the region it
    // is all near, so a box over all of it is not nearer than its own wall; as
    // a box inside the full photo it stands out from the far rows around it.
    const region = { x: 0.5, y: 0.3, width: 0.5, height: 0.4 };
    const { estimator } = build();
    const image = await photo();
    expect(
      await estimator(image, region)([{ x: 0, y: 0, width: 1, height: 1 }]),
    ).toEqual(["wall"]);
    expect(
      await estimator(
        image,
        FULL,
      )([{ x: 0.5, y: 0.3, width: 0.5, height: 0.4 }]),
    ).toEqual(["front"]);
  });

  it("answers nothing for no boxes, without waiting for the model", async () => {
    const gate = deferred();
    const { estimator } = build({ gate: () => gate.promise });
    expect(await estimator(await photo(), FULL)([])).toEqual([]);
    gate.resolve();
  });

  it("loads the session once for many calls", async () => {
    const fake = fakeDepthSession();
    let loads = 0;
    const estimator = createDepthEstimator(dummyDepthDir(), {
      load: () => {
        loads += 1;
        return Promise.resolve(fake.loaded);
      },
    });
    if (estimator === undefined) throw new Error("expected an estimator");
    const image = await photo();
    await estimator(image, FULL)([RIGHT]);
    await estimator(image, FULL)([RIGHT]);
    await estimator(image, FULL)([LEFT]);
    expect(loads).toBe(1);
    expect(fake.feeds).toHaveLength(3);
  });

  it("reports a failed load once per attempt, answers no depth, and tries again next time", async () => {
    const fake = fakeDepthSession();
    const errors: unknown[] = [];
    let attempts = 0;
    const estimator = createDepthEstimator(dummyDepthDir(), {
      load: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error("the binary does not load"))
          : Promise.resolve(fake.loaded);
      },
      onError: (error) => errors.push(error),
    });
    if (estimator === undefined) throw new Error("expected an estimator");
    const image = await photo();

    expect(await estimator(image, FULL)([RIGHT])).toEqual([undefined]);
    expect(errors).toEqual([new Error("the binary does not load")]);
    expect(await estimator(image, FULL)([RIGHT])).toEqual(["front"]);
    expect(attempts).toBe(2);
    expect(errors).toHaveLength(1);
  });

  it("does not let a reporter that throws turn into a rejection", async () => {
    const estimator = createDepthEstimator(dummyDepthDir(), {
      load: () => Promise.reject(new Error("broken")),
      onError: () => {
        throw new Error("the reporter broke too");
      },
    });
    if (estimator === undefined) throw new Error("expected an estimator");
    expect(await estimator(await photo(), FULL)([RIGHT, LEFT])).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("gives no depth when the inference fails, and measures again after", async () => {
    let failures = 1;
    const { estimator } = build({
      fails: () => (failures-- > 0 ? new Error("run failed") : undefined),
    });
    const image = await photo();
    expect(await estimator(image, FULL)([RIGHT, LEFT])).toEqual([
      undefined,
      undefined,
    ]);
    expect(await estimator(image, FULL)([RIGHT])).toEqual(["front"]);
  });

  it("gives no depth when the queue is full, and keeps the depth of those it let in", async () => {
    const gate = deferred();
    const { estimator, fake } = build({ gate: () => gate.promise });
    const image = await photo();
    // One run holds the slot and two wait: that is the cap; the fourth is refused.
    const answers = [1, 2, 3, 4].map((n) =>
      estimator(image, FULL)([RIGHT, n === 4 ? LEFT : RIGHT]),
    );
    gate.resolve();
    const results = await Promise.all(answers);
    expect(results.slice(0, 3)).toEqual([
      ["front", "front"],
      ["front", "front"],
      ["front", "front"],
    ]);
    expect(results[3]).toEqual([undefined, undefined]);
    expect(fake.feeds).toHaveLength(3);
  });

  it("gives no depth once the budget is spent, and does not reject", async () => {
    const gate = deferred();
    const { estimator } = build({ gate: () => gate.promise }, 30);
    expect(await estimator(await photo(), FULL)([RIGHT])).toEqual([undefined]);
    gate.resolve();
  });

  it("gives no depth for an aborted request, before or while it runs", async () => {
    const image = await photo();
    const before = new AbortController();
    before.abort();
    const { estimator, fake } = build();
    expect(await estimator(image, FULL, before.signal)([RIGHT])).toEqual([
      undefined,
    ]);
    // The guard is what keeps the aborted call from feeding the model: the
    // next call runs after it in the queue, so only its own feed may exist.
    expect(await estimator(image, FULL)([RIGHT])).toEqual(["front"]);
    expect(fake.feeds).toHaveLength(1);

    const gate = deferred();
    const waiting = build({ gate: () => gate.promise });
    const during = new AbortController();
    const answer = waiting.estimator(image, FULL, during.signal)([RIGHT]);
    during.abort();
    expect(await answer).toEqual([undefined]);
    gate.resolve();
  });
});
