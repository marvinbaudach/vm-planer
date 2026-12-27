import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FIXTURES, buildFixture } from "./fixtures.ts";
import { buildModelsIndex } from "./models-index.ts";
import { ModelsIndexSchema } from "./schemas/models.ts";

describe("buildModelsIndex", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "vm-planner-models-"));
    const spec = FIXTURES[0];
    if (!spec) throw new Error("no fixtures defined");
    await writeFile(
      join(dir, `${spec.id}.glb`),
      (await buildFixture(spec)).glb,
    );
    await writeFile(join(dir, "notes.txt"), "ignored");
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("lists GLBs with the id and category stored by normalize", async () => {
    const index = ModelsIndexSchema.parse(await buildModelsIndex(dir));
    expect(index.models).toEqual([
      {
        id: "fixture-outerwear",
        category: "outerwear",
        url: "models/fixture-outerwear.glb",
        bytes: expect.any(Number),
      },
    ]);
  });
});
