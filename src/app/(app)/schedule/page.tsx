import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/session";
import { ScheduleBoard, type BoardJob, type Person } from "./board";

type Row = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  assigned_to: string | null;
  duration_minutes: number;
  customers: { name: string } | null;
  locations: { address: string } | null;
};

export default async function SchedulePage() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) redirect("/jobs");

  const [jobsRes, peopleRes, hoursRes, offRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, title, status, scheduled_at, assigned_to, duration_minutes, customers(name), locations(address)",
      )
      .neq("status", "cancelled"),
    supabase.from("profiles").select("id, full_name, role"),
    supabase.from("work_hours").select("profile_id, days, day_start, day_end"),
    supabase.from("time_off").select("profile_id, starts_on, ends_on"),
  ]);

  const jobs: BoardJob[] = ((jobsRes.data ?? []) as unknown as Row[]).map((j) => ({
    id: j.id,
    title: j.title,
    status: j.status,
    scheduledAt: j.scheduled_at,
    assignedTo: j.assigned_to,
    durationMinutes: j.duration_minutes,
    customer: j.customers?.name ?? "",
    address: j.locations?.address ?? null,
  }));

  const people: Person[] = (peopleRes.data ?? []).map((p) => ({
    id: p.id as string,
    name: (p.full_name as string | null) ?? "Unnamed",
    role: p.role as string,
  }));

  const availability = {
    hours: (hoursRes.data ?? []).map((h) => ({ profileId: h.profile_id, days: h.days, start: h.day_start, end: h.day_end })),
    off: (offRes.data ?? []).map((o) => ({ profileId: o.profile_id, from: o.starts_on, to: o.ends_on })),
  };

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Schedule</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Drag a job to a technician and time, or click it to edit. Switch to Route to see the stops of each technician in order.
        </p>
      </div>
      <ScheduleBoard initialJobs={jobs} people={people} availability={availability} />
    </>
  );
}
