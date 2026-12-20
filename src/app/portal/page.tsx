import Link from "next/link";
import { Time } from "@/components/time";
import { getPortalSession } from "@/lib/portal";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { Card } from "@/components/ui";
import { everyLabel } from "@/lib/plans";

type PortalJob = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  locations: { address: string } | null;
};

function Group({ title, list }: { title: string; list: PortalJob[] }) {
  return (
    <Card>
      <h2 className="mb-3 font-medium">{title}</h2>
      {list.length === 0 ? (
        <p className="text-sm text-neutral-600 dark:text-neutral-400">Nothing here.</p>
      ) : (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {list.map((j) => (
            <li key={j.id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="font-medium">{j.title}</p>
                {j.status === "completed" && (
                  <Link href={`/portal/jobs/${j.id}`} className="text-sm underline">
                    Photos and report
                  </Link>
                )}
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  <Time value={j.scheduled_at} />
                  {j.locations?.address ? ` · ${j.locations.address}` : ""}
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[j.status]}`}>
                {STATUS_LABEL[j.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default async function AppointmentsPage() {
  const { supabase, customer } = await getPortalSession();

  const { data: plans } = await supabase
    .from("maintenance_plans")
    .select("id, name, every_count, every_unit, next_date")
    .eq("active", true);

  const { data } = await supabase
    .from("jobs")
    .select("id, title, status, scheduled_at, locations(address)")
    .order("scheduled_at", { ascending: false });
  const jobs = (data ?? []) as unknown as PortalJob[];

  const upcoming = jobs.filter((j) => j.status === "scheduled" || j.status === "in_progress" || j.status === "new");
  const past = jobs.filter((j) => j.status === "completed" || j.status === "cancelled");

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Hello, {customer.name}</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">Your service visits</p>
      </div>
      {(plans ?? []).length > 0 && (
        <Card>
          <h2 className="mb-2 font-medium">Your maintenance plan</h2>
          {(plans ?? []).map((plan) => (
            <p key={plan.id} className="text-sm">
              <span className="font-medium">{plan.name}</span> · {everyLabel(plan.every_count, plan.every_unit)}
            </p>
          ))}
        </Card>
      )}
      <Group title="Upcoming" list={upcoming} />
      <Group title="Past visits" list={past} />
    </>
  );
}
