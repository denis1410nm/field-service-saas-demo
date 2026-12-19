"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, isStaff } from "@/lib/session";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the customer name.").max(120),
  email: z.string().trim().email("Invalid email.").or(z.literal("")),
  phone: z.string().trim().max(40),
  address: z.string().trim().min(5, "Enter the service address.").max(250),
  accessNotes: z.string().trim().max(500),
});

export type FormState = { error?: string; ok?: boolean };

export async function createCustomer(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, companyId, role } = await getSession();
  if (!isStaff(role)) return { error: "Not allowed." };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const { data: customer, error } = await supabase
    .from("customers")
    .insert({
      company_id: companyId,
      name: v.name,
      email: v.email || null,
      phone: v.phone || null,
    })
    .select("id")
    .single();
  if (error || !customer) {
    console.error("createCustomer failed:", error?.code, error?.message);
    return { error: "Could not save the customer." };
  }

  const { data: location, error: locError } = await supabase
    .from("locations")
    .insert({
      company_id: companyId,
      customer_id: customer.id,
      address: v.address,
    })
    .select("id")
    .single();
  if (locError || !location) {
    return { error: "Customer saved, but the address failed." };
  }

  if (v.accessNotes) {
    const { error: accessError } = await supabase
      .from("location_access")
      .insert({
        location_id: location.id,
        company_id: companyId,
        notes: v.accessNotes,
      });
    if (accessError) return { error: "Saved, but the access notes failed." };
  }

  revalidatePath("/customers");
  return { ok: true };
}
