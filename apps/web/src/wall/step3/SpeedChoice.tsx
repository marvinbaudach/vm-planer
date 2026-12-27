import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { toggleButton } from "../step1/buttons.ts";
import { VIDEO_TEXT } from "./text.ts";

/** The speeds the promo clip can be watched at; the first is the start value. */
export const CLIP_SPEEDS: readonly { readonly rate: number }[] = [
  { rate: 1 },
  { rate: 0.5 },
  { rate: 0.25 },
];

type Props = {
  readonly rate: number;
  readonly onRate: (rate: number) => void;
};

const LABEL_ID = "video-speed-label";

/** «Tempo»: a group of buttons, the chosen one pressed. The clip itself is not changed. */
export function SpeedChoice({ rate, onRate }: Props): ReactElement {
  const t = VIDEO_TEXT[useLang()];
  return (
    <div className="mt-3 flex items-center gap-3">
      <span id={LABEL_ID} className="text-muted">
        {t.speed}
      </span>
      <div role="group" aria-labelledby={LABEL_ID} className="flex flex-1">
        {CLIP_SPEEDS.map((speed) => (
          <button
            key={speed.rate}
            type="button"
            aria-pressed={speed.rate === rate}
            onClick={() => {
              onRate(speed.rate);
            }}
            className={toggleButton(speed.rate === rate)}
          >
            {t.rate(speed.rate)}
          </button>
        ))}
      </div>
    </div>
  );
}
