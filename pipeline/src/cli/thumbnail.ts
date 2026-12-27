import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { parseCli, runCli } from "../args.ts";
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
  makeThumbnail,
} from "../thumbnail.ts";

const ArgsSchema = z.object({
  image: z.string().min(1),
  out: z.string().min(1),
});

await runCli(async () => {
  const { values, positionals } = parseCli(process.argv.slice(2), {
    out: { type: "string" },
  });
  const args = ArgsSchema.parse({ image: positionals[0], out: values.out });
  await mkdir(dirname(args.out), { recursive: true });
  await writeFile(args.out, await makeThumbnail(args.image));
  console.log(
    JSON.stringify({
      out: args.out,
      width: THUMBNAIL_WIDTH,
      height: THUMBNAIL_HEIGHT,
    }),
  );
});
