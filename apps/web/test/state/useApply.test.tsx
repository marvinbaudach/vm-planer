import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { appliedRules } from "../../src/state/app-state.ts";
import {
  AppStateProvider,
  useAppDispatch,
  useAppState,
} from "../../src/state/AppStateProvider.tsx";
import { useApply } from "../../src/state/useApply.ts";
import {
  API_RULE_SET,
  errorResponse,
  fetchAnswering,
  hangingFetch,
  sentBody,
  successResponse,
} from "../helpers/fake-fetch.ts";

afterEach(cleanup);

const wrapper = ({ children }: { children: ReactNode }) => (
  <AppStateProvider>{children}</AppStateProvider>
);

function setup(fetchImpl: typeof fetch) {
  return renderHook(
    () => ({
      state: useAppState(),
      dispatch: useAppDispatch(),
      ...useApply({ fetchImpl }),
    }),
    { wrapper },
  );
}

const typeText = (hook: ReturnType<typeof setup>, text: string): void => {
  act(() => {
    hook.result.current.dispatch({ type: "setEditorText", text });
  });
};

describe("useApply", () => {
  it("re-applies the bundle without a request when the text is unchanged", () => {
    const fetchImpl = fetchAnswering(successResponse);
    const hook = setup(fetchImpl);
    act(() => {
      hook.result.current.apply();
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(hook.result.current.state.status.kind).toBe("idle");
    expect(hook.result.current.state.ruleSource.kind).toBe("example");
  });

  it("sends changed text unchanged and applies the answer to that text", async () => {
    const fetchImpl = fetchAnswering(successResponse);
    const hook = setup(fetchImpl);
    const text = "Hang knitwear first.  ";
    typeText(hook, text);
    act(() => {
      hook.result.current.apply();
    });
    expect(hook.result.current.state.status.kind).toBe("loading");

    await waitFor(() => {
      expect(hook.result.current.state.status.kind).toBe("idle");
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sentBody(fetchImpl)).toMatchObject({ guideline: text });
    const applied = appliedRules(hook.result.current.state);
    expect(applied.guideline).toBe(text);
    expect(applied.ruleSet).toEqual(API_RULE_SET);
  });

  it("does nothing while blank or while a request is in flight", () => {
    const fetchImpl = hangingFetch();
    const hook = setup(fetchImpl);
    typeText(hook, "   ");
    act(() => {
      hook.result.current.apply();
    });
    expect(fetchImpl).not.toHaveBeenCalled();

    typeText(hook, "Something new.");
    act(() => {
      hook.result.current.apply();
    });
    act(() => {
      hook.result.current.apply();
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("turns a failure into the error status and keeps the arrangement", async () => {
    const fetchImpl = fetchAnswering(() => errorResponse("unauthorized", 401));
    const hook = setup(fetchImpl);
    const before = appliedRules(hook.result.current.state);
    typeText(hook, "Something new.");
    act(() => {
      hook.result.current.apply();
    });
    await waitFor(() => {
      expect(hook.result.current.state.status.kind).toBe("error");
    });
    expect(hook.result.current.state.status).toMatchObject({
      message: expect.stringContaining("demo link") as unknown,
    });
    expect(appliedRules(hook.result.current.state)).toEqual(before);
  });

  it("aborts the request when an example is loaded and shows nothing", async () => {
    const fetchImpl = hangingFetch();
    const hook = setup(fetchImpl);
    typeText(hook, "Something new.");
    act(() => {
      hook.result.current.apply();
    });
    const signal = fetchImpl.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);

    act(() => {
      hook.result.current.loadExample("quiet-luxury");
    });
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      await Promise.resolve();
    });
    expect(hook.result.current.state.status.kind).toBe("idle");
    expect(hook.result.current.state.loadedExampleId).toBe("quiet-luxury");
  });

  it("aborts the request on unmount", () => {
    const fetchImpl = hangingFetch();
    const hook = setup(fetchImpl);
    typeText(hook, "Something new.");
    act(() => {
      hook.result.current.apply();
    });
    const signal = fetchImpl.mock.calls[0]?.[1]?.signal;
    hook.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
