import { z } from "zod";
import type { Fixture } from "./schemas.ts";

/**
 * What stands in front of the wall in a render, for the promo video's prompt: whether the image
 * shows a mannequin and whether it shows a table (the detection files benches and stools under
 * `table`). The body part of `POST /api/wall/video`.
 */
export const ForegroundSchema = z.object({
  mannequin: z.boolean(),
  table: z.boolean(),
});
export type Foreground = z.infer<typeof ForegroundSchema>;

/** The foreground of an arrangement: which of the two kinds its fixtures contain. */
export function foregroundOf(fixtures: readonly Fixture[]): Foreground {
  return {
    mannequin: fixtures.some(({ type }) => type === "mannequin"),
    table: fixtures.some(({ type }) => type === "table"),
  };
}
