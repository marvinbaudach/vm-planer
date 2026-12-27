import { describe, expect, it } from "vitest";
import {
  MAX_UPSTREAM_TEXT_CHARS,
  truncateUpstream,
} from "../src/higgsfield/errors.ts";

describe("truncateUpstream", () => {
  it("leaves short printable text alone", () => {
    expect(truncateUpstream("model crashed: ünïcode ✓")).toBe(
      "model crashed: ünïcode ✓",
    );
  });

  it("replaces control characters, an ANSI escape included, with spaces", () => {
    const cleaned = truncateUpstream(
      "a\u001b[31mred\u001b[0m\nb\tc\u0000d\u007fe\u009bf",
    );
    expect(cleaned).toBe("a [31mred [0m b c d e f");
    expect(cleaned).not.toMatch(/\p{Cc}/u);
  });

  it("cuts to the limit after the replacement", () => {
    const cut = truncateUpstream("\u001b".repeat(MAX_UPSTREAM_TEXT_CHARS * 2));
    expect(cut).toHaveLength(MAX_UPSTREAM_TEXT_CHARS);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toMatch(/\p{Cc}/u);
  });
});
