import { collectionById, signBox, type VersionSign } from "@vm-planner/wall";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SIGN_ALPHA,
  SIGN_SHADOW_ALPHA,
  SIGN_SHADOW_BLUR,
  SIGN_SHADOW_DROP,
  createBrandPicture,
  planBrandPicture,
} from "../../src/wall/step3/brand-picture.ts";
import { pngBlob } from "./fake-api.ts";

/** The sample's frame and sign, Max Mara's wordmark. */
const region = { x: 0.07, y: 0.2206, width: 0.804, height: 0.625 };
const sign: VersionSign = {
  collectionId: "maxmara",
  x: 0.532,
  y: 0.272,
  size: 0.052,
};
const wordmarkOf = (id: VersionSign["collectionId"]) =>
  collectionById(id).wordmark;

describe("planBrandPicture", () => {
  it("places the sample's wordmark and its shadow on a 2048 × 1360 picture", () => {
    const plan = planBrandPicture(
      { width: 2048, height: 1360 },
      sign,
      region,
      wordmarkOf("maxmara"),
    );
    expect(plan.box).toEqual({ left: 965, top: 347, width: 249, height: 46 });
    expect(plan.shadowDrop).toBe(3);
    // 0.0026 of 1360 px is 3.536 px, up to floating point.
    expect(plan.shadowBlur).toBeCloseTo(3.536, 9);
  });

  it("keeps the wordmark's proportions to a pixel", () => {
    const { box } = planBrandPicture(
      { width: 2048, height: 1360 },
      sign,
      region,
      wordmarkOf("maxmara"),
    );
    expect(box.width / box.height).toBeCloseTo(wordmarkOf("maxmara").aspect, 1);
  });

  it.each([
    [
      "ralphlauren",
      { x: 0.3, y: 0.5, size: 0.07 },
      { width: 1600, height: 1000 },
    ],
    ["boss", { x: 0.9, y: 0.05, size: 0.12 }, { width: 1024, height: 1024 }],
    ["akris", { x: 0.05, y: 0.95, size: 0.02 }, { width: 3000, height: 2000 }],
  ] as const)(
    "follows signBox for %s at another place and picture size",
    (collectionId, place, size) => {
      const other: VersionSign = { collectionId, ...place };
      const wordmark = wordmarkOf(collectionId);
      const plan = planBrandPicture(size, other, region, wordmark);
      const box = signBox(
        other,
        region,
        wordmark.aspect,
        size.width / size.height,
      );
      expect(plan.box).toEqual({
        left: Math.round(box.left * size.width),
        top: Math.round(box.top * size.height),
        width: Math.round(box.width * size.width),
        height: Math.round(box.height * size.height),
      });
      expect(plan.shadowDrop).toBe(Math.round(SIGN_SHADOW_DROP * size.height));
      expect(plan.shadowBlur).toBeCloseTo(SIGN_SHADOW_BLUR * size.height, 9);
    },
  );

  it("gives a different box for another brand at the same place", () => {
    const size = { width: 2048, height: 1360 };
    const maxmara = planBrandPicture(size, sign, region, wordmarkOf("maxmara"));
    const ralph = planBrandPicture(
      size,
      { ...sign, collectionId: "ralphlauren" },
      region,
      wordmarkOf("ralphlauren"),
    );
    expect(ralph.box.width).not.toBe(maxmara.box.width);
    // The visual weight stays: the area of the box is about the same.
    const area = (box: { width: number; height: number }): number =>
      box.width * box.height;
    expect(area(ralph.box) / area(maxmara.box)).toBeCloseTo(1, 1);
  });
});

describe("the look constants", () => {
  it("are the probe's", () => {
    expect(SIGN_SHADOW_DROP).toBe(0.0022);
    expect(SIGN_SHADOW_BLUR).toBe(0.0026);
    expect(SIGN_SHADOW_ALPHA).toBe(0.3);
    expect(SIGN_ALPHA).toBe(0.96);
  });
});

type Context = Record<string, unknown> & {
  readonly calls: unknown[][];
  readonly drawn: Record<string, unknown>[];
};

describe("createBrandPicture", () => {
  const contexts = new Map<HTMLCanvasElement, Context>();
  let decodes: string[];
  let created: string[];
  let revoked: string[];
  let failDecode: boolean;
  let noContext: boolean;
  let noBlob: boolean;

  beforeEach(() => {
    contexts.clear();
    decodes = [];
    created = [];
    revoked = [];
    failDecode = false;
    noContext = false;
    noBlob = false;
    // jsdom has no `URL.createObjectURL`, so these are assigned (a spy needs the method to exist).
    URL.createObjectURL = (blob) => {
      const url = `blob:${blob instanceof Blob ? blob.type : "media"}#${String(created.length)}`;
      created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      revoked.push(url);
    };
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 2048;
        naturalHeight = 1360;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(url: string) {
          decodes.push(url);
          queueMicrotask(() => {
            (failDecode ? this.onerror : this.onload)?.();
          });
        }
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      function (this: HTMLCanvasElement) {
        if (noContext) {
          return null;
        }
        const context: Context = {
          calls: [],
          drawn: [],
          drawImage: (...args: unknown[]) => {
            context.calls.push(["drawImage", ...args]);
            context.drawn.push({
              globalAlpha: context["globalAlpha"],
              shadowColor: context["shadowColor"],
              shadowOffsetY: context["shadowOffsetY"],
              shadowBlur: context["shadowBlur"],
            });
          },
          fillRect: (...args: unknown[]) => {
            context.calls.push([
              "fillRect",
              context["globalCompositeOperation"],
              context["fillStyle"],
              ...args,
            ]);
          },
        };
        contexts.set(this, context);
        return context as unknown as CanvasRenderingContext2D;
      },
    );
    HTMLCanvasElement.prototype.toBlob = function (callback, type) {
      callback(noBlob ? null : new Blob(["out"], { type }));
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const svgBlob = (): Blob => new Blob(["<svg/>"], { type: "text/plain" });

  it("draws the tinted wordmark once, with its shadow, at the planned box, and answers a PNG", async () => {
    const fetchImage = vi.fn(() => Promise.resolve(svgBlob()));
    const picture = pngBlob("render");
    const out = await createBrandPicture(fetchImage)({
      picture,
      sign,
      region,
    });
    expect(fetchImage).toHaveBeenCalledWith("/wall/brand/maxmara.svg");
    expect(out.type).toBe("image/png");
    // The SVG is decoded as an SVG image whatever type the server sent.
    expect(decodes).toEqual(["blob:image/png#0", "blob:image/svg+xml#1"]);
    // Every URL made for a decode is let go of again, each once.
    expect(created).toHaveLength(2);
    expect(new Set(created).size).toBe(2);
    expect([...revoked].sort()).toEqual([...created].sort());
    const [main, tint] = [...contexts.entries()].map(([canvas, context]) => ({
      canvas,
      context,
    }));
    expect(main?.canvas.width).toBe(2048);
    expect(main?.canvas.height).toBe(1360);
    expect(tint?.canvas.width).toBe(249);
    expect(tint?.canvas.height).toBe(46);
    // The tint: the SVG, then the ink where it has any.
    expect(tint?.context.calls.map(([name]) => name)).toEqual([
      "drawImage",
      "fillRect",
    ]);
    expect(tint?.context.calls[0]?.slice(2)).toEqual([0, 0, 249, 46]);
    expect(tint?.context.calls[1]).toEqual([
      "fillRect",
      "source-in",
      wordmarkOf("maxmara").ink,
      0,
      0,
      249,
      46,
    ]);
    // The picture, then the tinted wordmark once, with the look.
    expect(main?.context.calls).toHaveLength(2);
    expect(main?.context.calls[0]?.slice(2)).toEqual([0, 0]);
    expect(main?.context.calls[1]?.[1]).toBe(tint?.canvas);
    expect(main?.context.calls[1]?.slice(2)).toEqual([965, 347, 249, 46]);
    const look = main?.context.drawn[1];
    expect(look?.["globalAlpha"]).toBe(0.96);
    expect(look?.["shadowColor"]).toBe("rgba(0, 0, 0, 0.3)");
    expect(look?.["shadowOffsetY"]).toBe(3);
    // A canvas shadow's blur is twice its Gaussian's standard deviation.
    expect(look?.["shadowBlur"]).toBeCloseTo(2 * 3.536, 9);
  });

  it("rejects when the wordmark cannot be fetched", async () => {
    await expect(
      createBrandPicture(() => Promise.resolve(undefined))({
        picture: pngBlob(),
        sign,
        region,
      }),
    ).rejects.toThrow();
  });

  it("rejects when an image cannot be decoded, and lets go of its URL", async () => {
    failDecode = true;
    await expect(
      createBrandPicture(() => Promise.resolve(svgBlob()))({
        picture: pngBlob(),
        sign,
        region,
      }),
    ).rejects.toThrow();
    expect(created).toHaveLength(1);
    expect(revoked).toEqual(created);
  });

  it("rejects when the canvas has no context", async () => {
    noContext = true;
    await expect(
      createBrandPicture(() => Promise.resolve(svgBlob()))({
        picture: pngBlob(),
        sign,
        region,
      }),
    ).rejects.toThrow();
  });

  it("rejects when the canvas cannot be encoded", async () => {
    noBlob = true;
    await expect(
      createBrandPicture(() => Promise.resolve(svgBlob()))({
        picture: pngBlob(),
        sign,
        region,
      }),
    ).rejects.toThrow();
  });
});
