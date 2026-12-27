import { signBox, type Collection, type VersionSign } from "@vm-planner/wall";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PLATE_SIDE,
  PLATE_VERTICAL,
  plateBox,
  plateInset,
} from "../../src/wall/brand-plate.ts";
import { SignPlate } from "../../src/wall/step2/SignPlate.tsx";
import {
  SIGN_ALPHA,
  createBrandPicture,
  planBrandPicture,
  type WordmarkOf,
} from "../../src/wall/step3/brand-picture.ts";
import { pngBlob } from "./fake-api.ts";

const region = { x: 0.07, y: 0.2206, width: 0.804, height: 0.625 };
const sign: VersionSign = {
  collectionId: "maxmara",
  x: 0.532,
  y: 0.272,
  size: 0.052,
};
/** A wordmark built here, on a navy plate, as the 14:1 mark of a brand would have it. */
const PLATED: Collection["wordmark"] = {
  imageUrl: "/wall/brand/test.svg",
  aspect: 5.532,
  ink: "#ffffff",
  plate: "#14213d",
};
const BARE: Collection["wordmark"] = { ...PLATED, plate: undefined };

describe("plateBox", () => {
  it("grows the box by 0.9 of its height left and right and 0.6 above and below", () => {
    expect(PLATE_SIDE).toBe(0.9);
    expect(PLATE_VERTICAL).toBe(0.6);
    const box = plateBox({ left: 100, top: 200, width: 250, height: 50 });
    expect(box).toEqual({ left: 55, top: 170, width: 340, height: 110 });
  });

  it("may reach past the picture", () => {
    const box = plateBox({ left: 10, top: 5, width: 100, height: 20 });
    expect(box.left).toBe(-8);
    expect(box.top).toBe(-7);
  });

  it("keeps the centre of the wordmark", () => {
    const wordmark = { left: 964, top: 347, width: 250, height: 45 };
    const plate = plateBox(wordmark);
    expect(plate.left + plate.width / 2).toBeCloseTo(
      wordmark.left + wordmark.width / 2,
      9,
    );
    expect(plate.top + plate.height / 2).toBeCloseTo(
      wordmark.top + wordmark.height / 2,
      9,
    );
  });
});

describe("plateInset", () => {
  it("is the same reach in fractions of the sign's own box", () => {
    const { x, y } = plateInset(5);
    expect(y).toBe(0.6);
    expect(x).toBeCloseTo(0.18, 9);
  });

  it("agrees with plateBox for a box of the wordmark's proportions", () => {
    const box = { left: 0, top: 0, width: 5532, height: 1000 };
    const plate = plateBox(box);
    const { x, y } = plateInset(5.532);
    expect(-plate.left / box.width).toBeCloseTo(x, 9);
    expect(-plate.top / box.height).toBeCloseTo(y, 9);
    expect(plate.width / box.width).toBeCloseTo(1 + 2 * x, 9);
    expect(plate.height / box.height).toBeCloseTo(1 + 2 * y, 9);
  });
});

describe("SignPlate", () => {
  afterEach(cleanup);

  it("is a filled rectangle in the plate's colour, laid out around the sign's box", () => {
    render(<SignPlate colour="#14213d" aspect={5} />);
    const plate = screen.getByTestId("sign-plate");
    expect(plate.style.backgroundColor).toBe("rgb(20, 33, 61)");
    expect(plate.style.left).toBe("-18%");
    expect(plate.style.top).toBe("-60%");
    expect(plate.style.width).toBe("136%");
    expect(plate.style.height).toBe("220%");
    // Square corners, hidden from the screen reader.
    expect(plate.style.borderRadius).toBe("");
    expect(plate.getAttribute("aria-hidden")).toBe("true");
  });
});

type Context = Record<string, unknown> & { readonly calls: unknown[][] };

describe("the finished picture with a plate", () => {
  const contexts = new Map<HTMLCanvasElement, Context>();

  beforeEach(() => {
    contexts.clear();
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => undefined;
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 2048;
        naturalHeight = 1360;
        onload: (() => void) | null = null;
        set src(_url: string) {
          queueMicrotask(() => {
            this.onload?.();
          });
        }
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      function (this: HTMLCanvasElement) {
        const context: Context = {
          calls: [],
          drawImage: (...args: unknown[]) => {
            context.calls.push([
              "drawImage",
              args.slice(1),
              context["globalAlpha"],
              context["shadowColor"],
              context["shadowOffsetY"],
              context["shadowBlur"],
            ]);
          },
          fillRect: (...args: unknown[]) => {
            context.calls.push([
              "fillRect",
              args,
              context["globalAlpha"],
              context["shadowColor"],
              context["shadowOffsetY"],
              context["shadowBlur"],
              context["fillStyle"],
            ]);
          },
        };
        contexts.set(this, context);
        return context as unknown as CanvasRenderingContext2D;
      },
    );
    HTMLCanvasElement.prototype.toBlob = function (callback, type) {
      callback(new Blob(["out"], { type }));
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const run = async (wordmark: Collection["wordmark"]) => {
    const wordmarkOf: WordmarkOf = () => wordmark;
    await createBrandPicture(
      () => Promise.resolve(new Blob(["<svg/>"])),
      wordmarkOf,
    )({ picture: pngBlob(), sign, region });
    const [main] = [...contexts.values()];
    return main?.calls ?? [];
  };

  it("draws the plate first, with the shadow, then the wordmark without one", async () => {
    const plan = planBrandPicture(
      { width: 2048, height: 1360 },
      sign,
      region,
      PLATED,
    );
    const plate = plateBox(plan.box);
    const calls = await run(PLATED);
    expect(calls.map(([name]) => name)).toEqual([
      "drawImage",
      "fillRect",
      "drawImage",
    ]);
    const [, fill, word] = calls;
    expect(fill?.[1]).toEqual([
      plate.left,
      plate.top,
      plate.width,
      plate.height,
    ]);
    expect(fill?.[6]).toBe("#14213d");
    // The plate casts the shadow, in the same look as a bare wordmark does.
    expect(fill?.[3]).toBe("rgba(0, 0, 0, 0.3)");
    expect(fill?.[4]).toBe(plan.shadowDrop);
    expect(fill?.[5]).toBeCloseTo(2 * plan.shadowBlur, 9);
    // The wordmark keeps its box and its alpha and loses its shadow.
    expect(word?.[1]).toEqual([
      plan.box.left,
      plan.box.top,
      plan.box.width,
      plan.box.height,
    ]);
    expect(word?.[2]).toBe(SIGN_ALPHA);
    expect(word?.[3]).toBe("transparent");
    expect(word?.[4]).toBe(0);
    expect(word?.[5]).toBe(0);
  });

  it("without a plate the wordmark casts the shadow itself, as before", async () => {
    const calls = await run(BARE);
    expect(calls.map(([name]) => name)).toEqual(["drawImage", "drawImage"]);
    expect(calls[1]?.[3]).toBe("rgba(0, 0, 0, 0.3)");
    expect(calls[1]?.[2]).toBe(SIGN_ALPHA);
  });

  it("leaves the sign's own box where signBox puts it, plate or not", () => {
    const plan = planBrandPicture(
      { width: 2048, height: 1360 },
      sign,
      region,
      PLATED,
    );
    const box = signBox(sign, region, PLATED.aspect, 2048 / 1360);
    expect(plan.box.left).toBe(Math.round(box.left * 2048));
    expect(plan.box.width).toBe(Math.round(box.width * 2048));
  });
});
