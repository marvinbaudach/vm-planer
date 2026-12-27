import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inMain, mountStep3 } from "./step3-mount.tsx";

const mocks = vi.hoisted(() => ({ exportSketch: vi.fn() }));

vi.mock("../../src/wall/step3/sketch-export.ts", () => ({
  exportSketch: mocks.exportSketch,
}));
vi.mock("../../src/wall/step3/render-inputs.ts", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/wall/step3/render-inputs.ts")
  >()),
  fetchImage: () => Promise.resolve(new Blob(["cleared"])),
}));

afterEach(() => {
  cleanup();
  mocks.exportSketch.mockReset();
  mocks.exportSketch.mockResolvedValue(new Blob(["sketch"]));
});

const percent = (value: number): string => `${String(value * 100)}%`;

describe("the arrangement pane in step 3", () => {
  it("lays the sketch over the region's box on the one pane", async () => {
    const { store } = await mountStep3();
    const sketch = await inMain().findByAltText("Skizze des Aufbaus");
    const region = store.getState().project.region;
    expect(region).not.toBeNull();
    if (region === null) throw new Error("The mounted project has no region");
    expect(sketch.style.left).toBe(percent(region.x));
    expect(sketch.style.top).toBe(percent(region.y));
    expect(sketch.style.width).toBe(percent(region.width));
    expect(sketch.style.height).toBe(percent(region.height));
    expect(inMain().getByAltText("Geleertes Foto des Shops")).toBeTruthy();
    expect(inMain().queryByTestId("render-view")).toBeNull();
  });

  it("shows the cleared photo alone while the sketch loads", async () => {
    let resolveSketch: ((blob: Blob) => void) | undefined;
    mocks.exportSketch.mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          resolveSketch = resolve;
        }),
    );
    await mountStep3();
    await waitFor(() => {
      expect(mocks.exportSketch).toHaveBeenCalled();
    });
    expect(inMain().getByAltText("Geleertes Foto des Shops")).toBeTruthy();
    expect(inMain().queryByAltText("Skizze des Aufbaus")).toBeNull();
    act(() => {
      if (resolveSketch !== undefined) {
        resolveSketch(new Blob(["sketch"]));
      }
    });
    expect(await inMain().findByAltText("Skizze des Aufbaus")).toBeTruthy();
  });

  it("shows the cleared photo alone when the sketch fails", async () => {
    mocks.exportSketch.mockRejectedValue(new Error("canvas unavailable"));
    await mountStep3();
    await waitFor(() => {
      expect(mocks.exportSketch).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(inMain().getByAltText("Geleertes Foto des Shops")).toBeTruthy();
      expect(inMain().queryByAltText("Skizze des Aufbaus")).toBeNull();
    });
  });
});
