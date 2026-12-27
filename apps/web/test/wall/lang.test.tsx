import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LANG_STORAGE_KEY,
  chooseLang,
  currentLang,
  setLang,
  startLang,
  useLang,
} from "../../src/wall/lang.ts";

function Probe() {
  return <p data-testid="lang">{useLang()}</p>;
}

const browserLanguage = (language: string): void => {
  vi.spyOn(window.navigator, "language", "get").mockReturnValue(language);
};

const open = (search: string): void => {
  window.history.replaceState(null, "", `/wall.html${search}`);
};

beforeEach(() => {
  localStorage.clear();
  open("");
  document.title = "";
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setLang("de");
  localStorage.clear();
  open("");
});

describe("the page's language", () => {
  it("is German until startLang runs", () => {
    expect(currentLang()).toBe("de");
  });

  it("sets the value, <html lang> and the title, and tells a subscribed component", () => {
    render(<Probe />);
    expect(screen.getByTestId("lang").textContent).toBe("de");
    act(() => {
      setLang("en");
    });
    expect(currentLang()).toBe("en");
    expect(screen.getByTestId("lang").textContent).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Wall configurator");
    act(() => {
      setLang("de");
    });
    expect(document.documentElement.lang).toBe("de");
    expect(document.title).toBe("Wand-Konfigurator");
  });
});

describe("chooseLang", () => {
  it("stores the choice and applies it", () => {
    chooseLang("en");
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("en");
    expect(currentLang()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("rewrites a lang parameter in the address and leaves the rest", () => {
    open("?a=1&lang=de#top");
    chooseLang("en");
    expect(window.location.search).toBe("?a=1&lang=en");
    expect(window.location.hash).toBe("#top");
  });

  it("adds no parameter to an address that has none", () => {
    open("?a=1");
    chooseLang("en");
    expect(window.location.search).toBe("?a=1");
  });
});

describe("startLang", () => {
  it("takes the address parameter first, and stores it", () => {
    localStorage.setItem(LANG_STORAGE_KEY, "de");
    browserLanguage("de-CH");
    open("?lang=en");
    startLang();
    expect(currentLang()).toBe("en");
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("en");
  });

  it("takes the stored choice when the address names none", () => {
    localStorage.setItem(LANG_STORAGE_KEY, "en");
    browserLanguage("de-CH");
    startLang();
    expect(currentLang()).toBe("en");
  });

  it("ignores an unknown parameter and an unknown stored value", () => {
    localStorage.setItem(LANG_STORAGE_KEY, "fr");
    browserLanguage("en-GB");
    open("?lang=fr");
    startLang();
    expect(currentLang()).toBe("en");
  });

  it.each([
    ["de", "de"],
    ["de-CH", "de"],
    ["DE-at", "de"],
    ["en-GB", "en"],
    ["fr", "en"],
  ] as const)("reads the browser's language %s as %s", (language, expected) => {
    browserLanguage(language);
    startLang();
    expect(currentLang()).toBe(expected);
    expect(document.documentElement.lang).toBe(expected);
  });
});
