import {
  MAX_SIGN_SIZE,
  MIN_SIGN_SIZE,
  defaultSign,
  type Project,
  type Sign,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import type { EditKind } from "../history.ts";
import { useLang } from "../lang.ts";
import { Block } from "./Block.tsx";
import { Slider } from "./Slider.tsx";
import { SIGN_TEXT } from "./text.ts";

type Props = {
  readonly project: Project;
  /** The AI stocks the wall. */
  readonly disabled: boolean;
  readonly onSign: (sign: Sign, kind?: EditKind) => void;
};

const HEADING_ID = "sign-heading";
/** The tick box's id: the sign hands the focus to it when a key hides the sign. */
export const SIGN_TOGGLE_ID = "sign-shown";
const SIZE_STEP = 0.001;
const PERCENT = 100;

/**
 * The block «Schriftzug»: a tick box for the brand's wordmark on the wall and, while it is
 * shown, its size. The first tick writes `defaultSign`; unticking only hides the sign, so a later
 * tick brings it back where it was.
 */
export function SignBlock({ project, disabled, onSign }: Props): ReactElement {
  const t = SIGN_TEXT[useLang()];
  const { region, sign } = project;
  const shown = sign?.shown ?? false;
  return (
    <Block id={HEADING_ID} title={t.title}>
      <fieldset
        disabled={disabled}
        aria-labelledby={HEADING_ID}
        className="mt-2 flex flex-col gap-3 border-0 p-0"
      >
        <label className="flex min-h-9 cursor-pointer items-center gap-2">
          <input
            id={SIGN_TOGGLE_ID}
            type="checkbox"
            checked={shown}
            onChange={(event) => {
              if (!event.currentTarget.checked) {
                if (sign !== undefined) {
                  onSign({ ...sign, shown: false });
                }
              } else if (sign !== undefined) {
                onSign({ ...sign, shown: true });
              } else if (region !== null) {
                onSign(defaultSign(region));
              }
            }}
            className="accent-accent"
          />
          {t.show}
        </label>
        {sign !== undefined && shown ? (
          <Slider
            id="sign-size"
            label={t.size}
            valueText={`${String(Math.round(sign.size * PERCENT))} %`}
            min={MIN_SIGN_SIZE}
            max={MAX_SIGN_SIZE}
            step={SIZE_STEP}
            value={sign.size}
            onChange={(size) => {
              onSign({ ...sign, size }, "nudge");
            }}
          />
        ) : null}
        <p className="text-xs text-muted">{t.note}</p>
      </fieldset>
    </Block>
  );
}
