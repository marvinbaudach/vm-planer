import { describe, expect, it } from "vitest";
import {
  CLEAR_MODEL_CANDIDATES,
  SEEDANCE_VIDEO,
  VIDEO_MODELS,
  MODELS,
  MODEL_IDS,
  RENDER_MODEL_CANDIDATES,
  isModelId,
  nearestAspectRatio,
  supportsReferenceCount,
} from "../src/higgsfield/models.ts";

const request = {
  prompt: "do it",
  imageUrls: ["https://a/1.png", "https://a/2.png"],
  aspectRatio: 1.5,
};

describe("nearestAspectRatio", () => {
  const allowed = ["1:1", "3:2", "16:9", "9:16"];

  it("returns an exact match", () => {
    expect(nearestAspectRatio(1, allowed)).toBe("1:1");
    expect(nearestAspectRatio(16 / 9, allowed)).toBe("16:9");
  });

  it("picks the nearest on a log scale", () => {
    expect(nearestAspectRatio(1.4, allowed)).toBe("3:2");
    expect(nearestAspectRatio(0.8, allowed)).toBe("1:1");
    expect(nearestAspectRatio(0.4, allowed)).toBe("9:16");
    expect(nearestAspectRatio(5, allowed)).toBe("16:9");
  });

  it("rejects nonsense", () => {
    expect(() => nearestAspectRatio(0, allowed)).toThrow(RangeError);
    expect(() => nearestAspectRatio(Number.NaN, allowed)).toThrow(RangeError);
    expect(() => nearestAspectRatio(1, [])).toThrow(RangeError);
  });
});

describe("body builders", () => {
  it("grok: auto ratio, references in order", () => {
    expect(MODELS["grok-imagine"].path).toBe("xai/grok-imagine-image-2.0");
    expect(MODELS["grok-imagine"].buildBody(request)).toEqual({
      prompt: "do it",
      image_urls: request.imageUrls,
      resolution: "2k",
      aspect_ratio: "auto",
      quality: "medium",
    });
  });

  it("qwen: explicit nearest ratio and no prompt extension", () => {
    const body = MODELS["qwen-edit"].buildBody({
      ...request,
      resolution: "1k",
    });
    expect(MODELS["qwen-edit"].path).toBe("alibaba/qwen-image-3/edit");
    expect(body).toMatchObject({
      aspect_ratio: "3:2",
      prompt_extend: false,
      resolution: "1k",
      image_urls: request.imageUrls,
    });
    expect(body).not.toHaveProperty("quality");
  });

  it("marketing studio: no prompt enhancement, a documented ratio label, the prompt as given", () => {
    expect(MODELS["marketing-studio"].path).toBe("marketing-studio/image");
    expect(MODELS["marketing-studio"].buildBody(request)).toEqual({
      prompt: request.prompt,
      image_urls: request.imageUrls,
      enhance_prompt: false,
      quality: "medium",
      resolution: "2k",
      aspect_ratio: "3:2",
    });
    // "auto" would give a square image, so the label is always one of the documented ones.
    expect(
      MODELS["marketing-studio"].buildBody({ ...request, aspectRatio: 2.9 }),
    ).toMatchObject({ aspect_ratio: "21:9" });
    expect(() =>
      MODELS["marketing-studio"].buildBody({
        ...request,
        prompt: "x".repeat(5001),
      }),
    ).toThrow(RangeError);
  });

  it("enforces reference limits", () => {
    const many = Array.from(
      { length: 4 },
      (_, i) => `https://a/${String(i)}.png`,
    );
    expect(() =>
      MODELS["qwen-edit"].buildBody({ ...request, imageUrls: many }),
    ).toThrow(RangeError);
    expect(() =>
      MODELS["qwen-edit"].buildBody({ ...request, imageUrls: [] }),
    ).toThrow(RangeError);
    expect(
      MODELS["grok-imagine"].buildBody({ ...request, imageUrls: many }),
    ).toBeDefined();
  });

  it("does not hand out its input array", () => {
    const body = MODELS["grok-imagine"].buildBody(request);
    expect(body.image_urls).not.toBe(request.imageUrls);
  });
});

describe("registry", () => {
  it("lists the defaults per stage", () => {
    expect(CLEAR_MODEL_CANDIDATES).toEqual(["qwen-edit", "grok-imagine"]);
    expect(RENDER_MODEL_CANDIDATES).toEqual([
      "grok-imagine",
      "marketing-studio",
      "qwen-edit",
    ]);
    for (const id of MODEL_IDS) expect(MODELS[id].id).toBe(id);
  });

  it("recognises ids and reference capacity", () => {
    expect(isModelId("qwen-edit")).toBe(true);
    expect(isModelId("gpt")).toBe(false);
    expect(supportsReferenceCount("qwen-edit", 3)).toBe(true);
    expect(supportsReferenceCount("qwen-edit", 4)).toBe(false);
    expect(supportsReferenceCount("grok-imagine", 8)).toBe(true);
    expect(supportsReferenceCount("grok-imagine", 10)).toBe(true);
    expect(supportsReferenceCount("grok-imagine", 11)).toBe(false);
    expect(supportsReferenceCount("marketing-studio", 16)).toBe(true);
    expect(supportsReferenceCount("marketing-studio", 17)).toBe(false);
  });
});

describe("the video model", () => {
  const videoRequest = { prompt: "push in", imageUrls: ["https://a/1.png"] };

  it("seedance: the probe's request, 720p and eight seconds without sound", () => {
    expect(SEEDANCE_VIDEO.path).toBe("bytedance/seedance-2.5/image-to-video");
    expect(SEEDANCE_VIDEO.buildBody(videoRequest)).toEqual({
      prompt: "push in",
      image_url: "https://a/1.png",
      duration: 8,
      resolution: "720p",
      generate_audio: false,
    });
  });

  it("takes exactly one image", () => {
    expect(() =>
      SEEDANCE_VIDEO.buildBody({ ...videoRequest, imageUrls: [] }),
    ).toThrow(RangeError);
    expect(() =>
      SEEDANCE_VIDEO.buildBody({
        ...videoRequest,
        imageUrls: ["https://a/1.png", "https://a/2.png"],
      }),
    ).toThrow(RangeError);
  });

  it("refuses an empty prompt", () => {
    expect(() =>
      SEEDANCE_VIDEO.buildBody({ ...videoRequest, prompt: "" }),
    ).toThrow(RangeError);
    expect(
      SEEDANCE_VIDEO.buildBody({ ...videoRequest, prompt: "x" }),
    ).toBeDefined();
  });

  it("is not one of the image models", () => {
    expect(VIDEO_MODELS["seedance-2.5-720p"]).toBe(SEEDANCE_VIDEO);
    expect(MODEL_IDS).not.toContain(SEEDANCE_VIDEO.id);
    expect(Object.values(MODELS).map((spec) => spec.path)).not.toContain(
      SEEDANCE_VIDEO.path,
    );
    expect(CLEAR_MODEL_CANDIDATES).toEqual(["qwen-edit", "grok-imagine"]);
    expect(RENDER_MODEL_CANDIDATES).toEqual([
      "grok-imagine",
      "marketing-studio",
      "qwen-edit",
    ]);
  });
});
