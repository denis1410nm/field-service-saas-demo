"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal(""));
const schema = z.object({
  customerId: z.string().uuid(),
  locationId: z.string().uuid().or(z.literal("")),
  kind: z.string().trim().min(2).max(60),
  brand: z.string().trim().max(80),
  model: z.string().trim().max(80),
  serial: z.string().trim().max(80),
  installedOn: date,
  warrantyUntil: date,
});

export async function addEquipment(formData: FormData) {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const v = parsed.data;
  await supabase.from("equipment").insert({
    company_id: companyId,
    customer_id: v.customerId,
    location_id: v.locationId || null,
    kind: v.kind,
    brand: v.brand || null,
    model: v.model || null,
    serial: v.serial || null,
    installed_on: v.installedOn || null,
    warranty_until: v.warrantyUntil || null,
  });
  revalidatePath(`/customers/${v.customerId}`);
}

export async function removeEquipment(formData: FormData) {
  const { supabase, role } = await getSession();
  if (!isStaff(role)) return;
  const parsed = z.object({ equipmentId: z.string().uuid(), customerId: z.string().uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await supabase.from("equipment").delete().eq("id", parsed.data.equipmentId);
  revalidatePath(`/customers/${parsed.data.customerId}`);
}
