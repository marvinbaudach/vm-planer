import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Region } from "@vm-planner/wall";
import {
  at,
  installBrowserStubs,
  overlay,
  photoAndFrame,
  type Mounted,
} from "./step1-mount.tsx";

installBrowserStubs();
afterEach(cleanup);

// jsdom measures no box, so the handles work with the fallback size of 400 x 300 px: a key step of
// 4 px is 0.01 of the photo's width and 4/300 of its height, a Shift step of 20 px is 0.05 of the
// width. The drawn frame is x .2, y .1, 0.5 wide, 0.6 high.
const corner = (name: string): HTMLElement => {
  const found = document.querySelector(`[data-corner="${name}"]`);
  if (!(found instanceof HTMLElement)) {
    throw new Error(`no corner handle ${name}`);
  }
  return found;
};

const regionOf = (world: Mounted): Region => {
  const { region } = world.store.getState().project;
  if (region === null) {
    throw new Error("no frame");
  }
  return region;
};

describe("step 1: the rectangle's corners by keyboard", () => {
  it("gives every corner a button with a German name", async () => {
    await photoAndFrame();
    expect(corner("nw").tagName).toBe("BUTTON");
    expect(corner("nw").getAttribute("type")).toBe("button");
    for (const [name, label] of [
      ["nw", "Ecke oben links verschieben"],
      ["ne", "Ecke oben rechts verschieben"],
      ["sw", "Ecke unten links verschieben"],
      ["se", "Ecke unten rechts verschieben"],
    ] as const) {
      expect(screen.getByRole("button", { name: label })).toBe(corner(name));
    }
  });

  it("reaches the corners with Tab", async () => {
    await photoAndFrame();
    corner("nw").focus();
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(corner("ne"));
  });

  it("moves a corner with the arrow keys, by a larger step with Shift, and keeps the focus on it", async () => {
    const world = await photoAndFrame();
    corner("se").focus();
    fireEvent.keyDown(corner("se"), { key: "ArrowRight" });
    await waitFor(() => {
      expect(regionOf(world).width).toBeCloseTo(0.51);
    });
    expect(regionOf(world).x).toBeCloseTo(0.2);
    expect(regionOf(world).height).toBeCloseTo(0.6);
    expect(document.activeElement).toBe(corner("se"));
    fireEvent.keyDown(corner("nw"), { key: "ArrowLeft", shiftKey: true });
    await waitFor(() => {
      expect(regionOf(world).x).toBeCloseTo(0.15);
    });
    // The corner opposite stays where it was: the right edge is still at .71.
    expect(regionOf(world).width).toBeCloseTo(0.56);
    expect(regionOf(world).shape).toBeUndefined();
  });

  it("gives the result of the pointer drag of the same distance", async () => {
    const world = await photoAndFrame();
    fireEvent.keyDown(corner("ne"), { key: "ArrowUp", shiftKey: true });
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    const byKey = regionOf(world);
    // Back to the frame drawn, then the same corner by 20 px of the 400 x 300 box on the pointer.
    // The overlay is 1000 x 500 under the pointer: 20 px of the box is 50 x 33.3 px there.
    fireEvent.keyDown(corner("ne"), { key: "ArrowDown", shiftKey: true });
    await waitFor(() => {
      expect(regionOf(world).y).toBeCloseTo(0.1);
    });
    const box = overlay();
    fireEvent.pointerDown(corner("ne"), at(700, 50));
    fireEvent.pointerMove(box, at(700, 50 - (20 / 300) * 500));
    fireEvent.pointerUp(box, at(700, 50 - (20 / 300) * 500));
    await waitFor(() => {
      expect(regionOf(world).y).toBeCloseTo(byKey.y);
    });
    expect(regionOf(world).height).toBeCloseTo(byKey.height);
    expect(regionOf(world).x).toBeCloseTo(byKey.x);
    expect(regionOf(world).width).toBeCloseTo(byKey.width);
  });

  it("stops at the minimum size of the frame, and keeps the arrow key from scrolling", async () => {
    const world = await photoAndFrame();
    // Ten Shift steps of .05 take the width from .5 to the minimum .05, and no further.
    for (let press = 0; press < 12; press += 1) {
      fireEvent.keyDown(corner("se"), { key: "ArrowLeft", shiftKey: true });
    }
    await waitFor(() => {
      expect(regionOf(world).width).toBeCloseTo(0.05);
    });
    expect(regionOf(world).x).toBeCloseTo(0.2);
    await waitFor(() => {
      expect(world.api.detectCalls.length).toBeGreaterThan(1);
    });
    const before = world.store.getState().project;
    const calls = world.api.detectCalls.length;
    expect(
      fireEvent.keyDown(corner("se"), { key: "ArrowLeft", shiftKey: true }),
    ).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(calls);
  });

  it("commits nothing, and drops no detection, for a key at the photo's edge", async () => {
    const world = await photoAndFrame();
    // The bottom right corner to the photo's corner (1000, 500) px.
    const box = overlay();
    fireEvent.pointerDown(corner("se"), at(700, 350));
    fireEvent.pointerMove(box, at(1000, 500));
    fireEvent.pointerUp(box, at(1000, 500));
    await waitFor(() => {
      expect(regionOf(world).width).toBeCloseTo(0.8);
    });
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    await screen.findByText("Kleiderstange · links");
    const before = world.store.getState().project;
    expect(before.detected.length).toBeGreaterThan(0);
    for (const key of ["ArrowRight", "ArrowDown"]) {
      // The key is the corner's: the page does not scroll, though nothing moves.
      expect(fireEvent.keyDown(corner("se"), { key })).toBe(false);
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(2);
  });

  it("does not handle a key held with Alt, Ctrl or Meta, nor other keys, and still takes Shift", async () => {
    const world = await photoAndFrame();
    const before = world.store.getState().project;
    for (const modifier of ["altKey", "ctrlKey", "metaKey"]) {
      // Alt+Left is the browser's back: neither prevented nor committed.
      expect(
        fireEvent.keyDown(corner("se"), {
          key: "ArrowLeft",
          [modifier]: true,
        }),
      ).toBe(true);
    }
    for (const key of ["Tab", "Enter", " ", "Delete"]) {
      expect(fireEvent.keyDown(corner("se"), { key })).toBe(true);
    }
    expect(fireEvent.click(corner("se"))).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    fireEvent.keyDown(corner("se"), { key: "ArrowRight", shiftKey: true });
    await waitFor(() => {
      expect(regionOf(world).width).toBeCloseTo(0.55);
    });
  });

  it("does nothing while a pointer drag is running", async () => {
    const world = await photoAndFrame();
    const before = world.store.getState().project;
    const box = overlay();
    fireEvent.pointerDown(corner("se"), at(700, 350));
    // The key is the corner's all the same, but the drag owns the frame until it ends.
    expect(fireEvent.keyDown(corner("se"), { key: "ArrowRight" })).toBe(false);
    fireEvent.pointerUp(box, at(700, 350));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(1);
  });
});
