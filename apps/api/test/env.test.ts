import { describe, expect, it } from "vitest";
import { EnvError, loadEnv } from "../src/env.ts";
import { TEST_TOKEN } from "./support/env.ts";

const base = { ACCESS_TOKEN: TEST_TOKEN, MODEL_PROVIDER: "fake" };

describe("loadEnv", () => {
  it("applies the documented defaults", () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({
      port: 8787,
      host: "127.0.0.1",
      cookieSecure: true,
      trustProxy: false,
      anthropicModel: "claude-sonnet-5-5",
      modelTimeoutMs: 15000,
      cacheDir: ".cache/rules",
      rateLimitPerIpHourly: 20,
      rateLimitGlobalDaily: 200,
    });
  });

  it("reads HF_API_KEY, and an empty value counts as unset", () => {
    expect(loadEnv({ ...base, HF_API_KEY: "hf-key" }).hfApiKey).toBe("hf-key");
    expect(loadEnv({ ...base, HF_API_KEY: "" }).hfApiKey).toBeUndefined();
    expect(loadEnv(base).hfApiKey).toBeUndefined();
  });

  it("reads 0 and 1 flags literally", () => {
    const env = loadEnv({ ...base, COOKIE_SECURE: "0", TRUST_PROXY: "1" });
    expect(env.cookieSecure).toBe(false);
    expect(env.trustProxy).toBe(true);
  });

  it("treats empty values as unset", () => {
    const env = loadEnv({ ...base, PORT: "", ANTHROPIC_API_KEY: "" });
    expect(env.port).toBe(8787);
    expect(env.anthropicApiKey).toBeUndefined();
  });

  it("refuses a token with characters that do not survive ?k=", () => {
    const plus = "abcdefghijkl+mnopqrstuvwxyz0123";
    expect(() => loadEnv({ ...base, ACCESS_TOKEN: plus })).toThrow(EnvError);
    expect(() => loadEnv({ ...base, ACCESS_TOKEN: `${plus}=` })).toThrow(
      EnvError,
    );
    expect(
      loadEnv({ ...base, ACCESS_TOKEN: "abcdefghijkl-mnopqrstuvwxyz_0123" })
        .accessToken,
    ).toBe("abcdefghijkl-mnopqrstuvwxyz_0123");
  });

  it("requires a token of at least 24 characters", () => {
    expect(() => loadEnv({ MODEL_PROVIDER: "fake" })).toThrow(EnvError);
    expect(() =>
      loadEnv({ MODEL_PROVIDER: "fake", ACCESS_TOKEN: "short" }),
    ).toThrow(EnvError);
  });

  it("requires an API key for the anthropic provider", () => {
    expect(() => loadEnv({ ACCESS_TOKEN: TEST_TOKEN })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
    expect(
      loadEnv({ ACCESS_TOKEN: TEST_TOKEN, ANTHROPIC_API_KEY: "k" })
        .modelProvider,
    ).toBe("anthropic");
  });

  it("refuses the fake provider in production", () => {
    expect(() => loadEnv({ ...base, NODE_ENV: "production" })).toThrow(
      /fake provider/,
    );
  });

  it("rejects an out-of-range port and unknown flag values", () => {
    expect(() => loadEnv({ ...base, PORT: "70000" })).toThrow(EnvError);
    expect(() => loadEnv({ ...base, COOKIE_SECURE: "yes" })).toThrow(EnvError);
  });
});
