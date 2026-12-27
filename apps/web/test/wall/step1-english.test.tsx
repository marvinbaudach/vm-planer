import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DetectedFixture, Project } from "@vm-planner/wall";
import { EXAMPLE_PROJECT } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { choiceSummary } from "../../src/wall/step1/choice.ts";
import { detectedNames } from "../../src/wall/step1/detected-labels.ts";
import { DetectedMarkers } from "../../src/wall/step1/DetectedMarkers.tsx";
import { guideFor, type GuideInput } from "../../src/wall/step1/guide.ts";
import { FRAME_TEXT } from "../../src/wall/step1/text.ts";
import { deferred, pngBlob } from "./fake-api.ts";
import { inEnglish } from "./english.ts";
import { germanIn } from "./no-german.ts";
import {
  button,
  drawFrame,
  installBrowserStubs,
  mount,
  photoImage,
  upload,
} from "./step1-mount.tsx";

installBrowserStubs();
inEnglish();

const entry = (
  id: string,
  type: DetectedFixture["type"],
  x: number,
  width: number,
  keep = true,
): DetectedFixture => ({ id, type, x, width, keep });

const withFrame = async (
  handlers: Parameters<typeof mount>[0] = {},
): Promise<ReturnType<typeof mount>> => {
  const world = mount(handlers);
  await upload();
  await waitFor(() => {
    expect(photoImage().src).toMatch(/^blob:/);
  });
  drawFrame();
  await screen.findByText("Rail · left");
  return world;
};

describe("step 1 in English: the empty stage", () => {
  it("has no German and says the fixed labels", () => {
    mount();
    expect(germanIn(document.body)).toEqual([]);
    expect(screen.getByText("No photo yet.")).toBeTruthy();
    expect(button("Choose photo")).toBeTruthy();
    expect(button("Load example")).toBeTruthy();
    expect(screen.getByText("Or drag a photo here. JPG or PNG.")).toBeTruthy();
    expect(
      screen.getByText(/^A good photo: wall straight on and fully in view/),
    ).toBeTruthy();
    expect(button("Clear area with AI").disabled).toBe(true);
    expect(button("Area is already empty").disabled).toBe(true);
  });

  it("guides the first step in English", () => {
    mount();
    expect(
      screen.getByText(
        "Choose a photo of the shop: wall straight on and fully in view.",
      ),
    ).toBeTruthy();
  });
});

describe("step 1 in English: the frame and the detected list", () => {
  it("asks for a frame, then lists the detected fixtures without German", async () => {
    mount();
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    expect(screen.getByText(FRAME_TEXT.en.noFrameHint)).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
    drawFrame();
    await screen.findByText("Rail · left");
    expect(screen.getByText("What should stay?")).toBeTruthy();
    expect(screen.getByText(FRAME_TEXT.en.chosenTag)).toBeTruthy();
    expect(
      screen.getByText("Keep: stays in the photo, existing in step 2."),
    ).toBeTruthy();
    expect(screen.getByRole("group", { name: "Rail · left" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Rail · stays" }).textContent,
    ).toBe("✓ Rail · stays");
    expect(
      screen.getByText(
        "Only the products will be removed, all 2 fixtures stay.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("stays")).toBeTruthy();
    expect(screen.getByText("is removed")).toBeTruthy();
    expect(screen.getByText(FRAME_TEXT.en.shapeHint)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Move the top left corner" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Insert a point on edge 1" }),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("toggles an entry and says what a press does", async () => {
    await withFrame();
    const user = userEvent.setup();
    const chip = screen.getByRole("button", { name: "Rail · stays" });
    expect(
      document.getElementById(chip.getAttribute("aria-describedby") ?? "")
        ?.textContent,
    ).toBe("left. Click to remove.");
    await user.click(
      within(screen.getByRole("group", { name: "Rail · left" })).getByRole(
        "button",
        { name: "Remove" },
      ),
    );
    const removed = screen.getByRole("button", { name: "Rail · is removed" });
    expect(
      document.getElementById(removed.getAttribute("aria-describedby") ?? "")
        ?.textContent,
    ).toBe("left. Click to keep.");
    expect(germanIn(document.body)).toEqual([]);
  });

  it("explains the switch for everything else in the frame", async () => {
    await withFrame();
    const user = userEvent.setup();
    expect(
      screen.getByText(
        "Off: only the products will be removed, fixtures and decoration stay.",
      ),
    ).toBeTruthy();
    await user.click(
      screen.getByRole("checkbox", {
        name: /Also remove everything else in the frame/,
      }),
    );
    expect(
      screen.getByText(
        "On: anything that is not in the list will be removed too.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Products and everything else in the frame will be removed too.",
      ),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("says why nothing is listed", async () => {
    mount({ detect: () => Promise.resolve({ ok: true, value: [] }) });
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    drawFrame();
    await screen.findByText("Nothing detected, add fixtures by hand.");
    expect(germanIn(document.body)).toEqual([]);
  });
});

describe("step 1 in English: clearing", () => {
  it("runs, offers Original and Cleared and resets", async () => {
    const answer = deferred<ApiResult<Blob>>();
    await withFrame({ clear: () => answer.promise });
    const user = userEvent.setup();
    await user.click(button("Clear area with AI"));
    const running = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Clearing area …",
    });
    expect(running.disabled).toBe(true);
    expect(screen.getByText("This takes about a minute.")).toBeTruthy();
    expect(button("Cancel")).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    const cleared = await screen.findByRole("button", { name: "Cleared" });
    expect(cleared.getAttribute("aria-pressed")).toBe("true");
    expect(button("Original").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("How it was cleared")).toBeTruthy();
    expect(screen.getByText("Reset to change the choice.")).toBeTruthy();
    expect(
      screen.getByText(/^“Reset clearing” only discards the cleared photo\./),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Cleared. Compare Original and Cleared, then “Next: Layout”.",
      ),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
    await user.click(button("Reset clearing"));
    expect(button("Clear area with AI")).toBeTruthy();
  });

  it("takes the area as empty and says so", async () => {
    await withFrame();
    await userEvent.setup().click(button("Area is already empty"));
    await screen.findByText("Accepted as already empty.");
    expect(screen.getByText(/^“Reset clearing” undoes this\./)).toBeTruthy();
    expect(
      screen.getByText("Area accepted as empty. Continue with “Next: Layout”."),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });
});

describe("the guide, the summary and the names of step 1 in English", () => {
  const base: Project = {
    ...EXAMPLE_PROJECT,
    photoUrl: "idb:photo",
    region: { x: 0.1, y: 0.1, width: 0.5, height: 0.6 },
    detected: [entry("a", "rail", 0.1, 0.3)],
    clearedPhotoUrl: null,
  };
  type Over = Partial<Omit<GuideInput, "project">> & {
    readonly project?: Partial<Project>;
  };
  const input = (over: Over): GuideInput => ({
    project: { ...base, ...over.project },
    photoActivity: over.photoActivity ?? { status: "idle" },
    detection: over.detection ?? { status: "done" },
    clearing: over.clearing ?? { status: "idle" },
  });

  it("names the sub-steps", () => {
    expect(guideFor(input({})).steps.map((step) => step.label)).toEqual([
      "Photo",
      "Area",
      "Choice",
      "Clear",
    ]);
  });

  it("gives the sentence of every state", () => {
    const sentence = (over: Over): string => guideFor(input(over)).instruction;
    expect(
      sentence({
        photoActivity: { status: "running" },
        project: { photoUrl: null },
      }),
    ).toBe("Preparing the photo …");
    expect(sentence({ project: { region: null, detected: [] } })).toBe(
      "Draw a frame on the photo around the area to be stocked.",
    );
    expect(sentence({ detection: { status: "running" } })).toBe(
      "The AI is detecting what stands in the frame …",
    );
    expect(
      sentence({
        detection: { status: "failed", code: "model_failed" },
      }),
    ).toBe("Detection did not work. Try again or clear without a choice.");
    expect(sentence({})).toBe(
      "Choose per fixture: Keep or Remove. Then clear below.",
    );
    expect(sentence({ clearing: { status: "running" } })).toBe(
      "The AI is clearing the area. This takes about a minute.",
    );
    expect(
      sentence({ project: { detected: [] }, detection: { status: "idle" } }),
    ).toBe(
      "Not detected yet. “Detect again” or clear straight away below: then only the products are removed.",
    );
    expect(
      sentence({
        project: { detected: [], removeUnlisted: true },
        detection: { status: "done" },
      }),
    ).toBe(
      "Nothing detected: everything in the frame will be removed. Clear below.",
    );
  });

  const list = (...keeps: boolean[]): DetectedFixture[] =>
    keeps.map((keep, index) => entry(String(index), "rail", 0, 0.2, keep));

  it("sums up the choice", () => {
    expect(choiceSummary(list(true, true, true, true))).toBe(
      "Only the products will be removed, all 4 fixtures stay.",
    );
    expect(choiceSummary(list(true, true, false, false))).toBe(
      "Products and 2 fixtures will be removed, 2 fixtures stay.",
    );
    expect(choiceSummary(list(true, false))).toBe(
      "Products and 1 fixture will be removed, 1 fixture stays.",
    );
    expect(choiceSummary(list(false, false, false))).toBe(
      "Products and all 3 fixtures will be removed.",
    );
    expect(choiceSummary([])).toBe(
      "Only the products will be removed; fixtures and decoration stay.",
    );
    expect(choiceSummary(list(true, true), true)).toBe(
      "2 fixtures stay, products and everything else in the frame will be removed.",
    );
    expect(choiceSummary(list(true, false), true)).toBe(
      "1 fixture stays, 1 will be removed, plus products and everything else in the frame.",
    );
    expect(choiceSummary(list(false, false, false), true)).toBe(
      "Products, all 3 fixtures and everything else in the frame will be removed.",
    );
    expect(choiceSummary(list(false), true)).toBe(
      "Products, the fixture and everything else in the frame will be removed.",
    );
    expect(choiceSummary([], true)).toBe(
      "Everything in the frame will be removed.",
    );
  });

  it("names the entries by third, with an ordinal for twins", () => {
    const names = detectedNames([
      entry("a", "rail", 0.05, 0.1),
      entry("b", "rail", 0.15, 0.1),
      entry("c", "rail", 0.7, 0.2),
      entry("d", "shelf", 0.4, 0.1),
    ]);
    expect([...names.values()].map((name) => name.name)).toEqual([
      "Rail 1 · left",
      "Rail 2 · left",
      "Rail · right",
      "Shelf · middle",
    ]);
  });

  it("draws the markers' chips in English", () => {
    render(
      <DetectedMarkers
        entries={[entry("a", "rail", 0.1, 0.3, false)]}
        locked={false}
        highlighted={null}
        onHighlight={() => undefined}
        onToggle={() => undefined}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Rail · is removed" }),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });
});
