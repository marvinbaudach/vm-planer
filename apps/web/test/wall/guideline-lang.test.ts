import { collectionById, createFixture, type Fixture } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { resolveGuideline } from "../../src/wall/guideline.ts";
import { setLang } from "../../src/wall/lang.ts";
import { inEnglish } from "./english.ts";
import { createWorld, persist, putGatedProject } from "./world.ts";
import { TEST_COLLECTION } from "./test-collection.ts";

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

async function open() {
  const world = createWorld();
  const project = await putGatedProject(world.images, { fixtures: [rail()] });
  persist(world, { step: 2, project });
  return { world, store: world.newStore(), project };
}

describe("the example guideline follows the page", () => {
  inEnglish();

  it("resolves null to the brand's example in the page's language", async () => {
    const { project } = await open();
    expect(resolveGuideline(null, project)).toBe(TEST_COLLECTION.en.guideline);
    setLang("de");
    expect(resolveGuideline(null, project)).toBe(TEST_COLLECTION.guideline);
  });

  it("leaves a text the user wrote as it is, in both languages", async () => {
    const { project } = await open();
    expect(resolveGuideline("Only coats.", project)).toBe("Only coats.");
    setLang("de");
    expect(resolveGuideline("Only coats.", project)).toBe("Only coats.");
  });

  it("sends the English example with a stocking in English", async () => {
    const { world, store } = await open();
    await store.getState().arrange();
    expect(world.api.arrangeCalls[0]?.guideline).toBe(
      TEST_COLLECTION.en.guideline,
    );
  });

  it("stores the example of either language as null", async () => {
    const { store } = await open();
    store.getState().setGuideline(TEST_COLLECTION.en.guideline);
    expect(store.getState().guideline).toBeNull();
    store.getState().setGuideline(TEST_COLLECTION.guideline);
    expect(store.getState().guideline).toBeNull();
    store.getState().setGuideline("Only coats.");
    expect(store.getState().guideline).toBe("Only coats.");
  });

  it("does not take another brand's example for this one's", async () => {
    const { store } = await open();
    store.getState().setGuideline(collectionById("akris").en.guideline);
    expect(store.getState().guideline).toBe(
      collectionById("akris").en.guideline,
    );
  });

  it("reads a stored example of either language as null after a reload", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, { fixtures: [rail()] });
    for (const stored of [
      TEST_COLLECTION.en.guideline,
      TEST_COLLECTION.guideline,
    ]) {
      world.storage.setItem(
        "wall-configurator",
        JSON.stringify({
          state: { step: 2, project, guideline: stored },
          version: 1,
        }),
      );
      expect(world.newStore().getState().guideline).toBeNull();
    }
  });
});
