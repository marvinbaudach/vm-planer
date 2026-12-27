import {
  chmod,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CaseSchema } from "../src/probe/case.ts";
import type { CaseSpec } from "../src/probe/case.ts";
import {
  CaseFileError,
  loadCaseFiles,
  resolveCaseFile,
} from "../src/probe/case-files.ts";

const exampleCase: unknown = JSON.parse(
  readFileSync(
    new URL("../probe/cases/example/case.json", import.meta.url),
    "utf8",
  ),
);

function withChange(change: Record<string, unknown>): unknown {
  return { ...(exampleCase as Record<string, unknown>), ...change };
}

const goodProduct = { name: "Camel coat", image: "p.png" };

describe("CaseSchema", () => {
  it("accepts the example case", () => {
    expect(CaseSchema.safeParse(exampleCase).success).toBe(true);
  });

  it.each([
    ["/etc/passwd"],
    ["C:\\Windows\\x.png"],
    ["\\\\server\\share\\x.png"],
    ["../outside.png"],
    ["sub/../../outside.png"],
    ["sub\\..\\..\\outside.png"],
  ])("rejects the file name %s", (name) => {
    expect(CaseSchema.safeParse(withChange({ photo: name })).success).toBe(
      false,
    );
    expect(CaseSchema.safeParse(withChange({ sketch: name })).success).toBe(
      false,
    );
    expect(
      CaseSchema.safeParse(
        withChange({ products: [{ name: "x", image: name }] }),
      ).success,
    ).toBe(false);
  });

  it.each([["..foo.png"], ["shots/..hidden.png"], ["a..b/photo.png"]])(
    "accepts %s: a dot run inside a name is not a parent segment",
    (name) => {
      expect(CaseSchema.safeParse(withChange({ photo: name })).success).toBe(
        true,
      );
    },
  );

  it("accepts a file in a sub folder", () => {
    expect(
      CaseSchema.safeParse(withChange({ photo: "shots/photo.jpg" })).success,
    ).toBe(true);
  });

  it.each([
    ["a line break", "Camel\ncoat"],
    ["a carriage return", "Camel\rcoat"],
    ["a double quote", 'Camel "maxmara-icon-coat"'],
    ["more than 80 characters", "x".repeat(81)],
  ])("rejects a product name with %s", (_what, name) => {
    expect(
      CaseSchema.safeParse(
        withChange({
          products: [{ name, image: "p.png" }],
          placements: [],
        }),
      ).success,
    ).toBe(false);
  });

  it("limits kept fixtures", () => {
    const parse = (keptFixtures: readonly string[]) =>
      CaseSchema.safeParse(withChange({ keptFixtures })).success;
    expect(parse(["x".repeat(200)])).toBe(true);
    expect(parse(["x".repeat(201)])).toBe(false);
    expect(parse(["one\ntwo"])).toBe(false);
    expect(parse(Array.from({ length: 21 }, () => "rail"))).toBe(false);
  });

  it("limits the number of fixtures and placements", () => {
    const base = exampleCase as CaseSpec;
    const fixture = base.fixtures[0];
    const placement = base.placements[0];
    if (fixture === undefined || placement === undefined) {
      throw new Error("the example case needs a fixture and a placement");
    }
    expect(
      CaseSchema.safeParse(
        withChange({
          fixtures: Array.from({ length: 21 }, (_, i) => ({
            ...fixture,
            number: i + 1,
          })),
          placements: [],
        }),
      ).success,
    ).toBe(false);
    expect(
      CaseSchema.safeParse(
        withChange({ placements: Array.from({ length: 21 }, () => placement) }),
      ).success,
    ).toBe(false);
  });
});

let root = "";
let caseDir = "";

const png = (): Promise<Buffer> =>
  sharp({
    create: {
      width: 16,
      height: 12,
      channels: 4,
      background: { r: 10, g: 20, b: 30, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

function spec(overrides: Partial<CaseSpec> = {}): CaseSpec {
  return {
    ...(exampleCase as CaseSpec),
    photo: "photo.png",
    sketch: "sketch.png",
    products: [goodProduct],
    placements: [{ fixture: 1, productIndex: 0, display: "flat", quantity: 1 }],
    ...overrides,
  };
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "probe-case-"));
  caseDir = path.join(root, "case");
  await mkdir(caseDir);
  for (const name of ["photo.png", "sketch.png", "p.png"]) {
    await writeFile(path.join(caseDir, name), await png());
  }
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("resolveCaseFile", () => {
  it("resolves a file inside the case folder", async () => {
    const resolved = await resolveCaseFile(caseDir, "photo.png");
    expect(path.basename(resolved)).toBe("photo.png");
  });

  it("refuses a symlink that points out of the folder", async () => {
    await writeFile(path.join(root, "secret.png"), await png());
    await symlink(
      path.join(root, "secret.png"),
      path.join(caseDir, "link.png"),
    );
    await expect(resolveCaseFile(caseDir, "link.png")).rejects.toThrow(
      /outside the case folder/,
    );
  });

  it("refuses a symlinked folder that points out", async () => {
    await mkdir(path.join(root, "elsewhere"));
    await writeFile(path.join(root, "elsewhere", "x.png"), await png());
    await symlink(path.join(root, "elsewhere"), path.join(caseDir, "dir"));
    await expect(resolveCaseFile(caseDir, "dir/x.png")).rejects.toThrow(
      CaseFileError,
    );
  });

  it("accepts a file whose name merely starts with two dots", async () => {
    await writeFile(path.join(caseDir, "..foo.png"), await png());
    const resolved = await resolveCaseFile(caseDir, "..foo.png");
    expect(path.basename(resolved)).toBe("..foo.png");
  });

  // Root reads any file, so the permission cannot be denied there.
  it.skipIf(process.getuid?.() === 0)(
    "reports an unreadable file as a case file error",
    async () => {
      const file = path.join(caseDir, "photo.png");
      await chmod(file, 0o000);
      await expect(loadCaseFiles(caseDir, spec())).rejects.toThrow(
        /photo\.png: cannot be read/,
      );
      await expect(loadCaseFiles(caseDir, spec())).rejects.toThrow(
        CaseFileError,
      );
    },
  );

  it("reports a missing file by its name", async () => {
    await expect(resolveCaseFile(caseDir, "nope.png")).rejects.toThrow(
      /nope\.png/,
    );
  });
});

describe("loadCaseFiles", () => {
  it("returns the photo, the sketch and the referenced products as PNG", async () => {
    const files = await loadCaseFiles(caseDir, spec());
    expect(files.photo.length).toBeGreaterThan(0);
    expect(files.sketch.length).toBeGreaterThan(0);
    expect(files.productUploads).toHaveLength(1);
  });

  it("fails on an unreferenced product that is missing", async () => {
    const files = spec({
      products: [goodProduct, { name: "Unused", image: "gone.png" }],
    });
    await expect(loadCaseFiles(caseDir, files)).rejects.toThrow(/gone\.png/);
  });

  it("fails on a product that is not a usable image", async () => {
    await writeFile(path.join(caseDir, "p.png"), "not an image");
    await expect(loadCaseFiles(caseDir, spec())).rejects.toThrow(CaseFileError);
  });

  it("fails on a format the probe does not accept", async () => {
    await writeFile(
      path.join(caseDir, "sketch.png"),
      await sharp(await png())
        .tiff()
        .toBuffer(),
    );
    await expect(loadCaseFiles(caseDir, spec())).rejects.toThrow(
      /Unsupported image format/,
    );
  });
});
