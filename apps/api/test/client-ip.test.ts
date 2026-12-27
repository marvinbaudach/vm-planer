import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createClientIpResolver, UNKNOWN_CLIENT } from "../src/client-ip.ts";

async function resolve(
  trustProxy: boolean,
  headers: Record<string, string>,
  env?: unknown,
): Promise<string> {
  const resolver = createClientIpResolver(trustProxy);
  const app = new Hono();
  app.get("/", (c) => c.text(resolver(c)));
  const response = await app.request("/", { headers }, env);
  return response.text();
}

const socketEnv = (address: string): unknown => ({
  incoming: { socket: { remoteAddress: address } },
});

describe("createClientIpResolver", () => {
  it("takes the last X-Forwarded-For entry when the proxy is trusted", async () => {
    expect(await resolve(true, { "X-Forwarded-For": "6.6.6.6, 1.2.3.4" })).toBe(
      "1.2.3.4",
    );
    expect(await resolve(true, { "X-Forwarded-For": "1.2.3.4" })).toBe(
      "1.2.3.4",
    );
  });

  it("ignores X-Forwarded-For without trust and uses the socket", async () => {
    expect(
      await resolve(
        false,
        { "X-Forwarded-For": "1.2.3.4" },
        socketEnv("9.9.9.9"),
      ),
    ).toBe("9.9.9.9");
  });

  it("falls back to the socket when trusted but the header is absent", async () => {
    expect(await resolve(true, {}, socketEnv("9.9.9.9"))).toBe("9.9.9.9");
  });

  it("uses one shared bucket when no address is known", async () => {
    expect(await resolve(false, {})).toBe(UNKNOWN_CLIENT);
    expect(await resolve(true, { "X-Forwarded-For": " " })).toBe(
      UNKNOWN_CLIENT,
    );
  });
});
