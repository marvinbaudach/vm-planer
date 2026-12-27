import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import type { GuideFixture } from "./guide.ts";
import {
  CELL,
  GuideColumns,
  HEAD_CELL,
  QUANTITY_CELL,
  TABLE,
} from "./GuideColumns.tsx";
import { GuideProduct } from "./GuideProduct.tsx";
import { GUIDE_SHEET_TEXT } from "./text-guide.ts";

type Props = { readonly fixture: GuideFixture };

/** One fixture of the guide: its numbered title and a table of its pieces, or «leer». */
export function GuideFixtureBlock({ fixture }: Props): ReactElement {
  const t = GUIDE_SHEET_TEXT[useLang()];
  return (
    <section className="mt-5 break-inside-avoid">
      <h4 className="break-after-avoid text-base font-semibold">
        {fixture.title}
      </h4>
      {fixture.rows.length === 0 ? (
        <p className="mt-1 text-sketch-faint">{t.empty}</p>
      ) : (
        <table className={TABLE}>
          <GuideColumns />
          <thead>
            <tr className="border-b border-sketch-faint">
              <th className={HEAD_CELL}>{t.position}</th>
              <th className={HEAD_CELL}>{t.product}</th>
              <th className={HEAD_CELL}>{t.display}</th>
              <th className={`${HEAD_CELL} text-right`}>{t.quantity}</th>
            </tr>
          </thead>
          <tbody>
            {fixture.rows.map((row) => (
              <tr
                key={row.place}
                className="break-inside-avoid border-b border-paper-shade"
              >
                <td className={CELL}>{row.place}</td>
                <td className={CELL}>
                  <GuideProduct
                    productId={row.productId}
                    product={row.product}
                  />
                </td>
                <td className={CELL}>{row.display}</td>
                <td className={`${CELL} ${QUANTITY_CELL}`}>{row.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
