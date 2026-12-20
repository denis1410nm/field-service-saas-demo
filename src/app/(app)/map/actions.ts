"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { geocode } from "@/lib/geocode";
import { orderByNearest, planTimes } from "@/lib/geo";

export async function locateAddresses() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const { data } = await supabase.from("locations").select("id, address").is("lat", null).limit(5);
  for (const [i, loc] of (data ?? []).entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1100));
    const point = await geocode(loc.address as string);
    if (point) await supabase.from("locations").update(point).eq("id", loc.id);
  }
  revalidatePath("/map");
}

/** Reorders one technician's not-yet-started visits to shorten the drive. */
export async function optimizeRoute(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z
    .object({ technicianId: z.string().uuid(), from: z.string().datetime(), to: z.string().datetime() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;

  const [{ data: jobs }, { data: position }] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, scheduled_at, duration_minutes, locations(lat, lng)")
      .eq("assigned_to", v.technicianId)
      .eq("status", "scheduled")
      .gte("scheduled_at", v.from)
      .lt("scheduled_at", v.to)
      .order("scheduled_at"),
    supabase.from("tech_positions").select("lat, lng").eq("profile_id", v.technicianId).maybeSingle(),
  ]);

  const stops = (jobs ?? []).flatMap((j) => {
    const loc = j.locations as unknown as { lat: number | null; lng: number | null } | null;
    return loc?.lat != null && loc.lng != null
      ? [{ id: j.id as string, lat: loc.lat, lng: loc.lng, minutes: j.duration_minutes as number, at: j.scheduled_at as string }]
      : [];
  });
  if (stops.length < 2) return;

  const ordered = orderByNearest(position ?? stops[0], stops);
  const times = planTimes(Math.min(...stops.map((s) => Date.parse(s.at))), ordered);
  await Promise.all(
    ordered.map((s, i) =>
      supabase.from("jobs").update({ scheduled_at: new Date(times[i]).toISOString() }).eq("id", s.id),
    ),
  );
  revalidatePath("/map");
  revalidatePath("/schedule");
}

export async function sharePosition(lat: number, lng: number) {
  const { supabase, userId, companyId } = await getSession();
  const parsed = z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .safeParse({ lat, lng });
  if (!parsed.success) return;
  await supabase
    .from("tech_positions")
    .upsert({ profile_id: userId, company_id: companyId, ...parsed.data, updated_at: new Date().toISOString() });
}

export async function stopSharing() {
  const { supabase, userId } = await getSession();
  await supabase.from("tech_positions").delete().eq("profile_id", userId);
}
