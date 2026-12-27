import { ruleSetDraftJsonSchema } from "@vm-planner/core";
import type { ModelRequest } from "../../src/model/types.ts";
import { guidelineMessage } from "../../src/prompt/system.ts";

/** A minimal model request for `guideline`. */
export function modelRequest(guideline: string): ModelRequest {
  return {
    system: ["first block", "last block"],
    messages: [{ role: "user", text: guidelineMessage(guideline) }],
    tool: {
      name: "submit_rules",
      description: "Submit the rules.",
      inputSchema: ruleSetDraftJsonSchema(),
    },
  };
}
