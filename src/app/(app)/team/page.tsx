import { Time } from "@/components/time";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Card, inputClass } from "@/components/ui";
import { addTimeOff, removeTimeOff, saveHours } from "./availability-actions";
import { Avatar } from "@/components/avatar";
import { StaffInviteForm } from "@/components/invite-form";
import { createStaffInvite } from "./actions";

type Member = { id: string; full_name: string | null; role: string };
type PendingInvite = { id: string; role: string | null; expires_at: string };

export default async function TeamPage() {
  const { supabase, role } = await getSession();
  if (role !== "owner") redirect("/dashboard");

  const [members, invites, hours, off] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role").order("created_at"),
    supabase
      .from("invites")
      .select("id, role, expires_at")
      .eq("kind", "staff")
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString()),
    supabase.from("work_hours").select("profile_id, days, day_start, day_end"),
    supabase
      .from("time_off")
      .select("id, profile_id, starts_on, ends_on, reason")
      .gte("ends_on", new Date().toISOString().slice(0, 10))
      .order("starts_on"),
  ]);

  return (
    <>
      <h1 className="text-2xl font-semibold">Team</h1>

      <Card>
        <h2 className="mb-3 font-medium">Invite a team member</h2>
        <StaffInviteForm action={createStaffInvite} />
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Members</h2>
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {((members.data ?? []) as Member[]).map((m) => (
            <li key={m.id} className="flex items-center justify-between py-2 text-sm">
              <span className="flex items-center gap-3">
                <Avatar id={m.id} name={m.full_name} />
                {m.full_name ?? "Unnamed"}
              </span>
              <span className="capitalize text-neutral-600 dark:text-neutral-400">
                {m.role}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Working hours and time off</h2>
        <ul className="divide-y divide-neutral-200">
          {((members.data ?? []) as Member[]).map((m) => {
            const h = (hours.data ?? []).find((x) => x.profile_id === m.id);
            const days: number[] = h?.days ?? [1, 2, 3, 4, 5];
            return (
              <li key={m.id} className="flex flex-col gap-2 py-3 text-sm">
                <p className="font-medium">{m.full_name ?? "Unnamed"}</p>
                <form action={saveHours} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="profileId" value={m.id} />
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, i) => (
                    <label key={label} className="flex items-center gap-1">
                      <input key={String(days.includes(i))} type="checkbox" name="day" value={i} defaultChecked={days.includes(i)} className="h-4 w-4 accent-[var(--brand)]" />
                      {label}
                    </label>
                  ))}
                  <input type="time" name="start" defaultValue={(h?.day_start ?? "08:00").slice(0, 5)} aria-label="Day starts" className={inputClass} />
                  <input type="time" name="end" defaultValue={(h?.day_end ?? "17:00").slice(0, 5)} aria-label="Day ends" className={inputClass} />
                  <button className="rounded-lg border border-neutral-300 px-3 py-2">Save hours</button>
                </form>
                {(off.data ?? []).filter((o) => o.profile_id === m.id).map((o) => (
                  <form key={o.id} action={removeTimeOff} className="flex items-center gap-2 text-neutral-600">
                    <input type="hidden" name="id" value={o.id} />
                    Off {o.starts_on} to {o.ends_on}{o.reason ? ` · ${o.reason}` : ""}
                    <button className="text-xs text-red-600 underline">Remove</button>
                  </form>
                ))}
                <form action={addTimeOff} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="profileId" value={m.id} />
                  <input type="date" name="from" required aria-label="Time off from" className={inputClass} />
                  <input type="date" name="to" required aria-label="Time off to" className={inputClass} />
                  <input name="reason" placeholder="Reason" aria-label="Reason" className={inputClass} />
                  <button className="rounded-lg border border-neutral-300 px-3 py-2">Add time off</button>
                </form>
              </li>
            );
          })}
        </ul>
      </Card>

      {((invites.data ?? []) as PendingInvite[]).length > 0 && (
        <Card>
          <h2 className="mb-3 font-medium">Pending invites</h2>
          <ul className="space-y-1 text-sm">
            {((invites.data ?? []) as PendingInvite[]).map((i) => (
              <li key={i.id} className="flex justify-between">
                <span className="capitalize">{i.role}</span>
                <span className="text-neutral-600 dark:text-neutral-400">
                  expires <Time value={i.expires_at} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
