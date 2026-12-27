import {
  RULES_ERROR_STATUS,
  type RulesError,
  type RulesErrorCode,
} from "@vm-planner/core";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** Thrown by route code to answer with a `RulesErrorSchema` body. */
export class ApiError extends Error {
  readonly code: RulesErrorCode;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: RulesErrorCode,
    message: string,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function errorBody(
  code: RulesErrorCode,
  message: string,
  retryAfterSeconds?: number,
): RulesError {
  return {
    error: {
      code,
      message,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    },
  };
}

/** Builds the error response; a 429 also carries `Retry-After`. */
export function errorResponse(
  c: Context,
  code: RulesErrorCode,
  message: string,
  retryAfterSeconds?: number,
): Response {
  if (retryAfterSeconds !== undefined) {
    c.header("Retry-After", String(retryAfterSeconds));
  }
  return c.json(
    errorBody(code, message, retryAfterSeconds),
    RULES_ERROR_STATUS[code] as ContentfulStatusCode,
  );
}
