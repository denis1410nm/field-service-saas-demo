"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";
import type { FormState } from "../jobs/actions";

const partSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(120),
  sku: z.string().trim().max(40),
  price: z.coerce.number().min(0).max(100000),
  cost: z.coerce.number().min(0).max(100000),
  stock: z.coerce.number().int().min(0).max(100000),
  lowAt: z.coerce.number().int().min(0).max(100000),
});

export async function createPart(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };
  const parsed = partSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const { error } = await supabase.from("parts").insert({
    company_id: companyId,
    name: v.name,
    sku: v.sku || null,
    unit_price_cents: Math.round(v.price * 100),
    cost_cents: Math.round(v.cost * 100),
    stock: v.stock,
    low_stock_threshold: v.lowAt,
  });
  if (error) return { error: "Could not save the part." };
  revalidatePath("/inventory");
  return { ok: true };
}

export async function updatePart(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = partSchema
    .pick({ price: true, cost: true, stock: true })
    .extend({ partId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;
  await supabase
    .from("parts")
    .update({
      unit_price_cents: Math.round(v.price * 100),
      cost_cents: Math.round(v.cost * 100),
      stock: v.stock,
    })
    .eq("id", v.partId);
  revalidatePath("/inventory");
}
