import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { inspectImage } from "../image/open.ts";
import { toUploadPng } from "../image/prepare.ts";
import type { CaseSpec } from "./case.ts";
import { referencedProducts } from "./prompts.ts";

/** A case file that is missing, outside the case folder or not a usable image. */
export class CaseFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CaseFileError";
  }
}

export type CaseFiles = {
  readonly photo: Buffer;
  readonly sketch: Buffer;
  /** Upload-ready PNGs of the referenced products, in `referencedProducts` order. */
  readonly productUploads: readonly Buffer[];
};

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The real path of `name` inside `caseDir`. The schema already refuses absolute
 * names and `..`; this closes the remaining gap, a symlink that points out.
 */
export async function resolveCaseFile(
  caseDir: string,
  name: string,
): Promise<string> {
  let root: string;
  let resolved: string;
  try {
    root = await realpath(caseDir);
    resolved = await realpath(path.resolve(root, name));
  } catch (error) {
    throw new CaseFileError(`${name}: cannot be opened (${reason(error)})`);
  }
  const relative = path.relative(root, resolved);
  if (
    relative === "" ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new CaseFileError(
      `${name}: resolves to a place outside the case folder`,
    );
  }
  let isFile: boolean;
  try {
    isFile = (await stat(resolved)).isFile();
  } catch (error) {
    throw new CaseFileError(`${name}: cannot be opened (${reason(error)})`);
  }
  if (!isFile) {
    throw new CaseFileError(`${name}: is not a file`);
  }
  return resolved;
}

async function readCaseImage(caseDir: string, name: string): Promise<Buffer> {
  const file = await resolveCaseFile(caseDir, name);
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch (error) {
    throw new CaseFileError(`${name}: cannot be read (${reason(error)})`);
  }
  try {
    await inspectImage(bytes);
  } catch (error) {
    throw new CaseFileError(`${name}: ${reason(error)}`);
  }
  return bytes;
}

/**
 * Reads and checks every file the case names, so that a typo or an unusable
 * image fails the run before the first call that costs money. Products no
 * placement uses are checked too: they are probably a mistake in the case.
 */
export async function loadCaseFiles(
  caseDir: string,
  spec: CaseSpec,
): Promise<CaseFiles> {
  const photo = await readCaseImage(caseDir, spec.photo);
  const sketch = await readCaseImage(caseDir, spec.sketch);
  const products = await Promise.all(
    spec.products.map((product) => readCaseImage(caseDir, product.image)),
  );
  try {
    // A full decode: the header can look fine on a damaged file.
    await toUploadPng(sketch);
  } catch (error) {
    throw new CaseFileError(`${spec.sketch}: ${reason(error)}`);
  }
  const productUploads = await Promise.all(
    referencedProducts(spec).map(async (index) => {
      const bytes = products[index];
      if (bytes === undefined) {
        throw new CaseFileError(`No product at index ${String(index)}`);
      }
      try {
        return await toUploadPng(bytes);
      } catch (error) {
        throw new CaseFileError(
          `${spec.products[index]?.image ?? "product"}: ${reason(error)}`,
        );
      }
    }),
  );
  return { photo, sketch, productUploads };
}
