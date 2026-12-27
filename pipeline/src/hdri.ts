import { createHash } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const HDRI_ASSET = "photo_studio_loft_hall";
export const HDRI_RESOLUTIONS = ["1k", "2k"] as const;
const API = "https://api.polyhaven.com";
/** Poly Haven serves files from `dl.polyhaven.org`; any host under these two domains is accepted. */
const TRUSTED_DOMAINS = ["polyhaven.org", "polyhaven.com"] as const;
/** A request that has not finished by then is abandoned instead of hanging the command. */
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 300_000;
/** Poly Haven asks API clients to identify themselves. */
const USER_AGENT = "vm-planner-pipeline";

const FilesSchema = z.object({
  hdri: z.record(
    z.string(),
    z.object({ hdr: z.object({ url: z.url(), md5: z.string() }).optional() }),
  ),
});

const InfoSchema = z.object({
  name: z.string(),
  authors: z.record(z.string(), z.string()),
});

export type HdriFile = {
  resolution: (typeof HDRI_RESOLUTIONS)[number];
  url: string;
  md5: string;
  fileName: string;
};

/** Throws unless `url` is https and on a Poly Haven host (an exact domain or a subdomain of it). */
export function assertTrustedUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Refusing to download from an invalid URL: ${url}`);
  }
  const trusted = TRUSTED_DOMAINS.some(
    (domain) =>
      parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`),
  );
  if (parsed.protocol !== "https:" || !trusted)
    throw new Error(
      `Refusing to download ${url}: it must be https on a Poly Haven host`,
    );
  return parsed;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(
      `GET ${url} failed: ${response.status} ${response.statusText}`,
    );
  return response.json();
}

export async function resolveHdri(
  asset: string = HDRI_ASSET,
): Promise<{ name: string; authors: string[]; files: HdriFile[] }> {
  const info = InfoSchema.parse(await getJson(`${API}/info/${asset}`));
  const files = FilesSchema.parse(await getJson(`${API}/files/${asset}`));
  return {
    name: info.name,
    authors: Object.keys(info.authors),
    files: HDRI_RESOLUTIONS.map((resolution) => {
      const entry = files.hdri[resolution]?.hdr;
      if (!entry) throw new Error(`${asset} has no ${resolution} .hdr file`);
      assertTrustedUrl(entry.url);
      return {
        resolution,
        url: entry.url,
        md5: entry.md5,
        fileName: `${asset}_${resolution}.hdr`,
      };
    }),
  };
}

export async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(assertTrustedUrl(url), {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(
      `GET ${url} failed: ${response.status} ${response.statusText}`,
    );
  // A redirect must not lead off Poly Haven either.
  assertTrustedUrl(response.url);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Writes `bytes` to `<dir>/<fileName>.part`, and renames it to `fileName` only when its MD5 is
 * `expectedMd5`. A failed or interrupted download therefore never leaves a file that looks complete.
 */
export async function saveVerified(
  dir: string,
  fileName: string,
  bytes: Uint8Array,
  expectedMd5: string,
): Promise<void> {
  const md5 = createHash("md5").update(bytes).digest("hex");
  if (md5 !== expectedMd5)
    throw new Error(
      `${fileName}: checksum ${md5} does not match ${expectedMd5}`,
    );
  const partial = join(dir, `${fileName}.part`);
  try {
    await writeFile(partial, bytes);
    await rename(partial, join(dir, fileName));
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}
