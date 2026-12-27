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
// 4 px is 0.01 of the photo's width and 4/300 of its height, a Shift step of 20 px is 0.05.
const handle = (name: string, index: number): HTMLElement => {
  const found = document.querySelector(`[data-${name}="${String(index)}"]`);
  if (!(found instanceof HTMLElement)) {
    throw new Error(`no ${name} handle ${String(index)}`);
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

/** Pulls a point out of the top edge up to (450, 10) px and lets go: five points. */
const pullTopEdge = async (world: Mounted): Promise<void> => {
  const box = overlay();
  fireEvent.pointerDown(handle("edge", 0), at(450, 50));
  fireEvent.pointerMove(box, at(450, 10));
  fireEvent.pointerUp(box, at(450, 10));
  await waitFor(() => {
    expect(regionOf(world).shape).toHaveLength(5);
  });
};

describe("step 1: the shape's handles by keyboard", () => {
  it("gives every handle a button with a German name", async () => {
    const world = await photoAndFrame();
    expect(handle("edge", 0).tagName).toBe("BUTTON");
    expect(handle("edge", 0).getAttribute("aria-label")).toBe(
      "Punkt auf Kante 1 einfügen",
    );
    expect(handle("edge", 3).getAttribute("aria-label")).toBe(
      "Punkt auf Kante 4 einfügen",
    );
    await pullTopEdge(world);
    expect(
      screen.getByRole("button", { name: "Punkt 2 von 5 verschieben" }),
    ).toBe(handle("point", 1));
    expect(
      screen.getAllByRole("button", { name: /^Punkt \d von 5 verschieben$/ }),
    ).toHaveLength(5);
  });

  it("reaches the handles with Tab, one after the other", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    handle("edge", 4).focus();
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(handle("point", 0));
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(handle("point", 1));
  });

  it("moves a point with the arrow keys, by a larger step with Shift", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    handle("point", 1).focus();
    fireEvent.keyDown(handle("point", 1), { key: "ArrowRight" });
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[0]).toBeCloseTo(0.46);
    });
    expect(regionOf(world).shape?.[1]?.[1]).toBeCloseTo(0.02);
    fireEvent.keyDown(handle("point", 1), { key: "ArrowDown", shiftKey: true });
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[1]).toBeCloseTo(0.02 + 0.0667, 3);
    });
    expect(regionOf(world).shape?.[1]?.[0]).toBeCloseTo(0.46);
    expect(document.activeElement).toBe(handle("point", 1));
  });

  it("stops a point at the last valid place when an arrow key would cross another edge", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    // 20 steps of 20 px would take the point (y .02) far below the bottom edge (y .7).
    for (let step = 0; step < 20; step += 1) {
      fireEvent.keyDown(handle("point", 1), {
        key: "ArrowDown",
        shiftKey: true,
      });
    }
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[1]).toBeGreaterThan(0.5);
    });
    expect(regionOf(world).shape?.[1]?.[1]).toBeLessThan(0.7);
    expect(regionOf(world).shape).toHaveLength(5);
  });

  it("removes a point with Delete or Backspace and keeps the focus on the one before", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    // Two more points, so that a shape is left after each removal.
    fireEvent.keyDown(handle("edge", 1), { key: "Enter" });
    fireEvent.keyDown(handle("edge", 4), { key: "Enter" });
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(7);
    });
    handle("point", 2).focus();
    fireEvent.keyDown(handle("point", 2), { key: "Delete" });
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(6);
    });
    expect(document.activeElement).toBe(handle("point", 1));
    fireEvent.keyDown(handle("point", 1), { key: "Backspace" });
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(5);
    });
    expect(document.activeElement).toBe(handle("point", 0));
  });

  it("is a rectangle again when the point that made it a shape is deleted", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    fireEvent.keyDown(handle("point", 1), { key: "Delete" });
    await waitFor(() => {
      expect(regionOf(world).shape).toBeUndefined();
    });
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(4);
    // No point handle is left: the focus goes to the first edge handle, not to the page.
    expect(document.activeElement).toBe(handle("edge", 0));
  });

  it("puts a point in the middle of an edge with Enter or Space and focuses it", async () => {
    const world = await photoAndFrame();
    fireEvent.keyDown(handle("edge", 0), { key: "Enter" });
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(5);
    });
    // The frame's top edge runs from x .2 to .7: its middle is .45.
    expect(regionOf(world).shape?.[1]?.[0]).toBeCloseTo(0.45);
    expect(regionOf(world).shape?.[1]?.[1]).toBeCloseTo(0.1);
    expect(document.activeElement).toBe(handle("point", 1));
    fireEvent.keyDown(handle("edge", 3), { key: " " });
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(6);
    });
    expect(document.activeElement).toBe(handle("point", 4));
  });

  it("does nothing for a click on a handle, and keeps the default of other keys", async () => {
    const world = await photoAndFrame();
    const before = world.store.getState().project;
    fireEvent.click(handle("edge", 0));
    expect(fireEvent.keyDown(handle("edge", 0), { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(handle("edge", 0), { key: "ArrowRight" })).toBe(
      true,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(1);
  });
});

describe("step 1: keys that change nothing, and keys that are the browser's", () => {
  it("commits nothing, and drops no detection, for a key at the photo's edge", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    // Up to the photo's top edge (y 0), where the point cannot go further.
    const box = overlay();
    fireEvent.pointerDown(handle("point", 1), at(450, 10));
    fireEvent.pointerMove(box, at(450, 0));
    fireEvent.pointerUp(box, at(450, 0));
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[1]).toBe(0);
    });
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(3);
    });
    await screen.findByText("Kleiderstange · links");
    const before = world.store.getState().project;
    expect(before.detected.length).toBeGreaterThan(0);
    for (let press = 0; press < 3; press += 1) {
      // The key is the point's: the page does not scroll, though nothing moves.
      expect(fireEvent.keyDown(handle("point", 1), { key: "ArrowUp" })).toBe(
        false,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(3);
    // No focus is waiting for a commit that did not happen: a later change leaves it where it is.
    handle("point", 2).focus();
    fireEvent.pointerDown(handle("point", 3), at(700, 350));
    fireEvent.pointerMove(box, at(690, 340));
    fireEvent.pointerUp(box, at(690, 340));
    await waitFor(() => {
      expect(regionOf(world).shape?.[3]?.[0]).toBeCloseTo(0.69);
    });
    expect(document.activeElement).toBe(handle("point", 2));
  });

  it("keeps an arrow key from scrolling when the rules refuse the move", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    for (let step = 0; step < 20; step += 1) {
      fireEvent.keyDown(handle("point", 1), {
        key: "ArrowDown",
        shiftKey: true,
      });
    }
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[1]).toBeGreaterThan(0.5);
    });
    const before = world.store.getState().project;
    // The next step would cross the bottom edge: refused, and still not the page's.
    expect(
      fireEvent.keyDown(handle("point", 1), {
        key: "ArrowDown",
        shiftKey: true,
      }),
    ).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
  });

  it("does not handle a key held with Alt, Ctrl or Meta, and still takes Shift", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    const before = world.store.getState().project;
    for (const modifier of ["altKey", "ctrlKey", "metaKey"]) {
      // Alt+Left is the browser's back: neither prevented nor committed.
      expect(
        fireEvent.keyDown(handle("point", 1), {
          key: "ArrowLeft",
          [modifier]: true,
        }),
      ).toBe(true);
    }
    expect(
      fireEvent.keyDown(handle("point", 1), { key: "Delete", ctrlKey: true }),
    ).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    fireEvent.keyDown(handle("point", 1), {
      key: "ArrowRight",
      shiftKey: true,
    });
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[0]).toBeCloseTo(0.5);
    });
  });
});
