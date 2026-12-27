import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createWallLimiters } from "../src/wall/limiters.ts";
import { formOf, jpegWithOrientation, plainPng } from "./support/images.ts";
import { refusingLimiter, wallHarness } from "./support/wall.ts";

const MEGAPIXEL_SIDE = 1000;

async function sizeOf(response: Response): Promise<{
  width: number;
  height: number;
  format: string | undefined;
}> {
  const meta = await sharp(
    new Uint8Array(await response.arrayBuffer()),
  ).metadata();
  return { width: meta.width, height: meta.height, format: meta.format };
}

async function codeOf(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

describe("POST /api/wall/photo", () => {
  const { post } = wallHarness();

  it("returns the working photo as image/png", async () => {
    const response = await post(
      "photo",
      formOf({ photo: await plainPng(300, 200, [10, 20, 30]) }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await sizeOf(response)).toEqual({
      width: 300,
      height: 200,
      format: "png",
    });
  });

  it("applies the EXIF rotation: orientation 6 swaps the sides", async () => {
    const response = await post(
      "photo",
      formOf({ photo: await jpegWithOrientation(400, 300, 6) }, "image/jpeg"),
    );
    expect(response.status).toBe(200);
    expect(await sizeOf(response)).toEqual({
      width: 300,
      height: 400,
      format: "png",
    });
  });

  it("brings 4000 x 3000 down to 2048 x 1536", async () => {
    const response = await post(
      "photo",
      formOf({ photo: await jpegWithOrientation(4000, 3000, 1) }, "image/jpeg"),
    );
    expect(response.status).toBe(200);
    expect(await sizeOf(response)).toMatchObject({ width: 2048, height: 1536 });
  });

  it("never enlarges: 800 x 600 stays 800 x 600", async () => {
    const response = await post(
      "photo",
      formOf({ photo: await jpegWithOrientation(800, 600, 1) }, "image/jpeg"),
    );
    expect(response.status).toBe(200);
    expect(await sizeOf(response)).toMatchObject({ width: 800, height: 600 });
  });

  it("answers 415 unsupported_photo for a text file", async () => {
    const response = await post(
      "photo",
      formOf(
        { photo: new TextEncoder().encode("hello, not a photo") },
        "text/plain",
      ),
    );
    expect(response.status).toBe(415);
    expect(await codeOf(response)).toBe("unsupported_photo");
  });

  it("answers 415 unsupported_photo for a WebP", async () => {
    const webp = await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#888" },
    })
      .webp()
      .toBuffer();
    const response = await post("photo", formOf({ photo: webp }, "image/webp"));
    expect(response.status).toBe(415);
    expect(await codeOf(response)).toBe("unsupported_photo");
  });

  it("answers 413 photo_too_large for more than 25 megapixels", async () => {
    const response = await post(
      "photo",
      formOf({
        photo: await plainPng(
          6 * MEGAPIXEL_SIDE,
          5 * MEGAPIXEL_SIDE,
          [1, 2, 3],
        ),
      }),
    );
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("photo_too_large");
  });

  it("answers 413 and not 415 for a JPEG above sharp's own 40 megapixels", async () => {
    const response = await post(
      "photo",
      formOf(
        {
          photo: await jpegWithOrientation(
            8 * MEGAPIXEL_SIDE,
            7 * MEGAPIXEL_SIDE,
            1,
          ),
        },
        "image/jpeg",
      ),
    );
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("photo_too_large");
  });

  it("answers 413 photo_too_large for a file over 20 MiB", async () => {
    const response = await post(
      "photo",
      formOf({ photo: new Uint8Array(20 * 1024 * 1024 + 1) }),
    );
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("photo_too_large");
  });

  it("answers 400 invalid_input without a photo part", async () => {
    const response = await post("photo", formOf({ other: "x" }));
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
  });

  it("answers 401 without the cookie, even with a body over the limit", async () => {
    const response = await post(
      "photo",
      formOf({ photo: new Uint8Array(21 * 1024 * 1024) }),
      { cookie: null },
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "unauthorized", message: "Access by link only." },
    });
  });

  it("answers 401 for a wrong cookie", async () => {
    const response = await post("photo", formOf({ photo: new Uint8Array(3) }), {
      cookie: "vm_access=wrong",
    });
    expect(response.status).toBe(401);
  });
});

describe("the photo limiter", () => {
  it("refuses with 429, retryAfterSeconds and Retry-After", async () => {
    const harness = wallHarness({
      wall: {
        limiters: {
          ...createWallLimiters(() => 0),
          photo: refusingLimiter(1800),
        },
      },
    });
    const response = await harness.post(
      "photo",
      formOf({ photo: await plainPng(20, 20, [1, 2, 3]) }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("1800");
    expect(await response.json()).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests.",
        retryAfterSeconds: 1800,
      },
    });
  });

  it("does not count an upload that is refused before the limiter", async () => {
    let admitted = 0;
    const harness = wallHarness({
      wall: {
        limiters: {
          ...createWallLimiters(() => 0),
          photo: {
            admit: () => {
              admitted += 1;
              return { allowed: true };
            },
            peek: () => ({ allowed: true }),
          },
        },
      },
    });
    await harness.post("photo", formOf({ photo: new Uint8Array([1, 2, 3]) }));
    expect(admitted).toBe(0);
    await harness.post(
      "photo",
      formOf({ photo: await plainPng(20, 20, [1, 2, 3]) }),
    );
    expect(admitted).toBe(1);
  });
});
