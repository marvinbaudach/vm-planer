import {
  FIXTURE_KINDS,
  MIN_FIXTURE_HEIGHT,
  boxOf,
  canFinish,
  type DraftChange,
  type Fixture,
  type FixtureDraft,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import {
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  toggleButton,
} from "../step1/buttons.ts";
import { GHOST_ID, ghostOf, takenBy } from "./draft.ts";
import { FinishPicker } from "./FinishPicker.tsx";
import { Slider } from "./Slider.tsx";
import { DEPTH_ORDER, DEPTH_TEXT, FINISH_TEXT } from "./text.ts";
import { DRAFT_TEXT } from "./text-bar.ts";

type Props = {
  readonly draft: FixtureDraft;
  /** The project's fixtures: the start place and the slider's reach follow them. */
  readonly fixtures: readonly Fixture[];
  readonly onChange: (change: DraftChange) => void;
  /** Places the draft at its start place. */
  readonly onPlace: () => void;
  readonly onCancel: () => void;
};

const HEIGHT_STEP = 0.01;
const PERCENT = 100;

/** The German line under the settings, and the one that replaces it on a taken start place (the English ones are in `text-bar.ts`). */
export const DRAFT_LINE = DRAFT_TEXT.de.line;
export const TAKEN_HELP = DRAFT_TEXT.de.taken;

const COLUMNS_LABEL_ID = "draft-columns-label";
const DEPTH_LABEL_ID = "draft-depth-label";
const FINISH_LABEL_ID = "draft-finish-label";

/**
 * The settings of the new fixture, under the type buttons: the column counts (a mannequin has
 * one), the height, the depth, the colour (on a type that can carry one), and the two ways out. The start place is the ghost's place when
 * the pointer is away; «Hier absetzen» places it there and is disabled while a fixture of the
 * same depth stands there.
 */
export function DraftPanel({
  draft,
  fixtures,
  onChange,
  onPlace,
  onCancel,
}: Props): ReactElement {
  const lang = useLang();
  const t = DRAFT_TEXT[lang];
  const depthNames = DEPTH_TEXT[lang];
  const ghost = ghostOf(fixtures, GHOST_ID, draft);
  const taken = takenBy(fixtures, ghost) !== undefined;
  const counts = FIXTURE_KINDS[draft.type].allowedColumns;
  const { y, height } = boxOf(ghost);
  return (
    <div
      role="group"
      aria-label={t.group}
      data-draft-panel=""
      className="mt-3 flex animate-fade-in flex-col gap-3 bg-surface px-4 py-3"
    >
      {counts.length > 1 ? (
        <div>
          <p id={COLUMNS_LABEL_ID} className="text-[13px]">
            {t.columns}
          </p>
          <div
            role="group"
            aria-labelledby={COLUMNS_LABEL_ID}
            className="mt-1 flex gap-2"
          >
            {counts.map((count) => (
              <button
                key={count}
                type="button"
                aria-pressed={draft.columns === count}
                onClick={() => {
                  onChange({ columns: count });
                }}
                className={toggleButton(draft.columns === count)}
              >
                {count}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <Slider
        id="draft-height"
        label={t.height}
        valueText={`${String(Math.round(height * PERCENT))} %`}
        min={MIN_FIXTURE_HEIGHT}
        max={Math.max(y + height, MIN_FIXTURE_HEIGHT)}
        step={HEIGHT_STEP}
        value={height}
        onChange={(next) => {
          onChange({ height: next });
        }}
      />
      <div>
        <p id={DEPTH_LABEL_ID} className="text-[13px]">
          {t.depth}
        </p>
        <div
          role="group"
          aria-labelledby={DEPTH_LABEL_ID}
          className="mt-1 flex gap-2"
        >
          {DEPTH_ORDER.map((depth) => (
            <button
              key={depth}
              type="button"
              aria-pressed={draft.depth === depth}
              onClick={() => {
                onChange({ depth });
              }}
              className={toggleButton(draft.depth === depth)}
            >
              {depthNames[depth]}
            </button>
          ))}
        </div>
      </div>
      {canFinish(ghost) ? (
        <div>
          <p id={FINISH_LABEL_ID} className="mb-1 text-[13px]">
            {FINISH_TEXT[lang].colour}
          </p>
          <FinishPicker
            finish={draft.finish}
            labelId={FINISH_LABEL_ID}
            onChange={(finish) => {
              onChange({ finish });
            }}
          />
        </div>
      ) : null}
      <p className={`text-[13px] ${taken ? "text-warn" : "text-muted"}`}>
        {taken ? t.taken : t.line}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={taken}
          onClick={onPlace}
          className={`${PRIMARY_BUTTON} min-h-11 flex-1 px-3`}
        >
          {t.place}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={`${SECONDARY_BUTTON} min-h-11 flex-1 px-3`}
        >
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
