"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/session";

export async function saveLaborRate(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (role !== "owner") return;
  const parsed = z
    .object({ profileId: z.string().uuid(), rate: z.coerce.number().min(0).max(1000) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await supabase.from("labor_rates").upsert({
    profile_id: parsed.data.profileId,
    company_id: companyId,
    hourly_cost_cents: Math.round(parsed.data.rate * 100),
  });
  revalidatePath("/reports");
}
