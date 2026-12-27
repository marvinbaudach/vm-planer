import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  normalizeGuideline,
  RuleSetDraftSchema,
  type RuleSetDraft,
} from "@vm-planner/core";
import { z } from "zod";

/** Everything that decides whether a cached translation may be reused. */
export type CacheLookup = {
  guideline: string;
  catalogVersion: string;
  promptVersion: string;
  model: string;
};

const CacheEntrySchema = z.object({
  model: z.string(),
  promptVersion: z.string(),
  catalogVersion: z.string(),
  draft: RuleSetDraftSchema,
  createdAt: z.string(),
});

export type CacheEntry = z.infer<typeof CacheEntrySchema>;

export type RuleCache = {
  /** A missing, unreadable, invalid or mismatching entry is a miss. */
  get(lookup: CacheLookup): Promise<CacheEntry | undefined>;
  put(lookup: CacheLookup, draft: RuleSetDraft, createdAt: Date): Promise<void>;
};

/**
 * sha256 over the normalised guideline, catalog version, prompt version and
 * model id. JSON encoding keeps the four parts unambiguous.
 */
export function cacheKey(lookup: CacheLookup): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        normalizeGuideline(lookup.guideline),
        lookup.catalogVersion,
        lookup.promptVersion,
        lookup.model,
      ]),
    )
    .digest("hex");
}

/** JSON files `<dir>/<key>.json`, written to a temp file and renamed. */
export function createFileCache(dir: string): RuleCache {
  const pathFor = (lookup: CacheLookup): string =>
    join(dir, `${cacheKey(lookup)}.json`);

  return {
    async get(lookup) {
      let text: string;
      try {
        text = await readFile(pathFor(lookup), "utf8");
      } catch {
        return undefined;
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return undefined;
      }
      const parsed = CacheEntrySchema.safeParse(json);
      if (!parsed.success) return undefined;
      const entry = parsed.data;
      const matches =
        entry.model === lookup.model &&
        entry.promptVersion === lookup.promptVersion &&
        entry.catalogVersion === lookup.catalogVersion;
      return matches ? entry : undefined;
    },

    async put(lookup, draft, createdAt) {
      const entry: CacheEntry = {
        model: lookup.model,
        promptVersion: lookup.promptVersion,
        catalogVersion: lookup.catalogVersion,
        draft,
        createdAt: createdAt.toISOString(),
      };
      const target = pathFor(lookup);
      const temp = `${target}.${randomUUID()}.tmp`;
      await mkdir(dir, { recursive: true });
      await writeFile(temp, JSON.stringify(entry), "utf8");
      await rename(temp, target);
    },
  };
}
