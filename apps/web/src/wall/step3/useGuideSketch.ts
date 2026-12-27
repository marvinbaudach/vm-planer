import {
  ALL_PRODUCTS,
  type Figure,
  type Fixture,
  type Region,
} from "@vm-planner/wall";
import { useEffect, useState } from "react";
import { fetchImage } from "./render-inputs.ts";
import { exportSketch } from "./sketch-export.ts";

export type GuideSketch =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly url: string };

const LOADING: GuideSketch = { status: "loading" };
const FAILED: GuideSketch = { status: "failed" };

/** What a drawn sketch was drawn from; a result counts only for the inputs it has. */
type Drawn = {
  readonly clearedUrl: string;
  readonly region: Region;
  readonly fixtures: readonly Fixture[];
  readonly figure: Figure | undefined;
  readonly sketch: GuideSketch;
};

/**
 * The sketch of these fixtures over the cleared photo, drawn as the render's sketch is (`exportSketch`),
 * as an object URL that is revoked when the inputs change and on unmount. Waits while the cleared photo's
 * URL is `null`; fails when the photo or the canvas cannot be had, when the photo will not arrive
 * (`clearedFailed`) and when there is no region.
 */
export function useGuideSketch(
  clearedUrl: string | null,
  clearedFailed: boolean,
  region: Region | null,
  fixtures: readonly Fixture[],
  figure?: Figure,
): GuideSketch {
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  useEffect(() => {
    if (clearedUrl === null || region === null) {
      return undefined;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    const draw = async (): Promise<GuideSketch> => {
      const photo = await fetchImage(clearedUrl);
      if (photo === undefined) {
        return FAILED;
      }
      const sketch = await exportSketch({
        photo,
        region,
        fixtures,
        products: ALL_PRODUCTS,
        ...(figure === undefined ? {} : { figure }),
        fetchImage,
      });
      if (cancelled) {
        return LOADING;
      }
      objectUrl = URL.createObjectURL(sketch);
      return { status: "ready", url: objectUrl };
    };
    const settle = (sketch: GuideSketch): void => {
      if (!cancelled) {
        setDrawn({ clearedUrl, region, fixtures, figure, sketch });
      }
    };
    draw().then(settle, () => {
      settle(FAILED);
    });
    return () => {
      cancelled = true;
      if (objectUrl !== null) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [clearedUrl, region, fixtures, figure]);

  if (region === null || (clearedUrl === null && clearedFailed)) {
    return FAILED;
  }
  return drawn !== null &&
    drawn.clearedUrl === clearedUrl &&
    drawn.region === region &&
    drawn.fixtures === fixtures &&
    drawn.figure === figure
    ? drawn.sketch
    : LOADING;
}
