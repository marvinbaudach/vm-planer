import { useLayoutEffect, useState } from "react";

/**
 * The width in pixels of the box the element fills, kept up to date; `undefined` until it is
 * measured, and where nothing can be measured (jsdom reports 0).
 */
export function useElementWidth(box: {
  readonly current: HTMLElement | null;
}): number | undefined {
  const [width, setWidth] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) {
      return undefined;
    }
    const measure = (): void => {
      const measured = element.getBoundingClientRect().width;
      if (measured > 0) {
        setWidth(measured);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [box]);
  return width;
}
