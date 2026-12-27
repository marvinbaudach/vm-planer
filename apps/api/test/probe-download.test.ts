import { describe, expect, it } from "vitest";
import { HiggsfieldError } from "../src/higgsfield/errors.ts";
import {
  ALLOWED_RESULT_HOSTS,
  MAX_DOWNLOAD_BYTES,
  MAX_VIDEO_DOWNLOAD_BYTES,
  downloadImage as downloadWith,
} from "../src/probe/download.ts";
import type { DownloadOptions } from "../src/probe/download.ts";
import type { FakeReply } from "./support/fake-higgsfield.ts";
import { hangUntilAborted, stalledBody } from "./support/fake-higgsfield.ts";

const URL_OK = "https://cdn.example/result.png";
const SHORT_MS = 20;
const PUBLIC_ADDRESS = "93.184.216.34";

/** The download under test, with a host lookup that stays off the network. */
const downloadImage = (
  url: string,
  options: DownloadOptions = {},
): Promise<Buffer> =>
  downloadWith(url, {
    allowedHosts: ["cdn.example"],
    resolveHost: () => Promise.resolve([PUBLIC_ADDRESS]),
    ...options,
  });

function image(
  body: string | ReadableStream<Uint8Array> = "png-bytes",
  headers: Record<string, string> = {},
): Response {
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "image/png", ...headers },
  });
}

function clip(
  body: string = "mp4-bytes",
  headers: Record<string, string> = {},
): Response {
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "video/mp4", ...headers },
  });
}

/** A fetch that answers once and remembers how it was called. */
function fetchOf(reply: FakeReply): {
  readonly fetch: typeof fetch;
  readonly inits: (RequestInit | undefined)[];
} {
  const inits: (RequestInit | undefined)[] = [];
  const fake = async (
    _input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    inits.push(init);
    const out = typeof reply === "function" ? await reply(init) : reply;
    if (out instanceof Error) throw out;
    return out;
  };
  return { fetch: fake, inits };
}

async function failure(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error("expected a failure");
}

describe("downloadImage", () => {
  it("returns the bytes and refuses redirects at the fetch level", async () => {
    const { fetch, inits } = fetchOf(image());
    const bytes = await downloadImage(URL_OK, { fetch });
    expect(bytes.toString()).toBe("png-bytes");
    expect(inits[0]?.redirect).toBe("error");
    expect(inits[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("refuses any scheme but https without fetching", async () => {
    const { fetch, inits } = fetchOf(image());
    const error = await failure(
      downloadImage("http://cdn.example/r.png", { fetch }),
    );
    expect(error.message).toMatch(/https/);
    expect(inits).toHaveLength(0);
    await expect(
      downloadImage("file:///etc/passwd", { fetch }),
    ).rejects.toThrow(/https/);
  });

  it("refuses a redirect answer", async () => {
    const { fetch } = fetchOf(
      new Response(null, {
        status: 302,
        headers: { Location: "https://elsewhere.example/x.png" },
      }),
    );
    await expect(downloadImage(URL_OK, { fetch })).rejects.toThrow(/redirect/);
  });

  it("refuses an answer that went through a redirect", async () => {
    const redirected = image();
    Object.defineProperty(redirected, "redirected", { value: true });
    const { fetch } = fetchOf(redirected);
    await expect(downloadImage(URL_OK, { fetch })).rejects.toThrow(/redirect/);
  });

  it("refuses a body that is not an image", async () => {
    const { fetch } = fetchOf(
      new Response("<html>", { headers: { "Content-Type": "text/html" } }),
    );
    await expect(downloadImage(URL_OK, { fetch })).rejects.toThrow(
      /not an image/,
    );
  });

  it("refuses a missing content type", async () => {
    const { fetch } = fetchOf(new Response("x"));
    await expect(downloadImage(URL_OK, { fetch })).rejects.toThrow(
      /not an image/,
    );
  });

  it("accepts a content type with parameters", async () => {
    const { fetch } = fetchOf(
      image("x", { "Content-Type": "Image/JPEG; charset=binary" }),
    );
    expect((await downloadImage(URL_OK, { fetch })).toString()).toBe("x");
  });

  it("reports an HTTP error status", async () => {
    const { fetch } = fetchOf(new Response("no", { status: 403 }));
    await expect(downloadImage(URL_OK, { fetch })).rejects.toThrow(/HTTP 403/);
  });

  it("refuses a declared size above the cap before reading", async () => {
    const { fetch } = fetchOf(image("x", { "Content-Length": "1000" }));
    await expect(
      downloadImage(URL_OK, { fetch, maxBytes: 100 }),
    ).rejects.toThrow(/larger than 100/);
  });

  it("stops a stream that outgrows the cap without a declared size", async () => {
    let pulled = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(40));
      },
      cancel() {
        cancelled = true;
      },
    });
    const { fetch } = fetchOf(image(body));
    await expect(
      downloadImage(URL_OK, { fetch, maxBytes: 100 }),
    ).rejects.toThrow(/larger than 100/);
    expect(pulled).toBeLessThan(10);
    expect(cancelled, "the stream must be cancelled").toBe(true);
  });

  it("times out a server that never answers", async () => {
    const { fetch } = fetchOf(hangUntilAborted);
    const error = await failure(
      downloadImage(URL_OK, { fetch, timeoutMs: SHORT_MS }),
    );
    expect(error).toBeInstanceOf(HiggsfieldError);
    expect(error).toMatchObject({ kind: "timeout" });
  });

  it("times out a body that stalls", async () => {
    const { fetch } = fetchOf(
      (init) =>
        new Response(stalledBody(init).body, {
          headers: { "Content-Type": "image/png" },
        }),
    );
    const error = await failure(
      downloadImage(URL_OK, { fetch, timeoutMs: SHORT_MS }),
    );
    expect(error).toMatchObject({ kind: "timeout" });
  });

  it("aborts with the caller's signal", async () => {
    const controller = new AbortController();
    const { fetch } = fetchOf(hangUntilAborted);
    setTimeout(() => {
      controller.abort();
    }, SHORT_MS);
    const error = await failure(
      downloadImage(URL_OK, { fetch, signal: controller.signal }),
    );
    expect(error).toMatchObject({ kind: "aborted" });
  });

  it("only takes results from an allowed host or its subdomains", async () => {
    const options = { allowedHosts: ["cdn.example"] };
    const { fetch } = fetchOf(() => image());
    await expect(
      downloadImage("https://evil.example/r.png", { fetch, ...options }),
    ).rejects.toThrow(/allowed host/);
    await expect(
      downloadImage("https://notcdn.example/r.png", { fetch, ...options }),
    ).rejects.toThrow(/allowed host/);
    await expect(
      downloadImage("https://a.cdn.example/r.png", { fetch, ...options }),
    ).resolves.toBeInstanceOf(Buffer);
  });

  it("by default takes results only from the host seen in the live run", async () => {
    expect(ALLOWED_RESULT_HOSTS).toEqual(["d3u0tzju9qaucj.cloudfront.net"]);
    const { fetch } = fetchOf(() => image());
    const byDefault = (url: string): Promise<Buffer> =>
      downloadWith(url, {
        fetch,
        resolveHost: () => Promise.resolve([PUBLIC_ADDRESS]),
      });
    await expect(
      byDefault("https://d3u0tzju9qaucj.cloudfront.net/r.png"),
    ).resolves.toBeInstanceOf(Buffer);
    await expect(byDefault(URL_OK)).rejects.toThrow(/allowed host/);
  });
});

/** A body that records whether it was cancelled. */
function watchedBody(): {
  body: ReadableStream<Uint8Array>;
  cancelled: () => boolean;
} {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(4));
    },
    cancel() {
      cancelled = true;
    },
  });
  return { body, cancelled: () => cancelled };
}

describe("downloading a video", () => {
  const MEBIBYTE = 1024 * 1024;
  const URL_CLIP = "https://cdn.example/result.mp4";

  it("takes a video/mp4 answer when a video is expected", async () => {
    const { fetch, inits } = fetchOf(clip());
    const bytes = await downloadImage(URL_CLIP, { fetch, expect: "video" });
    expect(bytes.toString()).toBe("mp4-bytes");
    expect(inits[0]?.redirect).toBe("error");
  });

  it("refuses an image when a video is expected", async () => {
    const { fetch } = fetchOf(image());
    await expect(
      downloadImage(URL_CLIP, { fetch, expect: "video" }),
    ).rejects.toThrow(/not an mp4 clip/);
  });

  it("refuses another video type, which is not what the page plays", async () => {
    const { fetch } = fetchOf(clip("x", { "Content-Type": "video/webm" }));
    await expect(
      downloadImage(URL_CLIP, { fetch, expect: "video" }),
    ).rejects.toThrow(/not an mp4 clip/);
  });

  it("refuses a video when an image is expected, which is the default", async () => {
    const { fetch } = fetchOf(clip());
    await expect(downloadImage(URL_CLIP, { fetch })).rejects.toThrow(
      /not an image/,
    );
  });

  it("caps a clip at 50 MiB and an image at 20 MiB", async () => {
    expect(MAX_VIDEO_DOWNLOAD_BYTES).toBe(50 * MEBIBYTE);
    expect(MAX_DOWNLOAD_BYTES).toBe(20 * MEBIBYTE);
    const size = String(30 * MEBIBYTE);
    const { fetch } = fetchOf(clip("x", { "Content-Length": size }));
    // 30 MiB is within the clip cap, though above the image cap.
    expect(
      (await downloadImage(URL_CLIP, { fetch, expect: "video" })).toString(),
    ).toBe("x");
    const over = fetchOf(
      clip("x", { "Content-Length": String(50 * MEBIBYTE + 1) }),
    );
    await expect(
      downloadImage(URL_CLIP, { fetch: over.fetch, expect: "video" }),
    ).rejects.toThrow(/larger than 52428800/);
    const image30 = fetchOf(image("x", { "Content-Length": size }));
    await expect(
      downloadImage(URL_OK, { fetch: image30.fetch }),
    ).rejects.toThrow(/larger than 20971520/);
  });

  it("stops a clip stream that outgrows the cap without a declared size", async () => {
    const chunk = new Uint8Array(MEBIBYTE);
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
      },
    });
    const { fetch } = fetchOf(clip(body as unknown as string));
    await expect(
      downloadImage(URL_CLIP, { fetch, expect: "video" }),
    ).rejects.toThrow(/larger than 52428800/);
    expect(pulled).toBeLessThan(60);
  });

  it("applies the host list, https and the redirect rule to a clip as well", async () => {
    const { fetch, inits } = fetchOf(clip());
    await expect(
      downloadImage("https://evil.example/r.mp4", { fetch, expect: "video" }),
    ).rejects.toThrow(/not an allowed host/);
    await expect(
      downloadImage("http://cdn.example/r.mp4", { fetch, expect: "video" }),
    ).rejects.toThrow(/https/);
    expect(inits).toHaveLength(0);
    const redirect = fetchOf(
      new Response(null, {
        status: 302,
        headers: { Location: "https://elsewhere.example/x.mp4" },
      }),
    );
    await expect(
      downloadImage(URL_CLIP, { fetch: redirect.fetch, expect: "video" }),
    ).rejects.toThrow(/redirect/);
  });
});

describe("a refused answer releases its body (D6)", () => {
  it.each([
    [
      "a redirect status",
      { status: 302, headers: { Location: "https://e.example/x" } },
      /redirect/,
    ],
    ["an HTTP error", { status: 403 }, /HTTP 403/],
    [
      "a content type that is not an image",
      { status: 200, headers: { "Content-Type": "text/html" } },
      /not an image/,
    ],
    [
      "a declared size above the cap",
      {
        status: 200,
        headers: { "Content-Type": "image/png", "Content-Length": "1000" },
      },
      /larger than 100/,
    ],
  ])("cancels the body on %s", async (_what, init, message) => {
    const watched = watchedBody();
    const { fetch } = fetchOf(new Response(watched.body, init));
    await expect(
      downloadImage(URL_OK, { fetch, maxBytes: 100 }),
    ).rejects.toThrow(message);
    expect(watched.cancelled()).toBe(true);
  });
});

describe("what fetch failures say (D5)", () => {
  const failed = (cause?: unknown): Promise<Error> => {
    const { fetch } = fetchOf(new TypeError("fetch failed", { cause }));
    return failure(downloadImage(URL_OK, { fetch }));
  };

  it("names a redirect when undici's cause says so", async () => {
    const error = await failed(new Error("unexpected redirect"));
    expect(error.message).toMatch(/redirected, which is not followed/);
    expect(error.message).not.toMatch(/fetch failed/);
  });

  it("claims no more than it knows for any other cause", async () => {
    const error = await failed(
      new Error("connect ECONNREFUSED 93.184.216.34:443"),
    );
    expect(error.message).toMatch(/redirected or could not be fetched/);
    expect(error.message).toMatch(/ECONNREFUSED/);
    expect(error.message).not.toMatch(/^fetch failed/);
  });

  it("copes with a missing cause", async () => {
    const error = await failed(undefined);
    expect(error.message).toBe(
      "The result address redirected or could not be fetched",
    );
  });

  it("leaves other errors alone", async () => {
    const { fetch } = fetchOf(new Error("boom"));
    expect((await failure(downloadImage(URL_OK, { fetch }))).message).toBe(
      "boom",
    );
  });
});

describe("upstream text in errors (E4)", () => {
  it("strips control characters from a content type and caps its length", async () => {
    const { fetch } = fetchOf(
      new Response("x", {
        headers: { "Content-Type": `text/\u001b[31m${"x".repeat(500)}` },
      }),
    );
    const error = await failure(downloadImage(URL_OK, { fetch }));
    expect(error.message).toMatch(/not an image/);
    expect(error.message).not.toMatch(/\p{Cc}/u);
    expect(error.message.length).toBeLessThan(300);
  });
});

describe("the host floor", () => {
  const rejects = async (
    url: string,
    addresses: readonly string[] = [PUBLIC_ADDRESS],
  ): Promise<void> => {
    const { fetch, inits } = fetchOf(image());
    await expect(
      downloadWith(url, {
        fetch,
        allowedHosts: ["cdn.example"],
        resolveHost: () => Promise.resolve(addresses),
      }),
    ).rejects.toThrow(/result host/);
    expect(inits, "nothing may be fetched").toHaveLength(0);
  };

  it.each([
    ["an IPv4 literal", "https://93.184.216.34/r.png"],
    ["a decimal IPv4 literal", "https://2130706433/r.png"],
    ["a bracketed IPv6 literal", "https://[2606:2800:220:1::1]/r.png"],
    ["localhost", "https://localhost/r.png"],
    ["a .localhost name", "https://app.localhost/r.png"],
    ["a .local name", "https://printer.local/r.png"],
    ["a .internal name", "https://meta.internal/r.png"],
    ["localhost with a trailing dot", "https://localhost./r.png"],
  ])("refuses %s", (_what, url) => rejects(url));

  it.each([
    ["loopback", "127.0.0.1"],
    ["10/8", "10.1.2.3"],
    ["172.16/12", "172.20.0.1"],
    ["192.168/16", "192.168.1.1"],
    ["link-local (metadata)", "169.254.169.254"],
    ["unspecified", "0.0.0.0"],
    ["IPv6 loopback", "::1"],
    ["IPv6 link-local", "fe80::1"],
    ["IPv6 unique-local", "fd12:3456::1"],
    ["IPv6 unspecified", "::"],
    ["IPv4-mapped loopback", "::ffff:127.0.0.1"],
    ["IPv4-mapped private", "::ffff:a00:1"],
  ])("refuses a host that resolves to %s", (_what, address) =>
    rejects("https://cdn.example/r.png", [address]),
  );

  it("refuses a host when any one of its addresses is not public", () =>
    rejects("https://cdn.example/r.png", [PUBLIC_ADDRESS, "10.0.0.5"]));

  it("refuses a host without addresses, or one that does not resolve", async () => {
    await rejects("https://cdn.example/r.png", []);
    const { fetch } = fetchOf(image());
    await expect(
      downloadWith(URL_OK, {
        fetch,
        allowedHosts: ["cdn.example"],
        resolveHost: () => Promise.reject(new Error("ENOTFOUND")),
      }),
    ).rejects.toThrow(/could not be resolved/);
  });

  it("bounds a resolver that never answers by the timeout", async () => {
    const { fetch, inits } = fetchOf(image());
    const error = await failure(
      downloadWith(URL_OK, {
        fetch,
        allowedHosts: ["cdn.example"],
        timeoutMs: SHORT_MS,
        resolveHost: () => new Promise<readonly string[]>(() => undefined),
      }),
    );
    expect(error).toMatchObject({ kind: "timeout" });
    expect(inits).toHaveLength(0);
  });

  it("bounds a resolver that never answers by the caller's signal", async () => {
    const controller = new AbortController();
    const { fetch } = fetchOf(image());
    setTimeout(() => {
      controller.abort();
    }, SHORT_MS);
    const error = await failure(
      downloadWith(URL_OK, {
        fetch,
        allowedHosts: ["cdn.example"],
        signal: controller.signal,
        resolveHost: () => new Promise<readonly string[]>(() => undefined),
      }),
    );
    expect(error).toMatchObject({ kind: "aborted" });
  });

  it("applies the floor even when the host is on the allowlist", () =>
    rejects("https://cdn.example/r.png", ["127.0.0.1"]));
});
