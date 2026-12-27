import { Profiler } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DetectedDraft, DetectedFixture } from "@vm-planner/wall";
import { DetectedMarkers } from "../../src/wall/step1/DetectedMarkers.tsx";
import { detectedNames } from "../../src/wall/step1/detected-labels.ts";
import {
  drawFrame,
  installBrowserStubs,
  mount,
  photoImage,
  upload,
} from "./step1-mount.tsx";

installBrowserStubs();

const entry = (
  id: string,
  type: DetectedFixture["type"],
  x: number,
  width: number,
  keep = true,
): DetectedFixture => ({ id, type, x, width, keep });

const chipOf = (name: string): HTMLElement =>
  screen.getByRole("button", { name });

describe("the names of detected entries", () => {
  it("number entries that would read alike, in list order, and leave the others", () => {
    const names = detectedNames([
      entry("a", "rail", 0.05, 0.1),
      entry("b", "rail", 0.15, 0.1),
      entry("c", "rail", 0.7, 0.2),
      entry("d", "shelf", 0.1, 0.1),
    ]);
    expect([...names.values()].map((name) => name.name)).toEqual([
      "Kleiderstange 1 · links",
      "Kleiderstange 2 · links",
      "Kleiderstange · rechts",
      "Regal · links",
    ]);
    expect(new Set([...names.values()].map((name) => name.name)).size).toBe(4);
  });

  it("show up in the list rows, the toggle groups and the chips", async () => {
    const twoRails: readonly DetectedDraft[] = [
      { type: "rail", x: 0.05, width: 0.1 },
      { type: "rail", x: 0.15, width: 0.1 },
    ];
    mount({ detect: () => Promise.resolve({ ok: true, value: twoRails }) });
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    drawFrame();
    await screen.findByText("Kleiderstange 2 · links");
    expect(screen.getByText("Kleiderstange 1 · links")).toBeTruthy();
    expect(
      screen.getByRole("group", { name: "Kleiderstange 1 · links" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("group", { name: "Kleiderstange 2 · links" }),
    ).toBeTruthy();
    expect(chipOf("Kleiderstange 1 · bleibt")).toBeTruthy();
    expect(chipOf("Kleiderstange 2 · bleibt")).toBeTruthy();
  });
});

const describedBy = (chip: HTMLElement): string =>
  document.getElementById(chip.getAttribute("aria-describedby") ?? "")
    ?.textContent ?? "";

function markers(locked: boolean, keep = true): void {
  render(
    <DetectedMarkers
      entries={[entry("a", "rail", 0.1, 0.3, keep)]}
      locked={locked}
      highlighted={null}
      onHighlight={() => undefined}
      onToggle={() => undefined}
    />,
  );
}

describe("the chip's accessible name", () => {
  it("is its visible text, the glyph left out, with the hint described apart", () => {
    markers(false);
    const chip = chipOf("Kleiderstange · bleibt");
    expect(chip.textContent).toBe("✓ Kleiderstange · bleibt");
    expect(chip.querySelector("[aria-hidden=true]")?.textContent).toBe("✓");
    expect(describedBy(chip)).toBe("links. Anklicken zum Entfernen.");
  });

  it("says what a press does for a removed entry, and nothing once locked", () => {
    markers(false, false);
    expect(describedBy(chipOf("Kleiderstange · wird entfernt"))).toBe(
      "links. Anklicken zum Behalten.",
    );
    document.body.innerHTML = "";
    markers(true);
    const chip = chipOf("Kleiderstange · bleibt");
    expect(chip.getAttribute("aria-label")).toBeNull();
    expect(describedBy(chip)).toBe("links");
    expect(within(document.body).queryByText(/Anklicken/)).toBeNull();
  });
});

describe("measuring the markers' box", () => {
  it("renders again only when the measured size changes", () => {
    const callbacks: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          callbacks.push(callback);
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    let size = { width: 1000, height: 500 };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () =>
        ({
          ...size,
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }) as DOMRect,
    );
    let commits = 0;
    render(
      <Profiler
        id="markers"
        onRender={() => {
          commits += 1;
        }}
      >
        <DetectedMarkers
          entries={[entry("a", "rail", 0.1, 0.3)]}
          locked={false}
          highlighted={null}
          onHighlight={() => undefined}
          onToggle={() => undefined}
        />
      </Profiler>,
    );
    const measure = (): void => {
      act(() => {
        callbacks.forEach((callback) => {
          callback();
          callback();
        });
      });
    };
    // React may render once more before it sees that the state is the same.
    measure();
    const settled = commits;
    measure();
    expect(commits).toBe(settled);
    size = { width: 800, height: 400 };
    act(() => {
      callbacks.forEach((callback) => {
        callback();
      });
    });
    expect(commits).toBe(settled + 1);
    vi.unstubAllGlobals();
  });
});
