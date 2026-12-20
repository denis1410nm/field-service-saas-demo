export function everyLabel(count: number, unit: string) {
  return count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`;
}

/** What a plan brings in per year, for the summary tile. */
export function yearlyValueCents(priceCents: number, count: number, unit: string) {
  const visits = unit === "week" ? 52 / count : 12 / count;
  return Math.round(priceCents * visits);
}
