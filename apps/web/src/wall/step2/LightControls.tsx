import {
  MAX_INTENSITY,
  MAX_KELVIN,
  MIN_INTENSITY,
  MIN_KELVIN,
  type Light,
} from "@vm-planner/wall";
import { useState, type ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { BLOCK_GAP } from "./Block.tsx";
import { Slider } from "./Slider.tsx";
import { LIGHT_TEXT } from "./text.ts";

type Props = {
  readonly light: Light;
  readonly onChange: (change: Partial<Light>) => void;
};

const KELVIN_STEP = 100;
const INTENSITY_STEP = 5;

const HEADING_ID = "light-heading";
const PANEL_ID = "light-panel";

/**
 * "Licht": the two light sliders in the sidebar; they write the project's light. Folded away
 * until asked for (the state is the section's own, not the project's): the summary then names
 * the light, so the sidebar keeps the room for the collection and the overview.
 */
export function LightControls({ light, onChange }: Props): ReactElement {
  const t = LIGHT_TEXT[useLang()];
  const [open, setOpen] = useState(false);
  return (
    <section className={BLOCK_GAP}>
      <h2 id={HEADING_ID} className={SMALL_CAPS_LABEL}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? PANEL_ID : undefined}
          onClick={() => {
            setOpen(!open);
          }}
          className="flex min-h-9 w-full items-center gap-2 text-left uppercase tracking-[0.12em] transition-colors hover:text-ink"
        >
          <span>
            {t.title}{" "}
            {open ? null : (
              <span className="font-normal normal-case tracking-normal">
                {`· ${String(light.kelvin)} K · ${String(light.intensity)} %`}
              </span>
            )}
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 10 6"
            className={`ml-auto h-1.5 w-2.5 shrink-0 fill-none stroke-current stroke-[1.5] transition-transform ${open ? "rotate-180" : ""}`}
          >
            <path d="M1 1l4 4 4-4" />
          </svg>
        </button>
      </h2>
      {open ? (
        <div
          id={PANEL_ID}
          role="group"
          aria-labelledby={HEADING_ID}
          className="mt-2 flex animate-fade-in flex-col gap-3 bg-surface px-4 py-3 transition-colors hover:bg-line/60"
        >
          <Slider
            id="light-kelvin"
            label={t.colour}
            valueText={`${String(light.kelvin)} K`}
            min={MIN_KELVIN}
            max={MAX_KELVIN}
            step={KELVIN_STEP}
            value={light.kelvin}
            onChange={(kelvin) => {
              onChange({ kelvin });
            }}
          />
          <Slider
            id="light-intensity"
            label={t.intensity}
            valueText={`${String(light.intensity)} %`}
            min={MIN_INTENSITY}
            max={MAX_INTENSITY}
            step={INTENSITY_STEP}
            value={light.intensity}
            onChange={(intensity) => {
              onChange({ intensity });
            }}
          />
        </div>
      ) : null}
    </section>
  );
}
