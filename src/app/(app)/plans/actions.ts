"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import type { FormState } from "../jobs/actions";

const planSchema = z.object({
  locationId: z.string().uuid("Choose a customer address."),
  serviceId: z.string().uuid().or(z.literal("")),
  assignedTo: z.string().uuid().or(z.literal("")),
  name: z.string().trim().min(2, "Enter a name.").max(120),
  everyCount: z.coerce.number().int().min(1).max(24),
  everyUnit: z.enum(["week", "month"]),
  price: z.coerce.number().min(0).max(100000),
  nextDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the first visit date."),
  visitTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.coerce.number().int().min(15).max(720),
});

export async function createPlan(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };
  const parsed = planSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const { data: location } = await supabase
    .from("locations")
    .select("customer_id")
    .eq("id", v.locationId)
    .single();
  if (!location) return { error: "Address not found." };

  const { error } = await supabase.from("maintenance_plans").insert({
    company_id: companyId,
    customer_id: location.customer_id,
    location_id: v.locationId,
    service_id: v.serviceId || null,
    assigned_to: v.assignedTo || null,
    name: v.name,
    every_count: v.everyCount,
    every_unit: v.everyUnit,
    price_cents: Math.round(v.price * 100),
    next_date: v.nextDate,
    visit_time: v.visitTime,
    duration_minutes: v.durationMinutes,
  });
  if (error) return { error: "Could not save the plan." };
  await supabase.rpc("generate_plan_jobs", { p_days: 14 });
  revalidatePath("/plans");
  revalidatePath("/schedule");
  return { ok: true };
}

export async function setPlanActive(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z
    .object({ planId: z.string().uuid(), active: z.enum(["true", "false"]) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await supabase
    .from("maintenance_plans")
    .update({ active: parsed.data.active === "true" })
    .eq("id", parsed.data.planId);
  revalidatePath("/plans");
}

export async function generateVisits() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  await supabase.rpc("generate_plan_jobs", { p_days: 30 });
  revalidatePath("/plans");
  revalidatePath("/jobs");
  revalidatePath("/schedule");
}
