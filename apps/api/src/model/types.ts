import type { Lang } from "@vm-planner/wall";

/** Provider-neutral model interface; no SDK types leak through it. */

/** One picture a user message may carry; `base64` is the encoded file, without a data URL prefix. */
export type ModelImage = {
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  base64: string;
};

export type ModelMessage =
  /**
   * `image`, when set, is shown to the model before the text. `images` is the same for
   * several pictures, each labelled `Image <n>:` from 1; use one of the two, not both.
   */
  | {
      role: "user";
      text: string;
      image?: ModelImage;
      images?: readonly ModelImage[];
    }
  /** An earlier assistant turn that called the tool. */
  | { role: "assistant"; toolUse: { id: string; input: unknown } }
  /** An earlier assistant turn that did not call the tool. */
  | { role: "assistant"; text: string }
  /** The answer to a tool call; `isError` marks validation feedback. */
  | { role: "toolResult"; toolUseId: string; text: string; isError: boolean };

export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type ModelRequest = {
  system: readonly string[];
  messages: readonly ModelMessage[];
  /** The model is instructed to call this tool (tool choice is `auto`, not forced). */
  tool: ToolDefinition;
  /** This call's timeout; replaces the client's own when set. */
  timeoutMs?: number;
  /** The language the answer's texts are meant for; only the fake provider reads it, German when absent. */
  lang?: Lang;
};

export type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
};

export type ToolCall = { id: string; input: unknown };

export type ModelResponse = {
  /** `undefined` when the response held no tool call. */
  toolCall: ToolCall | undefined;
  usage: ModelUsage;
};

export type ModelClient = {
  /** The model id; part of the cache key and of the response. */
  readonly model: string;
  /** Rejects with `ModelTimeoutError` or `ModelUnavailableError`. */
  callTool(request: ModelRequest): Promise<ModelResponse>;
};

export class ModelTimeoutError extends Error {}

/** Content-free facts about a failed upstream call, safe to log. */
export type UpstreamFailure = {
  /** HTTP status of the provider's answer; `undefined` without one (network). */
  status: number | undefined;
  /** Class name of the original error, e.g. `BadRequestError`. */
  errorClass: string;
};

export class ModelUnavailableError extends Error {
  readonly upstream: UpstreamFailure | undefined;

  constructor(
    message: string,
    options?: { cause?: unknown; upstream?: UpstreamFailure },
  ) {
    super(message, { cause: options?.cause });
    this.upstream = options?.upstream;
  }
}

export const NO_USAGE: ModelUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
};
