import { standardsOf, type BrandStandards } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { CHECK_SYSTEM, checkStandards } from "../src/wall/check-prompt.ts";
import { checkRender } from "../src/wall/check.ts";
import { plainPng } from "./support/images.ts";
import { scriptedModel } from "./support/scripted-model.ts";
import { LIGHT, REGION, renderForm } from "./support/wall-render.ts";
import { wallHarness } from "./support/wall.ts";

const FULL: BrandStandards = {
  mannequin: "a matte sand-beige shop mannequin of a man",
  mannequinShoes: "plain white leather low-top trainers",
  trousersHanging: "folded once over the bar of its hanger",
};

describe("checkStandards", () => {
  it("is the one paragraph, naming the three standards in this order", () => {
    expect(checkStandards(FULL)).toBe(
      "Standards of this brand, never a deviation: each new mannequin is a matte sand-beige shop mannequin of a man; a dressed mannequin wears plain white leather low-top trainers; trousers on a rail are each folded once over the bar of its hanger.",
    );
  });

  it("names only the fields the brand has", () => {
    expect(checkStandards({ mannequinShoes: FULL.mannequinShoes })).toBe(
      "Standards of this brand, never a deviation: a dressed mannequin wears plain white leather low-top trainers.",
    );
    expect(checkStandards({ trousersHanging: FULL.trousersHanging })).toBe(
      "Standards of this brand, never a deviation: trousers on a rail are each folded once over the bar of its hanger.",
    );
  });

  it("reads BOSS's full trousers standard from the collection", () => {
    expect(checkStandards(standardsOf("boss"))).toContain(
      `trousers on a rail are each ${String(standardsOf("boss")?.trousersHanging)}`,
    );
  });

  it.each([[undefined], [{}]])("is nothing for %j", (standards) => {
    expect(checkStandards(standards)).toBeUndefined();
  });
});

describe("checkRender with standards", () => {
  const run = async (standards?: BrandStandards) => {
    const model = scriptedModel([{ toolInput: { findings: [] } }]);
    await checkRender({
      picture: await plainPng(600, 400, [200, 200, 200]),
      sketch: await plainPng(300, 200, [10, 200, 10]),
      spec: { region: REGION, arrangement: [] },
      ...(standards === undefined ? {} : { standards }),
      model,
    });
    return model.requests[0];
  };

  it("appends the paragraph after the pinned system text, which stays as it is", async () => {
    expect((await run(FULL))?.system).toEqual([
      CHECK_SYSTEM,
      checkStandards(FULL),
    ]);
  });

  it("without standards sends the system text alone, as before", async () => {
    expect((await run())?.system).toEqual([CHECK_SYSTEM]);
    expect((await run({}))?.system).toEqual([CHECK_SYSTEM]);
  });
});

describe("POST /api/wall/render/check with a collection", () => {
  const post = async (collection?: unknown) => {
    const model = scriptedModel([{ toolInput: { findings: [] } }]);
    const harness = wallHarness({ model });
    const response = await harness.postTo(
      "render/check",
      await renderForm({
        spec: {
          region: REGION,
          light: LIGHT,
          refs: [],
          ...(collection === undefined ? {} : { collection }),
        },
      }),
    );
    return { model, response };
  };

  it.each(["boss", "maxmara", "ralphlauren", "akris"])(
    "adds the standards of %s after the system text",
    async (id) => {
      const { model, response } = await post(id);
      expect(response.status).toBe(200);
      expect(model.requests[0]?.system).toEqual([
        CHECK_SYSTEM,
        checkStandards(standardsOf(id)),
      ]);
      expect(model.requests[0]?.system[1]).toContain(
        standardsOf(id)?.mannequinShoes,
      );
    },
  );

  it("answers 400 invalid_input for an unknown collection, before the model", async () => {
    const { model, response } = await post("nobody");
    expect(response.status).toBe(400);
    expect(
      ((await response.json()) as { error: { code: string } }).error.code,
    ).toBe("invalid_input");
    expect(model.requests).toHaveLength(0);
  });
});
