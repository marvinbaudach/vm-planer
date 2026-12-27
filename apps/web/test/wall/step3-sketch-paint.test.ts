import { createFixture, placeProduct } from "@vm-planner/wall";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COLLECTION } from "./test-collection.ts";
import { paintSketch } from "../../src/wall/step3/sketch-paint.ts";
import { planSketch } from "../../src/wall/step3/sketch-layout.ts";
import type { DrawOp } from "../../src/wall/step3/sketch-ops.ts";

describe("paintSketch image scaling", () => {
  it("sets high quality smoothing before drawing a product image", () => {
    const product = COLLECTION[0];
    if (product === undefined) throw new Error("The test collection is empty");
    const fixture = placeProduct(
      createFixture({
        id: "rail",
        type: "rail",
        origin: "detected",
        x: 0.1,
        width: 0.3,
      }),
      0,
      product.id,
    );
    const plan = planSketch({
      region: { x: 0, y: 0, width: 1, height: 1 },
      photo: { width: 1600, height: 900 },
      fixtures: [fixture],
      products: [product],
    });
    const imageOp = plan.ops.find((op) => op.kind === "image");
    if (imageOp === undefined) {
      throw new Error("The fixture has no product image");
    }
    const paintPlan = { ...plan, ops: [{ ...imageOp, cutout: false }] };
    const calls: string[] = [];
    let smoothing = false;
    let quality = "low";
    const context = {
      save: () => calls.push("save"),
      restore: () => calls.push("restore"),
      beginPath: () => calls.push("beginPath"),
      moveTo: () => calls.push("moveTo"),
      lineTo: () => calls.push("lineTo"),
      fillRect: () => calls.push("fillRect"),
      arcTo: () => calls.push("arcTo"),
      closePath: () => calls.push("closePath"),
      clip: () => calls.push("clip"),
      drawImage: () => calls.push(`draw:${String(smoothing)}:${quality}`),
      set imageSmoothingEnabled(value: boolean) {
        smoothing = value;
        calls.push(`smooth:${String(value)}`);
      },
      set imageSmoothingQuality(value: ImageSmoothingQuality) {
        quality = value;
        calls.push(`quality:${value}`);
      },
    } as unknown as CanvasRenderingContext2D;
    const image = { width: 1320, height: 1320 } as ImageBitmap;
    paintSketch(context, paintPlan, new Map([[product.imageUrl, image]]));
    expect(calls).toContain("smooth:true");
    expect(calls).toContain("quality:high");
    expect(calls.indexOf("quality:high")).toBeLessThan(
      calls.findIndex((call) => call.startsWith("draw:")),
    );
    expect(calls).toContain("draw:true:high");
  });
});

describe("paintSketch figure", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("strokes the figure's contour at twice its width before it fills, so the fill hides the inner half", () => {
    class FakePath2D {
      addPath(): void {}
    }
    class FakeMatrix {
      translate(): this {
        return this;
      }
      scale(): this {
        return this;
      }
    }
    vi.stubGlobal("Path2D", FakePath2D);
    vi.stubGlobal("DOMMatrix", FakeMatrix);
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
    });
    const plan = planSketch({
      region: { x: 0, y: 0, width: 1, height: 1 },
      photo: { width: 1600, height: 900 },
      fixtures: [mannequin],
      products: [],
      figure: "woman",
    });
    const op = plan.ops.find((candidate) => candidate.kind === "path");
    if (op?.kind !== "path" || op.edge === undefined) {
      throw new Error("The mannequin has no figure with a contour");
    }
    const calls: string[] = [];
    const context = {
      save: () => calls.push("save"),
      restore: () => calls.push("restore"),
      stroke: () => calls.push("stroke"),
      fill: () => calls.push("fill"),
      set strokeStyle(value: string) {
        calls.push(`strokeStyle:${value}`);
      },
      set fillStyle(value: string) {
        calls.push(`fillStyle:${value}`);
      },
      set lineWidth(value: number) {
        calls.push(`lineWidth:${String(value)}`);
      },
      set lineJoin(value: string) {
        calls.push(`lineJoin:${value}`);
      },
    } as unknown as CanvasRenderingContext2D;
    paintSketch(context, { ...plan, ops: [op] }, new Map());
    expect(calls).toContain(`lineWidth:${String(2 * op.edge.width)}`);
    expect(calls.indexOf("stroke")).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("stroke")).toBeLessThan(calls.indexOf("fill"));
  });
});

describe("paintSketch side piece shade", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shades on a canvas of its own with source-atop, never on the wall below the clip", () => {
    const layerCalls: string[] = [];
    const layer = {
      drawImage: () => layerCalls.push("drawImage"),
      fillRect: () => layerCalls.push("fillRect"),
      set globalCompositeOperation(value: string) {
        layerCalls.push(`composite:${value}`);
      },
      set fillStyle(_value: string) {
        layerCalls.push("fillStyle");
      },
    };
    const layerCanvas = {
      width: 0,
      height: 0,
      getContext: () => layer,
    };
    vi.spyOn(document, "createElement").mockReturnValue(
      layerCanvas as unknown as HTMLCanvasElement,
    );
    const mainCalls: string[] = [];
    const main = {
      save: () => mainCalls.push("save"),
      restore: () => mainCalls.push("restore"),
      beginPath: () => mainCalls.push("beginPath"),
      moveTo: () => mainCalls.push("moveTo"),
      lineTo: () => mainCalls.push("lineTo"),
      closePath: () => mainCalls.push("closePath"),
      clip: () => mainCalls.push("clip"),
      fillRect: () => mainCalls.push("fillRect"),
      drawImage: (source: unknown) =>
        mainCalls.push(source === layerCanvas ? "draw:layer" : "draw:photo"),
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
    } as unknown as CanvasRenderingContext2D;
    const frame = { x: 10, y: 10, width: 100, height: 200 };
    const op: DrawOp = {
      kind: "image",
      rect: { x: 10, y: 10, width: 30, height: 200 },
      url: "u",
      fit: { fit: "strip", frame, x: 0.5 },
      crop: null,
      radius: 0,
      cutout: false,
      opaque: false,
    };
    const image = { width: 400, height: 800 } as ImageBitmap;
    paintSketch(
      main,
      {
        size: { width: 200, height: 300 },
        crop: { x: 0, y: 0, width: 200, height: 300 },
        ops: [op],
      },
      new Map([["u", image]]),
    );
    expect(mainCalls).not.toContain("fillRect");
    expect(mainCalls).toContain("draw:layer");
    expect(layerCalls).toEqual([
      "drawImage",
      "composite:source-atop",
      "fillStyle",
      "fillRect",
    ]);
  });
});
