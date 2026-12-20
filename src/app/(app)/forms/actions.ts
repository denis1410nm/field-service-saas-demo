"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import { parseFields } from "@/lib/forms";

export async function createTemplate(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z
    .object({ name: z.string().trim().min(2).max(80), serviceId: z.string().uuid(), fields: z.string().max(3000) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const fields = parseFields(parsed.data.fields);
  if (!fields.length) return;
  await supabase.from("form_templates").insert({
    company_id: companyId,
    service_id: parsed.data.serviceId,
    name: parsed.data.name,
    fields,
  });
  revalidatePath("/forms");
}

export async function deleteTemplate(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const id = z.string().uuid().safeParse(formData.get("templateId"));
  if (!id.success) return;
  await supabase.from("form_templates").delete().eq("id", id.data);
  revalidatePath("/forms");
}
