import { catalog, EXAMPLES, MAX_GUIDELINE_CHARS } from "@vm-planner/core";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { appliedRules } from "../../src/state/app-state.ts";
import { CollectionGrid } from "../../src/ui/CollectionGrid.tsx";
import { FormatSwitcher } from "../../src/ui/FormatSwitcher.tsx";
import { GuidelineEditor } from "../../src/ui/GuidelineEditor.tsx";
import {
  API_RULE_SET,
  errorResponse,
  fetchAnswering,
  hangingFetch,
  json,
  sentBody,
  successResponse,
} from "../helpers/fake-fetch.ts";
import { renderWithState } from "../helpers/render.tsx";

// Vitest runs with globals off, so Testing Library does not register its own cleanup.
afterEach(cleanup);

const editor = (): HTMLTextAreaElement =>
  screen.getByRole("textbox", { name: "Presentation guideline" });
const applyButton = (): HTMLButtonElement =>
  screen.getByRole("button", { name: /Apply guideline|Applying/ });
const type = (text: string): void => {
  fireEvent.change(editor(), { target: { value: text } });
};

describe("FormatSwitcher", () => {
  it("lists the formats in spec order and switches without any request", () => {
    const view = renderWithState(<FormatSwitcher />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Flagship", "Shop-in-Shop", "Store"]);
    expect(screen.getByRole("button", { name: "Flagship" }).ariaPressed).toBe(
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Shop-in-Shop" }));
    expect(view.state().formatId).toBe("shop-in-shop");
    expect(
      screen.getByRole("button", { name: "Shop-in-Shop" }).ariaPressed,
    ).toBe("true");
  });
});

describe("CollectionGrid", () => {
  it("selects a product on click", () => {
    const view = renderWithState(<CollectionGrid />);
    const product = catalog.products[1];
    if (!product) throw new Error("no product");
    fireEvent.click(screen.getByRole("button", { name: product.name }));
    expect(view.state().selection).toEqual({
      kind: "product",
      productId: product.id,
    });
    expect(screen.getByRole("button", { name: product.name }).ariaPressed).toBe(
      "true",
    );
  });

  it("falls back to a colour swatch with the category name when the image fails", () => {
    renderWithState(<CollectionGrid />);
    const product = catalog.products[0];
    if (!product) throw new Error("no product");
    const button = screen.getByRole("button", { name: product.name });
    const image = button.querySelector("img");
    if (!image) throw new Error("expected an image");
    fireEvent.error(image);

    expect(button.querySelector("img")).toBeNull();
    expect(button.textContent).toContain("outerwear");
  });
});

describe("GuidelineEditor", () => {
  it("applies an example button immediately, without a request", () => {
    const fetchImpl = fetchAnswering(successResponse);
    const view = renderWithState(<GuidelineEditor fetchImpl={fetchImpl} />);
    const second = EXAMPLES[1];
    if (!second) throw new Error("no example");

    fireEvent.click(screen.getByRole("button", { name: second.title }));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(editor().value).toBe(second.guideline);
    expect(appliedRules(view.state())).toEqual({
      guideline: second.guideline,
      ruleSet: second.ruleSet,
    });
  });

  it("re-applies the bundle for unchanged text and calls the api for changed text", async () => {
    const fetchImpl = fetchAnswering(successResponse);
    const view = renderWithState(<GuidelineEditor fetchImpl={fetchImpl} />);

    fireEvent.click(applyButton());
    expect(fetchImpl).not.toHaveBeenCalled();

    const changed = `${editor().value} `;
    type(changed);
    fireEvent.click(applyButton());
    expect(applyButton().textContent).toBe("Applying…");
    expect(applyButton().disabled).toBe(true);

    await waitFor(() => {
      expect(view.state().status.kind).toBe("idle");
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sentBody(fetchImpl)).toMatchObject({ guideline: changed });
    expect(appliedRules(view.state())).toEqual({
      guideline: changed,
      ruleSet: API_RULE_SET,
    });
  });

  it("disables Apply for blank text and while a request is running", () => {
    const fetchImpl = hangingFetch();
    renderWithState(<GuidelineEditor fetchImpl={fetchImpl} />);
    type("  \n ");
    expect(applyButton().disabled).toBe(true);

    type("Something new.");
    expect(applyButton().disabled).toBe(false);
    fireEvent.click(applyButton());
    expect(applyButton().disabled).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("limits the text to the maximum and shows a counter", () => {
    renderWithState(<GuidelineEditor />);
    expect(editor().maxLength).toBe(MAX_GUIDELINE_CHARS);
    type("abc");
    expect(screen.getByText(`3 / ${String(MAX_GUIDELINE_CHARS)}`)).toBeTruthy();
  });

  const cases: readonly {
    name: string;
    response: () => Response | Promise<Response>;
    copy: string;
  }[] = [
    {
      name: "401",
      response: () => errorResponse("unauthorized", 401),
      copy: "Custom guidelines need access through your demo link. The examples work without it.",
    },
    {
      name: "409",
      response: () => errorResponse("unknown_catalog_version", 409),
      copy: "The collection has changed. Reload the page.",
    },
    {
      name: "429",
      response: () => errorResponse("rate_limited", 429, 600),
      copy: "Too many requests. Try again in 10 minutes. The examples keep working.",
    },
    {
      name: "502",
      response: () => errorResponse("model_unavailable", 502),
      copy: "The rule agent is unavailable right now. The examples keep working.",
    },
    {
      name: "unparsable body",
      response: () => json("not an error body", 500),
      copy: "The rule agent is unavailable right now. The examples keep working.",
    },
    {
      name: "network failure",
      response: () => Promise.reject(new TypeError("offline")),
      copy: "The rule agent is unavailable right now. The examples keep working.",
    },
    {
      name: "400",
      response: () => errorResponse("invalid_input", 400),
      copy: "This guideline can't be processed.",
    },
  ];

  it.each(cases)(
    "shows the copy for $name and keeps the arrangement",
    async ({ response, copy }) => {
      const fetchImpl = fetchAnswering(response as () => Response);
      const view = renderWithState(<GuidelineEditor fetchImpl={fetchImpl} />);
      const before = appliedRules(view.state());
      type("Something new.");
      fireEvent.click(applyButton());

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(copy);
      expect(appliedRules(view.state())).toEqual(before);

      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});
