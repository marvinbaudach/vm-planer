import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertTrustedUrl, saveVerified } from "./hdri.ts";

describe("assertTrustedUrl", () => {
  it("accepts https on Poly Haven hosts", () => {
    expect(() =>
      assertTrustedUrl("https://dl.polyhaven.org/file/ph-assets/a.hdr"),
    ).not.toThrow();
    expect(() => assertTrustedUrl("https://polyhaven.com/a/b")).not.toThrow();
  });

  it("rejects http, other hosts and look-alike hosts", () => {
    for (const url of [
      "http://dl.polyhaven.org/a.hdr",
      "https://example.com/a.hdr",
      "https://evilpolyhaven.org/a.hdr",
      "https://polyhaven.org.evil.example/a.hdr",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(() => assertTrustedUrl(url), url).toThrow();
    }
  });
});

describe("saveVerified", () => {
  let dir: string;
  const bytes = new TextEncoder().encode("hdr bytes");
  const md5 = createHash("md5").update(bytes).digest("hex");

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "vm-planner-hdri-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes the file once the checksum matches and leaves no .part", async () => {
    await saveVerified(dir, "a.hdr", bytes, md5);
    expect(new Uint8Array(await readFile(join(dir, "a.hdr")))).toEqual(bytes);
    expect(await readdir(dir)).toEqual(["a.hdr"]);
  });

  it("leaves nothing behind on a checksum mismatch", async () => {
    await expect(
      saveVerified(dir, "a.hdr", bytes, "0".repeat(32)),
    ).rejects.toThrow(/checksum/);
    expect(await readdir(dir)).toEqual([]);
  });
});
