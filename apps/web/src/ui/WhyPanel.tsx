import { useEffect, useRef } from "react";
import type { WhyView } from "../domain/reasons.ts";
import { useAppDispatch } from "../state/AppStateProvider.tsx";
import styles from "./WhyPanel.module.css";

type Props = {
  why: WhyView;
  /** The card number of each rule (1-based, guideline order); a reason names its card by it. */
  ruleNumbers: ReadonlyMap<string, number>;
  /** Reports the rule whose reason is hovered or focused, or null; the card is marked meanwhile. */
  onMarkRule: (ruleId: string | null) => void;
};

/** "Why is this here?" for the selection: every placement with its reasons. */
export function WhyPanel({ why, ruleNumbers, onMarkRule }: Props) {
  const dispatch = useAppDispatch();
  const firstEntry = why.kind === "placed" ? why.entries[0] : undefined;
  const section = useRef<HTMLElement>(null);
  const selectedTitle = why.kind === "empty" ? null : why.title;

  // The cards above push this section below the fold, so a new selection brings it into view.
  useEffect(() => {
    if (selectedTitle === null) return;
    const target: { scrollIntoView?: Element["scrollIntoView"] } | null =
      section.current;
    target?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [selectedTitle]);

  return (
    <section ref={section}>
      <h2>Why is this here?</h2>
      {why.kind === "empty" && <p className={styles["hint"]}>{why.hint}</p>}
      {why.kind === "unplaced" && (
        <>
          <p className={styles["title"]}>{why.title}</p>
          <p className={styles["message"]}>{why.message}</p>
        </>
      )}
      {why.kind === "placed" && (
        <>
          <p className={styles["title"]}>{why.title}</p>
          {why.entries.map((entry) => (
            <div key={entry.key} className={styles["entry"]}>
              <p className={styles["where"]}>
                {entry.zone} · {entry.fixtureType} · {entry.band}
              </p>
              {entry.lookNote !== undefined && (
                <p className={styles["note"]}>{entry.lookNote}</p>
              )}
              <ul className={styles["reasons"]}>
                {entry.reasons.map((reason, index) => {
                  const number = ruleNumbers.get(reason.ruleId);
                  return (
                    <li
                      key={`${String(index)}-${reason.ruleId}`}
                      onMouseEnter={() => {
                        onMarkRule(number === undefined ? null : reason.ruleId);
                      }}
                      onMouseLeave={() => {
                        onMarkRule(null);
                      }}
                    >
                      {reason.text}
                      {number !== undefined && (
                        <button
                          type="button"
                          className={styles["ruleTag"]}
                          onFocus={() => {
                            onMarkRule(reason.ruleId);
                          }}
                          onBlur={() => {
                            onMarkRule(null);
                          }}
                          onClick={() => {
                            dispatch({
                              type: "togglePinRule",
                              ruleId: reason.ruleId,
                            });
                          }}
                        >
                          Rule {number}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {firstEntry !== undefined && (
            <button
              type="button"
              className={styles["lookCloser"]}
              onClick={() => {
                dispatch({
                  type: "setCameraPreset",
                  preset: { kind: "fixture", fixtureId: firstEntry.fixtureId },
                });
              }}
            >
              Look closer
            </button>
          )}
        </>
      )}
    </section>
  );
}
