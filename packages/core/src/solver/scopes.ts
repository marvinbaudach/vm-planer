import { resolveZone, ZONE_NAMES } from "../zones.ts";
import type { RuleOf } from "../schemas/rules.ts";
import { ZONES, type Zone } from "../vocab.ts";
import { rulesOfType, warn, type BaseCtx, type Ctx } from "./context.ts";
import { conflictWarning, fallbackWarning } from "./reasons.ts";

type ScopedRule =
  RuleOf<"colorGradient"> | RuleOf<"groupByCategory"> | RuleOf<"maxPerFixture">;

/** Zones a scoped rule applies to: the requested ones, with fallback applied. */
function resolveScopeZones(ctx: BaseCtx, rule: ScopedRule): Zone[] {
  const requested = rule.scope.zones ?? [];
  if (requested.length === 0) return [...ZONES];
  const resolvedZones = new Set<Zone>();
  for (const zone of requested) {
    const resolved = resolveZone(zone, (z) => ctx.slotsByZone.has(z));
    if (!resolved) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `No ${ZONE_NAMES[zone]} in this format and no fallback zone has fixtures, so ‘${rule.source.text}’ cannot apply there.`,
      });
      continue;
    }
    if (resolved.fallback) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "zoneFallback",
        message: fallbackWarning(zone, resolved.zone, rule.source.text),
      });
    }
    resolvedZones.add(resolved.zone);
  }
  if (resolvedZones.size === 0) {
    warn(ctx, {
      ruleId: rule.id,
      kind: "unsatisfiable",
      message: `‘${rule.source.text}’ is unsatisfiable: none of its zones exist in this format.`,
    });
  }
  return ZONES.filter((zone) => resolvedZones.has(zone));
}

/**
 * Resolves the scope of every rule of one scoped type, reports fallbacks and
 * same-type conflicts, and returns the earliest rule covering each zone. A
 * rule conflicts when the rule winning in one of its zones has another value;
 * it then only applies where no earlier rule reaches.
 *
 * That partial application is intentional, not a leak: a scoped rule has no
 * "all or nothing" meaning. "Sort light to dark" over the whole store keeps
 * its effect in a zone the earlier, narrower sentence does not mention, and
 * the warning tells the user where the earlier sentence took precedence.
 */
function analyse<R extends ScopedRule>(
  ctx: BaseCtx,
  rules: readonly R[],
  valueOf: (rule: R) => string,
): Map<Zone, R> {
  const resolved = rules.map((rule) => ({
    rule,
    zones: resolveScopeZones(ctx, rule),
  }));
  const applicable = new Map<Zone, R>();
  for (const { rule, zones } of resolved) {
    // The rule that currently wins in a zone this rule covers decides.
    const winner = zones
      .map((zone) => applicable.get(zone))
      .find((other) => other && valueOf(other) !== valueOf(rule));
    if (winner) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: conflictWarning(rule.source.text, winner.source.text),
      });
    }
    for (const zone of zones) {
      if (!applicable.has(zone)) applicable.set(zone, rule);
    }
  }
  return applicable;
}

/** Adds the scope lookups to the base context. Emits scope warnings. */
export function withScopes(ctx: BaseCtx): Ctx {
  const gradients = analyse(
    ctx,
    rulesOfType(ctx.rules, "colorGradient"),
    (rule) => rule.direction,
  );
  const groupings = analyse(
    ctx,
    rulesOfType(ctx.rules, "groupByCategory"),
    (rule) => rule.order.join(","),
  );
  const caps = analyse(ctx, rulesOfType(ctx.rules, "maxPerFixture"), (rule) =>
    String(rule.max),
  );
  return { ...ctx, caps, gradients, groupings };
}
