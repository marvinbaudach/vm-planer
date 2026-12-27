import { z } from "zod";

export const MAX_FINDINGS = 8;
export const MAX_FINDING_TEXT_CHARS = 140;
export const MAX_FINDING_FIX_CHARS = 160;
/** A corrected render takes this many of a check's `fix` sentences. */
export const MAX_CORRECTIONS = 4;
export const MAX_CORRECTION_CHARS = MAX_FINDING_FIX_CHARS;

export const RenderFindingKindSchema = z.enum([
  "missing_piece",
  "extra_piece",
  "wrong_piece",
  "misplaced_piece",
  "missing_fixture",
  "extra_fixture",
  "changed_fixture",
  "artifact",
]);
export type RenderFindingKind = z.infer<typeof RenderFindingKindSchema>;

export const RenderSeveritySchema = z.enum(["major", "minor"]);

/** One deviation of the render from the plan: `text` is for the page, in the page's language when the check was asked for (German or English), `fix` for the image model. */
export const RenderFindingSchema = z.object({
  kind: RenderFindingKindSchema,
  severity: RenderSeveritySchema,
  text: z.string().min(1).max(MAX_FINDING_TEXT_CHARS),
  fix: z.string().min(1).max(MAX_FINDING_FIX_CHARS),
});
export type RenderFinding = z.infer<typeof RenderFindingSchema>;

/** The answer of `POST /api/wall/render/check`, the major findings first. */
export const RenderCheckSchema = z.object({
  verdict: z.enum(["ok", "major", "minor"]),
  findings: z.array(RenderFindingSchema).max(MAX_FINDINGS),
});
export type RenderCheck = z.infer<typeof RenderCheckSchema>;

/** The `fix` sentences of a check, major findings first and the order otherwise kept, at most `MAX_CORRECTIONS`. */
export function correctionsOf(check: RenderCheck | undefined): string[] {
  const findings = check?.findings ?? [];
  return [
    ...findings.filter(({ severity }) => severity === "major"),
    ...findings.filter(({ severity }) => severity !== "major"),
  ]
    .slice(0, MAX_CORRECTIONS)
    .map(({ fix }) => fix);
}
