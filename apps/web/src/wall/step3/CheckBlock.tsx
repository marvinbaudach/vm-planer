import type { RenderVersion } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { checkErrorMessage } from "../messages.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../step1/buttons.ts";
import type { Activity } from "../store-types.ts";
import { CHECK_TEXT } from "./text.ts";

type Props = {
  /** The version on show. */
  readonly version: RenderVersion;
  /** The check's run, and the version it belongs to: one at a time for the whole page. */
  readonly checking: Activity;
  readonly checkingId: string | null;
  /** A render is running: a corrected one waits for it. */
  readonly rendering: boolean;
  readonly onCheck: (versionId: string) => void;
  readonly onCorrect: (versionId: string) => void;
};

/**
 * What the check of the shown version says: running, the verdict with its findings and the
 * button for a corrected render, a failure, or the button to check an unchecked version. The
 * result line is a live region.
 */
export function CheckBlock({
  version,
  checking,
  checkingId,
  rendering,
  onCheck,
  onCorrect,
}: Props): ReactElement {
  const t = CHECK_TEXT[useLang()];
  const mine = checkingId === version.id;
  const { check } = version;
  const failed = mine && checking.status === "failed" ? checking : null;
  const view =
    mine && checking.status === "running"
      ? "running"
      : failed !== null
        ? "failed"
        : check === undefined
          ? "unchecked"
          : check.findings.length === 0
            ? "ok"
            : "findings";
  return (
    <section className="mt-6 flex flex-col">
      <div role="status">
        {view === "running" ? (
          <p className="flex items-center">
            <span
              aria-hidden="true"
              className="mr-2 inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
            {t.running}
          </p>
        ) : null}
        {failed !== null ? (
          <>
            <p>{t.failed}</p>
            <p className="mt-1 text-muted">
              {checkErrorMessage(failed.code, failed.retryAfterSeconds)}
            </p>
          </>
        ) : null}
        {view === "ok" ? <p>{t.ok}</p> : null}
        {view === "findings" && check !== undefined ? (
          <>
            <h2 className={SMALL_CAPS_LABEL}>{t.heading}</h2>
            <ul className="mt-3 grid gap-2">
              {check.findings.map((finding, index) => (
                <li key={`${String(index)}-${finding.text}`}>
                  {finding.severity === "major" ? (
                    <span className="mr-2 text-xs font-semibold text-danger">
                      {t.major}
                    </span>
                  ) : null}
                  {finding.text}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      {view === "findings" && check !== undefined ? (
        <>
          <button
            type="button"
            disabled={rendering}
            onClick={() => {
              onCorrect(version.id);
            }}
            className={`mt-3 ${check.verdict === "major" ? PRIMARY_BUTTON : SECONDARY_BUTTON}`}
          >
            {t.correct}
          </button>
          <p className="mt-2 text-xs leading-[1.4] text-muted">
            {t.correctNote}
          </p>
        </>
      ) : null}
      {view === "unchecked" || view === "failed" ? (
        <button
          type="button"
          onClick={() => {
            onCheck(version.id);
          }}
          className={`${SECONDARY_BUTTON} mt-3`}
        >
          {t.check}
        </button>
      ) : null}
    </section>
  );
}
