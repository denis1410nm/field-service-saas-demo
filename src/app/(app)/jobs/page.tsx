import { Time } from "@/components/time";
import Link from "next/link";
import { getSession, isStaff } from "@/lib/session";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { Avatar } from "@/components/avatar";
import { Card, primaryButton } from "@/components/ui";
import { ShareLocation } from "@/components/share-location";

type JobRow = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  assigned_to: string | null;
  customers: { name: string } | null;
  locations: { address: string } | null;
  assignee: { full_name: string | null } | null;
};

const TABS = [
  { key: "all", label: "All" },
  { key: "unassigned", label: "Unassigned" },
  { key: "new", label: "New" },
  { key: "scheduled", label: "Scheduled" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
] as const;

function matches(job: JobRow, tab: string) {
  if (tab === "all") return true;
  if (tab === "unassigned") {
    return !job.assigned_to && job.status !== "completed" && job.status !== "cancelled";
  }
  return job.status === tab;
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const tab = TABS.some((t) => t.key === status) ? status! : "all";
  const { supabase, role } = await getSession();

  const { data } = await supabase
    .from("jobs")
    .select(
      "id, title, status, scheduled_at, assigned_to, customers(name), locations(address), assignee:profiles!jobs_assigned_to_fkey(full_name)",
    )
    .order("scheduled_at", { ascending: true, nullsFirst: true });
  const all = (data ?? []) as unknown as JobRow[];
  // Work still to do comes first; finished jobs follow, newest first.
  const open = (j: JobRow) => j.status !== "completed" && j.status !== "cancelled";
  const jobs = all
    .filter((j) => matches(j, tab))
    .sort((a, b) =>
      open(a) !== open(b)
        ? Number(open(b)) - Number(open(a))
        : open(a)
          ? 0
          : (b.scheduled_at ?? "").localeCompare(a.scheduled_at ?? ""),
    );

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

      {role === "technician" && <ShareLocation />}

      <div
        role="tablist"
        aria-label="Filter jobs"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
      >
        {TABS.map((t) => {
          const n = all.filter((j) => matches(j, t.key)).length;
          const active = t.key === tab;
          return (
            <Link
              key={t.key}
              role="tab"
              aria-selected={active}
              href={t.key === "all" ? "/jobs" : `/jobs?status=${t.key}`}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm ${
                active
                  ? "border-brand bg-brand text-white"
                  : "border-neutral-300 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
              }`}
            >
              {t.label}
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  active ? "bg-white/20" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                {n}
              </span>
            </Link>
          );
        })}
      </div>

      <Card className="p-0">
        {jobs.length === 0 ? (
          <p className="p-6 text-center text-neutral-600 dark:text-neutral-400">
            No jobs here.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {jobs.map((j) => (
              <li key={j.id}>
                <Link
                  href={`/jobs/${j.id}`}
                  data-open={open(j) ? "" : undefined}
                  className="flex items-center gap-4 px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  <Avatar id={j.assigned_to} name={j.assignee?.full_name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{j.title}</p>
                    <p className="truncate text-sm text-neutral-600 dark:text-neutral-400">
                      {j.customers?.name} ·{" "}
                      {j.locations?.address ?? "Address hidden once the job is finished"}
                    </p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      <Time value={j.scheduled_at} />
                      {j.assignee?.full_name ? "" : " · Unassigned"}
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
