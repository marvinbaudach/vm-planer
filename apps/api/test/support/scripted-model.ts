import {
  ModelTimeoutError,
  ModelUnavailableError,
  NO_USAGE,
  type ModelClient,
  type ModelRequest,
  type ModelResponse,
} from "../../src/model/types.ts";

export type Step =
  { toolInput: unknown } | "no-tool-call" | "timeout" | "unavailable";

export type ScriptedModel = ModelClient & {
  readonly requests: ModelRequest[];
};

export const SCRIPTED_USAGE = {
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
};

/** Plays `steps` in order, one per call; the last step repeats. */
export function scriptedModel(
  steps: Step[],
  model = "scripted-1",
): ScriptedModel {
  const requests: ModelRequest[] = [];
  return {
    model,
    requests,
    callTool(request): Promise<ModelResponse> {
      requests.push(request);
      const step = steps[Math.min(requests.length, steps.length) - 1];
      if (step === "timeout") return Promise.reject(new ModelTimeoutError("t"));
      if (step === "unavailable") {
        return Promise.reject(
          new ModelUnavailableError("u", {
            upstream: { status: 400, errorClass: "BadRequestError" },
          }),
        );
      }
      if (step === undefined || step === "no-tool-call") {
        return Promise.resolve({ toolCall: undefined, usage: NO_USAGE });
      }
      return Promise.resolve({
        toolCall: {
          id: `tu_${String(requests.length)}`,
          input: step.toolInput,
        },
        usage: SCRIPTED_USAGE,
      });
    },
  };
}
