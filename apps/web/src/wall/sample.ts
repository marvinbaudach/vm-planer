import {
  ADDABLE_FIXTURE_TYPES,
  DepthSchema,
  DetectedFixtureSchema,
  RegionSchema,
  SignSchema,
  adoptDetected,
  newDraft,
  placeFixture,
  type DetectedFixture,
  type Project,
  type Region,
  type Sign,
} from "@vm-planner/wall";
import { z } from "zod";
import type { WallErrorCode } from "./messages.ts";
import { ghostOf } from "./step2/draft.ts";

/** The sample's two files, served from `public/`. */
export const SAMPLE_PHOTO_URL = "/wall/sample/backplate.webp";
export const SAMPLE_DATA_URL = "/wall/sample/sample.json";

const PNG_TYPE = "image/png";

/** A fixture the sample starts with that is not in its photo: its type, the centre of its place and its depth. */
const SampleAddedSchema = z.object({
  type: z.enum(ADDABLE_FIXTURE_TYPES),
  /** The centre, as a fraction of the region's width. */
  x: z.number().min(0).max(1),
  /** Without it the fixture is on the wall, as a first click on «Möbel hinzufügen» gives. */
  depth: DepthSchema.optional(),
});
export type SampleAdded = z.infer<typeof SampleAddedSchema>;

/**
 * The sample's frame, the fixtures of its photo (written by hand, not detected) and the fixtures
 * added to it, which the sketch shows and the render draws.
 */
const SampleDataSchema = z.object({
  region: RegionSchema,
  detected: z.array(DetectedFixtureSchema),
  added: z.array(SampleAddedSchema).default([]),
  sign: SignSchema.optional(),
});

/**
 * An empty shop that is a whole prepared project: its photo, its frame, its four fixtures and
 * two mannequins that are not in the photo.
 */
export type Sample = {
  /** The photo as a PNG, the format the rest of the page works with. */
  readonly photo: Blob;
  readonly region: Region;
  readonly detected: readonly DetectedFixture[];
  readonly added: readonly SampleAdded[];
  /** Where the brand's wordmark stands; without it the sample starts with none. */
  readonly sign?: Sign;
};

/**
 * Adds the sample's fixtures to a project that has its detected list, each as «Möbel hinzufügen»
 * would place it at that spot (`ghostOf`): empty, on the floor line and at the scale of the
 * photo's own fixtures. The detected fixtures are adopted first, because the scale comes from
 * them; the added ones follow them in the list.
 */
export function withSampleFixtures(
  project: Project,
  added: readonly SampleAdded[],
  newId: () => string,
): Project {
  const adopted = adoptDetected(project);
  return added.reduce(
    (current, { type, x, depth }) =>
      placeFixture(
        current,
        ghostOf(adopted.fixtures, newId(), newDraft(type, depth), {
          x,
          y: 1,
        }),
      ),
    adopted,
  );
}

export type SampleDeps = {
  readonly fetch: (url: string) => Promise<Response>;
  /** Turns the fetched picture into a PNG; a canvas in the browser. */
  readonly toPng: (image: Blob) => Promise<Blob>;
};

/** A sample that was reached but is not usable: a status that is not ok, or files that do not read. */
export class SampleError extends Error {
  readonly code: Extract<
    WallErrorCode,
    "sample_unavailable" | "sample_damaged"
  >;

  constructor(code: SampleError["code"], options?: ErrorOptions) {
    super(`The sample is not usable (${code})`, options);
    this.name = "SampleError";
    this.code = code;
  }
}

/** The error line's code for a sample that failed: a `SampleError` says what, anything else is the connection. */
export const sampleFailureCode = (error: unknown): WallErrorCode =>
  error instanceof SampleError ? error.code : "network";

/**
 * Fetches the sample. A fetch that rejects is the caller's (no connection); a file that answers
 * with a status that is not ok is `sample_unavailable`, one that does not decode (the data does
 * not parse or fit, the picture cannot be turned) is `sample_damaged`.
 */
export async function loadSample({
  fetch,
  toPng,
}: SampleDeps): Promise<Sample> {
  const [photoResponse, dataResponse] = await Promise.all([
    fetch(SAMPLE_PHOTO_URL),
    fetch(SAMPLE_DATA_URL),
  ]);
  if (!photoResponse.ok || !dataResponse.ok) {
    throw new SampleError("sample_unavailable");
  }
  try {
    const data = SampleDataSchema.parse(await dataResponse.json());
    return { ...data, photo: await toPng(await photoResponse.blob()) };
  } catch (cause) {
    throw new SampleError("sample_damaged", { cause });
  }
}

/** A picture drawn onto a canvas and read back as a PNG. */
export async function canvasToPng(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      throw new Error("The browser has no 2D canvas");
    }
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob === null) {
          reject(new Error("The canvas gave no image"));
        } else {
          resolve(blob);
        }
      }, PNG_TYPE);
    });
  } finally {
    bitmap.close();
  }
}

/** `loadSample` on the page's own `fetch` and canvas. */
export const loadBrowserSample = (): Promise<Sample> =>
  loadSample({
    fetch: (url) => fetch(url),
    toPng: canvasToPng,
  });
