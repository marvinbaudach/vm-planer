import type { ReactElement } from "react";
import { STAGE_WIDTH_CAP } from "./layout-vars.ts";

type Props = {
  readonly emptyText: string;
};

/**
 * The picture area in the photo's 8:5 ratio. Empty for now. Its width is capped by the viewport
 * height (`STAGE_WIDTH_CAP`), so the footer stays visible.
 */
export function Stage({ emptyText }: Props): ReactElement {
  return (
    <div
      className={`mx-auto grid aspect-[8/5] w-full ${STAGE_WIDTH_CAP} place-items-center bg-surface p-6 text-center text-muted`}
    >
      <p>{emptyText}</p>
    </div>
  );
}
