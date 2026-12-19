"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

const schema = z.object({
  jobId: z.string().uuid(),
  assignedTo: z.string().uuid().nullable(),
  scheduledAt: z.string().datetime().nullable(),
  durationMinutes: z.number().int().min(15).max(720).multipleOf(15).optional(),
});

export type MoveResult = { ok: true } | { ok: false; error: string };

/**
 * Called when a dispatcher drags a job on the schedule board.
 * Permissions are enforced twice: here (staff only) and by row level security.
 */
export async function rescheduleJob(
  input: z.input<typeof schema>,
): Promise<MoveResult> {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return { ok: false, error: "Not allowed." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid move." };
  const { jobId, assignedTo, scheduledAt, durationMinutes } = parsed.data;

  const { data: job } = await supabase
    .from("jobs")
    .select("status")
    .eq("id", jobId)
    .single();
  if (!job) return { ok: false, error: "Job not found." };

  // Giving a new job both a person and a time makes it "scheduled".
  const status =
    job.status === "new" && assignedTo && scheduledAt ? "scheduled" : job.status;

  const { data, error } = await supabase
    .from("jobs")
    .update({
      assigned_to: assignedTo,
      scheduled_at: scheduledAt,
      status,
      ...(durationMinutes ? { duration_minutes: durationMinutes } : {}),
    })
    .eq("id", jobId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not move the job." };

  revalidatePath("/schedule");
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
  return { ok: true };
}
