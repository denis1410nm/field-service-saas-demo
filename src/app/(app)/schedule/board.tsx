"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar, colorFor } from "@/components/avatar";
import { Card } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/format";
import { useHydrated } from "@/lib/use-hydrated";
import { rescheduleJob } from "./actions";

export type BoardJob = {
  id: string;
  title: string;
  status: string;
  scheduledAt: string | null;
  assignedTo: string | null;
  customer: string;
  address: string | null;
};
export type Person = { id: string; name: string; role: string };

// Visible working hours and the size of one hour on screen.
const START_H = 7;
const END_H = 19;
const SPAN = END_H - START_H;
const HOUR_PX = 88;
const TIMELINE_PX = SPAN * HOUR_PX;
const LANE_H = 60;
const DURATION_H = 1; // jobs have no duration field yet: every job shows as one hour

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7)); // Monday
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();
const hoursOf = (d: Date) => d.getHours() + d.getMinutes() / 60;
const timeLabel = (d: Date) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(d);

/** Puts overlapping jobs of one person on separate lanes. */
function layoutLanes(items: BoardJob[]) {
  const sorted = [...items].sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
  const laneEnds: number[] = [];
  const placed = sorted.map((job) => {
    const start = hoursOf(new Date(job.scheduledAt!));
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = start + DURATION_H;
    return { job, start, lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

export function ScheduleBoard({
  initialJobs,
  people,
}: {
  initialJobs: BoardJob[];
  people: Person[];
}) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [jobs, setJobs] = useState(initialJobs);
  const [view, setView] = useState<"day" | "week">("day");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [now] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const rows = useMemo(() => {
    const withJobs = new Set(jobs.map((j) => j.assignedTo).filter(Boolean));
    return people
      .filter((p) => p.role === "technician" || withJobs.has(p.id))
      .sort(
        (a, b) =>
          Number(b.role === "technician") - Number(a.role === "technician") ||
          a.name.localeCompare(b.name),
      );
  }, [people, jobs]);

  const unscheduled = jobs.filter((j) => !j.scheduledAt && j.status !== "completed");

  function move(jobId: string, assignedTo: string | null, when: Date) {
    const previous = jobs;
    const iso = when.toISOString();
    setError(null);
    // Optimistic: show the move immediately, roll back if the server says no.
    setJobs((js) =>
      js.map((j) =>
        j.id === jobId
          ? {
              ...j,
              assignedTo,
              scheduledAt: iso,
              status: j.status === "new" && assignedTo ? "scheduled" : j.status,
            }
          : j,
      ),
    );
    startTransition(async () => {
      const res = await rescheduleJob({ jobId, assignedTo, scheduledAt: iso });
      if (!res.ok) {
        setJobs(previous);
        setError(res.error);
      }
    });
  }

  function dropOnRow(e: React.DragEvent<HTMLDivElement>, assignee: string | null) {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (!id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const hours = START_H + Math.min(Math.max(x / HOUR_PX, 0), SPAN - 0.5);
    const snapped = Math.round(hours * 2) / 2; // 30-minute grid
    const when = new Date(cursor);
    when.setHours(Math.floor(snapped), (snapped % 1) * 60, 0, 0);
    move(id, assignee, when);
  }

  function dropOnDay(e: React.DragEvent<HTMLDivElement>, day: Date) {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    const when = new Date(day);
    const old = job.scheduledAt ? new Date(job.scheduledAt) : null;
    when.setHours(old ? old.getHours() : 9, old ? old.getMinutes() : 0, 0, 0);
    move(id, job.assignedTo, when);
  }

  if (!hydrated) {
    return (
      <Card className="min-h-64">
        <p className="text-sm text-neutral-500">Loading schedule…</p>
      </Card>
    );
  }

  const weekStart = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", o).format(d);
  const label =
    view === "day"
      ? fmt(cursor, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
      : `${fmt(days[0], { month: "short", day: "numeric" })} – ${fmt(days[6], { month: "short", day: "numeric", year: "numeric" })}`;
  const step = view === "day" ? 1 : 7;

  const block = (job: BoardJob, compact: boolean) => {
    const color = colorFor(job.assignedTo);
    return (
      <div
        key={job.id}
        role="link"
        tabIndex={0}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", job.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => router.push(`/jobs/${job.id}`)}
        onKeyDown={(e) => e.key === "Enter" && router.push(`/jobs/${job.id}`)}
        title={`${job.title} · ${job.customer}${job.address ? ` · ${job.address}` : ""} · ${STATUS_LABEL[job.status]}`}
        style={{ borderLeftColor: color.hex }}
        className={`cursor-grab overflow-hidden rounded-md border border-l-4 px-2 py-1 text-xs shadow-sm active:cursor-grabbing ${color.soft} ${
          job.status === "completed" ? "opacity-60" : ""
        }`}
      >
        <p className="truncate font-semibold">
          {job.scheduledAt ? timeLabel(new Date(job.scheduledAt)) : "No time"}{" "}
          {compact ? "" : `· ${STATUS_LABEL[job.status]}`}
        </p>
        <p className="truncate">{job.title}</p>
        <p className="truncate opacity-75">{job.customer}</p>
      </div>
    );
  };

  const showNow = view === "day" && sameDay(cursor, now);
  const nowLeft = (hoursOf(now) - START_H) * HOUR_PX;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCursor(startOfDay(new Date()))}
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            Today
          </button>
          <button
            aria-label="Previous"
            onClick={() => setCursor(addDays(cursor, -step))}
            className="rounded-lg border border-neutral-300 p-2 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            aria-label="Next"
            onClick={() => setCursor(addDays(cursor, step))}
            className="rounded-lg border border-neutral-300 p-2 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <p className="ml-2 font-medium">{label}</p>
        </div>
        <div
          role="group"
          aria-label="View"
          className="flex rounded-lg border border-neutral-300 p-0.5 text-sm dark:border-neutral-700"
        >
          {(["day", "week"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded-md px-3 py-1.5 capitalize ${
                view === v ? "bg-emerald-700 text-white" : ""
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      {unscheduled.length > 0 && (
        <Card className="p-4">
          <p className="mb-2 text-sm font-medium">
            To schedule ({unscheduled.length}){" "}
            <span className="font-normal text-neutral-500">
              drag onto a technician and time
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map((j) => (
              <div key={j.id} className="w-56">
                {block(j, true)}
              </div>
            ))}
          </div>
        </Card>
      )}

      {view === "day" ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
          <div style={{ minWidth: TIMELINE_PX + 160 }}>
            <div className="flex border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="sticky left-0 z-10 w-40 shrink-0 bg-neutral-50 dark:bg-neutral-900" />
              <div className="flex" style={{ width: TIMELINE_PX }}>
                {Array.from({ length: SPAN }, (_, i) => (
                  <div
                    key={i}
                    style={{ width: HOUR_PX }}
                    className="border-l border-neutral-200 px-2 py-2 dark:border-neutral-800"
                  >
                    {fmt(new Date(2000, 0, 1, START_H + i), { hour: "numeric" })}
                  </div>
                ))}
              </div>
            </div>

            {[...rows.map((p) => ({ id: p.id as string | null, name: p.name })), { id: null, name: "Unassigned" }].map(
              (row) => {
                const mine = jobs.filter(
                  (j) =>
                    j.scheduledAt &&
                    j.assignedTo === row.id &&
                    sameDay(new Date(j.scheduledAt), cursor),
                );
                const { placed, lanes } = layoutLanes(mine);
                const key = row.id ?? "none";
                return (
                  <div
                    key={key}
                    className="flex border-b border-neutral-200 last:border-b-0 dark:border-neutral-800"
                  >
                    <div className="sticky left-0 z-10 flex w-40 shrink-0 items-center gap-2 bg-white px-3 dark:bg-neutral-950">
                      <Avatar id={row.id} name={row.name} size="sm" />
                      <span className="truncate text-sm font-medium">{row.name}</span>
                    </div>
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOver(key);
                      }}
                      onDragLeave={() => setOver(null)}
                      onDrop={(e) => dropOnRow(e, row.id)}
                      style={{
                        width: TIMELINE_PX,
                        height: lanes * LANE_H + 8,
                        backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${HOUR_PX - 1}px, rgba(120,120,120,.18) ${HOUR_PX - 1}px, rgba(120,120,120,.18) ${HOUR_PX}px)`,
                      }}
                      className={`relative ${over === key ? "bg-emerald-50 dark:bg-emerald-950" : ""}`}
                    >
                      {showNow && nowLeft >= 0 && nowLeft <= TIMELINE_PX && (
                        <div
                          aria-hidden
                          className="absolute inset-y-0 z-10 w-px bg-red-500"
                          style={{ left: nowLeft }}
                        />
                      )}
                      {placed.map(({ job, start, lane }) => (
                        <div
                          key={job.id}
                          className="absolute"
                          style={{
                            left: Math.min(
                              Math.max((start - START_H) * HOUR_PX, 0),
                              TIMELINE_PX - HOUR_PX,
                            ),
                            width: DURATION_H * HOUR_PX - 4,
                            top: 4 + lane * LANE_H,
                            height: LANE_H - 4,
                          }}
                        >
                          {block(job, true)}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              },
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[860px] grid-cols-7 gap-2">
            {days.map((day) => {
              const key = day.toDateString();
              const list = jobs
                .filter((j) => j.scheduledAt && sameDay(new Date(j.scheduledAt), day))
                .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
              const isToday = sameDay(day, now);
              return (
                <div
                  key={key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(key);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => dropOnDay(e, day)}
                  className={`min-h-64 rounded-xl border p-2 ${
                    over === key
                      ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950"
                      : "border-neutral-200 dark:border-neutral-800"
                  }`}
                >
                  <p
                    className={`mb-2 flex items-baseline gap-1.5 text-sm ${
                      isToday ? "font-semibold text-emerald-700" : "text-neutral-600 dark:text-neutral-400"
                    }`}
                  >
                    {fmt(day, { weekday: "short" })}
                    <span className="text-lg font-semibold text-foreground">
                      {day.getDate()}
                    </span>
                  </p>
                  <div className="flex flex-col gap-2">
                    {list.map((j) => block(j, false))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-xs text-neutral-500">
        Every job is shown as one hour. Dragging works with a mouse; on a phone, open a job to change it.
      </p>
    </div>
  );
}
