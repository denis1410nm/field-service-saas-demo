"use client";

import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Card } from "@/components/ui";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/format";
import { useHydrated } from "@/lib/use-hydrated";

export type TodayJob = {
  id: string;
  title: string;
  status: string;
  scheduledAt: string | null;
  customer: string;
  assigneeId: string | null;
  assigneeName: string | null;
};

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function GreetingAndToday({
  firstName,
  jobs,
}: {
  firstName: string;
  jobs: TodayJob[];
}) {
  const hydrated = useHydrated();

  // Everything here depends on the visitor's local time zone.
  if (!hydrated) {
    return (
      <>
        <div className="h-16" aria-hidden />
        <Card className="min-h-40">
          <p className="text-sm text-neutral-500">Loading today…</p>
        </Card>
      </>
    );
  }

  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const today = jobs
    .filter((j) => j.scheduledAt && sameDay(new Date(j.scheduledAt), now))
    .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));

  const done = today.filter((j) => j.status === "completed").length;
  const active = today.filter((j) => j.status === "in_progress").length;
  const remaining = today.filter(
    (j) => j.status === "new" || j.status === "scheduled",
  ).length;

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">
          {greeting}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {new Intl.DateTimeFormat("en-US", { dateStyle: "full" }).format(now)}
        </p>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-medium">Today&apos;s appointments</h2>
          <div className="flex gap-4 text-sm">
            <Stat label="Total" value={today.length} />
            <Stat label="Remaining" value={remaining} dot="bg-blue-500" />
            <Stat label="Active" value={active} dot="bg-amber-500" />
            <Stat label="Done" value={done} dot="bg-brand-soft0" />
          </div>
        </div>

        {today.length === 0 ? (
          <p className="py-6 text-center text-sm text-neutral-500">
            Nothing scheduled for today.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {today.map((j) => (
              <li key={j.id}>
                <Link
                  href={`/jobs/${j.id}`}
                  className="flex items-center gap-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  <time className="w-16 shrink-0 text-sm font-medium tabular-nums">
                    {new Intl.DateTimeFormat("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(j.scheduledAt!))}
                  </time>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{j.title}</p>
                    <p className="truncate text-sm text-neutral-600 dark:text-neutral-400">
                      {j.customer}
                    </p>
                  </div>
                  <Avatar id={j.assigneeId} name={j.assigneeName} />
                  <span
                    className={`hidden rounded-full px-2.5 py-1 text-xs font-medium sm:inline ${STATUS_STYLE[j.status]}`}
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

function Stat({
  label,
  value,
  dot,
}: {
  label: string;
  value: number;
  dot?: string;
}) {
  return (
    <div className="text-right">
      <p className="flex items-center justify-end gap-1.5 text-xs text-neutral-500">
        {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
        {label}
      </p>
      <p className="text-lg font-semibold leading-tight">{value}</p>
    </div>
  );
}
