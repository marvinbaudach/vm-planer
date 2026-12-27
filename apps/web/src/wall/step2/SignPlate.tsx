import type { ReactElement } from "react";
import { plateInset } from "../brand-plate.ts";
import { percent } from "./css.ts";

type Props = {
  /** `#rrggbb`. */
  readonly colour: string;
  /** The wordmark's width over its height. */
  readonly aspect: number;
};

/**
 * The plate a brand's wordmark sits on: a filled rectangle with square corners behind the sign,
 * laid out in percentages of the sign's box so that it reaches past it by `plateInset`.
 */
export function SignPlate({ colour, aspect }: Props): ReactElement {
  const { x, y } = plateInset(aspect);
  return (
    <span
      aria-hidden="true"
      data-testid="sign-plate"
      className="pointer-events-none absolute block"
      style={{
        backgroundColor: colour,
        left: percent(-x),
        top: percent(-y),
        width: percent(1 + 2 * x),
        height: percent(1 + 2 * y),
      }}
    />
  );
}
