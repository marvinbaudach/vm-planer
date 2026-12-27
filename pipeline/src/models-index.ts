import { readFile, readdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { inspectGlb } from "./inspect.ts";
import type { ModelsIndex } from "./schemas/models.ts";

/**
 * Lists every readable GLB in `dir`; id and category come from the metadata `normalize` stored.
 * A file that cannot be parsed is left out and passed to `onSkip`, so one corrupt model does not
 * stop the whole index (and does not crash the preview page that loads it).
 */
export async function buildModelsIndex(
  dir: string,
  onSkip: (file: string, message: string) => void = () => {},
): Promise<ModelsIndex> {
  const files = (await readdir(dir))
    .filter((f) => extname(f) === ".glb")
    .sort();
  const entries = await Promise.all(
    files.map(async (file) => {
      try {
        const glb = await readFile(join(dir, file));
        const { meta } = await inspectGlb(glb);
        return {
          id: meta?.id ?? basename(file, ".glb"),
          category: meta?.category ?? null,
          url: `models/${file}`,
          bytes: glb.byteLength,
        };
      } catch (error) {
        onSkip(file, error instanceof Error ? error.message : String(error));
        return null;
      }
    }),
  );
  return { models: entries.filter((entry) => entry !== null) };
}
