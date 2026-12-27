import { z } from "zod";
import { CategorySchema, TagSchema, ZoneSchema } from "../vocab.ts";

/** AND across fields, OR within a field. An empty selector selects everything. */
export const SelectorSchema = z.strictObject({
  productIds: z.array(z.string()).optional(),
  categories: z.array(CategorySchema).optional(),
  tags: z.array(TagSchema).optional(),
});

/** An empty or omitted zone list means the whole store. */
export const ScopeSchema = z.strictObject({
  zones: z.array(ZoneSchema).optional(),
});

export const SourceSchema = z.strictObject({
  text: z.string().min(1),
  start: z.number().int().min(0),
  end: z.number().int().min(1),
});

/** What an LLM returns: an exact quote, no offsets. Core resolves the span. */
export const DraftSourceSchema = z.strictObject({ text: z.string().min(1) });

export const DIRECTIONS = ["lightToDark", "darkToLight"] as const;

const colorGradientBody = z.strictObject({
  type: z.literal("colorGradient"),
  scope: ScopeSchema,
  direction: z.enum(DIRECTIONS),
});
const groupByCategoryBody = z.strictObject({
  type: z.literal("groupByCategory"),
  scope: ScopeSchema,
  order: z.array(CategorySchema).min(1),
});
const heroAtEyeLevelBody = z.strictObject({
  type: z.literal("heroAtEyeLevel"),
  selector: SelectorSchema,
});
const zonePlacementBody = z.strictObject({
  type: z.literal("zonePlacement"),
  selector: SelectorSchema,
  zone: ZoneSchema,
});
const lookOnMannequinBody = z.strictObject({
  type: z.literal("lookOnMannequin"),
  lookId: z.string().min(1),
  zone: ZoneSchema,
});
const maxPerFixtureBody = z.strictObject({
  type: z.literal("maxPerFixture"),
  scope: ScopeSchema,
  max: z.number().int().min(1),
});

const identity = { id: z.string().min(1), source: SourceSchema };
const draftIdentity = { source: DraftSourceSchema };

export const RuleSchema = z.discriminatedUnion("type", [
  colorGradientBody.extend(identity),
  groupByCategoryBody.extend(identity),
  heroAtEyeLevelBody.extend(identity),
  zonePlacementBody.extend(identity),
  lookOnMannequinBody.extend(identity),
  maxPerFixtureBody.extend(identity),
]);

export const RuleDraftSchema = z.discriminatedUnion("type", [
  colorGradientBody.extend(draftIdentity),
  groupByCategoryBody.extend(draftIdentity),
  heroAtEyeLevelBody.extend(draftIdentity),
  zonePlacementBody.extend(draftIdentity),
  lookOnMannequinBody.extend(draftIdentity),
  maxPerFixtureBody.extend(draftIdentity),
]);

export const UnsupportedSchema = z.strictObject({
  text: z.string().min(1),
  reason: z.string().min(1),
});

export const RuleSetSchema = z.strictObject({
  rules: z.array(RuleSchema),
  unsupported: z.array(UnsupportedSchema),
});

export const RuleSetDraftSchema = z.strictObject({
  rules: z.array(RuleDraftSchema),
  unsupported: z.array(UnsupportedSchema),
});

export type Selector = z.infer<typeof SelectorSchema>;
export type Scope = z.infer<typeof ScopeSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type Rule = z.infer<typeof RuleSchema>;
export type RuleType = Rule["type"];
export type RuleOf<T extends RuleType> = Extract<Rule, { type: T }>;
export type RuleDraft = z.infer<typeof RuleDraftSchema>;
export type Unsupported = z.infer<typeof UnsupportedSchema>;
export type RuleSet = z.infer<typeof RuleSetSchema>;
export type RuleSetDraft = z.infer<typeof RuleSetDraftSchema>;
