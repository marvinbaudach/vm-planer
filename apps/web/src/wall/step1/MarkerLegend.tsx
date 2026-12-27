import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { MARKERS_TEXT } from "./text.ts";

type Props = { readonly removeUnlisted: boolean };

const WIDTH = 20;
const HEIGHT = 12;
const LEGEND_HATCH_ID = "legend-hatch";

/** A small stand-in for an outline: a dark line with a light dashed one on top. */
function Swatch({ keep }: { readonly keep: boolean }): ReactElement {
  return (
    <svg
      aria-hidden="true"
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
    >
      {keep ? null : (
        <pattern
          id={LEGEND_HATCH_ID}
          patternUnits="userSpaceOnUse"
          width="6"
          height="6"
          patternTransform="rotate(45)"
        >
          <rect width="3" height="6" fill="rgb(20 19 18 / 0.6)" />
          <rect x="3" width="3" height="6" fill="rgb(247 244 238 / 0.3)" />
        </pattern>
      )}
      <rect
        x="1.5"
        y="1.5"
        width={WIDTH - 3}
        height={HEIGHT - 3}
        fill={keep ? "none" : `url(#${LEGEND_HATCH_ID})`}
        className="stroke-ground"
        strokeWidth="3"
      />
      <rect
        x="1.5"
        y="1.5"
        width={WIDTH - 3}
        height={HEIGHT - 3}
        fill="none"
        className={keep ? "stroke-accent" : "stroke-paper"}
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
    </svg>
  );
}

/** The two looks of the markers in the frame, in a few words; it sits beside the photo button. */
export function MarkerLegend({ removeUnlisted }: Props): ReactElement {
  const t = MARKERS_TEXT[useLang()];
  return (
    <div className="flex flex-col gap-1 text-xs text-muted">
      <p className="flex items-center gap-3">
        <span className="flex items-center gap-1.5">
          <Swatch keep />
          {t.stays}
        </span>
        <span className="flex items-center gap-1.5">
          <Swatch keep={false} />
          {t.removed}
        </span>
      </p>
      <p>{removeUnlisted ? t.alsoProductsAndRest : t.alsoProducts}</p>
    </div>
  );
}
