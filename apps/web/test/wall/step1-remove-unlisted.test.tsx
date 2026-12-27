import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createWorld, persist, putGatedProject } from "./world.ts";
import {
  button,
  drawFrame,
  installBrowserStubs,
  mount,
  photoAndFrame,
  photoImage,
  upload,
} from "./step1-mount.tsx";

installBrowserStubs();

const SWITCH = "Auch alles Übrige im Rahmen entfernen";
const OFF_LINE = "Aus: Nur die Ware wird entfernt, Möbel und Deko bleiben.";
const LEGEND_OFF = "Auch die Ware im Rahmen wird entfernt.";
const LEGEND_ON = "Auch Ware und alles Übrige im Rahmen wird entfernt.";

const checkbox = (): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>("checkbox", { name: new RegExp(SWITCH) });

describe("step 1: remove everything unlisted", () => {
  it("is off by default and says that only the merchandise goes", async () => {
    await photoAndFrame();
    expect(checkbox().checked).toBe(false);
    expect(screen.getByText(OFF_LINE)).toBeTruthy();
    expect(
      screen.getByText("Nur die Ware wird entfernt, alle 2 Möbel bleiben."),
    ).toBeTruthy();
    expect(screen.getByText(LEGEND_OFF)).toBeTruthy();
    expect(screen.queryByText(LEGEND_ON)).toBeNull();
  });

  it("follows the mode in every text once it is switched on", async () => {
    await photoAndFrame();
    await userEvent.setup().click(checkbox());
    expect(checkbox().checked).toBe(true);
    expect(
      screen.getByText("An: Auch was nicht in der Liste steht, wird entfernt."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "2 Möbel bleiben, Ware und alles Übrige im Rahmen werden entfernt.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(LEGEND_ON)).toBeTruthy();
    expect(screen.queryByText(LEGEND_OFF)).toBeNull();
    expect(screen.queryByText(OFF_LINE)).toBeNull();
  });

  it("follows the mode when nothing was detected", async () => {
    mount({ detect: () => Promise.resolve({ ok: true, value: [] }) });
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    drawFrame();
    await screen.findByText("Nichts erkannt, Möbel von Hand hinzufügen.");
    expect(
      screen.getAllByText(/Nur die Ware wird entfernt, Möbel und Deko bleiben/)
        .length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Nichts erkannt: nur die Ware wird/)).toBeTruthy();
    await userEvent.setup().click(checkbox());
    expect(screen.getByText("Alles im Rahmen wird entfernt.")).toBeTruthy();
    expect(
      screen.getByText(/Nichts erkannt: alles im Rahmen wird entfernt/),
    ).toBeTruthy();
  });

  it("sends removeUnlisted false with the clear call by default", async () => {
    const world = await photoAndFrame();
    await userEvent.setup().click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Geleert" });
    expect(world.api.clearCalls.map((call) => call.removeUnlisted)).toEqual([
      false,
    ]);
  });

  it("sends removeUnlisted true once the switch is on", async () => {
    const world = await photoAndFrame();
    const user = userEvent.setup();
    await user.click(checkbox());
    await user.click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Geleert" });
    expect(world.api.clearCalls.map((call) => call.removeUnlisted)).toEqual([
      true,
    ]);
  });

  it("is locked once cleared, shows the mode used, and unlocks with the reset", async () => {
    await photoAndFrame();
    const user = userEvent.setup();
    await user.click(checkbox());
    await user.click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Geleert" });
    expect(checkbox().disabled).toBe(true);
    expect(checkbox().checked).toBe(true);
    await user.click(button("Leeren zurücksetzen"));
    expect(checkbox().disabled).toBe(false);
    expect(checkbox().checked).toBe(true);
    await user.click(checkbox());
    expect(checkbox().checked).toBe(false);
  });

  it("is locked while the clearing runs", async () => {
    const answer = new Promise<never>(() => undefined);
    await photoAndFrame({ clear: () => answer });
    await userEvent.setup().click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Leere Bereich …" });
    expect(checkbox().disabled).toBe(true);
  });

  it("is not offered when the area was taken as empty", async () => {
    await photoAndFrame();
    await userEvent.setup().click(button("Bereich ist schon leer"));
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("survives a reload, and a stored project without it reads as off", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      clearedPhotoUrl: null,
      removeUnlisted: true,
    });
    persist(world, { step: 1, project });
    expect(world.newStore().getState().project.removeUnlisted).toBe(true);

    const old = Object.fromEntries(
      Object.entries(project).filter(([key]) => key !== "removeUnlisted"),
    );
    persist(world, { step: 1, project: old as unknown as typeof project });
    expect(world.newStore().getState().project.removeUnlisted).toBe(false);
    expect(world.newStore().getState().project.photoUrl).toBe(project.photoUrl);
  });

  it("keeps the store from changing the mode of a cleared area", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images);
    persist(world, { step: 1, project });
    const store = world.newStore();
    store.getState().setRemoveUnlisted(true);
    expect(store.getState().project.removeUnlisted).toBe(false);
    store.getState().resetCleared();
    store.getState().setRemoveUnlisted(true);
    expect(store.getState().project.removeUnlisted).toBe(true);
  });
});
