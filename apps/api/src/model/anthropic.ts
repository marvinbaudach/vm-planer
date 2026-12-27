import Anthropic, {
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from "@anthropic-ai/sdk";
import type {
  ImageBlockParam,
  MessageCreateParamsNonStreaming,
  MessageParam,
  Tool,
} from "@anthropic-ai/sdk/resources/messages";
import {
  ModelTimeoutError,
  ModelUnavailableError,
  type ModelClient,
  type ModelImage,
  type ModelMessage,
  type ModelRequest,
  type ModelResponse,
  type ToolDefinition,
  type UpstreamFailure,
} from "./types.ts";

const MAX_OUTPUT_TOKENS = 4096;

export type AnthropicModelOptions = {
  apiKey: string;
  model: string;
  /** Per attempt, unless the request names its own. */
  timeoutMs: number;
  /** Replaces the global `fetch`; tests use it to run without a network. */
  fetch?: typeof fetch;
};

function toInputSchema(
  schema: ToolDefinition["inputSchema"],
): Tool.InputSchema {
  if (schema["type"] !== "object") {
    throw new Error("The tool input schema must be a JSON Schema object.");
  }
  return { ...schema, type: "object" };
}

function imageBlock(image: ModelImage): ImageBlockParam {
  return {
    type: "image",
    source: {
      type: "base64",
      media_type: image.mediaType,
      data: image.base64,
    },
  };
}

function toMessage(message: ModelMessage, toolName: string): MessageParam {
  switch (message.role) {
    case "user":
      return {
        role: "user",
        content: [
          ...(message.image === undefined ? [] : [imageBlock(message.image)]),
          ...(message.images ?? []).flatMap((image, index) => [
            { type: "text" as const, text: `Image ${String(index + 1)}:` },
            imageBlock(image),
          ]),
          { type: "text", text: message.text },
        ],
      };
    case "toolResult":
      return {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: message.toolUseId,
            content: message.text,
            is_error: message.isError,
          },
        ],
      };
    case "assistant":
      return "toolUse" in message
        ? {
            role: "assistant",
            content: [
              {
                type: "tool_use",
                id: message.toolUse.id,
                name: toolName,
                input: message.toolUse.input,
              },
            ],
          }
        : {
            role: "assistant",
            content: [{ type: "text", text: message.text }],
          };
  }
}

function upstreamOf(error: unknown): UpstreamFailure {
  const status: unknown = error instanceof APIError ? error.status : undefined;
  return {
    status: typeof status === "number" ? status : undefined,
    errorClass: error instanceof Error ? error.constructor.name : "unknown",
  };
}

function isTimeout(error: unknown, signal: AbortSignal): boolean {
  return (
    signal.aborted ||
    error instanceof APIConnectionTimeoutError ||
    error instanceof APIUserAbortError
  );
}

/**
 * Anthropic Messages API with a single tool, `request.tool`, whose input schema
 * is the draft's JSON Schema. The tool choice is `auto` with parallel tool use
 * off, because newer models reject a forced tool; the system prompt tells the
 * model to answer by calling the tool, and a reply without a call comes back
 * as `toolCall: undefined` for the translate step to correct. SDK retries are
 * off (the translate step owns the one retry), each attempt has its own
 * timeout, and the cache breakpoint sits on the last system block.
 */
export function createAnthropicModel(
  options: AnthropicModelOptions,
): ModelClient {
  const client = new Anthropic({
    apiKey: options.apiKey,
    maxRetries: 0,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });

  return {
    model: options.model,
    async callTool(request: ModelRequest): Promise<ModelResponse> {
      // Built outside the try: a bug here is an internal error, not an
      // upstream failure.
      const params: MessageCreateParamsNonStreaming = {
        model: options.model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: request.system.map((text, index, all) => ({
          type: "text",
          text,
          ...(index === all.length - 1
            ? { cache_control: { type: "ephemeral" } }
            : {}),
        })),
        tools: [
          {
            name: request.tool.name,
            description: request.tool.description,
            input_schema: toInputSchema(request.tool.inputSchema),
          },
        ],
        // Not `{ type: "tool" }`: newer models reject forced tool use with a 400.
        // The system prompt tells the model to call the tool exactly once.
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
        messages: request.messages.map((message) =>
          toMessage(message, request.tool.name),
        ),
      };
      const signal = AbortSignal.timeout(
        request.timeoutMs ?? options.timeoutMs,
      );
      try {
        const response = await client.messages.create(params, { signal });
        const call = response.content.find(
          (block) => block.type === "tool_use",
        );
        return {
          toolCall:
            call === undefined ? undefined : { id: call.id, input: call.input },
          usage: {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
            cacheCreationTokens:
              response.usage.cache_creation_input_tokens ?? 0,
          },
        };
      } catch (error) {
        if (isTimeout(error, signal)) {
          throw new ModelTimeoutError("The model did not answer in time.", {
            cause: error,
          });
        }
        throw new ModelUnavailableError("The model call failed.", {
          cause: error,
          upstream: upstreamOf(error),
        });
      }
    },
  };
}
