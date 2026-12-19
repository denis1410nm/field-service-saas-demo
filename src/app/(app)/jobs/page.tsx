import Link from "next/link";
import { getSession, isStaff } from "@/lib/session";
import { formatDateTime, STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { Card, primaryButton } from "@/components/ui";

type JobRow = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  customers: { name: string } | null;
  locations: { address: string } | null;
  assignee: { full_name: string | null } | null;
};

export default async function JobsPage() {
  const { supabase, role } = await getSession();

  const { data } = await supabase
    .from("jobs")
    .select(
      "id, title, status, scheduled_at, customers(name), locations(address), assignee:profiles!jobs_assigned_to_fkey(full_name)",
    )
    .order("scheduled_at", { ascending: true, nullsFirst: true });
  const jobs = (data ?? []) as unknown as JobRow[];

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Jobs</h1>
        {isStaff(role) && (
          <Link href="/jobs/new" className={primaryButton}>
            New job
          </Link>
        )}
      </div>

      <Card>
        {jobs.length === 0 ? (
          <p className="text-neutral-600 dark:text-neutral-400">
            No jobs yet.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {jobs.map((j) => (
              <li key={j.id}>
                <Link
                  href={`/jobs/${j.id}`}
                  className="flex items-center justify-between gap-4 py-3 hover:opacity-80"
                >
                  <div>
                    <p className="font-medium">{j.title}</p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      {j.customers?.name} ·{" "}
                      {j.locations?.address ?? "Address hidden once the job is finished"}
                    </p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      {formatDateTime(j.scheduled_at)}
                      {j.assignee?.full_name
                        ? ` · ${j.assignee.full_name}`
                        : " · Unassigned"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[j.status]}`}
                  >
                    {STATUS_LABEL[j.status]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
