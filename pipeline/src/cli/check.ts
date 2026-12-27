import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { parseCli, runCli } from "../args.ts";
import { buildReport, checkFile, formatReport } from "../check.ts";
import { CategorySchema } from "../schemas/category.ts";

const ArgsSchema = z.object({
  files: z.array(z.string().min(1)).min(1, "give at least one GLB file"),
  category: CategorySchema.optional(),
  json: z.string().min(1).optional(),
});

await runCli(async () => {
  const { values, positionals } = parseCli(process.argv.slice(2), {
    category: { type: "string" },
    json: { type: "string" },
  });
  const args = ArgsSchema.parse({ ...values, files: positionals });
  const reports = await Promise.all(
    args.files.map((file) => checkFile(file, args.category)),
  );
  const report = buildReport(reports);
  console.log(formatReport(report));
  if (args.json) {
    await mkdir(dirname(args.json), { recursive: true });
    await writeFile(args.json, `${JSON.stringify(report, null, 2)}\n`);
  }
  if (!report.ok) process.exitCode = 1;
});
