import { useEffect, useRef, useState } from "react";
import { fetchImage } from "../step3/render-inputs.ts";
import type { LoadedImage } from "../step3/sketch-paint.ts";

const NOTHING: ReadonlyMap<string, LoadedImage> = new Map();

const SEPARATOR = "\n";

/** The photo behind a url as a bitmap, or `undefined` when it cannot be had. */
async function loadBitmap(url: string): Promise<LoadedImage | undefined> {
  try {
    const blob = await fetchImage(url);
    return blob === undefined ? undefined : await createImageBitmap(blob);
  } catch {
    return undefined;
  }
}

/**
 * The product photos at these urls as bitmaps, the ones that have loaded so far. Each url is
 * fetched once, however often the list changes; a photo that cannot be had stays out. The map
 * is a new one whenever a photo arrives. The bitmaps are closed on unmount. Without
 * `createImageBitmap` nothing is loaded.
 */
export function useSketchImages(
  urls: readonly string[],
): ReadonlyMap<string, LoadedImage> {
  const [loaded, setLoaded] = useState(NOTHING);
  const bitmaps = useRef(new Map<string, LoadedImage>());
  const asked = useRef(new Set<string>());
  const mounted = useRef(false);
  // The list is compared by content: the caller builds a new array on every render.
  const key = urls.join(SEPARATOR);

  useEffect(() => {
    mounted.current = true;
    const owned = bitmaps.current;
    const requested = asked.current;
    return () => {
      mounted.current = false;
      owned.forEach((bitmap) => {
        bitmap.close();
      });
      owned.clear();
      requested.clear();
    };
  }, []);

  useEffect(() => {
    if (typeof createImageBitmap !== "function" || key === "") {
      return;
    }
    for (const url of key.split(SEPARATOR)) {
      if (asked.current.has(url)) {
        continue;
      }
      asked.current.add(url);
      void loadBitmap(url).then((bitmap) => {
        if (bitmap === undefined) {
          return;
        }
        if (!mounted.current || bitmaps.current.has(url)) {
          bitmap.close();
          return;
        }
        bitmaps.current.set(url, bitmap);
        setLoaded(new Map(bitmaps.current));
      });
    }
  }, [key]);

  return loaded;
}
