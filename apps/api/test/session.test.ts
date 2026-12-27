import { describe, expect, it } from "vitest";
import { buildApp } from "./support/app.ts";
import { TEST_TOKEN } from "./support/env.ts";

/** `Set-Cookie` attributes as a set, independent of their order. */
function cookieParts(header: string): string[] {
  return header.split(";").map((part) => part.trim());
}

describe("GET /api/session", () => {
  it("sets the cookie with exactly the documented attributes for a valid token", async () => {
    const response = await buildApp({ COOKIE_SECURE: "1" }).request(
      `/api/session?k=${TEST_TOKEN}`,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/wall.html");
    const parts = cookieParts(response.headers.get("Set-Cookie") ?? "");
    expect(parts[0]).toBe(`vm_access=${TEST_TOKEN}`);
    expect(new Set(parts.slice(1).map((p) => p.toLowerCase()))).toEqual(
      new Set([
        "httponly",
        "samesite=lax",
        "path=/",
        "max-age=2592000",
        "secure",
      ]),
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("omits Secure when COOKIE_SECURE=0", async () => {
    const response = await buildApp().request(`/api/session?k=${TEST_TOKEN}`);
    const parts = cookieParts(response.headers.get("Set-Cookie") ?? "");
    expect(parts.map((p) => p.toLowerCase())).not.toContain("secure");
  });

  it.each([["?k=wrong-token-wrong-token-wrong"], [""], ["?k="]])(
    "redirects without a cookie for %j",
    async (query) => {
      const response = await buildApp().request(`/api/session${query}`);
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/wall.html");
      expect(response.headers.get("Set-Cookie")).toBeNull();
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    },
  );

  it("answers 429 after 20 wrong tokens, and never counts right ones", async () => {
    const app = buildApp();
    for (let i = 0; i < 30; i += 1) {
      expect((await app.request(`/api/session?k=${TEST_TOKEN}`)).status).toBe(
        302,
      );
    }
    for (let i = 0; i < 20; i += 1) {
      expect((await app.request("/api/session?k=wrong")).status).toBe(302);
    }
    const blocked = await app.request("/api/session?k=wrong");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).not.toBeNull();
    const right = await app.request(`/api/session?k=${TEST_TOKEN}`);
    expect(right.status).toBe(429);
    expect(right.headers.get("Set-Cookie")).toBeNull();
  });
});
