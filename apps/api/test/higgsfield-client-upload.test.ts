import { describe, expect, it } from "vitest";
import { createHiggsfieldClient } from "../src/higgsfield/client.ts";
import { HiggsfieldError } from "../src/higgsfield/errors.ts";
import { fakeFetch, json, resolvesPublic } from "./support/fake-higgsfield.ts";
import type { FakeReply } from "./support/fake-higgsfield.ts";

const SHORT_MS = 20;
const PUT_OK = (): Response => new Response(null, { status: 200 });

function slotFor(uploadUrl: string): Response {
  return json({
    public_url: "https://cdn.example/p.png",
    upload_url: uploadUrl,
    upload_headers: { "Content-Type": "image/png" },
  });
}

function setup(
  replies: readonly FakeReply[],
  resolveHost: (host: string) => Promise<readonly string[]> = resolvesPublic,
  uploadTimeoutMs?: number,
) {
  const { fetch, calls } = fakeFetch(replies);
  const lookups: string[] = [];
  const client = createHiggsfieldClient({
    apiKey: "k",
    fetch,
    uploadTimeoutMs,
    resolveHost: (host) => {
      lookups.push(host);
      return resolveHost(host);
    },
  });
  return { client, calls, lookups };
}

async function caught(promise: Promise<unknown>): Promise<HiggsfieldError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HiggsfieldError) return error;
    throw error;
  }
  throw new Error("expected a HiggsfieldError");
}

const upload = (
  client: ReturnType<typeof setup>["client"],
  signal?: AbortSignal,
) => client.uploadImage(new Uint8Array([1]), "image/png", signal);

describe("the upload redirect rule (E2)", () => {
  it("does not follow a redirect of the storage host", async () => {
    const { client, calls } = setup([
      slotFor("https://storage.example/put"),
      PUT_OK(),
    ]);
    await upload(client);
    expect(calls[0]?.redirect).toBeUndefined();
    expect(calls[1]?.redirect).toBe("error");
  });

  it("reports the refusal fetch raises for a redirect as a network error", async () => {
    const { client } = setup([
      slotFor("https://storage.example/put"),
      new TypeError("fetch failed", {
        cause: new Error("unexpected redirect"),
      }),
    ]);
    expect((await caught(upload(client))).kind).toBe("network");
  });
});

describe("the upload host floor (E2)", () => {
  it.each([
    ["an IPv4 literal", "https://93.184.216.34/put"],
    ["a bracketed IPv6 literal", "https://[2606:2800:220:1::1]/put"],
    ["localhost", "https://localhost/put"],
    ["a .internal name", "https://meta.internal/put"],
  ])(
    "refuses %s without looking it up or sending anything",
    async (_what, url) => {
      const { client, calls, lookups } = setup([slotFor(url)]);
      const error = await caught(upload(client));
      expect(error.kind).toBe("invalid-response");
      expect(error.message).toMatch(/upload host/);
      expect(calls, "only the slot request").toHaveLength(1);
      expect(lookups).toHaveLength(0);
    },
  );

  it.each([
    ["loopback", "127.0.0.1"],
    ["private", "10.0.0.5"],
    ["link-local (metadata)", "169.254.169.254"],
    ["carrier-grade NAT", "100.64.0.1"],
    ["IPv6 unique-local", "fd00::1"],
  ])("refuses a host that resolves to %s", async (_what, address) => {
    const { client, calls, lookups } = setup(
      [slotFor("https://storage.example/put")],
      () => Promise.resolve([address]),
    );
    const error = await caught(upload(client));
    expect(error.kind).toBe("invalid-response");
    expect(error.message).toMatch(/public address/);
    expect(calls).toHaveLength(1);
    expect(lookups).toEqual(["storage.example"]);
  });

  it("refuses a host that does not resolve", async () => {
    const { client, calls } = setup(
      [slotFor("https://storage.example/put")],
      () => Promise.reject(new Error("ENOTFOUND")),
    );
    const error = await caught(upload(client));
    expect(error.kind).toBe("network");
    expect(error.message).toMatch(/could not be resolved/);
    expect(calls).toHaveLength(1);
  });

  it("bounds a lookup that never answers by the upload timeout", async () => {
    const { client, calls } = setup(
      [slotFor("https://storage.example/put")],
      () => new Promise<readonly string[]>(() => undefined),
      SHORT_MS,
    );
    const error = await caught(upload(client));
    expect(error.kind).toBe("network");
    expect(error.message).toMatch(/did not answer/);
    expect(calls).toHaveLength(1);
  });

  it("bounds a lookup that never answers by the caller's signal", async () => {
    const controller = new AbortController();
    const { client } = setup(
      [slotFor("https://storage.example/put")],
      () => new Promise<readonly string[]>(() => undefined),
    );
    setTimeout(() => {
      controller.abort();
    }, SHORT_MS);
    expect((await caught(upload(client, controller.signal))).kind).toBe(
      "aborted",
    );
  });
});
