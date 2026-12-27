import { FINISH_SWATCH, FinishSchema, type Finish } from "@vm-planner/wall";
import { useId, type ReactElement } from "react";
import { finishName } from "../fixture-names.ts";
import { useLang } from "../lang.ts";
import { FINISH_TEXT } from "./text.ts";

type Props = {
  /** The chosen finish; without one «Ohne Angabe» is on. */
  readonly finish: Finish | undefined;
  /** `null` takes the finish away. */
  readonly onChange: (finish: Finish | null) => void;
  /** The id of a visible caption; without it the group is named «Farbe» itself. */
  readonly labelId?: string;
};

const CHOICE_FACE =
  "flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-[2px] border px-2 text-[13px] transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent";

const choiceClass = (on: boolean): string =>
  `${CHOICE_FACE} ${on ? "border-accent bg-surface font-semibold" : "border-line-strong hover:border-accent"}`;

/**
 * The colour of a new rail, table or shelf: «Ohne Angabe» and the five finishes, each finish a dot
 * in its swatch with its name as label and title. A radio group, so the arrow keys move through
 * it. The caller shows it only where `canFinish` holds.
 */
export function FinishPicker({
  finish,
  onChange,
  labelId,
}: Props): ReactElement {
  const t = FINISH_TEXT[useLang()];
  const name = useId();
  return (
    <div
      role="radiogroup"
      {...(labelId === undefined
        ? { "aria-label": t.colour }
        : { "aria-labelledby": labelId })}
      className="flex flex-wrap gap-1"
    >
      <label title={t.none} className="relative">
        <input
          type="radio"
          name={name}
          aria-label={t.none}
          checked={finish === undefined}
          onChange={() => {
            onChange(null);
          }}
          className="peer sr-only"
        />
        <span className={choiceClass(finish === undefined)}>{t.none}</span>
      </label>
      {FinishSchema.options.map((option) => (
        <label key={option} title={finishName(option)} className="relative">
          <input
            type="radio"
            name={name}
            aria-label={finishName(option)}
            checked={finish === option}
            onChange={() => {
              onChange(option);
            }}
            className="peer sr-only"
          />
          <span className={choiceClass(finish === option)}>
            <span
              aria-hidden="true"
              style={{ backgroundColor: FINISH_SWATCH[option] }}
              className="size-4 rounded-full border border-ink/30"
            />
          </span>
        </label>
      ))}
    </div>
  );
}
