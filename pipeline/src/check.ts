import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { CATEGORY_LENGTH_CM, type Category } from "./schemas/category.ts";
import {
  HEIGHT_TOLERANCE,
  MAX_TEXTURE_PX,
  MAX_TRIANGLES,
  ORIGIN_TOLERANCE_CM,
  WEBP_MIME,
} from "./budget.ts";
import { inspectGlb, type GlbStats } from "./inspect.ts";
import type { CheckReport, FileReport } from "./schemas/models.ts";

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const round1 = (value: number): number => Math.round(value * 10) / 10;

function violationsOf(stats: GlbStats, category: Category | null): string[] {
  if (stats.triangles === 0)
    return ["no geometry: the default scene has no triangles"];
  const violations: string[] = [];
  if (stats.triangles > MAX_TRIANGLES)
    violations.push(
      `${stats.triangles} triangles exceed the ${MAX_TRIANGLES} budget`,
    );
  for (const texture of stats.textures) {
    if (texture.width < 1 || texture.height < 1)
      violations.push(`texture ${texture.name} has an unreadable size`);
    if (Math.max(texture.width, texture.height) > MAX_TEXTURE_PX) {
      violations.push(
        `texture ${texture.name} is ${texture.width}x${texture.height}, limit ${MAX_TEXTURE_PX} px`,
      );
    }
    if (texture.mimeType !== WEBP_MIME)
      violations.push(
        `texture ${texture.name} is ${texture.mimeType}, not WebP`,
      );
  }
  const { max, center, size } = stats.bboxCm;
  if (Math.abs(max[1]) > ORIGIN_TOLERANCE_CM) {
    violations.push(
      `bbox top is at y = ${round1(max[1])} cm, expected 0 +/- ${ORIGIN_TOLERANCE_CM} cm`,
    );
  }
  if (
    Math.abs(center[0]) > ORIGIN_TOLERANCE_CM ||
    Math.abs(center[2]) > ORIGIN_TOLERANCE_CM
  ) {
    violations.push(
      `bbox centre is at x = ${round1(center[0])} cm, z = ${round1(center[2])} cm, expected 0 +/- ${ORIGIN_TOLERANCE_CM} cm`,
    );
  }
  if (category === null) {
    violations.push(
      "category unknown: pass --category or normalize the model first",
    );
  } else {
    const expected = CATEGORY_LENGTH_CM[category];
    if (Math.abs(size[1] - expected) > expected * HEIGHT_TOLERANCE) {
      violations.push(
        `height ${round1(size[1])} cm is not within ${HEIGHT_TOLERANCE * 100}% of ${expected} cm (${category})`,
      );
    }
  }
  if (stats.materialCount === 0) {
    violations.push("no materials: no primitive references one");
  } else if (stats.materialsWithSheen < stats.materialCount) {
    violations.push(
      `${stats.materialCount - stats.materialsWithSheen} of ${stats.materialCount} materials lack KHR_materials_sheen`,
    );
  }
  if (stats.materialCount > 0 && stats.primitivesWithoutMaterial > 0) {
    violations.push(
      `${stats.primitivesWithoutMaterial} primitive(s) without material`,
    );
  }
  return violations;
}

/** Checks one GLB against the asset budget. `category` overrides the one stored in the file. */
export async function checkGlb(
  glb: Uint8Array,
  file: string,
  category?: Category,
): Promise<FileReport> {
  const stats = await inspectGlb(glb);
  const effective = category ?? stats.meta?.category ?? null;
  return {
    file,
    category: effective,
    triangles: stats.triangles,
    textures: stats.textures,
    bboxCm: stats.bboxCm,
    bytes: glb.byteLength,
    violations: violationsOf(stats, effective),
  };
}

const ZERO: [number, number, number] = [0, 0, 0];

/** Report entry for a file that could not be read or parsed: the failure is the violation. */
export function unreadableReport(
  file: string,
  bytes: number,
  message: string,
  category: Category | null = null,
): FileReport {
  return {
    file,
    category,
    triangles: 0,
    textures: [],
    bboxCm: { min: ZERO, max: ZERO, size: ZERO, center: ZERO },
    bytes,
    violations: [`could not be read as a GLB: ${message}`],
  };
}

/** Like `checkGlb`, but a corrupt or unreadable file becomes a violation instead of an error. */
export async function checkFile(
  path: string,
  category?: Category,
): Promise<FileReport> {
  const file = basename(path);
  let glb: Uint8Array;
  try {
    glb = await readFile(path);
  } catch (error) {
    return unreadableReport(file, 0, errorMessage(error), category ?? null);
  }
  try {
    return await checkGlb(glb, file, category);
  } catch (error) {
    return unreadableReport(
      file,
      glb.byteLength,
      errorMessage(error),
      category ?? null,
    );
  }
}

export function buildReport(files: readonly FileReport[]): CheckReport {
  return {
    ok: files.every((f) => f.violations.length === 0),
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    files: [...files],
  };
}

export function formatReport(report: CheckReport): string {
  const lines = report.files.map((f) => {
    const textures =
      f.textures
        .map(
          (t) => `${t.width}x${t.height} ${t.mimeType.replace("image/", "")}`,
        )
        .join(", ") || "none";
    const size = f.bboxCm.size.map(round1).join(" x ");
    const head = `${f.violations.length === 0 ? "OK  " : "FAIL"} ${f.file}: ${f.triangles} tris, textures [${textures}], bbox ${size} cm, ${f.bytes} bytes`;
    return [head, ...f.violations.map((v) => `       - ${v}`)].join("\n");
  });
  return [
    ...lines,
    `total ${report.totalBytes} bytes in ${report.files.length} file(s): ${report.ok ? "OK" : "FAILED"}`,
  ].join("\n");
}
