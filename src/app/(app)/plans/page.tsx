import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { everyLabel, yearlyValueCents } from "@/lib/plans";
import { Avatar } from "@/components/avatar";
import { Card, primaryButton } from "@/components/ui";
import { generateVisits, setPlanActive } from "./actions";
import { NewPlanForm } from "./new-plan-form";

type Plan = {
  id: string;
  name: string;
  every_count: number;
  every_unit: string;
  price_cents: number;
  next_date: string;
  active: boolean;
  customer_id: string;
  customers: { name: string } | null;
  locations: { address: string } | null;
};

export default async function PlansPage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const [plansRes, locationsRes, servicesRes, peopleRes] = await Promise.all([
    supabase
      .from("maintenance_plans")
      .select(
        "id, name, every_count, every_unit, price_cents, next_date, active, customer_id, customers(name), locations(address)",
      )
      .order("next_date"),
    supabase.from("locations").select("id, address, customers(name)"),
    supabase.from("services").select("id, name").eq("active", true),
    supabase.from("profiles").select("id, full_name"),
  ]);
  const plans = (plansRes.data ?? []) as unknown as Plan[];
  const yearly = plans
    .filter((p) => p.active)
    .reduce((s, p) => s + yearlyValueCents(p.price_cents, p.every_count, p.every_unit), 0);
  const date = (d: string) =>
    new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(`${d}T12:00:00`));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Maintenance plans</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            {plans.filter((p) => p.active).length} active · {formatMoney(yearly)} a year
          </p>
        </div>
        <form action={generateVisits}>
          <button className={primaryButton}>Schedule visits for next 30 days</button>
        </form>
      </div>

      <Card>
        {plans.length === 0 ? (
          <p className="text-sm text-neutral-600">No plans yet. A plan books repeat visits for you.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar id={p.customer_id} name={p.customers?.name} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-neutral-500">
                    {p.customers?.name} · {p.locations?.address}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {everyLabel(p.every_count, p.every_unit)} · {formatMoney(p.price_cents)} · next {date(p.next_date)}
                  </p>
                </div>
                <form action={setPlanActive}>
                  <input type="hidden" name="planId" value={p.id} />
                  <input type="hidden" name="active" value={p.active ? "false" : "true"} />
                  <button className="rounded-lg border border-neutral-300 px-3 py-2 text-sm">
                    {p.active ? "Pause" : "Resume"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">New plan</h2>
        <NewPlanForm
          locations={(locationsRes.data ?? []).map((l) => {
            const c = l.customers as unknown as { name: string } | null;
            return { id: l.id as string, label: `${c?.name ?? "?"} - ${l.address}` };
          })}
          services={(servicesRes.data ?? []).map((s) => ({ id: s.id as string, label: s.name as string }))}
          people={(peopleRes.data ?? []).map((p) => ({ id: p.id as string, label: (p.full_name as string) ?? "Unnamed" }))}
        />
      </Card>
    </>
  );
}
