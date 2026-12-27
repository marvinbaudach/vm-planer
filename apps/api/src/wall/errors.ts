import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** The error codes of the wall routes. */
export const WALL_ERROR_STATUS = {
  invalid_input: 400,
  unauthorized: 401,
  photo_too_large: 413,
  unsupported_photo: 415,
  content_rejected: 422,
  rate_limited: 429,
  internal: 500,
  model_failed: 502,
  not_configured: 503,
  model_timeout: 504,
} as const satisfies Record<string, ContentfulStatusCode>;

export type WallErrorCode = keyof typeof WALL_ERROR_STATUS;

export type WallErrorBody = {
  error: {
    code: WallErrorCode;
    message: string;
    retryAfterSeconds?: number;
  };
};

/** Thrown by wall code; `app.onError` answers it with its body. */
export class WallError extends Error {
  readonly code: WallErrorCode;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: WallErrorCode,
    message: string,
    options?: { retryAfterSeconds?: number; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.code = code;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

/** Builds the error response; a 429 also carries `Retry-After`. */
export function wallErrorResponse(c: Context, error: WallError): Response {
  if (error.retryAfterSeconds !== undefined) {
    c.header("Retry-After", String(error.retryAfterSeconds));
  }
  const body: WallErrorBody = {
    error: {
      code: error.code,
      message: error.message,
      ...(error.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: error.retryAfterSeconds }),
    },
  };
  return c.json(body, WALL_ERROR_STATUS[error.code]);
}
