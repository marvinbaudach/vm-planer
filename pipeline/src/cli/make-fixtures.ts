import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runCli } from "../args.ts";
import { buildReport, checkGlb } from "../check.ts";
import { FIXTURES, buildFixture } from "../fixtures.ts";
import { buildModelsIndex } from "../models-index.ts";
import { MODELS_DIR } from "../paths.ts";

await runCli(async () => {
  await mkdir(MODELS_DIR, { recursive: true });
  const reports = [];
  for (const spec of FIXTURES) {
    const { glb, summary } = await buildFixture(spec);
    const file = `${spec.id}.glb`;
    await writeFile(join(MODELS_DIR, file), glb);
    reports.push(await checkGlb(glb, file));
    console.log(
      JSON.stringify({
        out: join(MODELS_DIR, file),
        triangles: summary.triangles,
        bytes: summary.bytes,
      }),
    );
  }
  // The preview and bench pages read these two files, so the fixtures work out of the box.
  const index = await buildModelsIndex(MODELS_DIR, (file, message) =>
    console.error(`skipped ${file}: ${message}`),
  );
  await writeFile(
    join(MODELS_DIR, "index.json"),
    `${JSON.stringify(index, null, 2)}\n`,
  );
  await writeFile(
    join(MODELS_DIR, "report.json"),
    `${JSON.stringify(buildReport(reports), null, 2)}\n`,
  );
});
