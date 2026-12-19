import Link from "next/link";
import { getSession } from "@/lib/session";
import { STATUS_LABEL } from "@/lib/format";

const STATUSES = ["new", "scheduled", "in_progress", "completed"] as const;

export default async function DashboardPage() {
  const { supabase } = await getSession();

  // RLS already limits rows to this company (and, for technicians, to their jobs).
  const { data: jobs } = await supabase.from("jobs").select("status");
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<
    (typeof STATUSES)[number],
    number
  >;
  for (const j of jobs ?? []) {
    if (j.status in counts) counts[j.status as keyof typeof counts] += 1;
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href="/jobs"
            className="rounded-xl border border-neutral-200 p-4 hover:border-neutral-400 dark:border-neutral-800"
          >
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {STATUS_LABEL[s]}
            </p>
            <p className="mt-1 text-3xl font-semibold">{counts[s]}</p>
          </Link>
        ))}
      </section>
    </>
  );
}
