import { createHash } from "node:crypto";
import { ALL_PRODUCTS, standardsOf } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { checkRender } from "../src/wall/check.ts";
import { CHECK_SYSTEM, CHECK_TOOL } from "../src/wall/check-prompt.ts";
import { plainPng } from "./support/images.ts";
import { scriptedModel } from "./support/scripted-model.ts";
import { REGION } from "./support/wall-render.ts";

/**
 * The German check request as it is before the English variant exists: the system prompt, the standards paragraph, the tool
 * definition and the user message are pinned by hash, the user message also by its text. A change
 * of the German request fails here.
 */
const sha = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

const PIN = {
  system: "f2297f58860b6e1fb4694cf1087c5805f671b5f494979e8bd59870d27302a338",
  tool: "7f1bc7500b0063ed1f661a72af281e71168cd8e069f7ddd5bf284b98fd787d7a",
  standards: "9ea86135983d9e64341ceb270576d3b2e82e03a1839e70fb082c760b5e036af9",
};

const ARRANGEMENT = [
  {
    type: "rail" as const,
    origin: "detected" as const,
    pieces: [
      {
        product: ALL_PRODUCTS[0]?.name ?? "",
        display: "hanging_front" as const,
        quantity: 1,
      },
    ],
  },
];

async function requestOf(collection?: "boss") {
  const model = scriptedModel([{ toolInput: { findings: [] } }]);
  await checkRender({
    picture: await plainPng(1200, 800, [120, 120, 120]),
    sketch: await plainPng(300, 200, [10, 200, 10]),
    spec: { region: REGION, arrangement: ARRANGEMENT },
    ...(collection === undefined ? {} : { standards: standardsOf(collection) }),
    model,
  });
  const request = model.requests[0];
  if (request === undefined) throw new Error("no request");
  return request;
}

describe("the German check request, pinned", () => {
  it("keeps the system prompt", () => {
    expect(sha(CHECK_SYSTEM)).toBe(PIN.system);
  });

  it("keeps the tool definition", () => {
    expect(sha(JSON.stringify(CHECK_TOOL))).toBe(PIN.tool);
  });

  it("sends the system prompt alone and the plan as the user message", async () => {
    const request = await requestOf();
    expect(request.system).toEqual([CHECK_SYSTEM]);
    expect(request.tool).toBe(CHECK_TOOL);
    expect(request.messages).toHaveLength(1);
    const message = request.messages[0];
    if (message?.role !== "user") throw new Error("no user message");
    expect(message.text).toMatch(
      /^<plan>\n\[\{"type":"rail","origin":"detected","pieces":\[\{"product":"[^"]+","display":"hanging_front","quantity":1,"category":"[^"]+","colour":"[^"]+"\}\]\}\]\n<\/plan>\n\nCompare image 2 with image 1\.$/,
    );
  });

  it("adds the brand's standards as a second paragraph", async () => {
    const request = await requestOf("boss");
    expect(request.system).toHaveLength(2);
    expect(request.system[0]).toBe(CHECK_SYSTEM);
    expect(sha(request.system[1] ?? "")).toBe(PIN.standards);
  });
});
