import type { ReactElement } from "react";

type Props = {
  readonly id: string;
  readonly label: string;
  readonly valueText: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly onChange: (value: number) => void;
};

/** A labelled range input with its value in words, as the sidebar's sliders have it. */
export function Slider({
  id,
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}: Props): ReactElement {
  return (
    <div>
      <div className="flex justify-between text-[13px]">
        <label htmlFor={id}>{label}</label>
        <span className="text-muted">{valueText}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.valueAsNumber);
        }}
        className="mt-1 block h-7 w-full accent-accent transition hover:brightness-125"
      />
    </div>
  );
}
