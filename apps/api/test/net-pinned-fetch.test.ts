import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import { createPinnedFetch, pinnedLookup } from "../src/net/pinned-fetch.ts";

const PUBLIC = "93.184.216.34";

type Answer = { error: Error | null; address: unknown; family: unknown };

function look(
  addresses: readonly string[],
  all: boolean,
  host = "storage.example",
): Promise<Answer> {
  return new Promise((resolve) => {
    pinnedLookup(() => Promise.resolve(addresses))(
      host,
      { all },
      (error, address, family) => {
        resolve({ error, address, family });
      },
    );
  });
}

describe("pinnedLookup", () => {
  it("hands out one public address, in either callback shape", async () => {
    expect(await look([PUBLIC, "93.184.216.35"], false)).toEqual({
      error: null,
      address: PUBLIC,
      family: 4,
    });
    expect(await look([PUBLIC], true)).toMatchObject({
      error: null,
      address: [{ address: PUBLIC, family: 4 }],
    });
  });

  it.each([
    [["127.0.0.1"]],
    [[PUBLIC, "169.254.169.254"]],
    [["10.0.0.5"]],
    [["::1"]],
    [[]],
  ])("refuses the answer %j", async (addresses) => {
    const { error } = await look(addresses, false);
    expect(error?.name).toBe("PublicHostError");
  });
});

describe("createPinnedFetch", () => {
  it("never connects to a host that resolves to a loopback address", async () => {
    let connections = 0;
    const server = createServer(() => {
      connections += 1;
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const address = server.address();
    const port =
      typeof address === "object" && address !== null ? address.port : 0;
    try {
      const pinned = createPinnedFetch(() => Promise.resolve(["127.0.0.1"]));
      await expect(
        pinned(`https://storage.example:${String(port)}/up`, {
          method: "PUT",
          body: new Uint8Array([1]),
        }),
      ).rejects.toMatchObject({ name: "PublicHostError" });
      expect(connections).toBe(0);
    } finally {
      server.close();
    }
  });
});
