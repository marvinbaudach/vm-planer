import type { DetectedFixture, Project } from "@vm-planner/wall";
import { EXAMPLE_PROJECT } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fixtureTypeName } from "../../src/wall/fixture-names.ts";
import { choiceSummary } from "../../src/wall/step1/choice.ts";
import {
  guideFor,
  type GuideInput,
  type GuideStepId,
} from "../../src/wall/step1/guide.ts";
import {
  CHIP_HEIGHT,
  entryArea,
  layoutMarkers,
} from "../../src/wall/step1/marker-layout.ts";

const entry = (
  id: string,
  type: DetectedFixture["type"],
  x: number,
  width: number,
  keep = true,
): DetectedFixture => ({ id, type, x, width, keep });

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

const current = (guide: ReturnType<typeof guideFor>): GuideStepId | null =>
  guide.steps.find((step) => step.status === "current")?.id ?? null;

describe("the guide of step 1", () => {
  it("starts with the photo", () => {
    const guide = guideFor(
      input({ project: { photoUrl: null, region: null, detected: [] } }),
    );
    expect(current(guide)).toBe("photo");
    expect(guide.steps.map((step) => step.status)).toEqual([
      "current",
      "later",
      "later",
      "later",
    ]);
    expect(guide.instruction).toMatch(/^Foto des Shops wählen/);
  });

  it("says the photo is being prepared", () => {
    const guide = guideFor(
      input({
        project: { photoUrl: null, region: null },
        photoActivity: { status: "running" },
      }),
    );
    expect(guide.instruction).toBe("Das Foto wird vorbereitet …");
  });

  it("asks for the frame once there is a photo", () => {
    const guide = guideFor(input({ project: { region: null, detected: [] } }));
    expect(current(guide)).toBe("frame");
    expect(guide.steps[0]?.status).toBe("done");
  });

  it("is on the choice while the detection runs, fails, or has a list", () => {
    for (const detection of [
      { status: "running" },
      { status: "failed", code: "model_failed" },
      { status: "done" },
    ] as const) {
      expect(current(guideFor(input({ detection })))).toBe("choice");
    }
    expect(
      guideFor(input({ detection: { status: "running" } })).instruction,
    ).toMatch(/erkennt/);
    expect(
      guideFor(input({ detection: { status: "failed", code: "model_failed" } }))
        .instruction,
    ).toMatch(/nicht geklappt/);
    expect(guideFor(input({})).instruction).toMatch(/Behalten oder Entfernen/);
  });

  it("skips the choice when nothing was detected", () => {
    const guide = guideFor(input({ project: { detected: [] } }));
    expect(current(guide)).toBe("clear");
    expect(guide.steps[2]?.status).toBe("done");
    expect(guide.instruction).toMatch(/Nichts erkannt: nur die Ware wird/);
  });

  it("follows the mode when nothing was detected or no detection has run", () => {
    const project = { detected: [], removeUnlisted: true };
    expect(guideFor(input({ project })).instruction).toMatch(
      /Nichts erkannt: alles im Rahmen wird entfernt/,
    );
    expect(
      guideFor(input({ project, detection: { status: "idle" } })).instruction,
    ).toMatch(/dann wird alles im Rahmen entfernt/);
    expect(
      guideFor(
        input({
          project: { detected: [] },
          detection: { status: "idle" },
        }),
      ).instruction,
    ).toMatch(/dann wird nur die Ware entfernt/);
  });

  it("does not claim that nothing was detected when no detection has run", () => {
    const guide = guideFor(
      input({ project: { detected: [] }, detection: { status: "idle" } }),
    );
    expect(current(guide)).toBe("clear");
    expect(guide.instruction).toMatch(/Noch nicht erkannt/);
    expect(guide.instruction).not.toMatch(/Nichts erkannt/);
  });

  it("is on the clearing while it runs or after it failed", () => {
    const running = guideFor(input({ clearing: { status: "running" } }));
    expect(current(running)).toBe("clear");
    expect(running.steps[2]?.status).toBe("done");
    expect(running.instruction).toMatch(/etwa eine Minute/);
    const failed = guideFor(
      input({ clearing: { status: "failed", code: "model_failed" } }),
    );
    expect(current(failed)).toBe("clear");
    expect(failed.instruction).toMatch(/nicht geklappt/);
  });

  it("is done once cleared and points to the next step", () => {
    const guide = guideFor(input({ project: { clearedPhotoUrl: "idb:c" } }));
    expect(current(guide)).toBeNull();
    expect(guide.steps.every((step) => step.status === "done")).toBe(true);
    expect(guide.instruction).toMatch(/Weiter: Aufbau/);
  });

  it("says so when the area was taken as empty", () => {
    const guide = guideFor(
      input({ project: { clearedPhotoUrl: "idb:photo" } }),
    );
    expect(guide.instruction).toMatch(/als leer übernommen/);
  });
});

describe("the summary of the choice", () => {
  const list = (...keeps: boolean[]): DetectedFixture[] =>
    keeps.map((keep, index) => entry(String(index), "rail", 0, 0.2, keep));

  it("by default removes the merchandise only and counts what stays and goes", () => {
    expect(choiceSummary(list(true, true, true, true))).toBe(
      "Nur die Ware wird entfernt, alle 4 Möbel bleiben.",
    );
    expect(choiceSummary(list(true))).toBe(
      "Nur die Ware wird entfernt, das Möbel bleibt.",
    );
    expect(choiceSummary(list(true, true, false, false))).toBe(
      "Ware und 2 Möbel werden entfernt, 2 Möbel bleiben.",
    );
    expect(choiceSummary(list(true, false))).toBe(
      "Ware und 1 Möbel werden entfernt, 1 Möbel bleibt.",
    );
    expect(choiceSummary(list(false, false, false))).toBe(
      "Ware und alle 3 Möbel werden entfernt.",
    );
    expect(choiceSummary(list(false))).toBe(
      "Ware und 1 Möbel werden entfernt.",
    );
    expect(choiceSummary([])).toBe(
      "Nur die Ware wird entfernt, Möbel und Deko bleiben.",
    );
  });

  it("with removeUnlisted adds everything else in the frame", () => {
    expect(choiceSummary(list(true, true), true)).toBe(
      "2 Möbel bleiben, Ware und alles Übrige im Rahmen werden entfernt.",
    );
    expect(choiceSummary(list(true, false), true)).toBe(
      "1 Möbel bleibt, 1 wird entfernt, dazu Ware und alles Übrige im Rahmen.",
    );
    expect(choiceSummary(list(false, false, false), true)).toBe(
      "Ware, alle 3 Möbel und alles Übrige im Rahmen werden entfernt.",
    );
    expect(choiceSummary(list(false), true)).toBe(
      "Ware, das Möbel und alles Übrige im Rahmen werden entfernt.",
    );
    expect(choiceSummary([], true)).toBe("Alles im Rahmen wird entfernt.");
  });
});

describe("the areas and chips on the photo", () => {
  it("takes the box detection gave", () => {
    expect(
      entryArea({ ...entry("a", "table", 0.46, 0.34), y: 0.54, height: 0.4 }),
    ).toEqual({ left: 0.46, top: 0.54, width: 0.34, height: 0.4 });
  });

  it("falls back to the span over the frame's whole height without a box", () => {
    expect(entryArea(entry("a", "table", 0.46, 0.34))).toEqual({
      left: 0.46,
      top: 0,
      width: 0.34,
      height: 1,
    });
    // One half of a box is no box.
    expect(entryArea({ ...entry("a", "rail", 0.1, 0.2), y: 0.3 }).height).toBe(
      1,
    );
  });

  const overlapping = [
    { ...entry("m", "mannequin", 0, 0.1), y: 0.16, height: 0.4 },
    { ...entry("c", "cabinet", 0.09, 0.62), y: 0.4, height: 0.46 },
    { ...entry("r", "rail", 0.45, 0.55), y: 0.07, height: 0.45 },
    { ...entry("t", "table", 0.46, 0.34), y: 0.54, height: 0.43 },
  ];
  // The same without boxes: four bands over the whole height.
  const bands = overlapping.map(({ id, type, x, width, keep }) => ({
    id,
    type,
    x,
    width,
    keep,
  }));
  // The widest case: every entry removed, so every chip carries "wird entfernt".
  const texts = new Map(
    overlapping.map((item) => [
      item.id,
      `✕ ${fixtureTypeName(item.type)} · wird entfernt`,
    ]),
  );

  const frame = { width: 330, height: 275 };

  for (const [name, entries] of [
    ["with boxes", overlapping],
    ["without boxes", bands],
  ] as const) {
    it(`never lets two chips overlap, even where the spans do (${name})`, () => {
      const places = layoutMarkers(entries, texts, frame);
      expect(places).toHaveLength(4);
      for (const a of places) {
        for (const b of places) {
          if (a.id !== b.id) {
            const apart =
              a.chip.left + a.chip.width <= b.chip.left ||
              b.chip.left + b.chip.width <= a.chip.left ||
              a.chip.top + a.chip.height <= b.chip.top ||
              b.chip.top + b.chip.height <= a.chip.top;
            expect(apart).toBe(true);
          }
        }
      }
    });

    it(`keeps every chip inside the frame (${name})`, () => {
      for (const place of layoutMarkers(entries, texts, frame)) {
        expect(place.chip.left).toBeGreaterThanOrEqual(0);
        expect(place.chip.left + place.chip.width).toBeLessThanOrEqual(
          frame.width,
        );
        expect(place.chip.top).toBeGreaterThanOrEqual(0);
        expect(place.chip.top + CHIP_HEIGHT).toBeLessThanOrEqual(frame.height);
      }
    });
  }

  it("anchors a chip at the top left corner of its box", () => {
    const place = layoutMarkers(
      [{ ...entry("c", "cabinet", 0.09, 0.3), y: 0.4, height: 0.4 }],
      new Map([["c", "✓ Schrank · bleibt"]]),
      frame,
    )[0];
    expect(place?.chip.left).toBeCloseTo(0.09 * frame.width + 4);
    expect(place?.chip.top).toBeCloseTo(0.4 * frame.height + 4);
  });
});
