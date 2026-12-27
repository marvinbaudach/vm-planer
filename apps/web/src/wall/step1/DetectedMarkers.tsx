import type { DetectedFixture, Outline } from "@vm-planner/wall";
import { useRef, type PointerEvent, type ReactElement } from "react";
import { currentLang, useLang } from "../lang.ts";
import { detectedNames, type DetectedName } from "./detected-labels.ts";
import { MARKERS_TEXT } from "./text.ts";
import { highlightHandlers } from "./highlight.ts";
import { entryArea, layoutMarkers, type MarkerPlace } from "./marker-layout.ts";
import { OutlineLayer } from "./OutlineLayer.tsx";
import { useBoxSize } from "./use-box-size.ts";

type Props = {
  readonly entries: readonly DetectedFixture[];
  /** The area is being cleared: the markers show the choice but no longer change it. */
  readonly locked: boolean;
  readonly highlighted: string | null;
  readonly onHighlight: (id: string | null) => void;
  readonly onToggle: (id: string, keep: boolean) => void;
};

const PERCENT = 100;
const percent = (fraction: number): string => `${String(fraction * PERCENT)}%`;

type OutlinedEntry = DetectedFixture & { readonly outline: Outline };

const hasOutline = (entry: DetectedFixture): entry is OutlinedEntry =>
  entry.outline !== undefined;

const chipLabel = (entry: DetectedFixture, name: DetectedName): string => {
  const t = MARKERS_TEXT[currentLang()];
  return `${name.label} · ${entry.keep ? t.stays : t.removed}`;
};

/** The chip's text as drawn, glyph included (its width is laid out from this). */
const chipText = (entry: DetectedFixture, name: DetectedName): string =>
  `${entry.keep ? "✓" : "✕"} ${chipLabel(entry, name)}`;

/** A dark ring under a light one: it shows on any photo. Same number of shadows on and off, so it fades. */
const GLOW_OFF =
  "shadow-[0_0_0_1px_var(--color-ground),0_0_0_1px_rgb(247_244_238/0),0_0_0_0_rgb(220_203_163/0)]";
const GLOW_ON =
  "shadow-[0_0_0_2px_var(--color-ground),0_0_0_4px_var(--color-paper),0_0_18px_4px_rgb(220_203_163/0.5)]";
const CHIP_RING_ON =
  "shadow-[0_0_0_2px_var(--color-ground),0_0_0_4px_var(--color-paper)]";
const CHIP_RING_OFF =
  "shadow-[0_0_0_2px_rgb(20_19_18/0),0_0_0_4px_rgb(247_244_238/0)]";

/** Removed: striped and dashed, so it reads without colour. Kept: a plain solid outline. */
const areaClass = (entry: DetectedFixture, highlighted: boolean): string =>
  entry.keep
    ? `border-2 border-solid border-accent transition ${highlighted ? `bg-accent/25 ${GLOW_ON}` : `bg-accent/0 ${GLOW_OFF}`}`
    : `border-2 border-dashed border-paper bg-[repeating-linear-gradient(135deg,rgb(20_19_18/0.6)_0_5px,rgb(247_244_238/0.2)_5px_10px)] transition ${highlighted ? `brightness-150 ${GLOW_ON}` : GLOW_OFF}`;

type ChipProps = {
  readonly entry: DetectedFixture;
  readonly highlighted: boolean;
  readonly name: DetectedName;
  readonly place: MarkerPlace;
  readonly locked: boolean;
  readonly onHighlight: (id: string | null) => void;
  readonly onToggle: (id: string, keep: boolean) => void;
};

function Chip({
  entry,
  highlighted,
  name,
  place,
  locked,
  onHighlight,
  onToggle,
}: ChipProps): ReactElement {
  const stop = (event: PointerEvent): void => {
    // The frame under it would start a new frame and capture the pointer: no click would follow.
    event.stopPropagation();
  };
  const t = MARKERS_TEXT[useLang()];
  const hintId = `marker-hint-${entry.id}`;
  return (
    <>
      <button
        type="button"
        data-marker={entry.id}
        data-keep={String(entry.keep)}
        disabled={locked}
        aria-describedby={hintId}
        onPointerDown={stop}
        {...highlightHandlers(entry.id, onHighlight)}
        onClick={() => {
          onToggle(entry.id, !entry.keep);
        }}
        className={`pointer-events-auto absolute cursor-pointer whitespace-nowrap rounded-[2px] px-2 text-xs transition enabled:active:scale-95 disabled:cursor-not-allowed ${entry.keep ? "border border-solid border-accent bg-accent font-semibold text-ground" : "border border-dashed border-paper bg-ground text-ink"} ${highlighted ? `brightness-110 ${CHIP_RING_ON}` : CHIP_RING_OFF}`}
        style={{
          left: place.chip.left,
          top: place.chip.top,

          height: place.chip.height,
        }}
      >
        <span aria-hidden="true">{entry.keep ? "✓" : "✕"}</span>{" "}
        {chipLabel(entry, name)}
      </button>
      <span id={hintId} className="sr-only">
        {locked
          ? name.place
          : `${name.place}. ${entry.keep ? t.clickToRemove : t.clickToKeep}`}
      </span>
    </>
  );
}

/**
 * What clearing will do with each detected fixture, drawn in the frame: a removed one is striped
 * and dashed, a kept one outlined, each with a chip at its top left corner that toggles it. An
 * entry with an outline is drawn along it by the `OutlineLayer`; any other is the box detection
 * gave, and one without a vertical extent is marked over its span, the frame's whole height (an
 * indication, not an outline). The chips are placed by the box in both cases.
 */
export function DetectedMarkers({
  entries,
  locked,
  highlighted,
  onHighlight,
  onToggle,
}: Props): ReactElement {
  useLang();
  const box = useRef<HTMLDivElement>(null);
  const size = useBoxSize(box);
  const names = detectedNames(entries);
  const texts = new Map(
    entries.flatMap((entry) => {
      const name = names.get(entry.id);
      return name === undefined ? [] : [[entry.id, chipText(entry, name)]];
    }),
  );
  const places = layoutMarkers(entries, texts, size);
  // Removed areas below kept ones, so a kept fixture inside a removed one stays readable.
  const ordered = [
    ...entries.filter((entry) => !entry.keep),
    ...entries.filter((entry) => entry.keep),
  ];
  const outlined = ordered.filter(hasOutline);
  const boxed = ordered.filter((entry) => !hasOutline(entry));
  // Removed boxes, then the outlines (removed, then kept), then kept boxes: removed stays below kept.
  const boxDiv = (entry: DetectedFixture): ReactElement => {
    const area = entryArea(entry);
    return (
      <div
        key={entry.id}
        data-area={entry.id}
        data-keep={String(entry.keep)}
        className={`absolute ${areaClass(entry, highlighted === entry.id)}`}
        style={{
          left: percent(area.left),
          top: percent(area.top),
          width: percent(area.width),
          height: percent(area.height),
        }}
      />
    );
  };
  const removedBoxes = boxed
    .filter((entry) => !entry.keep)
    .map((entry) => boxDiv(entry));
  const keptBoxes = boxed
    .filter((entry) => entry.keep)
    .map((entry) => boxDiv(entry));
  return (
    <div
      ref={box}
      data-testid="markers"
      className="pointer-events-none absolute inset-0 animate-fade-in"
    >
      {removedBoxes}
      {outlined.length > 0 ? (
        <OutlineLayer
          entries={outlined}
          highlighted={highlighted}
          size={size}
        />
      ) : null}
      {keptBoxes}
      {places.map((place) => {
        const entry = entries.find((item) => item.id === place.id);
        const name = names.get(place.id);
        return entry === undefined || name === undefined ? null : (
          <Chip
            key={entry.id}
            entry={entry}
            highlighted={highlighted === entry.id}
            name={name}
            place={place}
            locked={locked}
            onHighlight={onHighlight}
            onToggle={onToggle}
          />
        );
      })}
    </div>
  );
}
