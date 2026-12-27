import { resolveZone, ZONE_NAMES } from "../zones.ts";
import type { Slot } from "../schemas/format.ts";
import type { RuleOf } from "../schemas/rules.ts";
import type { Zone } from "../vocab.ts";
import { addReason, isFree, lookKey, placeLook } from "./board.ts";
import { rulesOfType, warn, type Ctx } from "./context.ts";
import {
  conflictWarning,
  fallbackReason,
  fallbackWarning,
  lookReason,
} from "./reasons.ts";

export function mannequinSlots(ctx: Ctx, zone: Zone): readonly Slot[] {
  return (ctx.slotsByZone.get(zone) ?? []).filter(
    (slot) => slot.kind === "mannequin",
  );
}

/** Step 1: `lookOnMannequin` rules put a look on the first free mannequin of a zone. */
export function placeLooks(ctx: Ctx): void {
  const placedBy = new Map<string, RuleOf<"lookOnMannequin">>();
  for (const rule of rulesOfType(ctx.rules, "lookOnMannequin")) {
    const look = ctx.looks.find((l) => l.id === rule.lookId);
    if (!look) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `‘${rule.source.text}’ names the unknown look ${rule.lookId}.`,
      });
      continue;
    }
    // Compare the requested zones: a rule that would only fall back to the
    // earlier rule's zone still conflicts with it.
    const earlier = placedBy.get(look.id);
    if (earlier && earlier.zone !== rule.zone) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: conflictWarning(rule.source.text, earlier.source.text),
      });
      continue;
    }

    const resolved = resolveZone(
      rule.zone,
      (zone) => mannequinSlots(ctx, zone).length > 0,
    );
    if (!resolved) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `No mannequin in the ${ZONE_NAMES[rule.zone]} or its fallback zones, so ‘${rule.source.text}’ cannot dress ${look.name}.`,
      });
      continue;
    }
    if (resolved.fallback) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "zoneFallback",
        message: fallbackWarning(rule.zone, resolved.zone, rule.source.text),
      });
    }

    const reasons = [
      {
        ruleId: rule.id,
        text: lookReason(look.name, resolved.zone, rule.source.text),
      },
      ...(resolved.fallback
        ? [
            {
              ruleId: rule.id,
              text: fallbackReason(rule.zone, resolved.zone, rule.source.text),
            },
          ]
        : []),
    ];

    if (earlier) {
      // Same requested zone, so the look already sits where this rule wants it.
      for (const reason of reasons)
        addReason(ctx.board, lookKey(look.id), reason);
      continue;
    }

    const slot = mannequinSlots(ctx, resolved.zone).find((s) =>
      isFree(ctx.board, s),
    );
    if (!slot) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `No free mannequin in the ${ZONE_NAMES[resolved.zone]} for ‘${rule.source.text}’.`,
      });
      continue;
    }
    placeLook(ctx.board, look.id, slot);
    placedBy.set(look.id, rule);
    for (const reason of reasons)
      addReason(ctx.board, lookKey(look.id), reason);
  }
}
