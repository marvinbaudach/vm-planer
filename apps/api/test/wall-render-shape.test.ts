import { describe, expect, it } from "vitest";
import { fakeImageService } from "./support/fake-image-service.ts";
import { gradientPng, plainPng, rgba } from "./support/images.ts";
import { wallHarness } from "./support/wall.ts";
import {
  HEIGHT,
  LIGHT,
  REGION,
  RESULT_COLOUR,
  SKETCH_COLOUR,
  WIDTH,
  pixelOf,
  renderForm,
  setup,
} from "./support/wall-render.ts";
import { runJob } from "./support/wall-job.ts";

// The frame is 450..750 across and 300..500 down; the shape cuts out its lower left half-quarter
// (x 450..600, y 400..500).
const SHAPED = {
  ...REGION,
  shape: [
    [0.375, 0.375],
    [0.625, 0.375],
    [0.625, 0.625],
    [0.5, 0.625],
    [0.5, 0.5],
    [0.375, 0.5],
  ],
};

const shapedForm = async (photo: Uint8Array) =>
  renderForm({ photo, spec: { region: SHAPED, light: LIGHT, refs: [] } });

describe("POST /api/wall/render with a shaped frame", () => {
  it("pastes the fake sketch only inside the shape", async () => {
    const harness = wallHarness({
      wall: {
        higgsfield: fakeImageService({
          result: await plainPng(10, 10, [0, 0, 0]),
        }).client,
      },
    });
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(harness, "render", await shapedForm(photo));
    expect(response.status).toBe(200);
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    expect(pixelOf(out, 700, 350)).toEqual([...SKETCH_COLOUR, 255]);
    expect(pixelOf(out, 700, 450)).toEqual([...SKETCH_COLOUR, 255]);
    expect(pixelOf(out, 500, 450)).toEqual(pixelOf(input, 500, 450));
    expect(pixelOf(out, 599, 499)).toEqual(pixelOf(input, 599, 499));
  });

  it("lays the model's result in through the shape", async () => {
    const { harness } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(harness, "render", await shapedForm(photo));
    expect(response.status).toBe(200);
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    expect(pixelOf(out, 700, 350)).toEqual([...RESULT_COLOUR, 255]);
    expect(pixelOf(out, 700, 450)).toEqual([...RESULT_COLOUR, 255]);
    // The margin beside the shape's right side is the render's, as without a shape.
    expect(pixelOf(out, 760, 450)).toEqual([...RESULT_COLOUR, 255]);
    // The cut-out and the margin below it keep the photo.
    expect(pixelOf(out, 500, 450)).toEqual(pixelOf(input, 500, 450));
    expect(pixelOf(out, 500, 520)).toEqual(pixelOf(input, 500, 520));
  });

  it("answers 400 for a shape that does not fit the frame", async () => {
    const { harness } = await setup();
    const bad = { ...SHAPED, width: 0.2 };
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        photo: await plainPng(WIDTH, HEIGHT, [1, 2, 3]),
        spec: { region: bad, light: LIGHT, refs: [] },
      }),
    );
    expect(response.status).toBe(400);
  });
});
