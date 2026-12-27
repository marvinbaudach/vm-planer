import type { z } from "zod";

/** Fetches a JSON file relative to the site root and validates it. Throws with a readable message. */
export async function fetchJson<T extends z.ZodType>(
  url: string,
  schema: T,
): Promise<z.infer<T>> {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`${url}: ${response.status} ${response.statusText}`);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success)
    throw new Error(
      `${url}: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
    );
  return parsed.data;
}

/** True when the URL answers with a non-HTML 2xx, which rules out the dev server's fallback page. */
export async function fileExists(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "HEAD" });
    return (
      response.ok &&
      !(response.headers.get("content-type") ?? "").includes("text/html")
    );
  } catch {
    return false;
  }
}

/** Resolves a path relative to the public root, honouring Vite's base. */
export function publicUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}
