import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useImageUrl } from "../../src/wall/images/useImageUrl.ts";
import type { ImageStore } from "../../src/wall/images/image-store.ts";
import { createMemoryImages } from "./memory-images.ts";

type ProbeProps = {
  readonly images: ImageStore;
  readonly imageKey: string | null;
};

function Probe({ images, imageKey }: ProbeProps): ReactElement {
  const { url, missing, failed } = useImageUrl(images, imageKey);
  const text = missing ? "missing" : failed ? "failed" : (url ?? "none");
  return <p data-testid="out">{text}</p>;
}

const out = (): string => screen.getByTestId("out").textContent;

let counter = 0;
const created: string[] = [];
const revoked: string[] = [];

beforeEach(() => {
  counter = 0;
  created.length = 0;
  revoked.length = 0;
  vi.stubGlobal("URL", {
    createObjectURL: () => {
      counter += 1;
      const url = `blob:test-${String(counter)}`;
      created.push(url);
      return url;
    },
    revokeObjectURL: (url: string) => {
      revoked.push(url);
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useImageUrl", () => {
  it("gives none without a key", () => {
    render(<Probe images={createMemoryImages()} imageKey={null} />);
    expect(out()).toBe("none");
  });

  it("gives an object URL for a stored blob and revokes it on unmount", async () => {
    const images = createMemoryImages();
    const key = await images.put(new Blob(["a"]));
    const view = render(<Probe images={images} imageKey={key} />);
    await waitFor(() => {
      expect(out()).toBe("blob:test-1");
    });
    view.unmount();
    expect(revoked).toEqual(["blob:test-1"]);
  });

  it("revokes the old URL when the key changes and never shows it for the new key", async () => {
    const images = createMemoryImages();
    const first = await images.put(new Blob(["a"]));
    const second = await images.put(new Blob(["b"]));
    const view = render(<Probe images={images} imageKey={first} />);
    await waitFor(() => {
      expect(out()).toBe("blob:test-1");
    });
    view.rerender(<Probe images={images} imageKey={second} />);
    expect(out()).not.toBe("blob:test-1");
    await waitFor(() => {
      expect(out()).toBe("blob:test-2");
    });
    expect(revoked).toEqual(["blob:test-1"]);
  });

  it("never hands out a revoked URL when the first key comes back", async () => {
    const images = createMemoryImages();
    const first = await images.put(new Blob(["a"]));
    const slow: ImageStore = {
      ...images,
      get: (key) =>
        key === "idb:slow"
          ? new Promise<undefined>(() => undefined)
          : images.get(key),
    };
    const view = render(<Probe images={slow} imageKey={first} />);
    await waitFor(() => {
      expect(out()).toBe("blob:test-1");
    });
    view.rerender(<Probe images={slow} imageKey="idb:slow" />);
    view.rerender(<Probe images={slow} imageKey={first} />);
    expect(revoked).toEqual(["blob:test-1"]);
    expect(out()).toBe("none");
    await waitFor(() => {
      expect(out()).toBe("blob:test-2");
    });
  });

  it("reports a blob that is gone", async () => {
    render(<Probe images={createMemoryImages()} imageKey="idb:gone" />);
    await waitFor(() => {
      expect(out()).toBe("missing");
    });
    expect(created).toEqual([]);
  });

  it("reports a store that cannot read as failed, not as missing", async () => {
    const broken: ImageStore = {
      put: () => Promise.reject(new Error("x")),
      get: () => Promise.reject(new Error("x")),
      remove: () => Promise.reject(new Error("x")),
      list: () => Promise.reject(new Error("x")),
    };
    render(<Probe images={broken} imageKey="idb:a" />);
    await waitFor(() => {
      expect(out()).toBe("failed");
    });
  });
});
