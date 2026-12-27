import { ALL_PRODUCTS, type RenderVersion } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { buildGuide } from "./guide.ts";
import {
  CELL,
  GuideColumns,
  HEAD_CELL,
  QUANTITY_CELL,
  TABLE,
} from "./GuideColumns.tsx";
import { GuideFixtureBlock } from "./GuideFixtureBlock.tsx";
import { GuideProduct } from "./GuideProduct.tsx";
import { GuideSketch } from "./GuideSketch.tsx";
import { arrangementText, lightText, versionDateTime } from "./summary.ts";
import { GUIDE_SHEET_TEXT } from "./text-guide.ts";
import type { GuideSketch as Sketch } from "./useGuideSketch.ts";

type Props = {
  /** The version the guide is for: its snapshot, not the project's current state. */
  readonly version: RenderVersion;
  /** The version's render as an object URL; `null` while it loads. */
  readonly renderUrl: string | null;
  readonly sketch: Sketch;
  readonly headingId: string;
};

const SUB_HEADING = "mt-8 break-after-avoid text-lg font-semibold";

/** The sheet that is shown and printed: heading, render, numbered sketch, list per fixture, totals. */
export function GuideSheet({
  version,
  renderUrl,
  sketch,
  headingId,
}: Props): ReactElement {
  const t = GUIDE_SHEET_TEXT[useLang()];
  const { fixtures, light } = version.snapshot;
  const guide = buildGuide(fixtures, ALL_PRODUCTS);
  return (
    <article className="mx-auto max-w-[210mm] bg-paper p-8 text-[14px] text-sketch print:max-w-none print:bg-transparent print:p-0">
      <h2 id={headingId} className="font-display text-3xl font-medium">
        {t.heading}
      </h2>
      <p className="mt-2">{versionDateTime(version.createdAt)}</p>
      <p className="text-sketch-faint">
        {`${arrangementText(fixtures)} · ${t.light}: ${lightText(light)}`}
      </p>
      {renderUrl === null ? (
        <p className="mt-4 text-sketch-faint">{t.pictureLoading}</p>
      ) : (
        <img
          src={renderUrl}
          alt={t.renderAlt}
          className="mt-4 block w-full break-inside-avoid object-contain print:max-h-[110mm]"
        />
      )}
      <h3 className={SUB_HEADING}>{t.sketch}</h3>
      <GuideSketch sketch={sketch} fixtures={guide.fixtures} />
      <h3 className={SUB_HEADING}>{t.partsList}</h3>
      {guide.fixtures.map((fixture) => (
        <GuideFixtureBlock key={fixture.id} fixture={fixture} />
      ))}
      <section className="break-inside-avoid">
        <h3 className={SUB_HEADING}>{t.totals}</h3>
        <table className={TABLE}>
          <GuideColumns />
          <thead>
            <tr className="border-b border-sketch-faint">
              <th colSpan={3} className={HEAD_CELL}>
                {t.product}
              </th>
              <th className={`${HEAD_CELL} text-right`}>{t.quantity}</th>
            </tr>
          </thead>
          <tbody>
            {guide.totals.map((total) => (
              <tr
                key={total.productId}
                className="break-inside-avoid border-b border-paper-shade"
              >
                <td colSpan={3} className={CELL}>
                  <GuideProduct
                    productId={total.productId}
                    product={total.product}
                  />
                </td>
                <td className={`${CELL} ${QUANTITY_CELL}`}>{total.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </article>
  );
}
