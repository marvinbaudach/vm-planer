import { EXAMPLES } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  initialStateFromSearch,
  parseDeepLink,
} from "../../src/state/deep-link.ts";
import { createInitialState } from "../../src/state/app-state.ts";

describe("parseDeepLink", () => {
  it("reads format, mood, view and example, with or without the question mark", () => {
    const expected = {
      formatId: "store",
      mood: "evening",
      view: "center",
      exampleId: "quiet-luxury",
    };
    const search = "format=store&mood=evening&view=center&example=quiet-luxury";
    expect(parseDeepLink(`?${search}`)).toEqual(expected);
    expect(parseDeepLink(search)).toEqual(expected);
  });

  it("ignores unknown and empty values and unrelated parameters", () => {
    expect(
      parseDeepLink("?format=mall&mood=neon&example=nope&view=&utm=1"),
    ).toEqual({});
    expect(parseDeepLink("")).toEqual({});
  });

  it("is case-sensitive and keeps what is valid next to what is not", () => {
    expect(parseDeepLink("?mood=Evening&format=flagship")).toEqual({
      formatId: "flagship",
    });
  });
});

describe("initialStateFromSearch", () => {
  it("is the standard start without parameters or with only unknown ones", () => {
    expect(initialStateFromSearch("")).toEqual(createInitialState());
    expect(initialStateFromSearch("?format=mall&mood=neon")).toEqual(
      createInitialState(),
    );
  });

  it("applies example, format and mood through the reducer", () => {
    const state = initialStateFromSearch(
      "?example=quiet-luxury&format=shop-in-shop&mood=boutique",
    );
    const example = EXAMPLES.find((e) => e.id === "quiet-luxury");
    expect(state.formatId).toBe("shop-in-shop");
    expect(state.mood).toBe("boutique");
    expect(state.ruleSource).toEqual({
      kind: "example",
      exampleId: "quiet-luxury",
    });
    expect(state.editorText).toBe(example?.guideline);
    expect(state.loadedExampleId).toBe("quiet-luxury");
  });

  it("accepts the overview, a zone of the final format and a fixture of it", () => {
    expect(initialStateFromSearch("?view=overview").cameraPreset).toBe(
      "overview",
    );
    expect(initialStateFromSearch("?view=wall-back").cameraPreset).toBe(
      "wall-back",
    );
    expect(
      initialStateFromSearch("?format=store&view=window-mq").cameraPreset,
    ).toEqual({ kind: "fixture", fixtureId: "window-mq" });
  });

  it("checks the view against the final format, whatever the parameter order", () => {
    // The shop-in-shop has no window zone.
    const state = initialStateFromSearch("?view=window&format=shop-in-shop");
    expect(state.formatId).toBe("shop-in-shop");
    expect(state.cameraPreset).toBe("overview");
    expect(initialStateFromSearch("?view=nonsense").cameraPreset).toBe(
      "overview",
    );
  });
});
