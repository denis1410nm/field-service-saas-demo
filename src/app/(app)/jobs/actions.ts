"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

export type FormState = { error?: string; ok?: boolean };

const createSchema = z.object({
  locationId: z.string().uuid("Choose a customer address."),
  serviceId: z.string().uuid().or(z.literal("")),
  assignedTo: z.string().uuid().or(z.literal("")),
  title: z.string().trim().min(2, "Enter a job title.").max(160),
  description: z.string().trim().max(2000),
  scheduledAt: z.string().datetime().or(z.literal("")),
  durationMinutes: z.coerce.number().int().min(15).max(720).multipleOf(15).default(60),
});

export async function createJob(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };

  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  // RLS guarantees the location belongs to this company.
  const { data: location } = await supabase
    .from("locations")
    .select("customer_id")
    .eq("id", v.locationId)
    .single();
  if (!location) return { error: "Address not found." };

  let checklistState: { label: string; done: boolean }[] = [];
  if (v.serviceId) {
    const { data: service } = await supabase
      .from("services")
      .select("checklist")
      .eq("id", v.serviceId)
      .single();
    const items = (service?.checklist ?? []) as string[];
    checklistState = items.map((label) => ({ label, done: false }));
  }

  const scheduledAt = v.scheduledAt ? new Date(v.scheduledAt) : null;
  const status = v.assignedTo && scheduledAt ? "scheduled" : "new";

  const { data: job, error } = await supabase
    .from("jobs")
    .insert({
      company_id: companyId,
      customer_id: location.customer_id,
      location_id: v.locationId,
      service_id: v.serviceId || null,
      assigned_to: v.assignedTo || null,
      title: v.title,
      description: v.description || null,
      scheduled_at: scheduledAt ? scheduledAt.toISOString() : null,
      duration_minutes: v.durationMinutes,
      checklist_state: checklistState,
      status,
    })
    .select("id")
    .single();
  if (error || !job) return { error: "Could not create the job." };

  revalidatePath("/jobs");
  redirect(`/jobs/${job.id}`);
}

const updateSchema = z.object({
  jobId: z.string().uuid(),
  status: z.enum(["new", "scheduled", "in_progress", "completed", "cancelled"]),
  assignedTo: z.string().uuid().or(z.literal("")),
  durationMinutes: z.coerce.number().int().min(15).max(720).multipleOf(15).default(60),
  equipmentId: z.string().uuid().or(z.literal("")).optional(),
});

export async function updateJob(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;

  const parsed = updateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;

  await supabase
    .from("jobs")
    .update({
      status: v.status,
      assigned_to: v.assignedTo || null,
      duration_minutes: v.durationMinutes,
      ...(v.equipmentId === undefined ? {} : { equipment_id: v.equipmentId || null }),
    })
    .eq("id", v.jobId);

  revalidatePath(`/jobs/${v.jobId}`);
  revalidatePath("/jobs");
}
