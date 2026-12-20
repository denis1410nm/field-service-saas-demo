"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { runAutomations } from "@/lib/outbox";
import { NOTIFICATION_KINDS } from "./kinds";

export async function sendNow() {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  await runAutomations(supabase);
  revalidatePath("/messages");
}

export async function saveNotificationSettings(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (role !== "owner") return;
  const url = z
    .string()
    .trim()
    .url()
    .startsWith("https://")
    .or(z.literal(""))
    .safeParse(formData.get("reviewUrl") ?? "");
  if (!url.success) return;
  await supabase.from("notification_settings").upsert({
    company_id: companyId,
    review_url: url.data || null,
    ...Object.fromEntries(NOTIFICATION_KINDS.map(([key]) => [key, formData.get(key) === "on"])),
  });
  revalidatePath("/messages");
}
