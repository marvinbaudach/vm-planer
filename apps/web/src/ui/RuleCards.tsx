import type { RuleEffect } from "../domain/rule-effects.ts";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import { cx } from "./classes.ts";
import styles from "./RuleCards.module.css";

type Props = {
  effects: readonly RuleEffect[];
  /** Cards of the rules that placed the selected piece. */
  markedRuleIds: ReadonlySet<string>;
  /** The card whose reason is hovered in the Why panel, set apart from the other marked ones. */
  linkedRuleId: string | null;
};

const HEADING_ID = "rule-cards-heading";

/**
 * "What the agent understood": one card per rule in guideline order. Hovering
 * or focusing a card outlines its pieces in the scene, a click pins it, a
 * second click or Esc (see `SceneKeys`) releases it.
 */
export function RuleCards({ effects, markedRuleIds, linkedRuleId }: Props) {
  const { pinnedRuleId } = useAppState();
  const dispatch = useAppDispatch();

  return (
    <section aria-labelledby={HEADING_ID}>
      <h2 id={HEADING_ID}>What the agent understood</h2>
      {effects.length === 0 ? (
        <p className={styles["empty"]}>No rules were detected.</p>
      ) : (
        <ol className={styles["list"]}>
          {effects.map((effect, index) => {
            const { rule } = effect;
            const pinned = rule.id === pinnedRuleId;
            const marked = markedRuleIds.has(rule.id);
            const linked = rule.id === linkedRuleId;
            return (
              <li
                key={rule.id}
                className={cx(
                  styles["card"],
                  pinned && styles["pinned"],
                  marked && styles["marked"],
                  linked && styles["linked"],
                )}
                data-marked={marked}
                data-linked={linked}
                onMouseEnter={() => {
                  dispatch({ type: "hoverRule", ruleId: rule.id });
                }}
                onMouseLeave={() => {
                  dispatch({ type: "hoverRule", ruleId: null });
                }}
              >
                <button
                  type="button"
                  className={styles["toggle"]}
                  aria-pressed={pinned}
                  onFocus={() => {
                    dispatch({ type: "focusRule", ruleId: rule.id });
                  }}
                  onBlur={() => {
                    dispatch({ type: "focusRule", ruleId: null });
                  }}
                  onClick={() => {
                    dispatch({ type: "togglePinRule", ruleId: rule.id });
                  }}
                >
                  <q className={styles["quote"]}>{rule.source.text}</q>
                  <span className={styles["label"]}>
                    <span className={styles["number"]}>{index + 1}</span>
                    {effect.label}
                  </span>
                  <span className={cx(styles["status"], styles[effect.status])}>
                    {effect.detail === null
                      ? effect.statusLabel
                      : `${effect.statusLabel} · ${effect.detail}`}
                  </span>
                </button>
                {effect.warnings.length > 0 && (
                  <ul className={styles["warnings"]}>
                    {effect.warnings.map((warning, i) => (
                      <li key={`${String(i)}-${warning.message}`}>
                        {warning.message}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
