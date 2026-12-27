import { z } from "zod";

export const ReasonSchema = z.object({
  /** A rule id, or `default-fill` (and `manual`, reserved for the UI). */
  ruleId: z.string(),
  text: z.string(),
});

export const PlacementSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("product"),
    productId: z.string(),
    slotId: z.string(),
    reasons: z.array(ReasonSchema),
  }),
  z.object({
    kind: z.literal("look"),
    lookId: z.string(),
    slotId: z.string(),
    reasons: z.array(ReasonSchema),
  }),
]);

export const WarningSchema = z.object({
  ruleId: z.string().optional(),
  kind: z.enum(["unsatisfiable", "zoneFallback", "capacity"]),
  message: z.string(),
});

export const SolveResultSchema = z.object({
  placements: z.array(PlacementSchema),
  warnings: z.array(WarningSchema),
});

export type Reason = z.infer<typeof ReasonSchema>;
export type Placement = z.infer<typeof PlacementSchema>;
export type Warning = z.infer<typeof WarningSchema>;
export type SolveResult = z.infer<typeof SolveResultSchema>;
