import { describe, expect, it } from "vitest";
import { heldAndWinning } from "../src/wall/clear-keep.ts";
import type { DetectedInput } from "../src/wall/upload.ts";

/** A frame at (200, 100), 1000 x 500, in a 2000 x 1000 photo. */
const FRAME = { left: 200, top: 100, width: 1000, height: 500 };
const PHOTO = { width: 2000, height: 1000 };

const entry = (overrides: Partial<DetectedInput> = {}): DetectedInput => ({
  type: "rail",
  x: 0.2,
  width: 0.3,
  y: 0.2,
  height: 0.4,
  keep: true,
  empty: true,
  ...overrides,
});

/** The entry without the given keys (a key that is absent, not `undefined`). */
const without = (
  source: DetectedInput,
  ...keys: readonly (keyof DetectedInput)[]
): DetectedInput =>
  Object.fromEntries(
    Object.entries(source).filter(
      ([key]) => !keys.includes(key as keyof DetectedInput),
    ),
  ) as DetectedInput;

describe("heldAndWinning", () => {
  it("holds a kept, empty entry with a box, grown by 2 % of the frame on each side", () => {
    const { held, winning } = heldAndWinning([entry()], FRAME, PHOTO);
    // Box: x 400..700, y 200..400; pad 20 px across, 10 px down.
    expect(held).toEqual([{ left: 380, top: 190, width: 340, height: 220 }]);
    expect(winning).toEqual([]);
  });

  it("is neither held nor winning for a kept, empty entry without a vertical extent", () => {
    const bare = without(entry(), "y", "height");
    expect(heldAndWinning([bare], FRAME, PHOTO)).toEqual({
      held: [],
      winning: [],
    });
    const onlyY = without(entry(), "height");
    expect(heldAndWinning([onlyY], FRAME, PHOTO)).toEqual({
      held: [],
      winning: [],
    });
  });

  it("makes an entry that is not kept winning with its own box", () => {
    const { held, winning } = heldAndWinning(
      [entry({ keep: false })],
      FRAME,
      PHOTO,
    );
    expect(held).toEqual([]);
    expect(winning).toEqual([{ left: 400, top: 200, width: 300, height: 200 }]);
  });

  it("makes an entry that is not reported empty winning, also when the flag is false or absent", () => {
    const unknown = without(entry(), "empty");
    const { held, winning } = heldAndWinning(
      [entry({ empty: false }), unknown],
      FRAME,
      PHOTO,
    );
    expect(held).toEqual([]);
    expect(winning).toEqual([
      { left: 400, top: 200, width: 300, height: 200 },
      { left: 400, top: 200, width: 300, height: 200 },
    ]);
  });

  it("lets a winning entry without a box cover the frame's full height", () => {
    const bare = without(entry({ keep: false }), "y", "height");
    expect(heldAndWinning([bare], FRAME, PHOTO).winning).toEqual([
      { left: 400, top: 100, width: 300, height: 500 },
    ]);
  });

  it("maps the boxes through the frame's rectangle, not the photo's", () => {
    const { held } = heldAndWinning(
      [entry({ x: 0, width: 1, y: 0, height: 1 })],
      FRAME,
      PHOTO,
    );
    // Grown past the frame by the pad, still inside the photo.
    expect(held).toEqual([{ left: 180, top: 90, width: 1040, height: 520 }]);
  });

  it("cuts a grown box to the photo and rounds outwards", () => {
    const frame = { left: 0, top: 0, width: 333, height: 333 };
    const { held } = heldAndWinning(
      [entry({ x: 0, width: 0.5, y: 0, height: 0.5 })],
      frame,
      { width: 333, height: 333 },
    );
    expect(held).toEqual([{ left: 0, top: 0, width: 174, height: 174 }]);
  });
});
