export type FakeCall = {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
  readonly redirect: RequestInit["redirect"];
};

/** A host lookup that never touches the network: everything is a public address. */
export const resolvesPublic = (): Promise<readonly string[]> =>
  Promise.resolve(["93.184.216.34"]);

/** A reply may be computed from the request, and may be a promise (a response that arrives late). */
export type FakeReply =
  | Response
  | Error
  | ((init: RequestInit | undefined) => Response | Error | Promise<Response>);

/**
 * A request that never answers: it rejects only when its signal aborts, the
 * way a real fetch does for a server that hangs.
 */
export const hangUntilAborted: FakeReply = (init) =>
  new Promise<Response>((_resolve, reject) => {
    const signal = init?.signal;
    if (signal === undefined || signal === null) return;
    const fail = (): void => {
      reject(new DOMException("aborted", "AbortError"));
    };
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });

/** A response whose body stream never finishes: the headers arrive, then the server stalls. */
export function stalledBody(init: RequestInit | undefined): Response {
  const signal = init?.signal;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener(
        "abort",
        () => {
          controller.error(new DOMException("aborted", "AbortError"));
        },
        { once: true },
      );
    },
  });
  return new Response(body, { status: 200 });
}

export function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "X-Correlation-ID": "corr-1", ...init.headers },
  });
}

/**
 * A fetch that answers from a queue, in order, and records what it was asked.
 * An Error in the queue makes fetch reject with it.
 */
export function fakeFetch(replies: readonly FakeReply[]): {
  readonly fetch: typeof fetch;
  readonly calls: FakeCall[];
} {
  const queue = [...replies];
  const calls: FakeCall[] = [];
  const fake = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const body: unknown = init?.body;
    calls.push({
      url: input instanceof Request ? input.url : String(input),
      method: init?.method ?? "GET",
      headers,
      body: typeof body === "string" ? (JSON.parse(body) as unknown) : body,
      redirect: init?.redirect,
    });
    if (init?.signal?.aborted === true) {
      return Promise.reject(new DOMException("aborted", "AbortError"));
    }
    const next = queue.shift();
    if (next === undefined)
      return Promise.reject(new Error("fakeFetch: no reply queued"));
    const reply = typeof next === "function" ? next(init) : next;
    return reply instanceof Error
      ? Promise.reject(reply)
      : Promise.resolve(reply);
  };
  return { fetch: fake, calls };
}
