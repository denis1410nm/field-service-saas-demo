"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/session";

// Access control lives in Postgres RLS: only staff or the assigned technician
// can read or write these rows. These actions just shape the data.

const STEP_STATUS = {
  on_the_way: "scheduled",
  arrived: "scheduled",
  started: "in_progress",
  finished: "completed",
} as const;

const stepSchema = z.object({
  jobId: z.string().uuid(),
  kind: z.enum(["on_the_way", "arrived", "started", "finished"]),
});

export async function recordStep(formData: FormData) {
  const { supabase, companyId, userId } = await getSession();
  const parsed = stepSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { jobId, kind } = parsed.data;

  if (kind === "finished") {
    const { count } = await supabase
      .from("job_forms")
      .select("id", { count: "exact", head: true })
      .eq("job_id", jobId)
      .is("completed_at", null);
    if (count) return;
  }

  // unique (job_id, kind): a double click cannot record the step twice.
  const { error } = await supabase.from("job_steps").upsert(
    { company_id: companyId, job_id: jobId, kind, by_user: userId },
    { onConflict: "job_id,kind", ignoreDuplicates: true },
  );
  if (error) return;

  await supabase
    .from("jobs")
    .update({ status: STEP_STATUS[kind] })
    .eq("id", jobId);

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
}

const toggleSchema = z.object({
  jobId: z.string().uuid(),
  index: z.coerce.number().int().min(0).max(100),
});

export async function toggleChecklist(formData: FormData) {
  const { supabase } = await getSession();
  const parsed = toggleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { jobId, index } = parsed.data;

  const { data: job } = await supabase
    .from("jobs")
    .select("checklist_state")
    .eq("id", jobId)
    .single();
  const items = (job?.checklist_state ?? []) as {
    label: string;
    done: boolean;
  }[];
  if (!items[index]) return;
  items[index] = { ...items[index], done: !items[index].done };

  await supabase.from("jobs").update({ checklist_state: items }).eq("id", jobId);
  revalidatePath(`/jobs/${jobId}`);
}

const noteSchema = z.object({
  jobId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

export async function addNote(formData: FormData) {
  const { supabase, companyId, userId } = await getSession();
  const parsed = noteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  await supabase.from("job_notes").insert({
    company_id: companyId,
    job_id: parsed.data.jobId,
    author: userId,
    body: parsed.data.body,
  });
  revalidatePath(`/jobs/${parsed.data.jobId}`);
}

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

export async function uploadPhoto(formData: FormData) {
  const { supabase, companyId, userId } = await getSession();
  const jobId = z.string().uuid().safeParse(formData.get("jobId"));
  const file = formData.get("photo");
  if (!jobId.success || !(file instanceof File) || file.size === 0) return;
  const ext = TYPES[file.type];
  if (!ext || file.size > MAX_BYTES) return;

  // Path starts with the company id so storage RLS can scope access.
  const path = `${companyId}/${jobId.data}/${randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("job-photos")
    .upload(path, file, { contentType: file.type });
  if (error) return;

  await supabase.from("job_photos").insert({
    company_id: companyId,
    job_id: jobId.data,
    storage_path: path,
    kind: z.enum(["before", "after", "other"]).catch("other").parse(formData.get("kind")),
    uploaded_by: userId,
  });
  revalidatePath(`/jobs/${jobId.data}`);
}

export async function saveSignature(formData: FormData) {
  const { supabase, companyId } = await getSession();
  const parsed = z
    .object({
      jobId: z.string().uuid(),
      signer: z.string().trim().min(2).max(120),
      image: z.string().startsWith("data:image/png;base64,").max(199_000),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  // One signature per job; the database refuses jobs this person cannot work.
  await supabase.from("job_signatures").insert({
    job_id: parsed.data.jobId,
    company_id: companyId,
    signer_name: parsed.data.signer,
    image: parsed.data.image,
  });
  revalidatePath(`/jobs/${parsed.data.jobId}`);
}

export async function saveJobForm(formData: FormData) {
  const { supabase } = await getSession();
  const parsed = z.object({ jobId: z.string().uuid(), formId: z.string().uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const answers: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    const match = /^f(\d{1,2})$/.exec(key);
    if (match && typeof value === "string" && value.trim()) answers[match[1]] = value.trim().slice(0, 500);
  }
  // The database checks access and which required fields are filled in.
  await supabase.rpc("save_job_form", { p_form: parsed.data.formId, p_answers: answers });
  revalidatePath(`/jobs/${parsed.data.jobId}`);
}
