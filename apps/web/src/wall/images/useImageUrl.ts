import { useEffect, useState } from "react";
import type { ImageStore } from "./image-store.ts";

export type ImageUrl = {
  /** An object URL for the blob; `null` while it loads, when there is no key or it is missing. */
  readonly url: string | null;
  /** The key is set and the store answered that it holds no blob. */
  readonly missing: boolean;
  /** The key is set but the store could not be read; the blob may still be there. */
  readonly failed: boolean;
  /** Reads the same key again, for after a failed read. */
  readonly retry: () => void;
};

type State = Omit<ImageUrl, "retry">;
type Loaded = State & { readonly key: string };

const NONE: State = { url: null, missing: false, failed: false };

/**
 * Turns a store key into an object URL. The URL is revoked when the key changes and on unmount.
 * Until the blob for the current key has loaded, the result is empty, never the old key's URL.
 */
export function useImageUrl(images: ImageStore, key: string | null): ImageUrl {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) {
      return undefined;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    images.get(key).then(
      (blob) => {
        if (cancelled) {
          return;
        }
        if (blob === undefined) {
          setLoaded({ key, url: null, missing: true, failed: false });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ key, url: objectUrl, missing: false, failed: false });
      },
      () => {
        if (!cancelled) {
          setLoaded({ key, url: null, missing: false, failed: true });
        }
      },
    );
    return () => {
      cancelled = true;
      setLoaded(null);
      if (objectUrl !== null) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [images, key, attempt]);

  const retry = (): void => {
    setAttempt((count) => count + 1);
  };
  return { ...(key !== null && loaded?.key === key ? loaded : NONE), retry };
}
