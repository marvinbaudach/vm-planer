import { describe, expect, it } from "vitest";
import { createHiggsfieldClient } from "../src/higgsfield/client.ts";
import { HiggsfieldError } from "../src/higgsfield/errors.ts";
import {
  fakeFetch,
  hangUntilAborted,
  json,
} from "./support/fake-higgsfield.ts";
import type { FakeReply } from "./support/fake-higgsfield.ts";

const ANSWER_DELAY_MS = 30;
const SHORT_MS = 20;
const DEADLINE_MS = 5_000;
const queued = { status: "queued" };
const completed = {
  status: "completed",
  images: [{ url: "https://img.example/a.png" }],
};

/** A status answer that takes real time and gives up when its signal aborts, like a real request. */
function answersAfter(delayMs: number, body: unknown): FakeReply {
  return (init) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal;
      const timer = setTimeout(() => {
        resolve(json(body));
      }, delayMs);
      signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new DOMException("aborted", "AbortError"));
        },
        { once: true },
      );
    });
}

/** Simulated clock: only the injected sleep moves it, so the deadline is exact. */
function setup(replies: readonly FakeReply[], requestTimeoutMs?: number) {
  const { fetch, calls } = fakeFetch(replies);
  let clock = 0;
  const client = createHiggsfieldClient({
    apiKey: "id:secret",
    fetch,
    sleep: (ms) => {
      clock += ms;
      return Promise.resolve();
    },
    now: () => clock,
    requestTimeoutMs,
  });
  return { client, calls };
}

async function caught(promise: Promise<unknown>): Promise<HiggsfieldError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HiggsfieldError) return error;
    throw error;
  }
  throw new Error("expected a HiggsfieldError");
}

/** Polls at 0 and 2 000 ms of simulated time; the pause after that (3 000 ms) ends exactly at the deadline. */
const waitOptions = { deadlineMs: DEADLINE_MS, pollIntervalMs: 2_000 };

describe("the last poll at the deadline (D1)", () => {
  it("returns a job that completes during the last sleep", async () => {
    const { client, calls } = setup([
      json(queued),
      json(queued),
      answersAfter(ANSWER_DELAY_MS, completed),
    ]);
    const result = await client.waitForResult("r1", waitOptions);
    expect(result).toMatchObject({ status: "completed", requestId: "r1" });
    expect(calls).toHaveLength(3);
  });

  it("makes exactly one final poll, then reports the timeout", async () => {
    const { client, calls } = setup([
      json(queued),
      json(queued),
      json(queued),
      json(queued),
    ]);
    const error = await caught(client.waitForResult("r1", waitOptions));
    expect(error.kind).toBe("timeout");
    expect(calls).toHaveLength(3);
  });

  it("reports a final poll that hangs as a timeout, not a network error", async () => {
    const { client } = setup(
      [json(queued), json(queued), hangUntilAborted],
      SHORT_MS,
    );
    const error = await caught(client.waitForResult("r1", waitOptions));
    expect(error.kind).toBe("timeout");
    expect(error.message).toMatch(/r1/);
  });

  it("still passes on a final poll that fails for good", async () => {
    const { client } = setup([
      json(queued),
      json(queued),
      json({ detail: "gone" }, { status: 404 }),
    ]);
    const error = await caught(client.waitForResult("r1", waitOptions));
    expect(error).toMatchObject({ kind: "http", status: 404 });
  });

  it("reports an abort during the final poll as aborted", async () => {
    const controller = new AbortController();
    const { client } = setup([
      json(queued),
      json(queued),
      (init) =>
        new Promise<Response>((_resolve, reject) => {
          setTimeout(() => {
            controller.abort();
          }, SHORT_MS);
          init?.signal?.addEventListener(
            "abort",
            () => {
              reject(new DOMException("aborted", "AbortError"));
            },
            { once: true },
          );
        }),
    ]);
    const error = await caught(
      client.waitForResult("r1", { ...waitOptions, signal: controller.signal }),
    );
    expect(error.kind).toBe("aborted");
  });
});
