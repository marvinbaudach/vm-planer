import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  WALL_ERROR_STATUS,
  WallError,
  wallErrorResponse,
  type WallErrorCode,
} from "../src/wall/errors.ts";

// The table of error codes, as literal text.
const EXPECTED: readonly [WallErrorCode, number][] = [
  ["invalid_input", 400],
  ["unauthorized", 401],
  ["photo_too_large", 413],
  ["unsupported_photo", 415],
  ["content_rejected", 422],
  ["rate_limited", 429],
  ["internal", 500],
  ["model_failed", 502],
  ["not_configured", 503],
  ["model_timeout", 504],
];

function answerFor(error: WallError): Promise<Response> {
  const app = new Hono();
  app.get("/", () => {
    throw error;
  });
  app.onError((thrown, c) =>
    thrown instanceof WallError
      ? wallErrorResponse(c, thrown)
      : c.text("unexpected", 500),
  );
  return Promise.resolve(app.request("/"));
}

describe("wall errors", () => {
  it("has exactly the codes and statuses of the contract", () => {
    expect(Object.entries(WALL_ERROR_STATUS).sort()).toEqual(
      [...EXPECTED].sort(),
    );
  });

  it.each(EXPECTED)(
    "answers %s with %i and the contract body",
    async (code, status) => {
      const response = await answerFor(new WallError(code, "Some message."));
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({
        error: { code, message: "Some message." },
      });
    },
  );

  it("carries retryAfterSeconds in the body and Retry-After in the headers", async () => {
    const response = await answerFor(
      new WallError("rate_limited", "Slow down.", { retryAfterSeconds: 42 }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(await response.json()).toEqual({
      error: {
        code: "rate_limited",
        message: "Slow down.",
        retryAfterSeconds: 42,
      },
    });
  });
});
