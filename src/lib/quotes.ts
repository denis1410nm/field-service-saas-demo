export type QuoteItem = {
  id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
  optional: boolean;
  selected: boolean;
  tier?: Tier | null;
};

export const TIERS = ["good", "better", "best"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_LABEL: Record<Tier, string> = { good: "Good", better: "Better", best: "Best" };

/** Packages that have at least one line, in price order. */
export function tiersIn(items: { tier?: Tier | null }[]) {
  return TIERS.filter((t) => items.some((i) => i.tier === t));
}

/**
 * Same maths as the database function respond_to_quote. Lines without a
 * package always count; without a chosen package the cheapest one is shown.
 */
export function quoteTotals(
  items: Pick<QuoteItem, "quantity" | "unit_price_cents" | "optional" | "selected" | "tier">[],
  taxBps: number,
  tier?: Tier | null,
) {
  const chosen = tier ?? tiersIn(items)[0];
  const subtotal = items
    .filter((i) => (!i.tier || i.tier === chosen) && (!i.optional || i.selected))
    .reduce((sum, i) => sum + i.quantity * i.unit_price_cents, 0);
  const tax = Math.round((subtotal * taxBps) / 10000);
  return { subtotal, tax, total: subtotal + tax };
}

export const QUOTE_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting approval",
  approved: "Approved",
  declined: "Declined",
  changes_requested: "Changes requested",
};

export const QUOTE_STATUS_STYLE: Record<string, string> = {
  draft: "bg-neutral-100 text-neutral-700",
  sent: "bg-blue-100 text-blue-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
  changes_requested: "bg-amber-100 text-amber-800",
};
