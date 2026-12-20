"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

const time = z.string().regex(/^\d{2}:\d{2}/);

export async function saveHours(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z.object({ profileId: z.string().uuid(), start: time, end: time }).safeParse(Object.fromEntries(formData));
  if (!parsed.success || parsed.data.end <= parsed.data.start) return;
  const days = formData.getAll("day").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  await supabase.from("work_hours").upsert({
    profile_id: parsed.data.profileId,
    company_id: companyId,
    days,
    day_start: parsed.data.start,
    day_end: parsed.data.end,
  });
  revalidatePath("/team");
  revalidatePath("/schedule");
}

export async function addTimeOff(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  const parsed = z
    .object({ profileId: z.string().uuid(), from: date, to: date, reason: z.string().trim().max(120) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success || parsed.data.to < parsed.data.from) return;
  await supabase.from("time_off").insert({
    company_id: companyId,
    profile_id: parsed.data.profileId,
    starts_on: parsed.data.from,
    ends_on: parsed.data.to,
    reason: parsed.data.reason || null,
  });
  revalidatePath("/team");
  revalidatePath("/schedule");
}

export async function removeTimeOff(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await supabase.from("time_off").delete().eq("id", id.data);
  revalidatePath("/team");
  revalidatePath("/schedule");
}
