"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

const idSchema = z.object({ requestId: z.string().uuid() });

export async function createJobFromRequest(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = idSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, customer_id, location_id, service_id, description, preferred_date, job_id")
    .eq("id", parsed.data.requestId)
    .single();
  if (!req) return;
  if (req.job_id) redirect(`/jobs/${req.job_id}`);

  let locationId = req.location_id as string | null;
  if (!locationId) {
    const { data: loc } = await supabase
      .from("locations")
      .select("id")
      .eq("customer_id", req.customer_id)
      .limit(1)
      .maybeSingle();
    locationId = (loc?.id as string | undefined) ?? null;
  }
  if (!locationId) return;

  let title = "Requested service";
  let checklist: { label: string; done: boolean }[] = [];
  if (req.service_id) {
    const { data: service } = await supabase
      .from("services")
      .select("name, checklist")
      .eq("id", req.service_id)
      .single();
    if (service) {
      title = service.name as string;
      checklist = ((service.checklist ?? []) as string[]).map((label) => ({ label, done: false }));
    }
  }

  const { data: job } = await supabase
    .from("jobs")
    .insert({
      company_id: companyId,
      customer_id: req.customer_id,
      location_id: locationId,
      service_id: req.service_id,
      title,
      description: req.description,
      checklist_state: checklist,
    })
    .select("id")
    .single();
  if (!job) return;

  await supabase
    .from("service_requests")
    .update({ status: "scheduled", job_id: job.id })
    .eq("id", req.id);
  revalidatePath("/requests");
  revalidatePath("/jobs");
  redirect(`/jobs/${job.id}`);
}

export async function declineRequest(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = idSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await supabase
    .from("service_requests")
    .update({ status: "declined" })
    .eq("id", parsed.data.requestId)
    .eq("status", "new");
  revalidatePath("/requests");
}
