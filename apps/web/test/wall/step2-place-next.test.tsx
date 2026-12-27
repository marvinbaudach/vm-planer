import { createFixture, type Fixture } from "@vm-planner/wall";
import { cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";
import { COLLECTION } from "./test-collection.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-place-next";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const rail = (
  columns: number,
  width: number,
  id = "rail-1",
  x = 0.1,
): Fixture => ({
  ...createFixture({ id, type: "rail", origin: "added", x, width }),
  columns,
  slots: Array.from({ length: columns }, () => null),
});

const tile = (name: RegExp): HTMLElement =>
  within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name });

const placed = (
  store: Awaited<ReturnType<typeof mountStep2>>["store"],
): readonly (string | null)[] =>
  store
    .getState()
    .project.fixtures.flatMap((fixture) => fixture.slots)
    .map((slot) => slot?.productId ?? null);

describe("step 2: a click on a product always places it", () => {
  it("fills eight slots across two rails with eight clicks and takes them back with Ctrl+Z", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2({
      fixtures: [rail(6, 0.6), rail(2, 0.2, "rail-2", 0.75)],
    });
    const names = COLLECTION.map(({ name }) => new RegExp(`^${name}`));
    for (const name of names) {
      await user.click(tile(name));
    }
    expect(placed(store)).toEqual(COLLECTION.map(({ id }) => id));
    for (let step = 0; step < names.length; step += 1) {
      await user.keyboard("{Control>}z{/Control}");
    }
    expect(placed(store)).toEqual(names.map(() => null));
  });

  it("shows the ghost on the slot the click will take, with nothing selected", async () => {
    const user = userEvent.setup();
    await mountStep2({ fixtures: [rail(4, 0.4)] });
    await user.click(tile(/^Hemd Hank/));
    await user.click(tile(/^Hemd Hank/));
    await user.hover(tile(/^Veloursjacke Malbano/));
    const ghosts = document.querySelectorAll('[data-ware="ghost"]');
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]?.closest("[data-slot]")?.getAttribute("aria-label")).toBe(
      "Kleiderstange, Abschnitt 3: leer",
    );
    await user.unhover(tile(/^Veloursjacke Malbano/));
    expect(document.querySelectorAll('[data-ware="ghost"]')).toHaveLength(0);
  });

  it("says so when the wall has no free slot for it", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2({ fixtures: [rail(2, 0.3)] });
    await user.click(tile(/^Hemd Hank/));
    await user.click(tile(/^Hemd Hank/));
    // A selected slot takes the click as it always did; with none selected the wall is full.
    await user.keyboard("{Escape}");
    await user.click(tile(/^Veloursjacke Malbano/));
    expect(
      inMain().getByText(
        "Kein freier Platz für Veloursjacke Malbano. Ein Möbel hinzufügen oder einen Platz leeren.",
      ),
    ).toBeTruthy();
    expect(placed(store)).toEqual(["boss-shirt", "boss-shirt"]);
  });
});
