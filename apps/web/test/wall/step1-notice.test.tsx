import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFixture, type Project } from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import type { WallState } from "../../src/wall/store.ts";
import { exampleOverrides } from "./step2-mount.tsx";
import { createWorld, persist, putGatedProject } from "./world.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step1-notice";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

/**
 * Step 1 of a project that was cleared before and reset since: the example layout, so the rail
 * and the shelf still carry the pieces placed in step 2.
 */
async function mountReset(
  overrides: Partial<Project> = exampleOverrides(),
): Promise<StoreApi<WallState>> {
  const world = createWorld();
  const project = await putGatedProject(world.images, {
    ...overrides,
    clearedPhotoUrl: null,
  });
  persist(world, { step: 1, project });
  const store = world.newStore();
  render(<App store={store} images={world.images} />);
  return store;
}

const statusLines = (): string[] =>
  screen.getAllByRole("status").map(({ textContent }) => textContent);

const choose = async (fixture: string, choice: string): Promise<void> => {
  await userEvent.setup().click(
    within(screen.getByRole("group", { name: fixture })).getByRole("button", {
      name: choice,
    }),
  );
};

const RAIL = "Kleiderstange · Mitte";
const SHELF = "Regal · Mitte";

describe("step 1: a fixture set to Entfernen that carries pieces", () => {
  it("names the pieces that went with it", async () => {
    const store = await mountReset();
    await choose(RAIL, "Entfernen");
    // The example rail holds a coat, a dress and a blazer.
    expect(statusLines()).toContain(
      "Veloursjacke Malbano, Anzugsakko Huge und Anzughose Huge wurden entfernt, weil das Möbel auf «Entfernen» steht.",
    );
    expect(
      store.getState().project.fixtures.some(({ id }) => id === "det-rail"),
    ).toBe(false);
  });

  it("goes with the next change", async () => {
    await mountReset();
    await choose(RAIL, "Entfernen");
    await choose(SHELF, "Entfernen");
    const lines = statusLines();
    expect(lines.join("\n")).not.toContain("Veloursjacke Malbano");
    expect(lines.join("\n")).toContain("weil das Möbel auf «Entfernen» steht.");
    await choose(SHELF, "Behalten");
    expect(statusLines().join("\n")).not.toContain("weil das Möbel");
  });

  it("says nothing when the fixture carries no pieces", async () => {
    const store = await mountReset({
      ...exampleOverrides(),
      fixtures: [
        createFixture({
          id: "det-rail",
          type: "rail",
          origin: "detected",
          x: 0.2,
          width: 0.3,
        }),
      ],
    });
    await choose(RAIL, "Entfernen");
    expect(statusLines().join("\n")).not.toContain("weil das Möbel");
    expect(store.getState().project.fixtures).toHaveLength(0);
  });
});
