import { copyFile, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cacheKey, createFileCache, type CacheLookup } from "../src/cache.ts";
import { HERO_GUIDELINE, heroDraft } from "./support/draft.ts";

const lookup: CacheLookup = {
  guideline: HERO_GUIDELINE,
  catalogVersion: "v1",
  promptVersion: "p1",
  model: "m1",
};
const NOW = new Date("2026-11-20T12:00:00Z");

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "vm-cache-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("cacheKey", () => {
  it("ignores spacing, not content", () => {
    const spaced = {
      ...lookup,
      guideline: "  Keep it calm.\n\n Hero pieces at eye level. ",
    };
    expect(cacheKey(spaced)).toBe(cacheKey(lookup));
    expect(cacheKey({ ...lookup, guideline: "Other." })).not.toBe(
      cacheKey(lookup),
    );
  });

  it("changes with model id, prompt version and catalog version", () => {
    const keys = [
      cacheKey(lookup),
      cacheKey({ ...lookup, model: "m2" }),
      cacheKey({ ...lookup, promptVersion: "p2" }),
      cacheKey({ ...lookup, catalogVersion: "v2" }),
    ];
    expect(new Set(keys).size).toBe(4);
  });
});

describe("createFileCache", () => {
  it("misses, stores, then hits with the stored fields", async () => {
    const cache = createFileCache(dir);
    expect(await cache.get(lookup)).toBeUndefined();
    await cache.put(lookup, heroDraft, NOW);
    expect(await cache.get(lookup)).toEqual({
      model: "m1",
      promptVersion: "p1",
      catalogVersion: "v1",
      draft: heroDraft,
      createdAt: NOW.toISOString(),
    });
  });

  it("creates the directory and leaves no temp file behind", async () => {
    const nested = join(dir, "a", "b");
    await createFileCache(nested).put(lookup, heroDraft, NOW);
    expect(await readdir(nested)).toEqual([`${cacheKey(lookup)}.json`]);
  });

  it("treats a corrupt file as a miss", async () => {
    await writeFile(join(dir, `${cacheKey(lookup)}.json`), "{not json");
    expect(await createFileCache(dir).get(lookup)).toBeUndefined();
  });

  it("treats a schema-invalid entry as a miss", async () => {
    await writeFile(
      join(dir, `${cacheKey(lookup)}.json`),
      JSON.stringify({ model: "m1", draft: { rules: "x" } }),
    );
    expect(await createFileCache(dir).get(lookup)).toBeUndefined();
  });

  it("treats an entry recorded for other versions as a miss", async () => {
    const cache = createFileCache(dir);
    await cache.put({ ...lookup, model: "other" }, heroDraft, NOW);
    // Same file name, wrong recorded model: copy the entry under this key.
    const otherFile = `${cacheKey({ ...lookup, model: "other" })}.json`;
    await copyFile(join(dir, otherFile), join(dir, `${cacheKey(lookup)}.json`));
    expect(await cache.get(lookup)).toBeUndefined();
  });

  it("does not share entries between model ids", async () => {
    const cache = createFileCache(dir);
    await cache.put(lookup, heroDraft, NOW);
    expect(await cache.get({ ...lookup, model: "m2" })).toBeUndefined();
    expect(await cache.get({ ...lookup, promptVersion: "p2" })).toBeUndefined();
  });
});
