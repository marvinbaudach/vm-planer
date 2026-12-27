import { HiggsfieldConfigError } from "./errors.ts";

export const DEFAULT_BASE_URL = "https://api.higgsfield.ai";

/** Printable ASCII without whitespace: what an HTTP header value can safely carry. */
const API_KEY_PATTERN = /^[\x21-\x7e]+$/;
const PLAIN_HTTP_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

/**
 * Checks the key once, up front. The message never contains the value: a bad
 * key is most likely a real secret with a stray newline.
 */
export function assertApiKey(apiKey: string): void {
  if (!API_KEY_PATTERN.test(apiKey)) {
    throw new HiggsfieldConfigError(
      "The Higgsfield API key must be printable ASCII without spaces or line breaks. " +
        "Use the value exactly as issued, without a leading 'Key ' and without quotes.",
    );
  }
}

/**
 * The base URL without trailing slashes. Only `https:` is accepted, except for
 * `localhost` and `127.0.0.1`, which tests and local fakes need. Empty counts as unset.
 */
export function resolveBaseUrl(raw: string | undefined): string {
  const value = raw === undefined || raw.trim() === "" ? DEFAULT_BASE_URL : raw;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HiggsfieldConfigError(
      "The Higgsfield base URL is not a valid URL.",
    );
  }
  const plainHttpAllowed =
    url.protocol === "http:" && PLAIN_HTTP_HOSTS.includes(url.hostname);
  if (url.protocol !== "https:" && !plainHttpAllowed) {
    throw new HiggsfieldConfigError(
      "The Higgsfield base URL must use https (plain http only for localhost or 127.0.0.1).",
    );
  }
  return value.replace(/\/+$/, "");
}
