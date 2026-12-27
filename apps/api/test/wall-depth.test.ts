import { describe, expect, it } from "vitest";
import type { Depth } from "@vm-planner/wall";
import type { BoxDepths, DepthEstimator } from "../src/depth/estimator.ts";
import type { WallLogEntry } from "../src/routes/wall.ts";
import type { BoxOutliner, Outline, OutlineBox } from "../src/segment/types.ts";
import { formOf, plainPng } from "./support/images.ts";
import { scriptedModel, type Step } from "./support/scripted-model.ts";
import { wallHarness } from "./support/wall.ts";

const FULL = { x: 0, y: 0, width: 1, height: 1 };
const SQUARE: Outline = [
  [
    [0.1, 0.2],
    [0.4, 0.2],
    [0.4, 0.7],
  ],
];

const rail = { type: "rail", x: 0.1, width: 0.3, y: 0.2, height: 0.5 };
const table = { type: "table", x: 0.5, width: 0.2, y: 0.5, height: 0.4 };
const shelf = { type: "shelf", x: 0.8, width: 0.1 };

async function detectForm(): Promise<FormData> {
  return formOf({
    photo: await plainPng(400, 300, [120, 130, 140]),
    region: JSON.stringify(FULL),
  });
}

type Answer = (boxes: readonly OutlineBox[]) => Promise<(Depth | undefined)[]>;

/** An app whose estimator answers `answer`, or fails on start (`"throws"`). */
function scenario(
  steps: Step[],
  answer: Answer | "throws",
  outliner?: (boxes: readonly OutlineBox[]) => Promise<(Outline | undefined)[]>,
) {
  const model = scriptedModel(steps);
  const entries: WallLogEntry[] = [];
  const starts: { modelCalls: number; signal: AbortSignal | undefined }[] = [];
  const boxes: OutlineBox[][] = [];
  const depth: DepthEstimator = (_photo, _region, signal): BoxDepths => {
    if (answer === "throws") throw new Error("no estimator today");
    starts.push({ modelCalls: model.requests.length, signal });
    return (asked) => {
      boxes.push([...asked]);
      return answer(asked);
    };
  };
  const harness = wallHarness({
    model,
    wall: {
      depth,
      ...(outliner === undefined
        ? {}
        : {
            outliner: (): BoxOutliner => outliner,
          }),
    },
    onWallResult: (entry) => entries.push(entry),
  });
  return { harness, entries, starts, boxes };
}

async function detected(response: Response): Promise<unknown> {
  return ((await response.json()) as { detected: unknown }).detected;
}

describe("POST /api/wall/detect with a depth estimator", () => {
  it("adds the depth to each entry that has a box, in the answer's order", async () => {
    const { harness, boxes, entries } = scenario(
      [{ toolInput: { fixtures: [table, rail] } }],
      () => Promise.resolve(["wall", "front"]),
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([
      { ...rail, depth: "wall" },
      { ...table, depth: "front" },
    ]);
    expect(boxes).toEqual([
      [
        { x: 0.1, y: 0.2, width: 0.3, height: 0.5 },
        { x: 0.5, y: 0.5, width: 0.2, height: 0.4 },
      ],
    ]);
    expect(entries).toMatchObject([{ route: "detect", depths: 2 }]);
  });

  it("starts the estimator before the model is asked, with the request's signal", async () => {
    const { harness, starts } = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      () => Promise.resolve(["wall"]),
    );
    await harness.post("detect", await detectForm());
    expect(starts).toHaveLength(1);
    expect(starts[0]?.modelCalls).toBe(0);
    expect(starts[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("asks for no depth of an entry without a box and gives it none", async () => {
    const { harness, boxes, entries } = scenario(
      [{ toolInput: { fixtures: [rail, shelf] } }],
      () => Promise.resolve(["front"]),
    );
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([{ ...rail, depth: "front" }, shelf]);
    expect(boxes).toEqual([[{ x: 0.1, y: 0.2, width: 0.3, height: 0.5 }]]);
    expect(entries).toMatchObject([{ depths: 1 }]);
  });

  it("does not call the estimator's second step when no entry has a box", async () => {
    const { harness, boxes, entries } = scenario(
      [{ toolInput: { fixtures: [shelf] } }],
      () => Promise.resolve([]),
    );
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([shelf]);
    expect(boxes).toEqual([]);
    expect(entries).toMatchObject([{ depths: 0 }]);
  });

  it("leaves out the depth of a box that could not be measured", async () => {
    const { harness, entries } = scenario(
      [{ toolInput: { fixtures: [rail, table] } }],
      () => Promise.resolve([undefined, "front"]),
    );
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([rail, { ...table, depth: "front" }]);
    expect(entries).toMatchObject([{ depths: 1 }]);
  });

  it("answers the entries of today when the estimator's step rejects", async () => {
    const { harness, entries } = scenario(
      [{ toolInput: { fixtures: [rail, table] } }],
      () => Promise.reject(new Error("model down")),
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([rail, table]);
    expect(entries).toMatchObject([{ outcome: "ok", depths: 0 }]);
  });

  it("answers the entries of today when the estimator cannot even start", async () => {
    const { harness } = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      "throws",
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([rail]);
  });

  it("logs no depth count without an estimator", async () => {
    const entries: WallLogEntry[] = [];
    const harness = wallHarness({
      model: scriptedModel([{ toolInput: { fixtures: [rail] } }]),
      onWallResult: (entry) => entries.push(entry),
    });
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([rail]);
    expect(entries[0]).not.toHaveProperty("depths");
  });

  it("still answers a model failure as before and never measures", async () => {
    const { harness, boxes, entries } = scenario(["timeout"], () =>
      Promise.resolve(["wall"]),
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(504);
    expect(boxes).toEqual([]);
    expect(entries).toMatchObject([{ outcome: "model_timeout" }]);
    expect(entries[0]).not.toHaveProperty("depths");
  });

  it("puts the outline and the depth on the same entry", async () => {
    const { harness, entries } = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      () => Promise.resolve(["front"]),
      () => Promise.resolve([SQUARE]),
    );
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([{ ...rail, outline: SQUARE, depth: "front" }]);
    expect(entries).toMatchObject([{ outlines: 1, depths: 1 }]);
  });

  it("keeps the depth when the outliner fails, and the outline when the estimator does", async () => {
    const lostOutline = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      () => Promise.resolve(["wall"]),
      () => Promise.reject(new Error("decoder down")),
    );
    expect(
      await detected(
        await lostOutline.harness.post("detect", await detectForm()),
      ),
    ).toEqual([{ ...rail, depth: "wall" }]);
    const lostDepth = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      () => Promise.reject(new Error("model down")),
      () => Promise.resolve([SQUARE]),
    );
    expect(
      await detected(
        await lostDepth.harness.post("detect", await detectForm()),
      ),
    ).toEqual([{ ...rail, outline: SQUARE }]);
  });
});
