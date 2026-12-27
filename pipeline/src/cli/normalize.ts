import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, dirname, extname } from "node:path";
import { z } from "zod";
import { Vec3FromString, parseCli, runCli } from "../args.ts";
import { normalizeGlb } from "../normalize.ts";
import { CategorySchema } from "../schemas/category.ts";

const ArgsSchema = z.object({
  in: z.string().min(1),
  out: z.string().min(1),
  category: CategorySchema,
  rotate: Vec3FromString.optional(),
  id: z.string().min(1).optional(),
});

await runCli(async () => {
  const { values } = parseCli(process.argv.slice(2), {
    in: { type: "string" },
    out: { type: "string" },
    category: { type: "string" },
    rotate: { type: "string" },
    id: { type: "string" },
  });
  const args = ArgsSchema.parse(values);
  const id = args.id ?? basename(args.in, extname(args.in));
  const { glb, summary } = await normalizeGlb(await readFile(args.in), {
    id,
    category: args.category,
    ...(args.rotate ? { rotateDeg: args.rotate } : {}),
  });
  await mkdir(dirname(args.out), { recursive: true });
  await writeFile(args.out, glb);
  console.log(JSON.stringify({ out: args.out, ...summary }));
});
