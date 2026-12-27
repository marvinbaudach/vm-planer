import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runCli } from "../args.ts";
import { buildModelsIndex } from "../models-index.ts";
import { MODELS_DIR } from "../paths.ts";

await runCli(async () => {
  await mkdir(MODELS_DIR, { recursive: true });
  const index = await buildModelsIndex(MODELS_DIR, (file, message) =>
    console.error(`skipped ${file}: ${message}`),
  );
  await writeFile(
    join(MODELS_DIR, "index.json"),
    `${JSON.stringify(index, null, 2)}\n`,
  );
  console.log(`${index.models.length} model(s) listed in models/index.json`);
});
