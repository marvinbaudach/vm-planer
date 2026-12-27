import { z } from "zod";
import type { Catalog } from "./schemas/catalog.ts";
import { RuleSetSchema, type RuleSet } from "./schemas/rules.ts";
import { RESERVED_RULE_IDS } from "./vocab.ts";

export type Issue = { path: string; message: string };

export type ValidationContext = {
  catalog: Catalog;
  guideline: string;
};

const formatPath = (path: readonly PropertyKey[]): string =>
  path.map((part) => String(part)).join(".");

export function zodIssues(error: z.ZodError): Issue[] {
  return error.issues.map((issue) => ({
    path: formatPath(issue.path),
    message: issue.message,
  }));
}

function checkSpan(
  rule: RuleSet["rules"][number],
  index: number,
  guideline: string,
): Issue[] {
  const { text, start, end } = rule.source;
  const path = `rules.${String(index)}.source`;
  if (!(start >= 0 && start < end && end <= guideline.length)) {
    return [
      {
        path,
        message: `Span ${String(start)}..${String(end)} is outside the guideline (length ${String(guideline.length)}).`,
      },
    ];
  }
  if (guideline.slice(start, end) !== text) {
    return [
      {
        path,
        message: `The guideline text at ${String(start)}..${String(end)} is not "${text}".`,
      },
    ];
  }
  return [];
}

function checkReferences(
  rule: RuleSet["rules"][number],
  index: number,
  catalog: Catalog,
): Issue[] {
  const productIds = new Set(catalog.products.map((p) => p.id));
  const lookIds = new Set(catalog.looks.map((l) => l.id));
  const at = (field: string): string => `rules.${String(index)}.${field}`;
  switch (rule.type) {
    case "heroAtEyeLevel":
    case "zonePlacement":
      return (rule.selector.productIds ?? [])
        .filter((id) => !productIds.has(id))
        .map((id) => ({
          path: at("selector.productIds"),
          message: `Unknown product id "${id}".`,
        }));
    case "lookOnMannequin":
      return lookIds.has(rule.lookId)
        ? []
        : [
            {
              path: at("lookId"),
              message: `Unknown look id "${rule.lookId}".`,
            },
          ];
    case "groupByCategory":
      return new Set(rule.order).size === rule.order.length
        ? []
        : [{ path: at("order"), message: "Category order has duplicates." }];
    case "colorGradient":
    case "maxPerFixture":
      return [];
  }
}

function checkIds(rules: RuleSet["rules"]): Issue[] {
  const seen = new Set<string>();
  const issues: Issue[] = [];
  rules.forEach((rule, index) => {
    const path = `rules.${String(index)}.id`;
    if ((RESERVED_RULE_IDS as readonly string[]).includes(rule.id)) {
      issues.push({ path, message: `Rule id "${rule.id}" is reserved.` });
    }
    if (seen.has(rule.id)) {
      issues.push({ path, message: `Duplicate rule id "${rule.id}".` });
    }
    seen.add(rule.id);
  });
  return issues;
}

/**
 * Checks a rule set against the schema and the semantics the schema cannot
 * express: unique, unreserved ids; existing product and look ids; spans that
 * quote the guideline exactly. `ruleSet` is `unknown` because it comes from a
 * model or a file.
 */
export function validateRuleSet(
  ruleSet: unknown,
  { catalog, guideline }: ValidationContext,
): Issue[] {
  const parsed = RuleSetSchema.safeParse(ruleSet);
  if (!parsed.success) return zodIssues(parsed.error);
  const { rules, unsupported } = parsed.data;
  return [
    ...checkIds(rules),
    ...rules.flatMap((rule, index) => [
      ...checkReferences(rule, index, catalog),
      ...checkSpan(rule, index, guideline),
    ]),
    ...unsupported.flatMap((entry, index) =>
      guideline.includes(entry.text)
        ? []
        : [
            {
              path: `unsupported.${String(index)}.text`,
              message: `"${entry.text}" does not occur in the guideline.`,
            },
          ],
    ),
  ];
}
