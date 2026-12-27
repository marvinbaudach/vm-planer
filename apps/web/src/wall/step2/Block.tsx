import type { ReactElement, ReactNode } from "react";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";

type Props = {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
};

/** The space above each block of the step-2 sidebar. */
export const BLOCK_GAP = "mt-6";

/** A block of the step-2 sidebar: the small caps label, then its content. */
export function Block({ id, title, children }: Props): ReactElement {
  return (
    <section className={BLOCK_GAP}>
      <h2 id={id} className={SMALL_CAPS_LABEL}>
        {title}
      </h2>
      {children}
    </section>
  );
}
