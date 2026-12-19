"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the service name.").max(120),
  price: z.coerce.number().min(0, "Price cannot be negative.").max(100000),
  checklist: z.string().max(2000),
});

export type FormState = { error?: string; ok?: boolean };

export async function createService(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const checklist = v.checklist
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);

  const { error } = await supabase.from("services").insert({
    company_id: companyId,
    name: v.name,
    default_price_cents: Math.round(v.price * 100),
    checklist,
  });
  if (error) return { error: "Could not save the service." };

  revalidatePath("/services");
  return { ok: true };
}
