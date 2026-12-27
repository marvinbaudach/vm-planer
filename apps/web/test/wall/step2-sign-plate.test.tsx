import type { CollectionId, Sign } from "@vm-planner/wall";
import { collectionById } from "@vm-planner/wall";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { plateInset } from "../../src/wall/brand-plate.ts";
import { exampleOverrides, mountStep2 } from "./step2-mount.tsx";

const SIGN: Sign = { x: 0.4, y: 0.3, size: 0.05, shown: true };

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-sign-plate";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const mount = (collectionId: CollectionId) =>
  mountStep2({ ...exampleOverrides(), sign: SIGN, collectionId });

const signOf = (collectionId: CollectionId): HTMLElement =>
  screen.getByRole("button", {
    name: `Schriftzug «${collectionById(collectionId).brand}»`,
  });

describe("the sign's plate in step 2", () => {
  it.each([["ralphlauren", "rgb(20, 33, 61)"]] as const)(
    "puts %s's wordmark on its plate, which reaches past the sign's box by the plate's inset",
    async (id, colour) => {
      await mount(id);
      const plate = within(signOf(id)).getByTestId("sign-plate");
      expect(plate.style.backgroundColor).toBe(colour);
      const { x, y } = plateInset(collectionById(id).wordmark.aspect);
      expect(Number.parseFloat(plate.style.left)).toBeCloseTo(-x * 100, 3);
      expect(Number.parseFloat(plate.style.top)).toBeCloseTo(-y * 100, 3);
      expect(Number.parseFloat(plate.style.width)).toBeCloseTo(
        (1 + 2 * x) * 100,
        3,
      );
      expect(Number.parseFloat(plate.style.height)).toBeCloseTo(
        (1 + 2 * y) * 100,
        3,
      );
    },
  );

  it("keeps the wordmark in its own ink on top of the plate, and the box the pointer takes the wordmark's", async () => {
    await mount("ralphlauren");
    const button = signOf("ralphlauren");
    const [plate, wordmark] = [...button.children] as HTMLElement[];
    expect(plate?.dataset["testid"]).toBe("sign-plate");
    expect(plate?.classList.contains("pointer-events-none")).toBe(true);
    expect(wordmark?.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(button.dataset["wordmark"]).toBe("/wall/brand/ralphlauren.svg");
  });

  it.each(["boss", "maxmara", "akris"] as const)(
    "gives %s's wordmark no plate: separate letters straight on the wall",
    async (id) => {
      await mount(id);
      expect(within(signOf(id)).queryByTestId("sign-plate")).toBeNull();
    },
  );

  it("sets BOSS's letters in the black of its wordmark file, which shows on the light wall", async () => {
    await mount("boss");
    const [wordmark] = [...signOf("boss").children] as HTMLElement[];
    expect(wordmark?.style.backgroundColor).toBe("rgb(17, 17, 17)");
  });
});
