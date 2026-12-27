import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createOutliner } from "../src/segment/outlines.ts";
import { QueueFullError, createSerial } from "../src/segment/serial.ts";

/** A promise settled from outside. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("createSerial", () => {
  it("runs one task at a time, in order", async () => {
    const serial = createSerial(5);
    const events: string[] = [];
    const gate = deferred();
    const first = serial.run(async () => {
      events.push("first start");
      await gate.promise;
      events.push("first end");
    });
    const second = serial.run(() => {
      events.push("second start");
      return Promise.resolve();
    });
    await Promise.resolve();
    expect(events).toEqual(["first start"]);
    gate.resolve();
    await Promise.all([first, second]);
    expect(events).toEqual(["first start", "first end", "second start"]);
  });

  it("refuses a task that would wait behind more than the allowed number", async () => {
    const serial = createSerial(2);
    const gate = deferred();
    const held = [1, 2, 3].map(() => serial.run(() => gate.promise));
    await expect(serial.run(() => Promise.resolve())).rejects.toBeInstanceOf(
      QueueFullError,
    );
    gate.resolve();
    await Promise.all(held);
    await expect(serial.run(() => Promise.resolve(7))).resolves.toBe(7);
  });

  it("lets a task bypass the waiting cap, still after every earlier task", async () => {
    const serial = createSerial(1);
    const events: string[] = [];
    const gate = deferred();
    const held = [1, 2].map((id) =>
      serial.run(async () => {
        await gate.promise;
        events.push(`held ${String(id)}`);
      }),
    );
    // Two tasks are pending: a third would be refused, a bypassing one is not.
    await expect(serial.run(() => Promise.resolve())).rejects.toBeInstanceOf(
      QueueFullError,
    );
    const paid = serial.run(
      () => {
        events.push("paid");
        return Promise.resolve();
      },
      { bypassCap: true },
    );
    gate.resolve();
    await Promise.all([...held, paid]);
    expect(events).toEqual(["held 1", "held 2", "paid"]);
  });

  it("counts a bypassing task as pending for the ones that come later", async () => {
    const serial = createSerial(0);
    const gate = deferred();
    const first = serial.run(() => gate.promise);
    const paid = serial.run(() => gate.promise, { bypassCap: true });
    await expect(serial.run(() => Promise.resolve())).rejects.toBeInstanceOf(
      QueueFullError,
    );
    gate.resolve();
    await Promise.all([first, paid]);
  });

  it("keeps going after a task fails", async () => {
    const serial = createSerial(2);
    await expect(
      serial.run(() => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    await expect(serial.run(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });
});

describe("createOutliner", () => {
  it("is undefined when the model files are missing", () => {
    expect(createOutliner(mkdtempSync(join(tmpdir(), "no-models-")))).toBe(
      undefined,
    );
  });
});
