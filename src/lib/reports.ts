/** Pure calculations behind the reports page. */

export type PaymentRow = { amount_cents: number; created_at: string };

/** Money received per calendar month, oldest first, including empty months. */
export function revenueByMonth(payments: PaymentRow[], months: number, now = new Date()) {
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    keys.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  }
  const sums = new Map(keys.map((k) => [k, 0]));
  for (const p of payments) {
    const key = p.created_at.slice(0, 7);
    if (sums.has(key)) sums.set(key, sums.get(key)! + p.amount_cents);
  }
  return keys.map((month) => ({ month, cents: sums.get(month)! }));
}

export type StepRow = { job_id: string; kind: string; at: string };

/** Minutes between "started" and "finished" for each job that has both. */
export function workedMinutes(steps: StepRow[]) {
  const start = new Map<string, number>();
  const end = new Map<string, number>();
  for (const s of steps) {
    if (s.kind === "started") start.set(s.job_id, Date.parse(s.at));
    if (s.kind === "finished") end.set(s.job_id, Date.parse(s.at));
  }
  const out = new Map<string, number>();
  for (const [job, from] of start) {
    const to = end.get(job);
    if (to !== undefined && to > from) out.set(job, Math.round((to - from) / 60000));
  }
  return out;
}

export type ProfitInput = {
  revenueCents: number;
  minutes: number;
  hourlyCostCents: number;
  partsCostCents: number;
};

export function profit({ revenueCents, minutes, hourlyCostCents, partsCostCents }: ProfitInput) {
  const labor = Math.round((minutes / 60) * hourlyCostCents);
  const value = revenueCents - labor - partsCostCents;
  return {
    laborCents: labor,
    profitCents: value,
    margin: revenueCents > 0 ? Math.round((value / revenueCents) * 100) : 0,
  };
}
