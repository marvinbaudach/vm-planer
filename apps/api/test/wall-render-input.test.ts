import { describe, expect, it } from "vitest";
import { createWallLimiters } from "../src/wall/limiters.ts";
import { fakeImageService } from "./support/fake-image-service.ts";
import {
  gradientPng,
  jpegWithOrientation,
  plainPng,
} from "./support/images.ts";
import {
  LIGHT,
  MODEL_PATH,
  REAL,
  REGION,
  codeOf,
  renderForm,
  setup,
  type Parts,
} from "./support/wall-render.ts";
import {
  countingLimiter,
  refusingLimiter,
  wallHarness,
} from "./support/wall.ts";
import { runJob } from "./support/wall-job.ts";

describe("POST /api/wall/render input checks", () => {
  async function refused(
    parts: Parts | FormData,
    status: number,
    code: string,
  ): Promise<void> {
    const { harness, image } = await setup();
    const body = parts instanceof FormData ? parts : await renderForm(parts);
    const response = await runJob(harness, "render", body);
    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
    expect(image.seen).toHaveLength(0);
  }

  it("refuses a spec that does not name every ref part, or names too many", async () => {
    const ref = await plainPng(20, 20, [1, 2, 3]);
    await refused(
      { refs: [ref], spec: { region: REGION, light: LIGHT, refs: [] } },
      400,
      "invalid_input",
    );
    await refused(
      { spec: { region: REGION, light: LIGHT, refs: ["Coat"] } },
      400,
      "invalid_input",
    );
  });

  it("refuses nine product photos", async () => {
    const ref = await plainPng(20, 20, [1, 2, 3]);
    await refused(
      { refs: Array<Uint8Array>(9).fill(ref) },
      400,
      "invalid_input",
    );
  });

  it("refuses a product photo that is not an image, or not PNG, JPEG or WebP", async () => {
    await refused(
      { refs: [new TextEncoder().encode("<html>")] },
      400,
      "invalid_input",
    );
    const gif = new Uint8Array(
      await (
        await import("sharp")
      )
        .default(await plainPng(10, 10, [1, 2, 3]))
        .gif()
        .toBuffer(),
    );
    await refused({ refs: [gif] }, 400, "invalid_input");
  });

  it("accepts a JPEG product photo and sends it as JPEG", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        refs: [new Uint8Array(await jpegWithOrientation(30, 20, 1))],
        refType: "application/octet-stream",
      }),
    );
    expect(response.status).toBe(200);
    const slots = image
      .to("/files/generate-upload-url")
      .map((entry) => (entry.body as { content_type: string }).content_type);
    expect(slots.filter((type) => type === "image/jpeg")).toHaveLength(1);
  });

  it("refuses a product photo over 2 MB with 413", async () => {
    await refused(
      { refs: [new Uint8Array(2 * 1024 * 1024 + 1)] },
      413,
      "photo_too_large",
    );
  });

  it("refuses a sketch that is missing, a JPEG, or not an image", async () => {
    const form = await renderForm();
    form.delete("sketch");
    await refused(form, 400, "invalid_input");
    await refused(
      { sketch: new Uint8Array(await jpegWithOrientation(30, 20, 1)) },
      400,
      "invalid_input",
    );
    await refused(
      { sketch: new TextEncoder().encode("nope") },
      400,
      "invalid_input",
    );
  });

  it("refuses a photo that is a JPEG or over 2048 px", async () => {
    await refused(
      { photo: new Uint8Array(await jpegWithOrientation(100, 80, 1)) },
      400,
      "invalid_input",
    );
    await refused(
      { photo: await plainPng(2049, 100, [1, 2, 3]) },
      400,
      "invalid_input",
    );
  });

  it("refuses a bad spec: not JSON, a bad region, a bad light, a long note or name", async () => {
    const bad = [
      "{not json",
      { light: LIGHT, refs: [] },
      {
        region: { x: 0.9, y: 0, width: 0.5, height: 0.5 },
        light: LIGHT,
        refs: [],
      },
      { region: REGION, light: { kelvin: 100, intensity: 50 }, refs: [] },
      { region: REGION, light: LIGHT, refs: [], note: "x".repeat(301) },
    ];
    for (const spec of bad) {
      const form = await renderForm();
      form.set("spec", typeof spec === "string" ? spec : JSON.stringify(spec));
      await refused(form, 400, "invalid_input");
    }
    const refPhoto = await plainPng(20, 20, [1, 2, 3]);
    await refused(
      {
        refs: [refPhoto],
        spec: { region: REGION, light: LIGHT, refs: ["x".repeat(101)] },
      },
      400,
      "invalid_input",
    );
  });

  it.each([
    ["none", []],
    ["one", ["a"]],
    ["four of 160 characters", Array<string>(4).fill("c".repeat(160))],
  ])("accepts %s correction(s)", async (_name, corrections) => {
    const { harness } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: { region: REGION, light: LIGHT, refs: [], corrections },
      }),
    );
    expect(response.status).toBe(200);
  });

  it("puts the corrections into the prompt sent to the image model", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: {
          region: REGION,
          light: LIGHT,
          refs: [],
          corrections: ["Hang the coat on the rail."],
        },
      }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    const lines = String(
      (submitted?.body as Record<string, unknown>)["prompt"],
    ).split("\n");
    expect(lines).toContain("- Hang the coat on the rail.");
  });

  it("refuses five corrections, an empty one and one over 160 characters", async () => {
    for (const corrections of [
      Array<string>(5).fill("c"),
      [""],
      ["c".repeat(161)],
      "not a list",
    ]) {
      await refused(
        { spec: { region: REGION, light: LIGHT, refs: [], corrections } },
        400,
        "invalid_input",
      );
    }
  });

  it("takes setup: true and refuses any other value", async () => {
    for (const value of [false, "true", 1, null]) {
      const form = await renderForm();
      form.set(
        "spec",
        JSON.stringify({
          region: REGION,
          light: LIGHT,
          refs: [],
          setup: value,
        }),
      );
      await refused(form, 400, "invalid_input");
    }
    const { harness } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: { region: REGION, light: LIGHT, refs: [], setup: true },
      }),
    );
    expect(response.status).toBe(200);
  });

  it("refuses a missing spec or photo", async () => {
    const noSpec = await renderForm();
    noSpec.delete("spec");
    await refused(noSpec, 400, "invalid_input");
    const noPhoto = await renderForm();
    noPhoto.delete("photo");
    await refused(noPhoto, 400, "invalid_input");
  });

  describe("a file with a valid header but cut-off data", () => {
    const cutOff = (bytes: Uint8Array): Uint8Array =>
      bytes.slice(0, Math.floor(bytes.length * 0.6));

    // The images are decoded after the limiter, so a refused file costs a slot.
    async function refusedCharged(parts: Parts): Promise<void> {
      const image = fakeImageService({
        result: await plainPng(10, 10, [0, 0, 0]),
      });
      const limiter = countingLimiter();
      const harness = wallHarness({
        env: REAL,
        wall: {
          higgsfield: image.client,
          limiters: { ...createWallLimiters(() => 0), render: limiter },
        },
      });
      const response = await runJob(harness, "render", await renderForm(parts));
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe("invalid_input");
      expect(limiter.count()).toBe(1);
      expect(image.seen).toHaveLength(0);
    }

    it("answers 429, not 400, when the limiter refuses: nothing is decoded", async () => {
      const image = fakeImageService({
        result: await plainPng(10, 10, [0, 0, 0]),
      });
      const harness = wallHarness({
        env: REAL,
        wall: {
          higgsfield: image.client,
          limiters: {
            ...createWallLimiters(() => 0),
            render: refusingLimiter(600),
          },
        },
      });
      const sketch = cutOff(await gradientPng(300, 200));
      const response = await runJob(
        harness,
        "render",
        await renderForm({ sketch }),
      );
      expect(response.status).toBe(429);
    });

    it("refuses a truncated sketch after the limiter is charged", async () => {
      const sketch = await gradientPng(300, 200);
      await refusedCharged({ sketch: cutOff(sketch) });
    });

    it("refuses a truncated product photo after the limiter is charged", async () => {
      const png = await gradientPng(100, 100);
      await refusedCharged({ refs: [cutOff(png)] });
      const jpeg = new Uint8Array(await jpegWithOrientation(200, 150, 1));
      await refusedCharged({ refs: [cutOff(jpeg)] });
    });
  });
});
