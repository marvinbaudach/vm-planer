import { describe, expect, it } from "vitest";
import { MODELS } from "../src/higgsfield/models.ts";
import { RENDER_MODEL } from "../src/wall/config.ts";
import { WallError } from "../src/wall/errors.ts";
import { finishRender, startRender } from "../src/wall/render.ts";
import { fakeImageService } from "./support/fake-image-service.ts";
import { gradientPng, plainPng } from "./support/images.ts";
import { HEIGHT, LIGHT, REGION, WIDTH } from "./support/wall-render.ts";

const PNG = "image/png";

async function renderWith(refCount: number, model?: "qwen-edit") {
  const image = fakeImageService({
    result: await plainPng(300, 200, [0, 0, 0]),
  });
  const ref = { bytes: await plainPng(20, 20, [1, 2, 3]), contentType: PNG };
  const photo = await gradientPng(WIDTH, HEIGHT);
  const spec = {
    region: REGION,
    light: LIGHT,
    refs: Array<string>(refCount).fill("Product"),
  };
  const signal = new AbortController().signal;
  const outcome = startRender(
    photo,
    await plainPng(300, 200, [10, 200, 10]),
    Array<typeof ref>(refCount).fill(ref),
    spec,
    {
      client: image.client,
      newIdempotencyKey: () => "key-1",
      signal,
      ...(model === undefined ? {} : { model }),
    },
  ).then((jobId) =>
    finishRender(jobId, photo, spec, {
      client: image.client,
      signal,
      downloadOptions: image.downloadOptions,
    }),
  );
  return { image, outcome };
}

describe("startRender and finishRender and the model's reference limit", () => {
  it("fits the most images the render ever sends (crop, sketch, six products)", () => {
    expect(2 + 6).toBeLessThanOrEqual(MODELS[RENDER_MODEL].maxReferenceImages);
  });

  it("refuses with not_configured before any upload when the model takes fewer images than the render sends", async () => {
    // qwen-edit takes three images; crop + sketch + two products is four.
    const { image, outcome } = await renderWith(2, "qwen-edit");
    await expect(outcome).rejects.toSatisfy(
      (error) => error instanceof WallError && error.code === "not_configured",
    );
    expect(image.seen).toHaveLength(0);
  });

  it("runs with the render model and the most product photos", async () => {
    const { image, outcome } = await renderWith(6);
    await expect(outcome).resolves.toBeDefined();
    expect(image.to("/put")).toHaveLength(8);
  });
});
