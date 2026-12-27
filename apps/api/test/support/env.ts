import { loadEnv, type Env } from "../../src/env.ts";

export const TEST_TOKEN = "test-access-token-0123456789abcdef";

/** A valid test environment (fake provider, http cookie); `extra` overrides. */
export function testEnv(extra: Record<string, string> = {}): Env {
  return loadEnv({
    ACCESS_TOKEN: TEST_TOKEN,
    COOKIE_SECURE: "0",
    MODEL_PROVIDER: "fake",
    ...extra,
  });
}
