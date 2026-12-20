"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { unavailable, type Availability } from "@/lib/availability";
import { ChevronLeft, ChevronRight, MapPin, Navigation } from "lucide-react";
import { Avatar, colorFor } from "@/components/avatar";
import { Card, Field, inputClass, primaryButton } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/format";
import { routeUrl, searchUrl } from "@/lib/maps";
import { useHydrated } from "@/lib/use-hydrated";
import { rescheduleJob } from "./actions";

export type BoardJob = {
  id: string;
  title: string;
  status: string;
  scheduledAt: string | null;
  assignedTo: string | null;
  durationMinutes: number;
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
const DURATIONS = [30, 45, 60, 90, 120, 180, 240, 360, 480];

type View = "day" | "week" | "month";
type Mode = "calendar" | "route";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "unassigned", label: "Unassigned" },
  { key: "new", label: "New" },
  { key: "scheduled", label: "Scheduled" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
] as const;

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
const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const durationLabel = (m: number) => (m % 60 === 0 ? `${m / 60} h` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

function matchesFilter(job: BoardJob, key: string) {
  if (key === "all") return true;
  if (key === "unassigned") {
    return !job.assignedTo && job.status !== "completed";
  }
  return job.status === key;
}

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
    laneEnds[lane] = start + job.durationMinutes / 60;
    return { job, start, lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function ScheduleBoard({
  initialJobs,
  availability,
  people,
}: {
  availability: Availability;
  initialJobs: BoardJob[];
  people: Person[];
}) {
  const hydrated = useHydrated();
  const [jobs, setJobs] = useState(initialJobs);
  const [view, setView] = useState<View>("day");
  const [mode, setMode] = useState<Mode>("calendar");
  const [filter, setFilter] = useState<string>("all");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [now] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const shown = useMemo(() => jobs.filter((j) => matchesFilter(j, filter)), [jobs, filter]);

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

  const unscheduled = shown.filter((j) => !j.scheduledAt && j.status !== "completed");

  function move(
    jobId: string,
    assignedTo: string | null,
    when: Date | null,
    durationMinutes?: number,
  ) {
    const previous = jobs;
    const iso = when ? when.toISOString() : null;
    setError(null);
    // Optimistic: show the change immediately, roll back if the server says no.
    setJobs((js) =>
      js.map((j) =>
        j.id === jobId
          ? {
              ...j,
              assignedTo,
              scheduledAt: iso,
              durationMinutes: durationMinutes ?? j.durationMinutes,
              status: j.status === "new" && assignedTo && iso ? "scheduled" : j.status,
            }
          : j,
      ),
    );
    startTransition(async () => {
      const res = await rescheduleJob({ jobId, assignedTo, scheduledAt: iso, durationMinutes });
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

  const editing = jobs.find((j) => j.id === editId) ?? null;

  if (!hydrated) {
    return (
      <Card className="min-h-64">
        <p className="text-sm text-neutral-500">Loading schedule…</p>
      </Card>
    );
  }

  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", o).format(d);
  const weekStart = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const monthFirst = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const monthDays = Array.from({ length: 42 }, (_, i) => addDays(startOfWeek(monthFirst), i));

  const label =
    view === "day"
      ? fmt(cursor, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
      : view === "week"
        ? `${fmt(days[0], { month: "short", day: "numeric" })} – ${fmt(days[6], { month: "short", day: "numeric", year: "numeric" })}`
        : fmt(cursor, { month: "long", year: "numeric" });

  function step(dir: 1 | -1) {
    if (view === "day") setCursor(addDays(cursor, dir));
    else if (view === "week") setCursor(addDays(cursor, 7 * dir));
    else setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1));
  }

  const block = (job: BoardJob, compact: boolean) => {
    const color = colorFor(job.assignedTo);
    return (
      <div
        key={job.id}
        role="button"
        tabIndex={0}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", job.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => setEditId(job.id)}
        onKeyDown={(e) => e.key === "Enter" && setEditId(job.id)}
        title={`${job.title} · ${job.customer}${job.address ? ` · ${job.address}` : ""} · ${STATUS_LABEL[job.status]} · ${durationLabel(job.durationMinutes)}`}
        style={{ borderLeftColor: color.hex }}
        className={`h-full cursor-grab overflow-hidden rounded-md border border-l-4 px-2 py-1 text-xs shadow-sm active:cursor-grabbing ${color.soft} ${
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
  const allRows = [
    ...rows.map((p) => ({ id: p.id as string | null, name: p.name })),
    { id: null as string | null, name: "Unassigned" },
  ];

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
            onClick={() => step(-1)}
            className="rounded-lg border border-neutral-300 p-2 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            aria-label="Next"
            onClick={() => step(1)}
            className="rounded-lg border border-neutral-300 p-2 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <p className="ml-2 font-medium">{label}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Mode"
            value={mode}
            onChange={(v) => {
              setMode(v as Mode);
              if (v === "route") setView("day");
            }}
            options={[
              { value: "calendar", label: "Calendar" },
              { value: "route", label: "Route" },
            ]}
          />
          {mode === "calendar" && (
            <Segmented
              label="View"
              value={view}
              onChange={(v) => setView(v as View)}
              options={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
            />
          )}
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter by status"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0"
      >
        {FILTERS.map((f) => {
          const n = jobs.filter((j) => matchesFilter(j, f.key)).length;
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              aria-pressed={active}
              onClick={() => setFilter(f.key)}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm ${
                active
                  ? "border-brand bg-brand text-white"
                  : "border-neutral-300 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900"
              }`}
            >
              {f.label}
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  active ? "bg-white/20" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                {n}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      {unscheduled.length > 0 && mode === "calendar" && (
        <Card className="p-4">
          <p className="mb-2 text-sm font-medium">
            To schedule ({unscheduled.length}){" "}
            <span className="font-normal text-neutral-500">
              drag onto a technician and time, or click to pick one
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map((j) => (
              <div key={j.id} className="h-14 w-56">
                {block(j, true)}
              </div>
            ))}
          </div>
        </Card>
      )}

      {mode === "route" ? (
        <RouteView
          day={cursor}
          rows={allRows}
          jobs={shown}
          onOpen={(id) => setEditId(id)}
        />
      ) : view === "day" ? (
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

            {allRows.map((row) => {
              const mine = shown.filter(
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
                    <span className="min-w-0 truncate text-sm font-medium">
                      {row.name}
                      {row.id && unavailable(availability, row.id, localDate(cursor)) && (
                        <span className="block text-xs font-normal text-amber-700">
                          {unavailable(availability, row.id, localDate(cursor))}
                        </span>
                      )}
                    </span>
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
                    className={`relative ${over === key ? "bg-brand-soft" : ""}`}
                  >
                    {showNow && nowLeft >= 0 && nowLeft <= TIMELINE_PX && (
                      <div
                        aria-hidden
                        className="absolute inset-y-0 z-10 w-px bg-red-500"
                        style={{ left: nowLeft }}
                      />
                    )}
                    {placed.map(({ job, start, lane }) => {
                      const width = Math.max((job.durationMinutes / 60) * HOUR_PX - 4, 44);
                      return (
                        <div
                          key={job.id}
                          className="absolute"
                          style={{
                            left: Math.min(
                              Math.max((start - START_H) * HOUR_PX, 0),
                              TIMELINE_PX - width,
                            ),
                            width,
                            top: 4 + lane * LANE_H,
                            height: LANE_H - 4,
                          }}
                        >
                          {block(job, true)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : view === "week" ? (
        <div className="overflow-x-auto">
          <div className="grid min-w-[860px] grid-cols-7 gap-2">
            {days.map((day) => {
              const key = day.toDateString();
              const list = shown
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
                      ? "border-brand bg-brand-soft"
                      : "border-neutral-200 dark:border-neutral-800"
                  }`}
                >
                  <p
                    className={`mb-2 flex items-baseline gap-1.5 text-sm ${
                      isToday ? "font-semibold text-brand" : "text-neutral-600 dark:text-neutral-400"
                    }`}
                  >
                    {fmt(day, { weekday: "short" })}
                    <span className="text-lg font-semibold text-foreground">{day.getDate()}</span>
                  </p>
                  <div className="flex flex-col gap-2">
                    {list.map((j) => (
                      <div key={j.id} className="h-16">
                        {block(j, false)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-7 gap-1 pb-1 text-xs text-neutral-500">
              {days.map((d) => (
                <p key={d.getDay()} className="px-2">
                  {fmt(d, { weekday: "short" })}
                </p>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthDays.map((day) => {
                const key = day.toDateString();
                const inMonth = day.getMonth() === cursor.getMonth();
                const list = shown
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
                    className={`min-h-28 rounded-lg border p-1.5 ${
                      over === key
                        ? "border-brand bg-brand-soft"
                        : "border-neutral-200 dark:border-neutral-800"
                    } ${inMonth ? "" : "opacity-45"}`}
                  >
                    <button
                      onClick={() => {
                        setCursor(day);
                        setView("day");
                      }}
                      className={`mb-1 rounded px-1 text-sm ${
                        isToday ? "bg-brand font-semibold text-white" : "font-medium"
                      }`}
                      aria-label={`Open ${fmt(day, { dateStyle: "full" })}`}
                    >
                      {day.getDate()}
                    </button>
                    <div className="flex flex-col gap-1">
                      {list.slice(0, 3).map((j) => {
                        const c = colorFor(j.assignedTo);
                        return (
                          <div
                            key={j.id}
                            role="button"
                            tabIndex={0}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData("text/plain", j.id)}
                            onClick={() => setEditId(j.id)}
                            onKeyDown={(e) => e.key === "Enter" && setEditId(j.id)}
                            style={{ borderLeftColor: c.hex }}
                            className={`cursor-grab truncate rounded border border-l-4 px-1.5 py-0.5 text-[11px] ${c.soft}`}
                          >
                            {timeLabel(new Date(j.scheduledAt!))} {j.title}
                          </div>
                        );
                      })}
                      {list.length > 3 && (
                        <button
                          onClick={() => {
                            setCursor(day);
                            setView("day");
                          }}
                          className="text-left text-[11px] text-neutral-500 underline"
                        >
                          +{list.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-neutral-500">
        Drag with a mouse, or tap a job to change its technician, time and length (works on a phone).
      </p>

      {editing && (
        <EditDialog
          key={editing.id}
          job={editing}
          people={people}
          onClose={() => setEditId(null)}
          onSave={(assignedTo, when, duration) => {
            move(editing.id, assignedTo, when, duration);
            setEditId(null);
          }}
        />
      )}
    </div>
  );
}

function Segmented({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-lg border border-neutral-300 p-0.5 text-sm dark:border-neutral-700"
    >
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 ${value === o.value ? "bg-brand text-white" : ""}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function RouteView({
  day,
  rows,
  jobs,
  onOpen,
}: {
  day: Date;
  rows: { id: string | null; name: string }[];
  jobs: BoardJob[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {rows.map((row) => {
        const stops = jobs
          .filter(
            (j) =>
              j.scheduledAt &&
              j.assignedTo === row.id &&
              sameDay(new Date(j.scheduledAt), day),
          )
          .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
        const addresses = stops.map((s) => s.address).filter((a): a is string => Boolean(a));
        const url = row.id ? routeUrl(addresses) : null;
        return (
          <Card key={row.id ?? "none"}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Avatar id={row.id} name={row.name} />
                <div>
                  <p className="font-medium">{row.name}</p>
                  <p className="text-xs text-neutral-500">
                    {stops.length} {stops.length === 1 ? "stop" : "stops"}
                  </p>
                </div>
              </div>
              {url && (
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-dark"
                >
                  <Navigation className="h-4 w-4" aria-hidden /> Open route
                </a>
              )}
            </div>
            {stops.length === 0 ? (
              <p className="py-4 text-center text-sm text-neutral-500">No stops this day.</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {stops.map((s, i) => {
                  const c = colorFor(s.assignedTo);
                  return (
                    <li key={s.id} className="flex items-start gap-3 rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${c.bg}`}
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <button onClick={() => onOpen(s.id)} className="block text-left font-medium hover:underline">
                          {timeLabel(new Date(s.scheduledAt!))} · {s.title}
                        </button>
                        <p className="text-sm text-neutral-600 dark:text-neutral-400">{s.customer}</p>
                        {s.address && (
                          <a
                            href={searchUrl(s.address)}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-sm underline"
                          >
                            <MapPin className="h-3.5 w-3.5" aria-hidden /> {s.address}
                          </a>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function EditDialog({
  job,
  people,
  onClose,
  onSave,
}: {
  job: BoardJob;
  people: Person[];
  onClose: () => void;
  onSave: (assignedTo: string | null, when: Date | null, duration: number) => void;
}) {
  const start = job.scheduledAt ? new Date(job.scheduledAt) : null;
  const [assignee, setAssignee] = useState(job.assignedTo ?? "");
  const [date, setDate] = useState(start ? toDateInput(start) : toDateInput(new Date()));
  const [time, setTime] = useState(start ? toTimeInput(start) : "09:00");
  const [duration, setDuration] = useState(job.durationMinutes);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const options = DURATIONS.includes(duration) ? DURATIONS : [...DURATIONS, duration].sort((a, b) => a - b);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${job.title}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900"
      >
        <p className="font-semibold">{job.title}</p>
        <p className="mb-4 text-sm text-neutral-600 dark:text-neutral-400">
          {job.customer}
          {job.address ? ` · ${job.address}` : ""} · {STATUS_LABEL[job.status]}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Technician">
              <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={inputClass}>
                <option value="">Unassigned</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role})
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Start time">
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Length">
              <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={inputClass}>
                {options.map((m) => (
                  <option key={m} value={m}>
                    {durationLabel(m)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            className={primaryButton}
            onClick={() => {
              const [y, mo, d] = date.split("-").map(Number);
              const [h, mi] = time.split(":").map(Number);
              const when = y && h !== undefined ? new Date(y, mo - 1, d, h, mi) : null;
              onSave(assignee || null, when, duration);
            }}
          >
            Save
          </button>
          {job.scheduledAt && (
            <button
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm dark:border-neutral-700"
              onClick={() => onSave(assignee || null, null, duration)}
            >
              Unschedule
            </button>
          )}
          <Link href={`/jobs/${job.id}`} className="ml-auto text-sm underline">
            Open job
          </Link>
          <button onClick={onClose} className="text-sm text-neutral-500 underline">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
