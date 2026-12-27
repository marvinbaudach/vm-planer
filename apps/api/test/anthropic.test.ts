import { describe, expect, it } from "vitest";
import { createAnthropicModel } from "../src/model/anthropic.ts";
import {
  ModelTimeoutError,
  ModelUnavailableError,
} from "../src/model/types.ts";
import { heroDraft } from "./support/draft.ts";
import { modelRequest } from "./support/request.ts";

const messageBody = (content: unknown[]): string =>
  JSON.stringify({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-test",
    content,
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: {
      input_tokens: 11,
      output_tokens: 7,
      cache_read_input_tokens: 5,
      cache_creation_input_tokens: 3,
    },
  });

type Captured = { body: Record<string, unknown>; calls: number };

function fakeFetch(respond: () => Response | Promise<Response>): {
  fetch: typeof fetch;
  captured: Captured;
} {
  const captured: Captured = { body: {}, calls: 0 };
  const fetchImpl: typeof fetch = async (_input, init) => {
    captured.calls += 1;
    const raw = init?.body;
    if (typeof raw !== "string") throw new Error("expected a JSON string body");
    captured.body = JSON.parse(raw) as Record<string, unknown>;
    return respond();
  };
  return { fetch: fetchImpl, captured };
}

const ok =
  (content: unknown[]): (() => Response) =>
  () =>
    new Response(messageBody(content), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

function model(fetchImpl: typeof fetch, timeoutMs = 5000) {
  return createAnthropicModel({
    apiKey: "test-key",
    model: "claude-test",
    timeoutMs,
    fetch: fetchImpl,
  });
}

describe("createAnthropicModel", () => {
  it("offers the tool with auto choice, caches the last system block and returns the call", async () => {
    const { fetch: f, captured } = fakeFetch(
      ok([
        {
          type: "tool_use",
          id: "tu_1",
          name: "submit_rules",
          input: heroDraft,
        },
      ]),
    );
    const response = await model(f).callTool(modelRequest("Hello."));
    expect(response.toolCall).toEqual({ id: "tu_1", input: heroDraft });
    expect(response.usage).toEqual({
      inputTokens: 11,
      outputTokens: 7,
      cacheReadTokens: 5,
      cacheCreationTokens: 3,
    });
    const body = captured.body;
    expect(body["model"]).toBe("claude-test");
    expect(body["tool_choice"]).toEqual({
      type: "auto",
      disable_parallel_tool_use: true,
    });
    const tools = body["tools"] as {
      name: string;
      input_schema: { type: string };
    }[];
    expect(tools).toHaveLength(1);
    expect(tools[0]?.input_schema.type).toBe("object");
    expect(body["system"]).toEqual([
      { type: "text", text: "first block" },
      {
        type: "text",
        text: "last block",
        cache_control: { type: "ephemeral" },
      },
    ]);
    expect(body).not.toHaveProperty("thinking");
  });

  it("returns the tool call when a text block precedes it", async () => {
    const { fetch: f } = fakeFetch(
      ok([
        { type: "text", text: "Here are the rules." },
        {
          type: "tool_use",
          id: "tu_2",
          name: "submit_rules",
          input: heroDraft,
        },
      ]),
    );
    const response = await model(f).callTool(modelRequest("Hello."));
    expect(response.toolCall).toEqual({ id: "tu_2", input: heroDraft });
  });

  it("sends the retry conversation as tool_use and an error tool_result", async () => {
    const { fetch: f, captured } = fakeFetch(ok([]));
    const request = modelRequest("Hello.");
    await model(f).callTool({
      ...request,
      messages: [
        ...request.messages,
        { role: "assistant", toolUse: { id: "tu_1", input: { rules: [] } } },
        {
          role: "toolResult",
          toolUseId: "tu_1",
          text: "rules.0: bad",
          isError: true,
        },
      ],
    });
    const messages = captured.body["messages"] as {
      role: string;
      content: Record<string, unknown>[];
    }[];
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(messages[1]?.content[0]).toMatchObject({
      type: "tool_use",
      id: "tu_1",
      name: "submit_rules",
    });
    expect(messages[2]?.content[0]).toMatchObject({
      type: "tool_result",
      tool_use_id: "tu_1",
      content: "rules.0: bad",
      is_error: true,
    });
  });

  it("reports a response without a tool call as no call", async () => {
    const { fetch: f } = fakeFetch(ok([{ type: "text", text: "Sorry." }]));
    const response = await model(f).callTool(modelRequest("Hello."));
    expect(response.toolCall).toBeUndefined();
  });

  it("does not retry inside the SDK and maps API errors to unavailable", async () => {
    const { fetch: f, captured } = fakeFetch(
      () => new Response('{"type":"error"}', { status: 500 }),
    );
    await expect(
      model(f).callTool(modelRequest("Hello.")),
    ).rejects.toBeInstanceOf(ModelUnavailableError);
    expect(captured.calls).toBe(1);
  });

  it("keeps the upstream status and error class on the error", async () => {
    const rejected = fakeFetch(
      () => new Response('{"type":"error"}', { status: 400 }),
    );
    await expect(
      model(rejected.fetch).callTool(modelRequest("Hello.")),
    ).rejects.toMatchObject({
      upstream: { status: 400, errorClass: "BadRequestError" },
    });
    const broken = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    await expect(
      model(broken.fetch).callTool(modelRequest("Hello.")),
    ).rejects.toMatchObject({
      upstream: { status: undefined, errorClass: "APIConnectionError" },
    });
  });

  it("does not report a local request bug as an upstream failure", async () => {
    const { fetch: f, captured } = fakeFetch(ok([]));
    const request = modelRequest("Hello.");
    const bad = { ...request, tool: { ...request.tool, inputSchema: {} } };
    const error: unknown = await model(f)
      .callTool(bad)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ModelUnavailableError);
    expect(captured.calls).toBe(0);
  });

  it("maps a rate limit and a connection failure to unavailable", async () => {
    const limited = fakeFetch(() => new Response("{}", { status: 429 }));
    await expect(
      model(limited.fetch).callTool(modelRequest("Hello.")),
    ).rejects.toBeInstanceOf(ModelUnavailableError);
    const broken = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    await expect(
      model(broken.fetch).callTool(modelRequest("Hello.")),
    ).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it("maps a timed-out attempt to ModelTimeoutError", async () => {
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    await expect(
      model(hanging, 30).callTool(modelRequest("Hello.")),
    ).rejects.toBeInstanceOf(ModelTimeoutError);
  });
});

describe("a timeout in the request", () => {
  const hangingFetch = (): { fetch: typeof fetch; calls: () => number } => {
    let calls = 0;
    const hanging: typeof fetch = (_input, init) => {
      calls += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    };
    return { fetch: hanging, calls: () => calls };
  };

  it("replaces the client's timeout when it is shorter", async () => {
    const { fetch: f } = hangingFetch();
    const started = Date.now();
    await expect(
      model(f, 60_000).callTool({ ...modelRequest("Hello."), timeoutMs: 30 }),
    ).rejects.toBeInstanceOf(ModelTimeoutError);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("replaces the client's timeout when it is longer", async () => {
    const { fetch: f } = hangingFetch();
    const pending = model(f, 30).callTool({
      ...modelRequest("Hello."),
      timeoutMs: 60_000,
    });
    const outcome = await Promise.race([
      pending.then(
        () => "answered",
        () => "failed",
      ),
      new Promise((resolve) => {
        setTimeout(() => {
          resolve("still waiting");
        }, 200);
      }),
    ]);
    expect(outcome).toBe("still waiting");
  });

  it("keeps the client's timeout without one", async () => {
    const { fetch: f } = hangingFetch();
    await expect(
      model(f, 30).callTool(modelRequest("Hello.")),
    ).rejects.toBeInstanceOf(ModelTimeoutError);
  });
});

describe("a user message with an image", () => {
  it("sends the image block before the text block", async () => {
    const { fetch: f, captured } = fakeFetch(ok([]));
    const request = modelRequest("Hello.");
    await model(f).callTool({
      ...request,
      messages: [
        {
          role: "user",
          text: "What is in the picture?",
          image: { mediaType: "image/jpeg", base64: "QUJD" },
        },
      ],
    });
    const messages = captured.body["messages"] as {
      role: string;
      content: unknown[];
    }[];
    expect(messages).toHaveLength(1);
    expect(messages[0]?.content).toEqual([
      {
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: "QUJD" },
      },
      { type: "text", text: "What is in the picture?" },
    ]);
  });
});

describe("a user message with several images", () => {
  it("labels each image and puts them before the text block", async () => {
    const { fetch: f, captured } = fakeFetch(ok([]));
    const request = modelRequest("Hello.");
    await model(f).callTool({
      ...request,
      messages: [
        {
          role: "user",
          text: "Compare image 2 with image 1.",
          images: [
            { mediaType: "image/jpeg", base64: "QUJD" },
            { mediaType: "image/png", base64: "REVG" },
          ],
        },
      ],
    });
    const messages = captured.body["messages"] as {
      content: unknown[];
    }[];
    expect(messages[0]?.content).toEqual([
      { type: "text", text: "Image 1:" },
      {
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: "QUJD" },
      },
      { type: "text", text: "Image 2:" },
      {
        type: "image",
        source: { type: "base64", media_type: "image/png", data: "REVG" },
      },
      { type: "text", text: "Compare image 2 with image 1." },
    ]);
  });
});
