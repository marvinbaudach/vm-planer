import type { RenderVersion } from "@vm-planner/wall";
import { createFixture, placeProduct } from "@vm-planner/wall";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../src/wall/App.tsx";
import { pngBlob } from "./fake-api.ts";
import { inMain, inSidebar } from "./step3-mount.tsx";
import { createWorld, persist, putGatedProject } from "./world.ts";

afterEach(cleanup);

const addedRail = () =>
  createFixture({
    id: "new-rail",
    type: "rail",
    origin: "added",
    x: 0.12,
    width: 0.28,
    depth: "front",
  });

/** The app on step 3 with an added rail and one version, rendered with or without a product. */
async function mount(stocked = false) {
  URL.createObjectURL = () => "blob:setup-screen";
  URL.revokeObjectURL = () => undefined;
  const world = createWorld();
  const rail = stocked
    ? placeProduct(addedRail(), 0, "boss-suede-jacket")
    : addedRail();
  const version: RenderVersion = {
    id: "v1",
    createdAt: "2026-11-29T10:00:00.000Z",
    imageUrl: await world.images.put(pngBlob("render")),
    snapshot: { fixtures: [rail], light: { kelvin: 3000, intensity: 60 } },
  };
  const project = await putGatedProject(world.images, {
    fixtures: [addedRail()],
    versions: [version],
  });
  persist(world, { step: 3, project });
  const store = world.newStore();
  render(<App store={store} images={world.images} />);
  return { world, store };
}

describe("step 3 with only an added fixture", () => {
  it("names the button «Aufbau rendern» and sends setup with the hint", async () => {
    const user = userEvent.setup();
    const { world, store } = await mount();
    const field = inSidebar().getByRole("textbox", {
      name: "Hinweis fürs Rendering",
    });
    await user.type(field, "Rail turned");
    expect(store.getState().renderNote).toBe("Rail turned");
    expect(inSidebar().getByText("11 / 300")).toBeTruthy();
    await user.click(
      inSidebar().getByRole("button", { name: "Aufbau rendern" }),
    );
    await waitFor(() => {
      expect(world.api.renderCalls).toHaveLength(1);
    });
    expect(world.api.renderCalls[0]).toMatchObject({
      setup: true,
      note: "Rail turned",
    });
    expect(inSidebar().queryByRole("button", { name: "Rendern" })).toBeNull();
  });

  it("reads «Aufbau, ohne Ware» for a version without products", async () => {
    await mount();
    const list = inSidebar().getByRole("list", { name: "Versionen" });
    expect(
      within(list).getByText("Aufbau, ohne Ware · 3000 K · 60 %"),
    ).toBeTruthy();
  });

  it("asks before adopting, and adopts into step 2 on «Übernehmen»", async () => {
    const user = userEvent.setup();
    const { store } = await mount();
    await user.click(
      inSidebar().getByRole("button", { name: "Als Grundlage übernehmen" }),
    );
    expect(inSidebar().getByText("Als Grundlage übernehmen?")).toBeTruthy();
    expect(
      inSidebar().getByText(
        "Das Rendering wird zum Foto. Das bisherige Foto und alle Renderings werden entfernt.",
      ),
    ).toBeTruthy();
    await user.click(inSidebar().getByRole("button", { name: "Abbrechen" }));
    expect(store.getState().step).toBe(3);
    expect(store.getState().project.versions).toHaveLength(1);
    await user.click(
      inSidebar().getByRole("button", { name: "Als Grundlage übernehmen" }),
    );
    await user.click(inSidebar().getByRole("button", { name: "Übernehmen" }));
    await waitFor(() => {
      expect(store.getState().step).toBe(2);
    });
    expect(store.getState().project.versions).toEqual([]);
    expect(inMain().queryByAltText("Render des Aufbaus")).toBeNull();
  });

  it("offers no stocking guide for a setup version", async () => {
    await mount();
    expect(
      inSidebar().getByRole("button", { name: "Als Grundlage übernehmen" }),
    ).toBeTruthy();
    expect(
      inSidebar().queryByRole("button", { name: "Bestückungsanleitung" }),
    ).toBeNull();
  });

  it("offers no adopting for a version that carries products", async () => {
    await mount(true);
    expect(
      inSidebar().getByRole("button", { name: "Bestückungsanleitung" }),
    ).toBeTruthy();
    expect(
      inSidebar().queryByRole("button", { name: "Als Grundlage übernehmen" }),
    ).toBeNull();
    expect(
      inSidebar().getByText("1 Möbel, 3 Teile · 3000 K · 60 %"),
    ).toBeTruthy();
  });
});
