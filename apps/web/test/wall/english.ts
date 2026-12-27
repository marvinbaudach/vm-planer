import { afterEach, beforeEach } from "vitest";
import { setLang } from "../../src/wall/lang.ts";

/** Switches the page to English before each test of the file or block and back to German after it. */
export function inEnglish(): void {
  beforeEach(() => {
    setLang("en");
  });
  afterEach(() => {
    setLang("de");
  });
}
