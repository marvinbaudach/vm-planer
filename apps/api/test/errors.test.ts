import { CATALOG_VERSION, RulesErrorSchema } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createFakeModel } from "../src/model/fake.ts";
import { buildApp } from "./support/app.ts";
import { TEST_TOKEN, testEnv } from "./support/env.ts";

describe("fallback handlers", () => {
  it("answers an unknown path with a RulesError body", async () => {
    const response = await buildApp().request("/api/nope");
    expect(RulesErrorSchema.safeParse(await response.json()).success).toBe(
      true,
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 404 for an unknown path and a wrong method", async () => {
    const app = buildApp();
    expect((await app.request("/api/nope")).status).toBe(404);
    expect((await app.request("/api/rules")).status).toBe(404);
  });

  it("answers an unknown path with the not_found code", async () => {
    const response = await buildApp().request("/api/nope");
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: "Not found." },
    });
  });

  it("reports an unexpected exception through onError and answers 500", async () => {
    const seen: Error[] = [];
    const app = createApp({
      env: testEnv(),
      model: createFakeModel(),
      cache: {
        get: () => Promise.reject(new Error("disk on fire")),
        put: () => Promise.resolve(),
      },
      clock: () => 0,
      onError: (error) => seen.push(error),
    });
    const response = await app.request("/api/rules", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `vm_access=${TEST_TOKEN}`,
      },
      body: JSON.stringify({
        guideline: "Hero wall.",
        catalogVersion: CATALOG_VERSION,
      }),
    });
    expect(response.status).toBe(500);
    expect(seen.map((e) => e.message)).toEqual(["disk on fire"]);
  });
});
