"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/session";

const base = { id: z.string().uuid(), jobId: z.string().uuid(), at: z.string().datetime() };
const actionSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("step"), kind: z.enum(["on_the_way", "arrived", "started", "finished"]) }),
  z.object({ ...base, type: z.literal("check"), index: z.number().int().min(0).max(100), done: z.boolean() }),
  z.object({ ...base, type: z.literal("note"), body: z.string().trim().min(1).max(2000) }),
]);

const STEP_STATUS = { on_the_way: "scheduled", arrived: "scheduled", started: "in_progress", finished: "completed" } as const;

/**
 * Replays what a technician did without signal. Each action is safe to send
 * twice. Returns the ids that are finished with and can be dropped.
 */
export async function syncOffline(actions: unknown[]) {
  const { supabase, companyId, userId } = await getSession();
  const finished: string[] = [];

  for (const raw of actions.slice(0, 200)) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) continue;
    const a = parsed.data;
    // Keep the time it really happened, within reason.
    const now = new Date().getTime();
    const at = new Date(Math.min(now, Math.max(Date.parse(a.at), now - 7 * 86_400_000))).toISOString();
    let error: { code?: string } | null = null;

    if (a.type === "step") {
      ({ error } = await supabase.from("job_steps").upsert(
        { company_id: companyId, job_id: a.jobId, kind: a.kind, by_user: userId, at },
        { onConflict: "job_id,kind", ignoreDuplicates: true },
      ));
      if (!error) ({ error } = await supabase.from("jobs").update({ status: STEP_STATUS[a.kind] }).eq("id", a.jobId));
    } else if (a.type === "check") {
      const { data: job } = await supabase.from("jobs").select("checklist_state").eq("id", a.jobId).single();
      const items = (job?.checklist_state ?? []) as { label: string; done: boolean }[];
      if (items[a.index]) {
        items[a.index] = { ...items[a.index], done: a.done };
        ({ error } = await supabase.from("jobs").update({ checklist_state: items }).eq("id", a.jobId));
      }
    } else {
      ({ error } = await supabase
        .from("job_notes")
        .insert({ company_id: companyId, job_id: a.jobId, author: userId, body: a.body, client_id: a.id, created_at: at }));
      // Already saved by an earlier attempt.
      if (error?.code === "23505") error = null;
    }

    if (error) break;
    finished.push(a.id);
    revalidatePath(`/jobs/${a.jobId}`);
  }
  revalidatePath("/jobs");
  return finished;
}
