export type HiggsfieldErrorKind =
  | "http" // the service answered with a non-2xx status
  | "network" // fetch itself failed (DNS, reset, offline)
  | "invalid-response" // 2xx, but the body is not what the contract promises
  | "timeout" // our own deadline ran out while waiting for a result
  | "aborted"; // the caller's AbortSignal fired

export type HiggsfieldErrorInit = {
  readonly kind: HiggsfieldErrorKind;
  readonly status?: number;
  readonly correlationId?: string;
  readonly retryAfterSeconds?: number;
  readonly cause?: unknown;
};

/**
 * Every failure of the Higgsfield client. `correlationId` is the
 * `X-Correlation-ID` response header, the handle Higgsfield support asks for.
 */
export class HiggsfieldError extends Error {
  readonly kind: HiggsfieldErrorKind;
  readonly status: number | undefined;
  readonly correlationId: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(message: string, init: HiggsfieldErrorInit) {
    super(
      message,
      init.cause === undefined ? undefined : { cause: init.cause },
    );
    this.name = "HiggsfieldError";
    this.kind = init.kind;
    this.status = init.status;
    this.correlationId = init.correlationId;
    this.retryAfterSeconds = init.retryAfterSeconds;
  }

  /** Worth another attempt for an idempotent read: network, 5xx and 429. */
  get retryable(): boolean {
    if (this.kind === "network") return true;
    if (this.kind !== "http" || this.status === undefined) return false;
    return this.status >= 500 || this.status === 429;
  }
}

/** Upstream error text is shown to the user and written to reports: cap it. */
export const MAX_UPSTREAM_TEXT_CHARS = 200;

/**
 * Control characters (an ANSI escape reaches the terminal as one) become
 * spaces, then the text is cut to `MAX_UPSTREAM_TEXT_CHARS`.
 */
export function truncateUpstream(text: string): string {
  const printable = text.replace(/\p{Cc}/gu, " ");
  return printable.length <= MAX_UPSTREAM_TEXT_CHARS
    ? printable
    : `${printable.slice(0, MAX_UPSTREAM_TEXT_CHARS - 1)}…`;
}

/** The client was configured with something it refuses to use. Never carries the offending value. */
export class HiggsfieldConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HiggsfieldConfigError";
  }
}
