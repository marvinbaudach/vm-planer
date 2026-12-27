import { useState } from "react";
import { citedRuleIds, whyView } from "../domain/reasons.ts";
import { ruleEffects } from "../domain/rule-effects.ts";
import { useAppState, useDerived } from "../state/AppStateProvider.tsx";
import { NotShownList } from "./NotShownList.tsx";
import styles from "./RightPanel.module.css";
import { RuleCards } from "./RuleCards.tsx";
import { UnsupportedList } from "./UnsupportedList.tsx";
import { WhyPanel } from "./WhyPanel.tsx";

export function RightPanel() {
  const { selection } = useAppState();
  const view = useDerived();
  // A hovered reason marks its rule's card; this is panel-internal, the scene does not read it.
  const [reasonRuleId, setReasonRuleId] = useState<string | null>(null);
  const effects = ruleEffects(view);
  const why = whyView(selection, view);
  const cited = citedRuleIds(why);
  const linked =
    reasonRuleId !== null && cited.has(reasonRuleId) ? reasonRuleId : null;
  const ruleNumbers = new Map(
    effects.map((effect, index) => [effect.rule.id, index + 1] as const),
  );

  return (
    <div className={styles["panel"]}>
      <RuleCards
        effects={effects}
        markedRuleIds={cited}
        linkedRuleId={linked}
      />
      <UnsupportedList unsupported={view.ruleSet.unsupported} />
      <NotShownList warnings={view.result.warnings} />
      <WhyPanel
        why={why}
        ruleNumbers={ruleNumbers}
        onMarkRule={setReasonRuleId}
      />
    </div>
  );
}
