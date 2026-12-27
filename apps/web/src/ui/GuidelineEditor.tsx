import { EXAMPLES, MAX_GUIDELINE_CHARS } from "@vm-planner/core";
import { applyPlan } from "../state/app-state.ts";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import { useApply } from "../state/useApply.ts";
import { cx } from "./classes.ts";
import { ErrorBanner } from "./ErrorBanner.tsx";
import styles from "./GuidelineEditor.module.css";

type Props = {
  /** Lets tests replace the network. */
  fetchImpl?: typeof fetch;
};

export function GuidelineEditor({ fetchImpl }: Props) {
  const state = useAppState();
  const dispatch = useAppDispatch();
  const { apply, loadExample } = useApply({ fetchImpl });
  const loading = state.status.kind === "loading";
  const showingExample =
    state.ruleSource.kind === "example" ? state.ruleSource.exampleId : null;

  return (
    <section>
      <h2>Guideline</h2>
      <div className={styles["examples"]} role="group" aria-label="Examples">
        {EXAMPLES.map((example) => (
          <button
            key={example.id}
            type="button"
            className={cx(
              styles["example"],
              example.id === showingExample && styles["active"],
            )}
            aria-pressed={example.id === showingExample}
            onClick={() => {
              loadExample(example.id);
            }}
          >
            {example.title}
          </button>
        ))}
      </div>
      <textarea
        className={styles["text"]}
        aria-label="Presentation guideline"
        value={state.editorText}
        maxLength={MAX_GUIDELINE_CHARS}
        rows={9}
        onChange={(event) => {
          dispatch({ type: "setEditorText", text: event.target.value });
        }}
      />
      <div className={styles["footer"]}>
        <span className={styles["counter"]}>
          {String(state.editorText.length)} / {String(MAX_GUIDELINE_CHARS)}
        </span>
        <button
          type="button"
          className={styles["apply"]}
          disabled={applyPlan(state) === "blocked"}
          onClick={apply}
        >
          {loading ? "Applying…" : "Apply guideline"}
        </button>
      </div>
      <ErrorBanner />
    </section>
  );
}
