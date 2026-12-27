import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { normalizeDetected } from "../src/wall/detect.ts";
import { DETECT_TOOL_NAME } from "../src/wall/detect-prompt.ts";
import { createWallLimiters } from "../src/wall/limiters.ts";
import { formOf, jpegWithOrientation, plainPng } from "./support/images.ts";
import { scriptedModel, type Step } from "./support/scripted-model.ts";
import {
  countingLimiter,
  refusingLimiter,
  wallHarness,
} from "./support/wall.ts";

const FULL = { x: 0, y: 0, width: 1, height: 1 };

const rail = { type: "rail", x: 0.1, width: 0.3 };
const shelf = { type: "shelf", x: 0.5, width: 0.2 };

async function detectForm(
  region: unknown = FULL,
  size: [number, number] = [400, 300],
): Promise<FormData> {
  return formOf({
    photo: await plainPng(size[0], size[1], [120, 130, 140]),
    region: JSON.stringify(region),
  });
}

function setup(steps: Step[]) {
  const model = scriptedModel(steps);
  return { model, harness: wallHarness({ model }) };
}

async function detected(response: Response): Promise<unknown> {
  return ((await response.json()) as { detected: unknown }).detected;
}

describe("POST /api/wall/detect", () => {
  it("answers with the list the model reported, left to right", async () => {
    const { harness } = setup([{ toolInput: { fixtures: [shelf, rail] } }]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.json()).toEqual({ detected: [rail, shelf] });
  });

  it("asks through the report_fixtures tool and shows the region as a JPEG", async () => {
    const { model, harness } = setup([{ toolInput: { fixtures: [] } }]);
    await harness.post("detect", await detectForm());
    const request = model.requests[0];
    expect(request?.tool.name).toBe(DETECT_TOOL_NAME);
    expect(request?.system.join("\n")).toContain("`report_fixtures`");
    const message = request?.messages[0];
    if (message?.role !== "user" || message.image === undefined) {
      throw new Error("expected a user message with an image");
    }
    expect(message.image.mediaType).toBe("image/jpeg");
    const meta = await sharp(
      Buffer.from(message.image.base64, "base64"),
    ).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 400, height: 300 });
  });

  it("crops the region without margin", async () => {
    const { model, harness } = setup([{ toolInput: { fixtures: [] } }]);
    await harness.post(
      "detect",
      await detectForm({ x: 0.25, y: 0, width: 0.5, height: 0.5 }),
    );
    const message = model.requests[0]?.messages[0];
    if (message?.role !== "user" || message.image === undefined) {
      throw new Error("expected an image");
    }
    const meta = await sharp(
      Buffer.from(message.image.base64, "base64"),
    ).metadata();
    expect(meta).toMatchObject({ width: 200, height: 150 });
  });

  it("fits a large region into 1568 px and never enlarges a small one", async () => {
    const { model, harness } = setup([{ toolInput: { fixtures: [] } }]);
    await harness.post("detect", await detectForm(FULL, [2048, 1360]));
    const message = model.requests[0]?.messages[0];
    if (message?.role !== "user" || message.image === undefined) {
      throw new Error("expected an image");
    }
    const meta = await sharp(
      Buffer.from(message.image.base64, "base64"),
    ).metadata();
    expect(meta).toMatchObject({ width: 1568, height: 1041 });
  });

  it("asks once more after an answer without a tool call", async () => {
    const { model, harness } = setup([
      "no-tool-call",
      { toolInput: { fixtures: [rail] } },
    ]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([rail]);
    expect(model.requests).toHaveLength(2);
  });

  it("asks once more after an invalid input", async () => {
    const { model, harness } = setup([
      { toolInput: { fixtures: [{ type: "sofa", x: 0.1, width: 0.2 }] } },
      { toolInput: { fixtures: [shelf] } },
    ]);
    const response = await harness.post("detect", await detectForm());
    expect(await detected(response)).toEqual([shelf]);
    expect(model.requests).toHaveLength(2);
  });

  it("answers 200 and [] after two invalid answers", async () => {
    const { model, harness } = setup([
      "no-tool-call",
      { toolInput: { fixtures: "none" } },
    ]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ detected: [] });
    expect(model.requests).toHaveLength(2);
  });

  it("drops entries outside the photo and cuts the rest, as the contract says", async () => {
    const { harness } = setup([
      {
        toolInput: {
          fixtures: [
            { type: "table", x: 0.9, width: 0.5 },
            { type: "rail", x: -0.1, width: 0.3 },
            { type: "rail", x: 1, width: 0.2 },
            { type: "rail", x: 0.3, width: 0 },
            { type: "rail", x: 0.3, width: -0.2 },
            { type: "cabinet", x: 0.6, width: 0.01 },
            { type: "cabinet", x: 0.99, width: 0.5 },
            shelf,
          ],
        },
      },
    ]);
    const response = await harness.post("detect", await detectForm());
    expect(await detected(response)).toEqual([
      shelf,
      { type: "table", x: 0.9, width: 0.09999999999999998 },
    ]);
  });

  it("keeps the first eight by x", async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      type: "rail",
      x: 0.9 - index * 0.07,
      width: 0.05,
    }));
    const { harness } = setup([{ toolInput: { fixtures: many } }]);
    const list = (await detected(
      await harness.post("detect", await detectForm()),
    )) as { x: number }[];
    expect(list).toHaveLength(8);
    expect(list.map((entry) => entry.x)).toEqual(
      [...list.map((entry) => entry.x)].sort((a, b) => a - b),
    );
    expect(list[0]?.x).toBeCloseTo(0.9 - 11 * 0.07);
  });

  it("answers 504 model_timeout and does not retry", async () => {
    const { model, harness } = setup(["timeout"]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({
      error: { code: "model_timeout" },
    });
    expect(model.requests).toHaveLength(1);
  });

  it("answers 502 model_failed and does not retry", async () => {
    const { model, harness } = setup(["unavailable"]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      error: { code: "model_failed" },
    });
    expect(model.requests).toHaveLength(1);
  });

  it("answers the fake model's rail and shelf without a key", async () => {
    const response = await wallHarness().post("detect", await detectForm());
    expect(await response.json()).toEqual({
      detected: [
        { type: "rail", x: 0.08, width: 0.4, y: 0.2, height: 0.55 },
        { type: "shelf", x: 0.56, width: 0.3, y: 0.3, height: 0.5 },
      ],
    });
  });

  it("asks for the box of each piece, merchandise included", async () => {
    const { model, harness } = setup([{ toolInput: { fixtures: [] } }]);
    await harness.post("detect", await detectForm());
    const system = model.requests[0]?.system.join("\n") ?? "";
    expect(system).toContain("`y`");
    expect(system).toContain("`height`");
    expect(system).toContain("includes the merchandise");
    const properties = (
      model.requests[0]?.tool.inputSchema as {
        properties: {
          fixtures: { items: { properties: object; required: string[] } };
        };
      }
    ).properties.fixtures.items;
    expect(Object.keys(properties.properties)).toEqual([
      "type",
      "x",
      "width",
      "y",
      "height",
      "empty",
    ]);
    // An answer without a box is still valid.
    expect(properties.required).toEqual(["type", "x", "width"]);
  });

  it("passes the box on, cut to the region, and leaves out one that makes no sense", async () => {
    const { harness } = setup([
      {
        toolInput: {
          fixtures: [
            { ...rail, y: 0.2, height: 0.5 },
            { type: "table", x: 0.4, width: 0.2, y: 0.8, height: 0.5 },
            { type: "shelf", x: 0.6, width: 0.2, y: 0.3 },
            { type: "cabinet", x: 0.8, width: 0.1, y: 0.3, height: -0.2 },
            { type: "mannequin", x: 0.9, width: 0.05, y: 1.2, height: 0.3 },
          ],
        },
      },
    ]);
    const response = await harness.post("detect", await detectForm());
    const list = (await detected(response)) as {
      type: string;
      y?: number;
      height?: number;
    }[];
    const rounded = list.map((entry) => ({
      ...entry,
      ...(entry.y === undefined ? {} : { y: Math.round(entry.y * 100) / 100 }),
      ...(entry.height === undefined
        ? {}
        : { height: Math.round(entry.height * 100) / 100 }),
    }));
    expect(rounded).toEqual([
      { ...rail, y: 0.2, height: 0.5 },
      { type: "table", x: 0.4, width: 0.2, y: 0.8, height: 0.2 },
      { type: "shelf", x: 0.6, width: 0.2 },
      { type: "cabinet", x: 0.8, width: 0.1 },
      { type: "mannequin", x: 0.9, width: 0.05 },
    ]);
  });

  describe("with a shape", () => {
    // The left half of the frame, plus a strip along the bottom that reaches the right side.
    const region = {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      shape: [
        [0, 0],
        [0.5, 0],
        [0.5, 0.9],
        [1, 0.9],
        [1, 1],
        [0, 1],
      ],
    };

    it("drops an entry whose box is centred outside the shape and keeps one without a box", async () => {
      const left = { ...rail, y: 0.2, height: 0.5 };
      const { harness } = setup([
        {
          toolInput: {
            fixtures: [
              left,
              { ...shelf, y: 0.2, height: 0.5 },
              { type: "cabinet", x: 0.6, width: 0.3 },
            ],
          },
        },
      ]);
      const response = await harness.post("detect", await detectForm(region));
      expect(await detected(response)).toEqual([
        left,
        { type: "cabinet", x: 0.6, width: 0.3 },
      ]);
    });

    it("applies the shape to the fake model's answer too", async () => {
      const response = await wallHarness().post(
        "detect",
        await detectForm(region),
      );
      expect(await detected(response)).toEqual([
        { type: "rail", x: 0.08, width: 0.4, y: 0.2, height: 0.55 },
      ]);
    });

    it("filters before the list is cut to eight", async () => {
      const outside = Array.from({ length: 8 }, (_, i) => ({
        type: "shelf",
        x: 0.55 + i * 0.05,
        width: 0.04,
        y: 0.2,
        height: 0.4,
      }));
      const inside = { ...rail, x: 0.4, width: 0.05, y: 0.2, height: 0.5 };
      const { harness } = setup([
        { toolInput: { fixtures: [inside, ...outside] } },
      ]);
      const response = await harness.post("detect", await detectForm(region));
      expect(await detected(response)).toEqual([inside]);
    });
  });

  it("keeps an entry whose box values are null or text, without a box, on the first attempt", async () => {
    const { model, harness } = setup([
      {
        toolInput: {
          fixtures: [
            { ...rail, y: null, height: 0.5 },
            { ...shelf, y: "0.2", height: "0.4" },
            { type: "table", x: 0.8, width: 0.1, y: 0.3, height: null },
          ],
        },
      },
    ]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([
      rail,
      shelf,
      { type: "table", x: 0.8, width: 0.1 },
    ]);
    expect(model.requests).toHaveLength(1);
  });

  it("passes a reported empty true on and leaves out false, a missing value and a string, without asking twice", async () => {
    const { model, harness } = setup([
      {
        toolInput: {
          fixtures: [
            { ...rail, empty: true },
            { ...shelf, empty: false },
            { type: "table", x: 0.8, width: 0.1 },
            { type: "cabinet", x: 0.9, width: 0.05, empty: "true" },
          ],
        },
      },
    ]);
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(200);
    expect(await detected(response)).toEqual([
      { ...rail, empty: true },
      shelf,
      { type: "table", x: 0.8, width: 0.1 },
      { type: "cabinet", x: 0.9, width: 0.05 },
    ]);
    expect(model.requests).toHaveLength(1);
  });

  it("tells the model to answer false when it is not sure", async () => {
    const { model, harness } = setup([{ toolInput: { fixtures: [] } }]);
    await harness.post("detect", await detectForm());
    const system = model.requests[0]?.system.join("\n") ?? "";
    expect(system).toContain("`empty`");
    expect(system).toContain("Answer `false`");
    expect(system).toContain("when you are not sure");
  });

  it("answers 429 and never calls the model when the limiter refuses", async () => {
    const model = scriptedModel([{ toolInput: { fixtures: [rail] } }]);
    const harness = wallHarness({
      model,
      wall: {
        limiters: {
          ...createWallLimiters(() => 0),
          detect: refusingLimiter(77),
        },
      },
    });
    const response = await harness.post("detect", await detectForm());
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests.",
        retryAfterSeconds: 77,
      },
    });
    expect(model.requests).toHaveLength(0);
  });

  it("counts one admission per request, also when the model is asked twice", async () => {
    const limiter = countingLimiter();
    const harness = wallHarness({
      model: scriptedModel(["no-tool-call", "no-tool-call"]),
      wall: { limiters: { ...createWallLimiters(() => 0), detect: limiter } },
    });
    await harness.post("detect", await detectForm());
    expect(limiter.count()).toBe(1);
  });

  it("does not admit or call the model for invalid input", async () => {
    const limiter = countingLimiter();
    const model = scriptedModel([{ toolInput: { fixtures: [] } }]);
    const harness = wallHarness({
      model,
      wall: { limiters: { ...createWallLimiters(() => 0), detect: limiter } },
    });
    const bad = await harness.post(
      "detect",
      await detectForm({ x: 0.5, y: 0, width: 0.9, height: 1 }),
    );
    expect(bad.status).toBe(400);
    const jpeg = await harness.post(
      "detect",
      formOf(
        {
          photo: await jpegWithOrientation(100, 80, 1),
          region: JSON.stringify(FULL),
        },
        "image/jpeg",
      ),
    );
    expect(jpeg.status).toBe(400);
    const large = await harness.post(
      "detect",
      await detectForm(FULL, [2049, 100]),
    );
    expect(large.status).toBe(400);
    expect(limiter.count()).toBe(0);
    expect(model.requests).toHaveLength(0);
  });

  it("answers 401 without the cookie", async () => {
    const response = await wallHarness().post("detect", await detectForm(), {
      cookie: null,
    });
    expect(response.status).toBe(401);
  });
});

describe("normalizeDetected", () => {
  it("never lets x + width pass 1", () => {
    for (let step = 0; step < 1000; step += 1) {
      const x = step / 1000;
      const [entry] = normalizeDetected([{ type: "rail", x, width: 5 }]);
      if (entry !== undefined)
        expect(entry.x + entry.width).toBeLessThanOrEqual(1);
    }
  });

  it("does not change its input", () => {
    const input = [{ type: "rail" as const, x: 0.9, width: 0.5 }];
    normalizeDetected(input);
    expect(input).toEqual([{ type: "rail", x: 0.9, width: 0.5 }]);
  });
});
