import { mkdir } from "node:fs/promises";
import { runCli } from "../args.ts";
import { HDRI_ASSET, download, resolveHdri, saveVerified } from "../hdri.ts";
import { HDRI_DIR } from "../paths.ts";

await runCli(async () => {
  const asset = await resolveHdri(HDRI_ASSET);
  await mkdir(HDRI_DIR, { recursive: true });
  for (const file of asset.files) {
    const bytes = await download(file.url);
    await saveVerified(HDRI_DIR, file.fileName, bytes, file.md5);
    console.log(
      JSON.stringify({
        file: file.fileName,
        bytes: bytes.byteLength,
        source: file.url,
      }),
    );
  }
  console.log(`${asset.name} by ${asset.authors.join(", ")}, CC0 (Poly Haven)`);
});
