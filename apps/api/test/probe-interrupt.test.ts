import { describe, expect, it, vi } from "vitest";
import {
  EXIT_INTERRUPTED,
  cancelOpenRequests,
  createInterruptHandler,
} from "../src/probe/interrupt.ts";

function handler(
  cancelOpen: () => Promise<void> = () => Promise.resolve(),
  cancelling: ReadonlySet<string> = new Set<string>(),
) {
  const controller = new AbortController();
  const events: string[] = [];
  const log = vi.fn<(message: string) => void>((message) => {
    events.push(`log:${message}`);
  });
  const exit = vi.fn<(code: number) => void>((code) => {
    events.push(`exit:${String(code)}`);
  });
  const cancel = vi.fn(cancelOpen);
  const { onSigint, wasInterrupted } = createInterruptHandler({
    controller,
    cancelOpen: cancel,
    cancelling,
    log,
    exit,
  });
  return { controller, log, exit, cancel, events, onSigint, wasInterrupted };
}

describe("createInterruptHandler", () => {
  it("aborts the run and cancels once on the first Ctrl-C", () => {
    const h = handler();
    expect(h.wasInterrupted()).toBe(false);
    h.onSigint();
    expect(h.controller.signal.aborted).toBe(true);
    expect(h.wasInterrupted()).toBe(true);
    expect(h.cancel).toHaveBeenCalledTimes(1);
    expect(h.exit).not.toHaveBeenCalled();
    expect(h.log.mock.calls[0]?.[0]).toMatch(/Interrupted/);
  });

  it("quits at once on the second Ctrl-C without cancelling again", () => {
    const h = handler();
    h.onSigint();
    h.onSigint();
    expect(h.exit).toHaveBeenCalledWith(EXIT_INTERRUPTED);
    expect(h.cancel).toHaveBeenCalledTimes(1);
  });
});

describe("a second Ctrl-C while cancels are in flight (D2)", () => {
  it("logs every id whose cancel has not answered, then quits", () => {
    const open = new Set(["a", "b"]);
    const cancelling = new Set<string>();
    const log = vi.fn<(message: string) => void>();
    const never = new Promise<never>(() => undefined);
    const h = handler(
      () => cancelOpenRequests({ cancel: () => never }, open, log, cancelling),
      cancelling,
    );
    h.onSigint();
    h.onSigint();
    const stillOpen = h.events.filter((event) => /^log:.*still/.test(event));
    expect(stillOpen).toHaveLength(2);
    expect(stillOpen.join("\n")).toMatch(/a[\s\S]*b/);
    expect(stillOpen[0]).toMatch(/may still be running/);
    expect(h.events.at(-1)).toBe(`exit:${String(EXIT_INTERRUPTED)}`);
    expect(h.events.findIndex((e) => e.startsWith("exit"))).toBe(
      h.events.length - 1,
    );
  });

  it("leaves out the ids whose cancel has already answered", async () => {
    const open = new Set(["a", "b"]);
    const cancelling = new Set<string>();
    let release: () => void = () => undefined;
    const slow = new Promise<"accepted">((resolve) => {
      release = () => {
        resolve("accepted");
      };
    });
    const log = vi.fn<(message: string) => void>();
    const h = handler(
      () =>
        cancelOpenRequests(
          { cancel: (id) => (id === "a" ? Promise.resolve("accepted") : slow) },
          open,
          log,
          cancelling,
        ),
      cancelling,
    );
    h.onSigint();
    await Promise.resolve();
    await Promise.resolve();
    h.onSigint();
    const stillOpen = h.events.filter((event) => /^log:.*still/.test(event));
    expect(stillOpen).toHaveLength(1);
    expect(stillOpen[0]).toContain("b");
    release();
  });

  it("only quits when nothing is in flight", () => {
    const h = handler();
    h.onSigint();
    h.onSigint();
    expect(h.events.filter((event) => /still/.test(event))).toHaveLength(0);
    expect(h.exit).toHaveBeenCalledWith(EXIT_INTERRUPTED);
  });
});

describe("cancelOpenRequests", () => {
  it("cancels every open id, empties the set and logs each outcome", async () => {
    const open = new Set(["a", "b"]);
    const log = vi.fn<(message: string) => void>();
    const cancel = vi.fn((id: string) =>
      Promise.resolve(
        id === "a" ? ("accepted" as const) : ("too-late" as const),
      ),
    );
    await cancelOpenRequests({ cancel }, open, log, new Set<string>());
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(open.size).toBe(0);
    expect(log).toHaveBeenCalledWith("  cancel a: accepted");
    expect(log).toHaveBeenCalledWith("  cancel b: too-late");
  });

  it("logs a failed cancel with its request id and keeps going", async () => {
    const open = new Set(["a", "b"]);
    const log = vi.fn<(message: string) => void>();
    const cancel = vi.fn((id: string) =>
      id === "a"
        ? Promise.reject(new Error("HTTP 500"))
        : Promise.resolve("accepted" as const),
    );
    await cancelOpenRequests({ cancel }, open, log, new Set<string>());
    const lines = log.mock.calls.map((call) => call[0]);
    expect(
      lines.some((l) => /cancel a FAILED \(HTTP 500\).*billed/.test(l)),
    ).toBe(true);
    expect(lines).toContain("  cancel b: accepted");
  });

  it("does nothing when nothing is open", async () => {
    const cancel = vi.fn();
    const log = vi.fn();
    await cancelOpenRequests({ cancel }, new Set(), log, new Set<string>());
    expect(cancel).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
