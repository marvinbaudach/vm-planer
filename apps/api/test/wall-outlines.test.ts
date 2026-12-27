import { describe, expect, it } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import type {
  BoxOutliner,
  Outline,
  OutlineBox,
  Outliner,
} from "../src/segment/types.ts";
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
const TRIANGLE: Outline = [
  [
    [0.5, 0.3],
    [0.7, 0.3],
    [0.6, 0.8],
  ],
];

const rail = { type: "rail", x: 0.1, width: 0.3, y: 0.2, height: 0.5 };
const shelf = { type: "shelf", x: 0.5, width: 0.2, y: 0.3, height: 0.5 };
const table = { type: "table", x: 0.8, width: 0.1 };

async function detectForm(): Promise<FormData> {
  return formOf({
    photo: await plainPng(400, 300, [120, 130, 140]),
    region: JSON.stringify(FULL),
  });
}

type Spy = {
  /** What the outliner saw when it was started: how often the model had been asked by then. */
  readonly starts: { modelCalls: number; signal: AbortSignal | undefined }[];
  readonly boxes: OutlineBox[][];
};

type Answer = (
  boxes: readonly OutlineBox[],
) => Promise<(Outline | undefined)[]>;

/** An app whose outliner answers `answer`, or none at all (`"none"`), or fails on start (`"throws"`). */
function scenario(steps: Step[], answer: Answer | "none" | "throws") {
  const model = scriptedModel(steps);
  const entries: WallLogEntry[] = [];
  const spy: Spy = { starts: [], boxes: [] };
  const outliner: Outliner | undefined =
    answer === "none"
      ? undefined
      : (_photo, _region, signal): BoxOutliner => {
          if (answer === "throws") throw new Error("no outliner today");
          spy.starts.push({ modelCalls: model.requests.length, signal });
          return (boxes) => {
            spy.boxes.push([...boxes]);
            return answer(boxes);
          };
        };
  const harness = wallHarness({
    model,
    wall: outliner === undefined ? {} : { outliner },
    onWallResult: (entry) => entries.push(entry),
  });
  return { harness, model, entries, spy };
}

async function detected(response: Response): Promise<unknown> {
  return ((await response.json()) as { detected: unknown }).detected;
}

describe("POST /api/wall/detect with an outliner", () => {
  it("adds the outline to each entry that has a box, in the answer's order", async () => {
    const { harness, spy } = scenario(
      [{ toolInput: { fixtures: [shelf, rail] } }],
      () => Promise.resolve([SQUARE, TRIANGLE]),
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([
      { ...rail, outline: SQUARE },
      { ...shelf, outline: TRIANGLE },
    ]);
    expect(spy.boxes).toEqual([
      [
        { x: 0.1, y: 0.2, width: 0.3, height: 0.5 },
        { x: 0.5, y: 0.3, width: 0.2, height: 0.5 },
      ],
    ]);
  });

  it("starts the outliner before the model is asked, with the request's signal", async () => {
    const { harness, spy } = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      () => Promise.resolve([SQUARE]),
    );
    await harness.post("detect", await detectForm());
    expect(spy.starts).toHaveLength(1);
    expect(spy.starts[0]?.modelCalls).toBe(0);
    expect(spy.starts[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("leaves out the outline of a box the outliner found nothing for", async () => {
    const { harness, entries } = scenario(
      [{ toolInput: { fixtures: [rail, shelf] } }],
      () => Promise.resolve([undefined, TRIANGLE]),
    );
    const list = await detected(
      await harness.post("detect", await detectForm()),
    );
    expect(list).toEqual([rail, { ...shelf, outline: TRIANGLE }]);
    expect(list).not.toHaveProperty("0.outline");
    expect(entries).toMatchObject([{ route: "detect", outlines: 1 }]);
  });

  it("does not ask for an outline of an entry without a box", async () => {
    const { harness, spy, entries } = scenario(
      [{ toolInput: { fixtures: [rail, table] } }],
      () => Promise.resolve([SQUARE]),
    );
    const list = await detected(
      await harness.post("detect", await detectForm()),
    );
    expect(list).toEqual([{ ...rail, outline: SQUARE }, table]);
    expect(spy.boxes).toEqual([[{ x: 0.1, y: 0.2, width: 0.3, height: 0.5 }]]);
    expect(entries).toMatchObject([{ outlines: 1 }]);
  });

  it("does not call the outliner's second step when no entry has a box", async () => {
    const { harness, spy, entries } = scenario(
      [{ toolInput: { fixtures: [table] } }],
      () => Promise.resolve([]),
    );
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([table]);
    expect(spy.boxes).toEqual([]);
    expect(entries).toMatchObject([{ outlines: 0 }]);
  });

  it("answers the boxes of today when the outliner's step rejects", async () => {
    const { harness, entries } = scenario(
      [{ toolInput: { fixtures: [rail, shelf] } }],
      () => Promise.reject(new Error("decoder down")),
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([rail, shelf]);
    expect(entries).toMatchObject([{ outcome: "ok", outlines: 0 }]);
  });

  it("answers the boxes of today when the outliner cannot even start", async () => {
    const { harness } = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      "throws",
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([rail]);
  });

  it("logs no outline count without an outliner, and answers the boxes", async () => {
    const { harness, entries } = scenario(
      [{ toolInput: { fixtures: [rail] } }],
      "none",
    );
    expect(
      await detected(await harness.post("detect", await detectForm())),
    ).toEqual([rail]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).not.toHaveProperty("outlines");
  });

  it("still answers a model failure as before and never outlines", async () => {
    const { harness, spy, entries } = scenario(["timeout"], () =>
      Promise.resolve([SQUARE]),
    );
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(504);
    expect(spy.boxes).toEqual([]);
    expect(entries).toMatchObject([{ outcome: "model_timeout" }]);
    expect(entries[0]).not.toHaveProperty("outlines");
  });

  it("does not pass an outline field on to the model's schema", async () => {
    const { model, harness } = scenario([{ toolInput: { fixtures: [] } }], () =>
      Promise.resolve([]),
    );
    await harness.post("detect", await detectForm());
    expect(JSON.stringify(model.requests[0]?.tool.inputSchema)).not.toContain(
      "outline",
    );
  });
});
