import { describe, expect, it } from "vitest";
import { buildApp } from "./support/app.ts";

describe("api shell", () => {
  it("answers GET /api/health without auth and with no-store", async () => {
    const response = await buildApp().request("/api/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true });
  });
});
