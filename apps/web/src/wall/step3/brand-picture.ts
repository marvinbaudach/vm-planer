import {
  collectionById,
  signBox,
  type Collection,
  type CollectionId,
  type Region,
  type VersionSign,
} from "@vm-planner/wall";
import { plateBox } from "../brand-plate.ts";
import type { FetchImage } from "./render-inputs.ts";

// The look of the mounted letters, matched to the probe of 1 Dec 2026.

/** How far the shadow falls, as a fraction of the picture's height. */
export const SIGN_SHADOW_DROP = 0.0022;
/** The shadow's blur as the Gaussian's standard deviation, a fraction of the picture's height. */
export const SIGN_SHADOW_BLUR = 0.0026;
export const SIGN_SHADOW_ALPHA = 0.3;
/** The opacity the wordmark is set in. */
export const SIGN_ALPHA = 0.96;
/** A canvas shadow's `shadowBlur` is twice its Gaussian's standard deviation. */
const CANVAS_BLUR_PER_DEVIATION = 2;

export type PixelBox = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};
export type BrandPicturePlan = {
  readonly box: PixelBox;
  /** The shadow's fall in pixels, whole. */
  readonly shadowDrop: number;
  /** The shadow's standard deviation in pixels. */
  readonly shadowBlur: number;
};
export type BrandPicture = (input: {
  readonly picture: Blob;
  readonly sign: VersionSign;
  readonly region: Region;
}) => Promise<Blob>;

/** Where the wordmark goes on a picture of this size, and its shadow, both in pixels. */
export function planBrandPicture(
  pictureSize: { readonly width: number; readonly height: number },
  sign: VersionSign,
  region: Region,
  wordmark: { readonly aspect: number },
): BrandPicturePlan {
  const box = signBox(
    sign,
    region,
    wordmark.aspect,
    pictureSize.width / pictureSize.height,
  );
  return {
    box: {
      left: Math.round(box.left * pictureSize.width),
      top: Math.round(box.top * pictureSize.height),
      width: Math.round(box.width * pictureSize.width),
      height: Math.round(box.height * pictureSize.height),
    },
    shadowDrop: Math.round(SIGN_SHADOW_DROP * pictureSize.height),
    shadowBlur: SIGN_SHADOW_BLUR * pictureSize.height,
  };
}

const SVG_TYPE = "image/svg+xml";

const imageFromBlob = (blob: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    image.src = url;
  });

const context2d = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("Could not create a canvas context");
  }
  return context;
};

/** The wordmark drawn at the box's size, with the ink wherever the SVG has any. */
function tinted(
  svg: HTMLImageElement,
  { width, height }: PixelBox,
  ink: string,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = context2d(canvas);
  context.drawImage(svg, 0, 0, width, height);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = ink;
  context.fillRect(0, 0, width, height);
  return canvas;
}

/** The wordmark of a collection id; the page's own catalogue unless a test says otherwise. */
export type WordmarkOf = (id: CollectionId) => Collection["wordmark"];

const catalogueWordmark: WordmarkOf = (id) => collectionById(id).wordmark;

/**
 * Sets the wordmark of `sign.collectionId` into the picture: the SVG tinted with the brand's
 * ink, drawn once at `signBox`, answered as a PNG. A brand with a plate has the plate drawn first
 * (`plateBox`, opaque, casting the shadow) and the wordmark on it without a shadow of its own;
 * without one the wordmark casts the shadow itself. Rejects on any failure; the caller then keeps
 * the plain picture.
 */
export function createBrandPicture(
  fetchImage: FetchImage,
  wordmarkOf: WordmarkOf = catalogueWordmark,
): BrandPicture {
  return async ({ picture, sign, region }) => {
    const base = await imageFromBlob(picture);
    const wordmark = wordmarkOf(sign.collectionId);
    const source = await fetchImage(wordmark.imageUrl);
    if (source === undefined) {
      throw new Error("Could not load the wordmark");
    }
    // An image element draws an SVG only when the blob says so; a server may send another type.
    const svg = await imageFromBlob(new Blob([source], { type: SVG_TYPE }));
    const plan = planBrandPicture(
      { width: base.naturalWidth, height: base.naturalHeight },
      sign,
      region,
      wordmark,
    );
    const canvas = document.createElement("canvas");
    canvas.width = base.naturalWidth;
    canvas.height = base.naturalHeight;
    const context = context2d(canvas);
    context.drawImage(base, 0, 0);
    const casts = (): void => {
      context.shadowColor = `rgba(0, 0, 0, ${String(SIGN_SHADOW_ALPHA)})`;
      context.shadowOffsetY = plan.shadowDrop;
      context.shadowBlur = plan.shadowBlur * CANVAS_BLUR_PER_DEVIATION;
    };
    if (wordmark.plate === undefined) {
      casts();
    } else {
      const plate = plateBox(plan.box);
      casts();
      context.fillStyle = wordmark.plate;
      context.fillRect(plate.left, plate.top, plate.width, plate.height);
      context.shadowColor = "transparent";
      context.shadowOffsetY = 0;
      context.shadowBlur = 0;
    }
    context.globalAlpha = SIGN_ALPHA;
    context.drawImage(
      tinted(svg, plan.box, wordmark.ink),
      plan.box.left,
      plan.box.top,
      plan.box.width,
      plan.box.height,
    );
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob === null) {
          reject(new Error("Could not encode the branded picture"));
        } else {
          resolve(blob);
        }
      }, "image/png");
    });
  };
}
