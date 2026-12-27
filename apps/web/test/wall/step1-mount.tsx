import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import type { WallState } from "../../src/wall/store.ts";
import type { FakeApiHandlers } from "./fake-api.ts";
import { createWorld, type World } from "./world.ts";

export const BOX = { left: 0, top: 0, width: 1000, height: 500 };

/** Stubs the browser APIs the stage needs; call it once at the top of a test file. */
export function installBrowserStubs(): void {
  beforeEach(() => {
    let counter = 0;
    URL.createObjectURL = () => {
      counter += 1;
      return `blob:test-${String(counter)}`;
    };
    URL.revokeObjectURL = () => undefined;
    Element.prototype.setPointerCapture = () => undefined;
    Element.prototype.releasePointerCapture = () => undefined;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
}

export const FRAME_HINT =
  "Rahmen aufziehen: auf dem Foto klicken und ziehen, um die Stelle zu markieren, die befüllt wird.";

export const jpeg = (): File =>
  new File(["jpeg"], "shop.jpg", { type: "image/jpeg" });

export type Mounted = World & { readonly store: StoreApi<WallState> };

export function mount(handlers: FakeApiHandlers = {}): Mounted {
  const world = createWorld(handlers);
  const store = world.newStore();
  render(<App store={store} images={world.images} />);
  return { ...world, store };
}

export const upload = async (file: File = jpeg()): Promise<void> => {
  await userEvent.setup().upload(screen.getByTestId("photo-input"), file);
};

export const photoImage = (): HTMLImageElement => {
  const image = document.querySelector("main img");
  if (!(image instanceof HTMLImageElement)) {
    throw new Error("no photo on the stage");
  }
  return image;
};

/** The overlay box over the photo, with a fixed 1000 x 500 rectangle. */
export const overlay = (): HTMLElement => {
  const box = photoImage().nextElementSibling;
  if (!(box instanceof HTMLElement)) {
    throw new Error("no overlay");
  }
  box.getBoundingClientRect = () => ({
    ...BOX,
    right: BOX.width,
    bottom: BOX.height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  return box;
};

export const at = (x: number, y: number) => ({
  clientX: x,
  clientY: y,
  button: 0,
  pointerId: 1,
});

/** Draws a frame from (200, 50) to (700, 350) px: x 0.2, y 0.1, 0.5 wide, 0.6 high. */
export const drawFrame = (): void => {
  const box = overlay();
  fireEvent.pointerDown(box, at(200, 50));
  fireEvent.pointerMove(box, at(500, 200));
  fireEvent.pointerUp(box, at(700, 350));
};

export const button = (name: string): HTMLButtonElement =>
  screen.getByRole<HTMLButtonElement>("button", { name });

export const stepButton = (name: string): HTMLButtonElement =>
  within(
    screen.getByRole("navigation", { name: "Schritte" }),
  ).getByRole<HTMLButtonElement>("button", { name });

export const photoAndFrame = async (
  handlers: FakeApiHandlers = {},
): Promise<Mounted> => {
  const world = mount(handlers);
  await upload();
  await waitFor(() => {
    expect(photoImage().src).toMatch(/^blob:/);
  });
  drawFrame();
  await screen.findByText("Kleiderstange · links");
  return world;
};
