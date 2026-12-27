import { useEffect, useRef } from "react";
import { requestRules } from "../api/rules-client.ts";
import { applyPlan } from "./app-state.ts";
import { useAppDispatch, useAppState } from "./AppStateProvider.tsx";

export type UseApplyOptions = {
  /** Lets tests replace the network. */
  fetchImpl?: typeof fetch;
};

export type UseApply = {
  /** "Apply guideline": re-applies the bundle or asks the api, as `applyPlan` decides. */
  apply: () => void;
  /** Loads a bundled example and drops any request still in flight. */
  loadExample: (exampleId: string) => void;
};

/**
 * Owns the one request that can be in flight: a new request aborts the
 * previous one, loading an example aborts it, unmounting aborts it. Mount it
 * once per place that applies (the guideline editor).
 */
export function useApply(options: UseApplyOptions = {}): UseApply {
  const { fetchImpl } = options;
  const state = useAppState();
  const dispatch = useAppDispatch();
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const cancel = (): void => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  };

  const loadExample = (exampleId: string): void => {
    cancel();
    dispatch({ type: "loadExample", exampleId });
  };

  const apply = (): void => {
    const plan = applyPlan(state);
    if (plan === "blocked") return;
    if (plan === "bundle") {
      loadExample(state.loadedExampleId);
      return;
    }

    cancel();
    const controller = new AbortController();
    controllerRef.current = controller;
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    // The text goes out unchanged; the applied guideline is exactly this string.
    const guideline = state.editorText;
    dispatch({ type: "requestStarted", requestId, guideline });

    void requestRules(guideline, {
      signal: controller.signal,
      fetchImpl,
    }).then((outcome) => {
      if (controllerRef.current === controller) controllerRef.current = null;
      switch (outcome.kind) {
        case "success":
          dispatch({
            type: "requestSucceeded",
            requestId,
            ruleSet: outcome.response.ruleSet,
          });
          return;
        case "failure":
          dispatch({
            type: "requestFailed",
            requestId,
            message: outcome.failure.message,
          });
          return;
        case "aborted":
          return;
      }
    });
  };

  return { apply, loadExample };
}
