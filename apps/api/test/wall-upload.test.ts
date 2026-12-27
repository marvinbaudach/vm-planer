import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { WallError, wallErrorResponse } from "../src/wall/errors.ts";
import {
  assertWorkingPhoto,
  detectedPart,
  photoPart,
  readForm,
  regionPart,
  wallBodyLimit,
} from "../src/wall/upload.ts";
import { formOf, jpegWithOrientation, plainPng } from "./support/images.ts";

const REGION = JSON.stringify({ x: 0.1, y: 0.2, width: 0.5, height: 0.4 });
const MAX_FILE = 1000;

/** One route that runs every part reader and echoes what it read. */
function probeApp(): Hono {
  const app = new Hono();
  app.onError((error, c) =>
    error instanceof WallError
      ? wallErrorResponse(c, error)
      : c.text("unexpected", 500),
  );
  app.post("/read", wallBodyLimit(MAX_FILE), async (c) => {
    const form = await readForm(c);
    const photo = photoPart(form, MAX_FILE);
    return c.json({
      size: photo.size,
      region: regionPart(form),
      detected: detectedPart(form),
    });
  });
  return app;
}

async function post(
  body: FormData | string,
  headers?: Record<string, string>,
): Promise<Response> {
  return probeApp().request("/read", { method: "POST", body, headers });
}

async function codeOf(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

const bytes = new Uint8Array([1, 2, 3]);
const valid = { photo: bytes, region: REGION, detected: "[]" };

describe("the wall parts", () => {
  it("reads photo, region and detected", async () => {
    const detected = [{ type: "rail", x: 0.1, width: 0.3, keep: true }];
    const response = await post(
      formOf({ ...valid, detected: JSON.stringify(detected) }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      size: 3,
      region: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
      detected,
    });
  });

  it("ignores an id the page sends along", async () => {
    const detected = [{ id: "d1", type: "shelf", x: 0, width: 1, keep: false }];
    const response = await post(
      formOf({ ...valid, detected: JSON.stringify(detected) }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      detected: [{ type: "shelf", x: 0, width: 1, keep: false }],
    });
  });

  it.each([
    ["no photo", { ...valid, photo: undefined }],
    ["a photo that is text", { ...valid, photo: "not a file" }],
    ["no region", { ...valid, region: undefined }],
    ["a region that is not JSON", { ...valid, region: "{" }],
    [
      "a region outside the photo",
      {
        ...valid,
        region: JSON.stringify({ x: 0.8, y: 0, width: 0.5, height: 1 }),
      },
    ],
    ["no detected", { ...valid, detected: undefined }],
    ["a detected that is not a list", { ...valid, detected: "{}" }],
    [
      "an unknown fixture type",
      {
        ...valid,
        detected: JSON.stringify([
          { type: "sofa", x: 0, width: 0.1, keep: true },
        ]),
      },
    ],
    [
      "a missing keep",
      {
        ...valid,
        detected: JSON.stringify([{ type: "rail", x: 0, width: 0.1 }]),
      },
    ],
    [
      "more than eight entries",
      {
        ...valid,
        detected: JSON.stringify(
          Array.from({ length: 9 }, () => ({
            type: "rail",
            x: 0,
            width: 0.1,
            keep: true,
          })),
        ),
      },
    ],
  ])("answers invalid_input for %s", async (_name, parts) => {
    const response = await post(formOf(parts));
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
  });

  it("answers invalid_input for a body that is not multipart", async () => {
    const response = await post(JSON.stringify(valid), {
      "Content-Type": "application/json",
    });
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
  });

  it("answers invalid_input for a multipart body without a boundary", async () => {
    const response = await post("garbage", {
      "Content-Type": "multipart/form-data",
    });
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
  });

  it("answers photo_too_large for a file over the limit", async () => {
    const response = await post(
      formOf({ ...valid, photo: new Uint8Array(MAX_FILE + 1) }),
    );
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("photo_too_large");
  });

  it("answers photo_too_large for a body far over the limit", async () => {
    const response = await post(
      formOf({ ...valid, photo: new Uint8Array(200_000) }),
    );
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("photo_too_large");
  });
});

describe("assertWorkingPhoto", () => {
  async function code(bytesToCheck: Uint8Array): Promise<string | undefined> {
    try {
      await assertWorkingPhoto(bytesToCheck);
    } catch (error) {
      if (error instanceof WallError) return error.code;
      throw error;
    }
    return undefined;
  }

  it("accepts a PNG of 2048 px on its longer side", async () => {
    expect(await code(await plainPng(2048, 1360, [1, 2, 3]))).toBeUndefined();
  });

  it("refuses a PNG with a side above 2048 px", async () => {
    expect(await code(await plainPng(2049, 100, [1, 2, 3]))).toBe(
      "invalid_input",
    );
    expect(await code(await plainPng(100, 2049, [1, 2, 3]))).toBe(
      "invalid_input",
    );
  });

  it("refuses a JPEG", async () => {
    expect(await code(await jpegWithOrientation(100, 80, 1))).toBe(
      "invalid_input",
    );
  });

  it("refuses bytes that are no image", async () => {
    expect(await code(new Uint8Array([1, 2, 3]))).toBe("invalid_input");
  });
});
