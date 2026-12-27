import type { Figure, Fixture, Product, Region } from "@vm-planner/wall";
import { imageUrlsOf, planSketch, type SketchPlan } from "./sketch-layout.ts";
import { paintSketch, type LoadedImage } from "./sketch-paint.ts";

const PNG_TYPE = "image/png";

export type SketchInput = {
  /** The cleared photo. */
  readonly photo: Blob;
  readonly region: Region;
  readonly fixtures: readonly Fixture[];
  readonly products: readonly Product[];
  /** The figure of the mannequins: the brand's. */
  readonly figure?: Figure;
  /** The bytes behind a product photo's url, or `undefined` when they cannot be had. */
  readonly fetchImage: (url: string) => Promise<Blob | undefined>;
};

async function loadImages(
  urls: readonly string[],
  fetchImage: SketchInput["fetchImage"],
): Promise<ReadonlyMap<string, LoadedImage>> {
  const loaded = await Promise.all(
    urls.map(async (url): Promise<readonly [string, LoadedImage] | null> => {
      try {
        const blob = await fetchImage(url);
        return blob === undefined ? null : [url, await createImageBitmap(blob)];
      } catch {
        return null;
      }
    }),
  );
  return new Map(loaded.filter((entry) => entry !== null));
}

/**
 * The sketch of step 3 as a PNG: the region of the cleared photo, and over it what `planSketch`
 * plans: plain bodies for the furniture the user added (none for what the photo shows), hanging
 * pieces on a hook, folded and flat pieces as parcels of their fabric, worn pieces over a figure.
 * It has the region's pixel ratio, the longer side 1024 px. A product photo that cannot be loaded
 * leaves a parcel as its swatch and a hanging or worn piece out; a photo or a canvas that fails
 * rejects.
 */
export async function exportSketch(input: SketchInput): Promise<Blob> {
  const photo = await createImageBitmap(input.photo);
  const plan = planSketch({ ...input, photo });
  const images = await loadImages(imageUrlsOf(plan.ops), input.fetchImage);
  try {
    return await draw(plan, photo, images);
  } finally {
    photo.close();
    images.forEach((image) => {
      image.close();
    });
  }
}

function draw(
  plan: SketchPlan,
  photo: ImageBitmap,
  images: ReadonlyMap<string, LoadedImage>,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = plan.size.width;
  canvas.height = plan.size.height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return Promise.reject(new Error("The browser has no 2D canvas"));
  }
  const { crop, size } = plan;
  ctx.drawImage(
    photo,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    size.width,
    size.height,
  );
  paintSketch(ctx, plan, images);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error("The canvas gave no image"));
      } else {
        resolve(blob);
      }
    }, PNG_TYPE);
  });
}
