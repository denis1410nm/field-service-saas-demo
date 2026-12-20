import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { profit, revenueByMonth, workedMinutes, type StepRow } from "@/lib/reports";
import { Card, inputClass } from "@/components/ui";
import { saveLaborRate } from "./actions";

type JobRow = {
  id: string;
  assigned_to: string | null;
  status: string;
  services: { name: string } | null;
};

export default async function ReportsPage() {
  const { supabase, role } = await getSession();
  // Costs and margins are for the owner.
  if (role !== "owner") redirect("/dashboard");

  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 5, 1);
  since.setUTCHours(0, 0, 0, 0);
  const from = since.toISOString();

  const [payments, invoices, jobs, steps, parts, people, rates, quotes] = await Promise.all([
    supabase.from("payments").select("invoice_id, amount_cents, created_at").gte("created_at", from),
    supabase.from("invoices").select("id, job_id, status, total_cents, due_date"),
    supabase.from("jobs").select("id, assigned_to, status, services(name)").gte("created_at", from),
    supabase.from("job_steps").select("job_id, kind, at").in("kind", ["started", "finished"]).gte("at", from),
    supabase.from("job_parts").select("job_id, quantity, cost_cents"),
    supabase.from("profiles").select("id, full_name, role"),
    supabase.from("labor_rates").select("profile_id, hourly_cost_cents"),
    supabase.from("quotes").select("status").neq("status", "draft"),
  ]);

  const paid = payments.data ?? [];
  const months = revenueByMonth(paid, 6);
  const max = Math.max(...months.map((m) => m.cents), 1);
  const collected = months.reduce((s, m) => s + m.cents, 0);

  const paidByInvoice = new Map<string, number>();
  const { data: allPayments } = await supabase.from("payments").select("invoice_id, amount_cents");
  for (const p of allPayments ?? []) {
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + p.amount_cents);
  }
  const today = new Date().toISOString().slice(0, 10);
  let outstanding = 0;
  let overdue = 0;
  for (const i of invoices.data ?? []) {
    if (i.status !== "sent") continue;
    const due = i.total_cents - (paidByInvoice.get(i.id) ?? 0);
    outstanding += due;
    if (i.due_date && i.due_date < today) overdue += due;
  }

  const sent = quotes.data ?? [];
  const winRate = sent.length
    ? Math.round((sent.filter((q) => q.status === "approved").length / sent.length) * 100)
    : 0;

  const jobRows = (jobs.data ?? []) as unknown as JobRow[];
  const revenueByJob = new Map<string, number>();
  for (const i of invoices.data ?? []) {
    if (i.job_id && i.status !== "void" && i.status !== "draft") revenueByJob.set(i.job_id, i.total_cents);
  }
  const minutes = workedMinutes((steps.data ?? []) as StepRow[]);
  const partsCost = new Map<string, number>();
  for (const p of parts.data ?? []) {
    partsCost.set(p.job_id, (partsCost.get(p.job_id) ?? 0) + p.quantity * p.cost_cents);
  }
  const rate = new Map((rates.data ?? []).map((r) => [r.profile_id, r.hourly_cost_cents]));

  const workers = (people.data ?? [])
    .map((person) => {
      const mine = jobRows.filter((j) => j.assigned_to === person.id && j.status === "completed");
      const totals = {
        revenueCents: mine.reduce((s, j) => s + (revenueByJob.get(j.id) ?? 0), 0),
        minutes: mine.reduce((s, j) => s + (minutes.get(j.id) ?? 0), 0),
        hourlyCostCents: rate.get(person.id) ?? 0,
        partsCostCents: mine.reduce((s, j) => s + (partsCost.get(j.id) ?? 0), 0),
      };
      return { ...person, jobs: mine.length, ...totals, ...profit(totals) };
    })
    .filter((w) => w.jobs > 0 || w.role === "technician");

  const byService = new Map<string, { jobs: number; cents: number }>();
  for (const j of jobRows) {
    if (j.status !== "completed") continue;
    const name = j.services?.name ?? "Other";
    const row = byService.get(name) ?? { jobs: 0, cents: 0 };
    row.jobs += 1;
    row.cents += revenueByJob.get(j.id) ?? 0;
    byService.set(name, row);
  }
  const services = [...byService].sort((a, b) => b[1].cents - a[1].cents);
  const topService = Math.max(...services.map(([, v]) => v.cents), 1);

  const tiles = [
    { label: "Collected, 6 months", value: formatMoney(collected) },
    { label: "Waiting for payment", value: formatMoney(outstanding) },
    { label: "Overdue", value: formatMoney(overdue) },
    { label: "Quotes approved", value: `${winRate}%` },
  ];
  const monthName = (m: string) =>
    new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));

  return (
    <>
      <h1 className="text-2xl font-semibold">Reports</h1>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label}>
            <p className="text-xs text-neutral-500">{t.label}</p>
            <p className="text-xl font-semibold tabular-nums">{t.value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="mb-4 font-medium">Money received per month</h2>
        <ol className="flex h-52 items-end gap-2 sm:gap-4">
          {months.map((m) => (
            <li key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] tabular-nums text-neutral-600">
                {m.cents ? `$${Math.round(m.cents / 100).toLocaleString("en-US")}` : ""}
              </span>
              <span
                className="w-full rounded-t-md bg-brand"
                style={{ height: `${Math.max((m.cents / max) * 80, m.cents ? 2 : 0)}%` }}
                aria-hidden
              />
              <span className="text-xs text-neutral-500">{monthName(m.month)}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-medium">Revenue by service</h2>
          {services.length === 0 && <p className="text-sm text-neutral-600">No completed jobs yet.</p>}
          <ul className="flex flex-col gap-3 text-sm">
            {services.map(([name, v]) => (
              <li key={name}>
                <div className="flex justify-between gap-3">
                  <span>
                    {name} <span className="text-neutral-500">· {v.jobs} jobs</span>
                  </span>
                  <span className="tabular-nums">{formatMoney(v.cents)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-neutral-100">
                  <div className="h-2 rounded-full bg-brand" style={{ width: `${(v.cents / topService) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 font-medium">Team and job profit</h2>
          <ul className="divide-y divide-neutral-200 text-sm">
            {workers.map((w) => (
              <li key={w.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{w.full_name ?? "Unnamed"}</span>
                  <form action={saveLaborRate} className="flex items-center gap-2 text-xs text-neutral-500">
                    <input type="hidden" name="profileId" value={w.id} />
                    <label className="flex items-center gap-1">
                      Cost/hour $
                      <input
                        key={w.hourlyCostCents}
                        name="rate"
                        type="number"
                        min="0"
                        step="0.5"
                        defaultValue={w.hourlyCostCents / 100}
                        className={`${inputClass} w-20 py-1`}
                      />
                    </label>
                    <button className="underline">Save</button>
                  </form>
                </div>
                <p className="mt-1 text-neutral-600">
                  {w.jobs} jobs · {(w.minutes / 60).toFixed(1)} h on site · revenue {formatMoney(w.revenueCents)}
                </p>
                <p className="text-neutral-600">
                  Labor {formatMoney(w.laborCents)} · parts {formatMoney(w.partsCostCents)} ·{" "}
                  <span className="font-medium text-neutral-900">
                    profit {formatMoney(w.profitCents)} ({w.margin}%)
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
