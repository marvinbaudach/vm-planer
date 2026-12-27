import { z } from "zod";
import { RuleSetSchema } from "./rules.ts";

export const MAX_GUIDELINE_CHARS = 2000;

/** Body of `POST /api/rules`. */
export const RulesRequestSchema = z.object({
  /**
   * Rule spans are UTF-16 code-unit offsets, so `resolveDraft` must run
   * against exactly the string sent to the model.
   */
  guideline: z
    .string()
    .max(MAX_GUIDELINE_CHARS)
    .refine((text) => text.trim().length > 0, "Guideline must not be blank."),
  catalogVersion: z.string().min(1),
});

/** 200 response of `POST /api/rules`. Error bodies: `RulesErrorSchema`. */
export const RulesResponseSchema = z.object({
  ruleSet: RuleSetSchema,
  cached: z.boolean(),
  model: z.string(),
  promptVersion: z.string(),
});

export type RulesRequest = z.infer<typeof RulesRequestSchema>;
export type RulesResponse = z.infer<typeof RulesResponseSchema>;

export const RULES_ERROR_CODES = [
  "invalid_input", // 400
  "unauthorized", // 401
  "not_found", // 404
  "unknown_catalog_version", // 409
  "rate_limited", // 429
  "model_invalid_output", // 502: still invalid after the one retry
  "model_unavailable", // 502: upstream error or connection failure
  "model_timeout", // 504
  "internal", // 500
] as const;

export type RulesErrorCode = (typeof RULES_ERROR_CODES)[number];

/** HTTP status of each error code of `POST /api/rules`. */
export const RULES_ERROR_STATUS: Readonly<Record<RulesErrorCode, number>> = {
  invalid_input: 400,
  unauthorized: 401,
  not_found: 404,
  unknown_catalog_version: 409,
  rate_limited: 429,
  model_invalid_output: 502,
  model_unavailable: 502,
  model_timeout: 504,
  internal: 500,
};

/** Error body of `POST /api/rules`. */
export const RulesErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.enum(RULES_ERROR_CODES),
    message: z.string().min(1),
    retryAfterSeconds: z.number().int().positive().optional(),
  }),
});

export type RulesError = z.infer<typeof RulesErrorSchema>;

/** Name of the cookie that carries the access token. */
export const ACCESS_COOKIE_NAME = "vm_access";
