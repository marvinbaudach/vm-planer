import type { ReactElement } from "react";

/** Class names shared by the guide's tables, so their columns line up from block to block. */
export const TABLE = "mt-1 w-full table-fixed border-collapse text-sm";
export const HEAD_CELL =
  "py-1 pr-3 text-left text-xs font-semibold text-sketch-faint";
export const CELL = "py-2 pr-3 align-middle";
/** The last column: right-aligned, with room so the digits are off the page's edge. */
export const QUANTITY_CELL = "pr-3 text-right";

/** Platz, Produkt, Darstellung, Menge; the totals table uses the same, its Produkt spanning the first three. */
export function GuideColumns(): ReactElement {
  return (
    <colgroup>
      <col className="w-[22%]" />
      <col className="w-[40%]" />
      <col className="w-[26%]" />
      <col className="w-[12%]" />
    </colgroup>
  );
}
