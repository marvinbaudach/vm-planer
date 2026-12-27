import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { embedFrame } from "../src/segment/embed.ts";
import { formOf } from "./support/images.ts";
import { fakeSessions } from "./support/fake-sessions.ts";
import { scriptedModel } from "./support/scripted-model.ts";
import { wallHarness } from "./support/wall.ts";

const FULL = { x: 0, y: 0, width: 1, height: 1 };
const STORED = { width: 30, height: 20 };
const RED = { r: 220, g: 30, b: 30 };
const BLUE = { r: 30, g: 30, b: 220 };

/**
 * Stored 30 x 20 with the left half red and the right half blue, carrying the
 * EXIF orientation tag. Every orientation from 5 to 8 shows it as 20 x 30; the
 * red half ends up on top for 5 and 6 and at the bottom for 7 and 8.
 */
async function tagged(
  orientation: number,
  format: "png" | "jpeg",
): Promise<Buffer> {
  const half = (background: typeof RED): Promise<Buffer> =>
    sharp({
      create: {
        width: STORED.width / 2,
        height: STORED.height,
        channels: 3,
        background,
      },
    })
      .png()
      .toBuffer();
  const image = sharp({
    create: { ...STORED, channels: 3, background: BLUE },
  })
    .composite([{ input: await half(RED), left: 0, top: 0 }])
    .withMetadata({ orientation });
  const bytes = await (
    format === "png" ? image.png() : image.jpeg({ quality: 100 })
  ).toBuffer();
  // The fixture is worthless if the tag did not survive.
  expect((await sharp(bytes).metadata()).orientation).toBe(orientation);
  return bytes;
}

type Pixels = {
  width: number;
  height: number;
  at: (fx: number, fy: number) => readonly number[];
};

/** RGB at a fractional position of an image given as raw RGB. */
function pixels(
  data: ArrayLike<number>,
  width: number,
  height: number,
): Pixels {
  return {
    width,
    height,
    at: (fx, fy) => {
      const x = Math.min(width - 1, Math.floor(fx * width));
      const y = Math.min(height - 1, Math.floor(fy * height));
      const from = (y * width + x) * 3;
      return [data[from] ?? 0, data[from + 1] ?? 0, data[from + 2] ?? 0];
    },
  };
}

const isRed = (rgb: readonly number[]): boolean =>
  (rgb[0] ?? 0) > 150 && (rgb[2] ?? 255) < 100;
const isBlue = (rgb: readonly number[]): boolean =>
  (rgb[2] ?? 0) > 150 && (rgb[0] ?? 255) < 100;

const CASES = [
  { orientation: 5, format: "png", redOnTop: true },
  { orientation: 6, format: "png", redOnTop: true },
  { orientation: 7, format: "png", redOnTop: false },
  { orientation: 8, format: "png", redOnTop: false },
  { orientation: 6, format: "jpeg", redOnTop: true },
] as const;

describe.each(CASES)(
  "a $format photo with EXIF orientation $orientation",
  ({ orientation, format, redOnTop }) => {
    const top = redOnTop ? isRed : isBlue;
    const bottom = redOnTop ? isBlue : isRed;

    it("is embedded as the displayed image, in the displayed frame", async () => {
      const fake = fakeSessions();
      const embedding = await embedFrame(
        fake.sessions,
        await tagged(orientation, format),
        FULL,
      );
      // Displayed 20 x 30: portrait, so the height is the encoder's long side.
      expect(embedding.height).toBeGreaterThan(embedding.width);
      const input = fake.encoderFeeds[0]?.["input_image"];
      expect(input?.dims).toEqual([embedding.height, embedding.width, 3]);
      const shown = pixels(
        input?.data ?? [],
        embedding.width,
        embedding.height,
      );
      expect(top(shown.at(0.5, 0.1))).toBe(true);
      expect(bottom(shown.at(0.5, 0.9))).toBe(true);
    });

    it("crops the frame from the displayed image", async () => {
      const fake = fakeSessions();
      // The upper third of what is displayed: one colour only.
      const embedding = await embedFrame(
        fake.sessions,
        await tagged(orientation, format),
        { x: 0, y: 0, width: 1, height: 0.3 },
      );
      expect(embedding.width).toBeGreaterThan(embedding.height);
      const input = fake.encoderFeeds[0]?.["input_image"];
      const shown = pixels(
        input?.data ?? [],
        embedding.width,
        embedding.height,
      );
      expect(top(shown.at(0.5, 0.5))).toBe(true);
      expect(top(shown.at(0.05, 0.05))).toBe(true);
      expect(top(shown.at(0.95, 0.95))).toBe(true);
    });

    // The route only takes PNGs (`assertWorkingPhoto`), so a JPEG is refused before any decoding.
    it.skipIf(format !== "png")(
      "is shown to the detect model as the displayed image",
      async () => {
        const model = scriptedModel([{ toolInput: { fixtures: [] } }]);
        const harness = wallHarness({ model });
        const response = await harness.post(
          "detect",
          formOf({
            photo: await tagged(orientation, format),
            region: JSON.stringify(FULL),
          }),
        );
        const message = model.requests[0]?.messages[0];
        if (message?.role !== "user" || message.image === undefined) {
          throw new Error(
            `expected an image, the route said ${String(response.status)}`,
          );
        }
        const { data, info } = await sharp(
          Buffer.from(message.image.base64, "base64"),
        )
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        expect([info.width, info.height]).toEqual([20, 30]);
        const shown = pixels(data, info.width, info.height);
        expect(top(shown.at(0.5, 0.1))).toBe(true);
        expect(bottom(shown.at(0.5, 0.9))).toBe(true);
      },
    );
  },
);
