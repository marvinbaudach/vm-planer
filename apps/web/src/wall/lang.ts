import { LangSchema, type Lang } from "@vm-planner/wall";
import { useSyncExternalStore } from "react";
import { DOCUMENT_TITLE } from "./text.ts";

/** The key of `localStorage` that keeps the user's choice. */
export const LANG_STORAGE_KEY = "wall-lang";
/** The address parameter that names the language: `?lang=en`. */
export const LANG_PARAM = "lang";

let current: Lang = "de";
const listeners = new Set<() => void>();

/** The page's language now; "de" until `startLang` runs. */
export const currentLang = (): Lang => current;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The page's language, subscribed: a component that reads it renders again when it changes. */
export const useLang = (): Lang =>
  useSyncExternalStore(subscribe, currentLang, currentLang);

/** Applies a language: the value, `<html lang>` and the document title; then tells the subscribers. */
export function setLang(lang: Lang): void {
  document.documentElement.lang = lang;
  document.title = DOCUMENT_TITLE[lang];
  if (lang === current) {
    return;
  }
  current = lang;
  for (const listener of [...listeners]) {
    listener();
  }
}

function store(lang: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Storage that cannot be written only forgets the choice.
  }
}

/**
 * The switch: applies the language, keeps the choice and, when the address has a `lang`
 * parameter, rewrites it. No reload: a running job would be lost with it.
 */
export function chooseLang(lang: Lang): void {
  setLang(lang);
  store(lang);
  const url = new URL(window.location.href);
  if (url.searchParams.has(LANG_PARAM)) {
    url.searchParams.set(LANG_PARAM, lang);
    window.history.replaceState(window.history.state, "", url);
  }
}

function storedLang(): Lang | undefined {
  try {
    const parsed = LangSchema.safeParse(localStorage.getItem(LANG_STORAGE_KEY));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The language the page starts in: the address parameter (which is stored), else the stored
 * choice, else the browser's language (German for `de…`, English for anything else). Only
 * `main.tsx` calls it, so every test starts German.
 */
export function startLang(): void {
  const param = LangSchema.safeParse(
    new URLSearchParams(window.location.search).get(LANG_PARAM),
  );
  if (param.success) {
    setLang(param.data);
    store(param.data);
    return;
  }
  setLang(
    storedLang() ??
      (navigator.language.toLowerCase().startsWith("de") ? "de" : "en"),
  );
}
