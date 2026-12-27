import { describe, expect, it } from "vitest";
import { createOutliner } from "../src/segment/outlines.ts";
import { dummyModelDir, fakeSessions } from "./support/fake-sessions.ts";
import { plainPng } from "./support/images.ts";

const FULL = { x: 0, y: 0, width: 1, height: 1 };
const BOX = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };

describe("createOutliner, loading the sessions", () => {
  it("reports a failed load once per attempt, answers no outline, and tries again next time", async () => {
    const photo = await plainPng(200, 100, [0, 0, 0]);
    const { sessions } = fakeSessions();
    const errors: unknown[] = [];
    let attempts = 0;
    const outliner = createOutliner(dummyModelDir(), {
      load: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error("the binary does not load"))
          : Promise.resolve(sessions);
      },
      onError: (error) => errors.push(error),
    });
    if (outliner === undefined) throw new Error("expected an outliner");

    expect(await outliner(photo, FULL)([BOX])).toEqual([undefined]);
    expect(attempts).toBe(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toEqual(new Error("the binary does not load"));

    const [retried] = await outliner(photo, FULL)([BOX]);
    expect(retried).toBeDefined();
    expect(attempts).toBe(2);
    expect(errors).toHaveLength(1);

    await outliner(photo, FULL)([BOX]);
    expect(attempts).toBe(2);
  });

  it("stays quiet about a load nobody asked for and works without a reporter", async () => {
    const photo = await plainPng(200, 100, [0, 0, 0]);
    const outliner = createOutliner(dummyModelDir(), {
      load: () => Promise.reject(new Error("broken")),
    });
    if (outliner === undefined) throw new Error("expected an outliner");
    expect(await outliner(photo, FULL)([BOX, BOX])).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("does not let a reporter that throws turn into a rejection", async () => {
    const photo = await plainPng(200, 100, [0, 0, 0]);
    const outliner = createOutliner(dummyModelDir(), {
      load: () => Promise.reject(new Error("broken")),
      onError: () => {
        throw new Error("the reporter broke too");
      },
    });
    if (outliner === undefined) throw new Error("expected an outliner");
    expect(await outliner(photo, FULL)([BOX])).toEqual([undefined]);
  });
});
