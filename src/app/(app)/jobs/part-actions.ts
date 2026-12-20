"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/session";

// Price and cost are read from the price book inside the database function.
export async function addPart(formData: FormData) {
  const { supabase } = await getSession();
  const parsed = z
    .object({
      jobId: z.string().uuid(),
      partId: z.string().uuid(),
      quantity: z.coerce.number().int().min(1).max(1000),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await supabase.rpc("add_job_part", {
    p_job: parsed.data.jobId,
    p_part: parsed.data.partId,
    p_quantity: parsed.data.quantity,
  });
  revalidatePath(`/jobs/${parsed.data.jobId}`);
}

export async function removePart(formData: FormData) {
  const { supabase } = await getSession();
  const parsed = z
    .object({ jobId: z.string().uuid(), itemId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await supabase.rpc("remove_job_part", { p_item: parsed.data.itemId });
  revalidatePath(`/jobs/${parsed.data.jobId}`);
}
