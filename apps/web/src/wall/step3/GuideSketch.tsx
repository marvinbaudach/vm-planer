import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import type { GuideFixture } from "./guide.ts";
import { GUIDE_SHEET_TEXT } from "./text-guide.ts";
import type { GuideSketch as Sketch } from "./useGuideSketch.ts";

type Props = {
  readonly sketch: Sketch;
  readonly fixtures: readonly GuideFixture[];
};

const percent = (fraction: number): string => `${String(fraction * 100)}%`;

/**
 * The sketch with a round number over each fixture. The badge sits at `badge`, fractions of the
 * sketch the exported picture is made of, so it needs no size of its own.
 */
export function GuideSketch({ sketch, fixtures }: Props): ReactElement {
  const t = GUIDE_SHEET_TEXT[useLang()];
  if (sketch.status !== "ready") {
    return (
      <p className="mt-2 text-sketch-faint">
        {sketch.status === "loading" ? t.sketchDrawing : t.sketchFailed}
      </p>
    );
  }
  return (
    <div className="relative mt-2 break-inside-avoid">
      <img src={sketch.url} alt={t.sketchAlt} className="block w-full" />
      {fixtures.map(({ number, id, badge }) => (
        <span
          key={id}
          aria-hidden="true"
          data-testid="guide-badge"
          style={{ left: percent(badge.left), top: percent(badge.top) }}
          className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-sketch text-xs font-semibold text-paper ring-2 ring-paper"
        >
          {number}
        </span>
      ))}
    </div>
  );
}
