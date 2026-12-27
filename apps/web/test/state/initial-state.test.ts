import { EXAMPLES, FORMATS } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { presetZones } from "../../src/domain/preset-zones.ts";
import {
  cameraPose,
  FIELD_OF_VIEW_DEG,
} from "../../src/scene/camera/presets.ts";
import { createInitialState } from "../../src/state/app-state.ts";
import { derive } from "../../src/state/derive.ts";

describe("initial state", () => {
  const state = createInitialState();

  it("starts on Flagship, Colour story applied, Daylight, Overview camera", () => {
    expect(state.formatId).toBe("flagship");
    expect(state.ruleSource).toEqual({
      kind: "example",
      exampleId: "colour-story",
    });
    expect(EXAMPLES.find((e) => e.id === "colour-story")?.guideline).toBe(
      state.editorText,
    );
    expect(state.mood).toBe("daylight");
    expect(state.cameraPreset).toBe("overview");
    expect(state.selection).toBeNull();
    expect(state.hoveredRuleId).toBeNull();
    expect(state.focusedRuleId).toBeNull();
    expect(state.pinnedRuleId).toBeNull();
    expect(state.status).toEqual({ kind: "idle" });
  });

  it("solves to a full arrangement with something for the evening mood to aim at", () => {
    const view = derive(state);
    expect(view.format).toBe(FORMATS.flagship);
    expect(view.result.placements.length).toBeGreaterThan(0);
    expect(view.heroTargets.length).toBeGreaterThan(0);
  });

  it("frames the whole room first, and offers an overview next to the zone presets", () => {
    const viewport = { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1.6 };
    const first = cameraPose(FORMATS.flagship, state.cameraPreset, viewport);
    expect(first.target[0]).toBeCloseTo(0);
    expect(first.target[2]).toBeCloseTo(0);
    expect(presetZones(FORMATS.flagship).length).toBeGreaterThan(0);
  });
});
