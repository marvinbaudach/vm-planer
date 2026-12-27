import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../src/wall/App.tsx";
import { exampleOverrides } from "./step2-mount.tsx";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:start-over-test";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

async function loadedWorld(): Promise<World> {
  const world = createWorld();
  persist(world, { step: 2, project: await putGatedProject(world.images) });
  return world;
}

const startButton = (): HTMLElement =>
  screen.getByRole("button", { name: "Neu beginnen" });

describe("Neu beginnen", () => {
  it("is not offered while no photo is loaded", () => {
    render(<App store={createWorld().newStore()} />);
    expect(screen.queryByRole("button", { name: "Neu beginnen" })).toBeNull();
  });

  it("is a button of at least 36 px", async () => {
    const world = await loadedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    expect(startButton().className).toContain("min-h-9");
  });

  it("asks before it discards, and Abbrechen keeps everything", async () => {
    const user = userEvent.setup();
    const world = await loadedWorld();
    const store = world.newStore();
    const before = store.getState().project;
    render(<App store={store} images={world.images} />);
    await user.click(startButton());
    expect(screen.getByText("Alles verwerfen?")).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Abbrechen" }),
    );
    await user.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByText("Alles verwerfen?")).toBeNull();
    expect(document.activeElement).toBe(startButton());
    expect(store.getState().project).toBe(before);
    expect(store.getState().step).toBe(2);
    expect(world.images.blobs.size).toBe(2);
  });

  it("Escape cancels and returns the focus to the button", async () => {
    const user = userEvent.setup();
    const world = await loadedWorld();
    const store = world.newStore();
    render(<App store={store} images={world.images} />);
    await user.click(startButton());
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Alles verwerfen?")).toBeNull();
    expect(document.activeElement).toBe(startButton());
    expect(store.getState().project.photoUrl).not.toBeNull();
  });

  it("Escape that cancels the prompt keeps the selection", async () => {
    const user = userEvent.setup();
    const world = createWorld();
    persist(world, {
      step: 2,
      project: await putGatedProject(world.images, exampleOverrides()),
    });
    const store = world.newStore();
    render(<App store={store} images={world.images} />);
    await user.click(
      screen.getByRole("button", {
        name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
      }),
    );
    const selection = store.getState().selection;
    expect(selection).not.toBeNull();
    await user.click(startButton());
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Alles verwerfen?")).toBeNull();
    expect(store.getState().selection).toEqual(selection);
  });

  it("is operable by keyboard alone", async () => {
    const user = userEvent.setup();
    const world = await loadedWorld();
    const store = world.newStore();
    render(<App store={store} images={world.images} />);
    startButton().focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Verwerfen" }),
    );
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(store.getState().project.photoUrl).toBeNull();
    });
  });

  it("Verwerfen empties step 1 and removes both stored photos", async () => {
    const user = userEvent.setup();
    const world = await loadedWorld();
    const store = world.newStore();
    render(<App store={store} images={world.images} />);
    await user.click(startButton());
    await user.click(screen.getByRole("button", { name: "Verwerfen" }));
    const { project, step } = store.getState();
    expect(step).toBe(1);
    expect(project.photoUrl).toBeNull();
    expect(project.clearedPhotoUrl).toBeNull();
    expect(project.region).toBeNull();
    expect(screen.getByText("Noch kein Foto.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Neu beginnen" })).toBeNull();
    expect(screen.queryByText("Alles verwerfen?")).toBeNull();
    await waitFor(() => {
      expect(world.images.blobs.size).toBe(0);
    });
    expect(document.activeElement?.tagName).toBe("MAIN");
  });
});
